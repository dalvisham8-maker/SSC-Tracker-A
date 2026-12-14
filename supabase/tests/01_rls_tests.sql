-- =====================================================================
-- 01_rls_tests.sql  (LOCAL: run after 00_local_supabase_shim.sql + all migrations)
--
-- Simulates two teachers (T1, T2), two linked students (A owned by T1,
-- B owned by T2) and one unlinked sign-up (X). Each check switches to a
-- real database role + JWT user id, so Row Level Security, grants and
-- triggers are exercised exactly as the API would exercise them.
--
-- Run:  psql -v ON_ERROR_STOP=1 -f supabase/tests/01_rls_tests.sql
-- Exits non-zero if any check fails.
-- =====================================================================
\set ON_ERROR_STOP on
\pset pager off

drop schema if exists t cascade;
create schema t;
create table t.results (n serial primary key, label text, ok boolean, detail text);
create table t.kv (k text primary key, v text);
grant usage on schema t to public;
grant select, insert, update, delete on t.kv to public;

create function t.record(p_label text, p_ok boolean, p_detail text) returns void
language plpgsql security definer as $$
begin insert into t.results (label, ok, detail) values (p_label, coalesce(p_ok, false), p_detail); end $$;
create function t.v(k text) returns text language sql stable security definer as $$ select v from t.kv where t.kv.k = $1 $$;
create function t.u(k text) returns uuid language sql stable security definer as $$ select v::uuid from t.kv where t.kv.k = $1 $$;

create function t.as_user(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, false);
  perform set_config('request.jwt.claim.sub', p_uid::text, false);
  execute 'reset role'; execute 'set role authenticated';
end $$;
create function t.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', false); perform set_config('request.jwt.claim.sub', '', false);
  execute 'reset role'; execute 'set role anon';
end $$;
create function t.as_nobody() returns void language plpgsql as $$   -- authenticated role, no user in the JWT
begin
  perform set_config('request.jwt.claims', '', false); perform set_config('request.jwt.claim.sub', '', false);
  execute 'reset role'; execute 'set role authenticated';
end $$;
create function t.as_admin() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', false); perform set_config('request.jwt.claim.sub', '', false);
  execute 'reset role';
end $$;

-- statement must FAIL (any error: RLS violation, permission denied, trigger rule...)
create function t.throws(p_sql text, p_label text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
    raise exception '__no_error__';
  exception when others then
    if sqlerrm = '__no_error__' then perform t.record(p_label, false, 'expected an error but it succeeded');
    else perform t.record(p_label, true, sqlerrm); end if;
  end;
end $$;
-- DML must touch exactly N rows
create function t.affects(p_sql text, p_n int, p_label text) returns void language plpgsql as $$
declare n int;
begin
  begin
    execute p_sql; get diagnostics n = row_count;
    perform t.record(p_label, n = p_n, 'rows=' || n || ' expected=' || p_n);
  exception when others then perform t.record(p_label, false, 'unexpected error: ' || sqlerrm); end;
end $$;
-- query returning one value must equal expected text
create function t.val(p_sql text, p_expected text, p_label text) returns void language plpgsql as $$
declare r text;
begin
  begin
    execute p_sql into r;
    perform t.record(p_label, r is not distinct from p_expected, 'got=' || coalesce(r, 'NULL') || ' expected=' || coalesce(p_expected, 'NULL'));
  exception when others then perform t.record(p_label, false, 'unexpected error: ' || sqlerrm); end;
end $$;
-- query returning one boolean must be true
create function t.truthy(p_sql text, p_label text) returns void language plpgsql as $$
declare r boolean;
begin
  begin
    execute p_sql into r;
    perform t.record(p_label, coalesce(r, false), 'query returned ' || coalesce(r::text, 'NULL'));
  exception when others then perform t.record(p_label, false, 'unexpected error: ' || sqlerrm); end;
end $$;

-- ---------------------------------------------------------------- SETUP (admin)
select t.as_admin();
insert into t.kv values
  ('t1','10000000-0000-0000-0000-000000000001'), ('t2','10000000-0000-0000-0000-000000000002'),
  ('ua','20000000-0000-0000-0000-000000000001'), ('ub','20000000-0000-0000-0000-000000000002'),
  ('ux','20000000-0000-0000-0000-000000000003');
insert into auth.users (id, email) values
  (t.u('t1'), 't1@test'), (t.u('t2'), 't2@test'), (t.u('ua'), 'ua@test'), (t.u('ub'), 'ub@test');
-- X tries to sign up as a teacher through metadata: must be ignored
insert into auth.users (id, email, raw_user_meta_data) values (t.u('ux'), 'ux@test', '{"role":"teacher","full_name":"Mallory"}');
update public.profiles set role = 'teacher' where id in (t.u('t1'), t.u('t2'));   -- the documented manual promotion

select t.val($q$select role from public.profiles where id = t.u('ux')$q$, 'student', 'signup metadata cannot make a teacher');
select t.val($q$select role from public.profiles where id = t.u('t1')$q$, 'teacher', 'manual promotion works');

-- ---------------------------------------------------------------- 1. IDENTITY
select t.as_user(t.u('ua'));
select t.throws($q$update public.profiles set role = 'teacher' where id = t.u('ua')$q$, '1.1 user cannot promote self to teacher');
select t.throws($q$select public.create_student_profile('Hacker')$q$, '1.2 student cannot create student profiles');
select t.val($q$select count(*)::text from public.profiles$q$, '1', '1.3 user sees only own profile');
select t.as_user(t.u('ux'));
select t.val($q$select count(*)::text from public.subjects$q$, '0', '1.4 unlinked sign-up sees no syllabus');
select t.as_anon();
select t.throws($q$select * from public.students$q$, '1.5 anon has no table access');
select t.as_nobody();
select t.val($q$select count(*)::text from public.students$q$, '0', '1.6 JWT without user sees no rows');

-- ---------------------------------------------------------------- 2. TEACHERS CREATE STUDENTS + INVITES
select t.as_user(t.u('t1'));
with r as (select public.create_student_profile('Asha Test', false) j),
     a as (insert into t.kv select 'sa', j->>'student_id' from r returning 1)
insert into t.kv select 'code_a', j->>'invite_code' from r;
select t.as_user(t.u('t2'));
with r as (select public.create_student_profile('Bela Test', false) j),
     a as (insert into t.kv select 'sb', j->>'student_id' from r returning 1)
insert into t.kv select 'code_b', j->>'invite_code' from r;

select t.as_user(t.u('ux'));
select t.throws($q$select public.claim_student_invite('NOTACODE')$q$, '2.1 invalid invite code rejected');
select t.as_user(t.u('ua'));
select t.val($q$select public.claim_student_invite(t.v('code_a'))::text$q$, (select v from t.kv where k='sa'), '2.2 student A claims invite');
select t.throws($q$select public.claim_student_invite(t.v('code_a'))$q$, '2.3 used invite cannot be reused by same user');
select t.as_user(t.u('ux'));
select t.throws($q$select public.claim_student_invite(t.v('code_a'))$q$, '2.4 used invite cannot be claimed by another user');
select t.as_user(t.u('ub'));
select t.val($q$select public.claim_student_invite(t.v('code_b'))::text$q$, (select v from t.kv where k='sb'), '2.5 student B claims invite');
select t.as_user(t.u('t1'));
select t.throws($q$select public.claim_student_invite(t.v('code_b'))$q$, '2.6 teacher account cannot claim student invite');

-- ---------------------------------------------------------------- 3. SYLLABUS (teacher-owned)
select t.as_user(t.u('t1'));
with c as (insert into public.chapters (subject_id, chapter_no, name)
           select id, '1', 'Geo Test Chapter 1' from public.subjects where name = 'Geography' returning id)
insert into t.kv select 'g1', id::text from c;
with c as (insert into public.chapters (subject_id, chapter_no, name)
           select id, '2', 'Geo Test Chapter 2' from public.subjects where name = 'Geography' returning id)
insert into t.kv select 'g2', id::text from c;
with c as (insert into public.chapters (subject_id, chapter_no, name)
           select id, '1', 'Math Test Chapter 1' from public.subjects where name = 'Mathematics Part I' returning id)
insert into t.kv select 'm1', id::text from c;

select t.as_user(t.u('ua'));
select t.throws($q$insert into public.chapters (subject_id, chapter_no, name) select id, '9', 'x' from public.subjects limit 1$q$, '3.1 student cannot add chapters');
select t.affects($q$update public.chapters set name = 'hacked'$q$, 0, '3.2 student cannot edit chapters');
select t.affects($q$delete from public.subjects$q$, 0, '3.3 student cannot delete subjects');
select t.val($q$select count(*)::text from public.chapters$q$, '3', '3.4 student can read syllabus');
select t.val($q$select count(*)::text from public.chapter_progress$q$, '3', '3.5 progress rows auto-created for every chapter');
select t.throws($q$insert into public.chapter_progress (student_id, chapter_id) values (t.u('sa'), t.u('g1'))$q$, '3.6 student cannot insert progress rows');

-- ---------------------------------------------------------------- 4. DAILY TASKS
select t.as_user(t.u('t1'));
with x as (insert into public.daily_tasks (student_id, task_date, subject_id, chapter_id, title, homework, deadline)
           values (t.u('sa'), '2026-12-02', (select subject_id from public.chapters where id = t.u('g1')), t.u('g1'),
                   'Read Geo ch 1', 'Solve exercise 1', '2026-12-04') returning id)
insert into t.kv select 'task_t', id::text from x;
select t.as_user(t.u('t2'));
select t.val($q$select count(*)::text from public.daily_tasks$q$, '0', '4.1 other teacher cannot see my student tasks');
select t.throws($q$insert into public.daily_tasks (student_id, task_date, title) values (t.u('sa'), '2026-12-02', 'sneaky')$q$, '4.2 other teacher cannot assign tasks to my student');
select t.val($q$select count(*)::text from public.students$q$, '1', '4.3 teacher sees only own students');

select t.as_user(t.u('ua'));
select t.val($q$select count(*)::text from public.daily_tasks$q$, '1', '4.4 student sees assigned task');
select t.affects($q$update public.daily_tasks set title = 'changed' where id = t.u('task_t')$q$, 0, '4.5 student cannot edit teacher task');
select t.affects($q$delete from public.daily_tasks where id = t.u('task_t')$q$, 0, '4.6 student cannot delete teacher task');
select t.affects($q$insert into public.daily_progress (task_id, status, hours_spent, questions_solved) values (t.u('task_t'), 'partially_completed', 1.5, 8)$q$, 1, '4.7 student records progress on teacher task');
select t.affects($q$update public.daily_progress set status = 'completed', revision_done = true where task_id = t.u('task_t')$q$, 1, '4.8 student completes task');
select t.truthy($q$select completed_at is not null from public.daily_progress where task_id = t.u('task_t')$q$, '4.9 completed_at set automatically');
select t.throws($q$update public.daily_progress set teacher_remark = 'I am great' where task_id = t.u('task_t')$q$, '4.10 student cannot write teacher remark');
select t.affects($q$update public.daily_progress set status = 'not_completed', rescheduled_to = '2026-12-05' where task_id = t.u('task_t')$q$, 1, '4.11 student reschedules incomplete task');
-- her own task, with a forged source
select t.affects($q$insert into public.daily_tasks (student_id, task_date, title, source) values (t.u('sa'), '2026-12-03', 'My own revision', 'teacher')$q$, 1, '4.12 student adds own task');
select t.val($q$select source from public.daily_tasks where title = 'My own revision'$q$, 'student', '4.13 forged source is overwritten with student');
select t.affects($q$update public.daily_tasks set title = 'My own revision v2' where title = 'My own revision'$q$, 1, '4.14 student edits own task');
select t.throws($q$update public.daily_tasks set source = 'teacher' where title = 'My own revision v2'$q$, '4.15 student cannot re-label own task as teacher task');
select t.throws($q$insert into public.daily_tasks (student_id, task_date, title) values (t.u('sb'), '2026-12-03', 'for B')$q$, '4.16 student cannot add tasks for another student');
select t.throws($q$insert into public.daily_progress (task_id, status) values (t.u('task_t'), 'completed')$q$, '4.17 duplicate progress row blocked (one per task)');
select t.as_user(t.u('t1'));
select t.val($q$select status from public.daily_progress where task_id = t.u('task_t')$q$, 'not_completed', '4.18 teacher sees what was missed');
select t.affects($q$update public.daily_progress set teacher_remark = 'Please redo tomorrow' where task_id = t.u('task_t')$q$, 1, '4.19 teacher writes remark');
select t.as_user(t.u('ub'));
select t.val($q$select count(*)::text from public.daily_tasks where student_id = t.u('sa')$q$, '0', '4.20 student B cannot see student A tasks');

-- ---------------------------------------------------------------- 5. TESTS & MARKS
select t.as_user(t.u('t1'));
with x as (insert into public.tests (student_id, subject_id, chapter_id, test_type, test_date, total_marks)
           values (t.u('sa'), (select subject_id from public.chapters where id = t.u('g1')), t.u('g1'), 'chapter', '2026-12-02', 50) returning id)
insert into t.kv select 'test_t', id::text from x;
select t.val($q$select test_number::text from public.tests where id = t.u('test_t')$q$, '1', '5.1 test number auto-assigned');
select t.as_user(t.u('t2'));
with x as (insert into public.tests (student_id, subject_id, chapter_id, test_type, test_date, total_marks)
           values (t.u('sb'), (select subject_id from public.chapters where id = t.u('g1')), t.u('g1'), 'chapter', '2026-12-02', 50) returning id)
insert into t.kv select 'test_b', id::text from x;

select t.as_user(t.u('ua'));
select t.affects($q$update public.tests set total_marks = 5 where id = t.u('test_t')$q$, 0, '5.2 student cannot edit teacher test');
select t.affects($q$delete from public.tests where id = t.u('test_t')$q$, 0, '5.3 student cannot delete teacher test');
-- student enters her marks, trying to forge "verified"
select t.affects($q$insert into public.test_results (test_id, marks_obtained, verification_status, entered_by_role, verified_by, teacher_comments)
                    values (t.u('test_t'), 30, 'verified', 'teacher', t.u('t1'), 'great job')$q$, 1, '5.4 student can add marks for a test she took');
select t.val($q$select verification_status || ':' || percentage || ':' || band || ':' || coalesce(teacher_comments, 'none') from public.test_results where test_id = t.u('test_t')$q$,
             'unverified:60.00:satisfactory:none', '5.5 forged verification/comments stripped; percentage + band computed');
select t.throws($q$update public.test_results set teacher_comments = 'x' where test_id = t.u('test_t')$q$, '5.6 student cannot write teacher comments');
select t.throws($q$update public.test_results set verification_status = 'verified' where test_id = t.u('test_t')$q$, '5.7 student cannot verify own marks');
select t.throws($q$update public.test_results set marks_obtained = 60 where test_id = t.u('test_t')$q$, '5.8 marks above total rejected');
select t.affects($q$update public.test_results set marks_obtained = 35 where test_id = t.u('test_t')$q$, 1, '5.9 student can fix her own unverified marks');
select t.throws($q$insert into public.test_results (test_id, marks_obtained) values (t.u('test_b'), 10)$q$, '5.10 student cannot enter marks on another student''s test');

-- student's own tests
select t.affects($q$insert into public.tests (student_id, subject_id, chapter_id, test_type, test_date, total_marks, source)
                    select t.u('sa'), subject_id, id, 'chapter', '2026-12-05', 20, 'teacher' from public.chapters where id = t.u('g1')$q$, 1, '5.11 student records a test she took');
select t.val($q$select source from public.tests where test_date = '2026-12-05'$q$, 'student', '5.12 forged test source overwritten');
select t.affects($q$update public.test_results set marks_obtained = marks_obtained where test_id = t.u('test_t')$q$, 1, '5.13 sanity: update own result');
with x as (select id from public.tests where test_date = '2026-12-05')
insert into t.kv select 'test_s1', id::text from x;
select t.affects($q$insert into public.test_results (test_id, marks_obtained) values (t.u('test_s1'), 18)$q$, 1, '5.14 student result s1 = 18/20');
select t.affects($q$insert into public.tests (student_id, subject_id, chapter_id, test_type, test_date, total_marks)
                    select t.u('sa'), subject_id, id, 'chapter', '2026-12-08', 20 from public.chapters where id = t.u('g1')$q$, 1, '5.15 second student test');
with x as (select id from public.tests where test_date = '2026-12-08')
insert into t.kv select 'test_s2', id::text from x;
select t.affects($q$insert into public.test_results (test_id, marks_obtained) values (t.u('test_s2'), 5)$q$, 1, '5.16 student result s2 = 5/20 (critical)');
select t.val($q$select string_agg(is_diagnostic::text, ',' order by test_number) from public.v_tests_detail where chapter_id = t.u('g1')$q$,
             'true,false,false', '5.17 first test is the diagnostic test');
select t.throws($q$update public.tests set source = 'teacher' where id = t.u('test_s1')$q$, '5.18 test source is immutable');
select t.affects($q$update public.tests set title = 'my unit test' where id = t.u('test_s2')$q$, 1, '5.19 student edits her own test');

select t.as_user(t.u('t1'));
select t.affects($q$update public.test_results set verification_status = 'verified' where test_id = t.u('test_t')$q$, 1, '5.20 teacher verifies student marks');
select t.val($q$select verification_status from public.test_results where test_id = t.u('test_t')$q$, 'verified', '5.21 status is verified');
select t.as_user(t.u('ua'));
select t.affects($q$update public.test_results set marks_obtained = 50 where test_id = t.u('test_t')$q$, 0, '5.22 verified marks are locked for student (RLS hides row, 0 updated)');
select t.truthy($q$select marks_obtained <> 50 from public.test_results where test_id = t.u('test_t')$q$, '5.22b verified marks unchanged after student attempt');
select t.affects($q$delete from public.test_results where test_id = t.u('test_t')$q$, 0, '5.23 student cannot delete verified marks');
select t.as_user(t.u('t1'));
select t.affects($q$update public.test_results set marks_obtained = 32, teacher_comments = 'Check units', main_weaknesses = 'Map reading' where test_id = t.u('test_t')$q$, 1, '5.24 teacher corrects marks');
select t.val($q$select verification_status || ':' || student_entered_marks || ':' || percentage from public.test_results where test_id = t.u('test_t')$q$,
             'corrected:35.00:64.00', '5.25 correction keeps the student''s original entry');
select t.affects($q$update public.test_results set verification_status = 'verified' where test_id = t.u('test_s1')$q$, 1, '5.26 teacher verifies s1');
select t.throws($q$update public.test_results set verification_status = 'unverified' where test_id = t.u('test_s1')$q$, '5.27 verified marks cannot be un-verified');
select t.throws($q$update public.tests set total_marks = 4 where id = t.u('test_s2')$q$, '5.28 shrinking total below recorded marks is rejected');
select t.as_user(t.u('ua'));
select t.affects($q$delete from public.tests where id = t.u('test_s1')$q$, 0, '5.29 test with verified result is locked');
select t.affects($q$update public.tests set title = 'x' where id = t.u('test_s1')$q$, 0, '5.30 test with verified result cannot be edited');
select t.as_user(t.u('ub'));
select t.val($q$select count(*)::text from public.tests where student_id = t.u('sa')$q$, '0', '5.31 student B cannot see student A tests');
select t.val($q$select count(*)::text from public.test_results where student_id = t.u('sa')$q$, '0', '5.32 student B cannot see student A marks');

-- ---------------------------------------------------------------- 6. MISTAKES
select t.as_user(t.u('ua'));
select t.affects($q$insert into public.mistakes (student_id, subject_id, chapter_id, test_id, mistake_type, mistake_code, description, teacher_explanation)
                    select t.u('sa'), subject_id, id, t.u('test_s1'), 'calculation', '  Sign Error ', 'Dropped a minus sign', 'forged explanation'
                    from public.chapters where id = t.u('g1')$q$, 1, '6.1 student logs a mistake');
select t.val($q$select mistake_code || ':' || coalesce(teacher_explanation, 'none') || ':' || source from public.mistakes limit 1$q$,
             'sign-error:none:student', '6.2 code normalised, forged teacher explanation stripped');
select t.val($q$select occurrences || ':' || severity from public.v_mistake_recurrence where mistake_code = 'sign-error'$q$, '1:logged', '6.3 first occurrence = LOGGED');
select t.affects($q$insert into public.mistakes (student_id, subject_id, chapter_id, test_id, mistake_type, mistake_code, description)
                    select t.u('sa'), subject_id, id, t.u('test_s1'), 'calculation', 'sign-error', 'Same error, other question, same test'
                    from public.chapters where id = t.u('g1')$q$, 1, '6.4 same error twice in one test');
select t.val($q$select occurrences || ':' || severity from public.v_mistake_recurrence where mistake_code = 'sign-error'$q$, '1:logged', '6.5 same test counts once');
select t.affects($q$insert into public.mistakes (student_id, subject_id, chapter_id, test_id, mistake_type, mistake_code, description)
                    select t.u('sa'), subject_id, id, t.u('test_s2'), 'calculation', 'sign-error', 'Again'
                    from public.chapters where id = t.u('g1')$q$, 1, '6.6 same error in a second test');
select t.val($q$select occurrences || ':' || severity from public.v_mistake_recurrence where mistake_code = 'sign-error'$q$, '2:amber_warning', '6.7 second occurrence = AMBER WARNING');
select t.as_user(t.u('t1'));
select t.affects($q$insert into public.mistakes (student_id, subject_id, chapter_id, test_id, mistake_type, mistake_code, description, teacher_explanation)
                    select t.u('sa'), subject_id, id, t.u('test_t'), 'calculation', 'sign-error', 'Teacher saw it again', 'Check every sign line by line'
                    from public.chapters where id = t.u('g1')$q$, 1, '6.8 teacher logs mistake');
select t.val($q$select occurrences || ':' || severity from public.v_mistake_recurrence where mistake_code = 'sign-error'$q$, '3:red_repeated', '6.9 third occurrence = RED REPEATED');
select t.as_user(t.u('ua'));
select t.affects($q$insert into public.mistakes (student_id, subject_id, chapter_id, occurred_on, mistake_type, mistake_code, description)
                    select t.u('sa'), subject_id, id, '2026-12-09', 'calculation', 'sign-error', 'Practice sheet'
                    from public.chapters where id = t.u('g1')$q$, 1, '6.10 mistake found in self-study (no test)');
select t.val($q$select occurrences || ':' || severity from public.v_mistake_recurrence where mistake_code = 'sign-error'$q$, '4:high_priority', '6.11 fourth occurrence = HIGH PRIORITY');
select t.throws($q$update public.mistakes set description = 'edited' where source = 'teacher'$q$, '6.12 student cannot rewrite teacher-logged mistake');
select t.affects($q$update public.mistakes set student_note = 'I will practise', resolution_status = 'resolved' where source = 'teacher'$q$, 1, '6.13 student can add note + mark resolved on teacher-logged mistake');
select t.throws($q$update public.mistakes set teacher_explanation = 'mine' where source = 'student' and occurred_on = '2026-12-09'$q$, '6.14 student cannot write teacher explanation');
select t.affects($q$delete from public.mistakes where source = 'teacher'$q$, 0, '6.15 student cannot delete teacher-logged mistake');
select t.as_user(t.u('t1'));
select t.affects($q$update public.mistakes set teacher_explanation = 'Review sign rules' where source = 'student' and test_id = t.u('test_s1') and description like 'Same error%'$q$, 1, '6.16 teacher explains student-logged mistake');
select t.as_user(t.u('ua'));
select t.affects($q$delete from public.mistakes where description like 'Same error%'$q$, 0, '6.17 reviewed mistake cannot be deleted by student');
select t.affects($q$delete from public.mistakes where description = 'Dropped a minus sign'$q$, 1, '6.18 student can delete own un-reviewed mistake');
select t.as_user(t.u('ub'));
select t.val($q$select count(*)::text from public.mistakes where student_id = t.u('sa')$q$, '0', '6.19 student B cannot see student A mistakes');

-- ---------------------------------------------------------------- 7. CHAPTER PROGRESS GATES
select t.as_user(t.u('ua'));
select t.throws($q$update public.chapter_progress set stage = 'mastered' where chapter_id = t.u('g1')$q$, '7.1 cannot jump straight to mastered');
select t.throws($q$update public.chapter_progress set stage = 'practice_completed' where chapter_id = t.u('g1')$q$, '7.2 cannot skip theory stage');
select t.affects($q$update public.chapter_progress set stage = 'theory_completed' where chapter_id = t.u('g1')$q$, 1, '7.3 theory completed');
select t.affects($q$update public.chapter_progress set stage = 'practice_completed' where chapter_id = t.u('g1')$q$, 1, '7.4 practice completed');
select t.affects($q$update public.chapter_progress set stage = 'first_test_completed' where chapter_id = t.u('g1')$q$, 1, '7.5 first test completed (a result exists)');
select t.affects($q$update public.chapter_progress set stage = 'corrections_completed' where chapter_id = t.u('g1')$q$, 1, '7.6 corrections completed');
select t.affects($q$update public.chapter_progress set stage = 'revision_completed' where chapter_id = t.u('g1')$q$, 1, '7.7 revision completed');
select t.affects($q$update public.chapter_progress set stage = 'final_test_passed' where chapter_id = t.u('g1')$q$, 1, '7.8 final test passed (teacher-verified 64%)');
select t.affects($q$update public.chapter_progress set stage = 'mastered' where chapter_id = t.u('g1')$q$, 1, '7.9 mastered only after every stage');
select t.val($q$select stage || ':' || stage_source from public.chapter_progress where chapter_id = t.u('g1')$q$, 'mastered:student', '7.10 stage + source recorded');
select t.throws($q$update public.chapter_progress set student_note = 'ok', stage_source = 'teacher' where chapter_id = t.u('g1')$q$, '7.11 student cannot forge stage_source');
-- chapter without any test
select t.affects($q$update public.chapter_progress set stage = 'theory_completed' where chapter_id = t.u('g2')$q$, 1, '7.12 g2 theory');
select t.affects($q$update public.chapter_progress set stage = 'practice_completed' where chapter_id = t.u('g2')$q$, 1, '7.13 g2 practice');
select t.throws($q$update public.chapter_progress set stage = 'first_test_completed' where chapter_id = t.u('g2')$q$, '7.14 no test result = no "first test completed"');
select t.as_user(t.u('t1'));
select t.throws($q$update public.chapter_progress set stage = 'mastered' where chapter_id = t.u('g2') and student_id = t.u('sa')$q$, '7.15 teacher cannot skip stages either');
select t.affects($q$update public.chapter_progress set stage = 'theory_completed' where chapter_id = t.u('g2') and student_id = t.u('sa')$q$, 1, '7.16 teacher can move a chapter back');

-- gate: unverified marks do not count for the final test
select t.as_user(t.u('ua'));
select t.affects($q$insert into public.tests (student_id, subject_id, chapter_id, test_type, test_date, total_marks)
                    select t.u('sa'), subject_id, id, 'chapter', '2026-12-06', 10 from public.chapters where id = t.u('m1')$q$, 1, '7.17 student test in maths chapter');
with x as (select id from public.tests where chapter_id = t.u('m1'))
insert into t.kv select 'test_m', id::text from x;
select t.affects($q$insert into public.test_results (test_id, marks_obtained) values (t.u('test_m'), 9)$q$, 1, '7.18 student-entered 9/10 (unverified)');
select t.affects($q$update public.chapter_progress set stage = 'theory_completed' where chapter_id = t.u('m1')$q$, 1, '7.19 m1 theory');
select t.affects($q$update public.chapter_progress set stage = 'practice_completed' where chapter_id = t.u('m1')$q$, 1, '7.20 m1 practice');
select t.affects($q$update public.chapter_progress set stage = 'first_test_completed' where chapter_id = t.u('m1')$q$, 1, '7.21 m1 first test');
select t.affects($q$update public.chapter_progress set stage = 'corrections_completed' where chapter_id = t.u('m1')$q$, 1, '7.22 m1 corrections');
select t.affects($q$update public.chapter_progress set stage = 'revision_completed' where chapter_id = t.u('m1')$q$, 1, '7.23 m1 revision');
select t.throws($q$update public.chapter_progress set stage = 'final_test_passed' where chapter_id = t.u('m1')$q$, '7.24 unverified marks cannot pass the final test');

-- approval workflow
select t.as_user(t.u('t1'));
select t.affects($q$update public.students set approval_required = true where id = t.u('sa')$q$, 1, '7.25 teacher requires approval');
select t.as_user(t.u('ua'));
select t.throws($q$update public.chapter_progress set stage = 'final_test_passed' where chapter_id = t.u('m1')$q$, '7.26 direct change blocked when approval required');
select t.throws($q$update public.chapter_progress set approval_status = 'pending', requested_stage = 'final_test_passed' where chapter_id = t.u('m1')$q$, '7.27 request refused while marks unverified');
select t.as_user(t.u('t1'));
select t.affects($q$update public.test_results set verification_status = 'verified' where test_id = t.u('test_m')$q$, 1, '7.28 teacher verifies maths marks');
select t.as_user(t.u('ua'));
select t.affects($q$update public.chapter_progress set approval_status = 'pending', requested_stage = 'final_test_passed' where chapter_id = t.u('m1')$q$, 1, '7.29 student requests completion approval');
select t.val($q$select stage || ':' || approval_status from public.chapter_progress where chapter_id = t.u('m1')$q$, 'revision_completed:pending', '7.30 stage unchanged while pending');
select t.throws($q$update public.chapter_progress set approval_status = 'approved' where chapter_id = t.u('m1')$q$, '7.31 student cannot approve herself');
select t.throws($q$update public.chapter_progress set approval_status = 'pending', requested_stage = 'mastered' where chapter_id = t.u('m1')$q$, '7.32 conflicting second request refused');
select t.val($q$select requested_stage::text from public.chapter_progress where chapter_id = t.u('m1')$q$, 'final_test_passed', '7.32b still exactly one pending request');
select t.as_user(t.u('t1'));
select t.affects($q$update public.chapter_progress set approval_status = 'approved', review_note = 'Good' where chapter_id = t.u('m1') and student_id = t.u('sa')$q$, 1, '7.33 teacher approves');
select t.val($q$select stage || ':' || approval_status || ':' || coalesce(requested_stage::text, 'none') from public.chapter_progress where chapter_id = t.u('m1') and student_id = t.u('sa')$q$,
             'final_test_passed:approved:none', '7.34 approval moves the stage');
select t.as_user(t.u('ua'));
select t.affects($q$update public.chapter_progress set approval_status = 'pending', requested_stage = 'mastered' where chapter_id = t.u('m1')$q$, 1, '7.35 next request');
select t.affects($q$update public.chapter_progress set approval_status = 'none' where chapter_id = t.u('m1')$q$, 1, '7.36 student cancels request');
select t.affects($q$update public.chapter_progress set approval_status = 'pending', requested_stage = 'mastered' where chapter_id = t.u('m1')$q$, 1, '7.37 request again');
select t.as_user(t.u('t1'));
select t.affects($q$update public.chapter_progress set approval_status = 'rejected', review_note = 'Revise formulas first' where chapter_id = t.u('m1') and student_id = t.u('sa')$q$, 1, '7.38 teacher rejects');
select t.val($q$select stage || ':' || approval_status from public.chapter_progress where chapter_id = t.u('m1') and student_id = t.u('sa')$q$, 'final_test_passed:rejected', '7.39 rejected: stage unchanged');
select t.as_user(t.u('ub'));
select t.affects($q$update public.chapter_progress set stage = 'theory_completed' where student_id = t.u('sa')$q$, 0, '7.40 student B cannot touch student A progress');

-- ---------------------------------------------------------------- 8. FEEDBACK + PRIVATE NOTES
select t.as_user(t.u('t1'));
select t.affects($q$insert into public.teacher_feedback (student_id, understood, not_understood, homework_assigned, next_session_target)
                    values (t.u('sa'), 'Latitudes', 'Map scales', 'Ex 2', 'Scale problems')$q$, 1, '8.1 teacher writes feedback');
select t.affects($q$insert into public.teacher_private_notes (student_id, body) values (t.u('sa'), 'Parent meeting needed')$q$, 1, '8.2 teacher writes private note');
select t.as_user(t.u('ua'));
select t.val($q$select count(*)::text from public.teacher_feedback$q$, '1', '8.3 student reads official feedback');
select t.throws($q$insert into public.teacher_feedback (student_id, understood) values (t.u('sa'), 'I understood everything')$q$, '8.4 student cannot write feedback');
select t.affects($q$update public.teacher_feedback set understood = 'edited'$q$, 0, '8.5 student cannot edit feedback');
select t.affects($q$delete from public.teacher_feedback$q$, 0, '8.6 student cannot delete feedback');
select t.val($q$select count(*)::text from public.teacher_private_notes$q$, '0', '8.7 student cannot see private teacher notes');
select t.as_user(t.u('t2'));
select t.val($q$select count(*)::text from public.teacher_private_notes$q$, '0', '8.8 other teacher cannot see private notes');
select t.as_user(t.u('t1'));
select t.val($q$select count(*)::text from public.teacher_private_notes$q$, '1', '8.9 author sees private note');

-- ---------------------------------------------------------------- 9. DOUBTS
select t.as_user(t.u('ua'));
select t.affects($q$insert into public.doubts (student_id, chapter_id, question, status, teacher_answer)
                    values (t.u('sa'), t.u('g2'), 'What is a contour line?', 'answered', 'forged answer')$q$, 1, '9.1 student asks a doubt');
select t.val($q$select status || ':' || coalesce(teacher_answer, 'none') from public.doubts$q$, 'open:none', '9.2 forged answer/status stripped');
select t.affects($q$update public.doubts set question = 'What is a contour line on a map?'$q$, 1, '9.3 student edits open doubt');
select t.throws($q$update public.doubts set teacher_answer = 'self answer'$q$, '9.4 student cannot answer own doubt');
select t.as_user(t.u('t1'));
select t.affects($q$update public.doubts set teacher_answer = 'A line joining equal heights.'$q$, 1, '9.5 teacher answers');
select t.val($q$select status from public.doubts$q$, 'answered', '9.6 status moves to answered');
select t.as_user(t.u('ua'));
select t.throws($q$update public.doubts set question = 'rewrite history'$q$, '9.7 answered doubt cannot be rewritten');
select t.affects($q$update public.doubts set status = 'resolved'$q$, 1, '9.8 student marks answered doubt resolved');
select t.throws($q$update public.doubts set status = 'open'$q$, '9.9 cannot re-open by editing status');
select t.as_user(t.u('t2'));
select t.val($q$select count(*)::text from public.doubts$q$, '0', '9.10 other teacher cannot see doubts');

-- ---------------------------------------------------------------- 10. SELF-STUDY MODE + PERSONAL DATA
select t.as_user(t.u('ua'));
select t.throws($q$insert into public.study_sessions (student_id, duration_minutes, session_kind) values (t.u('sa'), 30, 'teacher_session')$q$, '10.1 student cannot fake a teacher session');
select t.throws($q$update public.students set self_study_mode = true where id = t.u('sa')$q$, '10.2 self_study_mode not directly writable');
select t.affects($q$update public.students set full_name = 'Renamed' where id = t.u('sa')$q$, 0, '10.3 student cannot rename her record (RLS hides row, 0 updated)');
select t.val($q$select full_name from public.students where id = t.u('sa')$q$, 'Asha Test', '10.3b name unchanged');
select t.as_user(t.u('t2'));
select t.throws($q$select public.set_self_study_mode(t.u('sa'), true)$q$, '10.4 other teacher cannot switch mode');
select t.as_user(t.u('ub'));
select t.throws($q$select public.set_self_study_mode(t.u('sa'), true)$q$, '10.5 other student cannot switch mode');
select t.as_user(t.u('ua'));
select t.val($q$select (public.set_self_study_mode(t.u('sa'), true, 'Teacher on leave')->>'self_study_mode')$q$, 'true', '10.6 student enables Self-Study Mode');
select t.affects($q$insert into public.study_sessions (student_id, subject_id, duration_minutes, notes) select t.u('sa'), id, 45, 'Read ch 2' from public.subjects where name = 'Geography'$q$, 1, '10.7 student logs study session');
select t.truthy($q$select self_study_period_id is not null from public.study_sessions$q$, '10.8 session attached to the open Self-Study period');
select t.affects($q$insert into public.doubts (student_id, question) values (t.u('sa'), 'Doubt raised while teacher away')$q$, 1, '10.9 doubt while teacher away');
select t.truthy($q$select raised_during_self_study from public.doubts where question like 'Doubt raised%'$q$, '10.10 doubt flagged as raised during self-study');
select t.affects($q$insert into public.personal_goals (student_id, title, remind_at) values (t.u('sa'), 'Finish Geography revision', now() + interval '1 day')$q$, 1, '10.11 personal goal + reminder');
select t.affects($q$insert into public.daily_reflections (student_id, went_well, difficulties) values (t.u('sa'), 'Finished maths', 'Maps')$q$, 1, '10.12 daily reflection');
select t.affects($q$insert into public.student_notes (student_id, title, body) values (t.u('sa'), 'Formula sheet', 'a2 + b2')$q$, 1, '10.13 study note');
select t.affects($q$insert into public.student_files (student_id, storage_path, file_name, mime_type, size_bytes, note_id)
                    select t.u('sa'), t.v('sa') || '/formulas.pdf', 'formulas.pdf', 'application/pdf', 1000, id from public.student_notes$q$, 1, '10.14 file metadata attached to own note');
select t.throws($q$insert into public.student_files (student_id, storage_path, file_name, mime_type, size_bytes) values (t.u('sa'), t.v('sb') || '/x.pdf', 'x.pdf', 'application/pdf', 10)$q$, '10.15 file path must sit in own folder');
select t.throws($q$insert into public.student_files (student_id, storage_path, file_name, mime_type, size_bytes) values (t.u('sa'), t.v('sa') || '/big.pdf', 'big.pdf', 'application/pdf', 99999999)$q$, '10.16 oversize file rejected');
select t.throws($q$insert into public.student_files (student_id, storage_path, file_name, mime_type, size_bytes) values (t.u('sa'), t.v('sa') || '/run.exe', 'run.exe', 'application/x-msdownload', 10)$q$, '10.17 executable file type rejected');
select t.affects($q$insert into storage.objects (bucket_id, name) values ('study-files', t.v('sa') || '/formulas.pdf')$q$, 1, '10.18 student uploads to own storage folder');
select t.throws($q$insert into storage.objects (bucket_id, name) values ('study-files', t.v('sb') || '/hack.pdf')$q$, '10.19 student cannot upload into another folder');
select t.as_user(t.u('ub'));
select t.affects($q$insert into public.student_notes (student_id, title) values (t.u('sb'), 'B note')$q$, 1, '10.20 B creates a note');
select t.val($q$select count(*)::text from public.student_notes where student_id = t.u('sa')$q$, '0', '10.21 B cannot read A notes');
select t.val($q$select count(*)::text from storage.objects$q$, '0', '10.22 B cannot read A files');
select t.as_user(t.u('ua'));
with x as (select id from public.student_notes where student_id = t.u('sb'))
select t.record('10.23 A cannot even see B notes', (select count(*) from x) = 0, 'visible=' || (select count(*) from x));
select t.as_user(t.u('t1'));
select t.val($q$select count(*)::text from public.student_notes$q$, '1', '10.24 teacher can read student notes');
select t.val($q$select count(*)::text from public.daily_reflections$q$, '1', '10.25 teacher can read reflections');
select t.val($q$select count(*)::text from storage.objects$q$, '1', '10.26 teacher can read student files');
select t.throws($q$insert into public.daily_reflections (student_id, went_well, reflection_date) values (t.u('sa'), 'teacher writing for her', '2026-12-20')$q$, '10.27 teacher cannot write student reflections');
select t.affects($q$update public.student_notes set body = 'changed'$q$, 0, '10.28 teacher cannot edit student notes');
select t.as_user(t.u('ua'));
select t.val($q$select (public.set_self_study_mode(t.u('sa'), false)->>'self_study_mode')$q$, 'false', '10.29 student ends Self-Study Mode');
select t.truthy($q$select ended_at is not null from public.self_study_periods$q$, '10.30 period closed with end time');

-- ---------------------------------------------------------------- 11. NOTIFICATIONS
select t.as_admin();
select t.truthy($q$select count(*) >= 1 from public.notifications where user_id = t.u('ua') and type = 'homework_assigned'$q$, '11.1 student notified of new homework');
select t.truthy($q$select count(*) >= 1 from public.notifications where user_id = t.u('ua') and type = 'teacher_feedback'$q$, '11.2 student notified of feedback');
select t.truthy($q$select count(*) >= 1 from public.notifications where user_id = t.u('ua') and type = 'doubt_answered'$q$, '11.3 student notified of answer');
select t.truthy($q$select count(*) >= 1 from public.notifications where user_id = t.u('ua') and type = 'repeated_mistake'$q$, '11.4 student notified of repeated mistake');
select t.truthy($q$select count(*) >= 1 from public.notifications where user_id = t.u('ua') and type = 'chapter_reviewed'$q$, '11.5 student notified of chapter review');
select t.truthy($q$select count(*) >= 1 from public.notifications where user_id = t.u('t1') and type = 'low_marks'$q$, '11.6 teacher notified of low marks (5/20)');
select t.truthy($q$select count(*) >= 1 from public.notifications where user_id = t.u('t1') and type = 'marks_unverified'$q$, '11.7 teacher notified of unverified marks');
select t.truthy($q$select count(*) >= 1 from public.notifications where user_id = t.u('t1') and type = 'doubt_raised'$q$, '11.8 teacher notified of doubt');
select t.truthy($q$select count(*) >= 1 from public.notifications where user_id = t.u('t1') and type = 'chapter_approval_requested'$q$, '11.9 teacher notified of approval request');
select t.truthy($q$select count(*) >= 1 from public.notifications where user_id = t.u('t1') and type = 'self_study_ended'$q$, '11.10 teacher notified when self-study ends');
select t.truthy($q$select count(*) = 0 from public.notifications where user_id = t.u('t2') and student_id = t.u('sa')$q$, '11.11 other teacher gets nothing about my student');
select t.as_user(t.u('ua'));
select t.throws($q$update public.notifications set title = 'forged'$q$, '11.12 student cannot edit notification text');
select t.truthy($q$select count(*) >= 1 from public.notifications where read_at is null$q$, '11.13a student has unread notifications of her own');
select t.affects($q$update public.notifications set read_at = now() where read_at is null$q$, (select count(*)::int from public.notifications where read_at is null), '11.13 student can mark her own notifications read');
select t.val($q$select count(*)::text from public.notifications where read_at is null$q$, '0', '11.13b none left unread');
select t.throws($q$insert into public.notifications (user_id, type, title) values (t.u('ua'), 'low_marks', 'fake')$q$, '11.14 student cannot create notifications');
select t.val($q$select count(*)::text from public.notifications where user_id = t.u('t1')$q$, '0', '11.15 student cannot read teacher notifications');

-- ---------------------------------------------------------------- 12. AUDIT LOG
select t.as_user(t.u('ua'));
select t.truthy($q$select count(*) > 0 from public.audit_log where actor_role = 'student'$q$, '12.1 student sees her own edit history');
select t.throws($q$update public.audit_log set actor_role = 'teacher'$q$, '12.2 audit log cannot be updated');
select t.throws($q$delete from public.audit_log$q$, '12.3 audit log cannot be deleted');
select t.throws($q$insert into public.audit_log (actor_role, table_name, action) values ('teacher', 'tests', 'UPDATE')$q$, '12.4 audit log cannot be forged');
select t.val($q$select count(*)::text from public.audit_log where student_id = t.u('sb')$q$, '0', '12.5 student cannot see another student''s history');
select t.val($q$select count(*)::text from public.audit_log where table_name = 'teacher_private_notes'$q$, '0', '12.6 private-note history hidden from student');
select t.as_user(t.u('t1'));
select t.truthy($q$select count(*) > 0 from public.audit_log where student_id = t.u('sa')$q$, '12.7 teacher sees student A history');
select t.val($q$select count(*)::text from public.audit_log where student_id = t.u('sb')$q$, '0', '12.8 teacher cannot see other teacher''s student history');
select t.as_admin();
select t.truthy($q$select exists (select 1 from public.audit_log where table_name = 'test_results' and action = 'UPDATE'
                                  and actor_role = 'teacher' and 'verification_status' = any(changed_fields)
                                  and old_data ->> 'verification_status' = 'unverified' and new_data ->> 'verification_status' = 'verified')$q$,
                '12.9 history shows who verified marks, and before/after');
select t.truthy($q$select exists (select 1 from public.audit_log where table_name = 'test_results' and actor_role = 'student'
                                  and 'marks_obtained' = any(changed_fields))$q$, '12.10 history shows student-edited marks');
select t.truthy($q$select count(*) = 0 from public.audit_log where table_name = 'teacher_private_notes' and (old_data is not null or new_data is not null)$q$, '12.11 private note content never logged');

-- ---------------------------------------------------------------- 12b. EXAM DATE (migration 009)
select t.as_user(t.u('ua'));
select t.val($q$select (public.set_exam_date(t.u('sa'), date '2026-12-31')->>'exam_date')$q$, '2026-12-31', '12b.1 student sets her own exam date');
select t.val($q$select exam_date::text from public.students where id = t.u('sa')$q$, '2026-12-31', '12b.2 exam date saved');
select t.throws($q$select public.set_exam_date(t.u('sb'), date '2026-12-31')$q$, '12b.3 student cannot set another student exam date');
select t.throws($q$select public.set_exam_date(t.u('sa'), date '2026-01-02')$q$, '12b.4 past exam date refused');
select t.throws($q$update public.students set exam_date = date '2027-01-01' where id = t.u('sa')$q$, '12b.5 direct table update of exam date is blocked');
select t.as_user(t.u('t1'));
select t.val($q$select (public.set_exam_date(t.u('sa'), date '2027-01-15')->>'exam_date')$q$, '2027-01-15', '12b.6 owning teacher changes exam date');
select t.as_user(t.u('t2'));
select t.throws($q$select public.set_exam_date(t.u('sa'), date '2027-01-20')$q$, '12b.7 other teacher cannot set exam date');
select t.as_user(t.u('ux'));
select t.throws($q$select public.set_exam_date(t.u('sa'), date '2027-01-20')$q$, '12b.8 unlinked user cannot set exam date');
select t.as_anon();
select t.throws($q$select public.set_exam_date(t.u('sa'), date '2027-01-20')$q$, '12b.9 anonymous cannot set exam date');
select t.as_user(t.u('ua'));
select t.val($q$select (public.set_exam_date(t.u('sa'), null)->>'exam_date') is null$q$, 'true', '12b.10 student can clear her exam date');

-- ---------------------------------------------------------------- 12c. REPORTS + REMINDERS (migration 010)
select t.as_user(t.u('ua'));
select t.truthy($q$select public.generate_report(t.u('sa'), 'weekly', date '2026-12-01', date '2026-12-31') is not null$q$, '12c.1 student generates her own report');
select t.as_user(t.u('ub'));
select t.throws($q$select public.generate_report(t.u('sa'), 'weekly', date '2026-12-01', date '2026-12-31')$q$, '12c.2 other student cannot generate a report for her');
select t.as_user(t.u('t2'));
select t.throws($q$select public.generate_report(t.u('sa'), 'weekly', date '2026-12-01', date '2026-12-31')$q$, '12c.3 other teacher cannot generate');
select t.as_anon();
select t.throws($q$select public.generate_report(t.u('sa'), 'weekly', date '2026-12-01', date '2026-12-31')$q$, '12c.4 anonymous cannot generate');
select t.as_user(t.u('ua'));
select t.throws($q$select public.generate_report(t.u('sa'), 'yearly', date '2026-12-01', date '2026-12-31')$q$, '12c.5 unknown report type refused');
select t.throws($q$select public.generate_report(t.u('sa'), 'weekly', date '2026-01-01', date '2026-12-31')$q$, '12c.6 period over 92 days refused');
select t.truthy($q$select (data->'tasks'->>'assigned')::int >= 1 from public.weekly_reports where student_id = t.u('sa') and report_type = 'weekly'$q$, '12c.7 report counts real tasks');
select t.truthy($q$select jsonb_array_length(data->'tests'->'list') >= 1 from public.weekly_reports where student_id = t.u('sa') and report_type = 'weekly'$q$, '12c.8 report lists real tests');
select t.truthy($q$select public.generate_report(t.u('sa'), 'weekly', date '2026-12-01', date '2026-12-31') = (select id from public.weekly_reports where student_id = t.u('sa') and report_type = 'weekly')$q$, '12c.9 regenerating refreshes the same report');
select t.val($q$select count(*)::text from public.weekly_reports where student_id = t.u('sa')$q$, '1', '12c.10 still exactly one report');
select t.throws($q$select public.generate_report(t.u('sa'), 'chapter_improvement', date '2026-12-01', date '2026-12-31')$q$, '12c.11 chapter report needs a chapter');
select t.truthy($q$select public.generate_report(t.u('sa'), 'chapter_improvement', date '2026-12-01', date '2026-12-31', null, t.u('g1')) is not null$q$, '12c.12a chapter report generated');
select t.truthy($q$select jsonb_array_length(data->'tests') >= 1 from public.weekly_reports where report_type = 'chapter_improvement' and student_id = t.u('sa')$q$, '12c.12 chapter report lists that chapter tests');
select t.truthy($q$select public.generate_report(t.u('sa'), 'self_study', date '2026-12-01', date '2026-12-31') is not null$q$, '12c.13a self-study report generated');
select t.truthy($q$select (data ? 'self_study') from public.weekly_reports where report_type = 'self_study' and student_id = t.u('sa')$q$, '12c.13 self-study report has its section');
select t.throws($q$insert into public.weekly_reports (student_id, report_type, period_start, period_end) values (t.u('sa'), 'weekly', '2026-11-01', '2026-11-07')$q$, '12c.14 reports cannot be inserted directly');
select t.affects($q$update public.weekly_reports set teacher_recommendations = 'I wrote this' where student_id = t.u('sa')$q$, 0, '12c.15 student cannot write teacher recommendations');
select t.as_user(t.u('ub'));
select t.val($q$select count(*)::text from public.weekly_reports where student_id = t.u('sa')$q$, '0', '12c.16 other student cannot read her reports');
select t.as_user(t.u('t1'));
select t.affects($q$update public.weekly_reports set teacher_recommendations = 'Revise Chapter 1 daily' where student_id = t.u('sa') and report_type = 'weekly'$q$, 1, '12c.17 teacher writes recommendations');
select t.affects($q$update public.chapters set target_date = date '2026-01-05' where id = t.u('g2')$q$, 1, '12c.18 teacher sets a past deadline');
select t.as_user(t.u('ux'));
select t.throws($q$select public.generate_reminders(t.u('sa'))$q$, '12c.19 unlinked user cannot generate reminders');
select t.as_user(t.u('ub'));
select t.throws($q$select public.generate_reminders(t.u('sa'))$q$, '12c.20 other student cannot generate reminders');
select t.as_user(t.u('ua'));
select t.truthy($q$select public.generate_reminders(t.u('sa')) >= 1$q$, '12c.21 student gets due reminders');
select t.val($q$select public.generate_reminders(t.u('sa'))::text$q$, '0', '12c.22 reminders are created only once');
select t.truthy($q$select count(*) >= 1 from public.notifications where type = 'missed_deadline' and user_id = t.u('ua')$q$, '12c.23 overdue chapter reminder is in her inbox');
select t.as_user(t.u('t1'));
select t.truthy($q$select count(*) >= 1 from public.notifications where type = 'missed_deadline' and user_id = t.u('t1') and student_id = t.u('sa')$q$, '12c.24 teacher is told about the missed deadline');
select t.as_user(t.u('ub'));
select t.val($q$select count(*)::text from public.notifications where student_id = t.u('sa')$q$, '0', '12c.25 other student cannot read her notifications');

-- ---------------------------------------------------------------- 12d. TOPICS + PASS MARK (migration 011)
select t.as_user(t.u('t1'));
select t.affects($q$insert into public.chapter_topics (chapter_id, name, sort_order) values (t.u('g1'), 'Latitudes', 10), (t.u('g1'), 'Longitudes', 20)$q$, 2, '12d.1 teacher adds topics to a chapter');
select t.as_user(t.u('ua'));
select t.throws($q$insert into public.chapter_topics (chapter_id, name) values (t.u('g1'), 'Sneaky topic')$q$, '12d.2 student cannot add topics');
select t.affects($q$update public.chapter_topics set name = 'Changed' where chapter_id = t.u('g1')$q$, 0, '12d.3 student cannot rename topics');
select t.affects($q$delete from public.chapter_topics where chapter_id = t.u('g1')$q$, 0, '12d.4 student cannot delete topics');
select t.truthy($q$select count(*) = 2 from public.chapter_topics where chapter_id = t.u('g1')$q$, '12d.5 student can read topics');
select t.affects($q$insert into public.topic_progress (student_id, topic_id) select t.u('sa'), id from public.chapter_topics where name = 'Latitudes'$q$, 1, '12d.6 student ticks a topic for herself');
select t.throws($q$insert into public.topic_progress (student_id, topic_id) select t.u('sa'), id from public.chapter_topics where name = 'Latitudes'$q$, '12d.7 same topic cannot be ticked twice');
select t.truthy($q$select completed_by = auth.uid() from public.topic_progress where student_id = t.u('sa')$q$, '12d.8 server records who ticked it');
select t.throws($q$insert into public.topic_progress (student_id, topic_id) select t.u('sb'), id from public.chapter_topics where name = 'Longitudes'$q$, '12d.9 student cannot tick topics for another student');
select t.affects($q$update public.students set pass_percentage = 10 where id = t.u('sa')$q$, 0, '12d.10 student cannot change the pass mark');
select t.as_user(t.u('ub'));
select t.val($q$select count(*)::text from public.topic_progress where student_id = t.u('sa')$q$, '0', '12d.11 other student cannot see her topic progress');
select t.throws($q$insert into public.topic_progress (student_id, topic_id) select t.u('sa'), id from public.chapter_topics where name = 'Longitudes'$q$, '12d.12 other student cannot tick her topics');
select t.as_user(t.u('t2'));
select t.throws($q$insert into public.topic_progress (student_id, topic_id) select t.u('sa'), id from public.chapter_topics where name = 'Longitudes'$q$, '12d.13 other teacher cannot tick topics for my student');
select t.affects($q$update public.students set pass_percentage = 90 where id = t.u('sa')$q$, 0, '12d.14 other teacher cannot change her pass mark');
select t.as_user(t.u('t1'));
select t.affects($q$update public.students set pass_percentage = 50 where id = t.u('sa')$q$, 1, '12d.15 owning teacher sets the pass mark');
select t.throws($q$update public.students set pass_percentage = 0 where id = t.u('sa')$q$, '12d.16 pass mark below 1 refused');
select t.throws($q$update public.students set pass_percentage = 101 where id = t.u('sa')$q$, '12d.17 pass mark above 100 refused');
select t.affects($q$insert into public.topic_progress (student_id, topic_id) select t.u('sa'), id from public.chapter_topics where name = 'Longitudes'$q$, 1, '12d.18 teacher ticks a topic for her student');
select t.truthy($q$select count(*) >= 2 from public.audit_log where table_name = 'topic_progress' and student_id = t.u('sa')$q$, '12d.19 topic ticks are in the edit history');
select t.truthy($q$select (public.export_student_data(t.u('sa')) ? 'topic_progress')$q$, '12d.20 export includes topic progress');
select t.as_user(t.u('ua'));
select t.affects($q$delete from public.topic_progress where student_id = t.u('sa') and topic_id = (select id from public.chapter_topics where name = 'Latitudes')$q$, 1, '12d.21 student un-ticks a topic');
select t.as_user(t.u('t1'));
select t.affects($q$delete from public.chapter_topics where name = 'Longitudes'$q$, 1, '12d.22 teacher deletes a topic');
select t.val($q$select count(*)::text from public.topic_progress where student_id = t.u('sa')$q$, '0', '12d.23 its progress rows go with it');
select t.val($q$select pass_percentage::text from public.students where id = t.u('sa')$q$, '50.00', '12d.24 pass mark kept');

-- ---------------------------------------------------------------- 13. EXPORT + DELETE
select t.as_user(t.u('t2'));
select t.throws($q$select public.export_student_data(t.u('sa'))$q$, '13.1 other teacher cannot export');
select t.throws($q$select public.delete_student_data(t.u('sa'), 'Asha Test')$q$, '13.2 other teacher cannot delete');
select t.as_user(t.u('ua'));
select t.throws($q$select public.export_student_data(t.u('sa'))$q$, '13.3 student cannot use teacher export');
select t.throws($q$select public.delete_student_data(t.u('sa'), 'Asha Test')$q$, '13.4 student cannot delete her record');
select t.as_user(t.u('t1'));
select t.truthy($q$select jsonb_array_length(public.export_student_data(t.u('sa')) -> 'tests') >= 3$q$, '13.5 teacher exports student data');
select t.truthy($q$select not (public.export_student_data(t.u('sa')) -> 'student' ? 'invite_code')$q$, '13.6 export omits invite code');
select t.throws($q$select public.delete_student_data(t.u('sa'), 'Wrong Name')$q$, '13.7 deletion needs exact name');
select t.throws($q$select public.delete_student_data(t.u('sa'), 'Asha Test')$q$, '13.8 deletion blocked while stored files exist');
select t.truthy($q$select count(*) = 1 from public.list_student_file_paths(t.u('sa'))$q$, '13.9 teacher can list file paths to remove');
select t.affects($q$delete from public.student_files where student_id = t.u('sa')$q$, 1, '13.10 teacher removes file rows');
select t.truthy($q$select (public.delete_student_data(t.u('sa'), 'Asha Test') ->> 'deleted_student_id') = t.v('sa')$q$, '13.11 teacher deletes student data');
select t.as_admin();
select t.val($q$select count(*)::text from public.students where id = t.u('sa')$q$, '0', '13.12 student row gone');
select t.val($q$select ((select count(*) from public.tests where student_id = t.u('sa')) + (select count(*) from public.mistakes where student_id = t.u('sa'))
                     + (select count(*) from public.daily_tasks where student_id = t.u('sa')) + (select count(*) from public.chapter_progress where student_id = t.u('sa'))
                     + (select count(*) from public.doubts where student_id = t.u('sa')) + (select count(*) from public.test_results where student_id = t.u('sa')))::text$q$,
             '0', '13.13 all student-owned records gone');
select t.val($q$select count(*)::text from public.audit_log where student_id = t.u('sa')$q$, '0', '13.14 audit trail purged');
select t.val($q$select count(*)::text from public.data_deletion_log where student_id = t.u('sa')$q$, '1', '13.15 tombstone kept');
select t.val($q$select count(*)::text from auth.users where id = t.u('ua')$q$, '0', '13.16 student login removed');
select t.val($q$select count(*)::text from auth.users where id = t.u('t1')$q$, '1', '13.17 teacher login untouched');
select t.val($q$select count(*)::text from public.tests where student_id = t.u('sb')$q$, '1', '13.18 other student data untouched');

-- ---------------------------------------------------------------- REPORT
select t.as_admin();
select n, case when ok then 'PASS' else 'FAIL' end as result, label, case when ok then '' else detail end as detail
from t.results order by n;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed, count(*) as total from t.results;
do $$
declare f int;
begin
  select count(*) into f from t.results where not ok;
  if f > 0 then raise exception '% RLS/permission test(s) FAILED', f; end if;
end $$;
