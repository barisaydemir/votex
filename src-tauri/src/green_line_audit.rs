//! Yeşil hat ölçümü (normal test koşumunda ÇALIŞMAZ).
//!
//! Operatör sorusu: ELIC haritalarında tünel kanıtı sayılan yeşil hat gerçek bir
//! duvar/çatlak mı, yoksa yazılımın çizdiği tarama çizgisi mi? Bu modül ARŞİVDEKİ
//! gerçek görüntülerden `detect_wall_cues` + `extract_green_line_segments`
//! çıktısını ölçer ve karar için olgu toplar:
//!
//! - **kalınlık**: çizgiye dik yönde kaç piksel parlak? (duvar geniştir, yazılım
//!   çizgisi 1–3 px saç teli olur)
//! - **renk tekdüzeliği**: çizgi boyunca RGB standart sapması (yazılım çizgisi
//!   sabit renktir; doğal duvar/çatlak tonu değişir)
//! - **tekrar**: aynı normalize konum kaç ayrı haritada çıkıyor? (arayüz öğesi
//!   tekrar eder, saha özelliği etmez)
//! - **tünel üretimi**: segmentin tünel olarak kullanılma oranı
//!
//! ```text
//! VOTEX_ARCHIVE_DIR=%APPDATA%/Votex/archive \
//!   cargo test --manifest-path src-tauri/Cargo.toml --lib \
//!   green_line_audit -- --ignored --nocapture
//! ```

#[cfg(test)]
mod tests {
    use crate::preprocess::{detect_wall_cues, extract_green_line_segments, GreenLineSeg, WallCue};
    use image::RgbaImage;
    use sha2::{Digest, Sha256};
    use std::collections::{BTreeMap, BTreeSet};

    fn lum(p: &[u8; 4]) -> f32 {
        0.2126 * p[0] as f32 + 0.7152 * p[1] as f32 + 0.0722 * p[2] as f32
    }

    /// Çizgiye dik yönde parlak (lüminesans ≥ 120) bitişik piksel kalınlığı.
    /// Yön PİKSEL uzayında hesaplanır (normalize koordinatta eğim bozulur).
    fn line_thickness(img: &RgbaImage, x: f32, y: f32, dx: f32, dy: f32) -> f32 {
        let w = img.width() as i32;
        let h = img.height() as i32;
        let (vw, vh) = (dx * (w - 1) as f32, dy * (h - 1) as f32);
        let len = (vw * vw + vh * vh).sqrt().max(1e-6);
        let (ux, uy) = (vw / len, vh / len);
        let (px, py) = (-uy, ux);
        let cx = (x * (w - 1) as f32).round() as i32;
        let cy = (y * (h - 1) as f32).round() as i32;
        if cx < 0 || cy < 0 || cx >= w || cy >= h {
            return 0.0;
        }
        let bright = |t: f32| -> bool {
            let sx = cx + (px * t).round() as i32;
            let sy = cy + (py * t).round() as i32;
            if sx < 0 || sy < 0 || sx >= w || sy >= h {
                return false;
            }
            lum(&img.get_pixel(sx as u32, sy as u32).0) >= 120.0
        };
        // Merkezden dışa yürü: bitek parlak koşunun genişliği.
        let mut width = if bright(0.0) { 1.0 } else { 0.0 };
        for dir in [1.0f32, -1.0] {
            let mut t = 1.0;
            while t <= 6.0 && bright(dir * t) {
                width += 1.0;
                t += 1.0;
            }
        }
        width
    }

    /// Çizgi boyunca örneklenen piksellerin RGB standart sapması.
    fn line_color_std(img: &RgbaImage, seg: &GreenLineSeg) -> f32 {
        let w = (img.width() - 1).max(1) as f32;
        let h = (img.height() - 1).max(1) as f32;
        let mut samples: Vec<[f32; 3]> = Vec::new();
        for k in 0..=20 {
            let t = k as f32 / 20.0;
            let x = ((seg.x0 + (seg.x1 - seg.x0) * t) * w).round() as i32;
            let y = ((seg.y0 + (seg.y1 - seg.y0) * t) * h).round() as i32;
            if x < 0 || y < 0 || x >= img.width() as i32 || y >= img.height() as i32 {
                continue;
            }
            let p = img.get_pixel(x as u32, y as u32).0;
            samples.push([p[0] as f32, p[1] as f32, p[2] as f32]);
        }
        if samples.len() < 3 {
            return 0.0;
        }
        let n = samples.len() as f32;
        let mean = [
            samples.iter().map(|s| s[0]).sum::<f32>() / n,
            samples.iter().map(|s| s[1]).sum::<f32>() / n,
            samples.iter().map(|s| s[2]).sum::<f32>() / n,
        ];
        let var = samples
            .iter()
            .map(|s| {
                (s[0] - mean[0]).powi(2) + (s[1] - mean[1]).powi(2) + (s[2] - mean[2]).powi(2)
            })
            .sum::<f32>()
            / n;
        var.sqrt()
    }

    /// Duvar cue'ları (yeşil hat olmayan) ile aynı ölçüm — karşılaştırma tabanı.
    fn cue_stats(img: &RgbaImage, cues: &[WallCue]) -> (f32, f32, usize) {
        let walls: Vec<&WallCue> = cues.iter().filter(|c| !c.green_line).collect();
        if walls.is_empty() {
            return (0.0, 0.0, 0);
        }
        let mut thick = 0.0;
        let mut std_sum = 0.0;
        let mut n = 0usize;
        for c in walls.iter().take(24) {
            // Duvar cue'sunda yön yok: yatay/dikey iki eksende ölç, küçüğünü al.
            let t_h = line_thickness(img, c.x, c.y, 1.0, 0.0);
            let t_v = line_thickness(img, c.x, c.y, 0.0, 1.0);
            thick += t_h.min(t_v);
            let seg = GreenLineSeg {
                x0: c.x - 0.01,
                y0: c.y,
                x1: c.x + 0.01,
                y1: c.y,
                strength: c.strength,
                length: 0.02,
                thickness_px: c.thickness_px,
                band_min: c.band_min,
                band_max: c.band_max,
            };
            std_sum += line_color_std(img, &seg);
            n += 1;
        }
        (thick / n as f32, std_sum / n as f32, n)
    }

    #[test]
    #[ignore = "arşiv görüntülerinde yeşil hat istatistiği (VOTEX_ARCHIVE_DIR gerekir)"]
    fn archive_green_lines_are_measured() {
        let dir = std::env::var("VOTEX_ARCHIVE_DIR")
            .expect("VOTEX_ARCHIVE_DIR gerekli (arşiv klasörü)");
        let root = std::path::Path::new(&dir);
        let mut entries: Vec<_> = std::fs::read_dir(root)
            .expect("arşiv okunamadı")
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        entries.sort();

        let mut cases = 0usize;
        let mut duplicates = 0usize;
        let mut seen: BTreeSet<String> = BTreeSet::new();
        let mut maps_with_segments = 0usize;
        let mut segments_total = 0usize;
        let mut thickness_sum = 0.0;
        let mut std_sum = 0.0;
        let mut strength_sum = 0.0;
        let mut wall_thickness_sum = 0.0;
        let mut wall_std_sum = 0.0;
        let mut wall_samples = 0usize;
        // Aynı normalize konum kaç ayrı haritada görülüyor?
        // Kenar payı ve açı: LUT/renk şeridi kenarda durur ve dikey/yataydır;
        // saha özelliği haritanın içinde ve değişken açıdadır.
        let mut at_border = 0usize;
        let mut angle_bins = [0usize; 6]; // 0-30,30-60,60-90,90-120,120-150,150-180
        let mut positions: BTreeMap<(i32, i32, i32, i32), Vec<String>> = BTreeMap::new();
        let mut segment_lens: Vec<f32> = Vec::new();
        let mut dump: Option<(RgbaImage, [f32; 4], String)> = None;
        // Yeşil cue'ların RENK imzası: yazılım çizgisi sabit renk, doğal kolormap
        // bandı değişken renk verir.
        let mut green_cue_colors: Vec<[f32; 3]> = Vec::new();
        let mut wall_cue_colors: Vec<[f32; 3]> = Vec::new();

        for case in entries {
            let source = ["jpg", "jpeg", "png"]
                .iter()
                .map(|ext| case.join(format!("source.{ext}")))
                .find(|p| p.exists());
            let Some(source) = source else { continue };
            // AYNI GÖRÜNTÜ birden çok vakada saklanabiliyor (arşivde 51 vaka →
            // 14 tekil görüntü). Tekrarları saymak istatistiği şişirir; tekilleştir.
            let bytes = std::fs::read(&source).unwrap_or_default();
            let digest: String = Sha256::digest(&bytes)
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect();
            if !seen.insert(digest) {
                duplicates += 1;
                continue;
            }
            let Ok(img) = image::open(&source) else {
                continue;
            };
            let img = img.to_rgba8();
            let Ok((cleaned, _crop)) = crate::preprocess::clean_elic_screenshot(&img) else {
                continue;
            };
            cases += 1;
            let cues = detect_wall_cues(&cleaned);
            for c in &cues {
                let x = (c.x * (cleaned.width() - 1) as f32).round() as u32;
                let y = (c.y * (cleaned.height() - 1) as f32).round() as u32;
                let p = cleaned.get_pixel(x, y).0;
                let rgb = [p[0] as f32, p[1] as f32, p[2] as f32];
                if c.green_line {
                    green_cue_colors.push(rgb);
                } else {
                    wall_cue_colors.push(rgb);
                }
            }
            let segs = extract_green_line_segments(&cues);
            if !segs.is_empty() {
                maps_with_segments += 1;
            }
            for seg in &segs {
                segments_total += 1;
                let dx = seg.x1 - seg.x0;
                let dy = seg.y1 - seg.y0;
                let mid_x = (seg.x0 + seg.x1) * 0.5;
                let mid_y = (seg.y0 + seg.y1) * 0.5;
                thickness_sum += line_thickness(&cleaned, mid_x, mid_y, dx, dy);
                std_sum += line_color_std(&cleaned, seg);
                strength_sum += seg.strength;
                segment_lens.push(seg.length);
                let mid_x = (seg.x0 + seg.x1) * 0.5;
                let mid_y = (seg.y0 + seg.y1) * 0.5;
                if mid_x <= 0.06 || mid_x >= 0.94 || mid_y <= 0.06 || mid_y >= 0.94 {
                    at_border += 1;
                }
                let angle = (seg.y1 - seg.y0).atan2(seg.x1 - seg.x0).to_degrees().abs();
                let idx = ((angle / 30.0).floor() as usize).min(5);
                angle_bins[idx] += 1;
                let key = (
                    (seg.x0 * 25.0).round() as i32,
                    (seg.y0 * 25.0).round() as i32,
                    (seg.x1 * 25.0).round() as i32,
                    (seg.y1 * 25.0).round() as i32,
                );
                let id = case
                    .file_name()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_default();
                let hits = positions.entry(key).or_default();
                if !hits.contains(&id) {
                    hits.push(id);
                }
                if dump.is_none() {
                    dump = Some((
                        cleaned.clone(),
                        [seg.x0, seg.y0, seg.x1, seg.y1],
                        format!(
                            "{}\nx0y0=({:.3},{:.3}) x1y1=({:.3},{:.3}) len={:.2} güç={:.2}",
                            case.file_name().unwrap_or_default().to_string_lossy(),
                            seg.x0,
                            seg.y0,
                            seg.x1,
                            seg.y1,
                            seg.length,
                            seg.strength
                        ),
                    ));
                }
            }
            let (wt, ws, wn) = cue_stats(&cleaned, &cues);
            if wn > 0 {
                wall_thickness_sum += wt;
                wall_std_sum += ws;
                wall_samples += wn;
            }
        }

        segment_lens.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        let median_len = segment_lens
            .get(segment_lens.len() / 2)
            .copied()
            .unwrap_or(0.0);
        let repeated = positions.values().filter(|v| v.len() >= 3).count();
        let mut top: Vec<_> = positions.iter().collect();
        top.sort_by(|a, b| b.1.len().cmp(&a.1.len()));
        let max_repeat = top.first().map(|(_, v)| v.len()).unwrap_or(0);

        println!("\n=== YEŞİL HAT ÖLÇÜMÜ ===");
        println!(
            "tekil görüntü: {cases} (tekrar atlandı: {duplicates}) · yeşil segment bulunan harita: {maps_with_segments}"
        );        println!(
            "segment: {segments_total} · medyan uzunluk {median_len:.2} (normalize) · kenarda: {at_border} · açı kovaları: {angle_bins:?}"
        );
        if segments_total > 0 {
            println!(
                "yeşil hat: ortalama kalınlık {:.2} px · ortalama renk std {:.1} · ortalama güç {:.2}",
                thickness_sum / segments_total as f32,
                std_sum / segments_total as f32,
                strength_sum / segments_total as f32
            );
        }
        if wall_samples > 0 {
            println!(
                "duvar cue (yeşil olmayan): ortalama kalınlık {:.2} px · renk std {:.1}",
                wall_thickness_sum / wall_samples as f32,
                wall_std_sum / wall_samples as f32
            );
        }
        // Renk imzası: kanal başına ortalama ± std.
        let color_stats = |v: &[[f32; 3]]| -> (f32, f32, f32, f32) {
            if v.is_empty() {
                return (0.0, 0.0, 0.0, 0.0);
            }
            let n = v.len() as f32;
            let mean = [
                v.iter().map(|s| s[0]).sum::<f32>() / n,
                v.iter().map(|s| s[1]).sum::<f32>() / n,
                v.iter().map(|s| s[2]).sum::<f32>() / n,
            ];
            let std = (v
                .iter()
                .map(|s| {
                    (s[0] - mean[0]).powi(2) + (s[1] - mean[1]).powi(2) + (s[2] - mean[2]).powi(2)
                })
                .sum::<f32>()
                / n)
                .sqrt();
            (mean[0], mean[1], mean[2], std)
        };
        let g = color_stats(&green_cue_colors);
        let wc = color_stats(&wall_cue_colors);
        println!(
            "yeşil cue rengi: rgb({:.0},{:.0},{:.0}) ± {:.1} ({} örnek)",
            g.0,
            g.1,
            g.2,
            g.3,
            green_cue_colors.len()
        );
        println!(
            "duvar cue rengi: rgb({:.0},{:.0},{:.0}) ± {:.1} ({} örnek)",
            wc.0,
            wc.1,
            wc.2,
            wc.3,
            wall_cue_colors.len()
        );
        println!(
            "aynı normalize konumda ≥3 haritada tekrar eden segment: {repeated} · en çok tekrar: {max_repeat}"
        );
        for (key, ids) in top.iter().take(3) {
            println!(
                "  tekrar {}×: ({:.2},{:.2})→({:.2},{:.2}) örn: {}",
                ids.len(),
                key.0 as f32 / 25.0,
                key.1 as f32 / 25.0,
                key.2 as f32 / 25.0,
                key.3 as f32 / 25.0,
                ids.iter().take(4).cloned().collect::<Vec<_>>().join(", ")
            );
        }

        // En tekrar eden segmenti GERÇEKTEN GÖR: kırpma + küçültülmüş temiz görüntü
        // dosyaya yazılır (saha özelliği mi, yazılım çizgisi mi — gözle bakılır).
        if let Some((key, ids)) = top.first() {
            let out_dir = std::path::Path::new("../reports/green-line");
            let _ = std::fs::create_dir_all(out_dir);
            let seg_norm = (
                key.0 as f32 / 25.0,
                key.1 as f32 / 25.0,
                key.2 as f32 / 25.0,
                key.3 as f32 / 25.0,
            );
            for id in ids.iter().take(2) {
                let source = ["jpg", "jpeg", "png"]
                    .iter()
                    .map(|ext| root.join(id).join(format!("source.{ext}")))
                    .find(|p| p.exists());
                let Some(source) = source else { continue };
                let Ok(img) = image::open(&source) else { continue };
                let Ok((cleaned, _)) = crate::preprocess::clean_elic_screenshot(&img.to_rgba8())
                else {
                    continue;
                };
                let w = cleaned.width() as f32;
                let h = cleaned.height() as f32;
                let cx = (seg_norm.0 + seg_norm.2) * 0.5 * w;
                let cy = (seg_norm.1 + seg_norm.3) * 0.5 * h;
                let half = (w.min(h) * 0.30).max(120.0);
                let x0 = (cx - half).max(0.0) as u32;
                let y0 = (cy - half * 0.6).max(0.0) as u32;
                let x1 = (cx + half).min(w) as u32;
                let y1 = (cy + half * 0.6).min(h) as u32;
                let crop = image::imageops::crop_imm(&cleaned, x0, y0, x1 - x0, y1 - y0).to_image();
                let crop_path = out_dir.join(format!("{id}-crop.png"));
                let _ = crop.save(&crop_path);
                let full = image::imageops::resize(
                    &cleaned,
                    900,
                    ((900.0 * h) / w) as u32,
                    image::imageops::FilterType::Triangle,
                );
                let full_path = out_dir.join(format!("{id}-clean.png"));
                let _ = full.save(&full_path);
                println!(
                    "  görsel: {} · {}",
                    crop_path.display(),
                    full_path.display()
                );
            }
        }

        // En tekrar eden segmentin çevresini ASCII parlaklık haritasıyla göster:
        // saha özelliği mi, yazılım çizgisi mi — gözle karşılaştırılabilir olgu.
        if let Some((img, seg, info)) = dump {
            println!("\n--- segment çevresi (ASCII parlaklık) ---\n{info}");
            let w = img.width() as f32;
            let h = img.height() as f32;
            let cx = (seg[0] + seg[2]) * 0.5 * w;
            let cy = (seg[1] + seg[3]) * 0.5 * h;
            let half = (w.min(h) * 0.12).max(24.0);
            let cols = 56;
            let rows = 22;
            let sx = (2.0 * half / cols as f32).max(1.0);
            let sy = (2.0 * half / rows as f32).max(1.0);
            for r in 0..rows {
                let mut line = String::new();
                for c in 0..cols {
                    let x = (cx - half + c as f32 * sx).round() as i32;
                    let y = (cy - half + r as f32 * sy).round() as i32;
                    if x < 0 || y < 0 || x >= img.width() as i32 || y >= img.height() as i32 {
                        line.push(' ');
                        continue;
                    }
                    let p = img.get_pixel(x as u32, y as u32).0;
                    let l = lum(&p);
                    let green = p[1] as i32 > p[0] as i32 + 10 && p[1] as i32 > p[2] as i32 + 6;
                    line.push(if l >= 200.0 {
                        '#'
                    } else if l >= 140.0 {
                        '+'
                    } else if l >= 90.0 {
                        '-'
                    } else if green {
                        '.'
                    } else {
                        ' '
                    });
                }
                println!("{line}");
            }
            println!("#=parlak +/ açık -=orta .=yeşil zemin");
        }
    }
}
