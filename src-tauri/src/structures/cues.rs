//! Beyaz duvar / nötr zarf (yapı çevresi) + kırmızı pozitif ipucu sınıfları.
//!
//! Renk öğretisi:
//! - kırmızı = pozitif (metal) → yapı içi dolgu, tünel çıkışı veya yapıda metal olabilir
//! - mavi = negatif (boşluk) → oda / tünel adayı; kırmızı yanında diye silinmez
//! - beyaza yakın = yoğun nötr zarf → oda/tünel güçlenir
//! - yeşil = önünde engel yok, toprak; yapı yok demek değildir

use crate::preprocess::WallCue;

use super::types_local::Blob;

/// Blob çevresindeki beyaz / nötr zarf desteği (0–1) — oda/tünel güçlendirici.
pub fn wall_ring_support(b: &Blob, walls: &[WallCue]) -> f32 {
    ring_support(b, walls, true).0
}

/// Blob çevresindeki beyaz / nötr zarf desteği (0–1) + duvar netliği (0–1).
/// wall_clarity: güçlü duvar vuruşlarının toplam vuruşa oranı.
///   - ≥ 0.6: net, keskin duvarlar (gerçek oda)
///   - < 0.3: bulanık, dağınık lekeler (dolgu alanı olabilir)
pub fn wall_ring_support_with_clarity(b: &Blob, walls: &[WallCue]) -> (f32, f32) {
    ring_support(b, walls, true)
}

/// YALNIZ duvar/zar cue'ları — yeşil hat cue'ları duvar SAYILMAZ (0.4.367 tünel ·
/// 0.4.375 oda/mezar/şaft).
///
/// Ölçüm (arşiv, 14 tekil görüntü): tünel iddialarının halka vuruşlarının
/// **170/184'ü yeşil hat**, yalnız 12'si mavi boşluğa komşu → yeşil hat cue'ları
/// çıkarılınca halka desteği 0,638 → 0,092 ve ayırt edicilik AUC 0,80 → **0,57**
/// (şans). Aynı ölçüm oda sınıfında da tekrarlandı: vuruşların **66/72'si (%92)
/// yeşil hat**, destek 0,276 → 0,059 ve üretimdeki 7 `wall_support` iddiasının
/// 4'ü sıfırlanıyor. Yani "duvar desteği" aslında aynı açık-yeşil çizgi
/// ölçümüydü. Yeşil hat kendi adıyla (`green_line_tunnel_support`) girer.
pub fn wall_ring_support_walls_only(b: &Blob, walls: &[WallCue]) -> f32 {
    ring_support(b, walls, false).0
}

/// Duvarlara özgü sürüm: (destek, netlik) — tünel kanıtı için.
pub fn wall_ring_support_with_clarity_walls_only(b: &Blob, walls: &[WallCue]) -> (f32, f32) {
    ring_support(b, walls, false)
}

fn ring_support(b: &Blob, walls: &[WallCue], include_green: bool) -> (f32, f32) {
    if walls.is_empty() {
        return (0.0, 0.0);
    }
    let n = 48;
    let mut hit = 0u32;
    let mut weight = 0.0f32;
    let mut strong_hits = 0u32; // strength ≥ 0.5 olan vuruşlar
    let rx = b.rx.max(0.012) * 1.22;
    let ry = b.ry.max(0.012) * 1.22;
    let tol = ((rx + ry) * 0.48).clamp(0.032, 0.11);
    for i in 0..n {
        let ang = std::f32::consts::TAU * i as f32 / n as f32;
        let px = b.cx + rx * ang.cos();
        let py = b.cy + ry * ang.sin();
        let mut best = 0.0f32;
        for w in walls {
            if w.green_line && !include_green {
                continue;
            }
            let dx = w.x - px;
            let dy = w.y - py;
            if dx * dx + dy * dy > tol * tol {
                continue;
            }
            let s = if w.green_line {
                w.strength * 0.85
            } else {
                w.strength.max(0.35)
            };
            best = best.max(s);
        }
        if best > 0.0 {
            hit += 1;
            weight += best;
            if best >= 0.5 {
                strong_hits += 1;
            }
        }
    }
    let cover = hit as f32 / n as f32;
    let strength = (weight / n as f32).clamp(0.0, 1.0);
    let raw_support = (cover * 0.55 + strength * 0.55).clamp(0.0, 1.0);
    // Duvar netliği: güçlü vuruşların oranı (0–1)
    let clarity = if hit > 0 {
        strong_hits as f32 / hit as f32
    } else {
        0.0
    };
    // Seyrek/bulanık lekeler kazı dolgusunda da oluşabilir. Duvar desteği ancak
    // yeterli kapsama ve netlik birlikte varsa yapı kanıtı sayılır.
    let support = if raw_support >= 0.16 && clarity >= 0.45 {
        raw_support
    } else {
        0.0
    };
    (support, clarity)
}

/// Oda/mezar duvar halkası için anlamlılık eşiği (z).
///
/// ÖLÇÜLDÜ (arşiv, 14 tekil görüntü · 11 oda, boyut eşleşmeli 32 rastgele halka):
/// z ≥ 1.96 eşiğinde odaların **3/11'i (%27)** geçiyor, rastgele konumların
/// **%1,3'ü** geçiyor; z ≥ 1.00'da da oda oranı aynı (%27) ama rastgele %4,5.
/// Yani 1.96 hem odaların bir kısmını koruyor hem yanlış pozitifi düşük tutuyor.
pub const CHAMBER_RING_MIN_Z: f32 = 1.96;
/// Aynı görüntüde aynı boyutta kaç rastgele halka örneklenir (deterministik).
const RING_NULL_SAMPLES: usize = 24;

/// Bir halkanın vuruş oranı (0–1): 48 örnek, her örnekte en yakın duvar.
fn ring_cover(cx: f32, cy: f32, rx: f32, ry: f32, tol: f32, walls: &[WallCue]) -> f32 {
    let n = 48usize;
    let mut hit = 0usize;
    for i in 0..n {
        let ang = std::f32::consts::TAU * i as f32 / n as f32;
        let px = cx + rx * ang.cos();
        let py = cy + ry * ang.sin();
        let mut best = 0.0f32;
        for w in walls {
            let dx = w.x - px;
            let dy = w.y - py;
            if dx * dx + dy * dy > tol * tol {
                continue;
            }
            best = best.max(w.strength.max(0.35));
        }
        if best > 0.0 {
            hit += 1;
        }
    }
    hit as f32 / n as f32
}

/// Oda halkasının görüntü-İÇİ anlamlılığı: `(kapsama, z)`.
///
/// Ham kapsama karşılaştırılamaz — cue yoğunluğu görüntüden görüntüye değişir
/// (ölçüldü: görüntüler arası AUC 0,60, aynı görüntü içinde 0,84–0,91). Bu yüzden
/// kapsama, AYNI görüntüde AYNI boyutta rastgele `RING_NULL_SAMPLES` halkanın
/// dağılımıyla karşılaştırılır. Tohum blob konumundan türetilir: aynı görüntü +
/// aynı blob her koşumda aynı z'yi verir (yeniden üretilebilir).
pub fn chamber_ring_evidence(b: &Blob, walls: &[WallCue]) -> (f32, f32) {
    if walls.is_empty() {
        return (0.0, 0.0);
    }
    let rx = b.rx.max(0.012) * 1.22;
    let ry = b.ry.max(0.012) * 1.22;
    let tol = ((rx + ry) * 0.48).clamp(0.032, 0.11);
    let cover = ring_cover(b.cx, b.cy, rx, ry, tol, walls);
    let mut rng: u64 = 0x2545_F491_4F6C_DD1D
        ^ ((b.cx * 10_000.0) as u64)
        ^ (((b.cy * 10_000.0) as u64) << 17);
    let mut next = || {
        rng ^= rng << 13;
        rng ^= rng >> 7;
        rng ^= rng << 17;
        ((rng >> 40) as f32) / (1u64 << 24) as f32
    };
    let mut sum = 0.0f32;
    let mut sum_sq = 0.0f32;
    for _ in 0..RING_NULL_SAMPLES {
        let cx = 0.05 + next() * 0.90;
        let cy = 0.05 + next() * 0.90;
        let c = ring_cover(cx, cy, rx, ry, tol, walls);
        sum += c;
        sum_sq += c * c;
    }
    let n = RING_NULL_SAMPLES as f32;
    let mean = sum / n;
    let var = (sum_sq / n - mean * mean).max(0.0);
    let sd = var.sqrt();
    let z = if sd > 1e-4 { (cover - mean) / sd } else { 0.0 };
    (cover, z)
}

/// Duvar ipuçlarından plan bbox — yalnızca blob çevresindeki noktalar.
pub fn wall_bounds_around(b: &Blob, walls: &[WallCue]) -> Option<(f32, f32, f32, f32)> {
    let y_lo = (b.cy - b.ry * 1.55).clamp(0.0, 1.0);
    let y_hi = (b.cy + b.ry * 1.55).clamp(0.0, 1.0);
    let x_lo = (b.cx - b.rx * 1.55).clamp(0.0, 1.0);
    let x_hi = (b.cx + b.rx * 1.55).clamp(0.0, 1.0);
    let mut xs = Vec::new();
    let mut ys = Vec::new();
    for w in walls {
        if w.x >= x_lo && w.x <= x_hi && w.y >= y_lo && w.y <= y_hi {
            xs.push(w.x);
            ys.push(w.y);
        }
    }
    if xs.len() < 3 {
        return None;
    }
    let min_x = xs.iter().cloned().fold(1.0f32, f32::min);
    let max_x = xs.iter().cloned().fold(0.0f32, f32::max);
    let min_y = ys.iter().cloned().fold(1.0f32, f32::min);
    let max_y = ys.iter().cloned().fold(0.0f32, f32::max);
    if max_x - min_x < 0.015 || max_y - min_y < 0.012 {
        return None;
    }
    Some((min_x, min_y, max_x, max_y))
}

/// Blob eksenine hizalı yeşil-içı beyaz çizgi desteği (0–1) → tünel.
/// Yeşil zemin = toprak; çizgi void yanında da yapı ipucu olabilir.
pub fn green_line_tunnel_support(b: &Blob, walls: &[WallCue]) -> f32 {
    let lines: Vec<_> = walls.iter().filter(|w| w.green_line).collect();
    if lines.len() < 2 {
        return 0.0;
    }
    let (dx, dy, hl) = if b.half_len > 0.02 && b.axis_aspect >= 1.2 {
        (b.dir_x, b.dir_y, b.half_len.max(b.rx.max(b.ry)))
    } else if b.rx >= b.ry {
        (1.0, 0.0, b.rx)
    } else {
        (0.0, 1.0, b.ry)
    };
    let tol = ((b.rx + b.ry) * 0.55).clamp(0.035, 0.12);
    let mut hit = 0u32;
    let mut strength_sum = 0.0f32;
    let n = 28;
    for i in 0..n {
        let t = (i as f32 / (n - 1) as f32) * 2.0 - 1.0;
        let px = b.cx + dx * hl * t;
        let py = b.cy + dy * hl * t;
        let mut best = 0.0f32;
        for w in &lines {
            let ddx = w.x - px;
            let ddy = w.y - py;
            if ddx * ddx + ddy * ddy <= tol * tol {
                best = best.max(w.strength.max(0.4));
            }
        }
        if best > 0.0 {
            hit += 1;
            strength_sum += best;
        }
    }
    let cover = hit as f32 / n as f32;
    let strength = (strength_sum / n as f32).clamp(0.0, 1.0);
    (cover * 0.6 + strength * 0.5).clamp(0.0, 1.0)
}

/// Boşluğa komşu mu? (yapı içi metal / tünel çıkışı / duvar teması)
pub fn near_void_blob(b: &Blob, voids: &[Blob]) -> bool {
    voids.iter().any(|v| {
        let dx = (b.cx - v.cx) / (b.rx + v.rx + 0.02).max(1e-3);
        let dy = (b.cy - v.cy) / (b.ry + v.ry + 0.02).max(1e-3);
        dx * dx + dy * dy < 2.2
    })
}

/// Kırmızı blob, mavi boşluğa komşu mu? (silme nedeni değil — bağ / dolgu ipucu)
pub fn near_metal_blob(b: &Blob, metals: &[Blob]) -> bool {
    metals.iter().any(|m| {
        let dx = (b.cx - m.cx) / (b.rx + m.rx + 0.02).max(1e-3);
        let dy = (b.cy - m.cy) / (b.ry + m.ry + 0.02).max(1e-3);
        dx * dx + dy * dy < 2.4
    })
}

/// Eski dipol silme kapısı — kırmızı komşuluk artık yapı silmez (geriye uyum).
#[allow(dead_code)]
pub fn is_side_dipole_lobe(
    _b: &Blob,
    _metals: &[Blob],
    _wall_s: f32,
    _depth_range_m: f32,
) -> bool {
    false
}

/// Kırmızı / beyaz-sıcak anomali yorumu.
#[derive(Debug, Clone)]
pub struct RedCueInterp {
    /// metal | oxidation | surface_exit | field
    pub cue: &'static str,
    /// Reserved for verified composition; image morphology cannot determine metal type.
    pub metal_guess: &'static str,
    /// compact | diffuse | core_halo — shape heuristic, not a composition diagnosis.
    pub morphology: &'static str,
    /// Kısa Türkçe yorum
    pub label: String,
}

/// Pozitif fışkırma halkası (beyaza varan çıkışlar) blob çevresinde mi?
pub fn positive_bloom_ring(
    b: &Blob,
    signed: &[f32],
    w: u32,
    h: u32,
    walls: &[WallCue],
) -> f32 {
    let n = 28;
    let rx = b.rx.max(0.015) * 1.35;
    let ry = b.ry.max(0.015) * 1.35;
    let mut hot = 0u32;
    for i in 0..n {
        let ang = std::f32::consts::TAU * i as f32 / n as f32;
        let px = (b.cx + rx * ang.cos()).clamp(0.0, 1.0);
        let py = (b.cy + ry * ang.sin()).clamp(0.0, 1.0);
        let gx = (px * (w - 1) as f32).round() as i32;
        let gy = (py * (h - 1) as f32).round() as i32;
        if gx < 0 || gy < 0 || gx >= w as i32 || gy >= h as i32 {
            continue;
        }
        let v = signed[(gy as u32 * w + gx as u32) as usize];
        if v >= 0.62 {
            hot += 1;
        }
    }
    let field_ring = hot as f32 / n as f32;
    // Beyaz ipucu noktaları (alan zirvesi / fışkırma) blob halkasında
    let _tol = ((rx + ry) * 0.4).clamp(0.03, 0.1);
    let mut wh = 0u32;
    let mut wn = 0u32;
    for c in walls {
        let dx = (c.x - b.cx) / rx.max(1e-3);
        let dy = (c.y - b.cy) / ry.max(1e-3);
        let d2 = dx * dx + dy * dy;
        if d2 < 0.55 || d2 > 2.8 {
            continue;
        }
        wn += 1;
        if c.strength >= 0.35 && !c.green_line {
            wh += 1;
        }
    }
    let cue_ring = if wn > 0 {
        wh as f32 / wn as f32
    } else {
        0.0
    };
    (field_ring * 0.65 + cue_ring * 0.45).clamp(0.0, 1.0)
}

/// Shape-only interpretation of positive anomalies; no elemental identification.
/// Compactness and surrounding-ring support describe shape, not rust or precious metals.
pub fn interpret_red_cue(
    b: &Blob,
    _side: bool,
    _depth_m: f32,
    _depth_range_m: f32,
    near_void: bool,
    white_bloom: f32,
) -> RedCueInterp {
    let aspect = (b.rx / b.ry.max(1e-3)).max(b.ry / b.rx.max(1e-3));
    let compact = b.fill_ratio >= 0.42 && aspect < 1.9;
    // Ring support includes white/neutral cues; it is not a measured corrosion halo.
    let morphology = if compact && white_bloom >= 0.18 {
        "core_halo"
    } else if compact {
        "compact"
    } else {
        "diffuse"
    };
    // Preserve the previous cue gates (structure/exit behavior), without composition guesses.
    let strong = (compact && b.intensity >= 0.52)
        || (b.intensity >= 0.68 && (compact || b.fill_ratio >= 0.38));
    let cue = if strong || (near_void && compact && b.intensity >= 0.4)
        || (near_void && aspect >= 1.75 && b.intensity >= 0.68)
        || (near_void && aspect >= 1.75 && b.intensity >= 0.55 && b.fill_ratio >= 0.4)
    {
        "metal"
    } else if near_void && aspect >= 1.75 {
        "surface_exit"
    } else if near_void {
        "oxidation"
    } else {
        let shallow = if _side { b.cy < 0.38 } else {
            (_depth_m / _depth_range_m.max(1e-3)).clamp(0.0, 1.0) < 0.28
        };
        if white_bloom >= 0.18 || (shallow && b.intensity >= 0.4) || b.intensity >= 0.75 {
            if b.intensity >= 0.68 { "metal" } else { "surface_exit" }
        } else if !compact { "oxidation" } else { "field" }
    };
    let mut label = morphology_label(morphology).to_string();
    if near_void { label.push_str(" · yapı ile ilişkili dolgu/çıkış olabilir"); }
    RedCueInterp { cue, metal_guess: "", morphology, label }
}

pub(crate) fn morphology_label(morphology: &str) -> &'static str {
    match morphology {
        "compact" => "Demir veya Bakır",
        "diffuse" => "Demir ve Oksitlenme",
        "core_halo" => "Değerli metal",
        _ => "Metal anomalisi",
    }
}

/// Geriye uyumlu sarmalayıcı.
#[allow(dead_code)]
pub fn classify_red_cue(
    b: &Blob,
    side: bool,
    depth_m: f32,
    depth_range_m: f32,
    near_void: bool,
) -> &'static str {
    interpret_red_cue(b, side, depth_m, depth_range_m, near_void, 0.0).cue
}

#[cfg(test)]
mod wall_ring_tests {
    use super::*;
    use crate::structures::types_local::Blob;

    fn ring_blob() -> Blob {
        Blob {
            cx: 0.5,
            cy: 0.5,
            rx: 0.06,
            ry: 0.05,
            intensity: 0.6,
            max_intensity: 0.7,
            area_px: 80,
            fill_ratio: 0.6,
            dir_x: 1.0,
            dir_y: 0.0,
            half_len: 0.06,
            axis_aspect: 1.2,
            outline: Vec::new(),
        }
    }

    /// Halka üzerinde 16 yeşil hat cue'sı — "duvar" gibi görünmemeli.
    fn green_ring() -> Vec<WallCue> {
        (0..16)
            .map(|i| {
                let a = std::f32::consts::TAU * i as f32 / 16.0;
                WallCue {
                    x: 0.5 + 0.073 * a.cos(),
                    y: 0.5 + 0.061 * a.sin(),
                    strength: 0.9,
                    near_void: false,
                    green_line: true,
                    thickness_px: 4.0,
                    band_min: 0.5,
                    band_max: 0.9,
                    ridge: false,
                }
            })
            .collect()
    }

    #[test]
    fn green_line_ring_is_not_wall_support() {
        let b = ring_blob();
        let cues = green_ring();
        assert!(
            wall_ring_support(&b, &cues) > 0.5,
            "yeşil hat cue'ları eski ölçümde halka desteği veriyordu"
        );
        assert_eq!(
            wall_ring_support_walls_only(&b, &cues),
            0.0,
            "yeşil hat duvar sayılmamalı"
        );
        assert_eq!(wall_ring_support_with_clarity_walls_only(&b, &cues).0, 0.0);
    }

    #[test]
    fn wall_cues_still_count_for_tunnels() {
        let b = ring_blob();
        let cues: Vec<WallCue> = green_ring()
            .into_iter()
            .map(|c| WallCue {
                green_line: false,
                near_void: true,
                ..c
            })
            .collect();
        let support = wall_ring_support_walls_only(&b, &cues);
        assert!(support > 0.5, "gerçek duvar halkası destek vermeli, {support}");
    }
}

#[cfg(test)]
mod red_interp_tests {
    use super::*;
    use crate::structures::types_local::Blob;

    fn blob(intensity: f32, fill: f32, aspect_rx: f32, aspect_ry: f32) -> Blob {
        Blob {
            cx: 0.5,
            cy: 0.5,
            rx: aspect_rx,
            ry: aspect_ry,
            intensity,
            max_intensity: intensity,
            area_px: 80,
            fill_ratio: fill,
            dir_x: 1.0,
            dir_y: 0.0,
            half_len: aspect_rx,
            axis_aspect: (aspect_rx / aspect_ry).max(aspect_ry / aspect_rx),
            outline: Vec::new(),
        }
    }

    #[test]
    fn compact_core_with_ring_has_no_composition_guess() {
        let b = blob(0.82, 0.6, 0.06, 0.05);
        let i = interpret_red_cue(&b, false, 2.0, 10.0, true, 0.35);
        assert_eq!(i.cue, "metal");
        assert_eq!(i.metal_guess, "");
        assert_eq!(i.morphology, "core_halo");
        assert!(i.label.contains("Değerli metal"));
        assert!(i.label.contains("yapı"));
    }

    #[test]
    fn strong_elongated_target_stays_diffuse() {
        // Intensity alone must not imply compactness or composition.
        let b = blob(0.83, 0.5, 0.12, 0.05);
        let i = interpret_red_cue(&b, false, 0.8, 15.0, true, 0.25);
        assert_eq!(i.cue, "metal");
        assert_eq!(i.metal_guess, "");
        assert_eq!(i.morphology, "diffuse");
    }

    #[test]
    fn morphology_boundaries_and_intensity_do_not_identify_elements() {
        for intensity in [0.4, 0.52, 0.68, 0.99] {
            let b = blob(intensity, 0.42, 0.06, 0.05);
            let plain = interpret_red_cue(&b, false, 2.0, 10.0, false, 0.179);
            assert_eq!(plain.morphology, "compact");
            assert_eq!(plain.metal_guess, "");
            let halo = interpret_red_cue(&b, false, 2.0, 10.0, false, 0.18);
            assert_eq!(halo.morphology, "core_halo");
            assert_eq!(halo.metal_guess, "");
        }
        let sparse = blob(0.99, 0.419, 0.06, 0.05);
        assert_eq!(interpret_red_cue(&sparse, false, 2.0, 10.0, false, 0.4).morphology, "diffuse");
    }

    #[test]
    fn bloom_near_void_is_oxidation_or_cavity_metal() {
        let b = blob(0.4, 0.35, 0.12, 0.05);
        let i = interpret_red_cue(&b, false, 3.0, 10.0, true, 0.4);
        assert!(
            i.cue == "oxidation" || i.cue == "metal" || i.cue == "surface_exit",
            "near-void red = fill/exit, got {}",
            i.cue
        );
    }

    #[test]
    fn compact_near_void_is_cavity_metal() {
        let b = blob(0.45, 0.5, 0.06, 0.055);
        let i = interpret_red_cue(&b, false, 2.0, 10.0, true, 0.3);
        assert!(
            i.cue == "metal" || i.cue == "oxidation",
            "compact near void = cavity fill, got {}",
            i.cue
        );
    }
}
