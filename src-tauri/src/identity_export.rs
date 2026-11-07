//! Kimlik testi adım pencereleri — DİYALOGSUZ yazım.
//!
//! Neden: pencereler native kaydetme diyaloğuyla yazılıyordu ve operatör diyaloğu
//! kapattığında/tamamlamadığında ölçüm kayboluyordu (1 m koşumunun dosyası diskte
//! bulunamadı, yani kalibrasyon girdisi hiç oluşmamıştı). Artık dosya
//! `<veri kökü>/identity/kimlik-pencereleri-<YYYYMMDD-HHMMSS-mmm>.json` altına
//! DOĞRUDAN yazılır ve panel TAM yolu basar; okuyan taraf
//! (`scripts/axisCalibration.mjs` · `scripts/positionCalibration.mjs`) aynı
//! biçimi okur.
//!
//! Klasör kuralı TEK yerde (`identity_dir`), tarih damgası da tek yerde
//! (`session_record::stamp_from_secs`) — panel `%APPDATA%` tahmini kurmaz.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Veri kökü altındaki klasör adı.
pub const IDENTITY_DIR: &str = "identity";

/// Dosya adı öneki.
pub const IDENTITY_PREFIX: &str = "kimlik-pencereleri";

fn unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Klasör yolu: `<veri kökü>/identity` (veri kökü `app_identity::data_root`).
pub fn identity_dir() -> Result<PathBuf, String> {
    let root = crate::app_identity::data_root()
        .ok_or_else(|| "Kimlik klasörü bulunamadı (APPDATA yok)".to_string())?;
    Ok(root.join(IDENTITY_DIR))
}

/// Dosya adı damgası: `YYYYMMDD-HHMMSS-mmm` (UTC; milis sonek aynı saniyedeki
/// iki yazımı ayırır — üzerine yazıp ölçüm kaybetme yok).
fn stamp() -> String {
    let ms = unix_ms();
    format!(
        "{}-{:03}",
        crate::session_record::stamp_from_secs(ms / 1000),
        ms % 1000
    )
}

/// İçerik kapısı: dosya en az bir adım penceresi taşımalı.
///
/// Boş/bozuk dosya yazmak kalibrasyon aracına okunamaz girdi bırakır; o yüzden
/// yazımdan ÖNCE reddedilir ve sebep panelde görünür.
fn validate(content: &str) -> Result<(), String> {
    if content.trim().is_empty() {
        return Err("içerik boş — dosya yazılmadı".to_string());
    }
    let parsed: serde_json::Value = serde_json::from_str(content)
        .map_err(|e| format!("içerik JSON değil ({e}) — dosya yazılmadı"))?;
    let steps = parsed
        .get("steps")
        .and_then(|value| value.as_object())
        .ok_or_else(|| "adım penceresi yok (steps) — dosya yazılmadı".to_string())?;
    if steps.is_empty() {
        return Err("adım penceresi boş — dosya yazılmadı".to_string());
    }
    Ok(())
}

/// Yolu verilen klasöre yazar ve TAM yolu döner (testler bu kapıyı kullanır).
pub fn save_windows_in(dir: &Path, content: &str, stamp: &str) -> Result<String, String> {
    validate(content)?;
    fs::create_dir_all(dir).map_err(|e| format!("Kimlik klasörü açılamadı: {e}"))?;
    let path = dir.join(format!("{IDENTITY_PREFIX}-{stamp}.json"));
    fs::write(&path, content.as_bytes()).map_err(|e| format!("Dosya yazma hatası: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

/// Varsayılan klasöre yazar; yazılan dosyanın TAM yolu döner.
pub fn save_windows(content: &str) -> Result<String, String> {
    let dir = identity_dir()?;
    save_windows_in(&dir, content, &stamp())
}

#[cfg(test)]
mod tests {
    use super::*;

    // `r##` bilinçli: içerikte `"#1"` var, `r#` ham dizesini erken kapatırdı.
    const PAYLOAD: &str =
        r##"{"version":1,"names":["#1","#2"],"steps":{"stance":[[1,2]]}}"##;

    fn temp_dir(tag: &str) -> PathBuf {
        std::env::temp_dir().join(format!("votex-identity-{tag}-{}", unix_ms()))
    }

    #[test]
    fn pencere_dosyasi_sabit_klasore_yazilir_ve_tam_yol_doner() {
        let dir = temp_dir("yaz");
        let path = save_windows_in(&dir, PAYLOAD, "20260101-000000-000").expect("yazılmalı");
        let expected = dir
            .join(format!("{IDENTITY_PREFIX}-20260101-000000-000.json"))
            .to_string_lossy()
            .to_string();
        assert_eq!(path, expected);
        assert_eq!(fs::read_to_string(&path).unwrap(), PAYLOAD, "içerik değişmemeli");
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn bos_icerik_yazilmaz_ve_klasor_olusturmaz() {
        let dir = temp_dir("bos");
        let err = save_windows_in(&dir, "   ", "20260101-000000-000").expect_err("boş reddedilir");
        assert!(err.contains("içerik boş"), "{err}");
        assert!(!dir.exists(), "reddedilen yazım klasör açmamalı");
    }

    #[test]
    fn bozuk_json_ve_adimsiz_icerik_reddedilir() {
        let dir = temp_dir("bozuk");
        let err = save_windows_in(&dir, "{değil", "20260101-000000-000").expect_err("JSON değil");
        assert!(err.contains("JSON değil"), "{err}");
        let err = save_windows_in(&dir, r#"{"version":1}"#, "20260101-000000-000")
            .expect_err("steps yok");
        assert!(err.contains("adım penceresi yok"), "{err}");
        let err = save_windows_in(&dir, r#"{"steps":{}}"#, "20260101-000000-000")
            .expect_err("steps boş");
        assert!(err.contains("adım penceresi boş"), "{err}");
        assert!(!dir.exists(), "hiçbir ret klasör açmamalı");
    }

    #[test]
    fn damga_milisli_ve_dosya_adi_onekli() {
        let stamp = stamp();
        assert_eq!(stamp.len(), "20260101-000000-000".len(), "damga biçimi: {stamp}");
        assert!(stamp.ends_with(&stamp[stamp.len() - 3..]));
        let dir = temp_dir("damga");
        let path = save_windows_in(&dir, PAYLOAD, &stamp).expect("yazılmalı");
        let name = Path::new(&path).file_name().unwrap().to_string_lossy().to_string();
        assert!(name.starts_with(&format!("{IDENTITY_PREFIX}-{stamp}")), "{name}");
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn kimlik_klasoru_veri_koku_altinda() {
        let dir = identity_dir();
        assert!(dir.is_ok() || std::env::var_os("APPDATA").is_none());
        if let Ok(d) = dir {
            assert!(d.ends_with(IDENTITY_DIR));
        }
    }
}
