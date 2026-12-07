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
// The bookmark: runs on an NPO vote list page, reads the list from the page's own data and comes back here
// with it in the address (after the #, which never goes to a server). Written as a normal function, turned
// into a javascript: link below.
function readVoteListOnNpo() {
  const s = [...document.scripts].map((x) => x.textContent).join("").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  const a = s.indexOf('"tracks":[');
  if (a < 0) { alert("No Top 2000 vote list on this page. Open a vote list link first."); return; }
  let i = a + 9, d = 0;
  for (; i < s.length; i++) { if (s[i] === "[") d++; else if (s[i] === "]" && !--d) break; }
  const tracks = JSON.parse(s.slice(a + 9, i + 1)).map((t) => [t.artist, t.title, t.freeChoice ? 1 : 0]);
  const who = (s.match(/"userName":"([^"]*)"/) || [])[1] || "";
  const data = { id: location.pathname.split("/").pop(), url: location.href.split(/[?#]/)[0], who, tracks };
  location.href = "__APP__#votes=" + encodeURIComponent(JSON.stringify(data));
}
const voteBookmarklet = "javascript:" + encodeURIComponent("(" + readVoteListOnNpo.toString().replace("__APP__", new URL("settings.html", location.href).href) + ")()");
$("#voteBookmarklet").href = voteBookmarklet;
$("#voteBookmarklet").addEventListener("click", (e) => { e.preventDefault(); toast("Drag this button to your bookmarks bar (on a phone: use Copy code).", 5000); });
$("#voteCopyCode").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(voteBookmarklet); toast("Code copied. Paste it as the address of a new bookmark named e.g. \"Read vote list\".", 6000); }
  catch { prompt("Copy this code:", voteBookmarklet); }
});

const postVotes = (route, body) => api("/api/votes/" + route, { method: "POST", body: JSON.stringify(body) });
function showVotes(st) {
  $("#votePeople").innerHTML = st.people.map((p) => `
    <div class="vote-person" data-person="${p.id}">
      <div class="vote-person-head"><b>${esc(p.name)}</b>
        <button type="button" class="link-btn" data-act="rename">rename</button>
        <button type="button" class="link-btn" data-act="delete">delete</button></div>
      ${p.lists.map((l) => `
        <details class="vote-list">
          <summary><span class="vote-year">${l.year}</span>
            ${l.songs ? `<span>${l.songs} songs${l.free ? ` (${l.free} free choice)` : ""}${l.source === "table" ? " · from a pasted table" : ""} · ${l.inT2k} ever in the Top 2000 · ${l.inScrobbles} in your scrobbles</span>`
              : `<span class="hint">not read yet</span>`}
            ${l.url ? `<a class="btn ghost small" href="${esc(l.url)}" rel="noopener" title="Opens the NPO page here; tap your bookmark there to come back with the list">Open</a>` : ""}
            <button type="button" class="link-btn" data-act="unlink" data-id="${esc(l.id)}">remove</button></summary>
          ${l.songs ? `<ol class="vote-tracks">${l.tracks.map((t) => `<li>${esc(t.artist)} – ${esc(t.title)}${t.free ? ' <span class="hint">(free choice)</span>' : ""}
            ${t.t2k !== null ? ' <span class="tag-mini" title="Was in the Top 2000">T2K</span>' : ""}${t.plays ? ` <span class="tag-mini" title="Your plays">♪ ${fmt(t.plays)}</span>` : ""}</li>`).join("")}</ol>` : ""}
        </details>`).join("")}
      <div class="param-row vote-add">
        <input type="url" class="vote-url" placeholder="Paste a vote list link (npo.nl/luister/stem/…)">
        <input type="number" class="vote-yr" placeholder="Year" min="1999" max="2100" title="Read from the link; fill in if it's missing">
        <button type="button" class="btn ghost" data-act="link">Add link</button>
      </div>
    </div>`).join("") || '<p class="hint">No people yet. Add yourself first.</p>';
  // Read lists that still need a person (stored, so they wait here until you file or discard them).
  const box = $("#votePending");
  box.hidden = !st.pending.length;
  box.innerHTML = st.pending.map((l) => `
    <div class="vote-pend" data-pend="${esc(l.id)}">
      <b>To file: vote list${l.who ? ` of ${esc(l.who)}` : " (no NPO name)"}</b>${l.year ? ` · ${l.year}` : ""} · ${l.tracks.length} songs
      ${l.url ? `<a href="${esc(l.url)}" rel="noopener" class="link-btn">open on NPO</a>` : ""}
      <div class="hint">${l.tracks.slice(0, 3).map(([a, t]) => `${esc(a)} – ${esc(t)}`).join(" · ")}…</div>
      <div class="param-row">
        <select class="pend-person"><option value="">— choose a person —</option>${st.people.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}<option value="__new">+ new person…</option></select>
        <input type="text" class="pend-name" placeholder="New person's name" value="${esc(l.who)}" hidden>
        <input type="number" class="pend-year" placeholder="Year" value="${l.year || ""}" min="1999" max="2100">
        <button type="button" class="btn" data-pend-act="save">Save</button>
        <button type="button" class="link-btn" data-pend-act="discard">discard</button>
      </div>
    </div>`).join("");
}
// Redraw from storage, keeping anything you were typing in the "add link" fields.
async function refreshVotes() {
  const typed = $$("#votePeople .vote-add").map((r) => [r.closest("[data-person]").dataset.person, r.querySelector(".vote-url").value, r.querySelector(".vote-yr").value]);
  try { showVotes(await api("/api/votes/state")); } catch (e) { $("#votePeople").textContent = e.message; return; }
  for (const [person, url, yr] of typed) {
    const row = $(`#votePeople [data-person="${person}"] .vote-add`);
    if (row && (url || yr)) { row.querySelector(".vote-url").value = url; row.querySelector(".vote-yr").value = yr; }
  }
}
async function importVotes(body) {
  try {
    const r = await postVotes("import", body);
    if (r.status === "filed") toast(`Saved: ${r.person}'s ${r.year} vote list (${r.songs} songs).`, 6000);
    else toast("Read and kept. Which person (and year) is it for? See \"To file\" below.", 6000);
    showVotes(r);
    $("#votes").scrollIntoView({ block: "start" });
  } catch (e) { toast(e.message, 8000); }
}
$("#votePersonAdd").addEventListener("click", async () => {
  try { showVotes(await api("/api/votes/person?" + new URLSearchParams({ do: "add", name: $("#votePersonName").value }))); $("#votePersonName").value = ""; }
  catch (e) { toast(e.message, 6000); }
});
$("#votePeople").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  if (b.closest("summary")) e.preventDefault();             // buttons in a list's header don't fold it open
  const person = b.closest("[data-person]").dataset.person;
  try {
    if (b.dataset.act === "rename") {
      const name = prompt("New name:", b.parentElement.querySelector("b").textContent);
      if (name) showVotes(await api("/api/votes/person?" + new URLSearchParams({ do: "rename", id: person, name })));
    } else if (b.dataset.act === "delete") {
      if (confirm("Delete this person and their vote lists on this device?")) showVotes(await api("/api/votes/person?" + new URLSearchParams({ do: "delete", id: person })));
    } else if (b.dataset.act === "unlink") {
      if (confirm("Remove this vote list?")) showVotes(await api("/api/votes/link?" + new URLSearchParams({ do: "delete", id: b.dataset.id })));
    } else if (b.dataset.act === "link") {
      const row = b.closest(".vote-add");
      showVotes(await api("/api/votes/link?" + new URLSearchParams({ do: "add", person, url: row.querySelector(".vote-url").value, year: row.querySelector(".vote-yr").value })));
    }
  } catch (err) { toast(err.message, 7000); }
});
// Year: filled in from the link as soon as you paste it (…/npo-radio-2-top-2000-2026/…).
$("#votePeople").addEventListener("input", (e) => {
  if (!e.target.matches(".vote-url")) return;
  // the year in "…top-2000-2026/inzending/" ("2000" is the list's name; 2024's links have no year: fill it in)
  const round = (e.target.value.match(/\/stem\/([^/]+)\/inzending\//) || [])[1] || "";
  const y = (round.match(/20\d{2}/g) || []).filter((x) => x !== "2000").pop();
  if (y) e.target.closest(".vote-add").querySelector(".vote-yr").value = y;
});
$("#votePending").addEventListener("change", (e) => {
  if (e.target.matches(".pend-person")) e.target.closest(".vote-pend").querySelector(".pend-name").hidden = e.target.value !== "__new";
});
$("#votePending").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-pend-act]");
  if (!b) return;
  const card = b.closest(".vote-pend"), id = card.dataset.pend;
  if (b.dataset.pendAct === "discard") {
    if (confirm("Throw this read list away?")) showVotes(await api("/api/votes/link?" + new URLSearchParams({ do: "discard", id })));
    return;
  }
  const person = card.querySelector(".pend-person").value;
  if (!person) { toast("Choose a person first (or + new person).", 5000); return; }
  const list = (await api("/api/votes/state")).pending.find((l) => l.id === id);
  if (!list) { refreshVotes(); return; }
  importVotes({ payload: list, person: person === "__new" ? null : person, newName: person === "__new" ? card.querySelector(".pend-name").value : null,
    year: card.querySelector(".pend-year").value });
});
// Pasted table (Year, Name, Artist, Title): show the names with their years, choose who each one is, import.
$("#voteTableCheck").addEventListener("click", async () => {
  const box = $("#voteTablePreview");
  try {
    const p = await postVotes("table-preview", { text: $("#voteTable").value });
    const opts = (n) => `<option value="new"${n.person ? "" : " selected"}>New person "${esc(n.name)}"</option>`
      + p.people.map((x) => `<option value="${x.id}"${x.id === n.person ? " selected" : ""}>${esc(x.name)}</option>`).join("")
      + `<option value="skip">Skip</option>`;
    box.innerHTML = `<p class="hint">${fmt(p.rows)} rows → ${p.lists} lists${p.skipped ? ` (${p.skipped} lines skipped: header or incomplete)` : ""}. Who is who?</p>
      <table class="vote-map">${p.names.map((n) => `<tr data-name="${esc(n.name.toLowerCase())}"><td><b>${esc(n.name)}</b>
        <div class="hint">${Object.entries(n.years).map(([y, c]) => `${y}: ${c}`).join(" · ")}</div></td>
        <td><select class="table-person">${opts(n)}</select></td></tr>`).join("")}</table>
      <div class="param-row"><button class="btn" id="voteTableImport" type="button">Import lists</button></div>`;
    box.hidden = false;
  } catch (e) { box.hidden = true; toast(e.message, 7000); }
});
$("#voteTablePreview").addEventListener("click", async (e) => {
  if (e.target.id !== "voteTableImport") return;
  const map = Object.fromEntries($$("#voteTablePreview tr[data-name]").map((r) => [r.dataset.name, r.querySelector(".table-person").value]));
  try {
    const r = await postVotes("table", { text: $("#voteTable").value, map });
    const { lists, kept, people } = r.added;
    toast(`Imported ${lists} list${lists === 1 ? "" : "s"}${people ? ` and ${people} new ${people === 1 ? "person" : "people"}` : ""}`
      + (kept ? `; ${kept} kept as they were (that person already had a list for that year)` : "") + ".", 8000);
    $("#voteTable").value = ""; $("#voteTablePreview").hidden = true;
    showVotes(r);
  } catch (err) { toast(err.message, 7000); }
});
$("#voteSourceRead").addEventListener("click", () => { importVotes({ source: $("#voteSource").value }); $("#voteSource").value = ""; });
$("#voteBookmarksFile").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const r = await postVotes("bookmarks", { html: await f.text() });
    const { links, people } = r.added;
    toast(`Imported ${links} vote list link${links === 1 ? "" : "s"} and ${people} new ${people === 1 ? "person" : "people"}. Read them with Open + your bookmark.`, 7000);
    showVotes(r);
  } catch (err) { toast(err.message, 7000); }
  e.target.value = "";
});
// Always show the stored state: when another tab saved a list, and when you come back to this tab / the app.
if ("BroadcastChannel" in window) new BroadcastChannel("ss-votes").addEventListener("message", () => refreshVotes());
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshVotes(); });
// Back from the bookmark: settings.html#votes=<list>
if (location.hash.startsWith("#votes=")) {
  let payload = null;
  try { payload = JSON.parse(decodeURIComponent(location.hash.slice(7))); } catch {}
  history.replaceState(null, "", location.pathname);
  if (payload) importVotes({ payload }); else toast("That vote list didn't come through. Try the bookmark again.", 6000);
} else refreshVotes();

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

// ---------------------------------------------------------------- 7 · start over
$("#wipeBtn").addEventListener("click", async () => {
  if (!confirm("Delete all scrobbles, weather and locations on this device? This can't be undone (you can re-import Scrobbles.csv).")) return;
  await Studio.clearAll();
  toast("Data on this device deleted.");
  showData();
});

// ---------------------------------------------------------------- start
(async () => {
  try { await Studio.spotifyCallback(); } catch (e) { toast(e.message, 8000); }
  showData();
  showSpotify();
})();
