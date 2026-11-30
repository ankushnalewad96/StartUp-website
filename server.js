// AK AI Software Technologies website server: serves the frontend from /public and handles the contact API.
// Zero npm dependencies — runs on Node.js 22.13+ built-ins only.
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createStore } from "./lib/store.js";
import { notify } from "./lib/notify.js";
import { validateLead } from "./lib/validate.js";
import { checkAuth, adminPage, leadsCsv } from "./lib/admin.js";
import { rateLimiter } from "./lib/ratelimit.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
const PORT = Number(process.env.PORT) || 3000;
const MAX_BODY = 16 * 1024;

const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".ico": "image/x-icon", ".webp": "image/webp", ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml", ".webmanifest": "application/manifest+json",
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

const store = await createStore();
const limit = rateLimiter({ max: 5, windowMs: 10 * 60 * 1000 });

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  res.end(body);
}
const json = (res, status, obj) => send(res, status, JSON.stringify(obj), { "Content-Type": "application/json" });

function clientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  return (fwd ? String(fwd).split(",")[0] : req.socket.remoteAddress || "").trim();
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", c => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error("Request too large"), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function handleContact(req, res) {
  if (!String(req.headers["content-type"] || "").includes("application/json"))
    return json(res, 415, { ok: false, error: "Send the form as JSON." });
  if (!limit(clientIp(req)))
    return json(res, 429, { ok: false, error: "Too many requests. Try again in a few minutes." });

  let data;
  try { data = JSON.parse(await readBody(req)); }
  catch (e) { return json(res, e.status || 400, { ok: false, error: e.status ? e.message : "Invalid JSON." }); }

  // Honeypot: bots fill the hidden "website" field. Pretend success, store nothing.
  if (data && data.website) return json(res, 201, { ok: true });

  const { lead, errors } = validateLead(data);
  if (errors) return json(res, 422, { ok: false, errors });

  lead.ip = clientIp(req);
  lead.userAgent = String(req.headers["user-agent"] || "").slice(0, 300);
  lead.createdAt = new Date().toISOString();

  try {
    lead.id = await store.add(lead);
  } catch (e) {
    console.error("[store] failed:", e.message);
    return json(res, 500, { ok: false, error: "We couldn't save your request. Email us directly instead." });
  }
  notify(lead, process.env).catch(e => console.error("[notify] failed:", e.message)); // don't block the visitor on email
  console.log(`[lead] #${lead.id} ${lead.organization} (${lead.interest})`);
  return json(res, 201, { ok: true, id: lead.id });
}

async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT + path.sep)) return send(res, 403, "Forbidden");
  if (path.basename(file).startsWith("_")) return send(res, 404, "Not found"); // Cloudflare config files like _headers
  try {
    const s = await stat(file);
    if (!s.isFile()) throw new Error("not a file");
    const ext = path.extname(file);
    const body = await readFile(file);
    send(res, 200, req.method === "HEAD" ? undefined : body, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=604800",
    });
  } catch {
    send(res, 404, "Not found", { "Content-Type": "text/plain; charset=utf-8" });
  }
}

const server = http.createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  try {
    if (pathname === "/api/health") return json(res, 200, { ok: true, store: store.kind, uptime: Math.round(process.uptime()) });
    if (pathname === "/api/contact") {
      if (req.method !== "POST") return json(res, 405, { ok: false, error: "Use POST." });
      return await handleContact(req, res);
    }
    if (pathname === "/admin" || pathname === "/admin/leads.csv") {
      const auth = checkAuth(req.headers.authorization, process.env);
      if (auth === "disabled") return send(res, 503, "Admin is disabled. Set ADMIN_PASSWORD to enable it.", { "Content-Type": "text/plain; charset=utf-8" });
      if (!auth) return send(res, 401, "Sign in required", { "WWW-Authenticate": 'Basic realm="AK AI admin", charset="UTF-8"', "Content-Type": "text/plain; charset=utf-8" });
      const leads = await store.list(500);
      if (pathname.endsWith(".csv"))
        return send(res, 200, leadsCsv(leads), { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="leads.csv"', "Cache-Control": "no-store" });
      return send(res, 200, adminPage(leads, store.kind, searchParams.get("q") || ""), { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    }
    if (pathname.startsWith("/api/")) return json(res, 404, { ok: false, error: "Not found." });
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed");
    return await serveStatic(req, res, pathname);
  } catch (e) {
    console.error("[server]", e);
    if (!res.headersSent) json(res, 500, { ok: false, error: "Server error." });
  }
});

server.listen(PORT, () => console.log(`AK AI website running on http://localhost:${PORT} (store: ${store.kind})`));

for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => server.close(() => process.exit(0)));
