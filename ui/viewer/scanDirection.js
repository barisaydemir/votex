/**
 * scanDirection.js — ÇEKİM (tarama) YÖNÜ: ölçüm SIRASINDAN türetilen eksen.
 *
 * Operatör: "cihazın çekim yönü de olmalı ki anlamlı olsun." Isı haritası yalnız
 * renk lekeleri gösteriyordu; hangi yönde yürünerek ölçüldüğü yazmıyordu, yani
 * haritanın yönü okunamıyordu. Kayıtta YÖN (heading/yaw) kanalı YOK — cihaz
 * çerçevesi 14 bayttır ve eksen/anomali dışında yön taşımaz. Bu yüzden yön
 * UYDURULMAZ: satır SIRASININ geometrisinden ölçülür.
 *
 * Kural (tek):
 *  - Ardışık iki noktanın farkı bir ADIMDIR; adım uzunluğuyla ağırlıklı oy verir.
 *  - Yön ±180 belirsizdir (gidiş-dönüş taraması aynı hattır), bu yüzden EXEN
 *    hesaplanır: açı iki katlanıp toplanır, sonuç ikiye bölünür.
 *  - `share` = adımların ne kadarı bu eksende: yalnız uzunluk payı eşiği geçerse
 *    (`SCAN_DIR_MIN_SHARE`) eksen YAZILIR; geçmezse "kestirilemedi" denir ve
 *    sebep ölçülen sayıyla söylenir (dağınık sıra / çok kısa sıra).
 *
 * Çerçeve: haritanın kendi çerçevesi — 0° haritanın SAĞI (D), açı saat yönünde
 * artar (90° ekranın altı = K). Bu, `live/planCompass` cetveliyle ve haritanın
 * x→sağ / y→aşağı eşlemesiyle AYNI kuraldır; ikinci bir açı kuralı yazma.
 *
 * PUSULA İDDİASI YOK: bu eksen "ölçüm sırasına göre"dir, manyetik kuzeye göre
 * değil (cihaz manyetik kuzey ölçmez). Metin bunu her zaman yazar.
 */

/** Eksen iddiası için asgari adım sayısı. */
export const SCAN_DIR_MIN_STEPS = 8;

/** Adımların uzunluk payı asgarisi (bu eksende olması gereken). */
export const SCAN_DIR_MIN_SHARE = 0.6;

/** Eksen adları — 45°'lik kadranlar (0..180). */
export const SCAN_DIR_AXIS_LABELS = Object.freeze([
  { deg: 0, label: "D–B" },
  { deg: 45, label: "KD–GB" },
  { deg: 90, label: "K–G" },
  { deg: 135, label: "KB–GD" },
]);

const RAD = 180 / Math.PI;

/** Sayı okuma — `Number(null) = 0` TUZAĞI kapalı (ölçüm yoksa adım da yok). */
function num(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Eksen derecesini okunur ada çevir (en yakın 45° kadranı).
 * @param {number} deg 0..180
 */
export function scanAxisLabel(deg) {
  const d = Number(deg);
  if (!Number.isFinite(d)) return "";
  let best = SCAN_DIR_AXIS_LABELS[0];
  let bestDist = Infinity;
  for (const item of SCAN_DIR_AXIS_LABELS) {
    // 0° ile 180° aynı eksendir: farkı 180'e göre katla.
    const raw = Math.abs(((d - item.deg) % 180 + 180) % 180);
    const dist = Math.min(raw, 180 - raw);
    if (dist < bestDist) { bestDist = dist; best = item; }
  }
  return best.label;
}

/**
 * Ölçüm sırasından çekim eksenini çıkar.
 *
 * @param {Array<{x:number,y:number}>} points — CSV noktaları (satır sırası = ölçüm sırası)
 * @param {{minSteps?:number, minShare?:number}} [opts]
 * @returns {{ok:boolean, axisDeg:number|null, label:string, share:number,
 *   steps:number, totalLength:number, reason:string}}
 */
export function scanDirection(points, opts = {}) {
  const list = Array.isArray(points) ? points : [];
  const minSteps = Math.max(2, Math.floor(Number(opts.minSteps) || SCAN_DIR_MIN_STEPS));
  const minShare = Math.min(1, Math.max(0, Number(opts.minShare) || SCAN_DIR_MIN_SHARE));

  let steps = 0;
  let totalLength = 0;
  let c2 = 0;
  let s2 = 0;
  let prev = null;
  for (const p of list) {
    const x = num(p?.x);
    const y = num(p?.y);
    if (x === null || y === null) { prev = null; continue; }
    if (prev) {
      const dx = x - prev.x;
      const dy = y - prev.y;
      const len = Math.hypot(dx, dy);
      if (len > 0) {
        steps += 1;
        totalLength += len;
        // Açıyı İKİ KATLA: gidiş (+) ile dönüş (−) aynı eksene düşsün.
        const a2 = 2 * Math.atan2(dy, dx);
        c2 += len * Math.cos(a2);
        s2 += len * Math.sin(a2);
      }
    }
    prev = { x, y };
  }

  const base = { axisDeg: null, label: "", share: 0, steps, totalLength, reason: "" };
  if (steps < minSteps) {
    return { ...base, ok: false, reason: `ölçüm sırası çok kısa (${steps} adım < ${minSteps})` };
  }
  const share = totalLength > 0 ? Math.hypot(c2, s2) / totalLength : 0;
  if (!(share >= minShare)) {
    return {
      ...base,
      ok: false,
      share,
      reason: `adımlar tek eksende değil — uzunluk payı %${Math.round(share * 100)} < %${Math.round(minShare * 100)}`,
    };
  }
  // Eksen [0,180) aralığında. Yatay gidiş-dönüşte sinüs ~ -1e-16 kalır ve açı
  // 179,999… çıkar; 180 ile 0 AYNI eksendir, 0'a oturtulur (etiket ve sayı aynı
  // şeyi söylesin: "D–B 0°").
  let deg = (0.5 * Math.atan2(s2, c2) * RAD) % 180;
  if (deg < 0) deg += 180;
  if (deg > 179.999) deg = 0;
  return { ...base, ok: true, axisDeg: deg, label: scanAxisLabel(deg), share };
}

/**
 * Okunur tek satır — panel/rapor/harita aynı cümleyi yazar (tek kaynak).
 * @param {ReturnType<typeof scanDirection>} result
 */
export function formatScanDirectionNote(result) {
  if (!result?.ok) {
    const reason = String(result?.reason || "").trim();
    return `çekim yönü kestirilemedi${reason ? ` — ${reason}` : ""}`;
  }
  const deg = Number(result.axisDeg);
  const share = Math.round((Number(result.share) || 0) * 100);
  return `çekim yönü ${result.label} ekseni (${deg.toFixed(0)}° · ölçüm sırası · uzunluk payı %${share})`;
}
