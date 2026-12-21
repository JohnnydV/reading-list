#!/usr/bin/env python3
import urllib.request, urllib.parse, json, re, gzip, os, time
from concurrent.futures import ThreadPoolExecutor, as_completed
WORK="/tmp"; CANDS=WORK+"/candidates.json"; OUT=WORK+"/dataset.jsonl"; DONE=WORK+"/processed.json"
WALL=38; BATCH=60; WORKERS=10
def get_bytes(url,t=12):
    return urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"rl-model/1.0"}),timeout=t).read()
def get_json(url,t=10):
    return json.load(urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"rl-model/1.0"}),timeout=t))
def count_words(url):
    raw=get_bytes(url)
    if url.endswith(".gz"): raw=gzip.decompress(raw)
    text=raw.decode("utf-8","ignore")
    m1=re.search(r"\*\*\*\s*START OF.*?\*\*\*",text,re.S); m2=re.search(r"\*\*\*\s*END OF.*?\*\*\*",text,re.S)
    body=text[m1.end():m2.start()] if (m1 and m2) else text
    return len(re.findall(r"\b\w+\b",body))
def ol_lookup(title,authors):
    auth=authors[0] if authors else ""
    if "," in auth: p=auth.split(","); auth=f"{p[1].strip()} {p[0].strip()}"
    t=re.split(r"[;:]",title)[0].strip()
    q=urllib.parse.urlencode({"title":t,"author":auth,"limit":"1","fields":"number_of_pages_median,first_publish_year,subject"})
    try:
        doc=(get_json("https://openlibrary.org/search.json?"+q).get("docs") or [{}])[0]
        return doc.get("number_of_pages_median"),doc.get("first_publish_year"),(doc.get("subject") or [])[:8]
    except Exception: return None,None,[]
def work(c):
    try: w=count_words(c["text_url"])
    except Exception: return (c["id"],None)
    if w<2000: return (c["id"],"skip")
    pages,year,olsubj=ol_lookup(c["title"],c["authors"])
    return (c["id"],{"id":c["id"],"title":c["title"],"author":(c["authors"][0] if c["authors"] else ""),
        "words":w,"pages":pages,"year":year,"topic":c["topic"],"subjects":c["subjects"],
        "bookshelves":c["bookshelves"],"ol_subjects":olsubj,"downloads":c["downloads"]})
def main():
    cands=json.load(open(CANDS)); processed=set(json.load(open(DONE))) if os.path.exists(DONE) else set()
    todo=[c for c in cands if c["id"] not in processed][:BATCH]
    start=time.time(); ok=0; tried=0
    with ThreadPoolExecutor(max_workers=WORKERS) as ex:
        futs={ex.submit(work,c):c for c in todo}
        for fut in as_completed(futs):
            if time.time()-start>WALL: break
            cid,res=fut.result(); tried+=1; processed.add(cid)
            if isinstance(res,dict):
                with open(OUT,"a") as f: f.write(json.dumps(res)+"\n"); ok+=1
    json.dump(sorted(processed),open(DONE,"w"))
    total=sum(1 for _ in open(OUT)) if os.path.exists(OUT) else 0
    print(f"batch tried {tried} saved {ok} | processed {len(processed)}/{len(cands)} | rows {total}")
main()
