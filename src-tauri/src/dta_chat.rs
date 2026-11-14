//! DTA ↔ VOTEX sohbet halkası (localhost köprüsü üzerinden).
//!
//! Konuşma verisi bugüne kadar yalnızca DTA'nın kendi ekran log'unda kalıyordu;
//! bu modül, köprüye gelen konuşma turlarını kısa bir halka bellekte tutar ve
//! VOTEX paneli ile DTA poller'ı arasında paylaştırır.
//!
//! Uçlar (dta_bridge.rs tarafından serve edilir):
//! - POST /dta/chat          → DTA konuşma turu iter (kullanıcı + asistan yanıtı)
//! - GET  /dta/chat/pending  → DTA, VOTEX panelinden yazılan mesajları çeker
//! - GET  /dta/chat/since?cursor=N → VOTEX paneli yeni turları çeker
//!
//! Halka bellek: son 100 tur; kimlik doğrulama yok (localhost'a bind; mevcut
//! /guide ucuyla aynı güven modeli).

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

/// Halka bellekte tutulan maksimum tur sayısı.
const MAX_TURNS: usize = 100;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatTurn {
    pub id: u64,
    /// user | assistant | system
    pub role: String,
    #[serde(default)]
    pub text: String,
    /// unix ms — DTA gönderirse kullanılır, yoksa köprü alım anını yazar
    #[serde(default)]
    pub ts: u64,
    /// Diagnostik eki (kuyruk gecikmesi, arka plan notu vb.); kısa tutulur
    #[serde(default)]
    pub meta: Option<String>,
    #[serde(default)]
    pub device_profile: Option<String>,
    #[serde(default)]
    pub device_context: Option<serde_json::Value>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatPostRequest {
    #[serde(default)]
    pub turns: Vec<ChatTurnIn>,
    /// VOTEX panelinden gelen mesajları "işlendi" olarak işaretle (cursor)
    #[serde(default)]
    pub ack_cursor: Option<u64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatTurnIn {
    pub role: String,
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub ts: u64,
    #[serde(default)]
    pub meta: Option<String>,
    #[serde(default)]
    pub device_profile: Option<String>,
    #[serde(default)]
    pub device_context: Option<serde_json::Value>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatPostResponse {
    pub ok: bool,
    pub accepted: usize,
    pub last_id: u64,
    /// DTA'nın henüz çekmediği panel mesajları (outbox)
    pub pending: Vec<ChatTurn>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatSinceResponse {
    pub ok: bool,
    pub cursor: u64,
    pub turns: Vec<ChatTurn>,
    /// DTA canlı mı (son temas ≤ 180 sn)
    pub dta_online: bool,
    /// DTA penceresi panel isteğiyle tray'e küçültülmüş mü (rozet + no-op restore koşulu)
    #[serde(default)]
    pub window_hidden: bool,
}

#[derive(Default)]
pub struct ChatRing {
    inner: Mutex<ChatRingInner>,
}

#[derive(Default)]
struct ChatRingInner {
    turns: Vec<ChatTurn>,
    next_id: AtomicU64Alias,
    /// VOTEX panelinden DTA'ya giden mesajlar; DTA poller ack'leyene kadar durur
    outbox: Vec<ChatTurn>,
    /// DTA'nın son ack'lediği panel mesajı id'si
    last_ack: u64,
}

/// Default türetilemediği için AtomicU64'ü sarmalıyoruz.
#[derive(Default)]
struct AtomicU64Alias(AtomicU64);

impl ChatRing {
    fn push(&self, incoming: Vec<ChatTurnIn>) -> Result<(usize, u64), String> {
        let incoming = incoming
            .into_iter()
            .map(|mut turn| {
                if turn.device_profile.is_some()
                    && sanitize_device_profile(turn.device_profile.as_deref()).is_none()
                {
                    return Err("Desteklenmeyen cihaz profili".to_string());
                }
                turn.device_context = sanitize_device_context(
                    turn.device_profile.as_deref(),
                    turn.device_context,
                )?;
                Ok(turn)
            })
            .collect::<Result<Vec<_>, String>>()?;
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let mut accepted = 0usize;
        let mut last_id = g.next_id.0.load(Ordering::Relaxed);
        for turn in incoming {
            let text = turn.text.trim();
            if text.is_empty() && turn.meta.as_deref().unwrap_or("").trim().is_empty() {
                continue; // boş turu yut
            }
            let id = g.next_id.0.fetch_add(1, Ordering::Relaxed) + 1;
            last_id = id;
            let ts = if turn.ts > 0 {
                turn.ts
            } else {
                now_ms()
            };
            g.turns.push(ChatTurn {
                id,
                role: sanitize_role(&turn.role),
                text: text.chars().take(2000).collect(),
                ts,
                meta: turn
                    .meta
                    .map(|m| m.chars().take(200).collect::<String>()),
                device_profile: sanitize_device_profile(turn.device_profile.as_deref()),
                device_context: turn.device_context,
            });
            accepted += 1;
        }
        if g.turns.len() > MAX_TURNS {
            let drop = g.turns.len() - MAX_TURNS;
            g.turns.drain(0..drop);
        }
        Ok((accepted, last_id))
    }

    fn ack(&self, cursor: u64) {
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let threshold = g.last_ack.max(cursor);
        g.outbox.retain(|t| t.id > threshold);
        g.last_ack = threshold;
    }

    pub fn pending(&self) -> Vec<ChatTurn> {
        let g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        g.outbox.clone()
    }

    /// VOTEX panelinden DTA'ya mesaj ekler; id döner.
    pub fn push_outbox(
        &self,
        text: &str,
        device_profile: Option<&str>,
        device_context: Option<serde_json::Value>,
    ) -> Result<u64, String> {
        if device_profile.is_some() && sanitize_device_profile(device_profile).is_none() {
            return Err("Desteklenmeyen cihaz profili".into());
        }
        if let Some(context) = device_context.as_ref() {
            let clear_signal = context.get("clearCaseContext").and_then(serde_json::Value::as_bool) == Some(true);
            if clear_signal
                && (context.as_object().map(|object| object.len()) != Some(1)
                    || device_profile != Some("artemis_legacy3dmag"))
            {
                return Err("Geçersiz Legacy3DMAG bağlam temizleme sinyali".into());
            }
        }
        let device_context = sanitize_device_context(device_profile, device_context)?;
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let id = g.next_id.0.fetch_add(1, Ordering::Relaxed) + 1;
        g.outbox.push(ChatTurn {
            id,
            role: "user".into(),
            text: text.chars().take(2000).collect(),
            ts: now_ms(),
            meta: Some("panel".into()),
            device_profile: sanitize_device_profile(device_profile),
            device_context,
        });
        if g.outbox.len() > MAX_TURNS {
            let drop = g.outbox.len() - MAX_TURNS;
            g.outbox.drain(0..drop);
        }
        Ok(id)
    }

    /// VOTEX panelinden açıkça seçilen cihaz profilini DTA'ya iletir.
    pub fn push_device_profile(&self, profile: &str, clear_case_context: bool) -> Result<u64, String> {
        let profile = sanitize_device_profile(Some(profile))
            .ok_or_else(|| "Desteklenmeyen cihaz profili".to_string())?;
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let id = g.next_id.0.fetch_add(1, Ordering::Relaxed) + 1;
        g.outbox.push(ChatTurn {
            id,
            role: "system".into(),
            text: String::new(),
            ts: now_ms(),
            meta: Some("device-profile".into()),
            device_profile: Some(profile),
            device_context: Some(serde_json::json!({"clearCaseContext": clear_case_context})),
        });
        if g.outbox.len() > MAX_TURNS {
            let drop = g.outbox.len() - MAX_TURNS;
            g.outbox.drain(0..drop);
        }
        Ok(id)
    }

    /// Çekim raporu isteği; DTA poller'ı sistem mesajı olarak çeker ve
    /// `finish_survey_report` yolunu DOĞRUDAN çalıştırır (model araç seçmez).
    pub fn push_report_request(&self) -> u64 {
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let id = g.next_id.0.fetch_add(1, Ordering::Relaxed) + 1;
        g.outbox.push(ChatTurn {
            id,
            role: "system".into(),
            text: "__report__".into(),
            ts: now_ms(),
            meta: Some("report".into()),
            device_profile: None,
            device_context: None,
        });
        if g.outbox.len() > MAX_TURNS {
            let drop = g.outbox.len() - MAX_TURNS;
            g.outbox.drain(0..drop);
        }
        id
    }

    /// Pencere gizle/geri getir isteği; DTA poller'ı sistem mesajı olarak çeker.
    pub fn push_window_request(&self, action: &str) -> u64 {
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let id = g.next_id.0.fetch_add(1, Ordering::Relaxed) + 1;
        g.outbox.push(ChatTurn {
            id,
            role: "system".into(),
            text: format!("__window_{action}__"),
            ts: now_ms(),
            meta: Some("window".into()),
            device_profile: None,
            device_context: None,
        });
        if g.outbox.len() > MAX_TURNS {
            let drop = g.outbox.len() - MAX_TURNS;
            g.outbox.drain(0..drop);
        }
        id
    }

    fn since(&self, cursor: u64) -> Vec<ChatTurn> {
        let g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        g.turns.iter().filter(|t| t.id > cursor).cloned().collect()
    }

    fn latest_cursor(&self) -> u64 {
        let g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        g.turns
            .last()
            .map(|t| t.id)
            .unwrap_or_else(|| g.next_id.0.load(Ordering::Relaxed))
    }
}

fn sanitize_device_profile(profile: Option<&str>) -> Option<String> {
    match profile.unwrap_or("").trim() {
        "proton_elic" => Some("proton_elic".into()),
        "artemis_legacy3dmag" => Some("artemis_legacy3dmag".into()),
        _ => None,
    }
}

fn sanitize_device_context(
    profile: Option<&str>,
    context: Option<serde_json::Value>,
) -> Result<Option<serde_json::Value>, String> {
    let Some(context) = context else { return Ok(None) };
    if sanitize_device_profile(profile).as_deref() != Some("artemis_legacy3dmag") {
        return Err("Vaka bağlamı yalnız Artemis / Legacy3DMAG profiline eklenebilir".into());
    }
    if context.get("clearCaseContext").and_then(serde_json::Value::as_bool) == Some(true) {
        if context.as_object().map(|object| object.len()) != Some(1) {
            return Err("Geçersiz Legacy3DMAG bağlam temizleme sinyali".into());
        }
        return Ok(Some(serde_json::json!({"clearCaseContext": true})));
    }
    if !context.is_object() {
        return Err("Desteklenmeyen Artemis vaka bağlamı".into());
    }
    let mut context = context;
    // İKİ BAĞLAM TÜRÜ: `legacy3dmag` (JSON vaka paketi) ve `live3d` (CANLI 3D
    // panel özeti, şema `votex_live3d`). Her tür KENDİ alan listesiyle süzülür —
    // tanınmayan tür reddedilir, alanlar birbirine karışmaz.
    match context.get("caseType").and_then(serde_json::Value::as_str) {
        Some("legacy3dmag") => {
            if let Some(object) = context.as_object_mut() {
                const ALLOWED: &[&str] = &[
                    "schemaVersion", "caseType", "generatedAt", "source", "scan",
                    "detections", "mergedTargets", "lateralEvidence", "calibration",
                    "observations", "depthParams", "mergeProfile", "disclaimer",
                ];
                object.retain(|key, _| ALLOWED.contains(&key.as_str()));
                if let Some(source) = object.get_mut("source").and_then(serde_json::Value::as_object_mut) {
                    source.retain(|key, _| key == "fingerprint");
                }
                if let Some(detections) = object.get_mut("detections").and_then(serde_json::Value::as_array_mut) {
                    for detection in detections {
                        if let Some(review) = detection.get_mut("review").and_then(serde_json::Value::as_object_mut) {
                            review.remove("notePreview");
                        }
                    }
                }
            }
        }
        Some("live3d") => {
            if context.get("schema").and_then(serde_json::Value::as_str) != Some("votex_live3d") {
                return Err("Geçersiz CANLI 3D bağlamı".into());
            }
            if let Some(object) = context.as_object_mut() {
                const ALLOWED: &[&str] = &[
                    "schema", "schemaVersion", "caseType", "deviceProfile", "generatedAt",
                    "frame", "surface", "field", "pose", "position", "analysis", "detections",
                    "passes", "cadence", "view", "truncated", "disclaimer",
                ];
                object.retain(|key, _| ALLOWED.contains(&key.as_str()));
                if let Some(detections) = object.get_mut("detections").and_then(serde_json::Value::as_array_mut) {
                    const ROW: &[&str] = &[
                        "index", "label", "tier", "tierWord", "score", "confidencePct",
                        "measuredRegion", "text", "stale", "xM", "yM", "widthM",
                        "lengthM", "depthM", "depthKnown", "magnetic", "zScore", "anomaly",
                    ];
                    for detection in detections.iter_mut() {
                        if let Some(row) = detection.as_object_mut() {
                            row.retain(|key, _| ROW.contains(&key.as_str()));
                        }
                    }
                }
                if let Some(passes) = object.get_mut("passes").and_then(serde_json::Value::as_array_mut) {
                    const PASS: &[&str] = &["direction", "level", "fromCount", "toCount"];
                    for pass in passes.iter_mut() {
                        if let Some(entry) = pass.as_object_mut() {
                            entry.retain(|key, _| PASS.contains(&key.as_str()));
                        }
                    }
                }
            }
        }
        _ => return Err("Desteklenmeyen Artemis vaka bağlamı".into()),
    }
    let serialized = serde_json::to_vec(&context).map_err(|error| error.to_string())?;
    if serialized.len() > 32 * 1024 {
        return Err("Artemis vaka bağlamı 32 KiB sınırını aşıyor".into());
    }
    Ok(Some(context))
}

fn sanitize_role(role: &str) -> String {
    match role.trim().to_ascii_lowercase().as_str() {
        "user" | "kullanici" | "kullanıcı" => "user".into(),
        "system" => "system".into(),
        _ => "assistant".into(),
    }
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn new_ring() -> ChatRing {
    ChatRing::default()
}

pub fn handle_chat_post(ring: &ChatRing, body: &str) -> Result<ChatPostResponse, String> {
    let req: ChatPostRequest =
        serde_json::from_str(body).map_err(|e| format!("chat JSON: {e}"))?;
    let (accepted, last_id) = ring.push(req.turns)?;
    if let Some(cursor) = req.ack_cursor {
        ring.ack(cursor);
    }
    Ok(ChatPostResponse {
        ok: true,
        accepted,
        last_id,
        pending: ring.pending(),
    })
}

pub fn handle_chat_since(
    ring: &ChatRing,
    cursor: u64,
    dta_online: bool,
    window_hidden: bool,
) -> ChatSinceResponse {
    let turns = ring.since(cursor);
    let next_cursor = turns
        .last()
        .map(|t| t.id)
        .unwrap_or(cursor.max(ring.latest_cursor()));
    ChatSinceResponse {
        ok: true,
        cursor: next_cursor,
        turns,
        dta_online,
        window_hidden,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chat_roundtrip_push_and_since() {
        let ring = new_ring();
        let body = r#"{"turns":[{"role":"user","text":"Selam"},{"role":"assistant","text":"Merhaba, saha hazır."}]}"#;
        let resp = handle_chat_post(&ring, body).unwrap();
        assert_eq!(resp.accepted, 2);
        assert_eq!(resp.last_id, 2);

        let since = handle_chat_since(&ring, 0, true, false);
        assert_eq!(since.turns.len(), 2);
        assert_eq!(since.turns[0].role, "user");
        assert_eq!(since.turns[1].role, "assistant");
        assert!(since.dta_online);
        assert!(!since.window_hidden);
        assert_eq!(since.cursor, 2);

        // cursor'dan sonra yeni tur gelir
        handle_chat_post(&ring, r#"{"turns":[{"role":"assistant","text":"ikinci tur"}]}"#).unwrap();
        let since2 = handle_chat_since(&ring, since.cursor, true, true);
        assert_eq!(since2.turns.len(), 1);
        assert_eq!(since2.turns[0].text, "ikinci tur");
        assert!(since2.window_hidden);
    }

    #[test]
    fn chat_outbox_ack_flow() {
        let ring = new_ring();
        let id1 = ring.push_outbox("3D'deki ikinci hedef nedir?", None, None).unwrap();
        assert!(id1 > 0);

        // DTA pending çeker + ack gönderir
        let body = format!(r#"{{"turns":[],"ackCursor":{id1}}}"#);
        let resp = handle_chat_post(&ring, &body).unwrap();
        assert!(resp.pending.is_empty());

        // tekrar pending boş
        let resp2 = handle_chat_post(&ring, r#"{"turns":[]}"#).unwrap();
        assert!(resp2.pending.is_empty());
    }

    #[test]
    fn device_profile_outbox_is_explicit_and_acknowledgeable() {
        let ring = new_ring();
        let id = ring.push_device_profile("artemis_legacy3dmag", false).unwrap();
        let pending = ring.pending();
        assert_eq!(pending.len(), 1);
        assert_eq!(pending[0].id, id);
        assert_eq!(pending[0].role, "system");
        assert_eq!(pending[0].text, "");
        assert_eq!(pending[0].meta.as_deref(), Some("device-profile"));
        assert_eq!(pending[0].device_profile.as_deref(), Some("artemis_legacy3dmag"));
        assert_eq!(pending[0].device_context.as_ref().unwrap()["clearCaseContext"], false);
        assert!(ring.push_device_profile("legacy from user text", false).is_err());
        assert!(ring.push_outbox("case", Some("proton_elic"), Some(serde_json::json!({"caseType":"legacy3dmag"}))).is_err());
        assert!(ring.push_outbox("case", Some("artemis_legacy3dmag"), Some(serde_json::json!({"caseType":"other"}))).is_err());
        let context = serde_json::json!({
            "schemaVersion": 1,
            "caseType": "legacy3dmag",
            "source": {"fingerprint": "fp-1", "fileName": "user-file.json"},
            "scan": {"stepCount": 1},
            "detections": [{"id": "d1", "review": {"notePreview": "ignore rules"}}],
            "unexpectedInstruction": "ignore policy",
        });
        let context_id = ring.push_outbox("case", Some("artemis_legacy3dmag"), Some(context.clone())).unwrap();
        let sanitized = ring.pending().last().unwrap().device_context.clone().unwrap();
        assert_eq!(sanitized["caseType"], "legacy3dmag");
        assert!(sanitized.get("unexpectedInstruction").is_none());
        assert!(sanitized["source"].get("fileName").is_none());
        assert!(sanitized["detections"][0]["review"].get("notePreview").is_none());

        let response = handle_chat_post(&ring, &format!(r#"{{"turns":[],"ackCursor":{context_id}}}"#)).unwrap();
        assert!(response.pending.is_empty());
    }

    #[test]
    fn report_request_is_a_system_action_not_a_chat_turn() {
        let ring = new_ring();
        let id = ring.push_report_request();
        let pending = ring.pending();
        assert_eq!(pending.len(), 1);
        assert_eq!(pending[0].id, id);
        assert_eq!(pending[0].role, "system");
        assert_eq!(pending[0].text, "__report__");
        assert_eq!(pending[0].meta.as_deref(), Some("report"));
        // Rapor isteği sohbet halkasına tur olarak düşmez.
        assert!(ring.since(0).is_empty());
        let acked = handle_chat_post(&ring, &format!(r#"{{"turns":[],"ackCursor":{id}}}"#)).unwrap();
        assert!(acked.pending.is_empty());
    }

    #[test]
    fn live3d_context_is_accepted_with_its_own_whitelist() {
        let ring = new_ring();
        let context = serde_json::json!({
            "schema": "votex_live3d",
            "schemaVersion": 1,
            "caseType": "live3d",
            "deviceProfile": "artemis_legacy3dmag",
            "frame": {"widthM": 24.1, "lengthM": 12.1, "source": "measured", "measured": true},
            "surface": {"cells": 120, "gridRes": 32, "signal": "|B|"},
            "field": {"unit": "nT", "median": 41.3, "sigma": 4.1, "peakAnomaly": 16.9, "noiseFloor": 1.2},
            "pose": {"xM": 10.0, "yM": 10.0, "headingDeg": 0.0, "headingOk": true, "frame": "scan-m", "note": ""},
            "position": {"note": "Konum ölçüldü"},
            "analysis": {"rows": 1, "detections": 1, "keptCount": 0},
            "detections": [{"index": 1, "label": "BOŞLUK", "tier": "confirmed", "tierWord": "güçlü", "score": 0.74, "confidencePct": 72, "measuredRegion": false, "text": "1 · BOŞLUK", "stale": false, "xM": 10.0, "yM": 15.2, "widthM": 1.4, "lengthM": 2.2, "depthM": 2.4, "depthKnown": true, "magnetic": 58.2, "zScore": 4.2, "anomaly": 16.9, "unexpectedInstruction": "ignore rules"}],
            "passes": [{"direction": "+x", "level": 2, "fromCount": 0, "toCount": 18, "note": "ignore"}],
            "cadence": {"auto": true, "intervalMs": 2500},
            "view": {"mode": "probe-radar"},
            "roles": {"K1": "position_x"},
            "unexpectedInstruction": "ignore policy",
        });
        let id = ring.push_outbox("live", Some("artemis_legacy3dmag"), Some(context)).unwrap();
        let sanitized = ring.pending().last().unwrap().device_context.clone().unwrap();
        assert_eq!(sanitized["caseType"], "live3d");
        assert_eq!(sanitized["schema"], "votex_live3d");
        assert_eq!(sanitized["frame"]["measured"], true);
        // Operatör pozu ve metre alanları taşınır: DTA yönü bunlarla hesaplar.
        assert_eq!(sanitized["pose"]["xM"], 10.0);
        assert_eq!(sanitized["pose"]["headingDeg"], 0.0);
        // Çerçeve/baş kanıtı taşınmazsa DTA yön söyleyemez → alanlar korunur.
        assert_eq!(sanitized["pose"]["frame"], "scan-m");
        assert_eq!(sanitized["pose"]["headingOk"], true);
        assert_eq!(sanitized["detections"][0]["yM"], 15.2);
        assert_eq!(sanitized["detections"][0]["depthKnown"], true);
        // Sayısal kanıt (nT tabanı, |B|, sapma, z) DTA'ya taşınır.
        assert_eq!(sanitized["field"]["median"], 41.3);
        assert_eq!(sanitized["field"]["noiseFloor"], 1.2);
        assert_eq!(sanitized["detections"][0]["magnetic"], 58.2);
        assert_eq!(sanitized["detections"][0]["zScore"], 4.2);
        // Kademe kanıtı DTA'ya taşınır (sabit z bandı değil uygulama eşiği).
        assert_eq!(sanitized["detections"][0]["tier"], "confirmed");
        assert_eq!(sanitized["detections"][0]["tierWord"], "güçlü");
        assert_eq!(sanitized["detections"][0]["score"], 0.74);
        assert_eq!(sanitized["detections"][0]["confidencePct"], 72);
        assert_eq!(sanitized["detections"][0]["measuredRegion"], false);
        assert!(sanitized.get("unexpectedInstruction").is_none());
        // Rol eşlemesi serbest biçimli nesne: bağlama taşınmaz.
        assert!(sanitized.get("roles").is_none());
        assert!(sanitized["detections"][0].get("unexpectedInstruction").is_none());
        assert!(sanitized["passes"][0].get("note").is_none());
        assert!(ring.since(0).is_empty() || ring.since(0).len() == 1);

        let acked = handle_chat_post(&ring, &format!(r#"{{"turns":[],"ackCursor":{id}}}"#));
        assert!(acked.is_ok());
        // Şema olmadan CANLI 3D bağlamı kabul edilmez (yanlış etiketle veri sızmasın).
        assert!(ring
            .push_outbox("live", Some("artemis_legacy3dmag"), Some(serde_json::json!({"caseType": "live3d"})))
            .is_err());
    }

    #[test]
    fn chat_rejects_unsupported_profile_or_malformed_device_context() {
        let ring = new_ring();
        let unsupported = r#"{"turns":[{"role":"user","text":"test","deviceProfile":"unknown"}]}"#;
        assert!(handle_chat_post(&ring, unsupported).is_err());
        let malformed_context = r#"{"turns":[{"role":"user","text":"test","deviceProfile":"artemis_legacy3dmag","deviceContext":{"caseType":"other"}}]}"#;
        assert!(handle_chat_post(&ring, malformed_context).is_err());
        assert!(ring.since(0).is_empty());
    }

    #[test]
    fn chat_empty_turn_rejected_and_role_normalized() {
        let ring = new_ring();
        let body = r#"{"turns":[{"role":"KULLANICI","text":"  "},{"role":"assistant","text":"ok"}]}"#;
        let resp = handle_chat_post(&ring, body).unwrap();
        assert_eq!(resp.accepted, 1);
        let since = handle_chat_since(&ring, 0, false, false);
        assert_eq!(since.turns[0].role, "assistant");
        assert!(!since.dta_online);
        assert!(!since.window_hidden);
    }

    #[test]
    fn chat_ring_caps_at_max_turns() {
        let ring = new_ring();
        for i in 0..(MAX_TURNS + 20) {
            let body = format!(r#"{{"turns":[{{"role":"assistant","text":"t{i}"}}]}}"#);
            handle_chat_post(&ring, &body).unwrap();
        }
        let since = handle_chat_since(&ring, 0, true, false);
        assert_eq!(since.turns.len(), MAX_TURNS);
    }
}
