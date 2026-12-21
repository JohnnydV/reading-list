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
