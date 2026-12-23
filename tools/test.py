"""The check before a release, by itself, in under a minute:

    py -I tools/test.py [Scrobbles.csv]

Loads the scrobbles (default: the file next to the live folder) into an empty browser without a window, runs tools/smoke.js, and opens every
page on a phone and on desktop: no errors, nothing that sticks out sideways. Your own browser isn't touched and nothing leaves this PC.
The browser comes from tools/test.py of Friends2000 (the folder Top2000 in the user folder)."""
import functools, importlib.util, sys, threading, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT, HOME = Path(__file__).resolve().parent.parent, Path.home()
CSV = Path(sys.argv[1]) if len(sys.argv) > 1 else next((p for p in (ROOT.parent / "Scrobbles.csv", HOME / "OneDrive/Apps/ScrobblerStudio/Scrobbles.csv") if p.exists()), None)
THEIRS = HOME / "Top2000" / "tools" / "test.py"
if not THEIRS.exists(): sys.exit(f"Needs {THEIRS} (git clone https://github.com/aBestman/Top2000).")
if not CSV or not CSV.exists(): sys.exit("No Scrobbles.csv found: give its path.")
spec = importlib.util.spec_from_file_location("friends2000_test", THEIRS); lib = importlib.util.module_from_spec(spec); spec.loader.exec_module(lib)
PAGES = ["index.html#scrobbles", "index.html#song", "index.html#race", "index.html#top2000", "index.html#playlists", "index.html#lab", "settings.html"]


class Handler(lib.http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
    def translate_path(self, path): return str(CSV) if path == "/__scrobbles.csv" else super().translate_path(path)


def job(name, size, port):
    b, t0, out = lib.Browser(size), time.time(), []
    def open_(page):
        b.cmd("Page.navigate", url="about:blank"); b.cmd("Page.navigate", url=f"http://localhost:{port}/{page}"); time.sleep(1.2)
        b.js("new Promise(d=>document.readyState==='complete'?d():addEventListener('load',d))")
    try:
        open_("index.html"); b.js("(async()=>{await Studio.importCSV(await(await fetch('/__scrobbles.csv')).text())})()", 90)
        if name == "smoke":
            r = b.js("(async()=>{const r=await(await import('./tools/smoke.js')).run();return{n:r.results?.length||0,failed:r.failed||[{name:'no data'}]}})()", 90)
            return name, r["n"], [f"{f['name']}: {f.get('note', '')}" for f in r["failed"]], time.time() - t0
        for page in PAGES:
            del b.wrong[:]; open_(page); time.sleep(1.3)
            wide = b.js("document.documentElement.scrollWidth-innerWidth")
            if wide > 0: out.append(f"{page}: sticks out {wide} px sideways")
            if b.js("document.body.innerText.trim().length") < 40: out.append(f"{page}: empty")
            out += [f"{page}: {w[:300]}" for w in b.wrong]
        b.cmd("Page.navigate", url=f"http://localhost:{port}/top2000.html?list=t2k"); time.sleep(1)      # the old address of Friends2000
        if not any("abestman.github.io/Top2000/" in x for x in b.outside): out.append("top2000.html: doesn't go to Friends2000")
        return name, 3 * len(PAGES) + 1, out, time.time() - t0
    except Exception as e: return name, 1, [f"stopped: {e}"], time.time() - t0
    finally: b.close()


server = lib.Server(("127.0.0.1", 0), functools.partial(Handler, directory=str(ROOT))); threading.Thread(target=server.serve_forever, daemon=True).start()
bad = 0
with ThreadPoolExecutor(4) as pool:
    for name, n, wrong, s in pool.map(lambda j: job(*j, server.server_port), [("smoke", (412, 915)), ("pages, phone", (412, 915)), ("pages, small phone", (375, 667)), ("pages, desktop", (1280, 800))]):
        bad += len(wrong); print(f"{'WRONG' if wrong else 'ok   '} {name:20} {n} checks  {s:.0f} s", *(f"      {w}" for w in wrong), sep="\n", flush=True)
print("\nALL OK" if not bad else f"\n{bad} WRONG"); sys.exit(bool(bad))
