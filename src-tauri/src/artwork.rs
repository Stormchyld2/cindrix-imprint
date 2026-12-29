//! Artwork storage: the publication's own `artwork/` folder and the optional shared Artwork Library folder.
//!
//! Identity: a file is the same asset when its bytes are identical (length first, then a byte comparison), so importing a
//! picture the publication already holds returns the existing file instead of a numbered copy. A publication only ever
//! references `artwork/<file>` relative to itself; using a shared picture COPIES it into the publication (reusing an
//! identical file if there is one), so a publication moved to another computer never depends on the shared folder.
//! Deleting moves a file to `.imprint-trash/` (never purged automatically). Organization (categories) lives in a small
//! JSON file next to the pictures. No database.
use serde::Serialize;
use std::{collections::BTreeMap, fs, io::Write, path::{Component, Path, PathBuf}};
use crate::books::{config_dir, read_settings};

const IMAGE_EXTENSIONS: [&str; 6] = ["png", "jpg", "jpeg", "gif", "webp", "svg"];
const META_FILE: &str = "library.json";
pub fn is_image(name: &str) -> bool { Path::new(name).extension().and_then(|e| e.to_str()).is_some_and(|e| IMAGE_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str())) }
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct ArtInfo { pub path: String, pub size: u64, pub modified: u64 }
#[derive(Serialize, Debug, PartialEq)]
pub struct Imported { pub path: String, pub duplicate: bool }

fn rel(path: &Path, base: &Path) -> Option<String> { path.strip_prefix(base).ok().map(|r| r.components().map(|c| c.as_os_str().to_string_lossy().to_string()).collect::<Vec<_>>().join("/")) }
fn collect(dir: &Path, base: &Path, out: &mut Vec<ArtInfo>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for e in entries.flatten() {
        let p = e.path();
        if p.is_dir() { if !p.file_name().is_some_and(|n| n.to_string_lossy().starts_with('.')) { collect(&p, base, out); } }
        else if p.file_name().and_then(|n| n.to_str()).is_some_and(is_image) {
            let Ok(md) = e.metadata() else { continue };
            let modified = md.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs());
            if let Some(r) = rel(&p, base) { out.push(ArtInfo { path: r, size: md.len(), modified }); }
        }
    }
}
/// Every picture under `dir`, as paths relative to `base`, sorted.
pub fn list_inner(base: &Path, dir: &Path) -> Vec<ArtInfo> { let mut v = vec![]; collect(dir, base, &mut v); v.sort_by(|a, b| a.path.cmp(&b.path)); v }
fn safe_rel(relative: &str) -> Result<PathBuf, String> {
    let p = Path::new(relative);
    if relative.is_empty() || p.components().any(|c| !matches!(c, Component::Normal(_))) || !is_image(relative) { return Err(format!("Invalid artwork path: {relative}")); }
    Ok(p.to_path_buf())
}
fn existing(base: &Path, relative: &str) -> Result<PathBuf, String> {
    let full = base.join(safe_rel(relative)?).canonicalize().map_err(|e| format!("{relative}: {e}"))?;
    if !full.starts_with(base) || !full.is_file() { return Err(format!("Not found: {relative}")); }
    Ok(full)
}
fn clean_name(name: &str) -> Result<String, String> {
    let clean: String = Path::new(name).file_name().and_then(|n| n.to_str()).unwrap_or("").chars().map(|c| if c.is_alphanumeric() || matches!(c, '.' | '-' | '_') { c } else { '-' }).collect();
    if clean.is_empty() || !is_image(&clean) { return Err(format!("Not a supported image file: {name}. Use PNG, JPEG, GIF, WebP or SVG.")); }
    Ok(clean)
}
/// Saves bytes into `dir` (inside `base`): an identical file already there is reused, a different file never overwrites another.
pub fn import_inner(base: &Path, dir: &Path, name: &str, bytes: &[u8]) -> Result<Imported, String> {
    let clean = clean_name(name)?;
    if bytes.is_empty() || bytes.len() > 50 * 1024 * 1024 { return Err("Image is empty or larger than 50 MB.".into()); }
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    for info in list_inner(base, dir) { if info.size == bytes.len() as u64 && fs::read(base.join(&info.path)).is_ok_and(|b| b == bytes) { return Ok(Imported { path: info.path, duplicate: true }); } }
    let stem = Path::new(&clean).file_stem().and_then(|s| s.to_str()).unwrap_or("image").to_string();
    let ext = Path::new(&clean).extension().and_then(|s| s.to_str()).unwrap_or("png").to_string();
    for n in 0..1000 {
        let candidate = if n == 0 { clean.clone() } else { format!("{stem}-{n}.{ext}") };
        match fs::OpenOptions::new().write(true).create_new(true).open(dir.join(&candidate)) {
            Ok(mut f) => { f.write_all(bytes).and_then(|_| f.sync_all()).map_err(|e| e.to_string())?; return Ok(Imported { path: rel(&dir.join(&candidate), base).unwrap_or(candidate), duplicate: false }); }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("Could not find a free file name.".into())
}
/// Moves a picture to `<base>/.imprint-trash/` (recoverable) and returns where it went.
pub fn trash_inner(base: &Path, relative: &str) -> Result<String, String> {
    let full = existing(base, relative)?;
    let name = full.file_name().unwrap().to_string_lossy().to_string();
    let dir = base.join(".imprint-trash"); fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut target = dir.join(&name); let mut n = 1;
    while target.exists() { target = dir.join(format!("{n}-{name}")); n += 1; }
    fs::rename(&full, &target).map_err(|e| format!("Could not move {relative} to the trash folder: {e}"))?;
    Ok(rel(&target, base).unwrap_or_default())
}
pub fn read_meta_inner(dir: &Path) -> BTreeMap<String, String> {
    fs::read_to_string(dir.join(META_FILE)).ok().and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .and_then(|v| v.get("categories").cloned()).and_then(|c| serde_json::from_value::<BTreeMap<String, String>>(c).ok()).unwrap_or_default()
}
pub fn write_meta_inner(dir: &Path, categories: &BTreeMap<String, String>) -> Result<(), String> {
    let clean: BTreeMap<&String, String> = categories.iter().filter(|(k, v)| is_image(k) && !k.contains("..") && !v.trim().is_empty()).map(|(k, v)| (k, v.trim().chars().take(40).collect())).collect();
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    fs::write(dir.join(META_FILE), serde_json::to_string_pretty(&serde_json::json!({"version": 1, "categories": clean})).unwrap()).map_err(|e| e.to_string())
}

fn book_base(root: &str) -> Result<PathBuf, String> { Path::new(root).canonicalize().map_err(|e| e.to_string()) }
fn shared_base(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = read_settings(&config_dir(app)?).shared_artwork_dir.ok_or("No shared Artwork Library folder is set. Choose one in Settings.")?;
    Path::new(&dir).canonicalize().map_err(|_| format!("The shared Artwork Library folder {dir} is missing or not accessible. Choose it again in Settings."))
}
#[tauri::command] pub fn artwork_list(root: String) -> Result<Vec<ArtInfo>, String> { let b = book_base(&root)?; Ok(list_inner(&b, &b.join("artwork"))) }
#[tauri::command] pub fn shared_artwork_list(app: tauri::AppHandle) -> Result<Vec<ArtInfo>, String> { let b = shared_base(&app)?; Ok(list_inner(&b, &b)) }
#[tauri::command] pub fn shared_artwork_read(app: tauri::AppHandle, path: String) -> Result<Vec<u8>, String> { let b = shared_base(&app)?; fs::read(existing(&b, &path)?).map_err(|e| e.to_string()) }
#[tauri::command] pub fn artwork_import(root: String, name: String, bytes: Vec<u8>) -> Result<Imported, String> { let b = book_base(&root)?; crate::books::check_book(&b)?; import_inner(&b, &b.join("artwork"), &name, &bytes) }
#[tauri::command] pub fn shared_artwork_import(app: tauri::AppHandle, name: String, bytes: Vec<u8>) -> Result<Imported, String> { let b = shared_base(&app)?; import_inner(&b, &b, &name, &bytes) }
/// Copies a shared picture into the publication (an identical file already there is reused) and returns its `artwork/...` path.
#[tauri::command] pub fn shared_artwork_use(app: tauri::AppHandle, root: String, path: String) -> Result<Imported, String> {
    let s = shared_base(&app)?; let bytes = fs::read(existing(&s, &path)?).map_err(|e| e.to_string())?;
    let b = book_base(&root)?; crate::books::check_book(&b)?;
    import_inner(&b, &b.join("artwork"), Path::new(&path).file_name().and_then(|n| n.to_str()).unwrap_or("image.png"), &bytes)
}
#[tauri::command] pub fn artwork_trash(root: String, path: String) -> Result<String, String> { let b = book_base(&root)?; if !path.starts_with("artwork/") { return Err("Not publication artwork".into()); } trash_inner(&b, &path) }
#[tauri::command] pub fn shared_artwork_trash(app: tauri::AppHandle, path: String) -> Result<String, String> { trash_inner(&shared_base(&app)?, &path) }
#[tauri::command] pub fn artwork_meta_read(app: tauri::AppHandle, root: Option<String>) -> Result<BTreeMap<String, String>, String> {
    Ok(match root { Some(r) => read_meta_inner(&book_base(&r)?.join("artwork")), None => read_meta_inner(&shared_base(&app)?) })
}
#[tauri::command] pub fn artwork_meta_write(app: tauri::AppHandle, root: Option<String>, categories: BTreeMap<String, String>) -> Result<(), String> {
    match root { Some(r) => write_meta_inner(&book_base(&r)?.join("artwork"), &categories), None => write_meta_inner(&shared_base(&app)?, &categories) }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn identical_files_are_reused_different_ones_are_numbered_and_nothing_is_overwritten() {
        let d = tempfile::tempdir().unwrap(); let b = d.path().canonicalize().unwrap(); let a = b.join("artwork");
        let one = import_inner(&b, &a, "My Map.png", &[1, 2, 3]).unwrap(); assert_eq!(one, Imported { path: "artwork/My-Map.png".into(), duplicate: false });
        assert_eq!(import_inner(&b, &a, "copy of map.png", &[1, 2, 3]).unwrap(), Imported { path: "artwork/My-Map.png".into(), duplicate: true });
        assert_eq!(import_inner(&b, &a, "My Map.png", &[9, 9]).unwrap().path, "artwork/My-Map-1.png");
        assert_eq!(fs::read(a.join("My-Map.png")).unwrap(), vec![1, 2, 3]);
        assert!(import_inner(&b, &a, "notes.txt", &[1]).is_err()); assert!(import_inner(&b, &a, "x.png", &[]).is_err());
        assert_eq!(list_inner(&b, &a).len(), 2);
    }
    #[test] fn shared_to_publication_copy_is_self_contained_and_deduplicated() {
        let s = tempfile::tempdir().unwrap(); let sb = s.path().canonicalize().unwrap(); let p = tempfile::tempdir().unwrap(); let pb = p.path().canonicalize().unwrap();
        let shared = import_inner(&sb, &sb, "logo.svg", b"<svg/>").unwrap(); assert_eq!(shared.path, "logo.svg");
        let bytes = fs::read(sb.join(&shared.path)).unwrap();
        let first = import_inner(&pb, &pb.join("artwork"), "logo.svg", &bytes).unwrap(); let second = import_inner(&pb, &pb.join("artwork"), "logo.svg", &bytes).unwrap();
        assert_eq!(first.path, "artwork/logo.svg"); assert!(second.duplicate && second.path == first.path);
        drop(s); assert!(pb.join("artwork/logo.svg").is_file(), "the publication keeps its own copy when the shared folder disappears");
    }
    #[test] fn trash_is_recoverable_and_refuses_bad_paths() {
        let d = tempfile::tempdir().unwrap(); let b = d.path().canonicalize().unwrap();
        import_inner(&b, &b.join("artwork"), "a.png", &[1]).unwrap();
        let t = trash_inner(&b, "artwork/a.png").unwrap(); assert_eq!(t, ".imprint-trash/a.png"); assert!(b.join(&t).is_file()); assert!(!b.join("artwork/a.png").exists());
        assert!(trash_inner(&b, "artwork/missing.png").is_err()); assert!(trash_inner(&b, "../x.png").is_err()); assert!(trash_inner(&b, "book.json").is_err());
        assert!(list_inner(&b, &b).iter().all(|i| !i.path.starts_with(".imprint-trash")), "trash is not listed");
    }
    #[test] fn categories_round_trip_and_are_cleaned() {
        let d = tempfile::tempdir().unwrap(); let b = d.path().join("artwork");
        let mut m = BTreeMap::new(); m.insert("artwork/a.png".to_string(), " Maps ".to_string()); m.insert("../evil.png".into(), "x".into()); m.insert("artwork/b.png".into(), "  ".into()); m.insert("notes.txt".into(), "y".into());
        write_meta_inner(&b, &m).unwrap(); let back = read_meta_inner(&b); assert_eq!(back.len(), 1); assert_eq!(back["artwork/a.png"], "Maps");
        assert!(read_meta_inner(&d.path().join("nowhere")).is_empty());
    }
}
