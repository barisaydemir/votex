/**
 * targetProximity.js — KİLİTLİ OBJEYE YAKLAŞMA SESİ (saf karar, DOM'suz).
 *
 * Operatör: "obje kilitlendiğinde cihaz yaklaşınca bip çıksın, uzaklaşınca
 * bip azalsın, üstüne gelince 'obje üzerindesin' desin."
 *
 * Kural TEK yerde:
 *  - Yakınlık arttıkça bip SIKLAŞIR ve TİZLEŞİR (uzakta yavaş/kalın).
 *  - Üzerine gelince (`PROXIMITY_ON_M`) tek seferlik SESLİ ANONS yapılır;
 *    aynı anons her karede tekrarlanmaz (histerezis `PROXIMITY_RELEASE_M`).
 *  - Menzil ölçülmediyse SES YOK ve metin SEBEBİ söyler — mesafe uydurulmaz.
 *
 * Bantlar GÖSTERİM POLİTİKASIDIR (tespit eşiği değil); operatör yakınlık
 * sesini kapatabilir.
 *
 * @module targetProximity
 */

/** "Üzerindesin" sayılan mesafe (m) — gösterim politikası. */
export const PROXIMITY_ON_M = 0.4;

/** Anonsun tekrar açılması için çıkılması gereken mesafe (m) — histerezis. */
export const PROXIMITY_RELEASE_M = 0.9;

/** "Yakın" sayılan üst mesafe (m); ötesinde en yavaş bip. */
export const PROXIMITY_NEAR_M = 8;

/** Karar turu (ms): panel bu aralıkla mesafeyi okur (bip sıklığı bundan bağımsız). */
export const PROXIMITY_TICK_MS = 100;

/** İki bip arası en kısa / en uzun süre (ms). */
export const PROXIMITY_MIN_INTERVAL_MS = 130;
export const PROXIMITY_MAX_INTERVAL_MS = 1200;

/** Bip frekansı aralığı (Hz): yakında tiz, uzakta kalın. */
export const PROXIMITY_MIN_FREQ_HZ = 660;
export const PROXIMITY_MAX_FREQ_HZ = 1040;

/** Sesli anonsun metni — tek kaynak. */
export const PROXIMITY_ON_PHRASE = "obje üzerindesin";

/** Menzil yokken yazılan sebep. */
export const PROXIMITY_NO_RANGE = "menzil ölçülmedi — yaklaşma sesi yok";

const finite = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Okunur tek ondalık, Türkçe virgül (panel dili). */
const fmt1 = (value) => String(Math.round(value * 10) / 10).replace(".", ",");

/**
 * Mesafeye göre bip planı.
 *
 * @param {number|null} distanceM — ölçülmüş cihaz–obje mesafesi (birim kanıtlıysa m)
 * @param {{unit?:string|null}} [options] — `unit:"m"` değilse metin `birim` der
 * @returns {{distance:number, on:boolean, intervalMs:number, freqHz:number,
 *   level:"on"|"near"|"far", text:string}|null} `null`: mesafe okunamadı
 */
export function proximityCue(distanceM, { unit = "m" } = {}) {
  const distance = finite(distanceM);
  if (distance === null || distance < 0) return null;
  const near = distance <= PROXIMITY_NEAR_M;
  // 0 → en sık/en tiz, NEAR_M → en seyrek/en kalın.
  const t = clamp(distance / PROXIMITY_NEAR_M, 0, 1);
  const intervalMs = Math.round(
    PROXIMITY_MIN_INTERVAL_MS + (PROXIMITY_MAX_INTERVAL_MS - PROXIMITY_MIN_INTERVAL_MS) * t,
  );
  const freqHz = Math.round(PROXIMITY_MAX_FREQ_HZ - (PROXIMITY_MAX_FREQ_HZ - PROXIMITY_MIN_FREQ_HZ) * t);
  const measured = unit === "m" ? `${fmt1(distance)} m` : `${fmt1(distance)} birim`;
  const level = distance <= PROXIMITY_ON_M ? "on" : near ? "near" : "far";
  const text = level === "on"
    ? `${PROXIMITY_ON_PHRASE} (${measured})`
    : level === "near"
      ? `yaklaşma sesi: ${measured} — hızlı bip`
      : `yaklaşma sesi: ${measured} — yavaş bip`;
  return { distance, on: level === "on", intervalMs, freqHz, level, text };
}

/**
 * Bir karelik ses kararı (durum çağıranda saklanır — mutasyon yok).
 *
 * @param {{lastBeepAt?:number|null, announced?:boolean}} state
 * @param {{distanceM?:number|null, nowMs?:number, unit?:string|null}} input
 * @returns {{state:{lastBeepAt:number|null, announced:boolean},
 *   cue:object|null, beep:boolean, speak:boolean, text:string}}
 */
export function proximityTick(state = {}, { distanceM = null, nowMs = 0, unit = "m" } = {}) {
  const now = finite(nowMs) ?? 0;
  const previous = {
    lastBeepAt: finite(state?.lastBeepAt),
    announced: state?.announced === true,
  };
  const cue = proximityCue(distanceM, { unit });
  if (!cue) {
    return {
      state: { lastBeepAt: previous.lastBeepAt, announced: false },
      cue: null,
      beep: false,
      speak: false,
      text: PROXIMITY_NO_RANGE,
    };
  }
  const due = previous.lastBeepAt === null || now - previous.lastBeepAt >= cue.intervalMs;
  const beep = due;
  // Anons YALNIZ girişte; çıkışta bayrak düşer (histerezis mesafesiyle).
  const leaving = previous.announced && cue.distance > PROXIMITY_RELEASE_M;
  const announced = cue.on ? true : leaving ? false : previous.announced;
  const speak = cue.on && !previous.announced;
  return {
    state: { lastBeepAt: beep ? now : previous.lastBeepAt, announced },
    cue,
    beep,
    speak,
    text: cue.text,
  };
}

/**
 * Kilidin tuttuğu obje için taşıyıcı: etiket + ses durumu.
 *
 * Panel her turda `reset` ile yeni hedefe bağlanır (eski hedefin bip ritmi
 * yeni objeye taşınmaz).
 *
 * @returns {{state:{lastBeepAt:number|null, announced:boolean}, reset:Function, update:Function}}
 */
export function createProximityChannel() {
  let state = { lastBeepAt: null, announced: false };
  return {
    get state() {
      return { ...state };
    },
    reset() {
      state = { lastBeepAt: null, announced: false };
    },
    update(input) {
      const out = proximityTick(state, input);
      state = out.state;
      return out;
    },
  };
}

/* ── SAHA AYARI: sayısal ölçüm satırı (0.4.806) ────────────────────────────
 * Operatör eşikleri sahada denemek için canlı mesafeyi, o mesafenin bip
 * aralığını/frekansını ve oturumun en yakın/en uzak noktasını SAYIYLA okur.
 * Panel kendi biçimini yazmaz: satır buradan gelir.
 */

/** Yürürlükteki eşikler (tek kaynak: yukarıdaki sabitler). */
export const PROXIMITY_THRESHOLDS = Object.freeze({
  onM: PROXIMITY_ON_M,
  releaseM: PROXIMITY_RELEASE_M,
  nearM: PROXIMITY_NEAR_M,
  minIntervalMs: PROXIMITY_MIN_INTERVAL_MS,
  maxIntervalMs: PROXIMITY_MAX_INTERVAL_MS,
  minFreqHz: PROXIMITY_MIN_FREQ_HZ,
  maxFreqHz: PROXIMITY_MAX_FREQ_HZ,
});

/** İzinli ayar aralığı (sahada daraltmak için): anons/çıkış/near (m). */
export const PROXIMITY_TUNING_LIMITS = Object.freeze({
  onM: Object.freeze({ min: 0.1, max: 3 }),
  releaseM: Object.freeze({ min: 0.2, max: 6 }),
  nearM: Object.freeze({ min: 2, max: 20 }),
});

/** Eşiklerin kısa metni — ayar satırının sonunda hep görünür. */
export function proximityThresholdText() {
  return `eşik ${fmt1(PROXIMITY_ON_M)} m anons · ${fmt1(PROXIMITY_RELEASE_M)} m çıkış · ${fmt1(PROXIMITY_NEAR_M)} m en yavaş`;
}

/**
 * CANLI ÖLÇÜM satırı: mesafe · bip aralığı · frekans · bant · eşikler.
 *
 * @param {object|null} cue — `proximityCue` çıktısı (null = mesafe yok)
 * @param {{unit?:string|null}} [options]
 * @returns {string}
 */
export function proximityTuningText(cue, { unit = "m" } = {}) {
  const suffix = proximityThresholdText();
  if (!cue || typeof cue !== "object" || !Number.isFinite(Number(cue.distance))) {
    return `canlı ölçüm yok — ${suffix}`;
  }
  const unitText = unit === "m" ? "m" : "birim";
  const level = cue.level === "on" ? "üzerinde" : cue.level === "near" ? "yakın" : "uzak";
  return `canlı ${fmt1(cue.distance)} ${unitText} · bip ${Math.round(cue.intervalMs)} ms · ${Math.round(cue.freqHz)} Hz · bant ${level} · ${suffix}`;
}

/**
 * Oturum özeti (sahada okunacak kalibrasyon verisi).
 *
 * @param {{samples:number, minM:number|null, maxM:number|null, onHits:number}} summary
 * @param {{unit?:string|null}} [options]
 * @returns {string}
 */
export function proximitySessionText(summary, { unit = "m" } = {}) {
  const samples = Math.max(0, Math.floor(Number(summary?.samples) || 0));
  if (!samples) return "oturum ölçümü yok — kilitli obje bekleniyor";
  const unitText = unit === "m" ? " m" : " birim";
  const min = finite(summary?.minM);
  const max = finite(summary?.maxM);
  const onHits = Math.max(0, Math.floor(Number(summary?.onHits) || 0));
  const parts = [`oturum: ${samples} tur`];
  if (min !== null) parts.push(`en yakın ${fmt1(min)}${unitText}`);
  if (max !== null) parts.push(`en uzak ${fmt1(max)}${unitText}`);
  parts.push(`anons ${onHits} kez`);
  return parts.join(" · ");
}

/**
 * Oturum biriktirici — panel her turda `update` çağırır, "sıfırla" `reset`.
 *
 * @returns {{update:Function, reset:Function, summary:Function}}
 */
export function createProximitySession() {
  let samples = 0;
  let minM = null;
  let maxM = null;
  let onHits = 0;
  return {
    update(distanceM, { on = false } = {}) {
      const d = finite(distanceM);
      if (d === null || d < 0) return;
      samples += 1;
      minM = minM === null ? d : Math.min(minM, d);
      maxM = maxM === null ? d : Math.max(maxM, d);
      if (on === true) onHits += 1;
    },
    reset() {
      samples = 0;
      minM = null;
      maxM = null;
      onHits = 0;
    },
    summary() {
      return { samples, minM, maxM, onHits };
    },
  };
}
