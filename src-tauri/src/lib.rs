use tauri_plugin_opener::OpenerExt;

// No general-purpose shell, filesystem or external navigation permission.
#[tauri::command]
fn feedback(app: tauri::AppHandle, url: String) -> Result<(), String> {
    if !url.starts_with("https://github.com/creditunionfruitfly/tuxedocafe/issues/new?") {
        return Err("Unknown destination".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![feedback])
        .run(tauri::generate_context!())
        .expect("Failed to start Tuxedo Café");
}
