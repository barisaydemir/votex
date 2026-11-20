/**
 * liveDepthScale.js — CANLI 3D odak uçuşunun DERİNLİK ÖLÇEĞİ modeli (saf, DOM'suz).
 *
 * Neden ayrı modül: `liveFocusCamera` geniş bir derinlik aralığını KADRAJA
 * sığdırır, ama tek kamera tek yükseklikten bakar — gövde başına ayrı hiza
 * kurulamaz. Ekranda kalan soru "hangisi hangi derinlikte?" olur; bu modül o
 * sorunun ÖLÇEK modelini üretir (bant sınırları + gövde başına çentik).
 *
 * Kamera kararı BURADA YENİDEN HESAPLANMAZ: `focusCameraForDepths`in
 * `min/max/mid/spanM` çıktısı olduğu gibi taşınır (ikinci bir derinlik kuralı
 * yok). Derinlikler çizim düzlemine göre pozitiftir; BİRİMİ kaynaktan gelir
 * ("m" yalnız konum metre ise, adım ızgarasında "birim") — bu modül yalnız
 * sayı/aralık üretir, birim sözcüğünü `depthDisplay` yazar.
 *
 * Sözleşme:
 *   - Ölçüm yoksa ya da seçim TEK derinlikteyse ölçek GÖSTERİLMEZ
 *     (`visible:false`) — sıfır yükseklikte bant uydurulmaz.
 *   - Çentikler 1 cm içinde aynı derinlik sayılır (kayıt çözünürlüğü) ve artan
 *     sıradadır; çentik sayısı = kaç AYRI derinlikte gövde var.
 *   - Çentik yazısı çakışmasın diye yalnız AZ sayıda çentikte, aralarında
 *     yeterli aralık varsa ve UÇ değer değilse yazılır (`DEPTH_TICK_LABEL_*`);
 *     aralığın uçları bandın kendi yazısındadır — aynı sayı iki yerde basılmaz.
 *   - ÇOK çentik dar bantta üst üste biner; çizimde ayrı okunacak kümeler
 *     `clusterDepthTicks` ile üretilir (ölçülen derinlik sırası korunur, küme
 *     etiketi kaç AYRI derinliğin birleştiğini söyler). Gruplama PİKSEL
 *     ölçüsüne bağlıdır: çubuk yüksekliği/aralık okunamazsa çentikler kendi
 *     başına kalır (kanıt yoksa gruplama yok).
 */

/** Bu aralıktan yakın derinlikler TEK çentik sayılır (m). */
export const DEPTH_TICK_MERGE_M = 0.01;

/** Çentik yazısı en fazla bu kadar ayrı derinlikte basılır. */
export const DEPTH_TICK_LABEL_MAX = 4;

/** İki çentik yazısı arasında en az bu kadar pay olmalı (aralığın oranı). */
export const DEPTH_TICK_LABEL_GAP_SHARE = 0.06;

/**
 * Küme çizim aralığı: dar bantta çentikler bu px genişliğindeki yuvarlara
 * toplanır — küme etiketi (×N) ancak bu kadarında okunur.
 */
export const DEPTH_CLUSTER_MIN_PX = 16;

/** İki küme etiketi birbirine bu kadar yakınsa yazılar biner: kümeler birleşir. */
export const DEPTH_CLUSTER_LABEL_PX = 12;

/** Ölçeğin gizli hâli — biçim her durumda aynıdır (panel/HUD dallanmaz). */
const HIDDEN = Object.freeze({
  visible: false,
  min: null,
  max: null,
  mid: null,
  spanM: 0,
  ticks: Object.freeze([]),
  tickBodies: Object.freeze([]),
  tickLabels: Object.freeze([]),
});

/**
 * DERİNLİK CETVELİNİN 1 m KESİTİ (operatör isteği, 0.4.401).
 *
 * Cetvel bugüne kadar menzili 4–12 eşit parçaya bölüyordu; operatör "1 metre
 * kesitli" istedi, yani her metrede çentik + sayı. Çok büyük menzilde (500 m)
 * 500 yazı okunamaz olurdu, bu yüzden adım ÖLÇÜLEN menzilden seçilir ve çentik
 * sayısı `maxTicks`i aşmaz (1 · 2 · 5 · 10 · 20 · 50 · 100 m). Sayı yine
 * menzilden gelir — uydurma derinlik yok.
 */
export const DEPTH_RAIL_STEP_M = 1;

/** Cetvelde en fazla kaç aralık çizilir (100 → 1 m'de 100 m menzile kadar). */
export const DEPTH_RAIL_MAX_TICKS = 100;

/** Kalın (major) çentik aralığı: her 5 m. */
export const DEPTH_RAIL_MAJOR_M = 5;

/**
 * Cetvel çentikleri — 1 m kesit, 5 m'de major.
 *
 * @param {number} rangeM — ölçülen derinlik menzili (m)
 * @param {{maxTicks?:number, majorM?:number}} [options]
 * @returns {{stepM:number, rangeM:number,
 *   ticks:Array<{valueM:number, major:boolean}>}} boş menzilde `ticks:[]`
 */
export function depthRailTicks(rangeM, {
  maxTicks = DEPTH_RAIL_MAX_TICKS,
  majorM = DEPTH_RAIL_MAJOR_M,
} = {}) {
  const range = Number(rangeM);
  if (!Number.isFinite(range) || !(range > 0)) return { stepM: DEPTH_RAIL_STEP_M, rangeM: 0, ticks: [] };
  const limit = Math.max(1, Math.floor(Number(maxTicks) || DEPTH_RAIL_MAX_TICKS));
  const major = Number(majorM) > 0 ? Number(majorM) : DEPTH_RAIL_MAJOR_M;
  let stepM = DEPTH_RAIL_STEP_M;
  for (const candidate of [1, 2, 5, 10, 20, 50, 100]) {
    stepM = candidate;
    if (range / candidate <= limit) break;
  }
  const ticks = [];
  for (let value = 0; value <= range + 1e-9; value += stepM) {
    // Kayan nokta artığı major eşleşmesini kaçırmasın (5,000000001).
    const valueM = Number(value.toFixed(3));
    const majorHit = Math.abs(valueM - Math.round(valueM / major) * major) < 1e-9;
    ticks.push({ valueM, major: valueM > 0 && majorHit });
  }
  return { stepM, rangeM: range, ticks };
}

/**
 * Seçimin derinlik ölçeği.
 *
 * @param {{min?:number|null, max?:number|null, mid?:number|null, spanM?:number}} [focus]
 *   `liveFocusCamera.focusCameraForDepths`in çıktısı (kamera kararı)
 * @param {number[]} [depths] — seçilen satırların ÖLÇÜLEN derinlikleri (m)
 * @returns {{visible:boolean, min:number|null, max:number|null, mid:number|null,
 *   spanM:number, ticks:number[], tickBodies:number[], tickLabels:number[]}}
 *   `ticks` = gövde başına ayrı derinlikler (artan), `tickBodies` = o çentiğe
 *   düşen GÖVDE sayısı (`ticks` ile aynı uzunlukta), `tickLabels` = yazı
 *   basılacak olanlar
 */
export function depthScaleForFocus(focus = null, depths = []) {
  // `Number(null) === 0` tuzağı: yokluk "yüzeyde" sanılmasın (kamera kuralıyla
  // aynı kapı) — ölçülmemiş derinlik çentik üretmez.
  const known = (Array.isArray(depths) ? depths : [])
    .filter((depth) => depth !== null && depth !== undefined && depth !== "")
    .map((depth) => Number(depth))
    .filter((depth) => Number.isFinite(depth) && depth >= 0)
    .sort((a, b) => a - b);
  if (known.length < 2) return HIDDEN;

  // Sınırlar KAMERA kararından okunur; yoksa ölçülen diziden (tek kaynak:
  // iki yerde ayrı min/max kuralı yazma).
  const min = numOr(focus?.min, known[0]);
  const max = numOr(focus?.max, known[known.length - 1]);
  const mid = numOr(focus?.mid, (min + max) / 2);
  const spanM = numOr(focus?.spanM, max - min);
  if (!(spanM > 0)) return HIDDEN;

  const ticks = [];
  const tickBodies = [];
  for (const depth of known) {
    const last = ticks[ticks.length - 1];
    if (last === undefined || depth - last > DEPTH_TICK_MERGE_M) {
      ticks.push(depth);
      tickBodies.push(1);
      continue;
    }
    // 1 cm içindeki gövde ayrı çentik açmaz ama SAYISI kaybolmaz: ölçek
    // etiketi "kaç gövde" sorusunu da cevaplar.
    tickBodies[tickBodies.length - 1] += 1;
  }
  // 1 cm içinde kalan iki gövde: ayrı derinlik yok → bant da yok.
  if (ticks.length < 2) return HIDDEN;

  return {
    visible: true,
    min,
    max,
    mid,
    spanM,
    ticks,
    tickBodies,
    tickLabels: tickLabelsFor(ticks, spanM),
  };
}

/**
 * Çentikleri ÇİZİMDE ayrı okunacak kümeler hâline getir.
 *
 * Neden: 15 ayrı derinlik 45 px'lik banda sığınca çentikler 0,9 px arayla üst
 * üste biniyor ve "hangisi hangi gövde" okunmuyor (ölçüldü). Gruplama çizim
 * ölçüsüyle yapılır: çentikler `minGapPx` genişliğindeki yuvarlara (bandın en sığ
 * ucundan) toplanır, her yuva ÜYELERİNİN ORTALAMA derinliğine çizilir ve etiketi
 * kaç AYRI derinliğin birleştiğini söyler (uydurma derinlik yazılmaz).
 *
 * Ardışık elemanlara bakıp "yakınsa birleştir" YETMİYOR: 14 çentik 45 px'te
 * zincirleme birleşip TEK kümeye çöküyordu (ölçüldü). Bu yüzden gruplama
 * yuvarlarla yapılır (zincirleme yok) ve yalnız yazıların binmesini önleyecek
 * son bir birleştirme (`DEPTH_CLUSTER_LABEL_PX`) uygulanır.
 *
 * @param {number[]} ticks — `depthScaleForFocus().ticks` (artan, tekil)
 * @param {{rangeM?:number, railPx?:number, minGapPx?:number, bodies?:number[]}} [scale]
 *   `rangeM` = çubuğun etkin aralığı (m), `railPx` = çubuğun çizim yüksekliği;
 *   `bodies` = `tickBodies` (çentik başına gövde sayısı; verilmezse 1);
 *   piksel ölçüsü okunamıyorsa gruplama YAPILMAZ (her çentik kendi kümesi)
 * @returns {Array<{depth:number, count:number, bodies:number, ticks:number[]}>}
 *   `count` = kaç AYRI derinlik, `bodies` = kaç gövde (ölçülen sayı, türetilmiş
 *   değer değil); artan sırada
 */
export function clusterDepthTicks(ticks = [], scale = {}) {
  // `Number(null) === 0` tuzağı: yokluk "yüzeyde" sanılıp sahte küme üretmesin
  // (modelin kendi kapısıyla aynı kural).
  const list = (Array.isArray(ticks) ? ticks : [])
    .filter((depth) => depth !== null && depth !== undefined && depth !== "")
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  if (list.length === 0) return [];
  const rangeM = Number(scale.rangeM);
  const railPx = Number(scale.railPx);
  const binPx = Number(scale.minGapPx ?? DEPTH_CLUSTER_MIN_PX);
  const pxPerM = rangeM > 0 && railPx > 0 ? railPx / rangeM : 0;
  // Gövde sayısı çentiğe paralel gelir (model `tickBodies`); verilmezse 1.
  const rawBodies = Array.isArray(scale.bodies) ? scale.bodies : [];
  const bodiesOf = (index) => {
    const value = Number(rawBodies[index]);
    return Number.isFinite(value) && value > 0 ? Math.round(value) : 1;
  };
  const items = list.map((depth, index) => ({ depth, bodies: bodiesOf(index) }));
  // Ölçü kanıtlanmadan gruplama yok: çentik sayısı olduğu gibi kalır.
  if (!(pxPerM > 0) || !(binPx > 0)) {
    return items.map(({ depth, bodies }) => ({ depth, count: 1, bodies, ticks: [depth] }));
  }
  const binM = binPx / pxPerM;
  // Yuvarlar bandın en sığ çentiğinden başlar: aynı derinlik her zaman aynı
  // kümeye düşer (mutlak 0'a bağlamak bandın kaymasıyla gruplamayı kaydırırdı).
  const origin = items[0].depth;
  const bins = new Map();
  for (const item of items) {
    const key = Math.floor((item.depth - origin) / binM + 1e-9);
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(item);
  }
  const merged = [...bins.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, members]) => ({
      depth: members.reduce((sum, item) => sum + item.depth, 0) / members.length,
      count: members.length,
      bodies: members.reduce((sum, item) => sum + item.bodies, 0),
      ticks: members.map((item) => item.depth),
    }));
  // Yazı payı: iki küme etiketi birbirine `DEPTH_CLUSTER_LABEL_PX`ten yakınsa
  // yazılar biner — TEK birleştirme geçişi (zincirleme gruplama değil).
  const out = [];
  for (const cluster of merged) {
    const previous = out[out.length - 1];
    if (previous && (cluster.depth - previous.depth) * pxPerM < DEPTH_CLUSTER_LABEL_PX) {
      previous.ticks = [...previous.ticks, ...cluster.ticks];
      previous.count = previous.ticks.length;
      previous.bodies += cluster.bodies;
      previous.depth = previous.ticks.reduce((sum, value) => sum + value, 0) / previous.count;
      continue;
    }
    out.push(cluster);
  }
  return out;
}

/**
 * Yazı basılacak çentikler: uç değerler HARİÇ (onlar bant yazısında), az sayıda
 * çentik varsa ve komşusuyla arasında `DEPTH_TICK_LABEL_GAP_SHARE` kadar pay
 * varsa yazılır (çakışma = okunmaz yazı).
 */
function tickLabelsFor(ticks, spanM) {
  if (ticks.length > DEPTH_TICK_LABEL_MAX) return [];
  const minGap = spanM * DEPTH_TICK_LABEL_GAP_SHARE;
  const labels = [];
  // Aralık uçtan ölçülür: banda çok yakın bir iç çentik de yazılmaz.
  let previous = ticks[0];
  for (const depth of ticks.slice(1, -1)) {
    if (depth - previous >= minGap) {
      labels.push(depth);
      previous = depth;
    }
  }
  return labels;
}

function numOr(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
