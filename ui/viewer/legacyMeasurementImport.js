/**
 * legacyMeasurementImport.js — CSV/DAT ölçüm noktalarını LEGACY3DMAG dik çekim
 * JSON'una çeviren TEK dönüşüm (saf, DOM'suz, testli).
 *
 * Neden dönüşüm: legacy motoru `bx/by/bz` + `pos_x/pos_y` ister ve ızgara
 * değerini `sqrt(bx²+by²+bz²)` ile okur (src-tauri/src/legacy_mag_json/analyze.rs).
 * CSV/DAT ölçümünde TEK skaler kanal var. Skaleri `bx`e yazmak, `by=bz=0`
 * bırakmak matematiği değiştirmez: `sqrt(mag²) = |mag|`. Bu uydurma bir vektör
 * değildir; künye `channels: "scalar"` taşır ve panel bunu söyler.
 *
 * Konum: veri KENDİ sınırına çekilir (min → 0), böylece mutlak koordinatlar
 * (ör. 500 000 doğu) sahayı tek hücreye sıkıştırmaz. Birim operatörden gelir;
 * otomatik birim tahmini YOK (yanlış varsayım haritayı sessizce yanlış ölçekler).
 *
 * Geçişler: nokta sırasından serpantin hatları çıkarılır (`legacyScanPasses.js`)
 * ve belgeye `segment_ranges` olarak yazılır — motor matris girilmeden de adım
 * listesini buradan kurar. Hemen yanında `segment_steps` (geçiş başına ÖLÇÜLEN
 * adım sayısı) yazılır: dikdörtgen olmayan taramada (ör. 10/10/9) motor adım
 * sayısını geçişlere eşit bölerek hücreleri kaydırmasın. Aralık/sayı listesi
 * aynı uzunluktadır; ikisi birlikte yazılır, birlikte silinir.
 *
 * Matris: aynı geçiş listesinden satır×sütun türetilir (`deriveScanMatrix`) ve
 * sonuç `matrix` alanıyla döner; panel bunu TEK yerde girdilere yazar (2D hücre
 * numaralandırması böylece elle giriş olmadan kurulur). Dikdörtgen olmayan
 * taramada matris en uzun geçişe göre kurulur ve eksik hücre BOŞ kalır
 * (`emptyCells`) — veri uydurulmaz.
 */

import { deriveScanMatrix, detectScanPasses, PASS_MIN_POINTS } from "./legacyScanPasses.js";

/** Legacy tarama tablosunun kolon sırası — motor bu adları okuyor. */
export const LEGACY_SCAN_COLUMNS = Object.freeze(["bx", "by", "bz", "pos_x", "pos_y"]);

/** Operatörün seçebildiği birimler (piksel hariç çarpan sabittir). */
export const LEGACY_IMPORT_UNITS = Object.freeze([
  Object.freeze({ id: "m", label: "metre (m)", scale: 1 }),
  Object.freeze({ id: "cm", label: "santimetre (cm)", scale: 0.01 }),
  Object.freeze({ id: "mm", label: "milimetre (mm)", scale: 0.001 }),
  Object.freeze({ id: "px", label: "piksel · alan ölçüsü", scale: null }),
]);

/** Motorun kabul ettiği en az örnek sayısı (parse.rs → samples_from_table). */
export const LEGACY_MEASUREMENT_MIN_POINTS = 4;

const UNIT_IDS = LEGACY_IMPORT_UNITS.map((u) => u.id);

/**
 * Birim kimliğinden ölçek çarpanı.
 * @param {string} unit
 * @returns {number|null|undefined} metre çarpanı | piksel için null | bilinmeyen için undefined
 */
export function importUnitScale(unit) {
  const id = String(unit ?? "").trim().toLowerCase();
  if (!UNIT_IDS.includes(id)) return undefined;
  return LEGACY_IMPORT_UNITS.find((u) => u.id === id).scale;
}

/** Birim kimliğinin okunur adı (bilinmeyende boş). */
export function importUnitLabel(unit) {
  const id = String(unit ?? "").trim().toLowerCase();
  return LEGACY_IMPORT_UNITS.find((u) => u.id === id)?.label || "";
}

/**
 * Önizlemede ELLE düzeltilmiş geçiş aralıklarını belgeye yazar.
 *
 * Panel JSON'u yeniden kurmaz; tek kapı bu. Geçiş yoksa `segment_ranges` ve
 * `segment_steps` SİLİNİR — aksi hâlde düzeltmeden önceki aralık/sayı motoru
 * sessizce yönlendirirdi. Aralıklar aynı `segment_ranges` biçimindedir
 * (`[[from, toExclusive], …]`); `segment_steps` onların nokta sayısıdır.
 *
 * @param {string} content — `buildLegacyScanFromMeasurements` çıktısı
 * @param {{reliable?:boolean, segments?:number[][]}} passes
 * @returns {string} güncellenmiş JSON metni
 */
export function applyScanPassesToContent(content, passes) {
  const doc = JSON.parse(String(content ?? ""));
  const segments = [];
  for (const range of Array.isArray(passes?.segments) ? passes.segments : []) {
    if (!Array.isArray(range) || range.length < 2) continue;
    const from = Math.trunc(Number(range[0]));
    const to = Math.trunc(Number(range[1]));
    if (!Number.isFinite(from) || !Number.isFinite(to) || to - from <= 0) continue;
    segments.push([from, to]);
  }
  if (passes?.reliable && segments.length) {
    doc.segment_ranges = segments;
    // Geçiş başına GERÇEK adım sayısı (aralıkla aynı uzunlukta). Dikdörtgen
    // olmayan taramada motor bu sayıyı okur; eşit bölme hücre kaydırırdı.
    doc.segment_steps = segments.map(([from, to]) => to - from);
  } else {
    delete doc.segment_ranges;
    delete doc.segment_steps;
  }
  return JSON.stringify(doc);
}

/**
 * Cihaz JSON'unda geçişler VAR ama adım sayıları YOKSA sayıları yazar.
 *
 * Neden: cihaz belgesi `segment_ranges` verip `segment_steps` vermeyebilir
 * (ölçüldü: 8 geçiş · 776 satır · `segment_steps` yok). Motor `segment_steps`
 * olmadan aralıkları OLDUĞU GİBİ adım sayar → 776 satır 8 adıma çöker ve 3B
 * harita 8 kaba hücre olur. Kural TEK yerde: geçişin nokta sayısı = adım
 * sayısı (aynı kural `applyScanPassesToContent`te de yazıyor).
 *
 * Uydurma yok: aralıklardan biri geçersizse (boş/ters) belgeye DOKUNULMAZ,
 * sebep döner — motor kendi hatasını söyler. Sayılar zaten varsa (aynı
 * uzunlukta) belge birebir korunur.
 *
 * @param {string} content — cihaz ya da ölçüm JSON metni
 * @returns {{content:string, added:boolean, steps:number[], reason:string}}
 */
export function ensureSegmentSteps(content) {
  const text = String(content ?? "");
  let doc;
  try {
    doc = JSON.parse(text);
  } catch {
    return { content: text, added: false, steps: [], reason: "JSON okunamadı" };
  }
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return { content: text, added: false, steps: [], reason: "belge nesnesi değil" };
  }
  const ranges = Array.isArray(doc.segment_ranges)
    ? doc.segment_ranges
    : Array.isArray(doc.segmentRanges) ? doc.segmentRanges : [];
  if (!ranges.length) return { content: text, added: false, steps: [], reason: "geçiş yok" };
  const existing = Array.isArray(doc.segment_steps)
    ? doc.segment_steps
    : Array.isArray(doc.segmentSteps) ? doc.segmentSteps : [];
  if (existing.length === ranges.length) {
    return { content: text, added: false, steps: [], reason: "adım sayıları zaten var" };
  }
  const segments = [];
  for (const range of ranges) {
    if (!Array.isArray(range) || range.length < 2) {
      return { content: text, added: false, steps: [], reason: "bozuk aralık" };
    }
    const from = Math.trunc(Number(range[0]));
    const to = Math.trunc(Number(range[1]));
    if (!Number.isFinite(from) || !Number.isFinite(to) || to - from <= 0) {
      return { content: text, added: false, steps: [], reason: "bozuk aralık" };
    }
    segments.push([from, to]);
  }
  const steps = segments.map(([from, to]) => to - from);
  doc.segment_ranges = segments;
  doc.segment_steps = steps;
  return { content: JSON.stringify(doc), added: true, steps, reason: "" };
}

function sourceLabelOf(fileName) {
  const name = String(fileName || "").trim().toLowerCase();
  if (name.endsWith(".dat")) return "DAT";
  if (name.endsWith(".csv")) return "CSV";
  if (name.endsWith(".tsv") || name.endsWith(".txt")) return "Metin";
  return "Ölçüm";
}

function round6(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 1e6) / 1e6;
}

function round2(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

/**
 * Piksel çerçevesi doğrula (yalnız `unit: "px"` için).
 * @param {{widthM?:number, lengthM?:number}|null} frame
 * @returns {{widthM:number, lengthM:number}}
 */
export function normaliseImportFrame(frame) {
  const widthM = Number(frame?.widthM);
  const lengthM = Number(frame?.lengthM);
  if (!Number.isFinite(widthM) || widthM <= 0) {
    throw new Error("Piksel biriminde alan genişliği (m) gerekli");
  }
  if (!Number.isFinite(lengthM) || lengthM <= 0) {
    throw new Error("Piksel biriminde alan boyu (m) gerekli");
  }
  return { widthM, lengthM };
}

/**
 * CSV/DAT ölçüm sonucunu (`CsvImportResult`) legacy dik çekim JSON'una çevir.
 *
 * @param {{points?:Array<{x:number,y:number,magnetic:number}>, sphere?:Object|null}} result
 * @param {Object} [options]
 * @param {string} [options.unit="m"] — m | cm | mm | px
 * @param {{widthM:number, lengthM:number}|null} [options.frame] — yalnız px
 * @param {string} [options.fileName=""] — künye/not için kaynak adı
 * @param {Date|string|number|null} [options.now=null] — künye tarihi (deterministik test)
 * @returns {{content:string, note:string, pointCount:number, skipped:number,
 *            xMeters:number, yMeters:number, unit:string, channels:"scalar",
 *            mappedPoints:Array<{x:number,y:number,magnetic:number}>,
 *            passes:{segments:number[][], counts:number[], axis:string|null,
 *                    shape:string, reliable:boolean, reason:string,
 *                    diagnostics:string[]},
 *            matrix:{rows:number, cols:number, cells:number,
 *                    filledCells:number, emptyCells:number, reliable:boolean,
 *                    reason:string, note:string}}}
 *   `mappedPoints` metre cinsinden ve ölçüm SIRASINDADIR — analizden önce
 *   gösterilen 2D geçiş önizlemesi (legacyPassPreview.js) aynı noktaları çizer.
 *   `matrix` aynı geçişlerden türetilir; `emptyCells` ölçülmemiş hücredir
 *   (uydurulmuş adım değil); `reliable:false` ise satır/sütun YOK.
 *   `diagnostics` güvenilmez geçişte ÖLÇÜLEN neden satırlarıdır (önizleme
 *   bunları basar) — ikinci bir gerekçe hesabı yok.
 */
export function buildLegacyScanFromMeasurements(result, options = {}) {
  const unit = String(options.unit ?? "m").trim().toLowerCase();
  const scale = importUnitScale(unit);
  if (scale === undefined) {
    throw new Error(`Bilinmeyen birim: ${options.unit} — m, cm, mm veya piksel seçin`);
  }
  const frame = scale === null ? normaliseImportFrame(options.frame) : null;

  // Küre CSV'si düzlem tarama değil: eş yarıçaplı kabuk legacy ızgarasına
  // yerleştirilirse anlamsız bir "saha" üretir. Uydurma sonuç yerine ret.
  if (result?.sphere) {
    throw new Error(
      "Bu dosya ELIC küre CSV'si (eş yarıçaplı kabuk) — düzlem dik çekim değil, legacy hattına alınmadı"
    );
  }

  const rawPoints = Array.isArray(result?.points) ? result.points : [];
  const points = [];
  let skipped = 0;
  for (const point of rawPoints) {
    const x = Number(point?.x);
    const y = Number(point?.y);
    const magnetic = Number(point?.magnetic);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(magnetic)) {
      skipped += 1;
      continue;
    }
    points.push({ x, y, magnetic });
  }

  if (points.length < LEGACY_MEASUREMENT_MIN_POINTS) {
    throw new Error(
      `En az ${LEGACY_MEASUREMENT_MIN_POINTS} geçerli ölçüm noktası gerekli (bulunan: ${points.length})`
    );
  }

  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  for (const point of points) {
    if (point.x < xMin) xMin = point.x;
    if (point.x > xMax) xMax = point.x;
    if (point.y < yMin) yMin = point.y;
    if (point.y > yMax) yMax = point.y;
  }
  const rawSpanX = xMax - xMin;
  const rawSpanY = yMax - yMin;
  if (!(rawSpanX > 0) && !(rawSpanY > 0)) {
    throw new Error("Tüm noktalar aynı konumda — tarama alanı yok");
  }

  // Veri kendi sınırına çekilir: x' = (x − min) × birim. Pikselde oran × alan.
  const mapX = (x) => {
    if (scale !== null) return (x - xMin) * scale;
    return rawSpanX > 0 ? ((x - xMin) / rawSpanX) * frame.widthM : 0;
  };
  const mapY = (y) => {
    if (scale !== null) return (y - yMin) * scale;
    return rawSpanY > 0 ? ((y - yMin) / rawSpanY) * frame.lengthM : 0;
  };

  const spanXM = scale !== null ? rawSpanX * scale : frame.widthM;
  const spanYM = scale !== null ? rawSpanY * scale : frame.lengthM;
  // Motor metadata'yı sahanın kendisi olarak okur; sıfır yayılımda 0.5 m taban.
  const xMeters = round2(Math.max(0.5, spanXM));
  const yMeters = round2(Math.max(0.5, spanYM));

  const mapped = points.map((point) => ({
    x: round6(mapX(point.x)),
    y: round6(mapY(point.y)),
    magnetic: point.magnetic,
  }));
  const data = mapped.map((point) => [
    round6(point.magnetic),
    0,
    0,
    point.x,
    point.y,
  ]);

  // Serpantin geçişleri: yalnız güvenilirse `segment_ranges`; aksi hâlde
  // aralık uydurulmaz (motor tek geçişe/matrise düşer).
  const passes = detectScanPasses(mapped);
  // Matris geçişlerden türetilir (tek kural: deriveScanMatrix).
  const matrix = deriveScanMatrix(passes);

  const date = options.now
    ? new Date(options.now).toISOString()
    : null;
  const doc = {
    version: "1.0",
    metadata: {
      version: "1.0",
      ...(date ? { date } : {}),
      device_code: "Ölçüm dosyası (CSV/DAT)",
      x_meters: xMeters,
      y_meters: yMeters,
    },
    scan: {
      columns: [...LEGACY_SCAN_COLUMNS],
      data,
    },
    ...(passes.reliable
      ? { segment_ranges: passes.segments, segment_steps: passes.counts }
      : {}),
    // Kaynak dürüstlüğü: tek kanal skaler, vektör bileşeni uydurulmadı.
    import: {
      kind: sourceLabelOf(options.fileName).toLowerCase(),
      unit,
      channels: "scalar",
    },
  };

  const skippedNote = skipped > 0 ? ` · ${skipped} satır atlandı` : "";
  const passNote = passes.reliable
    ? ` · ${passes.note}`
    : points.length >= PASS_MIN_POINTS
      ? ` · geçiş çıkarılamadı (${passes.reason})`
      : "";
  const matrixNote = matrix.reliable
    ? ` · ${matrix.note}`
    : passes.reliable
      ? ` · matris türetilemedi (${matrix.reason})`
      : "";
  const note = `${sourceLabelOf(options.fileName)} · ${points.length} nokta · ${importUnitLabel(unit)}`
    + ` · skaler (bx) · ${xMeters.toFixed(1)} × ${yMeters.toFixed(1)} m${skippedNote}${passNote}${matrixNote}`;

  return {
    content: JSON.stringify(doc),
    note,
    pointCount: points.length,
    skipped,
    xMeters,
    yMeters,
    unit,
    channels: "scalar",
    mappedPoints: mapped,
    passes: {
      segments: passes.segments,
      counts: passes.counts,
      axis: passes.axis,
      shape: passes.shape,
      reliable: passes.reliable,
      reason: passes.reason,
      diagnostics: passes.diagnostics,
    },
    matrix: {
      rows: matrix.rows,
      cols: matrix.cols,
      cells: matrix.cells,
      filledCells: matrix.filledCells,
      emptyCells: matrix.emptyCells,
      reliable: matrix.reliable,
      reason: matrix.reason,
      note: matrix.note,
    },
  };
}
