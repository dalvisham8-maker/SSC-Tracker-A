-- =====================================================================
-- 005_triggers.sql
-- Server-side business rules. Everything here runs in the database, so it
-- cannot be bypassed by editing the frontend.
--
-- Trigger naming controls firing order (alphabetical, BEFORE triggers):
--   trg_10_immutable -> trg_20_logic -> trg_90_touch ; AFTER: trg_a_*, trg_zz_audit
-- =====================================================================

-- ---------------------------------------------------------------------
-- Notification helpers (server-side only; never callable from the API)
-- ---------------------------------------------------------------------
create or replace function private.notify(
  p_user uuid, p_student uuid, p_type text, p_title text,
  p_body text default null, p_table text default null,
  p_entity uuid default null, p_dedupe text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_user is null or p_user = auth.uid() then
    return;                                   -- never notify yourself
  end if;
  insert into public.notifications (user_id, student_id, type, title, body, entity_table, entity_id, dedupe_key)
  values (p_user, p_student, p_type, left(p_title, 200), left(p_body, 500), p_table, p_entity, p_dedupe)
  on conflict (user_id, dedupe_key) do nothing;
end
$$;

create or replace function private.notify_student(
  p_student uuid, p_type text, p_title text,
  p_body text default null, p_table text default null,
  p_entity uuid default null, p_dedupe text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.notify((select s.user_id from public.students s where s.id = p_student),
                         p_student, p_type, p_title, p_body, p_table, p_entity, p_dedupe);
end
$$;

create or replace function private.notify_teachers(
  p_student uuid, p_type text, p_title text,
  p_body text default null, p_table text default null,
  p_entity uuid default null, p_dedupe text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_teacher uuid;
begin
  for v_teacher in select private.teacher_user_ids(p_student) loop
    perform private.notify(v_teacher, p_student, p_type, p_title, p_body, p_table, p_entity, p_dedupe);
  end loop;
end
$$;

-- ---------------------------------------------------------------------
-- Auto-create chapter_progress rows
-- ---------------------------------------------------------------------
create or replace function private.seed_progress_for_student()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.chapter_progress (student_id, chapter_id)
  select new.id, c.id from public.chapters c
  on conflict (student_id, chapter_id) do nothing;
  return new;
end
$$;
create trigger trg_a_seed_progress after insert on public.students
  for each row execute function private.seed_progress_for_student();

create or replace function private.seed_progress_for_chapter()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.chapter_progress (student_id, chapter_id)
  select s.id, new.id from public.students s
  on conflict (student_id, chapter_id) do nothing;
  return new;
end
$$;
create trigger trg_a_seed_progress after insert on public.chapters
  for each row execute function private.seed_progress_for_chapter();

-- ---------------------------------------------------------------------
-- CHAPTER PROGRESS: ordered stages, mastery gate, approval workflow
-- ---------------------------------------------------------------------
create or replace function private.stage_next(p public.chapter_stage)
returns public.chapter_stage
language sql immutable
set search_path = ''
as $$ select (enum_range(p, null))[2] $$;

-- Rules (apply to EVERY actor):
--  * Moving forward is exactly one stage at a time (so "mastered" is
--    impossible without practice, corrections and revision first).
--  * first_test_completed needs a recorded test result for the chapter.
--  * final_test_passed / mastered need a TEACHER-VERIFIED result >= 60%.
--  * Moving backwards is always allowed.
create or replace function private.assert_stage_gates(
  p_student uuid, p_chapter uuid, p_old public.chapter_stage, p_new public.chapter_stage)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_new <= p_old then
    return;
  end if;
  if p_new is distinct from private.stage_next(p_old) then
    raise exception 'Stages must be completed in order: after "%" the next stage is "%"',
      p_old, private.stage_next(p_old) using errcode = '23514';
  end if;
  if p_new = 'first_test_completed' and not exists (
       select 1 from public.test_results r join public.tests t on t.id = r.test_id
       where t.student_id = p_student and t.chapter_id = p_chapter) then
    raise exception 'Record a test result for this chapter before marking the first test as completed'
      using errcode = '23514';
  end if;
  if p_new in ('final_test_passed', 'mastered') and not exists (
       select 1 from public.test_results r join public.tests t on t.id = r.test_id
       where t.student_id = p_student and t.chapter_id = p_chapter
         and r.verification_status in ('verified', 'corrected')
         and r.percentage >= 60) then
    raise exception 'This stage needs a teacher-verified test result of at least 60%% for this chapter'
      using errcode = '23514';
  end if;
end
$$;

create or replace function private.chapter_progress_logic()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_kind    text := private.actor_kind();
  v_changed text[] := private.changed_columns(to_jsonb(old), to_jsonb(new));
  v_req     boolean;
begin
  if v_kind = 'student' and exists (
       select 1 from unnest(v_changed) c
       where c not in ('stage', 'requested_stage', 'approval_status', 'student_note')) then
    raise exception 'You can only change chapter progress and your own note' using errcode = '42501';
  end if;

  select s.approval_required into v_req from public.students s where s.id = old.student_id;

  -- A) teacher resolves a pending request
  if old.approval_status = 'pending' and new.approval_status in ('approved', 'rejected')
     and v_kind in ('teacher', 'system') then
    if new.stage is distinct from old.stage then
      raise exception 'Resolve the request with approve/reject only; do not change the stage at the same time'
        using errcode = '23514';
    end if;
    if new.approval_status = 'approved' then
      perform private.assert_stage_gates(old.student_id, old.chapter_id, old.stage, old.requested_stage);
      new.stage            := old.requested_stage;
      new.stage_source     := case when v_kind = 'teacher' then 'teacher' else 'system' end;
      new.stage_updated_at := now();
      new.stage_updated_by := auth.uid();
    end if;
    new.reviewed_stage  := old.requested_stage;
    new.requested_stage := null;
    new.reviewed_by     := auth.uid();
    new.reviewed_at     := now();
    return new;
  end if;

  -- B) student asks for approval (or cancels a request)
  if 'requested_stage' = any (v_changed) or 'approval_status' = any (v_changed) then
    if v_kind <> 'student' then
      if new.approval_status = 'pending' and old.approval_status <> 'pending' then
        raise exception 'Only the student can request approval' using errcode = '42501';
      end if;
    else
      if 'stage' = any (v_changed) then
        raise exception 'Change the stage or send a request, not both' using errcode = '23514';
      end if;
      if new.approval_status = 'pending' then
        if old.approval_status = 'pending' then
          raise exception 'A request for this chapter is already waiting for your teacher' using errcode = '23514';
        end if;
        if new.requested_stage is null then
          raise exception 'Choose the stage you are requesting' using errcode = '23514';
        end if;
        perform private.assert_stage_gates(old.student_id, old.chapter_id, old.stage, new.requested_stage);
        new.requested_at := now();
      elsif new.approval_status = 'none' and old.approval_status = 'pending' then
        new.requested_stage := null;          -- cancel own request
      else
        raise exception 'Invalid approval change' using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  -- C) direct stage change
  if 'stage' = any (v_changed) then
    if v_kind = 'student' and v_req then
      raise exception 'Your teacher must approve chapter progress. Send an approval request instead.'
        using errcode = '42501';
    end if;
    if old.approval_status = 'pending' then
      raise exception 'Resolve the pending approval request first' using errcode = '23514';
    end if;
    perform private.assert_stage_gates(old.student_id, old.chapter_id, old.stage, new.stage);
    new.stage_source     := case v_kind when 'student' then 'student' when 'teacher' then 'teacher' else 'system' end;
    new.stage_updated_at := now();
    new.stage_updated_by := auth.uid();
  end if;
  return new;
end
$$;

create or replace function private.chapter_progress_after_update()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_chapter text;
begin
  select c.name into v_chapter from public.chapters c where c.id = new.chapter_id;
  if new.approval_status = 'pending' and old.approval_status <> 'pending' then
    perform private.notify_teachers(new.student_id, 'chapter_approval_requested',
      'Chapter approval requested: ' || coalesce(v_chapter, ''),
      'Requested stage: ' || new.requested_stage::text,
      'chapter_progress', new.id, 'cpr:' || new.id || ':' || new.requested_at::text);
  elsif old.approval_status = 'pending' and new.approval_status in ('approved', 'rejected') then
    perform private.notify_student(new.student_id, 'chapter_reviewed',
      'Chapter ' || new.approval_status || ': ' || coalesce(v_chapter, ''),
      new.review_note, 'chapter_progress', new.id, 'cpv:' || new.id || ':' || new.reviewed_at::text);
  end if;
  return new;
end
$$;

create trigger trg_10_immutable before update on public.chapter_progress
  for each row execute function private.enforce_immutable('id', 'student_id', 'chapter_id', 'created_at');
create trigger trg_20_logic before update on public.chapter_progress
  for each row execute function private.chapter_progress_logic();
create trigger trg_90_touch before update on public.chapter_progress
  for each row execute function private.touch_row();
create trigger trg_a_notify after update on public.chapter_progress
  for each row execute function private.chapter_progress_after_update();

-- ---------------------------------------------------------------------
-- TESTS
-- ---------------------------------------------------------------------
create or replace function private.tests_logic()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_kind text := private.actor_kind();
  v_ch_subject uuid;
begin
  if tg_op = 'INSERT' then
    if v_kind = 'student' then
      new.source := 'student';  new.created_by := auth.uid();
    elsif v_kind = 'teacher' then
      new.source := 'teacher';  new.created_by := auth.uid();
    end if;
  end if;

  if new.chapter_id is not null then
    select c.subject_id into v_ch_subject from public.chapters c where c.id = new.chapter_id;
    if v_ch_subject is distinct from new.subject_id then
      raise exception 'The chapter does not belong to the selected subject' using errcode = '23514';
    end if;
  end if;

  if tg_op = 'INSERT' and (new.test_number is null or new.test_number = 0) then
    select coalesce(max(t.test_number), 0) + 1 into new.test_number
    from public.tests t
    where t.student_id = new.student_id and t.subject_id = new.subject_id
      and t.chapter_id is not distinct from new.chapter_id;
  end if;
  return new;
end
$$;

-- If total marks change, re-run the percentage/validation logic on the result.
create or replace function private.tests_after_update()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.total_marks is distinct from old.total_marks then
    update public.test_results set marks_obtained = marks_obtained where test_id = new.id;
  end if;
  return new;
end
$$;

create trigger trg_10_immutable before update on public.tests
  for each row execute function private.enforce_immutable('id', 'student_id', 'source', 'created_by', 'created_at');
create trigger trg_20_logic before insert or update on public.tests
  for each row execute function private.tests_logic();
create trigger trg_90_touch before update on public.tests
  for each row execute function private.touch_row();
create trigger trg_a_total_marks after update on public.tests
  for each row execute function private.tests_after_update();

-- ---------------------------------------------------------------------
-- TEST RESULTS: percentage, band, verification
-- ---------------------------------------------------------------------
create or replace function private.test_results_logic()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_kind    text := private.actor_kind();
  v_test    record;
  v_changed text[];
begin
  select t.id, t.student_id, t.total_marks into v_test from public.tests t where t.id = new.test_id;
  if not found then
    raise exception 'Test not found' using errcode = '23503';
  end if;

  new.student_id := v_test.student_id;
  if new.marks_obtained > v_test.total_marks then
    raise exception 'Marks obtained (%) cannot be more than total marks (%)',
      new.marks_obtained, v_test.total_marks using errcode = '23514';
  end if;
  new.percentage := round(new.marks_obtained * 100 / v_test.total_marks, 2);
  new.band       := public.score_band(new.percentage);

  if tg_op = 'INSERT' then
    if v_kind = 'student' then
      new.verification_status := 'unverified';
      new.entered_by := auth.uid();  new.entered_by_role := 'student';
      new.student_entered_marks := null;
      new.verified_by := null;       new.verified_at := null;
      new.teacher_comments := null;  new.main_weaknesses := null;
    elsif v_kind = 'teacher' then
      new.verification_status := 'verified';
      new.entered_by := auth.uid();  new.entered_by_role := 'teacher';
      new.student_entered_marks := null;
      new.verified_by := auth.uid(); new.verified_at := now();
    end if;
    return new;
  end if;

  -- UPDATE
  v_changed := private.changed_columns(to_jsonb(old), to_jsonb(new));
  if v_kind = 'student' then
    if old.verification_status <> 'unverified' then
      raise exception 'Verified marks are locked. Ask your teacher to correct them.' using errcode = '42501';
    end if;
    if exists (select 1 from unnest(v_changed) c
               where c not in ('marks_obtained', 'student_notes', 'percentage', 'band')) then
      raise exception 'You can only change your marks and notes on unverified results' using errcode = '42501';
    end if;
  elsif v_kind = 'teacher' then
    if new.marks_obtained is distinct from old.marks_obtained then
      if old.entered_by_role = 'student' then
        if old.student_entered_marks is null then
          new.student_entered_marks := old.marks_obtained;   -- keep what she originally entered
        end if;
        new.verification_status := 'corrected';
      else
        new.verification_status := 'verified';
      end if;
      new.verified_by := auth.uid();  new.verified_at := now();
    elsif new.verification_status is distinct from old.verification_status then
      if new.verification_status = 'unverified' then
        raise exception 'Verified marks cannot be set back to unverified' using errcode = '23514';
      end if;
      new.verified_by := auth.uid();  new.verified_at := now();
    end if;
  end if;
  return new;
end
$$;

create or replace function private.test_results_after_write()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_label text;
begin
  select coalesce(s.name, '') || ' test ' || t.test_number::text into v_label
  from public.tests t join public.subjects s on s.id = t.subject_id where t.id = new.test_id;

  if tg_op = 'INSERT' and new.entered_by_role = 'student' then
    perform private.notify_teachers(new.student_id, 'marks_unverified',
      'Student-entered marks to verify: ' || v_label, new.percentage::text || '%',
      'test_results', new.id, 'mu:' || new.id);
  elsif tg_op = 'INSERT' and new.entered_by_role = 'teacher' then
    perform private.notify_student(new.student_id, 'marks_verified',
      'New marks recorded: ' || v_label, new.percentage::text || '%',
      'test_results', new.id, 'mv:' || new.id || ':new');
  end if;

  if new.percentage < 40 and (tg_op = 'INSERT' or new.percentage is distinct from old.percentage) then
    perform private.notify_student(new.student_id, 'low_marks',
      'Low marks: ' || v_label, new.percentage::text || '% (critical, below 40%)',
      'test_results', new.id, 'low:' || new.id || ':' || new.percentage);
    perform private.notify_teachers(new.student_id, 'low_marks',
      'Low marks: ' || v_label, new.percentage::text || '% (critical, below 40%)',
      'test_results', new.id, 'low:' || new.id || ':' || new.percentage);
  end if;

  if tg_op = 'UPDATE'
     and new.verification_status is distinct from old.verification_status
     and new.verification_status in ('verified', 'corrected') then
    perform private.notify_student(new.student_id, 'marks_verified',
      'Marks ' || new.verification_status || ': ' || v_label, new.percentage::text || '%',
      'test_results', new.id, 'mv:' || new.id || ':' || new.verified_at::text);
  end if;
  return new;
end
$$;

create trigger trg_10_immutable before update on public.test_results
  for each row execute function private.enforce_immutable('id', 'test_id', 'student_id', 'entered_by', 'entered_by_role', 'created_at');
create trigger trg_20_logic before insert or update on public.test_results
  for each row execute function private.test_results_logic();
create trigger trg_90_touch before update on public.test_results
  for each row execute function private.touch_row();
create trigger trg_a_notify after insert or update on public.test_results
  for each row execute function private.test_results_after_write();

-- ---------------------------------------------------------------------
-- MISTAKES
-- ---------------------------------------------------------------------
create or replace function private.mistakes_logic()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_kind       text := private.actor_kind();
  v_changed    text[];
  v_allowed    text[];
  v_ch_subject uuid;
  v_test       record;
begin
  new.mistake_code := lower(regexp_replace(btrim(new.mistake_code), '\s+', '-', 'g'));

  select c.subject_id into v_ch_subject from public.chapters c where c.id = new.chapter_id;
  if v_ch_subject is distinct from new.subject_id then
    raise exception 'The chapter does not belong to the selected subject' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    if v_kind = 'student' then
      new.source := 'student';  new.created_by := auth.uid();
      new.teacher_explanation := null;
      new.teacher_reviewed_at := null;  new.teacher_reviewed_by := null;
    elsif v_kind = 'teacher' then
      new.source := 'teacher';  new.created_by := auth.uid();
      if new.teacher_explanation is not null then
        new.teacher_reviewed_at := now();  new.teacher_reviewed_by := auth.uid();
      end if;
    end if;
  else
    v_changed := private.changed_columns(to_jsonb(old), to_jsonb(new));
    if v_kind = 'student' then
      if old.source = 'student' then
        v_allowed := array['subject_id','chapter_id','test_id','test_number','occurred_on','mistake_type',
                           'mistake_code','description','correct_method','correction_exercise',
                           'resolution_status','resolved_at','student_note','occurrence_ref'];
      else
        v_allowed := array['student_note','resolution_status','resolved_at'];   -- teacher-logged: notes + status only
      end if;
      if exists (select 1 from unnest(v_changed) c where c <> all (v_allowed)) then
        raise exception 'You cannot change this part of the mistake record' using errcode = '42501';
      end if;
    elsif v_kind = 'teacher' then
      if new.teacher_explanation is distinct from old.teacher_explanation then
        new.teacher_reviewed_at := now();  new.teacher_reviewed_by := auth.uid();
      end if;
    end if;
  end if;

  if new.test_id is not null then
    select t.student_id, t.subject_id, t.test_number into v_test from public.tests t where t.id = new.test_id;
    if not found or v_test.student_id <> new.student_id or v_test.subject_id <> new.subject_id then
      raise exception 'That test does not match this student and subject' using errcode = '23514';
    end if;
    new.test_number    := v_test.test_number;
    new.occurrence_ref := new.test_id::text;
  else
    new.test_number    := null;
    new.occurrence_ref := 'd:' || new.occurred_on::text;
  end if;

  if new.resolution_status = 'resolved' then
    if tg_op = 'INSERT' or old.resolution_status <> 'resolved' then
      new.resolved_at := now();
    end if;
  else
    new.resolved_at := null;
  end if;
  return new;
end
$$;

create or replace function private.mistakes_after_write()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_n     int;
  v_title text;
begin
  select count(distinct m.occurrence_ref) into v_n
  from public.mistakes m
  where m.student_id = new.student_id and m.subject_id = new.subject_id
    and m.chapter_id = new.chapter_id and m.mistake_code = new.mistake_code;

  if v_n >= 2 then
    v_title := case
      when v_n >= 4 then 'HIGH PRIORITY repeated mistake (' || v_n || ' times)'
      when v_n = 3  then 'RED: repeated mistake (3rd time)'
      else 'AMBER: mistake repeated (2nd time)' end;
    perform private.notify_student(new.student_id, 'repeated_mistake', v_title, new.mistake_code,
      'mistakes', new.id, 'rm:' || new.student_id || ':' || new.chapter_id || ':' || new.mistake_code || ':' || v_n);
    perform private.notify_teachers(new.student_id, 'repeated_mistake', v_title, new.mistake_code,
      'mistakes', new.id, 'rm:' || new.student_id || ':' || new.chapter_id || ':' || new.mistake_code || ':' || v_n);
  end if;
  return new;
end
$$;

create trigger trg_10_immutable before update on public.mistakes
  for each row execute function private.enforce_immutable('id', 'student_id', 'source', 'created_by', 'created_at');
create trigger trg_20_logic before insert or update on public.mistakes
  for each row execute function private.mistakes_logic();
create trigger trg_90_touch before update on public.mistakes
  for each row execute function private.touch_row();
create trigger trg_a_notify after insert or update of mistake_code, test_id, occurred_on on public.mistakes
  for each row execute function private.mistakes_after_write();

-- ---------------------------------------------------------------------
-- DAILY TASKS / PROGRESS
-- ---------------------------------------------------------------------
create or replace function private.daily_tasks_logic()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_kind text := private.actor_kind();
  v_ch_subject uuid;
begin
  if tg_op = 'INSERT' then
    if v_kind = 'student' then
      new.source := 'student';  new.created_by := auth.uid();
    elsif v_kind = 'teacher' then
      new.source := 'teacher';  new.created_by := auth.uid();
    end if;
  end if;
  if new.chapter_id is not null and new.subject_id is not null then
    select c.subject_id into v_ch_subject from public.chapters c where c.id = new.chapter_id;
    if v_ch_subject is distinct from new.subject_id then
      raise exception 'The chapter does not belong to the selected subject' using errcode = '23514';
    end if;
  end if;
  return new;
end
$$;

create or replace function private.daily_tasks_after_insert()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.source = 'teacher' then
    perform private.notify_student(new.student_id, 'homework_assigned',
      'New task: ' || new.title,
      coalesce(new.homework, new.daily_target, 'Due ' || coalesce(new.deadline::text, new.task_date::text)),
      'daily_tasks', new.id, 'task:' || new.id);
  end if;
  return new;
end
$$;

create trigger trg_10_immutable before update on public.daily_tasks
  for each row execute function private.enforce_immutable('id', 'student_id', 'source', 'created_by', 'created_at');
create trigger trg_20_logic before insert or update on public.daily_tasks
  for each row execute function private.daily_tasks_logic();
create trigger trg_90_touch before update on public.daily_tasks
  for each row execute function private.touch_row();
create trigger trg_a_notify after insert on public.daily_tasks
  for each row execute function private.daily_tasks_after_insert();

create or replace function private.daily_progress_logic()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_kind text := private.actor_kind();
  v_task_student uuid;
begin
  select t.student_id into v_task_student from public.daily_tasks t where t.id = new.task_id;
  if v_task_student is null then
    raise exception 'Task not found' using errcode = '23503';
  end if;
  new.student_id := v_task_student;

  if v_kind = 'student' then
    if tg_op = 'INSERT' then
      new.teacher_remark := null;
    elsif new.teacher_remark is distinct from old.teacher_remark then
      raise exception 'Only your teacher can write the teacher remark' using errcode = '42501';
    end if;
  end if;

  if new.status = 'completed' then
    if tg_op = 'INSERT' or old.status <> 'completed' then
      new.completed_at := now();
    end if;
  else
    new.completed_at := null;
  end if;
  return new;
end
$$;

create trigger trg_10_immutable before update on public.daily_progress
  for each row execute function private.enforce_immutable('id', 'task_id', 'student_id', 'created_at');
create trigger trg_20_logic before insert or update on public.daily_progress
  for each row execute function private.daily_progress_logic();
create trigger trg_90_touch before update on public.daily_progress
  for each row execute function private.touch_row();

-- ---------------------------------------------------------------------
-- STUDY SESSIONS
-- ---------------------------------------------------------------------
create or replace function private.study_sessions_logic()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_kind text := private.actor_kind();
  v_ch_subject uuid;
  v_task_student uuid;
begin
  if tg_op = 'INSERT' then
    if v_kind = 'student' then
      new.source := 'student';  new.created_by := auth.uid();
      if new.session_kind = 'teacher_session' then
        raise exception 'Only a teacher can log a teacher session' using errcode = '42501';
      end if;
    elsif v_kind = 'teacher' then
      new.source := 'teacher';  new.created_by := auth.uid();
    end if;
    select p.id into new.self_study_period_id
    from public.self_study_periods p
    where p.student_id = new.student_id and p.ended_at is null;
  end if;

  if new.chapter_id is not null and new.subject_id is not null then
    select c.subject_id into v_ch_subject from public.chapters c where c.id = new.chapter_id;
    if v_ch_subject is distinct from new.subject_id then
      raise exception 'The chapter does not belong to the selected subject' using errcode = '23514';
    end if;
  end if;
  if new.task_id is not null then
    select t.student_id into v_task_student from public.daily_tasks t where t.id = new.task_id;
    if v_task_student is distinct from new.student_id then
      raise exception 'That task belongs to another student' using errcode = '23514';
    end if;
  end if;
  return new;
end
$$;

create trigger trg_10_immutable before update on public.study_sessions
  for each row execute function private.enforce_immutable('id', 'student_id', 'source', 'created_by', 'created_at', 'self_study_period_id');
create trigger trg_20_logic before insert or update on public.study_sessions
  for each row execute function private.study_sessions_logic();
create trigger trg_90_touch before update on public.study_sessions
  for each row execute function private.touch_row();

-- ---------------------------------------------------------------------
-- TEACHER FEEDBACK / PRIVATE NOTES
-- ---------------------------------------------------------------------
create or replace function private.set_teacher_id()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  new.teacher_id := coalesce(auth.uid(), new.teacher_id);
  return new;
end
$$;

create or replace function private.teacher_feedback_after_insert()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.notify_student(new.student_id, 'teacher_feedback',
    'New feedback from your teacher',
    coalesce(new.next_session_target, new.homework_assigned, new.explanation_given),
    'teacher_feedback', new.id, 'fb:' || new.id);
  return new;
end
$$;

create trigger trg_10_immutable before update on public.teacher_feedback
  for each row execute function private.enforce_immutable('id', 'student_id', 'teacher_id', 'created_at');
create trigger trg_20_logic before insert on public.teacher_feedback
  for each row execute function private.set_teacher_id();
create trigger trg_90_touch before update on public.teacher_feedback
  for each row execute function private.touch_row();
create trigger trg_a_notify after insert on public.teacher_feedback
  for each row execute function private.teacher_feedback_after_insert();

create trigger trg_10_immutable before update on public.teacher_private_notes
  for each row execute function private.enforce_immutable('id', 'student_id', 'teacher_id', 'created_at');
create trigger trg_20_logic before insert on public.teacher_private_notes
  for each row execute function private.set_teacher_id();
create trigger trg_90_touch before update on public.teacher_private_notes
  for each row execute function private.touch_row();

-- ---------------------------------------------------------------------
-- DOUBTS
-- ---------------------------------------------------------------------
create or replace function private.doubts_logic()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_kind    text := private.actor_kind();
  v_changed text[];
begin
  if tg_op = 'INSERT' then
    new.status := 'open';
    new.teacher_answer := null;  new.answered_by := null;  new.answered_at := null;
    select s.self_study_mode into new.raised_during_self_study
    from public.students s where s.id = new.student_id;
    return new;
  end if;

  v_changed := private.changed_columns(to_jsonb(old), to_jsonb(new));
  if v_kind = 'student' then
    if exists (select 1 from unnest(v_changed) c
               where c not in ('question', 'subject_id', 'chapter_id', 'status')) then
      raise exception 'You cannot change this part of a doubt' using errcode = '42501';
    end if;
    if 'status' = any (v_changed) and not (old.status = 'answered' and new.status = 'resolved') then
      raise exception 'You can only mark an answered doubt as resolved' using errcode = '42501';
    end if;
    if old.status <> 'open' and v_changed && array['question', 'subject_id', 'chapter_id'] then
      raise exception 'This doubt has been answered. Add a new doubt instead.' using errcode = '42501';
    end if;
  elsif v_kind = 'teacher' then
    if 'question' = any (v_changed) then
      raise exception 'A student''s question cannot be rewritten' using errcode = '42501';
    end if;
    if new.teacher_answer is distinct from old.teacher_answer
       and nullif(btrim(coalesce(new.teacher_answer, '')), '') is not null then
      new.answered_by := auth.uid();  new.answered_at := now();
      if old.status = 'open' then
        new.status := 'answered';
      end if;
    end if;
  end if;
  return new;
end
$$;

create or replace function private.doubts_after_write()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.notify_teachers(new.student_id, 'doubt_raised', 'New doubt from your student',
      left(new.question, 200), 'doubts', new.id, 'db:' || new.id);
  elsif new.teacher_answer is distinct from old.teacher_answer and new.teacher_answer is not null then
    perform private.notify_student(new.student_id, 'doubt_answered', 'Your doubt was answered',
      left(new.teacher_answer, 200), 'doubts', new.id, 'da:' || new.id || ':' || new.answered_at::text);
  end if;
  return new;
end
$$;

create trigger trg_10_immutable before update on public.doubts
  for each row execute function private.enforce_immutable('id', 'student_id', 'created_at');
create trigger trg_20_logic before insert or update on public.doubts
  for each row execute function private.doubts_logic();
create trigger trg_90_touch before update on public.doubts
  for each row execute function private.touch_row();
create trigger trg_a_notify after insert or update on public.doubts
  for each row execute function private.doubts_after_write();

-- ---------------------------------------------------------------------
-- STUDENT-PRIVATE TABLES, REPORTS: immutability + touch
-- ---------------------------------------------------------------------
create trigger trg_10_immutable before update on public.daily_reflections
  for each row execute function private.enforce_immutable('id', 'student_id', 'created_at');
create trigger trg_90_touch before update on public.daily_reflections
  for each row execute function private.touch_row();

create trigger trg_10_immutable before update on public.personal_goals
  for each row execute function private.enforce_immutable('id', 'student_id', 'created_at');
create trigger trg_90_touch before update on public.personal_goals
  for each row execute function private.touch_row();

create trigger trg_10_immutable before update on public.student_notes
  for each row execute function private.enforce_immutable('id', 'student_id', 'created_at');
create trigger trg_90_touch before update on public.student_notes
  for each row execute function private.touch_row();

create trigger trg_10_immutable before update on public.weekly_reports
  for each row execute function private.enforce_immutable('id', 'student_id', 'created_at');
create trigger trg_90_touch before update on public.weekly_reports
  for each row execute function private.touch_row();

-- A file may only hang off a note of the same student.
create or replace function private.student_files_logic()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_note_student uuid;
begin
  new.uploaded_by := coalesce(auth.uid(), new.uploaded_by);
  if new.note_id is not null then
    select n.student_id into v_note_student from public.student_notes n where n.id = new.note_id;
    if v_note_student is distinct from new.student_id then
      raise exception 'That note belongs to another student' using errcode = '23514';
    end if;
  end if;
  return new;
end
$$;
create trigger trg_20_logic before insert or update on public.student_files
  for each row execute function private.student_files_logic();
create trigger trg_10_immutable before update on public.student_files
  for each row execute function private.enforce_immutable('id', 'student_id', 'storage_path', 'created_at');

-- ---------------------------------------------------------------------
-- AUDIT LOG
-- Records who changed what, when, with before/after images. teacher_private_notes
-- are logged WITHOUT content. chapter_progress rows are logged on update/delete only.
-- ---------------------------------------------------------------------
create or replace function private.audit_row()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old     jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new     jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row     jsonb := coalesce(v_new, v_old);
  v_changed text[];
  v_id      uuid  := nullif(v_row ->> 'id', '')::uuid;
  v_student uuid;
begin
  if tg_op = 'UPDATE' then
    v_changed := private.changed_columns(v_old, v_new);
    if cardinality(v_changed) = 0 then
      return null;                                  -- nothing meaningful changed
    end if;
  end if;

  v_student := case when tg_table_name = 'students' then v_id
                    else nullif(v_row ->> 'student_id', '')::uuid end;

  if tg_table_name = 'teacher_private_notes' then
    v_old := null;  v_new := null;
  end if;

  insert into public.audit_log
    (actor_id, actor_role, student_id, table_name, record_id, action, changed_fields, old_data, new_data)
  values
    (auth.uid(), private.actor_kind(), v_student, tg_table_name, v_id, tg_op, v_changed, v_old, v_new);
  return null;
end
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'students', 'subjects', 'chapters', 'roadmap_phases', 'teacher_student_relationships',
    'tests', 'test_results', 'mistakes', 'daily_tasks', 'daily_progress', 'study_sessions',
    'self_study_periods', 'teacher_feedback', 'teacher_private_notes', 'doubts'] loop
    execute format(
      'create trigger trg_zz_audit after insert or update or delete on public.%I
         for each row execute function private.audit_row()', t);
  end loop;
end
$$;

-- chapter_progress rows are created in bulk automatically; only real changes are logged
create trigger trg_zz_audit after update or delete on public.chapter_progress
  for each row execute function private.audit_row();
