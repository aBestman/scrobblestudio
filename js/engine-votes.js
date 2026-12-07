// Scrobble Studio engine add-on: Top 2000 vote lists ("stemlijsten") of you and your friends.
// People, and per person per edition the link to their NPO vote list. The songs (artist + title, and whether it
// was a free choice) are read on the NPO page itself by the "Read vote list" bookmark (NPO doesn't let other
// websites read the page), or from pasted page source, and stored on this device (IndexedDB "votes").
// Each song is linked to the Top 2000 lists and your scrobbles (Engine.t2k.pair).
// Routes: votes/state · votes/person (add/rename/delete) · votes/link (add/delete) · votes/import · votes/bookmarks
(() => {
  const Engine = window.Engine;
  const { fail } = Engine;

  // ------------------------------------------------------------------ storage
  // { v: 1, people: [{ id, name }], lists: { <npo id>: { id, person, year, url, npoName, tracks: [[artist, title, free]], read } } }
  // Read fresh from storage for every request: another tab (or the installed app next to the browser) may have
  // saved a list meanwhile, and working on an old copy would overwrite it. After saving, other open tabs are told
  // (BroadcastChannel "ss-votes") so they can show the new state.
  let db = null;
  async function load() {
    const s = await Engine.db.get("votes");
    db = s && s.v === 1 ? s : { v: 1, people: [], lists: {} };
    db.pending = db.pending || {};                                  // read lists that still need a person / year
    return db;
  }
  const channel = "BroadcastChannel" in window ? new BroadcastChannel("ss-votes") : null;
  async function save() {
    await Engine.db.set("votes", db);
    try { channel?.postMessage("changed"); } catch {}
  }
  const newId = () => Math.random().toString(36).slice(2, 10);
  const personOf = (id) => db.people.find((p) => p.id === id) || fail("That person doesn't exist (any more).");

  // ------------------------------------------------------------------ links
  // https://npo.nl/luister/stem/npo-radio-2-top-2000-2026/inzending/<id>: the edition year and the list's id.
  function parseLink(url) {
    const m = String(url || "").trim().match(/^https?:\/\/(?:www\.)?npo\.nl\/luister\/stem\/([^/?#]+)\/inzending\/([A-Za-z0-9-]+)/);
    if (!m) return null;
    // The edition year in the round's name: "…top-2000-2026" -> 2026. "2000" is the list's name, not a year;
    // 2024's round ("…top-2000") has none, then the year is asked.
    const year = (m[1].match(/20\d{2}/g) || []).filter((y) => y !== "2000").pop();
    return { url: `https://npo.nl/luister/stem/${m[1]}/inzending/${m[2]}`, id: m[2], year: year ? Number(year) : null, round: m[1] };
  }

  // ------------------------------------------------------------------ reading a list
  // From the page's own data: the "tracks" list, the voter's NPO name and the list's id. Works on the live page
  // (the bookmark sends exactly this) and on pasted page source.
  function readSource(text) {
    const s = String(text).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    const a = s.indexOf('"tracks":[');
    if (a < 0) fail("No vote list found in this text. Copy the whole page source (Ctrl+A, Ctrl+C on the view-source: page).");
    let i = a + 9, d = 0;
    for (; i < s.length; i++) { if (s[i] === "[") d++; else if (s[i] === "]" && !--d) break; }
    let tracks;
    try { tracks = JSON.parse(s.slice(a + 9, i + 1)); } catch { fail("The vote list in this text is incomplete. Copy the whole page source."); }
    const og = (s.match(/property="og:url" content="([^"]+)"/) || [])[1] || "";
    const link = parseLink(og) || (s.match(/"submissionUuid":"([^"]+)"/) ? { id: s.match(/"submissionUuid":"([^"]+)"/)[1], url: "", year: null } : null);
    return {
      id: link?.id || null, url: link?.url || "", year: link?.year || null,
      who: (s.match(/"userName":"([^"]*)"/) || [])[1] || "",
      tracks: tracks.map((t) => [String(t.artist || ""), String(t.title || ""), t.freeChoice ? 1 : 0]),
    };
  }
  // What the bookmark hands over: { id, url, year, who, tracks: [[artist, title, free]] }
  function cleanPayload(p) {
    if (!p || !Array.isArray(p.tracks) || !p.tracks.length) fail("This vote list is empty.");
    const link = parseLink(p.url);
    return {
      id: String(p.id || link?.id || ""), url: link?.url || "", year: Number(p.year) || link?.year || null, who: String(p.who || ""),
      tracks: p.tracks.slice(0, 100).map((t) => [String(t[0] || "").slice(0, 200), String(t[1] || "").slice(0, 200), t[2] ? 1 : 0]),
    };
  }
  // File a read list: under the link you added for it; else under the person with the same name; else ask.
  function file(p, personId, year) {
    if (!p.id) fail("This list has no NPO id; open it from its link and use the bookmark.");
    const known = db.lists[p.id];
    const person = personId || known?.person || (p.who && db.people.find((x) => x.name.toLowerCase() === p.who.toLowerCase())?.id);
    const y = Number(year) || known?.year || p.year;
    // Not sure where it goes: keep it as "to file" (stored, so leaving the page doesn't lose it) and ask.
    if (!person || !y) { db.pending[p.id] = p; return { status: "choose", list: p }; }
    personOf(person);
    db.lists[p.id] = { id: p.id, person, year: y, url: p.url || known?.url || "", npoName: p.who, tracks: p.tracks, read: Date.now() };
    delete db.pending[p.id];
    return { status: "filed", person: personOf(person).name, year: y, songs: p.tracks.length };
  }

  // ------------------------------------------------------------------ answers
  function state() {
    const pair = Engine.t2k?.pair;
    return {
      pending: Object.values(db.pending),
      people: db.people.map((p) => ({
        ...p,
        lists: Object.values(db.lists).filter((l) => l.person === p.id).sort((a, b) => b.year - a.year).map((l) => {
          const m = l.tracks.map(([a, t]) => (pair ? pair(a, t) : { t2k: null, key: null }));
          return {
            id: l.id, year: l.year, url: l.url, npoName: l.npoName, read: l.read, songs: l.tracks.length, source: l.source || "npo",
            free: l.tracks.filter((t) => t[2]).length,
            inT2k: m.filter((x) => x.t2k).length, inScrobbles: m.filter((x) => x.key).length,
            tracks: l.tracks.map(([artist, title, free], i) => ({ artist, title, free: !!free, t2k: m[i].t2k?.id ?? null, key: m[i].key, plays: m[i].plays || 0 })),
          };
        }),
      })),
    };
  }
  // One request at a time (read → change → save), so two requests in this tab can't mix up their copies.
  let queue = Promise.resolve();
  function answer(fn) {
    const job = queue.then(async () => { await load(); await Engine.t2k?.ready(); return fn(); });
    queue = job.catch(() => {});
    return job;
  }

  Engine.route("votes/state", () => answer(state));
  Engine.route("votes/person", (q) => answer(async () => {
    const act = q.get("do"), name = (q.get("name") || "").trim();
    if (act === "add") {
      if (!name) fail("Type a name first.");
      if (db.people.some((p) => p.name.toLowerCase() === name.toLowerCase())) fail(`"${name}" already exists.`);
      db.people.push({ id: newId(), name });
    } else if (act === "rename") {
      if (!name) fail("Type a name first.");
      personOf(q.get("id")).name = name;
    } else if (act === "delete") {
      personOf(q.get("id"));
      db.people = db.people.filter((p) => p.id !== q.get("id"));
      for (const [k, l] of Object.entries(db.lists)) if (l.person === q.get("id")) delete db.lists[k];
    }
    await save(); return state();
  }));
  // do=add&person&url[&year]: a list to read later (year comes from the link; fill it in if the link has none).
  Engine.route("votes/link", (q) => answer(async () => {
    if (q.get("do") === "delete") { delete db.lists[q.get("id")]; await save(); return state(); }
    if (q.get("do") === "discard") { delete db.pending[q.get("id")]; await save(); return state(); }   // a "to file" list
    personOf(q.get("person"));
    const link = parseLink(q.get("url")) || fail("That isn't an NPO vote list link (npo.nl/luister/stem/…/inzending/…).");
    const year = Number(q.get("year")) || link.year || fail("Which edition (year) is this list for?");
    const was = db.lists[link.id];
    // The same link under someone else would silently move their list here: say whose it is instead.
    if (was && was.person !== q.get("person")) {
      const owner = db.people.find((p) => p.id === was.person);
      if (owner) fail(`This link is already ${owner.name}'s ${was.year} list. Remove it there first if it belongs here.`);
    }
    const waiting = db.pending[link.id];                                    // already read, waiting to be filed
    db.lists[link.id] = { id: link.id, person: q.get("person"), year, url: link.url, npoName: was?.npoName || waiting?.who || "",
      tracks: was?.tracks?.length ? was.tracks : waiting?.tracks || [], read: was?.read || (waiting ? Date.now() : null) };
    delete db.pending[link.id];
    await save(); return state();
  }));
  // body { payload } from the bookmark, or { source } (pasted page source); optional person + year to file it.
  Engine.route("votes/import", (q, { body }) => answer(async () => {
    const list = body?.source ? readSource(body.source) : cleanPayload(body?.payload);
    let person = body?.person || null;
    if (!person && body?.newName) {
      const name = String(body.newName).trim() || fail("Type a name first.");
      const same = db.people.find((p) => p.name.toLowerCase() === name.toLowerCase());
      person = same ? same.id : (db.people.push({ id: newId(), name }), db.people[db.people.length - 1].id);
    }
    const r = file(list, person, body?.year);
    await save();                                                    // filed, or kept as "to file"
    return { ...r, ...state() };
  }));
  // body { html }: a bookmarks file exported from the browser. Folder name = person, NPO links inside = lists.
  // ------------------------------------------------------------------ pasted tables (older editions, from a spreadsheet)
  // Rows "Year <tab> Name <tab> Artist <tab> Title" (also ";"-separated); a header row is skipped. Each name + year
  // becomes one list. Same song twice in one list counts once.
  function parseTable(text) {
    const groups = new Map();                                // "name|year" -> { name, year, tracks, seen }
    let rows = 0, skipped = 0;
    for (const line of String(text || "").split(/\r?\n/)) {
      if (!line.trim()) continue;
      const cells = (line.includes("\t") ? line.split("\t") : line.split(";")).map((c) => c.trim().replace(/^"|"$/g, ""));
      const year = Number(cells[0]);
      if (cells.length < 4 || !(year >= 1999 && year <= 2100) || !cells[1] || !cells[2] || !cells[3]) { skipped++; continue; }
      rows++;
      const name = cells[1], key = name.toLowerCase() + "|" + year;
      let g = groups.get(key);
      if (!g) groups.set(key, (g = { name, year, tracks: [], seen: new Set() }));
      const id = (cells[2] + "\x1f" + cells[3]).toLowerCase();
      if (!g.seen.has(id)) { g.seen.add(id); g.tracks.push([cells[2], cells[3], 0]); }
    }
    return { groups: [...groups.values()], rows, skipped };
  }
  const listOf = (person, year) => Object.values(db.lists).find((l) => l.person === person && l.year === year);
  // body { text }: what's in it, per name (years and songs), and which person has that name already.
  Engine.route("votes/table-preview", (q, { body }) => answer(async () => {
    const t = parseTable(body?.text);
    if (!t.groups.length) fail("No rows found. Paste rows with Year, Name, Artist and Title (copied from a spreadsheet).");
    const names = new Map();
    for (const g of t.groups) {
      let n = names.get(g.name.toLowerCase());
      if (!n) names.set(g.name.toLowerCase(), (n = { name: g.name, years: {}, songs: 0,
        person: db.people.find((p) => p.name.toLowerCase() === g.name.toLowerCase())?.id || null }));
      n.years[g.year] = g.tracks.length; n.songs += g.tracks.length;
    }
    return { rows: t.rows, skipped: t.skipped, lists: t.groups.length, names: [...names.values()], people: db.people };
  }));
  // body { text, map: { <name lower case>: <person id> | "new" | "skip" } }: save the lists. A person + year that
  // already has a read list keeps it (that list isn't replaced); an empty one (link not read yet) is filled.
  Engine.route("votes/table", (q, { body }) => answer(async () => {
    const t = parseTable(body?.text), map = body?.map || {};
    let added = 0, kept = 0, people = 0;
    const created = new Map();
    for (const g of t.groups) {
      const want = map[g.name.toLowerCase()];
      if (!want || want === "skip") continue;
      let person = want;
      if (want === "new") {
        person = created.get(g.name.toLowerCase())
          || db.people.find((p) => p.name.toLowerCase() === g.name.toLowerCase())?.id;
        if (!person) { person = newId(); db.people.push({ id: person, name: g.name }); people++; }
        created.set(g.name.toLowerCase(), person);
      } else personOf(person);
      const have = listOf(person, g.year);
      if (have && have.tracks.length) { kept++; continue; }
      if (have) delete db.lists[have.id];
      const id = `table:${person}:${g.year}`;
      db.lists[id] = { id, person, year: g.year, url: "", npoName: "", tracks: g.tracks, read: Date.now(), source: "table" };
      added++;
    }
    await save();
    return { added: { lists: added, kept, people }, ...state() };
  }));

  Engine.route("votes/bookmarks", (q, { body }) => answer(async () => {
    const doc = new DOMParser().parseFromString(String(body?.html || ""), "text/html");
    let people = 0, links = 0;
    for (const a of doc.querySelectorAll("a[href]")) {
      const link = parseLink(a.getAttribute("href"));
      if (!link || !link.year) continue;
      // the folder it's in: <DT><H3>Name</H3><DL> … <A> … </DL>
      const folder = a.closest("dl")?.previousElementSibling?.matches?.("h3") ? a.closest("dl").previousElementSibling.textContent.trim() : "";
      const name = folder || a.textContent.trim() || "Unknown";
      let p = db.people.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!p) { p = { id: newId(), name }; db.people.push(p); people++; }
      if (!db.lists[link.id]) { db.lists[link.id] = { id: link.id, person: p.id, year: link.year, url: link.url, npoName: "", tracks: [], read: null }; links++; }
    }
    if (!links && !people) fail("No NPO vote list links found in this file.");
    await save();
    return { added: { people, links }, ...state() };
  }));
})();
