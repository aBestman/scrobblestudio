// The settings of top2000.html: your own lists (the encrypted ones of share/) and Spotify (what you're listening to now).
// Same storage as the share page (share/share.js), in the same format: a list remembered or Spotify linked there is
// there here too, and the other way round. KEEP IN STEP: the keys below, shareKey(), open() and the Spotify functions.
// t2klist.js loads after this and calls T2kLink.first(), start(), rematch() and drawn().
window.T2kLink = (() => {
  const STORE = "friends2000-share";                            // { cur, lists: [{ id, key, title }] }: derived keys, never passwords
  const SP_STORE = "friends2000-spotify", SP_VERIFIER = "friends2000-sp-verifier", SP_SCOPE = "user-read-currently-playing";
  const SP_SONGS = "streaming user-read-email user-read-private";      // whole songs in Wrapped (js/t2kembed.js); Spotify's player asks for all three
  const SP_PLAY = "user-read-playback-state user-modify-playback-state";        // only asked for here: the share page never plays
  const DEV = location.hostname === "localhost" && location.port === "8766";      // only there: the test list (see DEVELOPING.md)
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const write = (k, v) => { try { v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k); } catch {} };
  let hooks = null;                                             // what t2klist.js lets us do, see start()

  // ---------------------------------------------------------------- your own lists
  const store = {
    all() {
      const v = read(STORE);
      if (v?.id && v?.key) return { cur: v.id, lists: [{ id: v.id, key: v.key, title: "" }] };   // older format: one list
      return v && Array.isArray(v.lists) ? v : { cur: null, lists: [] };
    },
    save(v) { write(STORE, v.lists.length ? v : null); },
    add(x) { const v = this.all(); v.lists = [...v.lists.filter((o) => o.id !== x.id), x]; v.cur = x.id; this.save(v); },
    setCur(id) { const v = this.all(); v.cur = id; this.save(v); },
    drop(id) { const v = this.all(); v.lists = v.lists.filter((x) => x.id !== id); if (v.cur === id) v.cur = null; this.save(v); },
  };
  let cur = null;                                               // the open one: { id, key, title }, or { test: true }
  const b64 = (u8) => btoa(String.fromCharCode(...u8)), bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function shareKey(password) {
    const enc = new TextEncoder();
    const base = await crypto.subtle.importKey("raw", enc.encode(password.trim()), "PBKDF2", false, ["deriveBits"]);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: enc.encode("scrobblestudio-share-v1"), iterations: 600000, hash: "SHA-256" }, base, 512));
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bits.slice(0, 32)));
    return { id: [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join(""), key: b64(bits.slice(32)) };
  }
  class Nope extends Error {}                                   // there is no such list (anymore)
  async function open(id, key) {
    if (!/^[0-9a-f]{32}$/.test(id)) throw new Nope("No list for this password.");
    let r;
    try { r = await fetch(`share/${id}.json`, { cache: "no-cache" }); } catch { throw new Error("Can't reach the website. Are you online?"); }
    if (r.status === 404) throw new Nope("No list for this password. Check it (capitals count) or ask who sent it.");
    if (!r.ok) throw new Error(`The website answered ${r.status}. Try again later.`);
    const f = await r.json();
    if (f.v !== 1 || f.cipher !== "AES-256-GCM") throw new Error("This list was made with a newer version. Reload the page.");
    let plain;
    try { plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(f.iv) }, await crypto.subtle.importKey("raw", bytes(key), { name: "AES-GCM" }, false, ["decrypt"]), bytes(f.data)); }
    catch { throw new Nope("This list can't be opened with this password."); }
    const snap = JSON.parse(new TextDecoder().decode(plain));
    if (snap.v !== 1 || !Array.isArray(snap.songs)) throw new Error("This list looks damaged.");
    return snap;
  }
  // The list, and what came with it from Spotify: by song name, so the same song in the Top 2000 has it too. Others are looked up.
  const came = new Map();
  function listed(x) {
    const list = Engine.t2k.own(x);
    came.clear(); sleeves.clear();
    for (const s of [...list.songs, ...list.extra]) if (s.spotify) came.set(songKey(s), { uri: "spotify:track:" + s.spotify[0], cover: s.spotify[1] && "https://i.scdn.co/image/" + s.spotify[1] });
    return list;
  }
  function toOwn(snap, title) {                                 // a shared list -> the shape of the Top 2000
    const lists = (songs) => {
      const by = new Map();
      for (const s of songs) for (const [who, years] of s.v) for (const year of years) {
        const k = who + "|" + year;
        if (!by.has(k)) by.set(k, { who, year, tracks: [] });
        by.get(k).tracks.push([s.a, s.t, 0, s.s?.[0], s.s?.[1], s.x]);
      }
      return [...by.values()];
    };                                                          // snap.more: other years, only for someone's own numbers
    return listed({ name: title || snap.title || "My list", people: snap.people.map(({ name, initials, color }) => ({ name, initials, color })), lists: lists(snap.songs), more: lists(snap.more || []) });
  }
  async function testList() {
    if (!DEV) return null;
    const r = await fetch("data/own-test.json");
    if (!r.ok) return null;
    const f = await r.json();
    return listed({ ...f, people: Engine.people(f.people) });
  }
  // The list to start with: the one that was open last, if it's remembered.
  async function first() {
    const v = store.all(), x = v.lists.find((o) => o.id === v.cur);
    try {
      if (!x) { const t = await testList(); if (t) cur = { test: true }; return t; }
      const list = toOwn(await open(x.id, x.key), x.title);
      cur = x;
      return list;
    } catch (e) {
      if (e instanceof Nope && x) store.drop(x.id);
      console.warn("No own list: " + e.message);
      return null;
    }
  }
  async function switchTo(id) {
    const x = store.all().lists.find((o) => o.id === id), msg = $("#listMsg");
    msg.textContent = "Opening…";
    try {
      const list = id === "test" ? await testList() : toOwn(await open(x.id, x.key), x.title);
      if (!list) throw new Error("The test list isn't there.");
      store.setCur(id === "test" ? null : id);
      cur = id === "test" ? { test: true } : x;
      msg.textContent = "";
      $("#settings").close();
      hooks.replace(list);
    } catch (e) {
      if (e instanceof Nope) { store.drop(id); drawLists(); }
      msg.textContent = e instanceof Nope ? "That list is gone, or got a new password. It's forgotten here." : e.message;
    }
  }
  function drawLists() {
    const all = store.all().lists, known = all.some((x) => x.id === cur?.id), name = (x) => esc(x.title || "List");
    const li = (id, title, on, tail) => `<li${on ? ' class="on"' : ""}><button type="button" class="pickl" data-open="${esc(id)}"${on ? " disabled" : ""}><span>${title}</span>${on ? "<small>Open now</small>" : ""}</button>${tail}</li>`;
    $("#lists").innerHTML = (all.map((x) => li(x.id, name(x), x.id === cur?.id, `<button type="button" class="x" data-drop="${esc(x.id)}" aria-label="Forget ${name(x)} on this device" title="Forget on this device"></button>`)).join("")
      + (cur?.id && !known ? li(cur.id, name(cur), true, `<button type="button" class="small" data-keep>Remember</button>`) : "")
      + (DEV ? li("test", "Test list", Boolean(cur?.test), "") : "")) || `<li class="none">No lists yet. Open one with its password.</li>`;
  }

  // ---------------------------------------------------------------- Spotify
  // One tap: the login goes by this app's Client ID (PKCE: no secret, the ID is public by design). Spotify lets in its owner
  // and five others, added by hand in the Dashboard (User Management). Anybody can log in; who isn't on that list gets a
  // 403 on the first question, so then we say so. Or: the Client ID of your own Spotify app, or an access token (an hour).
  // Asks every 10 seconds what's playing, only while the page is visible.
  const CLIENT = "07e2c9f3e57e426a84dbd0da672e5a34";
  const sp = { get: () => read(SP_STORE) || {}, set: (v) => write(SP_STORE, v) };
  const linked = () => Boolean(sp.get().access);
  const shared = () => sp.get().clientId === CLIENT;
  const now = { track: null, hit: {}, err: "", timer: 0, wait: 0, asking: false, guest: null, again: false };      // guest: on the list? null = not known yet
  // The app's own address, which is registered already. The app (js/engine.js) sees state=t2k and sends you on to this
  // page. Spotify doesn't accept "localhost", so DEV goes by 127.0.0.1 and comes back. KEEP IN STEP with engine.js.
  const redirect = () => (location.origin + location.pathname.replace(/[^/]*$/, "")).replace("//localhost", "//127.0.0.1");
  const url64 = (buf) => b64(new Uint8Array(buf)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  async function login(clientId) {
    const verifier = url64(crypto.getRandomValues(new Uint8Array(48)));
    const challenge = url64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    write(SP_VERIFIER, { verifier, clientId, view: location.search });
    location.href = "https://accounts.spotify.com/authorize?" + new URLSearchParams({
      client_id: clientId, response_type: "code", redirect_uri: redirect(), state: location.hostname === "localhost" ? "t2k-localhost" : "t2k",
      code_challenge_method: "S256", code_challenge: challenge, scope: `${SP_SCOPE} ${SP_PLAY} ${SP_SONGS}`,
    });
  }
  async function token(params, clientId) {
    const r = await fetch("https://accounts.spotify.com/api/token", { method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: clientId, ...params }) });
    const t = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(t.error_description || t.error || `Spotify ${r.status}`);
    sp.set({ clientId, access: t.access_token, refresh: t.refresh_token || sp.get().refresh || null, scope: t.scope || sp.get().scope || "", until: Date.now() + ((t.expires_in || 3600) - 60) * 1000 });
  }
  // Back from Spotify's login. The address is put right at once, before t2klist.js reads it.
  const back = (() => {
    const q = new URLSearchParams(location.search);
    if (!/^t2k(-localhost)?$/.test(q.get("state") || "")) return null;
    const saved = read(SP_VERIFIER) || {};
    write(SP_VERIFIER, null);
    history.replaceState(null, "", location.pathname + (saved.view || ""));
    return { code: q.get("code"), err: q.get("error"), saved };
  })();
  async function finish() {
    if (!back) return;
    try {
      if (back.err || !back.code) throw new Error(back.err === "access_denied" ? "you said no on Spotify" : back.err || "no code came back");
      await token({ grant_type: "authorization_code", code: back.code, redirect_uri: redirect(), code_verifier: back.saved.verifier || "" }, back.saved.clientId || "");
      now.guest = null; now.again = false;
      T2kYou.redraw();                                          // Wrapped was drawn before the link was there
      await poll();
      if (now.guest === false) return openSettings();           // it says why
      hooks.say("Spotify is connected", `${now.guest && shared() ? "You're on the list. " : ""}The song you're listening to shows up at the bottom.`);
    } catch (e) { now.err = `Connecting Spotify failed: ${e.message}`; openSettings(); }
  }
  // Renewing happens once at a time: a renewal uses up the old key, so a second one with that same key would log you out.
  let renewing = null;
  async function access() {
    const c = sp.get();
    if (!c.access || !c.until || Date.now() <= c.until) return c.access || null;
    return (renewing ||= renew(c).finally(() => (renewing = null)));
  }
  async function renew(c) {
    if (!c.refresh) { now.err = "The pasted token has expired. Link again."; sp.set({ clientId: c.clientId }); return null; }
    try { await token({ grant_type: "refresh_token", refresh_token: c.refresh }, c.clientId); return sp.get().access; }
    catch (e) {
      if (e instanceof TypeError) return null;                  // offline for a moment: still linked
      const other = sp.get();
      if (other.refresh !== c.refresh) return other.access || null;      // another tab was first (or you just disconnected)
      now.err = "Spotify logged you out. Link again."; sp.set({ clientId: c.clientId }); return null;
    }
  }
  const plain = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+[-–]\s+.*$/, "").replace(/[([].*?[)\]]/g, " ").replace(/\b(feat|ft|featuring)\b.*$/, "")
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
  const tight = (s) => plain(s).replace(/ /g, "");             // "Moonlight" is "Moon Light"
  function rematch() {                                          // the song that's playing, in both lists: { t2k: id, own: id }
    now.hit = {};
    const tr = now.track, t = tight(tr?.t), as = (tr?.as || []).map(plain).filter(Boolean);
    if (t) {
      const { t2k, own } = hooks.lists(), okay = (a) => { const x = plain(a); return x && as.some((y) => x === y || x.includes(y) || y.includes(x)); };
      const best = (T) => T.songs.filter((s) => s && tight(s.t) === t && okay(s.a)).sort((a, b) => (a.p.at(-1) || 1e5) - (b.p.at(-1) || 1e5))[0];   // twice in the list: the one that's in it now
      const a = best(t2k), b = own && (best(own) || (a && own.songs.find((s) => s.real?.id === a.id)));
      if (a || b?.real) now.hit.t2k = (a || b.real).id;
      if (b) now.hit.own = b.id;
    }
    show();
  }
  async function poll() {
    if (!hooks || document.hidden || !linked() || now.asking || Date.now() < now.wait) return;
    now.asking = true;
    try {
      const key = await access();
      if (!key) return show();
      let r;
      try { r = await fetch("https://api.spotify.com/v1/me/player/currently-playing?additional_types=track", { headers: { Authorization: "Bearer " + key } }); }
      catch { return; }                                         // offline for a moment: next time
      if (r.status === 401) { const c = sp.get(); sp.set({ ...c, until: 1 }); return; }      // next time: a new token, or "expired"
      if (r.status === 403) {
        now.guest = false; now.track = null; now.hit = {}; now.wait = Date.now() + 60000;
        now.err = shared() ? "Contact the owner to be added, limited space."
          : "Spotify refused. Is your account added to the Spotify app (Dashboard → User Management)?";
        return show();
      }
      if (r.status === 429) { now.wait = Date.now() + 1000 * (parseInt(r.headers.get("Retry-After") || "30", 10) || 30); return; }
      if (!r.ok || !linked()) return;                           // (unlinked while we were asking)
      now.err = ""; now.guest = true;
      const d = r.status === 204 ? null : await r.json().catch(() => null), it = d?.currently_playing_type === "track" ? d.item : null;
      const old = now.track?.id;
      now.track = it ? { id: it.id || it.uri, t: it.name, as: (it.artists || []).map((a) => a.name), img: it.album?.images?.at(-1)?.url || "", playing: Boolean(d.is_playing) } : null;
      now.track?.id === old ? show() : rematch();
    } finally { now.asking = false; }
  }
  // Playing a song: on the Spotify app that's active, or else one that's open on this kind of device. Nothing open: a link.
  // The lists come with Spotify's address of each song (came); any other song is looked up the first time (remembered on this device).
  const FOUND = "t2k-spotify-tracks", ODD = /\b(live|karaoke|remix|tribute|acoustic|instrumental|demo|cover|sped up|slowed)\b/i;
  let rest = 0;                                                 // until when Spotify wants no questions
  async function ask(path, opts = {}, retry = true) {
    if (Date.now() < rest) throw new Error("busy");             // it asked us to wait
    const key = await access();
    if (!key) throw new Error("off");
    const r = await fetch("https://api.spotify.com/v1/" + path, { ...opts, headers: { Authorization: "Bearer " + key } });
    if (r.ok) return r.status === 204 ? null : r.json().catch(() => null);
    if (r.status === 429) rest = Date.now() + 1000 * (parseInt(r.headers.get("Retry-After") || "20", 10) || 20);
    const e = (await r.json().catch(() => ({}))).error || {}, text = `${e.reason || ""} ${e.message || ""}`;
    if (/scope|permissions missing/i.test(text)) throw new Error("again");
    if (r.status === 401 && retry) { sp.set({ ...sp.get(), until: 1 }); return ask(path, opts, false); }
    if (/premium/i.test(text)) throw new Error("premium");
    throw new Error(r.status === 404 ? "closed" : r.status === 429 ? "busy" : r.status === 403 && !/restriction/i.test(text) ? "guest" : "other");
  }
  const songKey = (s) => `${plain(s.a)}|${plain(s.t)}`;
  const looking = new Map(), sleeves = new Map(), covers = new Map();      // per song: the search that's running, its cover; per Spotify address: the cover
  function look(s) {                                            // the song's Spotify address, or null
    const k = songKey(s);
    if (came.has(k)) return Promise.resolve(came.get(k).uri);
    if (!linked()) return Promise.resolve(null);
    if (!looking.has(k)) looking.set(k, search(s, k).finally(() => looking.delete(k)));
    return looking.get(k);
  }
  // The cover of the album, for Wrapped; null when there's none to be had. Its address is remembered on this device, not the picture.
  // First by the public link of a song (oembed), which isn't counted like the questions of ask().
  function sleeve(s) {
    const k = songKey(s);
    if (came.get(k)?.cover) return Promise.resolve(came.get(k).cover);      // came with the list: also without a link
    if (!linked()) return Promise.resolve(null);
    if (!sleeves.has(k)) sleeves.set(k, (async () => {
      const uri = await look(s);
      if (!uri) return null;
      const known = covers.get(uri) || read(COVERS)?.[uri];
      return known || art(uri, (await publicArt(uri)) || (await ask("tracks/" + uri.split(":").pop()))?.album?.images?.[0]?.url || null);
    })().catch(() => { sleeves.delete(k); return null; }));
    return sleeves.get(k);
  }
  const COVERS = "t2k-spotify-covers";
  function art(uri, url) { if (url) { covers.set(uri, url); write(COVERS, { ...read(COVERS), [uri]: url }); } return url; }
  async function publicArt(uri) {
    try {
      const r = await fetch("https://open.spotify.com/oembed?url=" + encodeURIComponent(`https://open.spotify.com/track/${uri.split(":").pop()}`));
      const url = r.ok && (await r.json()).thumbnail_url;
      return url && /ab67616d00001e02/.test(url) ? url.replace("ab67616d00001e02", "ab67616d0000b273") : null;      // 640 px instead of 300
    } catch { return null; }
  }
  async function search(s, k) {
    const all = read(FOUND) || {};
    if (all[k]) return all[k];
    const a = plain(s.a), t = tight(s.t), near = Engine.t2k.near, bare = (x) => plain(x).replace(/^the /, "");
    // Vote lists are typed by people. The same title and artist first; else a typing slip in either ("Qeen",
    // "Bohemian Rapsody"), a title cut short ("Wish You Were" for "Wish You Were Here"), or the two the wrong way round.
    const by = (x, who) => x.artists.some((y) => { const n = plain(y.name), w = plain(who); return n && (w.includes(n) || n.includes(w) || near(bare(y.name), bare(who))); });
    const named = (x, title) => { const n = plain(x.name), w = plain(title); return near(n, w) || (w.includes(" ") && n.startsWith(w + " ")); };
    const pick = (list) => list.find((x) => ODD.test(s.t) || !ODD.test(`${x.name} ${x.album?.name || ""}`)) || list[0];
    let loose = null;
    for (const q of [`track:"${s.t.replace(/"/g, "")}" artist:"${s.a.replace(/"/g, "")}"`, `${s.t} ${s.a}`]) {
      const items = ((await ask("search?" + new URLSearchParams({ q, type: "track", limit: "10" })))?.tracks?.items || []).filter(Boolean);
      const hit = pick(items.filter((x) => tight(x.name) === t && x.artists.some((y) => { const n = plain(y.name); return n && (a.includes(n) || n.includes(a)); })));
      if (hit) return keep(k, hit);
      loose ||= pick(items.filter((x) => named(x, s.t) && by(x, s.a))) || pick(items.filter((x) => named(x, s.a) && by(x, s.t)));
    }
    return loose ? keep(k, loose) : null;
  }
  function keep(k, hit) {                                       // a song found: kept on this device, its cover for now
    write(FOUND, { ...read(FOUND), [k]: hit.uri });
    if (hit.album?.images?.[0]) art(hit.uri, hit.album.images[0].url);
    return hit.uri;
  }
  // The setting "Play songs when I tap them" (off unless you turn it on): only for a song you tap in the list yourself. A
  // moment later, so opening and closing it quickly plays nothing. Each problem is told once, not at every song.
  const AUTO = "t2k-play-open", told = new Set();
  let turn = 0;                                                 // the last song asked for wins
  function opened(s, b) {
    if (!linked() || read(AUTO) !== true) return;
    const mine = ++turn;
    setTimeout(() => {
      if (mine !== turn || !b?.isConnected || (now.track?.playing && now.hit[hooks.kind()] === s.id)) return;
      play(s, b, true);
    }, 350);
  }
  // Wrapped (js/t2kyou.js): the song of the page you're at, if you stay there for a moment. null = whatever was coming, don't.
  function along(s, b) {
    const mine = ++turn;
    if (!s || !linked()) return;
    setTimeout(() => {
      if (mine === turn && b.isConnected && !document.hidden && !(now.track?.playing && (now.hit.own === s.id || (s.top != null && now.hit.t2k === s.top)))) play(s, b, true);
    }, 600);
  }
  async function playOn(body) {                                 // without a body: go on with what was paused
    const go = (id) => ask("me/player/play" + (id ? `?device_id=${encodeURIComponent(id)}` : ""), { method: "PUT", ...(body && { body: JSON.stringify(body) }) });
    try { await go(); } catch (e) {
      if (e.message !== "closed") throw e;
      const kind = matchMedia("(pointer: coarse)").matches ? "Smartphone" : "Computer";      // never a speaker you didn't choose
      const d = ((await ask("me/player/devices"))?.devices || []).find((x) => x.type === kind && x.id && !x.is_restricted);
      if (!d) throw e;
      await go(d.id);
    }
  }
  const soon = () => setTimeout(() => { now.wait = 0; poll(); }, 900);      // the pill, without waiting for the next round
  const trouble = (e, other) => (document.body.classList.contains("tale") ? { none: "Niet gevonden op Spotify.", closed: "Spotify staat nergens open.", premium: "Afspelen vanaf hier kan alleen met Spotify Premium.", busy: "Spotify is druk, probeer het zo nog eens.", guest: "Je staat niet op de Spotify-lijst van deze pagina." }[e.message] || "Spotify kon het niet afspelen." : null) || ({ none: "Not found on Spotify.", closed: "Spotify isn't open anywhere.", premium: "Playing from here needs Spotify Premium.", busy: "Spotify is busy, try again in a moment.", guest: "You're not on the Spotify list of this page." }[e.message] || other);
  async function hold() {                                       // the cover in the pill: pause, or go on
    const tr = now.track, b = $("#npHold");
    if (!tr || b.disabled) return;
    b.disabled = true; turn++;
    const was = tr.playing;
    tr.playing = !was; show();
    try { was ? await ask("me/player/pause", { method: "PUT" }) : await playOn(); } catch (e) {
      tr.playing = was; show();
      if (e.message === "again") { now.again = true; return openSettings(); }
      hooks.say(esc(tr.t), trouble(e, `Spotify couldn't ${was ? "pause" : "play"} it.`));
    } finally { b.disabled = false; soon(); }
  }
  async function play(s, b, auto) {
    const mine = auto ? turn : ++turn;
    const page = (uri) => (uri ? `https://open.spotify.com/track/${uri.split(":").pop()}` : `https://open.spotify.com/search/${encodeURIComponent(`${s.t} ${s.a}`)}`);
    const link = (uri) => `<a href="${esc(page(uri))}" target="_blank" rel="noopener">${document.body.classList.contains("tale") ? "Open in Spotify" : "Open it in Spotify"}</a>`;
    if (!linked()) return void window.open(page(), "_blank", "noopener");
    if (b.disabled) return;
    b.disabled = true;
    let uri = null;
    const name = esc(s.t);
    try {
      uri = await look(s);
      if (mine !== turn) return;
      if (!uri) throw new Error("none");
      await playOn({ uris: [uri] });
      if (!auto) hooks.say(name, document.body.classList.contains("tale") ? "Speelt op Spotify." : "Playing on Spotify.");          // otherwise the pill shows it
      soon();
    } catch (e) {
      if (auto && (mine !== turn || told.has(e.message))) return;
      if (auto && e.message !== "none") told.add(e.message);
      if (e.message === "again") { now.again = true; return openSettings(); }
      hooks.say(name, `${trouble(e, "Spotify couldn't play it.")} ${link(uri)}`);
    } finally { b.disabled = false; }
  }
  // The pill at the bottom: what's playing and its place in the list you're looking at, "#12". Not in that one: "– | #34 in the other".
  let go = null;                                                // where a tap leads: [list, song]
  function show() {
    if (!hooks) return;
    const tr = now.track, b = $("#np");
    $("#gear").classList.toggle("warn", Boolean(now.err));
    if ($("#settings").open) drawSpotify(); else tapPlays();
    b.hidden = !tr || !linked();
    if (b.hidden) return;
    const lists = hooks.lists(), here = hooks.kind(), year = hooks.year();
    const spots = [here, here === "own" ? "t2k" : "own"].filter((k) => now.hit[k] != null && lists[k]).map((k) => {
      const T = lists[k], y = T.years.includes(year) ? year : T.years.at(-1), song = T.songs[now.hit[k]];
      return { k, song, p: song.p[T.years.indexOf(y)], name: k === "t2k" ? "Top 2000" : T.name };
    });
    const at = spots.find((s) => s.p), any = at || spots[0];    // in neither this year, but in another one: a tap still goes there
    go = any ? [any.k, now.hit[any.k]] : null;
    const text = at ? `${at.k === here ? "" : "– | "}#${at.p.toLocaleString("en-GB")}${at.k === here ? "" : ` in ${at.name}`}` : any ? `Not in any ${year} list` : "Not in any list";
    const what = any ? `${any.song.t} - ${any.song.a}` : `${tr.t} - ${tr.as.join(", ")}`;      // our own spelling: without "2011 Remaster"
    const fill = (el, html) => { if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } };
    const to = $("#npGo"), stop = $("#npHold"), does = `${tr.playing ? "Pause" : "Play"} on Spotify`;
    fill(to, `<b>${esc(what)}</b><small>${esc(text)}</small>`);
    fill(stop, `${/^https:\/\//.test(tr.img) ? `<img src="${esc(tr.img)}" alt="" width="40" height="40">` : ""}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${tr.playing ? "M4 3h3v10H4zM9 3h3v10H9z" : "M5 3v10l8-5z"}"/></svg>`);
    stop.setAttribute("aria-label", does); stop.title = does;
    to.setAttribute("aria-label", `${tr.playing ? "Playing now" : "Paused"} on Spotify: ${tr.t} by ${tr.as.join(", ")}. ${at ? `Number ${at.p} in ${at.name}: go there` : text}`);
    to.title = `${tr.t} · ${tr.as.join(", ")}`;
  }
  function beat() { clearInterval(now.timer); now.timer = linked() ? setInterval(poll, 10000) : 0; poll(); }
  // The button beside the search: "Play songs when I tap them". On: the lists have no play buttons (glass.css).
  function tapPlays() {
    const b = $("#tapPlay"), can = linked() && now.guest !== false, on = can && read(AUTO) === true;
    b.hidden = !can; b.setAttribute("aria-pressed", on);
    document.body.classList.toggle("tapplays", on);
  }
  function drawSpotify() {
    const on = linked(), tr = now.track;
    const html = on
      ? now.guest === false ? `<p><b>Not on the list.</b></p>` : `<p><b>Connected.</b> ${now.guest && shared() ? "You're on the list. " : ""}${tr ? `${tr.playing ? "Playing now" : "Paused"}: ${esc(tr.t)} · ${esc(tr.as.join(", "))}` : "Nothing is playing now."}</p>`
      : `<p>See where the song you're listening to stands. Spotify only lets in people who are on the list of this page. You'll see right away if you are.</p>`;
    if ($("#spText").dataset.html !== html) { $("#spText").innerHTML = html; $("#spText").dataset.html = html; }
    tapPlays();
    $("#spOff").hidden = !on; $("#spOn").hidden = on && !now.again;
    $("#spOn").textContent = on ? "Connect again" : "Connect Spotify";
    if (now.err || on) $("#spMsg").textContent = now.err || (now.again ? "Playing songs needs one more permission from Spotify. Connect again to allow it." : "");
  }

  // ---------------------------------------------------------------- the settings
  function openSettings() {
    $("#spMsg").textContent = "";
    drawLists(); drawSpotify();
    if (now.guest === false) { now.wait = 0; poll(); }          // added in the meantime?
    $("#listMsg").textContent = ""; $("#addForm").hidden = true; $("#addBtn").hidden = false;
    if (!$("#settings").open) $("#settings").showModal();
  }
  function wire() {
    const dlg = $("#settings");
    $("#gear").addEventListener("click", openSettings);
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg || e.target.closest("#closeSet")) return dlg.close();        // beside it, or the cross
      const t = e.target.closest("[data-open],[data-drop],[data-keep]");
      if (!t) return;
      if (t.dataset.open) return switchTo(t.dataset.open);
      if ("keep" in t.dataset) { store.add(cur); return drawLists(); }
      const x = store.all().lists.find((o) => o.id === t.dataset.drop);
      if (x && confirm(`Forget “${x.title || "this list"}” on this device? You'll need its password again.`)) { store.drop(x.id); drawLists(); }
    });
    dlg.addEventListener("close", () => { $("#pw").value = ""; });
    $("#addBtn").addEventListener("click", () => { $("#addBtn").hidden = true; $("#addForm").hidden = false; $("#pw").focus(); });
    $("#addForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const b = $("#addForm button"), msg = $("#listMsg");
      if (!$("#pw").value.trim()) return;
      b.disabled = true; msg.textContent = "Opening…";
      try {
        const { id, key } = await shareKey($("#pw").value), snap = await open(id, key);
        const title = store.all().lists.find((x) => x.id === id)?.title || snap.title || "", list = toOwn(snap, title);
        cur = { id, key, title };
        $("#remember").checked ? store.add(cur) : store.setCur(null);
        msg.textContent = "";
        dlg.close();
        hooks.replace(list);
      } catch (err) { msg.textContent = err.message; }
      b.disabled = false;
    });
    $("#spOn").addEventListener("click", async () => { now.err = ""; try { await relink(); } catch (err) { $("#spMsg").textContent = err.message; } });
    // The same switch is in the settings of share/ (share/share.js), which sends you here while this says "new".
    $("#look").addEventListener("change", () => { localStorage.removeItem("friends2000-look"); location.href = "share/"; });
    $("#tapPlay").addEventListener("click", () => {
      write(AUTO, read(AUTO) !== true); told.clear(); tapPlays();
      hooks.say(read(AUTO) ? "Tap to play" : "Tap to play off", read(AUTO) ? "A song you open plays on Spotify, in place of what's playing." : "Songs play with their play button again.");
    });
    $("#spOff").addEventListener("click", () => {
      write(SP_STORE, null); write(SP_VERIFIER, null);
      now.track = null; now.hit = {}; now.err = ""; now.guest = null; now.again = false; now.wait = 0;
      clearInterval(now.timer);
      $("#spMsg").textContent = "";
      show(); drawSpotify(); T2kYou.redraw();
    });
    $("#npHold").addEventListener("click", hold);
    $("#npGo").addEventListener("click", () => (go ? hooks.open(...go) : hooks.say(esc(now.track.t), `${esc(now.track.as.join(", "))}. Not in any list.`)));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });
  }
  // h: { kind(), year(), lists() -> { t2k, own }, replace(list), open(kind, song), say(name, text) }
  async function start(h) {
    hooks = h;
    wire();
    tapPlays();
    await finish();
    beat();
  }
  // For the player in Wrapped (js/t2kembed.js): may it play whole songs, its key, and a song in it from `ms` on.
  const whole = () => linked() && (sp.get().scope || "").split(" ").includes("streaming");
  const playIn = (id, uri, ms) => ask("me/player/play?device_id=" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify({ uris: [uri], position_ms: ms }) });
  const relink = () => login((linked() && sp.get().clientId) || CLIENT);
  return { first, start, whole, key: access, playIn, relink, look, came: () => came.size > 0, play, hold, opened, along, sleeve, linked, settings: openSettings, rematch: () => hooks && rematch(), drawn: show };
})();
