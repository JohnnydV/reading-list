#!/usr/bin/env python3
"""
Import Kindle highlights into the Reading List app.

Plug your Kindle in via USB, then run this script (or double-click
"Import Kindle Highlights.command"). It finds your Kindle's
`My Clippings.txt`, parses every highlight/note, and merges them into
`library.json` (the same file the web app reads) with source = "kindle".

- Re-running is safe: duplicates are skipped (matched by content).
- Manually-added highlights in the app (source = "manual") are never touched.
- If your Kindle doesn't mount as a drive (many newer models use MTP),
  copy `My Clippings.txt` anywhere and run:  python3 import_kindle_highlights.py /path/to/My\\ Clippings.txt

After importing, (re)open or refresh the web app to see the new highlights.
"""
import os, sys, re, json, glob, uuid, datetime

HERE = os.path.dirname(os.path.abspath(__file__))
# library.json lives at the top of the Reading List App folder; this script may sit in a subfolder.
def _find_library():
    for c in [os.path.join(HERE, "library.json"),
              os.path.join(HERE, "..", "library.json"),
              os.path.expanduser("~/Library/Mobile Documents/com~apple~CloudDocs/Reading List App/library.json")]:
        if os.path.isfile(c):
            return os.path.abspath(c)
    return os.path.abspath(os.path.join(HERE, "..", "library.json"))
LIBRARY = _find_library()
FOLDER = os.path.dirname(LIBRARY)

def find_clippings(arg=None):
    if arg and os.path.isfile(arg):
        return arg
    candidates = []
    # macOS mounted Kindle (mass-storage models)
    candidates += glob.glob("/Volumes/*/documents/My Clippings.txt")
    candidates += glob.glob("/Volumes/*/My Clippings.txt")
    # Windows drive letters
    candidates += glob.glob("[A-Z]:/documents/My Clippings.txt")
    # a copy dropped into the app folder (or next to this script)
    candidates += [os.path.join(FOLDER, "My Clippings.txt"), os.path.join(HERE, "My Clippings.txt")]
    for c in candidates:
        if os.path.isfile(c):
            return c
    return None

def norm_title(s):
    return (s or "").strip().lower()

def parse_author(raw):
    """'Frankopan, Peter' -> 'Peter Frankopan'; leave others as-is."""
    raw = (raw or "").strip()
    if raw.count(",") == 1:
        last, first = [p.strip() for p in raw.split(",")]
        if last and first:
            return f"{first} {last}"
    return raw

def parse_date(meta):
    m = re.search(r"Added on (.+)$", meta)
    if not m:
        return None
    raw = m.group(1).strip()
    for fmt in ("%A, %B %d, %Y %I:%M:%S %p", "%A, %d %B %Y %H:%M:%S"):
        try:
            return datetime.datetime.strptime(raw, fmt).date().isoformat()
        except ValueError:
            pass
    return raw  # keep whatever Kindle wrote if we can't parse it

def parse_clippings(text):
    text = text.lstrip("﻿")
    out = []
    for block in text.split("=========="):
        lines = [ln.rstrip() for ln in block.strip().splitlines()]
        if len(lines) < 2:
            continue
        title_line, meta = lines[0].strip(), lines[1].strip()
        body = "\n".join(lines[2:]).strip()
        tm = re.search(r"Your (Highlight|Note|Bookmark)", meta, re.I)
        kind = (tm.group(1).lower() if tm else "highlight")
        if kind == "bookmark" or not body:
            continue
        m = re.match(r"^(.*)\(([^()]*)\)\s*$", title_line)
        if m:
            title, author = m.group(1).strip(), parse_author(m.group(2))
        else:
            title, author = title_line, ""
        page = (re.search(r"page ([0-9ivxlcdm]+)", meta, re.I) or [None, None])[1]
        loc = (re.search(r"Location (\d+(?:-\d+)?)", meta, re.I) or [None, None])[1]
        out.append({"key": norm_title(title), "title": title, "author": author,
                    "type": kind, "text": body, "page": page, "location": loc,
                    "added": parse_date(meta), "source": "kindle"})
    return out

def sig(h):
    """Content signature for de-duplication (must match the web app's hlSig)."""
    return f"{norm_title(h.get('title'))}|{h.get('type')}|{h.get('location') or ''}|{(h.get('text') or '')[:80].strip().lower()}"

def main():
    arg = sys.argv[1] if len(sys.argv) > 1 else None
    path = find_clippings(arg)
    if not path:
        print("Couldn't find 'My Clippings.txt'.")
        print("• Make sure your Kindle is plugged in and shows up as a drive, OR")
        print("• copy My Clippings.txt into this folder, OR")
        print("• run:  python3 import_kindle_highlights.py \"/path/to/My Clippings.txt\"")
        sys.exit(1)
    print(f"Reading highlights from: {path}")
    with open(path, encoding="utf-8", errors="ignore") as f:
        raw = f.read()
    parsed = parse_clippings(raw)
    print(f"Found {len(parsed)} highlights/notes on the device.")

    # Safety net: keep a raw, timestamped copy of the clippings in archive/highlights/
    try:
        hdir = os.path.join(FOLDER, "archive", "highlights")
        os.makedirs(hdir, exist_ok=True)
        stamp = datetime.datetime.now().strftime("%Y-%m-%d-%H%M%S")
        with open(os.path.join(hdir, f"My Clippings-{stamp}.txt"), "w", encoding="utf-8") as f:
            f.write(raw)
        print(f"  (archived a copy to archive/highlights/My Clippings-{stamp}.txt)")
    except Exception as e:
        print(f"  (couldn't archive a copy: {e})")

    if not os.path.isfile(LIBRARY):
        print(f"library.json not found next to this script ({LIBRARY}). Aborting.")
        sys.exit(1)
    with open(LIBRARY, encoding="utf-8") as f:
        lib = json.load(f)
    if isinstance(lib, list):
        lib = {"schemaVersion": 1, "books": lib}
    highlights = lib.get("highlights", [])
    existing = {sig(h) for h in highlights}

    # title -> library book title (nice casing) for matched books
    titles = {norm_title(b.get("title")): b.get("title") for b in lib.get("books", [])}
    # Kindle title -> library title, for books Kindle names differently (kept in library.json)
    aliases = lib.get("titleAliases") or {}
    added, matched = 0, 0
    for h in parsed:
        if h["key"] in aliases:
            h["title"] = aliases[h["key"]]
            h["key"] = norm_title(h["title"])
        if h["key"] in titles:
            h["title"] = titles[h["key"]]  # use the library's title casing
        s = sig(h)
        if s in existing:
            continue
        if h["key"] in titles:
            matched += 1
        h["id"] = "k" + uuid.uuid4().hex[:12]
        highlights.append(h)
        existing.add(s)
        added += 1

    lib["highlights"] = highlights
    lib["highlightsUpdated"] = datetime.datetime.now().isoformat(timespec="seconds")
    with open(LIBRARY, "w", encoding="utf-8") as f:
        json.dump(lib, f, indent=2, ensure_ascii=False)

    total_books = len({h["key"] for h in highlights})
    print(f"\n✓ Added {added} new highlight(s) ({matched} matched to books already in your library).")
    print(f"  library.json now holds {len(highlights)} highlights across {total_books} books.")
    if added:
        print("  Refresh or reopen the web app to see them.")
    else:
        print("  Nothing new — you're up to date.")

if __name__ == "__main__":
    main()
