# Supabase setup (exact steps)

Everything here uses free tiers: Supabase Free and Vercel Hobby.

## 1. Create the Supabase project
1. Go to https://supabase.com, sign in, choose **New project**.
2. Name: `ssc-tracker`. Pick a strong database password (store it in a password manager; the app never needs it).
3. Region: the one closest to you (e.g. *South Asia (Mumbai)* if offered).
4. Wait until the project finishes provisioning.

## 2. Run the migrations (in order)
Open **SQL Editor -> New query**. For each file below, paste the whole file and press **Run**. Run them **in this order, one at a time**:

| # | File | What it does |
|---|------|--------------|
| 1 | `supabase/migrations/001_foundation.sql` | schemas, chapter-stage enum, helper functions |
| 2 | `supabase/migrations/002_core.sql` | profiles, students, teacher links, subjects, chapters, roadmap, role helpers, sign-up trigger |
| 3 | `supabase/migrations/003_learning.sql` | chapter progress, tests, results, mistakes, daily tasks/progress, self-study periods, study sessions, views |
| 4 | `supabase/migrations/004_collab.sql` | feedback, private notes, doubts, reflections, goals, notes, files, notifications, reports, sync ledger, audit log |
| 5 | `supabase/migrations/005_triggers.sql` | column-level protection, mastery gates, repeated-mistake logic, notifications, audit triggers |
| 6 | `supabase/migrations/006_rls.sql` | Row Level Security policies for every table |
| 7 | `supabase/migrations/007_rpc.sql` | server functions: context, create student, invites, self-study mode, export, delete |
| 8 | `supabase/migrations/008_seed_storage.sql` | the 9 subjects, the 28 Nov - 31 Dec roadmap, private `study-files` bucket |
| 9 | `supabase/migrations/009_exam_date.sql` | exam date for the countdown (small file) |
| 10 | `supabase/migrations/010_reports_reminders.sql` | report generation + reminders (medium file) |
| 11 | `supabase/migrations/011_topics_passmark.sql` | chapter topics, topic progress, per-student pass mark (small-medium file) |

Each run should end with "Success. No rows returned". A `NOTICE` is fine; an `ERROR` is not. If one fails, stop and send me the message.

## 3. Check the API settings
**Project Settings -> API -> Exposed schemas** must be exactly `public` (and `graphql_public` if listed). **Never add `private`.** The `private` schema holds the security helpers and must not be reachable from the browser.

## 4. Auth settings
**Authentication -> Providers -> Email**: enabled.
- For a first trial, you may turn **Confirm email** off so sign-ups work instantly. Turn it back on for real use.
- **Authentication -> URL Configuration**: set *Site URL* to your Vercel URL once you have it (also `http://localhost:5173` under *Redirect URLs* for local work).

## 5. Create the teacher account (one-off, manual by design)
New sign-ups are always created as **students**. A sign-up can never make itself a teacher, even through metadata (tested). To make yourself the teacher:

1. Sign up in the app (or **Authentication -> Users -> Add user**) with your own email.
2. In **SQL Editor** run (replace the email):
   ```sql
   update public.profiles set role = 'teacher'
   where id = (select id from auth.users where email = 'YOU@example.com');
   ```
3. Sign in again.

## 6. Link the student (invite-code flow)
1. Teacher signs in -> **Students -> New student** -> enter her name. The app calls `create_student_profile` and shows a one-time **invite code** (valid for a limited time).
2. The student signs up on her own phone with her own email and enters the code. The app calls `claim_student_invite`; her account is linked and the code is destroyed.
3. Teacher can regenerate a code at any time (`regenerate_invite`).

## 7. Keys and environment variables
Copy `.env.example` to `.env.local` and fill in two values from **Project Settings -> API**:

| Variable | Where from | Safe in browser? |
|----------|-----------|------------------|
| `VITE_SUPABASE_URL` | Project URL | yes |
| `VITE_SUPABASE_ANON_KEY` | `anon` / publishable key | yes, it is protected by RLS |

**Never** put the `service_role` / secret key in any `VITE_` variable, in the repo, or in Vercel's browser-exposed settings. The app does not need it.

## 8. Run locally
```bash
cd ssc-tracker
npm install
npm run dev        # http://localhost:5173
```

## 9. Deploy (Phase 7, preview)
Push the folder to GitHub -> Vercel **Add New Project** -> import -> add the two `VITE_` variables -> Deploy. `vercel.json` already handles single-page routing.

## 10. Optional: run the security tests on your own computer
Needs any local PostgreSQL 15+ (not your Supabase project):
```bash
PGHOST=localhost PGUSER=postgres ./supabase/tests/run_local_tests.sh
```
Expected last line: `ALL RLS TESTS PASSED` (229 checks).
