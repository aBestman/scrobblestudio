// Scrobble Studio engine add-on: the data library. Extra facts about every artist, song and album you played,
// from Last.fm (with your own API key): tags (genres), cover art, duration, Last.fm listeners/plays, artist bio
// and similar artists, MusicBrainz ids where Last.fm has them.
// It fills itself in the background while the app is open: most played first, about 4 requests per second,
// pausing when Last.fm asks to slow down. Stored in this browser (IndexedDB "library"), apart from your
// scrobbles, so a Full reload doesn't touch it. Pause / resume in Settings.
// Routes: library/status · library/start · library/pause · library/item?kind=song|album|artist&key=<id>
(() => {
  const Engine = window.Engine;
  const LASTFM = "https://ws.audioscrobbler.com/2.0/";
  const KINDS = ["artist", "album", "song"];
  const METHOD = { artist: "artist.getInfo", album: "album.getInfo", song: "track.getInfo" };
  const GAP_MS = 230;                                         // a request at most every 230 ms: ≈4.3 a second (Last.fm allows 5)
  const RETRY_MISSING_DAYS = 60;                              // "not on Last.fm" is checked again after this
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ------------------------------------------------------------------ storage: { artist: {key: rec}, album: {…}, song: {…} }
  let lib = null, dirty = false, lastSave = 0, version = 0;      // version: +1 for every new record
  // A tab that isn't filling the library itself reads it again now and then: another tab (or the installed app)
  // may be the one filling it. force: read it now.
  let loadedAt = 0;
  async function load(force) {
    if (!lib || force || (!state.running && Date.now() - loadedAt > 15000)) {
      const saved = await Engine.db.get("library");
      lib = saved && saved.v === 1 ? saved : { v: 1, artist: {}, album: {}, song: {} };
      loadedAt = Date.now(); version++;
    }
    return lib;
  }
  async function save(force) {
    if (!dirty || (!force && Date.now() - lastSave < 20000)) return;
    dirty = false; lastSave = Date.now();
    await Engine.db.set("library", lib);
  }

  // ------------------------------------------------------------------ cleaning what Last.fm sends
  // Tags are added by listeners: keep the genres, drop years, the artist's or song's own name, and noise.
  const NOISE = /^(seen live|favou?rites?|favou?rite songs?|my favou?rites?|love|loved|awesome|amazing|beautiful|best|cool|great|good|albums i own|spotify|check out|under \d+ listeners)$/;
  const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  function cleanTags(raw, ...names) {
    let t = raw?.tag || [];
    if (!Array.isArray(t)) t = [t];
    const own = new Set(names.map(fold).filter(Boolean));
    return [...new Set(t.map((x) => String(x.name || "").trim().toLowerCase()))]
      .filter((n) => n && n.length <= 30 && !/^\d{4}$/.test(n) && !NOISE.test(n) && !/\b(fm|radio)\b/.test(n) && !own.has(fold(n)))
      .slice(0, 6);
  }
  // Images: keep only the code ("<hash>.jpg"); every size can be made from it. Last.fm's grey placeholders
  // (a music note for songs, a star for artists) are dropped.
  const PLACEHOLDERS = new Set(["2a96cbd8b46e442fc41c2b86b821562f", "4128a6eb29f94943c9d206c08e625904", "c6f59c1e5e7240a4c0d427abd71f3dbb"]);
  function imageCode(images) {
    const list = Array.isArray(images) ? images : [];
    const url = (list.find((i) => i.size === "extralarge") || list[list.length - 1] || {})["#text"] || "";
    const m = url.match(/\/([0-9a-f]{32})\.(\w+)$/);
    return m && !PLACEHOLDERS.has(m[1]) ? `${m[1]}.${m[2]}` : null;
  }
  const imageUrl = (code, size = "300x300") => (code ? `https://lastfm.freetls.fastly.net/i/u/${size}/${code}` : null);
  const num = (v) => (v === undefined || v === null || v === "" ? null : Number(v));
  const text = (html) => String(html || "").replace(/<a [^>]*>Read more on Last\.fm<\/a>\.?/i, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

  function toRecord(kind, item, body) {
    const now = Date.now();
    if (kind === "song") {
      const t = body.track;
      return { t: now, ok: true, tags: cleanTags(t.toptags, item.artist, item.track),
        dur: t.duration && Number(t.duration) ? Math.round(Number(t.duration) / 1000) : null,
        listeners: num(t.listeners), plays: num(t.playcount), mbid: t.mbid || null,
        album: t.album?.title || null, img: imageCode(t.album?.image), url: t.url || null };
    }
    if (kind === "album") {
      const a = body.album;
      let tracks = a.tracks?.track || [];
      if (!Array.isArray(tracks)) tracks = [tracks];
      return { t: now, ok: true, tags: cleanTags(a.tags, item.artist, item.album), img: imageCode(a.image),
        listeners: num(a.listeners), plays: num(a.playcount), mbid: a.mbid || null, tracks: tracks.length || null, url: a.url || null };
    }
    const a = body.artist;
    let similar = a.similar?.artist || [];
    if (!Array.isArray(similar)) similar = [similar];
    return { t: now, ok: true, tags: cleanTags(a.tags, item.artist), bio: text(a.bio?.summary).slice(0, 600) || null,
      listeners: num(a.stats?.listeners), plays: num(a.stats?.playcount), mbid: a.mbid || null,
      similar: similar.map((s) => s.name).slice(0, 6), url: a.url || null };
  }

  // ------------------------------------------------------------------ the queue
  const state = { running: false, paused: false, error: null, current: null, doneThisRun: 0, startedAt: 0, idleUntil: 0 };
  try { state.paused = localStorage.getItem("ss-lib-paused") === "1"; } catch {}
  const isDone = (kind, key) => {
    const r = lib[kind][key];
    return r && (r.ok || Date.now() - r.t < RETRY_MISSING_DAYS * 86400000);
  };
  // Everything still to fetch, most played first (artists, albums and songs mixed by their play counts).
  function todo() {
    const jobs = [];
    for (const kind of KINDS) for (const it of Engine.items(kind)) if (!isDone(kind, it.key)) jobs.push({ kind, it });
    return jobs.sort((a, b) => b.it.plays - a.it.plays);
  }
  function params(kind, it) {
    if (kind === "artist") return { artist: it.artist };
    if (kind === "album") return { artist: it.artist, album: it.album };
    return { artist: it.artist, track: it.track };
  }
  async function fetchOne(kind, it) {
    const { lastfm_api_key } = Engine.lastfmCreds();
    const p = new URLSearchParams({ method: METHOD[kind], api_key: lastfm_api_key, format: "json", autocorrect: 1, ...params(kind, it) });
    const r = await fetch(LASTFM + "?" + p);
    const body = await r.json().catch(() => ({}));
    if (body.error === 6) return { t: Date.now(), ok: false };            // not on Last.fm
    if (body.error === 29) { const e = new Error("Last.fm asked to slow down"); e.slow = true; throw e; }
    if (body.error === 10 || body.error === 26) { const e = new Error("Your Last.fm API key isn't accepted"); e.stop = true; throw e; }
    if (body.error) throw new Error(`Last.fm error ${body.error}: ${body.message || ""}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return toRecord(kind, it, body);
  }
  // Only one tab / window fills the library at a time (a browser lock): two at once would go over Last.fm's
  // limit and overwrite each other's progress. The others just show it.
  async function run() {
    if (state.running || state.paused || !Engine.hasLastfm()) return;
    if (!navigator.locks) return fill();
    return navigator.locks.request("ss-library-fill", { ifAvailable: true }, async (lock) => {
      state.elsewhere = !lock;
      if (lock) await fill();
    });
  }
  async function fill() {
    state.running = true; state.error = null; state.doneThisRun = 0; state.startedAt = Date.now();
    try {
      await Engine.ensureData();
      await load(true);                                                     // start from what's stored now
      let jobs = todo(), fails = 0, lastStart = 0;
      // (Pause in Settings may come from another tab: it's saved, so look there too.)
      const paused = () => { try { if (localStorage.getItem("ss-lib-paused") === "1") state.paused = true; } catch {} return state.paused; };
      while (!paused() && jobs.length) {
        const { kind, it } = jobs.shift();
        if (isDone(kind, it.key)) continue;
        state.current = { kind, name: it.name, artist: it.artist };
        await sleep(Math.max(0, lastStart + GAP_MS - Date.now()));   // pace by start time, not after the answer
        lastStart = Date.now();
        try {
          lib[kind][it.key] = await fetchOne(kind, it);
          dirty = true; version++; state.doneThisRun++; fails = 0;
          await save(false);
        } catch (e) {
          if (e.stop) { state.error = e.message; break; }
          state.error = e.message;
          jobs.push({ kind, it });                                          // try it again later
          if (++fails >= 20) break;                                         // offline or Last.fm down: stop for now
          await sleep(e.slow ? 30000 : 3000 * Math.min(fails, 5));
        }
        if (!jobs.length) jobs = todo();                                    // new scrobbles came in meanwhile
      }
    } finally {
      state.running = false; state.current = null;
      await save(true).catch(() => {});
    }
  }
  function status() {
    const out = { running: state.running, paused: state.paused, error: state.error, current: state.current, elsewhere: !!state.elsewhere,
      hasKey: Engine.hasLastfm(), kinds: {} };
    if (!lib || !Engine.E.rows) return out;
    let left = 0;
    for (const kind of KINDS) {
      const items = Engine.items(kind);
      let done = 0, found = 0;
      for (const it of items) { const r = lib[kind][it.key]; if (r) { done++; if (r.ok) found++; } }
      out.kinds[kind] = { total: items.length, done, found };
      left += items.length - done;
    }
    out.left = left;
    out.etaMinutes = Math.ceil((left * (GAP_MS + 10)) / 60000);             // one request per GAP_MS
    return out;
  }

  // ------------------------------------------------------------------ answers for the pages
  // One item with everything we know. Songs borrow tags from their album, then their artist, when Last.fm
  // has none for the song itself; and the album's cover when the song came without one.
  function item(kind, key) {
    if (!lib) return null;
    const rec = lib[kind][key] || null;
    const out = { kind, key, fetched: !!rec, found: !!(rec && rec.ok), ...(rec && rec.ok ? rec : {}) };
    const it = Engine.items(kind).find((x) => x.key === key);
    const albumKey = it && it.album ? it.artist + "\x1f" + it.album : null;
    const albumRec = kind === "song" && albumKey ? lib.album[albumKey] : null;
    const artistRec = kind !== "artist" && it ? lib.artist[it.artist] : null;
    out.tagsFrom = out.tags && out.tags.length ? kind : null;
    if (!out.tagsFrom && albumRec?.tags?.length) { out.tags = albumRec.tags; out.tagsFrom = "album"; }
    if (!out.tagsFrom && artistRec?.tags?.length) { out.tags = artistRec.tags; out.tagsFrom = "artist"; }
    if (kind === "song" && !out.img && albumRec?.img) out.img = albumRec.img;
    out.cover = imageUrl(out.img, "300x300");
    out.coverBig = imageUrl(out.img, "ar0");
    return out;
  }

  // Tags of every song you played at once (Map song key -> tags), with the same album -> artist fallback.
  // Rebuilt only when the library or your scrobbles changed, so playlists can use it freely.
  let tagIndex = { ver: -1, rows: null, map: null };
  function songTags() {
    if (!lib) return new Map();
    if (tagIndex.ver === version && tagIndex.rows === Engine.E.rows) return tagIndex.map;
    const map = new Map();
    for (const it of Engine.items("song")) {
      const own = lib.song[it.key]?.tags;
      const alb = it.album ? lib.album[it.artist + "\x1f" + it.album]?.tags : null;
      const art = lib.artist[it.artist]?.tags;
      const tags = own && own.length ? own : alb && alb.length ? alb : art && art.length ? art : null;
      if (tags) map.set(it.key, tags);
    }
    tagIndex = { ver: version, rows: Engine.E.rows, map };
    return map;
  }

  Engine.library = { item: (kind, key) => item(kind, key), imageUrl, songTags, ready: () => load() };
  Engine.route("library/status", async () => { await load(); return status(); });
  Engine.route("library/start", async () => {
    state.paused = false; try { localStorage.setItem("ss-lib-paused", "0"); } catch {}
    run().catch((e) => (state.error = e.message));
    await load(); return status();
  });
  Engine.route("library/pause", async () => {
    state.paused = true; try { localStorage.setItem("ss-lib-paused", "1"); } catch {}
    await load(); return status();
  });
  Engine.route("library/item", async (q) => { await load(); return item(q.get("kind") || "song", q.get("key") || ""); });

  // Start by itself a few seconds after the app opens (unless paused or there's no Last.fm key).
  setTimeout(() => { if (!state.paused) run().catch((e) => (state.error = e.message)); }, 4000);
})();
