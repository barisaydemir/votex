#![allow(dead_code, unused_imports)]
#[path="D:/votex_Artemis/src-tauri/src/surface/mod.rs"] mod surface;
#[path="D:/votex_Artemis/src-tauri/src/structures/mod.rs"] mod structures;
#[path="D:/votex_Artemis/src-tauri/src/analysis/mod.rs"] mod analysis;
#[path="D:/votex_Artemis/src-tauri/src/preprocess.rs"] mod preprocess;
#[path="D:/votex_Artemis/src-tauri/src/vision.rs"] mod vision;
#[path="D:/votex_Artemis/src-tauri/src/magnetic/mod.rs"] mod magnetic;
#[path="D:/votex_Artemis/src-tauri/src/soil_profile.rs"] mod soil_profile;
#[path="D:/votex_Artemis/src-tauri/src/sensitivity.rs"] mod sensitivity;
#[path="D:/votex_Artemis/src-tauri/src/app_settings.rs"] mod app_settings;
#[path="D:/votex_Artemis/src-tauri/src/legacy_mag_json/types.rs"] mod legacy_mag_json;
#[path="D:/votex_Artemis/src-tauri/src/prob_client/mod.rs"] mod prob_client;
#[path="D:/votex_Artemis/src-tauri/src/capture.rs"] mod capture;
fn main()->Result<(),Box<dyn std::error::Error>> {
 let out=std::path::Path::new("D:/votex_Artemis/reports/elic-hud-fix");
 let files=[("oda22","D:/cekim/oda22.jpg"),("oda-guney","D:/cekim/oda güney işli.jpg"),("muammer2","C:/votex/target/release/bundle/nsis/muammer subaşı/muammer subaşı2.jpg")];
 for (name,path) in files {
  let img=image::load_from_memory(&std::fs::read(path)?)?.to_rgba8();let mut hud=img.clone();let start=std::time::Instant::now();let count=preprocess::remove_elic_instrument_hud(&mut hud);let hud_ms=start.elapsed().as_secs_f64()*1000.;hud.save(out.join(format!("{name}-hud-cleaned.png")))?;
  let mut saturated_changed=0;let mut changed=0;
  for (a,b) in img.pixels().zip(hud.pixels()) {if a!=b {changed+=1;if vision::rgb_to_hsv(a[0],a[1],a[2]).s>=0.38 {saturated_changed+=1;}}}
  for mode in ["side","top"] {
   let start=std::time::Instant::now();let result=surface::colormap_to_surface_with_tuning(&img,24,192,Some(name.into()),mode,0.45,"auto",&[],&soil_profile::SoilParams::identity("off","Kapalı"),false,false,surface::SurfaceAnalysisTuning::default())?;
   let value=serde_json::json!({"hudChangedPixels":count,"actualChangedPixels":changed,"saturatedPixelsChanged":saturated_changed,"hudMs":hud_ms,"analysisMs":start.elapsed().as_secs_f64()*1000.,"crop":result.crop,"structures":result.structures,"wallCues":result.wall_cues.len()});
   std::fs::write(out.join(format!("{name}-{mode}.json")),serde_json::to_vec_pretty(&value)?)?;
   println!("{name} {mode} HUD={count} saturatedChanged={saturated_changed} time={hud_ms:.1}ms");
  }
 }
 Ok(())
}
