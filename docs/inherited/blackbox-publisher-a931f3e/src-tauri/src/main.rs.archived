#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod books;
fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![books::open_book, books::save_source, books::create_book, books::manage_section, books::validate_book, books::open_library, books::refresh_library, books::open_library_book, books::create_collection, books::render_book, books::sample_pdf, books::bundled_engine])
        .run(tauri::generate_context!())
        .expect("failed to run BlackBox Publisher");
}
