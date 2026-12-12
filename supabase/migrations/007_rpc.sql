-- =====================================================================
-- 007_rpc.sql
-- Server-side functions the app calls with supabase.rpc(...).
-- Each one re-checks the caller's identity and role inside the database.
-- (Reports + scheduled notification generators arrive in phase 5.)
-- =====================================================================

-- Who am I? One call at app start.
create or replace function public.get_my_context()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id',         auth.uid(),
    'role',            private.current_user_role(),
    'full_name',       (select p.full_name from public.profiles p where p.id = auth.uid()),
    'student_id',      private.my_student_id(),
    'self_study_mode', coalesce((select s.self_study_mode from public.students s where s.user_id = auth.uid()), false)
  )
$$;

-- Teacher creates a student record and gets a one-time invite code.
create or replace function public.create_student_profile(p_full_name text, p_approval_required boolean default false)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id   uuid;
  v_code text;
  v_exp  timestamptz := now() + interval '7 days';
begin
  if not private.is_teacher() then
    raise exception 'Only teachers can create student profiles' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_full_name, ''))) = 0 then
    raise exception 'Student name is required' using errcode = '23514';
  end if;

  v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));

  insert into public.students (full_name, approval_required, invite_code, invite_expires_at, created_by)
  values (btrim(p_full_name), coalesce(p_approval_required, false), v_code, v_exp, auth.uid())
  returning id into v_id;

  insert into public.teacher_student_relationships (teacher_id, student_id) values (auth.uid(), v_id);

  return jsonb_build_object('student_id', v_id, 'invite_code', v_code, 'invite_expires_at', v_exp);
end
$$;

-- Fresh invite for a student who has not linked an account yet.
create or replace function public.regenerate_invite(p_student uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_code text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
  v_exp  timestamptz := now() + interval '7 days';
begin
  if not private.teacher_owns(p_student) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.students set invite_code = v_code, invite_expires_at = v_exp
  where id = p_student and user_id is null;
  if not found then
    raise exception 'This student already has a linked account' using errcode = '23514';
  end if;
  return jsonb_build_object('invite_code', v_code, 'invite_expires_at', v_exp);
end
$$;

-- Student links her login to the record the teacher created. One-time use.
-- (Invite codes are 64 bits of randomness and expire after 7 days. Keep
--  Supabase's built-in API rate limits on; one generic error avoids code guessing hints.)
create or replace function public.claim_student_invite(p_code text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_student uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if private.current_user_role() is distinct from 'student' then
    raise exception 'Only student accounts can use an invite code' using errcode = '42501';
  end if;
  if exists (select 1 from public.students s where s.user_id = v_uid) then
    raise exception 'This account is already linked to a student record' using errcode = '23505';
  end if;

  update public.students
     set user_id = v_uid, invite_code = null, invite_expires_at = null
   where invite_code = upper(btrim(p_code))
     and user_id is null and archived_at is null and invite_expires_at > now()
  returning id into v_student;

  if v_student is null then
    raise exception 'Invalid or expired invite code' using errcode = 'P0001';
  end if;

  perform private.notify_teachers(v_student, 'student_joined', 'Your student has joined the app',
    null, 'students', v_student, 'join:' || v_student);
  return v_student;
end
$$;

-- Self-Study Mode (teacher unavailable). Student or her teacher may switch it.
create or replace function public.set_self_study_mode(p_student uuid, p_enabled boolean, p_note text default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_open uuid;
  v_now  timestamptz := now();
  v_is_student boolean := private.is_my_student(p_student);
begin
  if not (v_is_student or private.teacher_owns(p_student)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select p.id into v_open from public.self_study_periods p
   where p.student_id = p_student and p.ended_at is null;

  if p_enabled and v_open is null then
    insert into public.self_study_periods (student_id, started_by, note)
    values (p_student, auth.uid(), left(p_note, 500)) returning id into v_open;
    update public.students set self_study_mode = true, self_study_since = v_now where id = p_student;
    if v_is_student then
      perform private.notify_teachers(p_student, 'self_study_started', 'Student started Self-Study Mode',
        left(p_note, 200), 'self_study_periods', v_open, 'ss:start:' || v_open);
    else
      perform private.notify_student(p_student, 'self_study_started', 'Self-Study Mode is on',
        left(p_note, 200), 'self_study_periods', v_open, 'ss:start:' || v_open);
    end if;
  elsif not p_enabled and v_open is not null then
    update public.self_study_periods set ended_at = v_now, ended_by = auth.uid() where id = v_open;
    update public.students set self_study_mode = false, self_study_since = null where id = p_student;
    if v_is_student then
      perform private.notify_teachers(p_student, 'self_study_ended',
        'Student ended Self-Study Mode: updates and doubts are waiting for review',
        null, 'self_study_periods', v_open, 'ss:end:' || v_open);
    end if;
  end if;

  return jsonb_build_object('self_study_mode', p_enabled, 'period_id', v_open);
end
$$;

-- Storage paths of a student's uploaded files (remove them with the Storage API before deleting the student).
create or replace function public.list_student_file_paths(p_student uuid)
returns setof text
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not private.teacher_owns(p_student) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query select f.storage_path from public.student_files f where f.student_id = p_student;
end
$$;

-- Teacher-controlled export of everything stored about one student.
create or replace function public.export_student_data(p_student uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_out  jsonb;
  v_rows jsonb;
  v_user uuid;
  t      text;
begin
  if not private.teacher_owns(p_student) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select jsonb_build_object('exported_at', now(), 'student', to_jsonb(s) - 'invite_code'), s.user_id
    into v_out, v_user
  from public.students s where s.id = p_student;

  foreach t in array array[
    'chapter_progress','tests','test_results','mistakes','daily_tasks','daily_progress',
    'study_sessions','self_study_periods','teacher_feedback','doubts','daily_reflections',
    'personal_goals','student_notes','student_files','weekly_reports','audit_log'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x where x.student_id = $1', t)
      into v_rows using p_student;
    v_out := v_out || jsonb_build_object(t, v_rows);
  end loop;

  -- the calling teacher's own private notes about this student
  select coalesce(jsonb_agg(to_jsonb(n)), '[]'::jsonb) into v_rows
  from public.teacher_private_notes n where n.student_id = p_student and n.teacher_id = auth.uid();
  v_out := v_out || jsonb_build_object('teacher_private_notes', v_rows);

  select coalesce(jsonb_agg(to_jsonb(n)), '[]'::jsonb) into v_rows
  from public.notifications n where n.user_id = v_user;
  v_out := v_out || jsonb_build_object('notifications', v_rows);

  return v_out;
end
$$;

-- Teacher-controlled permanent deletion. Cascades through every student-owned table,
-- purges the audit trail, leaves only a non-personal tombstone, and removes the
-- student's login (only if that account is a student account).
create or replace function public.delete_student_data(p_student uuid, p_confirm_name text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_name text;
  v_user uuid;
begin
  if not private.teacher_owns(p_student) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select s.full_name, s.user_id into v_name, v_user from public.students s where s.id = p_student;
  if btrim(coalesce(p_confirm_name, '')) is distinct from v_name then
    raise exception 'Type the student''s full name exactly to confirm deletion' using errcode = '23514';
  end if;
  if exists (select 1 from public.student_files f where f.student_id = p_student) then
    raise exception 'Remove the student''s stored files first (list_student_file_paths + Storage API, then delete the file rows)'
      using errcode = '23514';
  end if;

  insert into public.data_deletion_log (student_id, deleted_by) values (p_student, auth.uid());
  delete from public.students where id = p_student;               -- cascades
  delete from public.audit_log where student_id = p_student;      -- includes rows written by the cascade

  if v_user is not null
     and exists (select 1 from public.profiles p where p.id = v_user and p.role = 'student') then
    delete from auth.users where id = v_user;
  end if;

  return jsonb_build_object('deleted_student_id', p_student, 'auth_account_removed', v_user is not null);
end
$$;

-- ---------- execute privileges: signed-in users only ------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'get_my_context()',
    'create_student_profile(text, boolean)',
    'regenerate_invite(uuid)',
    'claim_student_invite(text)',
    'set_self_study_mode(uuid, boolean, text)',
    'list_student_file_paths(uuid)',
    'export_student_data(uuid)',
    'delete_student_data(uuid, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end
$$;
revoke all on function public.score_band(numeric) from public, anon;
grant execute on function public.score_band(numeric) to authenticated;
