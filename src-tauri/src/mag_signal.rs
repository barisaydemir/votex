//! Canlı manyetik sinyal — eğim, yerçekimine hizalı çözümleme ve taban sapması.
//!
//! Cihazın 12 sütunlu ham satırı (`SensorData`) buradan geçer; çıktı tek bir
//! `MagSignalReading`tir (eğim + düşey/yatay çözümleme + taban ve sapma).
//!
//! # Dürüstlük kapıları (ÖLÇÜLDÜ — bunları geri alma)
//!
//! 1. **`|B|` eğimle "düzeltilmez":** `|B| = √(x²+y²+z²)` dönmeye KAPALIDIR.
//!    Manyetik üçlüyü eğimle döndürmek uzunluğunu değiştirmez; bu yüzden
//!    "tilt-corrected magnitude" diye bir büyüklük YOKTUR. Ölçüldü
//!    (`reports/manyetik-analiz/latest.md`): yerçekimine hizalama sonrası |B|
//!    farkı `0,00e+00`; gerçek kayıtlarda eğim ↔ ham |B| korelasyonu
//!    −0,55…+0,56 görünürken eğim ↔ **temizlenmiş anomali** yalnız −0,16…+0,16
//!    ve eğim ↔ **düşey bileşen** ≤0,08. Yani görünen eşleşme eğimin |B|'ye
//!    binmesi değil, ikisinin tarama boyunca birlikte değişmesidir.
//!    `compensate` bu yüzden bir *dönme*dir, bir *düzeltme* değil: düşey ve
//!    yatay bileşeni ayırır (gradyometre operatörünün okuduğu kanal düşeydir),
//!    büyüklüğü değiştirmez. Skoru bu modülden "eğim gürültüsü giderilmiş"
//!    diye sunma.
//! 2. **Asıl giderilebilen artefakt seviye kaymasıdır** (pas geçişleri arasında
//!    aynı nokta 100–1 100 nT kayıyor): tabanı koşan medyanla izlemek ölçüldü —
//!    sağlam sd azalması 10 kayıtta **%23,5–54,0**. Skor bu sapmayı okur.
//! 3. **Ölçek yoksa sayı uydurulmaz:** pencere sabitse (nicemlenmiş tek değer)
//!    MAD de sıfır olur; IQR yedeği de sıfırsa `z`/`score` `None` döner ve
//!    `scale_measured = false` yazılır (`Number(null)=0` tuzağının Rust
//!    karşılığı). Tek sıçramalı seride MAD kaybolduğu için IQR yedeği ŞARTTIR.
//! 4. **Pencere dolmadan skor YOK** (`ready = false`): 3 satırdan anomali
//!    skoru üretmek ölçüm değil gürültüdür.
//! 5. **Etiket (ground truth) yok:** `score` 0–100 görece bir göstergedir,
//!    "burada gömü var" demez; eşik/gömü iddiası analiz katmanının işidir.
//!
//! # Kapsam (ikinci kural yazmama)
//!
//! Bu modül **akış üstü** (örnek başına) tek kuraldır: eğim, çözümleme ve taban
//! sapması. Izgara/alan eşikleri (`structureTiers.robustGridStats`,
//! `ui/hybrid/lowField.js`) ve bant/düşük-alan iddiası olduğu yerde kalır —
//! buradaki skoru eşik yerine koyma. Kayıttan (dosyadan) aynı ölçüm Python
//! aracında (`scripts/magnetic_stream_analysis.py`) yapılır; iki yolun aynı
//! kaynaktan beslenmesi gerekmez, ama sayıları farklı çıkarsa SEBEBİ yazılmalı.
//!
//! Bellek: pencere ve kopya tamponu BİR KEZ ayrılır (`new`/`Default`); örnek
//! başına ayırma (allocation) yoktur.

use std::cmp::Ordering;

/// Çerçeve sözleşmesi: cihaz 12 tamsayı alan gönderir.
pub const FRAME_COLUMNS: usize = 12;

/// Tek çağrıda işlenen satır sınırı (arayüz binlerce satırı tek komutta
/// gönderirse iş kilitli tutulmasın; fazlası `ignored` sayılır, sessizce
/// yutulmaz).
pub const MAX_PUSH_ROWS: usize = 4096;

/// Koşan pencerenin varsayılan uzunluğu (örnek sayısı).
pub const DEFAULT_WINDOW: usize = 31;
/// Skor üretmek için gereken en az örnek (pencere dolmadan ölçüm yok).
pub const DEFAULT_MIN_SAMPLES: usize = 9;
/// `z` tam ölçek: 6σ → 100 puan.
pub const DEFAULT_Z_FULL: f32 = 6.0;
/// İvme referansı verildiğinde izin verilen bağıl sapma (kayıtlarda |acc| CV
/// %1,5–5,7 olduğu için %15 rahat bir kapıdır).
pub const DEFAULT_ACCEL_TOLERANCE_RATIO: f32 = 0.15;

pub const MIN_WINDOW: usize = 3;
/// Pencere üst sınırı: daha uzun pencere canlı göstergede seviye kaymasını
/// geciktirir (medyan ancak yarısı geçince döner).
pub const MAX_WINDOW: usize = 129;

/// MAD → σ katsayısı (normal dağılım için 1,4826).
pub const MAD_TO_SIGMA: f32 = 1.4826;
/// IQR → σ katsayısı (1,349) — MAD sıfır olduğunda yedek ölçek.
pub const IQR_TO_SIGMA: f32 = 1.349;

/// 3 boyutlu f32 vektör (harici bağımlılık yok; `nalgebra` API'sine taşınacaksa
/// `Vector3<f32>` ile bire bir değiştirilebilir).
pub type Vec3 = [f32; 3];

#[inline]
pub fn dot(a: Vec3, b: Vec3) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

#[inline]
pub fn norm(a: Vec3) -> f32 {
    dot(a, a).sqrt()
}

/// Birim vektör; sıfır/NaN/∞ için `None` (yön uydurulmaz).
pub fn normalize(a: Vec3) -> Option<Vec3> {
    let n = norm(a);
    if n.is_finite() && n > 1e-6 {
        Some([a[0] / n, a[1] / n, a[2] / n])
    } else {
        None
    }
}

fn sort_asc(values: &mut [f32]) {
    values.sort_unstable_by(|a, b| a.partial_cmp(b).unwrap_or(Ordering::Equal));
}

/// Sıralı dilimin medyanı (çift sayıda iki ortanın ortalaması).
fn median_sorted(sorted: &[f32]) -> f32 {
    let n = sorted.len();
    if n == 0 {
        return f32::NAN;
    }
    if n % 2 == 0 {
        0.5 * (sorted[n / 2 - 1] + sorted[n / 2])
    } else {
        sorted[n / 2]
    }
}

/// Sıralı dilimde yüzdelik — **en yakın sıra** (interpolasyon yok; yöntem
/// yazılıdır, sayı türetilmez).
fn percentile_sorted(sorted: &[f32], num: usize, den: usize) -> f32 {
    let n = sorted.len();
    if n == 0 {
        return f32::NAN;
    }
    let idx = (((n - 1) * num) + den / 2) / den;
    sorted[idx.min(n - 1)]
}

/// Ham satır ayrıştırma hatası — kırpılmış satır DOLDURULMAZ.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ParseError {
    /// Alan sayısı 12 değil (kırpılmış BLE satırı: gerçek vakada 11 alan).
    FieldCount(usize),
    /// Alan sayısal değil.
    NotANumber(usize),
}

impl std::fmt::Display for ParseError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ParseError::FieldCount(n) => write!(f, "alan sayısı {n} (12 beklenirdi)"),
            ParseError::NotANumber(i) => write!(f, "{}. alan sayısal değil", i + 1),
        }
    }
}

impl std::error::Error for ParseError {}

/// Yapılandırma hatası.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ConfigError {
    WindowRange(usize),
    MinSamplesRange(usize),
    BadTolerance,
}

impl std::fmt::Display for ConfigError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ConfigError::WindowRange(n) => write!(
                f,
                "pencere {n} — {MIN_WINDOW}…{MAX_WINDOW} aralığında olmalı"
            ),
            ConfigError::MinSamplesRange(n) => {
                write!(f, "en az örnek {n} — {MIN_WINDOW}…pencere aralığında olmalı")
            }
            ConfigError::BadTolerance => write!(f, "ivme toleransı 0'dan büyük olmalı"),
        }
    }
}

impl std::error::Error for ConfigError {}

/// Cihazın 12 sütunlu ham çerçevesi.
///
/// Sütun anlamları operatörün onayı + ölçülen envanterdendir
/// (`reports/cihaz-alanlari/latest.md`): 1-3 yerçekimi vektörü, 4-6 manyetik
/// anomali kanalı, 7-9 sabit büyüklüklü yön üçlüsü, 10 sayaç, 11 boş, 12 paket.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SensorData {
    pub columns: [f32; FRAME_COLUMNS],
}

impl SensorData {
    /// Satırı ayrıştır: ayırıcı `,` ya da boşluk/sekme; sondaki tek boş alan
    /// (satır sonu virgülü) düşürülür, kalan alan sayısı 12 değilse REDDEDİLİR.
    ///
    /// Kırpılmış satır burada elenir ve ÇAĞIRAN onu sayar — doldurulmuş bir 12
    /// alan asla üretilmez (uydurma değer yok).
    pub fn parse(line: &str) -> Result<Self, ParseError> {
        let trimmed = line.trim();
        let use_comma = trimmed.contains(',');
        let mut fields: Vec<&str> = if use_comma {
            trimmed.split(',').map(str::trim).collect()
        } else {
            trimmed.split_whitespace().collect()
        };
        // Satır sonu ayırıcısı: yalnız SONDAKİ boş alan düşürülür. Ölçüldü:
        // gerçek kırpılmış satır `-13,…,0,` 11 GERÇEK alan + sondaki virgüldür
        // (12 alan görünür) — bu kural düşürülmeden kırpılmış satır "boş alan"
        // diye NotANumber veriyordu; kural sonrası 11 alan kalır ve satır
        // FieldCount(11) ile REDDEDİLİR (doldurulmaz).
        if fields.len() > 1 && fields.last().is_some_and(|f| f.is_empty()) {
            fields.pop();
        }
        if fields.len() != FRAME_COLUMNS {
            return Err(ParseError::FieldCount(fields.len()));
        }
        let mut columns = [0.0f32; FRAME_COLUMNS];
        for (i, field) in fields.iter().enumerate() {
            let value: f32 = field.parse().map_err(|_| ParseError::NotANumber(i))?;
            if !value.is_finite() {
                return Err(ParseError::NotANumber(i));
            }
            columns[i] = value;
        }
        Ok(SensorData { columns })
    }

    /// Adlandırılmış kurulum: rol eşlemesi varsayılandan farklıysa (arayüz
    /// sütunları eşliyor) değerler bu sırayla verilir.
    #[allow(clippy::too_many_arguments)]
    pub fn from_parts(
        acc: Vec3,
        mag: Vec3,
        aux: Vec3,
        counter: f32,
        reserved: f32,
        packet: f32,
    ) -> Self {
        let mut columns = [0.0f32; FRAME_COLUMNS];
        columns[0..3].copy_from_slice(&acc);
        columns[3..6].copy_from_slice(&mag);
        columns[6..9].copy_from_slice(&aux);
        columns[9] = counter;
        columns[10] = reserved;
        columns[11] = packet;
        SensorData { columns }
    }

    /// Sütun 1-3 — yerçekimi referansı (uzunluk kayıtlarda ~975–1048 sabit).
    #[inline]
    pub fn acc(&self) -> Vec3 {
        [self.columns[0], self.columns[1], self.columns[2]]
    }

    /// Sütun 4-6 — manyetik anomali kanalı (ölçüldü: |B| CV %57–161).
    #[inline]
    pub fn mag(&self) -> Vec3 {
        [self.columns[3], self.columns[4], self.columns[5]]
    }

    /// Sütun 7-9 — sabit büyüklüklü yön üçlüsü (anomali kanalı DEĞİL).
    #[inline]
    pub fn aux(&self) -> Vec3 {
        [self.columns[6], self.columns[7], self.columns[8]]
    }

    /// Sütun 10 — cihaz sayacı. **Adı doğrulanmadı**: gerçek kayıtlarda tek
    /// yönlü bile değil, "ms zaman damgası" diye kullanma.
    #[inline]
    pub fn counter(&self) -> f32 {
        self.columns[9]
    }

    /// Sütun 11 — kayıtlarda tam 0.
    #[inline]
    pub fn reserved(&self) -> f32 {
        self.columns[10]
    }

    /// Sütun 12 — paket kimliği/sıra (gerçek kayıtlarda karışık artan/azalan).
    #[inline]
    pub fn packet(&self) -> f32 {
        self.columns[11]
    }
}

/// Anlık duruş açıları (radyan).
#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tilt {
    pub pitch_rad: f32,
    pub roll_rad: f32,
    pub tilt_rad: f32,
}

impl Tilt {
    /// İvmeölçerden pitch/roll/eğim.
    ///
    /// Konvansiyon AÇIK yazılıdır (cihaz çerçevesinde 3. eksen "aşağı"): birim
    /// yerçekimi `g = (−sin θ, sin φ·cos θ, cos φ·cos θ)`. Bu yüzden pitch/roll
    /// yalnız **yerçekimi baskınken** anlamlıdır.
    ///
    /// `reference` verilirse okuma `± tolerance_ratio` kapısından geçer
    /// (kayıtlarda |acc| cihazdan cihaza 975–1048; sabit bir "1g" sayısı
    /// uydurulmaz). Kapı düşerse `None` — hızlı harekette eğim ÖLÇÜLMEMİŞTİR.
    pub fn from_accel(acc: Vec3, reference: Option<f32>, tolerance_ratio: f32) -> Option<Tilt> {
        if !acc.iter().all(|c| c.is_finite()) {
            return None;
        }
        if let Some(r) = reference {
            if !(r.is_finite() && r > 0.0) {
                // Geçersiz referans sessizce yok sayılmaz: ölçüm yapılmaz.
                return None;
            }
            let tol = if tolerance_ratio.is_finite() && tolerance_ratio > 0.0 {
                tolerance_ratio
            } else {
                DEFAULT_ACCEL_TOLERANCE_RATIO
            };
            if (norm(acc) - r).abs() > tol * r {
                return None;
            }
        }
        let unit = normalize(acc)?;
        let (ux, uy, uz) = (unit[0], unit[1], unit[2]);
        let pitch = (-ux).atan2((uy * uy + uz * uz).sqrt());
        let roll = uy.atan2(uz);
        let tilt = uz.clamp(-1.0, 1.0).acos();
        Some(Tilt {
            pitch_rad: pitch,
            roll_rad: roll,
            tilt_rad: tilt,
        })
    }

    /// Manyetik vektörü yerçekimine hizalı çerçeveye **döndürür**
    /// (`R_y(pitch) · R_x(roll)`).
    ///
    /// Bu bir DÜZELTME değil bir DÖNMEdir: `|compensate(v)| == |v|` (modül
    /// dokümantasyonundaki 1. madde). Kazanç yön ayrışmasıdır — `vertical`
    /// gradyometre operatörünün okuduğu bileşendir; yaw gözlenemediği için
    /// yatay X/Y TEK BAŞINA anlamlı değildir, onun yerine `horizontal`
    /// büyüklüğü raporlanır.
    pub fn compensate(&self, v: Vec3) -> TiltCompensated {
        let (sr, cr) = self.roll_rad.sin_cos();
        let (sp, cp) = self.pitch_rad.sin_cos();
        let x1 = v[0];
        let y1 = cr * v[1] - sr * v[2];
        let z1 = sr * v[1] + cr * v[2];
        let x2 = cp * x1 + sp * z1;
        let y2 = y1;
        let z2 = -sp * x1 + cp * z1;
        TiltCompensated {
            vertical: z2,
            horizontal: (x2 * x2 + y2 * y2).sqrt(),
            magnitude: norm(v),
        }
    }
}

/// Yerçekimine hizalı çerçevedeki manyetik bileşenler.
#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TiltCompensated {
    /// Yerçekimi boyunca bileşen (gradyometre okuması).
    pub vertical: f32,
    /// Yerçekimine dik büyüklük (yaw'dan bağımsız; X/Y tek başına yazılmaz).
    pub horizontal: f32,
    /// `|B|` — dönmeden ETKİLENMEZ (kanıt: testler).
    pub magnitude: f32,
}

/// Skorun okuduğu kanal.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ScoreChannel {
    /// `|mag|` — ölçüldü: taban çıkarımı sağlam sd'yi %23,5–54,0 azaltıyor.
    /// Varsayılan budur.
    Magnitude,
    /// Yerçekimine hizalı düşey bileşen. **Ölçülen kazancı gösterilmedi**
    /// (eğim ↔ düşey korelasyonu ≤0,08) — opt-in, "daha iyi" diye sunma.
    Vertical,
}

impl ScoreChannel {
    fn pick(self, magnitude: f32, frame: Option<TiltCompensated>) -> Option<f32> {
        match self {
            ScoreChannel::Magnitude => Some(magnitude),
            ScoreChannel::Vertical => frame.map(|f| f.vertical),
        }
    }
}

/// Ölçüm yapılandırması.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct MagSignalConfig {
    /// İvme referans uzunluğu (`None` = bilinmiyor → yalnız sıfır/NaN kapısı).
    pub accel_reference: Option<f32>,
    pub accel_tolerance_ratio: f32,
    pub window: usize,
    pub min_samples: usize,
    /// `z` tam ölçeği (100 puan bu sapmaya karşılık gelir).
    pub z_full: f32,
    pub channel: ScoreChannel,
}

impl Default for MagSignalConfig {
    fn default() -> Self {
        Self {
            accel_reference: None,
            accel_tolerance_ratio: DEFAULT_ACCEL_TOLERANCE_RATIO,
            window: DEFAULT_WINDOW,
            min_samples: DEFAULT_MIN_SAMPLES,
            z_full: DEFAULT_Z_FULL,
            channel: ScoreChannel::Magnitude,
        }
    }
}

/// Bir örneğin ölçülen çıktısı.
///
/// `None` alanlar "ölçülmedi" demektir; sıfır yazıp "0 ölçüldü" demek yerine
/// yokluk yazılır (`Number(null)=0` tuzağının kapalı karşılığı).
#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MagSignalReading {
    pub sample: u64,
    /// `|mag|` — her örnekte ölçülür.
    pub magnitude: f32,
    /// `|aux|` (sütun 7-9) — oryantasyon referansı; anomali kanalı değil.
    pub aux_magnitude: f32,
    pub tilt: Option<Tilt>,
    pub frame: Option<TiltCompensated>,
    /// Skorun okuduğu değer (kanal ölçülemediyse `None`).
    pub channel_value: Option<f32>,
    pub baseline: Option<f32>,
    pub sigma: Option<f32>,
    /// Ölçeğin hangi yöntemle ölçüldüğü: `"mad"` | `"iqr"` | `"none"`.
    pub scale_method: Option<&'static str>,
    pub deviation: Option<f32>,
    pub z: Option<f32>,
    /// 0–100 görece gösterge (eşik DEĞİL).
    pub score: Option<f32>,
    pub scale_measured: bool,
    pub ready: bool,
    pub samples: usize,
    /// Skor üretmek için gereken en az örnek (kapı DEĞERİ; panel bu sayıyı
    /// kendisi uydurmasın diye ölçümün yanında taşınır).
    pub min_samples: usize,
}

/// Toplu besleme sonucu (arayüz tek çağrıda satır gönderir).
#[derive(Debug, Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MagSignalOutcome {
    /// Bu çağrıda işlenen satır sayısı.
    pub parsed: usize,
    /// Bu çağrıda reddedilen (kırpılmış/bozuk) satır sayısı.
    pub clipped: usize,
    /// Sınır (`MAX_PUSH_ROWS`) yüzünden işlenmeyen satır sayısı.
    pub ignored: usize,
    pub sample: u64,
    pub reading: Option<MagSignalReading>,
    pub last_error: Option<String>,
    /// Kaç kez taban sıfırlandı (pas/oturum başı sayacı).
    pub baseline_resets: u32,
}

/// Canlı manyetik sinyal hattı — pencere ve tamponlar bir kez ayrılır.
pub struct MagSignal {
    config: MagSignalConfig,
    ring: Vec<f32>,
    scratch: Vec<f32>,
    len: usize,
    next: usize,
    samples: u64,
    parsed_rows: u64,
    clipped_rows: u64,
    resets: u32,
    last_error: Option<String>,
}

impl Default for MagSignal {
    fn default() -> Self {
        Self::allocate(MagSignalConfig::default())
    }
}

impl MagSignal {
    /// Yapılandırmayı doğrulayarak kur.
    pub fn new(config: MagSignalConfig) -> Result<Self, ConfigError> {
        if !(MIN_WINDOW..=MAX_WINDOW).contains(&config.window) {
            return Err(ConfigError::WindowRange(config.window));
        }
        if config.min_samples < MIN_WINDOW || config.min_samples > config.window {
            return Err(ConfigError::MinSamplesRange(config.min_samples));
        }
        if !(config.accel_tolerance_ratio.is_finite() && config.accel_tolerance_ratio > 0.0) {
            return Err(ConfigError::BadTolerance);
        }
        Ok(Self::allocate(config))
    }

    fn allocate(config: MagSignalConfig) -> Self {
        let window = config.window.clamp(MIN_WINDOW, MAX_WINDOW);
        let mut fixed = config;
        fixed.window = window;
        fixed.min_samples = config.min_samples.clamp(MIN_WINDOW, window);
        Self {
            config: fixed,
            ring: vec![0.0; window],
            scratch: vec![0.0; window],
            len: 0,
            next: 0,
            samples: 0,
            parsed_rows: 0,
            clipped_rows: 0,
            resets: 0,
            last_error: None,
        }
    }

    pub fn config(&self) -> MagSignalConfig {
        self.config
    }

    /// Yapılandırmayı değiştir. Pencere ya da kanal değiştiği için taban
    /// SIFIRLANIR (eski kanalın örnekleriyle yeni kanalın sapması ölçülmez).
    pub fn set_config(&mut self, config: MagSignalConfig) -> Result<(), ConfigError> {
        let rebuilt = Self::new(config)?;
        let (samples, parsed, clipped, resets) = (
            self.samples,
            self.parsed_rows,
            self.clipped_rows,
            self.resets,
        );
        let last_error = self.last_error.clone();
        *self = rebuilt;
        self.samples = samples;
        self.parsed_rows = parsed;
        self.clipped_rows = clipped;
        self.resets = resets;
        self.last_error = last_error;
        Ok(())
    }

    /// Tabanı sıfırla — **seviye kaymasının doğru yeri burasıdır** (yeni pas
    /// geçişi / oturum başı). Her örnekte tabanı sıfırlamak sapmayı yok eder.
    pub fn reset_baseline(&mut self) {
        self.ring.iter_mut().for_each(|slot| *slot = 0.0);
        self.len = 0;
        self.next = 0;
        self.resets = self.resets.saturating_add(1);
    }

    pub fn samples(&self) -> u64 {
        self.samples
    }

    pub fn parsed_rows(&self) -> u64 {
        self.parsed_rows
    }

    pub fn clipped_rows(&self) -> u64 {
        self.clipped_rows
    }

    pub fn baseline_resets(&self) -> u32 {
        self.resets
    }

    pub fn last_error(&self) -> Option<&str> {
        self.last_error.as_deref()
    }

    /// Bir ham satırı ayrıştır ve işle. Kırpılmış satır sayılır ve `Err` döner.
    pub fn push_line(&mut self, line: &str) -> Result<MagSignalReading, ParseError> {
        match SensorData::parse(line) {
            Ok(data) => {
                self.parsed_rows = self.parsed_rows.saturating_add(1);
                Ok(self.push(&data))
            }
            Err(err) => {
                self.clipped_rows = self.clipped_rows.saturating_add(1);
                self.last_error = Some(format!("satır reddedildi: {err} — {}", preview(line)));
                Err(err)
            }
        }
    }

    /// İşlenmiş çerçeveyi besle.
    pub fn push(&mut self, data: &SensorData) -> MagSignalReading {
        self.samples = self.samples.saturating_add(1);
        let mag = data.mag();
        let magnitude = norm(mag);
        let aux_magnitude = norm(data.aux());
        let tilt = Tilt::from_accel(
            data.acc(),
            self.config.accel_reference,
            self.config.accel_tolerance_ratio,
        );
        let frame = tilt.map(|t| t.compensate(mag));
        let channel_value = self.config.channel.pick(magnitude, frame);

        let mut reading = MagSignalReading {
            sample: self.samples,
            magnitude,
            aux_magnitude,
            tilt,
            frame,
            channel_value,
            baseline: None,
            sigma: None,
            scale_method: None,
            deviation: None,
            z: None,
            score: None,
            scale_measured: false,
            ready: false,
            samples: self.len,
            min_samples: self.config.min_samples,
        };

        // Kanal ölçülemediyse (ör. düşey kanal istendi ama eğim kapısı düştü)
        // pencereye YAZILMAZ ve skor üretilmez.
        let Some(value) = channel_value else {
            return reading;
        };
        if !value.is_finite() {
            return reading;
        }

        self.ring[self.next] = value;
        self.next = (self.next + 1) % self.config.window;
        if self.len < self.config.window {
            self.len += 1;
        }
        reading.samples = self.len;
        if self.len < self.config.min_samples {
            return reading;
        }
        reading.ready = true;

        let (baseline, scale, method) = self.centre_and_scale();
        let deviation = value - baseline;
        reading.baseline = Some(baseline);
        reading.sigma = Some(scale);
        reading.scale_method = Some(method);
        reading.deviation = Some(deviation);
        if scale > 0.0 {
            let z = deviation / scale;
            reading.scale_measured = true;
            reading.z = Some(z);
            reading.score = Some(clamp01(z.abs() / self.config.z_full) * 100.0);
        }
        // `scale == 0` → ölçek YOK: z/skor `None` kalır, `scale_measured=false`.
        reading
    }

    /// Toplu besleme — sınır aşılırsa fazlası `ignored` sayılır.
    pub fn push_rows(&mut self, rows: &[String], max_rows: usize) -> MagSignalOutcome {
        let limit = max_rows.max(1).min(MAX_PUSH_ROWS.max(1));
        let mut outcome = MagSignalOutcome::default();
        for (index, row) in rows.iter().enumerate() {
            if index >= limit {
                outcome.ignored = rows.len() - limit;
                break;
            }
            match self.push_line(row) {
                Ok(reading) => {
                    outcome.parsed += 1;
                    outcome.reading = Some(reading);
                }
                Err(_) => outcome.clipped += 1,
            }
        }
        outcome.sample = self.samples;
        outcome.baseline_resets = self.resets;
        outcome.last_error = self.last_error.clone();
        outcome
    }

    /// Merkez + sağlam ölçek. MAD kaybolursa (tek sıçramalı seri) IQR yedeği
    /// kullanılır; ikisi de sıfırsa ölçek YOKTUR (uydurma sayı yazılmaz).
    fn centre_and_scale(&mut self) -> (f32, f32, &'static str) {
        let len = self.len;
        self.scratch[..len].copy_from_slice(&self.ring[..len]);
        sort_asc(&mut self.scratch[..len]);
        let centre = median_sorted(&self.scratch[..len]);
        for i in 0..len {
            self.scratch[i] = (self.ring[i] - centre).abs();
        }
        sort_asc(&mut self.scratch[..len]);
        let mad = MAD_TO_SIGMA * median_sorted(&self.scratch[..len]);
        if mad > 0.0 && mad.is_finite() {
            return (centre, mad, "mad");
        }
        // IQR yedeği: değerler yine gerekir (scratch saplamalarla doluydu).
        self.scratch[..len].copy_from_slice(&self.ring[..len]);
        sort_asc(&mut self.scratch[..len]);
        let p25 = percentile_sorted(&self.scratch[..len], 1, 4);
        let p75 = percentile_sorted(&self.scratch[..len], 3, 4);
        let iqr = (p75 - p25) / IQR_TO_SIGMA;
        if iqr > 0.0 && iqr.is_finite() {
            (centre, iqr, "iqr")
        } else {
            (centre, 0.0, "none")
        }
    }
}

fn clamp01(value: f32) -> f32 {
    if !value.is_finite() {
        return 0.0;
    }
    value.clamp(0.0, 1.0)
}

/// Hata mesajına konan sınırlı satır önizlemesi (log su içinde boğulmasın).
fn preview(line: &str) -> String {
    let text = line.trim();
    if text.chars().count() <= 60 {
        return text.to_string();
    }
    let mut out: String = text.chars().take(60).collect();
    out.push('…');
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Operatörün verdiği gerçek satırlar (3 örnek).
    const SAMPLE_ROWS: [&str; 3] = [
        "19,973,64,211,114,13,38,-225,87,12515,0,258",
        "4,977,92,225,-27,39,38,-225,87,12501,0,259",
        "6,964,107,160,-203,90,40,-226,85,12501,0,258",
    ];

    /// Gerçek kayıttan KIRPILMIŞ satır (`cihaz-ble-20261027-103132-021.bin`
    /// son satırı: 11 alan).
    const CLIPPED_ROW: &str = "-13,627,803,-73,47,-48,86,-76,-164,648,0,";

    fn signal() -> MagSignal {
        MagSignal::default()
    }

    fn sample(mag: Vec3) -> SensorData {
        SensorData::from_parts([0.0, 0.0, 1035.0], mag, [0.0, 0.0, 240.0], 0.0, 0.0, 0.0)
    }

    #[test]
    fn parse_accepts_twelve_columns() {
        let first = SensorData::parse(SAMPLE_ROWS[0]).expect("12 alan");
        assert_eq!(first.acc(), [19.0, 973.0, 64.0]);
        assert_eq!(first.mag(), [211.0, 114.0, 13.0]);
        assert_eq!(first.aux(), [38.0, -225.0, 87.0]);
        assert_eq!(first.counter(), 12515.0);
        assert_eq!(first.reserved(), 0.0);
        assert_eq!(first.packet(), 258.0);
    }

    #[test]
    fn parse_tolerates_separators_and_trailing_comma() {
        let tabs = SensorData::parse("19\t973\t64\t211\t114\t13\t38\t-225\t87\t12515\t0\t258")
            .expect("sekme ayırıcı");
        assert_eq!(tabs.acc(), [19.0, 973.0, 64.0]);
        let trailing = SensorData::parse("19,973,64,211,114,13,38,-225,87,12515,0,258,")
            .expect("sondaki tek boş alan düşürülür");
        assert_eq!(trailing, tabs);
    }

    #[test]
    fn parse_rejects_clipped_row_without_padding() {
        match SensorData::parse(CLIPPED_ROW) {
            Err(ParseError::FieldCount(n)) => assert_eq!(n, 11),
            other => panic!("kırpılmış satır reddedilmeliydi: {other:?}"),
        }
    }

    #[test]
    fn parse_rejects_non_numeric_field() {
        let bad = "4,977,92,225,-27,39,38,-226,85,12501,0,abc";
        assert_eq!(SensorData::parse(bad), Err(ParseError::NotANumber(11)));
    }

    #[test]
    fn clipped_lines_are_counted_and_kept_out_of_the_frame() {
        let mut sig = signal();
        let ok = sig.push_line(SAMPLE_ROWS[0]).expect("geçerli satır");
        assert_eq!(sig.parsed_rows(), 1);
        assert_eq!(sig.clipped_rows(), 0);
        assert!((ok.magnitude - 240.16).abs() < 0.1);
        assert!(sig.push_line(CLIPPED_ROW).is_err());
        assert_eq!(sig.clipped_rows(), 1);
        assert!(sig.last_error().is_some_and(|e| e.contains("11")));
    }

    #[test]
    fn measured_triads_behave_as_documented() {
        let mut acc_magnitudes = Vec::new();
        let mut mag_magnitudes = Vec::new();
        for row in SAMPLE_ROWS {
            let data = SensorData::parse(row).unwrap();
            acc_magnitudes.push(norm(data.acc()));
            mag_magnitudes.push(norm(data.mag()));
        }
        for value in &acc_magnitudes {
            assert!(*value > 964.0 && *value < 990.0, "|acc| sabit: {value}");
        }
        let min = mag_magnitudes.iter().cloned().fold(f32::INFINITY, f32::min);
        let max = mag_magnitudes
            .iter()
            .cloned()
            .fold(f32::NEG_INFINITY, f32::max);
        assert!(max - min > 20.0, "magnetik üçlü dalgalanıyor");
    }

    #[test]
    fn tilt_gate_refuses_measurement_when_gravity_is_not_dominant() {
        let upright = Tilt::from_accel([0.0, 0.0, 1035.0], None, DEFAULT_ACCEL_TOLERANCE_RATIO)
            .expect("düz duruş");
        assert!(upright.tilt_rad.abs() < 1e-4);
        let sideways = Tilt::from_accel([1035.0, 0.0, 0.0], None, DEFAULT_ACCEL_TOLERANCE_RATIO)
            .expect("yan duruş");
        assert!((sideways.tilt_rad - std::f32::consts::FRAC_PI_2).abs() < 1e-3);
        // Sıfır okuma: yön yok.
        assert!(Tilt::from_accel([0.0, 0.0, 0.0], None, 0.15).is_none());
        assert!(Tilt::from_accel([f32::NAN, 0.0, 1.0], None, 0.15).is_none());
        // Referans verilirse kapı UYGULANIR; geçersiz referans ölçüm yapmaz.
        assert!(Tilt::from_accel([0.0, 0.0, 700.0], Some(1035.0), 0.15).is_none());
        assert!(Tilt::from_accel([0.0, 0.0, 700.0], Some(0.0), 0.15).is_none());
        assert!(Tilt::from_accel([0.0, 0.0, 1040.0], Some(1035.0), 0.15).is_some());
    }

    #[test]
    fn compensation_is_a_rotation_not_a_magnitude_change() {
        let tilts = [
            Tilt::from_accel([0.0, 0.0, 1035.0], None, 0.15).unwrap(),
            Tilt::from_accel([300.0, 120.0, 980.0], None, 0.15).unwrap(),
            Tilt::from_accel([-420.0, 610.0, 700.0], None, 0.15).unwrap(),
        ];
        let mag = [211.0, 114.0, 13.0];
        let mut verticals = Vec::new();
        for tilt in tilts {
            let out = tilt.compensate(mag);
            let relative = (out.magnitude - norm(mag)).abs() / norm(mag);
            assert!(relative < 1e-5, "|B| dönmeye kapalı (fark {relative})");
            verticals.push(out.vertical);
        }
        let spread = verticals.iter().cloned().fold(f32::NEG_INFINITY, f32::max)
            - verticals.iter().cloned().fold(f32::INFINITY, f32::min);
        assert!(spread > 1.0, "düşey bileşen duruşla DEĞİŞİR: {spread}");
        assert!(verticals[0].abs() - 13.0 < 1e-3);
    }

    #[test]
    fn gravity_lands_on_the_vertical_axis() {
        for acc in [
            [0.0, 0.0, 1035.0],
            [200.0, -300.0, 950.0],
            [-500.0, 400.0, 800.0],
        ] {
            let tilt = Tilt::from_accel(acc, None, 0.15).expect("yerçekimi baskın");
            let out = tilt.compensate(acc);
            assert!(
                out.horizontal < 1e-2 * norm(acc),
                "yatay artık sıfıra inmeli: {}",
                out.horizontal
            );
            assert!((out.vertical - norm(acc)).abs() < 1e-2 * norm(acc));
        }
    }

    #[test]
    fn score_waits_for_a_filled_window() {
        let mut sig = signal();
        for _ in 0..DEFAULT_MIN_SAMPLES - 1 {
            let reading = sig.push(&sample([300.0, 400.0, 500.0]));
            assert!(!reading.ready);
            assert_eq!(reading.score, None);
            assert_eq!(reading.baseline, None);
        }
        let ready = sig.push(&sample([310.0, 400.0, 500.0]));
        assert!(ready.ready);
        assert_eq!(ready.samples, DEFAULT_MIN_SAMPLES);
        assert_eq!(ready.min_samples, DEFAULT_MIN_SAMPLES);
        assert!(ready.baseline.is_some());
    }

    /// Gerçek artefakt: pas geçişleri arasında aynı nokta 100–1 100 nT kayıyor.
    ///
    /// Ölçülen davranış (IQR yedeği dahil): geçiş sırasında sapma görünür ve
    /// ölçek "iqr" olarak ETİKETLENİR, pencere yeni seviyeye oturunca sapma
    /// kaybolur. Beklenen sayıyı uydurmuyorum: eşik, ölçülen sapmanın
    /// 100 puanlık ölçeğin beşte birini geçmesidir.
    #[test]
    fn level_shift_is_flagged_then_re_absorbed() {
        let mut sig = signal();
        for _ in 0..DEFAULT_MIN_SAMPLES {
            sig.push(&sample([300.0, 400.0, 500.0]));
        }
        let mut peak = 0.0f32;
        let mut deviations = Vec::new();
        let mut methods = Vec::new();
        for _ in 0..DEFAULT_MIN_SAMPLES {
            let reading = sig.push(&sample([600.0, 800.0, 1000.0]));
            peak = peak.max(reading.score.unwrap_or(0.0));
            if let Some(deviation) = reading.deviation {
                deviations.push(deviation);
            }
            if let Some(method) = reading.scale_method {
                methods.push(method);
            }
        }
        assert!(peak > 20.0, "geçiş görünmeli (ölçek yedekten): {peak}");
        assert!(
            deviations.iter().cloned().fold(0.0, f32::max) > 700.0,
            "sapma ölçülen seviye farkına yakın olmalı: {deviations:?}"
        );
        assert!(
            methods.iter().any(|m| *m == "iqr"),
            "geçişte ölçek IQR yedeğinden gelir: {methods:?}"
        );
        // Pencere yeni seviyeye oturur: sonraki örnek sıçrama sayılmaz.
        let settled = sig.push(&sample([600.0, 800.0, 1000.0]));
        assert!(
            settled.score.unwrap_or(0.0) < 5.0,
            "seviye oturduktan sonra sapma düşmeli: {:?}",
            settled.score
        );
    }

    /// Gürültülü sahada tek sıçrama: MAD ölçeği vardır → yüksek skor.
    #[test]
    fn spike_in_a_noisy_field_is_caught_with_the_mad_scale() {
        let mut sig = signal();
        let mut peak = 0.0f32;
        let mut z_peak = 0.0f32;
        let mut method = None;
        for index in 0..DEFAULT_WINDOW {
            let base = 300.0 + ((index % 5) as f32) * 6.0;
            let value = if index == DEFAULT_WINDOW / 2 {
                1500.0
            } else {
                base
            };
            let reading = sig.push(&sample([value, 0.0, 0.0]));
            peak = peak.max(reading.score.unwrap_or(0.0));
            z_peak = z_peak.max(reading.z.unwrap_or(0.0));
            method = reading.scale_method.or(method);
        }
        assert!(peak > 60.0, "sıçrama yakalanmalı: {peak}");
        assert!(z_peak > 3.5, "sıçrama en az 3,5σ olmalı: {z_peak}");
        assert_eq!(method, Some("mad"));
    }

    /// Sabit sahada TEK aykırı örnek: MAD de IQR de sıfırdır → **ölçek yok**.
    /// Burada z/skor UYDURULMAZ; sapma yine görünür (dürüst çıktı).
    #[test]
    fn single_outlier_in_a_constant_field_has_no_scale() {
        let mut sig = signal();
        let mut last = None;
        for index in 0..DEFAULT_WINDOW {
            let value = if index == DEFAULT_WINDOW - 1 { 1500.0 } else { 300.0 };
            last = Some(sig.push(&sample([value, 0.0, 0.0])));
        }
        let reading = last.unwrap();
        assert!(!reading.scale_measured);
        assert_eq!(reading.scale_method, Some("none"));
        assert_eq!(reading.z, None);
        assert_eq!(reading.score, None);
        assert!(
            reading.deviation.is_some_and(|d| d > 1000.0),
            "sapma yine yazılır: {:?}",
            reading.deviation
        );
    }

    #[test]
    fn constant_signal_reports_no_scale_instead_of_a_fake_z() {
        let mut sig = signal();
        let mut last = None;
        for _ in 0..DEFAULT_WINDOW {
            last = Some(sig.push(&sample([250.0, 0.0, 0.0])));
        }
        let reading = last.unwrap();
        assert!(reading.ready);
        assert!(!reading.scale_measured);
        assert_eq!(reading.z, None);
        assert_eq!(reading.score, None);
        assert_eq!(reading.scale_method, Some("none"));
        assert_eq!(reading.deviation, Some(0.0));
    }

    #[test]
    fn vertical_channel_needs_a_measured_frame() {
        let config = MagSignalConfig {
            channel: ScoreChannel::Vertical,
            ..MagSignalConfig::default()
        };
        let mut sig = MagSignal::new(config).expect("geçerli yapılandırma");
        // İvme sıfır → eğim ölçülemez → düşey kanal da ölçülemez.
        let reading = sig.push(&SensorData::from_parts(
            [0.0, 0.0, 0.0],
            [250.0, 0.0, 0.0],
            [0.0, 0.0, 0.0],
            0.0,
            0.0,
            0.0,
        ));
        assert!(reading.tilt.is_none());
        assert!(reading.frame.is_none());
        assert_eq!(reading.channel_value, None);
        assert_eq!(reading.score, None);
        assert!(!reading.ready);
        // Ölçülür duruşta düşey kanal skoru üretir.
        for _ in 0..DEFAULT_MIN_SAMPLES {
            let ok = sig.push(&sample([250.0, 0.0, 0.0]));
            assert!(ok.frame.is_some());
        }
        let reading = sig.push(&sample([250.0, 0.0, 0.0]));
        assert!(reading.channel_value.is_some());
        assert!(reading.ready);
    }

    #[test]
    fn reset_baseline_clears_the_window_and_is_counted() {
        let mut sig = signal();
        for _ in 0..DEFAULT_MIN_SAMPLES {
            sig.push(&sample([300.0, 400.0, 500.0]));
        }
        let before = sig.push(&sample([300.0, 400.0, 500.0]));
        assert!(before.ready);
        sig.reset_baseline();
        assert_eq!(sig.baseline_resets(), 1);
        let after = sig.push(&sample([300.0, 400.0, 500.0]));
        assert!(!after.ready);
        assert_eq!(after.samples, 1);
        assert_eq!(after.score, None);
    }

    #[test]
    fn push_rows_counts_clipped_and_bounds_the_work() {
        let mut sig = signal();
        let rows: Vec<String> = vec![
            SAMPLE_ROWS[0].to_string(),
            CLIPPED_ROW.to_string(),
            SAMPLE_ROWS[1].to_string(),
        ];
        let outcome = sig.push_rows(&rows, MAX_PUSH_ROWS);
        assert_eq!(outcome.parsed, 2);
        assert_eq!(outcome.clipped, 1);
        assert_eq!(outcome.ignored, 0);
        assert!(outcome.reading.is_some());
        assert!(outcome.last_error.is_some());
        // `sample` İŞLENEN örneği sayar: reddedilen satır pencereye girmediği
        // için 2 yazar (satır sayısı değil).
        assert_eq!(outcome.sample, 2);
        assert_eq!(outcome.baseline_resets, 0);

        let many: Vec<String> = (0..5).map(|_| SAMPLE_ROWS[0].to_string()).collect();
        let bounded = sig.push_rows(&many, 2);
        assert_eq!(bounded.parsed, 2);
        assert_eq!(bounded.ignored, 3);
    }

    #[test]
    fn config_is_validated_and_change_resets_the_baseline() {
        assert_eq!(
            MagSignal::new(MagSignalConfig {
                window: 2,
                ..MagSignalConfig::default()
            })
            .err(),
            Some(ConfigError::WindowRange(2))
        );
        assert_eq!(
            MagSignal::new(MagSignalConfig {
                window: 31,
                min_samples: 40,
                ..MagSignalConfig::default()
            })
            .err(),
            Some(ConfigError::MinSamplesRange(40))
        );
        let mut sig = signal();
        for _ in 0..DEFAULT_MIN_SAMPLES + 2 {
            sig.push(&sample([300.0, 400.0, 500.0]));
        }
        assert!(sig.push(&sample([300.0, 400.0, 500.0])).ready);
        sig.set_config(MagSignalConfig {
            window: 15,
            min_samples: 5,
            ..MagSignalConfig::default()
        })
        .expect("geçerli");
        let after = sig.push(&sample([300.0, 400.0, 500.0]));
        assert_eq!(after.samples, 1, "yeni pencere boş başlar");
        // 11 (döngü) + 1 (öncesi) + 1 (sonrası) = 13 örnek işlendi; sayaç
        // yapılandırma değişiminde SIFIRLANMAZ (pencere sıfırlanır, sayaç kalmaz
        // sıfırda → "kaç örnek geçti" bilgisi kaybolmaz).
        assert_eq!(sig.samples(), 13, "örnek sayacı korunur");
    }
}
