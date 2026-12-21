// Reading List — Tauri shell (live-load architecture)
//
// This shell does NOT embed the app HTML. It reads `Reading List.html`, `library.json`,
// and the `Libraries/` snapshots LIVE from the iCloud folder at runtime. That means once
// this is built & installed, you never rebuild again for app changes — just update
// Reading List.html in the iCloud folder and reopen (or hit ↻ Load latest) in the app.
//
// The canonical copy of this file is tools/lib.rs in the iCloud folder; the
// "Build Mac App.command" script copies it over src-tauri/src/lib.rs before building.
//
// Data-safety rules enforced here (the app's JS can't bypass them):
//   • Every write is atomic (temp file + rename), so a crash or iCloud hiccup mid-save
//     can never leave a truncated library.json.
//   • library.json is only ever overwritten with valid, non-empty JSON.
//   • If a save would drop more than 5 books or 20 highlights versus the file on disk, the
//     on-disk copy is archived first (archive/auto-before-shrink-<time>.json).
//   • Deleting a named library moves it to archive/deleted-libraries/ instead of erasing it.
//   • File names coming from the UI can't escape their folder.

use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

// The one folder everything lives in (iCloud Drive → "Reading List App").
fn base_dir() -> PathBuf {
    let home = std::env::var("HOME").unwrap_or_default();
    PathBuf::from(home).join("Library/Mobile Documents/com~apple~CloudDocs/Reading List App")
}
fn lib_path() -> PathBuf { base_dir().join("library.json") }
fn html_path() -> PathBuf { base_dir().join("Reading List.html") }
fn libraries_dir() -> PathBuf { base_dir().join("Libraries") }
fn archive_dir() -> PathBuf { base_dir().join("archive") }

fn err<E: ToString>(e: E) -> String { e.to_string() }

// Seconds since the epoch — unique enough for backup file names, no extra crates needed.
fn stamp() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

// Reject names that could point outside their folder ("../x", "a/b", empty, hidden).
fn safe_name(name: &str) -> Result<&str, String> {
    let n = name.trim();
    if n.is_empty() || n.starts_with('.') || n.contains(['/', '\\', ':', '\0']) {
        return Err(format!("invalid file name: {name:?}"));
    }
    Ok(n)
}

// Write to a sibling temp file, flush to disk, then rename over the target.
// rename() is atomic on the same volume, so readers see the old file or the new one, never half.
fn atomic_write(path: &Path, contents: &str) -> io::Result<()> {
    if let Some(dir) = path.parent() { fs::create_dir_all(dir)?; }
    let file_name = path.file_name().and_then(|s| s.to_str()).unwrap_or("file");
    let tmp = path.with_file_name(format!(".{file_name}.tmp"));
    {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(contents.as_bytes())?;
        f.sync_all()?;
    }
    fs::rename(&tmp, path)
}

// Missing file → "" (first run). Any other error is reported, so the app never mistakes
// an unreadable library for an empty one and saves a blank list over it.
fn read_or_empty(path: &Path) -> Result<String, String> {
    // iCloud may replace a file with a ".<name>.icloud" placeholder until it downloads.
    // That's "not here yet", not "doesn't exist" — never let it look like an empty library.
    if let (Some(dir), Some(name)) = (path.parent(), path.file_name().and_then(|s| s.to_str())) {
        if !path.exists() && dir.join(format!(".{name}.icloud")).exists() {
            return Err(format!(
                "{name} hasn't downloaded from iCloud yet. Open the Reading List App folder in Finder to download it, then try again."
            ));
        }
    }
    match fs::read_to_string(path) {
        Ok(s) => Ok(s),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(String::new()),
        Err(e) => Err(err(e)),
    }
}

// (books, highlights) counts of a library document; None if it isn't one.
fn counts(v: &serde_json::Value) -> Option<(usize, usize)> {
    let n = |k: &str| v.get(k).and_then(|x| x.as_array()).map_or(0, |a| a.len());
    v.is_object().then(|| (n("books"), n("highlights")))
}

// Serve the live app HTML to the bootstrap window.
#[tauri::command]
fn read_html() -> String {
    fs::read_to_string(html_path()).unwrap_or_default()
}

#[tauri::command]
fn read_library() -> Result<String, String> {
    read_or_empty(&lib_path())
}

#[tauri::command]
fn write_library(contents: String) -> Result<(), String> {
    let new: serde_json::Value =
        serde_json::from_str(&contents).map_err(|e| format!("refusing to save invalid JSON: {e}"))?;
    let (new_books, new_hl) = counts(&new).ok_or("refusing to save: not a library object")?;

    let p = lib_path();
    let old_text = read_or_empty(&p)?;
    if let Some((old_books, old_hl)) =
        serde_json::from_str::<serde_json::Value>(&old_text).ok().as_ref().and_then(counts)
    {
        // Small edits (deleting a book or two) don't count; wholesale losses do.
        if new_books + 5 < old_books || new_hl + 20 < old_hl {
            let backup = archive_dir().join(format!("auto-before-shrink-{}.json", stamp()));
            atomic_write(&backup, &old_text).map_err(err)?;
        }
    }
    atomic_write(&p, &contents).map_err(err)
}

#[tauri::command]
fn archive_library(name: String) -> Result<(), String> {
    let data = fs::read_to_string(lib_path()).map_err(err)?;
    atomic_write(&archive_dir().join(safe_name(&name)?), &data).map_err(err)
}

// Save a raw copy of an imported Kindle "My Clippings.txt" (or favorites) into archive/highlights/.
#[tauri::command]
fn archive_highlights(name: String, contents: String) -> Result<(), String> {
    let path = archive_dir().join("highlights").join(safe_name(&name)?);
    atomic_write(&path, &contents).map_err(err)
}

#[tauri::command]
fn list_libraries() -> Vec<String> {
    let mut out: Vec<String> = fs::read_dir(libraries_dir())
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().and_then(|s| s.to_str()) == Some("json"))
        .filter_map(|p| p.file_stem().and_then(|s| s.to_str()).map(str::to_string))
        .collect();
    out.sort();
    out
}

fn named_path(name: &str) -> Result<PathBuf, String> {
    Ok(libraries_dir().join(format!("{}.json", safe_name(name)?)))
}

#[tauri::command]
fn read_named_library(name: String) -> Result<String, String> {
    read_or_empty(&named_path(&name)?)
}

#[tauri::command]
fn save_named_library(name: String, contents: String) -> Result<(), String> {
    atomic_write(&named_path(&name)?, &contents).map_err(err)
}

// "Delete" = move into archive/deleted-libraries/, so a mis-click is always recoverable.
#[tauri::command]
fn delete_named_library(name: String) -> Result<(), String> {
    let src = named_path(&name)?;
    if !src.exists() { return Ok(()); }
    let dir = archive_dir().join("deleted-libraries");
    fs::create_dir_all(&dir).map_err(err)?;
    fs::rename(&src, dir.join(format!("{}-{}.json", safe_name(&name)?, stamp()))).map_err(err)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            read_html,
            read_library,
            write_library,
            archive_library,
            archive_highlights,
            list_libraries,
            read_named_library,
            save_named_library,
            delete_named_library
        ])
        .run(tauri::generate_context!())
        .expect("error while running Reading List");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lib(books: usize, hl: usize) -> String {
        serde_json::json!({ "books": vec![1; books], "highlights": vec![1; hl] }).to_string()
    }

    // One test, so the HOME override can't race another test. Uses a scratch HOME — never real data.
    #[test]
    fn data_safety_guards() {
        let home = std::env::temp_dir().join(format!("rl-test-{}", stamp()));
        std::env::set_var("HOME", &home);

        fs::create_dir_all(base_dir()).unwrap();                    // iCloud placeholder → error, not empty
        fs::write(base_dir().join(".library.json.icloud"), "").unwrap();
        assert!(read_library().is_err());
        fs::remove_file(base_dir().join(".library.json.icloud")).unwrap();

        assert_eq!(read_library().unwrap(), "");                    // first run: empty, not an error
        write_library(lib(100, 500)).unwrap();
        assert!(write_library("".into()).is_err());                  // empty never overwrites
        assert!(write_library("{not json".into()).is_err());         // invalid JSON never overwrites
        assert!(write_library("[]".into()).is_err());                // non-library never overwrites
        assert_eq!(read_library().unwrap(), lib(100, 500));

        write_library(lib(99, 500)).unwrap();                        // small delete: no backup
        let backups = || fs::read_dir(archive_dir()).map(|d| d.count()).unwrap_or(0);
        assert_eq!(backups(), 0);
        write_library(lib(10, 0)).unwrap();                          // wholesale loss: old copy archived
        assert_eq!(backups(), 1);

        save_named_library("Fiction".into(), lib(3, 3)).unwrap();
        assert_eq!(list_libraries(), vec!["Fiction"]);
        delete_named_library("Fiction".into()).unwrap();            // moved, not erased
        assert!(list_libraries().is_empty());
        assert_eq!(fs::read_dir(archive_dir().join("deleted-libraries")).unwrap().count(), 1);

        assert!(save_named_library("../escape".into(), "x".into()).is_err());
        assert!(archive_highlights("a/b".into(), "x".into()).is_err());

        fs::remove_dir_all(&home).ok();
    }
}
