//! SAHA ETİKETLERİ — CANLI 3D'de bir bulgunun sahada doğrulanması.
//!
//! Neden ayrı dosya: etiket bir TESPİT KURALI değil, operatörün saha notudur.
//! Motorun eşiği/ sınıfı bu dosyadan OKUNMAZ; burada yalnız "şu konumda şu
//! bulgu doğrulandı/reddedildi" kaydı durur. Bu yüzden etiket üretmek analizi
//! değiştirmez — bir sonraki kalibrasyon adımı bunu AYRI okur.
//!
//! Tek yazıcı Rust'tır (`%APPDATA%\<mod>\field_labels.json`); arayüz yalnız
//! kaydeder ve dönen yolu gösterir. İkinci bir depo (localStorage vb.) yazma:
//! iki depo olduğunda "hangi etiket geçerli" sorusu cevapsız kalır.
//!
//! Aynı yer için TEK satır: `key` = kayıt adı + 0,1 m'ye yuvarlanmış konum.
//! Yeniden işaretlemek satırı GÜNCELLER (kopya üretmez).

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::app_identity;

/// Etiket dosyası adı (program veri kökü altında).
pub const LABELS_FILE: &str = "field_labels.json";
/// Dosyada tutulan en çok etiket — sınır aşılırsa EN ESKİ satır düşer.
pub const MAX_LABELS: usize = 500;
pub const VERDICT_CONFIRMED: &str = "confirmed";
pub const VERDICT_REJECTED: &str = "rejected";

/// Tek saha etiketi. Konum ZORUNLUDUR: ölçülmemiş konum sahada bulunamaz,
/// etiketlenemez (arayüz de bu yüzden konumsuz satırda düğme açmaz).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldLabel {
    pub key: String,
    pub verdict: String,
    #[serde(default)]
    pub recording: Option<String>,
    /// Tarama başlangıcına göre konum (m) — kayıttaki cihaz koordinatı.
    pub scan_x: f64,
    pub scan_y: f64,
    #[serde(default)]
    pub width_m: Option<f64>,
    #[serde(default)]
    pub length_m: Option<f64>,
    #[serde(default)]
    pub depth_m: Option<f64>,
    /// Bulgunun türü (ör. `void`) — motorun sözcüğü, panel uydurmaz.
    #[serde(default)]
    pub kind: Option<String>,
    /// ISO zaman damgası (arayüz yazar; boş olabilir).
    #[serde(default)]
    pub at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct LabelStoreFile {
    #[serde(default)]
    entries: Vec<FieldLabel>,
}

/// ÖZET: dosyadaki etiketlerin sayımı + dosya yolu (arayüz TEK satırda yazar).
///
/// Sayım da deponun sahibinde yapılır: arayüz listeyi kendisi süzmez, yoksa
/// "kaç doğrulandı" sorusunun ikinci bir cevabı doğardı.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldLabelSummary {
    pub path: String,
    pub confirmed: usize,
    pub rejected: usize,
    pub total: usize,
}

/// Kaydetme sonucu: dosya yolu + dosyadaki toplam + satır güncellendi mi.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldLabelSaved {
    pub path: String,
    pub count: usize,
    pub updated: bool,
    pub verdict: String,
}

/// Etiket dosyasının yolu (mod klasörü: `Votex` / `VotexArtemis`).
pub fn labels_path() -> PathBuf {
    app_identity::data_root()
        .unwrap_or_else(|| PathBuf::from("."))
        .join(LABELS_FILE)
}

fn valid_verdict(verdict: &str) -> bool {
    verdict == VERDICT_CONFIRMED || verdict == VERDICT_REJECTED
}

/// Zorunlu alanları doğrular; geçersizse kayıt YAZILMAZ.
fn normalise(label: &mut FieldLabel) -> Result<(), String> {
    label.key = label.key.trim().to_string();
    label.verdict = label.verdict.trim().to_ascii_lowercase();
    if label.key.is_empty() {
        return Err("Etiket anahtarı boş — kayıt yapılmadı".into());
    }
    if !valid_verdict(&label.verdict) {
        return Err(format!(
            "Bilinmeyen etiket hükmü: {} (beklenen: {} / {})",
            label.verdict, VERDICT_CONFIRMED, VERDICT_REJECTED
        ));
    }
    if !label.scan_x.is_finite() || !label.scan_y.is_finite() {
        return Err("Konum ölçülmemiş — etiket kaydedilmez".into());
    }
    Ok(())
}

fn read_store_from(path: &Path) -> LabelStoreFile {
    let raw = match fs::read_to_string(path) {
        Ok(text) => text,
        // Dosya yok/okunamıyor: boş defter (hata değil — ilk kayıt oluşturur).
        Err(_) => return LabelStoreFile::default(),
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

fn write_store_to(path: &Path, store: &LabelStoreFile) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Etiket klasörü: {e}"))?;
    }
    let raw = serde_json::to_string_pretty(store).map_err(|e| e.to_string())?;
    fs::write(path, raw).map_err(|e| format!("Etiket dosyası: {e}"))
}

/// Defteri verilen yoldan okur (test edilebilir çekirdek).
pub fn read_labels_from(path: &Path) -> Vec<FieldLabel> {
    read_store_from(path).entries
}

/// Etiketi verilen yola yazar: aynı `key` varsa GÜNCELLER, yoksa başa ekler.
/// Dönen değer `(dosyadaki toplam, güncellendi mi)`.
pub fn save_label_to(path: &Path, mut label: FieldLabel) -> Result<(usize, bool), String> {
    normalise(&mut label)?;
    let mut store = read_store_from(path);
    let mut updated = false;
    if let Some(pos) = store.entries.iter().position(|e| e.key == label.key) {
        store.entries.remove(pos);
        updated = true;
    }
    store.entries.insert(0, label);
    while store.entries.len() > MAX_LABELS {
        store.entries.pop();
    }
    write_store_to(path, &store)?;
    Ok((store.entries.len(), updated))
}

/// Dosyadaki etiketler (arayüz işaretleri buradan geri okur).
pub fn read_labels() -> Vec<FieldLabel> {
    read_labels_from(&labels_path())
}

/// Etiket listesini sayar (test edilebilir çekirdek).
pub fn summarise(path: &Path, entries: &[FieldLabel]) -> FieldLabelSummary {
    FieldLabelSummary {
        path: path.to_string_lossy().into_owned(),
        confirmed: entries.iter().filter(|e| e.verdict == VERDICT_CONFIRMED).count(),
        rejected: entries.iter().filter(|e| e.verdict == VERDICT_REJECTED).count(),
        total: entries.len(),
    }
}

/// Dosyanın özeti (yol + doğrulanan/reddedilen sayıları).
pub fn summary() -> FieldLabelSummary {
    let path = labels_path();
    let entries = read_labels_from(&path);
    summarise(&path, &entries)
}

/// Etiketi program veri köküne yazar; yol ve toplam döner.
pub fn save_label(label: FieldLabel) -> Result<FieldLabelSaved, String> {
    let path = labels_path();
    let verdict = label.verdict.trim().to_ascii_lowercase();
    let (count, updated) = save_label_to(&path, label)?;
    Ok(FieldLabelSaved {
        path: path.to_string_lossy().into_owned(),
        count,
        updated,
        verdict,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_path(tag: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!("votex-labels-{tag}-{stamp}.json"))
    }

    fn label(key: &str, verdict: &str) -> FieldLabel {
        FieldLabel {
            key: key.into(),
            verdict: verdict.into(),
            recording: Some("cihaz-ble-20261021-145804-380.bin".into()),
            scan_x: 10.31,
            scan_y: 1.66,
            width_m: Some(0.65),
            length_m: Some(0.92),
            depth_m: Some(13.0),
            kind: Some("void".into()),
            at: "2026-10-25T12:00:00Z".into(),
        }
    }

    #[test]
    fn ayni_yer_tek_satir_kalir_ve_hukum_guncellenir() {
        let path = temp_path("upsert");
        let (count, updated) = save_label_to(&path, label("kayit.bin|10.3|1.7", VERDICT_CONFIRMED)).unwrap();
        assert_eq!(count, 1);
        assert!(!updated);
        // Aynı yer, yeni hüküm: kopya DEĞİL, güncelleme.
        let (count, updated) = save_label_to(&path, label("kayit.bin|10.3|1.7", VERDICT_REJECTED)).unwrap();
        assert_eq!(count, 1);
        assert!(updated);
        let stored = read_labels_from(&path);
        assert_eq!(stored.len(), 1);
        assert_eq!(stored[0].verdict, VERDICT_REJECTED);
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn yeni_etiket_basa_eklenir_ve_konum_korunur() {
        let path = temp_path("order");
        save_label_to(&path, label("a.bin|1.0|2.0", VERDICT_CONFIRMED)).unwrap();
        save_label_to(&path, label("a.bin|3.0|4.0", VERDICT_CONFIRMED)).unwrap();
        let stored = read_labels_from(&path);
        assert_eq!(stored.len(), 2);
        assert_eq!(stored[0].key, "a.bin|3.0|4.0");
        assert_eq!(stored[1].scan_x, 10.31);
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn bilinmeyen_hukum_ve_bos_anahtar_yazilmaz() {
        let path = temp_path("invalid");
        assert!(save_label_to(&path, label("a.bin|1.0|1.0", "belki")).is_err());
        assert!(save_label_to(&path, label("   ", VERDICT_CONFIRMED)).is_err());
        // Hiçbiri dosyaya yazılmadı.
        assert!(read_labels_from(&path).is_empty());
        assert!(!path.exists());
    }

    #[test]
    fn konumsuz_etiket_yazilmaz() {
        let path = temp_path("position");
        let mut bad = label("a.bin|0.0|0.0", VERDICT_CONFIRMED);
        bad.scan_x = f64::NAN;
        assert!(save_label_to(&path, bad).is_err());
        assert!(!path.exists());
    }

    #[test]
    fn sinir_asilinca_en_eski_duser() {
        let path = temp_path("cap");
        for i in 0..(MAX_LABELS + 3) {
            let key = format!("a.bin|{}.0|0.0", i);
            save_label_to(&path, label(&key, VERDICT_CONFIRMED)).unwrap();
        }
        let stored = read_labels_from(&path);
        assert_eq!(stored.len(), MAX_LABELS);
        // En yeni başta; en eski (i=0) düştü.
        assert_eq!(stored[0].key, format!("a.bin|{}.0|0.0", MAX_LABELS + 2));
        assert!(stored.iter().all(|e| e.key != "a.bin|0.0|0.0"));
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn bozuk_dosya_bos_defter_sayilir_ve_uzerine_yazilabilir() {
        let path = temp_path("broken");
        fs::write(&path, "{ bu json degil").unwrap();
        assert!(read_labels_from(&path).is_empty());
        let (count, _) = save_label_to(&path, label("a.bin|1.0|1.0", VERDICT_CONFIRMED)).unwrap();
        assert_eq!(count, 1);
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn yol_mod_klasorunde_ve_json_adinda() {
        let path = labels_path();
        assert!(path.ends_with(LABELS_FILE));
    }

    /// TEL BİÇİMİ kilidi: arayüz `fieldLabels.fieldLabelRecord`ın ürettiği
    /// camelCase JSON'u gönderir (`scanX`/`scanY`/`widthM`…). Alan adı kayarsa
    /// etiket sessizce yazılmazdı — burada gerçek kayıttan alınmış bir yük
    /// çözülür, yazılır ve dosyada da camelCase olduğu doğrulanır.
    #[test]
    fn arayuzun_gonderdigi_json_yazilir_ve_geri_okunur() {
        let raw = r#"{"key":"cihaz-ble-20261021-145804-380.bin|7.0|7.7","verdict":"confirmed","recording":"cihaz-ble-20261021-145804-380.bin","scanX":6.98,"scanY":7.69,"widthM":0.65,"lengthM":0.76,"depthM":18.64922488898069,"kind":"void","at":"2026-10-25T12:00:00Z"}"#;
        let label: FieldLabel = serde_json::from_str(raw).unwrap();
        assert_eq!(label.scan_x, 6.98);
        assert_eq!(label.scan_y, 7.69);
        assert_eq!(label.kind.as_deref(), Some("void"));
        let path = temp_path("wire");
        let (count, updated) = save_label_to(&path, label).unwrap();
        assert_eq!((count, updated), (1, false));
        let text = fs::read_to_string(&path).unwrap();
        assert!(text.contains("\"scanX\": 6.98"), "{text}");
        assert!(text.contains("\"verdict\": \"confirmed\""), "{text}");
        let back = read_labels_from(&path);
        assert_eq!(back[0].key, "cihaz-ble-20261021-145804-380.bin|7.0|7.7");
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn ozet_hukumleri_ayri_sayar() {
        let path = PathBuf::from("C:\\Votex\\field_labels.json");
        let entries = vec![
            label("a.bin|1.0|1.0", VERDICT_CONFIRMED),
            label("a.bin|2.0|1.0", VERDICT_CONFIRMED),
            label("a.bin|3.0|1.0", VERDICT_REJECTED),
        ];
        let summary = summarise(&path, &entries);
        assert_eq!(summary.confirmed, 2);
        assert_eq!(summary.rejected, 1);
        assert_eq!(summary.total, 3);
        assert!(summary.path.ends_with("field_labels.json"));
        // Boş defter: sayılar sıfır, yol yine yazılır (dosya yokken de söylenir).
        let empty = summarise(&path, &[]);
        assert_eq!((empty.confirmed, empty.rejected, empty.total), (0, 0, 0));
        assert!(!empty.path.is_empty());
    }

    /// `Number(null) === 0` tuzağının tel karşılığı: konum `null` gelirse
    /// kayıt çözülmez (0,0 noktasına sahte etiket yazılmaz).
    #[test]
    fn konumu_null_gelen_kayit_reddedilir() {
        let raw = r#"{"key":"a|0.0|1.0","verdict":"confirmed","scanX":null,"scanY":1.0}"#;
        assert!(serde_json::from_str::<FieldLabel>(raw).is_err());
    }
}
