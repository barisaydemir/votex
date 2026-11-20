//! Suite güncelleme Tauri komutları.

use crate::updater::{self, ApplyUpdateResult, UpdateStatus};

#[tauri::command]
pub fn get_app_version() -> String {
    updater::CURRENT_VERSION.to_string()
}

#[tauri::command]
pub fn get_update_status() -> UpdateStatus {
    updater::probe_status()
}

#[tauri::command]
pub fn pick_update_package() -> Result<UpdateStatus, String> {
    updater::pick_package_folder()
}

#[tauri::command]
pub fn set_update_package_path(path: String) -> Result<UpdateStatus, String> {
    updater::set_package_path(&path)
}

#[tauri::command]
pub fn apply_suite_update(
    app: tauri::AppHandle,
    package_path: Option<String>,
) -> Result<ApplyUpdateResult, String> {
    let result = updater::apply_update(package_path.as_deref())?;
    if result.restart_required {
        // Yardımcı "hazır" işaretini yazdı ve kendi PID'imizin çıkmasını bekliyor.
        // Pencere kapatma JS zamanlayıcısına bağlıydı; boş/takılı webview'da hiç
        // kapanmadığı için yardımcı 120 sn sonra vazgeçiyordu. Sonucun arayüze
        // ulaşması için kısa bir gecikmeyle süreci Rust tarafından kapatıyoruz.
        let handle = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(700));
            handle.exit(0);
        });
    }
    Ok(result)
}
