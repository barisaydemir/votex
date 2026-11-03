/**
 * 3B haritanın yanındaki DERİNLİK CETVELİ — saf geometri.
 *
 * Operatör isteği: "3d haritanın yanı metre koyalım". Cetvel, sahnenin derinlik
 * aralığını **yüzeyden aşağıya** işaretler (0 = yüzey). Ölçü iddiası birim
 * kanıtına bağlıdır: birim bilinmiyorsa etiket "birim" yazar, "m" UYDURULMAZ
 * (`csvUnitSuffix` tek kaynak).
 *
 * Tik aralığı "güzel sayı" listesinden seçilir (0.5 · 1 · 2 · 5 · 10 …), böylece
 * okunabilir kalır ve cetvel kendi başına bir ölçüm üretmez — yalnız var olan
 * derinlik aralığını böler.
 */

/** Okunabilir tik adımları (ham birim). */
export const RULER_TICK_STEPS = [0.1, 0.2, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];

/** Hedef tik sayısı (etiketler üst üste binmesin). */
export const RULER_TARGET_TICKS = 5;

/**
 * Derinlik aralığı için tik adımı: hedef tik sayısına en yakın "güzel sayı".
 * @param {number} maxDepth - yüzeyden en derin nokta (ham birim, > 0)
 * @param {number} [target]
 * @returns {number|null} adım; geçersiz aralıkta null
 */
export function rulerStep(maxDepth, target = RULER_TARGET_TICKS) {
  const d = Number(maxDepth);
  if (!Number.isFinite(d) || d <= 0) return null;
  const want = d / Math.max(1, target);
  let best = RULER_TICK_STEPS[0];
  for (const step of RULER_TICK_STEPS) {
    if (step <= want) best = step;
  }
  // En yakın adım (alt/üst) — "küçük kalan" adım etiket kalabalığı yapar.
  const idx = RULER_TICK_STEPS.indexOf(best);
  const next = RULER_TICK_STEPS[idx + 1] ?? best;
  return (want - best) <= (next - want) ? best : next;
}

/**
 * Cetvel modeli: yüzey (0) → en derin nokta.
 *
 * @param {{yMin:number,yMax:number,unitSuffix?:string}} input
 *   yMin/yMax = verinin derinlik aralığı (ham birim; negatif = aşağı olabilir).
 * @param {{target?:number}} [opts]
 * @returns {{maxDepth:number|null, step:number|null, ticks:Array<{m:number,frac:number,label:string}>,
 *   unit:string, source:string, surfaceLabel:string}|null}
 */
export function depthRulerModel(input, opts = {}) {
  // null/boş "0" sayılmaz — eksik alan cetvel üretmez (uydurma derinlik yok).
  const num = (v) => (v === null || v === undefined || v === "" ? NaN : Number(v));
  const yMin = num(input?.yMin);
  const yMax = num(input?.yMax);
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) return null;
  const lo = Math.min(yMin, yMax);
  const hi = Math.max(yMin, yMax);
  // Derinlik = yüzeyden uzaklık: veri negatif eksende (y<0) ise |lo|, değilse hi.
  const maxDepth = lo < 0 ? -lo : hi;
  if (!(maxDepth > 0)) return null;
  const step = rulerStep(maxDepth, opts.target);
  // Birim eki tek biçimde: "m" ya da "birim" (baştaki boşluk kırpılır, etiket
  // `değer + boşluk + birim` olarak basılır).
  const unit = typeof input?.unitSuffix === "string" && input.unitSuffix.trim()
    ? input.unitSuffix.trim()
    : "birim";
  const ticks = [];
  // Yüzey her zaman yazılır; alt etiketler adım katları (en derin noktayı aşmaz
  // — cetvel veriden büyük bir derinlik iddia etmez).
  ticks.push({ m: 0, frac: 0, label: `0 ${unit}` });
  if (step) {
    for (let m = step; m <= maxDepth + 1e-9; m += step) {
      const rounded = Math.round(m * 1000) / 1000;
      ticks.push({ m: rounded, frac: Math.min(1, rounded / maxDepth), label: `${fmtTick(rounded)} ${unit}` });
    }
  }
  return {
    maxDepth,
    step,
    ticks,
    unit,
    source: lo < 0 ? "negatif eksen (y<0 = aşağı)" : "aralık (yMax = en derin)",
    surfaceLabel: `yüzey 0 ${unit}`,
  };
}

/** Tik etiketi: gereksiz sıfır yok (1 · 2.5 · 10.5). */
export function fmtTick(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return String(Math.round(n * 100) / 100);
}
