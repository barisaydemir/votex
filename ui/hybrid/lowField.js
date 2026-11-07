/**
 * lowField.js — ÖLÇÜLEN DÜŞÜK ALAN (boşluk adayı alanı) — saf, DOM'suz, testli.
 *
 * Neden ayrı: CANLI 3D'de düşük bölgeler bugüne kadar YALNIZ nesne iddiası
 * olarak görünüyordu (`structureTiers` → küme → `VOID_MIN_SPAN_M` 0,5 m kapısı).
 * Ölçüldü (8 gerçek kayıt, bkz. `reports/canli-bosluk/latest.md`): düşük hücreler
 * VAR ama kompakt değil — z ≤ −1,75'te 60 hücrenin sınır kutusu 6,32 × 9,02 m,
 * 2 hücreninki 5,66 × 8,24 m; yani haritanın her yanında tek tük düşük hücre
 * var. Bu hücreler iddia eşiğini (bitişiklik + 0,5 m) geçmediği için ekranda
 * hiç görünmüyordu.
 *
 * Bu modül o boşluğu kapatır: alanı **iddia üretmeden** ölçer ve yüzey onu
 * mavi tarar. Karar kuralı YENİ DEĞİLDİR — düşük tohumlamasının ölçeği aynı
 * kaynaktan gelir (`structureTiers.robustGridStats`: medyan + 1,4826·MAD) ve
 * `seedZ` varsayılanı aynı sayıdır (1,75). İkinci bir eşik/ölçek yazma:
 * buradaki sayı "hangi hücreler düşük" sorusunu yanıtlar, "boşluk var"
 * iddiasını `structureTiers` verir.
 *
 * SINIR (dürüstçe): bu bir ALAN görünümüdür, nesne değil. Listeye satır
 * yazmaz, 3B gövde kurmaz; mavi yalnız "bu hücre ölçülen düşük alanın
 * içinde" demektir. Operatör isteği (0.4.407): "simetrik olanları anlık
 * çizmek gerekli" — hücre geldiği anda rengi belirlenir, küme beklenmez.
 */

import { robustGridStats } from "./structureTiers.js";

/** Düşük alan eşiği (σ) — düşük tohumlamasının varsayılanıyla AYNI sayı. */
export const LOW_FIELD_K = 1.75;

/**
 * Düşük alanın rengi: operatörün istediği MAVİ.
 *
 * Manyetik rampa negatif tarafta `(0.2, 0.2·|t|, 0.8+0.2·|t|)` üretir — yani
 * zaten mavi, ama G kanalı hiç 0.2'yi geçmez ve harita bütünüyle mavi-mor
 * görünür (ölçüldü: bu yüzden "boşluk çizmiyor" okunuyordu). Bu ton G = 0.48
 * ile rampanın üretemediği bir azur mavisidir; aynı zamanda 3B boşluk
 * gövdelerinin mavisiyle (`STRUCTURE_COLORS.void`) aynı ailede kalır.
 */
export const LOW_FIELD_RGB = Object.freeze([0x2f / 255, 0x7b / 255, 0xff / 255]);

/** Hücrenin manyetik değeri (nT) — `magnetic` ya da `nT`. */
function cellValue(cell) {
  const value = Number(cell?.magnetic ?? cell?.nT);
  return Number.isFinite(value) ? value : null;
}

/**
 * Düşük alanı ölç: eşik (nT), medyan, sağlam σ ve eşiğin altındaki hücreler.
 *
 * Eşik = medyan − k·σ (sağlam ölçek). Ölçek SIFIRSA (veri gerçekten sabit,
 * ör. nicemlenmiş tek değer) eşik ÜRETİLMEZ: `measured:false` döner ve yüzey
 * mavi taranmaz — "hepsi düşük" gibi uydurma bir görünüm çizilmez.
 *
 * @param {Array} cells — `buildDataGrid` hücreleri (`magnetic`/`nT`)
 * @param {{k?:number}} [options]
 * @returns {{measured:boolean, cells:number, total:number, share:number|null,
 *   threshold:number|null, median:number|null, sigma:number|null, k:number}}
 *   `cells` = eşiğin ALTINDAKİ hücre sayısı (mavi taranacak olan)
 */
export function lowFieldSummary(cells = [], { k = LOW_FIELD_K } = {}) {
  const list = (Array.isArray(cells) ? cells : []).filter((cell) => cellValue(cell) !== null);
  const factor = Number.isFinite(Number(k)) && Number(k) > 0 ? Number(k) : LOW_FIELD_K;
  const base = {
    measured: false,
    cells: 0,
    total: list.length,
    share: null,
    threshold: null,
    median: null,
    sigma: null,
    k: factor,
  };
  if (list.length === 0) return base;
  // Ölçek `robustGridStats`ten gelir; o yalnız `magnetic` okur, bu yüzden liste
  // TEK biçime çevrilir (`nT` taşıyan hücre 0 diye ölçeğe girmemeli).
  const stats = robustGridStats(list.map((cell) => ({ magnetic: cellValue(cell) })));
  const sigma = Number(stats.sigma);
  const median = Number(stats.center);
  if (!(sigma > 0)) return { ...base, median: Number.isFinite(median) ? median : null };
  const threshold = median - factor * sigma;
  let low = 0;
  for (const cell of list) if (cellValue(cell) <= threshold) low += 1;
  return {
    measured: true,
    cells: low,
    total: list.length,
    share: list.length > 0 ? low / list.length : null,
    threshold,
    median,
    sigma,
    k: factor,
  };
}

/**
 * Hücre bu alanın içinde mi? Eşik ölçülmediyse (`null`) **false**: mavi
 * boyanacak hücre yok — `Number(null) === 0` tuzağıyla "hepsi eşiğin altında"
 * denmez.
 *
 * @param {number} value — nT
 * @param {number|null} threshold — `lowFieldSummary.threshold`
 */
export function isLowFieldValue(value, threshold) {
  if (threshold === null || threshold === undefined) return false;
  const t = Number(threshold);
  const v = Number(value);
  return Number.isFinite(t) && Number.isFinite(v) && v <= t;
}
