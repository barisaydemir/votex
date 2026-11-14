//! Tablet hattı — uygulama açılınca KENDİLİĞİNDEN açılan iki yerel servis.
//!
//! Neden: tablet aynı ağdaki tarayıcıda çalışıyor; tarayıcıda BLE/`invoke` yok.
//! Operatörün eskiden elle `npm run relay` + `npm run dev:tablet` çalıştırması
//! gerekiyordu ve uygulama köprüsüz açılınca tablet boş kalıyordu (0.4.481'de
//! ölçüldü: 1421/1422 hiç dinlemiyordu). Artık iki servis de uygulamanın içinde:
//!
//!  1) KÖPRÜ `0.0.0.0:1422` — `scripts/liveRelay.mjs` ile AYNI sözleşme:
//!     `POST /publish` yalnız geri döngüden (ölçüm yazması), `GET /snapshot`
//!     ağdan (salt-okuma), `POST /command` ağdan yalnız sabit iki eylem,
//!     `GET /commands` yalnız geri döngüden. Sınırlar da aynıdır; iki tarafı
//!     `ui/live/__tests__/tabletLinkContract.test.js` kilitler (sessiz kayma yok).
//!     **Ayrıca SAYFA:** tablet eski adresi (`http://<PC-IP>:1422/`) açınca JSON
//!     değil ARAYÜZ görür — `/`, `/index.html` ve `/assets/*` gömülü varlıktan
//!     servis edilir (`relay_page_path`); JSON bilgi `/info`'dadır.
//!  2) TABLET SAYFASI `0.0.0.0:1421` — uygulamanın GÖMÜLÜ arayüzü
//!     (`frontendDist`) HTTP ile servis edilir: ikinci bir dosya kopyası,
//!     ikinci bir derleme yok (`AssetResolver`).
//!
//! Ağ yüzeyi ölçülmüştür, varsayım değil: sunucu dosya okumaz (gömülü varlık
//! hariç), süreç çalıştırmaz, ağdan gelen komut yalnız sabit listeyi kuyruğa
//! yazar; ölçüm yazması geri döngü kapısındadır.

use std::io::Write;
use std::net::{IpAddr, SocketAddr, TcpListener, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::Duration;

use serde_json::{json, Map, Value};
use tauri::{AppHandle, Emitter};

use votex_prob::http;

/// Tablet sayfasının adresi — `npm run dev:tablet` ile aynı port (1421).
pub const TABLET_PAGE_ADDR: &str = "0.0.0.0:1421";
/// Köprünün adresi — `scripts/liveRelay.mjs` ile aynı port (1422).
pub const TABLET_RELAY_ADDR: &str = "0.0.0.0:1422";
/// Tek yayın gövdesi sınırı (JS köprüsüyle aynı: 4 MB).
pub const RELAY_MAX_BODY_BYTES: usize = 4_194_304;
/// Tek yayında taşınacak en çok nokta (JS köprüsüyle aynı: 20 000).
pub const RELAY_MAX_POINTS: usize = 20_000;
/// Teşhis satırı sınırı (JS köprüsüyle aynı: 64 değer).
pub const RELAY_MAX_ROW_VALUES: usize = 64;
/// Komut kuyruğu sınırı (JS köprüsüyle aynı: 16).
pub const RELAY_MAX_COMMANDS: usize = 16;
/// Ağdan kabul edilen komut eylemleri — SABİT liste (`record.start`/`record.stop`).
pub const RELAY_ACTIONS: [&str; 2] = ["record.start", "record.stop"];

/// Köprünün tuttuğu tek anlık görüntü + komut kuyruğu.
///
/// Sunucu burada YALNIZ veri tutar: hiçbir istek dosya okumaz, süreç çalıştırmaz.
#[derive(Default)]
pub struct RelayStore {
    snapshot: Mutex<Option<Value>>,
    commands: Mutex<Vec<Value>>,
    published: AtomicU64,
}

/// Süreç ömrü boyunca tek köprü deposu (uygulama açılışında kurulur).
pub fn store() -> &'static RelayStore {
    static STORE: OnceLock<RelayStore> = OnceLock::new();
    STORE.get_or_init(RelayStore::default)
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Sonlu sayı mı? Okunamayan alan `None` döner (uydurma 0 yazılmaz).
fn finite(value: &Value) -> Option<f64> {
    let n = match value {
        Value::Number(n) => n.as_f64(),
        Value::String(s) if !s.trim().is_empty() => s.trim().parse::<f64>().ok(),
        _ => None,
    }?;
    if n.is_finite() {
        Some(n)
    } else {
        None
    }
}

fn field_finite(obj: &Map<String, Value>, key: &str) -> Option<f64> {
    obj.get(key).and_then(finite)
}

/// Teşhis satırı: yalnız sonlu sayılar, sınırlı uzunluk; boşsa `null`.
pub fn sanitise_row(value: &Value) -> Option<Vec<f64>> {
    let arr = value.as_array()?;
    let mut out = Vec::new();
    for item in arr.iter().take(RELAY_MAX_ROW_VALUES) {
        if let Some(v) = finite(item) {
            out.push(v);
        }
    }
    if out.is_empty() {
        None
    } else {
        Some(out)
    }
}

/// Kayıt künyesi: masaüstünün KENDİ kayıt durumu; boşsa `null`.
pub fn sanitise_record(value: &Value) -> Option<Value> {
    let obj = value.as_object()?;
    let active = obj.get("active").and_then(Value::as_bool).unwrap_or(false);
    let text: String = obj
        .get("text")
        .and_then(Value::as_str)
        .unwrap_or("")
        .chars()
        .take(200)
        .collect();
    if text.is_empty() && !active {
        return None;
    }
    Some(json!({ "active": active, "text": text }))
}

/// Yayını doğrular ve sadeleştirir; okunabilir nokta yoksa yayın REDDEDİLİR.
///
/// "0 noktalı yayın" tablette boş haritayı gerçek sanardı; bu yüzden boş yayın
/// hata döner ve köprüdeki önceki görüntü korunur.
pub fn sanitise_snapshot(payload: &Value, now_ms: u64) -> Result<Value, String> {
    let Some(obj) = payload.as_object() else {
        return Err("yayın gövdesi boş".to_string());
    };
    let mut points: Vec<Value> = Vec::new();
    if let Some(raw) = obj.get("points").and_then(Value::as_array) {
        for item in raw {
            let Some(p) = item.as_object() else { continue };
            let (Some(x), Some(y), Some(magnetic)) = (
                field_finite(p, "x"),
                field_finite(p, "y"),
                field_finite(p, "magnetic"),
            ) else {
                continue;
            };
            points.push(json!({ "x": x, "y": y, "magnetic": magnetic }));
        }
    }
    if points.is_empty() {
        return Err("yayında okunabilir ölçüm noktası yok".to_string());
    }
    let dropped = points.len().saturating_sub(RELAY_MAX_POINTS);
    if dropped > 0 {
        points.drain(0..dropped);
    }
    let at = field_finite(obj, "at").map(|v| v.max(0.0) as u64).unwrap_or(now_ms);
    let unit = match obj.get("unit").and_then(Value::as_str) {
        Some("m") => json!("m"),
        _ => Value::Null,
    };
    let position_note: String = obj
        .get("positionNote")
        .and_then(Value::as_str)
        .unwrap_or("")
        .chars()
        .take(300)
        .collect();
    let row = sanitise_row(obj.get("row").unwrap_or(&Value::Null));
    let record = sanitise_record(obj.get("record").unwrap_or(&Value::Null));
    Ok(json!({
        "at": at,
        "receivedAt": now_ms,
        "unit": unit,
        "positionNote": position_note,
        "row": row,
        "record": record,
        "points": points,
        "dropped": dropped,
    }))
}

/// Köprü isteğini karara çevirir (saf; sunucu yalnız bunu çağırır).
///
/// `loopback` yalnız GERİ DÖNGÜDEN gelen isteklerde true'dur: ölçüm yazması ve
/// komut tüketimi bu kapıya bağlıdır, ağdaki başka bir cihaz ölçüm basamaz.
pub fn relay_response(
    store: &RelayStore,
    method: &str,
    path: &str,
    body: &str,
    loopback: bool,
    now: u64,
) -> (u16, String) {
    let method = method.trim().to_ascii_uppercase();
    let path = path.split('?').next().unwrap_or("/");
    if method == "OPTIONS" {
        return (204, String::new());
    }
    match (method.as_str(), path) {
        ("GET", "/snapshot") => {
            let snapshot = store
                .snapshot
                .lock()
                .ok()
                .and_then(|guard| guard.clone())
                .unwrap_or_else(|| {
                    json!({
                        "at": null,
                        "points": [],
                        "unit": null,
                        "positionNote": "",
                        "row": null,
                        "record": null,
                        "empty": true,
                    })
                });
            (200, snapshot.to_string())
        }
        ("POST", "/publish") => {
            if !loopback {
                return (
                    403,
                    json!({ "ok": false, "reason": "yayın yalnız masaüstünden (geri döngü) kabul edilir" })
                        .to_string(),
                );
            }
            let parsed: Value = match serde_json::from_str(body) {
                Ok(v) => v,
                Err(_) => {
                    return (
                        400,
                        json!({ "ok": false, "reason": "gövde JSON değil" }).to_string(),
                    )
                }
            };
            match sanitise_snapshot(&parsed, now) {
                Ok(snapshot) => {
                    let points = snapshot
                        .get("points")
                        .and_then(Value::as_array)
                        .map(|a| a.len())
                        .unwrap_or(0);
                    let dropped = snapshot.get("dropped").and_then(Value::as_u64).unwrap_or(0);
                    if let Ok(mut guard) = store.snapshot.lock() {
                        *guard = Some(snapshot);
                    }
                    store.published.fetch_add(1, Ordering::Relaxed);
                    (
                        200,
                        json!({ "ok": true, "points": points, "dropped": dropped }).to_string(),
                    )
                }
                Err(reason) => (422, json!({ "ok": false, "reason": reason }).to_string()),
            }
        }
        ("POST", "/command") => {
            let parsed: Value = match serde_json::from_str(body) {
                Ok(v) => v,
                Err(_) => {
                    return (
                        400,
                        json!({ "ok": false, "reason": "gövde JSON değil" }).to_string(),
                    )
                }
            };
            let action = parsed
                .get("action")
                .and_then(Value::as_str)
                .unwrap_or("")
                .trim()
                .to_string();
            if !RELAY_ACTIONS.contains(&action.as_str()) {
                return (
                    422,
                    json!({
                        "ok": false,
                        "reason": format!(
                            "bilinmeyen komut: {}",
                            if action.is_empty() { "(boş)" } else { action.as_str() }
                        ),
                        "allowed": RELAY_ACTIONS,
                    })
                    .to_string(),
                );
            }
            let mut queued = 0usize;
            if let Ok(mut queue) = store.commands.lock() {
                let id = format!("{now}-{}", queue.len());
                queue.push(json!({ "id": id, "action": action, "at": now }));
                while queue.len() > RELAY_MAX_COMMANDS {
                    queue.remove(0);
                }
                queued = queue.len();
            }
            (
                200,
                json!({ "ok": true, "action": action, "queued": queued }).to_string(),
            )
        }
        ("GET", "/commands") => {
            if !loopback {
                return (
                    403,
                    json!({ "ok": false, "reason": "komutlar yalnız masaüstünden (geri döngü) okunur" })
                        .to_string(),
                );
            }
            let list = store
                .commands
                .lock()
                .map(|mut guard| std::mem::take(&mut *guard))
                .unwrap_or_default();
            (200, json!({ "ok": true, "commands": list }).to_string())
        }
        ("GET", "/") | ("GET", "/info") => (
            200,
            json!({
                "ok": true,
                "role": "Votex canlı yayın köprüsü (uygulama içinde)",
                "page": "GET / (gömülü arayüz) · bu bilgi: GET /info",
                "write": "POST /publish (yalnız geri döngü)",
                "read": "GET /snapshot (ağ, salt-okuma)",
                "command": "POST /command (ağ: yalnız kayıt başlat/durdur) · GET /commands (yalnız geri döngü)",
                "points": store
                    .snapshot
                    .lock()
                    .ok()
                    .and_then(|g| g.as_ref().and_then(|s| s.get("points")).and_then(Value::as_array).map(|a| a.len()))
                    .unwrap_or(0),
                "queued": store.commands.lock().map(|q| q.len()).unwrap_or(0),
            })
            .to_string(),
        ),
        _ => (
            404,
            json!({ "ok": false, "reason": "yol yok" }).to_string(),
        ),
    }
}

/// İstenen yolu gömülü varlık anahtarına çevirir; tehlikeli yol `None`.
///
/// `..`/`.` parçaları ve ters bölü reddedilir — sunucu kök dışına çıkamaz.
pub fn asset_key(path: &str) -> Option<String> {
    let clean = path.split('?').next().unwrap_or("/");
    if !clean.starts_with('/') {
        return None;
    }
    let rel = clean.trim_start_matches('/');
    if rel.is_empty() {
        return Some("index.html".to_string());
    }
    if rel.contains('\\') || rel.split('/').any(|seg| seg == ".." || seg == ".") {
        return None;
    }
    Some(rel.to_string())
}

/// Uzantıdan içerik türü (gömülü varlığın türü boşsa kullanılır).
pub fn mime_for(key: &str) -> &'static str {
    match key.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str() {
        "html" | "htm" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "wasm" => "application/wasm",
        _ => "application/octet-stream",
    }
}

/// Gömülü arayüzden yanıt üretir (SPA: uzantısız yol → `index.html`).
fn asset_response(app: &AppHandle, path: &str) -> (u16, Vec<u8>, String) {
    let Some(key) = asset_key(path) else {
        return (
            404,
            "kaynak yolu geçersiz".as_bytes().to_vec(),
            "text/plain; charset=utf-8".to_string(),
        );
    };
    let resolver = app.asset_resolver();
    if let Some(asset) = resolver.get(key.clone()) {
        let mime = if asset.mime_type.is_empty() {
            mime_for(&key).to_string()
        } else {
            asset.mime_type.to_string()
        };
        return (200, asset.bytes.to_vec(), mime);
    }
    if !key.contains('.') {
        if let Some(asset) = resolver.get("index.html".to_string()) {
            let mime = if asset.mime_type.is_empty() {
                mime_for("index.html").to_string()
            } else {
                asset.mime_type.to_string()
            };
            return (200, asset.bytes.to_vec(), mime);
        }
    }
    (
        404,
        "bulunamadı".as_bytes().to_vec(),
        "text/plain; charset=utf-8".to_string(),
    )
}

fn write_bytes(stream: &mut TcpStream, status: u16, body: &[u8], mime: &str) -> Result<(), String> {
    let header = format!(
        "HTTP/1.1 {status} {}\r\nContent-Type: {mime}\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        http::reason_phrase(status),
        body.len()
    );
    stream
        .write_all(header.as_bytes())
        .and_then(|_| stream.write_all(body))
        .map_err(|e| e.to_string())
}

fn handle_page(app: &AppHandle, mut stream: TcpStream) -> Result<(), String> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let buf = http::read_request_with_limit(&mut stream, 64 * 1024)?;
    if buf.is_empty() {
        return Ok(());
    }
    let raw = String::from_utf8_lossy(&buf);
    let (method, path, _body) = http::parse_http(&raw)?;
    if method.eq_ignore_ascii_case("OPTIONS") {
        return write_bytes(&mut stream, 204, &[], "text/plain; charset=utf-8");
    }
    if !method.eq_ignore_ascii_case("GET") && !method.eq_ignore_ascii_case("HEAD") {
        return write_bytes(
            &mut stream,
            405,
            "yalnız GET".as_bytes(),
            "text/plain; charset=utf-8",
        );
    }
    let (status, bytes, mime) = asset_response(app, &path);
    write_bytes(&mut stream, status, &bytes, &mime)
}

/// Köprü portunda SAYFA olarak servis edilen yollar.
///
/// Tablet sahada eski adresi (`:1422/`) açar; orada JSON görmek yerine arayüzü
/// görsün diye `/`, `/index.html`, `/assets/*` ve kök görseller gömülü varlıktan
/// sunulur. Köprünün JSON yolları (`/snapshot`, `/publish`, `/command`,
/// `/commands`, `/info`) bu kapının DIŞINDADIR — sözleşme değişmez.
pub fn relay_page_path(path: &str) -> bool {
    let p = path.split('?').next().unwrap_or("/");
    if p == "/" || p == "/index.html" {
        return true;
    }
    if let Some(rest) = p.strip_prefix("/assets/") {
        return !rest.is_empty()
            && rest
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'));
    }
    matches!(p, "/votex-logo.webp" | "/votex-logo.png" | "/favicon.ico")
}

fn handle_relay(app: &AppHandle, mut stream: TcpStream) -> Result<(), String> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let loopback = stream
        .peer_addr()
        .map(|addr: SocketAddr| addr.ip().is_loopback())
        .unwrap_or(false);
    let buf = match http::read_request_with_limit(&mut stream, RELAY_MAX_BODY_BYTES) {
        Ok(buf) => buf,
        Err(err) if err.contains("gövde çok büyük") => {
            return http::write_response(
                &mut stream,
                413,
                "{\"ok\":false,\"reason\":\"gövde çok büyük\"}",
            )
        }
        Err(err) => return Err(err),
    };
    if buf.is_empty() {
        return Ok(());
    }
    let raw = String::from_utf8_lossy(&buf);
    let (method, path, body) = http::parse_http(&raw)?;
    // SAYFA önce: tablet eski adresi açınca JSON değil arayüz görür.
    if (method.eq_ignore_ascii_case("GET") || method.eq_ignore_ascii_case("HEAD"))
        && relay_page_path(&path)
    {
        let (status, bytes, mime) = asset_response(app, &path);
        return write_bytes(&mut stream, status, &bytes, &mime);
    }
    let (status, payload) = relay_response(store(), &method, &path, body, loopback, now_ms());
    http::write_response(&mut stream, status, &payload)
}

/// Sayfa servisinin portu — ölçüm ve denetim AYNI sabitten okur.
pub fn page_port() -> u16 {
    TABLET_PAGE_ADDR
        .rsplit(':')
        .next()
        .and_then(|port| port.parse().ok())
        .unwrap_or(1421)
}

/// Köprü servisinin portu.
pub fn relay_port() -> u16 {
    TABLET_RELAY_ADDR
        .rsplit(':')
        .next()
        .and_then(|port| port.parse().ok())
        .unwrap_or(1422)
}

/// Bağlantı noktası ölçümü: yalnız gerçekten bağlantı kabul ediyorsa `true`.
///
/// Denetim (`commands::tablet_cmds`) bu ölçümü kullanır; ikinci bir port kuralı
/// yazma. Bu modül KABUK/SÜREÇ ÇAĞIRMAZ (`tabletLinkContract` testi kilitler) —
/// `netsh` sorgusu bu yüzden ayrı komut modülündedir.
pub(crate) fn port_listening(port: u16) -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    TcpStream::connect_timeout(&addr, Duration::from_millis(400)).is_ok()
}

/// Bu makinenin ağ adresi (tablet adresini yazmak için).
///
/// UDP soketi bağlanır ama PAKET GÖNDERMEZ; yalnız yerel adresi okunur.
pub(crate) fn lan_ip() -> Option<IpAddr> {
    let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("8.8.8.8:80").ok()?;
    socket.local_addr().ok().map(|addr| addr.ip())
}

fn emit_status(app: &AppHandle, service: &str, listening: bool, addr: &str, message: &str) {
    let url = if service == "page" && listening {
        lan_ip().map(|ip| {
            let port = TABLET_PAGE_ADDR.rsplit(':').next().unwrap_or("1421");
            format!("http://{ip}:{port}/")
        })
    } else {
        None
    };
    let _ = app.emit(
        "tablet-link",
        json!({
            "ok": listening,
            "service": service,
            "listening": listening,
            "addr": addr,
            "url": url,
            "message": message,
        }),
    );
}

fn spawn_relay(app: AppHandle) {
    thread::spawn(move || {
        let listener = match TcpListener::bind(TABLET_RELAY_ADDR) {
            Ok(listener) => listener,
            Err(err) => {
                eprintln!("[votex] tablet köprüsü açılamadı ({TABLET_RELAY_ADDR}): {err}");
                emit_status(
                    &app,
                    "relay",
                    false,
                    TABLET_RELAY_ADDR,
                    &format!("köprü açılamadı: {err}"),
                );
                return;
            }
        };
        eprintln!(
            "[votex] tablet köprüsü http://{TABLET_RELAY_ADDR} — yazma yalnız geri döngü, okuma ağ"
        );
        emit_status(&app, "relay", true, TABLET_RELAY_ADDR, "köprü açık");
        for stream in listener.incoming() {
            match stream {
                Ok(stream) => {
                    let app = app.clone();
                    thread::spawn(move || {
                        if let Err(err) = handle_relay(&app, stream) {
                            eprintln!("[votex] köprü isteği: {err}");
                        }
                    });
                }
                Err(err) => eprintln!("[votex] köprü accept: {err}"),
            }
        }
    });
}

fn spawn_page(app: AppHandle) {
    thread::spawn(move || {
        let listener = match TcpListener::bind(TABLET_PAGE_ADDR) {
            Ok(listener) => listener,
            Err(err) => {
                eprintln!("[votex] tablet sayfası açılamadı ({TABLET_PAGE_ADDR}): {err}");
                emit_status(
                    &app,
                    "page",
                    false,
                    TABLET_PAGE_ADDR,
                    &format!("tablet sayfası açılamadı: {err}"),
                );
                return;
            }
        };
        let url = lan_ip()
            .map(|ip| {
                let port = TABLET_PAGE_ADDR.rsplit(':').next().unwrap_or("1421");
                format!("http://{ip}:{port}/")
            })
            .unwrap_or_else(|| format!("http://<PC-LAN-IP>:{TABLET_PAGE_ADDR}/"));
        eprintln!("[votex] tablet sayfası {url} (gömülü arayüz)");
        emit_status(&app, "page", true, TABLET_PAGE_ADDR, "tablet sayfası açık");
        for stream in listener.incoming() {
            match stream {
                Ok(stream) => {
                    let app = app.clone();
                    thread::spawn(move || {
                        if let Err(err) = handle_page(&app, stream) {
                            eprintln!("[votex] tablet sayfası isteği: {err}");
                        }
                    });
                }
                Err(err) => eprintln!("[votex] tablet sayfası accept: {err}"),
            }
        }
    });
}

/// Uygulama açılışında köprüyü ve tablet sayfasını başlat (bloklamaz).
pub fn start(app: AppHandle) {
    spawn_relay(app.clone());
    spawn_page(app);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snapshot_body(points: Value) -> String {
        json!({
            "at": 1_700_000_000_000u64,
            "unit": "m",
            "positionNote": "",
            "row": [1, -2, 3.5],
            "record": { "active": true, "text": "● kayıt" },
            "points": points,
        })
        .to_string()
    }

    #[test]
    fn publish_from_network_is_rejected() {
        let store = RelayStore::default();
        let (status, body) = relay_response(
            &store,
            "POST",
            "/publish",
            &snapshot_body(json!([{ "x": 0, "y": 1, "magnetic": 2 }])),
            false,
            1,
        );
        assert_eq!(status, 403);
        assert!(body.contains("geri döngü"));
        assert!(store.snapshot.lock().unwrap().is_none(), "ağdan yazma depoya girmemeli");
    }

    #[test]
    fn loopback_publish_then_snapshot_roundtrip() {
        let store = RelayStore::default();
        let (status, body) = relay_response(
            &store,
            "POST",
            "/publish",
            &snapshot_body(json!([
                { "x": 0.5, "y": -1, "magnetic": 12 },
                { "x": "1.5", "y": 2, "magnetic": "3" },
                { "x": null, "y": 1, "magnetic": 2 }
            ])),
            true,
            99,
        );
        assert_eq!(status, 200);
        assert!(body.contains("\"points\":2"), "bozuk nokta atılmalı: {body}");
        let (status, body) = relay_response(&store, "GET", "/snapshot", "", false, 100);
        assert_eq!(status, 200);
        let parsed: Value = serde_json::from_str(&body).unwrap();
        assert_eq!(parsed["points"].as_array().unwrap().len(), 2);
        assert_eq!(parsed["receivedAt"], 99);
        assert_eq!(parsed["unit"], "m");
        assert_eq!(parsed["row"].as_array().unwrap().len(), 3);
        assert_eq!(parsed["record"]["active"], true);
    }

    #[test]
    fn empty_publish_is_rejected_and_previous_kept() {
        let store = RelayStore::default();
        let _ = relay_response(
            &store,
            "POST",
            "/publish",
            &snapshot_body(json!([{ "x": 0, "y": 0, "magnetic": 1 }])),
            true,
            1,
        );
        let (status, body) = relay_response(&store, "POST", "/publish", &snapshot_body(json!([])), true, 2);
        assert_eq!(status, 422);
        assert!(body.contains("ölçüm noktası yok"));
        let (_, after) = relay_response(&store, "GET", "/snapshot", "", false, 3);
        assert!(after.contains("\"x\":0.0"), "önceki yayın korunmalı: {after}");
    }

    #[test]
    fn publish_rejects_non_json_and_caps_points() {
        let store = RelayStore::default();
        let (status, _) = relay_response(&store, "POST", "/publish", "{bozuk", true, 1);
        assert_eq!(status, 400);
        let many: Vec<Value> = (0..(RELAY_MAX_POINTS + 5))
            .map(|i| json!({ "x": i as f64, "y": 0.0, "magnetic": 1.0 }))
            .collect();
        let (status, body) =
            relay_response(&store, "POST", "/publish", &snapshot_body(json!(many)), true, 2);
        assert_eq!(status, 200);
        assert!(body.contains("\"dropped\":5"), "en yeniler tutulmalı: {body}");
        let (_, snap) = relay_response(&store, "GET", "/snapshot", "", false, 3);
        let parsed: Value = serde_json::from_str(&snap).unwrap();
        assert_eq!(parsed["points"].as_array().unwrap().len(), RELAY_MAX_POINTS);
    }

    #[test]
    fn commands_only_accept_fixed_actions_and_loopback_drain() {
        let store = RelayStore::default();
        let (status, _) = relay_response(
            &store,
            "POST",
            "/command",
            "{\"action\":\"record.erase\"}",
            false,
            1,
        );
        assert_eq!(status, 422);
        let (status, _) =
            relay_response(&store, "POST", "/command", "{\"action\":\"record.start\"}", false, 2);
        assert_eq!(status, 200);
        let (status, body) = relay_response(&store, "GET", "/commands", "", false, 3);
        assert_eq!(status, 403, "ağdan kuyruk okunamaz: {body}");
        let (status, body) = relay_response(&store, "GET", "/commands", "", true, 4);
        assert_eq!(status, 200);
        assert!(body.contains("record.start"));
        let (_, after) = relay_response(&store, "GET", "/commands", "", true, 5);
        assert!(after.contains("\"commands\":[]"), "kuyruk bir kez tüketilir");
    }

    #[test]
    fn command_queue_is_bounded() {
        let store = RelayStore::default();
        for i in 0..(RELAY_MAX_COMMANDS + 4) {
            let (status, _) = relay_response(
                &store,
                "POST",
                "/command",
                "{\"action\":\"record.stop\"}",
                false,
                i as u64,
            );
            assert_eq!(status, 200);
        }
        let (_, body) = relay_response(&store, "GET", "/commands", "", true, 99);
        let parsed: Value = serde_json::from_str(&body).unwrap();
        assert_eq!(parsed["commands"].as_array().unwrap().len(), RELAY_MAX_COMMANDS);
    }

    #[test]
    fn relay_serves_page_paths_only() {
        // Tablet eski adresi açınca ARAYÜZ görür (JSON değil).
        assert!(relay_page_path("/"));
        assert!(relay_page_path("/index.html"));
        assert!(relay_page_path("/assets/main-DZcxjfzD.js"));
        assert!(relay_page_path("/votex-logo.webp"));
        assert!(relay_page_path("/?saha=1"));
        // Köprü sözleşmesi korunur: JSON yolları sayfa sayılmaz.
        assert!(!relay_page_path("/snapshot"));
        assert!(!relay_page_path("/info"));
        assert!(!relay_page_path("/commands"));
        assert!(!relay_page_path("/assets/../gizli.txt"));
        assert!(!relay_page_path("/assets/"));
    }

    #[test]
    fn options_and_unknown_path() {
        let store = RelayStore::default();
        assert_eq!(relay_response(&store, "OPTIONS", "/publish", "", false, 0).0, 204);
        assert_eq!(relay_response(&store, "GET", "/yok", "", true, 0).0, 404);
        let (status, body) = relay_response(&store, "GET", "/snapshot", "", false, 0);
        assert_eq!(status, 200);
        assert!(body.contains("\"empty\":true"), "yayın yokken dürüst boş gövde");
    }

    #[test]
    fn asset_paths_cannot_escape_root() {
        assert_eq!(asset_key("/").as_deref(), Some("index.html"));
        assert_eq!(asset_key("/assets/app.js").as_deref(), Some("assets/app.js"));
        // AYRI tablet modülü gömülü servisten servis edilir (kendi sayfası).
        assert_eq!(asset_key("/x.png?cache=1").as_deref(), Some("x.png"));
        assert_eq!(asset_key("/../gizli.txt"), None);
        assert_eq!(asset_key("/a/../b.js"), None);
        assert_eq!(asset_key("/a\\b.js"), None);
        assert_eq!(asset_key("index.html"), None);
    }

    #[test]
    fn mime_falls_back_by_extension() {
        assert_eq!(mime_for("index.html"), "text/html; charset=utf-8");
        assert_eq!(mime_for("assets/a.js"), "text/javascript; charset=utf-8");
        assert_eq!(mime_for("a.bilinmeyen"), "application/octet-stream");
    }
}
