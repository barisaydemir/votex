//! Analiz arşivi Tauri komutları.

use tauri::State;

use crate::archive::{self, ArchiveIndexEntry, ArchiveLoadResult, LegacyArchiveLoadResult};
use crate::commands::{AnalyzeSession, AppState};

#[tauri::command]
pub fn list_archive() -> Result<Vec<ArchiveIndexEntry>, String> {
    archive::list_entries()
}

#[tauri::command]
pub fn load_archive(
    state: State<'_, AppState>,
    id: String,
) -> Result<ArchiveLoadResult, String> {
    let loaded = archive::load_entry(&id)?;
    {
        let mut session = state.last_session.lock().map_err(|e| e.to_string())?;
        *session = Some(AnalyzeSession {
            image_base64: loaded.image_base64.clone(),
            file_name: loaded
                .file_name
                .clone()
                .or_else(|| Some(loaded.meta.file_name.clone())),
            lut_strip_px: loaded.meta.lut_strip_px,
            view_mode: loaded.meta.view_mode.clone(),
            min_confidence: loaded.meta.min_confidence,
            sensitivity: loaded.meta.sensitivity,
            target_kind: loaded.meta.target_kind.clone(),
            soil_profile: if !loaded.meta.soil_profile.is_empty() {
                loaded.meta.soil_profile.clone()
            } else if !loaded.surface.soil_profile.is_empty() {
                loaded.surface.soil_profile.clone()
            } else {
                "off".into()
            },
        });
    }
    {
        let map_id = crate::hint_store::map_fingerprint(&loaded.image_base64)?;
        crate::hint_store::save_hints_for_map(
            &map_id,
            loaded
                .file_name
                .as_deref()
                .or(Some(loaded.meta.file_name.as_str())),
            &loaded.hints,
        )?;
        let mut hints = state.dta_hints.lock().map_err(|e| e.to_string())?;
        *hints = loaded.hints.clone();
        if let Ok(mut mid) = state.dta_hints_map_id.lock() {
            *mid = Some(map_id);
        }
        state
            .dta_last_hint_count
            .store(hints.len() as u64, std::sync::atomic::Ordering::Relaxed);
    }
    let _ = crate::session_persist::save_work(
        state
            .last_session
            .lock()
            .ok()
            .and_then(|g| g.clone())
            .as_ref(),
        &loaded.hints,
        Some(&loaded.surface),
    );
    Ok(loaded)
}

/// Legacy dik JSON analizini ve ham JSON içeriğini arşive kaydet.
#[tauri::command]
pub fn save_legacy_archive(
    file_name: String,
    content: String,
    result: crate::legacy_mag_json::LegacyDikResult,
    case_package: Option<serde_json::Value>,
) -> Result<ArchiveIndexEntry, String> {
    archive::save_legacy_entry(&file_name, &content, &result, case_package.as_ref())
}

/// Legacy dik JSON arşiv kaydını yükle; frontend aynı JSON 3D katmanını yeniden kurar.
#[tauri::command]
pub fn load_legacy_archive(id: String) -> Result<LegacyArchiveLoadResult, String> {
    archive::load_legacy_entry(&id)
}

/// Arşiv kaydına tek sayfalık saha raporu iliştir (field_report.html + hash metadata).
#[tauri::command]
pub fn attach_field_report(id: String, html: String) -> Result<ArchiveIndexEntry, String> {
    archive::attach_field_report(&id, &html)
}

/// Oturum kaydını (`session_record.bin`) arşiv kaydına iliştir.
///
/// Vaka paketi (`case_package.json`) ile aynı klasöre kopyalanır; baytlar
/// DÖNÜŞÜMSÜZ taşınır ve meta/index SHA-256 taşır.
#[tauri::command]
pub fn attach_session_record(id: String, path: String) -> Result<ArchiveIndexEntry, String> {
    archive::attach_session_recording(&id, &path)
}

/// İliştirilmiş kaydın künyesi + sınırlı önizlemesi (panel bunu basar).
#[tauri::command]
pub fn load_archive_recording(
    id: String,
    max_bytes: Option<usize>,
) -> Result<archive::RecordingPreview, String> {
    archive::load_recording_preview(&id, max_bytes)
}

/// İliştirilmiş kaydı dosya gezgininde gösterir.
#[tauri::command]
pub fn reveal_archive_recording(id: String) -> Result<String, String> {
    archive::reveal_recording(&id)
}

/// Operatörün saha doğrulama kararlarını arşiv kaydına yazar.
///
/// Tek yol: karar `surface.json` içindeki `structures.labels`a yazılır; etiketli
/// sınama (`archive_audit`) tam bu kaydı okur. Panel listeyi bütün olarak
/// gönderir (kısmi birleştirme yok).
#[tauri::command]
pub fn set_structure_labels(
    id: String,
    labels: Vec<crate::surface::StructureLabel>,
) -> Result<(), String> {
    archive::set_structure_labels(&id, &labels)
}

#[tauri::command]
pub fn delete_archive(id: String) -> Result<(), String> {
    archive::delete_entry(&id)
}
