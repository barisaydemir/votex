/**
 * liveVoidEvidence.js — OPERATÖR BOŞLUK İŞARETİNİ CİHAZ VERİSİYLE KARŞILAŞTIR.
 *
 * Neden: CANLI 3D'de elle konan işaret (0.4.404) yalnız bir nottu — "burada
 * boşluk var" diyordu ama cihazın ölçtüğü alanla hiç karşılaştırılmıyordu;
 * operatörün haklı sorusu buydu: "işaretlediğim boşluk ne işe yarar".
 *
 * Bu modül işareti **sorguya** çevirir: işaretin içine düşen ÖLÇÜLMÜŞ hücreleri
 * bulur ve cihazın kendi düşük-alan ölçümüyle karşılaştırır. Kural YENİ DEĞİL:
 *   eşik/medyan/σ  → `hybrid/lowField.lowFieldSummary` (sahne kurulurken ölçülür)
 *   hücre değeri   → `buildDataGrid` hücreleri (`magnetic`/`nT`)
 *   çerçeve/origin → `liveSurface.stats` (ızgara yerleştirmesiyle AYNI)
 *   hücre derinliği → `hybrid/depthAnalysis.analyzeDepth` (`panel.analysis.depth`)
 * Yani ikinci bir eşik/ölçek yazılmaz; burada yalnız "işaretin içinde ne var"
 * sorusu yanıtlanır.
 *  - DERİNLİK cihazdan ÖLÇÜLEN bir koordinat DEĞİLDİR: gelen satır 12 alanlıdır ve
 *    konum yalnız #2 (X) / #3 (Y)dir — z yok (`reports/cihaz-alanlari/latest.md`,
 *    8 kayıt · 14 605 satır). Yazılan derinlik `analyzeDepth` MODELİNİN tahminidir
 *    (manyetik genlik %60 + anomali yayılımı %40, toprak katsayısı, 0,5–30 m).
 *    Bu yüzden satır "tahmini derinlik" der; girilen değer TAHMİN bandıyla
 *    karşılaştırılır (bant içinde / tahminden sığ / tahminden derin).
 *    Tahmin yoksa (analiz koşmadı) tek cümle yazılır, sayı uydurulmaz.
 *
 * DÜRÜSTLÜK KURALLARI:
 *  - Karar VERİNİN SÖYLEDİĞİDİR, boşluğun varlığı değil: hüküm sözcükleri
 *    "veride düşüş var / yok" der — "boşluk var / yok" DEMEZ (sensör birkaç
 *    metrelik boşluğu göremeyecek kadar gürültülü olabilir).
 *  - Ölçüm yetmezse sayı uydurulmaz: 3 hücrenin altında `insufficient`,
 *    eşik ölçülmediyse (`low.measured !== true`) `unmeasured` döner —
 *    `Number(null) === 0` tuzağı yüzünden "eşik 0, her şey düşük" denmez.
 *  - Düşük hücreler YALNIZ 4-komşuysa bölge sayılır: dağınık düşükler 8 gerçek
 *    kayıtta haritanın her yanında tek tek var (`reports/canli-bosluk`); işarete
 *    rastgele düşen 3 hücre "boşluk" değildir. Hüküm en büyük BİTİŞİK düşük
 *    topluluğa bakar — işaret yarıçapı büyükse bölge kaybolmaz.
 *  - Alan/işaret konumu ÖLÇÜLENDEN türetilir (hücre sayısı × hücre alanı,
 *    `origin` + çerçeve); origin yoksa saha koordinatı YAZILMAZ.
 *  - İşaret hâlâ TESPİT DEĞİLDİR: bu modülün çıktısı analiz listesine/sayaca
 *    girmez, yalnız kartta ve 3B renkte görünür.
 *
 * Saf: DOM, THREE ve zaman bağımlılığı yok (test edilebilir).
 */

/**
 * Hüküm vermek için gereken EN AZ ölçülmüş hücre ve en küçük BİTİŞİK topluluk.
 *
 * 3 seçildi: tek/çift hücre bir bölgeyi temsil etmez ve o durumda "medyan" da
 * anlamsızlaşır. Eşik büyük taraftan dürüsttür — gerçek kayıtlarda kompakt
 * düşük bölgeler 10–17 hücre (`reports/canli-bosluk/latest.md`), yani 3 kapısı
 * ölçülen bölgeleri kesmez.
 */
import { MAG_UNIT_LABEL } from "../device/magUnit.js";

export const VOID_EVIDENCE_MIN_CELLS = 3;

/** Hüküm sözcükleri — arayüz bunları aynen basar (ikinci bir eşleme yazma). */
export const VOID_EVIDENCE_WORDS = Object.freeze({
  drop: "VERİDE DÜŞÜŞ VAR",
  none: "VERİDE DÜŞÜŞ YOK",
  insufficient: "ÖLÇÜM YETERSİZ",
  unmeasured: "EŞİK ÖLÇÜLEMEDİ",
});

/** Kartın işaret satırlarının başlığı (ne okunduğunu söyler). */
export const VOID_EVIDENCE_HEAD = "Cihaz verisiyle karşılaştırma";

/**
 * GİRİLEN derinlik ↔ TAHMİNİ derinlik hükmü.
 *
 * "Ölçüm" sözcüğü BURADA YANLIŞ olurdu: cihaz z göndermiyor, derinlik
 * `analyzeDepth` modelinden geliyor. Eşik YOKTUR: tahminin BANTI (bölgedeki
 * hücre derinliklerinin en sığ–en derin ucu) karşılaştırmadır. Girilen sayı
 * bandın içindeyse "bant içinde"; üstündeyse (daha sığ) `shallow`, altındaysa
 * (daha derin) `deep`. Uydurma tolerans ("±0,5 m uyumlu") yazılmaz — bant
 * modelin kendi çıktısıdır, ölçüm değil.
 */
export const VOID_DEPTH_VERDICT_WORDS = Object.freeze({
  "in-band": "TAHMİN BANDINDA",
  shallow: "TAHMİNDEN SIĞ",
  deep: "TAHMİNDEN DERİN",
});

/** Analiz koşmadan/tahmin yokken yazılan tek cümle (sayı uydurulmaz). */
export const VOID_DEPTH_MISSING = "tahmini derinlik yok — 🔎 Analiz derinliği tahmin eder";

/**
 * Derinliğin NEREDEN geldiğini söyleyen tek cümle (kart notu bunu basar).
 *
 * Neden gerekli: operatör "ölçülen derinlik" yazısını cihazın z ölçümü sanıyordu.
 * Gelen veride z yok — 12 alanlı satır, konum #2/#3 (X/Y), ölçüldü: 8 kayıt ·
 * 14 605 satır (`reports/cihaz-alanlari/latest.md`). Sayı `analyzeDepth`
 * modelinin tahminidir; bunu söylemek iddiayı doğru yere koyar.
 */
export const VOID_DEPTH_BASIS_NOTE =
  "Derinlik cihazdan ölçülmüyor: manyetik sinyal + yayılımdan tahmin ediliyor (cihaz z göndermiyor).";

/** Hücre değeri (nT) — okunamayan hücre karşılaştırmaya girmez. */
function cellValue(cell) {
  const value = Number(cell?.magnetic ?? cell?.nT);
  return Number.isFinite(value) ? value : null;
}

function num(value) {
  // `null` sayıya çevrilirse 0 olur — yokluk "0 nT" diye okunmamalı.
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function median(values) {
  const list = (Array.isArray(values) ? values : []).filter((v) => Number.isFinite(v));
  if (list.length === 0) return null;
  const sorted = [...list].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Çerçeve ölçüsü — geçersizse null (uydurma metraj yok). */
function frameDims(frame) {
  const widthM = Number(frame?.widthM);
  const lengthM = Number(frame?.lengthM);
  if (!(widthM > 0) || !(lengthM > 0)) return null;
  return { widthM, lengthM };
}

/** Izgara çözünürlüğü: verilen değer, yoksa hücrelerin kendi gx/gy'sinden. */
function gridResOf(cells, gridRes) {
  const given = Math.floor(Number(gridRes));
  if (Number.isFinite(given) && given > 0) return given;
  let max = 0;
  for (const cell of Array.isArray(cells) ? cells : []) {
    const gx = Math.floor(Number(cell?.gx));
    const gy = Math.floor(Number(cell?.gy));
    if (Number.isFinite(gx) && gx + 1 > max) max = gx + 1;
    if (Number.isFinite(gy) && gy + 1 > max) max = gy + 1;
  }
  return max;
}

/**
 * İşaretin İÇİNE düşen ölçülmüş hücreler (hücre merkezi ↔ işaret merkezi
 * arası METRE cinsinden uzaklık; hücre `x/y` normalize 0..1'dir).
 *
 * @param {{cellX:number, cellY:number, radiusM:number}} mark
 * @param {{cells?:Array, frame?:object}} input
 * @returns {Array} işaretin içindeki hücreler (değeri okunabilenler)
 */
export function markCells(mark, { cells = [], frame = null } = {}) {
  const f = frameDims(frame);
  if (!f) return [];
  const cx = num(mark?.cellX);
  const cy = num(mark?.cellY);
  const radius = num(mark?.radiusM);
  if (cx === null || cy === null) return [];
  const reach = radius !== null && radius > 0 ? radius : 0;
  const out = [];
  for (const cell of Array.isArray(cells) ? cells : []) {
    if (cellValue(cell) === null) continue;
    const x = num(cell?.x);
    const y = num(cell?.y);
    if (x === null || y === null) continue;
    const dx = (x - cx) * f.widthM;
    const dy = (y - cy) * f.lengthM;
    if (Math.hypot(dx, dy) > reach) continue;
    out.push(cell);
  }
  return out;
}

/** Hücrenin ızgara konumu (gx/gy); yoksa normalize x/y'den türetilir. */
function cellGrid(cell, res) {
  const gx = Math.floor(Number(cell?.gx));
  const gy = Math.floor(Number(cell?.gy));
  if (Number.isFinite(gx) && Number.isFinite(gy)) return { gx, gy };
  const x = num(cell?.x);
  const y = num(cell?.y);
  const span = res > 0 ? res : 1;
  return {
    gx: x === null ? 0 : Math.min(span - 1, Math.max(0, Math.floor(x * span))),
    gy: y === null ? 0 : Math.min(span - 1, Math.max(0, Math.floor(y * span))),
  };
}

/** 4-komşulukla bağlı düşük hücre toplulukları. */function connectedGroups(lowList, res) {
  const groups = [];
  const seen = new Set();
  const byKey = new Map();
  for (const cell of lowList) {
    const { gx, gy } = cellGrid(cell, res);
    const key = `${gx},${gy}`;
    // Aynı hücre iki kez sayılmaz (ızgara sözleşmesi tek hücre = tek hücre).
    if (byKey.has(key)) continue;
    byKey.set(key, cell);
  }
  for (const [key, cell] of byKey) {
    if (seen.has(key)) continue;
    const group = [];
    const stack = [key];
    seen.add(key);
    while (stack.length > 0) {
      const at = stack.pop();
      const current = byKey.get(at);
      if (current) group.push(current);
      const [gx, gy] = at.split(",").map(Number);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const next = `${gx + dx},${gy + dy}`;
        if (!byKey.has(next) || seen.has(next)) continue;
        seen.add(next);
        stack.push(next);
      }
    }
    groups.push(group);
  }
  return groups;
}

/**
 * Derinlik indeksi: `analyzeDepth` çıktısındaki hücre derinlikleri (`gx,gy`).
 *
 * Derinlik MODELİN işidir (`hybrid/depthAnalysis`, nT modeli); burada yalnız
 * “bölgedeki hücrelerin TAHMİNİ derinliği ne” sorusu yanıtlanır (cihaz z
 * göndermiyor — ölçüm değil).
 *
 * @param {{depthGrid?:Array}|null} depth — `analyzeDepth` çıktısı
 * @returns {Map<string, number>}
 */
export function depthIndexFor(depth = null) {
  const map = new Map();
  for (const cell of Array.isArray(depth?.depthGrid) ? depth.depthGrid : []) {
    const gx = Math.floor(Number(cell?.gx));
    const gy = Math.floor(Number(cell?.gy));
    const value = num(cell?.depth);
    if (!Number.isFinite(gx) || !Number.isFinite(gy) || value === null) continue;
    map.set(`${gx},${gy}`, value);
  }
  return map;
}

/** işaretin saha koordinatı (m) — origin yoksa null (uydurma konum yok). */
function scanPosition(mark, f, origin) {
  const ox = num(origin?.x);
  const oy = num(origin?.y);
  const cx = num(mark?.cellX);
  const cy = num(mark?.cellY);
  if (ox === null || oy === null || cx === null || cy === null) return { x: null, y: null };
  return {
    x: Number((ox + cx * f.widthM).toFixed(2)),
    y: Number((oy + cy * f.lengthM).toFixed(2)),
  };
}

/**
 * TEK işaret için cihaz verisi kanıtı.
 *
 * @param {object} mark — `liveVoidDraw` işareti (`cellX` · `cellY` · `radiusM` · `depthM`)
 * @param {{cells?:Array, frame?:object, gridRes?:number, low?:object|null,
 *   origin?:{x:number,y:number}|null, depthIndex?:Map<string,number>|null,
 *   id?:string}} input
 *   `low`: `lowField.lowFieldSummary` çıktısı (eşik/medyan/σ ÖLÇÜLMÜŞ hâli)
 *   `depthIndex`: `depthIndexFor(panel.analysis.depth)` — `analyzeDepth`in
 *   TAHMİN ETTİĞİ hücre derinlikleri (`gx,gy` anahtarıyla)
 * @returns {object|null} çerçeve yoksa null
 */
export function voidMarkEvidence(mark, {
  cells = [],
  frame = null,
  gridRes = 0,
  low = null,
  origin = null,
  depthIndex = null,
  id = "",
} = {}) {
  const f = frameDims(frame);
  if (!f || !mark) return null;

  const inside = markCells(mark, { cells, frame: f });
  const values = inside.map((cell) => cellValue(cell));
  // Eşik yalnız ÖLÇÜLDÜYSE kullanılır; `low.cells` alanı "kaç hücre eşiğin
  // altında"dır ama burada kendi kapsamımızı ölçeriz (işaretin içi).
  const threshold = low?.measured === true ? num(low.threshold) : null;
  const scanMedian = num(low?.median);
  const sigma = num(low?.sigma);
  const res = gridResOf(cells, gridRes);
  const cellWidthM = res > 0 ? f.widthM / res : null;
  const cellLengthM = res > 0 ? f.lengthM / res : null;
  const cellAreaM2 = cellWidthM !== null && cellLengthM !== null ? cellWidthM * cellLengthM : null;

  const lowList = threshold === null ? [] : inside.filter((cell) => cellValue(cell) <= threshold);
  const lowCells = lowList.length;
  const insideMedian = median(values);
  const insideMin = values.length > 0 ? Math.min(...values) : null;
  const lowShare = values.length > 0 ? lowCells / values.length : null;

  // En büyük BİTİŞİK düşük topluluk (4-komşuluk, gx/gy ızgarasında).
  const groups = connectedGroups(lowList, res);
  groups.sort((a, b) => b.length - a.length);
  const component = groups[0] || [];

  let verdict = "insufficient";
  if (threshold === null) verdict = "unmeasured";
  else if (values.length < VOID_EVIDENCE_MIN_CELLS) verdict = "insufficient";
  else if (component.length >= VOID_EVIDENCE_MIN_CELLS) verdict = "drop";
  else verdict = "none";

  // Ölçülen ayak izi: EN BÜYÜK bitişik düşük topluluğun sınır kutusu (en/boy)
  // ve hücre alanı × hücre sayısı. İşaret yarıçapı buraya YAZILMAZ: operatörün
  // fırçası "ölçülen boşluk alanı" değildir.
  let lowWidthM = null;
  let lowLengthM = null;
  let areaM2 = null;
  if (component.length > 0 && cellAreaM2 !== null) {
    let gxMin = Infinity;
    let gxMax = -Infinity;
    let gyMin = Infinity;
    let gyMax = -Infinity;
    for (const cell of component) {
      const { gx, gy } = cellGrid(cell, res);
      gxMin = Math.min(gxMin, gx);
      gxMax = Math.max(gxMax, gx);
      gyMin = Math.min(gyMin, gy);
      gyMax = Math.max(gyMax, gy);
    }
    lowWidthM = (gxMax - gxMin + 1) * cellWidthM;
    lowLengthM = (gyMax - gyMin + 1) * cellLengthM;
    areaM2 = component.length * cellAreaM2;
  }

  // TAHMİNİ DERİNLİK: aynı alandaki hücrelerin `analyzeDepth` derinlikleri —
  // cihaz z göndermediği için bu bir ÖLÇÜM DEĞİL, modelin tahminidir; alan
  // adları (`estimatedDepth*`) bunu taşır. Yeğlenen kaynak en büyük BİTİŞİK
  // DÜŞÜK topluluk ("boşluğun derinliği"), düşük hücre yoksa işaret alanının
  // tamamı. Tahmin yoksa null kalır; GİRİLEN değer "ölçülmüş" gibi yazılmaz.
  const depthCells = component.length > 0 ? component : inside;
  const depthValues = [];
  if (depthIndex && typeof depthIndex.get === "function") {
    for (const cell of depthCells) {
      const { gx, gy } = cellGrid(cell, res);
      const value = num(depthIndex.get(`${gx},${gy}`));
      if (value !== null) depthValues.push(value);
    }
  }
  const estimatedDepth = median(depthValues);
  const estimatedDepthMin = depthValues.length > 0 ? Math.min(...depthValues) : null;
  const estimatedDepthMax = depthValues.length > 0 ? Math.max(...depthValues) : null;
  const enteredDepth = num(mark.depthM);
  // Karşılaştırma TAHMİN BANTI (en sığ–en derin hücre) ile yapılır; uydurma
  // tolerans yok. Girilen bant içindeyse "bant içinde".
  let depthVerdict = null;
  if (estimatedDepthMin !== null && estimatedDepthMax !== null && enteredDepth !== null) {
    if (enteredDepth < estimatedDepthMin) depthVerdict = "shallow";
    else if (enteredDepth > estimatedDepthMax) depthVerdict = "deep";
    else depthVerdict = "in-band";
  }

  const dropNt = scanMedian !== null && insideMedian !== null ? scanMedian - insideMedian : null;
  const dropSigma = sigma !== null && sigma > 0 && dropNt !== null ? dropNt / sigma : null;
  const where = scanPosition(mark, f, origin);

  return {
    id: String(id || mark.id || ""),
    index: 0,
    cellsInside: values.length,
    lowCells,
    lowShare,
    componentCells: component.length,
    insideMedian,
    insideMin,
    scanMedian,
    sigma,
    threshold,
    dropNt,
    dropSigma,
    cellAreaM2,
    areaM2,
    lowWidthM,
    lowLengthM,
    scanX: where.x,
    scanY: where.y,
    depthM: enteredDepth,
    // Adlar da "ölçüldü" demiyor: cihaz z göndermiyor, sayı modelin tahmini.
    estimatedDepth,
    estimatedDepthMin,
    estimatedDepthMax,
    estimatedDepthCells: depthValues.length,
    depthBasis: depthValues.length === 0 ? null : (component.length > 0 ? "low" : "area"),
    depthVerdict,
    radiusM: num(mark.radiusM),
    verdict,
    supported: verdict === "drop",
  };
}

/**
 * TÜM işaretlerin kanıtı + özet + veriyle desteklenen işaret kimlikleri.
 *
 * @param {Array} marks
 * @param {object} input — `voidMarkEvidence` ile aynı (tek hesap yeri)
 * @returns {{rows:Array, summary:string, supported:string[]}}
 */
export function voidMarksEvidence(marks = [], input = {}) {
  // Derinlik indeksi TEK kez kurulur: 400 işarette ızgarayı yeniden taramak
  // boşa iştir (`depthIndex` verilmişse o kullanılır).
  const depthIndex = input.depthIndex instanceof Map ? input.depthIndex : depthIndexFor(input.depth);
  const rows = [];
  for (const mark of Array.isArray(marks) ? marks : []) {
    const row = voidMarkEvidence(mark, { ...input, depthIndex, id: mark?.id });
    if (!row) continue;
    row.index = rows.length;
    rows.push(row);
  }
  return {
    rows,
    summary: voidEvidenceSummary(rows),
    supported: rows.filter((row) => row.supported).map((row) => row.id).filter(Boolean),
  };
}

function fmt(value, digits = 1) {
  const n = num(value);
  return n === null ? "—" : n.toFixed(digits);
}

/** Sahadaki konum metni (origin yoksa boş — uydurma koordinat yazılmaz). */
function positionText(row) {
  const x = num(row?.scanX);
  const y = num(row?.scanY);
  if (x === null || y === null) return "";
  return `x ${x.toFixed(1)} · y ${y.toFixed(1)} m`;
}

/**
 * TEK işaret satırı — kart bu satırları alt alta basar.
 *
 * Sözcükler `VOID_EVIDENCE_WORDS`ten. Hücre sayısı/medyan/eşik/alan ÖLÇÜLEN
 * veriden, derinlik ise modelin TAHMİNİNDEN gelir — satır bunu ayrı ayrı söyler.
 *
 * @param {object} row — `voidMarkEvidence` çıktısı
 * @param {number} [n=1] — operatöre gösterilen sıra (1 tabanlı)
 * @returns {string}
 */
export function voidEvidenceLine(row, n = 1) {
  if (!row) return "";
  const parts = [String(n), `${Math.max(0, Math.floor(Number(row.cellsInside) || 0))} hücre`];
  const insideMedian = num(row.insideMedian);
  const threshold = num(row.threshold);
  if (insideMedian !== null) parts.push(`medyan ${fmt(insideMedian)} ${MAG_UNIT_LABEL}`);
  if (threshold !== null) parts.push(`eşik ${fmt(threshold)} ${MAG_UNIT_LABEL}`);
  parts.push(VOID_EVIDENCE_WORDS[row.verdict] || VOID_EVIDENCE_WORDS.insufficient);
  const drop = num(row.dropNt);
  if (row.verdict === "drop" && drop !== null) parts.push(`düşüş ${fmt(drop)} ${MAG_UNIT_LABEL}`);
  const area = num(row.areaM2);
  if (row.verdict === "drop" && area !== null) parts.push(`${fmt(area, 2)} m² ölçülen alan`);
  const where = positionText(row);
  if (where) parts.push(where);
  if (row.verdict === "insufficient") parts.push(`en az ${VOID_EVIDENCE_MIN_CELLS} hücre gerekir`);
  // Derinlik: TAHMİNİ değer (varsa) + GİRİLEN değer + bant karşılaştırması.
  // Tahmin yoksa tek cümle sebebi söyler; girilen sayı "ölçüldü" gibi yazılmaz.
  // "ölçülen derinlik" sözcüğü KALDIRILDI: cihaz z göndermiyor (0.4.409).
  const estimated = num(row.estimatedDepth);
  const depth = num(row.depthM);
  if (estimated !== null) {
    const low = num(row.estimatedDepthMin);
    const high = num(row.estimatedDepthMax);
    const spread = low !== null && high !== null ? high - low : 0;
    const band = low !== null && high !== null && spread >= 0.1
      ? ` (bant ${fmt(low)}–${fmt(high)} m)`
      : "";
    parts.push(`tahmini derinlik ${fmt(estimated)} m${band}`);
    if (depth !== null) {
      const word = VOID_DEPTH_VERDICT_WORDS[row.depthVerdict];
      parts.push(word ? `girilen ${fmt(depth)} m · ${word}` : `girilen ${fmt(depth)} m`);
    }
  } else if (depth !== null) {
    parts.push(`girilen ${fmt(depth)} m · ${VOID_DEPTH_MISSING}`);
  }
  return parts.join(" · ");
}

/** Tüm satırlar (kart `textContent`ine doğrudan yazılır). */
export function voidEvidenceLines(rows = []) {
  return (Array.isArray(rows) ? rows : []).map((row, index) => voidEvidenceLine(row, index + 1));
}

/**
 * Özet: kaç işaret, kaçında veri düşüş gösteriyor.
 *
 * Hüküm sözcükleri sayıyla birlikte yazılır; hiçbiri yoksa boş dize (kart
 * uydurma satır basmaz).
 *
 * @param {Array} rows
 * @returns {string}
 */
export function voidEvidenceSummary(rows = []) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean);
  if (list.length === 0) return "";
  const counts = { drop: 0, none: 0, insufficient: 0, unmeasured: 0 };
  let depthInBand = 0;
  let depthOff = 0;
  for (const row of list) {
    if (Object.prototype.hasOwnProperty.call(counts, row.verdict)) counts[row.verdict] += 1;
    if (row.depthVerdict === "in-band") depthInBand += 1;
    else if (row.depthVerdict === "shallow" || row.depthVerdict === "deep") depthOff += 1;
  }
  const parts = [`${list.length} işaret`];
  if (counts.drop > 0) parts.push(`${counts.drop} işarette veride düşüş var`);
  if (counts.none > 0) parts.push(`${counts.none} işarette veride düşüş yok`);
  if (counts.insufficient > 0) parts.push(`${counts.insufficient} işaret ölçüm yetersiz`);
  if (counts.unmeasured > 0) parts.push(`${counts.unmeasured} işarette eşik ölçülemedi`);
  if (depthInBand > 0) parts.push(`${depthInBand} işarette girilen derinlik tahmini bantta`);
  if (depthOff > 0) parts.push(`${depthOff} işarette girilen derinlik tahmini bant dışında`);
  return parts.join(" · ");
}
