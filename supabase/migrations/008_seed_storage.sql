-- =====================================================================
-- 008_seed_storage.sql
-- Seed data (subjects + roadmap) and the private file bucket.
-- Textbook chapter names are NOT seeded: the teacher enters the exact
-- names from the textbook.
-- =====================================================================

insert into public.subjects (name, category, sort_order) values
  ('Marathi',                       'language',       10),
  ('Hindi',                         'language',       20),
  ('English',                       'language',       30),
  ('Mathematics Part I',            'mathematics',    40),
  ('Mathematics Part II',           'mathematics',    50),
  ('Science and Technology Part I', 'science',        60),
  ('Science and Technology Part II','science',        70),
  ('History and Political Science', 'social_science', 80),
  ('Geography',                     'social_science', 90)
on conflict (name) do nothing;
-- Other optional languages: the teacher adds them in the app (category 'optional_language').

-- Roadmap 28 Nov 2026 - 31 Dec 2026. The teacher can edit every phase.
insert into public.roadmap_phases (name, start_date, end_date, focus, sort_order)
select * from (values
  ('Initial assessment and syllabus mapping', date '2026-11-28', date '2026-11-30',
   'Map the syllabus chapter by chapter and assess where the student stands.', 1),
  ('First syllabus coverage and diagnostic chapter tests', date '2026-12-01', date '2026-12-10',
   'Cover the syllabus once and take a diagnostic test for each chapter.', 2),
  ('Complete remaining chapters and chapter tests', date '2026-12-11', date '2026-12-20',
   'Finish remaining chapters and conduct chapter tests.', 3),
  ('Retest weak chapters and subject-wise tests', date '2026-12-21', date '2026-12-24',
   'Retest weak chapters and conduct subject-wise tests.', 4),
  ('Revision: formulas, maps, diagrams, grammar and writing', date '2026-12-25', date '2026-12-28',
   'Revision with formulas, maps, diagrams, grammar and writing practice.', 5),
  ('Mock examinations, final analysis and January plan', date '2026-12-29', date '2026-12-31',
   'Mock examinations, final analysis and the January improvement plan.', 6)
) as v(name, start_date, end_date, focus, sort_order)
where not exists (select 1 from public.roadmap_phases);

-- ---------- private storage bucket for notes attachments ---------------
-- Path convention: <student_id>/<anything>. Policies below key off that first folder.
create or replace function private.storage_student_id(p_name text)
returns uuid
language sql immutable
set search_path = ''
as $$
  select case
    when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(p_name, '/', 1)::uuid
  end
$$;
grant execute on function private.storage_student_id(text) to authenticated;

do $do$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'storage schema not found: skipping bucket + storage policies';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('study-files', 'study-files', false, 10485760,
          array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain'])
  on conflict (id) do update
    set public = false,
        file_size_limit = 10485760,
        allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain'];

  drop policy if exists study_files_select on storage.objects;
  drop policy if exists study_files_insert on storage.objects;
  drop policy if exists study_files_delete on storage.objects;

  create policy study_files_select on storage.objects for select to authenticated
    using (bucket_id = 'study-files'
           and private.can_read_student(private.storage_student_id(name)));
  create policy study_files_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'study-files'
                and private.is_my_student(private.storage_student_id(name)));
  create policy study_files_delete on storage.objects for delete to authenticated
    using (bucket_id = 'study-files'
           and (private.is_my_student(private.storage_student_id(name))
                or private.teacher_owns(private.storage_student_id(name))));
end
$do$;
