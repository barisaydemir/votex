//! Etiketli (operatör confirmed/rejected) ölçüm → eşik kararı — TEK karar yeri.
//!
//! Gerekçe: bu makinede yıllardır "doğrulanmış vaka" yoktu (0.4.380 ölçümü:
//! `operator.observations/targetChecks` 50 vaka paketinde 0 confirmed /
//! 0 rejected). Operatör kararı artık pakete yazıldığı için (bkz.
//! `archive::set_structure_labels`) eşik iddiası GERÇEK kararlarla sınanabilir.
//!
//! Kural (metal kalibrasyonuyla aynı, `scripts/metalCalibration.mjs`):
//! - İki sınıf da yeterli örnek taşımıyorsa **ölçülemedi** — eşik yazılmaz.
//! - Ayrışma (AUC) `MIN_AUC` altındaysa **reddedilir** — eşik dosyası YAZILMAZ.
//! - Yalnız `MIN_AUC` üstü ayrışma öneri üretir; yine de yazım çağıranın
//!   bilinçli kararıdır (bu modül dosya yazmaz).
//!
//! Saf modül: dosya/arşiv okumaz, DOM bilmez; örnekler dışarıdan verilir.

use std::collections::BTreeMap;

/// Eşik önerisi için gereken en düşük ayırt edicilik (AUC).
pub const MIN_AUC: f32 = 0.75;
/// Her sınıfta (confirmed / rejected) gereken en az örnek sayısı.
pub const MIN_PER_CLASS: usize = 4;

/// Etiketlenmiş tek yapının ölçülen kanıtları.
#[derive(Debug, Clone)]
pub struct LabeledSample {
    /// `chamber` | `tunnel` | `metal` | `water`
    pub kind: String,
    /// `confirmed` | `rejected`
    pub status: String,
    /// Ölçülen kanıtlar (duvar desteği, yol desteği, simetri…). Yalnız
    /// ölçülmüş alanlar eklenir; olmayan alan `NaN`/0 diye yazılmaz.
    pub features: BTreeMap<String, f32>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct FeatureSeparation {
    pub feature: String,
    pub auc: f32,
    pub confirmed: usize,
    pub rejected: usize,
}

/// Tek özellik için AUC — sıra tabanlı (eşit değerler yarım sayılır).
/// Boş sınıf varsa `None` (uydurma 0.5 yazma).
pub fn auc(confirmed: &[f32], rejected: &[f32]) -> Option<f32> {
    if confirmed.is_empty() || rejected.is_empty() {
        return None;
    }
    // Yüksek değer "onaylı" yönünde olmalı; ters yön de ayrışmadır ama
    // eşik önerisi anlamını yitirir, o yüzden ham AUC raporlanır.
    let mut wins = 0.0f64;
    for &c in confirmed {
        for &r in rejected {
            if !c.is_finite() || !r.is_finite() {
                continue;
            }
            if c > r {
                wins += 1.0;
            } else if (c - r).abs() <= f32::EPSILON {
                wins += 0.5;
            }
        }
    }
    let total = (confirmed.len() * rejected.len()) as f64;
    if total <= 0.0 {
        return None;
    }
    Some((wins / total) as f32)
}

/// Her özellik için iki sınıfın ayrışmasını ölçer (her tür için AYRI).
pub fn separations(samples: &[LabeledSample]) -> Vec<FeatureSeparation> {
    let mut out = Vec::new();
    let mut kinds: Vec<&str> = samples.iter().map(|s| s.kind.as_str()).collect();
    kinds.sort_unstable();
    kinds.dedup();
    for kind in kinds {
        let confirmed: Vec<&LabeledSample> = samples
            .iter()
            .filter(|s| s.kind == kind && s.status == "confirmed")
            .collect();
        let rejected: Vec<&LabeledSample> = samples
            .iter()
            .filter(|s| s.kind == kind && s.status == "rejected")
            .collect();
        if confirmed.len() < MIN_PER_CLASS || rejected.len() < MIN_PER_CLASS {
            continue;
        }
        let mut names: Vec<&str> = confirmed
            .iter()
            .flat_map(|s| s.features.keys().map(String::as_str))
            .collect();
        names.sort_unstable();
        names.dedup();
        for name in names {
            let c: Vec<f32> = confirmed
                .iter()
                .filter_map(|s| s.features.get(name).copied())
                .collect();
            let r: Vec<f32> = rejected
                .iter()
                .filter_map(|s| s.features.get(name).copied())
                .collect();
            if c.len() < MIN_PER_CLASS || r.len() < MIN_PER_CLASS {
                continue;
            }
            if let Some(auc) = auc(&c, &r) {
                out.push(FeatureSeparation {
                    feature: format!("{kind}.{name}"),
                    auc,
                    confirmed: c.len(),
                    rejected: r.len(),
                });
            }
        }
    }
    out
}

/// Etiketli sınamanın hükmü. Dosya yazımı YOK — karar burada, uygulama çağıranda.
#[derive(Debug, Clone, PartialEq)]
pub enum CalibrationVerdict {
    /// Yeterli etiket yok: eşik iddiası kurulamaz (sebep yazılır).
    Unmeasured(String),
    /// Ölçüm yapıldı ama hiçbir özellik eşiği geçmedi: eşik YAZILMAZ.
    Refused(Vec<FeatureSeparation>),
    /// Eşiği geçen özellikler: öneri üretilebilir (yazım çağıranın kararı).
    Proposal(Vec<FeatureSeparation>),
}

pub fn calibration_verdict(samples: &[LabeledSample]) -> CalibrationVerdict {
    let confirmed = samples.iter().filter(|s| s.status == "confirmed").count();
    let rejected = samples.iter().filter(|s| s.status == "rejected").count();
    if confirmed < MIN_PER_CLASS || rejected < MIN_PER_CLASS {
        return CalibrationVerdict::Unmeasured(format!(
            "yeterli etiket yok: {confirmed} onaylı · {rejected} reddedildi (her sınıfta en az {MIN_PER_CLASS})"
        ));
    }
    let all = separations(samples);
    if all.is_empty() {
        return CalibrationVerdict::Unmeasured(
            "hiçbir türde iki sınıfı da taşıyan ölçülmüş özellik yok".into(),
        );
    }
    let passing: Vec<FeatureSeparation> = all
        .iter()
        .filter(|s| s.auc >= MIN_AUC)
        .cloned()
        .collect();
    if passing.is_empty() {
        return CalibrationVerdict::Refused(all);
    }
    CalibrationVerdict::Proposal(passing)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(kind: &str, status: &str, wall: f32, path: f32) -> LabeledSample {
        let mut features = BTreeMap::new();
        features.insert("wall_support".to_string(), wall);
        features.insert("path_support".to_string(), path);
        LabeledSample {
            kind: kind.into(),
            status: status.into(),
            features,
        }
    }

    #[test]
    fn auc_separates_known_distributions() {
        // Tam ayrışma → 1.0; ters ayrışma → 0.0; eşit kümeler → 0.5.
        assert_eq!(auc(&[3.0, 4.0], &[1.0, 2.0]), Some(1.0));
        assert_eq!(auc(&[1.0, 2.0], &[3.0, 4.0]), Some(0.0));
        assert_eq!(auc(&[2.0], &[2.0]), Some(0.5));
        // Boş sınıf uydurma değer üretmez.
        assert_eq!(auc(&[], &[1.0]), None);
        assert_eq!(auc(&[1.0], &[]), None);
    }

    #[test]
    fn auc_counts_ties_as_half() {
        // 2x2 karşılaştırma: (2,2)=0.5 · (2,1)=1 · (1,2)=0 · (1,1)=0.5 → 2.0/4
        assert_eq!(auc(&[1.0, 2.0], &[1.0, 2.0]), Some(0.5));
    }

    #[test]
    fn insufficient_labels_are_unmeasured_not_a_verdict() {
        let samples = vec![
            sample("chamber", "confirmed", 0.4, 0.1),
            sample("chamber", "rejected", 0.1, 0.0),
        ];
        match calibration_verdict(&samples) {
            CalibrationVerdict::Unmeasured(reason) => {
                assert!(reason.contains("yeterli etiket yok"), "{reason}");
            }
            other => panic!("ölçülemedi beklenir: {other:?}"),
        }
        assert!(separations(&samples).is_empty(), "az örnekte ayrışma üretilmez");
    }

    #[test]
    fn overlapping_evidence_refuses_threshold() {
        // Duvar desteği iki sınıfta aynı → AUC 0.5 < 0.75; eşik yazılmaz.
        let samples: Vec<LabeledSample> = (0..6)
            .map(|i| sample("tunnel", "confirmed", 0.2 + i as f32 * 0.01, 0.5))
            .chain((0..6).map(|i| sample("tunnel", "rejected", 0.2 + i as f32 * 0.01, 0.5)))
            .collect();
        match calibration_verdict(&samples) {
            CalibrationVerdict::Refused(all) => {
                assert!(all.iter().all(|s| s.auc < MIN_AUC), "{all:?}");
                assert_eq!(all.len(), 2, "iki özellik de ölçüldü");
            }
            other => panic!("red beklenir: {other:?}"),
        }
    }

    #[test]
    fn separating_evidence_proposes_threshold() {
        let samples: Vec<LabeledSample> = [
            (0.55, 0.60), (0.62, 0.70), (0.70, 0.80), (0.74, 0.90), (0.66, 0.75),
        ]
        .iter()
        .map(|(w, p)| sample("chamber", "confirmed", *w, *p))
        .chain(
            [(0.10, 0.05), (0.15, 0.10), (0.20, 0.15), (0.12, 0.08), (0.18, 0.12)]
                .iter()
                .map(|(w, p)| sample("chamber", "rejected", *w, *p)),
        )
        .collect();
        match calibration_verdict(&samples) {
            CalibrationVerdict::Proposal(passing) => {
                assert!(!passing.is_empty());
                assert!(passing.iter().all(|s| s.auc >= MIN_AUC));
            }
            other => panic!("öneri beklenir: {other:?}"),
        }
    }

    #[test]
    fn classes_are_measured_per_kind() {
        // 4 onaylı oda + 4 red oda (ayrışır) ve tek tünel → yalnız oda ölçülür.
        let mut samples: Vec<LabeledSample> = (0..4)
            .map(|i| sample("chamber", "confirmed", 0.6 + i as f32 * 0.01, 0.6))
            .chain((0..4).map(|i| sample("chamber", "rejected", 0.1 + i as f32 * 0.01, 0.1)))
            .collect();
        samples.push(sample("tunnel", "confirmed", 0.9, 0.9));
        let all = separations(&samples);
        assert!(!all.is_empty());
        assert!(all.iter().all(|s| s.feature.starts_with("chamber.")), "{all:?}");
    }
}
