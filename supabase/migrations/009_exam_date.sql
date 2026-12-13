-- =====================================================================
-- 009_exam_date.sql
-- Exam countdown: the student (or her teacher) stores the date of the first exam.
-- Written only through set_exam_date(); students cannot update the table directly.
-- Run AFTER 001-008.
-- =====================================================================
alter table public.students add column if not exists exam_date date;

alter table public.students drop constraint if exists students_exam_date_sane;
alter table public.students add constraint students_exam_date_sane
  check (exam_date is null or exam_date between date '2026-01-01' and date '2030-12-31');

create or replace function public.set_exam_date(p_student uuid, p_date date)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
begin
  if not (private.is_my_student(p_student) or private.teacher_owns(p_student)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_date is not null and p_date < current_date - 1 then
    raise exception 'The exam date cannot be in the past' using errcode = '23514';
  end if;
  update public.students set exam_date = p_date where id = p_student;
  return jsonb_build_object('exam_date', p_date);
end
$$;

revoke all on function public.set_exam_date(uuid, date) from public, anon;
grant execute on function public.set_exam_date(uuid, date) to authenticated;
