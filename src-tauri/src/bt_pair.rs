//! Windows PIN'li Bluetooth eşleştirmesi — cihaz listesi + `Pairing.Custom` yolu.
//!
//! Neden var: BLE taraması (`bt_link`) yalnız BLE reklamı yapan çevre birimlerini
//! görür; PIN'li **Classic/SPP** cihaz (ELIC V2 · PIN 1234) listede hiç
//! görünmüyordu ve btleplug 0.11'de PIN/pairing API'si yoktur.
//!
//! Ölçüm (2026-12-03, bu makine; WinRT PowerShell yolu):
//!   * `BluetoothDevice.GetDeviceSelector()` + `DeviceInformation.FindAllAsync`
//!     eşleşmemiş Classic cihazı listeledi (`ELIC V2` · `AssociationEndpoint` ·
//!     `IsPaired=false`).
//!   * AEP özelliği **bayat**: `GetDeviceSelectorFromPairingState($true)` aynı
//!     eşleşmemiş 4 cihazı döndürdü → gerçek durum `CreateFromIdAsync(id).
//!     Pairing.IsPaired`ten okunur.
//!   * `Pairing.CanPair` AEP cihazlarda **false** (4/4) → kapı olarak
//!     kullanılmaz; eşleştirme `Pairing.Custom.PairAsync(ProvidePin)` +
//!     `PairingRequested` olayında `AcceptWithPin(PIN)` ile koşar.
//!   * ELIC V2 PIN 1234 ile eşleşti (`IsPaired=true`), PnP'de
//!     `BTHENUM\DEV_201605067386` göründü ve SPP portları **COM3/COM4** doğdu.
//!
//! Katman kuralı: karar/ölçüm metni SAF fonksiyonlardadır (`normalise_pin`,
//! `reply_json`, `status_detail`, `outcome_from`) ve testle ölçülür; WinRT çağrısı
//! yalnız `run_script`tedir. PowerShell betiği İKİLİYE GÖMÜLÜDÜR
//! (`scripts/ble_pair_core.ps1`) — kurulumda ayrı dosya taşınmaz, projedeki
//! WinRT yolu (`scripts/ble_inventory.ps1`) ile aynı desen; yeni cargo
//! bağımlılığı yok.

use serde::{Deserialize, Serialize};

/// Operatörün bildirdiği varsayılan PIN (ELIC V2 · 1234); değiştirilebilir.
pub const DEFAULT_PIN: &str = "1234";
/// PIN'in en az/çok hane sayısı (BT PIN'leri 4–16 hane).
pub const PIN_MIN_DIGITS: usize = 4;
pub const PIN_MAX_DIGITS: usize = 16;
/// İkilinin içine gömülen WinRT betiği (ayrı dosya taşınmaz).
pub const PAIR_SCRIPT: &str = include_str!("../../scripts/ble_pair_core.ps1");
/// Yanıt öneki — TEK biçim (`scripts/ble_pair_core.ps1` ile aynı).
pub const REPLY_PREFIX: &str = "SONUC_JSON=";

/// Listelenen bir cihaz — `paired` ÖLÇÜLEN durumdur (`null` = okunamadı).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairDevice {
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub paired: Option<bool>,
    #[serde(default)]
    pub kind: Option<String>,
}

/// `bt_pair_list` çıktısı: cihazlar + (varsa) hata + ölçülen süre.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairListResult {
    #[serde(default)]
    pub devices: Vec<PairDevice>,
    #[serde(default)]
    pub error: Option<String>,
    #[serde(default)]
    pub ms: u64,
}

/// `bt_pair_device` çıktısı: eşleştirme sonucu.
///
/// `paired` sonrası YENİDEN okunan durumdur (`CreateFromIdAsync`), `status`
/// WinRT `DevicePairingResultStatus` adıdır, `detail` o adın Türkçe karşılığıdır.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairOutcome {
    pub paired: bool,
    #[serde(default)]
    pub paired_before: bool,
    pub attempted: bool,
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub detail: String,
    #[serde(default)]
    pub events: Vec<String>,
    #[serde(default)]
    pub error: Option<String>,
    #[serde(default)]
    pub ms: u64,
}

/// PIN metnini doğrular — boş girdi BİLDİRİLMİŞ varsayılana düşer (1234).
///
/// Sessiz varsayılan yalnız operatörün bildirdiği değer içindir (`DEFAULT_PIN`);
/// bozuk girdi hata döner (uydurma PIN üretilmez).
pub fn normalise_pin(text: &str) -> Result<String, String> {
    let pin = text.trim();
    let pin = if pin.is_empty() { DEFAULT_PIN } else { pin };
    if !pin.chars().all(|c| c.is_ascii_digit()) {
        return Err(format!("PIN yalnız rakam olmalı: '{pin}'"));
    }
    if pin.len() < PIN_MIN_DIGITS || pin.len() > PIN_MAX_DIGITS {
        return Err(format!(
            "PIN {PIN_MIN_DIGITS}–{PIN_MAX_DIGITS} haneli olmalı: {pin}"
        ));
    }
    Ok(pin.to_string())
}

/// PowerShell çıktısındaki `SONUC_JSON=` satırını JSON'a çevirir (SAF, testli).
///
/// Satır yoksa hata döner — "eşleşti" iddiası üretilmez.
pub fn reply_json(stdout: &str) -> Result<serde_json::Value, String> {
    for line in stdout.lines() {
        let line = line.trim();
        if let Some(rest) = line.strip_prefix(REPLY_PREFIX) {
            let text = rest.trim();
            if text.is_empty() {
                continue;
            }
            return serde_json::from_str(text)
                .map_err(|e| format!("Eşleştirme yanıtı okunamadı: {e}"));
        }
    }
    Err("Eşleştirme yanıtı yok — WinRT PowerShell yolu çalışmadı".to_string())
}

/// WinRT `DevicePairingResultStatus` adını Türkçe yola çevirir (SAF, testli).
///
/// Bilinmeyen ad UYDURULMAZ: ad olduğu gibi yazılır ("durum bilinmiyor: X").
pub fn status_detail(status: &str) -> String {
    let detail = match status.trim() {
        "Paired" => "eşleşti",
        "AlreadyPaired" => "zaten eşleşmiş",
        "NotReadyToPair" => "cihaz eşleştirmeye hazır değil — cihazı kapatıp açın",
        "NotPaired" => "eşleşme kurulmadı — cihaz reddetti",
        "ConnectionRejected" => "cihaz bağlantıyı reddetti",
        "TooManyConnections" => "cihaz çok bağlantı taşıyor — diğer cihazlardan ayırın",
        "AuthenticationTimeout" => "PIN zaman aşımı — cihaz süre içinde yanıt vermedi",
        "AuthenticationFailure" => "PIN yanlış / kimlik doğrulama başarısız — PIN'i kontrol edin",
        "InvalidCeremonyData" => "eşleştirme verisi geçersiz",
        "OperationAlreadyInProgress" => "başka bir eşleştirme sürüyor — bitmesini bekleyin",
        "RequiredHandlerNotRegistered" => "eşleştirme isteği işleyicisi kurulamadı",
        "RejectedByHandler" => "eşleştirme reddedildi",
        "RemoteDeviceHasAssociation" => "cihaz başka bir cihaza bağlı — önce oradan ayırın",
        "Failed" => "eşleştirme başarısız",
        "" => "eşleştirme durumu bildirilmedi",
        other => return format!("eşleştirme durumu bilinmiyor: {other}"),
    };
    detail.to_string()
}

/// Betiğin JSON yanıtını `PairOutcome`a çevirir (SAF, testli).
///
/// Hata metni varsa `detail` boş kalır: panel hatayı yazar, sahte sebep yazılmaz.
pub fn outcome_from(raw: serde_json::Value, ms: u64) -> PairOutcome {
    let text = |key: &str| -> Option<String> {
        raw.get(key)
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
    };
    let paired = raw
        .get("paired")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let paired_before = raw
        .get("pairedBefore")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let attempted = raw
        .get("attempted")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let status = text("status").unwrap_or_default();
    let error = text("error");
    let detail = if error.is_some() {
        String::new()
    } else {
        status_detail(&status)
    };
    let events = raw
        .get("events")
        .and_then(|v| v.as_array())
        .map(|list| {
            list.iter()
                .filter_map(|v| v.as_str())
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    PairOutcome {
        paired,
        paired_before,
        attempted,
        id: text("id"),
        name: text("name"),
        status,
        detail,
        events,
        error,
        ms,
    }
}

/// Betiği geçici dosyaya yazar, PowerShell ile koşar ve stdout döner.
///
/// PowerShell çıkışı JSON taşımıyorsa hata döner (stderr'in son satırları
/// sebep olarak yazılır); başarı iddiası üretilmez.
#[cfg(windows)]
fn run_script(args: &[String]) -> Result<String, String> {
    use std::sync::atomic::{AtomicU64, Ordering};
    static SEQ: AtomicU64 = AtomicU64::new(0);
    let seq = SEQ.fetch_add(1, Ordering::Relaxed);
    let path = std::env::temp_dir().join(format!(
        "votex-bt-pair-{}-{seq}.ps1",
        std::process::id()
    ));
    std::fs::write(&path, PAIR_SCRIPT)
        .map_err(|e| format!("Eşleştirme betiği yazılamadı: {e}"))?;
    let mut command = std::process::Command::new("powershell.exe");
    command
        .arg("-NoProfile")
        .arg("-ExecutionPolicy")
        .arg("Bypass")
        .arg("-File")
        .arg(&path);
    command.args(args);
    let output = command.output();
    let _ = std::fs::remove_file(&path);
    let output = output.map_err(|e| format!("PowerShell çalıştırılamadı: {e}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    if reply_json(&stdout).is_ok() {
        return Ok(stdout);
    }
    let stderr = String::from_utf8_lossy(&output.stderr);
    let tail: Vec<&str> = stderr
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .rev()
        .take(3)
        .collect();
    Err(if tail.is_empty() {
        format!(
            "Eşleştirme yanıtı yok (PowerShell çıkış kodu {:?})",
            output.status.code()
        )
    } else {
        format!("Eşleştirme yolu: {}", tail.join(" · "))
    })
}

/// Eşleşmiş/eşleşmemiş Bluetooth cihazlarını listeler (Windows yolu).
#[cfg(windows)]
pub fn list() -> Result<PairListResult, String> {
    let started = std::time::Instant::now();
    let stdout = run_script(&["-Mode".to_string(), "list".to_string()])?;
    let raw = reply_json(&stdout)?;
    let mut result: PairListResult = serde_json::from_value(raw)
        .map_err(|e| format!("Cihaz listesi okunamadı: {e}"))?;
    result.ms = started.elapsed().as_millis() as u64;
    Ok(result)
}

/// Cihazı verilen PIN ile eşleştirir (Windows yolu; sistem durumu değişir).
#[cfg(windows)]
pub fn pair(device_id: &str, pin: &str) -> Result<PairOutcome, String> {
    let id = device_id.trim();
    if id.is_empty() {
        return Err("Cihaz seçilmedi — önce cihazları listeleyin".to_string());
    }
    let started = std::time::Instant::now();
    let stdout = run_script(&[
        "-Mode".to_string(),
        "pair".to_string(),
        "-Id".to_string(),
        id.to_string(),
        "-Pin".to_string(),
        pin.to_string(),
    ])?;
    let raw = reply_json(&stdout)?;
    Ok(outcome_from(raw, started.elapsed().as_millis() as u64))
}

/// Windows dışında WinRT eşleştirme yolu yoktur — yolu UYDURMA.
#[cfg(not(windows))]
pub fn list() -> Result<PairListResult, String> {
    Err("Eşleştirme yalnız Windows'ta — bu platformda WinRT DeviceInformation yok".to_string())
}

/// Windows dışında eşleştirme yolu yoktur — başarı iddiası üretilmez.
#[cfg(not(windows))]
pub fn pair(_device_id: &str, _pin: &str) -> Result<PairOutcome, String> {
    Err("Eşleştirme yalnız Windows'ta — bu platformda WinRT DeviceInformation yok".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pin_bos_girdide_bildirilmis_varsayilana_duser() {
        assert_eq!(normalise_pin("").unwrap(), DEFAULT_PIN);
        assert_eq!(normalise_pin("   ").unwrap(), DEFAULT_PIN);
        assert_eq!(normalise_pin(" 1234 ").unwrap(), "1234");
        assert_eq!(normalise_pin("000000").unwrap(), "000000");
    }

    #[test]
    fn pin_rakam_ve_hane_kapisi() {
        assert!(normalise_pin("abcd").is_err(), "harf PIN değildir");
        assert!(normalise_pin("12 34").is_err(), "boşluklu PIN reddedilir");
        assert!(normalise_pin("123").is_err(), "3 hane reddedilir");
        assert!(normalise_pin("12345678901234567").is_err(), "17 hane reddedilir");
        assert!(normalise_pin("1234567890123456").is_ok(), "16 hane kabul");
        assert_eq!(normalise_pin("9876").unwrap(), "9876");
    }

    #[test]
    fn yanit_satiri_gurultu_arasindan_okunur() {
        let stdout = "SECICI list\nLISTE = 2\nSONUC_JSON={\"devices\":[{\"id\":\"a\",\"name\":\"ELIC V2\",\"paired\":false}],\"error\":\"\",\"ms\":0}\n";
        let raw = reply_json(stdout).expect("yanıt bulunmalı");
        assert_eq!(raw["devices"][0]["name"], "ELIC V2");
        assert_eq!(raw["devices"][0]["paired"], serde_json::json!(false));
    }

    #[test]
    fn yanit_yoksa_hata_doner_ve_eslesme_iddiasi_yok() {
        assert!(reply_json("").is_err());
        assert!(reply_json("LISTE = 0\n").is_err());
        assert!(reply_json("SONUC_JSON=\n").is_err());
        assert!(reply_json("SONUC_JSON={bozuk}\n").is_err());
    }

    #[test]
    fn durum_adi_turkce_yola_cevrilir_ve_bilinmeyen_uydurulmaz() {
        assert_eq!(status_detail("Paired"), "eşleşti");
        assert_eq!(status_detail("AlreadyPaired"), "zaten eşleşmiş");
        assert!(status_detail("AuthenticationFailure").contains("PIN yanlış"));
        assert!(status_detail("AuthenticationTimeout").contains("zaman aşımı"));
        assert!(status_detail("NotReadyToPair").contains("kapatıp açın"));
        assert!(status_detail("RemoteDeviceHasAssociation").contains("başka bir cihaza bağlı"));
        assert_eq!(status_detail(""), "eşleştirme durumu bildirilmedi");
        let unknown = status_detail("BeklenmeyenDurum");
        assert!(unknown.contains("bilinmiyor"), "{unknown}");
        assert!(unknown.contains("BeklenmeyenDurum"), "ad olduğu gibi yazılmalı: {unknown}");
    }

    #[test]
    fn sonuc_yaniti_olcume_cevrilir() {
        let raw = serde_json::json!({
            "paired": true,
            "pairedBefore": false,
            "attempted": true,
            "id": "Bluetooth#Bluetoothb8:1e:a4:6a:d7:a4-20:16:05:06:73:86",
            "name": "ELIC V2",
            "status": "Paired",
            "events": ["ProvidePin"],
            "error": "",
            "ms": 0
        });
        let outcome = outcome_from(raw, 1234);
        assert!(outcome.paired);
        assert!(!outcome.paired_before);
        assert!(outcome.attempted);
        assert_eq!(outcome.name.as_deref(), Some("ELIC V2"));
        assert_eq!(outcome.status, "Paired");
        assert_eq!(outcome.detail, "eşleşti");
        assert_eq!(outcome.events, vec!["ProvidePin".to_string()]);
        assert!(outcome.error.is_none());
        assert_eq!(outcome.ms, 1234);
    }

    #[test]
    fn hata_varken_sahte_sebep_yazilmaz() {
        let raw = serde_json::json!({
            "paired": false,
            "attempted": false,
            "status": "",
            "error": "WinRT türleri yüklenemedi: x",
            "events": []
        });
        let outcome = outcome_from(raw, 12);
        assert!(!outcome.paired);
        assert!(outcome.detail.is_empty(), "hata varken sebep uydurulmaz");
        assert_eq!(outcome.error.as_deref(), Some("WinRT türleri yüklenemedi: x"));
    }

    #[test]
    fn gomulu_betik_gercek_yolu_tasir() {
        // İkilide gömülü betik eşleştirme yolunu taşımalı: `AcceptWithPin` +
        // `PairAsync` + `SONUC_JSON` (betik bozulursa test kırmızı yanar).
        assert!(PAIR_SCRIPT.contains("AcceptWithPin"));
        assert!(PAIR_SCRIPT.contains("PairAsync"));
        assert!(PAIR_SCRIPT.contains(REPLY_PREFIX));
        assert!(PAIR_SCRIPT.contains("FindAllAsync"));
        assert!(PAIR_SCRIPT.contains("CreateFromIdAsync"));
    }

    #[test]
    fn bos_cihaz_kimligi_reddedilir() {
        assert!(pair("", "1234").is_err());
        assert!(pair("   ", "1234").is_err());
    }

    /// OPT-IN ÖLÇÜM: gerçek WinRT yolunu (gömülü betik → PowerShell → JSON)
    /// baştan sona koşar. Makine/cihaz bağımlıdır → yalnız açıkça istenir:
    /// `VOTEX_BT_PAIR_AUDIT=1 cargo test --lib bt_pair -- --nocapture`.
    /// Ölçüldü (2026-12-03): `ELIC V2` listede (AssociationEndpoint).
    #[test]
    fn canli_yol_cihazi_listeler() {
        if std::env::var("VOTEX_BT_PAIR_AUDIT").ok().as_deref() != Some("1") {
            return;
        }
        let result = list().expect("WinRT liste yolu çalışmalı");
        let names: Vec<String> = result
            .devices
            .iter()
            .map(|d| d.name.clone().unwrap_or_default())
            .collect();
        println!("cihazlar: {names:?} · {} ms", result.ms);
        assert!(
            result.devices.iter().any(|d| d.name.as_deref() == Some("ELIC V2")),
            "saha cihazı listede olmalı: {names:?}"
        );
    }
}
