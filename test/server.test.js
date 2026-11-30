// End-to-end tests: starts the real server against a temp SQLite DB and a fake Resend + Supabase.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const tmp = mkdtempSync(path.join(tmpdir(), "akai-"));
const emails = [], supaRows = [];
let mock, mockPort;

function startServer(port, env) {
  const p = spawn(process.execPath, ["server.js"], { env: { ...process.env, PORT: String(port), ...env }, stdio: ["ignore", "pipe", "pipe"] });
  return new Promise((res, rej) => {
    p.stdout.on("data", d => { if (String(d).includes("running")) res(p); });
    p.stderr.on("data", d => { if (!String(d).includes("ExperimentalWarning")) process.stderr.write(d); });
    p.on("exit", c => rej(new Error("server exited " + c)));
  });
}

const procs = [];
const A = 4801, B = 4802;
const auth = "Basic " + Buffer.from("admin:s3cret").toString("base64");
const post = (port, body, ip = "1.1.1.1") => fetch(`http://localhost:${port}/api/contact`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": ip }, body: JSON.stringify(body) });
const good = { name: "Asha Rao", email: "asha@cityhospital.org", organization: "City Hospital", orgType: "Diagnostic lab", interest: "Clinical AI", country: "United Arab Emirates", message: "Need ambient documentation pilot <script>x</script>" };

before(async () => {
  mock = http.createServer((req, res) => {
    let b = ""; req.on("data", c => b += c); req.on("end", () => {
      if (req.url === "/emails") { emails.push({ auth: req.headers.authorization, body: JSON.parse(b) }); res.writeHead(200, { "Content-Type": "application/json" }); return res.end('{"id":"e1"}'); }
      if (req.url.startsWith("/rest/v1/leads")) {
        assert.equal(req.headers.apikey, "svc");
        if (req.method === "POST") { const row = { id: supaRows.length + 1, ...JSON.parse(b) }; supaRows.push(row); res.writeHead(201, { "Content-Type": "application/json" }); return res.end(JSON.stringify([row])); }
        res.writeHead(200, { "Content-Type": "application/json" }); return res.end(JSON.stringify([...supaRows].reverse()));
      }
      res.writeHead(404); res.end();
    });
  }).listen(0);
  await new Promise(r => mock.on("listening", r));
  mockPort = mock.address().port;
  procs.push(await startServer(A, { DB_PATH: path.join(tmp, "t.db"), ADMIN_PASSWORD: "s3cret", RESEND_API_KEY: "re_test", NOTIFY_EMAIL: "sales@akai.test", RESEND_API_URL: `http://localhost:${mockPort}/emails`, SUPABASE_URL: "", SUPABASE_SERVICE_KEY: "" }));
  procs.push(await startServer(B, { ADMIN_PASSWORD: "s3cret", SUPABASE_URL: `http://localhost:${mockPort}/`, SUPABASE_SERVICE_KEY: "svc", RESEND_API_KEY: "" }));
});
after(() => { procs.forEach(p => p.kill()); mock.close(); rmSync(tmp, { recursive: true, force: true }); });

test("serves the homepage with security headers", async () => {
  const r = await fetch(`http://localhost:${A}/`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /text\/html/);
  assert.ok(r.headers.get("content-security-policy"));
  assert.match(await r.text(), /AK AI Software Technologies/);
});

test("blocks path traversal and 404s unknown files", async () => {
  assert.equal((await fetch(`http://localhost:${A}/..%2fserver.js`)).status, 403);
  assert.equal((await fetch(`http://localhost:${A}/nope.html`)).status, 404);
});

test("health endpoint reports store", async () => {
  assert.deepEqual((await (await fetch(`http://localhost:${A}/api/health`)).json()).store, "sqlite");
  assert.deepEqual((await (await fetch(`http://localhost:${B}/api/health`)).json()).store, "supabase");
});

test("rejects invalid leads with field errors", async () => {
  const r = await post(A, { name: "A", email: "bad", organization: "" }, "2.2.2.2");
  assert.equal(r.status, 422);
  const d = await r.json();
  assert.deepEqual(Object.keys(d.errors).sort(), ["email", "name", "organization"]);
});

test("stores a valid lead in SQLite and emails it", async () => {
  const r = await post(A, good, "3.3.3.3");
  assert.equal(r.status, 201);
  assert.equal((await r.json()).ok, true);
  await new Promise(r => setTimeout(r, 200));
  assert.equal(emails.length, 1);
  assert.equal(emails[0].auth, "Bearer re_test");
  assert.equal(emails[0].body.reply_to, "asha@cityhospital.org");
  assert.ok(!emails[0].body.html.includes("<script>"), "email html is escaped");
  assert.match(emails[0].body.subject, /United Arab Emirates/);
});

test("honeypot submissions are silently dropped", async () => {
  const r = await post(A, { ...good, website: "http://spam" }, "4.4.4.4");
  assert.equal(r.status, 201);
});

test("rate limits a single IP after 5 requests", async () => {
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await post(A, good, "5.5.5.5")).status);
  assert.deepEqual(codes, [201, 201, 201, 201, 201, 429]);
});

test("admin requires password, lists leads and exports CSV", async () => {
  assert.equal((await fetch(`http://localhost:${A}/admin`)).status, 401);
  assert.equal((await fetch(`http://localhost:${A}/admin`, { headers: { Authorization: "Basic " + Buffer.from("admin:wrong").toString("base64") } })).status, 401);
  const page = await (await fetch(`http://localhost:${A}/admin`, { headers: { Authorization: auth } })).text();
  assert.match(page, /City Hospital/);
  assert.ok(!page.includes("<script>x"), "admin html is escaped");
  const csv = await (await fetch(`http://localhost:${A}/admin/leads.csv`, { headers: { Authorization: auth } })).text();
  assert.match(csv.split("\r\n")[0], /^id,createdAt,name/);
  assert.match(csv, /asha@cityhospital.org/);
  assert.match(csv.split("\r\n")[0], /country/);
  assert.match(csv, /United Arab Emirates/);
});

test("stores leads in Supabase when configured", async () => {
  const r = await post(B, good, "6.6.6.6");
  assert.equal(r.status, 201);
  assert.equal(supaRows.length, 1);
  assert.equal(supaRows[0].org_type, "Diagnostic lab");
  assert.equal(supaRows[0].country, "United Arab Emirates");
  const page = await (await fetch(`http://localhost:${B}/admin`, { headers: { Authorization: auth } })).text();
  assert.match(page, /City Hospital/);
});

test("upgrades an older SQLite database that has no country column", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const file = path.join(tmp, "old.db");
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE leads (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL, organization TEXT NOT NULL,
    org_type TEXT, interest TEXT, message TEXT, ip TEXT, user_agent TEXT, created_at TEXT NOT NULL)`);
  db.close();
  const p = await startServer(4803, { DB_PATH: file, ADMIN_PASSWORD: "s3cret", SUPABASE_URL: "", SUPABASE_SERVICE_KEY: "", RESEND_API_KEY: "" });
  procs.push(p);
  const r = await post(4803, good, "7.7.7.7");
  assert.equal(r.status, 201);
  const csv = await (await fetch("http://localhost:4803/admin/leads.csv", { headers: { Authorization: auth } })).text();
  assert.match(csv, /United Arab Emirates/);
});
