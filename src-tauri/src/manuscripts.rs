//! Discovery and import of existing Markdown manuscripts (IMP-007).
//!
//! The author's folders, file names and images stay exactly as they are. Discovery only reads. Import adds two
//! small files inside the chosen folder (`book.json` and `.imprint/book.css`) that tell Imprint which Markdown files
//! form the publication and in which order. Nothing is copied, moved, renamed or rewritten.

use serde::{Deserialize, Serialize};
use std::{fs, io::Write, path::{Path, PathBuf}};

const MAX_ENTRIES: usize = 60_000;
const MAX_DEPTH: usize = 12;
const MAX_MD_BYTES: u64 = 20 * 1024 * 1024;
const IMAGE_EXT: [&str; 6] = ["png", "jpg", "jpeg", "gif", "webp", "svg"];
const OTHER_DOC_EXT: [&str; 8] = ["docx", "doc", "odt", "rtf", "pdf", "txt", "epub", "html"];

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ImageRef { pub src: String, pub resolved: Option<String>, /** ok | missing | outside | remote */ pub status: String }

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MdFile {
    pub path: String, pub bytes: u64, pub title: String, pub words: usize,
    pub headings: Vec<String>, pub images: Vec<ImageRef>,
    /** Other Markdown files whose chapter titles appear as headings in this file: a consolidated manuscript. */
    pub overlaps: Vec<String>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ScanReport {
    pub root: String, pub native: bool, pub suggested_title: String,
    pub files: Vec<MdFile>, pub image_files: Vec<String>, pub unsupported: Vec<String>,
    pub skipped: Vec<String>, pub truncated: bool,
}

pub fn display(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    s.strip_prefix(r"\\?\").map(|x| x.to_string()).unwrap_or(s)
}

fn rel(root: &Path, p: &Path) -> Option<String> {
    p.strip_prefix(root).ok().map(|r| r.components().map(|c| c.as_os_str().to_string_lossy().to_string()).collect::<Vec<_>>().join("/"))
}

fn skip_dir(name: &str) -> bool { name.starts_with('.') || name.eq_ignore_ascii_case("node_modules") || name.eq_ignore_ascii_case("$recycle.bin") }
fn ext_of(name: &str) -> String { Path::new(name).extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase() }
pub fn is_md(name: &str) -> bool { matches!(ext_of(name).as_str(), "md" | "markdown") }
pub fn is_img(name: &str) -> bool { IMAGE_EXT.contains(&ext_of(name).as_str()) }

/// Numeric-aware comparison so "chapter 2" sorts before "chapter 10", component by component.
pub fn natural_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    fn chunks(s: &str) -> Vec<(bool, String)> {
        let mut out: Vec<(bool, String)> = vec![];
        for c in s.to_lowercase().chars() {
            let d = c.is_ascii_digit();
            match out.last_mut() { Some((k, t)) if *k == d => t.push(c), _ => out.push((d, c.to_string())) }
        }
        out
    }
    let (x, y) = (chunks(a), chunks(b));
    for (p, q) in x.iter().zip(y.iter()) {
        let o = if p.0 && q.0 {
            let (m, n) = (p.1.trim_start_matches('0'), q.1.trim_start_matches('0'));
            m.len().cmp(&n.len()).then_with(|| m.cmp(n))
        } else { p.1.cmp(&q.1) };
        if o != std::cmp::Ordering::Equal { return o; }
    }
    x.len().cmp(&y.len())
}

struct Walk { md: Vec<PathBuf>, images: Vec<PathBuf>, unsupported: Vec<String>, skipped: Vec<String>, truncated: bool, seen: usize }

fn walk(dir: &Path, root: &Path, depth: usize, w: &mut Walk) {
    let Ok(rd) = fs::read_dir(dir) else { w.skipped.push(format!("{} (cannot be read)", rel(root, dir).unwrap_or_default())); return };
    let mut entries: Vec<_> = rd.flatten().collect();
    entries.sort_by(|a, b| natural_cmp(&a.file_name().to_string_lossy(), &b.file_name().to_string_lossy()));
    for e in entries {
        w.seen += 1;
        if w.seen > MAX_ENTRIES { w.truncated = true; return; }
        let name = e.file_name().to_string_lossy().to_string();
        let Ok(ft) = e.file_type() else { continue };
        if ft.is_symlink() { if w.skipped.len() < 40 { w.skipped.push(format!("{name} (link, not followed)")); } continue; }
        let path = e.path();
        if ft.is_dir() {
            if skip_dir(&name) { continue; }
            if depth >= MAX_DEPTH { w.skipped.push(format!("{} (deeper than {MAX_DEPTH} levels)", rel(root, &path).unwrap_or(name))); continue; }
            walk(&path, root, depth + 1, w);
        } else if ft.is_file() {
            if name.starts_with('.') { continue; }
            if is_md(&name) { w.md.push(path); }
            else if is_img(&name) { w.images.push(path); }
            else if OTHER_DOC_EXT.contains(&ext_of(&name).as_str()) && name != "book.json" && w.unsupported.len() < 60 { w.unsupported.push(rel(root, &path).unwrap_or(name)); }
        }
    }
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes(); let mut out = Vec::with_capacity(b.len()); let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let (Some(h), Some(l)) = ((b[i + 1] as char).to_digit(16), (b[i + 2] as char).to_digit(16)) { out.push((h * 16 + l) as u8); i += 3; continue; }
        }
        out.push(b[i]); i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

/// Image references of a Markdown text, in order: `![alt](url "title")`, `![alt](<url with spaces>)` and `<img src="url">`.
pub fn image_sources(md: &str) -> Vec<String> {
    let mut out = vec![]; let b = md.as_bytes(); let mut i = 0;
    while i + 1 < b.len() {
        if b[i] == b'!' && b[i + 1] == b'[' {
            if let Some(close) = md[i + 2..].find("](") {
                let start = i + 2 + close + 2; let rest = &md[start..];
                let url = if let Some(r) = rest.strip_prefix('<') { r.split('>').next().unwrap_or("").to_string() }
                    else { let end = rest.find(|c: char| c == ')' || c.is_whitespace()).unwrap_or(rest.len()); rest[..end].to_string() };
                if !url.is_empty() { out.push(url); }
                i = start; continue;
            }
        }
        i += 1;
    }
    let lower = md.to_ascii_lowercase(); let mut from = 0;
    while let Some(p) = lower[from..].find("<img") {
        let tag_start = from + p; let tag_end = lower[tag_start..].find('>').map(|e| tag_start + e).unwrap_or(lower.len());
        let tag = &md[tag_start..tag_end];
        if let Some(sp) = tag.to_ascii_lowercase().find("src=") {
            let after = &tag[sp + 4..];
            if let Some(q) = after.chars().next().filter(|c| *c == '"' || *c == '\'') { if let Some(e) = after[1..].find(q) { out.push(after[1..1 + e].to_string()); } }
        }
        from = tag_end;
    }
    out
}

/// Resolves `src` relative to the Markdown file `doc_rel` (both root-relative, `/` separated). Returns the root-relative
/// path, or `None` when it climbs out of the root.
pub fn resolve_ref(doc_rel: &str, src: &str) -> Option<String> {
    let cleaned = percent_decode(src.split(['?', '#']).next().unwrap_or("")).replace('\\', "/");
    if cleaned.is_empty() { return None; }
    let mut parts: Vec<&str> = if cleaned.starts_with('/') { return None } else { doc_rel.split('/').collect() };
    parts.pop();
    for seg in cleaned.split('/') {
        match seg { "" | "." => {} ".." => { parts.pop()?; } s => parts.push(s) }
    }
    if parts.is_empty() { None } else { Some(parts.join("/")) }
}

fn is_remote(src: &str) -> bool {
    let l = src.trim().to_ascii_lowercase();
    l.starts_with("http:") || l.starts_with("https:") || l.starts_with("data:") || l.starts_with("file:") || l.starts_with("//")
}

fn classify(root: &Path, doc_rel: &str, src: &str) -> ImageRef {
    if is_remote(src) { return ImageRef { src: src.into(), resolved: None, status: "remote".into() }; }
    let drive = src.len() > 1 && src.as_bytes()[1] == b':';
    let Some(first) = (if drive { None } else { resolve_ref(doc_rel, src) }) else { return ImageRef { src: src.into(), resolved: None, status: "outside".into() } };
    let exists = |r: &str| root.join(r).is_file();
    if exists(&first) { return ImageRef { src: src.into(), resolved: Some(first), status: "ok".into() }; }
    // Packages written by Imprint refer to pictures from the publication root (artwork/x.png) whatever the chapter's folder.
    let legacy = percent_decode(src.split(['?', '#']).next().unwrap_or("")).replace('\\', "/");
    let legacy = legacy.trim_start_matches("./").trim_start_matches("../").to_string();
    if !legacy.is_empty() && !legacy.contains("../") && exists(&legacy) { return ImageRef { src: src.into(), resolved: Some(legacy), status: "ok".into() }; }
    ImageRef { src: src.into(), resolved: Some(first), status: "missing".into() }
}

fn analyse(root: &Path, path: &Path, bytes: u64) -> Option<MdFile> {
    let rel_path = rel(root, path)?;
    let text = String::from_utf8_lossy(&fs::read(path).ok()?).to_string();
    let mut in_code = false; let mut headings = vec![]; let mut h1: Option<String> = None;
    for line in text.lines() {
        let t = line.trim_start();
        if t.starts_with("```") || t.starts_with("~~~") { in_code = !in_code; continue; }
        if in_code { continue; }
        if let Some(h) = t.strip_prefix("# ").or_else(|| t.strip_prefix("## ")) {
            let h = h.trim().trim_end_matches('#').trim().to_string();
            if !h.is_empty() { if t.starts_with("# ") && h1.is_none() { h1 = Some(h.clone()); } if headings.len() < 400 { headings.push(h); } }
        }
    }
    let stem = Path::new(&rel_path).file_stem().and_then(|s| s.to_str()).unwrap_or("Untitled").replace(['_', '-'], " ");
    let title = h1.unwrap_or_else(|| stem.trim().to_string());
    let words = text.split_whitespace().count();
    let images = image_sources(&text).into_iter().map(|s| classify(root, &rel_path, &s)).collect();
    Some(MdFile { path: rel_path, bytes, title, words, headings, images, overlaps: vec![] })
}

/// Reads a folder and describes what could become a publication. Never writes.
pub fn scan_inner(dir: &Path) -> Result<ScanReport, String> {
    let root = dir.canonicalize().map_err(|e| format!("The folder {} cannot be opened: {e}", dir.display()))?;
    if !root.is_dir() { return Err(format!("{} is not a folder.", display(&root))); }
    let mut w = Walk { md: vec![], images: vec![], unsupported: vec![], skipped: vec![], truncated: false, seen: 0 };
    walk(&root, &root, 0, &mut w);
    let mut files = vec![];
    for p in &w.md {
        let bytes = fs::metadata(p).map(|m| m.len()).unwrap_or(0);
        if bytes > MAX_MD_BYTES { w.skipped.push(format!("{} (larger than 20 MB)", rel(&root, p).unwrap_or_default())); continue; }
        if let Some(f) = analyse(&root, p, bytes) { files.push(f); }
    }
    files.sort_by(|a, b| natural_cmp(&a.path, &b.path));
    // A consolidated manuscript: a file whose headings repeat the titles of other files.
    let titles: Vec<(String, String)> = files.iter().map(|f| (f.path.clone(), f.title.to_lowercase())).collect();
    for f in files.iter_mut() {
        let hs: Vec<String> = f.headings.iter().map(|h| h.to_lowercase()).collect();
        let hit: Vec<String> = titles.iter().filter(|(p, t)| *p != f.path && !t.is_empty() && hs.contains(t)).map(|(p, _)| p.clone()).collect();
        let others = titles.len() - 1;
        if hit.len() >= 2 || (hit.len() == 1 && others == 1) { f.overlaps = hit; }
    }
    let mut image_files: Vec<String> = w.images.iter().filter_map(|p| rel(&root, p)).collect();
    image_files.sort_by(|a, b| natural_cmp(a, b));
    let name = root.file_name().and_then(|n| n.to_str()).unwrap_or("Manuscript").replace(['_', '-'], " ");
    Ok(ScanReport { root: display(&root), native: root.join("book.json").is_file(), suggested_title: name, files, image_files, unsupported: w.unsupported, skipped: w.skipped, truncated: w.truncated })
}

#[derive(Deserialize, Debug)]
pub struct Pick { pub path: String, #[serde(default)] pub title: Option<String> }

/// Adds `book.json` and `.imprint/book.css` to `root`. Refuses to overwrite anything; leaves every source file untouched.
pub fn import_inner(root: &Path, picks: &[Pick], title: &str, author: &str) -> Result<crate::books::Loaded, String> {
    let root = root.canonicalize().map_err(|e| format!("The folder cannot be opened: {e}"))?;
    let title = title.trim();
    if title.is_empty() || title.len() > 160 || title.chars().any(char::is_control) || author.chars().any(char::is_control) { return Err("Give the publication a title (up to 160 characters, no control characters).".into()); }
    if picks.is_empty() { return Err("Select at least one Markdown file to import.".into()); }
    if picks.len() > 2000 { return Err("More than 2000 files selected.".into()); }
    if root.join("book.json").exists() { return Err("This folder already has a book.json. Open it as an Imprint book instead of importing; nothing was changed.".into()); }
    let mut seen = std::collections::HashSet::new(); let mut sections = vec![];
    for p in picks {
        let rel_path = p.path.replace('\\', "/");
        if rel_path.split('/').any(|s| s.is_empty() || s == "." || s == ".." || s.starts_with('.')) || !is_md(&rel_path) { return Err(format!("Not a Markdown file inside the folder: {}", p.path)); }
        let full = root.join(&rel_path).canonicalize().map_err(|_| format!("The file {} no longer exists. Scan the folder again.", p.path))?;
        if !full.starts_with(&root) || !full.is_file() { return Err(format!("Not a Markdown file inside the folder: {}", p.path)); }
        if !seen.insert(full) { return Err(format!("{} is listed twice.", p.path)); }
        let mut s = serde_json::json!({ "path": rel_path, "type": "chapter" });
        if let Some(t) = p.title.as_ref().map(|t| t.trim()).filter(|t| !t.is_empty() && t.len() <= 200 && !t.chars().any(char::is_control)) { s["title"] = serde_json::json!(t); }
        sections.push(s);
    }
    let id: String = title.chars().map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' }).collect::<String>().split('-').filter(|s| !s.is_empty()).collect::<Vec<_>>().join("-");
    let id = if id.is_empty() { "manuscript".to_string() } else { id.chars().take(100).collect() };
    let css = include_str!("../../templates/blank.css").replace("{{pageSize}}", "letter");
    let dir = root.join(".imprint");
    fs::create_dir_all(&dir).map_err(|e| format!("Imprint could not create its settings folder here: {e}. Your files were not changed."))?;
    match fs::OpenOptions::new().write(true).create_new(true).open(dir.join("book.css")) {
        Ok(mut f) => f.write_all(css.as_bytes()).map_err(|e| e.to_string())?,
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
        Err(e) => return Err(format!("Imprint could not write its stylesheet: {e}. Your files were not changed.")),
    }
    let manifest = serde_json::json!({ "schemaVersion": 1, "id": id, "title": title, "author": author, "theme": "blank", "pageSize": "letter", "css": ".imprint/book.css", "sections": sections });
    fs::OpenOptions::new().write(true).create_new(true).open(root.join("book.json"))
        .and_then(|mut f| f.write_all(serde_json::to_string_pretty(&manifest).unwrap().as_bytes()))
        .map_err(|e| format!("Imprint could not write book.json: {e}. Your files were not changed."))?;
    crate::books::load_book(&root)
}

/// Every picture under the folder (any depth), for resolving relative image paths.
pub fn list_images_inner(root: &Path) -> Result<Vec<String>, String> {
    let root = root.canonicalize().map_err(|e| e.to_string())?;
    let mut w = Walk { md: vec![], images: vec![], unsupported: vec![], skipped: vec![], truncated: false, seen: 0 };
    walk(&root, &root, 0, &mut w);
    let mut out: Vec<String> = w.images.iter().filter_map(|p| rel(&root, p)).collect();
    out.sort_by(|a, b| natural_cmp(a, b)); Ok(out)
}

pub fn read_image_inner(root: &Path, path: &str) -> Result<Vec<u8>, String> {
    let root = root.canonicalize().map_err(|e| e.to_string())?;
    let rp = path.replace('\\', "/");
    if rp.split('/').any(|s| s.is_empty() || s == "." || s == "..") || !is_img(&rp) { return Err(format!("Not a picture inside the publication: {path}")); }
    let full = root.join(&rp).canonicalize().map_err(|e| format!("Could not read {path}: {e}"))?;
    if !full.starts_with(&root) || !full.is_file() { return Err(format!("Not a picture inside the publication: {path}")); }
    if fs::metadata(&full).map(|m| m.len()).unwrap_or(0) > 100 * 1024 * 1024 { return Err(format!("{path} is larger than 100 MB.")); }
    fs::read(&full).map_err(|e| format!("Could not read {path}: {e}"))
}

#[tauri::command]
pub async fn choose_manuscript_folder(window: tauri::WebviewWindow) -> Result<Option<String>, String> {
    let r = rfd::AsyncFileDialog::new().set_title("Choose the folder that holds your manuscript").set_parent(&window).pick_folder().await;
    Ok(r.map(|f| display(f.path())))
}
#[tauri::command]
pub async fn choose_markdown_file(window: tauri::WebviewWindow) -> Result<Option<String>, String> {
    let r = rfd::AsyncFileDialog::new().set_title("Open a Markdown file").add_filter("Markdown", &["md", "markdown"]).set_parent(&window).pick_file().await;
    Ok(r.map(|f| display(f.path())))
}
#[tauri::command]
pub fn scan_manuscripts(path: String) -> Result<ScanReport, String> { scan_inner(Path::new(&path)) }
#[tauri::command]
pub fn import_manuscript(root: String, picks: Vec<Pick>, title: String, author: String) -> Result<crate::books::Loaded, String> { import_inner(Path::new(&root), &picks, &title, &author) }
#[tauri::command]
pub fn open_book_at(root: String) -> Result<crate::books::Loaded, String> { crate::books::load_book(Path::new(&root)) }
#[tauri::command]
pub fn list_images(root: String) -> Result<Vec<String>, String> { list_images_inner(Path::new(&root)) }
#[tauri::command]
pub fn read_image(root: String, path: String) -> Result<Vec<u8>, String> { read_image_inner(Path::new(&root), &path) }

#[cfg(test)]
mod tests {
    use super::*;

    fn put(root: &Path, rel_path: &str, text: &str) { let p = root.join(rel_path); fs::create_dir_all(p.parent().unwrap()).unwrap(); fs::write(p, text).unwrap(); }
    fn png(root: &Path, rel_path: &str) { put(root, rel_path, "\u{89}PNG fake"); }
    /// Every file under `root` with its bytes, for proving that discovery and import change no source file.
    fn snapshot(root: &Path) -> Vec<(String, Vec<u8>)> {
        fn go(d: &Path, root: &Path, out: &mut Vec<(String, Vec<u8>)>) {
            for e in fs::read_dir(d).unwrap().flatten() {
                let p = e.path();
                if p.is_dir() { go(&p, root, out) } else { out.push((p.strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/"), fs::read(&p).unwrap())); }
            }
        }
        let mut v = vec![]; go(root, root, &mut v); v.sort(); v
    }

    #[test]
    fn standalone_markdown_file_is_one_candidate_and_stays_unchanged() {
        let d = tempfile::tempdir().unwrap();
        put(d.path(), "story.md", "# The Story\n\nSome words here.\n");
        let before = snapshot(d.path());
        let r = scan_inner(d.path()).unwrap();
        assert!(!r.native); assert_eq!(r.files.len(), 1); assert_eq!(r.files[0].title, "The Story"); assert_eq!(r.files[0].words, 6);
        assert_eq!(snapshot(d.path()), before, "scanning must not change anything");
        let l = import_inner(d.path(), &[Pick { path: "story.md".into(), title: None }], "The Story", "A").unwrap();
        assert_eq!(l.book.sections.len(), 1);
        let after = snapshot(d.path());
        for (p, bytes) in &before { assert_eq!(after.iter().find(|(q, _)| q == p).map(|x| &x.1), Some(bytes), "{p} changed"); }
        let added: Vec<_> = after.iter().map(|x| x.0.clone()).filter(|p| !before.iter().any(|b| &b.0 == p)).collect();
        assert_eq!(added, vec![".imprint/book.css".to_string(), "book.json".to_string()]);
    }

    #[test]
    fn nested_chapters_with_arbitrary_names_sort_naturally_and_relative_artwork_resolves_from_each_level() {
        let d = tempfile::tempdir().unwrap();
        put(d.path(), "My Novel/Part 1/chapter 2.md", "# Two\n\n![a](../../art/pic.png)\n");
        put(d.path(), "My Novel/Part 1/chapter 10.md", "# Ten\n\n![b](pics/local.png) ![c](<pics/with space.png>)\n");
        put(d.path(), "My Novel/Part 1/chapter 1.md", "# One\n\n![d](%C3%A9t%C3%A9.png)\n");
        put(d.path(), "My Novel/Part 2/intro.md", "# Intro\n\n<img src=\"../Part 1/pics/local.png\">\n");
        png(d.path(), "art/pic.png"); png(d.path(), "My Novel/Part 1/pics/local.png"); png(d.path(), "My Novel/Part 1/pics/with space.png"); png(d.path(), "My Novel/Part 1/été.png");
        let r = scan_inner(d.path()).unwrap();
        let order: Vec<_> = r.files.iter().map(|f| f.path.as_str()).collect();
        assert_eq!(order, vec!["My Novel/Part 1/chapter 1.md", "My Novel/Part 1/chapter 2.md", "My Novel/Part 1/chapter 10.md", "My Novel/Part 2/intro.md"]);
        let all: Vec<_> = r.files.iter().flat_map(|f| f.images.iter()).collect();
        assert_eq!(all.len(), 5);
        assert!(all.iter().all(|i| i.status == "ok"), "{all:?}");
        assert_eq!(r.files[1].images[0].resolved.as_deref(), Some("art/pic.png"));
        assert_eq!(r.files[3].images[0].resolved.as_deref(), Some("My Novel/Part 1/pics/local.png"));
        assert_eq!(r.image_files.len(), 4);
    }

    #[test]
    fn missing_outside_and_remote_images_are_reported_without_rejecting_the_publication() {
        let d = tempfile::tempdir().unwrap();
        put(d.path(), "ch.md", "# C\n\n![x](gone.png)\n![y](../../outside.png)\n![z](https://example.com/a.png)\n![w](C:\\pics\\a.png)\n");
        let r = scan_inner(d.path()).unwrap();
        let st: Vec<_> = r.files[0].images.iter().map(|i| i.status.as_str()).collect();
        assert_eq!(st, vec!["missing", "outside", "remote", "outside"]);
        assert!(import_inner(d.path(), &[Pick { path: "ch.md".into(), title: None }], "C", "").is_ok());
    }

    #[test]
    fn a_consolidated_manuscript_is_flagged_next_to_its_chapters_and_nothing_is_duplicated_by_import() {
        let d = tempfile::tempdir().unwrap();
        put(d.path(), "chapters/01-start.md", "# Start\n\nalpha\n"); put(d.path(), "chapters/02-middle.md", "# Middle\n\nbeta\n"); put(d.path(), "chapters/03-end.md", "# End\n\ngamma\n");
        put(d.path(), "whole-book.md", "# Start\n\nalpha\n\n# Middle\n\nbeta\n\n# End\n\ngamma\n");
        let r = scan_inner(d.path()).unwrap();
        let whole = r.files.iter().find(|f| f.path == "whole-book.md").unwrap();
        assert_eq!(whole.overlaps.len(), 3);
        assert!(r.files.iter().filter(|f| f.path != "whole-book.md").all(|f| f.overlaps.is_empty()));
        let picks: Vec<Pick> = r.files.iter().filter(|f| f.overlaps.is_empty()).map(|f| Pick { path: f.path.clone(), title: None }).collect();
        let l = import_inner(d.path(), &picks, "Book", "").unwrap();
        assert_eq!(l.book.sections.len(), 3);
        assert_eq!(l.drafts.iter().filter(|t| t.contains("alpha")).count(), 1, "content must appear once");
    }

    #[test]
    fn windows_style_names_with_spaces_and_unicode_are_handled() {
        let d = tempfile::tempdir().unwrap();
        put(d.path(), "Écrits & Notes/Chapitre Ünï 1.md", "# Chapitre\n\n![](<images/Ünï cover.png>)\n"); png(d.path(), "Écrits & Notes/images/Ünï cover.png");
        let r = scan_inner(d.path()).unwrap();
        assert_eq!(r.files[0].images[0].status, "ok");
        let l = import_inner(d.path(), &[Pick { path: r.files[0].path.clone(), title: Some("Chapitre Ünï".into()) }], "Écrits", "").unwrap();
        assert_eq!(l.drafts.len(), 1); assert_eq!(l.book.sections[0].title.as_deref(), Some("Chapitre Ünï"));
    }

    #[test]
    fn existing_native_packages_are_recognised_and_never_overwritten() {
        let d = tempfile::tempdir().unwrap();
        let l = crate::books::create_package(d.path(), "Native", "A", "blank", "letter").unwrap();
        let r = scan_inner(Path::new(&l.root)).unwrap();
        assert!(r.native);
        let before = snapshot(Path::new(&l.root));
        let e = import_inner(Path::new(&l.root), &[Pick { path: "manuscript/01-title.md".into(), title: None }], "x", "").unwrap_err();
        assert!(e.contains("already has a book.json"), "{e}");
        assert_eq!(snapshot(Path::new(&l.root)), before);
    }

    #[test]
    fn unrelated_files_hidden_folders_and_links_are_not_imported_and_bad_picks_are_refused() {
        let d = tempfile::tempdir().unwrap();
        put(d.path(), "a.md", "# A\n"); put(d.path(), ".git/notes.md", "# hidden\n"); put(d.path(), "node_modules/x/readme.md", "# dep\n"); put(d.path(), "old.docx", "x");
        let r = scan_inner(d.path()).unwrap();
        assert_eq!(r.files.len(), 1); assert_eq!(r.unsupported, vec!["old.docx".to_string()]);
        for bad in ["../x.md", ".git/notes.md", "a.txt", "missing.md", "/abs.md"] { assert!(import_inner(d.path(), &[Pick { path: bad.into(), title: None }], "T", "").is_err(), "{bad}"); }
        assert!(!d.path().join("book.json").exists(), "a refused import writes nothing");
        assert!(import_inner(d.path(), &[Pick { path: "a.md".into(), title: None }, Pick { path: "a.md".into(), title: None }], "T", "").is_err());
    }

    #[test]
    fn images_are_listed_and_read_only_inside_the_folder() {
        let d = tempfile::tempdir().unwrap();
        png(d.path(), "x/y/a.png"); png(d.path(), ".imprint/hidden.png"); put(d.path(), "x/notes.txt", "n");
        assert_eq!(list_images_inner(d.path()).unwrap(), vec!["x/y/a.png".to_string()]);
        assert!(read_image_inner(d.path(), "x/y/a.png").is_ok());
        for bad in ["../a.png", "x/notes.txt", "nope.png", "/etc/a.png"] { assert!(read_image_inner(d.path(), bad).is_err(), "{bad}"); }
    }

    #[test]
    fn natural_order_and_reference_resolution_helpers() {
        assert_eq!(natural_cmp("ch2.md", "ch10.md"), std::cmp::Ordering::Less);
        assert_eq!(natural_cmp("a/ch1.md", "a/Ch1.md"), std::cmp::Ordering::Equal);
        assert_eq!(resolve_ref("a/b/c.md", "../x/y.png").as_deref(), Some("a/x/y.png"));
        assert_eq!(resolve_ref("c.md", "../x.png"), None);
        assert_eq!(resolve_ref("a/c.md", "p%20q.png?v=1#f").as_deref(), Some("a/p q.png"));
        assert_eq!(image_sources("![a](x.png \"t\") text ![b](<y z.png>) <img class='k' src='w.png'>"), vec!["x.png", "y z.png", "w.png"]);
    }
}
