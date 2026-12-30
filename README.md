# Arcaven CRM

A simple internal CRM for the 4-person Arcaven Solutions team: clients, a notes
timeline, and invoice PDFs. Everything is entered by hand. There is no email
sending, no invoice generation and no automations.

**How it's built, in one paragraph:** the website is a set of plain web pages
(Next.js, built as a static site) hosted free on **Cloudflare** (Workers static assets). The pages
talk to **Convex**, which holds the database, the logins and the invoice files.
Every Convex function first checks "is this person signed in, and on the team
list?" and refuses everyone else, so finding the website gets a stranger nothing.
The browser only ever gets the public Convex address. The secret deploy key lives
only in Cloudflare's build settings.

---

## Contents

1. [Go live (first time)](#go-live-first-time)
2. [Using the CRM](#using-the-crm)
3. [Managing the team](#managing-the-team)
4. [Working on the code on your computer](#working-on-the-code-on-your-computer)
5. [Backups](#backups)
6. [Things to know about the free plans](#things-to-know-about-the-free-plans)
7. [Tests](#tests)
8. [Where things are](#where-things-are)

---

## Go live (first time)

About 15 minutes. You need the Convex project ("ARCAVEN CRM"), a Cloudflare
account, and [Node.js](https://nodejs.org) 20.9+ on your computer for one command.

### Part A: Convex production settings

Convex gives every project two databases: **Development** (for testing) and
**Production** (the live one). The website uses **Production**.

1. **Create the login keys.** On your computer:
   ```bash
   git clone https://github.com/rishav00roy-web/Arcaven-CRM.git
   cd Arcaven-CRM
   node scripts/generate-auth-keys.mjs
   ```
   It prints two values, `JWT_PRIVATE_KEY` and `JWKS`. Keep the window open.
   Don't save them anywhere else.
2. In the **Convex dashboard**, open ARCAVEN CRM and switch the deployment
   picker at the top from *Development* to **Production** (create it if asked).
3. Go to **Settings → Environment Variables** and add three variables:
   - `JWT_PRIVATE_KEY`: paste the first value (one long line starting `-----BEGIN PRIVATE KEY-----`)
   - `JWKS`: paste the second value (starts `{"keys":`)
   - `SITE_URL`: the website address. Use `https://example.com` for now and fix it after Part B, step 5.
4. Still in Production, go to **Settings → URL & Deploy Key** and click **Generate
   Production Deploy Key**. Copy it (it starts with `prod:`). Treat it like a password.

### Part B: Cloudflare

1. In the Cloudflare dashboard, click **Create app** (or **Workers & Pages →
   Create application**), then **Import a repository**. Connect GitHub and pick
   **Arcaven-CRM**.
2. Settings:
   - **Project name:** `arcaven-crm`
   - **Build command:** `npm run build:cloudflare`
   - **Deploy command:** `npx wrangler deploy`
   - **Production branch:** `main`
3. Open **Advanced settings → Build variables and secrets → Add**:
   - Name `CONVEX_DEPLOY_KEY`, value = the `prod:` key from Part A, type **Secret**.
4. Click **Deploy**. The build first updates the live Convex database (tables
   and functions), then builds the website and publishes it.
5. Your address appears at the top of the app page, like
   `https://arcaven-crm.<your-name>.workers.dev`. Put that exact address in
   Convex as `SITE_URL` (Part A, step 3).
6. Under **Settings → Builds**, turn **off** builds for non-production branches.
   Only `main` should ever touch the live database. The build script also
   refuses any other branch.

The site is plain files served by Cloudflare (see `wrangler.jsonc`). There's
no server code, so Cloudflare's free-plan CPU limits don't apply to it.

### Part C: Add the team and sign in

1. In the Convex dashboard (**Production**), open **Functions → admin →
   addTeamMember**, fill in the arguments and click **Run**:
   ```json
   { "email": "rishav@arcaven.solutions", "fullName": "Rishav" }
   ```
   Repeat for each person.
2. Open your `workers.dev` address, click **First time? Set your password**,
   enter the email you just added, and choose a password (10+ characters).
3. Tell the others to do the same with their own email. Only emails on the team
   list can set a password. Anyone else gets "This email isn't on the Arcaven
   team list".

After this, every change merged into `main` goes live automatically.

---

## Using the CRM

**Dashboard** is the first page: totals, contacts found (leads with a named contact, founder or ops head), reply rate, emails per week, the funnel,
which lists reply, website health and the follow-ups due. "My leads" counts only
yours. The weekly chart uses each lead's latest *Emailed on* and *Replied on*
dates, so emailing the same lead twice counts once.

**Pipeline** shows every lead by status. Drag a card to another column, or use the
round menu on the card (easier on a phone). **Ctrl K** finds any lead.

**Order.** Leads show the highest score first, and leads without a score last. Scores
run from 1 to 10. Imported scores out of 100 are divided by 10, so 93 shows as 9.3. Click a column title to sort by
something else.

**Lists.** Different kinds of leads live in their own list (for example
"Shopify stores", "Hiring signals", "Realtors – NZ"). Lists are in the sidebar
with their counts; click **+** next to "Lists" to make one. "All clients" shows
everything.

**Every lead has** a name, list, status, owner, contact person, email, phone,
website, market/country, score, emailed on, replied on, follow-up date and notes.
Anything else that only some kinds of leads have (Helpdesk, Segment, Signal,
Instagram…) is kept as **extra details** on the lead.

**Overdue follow-ups** (follow-up date before today, India time, and not Won or
Lost) are shown in red and have their own **Overdue** filter.

**Enrich** (on a lead's page) looks up the lead's domain on
[Context.dev](https://www.context.dev) and fills only empty fields: email, phone,
social links, industry and a short description. Each click uses credits. To turn
it on, add `CONTEXT_DEV_API_KEY` in the Convex dashboard under **Settings →
Environment Variables**.

**Importing a Google Sheet**
1. Open the list you want the leads in (or choose / create it during import).
2. Click **Import**, then either:
   - **Paste cells:** in Google Sheets, select the cells *including the header row*,
     copy (Ctrl+C), and paste into the box; or
   - **CSV file:** in Google Sheets, File → Download → Comma-separated values (.csv).
     It downloads the current tab only, so do one tab at a time.
3. Check the preview: how many will be added, which are duplicates (same email
   or same website as an existing lead), and any problems. Then click **Import**.

What the importer understands: Name (or Brand / Store / Company / Agency) is the
only required column. It also recognises Contact person / Who to contact, Email,
Phone, Website, Market / Country, Score (any "Score…" column), Status, Owner,
Emailed on, Replied on, Follow up and Notes. Statuses like "To contact" or
"Not contacted (batch 2, 3 Dec)" become **Not emailed**, and the original text is
kept as a detail. **Columns marked as email guesses / "not verified" are never
imported.** Dates can be 2026-12-07, 07/12/2026 or 7 Dec 2026 (day first).

**Export CSV** downloads the list you're looking at, including extra details.
The file can be imported again.

---

## Managing the team

All of these are run in the Convex dashboard, **Production** deployment,
**Functions → admin**. The website itself can't add or remove people.

| Task | Function | Arguments |
| --- | --- | --- |
| Add someone (or rename) | `addTeamMember` | `{ "email": "...", "fullName": "..." }` |
| Remove someone's access | `removeTeamMember` | `{ "email": "..." }` |
| Reset a forgotten password | `resetPassword` | `{ "email": "...", "newPassword": "temporary-password-123" }` |

- **Removing** someone signs them out everywhere straight away. Their name stays
  on old notes. Add them again later with `addTeamMember` to restore access.
- **Resetting** signs them out everywhere. Tell them the temporary password
  privately and ask them to change it under **Account**.
- Everyone can change their own password under **Account**.

---

## Working on the code on your computer

```bash
npm install
npx convex dev      # 1st terminal: logs in, links the Development deployment,
                    # writes .env.local, and keeps functions in sync
npm run dev         # 2nd terminal: the website at http://localhost:3000
```

The first time, the Development deployment also needs login keys. Either run
`npx @convex-dev/auth` (it sets them up for you), or run
`node scripts/generate-auth-keys.mjs` and add `JWT_PRIVATE_KEY`, `JWKS` and
`SITE_URL=http://localhost:3000` under the Development deployment's environment
variables. Then add yourself with `admin:addTeamMember` in the Development
deployment.

Commit the `package-lock.json` and the `convex/_generated` folder that these
commands create.

---

## Backups

Convex can export **everything** (all tables plus the invoice PDFs) into one zip:

```bash
npx convex export --prod --include-file-storage --path backups/arcaven-crm-$(date +%F).zip
```

(Run it from the project folder while logged in to Convex, or with
`CONVEX_DEPLOY_KEY=prod:...` in front of it.) Keep the zip somewhere safe and
private. It contains client details and invoices. The `backups/` folder is
never committed to git.

To restore into a deployment: `npx convex import --prod --replace backups/<file>.zip`
(this **replaces** the data, so be sure).

Step 6 of the build adds a weekly automatic backup.

---

## Things to know about the free plans

- **Convex free plan:** generous for 4 people (thousands of clients, hundreds
  of invoice PDFs). Convex emails you if usage gets close to a limit.
- **Cloudflare free plan** allows business use. Requests for static files (all
  this site is) are free and unlimited.
- The Convex production deployment in this project runs in **US East**.
  That's fine for a small team. Pages still load quickly from India.

---

## Tests

```bash
npm test
```

Runs the Convex function tests in `convex/*.test.ts`: logged-out visitors and
strangers are refused everywhere, removed members are locked out, Mark emailed /
Mark replied only move a client forward and log one entry, clients with invoices
can't be deleted, only authors can delete their notes, and bad input is rejected.

---

## Where things are

```
convex/schema.ts          the database tables
convex/lib/access.ts      THE access rule (signed in + on the team list)
convex/auth.ts            login; only team-list emails can set a password
convex/admin.ts           add/remove people, reset passwords (dashboard only)
convex/clients.ts         clients/leads, import, Mark emailed / Mark replied
convex/lists.ts           lead lists (Shopify stores, Realtors – NZ, …)
convex/activities.ts      notes timeline
convex/access.test.ts     tests
src/app/login/            sign-in page
src/app/(app)/            signed-in pages (clients, client view, account)
src/lib/clientCsv.ts      CSV import rules and export columns
src/components/clients/   add-client form, import dialog, list dialog
src/lib/stats.ts          the dashboard numbers
convex/enrich.ts          Enrich button (Context.dev)
src/components/AppShell.tsx  sidebar / mobile bar, login check
public/_headers           security headers (Cloudflare reads this file)
wrangler.jsonc            Cloudflare settings: serve the ./out folder
scripts/cloudflare-build.sh   Cloudflare build command (main branch only)
scripts/generate-auth-keys.mjs  login keys for Convex
```
