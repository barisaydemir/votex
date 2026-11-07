//! SİSTEM → "Tablet bağlantısı": sahada üç kontrolün TEK ölçümü.
//!
//! Neden ayrı modül: `tablet_link` ağa bakan servistir ve **kabuk/süreç
//! çağırmaz** (`ui/live/__tests__/tabletLinkContract.test.js` bunu kilitler).
//! Güvenlik duvarı sorgusu `netsh` çağırdığı için buraya taşındı. Portlar yine
//! `tablet_link::port_listening` ile ÖLÇÜLÜR — ikinci bir port kuralı yok.
//!
//! Hüküm `scripts/lanPublish.mjs` ile aynı: `present` / `missing` / `unknown`
//! (netsh koşmadıysa "yok" DENMEZ). Kuralı YAZMAK bu komutun işi değildir:
//! eklemek yönetici ister ve operatör kararıdır.

use crate::tablet_link;
use serde_json::json;

/// Güvenlik duvarı kural adı — `scripts/lanPublish.mjs` (`FIREWALL_RULE`) ile
/// AYNI olmalı; `ui/app/__tests__/tabletCheckWiring.test.js` iki metni karşılaştırır.
pub const FIREWALL_RULE: &str = "Votex tablet";

/// netsh çıktısından kural hükmü (`unknown` = sorgu hiç koşmadı).
fn firewall_verdict(output: Option<&str>) -> &'static str {
    match output {
        None => "unknown",
        Some(text) if text.contains(FIREWALL_RULE) => "present",
        Some(_) => "missing",
    }
}

fn firewall_probe() -> &'static str {
    let output = std::process::Command::new("netsh")
        .args([
            "advfirewall",
            "firewall",
            "show",
            "rule",
            &format!("name={FIREWALL_RULE}"),
        ])
        .output();
    match output {
        Ok(out) => {
            // Kural yokken netsh hata kodu döner ve metni stdout/stderr'e yazar;
            // ikisi birlikte okunur (0.4.497'de ölçülen kusur: yalnız stdout).
            let mut text = String::from_utf8_lossy(&out.stdout).into_owned();
            text.push_str(&String::from_utf8_lossy(&out.stderr));
            firewall_verdict(Some(text.as_str()))
        }
        Err(_) => firewall_verdict(None),
    }
}

/// Denetim raporu: yalnız ÖLÇÜLEN alanlar.
pub fn lan_report() -> serde_json::Value {
    let page_port = tablet_link::page_port();
    let relay_port = tablet_link::relay_port();
    let ip = tablet_link::lan_ip();
    let url = ip.map(|addr| format!("http://{addr}:{page_port}/"));
    json!({
        "lanIp": ip.map(|addr| addr.to_string()),
        "pagePort": page_port,
        "relayPort": relay_port,
        "pageListening": tablet_link::port_listening(page_port),
        "relayListening": tablet_link::port_listening(relay_port),
        "tabletUrl": url,
        "firewall": firewall_probe(),
        "firewallRule": FIREWALL_RULE,
    })
}

#[tauri::command]
pub fn tablet_lan_report() -> serde_json::Value {
    lan_report()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn firewall_verdict_separates_unknown_from_missing() {
        assert_eq!(firewall_verdict(None), "unknown");
        assert_eq!(
            firewall_verdict(Some("No rules match the specified criteria.")),
            "missing"
        );
        assert_eq!(firewall_verdict(Some("Rule Name: Votex tablet")), "present");
        assert_eq!(
            firewall_verdict(Some(&format!("Kural Adı: {FIREWALL_RULE}"))),
            "present"
        );
    }

    #[test]
    fn lan_report_carries_rule_and_ports() {
        let report = lan_report();
        assert_eq!(report["firewallRule"], "Votex tablet");
        assert_eq!(report["pagePort"], 1421);
        assert_eq!(report["relayPort"], 1422);
    }
}
