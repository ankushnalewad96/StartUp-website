// Storage for contact requests ("leads").
// - Supabase (free, permanent) when SUPABASE_URL and SUPABASE_SERVICE_KEY are set.
// - Otherwise a local SQLite file (great for local dev; on free hosts the disk is wiped on restart).
import { mkdirSync } from "node:fs";
import path from "node:path";

const FIELDS = ["name", "email", "organization", "orgType", "interest", "country", "message", "ip", "userAgent", "createdAt"];
const COLS = { orgType: "org_type", userAgent: "user_agent", createdAt: "created_at" };
const col = f => COLS[f] || f;
const fromRow = r => Object.fromEntries([["id", r.id], ...FIELDS.map(f => [f, r[col(f)]])]);

export async function createStore() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
  if (url && key) return supabaseStore(url.replace(/\/+$/, ""), key);
  return sqliteStore(process.env.DB_PATH || path.join("data", "leads.db"));
}

function supabaseStore(base, key) {
  const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  return {
    kind: "supabase",
    async add(lead) {
      const row = Object.fromEntries(FIELDS.map(f => [col(f), lead[f] ?? null]));
      const r = await fetch(`${base}/rest/v1/leads`, { method: "POST", headers: { ...headers, Prefer: "return=representation" }, body: JSON.stringify(row) });
      if (!r.ok) throw new Error(`Supabase insert ${r.status}: ${(await r.text()).slice(0, 200)}`);
      const [saved] = await r.json();
      return saved.id;
    },
    async list(limit = 500) {
      const r = await fetch(`${base}/rest/v1/leads?select=*&order=created_at.desc&limit=${limit}`, { headers });
      if (!r.ok) throw new Error(`Supabase list ${r.status}`);
      return (await r.json()).map(fromRow);
    },
  };
}

async function sqliteStore(file) {
  const { DatabaseSync } = await import("node:sqlite");
  mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL, organization TEXT NOT NULL,
    org_type TEXT, interest TEXT, country TEXT, message TEXT, ip TEXT, user_agent TEXT, created_at TEXT NOT NULL)`);
  // Add columns introduced after a database was first created.
  const have = new Set(db.prepare("PRAGMA table_info(leads)").all().map(c => c.name));
  if (!have.has("country")) db.exec("ALTER TABLE leads ADD COLUMN country TEXT");
  const ins = db.prepare(`INSERT INTO leads (${FIELDS.map(col).join(",")}) VALUES (${FIELDS.map(() => "?").join(",")})`);
  const sel = db.prepare("SELECT * FROM leads ORDER BY id DESC LIMIT ?");
  return {
    kind: "sqlite",
    async add(lead) { return Number(ins.run(...FIELDS.map(f => lead[f] ?? null)).lastInsertRowid); },
    async list(limit = 500) { return sel.all(limit).map(fromRow); },
  };
}
