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
#[tauri::command]
pub async fn open_book() -> Result<Option<Loaded>, String> {
    let selected = rfd::AsyncFileDialog::new().set_title("Open book folder containing book.json").pick_folder().await;
    selected.map(|folder| load(folder.path())).transpose()
}
#[tauri::command]
pub fn save_source(root: String, path: String, expected: String, content: String) -> Result<(), String> {
    let root = Path::new(&root).canonicalize().map_err(|e| e.to_string())?;
    let book = read_book(&root)?;
    if path != book.css && !book.sections.iter().any(|s| s.path == path) { return Err("File is not in the manifest".into()); }
    let file = resolve(&root, &path)?;
    if fs::read_to_string(&file).map_err(|e| e.to_string())? != expected { return Err("File changed on disk; reopen the book before saving.".into()); }
    let mut temp = tempfile::NamedTempFile::new_in(file.parent().ok_or("Missing parent")?).map_err(|e| e.to_string())?;
    temp.write_all(content.as_bytes()).map_err(|e| e.to_string())?;
    temp.as_file().sync_all().map_err(|e| e.to_string())?;
    if fs::read_to_string(&file).map_err(|e| e.to_string())? != expected { return Err("File changed during save.".into()); }
    temp.persist(&file).map_err(|e| e.to_string())?;
    Ok(())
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
        "blackbox" => include_str!("../../templates/blackbox.css"),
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
pub fn manage_section(root: String, expected: String, action: String, index: usize, title: String, kind: String) -> Result<Loaded, String> {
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

#[derive(Serialize)]
pub struct CollectionResult { library: Library, created: Vec<String>, errors: Vec<String> }
#[tauri::command]
pub async fn create_collection(author:String,page_size:String) -> Result<Option<CollectionResult>,String> {
    let titles:Vec<String>=serde_json::from_str(include_str!("../../templates/blackbox-publications.json")).map_err(|e| e.to_string())?;
    let selected=rfd::AsyncFileDialog::new().set_title("Choose parent folder for Blackbox Protocol collection").pick_folder().await;
    let Some(folder)=selected else {return Ok(None)};
    let parent=folder.path().canonicalize().map_err(|e| e.to_string())?;
    let root=parent.join("blackbox-protocol");
    fs::create_dir(&root).map_err(|e| format!("Collection folder must not already exist: {e}"))?;
    let mut created=Vec::new();
    let mut errors=Vec::new();
    for title in titles {
        match create_package(&root,&title,&author,"blackbox",&page_size) {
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
            let log=std::env::temp_dir().join("blackbox-publisher-render-error.log");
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
        let added=manage_section(initial.root.clone(),initial.manifest,"add".into(),0,"New Chapter".into(),"chapter".into()).unwrap();
        assert_eq!(added.book.sections.len(),3);
        assert!(added.manifest.contains("Author"));
        let moved=manage_section(added.root.clone(),added.manifest,"up".into(),2,String::new(),String::new()).unwrap();
        assert!(moved.book.sections[1].path.ends_with("new-chapter.md"));
        let removed=manage_section(moved.root.clone(),moved.manifest,"remove".into(),1,String::new(),String::new()).unwrap();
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
        let titles:Vec<String>=serde_json::from_str(include_str!("../../templates/blackbox-publications.json")).unwrap();
        assert_eq!(titles.len(),12);
        assert!(titles.contains(&"Player Handbook".to_string()));
        let dir=tempfile::tempdir().unwrap();
        for title in titles {create_package(dir.path(),&title,"Author","blackbox","letter").unwrap();}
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
}
