-- =====================================================================
-- 006_rls.sql
-- Row Level Security + grants.
--
-- Layers of defence (all enforced by Postgres, not by the UI):
--   1. GRANTs      : which role may touch which table/column at all.
--   2. RLS policies: which ROWS a signed-in user can see or change.
--   3. Triggers    : which COLUMNS a student may change (005_triggers.sql).
--
-- Roles: `anon` (not signed in) gets NOTHING. `authenticated` gets
-- table access, narrowed by the policies below.
-- =====================================================================

-- ---------- 1. GRANTS -------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;

grant usage on schema public to authenticated;

-- full read/write at table level (rows narrowed by RLS, columns by triggers)
grant select, insert, update, delete on
  public.subjects, public.chapters, public.roadmap_phases,
  public.tests, public.test_results, public.mistakes,
  public.daily_tasks, public.daily_progress, public.study_sessions,
  public.teacher_feedback, public.teacher_private_notes, public.doubts,
  public.daily_reflections, public.personal_goals, public.student_notes, public.student_files
  to authenticated;

-- narrower grants
grant select, update (full_name)                                         on public.profiles to authenticated;
grant select, update (full_name, approval_required, archived_at)         on public.students to authenticated;
grant select, update (last_reviewed_at)                                  on public.teacher_student_relationships to authenticated;
grant select, update                                                     on public.chapter_progress to authenticated; -- rows are system-created
grant select                                                             on public.self_study_periods to authenticated; -- written by RPC
grant select, update (read_at)                                           on public.notifications to authenticated;     -- created server-side
grant select, update (teacher_recommendations)                           on public.weekly_reports to authenticated;    -- created by RPC
grant select, insert                                                     on public.client_mutations to authenticated;
grant select                                                             on public.audit_log to authenticated;         -- append-only
grant select                                                             on public.data_deletion_log to authenticated;

grant select on public.v_tests_detail, public.v_mistake_recurrence to authenticated;

-- helper functions used inside policies
grant execute on all functions in schema private to authenticated;
-- but internal write helpers must stay uncallable even by name
revoke execute on function private.notify(uuid, uuid, text, text, text, text, uuid, text) from authenticated;
revoke execute on function private.notify_student(uuid, text, text, text, text, uuid, text) from authenticated;
revoke execute on function private.notify_teachers(uuid, text, text, text, text, uuid, text) from authenticated;

-- ---------- 2. ENABLE RLS (default deny) ------------------------------
alter table public.profiles                      enable row level security;
alter table public.students                      enable row level security;
alter table public.teacher_student_relationships enable row level security;
alter table public.subjects                      enable row level security;
alter table public.chapters                      enable row level security;
alter table public.roadmap_phases                enable row level security;
alter table public.chapter_progress              enable row level security;
alter table public.tests                         enable row level security;
alter table public.test_results                  enable row level security;
alter table public.mistakes                      enable row level security;
alter table public.daily_tasks                   enable row level security;
alter table public.daily_progress                enable row level security;
alter table public.self_study_periods            enable row level security;
alter table public.study_sessions                enable row level security;
alter table public.teacher_feedback              enable row level security;
alter table public.teacher_private_notes         enable row level security;
alter table public.doubts                        enable row level security;
alter table public.daily_reflections             enable row level security;
alter table public.personal_goals                enable row level security;
alter table public.student_notes                 enable row level security;
alter table public.student_files                 enable row level security;
alter table public.notifications                 enable row level security;
alter table public.weekly_reports                enable row level security;
alter table public.client_mutations              enable row level security;
alter table public.audit_log                     enable row level security;
alter table public.data_deletion_log             enable row level security;

-- ---------- 3. POLICIES ------------------------------------------------
-- Naming: <table>_<action>. "mine" = the signed-in student's own record.

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or private.teacher_can_see_profile(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- students (no insert/delete policy: use RPCs)
create policy students_select on public.students for select to authenticated
  using (private.teacher_owns(id) or user_id = auth.uid());
create policy students_update on public.students for update to authenticated
  using (private.teacher_owns(id)) with check (private.teacher_owns(id));

-- relationships
create policy tsr_select on public.teacher_student_relationships for select to authenticated
  using (teacher_id = auth.uid() or private.is_my_student(student_id));
create policy tsr_update on public.teacher_student_relationships for update to authenticated
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());

-- subjects / chapters / roadmap: members read, teachers write
create policy subjects_select on public.subjects for select to authenticated using (private.is_member());
create policy subjects_insert on public.subjects for insert to authenticated with check (private.is_teacher());
create policy subjects_update on public.subjects for update to authenticated using (private.is_teacher()) with check (private.is_teacher());
create policy subjects_delete on public.subjects for delete to authenticated using (private.is_teacher());

create policy chapters_select on public.chapters for select to authenticated using (private.is_member());
create policy chapters_insert on public.chapters for insert to authenticated with check (private.is_teacher());
create policy chapters_update on public.chapters for update to authenticated using (private.is_teacher()) with check (private.is_teacher());
create policy chapters_delete on public.chapters for delete to authenticated using (private.is_teacher());

create policy roadmap_select on public.roadmap_phases for select to authenticated using (private.is_member());
create policy roadmap_insert on public.roadmap_phases for insert to authenticated with check (private.is_teacher());
create policy roadmap_update on public.roadmap_phases for update to authenticated using (private.is_teacher()) with check (private.is_teacher());
create policy roadmap_delete on public.roadmap_phases for delete to authenticated using (private.is_teacher());

-- chapter_progress (rows are system-created; student update limited by trigger)
create policy cp_select on public.chapter_progress for select to authenticated
  using (private.can_read_student(student_id));
create policy cp_update on public.chapter_progress for update to authenticated
  using (private.can_read_student(student_id)) with check (private.can_read_student(student_id));

-- tests: teacher full; student only her own self-created tests, and only while no verified result exists
create or replace function private.test_is_locked(p_test uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.test_results r
                 where r.test_id = p_test and r.verification_status <> 'unverified')
$$;
grant execute on function private.test_is_locked(uuid) to authenticated;

create policy tests_select on public.tests for select to authenticated
  using (private.can_read_student(student_id));
create policy tests_insert on public.tests for insert to authenticated
  with check (private.teacher_owns(student_id)
              or (private.is_my_student(student_id) and source = 'student'));
create policy tests_update on public.tests for update to authenticated
  using (private.teacher_owns(student_id)
         or (private.is_my_student(student_id) and source = 'student'
             and created_by = auth.uid() and not private.test_is_locked(id)))
  with check (private.teacher_owns(student_id)
              or (private.is_my_student(student_id) and source = 'student'));
create policy tests_delete on public.tests for delete to authenticated
  using (private.teacher_owns(student_id)
         or (private.is_my_student(student_id) and source = 'student'
             and created_by = auth.uid() and not private.test_is_locked(id)));

-- test_results: student may add and edit ONLY unverified results she entered
create policy tr_select on public.test_results for select to authenticated
  using (private.can_read_student(student_id));
create policy tr_insert on public.test_results for insert to authenticated
  with check (private.teacher_owns(student_id)
              or (private.is_my_student(student_id) and verification_status = 'unverified'));
create policy tr_update on public.test_results for update to authenticated
  using (private.teacher_owns(student_id)
         or (private.is_my_student(student_id) and verification_status = 'unverified' and entered_by = auth.uid()))
  with check (private.teacher_owns(student_id)
              or (private.is_my_student(student_id) and verification_status = 'unverified'));
create policy tr_delete on public.test_results for delete to authenticated
  using (private.teacher_owns(student_id)
         or (private.is_my_student(student_id) and verification_status = 'unverified' and entered_by = auth.uid()));

-- mistakes: student logs/edits her own; teacher-logged rows are protected (trigger limits her to note + status)
create policy mistakes_select on public.mistakes for select to authenticated
  using (private.can_read_student(student_id));
create policy mistakes_insert on public.mistakes for insert to authenticated
  with check (private.teacher_owns(student_id)
              or (private.is_my_student(student_id) and source = 'student'));
create policy mistakes_update on public.mistakes for update to authenticated
  using (private.can_read_student(student_id)) with check (private.can_read_student(student_id));
create policy mistakes_delete on public.mistakes for delete to authenticated
  using (private.teacher_owns(student_id)
         or (private.is_my_student(student_id) and source = 'student' and teacher_reviewed_at is null));

-- daily_tasks: student manages only tasks she created; teacher-assigned tasks are read-only to her
create policy dt_select on public.daily_tasks for select to authenticated
  using (private.can_read_student(student_id));
create policy dt_insert on public.daily_tasks for insert to authenticated
  with check (private.teacher_owns(student_id)
              or (private.is_my_student(student_id) and source = 'student'));
create policy dt_update on public.daily_tasks for update to authenticated
  using (private.teacher_owns(student_id)
         or (private.is_my_student(student_id) and source = 'student'))
  with check (private.teacher_owns(student_id)
              or (private.is_my_student(student_id) and source = 'student'));
create policy dt_delete on public.daily_tasks for delete to authenticated
  using (private.teacher_owns(student_id)
         or (private.is_my_student(student_id) and source = 'student'));

-- daily_progress: both sides may write; trigger keeps teacher_remark teacher-only
create policy dp_select on public.daily_progress for select to authenticated
  using (private.can_read_student(student_id));
create policy dp_insert on public.daily_progress for insert to authenticated
  with check (private.can_read_student(student_id));
create policy dp_update on public.daily_progress for update to authenticated
  using (private.can_read_student(student_id)) with check (private.can_read_student(student_id));
create policy dp_delete on public.daily_progress for delete to authenticated
  using (private.teacher_owns(student_id));

-- self_study_periods: read only (RPC writes)
create policy ssp_select on public.self_study_periods for select to authenticated
  using (private.can_read_student(student_id));

-- study_sessions
create policy ss_select on public.study_sessions for select to authenticated
  using (private.can_read_student(student_id));
create policy ss_insert on public.study_sessions for insert to authenticated
  with check (private.teacher_owns(student_id)
              or (private.is_my_student(student_id) and source = 'student'));
create policy ss_update on public.study_sessions for update to authenticated
  using (private.teacher_owns(student_id)
         or (private.is_my_student(student_id) and source = 'student'))
  with check (private.teacher_owns(student_id)
              or (private.is_my_student(student_id) and source = 'student'));
create policy ss_delete on public.study_sessions for delete to authenticated
  using (private.teacher_owns(student_id)
         or (private.is_my_student(student_id) and source = 'student'));

-- teacher_feedback: student reads; ONLY teacher writes
create policy tf_select on public.teacher_feedback for select to authenticated
  using (private.can_read_student(student_id));
create policy tf_insert on public.teacher_feedback for insert to authenticated
  with check (private.teacher_owns(student_id));
create policy tf_update on public.teacher_feedback for update to authenticated
  using (private.teacher_owns(student_id)) with check (private.teacher_owns(student_id));
create policy tf_delete on public.teacher_feedback for delete to authenticated
  using (private.teacher_owns(student_id));

-- teacher_private_notes: invisible to students and to other teachers
create policy tpn_all on public.teacher_private_notes for all to authenticated
  using (teacher_id = auth.uid() and private.teacher_owns(student_id))
  with check (teacher_id = auth.uid() and private.teacher_owns(student_id));

-- doubts
create policy doubts_select on public.doubts for select to authenticated
  using (private.can_read_student(student_id));
create policy doubts_insert on public.doubts for insert to authenticated
  with check (private.is_my_student(student_id));
create policy doubts_update on public.doubts for update to authenticated
  using (private.can_read_student(student_id)) with check (private.can_read_student(student_id));
create policy doubts_delete on public.doubts for delete to authenticated
  using (private.teacher_owns(student_id)
         or (private.is_my_student(student_id) and status = 'open'));

-- student-private writing: teacher can read, only the student writes
create policy refl_select on public.daily_reflections for select to authenticated using (private.can_read_student(student_id));
create policy refl_write  on public.daily_reflections for all    to authenticated
  using (private.is_my_student(student_id)) with check (private.is_my_student(student_id));

create policy goals_select on public.personal_goals for select to authenticated using (private.can_read_student(student_id));
create policy goals_write  on public.personal_goals for all    to authenticated
  using (private.is_my_student(student_id)) with check (private.is_my_student(student_id));

create policy notes_select on public.student_notes for select to authenticated using (private.can_read_student(student_id));
create policy notes_write  on public.student_notes for all    to authenticated
  using (private.is_my_student(student_id)) with check (private.is_my_student(student_id));

create policy files_select on public.student_files for select to authenticated using (private.can_read_student(student_id));
create policy files_insert on public.student_files for insert to authenticated with check (private.is_my_student(student_id));
create policy files_update on public.student_files for update to authenticated
  using (private.is_my_student(student_id)) with check (private.is_my_student(student_id));
create policy files_delete on public.student_files for delete to authenticated
  using (private.is_my_student(student_id) or private.teacher_owns(student_id));

-- notifications: recipient only; only read_at is writable (column grant)
create policy notif_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notif_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- weekly_reports: both read, teacher edits recommendations (column grant)
create policy wr_select on public.weekly_reports for select to authenticated using (private.can_read_student(student_id));
create policy wr_update on public.weekly_reports for update to authenticated
  using (private.teacher_owns(student_id)) with check (private.teacher_owns(student_id));

-- client_mutations
create policy cm_select on public.client_mutations for select to authenticated using (user_id = auth.uid());
create policy cm_insert on public.client_mutations for insert to authenticated with check (user_id = auth.uid());

-- audit_log: append-only (no insert/update/delete policy or grant for anyone)
create policy audit_select on public.audit_log for select to authenticated
  using (
    (private.is_teacher() and (student_id is null or private.teacher_owns(student_id)))
    or (private.is_my_student(student_id) and table_name <> 'teacher_private_notes')
  );

create policy ddl_select on public.data_deletion_log for select to authenticated
  using (deleted_by = auth.uid());
