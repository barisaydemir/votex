/**
 * csvDensityNorm.js — TESPİT SAYISINI yoğunluğa/geometriye duyarsız hale getirir.
 *
 * Neden: ölçüldü — CSV motorunun yapı sayısı, noktalar düzenli ızgaradayken 38,
 * aynı `Data` rastgele konumlara dağıtılınca 933 (24,6×). Yani ham sayı sinyalin
 * değil **örnekleme geometrisinin** fonksiyonu; iki taramayı "şu 38, şu 933" diye
 * karşılaştırmak anlamsız.
 *
 * Çözüm: ham sayı yerine **vekil (surrogate) dağılımına göre aşım** ölçülür. Aynı
 * koordinatlar korunur, yalnız değerler (`Data`) karıştırılır; K kez koşulup
 * ortalama/sapma çıkarılır. Bu dağılım "bu geometri sinyalsiz kaç yapı üretir"
 * sorusunun cevabıdır. Raporlanan metrik:
 *
 *   excess = real − mean(surrogate)     (fazla yapı sayısı)
 *   z      = (real − mean) / sd         (kaç sapma)
 *
 * `z` hem geometriden hem nokta sayısından bağımsızdır: düzensiz bulut çok yapı
 * üretse bile kendi vekil dağılımı da çok üretir, z ≈ 0 kalır; gerçek sinyal ise
 * vekilden ayrışır. Bu yüzden "hangi tarama daha çok yapı buldu" yerine "hangi
 * tarama şansın kaç sapma üstünde" karşılaştırılır.
 *
 * Sınır: `z` bir KALİTE/doğruluk ölçüsü DEĞİLDİR (etiket yok) — yalnız bulguların
 * sinyale mi geometriye mi bağlı olduğunu söyler. Vekil sayısı K küçükse sd
 * gürültülüdür; `MIN_SURROGATES` altında hüküm verilmez.
 */

/** Hüküm için asgari vekil koşum sayısı (sd bu sayının altında güvenilmez). */
export const MIN_SURROGATES = 3;

/** Yapı kovaları (motorun çıktısıyla aynı adlar). */
export const NORM_KINDS = Object.freeze(["chambers", "tunnels", "metals"]);

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const zeros = () => ({ chambers: 0, tunnels: 0, metals: 0 });

const sumOf = (totals) => NORM_KINDS.reduce((s, k) => s + num(totals?.[k]), 0);

/**
 * Gerçek koşumu vekil koşumlarla karşılaştırır.
 *
 * @param {{chambers?:number, tunnels?:number, metals?:number}|null} real
 * @param {Array<{chambers?:number, tunnels?:number, metals?:number}>} surrogates
 * @returns {{measured:boolean, reason:string, samples:number,
 *   real:object, mean:object, sd:object, excess:object, z:object,
 *   total:{real:number, mean:number, sd:number, excess:number, z:number|null}}}
 */
export function surrogateExcess(real, surrogates = []) {
  const list = (Array.isArray(surrogates) ? surrogates : []).filter(Boolean);
  const realTotals = {
    chambers: num(real?.chambers),
    tunnels: num(real?.tunnels),
    metals: num(real?.metals),
  };
  const out = {
    measured: false,
    reason: "",
    samples: list.length,
    real: realTotals,
    mean: zeros(),
    sd: zeros(),
    excess: zeros(),
    z: zeros(),
    total: { real: sumOf(realTotals), mean: 0, sd: 0, excess: 0, z: null },
  };
  if (list.length < MIN_SURROGATES) {
    return {
      ...out,
      reason: `vekil koşum yetersiz (${list.length} < ${MIN_SURROGATES}) — aşım ölçülmedi`,
    };
  }
  for (const kind of NORM_KINDS) {
    const values = list.map((t) => num(t?.[kind]));
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);
    out.mean[kind] = mean;
    out.sd[kind] = sd;
    out.excess[kind] = realTotals[kind] - mean;
    out.z[kind] = sd > 0 ? (realTotals[kind] - mean) / sd : null;
  }
  const realTotal = sumOf(realTotals);
  const totals = list.map((t) => sumOf(t));
  const meanTotal = totals.reduce((s, v) => s + v, 0) / totals.length;
  const sdTotal = Math.sqrt(totals.reduce((s, v) => s + (v - meanTotal) ** 2, 0) / totals.length);
  out.total = {
    real: realTotal,
    mean: meanTotal,
    sd: sdTotal,
    excess: realTotal - meanTotal,
    // sd = 0 → oran tanımsız; "sonsuz z" yazmak yanıltıcı olurdu.
    z: sdTotal > 0 ? (realTotal - meanTotal) / sdTotal : null,
  };
  return { ...out, measured: true };
}

/**
 * Sayıyı okunur metne çevirir (`z=4,2` / `z ölçülmedi`). Panel/rapor aynı biçimi
 * kullanır; ikinci bir yuvarlama kuralı yazma.
 */
export function zText(z) {
  if (z === null || z === undefined || !Number.isFinite(Number(z))) return "z ölçülmedi";
  const n = Number(z);
  const text = Math.abs(n) >= 10 ? String(Math.round(n)) : String(Math.round(n * 10) / 10);
  return `z ${text.replace(".", ",")}`;
}

/**
 * Deterministik karıştırma (sabit tohum) — vekil koşumlar tekrarlanabilir olsun.
 * `csvDatCompare`/`csvDensityNorm` testleri aynı tohumu kullanır.
 */
export function seededShuffle(values, seed = 20261029) {
  const out = Array.isArray(values) ? [...values] : [];
  let state = (Number(seed) || 0) >>> 0;
  for (let i = out.length - 1; i > 0; i -= 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const j = state % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
