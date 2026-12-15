/**
 * tunnelWalls.js — TÜNEL İDDİASI İÇİN KARŞILIKLI İKİ DUVAR KANITI (saf).
 *
 * Neden: tünel sınıfı yalnız "uzun + ince düşük bölge" (oran ≥ 2,5 · alan ≥ 5)
 * olarak veriliyordu; betonarme binada derz/kolon/kiriş şeridi de bu banda
 * giriyor ve tünel çiziliyordu. Tünelin kanıtı duvardır: düşük koridorun İKİ
 * UZUN KENARINDA, karşılıklı, ölçülmüş yüksek-alan şeridi gerekir.
 *
 * EŞİK KURALI (0.4.848): tahmin edilmiş σ çarpanı YOK.
 *   - Arka plan gürültüsü ÖLÇÜLÜR: tüm hücrelerin medyanı (arka plan) ve
 *     medyan mutlak sapması (MAD = gürültü genişliği).
 *   - Duvar kapısı: İKİ yan bandın medyanı da `arka plan + gürültü`nün
 *     ÜSTÜNDE olmalı. Karşılaştırma gürültünün kendisiyle yapılır; çarpan yok.
 *   - Gürültü 0 ise (düz zemin) kapı `arka plan`ın üstüdür.
 *
 * SINIR: "duvar" burada manyetik yüksek şerittir; yapısal duvar kanıtı
 * değildir. Tek yüzeyli şerit (beton derzi) `ok:false` verir, çünkü karşı
 * kenarda destek yoktur.
 */

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const nz = (value) => (Number.isFinite(value) ? Number(value.toFixed(3)) : null);

/** z-skor — `structureTiers.zScoreOf` ile aynı tanım (döngüsel içe aktarma yok). */
function zScoreOf(value, stats) {
  const mean = Number(stats?.mean);
  const std = Number(stats?.std);
  if (!Number.isFinite(mean) || !(std > 0)) return 0;
  return (Number(value) - mean) / std;
}

/** Medyan (boş → null). */
function median(values) {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

/**
 * Kümenin kutu kenarlarını (normalize 0..1) tespit ölçüsünden kur.
 * Tespit `x/z` metre, `widthM/lengthM` metre; çerçeve metrajı verilir.
 */
export function clusterBoxOfDetection(detection, { widthM = null, lengthM = null } = {}) {
  const x = num(detection?.x);
  const z = num(detection?.z);
  const w = num(detection?.widthM);
  const l = num(detection?.lengthM);
  const W = num(widthM);
  const L = num(lengthM);
  if (x === null || z === null || w === null || l === null || !(W > 0) || !(L > 0)) return null;
  const cx = x / W + 0.5;
  const cz = z / L + 0.5;
  return {
    minX: cx - w / 2 / W,
    maxX: cx + w / 2 / W,
    minY: cz - l / 2 / L,
    maxY: cz + l / 2 / L,
  };
}

/**
 * Karşılıklı iki duvar ölçümü — eşik VERİDEN (arka plan + MAD gürültüsü).
 *
 * @param {Object} input
 * @param {Array} input.cells — `{gx, gy, magnetic}` hücreleri (ızgara)
 * @param {{minX:number,maxX:number,minY:number,maxY:number}} input.cluster — normalize kutu
 * @param {number} input.gridRes — ızgara çözünürlüğü (hücre)
 * @param {Object} input.stats — ızgara istatistiği (`computeGridStats`)
 * @param {number} [input.seedZ] — yüksek-alan oranı için analizdeki tohum (rapor)
 * @returns {{measured:boolean, ok:boolean, axis:"x"|"z"|null,
 *   sideA:number|null, sideB:number|null, coverage:number|null,
 *   background:number|null, noise:number|null,
 *   sideZA:number|null, sideZB:number|null, why:string}}
 */
export function opposingWalls({ cells = [], cluster = null, gridRes = 0, stats = null, seedZ = 1.75 } = {}) {
  const none = (why) => ({
    measured: false,
    ok: false,
    axis: null,
    sideA: null,
    sideB: null,
    coverage: null,
    background: null,
    noise: null,
    sideZA: null,
    sideZB: null,
    why,
  });
  const res = Math.max(0, Math.floor(Number(gridRes) || 0));
  const list = Array.isArray(cells) ? cells : [];
  if (!res || !list.length || !cluster) return none("ızgara/kutu okunamadı — duvar ölçülmedi");
  if (!stats || !Number.isFinite(Number(stats.mean))) {
    return none("ızgara istatistiği okunamadı — duvar ölçülmedi");
  }
  const gate = Number(seedZ);
  const value = new Map();
  for (const cell of list) {
    const gx = Math.floor(Number(cell?.gx));
    const gy = Math.floor(Number(cell?.gy));
    const magnetic = num(cell?.magnetic ?? cell?.nT);
    if (!Number.isFinite(gx) || !Number.isFinite(gy) || magnetic === null) continue;
    value.set(`${gx},${gy}`, magnetic);
  }
  const spanX = Number(cluster.maxX) - Number(cluster.minX);
  const spanY = Number(cluster.maxY) - Number(cluster.minY);
  const axis = spanX >= spanY ? "x" : "z";
  const longFrom = axis === "x" ? Math.floor(Number(cluster.minX) * res) : Math.floor(Number(cluster.minY) * res);
  const longTo = axis === "x" ? Math.ceil(Number(cluster.maxX) * res) : Math.ceil(Number(cluster.maxY) * res);
  // Yan bantlar: kısa eksende kutunun hemen dışındaki iki kenar (1 hücre).
  const shortMin = axis === "x" ? Math.floor(Number(cluster.minY) * res) : Math.floor(Number(cluster.minX) * res);
  const shortMax = axis === "x" ? Math.ceil(Number(cluster.maxY) * res) : Math.ceil(Number(cluster.maxX) * res);
  const bandValues = (edge) => {
    const out = [];
    let seen = 0;
    let hit = 0;
    for (let k = longFrom; k <= longTo; k += 1) {
      const gx = axis === "x" ? k : edge - 1;
      const gy = axis === "x" ? edge - 1 : k;
      const magnetic = value.get(`${gx},${gy}`);
      if (magnetic === undefined) continue;
      seen += 1;
      out.push(magnetic);
      if (zScoreOf(magnetic, stats) >= gate) hit += 1;
    }
    return { seen, hit, values: out };
  };
  const a = bandValues(shortMin);
  const b = bandValues(shortMax + 1);
  const sideA = a.seen ? a.hit / a.seen : null;
  const sideB = b.seen ? b.hit / b.seen : null;
  if (sideA === null || sideB === null) {
    return {
      ...none("koridorun iki yanı ızgarada tam okunamadı — duvar çifti ölçülmedi"),
      axis,
      sideA: nz(sideA),
      sideB: nz(sideB),
    };
  }
  // ARKA PLAN + GÜRÜLTÜ: tüm hücrelerin medyanı ve medyan mutlak sapması.
  const all = [...value.values()];
  const background = median(all);
  const noise = background === null
    ? null
    : median(all.map((v) => Math.abs(v - background)));
  const sideMedA = median(a.values);
  const sideMedB = median(b.values);
  const std = Number(stats.std);
  const sideZA = sideMedA === null || background === null || !(std > 0) ? null : (sideMedA - background) / std;
  const sideZB = sideMedB === null || background === null || !(std > 0) ? null : (sideMedB - background) / std;
  const floor = background === null ? null : background + (noise ?? 0);
  const aboveA = sideMedA !== null && floor !== null && sideMedA > floor;
  const aboveB = sideMedB !== null && floor !== null && sideMedB > floor;
  const ok = aboveA && aboveB;
  const single = !ok && (aboveA || aboveB);
  const fmt = (v) => (v === null ? "—" : `${v.toFixed(1)}`);
  return {
    measured: true,
    ok,
    axis,
    sideA: nz(sideA),
    sideB: nz(sideB),
    coverage: nz(Math.min(sideA, sideB)),
    background: nz(background),
    noise: nz(noise),
    sideZA: nz(sideZA),
    sideZB: nz(sideZB),
    why: ok
      ? `karşılıklı iki duvar: yan medyan ${fmt(sideMedA)} / ${fmt(sideMedB)} > arka plan+gürültü ${fmt(floor)}`
      : single
        ? `tek yüzeyli şerit: yalnız bir yanda duvar var (${fmt(sideMedA)} / ${fmt(sideMedB)} · eşik ${fmt(floor)}) — tünel değil`
        : `karşılıklı duvar yok (yan medyan ${fmt(sideMedA)} / ${fmt(sideMedB)} · eşik ${fmt(floor)}) — tünel değil`,
  };
}

/**
 * TURUN DERİNLİK DAĞILIMI — referans ÖLÇÜLEN yüzeyden gelir.
 *
 * Derinlik ızgarasının (her taranan hücrenin model derinliği) medyanı. Medyan
 * ADAYLARDAN değil, turun tamamından okunur: tek aday kendi referansını
 * üretmez (eskiden tek düşük aday kendi derinliğine eşit olduğu için kapıdan
 * HER ZAMAN geçiyordu). Geçersiz/sıfır derinlik sayılmaz.
 *
 * SINIR: derinlik cihazın z ekseni değil, `depthAnalysis` modelinin tahminidir;
 * bu yüzden "ölçülen derinlik" değil "turun derinlik dağılımı" denir.
 *
 * @param {Array<{depth?:number}>} depthGrid
 * @returns {number|null} medyan (m) — dağılım yoksa null
 */
export function surfaceDepthReference(depthGrid = []) {
  const values = (Array.isArray(depthGrid) ? depthGrid : [])
    .map((cell) => num(cell?.depth))
    .filter((value) => value !== null && value > 0)
    .sort((a, b) => a - b);
  if (!values.length) return null;
  const mid = Math.floor(values.length / 2);
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
}

/**
 * Derinlik kapısı — MUTLAK metre eşiği YOK.
 *
 * Referans `surfaceDepthReference`tir: turun derinlik dağılımının medyanı.
 * "Sığ" görecelidir ve veriden gelir; tahmini metre sınırı yazılmaz. Tek
 * adaylı turda bile referans yüzeyden okunur, aday kendisiyle karşılaştırılmaz.
 * Derinlik ölçülmemişse iddia edilmez.
 *
 * @param {{depth?:number|null, depthKnown?:boolean, referenceDepthM?:number|null}} [input]
 */
export function tunnelDepthGate({ depth = null, depthKnown = false, referenceDepthM = null } = {}) {
  const d = num(depth);
  const ref = num(referenceDepthM);
  if (depthKnown !== true || d === null || !(d > 0)) {
    return { ok: false, measured: false, depthM: null, referenceM: ref, why: "derinlik ölçülmedi — tünel iddia edilmez" };
  }
  if (ref === null) {
    return {
      ok: true,
      measured: true,
      depthM: nz(d),
      referenceM: null,
      why: `derinlik ${d.toFixed(2)} ölçüldü · tur derinlik dağılımı yok (karşılaştırma uydurulmaz)`,
    };
  }
  const ok = d >= ref;
  return {
    ok,
    measured: true,
    depthM: nz(d),
    referenceM: nz(ref),
    why: ok
      ? `derinlik ${d.toFixed(2)} ≥ tur derinlik dağılımı medyanı ${ref.toFixed(2)}`
      : `sığ şerit: derinlik ${d.toFixed(2)} < tur derinlik dağılımı medyanı ${ref.toFixed(2)} — tünel değil`,
  };
}
