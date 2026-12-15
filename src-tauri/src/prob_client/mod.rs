//! VOTEX → VotexProb localhost istemcisi (127.0.0.1:18766).
//! Faz A: health / policy / decide stub; yapı matematiği legacy'de kalır.

mod launch;
mod schema;

pub use launch::{spawn_auto_launch_prob, try_launch_prob};
pub use schema::{
    BlobDto, DecisionBatch, EvidenceBatch, HealthResponse, PairPath, ProbEngineStatus, VoidDecision, SCHEMA_VERSION,
};
#[cfg(test)]
pub use schema::{DecisionReport, MetalDecision};

use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

pub const PROB_BRIDGE_ADDR: &str = "127.0.0.1:18766";
const TIMEOUT: Duration = Duration::from_millis(2500);
/// Bağlantı kurma zaman aşımı: motor kapalıyken (SYN düşürülüyor) `connect` varsayılan
/// olarak ~2s bekleyebilir. Probe'un analiz/UI'ı kilitlememesi için kısa tutulur.
const CONNECT_TIMEOUT: Duration = Duration::from_millis(300);
/// Olumsuz probe sonucunun önbellekte kalma süresi. Motor kapalıyken her probe ağa
/// gider; kısa TTL ile analiz ve UI status'u ölü porta tekrar tekrar takılmaz.
const PROBE_NEG_TTL: Duration = Duration::from_millis(1200);

static PROBE_NEG_CACHE: OnceLock<Mutex<Option<(Instant, ProbEngineStatus)>>> = OnceLock::new();

/// Motor canlı mı?
pub fn health() -> Result<HealthResponse, String> {
    let raw = http_get("/health")?;
    serde_json::from_str(&raw).map_err(|e| format!("health parse: {e}"))
}

pub fn get_policy() -> Result<serde_json::Value, String> {
    let raw = http_get("/v1/policy")?;
    serde_json::from_str(&raw).map_err(|e| format!("policy parse: {e}"))
}

pub fn set_policy(policy_id: &str) -> Result<serde_json::Value, String> {
    let body = serde_json::json!({ "policyId": policy_id });
    let raw = http_post("/v1/policy", &body.to_string())?;
    serde_json::from_str(&raw).map_err(|e| format!("policy parse: {e}"))
}

/// Faz A: stub decide — cevap uygulanmaz; bağlantı/parite için.
pub fn decide(batch: &EvidenceBatch) -> Result<DecisionBatch, String> {
    let body = serde_json::to_string(batch).map_err(|e| e.to_string())?;
    let raw = http_post("/v1/decide", &body)?;
    let dec: DecisionBatch = serde_json::from_str(&raw).map_err(|e| format!("decide parse: {e}"))?;
    if dec.schema_version != SCHEMA_VERSION && !dec.schema_version.is_empty() {
        // şimdilik uyarı; yine de döndür
        eprintln!(
            "[votex] VPE schema {} ≠ {} — fallback tercih edilebilir",
            dec.schema_version, SCHEMA_VERSION
        );
    }
    Ok(dec)
}

pub fn probe_status() -> ProbEngineStatus {
    // Motor kapalıyken bağlantı girişimi CONNECT_TIMEOUT kadar sürebilir; olumsuz
    // sonucu PROBE_NEG_TTL süreyle önbellekle (OnceLock + Mutex, panik yok).
    if let Some(cache) = PROBE_NEG_CACHE.get() {
        if let Ok(guard) = cache.lock() {
            if let Some((at, st)) = guard.as_ref() {
                if !st.online && at.elapsed() < PROBE_NEG_TTL {
                    return st.clone();
                }
            }
        }
    }
    let st = match health() {
        Ok(h) => ProbEngineStatus {
            online: h.ok,
            version: h.version,
            policy_id: h.policy_id,
            phase: h.phase.clone(),
            addr: PROB_BRIDGE_ADDR.into(),
            label: if h.ok {
                format!("VPE bağlı · {}", h.phase)
            } else {
                "VPE yanıt geçersiz (health.ok=false)".into()
            },
            fallback: !h.ok,
        },
        Err(e) => ProbEngineStatus {
            online: false,
            version: String::new(),
            policy_id: String::new(),
            phase: String::new(),
            addr: PROB_BRIDGE_ADDR.into(),
            label: format!("VPE kapalı · {e}"),
            fallback: true,
        },
    };
    if !st.online {
        let cache = PROBE_NEG_CACHE.get_or_init(|| Mutex::new(None));
        if let Ok(mut guard) = cache.lock() {
            *guard = Some((Instant::now(), st.clone()));
        }
    }
    st
}

fn http_get(path: &str) -> Result<String, String> {
    http_exchange("GET", path, None)
}

fn http_post(path: &str, body: &str) -> Result<String, String> {
    http_exchange("POST", path, Some(body))
}

fn http_exchange(method: &str, path: &str, body: Option<&str>) -> Result<String, String> {
    let addr: SocketAddr = PROB_BRIDGE_ADDR
        .parse()
        .map_err(|e| format!("bridge addr: {e}"))?;
    let mut stream = TcpStream::connect_timeout(&addr, CONNECT_TIMEOUT)
        .map_err(|e| format!("bağlanamadı: {e}"))?;
    let _ = stream.set_read_timeout(Some(TIMEOUT));
    let _ = stream.set_write_timeout(Some(TIMEOUT));
    let body = body.unwrap_or("");
    let req = format!(
        "{method} {path} HTTP/1.1\r\nHost: {PROB_BRIDGE_ADDR}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    stream
        .write_all(req.as_bytes())
        .map_err(|e| format!("yazma: {e}"))?;
    let mut buf = Vec::new();
    stream
        .read_to_end(&mut buf)
        .map_err(|e| format!("okuma: {e}"))?;
    let raw = String::from_utf8_lossy(&buf);
    let Some(idx) = raw.find("\r\n\r\n") else {
        return Err("HTTP gövde yok".into());
    };
    let headers = &raw[..idx];
    let body = raw[idx + 4..].trim().to_string();
    // Durum satırı TEK yerde ayrıştırılır: geçerli HTTP/1.x satırı da, eski
    // VotexProb'un sürümsüz `200 OK` biçimi de kabul edilir. Eskiden yalnız
    // `HTTP/1.1 200` öneki aranıyordu; motor `200 OK` yazdığı için SAĞLIKLI
    // yanıt "HTTP hatası" sayılıyor, HUD motoru kapalı gösteriyor ve VPE
    // kararları sessizce atılıyordu (0.4.796'da ölçüldü).
    parse_status_line(headers.lines().next().unwrap_or(""))?;
    Ok(body)
}

/// HTTP durum satırından durum kodunu okur.
///
/// Kabul edilen biçimler: `HTTP/1.1 200 OK`, `HTTP/1.0 200`, `HTTP/2 200`,
/// ve geriye dönük uyumluluk için sürümsüz `200 OK` / `200`. Yalnız 2xx
/// başarı sayılır; diğer kodlar `HTTP hata …` olarak döner.
pub(crate) fn parse_status_line(line: &str) -> Result<u16, String> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return Err("HTTP hata: boş durum satırı".into());
    }
    let mut parts = trimmed.split_whitespace();
    let first = parts.next().unwrap_or("");
    let code = if first.starts_with("HTTP/") {
        parts.next().and_then(|token| token.parse::<u16>().ok())
    } else {
        // Sürümsüz eski biçim: ilk belirteç doğrudan koddur.
        first.parse::<u16>().ok()
    };
    match code {
        Some(code) if (200..300).contains(&code) => Ok(code),
        Some(code) => Err(format!("HTTP hata {code}: {trimmed}")),
        None => Err(format!("HTTP durum satırı okunamadı: {trimmed}")),
    }
}

#[cfg(test)]
mod tests {
    use super::parse_status_line;

    #[test]
    fn accepts_http_1x_status_lines() {
        assert_eq!(parse_status_line("HTTP/1.1 200 OK").unwrap(), 200);
        assert_eq!(parse_status_line("HTTP/1.0 200 OK").unwrap(), 200);
        assert_eq!(parse_status_line("HTTP/1.1 200").unwrap(), 200);
        assert_eq!(parse_status_line("HTTP/1.1 204 No Content").unwrap(), 204);
        assert_eq!(parse_status_line("HTTP/2 200").unwrap(), 200);
    }

    #[test]
    fn tolerates_legacy_status_line_without_version() {
        // 0.4.796'ya kadar VotexProb `200 OK` yazıyordu; geçerli HTTP/1.1
        // olmasa da sağlıklı motoru "kapalı" saymamak için kabul edilir.
        assert_eq!(parse_status_line("200 OK").unwrap(), 200);
        assert_eq!(parse_status_line("200").unwrap(), 200);
        assert_eq!(parse_status_line("  200 OK  ").unwrap(), 200);
    }

    #[test]
    fn live_probe_reads_running_engine_when_requested() {
        // Opt-in: gerçek motor 127.0.0.1:18766'da koşarken `VOTEX_PROB_LIVE=1`
        // ile çalıştırılır. Motor kapalıyken testi kırmızıya çevirmemek için
        // varsayılan koşumda sessizce döner (ölçüm komutu README/raporda).
        if std::env::var("VOTEX_PROB_LIVE").as_deref() != Ok("1") {
            return;
        }
        let status = super::probe_status();
        println!("canlı probe: online={} label={} version={}", status.online, status.label, status.version);
        assert!(status.online, "motor çevrimiçi okunmadı: {}", status.label);
        assert!(
            !status.label.contains("HTTP hata"),
            "sağlıklı motor hata olarak okundu: {}",
            status.label
        );
        assert!(status.label.starts_with("VPE bağlı"), "{}", status.label);
    }

    #[test]
    fn rejects_error_and_garbage_status_lines() {
        let err = parse_status_line("HTTP/1.1 500 Internal Server Error").unwrap_err();
        assert!(err.contains("HTTP hata 500"), "{err}");
        assert!(!err.contains("HTTP hata: 200 OK"), "{err}");
        assert!(parse_status_line("HTTP/1.1 404 Not Found").is_err());
        assert!(parse_status_line("").is_err());
        assert!(parse_status_line("bozuk").is_err());
    }
}
