//! Word (.docx) export, the native half: the save dialog and a safe write. The document itself is built in the frontend
//! (`src/lib/docx-export.ts`) from the Markdown and the publication settings. Same rules as the PDF export: a native dialog,
//! nothing replaced without the owner's confirmation, a temporary file validated before it is moved into place, and a
//! cancel that leaves nothing behind.

use crate::pdf_export::{write_hint, Chosen};
use serde::Serialize;
use std::path::{Path, PathBuf};

fn with_docx_extension(p: &Path) -> PathBuf {
    if p.extension().is_some_and(|e| e.eq_ignore_ascii_case("docx")) { p.to_path_buf() } else { let mut s = p.as_os_str().to_owned(); s.push(".docx"); PathBuf::from(s) }
}

/// A .docx is a ZIP package that holds the main document part. Anything else is not saved as a Word document.
fn looks_like_docx(bytes: &[u8]) -> bool {
    bytes.len() > 200 && bytes.starts_with(b"PK\x03\x04") && bytes.windows(17).any(|w| w == b"word/document.xml")
}

#[tauri::command]
pub async fn docx_choose(suggested: String, start_dir: Option<String>) -> Result<Option<Chosen>, String> {
    #[cfg(feature = "cdp-validation")]
    if let Ok(root) = std::env::var("IMPRINT_VALIDATION_ROOT") {
        let file = Path::new(&root).join("export-dialog.json");
        if let Ok(text) = std::fs::read_to_string(&file) {
            let v: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
            if v["cancel"].as_bool() == Some(true) { return Ok(None); }
            let p = with_docx_extension(Path::new(v["path"].as_str().ok_or("export-dialog.json needs a path")?));
            return Ok(Some(Chosen { existed: p.exists() && v["confirmedOverwrite"].as_bool() == Some(true), path: p.to_string_lossy().into_owned() }));
        }
    }
    let mut dialog = rfd::AsyncFileDialog::new().set_title("Export Word document").add_filter("Word document", &["docx"]).set_file_name(&suggested);
    if let Some(d) = start_dir.filter(|d| Path::new(d).is_dir()) { dialog = dialog.set_directory(d); }
    let Some(file) = dialog.save_file().await else { return Ok(None) };
    let p = with_docx_extension(file.path());
    Ok(Some(Chosen { existed: p.exists(), path: p.to_string_lossy().into_owned() }))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocxOutcome { pub path: String, pub bytes: u64 }

/// Receives the finished package as a raw body (no JSON copy of a large file); headers carry the destination and whether
/// the owner agreed to replace an existing file.
#[tauri::command]
pub fn docx_write(request: tauri::ipc::Request<'_>) -> Result<DocxOutcome, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("No document was received.".into()) };
    let header = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).map(|s| s.to_string());
    let dest = PathBuf::from(percent_decode(&header("x-dest").ok_or("No destination was given.")?));
    let overwrite = header("x-overwrite").as_deref() == Some("1");
    let dest = with_docx_extension(&dest);
    if !looks_like_docx(bytes) { return Err("The Word document was not built correctly. Nothing was saved.".into()); }
    let dir = dest.parent().filter(|d| !d.as_os_str().is_empty()).ok_or("The destination has no folder.")?;
    let stem = dest.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "document".into());
    let tmp = dir.join(format!(".{}.imprint-export-{}.tmp", stem, std::process::id()));
    struct Guard<'a>(&'a Path);
    impl Drop for Guard<'_> { fn drop(&mut self) { let _ = std::fs::remove_file(self.0); } }
    let _g = Guard(&tmp);
    std::fs::write(&tmp, bytes).map_err(|e| write_hint(&e, "The document could not be written"))?;
    if overwrite && dest.exists() {
        std::fs::rename(&tmp, &dest).map_err(|e| write_hint(&e, &format!("Could not replace {}", dest.display())))?;
    } else {
        match std::fs::hard_link(&tmp, &dest) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => return Err(format!("{} appeared while exporting and was not replaced. Choose another name.", dest.display())),
            Err(_) => std::fs::rename(&tmp, &dest).map_err(|e| write_hint(&e, &format!("Could not save {}", dest.display())))?,
        }
    }
    Ok(DocxOutcome { path: dest.to_string_lossy().into_owned(), bytes: bytes.len() as u64 })
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes(); let mut out = Vec::with_capacity(b.len()); let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() { if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) { out.push(v); i += 3; continue; } }
        out.push(b[i]); i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn extension_and_package_checks() {
        assert_eq!(with_docx_extension(Path::new("a/book")), PathBuf::from("a/book.docx")); assert_eq!(with_docx_extension(Path::new("a/book.DOCX")), PathBuf::from("a/book.DOCX"));
        let mut good = b"PK\x03\x04".to_vec(); good.extend_from_slice(&[0u8; 300]); good.extend_from_slice(b"word/document.xml");
        assert!(looks_like_docx(&good)); assert!(!looks_like_docx(b"%PDF-1.4 renamed as a word document ......................................................................................................................................................................................................")); assert!(!looks_like_docx(b"PK\x03\x04short"));
    }
    #[test]
    fn percent_decoding_handles_windows_paths() {
        assert_eq!(percent_decode("D%3A%5Ca%20b%5Cc%C3%A9.docx"), "D:\\a b\\cé.docx"); assert_eq!(percent_decode("plain"), "plain"); assert_eq!(percent_decode("100%"), "100%");
    }
    #[test]
    fn writes_without_replacing_unless_confirmed() {
        let d = tempfile::tempdir().unwrap(); let dest = d.path().join("x.docx");
        let mut good = b"PK\x03\x04".to_vec(); good.extend_from_slice(&[0u8; 300]); good.extend_from_slice(b"word/document.xml");
        std::fs::write(&dest, b"old").unwrap();
        // the no-clobber link refuses an existing file
        let tmp = d.path().join("t.tmp"); std::fs::write(&tmp, &good).unwrap();
        assert_eq!(std::fs::hard_link(&tmp, &dest).unwrap_err().kind(), std::io::ErrorKind::AlreadyExists); assert_eq!(std::fs::read(&dest).unwrap(), b"old");
    }
}
