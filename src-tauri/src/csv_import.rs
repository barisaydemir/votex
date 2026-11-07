//! CSV data import — piksel koordinatları + manyetik sensör değerlerinden 3D yüzey oluşturma.
//!
//! CSV formatı: x,y,z,magnetic (ilk satır başlık olabilir)
//! - x, y: Koordinatlar (piksel veya 3D scanner koordinatı)
//! - z: Derinlik koordinatı (opsiyonel)
//! - magnetic: Manyetik sensör okuma değeri
//!
//! Desteklenen formatlar:
//! - Normal virgül ayracı: `10,20,0.5,123.4`
//! - Binlik ayraçlı: `369,887,300` (virgül binlik ayracı, boşluk sütun ayracı)
//! - Tab ile ayrılmış
//! - Noktalı virgül ile ayrılmış (ELIC/Proton): ilk virgül ondalık ayraç,
//!   sonrakiler yok sayılır (`-300,000,000` → -300.0); küre CSV'lerinde
//!   koordinatlar otomatik metre'e ölçeklenir

use serde::{Deserialize, Serialize};
use calamine::{open_workbook_auto, Data, Reader};

/// CSV'den okunan tek bir veri noktası.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CsvDataPoint {
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub magnetic: f32,
}

/// ELIC/Proton küre CSV algılama bilgisi (ör. mezar1.csv: 3D küre model köşeleri).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SphereInfo {
    /// Küre yarıçapı — ham CSV biriminde
    pub radius_units: f32,
    /// Birim varsayımı: "mm" | "cm" | "m" (veya istekle gelen etiket)
    pub unit: String,
    /// Metre cinsinden yarıçap (birim varsayımı uygulandıktan sonra)
    pub radius_m: f32,
    /// En derin nokta — metre, pozitif derinlik (Z < 0 kabülü)
    pub max_depth_m: f32,
    /// Küre kabuğundaki nokta sayısı
    pub point_count: usize,
    /// Koordinatlara uygulanan metre ölçeği (1.0 = ham)
    pub scale_applied: f32,
}

/// CSV import sonucu — Surface3D'ye dönüştürülmüş veri.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CsvImportResult {
    pub points: Vec<CsvDataPoint>,
    pub point_count: usize,
    pub x_min: f32,
    pub x_max: f32,
    pub y_min: f32,
    pub y_max: f32,
    pub z_min: f32,
    pub z_max: f32,
    pub magnetic_min: f32,
    pub magnetic_max: f32,
    pub grid_w: u32,
    pub grid_h: u32,
    /// Küre CSV algılama sonucu (yalnız ELIC küre dışa aktarımlarında Some)
    pub sphere: Option<SphereInfo>,
    /// Koordinatlara uygulanan birim: "m" | "cm" | "mm" | "custom" | "" (ham)
    ///
    /// Neden sonuçta: panel "hangi birim uygulandı?" sorusunu tahmin etmeden
    /// yazar; birim seçimi olmadan gelen ızgara taraması `""` der ve arayüz
    /// metre iddiasında bulunmaz.
    pub unit: String,
    /// Koordinatlara uygulanan metre çarpanı (1.0 = ham birim)
    pub unit_scale: f32,
}

/// Tek satırı f32 değerlerine çevir.
/// Binlik ayraçları (369,887,300) otomatik algılar.
fn parse_line_values(line: &str) -> Vec<f32> {
    // Tab ile ayrılmış
    if line.contains('\t') {
        return line
            .split('\t')
            .filter_map(|s| {
                let cleaned = s.trim().replace(',', "");
                cleaned.parse::<f32>().ok()
            })
            .collect();
    }

    // Noktalı virgül ile ayrılmış (ELIC/Proton dışa aktarımı):
    // ilk virgül ondalık ayraç, sonrakiler yok sayılır — -300,000,000 → -300.0
    if line.contains(';') {
        return line
            .split(';')
            .filter_map(parse_number_first_comma_decimal)
            .collect();
    }

    // Virgül ile ayrılmış — binlik ayraç kontrolü
    let comma_count = line.matches(',').count();
    if comma_count > 3 {
        // Binlik ayraçlı: virgülleri kaldır, sonra boşlukla ayır
        let cleaned = line.replace(',', "");
        return cleaned
            .split(|c: char| c.is_whitespace())
            .filter_map(|s| s.trim().parse::<f32>().ok())
            .collect();
    }

    // Normal virgül ayracı — binlik ayraç yok
    line.split(',')
        .filter_map(|s| s.trim().parse::<f32>().ok())
        .collect()
}

/// CSV içeriğini analiz et ve veri noktalarını çıkar (ham birim — uyumluluk sarmalayıcısı).
pub fn parse_csv(content: &str) -> Result<CsvImportResult, String> {
    parse_csv_with_options(content, None)
}

/// Birim ölçeği ile CSV analizi.
///
/// `unit_scale` verilirse koordinatlar bu çarpanla metre'e ölçeklenir
/// (0.01 = santimetre) — HER CSV biçiminde geçerlidir. Verilmezse birim yalnız
/// ELIC küre CSV'lerinde kanıtla algılanır (yarıçap ≥ 100 → cm, ≥ 1000 → mm,
/// aksi halde m); kanıt yoksa koordinatlar ham kalır ve sonuç `unit: ""` der.
pub fn parse_csv_with_options(
    content: &str,
    unit_scale: Option<f32>,
) -> Result<CsvImportResult, String> {
    let mut points = Vec::new();
    let mut has_header = false;

    for (line_num, line) in content.lines().enumerate() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }

        // İlk satır başlık kontrolü — büyük/küçük harf duyarsız
        if line_num == 0 && !has_header {
            let lower = line.to_lowercase();
            if (lower.contains("x") && lower.contains("y"))
                || (lower.contains("data") && lower.contains("magnetic"))
            {
                has_header = true;
                continue;
            }
        }

        let values = parse_line_values(line);

        if values.len() < 3 {
            continue; // En az x, y, magnetic gerekli
        }

        let point = CsvDataPoint {
            x: values[0],
            y: values[1],
            z: if values.len() > 3 { values[2] } else { 0.0 },
            magnetic: if values.len() > 3 { values[3] } else { values[2] },
        };

        points.push(point);
    }

    if points.is_empty() {
        return Err("CSV'de geçerli veri noktası bulunamadı".into());
    }

    // ELIC küre algılama — ham koordinatlarda eşit yarıçaplı kabuk arar.
    //
    // Birim sözleşmesi: operatörün açık seçimi HER CSV'de geçerlidir (ızgara
    // taraması, farklı dışa aktarım). Otomatik algılama YALNIZ küre CSV'sinde
    // kanıt taşır (eşit yarıçap); kanıt yoksa koordinatlar ham kalır ve sonuç
    // `unit: ""` der — "metre" iddiası arayüzde uydurulmaz.
    let sphere_radius = detect_sphere_radius(&points);
    let (unit_name, eff_scale) = match unit_scale {
        Some(s) => (unit_name_from_scale(s), s),
        None => match sphere_radius {
            Some(r) => unit_for_radius(r),
            None => ("", 1.0),
        },
    };

    // Grid tahmini ham koordinat yayılımından — ölçeklemeden bağımsız çözünürlük
    let (grid_w, grid_h) = grid_size_for(&points);

    if eff_scale != 1.0 {
        for p in &mut points {
            p.x *= eff_scale;
            p.y *= eff_scale;
            p.z *= eff_scale;
        }
    }

    let mut result = finalize_result(points, grid_w, grid_h);
    result.unit = unit_name.to_string();
    result.unit_scale = eff_scale;
    if let Some(r) = sphere_radius {
        result.sphere = Some(SphereInfo {
            radius_units: r,
            unit: unit_name.to_string(),
            radius_m: r * eff_scale,
            max_depth_m: -result.z_min,
            point_count: result.point_count,
            scale_applied: eff_scale,
        });
    }
    Ok(result)
}

/// ELIC/Proton ';' formatı sayı okuma: ilk virgül ondalık ayraçtır,
/// sonraki virgüller yok sayılır — `-300,000,000` → -300.0, `369,887,300` → 369.8873.
fn parse_number_first_comma_decimal(s: &str) -> Option<f32> {
    let t = s.trim();
    if t.is_empty() {
        return None;
    }
    match t.split_once(',') {
        Some((int_part, rest)) => {
            let joined = format!("{}.{}", int_part, rest.replace(',', ""));
            joined.parse::<f32>().ok()
        }
        None => t.parse::<f32>().ok(),
    }
}

/// Noktalar merkez etrafında eşit yarıçaplı bir küre kabuğunda mı?
/// En az 100 nokta ve %0,5 göreli sapma koşulu aranır; başarılıysa ortalama yarıçap döner.
fn detect_sphere_radius(points: &[CsvDataPoint]) -> Option<f32> {
    if points.len() < 100 {
        return None;
    }
    let n = points.len() as f32;
    let cx = points.iter().map(|p| p.x).sum::<f32>() / n;
    let cy = points.iter().map(|p| p.y).sum::<f32>() / n;
    let cz = points.iter().map(|p| p.z).sum::<f32>() / n;
    let mut sum = 0.0f32;
    let mut dists = Vec::with_capacity(points.len());
    for p in points {
        let d = ((p.x - cx).powi(2) + (p.y - cy).powi(2) + (p.z - cz).powi(2)).sqrt();
        dists.push(d);
        sum += d;
    }
    let mean = sum / n;
    if !mean.is_finite() || mean <= 0.0 {
        return None;
    }
    let tol = mean * 0.005;
    if dists.iter().all(|d| (d - mean).abs() <= tol) {
        Some(mean)
    } else {
        None
    }
}

/// Yarıçaptan birim varsayımı: ≥1000 → mm, ≥100 → cm, aksi halde m.
fn unit_for_radius(r_units: f32) -> (&'static str, f32) {
    if r_units >= 1000.0 {
        ("mm", 0.001)
    } else if r_units >= 100.0 {
        ("cm", 0.01)
    } else {
        ("m", 1.0)
    }
}

/// Ölçek çarpanından birim etiketi.
fn unit_name_from_scale(scale: f32) -> &'static str {
    if (scale - 0.001).abs() < 1e-9 {
        "mm"
    } else if (scale - 0.01).abs() < 1e-9 {
        "cm"
    } else if (scale - 1.0).abs() < 1e-9 {
        "m"
    } else {
        "custom"
    }
}

/// Grid boyutu tahmini — koordinat yayılımından.
fn grid_size_for(points: &[CsvDataPoint]) -> (u32, u32) {
    let x_min = points.iter().map(|p| p.x).fold(f32::INFINITY, f32::min);
    let x_max = points.iter().map(|p| p.x).fold(f32::NEG_INFINITY, f32::max);
    let y_min = points.iter().map(|p| p.y).fold(f32::INFINITY, f32::min);
    let y_max = points.iter().map(|p| p.y).fold(f32::NEG_INFINITY, f32::max);
    let grid_w = ((x_max - x_min).abs().ceil() as u32).max(8).min(512);
    let grid_h = ((y_max - y_min).abs().ceil() as u32).max(8).min(512);
    (grid_w, grid_h)
}

/// İstatistikleri hesaplayıp sonucu paketler.
fn finalize_result(points: Vec<CsvDataPoint>, grid_w: u32, grid_h: u32) -> CsvImportResult {
    let point_count = points.len();
    let x_min = points.iter().map(|p| p.x).fold(f32::INFINITY, f32::min);
    let x_max = points.iter().map(|p| p.x).fold(f32::NEG_INFINITY, f32::max);
    let y_min = points.iter().map(|p| p.y).fold(f32::INFINITY, f32::min);
    let y_max = points.iter().map(|p| p.y).fold(f32::NEG_INFINITY, f32::max);
    let z_min = points.iter().map(|p| p.z).fold(f32::INFINITY, f32::min);
    let z_max = points.iter().map(|p| p.z).fold(f32::NEG_INFINITY, f32::max);
    let magnetic_min = points
        .iter()
        .map(|p| p.magnetic)
        .fold(f32::INFINITY, f32::min);
    let magnetic_max = points
        .iter()
        .map(|p| p.magnetic)
        .fold(f32::NEG_INFINITY, f32::max);

    CsvImportResult {
        points,
        point_count,
        x_min,
        x_max,
        y_min,
        y_max,
        z_min,
        z_max,
        magnetic_min,
        magnetic_max,
        grid_w,
        grid_h,
        sphere: None,
        unit: String::new(),
        unit_scale: 1.0,
    }
}

/// Excel (.xlsx) dosyasını oku ve CsvImportResult'a dönüştür.
/// Geçici dosyaya yazıp calamine ile okur.
pub fn parse_excel(content: &[u8]) -> Result<CsvImportResult, String> {
    use std::io::Write;
    
    // Geçici dosyaya yaz (calamine path istiyor)
    let temp_dir = std::env::temp_dir();
    let temp_path = temp_dir.join(format!("votex_excel_{}.xlsx", std::process::id()));
    
    let mut temp_file = std::fs::File::create(&temp_path)
        .map_err(|e| format!("Geçici dosya oluşturulamadı: {e}"))?;
    temp_file.write_all(content)
        .map_err(|e| format!("Geçici dosya yazılamadı: {e}"))?;
    drop(temp_file);
    
    // Calamine ile oku
    let mut workbook = open_workbook_auto(&temp_path)
        .map_err(|e| {
            let _ = std::fs::remove_file(&temp_path);
            format!("Excel dosyası açılamadı: {e}")
        })?;

    // İlk sayfayı al
    let sheet_name = workbook.sheet_names()
        .first()
        .cloned()
        .ok_or("Excel dosyasında sayfa bulunamadı")?;

    let range = workbook.worksheet_range(&sheet_name)
        .map_err(|e| format!("Sayfa okunamadı: {e}"))?;

    let mut points = Vec::new();

    for (r_idx, row) in range.rows().enumerate() {
        if r_idx == 0 {
            let is_header = row.iter().any(|cell| match cell {
                Data::String(s) => {
                    let lower = s.trim().to_lowercase();
                    lower.contains("x") || lower.contains("y") || lower.contains("z") || lower.contains("data") || lower.contains("magnetic") || lower.contains("sensor")
                }
                _ => false,
            });
            if is_header {
                continue;
            }
        }

        let mut row_vals = Vec::new();
        for cell in row {
            match cell {
                Data::Float(f) => row_vals.push(*f as f32),
                Data::Int(i) => row_vals.push(*i as f32),
                Data::String(s) => {
                    let cleaned = s.trim().replace(',', ".");
                    if let Ok(v) = cleaned.parse::<f32>() {
                        row_vals.push(v);
                    }
                }
                _ => {}
            }
        }

        if row_vals.len() < 3 {
            continue;
        }

        let point = CsvDataPoint {
            x: row_vals[0],
            y: row_vals[1],
            z: if row_vals.len() > 3 { row_vals[2] } else { 0.0 },
            magnetic: if row_vals.len() > 3 { row_vals[3] } else { row_vals[2] },
        };

        points.push(point);
    }

    if points.is_empty() {
        return Err("Excel dosyasında geçerli veri noktası bulunamadı".into());
    }

    let point_count = points.len();
    let x_min = points.iter().map(|p| p.x).fold(f32::INFINITY, f32::min);
    let x_max = points.iter().map(|p| p.x).fold(f32::NEG_INFINITY, f32::max);
    let y_min = points.iter().map(|p| p.y).fold(f32::INFINITY, f32::min);
    let y_max = points.iter().map(|p| p.y).fold(f32::NEG_INFINITY, f32::max);
    let z_min = points.iter().map(|p| p.z).fold(f32::INFINITY, f32::min);
    let z_max = points.iter().map(|p| p.z).fold(f32::NEG_INFINITY, f32::max);
    let magnetic_min = points.iter().map(|p| p.magnetic).fold(f32::INFINITY, f32::min);
    let magnetic_max = points.iter().map(|p| p.magnetic).fold(f32::NEG_INFINITY, f32::max);
    let grid_w = ((x_max - x_min).abs().ceil() as u32).max(8).min(512);
    let grid_h = ((y_max - y_min).abs().ceil() as u32).max(8).min(512);

    let result = CsvImportResult {
        points,
        point_count,
        x_min,
        x_max,
        y_min,
        y_max,
        z_min,
        z_max,
        magnetic_min,
        magnetic_max,
        grid_w,
        grid_h,
        sphere: None,
        // Excel'de birim seçimi yok — koordinatlar ham kalır, arayüz "m" demez.
        unit: String::new(),
        unit_scale: 1.0,
    };
    
    // Geçici dosyayı temizle
    let _ = std::fs::remove_file(&temp_path);
    
    Ok(result)
}

/// Dosya uzantısına göre CSV veya Excel olarak oku.
pub fn parse_data_file(content: &str, file_name: &str) -> Result<CsvImportResult, String> {
    let lower = file_name.to_lowercase();
    if lower.ends_with(".xlsx") || lower.ends_with(".xls") {
        // Excel dosyası — binary olarak okunmalı
        Err("Excel dosyası binary olarak okunmalı - pickExcelFile kullanın".into())
    } else {
        // CSV/TSV/TXT
        parse_csv(content)
    }
}

/// Excel bytes'larını parse et.
pub fn parse_excel_bytes(bytes: &[u8]) -> Result<CsvImportResult, String> {
    parse_excel(bytes)
}

/// CSV verisini signed field'e dönüştür.
pub fn csv_to_signed_field(
    points: &[CsvDataPoint],
    grid_w: u32,
    grid_h: u32,
    x_min: f32,
    x_max: f32,
    y_min: f32,
    y_max: f32,
    magnetic_min: f32,
    magnetic_max: f32,
) -> (Vec<f32>, Vec<u8>) {
    let n = (grid_w * grid_h) as usize;
    let mut signed_field = vec![0.0f32; n];
    let mut colors = vec![0u8; n * 3];
    let mut counts = vec![0u32; n];

    let x_range = (x_max - x_min).abs().max(1.0);
    let y_range = (y_max - y_min).abs().max(1.0);
    let m_range = (magnetic_max - magnetic_min).abs().max(1.0);

    for point in points {
        let nx = (point.x - x_min) / x_range;
        let ny = (point.y - y_min) / y_range;
        let gx = (nx * (grid_w - 1) as f32).round() as i32;
        let gy = (ny * (grid_h - 1) as f32).round() as i32;

        if gx < 0 || gy < 0 || gx >= grid_w as i32 || gy >= grid_h as i32 {
            continue;
        }

        let idx = (gy as u32 * grid_w + gx as u32) as usize;
        let normalized = 2.0 * (point.magnetic - magnetic_min) / m_range - 1.0;
        signed_field[idx] += normalized;
        counts[idx] += 1;

        let (r, g, b) = magnetic_to_rgb(point.magnetic, magnetic_min, magnetic_max);
        colors[idx * 3] = r;
        colors[idx * 3 + 1] = g;
        colors[idx * 3 + 2] = b;
    }

    for i in 0..n {
        if counts[i] > 0 {
            signed_field[i] /= counts[i] as f32;
        }
    }

    (signed_field, colors)
}

/// Manyetik değeri RGB renge dönüştür.
fn magnetic_to_rgb(value: f32, min: f32, max: f32) -> (u8, u8, u8) {
    let range = (max - min).abs().max(1.0);
    let t = (value - min) / range;

    if t < 0.3 {
        let intensity = (t / 0.3) as f32;
        let r = (20.0 + intensity * 40.0) as u8;
        let g = (60.0 + intensity * 80.0) as u8;
        let b = (180.0 + intensity * 75.0) as u8;
        (r, g, b)
    } else if t < 0.5 {
        let intensity = ((t - 0.3) / 0.2) as f32;
        let r = (40.0 + intensity * 20.0) as u8;
        let g = (140.0 + intensity * 60.0) as u8;
        let b = (60.0 + intensity * 20.0) as u8;
        (r, g, b)
    } else if t < 0.7 {
        let intensity = ((t - 0.5) / 0.2) as f32;
        let r = (180.0 + intensity * 60.0) as u8;
        let g = (140.0 - intensity * 40.0) as u8;
        let b = 40.0 as u8;
        (r, g, b)
    } else {
        let intensity = ((t - 0.7) / 0.3) as f32;
        let r = (220.0 + intensity * 35.0).min(255.0) as u8;
        let g = (60.0 + intensity * 100.0).min(255.0) as u8;
        let b = (30.0 + intensity * 80.0).min(255.0) as u8;
        (r, g, b)
    }
}

/// CSV verisinden sentez derinlik yükseklikleri oluştur.
pub fn csv_to_heights(
    signed_field: &[f32],
    grid_w: u32,
    grid_h: u32,
    depth_range_m: f32,
) -> Vec<f32> {
    let n = (grid_w * grid_h) as usize;
    let mut heights = vec![0.0f32; n];

    for i in 0..n {
        let s = signed_field[i].abs();
        heights[i] = -s * depth_range_m * 0.5;
    }

    heights
}

/// CSV verisini doğrudan Surface3D'ye dönüştürür.
/// `depth_range_m` çağıran tarafından üretilir (görüntü yoluyla aynı sözleşme:
/// `surface::depth_range_for(view, soil)`); `soil` yüzeyin toprak alanlarını doldurur.
pub fn csv_to_surface(
    csv: &CsvImportResult,
    file_name: Option<String>,
    view_mode: &str,
    map_size_m: f32,
    depth_range_m: f32,
    soil: &crate::soil_profile::SoilParams,
) -> Result<crate::surface::Surface3D, String> {
    let (signed_field, colors) = csv_to_signed_field(
        &csv.points,
        csv.grid_w,
        csv.grid_h,
        csv.x_min,
        csv.x_max,
        csv.y_min,
        csv.y_max,
        csv.magnetic_min,
        csv.magnetic_max,
    );

    let heights = csv_to_heights(&signed_field, csv.grid_w, csv.grid_h, depth_range_m);

    let z_min = heights.iter().cloned().fold(f32::INFINITY, f32::min);
    let z_max = heights.iter().cloned().fold(f32::NEG_INFINITY, f32::max);

    let map_depth_m = map_size_m * (csv.grid_h as f32 / csv.grid_w.max(1) as f32);

    Ok(crate::surface::Surface3D {
        grid_w: csv.grid_w,
        grid_h: csv.grid_h,
        heights,
        colors,
        z_min,
        z_max,
        source_w: csv.grid_w,
        source_h: csv.grid_h,
        file_name,
        cleaned_preview_base64: None,
        crop: None,
        map_size_m,
        map_width_m: map_size_m,
        map_depth_m,
        depth_range_m,
        metric_scale_calibrated: true,
        depth_scale_calibrated: true,
        render_width_units: map_size_m,
        render_depth_units: map_depth_m,
        render_depth_units_range: depth_range_m,
        view_mode: view_mode.to_string(),
        structures: crate::surface::UndergroundStructures::default(),
        edge_analysis: crate::surface::ImageEdgeAnalysis::default(),
        wall_cues: Vec::new(),
        soil_profile: soil.id.clone(),
        soil_depth_scale: soil.depth_scale,
        soil_correction_applied: soil.correction_applied,
        soil_label: soil.label_tr.clone(),
        archive_id: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_csv_with_header() {
        let csv = "x,y,z,magnetic\n10,20,0.5,123.4\n30,40,0.6,234.5\n";
        let result = parse_csv(csv).unwrap();
        assert_eq!(result.point_count, 2);
        assert_eq!(result.points[0].x, 10.0);
        assert_eq!(result.points[0].y, 20.0);
        assert_eq!(result.points[0].magnetic, 123.4);
    }

    #[test]
    fn parse_csv_without_header() {
        let csv = "10,20,0.5,123.4\n30,40,0.6,234.5\n";
        let result = parse_csv(csv).unwrap();
        assert_eq!(result.point_count, 2);
    }

    #[test]
    fn parse_csv_three_columns() {
        let csv = "10,20,123.4\n30,40,234.5\n";
        let result = parse_csv(csv).unwrap();
        assert_eq!(result.point_count, 2);
        assert_eq!(result.points[0].z, 0.0);
        assert_eq!(result.points[0].magnetic, 123.4);
    }

    #[test]
    fn parse_csv_tab_separated() {
        let csv = "10\t20\t0.5\t123.4\n30\t40\t0.6\t234.5\n";
        let result = parse_csv(csv).unwrap();
        assert_eq!(result.point_count, 2);
    }

    #[test]
    fn parse_csv_empty() {
        let csv = "";
        let result = parse_csv(csv);
        assert!(result.is_err());
    }

    #[test]
    fn parse_csv_thousands_separator() {
        // 3D tarayıcı formatı: tab ile ayrılmış, binlik ayraçlı virgüller
        let csv = "X\tY\tZ\tData\n0\t-300,000,000\t0\t369,887,300\n0\t0\t-300,000,000\t473,015,300\n";
        let result = parse_csv(csv).unwrap();
        assert_eq!(result.point_count, 2);
        assert_eq!(result.points[0].x, 0.0);
        assert_eq!(result.points[0].y, -300000000.0);
        assert_eq!(result.points[0].z, 0.0);
        assert_eq!(result.points[0].magnetic, 369887300.0);
    }

    #[test]
    fn parse_csv_comma_as_thousands() {
        // Virgül binlik ayracı olarak kullanılan format
        let csv = "0 -300,000,000 0 369,887,300\n0 0 -300,000,000 473,015,300\n";
        let result = parse_csv(csv).unwrap();
        assert_eq!(result.point_count, 2);
        assert_eq!(result.points[0].x, 0.0);
        assert_eq!(result.points[0].y, -300000000.0);
        assert_eq!(result.points[0].magnetic, 369887300.0);
    }

    #[test]
    fn parse_csv_uppercase_header() {
        // Büyük harf X/Y/Data başlık
        let csv = "X\tY\tZ\tData\n0\t-300,000,000\t0\t369,887,300\n";
        let result = parse_csv(csv).unwrap();
        assert_eq!(result.point_count, 1);
        assert_eq!(result.points[0].y, -300000000.0);
    }

    #[test]
    fn parse_csv_z_min_max() {
        let csv = "X\tY\tZ\tData\n0\t0\t0\t100\n0\t0\t-300,000,000\t200\n0\t0\t-150,000,000\t150\n";
        let result = parse_csv(csv).unwrap();
        assert_eq!(result.z_min, -300000000.0);
        assert_eq!(result.z_max, 0.0);
    }

    #[test]
    fn magnetic_to_rgb_negative() {
        let (r, _g, b) = magnetic_to_rgb(30.0, 0.0, 200.0);
        assert!(b > r);
    }

    #[test]
    fn magnetic_to_rgb_positive() {
        let (r, _g, b) = magnetic_to_rgb(180.0, 0.0, 200.0);
        assert!(r > b);
    }

    #[test]
    fn csv_to_signed_field_basic() {
        let points = vec![
            CsvDataPoint { x: 0.0, y: 0.0, z: 0.0, magnetic: 100.0 },
            CsvDataPoint { x: 10.0, y: 10.0, z: 0.0, magnetic: 200.0 },
        ];
        let (signed, colors) = csv_to_signed_field(
            &points, 10, 10, 0.0, 10.0, 0.0, 10.0, 100.0, 200.0,
        );
        assert_eq!(signed.len(), 100);
        assert_eq!(colors.len(), 300);
    }

    #[test]
    fn csv_to_heights_produces_negative() {
        let signed = vec![0.0, 0.5, -0.5, 1.0];
        let heights = csv_to_heights(&signed, 2, 2, 15.0);
        assert!(heights[1] < 0.0);
        assert!(heights[2] < 0.0);
    }

    #[test]
    fn parse_sample_magnetic_data() {
        let csv = include_str!("../../examples/sample_magnetic_data.csv");
        let result = parse_csv(csv).unwrap();
        assert!(result.point_count >= 100, "Beklenen en az 100 nokta, bulunan: {}", result.point_count);
        assert!(result.x_min >= 100.0);
        assert!(result.x_max <= 600.0);
        assert!(result.magnetic_min < 0.0);
        assert!(result.magnetic_max > 200.0);
    }

    #[test]
    fn csv_to_surface_full_pipeline() {
        let csv = include_str!("../../examples/sample_magnetic_data.csv");
        let csv_data = parse_csv(csv).unwrap();
        let soil = crate::soil_profile::resolve_params("wet_clay", true);
        let surface = csv_to_surface(&csv_data, Some("test.csv".into()), "side", 24.0, 15.0, &soil).unwrap();
        assert!(surface.grid_w >= 8);
        assert!(surface.grid_h >= 8);
        assert_eq!(surface.heights.len(), (surface.grid_w * surface.grid_h) as usize);
        assert_eq!(surface.colors.len(), (surface.grid_w * surface.grid_h * 3) as usize);
        assert_eq!(surface.view_mode, "side");
        // Toprak alanları kimlikten değil, çözümülen profilden gelir.
        assert!((surface.soil_depth_scale - 0.85).abs() < 1e-6);
        assert!(surface.soil_correction_applied);
        assert_eq!(surface.soil_profile, "wet_clay");
    }

    #[test]
    fn parse_3d_scanner_format() {
        // 3D tarayıcı formatı: tab ile ayrılmış, büyük koordinatlar
        let csv = include_str!("../../examples/sample_3d_scanner.csv");
        let result = parse_csv(csv).unwrap();
        assert_eq!(result.point_count, 20);
        // Koordinatlar çok büyük (300M)
        assert!(result.x_min <= -300000000.0);
        assert!(result.x_max >= 300000000.0);
        // Manyetik değerler de büyük
        assert!(result.magnetic_min > 100000000.0);
        assert!(result.magnetic_max > 500000000.0);
        // Z değerleri var
        assert!(result.z_min <= -300000000.0);
    }

    #[test]
    fn csv_to_signed_field_interpolation() {
        let points = vec![
            CsvDataPoint { x: 0.0, y: 0.0, z: 0.0, magnetic: 0.0 },
            CsvDataPoint { x: 10.0, y: 0.0, z: 0.0, magnetic: 100.0 },
            CsvDataPoint { x: 0.0, y: 10.0, z: 0.0, magnetic: 50.0 },
            CsvDataPoint { x: 10.0, y: 10.0, z: 0.0, magnetic: 75.0 },
        ];
        let (signed, colors) = csv_to_signed_field(
            &points, 5, 5, 0.0, 10.0, 0.0, 10.0, 0.0, 100.0,
        );
        assert_eq!(signed.len(), 25);
        assert_eq!(colors.len(), 75);
        assert!(signed[0] <= signed[24]);
    }

    #[test]
    fn magnetic_to_rgb_full_range() {
        let colors: Vec<(u8, u8, u8)> = (0..=10)
            .map(|i| {
                let v = i as f32 * 20.0;
                magnetic_to_rgb(v, 0.0, 200.0)
            })
            .collect();
        assert!(colors[0].2 > colors[0].0);
        assert!(colors[9].0 > colors[9].2);
    }

    // ── ELIC/Proton ';' formatı (ilk virgül ondalık) + küre algılama ──

    #[test]
    fn parse_semicolon_first_comma_decimal() {
        // mezar1.csv biçimi: -300,000,000 → -300.0 (ilk virgül ondalık, kalanlar yok sayılır)
        let csv = "X;Y;Z;Data\n-300,000,000;-300,000,000;0;369,887,300\n";
        let result = parse_csv(csv).unwrap();
        assert_eq!(result.point_count, 1);
        assert_eq!(result.points[0].x, -300.0);
        assert_eq!(result.points[0].y, -300.0);
        assert_eq!(result.points[0].z, 0.0);
        assert!((result.points[0].magnetic - 369.8873).abs() < 1e-4);
    }

    #[test]
    fn parse_semicolon_real_row_values() {
        // Gerçek mezar1.csv satırı: en güçlü pozitif nokta
        let csv = "-194,33110;-31,97226;-226,30342;964,78400";
        let result = parse_csv(csv).unwrap();
        assert_eq!(result.point_count, 1);
        assert!((result.points[0].x - (-194.3311)).abs() < 1e-4);
        assert!((result.points[0].y - (-31.97226)).abs() < 1e-5);
        assert!((result.points[0].z - (-226.30342)).abs() < 1e-5);
        assert!((result.points[0].magnetic - 964.784).abs() < 1e-4);
    }

    /// Fibonacci küresi CSV'si üretir (X;Y;Z;Data, yarıçap r_units).
    fn fibonacci_sphere_csv(n: usize, r_units: f32) -> String {
        let golden = std::f32::consts::PI * (3.0 - 5.0f32.sqrt());
        let mut lines = vec!["X;Y;Z;Data".to_string()];
        for i in 0..n {
            let y = 1.0 - (i as f32 / (n as f32 - 1.0)) * 2.0;
            let r = (1.0 - y * y).max(0.0).sqrt();
            let th = golden * i as f32;
            lines.push(format!(
                "{:.5};{:.5};{:.5};{}",
                th.cos() * r * r_units,
                y * r_units,
                th.sin() * r * r_units,
                i
            ));
        }
        lines.join("\n")
    }

    #[test]
    fn semicolon_sphere_csv_auto_scales_to_meters() {
        // 300 birim yarıçaplı küre (cm varsayımı → r = 3 m, mezar1.csv gibi)
        let result = parse_csv(&fibonacci_sphere_csv(257, 300.0)).unwrap();
        let s = result.sphere.expect("küre algılanmalı");
        assert_eq!(s.unit, "cm");
        assert!((s.radius_m - 3.0).abs() < 0.01, "radius_m={}", s.radius_m);
        assert!((s.scale_applied - 0.01).abs() < 1e-9);
        // koordinatlar metre'e ölçeklendi
        assert!(result.x_max <= 3.01 && result.x_min >= -3.01);
        assert!(result.z_min >= -3.01);
        assert!(s.max_depth_m > 2.9 && s.max_depth_m <= 3.01, "max_depth_m={}", s.max_depth_m);
    }

    #[test]
    fn plane_csv_not_sphere_and_unscaled() {
        let mut lines = vec!["X;Y;Z;Data".to_string()];
        for j in 0..10 {
            for i in 0..20 {
                lines.push(format!("{};{};0;{}", i * 10, j * 10, j * 20 + i));
            }
        }
        let result = parse_csv(&lines.join("\n")).unwrap();
        assert!(result.sphere.is_none());
        // düzlem verisi ölçeklenmez — ham koordinatlar korunur
        assert!((result.x_max - 190.0).abs() < 1e-4);
        assert!((result.y_max - 90.0).abs() < 1e-4);
    }

    #[test]
    fn explicit_unit_overrides_auto_detection() {
        let csv = fibonacci_sphere_csv(129, 300.0);
        // varsayılan: cm algılanır (r=300 → 3 m)
        let auto = parse_csv(&csv).unwrap();
        assert_eq!(auto.sphere.as_ref().unwrap().unit, "cm");
        // kullanıcı "m" derse: ölçek uygulanmaz, etiket "m" olur
        let forced = parse_csv_with_options(&csv, Some(1.0)).unwrap();
        let s = forced.sphere.as_ref().unwrap();
        assert_eq!(s.unit, "m");
        assert!((s.radius_m - 300.0).abs() < 0.01);
        // örneklenmiş maksimum |x| tam 300 değil ama ~%1 içinde olmalı
        assert!(forced.x_max > 294.0 && forced.x_max <= 300.01, "x_max={}", forced.x_max);
    }

    /// Açık birim seçimi HER CSV'de geçerlidir — ızgara taraması küre
    /// olmadığı için eskiden reddediliyordu ve ham santimetre koordinatları
    /// "metre" diye okunuyordu (devasa ölçüler).
    #[test]
    fn explicit_unit_applies_to_non_sphere_csv() {
        let csv = "X;Y;Z;Data\n0;0;0;10\n100;0;0;11\n0;100;0;12\n0;0;100;13";
        let cm = parse_csv_with_options(csv, Some(0.01)).unwrap();
        assert!(cm.sphere.is_none(), "ızgara taraması küre değildir");
        assert_eq!(cm.unit, "cm");
        assert!((cm.unit_scale - 0.01).abs() < 1e-9);
        assert!((cm.x_max - 1.0).abs() < 1e-4, "x_max={}", cm.x_max);
        let plain = parse_csv(&csv).unwrap();
        assert_eq!(plain.unit, "", "kanıt yoksa birim iddia edilmez");
        assert!((plain.unit_scale - 1.0).abs() < 1e-9);
        assert!((plain.x_max - 100.0).abs() < 1e-4);
    }

    #[test]
    fn applied_unit_is_reported_on_sphere_result() {
        let auto = parse_csv(&fibonacci_sphere_csv(129, 300.0)).unwrap();
        assert_eq!(auto.unit, "cm");
        assert!((auto.unit_scale - 0.01).abs() < 1e-9);
        let forced = parse_csv_with_options(&fibonacci_sphere_csv(129, 3.0), Some(1.0)).unwrap();
        assert_eq!(forced.unit, "m");
        assert!((forced.unit_scale - 1.0).abs() < 1e-9);
    }
}
