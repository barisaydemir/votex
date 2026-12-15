//! #1 — Tarayıcı konumu izin kararı UYGULAMANIN elinde.
//!
//! Ölçüm (0.4.760) bu makinede WebView2'nin istem GÖSTERMEDEN sessizce izin
//! verdiğini ve panelin masaüstünde `prompt` görünce isteği hiç başlatmadığını
//! gösterdi. Bu modül kararı uygulamaya taşır:
//!
//! 1. WebView2 `PermissionRequested` olayı yakalanır (yalnız GEOLOCATION).
//! 2. `SetHandled(true)` ile tarayıcının KENDİ istemi bastırılır.
//! 3. `GetDeferral()` ile istek askıya alınır — karar verilene kadar istem
//!    beklemede kalır (sessiz izin/sessiz ret YOK).
//! 4. Arayüze `geo-permission-request` olayı yayılır; panel kendi istemini
//!    gösterir ve `respond_geo_permission` komutuyla yanıtlar.
//! 5. Yanıt `SetState` + `Complete` ile WebView2'ye yazılır.
//!
//! Karar mantığı saftır (`GeoDecision`, `is_geolocation_kind`, `should_expire`)
//! ve birim testleri COM gerektirmez; Windows'a özgü kısım `cfg(windows)`.

use std::sync::atomic::{AtomicU64, Ordering};

/// Arayüz → Rust olayı: uygulamanın kendi istemi açılır.
pub const GEO_PERMISSION_EVENT: &str = "geo-permission-request";
/// Rust → arayüz olayı: istek yanıtlandı (istem kapanır).
pub const GEO_PERMISSION_RESOLVED_EVENT: &str = "geo-permission-resolved";
/// Arayüz → Rust komutu: `{ id, allow }`.
pub const GEO_PERMISSION_COMMAND: &str = "respond_geo_permission";

/// WebView2 ABI değeri: `COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION`.
pub const PERMISSION_KIND_GEOLOCATION: i32 = 3;
/// WebView2 ABI değeri: `COREWEBVIEW2_PERMISSION_STATE_ALLOW`.
pub const PERMISSION_STATE_ALLOW: i32 = 1;
/// WebView2 ABI değeri: `COREWEBVIEW2_PERMISSION_STATE_DENY`.
pub const PERMISSION_STATE_DENY: i32 = 2;

/// Yanıtsız istek bu süreden sonra DENY ile kapatılır — deferral sonsuza
/// kadar asılı kalmaz (panel kapansa da WebView2 isteği sallanmaz).
pub const GEO_PERMISSION_TTL_MS: u64 = 120_000;

/// Uygulamanın kararı — WebView2 durumuna TEK yerden çevrilir.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GeoDecision {
    Allow,
    Deny,
}

impl GeoDecision {
    /// Arayüzden gelen `allow` bayrağı → karar (varsayılan ret).
    pub fn from_reply(allow: bool) -> Self {
        if allow {
            Self::Allow
        } else {
            Self::Deny
        }
    }

    /// WebView2 `COREWEBVIEW2_PERMISSION_STATE` ABI değeri.
    pub fn state(self) -> i32 {
        match self {
            Self::Allow => PERMISSION_STATE_ALLOW,
            Self::Deny => PERMISSION_STATE_DENY,
        }
    }

    pub fn allowed(self) -> bool {
        matches!(self, Self::Allow)
    }
}

/// Yalnız tarayıcı konumu bizim kararımıza girer; mikrofon/kamera varsayılan
/// WebView2 davranışında kalır (kapsamı sessizce genişletme).
pub fn is_geolocation_kind(kind: i32) -> bool {
    kind == PERMISSION_KIND_GEOLOCATION
}

/// Yanıtsız istek eskidi mi? (TTL sınırı dahil.)
pub fn should_expire(age_ms: u64) -> bool {
    age_ms >= GEO_PERMISSION_TTL_MS
}

/// Arayüze yayılan istek gövdesi (camelCase alanlar).
#[derive(Clone, Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GeoPermissionRequest {
    pub id: u64,
    pub kind: i32,
}

/// Asılı izin istekleri — uygulama durumu olarak yönetilir.
#[derive(Default)]
pub struct GeoPermissionState {
    next_id: AtomicU64,
    #[cfg(windows)]
    pending: std::sync::Mutex<std::collections::HashMap<u64, win::PendingRequest>>,
}

impl GeoPermissionState {
    /// 1'den başlayan benzersiz kimlik (0 "yok" anlamına ayrılmıştır).
    pub fn next_id(&self) -> u64 {
        self.next_id.fetch_add(1, Ordering::Relaxed) + 1
    }
}

/// `respond_geo_permission` — panelin kendi isteminden gelen karar.
///
/// `Complete` WebView2'nin UI iş parçacığında çağrılmalıdır: bu yüzden
/// tamamlama `run_on_main_thread` ile kuyruğa verilir.
#[tauri::command]
pub fn respond_geo_permission(
    app: tauri::AppHandle,
    state: tauri::State<'_, GeoPermissionState>,
    id: u64,
    allow: bool,
) -> Result<bool, String> {
    #[cfg(windows)]
    {
        let pending = {
            let mut pending = state
                .pending
                .lock()
                .map_err(|_| "izin deposu kilitli".to_string())?;
            pending
                .remove(&id)
                .ok_or_else(|| "izin isteği yok (yanıtlanmış ya da süresi geçmiş)".to_string())?
        };
        let decision = GeoDecision::from_reply(allow);
        let emitter = app.clone();
        app.run_on_main_thread(move || {
            let _ = pending.complete(decision);
            let _ = tauri::Emitter::emit(
                &emitter,
                GEO_PERMISSION_RESOLVED_EVENT,
                serde_json::json!({ "id": id, "allow": decision.allowed() }),
            );
        })
        .map_err(|error| error.to_string())?;
        Ok(true)
    }
    #[cfg(not(windows))]
    {
        let _ = (app, state, id, allow);
        Err("izin köprüsü yalnız Windows/WebView2'de var".to_string())
    }
}

#[cfg(windows)]
mod win {
    use super::{
        is_geolocation_kind, should_expire, GeoDecision, GeoPermissionRequest, GeoPermissionState,
        GEO_PERMISSION_EVENT,
    };
    use std::time::Instant;
    use tauri::Manager;
    use webview2_com::Microsoft::Web::WebView2::Win32 as w2;
    use webview2_com::PermissionRequestedEventHandler;
    use windows_core::Interface;

    /// Askıya alınmış tek istek: WebView2 nesneleri + deferral.
    ///
    /// WebView2 olay nesneleri UI iş parçacığında yaşar; depoya UI
    /// iş parçacığında yazılır ve `run_on_main_thread` ile aynı iş
    /// parçacığında tamamlanır. `Send` yalnız deponun komut iş parçacığından
    /// taşınabilmesi için gereklidir.
    pub struct PendingRequest {
        args: w2::ICoreWebView2PermissionRequestedEventArgs,
        deferral: w2::ICoreWebView2Deferral,
        created: Instant,
    }

    unsafe impl Send for PendingRequest {}

    impl PendingRequest {
        pub fn age_ms(&self) -> u64 {
            self.created.elapsed().as_millis() as u64
        }

        /// Kararı WebView2'ye yaz ve isteği çöz.
        pub fn complete(self, decision: GeoDecision) -> windows_core::Result<()> {
            let state = match decision {
                GeoDecision::Allow => w2::COREWEBVIEW2_PERMISSION_STATE_ALLOW,
                GeoDecision::Deny => w2::COREWEBVIEW2_PERMISSION_STATE_DENY,
            };
            unsafe {
                self.args.SetState(state)?;
                self.deferral.Complete()?;
            }
            Ok(())
        }
    }

    /// `PermissionRequested` köprüsünü pencereye kur.
    ///
    /// Hata yutulmaz: konsola yazılır ve panel aynı oturumda sessiz izin
    /// göstermez (istek askıda kalır → zaman aşımı).
    pub fn install(app: &tauri::AppHandle, window: &tauri::WebviewWindow) {
        let handle = app.clone();
        let result = window.with_webview(move |platform| {
            let controller = platform.controller();
            let core = match unsafe { controller.CoreWebView2() } {
                Ok(core) => core,
                Err(error) => {
                    eprintln!("geo permission: CoreWebView2 alınamadı: {error}");
                    return;
                }
            };
            let emitter = handle.clone();
            let handler = PermissionRequestedEventHandler::create(Box::new(move |_sender, args| {
                let Some(args) = args else {
                    return Ok(());
                };
                let mut kind = w2::COREWEBVIEW2_PERMISSION_KIND(0);
                unsafe { args.PermissionKind(&mut kind)? };
                if !is_geolocation_kind(kind.0) {
                    // Diğer izinler WebView2'nin kendi yolunda kalır.
                    return Ok(());
                }
                // `Handled` yalnız EventArgs2'de var (WebView2 >= 1.0.1210);
                // runtime Edg/158 bunu destekler. Tarayıcı istemi ÇİZİLMEZ:
                // karar uygulamanın isteminde.
                let args2: w2::ICoreWebView2PermissionRequestedEventArgs2 = args.cast()?;
                unsafe { args2.SetHandled(true)? };
                let deferral = unsafe { args.GetDeferral()? };

                let state = emitter.state::<GeoPermissionState>();
                let id = state.next_id();
                let request = PendingRequest {
                    args: args.clone(),
                    deferral,
                    created: Instant::now(),
                };
                {
                    let Ok(mut pending) = state.pending.lock() else {
                        // Depo kilitliyse istek sessizce asılı kalmasın: reddet.
                        let _ = request.complete(GeoDecision::Deny);
                        return Ok(());
                    };
                    // Süresi geçen istekler DENY ile kapatılır (deferral sızmaz).
                    let expired: Vec<u64> = pending
                        .iter()
                        .filter(|(_, item)| should_expire(item.age_ms()))
                        .map(|(id, _)| *id)
                        .collect();
                    for old in expired {
                        if let Some(item) = pending.remove(&old) {
                            let _ = item.complete(GeoDecision::Deny);
                        }
                    }
                    pending.insert(id, request);
                }
                let _ = tauri::Emitter::emit(
                    &emitter,
                    GEO_PERMISSION_EVENT,
                    GeoPermissionRequest { id, kind: kind.0 },
                );
                Ok(())
            }));
            if let Err(error) =
                unsafe { core.add_PermissionRequested(&handler, std::ptr::null_mut()) }
            {
                eprintln!("geo permission: olay işleyicisi eklenemedi: {error}");
            }
        });
        if let Err(error) = result {
            eprintln!("geo permission: with_webview başarısız: {error}");
        }
    }
}

#[cfg(windows)]
pub use win::install;

/// Windows dışında derleme/ölçüm bozulmasın (uygulama Windows'a özgüdür).
#[cfg(not(windows))]
pub fn install(_app: &tauri::AppHandle, _window: &tauri::WebviewWindow) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn yalniz_geolocation_bizim_kararimiza_girer() {
        assert!(is_geolocation_kind(PERMISSION_KIND_GEOLOCATION));
        // Mikrofon (1), kamera (2), bildirim (4) kapsam DIŞI.
        for kind in [0, 1, 2, 4, 5, 9] {
            assert!(!is_geolocation_kind(kind), "kind {kind} kapsam dışı olmalı");
        }
    }

    #[test]
    fn karar_webview2_durumlarina_dogru_cevrilir() {
        assert_eq!(GeoDecision::from_reply(true), GeoDecision::Allow);
        assert_eq!(GeoDecision::from_reply(false), GeoDecision::Deny);
        assert_eq!(GeoDecision::Allow.state(), 1);
        assert_eq!(GeoDecision::Deny.state(), 2);
        // ABI sabitleri: ALLOW=1, DENY=2 (DEFAULT=0 asla yazılmaz).
        assert_eq!(PERMISSION_STATE_ALLOW, 1);
        assert_eq!(PERMISSION_STATE_DENY, 2);
    }

    #[test]
    fn allow_bayragi_kaybolmaz() {
        for allow in [true, false] {
            assert_eq!(GeoDecision::from_reply(allow).allowed(), allow);
        }
    }

    #[test]
    fn yanitsiz_istek_ttl_sonunda_eskir() {
        assert!(!should_expire(0));
        assert!(!should_expire(GEO_PERMISSION_TTL_MS - 1));
        assert!(should_expire(GEO_PERMISSION_TTL_MS));
        assert!(should_expire(GEO_PERMISSION_TTL_MS + 5_000));
    }

    #[test]
    fn kimlikler_tekil_ve_artiyor() {
        let state = GeoPermissionState::default();
        let first = state.next_id();
        let second = state.next_id();
        assert_eq!(first, 1, "0 'yok' için ayrılmıştır");
        assert!(second > first);
    }
}
