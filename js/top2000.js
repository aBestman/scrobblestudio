// Top 2000 page: browse any edition of NPO Radio 2's Top 2000, 100 at a time, compared with another edition.
// Backdrop = the edition you look at; Analysis = the edition it's compared with (row colour + arrows).
// Cards on top: songs that changed, highest new entry, biggest climber, biggest artist; then a row of label
// filters. Labels (badges) always compare a song with the edition before (see T2K_LABEL below).
// Search suggests artists and songs; picking one filters the list (artist) or opens that song.
// Tap a song to fold out its numbers (first / highest / average / lowest / latest position, your scrobbles)
// and a chart of its position per edition; hold it for its Deep Dive in your scrobbles.
// Address: #top2000 · #top2000=<id> (show that song, folded out) · #top2000=q:<artist> (that artist's songs).
// Uses helpers from app.js ($, $$, esc, fmt, css, toast, onHold, openDive).

// The edition the page opens on (Analysis = the one before it). null = always the newest edition.
const T2K_DEFAULT_YEAR = 2025;
const tk = { year: T2K_DEFAULT_YEAR, cmp: null, page: 0, view: "all", artist: null, label: null, focus: null, open: null, data: null, years: null, busy: false, chart: null };

// Icon, name and explanation of each label. "prev" = the edition before.
const T2K_LABEL = {
  new: ["✨", "New", "In the Top 2000 for the very first time"],
  back: ["↩️", "Returned", "Back in the list after missing the edition before"],
  comeback: ["🔁", "Comeback", "Back in the list after 5 or more editions away"],
  out: ["❌", "Out", "Was in the edition before, not in this one"],
  record: ["🏆", "Record", "Its highest position ever"],
  top10: ["🔟", "First time top 10", "In the top 10 for the first time"],
  top100: ["💯", "First time top 100", "In the top 100 for the first time"],
  climber: ["🚀", "Big climber", "250 or more places higher than the edition before"],
  crash: ["💥", "Crash", "250 or more places lower than the edition before"],
  rising: ["📈", "Rising streak", "Higher three editions in a row"],
  falling: ["📉", "Falling streak", "Lower three editions in a row"],
  evergreen: ["🌲", "Evergreen", "In every edition so far"],
  fresh: ["🆕", "Fresh release", "Released this year or the year before"],
};
const labelTip = (k) => `${T2K_LABEL[k][1]}: ${T2K_LABEL[k][2]}`;
// New / returned / out already show in the change column when you compare with the edition before.
function badges(labels) {
  const d = tk.data, skip = d && d.cmp === d.prevYear ? ["new", "back", "comeback", "out"] : [];
  return (labels || []).filter((k) => !skip.includes(k))
    .map((k) => `<span class="t2k-badge" data-label="${k}" title="${esc(labelTip(k))}">${T2K_LABEL[k][0]}</span>`).join("");
}
// Phones have no hover: tapping a badge shows its name and meaning (and doesn't open the song).
document.addEventListener("click", (e) => {
  const b = e.target.closest(".t2k-badge[data-label]");
  if (!b) return;
  e.stopPropagation();
  toast(T2K_LABEL[b.dataset.label][0] + " " + labelTip(b.dataset.label), 3500);
}, true);

async function loadTop2000() {
  let arg = decodeURIComponent((location.hash.split("=")[1] || ""));
  if (arg.startsWith("q:")) { resetFilters(); tk.artist = arg.slice(2); }
  else if (arg !== "" && !Number.isNaN(Number(arg.replace(/^s:/, "")))) {     // (s:<id> = old song-page links)
    arg = arg.replace(/^s:/, ""); resetFilters(); tk.focus = tk.open = Number(arg);
  }
  if (arg !== "") history.replaceState(null, "", "#top2000");     // used once; refreshing won't jump back to it
  try {
    await jumpToFocus();
    await t2kFetch();
  } catch (e) {
    $("#t2kList").innerHTML = `<li class="none">${esc(e.message)}</li>`;
  }
}
window.loadTop2000 = loadTop2000;
// The edition before y ("none" for the first one): Analysis can only be an earlier edition than Backdrop.
const prevYear = (years, y) => (years.indexOf(y) > 0 ? years[years.indexOf(y) - 1] : "none");
function resetFilters() { tk.view = "all"; tk.artist = null; tk.label = null; tk.page = 0; tk.open = null; tk.focus = null; $("#t2kQuery").value = ""; }
// A song to show that isn't in the edition you're looking at: switch to the last edition it was in.
async function jumpToFocus() {
  if (tk.focus === null) return;
  const s = await api("/api/t2k/song?id=" + tk.focus);
  const yi = tk.year === null ? s.years.length - 1 : s.years.indexOf(tk.year);
  if (!s.positions[yi]) { tk.year = s.last; tk.cmp = prevYear(s.years, s.last); }
}

async function t2kFetch() {
  const p = { page: tk.page, view: tk.view };
  if (tk.artist) p.artist = tk.artist;
  if (tk.label) p.label = tk.label;
  if (tk.year !== null) p.year = tk.year;
  if (tk.cmp !== null) p.cmp = tk.cmp;
  if (tk.focus !== null) p.focus = tk.focus;
  const d = await api("/api/t2k/list?" + new URLSearchParams(p));
  tk.data = d; tk.year = d.year; tk.cmp = d.cmp === null ? "none" : d.cmp; tk.page = d.page; tk.view = d.view; tk.label = d.label;
  if (!tk.years) fillYears(d.years);
  $("#t2kYear").value = String(d.year);
  fillCmp(d.year);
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
}
// Analysis choices: only editions before the backdrop, newest first, then "None".
function fillCmp(year) {
  const opts = tk.years.filter((y) => y < year).reverse().map((y) => `<option value="${y}">${y}</option>`).join("");
  $("#t2kCmp").innerHTML = opts + '<option value="none">None</option>';
  $("#t2kCmp").value = String(tk.cmp);
}

// ---------------------------------------------------------------- cards + label filters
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
  // Label filters: every label with how many songs have it in this edition (vs the edition before).
  const c = d.labelCounts;
  const chips = c ? Object.keys(T2K_LABEL).filter((k) => c[k]).map((k) =>
    `<button type="button" class="t2k-chipf${tk.label === k ? " on" : ""}" data-filter="${k}" title="${esc(labelTip(k))} (vs ${d.prevYear})">${T2K_LABEL[k][0]} <span>${T2K_LABEL[k][1]}</span> <b>${fmt(c[k])}</b></button>`).join("") : "";
  $("#t2kCards").innerHTML = cards.join("") + (chips ? `<div class="t2k-filterrow">${chips}</div>` : "");
}
$("#t2kCards").addEventListener("click", (e) => {
  const v = e.target.closest("[data-view]"), f = e.target.closest("[data-focus]"), q = e.target.closest("[data-q]"), l = e.target.closest("[data-filter]");
  if (v) { const view = v.dataset.view; resetFilters(); tk.view = view; }
  else if (f) { resetFilters(); tk.focus = tk.open = Number(f.dataset.focus); }
  else if (q) { resetFilters(); tk.artist = q.dataset.q; }
  else if (l) { const k = l.dataset.filter, again = tk.label === k; resetFilters(); tk.label = again ? null : k; }
  else return;
  t2kFetch().then(() => { if (!f) $("#t2kListCard").scrollIntoView({ block: "start", behavior: "smooth" }); });
});

// ---------------------------------------------------------------- the list
function moveTag(m, labels) {
  if (!m || m.type === "same") return "";
  const d = tk.data;
  if (m.type === "back" && d.cmp === d.prevYear && (labels || []).includes("comeback")) {
    return `<span class="mv icon" title="${esc(labelTip("comeback"))}">🔁</span>`;
  }
  if (m.type === "up") return `<span class="mv up" title="${m.n} place${m.n === 1 ? "" : "s"} higher than in ${d.cmp} (#${m.was})">▲${m.n}</span>`;
  if (m.type === "down") return `<span class="mv down" title="${m.n} place${m.n === 1 ? "" : "s"} lower than in ${d.cmp} (#${m.was})">▼${m.n}</span>`;
  if (m.type === "new") return `<span class="mv icon" title="New: not in any edition up to ${d.cmp}">✨</span>`;
  if (m.type === "back") return `<span class="mv icon" title="Returned: not in ${d.cmp}, but in an earlier edition">↩️</span>`;
  const outView = d.view === "out" || d.label === "out";
  return `<span class="mv icon" title="Out: in ${outView ? (d.label === "out" ? d.prevYear : d.cmp) : d.year}, not in ${outView ? d.year : d.cmp}">❌</span>`;
}
function rowHtml(i) {
  const mine = i.plays ? `<span class="t2k-mine" title="Your listens of this song">&nbsp;· ♪ ${fmt(i.plays)}</span>` : "";
  const chg = i.move ? " chg-" + i.move.type : "";
  const b = badges(i.labels);
  return `<li class="t2k-row${chg}${i.plays ? " mine" : ""}" data-id="${i.id}"${i.key ? ` data-key="${esc(i.key)}"` : ""}>
    <span class="t2k-pos${i.out ? " was" : ""}"${i.out ? ` title="Position in ${i.outYear}"` : ""}>${i.pos}</span>
    <span class="t2k-text"><span class="t">${esc(i.title)}</span><span class="a"><span class="tt">${esc(i.artist)}${i.released ? ` · ${i.released}` : ""}</span>${mine}</span></span>
    <span class="t2k-badges">${b}</span>
    <span class="t2k-mv">${moveTag(i.move, i.labels)}</span></li>`;
}
function renderT2k() {
  const d = tk.data;
  // The bar above a filtered list (new / out / a label / an artist), with the way back to the full list.
  const bar = $("#t2kViewBar");
  const back = `<button type="button" class="btn grey t2k-step" data-view="all" aria-label="Back to all 2000">‹</button>`;
  let what = null;
  if (d.label) {
    const [icon, name, expl] = T2K_LABEL[d.label];
    what = `<b>${icon} ${name}</b> <span class="hint">· ${esc(expl)} (${d.year} vs ${d.prevYear}) · ${fmt(d.total)} songs${d.label === "out" ? `, positions from ${d.prevYear}` : ""}</span>`;
  } else if (d.artist) {
    what = `<b>Songs by ${esc(d.artist)} in ${d.year}</b> <span class="hint">· ${fmt(d.total)}, duets included</span>`;
  } else if (d.view !== "all") {
    const older = d.cmp < d.year;
    const t = d.view === "new"
      ? (older ? `New in ${d.year}: not in ${d.cmp}` : `In ${d.year}, not in ${d.cmp}`)
      : (older ? `Out: in ${d.cmp}, not in ${d.year}` : `In ${d.cmp}, not in ${d.year}`);
    what = `<b>${t}</b> <span class="hint">· ${fmt(d.total)} songs, highest first${d.view === "out" ? ` (positions from ${d.cmp})` : ""}</span>`;
  }
  bar.hidden = !what;
  if (what) bar.innerHTML = `${back}<span>${what}</span>`;
  const filtered = !!what;
  $("#t2kPage").innerHTML = Array.from({ length: d.pages }, (_, p) => {
    const a = p * d.size + 1, b = Math.min(d.total, a + d.size - 1);
    return `<option value="${p}">${filtered ? `Results ${a}–${b}` : `${a}–${b}`}</option>`;
  }).join("");
  $("#t2kPage").value = String(d.page);
  $("#t2kPrev").disabled = d.page <= 0;
  $("#t2kNext").disabled = d.page >= d.pages - 1;
  $("#t2kInfo").textContent = filtered ? ""
    : `Top 2000 of ${d.year}${d.cmp !== null && d.cmp !== d.year ? `, compared with ${d.cmp}` : ""} · you've played ${fmt(d.matched)} of these 2000`;
  $("#t2kList").innerHTML = d.items.map(rowHtml).join("") || `<li class="none">No songs here in ${d.year}.</li>`;
  // One artist: also their songs that aren't in this edition.
  $("#t2kElsewhere").innerHTML = d.elsewhere.length
    ? `<h3 class="t2k-sub">Not in ${d.year}</h3><ol class="t2k-list t2k-else">` + d.elsewhere.map((f) => `<li class="t2k-row${f.plays ? " mine" : ""}" data-id="${f.id}" data-year="${f.last}">
        <span class="t2k-pos">–</span>
        <span class="t2k-text"><span class="t">${esc(f.title)}</span><span class="a">${esc(f.artist)} · best #${f.best} (${f.bestYear}) · last in ${f.last}${f.plays ? ` · <span class="t2k-mine">♪ ${fmt(f.plays)}</span>` : ""}</span></span>
        <span class="t2k-mv"><span class="mv out">${f.last}</span></span></li>`).join("") + "</ol>"
    : "";
}
$("#t2kViewBar").addEventListener("click", (e) => {
  if (!e.target.closest("[data-view]")) return;
  resetFilters();
  t2kFetch();
});

// ---------------------------------------------------------------- one song's history (tap a row)
// Average line in the chart: on or off, remembered on this device.
let t2kAvgLine = false;
try { t2kAvgLine = localStorage.getItem("ss-t2k-avg") === "1"; } catch {}
async function openDetail(li) {
  const id = Number(li.dataset.id);
  const next = li.nextElementSibling;
  $$(".t2k-detail").forEach((el) => el.remove());
  if (tk.chart) { tk.chart.destroy(); tk.chart = null; }      // the chart of the song that was open
  $$(".t2k-row.open").forEach((el) => el.classList.remove("open"));
  if (next && next.classList.contains("t2k-detail-of-" + id)) { tk.open = null; return; }   // tapped again: close
  tk.open = id;
  const s = await api("/api/t2k/song?id=" + id);
  const box = document.createElement("li");
  box.className = "t2k-detail t2k-detail-of-" + id;
  // Top line: its labels in the edition you're looking at, written out, and the average-line switch.
  const yl = s.labels[s.years.indexOf(tk.year)] || [];
  const named = yl.map((k) => `<span class="t2k-lab" title="${esc(T2K_LABEL[k][2])}">${T2K_LABEL[k][0]} ${T2K_LABEL[k][1]}</span>`).join("");
  const byArtist = tk.artist === s.artist ? "" : `<a class="link-btn" href="#top2000=q:${encodeURIComponent(s.artist)}" title="Show only this artist's Top 2000 songs">All songs by ${esc(s.artist)}</a>`;
  box.innerHTML = `<div class="t2k-dlabels">${named ? `<span class="hint">${tk.year}:</span> ${named}` : ""} ${byArtist}
      <label class="t2k-toggle t2k-avgtoggle"><input type="checkbox" class="t2k-avg"${t2kAvgLine ? " checked" : ""}> Average line</label></div>
    <div class="stats t2k-dstats">${songTiles(s)}</div>
    <div class="t2k-friends" hidden></div>
    <div class="t2k-dchart"><canvas aria-label="Position in each Top 2000 edition"></canvas></div>
    <div class="t2k-legend hint"><span class="lg best">▲</span> highest <span class="lg low">◆</span> lowest
      <span class="lg on">●</span> ${tk.year} ${tk.cmp !== "none" ? `<span class="lg cmp">○</span> ${tk.cmp}` : ""}</div>`;
  li.classList.add("open");
  li.after(box);
  drawSongChart(s, box.querySelector("canvas"));
  showFriendVotes(id, box.querySelector(".t2k-friends"));
  box.querySelector(".t2k-avg").addEventListener("change", (e) => {
    t2kAvgLine = e.target.checked;
    try { localStorage.setItem("ss-t2k-avg", t2kAvgLine ? "1" : "0"); } catch {}
    if (tk.chart) { tk.chart.data.datasets[1].hidden = !t2kAvgLine; tk.chart.update(); }
  });
}
// Friends who voted for it (vote lists, Settings → Top 2000 vote lists): a circle per friend with their years; tap one = their votes
// on the Friends2000 page.
async function showFriendVotes(id, el) {
  let f;
  try { f = await api("/api/friends/song?t2k=" + id); } catch { return; }
  if (!f.voters.length) return;
  el.innerHTML = `<span class="hint">Friends' votes (${f.votes}):</span> ` + f.voters.map((p) =>
    `<button type="button" class="t2k-friend" data-person="${esc(p.name)}" title="${esc(p.name)}: ${p.years.join(", ")} · tap: their votes on Friends2000">
      <span class="fr-dot" style="--c:${p.color}">${esc(p.initials)}${p.years.length > 1 ? `<sup>${p.years.length}</sup>` : ""}</span> ${esc(p.name)}</button>`).join("");
  el.hidden = false;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest(".t2k-friend[data-person]");
  if (b) window.openFriendsFor?.(b.dataset.person);
});

// The song's numbers: first, highest (and how often), average, lowest, latest position, and your listens.
function songFacts(s) {
  const pos = s.positions.map((p, i) => [p, s.years[i]]).filter(([p]) => p);
  return {
    pos, avg: Math.round(pos.reduce((n, [p]) => n + p, 0) / pos.length),
    timesBest: pos.filter(([p]) => p === s.best).length,
    lowest: pos.reduce((a, b) => (b[0] > a[0] ? b : a)),
    latest: s.positions[s.years.length - 1],
  };
}
function songTiles(s) {
  const { pos, avg, timesBest, lowest, latest } = songFacts(s);
  const tile = (v, l, cls = "", attrs = "") => `<div class="stat${cls}"${attrs}><div class="v">${v}</div><div class="l">${l}</div></div>`;
  return [
    tile(`#${fmt(pos[0][0])}`, `first entry · ${pos[0][1]}`),
    tile(`#${fmt(s.best)}`, `highest · ${s.bestYear}${timesBest > 1 ? ` (${timesBest}×)` : ""}`),
    tile(`#${fmt(avg)}`, `average · ${s.editions} of ${s.years.length} editions`),
    tile(`#${fmt(lowest[0])}`, `lowest · ${lowest[1]}`),
    tile(latest ? `#${fmt(latest)}` : "–", latest ? `latest · ${s.latestYear}` : `not in ${s.latestYear} · last ${s.last}`),
    // Your listens: tap to open its Deep Dive (only for songs you've played)
    s.key ? tile(`${fmt(s.plays)} <span class="go">›</span>`, "your listens", " link t2k-dive", ` data-key="${esc(s.key)}" role="link" tabindex="0" title="Open its Deep Dive"`)
      : tile("0", "your listens"),
  ].join("");
}
// Position per edition, #1 at the top. The scale is a square root: the top still gets more room than the
// bottom, but much less stretched than a log scale. Gaps = not in that year. Hover (or tap) for the exact
// position. Marks: ▲ highest ever, ◆ lowest ever, ● backdrop edition, ○ analysis edition.
const T2K_POW = 0.5;
const t2kY = (p) => p ** T2K_POW, t2kPos = (y) => Math.round(y ** (1 / T2K_POW));
function drawSongChart(s, canvas) {
  if (tk.chart) tk.chart.destroy();
  const accent = css("--accent"), muted = css("--muted"), line = css("--line"), card = css("--card");
  const GREEN = "#1a9e48", GREY = "#55555c";
  const { avg, lowest } = songFacts(s);
  const kind = s.years.map((y, i) => {
    const p = s.positions[i];
    if (!p) return "";
    if (p === s.best) return "best";
    if (p === lowest[0] && y === lowest[1]) return "low";
    return y === tk.year ? "on" : y === tk.cmp ? "cmp" : "";
  });
  const big = (i) => s.years[i] === tk.year || s.years[i] === tk.cmp;
  tk.chart = new Chart(canvas, {
    type: "line",
    data: {
      labels: s.years,
      datasets: [{
        data: s.positions.map((p) => (p ? t2kY(p) : null)), spanGaps: false, borderColor: accent, borderWidth: 2, tension: 0.15,
        pointStyle: kind.map((k) => (k === "best" ? "triangle" : k === "low" ? "rectRot" : "circle")),
        pointRadius: kind.map((k, i) => (k === "best" || k === "low" ? (big(i) ? 8 : 6) : k ? 5 : 3)),
        pointHoverRadius: 7, pointHitRadius: 12,
        pointBackgroundColor: kind.map((k, i) => (k === "best" ? GREEN : k === "low" ? GREY : k === "cmp" ? card : accent)),
        pointBorderColor: kind.map((k, i) => (k === "best" ? GREEN : k === "low" ? GREY : accent)),
        pointBorderWidth: kind.map((k, i) => (k === "cmp" ? 2 : big(i) ? 2 : 1)),
      }, {
        // average position (switch above the cards)
        data: s.years.map(() => t2kY(avg)), borderColor: muted, borderWidth: 1.5, borderDash: [6, 4],
        pointRadius: 0, pointHitRadius: 0, hidden: !t2kAvgLine,
      }],
    },
    options: {
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },          // hover anywhere above a year
      plugins: {
        legend: { display: false },
        tooltip: {
          displayColors: false,
          filter: (c) => c.datasetIndex === 0,
          callbacks: {
            title: (items) => String(items[0].label),
            label: (c) => {
              const i = c.dataIndex, p = s.positions[i], prev = i > 0 ? s.positions[i - 1] : 0;
              if (!p) return "not in the list";
              const chg = !prev ? (i > 0 ? " (new / back)" : "") : prev > p ? ` (▲${prev - p})` : prev < p ? ` (▼${p - prev})` : "";
              return `#${p}${chg}`;
            },
            // highest / lowest ever, and that edition's labels, e.g. "🏆 Record"
            afterLabel: (c) => [
              ...(kind[c.dataIndex] === "best" ? ["▲ highest ever"] : kind[c.dataIndex] === "low" ? ["◆ lowest ever"] : []),
              ...(s.labels[c.dataIndex] || []).filter((k) => k !== "out").map((k) => `${T2K_LABEL[k][0]} ${T2K_LABEL[k][1]}`),
            ],
          },
        },
      },
      scales: {
        y: {
          reverse: true, min: t2kY(1), max: t2kY(2000), grid: { color: line },
          ticks: { color: muted, autoSkip: false, callback: (v) => "#" + t2kPos(v) },
          afterBuildTicks: (ax) => { ax.ticks = [1, 50, 100, 250, 500, 1000, 1500, 2000].map((p) => ({ value: t2kY(p) })); },
        },
        x: { grid: { display: false }, ticks: { color: muted, maxRotation: 0, autoSkipPadding: 8 } },
      },
    },
  });
}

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
  // (and never an edition that isn't before the new backdrop)
  if (tk.cmp === prevYear(tk.years, tk.year) || (tk.cmp !== "none" && tk.cmp >= y)) tk.cmp = prevYear(tk.years, y);
  tk.year = y; tk.page = 0; tk.focus = tk.open;           // an open song stays open (if it's in that edition)
  fillCmp(y);
  t2kFetch();
});
$("#t2kCmp").addEventListener("change", (e) => {
  tk.cmp = e.target.value === "none" ? "none" : Number(e.target.value); tk.focus = tk.open;
  t2kFetch();
});
// Search: typing only shows suggestions (artists, then songs, from all editions). Picking an artist shows
// exactly their songs; picking a song opens it in the list. Emptying the box goes back to the full list.
let t2kTimer;
const sugg = $("#t2kSuggest");
$("#t2kQuery").addEventListener("input", () => {
  clearTimeout(t2kTimer);
  t2kTimer = setTimeout(async () => {
    const q = $("#t2kQuery").value.trim();
    if (!q) {
      sugg.hidden = true;
      if (tk.artist) { resetFilters(); t2kFetch(); }
      return;
    }
    const { artists, songs } = await api("/api/t2k/suggest?" + new URLSearchParams({ q }));
    sugg.innerHTML = (artists.length ? `<li class="head">Artists</li>` + artists.map((a) =>
        `<li data-artist="${esc(a.name)}"><b>${esc(a.name)}</b> <span class="hint">${fmt(a.songs)} Top 2000 song${a.songs === 1 ? "" : "s"}</span></li>`).join("") : "")
      + (songs.length ? `<li class="head">Songs</li>` + songs.map((s) =>
        `<li data-song="${s.id}"><b>${esc(s.title)}</b> <span class="hint">${esc(s.artist)} · best #${s.best}</span></li>`).join("") : "")
      || '<li class="none">Nothing found</li>';
    sugg.hidden = false;
  }, 150);
});
function pickSuggestion(li) {
  sugg.hidden = true;
  if (li.dataset.artist) {
    resetFilters(); tk.artist = li.dataset.artist; $("#t2kQuery").value = li.dataset.artist;
    t2kFetch().then(() => $("#t2kListCard").scrollIntoView({ block: "start", behavior: "smooth" }));
  } else if (li.dataset.song) {
    const title = li.querySelector("b").textContent;
    resetFilters(); tk.focus = tk.open = Number(li.dataset.song); $("#t2kQuery").value = title;
    jumpToFocus().then(t2kFetch).catch((e) => toast(e.message, 6000));
  }
}
sugg.addEventListener("mousedown", (e) => {                 // mousedown: before the box loses focus
  const li = e.target.closest("li[data-artist], li[data-song]");
  if (!li) return;
  e.preventDefault();
  pickSuggestion(li);
});
$("#t2kQuery").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { const first = sugg.querySelector("li[data-artist], li[data-song]"); if (first && !sugg.hidden) pickSuggestion(first); }
  if (e.key === "Escape") sugg.hidden = true;
});
$("#t2kQuery").addEventListener("blur", () => setTimeout(() => (sugg.hidden = true), 150));
document.addEventListener("keydown", (e) => {
  if (location.hash !== "#top2000" || e.target.closest?.("input, select, textarea")) return;
  if (e.key === "ArrowRight") slidePage(1);
  if (e.key === "ArrowLeft") slidePage(-1);
});

// Tap = fold out its numbers and chart; hold = Deep Dive (songs you've played). Rows under "Not in …" jump to their last edition.
["#t2kList", "#t2kElsewhere"].forEach((sel) => {
  $(sel).addEventListener("click", (e) => {
    const dive = e.target.closest(".t2k-dive");
    if (dive) { openDive("song", dive.dataset.key); return; }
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
  // (not on a chart: sliding a finger over it shows the positions)
  t2kSw = e.touches.length === 1 && !e.target.closest(".t2k-dchart") ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now(), axis: null, dx: 0 } : null;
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
