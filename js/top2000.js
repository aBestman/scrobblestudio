// Top 2000 page: browse any edition of NPO Radio 2's Top 2000, 100 at a time, compared with another edition.
// Backdrop = the edition you look at; Analysis = the edition it's compared with (row colour + arrows).
// Cards on top: songs that changed, highest new entry, biggest climber, biggest artist.
// Tap a song for its history (and its song deep dive), hold it for its Deep Dive in your scrobbles.
// Address: #top2000 · #top2000=<id> (show that song in the list) · #top2000=q:<text> (search)
//          · #top2000=s:<id> (that song's own page: first / highest / average position and a chart).
// Uses helpers from app.js ($, $$, esc, fmt, css, toast, onHold, openDive).

const tk = { year: null, cmp: null, page: 0, q: "", view: "all", artist: null, focus: null, open: null, song: null, data: null, years: null, busy: false, chart: null };

async function loadTop2000() {
  const arg = decodeURIComponent((location.hash.split("=")[1] || ""));
  if (arg.startsWith("s:")) return showSong(Number(arg.slice(2)));
  if (tk.song !== null) { tk.focus = tk.song; tk.song = null; }   // back from a song: show it in the list
  showList();
  if (arg.startsWith("q:")) { tk.q = arg.slice(2); tk.focus = null; tk.page = 0; tk.view = "all"; tk.artist = null; }
  else if (arg !== "" && !Number.isNaN(Number(arg))) { tk.focus = Number(arg); tk.q = ""; tk.open = tk.focus; tk.view = "all"; tk.artist = null; }
  if (arg !== "") history.replaceState(null, "", "#top2000");     // used once; refreshing won't jump back to it
  $("#t2kQuery").value = tk.q;
  try {
    if (tk.focus !== null && tk.view === "all") {
      // Not in the edition you're looking at? Show the last edition it was in.
      const s = await api("/api/t2k/song?id=" + tk.focus);
      const yi = tk.year === null ? s.years.length - 1 : s.years.indexOf(tk.year);
      if (!s.positions[yi]) { tk.year = s.last; tk.cmp = prevYear(s.years, s.last); }
    }
    await t2kFetch();
  } catch (e) {
    $("#t2kList").innerHTML = `<li class="none">${esc(e.message)}</li>`;
  }
}
window.loadTop2000 = loadTop2000;
const prevYear = (years, y) => years[Math.max(0, years.indexOf(y) - 1)];
function showList() { $("#t2kSong").hidden = true; $("#t2kCards").hidden = false; $("#t2kListCard").hidden = false; }

async function t2kFetch() {
  const p = { page: tk.page, q: tk.q, view: tk.view };
  if (tk.artist) p.artist = tk.artist;
  if (tk.year !== null) p.year = tk.year;
  if (tk.cmp !== null) p.cmp = tk.cmp;
  if (tk.focus !== null) p.focus = tk.focus;
  const d = await api("/api/t2k/list?" + new URLSearchParams(p));
  tk.data = d; tk.year = d.year; tk.cmp = d.cmp === null ? "none" : d.cmp; tk.page = d.page; tk.view = d.view;
  if (!tk.years) fillYears(d.years);
  $("#t2kYear").value = String(d.year);
  $("#t2kCmp").value = String(tk.cmp);
  renderCards();
  renderT2k();
  if (tk.focus !== null) {
    const li = $(`#t2kList li[data-id="${tk.focus}"]`);
    if (li) { li.classList.add("flash"); li.scrollIntoView({ block: "center" }); if (tk.open === tk.focus) openDetail(li); }
    tk.focus = null;
  }
}

function fillYears(years) {
  tk.years = years;
  const opts = years.slice().reverse().map((y) => `<option value="${y}">${y}</option>`).join("");
  $("#t2kYear").innerHTML = opts;
  $("#t2kCmp").innerHTML = opts + '<option value="none">None</option>';
}

// ---------------------------------------------------------------- cards
function renderCards() {
  const d = tk.data, st = d.stats, older = d.cmp !== null && d.cmp < d.year;
  const card = (attrs, v, l) => `<div class="stat t2k-stat"${attrs}><div class="v">${v}</div><div class="l">${l}</div></div>`;
  const cards = [];
  if (st.changed) {
    const inLabel = older ? "new" : `only in ${d.year}`, outLabel = older ? "out" : `only in ${d.cmp}`;
    cards.push(card("", fmt(st.changed.in),
      `songs changed vs ${d.cmp}<span class="t2k-links"><button type="button" data-view="new" class="mv up">▲ ${fmt(st.changed.in)} ${inLabel}</button>`
      + `<button type="button" data-view="out" class="mv down">▼ ${fmt(st.changed.out)} ${outLabel}</button></span>`));
  }
  if (st.entry) cards.push(card(` data-focus="${st.entry.id}" title="Show it in the list"`, `#${st.entry.pos}`,
    `highest ${st.entry.type === "back" ? "re-entry" : "new entry"} · <b>${esc(st.entry.title)}</b> · ${esc(st.entry.artist)}`));
  if (st.climber) cards.push(card(` data-focus="${st.climber.id}" title="Show it in the list"`, `▲${fmt(st.climber.n)}`,
    `biggest climber · <b>${esc(st.climber.title)}</b> · ${esc(st.climber.artist)} (#${st.climber.was} → #${st.climber.pos})`));
  if (st.artist) cards.push(card(` data-q="${esc(st.artist.name)}" title="Show their songs"`, fmt(st.artist.songs),
    `songs by the biggest artist · <b>${esc(st.artist.name)}</b>${st.artist.was !== null ? ` (${st.artist.was} in ${d.cmp})` : ""}`));
  $("#t2kCards").innerHTML = cards.join("");
}
$("#t2kCards").addEventListener("click", (e) => {
  const v = e.target.closest("[data-view]"), f = e.target.closest("[data-focus]"), q = e.target.closest("[data-q]");
  if (v) { tk.view = v.dataset.view; tk.artist = null; tk.page = 0; tk.open = null; }
  else if (f) { tk.view = "all"; tk.artist = null; tk.q = ""; $("#t2kQuery").value = ""; tk.focus = tk.open = Number(f.dataset.focus); }
  else if (q) { tk.view = "all"; tk.artist = q.dataset.q; tk.q = ""; $("#t2kQuery").value = ""; tk.page = 0; tk.open = null; }
  else return;
  t2kFetch().then(() => { if (v || q) $("#t2kListCard").scrollIntoView({ block: "start", behavior: "smooth" }); });
});

// ---------------------------------------------------------------- the list
function moveTag(m) {
  if (!m || m.type === "same") return "";
  const d = tk.data;
  if (m.type === "up") return `<span class="mv up" title="${m.n} place${m.n === 1 ? "" : "s"} higher than in ${d.cmp} (#${m.was})">▲${m.n}</span>`;
  if (m.type === "down") return `<span class="mv down" title="${m.n} place${m.n === 1 ? "" : "s"} lower than in ${d.cmp} (#${m.was})">▼${m.n}</span>`;
  if (m.type === "new") return `<span class="mv new" title="New: not in any edition up to ${d.cmp}">NEW</span>`;
  if (m.type === "back") return `<span class="mv back" title="Not in ${d.cmp}, but was in an earlier edition">BACK</span>`;
  return `<span class="mv out" title="In ${d.view === "out" ? d.cmp : d.year}, not in ${d.view === "out" ? d.year : d.cmp}">OUT</span>`;
}
function rowHtml(i) {
  const mine = i.plays ? ` · <span class="t2k-mine" title="Your scrobbles of this song">♪ ${fmt(i.plays)}</span>` : "";
  const chg = i.move ? " chg-" + i.move.type : "";
  return `<li class="t2k-row${chg}${i.plays ? " mine" : ""}" data-id="${i.id}"${i.key ? ` data-key="${esc(i.key)}"` : ""}>
    <span class="t2k-pos${i.out ? " was" : ""}"${i.out ? ` title="Position in ${tk.data.cmp}"` : ""}>${i.pos}</span>
    <span class="t2k-text"><span class="t">${esc(i.title)}</span><span class="a">${esc(i.artist)}${i.released ? ` · ${i.released}` : ""}${mine}</span></span>
    <span class="t2k-mv">${moveTag(i.move)}</span></li>`;
}
function renderT2k() {
  const d = tk.data;
  // The bar above a "new" or "out" list, with the way back to the full list.
  const bar = $("#t2kViewBar");
  bar.hidden = d.view === "all" && !d.artist;
  if (d.artist && d.view === "all") {
    bar.innerHTML = `<button type="button" class="btn grey t2k-step" data-view="all" aria-label="Back to all 2000">‹</button>
      <span><b>Songs by ${esc(d.artist)} in ${d.year}</b> <span class="hint">· ${fmt(d.total)}, duets included</span></span>`;
  } else if (d.view !== "all") {
    const older = d.cmp < d.year;
    const what = d.view === "new"
      ? (older ? `New in ${d.year}: not in ${d.cmp}` : `In ${d.year}, not in ${d.cmp}`)
      : (older ? `Out: in ${d.cmp}, not in ${d.year}` : `In ${d.cmp}, not in ${d.year}`);
    bar.innerHTML = `<button type="button" class="btn grey t2k-step" data-view="all" aria-label="Back to all 2000">‹</button>
      <span><b>${what}</b> <span class="hint">· ${fmt(d.total)} songs, highest first${d.view === "out" ? ` (positions from ${d.cmp})` : ""}</span></span>`;
  }
  $("#t2kPage").innerHTML = Array.from({ length: d.pages }, (_, p) => {
    const a = p * d.size + 1, b = Math.min(d.total, a + d.size - 1);
    return `<option value="${p}">${tk.q || d.view !== "all" ? `Results ${a}–${b}` : `${a}–${b}`}</option>`;
  }).join("");
  $("#t2kPage").value = String(d.page);
  $("#t2kPrev").disabled = d.page <= 0;
  $("#t2kNext").disabled = d.page >= d.pages - 1;
  $("#t2kInfo").textContent = tk.q
    ? `${fmt(d.total)} found`
    : d.view !== "all" ? "" : `Top 2000 of ${d.year}${d.cmp !== null && d.cmp !== d.year ? `, compared with ${d.cmp}` : ""} · you've played ${fmt(d.matched)} of these 2000`;
  $("#t2kList").innerHTML = d.items.map(rowHtml).join("") || `<li class="none">Nothing here matches “${esc(tk.q)}”.</li>`;
  // Searching: songs that match but aren't in this edition.
  $("#t2kElsewhere").innerHTML = d.elsewhere.length
    ? `<h3 class="t2k-sub">Not in ${d.year}</h3><ol class="t2k-list t2k-else">` + d.elsewhere.map((f) => `<li class="t2k-row${f.plays ? " mine" : ""}" data-id="${f.id}" data-year="${f.last}">
        <span class="t2k-pos">–</span>
        <span class="t2k-text"><span class="t">${esc(f.title)}</span><span class="a">${esc(f.artist)} · best #${f.best} (${f.bestYear}) · last in ${f.last}${f.plays ? ` · <span class="t2k-mine">♪ ${fmt(f.plays)}</span>` : ""}</span></span>
        <span class="t2k-mv"><span class="mv out">${f.last}</span></span></li>`).join("") + "</ol>"
    : "";
}
$("#t2kViewBar").addEventListener("click", (e) => {
  if (!e.target.closest("[data-view]")) return;
  tk.view = "all"; tk.artist = null; tk.page = 0; tk.open = null;
  t2kFetch();
});

// ---------------------------------------------------------------- one song's history (tap a row)
async function openDetail(li) {
  const id = Number(li.dataset.id);
  const next = li.nextElementSibling;
  $$(".t2k-detail").forEach((el) => el.remove());
  $$(".t2k-row.open").forEach((el) => el.classList.remove("open"));
  if (next && next.classList.contains("t2k-detail-of-" + id)) { tk.open = null; return; }   // tapped again: close
  tk.open = id;
  const s = await api("/api/t2k/song?id=" + id);
  const box = document.createElement("li");
  box.className = "t2k-detail t2k-detail-of-" + id;
  box.innerHTML = `${historySvg(s)}
    <div class="t2k-facts">
      <span>Best <b>#${s.best}</b> (${s.bestYear})</span>
      <span>In <b>${s.editions}</b> of ${s.years.length} editions</span>
      <span>${s.plays ? `You played it <b>${fmt(s.plays)}</b>×` : "Not in your scrobbles"}</span>
    </div>
    <div class="t2k-facts">
      <a class="btn t2k-open" href="#top2000=s:${s.id}">Song deep dive</a>
      ${s.key ? `<button type="button" class="btn ghost t2k-dive" data-key="${esc(s.key)}">Your scrobbles</button>` : ""}
    </div>`;
  li.classList.add("open");
  li.after(box);
}
// Position per edition as a small line (#1 at the top, log scale so the top 100 gets room); gaps = not in that
// year. The backdrop edition is the filled dot, the analysis edition the open one.
function historySvg(s) {
  const W = 320, H = 92, L = 30, R = 16, T = 8, B = 18, n = s.years.length;
  const x = (i) => L + (i * (W - L - R)) / Math.max(1, n - 1);
  const y = (p) => T + (Math.log(p) / Math.log(2000)) * (H - T - B);
  let path = "", pen = false;
  s.positions.forEach((p, i) => { if (!p) { pen = false; return; } path += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(p).toFixed(1)}`; pen = true; });
  const dots = s.positions.map((p, i) => {
    if (!p) return "";
    const yr = s.years[i], main = yr === tk.year, cmp = yr === tk.cmp && !main;
    return `<circle cx="${x(i).toFixed(1)}" cy="${y(p).toFixed(1)}" r="${main || cmp ? 4 : 2}" class="${main ? "on" : cmp ? "cmp" : ""}"><title>${yr}: #${p}</title></circle>`;
  }).join("");
  const grid = [1, 10, 100, 1000].map((p) => `<line x1="${L}" x2="${W - R}" y1="${y(p)}" y2="${y(p)}"/><text x="${L - 4}" y="${y(p) + 3}" text-anchor="end">#${p}</text>`).join("");
  const labels = [0, Math.round((n - 1) / 2), n - 1].map((i) => `<text x="${x(i)}" y="${H - 4}" text-anchor="middle">${s.years[i]}</text>`).join("");
  return `<svg class="t2k-hist" viewBox="0 0 ${W} ${H}" role="img" aria-label="Position in each edition"><g class="grid">${grid}</g><path d="${path}"/>${dots}<g class="axis">${labels}</g></svg>`;
}

// ---------------------------------------------------------------- song deep dive (#top2000=s:<id>)
async function showSong(id) {
  tk.song = id;
  $("#t2kCards").hidden = true; $("#t2kListCard").hidden = true; $("#t2kSong").hidden = false;
  let s;
  try { s = await api("/api/t2k/song?id=" + id); }
  catch (e) { $("#t2kSongTitle").textContent = ""; $("#t2kSongSub").textContent = e.message; return; }
  if (!tk.years) fillYears(s.years);
  if (tk.year === null) { tk.year = s.latestYear; tk.cmp = prevYear(s.years, s.latestYear); $("#t2kYear").value = String(tk.year); $("#t2kCmp").value = String(tk.cmp); }
  $("#t2kSongTitle").textContent = s.title;
  $("#t2kSongSub").textContent = `${s.artist}${s.released ? " · " + s.released : ""}`;
  const pos = s.positions.map((p, i) => [p, s.years[i]]).filter(([p]) => p);
  const avg = Math.round(pos.reduce((n, [p]) => n + p, 0) / pos.length);
  const timesBest = pos.filter(([p]) => p === s.best).length;
  const lowest = pos.reduce((a, b) => (b[0] > a[0] ? b : a));
  const latest = s.positions[s.years.length - 1];
  const tile = (v, l, attrs = "") => `<div class="stat"${attrs}><div class="v">${v}</div><div class="l">${l}</div></div>`;
  $("#t2kSongStats").innerHTML = [
    tile(`#${fmt(pos[0][0])}`, `first entry · ${pos[0][1]}`),
    tile(`#${fmt(s.best)}`, `highest · ${s.bestYear}${timesBest > 1 ? ` (${timesBest}× in total)` : ""}`),
    tile(`#${fmt(avg)}`, `average · over ${s.editions} of ${s.years.length} editions`),
    tile(`#${fmt(lowest[0])}`, `lowest · ${lowest[1]}`),
    tile(latest ? `#${fmt(latest)}` : "–", latest ? `latest · ${s.latestYear}` : `not in ${s.latestYear} · last in ${s.last}`),
    tile(s.plays ? fmt(s.plays) : "0", s.key ? "your scrobbles · open its Deep Dive ›" : "your scrobbles", s.key ? ` class="stat link" data-key="${esc(s.key)}"` : ""),
  ].join("");
  drawSongChart(s);
}
function drawSongChart(s) {
  if (tk.chart) tk.chart.destroy();
  const accent = css("--accent"), muted = css("--muted"), line = css("--line"), card = css("--card");
  const mark = (yr) => (yr === tk.year ? "on" : yr === tk.cmp ? "cmp" : "");
  tk.chart = new Chart($("#t2kSongChart"), {
    type: "line",
    data: {
      labels: s.years,
      datasets: [{
        data: s.positions.map((p) => p || null), spanGaps: false, borderColor: accent, borderWidth: 2, tension: 0.15,
        pointRadius: s.years.map((y) => (mark(y) ? 5 : 3)),
        pointBackgroundColor: s.years.map((y) => (mark(y) === "cmp" ? card : accent)),
        pointBorderColor: accent, pointBorderWidth: s.years.map((y) => (mark(y) === "cmp" ? 2 : 1)),
      }],
    },
    options: {
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (c) => (c.raw ? ` #${c.raw}` : " not in the list") } },
      },
      scales: {
        y: {
          type: "logarithmic", reverse: true, min: 1, max: 2000, grid: { color: line },
          ticks: { color: muted, autoSkip: false, callback: (v) => ([1, 10, 100, 1000, 2000].includes(v) ? "#" + v : "") },
          afterBuildTicks: (ax) => { ax.ticks = [1, 10, 100, 1000, 2000].map((value) => ({ value })); },
        },
        x: { grid: { display: false }, ticks: { color: muted, maxTicksLimit: 14 } },
      },
    },
  });
}
$("#t2kBack").addEventListener("click", () => {
  if (history.length > 1 && tk.cameIn) history.back(); else location.hash = "#top2000";
});
$("#t2kSongStats").addEventListener("click", (e) => { const t = e.target.closest("[data-key]"); if (t) openDive("song", t.dataset.key); });
// Did we open the song page from the list (so "back" can go back in history)?
document.addEventListener("click", (e) => { if (e.target.closest(".t2k-open")) tk.cameIn = true; }, true);
window.addEventListener("hashchange", () => { if (!location.hash.startsWith("#top2000=s:")) tk.cameIn = false; });

// ---------------------------------------------------------------- controls
function goPage(p) {
  if (!tk.data || p < 0 || p >= tk.data.pages || p === tk.page) return Promise.resolve(false);
  tk.page = p; tk.open = null;
  return t2kFetch().then(() => { $("#t2kListCard").scrollIntoView({ block: "start" }); return true; });
}
$("#t2kPrev").addEventListener("click", () => slidePage(-1));
$("#t2kNext").addEventListener("click", () => slidePage(1));
$("#t2kPage").addEventListener("change", (e) => goPage(Number(e.target.value)));
$("#t2kYear").addEventListener("change", (e) => {
  const y = Number(e.target.value);
  // Keep the comparison one edition back, unless you picked one yourself.
  if (tk.cmp === prevYear(tk.years, tk.year)) tk.cmp = prevYear(tk.years, y);
  tk.year = y; tk.page = 0; tk.open = null;
  $("#t2kCmp").value = String(tk.cmp);
  if (tk.song !== null) showSong(tk.song); else t2kFetch();
});
$("#t2kCmp").addEventListener("change", (e) => {
  tk.cmp = e.target.value === "none" ? "none" : Number(e.target.value); tk.open = null; tk.page = 0;
  if (tk.song !== null) showSong(tk.song); else t2kFetch();
});
let t2kTimer;
$("#t2kQuery").addEventListener("input", () => {
  clearTimeout(t2kTimer);
  t2kTimer = setTimeout(() => {
    tk.q = $("#t2kQuery").value.trim(); tk.artist = null; tk.page = 0; tk.open = null;
    if (tk.song !== null) { tk.song = null; location.hash = "#top2000"; } else t2kFetch();
  }, 200);
});
document.addEventListener("keydown", (e) => {
  if (location.hash !== "#top2000" || e.target.closest?.("input, select, textarea")) return;
  if (e.key === "ArrowRight") slidePage(1);
  if (e.key === "ArrowLeft") slidePage(-1);
});

// Tap = history; hold = Deep Dive (songs you've played). Rows under "Not in …" jump to their last edition.
["#t2kList", "#t2kElsewhere"].forEach((sel) => {
  $(sel).addEventListener("click", (e) => {
    const dive = e.target.closest(".t2k-dive");
    if (dive) { openDive("song", dive.dataset.key); return; }
    if (e.target.closest(".t2k-open")) return;                    // the link does it
    const li = e.target.closest("li.t2k-row");
    if (!li) return;
    if (li.dataset.year) { tk.year = Number(li.dataset.year); tk.cmp = prevYear(tk.years, tk.year); tk.focus = tk.open = Number(li.dataset.id); tk.page = 0; t2kFetch(); return; }
    openDetail(li).catch((err) => toast(err.message, 6000));
  });
  onHold($(sel), "li.t2k-row[data-key]", (li) => openDive("song", li.dataset.key));
});

// ---------------------------------------------------------------- swipe: left = next 100, right = previous 100
let t2kSw = null;
function t2kMove(x, ms) {
  const el = $("#t2kSwipe");
  el.style.transition = ms ? `transform ${ms}ms ease-out, opacity ${ms}ms ease-out` : "none";
  el.style.transform = x ? `translateX(${x}px)` : "";
  el.style.opacity = x ? String(Math.max(0.35, 1 - Math.abs(x) / el.offsetWidth)) : "";
}
async function slidePage(step) {
  if (!tk.data || tk.busy) return;
  const p = tk.page + step;
  if (p < 0 || p >= tk.data.pages) { t2kMove(0, 180); return; }
  tk.busy = true;
  const w = $("#t2kSwipe").offsetWidth;
  t2kMove(-step * w, 180);
  await new Promise((r) => setTimeout(r, 180));
  await goPage(p).catch((e) => toast(e.message, 6000));
  t2kMove(step * w, 0);
  void $("#t2kSwipe").offsetWidth;                         // apply that jump before sliding back in
  t2kMove(0, 200);
  tk.busy = false;
}
const swipeEl = $("#t2kSwipe");
swipeEl.addEventListener("touchstart", (e) => {
  t2kSw = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now(), axis: null, dx: 0 } : null;
}, { passive: true });
swipeEl.addEventListener("touchmove", (e) => {
  if (!t2kSw || tk.busy) return;
  const dx = e.touches[0].clientX - t2kSw.x, dy = e.touches[0].clientY - t2kSw.y;
  if (!t2kSw.axis) {
    if (Math.hypot(dx, dy) < 8) return;
    t2kSw.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";          // decide once: sideways swipe or scrolling
  }
  if (t2kSw.axis !== "x") return;
  const edge = (dx > 0 && tk.page <= 0) || (dx < 0 && tk.page >= tk.data.pages - 1);
  t2kSw.dx = edge ? dx / 3 : dx;                                     // resistance when there's no page that way
  t2kMove(t2kSw.dx, 0);
}, { passive: true });
swipeEl.addEventListener("touchend", () => {
  if (!t2kSw) return;
  const s = t2kSw; t2kSw = null;
  if (s.axis !== "x") return;
  const w = swipeEl.offsetWidth, fast = Math.abs(s.dx) > 40 && Math.abs(s.dx) / (performance.now() - s.t) > 0.5;
  if (Math.abs(s.dx) > w / 4 || fast) slidePage(s.dx < 0 ? 1 : -1); else t2kMove(0, 180);
});
swipeEl.addEventListener("touchcancel", () => { if (t2kSw) { t2kSw = null; t2kMove(0, 180); } }, { passive: true });
