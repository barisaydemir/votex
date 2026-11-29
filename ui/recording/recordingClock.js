/**
 * recordingClock.js — 3B saat: ÇEKİM zamanı (saf, DOM'suz).
 *
 * Saat, kaydın çekim aralığını ([startedAt, stoppedAt] künyeden) oynatma
 * KONUMUNA orantılı ölçekler: konum ilerledikçe saat akar. Kayıt satırları
 * zaman damgası taşımadığı için bu bir ORANSAL eşlemedir — satır bazında
 * ölçülmüş zaman değildir; sınır modelin `title`ında yazılır.
 *
 * İlerleme EKSENİ iki olabilir: oynatma konumu (mesafe oranı) ya da — ÖLÇÜLEN
 * x/y konum yokken (iz göreli yürüyüş izi ya da tarama sırası ızgarasıdır) —
 * SATIR SIRASI (`progressSource: "index"`). Hangi eksenin kullanıldığı
 * notta/`title`da yazılır, gizlenmez.
 *
 * Dosya adındaki damga (`cihaz-ble-20261106-142525-104.bin`) UTC'dir
 * (`session_record::stamp_from_secs`); künye varsa `startedAt` (ISO, Z) tercih
 * edilir. İkisi de yoksa saat zaman UYDURMAZ.
 */

const pad2 = (value) => String(value).padStart(2, "0");

/**
 * Kayıt dosyası adından başlangıç zamanı (epoch ms).
 *
 * Kabul edilen damgalar: `YYYYMMDD-HHMMSS` (cihaz kaydı, UTC) ve ISO
 * (`YYYY-MM-DDTHH:MM:SS[Z]`). Geçersiz tarih/saat `null` döner — uydurulmaz.
 *
 * @param {string|null|undefined} fileName
 * @returns {number|null} epoch ms
 */
export function parseRecordingStart(fileName) {
  const text = String(fileName ?? "");
  // ISO önce: `Z`/ofset varsa gerçek an Date.parse'tan gelir.
  const iso = /(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})/.exec(text);
  if (iso) {
    // Saat dilimi damgada varsa onu kullan; yoksa UTC say (künye `Z` yazar).
    const zone = /^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2})(Z|[+-]\d{2}:?\d{2})/.exec(text.slice(iso.index));
    const isoText = zone
      ? `${zone[1].replace(" ", "T")}${zone[2]}`
      : `${iso[0].replace(" ", "T")}Z`;
    const ms = Date.parse(isoText);
    if (Number.isFinite(ms)) return ms;
  }
  const compact = /(\d{4})(\d{2})(\d{2})[-_](\d{2})(\d{2})(\d{2})/.exec(text);
  if (!compact) return null;
  const [, y, mo, d, h, mi, s] = compact.map(Number);
  // Dosya adı damgası UTC yazılır (`stamp_from_secs`).
  const ms = Date.UTC(y, mo - 1, d, h, mi, s, 0);
  const date = new Date(ms);
  if (
    date.getUTCFullYear() !== y
    || date.getUTCMonth() !== mo - 1
    || date.getUTCDate() !== d
    || date.getUTCHours() !== h
    || date.getUTCMinutes() !== mi
    || date.getUTCSeconds() !== s
  ) return null;
  return ms;
}

/** ISO/epoch değeri → epoch ms (okunamazsa `null`). */
export function parseClockMs(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) && value > 0 ? value : null;
  const ms = Date.parse(String(value));
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

/**
 * Kaydın ÇEKİM aralığı: künye (`startedAt`/`stoppedAt`) önce, dosya adı yedek.
 *
 * @param {{startedAt?:string|null, stoppedAt?:string|null,
 *   fileName?:string|null}} [input]
 * @returns {{startMs:number|null, stopMs:number|null}}
 */
export function recordingTimes({ startedAt = null, stoppedAt = null, fileName = "" } = {}) {
  const startMs = parseClockMs(startedAt) ?? parseRecordingStart(fileName);
  const stopMs = parseClockMs(stoppedAt);
  return {
    startMs,
    stopMs: startMs !== null && stopMs !== null && stopMs > startMs ? stopMs : null,
  };
}

/** Yerel saat `HH:MM:SS`. */
export function formatClockTime(ms) {
  const date = new Date(Number(ms));
  if (!Number.isFinite(date.getTime())) return "--:--:--";
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

/** Yerel tarih `DD.MM.YYYY`. */
export function formatClockDate(ms) {
  const date = new Date(Number(ms));
  if (!Number.isFinite(date.getTime())) return "—";
  return `${pad2(date.getDate())}.${pad2(date.getMonth() + 1)}.${date.getFullYear()}`;
}

/**
 * 3B saat satırları — ÇEKİM zamanı.
 *
 * `progress` (0..1) oynatma konumudur; çekim zamanı aralığa orantılı ölçeklenir
 * ve saat akar. Süre bilinmiyorsa saat başlangıçta SABİT kalır (uydurma akış
 * yok).
 *
 * @param {{startMs?:number|null, stopMs?:number|null, progress?:number,
 *   recordingName?:string|null, endSource?:string|null,
 *   progressSource?:string|null}} [input]
 *   `endSource`: bitişin kaynağı (`arrivals` = son alım damgası · `mtime` =
 *   dosya zamanı · `meta` = kapalı künye). Türetilen bitiş ETİKETLENİR.
 *   `progressSource`: `index` = satır sırası (konum izi yok) · aksi hâlde
 *   oynatma konumu. Eksen ETİKETLENİR.
 * @returns {{time:string, note:string, title:string}}
 */
export function stageClockModel({
  startMs = null,
  stopMs = null,
  progress = 0,
  recordingName = "",
  endSource = null,
  progressSource = null,
} = {}) {
  const start = parseClockMs(startMs);
  if (start === null) {
    return {
      time: "--:--:--",
      note: String(recordingName || "").trim() ? "kayıt başlangıcı bilinmiyor" : "kayıt yok",
      title: "çekim zamanı — kayıt künyesinde/dosya adında başlangıç zamanı yok",
    };
  }
  const stop = parseClockMs(stopMs);
  const span = stop !== null && stop > start ? stop - start : 0;
  const p = Number(progress);
  const fraction = Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : 0;
  const captureMs = span > 0 ? start + fraction * span : start;
  // Türetilen bitiş GİZLENMEZ: "son alım" veriden, "dosya zamanı" son çaredir.
  const derived = endSource === "arrivals"
    ? "son alım"
    : (endSource === "mtime" ? "dosya zamanı" : "");
  const range = span > 0
    ? `${formatClockTime(start)}–${formatClockTime(stop)}${derived ? ` · bitiş: ${derived}` : ""}`
    : `${formatClockTime(start)} · süre bilinmiyor`;
  // EKSEN GİZLENMEZ: satır sırası YALNIZ ölçülen x/y yokken kullanılır. O zaman
  // iz göreli yürüyüş izidir ya da tarama sırası ızgarasıdır — "konum yok"
  // DENMEZ (göreli iz vardır ve panel onu "manyetik konum (2B)" diye gösterir).
  const rows = progressSource === "index";
  const axis = rows
    ? "satır sırasından ölçeklendi (ölçülen x/y yok)"
    : "oynatma konumundan ölçeklendi";
  return {
    time: formatClockTime(captureMs),
    note: `çekim ${formatClockDate(start)} · ${range}${rows ? " · saat: satır sırası" : ""}`,
    title: span > 0
      ? `çekim zamanı · ${axis} (kayıt satırlarında zaman damgası yok)`
        + (derived ? ` · bitiş kaynağı: ${derived}` : "")
      : "çekim başlangıcı · kayıt süresi bilinmiyor, saat ilerlemez",
  };
}
