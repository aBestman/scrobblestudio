// The Top 2000 list in the new look (top2000.html): one edition, all 2000 songs, with the change since another edition.
// The lists and the labels come from engine-top2000.js (Engine.t2k); your scrobbles aren't needed, so it opens fast.
// Address: top2000.html?year=2025&since=2020 (since=none: no changes shown). Nothing = newest edition, one before it.
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmt = (n) => Number(n).toLocaleString("en-GB");

  // The labels: name, explanation, icon (lines on a 16 × 16 grid). Same meaning as T2K_LABEL in top2000.js; they
  // always compare with the edition right before, whatever "Change since" says. ("out" never shows in a list of
  // the songs that are in it.)
  const LABEL = {
    new: ["New", "In the Top 2000 for the very first time", "M8 2v12M2 8h12"],
    back: ["Returned", "Back after missing the edition before", "M6 4 2.5 7.5 6 11M3 7.5h6.5a3.5 3.5 0 0 1 0 7H8"],
    comeback: ["Comeback", "Back after five or more editions away", "M13.5 8a5.5 5.5 0 1 1-1.8-4.1M13.5 1.8v3h-3"],
    record: ["Record", "Its highest position ever", "M4.5 2.5h7v4a3.5 3.5 0 0 1-7 0zM8 10v3.5M5 13.5h6M4.5 4H2.3c0 2.2.9 3.3 2.5 3.5M11.5 4h2.2c0 2.2-.9 3.3-2.5 3.5"],
    top10: ["First top 10", "In the top 10 for the first time", "m8 1.8 1.9 4 4.3.5-3.2 3 .9 4.4L8 11.5l-3.9 2.2.9-4.4-3.2-3 4.3-.5z"],
    top100: ["First top 100", "In the top 100 for the first time", "m8 1.8 1.9 4 4.3.5-3.2 3 .9 4.4L8 11.5l-3.9 2.2.9-4.4-3.2-3 4.3-.5z"],
    climber: ["Big climber", "250 or more places higher than the edition before", "m3 8.5 5-5 5 5M3 13l5-5 5 5"],
    crash: ["Crash", "250 or more places lower than the edition before", "m3 7.5 5 5 5-5M3 3l5 5 5-5"],
    rising: ["Rising streak", "Higher three editions in a row", "M2 12.5 6 8l3 2.5L14 4M10 4h4v4"],
    falling: ["Falling streak", "Lower three editions in a row", "M2 3.5 6 8l3-2.5L14 12M10 12h4V8"],
    evergreen: ["Evergreen", "In every edition so far", "M8 1.5 4.5 6h2L3 11h10L9.5 6h2zM8 11v3.5"],
    fresh: ["Fresh release", "Released that year or the year before", "M6 12.5V3l7-1.5V11M6 12.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM13 11a2 2 0 1 1-4 0 2 2 0 0 1 4 0z"],
  };
  const NUM = { top10: "10", top100: "100" };                   // icon only: the number says it better than a star
  const icon = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;

  let T = null, year = null, since = null;                     // since: an edition before `year`, or null = no changes
  const before = (y) => T.years[T.years.indexOf(y) - 1] ?? null;

  // ---------------------------------------------------------------- one song
  function change(s, yi, ci) {
    if (ci < 0) return { html: "" };
    const now = s.p[yi], was = s.p[ci], from = T.years[ci];
    if (!was) {
      const known = s.p.slice(0, ci).some(Boolean);
      return { type: known ? "back" : "new", html: `<span class="chg word" title="${known ? `Not in ${from}, but in an earlier edition` : `Not in any edition up to ${from}`}">${known ? "Back" : "New"}</span>` };
    }
    const n = was - now;
    if (!n) return { html: `<span class="chg same" title="Same place as in ${from}"><span class="sr">same place</span></span>` };
    return { html: `<span class="chg ${n > 0 ? "up" : "down"}" title="#${was} in ${from}"><span class="sr">${n > 0 ? "up" : "down"}</span>${fmt(Math.abs(n))}</span>` };
  }
  function row(id, yi, ci) {
    const s = T.songs[id], c = change(s, yi, ci);
    // "New" / "Back" in the change column already says it, unless you compare with an older edition.
    const said = ci === yi - 1 ? [c.type] : [];
    const labels = Engine.t2k.labels(s, yi).filter((k) => LABEL[k] && !said.includes(k));
    return `<li class="song" data-id="${id}"><span class="pos">${s.p[yi]}</span>
      <div class="what"><h2><button type="button" class="open" aria-expanded="false">${esc(s.t)}</button></h2><p>${esc(s.a)}${s.y ? ` <span class="rel">${s.y}</span>` : ""}</p>${labels.length
        ? `<div class="labels">${labels.map((k) => `<button type="button" class="label" data-label="${k}" title="${LABEL[k][0]}">${NUM[k] ? `<span class="num" aria-hidden="true">${NUM[k]}</span>` : ""}${icon(LABEL[k][2])}<span class="name">${LABEL[k][0]}</span></button>`).join("")}</div>` : ""}</div>
      ${c.html}</li>`;
  }

  // ---------------------------------------------------------------- a song opened: its position in every edition
  let opened = null;                                            // song id; one at a time
  const H = 190, TOP = 36, LOW = 138, AXIS = 164, SIDE = 12;    // the chart's height, the band of the line, the axis, the margin
  // Highest position on top, so up is better. A year without the song breaks the line.
  function chart(s, w) {
    const n = T.years.length, x = (i) => SIDE + (i / (n - 1)) * (w - 2 * SIDE);
    const inList = s.p.map((p, i) => (p ? i : -1)).filter((i) => i >= 0), all = inList.map((i) => s.p[i]);
    const best = Math.min(...all), worst = Math.max(...all);
    const y = (p) => TOP + ((p - best) / Math.max(worst - best, 9)) * (LOW - TOP);   // at least 10 places high: #1 to #3 is no cliff
    let d = "", alone = "";
    for (const i of inList) {
      d += `${s.p[i - 1] ? "L" : "M"}${x(i).toFixed(1)} ${y(s.p[i]).toFixed(1)}`;
      if (!s.p[i - 1] && !s.p[i + 1]) alone += `<circle class="alone" cx="${x(i)}" cy="${y(s.p[i])}" r="3"/>`;
    }
    const mark = (p, cls, dy) => {
      const at = inList.filter((i) => s.p[i] === p), i = at.at(-1), cx = x(i);
      return `<circle class="${cls}" cx="${cx}" cy="${y(p)}" r="6"/><text class="val" y="${y(p) + dy}" x="${cx < 60 ? 2 : cx > w - 60 ? w - 2 : cx}" text-anchor="${cx < 60 ? "start" : cx > w - 60 ? "end" : "middle"}">#${fmt(p)} · ${at.length > 1 ? `${at.length} times` : T.years[i]}</text>`;
    };
    // Out since 2000 or later: the editions before that are shaded, up to a line. (The year itself still counts.)
    const out = T.years.indexOf(s.y), edge = out > 0 ? x(out - 0.5) : 0;
    const closed = out > 0 ? `<rect class="closed" x="${SIDE}" y="${TOP - 8}" width="${edge - SIDE}" height="${AXIS - TOP + 8}" fill="url(#hatch)"/>
      <path class="release" d="M${edge} ${TOP - 8}V${AXIS}"/>${edge - SIDE > 96 ? `<text x="${(SIDE + edge) / 2}" y="${(TOP + AXIS) / 2 + 1}" text-anchor="middle">Not out yet</text>` : ""}` : "";
    const ticks = [0, 1, 2, 3].map((k) => Math.round((k / 3) * (n - 1)));
    return `<svg viewBox="0 0 ${w} ${H}" role="img" aria-label="${out > 0 ? `Released in ${s.y}. ` : ""}${esc(inList.map((i) => `${T.years[i]}: ${s.p[i]}`).join(", "))}">
      ${closed}<path class="axis" d="M${SIDE} ${AXIS}H${w - SIDE}"/>${ticks.map((i, k) => `<text x="${k === 0 ? 2 : k === 3 ? w - 2 : x(i)}" y="${AXIS + 19}" text-anchor="${["start", "middle", "middle", "end"][k]}">${T.years[i]}</text>`).join("")}
      <path class="cross" d=""/><path class="line" d="${d}"/>${alone}${worst > best ? mark(worst, "worst", 21) : ""}${mark(best, "best", -13)}<circle class="here" r="5" cy="-20"/></svg>`;
  }
  const caption = (s) => `Position in each edition${T.years.indexOf(s.y) > 0 ? ` · released in ${s.y}` : ""}`;
  function expand(li) {
    const s = T.songs[li.dataset.id];
    let more = li.querySelector(".more");
    if (!more) {
      li.insertAdjacentHTML("beforeend", `<div class="more"><div><p>${caption(s)}</p><div class="plot"></div></div></div>`);
      more = li.querySelector(".more");
    }
    const plot = more.querySelector(".plot"), w = Math.round(plot.clientWidth);
    plot.innerHTML = chart(s, w);
    const svg = plot.firstChild, text = more.querySelector("p");
    const point = (e) => {                                      // slide over the chart to read each edition
      const n = T.years.length, i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - svg.getBoundingClientRect().left - SIDE) / (w - 2 * SIDE)) * (n - 1))));
      const p = s.p[i], x = SIDE + (i / (n - 1)) * (w - 2 * SIDE), all = s.p.filter(Boolean), best = Math.min(...all);
      svg.querySelector(".cross").setAttribute("d", `M${x} ${TOP - 8}V${AXIS}`);
      svg.querySelector(".here").setAttribute("cx", x);
      svg.querySelector(".here").setAttribute("cy", p ? TOP + ((p - best) / Math.max(Math.max(...all) - best, 9)) * (LOW - TOP) : -20);
      text.innerHTML = `<b>${T.years[i]}</b> ${p ? `#${fmt(p)}` : T.years[i] < s.y ? "not out yet" : "not in the list"}`;
    };
    svg.addEventListener("pointerdown", point);
    svg.addEventListener("pointermove", point);
    svg.addEventListener("pointerleave", (e) => {
      if (e.pointerType !== "mouse") return;                    // after a tap the reading stays
      svg.querySelector(".cross").setAttribute("d", ""); svg.querySelector(".here").setAttribute("cy", -20);
      text.textContent = caption(s);
    });
    more.offsetHeight;                                          // so that it unfolds instead of popping open
    li.classList.add("on");
    li.querySelector(".open").setAttribute("aria-expanded", true);
  }
  function fold(li, now) {
    const more = li.querySelector(".more");
    li.classList.remove("on");
    li.querySelector(".open").setAttribute("aria-expanded", false);
    if (now) more.remove();
    else setTimeout(() => { if (!li.classList.contains("on")) more.remove(); }, 250);
  }
  $("#songs").addEventListener("click", (e) => {
    const b = e.target.closest(".open");
    if (!b) return;
    const li = b.closest(".song"), id = Number(li.dataset.id);
    if (opened === id) { opened = null; return fold(li); }
    const old = $(".song.on"), top = li.getBoundingClientRect().top;
    opened = id;
    if (old) {                                                  // the earlier one closes; at once if it's above, so this song stays put
      const above = old.compareDocumentPosition(li) & Node.DOCUMENT_POSITION_FOLLOWING;
      fold(old, above);
      if (above) scrollBy(0, li.getBoundingClientRect().top - top);
    }
    expand(li);
    setTimeout(() => { if (li.classList.contains("on")) li.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, 250);   // the whole chart in view
  });
  let width = innerWidth;
  addEventListener("resize", () => {
    if (innerWidth === width) return;                           // a phone's address bar only changes the height
    width = innerWidth;
    document.querySelectorAll(".song.on").forEach(expand);
  });

  // ---------------------------------------------------------------- the page
  const rows = () => document.querySelectorAll(".song");
  const options = (list, on) => list.map((y) => `<option value="${y}"${y === on ? " selected" : ""}>${y}</option>`).join("");
  function draw() {
    const yi = T.years.indexOf(year), ci = since === null ? -1 : T.years.indexOf(since);
    $("#year").innerHTML = options(T.years.slice().reverse(), year);
    $("#cmp").innerHTML = options(T.years.slice(0, yi).reverse(), since) + `<option value="none"${since === null ? " selected" : ""}>Off</option>`;
    $("#cmp").disabled = yi === 0;                              // the first edition has nothing before it
    const ids = [...T.byYear[yi]].filter((id) => id >= 0);
    // In groups of 50: the browser skips whole groups that are off screen (glass.css). Per row that was 4 times slower.
    let html = "";
    for (let i = 0; i < ids.length; i += 50) html += `<ol class="group" start="${i + 1}">${ids.slice(i, i + 50).map((id) => row(id, yi, ci)).join("")}</ol>`;
    $("#songs").innerHTML = html;
    const open = opened !== null && $(`.song[data-id="${opened}"]`);
    if (open) expand(open);
    document.title = `Top 2000 of ${year} · Scrobble Studio`;
    const u = new URL(location.href);
    year === T.years.at(-1) ? u.searchParams.delete("year") : u.searchParams.set("year", year);
    since === before(year) ? u.searchParams.delete("since") : u.searchParams.set("since", since ?? "none");
    history.replaceState(null, "", u);
  }
  $("#year").addEventListener("change", (e) => {
    const usual = since === before(year);
    year = Number(e.target.value);
    // Changes stay "since the edition before", unless you chose another one that still comes earlier (or Off).
    if (usual || (since !== null && since >= year)) since = before(year);
    opened = null;
    draw();
    scrollTo(0, 0);
  });
  // Change the list but stay at the same song.
  function inPlace(change) {
    const line = $("#bar").getBoundingClientRect().bottom;
    const i = scrollY > 0 ? [...rows()].findIndex((li) => li.getBoundingClientRect().bottom > line) : -1;
    const top = i >= 0 ? rows()[i].getBoundingClientRect().top : 0;
    change();
    if (i < 0) return;
    // Groups off screen have a guessed height until they're shown, so put the song back until it stays there.
    let at = scrollY;
    const settle = (left) => {
      if (Math.abs(scrollY - at) > 2) return;                   // you scrolled on yourself
      const off = rows()[i].getBoundingClientRect().top - top;
      if (Math.abs(off) >= 1) scrollBy(0, off);
      at = scrollY;
      if (left) requestAnimationFrame(() => settle(left - 1));
    };
    settle(3);
  }
  $("#cmp").addEventListener("change", (e) => {
    since = e.target.value === "none" ? null : Number(e.target.value);
    inPlace(draw);
  });

  // The labels: only icons, or with their names. Remembered on this device.
  const NAMES = "t2k-label-names";
  function named(on) {
    $("#songs").classList.toggle("named", on);
    $("#names").setAttribute("aria-pressed", on);
  }
  named(localStorage.getItem(NAMES) === "1");
  $("#names").addEventListener("click", () => {
    const on = !$("#songs").classList.contains("named");
    localStorage.setItem(NAMES, on ? "1" : "0");
    inPlace(() => named(on));
  });

  // Tap a label: what it means.
  let tipTimer;
  $("#songs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-label]");
    if (!b) return;
    const [name, text] = LABEL[b.dataset.label];
    $("#tip").innerHTML = `<b>${name}</b> ${text.replace("the edition before", before(year))}`;   // say which: it may not be "Change since"
    $("#tip").hidden = false;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => ($("#tip").hidden = true), 3500);
  });

  // ---------------------------------------------------------------- the lens: light bends at the rim of the bar
  // A picture the size of the bar says per pixel how far to shift what's behind it (red = sideways, green = up/down;
  // 128 = not at all): nothing in the middle, more and more towards the rounded edge. Only Chrome can use an SVG
  // filter on a backdrop; elsewhere the bar is plain frosted glass.
  const bar = $("#bar"), RIM = 22;
  function lens() {
    const w = Math.round(bar.offsetWidth), h = Math.round(bar.offsetHeight), r = Math.min(h / 2, parseFloat(getComputedStyle(bar).borderTopLeftRadius) || 0);
    if (!w || !h) return;
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"), img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      const inside = -(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r);   // distance to the edge
      let nx = 0, ny = 0;                                       // which way is out
      if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); nx = qx / l; ny = qy / l; } else if (qx > qy) nx = 1; else ny = 1;
      const k = inside < RIM ? (1 - Math.max(0, inside) / RIM) ** 2 : 0, i = (y * w + x) * 4;
      img.data[i] = 128 - Math.sign(px) * nx * k * 127; img.data[i + 1] = 128 - Math.sign(py) * ny * k * 127;
      img.data[i + 2] = 128; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    for (const el of [$("#lens"), $("#lensMap")]) { el.setAttribute("width", w); el.setAttribute("height", h); }
    $("#lensMap").setAttribute("href", c.toDataURL());
    bar.classList.add("lens");
  }
  if (navigator.userAgentData?.brands.some((b) => b.brand === "Chromium")) new ResizeObserver(lens).observe(bar);

  // ---------------------------------------------------------------- start
  (async () => {
    await Engine.t2k.ready();
    T = Engine.t2k.data();
    if (!T) {
      $("#problem").textContent = "The Top 2000 lists didn't load. Check your connection and reload the page.";
      $("#problem").hidden = false; bar.hidden = true;
      return;
    }
    const q = new URLSearchParams(location.search), y = Number(q.get("year")), c = Number(q.get("since"));
    year = T.years.includes(y) ? y : T.years.at(-1);
    since = q.get("since") === "none" ? null : T.years.includes(c) && c < year ? c : before(year);
    draw();
  })();
})();
