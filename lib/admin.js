// Password-protected admin page listing leads (HTTP Basic auth).
import { timingSafeEqual } from "node:crypto";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export function checkAuth(req) {
  const pass = process.env.ADMIN_PASSWORD;
  if (!pass) return "disabled";
  const user = process.env.ADMIN_USER || "admin";
  const m = /^Basic (.+)$/.exec(req.headers.authorization || "");
  if (!m) return false;
  const [u, ...p] = Buffer.from(m[1], "base64").toString().split(":");
  return same(u, user) & same(p.join(":"), pass) ? true : false;
}

export function leadsCsv(leads) {
  const cols = ["id", "createdAt", "name", "email", "organization", "orgType", "interest", "message"];
  const cell = v => { let s = String(v ?? ""); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  return [cols.join(","), ...leads.map(l => cols.map(c => cell(l[c])).join(","))].join("\r\n");
}

export function adminPage(all, kind, q) {
  const needle = q.toLowerCase();
  const leads = needle ? all.filter(l => [l.name, l.email, l.organization, l.interest, l.message].join(" ").toLowerCase().includes(needle)) : all;
  const rows = leads.map(l => `<tr><td>${esc(new Date(l.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }))}</td><td><b>${esc(l.name)}</b><br><a href="mailto:${esc(l.email)}">${esc(l.email)}</a></td><td>${esc(l.organization)}<br><small>${esc(l.orgType)}</small></td><td>${esc(l.interest)}</td><td class="msg">${esc(l.message)}</td></tr>`).join("");
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Leads · Clinova admin</title>
<style>body{margin:0;font:15px/1.5 system-ui,sans-serif;color:#14161a;background:#f4f7f7}header{background:#0b5d63;color:#fff;padding:20px 5vw;display:flex;flex-wrap:wrap;gap:16px;align-items:center}h1{font-size:22px;margin:0;flex:1}
main{padding:24px 5vw}form{display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap}input{font:16px system-ui;padding:10px 12px;border:1px solid #cdd6d7;border-radius:6px;min-width:240px}button,.b{font:600 14px system-ui;padding:10px 16px;border-radius:6px;border:0;background:#e5484d;color:#fff;text-decoration:none;cursor:pointer}
.wrap{overflow-x:auto;background:#fff;border-radius:10px;border:1px solid #dde3e4}table{border-collapse:collapse;width:100%;min-width:820px}th,td{text-align:left;padding:12px 14px;border-bottom:1px solid #e6eaeb;vertical-align:top}th{font-size:13px;color:#4b5560;background:#f8fafa}td.msg{max-width:360px;white-space:pre-wrap}small{color:#4b5560}a{color:#0b5d63}.empty{padding:40px;text-align:center;color:#4b5560}</style></head>
<body><header><h1>Consultation requests</h1><span>${all.length} total · storage: ${esc(kind)}</span><a class="b" href="/admin/leads.csv">Download CSV</a></header>
<main><form method="get"><input name="q" value="${esc(q)}" placeholder="Search name, email, organization"><button>Search</button>${q ? '<a href="/admin" style="align-self:center">Clear</a>' : ""}</form>
<div class="wrap">${leads.length ? `<table><thead><tr><th>Received</th><th>Contact</th><th>Organization</th><th>Interest</th><th>Message</th></tr></thead><tbody>${rows}</tbody></table>` : `<div class="empty">${q ? "No requests match that search." : "No requests yet. They'll appear here as soon as someone submits the contact form."}</div>`}</div></main></body></html>`;
}
