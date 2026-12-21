const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
async function api(p, o) {
  let r;
  try { r = await fetch(p, { headers: { "Content-Type": "application/json" }, ...o, body: o && o.body ? JSON.stringify(o.body) : undefined }); }
  catch { return demoApi(p, o); }                       // opened as a file: no server
  if (!(r.headers.get("content-type") || "").includes("json")) return demoApi(p, o); // Live Server etc.: no real server
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Request failed");
  return j;
}
let leads = [], picked = null;
async function boot() { try { await api("/api/me"); $("#gate").hidden = true; load(); } catch { $("#gate").hidden = false; } }
$("#loginForm").onsubmit = async e => {
  e.preventDefault(); $("#loginErr").textContent = "";
  try { await api("/api/login", { method: "POST", body: { password: $("#pw").value } }); $("#pw").value = ""; boot(); }
  catch (x) { $("#loginErr").textContent = x.message; }
};
$("#logout").onclick = async () => { await api("/api/logout", { method: "POST" }); location.reload(); };
document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => {
  document.querySelectorAll("[data-tab]").forEach(x => x.classList.toggle("on", x === b));
  document.querySelectorAll(".pane").forEach(p => p.hidden = p.id !== b.dataset.tab);
});
async function load() {
  const [s, l] = await Promise.all([api("/api/status"), api("/api/leads").catch(e => ({ leads: [], err: e.message }))]);
  leads = l.leads;
  $("#win").innerHTML = s.windowOpen ? '<span class="tag ok">Calling window open</span>' : '<span class="tag no">Calling window closed</span>';
  $("#conn").textContent = `Time zone: ${s.tz} · CRM: ${s.airtable ? "Airtable connected" : "demo data"} · Automation: ${s.n8n ? "n8n connected" : "demo answers"}` + (l.err ? " · Lead error: " + l.err : "");
  const c = k => leads.filter(x => x.status === k).length;
  $("#stats").innerHTML = [["Total leads", leads.length], ["Interested", c("Interested")], ["Follow-up", c("Follow-up Required")], ["Unreachable", c("Dead / Unreachable")]]
    .map(([a, b]) => `<div class="stat"><b>${b}</b><span>${a}</span></div>`).join("");
  $("#f").innerHTML = ["All", ...new Set(leads.map(x => x.status))].map(x => `<option>${esc(x)}</option>`).join("");
  $("#clead").innerHTML = leads.map(x => `<option value="${esc(x.id)}" data-p="${esc(x.phone)}">${esc(x.id)} – ${esc(x.name)}</option>`).join("");
  fillPhone(); draw();
}
function draw() {
  const t = $("#q").value.toLowerCase(), f = $("#f").value;
  const rows = leads.filter(x => (f === "All" || x.status === f) && (x.name + x.id).toLowerCase().includes(t));
  $("#tbl").innerHTML = "<tr><th>ID</th><th>Name</th><th>Status</th><th>Attempts</th><th>Last outcome</th><th>Next action</th></tr>" +
    rows.map(x => `<tr><td>${esc(x.id)}</td><td>${esc(x.name)}</td><td><span class="tag">${esc(x.status)}</span></td><td>${esc(x.attempts)}/3</td><td>${esc(x.outcome)}</td><td>${esc(x.next)}</td></tr>`).join("");
}
$("#q").oninput = draw; $("#f").onchange = draw;
function fillPhone() { const o = $("#clead").selectedOptions[0]; if (o) $("#cphone").value = o.dataset.p || ""; }
$("#clead").onchange = fillPhone;
$("#sdate").value = new Date().toISOString().slice(0, 10);
$("#find").onclick = async () => {
  picked = null; $("#slots").innerHTML = "";
  try {
    const j = await api("/api/slots?date=" + encodeURIComponent($("#sdate").value));
    const s = j.slots.map(x => typeof x === "string" ? { time: x, free: true } : x);
    if (!s.length) { $("#slots").innerHTML = '<span class="tag no">No slots on this day</span>'; return; }
    $("#slots").innerHTML = s.map(x => `<button class="chip" ${x.free ? "" : "disabled"} data-t="${esc(x.time)}">${esc(x.time)}</button>`).join("");
    $("#slots").querySelectorAll(".chip").forEach(b => b.onclick = () => { picked = b.dataset.t; $("#slots").querySelectorAll(".chip").forEach(c => c.classList.toggle("on", c === b)); });
  } catch (e) { $("#slots").innerHTML = `<span class="tag no">${esc(e.message)}</span>`; }
};
$("#appt").onclick = async () => {
  try {
    const j = await api("/api/appointment", { method: "POST", body: { lead_id: $("#alead").value.trim(), date: $("#sdate").value, time: picked } });
    $("#aout").innerHTML = '<div class="msg">' + Object.entries(j.appointment).map(([k, v]) => `<div><b>${esc(k)}:</b> ${esc(v)}</div>`).join("") + "</div>";
  } catch (e) { $("#aout").innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
};
$("#dial").onclick = async () => {
  $("#dial").disabled = true;
  try {
    const j = await api("/api/call", { method: "POST", body: { lead_id: $("#clead").value, phone: $("#cphone").value.trim() } });
    $("#cout").innerHTML = `<div class="msg">Call ${esc(j.call.status)} · ID ${esc(j.call.call_id)} (${esc(j.mode)} mode)</div>`;
  } catch (e) { $("#cout").innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
  $("#dial").disabled = false;
};
boot();
