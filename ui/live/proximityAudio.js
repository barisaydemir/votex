/**
 * proximityAudio.js — yaklaşma sesinin ÇIKIŞ katmanı (Web Audio + anons).
 *
 * Karar BURADA YOK: ne zaman bip/konuşma olacağı `live/targetProximity`te.
 * Bu modül yalnız sesi üretir ve testte enjekte edilebilir kalır:
 *
 *   proximityAudio.beep({ freqHz, volume })  → true/false (çalındı mı)
 *   proximityAudio.speak(text)               → true/false (anons başladı mı)
 *   proximityAudio.setVolume(0..1)
 *
 * Araç yoksa (başsız test, ses izni yok) sessizce `false` döner — panel
 * "ses çalındı" iddiası kurmaz.
 */

let audioCtx = null;
let volume = 0.35;

function context() {
  if (audioCtx) return audioCtx;
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (typeof Ctor !== "function") return null;
  try {
    audioCtx = new Ctor();
  } catch {
    audioCtx = null;
  }
  return audioCtx;
}

export const proximityAudio = {
  /** 0..1 arası ses seviyesi (kırpılır). */
  setVolume(value) {
    const n = Number(value);
    if (Number.isFinite(n)) volume = Math.min(1, Math.max(0, n));
    return volume;
  },

  /**
   * Kısa bip.
   * @param {{freqHz?:number, durationS?:number}} [input]
   * @returns {boolean}
   */
  beep({ freqHz = 880, durationS = 0.09 } = {}) {
    const ctx = context();
    if (!ctx) return false;
    try {
      if (ctx.state === "suspended") ctx.resume?.();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(Math.max(60, Number(freqHz) || 880), now);
      // Yumuşak zarf: tıklama sesi olmasın.
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.03, durationS));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + Math.max(0.03, durationS) + 0.02);
      return true;
    } catch {
      return false;
    }
  },

  /**
   * Türkçe anons ("obje üzerindesin").
   * @param {string} text
   * @returns {boolean}
   */
  speak(text) {
    if (typeof window === "undefined") return false;
    const synth = window.speechSynthesis;
    const Utterance = window.SpeechSynthesisUtterance;
    const body = typeof text === "string" ? text.trim() : "";
    if (!synth || typeof Utterance !== "function" || !body) return false;
    try {
      // Üst üste anons birikmesin: önceki konuşmayı kes.
      synth.cancel?.();
      const utterance = new Utterance(body);
      utterance.lang = "tr-TR";
      utterance.rate = 1;
      utterance.volume = Math.min(1, Math.max(0.1, volume + 0.3));
      synth.speak(utterance);
      return true;
    } catch {
      return false;
    }
  },

  /** Test/başsız ortam için sesi kapatır (sonraki `context()` yeniden kurar). */
  dispose() {
    try {
      audioCtx?.close?.();
    } catch {
      /* yok sayılır */
    }
    audioCtx = null;
  },
};
