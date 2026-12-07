# Arcaven CRM

A simple internal CRM for the 4-person Arcaven Solutions team: clients, a notes
timeline, and invoice PDFs. Everything is entered by hand. There is no email
sending, no invoice generation and no automations.

**How it's built, in one paragraph:** the website is a set of plain web pages
(Next.js, built as a static site) hosted free on **Cloudflare Pages**. The pages
talk to **Convex**, which holds the database, the logins and the invoice files.
Every Convex function first checks "is this person signed in, and on the team
list?" and refuses everyone else, so finding the website gets a stranger nothing.
The browser only ever gets the public Convex address. The secret deploy key lives
only in Cloudflare's build settings.

---

## Contents

1. [Go live (first time)](#go-live-first-time)
2. [Managing the team](#managing-the-team)
3. [Working on the code on your computer](#working-on-the-code-on-your-computer)
4. [Backups](#backups)
5. [Things to know about the free plans](#things-to-know-about-the-free-plans)
6. [Tests](#tests)
7. [Where things are](#where-things-are)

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
   - `SITE_URL`: `https://arcaven-crm.pages.dev` (change it later if you use another address)
4. Still in Production, go to **Settings → URL & Deploy Key** and click **Generate
   Production Deploy Key**. Copy it (it starts with `prod:`). Treat it like a password.

### Part B: Cloudflare Pages

1. In Cloudflare: **Workers & Pages → Create → Pages → Connect to Git**, and pick
   **Arcaven-CRM**.
2. Settings:
   - **Project name:** `arcaven-crm`, which gives the address `arcaven-crm.pages.dev`
   - **Production branch:** `main`
   - **Framework preset:** None
   - **Build command:** `npm run build:cloudflare`
   - **Build output directory:** `out`
3. **Environment variables → Add**:
   - Name `CONVEX_DEPLOY_KEY`, value = the `prod:` key from Part A, click **Encrypt**
     so it's stored as a secret.
4. Click **Save and Deploy**. The build first updates the live Convex database
   (tables and functions), then builds the website.
5. After the first deploy, go to **Settings → Builds → Branch control** and set
   **Preview branches** to **None**. Only `main` should ever touch the live
   database. The build script also refuses any other branch.

### Part C: Add the team and sign in

1. In the Convex dashboard (**Production**), open **Functions → admin →
   addTeamMember**, fill in the arguments and click **Run**:
   ```json
   { "email": "rishav@arcaven.solutions", "fullName": "Rishav" }
   ```
   Repeat for each person.
2. Open `https://arcaven-crm.pages.dev`, click **First time? Set your password**,
   enter the email you just added, and choose a password (10+ characters).
3. Tell the others to do the same with their own email. Only emails on the team
   list can set a password. Anyone else gets "This email isn't on the Arcaven
   team list".

After this, every change merged into `main` goes live automatically.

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
- **Cloudflare Pages free plan** allows business use, with unlimited requests
  for a static site like this one.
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
convex/clients.ts         clients, Mark emailed / Mark replied
convex/activities.ts      notes timeline
convex/access.test.ts     tests
src/app/login/            sign-in page
src/app/(app)/            signed-in pages (clients, account)
src/components/AppShell.tsx  sidebar / mobile bar, login check
public/_headers           security headers for Cloudflare Pages
scripts/cloudflare-build.sh   Cloudflare build (main branch only)
scripts/generate-auth-keys.mjs  login keys for Convex
```
