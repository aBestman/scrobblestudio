// The tabs "Stats" (you) and "Story" of top2000.html: one voter of your own list, compared with both lists and the other voters.
//   facts(me)  everything we know, worked out once per voter; both tabs only show it
//   STATS      the panes of "Stats", from top to bottom: (facts) -> html, or "" to leave it out
//   STORY      the cards of "Story": (facts, fresh) -> { title, value, unit, text, list, all, song } or null to leave it out
// A new statistic = a value in facts() and one entry in either array. t2klist.js calls show() and hide().
window.T2kYou = (() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmt = (n) => Number(n).toLocaleString("en-GB"), pct = (x) => `${Math.round(x * 100)}%`;
  const many = (n, one, more = one + "s") => `${fmt(n)} ${n === 1 ? one : more}`;
  const ME = "t2k-me", SOUND = "t2k-story-sound";              // who you are, and whether Story plays along ("0" = no); on this device only
  let hooks = null, view = null, seen = null;                   // seen: the observer of the page you're at
  let cache = null;                                             // { own, me, f }

  // ---------------------------------------------------------------- the facts
  const voters = (O) => O.people.filter((p) => O.songs.some((s) => s.by.some((b) => b.name === p.name)));
  function me() {
    const O = hooks.lists().own, name = localStorage.getItem(ME);
    return voters(O).find((p) => p.name === name) || null;
  }
  function facts(who) {
    const { own: O, t2k: R } = hooks.lists();
    if (cache?.own === O && cache.me === who.name) return cache.f;
    const oi = O.years.length - 1, year = O.years[oi], ri = R.years.includes(year) ? R.years.indexOf(year) : R.years.length - 1;
    const nl = (s) => s.real?.p[ri] || 0, was = (s) => (ri ? s.real?.p[ri - 1] || 0 : 0);      // place in the Top 2000, now and one edition before
    const by = (s, name) => s.by.find((b) => b.name === name);
    const of = (name) => O.songs.filter((s) => by(s, name)).sort((a, b) => a.p[oi] - b.p[oi]);
    const mine = of(who.name), years = [...new Set(mine.flatMap((s) => by(s, who.name).years))].sort();
    const all = O.songs, top = R.songs.filter((s) => s && s.p[ri]);
    const decades = (list) => {                                 // share per decade, of the songs whose year we know
      const known = list.filter((s) => s.y), n = new Map();
      for (const s of known) { const d = Math.floor(s.y / 10) * 10; n.set(d, (n.get(d) || 0) + 1 / known.length); }
      return n;
    };
    const middle = (list) => { const y = list.map((s) => s.y).filter(Boolean).sort((a, b) => a - b); return y[y.length >> 1] || null; };
    const artists = (list, T) => {
      const n = new Map(), names = Engine.t2k.artists(T);
      for (const s of list) for (const k of Engine.t2k.who(s.a)) n.set(k, (n.get(k) || 0) + 1);
      return [...n].map(([k, c]) => ({ name: names.get(k)?.name || k, n: c })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
    };
    const others = voters(O).filter((p) => p.name !== who.name).map((p) => {
      const theirs = of(p.name), shared = mine.filter((s) => by(s, p.name));
      return { ...p, shared, match: shared.length / Math.max(1, Math.min(mine.length, theirs.length)) };   // share of the shorter list
    }).sort((a, b) => b.match - a.match || b.shared.length - a.shared.length);
    const listed = mine.filter(nl).sort((a, b) => nl(a) - nl(b));
    // For Story. Places won or lost in the Top 2000 since the edition before, of songs that were in both.
    const step = (s) => (nl(s) && was(s) ? was(s) - nl(s) : 0);
    const sum = (list, way) => list.reduce((n, s) => n + Math.max(0, way * step(s)), 0);
    const count = (s) => by(s, who.name).years.length, rank = (s) => nl(s) || 1e5;
    const more = () => {
      const group = voters(O), lists = group.map((p) => of(p.name)), mean = (way) => lists.reduce((n, l) => n + sum(l, way), 0) / group.length;
      const most = Math.max(0, ...mine.map(count)), dated = mine.filter((s) => s.y), dv = dated.reduce((n, s) => n + count(s), 0);
      const perDecade = new Map();
      for (const s of dated) { const d = Math.floor(s.y / 10) * 10; perDecade.set(d, (perDecade.get(d) || 0) + count(s)); }
      const high = (s) => { const pos = Math.min(...s.real.p.filter(Boolean)); return { pos, year: R.years[s.real.p.indexOf(pos)] }; };
      return {
        group: group.length, step, count, rank, high,
        first: mine.filter((s) => count(s) === most).sort((a, b) => rank(a) - rank(b)),
        up: mine.filter((s) => step(s) > 0).sort((a, b) => step(b) - step(a)), down: mine.filter((s) => step(s) < 0).sort((a, b) => step(a) - step(b)),
        won: sum(mine, 1), lost: sum(mine, -1), meanWon: mean(1), meanLost: mean(-1),
        gone: mine.filter((s) => s.real && !nl(s)).sort((a, b) => high(a).pos - high(b).pos),
        own: mine.filter((s) => s.by.length === 1 && !nl(s)).sort((a, b) => count(b) - count(a) || a.a.localeCompare(b.a)),
        age: dv ? Math.round(dated.reduce((n, s) => n + s.y * count(s), 0) / dv) : null, dated,
        fav: [...perDecade].sort((a, b) => b[1] - a[1])[0] || null,
        shared: [...all].sort((a, b) => b.by.length - a.by.length || rank(a) - rank(b) || a.p[oi] - b.p[oi]),
        best: (name) => of(name).sort((a, b) => rank(a) - rank(b))[0] || null,
      };
    };
    const f = {
      who, year, years, mine, nl, oi, others, list: O.name,
      votes: mine.reduce((n, s) => n + by(s, who.name).years.length, 0),
      listed,
      share: { you: listed.length / Math.max(1, mine.length), all: all.filter(nl).length / Math.max(1, all.length) },
      median: { you: middle(mine), all: middle(all), top: middle(top) },
      decades: { you: decades(mine), all: decades(all), top: decades(top) },
      artists: { you: artists(mine, O), all: artists(all, O), top: artists(top, R) },
      loyal: years.length > 1 ? mine.filter((s) => by(s, who.name).years.length === years.length) : [],
      solo: mine.filter((s) => s.by.length === 1),
      ...more(),
      moves: listed.filter(was).map((s) => ({ s, n: was(s) - nl(s) })).sort((a, b) => b.n - a.n),
    };
    f.era = [...f.decades.you].sort((a, b) => b[1] - a[1])[0] || null;                          // [decade, share]
    cache = { own: O, me: who.name, f };
    return f;
  }

  // ---------------------------------------------------------------- "Stats"
  const row = (s, right, sub = s.a) => `<li><button type="button" class="srow" data-own="${s.id}"><span><b>${esc(s.t)}</b><small>${esc(sub)}</small></span><em>${right}</em></button></li>`;
  const pane = (title, html, note = "") => `<section class="pane"><h2>${title}</h2>${note ? `<p class="why">${note}</p>` : ""}${html}</section>`;
  const songs = (title, list, right, note) => (list.length ? pane(title, `<ul class="rows">${list.slice(0, 5).map((s) => row(s, right(s))).join("")}</ul>`, note) : "");
  const signed = (n) => `<span class="chg ${n > 0 ? "up" : "down"}"><span class="sr">${n > 0 ? "up" : "down"}</span>${fmt(Math.abs(n))}</span>`;
  const STATS = [
    (f) => `<div class="tiles">${[[f.mine.length, f.mine.length === 1 ? "song" : "songs"], [f.votes, f.votes === 1 ? "vote" : "votes"], [pct(f.share.you), "in the Top 2000"], [f.solo.length, "only you chose"]]
      .map(([n, t]) => `<div class="pane"><b>${n}</b><span>${t}</span></div>`).join("")}</div>`,
    (f) => pane("Next to the lists", `<table class="versus"><thead><tr><td></td><th>You</th><th>${esc(f.list)}</th><th>Top 2000</th></tr></thead><tbody>${[
      ["In the Top 2000", pct(f.share.you), pct(f.share.all), "100%"],
      ["Typical release year", f.median.you || "–", f.median.all || "–", f.median.top || "–"],
      ["Most songs by", ...[f.artists.you, f.artists.all, f.artists.top].map((a) => (a[0] ? `${esc(a[0].name)} <small>${a[0].n}</small>` : "–"))],
    ].map(([t, ...v]) => `<tr><th>${t}</th>${v.map((x) => `<td>${x}</td>`).join("")}</tr>`).join("")}</tbody></table>`),
    (f) => {
      const { you, all, top } = f.decades, ds = [...new Set([...you.keys(), ...all.keys(), ...top.keys()])].sort(), max = Math.max(...[you, all, top].flatMap((m) => [...m.values()]));
      if (!you.size) return "";
      const bar = (c, v) => `<i class="${c}" style="--v:${(v || 0) / max}"></i>`;
      return pane("By decade", `<div class="decades" role="img" aria-label="${esc(ds.map((d) => `${d}s: you ${pct(you.get(d) || 0)}, ${f.list} ${pct(all.get(d) || 0)}, Top 2000 ${pct(top.get(d) || 0)}`).join("; "))}">${ds.map((d) =>
        `<div title="${esc(`${d}s: you ${pct(you.get(d) || 0)}, ${f.list} ${pct(all.get(d) || 0)}, Top 2000 ${pct(top.get(d) || 0)}`)}"><b>${you.get(d) ? pct(you.get(d)) : ""}</b><span>${bar("a", you.get(d))}${bar("b", all.get(d))}${bar("c", top.get(d))}</span><small>${String(d).slice(2)}s</small></div>`).join("")}</div>
        <ul class="key"><li><i class="a"></i>You</li><li><i class="b"></i>${esc(f.list)}</li><li><i class="c"></i>Top 2000</li></ul>`, "Share of the songs whose release year is known");
    },
    (f) => (f.others.length ? pane("You and the others", f.others.map((o) => `<details class="match"><summary><span class="dot" style="--c:${o.color}">${esc(o.initials)}</span><span class="tx"><b>${esc(o.name)}</b><i style="--v:${o.match}"></i></span><em>${pct(o.match)}<small>${many(o.shared.length, "song")}</small></em></summary>
      ${o.shared.length ? `<ul class="rows">${o.shared.map((s) => row(s, `#${fmt(s.p[f.oi])}`)).join("")}</ul>` : "<p>Nothing in common yet.</p>"}</details>`).join(""), "Songs you both chose, as a share of the shorter of your two lists") : ""),
    (f) => songs("Highest in the Top 2000", f.listed, (s) => `#${fmt(f.nl(s))}`),
    (f) => songs("Just made it", f.listed.slice(5).slice(-5).reverse(), (s) => `#${fmt(f.nl(s))}`, "Your songs closest to the end of the Top 2000"),
    (f) => songs("Climbing", f.moves.filter((m) => m.n > 0).map((m) => m.s), (s) => signed(f.moves.find((m) => m.s === s).n), `Places won in the Top 2000 of ${f.year}`),
    (f) => songs("Every time", f.loyal, (s) => `#${fmt(s.p[f.oi])}`, `You chose ${f.loyal.length === 1 ? "this one" : `these ${f.loyal.length}`} in ${f.years.join(" and ")}`),
    (f) => songs("Only you", f.solo, (s) => `#${fmt(s.p[f.oi])}`, `${many(f.solo.length, "song")} nobody else chose`),
  ];
  const picker = (who) => `<div class="pickme" role="group" aria-label="Who are you?">${voters(hooks.lists().own).map((p) => `<button type="button" class="hit chip${p.name === who?.name ? " on" : ""}" data-me="${esc(p.name)}" aria-pressed="${p.name === who?.name}">${esc(p.name)}</button>`).join("")}</div>`;
  function drawYou() {
    const who = me();
    $("#extra").innerHTML = `<div class="you"><h1><span class="fit">${who ? esc(who.name) : "Who are you?"}</span></h1>${picker(who)}${who ? STATS.map((p) => p(facts(who))).join("") : ""}</div>`;
  }

  // ---------------------------------------------------------------- "Story"
  // list: [song, what's on the right]; it scrolls after five rows, unless all = true. song: what plays at this card.
  // fresh(list): the first song of it that no earlier card plays (or just the first); fresh(list, true): any of those, by chance.
  const diff = (a, b) => `${Math.abs(a - b)}% ${a > b ? "higher" : "lower"} than`;
  const at = (f) => (s) => [s, f.nl(s) ? `#${fmt(f.nl(s))}` : "–"];
  const ranked = (f, list) => [...list].sort((a, b) => f.rank(a) - f.rank(b));          // by place in the Top 2000, the others last
  const STORY = [
    (f, fresh) => ({ title: "Votes", value: fmt(f.votes), unit: `in ${many(f.years.length, "year")}`, text: `For ${many(f.mine.length, "song")}. ${f.first.length === 1 ? "Your number one:" : `${f.first.length} of them share your first place:`}`,
      list: f.first.map(at(f)), song: fresh(f.first) }),
    (f, fresh) => {
      const a = Math.round(f.share.you * 100), b = Math.round(f.share.all * 100);
      return { title: "Trendy", value: `${a}%`, text: `of your songs made it to the list. This is ${a === b ? "exactly" : diff(a, b)} the group's ${b}%.`, song: fresh(f.listed) };
    },
    (f) => f.up.length > 0 && { title: "Rise and Shine", value: fmt(f.won), text: `places gained by ${many(f.up.length, "song")}, by your contribution. The group average is ${fmt(Math.round(f.meanWon))}.`,
      list: f.up.map((s) => [s, signed(f.step(s))]), song: f.up[0] },
    (f) => f.down.length > 0 && { title: "Down we go", value: fmt(f.lost), text: `places lost by ${many(f.down.length, "song")}, despite your contribution. The group average is ${fmt(Math.round(f.meanLost))}.`,
      list: f.down.map((s) => [s, signed(f.step(s))]), song: f.down[0] },
    (f) => f.gone.length > 0 && { title: "In the end...", value: fmt(f.gone.length), text: "Your vote didn't even matter. These just lost out.",
      list: f.gone.map((s) => [s, `#${fmt(f.high(s).pos)} <small>in ${f.high(s).year}</small>`]), song: f.gone[0] },
    (f, fresh) => f.own.length > 0 && { title: "Go Your Own Way", value: fmt(f.own.length), text: `${f.own.length === 1 ? "Song" : "Songs"} only you appreciate, you special snowflake.`,
      list: f.own.map((s) => [s, ""]), song: fresh(f.own, true) },
    (f) => {
      if (!f.age) return null;
      const d = f.fav[0], far = (s) => Math.abs(s.y - f.age);
      return { title: "Musical Age", value: String(new Date().getFullYear() - f.age), text: `Average vote age. The ${String(d).slice(2)}'s are your favorite with ${many(f.fav[1], "vote")}.`,
        list: f.dated.filter((s) => Math.floor(s.y / 10) * 10 === d).sort((a, b) => a.y - b.y || f.rank(a) - f.rank(b)).map((s) => [s, s.y]), song: [...f.dated].sort((a, b) => far(a) - far(b) || f.rank(a) - f.rank(b))[0] };
    },
    (f, fresh) => f.loyal.length > 0 && { title: "Loyalty", value: fmt(f.loyal.length), text: `${f.loyal.length === 1 ? "Song" : "Songs"} you never skip voting for!`, list: ranked(f, f.loyal).map(at(f)), song: fresh(f.loyal, true) },
    (f) => { const s = f.shared[0]; return s.by.length > 1 && { title: esc(s.t), value: `${s.by.length}/${f.group}`, text: "of you voted for this song at some point, a classic!",
      list: f.shared.slice(0, 5).map((x) => [x, `${x.by.length}/${f.group}`]), all: true, song: s }; },
    (f, fresh) => { const o = f.others[0]; return o?.shared.length > 0 && { title: "Musical Match", value: esc(o.name), text: `${many(o.shared.length, "song")} in common, the closest match.`, list: ranked(f, o.shared).map(at(f)), song: fresh(o.shared, true) }; },
    (f) => { const o = f.others.at(-1); return f.others.length > 1 && { title: "A matter of taste", value: esc(o.name), text: `You guys have ${o.shared.length ? "almost " : ""}nothing in common! But I'm sure you know this favorite of theirs!`, song: f.best(o.name) }; },
  ];
  function pages(f) {
    const played = new Set();
    const fresh = (list, any) => { const l = list.filter((s) => !played.has(s.id)), from = l.length ? l : list; return from[any ? Math.floor(Math.random() * from.length) : 0] || null; };
    return STORY.map((p) => { const c = p(f, fresh); if (c?.song) played.add(c.song.id); return c; }).filter(Boolean);
  }
  const sound = () => localStorage.getItem(SOUND) !== "0";
  let told = {};                                                // the story you're in: its facts, cards (chance picks their songs only once) and where you are
  function drawStory() {
    const who = me(), f = who && facts(who), on = T2kLink.linked();
    if (told.f !== f) told = { f, cards: f ? pages(f) : [], at: 0 };
    const list = told.cards;
    const big = (t, unit) => `<h2 style="--len:${Math.max(String(t).replace(/&[^;]+;/g, "x").length, 3)}"><span class="fit">${t}</span>${unit ? ` <small>${unit}</small>` : ""}</h2>`;
    const cover = `<section class="leaf cover"><div><p>${who ? esc(hooks.lists().own.name) : "Story"}</p>${big(who ? esc(who.name) : "Who?")}${picker(who)}
      ${!who ? "" : on ? `<label class="switch"><span>Autoplay Spotify</span><input type="checkbox" role="switch" id="along"${sound() ? " checked" : ""}></label>` : `<button type="button" class="do" id="joinSp">Connect Spotify</button><small class="hint">to hear your songs along the way</small>`}</div>${who ? `<i class="swipe" aria-hidden="true"></i>` : ""}</section>`;
    const leaf = ({ title, value, unit, text, list, all, song: s }) => `<section class="leaf"><div><p class="name">${title}</p>${big(value, unit)}<p class="say">${text}</p>${list ? `<div class="slab"><ul class="rows${all ? " all" : ""}"${all ? "" : ' tabindex="0"'}>${list.map(([x, r]) => `<li><button type="button" class="srow${x === s ? " on" : ""}" data-own="${x.id}"><span><b>${esc(x.t)}</b> <small>${esc(x.a)}</small></span><em>${r}</em></button></li>`).join("")}</ul></div>` : ""}${s ? `<div class="tune" data-tune="${s.id}"><button type="button" class="play" data-play aria-label="Play ${esc(s.t)} on Spotify"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v10l8-5z"/></svg></button><button type="button" class="srow" data-own="${s.id}"><span><b>${esc(s.t)}</b><small>${esc(s.a)}</small></span></button></div>` : ""}</div></section>`;
    $("#extra").innerHTML = `<div class="story${on ? " dressed" : ""}" id="leaves" tabindex="0" aria-label="Story, swipe up for the next page">${cover}${list.map(leaf).join("")}</div>${list.length ? `<div class="dotsv" aria-hidden="true">${"<i></i>".repeat(list.length + 1)}</div>` : ""}`;
    seen?.disconnect();
    const leaves = [...document.querySelectorAll(".leaf")], dots = [...document.querySelectorAll(".dotsv i")];
    seen = new IntersectionObserver((es) => {
      for (const e of es) {
        const i = leaves.indexOf(e.target);
        e.target.classList.toggle("in", e.isIntersecting);
        dots[i]?.classList.toggle("on", e.isIntersecting);
        if (!e.isIntersecting) continue;
        told.at = i;
        $(".dotsv")?.classList.toggle("ink", !on && i % 3 === 2);        // on a white page (glass.css)
        for (const l of leaves.slice(i, i + 3)) dress(l);         // this one and the two to come
        const tune = e.target.querySelector("[data-tune]");
        if (tune && sound()) T2kLink.along(song(tune.dataset.tune), tune.querySelector(".play")); else T2kLink.along(null);
      }
    }, { root: $("#leaves"), threshold: 0.6 });
    if (told.at) $("#leaves").scrollTop = told.at * $("#leaves").clientHeight;      // back from a song: the card you were at
    leaves.forEach((l) => seen.observe(l));
    turnByWheel($("#leaves"));
    // A list that goes on fades out at the bottom, until you're at its end.
    for (const r of document.querySelectorAll(".leaf .rows")) {
      const fade = () => r.classList.toggle("fades", r.scrollTop + r.clientHeight < r.scrollHeight - 4);
      r.addEventListener("scroll", fade, { passive: true }); fade();
      if (r.scrollHeight > r.clientHeight + 4) turnAtEnd(r);
    }
  }

  // The cover of the album behind the lower part of a card, once it has arrived.
  async function dress(leaf) {
    const tune = leaf.querySelector("[data-tune]");
    if (!tune || leaf.dataset.dress) return;
    leaf.dataset.dress = "1";
    const url = await T2kLink.sleeve(song(tune.dataset.tune));
    if (!url) { delete leaf.dataset.dress; return; }
    const img = new Image();
    img.alt = ""; img.src = url;
    try { await img.decode(); } catch { return; }
    if (!leaf.isConnected) return;
    const box = document.createElement("i");
    box.className = "sleeve";
    box.append(img);
    leaf.prepend(box);
  }

  // Turning the page. A list in a card: go on past its end (or start) and the page turns, also within the same swipe; the browser
  // only does that for a new swipe, so it's done here for all of them (.long keeps the browser out of it). The wheel of a mouse
  // turns a page per notch: by itself it would move a little and snap back.
  const ended = (r, way) => (way > 0 ? r.scrollTop + r.clientHeight >= r.scrollHeight - 2 : r.scrollTop <= 1);
  function turn(way) {
    const l = document.querySelectorAll(".leaf")[told.at + way];
    if (l) $("#leaves").scrollTo({ top: l.offsetTop, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  function turnAtEnd(r) {
    r.classList.add("long");
    let x = 0, y = 0, prev = 0, past = 0, done = true;          // past: how far the finger went on while the list was at its end
    r.addEventListener("touchstart", (e) => { ({ clientX: x, clientY: y } = e.touches[0]); prev = y; past = 0; done = e.touches.length > 1; }, { passive: true });
    const move = (e) => {
      const t = e.changedTouches[0], d = prev - t.clientY, way = Math.sign(d);
      prev = t.clientY;
      if (done || !way || Math.abs(t.clientX - x) > Math.abs(t.clientY - y)) return;
      past = !ended(r, way) ? 0 : Math.sign(past) === -way ? d : past + d;
      if (Math.abs(past) > 40) { done = true; turn(way); }
    };
    r.addEventListener("touchmove", move, { passive: true });
    r.addEventListener("touchend", move, { passive: true });
  }
  function turnByWheel(box) {
    let sum = 0, at = -1e4;
    box.addEventListener("wheel", (e) => {
      const way = Math.sign(e.deltaY), r = e.target.closest(".rows.long");
      if (!way || e.ctrlKey || (r && !ended(r, way))) return void (sum = 0);
      e.preventDefault();
      if (e.timeStamp - at < 700) return;                       // the rest of the same turn of the wheel
      const n = e.deltaY * (e.deltaMode ? 40 : 1);              // some browsers count in lines
      sum = Math.sign(sum) === way ? sum + n : n;
      if (Math.abs(sum) >= 40) { sum = 0; at = e.timeStamp; turn(way); }
    }, { passive: false });
  }

  // ---------------------------------------------------------------- both
  const song = (id) => hooks.lists().own.songs[id];
  const draw = () => { view === "story" ? drawStory() : drawYou(); fit(); };
  // The big values never break: one that's wider than the page gets a font that's just small enough (--fit in glass.css).
  function fit() {
    const all = [...document.querySelectorAll("#extra .fit")];
    for (const el of all) el.parentNode.style.removeProperty("--fit");
    const k = all.map((el) => { const c = getComputedStyle(el.parentNode); return (el.parentNode.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight)) / el.offsetWidth; });
    all.forEach((el, i) => { if (k[i] < 1) el.parentNode.style.setProperty("--fit", (k[i] * 0.99).toFixed(3)); });
  }
  addEventListener("resize", () => { if (view) fit(); });
  function wire() {
    $("#extra").addEventListener("click", (e) => {
      const pick = e.target.closest("[data-me]"), play = e.target.closest("[data-play]"), s = e.target.closest("[data-own]");
      if (pick) { localStorage.setItem(ME, pick.dataset.me); return draw(); }
      if (play) return T2kLink.play(song(play.closest("[data-tune]").dataset.tune), play);
      if (s) return hooks.open("own", Number(s.dataset.own));
      if (e.target.closest("#joinSp")) T2kLink.settings();
    });
    $("#extra").addEventListener("change", (e) => { if (e.target.id === "along") localStorage.setItem(SOUND, e.target.checked ? "1" : "0"); });
  }
  // h: { lists() -> { t2k, own }, open(kind, song) }
  function show(v, h) {
    if (!hooks) { hooks = h; wire(); }
    seen?.disconnect();
    view = v;
    draw();
  }
  function hide() { seen?.disconnect(); seen = null; view = null; $("#extra").innerHTML = ""; }
  return { show, hide, redraw: () => view && draw() };
})();
