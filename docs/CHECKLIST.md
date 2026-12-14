# Development checklist

Keep this file updated. When starting a new conversation, attach it with the project and say "continue from CHECKLIST.md".
Legend: [x] done and verified, [~] partly done, [ ] not started.

## Phase 1: architecture, schema, migrations, security plan
- [x] Folder structure
- [x] 001-008 migrations apply cleanly on PostgreSQL 16 (verified)
- [x] 15 required tables + self-management tables, FKs, indexes, constraints
- [x] RLS on every table; `private` helper schema not exposed
- [x] Column-level guards, mastery gates, repeated-mistake logic, audit triggers
- [x] Student-entered / Unverified marks + teacher verification, with lock after verification
- [x] Self-Study Mode RPC, export + delete RPCs
- [x] 229 automated permission checks pass (two teachers, two students, one unlinked user, anon)
- [x] Docs: SETUP, ARCHITECTURE, CHECKLIST
- [x] Vite/React/TS/Tailwind scaffold files written
- [ ] **You:** run the 8 migrations in your Supabase project (docs/SETUP.md)
- [ ] `npm install` + `npm run build` (not possible in my environment: no network; do this on your side)

## Phase 2: auth + roles (code written; needs your first run)
- [x] Sign up (always a student) / sign in / sign out / forgot + reset password
- [x] AuthContext using `get_my_context`, session persists across reloads
- [x] Route guards by role (UI only; RLS is the real protection)
- [x] Teacher: create student, show 7-day invite code, regenerate code
- [x] Student: claim invite code (`/join`)
- [x] Form validation, loading state, error + success messages, double-submit guard (`useSubmit`)
- [x] All files syntax-checked; DB side covered by the 229 tests
- [ ] **You:** `npm install`, `npm run dev`, then test: teacher login -> create student -> student signs up on phone -> enters code
- [ ] Full TypeScript build (`npm run build`) not yet run (no network in my environment)

## Phase 3A: dashboard, chapters, exam countdown (built, needs your test)
- [x] Migration `009_exam_date.sql` (exam date + `set_exam_date`), 239 DB checks pass (10 new)
- [x] Dashboard: exam countdown, roadmap phase, chapter stats, subject progress, stage counts
- [x] Chapters page: per-subject lists, filters, 8-stage tracker, approval request / approve / reject, teacher add/edit/delete chapter, add subject
- [x] Teacher student picker + bottom navigation
- [ ] **You (at Phase 5 deploy):** run 009 in Supabase, `npm run build`, test both accounts

## Phase 3B: tests, mistakes (built, needs your test)
- [x] Tests page: add test + marks, RED/AMBER/GREEN/STRONG bands, diagnostic (first test) badge, previous-test improvement, "Student-entered / Unverified" vs Verified / Corrected labels, teacher Verify / edit marks / comments / weaknesses, locked once verified
- [x] Verified-only average (unverified marks never counted), dashboard tests + mistakes card
- [x] Mistake register: log with short label, repeat detection (Logged, AMBER, RED, HIGH PRIORITY; same test counts once), status, teacher explanation + correction exercise, student notes, filters, plain suggestions
- [x] No database changes in 3B (uses migrations 001-009 already tested)
- [ ] **You (at Phase 5 deploy):** `npm run build`, then test as teacher and as student
- [ ] Tests with unverified/verified labels, indicators, improvement report
- [ ] Mistake register with repeat detection and suggestions

## Phase 4: planner, feedback, self-management (built, needs your test)
- [x] Daily planner: day navigation, teacher-assigned and own tasks, status (done / partly / not done), hours, questions solved, revision, move to another day, earlier unfinished tasks, study-time log
- [x] Teacher feedback after sessions (follow-up status) + private teacher notes (never visible to the student)
- [x] Doubts: student asks, teacher answers, student marks resolved
- [x] Journal: daily reflections, goals, notes, file attachments (private storage bucket, 10 MB, PDF/PNG/JPG/WEBP/TXT)
- [x] Self-Study Mode start/end (recorded in the database, other side notified), teacher "While you were away" summary with Mark as reviewed
- [x] Suggested next chapter (plain rule: overdue, then priority, then textbook order)
- [x] No database changes in Phase 4
- [ ] **You (at Phase 5 deploy):** `npm run build`, then test both accounts

## Phase 5: reports, charts, notifications (built, needs your test)
- [x] Migration `010_reports_reminders.sql`: `generate_report`, `generate_reminders` (read stored records only), 266 DB checks pass (27 new)
- [x] Reports: weekly, monthly, chapter improvement, self-study summary; teacher recommendations; Print / save as PDF
- [x] Charts page: subject progress, marks over time (verified only), stage per chapter, minutes studied
- [x] Notification centre with unread count (Alerts); reminders for missed deadlines, upcoming tests/retests, revision of mastered chapters, goals
- [x] Edit-history viewer (append-only audit log; private teacher notes never shown)
- [x] Teacher: export a student's data (JSON) and permanently delete a student's data (type the name to confirm)
- [ ] **You: run `009_exam_date.sql` and `010_reports_reminders.sql` in Supabase, then deploy (see docs/SETUP.md)**

## UI-1: colour-coded status system (built, no database change)
- [x] One colour system (`src/lib/status.ts`): red not started / failed, orange under 50%, yellow 50-99%, green completed / passed, blue test scheduled, purple awaiting teacher, grey no data. Always with a word and symbol, never colour alone
- [x] Progress bars change colour with the percentage; chapter, subject, dashboard and chart colours follow the same rules
- [x] Test statuses: Scheduled, Awaiting marks, Submitted (awaiting teacher check), Passed, Failed. Pass mark 40% (constant for now)
- [x] Chapters: "Needs revision" flag with the reason (latest checked test below pass mark, or an unresolved repeating mistake)
- [x] My Subjects cards (progress, chapters, average, next test) and an Upcoming tests card on the dashboard
- [ ] Next (UI-2, needs one new migration): chapter topics (total / done / remaining), per-student pass mark, Completed = all topics ticked, new 8-item menu, Profile and Settings

## Phase 6: PWA + offline
- [ ] Manifest, icons, install prompt
- [ ] Service worker cache
- [ ] Offline queue, Saved/Syncing/Offline indicator, idempotent replay, conflict messages

## Phase 7: test + deploy
- [ ] Teacher and student end-to-end test on a real Supabase project
- [ ] Vercel deployment, env vars
- [ ] Android install test

## UI-2: topics, new menu, settings (built, needs your test; run migration 011)
- [x] Chapter topics (teacher adds; student or teacher ticks); Completed = every topic ticked; Mastered stays separate
- [x] Chapter card: number, topics X of Y, % bar, per-chapter test section, Needs revision, Mastered badge
- [x] Per-student pass mark (default 40%) used on every page
- [x] Dashboard: subjects, chapters, completed, in progress, not started, tests conducted/pending, average, syllabus %, donut
- [x] Menu: Dashboard, My Subjects, Chapter Tracker, Test & Results, Performance Analysis, Mistake Tracker, Notifications, Profile & Settings
- [x] Profile & Settings (name, password, exam date, pass mark, approval toggle)
- [x] Performance Analysis: weak subjects/chapters, improvement; Mistake Tracker: top repeated + suggestions
- [x] Database tests: 290 passed
- [ ] **You:** run 011 in Supabase, `npm run build`, test as teacher and student
