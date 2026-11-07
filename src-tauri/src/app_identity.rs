//! Uygulama kimliği — Votex (Görüntü/ELIC) ve VotexArtemis (LEGACY3DMAG)
//! aynı kaynaktan derlenir ama AYRI PROGRAMLARDIR: ayarları, arşivi, ipuçları,
//! son oturumu ve güncelleme stage'i ayrı klasörlerde tutulur.
//!
//! Mod, çalışan yürütücünün adından (`VotexArtemis.exe` → artemis) veya
//! `VOTEX_APP_MODE` ortam değişkeninden belirlenir; env kazanır (test/dev).

use std::path::PathBuf;
use std::sync::OnceLock;

pub const MODE_ENV: &str = "VOTEX_APP_MODE";
pub const MODE_ELIC: &str = "elic";
pub const MODE_ARTEMIS: &str = "artemis";
pub const DATA_DIR_ELIC: &str = "Votex";
pub const DATA_DIR_ARTEMIS: &str = "VotexArtemis";

/// Saf karar fonksiyonu (birim testli): env > exe adı > varsayılan (ELIC).
pub fn classify(mode_env: Option<&str>, exe_stem: Option<&str>) -> &'static str {
    match mode_env.map(|v| v.trim().to_ascii_lowercase()).as_deref() {
        Some(MODE_ARTEMIS) => return MODE_ARTEMIS,
        Some(MODE_ELIC) => return MODE_ELIC,
        _ => {}
    }
    let stem = exe_stem.unwrap_or_default().to_ascii_lowercase();
    if stem.contains(MODE_ARTEMIS) {
        MODE_ARTEMIS
    } else {
        MODE_ELIC
    }
}

/// Çalışma zamanı modu (ilk çağrıda bir kez hesaplanır).
pub fn app_mode() -> &'static str {
    static MODE: OnceLock<&'static str> = OnceLock::new();
    MODE.get_or_init(|| {
        let env = std::env::var(MODE_ENV).ok();
        let stem = std::env::current_exe()
            .ok()
            .and_then(|p| p.file_stem().map(|s| s.to_string_lossy().into_owned()));
        classify(env.as_deref(), stem.as_deref())
    })
}

pub fn is_artemis() -> bool {
    app_mode() == MODE_ARTEMIS
}

/// Mod → `%APPDATA%` altındaki program veri klasörü adı (saf — birim testli).
pub fn data_dir_name_for(mode: &str) -> &'static str {
    if mode == MODE_ARTEMIS {
        DATA_DIR_ARTEMIS
    } else {
        DATA_DIR_ELIC
    }
}

/// `%APPDATA%` altındaki program klasörü adı — KULLANICI VERİSİ moda bölünür.
pub fn data_dir_name() -> &'static str {
    data_dir_name_for(app_mode())
}

/// DTA ile paylaşılan kanalın klasörü — MODA BAĞLI DEĞİLDİR.
///
/// DTA ayrı bir programdır ve gelen kutusunu sabit
/// `%APPDATA%\Votex\dta_inbox.json` yolundan okur
/// (`Derin_Tarama_Asistan/ui.py` → "VOTEX 'Ekranı yorumla' butonu"). Bu yüzden
/// VOTEX ile VOTEXARTEMIS AYNI kanal dosyasını kullanır: kanalı moda bölmek
/// Artemis'te "Ekranı yorumla" isteğini kimsenin okumadığı bir dosyaya
/// yazdırır (0.4.240 regresyonu). Kullanıcı verisi (ayarlar/arşiv/oturum/
/// ipucu) moda bölünmeye devam eder — paylaşılan olan yalnız DTA kanalıdır.
pub const DTA_CHANNEL_DIR: &str = DATA_DIR_ELIC;

/// DTA kanal kökü: `%APPDATA%\Votex` (çalışan program hangisi olursa olsun).
///
/// Yalnız `APPDATA` kullanılır: DTA tam olarak bu kökü okur, LOCALAPPDATA
/// yedeği kanalı DTA'nın görmediği bir yola taşırdı.
pub fn dta_channel_root() -> Option<PathBuf> {
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .map(|base| base.join(DTA_CHANNEL_DIR))
}

/// Program veri kökü: `%APPDATA%\<data_dir_name()>` (yoksa LOCALAPPDATA).
pub fn data_root() -> Option<PathBuf> {
    std::env::var_os("APPDATA")
        .or_else(|| std::env::var_os("LOCALAPPDATA"))
        .map(PathBuf::from)
        .map(|base| base.join(data_dir_name()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn env_wins_over_exe_name() {
        assert_eq!(classify(Some("artemis"), Some("Votex.exe")), MODE_ARTEMIS);
        assert_eq!(
            classify(Some("elic"), Some("VotexArtemis.exe")),
            MODE_ELIC
        );
    }

    #[test]
    fn env_is_case_and_space_insensitive() {
        assert_eq!(classify(Some("  Artemis "), None), MODE_ARTEMIS);
        assert_eq!(classify(Some("ELIC"), Some("VotexArtemis.exe")), MODE_ELIC);
    }

    #[test]
    fn unknown_env_falls_back_to_exe_stem() {
        assert_eq!(classify(Some("votex"), Some("VotexArtemis.exe")), MODE_ARTEMIS);
        assert_eq!(classify(None, Some("VotexArtemis")), MODE_ARTEMIS);
        assert_eq!(classify(Some(""), Some("VOTEXARTEMIS.EXE")), MODE_ARTEMIS);
    }

    #[test]
    fn plain_votex_is_elic() {
        assert_eq!(classify(None, Some("votex")), MODE_ELIC);
        assert_eq!(classify(None, Some("Votex.exe")), MODE_ELIC);
        assert_eq!(classify(None, None), MODE_ELIC);
        assert_eq!(classify(Some("bilinmeyen"), None), MODE_ELIC);
    }

    #[test]
    fn user_data_is_mode_split() {
        assert_eq!(data_dir_name_for(MODE_ELIC), DATA_DIR_ELIC);
        assert_eq!(data_dir_name_for(MODE_ARTEMIS), DATA_DIR_ARTEMIS);
        assert_ne!(DATA_DIR_ELIC, DATA_DIR_ARTEMIS);
        // Bilinmeyen mod güvenli tarafa (Votex) düşer.
        assert_eq!(data_dir_name_for("bilinmeyen"), DATA_DIR_ELIC);
    }

    #[test]
    fn dta_channel_is_not_mode_split() {
        // DTA `%APPDATA%\Votex\dta_inbox.json` yolunu sabit okur
        // (Derin_Tarama_Asistan/ui.py); kanalı moda bölmek Artemis'te
        // "Ekranı yorumla" isteğini ölü dosyaya yazdırır.
        assert_eq!(DTA_CHANNEL_DIR, "Votex");
        assert_eq!(DTA_CHANNEL_DIR, DATA_DIR_ELIC);
        assert!(!DTA_CHANNEL_DIR.to_lowercase().contains("artemis"));
    }
}
