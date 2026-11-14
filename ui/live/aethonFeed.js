/**
 * aethonFeed.js — TABLET: yerel AETHON düğümünün defterinden son yayını okur.
 *
 * Yol: PC `POST /api/v1/broadcast` (konu `votex.live`) → AETHON mesh eş düğümlere
 * çoğaltır → tabletteki AETHON düğümü kendi defterine yazar → bu modül tabletin
 * YEREL API'sinden (`127.0.0.1:9090`, `x-api-key`) son kaydı OKUR.
 *
 * Ölçülen sözleşme (0.4.554, gerçek daemon): geçmiş `GET /api/v1/ledger`
 * ( `/events/range` YOK — 404 ), kayıt `{index, topic, timestamp, payload,
 * payload_encoding}`; `payload` JSON **dizgesi**.
 *
 * Dürüstlük kapıları (köprü okuyucusuyla AYNI):
 *  - TAZELİK ölçülür: kaydın `at` değeri `AETHON_STALE_MS`'den eskiyse nokta
 *    DÖNMEZ ve sebep yazılır — donmuş harita "veri akıyor" gibi gösterilmez.
 *  - Nokta uydurulmaz: konu bizim değilse/çözülemezse `null`.
 *  - AETHON yoksa (tablet düğümü kurulmamış) hata yutulmaz, sebep saklanır.
 */
import { AETHON_API_BASE, AETHON_DEV_KEY, AETHON_TOPIC, snapshotFromAethonRecord } from "./aethonPublish.js";

/** Son yayın bu kadar sessizlikten sonra BAYAT sayılır (köprüyle aynı). */
export const AETHON_STALE_MS = 6000;
/** Yoklama aralığı — köprü okuyucusuyla aynı ritim. */
export const AETHON_POLL_MS = 800;

/** Defter adresi. */
export function aethonLedgerUrl(baseUrl = AETHON_API_BASE) {
  return `${String(baseUrl || "").replace(/\/+$/, "")}/api/v1/ledger`;
}

/** Okunan defterden SON bizim konudaki kaydı seçer (yoksa `null`). */
export function latestTopicRecord(records, { topic = AETHON_TOPIC } = {}) {
  const list = Array.isArray(records) ? records : [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (String(list[i]?.topic || "") === String(topic)) return list[i];
  }
  return null;
}

/**
 * Okuma hükmü: kayıt + tazelik → anlık görüntü ya da `null` + sebep.
 *
 * @param {object|null} record defter satırı
 * @param {{now?:number, staleMs?:number, topic?:string}} [options]
 */
export function readAethonRecord(record, { now = Date.now(), staleMs = AETHON_STALE_MS, topic = AETHON_TOPIC } = {}) {
  if (!record) return { snapshot: null, reason: `${topic} kaydı yok` };
  const snapshot = snapshotFromAethonRecord(record, { topic });
  if (!snapshot) return { snapshot: null, reason: "kayıt çözülemedi (boş/bozuk yayın)" };
  const at = Number(snapshot.at);
  if (!Number.isFinite(at) || at <= 0) return { snapshot: null, reason: "yayın zamanı okunamadı" };
  const age = Number(now) - at;
  if (age > Number(staleMs)) {
    return { snapshot: null, reason: `yayın bayat (${Math.round(age / 1000)} sn)` };
  }
  return { snapshot, reason: null };
}

/** Durum satırı metni (panel/log) — sessiz başarı yok. */
export function aethonFeedText(state) {
  if (!state) return "AETHON: durum yok";
  if (state.ok) return `AETHON: yayın alınıyor · ${state.points || 0} nokta`;
  return `AETHON: yayın yok — ${state.reason || "sebep yok"}`;
}

/**
 * Okuyucu: `readSnapshot()` tek tur, `start()` aralık kurar.
 *
 * @param {{baseUrl?:string, apiKey?:string, topic?:string, fetchImpl?:Function,
 *   intervalMs?:number, staleMs?:number, now?:() => number, onSnapshot?:Function}} [options]
 */
export function createAethonReader({
  baseUrl = AETHON_API_BASE,
  apiKey = AETHON_DEV_KEY,
  topic = AETHON_TOPIC,
  fetchImpl = globalThis.fetch,
  intervalMs = AETHON_POLL_MS,
  staleMs = AETHON_STALE_MS,
  now = () => Date.now(),
  onSnapshot = null,
} = {}) {
  const url = aethonLedgerUrl(baseUrl);
  const state = { ok: false, reason: "henüz okunmadı", points: 0, at: null };
  let timer = null;

  async function readSnapshot() {
    try {
      if (typeof fetchImpl !== "function") {
        state.ok = false;
        state.reason = "fetch yok";
        return null;
      }
      const res = await fetchImpl(url, { headers: { "x-api-key": String(apiKey || "") } });
      if (!res || res.ok !== true) throw new Error(`AETHON HTTP ${res?.status ?? "?"}`);
      const body = await res.json();
      const record = latestTopicRecord(body?.records, { topic });
      const verdict = readAethonRecord(record, { now: now(), staleMs, topic });
      if (!verdict.snapshot) {
        state.ok = false;
        state.reason = verdict.reason;
        return null;
      }
      state.ok = true;
      state.reason = "";
      state.points = verdict.snapshot.points.length;
      state.at = verdict.snapshot.at;
      if (typeof onSnapshot === "function") onSnapshot(verdict.snapshot);
      return verdict.snapshot;
    } catch (error) {
      state.ok = false;
      state.reason = error instanceof Error ? error.message : String(error);
      return null;
    }
  }

  function start() {
    if (timer || typeof setInterval !== "function") return;
    readSnapshot();
    timer = setInterval(readSnapshot, Math.max(200, Number(intervalMs) || AETHON_POLL_MS));
    timer?.unref?.();
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  return { readSnapshot, start, stop, state, url };
}
