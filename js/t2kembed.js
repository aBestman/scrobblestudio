// Music in Wrapped: each page puts its song in a player that nobody sees and it plays along by itself, if "Spotify speelt mee"
// is on. There are two players, both from Spotify:
// - whole(): the Web Playback SDK, for who linked Spotify with Premium (and said yes to "streaming"). Whole songs, also on a
//   phone, and it has a volume: one song fades out, the next one fades in. (On an iPhone a page can't set the volume: no fade.)
// - clips(): the embedded player, for everybody else. No login needed, samples of 30 seconds and no volume. On a phone it never
//   plays more than that, whoever is signed in: Spotify decides so (isMobile in its code).
// If whole() can't (no Premium, not on the list, a browser without protected music) clips() takes over; how() says why.
// - The addresses of the songs come with the encrypted list, or are looked up with the link (T2kLink.look). A page whose song has
//   none: what plays goes on.
// - Unseen means opacity 0 and still on the screen: outside it, or with display: none, the browser lets clips() sleep and it
//   doesn't load the next song.
// - A browser gives no sound before you've touched the page once; until then it waits for that. If it still refuses clips() (the
//   touch has to be in the player itself), that shows up once, to be tapped, and disappears when it plays.
// - You can't see what plays, so it's quiet as soon as you leave Wrapped or the browser, and goes on when you're back.
// top2000.html?embed=1 on localhost:8766: clips() even with Spotify linked.
window.T2kEmbed = (() => {
  const OPEN = "spotify:track:3VTNVsTTu05dmTsVFrmGpK";          // the song of the calendar (OPEN in js/t2kyou.js), for everyone
  const forced = location.hostname === "localhost" && location.port === "8766" && new URLSearchParams(location.search).has("embed");
  const INSTEAD = true;                                         // a trial: these players with Spotify linked too; false = then the Spotify app plays (T2kLink.along)
  const on = () => forced || (T2kLink.linked() ? INSTEAD : T2kLink.came());      // the link still finds the songs and covers
  const REFUSED = 6000;                                         // ms without a sound: the browser wants a tap in the player
  const FROM = 45000;                                           // whole songs start here (ms), past the intro; the one of the calendar at the beginning
  const OUT = 450, IN = 1100;                                   // ms: fading
  let dock = null, player = null, making = null, kind = null;   // making: the promise of the player; kind: which of the two
  let turn = 0, loaded = null, timer = 0;
  let wanted = false, playing = false, resume = false;          // there should be music now; there is; it was cut off by leaving
  let heard = false, asked = false;                             // there has been music; the player has shown itself
  let failed = "";                                              // why whole() can't: "premium", "guest", "browser", "again"
  const can = () => !forced && !failed && T2kLink.whole();
  const how = () => (can() ? "whole" : failed || (T2kLink.linked() ? "again" : "clips"));
  const script = (src, ready) => new Promise((done, no) => {
    window[ready] = done;
    const s = document.createElement("script");
    s.src = src; s.async = true; s.onerror = () => { s.remove(); no(new Error("browser")); };
    document.head.append(s);
  });
  function sounds(yes) {                                        // what the player says it does
    playing = yes;
    if (!yes) return;
    heard = true; clearTimeout(timer); if (dock) ask(false);
    if (!wanted || document.hidden) player?.pause();            // it only started after you left
  }

  // ---------------------------------------------------------------- the two players: { loadUri, play, pause, resume, close }
  async function clips(uri) {
    dock = document.createElement("div");
    dock.className = "dock"; dock.innerHTML = "<small>Tik op ▶ voor muziek</small><div></div>";
    document.body.append(dock);
    ask(false);
    const API = window.SpotifyIframeApi ||= await script("https://open.spotify.com/embed/iframe-api/v1", "onSpotifyIframeApiReady");
    return new Promise((done) => API.createController(dock.querySelector("div"), { uri, width: "100%", height: 80 }, (c) => {
      c.close = () => { c.destroy?.(); dock?.remove(); dock = null; };
      c.addListener("ready", () => done(c));
      c.addListener("playback_update", ({ data: d }) => { if (d.isPaused) sounds(false); else if (!d.isBuffering && d.position) sounds(true); else playing = true; });
    }));
  }
  async function whole(first) {
    if (!window.Spotify?.Player) await script("https://sdk.scdn.co/spotify-player.js", "onSpotifyWebPlaybackSDKReady");
    let uri = first, run = 0, level = 0, fading = 0, up = 0, started = false;
    const p = new Spotify.Player({ name: "Wrapped", volume: 0, getOAuthToken: (give) => T2kLink.key().then((k) => k && give(k)) });
    const fade = (to, ms) => new Promise((done) => {
      clearInterval(fading);
      const from = level, t0 = performance.now();
      if (from === to) return done();
      fading = setInterval(() => {
        const x = Math.min(1, (performance.now() - t0) / ms);
        level = from + (to - from) * x;
        p.setVolume(level * level).catch(() => {});             // squared: evenly for the ear
        if (x === 1) { clearInterval(fading); done(); }
      }, 50);
    });
    const rise = () => { clearTimeout(up); started = false; fade(1, IN); };
    const c = {
      loadUri(u) { uri = u; },
      async play() {
        const mine = ++run, it = uri, order = () => T2kLink.playIn(id, it, it === OPEN ? 0 : FROM);
        clearTimeout(up); started = false;
        try {
          if (playing) await fade(0, OUT); else { clearInterval(fading); level = 0; p.setVolume(0).catch(() => {}); }
          if (mine !== run) return;
          started = true;                                       // from now on: the first sound is the new song
          try { await order(); } catch (e) {
            if (e.message !== "closed" || mine !== run) throw e;
            await new Promise((r) => setTimeout(r, 900));       // Spotify doesn't know this player yet
            if (mine !== run) return;
            await order();
          }
          if (mine !== run) return void (wanted || p.pause());
          up = setTimeout(rise, 1500);                          // in case it doesn't say that it plays
        } catch (e) {
          if (mine !== run) return;
          if (["premium", "guest", "again"].includes(e.message)) giveUp(e.message); else console.warn(e);
        }
      },
      async pause() {
        const mine = ++run;
        clearTimeout(up); started = false;
        if (!document.hidden) await fade(0, OUT);               // in a hidden page the fading would take seconds
        if (mine === run) await p.pause().catch(() => {});
      },
      async resume() { ++run; await p.resume().catch(() => {}); rise(); },
      touch: () => p.activateElement?.()?.catch?.(() => {}),
      close() { ++run; clearTimeout(up); clearInterval(fading); p.disconnect(); },
    };
    let id = null;
    return new Promise((done, no) => {
      const wrong = (why) => () => { no(new Error(why)); if (player === c) giveUp(why); };
      p.addListener("ready", ({ device_id }) => { id = device_id; done(c); });
      p.addListener("initialization_error", wrong("browser"));
      p.addListener("authentication_error", wrong("again"));
      p.addListener("account_error", wrong("premium"));
      p.addListener("player_state_changed", (s) => {
        const yes = Boolean(s && !s.paused && !s.loading);
        if (yes && started) rise();
        sounds(yes);
      });
      p.connect().then((ok) => ok || no(new Error("browser")), () => no(new Error("browser")));
      setTimeout(() => no(new Error("browser")), 12000);
    }).catch((e) => { c.close(); throw e; });
  }

  // ---------------------------------------------------------------- which one, and what it has to do
  function make(uri) {
    const k = can() ? "whole" : "clips";
    if (making && kind !== k) drop();                           // linked, or unlinked, in the meantime
    if (making) return making;
    kind = k;
    const mine = (making = (k === "whole" ? whole : clips)(uri).then((c) => { if (making !== mine) { c.close(); throw new Error("late"); } player = c; loaded = uri; return c; }, (e) => {
      if (making !== mine) throw e;
      if (k === "clips") { drop(); throw e; }
      fail(e.message); drop();
      return make(uri);
    }));
    return mine;
  }
  function drop() { const c = player; player = making = kind = null; loaded = null; playing = false; clearTimeout(timer); c?.close(); if (dock) { dock.remove(); dock = null; } }
  function fail(why) { failed = why; dispatchEvent(new Event("t2k-how")); }      // js/t2kyou.js shows it at the names
  function giveUp(why) {                                        // whole() can't after all: the same song as a sample
    const uri = loaded;
    fail(why); drop();
    make(uri).then(() => go()).catch((e) => console.warn(e));
  }
  function ask(yes) { dock.classList.toggle("ask", yes); dock.inert = !yes; }      // the player in sight, or not
  const touched = () => navigator.userActivation?.hasBeenActive ?? true;
  function go(on) {                                             // on: where it was, not from the start
    if (!player || !wanted || document.hidden || !touched()) return;
    if (on) player.resume(); else player.play();
    clearTimeout(timer);
    if (dock && !asked) timer = setTimeout(() => { if (dock && wanted && !playing && !document.hidden) { asked = true; ask(true); } }, REFUSED);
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
      if (mine !== turn || (uri === loaded && playing && wanted)) return;
      if (uri !== loaded) { loaded = uri; if (dock) playing = false; player.loadUri(uri); }
      wanted = true;
      go();
    } catch (e) { console.warn(e); }                            // no music, no fuss
  }
  function stop() {                                             // you left Wrapped, or turned the sound off
    turn++; clearTimeout(timer);
    if (dock) ask(false);
    if (wanted) player?.pause();
    wanted = resume = false;
  }
  // The first touch, when a page was already waiting for it. Not after that: a song that's over stays over.
  for (const t of ["pointerup", "touchend", "keydown"]) addEventListener(t, () => { if (!heard) player?.touch?.(); if (wanted && !heard) setTimeout(() => { if (!heard) go(); }); }, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (!wanted || !player) return;
    if (document.hidden) { resume = playing || !heard; clearTimeout(timer); player.pause(); } else if (resume) { resume = false; go(heard); }
  });
  const again = () => { failed = ""; drop(); };                 // try whole songs once more
  return { on, card, stop, how, again };
})();
