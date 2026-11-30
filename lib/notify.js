// Email alert for each new lead via Resend (free tier: 3,000 emails/month).
// Set RESEND_API_KEY and NOTIFY_EMAIL to turn it on. Without them, leads are only stored.
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// env: process.env in Node, the Worker's env in Cloudflare.
export async function notify(lead, env) {
  const key = env.RESEND_API_KEY, to = env.NOTIFY_EMAIL;
  if (!key || !to) return false;
  const rows = [["Name", lead.name], ["Email", lead.email], ["Organization", lead.organization], ["Type", lead.orgType], ["Interest", lead.interest], ["Country", lead.country || "—"], ["Message", lead.message || "—"], ["Received", lead.createdAt]];
  const r = await fetch(env.RESEND_API_URL || "https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.MAIL_FROM || "Website <onboarding@resend.dev>",
      to: to.split(",").map(s => s.trim()),
      reply_to: lead.email,
      subject: `New consultation request: ${lead.organization}${lead.country ? ` (${lead.country})` : ""}`,
      text: rows.map(([k, v]) => `${k}: ${v}`).join("\n"),
      html: `<h2 style="font-family:sans-serif">New consultation request</h2><table style="font-family:sans-serif;border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="padding:6px 16px 6px 0;color:#555;vertical-align:top">${k}</td><td style="padding:6px 0;white-space:pre-wrap">${esc(v)}</td></tr>`).join("")}</table>`,
    }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return true;
}
