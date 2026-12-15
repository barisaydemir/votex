//! Suite güncelleyici — manifest.json tabanlı (USB / klasör kanalı).
//!
//! Paket yapısı:
//!   UpdatePackage/
//!     manifest.json
//!     Votex.exe
//!     VotexProb.exe   (opsiyonel)
//!     DTA-UI/         (opsiyonel) DTA Python arayüz kaynağı: `manifest.dtaUi.files`
//!                     içindeki her yol + sha256; kopyalamadan ÖNCE doğrulanır.
//!
//! `DTA-UI` sayesinde arayüz değişikliği setup istemez. Runtime/wheel/ayar
//! TAŞINMAZ: yeni bir pip bağımlılığı gerekirse yayın `--no-dta` ile yalnız
//! uygulamayı yazar ve setup çıkar (bkz. scripts/dtaUiPayload.mjs).

use std::collections::BTreeMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::app_settings::{load_settings, save_settings};

pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateManifest {
    #[serde(default = "default_schema")]
    pub schema_version: u32,
    #[serde(default = "default_product")]
    pub product: String,
    /// Suite sürümü (VOTEX ile hizalı)
    pub version: String,
    #[serde(default)]
    pub votex_version: String,
    #[serde(default)]
    pub vpe_version: String,
    #[serde(default)]
    pub released_at: String,
    #[serde(default)]
    pub notes: Vec<String>,
    #[serde(default)]
    pub files: UpdateFiles,
    /// DTA arayüz yükünün sürümü (yoksa DTA güncellenmez).
    #[serde(default)]
    pub dta_version: String,
    /// DTA Python arayüz kaynağı (dosya → sha256).
    #[serde(default)]
    pub dta_ui: Option<DtaUiPayload>,
    /// Yayındaki DTA `requirements.txt` hash'i: değişirse kanal DTA'yı
    /// güncelleyemez (runtime setup ile gelir) — yayın tarafı durur.
    #[serde(default)]
    pub dta_requirements_sha256: String,
    /// Kaynak parmak izi (git SHA + kirli ağaç) — güncelleme ekranı okur.
    #[serde(default)]
    pub source: Option<SourceInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DtaUiPayload {
    #[serde(default)]
    pub version: String,
    #[serde(default = "default_dta_ui_dir")]
    pub dir: String,
    /// Göreli yol (POSIX) → sha256 (hex).
    #[serde(default)]
    pub files: BTreeMap<String, String>,
}

fn default_dta_ui_dir() -> String {
    "DTA-UI".into()
}

/// Manifestteki kaynak parmak izi: yayın hangi koddan üretildi?
///
/// `dirty == false` → ikili tam olarak `git_sha`dadır; `true` → commit dışında
/// `dirty_count` dosya değişmiş (liste manifestte, `dirtyFiles`).
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SourceInfo {
    /// Tam SHA (kısaltmayı ekran kendisi yapar — ikinci bir türetilmiş alan taşınmaz).
    #[serde(default)]
    pub git_sha: String,
    #[serde(default)]
    pub branch: String,
    #[serde(default)]
    pub dirty: bool,
    #[serde(default)]
    pub dirty_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateFiles {
    #[serde(default = "default_votex_file")]
    pub votex: String,
    #[serde(default = "default_vpe_file")]
    pub vpe: String,
}

fn default_schema() -> u32 {
    1
}
fn default_product() -> String {
    "votex-suite".into()
}
fn default_votex_file() -> String {
    "Votex.exe".into()
}
fn default_vpe_file() -> String {
    "VotexProb.exe".into()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatus {
    pub current_version: String,
    pub package_path: Option<String>,
    pub available_version: Option<String>,
    pub vpe_version: Option<String>,
    pub notes: Vec<String>,
    pub update_available: bool,
    pub message: String,
    /// Kurulu DTA arayüz sürümü (`dta_ui_version.txt`); bilinmiyorsa None.
    #[serde(default)]
    pub dta_current_version: Option<String>,
    /// Kanaldaki DTA arayüz sürümü (yük yoksa None).
    #[serde(default)]
    pub dta_available_version: Option<String>,
    /// DTA arayüzü bu paketle yenilenecek mi?
    #[serde(default)]
    pub dta_update_available: bool,
    /// DTA adımı neden ATLANIYOR (`"devCopy"` = depo içindeki geliştirme
    /// kopyası). Atlanan adımda `dta_update_available` false kalır ve ekran bu
    /// alanı yazar — "yenilenecek" deyip yükü yazmamak operatörü yanıltıyordu.
    #[serde(default)]
    pub dta_skip_reason: Option<String>,
    /// Paketin kaynak parmak izi (eski yayında yok → None).
    #[serde(default)]
    pub source: Option<SourceInfo>,
    /// KURULU derlemenin kendi parmak izi (`<exe>\build_meta.json`); yoksa None.
    #[serde(default)]
    pub installed_source: Option<SourceInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplyUpdateResult {
    pub ok: bool,
    pub message: String,
    pub restart_required: bool,
}

fn parse_ver(v: &str) -> Vec<u32> {
    v.split(|c: char| !c.is_ascii_digit())
        .filter(|s| !s.is_empty())
        .filter_map(|s| s.parse().ok())
        .collect()
}

/// Semver-ish: 0.1.17 > 0.1.16 ; 0.1.0-D sayısal kısımla karşılaştırılır.
pub fn version_newer(candidate: &str, current: &str) -> bool {
    let a = parse_ver(candidate);
    let b = parse_ver(current);
    let n = a.len().max(b.len());
    for i in 0..n {
        let x = a.get(i).copied().unwrap_or(0);
        let y = b.get(i).copied().unwrap_or(0);
        if x != y {
            return x > y;
        }
    }
    false
}

pub fn read_manifest(dir: &Path) -> Result<UpdateManifest, String> {
    let path = dir.join("manifest.json");
    if !path.is_file() {
        return Err("manifest.json yok".into());
    }
    let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let mut m: UpdateManifest = serde_json::from_str(&raw).map_err(|e| format!("manifest: {e}"))?;
    if m.votex_version.is_empty() {
        m.votex_version = m.version.clone();
    }
    if m.files.votex.is_empty() {
        m.files.votex = default_votex_file();
    }
    if m.files.vpe.is_empty() {
        m.files.vpe = default_vpe_file();
    }
    // Eski yayınlar `dtaVersion`ı kökte taşıyabilir; yük varsa sürüm oraya da
    // yazılır (okuyan tek yer `dta_ui.version`).
    let dta_version = m.dta_version.clone();
    if let Some(dta) = m.dta_ui.as_mut() {
        if dta.dir.trim().is_empty() {
            dta.dir = default_dta_ui_dir();
        }
        if dta.version.trim().is_empty() {
            dta.version = dta_version;
        }
    }
    Ok(m)
}

fn candidate_dirs() -> Vec<PathBuf> {
    let mut out = Vec::new();
    let s = load_settings();
    let custom = s.update_package_path.trim();
    if !custom.is_empty() {
        out.push(PathBuf::from(custom));
    }
    // Exe yanı / Programs
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            out.push(dir.join("UpdatePackage"));
            out.push(dir.join("update"));
            if let Some(parent) = dir.parent() {
                out.push(parent.join("UpdatePackage"));
                out.push(parent.join("VOTEX_Update"));
            }
        }
    }
    // LOCALAPPDATA\Programs\VOTEX ve C:\votex dev yolu Votex'e (ELIC) aittir;
    // Artemis yalnız kendi kurulum klasörünün kanalından paket okur.
    if !crate::app_identity::is_artemis() {
        if let Some(local) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
            out.push(
                local
                    .join("Programs")
                    .join("VOTEX")
                    .join("UpdatePackage"),
            );
            out.push(local.join("Programs").join("VOTEX").join("pending_update"));
        }
        // Geliştirme dist
        out.push(PathBuf::from(r"C:\votex\modules\dft_packager\dist\UpdatePackage"));
    }
    out
}

pub fn find_package_dir() -> Option<PathBuf> {
    for d in candidate_dirs() {
        if d.join("manifest.json").is_file() {
            return Some(d);
        }
    }
    None
}

/// Uygulamanın güncelleme ekranının KARARI: verilen klasör + çalışan sürüm.
///
/// `probe_status` (uygulama) ve `update_probe` (release doğrulaması) AYNI
/// fonksiyonu okur: "Güncelleme hazır · a → b" / "Güncel (a)" satırları ikinci
/// bir yerde yazılmaz. `current` dışarıdan verilir çünkü release, kanalı hem bu
/// derlemenin hem de bir önceki sürümü kuran operatörün gözünden sınar; kararı
/// yine bu fonksiyon verir (`CURRENT_VERSION` yalnız `probe_status`'ta okunur).
pub fn probe_dir(dir: &Path, current: &str) -> UpdateStatus {
    probe_dir_with_target(dir, current, dta_target_from_settings())
}

/// `probe_dir`'in saf çekirdeği: DTA hedefi dışarıdan verilir (test edilebilir).
fn probe_dir_with_target(dir: &Path, current: &str, target: DtaTarget) -> UpdateStatus {
    let dta_current = match &target {
        DtaTarget::Install(p) => read_dta_version(p),
        _ => None,
    };
    let dta_installable = matches!(&target, DtaTarget::Install(_));
    let dta_skip_reason =
        matches!(&target, DtaTarget::DevCopy(_)).then(|| "devCopy".to_string());
    match read_manifest(dir) {
        Ok(m) => {
            let avail = version_newer(&m.version, current);
            let (dta_available, dta_newer) = match m.dta_ui.as_ref() {
                Some(p) if !p.version.trim().is_empty() && !p.files.is_empty() => {
                    // Sürüm bilinmiyorsa (eski kurulum) güncelleme ÖNERİLİR:
                    // "bilinmiyor" hükmü arayüzü sonsuza kadar güncellememek olurdu.
                    let newer = if !dta_installable {
                        // Geliştirme kopyasına yük yazılmaz: "yenilenecek" deme.
                        false
                    } else {
                        match dta_current.as_deref() {
                            Some(cur) => version_newer(&p.version, cur),
                            None => true,
                        }
                    };
                    (Some(p.version.clone()), newer)
                }
                _ => (None, false),
            };
            UpdateStatus {
                current_version: current.to_string(),
                package_path: Some(dir.to_string_lossy().into_owned()),
                available_version: Some(m.version.clone()),
                vpe_version: if m.vpe_version.is_empty() {
                    None
                } else {
                    Some(m.vpe_version)
                },
                source: m.source,
                installed_source: installed_source_now(),
                notes: m.notes,
                update_available: avail,
                message: if avail {
                    format!("Güncelleme hazır · {current} → {}", m.version)
                } else {
                    format!("Güncel ({current})")
                },
                dta_current_version: dta_current,
                dta_available_version: dta_available,
                dta_update_available: dta_newer,
                dta_skip_reason,
            }
        }
        Err(e) => UpdateStatus {
            current_version: current.to_string(),
            package_path: Some(dir.to_string_lossy().into_owned()),
            available_version: None,
            vpe_version: None,
            notes: vec![],
            update_available: false,
            message: format!("Paket okunamadı: {e}"),
            dta_current_version: dta_current,
            dta_available_version: None,
            dta_update_available: false,
            dta_skip_reason,
            source: None,
            installed_source: installed_source_now(),
        },
    }
}

/// Batch başarısız olduysa son sonucu güncelleme ekranına taşır.
///
/// Sonuç dosyası staging klasöründe kalıcıdır; uygulama güncelleme sırasında
/// kapandığı için hata ancak bir sonraki açılışta görülebilir. Başarılı sonuç
/// ayrıca gösterilmez (kanal zaten güncel görünür); dosya bir sonraki batch'te
/// ezilir.
fn last_apply_failure() -> Option<String> {
    let raw = fs::read_to_string(staging_dir().join("apply_update.result.json")).ok()?;
    let value: serde_json::Value = serde_json::from_str(&raw).ok()?;
    if value.get("ok").and_then(|ok| ok.as_bool()) != Some(false) {
        return None;
    }
    let error = value.get("error").and_then(|error| error.as_str()).unwrap_or("bilinmeyen");
    let version = value.get("version").and_then(|version| version.as_str()).unwrap_or("?");
    Some(format!("son güncelleme başarısız: {error} ({version})"))
}

pub fn probe_status() -> UpdateStatus {
    let current = CURRENT_VERSION.to_string();
    let mut status = match find_package_dir() {
        Some(dir) => probe_dir(&dir, &current),
        None => UpdateStatus {
            current_version: current,
            package_path: None,
            available_version: None,
            vpe_version: None,
            notes: vec![],
            update_available: false,
            message: "Güncelleme paketi yok — USB’den paket seçin".into(),
            dta_current_version: dta_install_dir().as_deref().and_then(read_dta_version),
            dta_available_version: None,
            dta_update_available: false,
            dta_skip_reason: matches!(&dta_target_from_settings(), DtaTarget::DevCopy(_))
                .then(|| "devCopy".to_string()),
            source: None,
            installed_source: installed_source_now(),
        },
    };
    if let Some(failure) = last_apply_failure() {
        status.message = format!("{} · {failure}", status.message);
    }
    status
}

pub fn set_package_path(path: &str) -> Result<UpdateStatus, String> {
    let p = PathBuf::from(path.trim());
    if !p.join("manifest.json").is_file() {
        return Err("Seçilen klasörde manifest.json yok".into());
    }
    let _ = read_manifest(&p)?;
    let mut s = load_settings();
    s.update_package_path = p.to_string_lossy().into_owned();
    save_settings(&s)?;
    Ok(probe_status())
}

pub fn pick_package_folder() -> Result<UpdateStatus, String> {
    let picked = rfd::FileDialog::new()
        .set_title("VOTEX güncelleme paketi klasörü (manifest.json)")
        .pick_folder();
    let Some(dir) = picked else {
        return Ok(probe_status());
    };
    set_package_path(&dir.to_string_lossy())
}

/// Kurulu hedeflerin SAF çözümü: çalışan ikili + VAR OLAN motor kopyası.
///
/// Neden gerekli (0.4.797'de ölçüldü): Program Files kurulumunda uygulama
/// `C:\Program Files\VOTEX\Votex.exe`ten çalışıyor, motoru da yanındaki
/// `VotexProb.exe`; ama eski kod motor hedefini SABİT
/// `%LOCALAPPDATA%\Programs\VotexProb\VotexProb.exe` yazıyordu. Sonuç:
/// SİSTEM > Güncelleme uygulamayı da motoru da sahada kullanılan Program Files
/// ikililerine değil, gölge LOCALAPPDATA klasörlerine yazıyordu.
///
/// Sıra (ikinci bir kural yok):
///  1) `Votex.exe` → çalışan ikilinin kendisi (gerçek kurulum neredeyse orası),
///  2) motor → `Votex.exe`nin yanındaki `VotexProb.exe` varsa ORASI,
///  3) yoksa kardeş kurulum `…\VotexArtemis\VotexProb.exe` varsa ORASI,
///  4) hiçbiri yoksa varsayılan `%LOCALAPPDATA%\Programs\VotexProb\VotexProb.exe`.
///
/// Var olan kopya yeğlenir: güncelleme, kullanıcının gerçekten çalıştırdığı
/// motoru yenilemeli — kullanılmayan bir gölge dosyayı değil.
pub fn resolve_install_targets(
    exe: &Path,
    local_appdata: &Path,
    exists: impl Fn(&Path) -> bool,
) -> (PathBuf, PathBuf) {
    let votex = exe.to_path_buf();
    let dir = exe.parent().unwrap_or_else(|| Path::new("."));
    let beside = dir.join("VotexProb.exe");
    if exists(&beside) {
        return (votex, beside);
    }
    if let Some(parent) = dir.parent() {
        let sibling = parent.join("VotexArtemis").join("VotexProb.exe");
        if exists(&sibling) {
            return (votex, sibling);
        }
    }
    (
        votex,
        local_appdata
            .join("Programs")
            .join("VotexProb")
            .join("VotexProb.exe"),
    )
}

fn install_targets() -> (PathBuf, PathBuf) {
    // Artemis: hedefler YALNIZ kendi klasörü — LOCALAPPDATA\Programs\VOTEX ve
    // ...\Programs\VotexProb diğer programa (Votex) aittir, dokunulmaz.
    if crate::app_identity::is_artemis() {
        let exe = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("VotexArtemis.exe"));
        let dir = exe
            .parent()
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("."));
        return (exe, dir.join("VotexProb.exe"));
    }
    let local = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    let exe = std::env::current_exe().unwrap_or_else(|_| {
        local.join("Programs").join("VOTEX").join("Votex.exe")
    });
    resolve_install_targets(&exe, &local, |p| p.is_file())
}

fn staging_dir() -> PathBuf {
    // Artemis kendi veri kökünü kullanır: {app} (Program Files) yazılabilir değil,
    // LOCALAPPDATA\Programs\VOTEX ise diğer programın klasörü.
    if crate::app_identity::is_artemis() {
        return crate::app_identity::data_root()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("update_staging");
    }
    let local = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    local.join("Programs").join("VOTEX").join("update_staging")
}

/// Klasör bir git çalışma ağacının İÇİNDE mi?
///
/// Yalnız klasörün kendisine değil ÜST dizinlere de bakılır: depoda
/// `Derin_Tarama_Asistan/` klasörünün kendi `.git`'i yoktur (`.git` depo
/// kökündedir), o yüzden tek seviyelik kontrol repoyu "kurulum" sanıp kanal
/// yayınının geliştiricinin çalışma ağacını ezmesine izin veriyordu.
/// `.git` dizin ya da dosya olabilir (worktree/submodule); ikisi de sayılır.
fn is_git_worktree(dir: &Path) -> bool {
    dir.ancestors()
        .filter(|d| !d.as_os_str().is_empty())
        .any(|d| d.join(".git").exists())
}

/// Ayarın gösterdiği klasörün DTA hedefi olarak sınıfı (saf).
///
/// Geliştirme kopyası ile "DTA değil" AYRI sınıflardır: ikisine de yük
/// yazılmaz, ama ekran yalnız dev kopyada atlamanın nedenini yazar.
#[derive(Debug, Clone, PartialEq, Eq)]
enum DtaTarget {
    /// Kurulu kopya — kanal DTA yükü buraya yazılır.
    Install(PathBuf),
    /// Depo içindeki geliştirme kopyası — yük YAZILMAZ.
    DevCopy(PathBuf),
    /// `ui.py` yok ya da yol çözülemedi — DTA hedefi değil.
    Missing,
}

fn dta_target(dir: &Path) -> DtaTarget {
    if !dir.join("ui.py").is_file() {
        return DtaTarget::Missing;
    }
    if is_git_worktree(dir) {
        return DtaTarget::DevCopy(dir.to_path_buf());
    }
    DtaTarget::Install(dir.to_path_buf())
}

/// DTA yükünün yazılabileceği KURULU klasör mü? (saf; ayar okumaz)
///
/// Kurulum sayılması için `ui.py` olmalı ve klasör git çalışma ağacında
/// olmamalı — geliştirme kopyası güncellenmez.
fn dta_install_target(dir: &Path) -> Option<PathBuf> {
    match dta_target(dir) {
        DtaTarget::Install(dir) => Some(dir),
        _ => None,
    }
}

/// Ayarlardaki DTA başlatma yolundan hedef sınıfı.
fn dta_target_from_settings() -> DtaTarget {
    let s = load_settings();
    let raw = s.dta_launch_path.trim();
    if raw.is_empty() {
        return DtaTarget::Missing;
    }
    let Ok(path) = crate::app_settings::resolve_launch_path(raw) else {
        return DtaTarget::Missing;
    };
    let dir = if path.is_dir() {
        path
    } else {
        match path.parent() {
            Some(parent) => parent.to_path_buf(),
            None => return DtaTarget::Missing,
        }
    };
    dta_target(&dir)
}

/// Kurulu DTA klasörü — kanal yükünün yazılacağı yer. Geliştirme kopyası
/// (kendisinde YA DA üst dizinlerinde `.git` olan kaynak ağacı) GÜNCELLENMEZ:
/// kanal yayını operatörün deposunu ezmemeli; `ui.py` yoksa da o klasör DTA
/// sayılmaz.
pub fn dta_install_dir() -> Option<PathBuf> {
    match dta_target_from_settings() {
        DtaTarget::Install(dir) => Some(dir),
        _ => None,
    }
}

/// Kurulu derlemenin kaynak parmak izi — ikilinin yanındaki `build_meta.json`.
///
/// Dosya yok/bozuk/`source` null ise `None`: "temiz" ya da "eski commit"
/// DENMEZ (ekran "—" yazar). Setup bunu kurulum klasörüne yazar
/// (`build_single_setup.write_build_meta`), kanal uygulaması tazeler.
pub fn installed_source(dir: &Path) -> Option<SourceInfo> {
    let raw = fs::read_to_string(dir.join("build_meta.json")).ok()?;
    #[derive(Deserialize)]
    struct BuildMeta {
        #[serde(default)]
        source: Option<SourceInfo>,
    }
    serde_json::from_str::<BuildMeta>(&raw).ok()?.source
}

/// Çalışan uygulamanın kendi klasöründeki parmak izi.
pub fn installed_source_now() -> Option<SourceInfo> {
    let exe = std::env::current_exe().ok()?;
    installed_source(exe.parent()?)
}

/// Kurulu DTA arayüz sürümü (`dta_ui_version.txt`); yoksa None (uydurulmaz).
pub fn read_dta_version(dir: &Path) -> Option<String> {
    let raw = fs::read_to_string(dir.join("dta_ui_version.txt")).ok()?;
    let text = raw.trim();
    if text.is_empty() {
        None
    } else {
        Some(text.to_string())
    }
}

/// Yük yolu DTA klasörünün DIŞINA çıkamaz: `..`, mutlak yol, sürücü harfi reddedilir.
fn safe_rel_path(rel: &str) -> Option<PathBuf> {
    let text = rel.replace('\\', "/");
    if text.is_empty() || text.starts_with('/') || text.contains(':') {
        return None;
    }
    let mut out = PathBuf::new();
    for part in text.split('/') {
        if part.is_empty() || part == "." || part == ".." {
            return None;
        }
        out.push(part);
    }
    if out
        .components()
        .any(|c| !matches!(c, Component::Normal(_)))
    {
        return None;
    }
    Some(out)
}

fn file_sha256(path: &Path) -> Result<String, String> {
    let bytes = fs::read(path).map_err(|e| format!("{} okunamadı: {e}", path.display()))?;
    let mut hasher = Sha256::new();
    hasher.update(&bytes);
    let digest = hasher.finalize();
    Ok(digest.iter().map(|b| format!("{b:02x}")).collect::<String>())
}

/// Stage’e çıkarılmış DTA yükü (uygulanmayacaksa `None`).
#[derive(Debug)]
struct DtaApply {
    stage: PathBuf,
    dest: PathBuf,
    from: Option<String>,
    to: String,
    files: usize,
}

/// DTA yükünü stage’e çıkarır: her dosya kopyalanmadan ÖNCE sha256 doğrulanır,
/// hedefte `ui.py` şartı aranır ve sürüm işareti yazılır.
fn stage_dta_payload(
    m: &UpdateManifest,
    package: &Path,
    stage: &Path,
    dest: &Path,
) -> Result<Option<DtaApply>, String> {
    let Some(payload) = m.dta_ui.as_ref() else {
        return Ok(None);
    };
    if payload.version.trim().is_empty() || payload.files.is_empty() {
        return Ok(None);
    }
    let from = read_dta_version(dest);
    if let Some(cur) = from.as_deref() {
        if !version_newer(&payload.version, cur) {
            return Ok(None);
        }
    }
    let dir_name = if payload.dir.trim().is_empty() {
        default_dta_ui_dir()
    } else {
        payload.dir.trim().to_string()
    };
    let src_root = package.join(&dir_name);
    let stage_root = stage.join("dta");
    fs::create_dir_all(&stage_root).map_err(|e| e.to_string())?;
    for (rel, want) in &payload.files {
        let rel_path = safe_rel_path(rel).ok_or_else(|| format!("DTA yük yolu güvensiz: {rel}"))?;
        let src = src_root.join(&rel_path);
        if !src.is_file() {
            return Err(format!("DTA yük dosyası yok: {rel}"));
        }
        let got = file_sha256(&src)?;
        if !want.eq_ignore_ascii_case(&got) {
            return Err(format!("DTA yük dosyası bozuk (sha256): {rel}"));
        }
        let target = stage_root.join(&rel_path);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        fs::copy(&src, &target).map_err(|e| format!("DTA yük kopya ({rel}): {e}"))?;
    }
    if !stage_root.join("ui.py").is_file() {
        return Err("DTA yükünde ui.py yok — arayüz güncellenemez".into());
    }
    fs::write(
        stage_root.join("dta_ui_version.txt"),
        format!("{}\n", payload.version),
    )
    .map_err(|e| format!("DTA sürüm dosyası yazılamadı: {e}"))?;
    Ok(Some(DtaApply {
        stage: stage_root,
        dest: dest.to_path_buf(),
        from,
        to: payload.version.clone(),
        files: payload.files.len(),
    }))
}

/// Paketi stage’e kopyala, apply bat’ı başlat; çağıran UI uygulamayı kapatmalı.
pub fn apply_update(package_dir: Option<&str>) -> Result<ApplyUpdateResult, String> {
    apply_update_inner(package_dir, None, CURRENT_VERSION, true, true)
}

/// Güncellemeyi GERÇEK `apply_update` kopyalama yoluyla, çağıranın verdiği
/// izole hedef klasöre uygular. Postflight bunu 0.4.562 → 0.4.563 sınamasında
/// kullanır; canlı uygulama bu yolu çağırmaz (hedefini `current_exe` seçer).
/// `current_version` eski kurulumun sürümüdür; sürüm karşılaştırması yine
/// `version_newer` ile yapılır. `launch=false` yeni uygulamayı başlatmaz,
/// böylece sınama masaüstünde pencere açmaz.
pub fn apply_update_at(
    package_dir: Option<&str>,
    target_dir: &Path,
    current_version: &str,
    launch: bool,
) -> Result<ApplyUpdateResult, String> {
    apply_update_inner(package_dir, Some(target_dir), current_version, launch, false)
}

/// Kanal uygulaması, ikiliyle BİRLİKTE kurulu parmak izini de tazeler.
///
/// Manifest parmak izi taşımıyorsa `source: null` yazılır: setup'tan kalan eski
/// SHA "çalışan kod" diye gösterilmez, ekran dürüstçe "—" der.
fn stage_build_meta(stage: &Path, source: Option<&SourceInfo>) -> std::io::Result<()> {
    fs::write(
        stage.join("build_meta.json"),
        serde_json::json!({ "source": source }).to_string(),
    )
}

/// Güncelleme yardımcısının koşacağı yollar (saf veri — test edilebilir).
struct HelperSpec<'a> {
    stage_votex: &'a Path,
    dest_votex: &'a Path,
    /// Eski ikilinin yedeği; kopya yarım kalırsa buradan geri yüklenir.
    prev_votex: &'a Path,
    /// Yalnız sınama içindir: `""` normal koşu, `truncate` yarım kopya,
    /// `copy_fail` kopya hatası, `restore_fail` yedek kilitli (geri dönüş düşer).
    /// Gerçek güncellemede ortam değişkeni yoktur.
    inject: &'a str,
    stage_meta: &'a Path,
    dest_meta: &'a Path,
    stage_vpe: &'a Path,
    dest_vpe: &'a Path,
    dta: Option<&'a DtaApply>,
    result: &'a Path,
    started: &'a Path,
    app_pid: u32,
    wait_for_exit: bool,
    launch: bool,
    version: &'a str,
    nsis_dest: &'a str,
}

const HELPER_TEMPLATE: &str = r#"$ErrorActionPreference = 'SilentlyContinue'
$stageVotex = '@@STAGE_VOTEX@@'
$destVotex = '@@DEST_VOTEX@@'
$prevVotex = '@@PREV_VOTEX@@'
$inject = '@@INJECT@@'
$stageMeta = '@@STAGE_META@@'
$destMeta = '@@DEST_META@@'
$stageVpe = '@@STAGE_VPE@@'
$destVpe = '@@DEST_VPE@@'
$dtaStage = '@@DTA_STAGE@@'
$dtaDest = '@@DTA_DEST@@'
$nsisDest = '@@NSIS_DEST@@'
$result = '@@RESULT@@'
$started = '@@STARTED@@'
$appPid = @@APP_PID@@
$waitForExit = @@WAIT_FOR_EXIT@@
$launch = @@LAUNCH@@
$version = '@@VERSION@@'

function Copy-Retry([string]$src, [string]$dst) {
  for ($i = 0; $i -lt 40; $i++) {
    try {
      Copy-Item -LiteralPath $src -Destination $dst -Force -ErrorAction Stop
      return $true
    } catch {
      Start-Sleep -Milliseconds 500
    }
  }
  return $false
}

function Restore-Retry([string]$backup, [string]$dst) {
  for ($i = 0; $i -lt 40; $i++) {
    try {
      Copy-Item -LiteralPath $backup -Destination $dst -Force -ErrorAction Stop
      return $true
    } catch {
      Start-Sleep -Milliseconds 500
    }
  }
  return $false
}

function Copy-Tree-Retry([string]$src, [string]$dst) {
  for ($i = 0; $i -lt 20; $i++) {
    try {
      if (-not (Test-Path -LiteralPath $dst)) { New-Item -ItemType Directory -Path $dst -Force | Out-Null }
      Copy-Item -Path (Join-Path $src '*') -Destination $dst -Recurse -Force -ErrorAction Stop
      return $true
    } catch {
      Start-Sleep -Milliseconds 700
    }
  }
  return $false
}

Set-Content -LiteralPath $started -Value 'started' -Encoding ascii -Force

$appExited = $true
if ($waitForExit -eq 1) {
  $appExited = $false
  $deadline = (Get-Date).AddSeconds(120)
  while ((Get-Date) -lt $deadline) {
    if (-not (Get-Process -Id $appPid -ErrorAction SilentlyContinue)) { $appExited = $true; break }
    Start-Sleep -Milliseconds 250
  }
  if ($appExited) { Start-Sleep -Milliseconds 800 }
}

$err = ''
$cause = ''
$vpeOk = 0
$dtaOk = 0
$bytes = 0
$restored = 0
$hadPrev = 0
if (-not (Test-Path -LiteralPath $stageVotex -PathType Leaf)) { $err = 'stage_missing' }
elseif (Test-Path -LiteralPath $destVotex -PathType Container) { $err = 'target_dir' }
elseif ((Get-Item -LiteralPath $stageVotex).Length -le 0) { $err = 'empty_votex' }
elseif (-not $appExited) { $err = 'app_running' }
elseif ((Test-Path -LiteralPath $destVotex -PathType Leaf) -and -not (Copy-Retry $destVotex $prevVotex)) { $err = 'backup_votex' }
else {
  # Yedek alındıktan SONRA hedefe dokunulur: yedek alınamazsa kopya denenmez.
  if (Test-Path -LiteralPath $prevVotex -PathType Leaf) { $hadPrev = 1 }
  if ($inject -eq 'copy_fail') { $err = 'copy_votex' }
  elseif (-not (Copy-Retry $stageVotex $destVotex)) { $err = 'copy_votex' }
  if ($err -eq '' -and ($inject -eq 'truncate' -or $inject -eq 'restore_fail')) {
    # Sınama enjeksiyonu: yarım kalan kopyayı taklit et (boyut denetimi düşer).
    [System.IO.File]::WriteAllBytes($destVotex, [byte[]]@())
  }
  if ($err -eq '') {
    $srcBytes = (Get-Item -LiteralPath $stageVotex).Length
    $bytes = (Get-Item -LiteralPath $destVotex).Length
    if ($bytes -ne $srcBytes) { $err = 'size_votex' }
  }
  if ($err -eq 'copy_votex' -or $err -eq 'size_votex') {
    # Kopya YARIM kaldı: eski ikiliyi yerine koy. Eski ikili yoksa (ilk kurulum)
    # yarım dosya silinir, böylece bozuk bir Votex.exe bırakılmaz.
    $cause = $err
    if ($hadPrev -eq 1) {
      if ($inject -eq 'restore_fail') {
        # Sınama enjeksiyonu: yedeği kilitle (başka süreç okuyamaz) → geri yazma
        # adımı düşer. Kilit süreç bitince kalkar; dosya kanıt olarak kalır.
        $prevLock = [System.IO.File]::Open($prevVotex, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::None)
      }
      if (Restore-Retry $prevVotex $destVotex) {
        $restored = 1
        $bytes = (Get-Item -LiteralPath $destVotex).Length
      } else { $err = 'restore_failed' }
    } else {
      Remove-Item -LiteralPath $destVotex -Force -ErrorAction SilentlyContinue
      $restored = 1
      $bytes = 0
    }
  }
  if ($err -eq '') {
    if ((Test-Path -LiteralPath $stageMeta -PathType Leaf) -and -not (Copy-Retry $stageMeta $destMeta)) { $err = 'copy_meta' }
    elseif (Test-Path -LiteralPath $stageVpe -PathType Leaf) {
      if (Copy-Retry $stageVpe $destVpe) { $vpeOk = 1 } else { $err = 'copy_vpe' }
    }
    if ($err -eq '' -and $dtaStage -ne '' -and $dtaDest -ne '') {
      if (Copy-Tree-Retry $dtaStage $dtaDest) { $dtaOk = 1 } else { $err = 'copy_dta' }
    }
    if ($err -eq '' -and $nsisDest -ne '') {
      Copy-Item -LiteralPath $stageVotex -Destination $nsisDest -Force -ErrorAction SilentlyContinue | Out-Null
    }
  }
}

# Yedek yalnız başarılı kopyadan ya da başarılı geri dönüşten sonra silinir;
# geri dönüş başarısızsa kanıt olarak kalır.
if ($err -eq '' -or $restored -eq 1) { Remove-Item -LiteralPath $prevVotex -Force -ErrorAction SilentlyContinue }

function Start-App([string]$exe) {
  if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { return 0 }
  $name = [System.IO.Path]::GetFileNameWithoutExtension($exe)
  # Önce VAR OLAN süreçler: döndürülecek PID yalnız bunlardan farklı olanıdır.
  $before = @(Get-Process -Name $name -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
  $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  if ($isAdmin) {
    # Yükseltilmiş yardımcı uygulamayı da yönetici olarak açardı; kabuk
    # (explorer) üzerinden başlatıp normal kullanıcı yetkisine döndürüyoruz.
    Start-Process -FilePath (Join-Path $env:WINDIR 'explorer.exe') -ArgumentList ('"' + $exe + '"') | Out-Null
  } else {
    # `Split-Path -LiteralPath ... -Parent` PowerShell 5.1'de "Parameter set cannot
    # be resolved" verir ve boş dize döndürür (0.4.846'da ölçüldü): Start-Process
    # boş -WorkingDirectory ile sessizce düşüyordu, uygulama açılmıyordu. Klasör
    # .NET ile alınır.
    $dir = [System.IO.Path]::GetDirectoryName($exe)
    try {
      if ($dir) {
        Start-Process -FilePath $exe -WorkingDirectory $dir -ErrorAction Stop | Out-Null
      } else {
        Start-Process -FilePath $exe -ErrorAction Stop | Out-Null
      }
    } catch { }
  }
  # Kabuk üzerinden açılan süreç hemen görünmez: kısa süre bekle ve YENİ PID'i
  # döndür. Eski süreç yoksa 0 döner (0 = "açılmadı", "PID bilinmiyor" değil).
  for ($i = 0; $i -lt 40; $i++) {
    $new = Get-Process -Name $name -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id } | Select-Object -First 1
    if ($new) { return [int]$new.Id }
    Start-Sleep -Milliseconds 250
  }
  return 0
}

$launchedPid = 0
if ($launch -eq 1 -and $appExited) {
  # Başlatma yolu ÖNEKSİZ gelir: Start-Process `\\?\` (uzun yol) kabul etmez.
  # Kopyalama hâlâ uzun yol önekli yolları kullanır.
  $launchedPid = Start-App '@@LAUNCH_VOTEX@@'
  Start-App '@@LAUNCH_VPE@@' | Out-Null
}

$obj = [ordered]@{ ok = ($err -eq ''); code = 0; version = $version; votexBytes = $bytes; vpe = $vpeOk; dta = $dtaOk; restored = $restored; launchedPid = $launchedPid }
if ($err -ne '') {
  $obj.code = 1
  $obj.error = $err
  if ($cause -ne '' -and $cause -ne $err) { $obj.cause = $cause }
}
($obj | ConvertTo-Json -Compress) | Set-Content -LiteralPath $result -Encoding ascii -Force
"#;

/// PowerShell tek tırnaklı dize: yalnız `'` ikiye katlanır.
fn ps_lit(text: &str) -> String {
    text.replace('\'', "''")
}

/// Başlatma yolu: `Start-Process` `\\?\` (uzun yol) önekini kabul etmez ve
/// hata `SilentlyContinue` altında sessiz kalır (0.4.846'da ölçüldü: geri
/// dönüşten sonra uygulama açılmıyordu). Kopyalama yolları önekli kalır.
fn launch_path(p: &Path) -> String {
    let s = p.to_string_lossy().into_owned();
    if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        return format!(r"\\{rest}");
    }
    if let Some(rest) = s.strip_prefix(r"\\?\") {
        // Yalnız sürücü harfli yol (\\?\C:\...) çevrilir; `Volume{...}` gibi
        // diğer uzun yol biçimleri olduğu gibi kalır (çevirisi yok).
        let b = rest.as_bytes();
        if b.len() > 2
            && b[0].is_ascii_alphabetic()
            && b[1] == b':'
            && (b[2] == b'\\' || b[2] == b'/')
        {
            return rest.to_string();
        }
    }
    s
}

fn update_helper_script(spec: HelperSpec<'_>) -> String {
    let (dta_stage, dta_dest) = match spec.dta {
        Some(d) => (
            d.stage.to_string_lossy().into_owned(),
            d.dest.to_string_lossy().into_owned(),
        ),
        None => (String::new(), String::new()),
    };
    HELPER_TEMPLATE
        .replace("@@STAGE_VOTEX@@", &ps_lit(&spec.stage_votex.to_string_lossy()))
        .replace("@@DEST_VOTEX@@", &ps_lit(&spec.dest_votex.to_string_lossy()))
        .replace("@@PREV_VOTEX@@", &ps_lit(&spec.prev_votex.to_string_lossy()))
        .replace("@@INJECT@@", &ps_lit(spec.inject))
        .replace("@@STAGE_META@@", &ps_lit(&spec.stage_meta.to_string_lossy()))
        .replace("@@DEST_META@@", &ps_lit(&spec.dest_meta.to_string_lossy()))
        .replace("@@STAGE_VPE@@", &ps_lit(&spec.stage_vpe.to_string_lossy()))
        .replace("@@DEST_VPE@@", &ps_lit(&spec.dest_vpe.to_string_lossy()))
        .replace("@@DTA_STAGE@@", &ps_lit(&dta_stage))
        .replace("@@DTA_DEST@@", &ps_lit(&dta_dest))
        .replace("@@NSIS_DEST@@", &ps_lit(spec.nsis_dest))
        .replace("@@RESULT@@", &ps_lit(&spec.result.to_string_lossy()))
        .replace("@@STARTED@@", &ps_lit(&spec.started.to_string_lossy()))
        .replace("@@APP_PID@@", &spec.app_pid.to_string())
        .replace("@@WAIT_FOR_EXIT@@", if spec.wait_for_exit { "1" } else { "0" })
        .replace("@@LAUNCH@@", if spec.launch { "1" } else { "0" })
        .replace("@@VERSION@@", &ps_lit(spec.version))
        .replace("@@LAUNCH_VOTEX@@", &ps_lit(&launch_path(spec.dest_votex)))
        .replace("@@LAUNCH_VPE@@", &ps_lit(&launch_path(spec.dest_vpe)))
}

/// Klasör yazılabiliyor mu? Program Files gibi korumalı yerlerde kopyalama
/// yönetici izni ister — güncelleme bunu ÖNCEDEN bilir ve UAC ister.
fn dir_writable(dir: &Path) -> bool {
    let probe = dir.join(format!(".votex_write_probe_{}", std::process::id()));
    match fs::OpenOptions::new().write(true).create_new(true).open(&probe) {
        Ok(_) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

/// UAC sarmalayıcısı: yükseltilmiş yardımcıyı AppInfo başlatır. Argüman satırı
/// TEK dize olarak verilir (Start-Process bir diziyi tırnaksız birleştirir ve
/// boşluklu yolları bozar).
fn elevation_wrapper(helper: &Path) -> String {
    format!(
        "$helper = '{helper}'\n$args = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"' + $helper + '\"'\nStart-Process -FilePath 'powershell.exe' -ArgumentList $args -Verb RunAs -WindowStyle Hidden\n",
        helper = ps_lit(&helper.to_string_lossy())
    )
}

/// Yardımcıyı penceresiz başlatır. `DETACHED_PROCESS` KULLANILMAZ: konsolsuz
/// PowerShell hiçbir şey yazmadan çıkıyor (ölçüldü); `CREATE_NO_WINDOW` hem
/// pencere açmaz hem de ebeveyn kapandıktan sonra sürer.
fn launch_update_helper(ps1: &Path) -> Result<std::process::Child, String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let mut cmd = Command::new("powershell.exe");
        cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File"]);
        cmd.arg(ps1);
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd.spawn()
            .map_err(|e| format!("Güncelleyici başlatılamadı: {e}"))
    }
    #[cfg(not(windows))]
    {
        let _ = ps1;
        Err("Güncelleme yalnız Windows'ta uygulanır".into())
    }
}

fn apply_update_inner(
    package_dir: Option<&str>,
    target_dir: Option<&Path>,
    current_version: &str,
    launch: bool,
    persist_settings: bool,
) -> Result<ApplyUpdateResult, String> {
    let dir = if let Some(p) = package_dir.filter(|s| !s.trim().is_empty()) {
        PathBuf::from(p)
    } else {
        find_package_dir().ok_or_else(|| "Güncelleme paketi bulunamadı".to_string())?
    };
    let m = read_manifest(&dir)?;
    // Yardımcı betik AYRI bir süreçte koşar: göreli yollar onun çalışma
    // klasörüne göre çözülürdü. Bu yüzden hedefler MUTLAK yola çevrilir.
    let target_abs = target_dir.map(|t| fs::canonicalize(t).unwrap_or_else(|_| t.to_path_buf()));
    let target_dir = target_abs.as_deref();
    let isolated = target_dir.is_some();

    let votex_src = {
        let p = dir.join(&m.files.votex);
        if p.is_file() {
            p
        } else {
            let alt = dir.join("votex.exe");
            if alt.is_file() {
                alt
            } else {
                return Err(format!("{} bulunamadı", m.files.votex));
            }
        }
    };
    let vpe_src = {
        let p = dir.join(&m.files.vpe);
        if p.is_file() {
            Some(p)
        } else {
            let alt = dir.join("VotexProb.exe");
            if alt.is_file() {
                Some(alt)
            } else {
                None
            }
        }
    };

    let (stage, dest_votex, dest_vpe) = if let Some(target) = target_dir {
        (
            target.join("_update_staging"),
            target.join("Votex.exe"),
            target.join("VotexProb.exe"),
        )
    } else {
        let (votex, vpe) = install_targets();
        (staging_dir(), votex, vpe)
    };
    fs::create_dir_all(&stage).map_err(|e| e.to_string())?;
    // DTA arayüzü: izole postflight (release sınaması) GERÇEK DTA'ya dokunmaz;
    // canlı uygulamada yük hash doğrulandıktan sonra stage'e çıkar.
    let dta = match if isolated { None } else { dta_install_dir() } {
        Some(dest) => stage_dta_payload(&m, &dir, &stage, &dest)?,
        None => None,
    };
    // Karar: uygulama sürümü yeni DEĞİLSE yine de DTA arayüzü yenilenebilir
    // (ör. uygulama kanaldan güncellenmiş, DTA işareti eski kalmış). İkisi de
    // yoksa "zaten güncel". İkili aynıysa kopyalanması zararsızdır (aynı bayt).
    if !version_newer(&m.version, current_version) && dta.is_none() {
        return Ok(ApplyUpdateResult {
            ok: false,
            message: format!("Zaten güncel ({current_version})"),
            restart_required: false,
        });
    }
    let stage_votex = stage.join("Votex.exe");
    fs::copy(&votex_src, &stage_votex).map_err(|e| format!("VOTEX kopya: {e}"))?;
    stage_build_meta(&stage, m.source.as_ref()).map_err(|e| format!("build_meta: {e}"))?;
    let stage_vpe = stage.join("VotexProb.exe");
    if let Some(ref src) = vpe_src {
        fs::copy(src, &stage_vpe).map_err(|e| format!("VPE kopya: {e}"))?;
    }

    if let Some(parent) = dest_votex.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    if let Some(parent) = dest_vpe.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    // Ayrıca NSIS yolu varsa (eski `%LOCALAPPDATA%\Votex` kurulumu).
    let nsis_dest = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .map(|b| b.join("Votex").join("votex.exe"))
        .filter(|p| !isolated && !crate::app_identity::is_artemis() && p.parent().map(|d| d.is_dir()).unwrap_or(false))
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default();

    // Güncelleme yardımcısı: .bat yerine PowerShell çalıştırılır.
    //
    //  • Yollar `-LiteralPath` ile kullanılır: tırnak, boşluk ve uzun ad
    //    sorun çıkarmaz (eski bat `\\?\` önekli yolları cmd'nin `copy`
    //    komutuna veriyordu).
    //  • Hedef klasör yazılamıyorsa (Program Files) yardımcı UAC ile
    //    YÜKSELTİLİR. Yükseltilmiş süreci AppInfo başlattığı için uygulama
    //    kapansa da kopyalamayı bitirir.
    //  • Uygulamayı isimle öldürmek yerine KENDİ PID'imiz beklenir: başka bir
    //    kurulumdaki Votex.exe'ye dokunulmaz.
    let result = stage.join("apply_update.result.json");
    let started = stage.join("apply_update.started.txt");
    let _ = fs::remove_file(&result);
    let _ = fs::remove_file(&started);
    let ps1 = stage.join("apply_update.ps1");
    // Yedek stage'de durur: hedef klasör kilitli olsa bile yazılabilir ve
    // geri dönüş aynı yardımcı süreçte yapılır. Sınama enjeksiyonu YALNIZ
    // ortam değişkeniyle açılır; normal koşuda boş dizedir.
    let prev_votex = stage.join("Votex.exe.prev");
    let inject = std::env::var("VOTEX_UPDATE_HELPER_INJECT").unwrap_or_default();
    let stage_meta = stage.join("build_meta.json");
    let dest_meta = dest_votex.with_file_name("build_meta.json");
    let dta_note = match dta.as_ref() {
        Some(d) => match d.from.as_deref() {
            Some(f) => format!(" · DTA arayüzü {f} → {}", d.to),
            None => format!(" · DTA arayüzü → {} ({} dosya)", d.to, d.files),
        },
        None => String::new(),
    };
    let ps1_body = update_helper_script(HelperSpec {
        stage_votex: &stage_votex,
        dest_votex: &dest_votex,
        prev_votex: &prev_votex,
        inject: &inject,
        stage_meta: &stage_meta,
        dest_meta: &dest_meta,
        stage_vpe: &stage_vpe,
        dest_vpe: &dest_vpe,
        dta: dta.as_ref(),
        result: &result,
        started: &started,
        app_pid: std::process::id(),
        wait_for_exit: launch && !isolated,
        launch,
        version: &m.version,
        nsis_dest: &nsis_dest,
    });
    fs::write(&ps1, ps1_body).map_err(|e| format!("güncelleyici yazılamadı: {e}"))?;

    // Program Files gibi korumalı klasörlerde kopyalama yönetici izni ister.
    let elevate = !dir_writable(dest_votex.parent().unwrap_or_else(|| Path::new(".")));
    let launcher = if elevate {
        let wrapper = stage.join("apply_update.elevate.ps1");
        fs::write(&wrapper, elevation_wrapper(&ps1))
            .map_err(|e| format!("yönetici başlatıcısı yazılamadı: {e}"))?;
        wrapper
    } else {
        ps1.clone()
    };
    let mut child = launch_update_helper(&launcher)?;
    // Yardımcı hazır olduğunu işaretler. İşaret gelmeden uygulama KAPATILMAZ:
    // UAC reddedilirse operatör boş ekranla kalmaz, hatayı görür.
    let deadline = Instant::now() + Duration::from_secs(180);
    let mut ready = started.is_file();
    while !ready && Instant::now() < deadline {
        // Yükseltilmiş modda başlatıcı (UAC sonrası) hemen çıkar; asıl yardımcı
        // ayrı süreçtir. Bu yüzden işaret gelene kadar deadline'a kadar bekle.
        if !elevate {
            if let Ok(Some(_)) = child.try_wait() {
                std::thread::sleep(Duration::from_millis(500));
                ready = started.is_file();
                break;
            }
        }
        std::thread::sleep(Duration::from_millis(150));
        ready = started.is_file();
    }
    if !ready {
        return Err(if elevate {
            "Yönetici izni (UAC) verilmedi — güncelleme uygulanmadı".to_string()
        } else {
            "Güncelleme yardımcısı başlatılamadı — güncelleme uygulanmadı".to_string()
        });
    }

    // Ayarlara paket yolunu yaz (izole postflight gerçek ayarlara dokunmaz).
    if persist_settings {
        let mut s = load_settings();
        s.update_package_path = dir.to_string_lossy().into_owned();
        let _ = save_settings(&s);
    }

    Ok(ApplyUpdateResult {
        ok: true,
        message: format!(
            "Güncelleme {} · {} → {}{}{}",
            if launch { "başlatıldı" } else { "kopyalanıyor" },
            current_version,
            m.version,
            dta_note,
            match (launch, elevate) {
                (false, _) => " (izole)".to_string(),
                (true, true) => " — yönetici izni onaylandı, VOTEX yeniden başlayacak".to_string(),
                (true, false) => " — VOTEX yeniden başlayacak".to_string(),
            }
        ),
        restart_required: launch,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(tag: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("votex-dta-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    fn manifest_with(version: &str, files: serde_json::Value) -> UpdateManifest {
        serde_json::from_value(serde_json::json!({
            "version": "0.4.566",
            "dtaVersion": version,
            "dtaUi": { "version": version, "dir": "DTA-UI", "files": files }
        }))
        .unwrap()
    }

    #[test]
    fn dta_payload_dir_defaults_and_root_version_falls_back() {
        let raw = serde_json::json!({
            "version": "0.4.566",
            "dtaVersion": "0.4.566",
            "dtaUi": { "files": { "ui.py": "abc" } }
        });
        let m: UpdateManifest = serde_json::from_value(raw).unwrap();
        let dta = m.dta_ui.clone().unwrap();
        assert_eq!(dta.dir, "DTA-UI");
        assert!(dta.version.is_empty());

        // read_manifest kökteki sürümü yüke taşır (tek okuma yeri dta_ui.version).
        let dir = tmp("manifest");
        fs::write(
            dir.join("manifest.json"),
            serde_json::json!({
                "version": "0.4.566",
                "dtaVersion": "0.4.566",
                "dtaUi": { "files": { "ui.py": "abc" } }
            })
            .to_string(),
        )
        .unwrap();
        let m = read_manifest(&dir).unwrap();
        assert_eq!(m.dta_ui.unwrap().version, "0.4.566");
    }

    #[test]
    fn safe_rel_path_stays_inside_dta_dir() {
        assert!(safe_rel_path("ui.py").is_some());
        assert!(safe_rel_path("actions/votex_chat.py").is_some());
        assert!(safe_rel_path(r"actions\weather.py").is_some());
        assert!(safe_rel_path(r"..\kacis.py").is_none());
        assert!(safe_rel_path("a/../../b.py").is_none());
        assert!(safe_rel_path("/mutlak.py").is_none());
        assert!(safe_rel_path("C:/x.py").is_none());
        assert!(safe_rel_path("").is_none());
    }

    #[test]
    fn read_dta_version_is_trimmed_and_never_invented() {
        let dir = tmp("ver");
        assert!(read_dta_version(&dir).is_none());
        fs::write(dir.join("dta_ui_version.txt"), "  0.4.566\r\n").unwrap();
        assert_eq!(read_dta_version(&dir).as_deref(), Some("0.4.566"));
        fs::write(dir.join("dta_ui_version.txt"), "  \n").unwrap();
        assert!(read_dta_version(&dir).is_none());
    }

    #[test]
    fn dta_install_target_refuses_a_repo_worktree() {
        // Depo kökünde .git, DTA bir alt klasörde (bu makinedeki gerçek durum:
        // D:\votex_Artemis\.git + D:\votex_Artemis\Derin_Tarama_Asistan).
        let repo = tmp("dta-repo");
        fs::create_dir_all(repo.join(".git")).unwrap();
        let dta = repo.join("Derin_Tarama_Asistan");
        fs::create_dir_all(&dta).unwrap();
        fs::write(dta.join("ui.py"), "print('ui')\n").unwrap();
        assert!(
            dta_install_target(&dta).is_none(),
            "depo içindeki DTA kurulum sayılmamalı"
        );
        assert!(is_git_worktree(&dta));

        // Daha derin gömülme de yakalanır.
        let deep = repo.join("a/b/Derin_Tarama_Asistan");
        fs::create_dir_all(&deep).unwrap();
        fs::write(deep.join("ui.py"), "x\n").unwrap();
        assert!(dta_install_target(&deep).is_none());

        // `.git` dosya da olabilir (worktree/submodule).
        let wt = tmp("dta-worktree");
        fs::write(wt.join(".git"), "gitdir: ../x\n").unwrap();
        let nested = wt.join("Derin_Tarama_Asistan");
        fs::create_dir_all(&nested).unwrap();
        fs::write(nested.join("ui.py"), "x\n").unwrap();
        assert!(dta_install_target(&nested).is_none());
    }

    #[test]
    fn dta_install_target_accepts_a_standalone_install() {
        let dir = tmp("dta-standalone");
        fs::write(dir.join("ui.py"), "x\n").unwrap();
        assert!(
            !is_git_worktree(&dir),
            "test ortamı: geçici klasörün üst dizinlerinde .git olmamalı"
        );
        assert_eq!(dta_install_target(&dir), Some(dir.clone()));

        // ui.py yoksa kurulum değil.
        let empty = tmp("dta-noui");
        assert_eq!(dta_install_target(&empty), None);
    }

    #[test]
    fn dev_copy_skips_the_dta_update_and_says_why() {
        let repo = tmp("skip-repo");
        fs::create_dir_all(repo.join(".git")).unwrap();
        let dta = repo.join("Derin_Tarama_Asistan");
        fs::create_dir_all(&dta).unwrap();
        fs::write(dta.join("ui.py"), "x\n").unwrap();

        let pkg = tmp("skip-pkg");
        let manifest = manifest_with("0.4.568", serde_json::json!({ "ui.py": "abc" }));
        fs::write(
            pkg.join("manifest.json"),
            serde_json::to_string(&manifest).unwrap(),
        )
        .unwrap();

        let st = probe_dir_with_target(&pkg, "0.4.568", dta_target(&dta));
        // Paketteki DTA sürümü GÖRÜNÜR (operatör neyin atlandığını bilir) ...
        assert_eq!(st.dta_available_version.as_deref(), Some("0.4.568"));
        // ... ama "yenilenecek" DEMEZ ve nedenini yazar.
        assert!(!st.dta_update_available);
        assert_eq!(st.dta_skip_reason.as_deref(), Some("devCopy"));
        assert!(st.dta_current_version.is_none());
    }

    #[test]
    fn helper_script_carries_paths_and_escapes_quotes() {
        // Program Files'ta kopyalama yönetici izni ister: yardımcı betik hedefi
        // `-LiteralPath` ile kullanmalı, tek tırnaklı dizeyi bozmamalı.
        let dta = DtaApply {
            stage: PathBuf::from(r"C:\Users\a\stage\dta"),
            dest: PathBuf::from(r"C:\DTA\ui"),
            from: None,
            to: "0.4.600".into(),
            files: 2,
        };
        let script = update_helper_script(HelperSpec {
            stage_votex: Path::new(r"C:\stage\Votex.exe"),
            dest_votex: Path::new(r"C:\Program Files\VOTEX\Votex.exe"),
            prev_votex: Path::new(r"C:\stage\Votex.exe.prev"),
            inject: "",
            stage_meta: Path::new(r"C:\stage\build_meta.json"),
            dest_meta: Path::new(r"C:\Program Files\VOTEX\build_meta.json"),
            stage_vpe: Path::new(r"C:\stage\VotexProb.exe"),
            dest_vpe: Path::new(r"C:\Users\a\Programs\VotexProb\VotexProb.exe"),
            dta: Some(&dta),
            result: Path::new(r"C:\stage\apply_update.result.json"),
            started: Path::new(r"C:\stage\apply_update.started.txt"),
            app_pid: 4242,
            wait_for_exit: true,
            launch: true,
            version: "0.4.600",
            nsis_dest: "",
        });
        assert!(script.contains(r"$destVotex = 'C:\Program Files\VOTEX\Votex.exe'"));
        assert!(script.contains("$dtaStage = 'C:\\Users\\a\\stage\\dta'"));
        assert!(script.contains("$appPid = 4242"));
        assert!(script.contains("$waitForExit = 1"));
        assert!(script.contains("$launch = 1"));
        assert!(script.contains("Copy-Item -LiteralPath"));
        assert!(script.contains("ConvertTo-Json"));
        // Kaçırılmamış bir `'` betiği bozardı: tüm yer tutucular doldurulmuş olmalı.
        assert!(!script.contains("@@"));

        let quoted = update_helper_script(HelperSpec {
            stage_votex: Path::new(r"C:\o'brien\Votex.exe"),
            dest_votex: Path::new(r"C:\d\Votex.exe"),
            prev_votex: Path::new(r"C:\o'brien\Votex.exe.prev"),
            inject: "",
            stage_meta: Path::new(r"C:\stage\build_meta.json"),
            dest_meta: Path::new(r"C:\d\build_meta.json"),
            stage_vpe: Path::new(r"C:\stage\VotexProb.exe"),
            dest_vpe: Path::new(r"C:\d\VotexProb.exe"),
            dta: None,
            result: Path::new(r"C:\stage\apply_update.result.json"),
            started: Path::new(r"C:\stage\apply_update.started.txt"),
            app_pid: 1,
            wait_for_exit: false,
            launch: false,
            version: "0.4.600",
            nsis_dest: "",
        });
        assert!(quoted.contains(r"$stageVotex = 'C:\o''brien\Votex.exe'"));
        assert!(quoted.contains("$dtaStage = ''"));
        assert!(quoted.contains("$waitForExit = 0"));
    }

    #[test]
    fn helper_takes_the_backup_before_it_touches_the_target() {
        // Yedek, kopyalamadan ÖNCE alınmalı: ters sırada eski ikili kaybolur.
        let script = update_helper_script(HelperSpec {
            stage_votex: Path::new(r"C:\stage\Votex.exe"),
            dest_votex: Path::new(r"C:\app\Votex.exe"),
            prev_votex: Path::new(r"C:\stage\Votex.exe.prev"),
            inject: "",
            stage_meta: Path::new(r"C:\stage\build_meta.json"),
            dest_meta: Path::new(r"C:\app\build_meta.json"),
            stage_vpe: Path::new(r"C:\stage\VotexProb.exe"),
            dest_vpe: Path::new(r"C:\app\VotexProb.exe"),
            dta: None,
            result: Path::new(r"C:\stage\apply_update.result.json"),
            started: Path::new(r"C:\stage\apply_update.started.txt"),
            app_pid: 1,
            wait_for_exit: false,
            launch: false,
            version: "0.4.600",
            nsis_dest: "",
        });
        assert!(script.contains(r"$prevVotex = 'C:\stage\Votex.exe.prev'"));
        let backup_at = script
            .find("(Copy-Retry $destVotex $prevVotex)")
            .expect("yedek kopyası betikte olmalı");
        let copy_at = script
            .find("Copy-Retry $stageVotex $destVotex")
            .expect("yeni ikili kopyası betikte olmalı");
        assert!(backup_at < copy_at, "önce yedek, sonra kopya");
        assert!(script.contains("Restore-Retry $prevVotex $destVotex"));
        assert!(script.contains("restored = $restored"));
        // Geri dönüş yalnız yarım kalan kopyada koşar.
        assert!(script.contains("$err -eq 'copy_votex' -or $err -eq 'size_votex'"));
        assert!(!script.contains("@@"));
        // Enjeksiyon YALNIZ ortam değişkeni dolduğunda açılır: değişken yoksa
        // `$inject` boş dizedir ve hiçbir enjeksiyon dalı eşleşmez.
        assert!(script.contains("$inject = ''"));
        // Başlatma yolu ÖNEKSİZ yazılır: `\\?\` ile Start-Process sessizce düşüyordu.
        assert!(script.contains(r"Start-App 'C:\app\Votex.exe'"));
        assert!(!script.contains(r"Start-App '\\?\"));
    }

    #[test]
    fn launch_path_drops_only_the_extended_prefix() {
        assert_eq!(
            launch_path(Path::new(r"\\?\C:\app\Votex.exe")),
            r"C:\app\Votex.exe"
        );
        assert_eq!(
            launch_path(Path::new(r"C:\app\Votex.exe")),
            r"C:\app\Votex.exe"
        );
        assert_eq!(
            launch_path(Path::new(r"\\?\UNC\srv\share\Votex.exe")),
            r"\\srv\share\Votex.exe"
        );
        // Sürücü harfi olmayan uzun yol ön eki olduğu gibi kalır (çevrilemez).
        assert_eq!(
            launch_path(Path::new(r"\\?\Volume{abc}\x\Votex.exe")),
            r"\\?\Volume{abc}\x\Votex.exe"
        );
    }

    /// Gerçek yardımcı betiği PowerShell ile koşar; hata enjeksiyonu betik
    /// metnini değiştirmez, yalnız `$inject` değişkenini doldurur.
    #[cfg(windows)]
    fn run_helper_script(
        tag: &str,
        inject: &str,
        stage_bytes: &[u8],
        old_bytes: Option<&[u8]>,
    ) -> (PathBuf, PathBuf, serde_json::Value) {
        let root = tmp(tag);
        let stage = root.join("stage");
        let app = root.join("app");
        fs::create_dir_all(&stage).unwrap();
        fs::create_dir_all(&app).unwrap();
        let stage_votex = stage.join("Votex.exe");
        fs::write(&stage_votex, stage_bytes).unwrap();
        let dest_votex = app.join("Votex.exe");
        if let Some(bytes) = old_bytes {
            fs::write(&dest_votex, bytes).unwrap();
        }
        let prev_votex = stage.join("Votex.exe.prev");
        let result = stage.join("apply_update.result.json");
        let started = stage.join("apply_update.started.txt");
        let ps1 = stage.join("apply_update.ps1");
        let script = update_helper_script(HelperSpec {
            stage_votex: &stage_votex,
            dest_votex: &dest_votex,
            prev_votex: &prev_votex,
            inject,
            stage_meta: &stage.join("build_meta.json"),
            dest_meta: &app.join("build_meta.json"),
            stage_vpe: &stage.join("VotexProb.exe"),
            dest_vpe: &app.join("VotexProb.exe"),
            dta: None,
            result: &result,
            started: &started,
            app_pid: std::process::id(),
            wait_for_exit: false,
            launch: false,
            version: "0.4.600",
            nsis_dest: "",
        });
        fs::write(&ps1, script).unwrap();
        let status = std::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"])
            .arg(&ps1)
            .status()
            .expect("powershell çalışmalı");
        assert!(status.success(), "yardımcı betik hata koduyla döndü: {status:?}");
        let text = fs::read_to_string(&result).expect("sonuç dosyası yazılmalı");
        let json: serde_json::Value = serde_json::from_str(&text).expect("sonuç JSON olmalı");
        (root, dest_votex, json)
    }

    #[cfg(windows)]
    #[test]
    fn helper_restores_the_previous_binary_when_the_copy_is_truncated() {
        let new_bytes = vec![b'N'; 4096];
        let old_bytes = vec![b'O'; 1234];
        let (root, dest, json) =
            run_helper_script("rollback-truncate", "truncate", &new_bytes, Some(&old_bytes));
        assert_eq!(json["ok"], serde_json::json!(false), "kopya yarım: {json}");
        assert_eq!(json["error"], serde_json::json!("size_votex"));
        assert_eq!(json["restored"], serde_json::json!(1));
        assert_eq!(
            fs::read(&dest).unwrap(),
            old_bytes,
            "eski ikili geri gelmeli"
        );
        assert!(
            !root.join("stage").join("Votex.exe.prev").exists(),
            "başarılı geri dönüşten sonra yedek silinir"
        );
    }

    #[cfg(windows)]
    #[test]
    fn helper_restores_the_previous_binary_when_the_copy_fails() {
        let new_bytes = vec![b'N'; 4096];
        let old_bytes = vec![b'O'; 1234];
        let (root, dest, json) =
            run_helper_script("rollback-copyfail", "copy_fail", &new_bytes, Some(&old_bytes));
        assert_eq!(json["ok"], serde_json::json!(false), "kopya hatası: {json}");
        assert_eq!(json["error"], serde_json::json!("copy_votex"));
        assert_eq!(json["restored"], serde_json::json!(1));
        assert_eq!(fs::read(&dest).unwrap(), old_bytes);
        assert!(!root.join("stage").join("Votex.exe.prev").exists());
    }

    #[cfg(windows)]
    #[test]
    fn helper_reports_restore_failed_when_the_backup_cannot_be_written_back() {
        // Kilitli yedek: Restore-Retry 40 kez dener, düşer. Sonuç sebebi ve
        // geri dönüş durumunu ayrı alanlarda taşır; yedek kanıt olarak kalır.
        let new_bytes = vec![b'N'; 4096];
        let old_bytes = vec![b'O'; 1234];
        let (root, dest, json) = run_helper_script(
            "rollback-restorefail",
            "restore_fail",
            &new_bytes,
            Some(&old_bytes),
        );
        assert_eq!(json["ok"], serde_json::json!(false), "{json}");
        assert_eq!(json["error"], serde_json::json!("restore_failed"));
        assert_eq!(json["cause"], serde_json::json!("size_votex"));
        assert_eq!(json["restored"], serde_json::json!(0));
        assert_eq!(
            fs::metadata(&dest).unwrap().len(),
            0,
            "geri yazma düştü: yarım dosya hedefte kalır"
        );
        let prev = root.join("stage").join("Votex.exe.prev");
        assert!(prev.exists(), "başarısız geri dönüşte yedek silinmez");
        assert_eq!(fs::read(&prev).unwrap(), old_bytes);
    }

    #[cfg(windows)]
    #[test]
    fn helper_removes_a_partial_copy_on_a_first_install() {
        // Eski ikili YOK: geri dönülecek dosya da yok, yarım dosya bırakılmaz.
        let new_bytes = vec![b'N'; 4096];
        let (root, dest, json) = run_helper_script("rollback-first", "truncate", &new_bytes, None);
        assert_eq!(json["ok"], serde_json::json!(false), "{json}");
        assert_eq!(json["error"], serde_json::json!("size_votex"));
        assert_eq!(json["restored"], serde_json::json!(1));
        assert!(!dest.exists(), "yarım Votex.exe bırakılmamalı");
        assert!(!root.join("stage").join("Votex.exe.prev").exists());
    }

    #[cfg(windows)]
    #[test]
    fn helper_copies_and_leaves_no_backup_on_success() {
        let new_bytes = vec![b'N'; 4096];
        let old_bytes = vec![b'O'; 1234];
        let (root, dest, json) =
            run_helper_script("rollback-ok", "", &new_bytes, Some(&old_bytes));
        assert_eq!(json["ok"], serde_json::json!(true), "{json}");
        assert_eq!(json["restored"], serde_json::json!(0));
        assert_eq!(fs::read(&dest).unwrap(), new_bytes);
        assert!(!root.join("stage").join("Votex.exe.prev").exists());
    }

    #[test]
    fn elevation_wrapper_passes_the_helper_path_as_one_quoted_argument() {
        let text = elevation_wrapper(Path::new(
            r"C:\Program Files\VOTEX\update_staging\apply_update.ps1",
        ));
        assert!(text.contains(
            r"$helper = 'C:\Program Files\VOTEX\update_staging\apply_update.ps1'"
        ));
        // Start-Process bir DİZİYİ tırnaksız birleştirir: argüman satırı tek
        // dize olmalı, boşluklu yol ancak böyle doğru geçer.
        assert!(text.contains(
            r#"$args = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $helper + '"'"#
        ));
        assert!(text.contains("-Verb RunAs"));
        assert!(elevation_wrapper(Path::new(r"C:\o'brien\x.ps1"))
            .contains(r"$helper = 'C:\o''brien\x.ps1'"));
    }

    #[test]
    fn installed_dta_reports_the_update_without_a_skip_reason() {
        let dta = tmp("inst-ok");
        assert!(
            !is_git_worktree(&dta),
            "test ortamı: geçici klasörün üst dizinlerinde .git olmamalı"
        );
        fs::write(dta.join("ui.py"), "x\n").unwrap();

        let pkg = tmp("inst-pkg");
        let manifest = manifest_with("0.4.568", serde_json::json!({ "ui.py": "abc" }));
        fs::write(
            pkg.join("manifest.json"),
            serde_json::to_string(&manifest).unwrap(),
        )
        .unwrap();

        let st = probe_dir_with_target(&pkg, "0.4.568", dta_target(&dta));
        assert_eq!(st.dta_skip_reason, None);
        assert!(
            st.dta_update_available,
            "sürüm işareti yoksa güncelleme önerilir"
        );
        assert_eq!(st.dta_available_version.as_deref(), Some("0.4.568"));

        // Sürüm işareti paketle aynıysa güncelleme yok (kapı değişmedi).
        fs::write(dta.join("dta_ui_version.txt"), "0.4.568\n").unwrap();
        let st = probe_dir_with_target(&pkg, "0.4.568", dta_target(&dta));
        assert!(!st.dta_update_available);
        assert_eq!(st.dta_current_version.as_deref(), Some("0.4.568"));
    }

    #[test]
    fn dta_payload_is_staged_only_with_matching_hashes_and_newer_version() {
        let root = tmp("stage");
        let pkg = root.join("pkg");
        fs::create_dir_all(pkg.join("DTA-UI/actions")).unwrap();
        fs::write(pkg.join("DTA-UI/ui.py"), "print('hi')\n").unwrap();
        fs::write(pkg.join("DTA-UI/actions/x.py"), "x=1\n").unwrap();
        let ui_hash = file_sha256(&pkg.join("DTA-UI/ui.py")).unwrap();
        let x_hash = file_sha256(&pkg.join("DTA-UI/actions/x.py")).unwrap();
        let m = manifest_with(
            "0.4.566",
            serde_json::json!({ "ui.py": ui_hash, "actions/x.py": x_hash }),
        );
        let dest = root.join("dta");
        fs::create_dir_all(&dest).unwrap();
        fs::write(dest.join("ui.py"), "old\n").unwrap();
        let stage = root.join("stage");
        fs::create_dir_all(&stage).unwrap();

        let plan = stage_dta_payload(&m, &pkg, &stage, &dest)
            .unwrap()
            .expect("yük stage'e çıkmalı");
        assert_eq!(plan.files, 2);
        assert_eq!(plan.to, "0.4.566");
        assert!(plan.from.is_none());
        assert_eq!(
            fs::read_to_string(stage.join("dta/dta_ui_version.txt"))
                .unwrap()
                .trim(),
            "0.4.566"
        );
        assert_eq!(
            fs::read_to_string(stage.join("dta/actions/x.py")).unwrap(),
            "x=1\n"
        );

        // Kurulu sürüm aynı → tekrar uygulanmaz.
        fs::write(dest.join("dta_ui_version.txt"), "0.4.566\n").unwrap();
        assert!(stage_dta_payload(&m, &pkg, &stage, &dest)
            .unwrap()
            .is_none());

        // Bozuk dosya hash'i kopyalanmadan DURUR.
        let bad = manifest_with("0.4.567", serde_json::json!({ "ui.py": "0".repeat(64) }));
        let err = stage_dta_payload(&bad, &pkg, &stage, &dest).unwrap_err();
        assert!(err.contains("sha256"), "{err}");

        // Yoldan kaçış denemesi reddedilir.
        let escape = manifest_with("0.4.567", serde_json::json!({ "../kacis.py": x_hash }));
        let err = stage_dta_payload(&escape, &pkg, &stage, &dest).unwrap_err();
        assert!(err.contains("güvensiz"), "{err}");
    }

    #[test]
    fn manifest_source_reaches_the_update_screen() {
        // `source` manifestten `UpdateStatus`a geçmeli; tanımadığı alanları
        // (`dirtyFiles`) serde yok sayar — yani eski güncelleyici de bu
        // manifestle "Paket okunamadı" demez.
        let dir = tmp("source");
        fs::write(
            dir.join("manifest.json"),
            serde_json::json!({
                "version": "0.4.566",
                "notes": ["not"],
                "files": { "votex": "Votex.exe" },
                "source": {
                    "gitSha": "a".repeat(40),
                    "branch": "main",
                    "dirty": true,
                    "dirtyCount": 3,
                    "dirtyFiles": ["M ui.py"]
                }
            })
            .to_string(),
        )
        .unwrap();
        let m = read_manifest(&dir).unwrap();
        assert_eq!(m.version, "0.4.566");
        assert_eq!(m.notes, vec!["not".to_string()]);

        // Güncelleme ekranı bu alanları okur: kısa SHA + KİRLİ + dosya sayısı.
        let src = m.source.as_ref().expect("source alanı okunmalı");
        assert_eq!(src.git_sha.len(), 40);
        assert_eq!(src.branch, "main");
        assert!(src.dirty);
        assert_eq!(src.dirty_count, 3);
    }

    #[test]
    fn installed_source_comes_from_build_meta_next_to_the_binary() {
        let dir = tmp("installed-meta");
        assert!(installed_source(&dir).is_none(), "dosya yokken parmak izi uydurulmaz");

        fs::write(dir.join("build_meta.json"), "{ bozuk").unwrap();
        assert!(installed_source(&dir).is_none(), "bozuk meta 'temiz' demez");

        // Kanal parmak izi taşımıyorsa `source: null` yazılır → ekran "—".
        fs::write(
            dir.join("build_meta.json"),
            serde_json::json!({ "setup": "x.exe", "source": null }).to_string(),
        )
        .unwrap();
        assert!(installed_source(&dir).is_none());

        fs::write(
            dir.join("build_meta.json"),
            serde_json::json!({
                "setup": "x.exe",
                "source": {
                    "gitSha": "b".repeat(40),
                    "branch": "main",
                    "dirty": true,
                    "dirtyCount": 5
                }
            })
            .to_string(),
        )
        .unwrap();
        let src = installed_source(&dir).expect("build_meta source okunmalı");
        assert_eq!(src.git_sha.len(), 40);
        assert_eq!(src.branch, "main");
        assert!(src.dirty);
        assert_eq!(src.dirty_count, 5);
    }

    #[test]
    fn channel_apply_stages_the_fingerprint_with_the_binary() {
        let stage = tmp("stage-meta");
        let src = SourceInfo {
            git_sha: "c".repeat(40),
            branch: "main".into(),
            dirty: false,
            dirty_count: 0,
        };
        stage_build_meta(&stage, Some(&src)).unwrap();
        assert_eq!(installed_source(&stage).unwrap().git_sha, src.git_sha);

        // Manifest parmak izsizse staged meta `source: null` olur: setup'tan kalan
        // eski SHA "kurulu kod" diye gösterilmez.
        stage_build_meta(&stage, None).unwrap();
        assert!(installed_source(&stage).is_none());
    }

    /// 0.4.797'de ölçülen hata: Program Files kurulumunda motor hedefi sabit
    /// `%LOCALAPPDATA%\Programs\VotexProb`ydı — SİSTEM > Güncelleme sahada
    /// çalışan motoru yenilemiyordu.
    #[test]
    fn install_targets_follow_the_running_exe_and_its_engine() {
        let local = Path::new(r"C:\Users\a\AppData\Local");
        let exe = Path::new(r"C:\Program Files\VOTEX\Votex.exe");
        let beside = PathBuf::from(r"C:\Program Files\VOTEX\VotexProb.exe");
        let (votex, vpe) = resolve_install_targets(exe, local, |p| *p == beside);
        assert_eq!(votex, PathBuf::from(exe));
        assert_eq!(vpe, beside, "yanındaki motor yeğlenmeli (gerçek kurulum)");
    }

    #[test]
    fn install_targets_use_the_peer_artemis_install_when_engine_is_not_beside() {
        let local = Path::new(r"C:\Users\a\AppData\Local");
        let exe = Path::new(r"C:\Program Files\VOTEX\Votex.exe");
        let peer = PathBuf::from(r"C:\Program Files\VotexArtemis\VotexProb.exe");
        let (_, vpe) = resolve_install_targets(exe, local, |p| *p == peer);
        assert_eq!(vpe, peer, "kardeş VotexArtemis kurulumu da hedeflenir");
    }

    #[test]
    fn install_targets_fall_back_to_localappdata_when_no_engine_is_installed() {
        let local = Path::new(r"C:\Users\a\AppData\Local");
        let exe = Path::new(r"D:\votex_Artemis\target\release\votex-elic.exe");
        let (votex, vpe) = resolve_install_targets(exe, local, |_| false);
        assert_eq!(votex, PathBuf::from(exe), "hedef çalışan ikilinin kendisidir");
        assert_eq!(
            vpe,
            PathBuf::from(r"C:\Users\a\AppData\Local\Programs\VotexProb\VotexProb.exe")
        );
    }

    #[test]
    fn install_targets_prefer_the_engine_beside_the_exe_over_the_peer_install() {
        let local = Path::new(r"C:\Users\a\AppData\Local");
        let exe = Path::new(r"C:\Program Files\VOTEX\Votex.exe");
        let beside = PathBuf::from(r"C:\Program Files\VOTEX\VotexProb.exe");
        let peer = PathBuf::from(r"C:\Program Files\VotexArtemis\VotexProb.exe");
        let (_, vpe) = resolve_install_targets(exe, local, |p| *p == beside || *p == peer);
        assert_eq!(vpe, beside);
    }
}
