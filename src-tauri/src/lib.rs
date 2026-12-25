pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("Cindrix Imprint failed to start");
}
