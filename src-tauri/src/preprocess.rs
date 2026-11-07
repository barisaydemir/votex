//! Proton ELIC ekran görüntüsü temizleme:
//! - Sol HUD / renk skalası
//! - Alt Windows görev çubuğu (koyu + yarı saydam)
//! - Üst Windows başlık / pusola şeridi

use image::{Rgba, RgbaImage};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CropInfo {
    pub left: u32,
    pub top: u32,
    pub right: u32,
    pub bottom: u32,
    pub cleaned_w: u32,
    pub cleaned_h: u32,
}

/// Ekran görüntüsünden HUD + görev çubuğunu kırp.
pub fn clean_elic_screenshot(img: &RgbaImage) -> Result<(RgbaImage, CropInfo), String> {
    let w = img.width();
    let h = img.height();
    if w < 64 || h < 64 {
        return Err("Görüntü çok küçük".into());
    }

    let left = detect_left_hud_width(img);
    let bottom = detect_taskbar_height(img);
    let top = detect_top_hud_height(img, left);
    let right = detect_right_margin(img, left, top, bottom);

    let x0 = left.min(w.saturating_sub(32));
    let y0 = top.min(h.saturating_sub(32));
    let x1 = w.saturating_sub(right).max(x0 + 16);
    let y1 = h.saturating_sub(bottom).max(y0 + 16);

    let cw = x1 - x0;
    let ch = y1 - y0;
    // Remove recognized instrument overlays before wall cues / field extraction.
    // Keep crop detection on the original so HUD removal cannot shift coordinates.
    let mut analysis_image = img.clone();
    remove_elic_instrument_hud(&mut analysis_image);
    let cleaned = image::imageops::crop_imm(&analysis_image, x0, y0, cw, ch).to_image();

    Ok((
        cleaned,
        CropInfo {
            left: x0,
            top: y0,
            right,
            bottom,
            cleaned_w: cw,
            cleaned_h: ch,
        },
    ))
}

/// Recognize the compass ruler and the paired Depth lines, then replace only
/// their pale strokes with local colour estimates. This is not a material mask:
/// highly saturated red/orange/blue pixels and broad white interiors remain intact.
/// Pale map edges within a recognized HUD region may also be interpolated; this
/// conservative heuristic does not claim perfect separation of overlapping data.
/// Hidden measurements cannot be recovered; interpolation is display-derived.
pub fn remove_elic_instrument_hud(img: &mut RgbaImage) -> u32 {
    let (w, h) = (img.width(), img.height());
    if w < 320 || h < 200 { return 0; }
    let pale = |p: &[u8; 4]| luminance(p) > 125.0 && saturation(p) < 0.18;
    // Antialiased Depth lines can be green/yellow tinted. Recognize thin
    // luminance ridges as well as white strokes; do not mask flat pale terrain.
    let ridge = |x: u32, y: u32| {
        let p = img.get_pixel(x,y).0;
        let l = luminance(&p);
        if l < 90.0 || saturation(&p) >= 0.80 { return false; }
        let horizontal = y >= 3 && y + 3 < h
            && l > luminance(&img.get_pixel(x,y-3).0) + 8.0
            && l > luminance(&img.get_pixel(x,y+3).0) + 8.0;
        let vertical = x >= 3 && x + 3 < w
            && l > luminance(&img.get_pixel(x-3,y).0) + 8.0
            && l > luminance(&img.get_pixel(x+3,y).0) + 8.0;
        horizontal || vertical
    };
    let longest = |y: u32, x0: u32, x1: u32| -> Option<(u32, u32)> {
        let mut start = None;
        let mut last = x0;
        let mut best = (0, 0);
        for x in x0..x1.min(w) {
            if pale(&img.get_pixel(x, y).0) || ridge(x,y) {
                let a = *start.get_or_insert(x);
                last = x;
                if x - a > best.1 - best.0 { best = (a, x); }
            } else if start.is_some() && x.saturating_sub(last) > 4 {
                start = None;
            }
        }
        if best.1 > best.0 { Some(best) } else { None }
    };
    let mut regions = Vec::new();
    // Compass: a long upper ruler, not an arbitrary bright object in the map.
    for y in h / 20..h / 6 {
        if let Some((a, b)) = longest(y, w / 5, w * 4 / 5) {
            if b - a > w * 35 / 100 {
                regions.push((a.saturating_sub(12), y.saturating_sub(h / 14),
                    (b + 12).min(w), (y + h / 35).min(h)));
                break;
            }
        }
    }
    // Depth marker: two long parallel lines AND the adjoining upright.
    let mut lines = Vec::new();
    for y in h / 3..h * 3 / 5 {
        if let Some((a, b)) = longest(y, w * 54 / 100, w * 76 / 100) {
            if b - a > w / 10 && lines.last().map_or(true, |&(prev, _, _)| y > prev + 5) {
                lines.push((y, a, b));
            }
        }
    }
    'pair: for &(y, a, b) in &lines {
        for &(y2, _a2, b2) in &lines {
            if y2 <= y + h / 100 || y2 > y + h / 15 || b.abs_diff(b2) > 12 { continue; }
            let top = y.saturating_sub(h / 9);
            let upright = (a.saturating_sub(8)..(a + 9).min(w)).any(|x| {
                let n = (top..y).filter(|&yy| pale(&img.get_pixel(x, yy).0) || ridge(x,yy)).count();
                n as u32 > (y - top) * 3 / 5
            });
            if upright {
                regions.push((a.saturating_sub(w / 10), top, (b.max(b2) + 8).min(w),
                    (y2 + 10).min(h)));
                break 'pair;
            }
        }
    }
    if regions.is_empty() { return 0; }
    let source = img.clone();
    let mut mask = vec![false; (w * h) as usize];
    for (x0, y0, x1, y1) in regions {
        for y in y0..y1 { for x in x0..x1 {
            let pixel = source.get_pixel(x, y).0;
            // Ridge evidence can locate tinted HUD geometry, but keep every
            // chromatic map pixel untouched: only neutral pale overlay strokes
            // are safe to replace automatically.
            if !pale(&pixel) { continue; }
            // A broad solid white patch is map evidence, not a thin HUD stroke.
            let mut dense = 0;
            for dy in -3i32..=3 { for dx in -3i32..=3 {
                let (xx, yy) = (x as i32 + dx, y as i32 + dy);
                if xx >= 0 && yy >= 0 && xx < w as i32 && yy < h as i32
                    && pale(&source.get_pixel(xx as u32, yy as u32).0) { dense += 1; }
            }}
            if dense < 35 { mask[(y * w + x) as usize] = true; }
        }}
    }
    let mut changed = 0;
    for y in 0..h { for x in 0..w {
        if !mask[(y * w + x) as usize] { continue; }
        let mut neighbours = Vec::new();
        for (dx, dy) in [(1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,1),(1,-1),(-1,-1)] {
            for r in 1..=16 {
                let (xx, yy) = (x as i32 + dx * r, y as i32 + dy * r);
                if xx < 0 || yy < 0 || xx >= w as i32 || yy >= h as i32 { break; }
                let p = source.get_pixel(xx as u32, yy as u32).0;
                if !mask[(yy as u32 * w + xx as u32) as usize] && !pale(&p) {
                    neighbours.push(p); break;
                }
            }
        }
        if neighbours.len() < 3 { continue; }
        // Select an actual nearby RGB sample, rather than mixing opposite
        // polarities into a new colour not present in the source.
        neighbours.sort_by_key(|p| (p[0] as i32 - p[2] as i32, p[1]));
        img.put_pixel(x, y, Rgba(neighbours[neighbours.len() / 2]));
        changed += 1;
    }}
    changed
}

fn luminance(p: &[u8; 4]) -> f32 {
    0.2126 * p[0] as f32 + 0.7152 * p[1] as f32 + 0.0722 * p[2] as f32
}

fn saturation(p: &[u8; 4]) -> f32 {
    let r = p[0] as f32 / 255.0;
    let g = p[1] as f32 / 255.0;
    let b = p[2] as f32 / 255.0;
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    if max <= 1e-6 {
        0.0
    } else {
        (max - min) / max
    }
}

/// Beyaz/parlak duvar ipucu (yumuşatmadan önce yakalanır).
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WallCue {
    pub x: f32,
    pub y: f32,
    pub strength: f32,
    /// true = mavi boşluk kenarı
    #[serde(default)]
    pub near_void: bool,
    /// true = yeşil zemin içinde düz beyaz çizgi (tünel ipucu)
    #[serde(default)]
    pub green_line: bool,
    /// Çizginin ÖLÇÜLEN kalınlığı (piksel): ipucu pikselinden dik yönde,
    /// "çizgi pikseli" (beyaz/açık yeşil) koşusunun uzunluğu. 0 = ölçülemedi.
    /// Uydurma yok: ölçülemeyen yer 0 kalır ve tünel genişliği iddia edilmez.
    #[serde(default)]
    pub thickness_px: f32,
    /// Çizginin DİK KESİTİNDEKİ en zayıf renk değeri (0–1, ölçülen).
    /// Renk bandı → derinlik/yükseklik aralığı (`structures/build.rs`).
    #[serde(default)]
    pub band_min: f32,
    /// Çizginin DİK KESİTİNDEKİ en güçlü renk değeri (0–1, ölçülen).
    #[serde(default)]
    pub band_max: f32,
    /// true = cue YALNIZ IŞIK SIRTI geçişinden geldi (mavi boşluk komşuluğu ya
    /// da yeşil zemin/çizgi koşulu yok). Hangi kuralın ateşlediği kayda geçer:
    /// ölçüm/denetim cue'ları kaynağına göre ayırabilsin diye (0.4.378).
    #[serde(default)]
    pub ridge: bool,
}

/// Yeşil içi düz beyaz çizgi segmenti (normalize uçlar).
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GreenLineSeg {
    pub x0: f32,
    pub y0: f32,
    pub x1: f32,
    pub y1: f32,
    pub strength: f32,
    pub length: f32,
    /// Segmenti oluşturan noktaların ÖLÇÜLEN kalınlık ortalaması (piksel).
    /// 0 = ölçülemedi → genişlik türetilmez.
    #[serde(default)]
    pub thickness_px: f32,
    /// Dik kesitte ölçülen renk bandının alt/üst ucu (0–1).
    #[serde(default)]
    pub band_min: f32,
    #[serde(default)]
    pub band_max: f32,
}

/// Sırt (ışık çizgisi) geçişinin AYARLARI — tek kaynak.
///
/// Üç sayı da cue üretimini sınırlar; hangisinin gerçekten bağlayıcı olduğu
/// ÖLÇÜLMELİDİR (bkz. `archive_audit::ridge_cue_budget_grows_with_measured_gain`).
/// Varsayılanlar ölçümle seçilmiş değerlerdir; "daha çok cue daha iyi" diye
/// büyütme — kazanç temsil oranında görülmeden değiştirme.
#[derive(Debug, Clone, Copy)]
pub struct RidgeCueTuning {
    /// Bir görüntüde eklenecek en çok sırt cue'su.
    pub budget: usize,
    /// Sırt örnekleme adımı: `max(1, min(w,h) / step_divisor)` piksel.
    pub step_divisor: u32,
    /// Seyrekleştirme: yeni cue ile mevcut cue arasındaki en küçük normalize
    /// uzaklığın KARESİ (0,03 ≈ kutu boyu).
    pub min_dist2: f32,
}

impl Default for RidgeCueTuning {
    fn default() -> Self {
        Self {
            // Bütçe BAĞLAYICI DEĞİL — ÖLÇÜLDÜ (arşiv, 14 tekil görüntü):
            // 160 → 320 → 640 tamamen aynı sonucu verir (553 cue · 44 sırt cue ·
            // 12 tünel · 6 oda), çünkü seyrek örnekleme bir görüntüde yalnız ~3
            // sırt cue'su üretiyor. Bütçeyi "daha çok cue daha iyi" diye büyütme;
            // sınır 160'ta güvenlik tavanı olarak kalır.
            budget: 160,
            // Bağlayıcı sınır ÖRNEKLEME ADIMIYDI. ÖLÇÜLDÜ (aynı arşiv):
            // adım 110 → 220 (min(w,h)/220 ≈ 4-5 px) temsili %4,7 → %6,7 çıkarır,
            // ayırt ediciliği de artırır (yapı halkası vs rastgele AUC 0,64 → 0,67;
            // rastgele halkada destek>0 %10 → %16) ve üretimi neredeyse hiç
            // değiştirmez (tünel 12 → 13, oda/mezar/şaft 6 → 6). Yeni 66 sırt
            // cue'sunun 66'sı ince çizgi (geniş bant 0) ve yeni tünelin halkası
            // %71 kapsama · 34 ince-çizgi vuruşu taşıyor (uydurma değil).
            step_divisor: 220,
            // Daha sıkı seyrekleştirme (d0.015 → temsil %13,2) DAHA BÜYÜK kazanç
            // getiriyor ama tünel 12 → 16 çıkıyor; bu 4 kaydın doğruluğu ETİKETSİZ
            // veride kanıtlanamadığı için alınmadı. Temsil tek başına gerekçe değil.
            min_dist2: 0.0009,
        }
    }
}

/// Yakın beyaz ışık / highlight → duvar / tünel ipucu.
/// - Mavi kenarı: oda/sarnıç duvarı
/// - Yeşil içinde düz beyaz çizgi (yeşil→beyaz→yeşil geçiş): tünel
pub fn detect_wall_cues(img: &RgbaImage) -> Vec<WallCue> {
    detect_wall_cues_with_ridge_tuning(img, RidgeCueTuning::default())
}

/// `detect_wall_cues` ile AYNI algoritma; yalnız sırt geçişi ayarları dışarıdan
/// verilir (ölçüm/deney için). İkinci bir çıkarım yolu YOK.
pub fn detect_wall_cues_with_ridge_tuning(
    img: &RgbaImage,
    ridge_cfg: RidgeCueTuning,
) -> Vec<WallCue> {
    let w = img.width().max(1);
    let h = img.height().max(1);
    if w < 16 || h < 16 {
        return Vec::new();
    }
    let mut raw: Vec<(u32, u32, f32, bool, bool, f32, f32, f32)> = Vec::new();
    let step = ((w.min(h) / 110).max(1)) as usize;
    let margin = 5u32;
    let x_end = w.saturating_sub(margin);
    let y_end = h.saturating_sub(margin);
    if x_end <= margin || y_end <= margin {
        return Vec::new();
    }

    let is_blue_void = |q: &[u8; 4]| -> bool {
        q[2] as i32 > q[0] as i32 + 25 && q[2] as i32 >= q[1] as i32 - 10 && q[2] > 70
    };
    let is_map_green = |q: &[u8; 4]| -> bool {
        let s = saturation(q);
        let l = luminance(q);
        q[1] as i32 > q[0] as i32 + 10
            && q[1] as i32 > q[2] as i32 + 6
            && s > 0.15
            && l > 30.0
            && l < 225.0
    };
    let is_near_white = |q: &[u8; 4]| -> bool {
        let l = luminance(q);
        let s = saturation(q);
        l >= 150.0 && s <= 0.42
    };
    // Yeşil üzerinde açık/sarımsı çizgi (öğreti: altında yapı)
    let is_pale_on_green = |q: &[u8; 4]| -> bool {
        let l = luminance(q);
        let s = saturation(q);
        let r = q[0] as i32;
        let g = q[1] as i32;
        let b = q[2] as i32;
        // Açık yeşil–sarı şerit: beyaz kadar parlak olmayabilir
        l >= 95.0
            && l <= 210.0
            && s >= 0.08
            && s <= 0.55
            && g >= r - 15
            && g > b + 8
            && (r + g) > b * 2
    };
    let sample = |x: i32, y: i32| -> Option<[u8; 4]> {
        if x < 0 || y < 0 || x >= w as i32 || y >= h as i32 {
            return None;
        }
        Some(img.get_pixel(x as u32, y as u32).0)
    };
    // IŞIK SIRTI: duvar çizgisi yalnız "mavi boşluğa komşu" ya da "yeşil zemin
    // içinde" olmak zorunda değil. ÖLÇÜLDÜ (arşiv, 14 tekil görüntü): luminance
    // sırtı pikselinin yalnız **%3,6'sı** bir cue ile temsil ediliyordu (5 görüntüde
    // %0) — yani beyaz/açık duvar çizgileri çoğu haritada hiç işaretlenmiyordu.
    // Sırt tanımı HUD temizliğinde kullanılanla AYNI (l ≥ 90, s < 0,80, ±3 px'te
    // 8 birim daha parlak); yeni eşik uydurulmuyor.
    let is_ridge = |x: u32, y: u32| -> Option<f32> {
        let p = img.get_pixel(x, y).0;
        let l = luminance(&p);
        if l < 90.0 || saturation(&p) >= 0.80 {
            return None;
        }
        if x < 3 || y < 3 || x + 3 >= w || y + 3 >= h {
            return None;
        }
        let up = luminance(&img.get_pixel(x, y - 3).0);
        let dn = luminance(&img.get_pixel(x, y + 3).0);
        let lf = luminance(&img.get_pixel(x - 3, y).0);
        let rt = luminance(&img.get_pixel(x + 3, y).0);
        let vertical = (l > up + 8.0 && l > dn + 8.0).then(|| (l - up.max(dn)).min(60.0));
        let horizontal = (l > lf + 8.0 && l > rt + 8.0).then(|| (l - lf.max(rt)).min(60.0));
        let contrast = match (vertical, horizontal) {
            (Some(a), Some(b)) => a.max(b),
            (Some(a), None) => a,
            (None, Some(b)) => b,
            (None, None) => return None,
        };
        Some(contrast)
    };

    let dirs: [(i32, i32); 4] = [(1, 0), (0, 1), (1, 1), (1, -1)];

    for y in (margin..y_end).step_by(step) {
        for x in (margin..x_end).step_by(step) {
            let p = img.get_pixel(x, y).0;
            let whiteish = is_near_white(&p);
            let pale = is_pale_on_green(&p);
            if !whiteish && !pale {
                continue;
            }
            let l = luminance(&p);
            let s = saturation(&p);

            let mut near_blue = false;
            let mut green_n = 0u32;
            for dy in -3i32..=3 {
                for dx in -3i32..=3 {
                    if dx == 0 && dy == 0 {
                        continue;
                    }
                    let Some(q) = sample(x as i32 + dx, y as i32 + dy) else {
                        continue;
                    };
                    if is_blue_void(&q) {
                        near_blue = true;
                    }
                    if is_map_green(&q) {
                        green_n += 1;
                    }
                }
            }
            let in_green_field = green_n >= 4;

            // Piksel geçişi: yeşil → açık çizgi → yeşil + çizgi boyunca süreklilik
            let mut best_line = 0.0f32;
            let mut best_dir = (1i32, 0i32);
            for &(ux, uy) in &dirs {
                let px = -uy;
                let py = ux;
                let mut side_green = 0u32;
                for dist in [2i32, 3, 4] {
                    for sign in [-1i32, 1] {
                        let Some(q) =
                            sample(x as i32 + px * dist * sign, y as i32 + py * dist * sign)
                        else {
                            continue;
                        };
                        if is_map_green(&q) {
                            side_green += 1;
                        }
                    }
                }
                if side_green < 3 {
                    continue;
                }
                let mut along = 0u32;
                let mut along_bright = 0.0f32;
                for t in -4i32..=4 {
                    if t == 0 {
                        continue;
                    }
                    let Some(q) = sample(x as i32 + ux * t, y as i32 + uy * t) else {
                        continue;
                    };
                    along += 1;
                    if is_near_white(&q) || is_pale_on_green(&q) {
                        along_bright += 1.0;
                    } else if luminance(&q) > l - 30.0 && saturation(&q) < 0.55 {
                        along_bright += 0.4;
                    }
                }
                if along < 4 {
                    continue;
                }
                let cont = along_bright / along as f32;
                if cont < 0.4 {
                    continue;
                }
                let score = cont * (side_green as f32 / 6.0).min(1.0);
                if score > best_line {
                    best_line = score;
                    best_dir = (ux, uy);
                }
            }
            if best_line <= 0.0 {
                best_dir = (1, 0);
            }
            let is_green_line = in_green_field
                && !near_blue
                && best_line >= (if pale && !whiteish { 0.36 } else { 0.42 });

            // Kalınlık ÖLÇÜMÜ: çizgiye DİK yönde kesintisiz "çizgi pikseli"
            // koşusu (beyaz/açık yeşil). Paralel yön uzunluğu (tarama izi) bu
            // ölçüye girmez — dik koşu çizginin kalınlığıdır. Koşudaki piksellerin
            // RENK değerleri de ölçülür: bandın alt/üst ucu tünelin
            // derinlik/yükseklik aralığını verir (uydurma sabit yok).
            let strength_of = |q: &[u8; 4]| -> f32 {
                let l = luminance(q);
                let s = saturation(q);
                if is_near_white(q) {
                    ((l - 150.0) / 105.0).clamp(0.12, 1.0) * (1.0 - s * 0.35)
                } else {
                    ((l - 90.0) / 120.0).clamp(0.14, 0.85) * (1.0 - s * 0.2)
                }
            };
            let run = |dx: i32, dy: i32| -> (f32, f32, f32) {
                let mut n = 0.0f32;
                let mut lo = f32::MAX;
                let mut hi = f32::MIN;
                for k in 1i32..=14 {
                    let Some(q) = sample(x as i32 + dx * k, y as i32 + dy * k) else {
                        break;
                    };
                    if is_near_white(&q) || is_pale_on_green(&q) {
                        n += 1.0;
                        let v = strength_of(&q);
                        lo = lo.min(v);
                        hi = hi.max(v);
                    } else {
                        break;
                    }
                }
                if n <= 0.0 {
                    (0.0, 0.0, 0.0)
                } else {
                    (n, lo, hi)
                }
            };
            let (thickness_px, band_min, band_max) = if is_green_line {
                let (ux, uy) = best_dir;
                let (px, py) = (-uy, ux);
                let (a_n, a_lo, a_hi) = run(px, py);
                let (b_n, b_lo, b_hi) = run(-px, -py);
                let centre = strength_of(&p);
                let mut lo = centre;
                let mut hi = centre;
                if a_n > 0.0 {
                    lo = lo.min(a_lo);
                    hi = hi.max(a_hi);
                }
                if b_n > 0.0 {
                    lo = lo.min(b_lo);
                    hi = hi.max(b_hi);
                }
                ((1.0 + a_n + b_n).clamp(1.0, 29.0), lo, hi)
            } else {
                (0.0, 0.0, 0.0)
            };

            // SIRT ADAYLARI ANA LİSTEYE GİRMEZ. Ölçüldü (0.4.378): ana listeye
            // girmelerine izin verilince güç sıralamasında ~10 gerçek cue'yu 140
            // yuvadan dışarı itiyorlardı; "ayrı bütçe" çizgiyi tutmuyordu. Sırt
            // geçişi aşağıda KENDİ bütçesiyle (160) ve kendi seyrekleştirmesiyle
            // eklenir; ana liste yalnız mavi boşluk / yeşil hat / yeşil zemin
            // kurallarını taşır (0.4.376'daki liste aynen korunur).
            if !(near_blue || is_green_line || (in_green_field && whiteish && l >= 170.0)) {
                continue;
            }

            let mut strength = if whiteish {
                ((l - 150.0) / 105.0).clamp(0.12, 1.0) * (1.0 - s * 0.35)
            } else {
                ((l - 90.0) / 120.0).clamp(0.14, 0.85) * (1.0 - s * 0.2)
            };
            if is_green_line {
                strength = (strength * (1.25 + best_line * 0.55)).min(1.0);
            } else if near_blue {
                strength = (strength * 1.5).min(1.0);
            } else if in_green_field {
                strength = (strength * 1.25).min(1.0);
            }
            raw.push((
                x,
                y,
                strength,
                near_blue,
                is_green_line,
                thickness_px,
                band_min,
                band_max,
            ));
        }
    }
    raw.sort_by(|a, b| b.2.partial_cmp(&a.2).unwrap_or(std::cmp::Ordering::Equal));
    let mut out = Vec::new();
    let denom_x = (w - 1).max(1) as f32;
    let denom_y = (h - 1).max(1) as f32;
    for (x, y, s, near_void, green_line, thickness_px, band_min, band_max) in raw {
        let nx = x as f32 / denom_x;
        let ny = y as f32 / denom_y;
        let min_d2 = if green_line { 0.0016 } else { 0.0045 };
        let too_close = out.iter().any(|c: &WallCue| {
            let dx = c.x - nx;
            let dy = c.y - ny;
            dx * dx + dy * dy < min_d2
        });
        if too_close {
            continue;
        }
        out.push(WallCue {
            x: nx,
            y: ny,
            strength: s,
            near_void,
            green_line,
            thickness_px,
            band_min,
            band_max,
            ridge: false,
        });
        if out.len() >= 140 {
            break;
        }
    }
    // IŞIK SIRTI GEÇİŞİ — ayrı bütçe. Ana liste güce göre sıralanıp kırpıldığı için
    // parlak yeşil çizgiler (güç ~1,0) 140 yuvayı dolduruyor ve sırt adayları hiç
    // girmiyordu (ölçüldü: cue 509 → 519, temsil %3,6 → %3,8). Sırt cue'ları KENDİ
    // bütçesiyle ve seyrek ızgarayla eklenir: bir kez işaretlenen nokta 0,03
    // normalize yarıçap içindeki komşularını kapatır, böylece 140'lık ana liste gibi
    // tek bir parlak bölgeye yığılmaz.
    //
    // BÜTÇE Mİ, IZGARA MI BAĞLAYICI? ÖLÇÜLDÜ (`archive_audit::
    // ridge_cue_budget_grows_with_measured_gain`, arşiv · 14 tekil görüntü):
    // bütçe 160 → 320 → 640 **tamamen aynı** sonucu verir (553 cue · 44 sırt ·
    // 12 tünel · 6 oda) — bir görüntüde yalnız ~3 sırt cue'su üretildiği için
    // tavan hiç dayanmıyor. Bağlayıcı olan ÖRNEKLEME IZGARASI: adım 110 → 220
    // temsili %4,7 → %6,7 çıkarırken üretimi neredeyse hiç değiştirmedi
    // (tünel 12 → 13 · oda 6 → 6), AUC 0,64 → 0,67. Daha sıkı seyrekleştirme
    // (d0.015) temsili %13,2'ye çıkarıyor ama tünel 12 → 16 oluyor; o 4 kaydın
    // doğruluğu ETİKETSİZ kanıtlanamadığı için alınmadı. Bütçeyi "daha çok cue
    // daha iyi" diye büyütme — büyütülecek şey ölçümün kendisidir.
    // Yalnız ÇİZGİ üzerindeki sırtlar cue olur. ÖLÇÜLDÜ (arşiv, 14 tekil
    // görüntü): sırt bileşenlerinin boyu p50 7 px (tek tük gürültü), p90 88 px,
    // p99 720 px; **≥ 30 px bileşenler sırt pikselinin %89'unu** ve 446/1 713
    // bileşeni taşıyor. Yani 30 px eşiği gürültü lekelerini atıp çizgileri
    // tutuyor — uydurma değil, dağılımdan.
    const RIDGE_MIN_LINE_PX: usize = 30;
    /// Sırt bileşeninin kabul edilen en büyük ÖLÇÜLEN kalınlığı (px).
    /// Ölçüm (arşiv, 14 tekil görüntü): kalınlık p50 3,2 px · p90 5,3 px;
    /// 4 px üstü bileşenler yapı kanıtı olarak tünel/oda sayısını şişiriyordu
    /// (geniş parlama bandı duvar sayılıyordu).
    const RIDGE_MAX_THICKNESS_PX: f32 = 4.0;
    // Bileşen kalınlığı piksel başına (0 = sırt değil).
    let mut ridge_thickness = vec![0.0f32; (w * h) as usize];
    let mut ridge_mask = vec![false; (w * h) as usize];
    for y in 1..h - 1 {
        for x in 1..w - 1 {
            let p = img.get_pixel(x, y).0;
            let l = luminance(&p);
            // Erken çıkış (is_ridge ile AYNI eşik: 90 / 0,80).
            if l < 90.0 || saturation(&p) >= 0.80 {
                continue;
            }
            if is_ridge(x, y).is_some() {
                ridge_mask[(y * w + x) as usize] = true;
            }
        }
    }
    let mut keep_ridge = vec![false; (w * h) as usize];
    let mut stack: Vec<usize> = Vec::new();
    let mut members: Vec<usize> = Vec::new();
    for start in 0..ridge_mask.len() {
        if !ridge_mask[start] {
            continue;
        }
        members.clear();
        stack.push(start);
        ridge_mask[start] = false;
        while let Some(j) = stack.pop() {
            members.push(j);
            let (jx, jy) = ((j % w as usize) as u32, (j / w as usize) as u32);
            for dy in -1i32..=1 {
                for dx in -1i32..=1 {
                    let (xx, yy) = (jx as i32 + dx, jy as i32 + dy);
                    if xx < 0 || yy < 0 || xx >= w as i32 || yy >= h as i32 {
                        continue;
                    }
                    let k = (yy as usize) * w as usize + xx as usize;
                    if ridge_mask[k] {
                        ridge_mask[k] = false;
                        stack.push(k);
                    }
                }
            }
        }
        if members.len() < RIDGE_MIN_LINE_PX {
            continue;
        }
        // İNCE Mİ? Sırt bileşeni ÇİZGİ olmalı, geniş parlama bandı olmamalı.
        // Kalınlık = alan / uzunluk (bbox köşegeni). ÖLÇÜLDÜ (arşiv, 14 tekil
        // görüntü, 64 sırt cue'su): kalınlık p50 3,2 px · p90 5,3 px. Sırt
        // cue'ları tünel/oda sayısını 11 → 13 ve 6 → 7 çıkarıyordu; hangi
        // kısmın gerçek çizgi olduğu ölçüldü — sırt yüzünden üretilen 2 tünelden
        // yalnız 1'i uzun-ince MERKEZİ çizgilerle destekleniyor (uzunluk/kalınlık
        // p50 101), diğeri görüntünün alt kenarında ve 6,9 px genişliğinde bir
        // banttan geliyor (halkasında 0 ince çizgi, 9 geniş bant vuruşu). Sırt
        // yüzünden ayakta kalan tek odanın halkası da 7,2 px bant (0 çizgi,
        // 0 boşluk, 0 yeşil). Bu yüzden 4 px'ten kalın bileşen cue ÜRETMEZ:
        // ölçülen sonuç tünel 13 → 12, oda 7 → 6 (sırtın gerçek çizgi katkısı
        // 1 tünel kalır) ve 64 sırt cue'sunun 38'i korunur.
        let (mut bx0, mut bx1, mut by0, mut by1) = (w as i32, 0i32, h as i32, 0i32);
        for &m in &members {
            let (mx, my) = ((m % w as usize) as i32, (m / w as usize) as i32);
            bx0 = bx0.min(mx);
            bx1 = bx1.max(mx);
            by0 = by0.min(my);
            by1 = by1.max(my);
        }
        let length = (((bx1 - bx0) as f32).powi(2) + ((by1 - by0) as f32).powi(2))
            .sqrt()
            .max(1.0);
        let thickness = members.len() as f32 / length;
        if thickness > RIDGE_MAX_THICKNESS_PX {
            continue;
        }
        for &m in &members {
            keep_ridge[m] = true;
            ridge_thickness[m] = thickness;
        }
    }
    let ridge_step = ((w.min(h) / ridge_cfg.step_divisor.max(1)).max(1)) as usize;
    let mut ridge_candidates: Vec<(u32, u32, f32, f32)> = Vec::new();
    for y in (margin..y_end).step_by(ridge_step) {
        for x in (margin..x_end).step_by(ridge_step) {
            if !keep_ridge[(y * w + x) as usize] {
                continue;
            }
            let Some(contrast) = is_ridge(x, y) else { continue };
            let p = img.get_pixel(x, y).0;
            let l = luminance(&p);
            let lum_term = ((l - 90.0) / 120.0).clamp(0.0, 0.85);
            let strength = (0.12 + lum_term * 0.55 + (contrast / 60.0) * 0.33).clamp(0.12, 1.0);
            ridge_candidates.push((
                x,
                y,
                strength,
                ridge_thickness[(y * w + x) as usize],
            ));
        }
    }
    ridge_candidates.sort_by(|a, b| b.2.partial_cmp(&a.2).unwrap_or(std::cmp::Ordering::Equal));
    let ridge_min_d2 = ridge_cfg.min_dist2; // 0,03 normalize ≈ kutu boyu
    let mut ridge_added = 0usize;
    for (x, y, s, thickness) in ridge_candidates {
        let nx = x as f32 / denom_x;
        let ny = y as f32 / denom_y;
        let too_close = out.iter().any(|c: &WallCue| {
            let dx = c.x - nx;
            let dy = c.y - ny;
            dx * dx + dy * dy < ridge_min_d2
        });
        if too_close {
            continue;
        }
        out.push(WallCue {
            x: nx,
            y: ny,
            strength: s,
            // Boşluk komşuluğu bu geçişte ÖLÇÜLMEDİ: iddia edilmez.
            near_void: false,
            green_line: false,
            // Bileşenden ÖLÇÜLEN kalınlık (alan / uzunluk) — uydurma değil.
            thickness_px: thickness,
            band_min: 0.0,
            band_max: 0.0,
            ridge: true,
        });
        ridge_added += 1;
        if ridge_added >= ridge_cfg.budget {
            break;
        }
    }
    out
}

/// Yeşil içi düz beyaz çizgi noktalarını segmentlere çevir (tünel adayları).
pub fn extract_green_line_segments(cues: &[WallCue]) -> Vec<GreenLineSeg> {
    let pts: Vec<(usize, f32, f32, f32, f32, f32, f32)> = cues
        .iter()
        .enumerate()
        .filter(|(_, c)| c.green_line && !c.near_void)
        .map(|(i, c)| {
            (
                i,
                c.x,
                c.y,
                c.strength,
                c.thickness_px,
                c.band_min,
                c.band_max,
            )
        })
        .collect();
    if pts.len() < 4 {
        return Vec::new();
    }

    let cell = 0.04f32;
    let gw = ((1.0 / cell).ceil() as usize).max(1);
    let mut bins: Vec<Vec<usize>> = vec![Vec::new(); gw * gw];
    for (li, (_, x, y, _, _, _, _)) in pts.iter().enumerate() {
        let bx = ((*x / cell).floor() as usize).min(gw - 1);
        let by = ((*y / cell).floor() as usize).min(gw - 1);
        bins[by * gw + bx].push(li);
    }

    let mut visited = vec![false; pts.len()];
    let mut segs = Vec::new();

    for start in 0..pts.len() {
        if visited[start] {
            continue;
        }
        let mut stack = vec![start];
        visited[start] = true;
        let mut members = Vec::new();
        while let Some(i) = stack.pop() {
            members.push(i);
            let (_, x, y, _, _, _, _) = pts[i];
            let bx = ((x / cell).floor() as i32).max(0);
            let by = ((y / cell).floor() as i32).max(0);
            for oy in -1i32..=1 {
                for ox in -1i32..=1 {
                    let nx = bx + ox;
                    let ny = by + oy;
                    if nx < 0 || ny < 0 || nx >= gw as i32 || ny >= gw as i32 {
                        continue;
                    }
                    for &j in &bins[ny as usize * gw + nx as usize] {
                        if visited[j] {
                            continue;
                        }
                        let (_, x2, y2, _, _, _, _) = pts[j];
                        let dx = x2 - x;
                        let dy = y2 - y;
                        if dx * dx + dy * dy <= (cell * 1.9).powi(2) {
                            visited[j] = true;
                            stack.push(j);
                        }
                    }
                }
            }
        }
        if members.len() < 3 {
            continue;
        }

        let mx = members.iter().map(|&i| pts[i].1).sum::<f32>() / members.len() as f32;
        let my = members.iter().map(|&i| pts[i].2).sum::<f32>() / members.len() as f32;
        let mut sxx = 0.0f32;
        let mut syy = 0.0f32;
        let mut sxy = 0.0f32;
        for &i in &members {
            let dx = pts[i].1 - mx;
            let dy = pts[i].2 - my;
            sxx += dx * dx;
            syy += dy * dy;
            sxy += dx * dy;
        }
        let trace = sxx + syy;
        let det = sxx * syy - sxy * sxy;
        let disc = (trace * trace * 0.25 - det).max(0.0).sqrt();
        let l1 = trace * 0.5 + disc;
        let l2 = trace * 0.5 - disc;
        let aspect = if l2.abs() < 1e-8 {
            8.0
        } else {
            (l1 / l2.abs()).sqrt().clamp(1.0, 20.0)
        };
        // Düz çizgi: yüksek uzama
        if aspect < 1.95 {
            continue;
        }
        let (dx, dy) = if sxy.abs() > 1e-8 || (l1 - syy).abs() > 1e-8 {
            let vx = l1 - syy;
            let vy = sxy;
            let len = (vx * vx + vy * vy).sqrt().max(1e-6);
            (vx / len, vy / len)
        } else if sxx >= syy {
            (1.0, 0.0)
        } else {
            (0.0, 1.0)
        };
        let mut min_p = 0.0f32;
        let mut max_p = 0.0f32;
        for (k, &i) in members.iter().enumerate() {
            let p = (pts[i].1 - mx) * dx + (pts[i].2 - my) * dy;
            if k == 0 {
                min_p = p;
                max_p = p;
            } else {
                min_p = min_p.min(p);
                max_p = max_p.max(p);
            }
        }
        let length = (max_p - min_p).abs();
        if length < 0.05 {
            continue;
        }
        let strength =
            members.iter().map(|&i| pts[i].3).sum::<f32>() / members.len() as f32;
        // Kalınlık: noktaların ÖLÇÜLEN kalınlık ortalaması (piksel); ölçülemeyen
        // nokta 0'dır ve ortalamaya KATILMAZ (uydurma kalınlık yazılmaz).
        let measured: Vec<f32> = members
            .iter()
            .map(|&i| pts[i].4)
            .filter(|t| *t > 0.0)
            .collect();
        let thickness_px = if measured.is_empty() {
            0.0
        } else {
            measured.iter().sum::<f32>() / measured.len() as f32
        };
        // Renk bandı: noktaların dik kesit ölçümlerinin ortalaması (0 = ölçülmedi).
        let bands: Vec<(f32, f32)> = members
            .iter()
            .map(|&i| (pts[i].5, pts[i].6))
            .filter(|(lo, hi)| *hi > *lo && *hi > 0.0)
            .collect();
        let (band_min, band_max) = if bands.is_empty() {
            (0.0, 0.0)
        } else {
            (
                bands.iter().map(|(lo, _)| *lo).sum::<f32>() / bands.len() as f32,
                bands.iter().map(|(_, hi)| *hi).sum::<f32>() / bands.len() as f32,
            )
        };
        segs.push(GreenLineSeg {
            x0: (mx + dx * min_p).clamp(0.02, 0.98),
            y0: (my + dy * min_p).clamp(0.02, 0.98),
            x1: (mx + dx * max_p).clamp(0.02, 0.98),
            y1: (my + dy * max_p).clamp(0.02, 0.98),
            strength,
            length,
            thickness_px,
            band_min,
            band_max,
        });
        if segs.len() >= 8 {
            break;
        }
    }
    segs.sort_by(|a, b| {
        (b.length * b.strength)
            .partial_cmp(&(a.length * a.strength))
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    segs
}

fn is_map_pixel(p: &[u8; 4]) -> bool {
    // ELIC haritası: doygun yeşil / kırmızı-sarı / mavi tonları
    let s = saturation(p);
    let l = luminance(p);
    if s < 0.18 || l < 18.0 || l > 245.0 {
        return false;
    }
    let r = p[0] as i32;
    let g = p[1] as i32;
    let b = p[2] as i32;
    let greenish = g > r + 15 && g > b + 10;
    let warm = r > g && r > b && r > 70;
    let cool = b > r + 10 && b >= g - 20 && b > 50;
    let yellow = r > 160 && g > 120 && b < 120;
    greenish || warm || cool || yellow
}

fn is_ui_dark(p: &[u8; 4]) -> bool {
    let s = saturation(p);
    let l = luminance(p);
    // Windows görev çubuğu / koyu HUD zemini
    l < 55.0 && s < 0.25
}

/// Soldan sağa tarayarak HUD/skala genişliğini bul.
fn detect_left_hud_width(img: &RgbaImage) -> u32 {
    let w = img.width();
    let h = img.height();
    let limit = (w / 3).max(40).min(220);
    let sample_y0 = (h as f32 * 0.15) as u32;
    let sample_y1 = (h as f32 * 0.85) as u32;

    let mut best = 0u32;
    let mut map_streak = 0u32;

    for x in 0..limit {
        let mut map_n = 0u32;
        let mut ui_n = 0u32;
        let mut n = 0u32;
        let step = ((sample_y1 - sample_y0) / 40).max(1);
        let mut y = sample_y0;
        while y < sample_y1 {
            let p = img.get_pixel(x, y).0;
            if is_map_pixel(&p) {
                map_n += 1;
            } else if is_ui_dark(&p) || saturation(&p) < 0.12 {
                ui_n += 1;
            }
            n += 1;
            y += step;
        }
        let map_ratio = map_n as f32 / n.max(1) as f32;
        let ui_ratio = ui_n as f32 / n.max(1) as f32;

        // Sol skala: koyu zemin + ince renk şeridi → map oranı düşük
        if map_ratio > 0.42 && ui_ratio < 0.45 {
            map_streak += 1;
            if map_streak >= 4 {
                best = x.saturating_sub(3);
                break;
            }
        } else {
            map_streak = 0;
            best = x + 1;
        }
    }

    // En az biraz kırp (tipik ELIC skala ~70-140px)
    best.clamp(48, limit)
}

/// Alttan Windows görev çubuğu yüksekliği.
/// Win10/11: koyu, yarı saydam veya duvar kağıdı sızdıran çubuk — yalnız `is_ui_dark` yetmez.
fn detect_taskbar_height(img: &RgbaImage) -> u32 {
    let w = img.width();
    let h = img.height();
    // Win11 taskbar ~40–56px; yüksek ekranda %20'ye kadar tara
    let max_bar = ((h as f32) * 0.22).round() as u32;
    let max_bar = max_bar.clamp(48, 120).min(h / 4);

    let mut bar = 0u32;

    for dy in 0..max_bar {
        let y = h - 1 - dy;
        let mut dark = 0u32;
        let mut mapish = 0u32;
        let mut grayish = 0u32;
        let mut n = 0u32;
        let step = (w / 80).max(1);
        // Sol HUD'u sayma — görev çubuğu orta/sağdan ölç
        let x0 = (w / 5).min(w.saturating_sub(8));
        let mut x = x0;
        while x < w {
            let p = img.get_pixel(x, y).0;
            let l = luminance(&p);
            let s = saturation(&p);
            if is_ui_dark(&p) {
                dark += 1;
            }
            if s < 0.22 && l < 140.0 {
                grayish += 1;
            }
            if is_map_pixel(&p) {
                mapish += 1;
            }
            n += 1;
            x += step;
        }
        let dark_r = dark as f32 / n.max(1) as f32;
        let gray_r = grayish as f32 / n.max(1) as f32;
        let map_r = mapish as f32 / n.max(1) as f32;

        let looks_chrome = map_r < 0.22 && (dark_r > 0.35 || gray_r > 0.55 || (dark_r + gray_r) > 0.6);
        let looks_empty_map = map_r < 0.12;

        if looks_chrome || looks_empty_map {
            bar = dy + 1;
        } else if bar > 8 && map_r > 0.28 {
            // Haritaya girdik — Windows çubuğu biraz daha kesilsin
            return (bar + 18).min(max_bar);
        }
    }

    if bar < 28 {
        let fallback = (((h as f32) * 0.07).round() as u32).clamp(44, 64);
        fallback.min(max_bar)
    } else {
        (bar + 18).min(max_bar)
    }
}

/// Üst Windows başlık çubuğu / ELIC pusola HUD.
fn detect_top_hud_height(img: &RgbaImage, left: u32) -> u32 {
    let w = img.width();
    let h = img.height();
    let max_bar = ((h as f32) * 0.12).round() as u32;
    let max_bar = max_bar.clamp(20, 72);
    let x0 = left.min(w.saturating_sub(8));

    let mut bar = 0u32;
    for y in 0..max_bar {
        let mut chrome = 0u32;
        let mut mapish = 0u32;
        let step = ((w - x0) / 50).max(1);
        let mut x = x0;
        let mut n = 0u32;
        while x < w {
            let p = img.get_pixel(x, y).0;
            let l = luminance(&p);
            let s = saturation(&p);
            // Koyu HUD, açık başlık çubuğu, neredeyse beyaz menü
            if is_ui_dark(&p) || (s < 0.18 && l > 200.0) || (s < 0.20 && l < 130.0) {
                chrome += 1;
            }
            if is_map_pixel(&p) {
                mapish += 1;
            }
            n += 1;
            x += step;
        }
        let ui_r = chrome as f32 / n.max(1) as f32;
        let map_r = mapish as f32 / n.max(1) as f32;
        if map_r < 0.22 && ui_r > 0.32 {
            bar = y + 1;
        } else if bar > 8 && map_r > 0.35 {
            bar = (bar + 4).min(max_bar);
            break;
        }
    }
    bar.min(max_bar)
}

fn detect_right_margin(img: &RgbaImage, left: u32, top: u32, bottom: u32) -> u32 {
    let w = img.width();
    let h = img.height();
    let y0 = top.min(h.saturating_sub(8));
    let y1 = h.saturating_sub(bottom).max(y0 + 8);
    let max_m = (w / 20).clamp(0, 24);

    let mut margin = 0u32;
    for dx in 0..max_m {
        let x = w - 1 - dx;
        if x <= left {
            break;
        }
        let mut ui = 0u32;
        let mut n = 0u32;
        let step = ((y1 - y0) / 30).max(1);
        let mut y = y0;
        while y < y1 {
            let p = img.get_pixel(x, y).0;
            if is_ui_dark(&p) || saturation(&p) < 0.08 {
                ui += 1;
            }
            n += 1;
            y += step;
        }
        if ui as f32 / n.max(1) as f32 > 0.7 {
            margin = dx + 1;
        } else if margin > 2 {
            break;
        }
    }
    margin
}

/// Temizlenmiş harita: yalnızca UI/etiket beyazını yumuşat.
/// Sıcak/kırmızı yanındaki beyaz fışkırmayı (pozitif zirve) silme.
pub fn soften_white_overlays(img: &mut RgbaImage) {
    let w = img.width();
    let h = img.height();
    let is_warm = |q: &[u8; 4]| -> bool {
        let r = q[0] as i32;
        let g = q[1] as i32;
        let b = q[2] as i32;
        (r > g && r > b && r > 70) || (r > 160 && g > 120 && b < 130)
    };
    for y in 0..h {
        for x in 0..w {
            let p = img.get_pixel(x, y).0;
            let l = luminance(&p);
            let s = saturation(&p);
            if !(l > 220.0 && s < 0.12) {
                continue;
            }
            let mut warm_n = 0u32;
            let mut map_n = 0u32;
            let mut g_sum = 0u32;
            for dy in -2i32..=2 {
                for dx in -2i32..=2 {
                    let nx = x as i32 + dx;
                    let ny = y as i32 + dy;
                    if nx < 0 || ny < 0 || nx >= w as i32 || ny >= h as i32 {
                        continue;
                    }
                    let q = img.get_pixel(nx as u32, ny as u32).0;
                    if is_warm(&q) {
                        warm_n += 1;
                    }
                    if is_map_pixel(&q) {
                        map_n += 1;
                        g_sum += q[1] as u32;
                    }
                }
            }
            // Pozitif fışkırma: sıcak komşu varsa dokunma
            if warm_n >= 2 {
                continue;
            }
            if map_n > 0 {
                let gg = (g_sum / map_n) as u8;
                img.put_pixel(x, y, Rgba([30, gg.saturating_sub(20).max(60), 40, 255]));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    fn controlled_hud() -> RgbaImage {
        let mut img = RgbaImage::from_pixel(960, 600, Rgba([220, 30, 25, 255]));
        for x in 255..705 { img.put_pixel(x, 62, Rgba([245,245,245,255])); }
        for y in 225..310 { img.put_pixel(540, y, Rgba([245,245,245,255])); }
        for x in 540..680 {
            img.put_pixel(x, 280, Rgba([245,245,245,255]));
            img.put_pixel(x, 295, Rgba([245,245,245,255]));
        }
        img
    }

    /// Açık duvar çizgisi YEŞİL zemin ya da MAVİ boşluk komşuluğu olmadan da
    /// cue olmalı (0.4.377). ÖLÇÜM: arşivde luminance sırtı pikselinin yalnız
    /// %3,6'sı cue ile temsil ediliyordu; 5/14 görüntüde hiç duvar cue'su yoktu
    /// çünkü kabul koşulu mavi boşluk/yeşil zemin arıyordu.
    #[test]
    fn pale_line_on_plain_map_is_a_wall_cue() {
        let mut img = RgbaImage::from_pixel(480, 320, Rgba([140, 60, 30, 255]));
        for y in 100..104 {
            for x in 60..420 {
                img.put_pixel(x, y, Rgba([235, 225, 210, 255]));
            }
        }
        let cues = detect_wall_cues(&img);
        assert!(
            cues.iter().any(|c| {
                !c.green_line
                    && (c.y - 102.0 / 320.0).abs() < 0.02
                    && c.x > 0.12
                    && c.x < 0.88
            }),
            "düz haritadaki açık çizgi cue olmalı, cues={:?}",
            cues.iter()
                .map(|c| (c.x, c.y, c.green_line))
                .collect::<Vec<_>>()
        );
    }

    /// GENİŞ PARLAMA BANDI duvar cue'su DEĞİLDİR (0.4.378).
    ///
    /// Ölçüldü (arşiv, 14 tekil görüntü): sırt yüzünden üretilen tünel/odaların
    /// bir kısmının halkası yalnız 6,9–7,2 px kalınlığındaki bantlarla kaplıydı
    /// (halkada 0 ince çizgi vuruşu); gerçek çizgi destekli tünelde kalınlık
    /// p50 4,9 px ve uzunluk/kalınlık p50 101. Bu yüzden 4 px'ten kalın bileşen
    /// cue üretmez.
    #[test]
    fn broad_bright_band_is_not_a_ridge_cue() {
        let mut img = RgbaImage::from_pixel(480, 320, Rgba([140, 60, 30, 255]));
        // 10 px kalın bant (geniş parlama) — çizgi değil.
        for y in 90..100 {
            for x in 40..440 {
                img.put_pixel(x, y, Rgba([240, 232, 220, 255]));
            }
        }
        let cues = detect_wall_cues(&img);
        assert!(
            !cues.iter().any(|c| !c.green_line && c.ridge),
            "geniş bant sırt cue'su üretmemeli, cues={:?}",
            cues.iter()
                .map(|c| (c.x, c.y, c.ridge, c.thickness_px))
                .collect::<Vec<_>>()
        );
        // İnce çizgi (2 px) aynı haritada cue olmaya devam eder.
        for y in 200..202 {
            for x in 40..440 {
                img.put_pixel(x, y, Rgba([240, 232, 220, 255]));
            }
        }
        let cues = detect_wall_cues(&img);
        assert!(
            cues.iter().any(|c| c.ridge && (c.y - 201.0 / 320.0).abs() < 0.02),
            "ince çizgi sırt cue'su olmalı, cues={:?}",
            cues.iter()
                .map(|c| (c.x, c.y, c.ridge, c.thickness_px))
                .collect::<Vec<_>>()
        );
    }

    /// HANGİ SINIR BAĞLAYICI? Bütçe değil, ÖRNEKLEME IZGARASI (0.4.379).
    ///
    /// Ölçüldü (arşiv, 14 tekil görüntü): bütçe 160 → 320 → 640 **tamamen aynı**
    /// sonucu verdi (553 cue · 44 sırt · 12 tünel · 6 oda) — bir görüntüde yalnız
    /// ~3 sırt cue'su üretildiği için tavan hiç dayanmıyordu. Temsil farkı
    /// ızgaradan geliyor: 3 px'lik ince çizgi `min(w,h)/110` ızgarasında çoğu
    /// zaman HİÇ örneklenmez (temsil %4,7), `min(w,h)/220`'de %6,7.
    #[test]
    fn ridge_sampling_step_not_budget_decides_which_lines_are_seen() {
        let mut img = RgbaImage::from_pixel(900, 700, Rgba([140, 60, 30, 255]));
        // İnce çizgi 602–604. Kaba ızgara (adım 6 → satırlar ≡5 mod 6) bu
        // satırlara HİÇ denk gelmez; ince ızgara (adım 3) 602'ye denk gelir.
        for y in 602..605 {
            for x in 60..840 {
                img.put_pixel(x, y, Rgba([238, 230, 216, 255]));
            }
        }
        let coarse = detect_wall_cues_with_ridge_tuning(
            &img,
            RidgeCueTuning {
                budget: 160,
                step_divisor: 110,
                min_dist2: 0.0009,
            },
        );
        assert!(
            !coarse.iter().any(|c| c.ridge),
            "kaba ızgara ince çizgiyi kaçırmalı, cues={:?}",
            coarse
                .iter()
                .map(|c| (c.x, c.y, c.ridge))
                .collect::<Vec<_>>()
        );
        let fine = detect_wall_cues(&img);
        assert!(
            fine.iter()
                .any(|c| c.ridge && (c.y - 603.0 / 700.0).abs() < 0.015),
            "ince ızgara çizgiyi görmeli, cues={:?}",
            fine.iter()
                .map(|c| (c.x, c.y, c.ridge))
                .collect::<Vec<_>>()
        );
        // Bütçe tavan olarak ÇALIŞIR (1 → en çok 1 sırt cue'su)…
        let one = detect_wall_cues_with_ridge_tuning(
            &img,
            RidgeCueTuning {
                budget: 1,
                ..Default::default()
            },
        );
        assert_eq!(
            one.iter().filter(|c| c.ridge).count(),
            1,
            "bütçe tavanı uygulanmalı"
        );
        // …ama büyütmek bu görüntüde de hiçbir şey değiştirmez (tavan dayanmıyor).
        let big = detect_wall_cues_with_ridge_tuning(
            &img,
            RidgeCueTuning {
                budget: 640,
                ..Default::default()
            },
        );
        assert_eq!(
            big.iter().filter(|c| c.ridge).count(),
            fine.iter().filter(|c| c.ridge).count(),
            "bütçeyi 160 → 640 büyütmek cue sayısını değiştirmemeli"
        );
    }

    /// Tek parlak piksel ÇİZGİ DEĞİLDİR: sırt geçişi yalnız ≥ 30 px bileşenleri
    /// kabul eder (ölçüm: sırt bileşeni boyu p50 7 px, ≥ 30 px bileşenler sırt
    /// pikselinin %89'u).
    #[test]
    fn isolated_bright_speck_is_not_a_wall_cue() {
        let mut img = RgbaImage::from_pixel(480, 320, Rgba([140, 60, 30, 255]));
        img.put_pixel(240, 160, Rgba([250, 250, 250, 255]));
        img.put_pixel(120, 90, Rgba([250, 250, 250, 255]));
        let cues = detect_wall_cues(&img);
        assert!(
            !cues.iter().any(|c| !c.green_line),
            "tek piksel gürültü duvar cue'su sayılmamalı, cues={:?}",
            cues.iter()
                .map(|c| (c.x, c.y, c.green_line))
                .collect::<Vec<_>>()
        );
    }

    #[test]
    fn recognized_hud_is_removed_even_on_red_without_cutting_red_region() {
        let mut img = controlled_hud();
        assert!(remove_elic_instrument_hud(&mut img) > 500);
        assert_eq!(img.get_pixel(400,62).0, [220,30,25,255]);
        assert_eq!(img.get_pixel(600,280).0, [220,30,25,255]);
        assert_eq!(img.get_pixel(600,270).0, [220,30,25,255]);
    }

    #[test]
    fn tinted_depth_strokes_are_preserved_as_ambiguous_map_signal() {
        let mut img=controlled_hud();
        for x in 540..680 {
            img.put_pixel(x,280,Rgba([194,168,107,255]));
            img.put_pixel(x,295,Rgba([194,168,107,255]));
        }
        for x in 540..680 {
            img.put_pixel(x,285,Rgba([200,180,150,255]));
        }
        img.put_pixel(620,290,Rgba([255,220,40,255]));
        remove_elic_instrument_hud(&mut img);
        assert_eq!(img.get_pixel(600,280).0,[194,168,107,255]);
        assert_eq!(img.get_pixel(600,295).0,[194,168,107,255]);
        assert_eq!(img.get_pixel(600,285).0,[200,180,150,255]);
        assert_eq!(img.get_pixel(620,290).0,[255,220,40,255]);
        // Recognized neutral compass/depth pixels are still cleaned.
        assert_eq!(img.get_pixel(400,62).0,[220,30,25,255]);
    }

    #[test]
    fn broad_white_evidence_and_saturated_colours_survive_hud_cleaning() {
        let mut img = controlled_hud();
        for y in 45..58 { for x in 450..470 {
            img.put_pixel(x,y,Rgba([240,240,240,255]));
        }}
        img.put_pixel(430,55,Rgba([255,120,20,255]));
        img.put_pixel(440,55,Rgba([20,50,190,255]));
        remove_elic_instrument_hud(&mut img);
        assert_eq!(img.get_pixel(460,51).0,[240,240,240,255]);
        assert_eq!(img.get_pixel(430,55).0,[255,120,20,255]);
        assert_eq!(img.get_pixel(440,55).0,[20,50,190,255]);
    }

    #[test]
    fn plain_map_and_unpaired_white_line_are_unchanged() {
        let mut img = RgbaImage::from_pixel(960,600,Rgba([34,180,70,255]));
        for x in 540..680 { img.put_pixel(x,280,Rgba([245,245,245,255])); }
        let original=img.clone();
        assert_eq!(remove_elic_instrument_hud(&mut img),0);
        assert_eq!(img,original);
    }

    #[test]
    fn hud_inpainting_uses_surrounding_blue_and_is_repeatable() {
        let mut img=controlled_hud();
        for y in 240..320 { for x in 520..700 {
            if img.get_pixel(x,y).0 != [245,245,245,255] {
                img.put_pixel(x,y,Rgba([20,50,190,255]));
            }
        }}
        let mut repeat=img.clone();
        remove_elic_instrument_hud(&mut img);
        remove_elic_instrument_hud(&mut repeat);
        assert_eq!(img,repeat);
        assert_eq!(img.get_pixel(600,280).0,[20,50,190,255]);
    }

    #[test]
    fn crops_windows_taskbar_from_bottom() {
        let w = 320u32;
        let h = 240u32;
        let mut img = RgbaImage::from_pixel(w, h, Rgba([34, 180, 70, 255])); // map green
        // Sol HUD koyu
        for y in 0..h {
            for x in 0..70 {
                img.put_pixel(x, y, Rgba([18, 20, 22, 255]));
            }
        }
        // Alt görev çubuğu (Win11 koyu gri)
        for y in (h - 48)..h {
            for x in 0..w {
                img.put_pixel(x, y, Rgba([32, 32, 34, 255]));
            }
        }
        let (cleaned, crop) = clean_elic_screenshot(&img).expect("crop");
        assert!(
            crop.bottom >= 48,
            "taskbar bottom crop too small: {}",
            crop.bottom
        );
        assert!(
            cleaned.height() <= h - 48,
            "cleaned height should drop taskbar: {} vs {}",
            cleaned.height(),
            h
        );
        // Temizlenmiş alt satır harita yeşili olmalı
        let bottom_y = cleaned.height() - 1;
        let p = cleaned.get_pixel(cleaned.width() / 2, bottom_y).0;
        assert!(
            p[1] > p[0] && p[1] > 80,
            "bottom row should be map green, got {:?}",
            p
        );
    }
}
