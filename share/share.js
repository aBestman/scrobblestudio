// Friends2000 share page: a Top 2000 made from friends' votes, made in Scrobble Studio (Friends2000 → Share with
// friends) and published here as share/<id>.json, encrypted (AES-256-GCM).
// The password picks the list: one slow PBKDF2-SHA256 step turns it into 64 bytes; a hash of the first half is the
// file name, the second half is the key. So every password opens its own list and the file names give nothing
// away. KEEP IN STEP with shareKey() in js/engine-friends.js.
// "Remember on this device" keeps the derived key (not the password) in localStorage; "Lock" forgets it.
// The list is ranked here from who voted in which year, the same way as in the app: most votes first, equal votes
// in the order of the latest Top 2000, then its best position ever, then the title. So the year chips work here too.
// Three views (#lijst, #stemmers, #stats; tab bar on phones, rail on bigger screens). The year chips at the top count
// for all three. Stats compares with the real Top 2000 from ../data/top2000.json (public; loaded when opened).
(() => {
  const SHARE = { salt: "scrobblestudio-share-v1", iterations: 600000 };
  const STORE = "friends2000-share";
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmt = (n) => Number(n).toLocaleString();
  const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
  const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const store = { get() { try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; } },
    set(v) { try { localStorage.setItem(STORE, JSON.stringify(v)); } catch {} }, clear() { try { localStorage.removeItem(STORE); } catch {} } };

  // ---------------------------------------------------------------- unlocking
  async function shareKey(password) {
    const enc = new TextEncoder();
    const base = await crypto.subtle.importKey("raw", enc.encode(password.trim()), "PBKDF2", false, ["deriveBits"]);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: enc.encode(SHARE.salt), iterations: SHARE.iterations, hash: "SHA-256" }, base, 512));
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bits.slice(0, 32)));
    return { id: [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join(""), raw: bits.slice(32) };
  }
  class Nope extends Error {}
  async function open(id, raw) {
    if (!/^[0-9a-f]{32}$/.test(id)) throw new Nope("No list for this password.");
    let res;
    try { res = await fetch(`${id}.json`, { cache: "no-cache" }); } catch { throw new Error("Can't reach the website. Are you online?"); }
    if (res.status === 404) throw new Nope("No list for this password. Check it (capitals count) or ask who sent it.");
    if (!res.ok) throw new Error(`The website answered ${res.status}. Try again later.`);
    const f = await res.json();
    if (f.v !== 1 || f.cipher !== "AES-256-GCM") throw new Error("This list was made with a newer version. Reload the page.");
    const key = await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["decrypt"]);
    let plain;
    try { plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(f.iv) }, key, bytes(f.data)); }
    catch { throw new Nope("This list can't be opened with this password."); }
    const snap = JSON.parse(new TextDecoder().decode(plain));
    if (snap.v !== 1 || !Array.isArray(snap.songs)) throw new Error("This list looks damaged.");
    return snap;
  }
  $("#lockForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pw = $("#pw").value, btn = $("#unlock"), msg = $("#lockMsg");
    if (!pw.trim()) return;
    btn.disabled = true; btn.textContent = "Opening…"; msg.textContent = "";
    try {
      const { id, raw } = await shareKey(pw);
      const snap = await open(id, raw);
      if ($("#remember").checked) store.set({ id, key: b64(raw) }); else store.clear();
      $("#pw").value = "";
      start(snap, id);
    } catch (err) { msg.textContent = err.message; }
    btn.disabled = false; btn.textContent = "Open";
  });
  $("#lockBtn").addEventListener("click", () => {
    store.clear();
    S.snap = null;
    $("#app").hidden = true; $("#lock").hidden = false;
    document.body.classList.remove("unlocked");
    document.title = "Friends2000";
    $("#pw").focus();
  });
  (async () => {                                             // remembered on this device: open straight away
    const saved = store.get();
    if (!saved?.id || !saved?.key) return;
    try { start(await open(saved.id, bytes(saved.key)), saved.id); }
    catch (err) { if (err instanceof Nope) store.clear(); else $("#lockMsg").textContent = err.message; }
  })();

  // ---------------------------------------------------------------- state and ranking
  // years: null = all; view: lijst | stemmers | stats; pick: the voter shown in Stemmers (null = everyone)
  const S = { snap: null, years: null, filter: null, q: "", d: null, view: "lijst", pick: null };
  const TREND = {
    rising: ["#1a9e48", "Rising", "Climbed 25+ places in the Top 2000 just before the vote"],
    steady: ["#9a9aa2", "Steady", "In the Top 2000, within 25 places of the edition before"],
    dipping: ["#d51007", "Dipping", "Dropped 25+ places in the Top 2000 just before the vote"],
    fresh: ["#2f6fdf", "Fresh", "Just entered (or returned to) the Top 2000"],
    dropped: ["#e8a317", "Dropped out", "Was in the Top 2000 before, not in the latest edition before the vote"],
    outside: ["#8e44ad", "Never in it", "Not in any Top 2000 before the vote"],
  };
  // A page title per list (by its file name), instead of the title stored in the list. Lists not in here show their
  // own title (set under Friends2000 → Share with friends in the app).
  const TITLES = { a5f07bd00d087241c2406055063e863f: "TopWerchter 2026" };
  // Years short: '25, '26 ('19–'22 when there are no gaps).
  const shortYears = (ys) => (ys.length > 2 && ys[ys.length - 1] - ys[0] === ys.length - 1 ? `'${String(ys[0]).slice(2)}–'${String(ys[ys.length - 1]).slice(2)}`
    : ys.map((y) => `'${String(y).slice(2)}`).join(", "));
  // 2019–2022 when there are no gaps; with gaps and more than 3: "2018–2026 (8 years)"; else listed.
  const yearsText = (ys) => (ys.length > 2 && ys[ys.length - 1] - ys[0] === ys.length - 1 ? `${ys[0]}–${ys[ys.length - 1]}`
    : ys.length > 3 ? `${ys[0]}–${ys[ys.length - 1]} (${ys.length} years)` : ys.join(", "));

  // The list for some years: one vote per person per year they picked the song.
  function ballot(years) {
    const set = new Set(years), out = [];
    S.snap.songs.forEach((s, i) => {
      const voters = s.v.map(([name, ys]) => ({ name, years: ys.filter((y) => set.has(y)), free: s.f.includes(name) })).filter((x) => x.years.length);
      const votes = voters.reduce((n, x) => n + x.years.length, 0);
      if (votes) out.push({ i, s, votes, voters });
    });
    const real = (e) => (e.s.c ? e.s.r || 1e5 : 1e6), best = (e) => (e.s.c ? e.s.c.b || 1e5 : 1e6);
    return out.sort((a, b) => b.votes - a.votes || real(a) - real(b) || best(a) - best(b) || a.s.t.localeCompare(b.s.t));
  }
  // The list now, and what the most recent year changed (with only one year: compared with the year before).
  function compute() {
    const all = S.snap.years, years = S.years || all;
    const latest = years[years.length - 1], single = years.length === 1;
    const prev = single ? all.filter((y) => y < latest).slice(-1) : years.slice(0, -1);
    const now = ballot(years), before = prev.length ? ballot(prev) : [];
    const was = new Map(before.map((e, k) => [e.i, k + 1]));
    const rows = now.map((e, k) => {
      const w = was.get(e.i);
      const move = !prev.length ? null : w === undefined ? { type: "new" } : w === k + 1 ? { type: "same" }
        : { type: w > k + 1 ? "up" : "down", n: Math.abs(w - (k + 1)), was: w };
      return { ...e, pos: k + 1, move };
    });
    const inNow = new Set(now.map((e) => e.i));
    const dropped = before.filter((e) => !inNow.has(e.i)).map((e) => ({ ...e, was: was.get(e.i) }));
    const voters = S.snap.people.map((p) => p.name).filter((n) => rows.some((r) => r.voters.some((x) => x.name === n)));
    return { years, latest, single, prev, rows, dropped, voters, all: !S.years };
  }


  // ---------------------------------------------------------------- pieces
  const person = (n) => S.snap.people.find((p) => p.name === n) || { name: n, initials: n.slice(0, 2), color: "#888" };
  function dot(name, { n = 0, free = false, tip = "", cls = "" } = {}) {
    const p = person(name), me = S.filter?.people?.includes(name) ? " me" : "";
    return `<span class="dot${free ? " free" : ""}${me}${cls ? " " + cls : ""}" style="--c:${esc(p.color)}" data-person="${esc(name)}" title="${esc(tip || name)} · tap: their votes">${esc(p.initials)}${n > 1 ? `<sup>${n}</sup>` : ""}</span>`;
  }
  const voterDots = (vs) => vs.map((x) => dot(x.name, { n: x.years.length, free: x.free, tip: `${x.name}: ${x.years.join(", ")}${x.free ? " (free choice)" : ""}` })).join("");
  function chip(c) {
    if (!c) return "";
    const tip = `Top 2000: ${c.l ? `#${c.l} in ${c.ly}, ` : ""}best #${c.b} (${c.by}), in ${c.e} edition${c.e === 1 ? "" : "s"}`;
    return ` <span class="t2k${c.l ? "" : " old"}" title="${esc(tip)}">T2K${c.l ? ` #${c.l}` : ""}</span>`;
  }
  function moveTag(m, d) {
    if (!m) return "";
    const what = d.single ? `in ${d.prev[0]}` : `without ${d.latest}`;
    if (m.type === "same") return `<span class="mv same" title="Same place as ${what}">=</span>`;
    if (m.type === "up") return `<span class="mv up" title="${m.n} higher than ${what} (#${m.was})">▲${m.n}</span>`;
    if (m.type === "down") return `<span class="mv down" title="${m.n} lower than ${what} (#${m.was})">▼${m.n}</span>`;
    return `<span class="mv new" title="New thanks to ${d.single ? d.latest : `the ${d.latest} votes`}">✨</span>`;
  }
  const songTxt = (r) => `${esc(r.s.t)} <span>· ${esc(r.s.a)}</span>`;
  const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
  const sum = (xs) => xs.reduce((n, x) => n + x, 0);
  const median = (xs) => { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
  // Horizontal bars, one series (or two: ours + the real Top 2000). items: [{ label (html), v, v2?, attr?, on? }]
  function hbars(items, { two = false, fmtV = (x) => fmt(x), max } = {}) {
    const top = max ?? Math.max(1e-9, ...items.map((x) => Math.max(x.v, x.v2 ?? 0)));
    return `<div class="hbars">${items.map((x) => `<div class="hbar${x.attr ? " tap" : ""}${x.on ? " on" : ""}" ${x.attr || ""} title="${esc(x.tip || "")}">
      <span class="lab">${x.label}</span>
      <span class="track${two ? " pair" : ""}"><i style="width:${(100 * x.v) / top}%"></i>${two ? `<i class="theirs" style="width:${(100 * (x.v2 || 0)) / top}%"></i>` : ""}</span>
      <span class="val">${fmtV(x.v)}${two ? `<br>${fmtV(x.v2 || 0)}` : ""}</span></div>`).join("")}</div>`;
  }
  const miniList = (rows, right) => `<ol class="mini">${rows.map((r) => `<li data-focus="${r.i}" title="Tap: find it in the list"><span class="n">${r.pos}</span><span class="s">${songTxt(r)}</span><span class="r">${right(r)}</span></li>`).join("")}</ol>`;

  // ---------------------------------------------------------------- views (tab bar / rail)
  const VIEWS = ["lijst", "stemmers", "stats"];
  function setView(v, { push = true } = {}) {
    if (!VIEWS.includes(v)) v = "lijst";
    S.view = v;
    for (const x of VIEWS) $(`#v-${x}`).hidden = x !== v;
    document.querySelectorAll(".tab").forEach((b) => { if (b.dataset.view === v) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    if (push && location.hash !== "#" + v) history.pushState(null, "", "#" + v);
    drawView();
  }
  function drawView() {
    if (!S.snap) return;
    if (S.view === "lijst") requestAnimationFrame(sizeWindow);
    if (S.view === "stemmers") drawStemmers();
    if (S.view === "stats") drawStats();
  }
  window.addEventListener("popstate", () => setView(location.hash.slice(1), { push: false }));

  // ---------------------------------------------------------------- filters (one at a time; tap again = off)
  const FILTERS = {
    person: (n) => ({ key: "p:" + n, label: `${n}'s votes`, people: [n], test: (r) => r.voters.some((x) => x.name === n) }),
    pair: (a, b) => ({ key: `2:${a}|${b}`, label: `picked by both ${a} and ${b}`, people: [a, b],
      test: (r) => r.voters.some((x) => x.name === a) && r.voters.some((x) => x.name === b) }),
    decade: (dec) => ({ key: "d:" + dec, label: `released in the ${dec}s`, decade: dec, test: (r) => r.s.y && Math.floor(r.s.y / 10) * 10 === dec }),
    trend: (n, k) => {
      const ids = new Set(person(n).trendSongs?.[k] || []);
      return { key: `t:${n}|${k}`, label: `${n}'s votes for ${TREND[k][1].toLowerCase()} songs`, people: [n], test: (r) => ids.has(r.i) };
    },
    artist: (a) => ({ key: "a:" + a, label: `songs by ${a}`, test: (r) => r.s.a === a }),
    new: () => ({ key: "new", label: `new thanks to ${S.d.single ? S.d.latest : `the ${S.d.latest} votes`}`, test: (r) => r.move?.type === "new" }),
    shared: () => ({ key: "shared", label: "picked by 2 or more people", test: (r) => r.voters.length > 1 }),
    t2k: () => ({ key: "t2k", label: `in the Top 2000 ${S.snap.t2kYear || ""}`, test: (r) => r.s.c?.l }),
    never: () => ({ key: "never", label: "never in the Top 2000", test: (r) => !r.s.c }),
  };
  // A filter always shows in De lijst (switching to it when needed).
  function setFilter(f) {
    S.filter = f && S.filter?.key === f.key ? null : f;
    if (S.view !== "lijst") setView("lijst");
    drawList(); drawVoters();
    $("#listWindow").scrollTop = 0;
    $(".list-card").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function focusSong(i) {
    const k = S.d.rows.findIndex((r) => r.i === i);
    if (k < 0) return;
    if (S.view !== "lijst") setView("lijst");
    if (S.filter && !S.filter.test(S.d.rows[k])) S.filter = null;
    if (S.q) { S.q = ""; $("#search").value = ""; }
    drawList(); drawVoters();
    const li = document.querySelector(`#list li[data-i="${i}"]`), win = $("#listWindow");
    if (!li) return;
    $(".list-card").scrollIntoView({ behavior: "smooth", block: "start" });
    win.scrollTo({ top: li.offsetTop - win.clientHeight / 2 + li.offsetHeight / 2, behavior: "smooth" });
    li.classList.remove("flash"); void li.offsetWidth; li.classList.add("flash");
  }

  // ---------------------------------------------------------------- start, header
  function start(snap, id) {
    S.snap = snap; S.years = null; S.filter = null; S.q = ""; S.pick = null;
    $("#search").value = "";
    $("#lock").hidden = true; $("#app").hidden = false;
    document.body.classList.add("unlocked");
    const title = TITLES[id] || snap.title;
    document.title = TITLES[id] || `${snap.title} · Friends2000`;
    $("#title").textContent = title;
    $("#made").textContent = `updated ${new Date(snap.made).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}`;
    const sp = $("#spotify");
    sp.hidden = !snap.playlist;
    if (snap.playlist) sp.href = snap.playlist;
    redraw();
    setView(location.hash.slice(1), { push: false });
  }
  function redraw() {
    S.d = compute();
    if (S.filter?.people?.some((n) => !S.d.voters.includes(n))) S.filter = null;
    if (S.pick && !S.d.voters.includes(S.pick)) S.pick = null;
    const d = S.d;
    $("#sub").textContent = `${d.voters.length} friends · ${fmt(d.rows.reduce((n, r) => n + r.votes, 0))} votes · ${fmt(d.rows.length)} songs · votes in ${shortYears(d.all ? S.snap.years : d.years)}`;
    $("#years").innerHTML = (S.snap.years.length > 1 ? `<button type="button" class="chip${d.all ? " active" : ""}" data-years="all">All years</button>`
      + S.snap.years.map((y) => `<button type="button" class="chip${!d.all && d.years.includes(y) ? " active" : ""}" data-year="${y}">${y}</button>`).join("") : "");
    const cmp = !d.prev.length ? "" : d.single ? ` Colours and arrows: compared with ${d.prev[0]}.` : ` Colours and arrows: what ${d.latest} changed.`;
    $("#info").innerHTML = `The number on the right = votes. Most votes first (one per person per year); equal votes in the order of the Top 2000 ${esc(S.snap.t2kYear || "")}.${cmp} Tap a circle for someone's votes.`;
    $("#dropped").innerHTML = d.dropped.length ? `<details class="dropped"><summary>Out since ${d.single ? d.prev[0] : `the ${d.latest} votes`}: ${d.dropped.length} song${d.dropped.length === 1 ? "" : "s"}</summary>
      <div class="list-window" style="--win:420px"><ol class="list">${d.dropped.map((r) => `<li class="row chg-out"><span class="pos" title="Was #${r.was}">${r.was}</span>
        <span><div class="t">${esc(r.s.t)}${chip(r.s.c)}</div><div class="a">${esc(r.s.a)}</div><div class="dots">${voterDots(r.voters)}</div></span>
        <span class="side"><span class="votes">${r.votes}</span><span class="mv out">out</span></span></li>`).join("")}</ol></div></details>` : "";
    drawVoters(); drawCards(); drawList(); drawView();
  }

  // ---------------------------------------------------------------- De lijst
  function drawVoters() {
    $("#voters").innerHTML = S.d.voters.map((n) => `<span class="voter${S.filter?.people?.includes(n) ? " on" : ""}" data-person="${esc(n)}" title="Tap: ${esc(n)}'s votes">${dot(n)}${esc(n)}</span>`).join("");
  }
  function drawCards() {
    const d = S.d, rows = d.rows;
    if (!rows.length) { $("#cards").innerHTML = ""; return; }
    const card = (v, l, attr, cls = "") => `<div class="stat${cls}" ${attr}><div class="v">${v}</div><div class="l">${l}</div></div>`;
    const focus = (r) => `data-focus="${r.i}" title="Tap: find it in the list"`;
    const filt = (k) => `data-filter="${k}" title="Tap: only these songs"`;
    const by = d.single ? d.latest : `the ${d.latest} votes`;
    const shared = rows.filter((r) => r.voters.length > 1).length, inT2k = rows.filter((r) => r.s.c?.l).length;
    const fresh = rows.filter((r) => r.move?.type === "new").length;
    const climber = rows.filter((r) => r.move?.type === "up").sort((a, b) => b.move.n - a.move.n)[0];
    const dated = rows.filter((r) => r.s.y);
    const oldest = dated.slice().sort((a, b) => a.s.y - b.s.y)[0], newest = dated.slice().sort((a, b) => b.s.y - a.s.y)[0];
    const gem = rows.find((r) => r.voters.length > 1 && !r.s.c);
    const loyal = rows.flatMap((r) => r.voters.map((x) => ({ r, name: x.name, times: x.years.length }))).sort((a, b) => b.times - a.times || a.r.pos - b.r.pos)[0];
    $("#cards").innerHTML = [
      card("#1", `${songTxt(rows[0])} · <b>${rows[0].votes} votes</b> from ${rows[0].voters.length}`, focus(rows[0]), " hero"),
      card(fmt(rows.length), `songs, <b>${fmt(shared)}</b> picked by 2+ people`, filt("shared")),
      d.prev.length ? card(`✨ ${fresh}`, `new songs thanks to ${by}${d.dropped.length ? ` · ${d.dropped.length} out` : ""}`, filt("new")) : "",
      climber ? card(`<span class="mv up">▲${climber.move.n}</span>`, `biggest climber with ${by}: ${songTxt(climber)}`, focus(climber)) : "",
      card(`${pct(inT2k, rows.length)}%`, `in the Top 2000 ${esc(S.snap.t2kYear || "")} (${fmt(inT2k)} songs)`, filt("t2k")),
      gem ? card("💎", `hidden gem: ${songTxt(gem)} · ${gem.votes} votes, never in the Top 2000`, focus(gem)) : "",
      oldest ? card(oldest.s.y, `oldest: ${songTxt(oldest)}`, focus(oldest)) : "",
      newest ? card(newest.s.y, `newest: ${songTxt(newest)}`, focus(newest)) : "",
      loyal && loyal.times > 1 ? card(`${loyal.times}×`, `most loyal: ${esc(loyal.name)} voted ${songTxt(loyal.r)}`, focus(loyal.r)) : "",
    ].join("");
  }
  function drawList() {
    const d = S.d, f = S.filter, q = S.q.trim().toLowerCase();
    let rows = f ? d.rows.filter(f.test) : d.rows;
    if (q) rows = rows.filter((r) => (r.s.t + " " + r.s.a).toLowerCase().includes(q));
    $("#filter").innerHTML = f ? `<span class="filterchip">Showing: <b>${esc(f.label)}</b> · ${fmt(rows.length)} song${rows.length === 1 ? "" : "s"}
      <button type="button" data-clear="1">× show all</button></span>` : "";
    $("#list").innerHTML = rows.map((r) => `<li class="row${r.move ? ` chg-${r.move.type}` : ""}${r.pos <= 3 ? " top3" : r.pos <= 10 ? " top10" : ""}" data-i="${r.i}">
        <span class="pos">${r.pos}</span>
        <span><div class="t">${esc(r.s.t)}${chip(r.s.c)}</div><div class="a">${esc(r.s.a)}${r.s.y ? ` · ${r.s.y}` : ""}</div><div class="dots">${voterDots(r.voters)}</div></span>
        <span class="side"><span class="votes" title="${r.votes} vote${r.votes === 1 ? "" : "s"} from ${r.voters.length} ${r.voters.length === 1 ? "person" : "people"}">${r.votes}</span>${moveTag(r.move, d)}</span></li>`).join("")
      || `<li class="none">${q ? "No song matches your search." : "No songs."}</li>`;
    $("#winHint").textContent = rows.length > 10 ? `${fmt(rows.length)} songs · scroll inside the list` : "";
    if (S.view === "lijst") requestAnimationFrame(sizeWindow);
  }
  // The list window is 10 songs high (rows differ in height), but never taller than 70% of the screen.
  function sizeWindow() {
    const win = $("#listWindow"), lis = [...$("#list").children];
    if (!lis.length || win.offsetParent === null) return;
    const ten = sum(lis.slice(0, 10).map((li) => li.offsetHeight)) + 2;
    win.style.setProperty("--win", `${Math.min(ten, Math.round(innerHeight * 0.7))}px`);
  }
  window.addEventListener("resize", () => { if (S.view === "lijst") sizeWindow(); });

  // ---------------------------------------------------------------- Stemmers
  function drawStemmers() {
    const d = S.d;
    $("#picker").innerHTML = `<button type="button" class="pick all${S.pick ? "" : " on"}" data-pick=""><span class="dot" style="--c:transparent">All</span><span>Group</span></button>`
      + d.voters.map((n) => { const p = person(n);
        return `<button type="button" class="pick${S.pick === n ? " on" : ""}" data-pick="${esc(n)}"><span class="dot" style="--c:${esc(p.color)}">${esc(p.initials)}</span><span>${esc(n)}</span></button>`; }).join("");
    $("#voter").innerHTML = S.pick ? voterPage(S.pick) : everyonePage();
    if (S.pick) fillVoterDecades();
    // Scrollable lists that show 5 songs (measured, as rows can wrap).
    requestAnimationFrame(() => document.querySelectorAll("#voter .scroll5").forEach((el) => {
      const lis = [...el.children];
      if (lis.length > 5) el.style.maxHeight = `${sum(lis.slice(0, 5).map((li) => li.offsetHeight)) + 1}px`;
    }));
  }
  // Group: votes per voter, the table per voter and the taste twins.
  function everyonePage() {
    const d = S.d, ps = S.snap.people.filter((p) => d.voters.includes(p.name));
    const lean = (tr, n) => { const top = Object.keys(TREND).sort((a, b) => tr[b] - tr[a])[0]; return tr[top] / n >= 0.4 ? TREND[top][1].toLowerCase() : "mixed"; };
    const bar = (p) => `<span class="profile">${Object.keys(TREND).filter((k) => p.trends[k]).map((k) =>
      `<span style="flex:${p.trends[k]};background:${TREND[k][0]}" title="${TREND[k][1]}: ${p.trends[k]} of ${p.votes} votes (${pct(p.trends[k], p.votes)}%)"></span>`).join("")}</span>`;
    const tw = (S.snap.twins || []).filter((t) => d.voters.includes(t.a) && d.voters.includes(t.b));
    const byVotes = d.voters.map((n) => ({ n, v: sum(d.rows.map((r) => r.voters.find((x) => x.name === n)?.years.length || 0)) })).sort((a, b) => b.v - a.v);
    return `<section class="card"><h2>Who brings the most votes</h2>
        ${hbars(byVotes.map((x) => ({ label: `${dot(x.n)}${esc(x.n)}`, v: x.v, attr: `data-pick="${esc(x.n)}"`, tip: `Tap: ${x.n} in detail` })))}</section>
      <section class="card"><h2>Per voter</h2><div class="tablewrap"><table>
        <thead><tr><th>Voter</th><th title="Years with a vote list">Years</th><th title="Votes (and different songs)">Votes</th>
          <th title="Average age of the songs when voted">Avg age</th><th>Voting profile</th>
          <th title="Songs only this person voted for">Own picks</th><th title="Songs voted for in 2 or more years">Repeats</th></tr></thead>
        <tbody>${ps.map((p) => `<tr data-pick="${esc(p.name)}" title="Tap: ${esc(p.name)} in detail">
          <td>${dot(p.name)}${esc(p.name)}</td><td title="${p.rounds.join(", ")}">${p.rounds.length}</td>
          <td>${p.votes} <small class="muted">(${p.songs} songs)</small></td><td>${p.age === null ? "–" : `${p.age} yr`}</td>
          <td>${bar(p)} <small class="muted">${lean(p.trends, p.votes)}</small></td><td>${p.unique}</td><td>${p.repeat}</td></tr>`).join("")}</tbody></table></div>
        <div class="legend" style="margin-top:10px">${Object.values(TREND).map(([c, n, t]) => `<span title="${esc(t)}"><i style="background:${c}"></i>${n}</span>`).join("")}</div>
        <p class="note">The table counts all years of this list (${yearsText(S.snap.years)}).</p></section>
      <section class="card"><h2>Taste twins</h2>${tw.length ? tw.map((t) => `<div class="twin" data-a="${esc(t.a)}" data-b="${esc(t.b)}" title="Tap: songs both picked">${dot(t.a)}${dot(t.b)}
        <span>${esc(t.a)} &amp; ${esc(t.b)}</span><b>${t.common} in common</b><span class="muted">${t.pct}%</span></div>`).join("") : `<p class="muted">No songs in common.</p>`}</section>`;
  }
  // One voter in depth (for the years picked at the top).
  function voterPage(n) {
    const d = S.d, p = person(n);
    const mineOf = (r) => r.voters.find((x) => x.name === n);
    const mine = d.rows.filter((r) => mineOf(r));
    if (!mine.length) return `<p class="muted">${esc(n)} has no votes in these years.</p>`;
    const votes = sum(mine.map((r) => mineOf(r).years.length));
    const yrs = d.years.filter((y) => mine.some((r) => mineOf(r).years.includes(y)));
    const own = mine.filter((r) => r.voters.length === 1);
    const dated = mine.filter((r) => r.s.y);
    const oldest = dated.slice().sort((a, b) => a.s.y - b.s.y)[0], newest = dated.slice().sort((a, b) => b.s.y - a.s.y)[0];
    const loyal = mine.filter((r) => mineOf(r).years.length > 1).sort((a, b) => mineOf(b).years.length - mineOf(a).years.length || a.pos - b.pos);
    const votesOf = (rows) => sum(rows.map((r) => mineOf(r).years.length));
    // The four cards: a flashy title, a big number, a small line.
    const card = (k, v, l, attr = "") => `<div class="stat titled" ${attr}><div class="k">${k}</div><div class="v">${v}</div><div class="l">${l}</div></div>`;
    const notT2k = votesOf(mine.filter((r) => !r.s.c?.l)), ownVotes = votesOf(own);
    const ages = mine.flatMap((r) => (r.s.y ? mineOf(r).years.map((y) => y - r.s.y) : []));
    const avgAge = ages.length ? Math.round(sum(ages) / ages.length) : null;
    // Decades: share of this voter's votes vs the group's (and the real Top 2000's, once loaded).
    const decOf = (rows, w) => { const m = {}; for (const r of rows) if (r.s.y) { const k = Math.floor(r.s.y / 10) * 10; m[k] = (m[k] || 0) + w(r); } return m; };
    const mineDec = decOf(mine, (r) => mineOf(r).years.length), allDec = decOf(d.rows, (r) => r.votes);
    S.decWant = { n, d, mineDec, allDec };
    // Taste match with every other voter: songs in common out of the songs either of them picked.
    const others = d.voters.filter((o) => o !== n).map((o) => {
      const theirs = d.rows.filter((r) => r.voters.some((x) => x.name === o));
      const common = mine.filter((r) => r.voters.some((x) => x.name === o)).length;
      return { o, common, pct: pct(common, mine.length + theirs.length - common) };
    }).sort((a, b) => b.pct - a.pct || b.common - a.common);
    const best = others[0], worst = others[others.length - 1];
    const trends = Object.keys(TREND).filter((k) => p.trends?.[k]);
    return `<div class="vhead">${dot(n, { cls: "big" })}<div><h2>${esc(n)}</h2>
        <p class="muted">${fmt(votes)} votes for ${fmt(mine.length)} songs in ${yrs.length} ${yrs.length === 1 ? "year" : "years"}</p></div>
        <button type="button" class="btn red" data-person="${esc(n)}">Show in the list</button></div>
      <section class="cards cards4">
        ${card("Brede smaak", fmt(mine.length), `different songs · <b>${fmt(votes)}</b> votes in total`)}
        ${card("Hipster", `${pct(notT2k, votes)}%`, `of the votes not in the Top 2000 ${esc(S.snap.t2kYear || "")} · <b>${pct(ownVotes, votes)}%</b> only ${esc(n)} chose`)}
        ${avgAge !== null ? card("Stemleeftijd", `${avgAge} <small>yr</small>`, `average age of a song when voted · oldest <b>${oldest.s.y}</b>, newest <b>${newest.s.y}</b>`) : ""}
        ${best ? card("Stembuddy", esc(best.o), `${best.pct}% match${worst && worst !== best ? ` · smallest: <b>${esc(worst.o)}</b> (${worst.pct}%)` : ""}`,
          `data-pair="${esc(n)}|${esc(best.o)}" title="Tap: songs both picked"`) : ""}
      </section>
      <section class="card"><h2>Taste match</h2>
        ${others.length ? hbars(others.map((x) => ({ label: `${dot(x.o)}${esc(x.o)}`, v: x.pct, attr: `data-pair="${esc(n)}|${esc(x.o)}"`, tip: `${x.common} songs in common · tap: those songs` })), { fmtV: (v) => v + "%" }) : `<p class="muted">Nobody else voted in these years.</p>`}
        <p class="note">Songs in common out of all songs either of them picked; the longest bar is the best match. Tap a bar for the songs.</p></section>
      <section class="card"><h2>Decades: ${esc(n)} vs the group vs the Top 2000</h2><div id="vDecades">${decadeBars(S.decWant, null)}</div></section>
      ${trends.length ? `<section class="card"><h2>Voting profile</h2>${donut(n, p, trends)}
        <p class="note">Where the songs stood in the Top 2000 just before each vote (all years of this list). Tap a part for those songs.</p></section>` : ""}
      <div class="grid2">
        ${loyal.length ? `<section class="card"><h2>Loyal to</h2><ol class="loyal">${loyal.slice(0, 5).map((r) => { const ys = mineOf(r).years;
          return `<li data-focus="${r.i}" title="Tap: find it in the list"><span class="s"><b>${esc(r.s.t)}</b><span>${esc(r.s.a)}</span></span>
            <span class="frac"><b>${ys.length}</b><i>/</i>${yrs.length}</span>
            <span class="pips">${yrs.map((y) => `<span class="${ys.includes(y) ? "on" : ""}" title="${y}: ${ys.includes(y) ? "voted" : "not voted"}">'${String(y).slice(2)}</span>`).join("")}</span></li>`; }).join("")}</ol>
          <p class="note">Voted for in this many of ${esc(n)}'s ${yrs.length} vote lists.</p></section>` : ""}
        ${own.length ? `<section class="card"><h2>Only ${esc(n)} chose <small class="muted">(${own.length})</small></h2><ol class="mini scroll5">${own.map((r) =>
          `<li data-focus="${r.i}" title="Tap: find it in the list"><span class="n">${r.pos}</span><span class="s">${songTxt(r)}</span><span class="r">${t2kBadge(r.s.c)}</span></li>`).join("")}</ol></section>` : ""}
      </div>
      <section class="card"><h2>All of ${esc(n)}'s songs</h2><div class="list-window" style="--win:440px">${miniList(mine, (r) => `${mineOf(r).years.join(", ")}${mineOf(r).free ? " · free" : ""}`)}</div></section>`;
  }

  // A colourful Top 2000 label by how high the song stood: top 100, top 500, the rest, or never in it.
  function t2kBadge(c) {
    if (!c?.l) return `<span class="tk tk-never" title="${c ? `Not in the latest Top 2000 (best #${c.b} in ${c.by})` : "Never in the Top 2000"}">${c ? "dropped out" : "never in T2K"}</span>`;
    const tier = c.l <= 100 ? "tk-100" : c.l <= 500 ? "tk-500" : "tk-2000";
    return `<span class="tk ${tier}" title="Top 2000 ${c.ly}: #${c.l} · best #${c.b} (${c.by})">T2K #${c.l}</span>`;
  }
  // Decades, three bars each: the voter, the group, and the real Top 2000 (share of its songs; filled in once loaded).
  function decadeBars(w, real) {
    const tot = (m) => sum(Object.values(m || {})) || 1;
    const mt = tot(w.mineDec), at = tot(w.allDec), rt = tot(real);
    const decs = [...new Set([...Object.keys(w.mineDec), ...Object.keys(w.allDec), ...Object.keys(real || {})])].map(Number).sort((a, b) => b - a);   // newest decade on top
    const share = (m, k, t) => (100 * ((m || {})[k] || 0)) / t;
    const rows = decs.map((k) => ({ k, v: [share(w.mineDec, k, mt), share(w.allDec, k, at), real ? share(real, k, rt) : 0] }));
    const max = Math.max(1e-9, ...rows.flatMap((r) => r.v));
    const series = [[w.n, "var(--ours)"], ["Group", "var(--group)"], ["Top2000", "var(--theirs)"]];
    return `<div class="legend">${series.map(([s, c]) => `<span><i style="background:${c}"></i>${esc(s)}</span>`).join("")}${real ? "" : `<span class="muted">(Top2000 loading…)</span>`}</div>
      <div class="hbars">${rows.map((r) => `<div class="hbar${w.mineDec[r.k] || w.allDec[r.k] ? " tap" : ""}" ${w.mineDec[r.k] || w.allDec[r.k] ? `data-decade="${r.k}"` : ""}
        title="${r.k}s: ${Math.round(r.v[0])}% of ${esc(w.n)}'s votes, ${Math.round(r.v[1])}% of the group's${real ? `, ${Math.round(r.v[2])}% of the Top 2000` : ""}">
        <span class="lab">${String(r.k).slice(2)}s</span>
        <span class="track trio">${r.v.map((v, k) => `<i style="width:${(100 * v) / max}%;background:${series[k][1]}"></i>`).join("")}</span>
        <span class="val">${Math.round(r.v[0])}%</span></div>`).join("")}</div>`;
  }
  // Voting profile as a donut: one ring part per kind of song, the total in the middle, a legend with counts.
  function donut(n, p, keys) {
    const total = sum(keys.map((k) => p.trends[k])), R = 54, C = 2 * Math.PI * R;
    let at = 0;
    const parts = keys.map((k) => { const len = (C * p.trends[k]) / total, gap = keys.length > 1 ? Math.min(3, len / 2) : 0;
      const s = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${TREND[k][0]}" stroke-width="24" stroke-dasharray="${(len - gap).toFixed(2)} ${(C - len + gap).toFixed(2)}"
        stroke-dashoffset="${(-at).toFixed(2)}" transform="rotate(-90 70 70)" data-trend="${k}" data-who="${esc(n)}" style="cursor:pointer"><title>${TREND[k][1]}: ${p.trends[k]} (${pct(p.trends[k], total)}%) · ${TREND[k][2]}</title></circle>`;
      at += len; return s; }).join("");
    return `<div class="donut"><svg viewBox="0 0 140 140" role="img" aria-label="Voting profile of ${esc(n)}">${parts}
        <text x="70" y="68" text-anchor="middle" class="dn-n">${total}</text><text x="70" y="86" text-anchor="middle" class="dn-l">votes</text></svg>
      <ul class="dn-legend">${keys.map((k) => `<li data-trend="${k}" data-who="${esc(n)}" title="${esc(TREND[k][2])} · tap: these songs"><i style="background:${TREND[k][0]}"></i>${TREND[k][1]}<b>${p.trends[k]}</b><span>${pct(p.trends[k], total)}%</span></li>`).join("")}</ul></div>`;
  }
  // The real Top 2000's songs per decade (edition E), for the voter's decade chart.
  function fillVoterDecades() {
    const w = S.decWant;
    loadT2k().then((t) => {
      if (S.decWant !== w || !$("#vDecades")) return;
      const ei = t.years.indexOf(edition(t)), m = {};
      for (const s of t.songs) if (s[3][ei] && s[2]) { const k = Math.floor(s[2] / 10) * 10; m[k] = (m[k] || 0) + 1; }
      $("#vDecades").innerHTML = decadeBars(w, m);
    }).catch(() => {});
  }
  const edition = (t) => (t.years.includes(Number(S.snap.t2kYear)) ? Number(S.snap.t2kYear) : t.years[t.years.length - 1]);

  // ---------------------------------------------------------------- Stats: the list vs the real Top 2000
  // ../data/top2000.json (public, from the app): every song ever in the Top 2000 with its position per edition.
  // A song of ours is matched exactly by where it stood: its latest position (c.l in c.ly) or its best (c.b in c.by).
  let T2K = null;
  const loadT2k = () => (T2K ||= fetch("../data/top2000.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((t) => {
    const at = new Map();                                   // "year:position" → song
    t.songs.forEach(([a, title, y, p], i) => p.forEach((pos, k) => { if (pos) at.set(`${t.years[k]}:${pos}`, i); }));
    return { ...t, at };
  }).catch((e) => { T2K = null; throw e; }));
  function drawStats() {
    $("#stats").innerHTML = `<p class="loading">Loading the Top 2000…</p>`;
    const want = S.d;
    loadT2k().then((t) => { if (S.d === want && S.view === "stats") $("#stats").innerHTML = statsPage(t); })
      .catch(() => { $("#stats").innerHTML = `<section class="card"><p class="muted">Couldn't load the Top 2000 (are you online?). Try again later.</p></section>`; });
  }
  function statsPage(t) {
    const d = S.d, rows = d.rows;
    const E = t.years.includes(Number(S.snap.t2kYear)) ? Number(S.snap.t2kYear) : t.years[t.years.length - 1], ei = t.years.indexOf(E);
    const idOf = (c) => (!c ? null : c.l ? t.at.get(`${c.ly}:${c.l}`) ?? null : t.at.get(`${c.by}:${c.b}`) ?? null);
    const ourBy = new Map();                                // T2K song → our row
    for (const r of rows) { const id = idOf(r.s.c); if (id !== null && !ourBy.has(id)) ourBy.set(id, r); }
    const real = t.songs.map((s, i) => ({ i, a: s[0], t: s[1], y: s[2], pos: s[3][ei] })).filter((s) => s.pos).sort((a, b) => a.pos - b.pos);
    const both = real.filter((s) => ourBy.has(s.i)).map((s) => ({ s, r: ourBy.get(s.i) }));
    // Agreement: Spearman's rank correlation over the songs in both lists.
    let rho = null;
    if (both.length > 4) {
      const byOurs = both.slice().sort((a, b) => a.r.pos - b.r.pos), rank = new Map(byOurs.map((x, k) => [x, k + 1]));
      const n = both.length, d2 = sum(both.map((x, k) => (k + 1 - rank.get(x)) ** 2));
      rho = 1 - (6 * d2) / (n * (n * n - 1));
    }
    const agreeWord = rho === null ? "" : rho > 0.6 ? "very much like the country" : rho > 0.35 ? "fairly like the country" : rho > 0.1 ? "a little like the country" : "our own way";
    const top100 = real.slice(0, 100), have100 = top100.filter((s) => ourBy.has(s.i)).length;
    const skipped = real.filter((s) => !ourBy.has(s.i)).slice(0, 8);
    const ratio = (x) => Math.log(x.s.pos / x.r.pos);
    const weLove = both.filter((x) => x.s.pos > x.r.pos).sort((a, b) => ratio(b) - ratio(a)).slice(0, 6);
    const theyLove = both.filter((x) => x.s.pos < x.r.pos).sort((a, b) => ratio(a) - ratio(b)).slice(0, 6);
    const never = rows.filter((r) => !r.s.c);
    // Decades: share of our votes vs share of the songs in the real list.
    const dec = (y) => Math.floor(y / 10) * 10, ourDec = {}, realDec = {};
    for (const r of rows) if (r.s.y) ourDec[dec(r.s.y)] = (ourDec[dec(r.s.y)] || 0) + r.votes;
    for (const s of real) if (s.y) realDec[dec(s.y)] = (realDec[dec(s.y)] || 0) + 1;
    const ourTot = sum(Object.values(ourDec)) || 1, realTot = sum(Object.values(realDec)) || 1;
    const decs = [...new Set([...Object.keys(ourDec), ...Object.keys(realDec)])].map(Number).sort((a, b) => b - a);   // newest on top
    const ourMed = median(rows.flatMap((r) => (r.s.y ? Array(r.votes).fill(r.s.y) : []))), realMed = median(real.map((s) => s.y).filter(Boolean));
    // Artists with the most votes.
    const art = new Map();
    for (const r of rows) { const a = art.get(r.s.a) || { a: r.s.a, v: 0, n: 0 }; a.v += r.votes; a.n++; art.set(r.s.a, a); }
    const artists = [...art.values()].sort((a, b) => b.v - a.v || b.n - a.n).slice(0, 10);
    const realArt = new Map(); for (const s of real) realArt.set(s.a, (realArt.get(s.a) || 0) + 1);
    const consensus = rows.slice().sort((a, b) => b.voters.length - a.voters.length || a.pos - b.pos).slice(0, 6);
    const card = (v, l, attr = "") => `<div class="stat" ${attr}><div class="v">${v}</div><div class="l">${l}</div></div>`;
    const realLi = (s) => { const r = ourBy.get(s.i);
      return `<li ${r ? `data-focus="${r.i}" title="Tap: find it in our list"` : ""}><span class="n">${s.pos}</span><span class="s">${esc(s.t)} <span>· ${esc(s.a)}</span></span><span class="r">${r ? `ours #${r.pos}` : "not in ours"}</span></li>`; };
    return `<section class="cards">
        <div class="stat hero"><div class="v">${rho === null ? "–" : rho.toFixed(2)}</div><div class="l"><b>Agreement with the Top 2000 ${E}</b>${agreeWord ? `: we rank ${agreeWord}` : ""} (1 = same order, 0 = no link; over ${fmt(both.length)} songs in both)</div></div>
        ${card(`${pct(both.length, rows.length)}%`, `of our ${fmt(rows.length)} songs are in the Top 2000 ${E}`, `data-filter="t2k" title="Tap: only these songs"`)}
        ${card(`${have100}<small class="muted" style="font-size:16px"> / 100</small>`, `of the real top 100 are in our list`)}
        ${card(fmt(never.length), "songs that were never in any Top 2000", `data-filter="never" title="Tap: only these songs"`)}
        ${ourMed && realMed ? card(`${ourMed} <small class="muted" style="font-size:16px">vs ${realMed}</small>`, `middle release year: ours (by votes) vs the Top 2000 ${E}`) : ""}
      </section>
      <section class="card"><h2>Top 10: us vs the country</h2><div class="vs">
        <div><h3 class="ours">Friends2000</h3>${miniList(rows.slice(0, 10), (r) => (r.s.c?.l ? `T2K #${r.s.c.l}` : "not in T2K"))}</div>
        <div><h3 class="theirs">Top 2000 ${E}</h3><ol class="mini">${real.slice(0, 10).map(realLi).join("")}</ol></div></div></section>
      ${both.length > 2 ? `<section class="card"><h2>Our position vs the country's</h2>${scatter(both, E)}
        <p class="note">Each dot is a song in both lists. On the dashed line we agree; above it the country ranks it higher than we do, below it lower. Both scales are logarithmic (the top is spread out). Hover or tap a dot for the song.</p></section>` : ""}
      <div class="grid2">
        <section class="card"><h2>We love it more</h2>${weLove.length ? `<ol class="mini">${weLove.map((x) => `<li data-focus="${x.r.i}"><span class="n">${x.r.pos}</span><span class="s">${songTxt(x.r)}</span><span class="r">T2K #${x.s.pos}</span></li>`).join("")}</ol>` : `<p class="muted">–</p>`}</section>
        <section class="card"><h2>The country loves it more</h2>${theyLove.length ? `<ol class="mini">${theyLove.map((x) => `<li data-focus="${x.r.i}"><span class="n">${x.r.pos}</span><span class="s">${songTxt(x.r)}</span><span class="r">T2K #${x.s.pos}</span></li>`).join("")}</ol>` : `<p class="muted">–</p>`}</section>
      </div>
      <section class="card"><h2>Decades: us vs the Top 2000 ${E}</h2>
        <div class="legend"><span><i style="background:var(--ours)"></i>Our votes</span><span><i style="background:var(--theirs)"></i>Songs in the Top 2000 ${E}</span></div>
        ${hbars(decs.map((k) => ({ label: `${String(k).slice(2)}s`, v: (100 * (ourDec[k] || 0)) / ourTot, v2: (100 * (realDec[k] || 0)) / realTot, attr: ourDec[k] ? `data-decade="${k}"` : "",
          tip: `${k}s: ${Math.round((100 * (ourDec[k] || 0)) / ourTot)}% of our votes, ${Math.round((100 * (realDec[k] || 0)) / realTot)}% of the Top 2000 · tap: our songs from then` })), { two: true, fmtV: (v) => Math.round(v) + "%" })}</section>
      <div class="grid2">
        <section class="card"><h2>Our biggest artists</h2>${hbars(artists.map((a) => ({ label: esc(a.a), v: a.v, attr: `data-artist="${esc(a.a)}"`, tip: `${a.v} votes for ${a.n} song${a.n === 1 ? "" : "s"}; ${realArt.get(a.a) || 0} in the Top 2000 ${E} · tap: their songs` })))}
          <p class="note">Votes per artist (hover for the number of songs and how many are in the Top 2000).</p></section>
        <section class="card"><h2>The country's favourites we skipped</h2><ol class="mini">${skipped.map(realLi).join("")}</ol></section>
      </div>
      <section class="card"><h2>Most agreed on</h2>${miniList(consensus, (r) => `${r.voters.length} of ${d.voters.length} friends`)}</section>`;
  }
  // Scatter: our position (x) vs the Top 2000's (y), both log scale; the diagonal = same position.
  function scatter(both, E) {
    const W = 640, H = 360, L = 42, R = 12, T = 10, B = 34;
    const maxX = Math.max(10, ...both.map((x) => x.r.pos)), maxY = 2000;
    const sx = (v) => L + (Math.log10(v) / Math.log10(maxX)) * (W - L - R), sy = (v) => T + (Math.log10(v) / Math.log10(maxY)) * (H - T - B);
    const ticksX = [1, 3, 10, 30, 100, 300, 1000].filter((v) => v <= maxX), ticksY = [1, 10, 100, 1000, 2000];
    const diag = `M${sx(1)},${sy(1)} L${sx(Math.min(maxX, maxY))},${sy(Math.min(maxX, maxY))}`;
    return `<svg class="svgchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Our positions against the Top 2000 positions">
      ${ticksX.map((v) => `<line class="grid" x1="${sx(v)}" x2="${sx(v)}" y1="${T}" y2="${H - B}"/><text class="axis" x="${sx(v)}" y="${H - B + 16}" text-anchor="middle">${v}</text>`).join("")}
      ${ticksY.map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}"/><text class="axis" x="${L - 6}" y="${sy(v) + 4}" text-anchor="end">${v}</text>`).join("")}
      <path class="diag" d="${diag}" fill="none"/>
      <text class="axis" x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle">Our position →</text>
      <text class="axis" x="12" y="${(T + H - B) / 2}" text-anchor="middle" transform="rotate(-90 12 ${(T + H - B) / 2})">Top 2000 ${E} position →</text>
      ${both.map((x) => `<circle cx="${sx(x.r.pos).toFixed(1)}" cy="${sy(x.s.pos).toFixed(1)}" r="5" fill="var(--ours)" data-focus="${x.r.i}" style="cursor:pointer"><title>${esc(x.r.s.t)} · ${esc(x.r.s.a)}: ours #${x.r.pos}, Top 2000 #${x.s.pos}</title></circle>`).join("")}
    </svg>`;
  }

  // ---------------------------------------------------------------- taps
  document.querySelector(".tabs").addEventListener("click", (e) => { const b = e.target.closest(".tab"); if (b) { setView(b.dataset.view); scrollTo({ top: 0 }); } });
  $("#app").addEventListener("click", (e) => {
    const t = e.target;
    const pk = t.closest("[data-pick]");
    if (pk) { S.pick = pk.dataset.pick || null; drawStemmers(); return; }
    const tr = t.closest("[data-trend]");
    if (tr) return setFilter(FILTERS.trend(tr.dataset.who, tr.dataset.trend));
    const pr = t.closest("[data-pair]");
    if (pr) { const [a, b] = pr.dataset.pair.split("|"); return setFilter(FILTERS.pair(a, b)); }
    const p = t.closest("[data-person]");
    if (p) return setFilter(FILTERS.person(p.dataset.person));
    const tw = t.closest(".twin");
    if (tw) return setFilter(FILTERS.pair(tw.dataset.a, tw.dataset.b));
    const dec = t.closest("[data-decade]");
    if (dec) return setFilter(FILTERS.decade(Number(dec.dataset.decade)));
    const ar = t.closest("[data-artist]");
    if (ar) return setFilter(FILTERS.artist(ar.dataset.artist));
    const fo = t.closest("[data-focus]");
    if (fo) return focusSong(Number(fo.dataset.focus));
    const fi = t.closest("[data-filter]");
    if (fi) return setFilter(FILTERS[fi.dataset.filter]());
    if (t.closest("[data-clear]")) return setFilter(null);
    const yb = t.closest("#years button");
    if (yb) {
      if (yb.dataset.years === "all") S.years = null;
      else {
        const y = Number(yb.dataset.year), cur = new Set(S.years || []);
        if (cur.has(y)) cur.delete(y); else cur.add(y);
        S.years = cur.size && cur.size < S.snap.years.length ? [...cur].sort((a, b) => a - b) : null;
      }
      redraw();
    }
  });
  $("#search").addEventListener("input", (e) => { S.q = e.target.value; drawList(); $("#listWindow").scrollTop = 0; });
})();
