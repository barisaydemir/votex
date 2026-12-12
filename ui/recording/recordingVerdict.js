/**
 * recordingVerdict.js — KAYIT ANALİZİ: tek çekim · tek analiz sonucunu
 * "çiz / aday / ele" hükümlerine böler (saf, DOM'suz, testli).
 *
 * Operatör kısıtı: tek çekim, tek analiz, konum verilemiyor. Bu yüzden aynı
 * yapının yeniden ölçümü yalnız AYNI analizin içinde, aynı ölçü bandında
 * birden çok tespit olarak görünür — kayıtlar arası eşleştirme YOKTUR.
 *
 * Bu modül YENİ BİR EŞİK YAZMAZ; iki mevcut kararı birleştirir:
 *   1. TEKRAR — `structureMerge.recurringSizeBands` (aynı EN/BOY bandında
 *      `MERGE.MIN_RECURRENCE` tespit; tolerans `MERGE.SIZE_TOLERANCE`).
 *   2. GÜVEN  — tespitin kendi `tier` alanı (`confirmed`/`candidate`/`noise`),
 *      yani hassasiyet kapısının ürettiği karar (`structureTiers`).
 *
 * Hüküm:
 *   draw      → tekrar ediyor VE onaylı
 *   candidate → ikisinden yalnız biri
 *   drop      → ikisi de yok
 *
 * EN GÜÇLÜ ADAY: adaylar arasından kademe skoru (`score` =
 * `sensitivity.detectionScore`, 0..1) en yüksek satır işaretlenir
 * (`row.strongest`); eşitlikte `confidence`, sonra tablo sırası. YENİ EŞİK
 * YAZILMAZ; skoru ölçülmemiş aday seçilmez (kanıtsız "en güçlü" denmez).
 *
 * SINIR: bu bir olasılık değildir. "Tekrar" ölçü bandının aynı olmasıdır,
 * nesne kimliği kanıtı değildir; "onaylı" hassasiyet kapısının kendi kararıdır.
 */

import { MERGE, recurringSizeBands } from "../live/structureMerge.js";

export const VERDICT = Object.freeze({
  DRAW: "draw",
  CANDIDATE: "candidate",
  DROP: "drop",
});

/** Satır/sayaç etiketi (tek sözcük kaynağı — panel kendi etiketini yazmaz). */
export const VERDICT_LABELS = Object.freeze({
  draw: "ÇİZ",
  candidate: "ADAY",
  drop: "ELE",
});

/** En güçlü adayın tek sözcük etiketi (panel kendi sözcüğünü yazmaz). */
export const STRONGEST_LABEL = "en güçlü aday";

/**
 * 3B HOVER ÇİPİNİN satır kimliği — tablonun okuduğu AYNI satırdan.
 *
 * "#n · tür · HÜKÜM": numara tablo numarasıdır (indeks + 1), tür satırın
 * `type`ı, hüküm `VERDICT_LABELS`tir. Panel ikinci bir etiket biçimi
 * yazmaz; satır bulunamazsa yalnız numara kalır (uydurma tür/hüküm yok).
 *
 * @param {Array<object>|null|undefined} rows `result.verdict.rows`
 * @param {number} index tespit indeksi
 * @returns {string} ör. "#3 · metal · ÇİZ"
 */
export function recordingRowCardLabel(rows, index) {
  const head = `#${(Number(index) >= 0 ? Number(index) : 0) + 1}`;
  const row = (Array.isArray(rows) ? rows : []).find((item) => Number(item?.index) === Number(index));
  if (!row) return head;
  const type = String(row.type ?? "").trim();
  const verdict = VERDICT_LABELS[row.verdict] || String(row.verdict ?? "").trim();
  return [head, type, verdict].filter(Boolean).join(" · ");
}


/**
 * Yükseklik sütununun tek cümlelik sınırı.
 *
 * Kayıt formatı yükseklik taşımaz: gövde yüksekliği `structureMeshes`
 * tarafından türe göre GÖSTERİM olarak verilir. Sütun bunu ölçüm gibi
 * sunmaz; panel kendi cümlesini yazmaz.
 */
export const HEIGHT_NOTE =
  "en/boy ölçülür; yükseklik ölçülmez — gövde yüksekliği türe göre gösterimdir";

/** Sekmenin tek cümlelik kural açıklaması. */
export const VERDICT_NOTE =
  "Tek çekim · tek analiz: tekrar = aynı analizde aynı EN/BOY bandındaki tespit; "
  + "güven = tespitin kendi kademesi (onaylı). Kayıtlar arası eşleştirme yapılmaz.";

/**
 * Satırın GÖRÜNÜR gerekçesi — hüküm iki şarttan doğar, ikisi de yazılır.
 *
 * Panel kendi gerekçe cümlesini kurmaz: "neden çiz / neden ele" sorusunun
 * cevabı hükmün üretildiği yerde, aynı sayılarla durur. Eşik YAZILMAZ;
 * `MERGE.MIN_RECURRENCE` ve tespitin kendi kademesi okunur.
 *
 * @param {{repeated?:boolean, confirmed?:boolean, repeatCount?:number,
 *   minRecurrence?:number, band?:{longM:number,shortM:number}|null,
 *   tier?:string|null, verdict?:string}} [input]
 * @returns {string} ör. "tekrar var (… 2 tespit ≥ 2 · 2.00×2.20) · kademe onaylı (confirmed) → ÇİZ"
 */
export function verdictReason({
  repeated = false,
  confirmed = false,
  repeatCount = 1,
  minRecurrence = MERGE.MIN_RECURRENCE,
  band = null,
  tier = null,
  verdict = VERDICT.DROP,
} = {}) {
  const min = Number.isFinite(Number(minRecurrence)) && Number(minRecurrence) >= 1
    ? Math.floor(Number(minRecurrence))
    : MERGE.MIN_RECURRENCE;
  const count = Number.isFinite(Number(repeatCount)) && Number(repeatCount) >= 1
    ? Math.floor(Number(repeatCount))
    : 1;
  const longM = num(band?.longM);
  const shortM = num(band?.shortM);
  const size = longM !== null && shortM !== null
    ? ` · ${longM.toFixed(2)}×${shortM.toFixed(2)}`
    : "";
  const repeat = repeated
    ? `tekrar var (bu ölçü bandında ${count} tespit ≥ ${min}${size})`
    : `tekrar yok (bu ölçü bandında ${count} tespit < ${min})`;
  const gate = confirmed
    ? `kademe onaylı${tier ? ` (${tier})` : ""}`
    : `kademe onaylı değil${tier ? ` (${tier})` : ""}`;
  return `${repeat} · ${gate} → ${VERDICT_LABELS[verdict] || verdict}`;
}

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

function tierOf(detection) {
  return typeof detection?.tier === "string" ? detection.tier : null;
}

/**
 * GÖRÜNÜR YAPI SAYISI = çiz + aday (panel listesi).
 *
 * `recordingVerdict` ile AYNI iki şart (tekrar + kademe); fark yalnız satır/
 * gerekçe metni kurmamasıdır — tur seçimi bu sayıyı onlarca kez okur.
 * Üçüncü bir görünürlük kuralı yazma: hüküm değişirse burası da aynı yerden
 * değişir.
 */
export function visibleCount(detections = [], {
  minRecurrence = MERGE.MIN_RECURRENCE,
  sizeTolerance = MERGE.SIZE_TOLERANCE,
} = {}) {
  const list = (Array.isArray(detections) ? detections : [])
    .filter((detection) => detection && typeof detection === "object");
  if (list.length === 0) return 0;
  const min = Number.isFinite(Number(minRecurrence)) && Number(minRecurrence) >= 1
    ? Math.floor(Number(minRecurrence))
    : MERGE.MIN_RECURRENCE;
  const tolerance = Number.isFinite(Number(sizeTolerance)) && Number(sizeTolerance) >= 0
    ? Number(sizeTolerance)
    : MERGE.SIZE_TOLERANCE;
  const repeated = new Set();
  for (const band of recurringSizeBands(list, { minRecurrence: min, tolerance })) {
    for (const index of band.indices) repeated.add(index);
  }
  let visible = 0;
  for (let index = 0; index < list.length; index += 1) {
    if (repeated.has(index) || tierOf(list[index]) === "confirmed") visible += 1;
  }
  return visible;
}

/**
 * Tek analizin tespitlerini hükümlere böl.
 *
 * @param {{detections?:Array, minRecurrence?:number, sizeTolerance?:number}} [input]
 *   `sizeTolerance` YALNIZ ölçüm sondası içindir (varsayılan üretim değeri
 *   `MERGE.SIZE_TOLERANCE`tir; süpürme bu parametreyi açar, üretim yolu açmaz).
 * @returns {{rows:Array, counts:object, kept:Array, bands:Array}}
 */
export function recordingVerdict({
  detections = [],
  minRecurrence = MERGE.MIN_RECURRENCE,
  sizeTolerance = MERGE.SIZE_TOLERANCE,
} = {}) {
  const list = (Array.isArray(detections) ? detections : [])
    .filter((detection) => detection && typeof detection === "object");
  const min = Number.isFinite(Number(minRecurrence)) && Number(minRecurrence) >= 1
    ? Math.floor(Number(minRecurrence))
    : MERGE.MIN_RECURRENCE;
  const tolerance = Number.isFinite(Number(sizeTolerance)) && Number(sizeTolerance) >= 0
    ? Number(sizeTolerance)
    : MERGE.SIZE_TOLERANCE;
  // Bant kuralı TEK kaynaktan: ikinci bir ölçü/komşuluk kuralı yazılmadı.
  const bands = recurringSizeBands(list, { minRecurrence: min, tolerance });
  const bandByIndex = new Map();
  for (const band of bands) {
    for (const index of band.indices) bandByIndex.set(index, band);
  }

  const rows = list.map((detection, index) => {
    const band = bandByIndex.get(index) || null;
    const repeatCount = band ? band.count : 1;
    const repeated = repeatCount >= min;
    const tier = tierOf(detection);
    const confirmed = tier === "confirmed";
    const verdict = repeated && confirmed
      ? VERDICT.DRAW
      : (repeated || confirmed ? VERDICT.CANDIDATE : VERDICT.DROP);
    return {
      // GEREKÇE: hüküm iki şarttan (tekrar + kademe) doğar; satır ikisini de
      // aynı sayılarla yazar (panel kendi cümlesini kurmaz).
      reason: verdictReason({
        repeated,
        confirmed,
        repeatCount,
        minRecurrence: min,
        band,
        tier,
        verdict,
      }),
      index,
      type: String(detection.type || "belirsiz"),
      verdict,
      repeated,
      repeatCount,
      confirmed,
      tier,
      band: band ? { longM: band.longM, shortM: band.shortM } : null,
      x: num(detection.x),
      z: num(detection.z),
      widthM: num(detection.widthM),
      lengthM: num(detection.lengthM),
      // Yükseklik YALNIZ ölçülmüşse gerçek değerdir; kayıt tespitleri
      // yükseklik taşımaz (panel gösterim yüksekliğini ayrı türetir).
      heightM: num(detection.heightM),
      heightMeasured: detection.heightMeasured === true && num(detection.heightM) !== null,
      depth: num(detection.depth),
      depthKnown: detection.depthKnown === true,
      // İÇ DERİNLİK BANDI (iz): objenin kendi hücre aralığı; ölçülmediyse null.
      interiorFromM: num(detection.interiorDepth?.fromM),
      interiorToM: num(detection.interiorDepth?.toM),
      confidence: num(detection.confidence),
      // KADEME SKORU (`sensitivity.detectionScore`, 0..1): "en güçlü aday"
      // sıralaması BURADAN okunur — ikinci bir güç ölçütü yazılmaz.
      score: num(detection.score),
      // İşaret `strongestCandidateOf` tarafından, satırlar kurulduktan sonra
      // konur (tek seçim yeri).
      strongest: false,
      // Çekim noktasına uzaklık/yön METNİ: hesap `recordingRange`te (tek kaynak),
      // hüküm yalnız taşır. Yoksa boş kalır — "0 m" yazılmaz.
      rangeText: typeof detection.captureRangeText === "string" ? detection.captureRangeText : "",
      bearingDeg: num(detection.captureRange?.bearingDeg),
      // Çekim noktası taranan alanın dışında mı: uzaklığın büyük çıkmasının
      // sebebi satırda görünsün diye taşınır (metin panelde eklenir).
      originOutside: detection.captureOriginOutside === true,
    };
  });

  // EN GÜÇLÜ ADAY: adaylar `score` ile karşılaştırılır; kazanan satır
  // işaretlenir. Skor yoksa seçim yapılmaz (aşağıdaki fonksiyonun sınırı).
  const strongest = strongestCandidateOf(rows);
  if (strongest) rows[strongest.index].strongest = true;

  const countOf = (verdict) => rows.filter((row) => row.verdict === verdict).length;
  const counts = {
    total: rows.length,
    draw: countOf(VERDICT.DRAW),
    candidate: countOf(VERDICT.CANDIDATE),
    drop: countOf(VERDICT.DROP),
    bands: bands.length,
    repeated: rows.filter((row) => row.repeated).length,
    confirmed: rows.filter((row) => row.confirmed).length,
  };

  return {
    rows,
    counts,
    kept: rows.filter((row) => row.verdict === VERDICT.DRAW),
    bands,
    // En güçlü aday SATIRI (yoksa `null`) — panel/sahne ikinci bir seçim yapmaz.
    strongest,
  };
}

/**
 * Adayların EN GÜÇLÜSÜ.
 *
 * Ölçüt tek kaynaktan: tespitin kendi kademe skoru (`score`,
 * `sensitivity.detectionScore` 0..1). Eşitlikte `confidence`, o da eşitse
 * tablo sırası (ilk) kazanır. Skoru ölçülmemiş aday KARŞILAŞTIRILMAZ; hiçbir
 * adayın skoru yoksa `null` döner — "en güçlü" kanıtsız denmez.
 *
 * @param {Array} rows — `recordingVerdict().rows`
 * @returns {object|null} aday satırı
 */
export function strongestCandidateOf(rows = []) {
  let best = null;
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || row.verdict !== VERDICT.CANDIDATE) continue;
    const score = num(row.score);
    if (score === null) continue;
    if (best === null) { best = row; continue; }
    const delta = score - num(best.score);
    if (delta > 0) { best = row; continue; }
    if (delta === 0 && (num(row.confidence) ?? -1) > (num(best.confidence) ?? -1)) best = row;
  }
  return best;
}

/**
 * "Çiz" hükmündeki tespitlerin KENDİLERİ (satır değil).
 *
 * Sahne çizicisi tespit nesnesini ister (`x/z/y/widthM/lengthM/tier`); hüküm
 * satırı yalnız indeks taşır. Eşleme tek yerde yapılır — panel kendi
 * indekslemesini yazmaz.
 */
export function keptDetectionsOf(detections = [], verdict = null) {
  return drawnDetectionsOf(detections, verdict).draw;
}

/**
 * Çizilecek tespitleri hükme göre ayır (`draw` dolu, `candidate` soluk/kesikli).
 * `drop` HİÇ dönmez — çizicilere hiç ulaşmaz.
 *
 * @returns {{draw:Array, candidate:Array}}
 */
export function drawnDetectionsOf(detections = [], verdict = null) {
  const list = Array.isArray(detections) ? detections : [];
  const rows = Array.isArray(verdict?.rows) ? verdict.rows : [];
  // En güçlü aday KENDİ grubunda çizilir (`strongest`): aday grubunda da
  // kalsaydı aynı gövde iki kez üst üste çizilir, işaret okunmazdı.
  const strongestRow = rows.find((row) => row.strongest === true && row.verdict === VERDICT.CANDIDATE) || null;
  const pick = (wanted) => rows
    .filter((row) => row.verdict === wanted && row !== strongestRow)
    .map((row) => list[row.index])
    .filter((detection) => detection && typeof detection === "object");
  const strongest = strongestRow
    ? [list[strongestRow.index]].filter((detection) => detection && typeof detection === "object")
    : [];
  return { draw: pick(VERDICT.DRAW), candidate: pick(VERDICT.CANDIDATE), strongest };
}

/**
 * Durum satırı metni (panel kendi cümlesini kurmaz).
 *
 * `positionKnown` false ise birim tarama sırasıdır: metre iddia edilmez.
 */
const fmtScore = (value) => {
  const n = num(value);
  return n === null ? "—" : n.toFixed(2).replace(".", ",");
};

export function verdictText({ counts = {}, positionKnown = false, strongest = null } = {}) {
  const total = Number(counts.total) || 0;
  if (total === 0) return "tespit yok — çizilecek ya da elenecek yapı yok";
  const parts = [
    `${total} tespit`,
    `${Number(counts.draw) || 0} çiz`,
    `${Number(counts.candidate) || 0} aday`,
    `${Number(counts.drop) || 0} ele`,
    `${Number(counts.bands) || 0} tekrar bandı`,
  ];
  // EN GÜÇLÜ ADAY durum cümlesinde ADIYLA durur: operatör "hangisi?" diye
  // aramasın. Skor yoksa seçim yapılmadığı yazılır (uydurulmaz).
  if ((Number(counts.candidate) || 0) > 0) {
    parts.push(strongest
      ? `${STRONGEST_LABEL}: #${Number(strongest.index) + 1} ${strongest.type} (skor ${fmtScore(strongest.score)})`
      : `${STRONGEST_LABEL}: — (skor ölçülmedi)`);
  }
  const base = parts.join(" · ");
  return positionKnown
    ? base
    : `${base} · konum yok: birim tarama sırası (hücre)`;
}
