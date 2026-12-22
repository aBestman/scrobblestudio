// Friends2000 share page: a Top2000 made from friends' votes, made in Scrobble Studio (Friends2000 → Share with
// friends) and published here as share/<id>.json, encrypted (AES-256-GCM).
// The password picks the list: one slow PBKDF2-SHA256 step turns it into 64 bytes; a hash of the first half is the
// file name, the second half is the key. So every password opens its own list and the file names give nothing
// away. KEEP IN STEP with shareKey() in js/engine-friends.js.
// "Remember on this device" keeps the derived key (not the password) in localStorage; "Lock" forgets it.
// The list is ranked here from who voted in which year, the same way as in the app: most votes first, equal votes
// in the order of the latest Top2000, then its best position ever, then the title. So the year chips work here too.
// Three views (#lijst, #stemmers, #stats; tab bar on phones, rail on bigger screens). The year chips at the top count
// for all three. Stats compares with the real Top2000 from ../data/top2000.json (public; loaded when opened).
// Two languages: Dutch (default) and English, picked with the flags (remembered in localStorage). Every text is
// written as L(english, dutch); static text in index.html carries data-nl/data-en. Switching redraws everything.
(() => {
  const SHARE = { salt: "scrobblestudio-share-v1", iterations: 600000 };
  const STORE = "friends2000-share", LANG_STORE = "friends2000-lang";
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
  const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  // Remembered lists: { cur, lists: [{ id, key, title }] } — the derived keys, never the passwords. One device can
  // keep several lists (one per password) and switch between them in the settings (gear). The demo/theme test page
  // (?demo, demo.js) never reads or writes this.
  const QS = new URLSearchParams(location.search);
  const VER = (document.currentScript?.src.match(/[?&]v=(\d+)/) || [])[1] || "";   // this file's ?v=, for the files it loads itself
  const DEMO = QS.has("demo");
  const addScript = (src) => new Promise((ok, no) => { const el = document.createElement("script"); el.src = src; el.onload = ok; el.onerror = no; document.head.append(el); });
  // Colour-scheme test (?theme=name, see themes.css): only for this visit, nothing is remembered. With ?demo a small
  // bar at the bottom switches between the schemes and shows their colours.
  const THEMES = [["", "Origineel"], ["mono", "Mono"], ["neutraal", "Neutraal"], ["messing", "Messing"], ["staal", "Staal"], ["inkt", "Inkt"]];
  function setTheme(name) {
    if (name && !document.querySelector("link[data-themes]")) {
      const l = document.createElement("link"); l.rel = "stylesheet"; l.href = `themes.css?v=${VER}`; l.dataset.themes = ""; document.head.append(l);
    }
    if (name) document.documentElement.dataset.theme = name; else delete document.documentElement.dataset.theme;
    const u = new URL(location.href); name ? u.searchParams.set("theme", name) : u.searchParams.delete("theme");
    history.replaceState(history.state, "", u);
    document.querySelectorAll(".themebar [data-th]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.th === name)));
  }
  if (QS.get("theme")) setTheme(QS.get("theme"));
  if (DEMO) {
    const bar = document.createElement("div");
    bar.className = "themebar";
    const sw = ["bg", "card", "card2", "line", "text", "muted", "accent", "accent2", "gold", "up", "ours", "theirs", "group", "hit",
      "tr-rising", "tr-steady", "tr-dipping", "tr-fresh", "tr-dropped", "tr-outside"];
    bar.innerHTML = `<b>Kleurenproef</b>${THEMES.map(([k, n]) => `<button type="button" data-th="${k}" aria-pressed="${(QS.get("theme") || "") === k}">${n}</button>`).join("")}
      <span class="sw">${sw.map((v) => `<i style="background:var(--${v})" title="--${v}"></i>`).join("")}</span>`;
    bar.addEventListener("click", (e) => { const b = e.target.closest("[data-th]"); if (b) setTheme(b.dataset.th); });
    document.body.append(bar);
    document.body.classList.add("demo");
    new ResizeObserver(() => document.body.style.setProperty("--tb", bar.offsetHeight + "px")).observe(bar);
  }
  const store = {
    all() {
      let v = null;
      if (!DEMO) try { v = JSON.parse(localStorage.getItem(STORE)); } catch {}
      if (v?.id && v?.key) v = { cur: v.id, lists: [{ id: v.id, key: v.key, title: "" }] };   // older format: one list
      return v && Array.isArray(v.lists) ? v : { cur: null, lists: [] };
    },
    save(v) { if (DEMO) return; try { v.lists.length ? localStorage.setItem(STORE, JSON.stringify(v)) : localStorage.removeItem(STORE); } catch {} },
    get() { const v = this.all(); return v.lists.find((x) => x.id === v.cur) || null; },
    add(id, key, title) { const v = this.all(); v.lists = v.lists.filter((x) => x.id !== id); v.lists.push({ id, key, title }); v.cur = id; this.save(v); },
    title(id, title) { const v = this.all(), x = v.lists.find((x) => x.id === id); if (x && x.title !== title) { x.title = title; this.save(v); } },
    setCur(id) { const v = this.all(); v.cur = id; this.save(v); },
    drop(id) { const v = this.all(); v.lists = v.lists.filter((x) => x.id !== id); if (v.cur === id) v.cur = null; this.save(v); },
    clear() { if (DEMO) return; try { localStorage.removeItem(STORE); } catch {} },
  };

  // The new look (../top2000.html) or this one: a switch in the settings of both, remembered on this device. The new one reads
  // the same remembered lists, so it only takes over when there is one.
  const LOOK = "friends2000-look";
  const newLook = () => { try { return localStorage.getItem(LOOK) === "new"; } catch { return false; } };
  if (!DEMO && !QS.size && newLook() && store.get()) return void location.replace("../top2000.html");

  // ---------------------------------------------------------------- language
  let LANG = (() => { try { return localStorage.getItem(LANG_STORE); } catch { return null; } })() === "en" ? "en" : "nl";
  const L = (en, nl) => (LANG === "nl" ? nl : en);
  const locale = () => (LANG === "nl" ? "nl-NL" : "en-GB");
  const fmt = (n) => Number(n).toLocaleString(locale());
  const pl = (n, one, many) => (n === 1 ? one : many);
  // Decades: "1970s" / "jaren 70" (2000 and later: "jaren 2000"); short for chart labels: "70s" / "'70".
  const decName = (k) => L(`${k}s`, `jaren ${k < 2000 ? String(k).slice(2) : k}`);
  const decShort = (k) => L(`${String(k).slice(2)}s`, `'${String(k).slice(2)}`);
  const FLAGS = {
    nl: `<svg viewBox="0 0 9 6" aria-hidden="true"><rect width="9" height="6" fill="#21468b"/><rect width="9" height="4" fill="#fff"/><rect width="9" height="2" fill="#ae1c28"/></svg>`,
    en: `<svg viewBox="0 0 60 30" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="60" height="30" fill="#012169"/>
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" stroke-width="6"/>
      <path d="M0,0 L30,15 M60,30 L30,15 M60,0 L30,15 M0,30 L30,15" stroke="#c8102e" stroke-width="2"/>
      <path d="M30,0 v30 M0,15 h60" stroke="#fff" stroke-width="10"/><path d="M30,0 v30 M0,15 h60" stroke="#c8102e" stroke-width="6"/></svg>`,
  };
  function applyLang() {
    document.documentElement.lang = LANG;
    document.querySelectorAll("[data-en]").forEach((el) => { el.textContent = el.dataset[LANG]; });
    document.querySelectorAll("[data-ph-en]").forEach((el) => { el.placeholder = L(el.dataset.phEn, el.dataset.phNl); });
    document.querySelectorAll("[data-tip-en]").forEach((el) => { el.title = L(el.dataset.tipEn, el.dataset.tipNl); });
    document.querySelectorAll("[data-aria-en]").forEach((el) => el.setAttribute("aria-label", L(el.dataset.ariaEn, el.dataset.ariaNl)));
    document.querySelectorAll(".langbox").forEach((box) => {
      box.innerHTML = `<div class="lang" role="group" aria-label="${L("Language", "Taal")}">${[["nl", "Nederlands"], ["en", "English"]].map(([k, name]) =>
        `<button type="button" data-lang="${k}" aria-pressed="${k === LANG}" title="${name}" aria-label="${name}">${FLAGS[k]}</button>`).join("")}</div>`;
    });
  }
  function setLang(l) {
    if (l === LANG) return;
    LANG = l;
    try { localStorage.setItem(LANG_STORE, l); } catch {}
    applyLang();
    $("#lockMsg").textContent = "";
    if (S.snap) redraw();
  }
  document.addEventListener("click", (e) => { const b = e.target.closest(".lang [data-lang]"); if (b) setLang(b.dataset.lang); });
  applyLang();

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
    if (!/^[0-9a-f]{32}$/.test(id)) throw new Nope(L("No list for this password.", "Geen lijst bij dit wachtwoord."));
    let res;
    try { res = await fetch(`${id}.json`, { cache: "no-cache" }); } catch { throw new Error(L("Can't reach the website. Are you online?", "Kan de website niet bereiken. Ben je online?")); }
    if (res.status === 404) throw new Nope(L("No list for this password. Check it (capitals count) or ask who sent it.",
      "Geen lijst bij dit wachtwoord. Kijk het na (hoofdletters tellen mee) of vraag het aan wie het stuurde."));
    if (!res.ok) throw new Error(L(`The website answered ${res.status}. Try again later.`, `De website antwoordde ${res.status}. Probeer het later nog eens.`));
    const f = await res.json();
    if (f.v !== 1 || f.cipher !== "AES-256-GCM") throw new Error(L("This list was made with a newer version. Reload the page.", "Deze lijst is gemaakt met een nieuwere versie. Herlaad de pagina."));
    const key = await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["decrypt"]);
    let plain;
    try { plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(f.iv) }, key, bytes(f.data)); }
    catch { throw new Nope(L("This list can't be opened with this password.", "Deze lijst gaat niet open met dit wachtwoord.")); }
    const snap = JSON.parse(new TextDecoder().decode(plain));
    if (snap.v !== 1 || !Array.isArray(snap.songs)) throw new Error(L("This list looks damaged.", "Deze lijst lijkt beschadigd."));
    return snap;
  }
  $("#lockForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pw = $("#pw").value, btn = $("#unlock"), msg = $("#lockMsg");
    if (!pw.trim()) return;
    btn.disabled = true; btn.textContent = L("Opening…", "Even geduld…"); msg.textContent = "";
    try {
      const { id, raw } = await shareKey(pw);
      const snap = await open(id, raw);
      const key = b64(raw);
      if ($("#remember").checked) store.add(id, key, TITLES[id] || snap.title); else store.setCur(null);
      $("#pw").value = "";
      start(snap, id, key);
    } catch (err) { msg.textContent = err.message; }
    btn.disabled = false; btn.textContent = L("Open", "Openen");
  });
  // The lock screen: to open the first list, or another one next to it (settings → "Open another list"). With a
  // list already open, "Back" returns to it; the remembered lists sit underneath as buttons.
  function showLock() {
    $("#app").hidden = true; $("#lock").hidden = false;
    document.body.classList.remove("unlocked");
    document.title = "Friends2000";
    $("#lockBack").hidden = !S.snap;
    const others = store.all().lists.filter((x) => x.id !== S.id);
    $("#lockSaved").innerHTML = others.length ? `<p class="small muted">${L("Remembered on this device", "Onthouden op dit apparaat")}</p>
      ${others.map((x) => `<button type="button" class="saved-pick" data-open="${x.id}">${esc(x.title || L("List", "Lijst"))}</button>`).join("")}` : "";
    $("#lockMsg").textContent = "";
    $("#pw").focus();
  }
  $("#lockBack").addEventListener("click", () => {
    $("#lock").hidden = true; $("#app").hidden = false; document.body.classList.add("unlocked");
    document.title = TITLES[S.id] || `${S.snap.title} · Friends2000`;
  });
  $("#lockBtn").addEventListener("click", () => {             // the red X: close, and remove everything stored here
    if (!DEMO) {
      store.clear();
      spForget();
      try { localStorage.removeItem(LANG_STORE); } catch {}     // (the language stays for this visit)
    }
    S.snap = null; S.id = null; S.key = null;
    showLock();
  });
  // Open a remembered list (from the settings or the lock screen).
  async function switchTo(id, msgEl) {
    const x = store.all().lists.find((x) => x.id === id);
    if (!x) return;
    msgEl.textContent = L("Opening…", "Even geduld…");
    try {
      const snap = await open(x.id, bytes(x.key));
      store.setCur(id);
      msgEl.textContent = "";
      $("#spDlg").close();
      start(snap, id, x.key);
    } catch (err) {
      if (err instanceof Nope) { store.drop(id); msgEl.textContent = L("That list is gone (or got a new password); forgotten here.", "Die lijst bestaat niet meer (of heeft een nieuw wachtwoord); hier vergeten."); }
      else msgEl.textContent = err.message;
      if ($("#spDlg").open) spOpen();
    }
  }
  $("#lockSaved").addEventListener("click", (e) => { const b = e.target.closest("[data-open]"); if (b) switchTo(b.dataset.open, $("#lockMsg")); });
  (async () => {                                             // remembered on this device: open straight away
    if (DEMO) { await addScript(`demo.js?v=${VER}`); start(await window.F2K_DEMO, "demo", null); return; }
    const saved = store.get();
    if (!saved?.id || !saved?.key) return;
    try { start(await open(saved.id, bytes(saved.key)), saved.id, saved.key); }
    catch (err) { if (err instanceof Nope) store.drop(saved.id); else $("#lockMsg").textContent = err.message; }
  })();

  // ---------------------------------------------------------------- state and ranking
  // years: null = all; view: lijst | stemmers | stats; picks: the voters shown in Stemmers ([] = everyone, 1 = that voter, 2 = side by side)
  const S = { snap: null, years: null, filter: null, q: "", d: null, view: "lijst", picks: [] };
  // Kinds of song, by where it stood in the Top2000 just before the vote: [colour, name, explanation].
  // A vote counts against the Top2000 of its own year (votes in 2025 → the 2025 list); while that one isn't out
  // yet, against the latest edition. See edIdx below.
  const TRENDS = {
    rising: ["var(--tr-rising, #1a9e48)", ["Rising", "Climbed 25+ places in the Top2000 of the vote's year"], ["Stijgend", "25+ plekken gestegen in de Top2000 van het stemjaar"]],
    steady: ["var(--tr-steady, #9a9aa2)", ["Steady", "In the Top2000 of the vote's year, within 25 places of the edition before"], ["Stabiel", "In de Top2000 van het stemjaar, binnen 25 plekken van de editie ervoor"]],
    dipping: ["var(--tr-dipping, #d51007)", ["Dipping", "Dropped 25+ places in the Top2000 of the vote's year"], ["Dalend", "25+ plekken gezakt in de Top2000 van het stemjaar"]],
    fresh: ["var(--tr-fresh, #2f6fdf)", ["Fresh", "Entered (or returned to) the Top2000 in the vote's year"], ["Nieuw", "(Weer) binnengekomen in de Top2000 van het stemjaar"]],
    dropped: ["var(--tr-dropped, #e8a317)", ["Dropped out", "Was in the Top2000 before, not in the one of the vote's year"], ["Eruit", "Stond eerder in de Top2000, niet in die van het stemjaar"]],
    outside: ["var(--tr-outside, #8e44ad)", ["Never in it", "Not in any Top2000 up to the vote's year"], ["Nooit erin", "In geen enkele Top2000 tot en met het stemjaar"]],
  };
  const TREND = new Proxy(TRENDS, { get: (o, k) => (o[k] ? [o[k][0], ...o[k][LANG === "nl" ? 2 : 1]] : undefined) });
  // ---- the Top2000 per vote year (../data/top2000.json, loaded as soon as a list opens; S.t2k once it's there)
  // The edition that goes with votes in `year`: that year's own, or the latest before it while it isn't out yet.
  // KEEP IN STEP with edIndex() in js/engine-friends.js.
  const edIdx = (t, year) => { let i = -1; t.years.forEach((y, k) => { if (y <= year) i = k; }); return i; };
  const edYear = (year) => (S.t2k ? S.t2k.years[edIdx(S.t2k, year)] ?? null : Number(S.snap.t2kYear) || null);
  // Our song i in the Top2000 of vote year `year`: { pos (0 = not in it), ey (that edition), before (in an earlier one) }.
  // Until the Top2000 has loaded: the facts stored in the list (its latest edition).
  function t2kAt(i, year) {
    const c = S.snap.songs[i].c, t = S.t2k;
    if (!t) return { pos: c?.l || 0, ey: c?.ly || Number(S.snap.t2kYear) || null, before: !!c };
    const k = edIdx(t, year), ey = t.years[k] ?? null, id = S.tid[i];
    if (id === null || k < 0) return { pos: 0, ey, before: !!c && c.by <= ey };
    const p = t.songs[id][3];
    return { pos: p[k] || 0, ey, before: p.slice(0, k).some(Boolean) };
  }
  // A song of ours in top2000.json, matched exactly by where it stood: latest position (c.l in c.ly) or best (c.b in c.by).
  const tidOf = (t, c) => (!c ? null : c.l ? t.at.get(`${c.ly}:${c.l}`) ?? null : t.at.get(`${c.by}:${c.b}`) ?? null);
  // A song that wasn't in any Top2000 yet when the list was made has no c. If it has come in since (a newer edition
  // than t2kYear), find it by title + artist, only among songs that weren't in any edition up to t2kYear.
  const plainT = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/['’`]/g, "")
    .replace(/\s*\((?:albumversie|live|single version)\)\s*$/, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
  const artistBits = (x) => new Set(plainT(x).split(/\s+(?:and|feat|ft|featuring|with|x|en|vs)\s+/).map((b) => b.replace(/^the /, "")).filter(Boolean));
  function newByName(t, s, madeYear) {
    const k0 = edIdx(t, Number(madeYear) || 0), title = plainT(s.t), mine = artistBits(s.a);
    for (let id = 0; id < t.songs.length; id++) {
      const [a, ti, , p] = t.songs[id];
      if (plainT(ti) !== title || p.slice(0, k0 + 1).some(Boolean)) continue;
      if ([...artistBits(a)].some((b) => mine.has(b))) return id;
    }
    return null;
  }
  // The voting profile again, now per vote year (the list may hold an older way of counting): all years of the list.
  function retrend() {
    const t = S.t2k;
    const kind = (i, y) => {
      const id = S.tid[i], k = edIdx(t, y);
      if (id === null || k < 0) return "outside";
      const p = t.songs[id][3], now = p[k], before = k > 0 ? p[k - 1] : 0;
      if (!now) return before || p.slice(0, k).some(Boolean) ? "dropped" : "outside";
      if (!before) return "fresh";
      return before - now >= 25 ? "rising" : now - before >= 25 ? "dipping" : "steady";
    };
    for (const p of S.snap.people) {
      p.trends = Object.fromEntries(Object.keys(TRENDS).map((k) => [k, 0]));
      p.trendSongs = Object.fromEntries(Object.keys(TRENDS).map((k) => [k, []]));
    }
    S.snap.songs.forEach((s, i) => s.v.forEach(([name, ys]) => {
      const p = S.snap.people.find((x) => x.name === name);
      if (p) for (const y of ys) { const k = kind(i, y); p.trends[k]++; if (!p.trendSongs[k].includes(i)) p.trendSongs[k].push(i); }
    }));
  }

  // A page title per list (by its file name), instead of the title stored in the list. Lists not in here show their
  // own title (set under Friends2000 → Share with friends in the app).
  const TITLES = { a5f07bd00d087241c2406055063e863f: "TopWerchter 2026" };
  // Years short: '25, '26 ('19–'22 when there are no gaps).
  const shortYears = (ys) => (ys.length > 2 && ys[ys.length - 1] - ys[0] === ys.length - 1 ? `'${String(ys[0]).slice(2)}–'${String(ys[ys.length - 1]).slice(2)}`
    : ys.map((y) => `'${String(y).slice(2)}`).join(", "));
  // 2019–2022 when there are no gaps; with gaps and more than 3: "2018–2026 (8 years)"; else listed.
  const yearsText = (ys) => (ys.length > 2 && ys[ys.length - 1] - ys[0] === ys.length - 1 ? `${ys[0]}–${ys[ys.length - 1]}`
    : ys.length > 3 ? `${ys[0]}–${ys[ys.length - 1]} (${ys.length} ${L("years", "jaar")})` : ys.join(", "));

  // The list for some years: one vote per person per year they picked the song.
  function ballot(years) {
    const set = new Set(years), out = [];
    S.snap.songs.forEach((s, i) => {
      const voters = s.v.map(([name, ys]) => ({ name, years: ys.filter((y) => set.has(y)), free: s.f.includes(name) })).filter((x) => x.years.length);
      const votes = voters.reduce((n, x) => n + x.years.length, 0);
      if (votes) out.push({ i, s, votes, voters });
    });
    const last = Math.max(...years);                            // equal votes: in the order of that year's Top2000
    const real = (e) => (!e.s.c ? 1e6 : (S.t2k ? t2kAt(e.i, last).pos : e.s.r) || 1e5), best = (e) => (e.s.c ? e.s.c.b || 1e5 : 1e6);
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
  // What the latest year did: "2026" with one year picked, else "the 2026 votes".
  const byLatest = (d) => (d.single ? d.latest : L(`the ${d.latest} votes`, `de stemmen van ${d.latest}`));


  // ---------------------------------------------------------------- pieces
  const person = (n) => S.snap.people.find((p) => p.name === n) || { name: n, initials: n.slice(0, 2), color: "#888" };
  const FIND = () => L("Tap: find it in the list", "Tik: zoek hem op in de lijst");
  function dot(name, { n = 0, free = false, tip = "", cls = "" } = {}) {
    const p = person(name), me = S.filter?.people?.includes(name) ? " me" : "";
    return `<span class="dot${free ? " free" : ""}${me}${cls ? " " + cls : ""}" style="--c:${esc(p.color)}" data-person="${esc(name)}" title="${esc(tip || name)} · ${L("tap: their votes", "tik: de stemmen")}">${esc(p.initials)}${n > 1 ? `<sup>${n}</sup>` : ""}</span>`;
  }
  const voterDots = (vs) => vs.map((x) => dot(x.name, { n: x.years.length, free: x.free, tip: `${x.name}: ${x.years.join(", ")}${x.free ? L(" (free choice)", " (vrije keuze)") : ""}` })).join("");
  // Where song r stood in the Top2000 of vote year `year` (see t2kAt): its tier class, and a tooltip.
  const tierOf = (pos, before) => (!pos ? (before ? "tk-out" : "tk-never") : pos <= 100 ? "tk-100" : pos <= 500 ? "tk-500" : "tk-2000");
  function t2kTip(r, a) {
    let c = r.s.c;
    if (!c) return L("Never in the Top2000", "Nooit in de Top2000");
    const id = S.tid?.[r.i];
    if (S.t2k && id != null) {                                // best and editions from the Top2000 as it is now
      const p = S.t2k.songs[id][3], ks = p.map((x, k) => (x ? k : -1)).filter((k) => k >= 0);
      if (ks.length) { const kb = ks.reduce((a, k) => (p[k] < p[a] ? k : a), ks[0]); c = { b: p[kb], by: S.t2k.years[kb], e: ks.length }; }
    }
    return L(`Top2000 ${a.ey}: ${a.pos ? `#${a.pos}` : "not in it"} · best #${c.b} (${c.by}), in ${c.e} edition${c.e === 1 ? "" : "s"}`,
      `Top2000 ${a.ey}: ${a.pos ? `#${a.pos}` : "niet erin"} · hoogste #${c.b} (${c.by}), in ${c.e} ${pl(c.e, "editie", "edities")}`);
  }
  // The Top2000 column of a list row: a coloured block (as the Top2000 labels in Stemmers) with the position in the
  // Top2000 of the latest year shown; grey "uit" when it dropped out, grey "–" when it hasn't been in it.
  function t2kCell(r, year) {
    const a = t2kAt(r.i, year);
    return `<span class="t2kc ${a.pos ? tierOf(a.pos) : "tk-out"}" title="${esc(t2kTip(r, a))}"><b>${a.pos || (a.before ? L("out", "uit") : "–")}</b></span>`;
  }
  function moveTag(m, d) {
    if (!m) return "";
    const what = d.single ? `in ${d.prev[0]}` : L(`without ${d.latest}`, `zonder ${d.latest}`);
    if (m.type === "same") return `<span class="mv same" title="${L("Same place as", "Zelfde plek als")} ${what}">=</span>`;
    if (m.type === "up") return `<span class="mv up" title="${m.n} ${L("higher than", "hoger dan")} ${what} (#${m.was})">▲${m.n}</span>`;
    if (m.type === "down") return `<span class="mv down" title="${m.n} ${L("lower than", "lager dan")} ${what} (#${m.was})">▼${m.n}</span>`;
    return `<span class="mv new" title="${L("New thanks to", "Nieuw dankzij")} ${byLatest(d)}">✨</span>`;
  }
  const songTxt = (r) => `${esc(r.s.t)} <span>· ${esc(r.s.a)}</span>`;
  const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
  const sum = (xs) => xs.reduce((n, x) => n + x, 0);
  const median = (xs) => { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
  // Horizontal bars, one series (or two: ours + the real Top2000). items: [{ label (html), v, v2?, attr?, on? }]
  function hbars(items, { two = false, ab = false, fmtV = (x) => fmt(x), max } = {}) {   // ab: two voters (red, blue)
    const top = max ?? Math.max(1e-9, ...items.map((x) => Math.max(x.v, x.v2 ?? 0)));
    return `<div class="hbars">${items.map((x) => `<div class="hbar${x.attr ? " tap" : ""}${x.on ? " on" : ""}" ${x.attr || ""} title="${esc(x.tip || "")}">
      <span class="lab">${x.label}</span>
      <span class="track${two ? " pair" : ""}${ab ? " ab" : ""}"><i style="width:${(100 * x.v) / top}%"></i>${two ? `<i class="theirs" style="width:${(100 * (x.v2 || 0)) / top}%"></i>` : ""}</span>
      <span class="val">${fmtV(x.v)}${two ? `<br>${fmtV(x.v2 || 0)}` : ""}</span></div>`).join("")}</div>`;
  }
  const miniList = (rows, right, cls = () => "") => `<ol class="mini">${rows.map((r) => `<li class="${cls(r)}" data-focus="${r.i}" title="${FIND()}"><span class="n">${r.pos}</span><span class="s">${songTxt(r)}</span><span class="r">${right(r)}</span></li>`).join("")}</ol>`;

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
  // label is a function, so a filter that is on follows a language switch.
  const FILTERS = {
    person: (n) => ({ key: "p:" + n, label: () => L(`${n}'s votes`, `stemmen van ${n}`), people: [n], test: (r) => r.voters.some((x) => x.name === n) }),
    pair: (a, b) => ({ key: `2:${a}|${b}`, label: () => L(`picked by both ${a} and ${b}`, `gekozen door zowel ${a} als ${b}`), people: [a, b],
      test: (r) => r.voters.some((x) => x.name === a) && r.voters.some((x) => x.name === b) }),
    decade: (dec) => ({ key: "d:" + dec, label: () => L(`released in the ${decName(dec)}`, `uit de ${decName(dec)}`), decade: dec, test: (r) => r.s.y && Math.floor(r.s.y / 10) * 10 === dec }),
    trend: (n, k) => {
      const ids = new Set(person(n).trendSongs?.[k] || []);
      return { key: `t:${n}|${k}`, label: () => L(`${n}'s votes for ${TREND[k][1].toLowerCase()} songs`, `stemmen van ${n}: ${TREND[k][1].toLowerCase()}`), people: [n], test: (r) => ids.has(r.i) };
    },
    artist: (a) => ({ key: "a:" + a, label: () => L(`songs by ${a}`, `nummers van ${a}`), test: (r) => r.s.a === a }),
    new: () => ({ key: "new", label: () => L(`new thanks to ${byLatest(S.d)}`, `nieuw dankzij ${byLatest(S.d)}`), test: (r) => r.move?.type === "new" }),
    up: () => ({ key: "up", label: () => L(`climbed with ${byLatest(S.d)}`, `gestegen dankzij ${byLatest(S.d)}`), test: (r) => r.move?.type === "up" }),
    down: () => ({ key: "down", label: () => L(`fell with ${byLatest(S.d)}`, `gedaald door ${byLatest(S.d)}`), test: (r) => r.move?.type === "down" }),
    shared: () => ({ key: "shared", label: () => L("picked by 2 or more people", "gekozen door 2 of meer mensen"), test: (r) => r.voters.length > 1 }),
    t2k: () => ({ key: "t2k", label: () => L(`in the Top2000 ${edYear(S.d.latest) || ""}`, `in de Top2000 ${edYear(S.d.latest) || ""}`), test: (r) => t2kAt(r.i, S.d.latest).pos > 0 }),
    never: () => ({ key: "never", label: () => L("never in the Top2000", "nooit in de Top2000"), test: (r) => !r.s.c }),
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
  function start(snap, id, key) {
    S.id = id; S.key = key;
    store.title(id, TITLES[id] || snap.title);
    S.snap = snap; S.years = null; S.filter = null; S.q = ""; S.picks = []; S.find = null; S.decNL = false; S.t2k = null; S.tid = null;
    // The real Top2000 (public): once it's in, every analysis uses the edition of each vote's own year.
    loadT2k().then((t) => {
      if (S.snap !== snap) return;
      S.tid = snap.songs.map((s) => tidOf(t, s.c) ?? (s.c ? null : newByName(t, s, snap.t2kYear)));
      snap.songs.forEach((s, i) => {                          // found by name: its facts, as if the list had them
        const id = S.tid[i];
        if (s.c || id === null) return;
        const p = t.songs[id][3], ks = p.map((x, k) => (x ? k : -1)).filter((k) => k >= 0), kb = ks.reduce((a, k) => (p[k] < p[a] ? k : a), ks[0]);
        s.c = { l: p[ks.at(-1)], ly: t.years[ks.at(-1)], b: p[kb], by: t.years[kb], e: ks.length };
      });
      S.t2k = t;
      retrend();
      redraw();
    }).catch(() => {});
    $("#search").value = "";
    $("#lock").hidden = true; $("#app").hidden = false;
    document.body.classList.add("unlocked");
    const title = TITLES[id] || snap.title;
    document.title = TITLES[id] || `${snap.title} · Friends2000`;
    $("#title").textContent = title;
    const sp = $("#spotify");
    sp.hidden = !snap.playlist;
    if (snap.playlist) sp.href = snap.playlist;
    redraw();
    setView(location.hash.slice(1), { push: false });
    setTimeout(spPoll, 300);                                  // linked to Spotify: what's playing now
  }
  function redraw() {
    S.d = compute();
    if (S.filter?.people?.some((n) => !S.d.voters.includes(n))) S.filter = null;
    S.picks = S.picks.filter((n) => S.d.voters.includes(n));
    const d = S.d, nv = d.rows.reduce((n, r) => n + r.votes, 0);
    $("#sub").textContent = `${d.voters.length} ${L("friends", "vrienden")} · ${fmt(nv)} ${L(pl(nv, "vote", "votes"), pl(nv, "stem", "stemmen"))} · ${fmt(d.rows.length)} ${L(pl(d.rows.length, "song", "songs"), pl(d.rows.length, "nummer", "nummers"))} · ${L("votes in", "stemmen in")} ${shortYears(d.all ? S.snap.years : d.years)}`;
    $("#years").innerHTML = (S.snap.years.length > 1 ? `<button type="button" class="chip${d.all ? " active" : ""}" data-years="all">${L("All years", "Alle jaren")}</button>`
      + S.snap.years.map((y) => `<button type="button" class="chip${!d.all && d.years.includes(y) ? " active" : ""}" data-year="${y}">${y}</button>`).join("") : "");
    const nd = d.dropped.length;
    const since = d.single ? L(`Out since ${d.prev[0]}`, `Eruit sinds ${d.prev[0]}`) : L(`Out since the ${d.latest} votes`, `Eruit door de stemmen van ${d.latest}`);
    $("#dropped").innerHTML = nd ? `<details class="dropped"><summary>${since}: ${nd} ${L(pl(nd, "song", "songs"), pl(nd, "nummer", "nummers"))}</summary>
      <div class="list-window" style="--win:420px"><ol class="list">${d.dropped.map((r) => `<li class="row chg-out"><span class="pos" title="${L("Was", "Was")} #${r.was}">${r.was}</span>
        <span><div class="t">${esc(r.s.t)}</div><div class="a">${esc(r.s.a)}</div><div class="dots">${voterDots(r.voters)}</div></span>
        ${t2kCell(r, d.latest)}<span class="side"><span class="votes">${r.votes}</span><span class="mv out">${L("out", "eruit")}</span></span></li>`).join("")}</ol></div></details>` : "";
    drawVoters(); drawCards(); drawList(); drawExtra(); drawView();
  }

  // ---------------------------------------------------------------- De lijst
  function drawVoters() {
    $("#voters").innerHTML = S.d.voters.map((n) => `<span class="voter${S.filter?.people?.includes(n) ? " on" : ""}" data-person="${esc(n)}" title="${esc(L(`Tap: ${n}'s votes`, `Tik: stemmen van ${n}`))}">${dot(n)}${esc(n)}</span>`).join("");
  }
  // Four titled cards in a row (the Stemmers style): Noteringen, Nieuw, Stijgers, Dalers. A card filters the list;
  // the song in its small line finds that song (data-focus wins over data-filter in the tap handler).
  function drawCards() {
    const d = S.d, rows = d.rows;
    if (!rows.length) { $("#cards").innerHTML = ""; return; }
    const card = (k, v, l, attr = "") => `<div class="stat titled" ${attr}><div class="k">${k}</div><div class="v">${v}</div><div class="l">${l}</div></div>`;
    const filt = (k) => `data-filter="${k}" title="${L("Tap: only these songs", "Tik: alleen deze nummers")}"`;
    const song = (r, pre) => `<span class="find" data-focus="${r.i}" title="${FIND()}">${pre} ${esc(r.s.t)} <span>· ${esc(r.s.a)}</span></span>`;
    const votes = sum(rows.map((r) => r.votes));
    const of = (type) => rows.filter((r) => r.move?.type === type);
    const fresh = of("new"), ups = of("up"), downs = of("down");
    const climber = ups.slice().sort((a, b) => b.move.n - a.move.n || a.pos - b.pos)[0];
    const faller = downs.slice().sort((a, b) => b.move.n - a.move.n || a.pos - b.pos)[0];
    const none = L("no earlier year to compare with", "geen eerder jaar om mee te vergelijken");
    const moving = (k, list, filter, line) => card(k, d.prev.length ? fmt(list.length) : "–", !d.prev.length ? none : list.length ? line : L("none", "geen"), d.prev.length && list.length ? filt(filter) : "");
    $("#cards").innerHTML = [
      card(L("Entries", "Noteringen"), fmt(rows.length), L(`songs · <b>${fmt(votes)}</b> votes in total`, `nummers · <b>${fmt(votes)}</b> stemmen in totaal`)),
      moving(L("New", "Nieuw"), fresh, "new", fresh[0] && `${L("highest new entry", "hoogste binnenkomer")}: ${song(fresh[0], `<b>#${fresh[0].pos}</b>`)}`),
      moving(L("Climbers", "Stijgers"), ups, "up", climber && `${L("biggest", "grootste")}: ${song(climber, `<b class="upc">▲${climber.move.n}</b>`)}`),
      moving(L("Fallers", "Dalers"), downs, "down", faller && `${L("biggest", "grootste")}: ${song(faller, `<b class="downc">▼${faller.move.n}</b>`)}`),
    ].join("");
  }
  function drawList() {
    const d = S.d, f = S.filter, q = S.q.trim().toLowerCase();
    let rows = f ? d.rows.filter(f.test) : d.rows;
    if (q) rows = rows.filter((r) => (r.s.t + " " + r.s.a).toLowerCase().includes(q));
    const n = rows.length, songs = (k) => L(pl(k, "song", "songs"), pl(k, "nummer", "nummers"));
    $("#filter").innerHTML = f ? `<span class="filterchip">${L("Showing", "Je ziet")}: <b>${esc(f.label())}</b> · ${fmt(n)} ${songs(n)}
      <button type="button" data-clear="1">× ${L("show all", "alles tonen")}</button></span>` : "";
    $("#list").innerHTML = rows.map((r) => `<li class="row${r.move ? ` chg-${r.move.type}` : ""}${r.pos <= 3 ? " top3" : r.pos <= 10 ? " top10" : ""}" data-i="${r.i}" title="${L("Tap: compare it with the Top2000", "Tik: vergelijk met de Top2000")}">
        <span class="pos">${r.pos}</span>
        <span><div class="t">${esc(r.s.t)}</div><div class="a">${esc(r.s.a)}${r.s.y ? ` · ${r.s.y}` : ""}</div><div class="dots">${voterDots(r.voters)}</div></span>
        ${t2kCell(r, d.latest)}<span class="side"><span class="votes" title="${L(`${r.votes} vote${r.votes === 1 ? "" : "s"} from ${r.voters.length} ${pl(r.voters.length, "person", "people")}`,
          `${r.votes} ${pl(r.votes, "stem", "stemmen")} van ${r.voters.length} ${pl(r.voters.length, "persoon", "mensen")}`)}">${r.votes}</span>${moveTag(r.move, d)}</span></li>`).join("")
      || `<li class="none">${q ? L("No song matches your search.", "Geen nummer gevonden.") : L("No songs.", "Geen nummers.")}</li>`;
    $("#winHint").textContent = n > 10 ? `${fmt(n)} ${songs(n)} · ${L("scroll inside the list", "scroll binnen de lijst")}` : "";
    if (S.view === "lijst") requestAnimationFrame(sizeWindow);
  }
  // The list window is 10 songs high (rows differ in height), but never taller than 70% of the screen.
  function sizeWindow() {
    const win = $("#listWindow"), lis = [...$("#list").children];
    if (!lis.length || win.offsetParent === null) return;
    const ten = sum(lis.slice(0, 10).map((li) => li.offsetHeight)) + 2 + (win.querySelector(".lhead")?.offsetHeight || 0);   // + the sticky header
    win.style.setProperty("--win", `${Math.min(ten, Math.round(innerHeight * 0.7))}px`);
  }
  window.addEventListener("resize", () => { if (S.view === "lijst") sizeWindow(); });

  // ---------------------------------------------------------------- Stemmers
  function drawStemmers() {
    const d = S.d;
    const [a, b] = S.picks;
    $("#picker").innerHTML = `<button type="button" class="pick all${a ? "" : " on"}" data-pick=""><span class="dot" style="--c:transparent">${L("All", "Alle")}</span><span>${L("Group", "Groep")}</span></button>`
      + d.voters.map((n) => { const p = person(n), k = S.picks.indexOf(n);
        return `<button type="button" class="pick${k < 0 ? "" : k ? " on b" : " on a"}" data-pick="${esc(n)}"><span class="dot" style="--c:${esc(p.color)}">${esc(p.initials)}</span><span>${esc(n)}</span></button>`; }).join("");
    $("#pickHint").textContent = !a ? L("Tap a voter; tap a second one to compare.", "Tik op een stemmer; tik op een tweede om te vergelijken.")
      : !b ? L("Tap a second voter to compare.", "Tik op een tweede stemmer om te vergelijken.")
      : L("Tap a third voter and the first one makes room.", "Tik je een derde aan, dan maakt de eerste plaats.");
    $("#voter").innerHTML = b ? comparePage(a, b) : a ? voterPage(a) : everyonePage();
    if (a) fillVoterDecades();
    // Scrollable lists that show 5 songs (measured, as rows can wrap).
    requestAnimationFrame(() => document.querySelectorAll("#voter .scroll5").forEach((el) => {
      const lis = [...el.children];
      if (lis.length > 5) el.style.maxHeight = `${sum(lis.slice(0, 5).map((li) => li.offsetHeight)) + 1}px`;
    }));
  }
  // Group: votes per voter, the table per voter and the taste twins.
  function everyonePage() {
    const d = S.d, ps = S.snap.people.filter((p) => d.voters.includes(p.name));
    const lean = (tr, n) => { const top = Object.keys(TRENDS).sort((a, b) => tr[b] - tr[a])[0]; return tr[top] / n >= 0.4 ? TREND[top][1].toLowerCase() : L("mixed", "gemengd"); };
    const bar = (p) => `<span class="profile">${Object.keys(TRENDS).filter((k) => p.trends[k]).map((k) =>
      `<span style="flex:${p.trends[k]};background:${TREND[k][0]}" title="${TREND[k][1]}: ${p.trends[k]} ${L("of", "van")} ${p.votes} ${L("votes", "stemmen")} (${pct(p.trends[k], p.votes)}%)"></span>`).join("")}</span>`;
    const tw = (S.snap.twins || []).filter((t) => d.voters.includes(t.a) && d.voters.includes(t.b));
    const detail = (n) => esc(L(`Tap: ${n} in detail`, `Tik: ${n} van dichtbij`));
    return `<section class="card"><h2>${L("Per voter", "Per stemmer")}</h2><div class="tablewrap"><table>
        <thead><tr><th>${L("Voter", "Stemmer")}</th><th title="${L("Years with a vote list", "Jaren met een stemlijst")}">${L("Lists", "Lijstjes")}</th>
          <th title="${L("Different songs (and votes)", "Verschillende nummers (en stemmen)")}">${L("Songs", "Nummers")}</th>
          <th title="${L("Average age of the songs when voted", "Gemiddelde leeftijd van de nummers bij het stemmen")}">${L("Avg age", "Gem. leeftijd")}</th><th>${L("Voting profile", "Stemprofiel")}</th>
          <th title="${L("Songs only this person voted for", "Nummers waar alleen deze persoon op stemde")}">${L("Own picks", "Eigen keuzes")}</th>
          <th title="${L("Songs voted for in 2 or more years", "Nummers waarop in 2 of meer jaren gestemd is")}">${L("Repeats", "Herhaald")}</th></tr></thead>
        <tbody>${ps.map((p) => `<tr data-pick="${esc(p.name)}" title="${detail(p.name)}">
          <td>${dot(p.name)}${esc(p.name)}</td><td title="${p.rounds.join(", ")}">${p.rounds.length}</td>
          <td>${p.songs} <small class="muted">(${p.votes} ${L(pl(p.votes, "vote", "votes"), pl(p.votes, "stem", "stemmen"))})</small></td><td>${p.age === null ? "–" : `${Math.round(p.age)} ${L("yr", "jr")}`}</td>
          <td>${bar(p)} <small class="muted">${lean(p.trends, p.votes)}</small></td><td>${p.unique}</td><td>${p.repeat}</td></tr>`).join("")}</tbody></table></div>
        <div class="legend" style="margin-top:10px">${Object.keys(TRENDS).map((k) => { const [c, n, t] = TREND[k]; return `<span title="${esc(t)}"><i style="background:${c}"></i>${n}</span>`; }).join("")}</div>
        <p class="note">${L("The table counts all years of this list", "De tabel telt alle jaren van deze lijst")} (${yearsText(S.snap.years)}).</p></section>
      <section class="card"><h2>${L("Taste twins", "Smaaktweelingen")}</h2>${tw.length ? tw.map((t) => `<div class="twin" data-a="${esc(t.a)}" data-b="${esc(t.b)}" title="${L("Tap: songs both picked", "Tik: nummers die ze allebei kozen")}">${dot(t.a)}${dot(t.b)}
        <span>${esc(t.a)} &amp; ${esc(t.b)}</span><b>${t.common} ${L("in common", "gedeeld")}</b><span class="muted">${t.pct}%</span></div>`).join("") : `<p class="muted">${L("No songs in common.", "Geen gedeelde nummers.")}</p>`}</section>`;
  }
  // ---- one voter's numbers (for the years picked at the top): used by the voter page and the side-by-side page
  const decOf = (rows, w) => { const m = {}; for (const r of rows) if (r.s.y) { const k = Math.floor(r.s.y / 10) * 10; m[k] = (m[k] || 0) + w(r); } return m; };
  function voterStats(n) {
    const d = S.d, p = person(n);
    const mineOf = (r) => r.voters.find((x) => x.name === n);
    const mine = d.rows.filter((r) => mineOf(r));
    const votes = sum(mine.map((r) => mineOf(r).years.length));
    const yrs = d.years.filter((y) => mine.some((r) => mineOf(r).years.includes(y)));
    const own = mine.filter((r) => r.voters.length === 1);
    const dated = mine.filter((r) => r.s.y);
    const oldest = dated.slice().sort((a, b) => a.s.y - b.s.y)[0], newest = dated.slice().sort((a, b) => b.s.y - a.s.y)[0];
    const loyal = mine.filter((r) => mineOf(r).years.length > 1).sort((a, b) => mineOf(b).years.length - mineOf(a).years.length || a.pos - b.pos);
    // Hipster: every vote against the Top2000 of its own year; the average position of the votes that are in it.
    const inIt = mine.flatMap((r) => mineOf(r).years.map((y) => t2kAt(r.i, y).pos)).filter(Boolean);
    const ages = mine.flatMap((r) => (r.s.y ? mineOf(r).years.map((y) => y - r.s.y) : []));
    return { n, p, mineOf, mine, votes, yrs, own, oldest, newest, loyal,
      notT2k: votes - inIt.length, avgPos: inIt.length ? Math.round(sum(inIt) / inIt.length) : null,
      avgAge: ages.length ? Math.round(sum(ages) / ages.length) : null,
      dec: decOf(mine, (r) => mineOf(r).years.length) };
  }
  // Taste match of voter st with voter o: songs in common out of the songs either of them picked.
  function matchOf(st, o) {
    const theirs = S.d.rows.filter((r) => r.voters.some((x) => x.name === o));
    const common = st.mine.filter((r) => r.voters.some((x) => x.name === o)).length;
    return { o, common, pct: pct(common, st.mine.length + theirs.length - common) };
  }
  // The parts shown per voter (once on the voter page, side by side on the compare page).
  const loyalBlock = (st) => (!st.loyal.length ? `<p class="muted">${L("No song in more than one year.", "Geen nummer in meer dan één jaar.")}</p>`
    : `<ol class="loyal">${st.loyal.slice(0, 5).map((r) => { const ys = st.mineOf(r).years;
      return `<li data-focus="${r.i}" title="${FIND()}"><span class="s"><b>${esc(r.s.t)}</b><span>${esc(r.s.a)}</span></span>
        <span class="frac"><b>${ys.length}</b><i>/</i>${st.yrs.length}</span>
        <span class="pips">${st.yrs.map((y) => `<span class="${ys.includes(y) ? "on" : ""}" title="${y}: ${ys.includes(y) ? L("voted", "gestemd") : L("not voted", "niet gestemd")}">'${String(y).slice(2)}</span>`).join("")}</span></li>`; }).join("")}</ol>
      <p class="note">${L(`Voted for in this many of ${esc(st.n)}'s ${st.yrs.length} vote lists.`, `In zoveel van de ${st.yrs.length} stemlijsten van ${esc(st.n)}.`)}</p>`);
  const onlyBlock = (st) => (!st.own.length ? `<p class="muted">${L("None: someone else also picked every song.", "Geen: elk nummer koos ook iemand anders.")}</p>`
    : `<ol class="mini scroll5">${st.own.map((r) => `<li data-focus="${r.i}" title="${FIND()}"><span class="n">${r.pos}</span><span class="s">${songTxt(r)}</span><span class="r">${t2kBadge(r, S.d.latest)}</span></li>`).join("")}</ol>`);
  const allBlock = (st) => `<div class="list-window" style="--win:440px">${miniList(st.mine, (r) =>
    `<span class="ybs">${st.mineOf(r).years.map((y) => `<span title="${y}">'${String(y).slice(2)}</span>`).join("")}${st.mineOf(r).free ? `<span class="free" title="${L("free choice", "vrije keuze")}">${L("free", "vrij")}</span>` : ""}</span>`)}</div>`;
  const loyalTitle = (st) => `${L("Loyal to", "Trouw aan")}`;
  const onlyTitle = (st) => `${L(`Only ${esc(st.n)} chose`, `Alleen ${esc(st.n)} koos`)} <small class="muted">(${st.own.length})</small>`;
  const allTitle = (st) => L(`All of ${esc(st.n)}'s songs`, `Alle nummers van ${esc(st.n)}`);
  const profileNote = () => `<p class="note">${L("How the songs did in the Top2000 of each vote's year (the latest one while that isn't out yet), compared with the edition before. All years of this list. Tap a part for those songs.",
    "Hoe de nummers het deden in de Top2000 van elk stemjaar (de laatste, zolang die er nog niet is), vergeleken met de editie ervoor. Alle jaren van deze lijst. Tik op een deel voor die nummers.")}</p>`;

  // One voter in depth.
  function voterPage(n) {
    const d = S.d, st = voterStats(n), p = st.p, N = esc(n);
    if (!st.mine.length) return `<p class="muted">${esc(L(`${n} has no votes in these years.`, `${n} heeft geen stemmen in deze jaren.`))}</p>`;
    // The four cards: a flashy title, a big number, a small line.
    const card = (k, v, l, attr = "") => `<div class="stat titled" ${attr}><div class="k">${k}</div><div class="v">${v}</div><div class="l">${l}</div></div>`;
    // Decades: share of this voter's votes vs the group's (and the real Top2000's, once loaded).
    S.decWant = { n, d, mineDec: st.dec, allDec: decOf(d.rows, (r) => r.votes) };
    const others = d.voters.filter((o) => o !== n).map((o) => matchOf(st, o)).sort((a, b) => b.pct - a.pct || b.common - a.common);
    const best = others[0], worst = others[others.length - 1];
    const trends = Object.keys(TRENDS).filter((k) => p.trends?.[k]);
    return `<div class="vhead">${dot(n, { cls: "big" })}<div><h2>${N}</h2>
        <p class="muted">${L(`${fmt(st.votes)} votes for ${fmt(st.mine.length)} songs in ${st.yrs.length} ${pl(st.yrs.length, "year", "years")}`,
          `${fmt(st.votes)} ${pl(st.votes, "stem", "stemmen")} voor ${fmt(st.mine.length)} ${pl(st.mine.length, "nummer", "nummers")} in ${st.yrs.length} jaar`)}</p></div>
        <button type="button" class="btn red" data-person="${N}">${L("Show in the list", "Toon in de lijst")}</button></div>
      <section class="cards cards4">
        ${card(L("Broad taste", "Brede smaak"), fmt(st.mine.length), L(`different songs · <b>${fmt(st.votes)}</b> votes in total`, `verschillende nummers · <b>${fmt(st.votes)}</b> stemmen in totaal`))}
        ${card("Hipster", `${pct(st.notT2k, st.votes)}%`, L(`of the votes not in that year's Top2000${st.avgPos ? ` · the rest stand at <b>#${fmt(st.avgPos)}</b> on average` : ""}`,
          `van de stemmen niet in de Top2000 van dat jaar${st.avgPos ? ` · de rest staat gemiddeld op <b>#${fmt(st.avgPos)}</b>` : ""}`))}
        ${st.avgAge !== null ? card(L("Voting age", "Stemleeftijd"), `${st.avgAge} <small>${L("yr", "jr")}</small>`, L(`average age of a song when voted · oldest <b>${st.oldest.s.y}</b>, newest <b>${st.newest.s.y}</b>`,
          `gem. leeftijd van een nummer bij het stemmen · oudste <b>${st.oldest.s.y}</b>, nieuwste <b>${st.newest.s.y}</b>`)) : ""}
        ${best ? card(L("Vote buddy", "Stembuddy"), esc(best.o), `${best.pct}% match${worst && worst !== best ? ` · ${L("smallest", "kleinste")}: <b>${esc(worst.o)}</b> (${worst.pct}%)` : ""}`,
          `data-pair="${N}|${esc(best.o)}" title="${L("Tap: songs both picked", "Tik: nummers die ze allebei kozen")}"`) : ""}
      </section>
      <section class="card"><h2>${L("Taste match", "Smaakmatch")}</h2>
        ${others.length ? hbars(others.map((x) => ({ label: `${dot(x.o)}${esc(x.o)}`, v: x.pct, attr: `data-pair="${N}|${esc(x.o)}"`,
          tip: L(`${x.common} songs in common · tap: those songs`, `${x.common} gedeelde nummers · tik: die nummers`) })), { fmtV: (v) => v + "%" })
          : `<p class="muted">${L("Nobody else voted in these years.", "Niemand anders stemde in deze jaren.")}</p>`}
        <p class="note">${L("Songs in common out of all songs either of them picked; the longest bar is the best match. Tap a bar for the songs.",
          "Gedeelde nummers van alle nummers die een van beiden koos; de langste balk is de beste match. Tik op een balk voor de nummers.")}</p></section>
      <section class="card"><h2>${L(`Decades: ${N} vs the group vs the Top2000`, `Decennia: ${N} vs de groep vs de Top2000`)}</h2><div id="vDecades">${decadeBars(S.decWant, null)}</div></section>
      ${trends.length ? `<section class="card"><h2>${L("Voting profile", "Stemprofiel")}</h2>${donut(n, p, trends)}${profileNote()}</section>` : ""}
      <div class="grid2">
        ${st.loyal.length ? `<section class="card"><h2>${loyalTitle(st)}</h2>${loyalBlock(st)}</section>` : ""}
        ${st.own.length ? `<section class="card${st.loyal.length ? " fill" : ""}"><h2>${onlyTitle(st)}</h2>${onlyBlock(st)}</section>` : ""}
      </div>
      <section class="card"><h2>${allTitle(st)}</h2>${allBlock(st)}</section>`;
  }

  // Two voters side by side: the first in red, the second in blue (as in the decade bars). Cards show both numbers;
  // the voting profiles stand left and right with the differences in the middle; the song lists come in pairs
  // (next to each other on wide screens, swipe on phones).
  function comparePage(a, b) {
    const d = S.d, A = voterStats(a), B = voterStats(b), NA = esc(a), NB = esc(b);
    const card = (k, va, vb, l, attr = "") => `<div class="stat titled two" ${attr}><div class="k">${k}</div><div class="v"><span class="pa">${va}</span><i>vs</i><span class="pb">${vb}</span></div><div class="l">${l}</div></div>`;
    const who = (x, cls) => `<b class="${cls}">${esc(x)}</b>`;
    // Who is ahead in a number (in their colour), or "the same".
    const ahead = (va, vb, say) => (va === vb ? L("the same", "gelijk") : say(va > vb ? who(a, "pa") : who(b, "pb"), Math.abs(va - vb)));
    S.decWant = { n: a, n2: b, d, mineDec: A.dec, allDec: B.dec };
    const m = matchOf(A, b);
    const others = d.voters.filter((o) => o !== a && o !== b).map((o) => ({ o, x: matchOf(A, o), y: matchOf(B, o) }));
    const hip = (st) => pct(st.notT2k, st.votes);
    const pair = (title, body) => `<div class="pair2">${[A, B].map((st, k) =>
      `<section class="card side-${k ? "b" : "a"}"><h2><i class="sidebar"></i>${title(st)}</h2>${body(st)}</section>`).join("")}</div>`;
    return `<div class="vhead two">${dot(a, { cls: "big ra" })}${dot(b, { cls: "big rb" })}<div><h2><span class="pa">${NA}</span> <span class="vsw">vs</span> <span class="pb">${NB}</span></h2>
        <p class="muted">${L(`${fmt(A.votes)} vs ${fmt(B.votes)} votes · ${m.common} songs in common`, `${fmt(A.votes)} vs ${fmt(B.votes)} stemmen · ${m.common} gedeelde nummers`)}</p></div>
        <button type="button" class="btn red" data-pair="${NA}|${NB}">${L("Shared songs", "Gedeelde nummers")}</button></div>
      <section class="cards cards4">
        ${card(L("Broad taste", "Brede smaak"), fmt(A.mine.length), fmt(B.mine.length),
          `${L("different songs", "verschillende nummers")} · ${ahead(A.mine.length, B.mine.length, (w, n) => L(`${w} has <b>${n}</b> more`, `${w} heeft er <b>${n}</b> meer`))}`)}
        ${card("Hipster", `${hip(A)}%`, `${hip(B)}%`, `${L("of the votes not in that year's Top2000", "van de stemmen niet in de Top2000 van dat jaar")}${A.avgPos && B.avgPos
          ? ` · ${L("the rest on average", "de rest gemiddeld")} <b class="pa">#${fmt(A.avgPos)}</b> vs <b class="pb">#${fmt(B.avgPos)}</b>` : ""}`)}
        ${A.avgAge !== null && B.avgAge !== null ? card(L("Voting age", "Stemleeftijd"), A.avgAge, `${B.avgAge}<small> ${L("yr", "jr")}</small>`,
          `${L("average age of a song when voted", "gem. leeftijd van een nummer bij het stemmen")} · ${ahead(A.avgAge, B.avgAge, (w, n) => L(`${w} votes <b>${n} yr</b> older`, `${w} stemt <b>${n} jr</b> ouder`))}`) : ""}
        <div class="stat titled" data-pair="${NA}|${NB}" title="${L("Tap: songs both picked", "Tik: nummers die ze allebei kozen")}"><div class="k">Match</div><div class="v">${m.pct}%</div>
          <div class="l">${L(`<b>${m.common}</b> songs in common, out of all songs either of them picked`, `<b>${m.common}</b> gedeelde nummers, van alle nummers die een van beiden koos`)}</div></div>
      </section>
      ${others.length ? `<section class="card"><h2>${L("Taste match with the others", "Smaakmatch met de anderen")}</h2>
        <div class="legend"><span><i style="background:var(--ours)"></i>${NA}</span><span><i style="background:var(--group)"></i>${NB}</span></div>
        ${hbars(others.map(({ o, x, y }) => ({ label: `${dot(o)}${esc(o)}`, v: x.pct, v2: y.pct,
          tip: L(`${o}: ${x.common} songs in common with ${a}, ${y.common} with ${b}`, `${o}: ${x.common} gedeelde nummers met ${a}, ${y.common} met ${b}`) })), { two: true, ab: true, fmtV: (v) => v + "%" })}</section>` : ""}
      <section class="card"><h2>${L(`Decades: ${NA} vs ${NB} vs the Top2000`, `Decennia: ${NA} vs ${NB} vs de Top2000`)}</h2><div id="vDecades">${decadeBars(S.decWant, null)}</div></section>
      <section class="card"><h2>${L("Voting profile", "Stemprofiel")}</h2>${profile2(A, B)}${profileNote()}</section>
      ${pair(loyalTitle, loyalBlock)}
      ${pair(onlyTitle, onlyBlock)}
      ${pair(allTitle, allBlock)}`;
  }
  // Two voting profiles: the donuts left and right, per kind of song the two shares and a bar for the difference
  // (to the left when the first voter has more of it, to the right for the second).
  function profile2(A, B) {
    const keys = Object.keys(TRENDS).filter((k) => A.p.trends?.[k] || B.p.trends?.[k]);
    if (!keys.length) return `<p class="muted">–</p>`;
    const tot = (st) => sum(keys.map((k) => st.p.trends?.[k] || 0)) || 1;
    const ta = tot(A), tb = tot(B);
    const rows = keys.map((k) => ({ k, a: pct(A.p.trends[k] || 0, ta), b: pct(B.p.trends[k] || 0, tb) }));
    const most = Math.max(1, ...rows.map((r) => Math.abs(r.a - r.b)));
    const ring = (st, cls) => { const ks = keys.filter((k) => st.p.trends?.[k]);
      return `<div class="p2-side ${cls}">${ks.length ? donut(st.n, st.p, ks, { legend: false }) : ""}<b>${esc(st.n)}</b></div>`; };
    return `<div class="profile2">${ring(A, "pa")}
      <ul class="p2-mid">${rows.map((r) => { const dlt = r.a - r.b, w = (50 * Math.abs(dlt)) / most;
        return `<li title="${esc(`${TREND[r.k][1]}: ${A.n} ${r.a}%, ${B.n} ${r.b}%`)}"><span class="pa">${r.a}%</span><span class="lab"><i style="background:${TREND[r.k][0]}"></i>${TREND[r.k][1]}</span><span class="pb">${r.b}%</span>
          <span class="dv"><i class="${dlt >= 0 ? "l" : "r"}" style="width:${w}%"></i></span></li>`; }).join("")}</ul>
      ${ring(B, "pb")}</div>`;
  }

  // A colourful Top2000 label by how high the song stood: top 100, top 500, the rest, or never in it.
  // (In the Top2000 of vote year `year`, see t2kAt.)
  function t2kBadge(r, year) {
    const a = t2kAt(r.i, year);
    const txt = a.pos ? `T2K #${a.pos}` : a.before ? L("dropped out", "eruit") : L("never in T2K", "nooit in T2K");
    return `<span class="tk ${a.pos ? tierOf(a.pos) : "tk-never"}" title="${esc(t2kTip(r, a))}">${txt}</span>`;
  }
  // Decades, three bars each: the voter, the group, and the real Top2000 (share of its songs; filled in once loaded).
  function decadeBars(w, real) {
    const tot = (m) => sum(Object.values(m || {})) || 1;
    const mt = tot(w.mineDec), at = tot(w.allDec), rt = tot(real);
    const decs = [...new Set([...Object.keys(w.mineDec), ...Object.keys(w.allDec), ...Object.keys(real || {})])].map(Number).sort((a, b) => b - a);   // newest decade on top
    const share = (m, k, t) => (100 * ((m || {})[k] || 0)) / t;
    const rows = decs.map((k) => ({ k, v: [share(w.mineDec, k, mt), share(w.allDec, k, at), real ? share(real, k, rt) : 0] }));
    const max = Math.max(1e-9, ...rows.flatMap((r) => r.v));
    const series = [[w.n, "var(--ours)"], [w.n2 || L("Group", "Groep"), "var(--group)"], ["Top2000", "var(--theirs)"]];   // n2: a second voter instead of the group
    return `<div class="legend">${series.map(([s, c]) => `<span><i style="background:${c}"></i>${esc(s)}</span>`).join("")}${real ? "" : `<span class="muted">(${L("Top2000 loading…", "Top2000 laden…")})</span>`}</div>
      <div class="hbars">${rows.map((r) => `<div class="hbar${w.mineDec[r.k] || w.allDec[r.k] ? " tap" : ""}" ${w.mineDec[r.k] || w.allDec[r.k] ? `data-decade="${r.k}"` : ""}
        title="${esc(L(`${decName(r.k)}: ${Math.round(r.v[0])}% of ${w.n}'s votes, ${Math.round(r.v[1])}% of ${w.n2 ? `${w.n2}'s` : "the group's"}${real ? `, ${Math.round(r.v[2])}% of the Top2000` : ""}`,
          `${decName(r.k)}: ${Math.round(r.v[0])}% van de stemmen van ${w.n}, ${Math.round(r.v[1])}% van ${w.n2 ? `die van ${w.n2}` : "de groep"}${real ? `, ${Math.round(r.v[2])}% van de Top2000` : ""}`))}">
        <span class="lab">${decShort(r.k)}</span>
        <span class="track trio">${r.v.map((v, k) => `<i style="width:${(100 * v) / max}%;background:${series[k][1]}"></i>`).join("")}</span>
        <span class="val">${Math.round(r.v[0])}%</span></div>`).join("")}</div>`;
  }
  // Voting profile as a donut: one ring part per kind of song, the total in the middle, a legend with counts.
  function donut(n, p, keys, { legend = true } = {}) {
    const total = sum(keys.map((k) => p.trends[k])), R = 54, C = 2 * Math.PI * R;
    let at = 0;
    const parts = keys.map((k) => { const len = (C * p.trends[k]) / total, gap = keys.length > 1 ? Math.min(3, len / 2) : 0;
      const s = `<circle r="${R}" cx="70" cy="70" fill="none" style="stroke:${TREND[k][0]}" stroke-width="24" stroke-dasharray="${(len - gap).toFixed(2)} ${(C - len + gap).toFixed(2)}"
        stroke-dashoffset="${(-at).toFixed(2)}" transform="rotate(-90 70 70)" data-trend="${k}" data-who="${esc(n)}" style="cursor:pointer"><title>${TREND[k][1]}: ${p.trends[k]} (${pct(p.trends[k], total)}%) · ${TREND[k][2]}</title></circle>`;
      at += len; return s; }).join("");
    return `<div class="donut"><svg viewBox="0 0 140 140" role="img" aria-label="${L("Voting profile of", "Stemprofiel van")} ${esc(n)}">${parts}
        <text x="70" y="68" text-anchor="middle" class="dn-n">${total}</text><text x="70" y="86" text-anchor="middle" class="dn-l">${L(pl(total, "vote", "votes"), pl(total, "stem", "stemmen"))}</text></svg>${legend ? `
      <ul class="dn-legend">${keys.map((k) => `<li data-trend="${k}" data-who="${esc(n)}" title="${esc(TREND[k][2])} · ${L("tap: these songs", "tik: deze nummers")}"><i style="background:${TREND[k][0]}"></i>${TREND[k][1]}<b>${p.trends[k]}</b><span>${pct(p.trends[k], total)}%</span></li>`).join("")}</ul>` : ""}</div>`;
  }
  // The real Top2000's songs per decade (edition E), for the voter's decade chart.
  function fillVoterDecades() {
    const w = S.decWant;
    loadT2k().then((t) => {
      if (S.decWant !== w || !$("#vDecades")) return;
      const ei = edIdx(t, w.d.latest), m = {};
      for (const s of t.songs) if (s[3][ei] && s[2]) { const k = Math.floor(s[2] / 10) * 10; m[k] = (m[k] || 0) + 1; }
      $("#vDecades").innerHTML = decadeBars(w, m);
    }).catch(() => {});
  }

  // ---------------------------------------------------------------- Stats: the list vs the real Top2000
  // ../data/top2000.json (public, from the app): every song ever in the Top2000 with its position per edition.
  // A song of ours is matched exactly by where it stood: its latest position (c.l in c.ly) or its best (c.b in c.by).
  let T2K = null;
  const loadT2k = () => (T2K ||= fetch("../data/top2000.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((t) => {
    const at = new Map();                                   // "year:position" → song
    t.songs.forEach(([a, title, y, p], i) => p.forEach((pos, k) => { if (pos) at.set(`${t.years[k]}:${pos}`, i); }));
    return { ...t, at };
  }).catch((e) => { T2K = null; throw e; }));
  function drawStats() {
    $("#stats").innerHTML = `<p class="loading">${L("Loading the Top2000…", "De Top2000 laden…")}</p>`;
    const want = S.d;
    loadT2k().then((t) => {
      if (S.d !== want || S.view !== "stats") return;
      $("#stats").innerHTML = statsPage(t);
      if (S.toFinder) { S.toFinder = false; $("#finder")?.scrollIntoView({ block: "start" }); }
    })
      .catch(() => { $("#stats").innerHTML = `<section class="card"><p class="muted">${L("Couldn't load the Top2000 (are you online?). Try again later.", "Kon de Top2000 niet laden (ben je online?). Probeer het later nog eens.")}</p></section>`; });
  }
  function statsPage(t) {
    const d = S.d, rows = d.rows;
    // The edition we compare with: the one of the latest year shown (votes in 2025 → the 2025 list; the latest one
    // while that year's isn't out yet).
    const ei = edIdx(t, d.latest), E = t.years[ei];
    const ourBy = new Map();                                // T2K song → our row
    for (const r of rows) { const id = S.tid?.[r.i] ?? tidOf(t, r.s.c); if (id !== null && !ourBy.has(id)) ourBy.set(id, r); }
    const real = t.songs.map((s, i) => ({ i, a: s[0], t: s[1], y: s[2], pos: s[3][ei] })).filter((s) => s.pos).sort((a, b) => a.pos - b.pos);
    const both = real.filter((s) => ourBy.has(s.i)).map((s) => ({ s, r: ourBy.get(s.i) }));
    // Volgorde: the most songs of both lists that stand in the same order in both (longest increasing run of Top2000
    // positions, going down our list).
    const tails = [];
    for (const x of both.slice().sort((a, b) => a.r.pos - b.r.pos)) {
      let lo = 0, hi = tails.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (tails[mid] < x.s.pos) lo = mid + 1; else hi = mid; }
      tails[lo] = x.s.pos;
    }
    // Stemleeftijd: the average age of a song at our votes (vote year − release year) and in the Top2000 E.
    const avg = (xs) => (xs.length ? Math.round(sum(xs) / xs.length) : null);
    const ourAge = avg(rows.flatMap((r) => (r.s.y ? r.voters.flatMap((x) => x.years.map((y) => y - r.s.y)) : [])));
    const realAge = avg(real.filter((s) => s.y).map((s) => E - s.y));
    const ever = rows.filter((r) => r.s.c).length;
    const ratio = (x) => Math.log(x.s.pos / x.r.pos);
    const weLove = both.filter((x) => x.s.pos > x.r.pos).sort((a, b) => ratio(b) - ratio(a)).slice(0, 6);
    const theyLove = both.filter((x) => x.s.pos < x.r.pos).sort((a, b) => ratio(a) - ratio(b)).slice(0, 6);
    // Overgeslagen favorieten, taking turns: the country's highest song we don't have, our highest song that isn't in
    // the Top2000 E.
    const notOurs = real.filter((s) => !ourBy.has(s.i)).slice(0, 6);
    const notTheirs = rows.filter((r) => !t2kAt(r.i, d.latest).pos).slice(0, 6);
    const skipped = [];
    for (let k = 0; k < Math.max(notOurs.length, notTheirs.length); k++) { if (notOurs[k]) skipped.push({ nl: notOurs[k] }); if (notTheirs[k]) skipped.push({ us: notTheirs[k] }); }
    const card = (k, v, l, attr = "") => `<div class="stat titled" ${attr}><div class="k">${k}</div><div class="v">${v}</div><div class="l">${l}</div></div>`;
    const only = `title="${L("Tap: only these songs", "Tik: alleen deze nummers")}"`;
    // Top 10 vs top 10: the same song at the same place = bright green ("hit"), in both top 10s elsewhere = light green.
    const match10 = (ourPos, realPos) => (ourPos > 10 || !realPos || realPos > 10 ? "" : ourPos === realPos ? "hit" : "near");
    const realPos = (r) => { const id = S.tid?.[r.i] ?? tidOf(t, r.s.c); return id === null ? 0 : t.songs[id][3][ei] || 0; };
    // A song between two bubbles: WIJ (our place) and NEDERLAND (its place in the Top2000 E); no place = a grey "–".
    const bub = (who, pos, short) => `<span class="bub ${who}${pos ? "" : " off"}"><small>${who === "us" ? L("us", "wij") : short ? "NL" : L("NL", "Nederland")}</small><b>${pos ? `#${pos}` : "–"}</b></span>`;
    // Top 10 rows in the same bubble style: ours (WIJ · song · NL) and, mirrored, the Top2000's (WIJ · song · NL too,
    // so the columns line up); the green "hit"/"near" tint stays.
    const ourLi = (r) => `<li class="${match10(r.pos, realPos(r))}" data-focus="${r.i}" title="${FIND()}">${bub("us", r.pos)}${songMid(r.s.t, r.s.a)}${bub("nl", t2kAt(r.i, d.latest).pos, true)}</li>`;
    const realLi = (s) => { const r = ourBy.get(s.i);
      return `<li class="${r ? match10(r.pos, s.pos) : ""}" ${r ? `data-focus="${r.i}" title="${FIND()}"` : `data-find="t:${s.i}" title="${L("Tap: look it up", "Tik: zoek het op")}"`}>${bub("us", r ? r.pos : 0)}${songMid(s.t, s.a)}${bub("nl", s.pos, true)}</li>`; };
    const songMid = (title, artist) => `<span class="song"><b>${esc(title)}</b><span>${esc(artist)}</span></span>`;
    const loveHalf = (title, xs, mirror) => `<div class="love-half${mirror ? " mirror" : ""}"><h3>${title}</h3>${xs.length ? `<ol class="love">${xs.map((x) =>
      `<li data-focus="${x.r.i}" title="${FIND()}">${mirror ? bub("nl", x.s.pos) : bub("us", x.r.pos)}${songMid(x.r.s.t, x.r.s.a)}${mirror ? bub("us", x.r.pos) : bub("nl", x.s.pos)}</li>`).join("")}</ol>` : `<p class="muted">–</p>`}</div>`;
    const skipLi = (x) => (x.nl
      ? `<li class="sk-nl" data-find="t:${x.nl.i}" title="${L("Tap: look it up", "Tik: zoek het op")}">${bub("nl", x.nl.pos)}${songMid(x.nl.t, x.nl.a)}<span class="tag">${L("not in ours", "niet bij ons")}</span></li>`
      : `<li class="sk-us" data-focus="${x.us.i}" title="${FIND()}">${bub("us", x.us.pos)}${songMid(x.us.s.t, x.us.s.a)}<span class="tag">${L("not in the country's", "niet bij Nederland")}</span></li>`);
    return `<section class="cards cards3">
        ${card(L("Like-minded", "Gelijkgestemd"), `${pct(ever, rows.length)}%`, L(`of our songs were ever in the Top2000 · <b>${pct(both.length, rows.length)}%</b> are in the ${E} edition`,
          `van onze nummers stond ooit in de Top2000 · <b>${pct(both.length, rows.length)}%</b> staat in die van ${E}`), `data-filter="t2k" ${only}`)}
        ${card(L("Order", "Volgorde"), both.length ? `${tails.length}<small>/${both.length}</small>` : "–",
          L("of the songs in our list in the same order in the Top2000", "van de nummers in onze lijst op dezelfde volgorde in de Top2000"))}
        ${ourAge !== null && realAge !== null ? card(L("Voting age", "Stemleeftijd"),
          `<span class="duo"><small class="who">${L("us", "wij")}</small><b>${ourAge}</b><i>/</i><b>${realAge}</b><small>NL</small></span>`,
          L("average age of the votes", "gemiddelde leeftijd van stemmen")) : ""}
      </section>
      <section class="card love2 top10"><div class="love-grid">
        <div class="love-half"><h3>${L("Our top 10", "Onze top 10")}</h3><ol class="love">${rows.slice(0, 10).map(ourLi).join("")}</ol></div>
        <div class="love-half mirror"><h3>Top2000 ${E}</h3><ol class="love">${real.slice(0, 10).map(realLi).join("")}</ol></div></div>
        <div class="legend top10-legend"><span><i class="hit"></i>${L("same place in both", "op dezelfde plek")}</span><span><i class="near"></i>${L("in both top 10s", "in allebei de top 10")}</span></div></section>
      <section class="card" id="finder"><h2>${L("Look up a song", "Zoek een nummer")}</h2><div id="nowPlaying">${npHtml()}</div>
        <div class="finder-box"><input type="search" id="songSearch" autocomplete="off"
          placeholder="${L("A song or artist, from our list or the Top2000", "Een nummer of artiest, uit onze lijst of de Top2000")}"><ol class="sugg" id="songSugg"></ol></div>
        <div id="songInfo">${songInfo(t, ei)}</div></section>
      <section class="card love2"><div class="love-grid">
        ${loveHalf(L("We love it more", "Wij vinden het mooier"), weLove, false)}
        ${loveHalf(L("The country loves it more", "Nederland vindt het mooier"), theyLove, true)}</div></section>
      <section class="card"><h2>${L("Skipped favourites", "Overgeslagen favorieten")}</h2>
        <div class="legend"><span><i style="background:var(--theirs)"></i>${L(`The Top2000 ${E}'s highest that we didn't pick`, `Het hoogst in de Top2000 ${E}, niet bij ons`)}</span>
          <span><i style="background:var(--ours)"></i>${L(`Our highest that aren't in the Top2000 ${E}`, `Het hoogst bij ons, niet in de Top2000 ${E}`)}</span></div>
        <ol class="love skip">${skipped.map(skipLi).join("")}</ol></section>`;
  }

  // ---- Zoek een nummer: one song (from our list or any Top2000) with its numbers in both lists.
  // S.find = { i: our song (index in the list) or null, id: its Top2000 song or null }; default our #1.
  function findMatches(q) {
    const t = S.t2k, d = S.d, out = [], seen = new Set();
    const hit = (title, artist) => (title + " " + artist).toLowerCase().includes(q);
    for (const r of d.rows) if (hit(r.s.t, r.s.a)) { out.push({ key: `o:${r.i}`, t: r.s.t, a: r.s.a, tag: `${L("ours", "bij ons")} #${r.pos}`, cls: "us" }); const id = S.tid?.[r.i]; if (id != null) seen.add(id); if (out.length >= 5) break; }
    if (t) { const ei = edIdx(t, d.latest);
      for (let id = 0; id < t.songs.length && out.length < 10; id++) { const s = t.songs[id];
        if (seen.has(id) || !hit(s[1], s[0])) continue;
        const i = S.tid ? S.tid.indexOf(id) : -1;
        out.push({ key: i >= 0 ? `o:${i}` : `t:${id}`, t: s[1], a: s[0], tag: s[3][ei] ? `T2K #${s[3][ei]}` : L("Top2000 earlier", "eerder in de Top2000"), cls: "nl" }); } }
    return out;
  }
  // quiet: from Spotify (no scrolling, the search box is left alone).
  function pickFind(key, { quiet = false } = {}) {
    const [k, v] = key.split(":"), n = Number(v);
    if (k === "o") S.find = { i: n, id: S.tid?.[n] ?? null };
    else { const i = S.tid ? S.tid.indexOf(n) : -1; S.find = { i: i >= 0 ? i : null, id: n }; }
    if (!$("#songInfo") || !S.t2k) return;
    $("#songInfo").innerHTML = songInfo(S.t2k, edIdx(S.t2k, S.d.latest));
    const box = $("#songInfo"); box.classList.remove("flash"); void box.offsetWidth; box.classList.add("flash");
    if (quiet) return;
    $("#songSearch").value = ""; $("#songSugg").innerHTML = "";
    $("#finder").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  // A song in De lijst → Vergelijk, with that song looked up.
  function openCompare(i) {
    S.find = { i, id: S.tid?.[i] ?? null };
    S.toFinder = true;
    setView("stats");
  }
  function songInfo(t, ei) {
    const d = S.d;
    let f = S.find;
    if (!f) { const r = d.rows[0]; if (!r) return ""; f = { i: r.i, id: S.tid?.[r.i] ?? null }; }
    const s = f.i !== null ? S.snap.songs[f.i] : null, fid = f.id ?? (s ? tidOf(t, s.c) : null), ts = fid !== null ? t.songs[fid] : null;
    if (!s && !ts) return "";
    const title = s ? s.t : ts[1], artist = s ? s.a : ts[0], year = s?.y || ts?.[2] || null;
    const row = f.i !== null ? d.rows.find((r) => r.i === f.i) : null;
    const E = t.years[ei], p = ts ? ts[3] : [], now = p[ei] || 0, prev = ei > 0 ? p[ei - 1] || 0 : 0;
    const ins = p.map((x, k) => [x, t.years[k]]).filter(([x]) => x);
    const hi = ins.length ? ins.reduce((a, b) => (b[0] < a[0] ? b : a)) : null, lo = ins.length ? ins.reduce((a, b) => (b[0] > a[0] ? b : a)) : null;
    const age = year ? new Date().getFullYear() - year : null;
    // How it moved in the Top2000 E compared with the edition before.
    const t2kMove = !ts || ei < 1 ? "" : !now ? (prev ? L(`dropped out (was #${prev})`, `eruit (was #${prev})`) : "")
      : !prev ? (p.slice(0, ei).some(Boolean) ? L("back in", "terug") : L("new", "nieuw"))
      : prev === now ? L("same place", "zelfde plek") : prev > now ? `<span class="upc">▲${prev - now}</span>` : `<span class="downc">▼${now - prev}</span>`;
    const ourMove = !row?.move ? "" : row.move.type === "new" ? L("new", "nieuw") : row.move.type === "same" ? "="
      : row.move.type === "up" ? `<span class="upc">▲${row.move.n}</span>` : `<span class="downc">▼${row.move.n}</span>`;
    const tile = (k, v, l, cls = "") => `<div class="stat titled si${cls}"><div class="k">${k}</div><div class="v">${v}</div><div class="l">${l}</div></div>`;
    return `<div class="si-head"><div class="si-title"><h3>${esc(title)}</h3><p class="muted">${esc(artist)}${year ? ` · ${year}` : ""}</p></div>
        ${row ? `<button type="button" class="btn red" data-focus="${row.i}">${L("In our list", "In onze lijst")}</button>` : ""}</div>
      <div class="cards si-tiles">
        ${tile(L("Position", "Positie"), `<span class="duo"><small class="who">${L("us", "wij")}</small><b>${row ? `#${row.pos}` : "–"}</b><i>/</i><b>${now ? `#${now}` : "–"}</b><small>NL</small></span>`,
          `${L("us", "wij")}: ${row ? `${row.votes} ${L(pl(row.votes, "vote", "votes"), pl(row.votes, "stem", "stemmen"))}${ourMove ? ` · ${ourMove}` : ""}` : L("not in our list", "niet in onze lijst")}<br>`
          + `NL ${E}: ${ts ? (t2kMove ? `${L("vs", "t.o.v.")} ${t.years[ei - 1]}: ${t2kMove}` : now ? "–" : L("not in it", "staat er niet in")) : L("never in it", "er nooit in gestaan")}`, " pos")}
        ${tile(L("Entries", "Noteringen"), ins.length, ins.length ? L(`of ${t.years.length} editions, since ${ins[0][1]}`, `van de ${t.years.length} edities, sinds ${ins[0][1]}`) : L("never in the Top2000", "nooit in de Top2000"))}
        ${tile(L("Highest", "Hoogste"), hi ? `#${hi[0]}` : "–", hi ? `in ${hi[1]}` : "", " hi")}
        ${tile(L("Lowest", "Laagste"), lo ? `#${lo[0]}` : "–", lo ? `in ${lo[1]}` : "", " lo")}
        ${tile(L("Age", "Leeftijd"), age !== null ? `${age} <small>${L("yr", "jr")}</small>` : "–", year ? L(`released in ${year}`, `uitgebracht in ${year}`) : "")}
      </div>
      ${row ? `<div class="si-voters"><span class="muted small">${L("Voted for by", "Gestemd door")}</span>${row.voters.map((x) =>
        `<span class="voter" data-person="${esc(x.name)}" title="${esc(L(`Tap: ${x.name}'s votes`, `Tik: stemmen van ${x.name}`))}">${dot(x.name)}${esc(x.name)} <small class="muted">${x.years.map((y) => `'${String(y).slice(2)}`).join(" ")}</small></span>`).join("")}</div>`
        : `<p class="muted small">${L("Nobody in our group voted for it in these years.", "Niemand uit onze groep stemde erop in deze jaren.")}</p>`}`;
  }

  // ---------------------------------------------------------------- under De lijst: decades, artists, most agreed on
  // Decades show our votes; the Top2000 (of the latest year shown) comes in with the checkbox (S.decNL).
  function drawExtra() {
    const d = S.d, rows = d.rows, t = S.t2k;
    if (!rows.length) { $("#lijstExtra").innerHTML = ""; return; }
    const ei = t ? edIdx(t, d.latest) : -1, E = t ? t.years[ei] : edYear(d.latest);
    const nl = !!(t && S.decNL);
    const dec = (y) => Math.floor(y / 10) * 10, ourDec = {}, realDec = {};
    for (const r of rows) if (r.s.y) ourDec[dec(r.s.y)] = (ourDec[dec(r.s.y)] || 0) + r.votes;
    if (nl) for (const s of t.songs) if (s[3][ei] && s[2]) realDec[dec(s[2])] = (realDec[dec(s[2])] || 0) + 1;
    const ourTot = sum(Object.values(ourDec)) || 1, realTot = sum(Object.values(realDec)) || 1;
    const decs = [...new Set([...Object.keys(ourDec), ...Object.keys(realDec)])].map(Number).sort((a, b) => b - a);   // newest on top
    const art = new Map();
    for (const r of rows) { const a = art.get(r.s.a) || { a: r.s.a, v: 0, n: 0 }; a.v += r.votes; a.n++; art.set(r.s.a, a); }
    const artists = [...art.values()].sort((a, b) => b.v - a.v || b.n - a.n).slice(0, 10);
    const realArt = new Map(); if (t) for (const s of t.songs) if (s[3][ei]) realArt.set(s[0], (realArt.get(s[0]) || 0) + 1);
    const consensus = rows.slice().sort((a, b) => b.voters.length - a.voters.length || a.pos - b.pos).slice(0, 8);
    $("#lijstExtra").innerHTML = `<div class="grid2">
      <section class="card"><h2>${L("Decades", "Decennia")}</h2>
        <div class="dec-top"><div class="legend"><span><i style="background:var(--ours)"></i>${L("Our votes", "Onze stemmen")}</span>${nl ? `<span><i style="background:var(--theirs)"></i>${L(`Songs in the Top2000 ${E}`, `Nummers in de Top2000 ${E}`)}</span>` : ""}</div>
          <label class="chk"><input type="checkbox" id="decNL"${S.decNL ? " checked" : ""}${t ? "" : " disabled"}> ${L("The country", "Nederland")}</label></div>
        ${hbars(decs.map((k) => { const a = Math.round((100 * (ourDec[k] || 0)) / ourTot), b = Math.round((100 * (realDec[k] || 0)) / realTot);
          return { label: decShort(k), v: (100 * (ourDec[k] || 0)) / ourTot, v2: nl ? (100 * (realDec[k] || 0)) / realTot : undefined, attr: ourDec[k] ? `data-decade="${k}"` : "",
            tip: L(`${decName(k)}: ${a}% of our votes${nl ? `, ${b}% of the Top2000 ${E}` : ""}${ourDec[k] ? " · tap: our songs from then" : ""}`,
              `${decName(k)}: ${a}% van onze stemmen${nl ? `, ${b}% van de Top2000 ${E}` : ""}${ourDec[k] ? " · tik: onze nummers uit die tijd" : ""}`) }; }),
          { two: nl, fmtV: (v) => Math.round(v) + "%" })}</section>
      <section class="card"><h2>${L("Our biggest artists", "Onze grootste artiesten")}</h2>${hbars(artists.map((a) => ({ label: esc(a.a), v: a.v, attr: `data-artist="${esc(a.a)}"`,
          tip: L(`${a.v} votes for ${a.n} song${a.n === 1 ? "" : "s"}${t ? `; ${realArt.get(a.a) || 0} in the Top2000 ${E}` : ""} · tap: their songs`,
            `${a.v} ${pl(a.v, "stem", "stemmen")} voor ${a.n} ${pl(a.n, "nummer", "nummers")}${t ? `; ${realArt.get(a.a) || 0} in de Top2000 ${E}` : ""} · tik: hun nummers`) })))}
        <p class="note">${L("Votes per artist (hover for the number of songs and how many are in the Top2000).", "Stemmen per artiest (wijs aan voor het aantal nummers en hoeveel er in de Top2000 staan).")}</p></section>
    </div>
    <section class="card"><h2>${L("Most agreed on", "Waar we het meest over eens zijn")}</h2>${miniList(consensus, (r) => `<span class="dots">${voterDots(r.voters)}</span>`, () => "agree")}</section>`;
  }

  // ---------------------------------------------------------------- taps
  document.querySelector(".tabs").addEventListener("click", (e) => { const b = e.target.closest(".tab"); if (b) { setView(b.dataset.view); scrollTo({ top: 0 }); } });
  $("#app").addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest(".lang")) return;
    const fd = t.closest("[data-find]");                    // Zoek een nummer: a suggestion, or a song from the Top2000
    if (fd) return pickFind(fd.dataset.find);                         // the flags (handled above)
    const pk = t.closest("[data-pick]");
    if (pk) {
      // The picker: up to two voters (a third pushes out the first; tap a picked one again to drop it). Elsewhere
      // (the table): just that voter.
      const n = pk.dataset.pick;
      if (!n) S.picks = [];
      else if (!pk.classList.contains("pick")) S.picks = [n];
      else if (S.picks.includes(n)) S.picks = S.picks.filter((x) => x !== n);
      else S.picks = [...S.picks, n].slice(-2);
      drawStemmers(); return;
    }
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
    const lr = t.closest("#list li.row[data-i]");            // De lijst: a song → Vergelijk with that song
    if (lr) return openCompare(Number(lr.dataset.i));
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
  $("#app").addEventListener("change", (e) => { if (e.target.id === "decNL") { S.decNL = e.target.checked; drawExtra(); } });
  // Zoek een nummer (on Vergelijk): suggestions from our list first, then the whole Top2000.
  // Empty box: our whole list as suggestions (scrolls); 1 letter: nothing yet; 2+: matches.
  const suggLi = (m) => `<li class="${m.cls}" data-find="${m.key}"><span class="s">${esc(m.t)} <span>· ${esc(m.a)}</span></span><span class="r">${m.tag}</span></li>`;
  function showSugg(input) {
    const q = input.value.trim().toLowerCase(), box = $("#songSugg");
    if (!q) { box.innerHTML = S.d.rows.map((r) => suggLi({ key: `o:${r.i}`, t: r.s.t, a: r.s.a, tag: `${L("ours", "bij ons")} #${r.pos}`, cls: "us" })).join(""); box.scrollTop = 0; return; }
    box.innerHTML = q.length < 2 ? "" : findMatches(q).map(suggLi).join("") || `<li class="none">${L("Nothing found.", "Niets gevonden.")}</li>`;
  }
  $("#app").addEventListener("input", (e) => { if (e.target.id === "songSearch") showSugg(e.target); });
  $("#app").addEventListener("focusin", (e) => { if (e.target.id === "songSearch") showSugg(e.target); });
  document.addEventListener("click", (e) => {               // a click outside the search box closes the suggestions
    if (!e.target.closest(".finder-box") && $("#songSugg")) $("#songSugg").innerHTML = "";
  });
  $("#search").addEventListener("input", (e) => { S.q = e.target.value; drawList(); $("#listWindow").scrollTop = 0; });

  // Phones, Stemmers with two people: a sideways swipe that starts INSIDE a list (which scrolls up and down) still
  // moves the swipe row. The lists only let the browser pan vertically (touch-action: pan-y in the CSS); here the
  // first ~8px decide the direction, a sideways drag moves the row with the finger, and on release it snaps to the
  // next/previous person (or back, for a short drag).
  let sw = null;
  const SW_INNER = ".pair2 .list-window, .pair2 .scroll5";
  document.addEventListener("touchstart", (e) => {
    const inner = e.target.closest?.(SW_INNER), row = inner?.closest(".pair2");
    if (!row || e.touches.length !== 1 || row.scrollWidth <= row.clientWidth + 2) { sw = null; return; }
    sw = { row, x: e.touches[0].clientX, y: e.touches[0].clientY, left: row.scrollLeft, dir: null };
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (!sw) return;
    const dx = e.touches[0].clientX - sw.x, dy = e.touches[0].clientY - sw.y;
    if (!sw.dir) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      sw.dir = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (sw.dir === "x") sw.row.style.scrollSnapType = "none";        // free movement while dragging
    }
    if (sw.dir === "x") sw.row.scrollLeft = sw.left - dx;
  }, { passive: true });
  const swEnd = () => {
    if (!sw) return;
    const { row, dir, left } = sw; sw = null;
    if (dir !== "x") return;
    const pad = parseFloat(getComputedStyle(row).paddingLeft) || 0, box = row.getBoundingClientRect();
    const stops = [...row.children].map((c) => row.scrollLeft + c.getBoundingClientRect().left - box.left - pad);
    let i = stops.reduce((b, s, k) => (Math.abs(s - left) < Math.abs(stops[b] - left) ? k : b), 0);
    const moved = row.scrollLeft - left;
    if (moved > 40) i++; else if (moved < -40) i--;
    i = Math.max(0, Math.min(stops.length - 1, i));
    row.scrollTo({ left: Math.max(0, stops[i]), behavior: "smooth" });
    setTimeout(() => { row.style.scrollSnapType = ""; }, 450);
  };
  document.addEventListener("touchend", swEnd);
  document.addEventListener("touchcancel", swEnd);

  // ---------------------------------------------------------------- Spotify: what you're listening to now
  // Settings (the gear) links your Spotify account with the Client ID of your Spotify app
  // (developer.spotify.com → Dashboard), then Link logs in with PKCE
  // (no secret) and asks only "read what's playing". A temporary access token works too (lasts an hour).
  // Don't explain on the page how to make an app of your own: Spotify's terms (VI.1) allow one Client ID per service.
  // While linked, the page asks Spotify every 10 seconds (only while it's visible). A new song that is in our list
  // (or else in the Top2000) becomes the song looked up on Vergelijk. Stored here only; the red X forgets it.
  const SP_STORE = "friends2000-spotify", SP_VERIFIER = "friends2000-sp-verifier", SP_SCOPE = "user-read-currently-playing";
  // The app's own address is the Redirect URI (already registered for "Create on Spotify"); the app sees state=f2k and
  // hands the login back to this page (spotifyCallback in js/engine.js). KEEP IN STEP with redirectUri() there.
  const spRedirect = () => location.origin + location.pathname.replace(/share\/[^/]*$/, "");
  const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const sp = {
    get() { try { return JSON.parse(localStorage.getItem(SP_STORE)) || {}; } catch { return {}; } },
    set(v) { try { localStorage.setItem(SP_STORE, JSON.stringify(v)); } catch {} },
  };
  const NP = { track: null, key: null, last: null, err: "", timer: 0, wait: 0 };
  const spLinked = () => !!sp.get().access;
  function spForget() {
    try { localStorage.removeItem(SP_STORE); localStorage.removeItem(SP_VERIFIER); } catch {}
    NP.track = null; NP.key = null; NP.last = null; NP.err = "";
    spSync();
  }
  // The Client ID the app itself uses (same website, so the same storage), as a starting point.
  const appClientId = () => { try { return JSON.parse(localStorage.getItem("ss-settings"))?.spotify_client_id || ""; } catch { return ""; } };

  async function spLogin(clientId) {
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
    const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    localStorage.setItem(SP_VERIFIER, JSON.stringify({ verifier, clientId, view: location.hash }));
    location.href = "https://accounts.spotify.com/authorize?" + new URLSearchParams({
      client_id: clientId, response_type: "code", redirect_uri: spRedirect(), state: "f2k",
      code_challenge_method: "S256", code_challenge: challenge, scope: SP_SCOPE,
    });
  }
  async function spToken(params, clientId) {
    const r = await fetch("https://accounts.spotify.com/api/token", { method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: clientId, ...params }) });
    const t = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(t.error_description || t.error || `Spotify ${r.status}`);
    const old = sp.get();
    sp.set({ clientId, access: t.access_token, refresh: t.refresh_token || old.refresh || null, scope: t.scope || old.scope || "", until: Date.now() + ((t.expires_in || 3600) - 60) * 1000 });
  }
  // Back from Spotify's login with ?code=…&state=f2k: finish it and clean the address.
  (async () => {
    const u = new URL(location.href);
    if (u.searchParams.get("state") !== "f2k") return;
    const code = u.searchParams.get("code"), err = u.searchParams.get("error");
    let saved = {}; try { saved = JSON.parse(localStorage.getItem(SP_VERIFIER)) || {}; } catch {}
    localStorage.removeItem(SP_VERIFIER);
    history.replaceState(null, "", u.pathname + (saved.view || ""));
    try {
      if (err || !code) throw new Error(err === "access_denied" ? L("you said no on Spotify", "je zei nee bij Spotify") : err || "?");
      await spToken({ grant_type: "authorization_code", code, redirect_uri: spRedirect(), code_verifier: saved.verifier || "" }, saved.clientId || "");
      NP.err = "";
    } catch (e) { NP.err = L(`Linking Spotify failed: ${e.message}`, `Spotify koppelen lukte niet: ${e.message}`); }
    spSync();
    if (NP.err && S.snap) spOpen();
  })();

  async function spAccess() {
    let c = sp.get();
    if (!c.access) return null;
    if (c.until && Date.now() > c.until) {
      if (!c.refresh) { NP.err = L("The pasted token has expired: link again in Settings.", "Het geplakte token is verlopen: koppel opnieuw via Instellingen."); return null; }
      try { await spToken({ grant_type: "refresh_token", refresh_token: c.refresh }, c.clientId); c = sp.get(); }
      catch { NP.err = L("Spotify logged you out: link again in Settings.", "Spotify heeft je uitgelogd: koppel opnieuw via Instellingen."); sp.set({ clientId: c.clientId }); return null; }
    }
    return c.access;
  }
  const plainSp = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+[-–]\s+.*$/, "").replace(/[([].*?[)\]]/g, " ").replace(/\b(feat|ft|featuring)\b.*$/, "")
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
  // A song from Spotify → the key for Zoek een nummer ("o:<our song>" or "t:<Top2000 song>"), or null.
  function spMatch(title, artists) {
    const t = plainSp(title), as = artists.map(plainSp).filter(Boolean);
    if (!t) return null;
    const artistOk = (a) => { const x = plainSp(a); return as.some((y) => x === y || x.includes(y) || y.includes(x)); };
    const songs = S.snap.songs, inYears = new Set(S.d.rows.map((r) => r.i));
    let best = null;
    songs.forEach((s, i) => { if (plainSp(s.t) === t && artistOk(s.a) && (best === null || (!inYears.has(best) && inYears.has(i)))) best = i; });
    if (best !== null) return `o:${best}`;
    const tt = S.t2k;
    if (tt) for (let id = 0; id < tt.songs.length; id++) if (plainSp(tt.songs[id][1]) === t && artistOk(tt.songs[id][0])) return `t:${id}`;
    return null;
  }
  async function spPoll() {
    if (!S.snap || document.hidden || !spLinked() || Date.now() < NP.wait) return;
    const token = await spAccess();
    if (!token) { spSync(); return; }
    let r;
    try { r = await fetch("https://api.spotify.com/v1/me/player/currently-playing?additional_types=track", { headers: { Authorization: "Bearer " + token } }); }
    catch { return; }                                        // offline for a moment: try again next time
    if (r.status === 401) { const c = sp.get(); sp.set({ ...c, until: 1 }); if (!c.refresh) NP.err = L("The token doesn't work (anymore): link again in Settings.", "Het token werkt niet (meer): koppel opnieuw via Instellingen."); spSync(); return; }
    if (r.status === 403) { NP.err = L("Spotify refused: is your account added to the Spotify app (Dashboard → User Management)?", "Spotify weigert: staat je account bij de Spotify-app (Dashboard → User Management)?"); spSync(); return; }
    if (r.status === 429) { NP.wait = Date.now() + 1000 * (parseInt(r.headers.get("Retry-After") || "30", 10) || 30); return; }
    NP.err = "";
    const data = r.status === 204 ? null : await r.json().catch(() => null);
    const it = data?.item;
    if (!it || data.currently_playing_type !== "track") { NP.track = data ? { idle: true } : null; spSync(); return; }
    const artists = (it.artists || []).map((a) => a.name);
    NP.track = { id: it.id || it.uri, t: it.name, a: artists.join(", "), img: it.album?.images?.at(-1)?.url || "", playing: !!data.is_playing };
    NP.key = spMatch(it.name, artists);
    if (NP.track.id !== NP.last) {                           // a new song: Vergelijk follows it (if we know it)
      NP.last = NP.track.id;
      if (NP.key) pickFind(NP.key, { quiet: true });
    }
    spSync();
  }
  function npHtml() {
    if (!spLinked() && !NP.err) return "";
    if (NP.err) return `<p class="np err small">${esc(NP.err)}</p>`;
    const tr = NP.track;
    if (!tr) return `<p class="np muted small"><i class="np-dot off"></i>${L("Spotify linked · nothing is playing", "Spotify gekoppeld · er speelt nu niets")}</p>`;
    if (tr.idle) return `<p class="np muted small"><i class="np-dot off"></i>${L("Spotify linked · no song playing", "Spotify gekoppeld · geen nummer aan het spelen")}</p>`;
    const [k, v] = (NP.key || ":").split(":"), row = k === "o" ? S.d.rows.find((r) => r.i === Number(v)) : null;
    const where = !NP.key ? L("not in our list or the Top2000", "niet in onze lijst of de Top2000")
      : row ? `${L("ours", "bij ons")} #${row.pos}` : k === "o" ? L("in our list (other years)", "in onze lijst (andere jaren)") : L("in the Top2000", "in de Top2000");
    return `<div class="np${NP.key ? " hit" : ""}"${NP.key ? ` data-find="${NP.key}" title="${L("Tap: look it up", "Tik: zoek het op")}"` : ""}>
      ${tr.img ? `<img src="${esc(tr.img)}" alt="" width="40" height="40">` : ""}<span class="np-txt"><small><i class="np-dot${tr.playing ? "" : " off"}"></i>${tr.playing ? L("Playing now on Spotify", "Nu op Spotify") : L("Paused on Spotify", "Gepauzeerd op Spotify")}</small>
      <b>${esc(tr.t)}</b> <span>· ${esc(tr.a)}</span></span><span class="np-tag">${where}</span></div>`;
  }
  function spSync() {
    $("#gearBtn")?.classList.toggle("on", spLinked());
    if ($("#nowPlaying")) $("#nowPlaying").innerHTML = npHtml();
    clearInterval(NP.timer); NP.timer = 0;
    if (spLinked()) NP.timer = setInterval(spPoll, 10000);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) spPoll(); });

  // The settings dialog.
  function spOpen() {
    const c = sp.get(), linked = spLinked();
    // Lists on this device: the open one marked; tap another to switch, × forgets it here.
    const v = store.all(), kept = v.lists.some((x) => x.id === S.id);
    $("#savedLists").innerHTML = v.lists.map((x) => `<li class="${x.id === S.id ? "on" : ""}">
        <button type="button" class="saved-open" data-open="${x.id}"${x.id === S.id ? " disabled" : ""}>${esc(x.title || L("List", "Lijst"))}</button>
        ${x.id === S.id ? `<span class="saved-now">${L("open now", "nu open")}</span>` : ""}
        <button type="button" class="saved-x" data-drop="${x.id}" title="${L("Forget on this device", "Vergeet op dit apparaat")}" aria-label="${L("Forget on this device", "Vergeet op dit apparaat")}">×</button></li>`).join("")
      + (S.snap && !kept && S.key ? `<li class="on"><span class="saved-open">${esc(TITLES[S.id] || S.snap.title)}</span>
        <button type="button" class="btn small" data-keep>${L("Remember", "Onthouden")}</button></li>` : "")
      || `<li class="muted small">${L("No lists remembered yet.", "Nog geen lijsten onthouden.")}</li>`;
    $("#spText").innerHTML = linked
      ? `<p>${L("Spotify is linked. On <b>Compare</b>, the song you're listening to is looked up by itself when it's in our list or the Top2000.",
          "Spotify is gekoppeld. Op <b>Vergelijk</b> wordt het nummer waar je naar luistert vanzelf opgezocht als het in onze lijst of de Top2000 staat.")}</p>`
      : `<p>${L("Link Spotify and <b>Compare</b> follows the song you're listening to.", "Koppel Spotify en <b>Vergelijk</b> volgt het nummer waar je naar luistert.")}</p>
        <p class="small muted">${L("Only stored on this device; the red X removes it.", "Alleen bewaard op dit apparaat; het rode kruis wist het.")}</p>`;
    $("#look").checked = false; $("#look").disabled = !kept;
    $("#lookNote").textContent = kept ? L("In English. You can switch back in the settings there.", "In het Engels. Terug kan in de instellingen daar.")
      : L("Remember this list on this device first.", "Onthoud deze lijst eerst op dit apparaat.");
    const key = $("#spKey");
    key.hidden = linked;
    key.placeholder = "Client ID";
    key.value = linked ? "" : c.clientId || appClientId();
    $("#spMsg").textContent = NP.err;
    $("#spLink").hidden = linked; $("#spUnlink").hidden = !linked;
    const dlg = $("#spDlg");
    if (!dlg.open) dlg.showModal();
  }
  $("#gearBtn").addEventListener("click", spOpen);
  $("#look").addEventListener("change", () => {
    try { localStorage.setItem(LOOK, "new"); } catch {}
    if (store.all().cur !== S.id) store.setCur(S.id);
    location.href = "../top2000.html";
  });
  $("#spLink").addEventListener("click", async () => {
    const v = $("#spKey").value.trim(), msg = $("#spMsg");
    msg.textContent = "";
    if (/^[0-9a-f]{32}$/i.test(v)) { try { await spLogin(v); } catch (e) { msg.textContent = e.message; } return; }
    if (v.length > 60 && !/\s/.test(v)) {                    // a pasted access token: check it, then use it
      const r = await fetch("https://api.spotify.com/v1/me/player/currently-playing", { headers: { Authorization: "Bearer " + v } }).catch(() => null);
      if (!r || r.status === 401) { msg.textContent = L("Spotify doesn't accept this token.", "Spotify accepteert dit token niet."); return; }
      if (r.status === 403) { msg.textContent = L("This token may not read what's playing (needs user-read-currently-playing).", "Dit token mag niet lezen wat er speelt (heeft user-read-currently-playing nodig)."); return; }
      sp.set({ access: v, refresh: null, until: Date.now() + 55 * 60 * 1000 });
      NP.err = ""; NP.last = null; spSync(); spOpen(); spPoll(); return;
    }
    msg.textContent = L("This isn't a Client ID (32 letters and digits).", "Dit is geen Client ID (32 letters en cijfers).");
  });
  $("#spUnlink").addEventListener("click", () => { spForget(); spOpen(); });
  $("#spDlg").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) return e.currentTarget.close();        // tap beside it: close
    const t = e.target.closest("[data-open],[data-drop],[data-keep],#addList");
    if (!t) return;
    if (t.dataset.open) switchTo(t.dataset.open, $("#listMsg"));
    else if (t.dataset.drop) {
      const x = store.all().lists.find((x) => x.id === t.dataset.drop);
      if (x && confirm(L(`Forget “${x.title || "this list"}” on this device? You'll need its password again.`, `“${x.title || "deze lijst"}” vergeten op dit apparaat? Dan heb je het wachtwoord weer nodig.`))) { store.drop(x.id); spOpen(); }
    } else if ("keep" in t.dataset) { store.add(S.id, S.key, TITLES[S.id] || S.snap.title); spOpen(); }
    else { $("#spDlg").close(); showLock(); }
  });
  spSync();
  setTimeout(spPoll, 1500);

  // A house button back to Scrobble Studio, only on a device that uses the app (its settings are in this website's
  // storage) and when the page runs inside the installed app (no address bar to go back with).
  const inApp = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  $("#homeBtn").hidden = !(inApp && localStorage.getItem("ss-settings"));
})();
