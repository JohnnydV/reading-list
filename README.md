# Reading List — Mac app shell

This repo builds only the **shell** of the Reading List Mac app. The app itself and all data
live in iCloud Drive → **Reading List App**:

| File | What it is |
|---|---|
| `Reading List.html` | The real app, loaded live at launch (no rebuild needed to update it) |
| `library.json` | Your books, highlights, favorites, definitions |
| `Libraries/` | Named library snapshots |
| `archive/` | Timestamped backups, raw Kindle highlight imports, deleted libraries |
| `tools/` | Canonical `lib.rs` + `bootstrap.html` and the build script |

## The app's source

`Reading List.html` is built from `app/`, not edited by hand:

- `app/index.html` — template; `{{include path}}` pulls in `styles/`, `markup/`, `js/` and `data/`.
- `npm run build` — writes `dist/Reading List.html`, `dist/web/index.html` and `dist/web/demo.html`
  (the demo is the only build with the sample library). If `app/vendor/chart.umd.min.js` exists,
  Chart.js is bundled in; otherwise it loads from the CDN.
- `npm run deploy` — backs up the live iCloud file to `archive/app/`, then installs the build.
  It refuses if the live file changed since the last deploy (someone edited it directly);
  bring that change into `app/` first, or pass `--force`.
- `npm run dev` — design playground at http://127.0.0.1:5178 (opens it in the browser, or reloads it if open): the app built fresh from `app/`,
  reading your iCloud data read-only (saves stay in memory). Select elements to change text,
  type, size, arrangement and colors; **Export changes** copies a summary to bring back into `app/`.

## Layout

- `ui/index.html` — tiny bootstrap that fetches `Reading List.html` through `read_html`.
- `src-tauri/src/lib.rs` — file commands the app calls. **Edit `tools/lib.rs` in iCloud**
  (or copy back there): `Build Mac App.command` copies it over this file before building.

## Data safety (enforced in `lib.rs`)

- Atomic writes (temp file + rename), so an interrupted save never truncates a file.
- `library.json` is only overwritten with valid library JSON, never empty or garbage.
- A save that drops more than 5 books or 20 highlights archives the old file first
  (`archive/auto-before-shrink-<unix time>.json`).
- Deleting a named library moves it to `archive/deleted-libraries/`.
- An unreadable `library.json` is reported as an error, not treated as empty.

## Build & test

Double-click `tools/Build Mac App.command` in iCloud, or:

```bash
cd src-tauri && cargo test
npm run tauri build -- --bundles app
```
