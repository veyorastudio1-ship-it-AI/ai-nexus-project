
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use keyring::Entry;
use tauri::command;

const SERVICE_NAME: &str = "ai-nexus-api-keys";

#[command]
fn save_api_key(connection_id: String, api_key: String) -> Result<(), String> {
    let entry = Entry::new(SERVICE_NAME, &connection_id)
        .map_err(|e| e.to_string())?;

    entry
        .set_password(&api_key)
        .map_err(|e| e.to_string())
}

#[command]
fn get_api_key(connection_id: String) -> Result<String, String> {
    let entry = Entry::new(SERVICE_NAME, &connection_id)
        .map_err(|e| e.to_string())?;

    entry
        .get_password()
        .map_err(|e| e.to_string())
}

#[command]
fn delete_api_key(connection_id: String) -> Result<(), String> {
    let entry = Entry::new(SERVICE_NAME, &connection_id)
        .map_err(|e| e.to_string())?;

    entry
        .delete_credential()
        .map_err(|e| e.to_string())
}

#[command]
fn has_api_key(connection_id: String) -> bool {
    let entry = match Entry::new(SERVICE_NAME, &connection_id) {
        Ok(entry) => entry,
        Err(_) => return false,
    };

    entry.get_password().is_ok()
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            save_api_key,
            get_api_key,
            delete_api_key,
            has_api_key
        ])
        .run(tauri::generate_context!())
        .expect("error while running AI Nexus");
}
