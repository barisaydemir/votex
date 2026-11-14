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
    let votex = local.join("Programs").join("VOTEX").join("Votex.exe");
    let vpe = local
        .join("Programs")
        .join("VotexProb")
        .join("VotexProb.exe");
    // Çalışan exe farklı yerdeyse onu da hedefle
    let votex = std::env::current_exe().unwrap_or(votex.clone()).canonicalize().unwrap_or(votex);
    (votex, vpe)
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

    // Ayrıca NSIS yolu varsa
    let nsis = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .map(|b| b.join("Votex").join("votex.exe"));

    // .bat uygulama kapandıktan sonra çalışır: yalnız KENDİ sürecini kapatır;
    // Artemis kurulumu Votex.exe'ye (diğer program) dokunmaz.
    let (taskkill_app, taskkill_app_lower) = if isolated {
        (
            "rem izole postflight: calisan uygulama kapatilmaz",
            "rem izole postflight: VotexProb kapatilmaz",
        )
    } else if crate::app_identity::is_artemis() {
        (
            "taskkill /IM VotexArtemis.exe /F >nul 2>&1",
            "rem Artemis: Votex.exe (diger program) kapatilmaz",
        )
    } else {
        (
            "taskkill /IM Votex.exe /F >nul 2>&1",
            "taskkill /IM votex.exe /F >nul 2>&1",
        )
    };

    let bat = stage.join("apply_update.bat");
    // Kalıcı sonuç: batch kopyalama bittikten sonra bunu yazar. Postflight
    // yalnız hedef hash'ini beklemek zorunda kalmaz; kopyalama hatası da
    // (kilitli hedef, boş dosya, eksik VPE) burada görünür.
    let result = stage.join("apply_update.result.json");
    let _ = fs::remove_file(&result);
    // DTA kopyası uygulama kapandıktan sonra koşar; dosya kilitliyse (DTA hâlâ
    // açık) 6 kez denenir. Başarısızlık TÜM güncellemeyi `copy_dta` ile
    // düşürür: "uygulama yenilendi, arayüz eski kaldı" sessizce geçmesin.
    let dta_copy = match dta.as_ref() {
        Some(d) => format!(
            "set \"DTA_OK=0\"\nif not exist \"{stage}\\ui.py\" goto :dta_done\nif not exist \"{dest}\\ui.py\" goto :dta_done\nset \"DTA_TRY=0\"\n:copy_dta\nxcopy /E /Y /I /Q \"{stage}\\*\" \"{dest}\" >nul\nif not errorlevel 1 (set \"DTA_OK=1\" & goto :dta_done)\nset /a DTA_TRY+=1\nif %DTA_TRY% GEQ 6 (set \"COPY_ERROR=copy_dta\" & goto :finish)\ntimeout /t 2 /nobreak >nul\ngoto :copy_dta\n:dta_done",
            stage = d.stage.display(),
            dest = d.dest.display()
        ),
        None => "set \"DTA_OK=0\"\nrem DTA yuku yok — arayuz guncellenmedi".to_string(),
    };
    let dta_note = match dta.as_ref() {
        Some(d) => match d.from.as_deref() {
            Some(f) => format!(" · DTA arayüzü {f} → {}", d.to),
            None => format!(" · DTA arayüzü → {} ({} dosya)", d.to, d.files),
        },
        None => String::new(),
    };
    let bat_body = format!(
        r#"@echo off
setlocal EnableExtensions
set "RESULT={result}"
set "COPY_ERROR="
set "VPE_COPIED=0"
set "SRC_V=0"
set "DST_V=0"
echo VOTEX guncelleme uygulanıyor...
timeout /t 2 /nobreak >nul
{taskkill_app}
{taskkill_app_lower}
taskkill /IM VotexProb.exe /F >nul 2>&1
timeout /t 1 /nobreak >nul
if exist "{dest_v}\*" (set "COPY_ERROR=target_dir" & goto :finish)
for %%A in ("{stage_v}") do set "SRC_V=%%~zA"
if "%SRC_V%"=="0" (set "COPY_ERROR=empty_votex" & goto :finish)
copy /y "{stage_v}" "{dest_v}" >nul
if errorlevel 1 (set "COPY_ERROR=copy_votex" & goto :finish)
for %%A in ("{dest_v}") do set "DST_V=%%~zA"
if not "%DST_V%"=="%SRC_V%" (set "COPY_ERROR=size_votex" & goto :finish)
if not exist "{stage_m}" goto :meta_done
copy /y "{stage_m}" "{dest_m}" >nul
:meta_done
if not exist "{stage_p}" goto :vpe_done
for %%A in ("{stage_p}") do set "SRC_P=%%~zA"
if "%SRC_P%"=="0" (set "COPY_ERROR=empty_vpe" & goto :finish)
copy /y "{stage_p}" "{dest_p}" >nul
if errorlevel 1 (set "COPY_ERROR=copy_vpe" & goto :finish)
for %%A in ("{dest_p}") do set "DST_P=%%~zA"
if not "%DST_P%"=="%SRC_P%" (set "COPY_ERROR=size_vpe" & goto :finish)
set "VPE_COPIED=1"
:vpe_done
{dta_copy}
{nsis_copy}
:finish
if not "%COPY_ERROR%"=="" goto :failed
>"%RESULT%" echo {{"ok":true,"code":0,"version":"{ver}","votexBytes":%DST_V%,"vpe":%VPE_COPIED%,"dta":%DTA_OK%}}
echo [OK] Surum {ver}
{start_lines}
endlocal
exit /b 0
:failed
>"%RESULT%" echo {{"ok":false,"code":1,"version":"{ver}","votexBytes":%DST_V%,"vpe":%VPE_COPIED%,"dta":%DTA_OK%,"error":"%COPY_ERROR%"}}
echo [FAIL] Surum {ver} · %COPY_ERROR%
{failure_lines}
endlocal
exit /b 1
"#,
        result = result.display(),
        stage_v = stage_votex.display(),
        dest_v = dest_votex.display(),
        stage_p = stage_vpe.display(),
        dest_p = dest_vpe.display(),
        stage_m = stage.join("build_meta.json").display(),
        dest_m = dest_votex.with_file_name("build_meta.json").display(),
        ver = m.version,
        taskkill_app = taskkill_app,
        taskkill_app_lower = taskkill_app_lower,
        dta_copy = dta_copy,
        start_lines = if launch {
            format!("start \"\" \"{0}\"\nif exist \"{1}\" start \"\" \"{1}\"", dest_votex.display(), dest_vpe.display())
        } else {
            "rem izole postflight: yeni uygulama baslatilmaz".to_string()
        },
        // Kopyalama hatasında uygulama kapalı kalmasın: eski binary yerinde
        // duruyorsa yeniden açılır (hedef klasörse Explorer açma).
        failure_lines = if launch {
            format!(
                "if exist \"{0}\" if not exist \"{0}\\*\" start \"\" \"{0}\"",
                dest_votex.display()
            )
        } else {
            "rem izole postflight: hata sonrasi uygulama baslatilmaz".to_string()
        },
        // Artemis hiçbir yere Votex.exe yazmaz (NSIS yolu diger programa aittir).
        nsis_copy = if isolated || crate::app_identity::is_artemis() {
            String::new()
        } else {
            nsis
            .as_ref()
            .map(|p| {
                if p.parent().map(|d| d.is_dir()).unwrap_or(false) {
                    format!(
                        "if exist \"{0}\" copy /y \"{1}\" \"{0}\" >nul\nif exist \"{2}\" copy /y \"{1}\" \"{2}\" >nul",
                        p.display(),
                        stage_votex.display(),
                        p.with_file_name("Votex.exe").display()
                    )
                } else {
                    String::new()
                }
            })
            .unwrap_or_default()
        }
    );
    fs::write(&bat, bat_body).map_err(|e| e.to_string())?;

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        Command::new("cmd")
            .args(["/C", &bat.to_string_lossy()])
            .creation_flags(CREATE_NO_WINDOW | DETACHED_PROCESS)
            .spawn()
            .map_err(|e| format!("Güncelleyici başlatılamadı: {e}"))?;
    }
    #[cfg(not(windows))]
    {
        Command::new("sh")
            .arg("-c")
            .arg(format!("sleep 2; cp '{}' '{}'", stage_votex.display(), dest_votex.display()))
            .spawn()
            .map_err(|e| e.to_string())?;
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
            if launch { " — VOTEX kapanacak" } else { " (izole)" }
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
}
