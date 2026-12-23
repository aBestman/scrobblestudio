// Scrobble Studio engine add-on: NPO Radio 2's Top 2000, every edition, linked to your scrobbles.
// Loaded after engine.js; uses its internals through window.Engine and adds the /api/t2k/* routes:
//   t2k/list    ?year&cmp&page&view=new|out&label=<label>&artist=<name>&focus=<id>  (100 per page + cards)
//   t2k/song    ?id                       one song: positions and labels per edition, your plays
//   t2k/suggest ?q                        artists and songs for the search box
//   t2k/stats   ?year&place=|age=|id=     NPO's top 10 per municipality and per age group (no page uses it yet)
//   t2k/origins ?artist=|id=|country=     where the artists come from, with coordinates (countries(), below, for one artist)
// Kept for vote lists, though no page here shows them yet: near, findLoose, pair, ownList (Engine.t2k.pair / own). See "Vote lists" in
// DEVELOPING.md. js/lists.js of Friends2000 began as a copy of this file: a fix in the matching or the labels belongs in both.
// It also tells the engine which of your songs are in the Top 2000 (Engine.t2k), for the chips on other pages.
(() => {
  const { E, intArg, fail } = window.Engine;
  const songs = window.Engine.songs;
  // data/top2000.json: every song that was ever in the list, with its position in each edition (0 = not in it).
  // Source: nl.wikipedia.org "Lijst van Radio 2-Top 2000's" (brought in on the PC, outside this app).
  // Each Top 2000 song gets an id (its index); songs in your scrobbles are linked to it by artist + title.
  const T2K = { data: null, loading: null, match: null };
  function loadT2k() {
    if (T2K.data) return Promise.resolve(T2K.data);
    if (!T2K.loading) {
      T2K.loading = fetch(new URL("data/top2000.json", location.href.replace(/[#?].*$/, "")))
        .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
        .then((d) => {
          const songs = d.songs.map(([a, t, y, p], id) => ({ id, a, t, y, p, find: fold(t + " " + a) }));
          const byYear = d.years.map((_, yi) => {             // per edition: position-1 -> song id
            const list = new Int32Array(2000).fill(-1);
            for (const s of songs) if (s.p[yi]) list[s.p[yi] - 1] = s.id;
            return list;
          });
          return (T2K.data = { name: "Top 2000", size: 2000, jump: 250, years: d.years, songs, byYear, hours: d.hours || {} });   // hours: see top2000.json in DEVELOPING.md
        })
        .catch((e) => { T2K.loading = null; throw new Error("Couldn't load the Top 2000 lists (" + e.message + ")."); });
    }
    return T2K.loading;
  }
  // Matching: lower case, no accents, "&" = "and" (also Axwell Λ Ingrosso's "Λ" and "/\"), no punctuation, no
  // leading "the". Letters that aren't "a letter + accent" are written out (BLØF = Blof, Æ = ae, ß = ss).
  const LETTERS = { ø: "o", Ø: "o", æ: "ae", Æ: "ae", œ: "oe", Œ: "oe", ß: "ss", ł: "l", Ł: "l", đ: "d", Đ: "d", ı: "i" };
  const PLAIN = /^[ -~]*$/;                                     // nothing but letters, digits and marks of a plain keyboard: most names, and much quicker
  function fold(s) {
    s = String(s);
    if (PLAIN.test(s) && !s.includes("/\\")) return s.toLowerCase().replace(/&/g, " and ").replace(/['`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
    return s.replace(/\s*(?:Λ|\/\\|∧)\s*/g, " & ").replace(/[øØæÆœŒßłŁđĐı]/g, (c) => LETTERS[c]).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ")
      .replace(/['’‘`´]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  }
  const foldArtist = (a) => fold(a).replace(/^the /, "");
  // "Queen & David Bowie", "Santana feat. Rob Thomas" -> its separate artists (for duets and features).
  const artistParts = (a) => String(a).toLowerCase().split(/\s*(?:&|,|\/|\+|\band\b|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b|\bmet\b|\bvs\.?|\ben\b|\bx\b)\s*/)
    .map(foldArtist).filter((p) => p.length >= 2);
  // Ways to write a title for matching: without " - 2011 Remaster", without or with what's in (…) / […], and
  // without a leading "The" / "De" / "Het" / "A" ("De Dodenrit" = "Dodenrit", "Someone Somewhere (In Summertime)").
  const noArticle = (s) => s.replace(/^(the|de|het|a|an|een) (?=\S)/, "");
  function titleKeys(t) {
    const cut = String(t).replace(/\s+-\s+.*$/, "");
    const keys = [fold(cut.replace(/\([^)]*\)|\[[^\]]*\]/g, " ")), fold(cut), fold(t)].filter(Boolean).map(noArticle);
    return [...new Set(keys)];
  }
  // An index for matching: every way to write each title -> the items with that title. Each item gets fa (artist
  // folded), parts (its separate artists) and ft (title folded).
  function titleIndex(items, artistOf, titleOf) {
    const byBase = new Map(), byArtist = new Map();
    for (const it of items) {
      for (const k of titleKeys(titleOf(it))) {
        if (!byBase.has(k)) byBase.set(k, []);
        if (!byBase.get(k).includes(it)) byBase.get(k).push(it);
      }
      it.fa = foldArtist(artistOf(it)); it.parts = artistParts(artistOf(it)); it.ft = fold(titleOf(it));
      it.tk = titleKeys(titleOf(it))[0] || "";
      if (!byArtist.has(it.fa)) byArtist.set(it.fa, []);
      byArtist.get(it.fa).push(it);
    }
    byBase.byArtist = byArtist;
    return byBase;
  }
  // The item in the index for this artist + title: same title (in any of its forms) and the same artist, or one
  // of the artists of a duet / feature. Exact title + artist wins.
  function findIn(byBase, artist, title) {
    const cands = [...new Set(titleKeys(title).flatMap((k) => byBase.get(k) || []))];
    if (!cands.length) return null;
    const fa = foldArtist(artist), parts = artistParts(artist), ft = fold(title);
    const ok = cands.filter((c) => c.fa === fa || c.parts.some((p) => p === fa || parts.includes(p)));
    return ok.find((c) => c.ft === ft && c.fa === fa) || ok.find((c) => c.ft === ft) || ok.find((c) => c.fa === fa) || ok[0] || null;
  }
  const t2kIndex = () => T2K.byBase || (T2K.byBase = titleIndex(T2K.data.songs, (s) => s.a, (s) => s.t));
  let mineIndex = { rows: null, byBase: null };                // the same for your scrobbled songs
  const myIndex = () => (mineIndex.rows === E.rows ? mineIndex.byBase
    : (mineIndex = { rows: E.rows, byBase: titleIndex(songs().map((s) => ({ ...s })), (s) => s.artist, (s) => s.track) }).byBase);
  // Typing slips for hand-typed lists: two names (folded) that differ by at most 1 letter (2 from 12 letters
  // on, none under 5): "Charlotte Wessel" = "Charlotte Wessels", "London Grammer" = "London Grammar".
  function near(a, b) {
    a = a.replace(/ /g, ""); b = b.replace(/ /g, "");
    if (a === b) return true;
    const max = Math.min(a.length, b.length) >= 12 ? 2 : Math.min(a.length, b.length) >= 5 ? 1 : 0;
    if (!max || Math.abs(a.length - b.length) > max) return false;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {                     // edit distance, row by row; stop once over max
      const cur = [i];
      let best = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return false;
      prev = cur;
    }
    return prev[b.length] <= max;
  }
  // Looser than findIn, for vote lists only (your scrobbles keep the strict match): the same title by an artist
  // with a typing slip, or the same artist with a slip in a longer title. Most played wins.
  function findLoose(byBase, artist, title) {
    const fa = foldArtist(artist), parts = artistParts(artist), tk = titleKeys(title)[0] || "";
    const byPlays = (list) => list.sort((x, y) => (y.plays || 0) - (x.plays || 0))[0] || null;
    const cands = [...new Set(titleKeys(title).flatMap((k) => byBase.get(k) || []))];
    const artistSlip = cands.filter((c) => near(fa, c.fa) || c.parts.some((p) => parts.some((q) => q.length >= 5 && near(q, p))));
    if (artistSlip.length) return byPlays(artistSlip);
    if (tk.length < 8) return null;
    const theirs = byBase.byArtist?.get(fa) || [], slip = theirs.filter((c) => near(tk, c.tk));
    if (slip.length) return byPlays(slip);
    const longer = tk.includes(" ") ? theirs.filter((c) => c.tk.startsWith(tk + " ")) : [];      // "Wish You Were" = "Wish You Were Here", if it's their only one
    return longer.length === 1 ? longer[0] : null;
  }
  // Vote lists are typed by people: exact first, then typing slips, then artist and title the wrong way round.
  const findTyped = (ix, artist, title) => findIn(ix, artist, title) || findLoose(ix, artist, title) || findIn(ix, title, artist);
  // Any artist + title (e.g. from a vote list): its Top 2000 song and your scrobbled song, when found.
  function pair(artist, title) {
    const t = T2K.data ? findTyped(t2kIndex(), artist, title) : null;
    const mine = findTyped(myIndex(), artist, title);
    return { t2k: t ? t2kFacts(t.id) : null, key: mine ? mine.key : null, plays: mine ? mine.plays : 0 };
  }

  function t2kMatch() {
    const T = T2K.data;
    if (!T) return null;
    if (T2K.match && T2K.match.rows === E.rows) return T2K.match;
    const byBase = t2kIndex();
    const keyToId = new Map(), idTo = new Map();               // song key -> t2k id; t2k id -> { keys, plays, top }
    const artistIds = new Map();                              // scrobble artist -> Set of t2k ids
    for (const sg of songs()) {
      const hit = findIn(byBase, sg.artist, sg.track);
      if (!hit) continue;
      keyToId.set(sg.key, hit.id);
      let e = idTo.get(hit.id);
      if (!e) idTo.set(hit.id, (e = { keys: [], plays: 0, top: sg.key, topPlays: 0 }));
      e.keys.push(sg.key); e.plays += sg.plays;
      if (sg.plays > e.topPlays) { e.top = sg.key; e.topPlays = sg.plays; }
      if (!artistIds.has(sg.artist)) artistIds.set(sg.artist, new Set());
      artistIds.get(sg.artist).add(hit.id);
    }
    return (T2K.match = { rows: E.rows, keyToId, idTo, artistIds });
  }
  // Short facts about one Top 2000 song: where it is in the latest edition, its best, how many editions.
  function t2kFacts(id) {
    const T = T2K.data, s = T.songs[id], last = T.years.length - 1;
    let best = 0, bestYear = null, n = 0, first = null, lastIn = null;
    s.p.forEach((p, i) => { if (!p) return; n++; if (first === null) first = T.years[i]; lastIn = T.years[i]; if (!best || p < best) { best = p; bestYear = T.years[i]; } });
    return { id, artist: s.a, title: s.t, released: s.y, latestYear: T.years[last], latest: s.p[last] || null, best, bestYear, editions: n, first, last: lastIn };
  }
  function t2kOfSong(key) { const m = t2kMatch(); const id = m && m.keyToId.get(key); return id === undefined || id === null ? null : t2kFacts(id); }
  function t2kOfArtist(artist) {
    const m = t2kMatch(), ids = m && m.artistIds.get(artist);
    if (!ids || !ids.size) return null;
    const facts = [...ids].map(t2kFacts).sort((a, b) => (a.latest || 1e9) - (b.latest || 1e9) || a.best - b.best);
    return { songs: facts.length, inLatest: facts.filter((f) => f.latest).length, latestYear: facts[0].latestYear, top: facts[0] };
  }

  // Labels per song per edition, always compared with the edition before it (so they mean the same thing
  // whatever you compare with). A song can have several. Not given in the first edition (1999).
  const T2K_LABELS = ["new", "back", "comeback", "out", "record", "top10", "top100", "climber", "crash", "rising", "falling", "evergreen", "fresh"];
  // T: the Top 2000, or a list made by ownList() below: there "big" is an eighth of the list too, and with only a few
  // editions "record" and "in every edition" would be on nearly every song, so they're left out.
  function t2kLabels(s, yi, T = T2K.data) {
    if (yi <= 0) return [];
    const p = s.p, now = p[yi], was = p[yi - 1], year = T.years[yi], young = T.years.length < 5, L = [];
    if (!now) return was ? ["out"] : [];
    const before = p.slice(0, yi).filter(Boolean);
    if (!before.length) L.push("new");
    else if (!was) {
      let last = yi - 1; while (!p[last]) last--;
      L.push(yi - last - 1 >= 5 ? "comeback" : "back");          // away 5+ editions = comeback, else "back"
    }
    if (!young && before.length && now < Math.min(...before)) L.push("record");
    if (now <= 10 && !before.some((x) => x <= 10)) L.push("top10");
    else if (now <= 100 && !before.some((x) => x <= 100)) L.push("top100");
    if (was && was - now >= T.jump) L.push("climber");
    if (was && now - was >= T.jump) L.push("crash");
    const r = yi >= 3 ? p.slice(yi - 3, yi + 1) : [];
    if (r.length === 4 && r.every(Boolean)) {
      if (r[0] > r[1] && r[1] > r[2] && r[2] > r[3]) L.push("rising");
      if (r[0] < r[1] && r[1] < r[2] && r[2] < r[3]) L.push("falling");
    }
    if (!young && p.slice(0, yi + 1).every(Boolean)) L.push("evergreen");
    if (s.y && s.y >= year - 1) L.push("fresh");
    return L;
  }
  // Cards and label counts depend only on the editions (the lists never change while the app runs): keep them.
  const memo = new Map();
  const remember = (key, make) => { if (!memo.has(key)) memo.set(key, make()); return memo.get(key); };
  function t2kLabelCounts(yi) { return remember("labels|" + yi, () => countLabels(yi)); }
  function countLabels(yi) {
    const T = T2K.data, c = Object.fromEntries(T2K_LABELS.map((k) => [k, 0]));
    for (const id of T.byYear[yi]) if (id >= 0) for (const l of t2kLabels(T.songs[id], yi)) c[l]++;
    if (yi > 0) c.out = [...T.byYear[yi - 1]].filter((id) => id >= 0 && !T.songs[id].p[yi]).length;
    return c;
  }

  // /api/t2k/list?year=2025&cmp=2024&page=0&q=...&focus=<id>
  // 100 per page from the "backdrop" edition (year), each with its change compared to the "analysis" edition (cmp).
  // q filters on title and artist; focus jumps to the page holding that song.
  async function t2kList(q) {
    const T = await loadT2k(), m = t2kMatch();
    const yearIdx = (v, def) => { const i = T.years.indexOf(Number(v)); return i >= 0 ? i : def; };
    const yi = yearIdx(q.get("year"), T.years.length - 1);
    // Analysis edition: always one before the backdrop (default: the one right before; -1 = none).
    let ci = q.get("cmp") === "none" ? -1 : yearIdx(q.get("cmp"), yi - 1);
    if (ci >= yi) ci = yi - 1;
    const words = fold(q.get("q") || "").split(" ").filter(Boolean);
    // view=new: songs in this edition that aren't in the analysis edition (by position);
    // view=out: songs in the analysis edition that aren't in this one (by their position there).
    const compare = ci >= 0 && ci !== yi;
    let view = compare && ["new", "out"].includes(q.get("view")) ? q.get("view") : "all";
    // label=<one of T2K_LABELS>: only songs with that label ("out" = left after the edition before).
    const label = T2K_LABELS.includes(q.get("label")) && yi > 0 ? q.get("label") : null;
    const outFrom = label === "out" ? yi - 1 : view === "out" ? ci : null;     // listing songs that left
    let ids = [...T.byYear[outFrom !== null ? outFrom : yi]].filter((id) => id >= 0);
    if (view === "new") ids = ids.filter((id) => !T.songs[id].p[ci]);
    if (outFrom !== null) ids = ids.filter((id) => !T.songs[id].p[yi]);
    else if (label) ids = ids.filter((id) => t2kLabels(T.songs[id], yi).includes(label));
    if (words.length) ids = ids.filter((id) => words.every((w) => T.songs[id].find.includes(w)));
    const artist = q.get("artist") ? foldArtist(q.get("artist")) : null;       // exactly this artist's songs (incl. duets)
    if (artist) ids = ids.filter((id) => t2kWho(T.songs[id].a).includes(artist));
    const SIZE = 100, pages = Math.max(1, Math.ceil(ids.length / SIZE));
    let page = intArg(q.get("page"), 0, 0, pages - 1);
    const focus = q.get("focus") !== null && q.get("focus") !== "" ? Number(q.get("focus")) : null;
    if (focus !== null && ids.includes(focus)) page = Math.floor(ids.indexOf(focus) / SIZE);
    const row = (id) => {
      const s = T.songs[id], pos = s.p[yi], was = ci >= 0 ? s.p[ci] : null;
      const mine = m && m.idTo.get(id), labels = t2kLabels(s, yi);
      if (outFrom !== null) {                                 // not in this edition: show where it was in the other
        return { id, pos: s.p[outFrom], out: true, outYear: T.years[outFrom], artist: s.a, title: s.t, released: s.y,
          move: { type: "out" }, labels, plays: mine ? mine.plays : 0, key: mine ? mine.top : null };
      }
      let move = null;
      if (ci >= 0 && ci !== yi) {
        if (was) move = { type: was > pos ? "up" : was < pos ? "down" : "same", n: Math.abs(was - pos), was };
        else if (ci < yi) move = { type: s.p.slice(0, ci).some(Boolean) ? "back" : "new" };   // not in the older edition
        else move = { type: "out" };                                                           // gone in the newer edition
      }
      return { id, pos, artist: s.a, title: s.t, released: s.y, move, labels, plays: mine ? mine.plays : 0, key: mine ? mine.top : null };
    };
    // Searching / one artist: also mention their songs that aren't in this edition (they're in other years).
    let elsewhere = [];
    if ((words.length || artist) && view === "all" && !label) {
      elsewhere = T.songs.filter((s) => !s.p[yi] && words.every((w) => s.find.includes(w)) && (!artist || t2kWho(s.a).includes(artist)))
        .sort((a, b) => Math.min(...a.p.filter(Boolean)) - Math.min(...b.p.filter(Boolean))).slice(0, 30)
        .map((s) => ({ ...t2kFacts(s.id), plays: m && m.idTo.get(s.id) ? m.idTo.get(s.id).plays : 0 }));
    }
    return {
      years: T.years, year: T.years[yi], cmp: ci >= 0 ? T.years[ci] : null, total: ids.length, page, pages, size: SIZE,
      focus, view, label, artist: q.get("artist") || null, items: ids.slice(page * SIZE, page * SIZE + SIZE).map(row), elsewhere,
      stats: t2kStats(yi, ci), labelCounts: yi > 0 ? t2kLabelCounts(yi) : null, prevYear: yi > 0 ? T.years[yi - 1] : null,
      matched: m ? [...T.byYear[yi]].filter((id) => id >= 0 && m.idTo.has(id)).length : 0,   // songs of this edition you played
    };
  }
  // Who a Top 2000 song counts for. A duet ("Queen & David Bowie") counts for each artist that also has songs
  // under their own name; a band name with "&" ("Simon & Garfunkel", "Earth, Wind & Fire") stays one artist.
  function t2kWho(a) {
    const T = T2K.data;
    if (!T.solo) T.solo = new Set(T.songs.map((s) => foldArtist(s.a)));
    const parts = [...new Set(artistParts(a))].filter((p) => T.solo.has(p));
    return parts.length >= 2 || (parts.length === 1 && parts[0] === foldArtist(a)) ? parts : [foldArtist(a)];
  }
  // Cards above the list: how many songs changed, the highest new entry, the biggest climber (all compared with
  // the analysis edition) and the artist with the most songs in this edition (duets count for both artists).
  function t2kStats(yi, ci) { return remember(`stats|${yi}|${ci}`, () => makeStats(yi, ci)); }
  function makeStats(yi, ci) {
    const T = T2K.data, inYear = [...T.byYear[yi]].filter((id) => id >= 0);
    const brief = (s, extra) => ({ id: s.id, title: s.t, artist: s.a, pos: s.p[yi], ...extra });
    const out = {};
    if (ci >= 0 && ci !== yi) {
      const fresh = inYear.filter((id) => !T.songs[id].p[ci]);      // already in position order
      out.changed = { in: fresh.length, out: [...T.byYear[ci]].filter((id) => id >= 0 && !T.songs[id].p[yi]).length };
      if (fresh.length) { const s = T.songs[fresh[0]]; out.entry = brief(s, { type: s.p.slice(0, Math.min(yi, ci)).some(Boolean) && ci < yi ? "back" : "new" }); }
      let best = null;
      for (const id of inYear) {
        const s = T.songs[id], was = s.p[ci];
        if (was && was - s.p[yi] > 0 && (!best || was - s.p[yi] > best.n)) best = brief(s, { n: was - s.p[yi], was });
      }
      out.climber = best;
    }
    const who = t2kWho;
    const count = (yIdx) => {                                   // artist -> { n, names }
      const c = new Map();
      for (const id of T.byYear[yIdx]) {
        if (id < 0) continue;
        const a = T.songs[id].a;
        for (const p of who(a)) {
          let e = c.get(p);
          if (!e) c.set(p, (e = { n: 0, names: new Map() }));
          e.n++;
          if (foldArtist(a) === p) e.names.set(a, (e.names.get(a) || 0) + 1);
        }
      }
      return c;
    };
    const now = count(yi);
    const [key, e] = [...now].sort((a, b) => b[1].n - a[1].n)[0];
    const name = [...e.names].sort((a, b) => b[1] - a[1])[0]?.[0] || key.replace(/\b\w/g, (ch) => ch.toUpperCase());
    out.artist = { name, songs: e.n, was: ci >= 0 && ci !== yi ? (count(ci).get(key)?.n || 0) : null };
    return out;
  }

  // /api/t2k/song?id=<id>: one Top 2000 song with all its positions and your plays.
  async function t2kSong(q) {
    const T = await loadT2k(), m = t2kMatch();
    const id = Number(q.get("id"));
    if (!T.songs[id]) fail("That song isn't in the Top 2000 lists.");
    const mine = m && m.idTo.get(id);
    return { ...t2kFacts(id), years: T.years, positions: T.songs[id].p, labels: T.years.map((_, i) => t2kLabels(T.songs[id], i)),
      plays: mine ? mine.plays : 0, key: mine ? mine.top : null };
  }
  // Every artist in the lists: key (folded name) -> { key, name, songs }. Duets count for both.
  function t2kArtists(T = T2K.data) {
    if (!T.artists) {
      T.artists = new Map();
      for (const s of T.songs) for (const k of t2kWho(s.a)) {
        let e = T.artists.get(k);
        if (!e) T.artists.set(k, (e = { key: k, songs: 0, names: new Map() }));
        e.songs++;
        if (foldArtist(s.a) === k) e.names.set(s.a, (e.names.get(s.a) || 0) + 1);
      }
      for (const e of T.artists.values()) e.name = [...e.names].sort((a, b) => b[1] - a[1])[0]?.[0] || e.key.replace(/\b\w/g, (c) => c.toUpperCase());
    }
    return T.artists;
  }
  // /api/t2k/suggest?q=...: artists and songs (over all editions) for the search box. Artists: every word in
  // the name, names starting with it first, then most Top 2000 songs. Songs: every word in title + artist.
  const t2kSuggest = async (q) => suggestIn(q.get("q"), await loadT2k());
  function suggestIn(text, T) {
    const words = fold(text || "").split(" ").filter(Boolean);
    if (!words.length) return { artists: [], songs: [] };
    t2kArtists(T);
    const qs = words.join(" ");
    const artists = [...T.artists.values()].filter((e) => words.every((w) => e.key.includes(w)))
      .sort((a, b) => (b.key.startsWith(qs) - a.key.startsWith(qs)) || b.songs - a.songs).slice(0, 6)
      .map((e) => ({ key: e.key, name: e.name, songs: e.songs }));
    const songs = T.songs.filter((s) => words.every((w) => s.find.includes(w)))
      .map((s) => ({ s, first: fold(s.t).startsWith(qs), best: Math.min(...s.p.filter(Boolean)) }))
      .sort((a, b) => b.first - a.first || a.best - b.best).slice(0, 8)
      .map(({ s, best }) => ({ id: s.id, title: s.t, artist: s.a, best }));
    return { artists, songs };
  }

  // ------------------------------------------------------------------ voters: a circle per name
  const PALETTE = ["#d51007", "#2f6fdf", "#1a9e48", "#e8a317", "#8e44ad", "#16a3a3", "#e0567a", "#6b8e23",
    "#c0662b", "#4a5bd4", "#b03aa0", "#2c8c6c", "#a07a10", "#5d6d7e", "#d14f2a", "#3b9bd9"];
  // Two letters per person, different for everyone: "Anne-Fleur" -> "AF", "Karel" -> "Ka", else a later letter.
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

  // Your own list from vote lists, in the same shape as the Top 2000 (data()), so a page can show either one.
  // { name, people, lists: [{ who, year, tracks: [[artist, title, free, Spotify id, cover, not in the Top 2000 (looked at by hand)], …] }] } (the last four may be left out; people: Engine.people(names)): one vote per song per list. The edition of a year counts all
  // votes up to and including that year. Most votes first; equal votes like ballot() in top2000-tools/page/shares.js: the order of
  // that year's Top 2000, then the best position ever, then the title.
  // more: lists of other years that only count for that person's own numbers (Wrapped, on Friends2000), never for this list. They come back
  // as `more`: name -> Map(song id -> years), with the songs that aren't in the list in `extra` (their ids go on after songs).
  function ownList({ name, people, lists, more = [] }) {
    const R = T2K.data, ix = t2kIndex(), years = [...new Set(lists.map((l) => l.year))].sort((a, b) => a - b), byKey = new Map();
    for (const l of lists) {
      const seen = new Set();
      for (const [a, t, , track, cover, no] of l.tracks) {
        const hit = no ? null : findTyped(ix, a, t), key = hit ? hit.id : foldArtist(a) + "|" + titleKeys(t)[0];
        if (seen.has(key)) continue;
        seen.add(key);
        if (!byKey.has(key)) byKey.set(key, { a: hit ? hit.a : a, t: hit ? hit.t : t, y: hit ? hit.y : null, real: hit, votes: years.map(() => 0), by: new Map() });
        if (track) byKey.get(key).spotify ||= [track, cover];
        years.forEach((y, yi) => { if (l.year <= y) byKey.get(key).votes[yi]++; });
        const by = byKey.get(key).by;
        by.has(l.who) ? by.get(l.who).push(l.year) : by.set(l.who, [l.year]);
      }
    }
    const apart = new Map(), own = new Map(), keys = [...byKey.keys()];
    for (const l of more) {
      const mine = own.get(l.who) || own.set(l.who, new Map()).get(l.who), seen = new Set();
      for (const [a, t, , track, cover, no] of l.tracks) {
        const hit = no ? null : findTyped(ix, a, t), key = hit ? hit.id : foldArtist(a) + "|" + titleKeys(t)[0];
        if (seen.has(key)) continue;
        seen.add(key);
        if (!byKey.has(key) && !apart.has(key)) apart.set(key, { a: hit ? hit.a : a, t: hit ? hit.t : t, y: hit ? hit.y : null, real: hit });
        if (track) (byKey.get(key) || apart.get(key)).spotify ||= [track, cover];
        mine.has(key) ? mine.get(key).push(l.year) : mine.set(key, [l.year]);
      }
    }
    const idOf = new Map([...keys, ...apart.keys()].map((k, i) => [k, i]));
    const extra = [...apart.values()].map((s, i) => ({ ...s, id: keys.length + i, p: years.map(() => 0), by: [] }));
    const songs = [...byKey.values()].map((s, id) => ({ id, a: s.a, t: s.t, y: s.y, p: years.map(() => 0), find: fold(s.t + " " + s.a), votes: s.votes, real: s.real, by: s.by, spotify: s.spotify }));
    const byYear = years.map((y, yi) => {
      const ri = R.years.findLastIndex((x) => x <= y), now = (s) => (s.real ? s.real.p[ri] || 1e5 : 1e6), best = (s) => (s.real ? Math.min(...s.real.p.filter(Boolean)) : 1e6);
      const list = songs.filter((s) => s.votes[yi]).sort((a, b) => b.votes[yi] - a.votes[yi] || now(a) - now(b) || best(a) - best(b) || a.t.localeCompare(b.t));
      list.forEach((s, i) => (s.p[yi] = i + 1));
      return list.map((s) => s.id);
    });
    const size = Math.max(...byYear.map((l) => l.length));
    // Per song who voted: [{ name, initials, color, years }], over all lists; most votes first. voters: the same by Top 2000 song id.
    for (const s of songs) {
      s.by = people.filter((p) => s.by.has(p.name)).map((p) => ({ ...p, years: s.by.get(p.name).sort((a, b) => a - b) }))
        .sort((a, b) => b.years.length - a.years.length);
    }
    const voters = new Map(songs.filter((s) => s.real).map((s) => [s.real.id, s.by]));
    return { name, size, jump: Math.round(size / 8), years, songs, byYear, voters, people, hours: {}, extra,
      more: new Map([...own].map(([who, m]) => [who, new Map([...m].map(([k, ys]) => [idOf.get(k), ys]))])) };
  }

  // data/top2000_stats.json: NPO's top 10 per municipality and per age group, per edition, with the song ids of
  // top2000.json (made with tools/top2000_stats.py). Only fetched when something asks for it.
  let statsLoading = null;
  function loadStats() {
    if (!statsLoading) {
      statsLoading = fetch(new URL("data/top2000_stats.json", location.href.replace(/[#?].*$/, "")))
        .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
        .catch((e) => { statsLoading = null; throw new Error("Couldn't load the Top 2000 statistics (" + e.message + ")."); });
    }
    return statsLoading;
  }
  // /api/t2k/stats?year=<edition, default the latest with statistics> and one of:
  //   (nothing)     what there is: { years, places: [{ name, province }], ages: [label], missing: [place] }
  //   place=<name>  that municipality's top 10: pct = % of its voters who chose the song; men / women / other = who they are (%)
  //   age=<label>   that age group's top 10 (pct only), e.g. "51 - 55"
  //   id=<song id>  every municipality and age group with this song in its top 10
  async function npoStats(q) {
    const [T, S] = await Promise.all([loadT2k(), loadStats()]);
    const years = Object.keys(S.editions).map(Number).sort((a, b) => a - b);
    const year = Number(q.get("year")) || years[years.length - 1], ed = S.editions[year];
    if (!ed) fail(`There are no statistics for the Top 2000 of ${year}.`);
    const yi = T.years.indexOf(year);
    const nums = ([, pct, men, women, other]) => (men === undefined ? { pct } : { pct, men, women, other });
    const row = (r, i) => {                                    // latest = its place in the real list of that year
      const s = T.songs[r[0]], x = s ? [s.a, s.t] : S.extra[-1 - r[0]];
      return { pos: i + 1, id: s ? s.id : null, artist: x[0], title: x[1], latest: (s && s.p[yi]) || null, ...nums(r) };
    };
    if (q.get("place")) {
      const want = fold(q.get("place")), p = ed.places.find((x) => fold(x[0]) === want);
      if (!p) fail(`No statistics for "${q.get("place")}" in ${year}.`);
      return { year, name: p[0], province: p[1], items: p[2].map(row) };
    }
    if (q.get("age")) {
      const a = ed.ages.find((x) => x[0] === q.get("age"));
      if (!a) fail(`No statistics for age group "${q.get("age")}" in ${year}.`);
      return { year, name: a[0], items: a[1].map(row) };
    }
    if (q.get("id")) {
      const id = Number(q.get("id"));
      if (!T.songs[id]) fail("That song isn't in the Top 2000 lists.");
      const at = (rows) => { const i = rows.findIndex((r) => r[0] === id); return i < 0 ? null : { pos: i + 1, ...nums(rows[i]) }; };
      return { year, ...t2kFacts(id),
        places: ed.places.map((p) => ({ name: p[0], province: p[1], ...at(p[2]) })).filter((x) => x.pos),
        ages: ed.ages.map((a) => ({ name: a[0], ...at(a[1]) })).filter((x) => x.pos) };
    }
    return { year, years, source: S.source, places: ed.places.map(([name, province]) => ({ name, province })), ages: ed.ages.map((a) => a[0]), missing: ed.missing };
  }

  // data/top2000_artists.json: where the artists of the Top 2000 come from (made with top2000-tools/artist_origins.py).
  // by = an artist as the list spells it -> its artists (a duet has more). Only fetched when something asks for it.
  let originsLoading = null, origin = null;                     // origin: once it's there
  function loadOrigins() {
    originsLoading ||= fetch(new URL("data/top2000_artists.json", location.href.replace(/[#?].*$/, "")))
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => {
        const artists = d.artists.map(([name, person, country, place, placeCountry, lat, lon, how, mbid]) => ({ name, person: !!person, country, place, placeCountry, lat, lon, how, mbid }));
        const by = new Map(Object.entries(d.by).map(([a, ids]) => [fold(a), ids.map((i) => artists[i])])), one = new Map();
        for (const [a, list] of by) if (list.length === 1) one.set(a.replace(/^the /, ""), list);
        for (const a of artists) if (!one.has(foldArtist(a.name))) one.set(foldArtist(a.name), [a]);
        return (origin = { source: d.source, countries: d.countries, artists, by, one });      // one: without "the", for the separate artists of a duet the list doesn't have
      })
      .catch((e) => { originsLoading = null; throw new Error("Couldn't load where the artists come from (" + e.message + ")."); });
    return originsLoading;
  }
  // The countries an artist belongs to, each once: two for a duet across a border. Empty: not known (an artist who was never in the Top 2000), or not loaded yet.
  function countries(a) {
    const who = !origin ? [] : origin.by.get(fold(a)) || origin.one.get(foldArtist(a)) || artistParts(a).flatMap((p) => origin.one.get(p) || []);
    return [...new Set(who.map((x) => x.country).filter(Boolean))];
  }
  // /api/t2k/origins, one of:
  //   (nothing)     everybody: { source, countries, artists: [{ name, person, country, place, placeCountry, lat, lon, how, mbid, songs: [id] }] }
  //   country=NL    only the artists of that country      artist=<name> or id=<song id>   only who that is: { countries, artists }
  // countries: { NL: ["Nederland", "Netherlands"] }, the Dutch and the English name of every code. country = where the act belongs, placeCountry = where the place is (Freddie Mercury: GB, born in TZ). how: "formed" (band),
  // "born" (person) or "based" (all that's known). What isn't known is null.
  async function origins(q) {
    const [T, O] = await Promise.all([loadT2k(), loadOrigins()]);
    const one = q.get("id") ? T.songs[Number(q.get("id"))]?.a : q.get("artist");
    if (q.get("id") && !one) fail("That song isn't in the Top 2000 lists.");
    if (one) return { countries: O.countries, artists: O.by.get(fold(one)) || [] };
    const songs = new Map();
    for (const s of T.songs) for (const a of O.by.get(fold(s.a)) || []) (songs.get(a) || songs.set(a, []).get(a)).push(s.id);
    const want = q.get("country")?.toUpperCase();
    return { source: O.source, countries: O.countries, artists: O.artists.filter((a) => !want || a.country === want).map((a) => ({ ...a, songs: songs.get(a) || [] })) };
  }

  window.Engine.t2k = {
    ready: () => loadT2k().catch((e) => { console.warn(e.message); return null; }),   // fine without the lists
    ofSong: (key) => { const m = t2kMatch(); const id = m && m.keyToId.get(key); return id === undefined ? null : t2kFacts(id); },
    ofArtist: (artist) => (T2K.data ? t2kOfArtist(artist) : null),
    pair,                                                      // (artist, title) -> { t2k, key, plays }
    near,                                                      // (a, b) -> a typing slip apart? Folded names
    labels: t2kLabels,                                         // (song from data(), edition index) -> ["record", …]
    own: ownList,                                              // vote lists -> the same shape as data(); labels, artists and suggest take it as last argument
    suggest: suggestIn,                                        // (text, list) -> { artists, songs }
    who: t2kWho, artists: t2kArtists,                          // "Queen & David Bowie" -> ["queen", "david bowie"]; key -> { name, songs }
    countries, origins: () => loadOrigins().catch((e) => { console.warn(e.message); return null; }),      // countries(artist) -> ["GB"], once origins() is there
    data: () => T2K.data,                                      // { years, songs: [{ a, t, y, p: [position per edition] }] } once loaded
  };
  window.Engine.people = peopleOf;
  window.Engine.route("t2k/list", t2kList);
  window.Engine.route("t2k/song", t2kSong);
  window.Engine.route("t2k/suggest", t2kSuggest);
  window.Engine.route("t2k/stats", npoStats);
  window.Engine.route("t2k/origins", origins);
})();