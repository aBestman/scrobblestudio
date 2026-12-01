// Deep Dive: one artist, song or album: its numbers, its position among all of them over time, its year rings
// and what you play around it. Swipe (or use the tabs) to go artist ‹ song › album.
// Uses helpers from app.js ($, $$, esc, fmt, css, toast, openDive, diveHash, setPlayIcon, ICONS).

const sd = { kind: "song", key: null, trio: null, info: null, rank: null, ladder: null, range: "all", t: 1, playing: false, last: 0, raf: 0, dragging: false };
const DIVE_ORDER = ["artist", "song", "album"];
const NOUN = { artist: "artist", song: "song", album: "album" }, NOUNS = { artist: "artists", song: "songs", album: "albums" };
const MON3S = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const niceDate = (ymd) => { const [y, m, d] = ymd.split("-"); return `${Number(d)} ${MON3S[m - 1]} ${y}`; };
// Animation length (10–60 s, set with the slider next to play/pause; remembered on this device).
let animSec = 15;
try { const v = Number(localStorage.getItem("ss-anim-sec")); if (v >= 10 && v <= 60) animSec = v; } catch {}
// Speed in ms per day. The whole animation takes animSec. All time: the days before the first play run 5×
// faster (but take at most a fifth of the time, so a recently found song still gets most of it).
function timing() {
  const d = sd.rank, days = Math.max(1, (d ? d.labels.length : 2) - 1), D = animSec * 1000;
  if (!d || sd.range !== "all" || d.firstIdx <= 0) return { pre: D / days, post: D / days };
  const P = d.firstIdx, Q = Math.max(1, days - P);
  const runUp = Math.min((D * (P / 5)) / (P / 5 + Q), D / 5);
  return { pre: runUp / P, post: (D - runUp) / Q };
}
const msPerDay = () => timing().post;

// ---------------------------------------------------------------- search
let searchTimer;
$("#songQuery").addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => {
    const q = $("#songQuery").value.trim();
    const list = $("#songResults");
    if (!q) { list.hidden = true; return; }
    // Searches what the tab you're on shows: artists, songs or albums.
    const kind = sd.kind;
    const { items } = await api("/api/songsearch?" + new URLSearchParams({ q, kind, limit: 12 }));
    list.dataset.kind = kind;
    list.innerHTML = items.length
      ? items.map((s) => `<li data-key="${esc(s.key)}"><b>${esc(kind === "artist" ? s.artist : kind === "song" ? s.track : s.name)}</b> <span class="hint">${kind === "artist" ? "" : esc(s.artist) + " · "}${fmt(s.plays)} plays</span></li>`).join("")
      : `<li class="none">No ${NOUNS[kind]} found</li>`;
    list.hidden = false;
  }, 150);
});
function pickResult(li) {
  $("#songResults").hidden = true;
  $("#songQuery").value = "";
  openDive($("#songResults").dataset.kind || "song", li.dataset.key);
}
// Placeholder follows the tab: "Search library: artists" etc.
function markSearch() { $("#songQuery").placeholder = `Search library: ${NOUNS[sd.kind]}`; }
$("#songResults").addEventListener("mousedown", (e) => {
  const li = e.target.closest("li[data-key]");
  if (!li) return;
  e.preventDefault();
  pickResult(li);
});
$("#songQuery").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { const first = $("#songResults li[data-key]"); if (first) pickResult(first); }
  if (e.key === "Escape") $("#songResults").hidden = true;
});
$("#songQuery").addEventListener("blur", () => setTimeout(() => ($("#songResults").hidden = true), 150));

// ---------------------------------------------------------------- page
// Address: #song=<song key>&a=<artist>&b=<album>&k=<artist|song|album>. The three stay together while you
// swipe, so you can go back and forth between the same song, its artist and its album.
// Everything the Deep Dive asks the engine for, kept while you stay with the same song / artist / album.
// On first entry all three are worked out (behind a short "Loading…"), so switching afterwards is instant.
const diveCache = new Map();
function cached(path) {
  if (!diveCache.has(path)) diveCache.set(path, api(path).catch((e) => { diveCache.delete(path); throw e; }));
  return diveCache.get(path);
}
const qs = (o) => new URLSearchParams(o).toString();
const infoPath = (kind, key) => "/api/song?" + qs({ kind, key });
const rankPath = (kind, key, range) => "/api/songrank?" + qs({ kind, key, range });
const ladderPath = (kind, key, range) => "/api/songladder?" + qs({ kind, key, range });
const ringsPath = (kind, key, half) => "/api/songrings?" + qs({ kind, key, half });
const getInfo = (kind, key) => cached(infoPath(kind, key));
const nextPaint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
function showLoading(on, text) {
  $("#diveLoading").hidden = !on;
  if (text) $("#diveLoading").textContent = text;
  $("#diveContent").classList.toggle("is-loading", on);
}
// Work out every view of the trio for the current period (the engine is busy meanwhile, so do it in one go).
async function preloadTrio(trio, what) {
  const kinds = DIVE_ORDER.filter((k) => trio[k]);
  const need = kinds.some((k) => !diveCache.has(rankPath(k, trio[k], sd.range)) || !diveCache.has(infoPath(k, trio[k])));
  if (!need) return;
  showLoading(true, what);
  await nextPaint();                                       // let "Loading…" show before the number crunching
  try {
    for (const k of kinds) {
      await getInfo(k, trio[k]);
      await cached(rankPath(k, trio[k], sd.range));
      await cached(ladderPath(k, trio[k], sd.range));
      await cached(ringsPath(k, trio[k], ringHalf()));
    }
  } finally { showLoading(false); }
}

window.loadSong = async () => {
  let p = new URLSearchParams(location.hash.slice(1));
  if (!p.get("song")) {                                   // nothing in the address: the last one you looked at
    let saved = "";
    try { saved = localStorage.getItem("ss-dive") || ""; if (!saved && localStorage.getItem("ss-song")) saved = "song=" + encodeURIComponent(localStorage.getItem("ss-song")); } catch {}
    p = new URLSearchParams(saved);
  }
  const trio = { song: p.get("song") || "", artist: p.get("a"), album: p.get("b") };
  let kind = DIVE_ORDER.includes(p.get("k")) ? p.get("k") : "song";
  if (!sd.trio || sd.trio.song !== trio.song) diveCache.clear();   // keep cached results only while swiping
  $("#songEmpty").hidden = !!trio.song;
  $("#songBody").hidden = !trio.song;
  if (!trio.song) { setTimeout(() => $("#songQuery").focus(), 50); return; }
  try {
    if (!trio.artist) { const s = await getInfo("song", trio.song); trio.artist = s.links.artist; trio.album = s.links.album; }
    if (kind === "album" && !trio.album) kind = "song";   // no album info for this song
    const key = trio[kind];
    if (kind === sd.kind && key === sd.key && sd.info) { markDiveTabs(); drawSong(); drawRingsCard(); resetSlide(); return; }
    const from = sd.trio && sd.trio.song === trio.song ? DIVE_ORDER.indexOf(sd.kind) : -1;
    pauseSong();
    pauseRings();
    await preloadTrio(trio, "Loading artist, song and album…");
    const info = await getInfo(kind, key);
    Object.assign(sd, { kind, key, trio, info });
    try { localStorage.setItem("ss-dive", diveHash(trio, kind).slice(1)); } catch {}
    markDiveTabs();
    renderSongInfo();
    loadAbout(kind, key);                                  // data library facts (no wait: it's local)
    await Promise.all([loadRings(), loadSongRank()]);
    slideIn(from < 0 ? 0 : Math.sign(DIVE_ORDER.indexOf(kind) - from));
  } catch (e) {
    toast(e.message, 6000);
    resetSlide();
    $("#songEmpty").hidden = false;
    $("#songBody").hidden = true;
  }
};

// Tabs and swiping: artist ‹ song › album. The page follows your finger; let go past ~¼ of the width
// (or flick) and it slides on to the next one, otherwise it springs back.
function markDiveTabs() {
  $$("#diveTabs button").forEach((b) => {
    b.classList.toggle("active", b.dataset.kind === sd.kind);
    b.disabled = b.dataset.kind === "album" && !(sd.trio && sd.trio.album);
    b.title = b.disabled ? "No album info for this song" : "";
  });
  markSearch();
}
const canGo = (kind) => sd.trio && kind && kind !== sd.kind && !(kind === "album" && !sd.trio.album);
const neighbour = (step) => DIVE_ORDER[DIVE_ORDER.indexOf(sd.kind) + step];
const SLIDE_MS = 220;
function moveTo(x, ms, ease) {
  const el = $("#diveContent");
  el.style.transition = ms ? `transform ${ms}ms ${ease}, opacity ${ms}ms ${ease}` : "none";
  el.style.transform = x ? `translateX(${x}px)` : "";
  el.style.opacity = x ? String(Math.max(0.35, 1 - Math.abs(x) / el.offsetWidth)) : "";
}
function resetSlide() { moveTo(0, 0); }
async function goDive(kind) {
  if (!canGo(kind)) return;
  const dir = Math.sign(DIVE_ORDER.indexOf(kind) - DIVE_ORDER.indexOf(sd.kind));
  moveTo(-dir * $("#diveContent").offsetWidth, SLIDE_MS, "ease-in");   // slide the current one out…
  await new Promise((r) => setTimeout(r, SLIDE_MS));
  location.hash = diveHash(sd.trio, kind);                              // …loadSong slides the next one in
}
function slideIn(dir) {
  if (!dir) { resetSlide(); return; }
  moveTo(dir * $("#diveContent").offsetWidth, 0);
  void $("#diveContent").offsetWidth;                                   // start from the side…
  moveTo(0, SLIDE_MS + 60, "ease-out");                                 // …and glide into place
}
$$("#diveTabs button").forEach((b) => b.addEventListener("click", () => goDive(b.dataset.kind)));

let swipe = null;
$("#songBody").addEventListener("touchstart", (e) => {
  swipe = e.touches.length === 1 && !e.target.closest("input, select, textarea, button")
    ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now(), axis: null, dx: 0 } : null;
}, { passive: true });
$("#songBody").addEventListener("touchmove", (e) => {
  if (!swipe) return;
  const dx = e.touches[0].clientX - swipe.x, dy = e.touches[0].clientY - swipe.y;
  if (!swipe.axis) {
    if (Math.hypot(dx, dy) < 8) return;
    swipe.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";               // decide once: sideways swipe or scrolling
  }
  if (swipe.axis !== "x") return;
  const target = neighbour(dx < 0 ? 1 : -1);
  swipe.dx = canGo(target) ? dx : dx / 4;                               // nothing there: just a little give
  moveTo(swipe.dx, 0);
}, { passive: true });
$("#songBody").addEventListener("touchend", () => {
  if (!swipe) return;
  const s = swipe;
  swipe = null;
  if (s.axis !== "x") return;
  const target = neighbour(s.dx < 0 ? 1 : -1);
  const fast = Math.abs(s.dx) > 40 && Math.abs(s.dx) / (performance.now() - s.t) > 0.5;   // a quick flick
  if (canGo(target) && (Math.abs(s.dx) > $("#diveContent").offsetWidth / 4 || fast)) goDive(target);
  else moveTo(0, 200, "ease-out");                                      // spring back
}, { passive: true });
$("#songBody").addEventListener("touchcancel", () => { if (swipe) { swipe = null; moveTo(0, 200, "ease-out"); } }, { passive: true });

// Top 2000 link in the header: a song's position (opens it on the Top 2000 page), or an artist's number of
// Top 2000 songs (opens the Top 2000 page searching for that artist).
function t2kHead(t, kind, name) {
  if (!t) return "";
  if (kind === "song") return t2kChip(t);
  const tip = `${t.songs} of their songs you've played were in the Top 2000 at some point, ${t.inLatest} of them in ${t.latestYear}. Tap to see them.`;
  return ` <a class="t2k-chip" href="#top2000=q:${encodeURIComponent(name)}" title="${esc(tip)}">T2K ×${t.songs}</a>`;
}
// "About" card from the data library (Settings → Data library): cover, tags, Last.fm numbers, bio, similar
// artists. Hidden until the library has this artist / album / song.
async function loadAbout(kind, key) {
  const box = $("#songAbout");
  let d = null;
  try { d = await api("/api/library/item?" + new URLSearchParams({ kind, key })); } catch {}
  if (sd.kind !== kind || sd.key !== key) return;            // you moved on meanwhile
  if (!d || (!d.found && !(d.tags && d.tags.length))) { box.hidden = true; return; }
  const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const from = d.tagsFrom && d.tagsFrom !== kind ? ` <span class="hint">(from the ${d.tagsFrom})</span>` : "";
  const facts = [
    d.dur ? `<span>Length <b>${mmss(d.dur)}</b></span>` : "",
    kind === "album" && d.tracks ? `<span><b>${d.tracks}</b> tracks</span>` : "",
    d.listeners ? `<span><b>${fmt(d.listeners)}</b> listeners on Last.fm</span>` : "",
    d.plays ? `<span><b>${fmt(d.plays)}</b> plays on Last.fm</span>` : "",
    kind === "song" && d.album ? `<span>Album on Last.fm: <b>${esc(d.album)}</b></span>` : "",
  ].filter(Boolean).join("");
  box.classList.toggle("no-cover", !d.cover);
  box.innerHTML = `${d.cover ? `<a href="${esc(d.coverBig)}" target="_blank" rel="noopener" title="Open the full-size cover"><img src="${esc(d.cover)}" alt="Cover" loading="lazy"></a>` : ""}
    <div>
      <div class="card-head"><h2>About</h2></div>
      ${d.tags && d.tags.length ? `<div class="tags">${d.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}${from}</div>` : ""}
      ${facts ? `<div class="facts">${facts}</div>` : ""}
      ${d.bio ? `<p class="bio">${esc(d.bio)}</p>` : ""}
      ${d.similar && d.similar.length ? `<div class="similar"><span class="hint">Similar:</span> ${d.similar.map((n) => `<a href="#" data-artist="${esc(n)}">${esc(n)}</a>`).join("")}</div>` : ""}
      ${d.url ? `<div class="facts" style="margin-top:8px"><a href="${esc(d.url)}" target="_blank" rel="noopener">On Last.fm ↗</a></div>` : ""}
    </div>`;
  box.hidden = false;
}
// Similar artists: open their Deep Dive if they're in your scrobbles, otherwise say so.
$("#songAbout").addEventListener("click", (e) => {
  const a = e.target.closest("a[data-artist]");
  if (!a) return;
  e.preventDefault();
  openDive("artist", a.dataset.artist).catch(() => {});
});
function renderSongInfo() {
  const s = sd.info, kind = sd.kind;
  $("#songTitle").textContent = s.name;
  $("#songSub").textContent = kind === "song" ? `${s.artist}${s.album ? " · " + s.album : ""}`
    : kind === "album" ? `${s.artist} · ${fmt(s.songs)} different songs` : `${fmt(s.songs)} different songs`;
  $("#songHeadNums").innerHTML = `<span><b>${fmt(s.scrobbles)}</b> scrobbles</span>`
    + `<span title="Position among all your ${NOUNS[kind]}, all time"><b>#${fmt(s.rank_all)}</b> of ${fmt(s.songs_total)}</span>`
    + t2kHead(s.t2k, kind, s.name);
  $("#songSkyTitle").textContent = `Skyline: position among all your ${NOUNS[kind]}`;
  $("#songTogetherHint").textContent = `For every play: the 3 ${NOUNS[kind]} you played most within 2 days before or after. These 5 made that top 3 most often.`;
  const g = s.gap;
  const tile = (v, l, tip) => `<div class="stat"${tip ? ` title="${esc(tip)}"` : ""}><div class="v">${v}</div><div class="l">${l}</div></div>`;
  $("#songStats").innerHTML = [
    tile(fmt(s.scrobbles), "scrobbles"),
    tile(`<span class="v-date">${niceDate(s.first.slice(0, 10))}</span>`, `first listen · ${s.first.slice(11)}`, `Last listen: ${s.last}`),
    tile(fmt(s.days), "different days listened"),
    tile(`${fmt(g.days)} <span class="v-unit">days</span>`,
      g.days ? `longest without it · ${niceDate(g.from)} → ${g.ongoing ? "today (still going)" : niceDate(g.to)}` : "longest without it",
      `The longest stretch of days you didn't play this ${NOUN[kind]}, counted up to today`),
  ].join("");
  $("#songTogether").innerHTML = s.together.length
    ? s.together.map((x) => `<li class="link" data-key="${esc(x.key)}" title="Open its Deep Dive">
        <span class="p">${fmt(x.times)}×</span><span class="t">${esc(x.name)}</span>
        <span class="a">${kind === "artist" ? "" : esc(x.artist) + " · "}in the top 3 around ${fmt(x.times)} of ${fmt(x.of)} plays</span></li>`).join("")
    : `<li>Not enough plays around this ${NOUN[kind]} yet.</li>`;
}
$("#songTogether").addEventListener("click", (e) => { const li = e.target.closest("li[data-key]"); if (li) openDive(sd.kind, li.dataset.key); });

// ---------------------------------------------------------------- shared chart helpers (also used by the test page)
const LAB_FONT = "Segoe UI, system-ui, sans-serif";
function prepCanvas(canvas, wantH) {
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth || 800, narrow = W < 600;
  const H = typeof wantH === "function" ? wantH(W, narrow) : wantH;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.height = H + "px";
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = css("--card"); ctx.fillRect(0, 0, W, H);
  return { ctx, W, H, narrow, ink: css("--text"), muted: css("--muted"), line: css("--line"), accent: css("--accent") };
}
// Position in the data for player time t (0..1), with the rank interpolated on a log scale.
function labAt(d, t) {
  const N = d.labels.length, f = t * (N - 1), i = Math.floor(f), j = Math.min(N - 1, i + 1), u = f - i;
  let r = d.rank[i], v = d.rolling[i];
  if (d.rank[i] !== null && d.rank[j] !== null) {
    r = 10 ** (Math.log10(d.rank[i]) * (1 - u) + Math.log10(d.rank[j]) * u);
    v = d.rolling[i] * (1 - u) + d.rolling[j] * u;
  }
  return { N, f, i, r, v, k: Math.round(f) };
}
const niceStep = (max) => [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((s) => max / s <= 5) || 2000;
const windowWord = (m) => (m === 12 ? "last 12 months" : `last ${m} month${m === 1 ? "" : "s"}`);

function header(g, big, red, sub) {
  const { ctx, narrow, ink, muted, accent } = g;
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  ctx.fillStyle = ink; ctx.font = `700 ${narrow ? 24 : 30}px ${LAB_FONT}`;
  ctx.fillText(big, 12, narrow ? 30 : 34);
  const w = ctx.measureText(big).width;
  ctx.font = `600 ${narrow ? 12 : 14}px ${LAB_FONT}`; ctx.fillStyle = accent;
  ctx.fillText(red, narrow ? 12 : 24 + w, narrow ? 48 : 34);
  ctx.font = `12px ${LAB_FONT}`; ctx.fillStyle = muted;
  ctx.fillText(sub, 12, narrow ? 64 : 54);
}

// ---------------------------------------------------------------- skyline (also used by the test page)
// Every song as a grey bar: left-right = position (#1 on the right, log scale over ALL songs in the period, so
// the axis never moves), height = its plays so far. This song is the wider red bar. When it overtakes songs,
// a small "+N" floats up from it.
// scale: 0 = linear x-axis … 1 = strongly logarithmic (default ≈ log(rank + 20) for songs).
const SKY_SCALE_DEFAULT = 0.72;
function drawSkyline(canvas, d, ld, t, duration, scale = SKY_SCALE_DEFAULT) {
  t = Math.min(1, Math.max(0, t));
  const g = prepCanvas(canvas, (W, narrow) => (narrow ? 300 : 320));
  if (!d || !ld || !ld.frames.length) return;
  const { ctx, W, H, narrow, muted, line, accent } = g;
  // x uses log(rank + SOFT): a huge SOFT is practically linear, a tiny one is a pure log scale.
  // The slider slides log10(SOFT) smoothly from (log10(count) + 3) down to -1.
  const nAll = Math.max(10, ld.songsEnd), s = Math.min(1, Math.max(0, scale));
  const SOFT = 10 ** ((Math.log10(nAll) + 3) * (1 - s) - s);
  const lg0 = Math.log10(1 + SOFT), lgSpan = Math.log10(nAll + SOFT) - lg0;
  const decades = Math.log10(Math.max(10, ld.songsEnd));
  const topPlays = Math.max(1, ...ld.frames.at(-1).dist);
  const step = niceStep(topPlays), topV = Math.ceil(topPlays / step) * step;
  const L = narrow ? 36 : 46, R = narrow ? 16 : 24, T = narrow ? 96 : 86, B = 36;
  const x = (r) => Math.min(W - R, L + (1 - (Math.log10(r + SOFT) - lg0) / lgSpan) * (W - L - R));
  const y = (val) => H - B - (val / topV) * (H - T - B);

  // Grid: plays so far, and positions
  ctx.font = `11px ${LAB_FONT}`; ctx.lineWidth = 1;
  ctx.textAlign = "right"; ctx.textBaseline = "middle";
  for (let val = 0; val <= topV; val += step) {
    ctx.strokeStyle = line; ctx.beginPath(); ctx.moveTo(L, y(val)); ctx.lineTo(W - R, y(val)); ctx.stroke();
    ctx.fillStyle = muted; ctx.fillText(fmt(val), L - 6, y(val));
  }
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  // Position labels: #1, #10, #100 … first, then #2/#5 × 10ⁿ where there's room (handy on a near-linear axis).
  const placed = [];
  const tick = (r) => {
    const xx = x(r), lx = Math.min(W - R - 8, Math.max(L + 12, xx)), w = ctx.measureText(`#${fmt(r)}`).width;
    if (placed.some(([p, pw]) => Math.abs(p - lx) < (pw + w) / 2 + 8)) return;   // would overlap a label
    placed.push([lx, w]);
    ctx.strokeStyle = line; ctx.beginPath(); ctx.moveTo(xx, H - B); ctx.lineTo(xx, H - B + 4); ctx.stroke();
    ctx.fillStyle = muted; ctx.fillText(`#${fmt(r)}`, lx, H - B + 16);
  };
  for (let k = Math.floor(decades); k >= 0; k--) tick(10 ** k);
  for (const m of [5, 2]) for (let k = Math.floor(decades); k >= 0; k--) if (m * 10 ** k <= ld.songsEnd) tick(m * 10 ** k);
  ctx.textAlign = "right"; ctx.fillText(`position among all ${fmt(ld.songsEnd)} ${NOUNS[ld.kind || "song"]} → #1`, W - R, H - 4);
  ctx.textAlign = "left"; ctx.fillText("plays so far", L, T - 10);

  // The other songs, blended between the two nearest snapshots
  const F = ld.frames.length, ff = t * (F - 1), fi = Math.floor(ff), fj = Math.min(F - 1, fi + 1), fu = ff - fi;
  const A = ld.frames[fi].dist, Bv = ld.frames[fj].dist, ranks = ld.distRanks;
  ctx.fillStyle = muted; ctx.globalAlpha = 0.45;
  ctx.beginPath();
  for (let s = 0; s < ranks.length; s++) {
    const val = A[s] * (1 - fu) + Bv[s] * fu;
    if (val <= 0) continue;
    // Each bar fills its whole slot: from halfway to the next-better song to halfway to the next sampled one,
    // so there are no gaps between bars.
    const right = x(ranks[s] - 0.5), left = s + 1 < ranks.length ? x(ranks[s + 1] - 0.5) : L;
    ctx.rect(left, y(val), right - left + 0.4, y(0) - y(val));
  }
  ctx.fill(); ctx.globalAlpha = 1;

  // This song: the red bar (wider than the rest), plays so far
  const a = labAt(d, t);
  if (a.r !== null) {
    const i = a.i, j = Math.min(a.N - 1, i + 1), u = a.f - i;
    const mine = d.plays[i] * (1 - u) + d.plays[j] * u;
    const bw = narrow ? 10 : 14, bx = x(a.r), by = y(mine);
    ctx.fillStyle = accent; ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(bx - bw / 2, by, bw, Math.max(2, y(0) - by), [4, 4, 0, 0]) : ctx.rect(bx - bw / 2, by, bw, y(0) - by);
    ctx.fill();

    // Overtakes: "+N" (songs passed) floats up from the bar and fades; ~0.7 s of playback per label.
    const life = Math.max(2, (a.N - 1) * (700 / duration)), slot = Math.max(1, Math.round(life / 4));
    ctx.textAlign = "center"; ctx.font = `600 11px ${LAB_FONT}`; ctx.fillStyle = accent;
    for (let end = Math.floor(a.f / slot) * slot; end > 0 && a.f - end < life; end -= slot) {
      const r0 = d.rank[Math.max(0, end - slot)], r1 = d.rank[end];
      if (r0 === null || r1 === null || r0 <= r1) continue;
      const age = (a.f - end) / life;
      ctx.globalAlpha = 0.9 * (1 - age);
      ctx.fillText(`+${fmt(r0 - r1)}`, bx, by - 8 - age * 26);
    }
    ctx.globalAlpha = 1;
  }
  const rk = d.rank[a.k];
  header(g, rk === null ? "–" : `#${fmt(rk)}`, `${fmt(d.plays[a.k])} plays so far`,
    `${niceDate(d.labels[a.k])} · of ${fmt(d.total[a.k])} ${NOUNS[ld.kind || "song"]}`);
}

// ---------------------------------------------------------------- rank over time
function markSongRange() { $$("#songRange button").forEach((b) => b.classList.toggle("active", b.dataset.range === sd.range)); }
$$("#songRange button").forEach((b) => b.addEventListener("click", async () => {
  if (b.dataset.range === sd.range) return;
  pauseSong();
  sd.range = b.dataset.range;
  markSongRange();
  try { await preloadTrio(sd.trio, "Loading this period…"); } catch (e) { toast(e.message, 6000); }
  loadSongRank();
}));
markSongRange();

async function loadSongRank() {
  pauseSong();
  try {
    [sd.rank, sd.ladder] = await Promise.all([cached(rankPath(sd.kind, sd.key, sd.range)), cached(ladderPath(sd.kind, sd.key, sd.range))]);
  } catch (e) {
    sd.rank = null; sd.ladder = null;
    toast(e.message, 6000);
  }
  sd.t = 0;
  playSong();                                           // a quick replay every time you open a song or period
}

// The skyline: every song as a grey bar (plays so far, at its position), this song as the wide red bar.
function drawSong() {
  // (the last value = how long the whole timeline takes at regular speed, so "+N" labels last ~0.7 s)
  drawSkyline($("#songCanvas"), sd.rank, sd.ladder, sd.t, sd.rank ? msPerDay() * Math.max(1, sd.rank.labels.length - 1) : 14000, skyScale());
  if (!sd.dragging) $("#songScrub").value = Math.round(sd.t * 1000);
  const L = sd.rank && sd.rank.labels;                    // the date you're at, as "Mmm YYYY"
  $("#songDate").textContent = L ? monthYear(L[Math.round(sd.t * (L.length - 1))]) : "";
}
// Linear ↔ log slider for the skyline's position axis, remembered separately for artists, songs and albums.
const skyScales = {};
function skyScale() {
  if (!(sd.kind in skyScales)) {
    let v = null;
    try { v = localStorage.getItem("ss-sky-scale-" + sd.kind); } catch {}
    skyScales[sd.kind] = v !== null && Number.isFinite(Number(v)) ? Number(v) : SKY_SCALE_DEFAULT;
  }
  const s = skyScales[sd.kind], want = String(Math.round(s * 1000));
  if ($("#skyScale").value !== want) $("#skyScale").value = want;
  return s;
}
$("#skyScale").addEventListener("input", (e) => {
  skyScales[sd.kind] = Number(e.target.value) / 1000;
  try { localStorage.setItem("ss-sky-scale-" + sd.kind, String(skyScales[sd.kind])); } catch {}
  drawSong();
});
const monthYear =(ymd) => `${MON3S[Number(ymd.slice(5, 7)) - 1]} ${ymd.slice(0, 4)}`;

$("#songLen").value = animSec;
$("#songLenVal").textContent = `${animSec} s`;
$("#songLen").addEventListener("input", (e) => {         // takes effect right away, also while playing
  animSec = Number(e.target.value);
  $("#songLenVal").textContent = `${animSec} s`;
  try { localStorage.setItem("ss-anim-sec", String(animSec)); } catch {}
});
function tickSong(now) {
  const dt = sd.last ? now - sd.last : 16;
  sd.last = now;
  // Walk through the days: fast until the first play (All time), then at regular speed.
  const d = sd.rank, N = d.labels.length, tm = timing();
  const fast = sd.range === "all" && d.firstIdx > 0 && sd.t * (N - 1) < d.firstIdx;
  sd.t = Math.min(1, sd.t + dt / (fast ? tm.pre : tm.post) / Math.max(1, N - 1));
  drawSong();
  if (sd.t >= 1) { pauseSong(); return; }
  sd.raf = requestAnimationFrame(tickSong);
}
function playSong() {
  if (!sd.rank) return;
  if (sd.t >= 1) sd.t = 0;
  sd.playing = true; sd.dragging = false;
  sd.last = 0;
  setPlayIcon($("#songPlay"), true);
  cancelAnimationFrame(sd.raf);
  sd.raf = requestAnimationFrame(tickSong);
}
function pauseSong() {
  sd.playing = false;
  cancelAnimationFrame(sd.raf);
  setPlayIcon($("#songPlay"), false);
}
$("#songPlay").addEventListener("click", () => (sd.playing ? pauseSong() : playSong()));
$("#songRestart").innerHTML = ICONS.restart;
$("#songRestart").title = "Restart";
$("#songRestart").addEventListener("click", () => { sd.t = 0; playSong(); });
$("#songScrub").addEventListener("input", (e) => { sd.dragging = true; pauseSong(); sd.t = Number(e.target.value) / 1000; drawSong(); });
onScrubRelease($("#songScrub"), () => (sd.dragging = false));
setPlayIcon($("#songPlay"), false);
// Redraw when the page's width really changes (window resize, phone rotation, sidebar folding)
let songBodyW = 0;
new ResizeObserver(([e]) => {
  const w = Math.round(e.contentRect.width);
  if (!w || w === songBodyW) return;
  songBodyW = w;
  if (sd.info) { drawSong(); drawRingsCard(); }
}).observe($("#songBody"));
window.addEventListener("hashchange", () => { if (!location.hash.startsWith("#song")) { pauseSong(); pauseRings(); } });

// ---------------------------------------------------------------- year rings
// One ring per year around the calendar; distance from the centre = plays in a window around that date.
const rg = { data: null, half: 1, t: 1, playing: false, last: 0, raf: 0, dragging: false };
const RING_MS = 14000;

// Read the "months before and after" field. Empty or nonsense → 1, without rewriting what you typed.
function ringHalf() {
  const n = parseInt($("#ringHalf").value, 10);
  return Number.isFinite(n) ? Math.min(12, Math.max(0, n)) : 1;
}
async function loadRings() {
  pauseRings();
  rg.half = ringHalf();
  try {
    rg.data = await cached(ringsPath(sd.kind, sd.key, rg.half));
  } catch (e) {
    rg.data = null;
    toast(e.message, 6000);
  }
  rg.t = 1;                                              // start on the full picture (with the fill); press play to watch
  drawRingsCard();
}
let ringTimer;
$("#ringHalf").addEventListener("input", () => {
  clearTimeout(ringTimer);
  ringTimer = setTimeout(() => { if (sd.key && ringHalf() !== rg.half) loadRings(); }, 300);
});

// Draws year rings for days `labels` with values `values` at player time t (0..1) on `canvas`.
// Shared with the test page. caption(ymd, value) gives the red line under the big number.
function drawYearRings(canvas, labels, values, t, caption) {
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth || 800, narrow = W < 600;
  const top = narrow ? 70 : 60, H = Math.min(W, narrow ? 380 : 470) + top;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.height = H + "px";
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const ink = css("--text"), muted = css("--muted"), line = css("--line"), accent = css("--accent");
  ctx.fillStyle = css("--card"); ctx.fillRect(0, 0, W, H);
  if (!labels || !labels.length) return;
  const FONT = "Segoe UI, system-ui, sans-serif";
  const size = H - top - 10, cx = W / 2, cy = top + size / 2;
  const r0 = size * 0.08, R = size / 2 - 22;
  const maxV = Math.max(1, ...values);
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((s) => maxV / s <= 5) || 2000;
  const topV = Math.ceil(maxV / step) * step;
  const rad = (val) => r0 + (val / topV) * (R - r0);
  const ang = (ymd) => {                                  // January at the top, clockwise
    const d = (Date.parse(ymd + "T00:00:00Z") - Date.UTC(Number(ymd.slice(0, 4)), 0, 1)) / 86400000;
    return (d / 365.25) * Math.PI * 2 - Math.PI / 2;
  };
  const pt = (k) => [cx + Math.cos(ang(labels[k])) * rad(values[k]), cy + Math.sin(ang(labels[k])) * rad(values[k])];

  // Guide circles (plays) and month spokes
  ctx.lineWidth = 1; ctx.font = `10px ${FONT}`; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  for (let val = step; val <= topV; val += step) {
    ctx.strokeStyle = line; ctx.beginPath(); ctx.arc(cx, cy, rad(val), 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = muted; ctx.fillText(fmt(val), cx + 3, cy - rad(val) + 6);
  }
  ctx.textAlign = "center";
  MON3S.forEach((m, k) => {
    const a = (k / 12) * Math.PI * 2 - Math.PI / 2;
    ctx.strokeStyle = line; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke();
    ctx.fillStyle = muted; ctx.fillText(m, cx + Math.cos(a + 0.26) * (R + 12), cy + Math.sin(a + 0.26) * (R + 12));
  });

  // Split the days into years (index ranges)
  const N = labels.length, f = t * (N - 1), i = Math.floor(f), k = Math.round(f);
  const years = [];
  for (let n = 0; n <= i; n++) {
    const yr = Number(labels[n].slice(0, 4));
    if (!years.length || years.at(-1).yr !== yr) years.push({ yr, from: n, to: n });
    else years.at(-1).to = n;
  }
  const curYear = years.at(-1).yr, span = Math.max(1, curYear - years[0].yr);

  // Finished: fill each year's ring very lightly. Fills stack, so where many years overlap it gets darker.
  if (t >= 1) {
    ctx.fillStyle = accent;
    ctx.globalAlpha = Math.max(0.05, Math.min(0.12, 0.5 / years.length));
    for (const y of years) {
      ctx.beginPath();                                    // the ring, then back along the inner circle: the centre stays clear
      for (let n = y.from; n <= y.to; n++) (n === y.from ? ctx.moveTo : ctx.lineTo).apply(ctx, pt(n));
      ctx.arc(cx, cy, r0, ang(labels[y.to]), ang(labels[y.from]), true);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // The rings: older years pale and thin, the current year dark
  ctx.strokeStyle = accent; ctx.lineJoin = "round"; ctx.lineCap = "round";
  for (const y of years) {
    const age = curYear - y.yr;
    ctx.globalAlpha = age === 0 ? 1 : 0.12 + 0.6 * (1 - age / (span + 1));
    ctx.lineWidth = age === 0 ? 2.6 : 1.4;
    ctx.beginPath();
    for (let n = y.from; n <= y.to; n++) (n === y.from ? ctx.moveTo : ctx.lineTo).apply(ctx, pt(n));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(...pt(k), 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = muted; ctx.font = `700 ${narrow ? 14 : 16}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(String(Number(labels[k].slice(0, 4))), cx, cy);

  // Header
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  const big = `${fmt(values[k])} plays`;
  ctx.fillStyle = ink; ctx.font = `700 ${narrow ? 24 : 30}px ${FONT}`;
  ctx.fillText(big, 12, narrow ? 30 : 34);
  const w = ctx.measureText(big).width;
  ctx.font = `600 ${narrow ? 12 : 14}px ${FONT}`; ctx.fillStyle = accent;
  ctx.fillText(caption(labels[k], values[k]), narrow ? 12 : 24 + w, narrow ? 48 : 34);
  ctx.font = `12px ${FONT}`; ctx.fillStyle = muted;
  ctx.fillText(`${niceDate(labels[k])} · one ring per year, distance = plays`, 12, narrow ? 64 : 54);
}

function drawRingsCard() {
  const d = rg.data;
  const word = (m) => `${m} month${m === 1 ? "" : "s"}`;
  drawYearRings($("#ringCanvas"), d && d.labels, d ? d.values : [], rg.t,
    () => (d.half === 0 ? "in that month" : `in the ${word(d.months)} around it (${word(d.half)} before and after)`));
  if (!rg.dragging) $("#ringScrub").value = Math.round(rg.t * 1000);
  $("#ringDate").textContent = d ? monthYear(d.labels[Math.round(rg.t * (d.labels.length - 1))]) : "";
}
function tickRings(now) {
  const dt = rg.last ? now - rg.last : 16;
  rg.last = now;
  rg.t = Math.min(1, rg.t + dt / RING_MS);
  drawRingsCard();
  if (rg.t >= 1) { pauseRings(); return; }
  rg.raf = requestAnimationFrame(tickRings);
}
function playRings() {
  if (!rg.data) return;
  if (rg.t >= 1) rg.t = 0;
  rg.playing = true; rg.last = 0; rg.dragging = false;
  setPlayIcon($("#ringPlay"), true);
  cancelAnimationFrame(rg.raf);
  rg.raf = requestAnimationFrame(tickRings);
}
function pauseRings() {
  rg.playing = false;
  cancelAnimationFrame(rg.raf);
  setPlayIcon($("#ringPlay"), false);
}
$("#ringPlay").addEventListener("click", () => (rg.playing ? pauseRings() : playRings()));
$("#ringRestart").innerHTML = ICONS.restart;
$("#ringRestart").title = "Restart";
$("#ringRestart").addEventListener("click", () => { rg.t = 0; playRings(); });
$("#ringScrub").addEventListener("input", (e) => { rg.dragging = true; pauseRings(); rg.t = Number(e.target.value) / 1000; drawRingsCard(); });
onScrubRelease($("#ringScrub"), () => (rg.dragging = false));
setPlayIcon($("#ringPlay"), false);
