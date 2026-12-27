use serde::{Deserialize, Serialize};
use std::{fs, io::Write, path::{Path, PathBuf, Component}, collections::HashSet};

#[derive(Deserialize, Serialize, Debug)]
#[serde(rename_all="camelCase")]
pub struct Book { schema_version: u32, id: String, title: String, css: String, pub sections: Vec<Section>, #[serde(default)] layout: Option<serde_json::Value>, #[serde(default)] stylesheet: Option<serde_json::Value>, #[serde(default)] print: Option<serde_json::Value> }
#[derive(Deserialize, Serialize, Debug)]
pub struct Section { pub path: String, r#type: String, #[serde(default)] pub title: Option<String>, #[serde(default, skip_serializing_if = "Option::is_none")] columns: Option<u8>, #[serde(default, skip_serializing_if = "Option::is_none")] start: Option<String> }
#[derive(Serialize, Debug)]
pub struct Loaded { pub book: Book, pub drafts: Vec<String>, pub stylesheet: String, pub root: String, pub manifest: String }

fn resolve(root: &Path, relative: &str) -> Result<PathBuf, String> {
    let path = Path::new(relative);
    if relative.is_empty() || path.components().any(|c| !matches!(c, Component::Normal(_))) {
        return Err(format!("Invalid relative path: {relative}"));
    }
    let full = root.join(path).canonicalize().map_err(|e| e.to_string())?;
    if !full.starts_with(root) || !full.is_file() { return Err(format!("Invalid source: {relative}")); }
    Ok(full)
}
fn read_book(root: &Path) -> Result<Book, String> {
    let manifest = resolve(root, "book.json")?;
    let book: Book = serde_json::from_str(&fs::read_to_string(manifest).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    if book.schema_version != 1 || book.id.trim().is_empty() || book.title.trim().is_empty() || book.sections.is_empty() {
        return Err("Invalid book manifest".into());
    }
    let mut seen = HashSet::new();
    for section in &book.sections {
        let path = resolve(root, &section.path)?;
        if path.extension().and_then(|s| s.to_str()) != Some("md") || !seen.insert(path) {
            return Err(format!("Duplicate or non-Markdown section: {}", section.path));
        }
    }
    if resolve(root, &book.css)?.extension().and_then(|s| s.to_str()) != Some("css") {
        return Err("Expected a CSS stylesheet".into());
    }
    Ok(book)
}
pub fn load_book(root: &Path) -> Result<Loaded, String> { load(root) }
fn load(root: &Path) -> Result<Loaded, String> {
    let root = root.canonicalize().map_err(|e| e.to_string())?;
    let book = read_book(&root)?;
    let drafts = book.sections.iter().map(|s| fs::read_to_string(resolve(&root, &s.path)?).map_err(|e| e.to_string())).collect::<Result<Vec<_>,_>>()?;
    let stylesheet = fs::read_to_string(resolve(&root, &book.css)?).map_err(|e| e.to_string())?;
    let manifest = fs::read_to_string(resolve(&root, "book.json")?).map_err(|e| e.to_string())?;
    Ok(Loaded { book, drafts, stylesheet, manifest, root: root.to_str().ok_or("Non-UTF8 root")?.into() })
}
/// Re-reads a whole book from disk (after an outside change to book.json).
#[tauri::command]
pub fn reload_book(root: String) -> Result<Loaded, String> { load(Path::new(&root)) }
#[tauri::command]
pub async fn open_book(window: tauri::WebviewWindow) -> Result<Option<Loaded>, String> {
    let selected = rfd::AsyncFileDialog::new().set_title("Open book folder containing book.json").set_parent(&window).pick_folder().await;
    selected.map(|folder| load(folder.path())).transpose()
}
#[derive(Serialize, Debug)]
pub struct SaveResult { path: String, bytes: usize }
fn manifest_path_ok(book: &Book, path: &str) -> bool { path == book.css || book.sections.iter().any(|s| s.path == path) }
/// Writes `content` to a manifest file through a temporary file in the same folder, refusing to overwrite a file
/// that no longer matches `expected`, then re-reads the file and fails unless it equals `content` exactly.
pub fn save_source_inner(root: &str, path: &str, expected: &str, content: &str) -> Result<SaveResult, String> {
    let root = Path::new(root).canonicalize().map_err(|e| e.to_string())?;
    let book = read_book(&root)?;
    if !manifest_path_ok(&book, path) { return Err("File is not in the manifest".into()); }
    let file = resolve(&root, path)?;
    if fs::read_to_string(&file).map_err(|e| e.to_string())? != expected { return Err("File changed on disk; reload it before saving.".into()); }
    let mut temp = tempfile::NamedTempFile::new_in(file.parent().ok_or("Missing parent")?).map_err(|e| e.to_string())?;
    temp.write_all(content.as_bytes()).map_err(|e| e.to_string())?;
    temp.as_file().sync_all().map_err(|e| e.to_string())?;
    if fs::read_to_string(&file).map_err(|e| e.to_string())? != expected { return Err("File changed during save.".into()); }
    if let Err(replace_error) = temp.persist(&file) {
        // Windows refuses to replace a file another program holds open (editors, indexers, antivirus). Fall back to
        // writing the existing file in place; the read-back below still proves the content.
        let mut target = fs::OpenOptions::new().write(true).truncate(true).open(&file)
            .map_err(|e| format!("Could not replace {}: {} (and could not write it in place: {e})", file.display(), replace_error.error))?;
        target.write_all(content.as_bytes()).and_then(|_| target.sync_all())
            .map_err(|e| format!("Could not write {}: {e}", file.display()))?;
    }
    let written = fs::read(&file).map_err(|e| format!("Saved, but could not verify {}: {e}", file.display()))?;
    if written != content.as_bytes() { return Err(format!("Verification failed: {} does not contain the saved text.", file.display())); }
    Ok(SaveResult { path: display_path(&file), bytes: written.len() })
}
/// Windows canonical paths carry a \\?\ prefix that users should not see.
fn display_path(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    if let Some(rest) = s.strip_prefix("\\\\?\\UNC\\") { format!("\\\\{rest}") } else if let Some(rest) = s.strip_prefix("\\\\?\\") { rest.to_string() } else { s }
}
#[tauri::command]
pub fn save_source(root: String, path: String, expected: String, content: String) -> Result<SaveResult, String> {
    save_source_inner(&root, &path, &expected, &content)
}
/// Returns the current on-disk text of a manifest file (for a safe reload after an external change).
#[tauri::command]
pub fn reload_source(root: String, path: String) -> Result<String, String> {
    let root = Path::new(&root).canonicalize().map_err(|e| e.to_string())?;
    let book = read_book(&root)?;
    if !manifest_path_ok(&book, &path) { return Err("File is not in the manifest".into()); }
    fs::read_to_string(resolve(&root, &path)?).map_err(|e| e.to_string())
}
#[derive(Deserialize)]
pub struct Known { path: String, expected: String }
/// Lists the paths (including "book.json") whose on-disk text no longer equals what the app last read or wrote.
#[tauri::command]
pub fn external_changes(root: String, known: Vec<Known>) -> Result<Vec<String>, String> {
    let root = Path::new(&root).canonicalize().map_err(|e| e.to_string())?;
    let mut changed = Vec::new();
    for k in known {
        let differs = match resolve(&root, &k.path).and_then(|f| fs::read_to_string(f).map_err(|e| e.to_string())) {
            Ok(text) => text != k.expected,
            Err(_) => true,
        };
        if differs { changed.push(k.path); }
    }
    Ok(changed)
}

#[derive(Deserialize)]
struct Template { directories: Vec<String>, sections: Vec<Starter> }
#[derive(Deserialize)]
struct Starter { path: String, r#type: String, content: String }

pub(crate) fn create_package(parent: &Path, title: &str, author: &str, template: &str, page_size: &str) -> Result<Loaded, String> {
    let title = title.trim();
    if title.is_empty() || title.len() > 160 || title.chars().any(char::is_control) || author.chars().any(char::is_control) { return Err("Invalid title or author".into()); }
    let id = title.chars().map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' }).collect::<String>();
    let id = id.split('-').filter(|s| !s.is_empty()).collect::<Vec<_>>().join("-");
    if id.is_empty() || id.len() > 100 { return Err("Title must produce a folder name of 1–100 ASCII characters".into()); }
    let stylesheet = match template {
        "blank" => include_str!("../../templates/blank.css"),
        "starter" => include_str!("../../templates/starter.css"),
        _ => return Err("Unknown template".into()),
    };
    let size = match page_size { "letter" => "letter", "a4" => "A4", _ => return Err("Unknown page size".into()) };
    let spec: Template = serde_json::from_str(include_str!("../../templates/structure.json")).map_err(|e| e.to_string())?;
    let parent = parent.canonicalize().map_err(|e| e.to_string())?;
    let root = parent.join(&id);
    fs::create_dir(&root).map_err(|e| format!("Cannot create new book folder (existing folders are never overwritten): {e}"))?;
    let result = (|| -> Result<Loaded, String> {
        for dir in &spec.directories { fs::create_dir_all(root.join(dir)).map_err(|e| e.to_string())?; }
        for section in &spec.sections {
            let content = section.content.replace("{{title}}", title).replace("{{author}}", author);
            fs::OpenOptions::new().write(true).create_new(true).open(root.join(&section.path)).and_then(|mut f| f.write_all(content.as_bytes())).map_err(|e| e.to_string())?;
        }
        let manifest = serde_json::json!({"schemaVersion":1,"id":id,"title":title,"author":author,"theme":template,"pageSize":page_size,"css":"book.css","sections":spec.sections.iter().map(|s| serde_json::json!({"path":s.path,"type":s.r#type})).collect::<Vec<_>>()});
        fs::OpenOptions::new().write(true).create_new(true).open(root.join("book.json")).and_then(|mut f| f.write_all(serde_json::to_string_pretty(&manifest).unwrap().as_bytes())).map_err(|e| e.to_string())?;
        fs::OpenOptions::new().write(true).create_new(true).open(root.join("book.css")).and_then(|mut f| f.write_all(stylesheet.replace("{{pageSize}}",size).as_bytes())).map_err(|e| e.to_string())?;
        load(&root)
    })();
    result.map_err(|e| format!("Creation incomplete at {}: {e}. Existing files were not overwritten; inspect the new folder before retrying.",root.display()))
}
#[tauri::command]
pub async fn create_book(window: tauri::WebviewWindow, title: String, author: String, template: String, page_size: String) -> Result<Option<Loaded>, String> {
    let selected = rfd::AsyncFileDialog::new().set_title("Choose parent folder for new book").set_parent(&window).pick_folder().await;
    selected.map(|folder| create_package(folder.path(), &title, &author, &template, &page_size)).transpose()
}


#[tauri::command]
pub fn manage_section(root: String, expected: String, action: String, index: usize, title: String, kind: String, to: Option<usize>) -> Result<Loaded, String> {
    let root = Path::new(&root).canonicalize().map_err(|e| e.to_string())?;
    let book = read_book(&root)?;
    let file = resolve(&root, "book.json")?;
    let original = fs::read_to_string(&file).map_err(|e| e.to_string())?;
    if original != expected { return Err("Manifest changed externally; reopen book.".into()); }
    let mut manifest: serde_json::Value = serde_json::from_str(&original).map_err(|e| e.to_string())?;
    let sections = manifest["sections"].as_array_mut().ok_or("Invalid sections")?;
    let mut created = None;
    if action == "add" {
        let folder = match kind.as_str() { "chapter"=>"chapters", "front-matter"=>"front-matter", "appendix"=>"appendices", "back-matter"=>"back-matter", _=>return Err("Invalid section type".into()) };
        let title = title.trim();
        if title.is_empty() || title.len()>160 || title.chars().any(char::is_control) { return Err("Invalid title".into()); }
        let slug = title.chars().map(|c| if c.is_ascii_alphanumeric() {c.to_ascii_lowercase()} else {'-'}).collect::<String>();
        let slug = slug.split('-').filter(|s| !s.is_empty()).collect::<Vec<_>>().join("-");
        if slug.is_empty() || slug.len()>100 { return Err("Invalid filename".into()); }
        let dir = root.join("manuscript").join(folder).canonicalize().map_err(|e| e.to_string())?;
        if !dir.starts_with(&root) || !dir.is_dir() { return Err("Invalid manuscript directory".into()); }
        let relative = format!("manuscript/{folder}/{slug}.md");
        let path = dir.join(format!("{slug}.md"));
        if sections.iter().any(|s| s["path"].as_str()==Some(&relative)) { return Err("Section already exists".into()); }
        let mut output = fs::OpenOptions::new().write(true).create_new(true).open(&path).map_err(|e| e.to_string())?;
        output.write_all(format!("# {title}\n\n").as_bytes()).map_err(|e| e.to_string())?;
        created = Some(path);
        sections.push(serde_json::json!({"path":relative,"type":kind,"title":title}));
    } else {
        if index >= book.sections.len() { return Err("Invalid section index".into()); }
        match action.as_str() {
            "move" if to.is_some_and(|t| t < sections.len()) => { let item = sections.remove(index); sections.insert(to.unwrap_or(index), item); },
            "up" if index>0 => sections.swap(index,index-1),
            "down" if index+1<sections.len() => sections.swap(index,index+1),
            "remove" if sections.len()>1 => { sections.remove(index); },
            "rename" if !title.trim().is_empty() && title.len()<=160 && !title.chars().any(char::is_control) => { sections[index]["title"]=serde_json::Value::String(title.trim().into()); },
            _ => return Err("Invalid section operation".into()),
        }
    }
    let result = (|| -> Result<(),String> {
        let mut temp = tempfile::NamedTempFile::new_in(file.parent().ok_or("Missing parent")?).map_err(|e| e.to_string())?;
        serde_json::to_writer_pretty(&mut temp,&manifest).map_err(|e| e.to_string())?;
        temp.write_all(b"\n").map_err(|e| e.to_string())?;
        temp.as_file().sync_all().map_err(|e| e.to_string())?;
        if fs::read_to_string(&file).map_err(|e| e.to_string())? != original { return Err("Manifest changed during edit".into()); }
        temp.persist(&file).map_err(|e| e.to_string())?;
        Ok(())
    })();
    if let Err(e)=result { return Err(if let Some(path)=created {format!("{e}; new source retained at {}",path.display())} else {e}); }
    load(&root)
}

// ---- layout and stylesheet choice in book.json; everything else in the manifest is kept as it is -----------------------
fn valid_gap(g: &str) -> bool { let t = g.trim_end_matches(|c: char| c.is_ascii_alphabetic()); let u = &g[t.len()..]; !t.is_empty() && t.parse::<f64>().is_ok_and(|n| (0.0..=5.0).contains(&n) || u == "px") && ["in","pt","mm","cm","px","em"].contains(&u) }
/// Validates and applies a patch with `layout`, `stylesheet` and `sections` ([{index, columns, start}]) to the manifest.
pub fn update_manifest_inner(root: &str, expected: &str, patch: &serde_json::Value) -> Result<Loaded, String> {
    let root = Path::new(root).canonicalize().map_err(|e| e.to_string())?;
    let book = read_book(&root)?;
    let file = resolve(&root, "book.json")?;
    let original = fs::read_to_string(&file).map_err(|e| e.to_string())?;
    if original != expected { return Err("Manifest changed externally; reopen book.".into()); }
    let mut manifest: serde_json::Value = serde_json::from_str(&original).map_err(|e| e.to_string())?;
    if let Some(l) = patch.get("layout") {
        let columns = l["columns"].as_u64().unwrap_or(1);
        let gap = l["columnGap"].as_str().unwrap_or("0.3in");
        let start = l["chapterStart"].as_str().unwrap_or("page");
        if !(columns == 1 || columns == 2) || !valid_gap(gap) || !(start == "page" || start == "continuous") { return Err("Invalid layout".into()); }
        let size = l["pageSize"].as_str().unwrap_or("");
        if !["", "letter", "a4", "a5", "legal", "6x9"].contains(&size) { return Err("Invalid layout".into()); }
        let margin = l["margin"].as_f64();
        if margin.is_some_and(|m| !(0.25..=2.0).contains(&m)) { return Err("Invalid layout".into()); }
        manifest["layout"] = serde_json::json!({"columns":columns,"columnGap":gap,"columnRule":l["columnRule"].as_bool().unwrap_or(false),"chapterStart":start,"pageSize":size,"margin":margin});
    }
    if let Some(pr) = patch.get("print") {
        // Printer profile choice and the publication's own overrides. The preset profiles live in the app; only the id and the overrides are stored here.
        let id = pr["profileId"].as_str().unwrap_or("digital");
        if id.is_empty() || id.len() > 80 || !id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-') { return Err("Invalid printer profile".into()); }
        let num = |k: &str, lo: f64, hi: f64| -> Result<Option<f64>, String> { match pr.get(k) { None => Ok(None), Some(v) if v.is_null() => Ok(None), Some(v) => match v.as_f64() { Some(n) if (lo..=hi).contains(&n) => Ok(Some(n)), _ => Err(format!("Invalid print setting: {k}")) } } };
        manifest["print"] = serde_json::json!({"profileId":id,"trimW":num("trimW",2.0,20.0)?,"trimH":num("trimH",2.0,30.0)?,"bleed":num("bleed",0.0,1.0)?,"inside":num("inside",0.0,3.0)?,"outside":num("outside",0.0,3.0)?,"minPpi":num("minPpi",36.0,1200.0)?,"maxInk":num("maxInk",100.0,400.0)?});
    }
    if let Some(c) = patch.get("stylesheet") {
        if c.is_null() || c.as_str() == Some("default") { manifest["stylesheet"] = serde_json::json!("default"); }
        else if let Some(name) = c["library"].as_str() {
            if name.is_empty() || name.len() > 120 || name.contains(['/', '\\']) || !name.to_ascii_lowercase().ends_with(".css") { return Err("Invalid stylesheet name".into()); }
            manifest["stylesheet"] = serde_json::json!({"library": name});
        } else { return Err("Invalid stylesheet choice".into()); }
    }
    if let Some(list) = patch.get("sections").and_then(|v| v.as_array()) {
        for item in list {
            let i = item["index"].as_u64().ok_or("Invalid section index")? as usize;
            if i >= book.sections.len() { return Err("Invalid section index".into()); }
            let section = manifest["sections"][i].as_object_mut().ok_or("Invalid sections")?;
            match item["columns"].as_u64() { Some(1) | Some(2) => { section.insert("columns".into(), item["columns"].clone()); }, None => { section.remove("columns"); }, _ => return Err("Invalid columns".into()) }
            match item["start"].as_str() { Some(s @ ("page" | "continuous")) => { section.insert("start".into(), serde_json::json!(s)); }, None | Some("default") => { section.remove("start"); }, _ => return Err("Invalid chapter start".into()) }
        }
    }
    let mut temp = tempfile::NamedTempFile::new_in(file.parent().ok_or("Missing parent")?).map_err(|e| e.to_string())?;
    serde_json::to_writer_pretty(&mut temp, &manifest).map_err(|e| e.to_string())?;
    temp.write_all(b"\n").map_err(|e| e.to_string())?;
    temp.as_file().sync_all().map_err(|e| e.to_string())?;
    if fs::read_to_string(&file).map_err(|e| e.to_string())? != original { return Err("Manifest changed during edit".into()); }
    if let Err(first) = temp.persist(&file) {
        let mut target = fs::OpenOptions::new().write(true).truncate(true).open(&file).map_err(|e| format!("{} (and in place: {e})", first.error))?;
        target.write_all(&serde_json::to_vec_pretty(&manifest).map_err(|e| e.to_string())?).and_then(|_| target.write_all(b"\n")).map_err(|e| e.to_string())?;
    }
    load(&root)
}
#[tauri::command]
pub fn update_manifest(root: String, expected: String, patch: serde_json::Value) -> Result<Loaded, String> { update_manifest_inner(&root, &expected, &patch) }

// ---- renaming a chapter's display title together with its Markdown file ---------------------------------------------
const RESERVED: [&str; 22] = ["con","prn","aux","nul","com1","com2","com3","com4","com5","com6","com7","com8","com9","lpt1","lpt2","lpt3","lpt4","lpt5","lpt6","lpt7","lpt8","lpt9"];
/// A safe file stem from a title: ASCII letters and digits, lower case, words joined by '-'. Windows device names get a leading '_'.
pub fn sanitize_stem(title: &str) -> String {
    let slug: String = title.chars().map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' }).collect();
    let slug = slug.split('-').filter(|s| !s.is_empty()).collect::<Vec<_>>().join("-");
    let slug: String = slug.chars().take(80).collect();
    let slug = if slug.is_empty() { "section".to_string() } else { slug };
    if RESERVED.contains(&slug.as_str()) { format!("_{slug}") } else { slug }
}
/// Chooses the new file name for `title`: keeps a numeric prefix ("01-"), never collides (case-insensitively) with another file or manifest entry.
pub fn plan_file_name(title: &str, current: &str, taken: &[String]) -> String {
    let stem = Path::new(current).file_stem().and_then(|s| s.to_str()).unwrap_or("");
    let prefix: String = { let digits: String = stem.chars().take_while(|c| c.is_ascii_digit()).collect(); if !digits.is_empty() && stem[digits.len()..].starts_with(['-', '_']) { format!("{digits}{}", &stem[digits.len()..digits.len() + 1]) } else { String::new() } };
    let base = format!("{prefix}{}", sanitize_stem(title));
    let is_taken = |name: &str| taken.iter().any(|t| t.eq_ignore_ascii_case(name) && !t.eq_ignore_ascii_case(current));
    let mut candidate = format!("{base}.md");
    let mut n = 2;
    while is_taken(&candidate) { candidate = format!("{base}-{n}.md"); n += 1; }
    candidate
}
/// Rewrites Markdown link targets `](old)` that point at `old_path` (book-relative) in `text`, which lives at `doc_path`.
pub fn rewrite_links(text: &str, doc_path: &str, old_path: &str, new_path: &str) -> (String, usize) {
    let dir: Vec<&str> = doc_path.split('/').collect::<Vec<_>>()[..doc_path.split('/').count() - 1].to_vec();
    let rel = |target: &str| -> String {
        let t: Vec<&str> = target.split('/').collect();
        let mut common = 0; while common < dir.len() && common < t.len() - 1 && dir[common] == t[common] { common += 1; }
        let mut parts: Vec<String> = vec!["..".into(); dir.len() - common];
        parts.extend(t[common..].iter().map(|s| s.to_string()));
        parts.join("/")
    };
    let forms = [(rel(old_path), rel(new_path)), (old_path.to_string(), new_path.to_string())];
    let mut out = text.to_string(); let mut count = 0;
    for (from, to) in forms {
        for tail in [")", "#"] {
            for lead in ["](", "](./"] {
                let needle = format!("{lead}{from}{tail}");
                let hits = out.matches(&needle).count();
                if hits > 0 { out = out.replace(&needle, &format!("{lead}{to}{tail}")); count += hits; }
            }
        }
    }
    (out, count)
}
#[derive(Serialize)]
pub struct RenameResult { loaded: Loaded, new_path: String, warnings: Vec<String> }
/// Renames a section's display title and its Markdown file together. Stops with an error before anything is changed when
/// the plan is unsafe; if the manifest cannot be written the file is renamed back.
pub fn rename_section_inner(root: &str, expected: &str, index: usize, title: &str) -> Result<RenameResult, String> {
    let root = Path::new(root).canonicalize().map_err(|e| e.to_string())?;
    let book = read_book(&root)?;
    let manifest_file = resolve(&root, "book.json")?;
    let original = fs::read_to_string(&manifest_file).map_err(|e| e.to_string())?;
    if original != expected { return Err("Manifest changed externally; reopen book.".into()); }
    let title = title.trim();
    if title.is_empty() || title.len() > 160 || title.chars().any(char::is_control) { return Err("Invalid title".into()); }
    let section = book.sections.get(index).ok_or("Invalid section index")?;
    let old_rel = section.path.clone();
    let old_file = resolve(&root, &old_rel)?;
    let dir_rel = old_rel.rsplit_once('/').map(|(d, _)| d.to_string()).unwrap_or_default();
    let current_name = old_rel.rsplit('/').next().unwrap_or("").to_string();
    let mut taken: Vec<String> = book.sections.iter().filter_map(|s| s.path.strip_prefix(&format!("{dir_rel}/")).map(str::to_string)).collect();
    if let Ok(entries) = fs::read_dir(old_file.parent().ok_or("Missing parent")?) { taken.extend(entries.flatten().filter_map(|e| e.file_name().to_str().map(str::to_string))); }
    let new_name = plan_file_name(title, &current_name, &taken);
    let new_rel = format!("{dir_rel}/{new_name}");
    let mut manifest: serde_json::Value = serde_json::from_str(&original).map_err(|e| e.to_string())?;
    manifest["sections"][index]["title"] = serde_json::Value::String(title.into());
    let mut warnings = vec![];
    let renamed = new_name != current_name;
    let new_file = old_file.with_file_name(&new_name);
    if renamed {
        if new_name.eq_ignore_ascii_case(&current_name) { // case-only change: go through a temporary name so case-insensitive file systems accept it
            let temp = old_file.with_file_name(format!(".{current_name}.renaming"));
            if temp.exists() { return Err(format!("Leftover file {} is in the way; remove it and try again.", temp.display())); }
            fs::rename(&old_file, &temp).map_err(|e| format!("Could not rename {}: {e}", old_file.display()))?;
            if let Err(e) = fs::rename(&temp, &new_file) { let _ = fs::rename(&temp, &old_file); return Err(format!("Could not rename to {}: {e}", new_file.display())); }
        } else {
            if new_file.exists() { return Err(format!("{} already exists; nothing was changed.", new_file.display())); }
            fs::rename(&old_file, &new_file).map_err(|e| format!("Could not rename {}: {e}", old_file.display()))?;
        }
        manifest["sections"][index]["path"] = serde_json::Value::String(new_rel.clone());
    }
    let write = (|| -> Result<(), String> {
        let mut temp = tempfile::NamedTempFile::new_in(manifest_file.parent().ok_or("Missing parent")?).map_err(|e| e.to_string())?;
        serde_json::to_writer_pretty(&mut temp, &manifest).map_err(|e| e.to_string())?;
        temp.write_all(b"\n").map_err(|e| e.to_string())?;
        temp.as_file().sync_all().map_err(|e| e.to_string())?;
        if fs::read_to_string(&manifest_file).map_err(|e| e.to_string())? != original { return Err("Manifest changed during edit".into()); }
        if let Err(first) = temp.persist(&manifest_file) {
            let mut target = fs::OpenOptions::new().write(true).truncate(true).open(&manifest_file).map_err(|e| format!("{} (and in place: {e})", first.error))?;
            target.write_all(&serde_json::to_vec_pretty(&manifest).map_err(|e| e.to_string())?).and_then(|_| target.write_all(b"\n")).map_err(|e| e.to_string())?;
        }
        Ok(())
    })();
    if let Err(e) = write {
        if renamed { let _ = fs::rename(&new_file, &old_file); }
        return Err(format!("{e}; the file name was restored."));
    }
    if renamed {
        // Update Markdown links to the old name in the other documents (through the same safe save as the editor).
        let mut updated = 0;
        for (i, other) in book.sections.iter().enumerate() {
            if i == index { continue; }
            let Ok(path) = resolve(&root, &other.path) else { continue };
            let Ok(text) = fs::read_to_string(&path) else { continue };
            let (next, n) = rewrite_links(&text, &other.path, &old_rel, &new_rel);
            if n > 0 { match save_source_inner(&root.to_string_lossy(), &other.path, &text, &next) { Ok(_) => updated += n, Err(e) => warnings.push(format!("Could not update links in {}: {e}", other.path)) } }
            else if text.contains(&current_name) { warnings.push(format!("{} mentions {current_name} in a form that was not changed (only Markdown links are updated).", other.path)); }
        }
        if updated > 0 { warnings.push(format!("Updated {updated} Markdown link{} to the renamed file.", if updated == 1 { "" } else { "s" })); }
    }
    Ok(RenameResult { loaded: load(&root)?, new_path: new_rel, warnings })
}
#[tauri::command]
pub fn rename_section(root: String, expected: String, index: usize, title: String) -> Result<RenameResult, String> { rename_section_inner(&root, &expected, index, &title) }
#[tauri::command]
pub fn validate_book(root: String) -> Result<String,String> {
    let root = Path::new(&root).canonicalize().map_err(|e| e.to_string())?;
    let loaded = load(&root)?;
    let spec: Template = serde_json::from_str(include_str!("../../templates/structure.json")).map_err(|e| e.to_string())?;
    let missing: Vec<_> = spec.directories.iter().filter(|d| !root.join(d).canonicalize().map(|p| p.starts_with(&root) && p.is_dir()).unwrap_or(false)).collect();
    Ok(format!("{} sections and stylesheet valid. {}",loaded.book.sections.len(),if missing.is_empty() {"Standard folders present.".into()} else {format!("Missing or invalid folders: {:?}",missing)}))
}

#[derive(Serialize)]
struct LibraryEntry { id: String, title: String, root: String, /** Folder relative to the library, `/` separated ("" when the library folder itself is the book). */ rel: String }
#[derive(Serialize)]
struct Candidate { root: String, rel: String, md_files: usize }
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Library { root: String, books: Vec<LibraryEntry>, warnings: Vec<String>, /** Folders with Markdown files that are not Imprint books yet; never imported automatically. */ candidates: Vec<Candidate>, folders_scanned: usize }
const LIBRARY_DEPTH: usize = 4;
fn scan_library(parent: &Path) -> Result<Library,String> {
    let parent = parent.canonicalize().map_err(|e| format!("The library folder cannot be opened: {e}"))?;
    let mut books = Vec::new();
    let mut warnings = Vec::new();
    let mut candidates = Vec::new();
    let mut ids = HashSet::new();
    let mut scanned = 0usize;
    // Depth-first over folders, at most LIBRARY_DEPTH levels; a folder with a book.json is a book and is not searched inside.
    fn visit(dir: &Path, parent: &Path, depth: usize, books: &mut Vec<LibraryEntry>, warnings: &mut Vec<String>, candidates: &mut Vec<Candidate>, ids: &mut HashSet<String>, scanned: &mut usize) {
        *scanned += 1;
        let rel = dir.strip_prefix(parent).ok().map(|r| r.components().map(|c| c.as_os_str().to_string_lossy().to_string()).collect::<Vec<_>>().join("/")).unwrap_or_default();
        if dir.join("book.json").is_file() {
            match read_book(dir) {
                Ok(book) => {
                    if !ids.insert(book.id.clone()) { warnings.push(format!("Duplicate book ID {} at {}", book.id, crate::manuscripts::display(dir))); return; }
                    match dir.to_str() { Some(root) => books.push(LibraryEntry { id: book.id, title: book.title, root: root.into(), rel }), None => warnings.push(format!("Unsupported folder name: {}", dir.display())) }
                }
                Err(e) => warnings.push(format!("{}: {e}", crate::manuscripts::display(dir))),
            }
            return;
        }
        // A folder whose whole subtree holds no book is one candidate publication (however deeply its chapters are nested).
        let (md, has_book) = subtree(dir, 0);
        if !has_book {
            if md > 0 && candidates.len() < 60 { candidates.push(Candidate { root: crate::manuscripts::display(dir), rel, md_files: md }); }
            return;
        }
        let Ok(rd) = fs::read_dir(dir) else { warnings.push(format!("{} cannot be read", crate::manuscripts::display(dir))); return };
        let mut subdirs = vec![];
        for e in rd.flatten() {
            let Ok(ft) = e.file_type() else { continue };
            let name = e.file_name().to_string_lossy().to_string();
            if ft.is_symlink() || name.starts_with('.') || name.eq_ignore_ascii_case("node_modules") { continue; }
            if ft.is_dir() { subdirs.push(e.path()); }
        }
        if depth >= LIBRARY_DEPTH { return; }
        subdirs.sort_by(|a, b| crate::manuscripts::natural_cmp(&a.to_string_lossy(), &b.to_string_lossy()));
        for d in subdirs { if let Ok(c) = d.canonicalize() { if c.starts_with(parent) { visit(&c, parent, depth + 1, books, warnings, candidates, ids, scanned); } } }
    }
    /// (Markdown files, contains a book.json) anywhere below `dir`, skipping hidden folders, node_modules and links.
    fn subtree(dir: &Path, depth: usize) -> (usize, bool) {
        let (mut md, mut book) = (0usize, false);
        let Ok(rd) = fs::read_dir(dir) else { return (0, false) };
        for e in rd.flatten() {
            let Ok(ft) = e.file_type() else { continue };
            let name = e.file_name().to_string_lossy().to_string();
            if ft.is_symlink() || name.starts_with('.') || name.eq_ignore_ascii_case("node_modules") { continue; }
            if ft.is_dir() { if depth < 12 { let (m, b) = subtree(&e.path(), depth + 1); md += m; book |= b; } }
            else if ft.is_file() { if name == "book.json" { book = true; } else if crate::manuscripts::is_md(&name) { md += 1; } }
        }
        (md, book)
    }
    visit(&parent, &parent, 0, &mut books, &mut warnings, &mut candidates, &mut ids, &mut scanned);
    books.sort_by(|a,b| a.title.to_lowercase().cmp(&b.title.to_lowercase()));
    Ok(Library { root: parent.to_str().ok_or("Non-UTF8 library root")?.into(), books, warnings, candidates, folders_scanned: scanned })
}
#[tauri::command]
pub async fn open_library(window: tauri::WebviewWindow) -> Result<Option<Library>,String> {
    let selected = rfd::AsyncFileDialog::new().set_title("Choose book library folder").set_parent(&window).pick_folder().await;
    selected.map(|folder| scan_library(folder.path())).transpose()
}
#[tauri::command]
pub fn refresh_library(root:String) -> Result<Library,String> { scan_library(Path::new(&root)) }
#[tauri::command]
pub fn open_library_book(root:String, book_root:String) -> Result<Loaded,String> {
    let library=scan_library(Path::new(&root))?;
    if !library.books.iter().any(|b| b.root==book_root) { return Err("Book is not in this library".into()); }
    load(Path::new(&book_root))
}


// ---- Remembered library location: an ordinary settings.json file in the app's config folder. ----
#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Settings { #[serde(default)] pub shared_artwork_dir: Option<String>, #[serde(default)] pub library_root: Option<String>, #[serde(default)] pub stylesheet_dir: Option<String>, #[serde(default)] pub default_layout: Option<serde_json::Value> }
fn settings_file(dir: &Path) -> PathBuf { dir.join("settings.json") }
pub fn read_settings(dir: &Path) -> Settings {
    fs::read_to_string(settings_file(dir)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}
pub fn write_settings(dir: &Path, settings: &Settings) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let mut temp = tempfile::NamedTempFile::new_in(dir).map_err(|e| e.to_string())?;
    serde_json::to_writer_pretty(&mut temp, settings).map_err(|e| e.to_string())?;
    temp.write_all(b"\n").map_err(|e| e.to_string())?;
    temp.persist(settings_file(dir)).map_err(|e| e.error.to_string())?;
    Ok(())
}
/// The remembered library, rescanned. `None` when no location is remembered or it no longer exists.
pub fn load_remembered_library(dir: &Path) -> Result<Option<Library>, String> {
    let Some(root) = read_settings(dir).library_root else { return Ok(None) };
    if !Path::new(&root).is_dir() { return Err(format!("The remembered library folder is no longer available: {root}")); }
    scan_library(Path::new(&root)).map(Some)
}
pub fn remember_library(dir: &Path, root: &Path) -> Result<Library, String> {
    let library = scan_library(root)?;
    let mut settings = read_settings(dir); settings.library_root = Some(library.root.clone()); write_settings(dir, &settings)?;
    Ok(library)
}
pub fn config_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    use tauri::Manager;
    app.path().app_config_dir().map_err(|e| e.to_string())
}
/// Shows the remembered library without any dialog.
#[tauri::command]
pub fn load_library(app: tauri::AppHandle) -> Result<Option<Library>, String> { load_remembered_library(&config_dir(&app)?) }
/// Native folder picker; remembers the chosen folder.
#[tauri::command]
pub async fn choose_library_location(app: tauri::AppHandle, window: tauri::WebviewWindow) -> Result<Option<Library>, String> {
    let selected = rfd::AsyncFileDialog::new().set_title("Choose the folder that contains your book folders").set_parent(&window).pick_folder().await;
    let dir = config_dir(&app)?;
    selected.map(|folder| remember_library(&dir, folder.path())).transpose()
}

#[derive(Serialize)]
pub struct CollectionResult { library: Library, created: Vec<String>, errors: Vec<String> }
#[tauri::command]
pub async fn create_collection(window: tauri::WebviewWindow, author:String,page_size:String) -> Result<Option<CollectionResult>,String> {
    let titles:Vec<String>=serde_json::from_str(include_str!("../../templates/sample-series.json")).map_err(|e| e.to_string())?;
    let selected=rfd::AsyncFileDialog::new().set_title("Choose parent folder for the sample series").set_parent(&window).pick_folder().await;
    let Some(folder)=selected else {return Ok(None)};
    let parent=folder.path().canonicalize().map_err(|e| e.to_string())?;
    let root=parent.join("sample-series");
    fs::create_dir(&root).map_err(|e| format!("Collection folder must not already exist: {e}"))?;
    let mut created=Vec::new();
    let mut errors=Vec::new();
    for title in titles {
        match create_package(&root,&title,&author,"starter",&page_size) {
            Ok(_) => created.push(title),
            Err(e) => errors.push(format!("{title}: {e}")),
        }
    }
    Ok(Some(CollectionResult {library:scan_library(&root)?,created,errors}))
}

/// Fails unless `root` is a publication folder (has a readable book.json).
pub fn check_book(root: &Path) -> Result<(), String> { read_book(root).map(|_| ()) }
const IMAGE_EXTENSIONS: [&str; 6] = ["png", "jpg", "jpeg", "gif", "webp", "svg"];
fn is_image(name: &str) -> bool { Path::new(name).extension().and_then(|e| e.to_str()).is_some_and(|e| IMAGE_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str())) }
/// Copies dropped image bytes into the book's `artwork/` folder and returns the book-relative path. Never overwrites an existing file.
pub fn import_image_inner(root: &str, name: &str, bytes: &[u8]) -> Result<String, String> {
    let root = Path::new(root).canonicalize().map_err(|e| e.to_string())?;
    read_book(&root)?;
    let clean: String = Path::new(name).file_name().and_then(|n| n.to_str()).unwrap_or("").chars().map(|c| if c.is_alphanumeric() || matches!(c, '.' | '-' | '_') { c } else { '-' }).collect();
    if clean.is_empty() || !is_image(&clean) { return Err(format!("Not a supported image file: {name}. Use PNG, JPEG, GIF, WebP or SVG.")); }
    if bytes.is_empty() || bytes.len() > 50 * 1024 * 1024 { return Err("Image is empty or larger than 50 MB.".into()); }
    let dir = root.join("artwork");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let stem = Path::new(&clean).file_stem().and_then(|s| s.to_str()).unwrap_or("image").to_string();
    let ext = Path::new(&clean).extension().and_then(|s| s.to_str()).unwrap_or("png").to_string();
    for n in 0..1000 {
        let candidate = if n == 0 { clean.clone() } else { format!("{stem}-{n}.{ext}") };
        let target = dir.join(&candidate);
        match fs::OpenOptions::new().write(true).create_new(true).open(&target) {
            Ok(mut f) => { f.write_all(bytes).and_then(|_| f.sync_all()).map_err(|e| e.to_string())?; return Ok(format!("artwork/{candidate}")); }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("Could not find a free file name in artwork/.".into())
}
#[tauri::command]
pub fn import_image(root: String, name: String, bytes: Vec<u8>) -> Result<String, String> { import_image_inner(&root, &name, &bytes) }
fn collect_images(dir: &Path, root: &Path, out: &mut Vec<String>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() { collect_images(&path, root, out); }
        else if path.file_name().and_then(|n| n.to_str()).is_some_and(is_image) {
            if let Ok(rel) = path.strip_prefix(root) { out.push(rel.components().map(|c| c.as_os_str().to_string_lossy().to_string()).collect::<Vec<_>>().join("/")); }
        }
    }
}
#[tauri::command]
pub fn list_artwork(root: String) -> Result<Vec<String>, String> {
    let root = Path::new(&root).canonicalize().map_err(|e| e.to_string())?;
    let mut out = vec![]; collect_images(&root.join("artwork"), &root, &mut out); out.sort(); Ok(out)
}
/// Reads an image under `artwork/` so the page preview can show it. Read only.
#[tauri::command]
pub fn read_artwork(root: String, path: String) -> Result<Vec<u8>, String> {
    let root = Path::new(&root).canonicalize().map_err(|e| e.to_string())?;
    if !path.starts_with("artwork/") || !is_image(&path) { return Err(format!("Not an artwork image: {path}")); }
    fs::read(resolve(&root, &path)?).map_err(|e| format!("Could not read {path}: {e}"))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn creates_package_without_overwriting() {
        let dir = tempfile::tempdir().unwrap();
        let loaded = create_package(dir.path(), "Player Handbook", "Author", "blank", "a4").unwrap();
        assert_eq!(loaded.book.id, "player-handbook");
        assert!(dir.path().join("player-handbook/artwork/frames").is_dir());
        assert!(loaded.stylesheet.contains("A4"));
        assert!(create_package(dir.path(), "Player Handbook", "Other", "blank", "letter").is_err());
        assert!(fs::read_to_string(dir.path().join("player-handbook/book.json")).unwrap().contains("Author"));
    }
    #[test] fn section_edits_preserve_sources_and_metadata() {
        let dir=tempfile::tempdir().unwrap();
        let initial=create_package(dir.path(),"Test Book","Author","blank","letter").unwrap();
        let added=manage_section(initial.root.clone(),initial.manifest,"add".into(),0,"New Chapter".into(),"chapter".into(),None).unwrap();
        assert_eq!(added.book.sections.len(),3);
        assert!(added.manifest.contains("Author"));
        let moved=manage_section(added.root.clone(),added.manifest,"up".into(),2,String::new(),String::new(),None).unwrap();
        assert!(moved.book.sections[1].path.ends_with("new-chapter.md"));
        let removed=manage_section(moved.root.clone(),moved.manifest,"remove".into(),1,String::new(),String::new(),None).unwrap();
        assert_eq!(removed.book.sections.len(),2);
        assert!(dir.path().join("test-book/manuscript/chapters/new-chapter.md").exists());
    }
    #[test] fn discovers_books_and_reports_duplicate_ids() {
        let dir=tempfile::tempdir().unwrap();
        create_package(dir.path(),"Alpha","Author","blank","letter").unwrap();
        create_package(dir.path(),"Beta","Author","blank","letter").unwrap();
        fs::create_dir(dir.path().join("unrelated")).unwrap();
        let first=scan_library(dir.path()).unwrap();
        assert_eq!(first.books.len(),2);
        let manifest=dir.path().join("beta/book.json");
        let mut value:serde_json::Value=serde_json::from_str(&fs::read_to_string(&manifest).unwrap()).unwrap();
        value["id"]=serde_json::json!("alpha");
        fs::write(manifest,serde_json::to_string(&value).unwrap()).unwrap();
        let second=scan_library(dir.path()).unwrap();
        assert_eq!(second.books.len(),1);
        assert_eq!(second.warnings.len(),1);
    }
    #[test] fn library_finds_nested_books_and_lists_unimported_markdown_folders_without_importing_them() {
        let dir=tempfile::tempdir().unwrap();
        let inner=dir.path().join("Projects/Fantasy"); fs::create_dir_all(&inner).unwrap();
        create_package(&inner,"Deep Book","A","blank","letter").unwrap();
        fs::create_dir_all(dir.path().join("Drafts/Part 1")).unwrap();
        fs::write(dir.path().join("Drafts/Part 1/one.md"),"# One\n").unwrap(); fs::write(dir.path().join("Drafts/Part 1/two.md"),"# Two\n").unwrap();
        fs::write(dir.path().join("loose.md"),"# Loose\n").unwrap();
        let lib=scan_library(dir.path()).unwrap();
        assert_eq!(lib.books.len(),1); assert_eq!(lib.books[0].rel,"Projects/Fantasy/deep-book");
        let c:Vec<(String,usize)>=lib.candidates.iter().map(|c|(c.rel.clone(),c.md_files)).collect();
        assert_eq!(c,vec![("Drafts".to_string(),2)],"{c:?}");
        assert!(!dir.path().join("loose.md").with_extension("x").exists());
        assert!(!dir.path().join("Drafts/book.json").exists()&&!dir.path().join("loose.md").with_extension("json").exists(),"scanning writes nothing");
    }
    #[test] fn publication_preset_has_twelve_unique_packages() {
        let titles:Vec<String>=serde_json::from_str(include_str!("../../templates/sample-series.json")).unwrap();
        assert_eq!(titles.len(),12);
        assert!(titles.contains(&"Player Handbook".to_string()));
        let dir=tempfile::tempdir().unwrap();
        for title in titles {create_package(dir.path(),&title,"Author","starter","letter").unwrap();}
        assert_eq!(scan_library(dir.path()).unwrap().books.len(),12);
    }
    #[test] fn rejects_traversal() {
        let dir = tempfile::tempdir().unwrap();
        assert!(resolve(dir.path(), "../outside.md").is_err());
    }
    #[test] fn rejects_external_change() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("book.json"), r#"{"schemaVersion":1,"id":"test","title":"Test","css":"book.css","sections":[{"path":"a.md","type":"chapter"}]}"#).unwrap();
        fs::write(dir.path().join("book.css"), "").unwrap();
        fs::write(dir.path().join("a.md"), "external").unwrap();
        assert!(save_source(dir.path().to_string_lossy().into(), "a.md".into(), "old".into(), "new".into()).is_err());
        assert_eq!(fs::read_to_string(dir.path().join("a.md")).unwrap(), "external");
    }

    fn sample(dir: &Path) -> Loaded { create_package(dir, "Persist", "Author", "blank", "letter").unwrap() }
    #[test] fn save_round_trip_is_exact_and_reports_the_real_path() {
        let dir = tempfile::tempdir().unwrap();
        let book = sample(dir.path());
        let section = book.book.sections[1].path.clone();
        let file = dir.path().join("persist").join(&section);
        let text = "# Introduction\n\nNew text \u{e9} \u{2014} with unicode\n\n  indented line  \n";
        let result = save_source_inner(&book.root, &section, &book.drafts[1], text).unwrap();
        assert_eq!(fs::read(&file).unwrap(), text.as_bytes());
        assert_eq!(result.bytes, text.len());
        assert!(result.path.ends_with("01-introduction.md"), "{}", result.path);
        assert!(!result.path.starts_with("\\\\?\\"));
    }
    #[test] fn save_preserves_crlf_text_exactly() {
        let dir = tempfile::tempdir().unwrap();
        let book = sample(dir.path());
        let section = book.book.sections[1].path.clone();
        let crlf = "# Introduction\r\n\r\nWritten in an editor that uses CRLF.\r\n";
        let first = save_source_inner(&book.root, &section, &book.drafts[1], crlf).unwrap();
        assert_eq!(fs::read(&first.path).unwrap(), crlf.as_bytes());
        let edited = "# Introduction\r\n\r\nEdited.\r\n";
        save_source_inner(&book.root, &section, crlf, edited).unwrap();
        assert_eq!(fs::read(&first.path).unwrap(), edited.as_bytes());
    }
    #[test] fn several_modified_documents_each_reach_their_own_file() {
        let dir = tempfile::tempdir().unwrap();
        let book = sample(dir.path());
        let a = (&book.book.sections[0].path, &book.drafts[0]);
        let b = (&book.book.sections[1].path, &book.drafts[1]);
        save_source_inner(&book.root, a.0, a.1, "# Title changed\n").unwrap();
        save_source_inner(&book.root, b.0, b.1, "# Intro changed\n").unwrap();
        save_source_inner(&book.root, &book.book.css, &book.stylesheet, "body{color:red}\n").unwrap();
        let root = dir.path().join("persist");
        assert_eq!(fs::read_to_string(root.join(a.0)).unwrap(), "# Title changed\n");
        assert_eq!(fs::read_to_string(root.join(b.0)).unwrap(), "# Intro changed\n");
        assert_eq!(fs::read_to_string(root.join(&book.book.css)).unwrap(), "body{color:red}\n");
        // reopening shows what was saved
        let reopened = load(&root).unwrap();
        assert_eq!(reopened.drafts[1], "# Intro changed\n");
    }
    #[test] fn external_modification_blocks_the_save_and_can_be_reloaded() {
        let dir = tempfile::tempdir().unwrap();
        let book = sample(dir.path());
        let section = book.book.sections[1].path.clone();
        let file = dir.path().join("persist").join(&section);
        fs::write(&file, "# Edited in VS Code\n").unwrap();
        let changed = external_changes(book.root.clone(), vec![Known { path: section.clone(), expected: book.drafts[1].clone() }, Known { path: book.book.css.clone(), expected: book.stylesheet.clone() }]).unwrap();
        assert_eq!(changed, vec![section.clone()]);
        let err = save_source_inner(&book.root, &section, &book.drafts[1], "# Mine\n").unwrap_err();
        assert!(err.contains("changed on disk"), "{err}");
        assert_eq!(fs::read_to_string(&file).unwrap(), "# Edited in VS Code\n", "the external edit must survive");
        let disk = reload_source(book.root.clone(), section.clone()).unwrap();
        assert_eq!(disk, "# Edited in VS Code\n");
        save_source_inner(&book.root, &section, &disk, "# Mine, after reload\n").unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "# Mine, after reload\n");
    }
    #[test] fn saving_succeeds_while_another_program_has_the_file_open_for_reading() {
        let dir = tempfile::tempdir().unwrap();
        let book = sample(dir.path());
        let section = book.book.sections[1].path.clone();
        let file = dir.path().join("persist").join(&section);
        let _held = fs::File::open(&file).unwrap(); // like an editor that has the file open
        let result = save_source_inner(&book.root, &section, &book.drafts[1], "# While open\n");
        assert!(result.is_ok(), "{result:?}");
        assert_eq!(fs::read_to_string(&file).unwrap(), "# While open\n");
    }
    #[test] fn images_are_copied_into_artwork_never_overwritten_and_read_back() {
        let dir = tempfile::tempdir().unwrap();
        let book = sample(dir.path());
        let a = import_image_inner(&book.root, "My Map.png", &[1, 2, 3]).unwrap();
        let b = import_image_inner(&book.root, "My Map.png", &[9, 9]).unwrap();
        assert_eq!(a, "artwork/My-Map.png"); assert_eq!(b, "artwork/My-Map-1.png");
        assert_eq!(read_artwork(book.root.clone(), a.clone()).unwrap(), vec![1, 2, 3]);
        let mut both = vec![a, b]; both.sort(); assert_eq!(list_artwork(book.root.clone()).unwrap(), both);
        assert!(import_image_inner(&book.root, "notes.txt", &[1]).is_err());
        assert!(import_image_inner(&book.root, "../evil.png", &[1]).unwrap().starts_with("artwork/evil"));
        assert!(read_artwork(book.root.clone(), "book.json".into()).is_err());
        assert!(read_artwork(book.root.clone(), "artwork/../book.json".into()).is_err());
    }
    #[test] fn file_names_are_sanitized_unique_and_never_reserved() {
        assert_eq!(sanitize_stem("The Map: Part 1?"), "the-map-part-1");
        assert_eq!(sanitize_stem("CON"), "_con"); assert_eq!(sanitize_stem("???"), "section");
        let taken = vec!["01-intro.md".to_string(), "01-the-map.md".to_string(), "01-The-Map-2.md".to_string()];
        assert_eq!(plan_file_name("The Map", "01-intro.md", &taken), "01-the-map-3.md");
        assert_eq!(plan_file_name("Intro", "01-intro.md", &taken), "01-intro.md");
        assert_eq!(plan_file_name("INTRO", "01-Intro.md", &taken), "01-intro.md"); // case-only
        assert_eq!(plan_file_name("Aux", "chapter-1.md", &[]), "_aux.md");
    }
    #[test] fn links_to_a_renamed_chapter_are_rewritten_in_relative_and_book_relative_form() {
        let (t, n) = rewrite_links("See [a](old.md) and [b](./old.md#x) and [c](../front-matter/old.md) and [d](manuscript/chapters/old.md).", "manuscript/chapters/other.md", "manuscript/chapters/old.md", "manuscript/chapters/new.md");
        assert_eq!(n, 3); assert!(t.contains("](new.md)") && t.contains("](./new.md#x)") && t.contains("](manuscript/chapters/new.md)") && t.contains("../front-matter/old.md"));
        let (t2, n2) = rewrite_links("[x](../chapters/old.md)", "manuscript/front-matter/t.md", "manuscript/chapters/old.md", "manuscript/chapters/new.md");
        assert_eq!((t2.as_str(), n2), ("[x](../chapters/new.md)", 1));
    }
    #[test] fn renaming_a_chapter_renames_its_file_keeps_content_and_updates_manifest_and_links() {
        let dir = tempfile::tempdir().unwrap();
        let book = sample(dir.path());
        let root = book.root.clone();
        let old = book.book.sections[1].path.clone();
        let before = fs::read_to_string(dir.path().join("persist").join(&old)).unwrap();
        let manifest = fs::read_to_string(dir.path().join("persist/book.json")).unwrap();
        let other = book.book.sections[0].path.clone();
        let other_file = dir.path().join("persist").join(&other);
        let old_name = old.rsplit('/').next().unwrap();
        fs::write(&other_file, format!("{}\nSee [it](../chapters/{old_name}).\n", fs::read_to_string(&other_file).unwrap())).unwrap();
        let result = rename_section_inner(&root, &manifest, 1, "A Brand New Name").unwrap();
        assert!(result.new_path.ends_with("01-a-brand-new-name.md"), "{}", result.new_path);
        assert!(!dir.path().join("persist").join(&old).exists());
        assert_eq!(fs::read_to_string(dir.path().join("persist").join(&result.new_path)).unwrap(), before);
        assert_eq!(result.loaded.book.sections[1].title.as_deref(), Some("A Brand New Name"));
        assert_eq!(result.loaded.book.sections[1].path, result.new_path);
        assert!(fs::read_to_string(&other_file).unwrap().contains("(../chapters/01-a-brand-new-name.md)"));
        // a stale manifest is refused and nothing changes
        assert!(rename_section_inner(&root, &manifest, 1, "Other").is_err());
        assert!(dir.path().join("persist").join(&result.new_path).exists());
    }
    #[test] fn renaming_to_an_existing_name_picks_a_new_one_and_never_overwrites() {
        let dir = tempfile::tempdir().unwrap();
        let book = sample(dir.path());
        let manifest = fs::read_to_string(dir.path().join("persist/book.json")).unwrap();
        let existing = dir.path().join("persist").join(&book.book.sections[0].path);
        let before = fs::read_to_string(&existing).unwrap();
        let title = existing.file_stem().unwrap().to_string_lossy().to_string();
        let result = rename_section_inner(&book.root, &manifest, 1, &title).unwrap();
        assert_ne!(result.new_path, book.book.sections[0].path);
        assert_eq!(fs::read_to_string(&existing).unwrap(), before);
    }
    #[test] fn save_rejects_paths_outside_the_manifest() {
        let dir = tempfile::tempdir().unwrap();
        let book = sample(dir.path());
        fs::write(dir.path().join("persist/notes.md"), "x").unwrap();
        assert!(save_source_inner(&book.root, "notes.md", "x", "y").is_err());
        assert!(save_source_inner(&book.root, "../persist/book.json", "x", "y").is_err());
    }
    #[test] fn chapter_order_is_saved_in_the_manifest_and_unknown_metadata_survives() {
        let dir = tempfile::tempdir().unwrap();
        let book = sample(dir.path());
        let manifest_path = dir.path().join("persist/book.json");
        let mut value: serde_json::Value = serde_json::from_str(&book.manifest).unwrap();
        value["customField"] = serde_json::json!({"keep": [1, 2, 3]});
        fs::write(&manifest_path, serde_json::to_string_pretty(&value).unwrap()).unwrap();
        let manifest = fs::read_to_string(&manifest_path).unwrap();
        let added = manage_section(book.root.clone(), manifest, "add".into(), 0, "Second".into(), "chapter".into(), None).unwrap();
        let added = manage_section(added.root.clone(), added.manifest, "add".into(), 0, "Third".into(), "chapter".into(), None).unwrap();
        let order = |l: &Loaded| l.book.sections.iter().map(|s| s.path.rsplit('/').next().unwrap().to_string()).collect::<Vec<_>>();
        assert_eq!(order(&added), ["01-title.md", "01-introduction.md", "second.md", "third.md"]);
        // drag the last chapter to the top
        let moved = manage_section(added.root.clone(), added.manifest, "move".into(), 3, String::new(), String::new(), Some(0)).unwrap();
        assert_eq!(order(&moved), ["third.md", "01-title.md", "01-introduction.md", "second.md"]);
        let on_disk: serde_json::Value = serde_json::from_str(&fs::read_to_string(&manifest_path).unwrap()).unwrap();
        let saved: Vec<&str> = on_disk["sections"].as_array().unwrap().iter().map(|s| s["path"].as_str().unwrap().rsplit('/').next().unwrap()).collect();
        assert_eq!(saved, ["third.md", "01-title.md", "01-introduction.md", "second.md"]);
        assert_eq!(on_disk["customField"]["keep"], serde_json::json!([1, 2, 3]));
        assert_eq!(on_disk["author"], "Author");
        // out-of-range targets are rejected and change nothing
        assert!(manage_section(moved.root.clone(), moved.manifest.clone(), "move".into(), 0, String::new(), String::new(), Some(9)).is_err());
        // moving down a position, then removing keeps every source file
        let removed = manage_section(moved.root.clone(), moved.manifest, "remove".into(), 0, String::new(), String::new(), None).unwrap();
        assert_eq!(order(&removed), ["01-title.md", "01-introduction.md", "second.md"]);
        assert!(dir.path().join("persist/manuscript/chapters/third.md").is_file(), "removal must keep the source file");
    }
    #[test] fn library_location_is_remembered_in_a_plain_settings_file() {
        let books = tempfile::tempdir().unwrap();
        let config = tempfile::tempdir().unwrap();
        create_package(books.path(), "Alpha", "A", "blank", "letter").unwrap();
        fs::create_dir(books.path().join("broken")).unwrap();
        fs::write(books.path().join("broken/book.json"), "{ not json").unwrap();
        assert!(load_remembered_library(config.path()).unwrap().is_none());
        let library = remember_library(config.path(), books.path()).unwrap();
        assert_eq!(library.books.len(), 1);
        assert_eq!(library.warnings.len(), 1, "the invalid package is reported");
        let text = fs::read_to_string(config.path().join("settings.json")).unwrap();
        assert!(text.contains("libraryRoot"), "{text}");
        let again = load_remembered_library(config.path()).unwrap().unwrap();
        assert_eq!(again.books[0].title, "Alpha");
        drop(books);
        assert!(load_remembered_library(config.path()).is_err(), "a vanished folder is reported, not ignored");
    }
    #[test] fn layout_and_stylesheet_choice_are_validated_and_keep_other_manifest_fields() {
        let dir = tempfile::tempdir().unwrap();
        let book = create_package(dir.path(), "Layout", "Author", "starter", "letter").unwrap();
        let loaded = update_manifest_inner(&book.root, &book.manifest, &serde_json::json!({"layout":{"columns":2,"columnGap":"0.25in","columnRule":true,"chapterStart":"continuous"},"stylesheet":{"library":"rules.css"},"sections":[{"index":1,"columns":1,"start":"page"}]})).unwrap();
        let on_disk: serde_json::Value = serde_json::from_str(&loaded.manifest).unwrap();
        assert_eq!(on_disk["layout"]["columns"], 2);
        assert_eq!(on_disk["layout"]["chapterStart"], "continuous");
        assert_eq!(on_disk["stylesheet"]["library"], "rules.css");
        assert_eq!(on_disk["sections"][1]["columns"], 1);
        assert_eq!(on_disk["author"], "Author", "unrelated manifest fields are kept");
        // invalid values are rejected and change nothing
        for bad in [serde_json::json!({"layout":{"columns":3}}), serde_json::json!({"layout":{"columns":1,"pageSize":"huge"}}), serde_json::json!({"layout":{"columns":1,"margin":9}}), serde_json::json!({"layout":{"columns":2,"columnGap":"url(x)"}}), serde_json::json!({"stylesheet":{"library":"../x.css"}}), serde_json::json!({"stylesheet":{"library":"x.txt"}}), serde_json::json!({"sections":[{"index":99,"columns":1}]})] {
            assert!(update_manifest_inner(&loaded.root, &loaded.manifest, &bad).is_err(), "{bad}");
        }
        // clearing a document override and returning to the built-in stylesheet
        let cleared = update_manifest_inner(&loaded.root, &loaded.manifest, &serde_json::json!({"stylesheet":"default","sections":[{"index":1,"start":"default"}]})).unwrap();
        let again: serde_json::Value = serde_json::from_str(&cleared.manifest).unwrap();
        assert_eq!(again["stylesheet"], "default");
        assert!(again["sections"][1].get("columns").is_none() && again["sections"][1].get("start").is_none());
        // a stale manifest is refused
        assert!(update_manifest_inner(&loaded.root, &loaded.manifest, &serde_json::json!({"layout":{"columns":1}})).is_err());
    }
}
