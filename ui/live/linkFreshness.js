/**
 * linkFreshness.js — TAŞIMA-DUYARLI TAZELİK (saf + testli).
 *
 * Neden: CANLI 3D durum satırı analizin tazeliğini yalnız "kaç analiz turu"
 * üzerinden anlatıyordu. Cihaz linki koparsa ya da sessizleşirse yeni analiz
 * turu gelmez; satır son taze sonucu göstermeye devam eder ve operatör onu
 * "güncel" sanar. `deviceSession.health()` link sağlığını zaten ölçüyor
 * (`ui/device/linkHealth.js`: seviye + sessizlik + kapı); bu ayrı iş onu
 * TAZELİK gerekçesine bağlar.
 *
 * Kural: tazelik TAŞIMADAN türetilir — bağlı değilse "bağlantı koptu", bağlı
 * ama sessizse "cihaz sessiz (N sn)" → bayat; ikisi de değilse taze. Eşik
 * UYDURULMAZ: sessizlik kapısı link sağlığının kendi `gateMs`idir (yoksa
 * `LINK_SILENT_MS`). `link` verilmezse tazelik `null` — davranış DEĞİŞMEZ.
 */

import { LINK_HEALTH_LEVELS, LINK_SILENT_MS } from "../device/linkHealth.js";

/** Tazelik düzeyleri — panel sözcük yazmaz, bunları okur. */
export const LINK_FRESHNESS_LEVELS = Object.freeze({
  FRESH: "fresh",
  STALE: "stale",
  UNKNOWN: "unknown",
});

/** `Number(null) = 0` tuzağı kapalı: yokluk/bosluk ölçüm sayılmaz. */
function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function secondsText(ms) {
  const value = Math.max(0, Number(ms) || 0);
  if (value < 1000) return `${Math.round(value)} ms`;
  return `${(value / 1000).toFixed(1)} sn`;
}

/**
 * Link sağlığından tazelik hükmü.
 *
 * @param {{link?:{level?:string, silentMs?:number|null, gateMs?:number|null}|null}} [input]
 * @returns {{level:string, stale:boolean|null, reason:string,
 *   silentMs:number|null, gateMs:number|null}}
 */
export function linkFreshness({ link = null } = {}) {
  const level = String(link?.level || "").trim();
  if (!level) {
    return {
      level: LINK_FRESHNESS_LEVELS.UNKNOWN,
      stale: null,
      reason: "",
      silentMs: null,
      gateMs: null,
    };
  }
  const silentMs = finite(link?.silentMs) ?? 0;
  const gate = finite(link?.gateMs);
  const gateMs = gate !== null && gate > 0 ? gate : LINK_SILENT_MS;
  if (level === LINK_HEALTH_LEVELS.OFFLINE) {
    return {
      level: LINK_FRESHNESS_LEVELS.STALE,
      stale: true,
      reason: "bağlantı koptu",
      silentMs: 0,
      gateMs,
    };
  }
  if (level === LINK_HEALTH_LEVELS.SILENT || silentMs >= gateMs) {
    return {
      level: LINK_FRESHNESS_LEVELS.STALE,
      stale: true,
      reason: `cihaz sessiz (${secondsText(silentMs)})`,
      silentMs,
      gateMs,
    };
  }
  return {
    level: LINK_FRESHNESS_LEVELS.FRESH,
    stale: false,
    reason: "",
    silentMs,
    gateMs,
  };
}

/**
 * Tazelik metni — yalnız BAYAT iken doğar (taze/ölçülemezse boş dize).
 * Sözcük tek kaynak: burada; panel kendi cümlesini kurmaz.
 *
 * @param {{stale?:boolean|null, reason?:string}|null} freshness
 * @returns {string}
 */
export function linkFreshnessText(freshness) {
  if (!freshness || freshness.stale !== true) return "";
  const reason = String(freshness.reason || "").trim();
  return `bayat: ${reason || "bağlantı"}`;
}
