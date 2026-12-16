//! BLE (Bluetooth LE) cihaz bağlantısı — btleplug üzerinden tarama, bağlantı ve
//! canlı bildirim akışı.
//!
//! Gelen ham baytlar base64 olarak `bt-data` olayıyla UI'a iletilir; yarım kalan
//! mesajların tam JSON/CSV belgesine birleştirilmesi saf JS tarafında
//! (`ui/device/btStream.js`) yapılır — böylece cihaza özgü protokol bilgisi
//! değiştiğinde Rust tarafı sabit kalır.

use base64::{engine::general_purpose::STANDARD as B64, Engine};
use btleplug::api::{Central, CharPropFlags, Manager as _, Peripheral as _, ScanFilter};
use btleplug::platform::{Adapter, Manager, Peripheral};
use futures::StreamExt;
use futures::Stream;
use serde::Serialize;
use std::future::Future;
use std::pin::Pin;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager as _};

use crate::commands::AppState;

/// `bt-scan` çıktısı — yakındaki BLE cihazları.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BtDeviceInfo {
    pub id: String,
    pub name: Option<String>,
    pub rssi: Option<i16>,
}

/// `bt-link-status` çıktısı — aktif BLE oturumu.
///
/// `transport` alanı panelin "hangi taşımadayım?" sorusunu yanıtlar (COM
/// taşıması `serial_link`te; ortak durum `commands::DeviceSession`).
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BtLinkStatus {
    pub connected: bool,
    #[serde(default)]
    pub transport: Option<String>,
    pub device_id: Option<String>,
    pub device_name: Option<String>,
    pub subscribed: Vec<String>,
    pub message_count: u64,
}

/// Panelin etiketlediği adım kimlikleri (TEK kaynak; `ui/device/linkTrace.js`
/// bu kimlikleri Türkçe ada çevirir — yeni bir kimlik eklerken iki tarafı da güncelle).
pub const STAGE_ADAPTER: &str = "adapter";
pub const STAGE_SCAN: &str = "scan";
pub const STAGE_CONNECT: &str = "connect";
pub const STAGE_SERVICES: &str = "services";
pub const STAGE_NOTIFY: &str = "notify";

/// Bir bağlantı adımının ÖLÇÜLEN sonucu.
///
/// `id` kararlı bir kimliktir (`adapter` · `scan` · `connect` · `services` ·
/// `notify`); Türkçe etiket panelde TEK yerden (`ui/device/linkTrace.js`)
/// yazılır — ikinci bir sözcük listesi üretme. `detail` yalnız ÖLÇÜLEN olguyu
/// taşır ("7 cihaz", "3 kanal"), `ms` o adımın gerçek süresidir.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BtStage {
    pub id: String,
    pub ms: u64,
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

/// Adım dökümü + toplam süre + (varsa) hata.
///
/// Hata olsa da döküm DÖNER: operatör "hangi adımda takıldı?" sorusunu ekrandan
/// okur (eski davranış hatayı tek satır metne indiriyordu).
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BtTrace {
    pub stages: Vec<BtStage>,
    pub total_ms: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// `bt_scan` çıktısı: cihazlar + adım dökümü (hata olsa da döküm döner).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BtScanResult {
    pub devices: Vec<BtDeviceInfo>,
    pub trace: BtTrace,
}

/// Bir karakteristiğin ÖLÇÜLEN yetenekleri (panel listesi buradan basılır).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BtCharacteristicInfo {
    pub uuid: String,
    pub properties: Vec<String>,
    /// Bildirim verebilir mi? (`notify` | `indicate`)
    pub notify: bool,
}

/// Bir servis ve altındaki karakteristikler.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BtServiceInfo {
    pub uuid: String,
    pub primary: bool,
    pub characteristics: Vec<BtCharacteristicInfo>,
}

/// `bt_connect` çıktısı: oturum durumu (başarılıysa) + adım dökümü +
/// ÖLÇÜLEN servis/karakteristik envanteri.
///
/// Envanter bağlantı HATASINDA da döner: "bildirim yok" dendiğinde operatör
/// cihazın hangi kanalları sunduğunu listeden okur (hangi kanaldan veri
/// geleceği tahmin edilmez, ölçülür).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BtConnectResult {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<BtLinkStatus>,
    pub trace: BtTrace,
    #[serde(default)]
    pub services: Vec<BtServiceInfo>,
}

/// `bt_link::connect` çıktısı — komut katmanı bunu `BtConnectResult`a çevirir.
pub struct ConnectOutcome {
    pub session: Option<BtSession>,
    pub trace: BtTrace,
    pub services: Vec<BtServiceInfo>,
}

impl ConnectOutcome {
    fn failed(trace: BtTrace) -> Self {
        Self {
            session: None,
            trace,
            services: Vec::new(),
        }
    }
}

/// Bildirim verebilir mi — TEK kural (envanter `notify` alanı ve `setup_notify`
/// aynı fonksiyonu okur; ikinci bir bayrak testi yazma).
///
/// `contains(NOTIFY | INDICATE)` HER İKİ biti ister: yalnız `notify` sunan cihaz
/// (ör. HM-10/ffe1) "bildirmiyor" sayılıyordu ve bağlantı notify adımında
/// düşüyordu (saha: 16 karakteristik, satırda `notify` yazıyor, sayaç 0).
/// `intersects` = ikisinden biri yeter.
pub fn can_notify(flags: CharPropFlags) -> bool {
    flags.intersects(CharPropFlags::NOTIFY | CharPropFlags::INDICATE)
}

/// Yetenek bayraklarının okunur adları (kararlı sıra; panel bu sırayı basar).
pub fn property_names(flags: CharPropFlags) -> Vec<String> {
    const ORDER: [(CharPropFlags, &str); 8] = [
        (CharPropFlags::READ, "read"),
        (CharPropFlags::WRITE, "write"),
        (CharPropFlags::WRITE_WITHOUT_RESPONSE, "write-no-response"),
        (CharPropFlags::NOTIFY, "notify"),
        (CharPropFlags::INDICATE, "indicate"),
        (CharPropFlags::BROADCAST, "broadcast"),
        (CharPropFlags::AUTHENTICATED_SIGNED_WRITES, "signed-write"),
        (CharPropFlags::EXTENDED_PROPERTIES, "extended"),
    ];
    ORDER
        .iter()
        .filter(|(flag, _)| flags.contains(*flag))
        .map(|(_, name)| name.to_string())
        .collect()
}

/// Bildirim kurulamadığında NE olduğunu ÖLÇÜLEN sayılarla söyler.
///
/// "Bildirim yok" tek başına operatöre yolu göstermiyordu (0.4.343 sahası:
/// bağlanma+servis tamam, bildirim 0 ms'de düştü). Metin iki durumu ayırır:
/// cihaz hiç bildirmiyor (yazma kanalı olabilir) / bildiren kanal var ama
/// abone olunamadı (UUID + hata yazılır).
pub fn notify_failure_reason(
    total: usize,
    notifiable: usize,
    first_error: Option<&(String, String)>,
) -> String {
    if notifiable == 0 {
        return format!(
            "Cihazda bildiren (notify/indicate) kanal yok — {total} karakteristik tarandı, hiçbiri bildirmiyor. Cihaz veriyi yazma (write) kanalından başlatıyor olabilir; 'Cihaz servisleri' listesine bakın."
        );
    }
    match first_error {
        Some((uuid, err)) => format!(
            "Bildiren {notifiable} kanalın hiçbirine abone olunamadı (ilk hata {uuid}: {err})."
        ),
        None => format!("Bildiren {notifiable} kanal bulundu ama abonelik kurulamadı."),
    }
}

/// Adım süresi ölçen toplayıcı (saf: platform tipi bilmez, testle ölçülür).
///
/// Her adım `record`/`step` ile BİR kez yazılır; aynı kimlik ikinci kez
/// yazılmaz (satırda tekrar eden adım operatöre aynı işi iki kez yaptırır).
#[derive(Default)]
pub struct Dial {
    stages: Vec<BtStage>,
    started: Option<Instant>,
}

impl Dial {
    pub fn new() -> Self {
        Self {
            stages: Vec::new(),
            started: Some(Instant::now()),
        }
    }

    /// Ölçülen adımı yazar: `ok` sonuçtan gelir, `detail` yalnız BAŞARIDA çağrılır.
    pub fn record<T>(
        &mut self,
        id: &str,
        ms: u64,
        out: &Result<T, String>,
        detail: impl Fn(&T) -> Option<String>,
    ) {
        let stage = match out {
            Ok(value) => BtStage {
                id: id.to_string(),
                ms,
                ok: true,
                detail: detail(value),
            },
            // Hata metni satıra KOPYALANMAZ: uzun hata satırı taşırır, durum
            // satırı zaten tam metni yazar. Burada yalnız "olmadı" işareti var.
            Err(_) => BtStage {
                id: id.to_string(),
                ms,
                ok: false,
                detail: None,
            },
        };
        self.stages.push(stage);
    }

    /// Bir adımı koşar ve süresini kendisi ölçer.
    async fn step<T>(
        &mut self,
        id: &str,
        fut: impl Future<Output = Result<T, String>>,
        detail: impl Fn(&T) -> Option<String>,
    ) -> Result<T, String> {
        let started = Instant::now();
        let out = fut.await;
        self.record(id, started.elapsed().as_millis() as u64, &out, detail);
        out
    }

    pub fn stages(&self) -> &[BtStage] {
        &self.stages
    }

    /// Dökümü bitirir: toplam süre = adımların ilk başlangıcından bu yana.
    pub fn finish(&self, error: Option<String>) -> BtTrace {
        BtTrace {
            stages: self.stages.clone(),
            total_ms: self
                .started
                .map(|s| s.elapsed().as_millis() as u64)
                .unwrap_or(0),
            error,
        }
    }
}

/// Aktif BLE oturumu: bağlı çevre birimi + bildirim görevi.
pub struct BtSession {
    pub peripheral: Peripheral,
    pub device_id: String,
    pub device_name: Option<String>,
    pub subscribed: Vec<String>,
    pub message_count: Arc<AtomicU64>,
    pub task: tauri::async_runtime::JoinHandle<()>,
}

/// Süreç ömrü boyunca YAŞAYAN adaptör (tek örnek).
///
/// btleplug Windows'ta `peripherals()` yalnız BU adaptör örneğinin tarayıcısının
/// gördüğü cihazları döndürür (`winrtble::adapter` → kendi `AdapterManager`ı).
/// Her çağrıda `Manager::new()` ile yeni adaptör kurulunca `scan()`in bulduğu
/// cihaz `connect()`in boş listesinde aranıyor ve "Cihaz bulunamadı" hatası
/// doğuyordu (saha: cihaz listede, BAĞLAN başarısız). Bu yüzden adaptör TEK
/// kez kurulur ve paylaşılır.
struct CachedCentral {
    /// Yönetici adaptörden uzun yaşamalı (bazı platformlarda adaptör ona bağlı).
    _manager: Manager,
    adapter: Adapter,
}

static CENTRAL: OnceLock<Mutex<Option<CachedCentral>>> = OnceLock::new();

fn central_slot() -> &'static Mutex<Option<CachedCentral>> {
    CENTRAL.get_or_init(|| Mutex::new(None))
}

async fn first_adapter() -> Result<Adapter, String> {
    // Kilit yalnız kısa okuma/yazma için tutulur (await sırasında bırakılır).
    if let Some(cached) = central_slot()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .as_ref()
        .map(|c| c.adapter.clone())
    {
        return Ok(cached);
    }
    let manager = Manager::new()
        .await
        .map_err(|e| format!("Bluetooth yöneticisi açılamadı: {e}"))?;
    let adapters = manager
        .adapters()
        .await
        .map_err(|e| format!("Bluetooth adaptörü listelenemedi: {e}"))?;
    let adapter = adapters
        .into_iter()
        .next()
        .ok_or_else(|| "Bluetooth adaptörü bulunamadı — Bluetooth açık mı?".to_string())?;
    *central_slot().lock().unwrap_or_else(|e| e.into_inner()) = Some(CachedCentral {
        _manager: manager,
        adapter: adapter.clone(),
    });
    Ok(adapter)
}

/// Cihazı kimliğine göre seçer; bulunamazsa NE olduğunu söyleyen hata döner.
///
/// Saf fonksiyon: kimlik metni çağırandan gelir, böylece kural testle ölçülür
/// (platform tipi olmadan). Hata metni taranan cihaz SAYISINI söyler —
/// "bulunamadı" tek başına operatöre ne yapacağını söylemiyordu.
pub fn resolve_device<'a, T>(
    devices: &'a [T],
    id_of: impl Fn(&T) -> String,
    requested: &str,
) -> Result<&'a T, String> {
    if let Some(found) = devices.iter().find(|d| id_of(d) == requested) {
        return Ok(found);
    }
    Err(if devices.is_empty() {
        "Cihaz bulunamadı — tarama hiçbir cihaz görmedi. 'Cihaz Ara' ile yeniden tarayın; cihaz başka bir telefon/bilgisayara bağlıysa önce oradan ayırın.".to_string()
    } else {
        format!(
            "Seçilen cihaz taranan listede yok ({} cihaz göründü). 'Cihaz Ara' ile listeyi yenileyip seçimi tekrarlayın.",
            devices.len()
        )
    })
}

/// Bağlanılacak çevre birimini bulur; listede yoksa KISA bir tarama daha açar.
///
/// Uygulama yeniden açıldığında, tarama penceresi kapandığında ya da cihaz
/// menzile geri geldiğinde kimlik listede olmayabilir: bu yüzden "bulunamadı"
/// demek yerine yeniden taranır (sabit sayıda deneme, süre sınırlı).
/// Bulunan çevre birimi + "nasıl bulundu" olgusu (adım satırında yazılır).
pub struct FoundDevice {
    pub peripheral: Peripheral,
    pub detail: String,
}

async fn find_peripheral(adapter: &Adapter, device_id: &str) -> Result<FoundDevice, String> {
    let id_of = |p: &Peripheral| format!("{:?}", p.id());
    let initial = adapter
        .peripherals()
        .await
        .map_err(|e| format!("Cihazlar listelenemedi: {e}"))?;
    if let Ok(found) = resolve_device(&initial, id_of, device_id) {
        return Ok(FoundDevice {
            peripheral: found.clone(),
            detail: format!("listedeydi · {} cihaz", initial.len()),
        });
    }
    // Yeniden tarama: aynı adaptör örneği kullanıldığı için yeni görülen cihaz
    // `peripherals()` listesine düşer (yeni adaptör kurmak listeyi boşaltırdı).
    adapter
        .start_scan(ScanFilter::default())
        .await
        .map_err(|e| format!("Bluetooth taraması başlatılamadı: {e}"))?;
    let mut seen = initial;
    let mut found: Option<Peripheral> = None;
    for _ in 0..CONNECT_RESCAN_POLLS {
        tokio::time::sleep(Duration::from_millis(CONNECT_RESCAN_POLL_MS)).await;
        seen = adapter.peripherals().await.unwrap_or_default();
        if let Ok(hit) = resolve_device(&seen, id_of, device_id) {
            found = Some(hit.clone());
            break;
        }
    }
    let _ = adapter.stop_scan().await;
    let rescan_secs = (CONNECT_RESCAN_POLLS as u64 * CONNECT_RESCAN_POLL_MS) / 1000;
    found
        .map(|peripheral| FoundDevice {
            peripheral,
            detail: format!("{rescan_secs} sn yeniden tarandı · {} cihaz", seen.len()),
        })
        .ok_or_else(|| {
            format!(
                "Cihaz {rescan_secs} sn içinde yeniden görünmedi ({} cihaz tarandı). Cihazı yaklaştırıp 'Cihaz Ara' ile yeniden deneyin.",
                seen.len()
            )
        })
}

/// Bağlanmadan önce yeniden tarama: 15 × 400 ms = 6 sn.
const CONNECT_RESCAN_POLLS: u32 = 15;
const CONNECT_RESCAN_POLL_MS: u64 = 400;

/// Yakındaki BLE cihazlarını tarar (varsayılan ~4 sn pencere) ve adım dökümünü döner.
pub async fn scan(timeout_ms: u64) -> BtScanResult {
    let mut dial = Dial::new();
    let adapter = match dial.step(STAGE_ADAPTER, first_adapter(), |_| None).await {
        Ok(adapter) => adapter,
        Err(e) => {
            return BtScanResult {
                devices: Vec::new(),
                trace: dial.finish(Some(e)),
            }
        }
    };
    let window = timeout_ms.clamp(500, 15_000);
    let result = dial
        .step(STAGE_SCAN, scan_window(&adapter, window), |list: &Vec<BtDeviceInfo>| {
            Some(format!("{} cihaz", list.len()))
        })
        .await;
    match result {
        Ok(devices) => BtScanResult {
            devices,
            trace: dial.finish(None),
        },
        Err(e) => BtScanResult {
            devices: Vec::new(),
            trace: dial.finish(Some(e)),
        },
    }
}

/// Tarama penceresinin KENDİSİ (süre ölçümü çağıranda; burada yalnız iş).
async fn scan_window(adapter: &Adapter, window_ms: u64) -> Result<Vec<BtDeviceInfo>, String> {
    adapter
        .start_scan(ScanFilter::default())
        .await
        .map_err(|e| format!("Bluetooth taraması başlatılamadı: {e}"))?;
    tokio::time::sleep(Duration::from_millis(window_ms)).await;
    let peripherals = adapter
        .peripherals()
        .await
        .map_err(|e| format!("Cihazlar listelenemedi: {e}"))?;
    let mut list = Vec::new();
    for peripheral in peripherals {
        // ÖZELLİK OKUNAMAZSA CİHAZ ATILMAZ (0.4.457): eski kod `properties()`
        // hatasında TÜM taramayı düşürüyor, `None` döndüğünde cihazı listeden
        // sessizce çıkarıyordu. Operatörün ölçümü: GLOBAL 3D Windows'ta görünüyor
        // ama uygulama listesinde yok — seyrek yayınlayan cihazın özellikleri o
        // 4 sn'lik pencerede boş kalabiliyor. Artık adı okunamayan cihaz da
        // ADRESİYLE listelenir; "hiç görünmüyor" durumu kalmaz.
        let props = peripheral.properties().await.ok().flatten();
        let name = props.as_ref().and_then(|p| p.local_name.clone());
        let rssi = props.and_then(|p| p.rssi);
        list.push(scan_entry(format!("{:?}", peripheral.id()), name, rssi));
    }
    let _ = adapter.stop_scan().await;
    sort_scan_list(&mut list);
    Ok(list)
}

/// Tarama satırı — özellik (ad/RSSI) gelmese de cihaz listede KALIR.
///
/// Saf: btleplug tipleri girmeden sınanır (`scan_tests`). Adı okunamayan cihaz
/// `name: None` ile döner; panel onu adresiyle basar.
pub fn scan_entry(id: String, name: Option<String>, rssi: Option<i16>) -> BtDeviceInfo {
    BtDeviceInfo { id, name, rssi }
}

/// Tarama sırası: adı OKUNAN cihazlar önce, adsızlar sonra.
///
/// Neden: adsız satırlar listenin başına düşüp operatörün aradığı cihazı
/// aşağı itiyordu. Eşitlikte kimlik kararlıdır (sıralama deterministik).
pub fn sort_scan_list(list: &mut [BtDeviceInfo]) {
    list.sort_by(|a, b| {
        a.name
            .is_none()
            .cmp(&b.name.is_none())
            .then(a.name.cmp(&b.name))
            .then(a.id.cmp(&b.id))
    });
}

/// Bildirim akışı tipi (btleplug `notifications()` çıktısı).
type NotifyStream = Pin<Box<dyn Stream<Item = btleplug::api::ValueNotification> + Send>>;

/// Kurulan bildirim kanalları + ÖLÇÜLEN başarısızlık sayısı.
struct NotifySetup {
    subscribed: Vec<String>,
    stream: NotifyStream,
    /// Bildiren ama abone olunamayan kanal sayısı (satırda yazılır).
    failed: usize,
}

/// Bildiren TÜM kanallara abone olmayı dener; biri düşerse diğerleri denemeye devam eder.
async fn setup_notify(target: &Peripheral) -> Result<NotifySetup, String> {
    let all = target.characteristics();
    let notifiable: Vec<_> = all
        .iter()
        .filter(|c| can_notify(c.properties))
        .cloned()
        .collect();
    let mut subscribed = Vec::new();
    let mut errors: Vec<(String, String)> = Vec::new();
    for characteristic in &notifiable {
        match target.subscribe(characteristic).await {
            Ok(()) => subscribed.push(characteristic.uuid.to_string()),
            // Tek kanalın düşmesi diğerlerini iptal etmez: hangisi çalışıyorsa o kullanılır.
            Err(e) => errors.push((characteristic.uuid.to_string(), e.to_string())),
        }
    }
    if subscribed.is_empty() {
        return Err(notify_failure_reason(
            all.len(),
            notifiable.len(),
            errors.first(),
        ));
    }
    let stream = target
        .notifications()
        .await
        .map_err(|e| format!("Bildirim akışı açılamadı: {e}"))?;
    Ok(NotifySetup {
        subscribed,
        stream,
        failed: errors.len(),
    })
}

/// Servis/karakteristik envanterini ÖLÇÜLEN sıradan kurar (UUID'ye gõre sıralı).
fn collect_services(target: &Peripheral) -> Vec<BtServiceInfo> {
    let mut list: Vec<BtServiceInfo> = target
        .services()
        .into_iter()
        .map(|service| BtServiceInfo {
            uuid: service.uuid.to_string(),
            primary: service.primary,
            characteristics: service
                .characteristics
                .iter()
                .map(|c| BtCharacteristicInfo {
                    uuid: c.uuid.to_string(),
                    properties: property_names(c.properties),
                    notify: can_notify(c.properties),
                })
                .collect(),
        })
        .collect();
    list.sort_by(|a, b| a.uuid.cmp(&b.uuid));
    for service in &mut list {
        service.characteristics.sort_by(|a, b| a.uuid.cmp(&b.uuid));
    }
    list
}

/// Seçilen cihaza bağlanır, notify/indicate karakteristiklerine abone olur ve
/// gelen her bildirimi `bt-data` olayına dönüştüren görevi başlatır.
///
/// Döküm HER durumda döner (adaptör · tarama · bağlanma · servis · bildirim):
/// operatör "nerede takıldı?" sorusunu ekrandaki tek satırdan okur.
pub async fn connect(app: AppHandle, device_id: &str) -> ConnectOutcome {
    let mut dial = Dial::new();
    let adapter = match dial.step(STAGE_ADAPTER, first_adapter(), |_| None).await {
        Ok(adapter) => adapter,
        Err(e) => return ConnectOutcome::failed(dial.finish(Some(e))),
    };
    let found = match dial
        .step(STAGE_SCAN, find_peripheral(&adapter, device_id), |f: &FoundDevice| {
            Some(f.detail.clone())
        })
        .await
    {
        Ok(found) => found,
        Err(e) => return ConnectOutcome::failed(dial.finish(Some(e))),
    };
    let target = found.peripheral;
    let already = target.is_connected().await.unwrap_or(false);
    let connected = dial
        .step(
            STAGE_CONNECT,
            async {
                if already {
                    Ok(())
                } else {
                    target
                        .connect()
                        .await
                        .map_err(|e| format!("Bağlanılamadı: {e}"))
                }
            },
            |_: &()| {
                if already {
                    Some("zaten bağlı".to_string())
                } else {
                    None
                }
            },
        )
        .await;
    if let Err(e) = connected {
        return ConnectOutcome::failed(dial.finish(Some(e)));
    }
    let services = dial
        .step(
            STAGE_SERVICES,
            async {
                target
                    .discover_services()
                    .await
                    .map_err(|e| format!("Servisler okunamadı: {e}"))
            },
            |_: &()| {
                Some(format!(
                    "{} servis · {} karakteristik",
                    target.services().len(),
                    target.characteristics().len()
                ))
            },
        )
        .await;
    if let Err(e) = services {
        return ConnectOutcome::failed(dial.finish(Some(e)));
    }
    // Envanter HATA OLSA DA dönmeli: "bildirim yok" cevabı cihazın ne
    // sunduğunu göstermeden operatörü kör bırakıyordu.

    let inventory = collect_services(&target);
    let notify_started = Instant::now();
    let notify = setup_notify(&target).await;
    dial.record(
        STAGE_NOTIFY,
        notify_started.elapsed().as_millis() as u64,
        &notify,
        |setup: &NotifySetup| {
            let partial = if setup.failed > 0 {
                format!(" · {} kanal abone olamadı", setup.failed)
            } else {
                String::new()
            };
            Some(format!("{} kanal{partial}", setup.subscribed.len()))
        },
    );
    let NotifySetup {
        subscribed,
        stream: mut notifications,
        ..
    } = match notify {
        Ok(setup) => setup,
        Err(e) => {
            let _ = target.disconnect().await;
            return ConnectOutcome {
                session: None,
                trace: dial.finish(Some(e)),
                services: inventory,
            };
        }
    };
    let device_name = target
        .properties()
        .await
        .ok()
        .flatten()
        .and_then(|p| p.local_name);
    let counter = Arc::new(AtomicU64::new(0));
    let task_counter = counter.clone();
    // İKİ ZAMAN EKSENİ: bildirimin geldiği MONOTON an (bağlantı başından beri
    // ms) ile UI'ın kendi duvar saati ayrı taşınır. btleplug
    // `ValueNotification` yalnız `uuid` + `value` verir (kaynak: btleplug-0.11.8
    // `src/api/mod.rs:86`) — radyo/Windows damgası YOK, bu yüzden monoton damga
    // burada, akış döngüsünün girişinde alınır.
    let rx_started = Instant::now();
    let stream_device_id = device_id.to_string();
    let task = tauri::async_runtime::spawn(async move {
        // SATIR ONARIMI bildirim sınırıyla (`line_rejoin`): THERMAL kipte satır
        // üç bildirime bölünür ve ara paketler kaybolabilir. Arşive HAM bayt
        // yazılır; UI'a onarılmış 12 sütunlu satırlar gider.
        let mut rejoin = crate::line_rejoin::LineRejoiner::new();
        while let Some(n) = notifications.next().await {
            task_counter.fetch_add(1, Ordering::Relaxed);
            // Radyo damgası YALNIZ yükte taşınır: `rx_at_ms` bildirimin
            // geldiği monoton andır; UI kuyruk ölçümü (`deviceSession.
            // noteRxStamp`) bunu tüketir. Arşive ikinci eksen YAZILMAZ
            // (platformda radyo damgası yok) — arşiv yalnız yazma anını yazar.
            let rx_at_ms = rx_started.elapsed().as_millis() as u64;
            crate::session_record::append(&app.state::<AppState>(), &n.value);
            let fixed = rejoin.push(&n.value);
            let _ = app.emit(
                "bt-data",
                serde_json::json!({
                    "deviceId": stream_device_id,
                    "uuid": n.uuid.to_string(),
                    // Onarılmış baytlar: satır tamamlanmadıysa BOŞ olabilir
                    // (yarım satır onarıcıda bekler); `len` radyonun ham boyudur.
                    "b64": B64.encode(&fixed),
                    "len": n.value.len(),
                    // UI duvar saatinden BAĞIMSIZ taşıma damgası (ms).
                    "rx_at_ms": rx_at_ms,
                }),
            );
            // THERMAL anahtarı: satırın 64 değerlik kuyruğu (8×8 dizi) ayrı
            // olayla gider; `bt-data` 12 sütun sözleşmesini korur.
            for pixels in rejoin.take_thermal() {
                let _ = app.emit(
                    "bt-thermal",
                    serde_json::json!({
                        "deviceId": stream_device_id,
                        "pixels": pixels,
                        "rx_at_ms": rx_at_ms,
                    }),
                );
            }
        }
        // Akış bitti → bağlantı koptu; aynı cihazın oturumunu bırak ve bildir.
        if let Some(state) = app.try_state::<AppState>() {
            let mut guard = state.bt_link.lock().unwrap_or_else(|e| e.into_inner());
            // Yalnız HÂLÂ bu BLE cihazı ise bırak: arada COM bağlanmışsa onun
            // oturumunu düşürmeyiz.
            let same = matches!(
                guard.as_ref(),
                Some(crate::commands::DeviceSession::Ble(s)) if s.device_id == stream_device_id
            );
            if same {
                *guard = None;
            }
            drop(guard);
            // Kopma bu oturuma aitse açık kayıt da kapatılır.
            if same {
                crate::session_record::stop(&state);
            }
        }
        let _ = app.emit(
            "bt-link",
            serde_json::json!({ "connected": false, "deviceId": stream_device_id }),
        );
    });
    ConnectOutcome {
        session: Some(BtSession {
            peripheral: target,
            device_id: device_id.to_string(),
            device_name,
            subscribed,
            message_count: counter,
            task,
        }),
        trace: dial.finish(None),
        services: inventory,
    }
}


/// Aktif oturumu kapatır (bildirim görevi + bağlantı).
///
/// Oturum COM taşımasındaysa da kapatılır: "tek bağlantı" kuralı burada
/// uygulanır (`bt_connect` girişte de çağırır).
pub async fn disconnect(state: &AppState) -> Result<(), String> {
    let session = {
        let mut guard = state.bt_link.lock().unwrap_or_else(|e| e.into_inner());
        guard.take()
    };
    match session {
        Some(crate::commands::DeviceSession::Ble(s)) => {
            s.task.abort();
            let _ = s.peripheral.disconnect().await;
        }
        Some(crate::commands::DeviceSession::Serial(s)) => {
            crate::serial_link::disconnect(s);
        }
        None => {}
    }
    // Bağlantı kapanınca kayıt da kapanır: sonraki oturum aynı dosyaya karışmaz.
    let _ = crate::session_record::stop(state);
    Ok(())
}

/// Aktif BLE oturumunun anlık durumu (COM oturumu varsa `connected: false`).
pub fn status(state: &AppState) -> BtLinkStatus {
    let guard = state.bt_link.lock().unwrap_or_else(|e| e.into_inner());
    match guard.as_ref() {
        Some(crate::commands::DeviceSession::Ble(s)) => BtLinkStatus {
            connected: true,
            transport: Some("ble".into()),
            device_id: Some(s.device_id.clone()),
            device_name: s.device_name.clone(),
            subscribed: s.subscribed.clone(),
            message_count: s.message_count.load(Ordering::Relaxed),
        },
        _ => BtLinkStatus::default(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Sahte tarama çıktısı: platform `Peripheral`ı kurulamadığı için kural
    /// kimlik metninden okunur (üretimde `format!("{:?}", p.id())`).
    fn ids(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn resolve_device_finds_the_selected_id() {
        let scanned = ids(&["PeripheralId(AA)", "PeripheralId(BB)"]);
        let hit = resolve_device(&scanned, |s| s.clone(), "PeripheralId(BB)").unwrap();
        assert_eq!(hit, "PeripheralId(BB)");
    }

    #[test]
    fn empty_scan_says_how_to_retry_not_that_the_device_connected() {
        let scanned: Vec<String> = Vec::new();
        let err = resolve_device(&scanned, |s| s.clone(), "PeripheralId(BB)").unwrap_err();
        assert!(err.contains("Cihaz Ara"), "yeniden tarama yolu yazılmalı: {err}");
        assert!(err.contains("hiçbir cihaz görmedi"), "ölçülen durum yazılmalı: {err}");
        assert!(!err.contains("bağlandı"), "bağlantı iddiası olmamalı: {err}");
    }

    #[test]
    fn missing_id_reports_the_scanned_count() {
        let scanned = ids(&["PeripheralId(AA)", "PeripheralId(BB)", "PeripheralId(CC)"]);
        let err = resolve_device(&scanned, |s| s.clone(), "PeripheralId(ZZ)").unwrap_err();
        assert!(err.contains("3 cihaz göründü"), "tarama sayısı yazılmalı: {err}");
        assert!(err.contains("Cihaz Ara"), "yeniden tarama yolu yazılmalı: {err}");
    }

    #[test]
    fn dial_records_success_with_measured_detail() {
        let mut dial = Dial::new();
        let ok: Result<usize, String> = Ok(3);
        dial.record(STAGE_SERVICES, 42, &ok, |n| Some(format!("{n} servis")));
        let trace = dial.finish(None);
        assert_eq!(trace.stages.len(), 1);
        let stage = &trace.stages[0];
        assert_eq!(stage.id, STAGE_SERVICES);
        assert_eq!(stage.ms, 42, "süre ÖLÇÜLEN değer olmalı");
        assert!(stage.ok);
        assert_eq!(stage.detail.as_deref(), Some("3 servis"));
        assert!(trace.error.is_none());
    }

    #[test]
    fn dial_marks_failure_without_dumping_the_message_into_the_line() {
        let mut dial = Dial::new();
        let bad: Result<(), String> = Err("Bağlanılamadı: cihaz yanıt vermedi".to_string());
        dial.record(STAGE_CONNECT, 2100, &bad, |_| Some("yazılmamalı".to_string()));
        let trace = dial.finish(Some("Bağlanılamadı: cihaz yanıt vermedi".to_string()));
        let stage = &trace.stages[0];
        assert!(!stage.ok, "başarısız adım işaretlenmeli");
        assert!(stage.detail.is_none(), "uzun hata metni satıra kopyalanmamalı");
        assert_eq!(trace.error.as_deref(), Some("Bağlanılamadı: cihaz yanıt vermedi"));
    }

    #[test]
    fn dial_keeps_measurement_order_and_never_invents_missing_stages() {
        let mut dial = Dial::new();
        let ok: Result<(), String> = Ok(());
        dial.record(STAGE_ADAPTER, 12, &ok, |_| None);
        dial.record(STAGE_SCAN, 4000, &ok, |_| Some("7 cihaz".to_string()));
        dial.record(STAGE_CONNECT, 640, &ok, |_| None);
        let trace = dial.finish(None);
        let ids: Vec<&str> = trace.stages.iter().map(|s| s.id.as_str()).collect();
        assert_eq!(ids, vec![STAGE_ADAPTER, STAGE_SCAN, STAGE_CONNECT]);
        // Bildirim adımı KOŞMADIYSA satırda da yok (uydurma adım yazılmaz).
        assert!(!ids.contains(&STAGE_NOTIFY));
    }

    #[test]
    fn trace_serializes_camel_case_for_the_panel() {
        let mut dial = Dial::new();
        let ok: Result<usize, String> = Ok(7);
        dial.record(STAGE_SCAN, 4000, &ok, |n| Some(format!("{n} cihaz")));
        let value = serde_json::to_value(dial.finish(None)).unwrap();
        assert!(value.get("totalMs").is_some(), "panel totalMs okur");
        let stage = &value["stages"][0];
        assert_eq!(stage["id"], serde_json::json!(STAGE_SCAN));
        assert_eq!(stage["ms"], serde_json::json!(4000));
        assert_eq!(stage["ok"], serde_json::json!(true));
        assert_eq!(stage["detail"], serde_json::json!("7 cihaz"));
        assert!(value.get("error").is_none(), "hata yokken alan HİÇ yazılmaz");

        let mut failed = Dial::new();
        let bad: Result<(), String> = Err("Servisler okunamadı".to_string());
        failed.record(STAGE_SERVICES, 5, &bad, |_| None);
        let value = serde_json::to_value(failed.finish(Some("Servisler okunamadı".to_string()))).unwrap();
        assert!(value["stages"][0].get("detail").is_none(), "boş detay yazılmaz");
        assert_eq!(value["error"], serde_json::json!("Servisler okunamadı"));
    }

    #[test]
    fn property_names_follow_the_measured_flags_in_stable_order() {
        let flags = CharPropFlags::READ | CharPropFlags::WRITE | CharPropFlags::NOTIFY;
        assert_eq!(property_names(flags), vec!["read", "write", "notify"]);
        assert!(property_names(CharPropFlags::empty()).is_empty());
        let with_indicate = CharPropFlags::INDICATE | CharPropFlags::WRITE_WITHOUT_RESPONSE;
        assert_eq!(
            property_names(with_indicate),
            vec!["write-no-response", "indicate"]
        );
    }

    /// Tek bayrak yeter: yalnız `notify` (HM-10/ffe1) ya da yalnız `indicate`
    /// bildirim kanalıdır — `contains(NOTIFY | INDICATE)` İKİSİNİ istiyordu ve
    /// sahadaki cihazın kanalı `notify` olduğu için "bildiren yok" deniyordu.
    #[test]
    fn notify_flag_alone_is_enough() {
        assert!(can_notify(CharPropFlags::NOTIFY));
        assert!(can_notify(CharPropFlags::INDICATE));
        assert!(can_notify(CharPropFlags::READ | CharPropFlags::NOTIFY));
        assert!(can_notify(
            CharPropFlags::WRITE | CharPropFlags::NOTIFY | CharPropFlags::INDICATE
        ));
        assert!(!can_notify(CharPropFlags::READ));
        assert!(!can_notify(CharPropFlags::WRITE_WITHOUT_RESPONSE));
        assert!(!can_notify(CharPropFlags::empty()));
    }

    /// Envanterde yazan bayraklarla `notify` bayrağı ÇELİŞEMEZ: panel satırı
    /// `notify` yazarken sayaç "0 bildiren" diyemez (saha karışıklığının kökü).
    #[test]
    fn printed_flags_and_notify_boolean_agree() {
        let all = [
            CharPropFlags::READ,
            CharPropFlags::WRITE,
            CharPropFlags::WRITE_WITHOUT_RESPONSE,
            CharPropFlags::NOTIFY,
            CharPropFlags::INDICATE,
            CharPropFlags::BROADCAST,
            CharPropFlags::AUTHENTICATED_SIGNED_WRITES,
            CharPropFlags::EXTENDED_PROPERTIES,
        ];
        for (i, flag) in all.iter().enumerate() {
            let printed = property_names(*flag);
            let says_notify = printed.iter().any(|n| n == "notify" || n == "indicate");
            assert_eq!(
                says_notify,
                can_notify(*flag),
                "{flag:?} için bayrak listesi ile bildirim kararı ayrıştı (index {i})"
            );
        }
    }

    #[test]
    fn notify_failure_without_channels_names_the_measured_scan() {
        let err = notify_failure_reason(16, 0, None);
        assert!(err.contains("16 karakteristik"), "taranan sayı yazılmalı: {err}");
        assert!(err.contains("bildiren (notify/indicate) kanal yok"), "{err}");
        assert!(err.contains("write"), "yazma kanalı olasılığı yazılmalı: {err}");
        assert!(!err.contains("bağlandı"), "bağlantı iddiası olmamalı: {err}");
    }

    #[test]
    fn notify_failure_with_channel_names_uuid_and_cause() {
        let failure = (
            "0000ffe1-0000-1000-8000-00805f9b34fb".to_string(),
            "Access denied".to_string(),
        );
        let err = notify_failure_reason(16, 2, Some(&failure));
        assert!(err.contains("0000ffe1"), "UUID yazılmalı: {err}");
        assert!(err.contains("Access denied"), "gerçek sebep yazılmalı: {err}");
        assert!(err.contains("Bildiren 2 kanal"), "denenen kanal sayısı: {err}");
    }

    #[test]
    fn service_inventory_serializes_camel_case_for_the_panel() {
        let inventory = vec![BtServiceInfo {
            uuid: "svc-1".to_string(),
            primary: true,
            characteristics: vec![BtCharacteristicInfo {
                uuid: "char-1".to_string(),
                properties: vec!["read".to_string(), "notify".to_string()],
                notify: true,
            }],
        }];
        let value = serde_json::to_value(&inventory).unwrap();
        assert_eq!(value[0]["uuid"], serde_json::json!("svc-1"));
        assert_eq!(value[0]["primary"], serde_json::json!(true));
        assert_eq!(value[0]["characteristics"][0]["notify"], serde_json::json!(true));
        assert_eq!(
            value[0]["characteristics"][0]["properties"],
            serde_json::json!(["read", "notify"])
        );
    }

    #[test]
    fn connect_rescan_budget_is_bounded_seconds() {
        // "sn içinde görünmedi" metni ile döngü aynı sabitlerden türetilir:
        // döngü uzarsa operatöre söylenen süre de değişir (ikinci bir sabit yok).
        let seconds = (CONNECT_RESCAN_POLLS as u64 * CONNECT_RESCAN_POLL_MS) / 1000;
        assert!(seconds >= 3 && seconds <= 15, "tarama penceresi makul olmalı: {seconds} sn");
    }
}

/// Tarama satırı sözleşmesi — özellik yokluğu cihazı SİLMEZ (0.4.457).
#[cfg(test)]
mod scan_tests {
    use super::{scan_entry, sort_scan_list};

    #[test]
    fn scan_keeps_device_without_properties() {
        // Windows cihazı görüyor ama `properties()` boş: satır yine üretilir.
        let entry = scan_entry("PeripheralId(BLE(1))".to_string(), None, None);
        assert!(entry.name.is_none());
        assert!(entry.rssi.is_none());
        assert_eq!(entry.id, "PeripheralId(BLE(1))");
    }

    #[test]
    fn scan_list_puts_named_devices_before_unnamed() {
        let mut list = vec![
            scan_entry("id-b".to_string(), None, None),
            scan_entry("id-a".to_string(), Some("PROTON".to_string()), Some(-60)),
            scan_entry("id-c".to_string(), Some("GLOBAL 3D".to_string()), Some(-70)),
        ];
        sort_scan_list(&mut list);
        let names: Vec<Option<&str>> = list.iter().map(|d| d.name.as_deref()).collect();
        assert_eq!(names, vec![Some("GLOBAL 3D"), Some("PROTON"), None]);
        // Eşit adlarda kimlik kararlı sıralanır (deterministik liste).
        assert_eq!(list.last().unwrap().id, "id-b");
    }
}
