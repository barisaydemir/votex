//! update_probe — yayınlanan güncelleme kanalını UYGULAMANIN KENDİ okuma
//! yolundan sınar: SİSTEM > Güncelleme ekranının göstereceği satır nedir?
//!
//! Kullanım:
//!   update_probe --dir "<kanal klasörü>" [--current <sürüm>] [--installed]
//!                [--expect-version <sürüm>] [--expect ready|current] [--json]
//!
//!   --current          hangi kurulumun gözünden bakılır (varsayılan: bu derleme)
//!   --installed        kanalı VERİLEN klasörden değil, kurulu uygulamanın KENDİ
//!                      aramasından okur (`updater::probe_status` → ayarlardaki
//!                      yol, exe yanı, LOCALAPPDATA); bulduğu klasör --dir ile
//!                      aynı değilse başarısız olur. "Yayınladığım kanalı kurulu
//!                      uygulama gerçekten okuyor mu?" sorusunun tek yolu.
//!   --expect-version   kanalın taşıması gereken sürüm
//!   --expect           ready = "Güncelleme hazır", current = "Güncel"
//!
//! Karar BURADA TEKRARLANMAZ: manifest okuma, sürüm karşılaştırması ve ekran
//! satırı `votex_lib::updater::probe_dir`/`probe_status`tan gelir — uygulamanın
//! kullandığı fonksiyonların aynısı. Bu dosya yalnız argüman çözer, satırı
//! basar ve beklenti kapısını uygular (uydurma başarı üretmez).

use std::path::{Path, PathBuf};
use std::process::ExitCode;

use votex_lib::updater::{probe_dir, probe_status, CURRENT_VERSION};

fn flag_value(argv: &[String], name: &str) -> Option<String> {
    argv.iter()
        .position(|a| a == name)
        .and_then(|i| argv.get(i + 1))
        .cloned()
}

/// Aynı klasör mü? Windows'ta büyük/küçük harf ve `\` / `/` farkı aynı yeri
/// gösterir; `canonicalize` ikisinde de çözülürse onu, olmazsa ham metni
/// karşılaştırırız (uydurma eşleşme yok, yalnız yol karşılaştırması).
fn same_dir(found: &str, expected: &Path) -> bool {
    let canon = |p: &Path| std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    let a = canon(Path::new(found));
    let b = canon(expected);
    let norm = |p: &Path| {
        p.to_string_lossy()
            .replace('/', "\\")
            .trim_end_matches('\\')
            .to_ascii_lowercase()
    };
    norm(&a) == norm(&b)
}

fn main() -> ExitCode {
    let argv: Vec<String> = std::env::args().skip(1).collect();
    if argv.iter().any(|a| a == "-h" || a == "--help") {
        println!(
            "Kullanım: update_probe --dir <kanal> [--current <sürüm>] [--installed] \
             [--expect-version <sürüm>] [--expect ready|current] [--json]"
        );
        return ExitCode::SUCCESS;
    }

    let Some(dir) = flag_value(&argv, "--dir").filter(|d| !d.trim().is_empty()) else {
        eprintln!("❌ --dir gerekli: sınanacak kanal klasörü");
        return ExitCode::FAILURE;
    };
    let current = flag_value(&argv, "--current").unwrap_or_else(|| CURRENT_VERSION.to_string());
    let expect_version = flag_value(&argv, "--expect-version");
    let expect_state = flag_value(&argv, "--expect");
    let want_json = argv.iter().any(|a| a == "--json");
    let installed = argv.iter().any(|a| a == "--installed");

    let path = PathBuf::from(dir.trim());
    // --installed: kanalı BULAN da uygulamadır (ayarlardaki yol → exe yanı →
    // LOCALAPPDATA). Verilen klasör yalnız "beklenen"dir; bulunan başka bir
    // klasörse yayın o kuruluma ulaşmıyordur.
    let mut problems: Vec<String> = Vec::new();
    let status = if installed {
        // Kanalı BULAN uygulamadır (probe_status); ekran satırını veren karar
        // yine `probe_dir`dir — böylece `--current` (ör. önceki sürümü kuran
        // operatör) korunur, `probe_status`ın kendi `CURRENT_VERSION`ı ezmez.
        let found = probe_status();
        println!("🧭 okuma yolu: kurulu uygulamanın kendi kanal araması (probe_status)");
        match found.package_path.clone() {
            Some(dir_found) if same_dir(&dir_found, &path) => {
                println!("📂 kurulu uygulamanın bulduğu kanal: {dir_found} (beklenenle aynı)");
                probe_dir(Path::new(&dir_found), &current)
            }
            Some(dir_found) => {
                println!("📂 kurulu uygulamanın bulduğu kanal: {dir_found}");
                problems.push(format!(
                    "kurulu uygulama BAŞKA kanalı okuyor: \"{dir_found}\" (yayınlanan: \"{}\") — \
                     yayın bu kuruluma ulaşmıyor",
                    path.display()
                ));
                probe_dir(Path::new(&dir_found), &current)
            }
            None => {
                println!("📂 kurulu uygulama hiçbir kanal bulamıyor");
                problems.push(format!(
                    "kurulu uygulamanın kanal araması boş — \"{}\" ekranda görünmezdi",
                    path.display()
                ));
                found
            }
        }
    } else {
        println!("🧭 okuma yolu: uygulamanın güncelleme ekranı (probe_dir)");
        probe_dir(&path, &current)
    };

    // Ekranın kendisi: `ui/ui/updater.js` bu alanları basar (message satırı,
    // notes listesi, uygula düğmesinin etkinliği `updateAvailable`).
    println!("📂 kanal: {}", path.display());
    println!("🖥️  çalışan sürüm: {}", status.current_version);
    println!("📄 ekran satırı: {}", status.message);
    println!(
        "   güncelleme hazır: {} · not: {} · paket sürümü: {}",
        if status.update_available { "evet" } else { "hayır" },
        status.notes.len(),
        status.available_version.as_deref().unwrap_or("(okunamadı)")
    );
    println!(
        "   DTA arayüzü: kurulu {} · paket {} · yenilenecek: {}{}",
        status
            .dta_current_version
            .as_deref()
            .unwrap_or("(bilinmiyor)"),
        status
            .dta_available_version
            .as_deref()
            .unwrap_or("(yük yok)"),
        if status.dta_update_available {
            "evet"
        } else {
            "hayır"
        },
        if status.dta_skip_reason.as_deref() == Some("devCopy") {
            " · atlandı: geliştirme kopyası"
        } else {
            ""
        }
    );
    // Kaynak parmak izi metni TEK yerde biçimlenir (`ui/ui/updateSource.js`);
    // probe kendi kopyasını yazmaz, alanları `--json` ile verir.
    if want_json {
        match serde_json::to_string(&status) {
            Ok(j) => println!("{j}"),
            Err(e) => eprintln!("❌ json: {e}"),
        }
    }

    match status.available_version.as_deref() {
        None => problems.push(format!("kanal okunamadı: {}", status.message)),
        Some(v) => {
            if let Some(want) = expect_version.as_deref() {
                if v != want {
                    problems.push(format!(
                        "ekranın gördüğü paket sürümü \"{v}\" ≠ beklenen \"{want}\""
                    ));
                }
            }
            if status.notes.is_empty() {
                problems.push("kanal not taşımıyor — ekranın not listesi boş görünürdü".into());
            }
        }
    }
    match expect_state.as_deref() {
        Some("ready") if !status.update_available => problems.push(
            "ekran \"Güncelleme hazır\" demiyor — çalışan sürüm kanaldan eski değil".into(),
        ),
        Some("current") if status.update_available => problems.push(format!(
            "ekran \"Güncel\" demiyor — kanal bu derlemeden yeni ({} → {})",
            status.current_version,
            status.available_version.as_deref().unwrap_or("?")
        )),
        Some(other) if other != "ready" && other != "current" => {
            problems.push(format!("--expect yalnız ready|current olabilir (verilen: {other})"));
        }
        _ => {}
    }

    if problems.is_empty() {
        println!("✅ ekran bu kanalı doğru okuyor");
        ExitCode::SUCCESS
    } else {
        for p in &problems {
            eprintln!("❌ {p}");
        }
        ExitCode::FAILURE
    }
}
