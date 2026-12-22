// Scrobble Studio engine add-on: Top 2000 vote lists ("stemlijsten") of you and your friends.
// The lists are collected on the PC with votes_builder.py, outside this app (historical table, WhatsApp export, NPO links) and
// published as data/votes.enc.json, encrypted (AES-256-GCM, key from your password with PBKDF2-SHA256). The app
// only reads that file: with the password it is decrypted here and kept on this device (IndexedDB "votes");
// the password itself is never stored. Each song is linked to the Top 2000 lists and your scrobbles (Engine.t2k.pair).
// Routes: votes/state · votes/remote (is a newer file published?) · votes/sync (body { password, remember }) ·
// votes/auto (load a newer file with the remembered key) · votes/remembered · votes/forget (also the key)
(() => {
  const Engine = window.Engine;
  const { fail } = Engine;
  const FILE = "data/votes.enc.json";

  // ------------------------------------------------------------------ storage
  // { v: 1, updated, people: [{ id, name }], lists: { <id>: { id, person, year, url, npoName, tracks: [[artist, title, free, Spotify id, cover]], source } } }
  async function load() {
    const s = await Engine.db.get("votes");
    return s && s.v === 1 && s.updated ? s : null;              // older, hand-made lists (before v43) are not used
  }
  const channel = "BroadcastChannel" in window ? new BroadcastChannel("ss-votes") : null;
  const tellOtherTabs = () => { try { channel?.postMessage("changed"); } catch {} };

  // ------------------------------------------------------------------ the published file
  async function remoteFile() {
    let res;
    try { res = await fetch(FILE, { cache: "no-cache" }); } catch { fail("Can't reach the app's website (offline?)."); }
    if (res.status === 404) return null;
    if (!res.ok) fail(`Couldn't get the vote lists (${res.status}).`);
    const f = await res.json();
    if (f.v !== 1 || f.cipher !== "AES-256-GCM" || f.kdf !== "PBKDF2-SHA256") fail("This vote list file has a format this app version doesn't know. Reload the app.");
    return f;
  }
  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  // The key from the password and the file's salt. Not extractable: kept on this device (when asked) it can only
  // decrypt, it can't be read back out. The builder keeps the salt the same, so a remembered key opens later files.
  async function keyFor(f, password) {
    const iterations = Number(f.iterations);
    if (!(iterations >= 100000 && iterations <= 10000000)) fail("This vote list file looks damaged.");
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt: bytes(f.salt), iterations, hash: "SHA-256" },
      base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  }
  async function decrypt(f, key) {
    let plain;
    try { plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(f.iv) }, key, bytes(f.data)); }
    catch { fail("Wrong password."); }                           // GCM checks the data: a wrong key never "half works"
    const d = JSON.parse(new TextDecoder().decode(plain));
    if (d.v !== 1 || !Array.isArray(d.people) || !d.lists) fail("This vote list file looks damaged.");
    return d;
  }

  // ------------------------------------------------------------------ answers
  function state(db) {
    if (!db) return { loaded: false, people: [] };
    const pair = Engine.t2k?.pair;
    const all = Object.values(db.lists);
    return {
      loaded: true, updated: db.updated, lists: all.length,
      people: db.people.map((p) => ({
        ...p,
        lists: all.filter((l) => l.person === p.id).sort((a, b) => b.year - a.year).map((l) => {
          const m = l.tracks.map(([a, t]) => (pair ? pair(a, t) : { t2k: null, key: null }));
          return {
            id: l.id, year: l.year, url: l.url, npoName: l.npoName, songs: l.tracks.length, source: l.source || "npo",
            free: l.tracks.filter((t) => t[2]).length,
            inT2k: m.filter((x) => x.t2k).length, inScrobbles: m.filter((x) => x.key).length,
            tracks: l.tracks.map(([artist, title, free], i) => ({ artist, title, free: !!free, t2k: m[i].t2k?.id ?? null, t2kLatest: m[i].t2k?.latest || null, key: m[i].key, plays: m[i].plays || 0 })),
          };
        }),
      })),
    };
  }

  Engine.route("votes/state", async () => { const db = await load(); await Engine.t2k?.ready(); return state(db); });
  // What's published, and whether it's newer than the copy on this device.
  Engine.route("votes/remote", async () => {
    const [f, db] = await Promise.all([remoteFile(), load()]);
    if (!f) return { published: false };
    return { published: true, updated: f.updated, newer: !db || String(f.updated) > String(db.updated) };
  });
  const store = async (f, d) => {
    const db = { v: 1, updated: d.updated || f.updated, people: d.people, lists: d.lists };
    await Engine.db.set("votes", db);
    tellOtherTabs();
    await Engine.t2k?.ready();
    return db;
  };
  // body { password, remember }: remember = keep the key on this device, so newer files load by themselves (votes/auto).
  Engine.route("votes/sync", async (q, { body }) => {
    const password = String(body?.password || "");
    if (!password) fail("Type the password first.");
    const f = (await remoteFile()) || fail("No vote lists have been published yet.");
    const key = await keyFor(f, password);
    const d = await decrypt(f, key);
    if (body?.remember) await Engine.db.set("votesKey", { salt: f.salt, iterations: Number(f.iterations), key });
    else await Engine.db.set("votesKey", null);
    const db = await store(f, d);
    return { ...state(db), remembered: !!body?.remember };
  });
  // A newer published file, opened with the remembered key: { updated: true, at } · { updated: false, why }.
  Engine.route("votes/auto", async () => {
    const k = await Engine.db.get("votesKey");
    if (!k?.key) return { updated: false, why: "no key" };
    const [f, db] = await Promise.all([remoteFile(), load()]);
    if (!f) return { updated: false, why: "none published" };
    if (db && String(f.updated) <= String(db.updated)) return { updated: false, why: "up to date" };
    if (f.salt !== k.salt || Number(f.iterations) !== k.iterations) return { updated: false, why: "new password" };
    try { await store(f, await decrypt(f, k.key)); } catch { return { updated: false, why: "key no longer fits" }; }
    return { updated: true, at: f.updated };
  });
  Engine.route("votes/remembered", async () => ({ remembered: !!(await Engine.db.get("votesKey"))?.key }));
  Engine.route("votes/forget", async () => { await Engine.db.set("votes", null); await Engine.db.set("votesKey", null); tellOtherTabs(); return state(null); });
})();
