//! App-level files in the config folder (never in a manuscript): remembered workspace state and settings, plus the
//! reusable stylesheet library the owner points the app at.
use serde::Serialize;
use std::{fs, io::Write, path::{Path, PathBuf}};
use crate::books::{config_dir, read_settings, write_settings};

const STATE_LIMIT: usize = 1_000_000;
const STYLESHEET_LIMIT: u64 = 2_000_000;
fn state_file(dir: &Path) -> PathBuf { dir.join("workspace.json") }
fn atomic_write(dir: &Path, target: &Path, bytes: &[u8]) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let mut temp = tempfile::NamedTempFile::new_in(dir).map_err(|e| e.to_string())?;
    temp.write_all(bytes).map_err(|e| e.to_string())?;
    if let Err(first) = temp.persist(target) { // Windows may refuse to replace a file another program has open
        fs::write(target, bytes).map_err(|e| format!("{} (and in place: {e})", first.error))?;
    }
    Ok(())
}
pub fn load_state_inner(dir: &Path) -> Option<serde_json::Value> { fs::read_to_string(state_file(dir)).ok().and_then(|t| serde_json::from_str(&t).ok()) }
pub fn save_state_inner(dir: &Path, state: &serde_json::Value) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(state).map_err(|e| e.to_string())?;
    if bytes.len() > STATE_LIMIT { return Err("Workspace state is too large".into()); }
    atomic_write(dir, &state_file(dir), &bytes)
}
#[tauri::command]
pub fn load_workspace_state(app: tauri::AppHandle) -> Result<Option<serde_json::Value>, String> { Ok(load_state_inner(&config_dir(&app)?)) }
#[tauri::command]
pub fn save_workspace_state(app: tauri::AppHandle, state: serde_json::Value) -> Result<(), String> { save_state_inner(&config_dir(&app)?, &state) }

fn settings_value(dir: &Path) -> serde_json::Value { serde_json::to_value(read_settings(dir)).unwrap_or_default() }
#[tauri::command]
pub fn get_settings(app: tauri::AppHandle) -> Result<serde_json::Value, String> { Ok(settings_value(&config_dir(&app)?)) }
/// Applies `stylesheetDir` (string or null) and `defaultLayout` (object or null); other settings are kept.
pub fn save_settings_inner(dir: &Path, patch: &serde_json::Value) -> Result<serde_json::Value, String> {
    let mut settings = read_settings(dir);
    if let Some(v) = patch.get("stylesheetDir") {
        settings.stylesheet_dir = match v.as_str() { Some(p) if Path::new(p).is_dir() => Some(p.to_string()), Some(p) if !p.is_empty() => return Err(format!("{p} is not a folder")), _ => None };
    }
    if let Some(v) = patch.get("sharedArtworkDir") {
        settings.shared_artwork_dir = match v.as_str() { Some(p) if Path::new(p).is_dir() => Some(p.to_string()), Some(p) if !p.is_empty() => return Err(format!("{p} is not a folder")), _ => None };
    }
    if let Some(v) = patch.get("defaultLayout") {
        settings.default_layout = if v.is_null() { None } else {
            let columns = v["columns"].as_u64().unwrap_or(1);
            let start = v["chapterStart"].as_str().unwrap_or("page");
            if !(columns == 1 || columns == 2) || !(start == "page" || start == "continuous") { return Err("Invalid default layout".into()); }
            Some(serde_json::json!({"columns": columns, "columnGap": v["columnGap"].as_str().filter(|g| g.len() < 10 && g.chars().all(|c| c.is_ascii_alphanumeric() || c == '.')).unwrap_or("0.3in"), "columnRule": v["columnRule"].as_bool().unwrap_or(false), "chapterStart": start}))
        };
    }
    write_settings(dir, &settings)?;
    Ok(settings_value(dir))
}
#[tauri::command]
pub fn save_app_settings(app: tauri::AppHandle, patch: serde_json::Value) -> Result<serde_json::Value, String> { save_settings_inner(&config_dir(&app)?, &patch) }

#[tauri::command]
pub async fn choose_folder(title: String) -> Result<Option<String>, String> {
    Ok(rfd::AsyncFileDialog::new().set_title(&title).pick_folder().await.map(|f| f.path().to_string_lossy().into_owned()))
}

#[derive(Serialize)]
pub struct StyleEntry { name: String, bytes: u64 }
fn valid_css_name(name: &str) -> bool { !name.is_empty() && name.len() <= 120 && !name.contains(['/', '\\']) && !name.starts_with('.') && name.to_ascii_lowercase().ends_with(".css") }
/// The .css files directly inside the stylesheet folder, by name. Unreadable or oversized files are left out.
pub fn list_stylesheets_inner(dir: &str) -> Result<Vec<StyleEntry>, String> {
    let mut out: Vec<StyleEntry> = fs::read_dir(dir).map_err(|e| format!("Cannot read {dir}: {e}"))?.flatten().filter_map(|e| {
        let name = e.file_name().to_str()?.to_string(); let meta = e.metadata().ok()?;
        (valid_css_name(&name) && meta.is_file() && meta.len() <= STYLESHEET_LIMIT).then_some(StyleEntry { name, bytes: meta.len() })
    }).collect();
    out.sort_by_key(|e| e.name.to_lowercase());
    Ok(out)
}
#[tauri::command]
pub fn list_stylesheets(dir: String) -> Result<Vec<StyleEntry>, String> { list_stylesheets_inner(&dir) }
pub fn read_stylesheet_inner(dir: &str, name: &str) -> Result<String, String> {
    if !valid_css_name(name) { return Err("Invalid stylesheet name".into()); }
    let root = Path::new(dir).canonicalize().map_err(|e| format!("Cannot open {dir}: {e}"))?;
    let file = root.join(name).canonicalize().map_err(|_| format!("{name} was not found in {dir}"))?;
    if !file.starts_with(&root) || !file.is_file() { return Err(format!("{name} is not a stylesheet in {dir}")); }
    if fs::metadata(&file).map_err(|e| e.to_string())?.len() > STYLESHEET_LIMIT { return Err(format!("{name} is larger than 2 MB")); }
    fs::read_to_string(&file).map_err(|e| format!("{name} could not be read as text: {e}"))
}
#[tauri::command]
pub fn read_stylesheet(dir: String, name: String) -> Result<String, String> { read_stylesheet_inner(&dir, &name) }

/// "Draft": saves a copy of the document being edited, including unsaved text, wherever the owner chooses. Never overwrites the manuscript.
#[tauri::command]
pub async fn export_draft(name: String, content: String) -> Result<Option<String>, String> {
    let safe: String = name.chars().filter(|c| !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') && !c.is_control()).collect();
    let Some(file) = rfd::AsyncFileDialog::new().set_title("Save a draft copy").set_file_name(if safe.is_empty() { "draft.md" } else { &safe }).save_file().await else { return Ok(None) };
    fs::write(file.path(), content.as_bytes()).map_err(|e| format!("Could not write {}: {e}", file.path().display()))?;
    Ok(Some(file.path().to_string_lossy().into_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn state_round_trips_and_rejects_oversize() {
        let dir = tempfile::tempdir().unwrap();
        assert!(load_state_inner(dir.path()).is_none());
        save_state_inner(dir.path(), &serde_json::json!({"version":1,"lastBook":"/x"})).unwrap();
        assert_eq!(load_state_inner(dir.path()).unwrap()["lastBook"], "/x");
        fs::write(dir.path().join("workspace.json"), "{ broken").unwrap();
        assert!(load_state_inner(dir.path()).is_none(), "a damaged file is ignored, not fatal");
        let big = serde_json::json!({"x": "a".repeat(STATE_LIMIT + 10)});
        assert!(save_state_inner(dir.path(), &big).is_err());
    }
    #[test] fn stylesheet_library_lists_only_css_files_and_refuses_paths() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("b-rules.css"), "p{}").unwrap();
        fs::write(dir.path().join("A-core.CSS"), "h1{}").unwrap();
        fs::write(dir.path().join("notes.txt"), "x").unwrap();
        fs::write(dir.path().join(".hidden.css"), "x").unwrap();
        fs::create_dir(dir.path().join("sub.css")).unwrap();
        let names: Vec<String> = list_stylesheets_inner(dir.path().to_str().unwrap()).unwrap().into_iter().map(|e| e.name).collect();
        assert_eq!(names, ["A-core.CSS", "b-rules.css"]);
        assert_eq!(read_stylesheet_inner(dir.path().to_str().unwrap(), "b-rules.css").unwrap(), "p{}");
        for bad in ["../x.css", "sub/b.css", "notes.txt", "missing.css", "sub.css", "", ".hidden.css"] { assert!(read_stylesheet_inner(dir.path().to_str().unwrap(), bad).is_err(), "{bad}"); }
        assert!(list_stylesheets_inner("/definitely/not/here").is_err());
        fs::write(dir.path().join("bad.css"), [0xff, 0xfe, 0x00]).unwrap();
        assert!(read_stylesheet_inner(dir.path().to_str().unwrap(), "bad.css").unwrap_err().contains("could not be read"));
    }
    #[test] fn settings_keep_the_library_and_validate_the_layout() {
        let dir = tempfile::tempdir().unwrap(); let css = tempfile::tempdir().unwrap();
        let mut s = read_settings(dir.path()); s.library_root = Some("/lib".into()); write_settings(dir.path(), &s).unwrap();
        let v = save_settings_inner(dir.path(), &serde_json::json!({"stylesheetDir": css.path().to_str().unwrap(), "defaultLayout": {"columns": 2, "chapterStart": "continuous"}})).unwrap();
        assert_eq!(v["libraryRoot"], "/lib");
        assert_eq!(v["defaultLayout"]["columns"], 2);
        assert!(save_settings_inner(dir.path(), &serde_json::json!({"defaultLayout": {"columns": 9}})).is_err());
        assert!(save_settings_inner(dir.path(), &serde_json::json!({"stylesheetDir": "/no/such/folder"})).is_err());
        let cleared = save_settings_inner(dir.path(), &serde_json::json!({"stylesheetDir": null})).unwrap();
        assert!(cleared["stylesheetDir"].is_null());
    }
}
