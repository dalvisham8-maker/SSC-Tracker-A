-- =====================================================================
-- 002_core.sql
-- Identity + official syllabus structure:
--   profiles, students, teacher_student_relationships, subjects, chapters,
--   roadmap_phases, plus the private helper functions used by RLS.
-- =====================================================================

-- ---------- profiles (one per auth user) ----------------------------
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  role       text not null default 'student' check (role in ('teacher', 'student')),
  full_name  text not null default '' check (char_length(full_name) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version    int not null default 1
);

-- ---------- students (academic record owner) ------------------------
-- A student row can exist before the student has an account. The teacher
-- creates it, hands over an invite code, and the student links her login
-- with claim_student_invite().
create table public.students (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid unique references auth.users (id) on delete set null,
  full_name         text not null check (char_length(btrim(full_name)) between 1 and 120),
  board             text not null default 'Maharashtra State Board (SSC)',
  class_level       smallint not null default 10 check (class_level between 1 and 12),
  invite_code       text unique,
  invite_expires_at timestamptz,
  self_study_mode   boolean not null default false,
  self_study_since  timestamptz,
  approval_required boolean not null default false,  -- teacher must approve chapter stage changes
  archived_at       timestamptz,
  created_by        uuid not null references auth.users (id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  version           int not null default 1
);
create index students_created_by_idx on public.students (created_by);

create table public.teacher_student_relationships (
  id               uuid primary key default gen_random_uuid(),
  teacher_id       uuid not null references public.profiles (id) on delete cascade,
  student_id       uuid not null references public.students (id) on delete cascade,
  active           boolean not null default true,
  last_reviewed_at timestamptz not null default now(), -- "what changed since the teacher last looked"
  created_at       timestamptz not null default now(),
  unique (teacher_id, student_id)
);
create index tsr_student_idx on public.teacher_student_relationships (student_id);

-- ---------- subjects / chapters (official syllabus; teacher-owned) ---
create table public.subjects (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique check (char_length(btrim(name)) between 1 and 80),
  category   text not null default 'other'
             check (category in ('language','mathematics','science','social_science','optional_language','other')),
  sort_order int not null default 100,
  is_active  boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version    int not null default 1
);

create table public.chapters (
  id          uuid primary key default gen_random_uuid(),
  subject_id  uuid not null references public.subjects (id) on delete restrict,
  chapter_no  text not null check (char_length(btrim(chapter_no)) between 1 and 20), -- "1", "2.1" ...
  name        text not null check (char_length(btrim(name)) between 1 and 200),      -- exact textbook title
  sort_order  int not null default 0,
  priority    smallint not null default 2 check (priority between 1 and 3),           -- 1 low .. 3 high
  target_date date,                                                                   -- teacher deadline
  is_active   boolean not null default true,
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     int not null default 1,
  unique (subject_id, chapter_no)
);
create index chapters_subject_idx on public.chapters (subject_id, sort_order);

-- ---------- study roadmap phases ------------------------------------
create table public.roadmap_phases (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 120),
  start_date date not null,
  end_date   date not null,
  focus      text not null default '',
  sort_order int not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version    int not null default 1,
  check (end_date >= start_date)
);

-- ---------- private helper functions (used by RLS and triggers) -----
-- All are SECURITY DEFINER with an empty search_path so they read the
-- tables regardless of the caller's RLS, and cannot be hijacked.

create or replace function private.current_user_role()
returns text
language sql stable security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid()
$$;

-- 'system' = no JWT user (SQL editor / service role); otherwise teacher|student|none
create or replace function private.actor_kind()
returns text
language sql stable security definer
set search_path = ''
as $$
  select case
    when auth.uid() is null then 'system'
    else coalesce((select p.role from public.profiles p where p.id = auth.uid()), 'none')
  end
$$;

create or replace function private.is_teacher()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select p.role = 'teacher' from public.profiles p where p.id = auth.uid()), false)
$$;

create or replace function private.my_student_id()
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select s.id from public.students s where s.user_id = auth.uid() limit 1
$$;

create or replace function private.is_my_student(p_student uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_student is not null
     and exists (select 1 from public.students s
                 where s.id = p_student and s.user_id = auth.uid())
$$;

create or replace function private.teacher_owns(p_student uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_student is not null
     and private.is_teacher()
     and exists (select 1 from public.teacher_student_relationships r
                 where r.student_id = p_student
                   and r.teacher_id = auth.uid()
                   and r.active)
$$;

create or replace function private.can_read_student(p_student uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.teacher_owns(p_student) or private.is_my_student(p_student)
$$;

-- True for teachers and for students linked to a record. Gates the
-- shared syllabus so random sign-ups see nothing.
create or replace function private.is_member()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_teacher() or private.my_student_id() is not null
$$;

create or replace function private.teacher_can_see_profile(p_profile uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_teacher()
     and exists (select 1
                 from public.students s
                 join public.teacher_student_relationships r on r.student_id = s.id
                 where s.user_id = p_profile
                   and r.teacher_id = auth.uid()
                   and r.active)
$$;

create or replace function private.teacher_user_ids(p_student uuid)
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select r.teacher_id from public.teacher_student_relationships r
  where r.student_id = p_student and r.active
$$;

-- ---------- new-user profile creation --------------------------------
-- SECURITY: the role is ALWAYS 'student'. It is never read from
-- client-supplied metadata. The first teacher is promoted manually
-- (see README), and students are linked by invite code.
create or replace function private.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, role, full_name)
  values (new.id, 'student', left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120));
  return new;
end
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Users can never change their own role (only SQL editor / service role can).
create or replace function private.guard_profile_update()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and new.role is distinct from old.role then
    raise exception 'role cannot be changed' using errcode = '42501';
  end if;
  if new.id is distinct from old.id then
    raise exception 'id cannot be changed' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger trg_10_guard_profiles before update on public.profiles
  for each row execute function private.guard_profile_update();
create trigger trg_90_touch before update on public.profiles
  for each row execute function private.touch_row();

-- touch + immutability for core tables
create trigger trg_10_immutable before update on public.students
  for each row execute function private.enforce_immutable('id', 'created_by', 'created_at');
create trigger trg_90_touch before update on public.students
  for each row execute function private.touch_row();

create trigger trg_10_immutable before update on public.subjects
  for each row execute function private.enforce_immutable('id', 'created_at');
create trigger trg_90_touch before update on public.subjects
  for each row execute function private.touch_row();

create trigger trg_10_immutable before update on public.chapters
  for each row execute function private.enforce_immutable('id', 'created_at');
create trigger trg_90_touch before update on public.chapters
  for each row execute function private.touch_row();

create trigger trg_90_touch before update on public.roadmap_phases
  for each row execute function private.touch_row();
