//! prob_probe — gerçek VPE istemcisinin gördüğü durumu yerel HTTP ile yayınlar.
//!
//! Neden: HUD çipi Tauri `invoke` ile doluyor; tarayıcı önizlemesinde masaüstü
//! köprüsü yok. Bu teşhis ucu, `prob_client::probe_status()`in GERÇEK yanıtını
//! (aynı ayrıştırıcı, aynı port) 127.0.0.1:18767/status üzerinden verir; prova
//! sayfası çipi bu yanıtla doldurup ekran görüntüsü alır. Uygulama bu ikiliyi
//! çalıştırmaz; yalnız kanıt üretimi içindir.
//!
//! Kullanım: `prob_probe` (tek seferlik `--json` de olur).

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};

const ADDR: &str = "127.0.0.1:18767";

fn main() {
    if std::env::args().any(|a| a == "--json") {
        println!("{}", votex_lib::prob_engine_status_json());
        return;
    }
    let listener = match TcpListener::bind(ADDR) {
        Ok(l) => l,
        Err(e) => {
            eprintln!("[prob_probe] bind failed ({ADDR}): {e}");
            std::process::exit(1);
        }
    };
    eprintln!("[prob_probe] {ADDR}/status");
    for stream in listener.incoming() {
        match stream {
            Ok(s) => {
                let _ = handle(s);
            }
            Err(e) => eprintln!("[prob_probe] accept: {e}"),
        }
    }
}

fn handle(mut stream: TcpStream) -> Result<(), String> {
    let _ = stream.set_read_timeout(Some(std::time::Duration::from_secs(3)));
    let mut buf = [0u8; 4096];
    let n = stream.read(&mut buf).map_err(|e| e.to_string())?;
    let req = String::from_utf8_lossy(&buf[..n]);
    let path = req
        .lines()
        .next()
        .and_then(|line| line.split_whitespace().nth(1))
        .unwrap_or("/");
    let (status, body) = if path.starts_with("/status") {
        ("HTTP/1.1 200 OK", votex_lib::prob_engine_status_json())
    } else {
        ("HTTP/1.1 404 Not Found", "{\"ok\":false}".to_string())
    };
    let resp = format!(
        "{status}\r\nContent-Type: application/json; charset=utf-8\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.as_bytes().len()
    );
    stream
        .write_all(resp.as_bytes())
        .map_err(|e| e.to_string())?;
    Ok(())
}
