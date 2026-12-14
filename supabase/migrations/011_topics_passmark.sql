-- =====================================================================
-- 011_topics_passmark.sql
-- UI-2: topics inside chapters, per-student progress on topics, and a
-- per-student pass mark. Existing data is untouched.
-- Run once in the Supabase SQL Editor (Database mode, new query tab).
-- =====================================================================

-- ---------- pass mark (teacher decides, per student) ----------------
alter table public.students
  add column if not exists pass_percentage numeric(5,2) not null default 40
  check (pass_percentage between 1 and 100);
grant update (pass_percentage) on public.students to authenticated;   -- row rule: only the owning teacher (students_update)

-- ---------- topics inside a chapter (shared; teacher writes) --------
create table if not exists public.chapter_topics (
  id         uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 200),
  sort_order int  not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version    int not null default 1
);
create index if not exists chapter_topics_chapter_idx on public.chapter_topics (chapter_id, sort_order);

-- ---------- a topic a student has finished (row exists = done) ------
create table if not exists public.topic_progress (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references public.students (id) on delete cascade,
  topic_id     uuid not null references public.chapter_topics (id) on delete cascade,
  completed_by uuid references auth.users (id) on delete set null,
  completed_at timestamptz not null default now(),
  unique (student_id, topic_id)
);
create index if not exists topic_progress_student_idx on public.topic_progress (student_id);

-- who ticked it, and when, is always set by the server
create or replace function private.topic_progress_logic()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  new.completed_by := auth.uid();
  new.completed_at := now();
  return new;
end
$$;

drop trigger if exists trg_20_logic on public.topic_progress;
create trigger trg_20_logic before insert on public.topic_progress
  for each row execute function private.topic_progress_logic();
drop trigger if exists trg_90_touch on public.chapter_topics;
create trigger trg_90_touch before update on public.chapter_topics
  for each row execute function private.touch_row();
drop trigger if exists trg_zz_audit on public.chapter_topics;
create trigger trg_zz_audit after insert or update or delete on public.chapter_topics
  for each row execute function private.audit_row();
drop trigger if exists trg_zz_audit on public.topic_progress;
create trigger trg_zz_audit after insert or update or delete on public.topic_progress
  for each row execute function private.audit_row();

-- ---------- permissions ---------------------------------------------
alter table public.chapter_topics enable row level security;
alter table public.topic_progress enable row level security;
grant select, insert, update, delete on public.chapter_topics to authenticated;
grant select, insert, delete on public.topic_progress to authenticated;

drop policy if exists topics_select on public.chapter_topics;
drop policy if exists topics_insert on public.chapter_topics;
drop policy if exists topics_update on public.chapter_topics;
drop policy if exists topics_delete on public.chapter_topics;
create policy topics_select on public.chapter_topics for select to authenticated using (private.is_member());
create policy topics_insert on public.chapter_topics for insert to authenticated with check (private.is_teacher());
create policy topics_update on public.chapter_topics for update to authenticated using (private.is_teacher()) with check (private.is_teacher());
create policy topics_delete on public.chapter_topics for delete to authenticated using (private.is_teacher());

drop policy if exists tp_select on public.topic_progress;
drop policy if exists tp_insert on public.topic_progress;
drop policy if exists tp_delete on public.topic_progress;
create policy tp_select on public.topic_progress for select to authenticated using (private.can_read_student(student_id));
create policy tp_insert on public.topic_progress for insert to authenticated
  with check (private.teacher_owns(student_id) or private.is_my_student(student_id));
create policy tp_delete on public.topic_progress for delete to authenticated
  using (private.teacher_owns(student_id) or private.is_my_student(student_id));

-- ---------- export now includes topic progress ----------------------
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
    'personal_goals','student_notes','student_files','weekly_reports','audit_log','topic_progress'] loop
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
