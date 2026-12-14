# Add NPO Radio 2's Top 2000 statistics (top 10 per municipality and per age group) to data/top2000_stats.json,
# linked to the songs in data/top2000.json by song id. Only reads top2000.json; never changes it.
# The raw files come from npo-stats/scrape.js (next to web/, see the README there).
# usage:
#   py -I tools\top2000_stats.py ..\npo-stats\raw 2026            report only
#   py -I tools\top2000_stats.py ..\npo-stats\raw 2026 --write    add (or replace) that edition
#   ... --pair "Artist|Title=211"                                 link a spelling by hand (repeatable)
# Songs that were never in the Top 2000 (a local favourite) get a negative id: -1 is the first song in "extra".
# If top2000.json is ever rebuilt with other ids, run this again for every edition.
import sys, json, os, re, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
DB, OUT = os.path.join(HERE, "..", "data", "top2000.json"), os.path.join(HERE, "..", "data", "top2000_stats.json")
args = sys.argv[1:]
raw, year, write = args[0], args[1], "--write" in args
pairs = {("BLØF ft. Geike", "Zoutelande"): "BLØF & Geike Arnaert|Zoutelande",       # NPO spelling -> ours
         ("Ede Staal", "Het Het Nog Nooit Zo Donker West"): "Ede Staal|'t Het nog nooit zo donker west"}
by_id = {}
for k, a in zip(args, args[1:]):
    if k == "--pair":
        name, sid = a.rsplit("=", 1)
        by_id[tuple(name.split("|"))] = int(sid)

load = lambda p: json.load(open(p, encoding="utf-8"))
db = load(DB)
yi = db["years"].index(int(year))


# ---- comparing: lower case, no accents or punctuation; titles also without (...); artists as a set
def norm(s):
    s = unicodedata.normalize("NFKD", s.replace("ø", "o").replace("Ø", "O")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s.replace("&", " and ").replace("'", "")).strip()
bare = lambda t: norm(re.sub(r"\([^)]*\)", " ", t)) or norm(t)
artists = lambda a: frozenset(re.sub(r"^the ", "", p) for p in re.split(r" and | ft | feat | en ", norm(a)))


def find(artist, title):
    if (artist, title) in by_id: return by_id[(artist, title)], "by hand"
    if (artist, title) in pairs: artist, title = pairs[(artist, title)].split("|")
    same = [i for i, s in enumerate(db["songs"]) if artists(s[0]) == artists(artist)]
    for how, pool in (("", [i for i in same if db["songs"][i][3][yi]]), ("not in this edition", same)):
        for key in (norm, bare):
            hits = [i for i in pool if key(db["songs"][i][1]) == key(title)]
            if len(hits) == 1: return hits[0], how or ("exact" if key is norm else "other spelling")
            if hits: sys.exit(f"More than one song fits {artist} - {title}: {hits}. Choose one with --pair.")
    return None, "not in top2000.json"


old = load(OUT) if os.path.exists(OUT) else {"source": "NPO Radio 2, nporadio2.nl/top2000/statistieken", "extra": [], "editions": {}}
extra, ids, report = old["extra"], {}, []


def song_id(r):
    k = (r["artiest"], r["titel"])
    if k not in ids:
        i, how = find(*k)
        if i is None:
            if list(k) not in extra: extra.append(list(k))
            i = -1 - extra.index(list(k))
        ids[k] = i
        if how != "exact": report.append((how, k, db["songs"][i][:2] if i >= 0 else f"extra {i}"))
    return ids[k]


places, ages = load(os.path.join(raw, "locaties-raw.json")), load(os.path.join(raw, "leeftijden-raw.json"))
assert places["edition"] == ages["edition"] == year, "the raw files are from another edition"
edition = {"places": [], "ages": [], "missing": sorted(places.get("notOffered", []))}
for label, rows in sorted(places["gemeenten"].items(), key=lambda kv: norm(kv[0])):
    name, province = label.removeprefix("Gemeente ").rsplit(", ", 1)
    edition["places"].append([name, province, [[song_id(r), r["pct"], r["man"], r["vrouw"], r["anders"]] for r in rows]])
for label, rows in ages["groups"].items():
    edition["ages"].append([label, [[song_id(r), r["pct"]] for r in rows]])

# ---- checks: 10 songs each, no song twice, highest percentage first, men + women + other = 100
for what, rows in [(p[0], p[2]) for p in edition["places"]] + [(a[0], a[1]) for a in edition["ages"]]:
    assert len(rows) == 10, f"{what}: {len(rows)} songs"
    assert len({r[0] for r in rows}) == 10, f"{what}: the same song twice"
    assert all(a[1] >= b[1] for a, b in zip(rows, rows[1:])), f"{what}: not sorted by percentage"
    assert all(sum(r[2:]) in (0, 100) or 98 <= sum(r[2:]) <= 102 for r in rows), f"{what}: men + women + other isn't 100"

for how, k, s in sorted(report, key=str): print(f"{how}: {' - '.join(k)}  ->  {s if isinstance(s, str) else ' - '.join(s)}")
print(f"{year}: {len(edition['places'])} places, {len(edition['ages'])} age groups, {len(ids)} songs "
      f"({sum(i >= 0 for i in ids.values())} linked), missing places: {', '.join(edition['missing']) or 'none'}")
if write:
    old["editions"][year] = edition
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(old, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Written: {os.path.normpath(OUT)} ({os.path.getsize(OUT) // 1024} KB)")
else:
    print("Report only; add --write to save.")
