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
    return `<li class="song"><span class="pos">${s.p[yi]}</span>
      <div class="what"><h2>${esc(s.t)}</h2><p>${esc(s.a)}${s.y ? ` <span class="rel">${s.y}</span>` : ""}</p>${labels.length
        ? `<div class="labels">${labels.map((k) => `<button type="button" class="label" data-label="${k}" title="${LABEL[k][0]}">${NUM[k] ? `<span class="num" aria-hidden="true">${NUM[k]}</span>` : ""}${icon(LABEL[k][2])}<span class="name">${LABEL[k][0]}</span></button>`).join("")}</div>` : ""}</div>
      ${c.html}</li>`;
  }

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
    $("#sub").textContent = `The ${year} edition of NPO Radio 2's list${since === null ? "" : `, with every move since ${since}`}.`;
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
