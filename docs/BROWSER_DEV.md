# Running the project from a phone (no laptop)

You need three things, all free: a Supabase project, a GitHub account, and a browser-based editor. Do the Supabase part first.

## A. Supabase (phone browser)
Follow `docs/SETUP.md` steps 1-5. Paste each of the 8 migration files into the SQL Editor and run them in order. Tip: open each `.sql` file in the editor or GitHub, long-press -> Select all -> Copy, then paste into Supabase.

## B. Put the project on GitHub
1. Create a free account at github.com and a **new private repository** named `ssc-tracker`.
2. In the repo choose **Add file -> Upload files** and upload the contents of the ZIP (unzip it first with your phone's Files app, then upload the folders and files). Keep the folder structure; GitHub keeps paths when you upload folders. Do not upload any `.env.local` file.

## C. Run it in a browser editor (pick one)
**Option 1: GitHub Codespaces** (most reliable; free monthly allowance)
1. Open your repo -> green **Code** button -> **Codespaces** -> **Create codespace**.
2. In the terminal: `cp .env.example .env.local`, open `.env.local`, paste your Supabase URL and anon key.
3. Run `npm install` then `npm run dev`. Open the forwarded port 5173 in the browser.

**Option 2: StackBlitz** (runs entirely in the browser; may be tight on a phone)
1. Go to stackblitz.com -> **Import from GitHub** -> choose your repo.
2. Create `.env.local` with the two `VITE_` values; it installs and starts automatically.

Use Chrome on Android; switch on **Desktop site** if the editor layout is cramped.

## D. First test
Follow the 4-step test in the Phase 2 notes: make yourself the teacher (SQL in SETUP.md step 5), create a student, copy the invite code, sign up as the student in another browser tab or private window, and enter the code.

## Never share
The Supabase **service_role** key and database password. Only the project URL and the **anon** key go into `.env.local`.
