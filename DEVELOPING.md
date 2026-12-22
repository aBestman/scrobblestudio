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
share/                the Friends2000 share page for friends: stand-alone (own share.css/share.js, nothing from
                      the app), not cached by sw.js. Lists are share/<id>.json, encrypted (see below)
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
3. **Smoke test**: on the app page, in the console:
   ```js
   await (await import("./tools/smoke.js")).run()
   ```
   It asks the engine everything the pages ask and checks the answers (≈37 checks, all should pass).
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
- **Live** = branch `main`, the `web` folder. Keep it on `main`: the Top 2000 tools commit and push the
  share files there. GitHub Pages builds from `main`. The tag `live-v85` is the way back.
- **DEV** = branch `dev`, its own folder outside OneDrive (a git worktree). Run it on its own port, from any folder:
  ```powershell
  py -m http.server 8766 --bind 127.0.0.1 --directory C:\Users\adria\ScrobbleStudio-dev
  ```
  Open http://localhost:8766/ (share page: /share/?demo). Another port = its own browser storage, apart from live's.
- Never put DEV under abestman.github.io (subfolder or second repo): that's the same origin as the live app, so it
  would share its IndexedDB, localStorage and offline caches.
- **Phone first**: design at 412 × 915, then widen. On the phone itself: USB debugging on, then on the PC
  chrome://inspect/#devices → Port forwarding → 8766 → localhost:8766, and open http://localhost:8766 on the phone.
- Urgent fixes go to `main` and are released there; then merge `main` into `dev`. No version bumps on `dev`.
- Data on the device must stay readable for v85, or going back isn't possible.
- **New look**: glass.css (rules at the top), so far only on top2000.html + js/t2klist.js, next to the old #top2000 page.
  Long lists go in groups of 50 with `content-visibility` on the group: per row it scrolled much slower.
- **Broadcast hours** (`hours` in data/top2000.json, per edition): `last` = the last hour on air (Dutch time), `from` =
  the first position of each hour, one hour back each time. Read from the headings on nporadio2.nl/top2000 (2021-2026;
  25 Dec 00:00 to 31 Dec 24:00, 168 hours each; NPO has none for 2020 and 2010). They come along when the Top 2000 tools read the list from nporadio2.nl; NPO's spreadsheet doesn't have them. Shown unless turned off in Settings (`t2k-broadcast`).
- **Live button** (top2000.html) only shows during the broadcast. On localhost:8766 it's pretended to be 28 Dec 14:30;
  `?now=2026-12-30T08:15` = another moment, `?now=real` = the real time. Anywhere else it's always the real time.
- **Two lists** (top2000.html): tabs at the bottom or swiping; `?list=own` is your own list, made by `Engine.t2k.own()` in
  the same shape as the Top 2000 (most votes first; the edition of a year counts all votes up to that year). It
  opens the encrypted lists of share/ (js/t2klink.js, same localStorage as the share page, so switching there = switching here).
  With none remembered it reads `data/own-test.json`, only on localhost:8766: `{ name, people: [names], lists: [{ who, year, tracks: [[artist, title], ...] }] }`, with the
  names of voters in it. **Never commit that file** (the repo is public; it's in .git/info/exclude). Without it there are no tabs.
- **Stats and Wrapped** (js/t2kyou.js; Wrapped is called `story` in the code and the address, and is all in Dutch: `num()` and `telt()` instead of `fmt()` and `many()`. After the cover comes `calendar()`, the days of the year in one column that `roll()` moves to the week of the Top 2000, with the song `OPEN`. With Spotify linked the first cards are `walled()`, one stage that stays put (`.pair`): the covers of this year's votes, popping up one by one (`popUp()`), which of them made the list (`sift()`), then those as a wheel that stops at your biggest climber, your highest new one (if any) and the one that fell the most, each time after a page of its own with what that was in the whole country, where it keeps turning (`wheel()`; `wheelAt()` draws it at any moment; a swipe to the side there gives the whole list, `sideways()`, and the bubble `.call` asks for it); without it the cards "Stemmen", "In de lift" and "Bergafwaarts" (`flat`). The addresses of the covers are kept in `t2k-spotify-covers`): two tabs about one voter of the own list. Speeds: one for all of Wrapped (`t2k-tempo`) and one per page by its name on top of that (`t2k-tempos`, `kindOf()`); "Kopieer snelheden" on the cover copies them, to put in `LOCKED`. Pages follow your finger and go on or back on a spring (`lean()`, `settle()`); a tap on the turning wheel goes on too. A page with nothing to look at goes on by itself (`auto` on its card, ms), only if you came from the one before and touched nothing; the others give a sign after `URGE` ms (`urge()`: the arrow, or the wheel hops). `facts()` works everything out once; `STATS` (panes) and `STORY`
  (pages) only show it, so something new is one entry there. The page opens on Wrapped when nothing is in the address; the lists say `list=t2k` or `list=own`. Who you are is kept on the device (`t2k-me`). Wrapped plays its songs in a player that nobody sees (js/t2kembed.js), for now with a link too (`INSTEAD`; false = in the Spotify app): whole songs with fades by the Web Playback SDK for who linked with Premium and the permission "streaming", otherwise samples of 30 seconds by the embedded player (never more than that on a phone; `HOW` in js/t2kyou.js says at the names what you hear and what to do), if the list came with Spotify's addresses (`t2k-story-sound` = "0": not) (which years count on which card: above `STORY`). `facts(who, year)` gives the list as it was in that year (only the votes up to then); Wrapped can show any year the voter voted in (`wrapped`), and someone who didn't vote in the latest year gets the cover, the calendar and a page (`skip`) with the way to an earlier year. Matches go by songs in common first, then by share; Wrapped's `pairs` only compare that year's lists. `picture()` draws a card as a 1080 × 1920 image to share; it reads the card itself, so a change in the design (glass.css) may need one there too. Wrapped shows the songs' covers
  (`T2kLink.sleeve()`, never stored). On Stats, `votes()` draws the ring and its list (`FATES`: rising, new, back, unchanged, dropping, out, wildcard; `cut` = what's chosen), `about()` what unfolds under a song;
  `lines()` puts buttons in lines that fill the width (the names here, the badges of both lists). Tabs in general: `ORDER`, `slide()` and `look()` in js/t2klist.js.
- **Old or new look**: `friends2000-look` = "new" makes share/ send you to top2000.html (if a list is remembered); a switch in the settings
  of both pages. Spotify there links with the one `CLIENT` of the site only: no Client IDs of visitors (Spotify's terms, VI.1).
- **Badges as a filter**: the button next to the search box (`drawSort()`), `{ label }` or `{ voter }` in `filter`, `?label=record` in the address.
- **Spotify on top2000.html** (js/t2klink.js): one tap with the Client ID in that file (public by design, no
  secret). Spotify allows the app's owner (needs Premium) + 5 people, added in the Dashboard under User Management; others can log
  in but get a 403, and the page tells them. Or with their own Client ID. The share page's storage, login with `state=t2k` through the app's
  address (js/engine.js hands it over). On DEV the Redirect URI is `http://127.0.0.1:8766/`: Spotify refuses "localhost".
  The play button in an opened song uses the address that came with your list, else looks the song
  up (remembered in `t2k-spotify-tracks`) and plays it on the open Spotify app: needs Premium and two more scopes, which logins of before don't have
  ("Connect again"). The button beside the search, "Play songs when I tap them" (`t2k-play-open`, off by default), does the same for a song you tap; while it's on the lists have no play buttons. The song that's playing is a pill at the bottom with its position; its cover pauses and plays, its text = go there. Test only with a mocked fetch.
- **"you tried so hard..."** (`tried()` in js/t2kyou.js): only for who voted for a song that was in the edition before and is out now; the one that was highest. The line below it (`course()`, `draws()`) is real at every year; the dives in between are for show. On localhost
  everybody else gets the song in `SAMPLE`: **take `SAMPLE` out before a release** (the yearly tool shows the live app on localhost too).
- **Testing while building**: only the pages of Wrapped that changed, with the ones next to them, at phone size (412 × 915), with `tools/slide.js`. The complete check (every page, a small phone, desktop, without Spotify, the images to share, the smoke test) is for a release.
- **Release**: merge `dev` into `main`, run the smoke test, then step 4 above.

### Conventions on the pages
- Top 2000 in text; the small **T2K chip** (`t2kChip(facts)` in app.js) on songs: "T2K #12" (in the latest edition),
  grey "T2K" (only in earlier ones). Tapping it opens the song on the Top 2000 page, everywhere.
- Tap = select / filter / open in place; hold (long press) = Deep Dive. Tapping the same thing again clears it.
- Spotify playlists report with `spotifyReport(r)` (app.js): songs really in the playlist, and bullet lists of
  songs not found, the same Spotify song as another, and added with a different title. The numbers add up.

### The share pages (share/ and top2000.html)
A list is a file `share/<id>.json`: songs with who voted in which year, Top 2000 facts, per-voter numbers and Spotify links,
encrypted with a password. One PBKDF2-SHA256 step (600k, fixed salt) gives 64 bytes: a hash of the first half is the file
name, the second half the AES-GCM key. So **each password opens its own list** on the same page, and the file names give
nothing away. The files are made by the Top 2000 tools, outside this repository (see "Once a year"); `shareKey()` in its
page/shares.js, in share/share.js and in js/t2klink.js must stay the same. Taking a list offline = removing its file.
- The share page ranks the list itself from the votes (same rules as `ballot()` in the tools' page/shares.js), so its year
  chips work. Friends can tick "Remember on this device" (keeps the derived key, never the password, in localStorage
  `friends2000-share` as `{ cur, lists: [{ id, key, title }] }`; the older `{ id, key }` is read as one list). Several
  lists can be kept: Settings (gear) → "Lists on this device" switches or forgets them, "+ Open another list" shows
  the lock screen again (with "Back" and the other remembered lists). The red X still removes everything.
- Colour-scheme tests: `share/?theme=name` loads `share/themes.css` (the original's crisp black/white/red with a neutral palette: mono, neutraal, messing, staal, inkt) for that
  visit only; `share/?demo` opens a made-up list (`share/demo.js`, built from top2000.json; never touches the
  remembered lists) with a bar to flip schemes. The app links all five under the experimental pages. share.css takes
  every colour from `:root` variables, so adopting a scheme = copying its values into `:root`.
- Three views (#lijst, #stemmers, #stats): a bottom tab bar on phones, a rail on the left from 760px. De lijst = cards
  + the list in its own scroll window (10 songs high, at most 70% of the screen); Stemmers = one voter in depth (or
  everyone); Stats = the list against the real Top 2000, from `../data/top2000.json` (public, loaded when Stats
  opens). Our songs are matched to it exactly by where they stood (latest position in its year, else the best).
  Tapping a song in De lijst opens Vergelijk (Stats) with that song in "Zoek een nummer".
- Settings (the gear) links Spotify: paste a Client ID (PKCE login, scope `user-read-currently-playing`, Redirect URI
  = the share page's own address, `state=f2k`) or a temporary access token. Stored in localStorage
  `friends2000-spotify` (the red X forgets it). While linked it polls `me/player/currently-playing` every 10 s (only
  while visible); a new song matching our list (title + artist, remaster/feat. stripped), else the Top2000, becomes
  the song in Zoek een nummer, shown with a "Nu op Spotify" bar. Test only with a mocked fetch.
- Testing without a real password: build a snapshot in the console, encrypt it with a throwaway password the same
  way, and answer the page's fetch of `<id>.json` from memory (nothing written to share/).

### House rules
- Every script/style link in the HTML has `?v=<version>`; every app file is listed in `sw.js` FILES.
  `tools/release.ps1` checks both.
- Save files as UTF-8 **without** byte-order mark (PowerShell's `Set-Content` adds one; use the editor).
- No secrets in the code: Last.fm key, Spotify client id and tokens are entered per person in Settings.
  The one exception is the Spotify Client ID in js/t2klink.js: public by design. Never a Client Secret.
- Commits: author `aBestman <aBestman@users.noreply.github.com>`.

### Once a year: the Top 2000 tools, outside this repository
The vote lists, their Spotify links, the lists for the share pages and new editions of the Top 2000 have an app of their own,
only on the PC: the folder `top2000-tools` next to `web` (`start.bat`; its README has the steps). This repository only gets
what comes out: `share/<id>.json`, `data/top2000.json` and `data/top2000_stats.json`.
- It uses js/engine.js and js/engine-top2000.js from here (`Engine.t2k.pair()` matches the votes with the Top 2000), and
  js/t2klink.js to search Spotify (`T2kLink.look()`). Check it when those change.
- After a new edition: set `T2K_DEFAULT_YEAR` in js/top2000.js and release.
- A list can have some of the years while a voter's own numbers count all of them: their other votes are in the share file's
  `more` (same shape as `songs`), which the list never uses. `ownList()` gives them back as `more` and `extra`; js/t2kyou.js adds
  them for the voter whose Stats or Wrapped is open. Comparing with others always goes by the list's own years.
- A song in a share file has `s: [Spotify id, cover code]` when known, so opening your list costs no searches: `came` in
  js/t2klink.js. Only inside the encrypted files: a public list of links would show which songs were voted for.
- **Archived: the Friends2000 page** (in the app until v100): git tag `archive/friends2000`, files js/friends.js, js/engine-friends.js,
  js/engine-votes.js, `#friends` in index.html, `.fr-*` in style.css. It may come back in another form. Worth keeping: tick any
  people (and years) and the list is worked out on the spot. Not coming back: making and publishing lists, that's in the Top
  2000 tools. The calculation itself lives on in the tools' page/shares.js (`list(names, years)`). What the page kept on a
  device (IndexedDB "votes", "votesKey", "friends", "shares") is still there but unused.
