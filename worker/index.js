// Cloudflare Worker: the website's backend on Cloudflare (free, always on, automatic SSL).
// Static files in /public are served by Cloudflare directly; this code handles /api/* and /admin.
import { validateLead } from "../lib/validate.js";
import { notify } from "../lib/notify.js";
import { checkAuth, adminPage, leadsCsv } from "../lib/admin.js";

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
};
const RATE_MAX = 5, RATE_WINDOW_MIN = 10;

const reply = (body, status = 200, headers = {}) => new Response(body, { status, headers: { ...SECURITY_HEADERS, ...headers } });
const json = (obj, status = 200) => reply(JSON.stringify(obj), status, { "Content-Type": "application/json" });

// Create the table on first use, so no migration step is needed.
let ready;
function ensureSchema(db) {
  ready ??= (async () => {
    await db.prepare(`CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL, organization TEXT NOT NULL,
      org_type TEXT, interest TEXT, country TEXT, message TEXT, ip TEXT, user_agent TEXT, created_at TEXT NOT NULL)`).run();
    const cols = (await db.prepare("PRAGMA table_info(leads)").all()).results.map(c => c.name);
    if (!cols.includes("country")) await db.prepare("ALTER TABLE leads ADD COLUMN country TEXT").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS leads_ip_time ON leads (ip, created_at)").run();
  })().catch(e => { ready = undefined; throw e; });
  return ready;
}

const fromRow = r => ({ id: r.id, name: r.name, email: r.email, organization: r.organization, orgType: r.org_type, interest: r.interest, country: r.country, message: r.message, createdAt: r.created_at });

async function handleContact(request, env, ctx) {
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  if (!(request.headers.get("content-type") || "").includes("application/json"))
    return json({ ok: false, error: "Send the form as JSON." }, 415);
  if (Number(request.headers.get("content-length") || 0) > 16 * 1024)
    return json({ ok: false, error: "Request too large" }, 413);

  let data;
  try { data = JSON.parse(await request.text()); } catch { return json({ ok: false, error: "Invalid JSON." }, 400); }
  if (data && data.website) return json({ ok: true }, 201); // honeypot: silently drop bots

  const { lead, errors } = validateLead(data);
  if (errors) return json({ ok: false, errors }, 422);

  const db = env.DB;
  await ensureSchema(db);
  const ip = request.headers.get("cf-connecting-ip") || "";
  const since = new Date(Date.now() - RATE_WINDOW_MIN * 60000).toISOString();
  const { n } = await db.prepare("SELECT COUNT(*) AS n FROM leads WHERE ip = ? AND created_at > ?").bind(ip, since).first();
  if (n >= RATE_MAX) return json({ ok: false, error: "Too many requests. Try again in a few minutes." }, 429);

  lead.ip = ip;
  lead.userAgent = (request.headers.get("user-agent") || "").slice(0, 300);
  lead.createdAt = new Date().toISOString();
  const row = await db.prepare(
    "INSERT INTO leads (name, email, organization, org_type, interest, country, message, ip, user_agent, created_at) VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING id"
  ).bind(lead.name, lead.email, lead.organization, lead.orgType, lead.interest, lead.country, lead.message, lead.ip, lead.userAgent, lead.createdAt).first();
  lead.id = row.id;

  // Send the email after responding, so the visitor isn't kept waiting.
  ctx.waitUntil(notify(lead, env).catch(e => console.error("[notify] failed:", e.message)));
  console.log(`[lead] #${lead.id} ${lead.organization} (${lead.interest})`);
  return json({ ok: true, id: lead.id }, 201);
}

async function handleAdmin(request, env, url) {
  const auth = checkAuth(request.headers.get("authorization"), env);
  if (auth === "disabled") return reply("Admin is disabled. Add an ADMIN_PASSWORD secret to enable it.", 503, { "Content-Type": "text/plain; charset=utf-8" });
  if (!auth) return reply("Sign in required", 401, { "WWW-Authenticate": 'Basic realm="Website admin", charset="UTF-8"', "Content-Type": "text/plain; charset=utf-8" });
  await ensureSchema(env.DB);
  const { results } = await env.DB.prepare("SELECT * FROM leads ORDER BY id DESC LIMIT 500").all();
  const leads = results.map(fromRow);
  if (url.pathname === "/admin/leads.csv")
    return reply(leadsCsv(leads), 200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="leads.csv"', "Cache-Control": "no-store" });
  return reply(adminPage(leads, "cloudflare-d1", url.searchParams.get("q") || ""), 200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/health") return json({ ok: true, store: "cloudflare-d1" });
      if (url.pathname === "/api/contact") return await handleContact(request, env, ctx);
      if (url.pathname === "/admin" || url.pathname === "/admin/leads.csv") return await handleAdmin(request, env, url);
      if (url.pathname.startsWith("/api/")) return json({ ok: false, error: "Not found." }, 404);
      return env.ASSETS.fetch(request);
    } catch (e) {
      console.error("[worker]", e);
      return json({ ok: false, error: "We couldn't save your request. Email us directly instead." }, 500);
    }
  },
};
