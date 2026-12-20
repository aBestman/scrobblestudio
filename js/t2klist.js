// The Top 2000 list in the new look (top2000.html): one edition, all 2000 songs, with the change since another edition.
// The lists and the labels come from engine-top2000.js (Engine.t2k); your scrobbles aren't needed, so it opens fast.
// Tap a song for its chart, then its artist for all the artist's songs in that edition.
// Two lists in the same format, each with its own edition, search and place: the Top 2000 and your own (see "two lists").
// Address: top2000.html?list=own&year=2025&since=2020&artist=queen (since=none: no changes shown); only=queen, song=12, released=1975, voter=Ab (initials) or label=record: what you searched; list=you or list=story: the other tabs (js/t2kyou.js). Nothing = Story if you have an own list.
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

  let T = null, year = null, since = null, artist = null, filter = null;      // since: an edition before `year`, or null = no changes; artist: key or null = the whole list;
                                                                // filter: { artist: key } or { song: id } chosen in the search box, { released: year }, { voter: name } or { label: key }, or null
  let perArtist = null, home = null;                            // see songsOf() and leave()
  let kind = "t2k";                                             // which of the two lists; `kept` has what was on screen of the other (see "two lists")
  const kept = {};
  const before = (y) => T.years[T.years.indexOf(y) - 1] ?? null;

  // ---------------------------------------------------------------- one song
  function change(s, yi, ci, years = T.years) {
    if (ci < 0) return { html: "" };
    const now = s.p[yi], was = s.p[ci], from = years[ci];
    if (!now) return { type: "out", html: `<span class="chg word gone" title="#${was} in ${from}">Out</span>` };
    if (!was) {
      const known = s.p.slice(0, ci).some(Boolean);
      return { type: known ? "back" : "new", html: `<span class="chg word" title="${known ? `Not in ${from}, but in an earlier edition` : `Not in any edition up to ${from}`}">${known ? "Back" : "New"}</span>` };
    }
    const n = was - now;
    if (!n) return { html: `<span class="chg same" title="Same place as in ${from}"><span class="sr">same place</span></span>` };
    return { html: `<span class="chg ${n > 0 ? "up" : "down"}" title="#${was} in ${from}"><span class="sr">${n > 0 ? "up" : "down"}</span>${fmt(Math.abs(n))}</span>` };
  }
  // A song that isn't in this edition: the last edition it was in, or (for an older edition) the first one later on.
  function elsewhere(s, yi) {
    let i = yi - 1;
    while (i >= 0 && !s.p[i]) i--;
    const later = i < 0;
    if (later) for (i = yi + 1; !s.p[i]; ) i++;
    return { i, later, year: T.years[i], pos: s.p[i] };
  }
  // Who of your own list voted for this song, as circles with the number of votes each gave it. Shown with the chart; in the Top 2000 the colour of the row says there are any.
  const votersOf = (id) => (kind === "own" ? T.songs[id].by : kept.own?.T.voters.get(id)) || null;
  const circles = (id) => {
    const v = votersOf(id);
    return v ? `<div class="dots">${v.map((p) => `<button type="button" class="dot" style="--c:${p.color}" ${voter(p)}>${esc(p.initials)}<sup>${p.years.length}</sup></button>`).join("")}</div>` : "";
  };
  // The same in your own list: in every row, in place of the labels and in their style.
  const badges = (id) => {
    const v = votersOf(id);
    return `<div class="dots plain">${v.map((p) => `<button type="button" class="label" ${voter(p)}><span class="num">${esc(p.initials)}</span><sup>${p.years.length}</sup></button>`).join("")}</div>`;
  };
  // Tap one: only the songs this person voted for; tap it again: the whole list.
  const voter = (p) => `data-voter="${esc(p.name)}" aria-pressed="${filter?.voter === p.name}" title="${esc(`${p.name}: ${p.years.join(", ")}`)}" aria-label="${esc(`${p.name}, voted in ${p.years.join(" and ")}: show only their votes`)}"`;
  const releasedIn = (y) => T.songs.filter((s) => s && s.y === y);
  const votedBy = (name) => T.songs.filter((s) => s && votersOf(s.id)?.some((p) => p.name === name));
  // Your own list: where the song is in the Top 2000 of that year, or null.
  const there = (s, yi) => {
    if (kind !== "own" || !s.real) return null;
    const R = kept.t2k.T, i = R.years.indexOf(T.years[yi]);
    return i >= 0 && s.real.p[i] ? { id: s.real.id, year: R.years[i], pos: s.real.p[i] } : null;
  };
  // And how it moved there between the same two editions ("" when it was in neither).
  const moved = (s, yi, ci) => {
    if (kind !== "own" || !s.real || ci < 0) return "";
    const years = kept.t2k.T.years, i = years.indexOf(T.years[yi]), j = years.indexOf(T.years[ci]);
    return i >= 0 && j >= 0 && (s.real.p[i] || s.real.p[j]) ? `<span class="nlchg"><span class="sr">In the Top 2000: </span>${change(s.real, i, j, years).html}</span>` : "";
  };
  function absent(id, yi) {
    const s = T.songs[id], e = elsewhere(s, yi);
    return `<li class="song absent${kind === "t2k" && votersOf(id) ? " voted" : ""}" data-id="${id}"><span class="pos">–</span>
      <div class="what"><h2><button type="button" class="open" aria-expanded="false">${esc(s.t)}</button></h2><p><span class="who">${esc(s.a)}</span>${s.y ? ` <span class="rel">${s.y}</span>` : ""}</p>
      <div class="note"><b>${e.later ? `Not yet in the ${T.years[yi]} list` : `No longer in the ${T.years[yi]} list`}</b>
        <button type="button" class="go" data-go="${e.year}">${e.later ? "First" : "Last"} in ${e.year} at #${fmt(e.pos)}</button></div>${kind === "own" ? badges(id) : ""}</div></li>`;
  }
  function row(id, yi, ci) {
    const s = T.songs[id], c = change(s, yi, ci);
    // "New" / "Back" in the change column already says it, unless you compare with an older edition.
    const said = ci === yi - 1 ? [c.type] : [];
    const nl = there(s, yi), m = moved(s, yi, ci);
    const labels = kind === "own" ? [] : Engine.t2k.labels(s, yi, T).filter((k) => LABEL[k] && !said.includes(k));
    return `<li class="song${s.p[yi] ? "" : " out"}${kind === "t2k" && votersOf(id) ? " voted" : ""}" data-id="${id}"><span class="pos">${s.p[yi] || s.p[ci]}${nl ? `<button type="button" class="nl" data-top="${nl.id}" tabindex="-1" title="#${fmt(nl.pos)} in the Top 2000 of ${nl.year}" aria-label="Number ${nl.pos} in the Top 2000 of ${nl.year}: go there">${fmt(nl.pos)}</button>` : ""}</span>
      <div class="what"><h2><button type="button" class="open" aria-expanded="false">${esc(s.t)}</button></h2><p><span class="who">${esc(s.a)}</span>${s.y ? ` <span class="rel">${s.y}</span>` : ""}</p>${labels.length
        ? `<div class="labels">${labels.map((k) => `<button type="button" class="label" data-label="${k}" title="${LABEL[k][0]}">${NUM[k] ? `<span class="num" aria-hidden="true">${NUM[k]}</span>` : ""}${icon(LABEL[k][2])}<span class="name">${LABEL[k][0]}</span></button>`).join("")}</div>` : ""}${kind === "own" ? badges(id) : ""}</div>
      ${m ? `<span class="chgs">${c.html}${m}</span>` : c.html}</li>`;
  }

  // ---------------------------------------------------------------- a song opened: its position in every edition
  let opened = null;                                            // song id; one at a time
  const H = 190, TOP = 36, LOW = 138, AXIS = 164, SIDE = 12;    // the chart's height, the band of the line, the axis, the margin
  // Highest position on top, so up is better. A year without the song breaks the line.
  function chart(s, w) {
    const n = T.years.length, x = (i) => SIDE + (i / Math.max(n - 1, 1)) * (w - 2 * SIDE);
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
      <path class="release" d="M${edge} ${TOP - 8}V${AXIS}"/>` : "";
    const ticks = [...new Set([0, 1, 2, 3].map((k) => Math.round((k / 3) * (n - 1))))], end = ticks.length - 1;
    return `<svg viewBox="0 0 ${w} ${H}" role="img" aria-label="${out > 0 ? `Released in ${s.y}. ` : ""}${esc(inList.map((i) => `${T.years[i]}: ${s.p[i]}`).join(", "))}">
      ${closed}<path class="axis" d="M${SIDE} ${AXIS}H${w - SIDE}"/>${ticks.map((i, k) => `<text x="${k === 0 ? 2 : k === end ? w - 2 : x(i)}" y="${AXIS + 19}" text-anchor="${k === 0 ? "start" : k === end ? "end" : "middle"}">${T.years[i]}</text>`).join("")}
      <path class="cross" d=""/><path class="line" d="${d}"/>${alone}${worst > best ? mark(worst, "worst", 21) : ""}${mark(best, "best", -13)}<circle class="here" r="5" cy="-20"/></svg>`;
  }
  const caption = (s) => `Position in each edition${T.years.indexOf(s.y) > 0 ? ` · released in ${s.y}` : ""}`;
  function expand(li) {
    const s = T.songs[li.dataset.id];
    let more = li.querySelector(".more");
    if (!more) {
      li.insertAdjacentHTML("beforeend", `<div class="more"><div>${kind === "own" ? "" : circles(s.id)}<p>${caption(s)}</p><div class="plot"></div></div></div>`);
      more = li.querySelector(".more");
    }
    const plot = more.querySelector(".plot"), w = Math.round(plot.clientWidth);
    plot.innerHTML = chart(s, w);
    const svg = plot.firstChild, text = more.querySelector("p");
    const point = (e) => {                                      // slide over the chart to read each edition
      const n = T.years.length, i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - svg.getBoundingClientRect().left - SIDE) / (w - 2 * SIDE)) * (n - 1))));
      const p = s.p[i], x = SIDE + (i / Math.max(n - 1, 1)) * (w - 2 * SIDE), all = s.p.filter(Boolean), best = Math.min(...all);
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
    // The artist becomes a bubble you can tap; a duet gets one for each. Not for the artist you're already looking at.
    const keys = Engine.t2k.who(s.a), names = Engine.t2k.artists(T);
    if (keys.some((k) => k !== artist)) li.querySelector(".who").innerHTML = keys.map((k) => (k === artist ? `<span>${esc(names.get(k).name)}</span>`
      : `<button type="button" class="bubble" data-artist="${esc(k)}">${esc(keys.length > 1 ? names.get(k).name : s.a)}</button>`)).join(" ");
    li.querySelector(".play")?.remove();                        // opened already: the window got another width
    li.querySelector(".who").insertAdjacentHTML("afterbegin", `<button type="button" class="play" data-play aria-label="Play ${esc(s.t)} on Spotify" title="Play on Spotify"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v10l8-5z"/></svg></button>`);
    more.offsetHeight;                                          // so that it unfolds instead of popping open
    li.classList.add("on");
    li.querySelector(".nl")?.removeAttribute("tabindex");
    li.querySelector(".open").setAttribute("aria-expanded", true);
  }
  function fold(li, now) {
    const more = li.querySelector(".more");
    li.classList.remove("on");
    li.querySelector(".nl")?.setAttribute("tabindex", -1);
    li.querySelector(".open").setAttribute("aria-expanded", false);
    li.querySelector(".who").textContent = T.songs[li.dataset.id].a;
    if (now) more.remove();
    else setTimeout(() => { if (!li.classList.contains("on")) more.remove(); }, 250);
  }
  $("#songs").addEventListener("click", (e) => {
    const go = e.target.closest("[data-go]");
    if (go) return goTo(Number(go.closest(".song").dataset.id), Number(go.dataset.go));
    const nl = e.target.closest("[data-top]");
    if (nl) return jump(Number(nl.dataset.top), nl.closest(".song"));
    const v = e.target.closest("[data-voter]");
    if (v) return showVoter(v.dataset.voter, v.closest(".song"));
    const play = e.target.closest("[data-play]");
    if (play) return T2kLink.play(T.songs[play.closest(".song").dataset.id], play);
    const who = e.target.closest("[data-artist]");
    if (who) return openArtist(who.dataset.artist, who.closest(".song"));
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
    T2kLink.opened(T.songs[id], li.querySelector(".play"));
    setTimeout(() => { if (li.classList.contains("on")) li.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, 250);   // the whole chart in view
  });
  let width = innerWidth;
  addEventListener("resize", () => {
    if (innerWidth === width) return;                           // a phone's address bar only changes the height
    width = innerWidth;
    document.querySelectorAll(".song.on").forEach(expand);
    if (artist) drawArtist();
  });

  // ---------------------------------------------------------------- one artist: all songs in this edition as bars
  // Highest position first, higher bar = higher position. Red = this edition; green = won since the other
  // edition, light red = lost (the colours of the arrows); grey = out of the list: those come last. A star = new, an open star = back.
  function songsOf(key) {                                       // artist key -> songs (made once; the search asks often)
    if (!perArtist) {
      perArtist = new Map();
      for (const s of T.songs) for (const k of Engine.t2k.who(s.a)) perArtist.has(k) ? perArtist.get(k).push(s) : perArtist.set(k, [s]);
    }
    return perArtist.get(key) || [];
  }
  const mine = () => {                                          // { now: ids in this edition, gone: ids that were in the other one }
    const yi = T.years.indexOf(year), ci = since === null ? -1 : T.years.indexOf(since);
    const all = songsOf(artist);
    return { yi, ci, now: all.filter((s) => s.p[yi]).sort((a, b) => a.p[yi] - b.p[yi]).map((s) => s.id),
      gone: ci < 0 ? [] : all.filter((s) => !s.p[yi] && s.p[ci]).sort((a, b) => a.p[ci] - b.p[ci]).map((s) => s.id) };
  };
  const STAR = "M0-6 1.8-1.9 6.2-1.5 2.9 1.4 3.9 5.7 0 3.4-3.9 5.7-2.9 1.4-6.2-1.5-1.8-1.9z";
  function drawArtist() {
    const { yi, ci, now, gone } = mine(), box = $("#artist");
    const plural = (n) => `${n} ${n === 1 ? "song" : "songs"}`;
    const types = now.map((id) => change(T.songs[id], yi, ci).type);
    const count = (t) => types.filter((x) => x === t).length;
    const summary = [`<b>${now.length ? plural(now.length) : "No songs"}</b> in ${year}`, count("new") && `${count("new")} new`, count("back") && `${count("back")} back`, gone.length && `${gone.length} out`].filter(Boolean).join(" · ");
    box.innerHTML = `<p class="read">${summary}</p><div class="plot"></div><ul class="key"></ul>`;
    if (!now.length && !gone.length) return;
    const w = Math.round(box.querySelector(".plot").clientWidth), H = 284, TOP = 22, BOT = 254, LEFT = 44;
    const y = (p) => BOT - ((T.size + 1 - p) / T.size) * (BOT - TOP);
    const gap = [10, 20, 50, 100, 200, 500].find((g) => T.size / g <= 4) || 1000, lines = [1];   // 1, 500, 1000, … 2000
    for (let p = gap; p <= T.size; p += gap) lines.push(p);
    const split = now.length && gone.length ? 1 : 0;            // an empty place before the songs that are out
    const step = Math.min(34, (w - LEFT) / (now.length + split + gone.length)), bw = step - Math.max(1.5, Math.min(6, step * 0.2));
    const rect = (cls, from, to, x) => (to - from > 0.2 ? `<rect class="${cls}" x="${x.toFixed(1)}" y="${from.toFixed(1)}" width="${bw.toFixed(1)}" height="${(to - from).toFixed(1)}"/>` : "");
    const seen = new Set(), bars = [...now, ...gone].map((id, i) => {
      const s = T.songs[id], p = s.p[yi], was = ci >= 0 ? s.p[ci] : null, x = LEFT + (i + (p ? 0 : split)) * step + (step - bw) / 2;
      let g;
      if (!p) { seen.add("was"); g = rect("was", y(was), BOT, x); }
      else if (!was) {
        g = rect("bar-now", y(p), BOT, x);
        if (ci >= 0) { seen.add(types[i]); g += `<path class="star ${types[i]}" d="${STAR}" transform="translate(${(x + bw / 2).toFixed(1)} ${(y(p) - 10).toFixed(1)}) scale(${Math.min(1, Math.max(0.75, step / 13)).toFixed(2)})"/>`; }
      } else if (was > p) { seen.add("won"); g = rect("bar-now", y(was), BOT, x) + rect("won", y(p), y(was), x); }
      else { if (was < p) seen.add("lost"); g = rect("bar-now", y(p), BOT, x) + rect("lost", y(was), y(p), x); }
      return `<g data-id="${id}" data-x="${x + bw / 2}">${g}</g>`;
    });
    const gx = LEFT + (now.length + split) * step;              // where the songs that are out begin
    box.querySelector(".plot").innerHTML = `<svg viewBox="0 0 ${w} ${H}" style="height:${H}px" role="img" aria-label="Positions in ${year}, highest first; the same songs are listed below">
      ${lines.map((p) => `<path class="axis" d="M${LEFT} ${y(p).toFixed(1)}H${w}"/><text x="${LEFT - 8}" y="${(y(p) + 4.5).toFixed(1)}" text-anchor="end">${p}</text>`).join("")}
      ${bars.join("")}${gone.length ? `<text x="${Math.min(gx + (gone.length * step) / 2, w - 13)}" y="${BOT + 20}" text-anchor="middle">Out</text>` : ""}</svg>`;
    const sw = (c) => `<i class="${c}"></i>`, st = (c) => `<svg viewBox="-8 -8 16 16"><path class="star ${c}" d="${STAR}"/></svg>`;
    box.querySelector(".key").innerHTML = [now.length && [sw("bar-now"), `Position in ${year}`], seen.has("won") && [sw("won"), `Won since ${since}`], seen.has("lost") && [sw("lost"), `Lost since ${since}`], seen.has("was") && [sw("was"), `Out since ${since}`],
      seen.has("new") && [st("new"), "New"], seen.has("back") && [st("back"), "Back"]].filter(Boolean).map(([i, t]) => `<li>${i}${t}</li>`).join("");
    // Slide: which song is this? Click or tap: to that song in the list.
    const svg = box.querySelector(".plot svg"), gs = [...svg.querySelectorAll("g")], read = box.querySelector(".read");
    const spot = (e) => ((e.clientX - svg.getBoundingClientRect().left) * w) / svg.clientWidth;
    const nearest = (at) => gs.reduce((a, b) => (Math.abs(b.dataset.x - at) < Math.abs(a.dataset.x - at) ? b : a));
    let down = 0;
    const point = (e) => {
      if (e.type === "pointerdown") down = e.clientX;
      const g = nearest(spot(e)), s = T.songs[g.dataset.id];
      gs.forEach((o) => o.classList.toggle("lit", o === g));
      svg.classList.add("pick1");
      read.innerHTML = `<b>${s.p[yi] ? `#${fmt(s.p[yi])}` : `#${fmt(s.p[ci])} in ${since}`}</b><span class="name">${esc(s.t)}</span>${change(s, yi, ci).html}`;
    };
    svg.addEventListener("pointerdown", point);
    svg.addEventListener("pointermove", point);
    svg.addEventListener("click", (e) => {
      const at = spot(e), g = nearest(at);
      if (Math.abs(e.clientX - down) > 8 || Math.abs(g.dataset.x - at) > Math.max(step, 16)) return;   // you were sliding, or beside the bars
      openSong(Number(g.dataset.id));
    });
    svg.addEventListener("pointerleave", (e) => {
      if (e.pointerType !== "mouse") return;
      svg.classList.remove("pick1"); gs.forEach((o) => o.classList.remove("lit")); read.innerHTML = summary;
    });
  }
  // A step you can go back from. The way back leads to the same place in the list, with the same song open.
  // The first row that fits, block by block: measuring all 2,000 rows makes the browser lay out everything it skipped.
  function firstRow(fits) {
    for (const block of $("#songs").children) {
      if (!fits(block.getBoundingClientRect())) continue;
      const li = [...block.querySelectorAll(".song")].find((x) => fits(x.getBoundingClientRect()));
      if (li) return li;
    }
    return null;
  }
  function place(li) {                                          // where you are: the first song in view, and the one that's open
    const line = $("#bar").getBoundingClientRect().bottom;
    li = li || (scrollY > 0 ? firstRow((r) => r.bottom > line) : null);
    return { open: opened, id: li ? Number(li.dataset.id) : null, top: li ? li.getBoundingClientRect().top : 0 };
  }
  function putBack(p) {
    const li = p?.id != null && $(`.song[data-id="${p.id}"]`);
    if (!li) return scrollTo(0, 0);
    scrollBy(0, li.getBoundingClientRect().top - p.top);
    hold(li, p.top);
  }
  function leave(li) {
    const p = place(li);
    if (!artist) home = p;                                      // for the button above an artist, when the browser's own way back is gone
    history.scrollRestoration = "manual";
    history.replaceState({ ...history.state, ...p }, "");
    history.pushState({ inside: true }, "");                    // draw() writes the address
  }
  function openArtist(key, li) {
    leave(li);
    artist = key; opened = null;
    draw();
    scrollTo(0, 0);
  }
  addEventListener("popstate", (e) => {
    if (!T) return;
    const v = asked();
    if (v) { if (!view) keep(); return look(v); }
    if (view) look(null);
    readAddress();
    opened = e.state?.open ?? null;
    draw();
    putBack(e.state);
  });
  $("#back").addEventListener("click", () => {
    if (history.state?.inside) return history.back();
    artist = null; opened = home?.open ?? null;                 // opened by its address, or you've been to the other list
    draw(); putBack(home);
  });

  // ---------------------------------------------------------------- broadcast hours
  // T.hours[year] = { last: "2026-12-31T23", from: [1, 10, …] }: the last hour on air (Dutch time) and the first
  // position of every hour, going back one hour each time. #1 is played last.
  const HOURS = "t2k-hours";
  let timed = localStorage.getItem(HOURS) === "1";
  function hoursOf(y) {
    const h = T.hours[y];
    if (!h) return null;
    const last = new Date(h.last + ":00:00+01:00").getTime(), clock = (t) => new Date(t).toLocaleTimeString("en-GB", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit" });
    return h.from.map((from, i) => {
      const t = last - i * 36e5;
      return { t, from, to: (h.from[i + 1] || 2001) - 1, time: `${clock(t)} – ${clock(t + 36e5)}`,
        day: new Date(t).toLocaleDateString("en-GB", { timeZone: "Europe/Amsterdam", weekday: "long", day: "numeric", month: "long" }) };
    });
  }
  $("#hours").addEventListener("click", () => {
    const known = Object.keys(T.hours).sort();
    if (!hoursOf(year)) return say("No broadcast hours", known.length ? `They're only known from ${known[0]} on.` : `${esc(T.name)} isn't on the radio.`);
    timed = !timed;
    localStorage.setItem(HOURS, timed ? "1" : "0");
    inPlace(draw, timed ? 62 : 14);
  });

  // ---------------------------------------------------------------- live: the hour that's on air now
  // On the DEV address (localhost:8766) it's always Monday 28 December 14:30 of the newest edition with hours when the
  // page opens, unless the real Top 2000 is on; ?now=2026-12-30T08:15 is another moment, ?now=real the real time.
  let shift = 0;
  const clockNow = () => Date.now() + shift;
  function simulate() {
    if (location.hostname !== "localhost" || location.port !== "8766") return;
    const q = new URLSearchParams(location.search).get("now");
    if (q === "real" || (!q && airing())) return;
    const t = new Date(`${q || `${Object.keys(T.hours).sort().at(-1)}-12-28T14:30`}:00+01:00`).getTime();
    if (t) shift = t - Date.now();
  }
  function airing() {                                           // { year, t: start of the hour } or null outside the broadcast
    const now = clockNow();
    for (const y in T.hours) {
      const end = new Date(T.hours[y].last + ":00:00+01:00").getTime() + 36e5, n = T.hours[y].from.length;
      if (now < end && now >= end - n * 36e5) return { year: Number(y), t: end - Math.ceil((end - now) / 36e5) * 36e5 };
    }
    return null;
  }
  function onAir() {                                            // the button and the mark on the hour
    const l = airing(), h = l && $(`.hour[data-t="${l.t}"] > h2`), old = $(".hour > h2.now");
    $("#live").hidden = !l;
    if (old === h) return;
    if (old) { old.classList.remove("now"); old.querySelector("em").remove(); }
    if (h) { h.classList.add("now"); h.insertAdjacentHTML("beforeend", "<em>On air</em>"); }
  }
  setInterval(() => { if (T) onAir(); }, 15000);
  document.addEventListener("visibilitychange", () => { if (T && !document.hidden) onAir(); });
  $("#live").addEventListener("click", () => {
    const l = airing();
    if (!l) return onAir();
    leave();
    if (l.year !== year) setYear(l.year);
    filter = null; artist = null; opened = null; timed = true;
    localStorage.setItem(HOURS, "1");
    draw();
    const hour = $(`.hour[data-t="${l.t}"]`), top = $("#bar").getBoundingClientRect().bottom - 4;   // its heading just under the bar
    scrollBy(0, hour.getBoundingClientRect().top - top);
    hold(hour, top);
  });

  // ---------------------------------------------------------------- back to the top
  addEventListener("scroll", () => { $("#top").hidden = scrollY < innerHeight * 1.5; }, { passive: true });
  $("#top").addEventListener("click", () => scrollTo({ top: 0, behavior: scrollY < innerHeight * 6 ? "smooth" : "auto" }));   // far away: at once

  // ---------------------------------------------------------------- the page
  const rows = () => document.querySelectorAll(".song");
  function draw() {
    const yi = T.years.indexOf(year), ci = since === null ? -1 : T.years.indexOf(since);
    shut();
    $("#year b").textContent = year;
    $("#cmp b").textContent = since ?? "Off";
    $("#cmp").disabled = yi === 0;                              // the first edition has nothing before it
    const a = artist && mine(), f = !a && filter ? found(yi) : null;
    drawSort();
    const ids = a ? a.now : f ? f.now : [...T.byYear[yi]].filter((id) => id >= 0);
    // In groups of 50: the browser skips whole groups that are off screen (glass.css). Per row that was 4 times slower.
    let html = "";
    const blocks = !a && timed && hoursOf(year);
    $("#hours").hidden = Boolean(a);
    $("#hours").setAttribute("aria-pressed", Boolean(blocks));
    $("#hours").classList.toggle("none", !hoursOf(year));
    document.body.classList.toggle("timed", Boolean(blocks));
    if (blocks) {
      for (const h of blocks) {
        const inHour = ids.filter((id) => T.songs[id].p[yi] >= h.from && T.songs[id].p[yi] <= h.to);
        if (inHour.length) html += `<section class="hour" data-t="${h.t}" style="--n:${inHour.length}"><h2><span>${h.day}</span> <b>${h.time}</b></h2><ol class="group">${inHour.map((id) => row(id, yi, ci)).join("")}</ol></section>`;
      }
    } else for (let i = 0; i < ids.length; i += 50) html += `<ol class="group" start="${i + 1}">${ids.slice(i, i + 50).map((id) => row(id, yi, ci)).join("")}</ol>`;
    if (a && a.gone.length) html += `<h2 class="part">Out since ${since}</h2><ol class="group">${a.gone.map((id) => row(id, yi, ci)).join("")}</ol>`;
    if (f && f.not.length) html += `${!("song" in filter) ? `<h2 class="part">Not in the ${year} list <span>${f.not.length}</span></h2>` : ""}<ol class="group">${f.not.map((id) => absent(id, yi)).join("")}</ol>`;
    $("#songs").innerHTML = html;
    onAir();
    $("#found").hidden = !f;
    $("#found").innerHTML = f ? f.head : "";
    document.body.classList.toggle("filtered", Boolean(f));
    $("#search").hidden = Boolean(a);
    $("#q").value = f ? f.name : "";
    $("#clear").hidden = !f;
    const name = a ? Engine.t2k.artists(T).get(artist).name : T.name;
    $("#title").textContent = name;
    $("#title").style.setProperty("--len", Math.max(name.length, 8));   // the list's name fits on one line
    $("#back").textContent = T.name;
    document.body.classList.toggle("one", Boolean(a));
    $("#back").hidden = $("#artist").hidden = !a;
    if (a) drawArtist();
    const open = opened !== null && $(`.song[data-id="${opened}"]`);
    if (open) expand(open);
    document.title = `${a || f ? `${(f || { name }).name} in ${kind === "t2k" ? "the " : ""}${T.name}` : T.name} of ${year} · Scrobble Studio`;
    const u = new URL(location.href);
    u.searchParams.set("list", kind);
    year === T.years.at(-1) ? u.searchParams.delete("year") : u.searchParams.set("year", year);
    since === before(year) ? u.searchParams.delete("since") : u.searchParams.set("since", since ?? "none");
    a ? u.searchParams.set("artist", artist) : u.searchParams.delete("artist");
    filter?.artist ? u.searchParams.set("only", filter.artist) : u.searchParams.delete("only");
    filter && "song" in filter ? u.searchParams.set("song", filter.song) : u.searchParams.delete("song");
    filter?.released ? u.searchParams.set("released", filter.released) : u.searchParams.delete("released");
    filter?.voter ? u.searchParams.set("voter", kept.own.T.people.find((p) => p.name === filter.voter).initials) : u.searchParams.delete("voter");   // no names in the address
    filter?.label ? u.searchParams.set("label", filter.label) : u.searchParams.delete("label");
    history.replaceState(history.state, "", u);
    T2kLink.drawn();
  }
  // The menu under the two year buttons: all editions at a glance, newest first.
  const menu = $("#menu"), veil = $("#veil");
  let asker = null;                                             // the button whose menu is open
  function ask(b) {
    if (asker === b) return shut();
    shut();
    asker = b;
    const own = b.id === "year", list = own ? T.years : T.years.slice(0, T.years.indexOf(year)), on = own ? year : since ?? "none";
    const opt = (v, text) => `<button type="button" role="option" tabindex="-1" data-year="${v}" aria-selected="${v === on}">${text}</button>`;
    menu.innerHTML = list.slice().reverse().map((y) => opt(y, y)).join("") + (own ? "" : opt("none", "Off"));
    menu.classList.toggle("red", own);
    menu.setAttribute("aria-label", own ? "Edition" : "Change since");
    b.setAttribute("aria-expanded", true);
    menu.hidden = veil.hidden = false;
    const r = $("#bar").getBoundingClientRect(), p = b.getBoundingClientRect(), w = Math.min(r.width, 400);
    const left = own ? r.left : Math.max(r.left, Math.min(p.right, r.right) - w);
    Object.assign(menu.style, { width: w + "px", left: left + "px", top: r.bottom + 8 + "px", maxHeight: innerHeight - r.bottom - 20 + "px", transformOrigin: `${p.left + p.width / 2 - left}px 0` });
    (menu.querySelector('[aria-selected="true"]') || menu.firstChild).focus({ preventScroll: true });
  }
  function shut(back) {
    if (!asker) return;
    asker.setAttribute("aria-expanded", false);
    if (back) asker.focus({ preventScroll: true });
    asker = null;
    menu.hidden = veil.hidden = true;
  }
  for (const b of [$("#year"), $("#cmp")]) b.addEventListener("click", () => ask(b));
  veil.addEventListener("click", () => shut());
  addEventListener("scroll", () => shut(), { passive: true });
  addEventListener("resize", () => shut());
  menu.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); return shut(true); }
    if (e.key === "Tab") return shut(true);
    const all = [...menu.children], i = all.indexOf(document.activeElement);
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1, ArrowUp: i - 4, ArrowDown: Math.min(i + 4, all.length - 1), Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    all[to]?.focus();
  });
  menu.addEventListener("click", (e) => {
    const v = e.target.closest("[data-year]")?.dataset.year, b = asker;
    if (!v) return;
    shut(true);
    if (b.id === "cmp") {
      since = v === "none" ? null : Number(v);
      return inPlace(draw);
    }
    if (Number(v) === year) return;
    setYear(Number(v));                                         // changes stay "since the edition before", unless you chose another one that still comes earlier (or Off)
    opened = null;
    draw();
    scrollTo(0, 0);
  });
  // Change the list but stay at the same song.
  function inPlace(change, clear = 0) {                         // clear: put it this far under the bar
    const line = $("#bar").getBoundingClientRect().bottom, edge = line + (document.body.classList.contains("timed") ? 50 : 0);   // an hour's heading covers some too
    const middle = (li) => { const r = li.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
    const i = scrollY > 0 ? [...rows()].findIndex((li) => middle(li) > edge) : -1;   // the first song you see at least half of
    const top = i < 0 ? 0 : clear ? line + clear : rows()[i].getBoundingClientRect().top;
    change();
    if (i >= 0) hold(rows()[i], top);
  }
  // Groups off screen have a guessed height until they're shown, so put the song back until it stays there.
  function hold(li, top) {
    let at = scrollY;
    const settle = (left) => {
      if (Math.abs(scrollY - at) > 2) return;                   // you scrolled on yourself
      const off = li.getBoundingClientRect().top - top;
      if (Math.abs(off) >= 1) scrollBy(0, off);
      at = scrollY;
      if (left) requestAnimationFrame(() => settle(left - 1));
    };
    settle(3);
  }

  // The labels: only icons, or with their names. Tap any label to switch them all; remembered on this device.
  const NAMES = "t2k-label-names";
  $("#songs").classList.toggle("named", localStorage.getItem(NAMES) === "1");

  // ---------------------------------------------------------------- search: artists and songs from every edition
  // An artist filters the list to their songs; a song in this edition is opened in the list; a song that isn't
  // in it is shown on its own, with the edition it was last in.
  const hits = $("#hits"), q = $("#q");
  function found(yi) {
    if ("song" in filter) {
      const s = T.songs[filter.song], on = Boolean(s.p[yi]);
      return { name: s.t, now: on ? [s.id] : [], not: on ? [] : [s.id], head: "" };
    }
    const all = filter.voter ? votedBy(filter.voter) : filter.released ? releasedIn(filter.released) : filter.label ? labelled(yi).get(filter.label) || [] : songsOf(filter.artist);
    const name = filter.voter ? `${filter.voter}'s votes` : filter.released ? `Released in ${filter.released}` : filter.label ? LABEL[filter.label][0] : Engine.t2k.artists(T).get(filter.artist).name;
    const now = all.filter((s) => s.p[yi]).sort((a, b) => a.p[yi] - b.p[yi]).map((s) => s.id);
    // The most recent first; songs that only come later (older editions) at the end.
    const not = all.filter((s) => !s.p[yi]).map((s) => ({ s, e: elsewhere(s, yi) }))
      .sort((a, b) => a.e.later - b.e.later || (a.e.later ? a.e.i - b.e.i : b.e.i - a.e.i) || a.e.pos - b.e.pos);
    let line = `<p><b>${now.length} ${now.length === 1 ? "song" : "songs"}</b> in ${year}</p>`;
    if (filter.label) line += `<p>${explain(filter.label)}</p>`;
    else if (!now.length) {
      const e = not[0].e, n = all.filter((s) => s.p[e.i]).length;
      line = `<div class="note"><b>${e.later ? "Not yet" : "No longer"} in the ${year} list</b>
        <button type="button" class="go" data-edition="${e.year}">${e.later ? "First" : "Last"} in ${e.year} with ${n} ${n === 1 ? "song" : "songs"}</button></div>`;
    }
    return { name, now, not: not.map((x) => x.s.id), head: `<div><h1>${esc(name)}</h1>${line}</div>${now.length && filter.artist ? `<button type="button" class="chart" id="toChart">Chart</button>` : ""}` };
  }
  // The badges as a filter: all of them under the search box (the button next to it), with how many songs of this edition have each.
  // Your own list: its voters first (their badges are in the list), then the badges.
  let sorting = false, counted = null, sortRoom = 0;
  const explain = (k) => LABEL[k][1].replace("the edition before", before(year) ?? "$&").replace("the Top 2000", kind === "t2k" ? "$&" : esc(T.name)).replace("250", T.jump);
  function labelled(yi) {                                       // label -> its songs in this edition, by position
    if (counted?.T !== T || counted.yi !== yi) {
      const by = new Map(Object.keys(LABEL).map((k) => [k, []]));
      for (const id of T.byYear[yi]) if (id >= 0) for (const k of Engine.t2k.labels(T.songs[id], yi, T)) by.get(k)?.push(T.songs[id]);
      counted = { T, yi, by };
    }
    return counted.by;
  }
  // Which buttons share a line: as few lines as possible, then evenly filled, then as close to their own order as possible.
  function pack(wide, room, gap) {                              // widths -> lines of indexes; tries every combination (12 buttons: some 4000)
    const all = (1 << wide.length) - 1, best = [[0, 0, 0]];     // set of buttons -> [lines, cost, the line with its first button]
    for (let set = 1; set <= all; set++) {
      const first = set & -set, rest = set ^ first;
      for (let more = rest; ; more = (more - 1) & rest) {
        const line = first | more, was = best[set ^ line];
        let w = -gap, n = 0, last = 0;
        for (let i = 0; i < wide.length; i++) if (line >> i & 1) { w += wide[i] + gap; n++; last = i; }
        if (w <= room || n === 1) {
          const jumps = last - (31 - Math.clz32(first)) + 1 - n, cost = was[1] + ((room - w) / room) ** 2 + jumps * .004;
          if (!best[set] || was[0] + 1 < best[set][0] || (was[0] + 1 === best[set][0] && cost < best[set][1])) best[set] = [was[0] + 1, cost, line];
        }
        if (!more) break;
      }
    }
    const lines = [];
    for (let set = all; set; set ^= best[set][2]) lines.push(wide.map((_, i) => i).filter((i) => best[set][2] >> i & 1));
    return lines;
  }
  const packed = new Map();                                     // the same widths again: the same lines
  function drawSort() {
    const box = $("#badges"), open = sorting && !artist, b = $("#sort"), yi = T.years.indexOf(year);
    box.hidden = !open; b.hidden = Boolean(artist);
    b.setAttribute("aria-expanded", open); b.classList.toggle("lit", Boolean(filter?.label || (kind === "own" && filter?.voter)));
    document.body.classList.toggle("own", kind === "own");
    if (!open) return;
    const chip = (data, on, html, title) => `<button type="button" class="badge" ${data} aria-pressed="${on}" title="${esc(title)}">${html}</button>`;
    const who = kind !== "own" ? [] : T.people.map((p) => [p, votedBy(p.name).filter((s) => s.p[yi]).length]).filter((x) => x[1]);
    const names = who.map(([p, n]) => chip(`data-by="${esc(p.name)}"`, filter?.voter === p.name, `${esc(p.name)} <small>${n}</small>`, `${p.name}'s votes`)),
      has = [...labelled(yi)].filter(([, l]) => l.length).map(([k, l]) => chip(`data-has="${k}"`, filter?.label === k, `${NUM[k] ? `<b>${NUM[k]}</b>` : icon(LABEL[k][2])}${LABEL[k][0]} <small>${fmt(l.length)}</small>`, explain(k)));
    const groups = [names, has].filter((g) => g.length), room = sortRoom = box.clientWidth, GAP = 5;
    box.innerHTML = groups.map((g) => `<div class="loose">${g.join("")}</div>`).join("");
    const wides = [...box.children].map((d) => [...d.children].map((c) => Math.ceil(c.getBoundingClientRect().width)));
    box.innerHTML = groups.map((g, i) => {
      const key = `${room}:${wides[i]}`;
      if (!packed.has(key)) packed.set(key, pack(wides[i], room, GAP));
      return packed.get(key).map((line) => `<div>${line.map((n) => g[n]).join("")}</div>`).join("");
    }).join("");
  }
  new ResizeObserver(() => { const w = $("#badges").clientWidth; if (w && w !== sortRoom) drawSort(); }).observe($("#badges"));
  $("#sort").addEventListener("click", () => { const p = place(); sorting = !sorting; drawSort(); putBack(p); });
  $("#badges").addEventListener("click", (e) => {
    const b = e.target.closest(".badge");
    if (!b) return;
    close();
    leave();
    filter = b.getAttribute("aria-pressed") === "true" ? null : b.dataset.has ? { label: b.dataset.has } : { voter: b.dataset.by };
    artist = null; opened = null;
    draw(); scrollTo(0, 0);
  });
  function setYear(y) {
    const usual = since === before(year);
    year = y;
    if (usual || (since !== null && since >= y)) since = before(y);
  }
  function goTo(id, y = year) {                                 // a song in the whole list of an edition, opened
    const from = filter || artist ? null : place();
    leave();
    if (y !== year) setYear(y);
    filter = null; artist = null; opened = id;
    draw();
    glide(id, from);
  }
  // The way to a song: a quick scroll through the list. Far away: only the first and the last few screens of it, with a cut
  // at full speed, so it never takes longer and never draws all 2,000 rows. `from`: the place you were at, or null when
  // you come from another view (then only the arrival). Touching, scrolling or typing stops it.
  let gliding = 0;
  const calm = () => document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (const t of ["pointerdown", "wheel", "keydown"]) addEventListener(t, () => gliding++, { passive: true, capture: true });
  function glide(id, from) {
    if (calm()) return reach(id);
    const li = $(`.song[data-id="${id}"]`), was = from?.id != null && $(`.song[data-id="${from.id}"]`), run = ++gliding;
    was ? scrollBy(0, was.getBoundingClientRect().top - from.top) : scrollTo(0, 0);
    const top = under(), gap = () => li.getBoundingClientRect().top - top, far = innerHeight * 6;
    const d = gap(), way = Math.sign(d), cut = from && Math.abs(d) > 2 * far, span = Math.min(Math.abs(d), from ? 2 * far : far);
    if (span < 2) return reach(id);
    if (!from) scrollBy(0, d - way * span);
    const ms = from ? 320 + 430 * (span / (2 * far)) : 450;
    const ease = from ? (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2) : (t) => 1 - (1 - t) ** 3;
    let begin = null, done = 0;
    const step = (now) => {
      if (run !== gliding || !li.isConnected) return;
      const t = Math.min(1, (now - (begin ??= now)) / ms), e = ease(t);
      if (t === 1) return reach(id);
      if (cut && e < 0.5) { scrollBy(0, way * span * e - done); done = way * span * e; }
      else scrollBy(0, gap() - way * span * (1 - e));
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const under = () => $("#bar").getBoundingClientRect().bottom + (document.body.classList.contains("timed") ? 62 : 14);
  function reach(id) {                                          // scroll to a song, just under the bar
    const li = $(`.song[data-id="${id}"]`), top = under();
    scrollBy(0, li.getBoundingClientRect().top - top);
    hold(li, li.getBoundingClientRect().top > top + 2 ? li.getBoundingClientRect().top : top);
  }
  function openSong(id) {                                       // in the list, or on its own when it isn't in this edition
    if (T.songs[id].p[T.years.indexOf(year)]) return goTo(id);
    leave();
    filter = { song: id }; artist = null; opened = id;
    draw();
    scrollTo(0, 0);
  }
  function choose(el) {
    close();
    q.blur();                                                   // puts the keyboard away
    if (el.dataset.song) return openSong(Number(el.dataset.song));
    leave();
    const { voter, released, key } = el.dataset;
    filter = voter ? { voter } : released ? { released: Number(released) } : { artist: key };
    artist = null; opened = null;
    draw();
    scrollTo(0, 0);
  }
  function showVoter(name, li) {
    leave(li);
    const id = Number(li.dataset.id), off = filter?.voter === name;
    filter = off ? null : { voter: name }; artist = null; opened = null;
    draw();
    off && $(`.song[data-id="${id}"]`) ? reach(id) : scrollTo(0, 0);
  }
  $("#found").addEventListener("click", (e) => {
    if (e.target.closest("#toChart")) return openArtist(filter.artist);
    const b = e.target.closest("[data-edition]");
    if (!b) return;
    leave();
    setYear(Number(b.dataset.edition));
    draw(); scrollTo(0, 0);
  });

  const PERSON = "M8 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 14a5.5 5.5 0 0 1 11 0";
  let at = -1;                                                  // the result chosen with the arrow keys
  // On top who you can choose: the voters of your own list, all of them or the ones you're typing. Digits: release years.
  function chips(text) {
    const t = text.toLowerCase(), chip = (data, on, html) => `<div role="option" class="hit chip${on ? " on" : ""}" ${data}>${html}</div>`;
    const who = (kept.own?.T || (kind === "own" ? T : null))?.people.filter((p) => p.name.toLowerCase().startsWith(t) && votedBy(p.name).length) || [];
    const n = new Map();
    if (/^\d{2,4}$/.test(t)) for (const s of T.songs) {           // 1975, 197 (1970 to 1979) or 75
      if (s?.y && (t.length === 2 ? String(s.y).endsWith(t) : String(s.y).startsWith(t))) n.set(s.y, (n.get(s.y) || 0) + (s.p[T.years.indexOf(year)] ? 1 : 0));
    }
    const group = (title, list) => (list.length ? `<div role="group" aria-label="${title}" class="chips"><h3>${title}</h3>${list.join("")}</div>` : "");
    return group("Voters", who.map((p) => chip(`data-voter="${esc(p.name)}"`, filter?.voter === p.name, esc(p.name))))
      + group("Released in", [...n].sort((a, b) => a[0] - b[0]).map(([y, c]) => chip(`data-released="${y}" aria-label="${y}, ${c} songs in ${year}"`, filter?.released === y, `${y} <small>${c}</small>`)));
  }
  function suggest(all) {                                       // all: nothing typed yet
    const text = all === true ? "" : q.value.trim(), top = chips(text);
    $("#clear").hidden = !q.value;
    if (!text && !top) return close();
    const r = text ? Engine.t2k.suggest(text, T) : { artists: [], songs: [] };
    const yi = T.years.indexOf(year);
    const away = (e) => `<span class="away">${e.later ? "First" : "Last"} in ${e.year}</span>`;
    const artists = r.artists.slice(0, 4).map((a) => {
      const all = songsOf(a.key), n = all.filter((s) => s.p[yi]).length;
      const last = n ? null : all.map((s) => elsewhere(s, yi)).sort((x, y) => x.later - y.later || (x.later ? x.i - y.i : y.i - x.i))[0];
      return `<div role="option" class="hit person${n ? "" : " no"}" data-key="${esc(a.key)}"><span class="ic">${icon(PERSON)}</span><span class="tx"><b>${esc(a.name)}</b><small>${n ? `${n} ${n === 1 ? "song" : "songs"} in ${year}` : `Not in the ${year} list`}</small></span>${last ? away(last) : ""}</div>`;
    });
    const inList = ({ id }) => Boolean(T.songs[id].p[yi]);      // songs that aren't in this edition come last
    const songs = [...r.songs.filter(inList), ...r.songs.filter((x) => !inList(x))].map(({ id }) => {
      const s = T.songs[id], p = s.p[yi];
      return `<div role="option" class="hit${p ? "" : " no"}" data-song="${id}"><span class="ic">${p || "–"}</span><span class="tx"><b>${esc(s.t)}</b><small>${esc(s.a)}</small></span>${p ? "" : away(elsewhere(s, yi))}</div>`;
    });
    hits.innerHTML = top + (artists.length ? `<div role="group" aria-label="Artists"><h3>Artists</h3>${artists.join("")}</div>` : "") + (songs.length ? `<div role="group" aria-label="Songs"><h3>Songs</h3>${songs.join("")}</div>` : "");
    if (!hits.innerHTML) hits.innerHTML = `<p>Nothing found for “${esc(text)}” in any edition.</p>`;
    hits.querySelectorAll(".hit").forEach((h, i) => (h.id = "hit" + i));
    at = -1; q.removeAttribute("aria-activedescendant");
    hits.hidden = false; hits.scrollTop = 0;
    q.setAttribute("aria-expanded", true);
    fit();
  }
  function close() {
    hits.hidden = true; at = -1;
    q.setAttribute("aria-expanded", false); q.removeAttribute("aria-activedescendant");
  }
  // The results end above the phone's keyboard.
  function fit() {
    const v = window.visualViewport;
    hits.style.maxHeight = Math.max(160, (v ? v.offsetTop + v.height : innerHeight) - $("#bar").getBoundingClientRect().bottom - 18) + "px";
  }
  window.visualViewport?.addEventListener("resize", () => { if (!hits.hidden) fit(); });
  q.addEventListener("input", () => suggest());
  q.addEventListener("focus", () => { q.select(); suggest(Boolean(filter)); });
  q.addEventListener("keydown", (e) => {
    const all = [...hits.querySelectorAll(".hit")];
    if (e.key === "Escape") { if (!hits.hidden) { e.preventDefault(); close(); } return; }
    if (hits.hidden || !all.length) return;
    if (e.key === "Enter") { e.preventDefault(); return at < 0 && !q.value ? undefined : choose(all[Math.max(at, 0)]); }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    at = (at + (e.key === "ArrowDown" ? 1 : at < 0 ? 0 : -1) + all.length) % all.length;
    all.forEach((h, i) => { h.classList.toggle("at", i === at); h.setAttribute("aria-selected", i === at); });
    all[at].scrollIntoView({ block: "nearest" });
    q.setAttribute("aria-activedescendant", all[at].id);
  });
  hits.addEventListener("click", (e) => { const h = e.target.closest(".hit"); if (h) choose(h); });
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest("#hits, #search")) close(); });
  $("#clear").addEventListener("click", () => {
    close();
    q.value = ""; $("#clear").hidden = true;
    if (!filter) return q.focus();
    filter = null; opened = null;
    draw(); scrollTo(0, 0);
  });

  // A short message at the bottom.
  let tipTimer;
  function say(name, text) {
    $("#tip").innerHTML = `<b>${name}</b> ${text}`;
    $("#tip").hidden = false;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => ($("#tip").hidden = true), /<a /.test(text) ? 8000 : 3500);
  }
  $("#songs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-label]");
    if (!b) return;
    const [name] = LABEL[b.dataset.label], li = b.closest(".song"), top = li.getBoundingClientRect().top;
    const on = $("#songs").classList.toggle("named");
    localStorage.setItem(NAMES, on ? "1" : "0");
    scrollBy(0, li.getBoundingClientRect().top - top);          // the song you tapped stays where it is
    hold(li, top);
    $("#tip").hidden = true;
    if (on) say(name, explain(b.dataset.label));   // say which: it may not be "Change since"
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
  new ResizeObserver(() => document.documentElement.style.setProperty("--bar", bar.offsetHeight + "px")).observe(bar);   // songs scroll to just under it
  if (navigator.userAgentData?.brands.some((b) => b.brand === "Chromium")) new ResizeObserver(lens).observe(bar);

  // ---------------------------------------------------------------- two lists: the Top 2000 and your own
  // Each keeps its own edition, comparison, search, artist and place. The variables at the top are
  // the list on screen; `kept` has the other one. Switching isn't a step for the back button.
  // Two more tabs aren't lists: "you" and "story" (js/t2kyou.js). `view` is the one on screen, or null; the list you came from
  // waits underneath, with its place in `kept`.
  let busy = false, view = null;
  const ORDER = ["story", "t2k", "own", "you"], VIEWS = ["you", "story"], here = () => view || kind;
  const lists = () => (kind === "own" ? { t2k: kept.t2k.T, own: T } : { t2k: T, own: kept.own?.T });
  function look(v) {                                            // a tab that isn't a list on screen, or (null) back to the lists
    if (view && !v) T2kYou.hide();
    view = v;
    document.body.classList.toggle("view", Boolean(v)); document.body.classList.toggle("tale", v === "story");
    $("#extra").hidden = !v;
    mark();
    if (!v) return;
    T2kYou.show(v, { lists, open: visit, say });
    document.title = `${v === "you" ? "Stats" : "Story"} · Scrobble Studio`;
    history.replaceState(history.state, "", `${location.pathname}?list=${v}`);
    scrollTo(0, 0);
  }
  const tabs = $("#tabs"), page = $("#page"), thumb = $("#thumb");
  const keep = () => { kept[kind] = { T, year, since, artist, filter, opened, perArtist, home, place: place() }; };
  const take = (k) => { kind = k; ({ T, year, since, artist, filter, opened, perArtist, home } = kept[k]); };
  function offer(list) {                                        // there is an own list: show the tabs
    const y = list.years.at(-1);
    kept.own = { T: list, year: y, since: list.years.at(-2) ?? null, artist: null, filter: null, opened: null, perArtist: null, home: null, place: null };
    $("#ownName").textContent = list.name;
    kept.t2k = { T };
    tabs.hidden = false;
    document.body.classList.add("two");
  }
  // Another own list than the one that's there (settings): it comes on screen, unless it's the first one, still loading.
  // In Stats or Story you stay there, with the new list.
  async function replace(list, first) {
    const was = kind === "own", at = was || view ? kept.t2k.place : null;
    if (was) take("t2k");
    if (filter?.voter) filter = null;
    offer(list);
    if (view) {
      keep(); kept.t2k.place = at;
      if (was) take("own");
      look(view);
      return T2kLink.rematch();
    }
    if (was) {
      keep(); kept.t2k.place = at; take("own");
      history.replaceState({}, "");
      draw(); mark(); scrollTo(0, 0);
    } else {
      inPlace(draw); mark();
      if (first !== true) await slide("own");
    }
    T2kLink.rematch();
  }
  async function visit(k, id) {                                 // a song in one of the lists, from the Spotify pill
    if (busy) return;
    if (view) {                                                 // a step: back leads to this tab again
      const L = lists()[k], p = L.songs[id].p, y = (k === kind ? year : kept[k].year) ?? L.years.at(-1);
      history.pushState({ inside: true }, "");
      return slide(k, 0, { id, year: p[L.years.indexOf(y)] ? y : L.years[p.findLastIndex(Boolean)] });
    }
    const li = k === kind && opened === id && $(`.song.on[data-id="${id}"]`);
    if (li) {                                                   // open already: closes again, or back to it when it's off screen
      const r = li.getBoundingClientRect();
      if (r.bottom < $("#bar").getBoundingClientRect().bottom || r.top > innerHeight - 80) return glide(id, place());
      opened = null;
      return fold(li);
    }
    if (k !== kind) await slide(k);
    openSong(id);
  }
  function mark() {
    for (const b of tabs.querySelectorAll("button")) b.setAttribute("aria-selected", b.dataset.list === here());
    thumb.style.translate = `${ORDER.indexOf(here()) * 100}%`;
  }
  function swap(k, to) {                                        // to: a song in the other list, or nothing = where you were
    close(); $("#tip").hidden = true;
    if (!view) keep();
    history.scrollRestoration = "manual";
    if (VIEWS.includes(k)) { history.replaceState({}, ""); return look(k); }
    if (view) look(null);
    take(k);
    if (to) {
      if (to.year !== year) setYear(to.year);
      filter = null; artist = null; opened = to.id;
    } else history.replaceState({}, "");
    draw(); mark();
    to && calm() ? reach(to.id) : putBack(kept[k].place);      // to a song: slide() scrolls there
  }
  // The old list slides out, the new one in. `from`: how far your finger already moved it.
  // A tab tapped while one is still sliding comes right after it.
  let next = null;
  async function slide(k, from = 0, to = null) {
    if (busy) { if (!to) next = k; return; }
    if (k === here()) return;
    if (document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) { page.style.translate = ""; return swap(k, to); }
    busy = true;
    const way = ORDER.indexOf(k) > ORDER.indexOf(here()) ? -1 : 1, w = innerWidth;
    thumb.style.transition = "";
    thumb.style.translate = `${ORDER.indexOf(k) * 100}%`;
    try {
      await page.animate({ translate: [`${from}px`, `${way * w}px`] }, { duration: 150, easing: "ease-in", fill: "forwards" }).finished;
    } catch {}
    page.style.translate = `${-way * w}px`;
    page.getAnimations().forEach((a) => a.cancel());
    swap(k, to);
    const last = page.animate({ translate: [`${-way * w}px`, "0px"] }, { duration: 210, easing: "cubic-bezier(.2, .7, .3, 1)" });
    page.style.translate = "";
    try { await last.finished; } catch {}
    busy = false;
    if (next) { const n = next; next = null; return slide(n); }
    if (to) glide(to.id, place());
  }
  function jump(id, li) {                                       // from your own list to the same song in the Top 2000; back leads back here
    if (busy) return;
    const to = { id, year };
    leave(li);
    slide("t2k", 0, to);
  }
  tabs.addEventListener("click", (e) => {
    const k = e.target.closest("button")?.dataset.list;
    if (k) slide(k);
  });
  tabs.addEventListener("keydown", (e) => {
    const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key] && ORDER[ORDER.indexOf(here()) + { ArrowLeft: -1, ArrowRight: 1 }[e.key]];
    if (k) { tabs.querySelector(`[data-list="${k}"]`).focus(); slide(k); }
  });
  // Swiping: the list follows your finger; past a fifth of the screen, or with a flick, it goes on to the next tab.
  // Up and down stays scrolling (touch-action in glass.css), and sliding over a chart still reads the chart.
  let drag = null;
  page.addEventListener("pointerdown", (e) => {
    drag = null;
    if (e.pointerType === "mouse" || !e.isPrimary || tabs.hidden || busy || e.target.closest(".plot")) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0, on: false };
  });
  page.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) return (drag = null);
      if (Math.abs(dx) < 12 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
      drag.on = true; drag.x += Math.sign(dx) * 12; drag.t = e.timeStamp;
      try { page.setPointerCapture(e.pointerId); } catch {}     // the finger may just have been lifted
      thumb.style.transition = "none";
    }
    const d = e.clientX - drag.x, can = Boolean(beside(d));
    drag.dx = can ? d : d * 0.15;                               // nothing on that side: it barely gives
    page.style.translate = `${drag.dx}px`;
    thumb.style.translate = `${ORDER.indexOf(here()) * 100 - (can ? (d / innerWidth) * 100 : 0)}%`;
  });
  const beside = (d) => ORDER[ORDER.indexOf(here()) - Math.sign(d)];      // the tab you're swiping to
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { on, dx, t } = drag;
    drag = null;
    if (!on) return;
    addEventListener("click", stop, { capture: true, once: true });   // the end of a swipe is no tap
    setTimeout(() => removeEventListener("click", stop, { capture: true }), 50);
    const can = dx && beside(dx), speed = Math.abs(dx) / Math.max(e.timeStamp - t, 1);
    if (e.type === "pointerup" && can && (Math.abs(dx) > innerWidth / 5 || (speed > 0.4 && Math.abs(dx) > 24))) return slide(can, dx);
    thumb.style.transition = "";
    page.style.translate = "";
    page.animate({ translate: [`${dx}px`, "0px"] }, { duration: 160, easing: "ease-out" });
    mark();
  };
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  page.addEventListener("pointerup", release);
  page.addEventListener("pointercancel", release);
  // ---------------------------------------------------------------- start
  // The tab in the address. Without anything in it (you just opened the page) that's Story; the lists always say list=t2k or own.
  const wanted = () => { const q = new URLSearchParams(location.search); q.delete("now"); q.delete("embed"); return q.size ? q.get("list") : "story"; };
  const asked = () => (!tabs.hidden && VIEWS.includes(wanted()) ? wanted() : null);
  function readAddress() {
    const q = new URLSearchParams(location.search), k = q.get("list") === "own" && !tabs.hidden ? "own" : "t2k";
    if (k !== kind) { keep(); take(k); mark(); }
    const y = Number(q.get("year")), c = Number(q.get("since"));
    year = T.years.includes(y) ? y : T.years.at(-1);
    since = q.get("since") === "none" ? null : T.years.includes(c) && c < year ? c : before(year);
    const known = (k) => (Engine.t2k.artists(T).has(k) ? k : null), only = known(q.get("only")), song = q.get("song");
    artist = known(q.get("artist"));
    const p = kept.own?.T.people.find((x) => x.initials === q.get("voter"));
    filter = p && votedBy(p.name).length ? { voter: p.name } : releasedIn(Number(q.get("released"))).length ? { released: Number(q.get("released")) } : LABEL[q.get("label")] ? { label: q.get("label") } : only ? { artist: only } : song !== null && T.songs[song] ? { song: Number(song) } : null;
  }
  (async () => {
    const wait = ["own", ...VIEWS].includes(wanted());
    if (VIEWS.includes(wanted())) document.body.classList.add("view");      // no list on screen while it loads
    await Engine.t2k.ready();
    T = Engine.t2k.data();
    if (!T) {
      $("#problem").textContent = "The Top 2000 lists didn't load. Check your connection and reload the page.";
      $("#problem").hidden = false; bar.hidden = true;
      document.body.classList.remove("view");
      return;
    }
    history.scrollRestoration = "auto";
    simulate();
    year = T.years.at(-1); since = before(year);                // also when the address opens your own list
    // Your own list first, the Top 2000 shows who voted. On a slow connection it comes a moment later.
    const own = T2kLink.first();
    const list = await Promise.race([own, new Promise((r) => setTimeout(r, wait ? 6000 : 800))]);
    if (list) offer(list);
    const v = asked();
    readAddress();
    if (v) { keep(); look(v); } else { document.body.classList.remove("view"); draw(); }      // a list is drawn when you go there
    T2kLink.start({ kind: () => kind, year: () => year, lists, replace, open: visit, say });
    if (!list) own.then((l) => l && replace(l, true));
  })();
})();
