//! CANLI 3D KARE KAYITLARI — DİYALOGSUZ yazım + listeleme + okuma.
//!
//! Neden: kare kaydı native kaydetme diyaloğuyla yazılıyordu ve diyalog
//! kapatıldığında/iptal edildiğinde kayıt kayboluyordu; yazılan dosyayı geri
//! yükleyip TEKRAR OYNATAN bir yol da yoktu (operatör: "oluşan görüntüleri
//! kaydedelim ve tekrar oynatmalıyız, var olan çalışmıyor"). Artık dosya
//! `<veri kökü>/live-frames/kare-<YYYYMMDD-HHMMSS-mmm>.json` altına DOĞRUDAN
//! yazılır, liste buradan okunur ve seçilen dosya panele metin olarak döner.
//!
//! Klasör/ad kuralı TEK yerde (`frames_dir` · `stamp`); panel `%APPDATA%`
//! tahmini kurmaz. Yükleme SINIRI vardır (32 MB): sınırdan büyük dosya
//! kırpılmaz, REDDEDİLİR — kırpılmış kare listesi "kayıt bu kadarmış" derdi.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Veri kökü altındaki klasör adı.
pub const FRAMES_DIR: &str = "live-frames";

/// Dosya adı öneki.
pub const FRAMES_PREFIX: &str = "kare";

/// Panelin "son kare dosyaları" listesinde gösterilecek en fazla dosya.
/// SINIR BURADADIR: panel kendi kesme/sıralama kuralını yazmaz.
pub const RECENT_LIMIT: usize = 8;

/// Yükleme için en büyük dosya (32 MB) — aşan dosya reddedilir, kırpılmaz.
pub const FRAMES_READ_MAX_BYTES: u64 = 32 * 1024 * 1024;

/// Panelin beklediği gövde türü (`frameRecord.frameRecordPayload`).
pub const FRAMES_KIND: &str = "votex-live-frames";

fn unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Klasör yolu: `<veri kökü>/live-frames`.
pub fn frames_dir() -> Result<PathBuf, String> {
    let root = crate::app_identity::data_root()
        .ok_or_else(|| "Kare klasörü bulunamadı (APPDATA yok)".to_string())?;
    Ok(root.join(FRAMES_DIR))
}

/// Dosya adı damgası: `YYYYMMDD-HHMMSS-mmm` (UTC; milis sonek aynı saniyedeki
/// iki yazımı ayırır — üzerine yazıp kayıt kaybetme yok).
fn stamp() -> String {
    let ms = unix_ms();
    format!(
        "{}-{:03}",
        crate::session_record::stamp_from_secs(ms / 1000),
        ms % 1000
    )
}

/// İçerik kapısı: gövde kare kaydı olmalı ve EN AZ BİR kare taşımalı.
///
/// Boş/bozuk dosya yazmak "kaydettim" yanılgısı üretir; yazımdan ÖNCE reddedilir
/// ve sebep panelde görünür.
fn validate(content: &str) -> Result<(), String> {
    if content.trim().is_empty() {
        return Err("içerik boş — dosya yazılmadı".to_string());
    }
    let parsed: serde_json::Value = serde_json::from_str(content)
        .map_err(|e| format!("içerik JSON değil ({e}) — dosya yazılmadı"))?;
    if parsed.get("kind").and_then(|v| v.as_str()) != Some(FRAMES_KIND) {
        return Err("kare kaydı değil (kind) — dosya yazılmadı".to_string());
    }
    let frames = parsed
        .get("frames")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "kare listesi yok (frames) — dosya yazılmadı".to_string())?;
    if frames.is_empty() {
        return Err("kare listesi boş — dosya yazılmadı".to_string());
    }
    Ok(())
}

/// Yolu verilen klasöre yazar ve TAM yolu döner (testler bu kapıyı kullanır).
pub fn save_frames_in(dir: &Path, content: &str, stamp: &str) -> Result<String, String> {
    validate(content)?;
    fs::create_dir_all(dir).map_err(|e| format!("Kare klasörü açılamadı: {e}"))?;
    let path = dir.join(format!("{FRAMES_PREFIX}-{stamp}.json"));
    fs::write(&path, content.as_bytes()).map_err(|e| format!("Dosya yazma hatası: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

/// Varsayılan klasöre yazar; yazılan dosyanın TAM yolu döner.
pub fn save_frames(content: &str) -> Result<String, String> {
    let dir = frames_dir()?;
    save_frames_in(&dir, content, &stamp())
}

/// Listede gösterilen tek dosya.
#[derive(Debug, Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameEntry {
    pub path: String,
    pub file_name: String,
    pub bytes: u64,
    pub modified_ms: u64,
}

/// Kare klasörü + son dosyalar (yeniden eskiye).
#[derive(Debug, Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FramesLibrary {
    pub dir: String,
    pub exists: bool,
    pub count: u64,
    pub recent: Vec<FrameEntry>,
}

fn modified_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Klasörü tarar: `kare-*.json` dosyalarını sayar, en yenileri sıralar.
///
/// Klasör yoksa hata DEĞİLDİR: `exists: false` döner (ilk yazım oluşturur) —
/// panel "henüz oluşmadı" yazar, uydurma dosya adı basmaz.
pub fn scan_frames(dir: &Path) -> FramesLibrary {
    let mut library = FramesLibrary {
        dir: dir.display().to_string(),
        exists: dir.is_dir(),
        count: 0,
        recent: Vec::new(),
    };
    if !library.exists {
        return library;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return library;
    };
    let mut found: Vec<FrameEntry> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let is_json = path
            .extension()
            .map(|e| e.to_string_lossy().eq_ignore_ascii_case("json"))
            .unwrap_or(false);
        let prefixed = path
            .file_name()
            .map(|n| n.to_string_lossy().starts_with(FRAMES_PREFIX))
            .unwrap_or(false);
        // Yalnız BU modülün yazdığı dosyalar: aynı klasöre başka araç dosya
        // koyarsa listede "kare kaydı" gibi görünmesin.
        if !is_json || !prefixed {
            continue;
        }
        let meta = entry.metadata().ok();
        let bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let modified = meta.as_ref().map(modified_ms).unwrap_or(0);
        let file_name = path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        found.push(FrameEntry {
            path: path.display().to_string(),
            file_name,
            bytes,
            modified_ms: modified,
        });
    }
    library.count = found.len() as u64;
    // Yeniden eskiye; eşit zaman damgasında dosya adı sıralar (kararlı seçim).
    found.sort_by(|a, b| {
        b.modified_ms
            .cmp(&a.modified_ms)
            .then_with(|| b.file_name.cmp(&a.file_name))
    });
    found.truncate(RECENT_LIMIT);
    library.recent = found;
    library
}

/// Varsayılan klasörü tarar (`<veri kökü>/live-frames`).
pub fn library() -> Result<FramesLibrary, String> {
    Ok(scan_frames(&frames_dir()?))
}

/// Kare dosyasını metin olarak okur (panel çözümü `frameRecord.parseFrameRecord`).
///
/// Boyut sınırı AŞILIRSA hata döner: kırpılmış JSON çözülemez ve "bozuk kayıt"
/// diye okunurdu — sebep açık yazılır.
pub fn read_frames(path: &str) -> Result<String, String> {
    let file = Path::new(path);
    let meta = fs::metadata(file).map_err(|e| format!("Dosya okunamadı: {e}"))?;
    if meta.len() > FRAMES_READ_MAX_BYTES {
        return Err(format!(
            "kare dosyası çok büyük ({} MB > {} MB) — yüklenmedi",
            meta.len() / (1024 * 1024),
            FRAMES_READ_MAX_BYTES / (1024 * 1024)
        ));
    }
    fs::read_to_string(file).map_err(|e| format!("Dosya okunamadı: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        std::env::temp_dir().join(format!("votex-frames-{tag}-{}", unix_ms()))
    }

    const PAYLOAD: &str = r#"{"version":1,"kind":"votex-live-frames","intervalMs":1000,
        "frames":[{"t":1,"count":2,"points":[{"x":0,"y":0,"magnetic":10},{"x":1,"y":0,"magnetic":12}]}]}"#;

    #[test]
    fn kare_dosyasi_sabit_klasore_yazilir_ve_tam_yol_doner() {
        let dir = temp_dir("yaz");
        let path = save_frames_in(&dir, PAYLOAD, "20260101-000000-000").expect("yazılmalı");
        assert!(path.ends_with("kare-20260101-000000-000.json"), "{path}");
        assert_eq!(fs::read_to_string(&path).unwrap().trim(), PAYLOAD.trim());
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn bos_veya_kare_siz_icerik_yazilmaz() {
        let dir = temp_dir("ret");
        assert!(save_frames_in(&dir, "  ", "s").expect_err("boş").contains("içerik boş"));
        assert!(save_frames_in(&dir, "{değil", "s").expect_err("json").contains("JSON değil"));
        assert!(save_frames_in(&dir, r#"{"kind":"baska"}"#, "s")
            .expect_err("kind")
            .contains("kare kaydı değil"));
        assert!(save_frames_in(&dir, r#"{"kind":"votex-live-frames"}"#, "s")
            .expect_err("frames yok")
            .contains("kare listesi yok"));
        assert!(save_frames_in(&dir, r#"{"kind":"votex-live-frames","frames":[]}"#, "s")
            .expect_err("frames boş")
            .contains("kare listesi boş"));
        assert!(!dir.exists(), "hiçbir ret klasör açmamalı");
    }

    #[test]
    fn tarama_yalniz_kare_dosyalarini_listeler_ve_yeniden_eskiye_siralar() {
        let dir = temp_dir("tara");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("kare-20260101-000000-000.json"), PAYLOAD).unwrap();
        // Aynı klasördeki yabancı dosya listeye girmez.
        fs::write(dir.join("kimlik-pencereleri.json"), PAYLOAD).unwrap();
        fs::write(dir.join("not.txt"), "x").unwrap();
        let lib = scan_frames(&dir);
        assert_eq!(lib.count, 1);
        assert_eq!(lib.recent.len(), 1);
        assert!(lib.recent[0].file_name.starts_with("kare-"));
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn tarama_siniri_recent_limit() {
        let dir = temp_dir("limit");
        fs::create_dir_all(&dir).unwrap();
        for i in 0..(RECENT_LIMIT + 3) {
            let name = format!("kare-20260101-0000{:02}-000.json", i);
            fs::write(dir.join(name), PAYLOAD).unwrap();
        }
        let lib = scan_frames(&dir);
        assert_eq!(lib.count, (RECENT_LIMIT + 3) as u64, "sayaç tümünü sayar");
        assert_eq!(lib.recent.len(), RECENT_LIMIT, "liste sınırlı");
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn olmayan_klasor_hata_degildir() {
        let lib = scan_frames(&temp_dir("yok"));
        assert!(!lib.exists);
        assert_eq!(lib.count, 0);
        assert!(lib.recent.is_empty());
    }

    #[test]
    fn okuma_dosyayi_metin_dondurur_ve_yoksa_sebep_yazar() {
        let dir = temp_dir("oku");
        let path = save_frames_in(&dir, PAYLOAD, "20260101-000000-000").unwrap();
        assert!(read_frames(&path).unwrap().contains("votex-live-frames"));
        let err = read_frames(&dir.join("yok.json").to_string_lossy()).expect_err("yok");
        assert!(err.contains("Dosya okunamadı"), "{err}");
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn kare_klasoru_veri_koku_altinda() {
        if std::env::var_os("APPDATA").is_some() {
            let dir = frames_dir().expect("veri kökü var");
            assert!(dir.ends_with(FRAMES_DIR));
        }
    }
}
