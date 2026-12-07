# Arcaven CRM

A simple internal CRM for the 4-person Arcaven Solutions team: clients, a notes
timeline, and invoice PDFs. Everything is entered by hand. There is no email
sending, no invoice generation and no automations.

**How it's built, in one paragraph:** the app is a set of plain web pages
(Next.js, built as a static site) hosted free on Cloudflare Pages. The pages
talk straight to Supabase, which holds the database, the logins and the invoice
files. Supabase's Row Level Security decides who can see and change what, so
even someone who finds the site can't read anything without a team login.
There is no server code, so there's no secret key anywhere in the app.

---

## Contents

1. [One-time setup](#one-time-setup)
2. [Run it on your computer](#run-it-on-your-computer)
3. [Managing the team](#managing-the-team)
4. [Deploying](#deploying)
5. [Backups](#backups)
6. [Things to know about the free plans](#things-to-know-about-the-free-plans)
7. [Testing the database rules](#testing-the-database-rules)
8. [Where things are](#where-things-are)

---

## One-time setup

You need: a free [Supabase](https://supabase.com) account, and
[Node.js](https://nodejs.org) 20.9 or newer (22 recommended) on your computer.

### 1. Create the Supabase project

1. In Supabase, click **New project**.
2. Name it `arcaven-crm`, choose a strong database password and **save it in
   your password manager** (backups need it).
3. Region: **South Asia (Mumbai)**, closest to the team.
4. Wait a minute for it to finish setting up.

### 2. Switch off public signup

Only the 4 of you should ever have logins.

1. Go to **Authentication → Sign In / Providers** (on older dashboards:
   *Authentication → Providers* and *Authentication → Settings*).
2. Turn **off** "Allow new users to sign up".
3. Keep the **Email** provider turned **on** (that's how you sign in).

Even if signup were switched on by mistake, a stranger who signs up still sees
nothing, because the database only lets in people on the team list (step 5).

### 3. Create the database tables

Pick **one** of these:

**Option A: copy and paste (no tools needed)**

1. In Supabase, open **SQL Editor → New query**.
2. Open each file in [`supabase/migrations`](supabase/migrations) **in name
   order**, paste its contents, and click **Run**:
   1. `20261207000100_schema.sql`: tables
   2. `20261207000200_security.sql`: access rules
   3. `20261207000300_client_actions.sql`: Mark emailed / Mark replied
   4. `20261207000400_invoice_storage.sql`: private invoice bucket
3. Each one should say "Success. No rows returned."

**Option B: Supabase CLI**

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF   # the part before .supabase.co
npx supabase db push
```

### 4. Create the 4 logins

For each person:

1. **Authentication → Users → Add user → Create new user**.
2. Enter their email and a temporary password.
3. Tick **Auto Confirm User**.
4. Click **Create user**.

Send each person their temporary password privately (not in the same message
as the site address). They can change it in the app under **Account**.

### 5. Add them to the team list

1. Open [`supabase/add_team_members.sql`](supabase/add_team_members.sql).
2. Change the names and emails to the real ones.
3. Paste it into **SQL Editor** and click **Run**.
4. The result should list all 4 people. Anyone missing either has no login yet
   or their email has a typo.

### 6. Connect the app

1. In Supabase, open **Project Settings → API** (or **API Keys**).
2. Copy `.env.example` to a new file called `.env.local`.
3. Fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`: the **Project URL**
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`: the **anon public** key (or the
     **publishable** key, starting `sb_publishable_`)

> **Never** use the `service_role` / secret key (`sb_secret_…`) here. The build
> refuses to run if you do. That key can do anything, ignoring every access rule.

---

## Run it on your computer

```bash
npm install
npm run dev
```

Open <http://localhost:3000> and sign in with one of the logins from step 4.

The first time you run `npm install`, commit the `package-lock.json` file it
creates. That keeps every build using exactly the same package versions.

---

## Managing the team

**Add someone:** create their login (setup step 4), then add them to
`supabase/add_team_members.sql` and run it again.

**Remove someone:**
1. In **SQL Editor** run
   `delete from public.team_members where email = 'person@example.com';`
   Their access stops immediately. Clients they owned keep their data with no
   owner, and their notes stay without an author name.
2. In **Authentication → Users**, delete their login too.

**Reset a forgotten password:** in **SQL Editor** run (change both values):

```sql
update auth.users
set encrypted_password = extensions.crypt('NEW-TEMPORARY-PASSWORD', extensions.gen_salt('bf'))
where email = 'person@example.com';
```

Then tell them the temporary password privately, and ask them to change it under
**Account**.

---

## Deploying

Full steps (Cloudflare Pages + the `arcaven.of.to` address) come with step 6 of
the build. In short: Cloudflare Pages builds with `npm run build` and serves the
`out` folder, with the two `NEXT_PUBLIC_…` values set in its settings.

---

## Backups

Coming in step 6: one script that saves the whole database and every invoice
PDF into a dated folder on your computer, plus an optional weekly automatic
backup. Until then: Supabase's free plan **does not make backups for you**.

---

## Things to know about the free plans

- **Supabase pauses free projects after 7 days with no activity.** With 4
  people using the CRM daily this won't happen, but it can over a long holiday.
  If the app says it can't reach the server, open the Supabase dashboard and
  click **Restore project**. The weekly backup (step 6) also keeps it awake.
- **Supabase free limits:** 500 MB database and 1 GB of files. That's thousands
  of clients and hundreds of invoice PDFs at 5 MB each (usually far smaller).
- **Cloudflare Pages free plan** allows business use, with unlimited
  requests to a static site like this one.

---

## Testing the database rules

`npm run test:db` creates a throwaway local Postgres, applies the migrations and
checks the access rules: team members can do everything, a stranger with a
login sees nothing, logged-out visitors are blocked, Mark emailed and Mark replied
only move a client forward, a client with invoices can't be deleted, and more.

It needs PostgreSQL 15+ installed (`initdb`, `pg_ctl`, `psql`) and must run as a
normal user, not root.

---

## Where things are

```
supabase/migrations/        database tables, access rules, functions (run in order)
supabase/add_team_members.sql   adds the team to the access list
src/app/login/              sign-in page
src/app/(app)/              signed-in pages (clients, account)
src/components/AppShell.tsx sidebar / mobile bar, login check
src/lib/supabase.ts         the Supabase connection (public key only)
src/lib/auth.tsx            login state and team-list check
public/_headers             security headers for Cloudflare Pages
tests/sql/                  database rule tests
scripts/test-db.sh          runs the database tests
```
