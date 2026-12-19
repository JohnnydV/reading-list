"""Find each demo book on Project Gutenberg (matched in the Project Gutenberg catalogue, pg_catalog.csv) and download its plain text.

usage: python3 -I fetch_demo_texts.py <demo_seed.json> <download dir> <pg_catalog.csv>
Writes <dir>/<demo id>.txt and <dir>/index.json ({demo id: gutenberg id or null}). Re-running skips books already done.
"""
import json, os, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

seed, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
UA = {"User-Agent": "reading-list-demo/1.0"}

def get(url, t=30):
    for attempt in range(3):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=t).read()
        except Exception:
            if attempt == 2: raise
            time.sleep(2 + attempt * 3)

def words(s): return set(re.findall(r"[a-z]+", s.lower())) - {"the","a","an","of","and","or","in"}

import csv
CAT = []
for r in csv.DictReader(open(sys.argv[3], encoding="utf-8")):
    if r["Type"] == "Text" and "en" in r["Language"].split("; "):
        CAT.append((int(r["Text#"]), " ".join(r["Title"].split()), r["Authors"].lower()))

def find(b):
    last = b["authorLast"].lower()
    tw = words(b["title"])
    best, bs = None, None
    for gid, title, authors in CAT:
        if last not in authors: continue
        cw = words(title)
        sc = (len(tw & cw) / max(1, len(tw | cw)), -gid)   # title overlap; ties go to the earlier (usually main) edition
        if bs is None or sc > bs: best, bs = gid, sc
    return best if bs and bs[0] >= 0.5 else None
def work(b):
    path = os.path.join(out, f"{b['id']}.txt")
    if os.path.exists(path): return b["id"], "cached"
    try:
        gid = find(b)
        if not gid: return b["id"], None
        url = f"https://www.gutenberg.org/cache/epub/{gid}/pg{gid}.txt"
        txt = get(url, 60).decode("utf-8", "ignore")
        open(path, "w").write(txt)
        return b["id"], gid
    except Exception as e:
        return b["id"], None

books = json.load(open(seed))["books"]
idx_path = os.path.join(out, "index.json")
idx = json.load(open(idx_path)) if os.path.exists(idx_path) else {}
with ThreadPoolExecutor(max_workers=4) as ex:
    for bid, res in ex.map(work, books):
        if res != "cached": idx[str(bid)] = res
json.dump(idx, open(idx_path, "w"))
have = sum(1 for b in books if os.path.exists(os.path.join(out, f"{b['id']}.txt")))
print(f"texts: {have}/{len(books)}")
missing = [b["title"][:50] + " / " + b["authorLast"] for b in books if not os.path.exists(os.path.join(out, f"{b['id']}.txt"))]
print("missing:", missing[:40])
