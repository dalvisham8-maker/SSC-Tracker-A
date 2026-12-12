-- =====================================================================
-- 004_collab.sql
-- teacher_feedback, teacher_private_notes, doubts, daily_reflections,
-- personal_goals, student_notes, student_files, notifications,
-- weekly_reports, client_mutations, audit_log, data_deletion_log
-- =====================================================================

-- Official teaching-session feedback. Visible to the student, written ONLY by the teacher.
create table public.teacher_feedback (
  id                  uuid primary key default gen_random_uuid(),
  student_id          uuid not null references public.students (id) on delete cascade,
  teacher_id          uuid not null references auth.users (id),
  session_date        date not null default current_date,
  subject_id          uuid references public.subjects (id) on delete set null,
  chapter_id          uuid references public.chapters (id) on delete set null,
  understood          text check (char_length(understood) <= 3000),
  not_understood      text check (char_length(not_understood) <= 3000),
  mistakes_observed   text check (char_length(mistakes_observed) <= 3000),
  explanation_given   text check (char_length(explanation_given) <= 3000),
  homework_assigned   text check (char_length(homework_assigned) <= 3000),
  next_session_target text check (char_length(next_session_target) <= 3000),
  follow_up_status    text not null default 'pending'
                      check (follow_up_status in ('pending','in_progress','done','not_needed')),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  version             int not null default 1
);
create index teacher_feedback_student_idx on public.teacher_feedback (student_id, session_date desc);
create index teacher_feedback_subject_idx on public.teacher_feedback (subject_id);
create index teacher_feedback_chapter_idx on public.teacher_feedback (chapter_id);

-- Private teacher notes: never visible to the student, never logged with content.
create table public.teacher_private_notes (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  teacher_id uuid not null references auth.users (id),
  body       text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version    int not null default 1
);
create index teacher_private_notes_student_idx on public.teacher_private_notes (student_id, created_at desc);

-- Doubts for the teacher. Works asynchronously while the teacher is unavailable.
create table public.doubts (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null references public.students (id) on delete cascade,
  subject_id    uuid references public.subjects (id) on delete set null,
  chapter_id    uuid references public.chapters (id) on delete set null,
  question      text not null check (char_length(btrim(question)) between 1 and 2000),
  status        text not null default 'open' check (status in ('open','answered','resolved')),
  teacher_answer text check (char_length(teacher_answer) <= 3000),
  answered_by   uuid references auth.users (id) on delete set null,
  answered_at   timestamptz,
  raised_during_self_study boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  version       int not null default 1
);
create index doubts_student_status_idx on public.doubts (student_id, status);
create index doubts_subject_idx on public.doubts (subject_id);
create index doubts_chapter_idx on public.doubts (chapter_id);

-- Student-private writing (teacher can read, cannot edit).
create table public.daily_reflections (
  id              uuid primary key default gen_random_uuid(),
  student_id      uuid not null references public.students (id) on delete cascade,
  reflection_date date not null default current_date,
  went_well       text check (char_length(went_well) <= 3000),
  difficulties    text check (char_length(difficulties) <= 3000),
  tomorrow_plan   text check (char_length(tomorrow_plan) <= 3000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  version         int not null default 1,
  unique (student_id, reflection_date)
);

create table public.personal_goals (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.students (id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 1 and 200),
  description text check (char_length(description) <= 2000),
  target_date date,
  remind_at   timestamptz,
  reminder_sent_at timestamptz,
  status      text not null default 'active' check (status in ('active','achieved','dropped')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     int not null default 1
);
create index personal_goals_student_idx on public.personal_goals (student_id, status);

create table public.student_notes (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  chapter_id uuid references public.chapters (id) on delete set null,
  title      text not null check (char_length(btrim(title)) between 1 and 150),
  body       text check (char_length(body) <= 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version    int not null default 1
);
create index student_notes_student_idx on public.student_notes (student_id, created_at desc);
create index student_notes_subject_idx on public.student_notes (subject_id);
create index student_notes_chapter_idx on public.student_notes (chapter_id);

-- Metadata for files in the private 'study-files' storage bucket.
create table public.student_files (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references public.students (id) on delete cascade,
  note_id      uuid references public.student_notes (id) on delete cascade,
  storage_path text not null unique,
  file_name    text not null check (char_length(file_name) between 1 and 200),
  mime_type    text not null check (mime_type in ('application/pdf','image/png','image/jpeg','image/webp','text/plain')),
  size_bytes   bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  uploaded_by  uuid not null references auth.users (id),
  created_at   timestamptz not null default now(),
  check (storage_path like student_id::text || '/%')
);
create index student_files_student_idx on public.student_files (student_id);
create index student_files_note_idx on public.student_files (note_id);

-- In-app notifications. Rows are created only by server-side functions.
create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade, -- recipient
  student_id  uuid references public.students (id) on delete cascade,
  type        text not null check (type in (
                'homework_assigned','upcoming_test','missed_deadline','low_marks','repeated_mistake',
                'teacher_feedback','revision_reminder','goal_reminder','doubt_raised','doubt_answered',
                'chapter_approval_requested','chapter_reviewed','marks_unverified','marks_verified',
                'self_study_started','self_study_ended','student_joined')),
  title       text not null,
  body        text,
  entity_table text,
  entity_id   uuid,
  dedupe_key  text,
  read_at     timestamptz,
  created_at  timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on public.notifications (user_id, read_at, created_at desc);
create index notifications_student_idx on public.notifications (student_id);

-- Generated reports (phase 5 fills them from real stored records only).
create table public.weekly_reports (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  report_type text not null check (report_type in ('weekly','monthly','chapter_improvement','self_study')),
  period_start date not null,
  period_end   date not null,
  subject_id uuid references public.subjects (id) on delete set null,
  chapter_id uuid references public.chapters (id) on delete set null,
  data       jsonb not null default '{}'::jsonb,
  teacher_recommendations text check (char_length(teacher_recommendations) <= 5000),
  generated_by uuid references auth.users (id) on delete set null, -- null = system
  generated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version    int not null default 1,
  check (period_end >= period_start)
);
create unique index weekly_reports_uq on public.weekly_reports
  (student_id, report_type, period_start,
   coalesce(subject_id, '00000000-0000-0000-0000-000000000000'::uuid),
   coalesce(chapter_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index weekly_reports_subject_idx on public.weekly_reports (subject_id);
create index weekly_reports_chapter_idx on public.weekly_reports (chapter_id);

-- Idempotency ledger for queued offline writes (used by phase 6 RPCs).
create table public.client_mutations (
  id         uuid primary key,                          -- generated on the device
  user_id    uuid not null references auth.users (id) on delete cascade,
  kind       text not null,
  applied_at timestamptz not null default now()
);
create index client_mutations_user_idx on public.client_mutations (user_id);

-- Append-only edit history. No user can insert, update or delete: rows
-- are written by the audit trigger only (see 005 / 006).
create table public.audit_log (
  id            bigint generated always as identity primary key,
  occurred_at   timestamptz not null default now(),
  actor_id      uuid,                    -- auth.uid() at the time; null = system
  actor_role    text not null,           -- teacher | student | system | none
  student_id    uuid,                    -- no FK on purpose: survives for tombstone, purged by delete_student_data
  table_name    text not null,
  record_id     uuid,
  action        text not null check (action in ('INSERT','UPDATE','DELETE')),
  changed_fields text[],
  old_data      jsonb,
  new_data      jsonb
);
create index audit_log_student_idx on public.audit_log (student_id, occurred_at desc);
create index audit_log_record_idx on public.audit_log (table_name, record_id);
create index audit_log_actor_idx on public.audit_log (actor_id);

-- Minimal, non-personal proof that a deletion happened.
create table public.data_deletion_log (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null,
  deleted_by uuid not null,
  deleted_at timestamptz not null default now()
);
