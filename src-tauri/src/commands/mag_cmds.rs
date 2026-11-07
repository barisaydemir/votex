//! Canlı manyetik sinyal komutları — arayüz ham 12 sütunlu satırları gönderir,
//! ölçüm (`eğim · taban · sapma · skor`) buradan döner.
//!
//! Kural (tek kaynak): matematik `crate::mag_signal` içindedir; bu dosya yalnız
//! kilitler ve çağırır. Buraya ikinci bir eşik/kural yazma.
//!
//! Nerede çağrılır: arayüz satırları zaten `bt-data` olayından kendisi
//! çerçeveliyor (`ui/device/frameSplitter.js`) ve rol eşlemesini uyguluyor
//! (`ui/device/fieldRoles.js`); akışın her partisi bu komuta verilebilir. Rol
//! eşlemesi VARSAYILANDAN farklıysa satırlar modülün beklediği sıraya
//! (`acc, mag, aux, sayaç, boş, paket`) çevrilerek gönderilmelidir — aksi hâlde
//! yanlış sütun ölçülür ve dönen sayı yanlış kanalı anlatır.

use super::AppState;
use crate::mag_signal::{MagSignalOutcome, MAX_PUSH_ROWS};
use tauri::State;

/// Ham satırları canlı sinyal hattına verir ve son örneğin ölçümünü döner.
///
/// Sınır: tek çağrıda en çok `MAX_PUSH_ROWS` satır işlenir; fazlası
/// `ignored` sayılır (kilit uzun süre tutulmaz, satır sessizce yutulmaz).
#[tauri::command]
pub fn mag_signal_push(
    rows: Vec<String>,
    state: State<'_, AppState>,
) -> Result<MagSignalOutcome, String> {
    let mut guard = state
        .mag_signal
        .lock()
        .map_err(|_| "Manyetik sinyal kilidi bozuldu".to_string())?;
    Ok(guard.push_rows(&rows, MAX_PUSH_ROWS))
}

/// Tabandan sıfırlar — **seviye kaymasının yeri yeni pas/oturum başıdır**
/// (pas aralıklarını arayüz bilir: `ui/viewer/legacyScanPasses.js`).
#[tauri::command]
pub fn mag_signal_reset(state: State<'_, AppState>) -> Result<MagSignalOutcome, String> {
    let mut guard = state
        .mag_signal
        .lock()
        .map_err(|_| "Manyetik sinyal kilidi bozuldu".to_string())?;
    guard.reset_baseline();
    Ok(MagSignalOutcome {
        sample: guard.samples(),
        baseline_resets: guard.baseline_resets(),
        last_error: guard.last_error().map(str::to_string),
        ..Default::default()
    })
}
