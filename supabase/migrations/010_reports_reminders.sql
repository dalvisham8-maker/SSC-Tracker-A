-- =====================================================================
-- 010_reports_reminders.sql
-- Phase 5: report generation and scheduled reminders.
-- Both functions read ONLY stored records. Nothing is estimated or invented.
-- Run once in the Supabase SQL Editor (Database mode, new query tab).
-- =====================================================================

-- Inserts a notification for any recipient (unlike private.notify it does not skip the caller).
create or replace function private.remind(
  p_user uuid, p_student uuid, p_type text, p_title text, p_body text,
  p_table text, p_entity uuid, p_dedupe text)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare n int;
begin
  if p_user is null then return 0; end if;
  insert into public.notifications (user_id, student_id, type, title, body, entity_table, entity_id, dedupe_key)
  values (p_user, p_student, p_type, left(p_title, 200), left(p_body, 500), p_table, p_entity, p_dedupe)
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics n = row_count;
  return n;
end
$$;

-- Creates any reminders that are due right now. Safe to call repeatedly (each reminder is created once).
create or replace function public.generate_reminders(p_student uuid)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_n    int := 0;
  r      record;
  v_t    uuid;
begin
  if not (private.is_my_student(p_student) or private.teacher_owns(p_student)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select s.user_id into v_user from public.students s where s.id = p_student;

  -- 1. chapters past their deadline and not mastered (student + teachers)
  for r in
    select ch.id, ch.name, ch.target_date
    from public.chapters ch
    join public.chapter_progress cp on cp.chapter_id = ch.id and cp.student_id = p_student
    where ch.is_active and ch.target_date < current_date and cp.stage <> 'mastered'
  loop
    v_n := v_n + private.remind(v_user, p_student, 'missed_deadline', 'Chapter deadline passed: ' || r.name,
      'The deadline was ' || r.target_date::text, 'chapters', r.id, 'miss:' || r.id);
    for v_t in select private.teacher_user_ids(p_student) loop
      v_n := v_n + private.remind(v_t, p_student, 'missed_deadline', 'Chapter deadline passed: ' || r.name,
        'The deadline was ' || r.target_date::text, 'chapters', r.id, 'miss:' || r.id || ':' || p_student);
    end loop;
  end loop;

  -- 2. daily tasks past their deadline and not completed or moved
  for r in
    select d.id, d.title, d.deadline
    from public.daily_tasks d
    left join public.daily_progress p on p.task_id = d.id
    where d.student_id = p_student and d.deadline < current_date
      and coalesce(p.status, 'pending') <> 'completed' and p.rescheduled_to is null
  loop
    v_n := v_n + private.remind(v_user, p_student, 'missed_deadline', 'Task deadline passed: ' || r.title,
      'The deadline was ' || r.deadline::text, 'daily_tasks', r.id, 'misst:' || r.id);
  end loop;

  -- 3. tests (or retests) in the next 3 days
  for r in
    select t.id, coalesce(t.title, 'Test ' || t.test_number::text) as label,
           case when t.retest_date between current_date and current_date + 3 then t.retest_date else t.test_date end as on_date
    from public.tests t
    left join public.test_results tr on tr.test_id = t.id
    where t.student_id = p_student
      and (t.retest_date between current_date and current_date + 3
           or (tr.id is null and t.test_date between current_date and current_date + 3))
  loop
    v_n := v_n + private.remind(v_user, p_student, 'upcoming_test', 'Upcoming: ' || r.label,
      'On ' || r.on_date::text, 'tests', r.id, 'ut:' || r.id || ':' || r.on_date::text);
  end loop;

  -- 4. revision: mastered chapters not touched for 14+ days (one reminder per chapter per 14-day period, at most 5 per call)
  for r in
    select ch.id, ch.name, floor(extract(epoch from (now() - cp.stage_updated_at)) / 1209600)::int as bucket
    from public.chapter_progress cp join public.chapters ch on ch.id = cp.chapter_id
    where cp.student_id = p_student and cp.stage = 'mastered' and ch.is_active
      and cp.stage_updated_at <= now() - interval '14 days'
    order by cp.stage_updated_at
    limit 5
  loop
    v_n := v_n + private.remind(v_user, p_student, 'revision_reminder', 'Time to revise: ' || r.name,
      'You mastered this a while ago. A short revision keeps it fresh.', 'chapters', r.id, 'rev:' || r.id || ':' || r.bucket);
  end loop;

  -- 5. goals: reminder time reached, or target date within 2 days
  for r in
    select g.id, g.title, coalesce(g.remind_at::text, g.target_date::text) as due
    from public.personal_goals g
    where g.student_id = p_student and g.status = 'active'
      and ((g.remind_at is not null and g.remind_at <= now())
           or (g.target_date between current_date and current_date + 2))
  loop
    v_n := v_n + private.remind(v_user, p_student, 'goal_reminder', 'Goal: ' || r.title,
      'Due ' || r.due, 'personal_goals', r.id, 'goal:' || r.id || ':' || r.due);
  end loop;

  return v_n;
end
$$;

-- Builds (or refreshes) a stored report from real records.
-- p_type: weekly | monthly | chapter_improvement | self_study
create or replace function public.generate_report(
  p_student uuid, p_type text, p_start date, p_end date,
  p_subject uuid default null, p_chapter uuid default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_subject uuid := p_subject;
  v_chapter uuid := p_chapter;
  v_id      uuid;
  v_data    jsonb;
  v_part    jsonb;
  v_ctx     jsonb;
begin
  if not (private.is_my_student(p_student) or private.teacher_owns(p_student)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_type not in ('weekly', 'monthly', 'chapter_improvement', 'self_study') then
    raise exception 'Unknown report type' using errcode = '22023';
  end if;
  if p_end < p_start or p_end - p_start > 92 then
    raise exception 'Choose a period of at most 92 days' using errcode = '23514';
  end if;

  if p_type = 'chapter_improvement' then
    if v_chapter is null then raise exception 'Choose a chapter' using errcode = '23514'; end if;
    select c.subject_id into v_subject from public.chapters c where c.id = v_chapter;
    if v_subject is null then raise exception 'Chapter not found' using errcode = '23503'; end if;
  else
    v_subject := null; v_chapter := null;
  end if;

  v_data := jsonb_build_object('generated_for', p_type, 'period_start', p_start, 'period_end', p_end);

  if p_type = 'chapter_improvement' then
    select jsonb_build_object('chapter', c.chapter_no || '. ' || c.name, 'subject', s.name,
                              'stage', cp.stage, 'target_date', c.target_date)
      into v_ctx
    from public.chapters c join public.subjects s on s.id = c.subject_id
    left join public.chapter_progress cp on cp.chapter_id = c.id and cp.student_id = p_student
    where c.id = v_chapter;
    v_data := v_data || jsonb_build_object('context', v_ctx);

    select coalesce(jsonb_agg(jsonb_build_object(
             'title', coalesce(d.title, 'Test ' || d.test_number::text), 'date', d.test_date, 'percentage', d.percentage,
             'band', d.band, 'verification', d.verification_status, 'diagnostic', d.is_diagnostic)
           order by d.test_date, d.test_number), '[]'::jsonb)
      into v_part
    from public.v_tests_detail d
    where d.student_id = p_student and d.chapter_id = v_chapter and d.percentage is not null;
    v_data := v_data || jsonb_build_object('tests', v_part);

    select coalesce(jsonb_agg(jsonb_build_object(
             'label', m.mistake_code, 'type', m.mistake_type, 'occurrences', r.occurrences, 'severity', r.severity,
             'resolved', r.all_resolved, 'last_seen', r.last_seen)
           order by r.occurrences desc), '[]'::jsonb)
      into v_part
    from public.v_mistake_recurrence r
    join lateral (select mm.mistake_code, mm.mistake_type from public.mistakes mm
                  where mm.student_id = r.student_id and mm.chapter_id = r.chapter_id and mm.mistake_code = r.mistake_code
                  order by mm.occurred_on desc limit 1) m on true
    where r.student_id = p_student and r.chapter_id = v_chapter;
    v_data := v_data || jsonb_build_object('mistake_patterns', v_part);

    v_data := v_data || jsonb_build_object(
      'feedback_entries', (select count(*) from public.teacher_feedback f where f.student_id = p_student and f.chapter_id = v_chapter),
      'study_minutes',    (select coalesce(sum(duration_minutes), 0) from public.study_sessions s where s.student_id = p_student and s.chapter_id = v_chapter));
  else
    -- tasks
    select jsonb_build_object(
             'assigned', count(*),
             'completed', count(*) filter (where p.status = 'completed'),
             'partial', count(*) filter (where p.status = 'partially_completed'),
             'not_completed', count(*) filter (where p.status = 'not_completed'),
             'not_updated', count(*) filter (where p.status is null or p.status = 'pending'),
             'hours', coalesce(sum(p.hours_spent), 0),
             'questions_solved', coalesce(sum(p.questions_solved), 0))
      into v_part
    from public.daily_tasks d left join public.daily_progress p on p.task_id = d.id
    where d.student_id = p_student and d.task_date between p_start and p_end;
    v_data := v_data || jsonb_build_object('tasks', v_part);

    -- study sessions
    select jsonb_build_object(
             'minutes', coalesce(sum(s.duration_minutes), 0), 'sessions', count(*),
             'self_study_minutes', coalesce(sum(s.duration_minutes) filter (where s.self_study_period_id is not null), 0),
             'by_subject', coalesce((select jsonb_agg(jsonb_build_object('subject', x.name, 'minutes', x.mins) order by x.mins desc)
                                     from (select coalesce(sb.name, 'General') as name, sum(s2.duration_minutes) as mins
                                           from public.study_sessions s2 left join public.subjects sb on sb.id = s2.subject_id
                                           where s2.student_id = p_student and s2.session_date between p_start and p_end
                                           group by 1) x), '[]'::jsonb))
      into v_part
    from public.study_sessions s
    where s.student_id = p_student and s.session_date between p_start and p_end;
    v_data := v_data || jsonb_build_object('study', v_part);

    -- tests in the period
    select jsonb_build_object(
             'list', coalesce(jsonb_agg(jsonb_build_object(
               'title', coalesce(d.title, 'Test ' || d.test_number::text), 'subject', sb.name,
               'chapter', ch.chapter_no || '. ' || ch.name, 'date', d.test_date, 'percentage', d.percentage,
               'band', d.band, 'verification', d.verification_status, 'diagnostic', d.is_diagnostic)
               order by d.test_date), '[]'::jsonb),
             'verified_average', round(avg(d.percentage) filter (where d.verification_status in ('verified', 'corrected')), 1),
             'unverified_count', count(*) filter (where d.verification_status = 'unverified'))
      into v_part
    from public.v_tests_detail d
    join public.subjects sb on sb.id = d.subject_id
    left join public.chapters ch on ch.id = d.chapter_id
    where d.student_id = p_student and d.test_date between p_start and p_end and d.percentage is not null;
    v_data := v_data || jsonb_build_object('tests', v_part);

    -- mistakes
    select jsonb_build_object(
             'logged', (select count(*) from public.mistakes m where m.student_id = p_student and m.occurred_on between p_start and p_end),
             'by_type', coalesce((select jsonb_agg(jsonb_build_object('type', y.mistake_type, 'count', y.n) order by y.n desc)
                                  from (select m.mistake_type, count(*) as n from public.mistakes m
                                        where m.student_id = p_student and m.occurred_on between p_start and p_end group by 1) y), '[]'::jsonb),
             'active_repeats', coalesce((select jsonb_agg(jsonb_build_object(
                                  'label', r.mistake_code, 'chapter', ch.chapter_no || '. ' || ch.name, 'occurrences', r.occurrences, 'severity', r.severity)
                                  order by r.occurrences desc)
                                from public.v_mistake_recurrence r join public.chapters ch on ch.id = r.chapter_id
                                where r.student_id = p_student and r.occurrences >= 2 and not r.all_resolved), '[]'::jsonb))
      into v_part;
    v_data := v_data || jsonb_build_object('mistakes', v_part);

    -- chapter snapshot as of today
    select jsonb_build_object(
             'total', count(*),
             'mastered', count(*) filter (where cp.stage = 'mastered'),
             'overdue', count(*) filter (where ch.target_date < current_date and cp.stage <> 'mastered'),
             'average_progress', coalesce(round(avg((array_position(enum_range(null::public.chapter_stage), cp.stage) - 1) * 100.0 / 7), 1), 0),
             'moved_in_period', count(*) filter (where cp.stage_updated_at::date between p_start and p_end and cp.stage <> 'not_started'))
      into v_part
    from public.chapter_progress cp join public.chapters ch on ch.id = cp.chapter_id
    where cp.student_id = p_student and ch.is_active;
    v_data := v_data || jsonb_build_object('chapters', v_part);

    -- doubts, feedback, reflections
    v_data := v_data || jsonb_build_object(
      'doubts', jsonb_build_object(
        'raised', (select count(*) from public.doubts d where d.student_id = p_student and d.created_at::date between p_start and p_end),
        'answered', (select count(*) from public.doubts d where d.student_id = p_student and d.answered_at::date between p_start and p_end),
        'open_now', (select count(*) from public.doubts d where d.student_id = p_student and d.status = 'open')),
      'feedback_entries', (select count(*) from public.teacher_feedback f where f.student_id = p_student and f.session_date between p_start and p_end),
      'reflections', (select count(*) from public.daily_reflections f where f.student_id = p_student and f.reflection_date between p_start and p_end));

    if p_type = 'self_study' then
      select jsonb_build_object(
               'periods', count(*),
               'list', coalesce(jsonb_agg(jsonb_build_object('started', sp.started_at, 'ended', sp.ended_at, 'note', sp.note) order by sp.started_at), '[]'::jsonb))
        into v_part
      from public.self_study_periods sp
      where sp.student_id = p_student and sp.started_at::date <= p_end and coalesce(sp.ended_at::date, current_date) >= p_start;
      v_data := v_data || jsonb_build_object('self_study', v_part || jsonb_build_object(
        'doubts_raised_during', (select count(*) from public.doubts d where d.student_id = p_student and d.raised_during_self_study and d.created_at::date between p_start and p_end),
        'mistakes_logged_by_student', (select count(*) from public.mistakes m where m.student_id = p_student and m.source = 'student' and m.created_at::date between p_start and p_end),
        'marks_awaiting_verification', (select count(*) from public.test_results r where r.student_id = p_student and r.verification_status = 'unverified')));
    end if;
  end if;

  select w.id into v_id from public.weekly_reports w
  where w.student_id = p_student and w.report_type = p_type and w.period_start = p_start
    and w.subject_id is not distinct from v_subject and w.chapter_id is not distinct from v_chapter;

  if v_id is null then
    insert into public.weekly_reports (student_id, report_type, period_start, period_end, subject_id, chapter_id, data, generated_by)
    values (p_student, p_type, p_start, p_end, v_subject, v_chapter, v_data, auth.uid())
    returning id into v_id;
  else
    update public.weekly_reports
       set data = v_data, period_end = p_end, generated_by = auth.uid(), generated_at = now()
     where id = v_id;
  end if;
  return v_id;
end
$$;

revoke all on function private.remind(uuid, uuid, text, text, text, text, uuid, text) from public, anon, authenticated;
revoke all on function public.generate_reminders(uuid) from public, anon;
revoke all on function public.generate_report(uuid, text, date, date, uuid, uuid) from public, anon;
grant execute on function public.generate_reminders(uuid) to authenticated;
grant execute on function public.generate_report(uuid, text, date, date, uuid, uuid) to authenticated;
