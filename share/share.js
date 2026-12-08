// Friends2000 share page: a Top 2000 made from friends' votes, made in Scrobble Studio (Friends2000 → Share with
// friends) and published here as share/<id>.json, encrypted (AES-256-GCM).
// The password picks the list: one slow PBKDF2-SHA256 step turns it into 64 bytes; a hash of the first half is the
// file name, the second half is the key. So every password opens its own list and the file names give nothing
// away. KEEP IN STEP with shareKey() in js/engine-friends.js.
// "Remember on this device" keeps the derived key (not the password) in localStorage; "Lock" forgets it.
// The list is ranked here from who voted in which year, the same way as in the app: most votes first, equal votes
// in the order of the latest Top 2000, then its best position ever, then the title. So the year chips work here too.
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
      start(snap);
    } catch (err) { msg.textContent = err.message; }
    btn.disabled = false; btn.textContent = "Open";
  });
  $("#lockBtn").addEventListener("click", () => {
    store.clear();
    S.snap = null;
    $("#app").hidden = true; $("#lock").hidden = false;
    document.title = "Friends2000";
    $("#pw").focus();
  });
  (async () => {                                             // remembered on this device: open straight away
    const saved = store.get();
    if (!saved?.id || !saved?.key) return;
    try { start(await open(saved.id, bytes(saved.key))); }
    catch (err) { if (err instanceof Nope) store.clear(); else $("#lockMsg").textContent = err.message; }
  })();

  // ---------------------------------------------------------------- state and ranking
  const S = { snap: null, years: null, filter: null, q: "", showAll: false, d: null };   // years: null = all
  const SHOW = 200;
  const TREND = {
    rising: ["#1a9e48", "Rising", "Climbed 25+ places in the Top 2000 just before the vote"],
    steady: ["#9a9aa2", "Steady", "In the Top 2000, within 25 places of the edition before"],
    dipping: ["#d51007", "Dipping", "Dropped 25+ places in the Top 2000 just before the vote"],
    fresh: ["#2f6fdf", "Fresh", "Just entered (or returned to) the Top 2000"],
    dropped: ["#e8a317", "Dropped out", "Was in the Top 2000 before, not in the latest edition before the vote"],
    outside: ["#8e44ad", "Never in it", "Not in any Top 2000 before the vote"],
  };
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
  function dot(name, { n = 0, free = false, tip = "" } = {}) {
    const p = person(name), me = S.filter?.people?.includes(name) ? " me" : "";
    return `<span class="dot${free ? " free" : ""}${me}" style="--c:${esc(p.color)}" data-person="${esc(name)}" title="${esc(tip || name)} · tap: their votes">${esc(p.initials)}${n > 1 ? `<sup>${n}</sup>` : ""}</span>`;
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
    new: () => ({ key: "new", label: `new thanks to ${S.d.single ? S.d.latest : `the ${S.d.latest} votes`}`, test: (r) => r.move?.type === "new" }),
    shared: () => ({ key: "shared", label: "picked by 2 or more people", test: (r) => r.voters.length > 1 }),
    t2k: () => ({ key: "t2k", label: `in the Top 2000 ${S.snap.t2kYear || ""}`, test: (r) => r.s.c?.l }),
    never: () => ({ key: "never", label: "never in the Top 2000", test: (r) => !r.s.c }),
  };
  function setFilter(f) {
    S.filter = f && S.filter?.key === f.key ? null : f;
    S.showAll = false;
    drawList(); drawPeople(); drawDecades(); drawVoters();
    $("#list").closest(".card").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function focusSong(i) {
    const k = S.d.rows.findIndex((r) => r.i === i);
    if (k < 0) return;
    if (S.filter && !S.filter.test(S.d.rows[k])) S.filter = null;
    if (S.q) { S.q = ""; $("#search").value = ""; }
    if (k >= SHOW) S.showAll = true;
    drawList();
    const li = document.querySelector(`#list li[data-i="${i}"]`);
    if (!li) return;
    li.scrollIntoView({ behavior: "smooth", block: "center" });
    li.classList.remove("flash"); void li.offsetWidth; li.classList.add("flash");
  }

  // ---------------------------------------------------------------- drawing
  function start(snap) {
    S.snap = snap; S.years = null; S.filter = null; S.q = ""; S.showAll = false;
    $("#search").value = "";
    $("#lock").hidden = true; $("#app").hidden = false;
    document.title = `${snap.title} · Friends2000`;
    $("#title").textContent = snap.title;
    $("#made").textContent = `updated ${new Date(snap.made).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}`;
    const sp = $("#spotify");
    sp.hidden = !snap.playlist;
    if (snap.playlist) sp.href = snap.playlist;
    redraw();
  }
  function redraw() {
    S.d = compute();
    if (S.filter?.people?.some((n) => !S.d.voters.includes(n))) S.filter = null;
    const d = S.d;
    $("#sub").textContent = `${d.voters.length} friends · ${fmt(d.rows.reduce((n, r) => n + r.votes, 0))} votes · ${d.all ? yearsText(S.snap.years) : yearsText(d.years)}`;
    $("#years").innerHTML = (S.snap.years.length > 1 ? `<button type="button" class="chip${d.all ? " active" : ""}" data-years="all">All years</button>`
      + S.snap.years.map((y) => `<button type="button" class="chip${!d.all && d.years.includes(y) ? " active" : ""}" data-year="${y}">${y}</button>`).join("") : "");
    const cmp = !d.prev.length ? "" : d.single ? ` Colours and arrows: compared with ${d.prev[0]}.`
      : ` Colours and arrows: what ${d.latest} changed.`;
    $("#info").innerHTML = `Most votes first (one per person per year); equal votes in the order of the Top 2000 ${esc(S.snap.t2kYear || "")}.${cmp} Tap a circle for someone's votes.`;
    $("#dropped").innerHTML = d.dropped.length ? `<details class="dropped"><summary>Out since ${d.single ? d.prev[0] : `the ${d.latest} votes`}: ${d.dropped.length} song${d.dropped.length === 1 ? "" : "s"}</summary>
      <ol class="list">${d.dropped.slice(0, 50).map((r) => `<li class="row chg-out"><span class="pos" title="Was #${r.was}">${r.was}</span>
        <span><div class="t">${esc(r.s.t)}${chip(r.s.c)}</div><div class="a">${esc(r.s.a)}</div><div class="dots">${voterDots(r.voters)}</div></span>
        <span class="side"><span class="votes">${r.votes}</span><span class="mv out">out</span></span></li>`).join("")}</ol></details>` : "";
    drawVoters(); drawCards(); drawList(); drawPeople(); drawTwins(); drawDecades();
  }
  function drawVoters() {
    $("#voters").innerHTML = S.d.voters.map((n) => `<span class="voter${S.filter?.people?.includes(n) ? " on" : ""}" data-person="${esc(n)}" title="Tap: ${esc(n)}'s votes">${dot(n)}${esc(n)}</span>`).join("");
  }
  function drawCards() {
    const d = S.d, rows = d.rows;
    if (!rows.length) { $("#cards").innerHTML = ""; return; }
    const song = (r) => `${esc(r.s.t)} <span>· ${esc(r.s.a)}</span>`;
    const card = (v, l, attr) => `<div class="stat" ${attr}><div class="v">${v}</div><div class="l">${l}</div></div>`;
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
      card("#1", `${song(rows[0])} · <b>${rows[0].votes} votes</b> from ${rows[0].voters.length}`, focus(rows[0])),
      card(fmt(rows.length), `songs, <b>${fmt(shared)}</b> picked by 2+ people`, filt("shared")),
      d.prev.length ? card(`✨ ${fresh}`, `new songs thanks to ${by}${d.dropped.length ? ` · ${d.dropped.length} out` : ""}`, filt("new")) : "",
      climber ? card(`<span class="mv up">▲${climber.move.n}</span>`, `biggest climber with ${by}: ${song(climber)}`, focus(climber)) : "",
      card(`${Math.round((100 * inT2k) / rows.length)}%`, `in the Top 2000 ${esc(S.snap.t2kYear || "")} (${fmt(inT2k)} songs)`, filt("t2k")),
      gem ? card("💎", `hidden gem: ${song(gem)} · ${gem.votes} votes, never in the Top 2000`, focus(gem)) : "",
      oldest ? card(oldest.s.y, `oldest: ${song(oldest)}`, focus(oldest)) : "",
      newest ? card(newest.s.y, `newest: ${song(newest)}`, focus(newest)) : "",
      loyal && loyal.times > 1 ? card(`${loyal.times}×`, `most loyal: ${esc(loyal.name)} voted ${song(loyal.r)}`, focus(loyal.r)) : "",
    ].join("");
  }
  function drawList() {
    const d = S.d, f = S.filter, q = S.q.trim().toLowerCase();
    let rows = f ? d.rows.filter(f.test) : d.rows;
    if (q) rows = rows.filter((r) => (r.s.t + " " + r.s.a).toLowerCase().includes(q));
    $("#filter").innerHTML = f ? `<span class="filterchip">Showing: <b>${esc(f.label)}</b> · ${fmt(rows.length)} song${rows.length === 1 ? "" : "s"}
      <button type="button" data-clear="1">× show all</button></span>` : "";
    const shown = S.showAll || q ? rows : rows.slice(0, SHOW);
    $("#list").innerHTML = (shown.map((r) => `<li class="row${r.move ? ` chg-${r.move.type}` : ""}" data-i="${r.i}">
        <span class="pos">${r.pos}</span>
        <span><div class="t">${esc(r.s.t)}${chip(r.s.c)}</div><div class="a">${esc(r.s.a)}${r.s.y ? ` · ${r.s.y}` : ""}</div><div class="dots">${voterDots(r.voters)}</div></span>
        <span class="side"><span class="votes" title="${r.votes} vote${r.votes === 1 ? "" : "s"} from ${r.voters.length} ${r.voters.length === 1 ? "person" : "people"}">${r.votes}</span>${moveTag(r.move, d)}</span></li>`).join("")
      || `<li class="none">${q ? "No song matches your search." : "No songs."}</li>`)
      + (shown.length < rows.length ? `<li class="none"><button type="button" class="btn more" data-more="1">Show all ${fmt(rows.length)} songs</button></li>` : "");
  }
  function drawPeople() {
    const ps = S.snap.people.filter((p) => S.d.voters.includes(p.name));
    const lean = (tr, n) => { const top = Object.keys(TREND).sort((a, b) => tr[b] - tr[a])[0]; return tr[top] / n >= 0.4 ? TREND[top][1].toLowerCase() : "mixed"; };
    const bar = (p) => `<span class="profile">${Object.keys(TREND).filter((k) => p.trends[k]).map((k) =>
      `<span data-trend="${k}" style="flex:${p.trends[k]};background:${TREND[k][0]}" title="${TREND[k][1]}: ${p.trends[k]} of ${p.votes} votes (${Math.round((100 * p.trends[k]) / p.votes)}%) · tap: these songs"></span>`).join("")}</span>`;
    $("#people").innerHTML = `<div class="tablewrap"><table>
      <thead><tr><th>Voter</th><th title="Years with a vote list">Years</th><th title="Votes (and different songs)">Votes</th>
        <th title="Average age of the songs when voted">Avg age</th><th>Voting profile</th>
        <th title="Songs only this person voted for">Own picks</th><th title="Songs voted for in 2 or more years">Repeats</th></tr></thead>
      <tbody>${ps.map((p) => `<tr data-person="${esc(p.name)}" class="${S.filter?.people?.includes(p.name) ? "on" : ""}" title="Tap: ${esc(p.name)}'s votes">
        <td>${dot(p.name)}${esc(p.name)}</td><td title="${p.rounds.join(", ")}">${p.rounds.length}</td>
        <td>${p.votes} <small class="muted">(${p.songs} songs)</small></td><td>${p.age === null ? "–" : `${p.age} yr`}</td>
        <td>${bar(p)} <small class="muted">${lean(p.trends, p.votes)}</small></td><td>${p.unique}</td><td>${p.repeat}</td></tr>`).join("")}</tbody></table></div>
      <div class="legend muted">${Object.values(TREND).map(([c, n, t]) => `<span title="${esc(t)}"><i style="background:${c}"></i>${n}</span>`).join("")}</div>
      ${S.snap.years.length > 1 && !S.d.all ? `<p class="muted small">These numbers are over all years of this list (${yearsText(S.snap.years)}).</p>` : ""}`;
  }
  function drawTwins() {
    const tw = (S.snap.twins || []).filter((t) => S.d.voters.includes(t.a) && S.d.voters.includes(t.b));
    $("#twins").innerHTML = tw.length ? tw.map((t) => `<div class="twin" data-a="${esc(t.a)}" data-b="${esc(t.b)}" title="Tap: songs both picked">${dot(t.a)}${dot(t.b)}
      <span>${esc(t.a)} &amp; ${esc(t.b)}</span><b>${t.common} in common</b><span class="muted">${t.pct}%</span></div>`).join("") : `<p class="muted">No songs in common.</p>`;
  }
  function drawDecades() {
    const dec = {};
    for (const r of S.d.rows) if (r.s.y) { const k = Math.floor(r.s.y / 10) * 10; dec[k] = (dec[k] || 0) + r.votes; }
    const ks = Object.keys(dec).map(Number).sort((a, b) => a - b), max = Math.max(1, ...Object.values(dec));
    $("#decades").innerHTML = `<div class="bars">${ks.map((k) => `<div class="bar${S.filter?.decade === k ? " on" : ""}" data-decade="${k}" title="Tap: songs from the ${k}s">
      <span>${String(k).slice(2)}s</span><i style="width:${(100 * dec[k]) / max}%"></i><span>${dec[k]}</span></div>`).join("")}</div>`;
  }

  // ---------------------------------------------------------------- taps
  $("#app").addEventListener("click", (e) => {
    const t = e.target;
    const seg = t.closest("[data-trend]"), tr = t.closest("tr[data-person]");
    if (seg && tr) return setFilter(FILTERS.trend(tr.dataset.person, seg.dataset.trend));
    const p = t.closest("[data-person]");
    if (p) return setFilter(FILTERS.person(p.dataset.person));
    const tw = t.closest(".twin");
    if (tw) return setFilter(FILTERS.pair(tw.dataset.a, tw.dataset.b));
    const bar = t.closest("[data-decade]");
    if (bar) return setFilter(FILTERS.decade(Number(bar.dataset.decade)));
    const c = t.closest(".stat");
    if (c?.dataset.focus) return focusSong(Number(c.dataset.focus));
    if (c?.dataset.filter) return setFilter(FILTERS[c.dataset.filter]());
    if (t.closest("[data-clear]")) return setFilter(null);
    if (t.closest("[data-more]")) { S.showAll = true; drawList(); return; }
    const yb = t.closest("#years button");
    if (yb) {
      if (yb.dataset.years === "all") S.years = null;
      else {
        const y = Number(yb.dataset.year), cur = new Set(S.years || []);
        if (cur.has(y)) cur.delete(y); else cur.add(y);
        S.years = cur.size && cur.size < S.snap.years.length ? [...cur].sort((a, b) => a - b) : null;
      }
      S.showAll = false;
      redraw();
    }
  });
  $("#search").addEventListener("input", (e) => { S.q = e.target.value; drawList(); });
})();
