//! update_apply_probe — güncelleme postflight'ı için izole hedef.
//!
//! Canlı uygulamanın `apply_suite_update` komutu `updater::apply_update`ı
//! çağırır. Bu ikili aynı iç kopyalama yolunu `updater::apply_update_at` ile
//! çağırır; hedef klasör ve eski sürüm dışarıdan verilir. Böylece 0.4.562 →
//! 0.4.563 kopyası gerçek stage/bat adımlarıyla sınanır, kullanıcı kurulumu
//! veya ayarları değişmez.
//!
//! Kullanım:
//!   update_apply_probe --dir <kanal> --target <klasör> --current 0.4.562
//!                      [--launch] [--expect-version 0.4.563] [--json]

use std::path::{Path, PathBuf};
use std::process::ExitCode;

use votex_lib::updater::{apply_update_at, read_manifest};

fn flag_value(argv: &[String], name: &str) -> Option<String> {
    argv.iter()
        .position(|a| a == name)
        .and_then(|i| argv.get(i + 1))
        .cloned()
}

fn main() -> ExitCode {
    let argv: Vec<String> = std::env::args().skip(1).collect();
    if argv.iter().any(|a| a == "-h" || a == "--help") {
        println!(
            "Kullanım: update_apply_probe --dir <kanal> --target <klasör> \
             --current <sürüm> [--launch] [--expect-version <sürüm>] [--json]"
        );
        return ExitCode::SUCCESS;
    }

    let Some(dir) = flag_value(&argv, "--dir").filter(|d| !d.trim().is_empty()) else {
        eprintln!("❌ --dir gerekli");
        return ExitCode::FAILURE;
    };
    let Some(target) = flag_value(&argv, "--target").filter(|d| !d.trim().is_empty()) else {
        eprintln!("❌ --target gerekli");
        return ExitCode::FAILURE;
    };
    let current = flag_value(&argv, "--current").unwrap_or_else(|| "0.0.0".into());
    let expect_version = flag_value(&argv, "--expect-version");
    let launch = argv.iter().any(|a| a == "--launch");
    let want_json = argv.iter().any(|a| a == "--json");

    let package = PathBuf::from(dir.trim());
    let target_dir = PathBuf::from(target.trim());
    if let Err(e) = std::fs::create_dir_all(&target_dir) {
        eprintln!("❌ hedef klasör oluşturulamadı: {e}");
        return ExitCode::FAILURE;
    }

    let manifest_version = match read_manifest(&package) {
        Ok(m) => m.version,
        Err(e) => {
            eprintln!("❌ manifest okunamadı: {e}");
            return ExitCode::FAILURE;
        }
    };
    if let Some(want) = expect_version.as_deref() {
        if manifest_version != want {
            eprintln!("❌ kanal sürümü \"{manifest_version}\" ≠ beklenen \"{want}\"");
            return ExitCode::FAILURE;
        }
    }

    match apply_update_at(Some(dir.trim()), Path::new(&target_dir), &current, launch) {
        Ok(result) => {
            if want_json {
                match serde_json::to_string(&result) {
                    Ok(json) => println!("{json}"),
                    Err(e) => eprintln!("❌ json: {e}"),
                }
            } else {
                println!("{}", result.message);
            }
            if result.ok {
                ExitCode::SUCCESS
            } else {
                ExitCode::FAILURE
            }
        }
        Err(e) => {
            eprintln!("❌ güncelleme kopyalanamadı: {e}");
            ExitCode::FAILURE
        }
    }
}
