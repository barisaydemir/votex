//! Cihaz bağlantısı Tauri komutları — port listesi, COM bağlantısı, durum, tercih.
//!
//! BLE komutları (`bt_*`) yerinde kalır; bu dosya SERİ PORT (COM/SPP) taşımasını
//! ve iki taşımanın ortak durumunu (`link_status`) verir. Tek bağlantı kuralı:
//! `link_connect` girişte açık oturumu (BLE dâhil) kapatır.

use super::AppState;
use crate::serial_link;
use tauri::{AppHandle, State};

/// İki taşımanın ortak durumu — panelin okuduğu tek satır.
#[derive(Debug, Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceLinkStatus {
    pub connected: bool,
    /// "ble" | "serial" (bağlı değilse `null`).
    pub transport: Option<String>,
    /// Seri port adı (BLE'de `null`).
    pub port: Option<String>,
    /// Seri hız (BLE'de `null`).
    pub baud: Option<u32>,
    /// BLE cihaz adı (seri taşımada `null` — uydurma ad yazılmaz).
    pub device_name: Option<String>,
    pub message_count: u64,
    pub byte_count: u64,
    pub last_error: Option<String>,
    /// Adım dökümü (seri bağlantıda `port` adımı): panel tek satırda basar.
    /// Yalnız bu çağrının yanıtında doludur — `link_status` anlık durumdur.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trace: Option<crate::bt_link::BtTrace>,
}

/// Sistemde görünen seri portları listeler (Bluetooth SPP portları önce).
#[tauri::command]
pub fn link_ports() -> Result<Vec<serial_link::PortInfo>, String> {
    serial_link::list_ports()
}

/// Portu kısa süre dinler ve KAPATIR (oturum kurmaz).
///
/// Sahada cihaz Bluetooth üzerinden SPP (COM) ile konuşur: doğru COM portu ve
/// baud'u, cihazın kendi programını açmadan seçmek için "bu port veri veriyor mu?"
/// sorusunun ölçülü yanıtı. Açık oturum varken port ikinci kez açılamaz.
#[tauri::command]
pub async fn link_probe(
    state: State<'_, AppState>,
    port_name: String,
    baud: u32,
    wait_ms: Option<u64>,
) -> Result<serial_link::ProbeResult, String> {
    let busy = state
        .bt_link
        .lock()
        .map(|guard| guard.is_some())
        .unwrap_or(false);
    if busy {
        return Err("Açık oturum var — portu denemeden önce 'Kes' ile bağlantıyı kapatın".to_string());
    }
    serial_link::probe(&port_name, baud, wait_ms.unwrap_or(2500))
}

/// TÜM seri portları yaygın hızlarla sırayla dener (tek çağrı, tek satır rapor).
///
/// Operatör "hangi COM / hangi baud?" sorusunu elle denemek zorunda kalmasın:
/// her kombinasyon kısa süre dinlenir ve ÖLÇÜLEN sonuç (bayt ya da açma hatası)
/// listelenir. Bloklayan iş `spawn_blocking`te koşar — tarama 20 sn'ye kadar
/// sürebilir ve zaman uyumsuz çalışma zamanını kilitlememeli.
#[tauri::command]
pub async fn link_scan_ports(
    state: State<'_, AppState>,
    bauds: Option<Vec<u32>>,
    wait_ms: Option<u64>,
) -> Result<serial_link::PortScanResult, String> {
    let busy = state
        .bt_link
        .lock()
        .map(|guard| guard.is_some())
        .unwrap_or(false);
    if busy {
        return Err("Açık oturum var — taramadan önce 'Kes' ile bağlantıyı kapatın".to_string());
    }
    let list = bauds.unwrap_or_else(|| serial_link::COMMON_BAUDS.to_vec());
    let wait = wait_ms.unwrap_or(serial_link::SCAN_WAIT_MS);
    tauri::async_runtime::spawn_blocking(move || {
        serial_link::scan_ports(&list, wait, serial_link::SCAN_BUDGET_MS)
    })
    .await
    .map_err(|e| format!("Tarama görevi düştü: {e}"))?
}

/// Seçilen seri porta bağlanır; gelen baytlar `bt-data` olayıyla akar.
#[tauri::command]
pub async fn link_connect(
    app: AppHandle,
    state: State<'_, AppState>,
    port_name: String,
    baud: u32,
) -> Result<DeviceLinkStatus, String> {
    // Tek bağlantı: açık oturum (BLE ya da başka port) önce kapatılır.
    crate::bt_link::disconnect(&state).await?;
    let started = std::time::Instant::now();
    let session = serial_link::connect(app, &port_name, baud)?;
    let open_ms = started.elapsed().as_millis() as u64;
    let opened_port = session.port_name.clone();
    let opened_baud = session.baud;
    {
        let mut guard = state
            .bt_link
            .lock()
            .map_err(|_| "Cihaz bağlantı kilidi bozuldu".to_string())?;
        *guard = Some(super::DeviceSession::Serial(session));
    }
    let mut status = link_status(state);
    // Seri taşımada tek ölçülebilir adım port açılışıdır; yine de aynı tek
    // satırda yazılır (BLE dökümüyle aynı biçim, panelde ikinci bir biçim yok).
    status.trace = Some(crate::bt_link::BtTrace {
        stages: vec![crate::bt_link::BtStage {
            id: "port".to_string(),
            ms: open_ms,
            ok: true,
            detail: Some(format!("{opened_port} · {opened_baud} baud")),
        }],
        total_ms: open_ms,
        error: None,
    });
    Ok(status)
}

/// Aktif oturumu (taşıma ne olursa olsun) kapatır.
#[tauri::command]
pub async fn link_disconnect(state: State<'_, AppState>) -> Result<DeviceLinkStatus, String> {
    crate::bt_link::disconnect(&state).await?;
    Ok(link_status(state))
}

/// Aktif oturumun anlık durumu (yoksa `connected: false`).
#[tauri::command]
pub fn link_status(state: State<'_, AppState>) -> DeviceLinkStatus {
    let guard = state.bt_link.lock().unwrap_or_else(|e| e.into_inner());
    match guard.as_ref() {
        Some(super::DeviceSession::Ble(s)) => DeviceLinkStatus {
            connected: true,
            transport: Some("ble".into()),
            port: None,
            baud: None,
            device_name: s.device_name.clone(),
            message_count: s.message_count.load(std::sync::atomic::Ordering::Relaxed),
            byte_count: 0,
            last_error: None,
            trace: None,
        },
        Some(super::DeviceSession::Serial(s)) => DeviceLinkStatus {
            connected: true,
            transport: Some("serial".into()),
            port: Some(s.port_name.clone()),
            baud: Some(s.baud),
            device_name: None,
            message_count: s.message_count.load(std::sync::atomic::Ordering::Relaxed),
            byte_count: s.byte_count.load(std::sync::atomic::Ordering::Relaxed),
            last_error: s
                .last_error
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .clone(),
            trace: None,
        },
        None => DeviceLinkStatus::default(),
    }
}

/// Cihazın ALAN EŞLEMESİNİ kaydeder (rol → akıştaki alan adı).
///
/// Rol kimlikleri sabittir (`ui/device/fieldRoles.js` ile aynı liste); bilinmeyen
/// rol sessizce yazılmaz. Boş eşleme kaydı SİLER ("eşlemeyi kaldır"). Alan adları
/// cihazdan geldiği gibi saklanır — Rust protokol adı bilmez, yalnız taşır.
/// Rol eşlemesini doğrular (saf — birim testli).
///
/// Bilinmeyen rol REDDEDİLİR (sessizce yutmak panele "kaydedildi" dedirtirdi),
/// boş alan atılır, alan adı kırpılır.
pub fn clean_field_roles(
    roles: std::collections::HashMap<String, String>,
) -> Result<std::collections::HashMap<String, String>, String> {
    // `b_mag`: tek kanallı |B| (üç eksen yerine tek büyüklük gönderen cihaz).
    // Liste `ui/device/fieldRoles.js` ile AYNI olmak zorunda — biri eksik kalırsa
    // panelde seçilen rol kaydedilirken "Bilinmeyen alan rolü" hatası verir.
    const ALLOWED: [&str; 16] = [
        "x_pos", "y_pos", "bx", "by", "bz", "b_mag", "value", "z_pos",
        "raw", "tilt_x", "tilt_y", "heading_x", "heading_y", "heading_z", "lidar", "constant",
    ];
    let mut clean = std::collections::HashMap::new();
    for (role, field) in roles {
        if !ALLOWED.contains(&role.as_str()) {
            return Err(format!("Bilinmeyen alan rolü: {role}"));
        }
        let field = field.trim();
        if field.is_empty() {
            continue;
        }
        clean.insert(role, field.to_string());
    }
    Ok(clean)
}

/// TANIM rolü serbest etiketlerini doğrular.
///
/// Yalnız `canonical: null` roller etiket taşır (`raw` · `tilt_x` … `constant`).
/// Etiket SÜTUN ADI DEĞİLDİR: veri hattına yazılmaz, yalnız operatörün okuduğu
/// addır. Boş etiket atılır; bilinmeyen/veri hattı rolü REDDEDİLİR.
pub fn clean_role_labels(
    labels: std::collections::HashMap<String, String>,
) -> Result<std::collections::HashMap<String, String>, String> {
    const ALLOWED: [&str; 8] = [
        "raw", "tilt_x", "tilt_y", "heading_x", "heading_y", "heading_z", "lidar", "constant",
    ];
    const MAX_CHARS: usize = 48;
    let mut clean = std::collections::HashMap::new();
    for (role, label) in labels {
        if !ALLOWED.contains(&role.as_str()) {
            return Err(format!("Etiket taşıyamayan alan rolü: {role}"));
        }
        let label = label.trim();
        if label.is_empty() {
            continue;
        }
        clean.insert(role, label.chars().take(MAX_CHARS).collect());
    }
    Ok(clean)
}

#[tauri::command]
pub fn set_device_field_roles(
    device_key: String,
    roles: std::collections::HashMap<String, String>,
) -> Result<crate::app_settings::AppSettings, String> {
    let key = device_key.trim();
    if key.is_empty() {
        return Err("Cihaz anahtarı boş — eşleme kaydedilmedi".to_string());
    }
    let clean = clean_field_roles(roles)?;
    let mut s = crate::app_settings::load_settings();
    if clean.is_empty() {
        s.device_field_roles.remove(key);
    } else {
        s.device_field_roles.insert(key.to_string(), clean);
    }
    crate::app_settings::save_settings(&s)?;
    Ok(s)
}

/// Cihaz PROFİLİNİ doğrular (ad · roller · birim · alan ölçüsü).
///
/// Kurallar: bilinmeyen rol REDDEDİLİR (`clean_field_roles`), birim yalnız
/// `m|cm|mm|raw|boş` olabilir, geçersiz alan ölçüsü (0/negatif/sonsuz) `None`a
/// düşer — uydurma ölçü yazılmaz. Etiket ve birim kırpılır.
pub fn clean_device_profile(
    profile: crate::app_settings::DeviceProfile,
) -> Result<crate::app_settings::DeviceProfile, String> {
    let unit = profile.unit.trim().to_ascii_lowercase();
    if !["", "m", "cm", "mm", "raw"].contains(&unit.as_str()) {
        return Err(format!("Bilinmeyen koordinat birimi: {unit}"));
    }
    Ok(crate::app_settings::DeviceProfile {
        label: profile.label.trim().to_string(),
        roles: clean_field_roles(profile.roles)?,
        role_labels: clean_role_labels(profile.role_labels)?,
        unit,
        field_width_m: profile
            .field_width_m
            .filter(|v| v.is_finite() && *v > 0.0),
        field_length_m: profile
            .field_length_m
            .filter(|v| v.is_finite() && *v > 0.0),
        updated_at: profile.updated_at.trim().to_string(),
    })
}

/// Profil BOŞ mu? (rol/birim/alan/ad hiçbiri yok → kayıt silinir.)
pub fn device_profile_is_empty(profile: &crate::app_settings::DeviceProfile) -> bool {
    profile.label.is_empty()
        && profile.roles.is_empty()
        && profile.role_labels.is_empty()
        && profile.unit.is_empty()
        && profile.field_width_m.is_none()
        && profile.field_length_m.is_none()
}

/// Cihaz PROFİLİNİ kaydeder — eşleme + birim + alan ölçüsü TEK depo.
///
/// Boş profil kaydı SİLER ("profili kaldır"). Bilinmeyen rol/birim reddedilir;
/// geçersiz alan ölçüsü yazılmaz. Panel her eşleme/birim/alan değişiminde buraya
/// yazar, bağlanınca aynı kayıt geri uygulanır (ikinci bir depo yok).
#[tauri::command]
pub fn set_device_profile(
    device_key: String,
    profile: crate::app_settings::DeviceProfile,
) -> Result<crate::app_settings::AppSettings, String> {
    let key = device_key.trim();
    if key.is_empty() {
        return Err("Cihaz anahtarı boş — profil kaydedilmedi".to_string());
    }
    let clean = clean_device_profile(profile)?;
    let mut s = crate::app_settings::load_settings();
    if device_profile_is_empty(&clean) {
        s.device_profiles.remove(key);
    } else {
        s.device_profiles.insert(key.to_string(), clean);
    }
    crate::app_settings::save_settings(&s)?;
    Ok(s)
}

/// OTURUM KAYDINI başlatır: gelen ham baytlar eksiksiz dosyaya yazılır.
///
/// Tek kayıt kuralı: açık kayıt önce kapatılır (iki dosyaya paralel yazmak
/// baytları ikiye bölerdi). Dosya adı ve klasör Rust tarafında belirlenir
/// (`recordings/cihaz-<taşıma>-<zaman>.bin`); panel yolu yazar.
#[tauri::command]
pub fn link_record_start(
    state: State<'_, AppState>,
    transport: String,
    port: String,
    baud: Option<u32>,
    // ÇÖZÜM İZLERİ (opsiyonel): panel kayıt anındaki eşleme/birim/çerçeveyi
    // verir; künyeye yazılır ve oynatma bunu İLK tercih olarak okur.
    field_roles: Option<serde_json::Value>,
    unit: Option<String>,
    frame: Option<serde_json::Value>,
    mapping_key: Option<String>,
) -> Result<crate::session_record::RecordStatus, String> {
    let _ = crate::session_record::stop(&state);
    let cues = crate::session_record::RecordCues {
        field_roles,
        unit,
        frame,
        mapping_key,
        // Çıpalar kayıt anında panelden gelmez; saha künyesine sonradan
        // yazılabilir ve oynatma okur.
        anchors: None,
        measurements: None,
    };
    let recorder = crate::session_record::SessionRecorder::start_with(&transport, &port, baud, cues)?;
    let status = recorder.snapshot();
    {
        let mut guard = state
            .record
            .lock()
            .map_err(|_| "Kayıt kilidi bozuldu".to_string())?;
        *guard = Some(recorder);
    }
    Ok(status)
}

/// OTURUM KAYDINI kapatır (meta dosyası `complete: true` ile yazılır).
#[tauri::command]
pub fn link_record_stop(state: State<'_, AppState>) -> crate::session_record::RecordStatus {
    crate::session_record::stop(&state).unwrap_or_default()
}

/// Açık kaydın anlık durumu (kayıt yoksa `active: false`).
#[tauri::command]
pub fn link_record_status(state: State<'_, AppState>) -> crate::session_record::RecordStatus {
    crate::session_record::status(&state)
}

/// Kayıt KLASÖRÜ + son kayıt dosyası (CANLI 3D ekranındaki yol satırı).
///
/// Klasör yolu TEK kaynaktan (`session_record::record_dir`) gelir; panel
/// `%APPDATA%` tahmini kurmaz. Klasör henüz yoksa hata değil `exists: false`
/// döner — ilk kayıt onu kendisi oluşturur.
#[tauri::command]
pub fn session_recording_library() -> Result<crate::session_record::RecordingLibrary, String> {
    crate::session_record::library()
}

/// Kaydı BAŞKA klasöre kopyalar (tablet → USB/ortak klasör aktarımı).
///
/// Tek dokunuşlu aktarım: kaynak `path`, hedef `dir` (kullanıcının seçtiği USB
/// klasörü). `.bin` ile birlikte aynı adı taşıyan `*meta.json` künyesi de
/// kopyalanır; kopya SONRASI boyut doğrulanır — yarım dosya "aktarıldı"
/// sayılmaz (0.4.554: tablette kayıt tutulup masaüstüne taşınıyor).
#[tauri::command]
pub fn session_recording_export(
    path: String,
    dir: String,
) -> Result<serde_json::Value, String> {
    let source = std::path::PathBuf::from(path.trim());
    if !source.is_file() {
        return Err(format!("kayıt bulunamadı: {}", source.display()));
    }
    let target_dir = std::path::PathBuf::from(dir.trim());
    if !target_dir.is_dir() {
        return Err(format!("hedef klasör yok: {}", target_dir.display()));
    }
    let Some(file_name) = source.file_name().map(|n| n.to_string_lossy().to_string()) else {
        return Err("dosya adı okunamadı".to_string());
    };
    let target = target_dir.join(&file_name);
    if target == source {
        return Err("kaynak ve hedef aynı — başka klasör seçin".to_string());
    }
    let bytes = std::fs::copy(&source, &target).map_err(|e| format!("kopyalama hatası: {e}"))?;
    let written = std::fs::metadata(&target).map(|m| m.len()).unwrap_or(0);
    if written != bytes {
        return Err(format!("kopya eksik: {written}/{bytes} bayt"));
    }

    // Yan dosyalar (künye + analiz notu) AYNI kökle gider: masaüstü kaydı kendi
    // çözümüyle açar, metrajı/analiz özetiyle birlikte taşınır.
    let mut meta: Option<String> = None;
    let mut analysis: Option<String> = None;
    let stem = source
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    if let Some(parent) = source.parent() {
        if let Ok(entries) = std::fs::read_dir(parent) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if !name.starts_with(&format!("{stem}.")) {
                    continue;
                }
                let is_meta = name.ends_with(crate::session_record::META_SUFFIX);
                let is_analysis = name.ends_with(crate::session_record::ANALYSIS_SUFFIX);
                if !is_meta && !is_analysis {
                    continue;
                }
                let dst = target_dir.join(&name);
                std::fs::copy(entry.path(), &dst)
                    .map_err(|e| format!("yan dosya kopyalanamadı ({name}): {e}"))?;
                if is_meta {
                    meta = Some(dst.to_string_lossy().to_string());
                } else {
                    analysis = Some(dst.to_string_lossy().to_string());
                }
            }
        }
    }

    Ok(serde_json::json!({
        "ok": true,
        "target": target.to_string_lossy(),
        "bytes": written,
        "meta": meta,
        "analysis": analysis,
    }))
}

/// Aktarım klasörü seçtirir (USB bellek / ortak klasör). İptal → `None`.
#[tauri::command]
pub fn pick_export_folder() -> Result<Option<String>, String> {
    Ok(rfd::FileDialog::new()
        .set_title("VOTEX Lite — aktarım klasörü (USB)")
        .pick_folder()
        .map(|p| p.to_string_lossy().to_string()))
}

/// Kayıt klasörünü dosya gezgininde açar ve yolu döner (CANLI 3D düğmesi).
///
/// Yol TEK kaynaktan (`session_record::record_dir`) gelir; panel kendi yolunu
/// kurmaz. Klasör henüz yoksa hata döner ve klasör OLUŞTURULMAZ.
#[tauri::command]
pub fn session_recording_open_folder() -> Result<String, String> {
    crate::session_record::open_library()
}

/// Kimlik testi ADIM PENCERELERİNİ diyalogsuz sabit klasöre yazar.
///
/// Neden diyalogsuz: native kaydetme diyaloğu kapatılınca ölçüm kayboluyordu
/// (1 m koşumunun dosyası diskte yoktu). Yol ve dosya adı TEK kaynaktan
/// (`identity_export`) gelir; panel yalnız dönen TAM yolu basar. İçerik en az bir
/// adım penceresi taşımıyorsa yazım reddedilir ve sebep döner.
#[tauri::command]
pub fn save_identity_windows(content: String) -> Result<String, String> {
    crate::identity_export::save_windows(&content)
}

/// Oynatma için okunacak en büyük kayıt boyutu (32 MB).
///
/// Sınır bilinçli: kayıt base64 olarak köprüden geçer ve sahne kurulurken
/// tamamı bellekte durur. Sınırdan büyük dosya KIRPILIR ve bu `truncated`
/// alanıyla söylenir — sessiz kırpma "kayıt bu kadarmış" yanılgısı üretirdi.
pub const RECORDING_READ_MAX_BYTES: usize = 32 * 1024 * 1024;

/// Okunan kaydın künyesi + ham baytları (base64).
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingBytes {
    pub path: String,
    pub file_name: String,
    /// Köprüden geçen bayt sayısı (`truncated` ise sınırdır).
    pub bytes: u64,
    /// Dosyanın diskteki toplam boyutu — kırpma varsa buradan okunur.
    pub total_bytes: u64,
    pub base64: String,
    pub truncated: bool,
    /// Kaydı yapan taşıma (`ble` / `serial`) — YAN KÜNYEDEN; künye yoksa `None`.
    ///
    /// Neden okunur: kayıt ham bayttır, sütun adı taşımaz. Oynatma cihaz bağlı
    /// değilken yapıldığı için alan eşlemesi `currentFieldRoles()`ten (canlı
    /// cihaz) DEĞİL, kaydın kendi taşıma/port kimliğinden çözülür (0.4.392).
    pub transport: Option<String>,
    /// Seri port (BLE kaydında `None`) — cihaz anahtarının (`serial:COM5`) parçası.
    pub port: Option<String>,
    /// ÇEKİM başlangıç/bitiş zamanı (UTC ISO). Başlangıç künyeden; bitiş
    /// künyeden, yoksa son `arrived_ms`, o da yoksa dosya mtime'ından türetilir.
    /// 3B saat bunları oynatma konumuna ölçekler; hiçbiri yoksa `None`.
    pub started_at: Option<String>,
    pub stopped_at: Option<String>,
    /// Bitişin KAYNAĞI: `meta` · `arrivals` · `mtime` · `None` (bitiş yok).
    /// Arayüz "bitiş: son alım" gibi etiketi buradan yazar — tahmin gizlenmez.
    pub stop_source: Option<String>,
    /// KAYIT KÜNYESİNDEKİ ÇÖZÜM İZLERİ (0.4.531): alan eşlemesi · birim ·
    /// çerçeve · eşleme anahtarı. Oynatma bunları İLK tercih olarak kullanır;
    /// eski kayıtlarda `None` → eski davranış (kayıtlı profillerden çözüm).
    pub field_roles: Option<serde_json::Value>,
    pub unit: Option<String>,
    pub frame: Option<serde_json::Value>,
    pub mapping_key: Option<String>,
    /// Kayıt künyesindeki çıpa koordinatları (varsa mutlak konum yolu).
    pub anchors: Option<serde_json::Value>,
    /// Çıpa menzilleri (`distanceM` veya `rssiDbm`).
    pub measurements: Option<serde_json::Value>,
}

/// Yan künyedeki taşıma/port + çözüm izleri (okunamıyorsa `None`; uydurulmaz).
fn meta_cues(
    path: &std::path::Path,
) -> (
    Option<String>,
    Option<String>,
    crate::session_record::RecordCues,
    Option<String>,
    Option<String>,
) {
    let empty = crate::session_record::RecordCues::default();
    let Ok(text) = std::fs::read_to_string(crate::session_record::meta_path_for(path)) else {
        return (None, None, empty, None, None);
    };
    let Ok(value) = serde_json::from_str::<serde_json::Value>(&text) else {
        return (None, None, empty, None, None);
    };
    let read = |key: &str| {
        value
            .get(key)
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    };
    // `cues` yoksa/bozuksa boş: eski künye "iz yok" demektir, uydurma yok.
    let cues = value
        .get("cues")
        .cloned()
        .and_then(|raw| serde_json::from_value::<crate::session_record::RecordCues>(raw).ok())
        .unwrap_or_default();
    (
        read("transport"),
        read("port"),
        cues,
        read("startedAt"),
        read("stoppedAt"),
    )
}

/// Kayıt dosyasının ilk `max_bytes` baytını okur (oynatma girdisi).
///
/// TEK okuma yolu: hem "son kayıt" hem diskten seçilen dosya buradan geçer;
/// JS tarafı ham baytları canlı akışla AYNI çözümleyiciye verir.
pub fn read_recording_capped(
    path: &std::path::Path,
    max_bytes: usize,
) -> Result<RecordingBytes, String> {
    use base64::{engine::general_purpose::STANDARD as B64, Engine};
    use std::io::Read;

    let meta = std::fs::metadata(path).map_err(|e| format!("Kayıt dosyası okunamadı: {e}"))?;
    if !meta.is_file() {
        return Err("Kayıt yolu bir dosya değil".to_string());
    }
    let limit = max_bytes.clamp(1, RECORDING_READ_MAX_BYTES);
    let file = std::fs::File::open(path).map_err(|e| format!("Kayıt dosyası açılamadı: {e}"))?;
    let mut data = Vec::new();
    file.take(limit as u64)
        .read_to_end(&mut data)
        .map_err(|e| format!("Kayıt okunamadı: {e}"))?;
    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let (transport, port, cues, started_at, stopped_at) = meta_cues(path);
    // BİTİŞ SIRASI ÖLÇÜMLE: son alım → künye → dosya mtime.
    //
    // Künye `stoppedAt` "durdur düğmesine basıldı" anıdır, verinin sonu değil:
    // gerçek arşivde 3 kayıtta son alımdan 1 852–11 521 s SONRA yazılmış (kayıt
    // saatlerce açık kaldı) — künye bitişi saati saatlerce yavaşlatıyordu.
    // Son alım damgası VERİYLE aynı yan dosyadan gelir ve verinin gerçek sonudur;
    // künye ancak alım dosyası yoksa, mtime en son çare olarak kullanılır.
    let meta_stop = stopped_at;
    let (stopped_at, stop_source) = if let Some(ms) =
        crate::session_record::last_arrival_ms(path)
    {
        (Some(crate::session_record::iso_from_secs(ms / 1000)), Some("arrivals".to_string()))
    } else if meta_stop.is_some() {
        (meta_stop, Some("meta".to_string()))
    } else if let Some(ms) = crate::session_record::file_modified_ms(path) {
        (Some(crate::session_record::iso_from_secs(ms / 1000)), Some("mtime".to_string()))
    } else {
        (None, None)
    };
    Ok(RecordingBytes {
        path: path.display().to_string(),
        file_name,
        bytes: data.len() as u64,
        total_bytes: meta.len(),
        base64: B64.encode(&data),
        truncated: (data.len() as u64) < meta.len(),
        transport,
        port,
        started_at,
        stopped_at,
        stop_source,
        field_roles: cues.field_roles,
        unit: cues.unit,
        frame: cues.frame,
        mapping_key: cues.mapping_key,
        anchors: cues.anchors,
        measurements: cues.measurements,
    })
}

/// Diskten bir oturum kaydı (`.bin`) seçtirir ve yolunu döner.
///
/// Dosyayı OKUMAZ: okuma `load_session_recording`ten geçer (tek yol), böylece
/// seçim ile okuma arasında ikinci bir boyut/kırpma kuralı doğmaz.
#[tauri::command]
pub fn pick_session_recording() -> Result<Option<String>, String> {
    let path = rfd::FileDialog::new()
        .set_title("Votex — Oturum kaydı seç")
        .set_file_name("")
        // YALNIZ oturum kaydı (.bin): operatör "kayıt aç"ta başka tür
        // görmesin (0.4.645 isteği).
        .add_filter("Oturum kaydı (.bin)", &["bin"])
        .pick_file();
    Ok(path.map(|p| p.display().to_string()))
}

/// Kayıt dosyasını okur (CANLI 3D oynatma girdisi).
#[tauri::command]
pub fn load_session_recording(
    path: String,
    max_bytes: Option<usize>,
) -> Result<RecordingBytes, String> {
    let text = path.trim();
    if text.is_empty() {
        return Err("Kayıt yolu boş".to_string());
    }
    read_recording_capped(
        std::path::Path::new(text),
        max_bytes.unwrap_or(RECORDING_READ_MAX_BYTES),
    )
}

/// KAYIT ANALİZ NOTUNU yazar: operatör metrajı + analiz özeti kaydın yanına.
///
/// Yol panelden gelir (`pick_session_recording` → `load_session_recording`),
/// yani aynı kayıt sonraki oturumda AYNI dosyadan aynı notu okur. Ham `.bin`
/// değişmez; yazım/doğrulama tek yerde (`session_record::write_analysis_note`).
#[tauri::command]
pub fn save_recording_analysis(
    path: String,
    note: crate::session_record::RecordingAnalysisNote,
) -> Result<serde_json::Value, String> {
    let data = std::path::PathBuf::from(path.trim());
    if path.trim().is_empty() {
        return Err("Kayıt yolu boş".to_string());
    }
    let written = crate::session_record::write_analysis_note(&data, note)?;
    Ok(serde_json::json!({
        "ok": true,
        "path": written.display().to_string(),
    }))
}

/// SAHA ETİKETİNİ kaydın yanına aynı kök adla yazar (`kayit.bin` →
/// `kayit.json`) ve yazılan TAM yolu döner.
///
/// Panel dosya adı/JSON kurmaz; doğrulama (pozitif Δh · şerit metre · AÇIK
/// nişan onayı) `session_record::write_record_label` içinde TEK yerde.
#[tauri::command]
pub fn save_recording_label(
    path: String,
    label: crate::session_record::RecordLabel,
) -> Result<String, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Kayıt yolu boş".to_string());
    }
    let data = std::path::PathBuf::from(trimmed);
    let written = crate::session_record::write_record_label(&data, label)?;
    Ok(written.display().to_string())
}

/// Kaydın yanındaki analiz notunu okur (yoksa `null`).
#[tauri::command]
pub fn load_recording_analysis(
    path: String,
) -> Result<Option<crate::session_record::RecordingAnalysisNote>, String> {
    let data = std::path::PathBuf::from(path.trim());
    if path.trim().is_empty() {
        return Err("Kayıt yolu boş".to_string());
    }
    crate::session_record::read_analysis_note(&data)
}

/// CANLI 3D'de bir bulgunun SAHA etiketini yazar (doğrulandı / reddedildi).
///
/// Depo ve doğrulama tek yerde (`field_labels`): aynı yer yeniden işaretlenirse
/// satır güncellenir, kopya üretilmez. Motor bu dosyayı OKUMAZ — etiket bir
/// saha notudur, tespit kuralı değil.
#[tauri::command]
pub fn save_field_label(
    label: crate::field_labels::FieldLabel,
) -> Result<crate::field_labels::FieldLabelSaved, String> {
    crate::field_labels::save_label(label)
}

/// Kaydedilmiş saha etiketleri (arayüz işaretleri buradan geri okur).
#[tauri::command]
pub fn field_labels() -> Vec<crate::field_labels::FieldLabel> {
    crate::field_labels::read_labels()
}

/// Saha etiketi ÖZETİ: dosya yolu + doğrulanan/reddedilen sayısı.
///
/// Sayım deponun sahibinde (`field_labels`) yapılır — arayüz listeyi kendisi
/// süzmez ("kaç doğrulandı" sorusunun tek cevabı olsun).
#[tauri::command]
pub fn field_label_summary() -> crate::field_labels::FieldLabelSummary {
    crate::field_labels::summary()
}

/// Cihaz bağlantısı tercihini kaydeder (taşıma · port · baud).
///
/// Yazıcı TEK yol: panel. Tanınmayan taşıma adı sessizce yazılmaz (kayıt
/// bozulursa panel varsayılana düşer).
#[tauri::command]
pub fn set_device_link_prefs(
    transport: String,
    port: String,
    baud: u32,
) -> Result<crate::app_settings::AppSettings, String> {
    let t = transport.trim().to_ascii_lowercase();
    let transport = match t.as_str() {
        "" | "ble" | "serial" => t,
        other => return Err(format!("Bilinmeyen taşıma: {other}")),
    };
    let baud = if baud == 0 {
        0
    } else {
        serial_link::parse_baud(&baud.to_string())?
    };
    let mut s = crate::app_settings::load_settings();
    s.link_transport = transport;
    s.link_port = port.trim().to_string();
    s.link_baud = baud;
    crate::app_settings::save_settings(&s)?;
    Ok(s)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    fn map(items: &[(&str, &str)]) -> HashMap<String, String> {
        items
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect()
    }

    #[test]
    fn rol_eslemesi_dogrulanir() {
        let clean = clean_field_roles(map(&[("bx", " x "), ("by", ""), ("value", "data")]))
            .expect("geçerli roller kabul edilmeli");
        assert_eq!(clean.get("bx").map(String::as_str), Some("x"));
        assert_eq!(clean.get("value").map(String::as_str), Some("data"));
        // `b_mag` (tek kanallı |B|) JS rol listesiyle aynı: kabul edilmeli.
        let single = clean_field_roles(map(&[("b_mag", "A1")]))
            .expect("tek kanallı sinyal rolü kabul edilmeli");
        assert_eq!(single.get("b_mag").map(String::as_str), Some("A1"));
        assert!(!clean.contains_key("by"), "boş alan yazılmaz");
    }

    #[test]
    fn bilinmeyen_rol_reddedilir() {
        let err = clean_field_roles(map(&[("tuhaf", "x")])).unwrap_err();
        assert!(err.contains("Bilinmeyen alan rolü"), "{err}");
    }

    #[test]
    fn tanim_rolleri_ve_serbest_etiket_kabul_edilir() {
        let roles = clean_field_roles(map(&[("raw", "#1"), ("lidar", "#10"), ("tilt_x", "#2")]))
            .expect("tanım rolleri kabul edilmeli");
        assert_eq!(roles.get("raw").map(String::as_str), Some("#1"));
        assert_eq!(roles.get("lidar").map(String::as_str), Some("#10"));

        let labels = clean_role_labels(map(&[("raw", "  Sağ alt sensör  "), ("constant", "")]))
            .expect("serbest etiket kabul edilmeli");
        assert_eq!(labels.get("raw").map(String::as_str), Some("Sağ alt sensör"));
        assert!(!labels.contains_key("constant"), "boş etiket yazılmaz");
    }

    #[test]
    fn veri_hatti_rolune_etiket_yazilamaz() {
        let err = clean_role_labels(map(&[("bx", "Manyetik")])).unwrap_err();
        assert!(err.contains("Etiket taşıyamayan"), "{err}");
    }

    #[test]
    fn bos_esleme_gecerlidir_kaydi_siler() {
        assert!(clean_field_roles(HashMap::new()).unwrap().is_empty());
        assert!(clean_field_roles(map(&[("bx", "  ")])).unwrap().is_empty());
    }

    fn profile(fields: &[(&str, &str)], unit: &str, w: Option<f32>, l: Option<f32>) -> crate::app_settings::DeviceProfile {
        crate::app_settings::DeviceProfile {
            label: "  Votex 12 kanallı  ".to_string(),
            roles: map(fields),
            role_labels: HashMap::new(),
            unit: unit.to_string(),
            field_width_m: w,
            field_length_m: l,
            updated_at: "2026-10-21T00:00:00Z".to_string(),
        }
    }

    #[test]
    fn profil_dogrulanir_ve_kirpilir() {
        let mut input = profile(
            &[("x_pos", " #2 "), ("y_pos", "#3"), ("bx", "#4"), ("by", "#5"), ("bz", "#6")],
            " CM ",
            Some(4.0),
            Some(3.0),
        );
        input.role_labels = map(&[("raw", " Ham kanal ")]);
        let clean = clean_device_profile(input)
        .expect("geçerli profil kabul edilmeli");
        assert_eq!(clean.label, "Votex 12 kanallı");
        assert_eq!(clean.unit, "cm");
        assert_eq!(clean.roles.get("x_pos").map(String::as_str), Some("#2"));
        assert_eq!(clean.role_labels.get("raw").map(String::as_str), Some("Ham kanal"));
        assert_eq!(clean.field_width_m, Some(4.0));
        assert_eq!(clean.field_length_m, Some(3.0));
        // Panel profili JSON olarak kaydedip yeniden yükler: camelCase alan
        // adı (`roleLabels`) ve serbest etiket korunmalı.
        let json = serde_json::to_string(&clean).expect("profil JSON'a yazılmalı");
        assert!(json.contains("\"roleLabels\""), "{json}");
        let loaded: crate::app_settings::DeviceProfile =
            serde_json::from_str(&json).expect("profil JSON'dan okunmalı");
        assert_eq!(loaded.role_labels.get("raw").map(String::as_str), Some("Ham kanal"));
    }

    #[test]
    fn bilinmeyen_birim_reddedilir() {
        let err = clean_device_profile(profile(&[("bx", "#4")], "furlong", None, None))
            .unwrap_err();
        assert!(err.contains("Bilinmeyen koordinat birimi"), "{err}");
    }

    #[test]
    fn gecersiz_alan_olcusu_yazilmaz() {
        let clean = clean_device_profile(profile(
            &[("bx", "#4")],
            "m",
            Some(0.0),
            Some(-2.0),
        ))
        .expect("profil kabul edilmeli");
        assert_eq!(clean.field_width_m, None, "0 m ölçü değildir");
        assert_eq!(clean.field_length_m, None, "negatif ölçü değildir");
    }

    #[test]
    fn bos_profil_kaydi_siler() {
        let empty = crate::app_settings::DeviceProfile::default();
        assert!(device_profile_is_empty(&empty));
        let mut labels_only = crate::app_settings::DeviceProfile::default();
        labels_only.role_labels = map(&[("raw", "Özel kanal")]);
        assert!(!device_profile_is_empty(&labels_only), "etiket tek başına da kayıttır");
        assert!(!device_profile_is_empty(&profile(&[("bx", "#4")], "", None, None)));
    }

    #[test]
    fn kayit_kirpilmadan_okunur() {
        use base64::{engine::general_purpose::STANDARD as B64, Engine};
        let dir = std::env::temp_dir().join(format!("votex-live-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("kayit.bin");
        let content = b"{\"x\":1}\n";
        std::fs::write(&path, content).unwrap();
        let read = read_recording_capped(&path, 4096).expect("kayıt okunmalı");
        assert_eq!(read.bytes, content.len() as u64);
        assert_eq!(read.total_bytes, content.len() as u64);
        assert!(!read.truncated);
        assert_eq!(B64.decode(&read.base64).unwrap(), content);
        assert_eq!(read.file_name, "kayit.bin");
        assert_eq!(read.transport, None, "künye yok → taşıma uydurulmaz");
        assert_eq!(read.port, None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn kayit_yan_kunyesindeki_tasima_ve_port_okunur() {
        let dir = std::env::temp_dir().join(format!("votex-live-meta-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("cihaz-serial-1.bin");
        std::fs::write(&path, b"1,2,3\r\n").unwrap();
        let meta = crate::session_record::meta_path_for(&path);
        std::fs::write(
            &meta,
            r#"{"transport":"serial","port":"COM5","complete":true,"startedAt":"2026-11-06T14:25:25Z","stoppedAt":"2026-11-06T14:41:02Z","cues":{"anchors":[{"id":"A","x":0,"y":0}],"measurements":[{"anchorId":"A","distanceM":4.2}]}}"#,
        )
        .unwrap();
        let read = read_recording_capped(&path, 4096).expect("kayıt okunmalı");
        assert_eq!(read.transport.as_deref(), Some("serial"));
        assert_eq!(read.port.as_deref(), Some("COM5"));
        assert_eq!(read.anchors.as_ref().unwrap()[0]["id"], "A");
        assert_eq!(read.measurements.as_ref().unwrap()[0]["distanceM"], 4.2);
        assert_eq!(read.started_at.as_deref(), Some("2026-11-06T14:25:25Z"));
        assert_eq!(read.stopped_at.as_deref(), Some("2026-11-06T14:41:02Z"));
        assert_eq!(read.stop_source.as_deref(), Some("meta"));

        // BLE künyesi: port null → None (boş dize kimlik sayılmaz).
        std::fs::write(&meta, r#"{"transport":"ble","port":null}"#).unwrap();
        let ble = read_recording_capped(&path, 4096).expect("kayıt okunmalı");
        assert_eq!(ble.transport.as_deref(), Some("ble"));
        assert_eq!(ble.port, None);

        // Bozuk künye: okuma ÇALIŞIR, taşıma iddia edilmez.
        std::fs::write(&meta, "{bozuk").unwrap();
        let bozuk = read_recording_capped(&path, 4096).expect("kayıt okunmalı");
        assert_eq!(bozuk.transport, None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn kapanmamis_kayitta_bitis_son_alimdan_turetilir() {
        let dir = std::env::temp_dir().join(format!("votex-live-stop-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("cihaz-ble-1.bin");
        std::fs::write(&path, b"1,2,3\r\n").unwrap();
        // Kapanmamış kayıt: künyede stoppedAt yok, ama alım yan dosyası var.
        let arrivals = crate::session_record::arrivals_path_for(&path);
        std::fs::write(
            &arrivals,
            "arrived_ms,offset,bytes\n1000,0,24\n61000,24,24\n61020,48,24\n",
        )
        .unwrap();
        let read = read_recording_capped(&path, 4096).expect("kayıt okunmalı");
        assert_eq!(read.started_at, None, "künye yok — başlangıç uydurulmaz");
        assert_eq!(read.stopped_at.as_deref(), Some("1970-01-01T00:01:01Z"));
        assert_eq!(read.stop_source.as_deref(), Some("arrivals"));

        // Alım dosyası da yoksa yalnız dosya zamanı kalır — kaynağı yazılır.
        std::fs::remove_file(&arrivals).unwrap();
        let mtime_only = read_recording_capped(&path, 4096).expect("kayıt okunmalı");
        assert_eq!(mtime_only.stop_source.as_deref(), Some("mtime"));
        assert!(mtime_only.stopped_at.is_some(), "mtime'dan bitiş yazılır");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn kayit_sinirda_kirpilir_ve_soylenir() {
        let dir = std::env::temp_dir().join(format!("votex-live-cap-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("buyuk.bin");
        std::fs::write(&path, vec![7u8; 100]).unwrap();
        let read = read_recording_capped(&path, 10).expect("kayıt okunmalı");
        assert_eq!(read.bytes, 10);
        assert_eq!(read.total_bytes, 100);
        assert!(read.truncated, "kırpma söylenir");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn olmayan_kayit_dosyasi_hata_doner() {
        let missing = std::env::temp_dir().join("votex-yok-bu-dosya.bin");
        assert!(read_recording_capped(&missing, 4096).is_err());
    }
}
