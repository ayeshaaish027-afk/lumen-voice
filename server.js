require("dotenv").config();
const express = require("express"), crypto = require("crypto"), path = require("path");
const app = express(), E = process.env, PORT = E.PORT || 3000;
const SECRET = E.SESSION_SECRET || "dev-secret-change-me", PASS = E.ADMIN_PASSWORD || "admin123";
app.set("trust proxy", 1);
app.use(express.json({ limit: "20kb" }));
app.use((q, r, n) => { r.setHeader("X-Content-Type-Options", "nosniff"); r.setHeader("X-Frame-Options", "DENY"); n(); });

// ---- login (signed cookie, 8 hours)
const sign = v => crypto.createHmac("sha256", SECRET).update(v).digest("hex");
const token = () => { const x = String(Date.now() + 8 * 3600e3); return x + "." + sign(x); };
const valid = t => { if (!t) return false; const [p, s] = t.split("."); return !!s && s.length === 64 && Number(p) > Date.now() && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(sign(p))); };
const cookie = q => ((q.headers.cookie || "").split(";").map(c => c.trim().split("=")).find(c => c[0] === "s") || [])[1];
const auth = (q, r, n) => valid(cookie(q)) ? n() : r.status(401).json({ error: "Please log in" });
const tries = {};
app.post("/api/login", (q, r) => {
  const t = tries[q.ip] = (tries[q.ip] || []).filter(x => Date.now() - x < 6e5);
  if (t.length >= 5) return r.status(429).json({ error: "Too many attempts. Wait 10 minutes." });
  const a = Buffer.from(String(q.body.password || "")), b = Buffer.from(PASS);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
    r.setHeader("Set-Cookie", "s=" + token() + "; HttpOnly; Path=/; SameSite=Lax; Max-Age=28800" + (E.NODE_ENV === "production" ? "; Secure" : ""));
    return r.json({ ok: true });
  }
  t.push(Date.now()); r.status(401).json({ error: "Wrong password" });
});
app.post("/api/logout", (q, r) => { r.setHeader("Set-Cookie", "s=; HttpOnly; Path=/; Max-Age=0"); r.json({ ok: true }); });
app.get("/api/me", auth, (q, r) => r.json({ ok: true }));

// ---- helpers
function windowOpen() { // Monday-Saturday, 10:00-19:00 in BUSINESS_TZ
  const p = new Intl.DateTimeFormat("en-US", { timeZone: E.BUSINESS_TZ || "UTC", weekday: "short", hour: "numeric", hour12: false }).formatToParts(new Date());
  const g = t => p.find(x => x.type === t).value, h = Number(g("hour")) % 24;
  return g("weekday") !== "Sun" && h >= 10 && h < 19;
}
async function n8n(name, payload, demo) {
  const url = E["N8N_URL_" + name];
  if (!url) return { mode: "demo", data: demo };
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(E.N8N_SECRET ? { "X-Api-Key": E.N8N_SECRET } : {}) }, body: JSON.stringify(payload) });
  if (!r.ok) throw new Error("n8n answered with status " + r.status);
  return { mode: "live", data: await r.json() };
}
const DEMO = [
  ["L-1001", "Ahmed Raza", "+15550100101", "Interested", 1, "Answered", "Callback Tuesday 2 PM"],
  ["L-1002", "Sara Khan", "+15550100102", "Follow-up Required", 2, "Answered", "Send information"],
  ["L-1003", "John Miller", "+15550100103", "Attempted", 1, "No answer", "Retry in next window"],
  ["L-1004", "Maria Lopez", "+15550100104", "Not Interested", 1, "Answered", "No further action"],
  ["L-1005", "David Chen", "+15550100105", "Dead / Unreachable", 3, "No answer", "Archived"],
  ["L-1006", "Emma Brown", "+15550100106", "Ready to Call", 0, "", "Call when window opens"]
].map(([id, name, phone, status, attempts, outcome, next]) => ({ id, name, phone, status, attempts, outcome, next }));

// ---- data routes (all need login)
app.get("/api/status", auth, (q, r) => r.json({
  windowOpen: windowOpen(), tz: E.BUSINESS_TZ || "UTC",
  airtable: !!E.AIRTABLE_TOKEN, n8n: !!(E.N8N_URL_SLOTS || E.N8N_URL_APPOINTMENT || E.N8N_URL_CALL)
}));
app.get("/api/leads", auth, async (q, r) => {
  try {
    if (!E.AIRTABLE_TOKEN) return r.json({ mode: "demo", leads: DEMO });
    const u = `https://api.airtable.com/v0/${E.AIRTABLE_BASE_ID}/${encodeURIComponent(E.AIRTABLE_TABLE || "Leads")}?pageSize=100`;
    const x = await fetch(u, { headers: { Authorization: "Bearer " + E.AIRTABLE_TOKEN } });
    if (!x.ok) throw new Error("Airtable answered with status " + x.status);
    const j = await x.json();
    r.json({ mode: "live", leads: j.records.map(({ id, fields: f }) => ({ id: f["Lead ID"] || id, name: f["Name"] || "", phone: f["Phone"] || "", status: f["Interest Status"] || "New", attempts: f["Call Attempts"] || 0, outcome: f["Last Call Outcome"] || "", next: f["Next Action"] || "" })) });
  } catch (e) { r.status(502).json({ error: e.message }); }
});
app.get("/api/slots", auth, async (q, r) => {
  try {
    const date = String(q.query.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return r.status(400).json({ error: "Pick a valid date" });
    const day = new Date(date + "T12:00:00Z").getUTCDay();
    const demo = day === 0 ? [] : Array.from({ length: 9 }, (_, i) => ({ time: String(10 + i).padStart(2, "0") + ":00", free: ![11, 15].includes(10 + i) }));
    const x = await n8n("SLOTS", { date }, demo);
    r.json({ mode: x.mode, slots: x.data.slots || x.data });
  } catch (e) { r.status(502).json({ error: e.message }); }
});
app.post("/api/appointment", auth, async (q, r) => {
  try {
    const { lead_id, date, time } = q.body || {};
    if (!lead_id) return r.status(400).json({ error: "Enter a lead ID" });
    const x = await n8n("APPOINTMENT", { lead_id, date, time }, date && time ? { lead_id, status: "Scheduled", date, time, with: "Sales representative" } : { lead_id, status: "No appointment found" });
    r.json({ mode: x.mode, appointment: x.data });
  } catch (e) { r.status(502).json({ error: e.message }); }
});
app.post("/api/call", auth, async (q, r) => {
  try {
    const { lead_id, phone } = q.body || {};
    if (!lead_id || !/^\+?[0-9]{8,15}$/.test(String(phone || ""))) return r.status(400).json({ error: "Enter a lead ID and a phone number like +15550100102" });
    if (!windowOpen()) return r.status(409).json({ error: "Outside the calling window (Monday to Saturday, 10 AM to 7 PM)." });
    const x = await n8n("CALL", { lead_id, phone }, { call_id: "demo-" + Date.now(), status: "queued", lead_id, phone });
    r.json({ mode: x.mode, call: x.data });
  } catch (e) { r.status(502).json({ error: e.message }); }
});

app.use(express.static(path.join(__dirname, "public")));
app.listen(PORT, () => console.log("Website running on http://localhost:" + PORT));
