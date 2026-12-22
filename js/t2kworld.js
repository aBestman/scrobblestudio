// The world in Wrapped: a searchlight goes over a dark map, looks at a few countries and finds yours. The map is data/world.json
// (made with tools/world.py). No page needs it until search() is called; then it's fetched once.
//   T2kWorld.search(canvas, { home: "GB", stops: ["US", "SE"], close, style, pace: () => 1, found }) -> { end(), stop(), style(name), done }
//     close: zoomed in, the light stands still in the middle and the world slides by below it (otherwise the light goes over the whole map)
//     found() is called when the light has it, before it zooms in; end(): everything at once, as it ends; stop(): no more drawing
//   T2kWorld.STYLES   how the land looks: { key: name }        T2kWorld.name("GB")   "Verenigd Koninkrijk"
//   T2kWorld.lasts(home, stops, close)   ms at pace 1 (a guess until the map is there)
window.T2kWorld = (() => {
  const STYLES = { lijnen: "Lijnen", vlak: "Vlak", stippen: "Stippen", strepen: "Strepen" };
  const BACK = "#0a0a0b", RED = "#dc141c";
  const WIDE = .62, MOST = 9, R = 96;                           // the height of the map on the screen; how far it zooms in at most; the light, px
  const CLOSE = .75, SLOW = 1.45;                               // zoomed in: px per unit; and how much longer the light takes then
  const LEG = 620, PER = .34, LOOK = 380, FOUND = 500, ZOOM = 1700;      // ms: from one country to the next (and per unit of distance), a look at it, still at the last one, zooming in
  const names = new Intl.DisplayNames("nl", { type: "region" }), name = (code) => { try { return names.of(code); } catch { return code; } };
  const mid = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), ease = (t) => (t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
  let here = null;                                              // the map, once it's there
  const lasts = (home, stops, close) => (here?.land[home] ? route(here, home, stops, close).all + ZOOM : 1e4);

  let world = null;
  function load() {
    return (world ||= fetch(new URL("data/world.json", document.baseURI)).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }).then((d) => {
      const arcs = d.arcs.map((s) => { const v = s.split(",").map(Number), p = [[v[0], v[1]]]; for (let i = 2; i < v.length; i += 2) p.push([p.at(-1)[0] + v[i], p.at(-1)[1] + v[i + 1]]); return p; });
      const line = (list) => { const p = new Path2D(); for (const i of list) arcs[i].forEach(([x, y], k) => (k ? p.lineTo(x, y) : p.moveTo(x, y))); return p; };
      const shape = (rings, p = new Path2D()) => {
        for (const ring of rings) { let first = true; for (const i of ring) for (const [x, y] of i < 0 ? [...arcs[~i]].reverse() : arcs[i]) { first ? p.moveTo(x, y) : p.lineTo(x, y); first = false; } p.closePath(); }
        return p;
      };
      const all = new Path2D(), odd = new Path2D(), even = new Path2D(), G = d.step;
      for (const c of Object.values(d.land)) shape(c.rings, all);
      d.rows.forEach((r, k) => { for (let i = 0; i < r.length; i += 2) {      // the dots stand in a honeycomb: every other row half a step further
        const y = (k + .5) * G, off = k % 2 ? G / 2 : 0, from = Math.ceil((r[i] - off) / G) * G + off, to = Math.floor((r[i + 1] - off) / G) * G + off;
        if (r[i + 1] - r[i] > G / 3) { odd.moveTo(r[i], y); odd.lineTo(r[i + 1], y); }
        if (to >= from) { even.moveTo(from, y); even.lineTo(to + .01, y); }
      } });
      const box = (p) => p.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [1e9, 1e9, -1e9, -1e9]);
      const part = (path, b) => ({ path, b });
      const lines = (idx) => ({ all: line(idx), list: idx.map((i) => part(line([i]), box(arcs[i]))) });
      const lands = { all, list: Object.values(d.land).map((c) => part(shape(c.rings), box(c.rings.flat().flatMap((i) => arcs[i < 0 ? ~i : i])))) };
      return here = { ...d, all: lands, coast: lines(d.coast), inland: lines(d.inland), stripes: odd, dots: even, of: (code) => d.land[code] && (d.land[code].path ||= shape(d.land[code].rings)) };
    }).catch((e) => { world = null; throw e; }));
  }

  // The land in one of the styles; k: px per unit, near: 0 far away .. 1 zoomed in, where dots and stripes become lines.
  // view: [left, top, right, bottom] in units: only what's in there is drawn (null: all of it).
  function land(g, w, style, k, near, view) {
    const seen = (b) => b[0] < view[2] && b[2] > view[0] && b[1] < view[3] && b[3] > view[1];
    const fill = (x) => { if (!view) return g.fill(x.all, "evenodd"); for (const p of x.list) if (seen(p.b)) g.fill(p.path, "evenodd"); }, stroke = (x) => { if (!view) return g.stroke(x.all); for (const p of x.list) if (seen(p.b)) g.stroke(p.path); };
    const px = 1 / k, grid = style === "stippen" || style === "strepen", rest = grid ? near : 1;
    g.lineJoin = g.lineCap = "round"; g.fillStyle = g.strokeStyle = "#fff";
    if (grid && near < 1) {
      g.save(); g.globalAlpha *= 1 - near;
      if (style === "stippen") { g.setLineDash([0, w.step]); g.lineWidth = w.step * .56; g.globalAlpha *= .85; g.stroke(w.dots); } else { g.lineCap = "butt"; g.lineWidth = w.step * .34; g.globalAlpha *= .6; g.stroke(w.stripes); }
      g.restore();
    }
    if (!rest) return;
    const a = g.globalAlpha * rest;
    if (style === "vlak") {
      g.globalAlpha = a * .3; fill(w.all); g.globalAlpha = a; g.strokeStyle = BACK; g.lineWidth = 1.4 * px; stroke(w.inland);
    } else {
      g.globalAlpha = a * .13; fill(w.all); g.globalAlpha = a * .36; g.lineWidth = .8 * px; stroke(w.inland); g.globalAlpha = a * .95; g.lineWidth = 1.3 * px; stroke(w.coast);
    }
    g.globalAlpha = a;
  }

  // Where the light is after t ms: past the stops, over yours, and back to it.
  function route(w, home, stops, close) {
    const slow = close ? SLOW : 1, at = (c) => w.land[c]?.at, h = at(home), list = stops.filter((c) => c !== home && at(c)).map(at), last = list.at(-1) || [h[0] - 500, h[1] + 200];
    const first = list[0] || last, from = [clamp(first[0] + (first[0] > w.w / 2 ? -700 : 700), 200, w.w - 200), clamp(first[1] + 420, 0, w.h)], dx = h[0] - last[0], dy = h[1] - last[1], far = Math.hypot(dx, dy) || 1;
    const past = [h[0] + (dx / far) * Math.min(240, far * .3), h[1] + (dy / far) * Math.min(140, far * .3)], legs = [];
    let p = from, t = 0;
    for (const [q, look, bend] of [...list.map((q, i) => [q, LOOK, i % 2 ? -.16 : .16]), [past, 40, .1], [h, FOUND, 0]]) {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]), ms = ((q === h ? LEG * .7 : LEG) + PER * d) * slow;
      legs.push({ p, q, t, ms, bend }); t += ms + look; p = q;
    }
    return { all: t, at: (ms) => {
      const l = legs.findLast((x) => ms >= x.t) || legs[0], u = ease(clamp((ms - l.t) / l.ms)), b = Math.sin(Math.PI * u) * l.bend;
      return [mid(l.p[0], l.q[0], u) - (l.q[1] - l.p[1]) * b, mid(l.p[1], l.q[1], u) + (l.q[0] - l.p[0]) * b];
    } };
  }

  function search(canvas, { home, stops = [], close = false, style = "lijnen", pace = () => 1, found = () => {} }) {
    const it = { done: false }, g = canvas.getContext("2d"), lit = document.createElement("canvas"), x = lit.getContext("2d");
    let w = null, way = null, ms = 0, told = false, stopped = false, frame = 0, before = 0;
    let sheet = null;                                           // the whole map as a picture: all it takes until it zooms in
    const flat = (k, dpr) => {
      const key = `${style} ${k} ${dpr}`;
      if (sheet?.key === key) return sheet;
      sheet = document.createElement("canvas"); sheet.key = key; sheet.width = Math.ceil((w.w + 200) * k * dpr); sheet.height = Math.ceil(w.h * k * dpr);
      const s = sheet.getContext("2d"); s.setTransform(dpr * k, 0, 0, dpr * k, dpr * k * 100, 0); land(s, w, style, k, 0, null);
      return sheet;
    };
    const draw = () => {
      const W = canvas.clientWidth, H = canvas.clientHeight, dpr = Math.min(2.5, devicePixelRatio || 1);
      if (!W || !H) return;
      for (const c of [canvas, lit]) if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      const spot = w.land[home].at, z = ease(clamp((ms - way.all) / ZOOM)), k0 = close ? CLOSE : (WIDE * H) / w.h, k1 = close ? Math.min(CLOSE * 4, (.3 * W) / spot[2], (.25 * H) / spot[3]) : Math.max(k0, Math.min(k0 * MOST, (.36 * W) / spot[2], (.15 * H) / spot[3])), k = k0 * (k1 / k0) ** z;
      const sway = close ? 0 : 9 * (1 - z), [lx, ly] = way.at(Math.min(ms, way.all)), half = W / 2 / k0, cx0 = close ? lx : clamp(lx, half * .8, w.w - half * .8), done = z ? (1 / k0 - 1 / k) / (1 / k0 - 1 / k1 || 1) : 0;
      const cx = mid(cx0, spot[0], done), cy = mid(close ? ly : w.h / 2, spot[1], done), Y = H * (close ? .5 : mid(.46, .38, z));
      const X = (v) => (v - cx) * k + W / 2 + sway * Math.sin(ms / 410), Q = (v) => (v - cy) * k + Y + sway * Math.cos(ms / 530), px = X(lx), py = Q(ly);
      const put = (c) => c.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - cx * k), dpr * (Y - cy * k)), near = clamp((z - .15) / .4), view = [cx - W / 2 / k, cy - Y / k, cx + W / 2 / k, cy + (H - Y) / k];
      const world = (c) => (z || close ? land(c, w, style, k, near, view) : c.drawImage(flat(k0, dpr), -100, 0, w.w + 200, w.h));
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = BACK; g.fillRect(0, 0, canvas.width, canvas.height);
      put(g); g.globalAlpha = close ? .15 : .09; world(g);      // the dark: you can just see there's a world
      x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "source-over"; x.globalAlpha = 1; x.clearRect(0, 0, lit.width, lit.height);
      x.fillStyle = `rgba(255, 255, 255, ${.075 * (1 - z)})`; x.fillRect(0, 0, lit.width, lit.height);
      put(x); x.globalAlpha = mid(1, .6, z); world(x);
      const on = clamp((ms - way.all + FOUND * .5) / 450);
      if (on) {                                                 // found: it turns red
        const shape = w.of(home); x.globalAlpha = on; x.fillStyle = RED; x.fill(shape, "evenodd"); x.strokeStyle = "#fff"; x.lineWidth = 1.6 / k; x.stroke(shape);
        if (spot[2] * k < 7) { x.beginPath(); x.arc(spot[0], spot[1], 7 / k, 0, 7); x.fill(); x.stroke(); }      // an island you'd hardly see
      }
      const r = mid(R * (close ? 1.06 : 1 + .04 * Math.sin(ms / 300)), Math.hypot(W, H), z * z), light = x.createRadialGradient(px, py, 0, px, py, r);
      light.addColorStop(0, "#000"); light.addColorStop(.86, "#000"); light.addColorStop(1, "transparent");
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = "destination-in"; x.fillStyle = light; x.fillRect(0, 0, W, H);
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.drawImage(lit, 0, 0);
    };
    const tell = () => { if (!told) { told = true; found(); } };
    const step = (now) => {
      if (stopped || !canvas.isConnected) return;
      ms += Math.min(100, Math.max(0, now - before)) * pace(); before = now;
      if (ms >= way.all) tell();
      draw();
      if (ms >= way.all + ZOOM) it.done = true; else frame = requestAnimationFrame(step);
    };
    const size = new ResizeObserver(() => { if (w && (it.done || stopped)) draw(); });
    it.end = () => { ms = 1e9; stopped = it.done = true; cancelAnimationFrame(frame); tell(); if (w) draw(); };
    it.stop = () => { stopped = true; cancelAnimationFrame(frame); size.disconnect(); };
    it.style = (s) => { style = s; if (w) draw(); };
    it.ready = load().then((d) => {
      if (!d.land[home]) throw new Error(`No country ${home} on the map`);
      w = d; way = route(w, home, stops, close); size.observe(canvas);
      if (it.done) return draw();
      if (stopped) return;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return it.end();
      before = performance.now(); frame = requestAnimationFrame(step);
    }).catch((e) => { console.warn(e); it.done = true; tell(); });
    return it;
  }
  return { STYLES, name, lasts, load, search };
})();
