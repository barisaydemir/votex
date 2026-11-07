//! Seri port (COM) cihaz bağlantısı — Bluetooth SPP / USB-serial taşıması.
//!
//! Katman kuralı BLE ile aynıdır (`bt_link.rs`): bu modül yalnız HAM BAYTLARI
//! okur ve base64 olarak `bt-data` olayıyla UI'a iletir; yarım kalan mesajların
//! tam JSON belgesine birleştirilmesi saf JS tarafında (`ui/device/btStream.js`)
//! yapılır. Böylece cihaz protokolü değiştiğinde Rust tarafı sabit kalır.
//!
//! Operatör Bluetooth Classic (SPP) eşleşmesini Windows'ta yapar; eşleşme
//! sonrası port `Standart Seri Bağlantı Noktası (COMx)` olarak görünür ve
//! `available_ports()` listesinde yer alır. Uygulama portu seçer, eşleştirmez.

use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::Serialize;
use std::io::{ErrorKind, Read};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager as _};

use crate::commands::AppState;

/// Okuma tamponu — cihaz paketleri tipik olarak 64–256 bayt; tampon büyük.
pub const READ_BUF_BYTES: usize = 4096;

/// Boştaki okuma zaman aşımı: döngü bu aralıklarla durma bayrağını görür.
pub const READ_TIMEOUT_MS: u64 = 200;

/// Baud alt/üst sınırı (saf doğrulama; `parse_baud` bu aralığı uygular).
pub const BAUD_MIN: u32 = 300;
pub const BAUD_MAX: u32 = 1_000_000;

/// `link_ports` çıktısı — sistemde görünen seri port.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PortInfo {
    /// OS port adı (`COM5`) — bağlanırken bu verilir.
    pub name: String,
    /// Görünen etiket (`COM5 · Bluetooth`) — OS'in bildirdiği türden türetilir.
    pub label: String,
    /// OS portu Bluetooth SPP olarak bildirdi mi (uydurma değil, `SerialPortType`).
    pub is_bluetooth: bool,
}

/// `link_status` çıktısı — aktif seri oturum.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SerialLinkStatus {
    pub connected: bool,
    pub transport: String,
    pub port: Option<String>,
    pub baud: Option<u32>,
    pub message_count: u64,
    pub byte_count: u64,
    pub last_error: Option<String>,
}

/// Aktif seri oturum: açık port (kapanma için elde tutulur) + okuma iş parçacığı.
pub struct SerialSession {
    pub port_name: String,
    pub baud: u32,
    /// Okuma iş parçacığını durdurma bayrağı.
    pub stop: Arc<AtomicBool>,
    pub message_count: Arc<AtomicU64>,
    pub byte_count: Arc<AtomicU64>,
    pub last_error: Arc<Mutex<Option<String>>>,
    pub reader: Option<std::thread::JoinHandle<()>>,
    /// Açık portun sahibi kopyası: `disconnect` bunu düşürünce tanıtıcı kapanır
    /// ve bloklayan `read` hata ile döner (iş parçacığı kendini bitirir).
    port: Box<dyn serialport::SerialPort>,
}

impl SerialSession {
    /// Portun okuma kopyasını verir (iş parçacığı kullanır).
    fn try_clone_port(&self) -> Result<Box<dyn serialport::SerialPort>, String> {
        self.port
            .try_clone()
            .map_err(|e| format!("Port okuma kopyası açılamadı: {e}"))
    }
}

/// Baud metnini doğrular (saf — birim testli).
///
/// Boş/bozuk girdi sessizce bir varsayılana DÜŞMEZ: cihaz yanlış hızda okunursa
/// veri çöp olur ve bunu söylemek operatörün hakkıdır.
pub fn parse_baud(text: &str) -> Result<u32, String> {
    let value: u32 = text
        .trim()
        .parse()
        .map_err(|_| format!("Geçersiz baud: '{text}' — sayı girin ({BAUD_MIN}–{BAUD_MAX})"))?;
    if !(BAUD_MIN..=BAUD_MAX).contains(&value) {
        return Err(format!(
            "Baud aralık dışı: {value} ({BAUD_MIN}–{BAUD_MAX} arası olmalı)"
        ));
    }
    Ok(value)
}

/// Port etiketi + Bluetooth bayrağı (saf — birim testli).
///
/// Etiket OS'in bildirdiği türden türetilir; bilinmeyen türde yalnız ad yazılır
/// (uydurma "Bluetooth" iddiası yok).
pub fn describe_port(name: &str, kind: &serialport::SerialPortType) -> (String, bool) {
    use serialport::SerialPortType as T;
    match kind {
        T::BluetoothPort => (format!("{name} · Bluetooth"), true),
        T::UsbPort(info) => {
            let label = match (&info.manufacturer, &info.product) {
                (Some(m), Some(p)) => format!("{name} · USB ({m} {p})"),
                (Some(m), None) => format!("{name} · USB ({m})"),
                (None, Some(p)) => format!("{name} · USB ({p})"),
                (None, None) => format!("{name} · USB"),
            };
            (label, false)
        }
        T::PciPort => (format!("{name} · PCI"), false),
        T::Unknown => (name.to_string(), false),
    }
}

/// Port denemesinin sabitleri: en fazla 5 sn dinlenir, ilk 128 bayt örnek alınır.
pub const PROBE_MAX_WAIT_MS: u64 = 5_000;
pub const PROBE_SAMPLE_BYTES: usize = 128;

/// Otomatik taramanın sabitleri (TEK kaynak; panel yalnız okur).
///
/// Yaygın sensör hızları; sıra önemli değil ama tekrarlar atılır. Dinleme
/// penceresi kısa tutulur (700 ms) çünkü cihazlar sürekli yayın yapar; toplam
/// süre bütçesi, çok portlu makinelerde panelin kilitlenmesini engeller.
pub const COMMON_BAUDS: [u32; 5] = [9_600, 19_200, 38_400, 57_600, 115_200];
pub const SCAN_WAIT_MS: u64 = 700;
pub const SCAN_BUDGET_MS: u64 = 20_000;

/// Tek bir port×baud denemesinin ÖLÇÜLEN sonucu.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PortAttempt {
    pub port: String,
    pub baud: u32,
    pub bytes: u64,
    pub chunks: u64,
    pub waited_ms: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sample_b64: Option<String>,
    /// Port açılamadıysa (meşgul/izin/yanlış ad) sebep; veri yokluğuyla KARIŞMAZ.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// Tüm port×baud taramasının sonucu.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PortScanResult {
    pub attempts: Vec<PortAttempt>,
    /// Süre bütçesine takıldığı için DENENMEYEN kombinasyon sayısı.
    pub skipped: u64,
    pub total_ms: u64,
}

/// Deneme planı (saf — birim testli): port × baud, yinelenen baud atılır.
pub fn scan_plan(ports: &[PortInfo], bauds: &[u32]) -> Vec<(String, u32)> {
    let mut clean: Vec<u32> = Vec::new();
    for baud in bauds {
        if !clean.contains(baud) {
            clean.push(*baud);
        }
    }
    let mut plan = Vec::new();
    for port in ports {
        for baud in &clean {
            plan.push((port.name.clone(), *baud));
        }
    }
    plan
}

/// Bütçe aşıldı mı (saf — birim testli; tarama döngüsü bunu okur).
pub fn budget_spent(elapsed_ms: u64, budget_ms: u64) -> bool {
    elapsed_ms >= budget_ms
}

/// `link_probe` çıktısı — portun gerçekten veri verip vermediğinin ÖLÇÜMÜ.
///
/// Karar ("doğru port") panelde verilir; burada yalnız sayılan baytlar,
/// bekleme süresi ve ilk baytların base64 örneği vardır.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeResult {
    pub port: String,
    pub baud: u32,
    pub bytes: u64,
    pub chunks: u64,
    pub waited_ms: u64,
    /// İlk baytların base64'ü (hiç veri gelmediyse `None`).
    pub sample_b64: Option<String>,
    /// Süre doldu mu (okuma tükendiğinde `false`).
    pub timed_out: bool,
}

/// Açık bir porttan `wait` boyunca okur (saf — birim testli: `Read` taklit edilir).
///
/// Boşta kalma (`TimedOut`) beklemeye devam eder, EOF okumayı bitirir. Örnek
/// ilk `PROBE_SAMPLE_BYTES` baytla SINIRLIDIR (bellek şişmesin).
pub fn read_until<R: Read>(reader: &mut R, wait: Duration) -> Result<(u64, u64, Vec<u8>, bool), String> {
    let started = Instant::now();
    let mut buf = vec![0u8; READ_BUF_BYTES];
    let mut bytes = 0u64;
    let mut chunks = 0u64;
    let mut sample: Vec<u8> = Vec::new();
    let mut timed_out = true;
    while started.elapsed() < wait {
        match reader.read(&mut buf) {
            Ok(0) => {
                timed_out = false; // akış tükendi: beklemenin dolmasını beklemeyiz
                break;
            }
            Ok(n) => {
                bytes += n as u64;
                chunks += 1;
                if sample.len() < PROBE_SAMPLE_BYTES {
                    let take = (PROBE_SAMPLE_BYTES - sample.len()).min(n);
                    sample.extend_from_slice(&buf[..take]);
                }
            }
            Err(e) if e.kind() == ErrorKind::TimedOut => continue,
            Err(e) if e.kind() == ErrorKind::Interrupted => continue,
            Err(e) if e.kind() == ErrorKind::WouldBlock => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Ok((bytes, chunks, sample, timed_out))
}

/// Portu açar, `wait_ms` dinler ve KAPATIR (oturum kurmaz).
///
/// Kullanım: "bu COM portu / bu baud doğru mu?" — cihaz kendi programında
/// Bluetooth üzerinden SPP (COM) ile konuşurken doğru portu seçmek için.
pub fn probe(port_name: &str, baud: u32, wait_ms: u64) -> Result<ProbeResult, String> {
    let name = port_name.trim();
    if name.is_empty() {
        return Err("Port seçilmedi".to_string());
    }
    let baud = parse_baud(&baud.to_string())?;
    let wait = Duration::from_millis(wait_ms.clamp(200, PROBE_MAX_WAIT_MS));
    let mut port = serialport::new(name, baud)
        .timeout(Duration::from_millis(READ_TIMEOUT_MS))
        .data_bits(serialport::DataBits::Eight)
        .parity(serialport::Parity::None)
        .stop_bits(serialport::StopBits::One)
        .flow_control(serialport::FlowControl::None)
        .open()
        .map_err(|e| format!("{name} açılamadı: {e}"))?;
    let _ = port.clear(serialport::ClearBuffer::All);
    let started = Instant::now();
    let (bytes, chunks, sample, timed_out) = read_until(&mut port, wait)?;
    Ok(ProbeResult {
        port: name.to_string(),
        baud,
        bytes,
        chunks,
        waited_ms: started.elapsed().as_millis() as u64,
        sample_b64: if sample.is_empty() {
            None
        } else {
            Some(B64.encode(&sample))
        },
        timed_out,
    })
}

/// TÜM portları yaygın hızlarla sırayla dener ve ÖLÇÜLEN sonuçları döner.
///
/// Operatörün elle "port × baud" denemesini ortadan kaldırır: her kombinasyon
/// `wait_ms` dinlenir, sonuç (bayt sayısı ya da açma hatası) tek listede döner.
/// Karar ("veri veren") burada verilmez; tek satır metni panelde yazılır.
/// Bütçe dolunca kalan kombinasyonlar DENENMEZ ve `skipped` sayılır.
pub fn scan_ports(
    bauds: &[u32],
    wait_ms: u64,
    budget_ms: u64,
) -> Result<PortScanResult, String> {
    let ports = list_ports()?;
    if ports.is_empty() {
        return Err(
            "Seri port bulunamadı — USB-serial takın ya da Bluetooth SPP eşleşmesi yapın"
                .to_string(),
        );
    }
    let plan = scan_plan(&ports, bauds);
    if plan.is_empty() {
        return Err("Denenecek hız yok".to_string());
    }
    let wait = wait_ms.clamp(200, 1_500);
    let started = Instant::now();
    let mut attempts: Vec<PortAttempt> = Vec::new();
    let mut skipped = 0u64;
    for (port, baud) in plan {
        if budget_spent(started.elapsed().as_millis() as u64, budget_ms) {
            skipped += 1;
            continue;
        }
        let attempt_started = Instant::now();
        attempts.push(match probe(&port, baud, wait) {
            Ok(r) => PortAttempt {
                port: r.port,
                baud: r.baud,
                bytes: r.bytes,
                chunks: r.chunks,
                waited_ms: r.waited_ms,
                sample_b64: r.sample_b64,
                error: None,
            },
            Err(e) => PortAttempt {
                port,
                baud,
                bytes: 0,
                chunks: 0,
                waited_ms: attempt_started.elapsed().as_millis() as u64,
                sample_b64: None,
                error: Some(e),
            },
        });
    }
    Ok(PortScanResult {
        attempts,
        skipped,
        total_ms: started.elapsed().as_millis() as u64,
    })
}

/// Sistemdeki seri portları listeler — BLUETOOTH SPP portları ÖNCE.
///
/// SPP portu kullanıcının aradığı porttur (cihazın kendi programı da onu kullanır);
/// listede üstte durmazsa "hangi COM?" sorusu her seferinde yeniden sorulur.
pub fn list_ports() -> Result<Vec<PortInfo>, String> {
    let ports = serialport::available_ports()
        .map_err(|e| format!("Seri portlar listelenemedi: {e}"))?;
    let mut list: Vec<PortInfo> = ports
        .into_iter()
        .map(|p| {
            let (label, is_bluetooth) = describe_port(&p.port_name, &p.port_type);
            PortInfo {
                name: p.port_name,
                label,
                is_bluetooth,
            }
        })
        .collect();
    sort_ports(&mut list);
    Ok(list)
}

/// Sıralama kuralı (saf — birim testli): Bluetooth önce, sonra ada göre; yinelenen ad atılır.
pub fn sort_ports(list: &mut Vec<PortInfo>) {
    list.sort_by(|a, b| {
        b.is_bluetooth
            .cmp(&a.is_bluetooth)
            .then_with(|| a.name.cmp(&b.name))
    });
    list.dedup_by(|a, b| a.name == b.name);
}

/// Okuma döngüsü — BLOKLAYAN `read` üzerinde döner, gelen her parçayı `sink`e verir.
///
/// Dönüş: `Ok(())` = durma bayrağı kaldırıldı ya da port kapandı (EOF);
/// `Err(msg)` = okuma hatası (kopma). Boşta kalma (`TimedOut`) hatası kopma
/// SAYILMAZ — cihaz sessizken bağlantı canlıdır.
pub fn pump<R: Read>(
    reader: &mut R,
    stop: &AtomicBool,
    mut sink: impl FnMut(&[u8]),
) -> Result<(), String> {
    let mut buf = vec![0u8; READ_BUF_BYTES];
    loop {
        if stop.load(Ordering::Relaxed) {
            return Ok(());
        }
        match reader.read(&mut buf) {
            Ok(0) => return Ok(()), // EOF: port kapandı
            Ok(n) => sink(&buf[..n]),
            Err(e) if e.kind() == ErrorKind::TimedOut => continue,
            Err(e) if e.kind() == ErrorKind::Interrupted => continue,
            Err(e) if e.kind() == ErrorKind::WouldBlock => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
}

/// Seçilen porta bağlanır, okuma iş parçacığını başlatır.
///
/// Hata durumunda oturum KURULMAZ (panel "Bağlı" yazmaz): port bulunamazsa,
/// açılamazsa ya da kopyası alınamazsa `Err` döner.
pub fn connect(app: AppHandle, port_name: &str, baud: u32) -> Result<SerialSession, String> {
    let name = port_name.trim();
    if name.is_empty() {
        return Err("Port seçilmedi".to_string());
    }
    let baud = parse_baud(&baud.to_string())?;
    let port = serialport::new(name, baud)
        .timeout(Duration::from_millis(READ_TIMEOUT_MS))
        .data_bits(serialport::DataBits::Eight)
        .parity(serialport::Parity::None)
        .stop_bits(serialport::StopBits::One)
        .flow_control(serialport::FlowControl::None)
        .open()
        .map_err(|e| format!("{name} açılamadı: {e}"))?;
    // Okuma tamponu; port bulunamadıysa yukarıda zaten hata dönmüştür.
    let _ = port.clear(serialport::ClearBuffer::All);

    let stop = Arc::new(AtomicBool::new(false));
    let message_count = Arc::new(AtomicU64::new(0));
    let byte_count = Arc::new(AtomicU64::new(0));
    let last_error = Arc::new(Mutex::new(None::<String>));

    let mut session = SerialSession {
        port_name: name.to_string(),
        baud,
        stop: stop.clone(),
        message_count: message_count.clone(),
        byte_count: byte_count.clone(),
        last_error: last_error.clone(),
        reader: None,
        port,
    };
    let mut reader = session.try_clone_port()?;

    let task_stop = stop.clone();
    let task_count = message_count.clone();
    let task_bytes = byte_count.clone();
    let task_error = last_error.clone();
    let task_port = name.to_string();
    let handle = std::thread::spawn(move || {
        let result = pump(&mut reader, &task_stop, |chunk| {
            task_count.fetch_add(1, Ordering::Relaxed);
            task_bytes.fetch_add(chunk.len() as u64, Ordering::Relaxed);
            let _ = app.emit(
                "bt-data",
                serde_json::json!({
                    "transport": "serial",
                    "port": task_port,
                    "b64": B64.encode(chunk),
                    "len": chunk.len(),
                }),
            );
            // Açık oturum kaydı varsa aynı bayt ANINDA dosyaya yazılır
            // (halka tampon kırpar, kayıt kırpmaz).
            if let Some(state) = app.try_state::<AppState>() {
                crate::session_record::append(&state, chunk);
            }
        });
        let reason = match &result {
            Ok(()) => "port kapandı".to_string(),
            Err(e) => e.clone(),
        };
        if let Ok(mut guard) = task_error.lock() {
            *guard = Some(reason.clone());
        }
        // Kopma: süresi dolmuş oturumu bırak (yalnız HÂLÂ bu port ise) ve haber ver.
        if let Some(state) = app.try_state::<AppState>() {
            let mut guard = state.bt_link.lock().unwrap_or_else(|e| e.into_inner());
            let same = matches!(
                guard.as_ref(),
                Some(crate::commands::DeviceSession::Serial(s)) if s.port_name == task_port
            );
            if same {
                *guard = None;
            }
            drop(guard);
            // Kopma bu oturuma aitse kayıt da kapatılır (yanlış oturumu kapatmamak
            // için yalnız `same` durumunda).
            if same {
                crate::session_record::stop(&state);
            }
        }
        let _ = app.emit(
            "bt-link",
            serde_json::json!({
                "connected": false,
                "transport": "serial",
                "port": task_port,
                "reason": reason,
            }),
        );
    });
    session.reader = Some(handle);
    Ok(session)
}

/// Aktif seri oturumu kapatır: durma bayrağı + iş parçacığı + port tanıtıcısı.
///
/// Kilit tutulurken iş parçacığı `join` EDİLMEZ (UI/kopma yolu bloklanmasın);
/// port düşürülünce bloklayan `read` hata ile döner ve iş parçacığı kendini
/// bitirir.
pub fn disconnect(session: SerialSession) {
    session.stop.store(true, Ordering::Relaxed);
    drop(session.port);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;
    use std::sync::atomic::AtomicBool;

    #[test]
    fn parse_baud_kabul_ve_red() {
        assert_eq!(parse_baud("115200").unwrap(), 115_200);
        assert_eq!(parse_baud(" 9600 ").unwrap(), 9_600);
        assert_eq!(parse_baud("300").unwrap(), 300);
        assert_eq!(parse_baud("1000000").unwrap(), 1_000_000);
        assert!(parse_baud("").is_err());
        assert!(parse_baud("abc").is_err());
        assert!(parse_baud("0").is_err());
        assert!(parse_baud("299").is_err());
        assert!(parse_baud("1000001").is_err());
        // Sessiz varsayılan YOK: bozuk girdi hata döner.
        assert!(parse_baud("115200.5").is_err());
    }

    #[test]
    fn port_etiketi_os_turunden_turetilir() {
        let (label, bt) = describe_port("COM5", &serialport::SerialPortType::BluetoothPort);
        assert_eq!(label, "COM5 · Bluetooth");
        assert!(bt);
        let (label, bt) = describe_port("COM3", &serialport::SerialPortType::Unknown);
        assert_eq!(label, "COM3");
        assert!(!bt, "bilinmeyen tür Bluetooth diye yazılmaz");
        let usb = serialport::SerialPortType::UsbPort(serialport::UsbPortInfo {
            vid: 0,
            pid: 0,
            serial_number: None,
            manufacturer: Some("Acme".into()),
            product: Some("Sensor".into()),
        });
        let (label, bt) = describe_port("COM7", &usb);
        assert_eq!(label, "COM7 · USB (Acme Sensor)");
        assert!(!bt);
    }

    /// Port listesi: Bluetooth SPP portları ÖNCE, sonra ada göre; yinelenen atılır.
    #[test]
    fn port_sirasi_bluetooth_once() {
        let bt = |n: &str| PortInfo {
            name: n.to_string(),
            label: format!("{n} · Bluetooth"),
            is_bluetooth: true,
        };
        let other = |n: &str| PortInfo {
            name: n.to_string(),
            label: n.to_string(),
            is_bluetooth: false,
        };
        let mut list = vec![other("COM7"), bt("COM5"), other("COM1"), bt("COM3"), bt("COM5")];
        sort_ports(&mut list);
        let names: Vec<&str> = list.iter().map(|p| p.name.as_str()).collect();
        assert_eq!(names, vec!["COM3", "COM5", "COM1", "COM7"]);
        assert!(list[0].is_bluetooth && list[1].is_bluetooth);
    }

    /// Tarama planı: port × baud, sıra korunur, yinelenen baud bir kez denenir.
    #[test]
    fn tarama_plani_port_carpi_hiz_ve_yineleme_atar() {
        let port = |n: &str| PortInfo {
            name: n.to_string(),
            label: n.to_string(),
            is_bluetooth: false,
        };
        let ports = vec![port("COM3"), port("COM5")];
        let plan = scan_plan(&ports, &[9_600, 19_200, 9_600]);
        assert_eq!(
            plan,
            vec![
                ("COM3".to_string(), 9_600),
                ("COM3".to_string(), 19_200),
                ("COM5".to_string(), 9_600),
                ("COM5".to_string(), 19_200),
            ]
        );
        assert!(scan_plan(&[], &COMMON_BAUDS).is_empty(), "port yokken deneme yok");
        assert!(
            scan_plan(&ports, &[]).is_empty(),
            "hız listesi boşken uydurma hız denenmez"
        );
        // Yaygın liste tek kaynaktan gelir ve sıralıdır.
        assert_eq!(scan_plan(&ports, &COMMON_BAUDS).len(), 2 * COMMON_BAUDS.len());
    }

    /// Bütçe kapısı: süre dolunca kalan kombinasyon DENENMEZ (panel kilitlenmez).
    #[test]
    fn tarama_butcesi_dolunca_durur() {
        assert!(!budget_spent(0, SCAN_BUDGET_MS));
        assert!(!budget_spent(SCAN_BUDGET_MS - 1, SCAN_BUDGET_MS));
        assert!(budget_spent(SCAN_BUDGET_MS, SCAN_BUDGET_MS));
        assert!(budget_spent(SCAN_BUDGET_MS + 5_000, SCAN_BUDGET_MS));
        // Dinleme penceresi sabittir ve bütçeden küçüktür (en az birkaç deneme sığar).
        assert!(SCAN_WAIT_MS < SCAN_BUDGET_MS);
    }

    /// Deneme okuması: bayt/parça sayar, örneği 128 baytla SINIRLAR, EOF'ta süre beklemez.
    #[test]
    fn deneme_okumasi_ornegi_sinirlar_ve_eof_ile_biter() {
        let data = vec![b'a'; 300];
        let mut reader = Cursor::new(data);
        let (bytes, chunks, sample, timed_out) =
            read_until(&mut reader, Duration::from_millis(200)).expect("okuma hatasız");
        assert_eq!(bytes, 300, "gelen bayt sayısı ölçülür");
        assert_eq!(chunks, 1);
        assert_eq!(sample.len(), PROBE_SAMPLE_BYTES, "örnek sınırı aşılmaz");
        assert!(!timed_out, "akış tükendiğinde süre dolmuş sayılmaz");
    }

    /// Sessiz port: süre dolunca 0 baytla döner (uydurma veri yok).
    #[test]
    fn deneme_okumasi_sessiz_portta_sifir_bayt_doner() {
        struct Sessiz;
        impl Read for Sessiz {
            fn read(&mut self, _buf: &mut [u8]) -> std::io::Result<usize> {
                Err(std::io::Error::new(ErrorKind::TimedOut, "boşta"))
            }
        }
        let mut reader = Sessiz;
        let started = Instant::now();
        let (bytes, chunks, sample, timed_out) =
            read_until(&mut reader, Duration::from_millis(120)).expect("boşta kalma hata değil");
        assert_eq!(bytes, 0);
        assert_eq!(chunks, 0);
        assert!(sample.is_empty(), "veri yokken örnek üretilmez");
        assert!(timed_out);
        assert!(started.elapsed() >= Duration::from_millis(100), "pencere gerçekten beklenir");
    }

    /// Okuma döngüsü: parçalar sırayla `sink`e gider, EOF'ta temiz kapanır.
    #[test]
    fn pump_parcalari_sirayla_verir_ve_eof_ile_biter() {
        let data = b"{\"a\":1}\n[2,3]\n".to_vec();
        let mut reader = Cursor::new(data);
        let stop = AtomicBool::new(false);
        let mut chunks: Vec<Vec<u8>> = Vec::new();
        let result = pump(&mut reader, &stop, |chunk| chunks.push(chunk.to_vec()));
        assert!(result.is_ok(), "EOF kopma değil: {result:?}");
        let joined: Vec<u8> = chunks.concat();
        assert_eq!(joined, b"{\"a\":1}\n[2,3]\n");
        assert!(chunks.len() >= 1);
    }

    /// Durma bayrağı kaldırıldığında döngü VERİ BEKLEMEDEN biter.
    #[test]
    fn pump_durma_bayraginda_veri_beklemeden_biter() {
        struct Blocker;
        impl Read for Blocker {
            fn read(&mut self, _buf: &mut [u8]) -> std::io::Result<usize> {
                Err(std::io::Error::new(ErrorKind::TimedOut, "boşta"))
            }
        }
        let mut reader = Blocker;
        let stop = AtomicBool::new(true);
        let mut seen = 0usize;
        let result = pump(&mut reader, &stop, |_| seen += 1);
        assert!(result.is_ok());
        assert_eq!(seen, 0, "durma bayrağı kalkmışken hiç okuma yapılmaz");
    }

    /// Boşta kalma (TimedOut) kopma DEĞİLDİR: cihaz sessizken döngü devam eder.
    #[test]
    fn pump_bosta_kalmayi_kopma_saymaz() {
        struct SessizSonraVeri {
            reads: usize,
            stop: Arc<AtomicBool>,
        }
        impl Read for SessizSonraVeri {
            fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
                self.reads += 1;
                if self.reads <= 3 {
                    return Err(std::io::Error::new(ErrorKind::TimedOut, "boşta"));
                }
                buf[..2].copy_from_slice(b"OK");
                self.stop.store(true, Ordering::Relaxed); // bir sonraki turda bitsin
                Ok(2)
            }
        }
        let stop = Arc::new(AtomicBool::new(false));
        let mut reader = SessizSonraVeri {
            reads: 0,
            stop: stop.clone(),
        };
        let mut chunks = Vec::new();
        let result = pump(&mut reader, &stop, |c| chunks.push(c.to_vec()));
        assert!(result.is_ok());
        assert_eq!(chunks, vec![b"OK".to_vec()]);
        assert!(reader.reads >= 4);
    }
}
