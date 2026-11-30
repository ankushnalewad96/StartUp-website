# AK AI Software Technologies — nalewad.com

Website and backend for **AK AI Software Technologies**, Erandwane, Pune: healthcare software, clinical AI, data platforms, cloud and data center solutions.

A premium healthcare-technology website (software, clinical AI, data platform, data center & cloud, security) with a backend that stores consultation requests, emails you about each one, and gives you a password-protected admin page.

**Recommended hosting: Cloudflare (free).** No server or VM to manage, never sleeps, free SSL certificate, and your domain `nalewad.com` connects in a few clicks. Every `git push` updates the live site automatically.

---

## Go live on nalewad.com (about 30 minutes of clicking, then a wait for DNS)

You need: the login for the company where you bought `nalewad.com` (GoDaddy, Hostinger, BigRock, Namecheap, etc.) and a GitHub login. Everything below is free.

### Step 1 — Move nalewad.com's DNS to Cloudflare

1. Sign up at <https://dash.cloudflare.com/sign-up>.
2. Click **Add a domain** → type `nalewad.com` → choose **Quick scan** → select the **Free** plan.
3. Cloudflare copies your existing DNS records. Before continuing:
   - **Keep** any **MX** and **TXT** records. These run your email. Deleting them would stop email on `@nalewad.com`.
   - **Delete** any **A**, **AAAA** or **CNAME** record whose name is `nalewad.com` (shown as `@`) or `www`. Those point to old hosting and would block the website from connecting.
4. Cloudflare shows **two nameservers** (like `ada.ns.cloudflare.com` and `bob.ns.cloudflare.com`). Copy them.
5. Log in where you bought the domain → find **Nameservers** for nalewad.com → choose **Custom nameservers** → replace the existing ones with Cloudflare's two → save.
   - If your registrar has **DNSSEC** turned on, turn it off first (you can re-enable it later in Cloudflare).
6. Back in Cloudflare, click **Check nameservers**. Wait until the domain shows **Active**. This usually takes 10 minutes to a few hours, at most 24 hours. Cloudflare emails you when it's done.

> Do not continue to Step 2 until nalewad.com shows **Active**. The deploy connects the domain, and fails if it isn't active yet.

### Step 2 — Deploy the website from GitHub

1. In Cloudflare, open **Workers & Pages** → **Create application** → **Import a repository** (Get started).
2. Connect **GitHub** when asked and allow access to the `StartUp-website` repository. Select it.
3. Check the settings:
   - **Project name:** `nalewad-website` (must match exactly)
   - **Build command:** leave empty
   - **Deploy command:** `npx wrangler deploy`
4. Click **Save and Deploy**. The first deploy:
   - uploads the website,
   - creates the database (`nalewad-leads`) automatically,
   - connects `nalewad.com` and `www.nalewad.com`,
   - issues the free SSL certificate.
5. When it finishes, open **https://nalewad.com**. The certificate can take a few extra minutes to appear the first time.

### Step 3 — Turn on the admin page and settings

In Cloudflare: **Workers & Pages** → `nalewad-website` → **Settings** → **Variables and Secrets** → **Add**:

| Name | Type | Value |
|---|---|---|
| `ADMIN_PASSWORD` | **Secret** | a strong password you choose |
| `NOTIFY_EMAIL` | Text | the email address that should receive new requests |
| `RESEND_API_KEY` | **Secret** | from Step 4 (add later) |
| `MAIL_FROM` | Text | from Step 4, e.g. `Website <noreply@nalewad.com>` |

Click **Deploy** after adding them. Your admin page is **https://nalewad.com/admin** (username `admin`).

### Step 4 — Email alerts for each request (Resend, free: 3,000 emails/month)

1. Sign up at <https://resend.com>.
2. **Domains** → **Add domain** → `nalewad.com`. Resend shows a few DNS records. Add each one in **Cloudflare → nalewad.com → DNS → Records → Add record**, copying the type, name and value exactly. Then click **Verify** in Resend.
3. **API Keys** → **Create API key** (Sending access) → copy it into `RESEND_API_KEY` (Step 3).
4. Set `MAIL_FROM` to `Website <noreply@nalewad.com>`.

Without Step 4 the site still works. Requests are saved and visible in `/admin`, but no email is sent.

### Step 5 — Check that everything works

1. **https://nalewad.com/api/health** → shows `{"ok":true,"store":"cloudflare-d1"}`.
2. In Cloudflare → nalewad.com → **SSL/TLS** → **Edge Certificates** → turn on **Always Use HTTPS**.
3. Submit the contact form on the site with your own details.
4. The request appears at **https://nalewad.com/admin**, and the email arrives (if Step 4 is done).

### If something goes wrong

| Message or problem | Fix |
|---|---|
| Deploy fails mentioning the **zone** or **domain** | nalewad.com isn't **Active** in Cloudflare yet. Wait, then **Retry deployment**. |
| Deploy fails with **DNS record already exists** | Delete the old **A/AAAA/CNAME** record for `@` or `www` in Cloudflare DNS (Step 1.3), then retry. |
| Deploy fails mentioning **database_id** | Go to **Storage & Databases → D1 → Create** with the name `nalewad-leads`, copy its ID, and add `"database_id": "<the ID>"` next to `"database_name"` in `wrangler.jsonc` (edit on GitHub, commit). |
| Site shows "not secure" | Wait 15 minutes after the first deploy for the certificate, then check Step 5.2. |
| No email arrives | Check the spam folder, the Resend domain shows **Verified**, and `RESEND_API_KEY` / `NOTIFY_EMAIL` are set. Logs: Worker → **Observability**. |
| Email to @nalewad.com stopped | An MX record was deleted in Step 1. Re-add it from your email provider's setup page. |

### Free-plan limits (more than enough for a company website)

- **Workers:** 100,000 requests a day to the backend; serving the website's pages and files is free and unlimited.
- **D1 database:** 5 GB storage, 100,000 writes a day.
- **Resend:** 3,000 emails a month, 100 a day.

---

## How it's built

| Part | What it does |
|---|---|
| `public/` | The website: hero, solutions explorer, platform layers, approach, ROI calculator, FAQ, contact form. Responsive, dark mode, accessible. |
| `worker/index.js` | Cloudflare backend: `/api/contact`, `/api/health`, `/admin`, `/admin/leads.csv`. |
| `wrangler.jsonc` | Cloudflare settings: database, domain, which paths run the backend. |
| `public/_headers` | Security headers (CSP, HSTS, frame-deny) for every page. |
| `lib/` | Shared logic: validation, email alerts, admin page. Used by both Cloudflare and Node versions. |
| `server.js` | Same backend as a plain Node.js server, for running locally or on any Node host. |
| `test/` | 17 tests covering both versions (`npm test`). |

Security built in: input validation and length limits, 5 requests per visitor per 10 minutes, a hidden bot trap, escaped output, password-protected admin, CSV-injection protection.

## Run it on your computer

Requires Node.js 22.13+.

```bash
cp .env.example .env      # set ADMIN_PASSWORD
npm run dev               # http://localhost:3000   admin: /admin
npm test                  # 17 tests
```

Or the Cloudflare version locally: `npm install` then `npm run cf:dev`.

## Alternative: Render + Supabase

`render.yaml` deploys the Node.js version to Render's free plan, with Supabase (`supabase/schema.sql`) for storage. It works, but Render's free plan sleeps after 15 minutes without visitors, so Cloudflare is recommended.

## Company details on the site

Name, phones (+91 91721 58105, +91 70200 12392), working hours (9:00–19:00 India time, shown in each visitor's time zone), office (Erandwane, Pune) and figures (founded 2026, 15 team members, 10 projects delivered) are set in `public/index.html`. Search the file for a value to change it.

- **WhatsApp:** the button opens a chat with +91 91721 58105. Change `wa.me/919172158105` if WhatsApp is on the other number.
- **Pictures:** all illustrations are drawn in code (the `ART` object in `public/index.html`), so they load instantly. To add real photos, put them in `public/` and reference them with `<img src="/photo.jpg">`.
- **Claims:** service descriptions mention standards such as HL7, FHIR, ABDM, DPDP Act, HIPAA and ISO 27001. Keep only the ones your team actually works with.
