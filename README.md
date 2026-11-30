# Clinova Health Systems — website + backend

A premium healthcare-technology website (software, clinical AI, data platform, data center & cloud, security) with a production-ready Node.js backend for consultation requests.

**Zero npm dependencies.** Everything runs on Node.js 22.13+ built-ins, so there is nothing to install and nothing to patch.

## What's included

| Part | What it does |
|---|---|
| `public/index.html` | The website: hero, solutions explorer, platform layers, approach, ROI calculator, FAQ, contact form. Responsive, dark mode, accessible. |
| `server.js` | Serves the site and the API, with security headers (CSP, HSTS, no-sniff, frame-deny). |
| `POST /api/contact` | Validates and stores consultation requests. Rate-limited (5 per IP per 10 min), 16 KB body cap, bot honeypot. |
| `GET /admin` | Password-protected list of requests with search and **CSV download**. |
| `GET /api/health` | Health check for the hosting platform. |
| `lib/store.js` | Storage: **Supabase** (free, permanent) in production, or local **SQLite** for development. |
| `lib/notify.js` | Email alert for every new request via **Resend** (free tier). |
| `test/` | End-to-end tests (`npm test`). |

## Run it locally

```bash
cp .env.example .env      # then set ADMIN_PASSWORD
npm run dev               # http://localhost:3000   admin: http://localhost:3000/admin
npm test                  # 9 end-to-end tests
```

Requires Node.js 22.13 or newer (`node -v`). Locally, requests are saved to `data/leads.db`.

---

## Host it for free (about 15 minutes)

Free stack: **Render** (website + backend) · **Supabase** (database) · **Resend** (email alerts). All three have free tiers that cover this site. If Render ever asks for a card on the Blueprint route, use the manual **Web Service** route in Step 3 instead.

> Why Supabase? Render's free servers wipe their disk whenever they restart, so a local database would lose requests. Supabase keeps them permanently.

### Step 1 — Create the database (Supabase)

1. Sign up at <https://supabase.com> → **New project** (pick a region near you, e.g. Mumbai). Save the database password somewhere safe.
2. Open **SQL Editor** → **New query**, paste the contents of [`supabase/schema.sql`](supabase/schema.sql), click **Run**.
3. Go to **Project Settings → API** and copy:
   - **Project URL** → this is `SUPABASE_URL`
   - **service_role** secret key → this is `SUPABASE_SERVICE_KEY` (keep it secret; it only goes into Render)

### Step 2 — Set up email alerts (Resend) — optional but recommended

1. Sign up at <https://resend.com> using the email address where you want to receive leads.
2. **API Keys → Create API key** (permission: *Sending access*). Copy it → `RESEND_API_KEY`.
3. `NOTIFY_EMAIL` = the same email you signed up with. Until you verify your own domain in Resend, emails can only go to that address.
4. Later, after verifying your domain under **Domains**, add `MAIL_FROM=Clinova <noreply@yourdomain.com>`.

### Step 3 — Deploy (Render)

1. Sign up at <https://render.com> with **GitHub**, and allow access to this repository.
2. **New + → Blueprint** → select `StartUp-website`. Render reads [`render.yaml`](render.yaml).
3. Fill in the values it asks for: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `RESEND_API_KEY`, `NOTIFY_EMAIL`. Click **Apply**.
4. Wait for the deploy to show **Live**. Your site is at `https://clinova-website.onrender.com` (or similar).
5. Find your admin password: service → **Environment** → `ADMIN_PASSWORD` (generated automatically). Sign in at `/admin` as `admin`.

Every `git push` to `main` redeploys automatically.

**Prefer clicking over the Blueprint?** New + → **Web Service** → pick the repo → Runtime *Node*, Build `npm install`, Start `npm start`, Instance type **Free**, then add the same environment variables plus `ADMIN_PASSWORD` and `NODE_VERSION=22`.

### Step 4 — Test it live

1. Open `https://<your-app>.onrender.com/api/health` → should show `"store":"supabase"`.
2. Submit the contact form on the site.
3. Check: the email arrives, the row appears in `/admin` and in Supabase **Table Editor → leads**.

### Step 5 — Custom domain (optional)

Render → your service → **Settings → Custom Domains → Add**, then create the CNAME record it shows at your domain registrar. HTTPS is issued automatically and free.

### Free-tier notes

- **Render free** servers sleep after ~15 minutes without visitors; the first visit after that takes ~30–60 seconds to wake. Upgrade to the Starter plan to remove this.
- **Supabase free** projects pause after 7 days with no database activity; un-pause from the dashboard (data is kept). Regular form submissions keep it active.
- **Resend free**: 3,000 emails/month, 100/day.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `ADMIN_PASSWORD` | for `/admin` | Admin page password. Admin is disabled when empty. |
| `ADMIN_USER` | no | Admin username (default `admin`). |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | in production | Permanent storage. Without them, SQLite at `DB_PATH` (default `data/leads.db`). |
| `RESEND_API_KEY`, `NOTIFY_EMAIL` | no | Email alert per request. `NOTIFY_EMAIL` accepts a comma-separated list. |
| `MAIL_FROM` | no | Sender after verifying your domain in Resend. |
| `PORT` | no | Set by the host; defaults to 3000. |

## Before launch — make it yours

Clinova, its email, phone number and product claims are placeholder content. Replace them in `public/index.html` with your real brand, contacts and only the certifications and figures your company can substantiate. The ROI calculator uses illustrative planning assumptions and says so on the page.
