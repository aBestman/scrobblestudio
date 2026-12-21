// TRIAL (DEV only, top2000.html?embed=1): Spotify's own embedded player in Wrapped, for who isn't on the list of this page's
// Spotify app. One player for all cards, above the tabs: each card puts its song in it. Once you've pressed play yourself the
// next cards go on by themselves (a browser doesn't allow sound before that), if "Spotify speelt mee" is on.
// Needs no login or Client ID. It does need Spotify's address of a song; for the trial that's looked up with your own link
// (T2kLink.look), for friends it would have to come with the lists.
window.T2kEmbed = (() => {
  const on = location.hostname === "localhost" && location.port === "8766" && new URLSearchParams(location.search).has("embed");
  let dock = null, player = null, making = null;                // making: the promise of the player
  let turn = 0, loaded = null, playing = false, started = false;
  const note = (t) => { dock.querySelector("small").textContent = t; };
  const api = () => new Promise((done, no) => {
    window.onSpotifyIframeApiReady = done;
    const s = document.createElement("script");
    s.src = "https://open.spotify.com/embed/iframe-api/v1"; s.async = true; s.onerror = () => no(new Error("no player"));
    document.head.append(s);
  });
  function make(uri) {
    return (making ||= api().then((API) => new Promise((done) => {
      API.createController(dock.querySelector("div"), { uri, width: "100%", height: 80 }, (c) => {
        player = c; loaded = uri;
        c.addListener("ready", () => done(c));
        c.addListener("playback_update", ({ data: d }) => {
          playing = !d.isPaused;
          if (playing) started = true;
          if (d.duration) note(d.duration <= 31000 ? "Voorproefje van 30 seconden" : "Heel nummer");
        });
      });
    })).catch((e) => { making = null; throw e; }));
  }
  // The card you're at: its song, or null (the start and the last card: what plays goes on). go: play along?
  async function card(s, go) {
    const mine = ++turn;
    if (!dock) {
      dock = document.createElement("div");
      dock.className = "dock"; dock.innerHTML = "<div></div><small></small>";
      document.body.append(dock);
    }
    dock.hidden = !s && !loaded;
    if (!s) return;
    await new Promise((r) => setTimeout(r, 350));               // passing by: don't load it
    if (mine !== turn) return;
    try {
      const uri = await T2kLink.look(s);
      if (mine !== turn) return;
      if (!uri) { note("Niet gevonden op Spotify"); return; }
      const first = !player, c = await make(uri);
      if (mine !== turn || uri === loaded && !first) return;
      const on = started && go();
      if (uri !== loaded) { loaded = uri; note(""); c.loadUri(uri); }
      if (on) c.play();
    } catch (e) { console.warn(e); if (mine === turn) note("De speler van Spotify laadt niet"); }
  }
  function stop() { turn++; if (playing) player?.pause(); if (dock) dock.hidden = true; }
  // The cover, without a login: what Spotify gives anybody for a link to a song.
  const sleeves = new Map();
  function sleeve(s) {
    if (!sleeves.has(s.id)) sleeves.set(s.id, (async () => {
      const uri = await T2kLink.look(s);
      const r = uri && await fetch("https://open.spotify.com/oembed?url=" + encodeURIComponent(`https://open.spotify.com/track/${uri.split(":").pop()}`));
      return r?.ok ? (await r.json()).thumbnail_url?.replace("ab67616d00001e02", "ab67616d0000b273") || null : null;      // 640 px instead of 300
    })().catch(() => { sleeves.delete(s.id); return null; }));
    return sleeves.get(s.id);
  }
  return { on, card, stop, sleeve };
})();
