// Tests the Cloudflare Worker with an in-memory D1 stand-in (node:sqlite) and a fake Resend API.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import worker from "../worker/index.js";

// Minimal D1-compatible wrapper: prepare().bind().run()/all()/first()
function fakeD1() {
  const db = new DatabaseSync(":memory:");
  return {
    prepare(sql) {
      let args = [];
      const st = () => db.prepare(sql);
      const q = {
        bind(...a) { args = a; return q; },
        async run() { const r = st().run(...args); return { success: true, meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } }; },
        async all() { return { success: true, results: st().all(...args) }; },
        async first() { return st().get(...args) ?? null; },
      };
      return q;
    },
  };
}

const emails = [];
let mock, env, waits = [];
const ctx = { waitUntil: p => waits.push(p) };
const auth = "Basic " + btoa("admin:s3cret");
const good = { name: "Asha Rao", email: "asha@cityhospital.org", organization: "City Hospital", orgType: "Payer", interest: "Clinical AI", country: "United Kingdom", message: "Pilot <script>x</script>" };

const call = (path, init = {}, ip = "9.9.9.9") => {
  const headers = new Headers(init.headers || {});
  headers.set("cf-connecting-ip", ip);
  return worker.fetch(new Request("https://nalewad.com" + path, { ...init, headers }), env, ctx);
};
const post = (body, ip) => call("/api/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, ip);

before(async () => {
  mock = http.createServer((req, res) => {
    let b = ""; req.on("data", c => b += c);
    req.on("end", () => { emails.push({ auth: req.headers.authorization, body: JSON.parse(b) }); res.writeHead(200, { "Content-Type": "application/json" }); res.end('{"id":"e1"}'); });
  }).listen(0);
  await new Promise(r => mock.on("listening", r));
  env = {
    DB: fakeD1(),
    ASSETS: { fetch: req => new Response("asset:" + new URL(req.url).pathname) },
    ADMIN_PASSWORD: "s3cret",
    RESEND_API_KEY: "re_test", NOTIFY_EMAIL: "owner@nalewad.com",
    RESEND_API_URL: `http://localhost:${mock.address().port}/emails`,
  };
});
after(() => mock.close());

test("passes non-API requests to static assets", async () => {
  assert.equal(await (await call("/")).text(), "asset:/");
});

test("health check", async () => {
  assert.equal((await (await call("/api/health")).json()).store, "cloudflare-d1");
});

test("rejects wrong method, content type and invalid fields", async () => {
  assert.equal((await call("/api/contact")).status, 405);
  assert.equal((await call("/api/contact", { method: "POST", body: "x" })).status, 415);
  const r = await post({ name: "A", email: "nope", organization: "" }, "1.0.0.1");
  assert.equal(r.status, 422);
  assert.deepEqual(Object.keys((await r.json()).errors).sort(), ["email", "name", "organization"]);
});

test("stores a lead in D1 and emails it", async () => {
  const r = await post(good, "2.0.0.2");
  assert.equal(r.status, 201);
  assert.equal((await r.json()).id, 1);
  await Promise.all(waits);
  assert.equal(emails.length, 1);
  assert.equal(emails[0].auth, "Bearer re_test");
  assert.deepEqual(emails[0].body.to, ["owner@nalewad.com"]);
  assert.ok(!emails[0].body.html.includes("<script>"));
});

test("honeypot is dropped without storing", async () => {
  assert.equal((await post({ ...good, website: "spam" }, "3.0.0.3")).status, 201);
  const { results } = await env.DB.prepare("SELECT COUNT(*) n FROM leads WHERE ip='3.0.0.3'").all();
  assert.equal(results[0].n, 0);
});

test("rate limits after 5 requests per IP", async () => {
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await post(good, "4.0.0.4")).status);
  assert.deepEqual(codes, [201, 201, 201, 201, 201, 429]);
});

test("admin auth, page and CSV", async () => {
  assert.equal((await call("/admin")).status, 401);
  assert.equal((await call("/admin", { headers: { Authorization: "Basic " + btoa("admin:bad") } })).status, 401);
  assert.equal((await call("/admin", { headers: { Authorization: "Basic !!!" } })).status, 401);
  const page = await (await call("/admin", { headers: { Authorization: auth } })).text();
  assert.match(page, /City Hospital/);
  assert.ok(!page.includes("<script>x"));
  const csv = await (await call("/admin/leads.csv", { headers: { Authorization: auth } })).text();
  assert.match(csv, /asha@cityhospital.org/);
  assert.match(csv, /United Kingdom/);
});

test("admin disabled without password", async () => {
  const saved = env.ADMIN_PASSWORD; delete env.ADMIN_PASSWORD;
  assert.equal((await call("/admin")).status, 503);
  env.ADMIN_PASSWORD = saved;
});

test("upgrades an older D1 table that has no country column", async () => {
  const old = fakeD1();
  await old.prepare(`CREATE TABLE leads (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL, organization TEXT NOT NULL,
    org_type TEXT, interest TEXT, message TEXT, ip TEXT, user_agent TEXT, created_at TEXT NOT NULL)`).run();
  const mod = await import("../worker/index.js?fresh=" + Date.now());
  const e2 = { ...env, DB: old, RESEND_API_KEY: "" };
  const headers = new Headers({ "Content-Type": "application/json", "cf-connecting-ip": "8.0.0.8" });
  const r = await mod.default.fetch(new Request("https://nalewad.com/api/contact", { method: "POST", headers, body: JSON.stringify(good) }), e2, ctx);
  assert.equal(r.status, 201);
  const row = await old.prepare("SELECT country FROM leads").first();
  assert.equal(row.country, "United Kingdom");
});
