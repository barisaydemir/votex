/**
 * frameRecord.js — KARE KARE CANLI KAYIT (saf, DOM'suz, testli).
 *
 * Neden ayrı modül: `.bin` oturum kaydı HAM BAYT tutar ve çözümü masaüstünde
 * yapılır; tablet ise bayt görmez. Operatörün istediği "kare kare kayıt" ölçümün
 * KENDİSİDİR: saniyede bir o an ekranda olan noktalar + 12 kanal satırı + prob
 * yönelimi tek kare olarak saklanır. Böylece kayıt sonradan kare kare incelenir,
 * aynı noktalarla analiz yeniden koşulabilir.
 *
 * Dürüstlük kapıları:
 *  - ÖLÇÜM YOKSA KARE YAZILMAZ (`appendFrame` null döner): boş kare "veri geldi"
 *    gibi okunurdu.
 *  - Kare sınırı ve kare başına nokta sınırı vardır; düşen sayı payload'da
 *    YAZILIR (sessiz kırpma yok).
 *  - Kare zamanı `t` gerçek saat damgasıdır; aralık ölçüm değil ayardır.
 *
 * Kararlar burada VERİLMEZ: noktalar hangi yoldan geliyorsa (canlı ya da köprü)
 * o liste yazılır; birim yalnız kanıtlıysa `m` olur (`null` = adım ızgarası).
 */

/** Yazım biçimi sürümü — okuyan araç (varsa) buna bakar. */
export const FRAME_RECORD_VERSION = 1;
/** Kare aralığı: cihaz akışı saniyede bir tazelenir (masaüstü yayını 1 sn). */
export const FRAME_INTERVAL_MS = 1000;
/** Bellek kapısı: 1 saat 1 sn'lik kare. */
export const FRAME_MAX_FRAMES = 3600;
/** Kare başına nokta sınırı; fazlası EN YENİ lerden tutulur. */
export const FRAME_MAX_POINTS = 2000;

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Boş kare kaydı durumu.
 * @param {{intervalMs?:number}} [options]
 */
export function createFrameRecording({ intervalMs = FRAME_INTERVAL_MS } = {}) {
  const ms = Math.max(250, Number(intervalMs) || FRAME_INTERVAL_MS);
  return {
    active: false,
    startedAt: null,
    stoppedAt: null,
    intervalMs: ms,
    nextAt: 0,
    frames: [],
    droppedPoints: 0,
    droppedFrames: 0,
  };
}

/** Kaydı başlat — ilk kare HEMEN yazılır (operatör bastığı anı kaçırmasın). */
export function startFrameRecording(recording, { now = Date.now() } = {}) {
  if (!recording) return null;
  recording.active = true;
  recording.startedAt = Number(now);
  recording.stoppedAt = null;
  recording.nextAt = Number(now);
  return recording;
}

/** Kaydı durdur — biriken kareler ELDE kalır (dışa aktarılabilir). */
export function stopFrameRecording(recording, { now = Date.now() } = {}) {
  if (!recording) return null;
  recording.active = false;
  recording.stoppedAt = Number(now);
  return recording;
}

/** Sıradaki kare zamanı geldi mi? */
export function frameDue(recording, now = Date.now()) {
  return !!recording?.active && Number(now) >= Number(recording.nextAt);
}

/**
 * Tek kare yaz.
 *
 * @param {object} recording
 * @param {{now?:number, points?:Array, row?:number[]|null, orientation?:object|null,
 *   unit?:string|null, cells?:number|null, note?:string}} [input]
 * @returns {object|null} yazılan kare (ölçüm yoksa `null`)
 */
export function appendFrame(recording, {
  now = Date.now(),
  points = [],
  row = null,
  orientation = null,
  unit = null,
  cells = null,
  note = "",
} = {}) {
  if (!recording?.active) return null;
  const list = [];
  for (const item of Array.isArray(points) ? points : []) {
    const x = finite(item?.x);
    const y = finite(item?.y);
    const magnetic = finite(item?.magnetic);
    if (x === null || y === null || magnetic === null) continue;
    list.push({ x, y, magnetic });
  }
  const kept = list.slice(-FRAME_MAX_POINTS);
  // ÖLÇÜM YOKSA KARE YOK: boş kare "veri geldi" sanılırdı.
  if (kept.length === 0) {
    recording.nextAt = Number(now) + recording.intervalMs;
    return null;
  }
  recording.droppedPoints += list.length - kept.length;
  const frame = {
    t: Number(now),
    count: kept.length,
    points: kept,
    // Teşhis satırı: tablette de köprüden gelen aynı satır (kanal monitörünün
    // ve prob yöneliminin beslendiği değerler).
    row: Array.isArray(row) ? row.slice(0, 64).map((v) => Number(v)).filter((v) => Number.isFinite(v)) : null,
    unit: unit === "m" ? "m" : null,
    orientation: orientation && typeof orientation === "object"
      ? {
        pitchDeg: finite(orientation.pitchDeg) ?? 0,
        headingDeg: finite(orientation.headingDeg) ?? 0,
        magneticNorm: finite(orientation.magneticNorm) ?? 0,
      }
      : null,
    cells: finite(cells),
    note: String(note || "").slice(0, 200),
  };
  if (recording.frames.length >= FRAME_MAX_FRAMES) {
    recording.frames.shift();
    recording.droppedFrames += 1;
  }
  recording.frames.push(frame);
  recording.nextAt = Number(now) + recording.intervalMs;
  return frame;
}

/** Aralık metni: 1000 ms → "1 sn". */
function intervalText(ms) {
  const sec = Math.max(0.25, Number(ms) || FRAME_INTERVAL_MS) / 1000;
  const text = sec >= 1 ? sec.toFixed(sec % 1 === 0 ? 0 : 1) : sec.toFixed(2);
  return `${text.replace(".", ",")} sn`;
}

/**
 * Durum satırı — panelin yazdığı TEK cümle.
 * @param {object|null} recording
 */
export function frameRecordStatusText(recording) {
  const frames = Array.isArray(recording?.frames) ? recording.frames : [];
  if (!recording || frames.length === 0) {
    if (recording?.active) return `kare kaydı açık · kare yok — ölçüm gelince yazılır (${intervalText(recording.intervalMs)})`;
    return "kare kaydı yok — başlatınca ölçüm kare kare yazılır";
  }
  const last = frames[frames.length - 1];
  const span = recording.stoppedAt && recording.startedAt
    ? Math.max(0, Math.round((recording.stoppedAt - recording.startedAt) / 1000))
    : 0;
  const head = recording.active
    ? `kare kaydı: ${frames.length} kare · ${intervalText(recording.intervalMs)} · sürüyor`
    : `kare kaydı durdu: ${frames.length} kare · ${intervalText(recording.intervalMs)}${span ? ` · ${span} sn` : ""}`;
  return `${head} · son kare ${last.count} nokta`;
}

/**
 * Açıklama satırı — ne yazıldığını ve sınırları söyler (uydurma yok).
 * @param {object|null} recording
 */
export function frameRecordNoteText(recording) {
  if (!recording) return "";
  const parts = [
    "kare = o anki noktalar + teşhis satırı + prob yönelimi (ham bayt değil)",
    `kare başına en çok ${FRAME_MAX_POINTS} nokta`,
  ];
  if (recording.droppedPoints > 0) parts.push(`${recording.droppedPoints} nokta sınır dışı kaldı`);
  if (recording.droppedFrames > 0) parts.push(`${recording.droppedFrames} eski kare düştü (${FRAME_MAX_FRAMES} sınırı)`);
  if (!recording.active && recording.frames?.length) parts.push("dışa aktarınca dosya olarak saklanır");
  return parts.join(" · ");
}

/**
 * Dosya gövdesi (JSON) — kayıt yoksa `null`.
 * @param {object|null} recording
 * @param {{at?:number}} [options]
 */
export function frameRecordPayload(recording, { at = Date.now() } = {}) {
  const frames = Array.isArray(recording?.frames) ? recording.frames : [];
  if (!recording || frames.length === 0) return null;
  return {
    version: FRAME_RECORD_VERSION,
    kind: "votex-live-frames",
    startedAt: recording.startedAt,
    stoppedAt: recording.stoppedAt,
    intervalMs: recording.intervalMs,
    at: Number(at),
    droppedPoints: recording.droppedPoints,
    droppedFrames: recording.droppedFrames,
    frames,
  };
}

/** Dosya adı: yerel saat damgası (içerik zaman damgası `t` ile aynı saat dilimi). */
export function frameRecordFileName(at = Date.now()) {
  const d = new Date(Number(at) || Date.now());
  const pad = (n) => String(n).padStart(2, "0");
  return `votex-kare-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.json`;
}
