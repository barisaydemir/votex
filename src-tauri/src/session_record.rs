//! Oturum kaydı — gelen HAM BAYTLARI eksiksiz dosyaya akıtır.
//!
//! Neden gerekli: panelin ham dökümü 256 KB'lık halka tampondur; uzun taramada
//! başı kırpar. Operatörün "bu oturumda ne geldiyse hepsi elimde olsun" isteği
//! bu modülle karşılanır: baytlar geldiği ANDA diske yazılır (tampon yok), yani
//! uygulama çökse bile o ana kadarki veri dosyadadır.
//!
//! Biçim: `<kök>/recordings/cihaz-<taşıma>-<YYYYMMDD-HHMMSS-mmm>.bin` + aynı adlı
//! `.meta.json`. `.bin` TAM BAYT'tır (hex/metin dönüşümü yok, hizalama bozulmaz);
//! meta taşıma/port/baud/başlangıç-bitiş/bayt sayısı/`complete` alanlarını taşır.
//! Yazma hatası (disk dolu vb.) `last_error`a yazılır ve panel bunu görür —
//! sessizce kaybetmez.
//!
//! Zaman damgası UTC'dir; chrono bağımlılığı eklenmedi (sıralama/okunurluk için
//! yeterli, `archive.rs`teki yaklaşımla aynı sınır).

use crate::commands::AppState;
use serde::{Deserialize, Serialize};
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Kayıt klasörü (veri kökü altında).
pub const RECORD_DIR: &str = "recordings";

/// Kayıt dosyası uzantısı — ham bayt, dönüşüm yok.
pub const RECORD_EXT: &str = "bin";

/// Meta yan dosyası soneki.
pub const META_SUFFIX: &str = ".meta.json";

/// Kayıt künyesine yazılan ÇÖZÜM İZLERİ.
///
/// Neden: kayıt ham bayttır, sütun adı taşımaz. Oynatma cihaz kapalıyken
/// yapıldığı için alan eşlemesi ortamdan (bugünkü kayıtlı profilden) çözülüyordu;
/// eşleme sonradan değişince aynı kayıt HARİTASIZ açılıyordu (ölçüldü: 37 kayıtta
/// oynatmada harita çizen tek kayıt). Bu alanlar kayıt ANINDAKİ çözümü saklar ve
/// oynatmada İLK tercihtir; boşsa eski davranış aynen geçerlidir.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordCues {
    /// Alan eşlemesi (rol → akıştaki alan adı); `None` = kayıtta yok.
    pub field_roles: Option<serde_json::Value>,
    /// Koordinat birimi (`cm` / `mm` / `m`).
    pub unit: Option<String>,
    /// Oynatma çerçevesi (`{widthM, lengthM, square}`) — kayıt anındaki tercih.
    pub frame: Option<serde_json::Value>,
    /// Eşlemenin geldiği cihaz anahtarı (`ble:PROTON` gibi).
    pub mapping_key: Option<String>,
    /// KONUMLANDIRMA ÇIPALARI: `[{id, x, y}]` (radar sahne merkezine göre metre).
    /// Kayıt ham baytında çıpa yok; saha çıpaları buraya yazılırsa oynatma
    /// `anchorLocalizer` ile MUTLAK konum üretir. Boşsa manyetik göreli yol.
    pub anchors: Option<serde_json::Value>,
    /// Çıpa menzilleri: `[{anchorId, distanceM}]` veya `rssiDbm`.
    pub measurements: Option<serde_json::Value>,
}

impl RecordCues {
    /// Hiçbir iz yok mu (eski künyelerle aynı davranış).
    pub fn is_empty(&self) -> bool {
        self.field_roles.is_none()
            && self.unit.is_none()
            && self.frame.is_none()
            && self.mapping_key.is_none()
            && self.anchors.is_none()
            && self.measurements.is_none()
    }
}

/// Panelin okuduğu kayıt durumu.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordStatus {
    pub active: bool,
    pub path: Option<String>,
    pub meta_path: Option<String>,
    pub transport: Option<String>,
    pub port: Option<String>,
    pub baud: Option<u32>,
    pub bytes: u64,
    pub chunks: u64,
    pub started_ms: u64,
    pub stopped_ms: Option<u64>,
    pub last_error: Option<String>,
}

fn unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// 1970-01-01'den gün sayısı → (yıl, ay, gün). Howard Hinnant algoritması.
fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (if m <= 2 { y + 1 } else { y }, m as u32, d as u32)
}

fn parts(secs: u64) -> (i64, u32, u32, u32, u32, u32, u32) {
    let days = (secs / 86_400) as i64;
    let rem = secs % 86_400;
    let (y, mo, d) = civil_from_days(days);
    (
        y,
        mo,
        d,
        (rem / 3600) as u32,
        ((rem % 3600) / 60) as u32,
        (rem % 60) as u32,
        (secs % 1000) as u32,
    )
}

/// Dosya adı için `YYYYMMDD-HHMMSS` (UTC).
pub fn stamp_from_secs(secs: u64) -> String {
    let (y, mo, d, h, mi, s, _) = parts(secs);
    format!("{y:04}{mo:02}{d:02}-{h:02}{mi:02}{s:02}")
}

/// Meta için ISO-benzeri `YYYY-MM-DDTHH:MM:SSZ` (UTC).
pub fn iso_from_secs(secs: u64) -> String {
    let (y, mo, d, h, mi, s, _) = parts(secs);
    format!("{y:04}-{mo:02}-{d:02}T{h:02}:{mi:02}:{s:02}Z")
}

/// Dosya adında güvenli taşıma adı (`serial` / `ble` yoksa `device`).
fn transport_slug(transport: &str) -> String {
    let slug: String = transport
        .trim()
        .to_ascii_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    let slug = slug.trim_matches('-').to_string();
    if slug.is_empty() {
        "device".into()
    } else {
        slug
    }
}

/// Ham kayıt dosyasının yan künye yolu (`cihaz-….bin` → `cihaz-….meta.json`).
///
/// TEK kural: `start_in` bu adı yazar, arşiv iliştirmesi aynı adı okur.
pub fn meta_path_for(data: &Path) -> PathBuf {
    let stem = data
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default();
    let mut path = data.to_path_buf();
    path.set_file_name(format!("{stem}{META_SUFFIX}"));
    path
}

/// Varsayılan kayıt klasörü: `<veri kökü>/recordings`.
pub fn record_dir() -> Result<PathBuf, String> {
    let root = crate::app_identity::data_root()
        .ok_or_else(|| "Kayıt klasörü bulunamadı (APPDATA yok)".to_string())?;
    Ok(root.join(RECORD_DIR))
}

/// Kayıt klasöründeki TEK dosya (panelin son kayıt satırı).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingEntry {
    pub path: String,
    pub file_name: String,
    pub bytes: u64,
    /// Dosyanın son değişiklik zamanı (ms, epoch) — sıralama ve panel damgası.
    pub modified_ms: u64,
    /// Künyedeki `complete` (meta okunamazsa `None` — "tamam" denmez).
    pub complete: Option<bool>,
}

/// Panelin "son kayıtlar" listesinde gösterilecek en fazla kayıt.
///
/// SINIR BURADADIR: panel kendi kesme/sıralama kuralını yazmaz, Rust'ın
/// verdiği sırayı (yeniden eskiye) olduğu gibi basar.
pub const RECENT_LIMIT: usize = 8;

/// Kayıt klasörü + son kayıt — CANLI 3D ekranındaki tek satırın kaynağı.
///
/// Yol JS'de `%APPDATA%` tahminiyle kurulmaz: klasör Rust'ta (`record_dir`)
/// belirlenir, panel yalnız bu kaydı basar (ikinci bir yol kuralı yok).
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingLibrary {
    pub dir: String,
    pub exists: bool,
    /// Klasördeki `.bin` kayıt sayısı.
    pub count: u64,
    pub latest: Option<RecordingEntry>,
    /// En yeni kayıtlar (yeniden eskiye, en fazla `RECENT_LIMIT`) — CANLI 3D
    /// listesinin tek kaynağı. `latest` her zaman `recent[0]`dır.
    pub recent: Vec<RecordingEntry>,
}

fn modified_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Klasörü tarar: `.bin` dosyalarını sayar, en yenileri sıralar.
///
/// Klasör yoksa hata DEĞİLDİR: `exists: false` döner (ilk kayıt klasörü
/// oluşturur) — panel "henüz oluşmadı" yazar, uydurma dosya adı basmaz.
/// Sıra: son değişiklik zamanı (eşitlikte dosya adı) — `recent[0]` en yenidir.
pub fn scan_library(dir: &Path) -> RecordingLibrary {
    let mut library = RecordingLibrary {
        dir: dir.display().to_string(),
        exists: dir.is_dir(),
        count: 0,
        latest: None,
        recent: Vec::new(),
    };
    if !library.exists {
        return library;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return library;
    };
    let mut found: Vec<RecordingEntry> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let is_bin = path
            .extension()
            .map(|e| e.to_string_lossy().eq_ignore_ascii_case("bin"))
            .unwrap_or(false);
        if !is_bin {
            continue;
        }
        let meta = entry.metadata().ok();
        let bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let modified = meta.as_ref().map(modified_ms).unwrap_or(0);
        let file_name = path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        let complete = fs::read_to_string(meta_path_for(&path))
            .ok()
            .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
            .and_then(|v| v.get("complete").and_then(|c| c.as_bool()));
        found.push(RecordingEntry {
            path: path.display().to_string(),
            file_name,
            bytes,
            modified_ms: modified,
            complete,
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
    library.latest = found.first().cloned();
    library.recent = found;
    library
}

/// Klasörü varsayılan konumda tarar (`<veri kökü>/recordings`).
pub fn library() -> Result<RecordingLibrary, String> {
    Ok(scan_library(&record_dir()?))
}

/// Kayıt klasörünü dosya gezgininde açar ve yolunu döner.
///
/// Klasör YOKSA oluşturulmaz: panel satırı zaten "henüz oluşmadı" yazar ve
/// düğme pasiftir; düğmeye basmak boş bir klasör uydurmaz (ilk kayıt
/// oluşturur). Yol TEK kaynaktan (`record_dir`) gelir — panel kendi yolunu
/// kurmaz.
pub fn open_dir(dir: &Path) -> Result<String, String> {
    let display = dir.display().to_string();
    if !dir.is_dir() {
        return Err(format!("Kayıt klasörü henüz oluşmadı: {display}"));
    }
    if !cfg!(target_os = "windows") {
        return Err("Klasörü açma bu platformda desteklenmiyor".into());
    }
    std::process::Command::new("explorer")
        .arg(dir)
        .spawn()
        .map_err(|e| format!("Dosya gezgini açılamadı: {e}"))?;
    Ok(display)
}

/// Varsayılan kayıt klasörünü açar (komutun okuduğu yolun kendisi).
pub fn open_library() -> Result<String, String> {
    open_dir(&record_dir()?)
}

/// Açık bir oturum kaydı.
pub struct SessionRecorder {
    file: File,
    status: RecordStatus,
    /// Kayıt anındaki çözüm izleri (künyeye yazılır, oynatma okur).
    cues: RecordCues,
}

impl SessionRecorder {
    /// Kaydı verilen klasörde başlatır (testler klasörü doğrudan verir).
    pub fn start_in(
        dir: &Path,
        transport: &str,
        port: &str,
        baud: Option<u32>,
    ) -> Result<Self, String> {
        Self::start_in_with(dir, transport, port, baud, RecordCues::default())
    }

    /// Kaydı çözüm izleriyle başlatır (eşleme/birim/çerçeve künyeye yazılır).
    pub fn start_in_with(
        dir: &Path,
        transport: &str,
        port: &str,
        baud: Option<u32>,
        cues: RecordCues,
    ) -> Result<Self, String> {
        fs::create_dir_all(dir).map_err(|e| format!("Kayıt klasörü açılamadı: {e}"))?;
        let now = unix_ms();
        let stem = format!(
            "cihaz-{}-{}-{:03}",
            transport_slug(transport),
            stamp_from_secs(now / 1000),
            now % 1000
        );
        let path = dir.join(format!("{stem}.{RECORD_EXT}"));
        let file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&path)
            .map_err(|e| format!("Kayıt dosyası açılamadı ({}): {e}", path.display()))?;
        let meta_path = dir.join(format!("{stem}{META_SUFFIX}"));
        let mut recorder = Self {
            file,
            cues,
            status: RecordStatus {
                active: true,
                path: Some(path.display().to_string()),
                meta_path: Some(meta_path.display().to_string()),
                transport: Some(if transport.trim().is_empty() {
                    "device".into()
                } else {
                    transport.trim().to_string()
                }),
                port: if port.trim().is_empty() {
                    None
                } else {
                    Some(port.trim().to_string())
                },
                baud,
                bytes: 0,
                chunks: 0,
                started_ms: now,
                stopped_ms: None,
                last_error: None,
            },
        };
        recorder.write_meta(false)?;
        Ok(recorder)
    }

    /// Verilen klasörde (varsayılan `recordings`) kayıt başlatır.
    pub fn start(transport: &str, port: &str, baud: Option<u32>) -> Result<Self, String> {
        Self::start_in(&record_dir()?, transport, port, baud)
    }

    /// Varsayılan klasörde çözüm izleriyle başlatır (`link_record_start`).
    pub fn start_with(
        transport: &str,
        port: &str,
        baud: Option<u32>,
        cues: RecordCues,
    ) -> Result<Self, String> {
        Self::start_in_with(&record_dir()?, transport, port, baud, cues)
    }

    /// Gelen baytları ANINDA diske yazar (tampon yok → çökmede veri durur).
    pub fn append(&mut self, bytes: &[u8]) -> Result<(), String> {
        if bytes.is_empty() {
            return Ok(());
        }
        match self.file.write_all(bytes) {
            Ok(()) => {
                self.status.bytes += bytes.len() as u64;
                self.status.chunks += 1;
                Ok(())
            }
            Err(e) => {
                let msg = format!("Kayıt yazılamadı: {e}");
                self.status.last_error = Some(msg.clone());
                Err(msg)
            }
        }
    }

    /// Panelin okuyacağı anlık durum (kopya).
    pub fn snapshot(&self) -> RecordStatus {
        self.status.clone()
    }

    /// Kaydı kapatır, diske senkronlar ve son meta'yı yazar.
    pub fn stop(mut self) -> RecordStatus {
        let _ = self.file.flush();
        let _ = self.file.sync_data();
        self.status.active = false;
        self.status.stopped_ms = Some(unix_ms());
        let _ = self.write_meta(true);
        self.status
    }

    fn write_meta(&mut self, complete: bool) -> Result<(), String> {
        let Some(meta_path) = self.status.meta_path.clone() else {
            return Ok(());
        };
        let meta = serde_json::json!({
            "version": 1,
            "transport": self.status.transport,
            "port": self.status.port,
            "baud": self.status.baud,
            "startedAt": iso_from_secs(self.status.started_ms / 1000),
            "stoppedAt": self.status.stopped_ms.map(|ms| iso_from_secs(ms / 1000)),
            "bytes": self.status.bytes,
            "chunks": self.status.chunks,
            "complete": complete,
            "lastError": self.status.last_error,
            "dataFile": self.status.path,
            // ÇÖZÜM İZLERİ: oynatma bunları İLK tercih olarak okur (boşsa eski yol).
            "cues": serde_json::to_value(&self.cues).unwrap_or(serde_json::Value::Null),
        });
        let raw = serde_json::to_string_pretty(&meta).map_err(|e| format!("Meta yazılamadı: {e}"))?;
        fs::write(&meta_path, raw).map_err(|e| format!("Meta dosyası yazılamadı: {e}"))
    }
}

/// Açık kaydı kapatır ve son durumu döner (kayıt yoksa `None`).
pub fn stop(state: &AppState) -> Option<RecordStatus> {
    let recorder = {
        let mut guard = state.record.lock().unwrap_or_else(|e| e.into_inner());
        guard.take()
    };
    recorder.map(|r| r.stop())
}

/// Anlık kayıt durumu (kayıt yoksa `active: false`).
pub fn status(state: &AppState) -> RecordStatus {
    let guard = state.record.lock().unwrap_or_else(|e| e.into_inner());
    match guard.as_ref() {
        Some(r) => r.status.clone(),
        None => RecordStatus::default(),
    }
}

/// Gelen baytı açık kayda yazar; kayıt yoksa hiçbir şey yapmaz.
///
/// Hata SESSİZ kalmaz: durumdaki `last_error` panele yazılır (yazma başarısızsa
/// bayt sayacı ilerlemez, yani "kaydedildi" iddiası doğru kalır).
pub fn append(state: &AppState, bytes: &[u8]) {
    let mut guard = state.record.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(recorder) = guard.as_mut() {
        let _ = recorder.append(bytes);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zaman_damgasi_utc() {
        assert_eq!(stamp_from_secs(0), "19700101-000000");
        assert_eq!(stamp_from_secs(946_684_800), "20000101-000000");
        assert_eq!(iso_from_secs(946_684_800), "2000-01-01T00:00:00Z");
        // 2026-10-19 02:03:04 UTC
        assert_eq!(iso_from_secs(1_792_375_384), "2026-10-19T02:03:04Z");
    }

    #[test]
    fn tasima_adı_dosya_adına_uyar() {
        assert_eq!(transport_slug("serial"), "serial");
        assert_eq!(transport_slug(" BLE "), "ble");
        assert_eq!(transport_slug("a/b"), "a-b");
        assert_eq!(transport_slug("  "), "device");
    }

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "votex-record-{tag}-{}",
            unix_ms()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn ham_baytlar_eksiksiz_yazılır_ve_meta_tamamlanır() {
        let dir = temp_dir("exact");
        let mut rec = SessionRecorder::start_in(&dir, "serial", "COM5", Some(115_200)).unwrap();
        rec.append(&[1, 2, 3]).unwrap();
        rec.append(&[]).unwrap();
        rec.append(&[0xaa, 0x0a, 0xff]).unwrap();
        let path = PathBuf::from(rec.status.path.clone().unwrap());
        let before = rec.stop();
        assert!(!before.active);
        assert_eq!(before.bytes, 6);
        assert_eq!(before.chunks, 2);
        assert_eq!(fs::read(&path).unwrap(), vec![1, 2, 3, 0xaa, 0x0a, 0xff]);

        let meta: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(before.meta_path.clone().unwrap()).unwrap())
                .unwrap();
        assert_eq!(meta["complete"], true);
        assert_eq!(meta["bytes"], 6);
        assert_eq!(meta["transport"], "serial");
        assert_eq!(meta["port"], "COM5");
        assert_eq!(meta["baud"], 115_200);
        assert!(meta["stoppedAt"].as_str().is_some());
        assert_eq!(meta["dataFile"].as_str().unwrap(), path.display().to_string());
        // İz verilmeyen kayıtta da alan var ama boş (eski davranış korunur).
        assert_eq!(meta["cues"]["unit"], serde_json::Value::Null);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn cozum_izleri_kunyeye_yazilir() {
        let dir = temp_dir("cues");
        let cues = RecordCues {
            field_roles: Some(serde_json::json!({"x_pos": "#2", "y_pos": "#3"})),
            unit: Some("cm".to_string()),
            frame: Some(serde_json::json!({"widthM": 11.0, "lengthM": 6.3, "square": false})),
            mapping_key: Some("ble:PROTON".to_string()),
            anchors: Some(serde_json::json!([
                {"id": "A", "x": -2.0, "y": 0.0},
                {"id": "B", "x": 2.0, "y": 0.0},
            ])),
            measurements: Some(serde_json::json!([
                {"anchorId": "A", "distanceM": 3.5},
                {"anchorId": "B", "distanceM": 4.5},
            ])),
        };
        assert!(!cues.is_empty());
        let rec = SessionRecorder::start_in_with(&dir, "ble", "", None, cues.clone()).unwrap();
        let meta_path = rec.status.meta_path.clone().unwrap();
        rec.stop();
        let meta: serde_json::Value = serde_json::from_str(&fs::read_to_string(&meta_path).unwrap()).unwrap();
        assert_eq!(meta["cues"]["unit"], "cm");
        assert_eq!(meta["cues"]["mappingKey"], "ble:PROTON");
        assert_eq!(meta["cues"]["fieldRoles"]["x_pos"], "#2");
        assert_eq!(meta["cues"]["frame"]["widthM"], 11.0);
        assert_eq!(meta["cues"]["anchors"][0]["id"], "A");
        assert_eq!(meta["cues"]["measurements"][0]["distanceM"], 3.5);
        // Oynatma aynı alanları okuyabilir: serde turu kayıpsız.
        let read: RecordCues = serde_json::from_value(meta["cues"].clone()).unwrap();
        assert_eq!(read, cues);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn yazma_hatasi_saklanmaz() {
        let dir = temp_dir("err");
        let mut rec = SessionRecorder::start_in(&dir, "ble", "", None).unwrap();
        // Dosyayı kapatıp yazmayı dene: hata durumu kayda düşmeli.
        let path = PathBuf::from(rec.status.path.clone().unwrap());
        drop(std::mem::replace(&mut rec.file, File::open(&path).unwrap()));
        let err = rec.append(&[1, 2, 3]);
        assert!(err.is_err(), "kapalı dosyaya yazma hata dönmeli");
        assert!(rec.status.last_error.is_some());
        assert_eq!(rec.status.bytes, 0, "başarısız yazma sayılmaz");
        let status = rec.stop();
        assert_eq!(status.port, None, "boş port null yazılır");
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn yan_kunye_yolu_ayni_kurali_okur() {
        let dir = temp_dir("meta");
        let rec = SessionRecorder::start_in(&dir, "serial", "COM7", Some(9600)).unwrap();
        let data = PathBuf::from(rec.status.path.clone().unwrap());
        let meta = meta_path_for(&data);
        assert_eq!(meta.display().to_string(), rec.status.meta_path.clone().unwrap());
        assert!(meta.is_file(), "start_in künyeyi bu yola yazmalı");
        rec.stop();
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn kayit_klasoru_son_kaydi_ve_yolu_bulur() {
        let dir = temp_dir("library");
        fs::write(dir.join("cihaz-ble-20260101-000000-000.bin"), vec![0u8; 5]).unwrap();
        // Sıralama son değişiklik zamanına bağlı: iki yazma arasında bekle.
        std::thread::sleep(std::time::Duration::from_millis(25));
        let latest = dir.join("cihaz-serial-20260102-000000-000.bin");
        fs::write(&latest, vec![1u8; 10]).unwrap();
        fs::write(dir.join("notlar.txt"), b"x").unwrap();
        fs::write(meta_path_for(&latest), r#"{"complete":false}"#).unwrap();

        let lib = scan_library(&dir);
        assert_eq!(lib.dir, dir.display().to_string());
        assert!(lib.exists);
        assert_eq!(lib.count, 2, "yalnız .bin dosyaları sayılır");
        let entry = lib.latest.expect("son kayıt bulunmalı");
        assert_eq!(entry.file_name, "cihaz-serial-20260102-000000-000.bin");
        assert_eq!(entry.bytes, 10);
        assert_eq!(entry.complete, Some(false), "yarım kayıt tamam denmez");
        // Liste yeniden eskiye: en yeni başta, `latest` ile AYNI kayıt.
        assert_eq!(lib.recent.len(), 2, "iki kayıt listelenir");
        assert_eq!(lib.recent[0].file_name, entry.file_name);
        assert_eq!(lib.recent[1].file_name, "cihaz-ble-20260101-000000-000.bin");
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn son_kayit_listesi_yeniden_eskiye_ve_sinirli() {
        let dir = temp_dir("recent");
        let total = RECENT_LIMIT + 2;
        for i in 0..total {
            let path = dir.join(format!("cihaz-ble-20260101-0000{i:02}-000.bin"));
            fs::write(&path, vec![i as u8; 3]).unwrap();
            std::thread::sleep(std::time::Duration::from_millis(25));
        }
        let lib = scan_library(&dir);
        assert_eq!(lib.count, total as u64, "count TÜM kayıtları sayar");
        assert_eq!(lib.recent.len(), RECENT_LIMIT, "liste RECENT_LIMIT ile sınırlı");
        let newest = format!("cihaz-ble-20260101-0000{:02}-000.bin", total - 1);
        assert_eq!(lib.recent[0].file_name, newest, "en yeni başta");
        assert_eq!(lib.recent.last().map(|e| e.file_name.clone()),
            Some(format!("cihaz-ble-20260101-000002-000.bin")), "en eskiler kırpılır");
        assert_eq!(lib.latest.as_ref().map(|e| e.file_name.clone()), Some(newest));
        // Kırpma SİLME değildir: dosyaların hepsi klasörde durur.
        assert_eq!(fs::read_dir(&dir).unwrap().count(), total);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn kayit_klasoru_yoksa_hata_degil() {
        let dir = std::env::temp_dir().join(format!("votex-record-yok-{}", unix_ms()));
        let lib = scan_library(&dir);
        assert!(!lib.exists);
        assert_eq!(lib.count, 0);
        assert!(lib.latest.is_none());
    }

    #[test]
    fn olmayan_klasoru_acmak_olusturmaz_ve_sebebini_soyler() {
        let dir = std::env::temp_dir().join(format!("votex-record-ac-{}", unix_ms()));
        let err = open_dir(&dir).expect_err("olmayan klasör açılmamalı");
        assert!(err.contains("henüz oluşmadı"), "sebep yazılmalı: {err}");
        assert!(
            err.contains(&dir.display().to_string()),
            "hangi klasör olduğu yazılmalı: {err}"
        );
        assert!(!dir.exists(), "açma denemesi klasör oluşturmamalı");
    }

    #[test]
    fn record_dir_veri_koku_altinda() {
        let dir = record_dir();
        assert!(dir.is_ok() || std::env::var_os("APPDATA").is_none());
        if let Ok(d) = dir {
            assert!(d.ends_with(RECORD_DIR));
        }
    }
}
