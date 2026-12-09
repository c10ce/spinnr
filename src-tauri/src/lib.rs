mod overlay;
mod state;

use overlay::{Hub, Status, PORT};
use serde::Serialize;

#[derive(Serialize)]
struct OverlayInfo {
    url: String,
    error: Option<String>,
}

/// Broadcast a message to every connected overlay. `key` makes it sticky.
#[tauri::command]
fn overlay_publish(hub: tauri::State<Hub>, key: Option<String>, message: String) {
    hub.publish(key, message);
}

#[tauri::command]
fn overlay_info(status: tauri::State<Status>) -> OverlayInfo {
    OverlayInfo {
        url: format!("http://127.0.0.1:{PORT}/overlay"),
        error: status.0.lock().unwrap().clone(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let hub = Hub::new();
    let status = Status::default();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(hub.clone())
        .manage(status.clone())
        .setup(move |app| {
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = overlay::serve(handle, hub).await {
                    eprintln!("Overlay server stopped: {e}");
                    *status.0.lock().unwrap() = Some(e);
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            overlay_publish,
            overlay_info,
            state::state_load,
            state::state_save,
            state::save_text_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running Spinnr");
}
