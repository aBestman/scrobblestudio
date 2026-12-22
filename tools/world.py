# Makes data/world.json, the map of the world of js/t2kworld.js.
#
#   py -I -X utf8 tools/world.py <countries-50m.json> <codes.json>
#
# Sources: npm world-atlas 2 (Natural Earth, public domain) and npm i18n-iso-countries 7 (the two-letter codes).
# What comes out, in units of a map 4000 wide (Natural Earth projection, without Antarctica):
#   w, h    its size
#   arcs    pieces of coast and border: "x,y,dx,dy,dx,dy..."; coast / inland: which of them are what (the edge of the map is in neither)
#   land    per country its rings, each a list of arcs (~n: arc n backwards), and at = [x, y, half width, half height] of its biggest part
#   rows    every STEP units down: [from, to, from, to...] where there's land, for the styles with dots and stripes
import json, math, pathlib, sys

W, TOL, TINY, STEP = 4000, .4, 5, 20
topo = json.load(open(sys.argv[1], encoding="utf-8"))
iso = {n: a2 for a2, a3, n, _ in json.load(open(sys.argv[2], encoding="utf-8"))}


def flat(lon, lat):
    l, p = math.radians(lon), math.radians(lat); q = p * p; r = q * q
    return l * (.8707 - .131979 * q + r * (-.013791 + r * (.003971 * q - .001529 * r))), -p * (1.007226 + q * (.015085 + r * (-.044475 + .028874 * q - .005916 * r)))


K = W / (2 * flat(180, 0)[0])
TOP = flat(0, 84)[1] * K
def put(lon, lat):
    x, y = flat(lon, lat)
    return x * K + W / 2, y * K - TOP


def thin(p):                    # Douglas-Peucker; the ends stay, so that neighbours keep fitting
    if len(p) < 3: return p
    (ax, ay), (bx, by) = p[0], p[-1]; d = math.hypot(bx - ax, by - ay)
    far, at = max(((abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / d if d else math.hypot(x - ax, y - ay)), i) for i, (x, y) in enumerate(p[1:-1], 1))
    return thin(p[:at + 1])[:-1] + thin(p[at:]) if far > TOL else [p[0], p[-1]]


# Three countries go on past the edge of the map: all of Russia and Fiji on the right, all of the US on the left.
OVER = {"643": lambda lon: lon + 360 if lon < -100 else lon, "242": lambda lon: lon + 360 if lon < 0 else lon, "840": lambda lon: lon - 360 if lon > 100 else lon}
over = {}
def each(a): return [a if a >= 0 else ~a] if isinstance(a, int) else [x for b in a for x in each(b)]
for g in topo["objects"]["countries"]["geometries"]:
    if g.get("id") in OVER: over.update({i: OVER[g["id"]] for i in each(g["arcs"])})
(sx, sy), (tx, ty) = topo["transform"]["scale"], topo["transform"]["translate"]
arcs, parts = [], []            # parts: an arc of the source -> its arcs here (cut where it runs along the edge of the map)
for n, a in enumerate(topo["arcs"]):
    x = y = 0; ll = []
    for dx, dy in a: x += dx; y += dy; ll.append((over.get(n, float)(x * sx + tx), y * sy + ty))
    edge = [abs(p[0]) > 179.9 and abs(q[0]) > 179.9 for p, q in zip(ll, ll[1:])]
    here, i = [], 0
    while i < len(edge):
        j = i
        while j < len(edge) and edge[j] == edge[i]: j += 1
        here.append(len(arcs)); arcs.append((edge[i], [put(*p) for p in ll[i:j + 1]])); i = j
    parts.append(here)
lines = [[(round(x), round(y)) for x, y in thin(p)] for _, p in arcs]


def refs(ring): return [r for i in ring for r in (parts[i] if i >= 0 else [~k for k in reversed(parts[~i])])]
def points(ring): return [p for i in ring for p in (lines[i] if i >= 0 else lines[~i][::-1])[:-1]]
def area(p): return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1]))) / 2


land, used, odd = {}, {}, []
for g in topo["objects"]["countries"]["geometries"]:
    name = g["properties"]["name"]
    if name == "Antarctica" or not g.get("arcs"): continue
    code = iso.get(str(g.get("id", "")).zfill(3)) or {"Kosovo": "XK"}.get(name)
    if not code: odd.append(name)
    polys = [g["arcs"]] if g["type"] == "Polygon" else g["arcs"]
    rings = sorted(([refs(r) for r in p] for p in polys), key=lambda p: -area(points(p[0])))
    keep = [r for i, p in enumerate(rings) if not i or area(points(p[0])) >= TINY for j, r in enumerate(p) if not j or area(points(r)) >= TINY]
    big = points(rings[0][0]); xs, ys = [p[0] for p in big], [p[1] for p in big]
    entry = land.setdefault(code or "-" + name, {"rings": [], "at": None})
    entry["rings"] += keep
    entry["at"] = entry["at"] or [round((min(xs) + max(xs)) / 2), round((min(ys) + max(ys)) / 2), max(1, round((max(xs) - min(xs)) / 2)), max(1, round((max(ys) - min(ys)) / 2))]
    for r in keep:
        for i in r: used[i if i >= 0 else ~i] = used.get(i if i >= 0 else ~i, 0) + 1

order = {old: new for new, old in enumerate(sorted(used))}
for c in land.values(): c["rings"] = [[order[i] if i >= 0 else ~order[~i] for i in r] for r in c["rings"]]
H = max(y for i in used for _, y in lines[i]) + 20
rows = []
outer = [seg for i, n in used.items() if n == 1 for seg in zip(lines[i], lines[i][1:])]
for y in range(STEP // 2, H, STEP):
    x = sorted(a[0] + (y + .5 - a[1]) * (b[0] - a[0]) / (b[1] - a[1]) for a, b in outer if (a[1] < y + .5) != (b[1] < y + .5))
    rows.append([round(v) for v in x])


def pack(p): return ",".join(map(str, [*p[0], *(v for a, b in zip(p, p[1:]) if a != b for v in (b[0] - a[0], b[1] - a[1]))]))
out = {"source": "Natural Earth", "w": W, "h": H, "step": STEP, "arcs": [pack(lines[i]) for i in sorted(used)],
       "coast": [order[i] for i in sorted(used) if used[i] == 1 and not arcs[i][0]], "inland": [order[i] for i in sorted(used) if used[i] > 1], "land": land, "rows": rows}
to = pathlib.Path(__file__).resolve().parent.parent / "data" / "world.json"
to.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8", newline="\n")
print('jumps:', [i for i in used if any(abs(a[0] - b[0]) > 1000 for a, b in zip(lines[i], lines[i][1:]))])
print(len(land), "countries,", len(out["arcs"]), "arcs,", sum(len(lines[i]) for i in used), "points,", to.stat().st_size, "bytes; no code:", odd, "; odd rows:", sum(len(r) % 2 for r in rows), "; size", W, H)
for c in ("NL", "GB", "US", "BB", "IS", "IE", "FR"): print(c, land.get(c, {}).get("at"))
