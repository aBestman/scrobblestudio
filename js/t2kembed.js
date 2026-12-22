// Music in Wrapped, for now also for who has linked Spotify (INSTEAD): Spotify's own embedded player, which nobody sees. Each page puts its song in it
// and it plays along by itself, if "Spotify speelt mee" is on. No login or Client ID needed. Signed in to Spotify in this browser
// (Premium) = whole songs, otherwise samples of 30 seconds.
// - The addresses of the songs come with the encrypted list (T2kLink.look). A page whose song has none: what plays goes on.
// - Unseen means opacity 0 and still on the screen: outside it, or with display: none, the browser lets it sleep and it doesn't
//   load the next song.
// - A browser gives no sound before you've touched the page once; until then it waits for that. If it still refuses (the touch has
//   to be in the player itself), the player shows up once, to be tapped, and disappears when it plays.
// - You can't see what plays, so it's quiet as soon as you leave Wrapped or the browser, and goes on when you're back.
// top2000.html?embed=1 on localhost:8766: this player even with Spotify linked.
window.T2kEmbed = (() => {
  const OPEN = "spotify:track:3VTNVsTTu05dmTsVFrmGpK";          // the song of the calendar (OPEN in js/t2kyou.js), for everyone
  const forced = location.hostname === "localhost" && location.port === "8766" && new URLSearchParams(location.search).has("embed");
  const INSTEAD = true;                                         // a trial: this player with Spotify linked too; false = then the link plays (T2kLink.along)
  const on = () => forced || (T2kLink.linked() ? INSTEAD : T2kLink.came());      // the link still finds the songs and covers
  const REFUSED = 6000;                                         // ms without a sound: the browser wants a tap in the player
  let dock = null, player = null, making = null;                // making: the promise of the player
  let turn = 0, loaded = null, timer = 0;
  let wanted = false, playing = false, resume = false;          // there should be music now; there is; it was cut off by leaving
  let heard = false, asked = false;                             // there has been music; the player has shown itself
  const api = () => new Promise((done, no) => {
    window.onSpotifyIframeApiReady = done;
    const s = document.createElement("script");
    s.src = "https://open.spotify.com/embed/iframe-api/v1"; s.async = true; s.onerror = () => { s.remove(); no(new Error("no player")); };
    document.head.append(s);
  });
  function make(uri) {
    if (!dock) {
      dock = document.createElement("div");
      dock.className = "dock"; dock.innerHTML = "<small>Tik op ▶ voor muziek</small><div></div>";
      document.body.append(dock);
      ask(false);
    }
    return (making ||= api().then((API) => new Promise((done) => {
      API.createController(dock.querySelector("div"), { uri, width: "100%", height: 80 }, (c) => {
        player = c; loaded = uri;
        c.addListener("ready", () => done(c));
        c.addListener("playback_update", ({ data: d }) => {
          playing = !d.isPaused;
          if (!playing || d.isBuffering || !d.position) return;
          heard = true; clearTimeout(timer); ask(false);
          if (!wanted || document.hidden) c.pause();            // it only started after you left
        });
      });
    })).catch((e) => { making = null; throw e; }));
  }
  function ask(yes) { dock.classList.toggle("ask", yes); dock.inert = !yes; }      // the player in sight, or not
  const touched = () => navigator.userActivation?.hasBeenActive ?? true;
  function go(on) {                                             // on: where it was, not from the start
    if (!player || !wanted || document.hidden || !touched()) return;
    if (on) player.resume(); else player.play();
    clearTimeout(timer);
    if (!asked) timer = setTimeout(() => { if (wanted && !playing && !document.hidden) { asked = true; ask(true); } }, REFUSED);
  }
  // The page you're at: its song, or null (what plays goes on). plays: is the sound on?
  async function card(s, plays) {
    const mine = ++turn;
    if (!plays()) return;
    if (dock) ask(false);
    if (!s) return void make(OPEN).catch((e) => console.warn(e));      // on the cover already, so that the calendar starts with music
    await new Promise((r) => setTimeout(r, 350));               // passing by: don't load it
    if (mine !== turn) return;
    try {
      const uri = s.opens ? OPEN : await T2kLink.look(s);
      if (mine !== turn || !uri) return;
      await make(uri);
      if (mine !== turn || (uri === loaded && playing)) return;
      if (uri !== loaded) { loaded = uri; playing = false; player.loadUri(uri); }
      wanted = true;
      go();
    } catch (e) { console.warn(e); }                            // no music, no fuss
  }
  function stop() {                                             // you left Wrapped, or turned the sound off
    turn++; wanted = resume = false; clearTimeout(timer);
    if (dock) ask(false);
    player?.pause();
  }
  // The first touch, when a page was already waiting for it. Not after that: a song that's over stays over.
  for (const t of ["pointerup", "touchend", "keydown"]) addEventListener(t, () => { if (wanted && !heard) setTimeout(() => { if (!heard) go(); }); }, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (!wanted || !player) return;
    if (document.hidden) { resume = playing || !heard; clearTimeout(timer); player.pause(); } else if (resume) { resume = false; go(heard); }
  });
  return { on, card, stop };
})();
