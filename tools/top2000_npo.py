# Add a new Top 2000 edition from NPO Radio 2's spreadsheet (NPORADIO2TOP2000-<year>.xlsx) to data/top2000.json.
# NPO spells things differently from the Wikipedia list the data was built from ("(Albumversie)", "(Live)", "ft." vs
# "&", artists in another order, "Jimi Hendrix" vs "Jimi Hendrix Experience"), so songs are matched in steps:
#   exact title + artist (artists compared as sets: & , ft. x and en with...), then the title without (...) / " - ...",
#   then a similar title (>= 0.8) by the same artist. Songs already in the data keep their id, name and year; new ones
#   are added at the end (ids never shift: the app and the vote lists point at them).
# usage:
#   py -I tools\top2000_npo.py <xlsx> data\top2000.json                 report only: top2000_npo_report.txt next to the xlsx
#   py -I tools\top2000_npo.py <xlsx> data\top2000.json --pair 405:1234  NPO position 405 is song id 1234 (repeatable)
#   py -I tools\top2000_npo.py <xlsx> data\top2000.json --suggest       also print loose candidates for the leftovers
#   ... --write                                                         add the edition (after reading the report!)
# Check it against nporadio2.nl/top2000 (it shows last year's position, or "Nieuw", for every song).
# Check the report's sections: other versions of a song, re-entries, big jumps, the non-exact matches, and the
# leftovers (they become new songs unless you --pair them).
import sys, json, re, unicodedata, difflib, zipfile, xml.etree.ElementTree as ET
from collections import defaultdict

args = sys.argv[1:]
xlsx, path = args[0], args[1]
write, suggest = "--write" in args, "--suggest" in args
pairs = {int(a.split(":")[0]): int(a.split(":")[1]) for k, a in zip(args, args[1:]) if k == "--pair"}

# ---- the spreadsheet (no extra packages: an .xlsx is a zip of XML)
M = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
z = zipfile.ZipFile(xlsx)
ss = ["".join(t.text or "" for t in si.iter(M + "t")) for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(M + "si")] if "xl/sharedStrings.xml" in z.namelist() else []
sheet = sorted(n for n in z.namelist() if n.startswith("xl/worksheets/sheet"))[0]
grid = []
for r in ET.fromstring(z.read(sheet)).iter(M + "row"):
    row = {}
    for c in r.findall(M + "c"):
        v, t = c.find(M + "v"), c.get("t")
        val = "".join(x.text or "" for x in c.iter(M + "t")) if t == "inlineStr" else "" if v is None else ss[int(v.text)] if t == "s" else v.text
        row[re.match(r"[A-Z]+", c.get("r")).group(0)] = (val or "").strip()
    grid.append(row)
head = next(k for k, r in enumerate(grid) if r.get("A", "").lower().startswith("notering"))
cols = {v.lower(): k for k, v in grid[head].items()}
col = lambda *names: next(cols[n] for n in names if n in cols)
cP, cT, cA, cY = col("notering"), col("titel"), col("artiest"), col("jaartal", "jaar")
_m = re.search(r"editie\s+((?:19|20)\d\d)", " ".join(grid[0].values()), re.I) or re.search(r"((?:19|20)\d\d)\D*$", xlsx)
edition = int(_m.group(1))
new = [{"pos": int(r[cP]), "t": r.get(cT, ""), "a": r.get(cA, ""), "y": int(r[cY]) if r.get(cY, "").isdigit() else None}
       for r in grid[head + 1:] if r.get(cP, "").isdigit()]
assert sorted(n["pos"] for n in new) == list(range(1, 2001)), "the sheet doesn't hold positions 1-2000 exactly once"

db = json.load(open(path, encoding="utf-8"))
songs, years = db["songs"], db["years"]
assert edition not in years, f"{edition} is already in {path}"
last = len(years) - 1

# ---- comparing
def base(s):
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower().replace("'", "").replace("`", "")
def tnorm(s, paren=True):
    s = base(s)
    if not paren: s = re.sub(r"\s+-\s+.*$", "", re.sub(r"\([^)]*\)|\[[^\]]*\]", " ", s))
    return re.sub(r"[^a-z0-9]+", " ", s.replace("&", " and ")).strip()
SEP = r"\s*(?:,|&|\+|/|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b|\bmet\b|\bvs\.?|\band\b|\ben\b|\bx\b)\s*"
def atoks(s):
    parts = [re.sub(r"[^a-z0-9]+", " ", p).strip() for p in re.split(SEP, re.sub(r"[()\[\]]", " ", base(s)))]
    return {re.sub(r"^the ", "", p) for p in parts if p}
anorm = lambda s: " ".join(sorted(atoks(s)))
def artist_ok(a, b):
    if atoks(a) & atoks(b): return True
    fa, fb = anorm(a).replace(" ", ""), anorm(b).replace(" ", "")
    return fa == fb or difflib.SequenceMatcher(None, fa, fb).ratio() >= 0.85
sim = lambda a, b: difflib.SequenceMatcher(None, a, b).ratio()

by_t, by_tp = defaultdict(list), defaultdict(list)
for i, s in enumerate(songs):
    by_t[tnorm(s[1])].append(i); by_tp[tnorm(s[1], False)].append(i)
res, used, left = [], set(), []
def take(n, i, how): used.add(i); res.append((n, i, how))
for n in sorted(new, key=lambda x: x["pos"]):                     # manual pairs first
    if n["pos"] in pairs: take(n, pairs[n["pos"]], "PAIR")
todo = [n for n in sorted(new, key=lambda x: x["pos"]) if n["pos"] not in pairs]
rest = []
for n in todo:                                                     # 1: same title, artist ok
    c = sorted((i for i in by_t.get(tnorm(n["t"]), []) if i not in used and artist_ok(n["a"], songs[i][0])),
               key=lambda i: (songs[i][3][last] == 0, base(songs[i][0]) != base(n["a"])))
    if c: take(n, c[0], "exact" if base(songs[c[0]][0]) == base(n["a"]) and base(songs[c[0]][1]) == base(n["t"]) else "title+artist")
    else: rest.append(n)
todo, rest = rest, []
for n in todo:                                                     # 2: title without (...) and " - ..."
    c = sorted((i for i in by_tp.get(tnorm(n["t"], False), []) if i not in used and artist_ok(n["a"], songs[i][0])),
               key=lambda i: (tnorm(songs[i][1]) != tnorm(n["t"]), songs[i][3][last] == 0))
    if c: take(n, c[0], "title-brackets")
    else: rest.append(n)
todo, rest = rest, []
for n in todo:                                                     # 3: similar title, artist ok
    tn, best = tnorm(n["t"], False), None
    for i, s in enumerate(songs):
        if i in used or not artist_ok(n["a"], s[0]): continue
        r = sim(tn, tnorm(s[1], False))
        if r >= 0.8 and (best is None or r > best[0]): best = (r, i)
    if best: take(n, best[1], f"fuzzy-title {best[0]:.2f}")
    else: left.append(n)
assert len(used) == len(res), "a song was matched twice"

# ---- report
import os
report = os.path.join(os.path.dirname(os.path.abspath(xlsx)), "top2000_npo_report.txt")
out = open(report, "w", encoding="utf-8")
P = lambda *a: print(*a, file=out)
prev = years[last]
fmt = lambda i: f'{songs[i][0]} - {songs[i][1]} ({prev}: {songs[i][3][last] or "-"})'
P(f"Edition {edition}: {len(res)} matched, {len(left)} new.  Pairs given: {len(pairs)}")
P("\n== matched while another version of that song is in the data ==")
for n, i, h in res:
    o = [j for j in by_tp.get(tnorm(songs[i][1], False), []) if j != i and artist_ok(songs[j][0], songs[i][0])]
    if o: P(f'{n["pos"]:5} {h:16} | {n["a"]} - {n["t"]}  ==>  {fmt(i)}   other: ' + "; ".join(fmt(j) for j in o))
P(f"\n== re-entries (not in {prev}) ==")
for n, i, h in res:
    if not songs[i][3][last]: P(f'{n["pos"]:5} {h:16} | {n["a"]} - {n["t"]}  ==>  {songs[i][0]} - {songs[i][1]}')
P("\n== big jumps (> 600 places) ==")
for n, i, h in res:
    p = songs[i][3][last]
    if p and abs(p - n["pos"]) > 600: P(f'{n["pos"]:5} ({prev}: {p}) {h} | {n["a"]} - {n["t"]}  ==>  {songs[i][0]} - {songs[i][1]}')
P("\n== matches that aren't letter for letter ==")
for n, i, h in res:
    if h != "exact": P(f'{n["pos"]:5} {h:16} | {n["a"]} - {n["t"]}  ==>  {fmt(i)}')
P("\n== new songs (pair them with --pair POS:ID if they are in the data after all) ==")
def words(s): return {w for w in tnorm(s, False).split() if len(w) > 2}
for n in left:
    P(f'{n["pos"]:5} | {n["a"]} - {n["t"]} ({n["y"]})')
    if not suggest: continue
    tw = words(n["t"])
    for i, s in enumerate(songs):
        if i in used: continue
        tr = sim(tnorm(n["t"], False), tnorm(s[1], False))
        ar = artist_ok(n["a"], s[0]) or sim(anorm(n["a"]), anorm(s[0])) > 0.6
        if (tr > 0.6 and ar) or (tw and len(tw & words(s[1])) >= max(1, len(tw) - 1) and ar) or tr > 0.85:
            P(f"          ? id {i}: {s[0]} - {s[1]} ({s[2]}; {prev}: {s[3][last] or '-'})")
out.close()
print(f"Edition {edition}: {len(res)} matched, {len(left)} new. Read {report}" + ("" if write else "; nothing written (add --write)."))

if write:
    for s in songs: s[3].append(0)
    for n, i, h in res: songs[i][3][-1] = n["pos"]
    for n in left:
        t = re.sub(r"\s*\((?:Albumversie|Single Version)\)\s*$", "", n["t"], flags=re.I)
        songs.append([n["a"], t, n["y"], [0] * len(years) + [n["pos"]]])
    db["years"] = years + [edition]
    if "NPO" not in db.get("source", ""): db["source"] = db.get("source", "") + f" + NPO Radio 2 ({edition})"
    else: db["source"] = re.sub(r"NPO Radio 2 \(([^)]*)\)", lambda m: f"NPO Radio 2 ({m.group(1)}, {edition})", db["source"])
    ps = sorted(s[3][-1] for s in songs if s[3][-1])
    assert ps == list(range(1, 2001)), "positions don't add up"
    json.dump(db, open(path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"Written: {len(songs)} songs, editions {years[0]}-{edition}.")
