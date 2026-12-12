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

## Phase 3: dashboard, chapters, tests, mistakes
- [ ] Teacher + student dashboards
- [ ] Chapter manager and 8-stage tracker, approval requests
- [ ] Tests with unverified/verified labels, indicators, improvement report
- [ ] Mistake register with repeat detection and suggestions

## Phase 4: planner, feedback, self-management
- [ ] Daily planner, partial/missed, reschedule, hours
- [ ] Teacher feedback + private notes
- [ ] Doubts, reflections, goals, notes, file attachments
- [ ] Self-Study Mode toggle, next-chapter recommendation, teacher "while you were away" view

## Phase 5: reports, charts, notifications
- [ ] Weekly + chapter reports, printable PDF
- [ ] Self-study summary + weekly self-study report
- [ ] Charts per chapter and subject
- [ ] Notification centre + scheduled reminders (missed deadline, revision, upcoming tests)
- [ ] Edit-history viewer

## Phase 6: PWA + offline
- [ ] Manifest, icons, install prompt
- [ ] Service worker cache
- [ ] Offline queue, Saved/Syncing/Offline indicator, idempotent replay, conflict messages

## Phase 7: test + deploy
- [ ] Teacher and student end-to-end test on a real Supabase project
- [ ] Vercel deployment, env vars
- [ ] Android install test
