-- =====================================================================
-- 003_learning.sql
-- chapter_progress, tests, test_results, mistakes, daily_tasks,
-- daily_progress, self_study_periods, study_sessions
--
-- Ownership convention used everywhere:
--   source = 'teacher' | 'student'   who created the record
--   The student may edit only rows she created herself (source='student');
--   teacher-created rows are official and read-only for her.
--   Row-level rules live in 006_rls.sql, column-level rules in 005_triggers.sql.
-- =====================================================================

-- ---------- chapter_progress ----------------------------------------
-- One row per (student, chapter). Rows are created automatically by
-- triggers when a student or chapter is added.
create table public.chapter_progress (
  id               uuid primary key default gen_random_uuid(),
  student_id       uuid not null references public.students (id) on delete cascade,
  chapter_id       uuid not null references public.chapters (id) on delete cascade,
  stage            public.chapter_stage not null default 'not_started',
  stage_source     text not null default 'system' check (stage_source in ('system','teacher','student')),
  stage_updated_at timestamptz not null default now(),
  stage_updated_by uuid references auth.users (id) on delete set null,
  -- approval workflow (used when students.approval_required = true)
  requested_stage  public.chapter_stage,
  approval_status  text not null default 'none' check (approval_status in ('none','pending','approved','rejected')),
  requested_at     timestamptz,
  reviewed_stage   public.chapter_stage,
  reviewed_by      uuid references auth.users (id) on delete set null,
  reviewed_at      timestamptz,
  review_note      text check (char_length(review_note) <= 1000),
  student_note     text check (char_length(student_note) <= 2000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  version          int not null default 1,
  unique (student_id, chapter_id),
  check ((approval_status = 'pending') = (requested_stage is not null))
);
create index chapter_progress_chapter_idx on public.chapter_progress (chapter_id);
create index chapter_progress_pending_idx on public.chapter_progress (student_id) where approval_status = 'pending';

-- ---------- tests ---------------------------------------------------
-- NOTE: "diagnostic" is NOT stored. It is derived in v_tests_detail as the
-- earliest test for a student + subject + chapter, so it can never go stale.
create table public.tests (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.students (id) on delete cascade,
  subject_id  uuid not null references public.subjects (id) on delete restrict,
  chapter_id  uuid references public.chapters (id) on delete restrict,
  test_number int not null default 0 check (test_number > 0), -- 0 = "assign next number" (trigger)
  title       text check (char_length(title) <= 150),
  test_type   text not null default 'chapter'
              check (test_type in ('diagnostic','chapter','subject','mock','retest','practice','other')),
  test_date   date not null,
  total_marks numeric(6,2) not null check (total_marks > 0 and total_marks <= 1000),
  retest_date date,
  source      text not null default 'teacher' check (source in ('teacher','student')),
  created_by  uuid not null references auth.users (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     int not null default 1
);
create unique index tests_number_uq on public.tests
  (student_id, subject_id, coalesce(chapter_id, '00000000-0000-0000-0000-000000000000'::uuid), test_number);
create index tests_student_date_idx on public.tests (student_id, test_date desc);
create index tests_chapter_idx on public.tests (chapter_id);
create index tests_subject_idx on public.tests (subject_id);

-- ---------- test_results --------------------------------------------
-- verification_status:
--   unverified = student-entered, shown as "Student-entered / Unverified"
--   verified   = teacher entered, or teacher confirmed the student's marks
--   corrected  = teacher changed the student's marks (original kept)
create table public.test_results (
  id                   uuid primary key default gen_random_uuid(),
  test_id              uuid not null unique references public.tests (id) on delete cascade,
  student_id           uuid not null references public.students (id) on delete cascade,
  marks_obtained       numeric(6,2) not null check (marks_obtained >= 0),
  percentage           numeric(5,2) not null default 0,
  band                 text not null default 'critical' check (band in ('critical','weak','satisfactory','strong')),
  verification_status  text not null default 'unverified' check (verification_status in ('unverified','verified','corrected')),
  entered_by           uuid not null references auth.users (id),
  entered_by_role      text not null check (entered_by_role in ('teacher','student')),
  student_entered_marks numeric(6,2),
  verified_by          uuid references auth.users (id) on delete set null,
  verified_at          timestamptz,
  main_weaknesses      text check (char_length(main_weaknesses) <= 2000),  -- teacher only
  teacher_comments     text check (char_length(teacher_comments) <= 2000), -- teacher only
  student_notes        text check (char_length(student_notes) <= 2000),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  version              int not null default 1
);
create index test_results_student_idx on public.test_results (student_id, created_at desc);

-- ---------- mistakes ------------------------------------------------
-- Recurrence key = (student, subject, chapter, mistake_code).
-- Occurrences are counted per DISTINCT occurrence_ref: one per test (or per
-- date when no test is linked), so repeating the same error several times
-- inside one test counts once.
create table public.mistakes (
  id                  uuid primary key default gen_random_uuid(),
  student_id          uuid not null references public.students (id) on delete cascade,
  subject_id          uuid not null references public.subjects (id) on delete restrict,
  chapter_id          uuid not null references public.chapters (id) on delete restrict,
  test_id             uuid references public.tests (id) on delete set null,
  test_number         int,                                  -- snapshot of tests.test_number
  occurred_on         date not null default current_date,
  mistake_type        text not null check (mistake_type in (
                        'conceptual','formula_forgotten','calculation','silly','question_misunderstood',
                        'incomplete_answer','poor_presentation','time_management','spelling_grammar','map_diagram')),
  mistake_code        text not null check (char_length(btrim(mistake_code)) between 2 and 80),
  description         text not null check (char_length(btrim(description)) between 1 and 2000),
  correct_method      text check (char_length(correct_method) <= 2000),
  teacher_explanation text check (char_length(teacher_explanation) <= 2000),
  correction_exercise text check (char_length(correction_exercise) <= 2000),
  resolution_status   text not null default 'open' check (resolution_status in ('open','in_progress','resolved')),
  resolved_at         timestamptz,
  student_note        text check (char_length(student_note) <= 2000),
  occurrence_ref      text not null default '',             -- set by trigger
  source              text not null default 'teacher' check (source in ('teacher','student')),
  created_by          uuid not null references auth.users (id),
  teacher_reviewed_at timestamptz,
  teacher_reviewed_by uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  version             int not null default 1
);
create index mistakes_key_idx on public.mistakes (student_id, subject_id, chapter_id, mistake_code);
create index mistakes_student_date_idx on public.mistakes (student_id, occurred_on desc);
create index mistakes_test_idx on public.mistakes (test_id);
create index mistakes_chapter_idx on public.mistakes (chapter_id);

-- ---------- daily_tasks / daily_progress ----------------------------
create table public.daily_tasks (
  id             uuid primary key default gen_random_uuid(),
  student_id     uuid not null references public.students (id) on delete cascade,
  task_date      date not null,
  subject_id     uuid references public.subjects (id) on delete restrict,
  chapter_id     uuid references public.chapters (id) on delete set null,
  title          text not null check (char_length(btrim(title)) between 1 and 200),
  daily_target   text check (char_length(daily_target) <= 1000),
  questions_target int check (questions_target is null or questions_target >= 0),
  revision_task  text check (char_length(revision_task) <= 1000),
  homework       text check (char_length(homework) <= 1000),
  deadline       date,
  priority       text not null default 'normal' check (priority in ('low','normal','high')),
  source         text not null default 'teacher' check (source in ('teacher','student')),
  created_by     uuid not null references auth.users (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  version        int not null default 1,
  check (deadline is null or deadline >= task_date)
);
create index daily_tasks_student_date_idx on public.daily_tasks (student_id, task_date);
create index daily_tasks_chapter_idx on public.daily_tasks (chapter_id);
create index daily_tasks_subject_idx on public.daily_tasks (subject_id);

-- The student's record of doing a task. Works for teacher-assigned tasks
-- (which she cannot edit) and for her own.
create table public.daily_progress (
  id              uuid primary key default gen_random_uuid(),
  task_id         uuid not null unique references public.daily_tasks (id) on delete cascade,
  student_id      uuid not null references public.students (id) on delete cascade,
  status          text not null default 'pending'
                  check (status in ('pending','completed','partially_completed','not_completed')),
  hours_spent     numeric(4,2) check (hours_spent is null or (hours_spent >= 0 and hours_spent <= 24)),
  questions_solved int check (questions_solved is null or questions_solved >= 0),
  revision_done   boolean not null default false,
  rescheduled_to  date,
  student_note    text check (char_length(student_note) <= 2000),
  teacher_remark  text check (char_length(teacher_remark) <= 2000), -- teacher only
  completed_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  version         int not null default 1
);
create index daily_progress_student_idx on public.daily_progress (student_id, status);

-- ---------- self-study periods & study sessions ---------------------
-- A period is one stretch of "Self-Study Mode" (teacher unavailable).
create table public.self_study_periods (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at   timestamptz,
  started_by uuid references auth.users (id) on delete set null,
  ended_by   uuid references auth.users (id) on delete set null,
  note       text check (char_length(note) <= 500),
  summary    jsonb,                       -- filled by the summary generator (phase 5)
  created_at timestamptz not null default now(),
  check (ended_at is null or ended_at >= started_at)
);
create unique index self_study_one_open_uq on public.self_study_periods (student_id) where ended_at is null;
create index self_study_student_idx on public.self_study_periods (student_id, started_at desc);

create table public.study_sessions (
  id                  uuid primary key default gen_random_uuid(),
  student_id          uuid not null references public.students (id) on delete cascade,
  subject_id          uuid references public.subjects (id) on delete set null,
  chapter_id          uuid references public.chapters (id) on delete set null,
  task_id             uuid references public.daily_tasks (id) on delete set null,
  session_date        date not null default current_date,
  duration_minutes    int not null check (duration_minutes between 1 and 1440),
  session_kind        text not null default 'self_study'
                      check (session_kind in ('self_study','teacher_session','revision','practice')),
  notes               text check (char_length(notes) <= 2000),
  source              text not null default 'student' check (source in ('teacher','student')),
  created_by          uuid not null references auth.users (id),
  self_study_period_id uuid references public.self_study_periods (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  version             int not null default 1
);
create index study_sessions_student_date_idx on public.study_sessions (student_id, session_date desc);
create index study_sessions_period_idx on public.study_sessions (self_study_period_id);
create index study_sessions_subject_idx on public.study_sessions (subject_id);
create index study_sessions_chapter_idx on public.study_sessions (chapter_id);
create index study_sessions_task_idx on public.study_sessions (task_id);

-- ---------- derived views (RLS of the base tables applies) ----------
create view public.v_tests_detail
with (security_invoker = true) as
select
  t.*,
  (row_number() over (
      partition by t.student_id, t.subject_id, coalesce(t.chapter_id, '00000000-0000-0000-0000-000000000000'::uuid)
      order by t.test_date, t.test_number) = 1)            as is_diagnostic,
  r.id                  as result_id,
  r.marks_obtained,
  r.percentage,
  r.band,
  r.verification_status,
  (r.verification_status = 'unverified')                   as is_unverified,
  r.main_weaknesses,
  r.teacher_comments,
  r.student_notes
from public.tests t
left join public.test_results r on r.test_id = t.id;

create view public.v_mistake_recurrence
with (security_invoker = true) as
select
  student_id, subject_id, chapter_id, mistake_code,
  count(distinct occurrence_ref)                                         as occurrences,
  case
    when count(distinct occurrence_ref) >= 4 then 'high_priority'
    when count(distinct occurrence_ref) = 3  then 'red_repeated'
    when count(distinct occurrence_ref) = 2  then 'amber_warning'
    else 'logged'
  end                                                                    as severity,
  min(occurred_on)                                                       as first_seen,
  max(occurred_on)                                                       as last_seen,
  bool_and(resolution_status = 'resolved')                               as all_resolved,
  (array_agg(mistake_type order by occurred_on desc, created_at desc))[1] as latest_type,
  array_agg(id order by occurred_on, created_at)                         as mistake_ids
from public.mistakes
group by student_id, subject_id, chapter_id, mistake_code;
