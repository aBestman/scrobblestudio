// Scrobble Studio engine add-on: Friends2000. Your own Top 2000 from the vote lists of the friends you pick.
// Reads the vote lists that Settings → Top 2000 vote lists loaded (IndexedDB "votes", see engine-votes.js). Groups of friends and who's
// ticked in each are kept on this device (IndexedDB "friends").
// The list: every vote of the ticked people over all years (or the years you pick), one vote per person per year;
// most votes first, equal votes in the order of the real Top 2000 (latest edition), then its best position ever.
// Moves show what the most recent year changed.
// Routes: friends/state · friends/group (POST) · friends/list ?group&years · friends/song ?t2k (who voted for it)
//         friends/share (POST: an encrypted file for the share page) · friends/shares (made on this device; POST forget)
(() => {
  const Engine = window.Engine;
  const { fail } = Engine;

  // ------------------------------------------------------------------ people (from the vote lists)
  const PALETTE = ["#d51007", "#2f6fdf", "#1a9e48", "#e8a317", "#8e44ad", "#16a3a3", "#e0567a", "#6b8e23",
    "#c0662b", "#4a5bd4", "#b03aa0", "#2c8c6c", "#a07a10", "#5d6d7e", "#d14f2a", "#3b9bd9"];
  // Two letters per person, different for everyone: "Jan-Willem" -> "JW", "Jabke" -> "Ja", else a later letter.
  function initials(names) {
    const out = new Map(), used = new Set();
    for (const n of names) {
      const parts = n.split(/[-\s]+/).filter(Boolean);
      const tries = [parts.length > 1 ? parts[0][0] + parts[1][0] : "", n.slice(0, 2),
        ...[...n.slice(2)].filter((c) => /[a-z]/i.test(c)).map((c) => n[0] + c)]
        .filter((x) => x.length === 2).map((x) => x[0].toUpperCase() + x[1].toLowerCase());
      const pick = tries.find((x) => !used.has(x.toLowerCase())) || n.slice(0, 2);
      used.add(pick.toLowerCase());
      out.set(n, pick.length === 2 && parts.length > 1 ? pick.toUpperCase() : pick);
    }
    return out;
  }

  // All names -> the same circle everywhere: { name, initials, color }.
  const peopleOf = (all) => {
    const names = [...all].sort((a, b) => a.localeCompare(b)), ini = initials(names);
    return names.map((name, i) => ({ name, initials: ini.get(name), color: PALETTE[i % PALETTE.length] }));
  };
  Engine.people = peopleOf;

  // ------------------------------------------------------------------ the vote lists, per person per edition
  // Each song once: its Top 2000 song when it was ever in it ("t<id>"), else artist + title written plainly.
  const plain = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/\s*[([][^)\]]*[)\]]/g, " ").replace(/\s+[-–]\s+.*$/, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").replace(/^the /, "").trim();
  let cache = { src: null, v: null };
  async function votes() {
    const src = await Engine.db.get("votes");
    if (!src || !src.people) return null;
    if (cache.src && cache.src.updated === src.updated && cache.rows === Engine.E.rows) return cache.v;
    await Engine.t2k?.ready();
    const pair = Engine.t2k?.pair;
    const people = peopleOf(src.people.map((p) => p.name));
    const byId = new Map(src.people.map((p) => [p.id, p.name]));
    const songs = new Map();                                       // song id -> { id, artist, title, t2k, key, plays, typed }
    const lists = new Map();                                       // "name|year" -> [{ song, free }]
    for (const l of Object.values(src.lists)) {
      const who = byId.get(l.person);
      if (!who || !l.tracks?.length) continue;
      const picks = [], seen = new Set();
      for (const [artist, title, free, track, cover] of l.tracks) {
        const m = pair ? pair(artist, title) : { t2k: null, key: null, plays: 0 };
        const id = m.t2k ? "t" + m.t2k.id : "x" + plain(artist) + "|" + plain(title);
        if (seen.has(id)) continue;
        seen.add(id);
        if (!songs.has(id)) songs.set(id, { id, artist: m.t2k?.artist || artist, title: m.t2k?.title || title,
          t2k: m.t2k?.id ?? null, facts: m.t2k || null, released: m.t2k?.released || null, key: m.key, plays: m.plays || 0 });
        if (track) songs.get(id).spotify ||= [track, cover];      // looked up once, when the lists were made (top2000-tools)
        picks.push({ song: id, free: !!free });
      }
      lists.set(who + "|" + l.year, picks);
    }
    const years = [...new Set([...lists.keys()].map((k) => Number(k.split("|")[1])))].sort((a, b) => a - b);
    cache = { src, rows: Engine.E.rows, v: { updated: src.updated, people, songs, lists, years } };
    return cache.v;
  }

  // ------------------------------------------------------------------ groups (this device)
  // { groups: [{ id, name, members: [name], checked: [name] }], active }. "all" = everyone, always there.
  async function loadGroups(v) {
    const g = (await Engine.db.get("friends")) || { groups: [], active: "all", allChecked: null };
    const names = v.people.map((p) => p.name);
    g.allChecked = (g.allChecked || names).filter((n) => names.includes(n));
    for (const x of g.groups) { x.members = x.members.filter((n) => names.includes(n)); x.checked = x.checked.filter((n) => names.includes(n)); }
    if (g.active !== "all" && !g.groups.some((x) => x.id === g.active)) g.active = "all";
    return g;
  }
  const saveGroups = (g) => Engine.db.set("friends", g);
  const groupView = (g, v) => [{ id: "all", name: "Everyone", members: v.people.map((p) => p.name), checked: g.allChecked, fixed: true }, ...g.groups];

  function state(v, g) {
    return {
      loaded: true, updated: v.updated, years: v.years, active: g.active,
      people: v.people.map((p) => ({ ...p, years: v.years.filter((y) => v.lists.has(p.name + "|" + y)) })),
      groups: groupView(g, v),
    };
  }
  async function needVotes() {
    const v = await votes();
    if (!v) fail("No vote lists on this device yet. Load them in Settings → Top 2000 vote lists (with the password).");
    return v;
  }
  // ?t2k=<Top 2000 song id>: who of your friends voted for it, in which years (for the Top 2000 page).
  Engine.route("friends/song", async (q) => {
    const v = await votes();
    if (!v) return { voters: [] };
    const id = "t" + Number(q.get("t2k"));
    const voters = v.people.map((p) => ({ ...p, years: v.years.filter((y) => (v.lists.get(p.name + "|" + y) || []).some((x) => x.song === id)) }))
      .filter((p) => p.years.length).sort((a, b) => b.years.length - a.years.length || a.name.localeCompare(b.name));
    return { voters, votes: voters.reduce((n, p) => n + p.years.length, 0) };
  });
  Engine.route("friends/state", async () => {
    const v = await votes();
    if (!v) return { loaded: false };
    return state(v, await loadGroups(v));
  });
  // body { do: "add" | "rename" | "delete" | "member" | "check" | "select" | "checkAll", id, name, person, on }
  Engine.route("friends/group", async (q, { body }) => {
    const v = await needVotes(), g = await loadGroups(v), b = body || {};
    const find = () => (b.id === "all" ? null : g.groups.find((x) => x.id === b.id) || fail("That group doesn't exist (any more)."));
    const names = v.people.map((p) => p.name);
    if (b.do === "add") {
      const name = String(b.name || "").trim() || fail("Give the group a name.");
      const id = "g" + Date.now().toString(36);
      g.groups.push({ id, name, members: [], checked: [] });
      g.active = id;
    } else if (b.do === "rename") {
      find().name = String(b.name || "").trim() || fail("Give the group a name.");
    } else if (b.do === "delete") {
      const x = find();
      g.groups = g.groups.filter((y) => y !== x);
      g.active = "all";
    } else if (b.do === "select") {
      g.active = b.id === "all" || g.groups.some((x) => x.id === b.id) ? b.id : "all";
    } else if (b.do === "member") {                         // add to / remove from the group (and tick / untick)
      const x = find();
      if (!names.includes(b.person)) fail("Unknown person.");
      x.members = x.members.filter((n) => n !== b.person);
      x.checked = x.checked.filter((n) => n !== b.person);
      if (b.on) { x.members.push(b.person); x.checked.push(b.person); }
    } else if (b.do === "check" || b.do === "checkAll") {    // count in the list or not (members and others)
      const x = b.id === "all" ? null : find();
      let set = new Set(x ? x.checked : g.allChecked);
      const who = b.do === "checkAll" ? (b.scope === "members" ? (x ? x.members : names) : names) : [b.person];
      for (const n of who) { if (!names.includes(n)) continue; if (b.on) set.add(n); else set.delete(n); }
      set = [...set];
      if (x) x.checked = set; else g.allChecked = set;
    } else fail("Unknown group action.");
    await saveGroups(g);
    return state(v, g);
  });

  // ------------------------------------------------------------------ the list
  // All votes of some people in some rounds (years): a song gets one vote per person per round they picked it.
  // Ordered by votes, then the real Top 2000 (the edition of the latest of these years, see edIndex), then its best
  // position ever.
  function ballot(v, who, years, t2k) {
    const tally = new Map();
    for (const y of years) for (const n of who) {
      for (const p of v.lists.get(n + "|" + y) || []) {
        let e = tally.get(p.song);
        if (!e) tally.set(p.song, (e = { song: p.song, votes: 0, by: new Map(), free: new Set() }));
        e.votes++;
        if (!e.by.has(n)) e.by.set(n, []);
        e.by.get(n).push(y);
        if (p.free) e.free.add(n);
      }
    }
    const last = t2k ? edIndex(t2k, Math.max(...years)) : -1;
    const real = (id) => { const s = v.songs.get(id); return s.t2k !== null && t2k ? t2k.songs[s.t2k].p[last] || 1e5 : 1e6; };
    const best = (id) => { const s = v.songs.get(id); return s.t2k !== null && t2k ? Math.min(...t2k.songs[s.t2k].p.filter(Boolean), 1e5) : 1e6; };
    return [...tally.values()].sort((a, b) => b.votes - a.votes || real(a.song) - real(b.song)
      || best(a.song) - best(b.song) || v.songs.get(a.song).title.localeCompare(v.songs.get(b.song).title));
  }

  // The Top 2000 that goes with votes in `year`: that year's own edition (votes in 2025 → the 2025 list), or, while
  // that one isn't out yet, the latest edition before it. -1 = none. KEEP IN STEP with edIndex() in share/share.js.
  const edIndex = (t2k, year) => { let i = -1; t2k.years.forEach((y, k) => { if (y <= year) i = k; }); return i; };
  // Trend of a Top 2000 song for a vote in `year`: its edition (see edIndex) vs the edition before that.
  function trend(t2k, s, year) {
    if (!t2k || s.t2k === null) return "outside";
    const yi = edIndex(t2k, year), p = t2k.songs[s.t2k].p;
    if (yi < 0) return "outside";
    const now = p[yi], before = yi > 0 ? p[yi - 1] : 0;
    if (!now) return before || p.slice(0, yi).some(Boolean) ? "dropped" : "outside";
    if (!before) return "fresh";
    if (before - now >= 25) return "rising";
    if (now - before >= 25) return "dipping";
    return "steady";
  }
  const TRENDS = ["rising", "steady", "dipping", "fresh", "dropped", "outside"];

  // ?group&years=2019,2024 (empty = every year the ticked people voted in).
  // Moves show what the most recent of those years changed: the list with it vs the list without it. With only
  // one year picked, it's compared with the year before it instead.
  Engine.route("friends/list", async (q) => {
    const v = await needVotes(), g = await loadGroups(v);
    const grp = groupView(g, v).find((x) => x.id === (q.get("group") || g.active)) || groupView(g, v)[0];
    const t2k = Engine.t2k?.data() || null;
    const ticked = v.people.map((p) => p.name).filter((n) => grp.checked.includes(n));
    const available = v.years.filter((y) => ticked.some((n) => v.lists.has(n + "|" + y)));
    const asked = (q.get("years") || "").split(",").map(Number).filter((y) => available.includes(y));
    const years = asked.length ? asked.sort((a, b) => a - b) : available;
    const base = { group: { id: grp.id, name: grp.name }, ticked, available, years, all: !asked.length || asked.length === available.length };
    if (!ticked.length || !years.length) return { ...base, rows: [] };
    const latest = years[years.length - 1];
    const single = years.length === 1;
    const prevYears = single ? (available.filter((y) => y < latest).slice(-1)) : years.slice(0, -1);
    const voters = ticked.filter((n) => years.some((y) => v.lists.has(n + "|" + y)));
    const now = ballot(v, ticked, years, t2k);
    const before = prevYears.length ? ballot(v, ticked, prevYears, t2k) : [];
    const prevRank = new Map(before.map((e, i) => [e.song, i + 1]));
    const last = t2k ? edIndex(t2k, latest) : -1;           // the Top 2000 that goes with the latest of these years
    const songOut = (s) => ({ id: s.id, artist: s.artist, title: s.title, released: s.released, key: s.key, plays: s.plays, spotify: s.spotify, t2k: s.facts,
      real: s.t2k !== null && t2k ? t2k.songs[s.t2k].p[last] || null : null });
    const votersOut = (e) => [...e.by].map(([name, ys]) => ({ name, years: ys, free: e.free.has(name) }));
    const rows = now.map((e, i) => {
      const was = prevRank.get(e.song);
      const move = !prevYears.length ? null : was === undefined ? { type: "new" }
        : was === i + 1 ? { type: "same" } : { type: was > i + 1 ? "up" : "down", n: Math.abs(was - (i + 1)), was };
      return { pos: i + 1, ...songOut(v.songs.get(e.song)), votes: e.votes, voters: votersOut(e),
        latest: e.by.size && [...e.by.values()].some((ys) => ys.includes(latest)), move };
    });
    const nowSet = new Set(now.map((e) => e.song));
    const dropped = before.filter((e) => !nowSet.has(e.song)).slice(0, 50)
      .map((e) => ({ ...songOut(v.songs.get(e.song)), was: prevRank.get(e.song), votes: e.votes, voters: votersOut(e) }));

    // ---------------- per voter, over the chosen years
    const picksOf = (n) => years.flatMap((y) => (v.lists.get(n + "|" + y) || []).map((p) => ({ ...p, year: y })));
    const votersOfSong = new Map(now.map((e) => [e.song, e.by.size]));
    const perPerson = voters.map((n) => {
      const picks = picksOf(n), songs = new Set(picks.map((p) => p.song));
      const ages = picks.map((p) => { const r = v.songs.get(p.song).released; return r ? p.year - r : null; }).filter((a) => a !== null);
      const tr = Object.fromEntries(TRENDS.map((t) => [t, 0])), trSongs = Object.fromEntries(TRENDS.map((t) => [t, []]));
      for (const p of picks) { const k = trend(t2k, v.songs.get(p.song), p.year); tr[k]++; if (!trSongs[k].includes(p.song)) trSongs[k].push(p.song); }
      const times = new Map();
      for (const p of picks) times.set(p.song, (times.get(p.song) || 0) + 1);
      return { name: n, rounds: years.filter((y) => v.lists.has(n + "|" + y)), votes: picks.length, songs: songs.size,
        free: picks.filter((p) => p.free).length, trends: tr, trendSongs: trSongs,
        age: ages.length ? Math.round((ages.reduce((a, b) => a + b, 0) / ages.length) * 10) / 10 : null,
        unique: [...songs].filter((s) => votersOfSong.get(s) === 1).length,
        repeat: [...times.values()].filter((c) => c > 1).length,
        mine: [...songs].filter((s) => v.songs.get(s).key).length };
    });
    // Taste twins: songs both ever voted for in these years (share of the smaller set).
    const sets = new Map(voters.map((n) => [n, new Set(picksOf(n).map((p) => p.song))]));
    const twins = [];
    for (let i = 0; i < voters.length; i++) for (let j = i + 1; j < voters.length; j++) {
      const a = sets.get(voters[i]), b = sets.get(voters[j]);
      const common = [...b].filter((s) => a.has(s)).length;
      twins.push({ a: voters[i], b: voters[j], common, pct: Math.round((100 * common) / Math.min(a.size, b.size)) });
    }
    twins.sort((x, y) => y.common - x.common || y.pct - x.pct);
    const decades = {};
    for (const e of now) { const r = v.songs.get(e.song).released; const d = r ? Math.floor(r / 10) * 10 : "?"; decades[d] = (decades[d] || 0) + e.votes; }
    const withYear = rows.filter((r) => r.released);
    const loyal = rows.flatMap((r) => r.voters.map((x) => ({ ...r, name: x.name, times: x.years.length })))
      .sort((a, b) => b.times - a.times || a.pos - b.pos)[0] || null;
    const stats = {
      voters: voters.length, noLists: ticked.filter((n) => !voters.includes(n)),
      latestVoters: ticked.filter((n) => v.lists.has(n + "|" + latest)),
      votes: now.reduce((a, e) => a + e.votes, 0), songs: now.length,
      shared: now.filter((e) => e.by.size > 1).length, top: rows[0] || null,
      inT2k: rows.filter((r) => r.real).length, mine: rows.filter((r) => r.key).length,
      oldest: withYear.slice().sort((a, b) => a.released - b.released)[0] || null,
      newest: withYear.slice().sort((a, b) => b.released - a.released)[0] || null,
      gem: rows.find((r) => r.voters.length > 1 && !r.t2k) || null,       // picked by 2+ people, never in the Top 2000
      climber: rows.filter((r) => r.move?.type === "up").sort((a, b) => b.move.n - a.move.n)[0] || null,
      loyal: loyal && loyal.times > 1 ? loyal : null, twins: twins.slice(0, 5), decades,
      newSongs: rows.filter((r) => r.move?.type === "new").length, dropped: dropped.length,
      latestT2k: t2k ? t2k.years[last] : null,
    };
    return { ...base, latest, single, prevYears, voters, rows, dropped, stats, people: perPerson, trends: TRENDS };
  });

  // ------------------------------------------------------------------ sharing with friends (share/index.html)
  // A cut-down copy of the list (no scrobbles, no other groups), encrypted with a password. The password decides
  // which file the share page opens: one slow PBKDF2 step gives 64 bytes; a hash of the first half names the file
  // (share/<id>.json), the second half is the AES-GCM key. So different passwords open different lists on the same
  // page, and the file name gives nothing away. KEEP IN STEP with shareKey() in share/share.js.
  const SHARE = { salt: "scrobblestudio-share-v1", iterations: 600000 };
  const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
  async function shareKey(password) {
    const enc = new TextEncoder();
    const base = await crypto.subtle.importKey("raw", enc.encode(password.trim()), "PBKDF2", false, ["deriveBits"]);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: enc.encode(SHARE.salt), iterations: SHARE.iterations, hash: "SHA-256" }, base, 512));
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bits.slice(0, 32)));
    const id = [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const key = await crypto.subtle.importKey("raw", bits.slice(32), { name: "AES-GCM" }, false, ["encrypt"]);
    return { id, key };
  }
  // What friends get to see: the songs with who voted in which year (the share page ranks them itself, so the
  // year chips work there too), the Top 2000 facts, and the per-voter numbers. Not: plays, "in your scrobbles".
  function snapshot(d, st, title, playlist) {
    const index = new Map(d.rows.map((r, i) => [r.id, i]));
    const person = (n) => st.people.find((p) => p.name === n) || { initials: n.slice(0, 2), color: "#888" };
    return {
      v: 1, title, made: new Date().toISOString(), group: d.group.name, years: d.years, t2kYear: d.stats.latestT2k,
      playlist: playlist || null,
      people: d.people.map((p) => ({ name: p.name, initials: person(p.name).initials, color: person(p.name).color,
        rounds: p.rounds, votes: p.votes, songs: p.songs, free: p.free, age: p.age, unique: p.unique, repeat: p.repeat,
        trends: p.trends, trendSongs: Object.fromEntries(Object.entries(p.trendSongs).map(([k, ids]) => [k, ids.map((id) => index.get(id)).filter((i) => i !== undefined)])) })),
      twins: d.stats.twins.filter((t) => t.common),
      songs: d.rows.map((r) => ({ a: r.artist, t: r.title, y: r.released || null,
        c: r.t2k ? { l: r.t2k.latest || null, ly: r.t2k.latestYear || null, b: r.t2k.best, by: r.t2k.bestYear, e: r.t2k.editions } : null,
        r: r.real || null, v: r.voters.map((x) => [x.name, x.years]), f: r.voters.filter((x) => x.free).map((x) => x.name),
        ...(r.spotify && { s: r.spotify }) })),                   // [Spotify's id of the song, code of its cover]: then nobody's app has to search
    };
  }
  const loadShares = async () => (await Engine.db.get("shares")) || [];
  const votesStamp = async () => (await Engine.db.get("votes"))?.updated || null;
  // One encrypted share file from its settings: { groupId, asked (years; [] = all), title, playlist } and the key.
  async function buildShare(cfg, id, key) {
    const st = await window.api("/api/friends/state");
    const d = await window.api("/api/friends/list?" + new URLSearchParams({ group: cfg.groupId || "", years: (cfg.asked || []).join(",") }));
    if (!d.rows.length) fail("The list is empty: tick some people first.");
    const title = cfg.title || `${d.group.name} · Top 2000 votes`;
    const plain = new TextEncoder().encode(JSON.stringify(snapshot(d, st, title, cfg.playlist)));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
    const made = new Date().toISOString();
    const file = JSON.stringify({ v: 1, made, cipher: "AES-256-GCM", kdf: "PBKDF2-SHA256", iv: b64(iv), data: b64(data) });
    const share = { id, title, group: d.group.name, groupId: d.group.id, asked: cfg.asked || [], playlist: cfg.playlist || null,
      years: d.years, all: d.all, songs: d.rows.length, voters: d.voters.length, made, votes: await votesStamp() };
    return { id, name: id + ".json", file, share };
  }
  // body { group, years: [..] (empty = all), title, playlist, password, keep } -> { id, name, file (text), share }
  // keep: remember this share's key on this device (not the password), so friends/refresh can remake it by itself
  // whenever the vote lists change.
  Engine.route("friends/share", async (q, { body }) => {
    const b = body || {}, password = String(b.password || "").trim();
    if (password.length < 10) fail("Use a password of at least 10 characters (a short sentence works well).");
    const playlist = String(b.playlist || "").trim();
    if (playlist && !/^https:\/\/open\.spotify\.com\//.test(playlist)) fail("The playlist link should start with https://open.spotify.com/");
    const { id, key } = await shareKey(password);
    const r = await buildShare({ groupId: b.group || "", asked: b.years || [], title: String(b.title || "").trim(), playlist }, id, key);
    if (b.keep) r.share.key = key;
    const old = await loadShares(), replaced = old.find((x) => x.id === id) || null;   // same password as before
    await Engine.db.set("shares", [r.share, ...old.filter((x) => x !== replaced)]);
    return { ...r, share: { ...r.share, key: undefined, auto: !!b.keep }, replaced: replaced && { ...replaced, key: undefined } };
  });
  // Remakes every share whose key is kept here and that was made from older vote lists (all of them with
  // { all: true }). -> { files: [{ id, name, file, title }], skipped: [title] (stale, no key kept) }.
  // Nothing is noted until the files are saved: then { commit: [id, ...] } marks those as up to date.
  const pending = new Map();
  Engine.route("friends/refresh", async (q, { body }) => {
    const list = await loadShares();
    if (body?.commit) {
      const done = list.map((x) => (body.commit.includes(x.id) && pending.has(x.id) ? { ...pending.get(x.id), key: x.key } : x));
      body.commit.forEach((id) => pending.delete(id));
      await Engine.db.set("shares", done);
      return { saved: body.commit.length };
    }
    const now = await votesStamp(), files = [], skipped = [];
    for (const x of list) {
      if (!x.key) { if (x.votes !== now) skipped.push(x.title); continue; }
      if (!body?.all && x.votes === now) continue;
      const r = await buildShare(x, x.id, x.key);
      pending.set(x.id, r.share);
      files.push({ id: r.id, name: r.name, file: r.file, title: r.share.title });
    }
    return { files, skipped };
  });
  // The shares made on this device (no passwords or keys), and whether each is online (and that version).
  Engine.route("friends/shares", async (q, { method, body }) => {
    let list = await loadShares();
    if (method === "POST" && body?.forget) { list = list.filter((x) => x.id !== body.forget); await Engine.db.set("shares", list); }
    const now = await votesStamp();
    return { shares: await Promise.all(list.map(async (x) => {
      let online = null;
      try {
        const res = await fetch(`share/${x.id}.json`, { cache: "no-store" });
        online = res.ok ? ((await res.json()).made === x.made ? "same" : "other") : res.status === 404 ? "missing" : null;
      } catch {}
      return { ...x, key: undefined, auto: !!x.key, stale: x.votes !== now, online };
    })) };
  });
})();
