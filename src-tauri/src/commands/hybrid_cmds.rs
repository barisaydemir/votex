//! HİBRİT panel girdileri — görüntü + veri dosyasını TEK diyalogda seç.
//!
//! HİBRİT sekmesinde operatör görüntüyü ve veriyi (CSV/DAT) ayrı ayrı
//! seçmek zorunda kalıyordu; iki diyalog arasında hangi dosyanın hangi
//! kaynağa gittiği karışıyordu. Bu komut tek diyalogda ÇOKLU seçim yapar ve
//! her dosyayı uzantısına göre sınıflar (image / data).
//!
//! Dosya içeriği burada okunur: görüntü base64 data URL, veri ise metin
//! (Excel base64 data URL). Böylece istemci tarafında ikinci bir dosya okuma
//! yolu açılmaz.

use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::{Deserialize, Serialize};

/// HİBRİT girdisi — görüntü ya da veri dosyası.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PickedHybridInput {
    pub file_name: String,
    /// `"image"` (png/jpg/jpeg) | `"data"` (csv/dat/tsv/txt/xlsx/xls)
    pub kind: String,
    /// image → `data:image/...;base64,...`; data → metin (Excel: base64 data URL)
    pub content: String,
    pub size_bytes: u64,
}

/// Uzantıya göre dosyayı sınıfla ve taşınacak içeriği üret.
///
/// Tek karar noktasıdır: hem görüntü (base64 data URL) hem veri (metin /
/// Excel base64) buradan çıkar. Tanınmayan uzantı `Err` döner — dosya
/// sessizce atlanmaz.
fn classify_hybrid_file(ext: &str, bytes: &[u8]) -> Result<(&'static str, String), String> {
    match super::input_file_kind(ext) {
        Some("image") => {
            let mime = if ext.trim_start_matches('.').eq_ignore_ascii_case("png") {
                "image/png"
            } else {
                "image/jpeg"
            };
            Ok(("image", format!("data:{mime};base64,{}", B64.encode(bytes))))
        }
        // CSV/DAT/TSV/TXT — metin olarak okunur. Ayrıştırıcı içeriğe bakar
        // (virgül / noktalı virgül / tab), bu yüzden `.dat` de aynı yoldan geçer.
        Some("data") => {
            let text = String::from_utf8_lossy(bytes)
                .trim_start_matches('\u{feff}')
                .to_string();
            Ok(("data", text))
        }
        Some("excel") => Ok((
            "data",
            format!(
                "data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,{}",
                B64.encode(bytes)
            ),
        )),
        Some("json") => Err(
            "JSON HİBRİT girdisi değil — görüntü (PNG/JPG) veya veri (.csv/.dat) seçin".into(),
        ),
        Some(_) => Err(
            "Bu uzantı HİBRİT girdisi değil — görüntü (PNG/JPG) veya veri (.csv/.dat) seçin".into(),
        ),
        None => Err(format!(
            "Desteklenmeyen dosya uzantısı: .{} — görüntü (PNG/JPG) veya veri (.csv/.dat) seçin",
            ext.trim_start_matches('.')
        )),
    }
}

/// Görüntü + veri dosyasını tek diyalogda seç (HİBRİT paneli).
///
/// HTML input Windows/Tauri'de açılmayabildiği için yerel diyalog kullanılır;
/// seçim iptal edilirse `Ok(None)` döner. Tanınmayan uzantı sessizce
/// atlanmaz — hangi dosyanın desteklenmediği `Err` ile bildirilir.
#[tauri::command]
pub fn pick_hybrid_inputs() -> Result<Option<Vec<PickedHybridInput>>, String> {
    let paths = rfd::FileDialog::new()
        .set_title("Votex — Görüntü + Veri (CSV/DAT) Seç")
        .add_filter(
            "Görüntü + Veri",
            &[
                "png", "jpg", "jpeg", "csv", "dat", "tsv", "txt", "xlsx", "xls",
            ],
        )
        .add_filter("Görüntü (PNG, JPG)", &["png", "jpg", "jpeg"])
        .add_filter("Veri (CSV, DAT)", &["csv", "dat", "tsv", "txt", "xlsx", "xls"])
        .pick_files();

    let Some(paths) = paths else {
        return Ok(None);
    };
    if paths.is_empty() {
        return Ok(None);
    }

    let mut inputs = Vec::with_capacity(paths.len());
    for path in paths {
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        let file_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("dosya")
            .to_string();

        let bytes =
            std::fs::read(&path).map_err(|e| format!("{file_name} okunamadı: {e}"))?;
        if bytes.is_empty() {
            return Err(format!("{file_name} boş"));
        }

        let (kind, content) = classify_hybrid_file(ext.as_str(), &bytes)
            .map_err(|e| format!("{file_name}: {e}"))?;

        inputs.push(PickedHybridInput {
            file_name,
            kind: kind.into(),
            content,
            size_bytes: bytes.len() as u64,
        });
    }

    Ok(Some(inputs))
}

#[cfg(test)]
mod tests {
    use super::classify_hybrid_file;

    #[test]
    fn dat_is_text_data() {
        let (kind, content) = classify_hybrid_file("dat", b"1,2,0,120\n3,4,0,140").expect("dat");
        assert_eq!(kind, "data");
        assert!(content.starts_with("1,2,0,120"));
    }

    #[test]
    fn utf8_bom_stripped_from_text_data() {
        let (kind, content) = classify_hybrid_file("csv", "\u{feff}x,y,z,m\n1,2,0,5".as_bytes()).expect("csv");
        assert_eq!(kind, "data");
        assert!(content.starts_with("x,y,z,m"), "BOM metnin başında kalmamalı: {content:?}");
    }

    #[test]
    fn image_becomes_data_url() {
        let (kind, content) = classify_hybrid_file("png", &[0x89, 0x50, 0x4e, 0x47]).expect("png");
        assert_eq!(kind, "image");
        assert!(content.starts_with("data:image/png;base64,"));
    }

    #[test]
    fn unknown_extension_is_reported() {
        let err = classify_hybrid_file("bin", b"x").expect_err("bilinmeyen uzantı hata vermeli");
        assert!(err.contains(".bin"));
    }
}
