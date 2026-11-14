/**
 * scanPlan.js — TARAMA GEÇİŞ PLANI (operatör BEYANI; ölçüm değil).
 *
 * Neden: yön (yaw) bu cihazda ölçülemiyor (`heading` DC/SD 0,029–0,14 < 3) ve
 * dönüşün akıştaki imzası da güvenilir değil (P0, `reports/tarama/p0-donus-olcumu.md`:
 * |B| çukuru ile eğim sıçraması aynı satırda anlaşmıyor). Bu yüzden "iki yönlü
 * tarama" ancak operatörün GEÇİŞ BEYANI ile kurulabilir: her geçiş bir kez
 * kapatılır, o geçişte kaç ölçüm alındığı ve operatörün seçtiği yön/seviye
 * yazılır. Beyan ölçüm gibi sunulmaz — `PASS_DIRECTION_NOTE` her metne girer.
 *
 * Sınırlar (kodda varsayılmaz, metinde yazılır):
 *  - `direction` YALNIZ beyandır; pusula/konum iddiası yoktur.
 *  - `depthLevel` operatörün seviyesidir; tespit derinliği ölçülmüş ayrı bir
 *    sayıdır (`depthKnown`) ve ikisi aynı cümlede karıştırılmaz.
 *  - Ölçüm sayısı (kapanışta okunan nokta sayısı) ÖLÇÜLEN sayıdır — geçiş
 *    aralığı bu sayıyla yazılır (`fromCount`–`toCount`).
 *
 * Karar/hesap BURADA; panel yalnız bağlar (ikinci bir geçiş kuralı yazma).
 */

/** Beyan edilebilir yönler — sözlük TEK yerde. */
export const PASS_DIRECTIONS = Object.freeze([
  { id: "+x", label: "+X" },
  { id: "-x", label: "−X" },
  { id: "+y", label: "+Y" },
  { id: "-y", label: "−Y" },
]);

/** Derinlik seviyesi üst sınırı (beyan listesi; ölçüm değil). */
export const PASS_DEPTH_LEVELS = Object.freeze([1, 2, 3, 4, 5]);

/** Her geçiş metnine giren kaynak cümlesi. */
export const PASS_DIRECTION_NOTE = "yön: operatör beyanı";

/** Boş plan (ilk açılış / sıfırlama). */
export function createScanPlan() {
  return { passes: [], count: 0 };
}

/** Yön kimliğini doğrula: tanınmayan değer `null` (uydurma yön yok). */
export function passDirection(value) {
  const key = String(value ?? "").trim().toLowerCase();
  return PASS_DIRECTIONS.some((dir) => dir.id === key) ? key : null;
}

/** Yön etiketi; beyan yoksa bunu söyler. */
export function passDirectionLabel(value) {
  const key = passDirection(value);
  return key ? PASS_DIRECTIONS.find((dir) => dir.id === key).label : "beyan yok";
}

/** Seviye: pozitif tam sayı ve listede; aksi hâlde `null`. */
export function passDepthLevel(value) {
  if (value === null || value === undefined || value === "") return null;
  const level = Number(value);
  return Number.isInteger(level) && PASS_DEPTH_LEVELS.includes(level) ? level : null;
}

/**
 * Geçişi kapat (beyan): yeni plan + yazılan geçiş.
 *
 * Boş geçiş (yeni ölçüm yok) YAZILMAZ: aynı sayıyla üst üste basmak planı
 * şişirir ve "geçiş 40" gibi bir sayı ölçümle bağını koparır.
 *
 * @param {object} plan — `createScanPlan` biçimi
 * @param {{atCount?:number, direction?:string|null, depthLevel?:number|null}} [input]
 * @returns {{plan:object, pass:object|null, reason:string|null}}
 */
export function declareScanPass(plan, {
  atCount = 0,
  direction = null,
  depthLevel = null,
} = {}) {
  const current = plan && Array.isArray(plan.passes) ? plan : createScanPlan();
  const last = current.passes[current.passes.length - 1] || null;
  const fromCount = last ? Number(last.toCount) || 0 : 0;
  const raw = Number(atCount);
  const toCount = Number.isFinite(raw) && raw >= fromCount ? Math.floor(raw) : fromCount;
  if (toCount <= fromCount) {
    return { plan: current, pass: null, reason: "geçişte yeni ölçüm yok" };
  }
  const pass = {
    index: current.passes.length + 1,
    fromCount,
    toCount,
    direction: passDirection(direction),
    depthLevel: passDepthLevel(depthLevel),
    // Kaç ölçüm: ÖLÇÜLEN sayı (beyan değil).
    measured: toCount - fromCount,
  };
  return {
    plan: { passes: [...current.passes, pass], count: toCount },
    pass,
    reason: null,
  };
}

/** Son geçiş (yoksa `null`). */
export function currentScanPass(plan) {
  const passes = Array.isArray(plan?.passes) ? plan.passes : [];
  return passes.length ? passes[passes.length - 1] : null;
}

/** Sıfırla (yeni oturum / temizle). */
export function resetScanPlan() {
  return createScanPlan();
}

/** Tek geçişin kısa satırı: aralık + yön + seviye (hepsi kaynağıyla). */
export function scanPassText(pass) {
  if (!pass) return "";
  const range = `${pass.fromCount + 1}–${pass.toCount}`;
  const depth = pass.depthLevel === null || pass.depthLevel === undefined
    ? "seviye beyan yok"
    : `operatör seviyesi ${pass.depthLevel} (beyan)`;
  return `geçiş ${pass.index} · ${pass.measured} ölçüm (${range}) · ${passDirectionLabel(pass.direction)} (beyan) · ${depth}`;
}

/**
 * Planın durum satırı. Geçiş yoksa sebebi + düğmeyi söyler (sessiz boş satır yok).
 * @param {object} plan
 * @param {{atCount?:number}} [input] — o anki ölçüm sayısı (bir sonraki geçişin başı)
 */
export function scanPlanText(plan, { atCount = null } = {}) {
  const passes = Array.isArray(plan?.passes) ? plan.passes : [];
  if (!passes.length) {
    return `geçiş beyanı yok — ölçüm aldıkça «Geçiş bitti» ile kapat · ${PASS_DIRECTION_NOTE}`;
  }
  const last = passes[passes.length - 1];
  const pending = Number.isFinite(Number(atCount)) && Number(atCount) > Number(last.toCount)
    ? ` · açık geçişte ${Math.floor(Number(atCount)) - Number(last.toCount)} ölçüm`
    : " · açık geçişte yeni ölçüm yok";
  return `${scanPassText(last)}${pending} · ${passes.length} geçiş beyan edildi · ${PASS_DIRECTION_NOTE}`;
}

/**
 * Seviye ile ÖLÇÜLMÜŞ derinliği aynı satırda ayırır (karıştırma yasağı).
 *
 * @param {object|null} pass
 * @param {{measuredDepth?:number|null, depthKnown?:boolean}} [detection]
 */
export function passDepthText(pass, detection = null) {
  const declared = pass?.depthLevel === null || pass?.depthLevel === undefined
    ? "operatör seviyesi: beyan yok"
    : `operatör seviyesi ${pass.depthLevel} (beyan)`;
  const depth = Number(detection?.measuredDepth);
  const known = detection?.depthKnown === true && Number.isFinite(depth);
  return known ? `${declared} · tespit derinliği ${depth} m (ölçülmüş)` : `${declared} · tespit derinliği ölçülmedi`;
}
