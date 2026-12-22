// Settings page: Last.fm details, import, Spotify, experimental pages, start over.

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
// Which version this window runs (from the ?v= on its scripts): compare with other tabs / the installed app.
$("#appVersion").textContent = `App version ${(document.querySelector('script[src*="settings.js"]')?.src.match(/v=(\d+)/) || [])[1] || "?"}`
  + " · after an update, tap Full reload in every open tab and in the installed app.";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => Number(n).toLocaleString();

function toast(text, ms = 4000) {
  const t = $("#toast");
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => (t.hidden = true), ms);
}

// ---------------------------------------------------------------- 4 · Data library (progress, pause / resume)
const LIB_NAMES = { artist: "Artists", album: "Albums", song: "Songs" };
async function showLibrary() {
  let s;
  try { s = await api("/api/library/status"); } catch (e) { $("#libStatus").textContent = e.message; return; }
  const rows = Object.entries(s.kinds).map(([k, v]) => {
    const pct = v.total ? Math.floor((100 * v.done) / v.total) : 0;
    return `<div class="lib-row"><span class="lib-name">${LIB_NAMES[k]}</span>
      <span class="lib-bar"><span style="width:${pct}%"></span></span>
      <span class="lib-num">${fmt(v.done)} / ${fmt(v.total)} <span class="hint">· ${fmt(v.found)} found</span></span></div>`;
  }).join("");
  const what = !s.hasKey ? "Fill in your Last.fm details above first."
    : s.paused ? "Paused."
    : s.running ? `Working${s.current ? ` on ${esc(s.current.name)}${s.current.kind !== "artist" ? " · " + esc(s.current.artist) : ""}` : ""}… about ${fmt(s.etaMinutes)} min to go (only while the app is open).`
    : s.elsewhere ? "Being filled in another tab or window of the app."
    : s.left === 0 ? "Complete. New songs are added automatically."
    : "Waiting (starts by itself a few seconds after the app opens).";
  $("#libStatus").innerHTML = rows + `<p class="hint">${what}${s.error ? ` <span class="err">Last problem: ${esc(s.error)}</span>` : ""}</p>`;
  $("#libToggle").textContent = s.paused ? "Resume" : "Pause";
  $("#libToggle").disabled = !s.hasKey;
}
$("#libToggle").addEventListener("click", async () => {
  const paused = $("#libToggle").textContent === "Resume";
  await api(paused ? "/api/library/start" : "/api/library/pause");
  showLibrary();
});
showLibrary();
setInterval(showLibrary, 2000);

// ---------------------------------------------------------------- 5 · Top 2000 vote lists
// Read-only here: the lists are built on the PC (votes_builder.py, outside this app) and published encrypted with the app.
// With the password they're decrypted on this device; the password isn't kept.
function showVotes(st, remote) {
  const when = (iso) => iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "?";
  let line;
  if (st.loaded) line = `${st.people.length} people · ${st.lists} vote lists · version of ${when(st.updated)}.`;
  else line = "Not loaded on this device yet.";
  if (remote && !remote.published) line += st.loaded ? "" : " (No vote lists have been published yet.)";
  else if (remote?.newer && st.loaded) line += ` <b>A newer version (${when(remote.updated)}) is available:</b> type the password to update.`;
  $("#voteStatus").innerHTML = line;
  $("#voteLoad").textContent = st.loaded ? "Update" : "Load";
  $("#voteForget").hidden = !st.loaded;
  $("#votePeople").innerHTML = st.people.map((p) => `
    <div class="vote-person">
      <div class="vote-person-head"><b>${esc(p.name)}</b><span class="hint">${p.lists.length} edition${p.lists.length === 1 ? "" : "s"}</span></div>
      ${p.lists.map((l) => `
        <details class="vote-list">
          <summary><span class="vote-year">${l.year}</span>
            <span>${l.songs} songs${l.free ? ` (${l.free} free choice)` : ""}${l.source === "table" ? " · from the old table" : ""} · ${l.inT2k} ever in the Top 2000 · ${l.inScrobbles} in your scrobbles</span>
            ${l.url ? `<a class="link-btn" href="${esc(l.url)}" target="_blank" rel="noopener">NPO page</a>` : ""}</summary>
          <ol class="vote-tracks">${l.tracks.map((t) => `<li>${esc(t.artist)} – ${esc(t.title)}${t.free ? ' <span class="hint">(free choice)</span>' : ""}
            ${t.t2k !== null ? ` <a class="t2k-chip${t.t2kLatest ? "" : " old"}" href="./#top2000=${t.t2k}" title="Top 2000${t.t2kLatest ? `: #${t.t2kLatest} in the latest edition` : " (earlier editions)"} · open it on the Top 2000 page">T2K${t.t2kLatest ? ` #${t.t2kLatest}` : ""}</a>` : ""}${t.plays ? ` <span class="tag-mini" title="Your plays">♪ ${fmt(t.plays)}</span>` : ""}</li>`).join("")}</ol>
        </details>`).join("")}
    </div>`).join("");
}
let voteRemote = null;
async function refreshVotes(checkRemote) {
  try {
    if (checkRemote) $("#voteRemember").checked = (await api("/api/votes/remembered").catch(() => ({}))).remembered || false;
    if (checkRemote &&(await api("/api/votes/auto").catch(() => ({}))).updated) toast("Vote lists updated to the newest version.", 5000);
    if (checkRemote) voteRemote = await api("/api/votes/remote").catch(() => voteRemote);
    showVotes(await api("/api/votes/state"), voteRemote);
  } catch (e) { $("#voteStatus").textContent = e.message; }
}
$("#voteForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("#voteLoad"), pw = $("#votePassword");
  btn.disabled = true; $("#voteStatus").textContent = "Unlocking…";
  try {
    const st = await api("/api/votes/sync", { method: "POST", body: JSON.stringify({ password: pw.value, remember: $("#voteRemember").checked }) });
    pw.value = "";
    voteRemote = await api("/api/votes/remote").catch(() => null);
    showVotes(st, voteRemote);
    toast(`Loaded: ${st.people.length} people, ${st.lists} vote lists.${st.remembered ? " Newer versions now load by themselves." : ""}`, 5000);
  } catch (err) { toast(err.message, 6000); refreshVotes(false); }
  btn.disabled = false;
});
$("#voteForget").addEventListener("click", async () => {
  if (confirm("Remove the vote lists from this device? You can load them again with the password.")) showVotes(await api("/api/votes/forget"), voteRemote);
});
// Another tab loaded them, or you come back to this tab / the app.
if ("BroadcastChannel" in window) new BroadcastChannel("ss-votes").addEventListener("message", () => refreshVotes(false));
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshVotes(false); });
refreshVotes(true);

// ---------------------------------------------------------------- 2 · Tidy names (engine-tidy.js)
async function showTidy() {
  let r;
  try { r = await api("/api/tidy/report"); } catch (e) { $("#tidyReport").textContent = e.message; return; }
  $("#tidyOn").checked = r.on;
  if (!r.on) { $("#tidyReport").innerHTML = '<p class="hint">Off: songs, albums and artists are shown exactly as Last.fm has them.</p>'; return; }
  const KINDS = [["songs", "Songs joined", "song versions"], ["albums", "Album names joined", "album names"],
    ["moved", "Singles and compilations to the album", "songs"],
    ["lastfm", "Only on a compilation: album from Last.fm", "songs"],
    ["artists", "Artists", "credits"], ["shared", "Songs that count for more than one artist", "songs"]];
  $("#tidyReport").innerHTML = `<p class="hint">${fmt(r.changed)} of ${fmt(r.rows)} scrobbles are shown tidier.
      Albums from Last.fm known for ${fmt(r.lastfmKnown || 0)} songs (the data library, section 4, adds more over time;
      they're used from the next start).</p>`
    + KINDS.filter(([k]) => r.counts[k]).map(([k, title, what]) => `
      <details class="tidy-kind"><summary>${title}: ${fmt(r.counts[k])} ${what}</summary>
        <table class="tidy-table">${r[k].map((x) => `<tr><td>${esc(x.from)}</td><td>→ ${esc(x.to)}</td><td class="num">${fmt(x.plays)}</td></tr>`).join("")}</table>
        ${r.counts[k] > r[k].length ? `<p class="hint">The ${r[k].length} most played shown.</p>` : ""}
      </details>`).join("");
}
$("#tidyOn").addEventListener("change", (e) => {
  try { localStorage.setItem("ss-tidy", e.target.checked ? "1" : "0"); } catch {}
  location.reload();                                         // the scrobbles are tidied when they load
});
showTidy();

// ---------------------------------------------------------------- 6 · Experimental pages (menu rebuilds on reload)
$("#showLab").checked = !!window.showLab;
$("#showLab").addEventListener("change", (e) => {
  try { localStorage.setItem("ss-show-lab", e.target.checked ? "1" : "0"); } catch {}
  location.reload();
});

// ---------------------------------------------------------------- 1 · Last.fm
const s = Studio.settings();
$("#lfUser").value = s.lastfm_user || "";
$("#lfKey").value = s.lastfm_api_key || "";
$("#spId").value = s.spotify_client_id || "";

$("#saveLastfm").addEventListener("click", () => {
  const user = $("#lfUser").value.trim(), key = $("#lfKey").value.trim();
  if (!user || !/^[0-9a-f]{32}$/i.test(key)) { toast("Fill in your username and a 32-character API key.", 6000); return; }
  Studio.saveSettings({ ...Studio.settings(), lastfm_user: user, lastfm_api_key: key });
  toast("Last.fm details saved on this device.");
});

// ---------------------------------------------------------------- 2 · data
async function showData() {
  const d = await api("/api/data/info");
  const est = await Studio.storageEstimate();
  const items = [];
  if (d.scrobbles) items.push(["ok", `${fmt(d.scrobbles)} scrobbles, from ${d.first} to ${d.last}.`]);
  else items.push(["warn", "No scrobbles on this device yet."]);
  items.push([d.locations ? "ok" : "warn", d.locations ? `${d.locations} weather location period(s), ${fmt(d.weather_rows)} hours of weather.` : "No weather locations yet."]);
  if (est?.usage) items.push(["ok", `Using about ${Math.round(est.usage / 1e6)} MB of this device's storage.`]);
  $("#dataStatus").innerHTML = items.map(([c, t]) => `<li class="${c}">${esc(t)}</li>`).join("");
}

$("#csvFile").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const msg = $("#importMsg");
  msg.className = "msg";
  msg.textContent = `Reading ${file.name} (${Math.round(file.size / 1e6)} MB)…`;
  try {
    const r = await Studio.importCSV(await file.text());
    msg.textContent = `Imported: ${fmt(r.added)} new scrobbles (${fmt(r.read)} in the file). You now have ${fmt(r.total)}.`;
    showData();
  } catch (err) {
    msg.className = "msg err";
    msg.textContent = err.message;
  }
  e.target.value = "";
});

$("#downloadAll").addEventListener("click", async () => {
  if (!confirm("Download your whole Last.fm history to this device? About 25 minutes for 120,000 scrobbles; keep this page open.")) return;
  const btn = $("#downloadAll"), msg = $("#importMsg");
  btn.disabled = true;
  msg.className = "msg";
  try {
    let st = await api("/api/refresh?mode=full", { method: "POST" });
    while (st.running) {
      await new Promise((r) => setTimeout(r, 1000));
      st = await api("/api/refresh/status");
      if (st.pages) msg.textContent = `Downloading page ${fmt(st.page)} of ${fmt(st.pages)}…`;
    }
    if (st.error) throw new Error(st.error);
    msg.textContent = `Done: ${fmt(st.total)} scrobbles on this device.`;
    showData();
  } catch (err) {
    msg.className = "msg err";
    msg.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

// ---------------------------------------------------------------- 3 · Spotify
$("#redirectUri").textContent = Studio.redirectUri();
$("#redirectUri").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(Studio.redirectUri()); toast("Copied."); } catch {}
});

async function showSpotify() {
  const st = await api("/api/spotify/status");
  $("#spStatus").textContent = st.connected ? `Connected as ${st.user}` : st.configured ? "Not connected yet" : "";
  $("#spDisconnect").hidden = !st.connected;
}
$("#spConnect").addEventListener("click", () => {
  const id = $("#spId").value.trim();
  if (!/^[0-9a-f]{32}$/i.test(id)) { toast("Paste the 32-character Client ID from the Spotify dashboard.", 6000); return; }
  Studio.saveSettings({ ...Studio.settings(), spotify_client_id: id });
  Studio.spotifyLogin().catch((e) => toast(e.message, 8000));
});
$("#spDisconnect").addEventListener("click", () => {
  localStorage.removeItem("ss-spotify-token");
  showSpotify();
});
// Check Spotify: each step once (engine: spotify/check), with Spotify's own answer per step and a verdict.
$("#spCheck").addEventListener("click", async () => {
  const btn = $("#spCheck"), out = $("#spCheckOut");
  btn.disabled = true; btn.textContent = "Checking…";
  out.hidden = false; out.innerHTML = '<p class="hint">Asking Spotify…</p>';
  try {
    const r = await api("/api/spotify/check");
    const icon = (s) => (s.ok ? (s.warn ? "⚠️" : "✅") : "❌");
    out.innerHTML = `<ul class="checks">${r.steps.map((s) => `<li class="${s.ok ? (s.warn ? "warn" : "ok") : "err"}">${icon(s)} <b>${esc(s.name)}</b>: ${esc(s.detail)}${
      s.status ? ` <span class="hint">· HTTP ${s.status}${s.ms !== undefined ? `, ${fmt(s.ms)} ms` : ""}</span>` : ""}</li>`).join("")}</ul>
      <p class="sp-verdict"><b>${esc(r.verdict)}</b></p>
      <p class="hint">Checked ${new Date().toLocaleTimeString()}.</p>`;
    showSpCache(r.cache);
  } catch (e) { out.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  btn.disabled = false; btn.textContent = "Check Spotify";
});
// Songs already looked up on Spotify are remembered (so a new playlist needs fewer searches); can be cleared.
function showSpCache(c) {
  if (!c) return;
  $("#spCache").innerHTML = c.found || c.missing ? `Remembered on this device: ${fmt(c.found)} songs found on Spotify${c.missing ? `, ${fmt(c.missing)} not there (looked up again after 3 days)` : ""}.
    <button type="button" class="link-btn" id="spForget">forget</button>` : "";
  $("#spForget")?.addEventListener("click", async () => { showSpCache(await api("/api/spotify/forget", { method: "POST" })); toast("Forgotten: songs will be looked up again."); });
}

// ---------------------------------------------------------------- 7 · start over
$("#wipeBtn").addEventListener("click", async () => {
  if (!confirm("Delete all scrobbles, weather and locations on this device? This can't be undone (you can re-import Scrobbles.csv).")) return;
  await Studio.clearAll();
  toast("Data on this device deleted.");
  showData();
});

// ---------------------------------------------------------------- collapsible sections
// Tap a section's title to open or close it; which ones are open is remembered. A link like settings.html#weather
// opens that section and scrolls to it.
const OPEN_KEY = "ss-settings-open";
const openSet = () => { try { return new Set(JSON.parse(localStorage.getItem(OPEN_KEY) || "[]")); } catch { return new Set(); } };
function setOpen(sec, open, remember = true) {
  sec.classList.toggle("collapsed", !open);
  sec.querySelector(".card-head").setAttribute("aria-expanded", open);
  if (!remember) return;
  const s = openSet();
  open ? s.add(sec.id) : s.delete(sec.id);
  try { localStorage.setItem(OPEN_KEY, JSON.stringify([...s])); } catch {}
}
function openFromHash() {
  const sec = location.hash && document.getElementById(location.hash.slice(1));
  if (!sec || !sec.classList.contains("fold")) return;
  setOpen(sec, true);
  sec.scrollIntoView({ block: "start" });
}
{
  const open = openSet();
  $$("main.settings > section.card[id]").forEach((sec) => {
    const head = sec.querySelector(".card-head");
    sec.classList.add("fold");
    head.setAttribute("role", "button");
    head.tabIndex = 0;
    setOpen(sec, open.has(sec.id), false);
    const toggle = (e) => { if (e.target.closest("a, button, input")) return; setOpen(sec, sec.classList.contains("collapsed")); };
    head.addEventListener("click", toggle);
    head.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(e); } });
  });
  $("main.settings").insertAdjacentHTML("afterbegin", `<div class="fold-all"><button type="button" class="link-btn" id="foldOpen">open all</button> ·
    <button type="button" class="link-btn" id="foldClose">close all</button></div>`);
  $("#foldOpen").addEventListener("click", () => $$("section.fold").forEach((s) => setOpen(s, true)));
  $("#foldClose").addEventListener("click", () => $$("section.fold").forEach((s) => setOpen(s, false)));
  window.addEventListener("hashchange", openFromHash);
  openFromHash();
}

// ---------------------------------------------------------------- start
(async () => {
  try { await Studio.spotifyCallback(); } catch (e) { toast(e.message, 8000); }
  showData();
  showSpotify();
  api("/api/spotify/check-cache").then(showSpCache).catch(() => {});
})();
