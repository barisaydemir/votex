/**
 * calibrationDrift.js — KALİBRASYON KAYMASI DENETİMİ (Fikir 10).
 *
 * Neden: `positionCalibration` 1 m kaydırma penceresinden bir kez ölçek yazıyor
 * ve `shared/positionCalibration.json`e yazılıyor; ama cihaz/sehpa sökülüp yeniden
 * kurulunca ölçek kayarsa bunu gösteren bir REFERANS ve ARTIK yoktu. Bu modül
 * referansı (önceki kabul edilen kalibrasyon) ve artığı (yeni ölçüm − referans)
 * TEK yerde hesaplar:
 *
 *   göreli kayma = (yeni birim/metre − referans birim/metre) / referans
 *
 * Kurallar:
 *  - Referans yoksa kayma HESAPLANMAZ (`no-reference`) — sıfır yazıp \"sabit\"
 *    deme; ilk kabul edilen ölçüm referans olarak saklanır.
 *  - Yeni ölçüm yoksa (`no-measurement`) veya kalibrasyon geçersizse kayma yok.
 *  - Sütun eşlemesi ya da eksen işareti değiştiyse ölçek KARŞILAŞTIRILAMAZ
 *    (`incompatible`): farklı sütunlar farklı sensörleri ölçer; işaret dönmesi
 *    kayma değil, eşleme hatasıdır.
 *  - Kayma eşiği `CALIBRATION_DRIFT_TOLERANCE` (göreli, 0–1). Eşik ALTI
 *    `stable`, eşik ÜSTÜ `drift`; iki eksenin EN BÜYÜĞÜ kararı verir.
 *
 * Sınır: eşik, sentetik bilinen kaydırmanın gürültü tekrarından ölçülen bir
 * tasarım payıdır; gerçek sahada tekrarlı operatör kalibrasyonu olmadığı için
 * saha kayma sıklığı bu modülle ölçülmez. Kalibrasyon ölçeği cihazın kendi
 * sayacındadır; \"cm/m\" iddiası yoktur.
 */

import { readPositionCalibration } from "../device/positionLocator.js";

/**
 * Göreli ölçek kayması eşiği.
 *
 * Sentetik bilinen kaydırma + gürültü tekrarında kabul edilen ölçeğin %95'i
 * bu eşiğin altında kalır (`scripts/calibrationDriftProbe.mjs`); gerçek saha
 * tekrarı olmadığı için bu bir tasarım payıdır, saha doğrulaması değildir.
 */
export const CALIBRATION_DRIFT_TOLERANCE = 0.05;

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const round = (value, digits = 2) => Number(value.toFixed(digits));

const pct = (value) => {
  const n = num(value);
  if (n === null) return "—";
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return `${sign}${String(round(Math.abs(n) * 100, 1)).replace(".", ",")}%`;
};

/**
 * Referans ve yeni kalibrasyonu karşılaştır.
 *
 * @param {{baseline?:object|null, measured?:object|null,
 *   tolerance?:number}} [input]
 *   `baseline`: önceki KABUL edilen kalibrasyon sözleşmesi
 *   (`calibrationFromMeasurement` çıktısı).
 *   `measured`: yeni kabul edilen kalibrasyon sözleşmesi.
 * @returns {{ok:boolean, code:string, reason:string, tolerance:number,
 *   drift:object|null}}
 */
export function auditCalibrationDrift({
  baseline = null,
  measured = null,
  tolerance = CALIBRATION_DRIFT_TOLERANCE,
} = {}) {
  const limit = (() => {
    const n = num(tolerance);
    return n !== null && n > 0 && n < 1 ? n : CALIBRATION_DRIFT_TOLERANCE;
  })();
  const base = readPositionCalibration(baseline);
  const current = readPositionCalibration(measured);
  const empty = { ok: false, tolerance: limit, drift: null };
  if (!base.ok) {
    return {
      ...empty,
      code: "no-reference",
      reason: "kalibrasyon kayması: referans yok — ilk kabul edilen ölçüm taban olur",
    };
  }
  if (!current.ok) {
    return {
      ...empty,
      code: "no-measurement",
      reason: `kalibrasyon kayması: yeni ölçüm yok — ${current.reason || "kalibrasyon geçmedi"}`,
    };
  }
  if (base.roles.x_pos !== current.roles.x_pos || base.roles.y_pos !== current.roles.y_pos) {
    return {
      ...empty,
      code: "incompatible",
      reason: "kalibrasyon kayması: karşılaştırılamaz — sütun eşlemesi değişti"
        + ` (X ${base.roles.x_pos}→${current.roles.x_pos} · Y ${base.roles.y_pos}→${current.roles.y_pos})`,
    };
  }
  if (base.sign.x !== current.sign.x || base.sign.y !== current.sign.y) {
    return {
      ...empty,
      code: "incompatible",
      reason: "kalibrasyon kayması: karşılaştırılamaz — eksen işareti döndü"
        + ` (X ${base.sign.x}→${current.sign.x} · Y ${base.sign.y}→${current.sign.y})`,
    };
  }
  const relative = (from, to) => {
    const a = num(from);
    const b = num(to);
    if (!(a > 0) || !(b > 0)) return null;
    return (b - a) / a;
  };
  const dx = relative(base.unitsPerMetre.x, current.unitsPerMetre.x);
  const dy = relative(base.unitsPerMetre.y, current.unitsPerMetre.y);
  if (dx === null || dy === null) {
    return {
      ...empty,
      code: "incompatible",
      reason: "kalibrasyon kayması: karşılaştırılamaz — ölçek okunamadı",
    };
  }
  const worstAxis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
  const worst = worstAxis === "x" ? dx : dy;
  const stable = Math.abs(worst) <= limit;
  return {
    ok: true,
    code: stable ? "stable" : "drift",
    reason: stable
      ? "kalibrasyon kayması: eşik altında — ölçek sabit"
      : "kalibrasyon kayması: eşik üstünde — ölçek kaydı",
    tolerance: limit,
    drift: {
      x: round(dx, 4),
      y: round(dy, 4),
      worst: round(worst, 4),
      worstAxis,
      stable,
      baseline: {
        x: base.unitsPerMetre.x,
        y: base.unitsPerMetre.y,
      },
      measured: {
        x: current.unitsPerMetre.x,
        y: current.unitsPerMetre.y,
      },
      roles: { ...base.roles },
    },
  };
}

/**
 * Kayma kararının okunur satırı (panel/rapor; ikinci hesap yok).
 *
 * @param {ReturnType<typeof auditCalibrationDrift>} audit
 * @returns {string}
 */
export function calibrationDriftText(audit) {
  if (!audit || typeof audit !== "object") {
    return "kalibrasyon kayması: ölçüm yok";
  }
  const limit = `%${String(round(audit.tolerance * 100, 1)).replace(".", ",")}`;
  if (audit.code === "no-reference") {
    return `${audit.reason} · eşik ${limit}`;
  }
  if (audit.code === "no-measurement" || audit.code === "incompatible") {
    return audit.reason || "kalibrasyon kayması: karşılaştırılamaz";
  }
  const drift = audit.drift;
  if (!drift) return "kalibrasyon kayması: ölçüm yok";
  const axes = `X ${pct(drift.x)} · Y ${pct(drift.y)}`;
  if (audit.code === "drift") {
    return `kalibrasyon kayması: KAYMA · ${axes} · eşik ${limit}`
      + ` (en büyük ${drift.worstAxis.toUpperCase()})`;
  }
  return `kalibrasyon kayması: sabit · ${axes} · eşik ${limit}`
    + ` (en büyük ${drift.worstAxis.toUpperCase()})`;
}
