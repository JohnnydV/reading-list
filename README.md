# Reading List

A personal reading tracker: one HTML file that runs in a browser (this site) and inside the Mac app,
which loads it from iCloud and saves to `library.json` there.

## Layout

- `src/index.html`: the page, with `@@TOKENS@@` where the other parts go
- `src/styles.css`, `src/app.js` (core app), `src/tiles.js` (Dashboard and Model tiles), `src/icon.png`
- `data/demo-library.json`: the starter library (Gutenberg demo; see `tools/demo/README.md`)
- `data/word-model-training.json`: training data for the word-count model
- `index.html`: the built app, served by GitHub Pages (don't edit by hand)

## Build

    python3 tools/build.py              # build index.html and check it
    python3 tools/build.py --install    # ...and install it as the Mac app's "Reading List.html"

The checks: JSON parses, JavaScript syntax (needs `node`), the starter library is the demo, and none of
your own highlights appear in the page. Installing backs up the current app first, writes atomically,
and confirms `library.json` still has the same number of books and highlights.
