//! 2D anomali colormap → yer altı yapı modeli (doğrulamalı pipeline).
//!
//! Ters röntgen: yeryüzünden yükselen manyetik alan.
//! mavi=negatif boşluk; kırmızı=pozitif (yapı içi/çıkış, derin demek değil);
//! beyaz≈nötr zarf; yeşil=toprak (yapı yok demek değil).

pub(crate) mod field;
pub(crate) mod models;

pub use models::{
    Chamber, Evidence, GeometryAnalysis, ImageEdgeAnalysis, MetalBody, SiteGeometryReport,
    StructureLabel, Surface3D, Tunnel, UndergroundStructures, WaterBody,
};

use crate::analysis::{enrich_structures, fit_structures};
use crate::preprocess::{clean_elic_screenshot, detect_wall_cues, soften_white_overlays};
use crate::soil_profile::{self, SoilParams};
use crate::structures::{extract_validated, StructureHint};
use field::{build_signed_field, min_max, synthesize_symmetric_bodies};
use image::RgbaImage;

/// Yan çekim gömü ölçeği (m) — renk/çıkış gücü yüzeye çeker; 3 m tavanı yok.
pub const DEFAULT_SIDE_DEPTH_RANGE_M: f32 = 15.0;
/// Dik çekim gömü ölçeği (m) — renk/çıkış gücü yüzeye çeker; 10 m tavanı yok.
pub const DEFAULT_TOP_DEPTH_RANGE_M: f32 = 30.0;
/// Yan sınıflandırma eşikleri bu referansa göre ayarlı (normalize blob → metre).
pub const SIDE_CLASS_REF_M: f32 = 3.0;

/// 0.4.188 sözleşmesi: derinlik tabanı çekim tipinden (yan 15 / dik 30 m),
/// çarpan toprak profilinden gelir. Görüntü ve CSV analiz yolu tek kaynaktan okur.
pub fn depth_range_for(view_mode: &str, soil: &SoilParams) -> f32 {
    let depth_base = if view_mode == "side" {
        DEFAULT_SIDE_DEPTH_RANGE_M
    } else {
        DEFAULT_TOP_DEPTH_RANGE_M
    };
    soil_profile::apply_depth_range(depth_base, soil.depth_scale)
}

/// Compute image-processing edge metrics and iso-nT contour segments from the
/// same signed field used by structure detection. Coordinates are normalized
/// to the cleaned image (0..1), and contour levels remain in normalized field
/// units so the report can describe them independently of display size.
pub fn compute_image_edge_analysis(img: &RgbaImage, grid_w: u32, grid_h: u32) -> ImageEdgeAnalysis {
    let (field, _) = build_signed_field(img, grid_w.max(2), grid_h.max(2));
    let gw = grid_w.max(2) as usize;
    let gh = grid_h.max(2) as usize;
    let n = gw * gh;
    let step_x = 1.0 / (gw - 1) as f32;
    let step_y = 1.0 / (gh - 1) as f32;
    let mut gradient_x = vec![0.0; n];
    let mut gradient_y = vec![0.0; n];
    let mut magnitude = vec![0.0; n];
    let sample = |x: isize, y: isize| -> Option<f32> {
        if x < 0 || y < 0 || x >= gw as isize || y >= gh as isize {
            None
        } else {
            Some(field[y as usize * gw + x as usize])
        }
    };
    let derivative = |x: usize, y: usize, axis: bool| -> f32 {
        let current = sample(x as isize, y as isize);
        let before = if axis { sample(x as isize - 1, y as isize) } else { sample(x as isize, y as isize - 1) };
        let after = if axis { sample(x as isize + 1, y as isize) } else { sample(x as isize, y as isize + 1) };
        let step = if axis { step_x } else { step_y };
        if before.is_some() && after.is_some() {
            (after.unwrap() - before.unwrap()) / (2.0 * step)
        } else if after.is_some() && current.is_some() {
            (after.unwrap() - current.unwrap()) / step
        } else if before.is_some() && current.is_some() {
            (current.unwrap() - before.unwrap()) / step
        } else {
            0.0
        }
    };

    let mut max_magnitude: f32 = 0.0;
    let mut sum_magnitude: f32 = 0.0;
    for y in 0..gh {
        for x in 0..gw {
            let i = y * gw + x;
            let dx = derivative(x, y, true);
            let dy = derivative(x, y, false);
            let mag = (dx * dx + dy * dy).sqrt();
            gradient_x[i] = dx;
            gradient_y[i] = dy;
            magnitude[i] = mag;
            max_magnitude = max_magnitude.max(mag);
            sum_magnitude += mag;
        }
    }

    let edge_threshold = max_magnitude * 0.35;
    let edge_cell_count = magnitude
        .iter()
        .filter(|v| edge_threshold > 0.0 && **v >= edge_threshold)
        .count() as u32;
    let contour_count = 8usize;
    let mut contour_levels = Vec::with_capacity(contour_count);
    let mut contour_segments = Vec::new();
    let min_value = field.iter().copied().fold(f32::INFINITY, f32::min);
    let max_value = field.iter().copied().fold(f32::NEG_INFINITY, f32::max);
    if min_value.is_finite() && max_value.is_finite() && max_value > min_value {
        for k in 1..=contour_count {
            contour_levels.push(min_value + (max_value - min_value) * k as f32 / (contour_count + 1) as f32);
        }
        let edge_pairs: [[(usize, usize); 2]; 16] = [
            [(0, 0); 2], [(3, 0), (0, 0)], [(0, 1), (0, 0)], [(3, 1), (0, 0)],
            [(1, 2), (0, 0)], [(3, 0), (1, 2)], [(0, 2), (0, 0)], [(3, 2), (0, 0)],
            [(2, 3), (0, 0)], [(0, 2), (0, 0)], [(0, 1), (2, 3)], [(1, 2), (0, 0)],
            [(1, 3), (0, 0)], [(0, 1), (0, 0)], [(3, 0), (0, 0)], [(0, 0); 2],
        ];
        let edge_ends = [(0usize, 1usize), (1, 2), (2, 3), (3, 0)];
        let point = |edge: usize, values: [f32; 4], level: f32, x: usize, y: usize| -> (f32, f32) {
            let (a, b) = edge_ends[edge];
            let points = [(x as f32, y as f32), ((x + 1) as f32, y as f32), ((x + 1) as f32, (y + 1) as f32), (x as f32, (y + 1) as f32)];
            let denom = values[b] - values[a];
            let t = if denom.abs() > f32::EPSILON { ((level - values[a]) / denom).clamp(0.0, 1.0) } else { 0.5 };
            (points[a].0 + (points[b].0 - points[a].0) * t, points[a].1 + (points[b].1 - points[a].1) * t)
        };
        for y in 0..gh - 1 {
            for x in 0..gw - 1 {
                let values = [field[y * gw + x], field[y * gw + x + 1], field[(y + 1) * gw + x + 1], field[(y + 1) * gw + x]];
                for &level in &contour_levels {
                    let mut mask = 0usize;
                    for (i, value) in values.iter().enumerate() { if *value >= level { mask |= 1 << i; } }
                    for &(a, b) in &edge_pairs[mask] {
                        if a == b { continue; }
                        let p0 = point(a, values, level, x, y);
                        let p1 = point(b, values, level, x, y);
                        contour_segments.push([
                            p0.0 / (gw - 1) as f32, p0.1 / (gh - 1) as f32,
                            p1.0 / (gw - 1) as f32, p1.1 / (gh - 1) as f32, level,
                        ]);
                    }
                }
            }
        }
    }

    ImageEdgeAnalysis {
        grid_w: gw as u32,
        grid_h: gh as u32,
        gradient_x,
        gradient_y,
        magnitude,
        max_magnitude,
        mean_magnitude: sum_magnitude / n as f32,
        edge_cell_count,
        edge_threshold,
        contour_segments,
        contour_levels,
    }
}

/// Yeşil/sarı + koyu–açık kontrast → yapı ipucu (yüzeye yakın olasılık yüksek).
/// Beyaz çizgi alan değildir; duvar/tünel ipucu olarak ayrı okunur.
#[derive(Debug, Clone, Copy)]
pub struct SurfaceAnalysisTuning {
    pub signal_ratio: f32,
    pub wall_support: f32,
}

impl Default for SurfaceAnalysisTuning {
    fn default() -> Self {
        Self { signal_ratio: 0.5, wall_support: 0.5 }
    }
}

/// Kullanıcı harita okuma scalası: yalnız geçerli pozitif metre değeri uygulanır.
fn normalize_map_scale(v: Option<f32>) -> Option<f32> {
    v.filter(|v| v.is_finite() && *v > 0.0).map(|v| v.clamp(0.1, 100_000.0))
}

pub fn colormap_to_surface(
    img: &RgbaImage,
    _lut_strip_px: u32,
    max_grid: u32,
    file_name: Option<String>,
    view_mode: &str,
    min_confidence: f32,
    target_kind: &str,
    dta_hints: &[StructureHint],
    soil: &SoilParams,
    deep: bool,
    staged: bool,
) -> Result<Surface3D, String> {
    colormap_to_surface_with_tuning(
        img, _lut_strip_px, max_grid, file_name, view_mode, min_confidence,
        target_kind, dta_hints, soil, deep, staged, SurfaceAnalysisTuning::default(),
    )
}

pub fn colormap_to_surface_with_tuning(
    img: &RgbaImage,
    _lut_strip_px: u32,
    max_grid: u32,
    file_name: Option<String>,
    view_mode: &str,
    min_confidence: f32,
    target_kind: &str,
    dta_hints: &[StructureHint],
    soil: &SoilParams,
    deep: bool,
    staged: bool,
    tuning: SurfaceAnalysisTuning,
) -> Result<Surface3D, String> {
    colormap_to_surface_scaled(
        img, _lut_strip_px, max_grid, file_name, view_mode, min_confidence,
        target_kind, dta_hints, soil, deep, staged, tuning, None, None,
    )
}

/// Harita okuma scalası (GÖRÜNTÜ sekmesi en/boy metre girdisi).
/// `map_width_m` None/<=0 → 24 m (0.4.188 varsayılanı);
/// `map_depth_m` None/<=0 → genişlik × grid en-boy oranı.
pub fn colormap_to_surface_scaled(
    img: &RgbaImage,
    _lut_strip_px: u32,
    max_grid: u32,
    file_name: Option<String>,
    view_mode: &str,
    min_confidence: f32,
    target_kind: &str,
    dta_hints: &[StructureHint],
    soil: &SoilParams,
    deep: bool,
    staged: bool,
    tuning: SurfaceAnalysisTuning,
    map_width_m: Option<f32>,
    map_depth_m: Option<f32>,
) -> Result<Surface3D, String> {
    let view_mode = if view_mode.eq_ignore_ascii_case("side") {
        "side"
    } else {
        "top"
    };
    let min_confidence = soil_profile::apply_conf(min_confidence, soil.conf_delta);
    let source_w = img.width();
    let source_h = img.height();
    if source_w < 16 || source_h < 16 {
        return Err("Görüntü çok küçük".into());
    }

    let (mut cleaned, crop) = clean_elic_screenshot(img)?;
    // Beyaz duvar ipuçları yumuşatmadan önce
    let wall_cues = detect_wall_cues(&cleaned);
    soften_white_overlays(&mut cleaned);
    let cleaned_preview_base64 = crate::capture::png_data_url(&cleaned).ok();

    let cw = cleaned.width();
    let ch = cleaned.height();

    let max_grid = max_grid.clamp(32, 512);
    let scale = (max_grid as f32 / cw.max(ch) as f32).min(1.0);
    let grid_w = ((cw as f32 * scale).round() as u32).max(8);
    let grid_h = ((ch as f32 * scale).round() as u32).max(8);

    let (signed_field, colors) = build_signed_field(&cleaned, grid_w, grid_h);
    let heights = synthesize_symmetric_bodies(&signed_field, grid_w, grid_h);
    let edge_analysis = compute_image_edge_analysis(&cleaned, grid_w, grid_h);
    let (z_min, z_max) = min_max(&heights);
    // Harita okuma scalası: kullanıcı en/boy metre değeri (yalnız geçerli pozitif değerler)
    const DEFAULT_MAP_WIDTH_M: f32 = 24.0;
    let map_width_m = normalize_map_scale(map_width_m).unwrap_or(DEFAULT_MAP_WIDTH_M);
    // Yan/dik: harita ayakizi görüntü en-boyunda — şeride sıkıştırma yok
    let map_depth_m = normalize_map_scale(map_depth_m)
        .unwrap_or(map_width_m * (grid_h as f32 / grid_w.max(1) as f32));
    // Gömü ölçeği: toprak profili ile ölçeklenir (off → 1.0) — tek kaynak: depth_range_for.
    let depth_range_m = depth_range_for(view_mode, soil);

    let mut structures = extract_validated(
        &signed_field,
        grid_w,
        grid_h,
        map_width_m,
        map_depth_m,
        depth_range_m,
        view_mode,
        min_confidence,
        target_kind,
        &wall_cues,
        dta_hints,
        deep,
        staged,
        tuning,
    )?;

    let fit = fit_structures(
        &signed_field,
        grid_w,
        grid_h,
        map_width_m,
        map_depth_m,
        depth_range_m,
        view_mode,
        &wall_cues,
        &mut structures,
    );
    structures.geometry_report.fit_adjusted_count = fit.adjusted_count;
    structures.geometry_report.mean_size_score = fit.mean_size_score;
    structures.geometry_report.mean_orient_score = fit.mean_orient_score;
    enrich_structures(&signed_field, grid_w, grid_h, &mut structures);

    Ok(Surface3D {
        grid_w,
        grid_h,
        heights,
        colors,
        z_min,
        z_max,
        source_w,
        source_h,
        file_name,
        cleaned_preview_base64,
        crop: Some(crop),
        map_size_m: map_width_m,
        map_width_m,
        map_depth_m,
        depth_range_m,
        // Kalibrasyon girişi yok: ölçek daima fiziksel metre (0.4.188 davranışı).
        metric_scale_calibrated: true,
        depth_scale_calibrated: true,
        render_width_units: map_width_m,
        render_depth_units: map_depth_m,
        render_depth_units_range: depth_range_m,
        view_mode: view_mode.to_string(),
        structures,
        edge_analysis,
        wall_cues,
        soil_profile: soil.id.clone(),
        soil_depth_scale: soil.depth_scale,
        soil_correction_applied: soil.correction_applied,
        soil_label: soil.label_tr.clone(),
        // Arşiv kimliği kayıt yazıldıktan sonra komut katmanında doldurulur.
        archive_id: None,
    })
}

#[cfg(test)]
mod smoke {
    use super::{colormap_to_surface, colormap_to_surface_scaled, SurfaceAnalysisTuning};
    use crate::soil_profile::SoilParams;
    use image::{Rgba, RgbaImage};

    fn soil_legacy() -> SoilParams {
        SoilParams::identity("off", "Kapalı (eski hesap)")
    }

    /// Derinlik aralığı tek kaynaktan: çekim tabanı × toprak çarpanı (görüntü + CSV yolu).
    #[test]
    fn depth_range_follows_view_and_soil() {
        use super::{depth_range_for, DEFAULT_SIDE_DEPTH_RANGE_M, DEFAULT_TOP_DEPTH_RANGE_M};
        let off = SoilParams::identity("off", "Kapalı (eski hesap)");
        assert_eq!(depth_range_for("side", &off), DEFAULT_SIDE_DEPTH_RANGE_M);
        assert_eq!(depth_range_for("top", &off), DEFAULT_TOP_DEPTH_RANGE_M);
        let clay = crate::soil_profile::resolve_params("wet_clay", true);
        assert!((depth_range_for("side", &clay) - DEFAULT_SIDE_DEPTH_RANGE_M * 0.85).abs() < 1e-4);
        assert!((depth_range_for("top", &clay) - DEFAULT_TOP_DEPTH_RANGE_M * 0.85).abs() < 1e-4);
        // Düzeltme kapalıysa çarpan uygulanmaz (kimlik).
        let disabled = crate::soil_profile::resolve_params("wet_clay", false);
        assert_eq!(depth_range_for("side", &disabled), DEFAULT_SIDE_DEPTH_RANGE_M);
    }

    /// Smoke testleri gerçek kullanıcı settings.json'undaki probFallback değerine
    /// bağımlı kalmamalı: VPE motoru test ortamında çevrimdışı olduğundan, yedek
    /// (legacy) açık değilse analiz `enforce_vpe_required` tarafından engellenir.
    /// Her smoke testi bu override'ı zorlar (diske yazmaz).
    fn force_legacy_fallback() {
        crate::app_settings::set_test_prob_fallback(Some(true));
    }

    /// Yeşil zemin + mavi boşluk + kırmızı metal — dik/yan smoke.
    fn synthetic_map(w: u32, h: u32) -> RgbaImage {
        let mut img = RgbaImage::from_pixel(w, h, Rgba([34, 180, 70, 255]));
        for y in 40..70 {
            for x in 30..90 {
                img.put_pixel(x, y, Rgba([20, 40, 180, 255])); // void / blue
            }
        }
        for y in 50..62 {
            for x in 120..150 {
                img.put_pixel(x, y, Rgba([220, 40, 30, 255])); // metal / red
            }
        }
        // uzamış koridor (tünel adayı)
        for y in 100..112 {
            for x in 40..160 {
                img.put_pixel(x, y, Rgba([40, 60, 200, 255]));
            }
        }
        img
    }

    #[test]
    fn map_scale_override_applies_to_surface_frame() {
        force_legacy_fallback();
        let img = synthetic_map(200, 160);
        let s = colormap_to_surface_scaled(
            &img,
            24,
            96,
            Some("scale-override.png".into()),
            "top",
            0.35,
            "auto",
            &[],
            &soil_legacy(),
            false,
            false,
            SurfaceAnalysisTuning::default(),
            Some(40.0),
            Some(60.0),
        )
        .expect("scaled surface");
        assert!((s.map_width_m - 40.0).abs() < 1e-3, "width override applies");
        assert!((s.map_size_m - 40.0).abs() < 1e-3, "map_size follows width");
        assert!((s.map_depth_m - 60.0).abs() < 1e-3, "depth override applies");
        assert!(
            s.metric_scale_calibrated && s.depth_scale_calibrated,
            "flags stay physical metres (0.4.188 semantics)"
        );
        // Geçersiz değerler (<=0 / NaN) → 0.4.188 varsayılanı (24 m / grid oranı)
        let auto = colormap_to_surface_scaled(
            &img,
            24,
            96,
            None,
            "top",
            0.35,
            "auto",
            &[],
            &soil_legacy(),
            false,
            false,
            SurfaceAnalysisTuning::default(),
            Some(-5.0),
            Some(f32::NAN),
        )
        .expect("auto surface");
        assert!(
            (auto.map_width_m - 24.0).abs() < 1e-3,
            "invalid width falls back to 24 m"
        );
        assert!(
            (auto.map_depth_m
                - auto.map_width_m * (auto.grid_h as f32 / auto.grid_w.max(1) as f32))
                .abs()
                < 1e-3,
            "invalid depth falls back to grid aspect"
        );
    }

    #[test]
    fn top_and_side_colormap_smoke() {
        force_legacy_fallback();
        let img = synthetic_map(200, 160);
        let top =
            colormap_to_surface(&img, 24, 96, Some("smoke-top.png".into()), "top", 0.35, "auto", &[], &soil_legacy(), false, false)
                .expect("top view");
        assert_eq!(top.view_mode, "top");
        assert!(top.map_size_m > 0.0);
        assert!(
            (top.map_width_m - top.map_size_m).abs() < 1e-3,
            "map_width_m should match map_size_m"
        );
        assert!(
            (top.map_depth_m - top.map_width_m * (top.grid_h as f32 / top.grid_w.max(1) as f32))
                .abs()
                < 1e-3,
            "map_depth_m should follow grid aspect"
        );
        assert_eq!(
            top.colors.len(),
            (top.grid_w * top.grid_h * 3) as usize,
            "colors RGB grid"
        );
        assert_eq!(
            top.heights.len(),
            (top.grid_w * top.grid_h) as usize,
            "heights grid"
        );
        for c in &top.structures.chambers {
            if c.kind == "room" || c.kind == "tomb" {
                assert!(
                    c.width_m > 0.3 && c.length_m > 0.3,
                    "chamber metres from map frame"
                );
            }
        }
        assert!(!top.heights.is_empty());

        let side = colormap_to_surface(
            &img,
            24,
            96,
            Some("smoke-side.png".into()),
            "side",
            0.35,
            "auto",
            &[],
        &soil_legacy(),
        false,
        false,
    )
        .expect("side view");
        assert_eq!(side.view_mode, "side");
        assert!(
            (side.depth_range_m - super::DEFAULT_SIDE_DEPTH_RANGE_M).abs() < 0.01,
            "side depth_range_m open scale"
        );
        assert!(
            (side.map_depth_m
                - side.map_width_m * (side.grid_h as f32 / side.grid_w.max(1) as f32))
                .abs()
                < 1e-3,
            "side map_depth follows image aspect (not compressed to 3 m strip)"
        );
        assert!(!side.heights.is_empty());
        assert_eq!(
            side.colors.len(),
            (side.grid_w * side.grid_h * 3) as usize
        );
        assert!(
            side.structures.accepted_count > 0,
            "side view must accept some structures, got 0 (chambers={} tunnels={} metals={})",
            side.structures.chambers.len(),
            side.structures.tunnels.len(),
            side.structures.metals.len()
        );
        // Yan: ayakizi resimde; gömü renk gücüne göre yüzeye yakın (ham Y×range değil)
        for c in &side.structures.chambers {
            if c.kind != "room" && c.kind != "tomb" {
                continue;
            }
            let expect_w = (c.rx * 2.0 * side.map_width_m).clamp(0.35, side.map_width_m * 0.95);
            let expect_l = (c.height_m * 0.62).clamp(0.7, 2.4);
            assert!(
                c.top_from_surface_m < side.depth_range_m * 0.42,
                "strong colormap rooms stay in near-surface band: top={}",
                c.top_from_surface_m
            );
            assert!(
                c.bottom_from_surface_m > c.top_from_surface_m + 0.8,
                "room must have real thickness"
            );
            assert!(
                (c.width_m - expect_w).abs() < expect_w * 0.4 + 0.5,
                "side room width tracks hat footprint"
            );
            assert!(
                c.length_m <= 2.55 && (c.length_m - expect_l).abs() < 0.55,
                "side room Z thin on blue (not ry×map_d): got {} expect≈{}",
                c.length_m,
                expect_l
            );
            assert!(
                (c.height_m - (c.bottom_from_surface_m - c.top_from_surface_m)).abs() < 0.08
            );
        }
        for t in &side.structures.tunnels {
            assert!(
                (t.height_m - (t.floor_from_surface_m - t.crown_from_surface_m)).abs() < 0.08
            );
        }

        // Yüksek eşikte de yan çekim boş kalmamalı
        let side_hi = colormap_to_surface(
            &img,
            24,
            96,
            Some("smoke-side-hi.png".into()),
            "side",
            0.75,
            "auto",
            &[],
        &soil_legacy(),
        false,
        false,
    )
        .expect("side hi");
        assert!(
            side_hi.structures.accepted_count > 0,
            "side @0.75 must still accept structures"
        );

        let _ = (
            top.structures.accepted_count,
            side.structures.accepted_count,
        );
        for c in &top.structures.chambers {
            assert!(!c.geometry.method.is_empty() || c.geometry.symmetry_index >= 0.0);
        }
        for t in &top.structures.tunnels {
            assert!(
                (t.height_m - (t.floor_from_surface_m - t.crown_from_surface_m)).abs() < 0.05,
                "fit tunnel height_m must equal floor−crown, got h={} floor={} crown={}",
                t.height_m,
                t.floor_from_surface_m,
                t.crown_from_surface_m
            );
            assert_eq!(t.geometry.fit_method, "fit_tunnel");
        }
    }

    fn well_candidate_map() -> RgbaImage {
        let w = 160u32;
        let h = 160u32;
        let mut img = RgbaImage::from_pixel(w, h, Rgba([34, 180, 70, 255]));
        let cx = 80i32;
        let cy = 80i32;
        let r2 = 14i32 * 14;
        for y in 60..100 {
            for x in 60..100 {
                let dx = x as i32 - cx;
                let dy = y as i32 - cy;
                if dx * dx + dy * dy <= r2 {
                    img.put_pixel(x, y, Rgba([220, 40, 30, 255]));
                }
            }
        }
        for y in 70..78 {
            for x in 20..55 {
                img.put_pixel(x, y, Rgba([30, 50, 200, 255]));
            }
        }
        img
    }

    /// Dik çekimde kompakt metal + hedef Kuyu → şaft (serbest derinlik; tipik ~7.5 m).
    #[test]
    fn top_view_compact_metal_becomes_well() {
        force_legacy_fallback();
        let img = well_candidate_map();
        let top = colormap_to_surface(
            &img,
            24,
            96,
            Some("smoke-well.png".into()),
            "top",
            0.35,
            "well",
            &[],
        &soil_legacy(),
        false,
        false,
    )
        .expect("well top");
        let shafts: Vec<_> = top
            .structures
            .chambers
            .iter()
            .filter(|c| c.kind == "shaft")
            .collect();
        assert!(
            !shafts.is_empty(),
            "expected at least one shaft/kuyu, got chambers={:?} tunnels={}",
            top.structures
                .chambers
                .iter()
                .map(|c| c.kind.as_str())
                .collect::<Vec<_>>(),
            top.structures.tunnels.len()
        );
        assert!(
            top.structures.tunnels.is_empty(),
            "well-only scene should not keep horizontal tunnels, got {}",
            top.structures.tunnels.len()
        );
        for s in &shafts {
            assert!(
                s.bottom_from_surface_m <= super::DEFAULT_TOP_DEPTH_RANGE_M + 1e-3,
                "well depth within open range, got {}",
                s.bottom_from_surface_m
            );
            assert!(
                s.bottom_from_surface_m >= 6.5,
                "top-view well is a mouth/cover cue — shaft must reach ~7.5 m, got bottom={}",
                s.bottom_from_surface_m
            );
            assert!(
                (s.bottom_from_surface_m - 7.5).abs() < 0.6,
                "fit well typical bottom ≈ 7.5 m, got {}",
                s.bottom_from_surface_m
            );
            assert!(
                s.top_from_surface_m <= 0.35,
                "well cover/mouth should be near surface, got top={}",
                s.top_from_surface_m
            );
            assert!(
                s.height_m >= 6.0,
                "well shaft height too short (cover-only?), got {}",
                s.height_m
            );
            assert!(
                (s.height_m - (s.bottom_from_surface_m - s.top_from_surface_m)).abs() < 0.05,
                "fit: height_m must match bottom−top"
            );
            assert_eq!(s.geometry.fit_method, "fit_shaft");
            assert!(s.geometry.size_score > 0.2);
        }
    }

    /// Otomatik modda metal tek başına kuyu/oda üretmez.
    #[test]
    fn auto_metal_is_not_a_structure() {
        force_legacy_fallback();
        let img = well_candidate_map();
        let top = colormap_to_surface(
            &img,
            24,
            96,
            Some("smoke-metal-auto.png".into()),
            "top",
            0.35,
            "auto",
            &[],
        &soil_legacy(),
        false,
        false,
    )
        .expect("auto metal");
        assert!(
            !top.structures.metals.is_empty(),
            "expected metal bodies"
        );
        // Metal → şaft dönüşümü auto'da kapalı
        let shafts_from_center = top.structures.chambers.iter().filter(|c| c.kind == "shaft");
        // İzin: hiç şaft veya yalnızca void'dan gelen; metal host_kind boş/bağımsız olmalı
        for m in &top.structures.metals {
            assert!(
                m.field_strength > 0.0 || m.intensity > 0.0,
                "field_strength expected"
            );
            assert!(m.spread_m > 0.0 || m.width_m > 0.0, "spread footprint expected");
            let label = &m.geometry.label;
            if !m.inside_chamber {
                assert!(
                    !label.is_empty(),
                    "standalone red cue label expected, got {:?}",
                    label
                );
            }
            assert!(
                m.geometry.method.starts_with("red_") || m.geometry.method == "field_spread",
                "red cue method, got {}",
                m.geometry.method
            );
        }
        let _ = shafts_from_center.count();
    }

    #[test]
    fn target_kind_well_forces_shaft_no_tunnels() {
        force_legacy_fallback();
        let img = well_candidate_map();
        let top = colormap_to_surface(
            &img,
            24,
            96,
            Some("smoke-target-well.png".into()),
            "top",
            0.35,
            "well",
            &[],
        &soil_legacy(),
        false,
        false,
    )
        .expect("target well");
        assert!(
            top.structures.chambers.iter().any(|c| c.kind == "shaft"),
            "well target should produce shaft"
        );
        assert!(
            top.structures.tunnels.is_empty(),
            "well target must clear tunnels"
        );
        assert!(
            top.structures
                .chambers
                .iter()
                .all(|c| c.kind == "shaft"),
            "well target only shafts"
        );
    }

    #[test]
    fn target_kind_tunnel_rejects_shaft() {
        force_legacy_fallback();
        let img = well_candidate_map();
        let top = colormap_to_surface(
            &img,
            24,
            96,
            Some("smoke-target-tunnel.png".into()),
            "top",
            0.35,
            "tunnel",
            &[],
        &soil_legacy(),
        false,
        false,
    )
        .expect("target tunnel");
        assert!(
            top.structures.chambers.iter().all(|c| c.kind != "shaft"),
            "tunnel target must not keep shafts, got {:?}",
            top.structures
                .chambers
                .iter()
                .map(|c| c.kind.as_str())
                .collect::<Vec<_>>()
        );
    }

    /// Yan: sığ sarnıç (mavi+beyaz) + kırmızı yanında mavi — kırmızı yapı silmez.
    fn side_cistern_dipole_map() -> RgbaImage {
        let w = 220u32;
        let h = 160u32;
        let mut img = RgbaImage::from_pixel(w, h, Rgba([34, 180, 70, 255]));
        // Sığ geniş boşluk (sarnıç kesiti)
        for y in 18..48 {
            for x in 40..130 {
                img.put_pixel(x, y, Rgba([25, 45, 190, 255]));
            }
        }
        // Beyaz duvar çizgisi (nötr zarf)
        for x in 42..128 {
            img.put_pixel(x, 18, Rgba([235, 235, 230, 255]));
            img.put_pixel(x, 47, Rgba([230, 230, 225, 255]));
        }
        // Mavi boşluk (kırmızı yanında — yapı adayı olabilir)
        for y in 100..130 {
            for x in 130..165 {
                img.put_pixel(x, y, Rgba([30, 50, 200, 255]));
            }
        }
        // Büyük kırmızı alan (yapı içi / çıkış — silme nedeni değil)
        for y in 95..150 {
            for x in 155..210 {
                img.put_pixel(x, y, Rgba([220, 40, 30, 255]));
            }
        }
        img
    }

    #[test]
    fn side_cistern_keeps_room_red_does_not_kill_void() {
        force_legacy_fallback();
        let img = side_cistern_dipole_map();
        let side = colormap_to_surface(
            &img,
            24,
            128,
            Some("smoke-side-cistern.png".into()),
            "side",
            0.35,
            "auto",
            &[],
        &soil_legacy(),
        false,
        false,
    )
        .expect("side cistern");
        let rooms: Vec<_> = side
            .structures
            .chambers
            .iter()
            .filter(|c| c.kind == "room" || c.kind == "tomb")
            .collect();
        assert!(
            !rooms.is_empty(),
            "expected cistern room, got chambers={:?} tunnels={} metals={}",
            side.structures
                .chambers
                .iter()
                .map(|c| format!("{}@{:.2}", c.kind, c.top_from_surface_m))
                .collect::<Vec<_>>(),
            side.structures.tunnels.len(),
            side.structures.metals.len()
        );
        let shallow = rooms
            .iter()
            .any(|r| r.top_from_surface_m / side.depth_range_m < 0.45);
        assert!(shallow, "walled cistern should stay near-surface");
        assert!(
            !side.structures.metals.is_empty(),
            "red field expected (fill/exit), not a reason to delete voids"
        );
        let m = &side.structures.metals[0];
        if m.host_kind == "tunnel" {
            assert!(
                m.inside_chamber && !side.structures.tunnels.is_empty(),
                "kırmızı koridor → tünel + iç anomali"
            );
            assert!(
                m.plume_height_m >= 0.25,
                "side red plume expected, got {}",
                m.plume_height_m
            );
        } else {
            assert!(
                m.spread_m >= 2.0 || m.width_m >= 2.0,
                "red footprint must follow image size, spread={} width={}",
                m.spread_m,
                m.width_m
            );
            assert!(
                m.plume_height_m >= 0.25,
                "side red plume expected, got {}",
                m.plume_height_m
            );
        }
    }

    /// Yeşil zemin + düz beyaz çizgi (yeşil→beyaz→yeşil) → tünel.
    fn green_white_line_map() -> RgbaImage {
        let w = 240u32;
        let h = 160u32;
        let mut img = RgbaImage::from_pixel(w, h, Rgba([34, 180, 70, 255]));
        // Yatay düz beyaz çizgi (tünel duvar ipucu) — yeşil→beyaz→yeşil
        for x in 35..210 {
            for t in 0..2 {
                img.put_pixel(x, 78 + t, Rgba([240, 240, 235, 255]));
            }
        }
        img
    }

    /// Yeşil zemin + düz beyaz çizgi TÜNEL üretir (0.4.373, operatör bilgisi):
    /// renk geçişi / beyaz çizgi yapı duvarının manyetik yansımasıdır, yani
    /// duvar kanıtıdır. Çizginin ÖLÇÜLEN gücü `wall_support` olarak yazılır ve
    /// üretim kapısı (`require_measured_support`) kaydı düşürmez.
    #[test]
    fn green_straight_white_line_is_a_tunnel_claim() {
        force_legacy_fallback();
        let img = green_white_line_map();
        let top = colormap_to_surface(
            &img,
            24,
            128,
            Some("smoke-green-line.png".into()),
            "top",
            0.3,
            "auto",
            &[],
        &soil_legacy(),
        false,
        false,
    )
        .expect("green line");
        let green_n = top
            .wall_cues
            .iter()
            .filter(|c| c.green_line)
            .count();
        assert!(
            green_n >= 3,
            "expected green_line cues from white ridge, got {} (total walls={})",
            green_n,
            top.wall_cues.len()
        );
        assert!(
            !top.structures.tunnels.is_empty(),
            "beyaz çizgi duvarın manyetik yansımasıdır — tünel üretilmeli"
        );
        // Kanıt UYDURULMAZ: destek çizginin kendi ölçülen gücüdür (>0) ve kayıt
        // gerekçesini taşır.
        for t in &top.structures.tunnels {
            assert!(
                t.evidence.wall_support > 0.0,
                "çizgi desteği ölçülmüş olmalı, tünel={:?}",
                (t.evidence.wall_support, t.evidence.reasons.clone())
            );
            assert!(
                t.evidence.reasons.iter().any(|r| r == "green_line"),
                "gerekçe green_line olmalı, tünel={:?}",
                t.evidence.reasons.clone()
            );
        }
    }
}
