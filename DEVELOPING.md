# Developing Scrobble Studio

A Last.fm dashboard + Spotify playlist maker that runs entirely in the browser (a PWA on GitHub Pages:
https://abestman.github.io/scrobblestudio/). No server, no build step: plain HTML, CSS and JavaScript.
Each person's data and keys stay in their own browser (IndexedDB + localStorage).

## How it fits together

```
index.html            the app: all pages, switched by the address (#scrobbles, #song=…, #top2000, …)
settings.html         Last.fm / Spotify details, import, experimental pages switch
locations.html        forwards to settings.html#weather (old links); weather locations are a Settings section
sw.js                 service worker: offline copy of the app files (list + version number)
style.css             all styling (colours as variables, phone rules in @media blocks)
data/top2000.json     every Top 2000 edition (made outside this repository, see "Once a year")
data/top2000_stats.json  NPO's top 10 per municipality and age group, by song id (same)
data/top2000_artists.json  where the artists of the Top 2000 come from (same)

js/engine.js          the "server": data in IndexedDB, Last.fm/Spotify/weather fetching, and every
                      answer the pages need, asked as  await api("/api/<route>?…")
js/engine-tidy.js     engine add-on: one name per song / album / artist when the scrobbles load (remaster and
                      radio-edit labels, feat. credits, deluxe editions, singles and compilations to the own
                      album). Stored scrobbles are untouched; Settings → Your scrobbles shows what changed and switches it off
js/engine-top2000.js  engine add-on: Top 2000 lists, matching with your scrobbles, /api/t2k/* routes
js/engine-library.js  engine add-on: data library (Last.fm tags, covers, durations, bios per artist/album/song),
                      filled in the background; /api/library/* routes, Engine.library.item(kind, key)
js/nav.js             the side menu (same on every page)
js/app.js             Scrobbles page, Playlist Studio, page switching, shared helpers ($, esc, fmt, toast, …)
js/song.js            Deep Dive page (artist ‹ song › album, skyline, year rings)
js/top2000.js         Top 2000 page
share/, top2000.html  only send visitors on to Friends2000, a website of its own (see "Friends2000")
js/race.js            Bar race page
js/songlab.js         Song visual test page (experimental, hidden unless switched on in Settings)
js/settings.js        Settings page (collapsible sections, Check Spotify); js/locations.js = its Weather section
```

Pages never touch the data directly: they ask the engine (`api(...)`) and draw the answer. New features
follow the same pattern: an engine route that returns plain data, and page code that renders it.

### Engine add-ons
Bigger features can live in their own engine file, loaded after `engine.js`. It gets the internals through
`window.Engine` (`E` = data, `songs()`, `songByKey()`, `intArg`, `fail`, …) and adds routes with
`Engine.route("name", (q) => answer)`. See `js/engine-top2000.js` for the example.

### The data
- `E.rows`: every scrobble, oldest first, with tidy names (engine-tidy.js; `E.raw` is as stored): `{ uts, artist, album, track, key, y, m, ym, ymd, hh, mi, dow, doy }`, plus `artists` (all of them, main first)
  when a scrobble counts for more than one artist ("A feat. B"). Per-artist counting goes through `artistKey(r)` and
  `each(k, fn)` in engine.js, so a collab counts for each artist but stays one scrobble.
- Ids: song = `key` (lower case `artist\x1ftrack`), artist = its name, album = `artist\x1falbum`.
- Top 2000: song id = its index in `data/top2000.json`; positions per edition (0 = not in it).
  Linked to your songs by artist + title (ignores remaster/live/edit suffixes, brackets, "The", "&" vs "and",
  features and duets).
- Top 2000 statistics (`data/top2000_stats.json`, only 2026 so far): `{ source, extra, editions: { "2026": { places:
  [[name, province, [[song id, pct, men, women, other] × 10]]], ages: [[label, [[song id, pct] × 10]]], missing } } }`.
  Loaded on demand by route `t2k/stats` (`place=`, `age=` or `id=`; nothing = what there is). No page uses it yet.
  A negative song id = a song that was never in the Top 2000: -1 is `extra[0]`.
- Where artists come from (`data/top2000_artists.json`, made with `top2000-tools/artist_origins.py`): `{ source, countries: { code: [Dutch
  name, English name] }, artists: [[name,
  person 0/1, country, place, place's country, lat, lon, "formed" | "born" | "based", MusicBrainz id]], by: { "artist as in
  top2000.json": [index in artists] } }`; a duet has more than one. Route `t2k/origins` (`artist=`, `id=`, `country=`; nothing =
  everybody, with song ids). Wrapped's map counts this year's votes per country with `Engine.t2k.countries(artist)`. Artists that only got votes and never were in the Top 2000 are NOT in it (that
  would show the votes): those are in `votes-db/artist_origins.json`, outside this repository.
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
3. **Test**, by itself in half a minute (needs Chrome or Edge, and the folder Top2000 of Friends2000 for the browser part):
   ```powershell
   py -I tools\test.py
   ```
   Loads Scrobbles.csv into an empty browser, runs the smoke test and opens every page on phone and desktop. Only the smoke test, on the app page, in the console:
   ```js
   await (await import("./tools/smoke.js")).run()
   ```
   It asks the engine everything the pages ask and checks the answers (57 checks, all should pass).
   Also look at the page on a phone-sized window (375 px): nothing may stick out sideways.
4. **Release**:
   ```powershell
   powershell -File tools\release.ps1
   ```
   Checks that every file is in the offline list and has the version number, then bumps the version
   everywhere. (`-Check` only checks.) Then commit and push; GitHub Pages is live after about a minute.
   On the phone: **Full reload**.

### The DEV version (branch `dev`, from 2026-12-20)
The redesign and its fixes are built next to the live app, not in it:
- **Live** = branch `main`, the `web` folder. Keep it on `main`: a new edition of the
  Top 2000 is written there. GitHub Pages builds from `main`. The tag `live-v85` is the way back.
- **DEV** = branch `dev`, its own folder outside OneDrive (a git worktree). Run it on its own port, from any folder:
  ```powershell
  py -m http.server 8766 --bind 127.0.0.1 --directory C:\Users\adria\ScrobbleStudio-dev
  ```
  Open http://localhost:8766/. Another port = its own browser storage, apart from live's.
- Never put DEV under abestman.github.io (subfolder or second repo): that's the same origin as the live app, so it
  would share its IndexedDB, localStorage and offline caches.
- **Phone first**: design at 412 × 915, then widen. On the phone itself: USB debugging on, then on the PC
  chrome://inspect/#devices → Port forwarding → 8766 → localhost:8766, and open http://localhost:8766 on the phone.
- Urgent fixes go to `main` and are released there; then merge `main` into `dev`. No version bumps on `dev`.
- Data on the device must stay readable for v85, or going back isn't possible.
- **Broadcast hours** (`hours` in data/top2000.json, per edition): `last` = the last hour on air (Dutch time), `from` =
  the first position of each hour, one hour back each time. Read from the headings on nporadio2.nl/top2000 (2021-2026;
  25 Dec 00:00 to 31 Dec 24:00, 168 hours each; NPO has none for 2020 and 2010). They come along when the Top 2000 tools read the list from nporadio2.nl; NPO's spreadsheet doesn't have them. Shown unless turned off in Settings (`t2k-broadcast`).
- **Release**: merge `dev` into `main`, run `tools\test.py`, then step 4 above.

### Conventions on the pages
- Top 2000 in text; the small **T2K chip** (`t2kChip(facts)` in app.js) on songs: "T2K #12" (in the latest edition),
  grey "T2K" (only in earlier ones). Tapping it opens the song on the Top 2000 page, everywhere.
- Tap = select / filter / open in place; hold (long press) = Deep Dive. Tapping the same thing again clears it.
- Spotify playlists report with `spotifyReport(r)` (app.js): songs really in the playlist, and bullet lists of
  songs not found, the same Spotify song as another, and added with a different title. The numbers add up.

### Friends2000
Wrapped, the lists of friends and the new look of the Top 2000 moved to https://abestman.github.io/Top2000/ on 2026-12-23: repository
aBestman/Top2000, folder `Top2000` in the user folder, with a DEVELOPING.md of its own. Build them there, not here.
- `share/` and `top2000.html` here only forward (top2000.html with its `?query`), for old links and icons on home screens. Keep them.
- Same origin, so the same localStorage (remembered lists, the Spotify link) and the same cache storage: sw.js may only delete `ss-` caches.
- Its code and lists were taken out here after v109; v108 (dae3c60) has everything as it was. `share/` keeps its manifest and icons for home screens.

What the two apps share, and who owns it:
| What | Owner | Here |
|---|---|---|
| Top 2000: `data/top2000.json`, `data/top2000_artists.json` | Friends2000 | a copy; `tools/release.ps1` takes over what changed, `-Check` says so when they differ. Never edit it here |
| NPO's statistics: `data/top2000_stats.json` | Scrobble Studio | only here; points at the song ids of top2000.json |
| Vote lists: `lists/<id>.json`, encrypted | Friends2000 | no copy; read them from there (below) |
| Matching, labels, `own()` | both | js/engine-top2000.js here, js/lists.js there: a fix belongs in both |

**Vote lists** aren't used here yet, but everything for it is there. Same origin, so a page here can open the lists this device remembers:
1. `localStorage["friends2000-share"]` = `{ cur, lists: [{ id, key, title }] }`. Only read it: Friends2000 writes it.
2. Fetch `/Top2000/lists/<id>.json` and decrypt it with `key` (AES-GCM): `open()` in Friends2000's js/t2klink.js, 10 lines.
3. `toOwn()` there turns it into what `Engine.t2k.own()` takes; that gives a list in the same shape as the Top 2000. `Engine.t2k.pair(artist, title)`
   also gives your scrobbled song (`key`, `plays`). On localhost there are no lists: use made-up votes, as in tools/smoke.js.
Names and votes never go in this repository, also not as an example.

### House rules
- Every script/style link in the HTML has `?v=<version>`; every app file is listed in `sw.js` FILES.
  `tools/release.ps1` checks both.
- Save files as UTF-8 **without** byte-order mark (PowerShell's `Set-Content` adds one; use the editor).
- No secrets in the code: Last.fm key, Spotify client id and tokens are entered per person in Settings.
  Never a Client Secret.
- Commits: author `aBestman <aBestman@users.noreply.github.com>`.

### Once a year: the Top 2000 tools, outside this repository
The vote lists, their Spotify links, the lists for Friends2000 and new editions of the Top 2000 have an app of their own,
only on the PC: the folder `top2000-tools` next to `web` (`start.bat`; its README has the steps). It works with the folder of
Friends2000; this repository only gets `data/top2000.json` (the same file) and `data/top2000_stats.json`. It uses port 8766 too, so not both at once.
- After a new edition: set `T2K_DEFAULT_YEAR` in js/top2000.js and release.
- **Archived: the Friends2000 page** (in the app until v100): git tag `archive/friends2000`, files js/friends.js, js/engine-friends.js,
  js/engine-votes.js, `#friends` in index.html, `.fr-*` in style.css. It may come back in another form. Worth keeping: tick any
  people (and years) and the list is worked out on the spot. Not coming back: making and publishing lists, that's in the Top
  2000 tools. The calculation itself lives on in the tools' page/shares.js (`list(names, years)`). What the page kept on a
  device (IndexedDB "votes", "votesKey", "friends", "shares") is still there but unused.
