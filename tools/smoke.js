// Smoke test: asks the engine every question the pages ask and checks the answers make sense.
// Run it on the app page (with data loaded), in the browser console:
//   await (await import("./tools/smoke.js")).run()
// It only reads; nothing is changed. Prints a table and returns { ok, failed }.
export async function run() {
  const results = [];
  const check = async (name, path, test) => {
    const t0 = performance.now();
    try {
      const d = await api(path);
      const why = test(d);
      results.push({ name, ms: Math.round(performance.now() - t0), ok: why === true, note: why === true ? "" : String(why) });
    } catch (e) {
      results.push({ name, ms: Math.round(performance.now() - t0), ok: false, note: e.message });
    }
  };
  const info = await api("/api/data/info");
  if (!info.scrobbles) return console.warn("No scrobbles on this device: import data first."), { ok: false };
  const view = "b=year&a=week";

  await check("overview", `/api/overview?${view}`, (d) => d.scrobbles.total >= d.scrobbles.added || "added > total");
  await check("timeline", "/api/timeline?by=month", (d) => d.labels.length === d.values.length && d.values.reduce((a, b) => a + b, 0) === info.scrobbles || "sum != scrobbles");
  await check("movers songs", `/api/movers?${view}&kind=track&n=100`, (d) => d.items.length > 0 && d.items.every((i, k) => k === 0 || i.plays <= d.items[k - 1].plays) || "not sorted");
  await check("movers artists", `/api/movers?${view}&kind=artist&n=100`, (d) => d.items.length > 0 || "empty");
  await check("movers albums", `/api/movers?${view}&kind=album&n=100`, (d) => d.items.length > 0 || "empty");
  await check("clock", `/api/clock?${view}`, (d) => !!d || "empty");
  await check("artists over time", "/api/artists-over-time?by=year&n=8", (d) => d.series.length > 0 || "empty");
  await check("recent", "/api/recent?limit=25", (d) => d.items.length === Math.min(25, info.scrobbles) || "wrong count");
  await check("top artists", "/api/top?kind=artist&limit=100", (d) => d.items.length > 0 && d.items[0].songs > 0 || "empty");
  const top = (await api("/api/movers?b=all&a=year&kind=track&n=1")).items[0];
  await check("song search", "/api/songsearch?q=" + encodeURIComponent(top.track) + "&kind=song", (d) => d.items.some((i) => i.key === top.id) || "top song not found");
  for (const kind of ["song", "artist"]) {
    const key = kind === "song" ? top.id : top.artist;
    await check(`deep dive ${kind}`, `/api/song?kind=${kind}&key=${encodeURIComponent(key)}`, (d) => (d.scrobbles > 0 && !!d.links?.song) || "no links");
    await check(`deep dive ${kind} rank`, `/api/songrank?kind=${kind}&key=${encodeURIComponent(key)}&range=all`, (d) => d.labels.length > 0 || "no labels");
    await check(`deep dive ${kind} ladder`, `/api/songladder?kind=${kind}&key=${encodeURIComponent(key)}&range=year`, (d) => d.frames.length > 0 || "no frames");
    await check(`deep dive ${kind} rings`, `/api/songrings?kind=${kind}&key=${encodeURIComponent(key)}&half=1`, (d) => d.labels.length === d.values.length || "length mismatch");
  }
  await check("bar race", "/api/barrace?kind=artist&n=10&step=month", (d) => d.frames ? d.frames.length > 0 : !!d || "empty");
  await check("playlist top", "/api/playlist?kind=top&limit=20", (d) => d.tracks.length === 20 || "not 20");
  await check("playlist obsession", "/api/playlist?kind=obsession&days=7&pct=5&min_plays=3&limit=10", (d) => d.tracks.every((t) => t.pct >= 5) || "pct below 5");
  await check("refresh status", "/api/refresh/status", (d) => "running" in d || "no state");
  // Top 2000 (only on the app page, where engine-top2000.js is loaded)
  if (window.Engine && window.Engine.t2k) {
    await check("t2k list", "/api/t2k/list?page=0", (d) => d.items.length === 100 && d.total === 2000 || `${d.items.length} items / ${d.total}`);
    await check("t2k positions 1-2000", "/api/t2k/list?page=19", (d) => d.items[99].pos === 2000 || "last isn't #2000");
    await check("t2k new = out", "/api/t2k/list?view=new", (d) => d.stats.changed.in === d.total || "count mismatch");
    await check("t2k label filter", "/api/t2k/list?label=record", (d) => d.items.every((i) => i.labels.includes("record")) || "wrong rows");
    await check("t2k artist", "/api/t2k/list?artist=Queen", (d) => d.items.every((i) => /queen/i.test(i.artist)) || "other artist");
    await check("t2k song", "/api/t2k/song?id=0", (d) => d.positions.length === d.years.length || "length mismatch");
    await check("t2k suggest", "/api/t2k/suggest?q=queen", (d) => d.artists[0]?.name === "Queen" || "Queen not first");
    // Statistics: complete, and still linked to the right songs (nearly every one is in that year's list).
    await check("t2k origins", "/api/t2k/origins", (d) => (d.artists.length > 2000 && d.artists.every((a) => a.songs.length && d.countries[a.country]) && d.artists.filter((a) => a.lat !== null).length > d.artists.length * .8) || "artists, songs or places missing");
    await check("t2k origins song", "/api/t2k/origins?id=0", (d) => (d.artists.length === 1 && d.artists[0].country === "GB") || "Queen should be British");
    const st = await api("/api/t2k/stats");
    await check("t2k stats", "/api/t2k/stats", (d) => (d.places.length > 300 && d.ages.length === 17) || "places / ages missing");
    await check("t2k stats place", "/api/t2k/stats?place=Hilversum", (d) => (d.items.length === 10 && d.items.every((i) => i.latest)) || "songs not in that year's list");
    for (const a of st.ages) await check(`t2k stats age ${a}`, "/api/t2k/stats?age=" + encodeURIComponent(a), (d) => (d.items.length === 10 && d.items.every((i) => i.latest)) || "songs not in that year's list");
    await check("t2k stats song", "/api/t2k/stats?id=0", (d) => (d.places.length > 300 && d.places.every((p) => p.pos <= 10)) || "Bohemian Rhapsody missing");
  }
  // Vote lists (Engine.t2k.own): a made-up one, so this keeps working for when a page here shows the lists of Friends2000.
  if (window.Engine?.t2k) {
    const T = window.Engine.t2k, a = T.data().songs[0], no = ["Nobody At All", "No Such Song"];
    const mine = T.own({ name: "Test", people: ["Ab", "Bo"].map((name) => ({ name, initials: name, color: "#888" })),
      lists: [{ who: "Ab", year: 2025, tracks: [[a.a, a.t], no] }, { who: "Bo", year: 2025, tracks: [[a.a.toLowerCase(), a.t]] }] });
    const ok = mine.size === 2 && mine.songs[mine.byYear[0][0]].real?.id === a.id && mine.songs[mine.byYear[0][0]].votes[0] === 2 && !mine.songs[mine.byYear[0][1]].real;
    results.push({ name: "t2k vote list", ms: 0, ok, note: ok ? "" : "made-up votes don't add up" });
  }
  // Data library (only reads what's stored; doesn't fetch anything)
  if (window.Engine && window.Engine.library) {
    await check("library status", "/api/library/status", (d) => ["artist", "album", "song"].every((k) => d.kinds[k] && d.kinds[k].done <= d.kinds[k].total) || "bad counts");
    await check("library item", "/api/library/item?kind=song&key=" + encodeURIComponent(top.id), (d) => d.kind === "song" && "fetched" in d || "bad shape");
    const g = await api("/api/tags");
    await check("genres", "/api/tags", (d) => Array.isArray(d.tags) && d.coverage >= 0 && d.coverage <= 100 || "bad shape");
    if (g.tags.length) {                                       // only when the library has genres
      const t = g.tags[0].name;
      await check("genre playlist", `/api/playlist?kind=genre&tags=${encodeURIComponent(t)}&limit=10`, (d) => d.tracks.length > 0 && d.tracks.every((x) => x.tags.includes(t)) || "song without that genre");
    }
  }
  // Tidy names (engine-tidy.js): the report adds up, and a scrobble with several artists counts for each of them
  // while the totals stay the same (one scrobble).
  if (window.Engine && window.Engine.tidy) {
    await check("tidy report", "/api/tidy/report", (d) => (!d.on || (d.rows === info.scrobbles && d.changed <= d.rows)) || "bad counts");
    const shared = window.Engine.E.rows.find((r) => r.artists && r.artists.length > 1);
    if (shared) {
      const other = shared.artists[1];
      await check("collab counts for both", "/api/top?kind=artist&limit=100&sel_artist=" + encodeURIComponent(other),
        (d) => d.items.some((i) => i.artist === other) || `${other} missing`);
    }
  }
  const failed = results.filter((r) => !r.ok);
  console.table(results);
  console.log(failed.length ? `❌ ${failed.length} of ${results.length} failed` : `✅ all ${results.length} passed`);
  return { ok: !failed.length, failed, results };
}
