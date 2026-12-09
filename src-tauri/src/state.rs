//! The app's saved state as a JSON file in the app data folder, plus a daily backup of the
//! previous version. WebView2's own storage has been wiped by reinstalls, so this is the copy
//! that counts.

use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const KEEP_BACKUPS: usize = 14;

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|e| e.to_string())
}

/// Data folders used by earlier builds under a different app identifier, newest first.
const OLD_IDENTIFIERS: &[&str] = &["dev.spinnr.desktop"];

/// First launch under a new identifier: bring the state file (and its backups) over from the old
/// folder. The old folder is left as it was.
fn migrate_from_old_identifier(dir: &PathBuf) {
    if dir.join("state.json").exists() {
        return;
    }
    let Some(parent) = dir.parent() else { return };
    for old in OLD_IDENTIFIERS {
        let old_dir = parent.join(old);
        let old_state = old_dir.join("state.json");
        if !old_state.exists() {
            continue;
        }
        if fs::create_dir_all(dir).is_err() || fs::copy(&old_state, dir.join("state.json")).is_err() {
            return;
        }
        if let Ok(entries) = fs::read_dir(old_dir.join("backups")) {
            let backups = dir.join("backups");
            let _ = fs::create_dir_all(&backups);
            for e in entries.flatten() {
                let _ = fs::copy(e.path(), backups.join(e.file_name()));
            }
        }
        return;
    }
}

#[tauri::command]
pub fn state_load(app: AppHandle) -> Result<Option<String>, String> {
    let dir = dir(&app)?;
    migrate_from_old_identifier(&dir);
    let path = dir.join("state.json");
    match fs::read_to_string(&path) {
        Ok(s) => Ok(Some(s)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("{}: {e}", path.display())),
    }
}

#[tauri::command]
pub fn state_save(app: AppHandle, json: String) -> Result<(), String> {
    // Refuse anything that isn't a saved state, so a bug can't replace the file with junk.
    let parsed: serde_json::Value = serde_json::from_str(&json).map_err(|e| e.to_string())?;
    if !parsed.get("wheels").map_or(false, |w| w.is_array()) {
        return Err("not a Spinnr state".into());
    }
    let dir = dir(&app)?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join("state.json");
    // An older Spinnr must not overwrite state saved by a newer one.
    let version = |v: &serde_json::Value| v.get("version").and_then(|v| v.as_u64()).unwrap_or(1);
    if let Some(existing) = fs::read_to_string(&path).ok().and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok()) {
        if version(&existing) > version(&parsed) {
            return Err(format!("state.json is format {}, newer than this Spinnr's {}", version(&existing), version(&parsed)));
        }
    }
    if path.exists() {
        backup(&dir, &path);
    }
    // Write beside it, then swap in, so a crash mid-write can't leave half a file.
    let tmp = dir.join("state.json.tmp");
    fs::write(&tmp, json).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

/// Keep the first version of each day before it's overwritten; prune to the newest few.
fn backup(dir: &PathBuf, path: &PathBuf) {
    let backups = dir.join("backups");
    if fs::create_dir_all(&backups).is_err() {
        return;
    }
    let target = backups.join(format!("state-{}.json", today()));
    if !target.exists() {
        let _ = fs::copy(path, &target);
    }
    if let Ok(entries) = fs::read_dir(&backups) {
        let mut names: Vec<PathBuf> = entries
            .filter_map(|e| e.ok().map(|e| e.path()))
            .filter(|p| p.file_name().and_then(|n| n.to_str()).map_or(false, |n| n.starts_with("state-")))
            .collect();
        names.sort();
        let excess = names.len().saturating_sub(KEEP_BACKUPS);
        for old in names.into_iter().take(excess) {
            let _ = fs::remove_file(old);
        }
    }
}

/// Today's UTC date as YYYY-MM-DD (civil-from-days, no date crate needed).
fn today() -> String {
    let days = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() / 86_400).unwrap_or(0) as i64;
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{y:04}-{m:02}-{d:02}")
}

/// Ask where to save, then write the text there. Returns the chosen path, or None if cancelled.
#[tauri::command]
pub async fn save_text_file(app: AppHandle, filename: String, contents: String) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let ext = filename.rsplit('.').next().unwrap_or("txt").to_string();
    let Some(chosen) = app
        .dialog()
        .file()
        .set_file_name(&filename)
        .add_filter(ext.to_uppercase(), &[ext.as_str()])
        .blocking_save_file()
    else {
        return Ok(None);
    };
    let path = chosen.into_path().map_err(|e| e.to_string())?;
    fs::write(&path, contents).map_err(|e| e.to_string())?;
    Ok(Some(path.display().to_string()))
}
