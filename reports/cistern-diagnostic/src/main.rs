#[path="../../../src-tauri/src/surface/mod.rs"] mod surface;
#[path="../../../src-tauri/src/structures/mod.rs"] mod structures;
#[path="../../../src-tauri/src/analysis/mod.rs"] mod analysis;
#[path="../../../src-tauri/src/preprocess.rs"] mod preprocess;
#[path="../../../src-tauri/src/vision.rs"] mod vision;
#[path="../../../src-tauri/src/magnetic/mod.rs"] mod magnetic;
#[path="../../../src-tauri/src/soil_profile.rs"] mod soil_profile;
#[path="../../../src-tauri/src/sensitivity.rs"] mod sensitivity;
#[path="../../../src-tauri/src/app_settings.rs"] mod app_settings;
#[path="../../../src-tauri/src/legacy_mag_json/types.rs"] mod legacy_mag_json;
#[path="../../../src-tauri/src/prob_client/mod.rs"] mod prob_client;
#[path="../../../src-tauri/src/capture.rs"] mod capture;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let out = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let isolated = out.join("isolated-appdata");
    std::env::set_var("APPDATA", &isolated);
    let settings_dir = isolated.join("Votex");
    std::fs::create_dir_all(&settings_dir)?;
    let input = std::path::Path::new("D:/cekim/su sarnıcı.jpg");
    let img = image::load_from_memory(&std::fs::read(input)?)?.to_rgba8();
    let engine_status = prob_client::probe_status();
    let mut cases = Vec::new();
    for mode in ["side", "top"] {
        for through_red in [true, false] {
            let mut settings = app_settings::AppSettings::default();
            settings.prob_fallback = true;
            settings.structures_through_red = through_red;
            std::fs::write(settings_dir.join("settings.json"), serde_json::to_vec_pretty(&settings)?)?;
            let start = std::time::Instant::now();
            let result = surface::colormap_to_surface_with_tuning(
                &img, 24, 192, Some("su sarnıcı.jpg".into()), mode, 0.45, "auto", &[],
                &soil_profile::SoilParams::identity("off", "Kapalı"), false, false,
                surface::SurfaceAnalysisTuning::default(),
            )?;
            let name = format!("{mode}-through-red-{through_red}");
            println!("{name}: chambers={} tunnels={} metals={} rejected={} elapsed_ms={:.1}",
                result.structures.chambers.len(), result.structures.tunnels.len(),
                result.structures.metals.len(), result.structures.rejected_count,
                start.elapsed().as_secs_f64()*1000.0);
            std::fs::write(out.join(format!("{name}.json")), serde_json::to_vec_pretty(&result)?)?;
            cases.push(serde_json::json!({"case":name,"elapsedMs":start.elapsed().as_secs_f64()*1000.0,
                "chambers":result.structures.chambers.len(),"tunnels":result.structures.tunnels.len(),
                "metals":result.structures.metals.len(),"rejected":result.structures.rejected_count}));
        }
    }
    std::fs::write(out.join("summary.json"), serde_json::to_vec_pretty(&serde_json::json!({
        "input":input.to_string_lossy(),"engineStatus":engine_status,
        "parameters":{"maxGrid":192,"minConfidence":0.45,"targetKind":"auto","signalRatio":0.5,"wallSupport":0.5,"soil":"off","deep":false,"staged":false,"dtaHints":[],"planCalibration":null,"depthCalibration":null},
        "cases":cases
    }))?)?;
    Ok(())
}
