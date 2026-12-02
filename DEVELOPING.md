# Developing Scrobble Studio

A Last.fm dashboard + Spotify playlist maker that runs entirely in the browser (a PWA on GitHub Pages:
https://abestman.github.io/scrobblestudio/). No server, no build step: plain HTML, CSS and JavaScript.
Each person's data and keys stay in their own browser (IndexedDB + localStorage).

## How it fits together

```
index.html            the app: all pages, switched by the address (#scrobbles, #song=…, #top2000, …)
settings.html         Last.fm / Spotify details, import, experimental pages switch
locations.html        weather locations
sw.js                 service worker: offline copy of the app files (list + version number)
style.css             all styling (colours as variables, phone rules in @media blocks)
data/top2000.json     every Top 2000 edition (built by tools/top2000_import.py)

js/engine.js          the "server": data in IndexedDB, Last.fm/Spotify/weather fetching, and every
                      answer the pages need, asked as  await api("/api/<route>?…")
js/engine-top2000.js  engine add-on: Top 2000 lists, matching with your scrobbles, /api/t2k/* routes
js/engine-library.js  engine add-on: data library (Last.fm tags, covers, durations, bios per artist/album/song),
                      filled in the background; /api/library/* routes, Engine.library.item(kind, key)
js/engine-votes.js    engine add-on: Top 2000 vote lists per person per edition (Settings → 5). NPO doesn't let
                      other sites read its pages, so lists come in via the "Read vote list" bookmark (settings.js
                      readVoteListOnNpo → settings.html#votes=…) or pasted page source; songs linked with
                      Engine.t2k.pair(artist, title)
js/nav.js             the side menu (same on every page)
js/app.js             Scrobbles page, Playlist Studio, page switching, shared helpers ($, esc, fmt, toast, …)
js/song.js            Deep Dive page (artist ‹ song › album, skyline, year rings)
js/top2000.js         Top 2000 page
js/race.js            Bar race page
js/songlab.js         Song visual test page (experimental, hidden unless switched on in Settings)
js/settings.js, js/locations.js   their pages
```

Pages never touch the data directly: they ask the engine (`api(...)`) and draw the answer. New features
follow the same pattern: an engine route that returns plain data, and page code that renders it.

### Engine add-ons
Bigger features can live in their own engine file, loaded after `engine.js`. It gets the internals through
`window.Engine` (`E` = data, `songs()`, `songByKey()`, `intArg`, `fail`, …) and adds routes with
`Engine.route("name", (q) => answer)`. See `js/engine-top2000.js` for the example.

### The data
- `E.rows`: every scrobble, oldest first: `{ uts, artist, album, track, key, y, m, ym, ymd, hh, mi, dow, doy }`.
- Ids: song = `key` (lower case `artist\x1ftrack`), artist = its name, album = `artist\x1falbum`.
- Top 2000: song id = its index in `data/top2000.json`; positions per edition (0 = not in it).
  Linked to your songs by artist + title (ignores remaster/live/edit suffixes, brackets, "The", "&" vs "and",
  features and duets).
- Data library (IndexedDB key "library"): `{ artist: {name: rec}, album: {"artist\x1falbum": rec}, song: {key: rec} }`.
  Each rec has `t` (fetched at), `ok` (found on Last.fm), `tags`, `img` (Last.fm image code: any size via
  `https://lastfm.freetls.fastly.net/i/u/<64s|174s|300x300|ar0>/<code>`), and per kind: song `dur listeners plays
  album`, album `tracks listeners plays`, artist `bio similar listeners plays`. Last.fm gives no release dates and
  no artist photos (only a placeholder, which is dropped).
- Top 2000 labels (new, returned, comeback, out, record, top 10/100, climber, crash, streaks, evergreen,
  fresh release) always compare an edition with the one before it. Icons and texts: `T2K_LABEL` in js/top2000.js.

## Working on it

1. **Run it locally** (from the folder *above* `web`, where Scrobbles.csv lives):
   ```powershell
   py -m http.server 8765 --bind 127.0.0.1
   ```
   Open http://127.0.0.1:8765/web/. To get test data in, run this in the browser console:
   ```js
   Studio.importCSV(await (await fetch('/Scrobbles.csv')).text())
   ```
2. **Change things.** Keep comments in plain language, one idea per function.
3. **Smoke test**: on the app page, in the console:
   ```js
   await (await import("./tools/smoke.js")).run()
   ```
   It asks the engine everything the pages ask and checks the answers (≈30 checks, all should pass).
   Also look at the page on a phone-sized window (375 px): nothing may stick out sideways.
4. **Release**:
   ```powershell
   powershell -File tools\release.ps1
   ```
   Checks that every file is in the offline list and has the version number, then bumps the version
   everywhere. (`-Check` only checks.) Then commit and push; GitHub Pages is live after about a minute.
   On the phone: **Full reload**.

### House rules
- Every script/style link in the HTML has `?v=<version>`; every app file is listed in `sw.js` FILES.
  `tools/release.ps1` checks both.
- Save files as UTF-8 **without** byte-order mark (PowerShell's `Set-Content` adds one; use the editor).
- No secrets in the code: Last.fm key, Spotify client id and tokens are entered per person in Settings.
- Commits: author `aBestman <aBestman@users.noreply.github.com>`.

### Yearly: new Top 2000 edition
After the broadcast (late December), once Wikipedia's "Lijst van Radio 2-Top 2000's" is updated:
```powershell
curl.exe -s -o list.wiki "https://nl.wikipedia.org/w/index.php?title=Lijst_van_Radio_2-Top_2000%27s&action=raw"
py -I tools\top2000_import.py list.wiki data\top2000.json
```
The script prints a check per edition (2000 entries, no doubles or gaps). Then release as usual.
