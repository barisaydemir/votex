//! DTA başlat / ayar komutları.

use crate::app_settings::{self, AppSettings, AutoLaunchOutcome};
use crate::commands::AppState;
use serde::Serialize;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchResult {
    pub ok: bool,
    pub message: String,
    pub path: String,
    #[serde(default)]
    pub skipped: bool,
    #[serde(default)]
    pub reason: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InterpretResult {
    pub ok: bool,
    pub message: String,
    pub via: String,
}

#[tauri::command]
pub fn get_app_settings() -> AppSettings {
    app_settings::load_settings()
}

#[tauri::command]
pub fn set_dta_launch_path(path: String) -> Result<AppSettings, String> {
    let resolved = app_settings::resolve_launch_path(&path)?;
    let mut s = app_settings::load_settings();
    s.dta_launch_path = resolved.to_string_lossy().into_owned();
    if let Some(stripped) = s.dta_launch_path.strip_prefix(r"\\?\") {
        s.dta_launch_path = stripped.to_string();
    }
    app_settings::save_settings(&s)?;
    Ok(s)
}

#[tauri::command]
pub fn set_auto_launch_dta(enabled: bool) -> Result<AppSettings, String> {
    let mut s = app_settings::load_settings();
    s.auto_launch_dta = enabled;
    app_settings::save_settings(&s)?;
    Ok(s)
}

#[tauri::command]
pub fn set_soil_profile(profile: String) -> Result<AppSettings, String> {
    let id = crate::soil_profile::profile_id_str(crate::soil_profile::normalize_profile(&profile));
    let mut s = app_settings::load_settings();
    s.soil_profile = id.into();
    app_settings::save_settings(&s)?;
    Ok(s)
}

#[tauri::command]
pub fn set_soil_correction_enabled(enabled: bool) -> Result<AppSettings, String> {
    let mut s = app_settings::load_settings();
    s.soil_correction_enabled = enabled;
    app_settings::save_settings(&s)?;
    Ok(s)
}

/// 3D ipucu topları görünürlüğünü kaydet (uygulama yeniden başlasa da hatırlanır).
#[tauri::command]
pub fn set_hints_3d_visible(enabled: bool) -> Result<AppSettings, String> {
    let mut s = app_settings::load_settings();
    s.hints_3d_visible = enabled;
    app_settings::save_settings(&s)?;
    Ok(s)
}

/// Harita okuma scalası — GÖRÜNTÜ sekmesi en/boy metre girdisi. 0 = otomatik.
/// `image_base64` verilirse bu harita için de son kullanılan ölçek olarak hatırlanır.
#[tauri::command]
pub fn set_map_scale(
    width_m: f32,
    depth_m: f32,
    image_base64: Option<String>,
) -> Result<AppSettings, String> {
    fn clean(v: f32) -> f32 {
        if v.is_finite() && v > 0.0 {
            v.clamp(0.1, 100_000.0)
        } else {
            0.0
        }
    }
    let mut s = app_settings::load_settings();
    s.map_scale_width_m = clean(width_m);
    s.map_scale_depth_m = clean(depth_m);
    if let Some(b64) = image_base64.filter(|b| !b.trim().is_empty()) {
        if let Ok(key) = crate::hint_store::map_fingerprint(&b64) {
            if s.map_scale_width_m > 0.0 || s.map_scale_depth_m > 0.0 {
                let (w, d) = (s.map_scale_width_m, s.map_scale_depth_m);
                app_settings::remember_map_scale(&mut s, &key, w, d);
            } else {
                app_settings::forget_map_scale(&mut s, &key);
            }
        }
    }
    app_settings::save_settings(&s)?;
    Ok(s)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MapScaleSuggestion {
    pub width_m: f32,
    pub depth_m: f32,
}

/// Harita için son kullanılan en/boy ölçeğini öner (kayıt yoksa 0/0).
#[tauri::command]
pub fn suggest_map_scale(image_base64: String) -> Result<MapScaleSuggestion, String> {
    let key = crate::hint_store::map_fingerprint(&image_base64)?;
    let s = app_settings::load_settings();
    let (width_m, depth_m) = app_settings::lookup_map_scale(&s, &key).unwrap_or((0.0, 0.0));
    Ok(MapScaleSuggestion { width_m, depth_m })
}

/// Legacy JSON derinlik proxy çarpanlarını kaydet (Parametre çekmecesi).
#[tauri::command]
pub fn set_legacy_depth_params(
    sensor_height_m: Option<f32>,
    bipolar_sep_factor: Option<f32>,
    dipole_blend: Option<f32>,
) -> Result<AppSettings, String> {
    let mut s = app_settings::load_settings();
    let mut p = s.legacy_depth_params;
    if let Some(v) = sensor_height_m {
        if !v.is_finite() {
            return Err("Cihaz–yüzey yüksekliği sayı olmalıdır".into());
        }
        p.sensor_height_m = v;
    }
    if let Some(v) = bipolar_sep_factor {
        if !v.is_finite() {
            return Err("Bipolar çarpan sayı olmalıdır".into());
        }
        p.bipolar_sep_factor = v;
    }
    if let Some(v) = dipole_blend {
        if !v.is_finite() {
            return Err("Dipol karışım sayı olmalıdır".into());
        }
        p.dipole_blend = v;
    }
    s.legacy_depth_params = p.clamped();
    app_settings::save_settings(&s)?;
    Ok(s)
}

/// DTA penceresini tray'e küçült / geri getir isteği (panel → köprü → DTA poller).
#[tauri::command]
pub fn request_dta_window(
    state: tauri::State<'_, AppState>,
    ring: tauri::State<'_, crate::dta_chat::ChatRing>,
    action: String,
) -> Result<serde_json::Value, String> {
    let action = match action.as_str() {
        "hide" => "hide",
        "restore" => "restore",
        _ => return Err("action 'hide' veya 'restore' olmalı".to_string()),
    };
    let id = ring.push_window_request(action);
    state
        .dta_window_hidden
        .store(action == "hide", std::sync::atomic::Ordering::Relaxed);
    Ok(serde_json::json!({
        "ok": true,
        "action": action,
        "lastId": id,
    }))
}

/// DTA paneli otomatik katlanma süresi (saniye). 0 = hiç katlama.
#[tauri::command]
pub fn set_dta_panel_auto_collapse(secs: u32) -> Result<AppSettings, String> {
    if secs > 3600 {
        return Err("Katlanma süresi en fazla 3600 saniye olabilir".into());
    }
    let mut s = app_settings::load_settings();
    s.dta_panel_auto_collapse_secs = secs;
    app_settings::save_settings(&s)?;
    Ok(s)
}

/// Kalibrasyon defteri notlarını kaydet (en fazla 20).
#[tauri::command]
pub fn set_legacy_depth_calib_notes(
    notes: Vec<crate::legacy_mag_json::LegacyDepthCalibNote>,
) -> Result<AppSettings, String> {
    let mut s = app_settings::load_settings();
    let mut cleaned = Vec::new();
    for note in notes.into_iter().take(20) {
        if !note.label_depth_m.is_finite() || note.label_depth_m <= 0.0 || note.label_depth_m > 20.0 {
            continue;
        }
        let params = crate::legacy_mag_json::LegacyDepthParams {
            sensor_height_m: note.sensor_height_m,
            bipolar_sep_factor: note.bipolar_sep_factor,
            dipole_blend: note.dipole_blend,
        }
        .clamped();
        cleaned.push(crate::legacy_mag_json::LegacyDepthCalibNote {
            label_depth_m: note.label_depth_m.clamp(0.1, 20.0),
            file_name: note.file_name.chars().take(120).collect(),
            sensor_height_m: params.sensor_height_m,
            bipolar_sep_factor: params.bipolar_sep_factor,
            dipole_blend: params.dipole_blend,
            saved_at: note.saved_at.chars().take(40).collect(),
        });
    }
    s.legacy_depth_calib_notes = cleaned;
    app_settings::save_settings(&s)?;
    Ok(s)
}

/// Saha inceleme oturumlarını kaydet (fingerprint anahtarlı; en fazla 40 dosya).
#[tauri::command]
pub fn set_legacy_field_sessions(
    sessions: std::collections::HashMap<String, crate::legacy_mag_json::LegacyFieldSession>,
) -> Result<AppSettings, String> {
    let mut s = app_settings::load_settings();
    let mut cleaned: Vec<(String, crate::legacy_mag_json::LegacyFieldSession)> = Vec::new();
    for (key, session) in sessions.into_iter() {
        let key = key.trim().chars().take(120).collect::<String>();
        if key.is_empty() {
            continue;
        }
        let mut session = session;
        session.key = key.clone();
        session.updated_at = session.updated_at.chars().take(40).collect();
        session.reviewed_targets.truncate(500);
        session.report_targets.truncate(500);
        cleaned.push((key, session));
    }
    // Settings şişmesin: en güncel 40 oturumu koru.
    cleaned.sort_by(|a, b| b.1.updated_at.cmp(&a.1.updated_at));
    cleaned.truncate(40);
    s.legacy_field_sessions = cleaned.into_iter().collect();
    app_settings::save_settings(&s)?;
    Ok(s)
}

/// Doğrulanmış hedeflerden öğrenilen eşik modelini kaydet/güncelle (null = sıfırla).
/// Model frontend'de (legacyThresholdLearning.js) üretilir; Rust yalnız kalıcı tutar
/// ve boyutunu sınırlar — tek doğruluk kaynağı frontend'de kalır.
#[tauri::command]
pub fn set_legacy_learned_thresholds(
    learned: Option<serde_json::Value>,
) -> Result<AppSettings, String> {
    let mut s = app_settings::load_settings();
    match learned {
        None => s.legacy_learned_thresholds = None,
        Some(value) => {
            // Kaba şema doğrulaması: beklenen alanlar sayısal olmalı.
            let obj = value
                .as_object()
                .ok_or_else(|| "Öğrenilmiş eşik modeli nesne olmalıdır".to_string())?;
            for field in ["confidenceStrong", "sigmaStrong"] {
                let v = obj
                    .get(field)
                    .and_then(|v| v.as_f64())
                    .ok_or_else(|| format!("{field} sayısal olmalıdır"))?;
                if !v.is_finite() {
                    return Err(format!("{field} sonlu bir sayı olmalıdır"));
                }
            }
            // Serileştirilmiş model küçüktür; yine de settings şişmesini engelle.
            let raw = serde_json::to_string(&value).map_err(|e| e.to_string())?;
            if raw.len() > 64 * 1024 {
                return Err("Öğrenilmiş eşik modeli çok büyük".into());
            }
            s.legacy_learned_thresholds = Some(value);
        }
    }
    app_settings::save_settings(&s)?;
    Ok(s)
}

/// CSV filtre tercihlerini toplu olarak kaydet (yeniden başlasa da hatırlanır).
#[tauri::command]
pub fn set_csv_filter_prefs(
    pool_size: Option<u32>,
    sigma: Option<f64>,
    fit: Option<u32>,
    auto_box: Option<bool>,
    point_size: Option<f64>,
    slice_count: Option<u32>,
    threshold: Option<f64>,
    min_strength: Option<f64>,
    grid_res: Option<u32>,
    underground_only: Option<bool>,
) -> Result<AppSettings, String> {
    let mut s = app_settings::load_settings();
    if let Some(v) = pool_size      { s.csv_pool_size = v; }
    if let Some(v) = sigma          { s.csv_sigma = v.clamp(1.0, 4.0); }
    if let Some(v) = fit            { s.csv_fit = v.clamp(50, 100); }
    if let Some(v) = auto_box       { s.csv_auto_box = v; }
    if let Some(v) = point_size     { s.csv_point_size = v.clamp(0.05, 1.0); }
    if let Some(v) = slice_count    { s.csv_slice_count = v.clamp(1, 16); }
    if let Some(v) = threshold      { s.csv_threshold = v.clamp(0.3, 2.0); }
    if let Some(v) = min_strength   { s.csv_min_strength = v.clamp(0.05, 1.0); }
    if let Some(v) = grid_res       { s.csv_grid_res = v.clamp(8, 64); }
    if let Some(v) = underground_only { s.csv_underground_only = v; }
    app_settings::save_settings(&s)?;
    Ok(s)
}

#[tauri::command]
pub fn set_structures_through_red(
    state: tauri::State<'_, crate::commands::AppState>,
    enabled: bool,
) -> Result<SetStructuresThroughRedResult, String> {
    let mut s = app_settings::load_settings();
    s.structures_through_red = enabled;
    app_settings::save_settings(&s)?;

    let session = state
        .last_session
        .lock()
        .map_err(|e| e.to_string())?
        .clone();

    let (rebuilt, surface, message) = if let Some(session) = session {
        let hints = state
            .dta_hints
            .lock()
            .map(|h| h.clone())
            .unwrap_or_default();
        let img = crate::commands::decode_image_bytes(&session.image_base64)?;
        let soil = crate::soil_profile::resolve_params(
            session.soil_profile.as_str(),
            s.soil_correction_enabled,
        );
        let surface = crate::surface::colormap_to_surface_with_tuning(
            &img,
            session.lut_strip_px,
            192,
            session.file_name.clone(),
            &session.view_mode,
            session.min_confidence,
            &session.target_kind,
            &hints,
            &soil,
            false,
            false,
            crate::surface::SurfaceAnalysisTuning {
                ..Default::default()
            },
        )?;
        let _ = crate::session_persist::save_work(Some(&session), &hints, Some(&surface));
        let msg = if enabled {
            "Kırmızı yapıya engel değil · analiz yenilendi".into()
        } else {
            "Legacy path · kırmızı kesici · analiz yenilendi".into()
        };
        (true, Some(surface), msg)
    } else {
        let msg = if enabled {
            "Kırmızı yapıya engel değil (yeniden Analizi Başlat)".into()
        } else {
            "Legacy: kırmızı path kesebilir (yeniden Analizi Başlat)".into()
        };
        (false, None, msg)
    };

    Ok(SetStructuresThroughRedResult {
        settings: s,
        rebuilt,
        surface,
        message,
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetStructuresThroughRedResult {
    pub settings: AppSettings,
    pub rebuilt: bool,
    pub surface: Option<crate::surface::Surface3D>,
    pub message: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeepScanResult {
    pub ok: bool,
    pub surface: Option<crate::surface::Surface3D>,
    pub message: String,
}

/// Derin yapı analizi: son oturumu daha gevşek eşiklerle yeniden tarar,
/// ilk geçişte silinen/kaçan yapıları da çizer. Sonuç geri alınabilir
/// (arayüz temel yüzeyi saklar; "Geri Al" onu geri yükler).
#[tauri::command]
pub fn deep_structure_scan(
    state: tauri::State<'_, crate::commands::AppState>,
) -> Result<DeepScanResult, String> {
    let session = state
        .last_session
        .lock()
        .map_err(|e| e.to_string())?
        .clone();

    let Some(session) = session else {
        return Ok(DeepScanResult {
            ok: false,
            surface: None,
            message: "Önce bir harita analiz edin (aktif oturum yok)".into(),
        });
    };

    let settings = app_settings::load_settings();
    let hints = state
        .dta_hints
        .lock()
        .map(|h| h.clone())
        .unwrap_or_default();
    let img = crate::commands::decode_image_bytes(&session.image_base64)?;
    let soil = crate::soil_profile::resolve_params(
        session.soil_profile.as_str(),
        settings.soil_correction_enabled,
    );
    let surface = crate::surface::colormap_to_surface_with_tuning(
        &img,
        session.lut_strip_px,
        192,
        session.file_name.clone(),
        &session.view_mode,
        session.min_confidence,
        &session.target_kind,
        &hints,
        &soil,
        true,
        false,
        crate::surface::SurfaceAnalysisTuning {
            ..Default::default()
        },
    )?;
    let s = surface.structures.clone();
    let found = s.chambers.len() + s.tunnels.len() + s.metals.len();
    Ok(DeepScanResult {
        ok: true,
        surface: Some(surface),
        message: format!("Derin analiz · {found} yapı çizildi (geri alınabilir)"),
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StagedScanResult {
    pub ok: bool,
    pub surface: Option<crate::surface::Surface3D>,
    pub message: String,
    pub tier1: u32,
    pub tier2: u32,
}

/// Kademeli Derinlik: son oturumu `staged=true` ile yeniden tarar. Tier-0
/// (güçlü sinyal) çıktısı aynı kalır; zayıf/derin artık sinyaller fizik temelli
/// (1/r^n) daha derin katmanlara (tier>=1) yerleştirilir. Geri alınabilir
/// (arayüz temel yüzeyi saklar; "Geri Al" onu geri yükler).
#[tauri::command]
pub fn staged_depth_scan(
    state: tauri::State<'_, crate::commands::AppState>,
) -> Result<StagedScanResult, String> {
    let session = state
        .last_session
        .lock()
        .map_err(|e| e.to_string())?
        .clone();

    let Some(session) = session else {
        return Ok(StagedScanResult {
            ok: false,
            surface: None,
            message: "Önce bir harita analiz edin (aktif oturum yok)".into(),
            tier1: 0,
            tier2: 0,
        });
    };

    let settings = app_settings::load_settings();
    let hints = state
        .dta_hints
        .lock()
        .map(|h| h.clone())
        .unwrap_or_default();
    let img = crate::commands::decode_image_bytes(&session.image_base64)?;
    let soil = crate::soil_profile::resolve_params(
        session.soil_profile.as_str(),
        settings.soil_correction_enabled,
    );
    let surface = crate::surface::colormap_to_surface_with_tuning(
        &img,
        session.lut_strip_px,
        192,
        session.file_name.clone(),
        &session.view_mode,
        session.min_confidence,
        &session.target_kind,
        &hints,
        &soil,
        false,
        true,
        crate::surface::SurfaceAnalysisTuning {
            ..Default::default()
        },
    )?;
    let s = &surface.structures;
    let tier1 = s.chambers.iter().filter(|c| c.tier == 1).count()
        + s.tunnels.iter().filter(|t| t.tier == 1).count();
    let tier2 = s.chambers.iter().filter(|c| c.tier >= 2).count()
        + s.tunnels.iter().filter(|t| t.tier >= 2).count();
    let total_deep = tier1 + tier2;
    let message = if total_deep == 0 {
        "Kademeli derinlik · derin aday bulunamadı".into()
    } else {
        format!("Kademeli derinlik · T1 {tier1}, T2 {tier2} olası derin yapı (geri alınabilir)")
    };
    Ok(StagedScanResult {
        ok: true,
        surface: Some(surface),
        message,
        tier1: tier1 as u32,
        tier2: tier2 as u32,
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WaterScanResult {
    pub ok: bool,
    pub surface: Option<crate::surface::Surface3D>,
    pub message: String,
    pub water_count: u32,
}

/// Su overlay (alias). Tier-0 oda/tunel/metal ayni kalir; yalniz `waters`.
#[tauri::command]
pub fn water_yellow_scan(
    state: tauri::State<'_, crate::commands::AppState>,
) -> Result<WaterScanResult, String> {
    water_blue_scan(state)
}

/// Mavi/lacivert/mor negatif + şekil (damar/dağınık) → olası su.
/// Kompakt kutu yapı boşluğu sayılır (red). Kırmızı/sarı komşu = mineral halo.
/// Signed-field / metal pipeline değişmez. Geri alınabilir.
#[tauri::command]
pub fn water_blue_scan(
    state: tauri::State<'_, crate::commands::AppState>,
) -> Result<WaterScanResult, String> {
    let session = state
        .last_session
        .lock()
        .map_err(|e| e.to_string())?
        .clone();

    let Some(session) = session else {
        return Ok(WaterScanResult {
            ok: false,
            surface: None,
            message: "Önce bir harita analiz edin (aktif oturum yok)".into(),
            water_count: 0,
        });
    };

    let settings = app_settings::load_settings();
    let hints = state
        .dta_hints
        .lock()
        .map(|h| h.clone())
        .unwrap_or_default();
    let img = crate::commands::decode_image_bytes(&session.image_base64)?;
    let soil = crate::soil_profile::resolve_params(
        session.soil_profile.as_str(),
        settings.soil_correction_enabled,
    );
    let mut surface = crate::surface::colormap_to_surface_with_tuning(
        &img,
        session.lut_strip_px,
        192,
        session.file_name.clone(),
        &session.view_mode,
        session.min_confidence,
        &session.target_kind,
        &hints,
        &soil,
        false,
        false,
        crate::surface::SurfaceAnalysisTuning {
            ..Default::default()
        },
    )?;
    let waters = crate::structures::extract_blue_waters(
        &surface.colors,
        surface.grid_w,
        surface.grid_h,
        if surface.metric_scale_calibrated { surface.map_width_m } else { surface.render_width_units },
        if surface.metric_scale_calibrated { surface.map_depth_m } else { surface.render_depth_units },
        surface.render_depth_units_range,
        &surface.structures.chambers,
        &surface.structures.tunnels,
        &surface.structures.metals,
    );
    let n = waters.len() as u32;
    surface.structures.waters = waters;
    let message = if n == 0 {
        "Su tespiti · damar/dağınık mavi-mor adayı yok (şekil filtresi)".into()
    } else {
        format!("Su tespiti · {n} olası su (mavi/mor · şekil · geri alınabilir)")
    };
    Ok(WaterScanResult {
        ok: true,
        surface: Some(surface),
        message,
        water_count: n,
    })
}

#[tauri::command]
pub fn pick_dta_launch_path() -> Result<Option<AppSettings>, String> {
    let path = rfd::FileDialog::new()
        .set_title("DTA başlatıcı seç (launcher.py)")
        .add_filter("DTA launcher", &["py", "bat", "cmd", "vbs", "exe"])
        .add_filter("Tüm dosyalar", &["*"])
        .set_directory(r"C:\surface-z\Surface-z")
        .pick_file();

    let Some(path) = path else {
        return Ok(None);
    };
    let resolved = app_settings::resolve_launch_path(&path.to_string_lossy())?;
    let mut s = app_settings::load_settings();
    s.dta_launch_path = resolved.to_string_lossy().into_owned();
    if let Some(stripped) = s.dta_launch_path.strip_prefix(r"\\?\") {
        s.dta_launch_path = stripped.to_string();
    }
    app_settings::save_settings(&s)?;
    Ok(Some(s))
}

#[tauri::command]
pub fn launch_dta() -> Result<LaunchResult, String> {
    // Manuel: force — ayar kapalı olsa da aç; zaten açıksa atla
    let out = app_settings::try_launch_dta(true)?;
    let s = app_settings::load_settings();
    Ok(LaunchResult {
        ok: out.ok,
        message: out.message,
        path: s.dta_launch_path,
        skipped: out.skipped,
        reason: out.reason,
    })
}

/// DTA Live açıksa kuyruğa yazar; ayrıca DTA Python ile yorum dener.
///
/// `view_context` — arayüz belleği dökümü (görünümün NEDENİ): çağıran yüzey
/// (`ui/ui/dtaLink.js`) metni tek üreticiden (`uiMemoryControl`) alır; Rust
/// yalnız taşır (üretmez) ve boşsa alanı hiç yazmaz.
#[tauri::command]
pub fn interpret_votex_screen(view_context: Option<String>) -> Result<InterpretResult, String> {
    let (ok, via, message) = app_settings::request_votex_interpret(view_context.as_deref())?;
    Ok(InterpretResult { ok, via, message })
}

/// VOTEX panelinden DTA'ya mesaj gönderir (outbox'a yazar; DTA poller çeker).
#[tauri::command]
pub fn send_dta_panel_message(
    ring: tauri::State<'_, crate::dta_chat::ChatRing>,
    text: String,
    device_profile: Option<String>,
    device_context: Option<serde_json::Value>,
) -> Result<crate::dta_chat::ChatPostResponse, String> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err("Mesaj boş olamaz".to_string());
    }
    let id = ring.push_outbox(trimmed, device_profile.as_deref(), device_context)?;
    let pending = ring.pending();
    Ok(crate::dta_chat::ChatPostResponse {
        ok: true,
        accepted: 1,
        last_id: id,
        pending,
    })
}

/// CANLI 3D panel durumunu köprü belleğine yazar (DTA `GET /live/state`).
///
/// Şema ve boyut kapısı TEK yerde: HTTP yolu ile Tauri komutu aynı depoyu
/// kullanır; ikinci bir doğrulama kopyası yazılmaz.
pub(crate) fn store_live_state(
    state: &AppState,
    payload: serde_json::Value,
) -> Result<usize, String> {
    if !payload.is_object() {
        return Err("CANLI 3D durumu nesne olmalı".into());
    }
    if payload.get("schema").and_then(serde_json::Value::as_str) != Some("votex_live_state") {
        return Err("Geçersiz CANLI 3D durum şeması".into());
    }
    let bytes = serde_json::to_vec(&payload)
        .map_err(|error| error.to_string())?
        .len();
    if bytes > 32 * 1024 {
        return Err("CANLI 3D durumu 32 KiB sınırını aşıyor".into());
    }
    let mut slot = state.live_state.lock().map_err(|e| e.to_string())?;
    *slot = Some(payload);
    Ok(bytes)
}

/// DTA'dan çekim raporu ister — doğrudan `report` eylemi, model araç seçmez.
#[tauri::command]
pub fn request_dta_report(
    ring: tauri::State<'_, crate::dta_chat::ChatRing>,
) -> Result<u64, String> {
    Ok(ring.push_report_request())
}

/// CANLI 3D panel durumunu yayınlar (VOTEX → köprü belleği).
#[tauri::command]
pub fn publish_live_state(
    state: tauri::State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let bytes = store_live_state(&state, payload)?;
    Ok(serde_json::json!({ "ok": true, "bytes": bytes }))
}

/// DTA'nın etkin analiz cihazını VOTEX panelinden gelen açık seçime göre değiştirir.
#[tauri::command]
pub fn set_dta_device_profile(
    ring: tauri::State<'_, crate::dta_chat::ChatRing>,
    profile: String,
    clear_case_context: Option<bool>,
) -> Result<u64, String> {
    ring.push_device_profile(&profile, clear_case_context.unwrap_or(false))
}

/// Panelin yeni konuşma turlarını çekmesi (Rust içi; HTTP /dta/chat/since ile aynı halka).
#[tauri::command]
pub fn get_dta_chat_since(
    ring: tauri::State<'_, crate::dta_chat::ChatRing>,
    state: tauri::State<'_, AppState>,
    cursor: u64,
) -> Result<crate::dta_chat::ChatSinceResponse, String> {
    let last_ms = state.dta_last_contact_ms.load(std::sync::atomic::Ordering::Relaxed);
    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let dta_online = last_ms > 0 && now_ms >= last_ms && (now_ms - last_ms) <= 180_000;
    let window_hidden = state
        .dta_window_hidden
        .load(std::sync::atomic::Ordering::Relaxed);
    Ok(crate::dta_chat::handle_chat_since(
        &ring,
        cursor,
        dta_online,
        window_hidden,
    ))
}

/// Panelin bekleyen panel→DTA mesajlarını görmesi (ack durumu).
#[tauri::command]
pub fn get_dta_chat_pending(
    ring: tauri::State<'_, crate::dta_chat::ChatRing>,
) -> Result<Vec<crate::dta_chat::ChatTurn>, String> {
    Ok(ring.pending())
}

/// Aktif haritanın kayıtlı DTA ipuçları (gösterim + açık/kapalı).
#[tauri::command]
pub fn get_map_dta_hints(
    state: tauri::State<'_, crate::commands::AppState>,
) -> Result<crate::hint_store::MapHintsPanel, String> {
    Ok(crate::hint_store::panel_for_state(&state))
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetMapHintsEnabledResult {
    pub panel: crate::hint_store::MapHintsPanel,
    pub rebuilt: bool,
    pub surface: Option<crate::surface::Surface3D>,
    pub message: String,
}

/// Bu harita için DTA ipuçlarını aç/kapa; oturum varsa analizi yeniden kurar.
#[tauri::command]
pub fn set_map_dta_hints_enabled(
    state: tauri::State<'_, crate::commands::AppState>,
    enabled: bool,
) -> Result<SetMapHintsEnabledResult, String> {
    let map_id = {
        let panel = crate::hint_store::panel_for_state(&state);
        panel.map_id.ok_or_else(|| {
            "Önce harita yükleyip analiz edin (aktif harita yok)".to_string()
        })?
    };
    crate::hint_store::set_map_hints_enabled(&map_id, enabled)?;
    let hints = crate::hint_store::activate_map_hints(&state, &map_id)?;

    let session = state
        .last_session
        .lock()
        .map_err(|e| e.to_string())?
        .clone();

    let (rebuilt, surface, message) = if let Some(session) = session {
        let img = crate::commands::decode_image_bytes(&session.image_base64)?;
        let settings = app_settings::load_settings();
        let soil = crate::soil_profile::resolve_params(
            session.soil_profile.as_str(),
            settings.soil_correction_enabled,
        );
        let surface = crate::surface::colormap_to_surface_with_tuning(
            &img,
            session.lut_strip_px,
            192,
            session.file_name.clone(),
            &session.view_mode,
            session.min_confidence,
            &session.target_kind,
            &hints,
            &soil,
            false,
            false,
            crate::surface::SurfaceAnalysisTuning {
                ..Default::default()
            },
        )?;
        let _ = crate::session_persist::save_work(Some(&session), &hints, Some(&surface));
        let msg = if enabled {
            format!("DTA ipuçları açık · {} ipucu uygulandı", hints.len())
        } else {
            "DTA ipuçları kapalı · analiz ipuçsuz yenilendi".into()
        };
        (true, Some(surface), msg)
    } else {
        let msg = if enabled {
            "DTA ipuçları açık (yeniden analiz için Analizi Başlat)".into()
        } else {
            "DTA ipuçları kapalı".into()
        };
        (false, None, msg)
    };

    Ok(SetMapHintsEnabledResult {
        panel: crate::hint_store::panel_for_state(&state),
        rebuilt,
        surface,
        message,
    })
}

/// VOTEX setup: arka planda otomatik DTA başlat + UI event.
pub fn spawn_auto_launch_dta(app: AppHandle) {
    std::thread::spawn(move || {
        let payload = match app_settings::try_launch_dta(false) {
            Ok(out) => serde_json::json!({
                "ok": out.ok,
                "skipped": out.skipped,
                "reason": out.reason,
                "message": out.message,
            }),
            Err(e) => serde_json::json!({
                "ok": false,
                "skipped": false,
                "reason": "error",
                "message": e,
            }),
        };
        eprintln!("[votex] dta-auto-launch: {payload}");
        let _ = app.emit("dta-auto-launch", &payload);
    });
}

#[allow(dead_code)]
pub type AutoLaunch = AutoLaunchOutcome;

/// Serbest çizim kontak sonuçlarını StructureHint formatına çevirip dta_hints'e ekle.
/// JS tarafı freeDrawItems'taki contact bantlarını StructureHint'e dönüştürür ve
/// bu komuta gönderir; backend hints listesine ekler.
#[tauri::command]
pub fn add_contact_hints(
    state: tauri::State<'_, crate::commands::AppState>,
    hints: Vec<crate::structures::StructureHint>,
) -> Result<usize, String> {
    if hints.is_empty() {
        return Ok(0);
    }
    let mut guard = state.dta_hints.lock().map_err(|e| e.to_string())?;
    let before = guard.len();
    guard.extend(hints);
    let added = guard.len() - before;
    Ok(added)
}

/// Mevcut yapısal analiz sonuçları için kural tabanlı rapor üret.
/// Frontend her oda/tünel tespiti için bu komutu çağırarak insancıl rapor alır.
#[tauri::command]
pub fn generate_analysis_reports(
    chambers: Vec<crate::surface::Chamber>,
    tunnels: Vec<crate::surface::Tunnel>,
    metals: Vec<crate::surface::MetalBody>,
    metric_scale_calibrated: bool,
    depth_scale_calibrated: bool,
    vpe_decisions: Option<crate::prob_client::DecisionBatch>,
) -> Result<crate::structures::analysis_report::FullReport, String> {
    Ok(crate::structures::analysis_report::generate_full_report_with_calibration(
        &chambers,
        &tunnels,
        &metals,
        vpe_decisions.as_ref(),
        metric_scale_calibrated,
        depth_scale_calibrated,
    ))
}

/// Yerel dosya kaydetme diyalogu — Tauri WebView'da programatik indirme
/// çalışmadığı için native save dialog kullanılır.
///
/// `content` metin (HTML) veya base64 data URL (data:image/png;base64,...) olabilir.
/// data URL ise otomatik olarak decode edilip binary olarak yazılır.
#[tauri::command]
pub fn save_file_dialog(
    content: String,
    suggested_name: String,
    filter_name: String,
    filter_exts: Vec<String>,
) -> Result<Option<String>, String> {
    let path = rfd::FileDialog::new()
        .set_title(&format!("Votex — {} kaydet", filter_name))
        .add_filter(&filter_name, &filter_exts.iter().map(|s| s.as_str()).collect::<Vec<_>>())
        .set_file_name(&suggested_name)
        .save_file();

    match path {
        Some(p) => {
            // Base64 data URL kontrolü: data:image/png;base64,iVBOR...
            if content.starts_with("data:") && content.contains(",") {
                // data URL'den base64 kısmını çıkar
                let b64_part = content
                    .split(',')
                    .nth(1)
                    .unwrap_or("");
                use base64::Engine;
                let decoded = base64::engine::general_purpose::STANDARD
                    .decode(b64_part)
                    .map_err(|e| format!("Base64 decode hatası: {e}"))?;
                std::fs::write(&p, &decoded)
                    .map_err(|e| format!("Dosya yazma hatası: {e}"))?;
            } else {
                std::fs::write(&p, content.as_bytes())
                    .map_err(|e| format!("Dosya yazma hatası: {e}"))?;
            }
            Ok(Some(p.to_string_lossy().to_string()))
        }
        None => Ok(None),
    }
}
