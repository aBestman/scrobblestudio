"""Scrobble Studio - Top 2000 vote list database builder (runs on the PC, not in the app).

Keeps one database of NPO Top 2000 vote lists ("stemlijsten") per person per edition, and publishes it
encrypted for the app (web/data/votes.enc.json). The app opens it with a password.

The database lives OUTSIDE the app and outside git:  <project>/votes-db/votes.json

Commands (run from anywhere):
  py tools/votes_builder.py table FILE                    rows: Year <tab> Name <tab> Artist <tab> Title
  py tools/votes_builder.py whatsapp ZIP [ZIP ...]        vote list links from WhatsApp chat exports
  py tools/votes_builder.py url URL NAME [YEAR]           one vote list link
  py tools/votes_builder.py fetch                         read every link that isn't read yet from npo.nl
  py tools/votes_builder.py alias NAME PERSON             NAME (as in a chat or table) is PERSON
  py tools/votes_builder.py people                        who's in it, per year
  py tools/votes_builder.py dupes                         songs that look like the same song spelled differently
  py tools/votes_builder.py same "ARTIST|TITLE" "ARTIST|TITLE"       the first is the second: rewrite it (and
                                                          every later list that spells it the first way)
  py tools/votes_builder.py different "ARTIST|TITLE" "ARTIST|TITLE"  not the same song: stop warning about it
  py tools/votes_builder.py publish [OUT]                 encrypt for the app (asks for the password; checks
                                                          for duplicates first)

WhatsApp exports are read in memory only: nothing is unpacked to disk, and only the vote list links (with
who shared them and the edition year) are kept. Only first names are kept ("Hanneke Ooms" -> "Hanneke"). Links to the old vote site (stem.nporadio2.nl, 2019-2023)
can't be read any more; they're counted, not kept.
"""
import base64, datetime, getpass, io, json, os, re, sys, time, urllib.request, zipfile
from pathlib import Path

# The Windows console cannot show every character (emoji in chat names): never crash on that.
for _s in (sys.stdout, sys.stderr):
    try: _s.reconfigure(encoding="utf-8", errors="replace")
    except Exception: pass

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parent.parent                       # .../ScrobblerStudio
DB_PATH = PROJECT / "votes-db" / "votes.json"
DEFAULT_OUT = HERE.parent / "data" / "votes.enc.json"
ITERATIONS = 600_000

NEW_LINK = re.compile(r"https?://(?:www\.)?npo\.nl/luister/stem/([^/\s]+)/inzending/([A-Za-z0-9-]+)")
OLD_LINK = re.compile(r"https?://stem\.nporadio2\.nl/[^/\s]+/share/[0-9a-f]{20,}")
# Android "07/12/2026, 18:34 - Name: msg"   iPhone "[12/8/25, 7:55:27 AM] Name: msg"
START = re.compile(r"^[‎‏]?\[?(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}),? (\d{1,2}:\d{2}(?::\d{2})?(?:[\s ]?[AaPp]\.?[Mm]\.?)?)\]?(?: -)? ([^:]{1,60}?): (.*)$")


# ------------------------------------------------------------------ the database
# {"v":1, "aliases": {"name in chat/table (lower case)": "Person"},
#  "lists": {id: {"id", "who", "year", "source": "npo"|"table", "url", "tracks": [[artist, title, free]],
#                 "npo_name", "status": "new"|"read"|"error", "fetched"}}}
def load():
    if not DB_PATH.exists():
        return {"v": 1, "first_names": True, "aliases": {}, "lists": {}}
    db = json.loads(DB_PATH.read_text(encoding="utf-8"))
    if not db.get("first_names"):                      # older database: drop the last names it still has
        for l in db["lists"].values():
            l["who"], l["npo_name"] = first_name(l["who"]), first_name(l["npo_name"])
        aliases = {}
        for k, v in db["aliases"].items():
            k = first_name(k).lower()
            if k != v.lower():
                aliases[k] = v
        db["aliases"], db["first_names"] = aliases, True
        save(db)
    return db

def first_name(name):
    """Only the first name is kept: "Hanneke Ooms" -> "Hanneke", "Jan-Willem" stays, "~ Sven" -> "Sven"."""
    words = str(name or "").strip().lstrip("~").split()
    return words[0] if words else ""

def save(db):
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = DB_PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps(db, ensure_ascii=False, indent=1), encoding="utf-8")
    for attempt in range(20):          # OneDrive briefly locks the file while it syncs it
        try:
            tmp.replace(DB_PATH)
            return
        except PermissionError:
            if attempt == 19: raise
            time.sleep(0.5)

def person(db, who):
    who = first_name(who) or "?"
    return db["aliases"].get(who.lower(), who)

def link_year(slug, fallback=None):
    years = [y for y in re.findall(r"20\d{2}", slug) if y != "2000"]   # "top-2000" is the name, not a year
    return int(years[-1]) if years else fallback

def add_link(db, url_match, who, year_fallback=None):
    slug, sid = url_match.group(1), url_match.group(2)
    if sid in db["lists"]:
        return False
    year = link_year(slug, year_fallback)
    if not year:
        raise SystemExit(f"No edition year in {url_match.group(0)}: give it as YEAR.")
    db["lists"][sid] = {"id": sid, "who": first_name(who) or "?", "year": year, "source": "npo", "status": "new", "tracks": [],
                        "url": f"https://npo.nl/luister/stem/{slug}/inzending/{sid}", "npo_name": "", "fetched": None}
    return True


# ------------------------------------------------------------------ input 1: a table
def cmd_table(path):
    db, added, rows, skipped = load(), 0, 0, 0
    text = Path(path).read_text(encoding="utf-8-sig")
    groups = {}
    for line in text.splitlines():
        if not line.strip():
            continue
        cells = [c.strip().strip('"') for c in (line.split("\t") if "\t" in line else line.split(";"))]
        if len(cells) < 4 or not cells[0].isdigit() or not all(cells[1:4]):
            skipped += 1
            continue
        rows += 1
        g = groups.setdefault((first_name(cells[1]), int(cells[0])), {"tracks": [], "seen": set()})
        key = (cells[2] + "\x1f" + cells[3]).lower()
        if key not in g["seen"]:
            g["seen"].add(key)
            g["tracks"].append([cells[2], cells[3], 0])
    for (who, year), g in groups.items():
        lid = f"table:{who.lower()}:{year}"
        if lid in db["lists"]:
            continue
        db["lists"][lid] = {"id": lid, "who": who, "year": year, "source": "table", "status": "read",
                            "tracks": g["tracks"], "url": "", "npo_name": "", "fetched": None}
        added += 1
    apply_fixes(db)
    save(db)
    print(f"{rows} rows ({skipped} skipped) -> {len(groups)} lists, {added} new.")


# ------------------------------------------------------------------ input 2: WhatsApp exports (in memory)
def cmd_whatsapp(*zips):
    db, total_new, total_old = load(), 0, 0
    for zp in zips:
        found = new = old = 0
        with zipfile.ZipFile(zp) as z:                 # read in memory; nothing is written to disk
            for member in z.namelist():
                if not member.lower().endswith(".txt"):
                    continue
                text = io.TextIOWrapper(z.open(member), encoding="utf-8-sig", errors="replace").read()
                sender, date = None, ""
                for line in text.splitlines():
                    m = START.match(line)
                    if m:
                        date, sender, body = m.group(1), m.group(3).strip().lstrip("~").strip(), m.group(4)
                    else:
                        body = line
                    y = date.split("/")[-1].split("-")[-1].split(".")[-1] if date else ""
                    year = int(("20" + y) if len(y) == 2 else y) if y.isdigit() else None
                    for lm in NEW_LINK.finditer(body):
                        found += 1
                        new += add_link(db, lm, sender or "?", year)
                    old += len(OLD_LINK.findall(body))
                del text                                   # nothing of the chat is kept
        total_new += new; total_old += old
        print(f"{Path(zp).name}: {found} vote list links, {new} new; {old} links to the old site (not kept)")
    save(db)
    print(f"Added {total_new} links. Run 'fetch' to read them.")


# ------------------------------------------------------------------ input 3: one URL
def cmd_url(url, who, year=None):
    db = load()
    m = NEW_LINK.search(url) or sys.exit("That isn't an npo.nl vote list link (npo.nl/luister/stem/…/inzending/…).")
    print("Added." if add_link(db, m, who, int(year) if year else None) else "Already in the database.")
    save(db)


# ------------------------------------------------------------------ reading the lists from npo.nl
def read_page(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (ScrobbleStudio vote list reader)"})
    html = urllib.request.urlopen(req, timeout=30).read().decode("utf-8", "replace")
    s = html.replace('\\"', '"').replace("\\\\", "\\")
    a = s.find('"tracks":[')
    if a < 0:
        raise ValueError("no vote list on the page")
    i, d = a + 9, 0
    while i < len(s):
        if s[i] == "[":
            d += 1
        elif s[i] == "]":
            d -= 1
            if d == 0:
                break
        i += 1
    tracks = json.loads(s[a + 9:i + 1])
    who = re.search(r'"userName":"([^"]*)"', s)
    return [[t.get("artist", ""), t.get("title", ""), 1 if t.get("freeChoice") else 0] for t in tracks], (who.group(1) if who else "")

def cmd_fetch():
    db = load()
    todo = [l for l in db["lists"].values() if l["source"] == "npo" and l["status"] != "read"]
    print(f"{len(todo)} lists to read.")
    for n, l in enumerate(todo, 1):
        try:
            l["tracks"], l["npo_name"] = read_page(l["url"])
            l["npo_name"] = first_name(l["npo_name"])
            l["status"], l["fetched"] = "read", datetime.date.today().isoformat()
            print(f"  {n}/{len(todo)} {person(db, l['who'])} {l['year']}: {len(l['tracks'])} songs"
                  + (f" (NPO name {l['npo_name']})" if l["npo_name"] else ""))
        except Exception as e:                       # keep going; try again next time
            l["status"] = "error"
            print(f"  {n}/{len(todo)} {l['who']} {l['year']}: FAILED ({e})")
        save(db)
        time.sleep(1.0)                                # be gentle with npo.nl
    fixed = apply_fixes(db)
    save(db)
    if fixed:
        print(f"{fixed} songs spelled the known wrong way: rewritten.")
    d = find_dupes(db)
    if d:
        print(f"\n{len(d)} songs may be spelled in more than one way: see 'dupes'.")


# ------------------------------------------------------------------ names
def cmd_alias(name, to):
    db = load()
    db["aliases"][first_name(name).lower()] = to.strip()
    save(db)
    print(f'"{name}" is now {to}.')

def cmd_people():
    db = load()
    people = {}
    for l in db["lists"].values():
        p = people.setdefault(person(db, l["who"]), {})
        p.setdefault(l["year"], []).append(l)
    for name in sorted(people, key=str.lower):
        names = sorted({l["who"] for ls in people[name].values() for l in ls} | {l["npo_name"] for ls in people[name].values() for l in ls if l["npo_name"]})
        print(f"{name}   (as: {', '.join(names)})")
        for y in sorted(people[name]):
            for l in people[name][y]:
                state = f"{len(l['tracks'])} songs" if l["status"] == "read" else l["status"]
                print(f"    {y}  {l['source']:5}  {state}")


# ------------------------------------------------------------------ duplicate songs
# The app counts a song once when artist + title match after the same clean-up as below (or when both pair with the
# same Top 2000 song). Different spellings ("Reptillia", "Blof" vs "BLØF", "Nick Cave" vs "Nick Cave & The Bad
# Seeds") would count as two songs. db["songs"] = {"fix": {key: [artist, title]}, "different": [[key, key]]}:
# "fix" rewrites a spelling (now and in every list read later), "different" silences a warning for two real songs.
import difflib, unicodedata

def _fold(s):
    s = unicodedata.normalize("NFD", str(s or ""))
    return "".join(c for c in s if not unicodedata.combining(c)).lower()

def plain(s):
    """Same clean-up as the app (engine-friends.js plain): no accents/case/brackets/" - remaster"/punctuation/"the"."""
    s = re.sub(r"\s*[(\[][^)\]]*[)\]]", " ", _fold(s))
    s = re.sub(r"\s+[-–]\s+.*$", "", s).replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    return re.sub(r"^the ", "", s)

def song_key(artist, title):
    return plain(artist) + "|" + plain(title)

def _artists(a):
    parts = re.split(r"\s*(?:,|&|\+|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b|\bmet\b|\band\b|\ben\b|\bx\b|\bvs\.?)\s*",
                     re.sub(r"[()\[\]]", " ", _fold(a)))
    return {re.sub(r"^the ", "", re.sub(r"[^a-z0-9]+", " ", p).strip()) for p in parts if p.strip()} - {""}

def songs_cfg(db):
    return db.setdefault("songs", {"fix": {}, "different": []})

def apply_fixes(db):
    """Rewrite every spelling that has a fix. Returns how many songs changed."""
    fix, n = songs_cfg(db)["fix"], 0
    for l in db["lists"].values():
        for t in l["tracks"]:
            to = fix.get(song_key(t[0], t[1]))
            if to and (t[0], t[1]) != tuple(to):
                t[0], t[1] = to[0], to[1]; n += 1
    return n

def find_dupes(db):
    """Groups of spellings that look like one song: [[(artist, title, count), ...], ...], most used first."""
    count = {}
    for l in db["lists"].values():
        for t in l["tracks"]:
            count[(t[0], t[1])] = count.get((t[0], t[1]), 0) + 1
    different = {frozenset(p) for p in songs_cfg(db)["different"]}
    spell = list(count)
    parent = {s: s for s in spell}
    def root(s):
        while parent[s] != s: s = parent[s]
        return s
    def link(a, b):
        ka, kb = song_key(*a), song_key(*b)
        if ka != kb and frozenset((ka, kb)) not in different: parent[root(a)] = root(b)
    for i, a in enumerate(spell):
        pa_t, pa_a, arts_a = plain(a[1]), plain(a[0]), _artists(a[0])
        for b in spell[i + 1:]:
            pb_t, pb_a = plain(b[1]), plain(b[0])
            if (pa_a, pa_t) == (pb_a, pb_t):
                continue                                       # the app already sees these as one song
            same_title = pa_t == pb_t
            similar_title = difflib.SequenceMatcher(None, pa_t, pb_t).ratio() > 0.85 or (
                min(len(pa_t), len(pb_t)) > 4 and (pa_t in pb_t or pb_t in pa_t))
            shared_artist = bool(arts_a & _artists(b[0]))
            similar_artist = difflib.SequenceMatcher(None, pa_a, pb_a).ratio() > 0.7
            if (same_title and (shared_artist or similar_artist)) or (similar_title and (pa_a == pb_a or shared_artist)):
                link(a, b)
    groups = {}
    for s in spell:
        groups.setdefault(root(s), []).append(s)
    return [sorted(((a, t, count[(a, t)]) for a, t in g), key=lambda x: -x[2])
            for g in groups.values() if len({song_key(a, t) for a, t in g}) > 1]

def print_dupes(dupes):
    for g in dupes:
        print("  " + "  =?  ".join(f'"{a}|{t}" ({n}x)' for a, t, n in g))

def _spelling(arg):
    if "|" not in arg:
        sys.exit(f'Write a song as "ARTIST|TITLE" (got {arg!r}).')
    a, t = arg.split("|", 1)
    return a.strip(), t.strip()

def cmd_dupes():
    db = load()
    d = find_dupes(db)
    if not d:
        return print("No duplicate spellings found.")
    print(f"{len(d)} songs that may be spelled in more than one way (the first is the most used):")
    print_dupes(d)
    print('\nSame song:      py tools/votes_builder.py same "WRONG ARTIST|WRONG TITLE" "RIGHT ARTIST|RIGHT TITLE"'
          '\nNot the same:   py tools/votes_builder.py different "ARTIST|TITLE" "ARTIST|TITLE"')

def cmd_same(wrong, right):
    db = load()
    w, r = _spelling(wrong), _spelling(right)
    songs_cfg(db)["fix"][song_key(*w)] = list(r)
    n = apply_fixes(db)
    save(db)
    print(f'"{w[0]}|{w[1]}" is now "{r[0]}|{r[1]}": {n} {"vote" if n == 1 else "votes"} rewritten.')

def cmd_different(a, b):
    db = load()
    pair = sorted([song_key(*_spelling(a)), song_key(*_spelling(b))])
    if pair not in songs_cfg(db)["different"]:
        songs_cfg(db)["different"].append(pair)
    save(db)
    print("Noted: two different songs.")


# ------------------------------------------------------------------ publishing (encrypted)
def app_data(db):
    """The app's format: {v, updated, people: [{id, name}], lists: {id: {...}}} (only lists with songs)."""
    names = sorted({person(db, l["who"]) for l in db["lists"].values() if l["tracks"]}, key=str.lower)
    ids = {n: "p" + str(i + 1) for i, n in enumerate(names)}
    lists = {}
    for l in db["lists"].values():
        if not l["tracks"]:
            continue
        lists[l["id"]] = {"id": l["id"], "person": ids[person(db, l["who"])], "year": l["year"], "url": l["url"],
                          "npoName": l["npo_name"], "tracks": l["tracks"], "read": l["fetched"], "source": l["source"]}
    return {"v": 1, "updated": datetime.datetime.now().isoformat(timespec="seconds"),
            "people": [{"id": ids[n], "name": n} for n in names], "lists": lists}

def encrypt(obj, password, salt=None):
    """salt: kept in the database (db["salt"]), so the same password gives the same key every time and the app can
    remember the key (not the password) to update by itself. A fresh IV every time keeps each file different."""
    import site                                        # "py -I" skips your own packages folder, where pip put cryptography
    if site.getusersitepackages() not in sys.path:
        sys.path.append(site.getusersitepackages())
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
    from cryptography.hazmat.primitives import hashes
    salt, iv = (salt or os.urandom(16)), os.urandom(12)
    key = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=ITERATIONS).derive(password.encode("utf-8"))
    data = AESGCM(key).encrypt(iv, json.dumps(obj, ensure_ascii=False).encode("utf-8"), None)   # ciphertext + tag
    b64 = lambda b: base64.b64encode(b).decode("ascii")
    return {"v": 1, "updated": obj["updated"], "cipher": "AES-256-GCM", "kdf": "PBKDF2-SHA256", "iterations": ITERATIONS,
            "salt": b64(salt), "iv": b64(iv), "data": b64(data)}

def cmd_publish(out=None, password_env=None):
    db = load()
    if apply_fixes(db):                                # known wrong spellings: fixed before anything goes out
        save(db)
    dupes = find_dupes(db)
    if dupes:                                          # the standard check: spellings that would count twice
        print(f"{len(dupes)} songs may be spelled in more than one way (the app would count them as separate songs):")
        print_dupes(dupes)
        print("Fix with 'same', or mark with 'different' (see 'dupes').")
        if not password_env and input("Publish anyway? [y/N] ").strip().lower() not in ("y", "yes", "j", "ja"):
            sys.exit("Not published.")
    if password_env:                                   # only for automated tests with a test password
        password = os.environ[password_env]
    else:
        password = getpass.getpass("Password for the app: ")
        if len(password) < 10:
            sys.exit("Use at least 10 characters (the file is public on GitHub, only the password protects it).")
        if getpass.getpass("Same password again: ") != password:
            sys.exit("The passwords don't match.")
    if not db.get("salt"):                             # once: the database's own salt (see encrypt)
        db["salt"] = base64.b64encode(os.urandom(16)).decode("ascii")
        save(db)
    data = app_data(db)
    out = Path(out) if out else DEFAULT_OUT
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(encrypt(data, password, base64.b64decode(db["salt"]))), encoding="utf-8")
    print(f"Published {len(data['lists'])} lists of {len(data['people'])} people to {out}")
    print("Now commit and push it (tools/release.ps1 first); in the app: Settings > Vote lists > Update.")


if __name__ == "__main__":
    args = sys.argv[1:]
    cmds = {"table": cmd_table, "whatsapp": cmd_whatsapp, "url": cmd_url, "fetch": cmd_fetch,
            "alias": cmd_alias, "people": cmd_people, "dupes": cmd_dupes, "same": cmd_same, "different": cmd_different}
    if not args or args[0] not in cmds and args[0] != "publish":
        sys.exit(__doc__)
    if args[0] == "publish":
        env = None
        if "--password-env" in args:
            i = args.index("--password-env"); env = args[i + 1]; args = args[:i] + args[i + 2:]
        cmd_publish(args[1] if len(args) > 1 else None, env)
    else:
        cmds[args[0]](*args[1:])
