mod artwork;
mod books;
mod pdf_export;
mod docx_export;
mod manuscripts;
mod page_boxes;
mod print_export;
mod workspace;

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager};

/// Set by the frontend while any document has unsaved changes.
#[derive(Default)]
struct UnsavedChanges(AtomicBool);

#[tauri::command]
fn set_unsaved(state: tauri::State<UnsavedChanges>, unsaved: bool) { state.0.store(unsaved, Ordering::SeqCst); }

/// Closes the application after the frontend has saved or deliberately discarded changes.
#[tauri::command]
fn exit_app(app: tauri::AppHandle) { app.exit(0); }

pub fn run() {
    tauri::Builder::default()
        .manage(UnsavedChanges::default())
        .manage(pdf_export::ExportState::default())
        .setup(|app| {
            #[cfg(all(windows, feature = "cdp-validation"))]
            {
                let port: u16 = std::env::var("IMPRINT_CDP_PORT")?.parse()?;
                if port == 0 { return Err("Validation requires a nonzero CDP port".into()); }
                let profile = std::path::PathBuf::from(std::env::var("WEBVIEW2_USER_DATA_FOLDER")?);
                let config = app.config().app.windows.iter().find(|w| w.label == "main").ok_or("Missing main window configuration")?;
                if config.create || config.additional_browser_args.is_some() { return Err("Unexpected validation window configuration".into()); }
                let args = format!("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required --remote-debugging-port={port} --remote-debugging-address=127.0.0.1");
                std::fs::write(profile.join("validation-args.txt"), &args)?;
                tauri::WebviewWindowBuilder::from_config(app, config)?
                    .additional_browser_args(&args).data_directory(profile).build()?;
            }
            // Validation builds only: seed a real publication library and shared artwork folder on the runner's file system,
            // so the native check can drive the Artwork Library against real files. Not compiled into production builds.
            #[cfg(all(windows, feature = "cdp-validation"))]
            // Seeding runs only on the first launch (IMPRINT_VALIDATION_SEED=1); a restart must not rewrite remembered settings.
            if let (Ok(root), Ok(_)) = (std::env::var("IMPRINT_VALIDATION_ROOT"), std::env::var("IMPRINT_VALIDATION_SEED")) {
                let root = std::path::PathBuf::from(root);
                let (library, shared) = (root.join("library"), root.join("shared"));
                std::fs::create_dir_all(&library)?; std::fs::create_dir_all(&shared)?;
                let dir = books::config_dir(app.handle())?;
                if !library.join("native-art").exists() { books::create_package(&library, "Native Art", "Validation", "starter", "letter")?; }
                books::remember_library(&dir, &library)?;
                workspace::save_settings_inner(&dir, &serde_json::json!({ "sharedArtworkDir": shared.to_string_lossy() }))?;
            }
            // `maximized: true` in tauri.conf.json is not reliably honoured on Windows, so maximize explicitly.
            if let Some(window) = app.get_webview_window("main") { let _ = window.maximize(); }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.state::<UnsavedChanges>().0.load(Ordering::SeqCst) {
                    api.prevent_close();
                    let _ = window.emit("close-requested", ());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            set_unsaved,
            exit_app,
            docx_export::docx_choose,
            docx_export::docx_write,
            pdf_export::pdf_export_choose,
            pdf_export::pdf_export_run,
            manuscripts::choose_manuscript_folder,
            manuscripts::choose_markdown_file,
            manuscripts::scan_manuscripts,
            manuscripts::import_manuscript,
            manuscripts::open_book_at,
            manuscripts::list_images,
            manuscripts::read_image,
            pdf_export::pdf_export_cancel,
            pdf_export::pdf_export_take_job,
            pdf_export::pdf_export_report,
            books::open_book,
            books::import_image,
            books::list_artwork,
            artwork::artwork_list,
            artwork::shared_artwork_list,
            artwork::shared_artwork_read,
            artwork::artwork_import,
            artwork::shared_artwork_import,
            artwork::shared_artwork_use,
            artwork::artwork_trash,
            artwork::shared_artwork_trash,
            artwork::artwork_meta_read,
            artwork::artwork_meta_write,
            books::read_artwork,
            books::reload_book,
            books::save_source,
            books::reload_source,
            books::external_changes,
            books::create_book,
            books::manage_section,
            books::rename_section,
            books::update_manifest,
            workspace::load_workspace_state,
            workspace::save_workspace_state,
            workspace::get_settings,
            workspace::save_app_settings,
            workspace::choose_folder,
            workspace::list_stylesheets,
            workspace::read_stylesheet,
            workspace::export_draft,
            books::validate_book,
            books::open_library,
            books::load_library,
            books::choose_library_location,
            books::refresh_library,
            books::open_library_book,
            books::create_collection
        ])
        .run(tauri::generate_context!())
        .expect("Cindrix Imprint failed to start");
}
