# Parse the Wikipedia "Lijst van Radio 2-Top 2000's" wikitext into a compact JSON for Scrobble Studio.
# usage: py -I t2k_parse.py <list.wiki> <out.json>
import sys, re, json, html
from collections import Counter

src, out = sys.argv[1], sys.argv[2]
text = open(src, encoding="utf-8").read()
start = text.index('{| class="wikitable')
end = text.index("\n|}", start)
table = text[start:end]

def clean(s):
    s = re.sub(r"<ref[^>]*/>", "", s)
    s = re.sub(r"<ref[^>]*>.*?</ref>", "", s, flags=re.S)
    s = re.sub(r"<br\s*/?>", " ", s)
    s = re.sub(r"<[^>]+>", "", s)
    # {{Abbr|x|y}} / {{sort|key|text}} -> keep last visible part; other templates dropped
    s = re.sub(r"\{\{(?:sort|Sort|sorteer|Sorteer)\|[^|}]*\|([^}]*)\}\}", r"\1", s)
    s = re.sub(r"\{\{Abbr\|([^|}]*)\|[^}]*\}\}", r"\1", s)
    # {{SortNaam|The|Doors|optional link}} -> "The Doors"
    s = re.sub(r"\{\{SortNaam\|([^|}]*)\|([^|}]*)(?:\|[^}]*)?\}\}", r"\1 \2", s)
    s = re.sub(r"\{\{[^}]*\}\}", "", s)
    s = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", s)
    s = re.sub(r"\[https?://\S+ ([^\]]*)\]", r"\1", s)
    s = s.replace("'''", "").replace("''", "")
    s = html.unescape(s)
    return re.sub(r"\s+", " ", s).strip()

rows = []
header = None
for block in table.split("\n|-")[1:]:
    block = block.strip("\n")
    if not block: continue
    if block.startswith("!"):
        header = [clean(c) for c in block.lstrip("!").replace("!!", "||").split("||")]
        continue
    lines = [l for l in block.split("\n") if l.strip()]
    body = "||".join(l[1:] if l.startswith("|") else l for l in lines)
    cells = body.split("||")
    # a cell may carry attributes: 'style="..."| 12'
    cells = [c.split("|", 1)[1] if re.match(r'^\s*(style|class|align|data-sort-value)=', c) and "|" in c else c for c in cells]
    rows.append([clean(c) for c in cells])

years = [int(h) for h in header[4:]]
years = [1900 + y if y >= 90 else 2000 + y for y in years]
print("header:", header[:4], "editions:", years[0], "-", years[-1], len(years))
lens = Counter(len(r) for r in rows)
print("rows:", len(rows), "cell counts:", lens)
bad = [r for r in rows if len(r) != len(header)]
for r in bad[:10]: print("BAD", r)

songs = []
weird = Counter()
for r in rows:
    if len(r) != len(header): continue
    artist, title, year = r[0], r[1], r[2]
    pos = []
    for c in r[4:]:
        c = c.strip()
        if c.isdigit(): pos.append(int(c))
        elif c in ("—", "-", "–", "×", "x", ""): pos.append(0)
        else:
            weird[c] += 1
            m = re.match(r"(\d+)", c)
            pos.append(int(m.group(1)) if m else 0)
    songs.append({"a": artist, "t": title, "y": int(year) if year.isdigit() else None, "p": pos})
print("weird cells:", weird.most_common(15))
empty = [s for s in songs if not s["a"] or not s["t"] or re.search(r"[\[\]{}|<>]", s["a"] + s["t"])]
print("empty or markup left:", len(empty), [(s["a"], s["t"]) for s in empty[:5]])

# sanity: every edition has positions 1..2000 exactly once
for i, y in enumerate(years):
    ps = [s["p"][i] for s in songs if s["p"][i]]
    c = Counter(ps)
    dup = [p for p, n in c.items() if n > 1]
    missing = [p for p in range(1, 2001) if p not in c]
    print(y, "entries", len(ps), "max", max(ps), "dups", dup[:8], "missing", missing[:8], len(missing))

json.dump({"source": "nl.wikipedia.org/wiki/Lijst_van_Radio_2-Top_2000's", "years": years,
           "songs": [[s["a"], s["t"], s["y"], s["p"]] for s in songs]},
          open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
