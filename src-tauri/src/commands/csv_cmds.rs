//! CSV data import Tauri komutları.

use crate::csv_import;
use tauri::State;
use base64::{engine::general_purpose::STANDARD as B64, Engine};

use super::AppState;

/// CSV import isteği.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CsvImportRequest {
    /// CSV dosya içeriği (ham metin)
    pub csv_content: String,
    /// Dosya adı (opsiyonel)
    pub file_name: Option<String>,
    /// Çekim tipi: "top" veya "side"
    #[serde(default = "default_view_mode")]
    pub view_mode: String,
    /// Harita boyutu (metre), varsayılan 24
    #[serde(default = "default_map_size")]
    pub map_size_m: f32,
    /// ELIC küre CSV birim varsayımı: "mm" | "cm" | "m" — None = otomatik
    /// algılama (yarıçap ≥100 → cm, ≥1000 → mm, aksi m). Yalnız ';' formatı +
    /// eş-yarıçaplı küre CSV'lerinde koordinat ölçeklemesini etkiler.
    #[serde(default)]
    pub unit: Option<String>,
}

fn default_view_mode() -> String {
    "side".into()
}

fn default_map_size() -> f32 {
    24.0
}

/// Birim etiketini ölçek çarpanına çevirir (bilinmeyen/None → otomatik algılama).
fn unit_scale(unit: &Option<String>) -> Result<Option<f32>, String> {
    match unit.as_deref() {
        Some("mm") => Ok(Some(0.001)),
        Some("cm") => Ok(Some(0.01)),
        Some("m") => Ok(Some(1.0)),
        Some(_) => Err("Birim mm, cm veya m olmalıdır".into()),
        None => Ok(None),
    }
}

/// CSV verisini analiz et (önizleme için).
///
/// Sadece parse eder, 3D yüzey oluşturmaz.
#[tauri::command]
pub fn analyze_csv_data(req: CsvImportRequest) -> Result<csv_import::CsvImportResult, String> {
    if req.csv_content.trim().is_empty() {
        return Err("CSV içeriği boş".into());
    }

    let is_excel = req
        .file_name
        .as_deref()
        .map(|n| n.to_lowercase().ends_with(".xlsx") || n.to_lowercase().ends_with(".xls"))
        .unwrap_or(false)
        || req.csv_content.starts_with("data:application/")
        || req.csv_content.contains(";base64,");

    let scale = unit_scale(&req.unit)?;
    if is_excel {
        if scale.is_some() {
            return Err("Birim seçimi yalnız CSV dosyalarında desteklenir".into());
        }
        let raw = req
            .csv_content
            .split(',')
            .last()
            .unwrap_or(&req.csv_content)
            .trim();
        let bytes = B64
            .decode(raw)
            .map_err(|e| format!("Base64 çözülemedi: {e}"))?;
        csv_import::parse_excel(&bytes)
    } else {
        csv_import::parse_csv_with_options(&req.csv_content, scale)
    }
}

/// CSV veya Excel verisinden 3D yüzey oluştur.
#[tauri::command]
pub fn build_surface_from_csv(
    _state: State<'_, AppState>,
    req: CsvImportRequest,
) -> Result<crate::surface::Surface3D, String> {
    if req.csv_content.trim().is_empty() {
        return Err("Veri içeriği boş".into());
    }

    let is_excel = req
        .file_name
        .as_deref()
        .map(|n| n.to_lowercase().ends_with(".xlsx") || n.to_lowercase().ends_with(".xls"))
        .unwrap_or(false)
        || req.csv_content.starts_with("data:application/")
        || req.csv_content.contains(";base64,");

    let scale = unit_scale(&req.unit)?;
    if is_excel && scale.is_some() {
        return Err("Birim seçimi yalnız CSV dosyalarında desteklenir".into());
    }

    let csv = if is_excel {
        let raw = req
            .csv_content
            .split(',')
            .last()
            .unwrap_or(&req.csv_content)
            .trim();
        let bytes = B64
            .decode(raw)
            .map_err(|e| format!("Base64 çözülemedi: {e}"))?;
        csv_import::parse_excel(&bytes)?
    } else {
        csv_import::parse_csv_with_options(&req.csv_content, scale)?
    };

    if csv.point_count < 4 {
        return Err(format!(
            "Yetersiz veri noktası: {} (en az 4 gerekli)",
            csv.point_count
        ));
    }

    // 0.4.188 görüntü yolu mantığı: derinlik tabanı çekim tipinden (yan 15 / dik 30 m),
    // çarpan toprak profilden gelir — istemcinin gönderdiği derinlik aralığı kullanılmaz.
    let settings = crate::app_settings::load_settings();
    let soil = crate::soil_profile::resolve_params(
        settings.soil_profile.as_str(),
        settings.soil_correction_enabled,
    );
    let depth_range_m = crate::surface::depth_range_for(&req.view_mode, &soil);

    let surface = csv_import::csv_to_surface(
        &csv,
        req.file_name,
        &req.view_mode,
        req.map_size_m,
        depth_range_m,
        &soil,
    )?;

    Ok(surface)
}

/// CSV dosyasını oku ve analiz et (native dosya diyalogu ile).
#[tauri::command]
pub fn pick_csv_file() -> Result<Option<super::dto::PickedCsvFile>, String> {
    let path = rfd::FileDialog::new()
        .set_title("Votex — Veri Dosyası Seç (CSV, DAT veya Excel)")
        .add_filter("Veri Dosyası", &["csv", "dat", "tsv", "txt", "xlsx", "xls"])
        .pick_file();

    let Some(path) = path else {
        return Ok(None);
    };

    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("data.csv")
        .to_string();

    if ext == "xlsx" || ext == "xls" {
        // Excel dosyası — binary oku ve base64 olarak döndür
        let bytes = std::fs::read(&path)
            .map_err(|e| format!("Dosya okunamadı: {e}"))?;
        if bytes.is_empty() {
            return Err("Dosya boş".into());
        }
        let b64 = B64.encode(&bytes);
        Ok(Some(super::dto::PickedCsvFile {
            file_name,
            content: format!("data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,{b64}"),
        }))
    } else {
        // CSV/TSV/TXT — metin olarak oku
        let content = std::fs::read_to_string(&path)
            .map_err(|e| format!("Dosya okunamadı: {e}"))?;
        if content.is_empty() {
            return Err("Dosya boş".into());
        }
        Ok(Some(super::dto::PickedCsvFile {
            file_name,
            content,
        }))
    }
}

/// Excel bytes'larını parse et (base64 decode edilmiş).
#[tauri::command]
pub fn parse_excel_data(base64_content: String) -> Result<csv_import::CsvImportResult, String> {
    let raw = base64_content
        .split(',')
        .last()
        .unwrap_or(&base64_content)
        .trim();
    let bytes = B64
        .decode(raw)
        .map_err(|e| format!("Base64 çözülemedi: {e}"))?;
    csv_import::parse_excel(&bytes)
}

/// Legacy3DMag dik çekim JSON — anomali + olası yapı şekilleri (CSV yolundan ayrı).
#[tauri::command]
pub fn analyze_legacy_dik_json(
    content: String,
    file_name: Option<String>,
    scan_step_count: Option<u32>,
    scan_step_spacing_m: Option<f32>,
    depth_params: Option<crate::legacy_mag_json::LegacyDepthParams>,
) -> Result<crate::legacy_mag_json::LegacyDikResult, String> {
    if content.trim().is_empty() {
        return Err("JSON içeriği boş".into());
    }
    if !crate::legacy_mag_json::looks_like_legacy_dik(content.as_str(), file_name.as_deref()) {
        return Err(format!(
            "Bu dosya Legacy3DMag dik çekim formatında değil{}",
            file_name
                .as_deref()
                .map(|n| format!(" ({n})"))
                .unwrap_or_default()
        ));
    }
    if scan_step_count.unwrap_or(0) > 10000 {
        return Err("Adım sayısı 10000 değerinden büyük olamaz".into());
    }
    if let Some(spacing) = scan_step_spacing_m {
        if !spacing.is_finite() || spacing <= 0.0 || spacing > 1000.0 {
            return Err("Yatay adım ölçüsü 0'dan büyük ve 1000 m'den küçük olmalıdır".into());
        }
    }
    let params = depth_params
        .unwrap_or_else(|| crate::app_settings::load_settings().legacy_depth_params)
        .clamped();
    crate::legacy_mag_json::analyze_legacy_dik_with_options(
        &content,
        scan_step_count,
        scan_step_spacing_m,
        params,
    )
}

/// Legacy dik JSON — Zero-Order Median Leveling (heading-error / zig-zag striping).
#[tauri::command]
pub fn level_legacy_mag_json(
    content: String,
) -> Result<crate::legacy_mag_json::LegacyLevelResult, String> {
    if content.trim().is_empty() {
        return Err("JSON içeriği boş".into());
    }
    crate::legacy_mag_json::level_legacy_mag_json(&content)
}

/// Legacy dik çekim girdisi — JSON ya da ölçüm metni (CSV/DAT).
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PickedLegacyInput {
    pub file_name: String,
    /// `"json"` (Legacy3DMag dik çekimi) | `"data"` (CSV/DAT/TSV/TXT ölçüm metni)
    pub kind: String,
    pub content: String,
}

/// Ölçüm metnini oku: ikili bayt sessizce metne çevrilmez.
///
/// `.dat` çoğu cihazda CSV benzeri metindir; ham binary bir dökümse UTF-8
/// kaybıyla "sayı" uydurmak yerine açık hata verilir. BOM atılır.
fn legacy_text_from_bytes(bytes: &[u8]) -> Result<String, String> {
    if bytes.is_empty() {
        return Err("Dosya boş".into());
    }
    if bytes.iter().take(4096).any(|b| *b == 0) {
        return Err(
            "Dosya metin değil (ikili baytlar içeriyor) — CSV/DAT metin dışa aktarımı seçin"
                .into(),
        );
    }
    let text = String::from_utf8_lossy(bytes)
        .trim_start_matches('\u{feff}')
        .to_string();
    if text.trim().is_empty() {
        return Err("Dosya boş".into());
    }
    Ok(text)
}

/// Uzantı → legacy girdi türü. Ortak sınıflandırma `input_file_kind`tir;
/// burada yalnız legacy'nin kabul ettiği iki tür kapıdan geçirilir.
fn legacy_kind_for_extension(ext: &str) -> Result<&'static str, String> {
    match super::input_file_kind(ext) {
        Some("json") => Ok("json"),
        Some("data") => Ok("data"),
        _ => Err(format!(
            "Desteklenmeyen dosya uzantısı: .{} — JSON veya CSV/DAT seçin",
            ext.trim_start_matches('.')
        )),
    }
}

/// Legacy dik çekim girdisi seç (JSON · CSV · DAT).
///
/// TEK kapı: LEGACY3DMAG paneli buradan okur. JSON doğrudan analiz hattına
/// gider; CSV/DAT metni istemcide legacy `scan` tablosuna çevrilir (tek
/// dönüşüm: `ui/viewer/legacyMeasurementImport.js`) ve AYNI analiz hattına
/// girer — ikinci bir analiz yolu yok.
#[tauri::command]
pub fn pick_legacy_input() -> Result<Option<PickedLegacyInput>, String> {
    let path = rfd::FileDialog::new()
        .set_title("VotexArtemis — dik çekim dosyası (JSON / CSV / DAT)")
        .add_filter("Legacy dik JSON", &["json"])
        .add_filter("Ölçüm verisi (CSV, DAT)", &["csv", "dat", "tsv", "txt"])
        .add_filter("Tüm dosyalar", &["*"])
        .pick_file();

    let Some(path) = path else {
        return Ok(None);
    };

    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let kind = legacy_kind_for_extension(&ext)?;
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("legacy_dik")
        .to_string();
    let bytes = std::fs::read(&path).map_err(|e| format!("Dosya okunamadı: {e}"))?;
    let content = legacy_text_from_bytes(&bytes)?;

    if kind == "json" && !crate::legacy_mag_json::looks_like_legacy_dik(&content, Some(&file_name)) {
        return Err(
            "Bu dosya Legacy3DMag dik çekim JSON'u değil (metadata + scan gerekli)".into(),
        );
    }

    Ok(Some(PickedLegacyInput {
        file_name,
        kind: kind.into(),
        content,
    }))
}

/// Legacy dik JSON dosyası seç.
///
/// Case Package içe aktarma bu kapıyı kullanır (paket yalnız JSON'dur);
/// CSV/DAT seçimi `pick_legacy_input`tan geçer.
#[tauri::command]
pub fn pick_legacy_dik_json() -> Result<Option<super::dto::PickedCsvFile>, String> {
    let path = rfd::FileDialog::new()
        .set_title("Votex — Dik çekim (Legacy3DMag JSON)")
        .add_filter("Legacy dik JSON", &["json"])
        .add_filter("Tüm dosyalar", &["*"])
        .pick_file();

    let Some(path) = path else {
        return Ok(None);
    };

    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("legacy_dik.json")
        .to_string();

    let content =
        std::fs::read_to_string(&path).map_err(|e| format!("Dosya okunamadı: {e}"))?;
    if content.trim().is_empty() {
        return Err("Dosya boş".into());
    }
    if !crate::legacy_mag_json::looks_like_legacy_dik(&content, Some(&file_name)) {
        return Err(
            "Bu dosya Legacy3DMag dik çekim formatında görünmüyor (metadata + scan gerekli)"
                .into(),
        );
    }
    Ok(Some(super::dto::PickedCsvFile { file_name, content }))
}

#[cfg(test)]
mod legacy_input_tests {
    use super::{legacy_kind_for_extension, legacy_text_from_bytes};

    #[test]
    fn json_and_csv_dat_are_accepted_kinds() {
        assert_eq!(legacy_kind_for_extension("json").unwrap(), "json");
        assert_eq!(legacy_kind_for_extension("csv").unwrap(), "data");
        assert_eq!(legacy_kind_for_extension("dat").unwrap(), "data");
        assert_eq!(legacy_kind_for_extension("tsv").unwrap(), "data");
    }

    #[test]
    fn unknown_extension_is_reported() {
        let err = legacy_kind_for_extension("exe").expect_err("exe reddedilmeli");
        assert!(err.contains(".exe"), "uzantı hata metninde olmalı: {err}");
    }

    #[test]
    fn dat_text_is_read_and_bom_stripped() {
        let text = legacy_text_from_bytes("\u{feff}x,y,z,magnetic\n1,2,0,120\n".as_bytes())
            .expect("metin okunmalı");
        assert!(text.starts_with("x,y,z,magnetic"), "BOM kalmamalı: {text:?}");
    }

    #[test]
    fn binary_dat_is_refused_not_decoded() {
        let err = legacy_text_from_bytes(&[0x00, 0x01, 0x02, 0x00])
            .expect_err("ikili bayt reddedilmeli");
        assert!(err.contains("metin değil"), "{err}");
    }

    #[test]
    fn empty_file_is_refused() {
        assert!(legacy_text_from_bytes(b"").is_err());
        assert!(legacy_text_from_bytes(b"   \n").is_err());
    }

    /// Dönüşüm sözleşmesi: `legacyMeasurementImport.js`in ürettiği belge
    /// (skaler -> bx, by/bz = 0, metre konum) legacy motorunda kabul edilmeli.
    /// İki taraf ayrı dillerde; şekil bozulursa burada düşer.
    #[test]
    fn scalar_scan_document_is_accepted_by_legacy_engine() {
        let mut rows = Vec::new();
        for gy in 0..6 {
            for gx in 0..6 {
                let near = (gx as i32 - 2).abs() <= 1 && (gy as i32 - 3).abs() <= 1;
                let peak = gx == 2 && gy == 3;
                let mag = 100.0 + if peak { 900.0 } else if near { 40.0 } else { 0.0 };
                rows.push(format!("[{mag},0,0,{gx}.0,{gy}.0]"));
            }
        }
        let doc = format!(
            r#"{{"version":"1.0","metadata":{{"version":"1.0","device_code":"olcum","x_meters":5.0,"y_meters":5.0}},"scan":{{"columns":["bx","by","bz","pos_x","pos_y"],"data":[{}]}},"import":{{"kind":"csv","unit":"m","channels":"scalar"}}}}"#,
            rows.join(",")
        );
        let result = crate::legacy_mag_json::analyze_legacy_dik_with_options(
            &doc,
            None,
            None,
            crate::legacy_mag_json::LegacyDepthParams::default(),
        )
        .expect("olcum belgesi legacy motorunda kabul edilmeli");
        assert!(!result.scan_steps.is_empty(), "adim listesi bos olmamali");
        assert_eq!(result.scan_steps.iter().map(|s| s.point_count).sum::<usize>(), 36);
    }

    /// Otomatik geçişler (`legacyScanPasses.js` -> `segment_ranges`) motorda
    /// adım listesini matris olmadan kurmalı: 36 nokta, 3 geçiş.
    #[test]
    fn segment_ranges_set_scan_steps_without_matrix() {
        let mut rows = Vec::new();
        for gy in 0..6 {
            for gx in 0..6 {
                let mag = 100.0 + (gx as f32) * 10.0 + gy as f32;
                rows.push(format!("[{mag},0,0,{gx}.0,{gy}.0]"));
            }
        }
        let doc = format!(
            r#"{{"version":"1.0","metadata":{{"x_meters":5.0,"y_meters":5.0}},"scan":{{"columns":["bx","by","bz","pos_x","pos_y"],"data":[{}]}},"segment_ranges":[[0,12],[12,24],[24,36]]}}"#,
            rows.join(",")
        );
        let result = crate::legacy_mag_json::analyze_legacy_dik_with_options(
            &doc,
            None,
            None,
            crate::legacy_mag_json::LegacyDepthParams::default(),
        )
        .expect("segmentli olcum belgesi kabul edilmeli");
        assert_eq!(result.scan_steps.len(), 3, "matris girilmeden 3 gecis beklenir");
        assert_eq!(result.scan_steps.iter().map(|s| s.point_count).sum::<usize>(), 36);
    }

    /// Dikdörtgen olmayan tarama (10/10/9): belge geçiş başına GERÇEK adım
    /// sayısını (`segment_steps`) taşır. Matris çarpımı 10×3 = 30 istense de
    /// motor 29 adım kurar ve son geçiş 9 adım kalır — eksik hücre boştur,
    /// ölçüm uydurulmaz.
    #[test]
    fn segment_steps_keep_uneven_passes_at_full_length() {
        let mut rows = Vec::new();
        for pass in 0..3 {
            let count = if pass == 2 { 9 } else { 10 };
            for i in 0..count {
                let y = if pass % 2 == 0 { i } else { count - 1 - i };
                rows.push(format!("[{}.0,0,0,{}.0,{}.0]", 100 + i, pass, y));
            }
        }
        assert_eq!(rows.len(), 29);
        let doc = format!(
            r#"{{"version":"1.0","metadata":{{"x_meters":3.0,"y_meters":10.0}},"scan":{{"columns":["bx","by","bz","pos_x","pos_y"],"data":[{}]}},"segment_ranges":[[0,10],[10,20],[20,29]],"segment_steps":[10,10,9]}}"#,
            rows.join(",")
        );
        let result = crate::legacy_mag_json::analyze_legacy_dik_with_options(
            &doc,
            Some(30),
            None,
            crate::legacy_mag_json::LegacyDepthParams::default(),
        )
        .expect("eksik hücreli tarama reddedilmemeli");
        assert_eq!(result.scan_steps.len(), 29, "10/10/9 -> 29 adım");
        assert_eq!(result.scan_steps.iter().map(|s| s.point_count).sum::<usize>(), 29);
        assert_eq!(result.scan_steps[9].point_count, 1);
        assert_eq!(result.scan_steps[10].point_count, 1);
        // Son geçiş 9 adım: 29. adımdan sonra boş hücre için adım ÜRETİLMEZ.
        assert_eq!(result.scan_steps[28].point_count, 1);
    }

}
