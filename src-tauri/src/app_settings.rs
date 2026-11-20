//! Kalıcı VOTEX ayarları (%APPDATA%\Votex\settings.json).

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU32, Ordering};

/// Test izolasyonu: smoke testleri gerçek disk ayarına (kullanıcının
/// settings.json'undaki probFallback) bağımlı kalmamalı. Test build'de
/// `load_settings` bu statik override'ı uygular (0 = diskten, 1 = zorla true,
/// -1 = zorla false). Üretim build'inde bu değer hiç okunmaz.
#[cfg(test)]
use std::sync::atomic::AtomicI8;
#[cfg(test)]
static TEST_PROB_FALLBACK_OVERRIDE: AtomicI8 = AtomicI8::new(0);

/// Testler için `prob_fallback`'ı diske dokunmadan zorla (None = diskten oku).
#[cfg(test)]
pub fn set_test_prob_fallback(v: Option<bool>) {
    TEST_PROB_FALLBACK_OVERRIDE.store(
        match v {
            Some(true) => 1,
            Some(false) => -1,
            None => 0,
        },
        Ordering::SeqCst,
    );
}

pub const DEFAULT_DTA_LAUNCH: &str = r"C:\surface-z\Surface-z\launcher.py";
/// Kurulum sonrası varsayılan (saha)
pub const INSTALLED_DTA_LAUNCH: &str =
    r"%LOCALAPPDATA%\Programs\DerinTaramaAsistan\launcher.py";
/// VOTEX'in başlattığı DTA konsol başlığı (kapanışta bulunur)
pub const OWNED_DTA_CONSOLE_TITLE: &str = "VOTEX-DTA";

/// Bu VOTEX oturumunun başlattığı cmd.exe PID (0 = yok)
static OWNED_DTA_PID: AtomicU32 = AtomicU32::new(0);

/// Harita dosyası başına son kullanılan okuma scalası (fingerprint → en/boy metre)
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapScaleMemoryEntry {
    pub key: String,
    pub width_m: f32,
    pub depth_m: f32,
}

/// Cihaz başına PROFİL — ad + alan eşlemesi + birim + alan ölçüsü TEK yerde.
///
/// Neden profil: aynı cihaz her bağlantıda elle eşlenmesin. Operatör bir kez
/// tanımlar (ya da hazır tanımdan uygular), bağlanınca kendiliğinden gelir.
/// Rol kimlikleri `ui/device/fieldRoles.js` ile AYNI listedir; birim
/// `m|cm|mm|raw` (boş = belirtilmemiş). Alan ölçüsü yoksa `None` — uydurma
/// ölçü YAZILMAZ (eski 4 × 5 varsayılanı 0.4.355'te kaldırılmıştı).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceProfile {
    /// Operatörün verdiği ad (ör. "Votex 12 kanallı BLE").
    #[serde(default)]
    pub label: String,
    /// Rol → akıştaki alan adı (ör. `{"x_pos":"#2"}`).
    #[serde(default)]
    pub roles: std::collections::HashMap<String, String>,
    /// TANIM rolü → operatörün serbest etiketi (ör. `{"raw":"Sağ alt sensör"}`).
    /// Yalnız okunur addır; sütun adını/veri hattını DEĞİŞTİRMEZ.
    #[serde(default)]
    pub role_labels: std::collections::HashMap<String, String>,
    /// Koordinat birimi: `m` | `cm` | `mm` | `raw` | boş (belirtilmemiş).
    #[serde(default)]
    pub unit: String,
    /// Tarama alanı en (metre); bilinmiyorsa `None`.
    #[serde(default)]
    pub field_width_m: Option<f32>,
    /// Tarama alanı boy (metre); bilinmiyorsa `None`.
    #[serde(default)]
    pub field_length_m: Option<f32>,
    /// Son güncelleme (ISO 8601); panel "ne zaman güncellendi"yi bundan yazar.
    #[serde(default)]
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    /// DTA başlatıcı (launcher.py / klasör / .bat / .exe)
    #[serde(default = "default_dta_launch")]
    pub dta_launch_path: String,
    /// VOTEX açılınca DTA'yı otomatik başlat
    #[serde(default = "default_true")]
    pub auto_launch_dta: bool,
    /// VotexProb.exe yolu
    #[serde(default)]
    pub prob_engine_path: String,
    /// VOTEX açılınca VPE otomatik başlat
    #[serde(default = "default_true")]
    pub auto_launch_prob: bool,
    /// standard | corridor
    #[serde(default = "default_prob_profile")]
    pub prob_profile: String,
    /// VPE yok/hata → legacy skor (Faz A–C zorunlu true)
    #[serde(default = "default_true")]
    pub prob_fallback: bool,
    /// Güncelleme paketi klasörü (manifest.json içeren)
    #[serde(default)]
    pub update_package_path: String,
    /// Toprak derinlik düzeltmesi açık mı (kapalı = legacy)
    #[serde(default = "default_true")]
    pub soil_correction_enabled: bool,
    /// Son seçilen toprak profili
    #[serde(default = "default_soil_profile")]
    pub soil_profile: String,
    /// Kırmızı anomali yapı çizimini engellemesin (kapalı = legacy path/reject)
    #[serde(default = "default_true")]
    pub structures_through_red: bool,
    /// 3D ipucu topları (DTA/CSV yapı işaretleri) görünür mü
    #[serde(default = "default_true")]
    pub hints_3d_visible: bool,

    // ── CSV filtre tercihleri ──
    /// Havuz boyutu (metre)
    #[serde(default = "default_csv_pool_size")]
    pub csv_pool_size: u32,
    /// Manyetik sigma (1..4)
    #[serde(default = "default_csv_sigma")]
    pub csv_sigma: f64,
    /// Sığdırma yüzdesi (50..100)
    #[serde(default = "default_csv_fit")]
    pub csv_fit: u32,
    /// Otomatik kutu
    #[serde(default)]
    pub csv_auto_box: bool,
    /// Nokta boyutu
    #[serde(default = "default_csv_point_size")]
    pub csv_point_size: f64,
    /// Dilim sayısı
    #[serde(default = "default_csv_slice_count")]
    pub csv_slice_count: u32,
    /// Yapı tespit eşiği
    #[serde(default = "default_csv_threshold")]
    pub csv_threshold: f64,
    /// Minimum anomali şiddeti
    #[serde(default = "default_csv_min_strength")]
    pub csv_min_strength: f64,
    /// Grid çözünürlüğü
    #[serde(default = "default_csv_grid_res")]
    pub csv_grid_res: u32,
    /// Yeraltı filtresi
    #[serde(default = "default_true")]
    pub csv_underground_only: bool,

    /// Legacy JSON derinlik proxy çarpanları (Parametre)
    #[serde(default)]
    pub legacy_depth_params: crate::legacy_mag_json::LegacyDepthParams,
    /// Saha kalibrasyon defteri (etiket + parametre anlık görüntüleri)
    #[serde(default)]
    pub legacy_depth_calib_notes: Vec<crate::legacy_mag_json::LegacyDepthCalibNote>,
    /// Saha inceleme oturumları (JSON fingerprint → incelenen hedefler / rapor seçimi)
    #[serde(default)]
    pub legacy_field_sessions: std::collections::HashMap<String, crate::legacy_mag_json::LegacyFieldSession>,
    /// Doğrulanmış hedeflerden öğrenilen eşik modeli (yerel istatistik kalibrasyonu)
    #[serde(default)]
    pub legacy_learned_thresholds: Option<serde_json::Value>,
    /// DTA paneli otomatik katlanma süresi (saniye). 0 = hiç katlama (açık kalsın).
    #[serde(default = "default_dta_panel_auto_collapse")]
    pub dta_panel_auto_collapse_secs: u32,
    /// Harita okuma scalası — en/genişlik (metre). 0 = otomatik (24 m).
    #[serde(default)]
    pub map_scale_width_m: f32,
    /// Harita okuma scalası — boy (metre). 0 = otomatik (görüntü en-boy oranı).
    #[serde(default)]
    pub map_scale_depth_m: f32,
    /// Harita dosyası başına son kullanılan okuma scalası (en fazla 100 kayıt, eski→yeni)
    #[serde(default)]
    pub map_scale_memory: Vec<MapScaleMemoryEntry>,

    // ── Cihaz bağlantısı (COM/SPP · BLE) ──
    /// Son seçilen taşıma: "ble" | "serial" (boş = ble).
    #[serde(default)]
    pub link_transport: String,
    /// Son seçilen seri port adı (ör. "COM5").
    #[serde(default)]
    pub link_port: String,
    /// Son seçilen seri hız (baud). 0 = henüz seçilmedi (panel varsayılanı).
    #[serde(default)]
    pub link_baud: u32,
    /// Cihaz başına ALAN EŞLEMESİ: anahtar `taşıma:cihaz` (ör. "serial:COM5"),
    /// değer rol → akıştaki alan adı (ör. {"bx":"x","by":"y","bz":"z"}).
    /// Operatör bir kez eşler; panel her analizde sütunları kanonik ada çevirir.
    #[serde(default)]
    pub device_field_roles: std::collections::HashMap<String, std::collections::HashMap<String, String>>,
    /// Cihaz başına PROFİL — eşleme + birim + alan ölçüsü TEK depo.
    /// Panel eşlemeyi/birimi/alanı değiştirdiğinde buradaki kayıt güncellenir;
    /// `device_field_roles` yalnız ESKİ kayıtlar için okunur (göç yolu).
    #[serde(default)]
    pub device_profiles: std::collections::HashMap<String, DeviceProfile>,
}

fn default_dta_panel_auto_collapse() -> u32 {
    0
}

fn default_soil_profile() -> String {
    "loam".into()
}

fn default_prob_profile() -> String {
    "standard".into()
}

fn default_csv_pool_size() -> u32 {
    30
}
fn default_csv_sigma() -> f64 {
    2.0
}
fn default_csv_fit() -> u32 {
    85
}
fn default_csv_point_size() -> f64 {
    0.2
}
fn default_csv_slice_count() -> u32 {
    8
}
fn default_csv_threshold() -> f64 {
    0.9
}
fn default_csv_min_strength() -> f64 {
    0.45
}
fn default_csv_grid_res() -> u32 {
    32
}

fn default_dta_launch() -> String {
    resolve_default_dta_launch()
}

/// Saha: kurulu DTA; yoksa geliştirme yolu (surface-z).
fn resolve_default_dta_launch() -> String {
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
    if let Some(base) = local {
        let installed = base
            .join("Programs")
            .join("DerinTaramaAsistan")
            .join("launcher.py");
        if installed.is_file() {
            return installed.to_string_lossy().into_owned();
        }
        let baslat = base
            .join("Programs")
            .join("DerinTaramaAsistan")
            .join("baslat.vbs");
        if baslat.is_file() {
            return baslat.to_string_lossy().into_owned();
        }
    }
    let expanded = PathBuf::from(
        INSTALLED_DTA_LAUNCH.replace(
            "%LOCALAPPDATA%",
            &std::env::var("LOCALAPPDATA").unwrap_or_default(),
        ),
    );
    if expanded.is_file() {
        return expanded.to_string_lossy().into_owned();
    }
    DEFAULT_DTA_LAUNCH.into()
}

fn default_true() -> bool {
    true
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            dta_launch_path: default_dta_launch(),
            auto_launch_dta: true,
            prob_engine_path: String::new(),
            auto_launch_prob: true,
            prob_profile: default_prob_profile(),
            prob_fallback: true,
            update_package_path: String::new(),
            soil_correction_enabled: true,
            soil_profile: default_soil_profile(),
            structures_through_red: true,
            hints_3d_visible: true,
            csv_pool_size: default_csv_pool_size(),
            csv_sigma: default_csv_sigma(),
            csv_fit: default_csv_fit(),
            csv_auto_box: false,
            csv_point_size: default_csv_point_size(),
            csv_slice_count: default_csv_slice_count(),
            csv_threshold: default_csv_threshold(),
            csv_min_strength: default_csv_min_strength(),
            csv_grid_res: default_csv_grid_res(),
            csv_underground_only: true,
            legacy_depth_params: crate::legacy_mag_json::LegacyDepthParams::default(),
            legacy_depth_calib_notes: Vec::new(),
            legacy_field_sessions: std::collections::HashMap::new(),
            legacy_learned_thresholds: None,
            dta_panel_auto_collapse_secs: default_dta_panel_auto_collapse(),
            map_scale_width_m: 0.0,
            map_scale_depth_m: 0.0,
            map_scale_memory: Vec::new(),
            link_transport: String::new(),
            link_port: String::new(),
            link_baud: 0,
            device_field_roles: Default::default(),
            device_profiles: Default::default(),
        }
    }
}

fn settings_path() -> Result<PathBuf, String> {
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("LOCALAPPDATA").map(PathBuf::from))
        .ok_or_else(|| "APPDATA bulunamadı".to_string())?;
    Ok(base.join(crate::app_identity::data_dir_name()).join("settings.json"))
}

pub fn load_settings() -> AppSettings {
    let Ok(path) = settings_path() else {
        return AppSettings::default();
    };
    let Ok(raw) = fs::read_to_string(&path) else {
        return AppSettings::default();
    };
    let mut s: AppSettings = serde_json::from_str(&raw).unwrap_or_default();
    // Test izolasyonu: smoke testleri gerçek kullanıcı ayarına bağımlı kalmamalı.
    // Motor çevrimdışıyken legacy fallback'in açık kalması için zorla true.
    #[cfg(test)]
    match TEST_PROB_FALLBACK_OVERRIDE.load(Ordering::SeqCst) {
        1 => s.prob_fallback = true,
        -1 => s.prob_fallback = false,
        _ => {}
    }
    // Eski sabit surface-z yolu veya baslat.bat → kurulu launcher tercih
    let launch = PathBuf::from(s.dta_launch_path.trim());
    let broken = !launch.exists()
        || s.dta_launch_path.contains(r"C:\surface-z")
        || s.dta_launch_path.to_ascii_lowercase().ends_with("baslat.bat");
    if broken {
        let preferred = resolve_default_dta_launch();
        if PathBuf::from(&preferred).is_file() {
            s.dta_launch_path = preferred;
            let _ = save_settings(&s);
        }
    } else {
        let preferred = prefer_launcher_path(&launch);
        if preferred != launch && preferred.is_file() {
            s.dta_launch_path = preferred.to_string_lossy().into_owned();
            let _ = save_settings(&s);
        }
    }
    s
}

/// Harita hafızası üst sınırı (son kullanılan N harita)
const MAP_SCALE_MEMORY_MAX: usize = 100;

/// Harita parmak izi için son kullanılan en/boy ölçeğini hatırla (son eklenen günceller).
pub fn remember_map_scale(settings: &mut AppSettings, key: &str, width_m: f32, depth_m: f32) {
    settings.map_scale_memory.retain(|e| e.key != key);
    settings.map_scale_memory.push(MapScaleMemoryEntry {
        key: key.to_string(),
        width_m,
        depth_m,
    });
    let overflow = settings.map_scale_memory.len().saturating_sub(MAP_SCALE_MEMORY_MAX);
    if overflow > 0 {
        settings.map_scale_memory.drain(..overflow);
    }
}

/// Haritanın hatırlanan ölçeği; yoksa None.
pub fn lookup_map_scale(settings: &AppSettings, key: &str) -> Option<(f32, f32)> {
    settings
        .map_scale_memory
        .iter()
        .find(|e| e.key == key)
        .map(|e| (e.width_m, e.depth_m))
}

/// Kaydı sil (kullanıcı ölçeği tamamen temizlediğinde).
pub fn forget_map_scale(settings: &mut AppSettings, key: &str) {
    settings.map_scale_memory.retain(|e| e.key != key);
}

pub fn save_settings(settings: &AppSettings) -> Result<(), String> {
    let path = settings_path()?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Ayar klasörü: {e}"))?;
    }
    let raw = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    fs::write(&path, raw).map_err(|e| format!("Ayar yazılamadı: {e}"))
}

fn strip_verbatim(p: PathBuf) -> PathBuf {
    let s = p.to_string_lossy();
    if let Some(rest) = s.strip_prefix(r"\\?\") {
        PathBuf::from(rest)
    } else {
        p
    }
}

/// Ayar yolunu normalize et: klasör / eski bat → mümkünse `launcher.py`.
pub fn resolve_launch_path(raw: &str) -> Result<PathBuf, String> {
    let trimmed = raw.trim().trim_matches('"');
    if trimmed.is_empty() {
        return Err("DTA başlat yolu boş".into());
    }
    let path = PathBuf::from(trimmed);
    if !path.exists() {
        return Err(format!(
            "Dosya yok: {trimmed}\nBeklenen örnek: {DEFAULT_DTA_LAUNCH}"
        ));
    }
    let path = strip_verbatim(path.canonicalize().unwrap_or(path));
    Ok(prefer_launcher_path(&path))
}

/// bat/cmd/vbs veya DTA klasörü verildiyse kardeş `launcher.py` tercih edilir.
fn prefer_launcher_path(path: &Path) -> PathBuf {
    if path.is_dir() {
        let launcher = path.join("launcher.py");
        if launcher.is_file() {
            return launcher;
        }
        let bat = path.join("baslat.bat");
        if bat.is_file() {
            return bat;
        }
        return path.to_path_buf();
    }
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if matches!(
        name.as_str(),
        "baslat.bat" | "baslat.cmd" | "baslat.vbs" | "main.py"
    ) {
        if let Some(dir) = path.parent() {
            let launcher = dir.join("launcher.py");
            if launcher.is_file() {
                return launcher;
            }
        }
    }
    path.to_path_buf()
}

fn dta_dir_from_launch(path: &Path) -> PathBuf {
    if path.is_dir() {
        return path.to_path_buf();
    }
    path.parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| PathBuf::from("."))
}

/// Host pythonw / pyw (venv yokken launcher.py için).
fn find_host_pythonw() -> Option<(String, Vec<String>)> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let probes: &[(&str, &[&str])] = &[
            ("pyw", &["-3.12"]),
            ("pyw", &[]),
            ("pythonw", &[]),
        ];
        for (exe, pre) in probes {
            let mut args: Vec<String> = pre.iter().map(|s| (*s).to_string()).collect();
            args.push("-c".into());
            args.push("import sys; print(1)".into());
            let mut c = Command::new(exe);
            c.args(&args);
            if let Ok(o) = c.creation_flags(CREATE_NO_WINDOW).output() {
                if o.status.success() {
                    return Some((
                        (*exe).to_string(),
                        pre.iter().map(|s| (*s).to_string()).collect(),
                    ));
                }
            }
        }
        None
    }
    #[cfg(not(windows))]
    {
        None
    }
}

/// Kopyalanmış venv başka PC yoluna (örn. cpbar) bağlıysa kullanma.
fn venv_python_usable(venv_pyw: &Path) -> bool {
    if !venv_pyw.is_file() {
        return false;
    }
    let cfg = venv_pyw
        .parent()
        .and_then(|s| s.parent())
        .map(|v| v.join("pyvenv.cfg"));
    let Some(cfg) = cfg else {
        return true;
    };
    if !cfg.is_file() {
        return true;
    }
    let Ok(text) = fs::read_to_string(&cfg) else {
        return true;
    };
    for line in text.lines() {
        let line = line.trim();
        if let Some(home) = line.strip_prefix("home = ").or_else(|| line.strip_prefix("home=")) {
            let home = home.trim();
            if !home.is_empty() && !Path::new(home).is_dir() {
                return false;
            }
        }
        if let Some(exe) = line
            .strip_prefix("executable = ")
            .or_else(|| line.strip_prefix("executable="))
        {
            let exe = exe.trim();
            if !exe.is_empty() && !Path::new(exe).is_file() {
                return false;
            }
        }
    }
    true
}

/// DTA / Derin Tarama Asistan penceresi açık mı? (çift örnek önleme)
pub fn dta_appears_running() -> bool {
    let Ok(windows) = xcap::Window::all() else {
        return false;
    };
    for w in windows {
        let title = w.title().to_ascii_lowercase();
        if title.is_empty() {
            continue;
        }
        // Tercihen asistan adı; kısa "dta" yalnız başına çok yanlış pozitif verir
        if title.contains("derin tarama")
            || title.contains("derin_tarama")
            || (title.contains("asistan") && title.contains("dta"))
        {
            return true;
        }
    }
    false
}

/// Ayar + çift örnek kontrolü ile DTA başlat (manuel veya auto).
pub fn try_launch_dta(force: bool) -> Result<AutoLaunchOutcome, String> {
    let s = load_settings();
    if !force && !s.auto_launch_dta {
        return Ok(AutoLaunchOutcome {
            ok: true,
            skipped: true,
            reason: "disabled".into(),
            message: "Otomatik DTA kapalı (ayar)".into(),
        });
    }
    if dta_appears_running() {
        return Ok(AutoLaunchOutcome {
            ok: true,
            skipped: true,
            reason: "already_running".into(),
            message: "DTA zaten açık".into(),
        });
    }
    let path = resolve_launch_path(&s.dta_launch_path)?;
    let pid = launch_path(&path)?;
    Ok(AutoLaunchOutcome {
        ok: true,
        skipped: false,
        reason: "launched".into(),
        message: format!("DTA başlatıldı: {} (pid {pid})", path.display()),
    })
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoLaunchOutcome {
    pub ok: bool,
    pub skipped: bool,
    pub reason: String,
    pub message: String,
}

/// Windows: launcher.py (Tk splash) öncelikli; CMD görünmez; PID kaydet.
/// Erken çöküşte hata konsolu açılır.
pub fn launch_path(path: &Path) -> Result<u32, String> {
    let path = prefer_launcher_path(&strip_verbatim(
        path.canonicalize()
            .unwrap_or_else(|_| path.to_path_buf()),
    ));
    let dir = dta_dir_from_launch(&path);

    if path.is_dir() {
        return Err(format!(
            "DTA klasöründe launcher.py yok: {}",
            path.display()
        ));
    }
    if !path.is_file() {
        return Err(format!("Dosya değil: {}", path.display()));
    }

    #[cfg(windows)]
    {
        use std::io::Write;
        use std::os::windows::process::CommandExt;
        use std::process::Stdio;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let log_path = dta_launch_log_path();
        if let Some(parent) = log_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let _ = fs::write(
            &log_path,
            format!(
                "VOTEX DTA launch {}\r\npath={}\r\n",
                chrono_stamp(),
                path.display()
            ),
        );

        let log_out = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&log_path)
            .map_err(|e| format!("DTA log açılamadı: {e}"))?;
        let log_err = log_out
            .try_clone()
            .map_err(|e| format!("DTA log clone: {e}"))?;

        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();

        let mut cmd = if name == "launcher.py" {
            let _ = fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(&log_path)
                .and_then(|mut f| writeln!(f, "mode=launcher.py"));
            // 1) venv  2) gomulu runtime\python312-amd64  3) host pyw
            let venv_pyw = dir
                .join(".venv_jarvis")
                .join("Scripts")
                .join("pythonw.exe");
            let embed_pyw = dir
                .join("runtime")
                .join("python312-amd64")
                .join("pythonw.exe");
            let embed_py = dir
                .join("runtime")
                .join("python312-amd64")
                .join("python.exe");
            if venv_python_usable(&venv_pyw) {
                let mut c = Command::new(&venv_pyw);
                c.arg("launcher.py").current_dir(&dir);
                c
            } else if embed_pyw.is_file() {
                let mut c = Command::new(&embed_pyw);
                c.arg("launcher.py").current_dir(&dir);
                c
            } else if embed_py.is_file() {
                let mut c = Command::new(&embed_py);
                c.arg("launcher.py").current_dir(&dir);
                c
            } else if let Some((exe, pre)) = find_host_pythonw() {
                let mut c = Command::new(&exe);
                for a in &pre {
                    c.arg(a);
                }
                c.arg(path.as_os_str()).current_dir(&dir);
                c
            } else {
                return Err(
                    "DTA Python yok — kurulumda runtime\\python312-amd64 eksik. hazirla-kurulum ile paketleyin."
                        .into(),
                );
            }
        } else if name == "main.py" {
            let pyw = dir
                .join(".venv_jarvis")
                .join("Scripts")
                .join("pythonw.exe");
            if pyw.is_file() {
                let _ = fs::OpenOptions::new()
                    .create(true)
                    .append(true)
                    .open(&log_path)
                    .and_then(|mut f| writeln!(f, "mode=pythonw main.py"));
                let mut c = Command::new(&pyw);
                c.arg("main.py").current_dir(&dir);
                c
            } else {
                return Err(
                    "venv yok — launcher.py ile ilk kurulumu çalıştırın".into(),
                );
            }
        } else {
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if matches!(ext.as_str(), "bat" | "cmd") {
                let file = path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .ok_or_else(|| "Geçersiz dosya adı".to_string())?;
                let mut c = Command::new("cmd.exe");
                c.arg("/C")
                    .arg(format!("call \"{file}\""))
                    .current_dir(&dir);
                c
            } else if ext == "vbs" {
                let mut c = Command::new("wscript.exe");
                c.arg(path.as_os_str()).current_dir(&dir);
                c
            } else {
                let mut c = Command::new(&path);
                c.current_dir(&dir);
                c
            }
        };

        let child = cmd
            .stdin(Stdio::null())
            .stdout(Stdio::from(log_out))
            .stderr(Stdio::from(log_err))
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("DTA başlatılamadı ({}) — {e}", path.display()))?;
        let pid = child.id();
        remember_owned_dta_pid(pid);
        // launcher.py splash kendi hatalarını gösterir; PID splash bitince ölür —
        // eski sağlık kontrolü yanlışlıkla CMD (VOTEX-DTA-HATA) açıyordu.
        let console_on_fail = name != "launcher.py";
        watch_launch_health(pid, log_path, console_on_fail);
        std::mem::forget(child);
        return Ok(pid);
    }

    #[cfg(not(windows))]
    {
        let _ = (path, dir);
        Err("DTA başlatma yalnızca Windows'ta desteklenir".into())
    }
}

fn dta_launch_log_path() -> PathBuf {
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    base.join(crate::app_identity::data_dir_name())
        .join("dta_launch.log")
}

fn chrono_stamp() -> String {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs().to_string())
        .unwrap_or_default()
}

fn watch_launch_health(pid: u32, log_path: PathBuf, console_on_fail: bool) {
    // Otomatik pencere açma/kapama döngüsünü engellemek için devre dışı bırakıldı
    let _ = (pid, log_path, console_on_fail);
}

fn owned_pid_file() -> Option<PathBuf> {
    let base = std::env::var_os("APPDATA").map(PathBuf::from)?;
    Some(base.join(crate::app_identity::data_dir_name()).join("dta_owned.pid"))
}

fn remember_owned_dta_pid(pid: u32) {
    OWNED_DTA_PID.store(pid, Ordering::SeqCst);
    if let Some(path) = owned_pid_file() {
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let _ = fs::write(&path, pid.to_string());
    }
}

fn clear_owned_dta_pid() {
    OWNED_DTA_PID.store(0, Ordering::SeqCst);
    if let Some(path) = owned_pid_file() {
        let _ = fs::remove_file(path);
    }
}

fn run_hidden(mut cmd: Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let _ = cmd.creation_flags(CREATE_NO_WINDOW).output();
    }
    #[cfg(not(windows))]
    {
        let _ = cmd.output();
    }
}

fn taskkill_pid_tree(pid: u32) {
    if pid == 0 {
        return;
    }
    run_hidden({
        let mut c = Command::new("taskkill");
        c.args(["/F", "/T", "/PID", &pid.to_string()]);
        c
    });
}

fn taskkill_by_console_title() {
    // Eski görünür konsol + hata penceresi
    for title in [OWNED_DTA_CONSOLE_TITLE, "VOTEX-DTA-HATA"] {
        run_hidden({
            let mut c = Command::new("taskkill");
            c.args([
                "/F",
                "/T",
                "/FI",
                &format!("WINDOWTITLE eq {title}*"),
            ]);
            c
        });
    }
}

fn taskkill_dta_gui() {
    // Tk penceresi: "Derin Tarama Asistan"
    for filter in [
        "WINDOWTITLE eq Derin Tarama*",
        "WINDOWTITLE eq *Derin Tarama Asistan*",
        "WINDOWTITLE eq *Derin_Tarama*",
    ] {
        run_hidden({
            let mut c = Command::new("taskkill");
            c.args(["/F", "/T", "/FI", filter]);
            c
        });
    }
}

fn kill_dta_python_from_dir() {
    let s = load_settings();
    let Ok(bat) = resolve_launch_path(&s.dta_launch_path) else {
        return;
    };
    let Some(dir) = bat.parent() else {
        return;
    };
    // PowerShell -like için tek ters eğik yeterli; escape etme
    let dir_s = dir.to_string_lossy().to_string();
    let ps = format!(
        "$d = '{}'; Get-CimInstance Win32_Process | Where-Object {{ \
            $_.Name -match 'python|pyw?' -and $_.CommandLine -and \
            ($_.CommandLine -like ('*'+$d+'*') -or \
             ($_.CommandLine -match 'main\\.py' -and $_.CommandLine -match 'surface-z|Surface-z')) \
        }} | ForEach-Object {{ Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }}",
        dir_s.replace('\'', "''")
    );
    run_hidden({
        let mut c = Command::new("powershell");
        c.args([
            "-NoProfile",
            "-WindowStyle",
            "Hidden",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &ps,
        ]);
        c
    });
}

/// VOTEX kapanırken: CMD + DTA GUI + ilgili Python süreçlerini kapat.
pub fn shutdown_owned_dta() {
    let pid = OWNED_DTA_PID.load(Ordering::SeqCst);
    let file_pid = owned_pid_file()
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|s| s.trim().parse::<u32>().ok())
        .unwrap_or(0);

    let target = if pid != 0 { pid } else { file_pid };
    if target != 0 {
        eprintln!("[votex] shutting down owned DTA pid={target}");
        taskkill_pid_tree(target);
    }
    taskkill_by_console_title();
    taskkill_dta_gui();
    kill_dta_python_from_dir();
    clear_owned_dta_pid();
}


/// VOTEX panelleri → DTA gelen kutusu.
///
/// Yol DTA'nın kendi okuduğu yerdir (`%APPDATA%\Votex\dta_inbox.json`) ve bu
/// yüzden çalışan programa göre BÖLÜNMEZ: DTA `VotexArtemis.exe` diye bir şey
/// bilmez, gelen kutusunu sabit okur (bkz. app_identity::DTA_CHANNEL_DIR).
fn inbox_path() -> Result<PathBuf, String> {
    crate::app_identity::dta_channel_root()
        .map(|root| root.join("dta_inbox.json"))
        .ok_or_else(|| "APPDATA bulunamadı".to_string())
}

fn dta_python(dir: &Path) -> PathBuf {
    dir.join(".venv_jarvis")
        .join("Scripts")
        .join("python.exe")
}

/// Arayüz belleği bağlamı için üst sınır (karakter): döküm kısa metindir,
/// yine de sınırsız büyümesin (kırpıldığı metinde SÖYLENİR, sessizce kesilmez).
pub const VIEW_CONTEXT_MAX_CHARS: usize = 4000;

/// "Ekranı yorumla" gelen kutusu yükü (SAF — test edilir).
///
/// `view_context` arayüz belleği dökümüdür: görünümün NEDEN (hangi sekme,
/// hangi açık bölümler, hangi 3B dünya/metraj çerçevesi) o şekilde açıldığını
/// söyler. Boş/eksikse ALAN YAZILMAZ — DTA "bağlam geldi" sanmasın; uzunsa
/// karakter sınırında kırpılır ve kırpılma metnin sonunda yazılır.
pub fn interpret_payload_json(
    query: &str,
    view_context: Option<&str>,
    ts: u64,
) -> serde_json::Value {
    let context = view_context
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(|text| {
            if text.chars().count() > VIEW_CONTEXT_MAX_CHARS {
                let head: String = text.chars().take(VIEW_CONTEXT_MAX_CHARS).collect();
                format!("{head}\n… (bağlam kısaltıldı)")
            } else {
                text.to_string()
            }
        });
    let mut payload = serde_json::json!({
        "action": "analyze_votex",
        "query": query,
        "ts": ts,
    });
    if let (Some(context), Some(map)) = (context, payload.as_object_mut()) {
        map.insert("view_context".into(), serde_json::Value::String(context));
    }
    payload
}

/// VOTEX → DTA: inbox kuyruğu + gerekirse doğrudan Python yorum.
///
/// `view_context` (arayüz belleği dökümü) hem gelen kutusuna hem doğrudan
/// Python çağrısına gider; `None` ise bugünkü davranış aynen korunur.
/// Dönüş: (ok, via, message)
pub fn request_votex_interpret(view_context: Option<&str>) -> Result<(bool, String, String), String> {
    let query = "VOTEX ekranini yorumla";
    let context = view_context.map(str::trim).filter(|text| !text.is_empty());
    if let Ok(path) = inbox_path() {
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let payload = interpret_payload_json(query, context, ts);
        let _ = fs::write(&path, payload.to_string());
    }

    let s = load_settings();
    let bat = resolve_launch_path(&s.dta_launch_path)?;
    let dir = bat
        .parent()
        .ok_or_else(|| "DTA klasörü yok".to_string())?
        .to_path_buf();
    let py = dta_python(&dir);
    if !py.exists() {
        return Ok((
            true,
            "inbox".into(),
            format!(
                "DTA kuyruğuna yazıldı. DTA açıksa sesli yanıtlar. Python yok: {}",
                py.display()
            ),
        ));
    }

    // Bağlam eski DTA'da bulunmayan bir parametredir: bağlam STdin ile gider
    // (argv'ye gömülmez — Türkçe metin kabuk kaçışlarına takılmasın).
    let code_plain = format!(
        "from actions.votex_vision import analyze_votex_screen; print(analyze_votex_screen({query:?}))"
    );
    let code_context = format!(
        "import sys; from actions.votex_vision import analyze_votex_screen; print(analyze_votex_screen({query:?}, view_context=sys.stdin.read()))"
    );

    #[cfg(windows)]
    {
        use std::io::Write;
        use std::os::windows::process::CommandExt;
        use std::process::{Command, Stdio};
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let run = |code: &str, stdin_text: Option<&str>| -> Result<std::process::Output, String> {
            let mut cmd = Command::new(&py);
            // `-X utf8`: bağlam (Türkçe karakterli döküm) stdin'DEN okunur ve
            // çıktı Rust'ta UTF-8 çözülür — yerel kod sayfası kodlamayı bozmasın.
            cmd.current_dir(&dir)
                .args(["-X", "utf8", "-c", code])
                .creation_flags(CREATE_NO_WINDOW)
                .stdout(Stdio::piped())
                .stderr(Stdio::piped());
            if stdin_text.is_some() {
                cmd.stdin(Stdio::piped());
            }
            let mut child = cmd
                .spawn()
                .map_err(|e| format!("Yorum çalıştırılamadı: {e}"))?;
            if let (Some(text), Some(mut sink)) = (stdin_text, child.stdin.take()) {
                let _ = sink.write_all(text.as_bytes());
            }
            child
                .wait_with_output()
                .map_err(|e| format!("Yorum çalıştırılamadı: {e}"))
        };

        let mut out = match context {
            Some(text) => run(&code_context, Some(text))?,
            None => run(&code_plain, None)?,
        };
        // Eski DTA kurulumunda `view_context` parametresi yoktur: bağlamlı çağrı
        // çıktı vermeden başarısız olursa bağlamsız çağrıya düşülür (yorum yine
        // gelir, bağlam yalnız gelen kutusunda kalır).
        if context.is_some()
            && !out.status.success()
            && String::from_utf8_lossy(&out.stdout).trim().is_empty()
        {
            out = run(&code_plain, None)?;
        }
        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        if !out.status.success() && stdout.is_empty() {
            return Err(if stderr.is_empty() {
                format!("Yorum başarısız (exit {:?})", out.status.code())
            } else {
                stderr.chars().take(500).collect()
            });
        }
        let msg = if stdout.is_empty() { stderr } else { stdout };
        return Ok((true, "python".into(), msg.chars().take(4000).collect()));
    }

    #[cfg(not(windows))]
    {
        let _ = (py, code_plain, code_context, dir);
        Ok((true, "inbox".into(), "Kuyruğa yazıldı".into()))
    }
}


#[cfg(test)]
mod interpret_payload_tests {
    use super::*;

    #[test]
    fn payload_carries_view_context_when_present() {
        let payload = interpret_payload_json("VOTEX ekranini yorumla", Some("sekme: HİBRİT"), 7);
        assert_eq!(payload["action"], "analyze_votex");
        assert_eq!(payload["query"], "VOTEX ekranini yorumla");
        assert_eq!(payload["ts"], 7);
        assert_eq!(payload["view_context"], "sekme: HİBRİT");
    }

    #[test]
    fn payload_omits_blank_view_context() {
        // Boş bağlam ALAN YAZMAZ: DTA "bağlam geldi" sanmasın.
        for empty in [None, Some(""), Some("   ")] {
            let payload = interpret_payload_json("q", empty, 1);
            assert!(payload.get("view_context").is_none(), "{payload}");
        }
    }

    #[test]
    fn payload_truncates_long_context_and_says_so() {
        // Çok baytlı karakter: kırpma karakter sınırında olmalı (panik yok).
        let long = "ş".repeat(VIEW_CONTEXT_MAX_CHARS + 50);
        let payload = interpret_payload_json("q", Some(&long), 1);
        let text = payload["view_context"].as_str().unwrap();
        assert!(text.starts_with(&"ş".repeat(20)));
        assert!(text.contains("(bağlam kısaltıldı)"));
        assert_eq!(text.chars().filter(|c| *c == 'ş').count(), VIEW_CONTEXT_MAX_CHARS);
    }
}

#[cfg(test)]
mod map_scale_memory_tests {
    use super::*;

    #[test]
    fn remember_lookup_replace_and_forget() {
        let mut s = AppSettings::default();
        remember_map_scale(&mut s, "map-a", 40.0, 30.0);
        remember_map_scale(&mut s, "map-b", 12.0, 0.0);
        assert_eq!(lookup_map_scale(&s, "map-a"), Some((40.0, 30.0)));
        assert_eq!(lookup_map_scale(&s, "map-b"), Some((12.0, 0.0)));
        assert_eq!(lookup_map_scale(&s, "map-c"), None);
        // Aynı harita tekrar → güncellenir, tekrarlanmaz
        remember_map_scale(&mut s, "map-a", 50.0, 25.0);
        assert_eq!(lookup_map_scale(&s, "map-a"), Some((50.0, 25.0)));
        assert_eq!(
            s.map_scale_memory.iter().filter(|e| e.key == "map-a").count(),
            1
        );
        forget_map_scale(&mut s, "map-a");
        assert_eq!(lookup_map_scale(&s, "map-a"), None);
        assert_eq!(s.map_scale_memory.len(), 1);
    }

    #[test]
    fn memory_is_capped_oldest_evicted() {
        let mut s = AppSettings::default();
        for i in 0..120 {
            remember_map_scale(&mut s, &format!("map-{i}"), 10.0 + i as f32, 5.0);
        }
        assert_eq!(s.map_scale_memory.len(), 100);
        assert_eq!(lookup_map_scale(&s, "map-0"), None, "en eski kayıt düşer");
        assert_eq!(lookup_map_scale(&s, "map-19"), None);
        assert_eq!(lookup_map_scale(&s, "map-119"), Some((129.0, 5.0)));
    }

    #[test]
    fn serde_default_keeps_missing_memory_empty() {
        let json = serde_json::json!({ "mapScaleWidthM": 30.0 });
        let s: AppSettings = serde_json::from_value(json).expect("legacy settings loads");
        assert!(s.map_scale_memory.is_empty());
        assert_eq!(s.map_scale_width_m, 30.0);
    }

    #[test]
    fn inbox_path_is_program_independent() {
        // DTA gelen kutusunu SABİT `%APPDATA%\Votex\dta_inbox.json` yolundan
        // okur (Derin_Tarama_Asistan/ui.py); kanalı moda bölmek Artemis'te
        // "Ekranı yorumla" isteğini kimsenin okumadığı dosyaya yazdırırdı.
        let Ok(path) = inbox_path() else {
            return; // APPDATA yoksa yol üretilemez — ortam kısıtı
        };
        let text = path.to_string_lossy().replace('\\', "/").to_lowercase();
        assert!(text.ends_with("votex/dta_inbox.json"), "{text}");
        assert!(!text.contains("artemis"), "{text}");
    }
}
