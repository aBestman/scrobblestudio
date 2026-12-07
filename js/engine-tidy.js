// Scrobble Studio engine add-on: tidy scrobbles. Last.fm keeps every song, album and artist exactly as the player
// sent it, so one song can show up as "Go Your Own Way", "Go Your Own Way - 2004 Remaster" and on a "14 Jaar Top
// 2000" compilation. When the scrobbles are loaded, each one gets one name per song, album and artist. Your stored
// scrobbles are never changed (switch it off in Settings to see them as they are).
// Only safe cases: the same recording under another label. Live, acoustic, demo, remix and other versions stay apart.
//   Songs   "Title - 2011 Remaster", "Title (Radio Edit)", "Title - Explicit Version", "Title (feat. X)" -> "Title";
//           spelling differences only in capitals, accents or [ ] vs ( ) are one song.
//   Artists "A feat. B" -> A; "A, B" -> A when A is also in your scrobbles on their own (not "Earth, Wind & Fire",
//           "Albert Hammond, Jr."); "&" is never split (Simon & Garfunkel). Capitals / accents: one spelling.
//   Albums  "Album (Deluxe Edition)", "Album (2007 Remaster)" -> "Album". A song played from its single, without an
//           album, or from a compilation ("Greatest Hits", "14 Jaar Top 2000") goes to the artist's own album with
//           that song, when there is one. Live albums, soundtracks and TV shows (Beste Zangers) are left alone.
// The most played spelling becomes the name. Routes: tidy/report
(() => {
  const Engine = window.Engine;
  const enabled = () => { try { return localStorage.getItem("ss-tidy") !== "0"; } catch { return true; } };

  // Compare names: no capitals, accents or double spaces; [ ] = ( ); curly quotes = straight.
  const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[’‘´`]/g, "'").replace(/\[/g, "(").replace(/\]/g, ")").replace(/\s+/g, " ").trim();
  // Peel trailing " - label" / "(label)" / "[label]" parts off while every part is one that `same` accepts.
  function peel(name, same) {
    let base = String(name || "").trim();
    for (;;) {
      const m = base.match(/^(.*\S)\s+[-–]\s+([^-–]+)$/) || base.match(/^(.*\S)\s*[([]([^()[\]]+)[)\]]$/);
      if (!m || !m[2].trim().split(/\s*;\s*/).every((x) => same.test(x))) return base;
      base = m[1].trim();
    }
  }
  // Song labels that mean "the same recording".
  const SAME_SONG = new RegExp([
    /^(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?re-?master(?:ed)?(?:\s+(?:\d{4}|version|edition|album version|for digital))*$/,
    /^(?:digital(?:ly)?\s+)?re-?master(?:ed)?\s+\d{4}(?:\s+version)?$/,
    /^(?:\d{4}\s+)?(?:radio|single|album|original|lp|clean|explicit|dirty|uncensored|censored)(?:\s+(?:edit|version|mix|cut))?$/,
    /^(?:mono|stereo)(?:\s+(?:version|mix))?$/, /^(?:edit|explicit|single)$/,
    /^(?:feat\.?|ft\.?|featuring)\s.+$/, /^with\s(?!strings|orchestra|choir|band).+$/,
    /^from\s.*(?:["“”']|soundtrack|series|film|movie|motion picture|musical|netflix)/,
  ].map((r) => r.source).join("|"), "i");
  // Album labels that mean "the same album".
  const SAME_ALBUM = new RegExp([
    /^(?:\d{4}\s+)?(?:(?:super|special|extended)\s+)?(?:deluxe|expanded|re-?master(?:ed)?|special|(?:\d+(?:th|st|nd|rd)\s+)?anniversary|bonus tracks?|collector'?s|legacy|definitive|limited|tour|standard|explicit|clean)(?:\s+(?:deluxe|expanded|definitive|special|edition|version|re-?master(?:ed)?|\d{4}))*$/,
    /^re-?master(?:ed)?\s+\d{4}$/, /^(?:single|ep)$/,
  ].map((r) => r.source).join("|"), "i");
  const COMPILATION = /top ?\d{2,4}\b|\bhits\b|\bsingles\b|\b(?:dance|music|zomer|summer|party)\b.*\b(?:19|20)\d{2}\b|best of|het beste|greatest|collection|essential|anthology|now that|various|\bjaar\b|#\s?\d|ultimate|verzamel|radio ?\d+|qmusic|compilation|soundtrack|motion picture|\bost\b|original score/i;
  const LEAVE = /\blive\b|beste zangers|unplugged|acoustic|sessions?\b|soundtrack|motion picture|\bost\b|original score|remix|rework|\bmixes\b|minimix|megamix/i;
  const NOT_A_SPLIT = /^(?:jr\.?|sr\.?|inc\.?|ii|iii|iv|yeah\??)$/i;

  // UTF-8 read as Latin-1 ("Ã¨" for "è"): read it again as UTF-8; anything that isn't exactly that stays as it is.
  const utf8 = new TextDecoder("utf-8", { fatal: true });
  const mendMemo = new Map();
  function mended(s) {
    if (!s || !/[ÃÂ][\u0080-¿]/.test(s)) return s;
    let m = mendMemo.get(s);
    if (m === undefined) {
      m = s;
      if ([...s].every((c) => c.charCodeAt(0) < 256)) {
        try { m = utf8.decode(Uint8Array.from([...s].map((c) => c.charCodeAt(0)))); } catch {}
      }
      mendMemo.set(s, m);
    }
    return m;
  }

  // Most played spelling per group: Map(group -> Map(spelling -> plays)) -> Map(group -> spelling).
  const add = (m, g, name, n = 1) => { let e = m.get(g); if (!e) m.set(g, (e = new Map())); e.set(name, (e.get(name) || 0) + n); };
  const winners = (m) => new Map([...m].map(([g, e]) => [g, [...e].sort((a, b) => b[1] - a[1])[0][0]]));

  const report = { on: false, rows: 0, changed: 0, artists: [], songs: [], albums: [], moved: [], counts: {} };
  function apply(rows) {
    Object.assign(report, { on: enabled(), rows: rows.length, changed: 0, artists: [], songs: [], albums: [], moved: [], counts: {} });
    if (!report.on || !rows.length) return;

    // 0. Text that was saved with the wrong character set somewhere along the way: "HÃ¨ze" -> "Hèze".
    for (const r of rows) {
      const a = mended(r.artist), t = mended(r.track), al = r.album ? mended(r.album) : r.album;
      if (a === r.artist && t === r.track && al === r.album) continue;
      r.artist = a; r.track = t; r.album = al;
      r.key = a.trim().toLowerCase() + "\x1f" + t.trim().toLowerCase();
      report.changed++;
    }

    // 1. Artists. Credits as played, how often, then the main artist of a collaboration.
    const credit = new Map();
    for (const r of rows) credit.set(r.artist, (credit.get(r.artist) || 0) + 1);
    const alone = new Set([...credit.keys()].map(fold));
    const mainArtist = new Map();
    for (const a of credit.keys()) {
      let main = a;
      const ft = a.match(/^(.+?)\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i);
      if (ft) main = ft[1].trim();
      else if (a.includes(",")) {
        const parts = a.split(/\s*,\s*/);
        if (!parts.some((p) => NOT_A_SPLIT.test(p)) && parts[0] && alone.has(fold(parts[0]))) main = parts[0];
      }
      mainArtist.set(a, main);
    }
    const artistSpell = new Map();
    for (const [a, n] of credit) add(artistSpell, fold(mainArtist.get(a)), mainArtist.get(a), n);
    const artistName = winners(artistSpell);
    const artistOf = (a) => artistName.get(fold(mainArtist.get(a)));

    // 2. Songs and album names: one spelling per artist + song / artist + album.
    const songSpell = new Map(), albumSpell = new Map();
    const songBase = new Map(), albumBase = new Map();          // memo: raw name -> base name
    const sBase = (t) => { let b = songBase.get(t); if (b === undefined) songBase.set(t, (b = peel(t, SAME_SONG) || t)); return b; };
    const aBase = (t) => { let b = albumBase.get(t); if (b === undefined) albumBase.set(t, (b = peel(t, SAME_ALBUM).replace(/\s+EP$/i, "") || t)); return b; };
    for (const r of rows) {
      const fa = fold(artistOf(r.artist));
      add(songSpell, fa + "\x1f" + fold(sBase(r.track)), sBase(r.track));
      if (r.album) add(albumSpell, fa + "\x1f" + fold(aBase(r.album)), aBase(r.album));
    }
    const songName = winners(songSpell), albumName = winners(albumSpell);

    // 3. Which album each song belongs to: the most played "own" album (not a single, compilation or live album).
    const tidy = (r) => {
      const artist = artistOf(r.artist), fa = fold(artist);
      const track = songName.get(fa + "\x1f" + fold(sBase(r.track)));
      const album = r.album ? albumName.get(fa + "\x1f" + fold(aBase(r.album))) : "";
      return { artist, track, album, fa, song: fa + "\x1f" + fold(track), single: /[-–(]\s*single\)?\s*$/i.test(r.album || "") };
    };
    const memo = new Map();
    const tidyOf = (r) => { const k = r.artist + "\x1f" + r.album + "\x1f" + r.track; let t = memo.get(k); if (!t) memo.set(k, (t = tidy(r))); return t; };
    // Per album: its songs (a title track isn't a single: "Paranoid" on Paranoid) and, per album name, its artists
    // (a name shared by 4+ artists is a compilation or playlist, like "14 Jaar Top 2000").
    const albumSongs = new Map(), nameArtists = new Map();
    for (const r of rows) {
      const t = tidyOf(r);
      if (!t.album) continue;
      const k = t.fa + "\x1f" + fold(t.album);
      if (!albumSongs.has(k)) albumSongs.set(k, new Set());
      albumSongs.get(k).add(t.song);
      if (!nameArtists.has(fold(t.album))) nameArtists.set(fold(t.album), new Set());
      nameArtists.get(fold(t.album)).add(t.fa);
    }
    const isSingle = (t) => !t.album || ((t.single || fold(sBase(t.album)) === fold(t.track)) && albumSongs.get(t.fa + "\x1f" + fold(t.album)).size <= 2);
    const isCompilation = (album) => COMPILATION.test(album) || nameArtists.get(fold(album))?.size >= 4;
    const ownAlbums = new Map();
    for (const r of rows) {
      const t = tidyOf(r);
      if (!isSingle(t) && !isCompilation(t.album) && !LEAVE.test(t.album)) add(ownAlbums, t.song, t.album);
    }
    const homeAlbum = winners(ownAlbums);

    // 4. Write the tidy names on every scrobble; keep a few examples per kind for Settings.
    const ex = { artists: new Map(), songs: new Map(), albums: new Map(), moved: new Map() };
    const note = (m, from, to) => { if (from !== to) add(m, from + "\x1e" + to, from); };
    for (const r of rows) {
      const t = tidyOf(r);
      let album = t.album;
      const home = homeAlbum.get(t.song);
      if (home && album !== home && !LEAVE.test(album) && (isSingle(t) || isCompilation(album))) {
        note(ex.moved, `${t.track}: ${r.album || "(no album)"}`, home);
        album = home;
      } else if (r.album) note(ex.albums, r.album, album);
      note(ex.artists, r.artist, t.artist);
      if (r.track !== t.track) note(ex.songs, `${t.artist}: ${r.track}`, t.track);
      if (r.artist !== t.artist || r.track !== t.track || r.album !== album) {
        report.changed++;
        r.artist = t.artist; r.track = t.track; r.album = album;
        r.key = t.artist.trim().toLowerCase() + "\x1f" + t.track.trim().toLowerCase();
      }
    }
    for (const kind of ["artists", "songs", "albums", "moved"]) {
      const list = [...ex[kind]].map(([k, m]) => { const [from, to] = k.split("\x1e"); return { from, to, plays: [...m.values()][0] }; });
      report.counts[kind] = list.length;
      report[kind] = list.sort((a, b) => b.plays - a.plays).slice(0, 200);
    }
  }

  Engine.tidy = { apply, report };
  Engine.route("tidy/report", () => ({ ...report }));
})();
