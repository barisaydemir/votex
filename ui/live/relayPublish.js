/**
 * relayPublish.js — MASAÜSTÜ tarafı: cihazdan çözülen noktaları köprüye basar.
 *
 * Neden: tablet aynı ağdaki tarayıcıda çalışıyor ve tarayıcıda BLE/`invoke` yok.
 * "Tablette aynı şeyi görmek" için masaüstünün ZATEN çözdüğü ölçüm noktaları
 * köprüye yazılır (`scripts/liveRelay.mjs`): ham bayt değil, çözülmüş nokta
 * (`x`, `y`, `magnetic` + varsa `mag:[bx,by,bz]`). Vektör, tabletin boşluk
 * kenarını aynı kuralla çizmesi için taşınır; böylece tablette ikinci bir
 * çözücü/alan eşlemesi doğmaz.
 *
 * Dürüstlük kapıları:
 *  - Ölçüm yoksa YAYIN YOK: boş liste göndermek tablette "harita boş" gibi
 *    okunurdu; köprü son anlık görüntüyü tutar.
 *  - Birim olduğu gibi taşınır (`m` ya da `null`): konum kapısı reddettiyse
 *    adım ızgarası birimleri metre diye yazılmaz.
 *  - Yayın hatası SESSİZ değil ama ölümcül de değil: durum `state`te tutulur,
 *    canlı okuma yolu bu yüzden durmaz (tablet bağlı değilse PC çalışmaya
 *    devam eder).
 */
import {
  RELAY_MAX_POINTS,
  RELAY_PORT,
  sanitiseRecord,
  sanitiseRow,
  sanitiseMag,
} from "../../scripts/liveRelay.mjs";

// Nokta sınırı TEK kaynaktan (`scripts/liveRelay.mjs`); test ve çağıran aynı
// sabiti okur, ikinci bir sayı yazılmaz.
export { RELAY_MAX_POINTS };

/** Yayın aralığı: köprü 1 sn'de bir tazelenir (harita 300 ms'de bir çizilir). */
export const RELAY_PUBLISH_MS = 1000;

/** Masaüstünün yazma adresi — köprü geri döngüde dinler. */
export const RELAY_PUBLISH_URL = `http://127.0.0.1:${RELAY_PORT}/publish`;

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Yayın gövdesi — ölçüm yoksa `null` (boş yayın gönderilmez).
 *
 * @param {{points?:Array, positionNote?:string, unit?:string|null,
 *   row?:number[]|null, record?:{active:boolean, text:string}|null,
 *   now?:number}} [input]
 * @returns {{at:number, unit:string|null, positionNote:string, row:number[]|null,
 *   record:object|null, points:Array}|null}
 */
export function relayPayload({
  points = [],
  positionNote = "",
  unit = null,
  row = null,
  record = null,
  now = Date.now(),
} = {}) {
  const list = [];
  for (const item of Array.isArray(points) ? points : []) {
    const x = finite(item?.x);
    const y = finite(item?.y);
    const magnetic = finite(item?.magnetic);
    if (x === null || y === null || magnetic === null) continue;
    const mag = sanitiseMag(item?.mag);
    list.push({ x, y, magnetic, ...(mag ? { mag } : {}) });
  }
  if (list.length === 0) return null;
  return {
    at: Number(now),
    unit: unit === "m" ? "m" : null,
    positionNote: String(positionNote || "").slice(0, 300),
    // TEŞHİS SATIRI + KAYIT KÜNYESİ: tablet monitörü/prob yönelimi ve kayıt
    // satırı bunları okur; sadeleştirme kuralı köprüdekiyle AYNI (`sanitiseRow`).
    row: sanitiseRow(row),
    record: sanitiseRecord(record),
    points: list.slice(-RELAY_MAX_POINTS),
  };
}

/**
 * Yayıncı: `start()` aralık kurar, `publish()` tek tur atar.
 *
 * @param {{url?:string, read?:() => {points?:Array, positionNote?:string, unit?:string|null},
 *   fetchImpl?:Function, intervalMs?:number, now?:() => number}} [options]
 */
export function createRelayPublisher({
  url = RELAY_PUBLISH_URL,
  read = null,
  fetchImpl = globalThis.fetch,
  intervalMs = RELAY_PUBLISH_MS,
  now = () => Date.now(),
} = {}) {
  const state = { ok: false, error: "henüz yayın yok", sent: 0, points: 0, at: null };
  let timer = null;

  async function publish() {
    try {
      const input = typeof read === "function" ? read() : {};
      const payload = relayPayload({ ...input, now: now() });
      if (!payload) {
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
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res || res.ok !== true) throw new Error(`HTTP ${res?.status ?? "?"}`);
      state.ok = true;
      state.error = "";
      state.sent += 1;
      state.points = payload.points.length;
      state.at = now();
      return true;
    } catch (error) {
      // Köprü kapalı olabilir: canlı okuma durmaz (tablet bağlı değilse PC çalışır).
      state.ok = false;
      state.error = error instanceof Error ? error.message : String(error);
      return false;
    }
  }

  function start() {
    if (timer || typeof setInterval !== "function") return;
    publish();
    timer = setInterval(publish, Math.max(100, Number(intervalMs) || RELAY_PUBLISH_MS));
    timer?.unref?.();
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  return { publish, start, stop, state };
}
