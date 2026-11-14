/**
 * aethonPublish.js — MASAÜSTÜ: çözülen ölçüm anlık görüntüsünü AETHON'a yayınlar.
 *
 * Neden AETHON: PC cihaza BLE ile bağlanır ve noktaları çözer; sahada ağ yokken
 * "tablette aynı ekran" isteği, PC'nin **yerel AETHON daemon'ına** yayın
 * yapmasıyla karşılanır (mesh eş düğümlere çoğaltır, tabletteki AETHON düğümü
 * kendi yerel API'sinden okur). Bu modül AETHON'un SÖZLEŞMESİNE uyar:
 *
 *  - yerel API tuzakları (0.4.554'te bu makinede ÖLÇÜLDÜ):
 *    yetki başlığı **`x-api-key`** (ya da `Authorization: Bearer`), `X-AETHON-KEY`
 *    DEĞİL → 401; `/events/range` YOK (404), geçmiş `GET /api/v1/ledger`;
 *    `broadcast` gövdesinde `payload` **DİZGE** olmalı (nesne → 422
 *    "invalid type: map, expected a string").
 *  - yayın yolu `POST /api/v1/broadcast` → `{ok, index, hash, topic, peers_notified}`.
 *
 * Dürüstlük kapıları (köprüdeki kuralların AYNISI):
 *  - Ölçüm yoksa YAYIN YOK: `relayPayload` boş listeyi zaten reddeder; burada
 *    ikinci bir kural yazılmaz — aynı anlık görüntü üreticisi kullanılır.
 *  - AETHON kapalı/anahtar yanlış olabilir: hata SESSİZ değil ama ölümcül de
 *    değil — durum `state`te tutulur, canlı okuma/analiz durmaz.
 *  - Anahtar `localStorage`/arayüz belleğinde tutulmaz; çağıran verir. Varsayılan
 *    AETHON'un belgelenmiş geliştirme anahtarıdır (`aethon.toml`).
 */
import { relayPayload } from "./relayPublish.js";

/** AETHON yerel API kökü (loopback; daemon 9090'da dinler). */
export const AETHON_API_BASE = "http://127.0.0.1:9090";
/** Yayın konusu — ücretsiz konu adı (AETHON şema doğrulaması geçer). */
export const AETHON_TOPIC = "votex.live";
/** Yayın aralığı: köprüyle aynı ritim (1 sn). */
export const AETHON_PUBLISH_MS = 1000;
/** Yayında taşınan cihaz kimliği. */
export const AETHON_DEVICE_ID = "votex-pc";
/** AETHON'un belgelenmiş geliştirme anahtarı (`aethon.toml` → [api].api_key). */
export const AETHON_DEV_KEY = "aethon-local-dev-key";

/** Yayın adresi. */
export function aethonBroadcastUrl(baseUrl = AETHON_API_BASE) {
  return `${String(baseUrl || "").replace(/\/+$/, "")}/api/v1/broadcast`;
}

/**
 * Yayın gövdesi: `payload` AETHON sözleşmesi gereği **dizge** (JSON metni).
 *
 * @param {{at:number, unit:string|null, positionNote:string, row:number[]|null,
 *   record:object|null, points:Array}} snapshot `relayPayload` çıktısı
 * @returns {{topic:string, payload:string}|null}
 */
export function aethonBroadcastBody(snapshot, { deviceId = AETHON_DEVICE_ID } = {}) {
  if (!snapshot) return null;
  const points = Array.isArray(snapshot.points) ? snapshot.points : [];
  if (!points.length) return null;
  const at = Number.isFinite(Number(snapshot.at)) ? Number(snapshot.at) : Date.now();
  return {
    topic: AETHON_TOPIC,
    payload: JSON.stringify({
      device_id: String(deviceId || AETHON_DEVICE_ID),
      ts: new Date(at).toISOString(),
      at,
      unit: snapshot.unit === "m" ? "m" : null,
      positionNote: String(snapshot.positionNote || ""),
      row: Array.isArray(snapshot.row) ? snapshot.row : null,
      record: snapshot.record ?? null,
      points,
    }),
  };
}

/**
 * AETHON kaydını (ledger satırı) anlık görüntüye çevirir.
 *
 * Tablet tarafı bunu okur; konu bizim değilse `null` (başka bir konunun
 * kaydını ölçüm sanma). `payload` dizgesi çözülemezse de `null`.
 */
export function snapshotFromAethonRecord(record, { topic = AETHON_TOPIC } = {}) {
  if (!record || String(record.topic || "") !== String(topic)) return null;
  const raw = record.payload;
  if (typeof raw !== "string" || !raw.trim()) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const points = Array.isArray(parsed?.points) ? parsed.points : [];
  const list = [];
  for (const item of points) {
    const x = Number(item?.x);
    const y = Number(item?.y);
    const magnetic = Number(item?.magnetic);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(magnetic)) continue;
    list.push({ x, y, magnetic });
  }
  if (!list.length) return null;
  return {
    at: Number.isFinite(Number(parsed?.at)) ? Number(parsed.at) : Number(record.timestamp) || null,
    unit: parsed?.unit === "m" ? "m" : null,
    positionNote: String(parsed?.positionNote || ""),
    row: Array.isArray(parsed?.row) ? parsed.row : null,
    record: parsed?.record ?? null,
    points: list,
  };
}

/** Yayıncı durumu → tek satır metin (panel/log). */
export function aethonStatusText(state) {
  if (!state) return "AETHON: durum yok";
  if (state.ok) {
    const peers = Number(state.peers) || 0;
    const index = state.index === null || state.index === undefined ? "?" : state.index;
    return `AETHON: yayında · ${state.points || 0} nokta · kayıt #${index} · ${peers} eş düğüm`;
  }
  return `AETHON: yayın yok — ${state.error || "sebep yok"}`;
}

/**
 * Yayıncı: `start()` aralık kurar, `publish()` tek tur atar.
 *
 * @param {{baseUrl?:string, apiKey?:string, deviceId?:string,
 *   read?:() => object, fetchImpl?:Function, intervalMs?:number, now?:() => number}} [options]
 */
export function createAethonPublisher({
  baseUrl = AETHON_API_BASE,
  apiKey = AETHON_DEV_KEY,
  deviceId = AETHON_DEVICE_ID,
  read = null,
  fetchImpl = globalThis.fetch,
  intervalMs = AETHON_PUBLISH_MS,
  now = () => Date.now(),
} = {}) {
  const url = aethonBroadcastUrl(baseUrl);
  const state = { ok: false, error: "henüz yayın yok", sent: 0, points: 0, at: null, index: null, peers: 0 };
  let timer = null;

  async function publish() {
    try {
      const input = typeof read === "function" ? read() : {};
      // Anlık görüntü TEK kaynaktan (köprüyle aynı üretici): boş ölçüm yayınlanmaz.
      const snapshot = relayPayload({ ...input, now: now() });
      const body = aethonBroadcastBody(snapshot, { deviceId });
      if (!body) {
        state.ok = false;
        state.error = "ölçüm yok — yayın gönderilmedi";
        return false;
      }
      if (typeof fetchImpl !== "function") {
        state.ok = false;
        state.error = "fetch yok — yayın gönderilemedi";
        return false;
      }
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": String(apiKey || "") },
        body: JSON.stringify(body),
      });
      if (!res || res.ok !== true) {
        const status = res?.status ?? "?";
        if (Number(status) === 401) throw new Error("yetkisiz — AETHON anahtarı (x-api-key) yanlış");
        if (Number(status) === 422) throw new Error("AETHON gövde reddi (422) — payload dizge olmalı");
        throw new Error(`AETHON HTTP ${status}`);
      }
      let reply = null;
      try {
        reply = await res.json();
      } catch {
        reply = null;
      }
      state.ok = true;
      state.error = "";
      state.sent += 1;
      state.points = snapshot.points.length;
      state.at = now();
      state.index = Number.isFinite(Number(reply?.index)) ? Number(reply.index) : null;
      state.peers = Number(reply?.peers_notified) || 0;
      return true;
    } catch (error) {
      // AETHON kapalı olabilir: PC'nin canlı okuması/analizi durmaz.
      state.ok = false;
      state.error = error instanceof Error ? error.message : String(error);
      return false;
    }
  }

  function start() {
    if (timer || typeof setInterval !== "function") return;
    publish();
    timer = setInterval(publish, Math.max(200, Number(intervalMs) || AETHON_PUBLISH_MS));
    timer?.unref?.();
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  return { publish, start, stop, state, url };
}
