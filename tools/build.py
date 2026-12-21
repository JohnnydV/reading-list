#!/usr/bin/env python3
"""Build Reading List into one HTML file, check it, and optionally install it into the Mac app.

    python3 tools/build.py              build index.html (the web app) and run the checks
    python3 tools/build.py --install    ...then install the same file as the Mac app's "Reading List.html"

Sources: src/index.html is the page, with @@TOKENS@@ for the parts kept in their own files:
src/styles.css, src/app.js (which pulls in src/tiles.js, src/profile.js, src/queue.js, src/columns.js and src/features.js at their /*@include …*/ markers), src/icon.png,
data/demo-library.json (the starter library) and data/word-model-training.json.

The Mac app ignores the starter library (it always reads library.json), so the web app and the Mac app
are the same file. Installing never touches library.json; it checks the book and highlight counts anyway.
"""
import base64, hashlib, json, os, re, shutil, subprocess, sys, tempfile
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICLOUD = os.path.expanduser("~/Library/Mobile Documents/com~apple~CloudDocs/Reading List App")
LIVE = os.path.join(ICLOUD, "Reading List.html")
LIBRARY = os.path.join(ICLOUD, "library.json")
STAMP = os.path.join(ICLOUD, "tools", ".installed-build.sha256")   # hash of the last file this script installed
BACKUPS = os.path.expanduser("~/Reading List Backups/app-versions")


def read(rel, mode="r"):
    with open(os.path.join(ROOT, rel), mode, **({} if "b" in mode else {"encoding": "utf-8", "newline": ""})) as f:
        return f.read()


def fail(msg):
    sys.exit(f"✗ {msg}")


def build():
    page = read("src/index.html")
    js = read("src/app.js")
    for part in ("tiles.js", "profile.js", "queue.js", "columns.js", "features.js"):
        marker = f"/*@include {part}*/"
        if js.count(marker) != 1: fail(f"src/app.js must include {part} exactly once")
        js = js.replace(marker, read(f"src/{part}"))
    seed, train = read("data/demo-library.json"), read("data/word-model-training.json")
    for name, text in [("demo-library.json", seed), ("word-model-training.json", train)]:
        try: json.loads(text)
        except ValueError as e: fail(f"data/{name} isn't valid JSON: {e}")
        if "</" in text: fail(f"data/{name} contains '</', which would end its <script> tag early")
    parts = {"@@ICON@@": "data:image/png;base64," + base64.b64encode(read("src/icon.png", "rb")).decode(),
             "@@CSS@@": read("src/styles.css"), "@@SEED@@": seed, "@@TRAINDATA@@": train, "@@JS@@": js}
    for tok in parts:
        if tok not in page: fail(f"src/index.html is missing {tok}")
    for tok, val in parts.items():
        page = page.replace(tok, val)
    return page, js


def check(page, js):
    # JavaScript syntax (needs node; skipped if it isn't installed)
    if shutil.which("node"):
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as f:
            f.write(js)
        r = subprocess.run(["node", "--check", f.name], capture_output=True, text=True)
        os.unlink(f.name)
        if r.returncode: fail("JavaScript syntax error:\n" + r.stderr[-2000:])
    # The starter library must be the demo, and none of your own highlights may appear in the page.
    seed = json.loads(re.search(r'<script type="application/json" id="seed">(.*?)</script>', page, re.S).group(1))
    if not str(seed.get("name", "")).endswith("(demo)"): fail("the starter library isn't the demo library")
    if os.path.exists(LIBRARY):
        lib = json.load(open(LIBRARY, encoding="utf-8"))
        leaked = [h for h in lib.get("highlights", []) if len(h.get("text") or "") > 40 and h["text"][:60] in page]
        if leaked: fail(f"{len(leaked)} of your own highlights appear in the built page")
        mine = {(b.get("title") or "").strip().lower() for b in lib.get("books", [])}
        shared = [b["title"] for b in seed["books"] if b["title"].strip().lower() in mine]
        if shared: print(f"  note: {len(shared)} demo book title(s) also in your library (public-domain books): {shared[:3]}")
    print("✓ checks passed")


def counts():
    o = json.load(open(LIBRARY, encoding="utf-8"))
    return len(o.get("books", [])), len(o.get("highlights", []))


def sha(data): return hashlib.sha256(data).hexdigest()


def install(page, force):
    if not os.path.exists(LIVE): fail(f"no installed app at {LIVE}")
    live = open(LIVE, "rb").read()
    new = page.encode("utf-8")
    if live == new: print("✓ already installed (no change)"); return
    last = open(STAMP).read().strip() if os.path.exists(STAMP) else None
    if sha(live) != last and not force:
        fail("the installed app isn't the last build this script installed (edited elsewhere, or first run). "
             "Compare it first, then re-run with --force.")
    before = counts()
    os.makedirs(BACKUPS, exist_ok=True)
    backup = os.path.join(BACKUPS, f"Reading List {datetime.now():%Y-%m-%d %H%M%S}.html")
    open(backup, "wb").write(live)
    tmp = os.path.join(ICLOUD, ".Reading List.html.tmp")
    with open(tmp, "wb") as f:
        f.write(new); f.flush(); os.fsync(f.fileno())
    os.replace(tmp, LIVE)
    if open(LIVE, "rb").read() != new: fail("installed file doesn't match the build")
    os.makedirs(os.path.dirname(STAMP), exist_ok=True)
    open(STAMP, "w").write(sha(new) + "\n")
    after = counts()
    if after != before: fail(f"library.json changed during install: {before} → {after}")
    print(f"✓ installed; previous version backed up to {backup}")
    print(f"✓ library.json unchanged: {after[0]} books, {after[1]} highlights")


def main():
    args = set(sys.argv[1:])
    page, js = build()
    check(page, js)
    open(os.path.join(ROOT, "index.html"), "w", encoding="utf-8", newline="").write(page)
    print(f"✓ built index.html ({len(page.encode()):,} bytes)")
    if "--install" in args:
        install(page, "--force" in args)


if __name__ == "__main__":
    main()
