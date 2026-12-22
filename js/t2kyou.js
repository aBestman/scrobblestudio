// The tabs "Stats" (you) and "Wrapped" (story) of top2000.html: one voter of your own list, compared with both lists and the other voters.
//   facts(me)  everything we know, worked out once per voter; both tabs only show it
//   STATS      the panes of "Stats", from top to bottom: (facts) -> html, or "" to leave it out
//   STORY      the cards of "Wrapped", which is all in Dutch: (facts, fresh) -> { title, value, unit, text, list, all, song } (the last one: sum, art) or null to leave it out
// A new statistic = a value in facts() and one entry in either array. t2klist.js calls show() and hide().
window.T2kYou = (() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmt = (n) => Number(n).toLocaleString("en-GB"), pct = (x) => `${Math.round(x * 100)}%`;
  const many = (n, one, more = one + "s") => `${fmt(n)} ${n === 1 ? one : more}`;
  const num = (n) => Number(n).toLocaleString("nl-NL"), telt = (n, een, meer) => `${num(n)} ${n === 1 ? een : meer}`;      // the same two in Dutch, for Wrapped
  const ME = "t2k-me", SOUND = "t2k-story-sound";              // who you are, and whether Wrapped plays along ("0" = no); on this device only
  let hooks = null, view = null, seen = null;                   // seen: the observer of the page you're at
  let cache = null;                                             // { own, f: Map of "name|year" -> facts }
  let wrapped = null;                                           // the year Wrapped is about (null: the latest)

  // Which buttons share a line: as few lines as possible, then evenly filled, then as close to their own order as possible.
  function pack(wide, room, gap) {                              // widths -> lines of indexes; tries every combination, so many buttons go in pieces
    if (wide.length > 13) return [...pack(wide.slice(0, 12), room, gap), ...pack(wide.slice(12), room, gap).map((l) => l.map((i) => i + 12))];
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
  function lines(box, gap = 5) {                                // a box of buttons: in lines that fill its width, and again when that changes
    const all = [...box.children];
    let room = 0;
    const place = () => {
      if (!box.clientWidth || box.clientWidth === room) return;
      room = box.clientWidth;
      const row = (list) => { const d = document.createElement("div"); d.append(...list); return d; }, loose = row(all);
      loose.className = "loose"; box.replaceChildren(loose);
      const wide = all.map((c) => Math.ceil(c.getBoundingClientRect().width)), key = `${room}:${wide}`;
      if (!packed.has(key)) packed.set(key, pack(wide, room, gap));
      box.replaceChildren(...packed.get(key).map((l) => row(l.map((i) => all[i]))));
    };
    place(); new ResizeObserver(place).observe(box);
  }

  // ---------------------------------------------------------------- the facts
  const voters = (O) => O.people.filter((p) => O.songs.some((s) => s.by.some((b) => b.name === p.name)));
  const closest = (a, b) => b.shared.length - a.shared.length || b.match - a.match;      // the most songs in common first; then the share of the shorter list
  function me() {
    const O = hooks.lists().own, name = localStorage.getItem(ME);
    return voters(O).find((p) => p.name === name) || null;
  }
  // As the list was in an earlier year: only the votes up to then.
  const upTo = (O, y) => ({ ...O, years: O.years.filter((x) => x <= y), songs: O.songs.map((s) => {
    const by = s.by.map((b) => ({ ...b, years: b.years.filter((x) => x <= y) })).filter((b) => b.years.length);
    return by.length ? { ...s, by } : null;
  }).filter(Boolean) });
  // The list as it is for one person: with their votes of the years that aren't in it (own.more). Its years and places stay the list's.
  const withMore = (O, name) => {
    const m = O.more?.get(name);
    if (!m) return O;
    const p = O.people.find((x) => x.name === name);
    return { ...O, songs: [...O.songs, ...O.extra].map((s) => {
      const ys = m.get(s.id), had = s.by.find((b) => b.name === name);
      return ys ? { ...s, by: [...s.by.filter((b) => b !== had), { ...p, years: [...(had?.years || []), ...ys].sort((a, b) => a - b) }] } : s;
    }).filter((s) => s.by.length) };
  };
  const mixed = (s) => [...s.t + s.a].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7);
  // O: the list with all your own votes. G: the list as everybody sees it; what compares you with the group goes by that one.
  function facts(who, y = null) {
    const { own: whole, t2k: R } = hooks.lists(), key = `${who.name}|${y}`;
    if (cache?.own !== whole) cache = { own: whole, f: new Map() };
    if (cache.f.has(key)) return cache.f.get(key);
    const G = y ? upTo(whole, y) : whole, wide = withMore(whole, who.name), O = wide === whole ? G : y ? upTo(wide, y) : wide;
    const oi = O.years.length - 1, year = O.years[oi], ri = R.years.includes(year) ? R.years.indexOf(year) : R.years.length - 1;
    const nl = (s) => s.real?.p[ri] || 0, was = (s) => (ri ? s.real?.p[ri - 1] || 0 : 0);      // place in the Top 2000, now and one edition before
    const by = (s, name) => s.by.find((b) => b.name === name);
    const of = (name) => O.songs.filter((s) => by(s, name)).sort((a, b) => (a.p[oi] || 1e6) - (b.p[oi] || 1e6));      // (0: only in your own lists)
    const mine = of(who.name), years = [...new Set(mine.flatMap((s) => by(s, who.name).years))].sort();
    const all = G.songs, top = R.songs.filter((s) => s && s.p[ri]);
    const decades = (list) => {                                 // share per decade, of the songs whose year we know
      const known = list.filter((s) => s.y), n = new Map();
      for (const s of known) { const d = Math.floor(s.y / 10) * 10; n.set(d, (n.get(d) || 0) + 1 / known.length); }
      return n;
    };
    const ours = all.filter((s) => by(s, who.name)).sort((a, b) => a.p[oi] - b.p[oi]);
    const others = voters(G).filter((p) => p.name !== who.name).map((p) => {
      const theirs = of(p.name), shared = ours.filter((s) => by(s, p.name));
      return { ...p, shared, match: shared.length / Math.max(1, Math.min(ours.length, theirs.length)) };   // share of the shorter list
    }).sort(closest);
    // For "Your votes": its place in the Top 2000 of a year (null: the latest), and how it got there.
    const edition = (y) => (y ? Math.max(0, R.years.findLastIndex((x) => x <= y)) : ri), place = (s, y) => s.real?.p[edition(y)] || 0;
    const fate = (s, y) => {
      const i = edition(y), p = s.real?.p || [], now = p[i], then = i ? p[i - 1] : 0, ever = p.slice(0, i).some(Boolean);
      return now ? (then ? (now < then ? "up" : now > then ? "down" : "same") : ever ? "back" : "new") : ever ? "out" : "wild";
    };
    const listed = mine.filter(nl).sort((a, b) => nl(a) - nl(b));
    // For Story. Places won or lost in the Top 2000 since the edition before, of songs that were in both.
    const step = (s) => (nl(s) && was(s) ? was(s) - nl(s) : 0);
    const sum = (list, way) => list.reduce((n, s) => n + Math.max(0, way * step(s)), 0);
    const count = (s) => by(s, who.name).years.length, rank = (s) => nl(s) || 1e5;
    // What is about the Top 2000 of this year only counts the votes of this year, for you and for the others.
    const now = (list, name) => list.filter((s) => by(s, name).years.includes(year)), fresh = now(mine, who.name), voted = all.filter((s) => s.by.some((b) => b.years.includes(year)));
    const more = () => {
      const group = voters(G), lists = group.map((p) => now(of(p.name), p.name)).filter((l) => l.length), mean = (way) => lists.reduce((n, l) => n + sum(l, way), 0) / Math.max(1, lists.length);
      const most = Math.max(0, ...mine.map(count)), dated = fresh.filter((s) => s.y);
      const perDecade = new Map();
      for (const s of dated) { const d = Math.floor(s.y / 10) * 10; perDecade.set(d, (perDecade.get(d) || 0) + 1); }
      const high = (s) => { const pos = Math.min(...s.real.p.filter(Boolean)); return { pos, year: R.years[s.real.p.indexOf(pos)] }; };
      return {
        group: group.length, step, count, rank, high,
        first: mine.filter((s) => count(s) === most).sort((a, b) => rank(a) - rank(b)),
        up: fresh.filter((s) => step(s) > 0).sort((a, b) => step(b) - step(a)), down: fresh.filter((s) => step(s) < 0).sort((a, b) => step(a) - step(b)),
        entered: ri ? fresh.filter((s) => nl(s) && !s.real.p.slice(0, ri).some(Boolean)).sort((a, b) => nl(a) - nl(b)) : [],      // never in it before
        // What the country did, in the whole Top 2000: { t, a, pos, by: places up or (negative) down }. Null: the first edition.
        country: ri ? (() => {
          const moved = top.filter((s) => s.p[ri - 1]).map((s) => ({ id: s.id, t: s.t, a: s.a, pos: s.p[ri], by: s.p[ri - 1] - s.p[ri] })).sort((a, b) => b.by - a.by), fresh = top.filter((s) => !s.p.slice(0, ri).some(Boolean)).sort((a, b) => a.p[ri] - b.p[ri])[0];
          return { up: moved[0], down: moved.at(-1), entered: fresh && { id: fresh.id, t: fresh.t, a: fresh.a, pos: fresh.p[ri] } };
        })() : null,
        won: sum(fresh, 1), lost: sum(fresh, -1), meanWon: mean(1), meanLost: mean(-1),
        fresh, made: fresh.filter(nl).sort((a, b) => nl(a) - nl(b)), groupMade: voted.filter(nl).length / Math.max(1, voted.length),
        // The countries this year's votes went to, the most first (then the most of all years, then the best place in the list): [code, votes]. A duet across a border counts for both.
        lands: () => {                                          // (not kept: where artists come from may load later than this)
          const n = new Map();
          for (const [list, i] of [[fresh, 0], [mine, 1]]) for (const s of list) for (const c of Engine.t2k.countries(s.real?.a || s.a)) {
            if (!n.has(c)) { if (i) continue; n.set(c, [0, 0, 1e6]); }
            const x = n.get(c); x[i] += i ? count(s) : 1; if (!i) x[2] = Math.min(x[2], rank(s));
          }
          return [...n].sort(([, a], [, b]) => b[0] - a[0] || b[1] - a[1] || a[2] - b[2]).map(([c, x]) => [c, x[0]]);
        },
        fell: fresh.filter((s) => was(s) && !nl(s)).sort((a, b) => was(a) - was(b)),      // in the edition before this one, not in this one
        age: dated.length ? Math.round(dated.reduce((n, s) => n + s.y, 0) / dated.length) : null, dated,
        fav: [...perDecade].sort((a, b) => b[1] - a[1])[0] || null,
        ownNow: fresh.filter((s) => s.by.length === 1 && !nl(s)).length,
        // This year's that aren't in the Top 2000, but that others voted for this year too: [song, those others]; the most of them first, then in no order (but always the same one).
        nearly: fresh.filter((s) => !nl(s)).map((s) => [s, s.by.filter((b) => b.name !== who.name && b.years.includes(year))]).filter(([, w]) => w.length).sort((a, b) => b[1].length - a[1].length || mixed(a[0]) - mixed(b[0])),
        shared: [...all].sort((a, b) => b.by.length - a.by.length || rank(a) - rank(b) || a.p[oi] - b.p[oi]),
        theirs: (name) => now(of(name), name).filter((s) => nl(s) && !by(s, who.name)).sort((a, b) => nl(a) - nl(b)),      // this year, in the Top 2000, never chosen by you
        pairs: group.filter((p) => p.name !== who.name).map((p) => {      // Wrapped: only this year's lists, of those who voted this year
          const theirs = now(of(p.name), p.name), shared = fresh.filter((s) => by(s, p.name)?.years.includes(year));
          return { ...p, theirs, shared, match: shared.length / Math.max(1, Math.min(fresh.length, theirs.length)) };
        }).filter((p) => p.theirs.length).sort(closest),
      };
    };
    const f = {
      who, year, years, wraps: years.filter((x) => O.years.includes(x)), mine, nl, oi, place, fate, in: (s, y) => by(s, who.name).years.includes(y), others, list: O.name,
      votes: mine.reduce((n, s) => n + by(s, who.name).years.length, 0),
      listed,
      share: listed.length / Math.max(1, mine.length),
      decades: { you: decades(mine), all: decades(all), top: decades(top) },
      artists: [...new Set(mine.flatMap((s) => Engine.t2k.who(s.a)))],
      loyal: years.length > 1 ? mine.filter((s) => by(s, who.name).years.length === years.length) : [],
      solo: mine.filter((s) => s.by.length === 1),
      ...more(),
    };
    cache.f.set(key, f);
    return f;
  }

  // A list that scrolls fades out at the bottom, until you're at its end; the bar beside it says where you are.
  function goesOn(r) {
    const bar = document.createElement("i");
    bar.className = "slider"; r.after(bar);
    const fade = () => {
      const all = r.scrollHeight, seen = r.clientHeight, long = all > seen + 4, END = 14, way = seen - 2 * END, h = Math.max(20, (way * seen) / all);      // END: clear of the box's round corners
      r.classList.toggle("fades", long && r.scrollTop + seen < all - 4);
      bar.hidden = !long;
      if (long) { bar.style.height = h + "px"; bar.style.top = r.offsetTop + END + "px"; bar.style.translate = `0 ${Math.max(0, Math.min(1, r.scrollTop / (all - seen))) * (way - h)}px`; }
    };
    r.addEventListener("scroll", fade, { passive: true }); new ResizeObserver(fade).observe(r);
    if (r.scrollHeight > r.clientHeight + 4) r.classList.add("long");
  }

  // ---------------------------------------------------------------- "Stats"
  const row = (s, right, sub = s.a) => `<li><button type="button" class="srow" data-own="${s.id}"><span><b>${esc(s.t)}</b><small>${esc(sub)}</small></span><em>${right}</em></button></li>`;
  const pane = (title, html) => `<section class="pane"><h2>${title}</h2>${html}</section>`;
  const signed = (n) => `<span class="chg ${n > 0 ? "up" : "down"}"><span class="sr">${n > 0 ? "omhoog" : "omlaag"}</span>${num(Math.abs(n))}</span>`;
  // "Your votes": a ring of how the songs you voted for do in the Top 2000, and the songs; a part of the ring or a year filters them.
  // A year: the votes of that year, next to the Top 2000 of that year. All years: every vote, next to the latest Top 2000.
  const FATES = [["up", "Rising", "#2fa866"], ["new", "New in list", "#3f8ae0"], ["back", "Back in list", "#c98a12"], ["same", "Unchanged", "#fff"],
    ["down", "Dropping", "#e0343a"], ["out", "Out of list", "#9a63d8"], ["wild", "Wildcard", "#7c7c85"]];
  let cut = {};                                                 // { f, year (null: all), fate (null: all), song (the open one), at (where you were, when you leave for a song) }
  function votes(f) {
    if (cut.f !== f) cut = { f, year: null, fate: null, song: null };      // someone else, or new lists
    const y = cut.year, n = (s) => (y ? 1 : f.count(s)), mine = y ? f.mine.filter((s) => f.in(s, y)) : f.mine;
    const parts = FATES.map(([key, name, color]) => ({ key, name, color, n: mine.filter((s) => f.fate(s, y) === key).reduce((t, s) => t + n(s), 0) })).filter((p) => p.n);
    if (!parts.some((p) => p.key === cut.fate)) cut.fate = null;
    const all = parts.reduce((t, p) => t + p.n, 0), on = parts.find((p) => p.key === cut.fate), shown = on ? on.n : all;
    const R = 66, GAP = parts.length > 1 ? 1.2 / R : 0, pt = (a) => `${(80 + R * Math.sin(a)).toFixed(2)} ${(80 - R * Math.cos(a)).toFixed(2)}`;
    let turn = 0;
    const ring = parts.map((p) => {
      const from = turn + GAP, to = (turn += (p.n / all) * 2 * Math.PI) - GAP, half = (from + to) / 2;      // in two halves: an arc can't go all the way round
      return `<path class="${on && on !== p ? "dim" : ""}" data-fate="${p.key}" stroke="${p.color}" d="M${pt(from)}A${R} ${R} 0 0 1 ${pt(half)}A${R} ${R} 0 0 1 ${pt(to)}"><title>${p.name}: ${many(p.n, "vote")} (${pct(p.n / all)})</title></path>`;
    }).join("");
    const place = (s) => f.place(s, y) || 1e5, list = mine.filter((s) => !on || f.fate(s, y) === on.key).sort((a, b) => place(a) - place(b));
    return `<section class="pane votes"><div class="head"><h2>Your votes</h2><div class="years" role="group" aria-label="Year">${[null, ...f.years].map((x) =>
      `<button type="button" data-year="${x || ""}" aria-pressed="${x === y}">${x || "All"}</button>`).join("")}</div></div>
      <div class="split"><svg class="ring" viewBox="0 0 160 160" aria-hidden="true">${ring}<text x="80" y="88">${fmt(shown)}</text><text class="of" x="80" y="106">${shown === 1 ? "vote" : "votes"}</text></svg>
      <ul class="fates">${parts.map((p) => `<li><button type="button" data-fate="${p.key}" aria-pressed="${p === on}"${on && on !== p ? ` class="dim"` : ""}><i style="--c:${p.color}"></i><span>${p.name}</span><b>${fmt(p.n)}</b></button></li>`).join("")}</ul></div>
      <ul class="rows ten">${list.map((s) => `<li${s.id === cut.song ? ` class="unfolded"` : ""}><button type="button" class="srow" data-song="${s.id}" aria-expanded="${s.id === cut.song}"><span><b>${esc(s.t)}</b><small>${esc(s.a)}</small></span><em>${f.place(s, y) ? `#${fmt(f.place(s, y))}` : "–"}</em></button>${s.id === cut.song ? about(f, s) : ""}</li>`).join("")}</ul></section>`;
  }
  const spans = (ys) => ys.reduce((out, y, i) => (y - 1 === ys[i - 1] ? (out[out.length - 1][1] = y, out) : [...out, [y, y]]), [])      // 2020 2021 2022 2025 -> "2020–2022 · 2025"
    .map(([a, b]) => (a === b ? a : b === a + 1 ? `${a} · ${b}` : `${a}–${b}`)).join(" · ");
  function about(f, s) {                                        // what unfolds under a song of the list
    const high = s.real && f.high(s), rest = s.by.filter((p) => p.name !== f.who.name), votes = rest.reduce((n, p) => n + p.years.length, 0);
    const fact = (value, label) => `<div><b>${value}</b><small>${label}</small></div>`;
    return `<div class="about"><div class="facts">${fact(f.count(s), `${f.count(s) === 1 ? "vote by you" : "votes by you"}</small><small class="when">${spans(s.by.find((p) => p.name === f.who.name).years)}`)}${fact(s.y || "–", s.y ? "released" : "year unknown")}${high ? fact(`#${fmt(high.pos)}`, `highest, in ${high.year}`) : fact("–", "never in the list")}</div>
      <div class="rest">${fact(votes, `${votes === 1 ? "vote" : "votes"} by others`)}<div class="dots">${rest.map((p) => `<span class="dot" role="img" style="--c:${p.color}" title="${esc(p.name)}" aria-label="${esc(`${p.name}: ${many(p.years.length, "vote")}`)}">${esc(p.initials)}<sup>${p.years.length}</sup></span>`).join("")}</div></div>
      ${s.real ? `<button type="button" class="small" data-top="${s.real.id}">Show in Top 2000</button>` : ""}</div>`;
  }
  function unfold(b) {                                          // a song of the list opens, the one that was open closes
    const list = b.closest(".ten"), li = b.parentNode, id = Number(b.dataset.song), old = list.querySelector("li.unfolded"), top = b.getBoundingClientRect().top;
    if (old) {
      old.classList.remove("unfolded"); old.querySelector(".about").remove(); old.firstElementChild.setAttribute("aria-expanded", false);
      list.scrollTop += b.getBoundingClientRect().top - top;    // one above it closed: what you tapped stays under your finger
    }
    cut.song = old === li ? null : id;
    if (cut.song !== null) {
      const f = facts(me());
      li.classList.add("unfolded"); li.insertAdjacentHTML("beforeend", about(f, f.mine.find((s) => s.id === id))); b.setAttribute("aria-expanded", true);
      const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", box = list.getBoundingClientRect(), r = li.getBoundingClientRect();
      const inside = Math.max(0, Math.min(r.bottom - box.bottom, r.top - box.top));      // all of it in the list, and then above the tabs
      if (r.top < box.top) list.scrollBy({ top: r.top - box.top, behavior }); else if (inside) list.scrollBy({ top: inside, behavior });
      const below = Math.min(r.bottom - inside - (innerHeight - 150), r.top - inside - 12);
      if (below > 0) scrollBy({ top: below, behavior });
    }
    list.dispatchEvent(new Event("scroll"));                    // the bar beside it
  }
  function filterVotes(b) {                                     // a year or a part of the ring; the same part again: all of them
    if (b.dataset.fate) cut.fate = cut.fate === b.dataset.fate ? null : b.dataset.fate; else cut.year = Number(b.dataset.year) || null;
    cut.song = null;
    const same = b.tagName === "BUTTON" && (b.dataset.fate ? `[data-fate="${b.dataset.fate}"]` : `[data-year="${b.dataset.year}"]`);
    const left = $(".votes .years").scrollLeft;
    $(".votes").outerHTML = votes(facts(me()));
    goesOn($(".votes .ten"));
    $(".votes .years").scrollLeft = left;                       // many years scroll sideways: they stay where you were
    if (same) $(`.votes button${same}`)?.focus({ preventScroll: true });
  }
  const STATS = [
    (f) => `<div class="tiles">${[[f.mine.length, f.mine.length === 1 ? "song" : "songs"], [f.artists.length, f.artists.length === 1 ? "artist" : "artists"], [pct(f.share).replace("%", "<i>%</i>"), "made it to the Top 2000"], [f.solo.length, `${f.solo.length === 1 ? "song" : "songs"} only you chose`]]
      .map(([n, t]) => `<div class="pane"><b>${n}</b><span>${t}</span></div>`).join("")}</div>`,
    (f) => votes(f),
    (f) => {
      const { you, all, top } = f.decades, ds = [...new Set([...you.keys(), ...all.keys(), ...top.keys()])].sort(), max = Math.max(...[you, all, top].flatMap((m) => [...m.values()]));
      if (!you.size) return "";
      const bar = (c, v) => `<i class="${c}" style="--v:${(v || 0) / max}"></i>`;
      return pane("By decade", `<div class="decades" role="img" aria-label="${esc(ds.map((d) => `${d}s: you ${pct(you.get(d) || 0)}, ${f.list} ${pct(all.get(d) || 0)}, Top 2000 ${pct(top.get(d) || 0)}`).join("; "))}">${ds.map((d) =>
        `<div title="${esc(`${d}s: you ${pct(you.get(d) || 0)}, ${f.list} ${pct(all.get(d) || 0)}, Top 2000 ${pct(top.get(d) || 0)}`)}"><b>${you.get(d) ? pct(you.get(d)) : ""}</b><span>${bar("a", you.get(d))}${bar("b", all.get(d))}${bar("c", top.get(d))}</span><small>${String(d).slice(2)}s</small></div>`).join("")}</div>
        <ul class="key"><li><i class="a"></i>You</li><li><i class="b"></i>${esc(f.list)}</li><li><i class="c"></i>Top 2000</li></ul>`);
    },
    (f) => (f.others.length ? pane("You and the others", f.others.map((o) => `<details class="match"><summary><span class="dot" style="--c:${o.color}">${esc(o.initials)}</span><span class="tx"><b>${esc(o.name)}</b><i style="--v:${o.match}"></i></span><em>${pct(o.match)}<small>${many(o.shared.length, "song")}</small></em></summary>
      ${o.shared.length ? `<ul class="rows">${o.shared.map((s) => row(s, `#${fmt(s.p[f.oi])}`)).join("")}</ul>` : "<p>Nothing in common yet.</p>"}</details>`).join("")) : ""),
  ];
  const picker = (who, ask = "Who are you?") => `<div class="pickme" role="group" aria-label="${ask}">${voters(hooks.lists().own).map((p) => `<button type="button" class="hit chip${p.name === who?.name ? " on" : ""}" data-me="${esc(p.name)}" aria-pressed="${p.name === who?.name}">${esc(p.name)}</button>`).join("")}</div>`;
  function drawYou() {
    const who = me();
    $("#extra").innerHTML = `<div class="you"><h1><span class="fit">${who ? esc(who.name) : "Who are you?"}</span></h1>${picker(who)}${who ? STATS.map((p) => p(facts(who))).join("") : ""}</div>`;
    const names = $(".you .pickme"); names.classList.add("lines"); lines(names);
    if (who) { goesOn($(".votes .ten")); const y = $(".votes .years"), on = y.querySelector("[aria-pressed=true]"); y.scrollLeft = on.offsetLeft + on.offsetWidth - y.clientWidth; }      // the year you chose in view
  }

  // ---------------------------------------------------------------- "Wrapped" (in the code: story), in Dutch
  // list: [song, what's on the right]; it scrolls after five rows, unless all = true. song: what plays at this card.
  // Which votes count: all years in Stemmen, Trouw and the classic; everywhere else
  // only those of this year. Muzikale match and Smaken verschillen: only those who voted this year. "This year" is the one Wrapped is about.
  // fresh(list): the first song of it that no card before it plays (or just the first; the first card picks last); fresh(list, true): any of those, by chance.
  const at = (f) => (s) => [s, f.nl(s) ? `#${num(f.nl(s))}` : "–"];
  const ranked = (f, list) => [...list].sort((a, b) => f.rank(a) - f.rank(b));          // by place in the Top 2000, the others last
  const STORY = [
    (f, fresh) => ({ title: "Stemmen", value: num(f.votes), unit: `in ${num(f.years.length)} jaar`, text: `Op ${telt(f.mine.length, "nummer", "nummers")}. ${f.first.length === 1 ? "Je nummer één:" : `${num(f.first.length)} daarvan kregen evenveel stemmen:`}`,
      list: f.first.map(at(f)), song: fresh(f.first, true), wall: f.fresh, hear: fresh(f.fresh, true) }),      // with Spotify: the covers of this year's votes instead, see walled(), and any of them to hear (hear); picked last (pages())
    (f, fresh) => f.fresh.length > 0 && { sift: true, song: fresh(f.made, true) },      // only with Spotify: the same covers again, which of them made the list (sift())
    // Only with Spotify too, instead of the two after them (flat): the covers become a wheel, that stops at the one that rose the most, the highest new
    // one and the one that fell the most (wheel()). Without a riser or a faller that round is left out, without a new one it says so. Before each a page that tells which one that was in the whole country (of), while it turns (chose, see pages()).
    (f) => f.country && f.up.length > 0 && { spin: true, of: "up", song: f.up[0], mine: "Jouw grootste stijger", every: "Al jouw stijgers", call: "Swipe voor de rest van de winst", list: f.up, big: `+${num(f.step(f.up[0]))}`, spot: `naar plek ${num(f.nl(f.up[0]))}` },
    (f) => { const n = f.entered[0]; return f.country?.entered && f.made.length > 0 && { spin: true, of: "entered", song: n, mine: "Jouw hoogste nieuwkomer", every: "Al jouw nieuwkomers", call: "Swipe voor al je nieuwkomers", list: f.entered,
      ...(n ? { big: "Binnen!", spot: `op plek ${num(f.nl(n))}` } : { big: "Helaas!", spot: "Geen van jouw stemmen zorgde voor een binnenkomer" }) }; },      // always: without one the wheel stops at nothing
    (f) => f.country && f.down.length > 0 && { spin: true, of: "down", song: f.down[0], mine: "Jouw grootste daler", every: "Al jouw dalers", call: "Swipe voor de rest van de schade", list: f.down, big: `−${num(-f.step(f.down[0]))}`, spot: `naar plek ${num(f.nl(f.down[0]))}` },
    (f) => f.up.length > 0 && { flat: true, title: "In de lift", value: num(f.won), text: `plaatsen gewonnen door ${telt(f.up.length, "nummer", "nummers")}, dankzij jouw bijdrage. Het groepsgemiddelde is ${num(Math.round(f.meanWon))}.`,
      list: f.up.map((s) => [s, signed(f.step(s))]), song: f.up[0] },
    (f) => f.down.length > 0 && { flat: true, title: "Bergafwaarts", value: num(f.lost), text: `plaatsen verloren door ${telt(f.down.length, "nummer", "nummers")}, ondanks jouw bijdrage. Het groepsgemiddelde is ${num(Math.round(f.meanLost))}.`,
      list: f.down.map((s) => [s, signed(f.step(s))]), song: f.down[0] },
    (f) => { const s = tried(f); return s && { tried: true, kind: "you tried", song: s }; },      // only if a song you voted for fell out of the list since the edition before: the one that was highest then
    (f, fresh) => { const l = f.nearly.slice(0, BARS); return l.length > 0 && { missed: true, kind: "niet gehaald", list: l, song: fresh(l.map(([s]) => s), true) }; },      // see missed() in drawStory()
    (f, fresh) => {
      if (!f.age) return null;
      const d = f.fav[0], far = (s) => Math.abs(s.y - f.age);
      return { title: "Muzikale leeftijd", value: String(f.year - f.age), text: `De gemiddelde leeftijd van je stemmen. De jaren '${String(d).slice(2)} zijn je favoriet met ${telt(f.fav[1], "stem", "stemmen")}.`,
        list: f.dated.filter((s) => Math.floor(s.y / 10) * 10 === d).sort((a, b) => a.y - b.y || f.rank(a) - f.rank(b)).map((s) => [s, s.y]), song: fresh([...f.dated].sort((a, b) => far(a) - far(b) || f.rank(a) - f.rank(b))) };
    },
    (f, fresh) => f.loyal.length > 0 && { title: "Trouw", value: num(f.loyal.length), text: `${f.loyal.length === 1 ? "nummer" : "nummers"} waar je elk jaar weer op stemt!`, list: ranked(f, f.loyal).map(at(f)), song: fresh(f.loyal, true) },
    (f) => { const s = f.shared[0]; return s.by.length > 1 && { kind: "klassieker", title: esc(s.t), value: `${s.by.length}/${f.group}`, text: "van jullie stemden ooit op dit nummer, een klassieker!",
      list: f.shared.slice(0, 5).map((x) => [x, `${x.by.length}/${f.group}`]), all: true, song: s }; },
    (f, fresh) => { const o = f.pairs[0]; return o?.shared.length > 0 && { title: "Muzikale match", value: esc(o.name), text: `${telt(o.shared.length, "nummer", "nummers")} gemeen, de beste match.`, list: ranked(f, o.shared).map(at(f)), song: fresh(o.shared, true) }; },
    (f, fresh) => {
      if (f.pairs.length < 2) return null;
      const o = f.pairs.at(-1), s = fresh(f.theirs(o.name));
      return { title: "Smaken verschillen", value: esc(o.name), text: `Jullie hebben ${o.shared.length ? "bijna " : ""}niets gemeen!${s ? " Maar deze favoriet ken je vast!" : ""}`, song: s };
    },
    // The searchlight over the world (js/t2kworld.js) looks at your numbers four, three and two, and finds your favourite country.
    (f) => { const [top, ...rest] = f.lands(); return window.T2kWorld && top && { world: { home: top[0], votes: top[1], stops: (rest.length ? rest.slice(0, 3).map(([c]) => c) : ELSEWHERE).reverse() }, kind: "wereldkaart" }; },
    // The last one: everything in short, over the cover of your number one.
    (f) => ({ kind: "in het kort", title: `Jouw ${f.year} in het kort`, value: esc(f.who.name), art: f.first[0], sum: [
      ["Stemmen", num(f.fresh.length)], f.fresh.length && ["Haalde de Top 2000", `${f.made.length} van ${f.fresh.length}`], f.fresh.length && ["Plaatsen gewonnen", num(f.won)], f.fresh.length && ["Plaatsen verloren", num(f.lost)],
      f.age && ["Muzikale leeftijd", String(f.year - f.age)], f.fresh.length && ["Alleen jij koos", telt(f.ownNow, "nummer", "nummers")], f.pairs[0]?.shared.length && ["Muzikale match", esc(f.pairs[0].name)]].filter(Boolean) }),
  ];
  const ELSEWHERE = ["AU", "BR"];                               // where it looks when all your votes went to one country
  const GLOBE = { style: "lijnen", close: true };               // while we're building there are buttons for these two on the page itself
  // The page .missed: the songs slide in one by one, then the words below them, then the names of who voted along are stamped on (glass.css).
  const BARS = 7, IN = 500, NEXT = 380, STAMP = 320;            // how many at most; ms: the first song, from one to the next, from one stamp to the next
  const missing = (list) => { const words = IN + list.length * NEXT + 500, names = words + 1000; return { words, names, all: names + list.reduce((n, [, w]) => n + w.length, 0) * STAMP + 200 }; };
  const TILT = [-7, 5, -4, 8, -9, 4, -6, 7];                    // degrees
  // While we're building: on localhost who lost no song gets this one (it's still in the list, so it's never a real one). TAKE OUT before a release.
  const SAMPLE = location.hostname === "localhost" ? { a: "Linkin Park", t: "In the End" } : null;
  function sample() {
    const real = SAMPLE && hooks.lists().t2k.songs.find((s) => s?.a === SAMPLE.a && s.t === SAMPLE.t);
    return real ? songs().find((s) => s?.real?.id === real.id) || { ...SAMPLE, id: "sample", y: real.y, real, by: [] } : null;
  }
  const tried = (f) => f.fell[0] || sample();
  // Its way through the list, on the page .tried: a line that you follow year by year. The dot stays where it is, the years scroll by below
  // it. At every year the line is at its real place; in between it dives towards the edge of the list a few times (DODGES, years before the
  // end) and gets away, only for show. In the last year it's nearly out twice, and then it is. SPAN: no more years than this.
  const SPAN = 12, DODGES = [2, 4, 7], WAIT = 300, YEAR = 330, LAST = 2700, FALLS = .8;      // ms: the chart comes up (the words follow half a second after it starts, in glass.css), a year, the last one; the part of it after which it goes under
  function course(f, s) {
    const R = hooks.lists().t2k, end = R.years.includes(f.year) ? R.years.indexOf(f.year) : R.years.length - 1, from = Math.max(0, end - SPAN, Math.min(end - 4, s.real.p.findIndex(Boolean) - 1));
    const p = s.real.p.slice(from, end), years = R.years.slice(from, end + 1), n = p.length, OUT = 1.3, top = Math.min(1200, ...p.filter(Boolean));      // 0: its best place, 1: the edge of the list
    const v = [...p.map((x) => (x ? (x - top) / (2000 - top) : OUT)), OUT], ease = (a, b, u) => a + (b - a) * (1 - Math.cos(Math.PI * u)) / 2, NEAR = .6, END = [[0, v[n - 1]], ...(v[n - 1] > NEAR ? [[.14, .45]] : []), [.28, .94], [.44, .66], [.6, .95], [.72, .82], [1, OUT]];
    const at = (t) => {
      const i = Math.min(n - 1, Math.floor(t)), u = Math.min(1, t - i);
      if (i === n - 1) { const k = Math.max(1, END.findIndex(([x]) => u <= x)), [a, x] = END[k - 1], [b, y] = END[k]; return ease(x, y, (u - a) / (b - a)); }
      const base = ease(v[i], v[i + 1], u);
      return DODGES.includes(n - i) && p[i] && p[i + 1] ? base + ((Math.max(v[i], v[i + 1]) > NEAR ? .3 : .94) - base) * Math.sin(Math.PI * u) ** 2 : base;      // NEAR the edge already: a jump away from it instead
    };
    // ms on its way -> how many years far. It gets going, rolls on, slows down bit by bit until it's in the last year, goes on slowly there
    // and comes to rest: [ms, the speed at the start, at the end], without a jolt from one to the next.
    const v0 = 1 / YEAR, v1 = 1 / LAST, far = ([d, a, b]) => d * (a + b) / 2, brake = Math.min(1900, (n - 1) / (v0 + v1) * 1.6), slow = [brake, v0, v1], start = [350, 0, v0], rest = [900, v1, 0];
    const into = .12, cruise = Math.max(0, (n - 1 + into - far(start) - far(slow)) / v0), left = n - far(start) - cruise * v0 - far(slow) - far(rest), parts = [start, [cruise, v0, v0], slow, [left / v1, v1, v1], rest];
    const when = (ms) => { let t = 0; for (const [d, a, b] of parts) { const s = d ? Math.min(1, ms / d) : 1; t += d * (a * s + (b - a) * (s ** 3 - s ** 4 / 2)); ms -= d; if (ms <= 0) break; } return Math.min(n, t); };
    const all = parts.reduce((x, [d]) => x + d, 0); let falls = 0; while (falls < all && when(falls) < n - 1 + FALLS) falls += 20;
    return { p, years, n, at, when, all, falls };
  }
  // Where it all goes in a box of W by H: the dot at X, a year GAP wide, the edge of the list at y(1).
  const chart = (W, H) => ({ X: W * .54, GAP: Math.max(58, Math.min(76, W * .16)), y: (v) => 9 + (v / 1.3) * (H - 42), axis: H - 7 });
  const trace = (c, { GAP, y }) => Array.from({ length: c.n * 24 + 1 }, (_, i) => [(i / 24) * GAP, y(c.at(i / 24))]);
  function draws(leaf, ms) {                                    // the chart after ms on its way
    const box = leaf.querySelector(".graph"), W = box.clientWidth, H = box.clientHeight, c = (box.course ??= course(told.f, song(leaf.dataset.cover))), g = chart(W, H), edge = g.y(1);
    if (box.size !== `${W} ${H}`) {
      box.size = `${W} ${H}`;
      box.innerHTML = `<svg viewBox="0 0 ${W} ${H}"><clipPath id="sofar"><rect width="${g.X}" height="${H}"/></clipPath><path class="edge" d="M0 ${edge}H${W}"/><text class="edge" x="28" y="${edge + 17}">plek ${num(2000)}</text>
        <g clip-path="url(#sofar)"><path class="line" d="M${trace(c, g).map((q) => q.map((x) => x.toFixed(1)).join(" ")).join("L")}"/></g><g class="when">${c.years.map((x, i) => `<text x="${i * g.GAP}" y="${g.axis}">${x}</text>`).join("")}</g><circle r="6.5" cx="${g.X}"/></svg><p class="now"><b></b><small>laatste plek in ${c.years[c.n - 1]}</small></p>`;
    }
    const t = c.when(ms), y = g.y(c.at(t)), i = Math.min(c.n - 1, Math.round(t)), move = `translate(${(g.X - t * g.GAP).toFixed(1)} 0)`, now = box.querySelector(".now");
    box.querySelector(".line").setAttribute("transform", move); box.querySelector(".when").setAttribute("transform", move); box.querySelector("circle").setAttribute("cy", y.toFixed(1));
    box.querySelectorAll(".when text").forEach((el, k) => el.classList.toggle("on", k === Math.round(t)));
    now.style.translate = `${g.X + 16}px ${Math.max(0, Math.min(edge - 50, y - 14)).toFixed(1)}px`;
    now.firstChild.textContent = c.p[i] ? `#${num(c.p[i])}` : "";
    box.classList.toggle("last", t >= c.n - 1); leaf.classList.toggle("out", ms >= c.falls); leaf.done = ms >= c.all;
    return ms >= c.all;
  }
  const laps = (f, s) => { const c = course(f, s); return `Laatste plek: ${num(c.p[c.n - 1])} in ${c.years[c.n - 1]}, in ${c.years[c.n]} uit de lijst`; };
  let falling = null;                                           // the page where it's on its way
  function falls(leaf) {
    if (falling === leaf) return;
    falling = leaf;
    if (leaf.matches(".calm") || matchMedia("(prefers-reduced-motion: reduce)").matches) { draws(leaf, 1e6); return; }
    let ms = -WAIT, before = performance.now();
    const step = (now) => {
      if (falling !== leaf || !leaf.isConnected) return;
      ms += Math.max(0, now - before) * pace(); before = now;
      if (!draws(leaf, leaf.matches(".calm") ? 1e6 : Math.max(0, ms))) requestAnimationFrame(step);
    };
    draws(leaf, 0); requestAnimationFrame(step);
  }
  function pages(f) {
    // Taken from the start: the songs of the pages that are about one song, and what the country chose. The others play something else.
    const own = songs(), home = (id) => own.find((s) => s?.real?.id === id)?.id;
    const played = new Set([opening().id, f.up[0]?.id, f.entered[0]?.id, f.down[0]?.id, tried(f)?.id, f.shared[0]?.id, ...Object.values(f.country || {}).map((x) => x && home(x.id))]);
    const fresh = (list, any) => { const l = list.filter((s) => !played.has(s.id)), from = l.length ? l : list; return from[any ? Math.floor(Math.random() * from.length) : 0] || null; };
    const cards = STORY.map((p, i) => { if (!i) return null; const c = p(f, fresh); for (const s of [c?.song, c?.art]) if (s) played.add(s.id); return c; });
    cards[0] = STORY[0](f, fresh);                              // the first card picks last: by chance, one that's nowhere else
    return cards.filter(Boolean).flatMap((c) => (c.spin && f.country[c.of] ? [{ chose: true, of: c.of }, c] : c));      // before each stop of the wheel: what the country chose
  }
  // No song twice: marks the cards (quiet) whose song you've heard by then; what plays goes on there. The pages of the country play what it
  // chose (theirs), those where the wheel stops always their own song.
  function noRepeats(cards, pair) {
    const which = (s) => (s.top ?? s.real?.id) ?? `own ${s.id}`, heard = new Set([which(opening())]), again = (s) => { const k = which(s), was = heard.has(k); heard.add(k); return was; };
    for (const c of cards) {
      const x = c.chose && told.f.country[c.of], nl = x && { id: `nl${x.id}`, top: x.id, t: x.t, a: x.a }, s = (pair && c.hear) || c.song;
      c.theirs = nl && !again(nl) ? nl : null;
      c.quiet = Boolean(s && again(s) && !c.spin);
    }
  }
  const SHARE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12.5v7h14v-7"/></svg>`;
  const sound = () => (localStorage.getItem(SOUND) ?? (location.hostname === "localhost" ? "0" : "1")) !== "0";      // on, unless you turned it off; on DEV off
  // The page after the cover: the days of the year in one column, with the names of the months in between, roll by slower and
  // slower until the week of the Top 2000; then the words below it, and it goes on to the first card by itself. It stands
  // still in a background tab. Its song is OPEN, for everyone.
  const OPEN = { a: "The Pogues & Kirsty MacColl", t: "Fairytale Of New York" };
  const KICK = 800, ROLL = 5000, WORDS = 6200, NAME = 7700, FADE = 900, END = NAME + FADE;      // ms: the wheel is pulled back a little, then until that week, the words, the name below them, how long those fade in
  // How fast the animations of Wrapped go: 1 (very slow) to 10 (very fast), 5 = as they were made. One for everything (all) and one
  // for each page by its name (kindOf()), on top of that. While we're building there's a slider for both at the top; what's chosen
  // in the end goes in LOCKED, like { all: 5, kalender: 6.2 }.
  const TEMPO = "t2k-tempo", TEMPOS = "t2k-tempos", LOCKED = { all: 5 };
  const tempos = () => { try { return (TRIAL && JSON.parse(localStorage.getItem(TEMPOS))) || {}; } catch { return {}; } };
  const tempo = (k = "all") => (k === "all" ? TRIAL && Number(localStorage.getItem(TEMPO)) : tempos()[k]) || LOCKED[k] || 5;
  const pace = (i = told.at) => locks()[told.kinds?.[i]]?.pace || 2 ** ((tempo() - 5 + (told.kinds?.[i] ? tempo(told.kinds[i]) - 5 : 0)) / 2);
  // A page with its lock closed (the button at the bottom) keeps its speed and its autoplay, whatever the sliders say: { pace, wait } by its name.
  const LOCKS = "t2k-locks";
  const locks = () => { try { return (TRIAL && JSON.parse(localStorage.getItem(LOCKS))) || {}; } catch { return {}; } };
  function lock() {
    const k = told.kinds[told.at], all = locks(), was = all[k], round = (x, by) => Math.round(x * by) / by;
    if (was) {                                                  // open again: the sliders are where they were, so nothing jumps
      delete all[k];
      localStorage.setItem(TEMPOS, JSON.stringify({ ...tempos(), [k]: round(10 + 2 * Math.log2(was.pace) - tempo(), 10) || .1 })); localStorage.setItem(WAITS, JSON.stringify({ ...waits(), [k]: was.wait }));
    } else all[k] = { pace: round(pace(), 1000), wait: waitOf(k) };
    localStorage.setItem(LOCKS, JSON.stringify(all)); mark();
  }
  // How long the animation of page i takes at speed 5, in ms: [what doesn't change with the speed (the wheel that brakes), what does].
  function lasts(i) {
    const k = told.kinds[i], f = told.f, first = i === told.kinds.findIndex((x) => Object.values(COUNTRY).includes(x));
    if (!i) return [0, 0];
    if (k === "kalender") return [0, END];
    if (k === "mozaïek") return [0, 7550];
    if (k === "lijst gehaald") { const n = f.made.length, beat = Math.min(1, 15 / n); return [0, 8600 + f.made.reduce((t, _, j) => t + beat * (260 + 400 * (j / n) ** 2), 0)]; }      // as measured: sift() rounds its many short pauses up
    if (Object.values(COUNTRY).includes(k)) return [0, (first ? TURNS : 450) + 1200];
    if (Object.values(YOURS).includes(k)) return [(i === told.at && $(".stage")?.wheel?.stop) || 5200, PEEKS];
    if (k === "niet gehaald") return [0, missing(f.nearly.slice(0, BARS)).all];
    if (k === "wereldkaart") return [0, T2kWorld.lasts(land().home, land().stops, GLOBE.close)];
    if (k === "you tried") return [0, WAIT + course(f, tried(f)).all];
    return [0, 1200];
  }
  const takes = (i) => { const [still, ms] = lasts(i); return (still + ms / pace(i)) / 1000; };
  // Every page goes on by itself, this many seconds after its animation (below 0: it doesn't, with that time kept for when it's on again); how long is there by its name, like the speeds.
  // The slider at the bottom changes it while we're building (t2k-waits); what's chosen in the end goes in AUTO.
  const WAITS = "t2k-waits", AUTO = { all: 5 };
  const waits = () => { try { return (TRIAL && JSON.parse(localStorage.getItem(WAITS))) || {}; } catch { return {}; } };
  const waitOf = (k) => locks()[k]?.wait ?? ((waits()[k] ?? AUTO[k] ?? AUTO.all) || -AUTO.all);
  const sec = (v) => (v > 0 ? `${(v < 20 ? Math.round(v * 10) / 10 : Math.round(v)).toLocaleString("nl-NL")} s` : "uit");
  let scaling = "page";                                         // what the slider is about: this page, or all of them
  const COUNTRY = { up: "land stijgt", entered: "land nieuw", down: "land daalt" }, YOURS = { up: "jij stijgt", entered: "jij nieuw", down: "jij daalt" };
  const kindOf = (c, pair) => (pair && c.wall ? "mozaïek" : c.sift ? "lijst gehaald" : c.chose ? COUNTRY[c.of] : c.spin ? YOURS[c.of] : c.kind || c.title);
  // The number of each page while we're building: always the same one, also when you don't get some of the pages before it. A new page goes in here
  // at its place. Without Spotify another page can stand in for one (second list); who didn't vote has a page without a number.
  const ORDER = ["begin", "kalender", "mozaïek", "lijst gehaald", COUNTRY.up, YOURS.up, COUNTRY.entered, YOURS.entered, COUNTRY.down, YOURS.down, "you tried", "niet gehaald", "Muzikale leeftijd", "Trouw", "klassieker", "Muzikale match", "Smaken verschillen", "wereldkaart", "in het kort"];
  const nrOf = (k) => ORDER.indexOf({ Stemmen: "mozaïek", "In de lift": YOURS.up, Bergafwaarts: YOURS.down }[k] || k) + 1 || "–";
  function mark() {                                             // the speeds, on the pages and at the slider
    document.querySelectorAll(".leaf").forEach((l, i) => l.style.setProperty("--pace", pace(i)));
    $(".stage")?.style.setProperty("--pace", pace());
    const bar = $(".tempo"), k = told.kinds?.[told.at], w = $(".waits");
    if (w && k) {
      const v = waitOf(k), shut = Boolean(locks()[k]), [on, range] = w.querySelectorAll("input"), b = w.querySelector("[data-lock]");
      on.checked = v > 0; range.value = Math.abs(v); w.querySelector("b").textContent = sec(v); on.disabled = shut; range.disabled = shut || v < 0;
      w.classList.toggle("shut", shut); b.setAttribute("aria-pressed", shut); b.title = shut ? "Slide staat vast: tik om hem weer aan te passen" : "Zet de tijden van deze slide vast";
    }
    if (!bar || !k) return;
    for (const b of bar.querySelectorAll("button")) { b.setAttribute("aria-pressed", b.dataset.scale === scaling); b.lastChild.textContent = b.dataset.scale === "all" ? sec(told.kinds.reduce((n, _, i) => n + takes(i), 0)) : told.at ? sec(takes(told.at)) : "–"; }      // all: of all the pages together
    const range = bar.querySelector("input"); range.value = 11 - tempo(scaling === "all" ? "all" : k); range.disabled = scaling !== "all" && Boolean(locks()[k]);      // to the left: shorter, so faster
  }
  function setTempo(at) {                                       // at: where the slider is, 1 (short) to 10 (long)
    const v = Math.round((11 - at) * 10) / 10;
    if (scaling === "all") localStorage.setItem(TEMPO, v);
    else localStorage.setItem(TEMPOS, JSON.stringify({ ...tempos(), [told.kinds[told.at]]: v }));
    mark();
  }
  const chosen = () => Object.entries({ all: tempo(), ...tempos() }).filter(([, v]) => v !== 5).map(([k, v]) => `${k === "all" ? "alles" : k} ${v}`).concat(Object.entries(waits()).map(([k, v]) => `autoplay ${k} ${sec(v)}`), Object.entries(locks()).map(([k, v]) => `op slot: ${k} ${Math.round((5 + 2 * Math.log2(v.pace)) * 10) / 10}, autoplay ${sec(v.wait)}`)).join(", ");      // to tell which ones to lock
  let intro = null;                                             // the one that's running
  function opening() {                                          // its song, as one of the own list if it's there
    const { own, t2k } = hooks.lists(), top = t2k.songs.find((s) => s?.t.toLowerCase() === OPEN.t.toLowerCase()), mine = top && own?.songs.find((s) => s.real?.id === top.id);
    return { ...OPEN, opens: true, id: mine ? mine.id : "opening", top: top?.id };
  }
  const calendar = (year) => `<section class="leaf intro"><div class="strip" aria-hidden="true">${Array.from({ length: 12 }, (_, m) => new Date(year, m, 1).toLocaleDateString("nl-NL", { month: "long" })).map((name, m) => `<b style="--len:${name.length}">${name}</b>${
    Array.from({ length: new Date(year, m + 1, 0).getDate() }, (_, d) => `<span${m === 11 && d > 23 ? ` class="onair"` : ""}>${d + 1}</span>`).join("")}`).join("")}</div><p><span>het is weer bijna tijd voor ...</span><strong>de Top2000</strong></p></section>`;
  // The calendar as it is after t ms: the days lie around a wheel that you see from the side it turns to. Its middle is the
  // middle of the red week; nothing comes after that, so there's room for the words below it.
  function place(el, t) {
    const days = el.firstChild, words = el.lastChild, H = el.clientHeight, part = (from, ms) => Math.max(0, Math.min(1, (t - from) / ms));
    if (el.wheel?.H !== H || el.wheel.W !== el.clientWidth) {   // where everything lies, measured once
      const week = days.querySelectorAll(".onair"), from = week[0].offsetTop, tall = week[6].offsetTop + week[6].offsetHeight - from, gap = 36;
      const top = Math.max(16, (H - 60 - tall - gap - words.offsetHeight) / 2);      // the week and the words: together in the middle
      const all = [...days.children].map((d) => ({ d, at: d.offsetTop + d.offsetHeight / 2 }));
      el.wheel = { H, W: el.clientWidth, all, mid: top + tall / 2, R: Math.max(tall * .72, top + tall / 2 - 8), start: all[0].at, end: from + tall / 2 };
      words.style.top = `${top + tall + gap - 6}px`;
    }
    const { all, mid, R, start, end } = el.wheel, back = 95, ease = (x) => x * x * (3 - 2 * x);
    const spin = (x) => (x < .08 ? (x * x) / .16 : x - .04) / .96;      // let go: up to speed in no time
    const where = (t) => { const x = (t - KICK) / ROLL; return x <= 0 ? start - back * ease(Math.max(0, Math.min(1, (t - 200) / (KICK - 200)))) : end - (end - start + back) * (1 - spin(Math.min(1, x))) ** 4; };
    const now = where(t), speed = (Math.abs(where(t + 4) - where(t - 4)) / 8) * pace();      // px per ms
    const streak = (px) => ({ px, ink: `rgba(255, 255, 255, ${(1 - px / 42).toFixed(2)})`, shade: px < 1 ? "none" : [1, 2, 3, 4, 5, 6].map((n) => n / 6).flatMap((k) => [-1, 1].map((w) => `0 ${(w * k * px).toFixed(1)}px rgba(255, 255, 255, ${(.36 - k * .28).toFixed(2)})`)).join(", ") });
    const day = streak(Math.min(30, speed * 7)), month = streak(Math.min(9, speed * 3));      // fast: it blurs into streaks, the months less, so that you can read them
    for (const { d, at } of all) {
      const a = (at - now) / R, on = Math.abs(a) < 1.5, c = Math.cos(a);
      if (!on) { if (d.style.visibility) d.style.visibility = ""; continue; }
      d.style.visibility = "visible"; d.style.opacity = Math.min(1, c * 1.25).toFixed(3); const { px, ink, shade } = d.tagName === "B" ? month : day;
      d.style.textShadow = shade; d.style.color = ink;
      d.style.transform = `translateY(${(mid + R * Math.sin(a) - at).toFixed(2)}px) scale(${(.72 + .28 * c).toFixed(3)}, ${(c * (.72 + .28 * c) * (1 + px / 60)).toFixed(3)})`;
    }
    words.firstChild.style.opacity = part(WORDS, FADE);
    words.lastChild.style.opacity = part(NAME, FADE);
  }
  function roll(el) {                                           // done: it stands still, all the words are there
    const mine = (intro = {});
    el.done = el.matches(".calm");
    if (el.done) return place(el, END);                         // seen before: how it ends
    let t = matchMedia("(prefers-reduced-motion: reduce)").matches ? KICK + ROLL : 0, last = null;
    const step = (now) => {
      if (intro !== mine || !el.isConnected) return;
      t += Math.min(50, now - (last ?? now)) * pace(); last = now;       // a hitch doesn't make it jump
      place(el, t);
      if (t < END) requestAnimationFrame(step); else el.done = true;
    };
    requestAnimationFrame(step);
  }
  // The first cards with Spotify linked share one stage that stays put while you go from one to the other (.pair in glass.css).
  // The first (.mosaic): two lines, then the covers of all your votes of this year pop up one by one (each album once); they're
  // looked up while the calendar rolls. The second (.made): which of them made the list.
  // Then (.spin) those that did become a wheel.
  const plus = (n) => `${n > 0 ? "+" : "−"}${num(Math.abs(n))}`;
  const named = (x) => `<b>${esc(x.a)}</b> met <b>${esc(x.t)}</b>`, moved = (x) => `<em><i class="${x.by > 0 ? "up" : "down"}">${plus(x.by)}</i> naar plek ${num(x.pos)}</em>`;
  function chose(of) {                                          // the country's own biggest climber, highest new one or biggest faller
    const x = told.f.country[of];
    if (!x) return "";
    return `<h3>Nederland koos...</h3><p>${named(x)} ${of === "down" ? `werd op z’n plek gezet ${moved(x)}` : of === "up" ? `${moved(x)} als hoogste stijger` : `als hoogste binnenkomer <em>op <i class="entered">plek ${num(x.pos)}</i></em>`}</p>`;
  }
  const staged = (c) => c.wall || c.sift || c.chose || c.spin;
  function walled(cards, tune) {
    const { wall } = cards[0], top = cards.some((c) => c.spin) && told.f.country;
    return `<div class="pair" style="--n:${cards.length}"><div class="stage walled"><div><div class="head"><p><span class="total">Ruim 6.000.000 stemmen</span><span class="yours">${wall.length === 1 ? "En eentje daarvan?<br>Die is" : `En ${num(wall.length)} daarvan?<br>Die zijn`} van jou!</span></p><p class="ask">Maar wie heeft<br>de lijst gehaald?</p><button type="button" class="share" data-share aria-label="Deel deze pagina als afbeelding" title="Deel als afbeelding" hidden>${SHARE}</button></div><div class="lower"><div class="wall"><i class="shine"></i></div><p class="which"></p></div></div>${top ? `<div class="disc"></div><div class="duel"><div></div><div></div></div><button type="button" class="call" hidden></button><div class="lists"></div>` : ""}</div>
      ${cards.map((c, i) => `<section class="leaf ${c.wall ? "mosaic" : c.sift ? "made" : c.chose ? "chose" : "spin"}" style="grid-row:${i + 1}">${tune(c.quiet ? null : c.hear || c.song)}</section>`).join("")}</div>`;
  }
  function covers() {                                           // -> [[address, song]], in any order; the same one until you start again
    return (told.covers ||= (async () => {
      const list = told.f.fresh.map((s) => [Math.random(), s]).sort((a, b) => a[0] - b[0]).map((x) => x[1]), found = new Map(), later = [], queue = [...list];
      const one = async (s, again) => { const url = await T2kLink.sleeve(s); if (url) found.set(s, url); else if (again) later.push(s); };
      await Promise.all([0, 1].map(async () => { while (queue.length) await one(queue.shift(), true); }));      // two at a time: Spotify refuses more
      if (later.length) await wait(1500);
      for (const s of later) await one(s);
      const by = new Map();                                     // two songs of one album: the higher one
      for (const s of list) { const url = found.get(s); if (url && (!by.has(url) || told.f.rank(s) < told.f.rank(by.get(url)))) by.set(url, s); }
      told.shown = new Map(list.filter((s) => found.has(s)).map((s) => [s.id, by.get(found.get(s)).id]));      // whose cover stands for which song
      return [...by].map(([url, s]) => [url.replace("ab67616d0000b273", "ab67616d00001e02"), s]);      // 300 px is plenty
    })());
  }
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  function tiled(n, w, h, gap) {                                // n squares in w x h, as big as they can be -> { cols, size }
    let best = { cols: 1, size: 0 };
    for (let cols = 1; cols <= n; cols++) { const rows = Math.ceil(n / cols), size = Math.min((w - (cols - 1) * gap) / cols, (h - (rows - 1) * gap) / rows); if (size > best.size) best = { cols, size }; }
    return best;
  }
  // Going over the covers with the mouse or your finger, in any direction and at once: that song below them. Only a flick up or down
  // turns the page. A tap shows the song too; none of them
  // leads out of the story. The one you're at gives light: the further away, the darker the others.
  function browse(wall, which) {
    let on = null, go = null;                                   // the cover you're at, the finger that's down: { x, y, t }
    const shine = wall.querySelector(".shine");
    const light = () => {
      const all = [...wall.querySelectorAll("button")], mid = (b) => [b.offsetLeft + b.offsetWidth / 2, b.offsetTop + b.offsetHeight / 2];
      shine.classList.toggle("on", Boolean(on));
      if (!on) { for (const b of all) b.style.setProperty("--dark", b.low || 0); return; }
      const [x, y] = mid(on), far = Math.hypot(wall.offsetWidth, wall.offsetHeight) * .62;
      shine.style.translate = `${x}px ${y}px`;
      for (const b of all) { const [u, v] = mid(b); b.style.setProperty("--dark", b === on ? 0 : Math.max(b.low || 0, Math.min(.74, .16 + .62 * (Math.hypot(u - x, v - y) / far) ** .8)).toFixed(2)); }
    };
    const pick = (b) => {
      if (b === on || (b && wall.matches(".busy"))) return;
      on?.classList.remove("at"); on = b; on?.classList.add("at"); light(); write();
      if (b) wall.dispatchEvent(new Event("looked", { bubbles: true }));      // the page doesn't go on by itself for a moment
    };
    const write = () => {
      const b = on;
      which.innerHTML = b ? `<b>${esc(song(b.dataset.vote).t)}</b><span>${esc(song(b.dataset.vote).a)}</span>${wall.closest(".asked") && told.f.nl(song(b.dataset.vote)) ? `<em>#${told.f.nl(song(b.dataset.vote))}</em>` : ""}` : wall.answer || "";      // which of them made the list: its place too
      for (const el of which.children) { const k = el.clientWidth / el.scrollWidth; if (k < 1) el.style.fontSize = `${Math.max(.6, k * .99) * parseFloat(getComputedStyle(el).fontSize)}px`; }      // a long one gets smaller
    };
    wall.clear = () => { pick(null); write(); };
    const under = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest(".wall button");
    wall.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" || wall.matches(".busy")) return;
      e.stopPropagation(); go = { x: e.clientX, y: e.clientY, t: e.timeStamp }; pick(e.target.closest("button") || on);
    });
    wall.addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse") return pick(under(e) || on);
      if (go) { e.stopPropagation(); pick(under(e) || on); }    // no other tab
    });
    wall.addEventListener("touchmove", (e) => { if (go) e.stopPropagation(); }, { passive: true });      // no other page
    wall.addEventListener("contextmenu", (e) => e.preventDefault());      // holding your finger still is looking too
    wall.addEventListener("pointerup", (e) => {
      if (!go) return;
      const dx = e.clientX - go.x, dy = e.clientY - go.y, ms = Math.max(1, e.timeStamp - go.t);
      if (ms < 350 && Math.abs(dy) > 45 && Math.abs(dy) > 1.3 * Math.abs(dx) && Math.abs(dy) / ms > .35) { pick(null); turn(dy < 0 ? 1 : -1); }
    });
    wall.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") pick(null); });
    wall.addEventListener("focusin", (e) => { if (e.target.matches(":focus-visible")) pick(e.target); });
    for (const t of ["pointerup", "pointercancel"]) wall.addEventListener(t, () => { setTimeout(() => (go = null)); });      // after the touch events of the same moment
  }
  const popUp = (leaf) => (leaf.up ||= poppingUp(leaf, leaf.previousElementSibling));
  async function poppingUp(leaf, stage) {
    const head = stage.querySelector(".head"), wall = stage.querySelector(".wall"), [total, yours] = stage.querySelectorAll(".head span");
    const art = covers(), calm = () => leaf.matches(".calm"), pause = async (ms) => { for (let t = 0; t < ms / pace() && !calm(); t += 50) await wait(50); };      // calm: seen before, also if you left halfway
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { leaf.classList.add("calm"); stage.classList.add("calm"); }
    await pause(350);
    total.classList.add("on"); await pause(1500);
    yours.classList.add("on"); await pause(1500);
    const imgs = (await Promise.all((await art).map(async ([url, s]) => {
      const img = new Image();
      img.draggable = false; img.crossOrigin = "anonymous"; img.alt = `${s.t} - ${s.a}`; img.src = url;      // crossOrigin: so that it may go in the image you share
      try { await img.decode(); return [img, s]; } catch { return null; }
    }))).filter(Boolean);
    if (!imgs.length) { leaf.up = null; told.covers = null; return; }      // Spotify gave nothing: again the next time you come here
    if (!leaf.isConnected) return;
    const css = getComputedStyle(stage), size = () => {
      const room = stage.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) - head.offsetHeight - 30 - stage.querySelector(".which").offsetHeight, t = tiled(imgs.length, stage.firstChild.clientWidth, room, 4);
      wall.style.setProperty("--size", `${Math.floor(t.size * 10) / 10}px`); wall.style.width = `${t.cols * (Math.floor(t.size * 10) / 10 + 4)}px`;
    };
    const was = head.getBoundingClientRect().top;
    wall.append(...imgs.map(([img, s]) => { const b = document.createElement("button"); b.type = "button"; b.dataset.vote = s.id; b.append(img); return b; }));
    size(); new ResizeObserver(() => { if (stage.isConnected) { size(); stage.again?.(); } }).observe(stage);
    if (!calm()) head.animate({ translate: [`0 ${was - head.getBoundingClientRect().top}px`, "0 0"] }, { duration: 600 / pace(), easing: "cubic-bezier(.3, .7, .2, 1)" });      // from the middle to above the covers
    browse(wall, stage.querySelector(".which"));
    const order = [...wall.querySelectorAll("button")].sort(() => Math.random() - .5);
    for (const [i, b] of order.entries()) {
      b.style.setProperty("--turn", `${Math.round(Math.random() * 50 - 25)}deg`);
      b.style.animationDelay = `${(450 + i * Math.min(90, 3200 / order.length)) / pace()}ms`;
    }
    stage.querySelector(".share").hidden = false;
    leaf.popped = calm() ? 0 : performance.now() + 4200 / pace();      // when they're all there
  }
  // Which of the covers made the list of that year: they all go dark and the question comes up; a light jumps around, faster and faster,
  // and then the ones that made it stay lit, one by one, slower and slower.
  function answer({ made, fresh }) {                            // under the covers when it's done, until you look at one
    const p = made.length / fresh.length;
    return [`${num(made.length)} van de ${num(fresh.length)}`, p < .25 ? "De mainstream pakt jou mooi niet!" : p < .35 ? "Je hebt een duidelijk eigen smaak!" : p < .5 ? "Bijna de helft!" : p < .8 ? "Lekker bezig!" : "Dus jij bent die gemiddelde Nederlander ;)"];
  }
  let sifting = null;                                           // the one that's running
  const LOST = .92;                                             // a vote that didn't make it
  const dim = (b, v) => { b.low = v; b.style.setProperty("--dark", v); };
  function sifted(stage, on = true) {                           // how it ends; on = false: all of them light again
    stage.classList.toggle("asked", on); stage.classList.remove("seeking", "hush", "wheeled", "spun", "calls"); stage.again = null;
    const wall = stage.querySelector(".wall"), [b, span] = answer(told.f);
    wall.answer = on ? `<b class="told">${b}</b><span class="told">${span}</span>` : "";
    wall.classList.remove("busy"); wall.clear?.();
    for (const b of stage.querySelectorAll(".wall button")) { b.classList.remove("hi"); dim(b, on && !told.f.nl(song(b.dataset.vote)) ? LOST : 0); }
  }
  async function sift(leaf, stage) {
    const mine = (sifting = {}), wall = stage.querySelector(".wall"), over = () => sifting !== mine || !stage.isConnected;
    const pause = async (ms) => { for (let t = 0; t < ms / pace() && !over(); t += 30) await wait(30); };
    stage.classList.remove("asked", "wheeled", "spun", "calls"); stage.classList.add("seeking"); stage.again = null; wall.answer = ""; wall.clear?.();
    await popUp(leaf.previousElementSibling);
    if (over()) return;
    if (leaf.matches(".calm") || matchMedia("(prefers-reduced-motion: reduce)").matches) return sifted(stage);
    const all = [...wall.querySelectorAll("button")], mix = (l) => l.map((b) => [Math.random(), b]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const made = mix(all.filter((b) => told.f.nl(song(b.dataset.vote)))), stay = new Set();
    const seek = (part) => mix(all.filter((b) => !stay.has(b))).forEach((b, j, l) => { const on = j < l.length * part; b.classList.toggle("hi", on); dim(b, on ? 0 : LOST); });
    wall.classList.add("busy");                                 // no looking at the covers now
    await pause(350);
    if (over()) return;
    stage.classList.add("hush"); for (const b of all) dim(b, LOST);      // the lights go out, slowly
    await pause(900);
    if (over()) return;
    stage.classList.add("asked");
    await pause(1500);
    stage.classList.remove("hush");
    for (let e = 0; e < 2800 && !over();) {                     // the time to read it; at full speed after 2 seconds
      seek(.2);
      const ms = 75 + 420 * (1 - Math.min(1, e / 2000)) ** 2;
      await pause(ms); e += ms;
    }
    const beat = Math.min(1, 15 / made.length), gaps = made.map((_, i) => beat * (260 + 400 * (i / made.length) ** 2)), END = gaps.reduce((n, ms) => n + ms, 0) + 700;
    for (let e = 0, i = 0, lock = 300, next = 0; e < END && !over();) {
      if (e >= next) { seek(.2 * (1 - e / END)); for (const b of stay) b.classList.remove("hi"); next = e + 90 + 330 * (e / END) ** 2; }
      if (i < made.length && e >= lock) { const b = made[i]; stay.add(b); b.classList.add("hi"); dim(b, 0); lock = e + gaps[i++]; }
      const ms = Math.max(30, Math.min(next, i < made.length ? lock : next) - e);
      await pause(ms); e += ms;
    }
    if (!over()) sifted(stage);
  }
  // The covers that made the list close up to a new wall, which drops off the page; then a wheel of fortune of them pops up, only its top. It keeps
  // turning while you read who rose the most in the whole country (.chose), until you swipe: then it slows down and stops at your biggest
  // climber (.spin). The same for the highest new one and the biggest faller. A while later a bubble asks you to swipe to the list of all of them.
  const FORM = 450, CLOSED = 1450, DROP = 1800, OUT = 3300, UP = 4150, TURNS = 3700;      // ms, only the first time: a new wall, it drops, out of sight, the wheel popped up; it starts to turn
  const FULL = .0022, HASTE = 600, WIDE = 600, PEEKS = 2600;    // radians per ms; ms: to its last bit of speed, the winner gets wide, the bubble after it stopped
  const part = (t, from, to) => Math.max(0, Math.min(1, (t - from) / (to - from))), soft = (x) => x * x * (3 - 2 * x), mid = (a, b, k) => a + (b - a) * k;
  // From here (at, at this speed) to the next time that song is on top, at least half a turn away: { stop: when, where(t) }.
  function brakes(at, speed, song) {
    const round = 2 * Math.PI, way = 3.8 + ((((song - at - 3.8) % round) + round) % round), top = FULL + .0023 * ((way - 3.8) / round), on = (HASTE * (speed + top)) / 2, slow = (3 * (way - on)) / top;
    return { stop: HASTE + slow, where: (t) => at + (t < HASTE ? speed * t + ((top - speed) * t * t) / (2 * HASTE) : t < HASTE + slow ? on + ((top * slow) / 3) * (1 - (1 - (t - HASTE) / slow) ** 3) : way) };
  }
  function ring(W, H, n) {                                      // the wheel on a page of W x H: { R: its radius, D: a cover, y: its middle, S: the cover it stops at }
    const w = Math.min(W / 3.2, H * .2, 200), D = w * 1.9, R = w / (2 * Math.sin(Math.PI / n));      // w: a piece at the rim; three of them and a bit of two more, down to the tabs
    return { R, D, y: H - 66 - D + R, S: 2 * R * Math.sin((3 * Math.PI) / n) };
  }
  function piece(k, R, D, n, wide = 0) {                                  // the outline of a cover, in parts of it: k = 0 the whole square, 1 a piece of the wheel; wide = 1: over the pieces beside it too
    const half = mid(Math.PI / n + .4 / R, (3 * Math.PI) / n, wide), all = [], at = (far, x, y, j) => { const a = half * j; all.push([mid(x, .5 + (far * Math.sin(a)) / D, k), mid(y, (R - far * Math.cos(a)) / D, k)]); };      // .4: no hairlines in between
    for (let j = -4; j <= 4; j++) at(R, .5 + j / 8, 0, j / 4);
    for (let j = 1; j >= -1; j--) at(Math.max(0, R - D), .5 + j / 2, 1, j);
    return all;
  }
  const spins = () => told.cards.filter((c) => c.spin);
  function disc(stage) {                                        // its covers, from where they are on the wall
    const box = stage.querySelector(".disc"), wall = stage.querySelector(".wall"), acts = spins(), shown = (c) => String(told.shown.get(c.song.id));
    const all = [...wall.querySelectorAll("button")], cx = wall.offsetWidth / 2, cy = wall.offsetHeight / 2;
    let kept = all.filter((b) => told.f.nl(song(b.dataset.vote))).map((b) => ({ b, x: b.offsetLeft + b.offsetWidth / 2, y: b.offsetTop + b.offsetHeight / 2, s: b.offsetWidth }));
    for (const b of all) b.classList.toggle("kept", kept.some((k) => k.b === b));
    for (const c of acts) if (c.song && !kept.some((k) => k.b?.dataset.vote === shown(c))) kept.push({ b: null, c, x: cx, y: cy, s: 0 });      // no cover of it: its name
    const t = tiled(kept.length, wall.offsetWidth, wall.offsetHeight, 4), size = Math.min(t.size, 2 * all[0].offsetWidth), rows = Math.ceil(kept.length / t.cols);
    kept.forEach((k, i) => {                                    // its place on the new wall, the last row in the middle too
      const row = Math.floor(i / t.cols), many = Math.min(t.cols, kept.length - row * t.cols);
      Object.assign(k, { gx: cx + (i % t.cols - (many - 1) / 2) * (size + 4), gy: cy + (row - (rows - 1) / 2) * (size + 4), gs: size });
    });
    kept.sort((p, q) => Math.atan2(p.gx - cx, cy - p.gy) - Math.atan2(q.gx - cx, cy - q.gy));      // each goes to its own side of the wheel
    const n = kept.length * Math.ceil(14 / kept.length);        // a few songs: more than once, or the wheel is bare
    const list = Array.from({ length: n }, (_, i) => {
      const k = kept[i % kept.length], el = document.createElement("i");
      if (k.b) el.append(k.b.querySelector("img").cloneNode()); else el.innerHTML = `<b>${esc(k.c.song.t)}</b>`;
      return { el, x: wall.offsetLeft + k.x, y: wall.offsetTop + k.y, s: k.s, gx: wall.offsetLeft + k.gx, gy: wall.offsetTop + k.gy, gs: k.gs, late: Math.random(), way: Math.random() * 2 - 1 };
    });
    const wins = acts.map((c) => c.song ? kept.findIndex((k) => (k.b ? k.b.dataset.vote === shown(c) : k.c === c)) : -1);
    const hub = document.createElement("u");
    box.replaceChildren(...list.map((c) => c.el), hub);
    for (const w of wins.filter((w) => w >= 0)) {                                     // the ones that get big: a sharper copy
      const img = list[w].el.firstChild, sharp = new Image();
      if (!img.src?.includes("ab67616d00001e02")) continue;
      sharp.crossOrigin = "anonymous"; sharp.src = img.src.replace("ab67616d00001e02", "ab67616d0000b273"); sharp.decode().then(() => (img.src = sharp.src), () => {});
    }
    return { list, wins, hub };
  }
  function wheelAt(stage, d, m, t) {                            // m: what it does on this page, see wheel(); at time t
    const W = stage.clientWidth, H = stage.clientHeight, n = d.list.length, { first, own, page, stop } = m;
    const close = part(t, FORM, CLOSED), wall = first && t < OUT, x = first ? part(t, OUT, UP) - 1 : 0, wins = own ? soft(part(t, stop, stop + WIDE)) : 0, sheds = m.sheds === null ? 0 : 1 - soft(part(t, 0, 450)), light = Math.max(wins, sheds), star = d.wins[sheds ? m.sheds : page];
    const { R, D, y: rest, S } = ring(W, H, n), y = rest + (R - rest + H + 40) * -(2.4 * x ** 3 + 1.4 * x ** 2), shape = (k, lit) => `polygon(${piece(k, R, mid(D, S, lit), n, lit).map(([u, v]) => `${(u * 100).toFixed(2)}% ${(v * 100).toFixed(2)}%`).join()})`, whole = shape(1, 0);
    const at = m.at - .5 * x ** 2;
    d.list.forEach((c, i) => {
      const a = (i / n) * 2 * Math.PI + at, angle = Math.atan2(Math.sin(a), Math.cos(a)), lit = i === star ? light : 0;
      const B = i === star ? S : D * 1.25, size = wall ? mid(c.s, c.gs, soft(close)) : mid(D, S, lit), far = R - size / 2;
      const f = wall ? Math.max(0, t - DROP - 420 * (1 - c.gy / H) - 160 * c.late) : 0, down = Math.min(3 * H, (.0024 * f - .5) * f * (H / 915));      // a little hop, then it falls; the lowest go first
      const px = wall ? mid(c.x, c.gx, soft(close)) + .1 * c.way * f : W / 2 + far * Math.sin(angle), py = wall ? mid(c.y, c.gy, soft(close)) + down : y - far * Math.cos(angle), tilt = wall ? .0011 * c.way * f : angle;
      c.el.classList.toggle("best", i === star);
      c.el.style.cssText = py - size > H ? "visibility:hidden" : `width:${B}px;height:${B}px;transform:translate(${px - B / 2}px,${py - B / 2}px) rotate(${tilt}rad) scale(${size / B});opacity:${i === star ? 1 : 1 - .62 * light}`;
      const cut = wall ? "none" : lit ? shape(1, lit) : whole;
      if (c.cut !== cut) c.el.firstChild.style.clipPath = c.cut = cut;
    });
    const dark = R - .04 * D;                                   // towards its middle the wheel fades into the dark
    d.hub.style.cssText = `left:${W / 2 - dark}px;top:${y - dark}px;width:${2 * dark}px;height:${2 * dark}px;--in:${((100 * (R - D)) / dark).toFixed(1)}%;--on:${wall ? 0 : 1}`;
    const [asks, tells] = stage.querySelectorAll(".duel > div"), head = stage.querySelector(".head");
    const says = sheds ? m.sheds : page;                       // first the words of the page before go
    if (tells.said !== says) { const c = spins()[says]; tells.said = says; tells.innerHTML = `<p class="mine">${c.mine}</p><strong class="${c.of}" style="--len:${Math.max(4, c.big.length)}">${c.big}</strong><em>${c.spot}</em>${c.song ? `<b>${esc(c.song.t)}</b><span>${esc(c.song.a)}</span>` : ""}`; }
    tells.style.opacity = sheds || 1;
    stage.querySelector(".duel").style.top = `${head.offsetTop}px`; tells.firstChild.style.height = `${head.offsetHeight}px`;
    if (asks.said !== page) { asks.said = page; asks.innerHTML = chose(spins()[page].of); }
    asks.style.opacity = own ? (m.read ? 1 - soft(part(t, 0, 600)) : 0) : 1;
    [...asks.children].forEach((el, i) => { const from = (first ? TURNS : 450) + i * 500; el.style.opacity = own ? 1 : part(t, from, from + 700); });
    [...tells.children].forEach((el, i) => { const from = stop + [0, 100, 300, 500, 650][i], k = sheds ? 1 : own ? soft(part(t, from, from + 700)) : 0; el.style.opacity = k; el.style.translate = `0 ${(1 - k) * 18}px`; });
    stage.classList.toggle("spun", own && t >= stop); stage.classList.toggle("none", own && !spins()[page].song); stage.classList.toggle("calls", own && t >= stop + PEEKS);
    stage.querySelector(".lists").style.bottom = `${H - rest + R + 14}px`;      // clear of the wheel
    if (own && t >= stop + PEEKS) {                                             // the bubble: between the words and the wheel, or on the wheel when there's no room
      const call = stage.querySelector(".call"), low = rest - R - 34, free = low - call.offsetHeight - 10 > head.offsetTop + tells.offsetHeight;
      call.style.bottom = free ? `${H - low}px` : "calc(104px + env(safe-area-inset-bottom))";
    }
  }
  async function wheel(leaf, stage, plays) {                    // plays: starts the song of the page, not before you see which one it is
    const own = leaf.matches(".spin"), page = [...document.querySelectorAll(".leaf.spin")].indexOf(own ? leaf : leaf.nextElementSibling);
    const mine = (sifting = {}), still = matchMedia("(prefers-reduced-motion: reduce)").matches, calm = still || leaf.matches(".calm"), over = () => sifting !== mine || !stage.isConnected;
    await popUp(stage.nextElementSibling);
    if (over() || !stage.querySelector(".wall button")) return;
    const was = stage.matches(".wheeled") ? stage.wheel : null, sheds = stage.matches(".spun") ? was.page : null;      // what it did on the page you come from
    if (!was) sifted(stage);
    let d = disc(stage), last = null, t = 0;
    const m = (stage.wheel = { own, page, first: !own && !page && !calm && !was, at: was?.at || 0, speed: was?.speed || 0, sheds, read: Boolean(was && !was.own && was.page === page) });
    const song = -Math.max(0, d.wins[page]) * ((2 * Math.PI) / d.list.length), plan = own && (calm ? { stop: 0, where: () => song } : brakes(m.at, m.speed, song));
    if (own) m.stop = plan.stop;
    if (calm) { t = own ? WIDE + PEEKS : 1700; if (own) { m.at = song; m.sheds = null; } }
    stage.classList.remove("asked"); stage.classList.add("wheeled"); stage.spin = page;
    const lists = stage.querySelector(".lists");
    lists.innerHTML = `<p class="mine" style="height:${stage.querySelector(".head").offsetHeight}px">${spins()[page].every}</p><div class="slab"><ul class="rows" tabindex="0">${spins()[page].list.map((s) => { const n = told.f.step(s), spot = `plek ${num(told.f.nl(s))}`; return `<li><span><b>${esc(s.t)}</b><small>${esc(s.a)}</small></span><em>${n ? `<i class="${n > 0 ? "up" : "down"}">${plus(n)}</i><small>naar ${spot}</small>` : `<i class="entered">${spot}</i>`}</em></li>`; }).join("")}</ul></div>`;
    lists.style.top = `${stage.querySelector(".head").offsetTop}px`; goesOn(lists.querySelector(".rows"));
    const call = stage.querySelector(".call"); call.textContent = spins()[page].call; call.hidden = spins()[page].list.length < 2;      // one song: you've just seen it
    stage.again = () => { d = disc(stage); wheelAt(stage, d, m, t); };
    const step = (now) => {
      if (over()) return;
      const ms = Math.min(50, now - (last ?? now)); last = now; t += own && t < m.stop ? ms : ms * pace();      // the slider is about the words: the wheel itself always turns and brakes at the same speed
      if (own) { const at = plan.where(t); if (ms) m.speed = Math.min(FULL, Math.max(0, (at - m.at) / ms)); m.at = at; }
      else if (!still && !(m.first && t < TURNS)) { m.speed = Math.min(FULL, m.speed + (FULL * ms) / 1000); m.at += m.speed * ms; }
      wheelAt(stage, d, m, t); m.turns = !own && (still || calm || !m.first || t >= TURNS); m.told = !own && (still || calm || t >= (m.first ? TURNS : 450) + stage.querySelector(".duel > div").children.length * 500 + 200);      // told: all its words are there
      if (plays && t >= (own ? m.stop : m.first ? TURNS - 1300 : 0)) { plays(); plays = null; }
      if (own ? t < m.stop + PEEKS : !still) requestAnimationFrame(step);      // on the pages in between it turns until you swipe
    };
    wheelAt(stage, d, m, t); requestAnimationFrame(step);
  }
  // On a page where the wheel stopped, all of them (climbers, or whatever it's about) are on the left: a swipe brings them (a bubble says
  // so, .call), and one to either side takes them away. With a mouse: a click. No other tab from there.
  function listed(stage, on) {
    if (on === stage.matches(".listed")) return;
    stage.classList.toggle("listed", on);
  }
  function sideways(box, stage) {
    const lists = stage.querySelector(".lists"), here = () => box.querySelectorAll(".leaf")[told.at]?.matches(".spin");
    let go = null, swiped = false;                              // the finger that's down: { x, y, t, dx: how far to the side }
    if (!lists) return;
    box.addEventListener("pointerdown", (e) => { swiped = false; go = null; if (!here() || e.pointerType === "mouse") return; e.stopPropagation(); if (stage.matches(".spun:not(.none)")) go = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0 }; });
    box.addEventListener("pointermove", (e) => {
      if (!go || e.pointerId !== go.id) return;
      const dx = e.clientX - go.x, dy = e.clientY - go.y;
      if (!go.dx) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
        if (Math.abs(dy) >= Math.abs(dx)) return (go = null);
        swiped = true; stage.classList.add("drags");
      }
      go.dx = dx;
      stage.style.setProperty("--open", Math.max(0, Math.min(1, stage.matches(".listed") ? 1 - Math.abs(dx) / stage.clientWidth : dx / stage.clientWidth)));      // 0: away, 1: there
    });
    const end = (e) => {
      if (!go || e.pointerId !== go.id) return;
      const { dx, t } = go, open = stage.matches(".listed"), far = Math.abs(dx) > stage.clientWidth / 5 || (Math.abs(dx) > 24 && Math.abs(dx) / Math.max(1, e.timeStamp - t) > .4);
      go = null;
      if (!dx) return;
      stage.classList.remove("drags"); void lists.offsetWidth; stage.style.removeProperty("--open");
      if (far && (open || dx > 0)) listed(stage, !open);
    };
    for (const t of ["pointerup", "pointercancel"]) box.addEventListener(t, end);
    let x = 0, y = 0;                                           // on the list itself too, before the browser takes the finger for scrolling
    lists.addEventListener("touchstart", (e) => { ({ clientX: x, clientY: y } = e.touches[0]); }, { passive: true });
    lists.addEventListener("touchmove", (e) => { const f = e.touches[0]; if (e.cancelable && (go?.dx || Math.abs(f.clientX - x) > Math.abs(f.clientY - y))) e.preventDefault(); }, { passive: false });
    stage.addEventListener("click", (e) => { if (!swiped && !sliding && box.querySelectorAll(".leaf")[told.at]?.matches(".chose") && (stage.wheel?.turns || !stage.querySelector(".wall button"))) turn(1); });      // while it turns: a tap stops it, like a swipe up
    stage.addEventListener("click", (e) => { if (!swiped && stage.matches(".spun:not(.none)") && !e.target.closest(".share") && !(stage.matches(".listed") && e.target.closest(".rows"))) listed(stage, !stage.matches(".listed")); });
    box.addEventListener("keydown", (e) => { if (["ArrowLeft", "ArrowRight"].includes(e.key) && stage.matches(".spun:not(.none)")) listed(stage, e.key === "ArrowLeft"); });
  }
  // The dots are a quick scroller: drag along them (or tap one) and the page follows; nothing plays until you let go.
  let scrub = false;
  function scrubBy(dots, arrive) {
    const to = (e) => {
      const r = dots.getBoundingClientRect(), n = dots.children.length, i = Math.max(0, Math.min(n - 1, Math.floor(((e.clientY - r.top - 10) / (r.height - 20)) * n)));      // 10: its padding
      if (i !== told.at) { told.at = i; $("#leaves").scrollTop = leafAt(i).offsetTop; [...dots.children].forEach((d, j) => d.classList.toggle("on", j === i)); }
    };
    dots.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation();                  // no swipe to another tab
      halt(); aim = null; bend(null, 0); scrub = true; dots.setPointerCapture(e.pointerId);
      $("#leaves").classList.add("scrub"); dots.classList.add("held"); $("#leaves").style.scrollSnapType = "none";
      to(e);
    });
    dots.addEventListener("pointermove", (e) => { if (scrub) to(e); });
    for (const t of ["pointerup", "pointercancel"]) dots.addEventListener(t, () => {
      if (!scrub) return;
      scrub = false;
      $("#leaves").scrollTop = leafAt(told.at).offsetTop; $("#leaves").classList.remove("scrub"); dots.classList.remove("held"); $("#leaves").style.scrollSnapType = "";
      arrive(told.at);
    });
  }
  const TRIAL = true;                                           // Wrapped is still an experiment: on every page the speed, once more and all over
  // Below the switch at the names: what you hear, and what to do for whole songs.
  const HOW = {
    whole: ["Je hoort hele nummers via jouw Spotify Premium."],
    again: ["Nu hoor je fragmenten. Hele nummers met Premium? Log nog één keer in.", "Hele nummers aanzetten", "data-relink"],
    clips: ["Nu hoor je fragmenten. Met Spotify Premium hoor je hele nummers.", "Koppel Spotify", "id=\"joinSp\""],
    premium: ["Je hoort fragmenten: dit Spotify-account heeft geen Premium. Heb je een ander account?", "Ander account koppelen", "data-relink"],
    guest: ["Je hoort fragmenten: je staat nog niet op de lijst voor hele nummers. Vraag de eigenaar om je toe te voegen."],
    browser: ["Je hoort fragmenten: hele nummers lukken in deze browser niet. Open Wrapped in Chrome of Safari.", "Probeer opnieuw", "data-whole"],
  };
  const howText = () => { if (!T2kEmbed.on() || !sound()) return ""; const [text, act, at] = HOW[T2kEmbed.how()] || HOW.browser; return `<small class="hint">${text}</small>${act ? `<button type="button" class="do" ${at}>${act}</button>` : ""}`; };
  const sayHow = () => { const el = $("#spHow"); if (el) el.innerHTML = howText(); };
  addEventListener("t2k-how", sayHow);
  let told = {};                                                // the story you're in: its facts, cards (chance picks their songs only once) and where you are
  let lamp = null;                                              // the searchlight that's on
  const land = () => told.cards.find((c) => c.world).world;     // { home, votes, stops }
  function shine(leaf, at) {                                    // at: "end" as it ends
    if (at === "end" && lamp?.leaf === leaf) return lamp.end();
    lamp?.stop();
    const name = T2kWorld.name(land().home), el = leaf.querySelector("strong"); el.textContent = name; el.style.setProperty("--len", Math.max(...name.split(" ").map((x) => x.length), 6));
    leaf.querySelector(".home p").textContent = telt(land().votes, "stem", "stemmen"); leaf.classList.toggle("close", GLOBE.close);
    leaf.classList.remove("pinned");
    lamp = T2kWorld.search(leaf.querySelector("canvas"), { ...land(), ...GLOBE, pace, found: () => leaf.classList.add("pinned") }); lamp.leaf = leaf; lamp.ready.then(mark);      // how long it takes is known by then
    if (at === "end" || leaf.matches(".calm")) lamp.end();
  }
  // The colour of each page: black, red or dark red (.t-black, .t-red, .t-wine), never the same twice in a row. Some have their own (TONE); the
  // pages that share the stage aren't in here: the covers are on black, the wheel on dark red (glass.css).
  const TONE = (c) => (c.tried || c.world ? "black" : c.missed ? "wine" : null), TONES = ["red", "black", "wine"];
  function tones(cards, before) {
    let last = before, k = 0;
    for (const [i, c] of cards.entries()) {
      const next = cards[i + 1] && TONE(cards[i + 1]);
      if (!(c.tone = TONE(c))) { while (TONES[k % 3] === last || TONES[k % 3] === next) k++; c.tone = TONES[k++ % 3]; }
      last = c.tone;
    }
  }
  function drawStory() {
    const who = me(), f = who && facts(who, wrapped), on = T2kEmbed.on() || T2kLink.linked();
    const other = who ? facts(who).wraps.filter((y) => y !== f.year).reverse() : [], latest = hooks.lists().own.years.at(-1);      // the latest first
    const skipped = who && !f.fresh.length, go = (y) => (y === latest ? "" : y);
    if (!T2kEmbed.on()) T2kEmbed.stop();                        // Spotify was linked just now
    if (told.f !== f) told = { f, cards: f && !skipped ? pages(f) : [], at: 0, seen: new Set(told.seen?.has(1) ? [1] : []) };      // seen: the pages you've been at, without animations from then on
    const pair = T2kLink.linked() && told.cards[0]?.wall && told.cards[1]?.sift, list = told.cards.filter((c) => (pair ? !c.flat : c.wall || !staged(c))), acts = pair ? list.filter(staged) : [];
    noRepeats(list, pair); tones(list.slice(acts.length), acts.some((c) => c.spin) ? "wine" : "black");
    told.kinds = ["begin", "kalender", ...(skipped ? ["niet gestemd"] : list.map((c) => kindOf(c, pair)))];
    const big = (t, unit) => `<h2 style="--len:${Math.max(String(t).replace(/&[^;]+;/g, "x").length, 3)}"><span class="fit">${t}</span>${unit ? ` <small>${unit}</small>` : ""}</h2>`;
    const all = who ? [...new Set([latest, f.year, ...other])].sort((a, b) => b - a) : [];
    const editions = all.length < 2 ? "" : `<div class="editions" role="group" aria-label="Welk jaar?">${all.map((y) => `<button type="button" class="hit chip${y === f.year ? " on" : ""}" data-wrapped="${go(y)}" aria-pressed="${y === f.year}">${y}</button>`).join("")}</div>`;      // the latest first
    const cover = `<section class="leaf cover"><div><p>${who ? esc(hooks.lists().own.name) : "Wrapped"}</p>${big(who ? esc(who.name) : "Wie?")}${picker(who, "Wie ben je?")}${editions}
      ${!who ? "" : on ? `<label class="switch"><span>Spotify speelt mee</span><input type="checkbox" role="switch" id="along"${sound() ? " checked" : ""}></label><div id="spHow">${howText()}</div>` : `<button type="button" class="do" id="joinSp">Koppel Spotify</button><small class="hint">om je nummers onderweg te horen</small>`}${TRIAL && chosen() ? `<div class="end"><button type="button" class="small" data-speeds>Kopieer snelheden</button></div>` : ""}</div>${who ? `<i class="swipe" aria-hidden="true"></i>` : ""}</section>`;
    const years = `<div class="end whens">${other.map((y) => `<button type="button" class="small" data-wrapped="${go(y)}">${y}</button>`).join("")}</div>`;
    const skip = `<section class="leaf skip"><div><h3>Maar jij hebt helaas niet gestemd...</h3><h3>Volgend jaar beter?</h3>${other.length ? `<p>Zie hier je Wrapped van andere jaren</p>${years}` : ""}</div></section>`;      // instead of all the cards
    const tune = (s) => s ? `<i class="tune" data-tune="${s.id}" hidden></i>` : "";      // the song that plays along; nothing to see
    const fallen = ({ quiet, song: s }) => `<section class="leaf tried" data-cover="${s.id}"><div><p class="name"><span lang="en">you tried so hard...</span><button type="button" class="share" data-share aria-label="Deel deze pagina als afbeelding" title="Deel als afbeelding">${SHARE}</button></p>
      <h3 style="--len:${Math.max(...s.t.split(/\s+/).map((w) => w.length))};--most:${s.t.length > 28 ? 9 : s.t.length > 16 ? 10.5 : 14}vw">${esc(s.t)}</h3><p class="by">${esc(s.a)}</p><div class="graph" role="img" aria-label="${esc(laps(f, s))}"></div><p class="name"><span lang="en">it didn't even matter...</span></p><p class="say">Ondanks jouw stem viel deze topper dit jaar uit de lijst</p></div>${tune(quiet ? null : s)}</section>`;
    const missed = ({ quiet, list, song: s }) => {
      const t = missing(list); let n = 0;
      return `<section class="leaf missed" style="--words:${t.words}ms;--names:${t.names}ms;--next:${NEXT}ms;--stamp:${STAMP}ms;--first:${IN}ms"><div><p class="name"><span>${list.length > 1 ? "Deze stemmen haalden" : "Deze stem haalde"} de lijst niet...</span><button type="button" class="share" data-share aria-label="Deel deze pagina als afbeelding" title="Deel als afbeelding">${SHARE}</button></p>
      <ul class="beams">${list.map(([x, w], i) => `<li style="--i:${i}"><button type="button" class="beam" data-own="${x.id}"><span><b>${esc(x.t)}</b><small>${esc(x.a)}</small></span></button><div class="stamps${w.length > 2 ? " many" : ""}">${w.map((p) => `<em style="--j:${n};--tilt:${TILT[n++ % TILT.length]}deg">${esc(p.name)}</em>`).join("")}</div></li>`).join("")}</ul>
      <p class="name also">Maar je vrienden stemden wel mee!</p></div>${tune(quiet ? null : s)}</section>`;
    };
    const globe = () => {
      const chips = (at, list, on) => list.map(([k, t]) => `<button type="button" class="hit chip${k === on ? " on" : ""}" data-${at}="${k}" aria-pressed="${k === on}">${t}</button>`).join("");
      return `<section class="leaf world${GLOBE.close ? " close" : ""}"><canvas aria-hidden="true"></canvas><div><p class="name"><span>Welk land is jouw favoriet?</span></p><div class="home" aria-live="polite"><strong></strong><p></p></div><details class="trying"><summary>Kies de kaart</summary><div>${chips("near", [["", "Hele kaart"], ["1", "Ingezoomd"]], GLOBE.close ? "1" : "")}</div><div>${chips("land", Object.entries(T2kWorld.STYLES), GLOBE.style)}</div></details></div></section>`;
    };
    const leaf = ({ title, value, unit, text, list, all, sum, art, quiet, song: s }) => `<section class="leaf"${s || art ? ` data-cover="${(s || art).id}"` : ""}><div><p class="name"><span>${title}</span>${sum ? "" : `<button type="button" class="share" data-share aria-label="Deel deze pagina als afbeelding" title="Deel als afbeelding">${SHARE}</button>`}</p>${big(value, unit)}${text ? `<p class="say">${text}</p>` : ""}${sum ? `<div class="slab"><ul class="rows sum" tabindex="0">${sum.map(([k, v]) => `<li><span>${k}</span><em>${v}</em></li>`).join("")}</ul></div><div class="end"><button type="button" class="do" data-share>${SHARE}Delen</button><button type="button" class="small" data-again>Opnieuw</button></div>${other.length ? `<div class="end whens">${other.map((y) => `<button type="button" class="small" data-wrapped="${go(y)}">Jouw ${y}</button>`).join("")}</div>` : ""}` : ""}${list ? `<div class="slab"><ul class="rows${all ? " all" : ""}"${all ? "" : ' tabindex="0"'}>${list.map(([x, r]) => `<li><button type="button" class="srow${x === s ? " on" : ""}" data-own="${x.id}"><span><b>${esc(x.t)}</b> <small>${esc(x.a)}</small></span><em>${r}</em></button></li>`).join("")}</ul></div>` : ""}</div>${tune(quiet ? null : s)}</section>`;
    $("#extra").innerHTML = `<div class="story${on ? " dressed" : ""}" id="leaves" tabindex="0" aria-label="Wrapped, veeg omhoog voor de volgende pagina">${cover}${who ? calendar(f.year) : ""}${skipped ? skip : ""}${pair ? walled(acts, tune) : ""}${list.slice(acts.length).map((c) => (c.tried ? fallen(c) : c.missed ? missed(c) : c.world ? globe() : leaf(c)).replace('class="leaf', `class="leaf t-${c.tone}`)).join("")}</div>${who ? `<div class="dotsv" aria-hidden="true">${"<i></i>".repeat(2 + (skipped ? 1 : list.length))}</div>` : ""}${who ? `<i class="swipe goon" aria-hidden="true"></i><i class="fills" aria-hidden="true"><b></b></i>` : ""}${TRIAL && who ? `<b class="nr" aria-hidden="true"></b><div class="waits" role="group" aria-label="Autoplay van deze slide"><label><input type="checkbox">Autoplay</label><input type="range" min="0.5" max="15" step="0.5" aria-label="Autoplay in seconden"><b></b><button type="button" data-lock aria-label="Slide op slot"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7a3.5 3.5 0 0 1 7 0v3.5"/></svg></button></div>` : ""}${TRIAL && who ? `<div class="tempo" role="group" aria-label="Snelheid van de animaties"><button type="button" data-scale="page">Slide <b></b></button><button type="button" data-scale="all">Alles <b></b></button><input type="range" min="1" max="10" step="0.1" aria-label="Snelheid"></div><button type="button" class="reset replay" data-replay aria-label="Speel deze pagina opnieuw af" title="Speel deze pagina opnieuw af"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg></button><button type="button" class="reset" data-again aria-label="Terug naar het begin" title="Terug naar het begin"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11a8 8 0 1 1 2.3 6.2M4 5.5V11h5.5"/></svg></button>` : ""}`;
    for (const el of document.querySelectorAll(".tempo, .waits")) el.addEventListener("pointerdown", (e) => e.stopPropagation());      // no swipe to another tab
    halt(); aim = bent = null; held = false;
    seen?.disconnect();
    const leaves = [...document.querySelectorAll(".leaf")], dots = [...document.querySelectorAll(".dotsv i")];
    let here = null, since = 0;                                 // the page you're at, and from when
    const stage = $(".stage");
    const calm = (i) => {
      const l = leaves[i]; l.classList.add("calm");
      if (l.matches(".intro")) place(l, END); else if (l.matches(".mosaic")) stage.classList.add("calm"); else if (l.matches(".made") && l.previousElementSibling.up) sifted(stage);
      else if (l.matches(".tried")) draws(l, 1e6); else if (l.matches(".world")) shine(l, "end");
    };      // as it ends, also while it slides in
    const arrive = (i) => {
      if (here === i) return;
      if (here !== null && performance.now() - since > 1000) { told.seen.add(here); calm(here); }
      const first = here === null, onward = !first && here < i;
      here = told.at = i; since = performance.now(); mark(); free = 0; rest(); auto = first || onward;
      document.body.classList.toggle("bare", i > 0 && i < leaves.length - 1);      // no tabs in between (glass.css)
      if ($(".nr")) $(".nr").textContent = nrOf(told.kinds[i]);
      const leaf = leaves[i], cal = leaf.matches(".intro");
      for (const l of leaves.slice(i, i + 3)) dress(l);         // this one and the two to come
      falling = null; if (leaf.matches(".tried")) falls(leaf);
      if (leaf.matches(".world")) { if (lamp?.leaf !== leaf) shine(leaf); } else if (lamp && !lamp.done) { lamp.stop(); lamp = null; }
      intro = null; if (cal) roll(leaf);
      sifting = null; if (stage) listed(stage, false);
      if (leaf.matches(".mosaic")) { sifted(stage, false); popUp(leaf); }
      else if (leaf.matches(".made")) { calm(i - 1); sift(leaf, stage); }
      else if (leaf.matches(".chose, .spin")) { stage.nextElementSibling.classList.add("calm"); stage.classList.add("calm"); wheel(leaf, stage, leaf.matches(".spin") ? play : () => hear(acts[i - leaves.indexOf($(".mosaic"))].theirs, leaf)); }
      else if (cal && stage) covers();
      if (leaf.matches(".chose, .spin")) hear(null); else play();
    };
    told.arrive = arrive;
    // You do nothing for a while and the page has nothing more to show: a sign that there's more. The wheel gives a little hop, elsewhere
    // the arrow of the cover comes up. The pages go on by themselves once their animation is over (waitOf()), unless you went back to them; a bar
    // fills up meanwhile (.fills). Touch the page, or look at another cover, and it starts again after QUIET.
    let idle = 0, auto = false, from = 0, free = 0;              // from: since when the bar fills; free: not before then
    const urge = (on) => { const w = on && leaves[here].matches(".chose, .spin") && !matchMedia("(prefers-reduced-motion: reduce)").matches; stage?.classList.toggle("bounces", Boolean(w)); $(".goon")?.classList.toggle("on", on && !w); };
    const fill = (ms) => { const el = $(".fills"); from = ms ? performance.now() : 0; el?.style.setProperty("--for", `${ms}ms`); el?.classList.toggle("on", ms > 0); };
    const by = () => (auto && here > 0 && leaves[here + 1] ? Math.max(0, 1000 * waitOf(told.kinds?.[here])) : 0);
    const rest = () => { idle = 0; urge(false); if (from) fill(0); }, touched = () => { free = performance.now() + QUIET; rest(); };
    const shown = (l) => (l.matches(".cover") ? false : l.matches(".intro") ? Boolean(l.done) : l.matches(".mosaic") ? l.popped !== undefined && performance.now() > l.popped
      : l.matches(".made") ? stage.matches(".asked") && Boolean(stage.querySelector(".wall").answer) : l.matches(".chose") ? Boolean(stage.wheel?.told) : l.matches(".spin") ? stage.matches(".calls:not(.listed)") : l.matches(".tried") ? Boolean(l.done) : l.matches(".world") ? Boolean(lamp?.done) : l.matches(".missed") ? performance.now() - since > missing(told.f.nearly.slice(0, BARS)).all / pace() : performance.now() - since > 1200 / pace());
    clearInterval(waiting);
    waiting = setInterval(() => {
      if (!leaves[0].isConnected) return clearInterval(waiting);
      if (here === null || !leaves[here + 1]) return;
      if (document.hidden || sliding || held || scrub || document.querySelector("dialog[open]") || !(shown(leaves[here]) || (stage && performance.now() - since > 2e4))) return rest();      // 20 s: Spotify gave no covers, so nothing comes
      const ms = by(), now = performance.now();
      if (ms) {
        if (now < free) return;
        if (!from) fill(ms); else if (now - from >= ms) { auto = false; rest(); settle(here + 1, { w: CALM }); }
        return;
      }
      idle += 100;
      if (idle === URGE) urge(true);
    }, 100);
    for (const t of ["pointerdown", "pointerup", "touchmove", "touchend", "wheel", "keydown", "looked"]) $("#leaves").addEventListener(t, touched, { capture: true, passive: true });
    $("#leaves").addEventListener("pointermove", () => { if (!by()) rest(); }, { capture: true, passive: true });
    $(".waits")?.addEventListener("input", () => { const [on, range] = document.querySelectorAll(".waits input"); localStorage.setItem(WAITS, JSON.stringify({ ...waits(), [told.kinds[here]]: Number(range.value) * (on.checked ? 1 : -1) })); mark(); rest(); auto = true; free = performance.now() + 500; });
    const hear = (s, el) => (T2kEmbed.on() ? T2kEmbed.card(s, sound) : T2kLink.along(sound() ? s : null, el));
    const play = () => {
      const leaf = leaves[here], tune = leaf.querySelector("[data-tune]"), cal = leaf.matches(".intro");
      if (cal) hear(opening(), document.body); else hear(tune && song(tune.dataset.tune), tune);
    };
    seen = new IntersectionObserver((es) => {
      for (const e of es) {
        const i = leaves.indexOf(e.target);
        e.target.classList.toggle("in", e.isIntersecting);
        if (!scrub) dots[i]?.classList.toggle("on", e.isIntersecting);
        if (!e.isIntersecting) continue;
        if (!scrub) arrive(i);
      }
    }, { root: $("#leaves"), threshold: 0.6 });
    if (dots.length) scrubBy($(".dotsv"), arrive);
    if ($(".intro")) place($(".intro"), 0);
    for (const i of told.seen) if (leaves[i]) { calm(i); if (leaves[i].matches(".mosaic")) popUp(leaves[i]); }
    if (told.at) $("#leaves").scrollTop = told.at * $("#leaves").clientHeight;      // back from a song: the card you were at
    leaves.forEach((l) => seen.observe(l));
    T2kLink.drawn();
    for (const by of [turnByTouch, turnByWheel, turnByKey]) by($("#leaves"));
    if (stage) sideways($("#leaves"), stage);
    for (const r of document.querySelectorAll(".leaf .rows")) goesOn(r);
  }

  // The cover of the album behind the lower part of a card, once it has arrived.
  async function dress(leaf) {
    for (const b of leaf.querySelectorAll(".beam:not(.has)")) {  // the covers in the bars of .missed
      b.classList.add("has");
      T2kLink.sleeve(song(b.dataset.own)).then(async (url) => {
        b.classList.toggle("none", !url);                      // no cover: the words take its place
        if (!url) return b.classList.remove("has");
        const img = new Image(); img.crossOrigin = "anonymous"; img.alt = ""; img.src = url;
        await img.decode(); b.prepend(img);
      }).catch(() => {});
    }
    if (!leaf.dataset.cover || leaf.dataset.dress) return;
    leaf.dataset.dress = "1";
    const url = await T2kLink.sleeve(song(leaf.dataset.cover));
    if (!url) { delete leaf.dataset.dress; return; }
    const img = new Image();
    img.crossOrigin = "anonymous";                              // so that it may go in the image you share
    img.alt = ""; img.src = url;
    try { await img.decode(); } catch { return; }
    if (!leaf.isConnected) return;
    const box = document.createElement("i");
    box.className = "sleeve";
    box.append(img);
    leaf.prepend(box);
  }

  // ---------------------------------------------------------------- a card as an image (1080 × 1920), for WhatsApp
  // Drawn from what's on the card, without the buttons. A list: its first five. KEEP IN STEP with .sleeve in glass.css.
  const VEIL = [[.16, 0], [.27, .1], [.42, .38], [.6, .76], [.78, 1]], DARK = [[0, .3], [.35, .4], [.55, .6], [.74, .84], [.88, .96], [1, 1]];
  function picture(leaf) {
    const W = 412, H = 732.44, L = 26, R = W - L, c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = 1080; c.height = 1920; g.scale(1080 / W, 1080 / W);
    const css = getComputedStyle(leaf), clear = css.backgroundColor === "rgba(0, 0, 0, 0)", ink = css.color, white = ink === "rgb(10, 10, 11)";
    const tones = (grad, list, rgb) => { for (const [at, a] of list) grad.addColorStop(at, `rgba(${rgb}, ${a})`); return grad; };
    g.fillStyle = clear ? "#0a0a0b" : css.backgroundColor; g.fillRect(0, 0, W, H);
    const img = leaf.querySelector(".sleeve img");
    if (img) {
      const o = document.createElement("canvas"), h = H * .84, side = Math.max(W, h), x = o.getContext("2d");
      o.width = W * 3; o.height = h * 3; x.scale(3, 3);
      x.drawImage(img, (W - side) / 2, (h - side) / 2 + h * .16, side, side);
      x.fillStyle = tones(x.createLinearGradient(0, 0, 0, h), DARK, "6, 6, 7"); x.fillRect(0, 0, W, h);
      x.globalCompositeOperation = "destination-in";
      x.fillStyle = tones(x.createLinearGradient(0, 0, 0, h), VEIL, "0, 0, 0"); x.fillRect(0, 0, W, h);
      g.drawImage(o, 0, H - h, W, h);
    }
    const FACE = getComputedStyle(document.body).fontFamily, font = (size, weight) => (g.font = `${weight} ${size}px ${FACE}`), wide = (t) => g.measureText(t).width;
    const put = (t, x, y, align = "left", color = ink) => { g.textAlign = align; g.fillStyle = color; g.fillText(t, x, y); };
    const clip = (t, w) => { if (wide(t) <= w) return t; while (t && wide(t + "…") > w) t = t.slice(0, -1); return t.trimEnd() + "…"; };
    const wrap = (t, w) => t.split(/\s+/).reduce((l, word) => { const s = l.length ? `${l.at(-1)} ${word}` : word; l.length && wide(s) <= w ? (l[l.length - 1] = s) : l.push(word); return l; }, []);
    const glass = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = white ? "#fff" : "rgba(14, 14, 16, .5)"; g.fill(); g.lineWidth = 1; g.strokeStyle = white ? "rgba(0, 0, 0, .14)" : "rgba(255, 255, 255, .24)"; g.stroke(); };
    const text = (sel, from = leaf) => from.querySelector(sel)?.textContent.trim() || "";
    if (leaf.matches(".spun")) {
      const d = disc(leaf), win = d.wins[leaf.spin], n = d.list.length, { R: far, D, y, S } = ring(W, H, n), at = (i) => ((i - win) / n) * 2 * Math.PI, jump = text(".duel strong");
      leaf.again();                                             // disc() started it over
      for (const i of [...d.list.keys()].filter((i) => i !== win).concat(win)) {
        const img = d.list[i].el.firstChild, size = i === win ? S : D, r = far - size / 2;
        if (Math.cos(at(i)) < 0 || !img.src) continue;
        g.save(); g.translate(W / 2 + r * Math.sin(at(i)), y - r * Math.cos(at(i))); g.rotate(Math.atan2(Math.sin(at(i)), Math.cos(at(i)))); g.globalAlpha = i === win ? 1 : .38;
        g.beginPath(); for (const [u, v] of piece(1, far, size, n, Number(i === win))) g.lineTo((u - .5) * size, (v - .5) * size); g.clip();
        g.drawImage(img, -size / 2, -size / 2, size, size); g.restore();
      }
      const dark = far - .04 * D, core = Math.max(0, far - D) / dark, round = (x, list, rgb) => { x.fillStyle = tones(x.createRadialGradient(W / 2, y, 0, W / 2, y, dark), list, rgb); x.fillRect(0, 0, W, H); };
      if ("filter" in g) for (const [blur, to] of [[3.5, 1], [10, .85]]) {      // out of focus towards its middle, as on the page
        const o = document.createElement("canvas"), x = o.getContext("2d");
        o.width = c.width; o.height = c.height; x.filter = `blur(${blur * c.width / W}px) saturate(1.4)`; x.drawImage(c, 0, 0);
        x.filter = "none"; x.scale(c.width / W, c.width / W); x.globalCompositeOperation = "destination-in";
        round(x, [[0, 1], [mid(core, 1, to * .15), 1], [mid(core, 1, to), 0], [1, 0]], "0, 0, 0"); g.drawImage(o, 0, 0, W, H);
      }
      round(g, [[0, .96], [core, .9], [mid(core, 1, .5), .26], [1, 0]], css.backgroundColor.match(/\d+/g).slice(0, 3).join(", "));
      const spin = spins()[leaf.spin], color = getComputedStyle(leaf.querySelector(".duel strong")).color;
      font(24, 700); put(spin.mine, L, 54);
      const big = font(120, 800) && Math.min(120, (120 * (R - L)) / wide(jump));
      font(big, 800); put(jump, L - 4, 80 + big * .8, "left", color);
      font(26, 700); put(spin.spot, L, 118 + big * .8);
      font(30, 800); const name = wrap(text(".duel strong ~ b"), R - L).slice(0, 2); name.forEach((l, i) => put(clip(l, R - L), L, 164 + big * .8 + i * 34));
      font(21, 500); put(clip(text(".duel strong ~ span"), R - L), L, 192 + big * .8 + (name.length - 1) * 34);
      font(14, 600); g.globalAlpha = .75; put(clip(`${told.f.who.name} · ${hooks.lists().own.name}`, R - L), L, H - 16);
      return c;
    }
    if (leaf.matches(".stage")) {
      const asked = leaf.matches(".asked");
      const said = asked ? ["Maar wie heeft", "de lijst gehaald?"] : [text(".total"), ...text(".yours").split(/(?<=\?)\s*/)];
      font(25, 800); said.forEach((l, i) => put(l, L, 48 + i * 32));
      const all = [...leaf.querySelectorAll(".wall img")], top = 34 + said.length * 32, room = H - (asked ? 104 : 44) - top, t = tiled(all.length, R - L + 12, room, 4), rows = Math.ceil(all.length / t.cols), y0 = top + (room - rows * (t.size + 4) + 4) / 2;
      all.forEach((img, i) => {
        const row = Math.floor(i / t.cols), n = Math.min(t.cols, all.length - row * t.cols);      // the last row in the middle too
        g.drawImage(img, (W - n * (t.size + 4) + 4) / 2 + (i % t.cols) * (t.size + 4), y0 + row * (t.size + 4), t.size, t.size);
        if (asked && !told.f.nl(song(img.parentNode.dataset.vote))) { g.fillStyle = `rgba(0, 0, 0, ${LOST})`; g.fillRect((W - n * (t.size + 4) + 4) / 2 + (i % t.cols) * (t.size + 4), y0 + row * (t.size + 4), t.size, t.size); }
      });
      if (asked) { const [a, b] = answer(told.f); font(24, 800); put(a, L, H - 66); font(15, 600); put(b, L, H - 44); }
      font(14, 600); g.globalAlpha = .75; put(clip(`${told.f.who.name} · ${hooks.lists().own.name}`, R - L), L, H - 16);
      return c;
    }
    const parts = [];                                           // from top to bottom: [height, (y) => draw]
    const lines = (t, size, weight, lh) => { font(size, weight); const l = wrap(t, R - L); parts.push([l.length * lh, (y) => { font(size, weight); l.forEach((s, i) => put(s, L, y + size + i * lh)); }]); };
    const way = (top, h) => {                                   // KEEP IN STEP with draws() and .graph in glass.css
      const k = course(told.f, song(leaf.dataset.cover)), q = chart(W, h), left = q.X - k.n * q.GAP, edge = top + q.y(1), end = top + q.y(k.at(k.n)), tag = top + Math.max(0, Math.min(q.y(1) - 50, q.y(k.at(k.n)) - 14));
      g.save(); g.strokeStyle = g.fillStyle = ink; g.lineJoin = g.lineCap = "round";
      g.globalAlpha = .6; g.lineWidth = 1.5; g.setLineDash([2, 6]); g.beginPath(); g.moveTo(0, edge); g.lineTo(W, edge); g.stroke(); g.setLineDash([]);
      g.globalAlpha = .75; font(13, 600); put(`plek ${num(2000)}`, L, edge + 17);
      k.years.forEach((x, i) => { g.globalAlpha = i === k.n ? 1 : .6; font(14, i === k.n ? 800 : 600); put(String(x), left + i * q.GAP, top + q.axis, "center"); });
      g.globalAlpha = 1; g.lineWidth = 3.5; g.beginPath(); for (const [x, y] of trace(k, q)) g.lineTo(left + x, top + y); g.stroke();
      g.beginPath(); g.arc(q.X, end, 6.5, 0, 7); g.fill();
      font(26, 800); put(`#${num(k.p[k.n - 1])}`, q.X + 16, tag + 22); font(13, 600); put(`laatste plek in ${k.years[k.n - 1]}`, q.X + 16, tag + 40);
      g.restore();
    };
    if (leaf.matches(".tried")) {
      const gap = (h) => parts.push([h, () => {}]), [a, b] = leaf.querySelectorAll(".name span");
      lines(a.textContent, 30, 700, 36); gap(26); const long = text("h3").length, size = long > 28 ? 38 : long > 16 ? 44 : 56; lines(text("h3"), size, 800, size + 4); gap(6); lines(text(".by"), 24, 600, 30); gap(14); parts.push([190, (y) => way(y, 190)]); gap(18);
      lines(b.textContent, 30, 700, 36); gap(14); lines(text(".say"), 17, 600, 23);
    } else if (leaf.matches(".missed")) {                       // KEEP IN STEP with .beams in glass.css
      const all = [...leaf.querySelectorAll(".beams li")], h = all.length > 5 ? 64 : 72, X = L - 8, wide2 = R - L + 16, GAP = 10;
      lines(text(".name span"), 28, 800, 34); parts.push([18, () => {}]);
      parts.push([all.length * (h + GAP), (y) => all.forEach((li, i) => {
        const top = y + i * (h + GAP), img = li.querySelector("img"), box = () => { g.beginPath(); g.roundRect(X, top, wide2, h, 20); };
        g.save(); box(); g.fillStyle = "#101012"; g.fill(); g.clip();
        if (img) {
          const w = wide2 * .62, cut = img.naturalWidth * (h / w), a = g.createLinearGradient(X, 0, X + w, 0);
          g.drawImage(img, 0, (img.naturalHeight - cut) / 2, img.naturalWidth, cut, X, top, w, h);
          for (const [at, o] of [[0, 0], [.1, 0], [.27, .58], [.6, .74], [1, 1]]) a.addColorStop(at, `rgba(16, 16, 18, ${o})`);
          g.fillStyle = a; g.fillRect(X, top, w + 1, h);
        }
        g.restore(); box(); g.lineWidth = 1; g.strokeStyle = "rgba(255, 255, 255, .24)"; g.stroke();
        font(16, 700); const left = img ? 60 : 22, at = X + left, room = wide2 - left - 112, name = wrap(text("b", li), room), t = name.length > 2 ? [name[0], name.slice(1).join(" ")] : name, mid2 = top + h / 2 - (t.length * 19 + 18) / 2;
        t.forEach((l, k) => put(clip(l, room), at, mid2 + 15 + k * 19));
        font(14, 400); put(clip(text("small", li), room), at, mid2 + t.length * 19 + 14);
      }), 1]);
      parts.push([10, () => {}]); lines(text(".also"), 22, 700, 28);
      parts.stamps = (y) => all.forEach((li, i) => { const ems = [...li.querySelectorAll("em")]; ems.forEach((em, j) => {
        const many = ems.length > 2; font(many ? 12 : 14, 800); const red = getComputedStyle(em).backgroundColor, t = em.textContent, w = wide(t) + (many ? 14 : 20), x = R + 2 - w / 2 - (many ? (j % 2 ? 66 : 0) : j % 2 ? 16 : 0), cy = y + i * (h + GAP) + h / 2 + (many ? (j >> 1) - ((ems.length - 1) >> 1) / 2 : j - (ems.length - 1) / 2) * 27;      // more than two: side by side
        g.save(); g.translate(x, cy); g.rotate(parseFloat(em.style.getPropertyValue("--tilt")) * Math.PI / 180);
        g.beginPath(); g.roundRect(-w / 2, -14, w, 28, 6); g.fillStyle = red; g.fill(); const c = getComputedStyle(em).color; g.strokeStyle = c; g.globalAlpha = .55; g.beginPath(); g.roundRect(-w / 2 + 2.5, -11.5, w - 5, 23, 4); g.stroke(); g.globalAlpha = 1; put(t, 0, 5, "center", c); g.restore();
      }); });
    } else lines(text(".name span"), 24, 700, 29);
    if (text(".fit")) {
      const value = text(".fit"), unit = text("h2 small");
      let size = font(120, 800) && Math.min(120, (120 * (R - L)) / wide(value));
      font(size, 800);
      const vw = wide(value), uw = unit && font(24, 700) && wide(unit), beside = !unit || vw + 12 + uw <= R - L;
      parts.push([size * 1.12 + (beside ? 4 : 34), (y) => { font(size, 800); put(value, L - size * .04, y + size * .93); if (unit) { font(24, 700); beside ? put(unit, L + vw + 12, y + size * .93) : put(unit, L, y + size * 1.12 + 24); } }]);
    }
    if (text(".say") && !leaf.matches(".tried")) lines(text(".say"), 19, 600, 25);
    const all = [...leaf.querySelectorAll(".rows li")], rows = leaf.querySelector(".sum") ? all : all.slice(0, 5), rest = all.length - rows.length, ROW = 42;
    if (rows.length) parts.push([16 + rows.length * ROW + 4 + (rest ? 28 : 0), (y) => {
      y += 16; glass(L - 6, y, R - L + 12, rows.length * ROW + 4 + (rest ? 28 : 0), 22);
      rows.forEach((li, i) => {
        const top = y + 2 + i * ROW, base = top + ROW / 2 + 5.5, em = li.querySelector("em"), chg = em.querySelector(".chg"), up = chg?.classList.contains("up");
        if (i) { g.fillStyle = white ? "rgba(0, 0, 0, .16)" : "rgba(255, 255, 255, .2)"; g.fillRect(L + 8, top, R - L - 16, .8); }
        font(16, 700);
        const right = clip([...em.childNodes].map((n) => (n === chg ? n.lastChild.textContent : n.textContent)).join("").trim(), 190), rw = wide(right) + (chg ? 17 : 0);
        put(right, R - 8, base, "right");
        if (chg) {
          const x = R - 8 - rw, m = base - 5.5, d = up ? -4.5 : 4.5;
          g.beginPath(); g.moveTo(x, m - d); g.lineTo(x + 11, m - d); g.lineTo(x + 5.5, m + d); g.closePath();
          g.fillStyle = getComputedStyle(chg, "::before").backgroundColor; g.fill();
        }
        const room = R - L - 16 - (right ? rw + 12 : 0), name = li.querySelector("b");
        if (!name) { font(16, 400); return put(text("span", li), L + 8, base); }
        const t = clip(name.textContent, room), tw = wide(t), sub = text("span small", li);
        put(t, L + 8, base);
        font(14, 400);
        if (room - tw > 40) put(clip(sub, room - tw - 6), L + 8 + tw + 6, base);
      });
      if (rest) { font(14, 400); put(`en nog ${num(rest)}`, L + 8, y + 2 + rows.length * ROW + 17); }
    }]);
    let y = Math.max(22, (H - 44 - parts.reduce((n, p) => n + p[0], 0)) / 2);
    for (const [h, draw, bars] of parts) { draw(y); if (bars) parts.stamps(y); y += h; }
    font(14, 600); g.globalAlpha = .75;
    put(clip(leaf.querySelector(".sum") ? hooks.lists().own.name : `${told.f.who.name} · ${hooks.lists().own.name}`, R - L), L, H - 22);
    return c;
  }
  // To WhatsApp and the like by the phone's own share menu; where there's none (most computers) the image is downloaded.
  async function share(leaf, b) {
    b.disabled = true;
    try {
      const blob = await new Promise((done, no) => picture(leaf).toBlob((x) => (x ? done(x) : no(new Error("no image"))), "image/jpeg", 0.93));
      const file = new File([blob], `wrapped-${told.f.year}-${told.at}.jpg`, { type: "image/jpeg" });
      if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
        try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === "AbortError") return; }      // closed without sharing
      }
      const a = document.createElement("a"), url = URL.createObjectURL(blob);
      a.href = url; a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      hooks.say("Afbeelding bewaard", "Hij staat bij je downloads.");
    } catch (e) { console.warn(e); hooks.say("Geen afbeelding", "Het maken is mislukt. Probeer het nog eens."); }
    finally { b.disabled = false; }
  }

  // Turning the page, all done here (.story doesn't scroll by itself). The page stays under your finger; let go and it goes on or back
  // from there on a spring, at the speed your finger had: a flick, or past FAR of the page. You can catch it while it moves. One page at
  // a time. The pages that share a stage don't move, so there the stage gives along a bit (bend()), like the first and last page at
  // their end. A list in a card keeps you there: a swipe that scrolls it never turns the page, only a new one at its end (or start).
  // The wheel of a mouse takes two notches, after a list also a short rest.
  const QUIET = 3000;                                           // ms: a page doesn't go on by itself before you've left it alone for this long
  const FLICK = .3, FAR = .28, SPRING = .0115, CALM = .0062, URGE = 4500;      // px per ms; part of the page; how tight the spring is, by hand and by itself; ms until the sign that there's more
  const ended = (r, way) => (way > 0 ? r.scrollTop + r.clientHeight >= r.scrollHeight - 2 : r.scrollTop <= 1);
  const leafAt = (i) => document.querySelectorAll(".leaf")[i];
  const joined = (i, j) => Boolean(leafAt(i)?.closest(".pair") && leafAt(j)?.closest(".pair"));      // on the same stage
  let sliding = 0, aim = null, pushed = 0, held = false, waiting = 0, bent = null;      // the animation that's running, the page it goes to, its speed, a finger is down, the clock of urge(), what gives along: { el, px }
  function halt() { cancelAnimationFrame(sliding); sliding = 0; }
  function bend(el, px) {
    if (bent && bent.el !== el) bent.el.style.translate = "";
    bent = el && px ? { el, px } : null;
    if (el) el.style.translate = px ? `0 ${px.toFixed(1)}px` : "";
  }
  const give = (d) => -Math.sign(d) * 70 * (1 - Math.exp(-Math.abs(d) / 160));      // the further, the less it gives
  const gives = (i, way) => (!leafAt(i + way) ? (leafAt(i).closest(".pair") ? $(".stage") : leafAt(i)) : joined(i, i + way) ? $(".stage") : null);
  function lean(i, d) {                                         // page i, d px on its way to the one after it (or before it: < 0)
    const box = $("#leaves"), H = box.clientHeight, way = Math.sign(d), el = way && gives(i, way), next = way && leafAt(i + way);
    halt(); box.style.scrollSnapType = "none";
    bend(el || null, el ? give(d) : 0);
    box.scrollTop = leafAt(i).offsetTop + (next ? Math.max(-H, Math.min(H, d)) : 0);
    if (next && Math.abs(d) > .12 * H) next.classList.add("in");      // its words come up while you pull it in
  }
  // To page i on a spring, from wherever it is now. v: the speed it has (px per ms), w: how tight, off: stay this far from it.
  function settle(i, { v = sliding ? pushed : 0, w = SPRING, off = 0 } = {}) {
    const box = $("#leaves"), to = leafAt(i).offsetTop + off, A = box.scrollTop - to, most = w * Math.abs(A), way = Math.sign(off), el = (off && gives(i, way)) || bent?.el, B0 = off && gives(i, way) ? give(off) : 0;
    const B = (bent && bent.el === el ? bent.px : 0) - B0, begin = performance.now(), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    v = Math.max(-most, Math.min(most, v));                     // never past it
    halt(); aim = i; box.style.scrollSnapType = "none";
    if (i !== told.at) { if (joined(told.at, i)) told.arrive?.(i); else leafAt(i).classList.add("in"); }      // nothing slides in on a stage: it starts at once
    const step = (now) => {
      if (!box.isConnected) return;
      const t = Math.max(0, now - begin), e = still ? 0 : Math.exp(-w * t), x = (A + (v + w * A) * t) * e, y = B * (1 + w * t) * e;
      pushed = (v - w * (v + w * A) * t) * e;
      if (!still && (t < 60 || Math.abs(x) > 1 || Math.abs(y) > .5)) { box.scrollTop = to + x; if (el) bend(el, B0 + y); return void (sliding = requestAnimationFrame(step)); }
      box.scrollTop = to; bend(el || null, B0); sliding = 0; aim = null;
      if (off) return;
      box.style.scrollSnapType = "";
      told.arrive?.(i);
      document.querySelectorAll(".leaf").forEach((l, j) => l.classList.toggle("in", j === i));
    };
    sliding = requestAnimationFrame(step);
  }
  const turn = (way) => { if (leafAt(told.at + way)) settle(told.at + way); };
  function turnByTouch(box) {
    let r = null, x = 0, y = 0, from = 0, home = 0, start = 0, d = 0, done = true, leaning = false, trail = [];      // r: the list your finger is on; home: the page it's about, start: how far that was; trail: where your finger was
    const back = () => { if (leaning) { leaning = false; settle(home, { v: 0 }); } };
    box.addEventListener("touchstart", (e) => {
      held = true;
      if (e.touches.length > 1) { done = true; return back(); }
      ({ clientX: x, clientY: y } = e.touches[0]);
      r = e.target.closest(".rows.long"); from = r?.scrollTop; done = false; leaning = Boolean(sliding); home = sliding ? aim : told.at; trail = [[e.timeStamp, y]];
      if (sliding) { halt(); start = d = box.scrollTop - leafAt(home).offsetTop; r = null; } else start = d = 0;      // caught while it moves
    }, { passive: true });
    box.addEventListener("touchmove", (e) => {
      if (done) return;
      const t = e.changedTouches[0], far = y - t.clientY;
      if (r && Math.abs(r.scrollTop - from) > 2) { done = true; return back(); }       // this swipe scrolls the list
      if (!leaning) {
        const side = Math.abs(t.clientX - x);
        if (Math.max(side, Math.abs(far)) < 10) return;         // a tap
        if (side > Math.abs(far)) return void (done = true);    // to another tab
        if (r && !ended(r, Math.sign(far))) return;
        leaning = true; y = t.clientY; trail = [];              // from here, so it doesn't jump
      }
      trail.push([e.timeStamp, t.clientY]); while (trail.length > 2 && e.timeStamp - trail[0][0] > 90) trail.shift();
      d = start + y - t.clientY;
      if (r && !ended(r, Math.sign(d))) d = 0;
      lean(home, d);
    }, { passive: true });
    box.addEventListener("touchend", (e) => {
      held = e.touches.length > 0;
      if (done || !leaning) return void (done = true);
      done = true; leaning = false;
      const recent = trail.filter(([t]) => e.timeStamp - t < 90), [a, b] = [recent[0], recent.at(-1)], v = recent.length > 1 && b[0] > a[0] ? (a[1] - b[1]) / (b[0] - a[0]) : 0, H = box.clientHeight;
      if (d === start && !v) return settle(home, { v: 0 });     // only a touch
      const way = Math.abs(v) > FLICK ? (Math.sign(v) === Math.sign(d) || Math.abs(d) < FAR * H ? Math.sign(v) : 0) : Math.abs(d) > FAR * H ? Math.sign(d) : 0;
      settle(leafAt(home + way) ? home + way : home, { v });
    }, { passive: true });
    box.addEventListener("touchcancel", () => { held = false; done = true; back(); }, { passive: true });
  }
  function turnByWheel(box) {
    let rest = 0, sum = 0, at = -1e4, scrolled = -1e4, last = -1e4;        // when: the page turned, a list scrolled, the wheel moved
    box.addEventListener("wheel", (e) => {
      const way = Math.sign(e.deltaY), r = e.target.closest(".rows.long");
      if (!way || e.ctrlKey) return;
      if (r && !ended(r, way)) { sum = 0; scrolled = e.timeStamp; return; }
      e.preventDefault();
      if (r && e.timeStamp - scrolled < 400) return void (scrolled = e.timeStamp);      // still the same scroll
      if (e.timeStamp - last > 800) sum = 0;
      last = e.timeStamp;
      if (e.timeStamp - at < 700) return;                       // the rest of the same turn of the wheel
      const n = e.deltaY * (e.deltaMode ? 40 : 1);              // some browsers count in lines
      sum = Math.sign(sum) === way ? sum + n : n;
      clearTimeout(rest);
      if (Math.abs(sum) >= 180 && leafAt(told.at + way)) { sum = 0; at = e.timeStamp; return turn(way); }
      settle(told.at, { off: Math.max(-90, Math.min(90, sum * .5)), w: .02 });
      rest = setTimeout(() => { sum = 0; if (box.isConnected) settle(told.at); }, 400);
    }, { passive: false });
  }
  function turnByKey(box) {
    box.addEventListener("keydown", (e) => {
      if (e.target !== box) return;                             // in a list or on a button the keys do what they always do
      const way = { ArrowDown: 1, PageDown: 1, " ": e.shiftKey ? -1 : 1, ArrowUp: -1, PageUp: -1 }[e.key];
      const to = e.key === "Home" ? 0 : e.key === "End" ? document.querySelectorAll(".leaf").length - 1 : way ? (sliding ? aim : told.at) + way : null;      // also while it still moves
      if (to === null) return;
      e.preventDefault();
      if (!(sliding && e.repeat) && leafAt(to)) settle(to);
    });
  }

  // ---------------------------------------------------------------- both
  const songs = () => { const { own } = hooks.lists(); return [...own.songs, ...(own.extra || [])]; };
  const song = (id) => (id === "sample" ? sample() : songs()[id]);
  const draw = () => { $("#extra").lang = view === "story" ? "nl" : "en"; view === "story" ? drawStory() : drawYou(); fit(); };
  // The big values never break: one that's wider than the page gets a font that's just small enough (--fit in glass.css).
  function fit() {
    const all = [...document.querySelectorAll("#extra .fit")];
    for (const el of all) el.parentNode.style.removeProperty("--fit");
    const k = all.map((el) => { const c = getComputedStyle(el.parentNode); return (el.parentNode.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight)) / el.offsetWidth; });
    all.forEach((el, i) => { if (k[i] < 1) el.parentNode.style.setProperty("--fit", (k[i] * 0.99).toFixed(3)); });
  }
  addEventListener("resize", () => { if (view) fit(); const el = $(".intro"); if (el && !intro) place(el, el.matches(".calm") ? END : 0); const l = $(".tried"); if (l?.matches(".calm, .out")) draws(l, 1e6); });
  function wire() {
    $("#extra").addEventListener("click", (e) => {
      const part = e.target.closest(".votes [data-fate], .votes [data-year]");
      if (part) return filterVotes(part);
      const one = e.target.closest(".votes [data-song]"), top = e.target.closest(".votes [data-top]");
      if (one) return unfold(one);
      if (top) return leave("t2k", top.dataset.top);
      const pick = e.target.closest("[data-me]"), s = e.target.closest("[data-own]");
      if (pick) { localStorage.setItem(ME, pick.dataset.me); wrapped = null; return draw(); }
      const year = e.target.closest("[data-wrapped]");
      if (year) { wrapped = Number(year.dataset.wrapped) || null; told = {}; return draw(); }      // Wrapped of another year, from its cover
      const real = s?.closest(".leaf") && song(s.dataset.own).real;      // from Wrapped to the Top 2000, if it was ever in it
      if (s) return real ? leave("t2k", real.id) : hooks.lists().own.songs[s.dataset.own] && leave("own", s.dataset.own);      // (a wildcard of another year is in no list)
      const out = e.target.closest("[data-share]");
      if (out) return share(out.closest(".leaf, .stage"), out);
      if (e.target.closest("[data-replay]")) { told.seen.delete(told.at); return draw(); }      // while we're building: this page once more
      if (e.target.closest("[data-again]")) { told = {}; return draw(); }      // from the top, with other songs where chance picks them
      const scale = e.target.closest("[data-scale]");
      if (scale) { scaling = scale.dataset.scale; return mark(); }
      if (e.target.closest("[data-speeds]")) return void navigator.clipboard.writeText(`Snelheden Wrapped: ${chosen()}`).then(() => hooks.say("Gekopieerd", chosen()), () => hooks.say("Snelheden", chosen()));
      if (e.target.closest("[data-lock]")) return lock();
      const look = e.target.closest("[data-land], [data-near]");      // the page to try the map with
      if (look) {
        for (const b of look.parentNode.children) { b.classList.toggle("on", b === look); b.setAttribute("aria-pressed", b === look); }
        if (look.dataset.land) { GLOBE.style = look.dataset.land; return lamp?.style(GLOBE.style); }
        GLOBE.close = Boolean(look.dataset.near);
        const l = look.closest(".leaf"); l.classList.remove("calm"); told.seen.delete(told.at); mark(); return shine(l);
      }
      if (e.target.closest("#joinSp")) T2kLink.settings();
      if (e.target.closest("[data-relink]")) T2kLink.relink().catch((x) => console.warn(x));
      if (e.target.closest("[data-whole]")) { T2kEmbed.again(); sayHow(); T2kEmbed.card(null, sound); }
    });
    $("#extra").addEventListener("input", (e) => { if (e.target.closest(".tempo")) { setTempo(e.target.value); } });
    $("#extra").addEventListener("change", (e) => {
      if (e.target.closest(".tempo")) { told.seen.delete(told.at); return draw(); }      // this page again, at the new speed
      if (e.target.id === "along") { localStorage.setItem(SOUND, e.target.checked ? "1" : "0"); sayHow(); if (T2kEmbed.on()) { if (sound()) T2kEmbed.card(null, sound); else T2kEmbed.stop(); } } });
  }
  function leave(list, id) {                                    // to a song in one of the lists; back leads to where you were on Stats
    if (view === "you") cut.at = { page: scrollY, list: $(".votes .ten").scrollTop };
    hooks.open(list, Number(id));
  }
  // h: { lists() -> { t2k, own }, open(kind, song), say(name, text) }. Gives how far down the page starts.
  function show(v, h) {
    if (!hooks) { hooks = h; wire(); }
    seen?.disconnect();
    if (view === "story" && v !== view) T2kEmbed.stop();        // to Stats: nobody sees the player, so no music there
    view = v; document.body.classList.remove("bare");
    draw();
    const at = v === "you" && $(".votes") && cut.at;
    if (!at) return 0;
    cut.at = null; $(".votes .ten").scrollTop = at.list;
    return at.page;
  }
  function hide() { document.body.classList.remove("bare"); if (view === "story") told.seen?.add(told.at); intro = null; clearInterval(waiting); halt(); T2kEmbed.stop(); seen?.disconnect(); seen = null; view = null; $("#extra").innerHTML = ""; }
  return { show, hide, lines, redraw: () => view && draw() };
})();
