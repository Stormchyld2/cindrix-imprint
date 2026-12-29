//! PDF export.
//!
//! The pages are laid out by the same Paged.js renderer the live preview uses, inside a hidden second window of the app
//! (`export-frame.html`), and the system WebView2 writes them to a PDF with its own print-to-PDF function. Nothing external is
//! needed: no bundled browser, no network, no installed publishing software. The manuscript is never touched.
//!
//! The PDF is written to a temporary file next to the destination and moved into place only when it is complete, so a
//! cancelled or failed export never leaves a partial PDF, and an existing PDF is replaced only when the user confirmed it
//! in the save dialog (`overwrite`). A file that appears at the destination while the export runs is never clobbered.
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Mutex};
use std::time::{Duration, Instant};
use tauri::{Emitter, Manager};

#[derive(Default)]
pub struct ExportState {
    payload: Mutex<Option<Payload>>,
    reports: Mutex<Option<mpsc::Sender<Report>>>,
    cancel: AtomicBool,
    running: AtomicBool,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Payload { body: String, css: String }

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportRequest { body: String, css: String, dest: String, overwrite: bool, #[serde(default)] print: Option<crate::print_export::PrintRequest> }

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportOutcome { cancelled: bool, path: String, pages: u32, bytes: u64, width_in: f64, height_in: f64, layout_ms: u64, write_ms: u64, #[serde(skip_serializing_if = "Option::is_none")] print: Option<crate::print_export::PrintSummary> }

#[derive(Serialize)]
pub struct Chosen { pub path: String, pub existed: bool }

/// What the export window reports once Paged.js has laid out every page (or failed).
#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Report { ok: bool, #[serde(default)] pages: u32, #[serde(default)] width_px: f64, #[serde(default)] height_px: f64, #[serde(default)] message: String }

fn progress(app: &tauri::AppHandle, stage: &str, message: &str) { let _ = app.emit("pdf-export-progress", serde_json::json!({ "stage": stage, "message": message })); }

/// A running export is always cleared, whichever way it ends.
struct Running<'a>(&'a ExportState);
impl Drop for Running<'_> {
    fn drop(&mut self) {
        *self.0.payload.lock().unwrap() = None; *self.0.reports.lock().unwrap() = None;
        self.0.running.store(false, Ordering::SeqCst);
    }
}

fn with_pdf_extension(p: &Path) -> PathBuf { if p.extension().is_some_and(|e| e.eq_ignore_ascii_case("pdf")) { p.to_path_buf() } else { let mut s = p.as_os_str().to_owned(); s.push(".pdf"); PathBuf::from(s) } }

/// The save dialog. Windows asks the user to confirm replacing an existing file, so `existed` means "the user agreed to replace it".
/// Validation builds read the answer from `<IMPRINT_VALIDATION_ROOT>/export-dialog.json` instead of showing a dialog a script cannot drive.
#[tauri::command]
pub async fn pdf_export_choose(suggested: String, start_dir: Option<String>) -> Result<Option<Chosen>, String> {
    #[cfg(feature = "cdp-validation")]
    if let Ok(root) = std::env::var("IMPRINT_VALIDATION_ROOT") {
        let file = Path::new(&root).join("export-dialog.json");
        if let Ok(text) = std::fs::read_to_string(&file) {
            let v: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
            if v["cancel"].as_bool() == Some(true) { return Ok(None); }
            let p = with_pdf_extension(Path::new(v["path"].as_str().ok_or("export-dialog.json needs a path")?));
            return Ok(Some(Chosen { existed: p.exists() && v["confirmedOverwrite"].as_bool() == Some(true), path: p.to_string_lossy().into_owned() }));
        }
    }
    let mut dialog = rfd::AsyncFileDialog::new().set_title("Export PDF").add_filter("PDF document", &["pdf"]).set_file_name(&suggested);
    if let Some(d) = start_dir.filter(|d| Path::new(d).is_dir()) { dialog = dialog.set_directory(d); }
    let Some(file) = dialog.save_file().await else { return Ok(None) };
    let p = with_pdf_extension(file.path());
    Ok(Some(Chosen { existed: p.exists(), path: p.to_string_lossy().into_owned() }))
}

#[tauri::command]
pub fn pdf_export_take_job(state: tauri::State<ExportState>) -> Result<Payload, String> { state.payload.lock().unwrap().clone().ok_or_else(|| "No export is waiting".to_string()) }

#[tauri::command]
pub fn pdf_export_report(state: tauri::State<ExportState>, report: Report) -> Result<(), String> {
    if let Some(tx) = state.reports.lock().unwrap().as_ref() { let _ = tx.send(report); }
    Ok(())
}

#[tauri::command]
pub fn pdf_export_cancel(state: tauri::State<ExportState>) { state.cancel.store(true, Ordering::SeqCst); }

/// Explains a failure to write at `dir` in terms a person can act on.
pub(crate) fn write_hint(e: &std::io::Error, what: &str) -> String {
    use std::io::ErrorKind::*;
    let why = match e.kind() {
        NotFound => "the folder does not exist any more".to_string(),
        PermissionDenied => "Windows denied access; choose a folder you can write to, or close the program that has the file open".to_string(),
        _ => e.to_string(),
    };
    format!("{what}: {why}. Nothing was exported; choose another location and try again.")
}

#[tauri::command]
pub async fn pdf_export_run(app: tauri::AppHandle, state: tauri::State<'_, ExportState>, request: ExportRequest) -> Result<ExportOutcome, String> {
    if state.running.swap(true, Ordering::SeqCst) { return Err("An export is already running.".into()); }
    let _running = Running(&state);
    state.cancel.store(false, Ordering::SeqCst);
    let dest = with_pdf_extension(Path::new(&request.dest));
    let dir = dest.parent().filter(|p| !p.as_os_str().is_empty()).ok_or("The destination has no folder.")?.to_path_buf();
    if !dir.is_dir() { return Err(format!("The folder {} does not exist. Choose another location.", dir.display())); }
    if dest.exists() && !request.overwrite { return Err(format!("{} already exists and was not replaced. Choose another name or confirm replacing it.", dest.display())); }
    if dest.is_dir() { return Err(format!("{} is a folder, not a PDF file.", dest.display())); }
    // Prove the folder is writable before the slow layout starts, so a bad destination fails at once.
    let tmp = dir.join(format!(".{}.imprint-export-{}.tmp", dest.file_stem().and_then(|s| s.to_str()).unwrap_or("book"), std::process::id()));
    std::fs::OpenOptions::new().write(true).create(true).truncate(true).open(&tmp).map_err(|e| write_hint(&e, &format!("Cannot write in {}", dir.display())))?;
    struct TmpGuard(PathBuf);
    impl Drop for TmpGuard { fn drop(&mut self) { let _ = std::fs::remove_file(&self.0); } }
    let _tmp_guard = TmpGuard(tmp.clone());

    let (tx, rx) = mpsc::channel::<Report>();
    *state.payload.lock().unwrap() = Some(Payload { body: request.body, css: request.css });
    *state.reports.lock().unwrap() = Some(tx);

    progress(&app, "layout", "Laying out every page…");
    let t0 = Instant::now();
    let window = open_export_window(&app).map_err(|e| format!("Could not start the page renderer: {e}"))?;
    let close = |w: &tauri::WebviewWindow| { let _ = w.close(); };

    // 1. Wait for Paged.js to finish the whole book, noticing a cancel request quickly.
    let report = loop {
        if state.cancel.load(Ordering::SeqCst) { close(&window); return Ok(cancelled(&dest)); }
        match rx.recv_timeout(Duration::from_millis(200)) {
            Ok(r) => break r,
            Err(mpsc::RecvTimeoutError::Timeout) => { if t0.elapsed() > Duration::from_secs(30 * 60) { close(&window); return Err("Laying out the pages took longer than 30 minutes; export stopped.".into()); } }
            Err(_) => { close(&window); return Err("The page renderer stopped unexpectedly.".into()); }
        }
    };
    let layout_ms = t0.elapsed().as_millis() as u64;
    if !report.ok { close(&window); return Err(format!("The pages could not be laid out: {}", report.message)); }
    if report.pages == 0 || report.width_px < 1.0 || report.height_px < 1.0 { close(&window); return Err("The publication has no pages to export.".into()); }
    let (width_in, height_in) = (report.width_px / 96.0, report.height_px / 96.0);

    // 2. Write the PDF with WebView2.
    progress(&app, "write", &format!("Writing {} pages to PDF…", report.pages));
    let t1 = Instant::now();
    let (done_tx, done_rx) = mpsc::channel::<Result<(), String>>();
    print_to_pdf(&window, &tmp, width_in, height_in, done_tx)?;
    loop {
        if state.cancel.load(Ordering::SeqCst) { close(&window); return Ok(cancelled(&dest)); }
        match done_rx.recv_timeout(Duration::from_millis(200)) {
            Ok(r) => { r.map_err(|e| { close(&window); e })?; break; }
            Err(mpsc::RecvTimeoutError::Timeout) => { if t1.elapsed() > Duration::from_secs(30 * 60) { close(&window); return Err("Writing the PDF took longer than 30 minutes; export stopped.".into()); } }
            Err(_) => { close(&window); return Err("The PDF writer stopped unexpectedly.".into()); }
        }
    }
    close(&window);
    let write_ms = t1.elapsed().as_millis() as u64;

    // 3. Check the file, then move it into place.
    let bytes = std::fs::metadata(&tmp).map_err(|e| write_hint(&e, "The PDF was not written"))?.len();
    if !looks_like_pdf(&tmp) { return Err("WebView2 did not produce a valid PDF. Nothing was exported.".into()); }
    let print_summary = match &request.print {
        Some(pr) => { progress(&app, "finish", "Finishing the print PDF (page boxes, colour)…"); Some(crate::print_export::apply(pr, &tmp)?) }
        None => None,
    };
    let bytes = if print_summary.is_some() { std::fs::metadata(&tmp).map(|m| m.len()).unwrap_or(bytes) } else { bytes };
    if print_summary.is_some() && !looks_like_pdf(&tmp) { return Err("The finished print PDF is not valid. Nothing was exported.".into()); }
    if state.cancel.load(Ordering::SeqCst) { return Ok(cancelled(&dest)); }
    progress(&app, "finish", "Saving the file…");
    if request.overwrite && dest.exists() {
        std::fs::rename(&tmp, &dest).map_err(|e| write_hint(&e, &format!("Could not replace {}", dest.display())))?;
    } else {
        // No-clobber: a hard link fails if something appeared at the destination while the export ran.
        match std::fs::hard_link(&tmp, &dest) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => return Err(format!("{} appeared while exporting and was not replaced. Choose another name.", dest.display())),
            Err(_) => std::fs::rename(&tmp, &dest).map_err(|e| write_hint(&e, &format!("Could not save {}", dest.display())))?,
        }
    }
    Ok(ExportOutcome { cancelled: false, path: dest.to_string_lossy().into_owned(), pages: report.pages, bytes, width_in, height_in, layout_ms, write_ms, print: print_summary })
}

/// A finished export must be a real PDF: a PDF header, an end marker and more than a few bytes. A missing, empty or truncated file is an error, never a result.
fn looks_like_pdf(p: &Path) -> bool {
    let Ok(data) = std::fs::read(p) else { return false };
    data.len() > 100 && data.starts_with(b"%PDF-") && data.windows(5).rev().take(2048).any(|w| w == b"%%EOF")
}

fn cancelled(dest: &Path) -> ExportOutcome { ExportOutcome { cancelled: true, path: dest.to_string_lossy().into_owned(), pages: 0, bytes: 0, width_in: 0.0, height_in: 0.0, layout_ms: 0, write_ms: 0, print: None } }

/// The export window is created with the same WebView2 settings as the main window; in validation builds that includes the
/// remote-debugging arguments and profile, because WebView2 refuses two windows with different settings in one profile.
fn open_export_window(app: &tauri::AppHandle) -> Result<tauri::WebviewWindow, String> {
    if let Some(old) = app.get_webview_window("export") { let _ = old.close(); }
    #[allow(unused_mut)]
    let mut builder = tauri::WebviewWindowBuilder::new(app, "export", tauri::WebviewUrl::App("export-frame.html".into()))
        .title("Imprint export").inner_size(1100.0, 900.0).visible(false).focused(false).skip_taskbar(true).resizable(false);
    #[cfg(all(windows, feature = "cdp-validation"))]
    {
        let profile = std::path::PathBuf::from(std::env::var("WEBVIEW2_USER_DATA_FOLDER").map_err(|e| e.to_string())?);
        let args = std::fs::read_to_string(profile.join("validation-args.txt")).map_err(|e| e.to_string())?;
        builder = builder.additional_browser_args(&args).data_directory(profile);
    }
    builder.build().map_err(|e| e.to_string())
}

#[cfg(windows)]
fn print_to_pdf(window: &tauri::WebviewWindow, out: &Path, width_in: f64, height_in: f64, done: mpsc::Sender<Result<(), String>>) -> Result<(), String> {
    use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2_7, ICoreWebView2Environment6, COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT};
    use webview2_com::PrintToPdfCompletedHandler;
    use windows::core::{Interface, HSTRING};
    let out = out.to_path_buf();
    let failed = done.clone();
    window.with_webview(move |wv| {
        let run = || -> Result<(), String> {
            unsafe {
                let core = wv.controller().CoreWebView2().map_err(|e| format!("WebView2 unavailable: {e}"))?;
                let core7: ICoreWebView2_7 = core.cast().map_err(|_| "This WebView2 runtime is too old to write PDFs; update the Microsoft Edge WebView2 Runtime.".to_string())?;
                let env6: ICoreWebView2Environment6 = wv.environment().cast().map_err(|_| "This WebView2 runtime is too old to write PDFs; update the Microsoft Edge WebView2 Runtime.".to_string())?;
                let settings = env6.CreatePrintSettings().map_err(|e| e.to_string())?;
                settings.SetOrientation(COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT).map_err(|e| e.to_string())?;
                settings.SetScaleFactor(1.0).map_err(|e| e.to_string())?;
                settings.SetPageWidth(width_in).map_err(|e| e.to_string())?;
                settings.SetPageHeight(height_in).map_err(|e| e.to_string())?;
                for r in [settings.SetMarginTop(0.0), settings.SetMarginBottom(0.0), settings.SetMarginLeft(0.0), settings.SetMarginRight(0.0)] { r.map_err(|e| e.to_string())?; }
                settings.SetShouldPrintBackgrounds(true).map_err(|e| e.to_string())?;
                settings.SetShouldPrintHeaderAndFooter(false).map_err(|e| e.to_string())?;
                let tx = done.clone();
                let handler = PrintToPdfCompletedHandler::create(Box::new(move |hr, ok| {
                    let _ = tx.send(match hr { Err(e) => Err(format!("WebView2 could not write the PDF: {e}")), Ok(()) if !ok => Err("WebView2 could not write the PDF (the destination may be locked or not writable).".to_string()), Ok(()) => Ok(()) });
                    Ok(())
                }));
                core7.PrintToPdf(&HSTRING::from(out.to_string_lossy().as_ref()), &settings, &handler).map_err(|e| format!("WebView2 refused to start the PDF: {e}"))
            }
        };
        if let Err(e) = run() { let _ = failed.send(Err(e)); }
    }).map_err(|e| e.to_string())
}

#[cfg(not(windows))]
fn print_to_pdf(_: &tauri::WebviewWindow, _: &Path, _: f64, _: f64, _: mpsc::Sender<Result<(), String>>) -> Result<(), String> {
    Err("PDF export uses the Windows WebView2 runtime and is not available on this platform.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn extension_is_added_only_when_missing() {
        assert_eq!(with_pdf_extension(Path::new("a/b")), PathBuf::from("a/b.pdf"));
        assert_eq!(with_pdf_extension(Path::new("a/b.PDF")), PathBuf::from("a/b.PDF"));
        assert_eq!(with_pdf_extension(Path::new("a/b.pdf.txt")), PathBuf::from("a/b.pdf.txt.pdf"));
    }
    /// Extended-length (`\\?\\`) destinations of more than 260 characters: the temporary file, the no-clobber link and the final
    /// move are the same operations the export performs. Runs on Windows only.
    #[cfg(windows)]
    #[test]
    fn extended_length_destinations_work() {
        let d = tempfile::tempdir().unwrap();
        let mut dir = std::path::PathBuf::from(format!(r"\\?\{}", d.path().display()));
        while dir.as_os_str().len() < 300 { dir.push("extended-length-folder"); }
        std::fs::create_dir_all(&dir).unwrap();
        let tmp = dir.join(".book.imprint-export-1.tmp"); let dest = with_pdf_extension(&dir.join("book"));
        std::fs::write(&tmp, [b"%PDF-1.4\n".as_slice(), &[b'x'; 200], b"\n%%EOF\n"].concat()).unwrap();
        assert!(looks_like_pdf(&tmp));
        std::fs::hard_link(&tmp, &dest).unwrap();
        assert_eq!(std::fs::hard_link(&tmp, &dest).unwrap_err().kind(), std::io::ErrorKind::AlreadyExists);
        std::fs::remove_file(&tmp).unwrap();
        assert!(looks_like_pdf(&dest) && dest.to_string_lossy().ends_with(".pdf"));
    }
    #[test]
    fn only_complete_pdfs_are_accepted() {
        let d = tempfile::tempdir().unwrap();
        let good = d.path().join("good.pdf"); std::fs::write(&good, [b"%PDF-1.4\n".as_slice(), &[b'x'; 200], b"\n%%EOF\n"].concat()).unwrap();
        assert!(looks_like_pdf(&good));
        let truncated = d.path().join("cut.pdf"); std::fs::write(&truncated, [b"%PDF-1.4\n".as_slice(), &[b'x'; 200]].concat()).unwrap();
        assert!(!looks_like_pdf(&truncated), "no end marker");
        let empty = d.path().join("empty.pdf"); std::fs::write(&empty, b"").unwrap();
        assert!(!looks_like_pdf(&empty));
        let html = d.path().join("page.pdf"); std::fs::write(&html, [b"<html>".as_slice(), &[b' '; 300]].concat()).unwrap();
        assert!(!looks_like_pdf(&html));
        assert!(!looks_like_pdf(&d.path().join("missing.pdf")));
    }
    #[test]
    fn hints_name_the_cause() {
        let e = std::io::Error::from(std::io::ErrorKind::PermissionDenied);
        assert!(write_hint(&e, "Cannot write").contains("denied"));
        assert!(write_hint(&std::io::Error::from(std::io::ErrorKind::NotFound), "x").contains("does not exist"));
    }
}
