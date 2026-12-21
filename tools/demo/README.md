# Demo library

`app/data/demo-library.json` is the starter library the web app opens with: 200 public-domain books from
Project Gutenberg, with a made-up reading history and highlighted paragraphs (one to a few dozen per book).

How it was made (each step uses a fixed random seed, so it's repeatable):

1. `gen_demo.py <library> <out.json>`: gives the books a reading history that ends on `demoAnchor`.
   The app moves every date forward by the days since then when the demo loads, so it always ends "today".
   The original book list (before any history) is `demo.html` in commit 7a6324d.
2. `fetch_demo_texts.py <out.json> <download dir> <pg_catalog.csv>`: finds each book in Gutenberg's catalogue
   (https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv) and downloads its plain text.
3. `add_demo_highlights.py <out.json> <download dir> <final.json>`: picks prose paragraphs from each book (a varied number, at least one),
   skipping front/back matter and offensive period language.

Copy the result to `app/data/demo-library.json` and run `python3 tools/build.py`.
