"""Give the Gutenberg demo library a believable reading history (fixed seed, so it's the same every build).

A simulated reader works backwards from ANCHOR: two books in progress, then finished books one after
another. Pace varies by year (busy and quiet years), by season (summer and December run faster), and by
book; most books start a day or two after the last one ends, some overlap it, and now and then there's a
slump of a few weeks. Only dates change: titles, authors, pages and word counts stay as they are.

usage: python3 gen_demo.py <library .json, or a built .html> <out.json>
"""
import json, math, random, re, sys
from datetime import date, timedelta

ANCHOR = date(2026, 12, 19)          # the day the history ends; the app shifts it forward to "today"
rng = random.Random(20261219)

src = open(sys.argv[1]).read()
seed = src if sys.argv[1].endswith(".json") else \
    re.search(r'<script type="application/json" id="seed">(.*?)</script>', src, re.S).group(1)
lib = json.loads(seed)
books = lib["books"]
for b in books:                       # catalogue leftovers: "Title : $b subtitle" → title and subtitle
    if " : $b " in b["title"]:
        t, sub = b["title"].split(" : $b ", 1)
        b["title"], b["subtitle"] = t.strip(), (b.get("subtitle") or sub.strip().strip("[]"))
order = books[:]
rng.shuffle(order)                    # mix genres through time

year_pace = {}                        # words/day multiplier for each year: some years busier than others
def pace(d):
    if d.year not in year_pace:
        year_pace[d.year] = rng.uniform(0.6, 1.45)
    season = {1: 1.0, 2: 0.95, 3: 0.8, 4: 0.85, 5: 1.0, 6: 1.25, 7: 1.35, 8: 1.2,
              9: 0.9, 10: 0.95, 11: 1.05, 12: 1.3}[d.month]
    return 6200 * year_pace[d.year] * season

def duration(b, end):
    words = b.get("wordsActual") or (b.get("pages") or 250) * 300
    wpd = pace(end) * math.exp(rng.gauss(0, 0.35))
    return max(2, round(words / wpd))

for b in books:
    b["completed"] = True
    b["abandoned"] = False

# two books in progress right now
for b, started_ago in zip(order[:2], (9, 23)):
    b["dateStarted"] = (ANCHOR - timedelta(days=started_ago)).isoformat()
    b["dateFinished"] = None
    b["completed"] = False
    b["days"] = None
    b["year"] = ANCHOR.year

# finished books, newest first
cursor = ANCHOR - timedelta(days=rng.randint(1, 4))      # when the most recent book was finished
for b in order[2:]:
    end = cursor
    start = end - timedelta(days=duration(b, end) - 1)
    b["dateStarted"], b["dateFinished"] = start.isoformat(), end.isoformat()
    b["days"] = (end - start).days + 1
    b["year"] = end.year
    r = rng.random()
    if r < 0.08:                      # a slump before this book
        gap = rng.randint(14, 45)
    elif r < 0.30:                    # read alongside the previous book (overlap)
        gap = -rng.randint(2, max(3, b["days"] // 2))
    else:
        gap = rng.randint(0, 4)
    cursor = start - timedelta(days=gap + 1)

books.sort(key=lambda b: b["dateStarted"])        # number books in reading order, so the newest list first
for i, b in enumerate(books, 1):
    b["id"] = i
lib["books"] = books
lib["demoAnchor"] = ANCHOR.isoformat()
json.dump(lib, open(sys.argv[2], "w"), ensure_ascii=False, separators=(",", ":"))

# summary
from collections import Counter
fin = [b for b in books if b["dateFinished"]]
print("span", min(b["dateStarted"] for b in books), "→", max(b["dateFinished"] for b in fin))
print("per year", sorted(Counter(b["year"] for b in fin).items()))
months = Counter(b["dateFinished"][:7] for b in fin)
print("months with 0 finished (of those in range):",
      sum(1 for y in range(2017, 2027) for m in range(1, 13) if f"{y}-{m:02d}" not in months and f"{y}-{m:02d}" <= "2026-12"))
print("max in a month", max(months.values()))
print("in progress", [b["title"][:40] for b in books if not b["dateFinished"]])
