// Scrobble Studio engine add-on: Friends2000. Your own Top 2000 from the vote lists of the friends you pick.
// Reads the vote lists that Settings → 5 loaded (IndexedDB "votes", see engine-votes.js). Groups of friends and who's
// ticked in each are kept on this device (IndexedDB "friends").
// The list: every song the ticked people voted for in one edition, most votes first; equal votes are ordered by the
// real Top 2000 (latest edition), then by the best position it ever had. Moves compare with the round before.
// Routes: friends/state · friends/group (POST) · friends/list ?group&year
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
    const names = src.people.map((p) => p.name).sort((a, b) => a.localeCompare(b));
    const ini = initials(names);
    const people = names.map((name, i) => ({ name, initials: ini.get(name), color: PALETTE[i % PALETTE.length] }));
    const byId = new Map(src.people.map((p) => [p.id, p.name]));
    const songs = new Map();                                       // song id -> { id, artist, title, t2k, key, plays, typed }
    const lists = new Map();                                       // "name|year" -> [{ song, free }]
    for (const l of Object.values(src.lists)) {
      const who = byId.get(l.person);
      if (!who || !l.tracks?.length) continue;
      const picks = [], seen = new Set();
      for (const [artist, title, free] of l.tracks) {
        const m = pair ? pair(artist, title) : { t2k: null, key: null, plays: 0 };
        const id = m.t2k ? "t" + m.t2k.id : "x" + plain(artist) + "|" + plain(title);
        if (seen.has(id)) continue;
        seen.add(id);
        if (!songs.has(id)) songs.set(id, { id, artist: m.t2k?.artist || artist, title: m.t2k?.title || title,
          t2k: m.t2k?.id ?? null, released: m.t2k?.released || null, key: m.key, plays: m.plays || 0 });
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
    if (!v) fail("No vote lists on this device yet. Load them in Settings → 5 · Top 2000 vote lists (with the password).");
    return v;
  }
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
  // Ballot for some people in one edition: song -> voters; ordered by votes, then the real Top 2000.
  function ballot(v, who, year, t2k) {
    const tally = new Map();
    for (const n of who) {
      const picks = v.lists.get(n + "|" + year);
      if (!picks) continue;
      for (const p of picks) {
        let e = tally.get(p.song);
        if (!e) tally.set(p.song, (e = { song: p.song, voters: [], free: [] }));
        e.voters.push(n);
        if (p.free) e.free.push(n);
      }
    }
    const last = t2k ? t2k.years.length - 1 : -1;
    const real = (id) => { const s = v.songs.get(id); return s.t2k !== null && t2k ? t2k.songs[s.t2k].p[last] || 1e5 : 1e6; };
    const best = (id) => { const s = v.songs.get(id); return s.t2k !== null && t2k ? Math.min(...t2k.songs[s.t2k].p.filter(Boolean), 1e5) : 1e6; };
    return [...tally.values()].sort((a, b) => b.voters.length - a.voters.length || real(a.song) - real(b.song)
      || best(a.song) - best(b.song) || v.songs.get(a.song).title.localeCompare(v.songs.get(b.song).title));
  }

  // Trend of a Top 2000 song just before a vote in `year`: the last two editions before it (year-1 vs year-2).
  function trend(t2k, s, year) {
    if (!t2k || s.t2k === null) return "outside";
    const yi = t2k.years.indexOf(year - 1), p = t2k.songs[s.t2k].p;
    if (yi < 0) return "outside";
    const now = p[yi], before = yi > 0 ? p[yi - 1] : 0;
    if (!now) return before || p.slice(0, yi).some(Boolean) ? "dropped" : "outside";
    if (!before) return "fresh";
    if (before - now >= 25) return "rising";
    if (now - before >= 25) return "dipping";
    return "steady";
  }
  const TRENDS = ["rising", "steady", "dipping", "fresh", "dropped", "outside"];

  Engine.route("friends/list", async (q) => {
    const v = await needVotes(), g = await loadGroups(v);
    const grp = groupView(g, v).find((x) => x.id === (q.get("group") || g.active)) || groupView(g, v)[0];
    const t2k = Engine.t2k?.data() || null;
    const ticked = v.people.map((p) => p.name).filter((n) => grp.checked.includes(n));
    const yearsOf = (who) => v.years.filter((y) => who.some((n) => v.lists.has(n + "|" + y)));
    const years = yearsOf(ticked);
    const year = years.includes(Number(q.get("year"))) ? Number(q.get("year")) : years[years.length - 1];
    if (!ticked.length || !year) return { group: grp, ticked, years, year: null, rows: [] };
    const prevYear = years.filter((y) => y < year).pop() || null;
    const voters = ticked.filter((n) => v.lists.has(n + "|" + year));
    const now = ballot(v, ticked, year, t2k);
    const before = prevYear ? ballot(v, ticked, prevYear, t2k) : [];
    const prevRank = new Map(before.map((e, i) => [e.song, i + 1]));
    const everBefore = new Set();
    for (const y of years.filter((y) => y < year)) for (const n of ticked) for (const p of v.lists.get(n + "|" + y) || []) everBefore.add(p.song);
    const last = t2k ? t2k.years.length - 1 : -1;
    const songOut = (s) => ({ id: s.id, artist: s.artist, title: s.title, released: s.released, key: s.key, plays: s.plays,
      real: s.t2k !== null && t2k ? t2k.songs[s.t2k].p[last] || null : null });
    const rows = now.map((e, i) => {
      const s = v.songs.get(e.song), was = prevRank.get(e.song);
      const move = !prevYear ? null : was === undefined ? { type: everBefore.has(e.song) ? "back" : "new" }
        : was === i + 1 ? { type: "same" } : { type: was > i + 1 ? "up" : "down", n: Math.abs(was - (i + 1)), was };
      return { pos: i + 1, ...songOut(s), votes: e.voters.length, voters: e.voters, free: e.free, move };
    });
    const nowSet = new Set(now.map((e) => e.song));
    const dropped = before.filter((e) => !nowSet.has(e.song)).slice(0, 50)
      .map((e) => ({ ...songOut(v.songs.get(e.song)), was: prevRank.get(e.song), votes: e.voters.length, voters: e.voters }));

    // ---------------- stats for this edition
    const perPerson = voters.map((n) => {
      const picks = v.lists.get(n + "|" + year);
      const ages = picks.map((p) => v.songs.get(p.song).released).filter(Boolean).map((r) => year - r);
      const tr = Object.fromEntries(TRENDS.map((t) => [t, 0]));
      for (const p of picks) tr[trend(t2k, v.songs.get(p.song), year)]++;
      const shared = picks.filter((p) => now.find((e) => e.song === p.song).voters.length > 1).length;
      const unique = picks.length - shared;
      const prev = prevYear && v.lists.get(n + "|" + prevYear);
      const kept = prev ? picks.filter((p) => prev.some((x) => x.song === p.song)).length : null;
      const editions = v.years.filter((y) => v.lists.has(n + "|" + y)).length;
      return { name: n, songs: picks.length, free: picks.filter((p) => p.free).length,
        age: ages.length ? Math.round((ages.reduce((a, b) => a + b, 0) / ages.length) * 10) / 10 : null, aged: ages.length,
        trends: tr, shared, unique, kept, editions, mine: picks.filter((p) => v.songs.get(p.song).key).length };
    });
    // Taste twins: share of songs in common (of the smaller list), every pair of voters.
    const twins = [];
    for (let i = 0; i < voters.length; i++) for (let j = i + 1; j < voters.length; j++) {
      const a = new Set(v.lists.get(voters[i] + "|" + year).map((p) => p.song));
      const b = v.lists.get(voters[j] + "|" + year).map((p) => p.song);
      const common = b.filter((s) => a.has(s)).length;
      twins.push({ a: voters[i], b: voters[j], common, pct: Math.round((100 * common) / Math.min(a.size, b.length)) });
    }
    twins.sort((x, y) => y.common - x.common || y.pct - x.pct);
    const decades = {};
    for (const e of now) { const r = v.songs.get(e.song).released; const d = r ? Math.floor(r / 10) * 10 : "?"; decades[d] = (decades[d] || 0) + e.voters.length; }
    const totalVotes = now.reduce((a, e) => a + e.voters.length, 0);
    const withYear = now.filter((e) => v.songs.get(e.song).released);
    const oldest = withYear.slice().sort((a, b) => v.songs.get(a.song).released - v.songs.get(b.song).released)[0];
    const newest = withYear.slice().sort((a, b) => v.songs.get(b.song).released - v.songs.get(a.song).released)[0];
    const gem = rows.find((r) => r.votes > 1 && !r.real) || null;
    const climber = rows.filter((r) => r.move?.type === "up").sort((a, b) => b.move.n - a.move.n)[0] || null;
    // Most loyal: song voted by one person in the most editions (any year up to this one).
    let loyal = null;
    for (const n of voters) {
      const count = new Map();
      for (const y of v.years.filter((y) => y <= year)) for (const p of v.lists.get(n + "|" + y) || []) count.set(p.song, (count.get(p.song) || 0) + 1);
      for (const [song, c] of count) if (!loyal || c > loyal.times) loyal = { name: n, times: c, ...songOut(v.songs.get(song)) };
    }
    const stats = {
      voters: voters.length, notThisYear: ticked.filter((n) => !voters.includes(n)), votes: totalVotes, songs: now.length,
      shared: now.filter((e) => e.voters.length > 1).length, top: rows[0] || null,
      inT2k: rows.filter((r) => r.real).length, mine: rows.filter((r) => r.key).length,
      oldest: oldest ? songOut(v.songs.get(oldest.song)) : null, newest: newest ? songOut(v.songs.get(newest.song)) : null,
      gem, climber, loyal, twins: twins.slice(0, 5), decades,
      newSongs: rows.filter((r) => r.move?.type === "new").length, dropped: dropped.length,
      latestT2k: t2k ? t2k.years[last] : null,
    };
    return { group: { id: grp.id, name: grp.name }, ticked, years, year, prevYear, voters, rows, dropped, stats, people: perPerson, trends: TRENDS };
  });
})();
