# Architecture

## Stack
React 18 + TypeScript, Vite, Tailwind CSS, Recharts, React Router, TanStack Query (server-state cache), vite-plugin-pwa (service worker + manifest), Supabase (Postgres, Auth, Storage, RLS), Vercel hosting.

## Principle: the database enforces the rules
Hidden buttons are cosmetic. Every permission is enforced in Postgres at three layers:

1. **RLS policies** (`006_rls.sql`): which *rows* a user may see/insert/update/delete.
2. **Triggers** (`005_triggers.sql`): which *columns* a student may change, mastery gates, immutable fields, audit logging, notifications.
3. **RPC functions** (`007_rpc.sql`): multi-step actions (create student, invite, self-study mode, export, delete) that re-check the caller inside the database.

Helper functions live in a `private` schema that the API does not expose.

## Folder structure
```
ssc-tracker/
  supabase/
    migrations/      001..008 SQL (run in order)
    tests/           local shim + 229 RLS/permission checks + runner script
  src/
    lib/             supabase client, env validation, date + score helpers
    types/           shared TypeScript types (generated DB types go here)
    context/         AuthContext (session + role), SyncContext (Saved/Syncing/Offline)
    hooks/           data hooks per feature (phase 3+)
    components/      ui/, charts/, layout/
    features/        dashboard, chapters, tests, mistakes, planner, feedback,
                     self-study, doubts, reports, notifications, roadmap, students
    offline/         mutation queue + sync engine (phase 6)
    pages/           route-level screens
  public/            icons, manifest assets
  docs/              this folder
```

## Data model (15 required tables + support tables)
Required: `profiles`, `students`, `teacher_student_relationships`, `subjects`, `chapters`, `chapter_progress`, `tests`, `test_results`, `mistakes`, `daily_tasks`, `daily_progress`, `teacher_feedback`, `notifications`, `study_sessions`, `weekly_reports`.

Added for the Self-Management Mode: `roadmap_phases`, `self_study_periods`, `teacher_private_notes`, `doubts`, `daily_reflections`, `personal_goals`, `student_notes`, `student_files`, `client_mutations` (offline idempotency), `audit_log` (append-only edit history), `data_deletion_log` (tombstone after a teacher deletes a student).

Views: `v_tests_detail` (adds diagnostic flag), `v_mistake_recurrence` (occurrence counts per mistake code + subject + chapter, one per test).

## Who owns what
Rows carry `source = 'teacher' | 'student'`. The student can edit only rows she created herself.

| Data | Student | Teacher |
|------|---------|---------|
| Subjects, chapters, roadmap (official syllabus) | read | full control |
| Chapter progress | update stage (or *request approval* if the teacher turned approval on); cannot self-approve | full, approve/reject |
| Tests + results | add own tests; marks are **Student-entered / Unverified**; edit/delete only while unverified | enter verified marks, verify or correct student marks; verified rows are locked for the student |
| Mistakes | keep her own register; on teacher-logged rows only note + status | full |
| Daily tasks | create/edit/reschedule her own; mark completed / partial / missed on any task | assign official tasks |
| Study sessions, hours | record own (`self_study` kind only; cannot fake a teacher session) | view, correct |
| Teacher feedback | read only | write |
| Private teacher notes | **invisible** | write/read |
| Doubts | raise, edit own until answered | answer, resolve |
| Reflections, goals, notes, files | own, private from other students | read |
| Notifications | read own, mark read | read own, mark read |
| Audit log | read history of her own records | read history of own students |
| Export / delete student data | no | yes (exact-name confirmation, blocked until files removed) |

## Self-Study Mode (teacher unavailable)
- `set_self_study_mode()` opens or closes a row in `self_study_periods` and flips `students.self_study_mode`. Either the student or her teacher can switch it; students cannot write the flag directly.
- Everything she records during the period is already in the shared tables with `source='student'`, so **nothing has to be transferred**.
- Ending the period notifies the teacher. A summary (`self_study_periods.summary`) is generated in Phase 5 from stored records only.
- The teacher's "what changed" view is a query on `audit_log` and `source='student'` rows since the period began.

## Mastery rules
Stages (enum order): not started -> theory -> practice -> first test -> corrections -> revision -> final test passed -> mastered. Stages move one step at a time; `mastered` requires practice, corrections, revision and a **verified** satisfactory final test. A chapter is never auto-mastered from theory.

## Test indicators
Below 40% RED/critical; 40-59% AMBER/weak; 60-79% GREEN/satisfactory; 80-100% STRONG. Percentage is calculated in the database. First test in a chapter is flagged diagnostic.

## Repeated mistakes
A mistake has a code (the consistent identifier) + subject + chapter. Several entries of the same error in one test count as **one** occurrence. 1 = Logged, 2 = Amber warning, 3 = Red repeated mistake, 4+ = High priority.

## Sync and offline (Phase 6 design, tables already in place)
- Sync indicator states: **Saved / Syncing / Offline** in `SyncContext`.
- Offline, supported writes (task status, hours, study sessions, doubts, reflections, notes) go to an IndexedDB queue, each with a client-generated UUID.
- On reconnect the queue replays; `client_mutations` makes replays idempotent (no duplicates).
- Conflicts: last write wins for personal data; for fields the teacher may also have changed, the server version wins and the student is told what was kept.
- Offline reading uses the service-worker cache + last loaded query data.

## Known limits (stated up front)
- Supabase Free projects pause after about a week of inactivity; first load after a pause is slow. Opening the app weekly avoids it.
- PDF reports use the browser's print-to-PDF from a print stylesheet (no server cost).
- Push notifications to a locked phone are not included; notifications are in-app and stored in the database.
- Background sync on iOS Safari is limited; the queue replays when the app is opened.
