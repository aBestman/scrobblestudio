// Top 2000 page: browse any edition of NPO Radio 2's Top 2000, 100 at a time, compared with another edition.
// Backdrop = the edition you look at; Analysis = the edition the arrows compare with. Songs you've scrobbled
// show your play count; tap a song for its history, hold it for its Deep Dive.
// Address: #top2000 · #top2000=<id> (open that song) · #top2000=q:<text> (search).
// Uses helpers from app.js ($, $$, esc, fmt, toast, onHold, openDive).

const tk = { year: null, cmp: null, page: 0, q: "", focus: null, open: null, data: null, years: null, busy: false };

async function loadTop2000() {
  // What the address asks for: a song to show, or a search.
  const arg = decodeURIComponent((location.hash.split("=")[1] || ""));
  if (arg.startsWith("q:")) { tk.q = arg.slice(2); tk.focus = null; tk.page = 0; }
  else if (arg !== "" && !Number.isNaN(Number(arg))) { tk.focus = Number(arg); tk.q = ""; tk.open = tk.focus; }
  if (arg !== "") history.replaceState(null, "", "#top2000");     // used once; refreshing won't jump back to it
  $("#t2kQuery").value = tk.q;
  try {
    if (tk.focus !== null) {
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

async function t2kFetch() {
  const p = { page: tk.page, q: tk.q };
  if (tk.year !== null) p.year = tk.year;
  if (tk.cmp !== null) p.cmp = tk.cmp;
  if (tk.focus !== null) p.focus = tk.focus;
  const d = await api("/api/t2k/list?" + new URLSearchParams(p));
  tk.data = d; tk.year = d.year; tk.cmp = d.cmp === null ? "none" : d.cmp; tk.page = d.page;
  if (!tk.years) fillYears(d.years);
  $("#t2kYear").value = String(d.year);
  $("#t2kCmp").value = String(tk.cmp);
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

// ---------------------------------------------------------------- the list
function moveTag(m) {
  if (!m) return "";
  const vs = `than in ${tk.cmp}`;
  if (m.type === "up") return `<span class="mv up" title="${m.n} place${m.n === 1 ? "" : "s"} higher ${vs} (#${m.was})">▲${m.n}</span>`;
  if (m.type === "down") return `<span class="mv down" title="${m.n} place${m.n === 1 ? "" : "s"} lower ${vs} (#${m.was})">▼${m.n}</span>`;
  if (m.type === "same") return `<span class="mv same" title="Same place as in ${tk.cmp}">=</span>`;
  if (m.type === "new") return `<span class="mv new" title="New: not in any edition up to ${tk.cmp}">NEW</span>`;
  if (m.type === "back") return `<span class="mv back" title="Not in ${tk.cmp}, but was in an earlier edition">BACK</span>`;
  return `<span class="mv out" title="Not in ${tk.cmp} any more">OUT</span>`;
}
function rowHtml(i) {
  const mine = i.plays ? ` · <span class="t2k-mine" title="Your scrobbles of this song">♪ ${fmt(i.plays)}</span>` : "";
  return `<li class="t2k-row${i.plays ? " mine" : ""}" data-id="${i.id}"${i.key ? ` data-key="${esc(i.key)}"` : ""}>
    <span class="t2k-pos">${i.pos}</span>
    <span class="t2k-text"><span class="t">${esc(i.title)}</span><span class="a">${esc(i.artist)}${i.released ? ` · ${i.released}` : ""}${mine}</span></span>
    <span class="t2k-mv">${moveTag(i.move)}</span></li>`;
}
function renderT2k() {
  const d = tk.data;
  const from = d.page * d.size + 1, to = Math.min(d.total, from + d.size - 1);
  $("#t2kPage").innerHTML = Array.from({ length: d.pages }, (_, p) => {
    const a = p * d.size + 1, b = Math.min(d.total, a + d.size - 1);
    return `<option value="${p}">${d.q || tk.q ? `Results ${a}–${b}` : `${a}–${b}`}</option>`;
  }).join("");
  $("#t2kPage").value = String(d.page);
  $("#t2kPrev").disabled = d.page <= 0;
  $("#t2kNext").disabled = d.page >= d.pages - 1;
  $("#t2kInfo").textContent = tk.q
    ? `${fmt(d.total)} found in ${d.year}`
    : `Top 2000 of ${d.year}${d.cmp !== null && d.cmp !== d.year ? `, compared with ${d.cmp}` : ""} · you've played ${fmt(d.matched)} of these 2000`;
  $("#t2kList").innerHTML = d.items.map(rowHtml).join("") || `<li class="none">Nothing in ${d.year} matches “${esc(tk.q)}”.</li>`;
  // Searching: songs that match but aren't in this edition.
  $("#t2kElsewhere").innerHTML = d.elsewhere.length
    ? `<h3 class="t2k-sub">Not in ${d.year}</h3><ol class="t2k-list t2k-else">` + d.elsewhere.map((f) => `<li class="t2k-row${f.plays ? " mine" : ""}" data-id="${f.id}" data-year="${f.last}">
        <span class="t2k-pos">–</span>
        <span class="t2k-text"><span class="t">${esc(f.title)}</span><span class="a">${esc(f.artist)} · best #${f.best} (${f.bestYear}) · last in ${f.last}${f.plays ? ` · <span class="t2k-mine">♪ ${fmt(f.plays)}</span>` : ""}</span></span>
        <span class="t2k-mv"><span class="mv same">${f.last}</span></span></li>`).join("") + "</ol>"
    : "";
}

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
      <span>In <b>${s.editions}</b> of ${s.years.length} editions${s.first ? ` (${s.first === s.last ? s.first : s.first + "–" + s.last})` : ""}</span>
      ${s.released ? `<span>Released ${s.released}</span>` : ""}
      <span>${s.plays ? `You played it <b>${fmt(s.plays)}</b>×` : "Not in your scrobbles"}</span>
      ${s.key ? `<button type="button" class="btn ghost t2k-dive" data-key="${esc(s.key)}">Deep Dive</button>` : ""}
    </div>`;
  li.classList.add("open");
  li.after(box);
}
// Position per edition as a line (#1 at the top, log scale so the top 100 gets room); gaps = not in that year.
// The backdrop edition is the filled red dot, the analysis edition the open one.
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

// ---------------------------------------------------------------- controls
function goPage(p) {
  if (!tk.data || p < 0 || p >= tk.data.pages || p === tk.page) return Promise.resolve(false);
  tk.page = p; tk.open = null;
  return t2kFetch().then(() => { window.scrollTo(0, 0); return true; });
}
$("#t2kPrev").addEventListener("click", () => slidePage(-1));
$("#t2kNext").addEventListener("click", () => slidePage(1));
$("#t2kPage").addEventListener("change", (e) => goPage(Number(e.target.value)));
$("#t2kYear").addEventListener("change", (e) => {
  const y = Number(e.target.value);
  // Keep the comparison one edition back, unless you picked one yourself.
  if (tk.cmp === prevYear(tk.years, tk.year)) tk.cmp = prevYear(tk.years, y);
  tk.year = y; tk.page = 0; tk.open = null;
  t2kFetch();
});
$("#t2kCmp").addEventListener("change", (e) => { tk.cmp = e.target.value === "none" ? "none" : Number(e.target.value); tk.open = null; t2kFetch(); });
let t2kTimer;
$("#t2kQuery").addEventListener("input", () => {
  clearTimeout(t2kTimer);
  t2kTimer = setTimeout(() => { tk.q = $("#t2kQuery").value.trim(); tk.page = 0; tk.open = null; t2kFetch(); }, 200);
});
document.addEventListener("keydown", (e) => {
  if (location.hash.split("=")[0] !== "#top2000" || e.target.closest?.("input, select, textarea")) return;
  if (e.key === "ArrowRight") slidePage(1);
  if (e.key === "ArrowLeft") slidePage(-1);
});

// Tap = history; hold = Deep Dive (songs you've played). Rows under "Not in …" jump to their last edition.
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
