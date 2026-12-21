"""Add highlights (full paragraphs) to each demo book, taken from the book's Project Gutenberg text.
Each book gets at least one; how many varies (a long tail, longer books lean higher), like a real library.

usage: python3 -I add_demo_highlights.py <demo_seed.json> <dir of <book id>.txt> <out.json>
Fixed seed: the same paragraphs every run. Each highlight's date falls while the book was being read,
in proportion to how far into the book the paragraph is.
"""
import json, random, re, sys
from datetime import date, timedelta

lib = json.load(open(sys.argv[1]))
texts = sys.argv[2]
ANCHOR = date.fromisoformat(lib["demoAnchor"])
BAD = re.compile(r"CHAPTER|Chapter [IVXLC\d]|Gutenberg|\[Illustration|Footnote|\[\d+\]|http|www\.|\||_{2,}|\*\s*\*|^\s*[IVXLC]+\.\s", re.I)

# period language that shouldn't headline a public demo: skip paragraphs that use it
AVOID = re.compile(r"\b(nigg\w*|negro\w*|darkey\w*|darkie\w*|coon\w*|savages?|squaws?|chink\w*|japs?|kike\w*|half-breed\w*|"
                   r"mulatto\w*|redskins?|coolies?|retard\w*|idiot\w*|lunatic\w*|rape\w*|ravish\w*)\b", re.I)

def body(t):
    t = t.replace("\r\n", "\n").lstrip("\ufeff")
    a = re.search(r"\*\*\*\s*START OF.*?\*\*\*", t, re.S)
    b = re.search(r"\*\*\*\s*END OF.*?\*\*\*", t, re.S)
    return t[a.end():b.start()] if a and b else t

def paragraphs(t):
    pos = 0
    for block in re.split(r"\n\s*\n", t):
        i = t.find(block, pos); pos = i + len(block)
        lines = [l for l in block.split("\n") if l.strip()]
        if not lines: continue
        text = re.sub(r"\s+", " ", " ".join(l.strip() for l in lines)).replace("_", "").strip()
        avg = sum(len(l.strip()) for l in lines) / len(lines)
        yield i, text, avg

def good(text, avg, strict):
    lo, hi = (350, 900) if strict else (200, 1100)
    if not (lo <= len(text) <= hi) or BAD.search(text) or AVOID.search(text): return False
    if not re.match(r"^[\"'“‘(A-Z]", text) or not re.search(r"[.!?][\"'”’)]?$", text): return False
    letters = [c for c in text if c.isalpha()]
    if sum(c.isupper() for c in letters) > 0.15 * len(letters): return False
    if sum(c.isdigit() for c in text) > 0.02 * len(text): return False
    return avg >= 45 if strict else True          # strict: prose, not verse

def b36(n):
    s = ""
    while n: n, r = divmod(n, 36); s = "0123456789abcdefghijklmnopqrstuvwxyz"[r] + s
    return s

FEATURED = {136: 40}   # The Odyssey (Butler's prose translation): the most-highlighted demo book

hl, missing = [], []
for b in lib["books"]:
    rng = random.Random(1000 + b["id"])
    try: t = body(open(f"{texts}/{b['id']}.txt", encoding="utf-8", errors="ignore").read())
    except FileNotFoundError: missing.append(b["title"]); continue
    n = len(t)
    want = max(1, min(30, round(rng.lognormvariate(0.9, 0.85) * min(2.0, max(0.5, (b.get("pages") or 300) / 300)))))
    want = FEATURED.get(b["id"], want)
    picks = []
    for strict in (True, False):
        cands = [(i, p) for i, p, avg in paragraphs(t) if 0.05 * n <= i <= 0.95 * n and good(p, avg, strict)]
        if cands: picks = sorted(rng.sample(cands, min(want, len(cands)))); break
    if not picks: missing.append(b["title"]); continue
    for i, text in picks:
      frac = i / n
      start = date.fromisoformat(b["dateStarted"])
      end = date.fromisoformat(b["dateFinished"]) if b["dateFinished"] else ANCHOR
      if not b["dateFinished"]: frac = min(frac, 0.9)
      added = start + timedelta(days=round((end - start).days * frac))
      loc = i // 150 + 1
      hl.append({"id": b36(rng.getrandbits(64))[:13], "key": b["title"].strip().lower(), "title": b["title"],
               "author": f"{b['authorFirst']} {b['authorLast']}".strip(), "type": "highlight", "text": text,
               "page": str(max(1, round(frac * (b.get("pages") or 300)))), "location": f"{loc}-{loc + len(text) // 150 + 1}",
               "added": added.isoformat(), "source": "gutenberg", "fav": rng.random() < 0.08})

lib["highlights"] = hl
lib["highlightsUpdated"] = ANCHOR.isoformat() + "T20:00:00.000Z"   # midday in US time zones
json.dump(lib, open(sys.argv[3], "w"), ensure_ascii=False, separators=(",", ":"))
from collections import Counter
per = Counter(h["key"] for h in hl)
print(f"highlights: {len(hl)} across {len(per)} titles ({len(lib['books'])} books), favorites {sum(h['fav'] for h in hl)}, "
      f"length {min(len(h['text']) for h in hl)}–{max(len(h['text']) for h in hl)} chars")
print("no paragraph found:", missing)
