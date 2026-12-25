use serde::{Deserialize, Serialize};
use std::{fs, io::Write, path::{Path, PathBuf, Component}, collections::HashSet};

#[derive(Deserialize, Serialize)]
#[serde(rename_all="camelCase")]
struct Book { schema_version: u32, id: String, title: String, css: String, sections: Vec<Section> }
#[derive(Deserialize, Serialize)]
struct Section { path: String, r#type: String, #[serde(default)] title: Option<String> }
#[derive(Serialize)]
pub struct Loaded { book: Book, drafts: Vec<String>, stylesheet: String, root: String, manifest: String }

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
pub async fn open_book() -> Result<Option<Loaded>, String> {
    let selected = rfd::AsyncFileDialog::new().set_title("Open book folder containing book.json").pick_folder().await;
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

fn create_package(parent: &Path, title: &str, author: &str, template: &str, page_size: &str) -> Result<Loaded, String> {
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
pub async fn create_book(title: String, author: String, template: String, page_size: String) -> Result<Option<Loaded>, String> {
    let selected = rfd::AsyncFileDialog::new().set_title("Choose parent folder for new book").pick_folder().await;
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
#[tauri::command]
pub fn validate_book(root: String) -> Result<String,String> {
    let root = Path::new(&root).canonicalize().map_err(|e| e.to_string())?;
    let loaded = load(&root)?;
    let spec: Template = serde_json::from_str(include_str!("../../templates/structure.json")).map_err(|e| e.to_string())?;
    let missing: Vec<_> = spec.directories.iter().filter(|d| !root.join(d).canonicalize().map(|p| p.starts_with(&root) && p.is_dir()).unwrap_or(false)).collect();
    Ok(format!("{} sections and stylesheet valid. {}",loaded.book.sections.len(),if missing.is_empty() {"Standard folders present.".into()} else {format!("Missing or invalid folders: {:?}",missing)}))
}

#[derive(Serialize)]
struct LibraryEntry { id: String, title: String, root: String }
#[derive(Serialize)]
pub struct Library { root: String, books: Vec<LibraryEntry>, warnings: Vec<String> }
fn scan_library(parent: &Path) -> Result<Library,String> {
    let parent = parent.canonicalize().map_err(|e| e.to_string())?;
    let mut books = Vec::new();
    let mut warnings = Vec::new();
    let mut ids = HashSet::new();
    let mut entries = fs::read_dir(&parent).map_err(|e| e.to_string())?.collect::<Result<Vec<_>,_>>().map_err(|e| e.to_string())?;
    entries.sort_by_key(|e| e.file_name());
    for entry in entries {
        if !entry.file_type().map_err(|e| e.to_string())?.is_dir() { continue; }
        let path = entry.path().canonicalize().map_err(|e| e.to_string())?;
        if !path.starts_with(&parent) || !path.join("book.json").exists() { continue; }
        match read_book(&path) {
            Ok(book) => {
                if !ids.insert(book.id.clone()) { warnings.push(format!("Duplicate book ID {} at {}",book.id,path.display())); continue; }
                if let Some(root) = path.to_str() { books.push(LibraryEntry { id:book.id,title:book.title,root:root.into() }); }
                else { warnings.push(format!("Unsupported folder name: {}",path.display())); }
            }
            Err(e) => warnings.push(format!("{}: {e}",path.display())),
        }
    }
    books.sort_by(|a,b| a.title.to_lowercase().cmp(&b.title.to_lowercase()));
    Ok(Library {root:parent.to_str().ok_or("Non-UTF8 library root")?.into(),books,warnings})
}
#[tauri::command]
pub async fn open_library() -> Result<Option<Library>,String> {
    let selected = rfd::AsyncFileDialog::new().set_title("Choose book library folder").pick_folder().await;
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
struct Settings { #[serde(default)] library_root: Option<String> }
fn settings_file(dir: &Path) -> PathBuf { dir.join("settings.json") }
fn read_settings(dir: &Path) -> Settings {
    fs::read_to_string(settings_file(dir)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}
fn write_settings(dir: &Path, settings: &Settings) -> Result<(), String> {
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
    write_settings(dir, &Settings { library_root: Some(library.root.clone()) })?;
    Ok(library)
}
fn config_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    use tauri::Manager;
    app.path().app_config_dir().map_err(|e| e.to_string())
}
/// Shows the remembered library without any dialog.
#[tauri::command]
pub fn load_library(app: tauri::AppHandle) -> Result<Option<Library>, String> { load_remembered_library(&config_dir(&app)?) }
/// Native folder picker; remembers the chosen folder.
#[tauri::command]
pub async fn choose_library_location(app: tauri::AppHandle) -> Result<Option<Library>, String> {
    let selected = rfd::AsyncFileDialog::new().set_title("Choose the folder that contains your book folders").pick_folder().await;
    let dir = config_dir(&app)?;
    selected.map(|folder| remember_library(&dir, folder.path())).transpose()
}

#[derive(Serialize)]
pub struct CollectionResult { library: Library, created: Vec<String>, errors: Vec<String> }
#[tauri::command]
pub async fn create_collection(author:String,page_size:String) -> Result<Option<CollectionResult>,String> {
    let titles:Vec<String>=serde_json::from_str(include_str!("../../templates/sample-series.json")).map_err(|e| e.to_string())?;
    let selected=rfd::AsyncFileDialog::new().set_title("Choose parent folder for the sample series").pick_folder().await;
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

#[tauri::command]
pub async fn render_book(root:String, expected:String, section:Option<usize>, export:bool, drafts:Vec<String>, stylesheet:String) -> Result<Option<Vec<u8>>,String> {
    tauri::async_runtime::spawn_blocking(move || {
        let engine_root=bundled_engine()?.ok_or("Integrated renderer missing; extract the complete portable package.")?;
        let demo=root.is_empty();
        let root=if demo {Path::new(&engine_root).join("prototype")} else {Path::new(&root).to_path_buf()};
        let root=root.canonicalize().map_err(|e|e.to_string())?;
        let book=read_book(&root)?;
        if !demo && fs::read_to_string(resolve(&root,"book.json")?).map_err(|e|e.to_string())? != expected {return Err("Manifest changed; reopen book.".into());}
        if section.is_some_and(|i|i>=book.sections.len()) {return Err("Invalid section".into());}
        let engine=Path::new(&engine_root).canonicalize().map_err(|e|e.to_string())?;
        let runner=resolve(&engine,"scripts/render-book.mjs")?;
        let work=tempfile::tempdir().map_err(|e|e.to_string())?;
        if drafts.len()!=book.sections.len(){return Err("Draft count does not match book".into());}
        fs::write(work.path().join("drafts.json"),serde_json::to_vec(&serde_json::json!({"drafts":drafts,"stylesheet":stylesheet})).map_err(|e|e.to_string())?).map_err(|e|e.to_string())?;
        let bundled_node=engine.join("node.exe");
        let mut cmd=if bundled_node.is_file() {std::process::Command::new(bundled_node)} else {std::process::Command::new("node")};

        cmd.arg(runner).arg(&root).arg(work.path()).arg(section.map(|i|i.to_string()).unwrap_or_else(||"all".into())).current_dir(&engine);
        #[cfg(windows)] {use std::os::windows::process::CommandExt;cmd.creation_flags(0x08000000);}
        let output=cmd.output().map_err(|e|format!("Cannot start Node.js renderer: {e}"))?;
        if !output.status.success() {
            let diagnostic=format!("Renderer exit {}\nSTDOUT:\n{}\nSTDERR:\n{}",output.status,String::from_utf8_lossy(&output.stdout),String::from_utf8_lossy(&output.stderr));
            let log=std::env::temp_dir().join("cindrix-imprint-render-error.log");
            let _=fs::write(&log,&diagnostic);
            return Err(format!("{}\nDiagnostic log: {}",diagnostic.chars().take(6000).collect::<String>(),log.display()));
        }
        let pdf=fs::read(work.path().join("publication.pdf")).map_err(|e|e.to_string())?;
        if !pdf.starts_with(b"%PDF-") {return Err("Renderer did not produce a PDF".into());}
        if export {
            let Some(path)=rfd::FileDialog::new().set_title("Save rendered PDF").add_filter("PDF",&["pdf"]).set_file_name("publication.pdf").save_file() else {return Ok(None)};
            let mut file=fs::OpenOptions::new().write(true).create_new(true).open(path).map_err(|e|format!("Cannot save PDF (choose a new filename): {e}"))?;
            file.write_all(&pdf).map_err(|e|e.to_string())?;
        }
        Ok(Some(pdf))
    }).await.map_err(|e|e.to_string())?
}
#[tauri::command]
pub fn bundled_engine() -> Result<Option<String>,String> {
    let exe=std::env::current_exe().map_err(|e|e.to_string())?;
    let root=exe.parent().ok_or("Missing executable parent")?.join("engine");
    if !root.is_dir() {return Ok(None);}
    let root=root.canonicalize().map_err(|e|e.to_string())?;
    for file in ["node.exe","scripts/render-book.mjs","node_modules/@vivliostyle/cli/package.json","browser-path.txt","prototype/book.json"] {resolve(&root,file)?;}
    Ok(Some(root.to_str().ok_or("Invalid engine path")?.into()))
}
#[tauri::command]
pub fn sample_pdf() -> Result<Vec<u8>,String> {
    let exe=std::env::current_exe().map_err(|e|e.to_string())?;
    fs::read(exe.parent().ok_or("Missing executable parent")?.join("engine/reference.pdf")).map_err(|e|format!("Reference PDF unavailable: {e}"))
}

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
}
