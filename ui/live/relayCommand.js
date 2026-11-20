/**
 * relayCommand.js — TABLET → MASAÜSTÜ komut yolu (kayıt başlat/durdur).
 *
 * Neden: kayıt HAM BAYTI masaüstünde diske yazar (`session_record`); tarayıcıda
 * BLE/`invoke` yok, yani tablet kendi başına kayıt açamaz. Ama operatör tablette
 * çalışırken "Kaydı başlat" basmak istiyor. Çözüm tek kapıdan geçer:
 *
 *   tablet  --POST /command-->  köprü (kuyruk)  <--GET /commands--  masaüstü
 *
 * Yön önemlidir: ölçüm YAYINI geri döngü kapısındadır (ağdan sahte ölçüm
 * basılamaz) ve öyle kalır; komut ağdan gelir ama YALNIZ sabit eylem listesini
 * taşır (`liveRelay.RELAY_COMMAND_ACTIONS`) ve masaüstü onu geri döngüden
 * tüketir. Köprü dosya okumaz, süreç çalıştırmaz.
 *
 * Dürüstlük: komutun gönderilmesi kaydın AÇILDIĞI anlamına gelmez. Kayıt
 * durumu masaüstünden yayınlanır (`snapshot.record`) ve tablet onu okur —
 * "başladı" cümlesi yalnız o durumdan yazılır.
 */
import {
  RELAY_COMMAND_ACTIONS,
  RELAY_PORT,
  RELAY_TOKEN_HEADER,
} from "../../scripts/liveRelay.mjs";
import { relayToken } from "./relayClient.js";

export { RELAY_COMMAND_ACTIONS };

/** Masaüstü kuyruğu ne sıklıkla okur (komut gecikmesi üst sınırı). */
export const RELAY_COMMAND_POLL_MS = 700;

/** Eylem adlarının okunur hâli — iki yerde ayrı sözcük yazılmaz. */
export const RELAY_COMMAND_LABELS = Object.freeze({
  "record.start": "kaydı başlat",
  "record.stop": "kaydı durdur",
});

/** Tablet tarafı köprü tabanı: sayfanın ana makinesi + köprü portu. */
export function relayCommandBase(locationLike = globalThis.location) {
  const host = String(locationLike?.hostname || "").trim();
  return host ? `http://${host}:${RELAY_PORT}` : "";
}

/** Masaüstü tarafı kuyruk adresi — köprü geri döngüde dinler. */
export function relayCommandsUrl() {
  return `http://127.0.0.1:${RELAY_PORT}/commands`;
}

/**
 * İstek sonucunun cümlesi.
 * @param {{action:string, ok:boolean, reason?:string}} result
 */
export function relayCommandNoteText({ action, ok, reason, needsPairing } = {}) {
  const label = RELAY_COMMAND_LABELS[action] || String(action || "komut");
  if (ok) {
    return `masaüstüne "${label}" isteği gönderildi — kayıt masaüstünde yazılır, durumu oradan okunur`;
  }
  if (needsPairing) {
    return `"${label}" için eşleştirme gerekli — masaüstünde SİSTEM → Tablet bağlantısı'ndaki PIN / QR ile eşleştirin`;
  }
  return `"${label}" isteği gönderilemedi — ${reason || "köprü yok (masaüstü uygulaması köprüyü açılışta açar)"}`;
}

/**
 * Komutu köprüye bırak.
 *
 * @param {string} action
 * @param {{baseUrl?:string, fetchImpl?:Function}} [options]
 * @returns {Promise<{ok:boolean, reason:string|null}>}
 */
export async function sendRelayCommand(action, {
  baseUrl = relayCommandBase(),
  fetchImpl = globalThis.fetch,
  token = relayToken(),
} = {}) {
  if (!RELAY_COMMAND_ACTIONS.includes(action)) {
    return { ok: false, reason: `bilinmeyen komut: ${action}` };
  }
  if (!baseUrl) return { ok: false, reason: "köprü adresi yok" };
  if (typeof fetchImpl !== "function") return { ok: false, reason: "fetch yok" };
  try {
    const res = await fetchImpl(`${baseUrl}/command`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(String(token || "").trim() ? { [RELAY_TOKEN_HEADER]: String(token).trim() } : {}),
      },
      body: JSON.stringify({ action }),
    });
    if (res?.status === 401) {
      let reason = "eşleşme gerekli";
      try {
        const json = await res?.json?.();
        if (json?.reason) reason = String(json.reason);
      } catch {
        // HTTP kodu yeterli.
      }
      return { ok: false, reason, needsPairing: true };
    }
    if (!res || res.ok !== true) {
      let reason = `HTTP ${res?.status ?? "?"}`;
      try {
        const json = await res?.json?.();
        if (json?.reason) reason = String(json.reason);
      } catch {
        // Gövde JSON değilse HTTP kodu konuşur.
      }
      return { ok: false, reason };
    }
    return { ok: true, reason: null };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Masaüstü yoklayıcısı: kuyruğu okur, eylemleri çağırana verir.
 *
 * Köprü kapalıysa SESSİZ kalmaz (`state.error`) ama canlı okuma/yazma durmaz.
 *
 * @param {{url?:string, fetchImpl?:Function, onCommand?:(action:string, entry:object)=>void,
 *   intervalMs?:number}} [options]
 */
export function createRelayCommandPoller({
  url = relayCommandsUrl(),
  fetchImpl = globalThis.fetch,
  onCommand = null,
  intervalMs = RELAY_COMMAND_POLL_MS,
} = {}) {
  const state = { ok: false, error: "", handled: 0, lastAt: 0 };
  let timer = null;

  async function poll() {
    if (typeof fetchImpl !== "function") {
      state.ok = false;
      state.error = "fetch yok";
      return 0;
    }
    try {
      const res = await fetchImpl(url, { cache: "no-store" });
      if (!res || res.ok !== true) throw new Error(`HTTP ${res?.status ?? "?"}`);
      const json = await res.json();
      const list = Array.isArray(json?.commands) ? json.commands : [];
      let handled = 0;
      for (const entry of list) {
        const action = String(entry?.action || "").trim();
        if (!RELAY_COMMAND_ACTIONS.includes(action)) continue;
        if (typeof onCommand === "function") {
          try {
            onCommand(action, entry);
            handled += 1;
          } catch {
            // Komutun kendi hatası yoklayıcıyı düşürmez (kayıt reddi panelde yazılır).
          }
        }
      }
      state.ok = true;
      state.error = "";
      state.handled += handled;
      state.lastAt = Date.now();
      return handled;
    } catch (error) {
      state.ok = false;
      state.error = error instanceof Error ? error.message : String(error);
      return 0;
    }
  }

  function start() {
    if (timer || typeof setInterval !== "function") return;
    void poll();
    timer = setInterval(poll, Math.max(200, Number(intervalMs) || RELAY_COMMAND_POLL_MS));
    timer?.unref?.();
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  return { poll, start, stop, state };
}
