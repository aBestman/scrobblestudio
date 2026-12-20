// The tabs "You" and "Story" of top2000.html: one voter of your own list, compared with both lists and the other voters.
//   facts(me)  everything we know, worked out once per voter; both tabs only show it
//   STATS      the panes of "You", from top to bottom: (facts) -> html, or "" to leave it out
//   STORY      the pages of "Story": (facts, pick) -> { small, big, text, song } or null to leave it out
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
    const f = {
      who, year, years, mine, nl, oi, others, list: O.name,
      votes: mine.reduce((n, s) => n + by(s, who.name).years.length, 0),
      listed,
      share: { you: listed.length / Math.max(1, mine.length), all: all.filter(nl).length / Math.max(1, all.length) },
      median: { you: middle(mine), all: middle(all), top: middle(top) },
      decades: { you: decades(mine), all: decades(all), top: decades(top) },
      artists: { you: artists(mine, O), all: artists(all, O), top: artists(top, R) },
      loyal: years.length > 1 ? mine.filter((s) => by(s, who.name).years.length === years.length) : [],
      solo: mine.filter((s) => s.by.length === 1), loved: [...mine].sort((a, b) => b.by.length - a.by.length || a.p[oi] - b.p[oi]),
      moves: listed.filter(was).map((s) => ({ s, n: was(s) - nl(s) })).sort((a, b) => b.n - a.n),
    };
    f.era = [...f.decades.you].sort((a, b) => b[1] - a[1])[0] || null;                          // [decade, share]
    cache = { own: O, me: who.name, f };
    return f;
  }

  // ---------------------------------------------------------------- "You"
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
    $("#extra").innerHTML = `<div class="you"><h1>${who ? esc(who.name) : "Who are you?"}</h1>${picker(who)}${who ? STATS.map((p) => p(facts(who))).join("") : ""}</div>`;
  }

  // ---------------------------------------------------------------- "Story"
  // pick(list): the first song of it that no earlier page played. A page without a song stays silent.
  const STORY = [
    (f, pick) => ({ small: f.years.join(" and "), big: fmt(f.votes), text: `${f.votes === 1 ? "vote" : "votes"} for ${many(f.mine.length, "song")}. This one ended highest in ${esc(f.list)}.`, song: pick(f.mine.filter((s) => s.p[f.oi])) }),
    (f, pick) => ({ small: "In the Top 2000", big: pct(f.share.you), text: `of your songs made it. For everyone in ${esc(f.list)} together it's ${pct(f.share.all)}.`, song: pick(f.listed) }),
    (f, pick) => { const s = pick([...f.listed].reverse()); return s && { small: "Just made it", big: `#${fmt(f.nl(s))}`, text: `is the place of your lowest song in the Top 2000 of ${f.year}.`, song: s }; },
    (f, pick) => f.era && { small: "Your decade", big: `${f.era[0]}s`, text: `${pct(f.era[1])} of your songs. In the Top 2000 that's ${pct(f.decades.top.get(f.era[0]) || 0)}.`, song: pick(f.mine.filter((s) => s.y && Math.floor(s.y / 10) * 10 === f.era[0])) },
    (f, pick) => { const [a, b] = f.artists.you; return a?.n > 1 && a.n > (b?.n || 0) && { small: "Your artist", big: esc(a.name), text: `${a.n} songs on your list.`, song: pick(f.mine.filter((s) => s.a.includes(a.name))) }; },
    (f, pick) => f.loyal.length > 0 && { small: "Every time", big: fmt(f.loyal.length), text: `${f.loyal.length === 1 ? "song" : "songs"} you chose in ${f.years.join(" and ")}.`, song: pick(f.loyal) },
    (f, pick) => { const m = f.moves[0]; return m?.n > 0 && { small: "Going up", big: `+${fmt(m.n)}`, text: `places in the Top 2000 since the edition before.`, song: pick([m.s], true) }; },
    (f, pick) => f.solo.length > 0 && { small: "Only you", big: fmt(f.solo.length), text: `${f.solo.length === 1 ? "song" : "songs"} nobody else chose.`, song: pick(f.solo) },
    (f, pick) => { const s = f.loved[0]; return s?.by.length > 1 && { small: "Together", big: fmt(s.by.length), text: `of you chose this one. No other song on your list has more voters.`, song: pick([s], true) }; },
    (f, pick) => { const o = f.others[0]; return o?.shared.length > 0 && { small: "Your match", big: esc(o.name), text: `${many(o.shared.length, "song")} in common, the best match of all.`, song: pick(o.shared) }; },
    (f, pick) => { const o = f.others.at(-1); return f.others.length > 1 && { small: "Your opposite", big: esc(o.name), text: o.shared.length ? `Only ${many(o.shared.length, "song")} in common.` : "Not one song in common.", song: pick(o.shared) }; },
  ];
  function pages(f) {
    const used = new Set();
    const pick = (list, even) => { const s = list.find((x) => even || !used.has(x.id)) || null; if (s) used.add(s.id); return s; };     // even: also when it was played before
    return STORY.map((p) => p(f, pick)).filter(Boolean);
  }
  const sound = () => localStorage.getItem(SOUND) !== "0";
  function drawStory() {
    const who = me(), list = who ? pages(facts(who)) : [], on = T2kLink.linked();
    const big = (t) => `<h2 style="--len:${Math.max(String(t).replace(/&[^;]+;/g, "x").length, 3)}">${t}</h2>`;
    const cover = `<section class="leaf cover"><div><p>${who ? esc(hooks.lists().own.name) : "Story"}</p>${big(who ? esc(who.name) : "Who?")}${picker(who)}
      ${!who ? "" : on ? `<label class="switch"><span>Play the songs on Spotify</span><input type="checkbox" role="switch" id="along"${sound() ? " checked" : ""}></label>` : `<button type="button" class="small" id="joinSp">Connect Spotify to hear the songs</button>`}</div>${who ? `<i class="down" aria-hidden="true"></i>` : ""}</section>`;
    const leaf = ({ small, big: b, text, song: s }) => `<section class="leaf"><div><p>${small}</p>${big(b)}<p class="say">${text}</p>${s ? `<div class="tune" data-tune="${s.id}"><button type="button" class="play" data-play aria-label="Play ${esc(s.t)} on Spotify"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v10l8-5z"/></svg></button><button type="button" class="srow" data-own="${s.id}"><span><b>${esc(s.t)}</b><small>${esc(s.a)}</small></span></button></div>` : ""}</div></section>`;
    $("#extra").innerHTML = `<div class="story" id="leaves" tabindex="0" aria-label="Story, swipe up for the next page">${cover}${list.map(leaf).join("")}</div>${list.length ? `<div class="dotsv" aria-hidden="true">${"<i></i>".repeat(list.length + 1)}</div>` : ""}`;
    seen?.disconnect();
    const leaves = [...document.querySelectorAll(".leaf")], dots = [...document.querySelectorAll(".dotsv i")];
    seen = new IntersectionObserver((es) => {
      for (const e of es) {
        const i = leaves.indexOf(e.target);
        e.target.classList.toggle("in", e.isIntersecting);
        dots[i]?.classList.toggle("on", e.isIntersecting);
        if (!e.isIntersecting) continue;
        $(".dotsv")?.classList.toggle("ink", i % 3 === 2);        // on a white page (glass.css)
        const tune = e.target.querySelector("[data-tune]");
        if (tune && sound()) T2kLink.along(song(tune.dataset.tune), tune.querySelector(".play")); else T2kLink.along(null);
      }
    }, { root: $("#leaves"), threshold: 0.6 });
    leaves.forEach((l) => seen.observe(l));
  }

  // ---------------------------------------------------------------- both
  const song = (id) => hooks.lists().own.songs[id];
  const draw = () => (view === "story" ? drawStory() : drawYou());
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
  return { show, hide };
})();
