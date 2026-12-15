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
use sha2::{Digest, Sha256};
use std::fs::{self, File, OpenOptions};
use std::io::{Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Kayıt klasörü (veri kökü altında).
pub const RECORD_DIR: &str = "recordings";

/// Kayıt dosyası uzantısı — ham bayt, dönüşüm yok.
pub const RECORD_EXT: &str = "bin";

/// Meta yan dosyası soneki.
pub const META_SUFFIX: &str = ".meta.json";

/// Alım zamanı yan dosyası soneki (her parçanın bilgisayar alım zamanı).
pub const ARRIVALS_SUFFIX: &str = ".arrivals.csv";

/// ÇÖZÜM OLAYLARI yan dosyası (eklemeli `jsonl`).
///
/// Neden var: künye (`meta.json`) her yakalama/damgada baştan yazılıyordu —
/// uzun taramada yüzlerce tam yazma demek. Olaylar artık buraya EKLENİR
/// (satır başına bir olay, yazma sonrası flush) ve künye yalnız aralıklı +
/// kapanışta tazelenir. Künye yarıda kalsa bile olaylar burada durur; okuyucu
/// ikisini birleştirir (`merge_cue_sidecar`).
pub const CUES_SUFFIX: &str = ".cues.jsonl";

/// Damganın "taze akış" sayılması için izin verilen en büyük veri yaşı (ms).
///
/// `ui/device/linkHealth.js`in "cihaz sessiz" eşiğiyle AYNI sayı: damga bu
/// süreden uzun sessizlikte basıldıysa `stale: true` yazılır — geçersiz damga
/// güvenilir damgadan ayrılır (analiz sessiz damgayı saymaz).
pub const STREAM_GAP_MS: u64 = 2_500;

/// Künyenin iki tam yazımı arasındaki en küçük aralık (ms) — debounce.
pub const META_WRITE_MIN_INTERVAL_MS: u64 = 2_000;

/// Tek satır için tutulan en büyük bayt (bozuk/satırsız akışta bellek şişmesin).
const MAX_LINE_BYTES: usize = 4096;

/// KAYIT ANALİZ NOTU soneki: kaydın yanında duran, panelin yazdığı analiz özeti.
///
/// Neden: operatörün girdiği metraj (en × boy) ve analiz sonucu yalnız ekranda
/// kalıyordu; aynı saha sonraki oturumda yeniden ölçülüyordu. Not, kaydın
/// kimliğine bağlıdır (dosya adı aynı kök) — küresel bir tercih değildir, bu
/// yüzden `uiMemory`den ayrı yaşar. Ham `.bin`e DOKUNULMAZ.
pub const ANALYSIS_SUFFIX: &str = ".analysis.json";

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
    /// BİLİNEN YÖN İŞARETLERİ: `[{atMs, headingDeg, note}]`.
    ///
    /// Kayıt akışında bağımsız bir yön referansı YOK (jiroskop/rotation vektörü
    /// taşınmıyor — `scripts/headingReferenceProbe.mjs` ile ölçüldü). Operatör
    /// cihazı bilinen bir yöne (yerdeki işaretli 0°/90°/180°/270° çizgisi)
    /// tutup "referans" derse bu satır künyeye yazılır; analiz, ekranda çizilen
    /// açıyı GERÇEK bilinen yönle karşılaştırır (el/montaj sapması dahil).
    pub headings: Option<serde_json::Value>,
    /// YAKALANAN OBJELER: `[{atMs, scanX, scanY, deviceX, deviceY, unit, label}]`.
    ///
    /// Operatör bir objeyi yakaladığında (tespit satırı `yakalandı …`) ZAMAN +
    /// objenin ÖLÇÜLMÜŞ tarama konumu + o andaki ÖLÇÜLMÜŞ cihaz konumu kayıt
    /// SÜRERKEN buraya yazılır. Böylece liste `.bin` ile birlikte taşınır:
    /// kayıt sonradan açıldığında "ne zaman, nerede, cihaz neredeydi" sorusu
    /// künyeden okunur — yeniden ölçüm ya da konum uydurma YOKTUR.
    ///
    /// 0.4.804–0.4.808 arası kayıtların künyesinde bu alan yok; serde
    /// `Option` alanı eksikse `None` okur (eski künye reddedilmez). OKUMA
    /// yolunun bu alanı TAŞIMAMASI gerçek hataydı (0.4.809'da düzeltildi:
    /// `RecordingBytes` alanı yoktu → diskteki yakalama listesi oynatmaya ve
    /// incelemeye hiç ulaşmıyordu).
    pub captures: Option<serde_json::Value>,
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
            && self.headings.is_none()
            && self.captures.is_none()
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
    /// OTURUM kimliği: aynı taramanın bölütleri TEK kimliği paylaşır.
    /// Bölüt dönüşünde değişmez — kütüphane gruplaması bunu okur.
    pub session_id: Option<String>,
    /// Bölüt sırası (1'den başlar) — dosya adı DEĞİL, künye alanı.
    pub segment_index: u32,
    /// Önceki bölütün `.bin` yolu (ilk bölütte `None`).
    pub previous_path: Option<String>,
    /// Bu bölüte önceki dosyadan TAŞINAN (satır sonu gelmemiş) bayt sayısı.
    pub carry_bytes: u64,
    /// Bu bölüt başlarken oturumda yazılmış satır sayısı (süreklilik).
    pub session_rows: u64,
    /// Bölütü kapatan bulgu (`link_record_rotate` ile yazılır) — yoksa `None`.
    pub trigger: Option<serde_json::Value>,
}

/// Bölüt başlangıç tohumu (`start_in_with_segment`).
///
/// Neden ayrı: bölüt dönüşünde dosya yeni ama OTURUM aynıdır — kimlik,
/// sıra, taşınan bayt ve kapanış bulgusu yeni yazıcıya buradan geçer.
#[derive(Debug, Clone, Default)]
pub struct SegmentSeed {
    pub session_id: Option<String>,
    pub segment_index: u32,
    pub previous_path: Option<String>,
    pub session_rows: u64,
    pub trigger: Option<serde_json::Value>,
    /// Satır sonu gelmemiş, yeni dosyanın BAŞINA yazılacak baytlar.
    pub carry: Vec<u8>,
    /// Taşınan baytların ALIM anı (ms) — boşluk sayacı sürekliliği.
    pub last_arrival_ms: Option<u64>,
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

/// Çözüm olayları yan dosyasının yolu (`cihaz-….bin` → `cihaz-….cues.jsonl`).
pub fn cues_path_for(data: &Path) -> PathBuf {
    let stem = data
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default();
    let mut path = data.to_path_buf();
    path.set_file_name(format!("{stem}{CUES_SUFFIX}"));
    path
}

/// Küçük yardımcı: bayt dizisi → küçük harfli hex (SHA-256 metni).
fn hex_bytes(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// EKLEMELİ ÇÖZÜM OLAYLARINI künyeye birleştirir (okuma yolu).
///
/// Neden: künye debounce edildiği için (veya çökmede) olaylar yalnız
/// `.cues.jsonl`de olabilir. Aynı olay iki yerde varsa TEK kez sayılır;
/// olay dosyası yoksa eski künye aynen kalır (geriye dönük okuma).
pub fn merge_cue_sidecar(data: &Path, cues: &mut RecordCues) {
    let path = cues_path_for(data);
    let Ok(text) = fs::read_to_string(&path) else {
        return;
    };
    let mut headings: Option<Vec<serde_json::Value>> = match cues.headings.take() {
        Some(serde_json::Value::Array(items)) => Some(items),
        _ => None,
    };
    let mut captures: Option<Vec<serde_json::Value>> = match cues.captures.take() {
        Some(serde_json::Value::Array(items)) => Some(items),
        _ => None,
    };
    for line in text.lines() {
        let Ok(value) = serde_json::from_str::<serde_json::Value>(line) else {
            // Bozuk satır diğerlerini düşürmez (son satır yarıda kalmış olabilir).
            continue;
        };
        let kind = value.get("kind").and_then(|k| k.as_str()).unwrap_or("");
        let Some(item) = value.get("item").cloned() else {
            continue;
        };
        let target = match kind {
            "heading" => &mut headings,
            "capture" => &mut captures,
            _ => continue,
        };
        let list = target.get_or_insert_with(Vec::new);
        if !list.iter().any(|existing| existing == &item) {
            list.push(item);
        }
    }
    cues.headings = headings.map(serde_json::Value::Array);
    cues.captures = captures.map(serde_json::Value::Array);
}

/// Alım zamanı yan dosyasının yolu (`cihaz-….bin` → `cihaz-….arrivals.csv`).
pub fn arrivals_path_for(data: &Path) -> PathBuf {
    let stem = data
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default();
    let mut path = data.to_path_buf();
    path.set_file_name(format!("{stem}{ARRIVALS_SUFFIX}"));
    path
}

/// Yan dosyadaki SON alım zamanı (epoch ms).
///
/// Kayıt düzgün kapanmadıysa künyede `stoppedAt` yoktur; son paketin ALIM anı
/// çekim sonunun en yakın kanıtıdır (satırların kendisi zaman damgası
/// taşımıyor). Dosya yok/boş/okunamıyorsa `None` — zaman uydurulmaz.
pub fn last_arrival_ms(data: &Path) -> Option<u64> {
    let text = fs::read_to_string(arrivals_path_for(data)).ok()?;
    text.lines().rev().find_map(|line| {
        let ms = line.split(',').next()?.trim().parse::<u64>().ok()?;
        (ms > 0).then_some(ms)
    })
}

/// Dosyanın son değişiklik zamanı (epoch ms) — bitiş için SON ÇARE.
pub fn file_modified_ms(path: &Path) -> Option<u64> {
    let modified = fs::metadata(path).ok()?.modified().ok()?;
    modified
        .duration_since(UNIX_EPOCH)
        .ok()
        .map(|d| d.as_millis() as u64)
}

/// Analiz notunun yan dosya yolu (`cihaz-….bin` → `cihaz-….analysis.json`).
///
/// TEK kural: panel bu adı yazar, aynı kayıt yeniden açıldığında aynı adı okur.
pub fn analysis_path_for(data: &Path) -> PathBuf {
    let stem = data
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default();
    let mut path = data.to_path_buf();
    path.set_file_name(format!("{stem}{ANALYSIS_SUFFIX}"));
    path
}

/// Operatör metrajı (en × boy, metre) — analiz notunun çerçevesi.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisFrame {
    pub width_m: f64,
    pub length_m: f64,
}

impl AnalysisFrame {
    /// Metraj ancak iki POZİTİF sonlu sayıysa geçerlidir (yarım/bozuk ölçü yazılmaz).
    pub fn valid(&self) -> bool {
        self.width_m.is_finite()
            && self.length_m.is_finite()
            && self.width_m > 0.0
            && self.length_m > 0.0
    }
}

/// Kaydın yanına yazılan analiz notu.
///
/// `frame` metrajdır; `counts`/`rows` analiz özetidir (panel kendi şemasını
/// dayatmaz, JSON olarak taşınır). `savedAt` YAZARKEN Rust tarafından basılır —
/// istemci saatiyle "ne zaman kaydedildi" iddiası kurulmaz.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingAnalysisNote {
    #[serde(default)]
    pub version: u32,
    #[serde(default)]
    pub saved_at: String,
    #[serde(default)]
    pub file: Option<String>,
    /// Operatörün kayda verdiği ad — ÖLÇÜM DEĞİL, yalnız kaydı tanıtır.
    /// Dosya adı cihaz damgasıdır; aynı sahada birden çok çekim ayırt edilsin.
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub frame: Option<AnalysisFrame>,
    #[serde(default)]
    pub range_unit: Option<String>,
    #[serde(default)]
    pub range_scale: Option<serde_json::Value>,
    #[serde(default)]
    pub reference: Option<serde_json::Value>,
    #[serde(default)]
    pub counts: Option<serde_json::Value>,
    #[serde(default)]
    pub rows: Option<serde_json::Value>,
}

/// Operatör adının üst sınırı (paneldeki `RECORDING_NAME_MAX_CHARS` ile AYNI).
pub const NOTE_NAME_MAX_CHARS: usize = 80;

/// Operatör adı: denetim karakterleri atılır, kırpılır, sınırda kesilir.
///
/// Boş ad `None` olur — ad UYDURULMAZ (dosya adı zaten künyede duruyor).
pub fn normalise_note_name(value: Option<String>) -> Option<String> {
    let text = value.unwrap_or_default();
    let cleaned: String = text.chars().filter(|ch| !ch.is_control()).collect();
    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        return None;
    }
    Some(trimmed.chars().take(NOTE_NAME_MAX_CHARS).collect())
}

impl RecordingAnalysisNote {
    /// Çerçeve varsa geçerli mi (yoksa `true` — metraj girilmemiş olabilir).
    pub fn frame_valid(&self) -> bool {
        self.frame
            .as_ref()
            .map(AnalysisFrame::valid)
            .unwrap_or(true)
    }
}

/// Analiz notunu kaydın yanına yazar; yazılan TAM yolu döner.
///
/// Kayıt dosyası yoksa yazılmaz (not, var olmayan bir kayda iliştirilmez).
pub fn write_analysis_note(
    data: &Path,
    mut note: RecordingAnalysisNote,
) -> Result<PathBuf, String> {
    if !data.is_file() {
        return Err(format!("Kayıt bulunamadı: {}", data.display()));
    }
    if !note.frame_valid() {
        return Err("Metraj geçersiz (en/boy pozitif olmalı) — not yazılmadı".to_string());
    }
    // Ad da yazımda temizlenir: boşluk/denetim karakteri diske taşınmaz.
    note.name = normalise_note_name(note.name);
    note.version = 1;
    note.saved_at = iso_from_secs(unix_ms() / 1000);
    let raw =
        serde_json::to_string_pretty(&note).map_err(|e| format!("Analiz notu yazılamadı: {e}"))?;
    let path = analysis_path_for(data);
    fs::write(&path, raw).map_err(|e| format!("Analiz notu yazılamadı: {e}"))?;
    Ok(path)
}

/// Operatör ADINI bir bölütten ötekine taşır (bölüt dönüşünün ad sürekliliği).
///
/// Neden: ad OTURUMUN adıdır — operatör kaydı başlatırken verir. Bölüt dönüşü
/// yeni bir `.bin` açar; ad yeni dosyaya taşınmazsa liste "adlı bölüt 1 · adsız
/// bölüt 2" derdi. Kaynak dosyanın yanındaki analiz notu okunur, YALNIZ ad
/// yeni dosyanın notuna yazılır (metraj/özet uydurulmaz).
///
/// Sessiz geçer: not yoksa, adsızsa ya da yazılamıyorsa hiçbir şey olmaz —
/// bölüt dönüşü ad yüzünden DÜŞMEZ (ham bayt yazımı her şeyden önce gelir).
/// Bu yüzden dönüş değeri YOKTUR: çağıranın ele alacağı hata kalmaz.
pub fn inherit_analysis_name(from: &Path, to: &Path) {
    let Some(name) = read_analysis_note(from)
        .ok()
        .flatten()
        .and_then(|note| note.name)
    else {
        return;
    };
    let file = to.file_name().map(|n| n.to_string_lossy().into_owned());
    let _ = write_analysis_note(
        to,
        RecordingAnalysisNote {
            file,
            name: Some(name),
            ..Default::default()
        },
    );
}

/// Kaydın yanındaki analiz notunu okur; yoksa `None`.
///
/// Bozuk dosya SESSİZCE yutulmaz: hata döner (panel "not okunamadı" diyebilir).
pub fn read_analysis_note(data: &Path) -> Result<Option<RecordingAnalysisNote>, String> {
    let path = analysis_path_for(data);
    if !path.is_file() {
        return Ok(None);
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Analiz notu okunamadı: {e}"))?;
    let note: RecordingAnalysisNote = serde_json::from_str(&raw)
        .map_err(|e| format!("Analiz notu çözülemedi ({}): {e}", path.display()))?;
    if !note.frame_valid() {
        return Err("Analiz notundaki metraj geçersiz — yok sayıldı".to_string());
    }
    Ok(Some(note))
}

/// SAHA ETİKETİ — kaydın yanına aynı kök adla yazılan `.json`.
///
/// Şema `reports/canli-sinyal/saha-olcumu-protokolu.md` ile AYNI: `dropM`
/// (dikey baz), `tapeM` (şerit metre menzili), `aimed`, `note`. Sonda bu dosyayı
/// kaydın kök adından bulur; panel dosya adı/JSON kurmaz.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordLabel {
    pub drop_m: f64,
    pub tape_m: f64,
    #[serde(default)]
    pub aimed: bool,
    #[serde(default)]
    pub note: String,
}

/// Etiket notunun üst sınırı (panel `maxlength` ile AYNI).
pub const LABEL_NOTE_MAX_CHARS: usize = 200;

/// Etiket yolu: kaydın kök adı + `.json` (`kayit.bin` → `kayit.json`).
pub fn label_path_for(data: &Path) -> PathBuf {
    data.with_extension("json")
}

/// Sahada ölçülen etiketi kaydın yanına yazar; yazılan TAM yolu döner.
///
/// Doğrulama TEK yerde: iki ölçüm de pozitif sonlu olmalı ve nişan AÇIKÇA
/// onaylanmalı (`aimed: true`) — eksik/olmayan nişan etiket olarak yazılmaz,
/// yoksa "etiket var" görünen kayıt karşılaştırmaya giremezdi.
pub fn write_record_label(data: &Path, mut label: RecordLabel) -> Result<PathBuf, String> {
    if !data.is_file() {
        return Err(format!("Kayıt bulunamadı: {}", data.display()));
    }
    let is_bin = data
        .extension()
        .map(|ext| ext.eq_ignore_ascii_case("bin"))
        .unwrap_or(false);
    if !is_bin {
        return Err("Etiket yalnız .bin kaydına yazılır".to_string());
    }
    if !(label.drop_m.is_finite() && label.drop_m > 0.0) {
        return Err("Δh (dropM) pozitif bir sayı olmalı — etiket yazılmadı".to_string());
    }
    if !(label.tape_m.is_finite() && label.tape_m > 0.0) {
        return Err("Şerit metre (tapeM) pozitif bir sayı olmalı — etiket yazılmadı".to_string());
    }
    if !label.aimed {
        return Err("Nişan onaylanmadı (aimed) — etiket yazılmadı".to_string());
    }
    let cleaned: String = label
        .note
        .chars()
        .filter(|ch| !ch.is_control())
        .collect();
    label.note = cleaned.trim().chars().take(LABEL_NOTE_MAX_CHARS).collect();
    label.drop_m = (label.drop_m * 1000.0).round() / 1000.0;
    label.tape_m = (label.tape_m * 1000.0).round() / 1000.0;
    let raw = serde_json::to_string_pretty(&label)
        .map_err(|e| format!("Etiket yazılamadı: {e}"))?;
    let path = label_path_for(data);
    fs::write(&path, raw).map_err(|e| format!("Etiket yazılamadı: {e}"))?;
    Ok(path)
}

/// Aynı oturumun BÖLÜT dosyaları — oynatma sırasıyla (1. bölüt başta).
///
/// Neden: bölüt dönüşünde dosya kesilir, satır sonu gelmemiş bayt (`carryBytes`)
/// sonraki dosyanın BAŞINA yazılır — yani dosyalar sırayla eklenince OTURUMUN
/// TEK ham akışı geri gelir. Panel tek tek açmak yerine bu listeyi tek akış
/// olarak okuyabilir.
///
/// Kurallar: kimlik künyeden (`sessionId`); künyesiz/eskı kayıtta liste TEK
/// elemanlıdır (grup uydurulmaz). Sıra `segmentIndex`, eşitlikte dosya adı.
/// Klasör okunamazsa yalnız verilen dosya döner (okuma düşmez).
pub fn segment_paths(path: &Path) -> Vec<PathBuf> {
    let single = vec![path.to_path_buf()];
    let (_, session_id, _) = meta_summary(path);
    let Some(id) = session_id else {
        return single;
    };
    let Some(dir) = path.parent() else {
        return single;
    };
    let Ok(entries) = fs::read_dir(dir) else {
        return single;
    };
    let mut found: Vec<(u32, String, PathBuf)> = Vec::new();
    for entry in entries.flatten() {
        let candidate = entry.path();
        if !candidate.is_file() {
            continue;
        }
        let is_bin = candidate
            .extension()
            .map(|e| e.to_string_lossy().eq_ignore_ascii_case("bin"))
            .unwrap_or(false);
        if !is_bin {
            continue;
        }
        let (_, candidate_id, index) = meta_summary(&candidate);
        if candidate_id.as_deref() != Some(id.as_str()) {
            continue;
        }
        let name = candidate
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        found.push((index, name, candidate));
    }
    if found.is_empty() {
        return single;
    }
    found.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
    let paths: Vec<PathBuf> = found.into_iter().map(|(_, _, p)| p).collect();
    // Verilen dosya listede yoksa (yarış: dosya taşındı) zincire eklenmez.
    if !paths.iter().any(|p| p == path) {
        return single;
    }
    paths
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
    /// Operatörün kayda verdiği AD — kaydın yanındaki analiz notundan okunur
    /// (`RecordingAnalysisNote.name`). YENİ DEPO YOK; not yoksa/adsızsa `None`
    /// (ad UYDURULMAZ, panel dosya adını gösterir).
    pub name: Option<String>,
    /// OTURUM kimliği (künyeden). Aynı taramanın bölütleri TEK kimliği paylaşır:
    /// panel "bu dosyalar aynı oturumun bölütleri" diyebilsin diye taşınır.
    pub session_id: Option<String>,
    /// Bölüt sırası (1'den başlar). Künye yoksa/okunamazsa `0` — uydurma sıra
    /// YAZILMAZ, panel "bölüt" etiketi basmaz.
    pub segment_index: u32,
}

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
    /// Kayıtların TAMAMI (yeniden eskiye) — CANLI 3D listesinin tek kaynağı.
    /// Kesme YOK: klasördeki her `.bin` listelenir. `latest` her zaman
    /// `recent[0]`dır.
    pub recent: Vec<RecordingEntry>,
}

/// Künyeden listede gösterilecek alanlar: `complete` · `sessionId` · `segmentIndex`.
///
/// Künye yok/bozuk ise `(None, None, 0)` döner — tarama DÜŞMEZ (panel o
/// kaydı "bölütsüz" gösterir, sıra uydurulmaz).
pub(crate) fn meta_summary(data: &Path) -> (Option<bool>, Option<String>, u32) {
    let Ok(raw) = fs::read_to_string(meta_path_for(data)) else {
        return (None, None, 0);
    };
    let Ok(value) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return (None, None, 0);
    };
    let complete = value.get("complete").and_then(|c| c.as_bool());
    let session_id = value
        .get("sessionId")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let segment_index = value
        .get("segmentIndex")
        .and_then(|v| v.as_u64())
        .unwrap_or(0)
        .min(u32::MAX as u64) as u32;
    (complete, session_id, segment_index)
}

fn modified_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Klasörü tarar: `.bin` dosyalarını sayar ve TÜMÜNÜ yeniden eskiye sıralar.
///
/// Liste KESİLMEZ: operatör klasördeki her kaydı görür (`count` ile aynı
/// küme). Kesme/sıralama tek yerde (burası) — panel kendi kuralını yazmaz.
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
        let (complete, session_id, segment_index) = meta_summary(&path);
        found.push(RecordingEntry {
            path: path.display().to_string(),
            file_name,
            bytes,
            modified_ms: modified,
            complete,
            name: None,
            session_id,
            segment_index,
        });
    }
    library.count = found.len() as u64;
    // Yeniden eskiye; eşit zaman damgasında dosya adı sıralar (kararlı seçim).
    found.sort_by(|a, b| {
        b.modified_ms
            .cmp(&a.modified_ms)
            .then_with(|| b.file_name.cmp(&a.file_name))
    });
    // AD: kaydın yanındaki analiz notundan (TEK depo) — listedeki her kayıt
    // için okunur; bozuk/eksik not taramayı DÜŞÜRMEZ — ad `None` kalır, panel
    // dosya adını basar.
    for entry in &mut found {
        entry.name = read_analysis_note(Path::new(&entry.path))
            .ok()
            .flatten()
            .and_then(|note| note.name);
    }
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
    /// Kayıt klasörü — bölüt dönüşünde yeni dosya AYNI klasörde açılır.
    dir: PathBuf,
    /// Oturum kimliği (`cihaz-<taşıma>-<damga>`): bölütler arasında sabit.
    session_id: String,
    /// Bölüt sırası (1'den başlar).
    segment_index: u32,
    /// Bu bölüt başında oturumda yazılmış satır sayısı (sonraki tohum için).
    session_rows: u64,
    /// Son tamamlanmış satırın BİTİŞ ofseti (bölüt kesimi buraya hizalanır).
    last_line_end: u64,
    /// Kapanış künyesinde hasher yerine kullanılacak özet (bölüt kesiminde
    /// dosya kısaltıldığı için hash dosyadan YENİDEN hesaplanır).
    hash_override: Option<String>,
    /// Bölütü kapatan GEREKÇE (künye `rotatedReason`).
    rotate_reason: Option<String>,
    file: File,
    /// Alım zamanı yan dosyası (`.arrivals.csv`): her yazılan parça için
    /// `alım_ms,ofset,bayt`. Ham `.bin` dokunulmaz; eski kayıtlarda yoktur.
    arrivals: File,
    arrivals_path: String,
    /// Çözüm olayları (`.cues.jsonl`): EKLEMELİ, satır başına bir olay.
    cues_file: File,
    cues_path: String,
    status: RecordStatus,
    /// Kayıt anındaki çözüm izleri (künyeye yazılır, oynatma okur).
    cues: RecordCues,
    /// İçerik hash'i (yazılan baytlar; kapanışta künyeye düşer).
    hasher: Sha256,
    /// Yazılan TAM satır sayısı (boş satır sayılmaz).
    rows: u64,
    /// Son tamamlanan satırın baytları (tekrar tespiti için).
    last_line: Vec<u8>,
    /// Henüz satır sonu gelmemiş baytlar.
    line_buf: Vec<u8>,
    /// Ardışık AYNI satır sayısı (BLE yeniden teslimi).
    duplicates: u64,
    /// Alımlar arasında `STREAM_GAP_MS`i aşan boşluk sayısı.
    gaps: u64,
    max_gap_ms: u64,
    gap_ms_total: u64,
    /// Son baytın alındığı an (damganın veri yaşı buradan).
    last_append_ms: Option<u64>,
    /// Son tam künye yazımının anı (debounce).
    last_meta_ms: u64,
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
        Self::start_in_with_segment(dir, transport, port, baud, cues, SegmentSeed::default())
    }

    /// Bölüt tohumuyla kayıt başlatır (bölüt dönüşünün TEK kapısı).
    ///
    /// `seed.carry` boş değilse o baytlar yeni dosyanın BAŞINA yazılır: böylece
    /// iki dosya da tek başına satır-bütündür (önceki dosya son `\n`de kesildi).
    pub fn start_in_with_segment(
        dir: &Path,
        transport: &str,
        port: &str,
        baud: Option<u32>,
        cues: RecordCues,
        seed: SegmentSeed,
    ) -> Result<Self, String> {
        fs::create_dir_all(dir).map_err(|e| format!("Kayıt klasörü açılamadı: {e}"))?;
        let now = unix_ms();
        let stem = format!(
            "cihaz-{}-{}-{:03}",
            transport_slug(transport),
            stamp_from_secs(now / 1000),
            now % 1000
        );
        let mut path = dir.join(format!("{stem}.{RECORD_EXT}"));
        // AYNI MİLİSANİYE: iki bölüt aynı adı isteyebilir (dönüş çok hızlıysa).
        // Var olan dosyaya EK yapmak baytları ikiye bölerdi — ad ayrılır.
        if path.exists() {
            let index = seed.segment_index.max(1);
            path = dir.join(format!("{stem}-s{index}.{RECORD_EXT}"));
        }
        // `append(true)` BURADA KULLANILMAZ: Windows'ta yalnız FILE_APPEND_DATA
        // açar ve `set_len` (bölüt kesimi) “Erişim engellendi” verir (ölçüldü).
        // Okuma+yazma açıp imleci sona alıyoruz; yazıcı TEK sahiptir, her
        // yazımdan önce imleç sona taşınır (`append_at`).
        let mut file = OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .open(&path)
            .map_err(|e| format!("Kayıt dosyası açılamadı ({}): {e}", path.display()))?;
        file.seek(SeekFrom::End(0))
            .map_err(|e| format!("Kayıt dosyası konumlanamadı: {e}"))?;
        let arrivals_file = dir.join(format!("{stem}{ARRIVALS_SUFFIX}"));
        let mut arrivals = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&arrivals_file)
            .map_err(|e| format!("Alım zamanı dosyası açılamadı ({}): {e}", arrivals_file.display()))?;
        arrivals
            .write_all(b"arrived_ms,offset,bytes\n")
            .map_err(|e| format!("Alım zamanı dosyası yazılamadı: {e}"))?;
        let meta_path = dir.join(format!("{stem}{META_SUFFIX}"));
        // Olay dosyası bu kayda aittir: aynı adda eski dosya kalmışsa
        // TAŞINMAZ (yeni kayıt kendi olaylarıyla başlar).
        let cues_file_path = dir.join(format!("{stem}{CUES_SUFFIX}"));
        let cues_file = OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(true)
            .open(&cues_file_path)
            .map_err(|e| format!("Çözüm olay dosyası açılamadı: {e}"))?;
        let mut recorder = Self {
            file,
            arrivals,
            arrivals_path: arrivals_file.display().to_string(),
            cues_file,
            cues_path: cues_file_path.display().to_string(),
            hasher: Sha256::new(),
            rows: 0,
            last_line: Vec::new(),
            line_buf: Vec::new(),
            duplicates: 0,
            gaps: 0,
            max_gap_ms: 0,
            gap_ms_total: 0,
            last_append_ms: None,
            last_meta_ms: 0,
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
                session_id: Some(seed.session_id.clone().unwrap_or_else(|| stem.clone())),
                segment_index: seed.segment_index.max(1),
                previous_path: seed.previous_path.clone(),
                carry_bytes: seed.carry.len() as u64,
                session_rows: seed.session_rows,
                trigger: seed.trigger.clone(),
            },
            dir: dir.to_path_buf(),
            session_id: seed.session_id.clone().unwrap_or(stem),
            segment_index: seed.segment_index.max(1),
            session_rows: seed.session_rows,
            last_line_end: 0,
            hash_override: None,
            rotate_reason: None,
        };
        // TAŞIMA: satır sonu gelmemiş baytlar yeni dosyanın başına yazılır.
        if !seed.carry.is_empty() {
            recorder
                .file
                .write_all(&seed.carry)
                .map_err(|e| format!("Taşınan bayt yazılamadı: {e}"))?;
            recorder.hasher.update(&seed.carry);
            recorder.status.bytes = seed.carry.len() as u64;
            let keep = seed.carry.len().min(MAX_LINE_BYTES);
            recorder
                .line_buf
                .extend_from_slice(&seed.carry[seed.carry.len() - keep..]);
            recorder.last_append_ms = seed.last_arrival_ms;
            let at = seed.last_arrival_ms.unwrap_or(now);
            let line = format!("{at},0,{}\n", seed.carry.len());
            recorder
                .arrivals
                .write_all(line.as_bytes())
                .map_err(|e| format!("Alım zamanı yazılamadı: {e}"))?;
        }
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

    /// Kayıt SÜRERKEN bilinen yön işareti ekler ve künyeyi tazeler.
    ///
    /// Neden künye: ham `.bin` sütun adı/etiket taşımaz ve kayıtta bağımsız
    /// yön kanalı yok. Operatörün bildirdiği bilinen yön, ekranda çizilen
    /// açının GERÇEK referansıdır; kayıt anında damgalanır ki sonradan
    /// "hangi satır hangi yöndeydi" tahmini yapılmasın.
    ///
    /// Her işaret KENDİ AKIŞ BAĞLAMINI taşır:
    /// - `byteOffset` — o an yazılmış ham bayt sayısı (`.bin`de tam konum),
    /// - `rowIndex` — o an tamamlanmış satır sayısı (`.bin`de satır),
    /// - `dataAgeMs` — son alımdan bu yana geçen süre (`null` = hiç veri yok),
    /// - `stale` — veri yaşı `STREAM_GAP_MS`i aştıysa `true` (sessizlikte
    ///   basılan damga güvenilir damgadan böyle ayrılır),
    /// - `measuredDeg` — o andaki ÖLÇÜLEN ekran açısı (panel verir; yoksa `null`).
    ///
    /// @param at_ms — bilgisayar saati (`.arrivals.csv` ile aynı saat)
    /// @param heading_deg — bilinen yön, 0..360 (kuzey = 0)
    /// @param measured_deg — o andaki ölçülen açı (0..360; bilinmiyorsa `None`)
    pub fn note_heading_reference(
        &mut self,
        at_ms: u64,
        heading_deg: f64,
        note: Option<String>,
        measured_deg: Option<f64>,
    ) -> Result<usize, String> {
        if !(heading_deg.is_finite() && (0.0..=360.0).contains(&heading_deg)) {
            return Err(format!("bilinen yön 0..360 olmalı (verilen: {heading_deg})"));
        }
        let norm = if heading_deg >= 360.0 { 0.0 } else { heading_deg };
        let measured = measured_deg
            .filter(|d| d.is_finite() && (0.0..=360.0).contains(d))
            .map(|d| if d >= 360.0 { 0.0 } else { d });
        // VERİ YAŞI: `at_ms` çağıranın saati; son alım Rust'ın kendi saatiyle
        // damgalı. Damga son alımdan ÖNCE bir ana düşerse yaş 0'dır (negatif yok).
        let data_age_ms = self.last_append_ms.map(|last| at_ms.saturating_sub(last));
        let stale = match data_age_ms {
            Some(age) => age > STREAM_GAP_MS,
            // Hiç veri gelmediyse damga "taze akış" kanıtı taşımaz.
            None => true,
        };
        // OFSET: veri hiç gelmediyse "satır 0 / bayt 0" YALANDIR (satır yok).
        // Boş kayıtta damga yalnız `stale: true` + null ofset ile yazılır.
        let has_data = self.status.bytes > 0;
        let item = serde_json::json!({
            "atMs": at_ms,
            "headingDeg": norm,
            "note": note,
            "byteOffset": if has_data { serde_json::json!(self.status.bytes) } else { serde_json::Value::Null },
            "rowIndex": if has_data { serde_json::json!(self.rows) } else { serde_json::Value::Null },
            "dataAgeMs": data_age_ms,
            "stale": stale,
            "measuredDeg": measured,
        });
        let mut list = match self.cues.headings.take() {
            Some(serde_json::Value::Array(items)) => items,
            _ => Vec::new(),
        };
        list.push(item.clone());
        let count = list.len();
        self.cues.headings = Some(serde_json::Value::Array(list));
        self.publish_cue("heading", item)?;
        Ok(count)
    }

    /// Kayıt SÜRERKEN yakalanan objeyi künyeye ekler (`cues.captures`).
    ///
    /// Etiketin üç parçası ayrı kapılardan geçer: zaman (0 olamaz), obje
    /// konumu ve cihaz konumu (ikisi de `x`/`y` çifti, sonlu). En az BİR konum
    /// zorunlu: yalnız zaman taşıyan satır "nerede yakalandı" sorusunu
    /// yanıtlamaz ve sahada işe yaramaz. Birim kanıtı yoksa `birim` yazılır —
    /// "m" uydurulmaz.
    ///
    /// @param at_ms — bilgisayar saati (`.arrivals.csv` ve etiket saatiyle AYNI)
    #[allow(clippy::too_many_arguments)]
    pub fn note_capture(
        &mut self,
        at_ms: u64,
        scan_x: Option<f64>,
        scan_y: Option<f64>,
        device_x: Option<f64>,
        device_y: Option<f64>,
        unit: Option<String>,
        label: Option<String>,
    ) -> Result<usize, String> {
        if at_ms == 0 {
            return Err("yakalama zamanı yok (atMs 0) — etiket yazılmadı".into());
        }
        fn pair(x: Option<f64>, y: Option<f64>, what: &str) -> Result<Option<(f64, f64)>, String> {
            match (x, y) {
                (None, None) => Ok(None),
                (Some(x), Some(y)) if x.is_finite() && y.is_finite() => Ok(Some((x, y))),
                _ => Err(format!("{what} konumu iki sonlu sayı olmalı (x/y birlikte)")),
            }
        }
        let scan = pair(scan_x, scan_y, "obje")?;
        let device = pair(device_x, device_y, "cihaz")?;
        if scan.is_none() && device.is_none() {
            return Err("yakalama etiketi konum taşımıyor (obje ya da cihaz konumu gerekir)".into());
        }
        let unit = match unit.as_deref() {
            Some("m") => "m",
            _ => "birim",
        };
        let r = |v: f64| (v * 100.0).round() / 100.0;
        let mut list = match self.cues.captures.take() {
            Some(serde_json::Value::Array(items)) => items,
            _ => Vec::new(),
        };
        let item = serde_json::json!({
            "atMs": at_ms,
            "scanX": scan.map(|p| r(p.0)),
            "scanY": scan.map(|p| r(p.1)),
            "deviceX": device.map(|p| r(p.0)),
            "deviceY": device.map(|p| r(p.1)),
            "unit": unit,
            "label": label,
            "byteOffset": self.status.bytes,
        });
        list.push(item.clone());
        let count = list.len();
        self.cues.captures = Some(serde_json::Value::Array(list));
        self.publish_cue("capture", item)?;
        Ok(count)
    }

    /// Çözüm olayını EKLEMELİ yan dosyaya yazar ve künyeyi (gecikmeli) tazeler.
    ///
    /// Neden ayrı dosya: künye tüm listeyi taşıdığı için her olayda baştan
    /// yazmak uzun taramada yüzlerce tam yazma demekti. Olay satırı önce diske
    /// girer (flush), künye en fazla `META_WRITE_MIN_INTERVAL_MS`de bir yazılır;
    /// çökme olursa okuyucu ikisini birleştirir — hiçbir olay kaybolmaz.
    fn publish_cue(&mut self, kind: &str, item: serde_json::Value) -> Result<(), String> {
        let line = serde_json::json!({ "kind": kind, "item": item }).to_string();
        self.cues_file
            .write_all(line.as_bytes())
            .and_then(|_| self.cues_file.write_all(b"\n"))
            .map_err(|e| format!("Çözüm olayı yazılamadı: {e}"))?;
        let _ = self.cues_file.flush();
        // Künye TAM yazımı: yalnız aralık dolduysa (olay zaten diskte).
        if unix_ms().saturating_sub(self.last_meta_ms) >= META_WRITE_MIN_INTERVAL_MS {
            self.write_meta(false)?;
        }
        Ok(())
    }

    /// Gelen baytları ANINDA diske yazar (tampon yok → çökmede veri durur).
    ///
    /// Alım yan dosyası 3 sütundur (`alım_ms,ofset,bayt`); radyo damgası
    /// arşive YAZILMAZ (platformda yok) — kuyruk gecikmesi UI'da ölçülür.
    pub fn append(&mut self, bytes: &[u8]) -> Result<(), String> {
        self.append_at(bytes, unix_ms())
    }

    /// `append`in zaman enjekte edilebilir hâli (boşluk sayacı test edilebilsin).
    fn append_at(&mut self, bytes: &[u8], now_ms: u64) -> Result<(), String> {
        if bytes.is_empty() {
            return Ok(());
        }
        let offset = self.status.bytes;
        // İmleç her zaman SONA: bölüt kesiminden sonra da yazma eklemeli kalır.
        let _ = self.file.seek(SeekFrom::End(0));
        match self.file.write_all(bytes) {
            Ok(()) => {
                self.status.bytes += bytes.len() as u64;
                self.status.chunks += 1;
                // SATIR SINIRI: bölüt kesimi bu ofsete hizalanır.
                if let Some(pos) = bytes.iter().rposition(|&b| b == b'\n') {
                    self.last_line_end = offset + pos as u64 + 1;
                }
                self.account_bytes(bytes);
                // AKIŞ BOŞLUĞU: iki parça arası `STREAM_GAP_MS`i aştıysa cihaz
                // sustu demektir; o penceredeki paketler kayıtta YOKTUR.
                if let Some(prev) = self.last_append_ms {
                    let gap = now_ms.saturating_sub(prev);
                    if gap > STREAM_GAP_MS {
                        self.gaps += 1;
                        self.gap_ms_total += gap;
                        self.max_gap_ms = self.max_gap_ms.max(gap);
                    }
                }
                self.last_append_ms = Some(now_ms);
                // Alım zamanı: bilgisayar saati, parçanın geldiği AN (cihaz saati değil).
                let line = format!("{now_ms},{offset},{}\n", bytes.len());
                if let Err(e) = self.arrivals.write_all(line.as_bytes()) {
                    let msg = format!("Alım zamanı yazılamadı: {e}");
                    self.status.last_error = Some(msg.clone());
                    return Err(msg);
                }
                Ok(())
            }
            Err(e) => {
                let msg = format!("Kayıt yazılamadı: {e}");
                self.status.last_error = Some(msg.clone());
                Err(msg)
            }
        }
    }

    /// Bütünlük/süreklilik muhasebesi: hash · satır · tekrar.
    fn account_bytes(&mut self, bytes: &[u8]) {
        self.hasher.update(bytes);
        for &byte in bytes {
            if byte == b'\n' {
                let mut line = self.line_buf.as_slice();
                if line.last() == Some(&b'\r') {
                    line = &line[..line.len() - 1];
                }
                // Boş satır SATIR DEĞİLDİR (satır sayacı veri taşıyan satırı sayar).
                if !line.is_empty() {
                    self.rows += 1;
                    if self.last_line == line {
                        self.duplicates += 1;
                    }
                    self.last_line.clear();
                    self.last_line.extend_from_slice(line);
                }
                self.line_buf.clear();
            } else if self.line_buf.len() < MAX_LINE_BYTES {
                self.line_buf.push(byte);
            }
        }
    }

    /// Panelin okuyacağı anlık durum (kopya).
    pub fn snapshot(&self) -> RecordStatus {
        self.status.clone()
    }

    /// BÖLÜT DÖNÜŞÜ: satır sınırında dosyayı kapat, yenisini aç.
    ///
    /// Neden burada (UI'da değil): ham bayt bu yazıcıya akıyor. UI'dan
    /// `stop` + `start` yapmak (a) parçayı iki dosyaya bölerdi, (b) iki komut
    /// arasında gelen baytları kaybederdi, (c) iki dosyada da tutarsız
    /// `complete`/`sha256` bırakırdı. Burada tek kilidin altında yapılır.
    ///
    /// Sıra: son `\n`e kadar yaz → kalan baytlar `carry` → eski dosya son
    /// `\n`de KISALTILIR (yarım satır eski dosyada kalmaz) → künye `complete`
    /// + dosyadan yeniden hesaplanmış `sha256` → yeni dosya açılır ve `carry`
    /// baytları YENİ dosyanın başına yazılır. Sonuç: her iki dosya da tek
    /// başına satır-bütün; satır toplamı + `carry` = orijinal.
    pub fn rotate(
        &mut self,
        reason: String,
        trigger: Option<serde_json::Value>,
    ) -> Result<RecordStatus, String> {
        if !self.status.active {
            return Err("açık kayıt yok — bölüt döndürülemez".to_string());
        }
        let path = PathBuf::from(
            self.status
                .path
                .clone()
                .ok_or_else(|| "kayıt yolu yok".to_string())?,
        );
        let _ = self.file.flush();
        let _ = self.file.sync_data();
        let _ = self.arrivals.flush();
        let _ = self.cues_file.flush();

        // 1) KESİM NOKTASI: son tamamlanmış satırın bitişi.
        let cut = self.last_line_end.min(self.status.bytes);
        let carry: Vec<u8> = if cut < self.status.bytes {
            let all = fs::read(&path).map_err(|e| format!("Bölüt okunamadı: {e}"))?;
            all.get(cut as usize..)
                .map(|tail| tail.to_vec())
                .unwrap_or_default()
        } else {
            Vec::new()
        };

        // 2) ESKİ DOSYA: yarım satır KISALTILIR (yeni dosyaya taşındı).
        if cut < self.status.bytes {
            self.file
                .set_len(cut)
                .map_err(|e| format!("Bölüt kısaltılamadı: {e}"))?;
            let _ = self.file.sync_data();
        }
        self.status.bytes = cut;

        // 3) BÜTÜNLÜK: hash dosyanın KENDİSİNDEN (kısaltılmış haliyle).
        let digest = {
            let all = fs::read(&path).map_err(|e| format!("Bölüt okunamadı: {e}"))?;
            let mut hasher = Sha256::new();
            hasher.update(&all);
            hex_bytes(&hasher.finalize())
        };
        self.hash_override = Some(digest);
        self.status.active = false;
        self.status.stopped_ms = Some(unix_ms());
        self.status.trigger = trigger.clone();
        // GEREKÇE kapanan bölütün künyesine yazılır (`rotatedReason`).
        self.rotate_reason = Some(if reason.trim().is_empty() {
            "bölüt dönüşü".to_string()
        } else {
            reason.trim().to_string()
        });
        self.write_meta(true)?;

        // 4) YENİ BÖLÜT: aynı klasör, aynı oturum, sıra + 1, carry başta.
        let mut cues = self.cues.clone();
        // Olaylar (yön işaretleri / yakalanan objeler) ÖNCEKİ bölütün künyesinde
        // kaldı: yeni bölüt kendi olaylarıyla başlar (ikinci depo açılmaz).
        cues.headings = None;
        cues.captures = None;
        let seed = SegmentSeed {
            session_id: Some(self.session_id.clone()),
            segment_index: self.segment_index + 1,
            previous_path: Some(path.display().to_string()),
            session_rows: self.session_rows + self.rows,
            trigger,
            carry,
            last_arrival_ms: self.last_append_ms,
        };
        let next = Self::start_in_with_segment(
            &self.dir,
            self.status.transport.as_deref().unwrap_or("device"),
            self.status.port.as_deref().unwrap_or(""),
            self.status.baud,
            cues,
            seed,
        )?;
        // AD OTURUMUN ADIDIR: operatör kaydı başlatırken verdiği ad yeni bölüte
        // de taşınır (liste her bölütü ayrı gösterir; ad kaybolmasın). Hata
        // dönüşü DÜŞÜRMEZ — ad yazılamazsa yalnız ad kaybolur.
        let next_path = next.status.path.clone().unwrap_or_default();
        *self = next;
        inherit_analysis_name(&path, Path::new(&next_path));
        Ok(self.snapshot())
    }

    /// Kaydı kapatır, diske senkronlar ve son meta'yı yazar.
    pub fn stop(mut self) -> RecordStatus {
        let _ = self.file.flush();
        let _ = self.file.sync_data();
        let _ = self.arrivals.flush();
        let _ = self.cues_file.flush();
        self.status.active = false;
        self.status.stopped_ms = Some(unix_ms());
        // Kapanışta TAM künye her hâlükârda yazılır (debounce beklemez).
        let _ = self.write_meta(true);
        self.status
    }

    fn write_meta(&mut self, complete: bool) -> Result<(), String> {
        let Some(meta_path) = self.status.meta_path.clone() else {
            return Ok(());
        };
        let digest = self
            .hash_override
            .clone()
            .unwrap_or_else(|| hex_bytes(&self.hasher.clone().finalize()));
        let meta = serde_json::json!({
            "version": 1,
            // OTURUM/BÖLÜT: aynı taramanın dosyaları tek kimlik + sıra taşır.
            "sessionId": self.status.session_id.clone(),
            "segmentIndex": self.status.segment_index,
            "previousSegment": self.status.previous_path.clone(),
            "carryBytes": self.status.carry_bytes,
            "sessionRows": self.status.session_rows,
            "trigger": self.status.trigger.clone(),
            // NEDEN KESİLDİ: operatör satırı bunu yazar (uydurma gerekçe yok).
            "rotatedReason": self.rotate_reason.clone(),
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
            "arrivalsFile": self.arrivals_path,
            // BÜTÜNLÜK: yazılan baytların SHA-256'sı — `complete` bir niyet
            // bayrağıdır, hash dosyanın kendisidir. Okuyucu karşılaştırır.
            "sha256": digest,
            // SÜREKLİLİK: gelen satır · tekrar · boşluk sayaçları.
            "rows": self.rows,
            "continuity": {
                "rows": self.rows,
                "duplicates": self.duplicates,
                "gaps": self.gaps,
                "maxGapMs": self.max_gap_ms,
                "gapMsTotal": self.gap_ms_total,
                "gapThresholdMs": STREAM_GAP_MS,
            },
            // EKLEMELİ OLAY DOSYASI: künye yarıda kalsa da olaylar orada.
            "cuesFile": self.cues_path,
            // ÇÖZÜM İZLERİ: oynatma bunları İLK tercih olarak okur (boşsa eski yol).
            "cues": serde_json::to_value(&self.cues).unwrap_or(serde_json::Value::Null),
        });
        let raw = serde_json::to_string_pretty(&meta).map_err(|e| format!("Meta yazılamadı: {e}"))?;
        // ATOMİK: önce yan dosyaya yaz, sonra yer değiştir. Yarıda kalan
        // yazma eski (geçerli) künyeyi ASLA bozmaz.
        let tmp = PathBuf::from(&meta_path).with_extension("json.tmp");
        fs::write(&tmp, raw).map_err(|e| format!("Meta dosyası yazılamadı: {e}"))?;
        if let Ok(handle) = File::open(&tmp) {
            let _ = handle.sync_all();
        }
        fs::rename(&tmp, &meta_path).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            format!("Meta dosyası yerleştirilemedi: {e}")
        })?;
        self.last_meta_ms = unix_ms();
        Ok(())
    }
}

/// Açık kaydı SATIR SINIRINDA döndürür (bölütleme kararı UI'da, yürütme burada).
///
/// Kayıt yoksa hata döner — "döndürüldü" yalanı künyeye düşmez.
pub fn rotate(
    state: &AppState,
    reason: &str,
    trigger: Option<serde_json::Value>,
) -> Result<RecordStatus, String> {
    let mut guard = state.record.lock().unwrap_or_else(|e| e.into_inner());
    let recorder = guard
        .as_mut()
        .ok_or_else(|| "açık kayıt yok — önce kaydı başlat".to_string())?;
    recorder.rotate(reason.to_string(), trigger)
}

/// Açık kaydı kapatır ve son durumu döner (kayıt yoksa `None`).
pub fn stop(state: &AppState) -> Option<RecordStatus> {
    let recorder = {
        let mut guard = state.record.lock().unwrap_or_else(|e| e.into_inner());
        guard.take()
    };
    recorder.map(|r| r.stop())
}

/// Kayıt sürerken BİLİNEN YÖN işareti ekler (künyeye yazılır).
///
/// Kayıt yoksa hata döner — "işaret kaydedildi" yalanı yazılmaz.
pub fn note_heading_reference(
    state: &AppState,
    heading_deg: f64,
    note: Option<String>,
    measured_deg: Option<f64>,
) -> Result<usize, String> {
    let mut guard = state.record.lock().unwrap_or_else(|e| e.into_inner());
    let recorder = guard.as_mut().ok_or("açık kayıt yok — önce kaydı başlat")?;
    recorder.note_heading_reference(unix_ms(), heading_deg, note, measured_deg)
}

/// Kayıt sürerken YAKALANAN OBJEYİ künyeye ekler (`cues.captures`).
///
/// Kayıt yoksa hata döner — "yazıldı" yalanı künyeye düşmez.
#[allow(clippy::too_many_arguments)]
pub fn note_capture(
    state: &AppState,
    at_ms: u64,
    scan_x: Option<f64>,
    scan_y: Option<f64>,
    device_x: Option<f64>,
    device_y: Option<f64>,
    unit: Option<String>,
    label: Option<String>,
) -> Result<usize, String> {
    let mut guard = state.record.lock().unwrap_or_else(|e| e.into_inner());
    let recorder = guard.as_mut().ok_or("açık kayıt yok — önce kaydı başlat")?;
    recorder.note_capture(at_ms, scan_x, scan_y, device_x, device_y, unit, label)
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
    fn her_parca_icin_alim_zamani_yazilir() {
        let dir = temp_dir("arrivals");
        let mut rec = SessionRecorder::start_in(&dir, "serial", "COM5", Some(115_200)).unwrap();
        rec.append(&[1, 2, 3]).unwrap();
        rec.append(&[4, 5]).unwrap();
        let bin = PathBuf::from(rec.status.path.clone().unwrap());
        let arr = PathBuf::from(rec.arrivals_path.clone());
        rec.stop();
        assert_eq!(fs::read(&bin).unwrap(), vec![1, 2, 3, 4, 5]);
        let text = fs::read_to_string(&arr).unwrap();
        let rows: Vec<&str> = text.lines().collect();
        assert_eq!(rows[0], "arrived_ms,offset,bytes");
        assert_eq!(rows.len(), 3);
        let second: Vec<&str> = rows[2].split(',').collect();
        assert_eq!(second.len(), 3, "3 sütun: radyo damgası arşive yazılmaz");
        assert_eq!(second[1], "3");
        assert_eq!(second[2], "2");
        assert!(second[0].parse::<u64>().unwrap() > 0);
    }

    /// BÖLÜT YOLLARI: künyesiz eski kayıtta liste TEK elemanlıdır (grup
    /// uydurulmaz); yol eksikse de okuma düşmez.
    #[test]
    fn bolut_yollari_kunyesiz_kayitta_tek_doner() {
        let dir = temp_dir("segment-paths");
        let path = dir.join("eski.bin");
        fs::write(&path, b"1,2\n").unwrap();
        assert_eq!(segment_paths(&path), vec![path.clone()]);
        let missing = dir.join("yok.bin");
        assert_eq!(segment_paths(&missing), vec![missing.clone()]);
        let _ = fs::remove_dir_all(&dir);
    }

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
            headings: Some(serde_json::json!([
                {"atMs": 1_700_000_000_000u64, "headingDeg": 0.0, "note": null},
                {"atMs": 1_700_000_004_000u64, "headingDeg": 90.0, "note": "doğu çizgisi"},
            ])),
            captures: Some(serde_json::json!([
                {"atMs": 1_700_000_002_000u64, "scanX": 12.4, "scanY": 3.1,
                 "deviceX": 11.0, "deviceY": 2.8, "unit": "m", "label": null},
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
        assert_eq!(meta["cues"]["headings"][1]["headingDeg"], 90.0);
        assert_eq!(meta["cues"]["captures"][0]["scanX"], 12.4);
        // Oynatma aynı alanları okuyabilir: serde turu kayıpsız.
        let read: RecordCues = serde_json::from_value(meta["cues"].clone()).unwrap();
        assert_eq!(read, cues);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn bilinen_yon_isareti_kunyeye_yazilir() {
        let dir = temp_dir("headingref");
        let mut rec = SessionRecorder::start_in(&dir, "ble", "", None).unwrap();
        let meta_path = rec.status.meta_path.clone().unwrap();
        assert!(rec.note_heading_reference(1_700_000_000_000, 90.0, Some("doğu".into()), None).is_ok());
        let count = rec
            .note_heading_reference(1_700_000_001_000, 360.0, None, Some(273.4))
            .unwrap();
        assert_eq!(count, 2);
        // GEÇERSİZ: aralık dışı/NaN → hata, künye bozulmaz.
        assert!(rec.note_heading_reference(1_700_000_002_000, 400.0, None, None).is_err());
        assert!(rec.note_heading_reference(1_700_000_002_000, f64::NAN, None, None).is_err());
        // EKLEMELİ OLAY DOSYASI: iki damga da diskte (künye debounce bekliyor).
        let cues_file = PathBuf::from(rec.cues_path.clone());
        let events: Vec<String> = fs::read_to_string(&cues_file)
            .unwrap()
            .lines()
            .map(|line| line.to_string())
            .collect();
        assert_eq!(events.len(), 2, "her damga olay dosyasına bir satır yazar");
        assert!(events[0].contains("\"kind\":\"heading\""));
        rec.stop();
        let meta: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&meta_path).unwrap()).unwrap();
        let list = meta["cues"]["headings"].as_array().unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0]["headingDeg"], 90.0);
        assert_eq!(list[0]["atMs"], 1_700_000_000_000i64);
        // 360° = 0° olarak saklanır (ekran dili 0..360).
        assert_eq!(list[1]["headingDeg"], 0.0);
        assert_eq!(meta["cues"]["headings"][0]["note"], "doğu");
        assert_eq!(meta["cues"]["headings"][1]["measuredDeg"], 273.4);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn damga_akis_baglamini_tasir() {
        let dir = temp_dir("markctx");
        let mut rec = SessionRecorder::start_in(&dir, "ble", "", None).unwrap();
        let meta_path = rec.status.meta_path.clone().unwrap();
        // 1) HİÇ VERİ YOKKEN damga: yaş null, OFSET null (satır 0 yok), güvenilmez.
        rec.note_heading_reference(1_700_000_000_000, 270.0, Some("Batı".into()), None)
            .unwrap();
        // 2) İki satır + taze akışta damga: ofset 14, satır 2, yaş 500 ms.
        rec.append_at(b"1,2,3\r\n", 1_700_000_000_100).unwrap();
        rec.append_at(b"4,5,6\r\n", 1_700_000_000_400).unwrap();
        rec.note_heading_reference(1_700_000_000_900, 270.0, None, Some(263.5))
            .unwrap();
        // 3) Boşluk sonrası damga: yaş 3 s > 2,5 s → güvenilmez.
        rec.append_at(b"7,8,9\r\n", 1_700_000_003_900).unwrap();
        rec.note_heading_reference(1_700_000_004_000, 270.0, None, None)
            .unwrap();
        rec.stop();
        let meta: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&meta_path).unwrap()).unwrap();
        let list = meta["cues"]["headings"].as_array().unwrap();
        assert_eq!(list.len(), 3);
        assert_eq!(list[0]["byteOffset"], serde_json::Value::Null);
        assert_eq!(list[0]["rowIndex"], serde_json::Value::Null);
        assert_eq!(list[0]["dataAgeMs"], serde_json::Value::Null);
        assert_eq!(list[0]["stale"], true);
        assert_eq!(list[1]["byteOffset"], 14);
        assert_eq!(list[1]["rowIndex"], 2);
        assert_eq!(list[1]["dataAgeMs"], 500);
        assert_eq!(list[1]["stale"], false);
        assert_eq!(list[1]["measuredDeg"], 263.5);
        assert_eq!(list[2]["dataAgeMs"], 100);
        assert_eq!(list[2]["stale"], false);
        assert_eq!(list[2]["measuredDeg"], serde_json::Value::Null);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn kunye_hash_satir_tekrar_ve_bosluk_sayar() {
        let dir = temp_dir("integrity");
        let mut rec = SessionRecorder::start_in(&dir, "ble", "", None).unwrap();
        let meta_path = rec.status.meta_path.clone().unwrap();
        let bin = PathBuf::from(rec.status.path.clone().unwrap());
        // İki satır: ikincisi BİREBİR aynı → tekrar.
        rec.append_at(b"1,2\r\n1,2\r\n", 1_000).unwrap();
        rec.append_at(b"3,4\r\n", 1_100).unwrap();
        // 18,9 s sessizlik → tek boşluk.
        rec.append_at(b"5,6\r\n", 20_000).unwrap();
        rec.stop();
        let meta: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&meta_path).unwrap()).unwrap();
        assert_eq!(meta["rows"], 4);
        assert_eq!(meta["continuity"]["duplicates"], 1);
        assert_eq!(meta["continuity"]["gaps"], 1);
        assert_eq!(meta["continuity"]["maxGapMs"], 18_900);
        assert_eq!(meta["continuity"]["gapThresholdMs"], STREAM_GAP_MS);
        // HASH dosyanın KENDİSİ: aynı baytlardan bağımsız hesapla.
        use sha2::{Digest, Sha256};
        let expected: String = Sha256::digest(fs::read(&bin).unwrap())
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        assert_eq!(meta["sha256"].as_str().unwrap(), expected);
        assert_eq!(
            meta["bytes"].as_u64().unwrap(),
            fs::metadata(&bin).unwrap().len(),
            "künyedeki bayt sayısı dosya boyutuyla aynı olmalı"
        );
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn olay_dosyasi_kunye_geride_kalsa_da_damgayi_verir() {
        let dir = temp_dir("cuesjsonl");
        let rec = SessionRecorder::start_in(&dir, "ble", "", None).unwrap();
        let bin = PathBuf::from(rec.status.path.clone().unwrap());
        let cues_path = PathBuf::from(rec.cues_path.clone());
        rec.stop();
        // Künye boş kalsın: olayı yalnız yan dosyaya yaz (çökme benzetimi).
        let event = serde_json::json!({
            "kind": "heading",
            "item": {"atMs": 1_700_000_000_000u64, "headingDeg": 270.0, "note": "Batı"},
        });
        fs::write(&cues_path, format!("{event}\n")).unwrap();
        let mut cues = RecordCues::default();
        merge_cue_sidecar(&bin, &mut cues);
        let list = cues.headings.as_ref().and_then(|v| v.as_array()).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0]["note"], "Batı");
        // İKİ KEZ birleştirmek kopya üretmez (künye + olay aynı satırı taşısa da).
        merge_cue_sidecar(&bin, &mut cues);
        assert_eq!(cues.headings.unwrap().as_array().unwrap().len(), 1);
        assert!(cues.captures.is_none());
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn yakalama_etiketi_kunyeye_yazilir() {
        let dir = temp_dir("captures");
        let mut rec = SessionRecorder::start_in(&dir, "ble", "", None).unwrap();
        let meta_path = rec.status.meta_path.clone().unwrap();
        // Obje + cihaz konumu birlikte: ikisi de künyeye düşer.
        let count = rec
            .note_capture(
                1_700_000_000_000,
                Some(12.444),
                Some(3.11),
                Some(11.0),
                Some(2.8),
                Some("m".into()),
                Some("1 · DEMİR".into()),
            )
            .unwrap();
        assert_eq!(count, 1);
        // Cihaz konumu yok: obje konumu tek başına yeter (uydurma cihaz yok).
        assert!(rec
            .note_capture(1_700_000_001_000, Some(1.0), Some(2.0), None, None, None, None)
            .is_ok());
        // GEÇERSİZ: zaman 0 · yarım konum çifti · hiç konum yok.
        assert!(rec.note_capture(0, Some(1.0), Some(2.0), None, None, None, None).is_err());
        assert!(rec.note_capture(1_700_000_002_000, Some(1.0), None, None, None, None, None).is_err());
        assert!(rec.note_capture(1_700_000_002_000, None, None, None, None, Some("m".into()), None).is_err());
        // Künye debounce edilir: kapanışta TAM yazılır (olaylar zaten yan dosyada).
        rec.stop();
        let meta: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&meta_path).unwrap()).unwrap();
        let list = meta["cues"]["captures"].as_array().unwrap();
        assert_eq!(list.len(), 2, "geçersiz satırlar künyeye yazılmaz");
        // 2 ondalığa yuvarlanır; birim kanıtı yoksa "birim".
        assert_eq!(list[0]["scanX"], 12.44);
        assert_eq!(list[0]["scanY"], 3.11);
        assert_eq!(list[0]["deviceX"], 11.0);
        assert_eq!(list[0]["unit"], "m");
        assert_eq!(list[0]["label"], "1 · DEMİR");
        assert_eq!(list[1]["unit"], "birim");
        assert!(list[1]["deviceX"].is_null());
        // Her yakalama kendi bayt ofsetini taşır (akış bağlamı).
        assert_eq!(list[0]["byteOffset"], 0);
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
    fn saha_etiketi_ayni_kok_ada_yazilir() {
        let dir = temp_dir("label");
        let rec = SessionRecorder::start_in(&dir, "ble", "", None).unwrap();
        let data = PathBuf::from(rec.status.path.clone().unwrap());
        rec.stop();
        let written = write_record_label(
            &data,
            RecordLabel {
                drop_m: 0.7504,
                tape_m: 1.5,
                aimed: true,
                note: "  sehpa A \u{7}".to_string(),
            },
        )
        .expect("etiket yazılmalı");
        assert_eq!(written, data.with_extension("json"));
        assert_eq!(label_path_for(&data), written);
        let raw = fs::read_to_string(&written).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(parsed["dropM"], 0.75);
        assert_eq!(parsed["tapeM"], 1.5);
        assert_eq!(parsed["aimed"], true);
        assert_eq!(parsed["note"], "sehpa A", "denetim karakteri/boşluk temizlenir");
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn saha_etiketi_eksik_nisanda_veya_olmayan_kayitta_yazilmaz() {
        let dir = temp_dir("label-bad");
        let rec = SessionRecorder::start_in(&dir, "ble", "", None).unwrap();
        let data = PathBuf::from(rec.status.path.clone().unwrap());
        rec.stop();
        let base = RecordLabel {
            drop_m: 1.0,
            tape_m: 1.0,
            aimed: true,
            note: String::new(),
        };
        let no_aim = write_record_label(&data, RecordLabel { aimed: false, ..base.clone() });
        assert!(no_aim.is_err(), "nişan onaylanmadan etiket yazılmamalı");
        let zero = write_record_label(&data, RecordLabel { drop_m: 0.0, ..base.clone() });
        assert!(zero.is_err(), "Δh 0 etiket olmaz");
        let nan = write_record_label(&data, RecordLabel { tape_m: f64::NAN, ..base.clone() });
        assert!(nan.is_err(), "ölçülmemiş menzil etiket olmaz");
        assert!(!label_path_for(&data).exists(), "reddedilen etiket dosya bırakmaz");
        let missing = write_record_label(&dir.join("yok.bin"), base.clone());
        assert!(missing.is_err(), "olmayan kayda etiket yazılmaz");
        let other = dir.join("notlar.txt");
        fs::write(&other, b"x").unwrap();
        assert!(write_record_label(&other, base).is_err(), "yalnız .bin kaydı");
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
    fn kayit_listesi_tum_kayitlari_yeniden_eskiye_verir() {
        let dir = temp_dir("recent");
        // Eski sabit sınırın (8) üstünde: liste hiçbir sayıda kesilmemeli.
        let total = 12;
        for i in 0..total {
            let path = dir.join(format!("cihaz-ble-20260101-0000{i:02}-000.bin"));
            fs::write(&path, vec![i as u8; 3]).unwrap();
            std::thread::sleep(std::time::Duration::from_millis(25));
        }
        let lib = scan_library(&dir);
        assert_eq!(lib.count, total as u64, "count TÜM kayıtları sayar");
        assert_eq!(lib.recent.len(), total as usize, "liste TÜM kayıtları verir (kesme yok)");
        assert_eq!(lib.recent.len() as u64, lib.count, "liste ile count aynı küme");
        let newest = format!("cihaz-ble-20260101-0000{:02}-000.bin", total - 1);
        let oldest = "cihaz-ble-20260101-000000-000.bin".to_string();
        assert_eq!(lib.recent[0].file_name, newest, "en yeni başta");
        assert_eq!(lib.recent.last().map(|e| e.file_name.clone()), Some(oldest),
            "en eski kayıt da listede (kırpılmaz)");
        assert_eq!(lib.latest.as_ref().map(|e| e.file_name.clone()), Some(newest));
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

    #[test]
    fn analiz_notu_metraji_ve_ozeti_yan_dosyaya_yazar() {
        let dir = temp_dir("analysis");
        let data = dir.join("cihaz-ble-20260101-000000-000.bin");
        fs::write(&data, [1u8, 2, 3]).unwrap();
        let note = RecordingAnalysisNote {
            file: Some("cihaz-ble-20260101-000000-000.bin".to_string()),
            frame: Some(AnalysisFrame {
                width_m: 11.0,
                length_m: 6.3,
            }),
            range_unit: Some("m".to_string()),
            counts: Some(serde_json::json!({"draw": 1, "candidate": 2})),
            rows: Some(serde_json::json!([{"type": "metal", "verdict": "draw"}])),
            ..Default::default()
        };
        let written = write_analysis_note(&data, note).unwrap();
        assert_eq!(written, analysis_path_for(&data));
        assert!(written.to_string_lossy().ends_with(ANALYSIS_SUFFIX));
        assert_ne!(written, meta_path_for(&data), "künyenin üstüne yazılmaz");

        let read = read_analysis_note(&data).unwrap().expect("not okunmalı");
        assert_eq!(read.version, 1);
        assert!(!read.saved_at.is_empty(), "yazma zamanı Rust'ta basılır");
        assert_eq!(
            read.frame,
            Some(AnalysisFrame {
                width_m: 11.0,
                length_m: 6.3,
            })
        );
        assert_eq!(read.range_unit.as_deref(), Some("m"));
        assert_eq!(read.counts.as_ref().unwrap()["draw"], 1);
        assert_eq!(read.rows.as_ref().unwrap()[0]["verdict"], "draw");
        // Ham kayıt BAYT olarak değişmedi.
        assert_eq!(fs::read(&data).unwrap(), vec![1, 2, 3]);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn kutuphane_kayit_adini_analiz_notundan_okur() {
        let dir = temp_dir("library-name");
        let named = dir.join("cihaz-ble-20260101-000000-010.bin");
        let plain = dir.join("cihaz-ble-20260101-000000-011.bin");
        fs::write(&named, [1u8]).unwrap();
        fs::write(&plain, [2u8]).unwrap();
        write_analysis_note(
            &named,
            RecordingAnalysisNote {
                name: Some("  Kuzey tünel ".to_string()),
                ..Default::default()
            },
        )
        .unwrap();
        let lib = scan_library(&dir);
        let name_of = |file: &str| {
            lib.recent
                .iter()
                .find(|entry| entry.file_name == file)
                .and_then(|entry| entry.name.clone())
        };
        assert_eq!(
            name_of("cihaz-ble-20260101-000000-010.bin").as_deref(),
            Some("Kuzey tünel"),
            "ad nottan okunur ve temizlenir"
        );
        assert_eq!(
            name_of("cihaz-ble-20260101-000000-011.bin"),
            None,
            "notsuz kayıt adsız kalır (ad uydurulmaz)"
        );
        // Bozuk not taramayı DÜŞÜRMEZ: liste durur, ad yalnız kaybolur.
        fs::write(analysis_path_for(&plain), "{bozuk").unwrap();
        let again = scan_library(&dir);
        assert_eq!(again.count, 2, "bozuk not listeyi boşaltmaz");
        fs::remove_dir_all(&dir).ok();
    }

    /// BÖLÜT KİMLİĞİ LİSTEDE: aynı oturumun dosyaları `sessionId` + sırayı
    /// taşır — panel bölütleri AYRI AYRI etiketleyebilsin. Künyesiz (eski)
    /// kayıt "bölütsüz" kalır; sıra uydurulmaz.
    #[test]
    fn kutuphane_bolut_kimligini_ve_sirasini_okur() {
        let dir = temp_dir("library-segment");
        let first = dir.join("cihaz-ble-20260101-000000-010.bin");
        let second = dir.join("cihaz-ble-20260101-000000-011.bin");
        let plain = dir.join("cihaz-ble-20260101-000000-012.bin");
        fs::write(&first, [1u8]).unwrap();
        fs::write(&second, [2u8]).unwrap();
        fs::write(&plain, [3u8]).unwrap();
        for (path, index) in [(&first, 1u32), (&second, 2u32)] {
            fs::write(
                meta_path_for(path),
                serde_json::json!({
                    "sessionId": "cihaz-ble-20260101-000000-010",
                    "segmentIndex": index,
                    "complete": true,
                })
                .to_string(),
            )
            .unwrap();
        }
        let lib = scan_library(&dir);
        let entry = |file: &str| {
            lib.recent
                .iter()
                .find(|entry| entry.file_name == file)
                .expect("her dosya listede")
                .clone()
        };
        let old = entry("cihaz-ble-20260101-000000-010.bin");
        assert_eq!(
            old.session_id.as_deref(),
            Some("cihaz-ble-20260101-000000-010"),
            "oturum kimliği künyeden okunur"
        );
        assert_eq!(old.segment_index, 1);
        assert_eq!(entry("cihaz-ble-20260101-000000-011.bin").segment_index, 2);
        assert_eq!(
            entry("cihaz-ble-20260101-000000-011.bin").session_id.as_deref(),
            old.session_id.as_deref(),
            "aynı oturumun bölütleri TEK kimliği paylaşır"
        );
        // Künyesiz kayıt: kimlik yok, sıra 0 — "bölüt" etiketi uydurulmaz.
        let bare = entry("cihaz-ble-20260101-000000-012.bin");
        assert_eq!(bare.session_id, None);
        assert_eq!(bare.segment_index, 0);
        assert_eq!(bare.complete, None);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn analiz_notu_operator_adini_temizler_ve_tasir() {
        let dir = temp_dir("analysis-name");
        let data = dir.join("cihaz-ble-20260101-000000-002.bin");
        fs::write(&data, [0u8; 2]).unwrap();
        // Ad kırpılır, denetim karakteri (satır sonu) atılır.
        let note = RecordingAnalysisNote {
            name: Some("  Kuzey\ntünel  ".to_string()),
            ..Default::default()
        };
        write_analysis_note(&data, note).unwrap();
        let read = read_analysis_note(&data).unwrap().expect("not okunmalı");
        assert_eq!(read.name.as_deref(), Some("Kuzeytünel"));
        // Ham kayıt değişmedi.
        assert_eq!(fs::read(&data).unwrap(), vec![0u8; 2]);

        // Boş ad `None`; uzun ad sınırda kesilir.
        assert_eq!(normalise_note_name(Some("   ".to_string())), None);
        assert_eq!(normalise_note_name(None), None);
        let long = "a".repeat(NOTE_NAME_MAX_CHARS + 20);
        assert_eq!(
            normalise_note_name(Some(long))
                .expect("ad kalmalı")
                .chars()
                .count(),
            NOTE_NAME_MAX_CHARS
        );
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn analiz_notu_gecersiz_metraji_reddeder_ve_yoksa_none_doner() {
        let dir = temp_dir("analysis-bad");
        let data = dir.join("cihaz-ble-20260101-000000-001.bin");
        fs::write(&data, [0u8; 2]).unwrap();
        assert!(read_analysis_note(&data).unwrap().is_none(), "not yoksa None");
        let bad = RecordingAnalysisNote {
            frame: Some(AnalysisFrame {
                width_m: 0.0,
                length_m: 6.3,
            }),
            ..Default::default()
        };
        let err = write_analysis_note(&data, bad).expect_err("sıfır metraj yazılmamalı");
        assert!(err.contains("Metraj geçersiz"));
        assert!(!analysis_path_for(&data).exists(), "reddedilen not dosya açmaz");
        // Metraj girilmemiş analiz de yazılabilir (çerçeve `null`).
        write_analysis_note(&data, RecordingAnalysisNote::default()).unwrap();
        let read = read_analysis_note(&data).unwrap().unwrap();
        assert!(read.frame.is_none());
        fs::remove_dir_all(&dir).ok();
    }

    // ── BÖLÜT DÖNÜŞÜ (F1): satır sınırı · carry baytı · süreklilik ──

    fn meta_of(data: &Path) -> serde_json::Value {
        let raw = fs::read_to_string(meta_path_for(data)).unwrap();
        serde_json::from_str(&raw).unwrap()
    }

    #[test]
    fn bolut_donusu_satir_sinirinda_keser_ve_carry_tasir() {
        let dir = temp_dir("rotate-basic");
        let mut rec = SessionRecorder::start_in(&dir, "ble", "", None).unwrap();
        let first = PathBuf::from(rec.status.path.clone().unwrap());
        // Son satır YARIM: `c,3` (satır sonu yok).
        rec.append(b"a,1\nb,2\nc,3").unwrap();
        assert_eq!(rec.rows, 2, "tamamlanmış satır 2");
        let status = rec
            .rotate("test bulgu".to_string(), Some(serde_json::json!({ "kind": "void" })))
            .unwrap();
        assert!(status.active, "dönüşten sonra kayıt AÇIK kalır");
        assert_eq!(status.segment_index, 2);
        assert_eq!(status.carry_bytes, 3, "yarım satır taşınır");
        assert_eq!(status.session_rows, 2, "oturum satır sayısı devredilir");
        assert_eq!(
            status.previous_path.as_deref(),
            Some(first.display().to_string().as_str())
        );
        // ESKİ dosya son `\n`de biter: yarım satır orada KALMAZ.
        assert_eq!(fs::read(&first).unwrap(), b"a,1\nb,2\n");
        // Künye: complete + dosyadan hesaplanmış sha + gerekçe/bulgu.
        let old_meta = meta_of(&first);
        assert_eq!(old_meta["complete"], true);
        assert_eq!(old_meta["rows"], 2);
        assert_eq!(old_meta["segmentIndex"], 1);
        assert_eq!(old_meta["rotatedReason"], "test bulgu");
        assert_eq!(old_meta["trigger"]["kind"], "void");
        let mut hasher = Sha256::new();
        hasher.update(fs::read(&first).unwrap());
        assert_eq!(old_meta["sha256"], hex_bytes(&hasher.finalize()));
        // YENİ dosya carry ile BAŞLAR.
        let second = PathBuf::from(rec.status.path.clone().unwrap());
        assert_ne!(second, first, "her bölüt AYRI dosya");
        assert_eq!(fs::read(&second).unwrap(), b"c,3");
        assert_eq!(meta_of(&second)["carryBytes"], 3);
        assert_eq!(meta_of(&second)["sessionId"], meta_of(&first)["sessionId"]);
        // Satır bütünlüğü: carry + kalan baytlar TEK satır olur.
        rec.append(b",4\nd,5\n").unwrap();
        assert_eq!(fs::read(&second).unwrap(), b"c,3,4\nd,5\n");
        assert_eq!(rec.rows, 2, "yeni bölütte 2 satır (c ve d)");
        let final_status = rec.stop();
        assert!(!final_status.active);
        assert_eq!(meta_of(&second)["complete"], true);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn ardisik_tetikler_kaydi_tekrar_acar_ve_zincir_kurar() {
        let dir = temp_dir("rotate-chain");
        let mut rec = SessionRecorder::start_in(&dir, "ble", "", None).unwrap();
        let mut paths = vec![PathBuf::from(rec.status.path.clone().unwrap())];
        for index in 0..3 {
            rec.append(format!("r{index}\n").as_bytes()).unwrap();
            let status = rec.rotate(format!("tetik {index}"), None).unwrap();
            assert!(status.active);
            paths.push(PathBuf::from(rec.status.path.clone().unwrap()));
        }
        assert_eq!(rec.segment_index, 4);
        assert_eq!(rec.session_rows, 3, "önceki bölütlerin satırları sayılır");
        let unique: std::collections::HashSet<_> = paths.iter().collect();
        assert_eq!(unique.len(), paths.len(), "her bölüt farklı dosya");
        // Her dosya tek satır taşır ve satır sonuyla biter.
        for path in &paths[..3] {
            let bytes = fs::read(path).unwrap();
            assert_eq!(bytes.last(), Some(&b'\n'), "kesilen bölüt satır sonunda biter");
        }
        assert_eq!(fs::read(&paths[0]).unwrap(), b"r0\n");
        let last = meta_of(&paths[2]);
        assert_eq!(last["previousSegment"], paths[1].display().to_string());
        assert_eq!(last["segmentIndex"], 3);
        rec.stop();
        fs::remove_dir_all(&dir).ok();
    }

    /// TAVAN (180 s) ZORLA KESİM: bulgu YOKKEN de bölüt kapanır.
    ///
    /// Operatör kuralı "bulgu gelince kes" olsa da dosya sonsuz büyümesin diye
    /// süre tavanı vardır (`ui/live/segmentTrigger` → `maxSegmentMs`). Tetik
    /// `None` gelir; yazıcı yine de SATIR SINIRINDA keser ve yarım satırı yeni
    /// bölüte taşır.
    #[test]
    fn tavan_kesimi_bulgu_yokken_de_satir_sinirinda_boler() {
        let dir = temp_dir("rotate-ceiling");
        let mut rec = SessionRecorder::start_in(&dir, "ble", "", None).unwrap();
        let first = PathBuf::from(rec.status.path.clone().unwrap());
        rec.append(b"a,1\nb,2\nc").unwrap();
        let status = rec.rotate("tavan 180 s".to_string(), None).unwrap();
        assert!(status.active, "tavan kesiminden sonra kayıt AÇIK kalır");
        assert_eq!(status.segment_index, 2);
        assert_eq!(status.trigger, None, "tavan kesiminde bulgu YOK");
        // Yarım satır "c" (1 bayt) yeni bölüte taşınır.
        assert_eq!(status.carry_bytes, 1, "yarım satır yeni bölüte taşınır");
        assert_eq!(fs::read(&first).unwrap(), b"a,1\nb,2\n");
        let old_meta = meta_of(&first);
        assert_eq!(old_meta["complete"], true);
        assert_eq!(old_meta["rotatedReason"], "tavan 180 s");
        assert_eq!(old_meta["trigger"], serde_json::Value::Null);
        assert_eq!(old_meta["segmentIndex"], 1);
        // Yeni bölüt carry ile başlar; aynı oturum kimliği ve sıra devam eder.
        let second = PathBuf::from(rec.status.path.clone().unwrap());
        assert_eq!(fs::read(&second).unwrap(), b"c");
        assert_eq!(meta_of(&second)["sessionId"], old_meta["sessionId"]);
        assert_eq!(meta_of(&second)["previousSegment"], first.display().to_string());
        rec.append(b",4\nd,5\n").unwrap();
        assert_eq!(fs::read(&second).unwrap(), b"c,4\nd,5\n");
        assert_eq!(rec.rows, 2, "yeni bölütte 2 tam satır");
        rec.stop();
        fs::remove_dir_all(&dir).ok();
    }

    /// AD OTURUMUN ADIDIR: operatörün başlatırken verdiği ad bölüt dönüşünde
    /// yeni dosyaya taşınır (liste her bölütü ayrı gösterir; adsız bölüt adı
    /// kaybetmiş görünmesin). Adsız kayıtta not UYDURULMAZ.
    #[test]
    fn donus_operator_adini_yeni_bolute_tasir() {
        let dir = temp_dir("rotate-name");
        let mut rec = SessionRecorder::start_in(&dir, "ble", "", None).unwrap();
        let first = PathBuf::from(rec.status.path.clone().unwrap());
        write_analysis_note(
            &first,
            RecordingAnalysisNote {
                name: Some("  Kuzey tünel ".to_string()),
                ..Default::default()
            },
        )
        .unwrap();
        rec.append(b"a,1\nb,2\n").unwrap();
        rec.rotate("bulgu".to_string(), None).unwrap();
        let second = PathBuf::from(rec.status.path.clone().unwrap());
        let note = read_analysis_note(&second)
            .unwrap()
            .expect("yeni bölütte ad notu olmalı");
        assert_eq!(note.name.as_deref(), Some("Kuzey tünel"), "ad taşınır");
        assert_eq!(
            note.file.as_deref(),
            second.file_name().and_then(|n| n.to_str()),
            "not kendi dosyasını gösterir"
        );
        assert!(note.frame.is_none(), "metraj uydurulmaz");
        // İlk bölütün adı yerinde kalır (taşıma kopyalar, silmez).
        assert_eq!(
            read_analysis_note(&first).unwrap().unwrap().name.as_deref(),
            Some("Kuzey tünel")
        );

        // ADSIZ oturumda yeni bölüt ad notu ÜRETMEZ.
        let mut plain = SessionRecorder::start_in(&dir, "ble", "", None).unwrap();
        plain.append(b"x\n").unwrap();
        plain.rotate("bulgu".to_string(), None).unwrap();
        let plain_second = PathBuf::from(plain.status.path.clone().unwrap());
        assert!(!analysis_path_for(&plain_second).exists(), "adsız bölüte not yazılmaz");
        plain.stop();
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn donus_kayit_yokken_hata_doner() {
        let dir = temp_dir("rotate-inactive");
        let mut rec = SessionRecorder::start_in(&dir, "ble", "", None).unwrap();
        rec.status.active = false;
        let err = rec.rotate("yok".to_string(), None).expect_err("kapalı kayıt dönmez");
        assert!(err.contains("açık kayıt yok"));
        fs::remove_dir_all(&dir).ok();
    }

    /// BAYT KAYBI YOK — HER ORTAMDA koşan hermetic test.
    ///
    /// Sentetik 12 sütunlu akış, 97 baytlık parçalarla (satır ortasına denk
    /// gelir) yazılır ve her ~485 baytta dönüş yapılır. Kanıtlanan: bölütlerin
    /// birleşimi ORİJİNAL baytlarla birebir aynı, kesilen her bölüt `\n` ile
    /// biter, satır toplamı korunur ve en az bir kesim SATIR ORTASINDA olur
    /// (yoksa `carry` yolu hiç sınanmamış olurdu).
    #[test]
    fn donus_bayt_kaybi_yaratmaz_her_zaman() {
        let dir = temp_dir("rotate-lossless");
        let mut rec = SessionRecorder::start_in(&dir, "ble", "", None).unwrap();
        let mut original = Vec::new();
        for i in 0..400usize {
            let line = format!(
                "{i},{},{}µ-,{}·{}\n",
                i * 7,
                i % 11,
                "x".repeat(i % 13),
                i % 3
            );
            original.extend_from_slice(line.as_bytes());
        }
        assert!(original.len() > 8_000, "akış kısa olmasın");
        let chunk = 97usize;
        let mut written = 0usize;
        let mut segments = vec![PathBuf::from(rec.status.path.clone().unwrap())];
        let mut mid_line_rotates = 0usize;
        while written < original.len() {
            let end = (written + chunk).min(original.len());
            rec.append(&original[written..end]).unwrap();
            written = end;
            let boundary = written % (chunk * 5) < chunk;
            if boundary && written < original.len() {
                if original[written - 1] != b'\n' {
                    mid_line_rotates += 1;
                }
                rec.rotate(format!("kesim {written}"), None).unwrap();
                segments.push(PathBuf::from(rec.status.path.clone().unwrap()));
            }
        }
        rec.stop();
        assert!(segments.len() >= 8, "birden çok bölüt kesilmeli");
        assert!(mid_line_rotates >= 1, "en az bir kesim satır ORTASINDA olmalı");
        let mut rebuilt = Vec::new();
        for path in &segments {
            rebuilt.extend_from_slice(&fs::read(path).unwrap());
        }
        assert_eq!(rebuilt.len(), original.len(), "bayt sayısı korunur");
        assert_eq!(rebuilt, original, "dönüş bayt kaybı/çoğalması yaratmaz");
        for path in &segments[..segments.len() - 1] {
            let bytes = fs::read(path).unwrap();
            assert_eq!(bytes.last(), Some(&b'\n'), "kesilen bölüt satır sonunda biter");
        }
        let total_rows: u64 = segments
            .iter()
            .map(|path| meta_of(path)["rows"].as_u64().unwrap_or(0))
            .sum();
        let full = original.iter().filter(|&&b| b == b'\n').count() as u64;
        assert_eq!(total_rows, full, "satır toplamı orijinalle aynı");
        fs::remove_dir_all(&dir).ok();
    }

    /// GERÇEK KAYIT: rastgele parça sınırlarından (satır ortası dahil) dönüş
    /// yapıldığında bayt KAYBI/ÇOĞALMASI olmamalı; her bölüt satır-bütün olmalı.
    ///
    /// Dosya `VOTEX_ROTATE_RECORDING` ile verilir; verilmezse en yeni kayıt
    /// denenir. Kayıt bulunamazsa test sessizce GEÇMEZ: `#[ignore]` ile
    /// varsayılan koşumdan çıkarıldı, `--ignored` ile açıkça koşulur (aşağıdaki
    /// hermetic test her zaman koşar).
    #[test]
    #[ignore = "gerçek kayıt gerekir: VOTEX_ROTATE_RECORDING veya %APPDATA%\\Votex\\recordings"]
    fn gercek_kayitta_donus_bayt_kaybi_yaratmaz() {
        let source = std::env::var_os("VOTEX_ROTATE_RECORDING")
            .map(PathBuf::from)
            .or_else(|| {
                let dir = record_dir().ok()?;
                let mut newest: Option<(u64, PathBuf)> = None;
                for entry in fs::read_dir(&dir).ok()? {
                    let path = entry.ok()?.path();
                    if !path.to_string_lossy().ends_with(".bin") {
                        continue;
                    }
                    let modified = fs::metadata(&path).ok()?.modified().ok()?;
                    let ms = modified
                        .duration_since(std::time::UNIX_EPOCH)
                        .ok()?
                        .as_millis() as u64;
                    if newest.as_ref().map(|(best, _)| ms > *best).unwrap_or(true) {
                        newest = Some((ms, path));
                    }
                }
                newest.map(|(_, path)| path)
            });
        // `--ignored` ile AÇIKÇA koşulduğunda sessiz geçiş YOK: kayıt yoksa
        // test kırmızı yanar ve ne yapılacağını söyler.
        let source = source.expect(
            "gerçek kayıt bulunamadı — VOTEX_ROTATE_RECORDING ile bir .bin verin",
        );
        eprintln!("gerçek kayıt: {}", source.display());
        let original = fs::read(&source).unwrap();
        if original.is_empty() {
            return;
        }
        let dir = temp_dir("rotate-real");
        let mut rec = SessionRecorder::start_in(&dir, "ble", "", None).unwrap();
        let mut segments = vec![PathBuf::from(rec.status.path.clone().unwrap())];
        let chunk = 4093; // satır ortasına denk gelen parça boyu
        let cut_points = [original.len() / 3, (original.len() * 2) / 3];
        let mut written = 0usize;
        let mut next_cut = 0usize;
        while written < original.len() {
            let end = (written + chunk).min(original.len());
            rec.append(&original[written..end]).unwrap();
            written = end;
            if next_cut < cut_points.len() && written >= cut_points[next_cut] {
                rec.rotate(format!("kesim {}", next_cut + 1), None).unwrap();
                segments.push(PathBuf::from(rec.status.path.clone().unwrap()));
                next_cut += 1;
            }
        }
        rec.stop();
        let mut rebuilt = Vec::new();
        for path in &segments {
            rebuilt.extend_from_slice(&fs::read(path).unwrap());
        }
        assert_eq!(rebuilt.len(), original.len(), "bayt sayısı korunur");
        assert_eq!(rebuilt, original, "dönüş bayt kaybı/çoğalması yaratmaz");
        for path in &segments[..segments.len() - 1] {
            let bytes = fs::read(path).unwrap();
            assert_eq!(bytes.last(), Some(&b'\n'), "kesilen bölüt satır sonunda biter");
        }
        let total_rows: u64 = segments
            .iter()
            .map(|path| meta_of(path)["rows"].as_u64().unwrap_or(0))
            .sum();
        let full = original.iter().filter(|&&b| b == b'\n').count() as u64;
        assert_eq!(total_rows, full, "satır toplamı orijinalle aynı");
        fs::remove_dir_all(&dir).ok();
    }
}
