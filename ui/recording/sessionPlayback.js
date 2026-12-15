/**
 * sessionPlayback.js — OTURUM KAYDI: AD · OYNATMA · KÜNYE (TEK MODÜL).
 *
 * Neden tek modül: aynı iş üç yerde ayrı yazılıydı —
 *   CANLI 3D/3D RADAR → `liveStream` içinde hız/kare aralığı (0,1–4×, 120 ms)
 *   KAYIT ANALİZİ    → `recordingTransport` (0,5/1/2×, metre tabanlı sarma)
 *   AD               → `recordingName`
 * Üç sekme aynı kaydı farklı kurallarla oynatıyordu. Artık:
 *
 *   AD        → `normaliseRecordingName` · `recordingLabel` · `fileSafeName`
 *   OYNATMA   → `normalisePlaybackSpeed` · `playbackIntervalMs` · `playbackFps`
 *               · `stepFrameIndex` · `transportSeekM` (metre sarma)
 *   KÜNYE     → `sessionPlaybackInfo` (kayıt FPS'i ÖLÇÜLEN, oynatma FPS'i
 *               GÖSTERİM, çözünürlük ÖLÇÜLEN hücre boyu)
 *
 * Dürüstlük kuralları (projenin genel kuralı):
 *  - Kayıt satırları zaman damgası taşımaz; kayıt FPS'i ancak ÇEKİM ARALIĞI
 *    künyede varsa hesaplanır (`startedAt`/`stoppedAt`). Künye yoksa `null` →
 *    metin "—" der, sayı uydurulmaz.
 *  - Oynatma FPS'i bir GÖSTERİM hızıdır (120 ms ÷ çarpan); metinde
 *    "(gösterim)" yazar, ölçüm gibi sunulmaz.
 *  - Çözünürlük yalnız ÖLÇÜLEN çerçeve + ızgaradan gelir (hücre boyu, m);
 *    ölçüm yoksa "—" yazılır. Nokta sayısı her zaman ölçülür.
 *
 * @module sessionPlayback
 */

import { recordingTimes } from "./recordingClock.js";

/* ------------------------------------------------------------------ AD ---- */

/** Adın üst sınırı (karakter) — Rust `NOTE_NAME_MAX_CHARS` ile aynı. */
export const RECORDING_NAME_MAX_CHARS = 80;

/** Denetim karakteri mi (Rust `char::is_control` ile aynı kapsam: C0 + C1). */
const isControl = (code) => code < 0x20 || (code >= 0x7f && code <= 0x9f);

/**
 * Adı temizle: denetim karakterleri atılır, kırpılır, sınırda kesilir.
 * Boş/bozuk girdi BOŞ dize döner — ad uydurulmaz.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function normaliseRecordingName(value) {
  const text = typeof value === "string" ? value : "";
  const cleaned = [...text]
    .filter((ch) => !isControl(ch.codePointAt(0) ?? 0))
    .join("");
  return [...cleaned.trim()].slice(0, RECORDING_NAME_MAX_CHARS).join("");
}

/**
 * Kaydın GÖRÜNEN etiketi: ad varsa "ad · dosya", yoksa dosya adı, o da yoksa
 * "kayıt". Panel/künye aynı sözcüğü okur (ikinci bir biçim yazılmaz).
 *
 * @param {unknown} name — operatör adı
 * @param {unknown} fileName — kayıt dosyası adı
 * @returns {string}
 */
export function recordingLabel(name, fileName) {
  const title = normaliseRecordingName(name);
  const file = typeof fileName === "string" ? fileName.trim() : "";
  if (title && file) return `${title} · ${file}`;
  return title || file || "kayıt";
}

/**
 * Dosya adı güvenli biçim (indirilen CSV/PNG adı): yol ayırıcıları ve Windows'ta
 * yasak karakterler "-" olur. Boş sonuç "kayit" — adsız dosya üretilmez.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function fileSafeName(value) {
  const text = normaliseRecordingName(value)
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  return text || "kayit";
}

/**
 * Var olan analiz notuna AD ekle — okuma-birleştirme-yazma TEK yerde.
 *
 * Ad yazarken metraj/özet KORUNUR (`...existing`); not yoksa en küçük geçerli
 * not üretilir (`version` + `file` + `name` — Rust çerçevesiz notu kabul eder).
 * Boş ad `null` olur: "adsız" kayıt adı uydurulmaz, mevcut ad SİLİNİR.
 *
 * Ad tek depoda (kaydın yanındaki analiz notu) durur; ikinci bir ad deposu
 * yoktur. `recordingAnalysis` bu fonksiyonu yeniden dışa aktarır — çağıranlar
 * eski import yolunu kullanmaya devam eder.
 *
 * @param {object|null} existing — `loadRecordingAnalysis` çıktısı
 * @param {unknown} name
 * @param {unknown} fileName
 * @returns {object}
 */
export function noteWithRecordingName(existing, name, fileName) {
  const base = existing && typeof existing === "object" ? existing : {};
  const file = typeof base.file === "string" && base.file ? base.file : (fileName || null);
  return {
    ...base,
    version: Number(base.version) || 1,
    file,
    name: normaliseRecordingName(name) || null,
  };
}

/* -------------------------------------------------------------- OYNATMA ---- */

/** 1× oynatmanın kare aralığı (ms) — gösterim saatinin tabanı. */
export const PLAYBACK_TICK_MS = 120;

/** Hız çubuğunun sınırları (CANLI 3D · 3D RADAR · KAYIT ANALİZİ aynı). */
export const PLAYBACK_SPEED_MIN = 0.1;
export const PLAYBACK_SPEED_MAX = 4;
export const PLAYBACK_SPEED_STEP = 0.1;

/**
 * Kare aralığının üst sınırı (ms). En yavaş çubuk değeri KENDİ çarpanıyla
 * koşar (0,1× = 1200 ms); sınır yalnız çubuk dışı absürt girdileri donuk
 * ekrana çevirmemek için durur.
 */
export const PLAYBACK_MAX_INTERVAL_MS = 1200;

/** Kayıt analizi hız seçicisinin sabit adımları (aynı modüldeki liste). */
export const TRANSPORT_SPEED_CHOICES = Object.freeze([0.5, 1, 2]);

/** Geri/ileri sarın varsayılan adımı — GÖSTERİM saniyesi. */
export const TRANSPORT_STEP_S = 1;

/**
 * Hız çarpanını 0,1 adımına oturt ve [MIN, MAX] aralığına kırp.
 * Okunamaz değer `fallback`e düşer (varsayılan 1×).
 *
 * @param {unknown} value
 * @param {number} [fallback=1]
 * @returns {number}
 */
export function normalisePlaybackSpeed(value, fallback = 1) {
  const base = Number(fallback);
  const safeFallback = Number.isFinite(base) && base > 0
    ? Math.min(PLAYBACK_SPEED_MAX, Math.max(PLAYBACK_SPEED_MIN, base))
    : 1;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return safeFallback;
  const rounded = Math.round(n / PLAYBACK_SPEED_STEP) * PLAYBACK_SPEED_STEP;
  const clamped = Math.min(PLAYBACK_SPEED_MAX, Math.max(PLAYBACK_SPEED_MIN, rounded));
  return Number(clamped.toFixed(1));
}

/**
 * Kare aralığı (ms) = 120 ms ÷ hız.
 * @param {number} [speed=1]
 * @param {number} [baseMs=PLAYBACK_TICK_MS]
 * @returns {number}
 */
export function playbackIntervalMs(speed = 1, baseMs = PLAYBACK_TICK_MS) {
  const base = Number(baseMs) > 0 ? Number(baseMs) : PLAYBACK_TICK_MS;
  // Çarpan doğrulanır ama üst sınıra KIRPILMAZ: aralık yine 1200 ms'de durur,
  // böylece 0,01× gibi çubuk dışı girdi donuk ekrana dönmez.
  const raw = Number(speed);
  const factor = Number.isFinite(raw) && raw > 0 ? raw : 1;
  return Math.max(1, Math.min(PLAYBACK_MAX_INTERVAL_MS, Math.round(base / factor)));
}

/** Hız metni: `0,5×` · `1×` · `2×`. */
export function playbackSpeedText(speed = 1) {
  return `${String(normalisePlaybackSpeed(speed, 1)).replace(".", ",")}×`;
}

/**
 * OYNATMA FPS'i — GÖSTERİM hızıdır (ölçüm değil): 1000 / kare aralığı.
 * @param {number} [speed=1]
 * @returns {number}
 */
export function playbackFps(speed = 1) {
  return Number((1000 / playbackIntervalMs(speed)).toFixed(1));
}

/** `8,3 kare/sn (gösterim)` — ölçüm gibi sunulmaz. */
export function playbackFpsText(speed = 1) {
  const fps = playbackFps(speed);
  return `${String(fps).replace(".", ",")} kare/sn (gösterim)`;
}

/** KAYIT ANALİZİ seçicisi için: liste dışı değer 1×'e düşer (davranış aynı). */
export function normaliseTransportSpeed(value) {
  const n = Number(value);
  return TRANSPORT_SPEED_CHOICES.includes(n) ? n : 1;
}

/** Seçici hız metni: `0,5×` · `1×` · `2×`. */
export function transportSpeedText(value) {
  return `${String(normaliseTransportSpeed(value)).replace(".", ",")}×`;
}

/** Saat sınırının tek cümlesi (paneller kendi cümlesini yazmaz). */
export const TRANSPORT_NOTE =
  "kayıt zaman damgası taşımıyor — süre iz uzunluğu / gösterim hızıyla türetilir (ölçüm değil)";

/**
 * İz uzunluğu → gösterim süresi (saniye).
 * Hız/süre okunamıyorsa 0 döner (uydurma süre yok).
 */
export function transportDurationS(totalM, speedMps) {
  const total = Number(totalM);
  const speed = Number(speedMps);
  if (!(total > 0) || !(speed > 0)) return 0;
  return Number((total / speed).toFixed(3));
}

/** Mesafeyi 0..total aralığına kırp (sarma ve adım sınırı). */
export function clampTransportM(value, totalM) {
  const total = Number(totalM);
  const limit = total > 0 ? total : 0;
  const wanted = Number(value);
  if (!Number.isFinite(wanted)) return 0;
  return Math.max(0, Math.min(limit, wanted));
}

/** Gösterim saniyesi → metre (adım boyu). */
export function transportStepM(seconds, speedMps) {
  const delta = Number(seconds);
  const speed = Number(speedMps);
  if (!Number.isFinite(delta) || !(speed > 0)) return 0;
  return delta * speed;
}

/** İlerleme oranı (0..1) — zaman akışı kaydırıcısı. */
export function transportFraction(travelledM, totalM) {
  const total = Number(totalM);
  if (!(total > 0)) return 0;
  return Math.max(0, Math.min(1, Number(travelledM) / total));
}

/** Kaydırıcı oranı → mesafe (0..total). */
export function transportSeekM(fraction, totalM) {
  const total = Number(totalM);
  const f = Number(fraction);
  if (!(total > 0) || !Number.isFinite(f)) return 0;
  return clampTransportM(f * total, total);
}

/**
 * Saniye → `d:ss,s` (Türkçe ondalık virgül).
 * Negatif/okunamaz değer 0'a çekilir; dakika taşınca büyür.
 */
export function formatTransportClock(seconds) {
  const value = Number(seconds);
  const tenths = Math.max(0, Math.round((Number.isFinite(value) ? value : 0) * 10));
  const minutes = Math.floor(tenths / 600);
  const rest = tenths % 600;
  const secs = Math.floor(rest / 10);
  const tenth = rest % 10;
  return `${minutes}:${String(secs).padStart(2, "0")},${tenth}`;
}

/**
 * Sayaç metni: `ilerleme / toplam` (ikisi de gösterim süresi).
 * İz yoksa iki taraf da `0:00,0` — süre uydurulmaz.
 */
export function transportClockText({ travelledM = 0, totalM = 0, speedMps = 0 } = {}) {
  const total = Number(totalM);
  const speed = Number(speedMps);
  if (!(total > 0) || !(speed > 0)) return "0:00,0 / 0:00,0";
  const travelled = clampTransportM(travelledM, total);
  return `${formatTransportClock(travelled / speed)} / ${formatTransportClock(total / speed)}`;
}

/* ------------------------------------------------------- KARE (FRAME) ---- */

/** Plandaki kare sayısı (adım yoksa 0 — kare uydurulmaz). */
export function frameCountOf(steps = []) {
  return Array.isArray(steps) ? steps.length : 0;
}

/** Kare indeksini [0, son] aralığına kırp. */
export function clampFrameIndex(index, count = 0) {
  const last = Math.max(0, Math.floor(Number(count) || 0) - 1);
  const value = Math.floor(Number(index) || 0);
  if (!Number.isFinite(value)) return 0;
  return Math.min(last, Math.max(0, value));
}

/**
 * Kare adımı: yön -1/+1, indeks sınırlarda kırpılır (uydurma kare yok).
 * @returns {number}
 */
export function stepFrameIndex(index, direction, count = 0) {
  const delta = Number(direction) < 0 ? -1 : 1;
  return clampFrameIndex(clampFrameIndex(index, count) + delta, count);
}

/** Kaydırıcı oranı → kare indeksi (0..son). */
export function seekFrameIndex(fraction, count = 0) {
  const total = Math.max(0, Math.floor(Number(count) || 0));
  if (!total) return 0;
  const f = Number(fraction);
  if (!Number.isFinite(f)) return 0;
  return clampFrameIndex(Math.round(Math.max(0, Math.min(1, f)) * (total - 1)), total);
}

/**
 * Bir KAYIT karesinin SÜRESİ (s) — yalnız kayıt FPS'i ÖLÇÜLMÜŞSE.

 * Kare SAYISI/FPS'i künyeden gelir; kare ADIMI bu süreden türetilmez.
 * KAYIT ANALİZİ'nde adım çizilen iz noktaları arasındadır (kare = ölçülen
 * konum); iz boyu ÷ (satır−1) gibi düzgün-aralık varsayımı YOKtur — gerçek
 * kayıtlarda satır aralıkları düzensiz (bkz. reports/oturum-kaydi/tek-modul.md).
 * Künye yoksa `null` döner ve kare sarma devre dışı kalır — süre uydurulmaz.
 *
 * @param {number|null} recordFps — `recordingFps(...).fps`
 * @returns {number|null} saniye; ölçüm yoksa `null`
 */
export function recordingFrameSeconds(recordFps) {
  const fps = Number(recordFps);
  if (!Number.isFinite(fps) || fps <= 0) return null;
  return Number((1 / fps).toFixed(6));
}

/** Kare indeksinin oranı (0..1) — kare kaydırıcısı. */
export function frameFraction(index, count = 0) {
  const total = Math.max(0, Math.floor(Number(count) || 0));
  if (total <= 1) return 0;
  return clampFrameIndex(index, total) / (total - 1);
}

/* --------------------------------------------------------------- KÜNYE ---- */

/** Türkçe ondalık + gereksiz sıfır yok. */
const fmt = (value, digits = 1) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return String(Number(n.toFixed(digits))).replace(".", ",");
};

/**
 * KAYIT FPS'i — ÖLÇÜLEN: satır (kare) sayısı ÷ çekim süresi.
 *
 * Süre yalnız künyeden (`startedAt`/`stoppedAt`) ya da dosya adı damgasından
 * gelir (`recordingTimes`). Künye yoksa `fps: null` — "—" yazılır, sayı
 * uydurulmaz.
 *
 * @param {{rows?:number, startedAt?:string|null, stoppedAt?:string|null,
 *   fileName?:string|null}} [input]
 * @returns {{fps:number|null, durationS:number|null, startMs:number|null,
 *   stopMs:number|null, text:string}}
 */
export function recordingFps({
  rows = 0, startedAt = null, stoppedAt = null, fileName = "",
} = {}) {
  const times = recordingTimes({ startedAt, stoppedAt, fileName });
  const durationS = times.startMs !== null && times.stopMs !== null
    ? Number(((times.stopMs - times.startMs) / 1000).toFixed(3))
    : null;
  const count = Math.max(0, Math.floor(Number(rows) || 0));
  const fps = durationS !== null && durationS > 0 && count > 0
    ? Number((count / durationS).toFixed(1))
    : null;
  return {
    fps,
    durationS,
    startMs: times.startMs,
    stopMs: times.stopMs,
    text: fps === null ? "—" : `${fmt(fps)} kare/sn (ölçülen)`,
  };
}

/**
 * KAYIT ÇÖZÜNÜRLÜĞÜ — ÖLÇÜLEN hücre boyu (m) + nokta sayısı.
 *
 * Hücre boyu `buildDataGrid.stats`ten (cellWidthM/cellLengthM) gelir; yoksa
 * çerçeve ÷ ızgara ile hesaplanır. Hiçbiri yoksa metre iddia edilmez.
 *
 * @param {{cellWidthM?:number|null, cellLengthM?:number|null, frame?:object|null,
 *   gridRes?:number|null, points?:number|null}} [input]
 * @returns {{cellM:number|null, points:number, text:string}}
 */
export function recordingResolution({
  cellWidthM = null, cellLengthM = null, frame = null, gridRes = null, points = 0,
} = {}) {
  const count = Math.max(0, Math.floor(Number(points) || 0));
  let cell = null;
  const w = Number(cellWidthM);
  const l = Number(cellLengthM);
  if (w > 0 && l > 0) cell = (w + l) / 2;
  else {
    const fw = Number(frame?.widthM);
    const fl = Number(frame?.lengthM);
    const res = Number(gridRes);
    if (fw > 0 && fl > 0 && res > 0) cell = ((fw + fl) / 2) / res;
  }
  const width = cell === null ? null : Number(cell.toFixed(3));
  const cellText = width === null ? "hücre —" : `hücre ${fmt(width, 2)} m`;
  const pointText = count > 0 ? `${count} nokta` : "nokta —";
  return { cellM: width, points: count, text: `${cellText} · ${pointText}` };
}

/**
 * Oturum oynatma künyesi — TEK satır (üç sekme + DTA aynı metni okur).
 *
 * @param {{name?:string, fileName?:string, rows?:number, startedAt?:string|null,
 *   stoppedAt?:string|null, speed?:number, frameIndex?:number, frameCount?:number,
 *   cellWidthM?:number|null, cellLengthM?:number|null, frame?:object|null,
 *   gridRes?:number|null, points?:number|null}} [input]
 * @returns {{label:string, recordFps:number|null, recordFpsText:string,
 *   playbackFps:number, playbackFpsText:string, frameIndex:number,
 *   frameCount:number, frameText:string, resolution:object, resolutionText:string,
 *   text:string}}
 */
export function sessionPlaybackInfo({
  name = "", fileName = "", rows = 0, startedAt = null, stoppedAt = null,
  speed = 1, frameIndex = 0, frameCount = 0,
  cellWidthM = null, cellLengthM = null, frame = null, gridRes = null, points = null,
} = {}) {
  const measured = recordingFps({ rows, startedAt, stoppedAt, fileName });
  const playback = normalisePlaybackSpeed(speed, 1);
  const count = Math.max(0, Math.floor(Number(frameCount) || 0));
  const index = count > 0 ? clampFrameIndex(frameIndex, count) + 1 : 0;
  const resolution = recordingResolution({
    cellWidthM,
    cellLengthM,
    frame,
    gridRes,
    points: points === null ? rows : points,
  });
  const frameText = count > 0 ? `kare ${index}/${count}` : "kare —";
  const text = [
    recordingLabel(name, fileName),
    `kayıt ${measured.text}`,
    playbackFpsText(playback),
    frameText,
    resolution.text,
  ].join(" · ");
  return {
    label: recordingLabel(name, fileName),
    recordFps: measured.fps,
    recordFpsText: measured.text,
    playbackFps: playbackFps(playback),
    playbackFpsText: playbackFpsText(playback),
    frameIndex: index,
    frameCount: count,
    frameText,
    resolution,
    resolutionText: resolution.text,
    text,
  };
}
