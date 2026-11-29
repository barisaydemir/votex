/**
 * recordingTransport.js — KAYIT ANALİZİ: cihaz izinin taşıma (transport) saati.
 *
 * Kayıt noktaları ZAMAN DAMGASI TAŞIMAZ (`pointsFromRecordingBase64` →
 * `{x, y, magnetic}`); oynatma izin yürüyüş sırasıdır. Bu yüzden buradaki süre
 * ÖLÇÜLEN bir süre DEĞİLDİR: iz uzunluğu / GÖSTERİM hızıdır. Panel sayacı bunu
 * "gösterim" diye yazar — kaydın kendi zamanı gibi sunulmaz (`HEIGHT_NOTE`un
 * süre karşılığı).
 */

/** Geri/ileri sarın varsayılan adımı — GÖSTERİM saniyesi. */
export const TRANSPORT_STEP_S = 1;

/**
 * Oynatma hızı çarpanları (GÖSTERİM) — 1× varsayılan.
 * Liste dışı değer 1×'e düşer; süre/saat bu çarpanla yeniden hesaplanır.
 */
export const TRANSPORT_SPEED_CHOICES = Object.freeze([0.5, 1, 2]);

/** Hız çarpanını listeye oturt (liste dışı/okunamaz → 1). */
export function normaliseTransportSpeed(value) {
  const n = Number(value);
  return TRANSPORT_SPEED_CHOICES.includes(n) ? n : 1;
}

/** Hız çarpanı metni: `0,5×` · `1×` · `2×`. */
export function transportSpeedText(value) {
  return `${String(normaliseTransportSpeed(value)).replace(".", ",")}×`;
}

/** Sayaç sınırının tek cümlesi (panel kendi cümlesini yazmaz). */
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
