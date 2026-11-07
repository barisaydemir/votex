//! BLE cihaz bağlantısı Tauri komutları — tarama, bağlantı, kopma, durum.
//!
//! `bt_scan`/`bt_connect` HATA OLSA DA döner: yanıtın içindeki `trace`
//! (adaptör · tarama · bağlanma · servis · bildirim; her adımın ms'i ve
//! sonucu) operatörün \"nerede takıldı?\" sorusunu panelden okumasını sağlar.

use super::AppState;
use crate::bt_link::{self, BtConnectResult, BtScanResult, BtTrace};
use tauri::{AppHandle, State};

/// Yakındaki BLE cihazlarını tarar ve adım dökümünü döner.
#[tauri::command]
pub async fn bt_scan(timeout_ms: Option<u32>) -> BtScanResult {
    bt_link::scan(timeout_ms.unwrap_or(4000) as u64).await
}

/// Seçilen BLE cihazına bağlanır; notify kanallarına abone olarak gelen
/// baytları `bt-data` olayıyla UI'a iletir.
///
/// `Result` sarmalayıcısı Tauri'nin async komut kuralıdır (referans girdi);
/// bağlantı hatası `Err` DEĞİL `trace.error` içinde döner — böylece adım dökümü
/// kaybolmaz.
#[tauri::command]
pub async fn bt_connect(
    app: AppHandle,
    state: State<'_, AppState>,
    device_id: String,
) -> Result<BtConnectResult, String> {
    // Tek bağlantı kuralı: yeni taşıma açılırken öteki (BLE/COM) kapanır.
    if let Err(e) = bt_link::disconnect(&state).await {
        return Ok(BtConnectResult {
            status: None,
            trace: BtTrace {
                stages: Vec::new(),
                total_ms: 0,
                error: Some(format!("Önceki bağlantı kapatılamadı: {e}")),
            },
            services: Vec::new(),
        });
    }
    let outcome = bt_link::connect(app, &device_id).await;
    let mut trace = outcome.trace;
    let status = match outcome.session {
        Some(session) => match state.bt_link.lock() {
            Ok(mut guard) => {
                *guard = Some(super::DeviceSession::Ble(session));
                drop(guard);
                // Kilidi bırakıp durumu okuyoruz: `status` kendi kilidini alır
                // (aynı kilidi tutarken çağırmak kilitlenirdi).
                Some(bt_link::status(&state))
            }
            Err(_) => {
                trace.error = Some("BT durum kilidi bozuldu".to_string());
                None
            }
        },
        None => None,
    };
    Ok(BtConnectResult {
        status,
        trace,
        services: outcome.services,
    })
}

/// Aktif BLE oturumunu kapatır.
#[tauri::command]
pub async fn bt_disconnect(state: State<'_, AppState>) -> Result<bt_link::BtLinkStatus, String> {
    bt_link::disconnect(&state).await?;
    Ok(bt_link::status(&state))
}

/// Aktif BLE oturumunun durumunu döner.
#[tauri::command]
pub fn bt_link_status(state: State<'_, AppState>) -> Result<bt_link::BtLinkStatus, String> {
    Ok(bt_link::status(&state))
}
