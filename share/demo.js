// Demo list for the colour-scheme test pages (share/?demo&theme=…; linked from the app under 🧪 when the
// experimental pages are on). Made up on the spot from ../data/top2000.json: six made-up voters, five vote rounds,
// a few songs that were never in the Top2000. Nothing is fetched or stored besides the public Top2000 file;
// share.js keeps its remembered lists untouched in demo mode. Same shape as snapshot() in js/engine-friends.js.
window.F2K_DEMO = (async () => {
  const t = await (await fetch("../data/top2000.json")).json();
  let seed = 2000;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const L = t.years.length - 1, years = [2022, 2023, 2024, 2025, 2026];
  const facts = (p) => {                                       // the snapshot's c: latest, best, editions
    const ks = p.map((x, k) => (x ? k : -1)).filter((k) => k >= 0);
    if (!ks.length) return null;
    const kb = ks.reduce((a, k) => (p[k] < p[a] ? k : a), ks[0]);
    return { l: p[ks.at(-1)], ly: t.years[ks.at(-1)], b: p[kb], by: t.years[kb], e: ks.length };
  };
  // A pool: mostly well-known songs, some lower down, some that dropped out, plus a handful never in it.
  const ids = t.songs.map((s, i) => i);
  const inNow = ids.filter((i) => t.songs[i][3][L]).sort((a, b) => t.songs[a][3][L] - t.songs[b][3][L]);
  const gone = ids.filter((i) => !t.songs[i][3][L] && t.songs[i][3][L - 1]);
  const pool = [...inNow.slice(0, 120), ...inNow.filter(() => rnd() < 0.04), ...gone.filter(() => rnd() < 0.15)];
  const extra = [["De Proefband", "Kleurproef", 2024], ["Studio Zuid", "Gedempt Licht", 2019], ["Mira Vos", "Zomer op Repeat", 2025],
    ["The Test Pattern", "Muted Colours", 2011], ["Kapel 9", "Nachtradio", 1998], ["Lotte & de Lijsten", "Stemronde", 2026]];
  const people = [["Anna", "#e0675a"], ["Bram", "#5a9be0"], ["Cas", "#e0b85a"], ["Dewi", "#6fc28b"], ["Eva", "#b07ad6"], ["Joost", "#5ac2c2"]]
    .map(([name, color]) => ({ name, initials: name.slice(0, 2), color }));
  const songs = new Map();                                     // key → song
  const song = (key, make) => songs.get(key) || songs.set(key, make()).get(key);
  for (const p of people) {
    const fav = pool.filter(() => rnd() < 0.18).slice(0, 8);   // the songs this one picks every year
    for (const y of years) {
      if (p.name === "Joost" && y < 2025) continue;           // a newer voter
      const picks = new Set(fav.filter(() => rnd() < 0.8));
      while (picks.size < 15) picks.add(rnd() < 0.08 ? "x" + Math.floor(rnd() * extra.length) : pool[Math.floor(rnd() ** 1.6 * pool.length)]);
      for (const k of picks) {
        const s = typeof k === "string"
          ? song(k, () => { const [a, ti, yr] = extra[+k.slice(1)]; return { a, t: ti, y: yr, c: null, r: null, v: [], f: [] }; })
          : song(k, () => { const [a, ti, yr, pos] = t.songs[k]; return { a, t: ti, y: yr || null, c: facts(pos), r: pos[L] || null, v: [], f: [] }; });
        let v = s.v.find((x) => x[0] === p.name);
        if (!v) s.v.push((v = [p.name, []]));
        v[1].push(y);
        if (!s.c && !s.f.includes(p.name)) s.f.push(p.name);
      }
    }
  }
  const list = [...songs.values()];
  for (const p of people) {
    const mine = list.filter((s) => s.v.some((x) => x[0] === p.name));
    const votes = mine.reduce((a, s) => a + s.v.find((x) => x[0] === p.name)[1].length, 0);
    const ages = mine.flatMap((s) => (s.y ? s.v.find((x) => x[0] === p.name)[1].map((y) => y - s.y) : []));
    Object.assign(p, { rounds: years.filter((y) => mine.some((s) => s.v.find((x) => x[0] === p.name)[1].includes(y))), votes, songs: mine.length,
      free: mine.filter((s) => s.f.includes(p.name)).length, age: ages.length ? Math.round((ages.reduce((a, b) => a + b, 0) / ages.length) * 10) / 10 : null,
      unique: mine.filter((s) => s.v.length === 1).length, repeat: mine.filter((s) => s.v.find((x) => x[0] === p.name)[1].length > 1).length,
      trends: {}, trendSongs: {} });
  }
  const twins = [];
  for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) {
    const a = people[i].name, b = people[j].name, sa = list.filter((s) => s.v.some((x) => x[0] === a)), common = sa.filter((s) => s.v.some((x) => x[0] === b)).length;
    if (common) twins.push({ a, b, common, pct: Math.round((100 * common) / Math.min(sa.length, people[j].songs)) });
  }
  twins.sort((x, y) => y.common - x.common);
  return { v: 1, title: "Demo · Kleurenproef", made: new Date().toISOString(), group: "Demo", years, t2kYear: t.years[L], playlist: "https://open.spotify.com/",
    people, twins: twins.slice(0, 5), songs: list };
})();
