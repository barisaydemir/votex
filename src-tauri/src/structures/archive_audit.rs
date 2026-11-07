//! Arşiv denetimi (ölçüm, normal test koşumunda ÇALIŞMAZ).
//!
//! `VOTEX_ARCHIVE_DIR` verilince arşivdeki her vakanın saklı görüntüsünü
//! (`source.jpg`) ÜRETİM yolundan (`surface::colormap_to_surface_scaled`) yeniden
//! analiz eder ve kalan tünel iddialarını ölçer. Amaç: "duvarsız kurtarma adayı
//! üretilmiyor" kuralının gerçek saha görüntülerinde ne bıraktığını SAYIYLA
//! görmek — tahminle değil.
//!
//! Koşum:
//! ```text
//! VOTEX_ARCHIVE_DIR=%APPDATA%/Votex/archive \
//!   cargo test --manifest-path src-tauri/Cargo.toml --lib \
//!   archive_audit -- --ignored --nocapture
//! ```
//!
//! Çıktı: vaka başına eski (arşivdeki `surface.json`) ↔ yeni (yeniden koşum)
//! tünel sayıları ve kalan tünellerin duvar desteği/gerekçe/gövde etiketi.
//! `target/release` gerektirmez; VPE motoru çevrimdışıysa yerel yedeğe düşer.

#[cfg(test)]
mod tests {
    use crate::surface::SurfaceAnalysisTuning;
    use sha2::Digest;
    use std::path::Path;

    fn stored_tunnel_count(dir: &Path) -> Option<usize> {
        let raw = std::fs::read_to_string(dir.join("surface.json")).ok()?;
        let v: serde_json::Value = serde_json::from_str(&raw).ok()?;
        Some(
            v.get("structures")
                .and_then(|s| s.get("tunnels"))
                .and_then(|t| t.as_array())
                .map(|a| a.len())
                .unwrap_or(0),
        )
    }

    /// Kalan tünel iddialarının dayandığı `wall_ring_support` GERÇEKTEN duvar mı
    /// ölçüyor, yoksa kolormapta her yerde bulunan renk geçişini mi?
    ///
    /// Ölçüm: her tünelin çevresindeki halka desteği ile AYNI görüntüdeki rastgele
    /// konumların (aynı blob büyüklüğü) halka desteği karşılaştırılır.
    ///   - Tüneller rastgeleden ayrışmıyorsa metrik konum ayırt etmiyor.
    ///   - Halka vuruşlarının ne kadarı mavi boşluğa komşu (`near_void`) ve ne kadarı
    ///     yeşil hat kaynaklı — "duvar" iddiasının bileşimi yazılır.
    /// Metal sınıfı KARARLILIĞI: son tünel değişiklikleri (0.4.365–367) metal
    /// morfolojisini/label'ını değiştirdi mi? Saklanan `surface.json` (önceki motor)
    /// ile yeniden koşum, normalize konuma göre eşleştirilir.
    #[test]
    #[ignore = "metal sınıfı kararlılığı (VOTEX_ARCHIVE_DIR gerekir)"]
    fn archive_metal_class_is_stable_across_tunnel_gate() {
        use crate::surface::SurfaceAnalysisTuning;
        use sha2::{Digest as _, Sha256};
        use std::path::Path;

        let dir = std::env::var("VOTEX_ARCHIVE_DIR")
            .expect("VOTEX_ARCHIVE_DIR gerekli (arşiv klasörü)");
        let root = Path::new(&dir);
        let mut entries: Vec<_> = std::fs::read_dir(root)
            .expect("arşiv okunamadı")
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        entries.sort();

        let morph = |m: &serde_json::Value| -> String {
            (m.get("evidence")
                .and_then(|e| e.get("reasons"))
                .and_then(|r| r.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|r| r.as_str())
                        .filter(|r| r.starts_with("morphology:"))
                        .map(|r| r.to_string())
                        .collect::<Vec<_>>()
                        .join("+")
                })
                .unwrap_or_default())
        };
        let label = |m: &serde_json::Value| -> String {
            m.get("geometry")
                .and_then(|g| g.get("label"))
                .and_then(|l| l.as_str())
                .unwrap_or("")
                .to_string()
        };

        let mut seen: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
        let mut images = 0usize;
        let mut old_total = 0usize;
        let mut new_total = 0usize;
        let mut matched = 0usize;
        let mut morph_changed = 0usize;
        let mut label_changed = 0usize;
        let mut changes: Vec<String> = Vec::new();
        // Operatör bulgusu: "değerli metalde oksitlenmiş metal oldu". Metalin
        // TÜNEL kapısından sonra kaybolup kaybolmadığını ayır: sınıf değişimi mi,
        // yoksa kayıt düşmesi mi? Etiket "Değerli metal" içeren kayıt sayılır.
        let mut old_precious = 0usize;
        let mut new_precious = 0usize;
        let mut per_case: Vec<String> = Vec::new();

        for case in entries {
            let meta_raw = match std::fs::read_to_string(case.join("meta.json")) {
                Ok(v) => v,
                Err(_) => continue,
            };
            let meta: serde_json::Value = serde_json::from_str(&meta_raw).expect("meta bozuk");
            let source = ["jpg", "jpeg", "png"]
                .iter()
                .map(|ext| case.join(format!("source.{ext}")))
                .find(|p| p.exists());
            let Some(source) = source else { continue };
            let bytes = std::fs::read(&source).unwrap_or_default();
            let digest: String = Sha256::digest(&bytes)
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect();
            if !seen.insert(digest) {
                continue;
            }
            let Ok(img) = image::open(&source) else { continue };
            let soil = crate::soil_profile::resolve_params(
                meta.get("soilProfile")
                    .and_then(|v| v.as_str())
                    .unwrap_or("off"),
                true,
            );
            let Ok(surface) = crate::surface::colormap_to_surface_scaled(
                &img.to_rgba8(),
                meta.get("lutStripPx").and_then(|v| v.as_u64()).unwrap_or(24) as u32,
                192,
                None,
                meta.get("viewMode").and_then(|v| v.as_str()).unwrap_or("top"),
                meta.get("minConfidence")
                    .and_then(|v| v.as_f64())
                    .unwrap_or(0.48) as f32,
                meta.get("targetKind")
                    .and_then(|v| v.as_str())
                    .unwrap_or("auto"),
                &[],
                &soil,
                false,
                false,
                SurfaceAnalysisTuning {
                    signal_ratio: 0.5,
                    wall_support: 0.5,
                },
                None,
                None,
            ) else {
                continue;
            };
            images += 1;

            let old_raw = std::fs::read_to_string(case.join("surface.json")).unwrap_or_default();
            let old_json: serde_json::Value =
                serde_json::from_str(&old_raw).unwrap_or(serde_json::Value::Null);
            let old_metals = old_json
                .get("structures")
                .and_then(|s| s.get("metals"))
                .and_then(|m| m.as_array())
                .cloned()
                .unwrap_or_default();
            old_total += old_metals.len();
            new_total += surface.structures.metals.len();
            let case_old_precious = old_metals
                .iter()
                .filter(|m| label(m).contains("Değerli"))
                .count();
            let case_new_precious = surface
                .structures
                .metals
                .iter()
                .filter(|m| m.geometry.label.contains("Değerli"))
                .count();
            old_precious += case_old_precious;
            new_precious += case_new_precious;
            if old_metals.len() != surface.structures.metals.len()
                || case_old_precious != case_new_precious
            {
                let old_words = old_metals
                    .iter()
                    .map(|m| {
                        let l = label(m);
                        format!(
                            "{}{}",
                            if l.contains("Değerli") { "DEĞERLİ" } else { "adi" },
                            if l.contains("tünel") { "(tünel)" } else { "" }
                        )
                    })
                    .collect::<Vec<_>>()
                    .join(", ");
                let new_words = surface
                    .structures
                    .metals
                    .iter()
                    .map(|m| {
                        format!(
                            "{}{}",
                            if m.geometry.label.contains("Değerli") { "DEĞERLİ" } else { "adi" },
                            if m.host_kind.is_empty() {
                                "(host yok)"
                            } else {
                                ""
                            }
                        )
                    })
                    .collect::<Vec<_>>()
                    .join(", ");
                per_case.push(format!(
                    "{} · metal {} → {} · [{}] ⇒ [{}]",
                    case.file_name().unwrap_or_default().to_string_lossy(),
                    old_metals.len(),
                    surface.structures.metals.len(),
                    old_words,
                    new_words
                ));
            }

            for nm in &surface.structures.metals {
                let mut best: Option<(f32, &serde_json::Value)> = None;
                for om in &old_metals {
                    let ox = om.get("cx").and_then(|v| v.as_f64()).unwrap_or(-9.0) as f32;
                    let oy = om.get("cy").and_then(|v| v.as_f64()).unwrap_or(-9.0) as f32;
                    let d = ((nm.cx - ox).powi(2) + (nm.cy - oy).powi(2)).sqrt();
                    if best.map(|(bd, _)| d < bd).unwrap_or(true) {
                        best = Some((d, om));
                    }
                }
                let Some((dist, om)) = best else { continue };
                if dist > 0.06 {
                    continue;
                }
                matched += 1;
                let old_m = morph(om);
                let new_m = nm
                    .evidence
                    .reasons
                    .iter()
                    .filter(|r| r.starts_with("morphology:"))
                    .cloned()
                    .collect::<Vec<_>>()
                    .join("+");
                if old_m != new_m {
                    morph_changed += 1;
                    if changes.len() < 8 {
                        changes.push(format!(
                            "{} · ({:.3},{:.3}) {} → {}",
                            case.file_name().unwrap_or_default().to_string_lossy(),
                            nm.cx,
                            nm.cy,
                            if old_m.is_empty() { "(yok)" } else { &old_m },
                            if new_m.is_empty() { "(yok)" } else { &new_m }
                        ));
                    }
                }
                if label(om) != nm.geometry.label {
                    label_changed += 1;
                }
            }
        }

        println!("\n=== METAL SINIFI KARARLILIĞI ===");
        println!("görüntü: {images} · metal eski {old_total} → yeni {new_total}");
        println!("eşleşen metal: {matched} · morfoloji değişen: {morph_changed} · label değişen: {label_changed}");
        println!(
            "motor etiketi 'Değerli metal': eski {old_precious} → yeni {new_precious}"
        );
        for c in &changes {
            println!("  {c}");
        }
        println!("metal sayısı/sınıfı değişen vakalar:");
        for c in &per_case {
            println!("  {c}");
        }
    }

    #[test]
    #[ignore = "duvar halkası ölçümünün ayırt ediciliği (VOTEX_ARCHIVE_DIR gerekir)"]
    fn wall_ring_support_separates_tunnels_from_random_positions() {
        use super::super::cues::{green_line_tunnel_support, wall_ring_support};
        use super::super::types_local::Blob;
        use crate::surface::SurfaceAnalysisTuning;
        use sha2::{Digest as _, Sha256};
        use std::path::Path;

        let dir = std::env::var("VOTEX_ARCHIVE_DIR")
            .expect("VOTEX_ARCHIVE_DIR gerekli (arşiv klasörü)");
        let root = Path::new(&dir);
        let mut entries: Vec<_> = std::fs::read_dir(root)
            .expect("arşiv okunamadı")
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        entries.sort();

        let mut seen: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
        let mut images = 0usize;
        let mut tunnel_supports: Vec<f32> = Vec::new();
        let mut null_supports: Vec<f32> = Vec::new();
        let mut ring_hits = 0usize;
        let mut ring_hits_near_void = 0usize;
        let mut ring_hits_green = 0usize;
        // Yeşil hat cue'ları HARİÇ halka desteği: gerçek duvar adayı.
        let mut wall_only_supports: Vec<f32> = Vec::new();
        let mut wall_only_null: Vec<f32> = Vec::new();
        let mut tunnels_from_green_line_support = 0usize;
        let mut measured = 0usize;

        for case in entries {
            let meta_raw = match std::fs::read_to_string(case.join("meta.json")) {
                Ok(v) => v,
                Err(_) => continue,
            };
            let meta: serde_json::Value = serde_json::from_str(&meta_raw).expect("meta bozuk");
            let source = ["jpg", "jpeg", "png"]
                .iter()
                .map(|ext| case.join(format!("source.{ext}")))
                .find(|p| p.exists());
            let Some(source) = source else { continue };
            let bytes = std::fs::read(&source).unwrap_or_default();
            let digest: String = Sha256::digest(&bytes)
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect();
            if !seen.insert(digest) {
                continue;
            }
            let Ok(img) = image::open(&source) else { continue };
            let soil_id = meta
                .get("soilProfile")
                .and_then(|v| v.as_str())
                .unwrap_or("off");
            let soil = crate::soil_profile::resolve_params(soil_id, true);
            let Ok(surface) = crate::surface::colormap_to_surface_scaled(
                &img.to_rgba8(),
                meta.get("lutStripPx").and_then(|v| v.as_u64()).unwrap_or(24) as u32,
                192,
                None,
                meta.get("viewMode").and_then(|v| v.as_str()).unwrap_or("top"),
                meta.get("minConfidence")
                    .and_then(|v| v.as_f64())
                    .unwrap_or(0.48) as f32,
                meta.get("targetKind")
                    .and_then(|v| v.as_str())
                    .unwrap_or("auto"),
                &[],
                &soil,
                false,
                false,
                SurfaceAnalysisTuning {
                    signal_ratio: 0.5,
                    wall_support: 0.5,
                },
                None,
                None,
            ) else {
                continue;
            };
            images += 1;
            let cues = &surface.wall_cues;
            if cues.is_empty() {
                continue;
            }
            let wall_cues_only: Vec<crate::preprocess::WallCue> =
                cues.iter().filter(|c| !c.green_line).copied().collect();
            let map_w = surface.map_width_m.max(1.0);
            let map_d = surface.map_depth_m.max(1.0);
            let mut rng: u64 = 0x9E37_79B9_7F4A_7C15 ^ images as u64;
            let mut next = || {
                rng ^= rng << 13;
                rng ^= rng >> 7;
                rng ^= rng << 17;
                ((rng >> 40) as f32) / (1u64 << 24) as f32
            };

            for t in &surface.structures.tunnels {
                let rx = ((t.x1 - t.x0).abs() * 0.5).clamp(0.012, 0.30);
                let ry = (t.width_m / (2.0 * map_d)).clamp(0.012, 0.30);
                let blob = Blob {
                    cx: (t.x0 + t.x1) * 0.5,
                    cy: (t.y0 + t.y1) * 0.5,
                    rx,
                    ry,
                    intensity: t.confidence.max(0.5),
                    max_intensity: t.confidence.max(0.5),
                    area_px: 100,
                    fill_ratio: 0.6,
                    dir_x: 1.0,
                    dir_y: 0.0,
                    half_len: rx.max(ry),
                    axis_aspect: 2.0,
                    outline: Vec::new(),
                };
                let support = wall_ring_support(&blob, cues);
                tunnel_supports.push(support);
                wall_only_supports.push(wall_ring_support(&blob, &wall_cues_only));
                measured += 1;
                // Halka bileşimi: hangi cue'lar vuruyor?
                let mut weight = 0.0f32;
                for w in cues {
                    let dx = w.x - blob.cx;
                    let dy = w.y - blob.cy;
                    let d = (dx * dx + dy * dy).sqrt();
                    let ring = (blob.rx * 1.22).max(blob.ry * 1.22);
                    if (d - ring).abs() > (ring * 0.48).clamp(0.032, 0.11) {
                        continue;
                    }
                    weight += w.strength;
                    ring_hits += 1;
                    if w.near_void {
                        ring_hits_near_void += 1;
                    }
                    if w.green_line {
                        ring_hits_green += 1;
                    }
                }
                // Tünelin kanıtı yalnız yeşil hat desteğinden mi geliyor?
                let line_s = green_line_tunnel_support(&blob, cues);
                if line_s > 0.0 && support <= 0.0 {
                    tunnels_from_green_line_support += 1;
                }
                let _ = map_w;
            }

            // Rastgele konumlar (aynı görüntü, aynı büyüklük aralığı)
            for _ in 0..200 {
                let rx = 0.03 + next() * 0.12;
                let ry = 0.02 + next() * 0.06;
                let blob = Blob {
                    cx: 0.08 + next() * 0.84,
                    cy: 0.08 + next() * 0.84,
                    rx,
                    ry,
                    ..Default::default()
                };
                null_supports.push(wall_ring_support(&blob, cues));
                wall_only_null.push(wall_ring_support(&blob, &wall_cues_only));
            }
        }

        tunnel_supports.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        let mean = |v: &[f32]| v.iter().sum::<f32>() / v.len().max(1) as f32;
        let pct = |v: &[f32], q: f32| {
            if v.is_empty() {
                return 0.0;
            }
            v[((v.len() - 1) as f32 * q) as usize]
        };
        // AUC: rastgele bir tünelin desteği rastgele konumdan büyükse 1'e yakın.
        let auc = if tunnel_supports.is_empty() || null_supports.is_empty() {
            0.0
        } else {
            let mut wins = 0.0f32;
            for t in &tunnel_supports {
                for n in &null_supports {
                    if t > n {
                        wins += 1.0;
                    } else if (t - n).abs() < 1e-6 {
                        wins += 0.5;
                    }
                }
            }
            wins / (tunnel_supports.len() * null_supports.len()) as f32
        };

        println!("\n=== DUVAR HALKASI AYIRT EDİCİLİĞİ ===");
        println!("görüntü: {images} · ölçülen tünel: {measured} · rastgele konum: {}", null_supports.len());
        println!(
            "tünel halka desteği: ort {:.3} · p50 {:.3} · p90 {:.3}",
            mean(&tunnel_supports),
            pct(&tunnel_supports, 0.5),
            pct(&tunnel_supports, 0.9)
        );
        println!(
            "rastgele konum desteği: ort {:.3} · p50 {:.3} · p90 {:.3} · sıfır oranı {:.0}%",
            mean(&null_supports),
            pct(&null_supports, 0.5),
            pct(&null_supports, 0.9),
            100.0 * null_supports.iter().filter(|s| **s <= 0.0).count() as f32
                / null_supports.len().max(1) as f32
        );
        println!("AUC (tünel vs rastgele): {auc:.2} (0.5 = ayırt etmiyor)");
        println!(
            "halka vuruşları: {ring_hits} · mavi boşluğa komşu: {ring_hits_near_void} · yeşil hat: {ring_hits_green}"
        );
        println!(
            "yalnız yeşil hat desteğiyle ayakta kalan tünel: {tunnels_from_green_line_support}"
        );
        let supported_wall_only = wall_only_supports.iter().filter(|s| **s > 0.0).count();
        let auc_wall_only = if wall_only_supports.is_empty() || wall_only_null.is_empty() {
            0.0
        } else {
            let mut wins = 0.0f32;
            for t in &wall_only_supports {
                for n in &wall_only_null {
                    if t > n {
                        wins += 1.0;
                    } else if (t - n).abs() < 1e-6 {
                        wins += 0.5;
                    }
                }
            }
            wins / (wall_only_supports.len() * wall_only_null.len()) as f32
        };
        println!(
            "YEŞİL HAT HARİÇ halka desteği: ort {:.3} · destekli tünel {}/{} · AUC {:.2}",
            mean(&wall_only_supports),
            supported_wall_only,
            wall_only_supports.len(),
            auc_wall_only
        );
    }

    /// ODA / MEZAR / ŞAFT duvar desteğinin bileşimi: yeşil hat cue'ları halka
    /// vuruşlarında ne kadar pay alıyor ve desteğin ayırt ediciliğini (AUC)
    /// değiştiriyor mu? Tünel ölçümünün (0.4.367) aynısı, yapı sınıfı oda
    /// olduğunda. Karar buradaki sayılardan verilir; tahmin yazılmaz.
    #[test]
    #[ignore = "oda/mezar/şaft duvar halkası ölçümü (VOTEX_ARCHIVE_DIR gerekir)"]
    fn wall_ring_support_separates_chambers_from_random_positions() {
        use super::super::cues::{wall_ring_support, wall_ring_support_walls_only};
        use super::super::types_local::Blob;
        use crate::surface::SurfaceAnalysisTuning;
        use sha2::{Digest as _, Sha256};
        use std::path::Path;

        let dir = std::env::var("VOTEX_ARCHIVE_DIR")
            .expect("VOTEX_ARCHIVE_DIR gerekli (arşiv klasörü)");
        let root = Path::new(&dir);
        let mut entries: Vec<_> = std::fs::read_dir(root)
            .expect("arşiv okunamadı")
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        entries.sort();

        let mut seen: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
        let mut images = 0usize;
        let mut chambers = 0usize;
        let mut by_kind: std::collections::BTreeMap<String, usize> =
            std::collections::BTreeMap::new();
        let mut support_all: Vec<f32> = Vec::new();
        let mut support_walls: Vec<f32> = Vec::new();
        let mut null_all: Vec<f32> = Vec::new();
        let mut null_walls: Vec<f32> = Vec::new();
        let mut tunnels = 0usize;
        let mut metals = 0usize;
        // Duvar verisi olmayan görüntü: oda iddiası "duvarsız" değil "ölçümsüz".
        let mut images_without_walls = 0usize;
        let mut chambers_without_wall_cues = 0usize;
        let mut ring_hits = 0usize;
        let mut ring_hits_green = 0usize;
        let mut ring_hits_near_void = 0usize;
        // Yeşil hat olmadan desteği sıfıra düşen oda: kanıtı yalnız çizgiydi.
        let mut green_only_support = 0usize;
        // Üretim kaydının kendi `wall_support`u yeşil hattan mı geliyor?
        let mut claimed_support = 0usize;
        let mut claimed_support_without_green = 0usize;

        for case in entries {
            let meta_raw = match std::fs::read_to_string(case.join("meta.json")) {
                Ok(v) => v,
                Err(_) => continue,
            };
            let meta: serde_json::Value = serde_json::from_str(&meta_raw).expect("meta bozuk");
            let source = ["jpg", "jpeg", "png"]
                .iter()
                .map(|ext| case.join(format!("source.{ext}")))
                .find(|p| p.exists());
            let Some(source) = source else { continue };
            let bytes = std::fs::read(&source).unwrap_or_default();
            let digest: String = Sha256::digest(&bytes)
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect();
            if !seen.insert(digest) {
                continue;
            }
            let Ok(img) = image::open(&source) else { continue };
            let soil_id = meta
                .get("soilProfile")
                .and_then(|v| v.as_str())
                .unwrap_or("off");
            let soil = crate::soil_profile::resolve_params(soil_id, true);
            let Ok(surface) = crate::surface::colormap_to_surface_scaled(
                &img.to_rgba8(),
                meta.get("lutStripPx").and_then(|v| v.as_u64()).unwrap_or(24) as u32,
                192,
                None,
                meta.get("viewMode").and_then(|v| v.as_str()).unwrap_or("top"),
                meta.get("minConfidence")
                    .and_then(|v| v.as_f64())
                    .unwrap_or(0.48) as f32,
                meta.get("targetKind")
                    .and_then(|v| v.as_str())
                    .unwrap_or("auto"),
                &[],
                &soil,
                false,
                false,
                SurfaceAnalysisTuning {
                    signal_ratio: 0.5,
                    wall_support: 0.5,
                },
                None,
                None,
            ) else {
                continue;
            };
            images += 1;
            tunnels += surface.structures.tunnels.len();
            metals += surface.structures.metals.len();
            let cues = &surface.wall_cues;
            let non_green = cues.iter().filter(|c| !c.green_line).count();
            if non_green == 0 {
                images_without_walls += 1;
                chambers_without_wall_cues += surface.structures.chambers.len();
            }
            if cues.is_empty() {
                continue;
            }
            let wall_cues_only: Vec<crate::preprocess::WallCue> =
                cues.iter().filter(|c| !c.green_line).copied().collect();
            let mut rng: u64 = 0x9E37_79B9_7F4A_7C15 ^ images as u64;
            let mut next = || {
                rng ^= rng << 13;
                rng ^= rng >> 7;
                rng ^= rng << 17;
                ((rng >> 40) as f32) / (1u64 << 24) as f32
            };

            for c in &surface.structures.chambers {
                let blob = Blob {
                    cx: c.cx,
                    cy: c.cy,
                    rx: c.rx.max(0.012),
                    ry: c.ry.max(0.012),
                    intensity: c.intensity,
                    max_intensity: c.intensity,
                    area_px: 100,
                    fill_ratio: 0.6,
                    dir_x: 1.0,
                    dir_y: 0.0,
                    half_len: c.rx.max(c.ry),
                    axis_aspect: (c.rx / c.ry.max(1e-3)).max(c.ry / c.rx.max(1e-3)),
                    outline: Vec::new(),
                };
                let all = wall_ring_support(&blob, cues);
                let walls = wall_ring_support_walls_only(&blob, cues);
                support_all.push(all);
                support_walls.push(walls);
                chambers += 1;
                *by_kind.entry(c.kind.clone()).or_insert(0) += 1;
                if c.evidence.wall_support > 0.0 {
                    claimed_support += 1;
                    if walls <= 0.0 {
                        claimed_support_without_green += 1;
                    }
                }
                if all > 0.0 && walls <= 0.0 {
                    green_only_support += 1;
                }
                // Halka bileşimi: hangi cue vuruyor, yeşil mi, boşluğa komşu mu?
                let rx = blob.rx * 1.22;
                let ry = blob.ry * 1.22;
                let tol = ((rx + ry) * 0.48).clamp(0.032, 0.11);
                for w in cues {
                    let dx = w.x - blob.cx;
                    let dy = w.y - blob.cy;
                    // Elips halkasına normalize uzaklık
                    let nx = dx / rx.max(1e-3);
                    let ny = dy / ry.max(1e-3);
                    let radial = ((nx * nx + ny * ny).sqrt() - 1.0).abs() * rx.max(ry);
                    if radial > tol {
                        continue;
                    }
                    ring_hits += 1;
                    if w.green_line {
                        ring_hits_green += 1;
                    }
                    if w.near_void {
                        ring_hits_near_void += 1;
                    }
                }
            }

            for _ in 0..200 {
                let rx = 0.03 + next() * 0.12;
                let ry = 0.02 + next() * 0.06;
                let blob = Blob {
                    cx: 0.08 + next() * 0.84,
                    cy: 0.08 + next() * 0.84,
                    rx,
                    ry,
                    ..Default::default()
                };
                null_all.push(wall_ring_support(&blob, cues));
                null_walls.push(wall_ring_support_walls_only(&blob, &wall_cues_only));
            }
        }

        let mean = |v: &[f32]| v.iter().sum::<f32>() / v.len().max(1) as f32;
        let auc = |pos: &[f32], neg: &[f32]| -> f32 {
            if pos.is_empty() || neg.is_empty() {
                return 0.0;
            }
            let mut wins = 0.0f32;
            for t in pos {
                for n in neg {
                    if t > n {
                        wins += 1.0;
                    } else if (t - n).abs() < 1e-6 {
                        wins += 0.5;
                    }
                }
            }
            wins / (pos.len() * neg.len()) as f32
        };
        let supported = |v: &[f32]| v.iter().filter(|s| **s > 0.0).count();

        println!("\n=== ODA/MEZAR/ŞAFT DUVAR HALKASI ===");
        println!(
            "görüntü: {images} · oda/mezar/şaft: {chambers} · dağılım: {by_kind:?} · tünel: {tunnels} · metal: {metals} · rastgele konum: {}",
            null_all.len()
        );
        println!(
            "halka vuruşları: {ring_hits} · yeşil hat: {ring_hits_green} ({:.0}%) · mavi boşluğa komşu: {ring_hits_near_void}",
            100.0 * ring_hits_green as f32 / ring_hits.max(1) as f32
        );
        println!(
            "TÜM cue: ort {:.3} · destekli {}/{} · AUC {:.2}",
            mean(&support_all),
            supported(&support_all),
            support_all.len(),
            auc(&support_all, &null_all)
        );
        println!(
            "YEŞİL HAT HARİÇ: ort {:.3} · destekli {}/{} · AUC {:.2}",
            mean(&support_walls),
            supported(&support_walls),
            support_walls.len(),
            auc(&support_walls, &null_walls)
        );
        println!(
            "yeşil hat olmadan desteği sıfırlanan yapı: {green_only_support}"
        );
        println!(
            "üretim `wall_support`>0 olan yapı: {claimed_support} · bunların yeşil hat olmadan desteği sıfır: {claimed_support_without_green}"
        );
        println!(
            "duvar cue'su olmayan görüntü: {images_without_walls} · bu görüntülerdeki yapı: {chambers_without_wall_cues}"
        );
    }

    /// Duvar halkası NEDEN odaları ayırmıyor? Sorun tek sayıya (kapsama × güç)
    /// indirmek mi, yoksa halka şekli mi? Aday sinyaller aynı 1 800 rastgele
    /// konumla karşılaştırılır; yalnız `MIN_AUC` üstü sinyal "ölçülmüş kanıt"
    /// sayılır (uydurma eşik yazılmaz).
    #[test]
    #[ignore = "oda halkası aday sinyalleri (VOTEX_ARCHIVE_DIR gerekir)"]
    fn chamber_wall_ring_features_separate() {
        use crate::preprocess::WallCue;
        use crate::surface::SurfaceAnalysisTuning;
        use sha2::{Digest as _, Sha256};
        use std::path::Path;

        /// Tek yarıçapta halka taraması: (vuruş oranı, ortalama güç, vuruş bayrakları).
        /// `hits` ayrıca hangi cue'nun vurduğunu taşır: aynı cue 48 örnekte birden
        /// vurabilir; gerçek bir duvar halkası farklı cue'lardan gelir.
        fn ring_scan(
            cx: f32,
            cy: f32,
            rx: f32,
            ry: f32,
            tol: f32,
            walls: &[WallCue],
        ) -> (f32, f32, [bool; 48]) {
            let n = 48usize;
            let mut flags = [false; 48];
            let mut hit = 0usize;
            let mut wsum = 0.0f32;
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
                    wsum += best;
                    flags[i] = true;
                }
            }
            (hit as f32 / n as f32, wsum / n as f32, flags)
        }

        fn gap_score(flags: &[bool; 48]) -> f32 {
            let n = flags.len();
            let mut run = 0usize;
            let mut best = 0usize;
            // Halka dairesel: başlangıcı ilk vuruştan al, yoksa 0.
            let start = (0..n).find(|&i| flags[i]).unwrap_or(0);
            for k in 0..n {
                let i = (start + k) % n;
                if flags[i] {
                    run = 0;
                } else {
                    run += 1;
                    best = best.max(run);
                }
            }
            best as f32 / n as f32
        }

        fn quad_min(flags: &[bool; 48]) -> f32 {
            let n = flags.len();
            let mut mins = 1.0f32;
            for q in 0..4 {
                let lo = q * n / 4;
                let hi = (q + 1) * n / 4;
                let hits = flags[lo..hi].iter().filter(|f| **f).count() as f32;
                mins = mins.min(hits / (hi - lo) as f32);
            }
            mins
        }

        /// Halkaya vuran AYRI cue'lar ve en az bir cue vuran kadran sayısı.
        fn distinct(cx: f32, cy: f32, rx: f32, ry: f32, tol: f32, walls: &[WallCue]) -> (usize, usize) {
            let n = 48usize;
            let mut hit_cue = [usize::MAX; 48];
            for i in 0..n {
                let ang = std::f32::consts::TAU * i as f32 / n as f32;
                let px = cx + rx * ang.cos();
                let py = cy + ry * ang.sin();
                let mut best = 0.0f32;
                for (j, w) in walls.iter().enumerate() {
                    let dx = w.x - px;
                    let dy = w.y - py;
                    if dx * dx + dy * dy > tol * tol {
                        continue;
                    }
                    let s = w.strength.max(0.35);
                    if s > best {
                        best = s;
                        hit_cue[i] = j;
                    }
                }
            }
            let mut seen: Vec<usize> = hit_cue.iter().filter(|j| **j != usize::MAX).copied().collect();
            seen.sort_unstable();
            seen.dedup();
            let mut quads = 0usize;
            for q in 0..4 {
                let lo = q * n / 4;
                let hi = (q + 1) * n / 4;
                if hit_cue[lo..hi].iter().any(|j| *j != usize::MAX) {
                    quads += 1;
                }
            }
            (seen.len(), quads)
        }

        fn features(
            cx: f32,
            cy: f32,
            rx: f32,
            ry: f32,
            walls: &[WallCue],
        ) -> Vec<(&'static str, f32)> {
            let rx = rx.max(0.012) * 1.22;
            let ry = ry.max(0.012) * 1.22;
            let tol = ((rx + ry) * 0.48).clamp(0.032, 0.11);
            let (cover, strength, flags) = ring_scan(cx, cy, rx, ry, tol, walls);
            let (inner, _, _) = ring_scan(cx, cy, rx * 0.62, ry * 0.62, tol, walls);
            let (outer, _, _) = ring_scan(cx, cy, rx * 1.55, ry * 1.55, tol, walls);
            let gap = gap_score(&flags);
            let (cues, quads) = distinct(cx, cy, rx, ry, tol, walls);
            let support = if cover >= 0.16 && strength > 0.0 { cover } else { 0.0 };
            // ANALİTİK z-skor: aynı görüntüde rastgele bir halkanın beklenen
            // kapsaması Poisson modeliyle (λ = cue sayısı / normalize alan).
            // Ölçümde kullanılacak aday: cue yoğunluğu görüntüden görüntüye
            // değiştiği için ham kapsama taşınıyor.
            let lambda = walls.len() as f32;
            let p = 1.0 - (-lambda * std::f32::consts::PI * tol * tol).exp();
            let exp_cover = 48.0 * p;
            let sd = (48.0 * p * (1.0 - p)).sqrt();
            let analytic_z = if sd > 1e-6 {
                (cover * 48.0 - exp_cover) / sd
            } else {
                0.0
            };
            // LOKAL z: cue'lar yapıların üzerinde kümelenir; beklenen kapsama
            // görüntünün TAMAMI yerine blobun komşuluğundan kestirilir.
            let radius = 4.0 * (rx + ry);
            let nearby = walls
                .iter()
                .filter(|w| {
                    let dx = w.x - cx;
                    let dy = w.y - cy;
                    dx * dx + dy * dy <= radius * radius
                })
                .count() as f32;
            let area = (std::f32::consts::PI * radius * radius).max(1e-4);
            let local_lambda = nearby / area;
            let p_local = 1.0 - (-local_lambda * std::f32::consts::PI * tol * tol).exp();
            let sd_local = (48.0 * p_local * (1.0 - p_local)).sqrt();
            let local_z = if sd_local > 1e-6 {
                (cover * 48.0 - 48.0 * p_local) / sd_local
            } else {
                0.0
            };
            vec![
                ("kapsama", cover),
                ("güç", strength),
                ("support=kapsama*güç", cover * strength * 2.0),
                ("quad_min", quad_min(&flags)),
                ("1-gap", 1.0 - gap),
                ("kapsama*(1-gap)", cover * (1.0 - gap)),
                ("radyal_karşıtlık", cover - inner.max(outer)),
                ("iç", inner),
                ("dış", outer),
                ("kapsama*dış_sıfır", if outer <= 0.0 { cover } else { 0.0 }),
                ("destekli", support),
                ("ayrı_cue", cues as f32),
                ("kadran_sayısı", quads as f32),
                ("ayrı_cue*(1-gap)", cues as f32 * (1.0 - gap)),
                ("kadran_min", (cues as f32 / 4.0).min(quads as f32 / 4.0)),
                ("analitik_z", analytic_z),
                ("lokal_z", local_z),
            ]
        }

        let dir = std::env::var("VOTEX_ARCHIVE_DIR")
            .expect("VOTEX_ARCHIVE_DIR gerekli (arşiv klasörü)");
        let root = Path::new(&dir);
        let mut entries: Vec<_> = std::fs::read_dir(root)
            .expect("arşiv okunamadı")
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        entries.sort();

        let mut seen: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
        let mut positives: Vec<Vec<f32>> = Vec::new();
        let mut nulls: Vec<Vec<f32>> = Vec::new();
        let mut names: Vec<&'static str> = Vec::new();
        let mut images = 0usize;
        let mut tunnel_features: Vec<Vec<f32>> = Vec::new();
        // Görüntü-içi normalizasyon: cue yoğunluğu görüntüden görüntüye değişiyor;
        // "bu görüntüde bu halka ne kadar alışılmadık" ayrı bir sinyaldir.
        let mut pos_img: Vec<usize> = Vec::new();
        let mut null_img: Vec<usize> = Vec::new();

        for case in entries {
            let meta_raw = match std::fs::read_to_string(case.join("meta.json")) {
                Ok(v) => v,
                Err(_) => continue,
            };
            let meta: serde_json::Value = serde_json::from_str(&meta_raw).expect("meta bozuk");
            let source = ["jpg", "jpeg", "png"]
                .iter()
                .map(|ext| case.join(format!("source.{ext}")))
                .find(|p| p.exists());
            let Some(source) = source else { continue };
            let bytes = std::fs::read(&source).unwrap_or_default();
            let digest: String = Sha256::digest(&bytes)
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect();
            if !seen.insert(digest) {
                continue;
            }
            let Ok(img) = image::open(&source) else { continue };
            let soil = crate::soil_profile::resolve_params(
                meta.get("soilProfile")
                    .and_then(|v| v.as_str())
                    .unwrap_or("off"),
                true,
            );
            let Ok(surface) = crate::surface::colormap_to_surface_scaled(
                &img.to_rgba8(),
                meta.get("lutStripPx").and_then(|v| v.as_u64()).unwrap_or(24) as u32,
                192,
                None,
                meta.get("viewMode").and_then(|v| v.as_str()).unwrap_or("top"),
                meta.get("minConfidence")
                    .and_then(|v| v.as_f64())
                    .unwrap_or(0.48) as f32,
                meta.get("targetKind")
                    .and_then(|v| v.as_str())
                    .unwrap_or("auto"),
                &[],
                &soil,
                false,
                false,
                SurfaceAnalysisTuning {
                    signal_ratio: 0.5,
                    wall_support: 0.5,
                },
                None,
                None,
            ) else {
                continue;
            };
            images += 1;
            // Cue türü seçimi: `near_void` cue'ları TANIM GEREĞİ mavi boşluğa
            // komşudur; oda da mavidir → sirküler sinyal riski. Bu yüzden ölçüm
            // hem tüm duvarlarla hem yalnız `near_void=false` ile koşulur.
            let filter = std::env::var("WALL_FILTER").unwrap_or_else(|_| "all".into());
            let walls: Vec<WallCue> = surface
                .wall_cues
                .iter()
                .filter(|c| !c.green_line)
                .filter(|c| match filter.as_str() {
                    "no_void" => !c.near_void,
                    "near_void" => c.near_void,
                    _ => true,
                })
                .copied()
                .collect();
            if walls.is_empty() {
                continue;
            }
            for c in &surface.structures.chambers {
                let f = features(c.cx, c.cy, c.rx, c.ry, &walls);
                if names.is_empty() {
                    names = f.iter().map(|(n, _)| *n).collect();
                }
                positives.push(f.iter().map(|(_, v)| *v).collect());
                pos_img.push(images);
            }
            for t in &surface.structures.tunnels {
                let rx = ((t.x1 - t.x0).abs() * 0.5).clamp(0.012, 0.30);
                let ry = ((t.y1 - t.y0).abs() * 0.5).clamp(0.012, 0.30);
                let f = features((t.x0 + t.x1) * 0.5, (t.y0 + t.y1) * 0.5, rx, ry, &walls);
                tunnel_features.push(f.iter().map(|(_, v)| *v).collect());
            }
            let mut rng: u64 = 0x9E37_79B9_7F4A_7C15 ^ images as u64;
            let mut next = || {
                rng ^= rng << 13;
                rng ^= rng >> 7;
                rng ^= rng << 17;
                ((rng >> 40) as f32) / (1u64 << 24) as f32
            };
            for _ in 0..200 {
                let rx = 0.03 + next() * 0.12;
                let ry = 0.02 + next() * 0.06;
                let cx = 0.08 + next() * 0.84;
                let cy = 0.08 + next() * 0.84;
                let f = features(cx, cy, rx, ry, &walls);
                nulls.push(f.iter().map(|(_, v)| *v).collect());
                null_img.push(images);
            }
        }

        let auc = |pos: &[Vec<f32>], neg: &[Vec<f32>], i: usize| -> f32 {
            if pos.is_empty() || neg.is_empty() {
                return 0.0;
            }
            let mut wins = 0.0f32;
            for t in pos {
                for n in neg {
                    if t[i] > n[i] {
                        wins += 1.0;
                    } else if (t[i] - n[i]).abs() < 1e-6 {
                        wins += 0.5;
                    }
                }
            }
            wins / (pos.len() * neg.len()) as f32
        };

        println!(
            "\n=== ODA HALKASI ADAY SİNYALLERİ ({}) ===",
            std::env::var("WALL_FILTER").unwrap_or_else(|_| "all".into())
        );
        println!(
            "görüntü: {images} · oda: {} · tünel: {} · rastgele konum: {}",
            positives.len(),
            tunnel_features.len(),
            nulls.len()
        );
        let mut ranked: Vec<(f32, &str, f32)> = Vec::new();
        for (i, name) in names.iter().enumerate() {
            let a = auc(&positives, &nulls, i);
            let t = auc(&tunnel_features, &nulls, i);
            ranked.push((a, name, t));
        }
        ranked.sort_by(|x, y| y.0.partial_cmp(&x.0).unwrap_or(std::cmp::Ordering::Equal));
        for (a, name, t) in &ranked {
            println!("  {name:<22} oda AUC {a:.2} · tünel AUC {t:.2}");
        }

        // Görüntü-içi z-skor: aynı görüntünün rastgele konumlarına göre.
        let zscore = |vals: &[Vec<f32>], idx: usize, img: &[usize]| -> Vec<f32> {
            let mut out = vec![0.0f32; vals.len()];
            for image in 1..=images {
                let sample: Vec<f32> = vals
                    .iter()
                    .zip(img)
                    .filter(|(_, i)| **i == image)
                    .map(|(v, _)| v[idx])
                    .collect();
                if sample.len() < 8 {
                    continue;
                }
                let m = sample.iter().sum::<f32>() / sample.len() as f32;
                let var = sample.iter().map(|v| (v - m) * (v - m)).sum::<f32>()
                    / sample.len() as f32;
                let sd = var.sqrt();
                for (k, i) in img.iter().enumerate() {
                    if *i == image {
                        out[k] = if sd > 1e-6 { (vals[k][idx] - m) / sd } else { 0.0 };
                    }
                }
            }
            out
        };
        println!("görüntü-içi z-skor (aynı görüntünün rastgele konumlarına göre):");
        for (i, name) in names.iter().enumerate() {
            let pz = zscore(&positives, i, &pos_img);
            let nz = zscore(&nulls, i, &null_img);
            let auc_z = {
                let mut wins = 0.0f32;
                for t in &pz {
                    for n in &nz {
                        if t > n {
                            wins += 1.0;
                        } else if (t - n).abs() < 1e-6 {
                            wins += 0.5;
                        }
                    }
                }
                wins / (pz.len() * nz.len()).max(1) as f32
            };
            println!("  {name:<22} oda AUC {auc_z:.2}");
        }
    }

    /// Boyut eşleşmeli halka ölçümü: odanın kapsaması, AYNI görüntüde AYNI
    /// boyutta rastgele 32 halkanın dağılımıyla karşılaştırılır (z). Bu, üretimde
    /// deterministik tohumla hesaplanabilir; eşik seçimi de ölçülen dağılımdan
    /// gelir (uydurma sabit yok).
    #[test]
    #[ignore = "oda halkası boyut eşleşmeli z (VOTEX_ARCHIVE_DIR gerekir)"]
    fn chamber_wall_ring_size_matched_z() {
        use crate::preprocess::WallCue;
        use crate::surface::SurfaceAnalysisTuning;
        use sha2::{Digest as _, Sha256};
        use std::path::Path;

        fn cover_at(cx: f32, cy: f32, rx: f32, ry: f32, tol: f32, walls: &[WallCue]) -> f32 {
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
                    if dx * dx + dy * dy <= tol * tol {
                        best = best.max(w.strength.max(0.35));
                    }
                }
                if best > 0.0 {
                    hit += 1;
                }
            }
            hit as f32 / n as f32
        }

        let dir = std::env::var("VOTEX_ARCHIVE_DIR")
            .expect("VOTEX_ARCHIVE_DIR gerekli (arşiv klasörü)");
        let root = Path::new(&dir);
        let mut entries: Vec<_> = std::fs::read_dir(root)
            .expect("arşiv okunamadı")
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        entries.sort();

        let mut seen: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
        let mut zs: Vec<f32> = Vec::new();
        let mut covers: Vec<f32> = Vec::new();
        let mut images = 0usize;

        for case in entries {
            let meta_raw = match std::fs::read_to_string(case.join("meta.json")) {
                Ok(v) => v,
                Err(_) => continue,
            };
            let meta: serde_json::Value = serde_json::from_str(&meta_raw).expect("meta bozuk");
            let source = ["jpg", "jpeg", "png"]
                .iter()
                .map(|ext| case.join(format!("source.{ext}")))
                .find(|p| p.exists());
            let Some(source) = source else { continue };
            let bytes = std::fs::read(&source).unwrap_or_default();
            let digest: String = Sha256::digest(&bytes)
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect();
            if !seen.insert(digest) {
                continue;
            }
            let Ok(img) = image::open(&source) else { continue };
            let soil = crate::soil_profile::resolve_params(
                meta.get("soilProfile")
                    .and_then(|v| v.as_str())
                    .unwrap_or("off"),
                true,
            );
            let Ok(surface) = crate::surface::colormap_to_surface_scaled(
                &img.to_rgba8(),
                meta.get("lutStripPx").and_then(|v| v.as_u64()).unwrap_or(24) as u32,
                192,
                None,
                meta.get("viewMode").and_then(|v| v.as_str()).unwrap_or("top"),
                meta.get("minConfidence")
                    .and_then(|v| v.as_f64())
                    .unwrap_or(0.48) as f32,
                meta.get("targetKind")
                    .and_then(|v| v.as_str())
                    .unwrap_or("auto"),
                &[],
                &soil,
                false,
                false,
                SurfaceAnalysisTuning {
                    signal_ratio: 0.5,
                    wall_support: 0.5,
                },
                None,
                None,
            ) else {
                continue;
            };
            images += 1;
            let walls: Vec<WallCue> = surface
                .wall_cues
                .iter()
                .filter(|c| !c.green_line)
                .copied()
                .collect();
            if walls.is_empty() {
                continue;
            }
            for c in &surface.structures.chambers {
                let rx = c.rx.max(0.012) * 1.22;
                let ry = c.ry.max(0.012) * 1.22;
                let tol = ((rx + ry) * 0.48).clamp(0.032, 0.11);
                let cover = cover_at(c.cx, c.cy, rx, ry, tol, &walls);
                // Aynı görüntüde AYNI boyutta 32 rastgele halka (deterministik tohum).
                let mut rng: u64 = 0x2545_F491_4F6C_DD1D
                    ^ ((c.cx * 10_000.0) as u64)
                    ^ ((c.cy * 10_000.0) as u64) << 17;
                let mut next = || {
                    rng ^= rng << 13;
                    rng ^= rng >> 7;
                    rng ^= rng << 17;
                    ((rng >> 40) as f32) / (1u64 << 24) as f32
                };
                let mut samples = Vec::with_capacity(32);
                for _ in 0..32 {
                    let cx = 0.05 + next() * 0.90;
                    let cy = 0.05 + next() * 0.90;
                    samples.push(cover_at(cx, cy, rx, ry, tol, &walls));
                }
                let m = samples.iter().sum::<f32>() / samples.len() as f32;
                let var = samples.iter().map(|s| (s - m) * (s - m)).sum::<f32>()
                    / samples.len() as f32;
                let sd = var.sqrt();
                let z = if sd > 1e-4 { (cover - m) / sd } else { 0.0 };
                zs.push(z);
                covers.push(cover);
            }
        }

        zs.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        let pct = |v: &[f32], q: f32| -> f32 {
            if v.is_empty() {
                return 0.0;
            }
            v[((v.len() - 1) as f32 * q) as usize]
        };
        // Normal CDF: rastgele aynı boyutlu bir halkanın bu z'den düşük kalma olasılığı.
        let phi = |z: f32| -> f32 {
            let t = 1.0 / (1.0 + 0.231_641_9 * z.abs());
            let d = 0.398_942_3 * (-z * z / 2.0).exp();
            let p = 1.0 - d * t * (0.319_381_530 + t * (-0.356_563_782 + t * (1.781_477_937 + t * -1.821_255_978)));
            if z >= 0.0 { p } else { 1.0 - p }
        };
        let auc = zs.iter().map(|z| phi(*z)).sum::<f32>() / zs.len().max(1) as f32;

        println!("\n=== ODA HALKASI BOYUT EŞLEŞMELİ z ===");
        println!("görüntü: {images} · oda: {} · referans: aynı görüntüde 32 rastgele halka", zs.len());
        println!(
            "z: p50 {:.2} · p75 {:.2} · p90 {:.2} · en büyük {:.2}",
            pct(&zs, 0.5),
            pct(&zs, 0.75),
            pct(&zs, 0.90),
            zs.last().copied().unwrap_or(0.0)
        );
        println!(
            "kapsama: p50 {:.2} · p90 {:.2}",
            pct(&covers, 0.5),
            pct(&covers, 0.9)
        );
        for t in [1.0f32, 1.64, 1.96, 2.58] {
            let n = zs.iter().filter(|z| **z >= t).count();
            println!(
                "  z ≥ {t:.2}: {n}/{} oda (%{:.0}) · rastgele için beklenen %{:.1}",
                zs.len(),
                100.0 * n as f32 / zs.len().max(1) as f32,
                100.0 * (1.0 - phi(t))
            );
        }
        println!("boyut eşleşmeli AUC ≈ {auc:.2} (0.5 = ayırt etmiyor)");
    }

    /// DUVAR CUE TESPİTİ gerçek duvarları yakalıyor mu?
    ///
    /// Etiket yok; ölçülebilen şey **temsil**: görüntüde parlak/açık çizgi
    /// pikseli (luminance sırtı) ne kadar var ve bunların ne kadarı bir cue ile
    /// temsil ediliyor? Temsil oranı düşükse tespit duvarları KAÇIRIYOR demektir
    /// (cue'ların yanlış olduğu değil).
    #[test]
    #[ignore = "duvar cue temsili (VOTEX_ARCHIVE_DIR gerekir)"]
    fn wall_cue_detection_coverage() {
        use sha2::{Digest as _, Sha256};
        use std::path::Path;

        fn lum(p: &[u8; 4]) -> f32 {
            0.2126 * p[0] as f32 + 0.7152 * p[1] as f32 + 0.0722 * p[2] as f32
        }
        fn sat(p: &[u8; 4]) -> f32 {
            let (r, g, b) = (p[0] as f32, p[1] as f32, p[2] as f32);
            let mx = r.max(g).max(b);
            let mn = r.min(g).min(b);
            if mx <= 1e-6 { 0.0 } else { (mx - mn) / mx }
        }

        let dir = std::env::var("VOTEX_ARCHIVE_DIR")
            .expect("VOTEX_ARCHIVE_DIR gerekli (arşiv klasörü)");
        let root = Path::new(&dir);
        let mut entries: Vec<_> = std::fs::read_dir(root)
            .expect("arşiv okunamadı")
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        entries.sort();

        let mut seen: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
        let mut images = 0usize;
        let mut total_px = 0usize;
        let mut total_white = 0usize;
        let mut total_ridge = 0usize;
        let mut total_ridge_covered = 0usize;
        let mut total_cues = 0usize;
        let mut total_green = 0usize;
        let mut total_eligible = 0usize;
        let mut total_eligible_covered = 0usize;
        let mut cue_comps: Vec<usize> = Vec::new();
        let mut comp_sizes: Vec<usize> = Vec::new();
        let mut worst: Vec<(f32, String)> = Vec::new();

        for case in entries {
            let meta_raw = match std::fs::read_to_string(case.join("meta.json")) {
                Ok(v) => v,
                Err(_) => continue,
            };
            let meta: serde_json::Value = serde_json::from_str(&meta_raw).expect("meta bozuk");
            let source = ["jpg", "jpeg", "png"]
                .iter()
                .map(|ext| case.join(format!("source.{ext}")))
                .find(|p| p.exists());
            let Some(source) = source else { continue };
            let bytes = std::fs::read(&source).unwrap_or_default();
            let digest: String = Sha256::digest(&bytes)
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect();
            if !seen.insert(digest) {
                continue;
            }
            let Ok(img) = image::open(&source) else { continue };
            let rgba = img.to_rgba8();
            let Ok((cleaned, _crop)) = crate::preprocess::clean_elic_screenshot(&rgba) else {
                continue;
            };
            let (w, h) = (cleaned.width(), cleaned.height());
            if w < 64 || h < 64 {
                continue;
            }
            images += 1;
            let px = (w * h) as usize;
            total_px += px;
            // Bağımsız alt seviye "duvar çizgisi" tanımı: luminance sırtı.
            // (HUD temizliğinde kullanılan ölçülmüş tanımın aynısı.)
            let mut ridge = vec![false; px];
            let mut white = 0usize;
            for y in 3..h - 3 {
                for x in 3..w - 3 {
                    let p = cleaned.get_pixel(x, y).0;
                    let l = lum(&p);
                    let s = sat(&p);
                    if l >= 150.0 && s <= 0.42 {
                        white += 1;
                    }
                    if l < 90.0 || s >= 0.80 {
                        continue;
                    }
                    let up = lum(&cleaned.get_pixel(x, y - 3).0);
                    let dn = lum(&cleaned.get_pixel(x, y + 3).0);
                    let lf = lum(&cleaned.get_pixel(x - 3, y).0);
                    let rt = lum(&cleaned.get_pixel(x + 3, y).0);
                    if (l > up + 8.0 && l > dn + 8.0) || (l > lf + 8.0 && l > rt + 8.0) {
                        ridge[(y * w + x) as usize] = true;
                    }
                }
            }
            let ridge_n = ridge.iter().filter(|r| **r).count();
            // Bağlı bileşen: sırt pikselleri ÇİZGİ mi (uzun bileşen) yoksa
            // gürültü mü (tek tük piksel)? Cue'nun üzerinde oturduğu bileşenin
            // boyu bunu söyler — etiket gerekmez.
            let mut comp = vec![0u32; px];
            let mut sizes: Vec<usize> = Vec::new();
            let mut comp_thick: Vec<f32> = Vec::new();
            let mut all_comp_sizes: Vec<usize> = Vec::new();
            let mut stack: Vec<usize> = Vec::new();
            for i in 0..px {
                if !ridge[i] || comp[i] != 0 {
                    continue;
                }
                let id = sizes.len() as u32 + 1;
                let mut size = 0usize;
                let (mut c_x0, mut c_x1, mut c_y0, mut c_y1) = (w as i32, 0i32, h as i32, 0i32);
                stack.push(i);
                comp[i] = id;
                while let Some(j) = stack.pop() {
                    size += 1;
                    let (jx, jy) = ((j % w as usize) as i32, (j / w as usize) as i32);
                    c_x0 = c_x0.min(jx);
                    c_x1 = c_x1.max(jx);
                    c_y0 = c_y0.min(jy);
                    c_y1 = c_y1.max(jy);
                    for dy in -1i32..=1 {
                        for dx in -1i32..=1 {
                            let (xx, yy) = (jx + dx, jy + dy);
                            if xx < 0 || yy < 0 || xx >= w as i32 || yy >= h as i32 {
                                continue;
                            }
                            let k = (yy as usize) * w as usize + xx as usize;
                            if ridge[k] && comp[k] == 0 {
                                comp[k] = id;
                                stack.push(k);
                            }
                        }
                    }
                }
                sizes.push(size);
                let len = (((c_x1 - c_x0) as f32).powi(2) + ((c_y1 - c_y0) as f32).powi(2))
                    .sqrt()
                    .max(1.0);
                comp_thick.push(size as f32 / len);
                all_comp_sizes.push(size);
            }
            all_comp_sizes.sort_unstable();
            comp_sizes.extend(all_comp_sizes.iter().copied());
            let cues = crate::preprocess::detect_wall_cues(&cleaned);
            let greens = cues.iter().filter(|c| c.green_line).count();
            // Cue'nun 3 px komşuluğunda en büyük bileşen (çizgi kanıtı).
            let mut cue_comp: Vec<usize> = Vec::new();
            for c in &cues {
                let cx = (c.x * w as f32) as i32;
                let cy = (c.y * h as f32) as i32;
                let mut best = 0usize;
                for dy in -3i32..=3 {
                    for dx in -3i32..=3 {
                        let (xx, yy) = (cx + dx, cy + dy);
                        if xx < 0 || yy < 0 || xx >= w as i32 || yy >= h as i32 {
                            continue;
                        }
                        let k = (yy as usize) * w as usize + xx as usize;
                        if comp[k] > 0 {
                            best = best.max(sizes[(comp[k] - 1) as usize]);
                        }
                    }
                }
                cue_comp.push(best);
            }
            cue_comps.extend(cue_comp.iter().copied());
            // Temsil: her sırt pikseli 4 px içinde bir cue buluyor mu?
            // İki payda ayrı sayılır:
            //   - `ridge_n`: TÜM sırt pikselleri (kapının elediği geniş bantlar dahil)
            //   - `eligible_n`: üretim kapısının KABUL ettiği sırt (≥30 px & ≤4 px)
            // Geniş bantlar cue olmadığı için tüm-piksel oranı düşer; asıl soru
            // "kabul edilen çizgilerin ne kadarı temsil ediliyor" — o ölçülür.
            let mut covered = 0usize;
            let mut eligible_n = 0usize;
            let mut eligible_covered = 0usize;
            let tol_px = 4.0f32;
            for y in 0..h {
                for x in 0..w {
                    let k = (y * w + x) as usize;
                    if !ridge[k] {
                        continue;
                    }
                    let id = comp[k];
                    let eligible = id > 0
                        && sizes[(id - 1) as usize] >= 30
                        && comp_thick[(id - 1) as usize] <= 4.0;
                    let hit = cues.iter().any(|c| {
                        let dx = c.x * w as f32 - x as f32;
                        let dy = c.y * h as f32 - y as f32;
                        dx * dx + dy * dy <= tol_px * tol_px
                    });
                    if hit {
                        covered += 1;
                    }
                    if eligible {
                        eligible_n += 1;
                        if hit {
                            eligible_covered += 1;
                        }
                    }
                }
            }
            total_white += white;
            total_ridge += ridge_n;
            total_ridge_covered += covered;
            total_eligible += eligible_n;
            total_eligible_covered += eligible_covered;
            total_cues += cues.len();
            total_green += greens;
            let ratio = covered as f32 / ridge_n.max(1) as f32;
            worst.push((ratio, case.file_name().unwrap_or_default().to_string_lossy().to_string()));
        }

        worst.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
        println!("\n=== DUVAR CUE TEMSİLİ ===");
        println!("görüntü: {images} · toplam piksel: {total_px}");
        println!(
            "parlak/beyaz piksel: {total_white} (%{:.2}) · luminance sırtı: {total_ridge} (%{:.2})",
            100.0 * total_white as f32 / total_px.max(1) as f32,
            100.0 * total_ridge as f32 / total_px.max(1) as f32
        );
        println!(
            "cue: {total_cues} (yeşil hat {total_green}) · sırt temsili (tüm): {total_ridge_covered}/{total_ridge} = %{:.1}",
            100.0 * total_ridge_covered as f32 / total_ridge.max(1) as f32
        );
        println!(
            "  KAPIYA UYGUN sırt (≥30 px & ≤4 px kalınlık): {total_eligible} piksel (%{:.1} sırt) · temsili {total_eligible_covered} = %{:.1}",
            100.0 * total_eligible as f32 / total_ridge.max(1) as f32,
            100.0 * total_eligible_covered as f32 / total_eligible.max(1) as f32
        );
        println!("en kötü temsil (ilk 6):");
        for (r, name) in worst.iter().take(6) {
            println!("  %{:.1} {name}", 100.0 * r);
        }
        comp_sizes.sort_unstable();
        let cp = |q: f32| -> usize {
            if comp_sizes.is_empty() {
                0
            } else {
                comp_sizes[((comp_sizes.len() - 1) as f32 * q) as usize]
            }
        };
        let total_comp_px: usize = comp_sizes.iter().sum();
        let long_px: usize = comp_sizes.iter().filter(|s| **s >= 30).count();
        let long_area: usize = comp_sizes.iter().filter(|s| **s >= 30).sum();
        println!(
            "sırt bileşenleri: {} · boy p50 {} · p90 {} · p99 {} · ≥ 30 px bileşen: {} (%{:.0} piksel)",
            comp_sizes.len(),
            cp(0.50),
            cp(0.90),
            cp(0.99),
            long_px,
            100.0 * long_area as f32 / total_comp_px.max(1) as f32
        );
        cue_comps.sort_unstable();
        let p = |q: f32| -> usize {
            if cue_comps.is_empty() {
                0
            } else {
                cue_comps[((cue_comps.len() - 1) as f32 * q) as usize]
            }
        };
        let long = cue_comps.iter().filter(|s| **s >= 30).count();
        println!(
            "cue'nun oturduğu sırt bileşeni (px): p10 {} · p50 {} · p90 {} · ≥ 30 px oranı %{:.0}",
            p(0.10),
            p(0.50),
            p(0.90),
            100.0 * long as f32 / cue_comps.len().max(1) as f32
        );
    }

    #[test]
    #[ignore = "arşiv görüntülerini yeniden analiz eder (VOTEX_ARCHIVE_DIR gerekir)"]
    fn archive_reanalysis_reports_remaining_tunnel_claims() {
        let dir = std::env::var("VOTEX_ARCHIVE_DIR")
            .expect("VOTEX_ARCHIVE_DIR gerekli (arşiv klasörü)");
        let root = Path::new(&dir);

        let mut cases = 0usize;
        let mut old_maps_with_tunnel = 0usize;
        let mut new_maps_with_tunnel = 0usize;
        let mut old_total = 0usize;
        let mut new_total = 0usize;
        let mut wall_less = 0usize;
        let mut irregular = 0usize;
        let mut shown_as_tunnel = 0usize;
        let mut maps_showing_tunnel = 0usize;
        let mut by_reason: std::collections::BTreeMap<String, usize> =
            std::collections::BTreeMap::new();
        let mut failures = 0usize;
        // Arşiv aynı görüntüyü birden çok vakada saklıyor (51 vaka → 14 tekil
        // görüntü). Tekrarları saymak sayıları şişirir: tekilleştir ve bunu yaz.
        let mut seen_sources: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
        let mut duplicate_cases = 0usize;
        // Yeşil hattan gelen tünel, kabul edilmiş bir odanın duvarı mı?
        let mut green_tunnels = 0usize;
        let mut green_on_room_edge = 0usize;
        let mut green_inside_room = 0usize;
        let mut green_free = 0usize;

        let mut entries: Vec<_> = std::fs::read_dir(root)
            .expect("arşiv okunamadı")
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        entries.sort();

        for case in entries {
            let meta_raw = match std::fs::read_to_string(case.join("meta.json")) {
                Ok(v) => v,
                Err(_) => continue,
            };
            let meta: serde_json::Value =
                serde_json::from_str(&meta_raw).expect("meta.json bozuk");
            let source = ["jpg", "jpeg", "png"]
                .iter()
                .map(|ext| case.join(format!("source.{ext}")))
                .find(|p| p.exists());
            let Some(source) = source else { continue };
            let bytes = std::fs::read(&source).unwrap_or_default();
            let digest: String = sha2::Sha256::digest(&bytes)
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect();
            if !seen_sources.insert(digest) {
                duplicate_cases += 1;
                continue;
            }
            let Ok(img) = image::open(&source) else {
                failures += 1;
                eprintln!("[atla] görüntü açılamadı: {}", source.display());
                continue;
            };

            let view_mode = meta
                .get("viewMode")
                .and_then(|v| v.as_str())
                .unwrap_or("top")
                .to_string();
            let target_kind = meta
                .get("targetKind")
                .and_then(|v| v.as_str())
                .unwrap_or("auto")
                .to_string();
            let min_confidence = meta
                .get("minConfidence")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.48) as f32;
            let soil_id = meta
                .get("soilProfile")
                .and_then(|v| v.as_str())
                .unwrap_or("off")
                .to_string();
            let lut = meta.get("lutStripPx").and_then(|v| v.as_u64()).unwrap_or(24) as u32;

            let soil = crate::soil_profile::resolve_params(&soil_id, true);
            let analyzed = crate::surface::colormap_to_surface_scaled(
                &img.to_rgba8(),
                lut,
                192,
                meta.get("fileName")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                &view_mode,
                min_confidence,
                &target_kind,
                &[],
                &soil,
                false,
                false,
                SurfaceAnalysisTuning {
                    signal_ratio: 0.5,
                    wall_support: 0.5,
                },
                None,
                None,
            );
            let surface = match analyzed {
                Ok(s) => s,
                Err(e) => {
                    failures += 1;
                    eprintln!("[atla] {} analiz hatası: {e}", case.display());
                    continue;
                }
            };

            cases += 1;
            let old_n = stored_tunnel_count(&case).unwrap_or(0);
            let new_tunnels = &surface.structures.tunnels;
            old_total += old_n;
            new_total += new_tunnels.len();
            if old_n > 0 {
                old_maps_with_tunnel += 1;
            }
            if !new_tunnels.is_empty() {
                new_maps_with_tunnel += 1;
            }
            let mut map_shows_tunnel = false;
            for t in new_tunnels {
                let wall = t.evidence.wall_support;
                if wall <= 0.0 {
                    wall_less += 1;
                }
                let is_irregular = t.geometry.label.contains("düzensiz");
                if is_irregular {
                    irregular += 1;
                }
                // Arayüz sözleşmesi (0.4.373): duvar desteği ÖLÇÜLMÜŞ → TÜNEL.
                // "düzensiz" koridorun biçim ölçüsüdür, duvarın yokluğu değil
                // (renk geçişi/beyaz çizgi duvarın manyetik yansımasıdır).
                if wall > 0.0 {
                    shown_as_tunnel += 1;
                    map_shows_tunnel = true;
                }
                let key = t
                    .evidence
                    .reasons
                    .first()
                    .cloned()
                    .unwrap_or_else(|| "(gerekçe yok)".into());
                let is_green_line = key == "green_line";
                *by_reason.entry(key).or_insert(0) += 1;
                if is_green_line {
                    green_tunnels += 1;
                    let mx = (t.x0 + t.x1) * 0.5;
                    let my = (t.y0 + t.y1) * 0.5;
                    println!(
                        "  yeşil tünel: ({:.2},{:.2})→({:.2},{:.2}) kenar={} güven={:.2} genişlik={:.2}m yükseklik={:.2}m etiket={}",
                        t.x0,
                        t.y0,
                        t.x1,
                        t.y1,
                        mx <= 0.06 || mx >= 0.94 || my <= 0.06 || my >= 0.94,
                        t.confidence,
                        t.width_m,
                        t.height_m,
                        t.geometry.label
                    );
                    let inside = surface.structures.chambers.iter().any(|c| {
                        (mx - c.cx).abs() <= c.rx && (my - c.cy).abs() <= c.ry
                    });
                    let edge = surface.structures.chambers.iter().any(|c| {
                        let ex = ((mx - c.cx).abs() - c.rx).abs();
                        let ey = ((my - c.cy).abs() - c.ry).abs();
                        ex.min(ey) * 24.0 <= 1.0
                    });
                    if inside {
                        green_inside_room += 1;
                    } else if edge {
                        green_on_room_edge += 1;
                    } else {
                        green_free += 1;
                    }
                }
            }
            if map_shows_tunnel {
                maps_showing_tunnel += 1;
            }
            let id = case
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default();
            println!(
                "{id} · eski {old_n} → yeni {} tünel",
                new_tunnels.len()
            );
        }

        println!("\n=== ARŞİV ÖLÇÜMÜ (yeniden analiz) ===");
        println!(
            "tekil görüntü: {cases} · aynı görüntünün tekrarı atlandı: {duplicate_cases} · analiz hatası/atlanan: {failures}"
        );
        println!(
            "tünel: eski {old_total} → yeni {new_total} (düşürülen {})",
            old_total.saturating_sub(new_total)
        );
        println!(
            "tünelli harita: eski {old_maps_with_tunnel} → yeni {new_maps_with_tunnel}"
        );
        println!(
            "yeni çıktıda duvar desteği sıfır tünel: {wall_less} (0 olmalı) · 'düzensiz' etiketli: {irregular}"
        );
        println!(
            "arayüzde TÜNEL olarak görünen: {shown_as_tunnel} · böyle harita: {maps_showing_tunnel}"
        );
        println!("kalan tünellerin ilk gerekçesi: {by_reason:?}");
        println!(
            "yeşil hat tüneli: {green_tunnels} → oda içinde {green_inside_room} · oda kenarında {green_on_room_edge} · odadan bağımsız {green_free}"
        );
        assert_eq!(
            wall_less, 0,
            "üretim yolu duvarsız tünel iddiası döndürdü"
        );
    }

    /// SIRT CUE'LARI TÜNELİ FAZLA MI ÜRETİYOR? (0.4.378)
    ///
    /// 0.4.377 "ışık sırtı geçişi" tünel sayısını 11 → 13'e çıkardı (aynı 14
    /// tekil görüntü). Bu test artışı İKİ parçaya ayırır — etiket gerekmeden:
    ///
    ///  1. **Hangi kısım gerçek ÇİZGİDEN geliyor?** Her sırt cue'sunun oturduğu
    ///     bağlı bileşenin ÖLÇÜLEN geometrisi alınır: `area`, `length` (bbox
    ///     köşegeni), `thickness = area / length`. İnce-uzun bileşen duvar
    ///     çizgisidir; kalın-kompakt bileşen parlama/leke. Eşik dağılımdan seçilir
    ///     (kalınlık p50/p90 ve aday eşiklerde kalan cue sayısı basılır).
    ///  2. **Ne kadarı tünel iddiasını AYAKTA TUTUYOR?** `extract_validated` AYNI
    ///     alan ve AYNI parametrelerle dört kez koşulur: tüm cue'lar · sırt hariç ·
    ///     yalnız kalın-sırt hariç (≤3 px) · yalnız kalın-sırt hariç (≤4 px).
    ///     Tünel sayısı farkı doğrudan "sırt yüzünden üretilen tünel"dir.
    ///
    /// Ayrıca üretim tünellerinin halka vuruşları kaynağa göre sayılır (mavi
    /// boşluk / yeşil hat / yeşil zemin / sırt-çizgi / sırt-blob) — "duvar
    /// desteği"nin bileşimi görünsün.
    #[test]
    #[ignore = "sırt cue tünel katkısı (VOTEX_ARCHIVE_DIR gerekir)"]
    fn ridge_cues_over_produce_tunnels() {
        use super::super::types_local::Blob;
        use super::super::extract_validated;
        use crate::preprocess::{clean_elic_screenshot, detect_wall_cues, soften_white_overlays};
        use crate::preprocess::WallCue;
        use crate::surface::field::build_signed_field;
        use crate::surface::depth_range_for;
        use sha2::{Digest as _, Sha256};
        use std::path::Path;

        fn lum(p: &[u8; 4]) -> f32 {
            0.2126 * p[0] as f32 + 0.7152 * p[1] as f32 + 0.0722 * p[2] as f32
        }
        fn sat(p: &[u8; 4]) -> f32 {
            let (r, g, b) = (p[0] as f32, p[1] as f32, p[2] as f32);
            let mx = r.max(g).max(b);
            let mn = r.min(g).min(b);
            if mx <= 1e-6 { 0.0 } else { (mx - mn) / mx }
        }

        let dir = std::env::var("VOTEX_ARCHIVE_DIR")
            .expect("VOTEX_ARCHIVE_DIR gerekli (arşiv klasörü)");
        let root = Path::new(&dir);
        let mut entries: Vec<_> = std::fs::read_dir(root)
            .expect("arşiv okunamadı")
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        entries.sort();

        let mut seen: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
        let mut images = 0usize;
        let mut cues_total = 0usize;
        let mut cues_ridge = 0usize;
        let mut cues_green = 0usize;
        let mut cues_void = 0usize;
        let mut cues_green_field = 0usize;
        // Sırt cue bileşen geometrisi
        let mut ridge_thickness: Vec<f32> = Vec::new();
        let mut ridge_length: Vec<f32> = Vec::new();
        let mut ridge_aspect: Vec<f32> = Vec::new();
        let mut ring_ridge_aspect: Vec<f32> = Vec::new();
        let mut ridge_unmatched = 0usize;
        let mut ridge_near_border = 0usize;
        // Üretim karşılaştırması
        let mut tunnels_all = 0usize;
        let mut tunnels_no_ridge = 0usize;
        let mut tunnels_line4 = 0usize;
        let mut tunnels_no_border = 0usize;
        let mut tunnels_no_border_thick = 0usize;
        let mut chambers_no_border = 0usize;
        let mut chambers_no_border_thick = 0usize;
        let mut chambers_line4 = 0usize;
        let mut ridge_kept_line4 = 0usize;
        let mut ridge_kept_border = 0usize;
        let mut chambers_all = 0usize;
        let mut chambers_no_ridge = 0usize;
        let mut maps_all = 0usize;
        let mut maps_no_ridge = 0usize;
        let mut lost_tunnels = 0usize;
        let mut lost_by_pipeline: Vec<String> = Vec::new();
        // Halka bileşimi (üretim tünelleri)
        let mut hits_void = 0usize;
        let mut hits_green = 0usize;
        let mut hits_green_field = 0usize;
        let mut hits_ridge_line = 0usize;
        let mut hits_ridge_blob = 0usize;
        let mut tunnels_ring_needs_ridge = 0usize;
        let mut tunnels_ring_total = 0usize;
        let mut chambers_lost: Vec<String> = Vec::new();
        let mut per_image: Vec<String> = Vec::new();
        // Sırt halkası vuran cue'ların kalınlığı (tünel destekli olanlar)
        let mut ring_ridge_thickness: Vec<f32> = Vec::new();
        let mut failures = 0usize;

        for case in entries {
            let meta_raw = match std::fs::read_to_string(case.join("meta.json")) {
                Ok(v) => v,
                Err(_) => continue,
            };
            let meta: serde_json::Value =
                serde_json::from_str(&meta_raw).expect("meta.json bozuk");
            let source = ["jpg", "jpeg", "png"]
                .iter()
                .map(|ext| case.join(format!("source.{ext}")))
                .find(|p| p.exists());
            let Some(source) = source else { continue };
            let bytes = std::fs::read(&source).unwrap_or_default();
            let digest: String = Sha256::digest(&bytes)
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect();
            if !seen.insert(digest) {
                continue;
            }
            let Ok(img) = image::open(&source) else { continue };
            let rgba = img.to_rgba8();
            let Ok((mut cleaned, _crop)) = clean_elic_screenshot(&rgba) else {
                continue;
            };
            let (w, h) = (cleaned.width(), cleaned.height());
            if w < 64 || h < 64 {
                continue;
            }

            let view_mode = meta
                .get("viewMode")
                .and_then(|v| v.as_str())
                .unwrap_or("top")
                .to_string();
            let target_kind = meta
                .get("targetKind")
                .and_then(|v| v.as_str())
                .unwrap_or("auto")
                .to_string();
            let min_confidence = meta
                .get("minConfidence")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.48) as f32;
            let soil_id = meta
                .get("soilProfile")
                .and_then(|v| v.as_str())
                .unwrap_or("off")
                .to_string();
            let soil = crate::soil_profile::resolve_params(&soil_id, true);

            // Cue'lar YUMUŞATMADAN ÖNCE yakalanır (üretimle aynı sıra).
            let cues = detect_wall_cues(&cleaned);
            // Sırt bileşen haritası — cue'ların oturduğu çizginin geometrisi.
            // Tanım üretimdekiyle AYNI (l ≥ 90, s < 0,80, ±3 px'te 8 birim).
            let px = (w * h) as usize;
            let mut mask = vec![false; px];
            for y in 3..h - 3 {
                for x in 3..w - 3 {
                    let p = cleaned.get_pixel(x, y).0;
                    let l = lum(&p);
                    if l < 90.0 || sat(&p) >= 0.80 {
                        continue;
                    }
                    let up = lum(&cleaned.get_pixel(x, y - 3).0);
                    let dn = lum(&cleaned.get_pixel(x, y + 3).0);
                    let lf = lum(&cleaned.get_pixel(x - 3, y).0);
                    let rt = lum(&cleaned.get_pixel(x + 3, y).0);
                    if (l > up + 8.0 && l > dn + 8.0) || (l > lf + 8.0 && l > rt + 8.0) {
                        mask[(y * w + x) as usize] = true;
                    }
                }
            }
            let mut comp = vec![0u32; px];
            let mut geom: Vec<(usize, f32, f32)> = Vec::new(); // (alan, uzunluk, kalınlık)
            let mut stack: Vec<usize> = Vec::new();
            let mut members: Vec<usize> = Vec::new();
            for start in 0..px {
                if !mask[start] || comp[start] != 0 {
                    continue;
                }
                members.clear();
                let id = geom.len() as u32 + 1;
                comp[start] = id;
                stack.push(start);
                while let Some(j) = stack.pop() {
                    members.push(j);
                    let (jx, jy) = ((j % w as usize) as i32, (j / w as usize) as i32);
                    for dy in -1i32..=1 {
                        for dx in -1i32..=1 {
                            let (xx, yy) = (jx + dx, jy + dy);
                            if xx < 0 || yy < 0 || xx >= w as i32 || yy >= h as i32 {
                                continue;
                            }
                            let k = (yy as usize) * w as usize + xx as usize;
                            if mask[k] && comp[k] == 0 {
                                comp[k] = id;
                                stack.push(k);
                            }
                        }
                    }
                }
                let (mut x0, mut x1, mut y0, mut y1) = (w as i32, 0i32, h as i32, 0i32);
                for &m in &members {
                    let (mx, my) = ((m % w as usize) as i32, (m / w as usize) as i32);
                    x0 = x0.min(mx);
                    x1 = x1.max(mx);
                    y0 = y0.min(my);
                    y1 = y1.max(my);
                }
                let len = (((x1 - x0) as f32).powi(2) + ((y1 - y0) as f32).powi(2))
                    .sqrt()
                    .max(1.0);
                geom.push((members.len(), len, members.len() as f32 / len));
            }
            // Her sırt cue'sunun bileşen geometrisi (3 px komşuluk, en büyük bileşen).
            // `cue_thickness[i]`: i. cue sırt ise kalınlığı; değilse None.
            let mut cue_thickness: Vec<Option<f32>> = vec![None; cues.len()];
            let mut cue_aspect: Vec<Option<f32>> = vec![None; cues.len()];
            let mut ridge_thick: Vec<f32> = Vec::new();
            for (i, c) in cues.iter().enumerate() {
                if !c.ridge {
                    continue;
                }
                let cx = (c.x * (w - 1) as f32).round() as i32;
                let cy = (c.y * (h - 1) as f32).round() as i32;
                let mut best = 0u32;
                let mut best_area = 0usize;
                for dy in -3i32..=3 {
                    for dx in -3i32..=3 {
                        let (xx, yy) = (cx + dx, cy + dy);
                        if xx < 0 || yy < 0 || xx >= w as i32 || yy >= h as i32 {
                            continue;
                        }
                        let k = (yy as usize) * w as usize + xx as usize;
                        if comp[k] > 0 {
                            let area = geom[(comp[k] - 1) as usize].0;
                            if area > best_area {
                                best_area = area;
                                best = comp[k];
                            }
                        }
                    }
                }
                if best == 0 {
                    ridge_unmatched += 1;
                    cue_thickness[i] = Some(0.0);
                    ridge_thick.push(0.0);
                    continue;
                }
                let (_area, len, thick) = geom[(best - 1) as usize];
                cue_thickness[i] = Some(thick);
                cue_aspect[i] = Some(len / thick.max(0.1));
                ridge_thick.push(thick);
                ridge_thickness.push(thick);
                ridge_length.push(len);
                ridge_aspect.push(len / thick.max(0.1));
                if c.x <= 0.05 || c.x >= 0.95 || c.y <= 0.05 || c.y >= 0.95 {
                    ridge_near_border += 1;
                }
            }

            let non_ridge: Vec<WallCue> = cues.iter().filter(|c| !c.ridge).copied().collect();
            let mut line4: Vec<WallCue> = non_ridge.clone();
            let mut no_border: Vec<WallCue> = non_ridge.clone();
            let mut no_border_thick: Vec<WallCue> = non_ridge.clone();
            // Kenar bandı: görüntünün en kısa kenarının %2'si (LUT şeridi/çerçeve).
            let band = (0.02 * w.min(h) as f32).max(4.0);
            for (i, c) in cues.iter().enumerate() {
                if !c.ridge {
                    continue;
                }
                let t = cue_thickness[i].unwrap_or(0.0);
                let on_border = c.x * w as f32 <= band
                    || c.x * w as f32 >= w as f32 - band
                    || c.y * h as f32 <= band
                    || c.y * h as f32 >= h as f32 - band;
                if t > 0.0 && t <= 4.0 {
                    line4.push(*c);
                }
                if !on_border {
                    no_border.push(*c);
                    if t > 0.0 && t <= 4.0 {
                        no_border_thick.push(*c);
                    }
                }
            }

            cues_total += cues.len();
            cues_ridge += cues.iter().filter(|c| c.ridge).count();
            cues_green += cues.iter().filter(|c| c.green_line).count();
            cues_void += cues.iter().filter(|c| c.near_void && !c.green_line).count();
            cues_green_field += cues
                .iter()
                .filter(|c| !c.ridge && !c.green_line && !c.near_void)
                .count();

            soften_white_overlays(&mut cleaned);
            let max_grid = 192u32;
            let scale = (max_grid as f32 / w.max(h) as f32).min(1.0);
            let gw = ((w as f32 * scale).round() as u32).max(8);
            let gh = ((h as f32 * scale).round() as u32).max(8);
            let (signed, _colors) = build_signed_field(&cleaned, gw, gh);
            let map_width_m = 24.0f32;
            let map_depth_m = map_width_m * (gh as f32 / gw.max(1) as f32);
            let depth_range_m = depth_range_for(&view_mode, &soil);
            let tuning = SurfaceAnalysisTuning {
                signal_ratio: 0.5,
                wall_support: 0.5,
            };
            let run = |cues: &[WallCue]| {
                extract_validated(
                    &signed,
                    gw,
                    gh,
                    map_width_m,
                    map_depth_m,
                    depth_range_m,
                    &view_mode,
                    min_confidence,
                    &target_kind,
                    cues,
                    &[],
                    false,
                    false,
                    tuning,
                )
            };
            let Ok(all) = run(&cues) else {
                failures += 1;
                continue;
            };
            let Ok(no_ridge) = run(&non_ridge) else {
                failures += 1;
                continue;
            };
            let Ok(l4) = run(&line4) else {
                failures += 1;
                continue;
            };
            let Ok(nb) = run(&no_border) else {
                failures += 1;
                continue;
            };
            let Ok(nbt) = run(&no_border_thick) else {
                failures += 1;
                continue;
            };

            images += 1;
            tunnels_all += all.tunnels.len();
            tunnels_no_ridge += no_ridge.tunnels.len();
            tunnels_line4 += l4.tunnels.len();
            tunnels_no_border += nb.tunnels.len();
            tunnels_no_border_thick += nbt.tunnels.len();
            chambers_no_border += nb.chambers.len();
            chambers_no_border_thick += nbt.chambers.len();
            chambers_line4 += l4.chambers.len();
            ridge_kept_line4 += line4.len().saturating_sub(non_ridge.len());
            ridge_kept_border += no_border.len().saturating_sub(non_ridge.len());
            chambers_all += all.chambers.len();
            chambers_no_ridge += no_ridge.chambers.len();
            if !all.tunnels.is_empty() {
                maps_all += 1;
            }
            if !no_ridge.tunnels.is_empty() {
                maps_no_ridge += 1;
            }
            // Hangi tünel SIRT YÜZÜNDEN var? (aynı konumda tüm cue'larda var,
            // sırt hariç koşumda yok)
            let mut lost_here: Vec<usize> = Vec::new();
            for (i, t) in all.tunnels.iter().enumerate() {
                let mx = (t.x0 + t.x1) * 0.5;
                let my = (t.y0 + t.y1) * 0.5;
                let still = no_ridge.tunnels.iter().any(|u| {
                    let ux = (u.x0 + u.x1) * 0.5;
                    let uy = (u.y0 + u.y1) * 0.5;
                    (ux - mx).abs() <= 0.02 && (uy - my).abs() <= 0.02
                });
                if !still {
                    lost_here.push(i);
                }
            }
            lost_tunnels += lost_here.len();
            if !lost_here.is_empty() {
                let id = case
                    .file_name()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_default();
                lost_by_pipeline.push(format!("{id}:{}tünel", lost_here.len()));
            }
            if all.tunnels.len() != no_ridge.tunnels.len()
                || all.chambers.len() != no_ridge.chambers.len()
            {
                let id = case
                    .file_name()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_default();
                per_image.push(format!(
                    "{id}: tünel {}→{} · oda {}→{}",
                    all.tunnels.len(),
                    no_ridge.tunnels.len(),
                    all.chambers.len(),
                    no_ridge.chambers.len()
                ));
            }
            // Halka bileşimi: hangi kaynak vuruyor + sırt olmadan destek sıfırlanır mı?
            let ring_of = |cx: f32, cy: f32, rx: f32, ry: f32| -> ([usize; 5], Vec<(f32, f32)>) {
                let blob = Blob {
                    cx,
                    cy,
                    rx: rx.max(0.012),
                    ry: ry.max(0.012),
                    ..Default::default()
                };
                let ring_x = blob.rx * 1.22;
                let ring_y = blob.ry * 1.22;
                let tol = ((ring_x + ring_y) * 0.48).clamp(0.032, 0.11);
                // DUVAR DESTEĞİ matematiğiyle AYNI kural: yeşil hatlar duvar
                // sayılmaz (`walls_only`), kalan cue'larda en güçlü olan kazanır.
                // Sınıflandırma da bu yüzden yeşil-hat cue'ları ARAMA DIŞINDA
                // yapılır; yeşil hat yalnız "başka kanıt yok" göstergesi olarak
                // ayrıca sayılır.
                let mut counts = [0usize; 5]; // void, green_only, green_field, ridge_line, ridge_blob
                let mut thick: Vec<(f32, f32)> = Vec::new();
                for i in 0..48 {
                    let ang = std::f32::consts::TAU * i as f32 / 48.0;
                    let sx = blob.cx + ring_x * ang.cos();
                    let sy = blob.cy + ring_y * ang.sin();
                    let mut best: Option<usize> = None;
                    let mut best_s = 0.0f32;
                    let mut green_near = false;
                    for (ci, c) in cues.iter().enumerate() {
                        let dx = c.x - sx;
                        let dy = c.y - sy;
                        if dx * dx + dy * dy > tol * tol {
                            continue;
                        }
                        if c.green_line {
                            green_near = true;
                            continue;
                        }
                        let s = c.strength.max(0.35);
                        if s > best_s {
                            best_s = s;
                            best = Some(ci);
                        }
                    }
                    let Some(ci) = best else {
                        if green_near {
                            counts[1] += 1;
                        }
                        continue;
                    };
                    let c = &cues[ci];
                    if c.near_void {
                        counts[0] += 1;
                    } else if c.ridge {
                        let t = cue_thickness[ci].unwrap_or(0.0);
                        thick.push((t, cue_aspect[ci].unwrap_or(0.0)));
                        if t > 0.0 && t <= 4.0 {
                            counts[3] += 1;
                        } else {
                            counts[4] += 1;
                        }
                    } else {
                        counts[2] += 1;
                    }
                }
                (counts, thick)
            };
            let id = case
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default();
            for (ti, t) in all.tunnels.iter().enumerate() {
                tunnels_ring_total += 1;
                let (counts, thick) = ring_of(
                    (t.x0 + t.x1) * 0.5,
                    (t.y0 + t.y1) * 0.5,
                    (t.x1 - t.x0).abs() * 0.5,
                    (t.y1 - t.y0).abs() * 0.5,
                );
                for (tv, av) in &thick {
                    if *tv > 0.0 {
                        ring_ridge_thickness.push(*tv);
                        ring_ridge_aspect.push(*av);
                    }
                }
                if lost_here.contains(&ti) {
                    let mut tv: Vec<f32> = thick.iter().map(|(t, _)| *t).collect();
                    tv.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
                    let mut av: Vec<f32> = thick.iter().map(|(_, a)| *a).collect();
                    av.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
                    println!(
                        "  [sırt yüzünden] {id} tünel ({:.2},{:.2}) wall_s={:.2} · halka sırt-çizgi {} / sırt-blob {} · kalınlık p50 {:.1} px · uzunluk/kalınlık p50 {:.1}",
                        (t.x0 + t.x1) * 0.5,
                        (t.y0 + t.y1) * 0.5,
                        t.evidence.wall_support,
                        counts[3],
                        counts[4],
                        tv.get(tv.len() / 2).copied().unwrap_or(0.0),
                        av.get(av.len() / 2).copied().unwrap_or(0.0)
                    );
                }
                hits_void += counts[0];
                hits_green += counts[1];
                hits_green_field += counts[2];
                hits_ridge_line += counts[3];
                hits_ridge_blob += counts[4];
                let blob = Blob {
                    cx: (t.x0 + t.x1) * 0.5,
                    cy: (t.y0 + t.y1) * 0.5,
                    rx: ((t.x1 - t.x0).abs() * 0.5).max(0.012),
                    ry: ((t.y1 - t.y0).abs() * 0.5).max(0.012),
                    ..Default::default()
                };
                let support_no_ridge =
                    super::super::cues::wall_ring_support_walls_only(&blob, &non_ridge);
                let support_all = super::super::cues::wall_ring_support_walls_only(&blob, &cues);
                if support_all > 0.0 && support_no_ridge <= 0.0 {
                    tunnels_ring_needs_ridge += 1;
                }
            }
            // Oda/mezar/şaft: sırt cue'ları yüzünden ayakta kalan var mı?
            for c in &all.chambers {
                let still = no_ridge
                    .chambers
                    .iter()
                    .any(|u| (u.cx - c.cx).abs() <= 0.02 && (u.cy - c.cy).abs() <= 0.02);
                if still {
                    continue;
                }
                let id = case
                    .file_name()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_default();
                let (counts, thick) = ring_of(c.cx, c.cy, c.rx, c.ry);
                let mut tv: Vec<f32> = thick.iter().map(|(t, _)| *t).collect();
                tv.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
                let mut av: Vec<f32> = thick.iter().map(|(_, a)| *a).collect();
                av.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
                chambers_lost.push(format!(
                    "{id} {} ({:.2},{:.2}) wall_s={:.2} · halka: sırt-çizgi {} / sırt-blob {} (kalınlık p50 {:.1} px · uzunluk/kalınlık p50 {:.1}) · void {} · yeşil {}",
                    c.kind, c.cx, c.cy, c.evidence.wall_support, counts[3], counts[4],
                    tv.get(tv.len() / 2).copied().unwrap_or(0.0),
                    av.get(av.len() / 2).copied().unwrap_or(0.0),
                    counts[0], counts[1]
                ));
            }
        }

        // ---- Rapor ----
        let pct = |v: &mut Vec<f32>, q: f32| -> f32 {
            if v.is_empty() {
                return 0.0;
            }
            v.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
            v[((v.len() - 1) as f32 * q) as usize]
        };
        println!("\n=== SIRT CUE'LARI TÜNELİ FAZLA MI ÜRETİYOR? ===");
        println!("görüntü: {images} · analiz hatası: {failures}");
        println!(
            "cue: {cues_total} · sırt {cues_ridge} · yeşil hat {cues_green} · mavi komşu {cues_void} · yeşil zemin {cues_green_field}"
        );
        let t50 = pct(&mut ridge_thickness, 0.50);
        let t90 = pct(&mut ridge_thickness, 0.90);
        let l50 = pct(&mut ridge_length, 0.50);
        let l90 = pct(&mut ridge_length, 0.90);
        let n_ridge = ridge_thickness.len().max(1) as f32;
        let thin3 = ridge_thickness.iter().filter(|t| **t > 0.0 && **t <= 3.0).count();
        let thin4 = ridge_thickness.iter().filter(|t| **t > 0.0 && **t <= 4.0).count();
        println!(
            "sırt cue bileşeni: kalınlık p50 {t50:.1} px · p90 {t90:.1} px · uzunluk p50 {l50:.0} px · p90 {l90:.0} px"
        );
        println!(
            "  ince (≤3 px) {} · ≤4 px {} / {} (%{:.0}) · eşleşmeyen {} · kenar payı ≤5% {}",
            thin3,
            thin4,
            ridge_thickness.len(),
            100.0 * thin4 as f32 / n_ridge,
            ridge_unmatched,
            ridge_near_border
        );
        println!("\nÜRETİM (aynı alan, aynı parametreler — yalnız cue listesi değişir):");
        println!(
            "  tüm cue: tünel {tunnels_all} · tünelli harita {maps_all} · oda {chambers_all}"
        );
        println!(
            "  sırt HARİÇ: tünel {tunnels_no_ridge} · tünelli harita {maps_no_ridge} · oda {chambers_no_ridge}"
        );
        println!(
            "  yalnız kalın-sırt(>4 px) hariç: tünel {tunnels_line4} · oda {chambers_line4} · kalan sırt cue {ridge_kept_line4}"
        );
        println!(
            "  kenar bandındaki sırtlar hariç (2% en kısa kenar): tünel {tunnels_no_border} · oda {chambers_no_border} · kalan sırt cue {ridge_kept_border}"
        );
        println!(
            "  kenar + kalın(>4 px) hariç: tünel {tunnels_no_border_thick} · oda {chambers_no_border_thick}"
        );
        println!(
            "  SIRT YÜZÜNDEN üretilen tünel: {lost_tunnels} {lost_by_pipeline:?}"
        );
        println!("\nHALKA BİLEŞİMİ (üretim tünelleri):");
        println!(
            "  mavi komşu {hits_void} · yeşil hat {hits_green} · yeşil zemin {hits_green_field} · sırt-çizgi {hits_ridge_line} · sırt-blob {hits_ridge_blob}"
        );
        println!(
            "  halkası sırt olmadan SIFIRLANAN tünel: {tunnels_ring_needs_ridge}/{tunnels_ring_total}"
        );
        if !per_image.is_empty() {
            println!("\nsırt olmadan DEĞİŞEN haritalar:");
            for line in &per_image {
                println!("  {line}");
            }
        }
        if !chambers_lost.is_empty() {
            println!("\nsırt YÜZÜNDEN ayakta kalan oda (sırt hariç koşumda yok):");
            for line in &chambers_lost {
                println!("  {line}");
            }
        }
        let r50 = pct(&mut ring_ridge_thickness, 0.50);
        let r90 = pct(&mut ring_ridge_thickness, 0.90);
        let a50 = pct(&mut ring_ridge_aspect, 0.50);
        println!(
            "  tünel halkasına vuran sırt cue kalınlığı: p50 {r50:.1} px · p90 {r90:.1} px ({}) · uzunluk/kalınlık p50 {a50:.1}",
            ring_ridge_thickness.len()
        );
        let g50 = pct(&mut ridge_aspect, 0.50);
        let g10 = pct(&mut ridge_aspect, 0.10);
        println!(
            "  tüm sırt cue'ları uzunluk/kalınlık: p10 {g10:.1} · p50 {g50:.1} (≥3 = çizgi ölçüsü)"
        );
    }

    /// SIRT CUE BÜTÇESİ — hangi sınır gerçekten bağlayıcı, büyütmek ne kazandırıyor?
    ///
    /// Kural: bütçeyi "daha çok cue daha iyi" diye değil ÖLÇÜLEN kazançla büyüt.
    /// Bu deney sırt geçişinin üç sınırını ayrı ayrı açar ve her ayarda ölçer:
    ///   1. **bütçe** — bir görüntüde eklenecek en çok sırt cue'su (160),
    ///   2. **örnekleme adımı** — `min(w,h)/110` piksel; ince çizgi bu ızgaraya
    ///      denk gelmezse hiç görülmez (3 px çizgi 9 px adımda ~%33 şansla),
    ///   3. **seyrekleştirme yarıçapı** — mevcut cue'ya 0,03 normalize yakınlık.
    /// Her ayar için: kabul edilen ince çizgi piksellerinin TEMSİL oranı, üretim
    /// tünel/oda sayısı (aynı alan, aynı parametreler) ve yeni cue'ların ÖLÇÜLEN
    /// çizgi kalınlığı. Kazanç temslide görünüp üretimi şişirmiyorsa büyütülür.
    #[test]
    #[ignore = "sırt cue bütçesi (VOTEX_ARCHIVE_DIR gerekir)"]
    fn ridge_cue_budget_grows_with_measured_gain() {
        use super::super::extract_validated;
        use super::super::types_local::Blob;
        use crate::preprocess::{
            clean_elic_screenshot, detect_wall_cues, detect_wall_cues_with_ridge_tuning,
            soften_white_overlays, RidgeCueTuning, WallCue,
        };
        use crate::surface::depth_range_for;
        use crate::surface::field::build_signed_field;
        use sha2::{Digest as _, Sha256};
        use std::path::Path;

        fn lum(p: &[u8; 4]) -> f32 {
            0.2126 * p[0] as f32 + 0.7152 * p[1] as f32 + 0.0722 * p[2] as f32
        }
        fn sat(p: &[u8; 4]) -> f32 {
            let (r, g, b) = (p[0] as f32, p[1] as f32, p[2] as f32);
            let mx = r.max(g).max(b);
            let mn = r.min(g).min(b);
            if mx <= 1e-6 {
                0.0
            } else {
                (mx - mn) / mx
            }
        }

        #[derive(Default)]
        struct Agg {
            cues: usize,
            ridge: usize,
            eligible: usize,
            eligible_covered: usize,
            tunnels: usize,
            maps: usize,
            chambers: usize,
            ridge_only_tunnels: usize,
            new_thin: usize,
            new_broad: usize,
            new_border: usize,
            ring_thick: Vec<f32>,
            /// Referans yapı halkalarında destek > RASTGELE halka destek sayısı.
            auc_win: usize,
            auc_tie: usize,
            auc_n: usize,
            rand_supported: usize,
            rand_total: usize,
            /// Mevcut ayarda OLMAYAN tünellerin halka bileşimi.
            new_tun_cover: Vec<f32>,
            new_tun_thin: Vec<usize>,
            new_tun_none: Vec<usize>,
        }

        let cfg_list: Vec<(&str, RidgeCueTuning)> = vec![
            (
                "mevcut 160 · adım 110 · d0.030",
                RidgeCueTuning {
                    budget: 160,
                    step_divisor: 110,
                    min_dist2: 0.0009,
                },
            ),
            (
                "bütçe 320 · adım 110 · d0.030",
                RidgeCueTuning {
                    budget: 320,
                    step_divisor: 110,
                    min_dist2: 0.0009,
                },
            ),
            (
                "bütçe 640 · adım 110 · d0.030",
                RidgeCueTuning {
                    budget: 640,
                    step_divisor: 110,
                    min_dist2: 0.0009,
                },
            ),
            (
                "bütçe 640 · adım 220 · d0.030",
                RidgeCueTuning {
                    budget: 640,
                    step_divisor: 220,
                    min_dist2: 0.0009,
                },
            ),
            (
                "bütçe 640 · adım 220 · d0.015",
                RidgeCueTuning {
                    budget: 640,
                    step_divisor: 220,
                    min_dist2: 0.000225,
                },
            ),
            (
                "bütçe 2000 · adım 300 · d0.010",
                RidgeCueTuning {
                    budget: 2000,
                    step_divisor: 300,
                    min_dist2: 0.0001,
                },
            ),
        ];
        let mut agg: Vec<Agg> = (0..cfg_list.len()).map(|_| Agg::default()).collect();

        let dir = std::env::var("VOTEX_ARCHIVE_DIR")
            .expect("VOTEX_ARCHIVE_DIR gerekli (arşiv klasörü)");
        let mut entries: Vec<_> = std::fs::read_dir(Path::new(&dir))
            .expect("arşiv okunamadı")
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        entries.sort();

        let mut seen: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
        let mut images = 0usize;
        let mut failures = 0usize;

        for case in entries {
            let meta_raw = match std::fs::read_to_string(case.join("meta.json")) {
                Ok(v) => v,
                Err(_) => continue,
            };
            let meta: serde_json::Value = serde_json::from_str(&meta_raw).expect("meta bozuk");
            let source = ["jpg", "jpeg", "png"]
                .iter()
                .map(|ext| case.join(format!("source.{ext}")))
                .find(|p| p.exists());
            let Some(source) = source else { continue };
            let bytes = std::fs::read(&source).unwrap_or_default();
            let digest: String = Sha256::digest(&bytes)
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect();
            if !seen.insert(digest) {
                continue;
            }
            let Ok(img) = image::open(&source) else { continue };
            let rgba = img.to_rgba8();
            let Ok((mut cleaned, _crop)) = clean_elic_screenshot(&rgba) else {
                continue;
            };
            let (w, h) = (cleaned.width(), cleaned.height());
            if w < 64 || h < 64 {
                continue;
            }
            images += 1;
            let view_mode = meta
                .get("viewMode")
                .and_then(|v| v.as_str())
                .unwrap_or("top")
                .to_string();
            let target_kind = meta
                .get("targetKind")
                .and_then(|v| v.as_str())
                .unwrap_or("auto")
                .to_string();
            let min_confidence = meta
                .get("minConfidence")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.48) as f32;
            let soil_id = meta
                .get("soilProfile")
                .and_then(|v| v.as_str())
                .unwrap_or("off")
                .to_string();
            let soil = crate::soil_profile::resolve_params(&soil_id, true);

            // Cue'lar YUMUŞATMADAN ÖNCE yakalanır (üretimle aynı sıra).
            let cleaned_pre = cleaned.clone();
            let px = (w * h) as usize;
            let mut mask = vec![false; px];
            for y in 3..h - 3 {
                for x in 3..w - 3 {
                    let p = cleaned_pre.get_pixel(x, y).0;
                    let l = lum(&p);
                    if l < 90.0 || sat(&p) >= 0.80 {
                        continue;
                    }
                    let up = lum(&cleaned_pre.get_pixel(x, y - 3).0);
                    let dn = lum(&cleaned_pre.get_pixel(x, y + 3).0);
                    let lf = lum(&cleaned_pre.get_pixel(x - 3, y).0);
                    let rt = lum(&cleaned_pre.get_pixel(x + 3, y).0);
                    if (l > up + 8.0 && l > dn + 8.0) || (l > lf + 8.0 && l > rt + 8.0) {
                        mask[(y * w + x) as usize] = true;
                    }
                }
            }
            // Bağlı bileşen + ölçülen kalınlık (alan / bbox köşegeni) — kapıyla aynı.
            let mut comp = vec![0u32; px];
            let mut sizes: Vec<usize> = Vec::new();
            let mut thickness: Vec<f32> = Vec::new();
            let mut stack: Vec<usize> = Vec::new();
            for start in 0..px {
                if !mask[start] || comp[start] != 0 {
                    continue;
                }
                let id = sizes.len() as u32 + 1;
                let mut size = 0usize;
                let (mut x0, mut x1, mut y0, mut y1) = (w as i32, 0i32, h as i32, 0i32);
                stack.push(start);
                comp[start] = id;
                while let Some(j) = stack.pop() {
                    size += 1;
                    let (jx, jy) = ((j % w as usize) as i32, (j / w as usize) as i32);
                    x0 = x0.min(jx);
                    x1 = x1.max(jx);
                    y0 = y0.min(jy);
                    y1 = y1.max(jy);
                    for dy in -1i32..=1 {
                        for dx in -1i32..=1 {
                            let (xx, yy) = (jx + dx, jy + dy);
                            if xx < 0 || yy < 0 || xx >= w as i32 || yy >= h as i32 {
                                continue;
                            }
                            let k = (yy as usize) * w as usize + xx as usize;
                            if mask[k] && comp[k] == 0 {
                                comp[k] = id;
                                stack.push(k);
                            }
                        }
                    }
                }
                let len = (((x1 - x0) as f32).powi(2) + ((y1 - y0) as f32).powi(2))
                    .sqrt()
                    .max(1.0);
                sizes.push(size);
                thickness.push(size as f32 / len);
            }
            // Üretim kapısının kabul ettiği sırt pikselleri (≥30 px & ≤4 px).
            let mut eligible_px: Vec<(u32, u32)> = Vec::new();
            for y in 0..h {
                for x in 0..w {
                    let k = (y * w + x) as usize;
                    let id = comp[k];
                    if id > 0 && sizes[(id - 1) as usize] >= 30 && thickness[(id - 1) as usize] <= 4.0
                    {
                        eligible_px.push((x, y));
                    }
                }
            }
            let base_cues = detect_wall_cues(&cleaned_pre);

            soften_white_overlays(&mut cleaned);
            let max_grid = 192u32;
            let scale = (max_grid as f32 / w.max(h) as f32).min(1.0);
            let gw = ((w as f32 * scale).round() as u32).max(8);
            let gh = ((h as f32 * scale).round() as u32).max(8);
            let (signed, _colors) = build_signed_field(&cleaned, gw, gh);
            let map_width_m = 24.0f32;
            let map_depth_m = map_width_m * (gh as f32 / gw.max(1) as f32);
            let depth_range_m = depth_range_for(&view_mode, &soil);
            let tuning = SurfaceAnalysisTuning {
                signal_ratio: 0.5,
                wall_support: 0.5,
            };
            // Referans halkalar (mevcut ayarın yapıları) + aynı boyutta rastgele
            // halkalar: cue YOĞUNLUĞU arttığında "destek" hâlâ yapıyı rastgele
            // konumdan AYIRIYOR mu? Temsil artışı ayırt ediciliği yok ediyorsa
            // kazanç değildir (her halka bir cue bulur).
            let mut refs: Vec<(f32, f32, f32, f32)> = Vec::new();
            let mut randoms: Vec<(f32, f32)> = Vec::new();
            let mut base_tunnels: Vec<(f32, f32)> = Vec::new();

            for (ci, (_label, cfg)) in cfg_list.iter().enumerate() {
                let cues = detect_wall_cues_with_ridge_tuning(&cleaned_pre, *cfg);
                let a = &mut agg[ci];
                a.cues += cues.len();
                a.ridge += cues.iter().filter(|c| c.ridge).count();
                // Temsil: kabul edilen ince çizgi pikseli 4 px içinde cue buluyor mu?
                let tol = 4.0f32;
                let mut covered = 0usize;
                for &(x, y) in &eligible_px {
                    let hit = cues.iter().any(|c| {
                        let dx = c.x * (w - 1) as f32 - x as f32;
                        let dy = c.y * (h - 1) as f32 - y as f32;
                        dx * dx + dy * dy <= tol * tol
                    });
                    if hit {
                        covered += 1;
                    }
                }
                a.eligible += eligible_px.len();
                a.eligible_covered += covered;
                // Yeni cue'lar (mevcut ayara göre) hangi geometriye oturuyor?
                let band = (0.02 * w.min(h) as f32).max(4.0);
                for c in cues.iter().filter(|c| c.ridge) {
                    let near_base = base_cues.iter().any(|b| {
                        let dx = b.x * (w - 1) as f32 - c.x * (w - 1) as f32;
                        let dy = b.y * (h - 1) as f32 - c.y * (h - 1) as f32;
                        dx * dx + dy * dy <= tol * tol
                    });
                    if near_base {
                        continue;
                    }
                    let cx = (c.x * (w - 1) as f32).round() as i32;
                    let cy = (c.y * (h - 1) as f32).round() as i32;
                    let mut id = 0u32;
                    let mut best = 0usize;
                    for dy in -3i32..=3 {
                        for dx in -3i32..=3 {
                            let (xx, yy) = (cx + dx, cy + dy);
                            if xx < 0 || yy < 0 || xx >= w as i32 || yy >= h as i32 {
                                continue;
                            }
                            let k = (yy as usize) * w as usize + xx as usize;
                            if comp[k] > 0 && sizes[(comp[k] - 1) as usize] > best {
                                best = sizes[(comp[k] - 1) as usize];
                                id = comp[k];
                            }
                        }
                    }
                    if id > 0 && thickness[(id - 1) as usize] <= 4.0 {
                        a.new_thin += 1;
                    } else {
                        a.new_broad += 1;
                    }
                    if c.x * w as f32 <= band
                        || c.x * w as f32 >= w as f32 - band
                        || c.y * h as f32 <= band
                        || c.y * h as f32 >= h as f32 - band
                    {
                        a.new_border += 1;
                    }
                }
                // Üretim: aynı alan, aynı parametreler — yalnız cue listesi farklı.
                let Ok(res) = extract_validated(
                    &signed,
                    gw,
                    gh,
                    map_width_m,
                    map_depth_m,
                    depth_range_m,
                    &view_mode,
                    min_confidence,
                    &target_kind,
                    &cues,
                    &[],
                    false,
                    false,
                    tuning,
                ) else {
                    failures += 1;
                    continue;
                };
                a.tunnels += res.tunnels.len();
                a.chambers += res.chambers.len();
                if !res.tunnels.is_empty() {
                    a.maps += 1;
                }
                // Sırt olmadan desteği sıfırlanan tünel: iddia yalnız sırt cue'suna dayanıyor.
                let no_ridge: Vec<WallCue> = cues.iter().filter(|c| !c.ridge).copied().collect();
                let mut ridge_only = 0usize;
                for t in &res.tunnels {
                    let blob = Blob {
                        cx: (t.x0 + t.x1) * 0.5,
                        cy: (t.y0 + t.y1) * 0.5,
                        rx: ((t.x1 - t.x0).abs() * 0.5).max(0.012),
                        ry: ((t.y1 - t.y0).abs() * 0.5).max(0.012),
                        ..Default::default()
                    };
                    let with = super::super::cues::wall_ring_support_walls_only(&blob, &cues);
                    let without = super::super::cues::wall_ring_support_walls_only(&blob, &no_ridge);
                    if with > 0.0 && without <= 0.0 {
                        ridge_only += 1;
                        // Halkaya vuran sırt cue'larının ÖLÇÜLEN kalınlığı.
                        let tol_r = ((blob.rx.max(0.012) * 1.22 + blob.ry.max(0.012) * 1.22)
                            * 0.48)
                            .clamp(0.032, 0.11);
                        let mut seen_ids: Vec<u32> = Vec::new();
                        for c in cues.iter().filter(|c| c.ridge) {
                            let dx = c.x - blob.cx;
                            let dy = c.y - blob.cy;
                            if dx * dx + dy * dy > tol_r * tol_r * 1.6 {
                                continue;
                            }
                            let cx = (c.x * (w - 1) as f32).round() as i32;
                            let cy = (c.y * (h - 1) as f32).round() as i32;
                            let mut id = 0u32;
                            let mut best = 0usize;
                            for dy2 in -3i32..=3 {
                                for dx2 in -3i32..=3 {
                                    let (xx, yy) = (cx + dx2, cy + dy2);
                                    if xx < 0 || yy < 0 || xx >= w as i32 || yy >= h as i32 {
                                        continue;
                                    }
                                    let k = (yy as usize) * w as usize + xx as usize;
                                    if comp[k] > 0 && sizes[(comp[k] - 1) as usize] > best {
                                        best = sizes[(comp[k] - 1) as usize];
                                        id = comp[k];
                                    }
                                }
                            }
                            if id > 0 && !seen_ids.contains(&id) {
                                seen_ids.push(id);
                                a.ring_thick.push(thickness[(id - 1) as usize]);
                            }
                        }
                    }
                }
                a.ridge_only_tunnels += ridge_only;
                // Mevcut ayarda OLMAYAN tünel: iddiası yalnız sırt cue'larıyla
                // ayakta kalan yeni bir kayıt mı, yoksa halkası ince çizgi mi?
                let ring_mix = |cx: f32, cy: f32, rx: f32, ry: f32| -> (f32, usize, usize) {
                    let tol = ((rx.max(0.012) * 1.22 + ry.max(0.012) * 1.22) * 0.48)
                        .clamp(0.032, 0.11);
                    let (mut thin, mut none) = (0usize, 0usize);
                    for i in 0..48usize {
                        let ang = std::f32::consts::TAU * i as f32 / 48.0;
                        let px = cx + rx.max(0.012) * 1.22 * ang.cos();
                        let py = cy + ry.max(0.012) * 1.22 * ang.sin();
                        let mut hit = false;
                        for c in &cues {
                            let dx = c.x - px;
                            let dy = c.y - py;
                            if dx * dx + dy * dy > tol * tol {
                                continue;
                            }
                            hit = true;
                            if c.ridge && c.thickness_px > 0.0 && c.thickness_px <= 4.0 {
                                thin += 1;
                                break;
                            }
                        }
                        if !hit {
                            none += 1;
                        }
                    }
                    ((48 - none) as f32 / 48.0, thin, none)
                };
                if ci > 0 {
                    for t in &res.tunnels {
                        let mx = (t.x0 + t.x1) * 0.5;
                        let my = (t.y0 + t.y1) * 0.5;
                        let known = base_tunnels
                            .iter()
                            .any(|(bx, by)| (bx - mx).abs() <= 0.02 && (by - my).abs() <= 0.02);
                        if known {
                            continue;
                        }
                        let rx = ((t.x1 - t.x0).abs() * 0.5).max(0.012);
                        let ry = ((t.y1 - t.y0).abs() * 0.5).max(0.012);
                        let (cover, thin, none) = ring_mix(mx, my, rx, ry);
                        a.new_tun_cover.push(cover);
                        a.new_tun_thin.push(thin);
                        a.new_tun_none.push(none);
                    }
                }
                if ci == 0 {
                    for t in &res.tunnels {
                        base_tunnels.push(((t.x0 + t.x1) * 0.5, (t.y0 + t.y1) * 0.5));
                        refs.push((
                            (t.x0 + t.x1) * 0.5,
                            (t.y0 + t.y1) * 0.5,
                            ((t.x1 - t.x0).abs() * 0.5).max(0.012),
                            ((t.y1 - t.y0).abs() * 0.5).max(0.012),
                        ));
                    }
                    for c in &res.chambers {
                        refs.push((c.cx, c.cy, c.rx.max(0.012), c.ry.max(0.012)));
                    }
                    if !refs.is_empty() {
                        let mut rng: u64 = 0x9E37_79B9_7F4A_7C15
                            ^ (w as u64)
                            ^ ((h as u64) << 21)
                            ^ (images as u64);
                        let mut next = || {
                            rng ^= rng << 13;
                            rng ^= rng >> 7;
                            rng ^= rng << 17;
                            ((rng >> 40) as f32) / (1u64 << 24) as f32
                        };
                        for _ in 0..200usize {
                            randoms.push((0.06 + next() * 0.88, 0.06 + next() * 0.88));
                        }
                    }
                }
                if !refs.is_empty() {
                    let ring = |cx: f32, cy: f32, rx: f32, ry: f32| -> f32 {
                        let blob = Blob {
                            cx,
                            cy,
                            rx,
                            ry,
                            ..Default::default()
                        };
                        super::super::cues::wall_ring_support_walls_only(&blob, &cues)
                    };
                    let ref_support: Vec<f32> = refs
                        .iter()
                        .map(|r| ring(r.0, r.1, r.2, r.3))
                        .collect();
                    let mut rand_support: Vec<f32> = Vec::new();
                    for (k, r) in randoms.iter().enumerate() {
                        let (rx, ry) = (refs[k % refs.len()].2, refs[k % refs.len()].3);
                        rand_support.push(ring(r.0, r.1, rx, ry));
                    }
                    for s in &ref_support {
                        for t in &rand_support {
                            if *s > *t + 1e-4 {
                                a.auc_win += 1;
                            } else if (*s - *t).abs() <= 1e-4 {
                                a.auc_tie += 1;
                            }
                            a.auc_n += 1;
                        }
                    }
                    a.rand_supported += rand_support.iter().filter(|s| **s > 0.0).count();
                    a.rand_total += rand_support.len();
                }
            }
        }

        let p50 = |v: &mut Vec<f32>| -> f32 {
            if v.is_empty() {
                return 0.0;
            }
            v.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
            v[(v.len() - 1) / 2]
        };
        println!("\n=== SIRT CUE BÜTÇESİ / TEMSİL ({} görüntü) ===", images);
        println!("hata: {failures}");
        let base_cues = agg[0].cues.max(1);
        let base_cov = 100.0 * agg[0].eligible_covered as f32 / agg[0].eligible.max(1) as f32;
        for (i, (label, _)) in cfg_list.iter().enumerate() {
            let a = &mut agg[i];
            let cov = 100.0 * a.eligible_covered as f32 / a.eligible.max(1) as f32;
            let p = p50(&mut a.ring_thick);
            println!(
                "\n{label}"
            );
            println!(
                "  cue {} (+{:.0}%) · sırt {} · temsil %{cov:.1} (mevcut %{base_cov:.1} → +{:.1} puan)",
                a.cues,
                100.0 * a.cues as f32 / base_cues as f32 - 100.0,
                a.ridge,
                cov - base_cov
            );
            println!(
                "  tünel {} · harita {} · oda/mezar/şaft {} · sırt yüzünden ayakta tünel {} · halkadaki sırt çizgisi kalınlığı p50 {p:.1} px",
                a.tunnels, a.maps, a.chambers, a.ridge_only_tunnels
            );
            println!(
                "  yeni sırt cue: ince çizgi {} · geniş bant {} · kenar bandı {}",
                a.new_thin, a.new_broad, a.new_border
            );
            let auc = if a.auc_n > 0 {
                (a.auc_win as f32 + 0.5 * a.auc_tie as f32) / a.auc_n as f32
            } else {
                0.0
            };
            println!(
                "  ayırt edicilik: yapı halkası vs rastgele AUC {auc:.2} · rastgele halkada destek>0 %{:.0}",
                100.0 * a.rand_supported as f32 / a.rand_total.max(1) as f32
            );
            if i > 0 && !a.new_tun_cover.is_empty() {
                let mut cov = a.new_tun_cover.clone();
                let mut thin = a.new_tun_thin.clone();
                let mut none = a.new_tun_none.clone();
                let sort_usize = |v: &mut Vec<usize>| -> usize {
                    v.sort_unstable();
                    v[v.len() / 2]
                };
                let c50 = p50(&mut cov);
                let t50 = sort_usize(&mut thin);
                let n50 = sort_usize(&mut none);
                let weak = a.new_tun_thin.iter().filter(|t| **t <= 2).count();
                println!(
                    "  YENİ tünel {} · halka kapsaması p50 %{:.0} · ince-çizgi vuruşu p50 {t50} · vuruşsuz p50 {n50} · ≤2 ince vuruş {weak}",
                    a.new_tun_cover.len(),
                    100.0 * c50
                );
            }
        }
    }

    /// ETİKETLİ SINAMA — arşivde operatör kararı YOK, etiket YERLEŞTİRİLEREK konur.
    ///
    /// Neden: `Votex/archive` (50 vaka) ve `VotexArtemis/archive` (50 vaka paketi)
    /// tarandı — **hiçbirinde `confirmed`/`rejected` kararı yok** (yalnız 48
    /// `reviewed` işareti, 0 not). `map_hints.json` etiket SAYILMAZ: o dosya
    /// `session_persist::save_work` → `hint_store::save_hints_for_map` ile analizin
    /// KENDİ ipuçlarını kaydeder (motoru kendi çıktısıyla sınamak olur).
    ///
    /// Bu yüzden etiket YAPISAL olarak konur: her gerçek haritaya bilinen iki yapı
    /// yerleştirilir — mavi dolgulu, 3 px beyaz duvar halkalı İNCE UZUN dikdörtgen
    /// (tünel) ve KARE (oda). Sonra her ayar (adım 110 · 220 · 300) hem TEMİZ hem
    /// YERLEŞTİRİLMİŞ haritada üretim yoluyla koşulur ve üç şey sayılır:
    ///   · yakalama (yerleştirilen tünel/oda bulundu mu, doğru sınıfta mı),
    ///   · yanlış sınıf (yerleştirilen yapı başka tür olarak mı çıktı),
    ///   · fazla üretim (yerleştirme toplam yapı sayısını kaç artırdı).
    ///
    /// Sınır: yapı sentetiktir — "sahadaki yapıyı buluyor mu" demez; "bilinen,
    /// duvarları ölçülebilir bir yapıyı kaçırıyor/fazla üretiyor mu" der.
    #[test]
    #[ignore = "etiket yerleştirilerek sınama (VOTEX_ARCHIVE_DIR gerekir)"]
    fn ridge_cue_tuning_against_planted_structures() {
        use super::super::extract_validated;
        use crate::preprocess::{
            clean_elic_screenshot, detect_wall_cues_with_ridge_tuning, soften_white_overlays,
            RidgeCueTuning,
        };
        use crate::surface::depth_range_for;
        use crate::surface::field::build_signed_field;
        use sha2::{Digest as _, Sha256};
        use std::path::Path;

        /// Yerleştirilen yapının gerçeği.
        struct Truth {
            kind: &'static str, // "tunnel" | "chamber"
            cx: f32,
            cy: f32,
        }
        #[derive(Default, Clone, Copy)]
        struct Score {
            planted_tunnel: usize,
            hit_tunnel: usize,
            planted_chamber: usize,
            hit_chamber: usize,
            wrong_class: usize,
            base_total: usize,
            planted_total: usize,
            /// Yerleştirilen çizginin cue ile temsili (sırt geçişi ölçüsü).
            line_cover: f32,
            line_n: usize,
        }

        let cfgs: Vec<(&str, RidgeCueTuning)> = vec![
            (
                "adım 110 (0.4.378)",
                RidgeCueTuning {
                    step_divisor: 110,
                    ..Default::default()
                },
            ),
            ("adım 220 (0.4.379)", RidgeCueTuning::default()),
            (
                "adım 300 (alınmadı)",
                RidgeCueTuning {
                    budget: 2000,
                    step_divisor: 300,
                    min_dist2: 0.0001,
                },
            ),
        ];
        let mut scores: Vec<Score> = vec![Score::default(); cfgs.len()];

        let dir = std::env::var("VOTEX_ARCHIVE_DIR")
            .expect("VOTEX_ARCHIVE_DIR gerekli (arşiv klasörü)");
        let mut entries: Vec<_> = std::fs::read_dir(Path::new(&dir))
            .expect("arşiv okunamadı")
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        entries.sort();
        let mut seen: std::collections::BTreeSet<String> = std::collections::BTreeSet::new();
        let mut images = 0usize;
        let mut failures = 0usize;

        for case in entries {
            let meta_raw = match std::fs::read_to_string(case.join("meta.json")) {
                Ok(v) => v,
                Err(_) => continue,
            };
            let meta: serde_json::Value = serde_json::from_str(&meta_raw).expect("meta bozuk");
            let source = ["jpg", "jpeg", "png"]
                .iter()
                .map(|ext| case.join(format!("source.{ext}")))
                .find(|p| p.exists());
            let Some(source) = source else { continue };
            let bytes = std::fs::read(&source).unwrap_or_default();
            let digest: String = Sha256::digest(&bytes)
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect();
            if !seen.insert(digest) {
                continue;
            }
            let Ok(img) = image::open(&source) else { continue };
            let rgba = img.to_rgba8();
            let Ok((cleaned, _crop)) = clean_elic_screenshot(&rgba) else {
                continue;
            };
            let (w, h) = (cleaned.width(), cleaned.height());
            if w < 64 || h < 64 {
                continue;
            }
            images += 1;

            let view_mode = meta
                .get("viewMode")
                .and_then(|v| v.as_str())
                .unwrap_or("top")
                .to_string();
            let target_kind = meta
                .get("targetKind")
                .and_then(|v| v.as_str())
                .unwrap_or("auto")
                .to_string();
            let min_confidence = meta
                .get("minConfidence")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.48) as f32;
            let soil_id = meta
                .get("soilProfile")
                .and_then(|v| v.as_str())
                .unwrap_or("off")
                .to_string();
            let soil = crate::soil_profile::resolve_params(&soil_id, true);

            // Yerleştirme yeri: haritanın orta bölgesinde, parlak/mavi içeriği en az
            // olan pencere (mevcut yapıyla çakışmasın). Deterministik.
            let lum = |p: [u8; 4]| -> f32 {
                0.2126 * p[0] as f32 + 0.7152 * p[1] as f32 + 0.0722 * p[2] as f32
            };
            let busy = |cx: f32, cy: f32, rw: u32, rh: u32| -> usize {
                let px = (cx * w as f32) as i32;
                let py = (cy * h as f32) as i32;
                let mut n = 0usize;
                for y in (py - rh as i32)..(py + rh as i32) {
                    for x in (px - rw as i32)..(px + rw as i32) {
                        if x < 0 || y < 0 || x >= w as i32 || y >= h as i32 {
                            continue;
                        }
                        let p = cleaned.get_pixel(x as u32, y as u32).0;
                        if lum(p) > 120.0 || (p[2] as i32 > p[0] as i32 + 25 && p[2] > 70) {
                            n += 1;
                        }
                    }
                }
                n
            };
            let mut best = (f32::MAX, 0.5f32, 0.5f32);
            for iy in 0..5 {
                for ix in 0..5 {
                    let cx = 0.22 + 0.14 * ix as f32;
                    let cy = 0.22 + 0.14 * iy as f32;
                    let b = busy(cx, cy, 70, 40);
                    if (b as f32) < best.0 {
                        best = (b as f32, cx, cy);
                    }
                }
            }
            let (t_cx, t_cy) = (best.1, best.2);
            // İkinci yer: birinciden uzak, yine sakin bir pencere.
            let mut best2 = (f32::MAX, t_cx + 0.12, t_cy + 0.12);
            for iy in 0..5 {
                for ix in 0..5 {
                    let cx = 0.22 + 0.14 * ix as f32;
                    let cy = 0.22 + 0.14 * iy as f32;
                    if (cx - t_cx).abs() < 0.2 && (cy - t_cy).abs() < 0.2 {
                        continue;
                    }
                    let b = busy(cx, cy, 55, 55);
                    if (b as f32) < best2.0 {
                        best2 = (b as f32, cx, cy);
                    }
                }
            }
            let (r_cx, r_cy) = (best2.1, best2.2);

            let mut planted_img = cleaned.clone();
            let plot = |im: &mut image::RgbaImage, cx: f32, cy: f32, hw: i32, hh: i32| {
                let px = (cx * w as f32) as i32;
                let py = (cy * h as f32) as i32;
                let mut put = |x: i32, y: i32, c: [u8; 4]| {
                    if x >= 0 && y >= 0 && x < w as i32 && y < h as i32 {
                        im.put_pixel(x as u32, y as u32, image::Rgba(c));
                    }
                };
                // Mavi dolgu = negatif/boşluk (motor void sınıflar).
                for y in (py - hh)..=(py + hh) {
                    for x in (px - hw)..=(px + hw) {
                        put(x, y, [18, 48, 190, 255]);
                    }
                }
                // 3 px beyaz duvar halkası (ölçülebilir çizgi → duvar kanıtı).
                for t in 0..3i32 {
                    for x in (px - hw - t)..=(px + hw + t) {
                        put(x, py - hh - t, [236, 232, 222, 255]);
                        put(x, py + hh + t, [236, 232, 222, 255]);
                    }
                    for y in (py - hh - t)..=(py + hh + t) {
                        put(px - hw - t, y, [236, 232, 222, 255]);
                        put(px + hw + t, y, [236, 232, 222, 255]);
                    }
                }
            };
            // TÜNEL: motorun gerçek kaynağı yeşil zemin üzerindeki İNCE BEYAZ çizgi
            // (`extract_green_line_segments` → `build_tunnel_from_green_line`).
            // ODA: mavi dolgu + beyaz duvar halkas.
            let line_y = (t_cy * h as f32) as i32;
            let line_x0 = ((t_cx - 0.075) * w as f32).max(0.0) as i32;
            let line_x1 = ((t_cx + 0.075) * w as f32).min(w as f32 - 1.0) as i32;
            // Açık yeşil-sarı şerit: `is_pale_on_green` (yeşil→açık geçiş) öğretisine
            // uyar — motorun tünel kaynağı tam olarak bu çizgi (ölçüldü: beyaz çizgi
            // green_line sayılmadığı için tünel üretmiyordu, 1/14).
            for y in (line_y - 1)..=(line_y + 2) {
                for x in line_x0..=line_x1 {
                    if x >= 0 && y >= 0 && x < w as i32 && y < h as i32 {
                        planted_img.put_pixel(x as u32, y as u32, image::Rgba([200, 205, 150, 255]));
                    }
                }
            }
            plot(&mut planted_img, r_cx, r_cy, (0.030 * w as f32).max(6.0) as i32, (0.045 * h as f32).max(6.0) as i32);
            let truth = [
                Truth {
                    kind: "tunnel",
                    cx: t_cx,
                    cy: t_cy,
                },
                Truth {
                    kind: "chamber",
                    cx: r_cx,
                    cy: r_cy,
                },
            ];

            let base_pre = cleaned.clone();
            let planted_pre = planted_img.clone();
            let mut cleaned_soft = cleaned.clone();
            let mut planted_soft = planted_img.clone();
            soften_white_overlays(&mut cleaned_soft);
            soften_white_overlays(&mut planted_soft);

            let grid = |im: &image::RgbaImage| {
                let max_grid = 192u32;
                let scale = (max_grid as f32 / im.width().max(im.height()) as f32).min(1.0);
                let gw = ((im.width() as f32 * scale).round() as u32).max(8);
                let gh = ((im.height() as f32 * scale).round() as u32).max(8);
                build_signed_field(im, gw, gh)
            };
            let (base_signed, _) = grid(&cleaned_soft);
            let (planted_signed, _) = grid(&planted_soft);
            let map_width_m = 24.0f32;
            let map_depth_m = map_width_m * (h as f32 / w.max(1) as f32);
            let depth_range_m = depth_range_for(&view_mode, &soil);
            let tuning = SurfaceAnalysisTuning {
                signal_ratio: 0.5,
                wall_support: 0.5,
            };
            let (gw, gh) = (
                ((w as f32 * (192.0f32 / w.max(h) as f32).min(1.0)).round() as u32).max(8),
                ((h as f32 * (192.0f32 / w.max(h) as f32).min(1.0)).round() as u32).max(8),
            );

            for (ci, (_label, cfg)) in cfgs.iter().enumerate() {
                let cues_base = detect_wall_cues_with_ridge_tuning(&base_pre, *cfg);
                let cues_planted = detect_wall_cues_with_ridge_tuning(&planted_pre, *cfg);
                let run = |signed: &[f32], cues: &[crate::preprocess::WallCue]| {
                    extract_validated(
                        signed,
                        gw,
                        gh,
                        map_width_m,
                        map_depth_m,
                        depth_range_m,
                        &view_mode,
                        min_confidence,
                        &target_kind,
                        cues,
                        &[],
                        false,
                        false,
                        tuning,
                    )
                };
                let (Ok(base), Ok(pl)) = (run(&base_signed, &cues_base), run(&planted_signed, &cues_planted)) else {
                    failures += 1;
                    continue;
                };
                let s = &mut scores[ci];
                s.base_total += base.tunnels.len() + base.chambers.len();
                s.planted_total += pl.tunnels.len() + pl.chambers.len();
                // Yerleştirilen çizginin cue ile temsili (sırt geçişinin ÖLÇTÜĞÜ).
                let mut covered = 0usize;
                let tol_px = 4.0f32;
                for k in 0..40usize {
                    let px = line_x0 as f32 + (line_x1 - line_x0) as f32 * (k as f32 / 39.0);
                    let py = line_y as f32 + 1.0;
                    let hit = cues_planted.iter().any(|c| {
                        let dx = c.x * (w - 1) as f32 - px;
                        let dy = c.y * (h - 1) as f32 - py;
                        dx * dx + dy * dy <= tol_px * tol_px
                    });
                    if hit {
                        covered += 1;
                    }
                }
                s.line_cover += covered as f32 / 40.0;
                s.line_n += 1;
                for t in truth.iter() {
                    let near = |cx: f32, cy: f32| -> bool {
                        (cx - t.cx).abs() <= 0.055 && (cy - t.cy).abs() <= 0.055
                    };
                    let as_tunnel = pl
                        .tunnels
                        .iter()
                        .any(|x| near((x.x0 + x.x1) * 0.5, (x.y0 + x.y1) * 0.5));
                    let as_chamber = pl.chambers.iter().any(|c| near(c.cx, c.cy));
                    let (ok, planted) = match t.kind {
                        "tunnel" => (as_tunnel, &mut s.planted_tunnel),
                        _ => (as_chamber, &mut s.planted_chamber),
                    };
                    *planted += 1;
                    let hit = match t.kind {
                        "tunnel" => &mut s.hit_tunnel,
                        _ => &mut s.hit_chamber,
                    };
                    if ok {
                        *hit += 1;
                    } else if as_tunnel || as_chamber {
                        s.wrong_class += 1;
                    }
                }
            }
        }

        println!("\n=== YERLEŞTİRİLMİŞ YAPI SINAMASI ({} görüntü · 2 yapı/görüntü) ===", images);
        println!("analiz hatası: {failures}");
        for (i, (label, _)) in cfgs.iter().enumerate() {
            let s = &scores[i];
            let inflate = s.planted_total as f32 - s.base_total as f32;
            println!("\n{label}");
            println!(
                "  tünel {}/{} · oda {}/{} · yanlış sınıf {}",
                s.hit_tunnel,
                s.planted_tunnel,
                s.hit_chamber,
                s.planted_chamber,
                s.wrong_class
            );
            println!(
                "  çizgi temsili %{:.0} · temiz toplam {} → yerleştirilmiş toplam {} (fark {:+.2}/görüntü)",
                100.0 * s.line_cover / s.line_n.max(1) as f32,
                s.base_total,
                s.planted_total,
                inflate / images.max(1) as f32
            );
        }
        println!(
            "\n  (2 yapı yerleştirildi: fark +2,0 = her yerleştirilen yakalanmış ve fazla üretim yok)"
        );
    }

    /// ETİKETLİ SINAMA — operatörün GERÇEK `confirmed`/`rejected` kararlarıyla.
    ///
    /// Etiket kaynağı: arşiv kaydının `surface.json`ındaki `structures.labels`
    /// (panel ✓/✗ düğmelerinin yazdığı kayıt — ayrı bir etiket deposu YOK).
    /// Her etiket, yapının ÖLÇÜLEN merkezine göre (`nx`/`ny`, ±0,02 normalize)
    /// en yakın yapıyla eşlenir; eşleşmeyen karar sayılır ve yazılır.
    ///
    /// Ölçü: sınıf başına ölçülmüş kanıtların (duvar desteği, yol desteği,
    /// sınıf marjı, SNR, simetri) onaylı ↔ reddedilmiş ayrışması (AUC).
    /// Karar `label_calibration::calibration_verdict`te TEK yerde: yetersiz
    /// etiket → ölçülemedi; AUC < 0,75 → eşik REDDEDİLİR (dosya yazılmaz).
    ///
    /// Koşum:
    /// ```text
    /// VOTEX_ARCHIVE_DIR=%APPDATA%/Votex/archive \
    ///   cargo test --manifest-path src-tauri/Cargo.toml --lib \
    ///   labeled_structure_decisions -- --ignored --nocapture
    /// ```
    #[test]
    #[ignore = "operatör etiketleri gerekir (VOTEX_ARCHIVE_DIR)"]
    fn labeled_structure_decisions_separate_measured_evidence() {
        use crate::structures::label_calibration::{
            calibration_verdict, CalibrationVerdict, LabeledSample, MIN_AUC, MIN_PER_CLASS,
        };
        use crate::surface::StructureLabel;
        use serde_json::Value;
        use std::collections::BTreeMap;
        use std::path::Path;

        const MATCH_TOLERANCE: f32 = 0.02;

        let dir = std::env::var("VOTEX_ARCHIVE_DIR")
            .expect("VOTEX_ARCHIVE_DIR gerekli (arşiv klasörü)");
        let root = Path::new(&dir);
        let mut entries: Vec<_> = std::fs::read_dir(root)
            .expect("arşiv okunamadı")
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        entries.sort();

        let mut labels_seen = 0usize;
        // `source` dolu etiketler = CSV dilim yapısı / füzyon tespiti. Bu
        // tespitler `surface.json` içinde SAKLANMAZ (yeniden analizde üretilir),
        // o yüzden ELIC yapı listesiyle eşlenemezler: ayrı sayılır, AUC'ye
        // GİRMEZ ve "yapı bulunamadı" diye yanlış raporlanmaz.
        let mut detection_labels = 0usize;
        let mut matched = 0usize;
        let mut unmatched: Vec<String> = Vec::new();
        let mut no_surface = 0usize;
        let mut samples: Vec<LabeledSample> = Vec::new();

        // Sayısal alan okuma: eksik/yanlış tip `None` döner (uydurma 0 yok).
        fn num(value: &Value, path: &[&str]) -> Option<f32> {
            let mut node = value;
            for key in path {
                node = node.get(key)?;
            }
            node.as_f64().map(|v| v as f32).filter(|v| v.is_finite())
        }

        for case in entries {
            let case_name = case
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            let raw = match std::fs::read_to_string(case.join("surface.json")) {
                Ok(raw) => raw,
                Err(_) => {
                    no_surface += 1;
                    continue;
                }
            };
            // ŞEMA TOLERANSLI: eski kayıtta yeni alanlar eksik olabilir; kayıt
            // tip olarak çözülemedi diye etiketli vaka ölçümden düşmez.
            let doc: Value = match serde_json::from_str(&raw) {
                Ok(doc) => doc,
                Err(err) => {
                    no_surface += 1;
                    println!("  okunamadı {case_name}: {err}");
                    continue;
                }
            };
            let Some(structures) = doc.get("structures") else {
                no_surface += 1;
                continue;
            };
            let labels: Vec<StructureLabel> = structures
                .get("labels")
                .cloned()
                .and_then(|value| serde_json::from_value(value).ok())
                .unwrap_or_default();
            if labels.is_empty() {
                continue;
            }
            let empty: Vec<Value> = Vec::new();
            let chambers = structures
                .get("chambers")
                .and_then(|v| v.as_array())
                .unwrap_or(&empty);
            let tunnels = structures
                .get("tunnels")
                .and_then(|v| v.as_array())
                .unwrap_or(&empty);
            let metals = structures
                .get("metals")
                .and_then(|v| v.as_array())
                .unwrap_or(&empty);

            for label in &labels {
                labels_seen += 1;
                let status = label.status.as_str();
                if status != "confirmed" && status != "rejected" {
                    unmatched.push(format!("{case_name}·{}: geçersiz durum", label.focus_id));
                    continue;
                }
                if !label.source.is_empty() {
                    detection_labels += 1;
                    continue;
                }
                let (Some(nx), Some(ny)) = (label.nx, label.ny) else {
                    unmatched.push(format!("{case_name}·{}: konum ölçülmemiş", label.focus_id));
                    continue;
                };
                let mut best: Option<(f32, BTreeMap<String, f32>)> = None;
                let mut consider = |dx: f32, dy: f32, features: BTreeMap<String, f32>| {
                    let d = dx.abs().max(dy.abs());
                    if d > MATCH_TOLERANCE {
                        return;
                    }
                    if best.as_ref().map(|(bd, _)| d < *bd).unwrap_or(true) {
                        best = Some((d, features));
                    }
                };
                let mut features = |node: &Value, extra: &[(&str, &[&str])]| -> BTreeMap<String, f32> {
                    let mut f = BTreeMap::new();
                    for (name, path) in [
                        ("wall_support", &["evidence", "wallSupport"][..]),
                        ("path_support", &["evidence", "pathSupport"][..]),
                        ("class_margin", &["evidence", "classMargin"][..]),
                    ]
                    .iter()
                    .copied()
                    .chain(extra.iter().copied())
                    {
                        if let Some(value) = num(node, path) {
                            f.insert(name.to_string(), value);
                        }
                    }
                    f
                };
                match label.kind.as_str() {
                    "chamber" => {
                        for c in chambers {
                            let (Some(cx), Some(cy)) = (num(c, &["cx"]), num(c, &["cy"])) else {
                                continue;
                            };
                            let f = features(
                                c,
                                &[
                                    ("snr", &["evidence", "snr"]),
                                    ("symmetry_index", &["geometry", "symmetryIndex"]),
                                ],
                            );
                            consider(cx - nx, cy - ny, f);
                        }
                    }
                    "tunnel" => {
                        for t in tunnels {
                            let (Some(x0), Some(x1), Some(y0), Some(y1)) = (
                                num(t, &["x0"]),
                                num(t, &["x1"]),
                                num(t, &["y0"]),
                                num(t, &["y1"]),
                            ) else {
                                continue;
                            };
                            // Tünel kimliği iki uçla verilir; merkez = uçların ortası
                            // (JS kaydı da aynı noktayı yazar — doğru parçasının tanımı).
                            let f = features(t, &[]);
                            consider((x0 + x1) * 0.5 - nx, (y0 + y1) * 0.5 - ny, f);
                        }
                    }
                    "metal" => {
                        for m in metals {
                            let (Some(cx), Some(cy)) = (num(m, &["cx"]), num(m, &["cy"])) else {
                                continue;
                            };
                            let f = features(m, &[("field_strength", &["fieldStrength"])]);
                            consider(cx - nx, cy - ny, f);
                        }
                    }
                    other => {
                        unmatched.push(format!("{case_name}·{}: bilinmeyen tür {other}", label.focus_id));
                        continue;
                    }
                }
                match best {
                    Some((_, features)) => {
                        matched += 1;
                        samples.push(LabeledSample {
                            kind: label.kind.clone(),
                            status: status.to_string(),
                            features,
                        });
                    }
                    None => unmatched.push(format!(
                        "{case_name}·{} ({}, {:.3}, {:.3}): yapı bulunamadı",
                        label.focus_id, label.kind, nx, ny
                    )),
                }
            }
        }

        let confirmed = samples.iter().filter(|s| s.status == "confirmed").count();
        let rejected = samples.iter().filter(|s| s.status == "rejected").count();
        println!("\n=== ETİKETLİ YAPI SINAMASI (operatör kararları) ===");
        println!("arşiv klasörü: {}", root.display());
        println!("surface.json yok/bozuk kayıt: {no_surface}");
        println!("etiket: {labels_seen} · eşleşen: {matched} · onaylı {confirmed} · reddedildi {rejected}");
        println!(
            "CSV/füzyon etiketi: {detection_labels} (arşivde tespit ölçümü yok — AUC'ye girmez; \
             kararlar `surface.json` → `structures.labels` içinde duruyor)"
        );
        for line in &unmatched {
            println!("  eşleşmedi: {line}");
        }

        match calibration_verdict(&samples) {
            CalibrationVerdict::Unmeasured(reason) => {
                println!("\n  ÖLÇÜLEMEDİ — {reason}");
                println!(
                    "  Eşik iddiası kurulmadı; her sınıfta {MIN_PER_CLASS}+ etiket gerekir."
                );
            }
            CalibrationVerdict::Refused(all) => {
                println!("\n  EŞİK REDDEDİLDİ (AUC < {MIN_AUC}) — hiçbir eşik dosyası yazılmaz:");
                for s in &all {
                    println!(
                        "  ⛔ {} · AUC {:.3} · onaylı {} · red {} → ayrışmıyor",
                        s.feature, s.auc, s.confirmed, s.rejected
                    );
                }
            }
            CalibrationVerdict::Proposal(passing) => {
                println!("\n  Eşiği geçen özellikler (öneri üretilebilir; bu denetim dosya YAZMAZ):");
                for s in &passing {
                    println!(
                        "  ✔ {} · AUC {:.3} · onaylı {} · red {}",
                        s.feature, s.auc, s.confirmed, s.rejected
                    );
                }
            }
        }
        println!(
            "\n  Sınır: AUC yalnız BU arşivdeki etiketli yapılarda ölçüldü; az örnekte \"ayrışıyor\" denmez."
        );
    }
}
