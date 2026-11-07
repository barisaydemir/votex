/**
 * deviceUnits.js — cihaz koordinat BİRİMİ, ölçek dönüşümü ve DÖNÜŞÜM RAPORU
 * (saf + testli).
 *
 * Neden gerekli: cihaz protokolü birim taşımaz; gelen sayı bugüne kadar
 * doğrudan "metre" sayılıyordu. mm/cm gönderen bir cihazda bütün ölçüler
 * (alan, obje boyu, derinlik, hücre aralığı) yanlış olurdu ve hiçbir yerde
 * "hangi birimde?" sorusunun cevabı yoktu.
 *
 * Kural:
 * - Birim TEK yerde çözülür (`coordUnit`) ve dönüşüm TEK yerde uygulanır
 *   (`convertRowsForAnalysis`). Isı haritası, HİBRİT metre köprüsü ve analiz
 *   belgesi aynı satırları buradan okur — ikinci bir çarpan yazma.
 * - Birim kanıtlanmadıysa (`raw`) çarpılmaz ve metre İDDİA EDİLMEZ; rapor bunu
 *   açıkça söyler (uydurma ölçek yok).
 * - Satır kaybı SESSİZ DEĞİLDİR: analizde kullanılamayan her satır nedeniyle
 *   sayılır (`reasons`) — belge satır sırası korunur (segment/geçiş indeksleri
 *   kaymasın), yalnız kullanılabilir satır sayısı rapora yazılır.
 */

/** Koordinat birimleri — panel seçenekleri de bu listeden basılır. */
export const COORD_UNITS = Object.freeze([
  { id: 'm', label: 'metre (m)', factor: 1, verified: true },
  { id: 'cm', label: 'santimetre (cm)', factor: 0.01, verified: true },
  { id: 'mm', label: 'milimetre (mm)', factor: 0.001, verified: true },
  { id: 'raw', label: 'ham birim', factor: 1, verified: false },
]);

/** Varsayılan birim: Legacy3DMag cihaz sözleşmesi metre gönderir. */
export const DEFAULT_COORD_UNIT = 'm';

/** Bilinen birim kaydı; boş değer varsayılana, bilinmeyen değer `raw`a düşer. */
export function coordUnit(value) {
  const id = String(value ?? '').trim().toLowerCase();
  if (!id) return COORD_UNITS[0];
  return COORD_UNITS.find((u) => u.id === id) || COORD_UNITS.find((u) => u.id === 'raw');
}

/** Birim çarpanı (metreye). `raw`da 1 — ama `verified:false`. */
export function coordUnitFactor(value) {
  return coordUnit(value).factor;
}

/** Tek satır birim etiketi: `metre (m) · ×1` / `santimetre (cm) · ×0,01 → m`. */
export function coordUnitText(value) {
  const u = coordUnit(value);
  const factor = formatFactor(u.factor);
  return u.factor === 1
    ? `${u.label} · ×${factor}`
    : `${u.label} · ×${factor} → m`;
}

/** Sayıyı Türkçe ondalık virgülle, gereksiz sıfır olmadan yazar. */
export function formatFactor(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  const text = n.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
  return text.replace('.', ',');
}

/** Sayıyı kısa okunur biçimde yazar (ölçü metinleri). */
export function formatMeasure(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  let text = Math.abs(n) >= 100 ? n.toFixed(0) : n.toFixed(2);
  if (text.includes('.')) text = text.replace(/0+$/, '').replace(/\.$/, '');
  return text.replace('.', ',');
}

/**
 * Satırın kullanılabilirlik nedeni — kod ve okunur metin TEK kaynak.
 * Rust `samples_from_table` da bu alanları (x/y/bx/by/bz) sayı olarak okur.
 */
export const ROW_DROP_REASONS = Object.freeze({
  shape: 'satır biçimi bozuk (dizi değil)',
  position: 'konum okunamadı',
  magnetic: 'manyetik bileşen okunamadı',
  unit: 'birim dönüşümü uygulanamadı',
});

/** Hücre değeri → sonlu sayı (sayı ya da sayısal metin); aksi hâlde null. */
export function cellNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text) return null;
    const n = Number(text);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function emptyReasonCounts() {
  return {};
}

function noteDrop(counts, firstRows, code, index) {
  counts[code] = (counts[code] || 0) + 1;
  if (firstRows[code] == null) firstRows[code] = index;
}

/**
 * Satırları analiz için birim dönüşümünden geçirir ve raporu üretir.
 *
 * @param {Array<Array<unknown>>} rows
 * @param {{xm:number, ym:number, zm?:number, bx:number, by:number, bz:number}|null} cols
 *   `btStream.resolveLegacyFieldColumns` çıktısı (sütun indeksleri; `zm` -1/yoksa ölçeklenmez)
 * @param {{unit?:string}} [options]
 * @returns {{rows:Array<Array<unknown>>, report:{
 *   unit:string, unitLabel:string, factor:number, verified:boolean,
 *   columnsResolved:boolean, rowsIn:number, rowsOut:number, dropped:number,
 *   reasons:Array<{code:string, text:string, count:number, firstRow:number}>,
 *   scaled:boolean }}}
 */
export function convertRowsForAnalysis(rows, cols, options = {}) {
  const unit = coordUnit(options.unit);
  const list = Array.isArray(rows) ? rows : [];
  const counts = emptyReasonCounts();
  const firstRows = {};

  if (!cols) {
    // Sütunlar çözülemedi: birim uygulanamaz, satır hakkında da iddia yok.
    return {
      rows: list,
      report: {
        unit: unit.id,
        unitLabel: unit.label,
        factor: unit.factor,
        verified: unit.verified,
        columnsResolved: false,
        rowsIn: list.length,
        rowsOut: list.length,
        dropped: 0,
        reasons: [],
        scaled: false,
      },
    };
  }

  let out = list;
  if (unit.factor !== 1) {
    out = new Array(list.length);
  }
  for (let i = 0; i < list.length; i += 1) {
    const row = list[i];
    if (!Array.isArray(row)) {
      noteDrop(counts, firstRows, 'shape', i);
      continue;
    }
    const x = cellNumber(row[cols.xm]);
    const y = cellNumber(row[cols.ym]);
    const bx = cellNumber(row[cols.bx]);
    const by = cellNumber(row[cols.by]);
    const bz = cellNumber(row[cols.bz]);
    if (x == null || y == null) {
      noteDrop(counts, firstRows, 'position', i);
      if (unit.factor !== 1) out[i] = row.slice();
      continue;
    }
    if (bx == null || by == null || bz == null) {
      noteDrop(counts, firstRows, 'magnetic', i);
      if (unit.factor !== 1) out[i] = row.slice();
      continue;
    }
    if (unit.factor !== 1) {
      const scaled = row.slice();
      scaled[cols.xm] = x * unit.factor;
      scaled[cols.ym] = y * unit.factor;
      if (cols.zm != null && cols.zm >= 0) {
        const z = cellNumber(row[cols.zm]);
        if (z != null) scaled[cols.zm] = z * unit.factor;
      }
      out[i] = scaled;
    }
  }

  const dropped = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const reasons = Object.keys(counts).map((code) => ({
    code,
    text: ROW_DROP_REASONS[code] || code,
    count: counts[code],
    firstRow: firstRows[code],
  }));
  return {
    rows: out,
    report: {
      unit: unit.id,
      unitLabel: unit.label,
      factor: unit.factor,
      verified: unit.verified,
      columnsResolved: true,
      rowsIn: list.length,
      rowsOut: list.length - dropped,
      dropped,
      reasons,
      scaled: unit.factor !== 1,
    },
  };
}

/**
 * Dönüşüm raporunun METNİ — panel kendi cümlesini kurmaz.
 *
 * `field`: `{widthM, lengthM}` — belgede/panelde GERÇEKTEN olan alan ölçüsü
 * (yoksa `null`). Alan yoksa uydurma 0,1 m sahne kurulmadığı söylenir.
 *
 * @returns {string[]} sırayla basılacak satırlar
 */
export function conversionLines(report, field = null) {
  if (!report || typeof report !== 'object') return [];
  const lines = [];
  const unit = coordUnit(report.unit);
  lines.push(
    unit.verified
      ? `Birim: ${coordUnitText(unit.id)}`
      : `Birim: ${unit.label} — doğrulanmadı, metre iddia edilmiyor`,
  );
  if (!report.columnsResolved) {
    lines.push('Konum/manyetik sütunları çözülemedi — birim dönüşümü uygulanmadı.');
  }
  const rowsIn = Number(report.rowsIn) || 0;
  const rowsOut = Number(report.rowsOut) || 0;
  const dropped = Number(report.dropped) || 0;
  lines.push(
    dropped > 0
      ? `Satır: ${rowsIn} girdi · ${rowsOut} kullanılabilir · ${dropped} analiz dışı`
      : `Satır: ${rowsIn} girdi · ${rowsIn} kullanılabilir`,
  );
  for (const reason of Array.isArray(report.reasons) ? report.reasons : []) {
    const first = Number(reason.firstRow);
    const where = Number.isFinite(first) ? ` (ilk satır #${first + 1})` : '';
    lines.push(`Düşen ${reason.count}: ${reason.text}${where}`);
  }
  const width = Number(field?.widthM);
  const length = Number(field?.lengthM);
  if (Number.isFinite(width) && width > 0 && Number.isFinite(length) && length > 0) {
    lines.push(`Alan: ${formatMeasure(width)} × ${formatMeasure(length)} m`);
  } else {
    lines.push(
      'Alan ölçüsü yok — sahne ölçülen konum sınırlarından kurulacak (uydurma 0,1 m sahne kurulmaz).',
    );
  }
  return lines;
}

/** Durum çubuğu için tek cümle özet (uzun rapor satırları buraya sığmaz). */
export function conversionStatusText(report, field = null) {
  if (!report || typeof report !== 'object') return '';
  const unit = coordUnit(report.unit);
  const bits = [`${Number(report.rowsOut) || 0}/${Number(report.rowsIn) || 0} satır`];
  bits.push(unit.verified ? `birim ${unit.id}` : 'birim doğrulanmadı');
  const width = Number(field?.widthM);
  const length = Number(field?.lengthM);
  bits.push(width > 0 && length > 0 ? 'alan girildi' : 'alan yok — ölçülen sınırlardan');
  if (Number(report.dropped) > 0) bits.push(`${report.dropped} düşen`);
  return bits.join(' · ');
}

/** Isı haritası/HİBRİT köprüsü için birim değişimi metni (tek satır). */
export function unitChangeText(value) {
  const u = coordUnit(value);
  return u.verified
    ? `Koordinat birimi: ${u.label} — yeni eşleme geçerli, yeniden analiz edin`
    : 'Koordinat birimi: ham — metre iddia edilmiyor, yeniden analiz edin';
}
