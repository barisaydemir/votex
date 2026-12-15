/**
 * screenActionText.js — ORTAK EYLEM ÇUBUĞUNUN GÖRÜNÜR ONAY DİLİ.
 *
 * Üç ölçüm ekranı (CANLI 3D · 3D RADAR · KAYIT ANALİZİ) aynı dört eylemi
 * taşır; onay/gerekçe cümlesi de TEK yerde kurulur — ekran başına ikinci bir
 * biçim yazılmaz. Buradan kurulan eylem: **Sığdır**.
 *
 * Kural: başarı "Kadraj kuruldu" ile başlar ve ÖLÇÜLEN ayrıntıyı ekler
 * (`ölçülen 6.0×4.0 m` · `tepe derinlik 2.0 m` · `2 tespit` · `3.280 nokta`);
 * başarısızlık "Kadraj kurulmadı: <sebep>" der. Düğme hiçbir durumda sessiz
 * kalmaz, sebep UYDURULMAZ (sebep verilmezse "sebep okunamadı").
 *
 * `null` TUZAĞI: `Number(null) === 0`dır — ölçülmemiş bir alan "0.0 m" ya da
 * "0 tespit" diye basılmasın diye her alan ÖNCE null kontrolünden geçer.
 */

/**
 * @param {{ok?:boolean, reason?:string, extent?:{widthM?:number,lengthM?:number}|null,
 *   peakDepthM?:number|null, unit?:string, detections?:number|null,
 *   points?:number|null}} [result]
 * @returns {string} durum satırına yazılacak tek cümle
 */
export function fitStatusText({
  ok = false,
  reason = "",
  extent = null,
  peakDepthM = null,
  unit = "",
  detections = null,
  points = null,
} = {}) {
  if (ok !== true) return `Kadraj kurulmadı: ${String(reason || "").trim() || "sebep okunamadı"}`;
  const parts = ["Kadraj kuruldu"];
  // `?? NaN`: null/undefined alan NaN'a düşer (yukarıdaki tuzak) ve aşağıdaki
  // `Number.isFinite` kapısından geçemez — "0.0 m"/"0 tespit" yazılmaz.
  const widthM = Number(extent?.widthM ?? NaN);
  const lengthM = Number(extent?.lengthM ?? NaN);
  if (Number.isFinite(widthM) && Number.isFinite(lengthM)) {
    parts.push(`ölçülen ${widthM.toFixed(1)}×${lengthM.toFixed(1)} m`);
  }
  const peak = Number(peakDepthM ?? NaN);
  if (Number.isFinite(peak)) {
    parts.push(`tepe derinlik ${peak.toFixed(1)}${unit ? ` ${unit}` : ""}`);
  }
  const objects = Number(detections ?? NaN);
  if (Number.isFinite(objects)) parts.push(`${objects} tespit`);
  const dots = Number(points ?? NaN);
  if (Number.isFinite(dots)) parts.push(`${dots.toLocaleString("tr-TR")} nokta`);
  return parts.join(" · ");
}
