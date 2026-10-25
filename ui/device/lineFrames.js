/**
 * lineFrames.js — METİN çerçevelerinin tek kural kaynağı (saf + testli).
 *
 * Neden ayrı modül: aynı akışı iki tüketici okuyor —
 *  - `frameProfile.js` alan ENVANTERİNİ çıkarır (operatöre "hangi alanlar geliyor?"),
 *  - `btStream.js` canlı birleştirici satırları ÖLÇÜM MESAJINA çevirir.
 * Kural iki yerde yazılsaydı ayrışırlardı: envanter `#4` alanını gösterirken
 * birleştirici o satırı atar ya da başlık sayardı. Bu modül satır sonu, ayırıcı,
 * başlık ve satır türü kararını TEK yerde tutar.
 *
 * Modül bağımlılığı YOKTUR (döngüsel import olmadan btStream de kullanabilsin).
 */

/** Satır sonu: `\r\n` tek ayırıcıdır (bölünmüş CR/LF boş satır üretmez). */
export const LINE_TERMINATOR = /\r\n|\n|\r/;

/** Ayırıcı adları — panel kendi sözcüğünü yazmaz, buradan okur. */
export const DELIMITER_NAMES = Object.freeze({
  '\t': 'sekme',
  ';': 'noktalı virgül',
  ',': 'virgül',
  '|': 'dikey çizgi',
  ' ': 'boşluk',
});

const DELIMITERS = ['\t', ';', ',', '|'];

/**
 * Tamponun başındaki ilk TAM satırı ayırır (satır sonu yoksa `null`).
 * `takeCompleteLines` de bunu kullanır — satır sonu kuralı tek yerde.
 *
 * @param {string} buffer
 * @returns {{line:string, rest:string, end:number}|null}
 */
export function shiftCompleteLine(buffer) {
  const text = String(buffer ?? '');
  const m = LINE_TERMINATOR.exec(text);
  if (!m) return null;
  return {
    line: text.slice(0, m.index),
    rest: text.slice(m.index + m[0].length),
    end: m.index + m[0].length,
  };
}

/** Satırı tamamlanmış satırlara böler; yarım kalanı `rest`te bırakır. */
export function takeCompleteLines(buffer) {
  const lines = [];
  let rest = String(buffer ?? '');
  for (let part = shiftCompleteLine(rest); part; part = shiftCompleteLine(rest)) {
    lines.push(part.line);
    rest = part.rest;
  }
  return { lines, rest };
}

/** Satırın ayırıcısı (yoksa `null` — tek değer satırı). */
export function detectDelimiter(line) {
  const text = String(line ?? '').trim();
  if (!text) return null;
  for (const d of DELIMITERS) if (text.includes(d)) return d;
  if (/\s+/.test(text)) return ' ';
  return null;
}

/** Satırı alanlara böler (ayırıcı yoksa tek alan döner). */
export function splitProfileLine(line) {
  const text = String(line ?? '').trim();
  if (!text) return { tokens: [], delimiter: null };
  const delimiter = detectDelimiter(text);
  if (!delimiter) return { tokens: [text], delimiter: null };
  const tokens =
    delimiter === ' '
      ? text.split(/\s+/).filter((t) => t.length > 0)
      : text.split(delimiter).map((t) => t.trim());
  return { tokens, delimiter };
}

/**
 * Başlık satırı mı? En az iki alan, hiçbiri sayı değil ve alanlar teknik
 * görünüyor (`x`, `data`, `z_coords`, `temp_C`). Düz cümle ("cihaz hazır")
 * tek alan olduğu için başlık SAYILMAZ; çözülemeyen satır olarak sayılır.
 */
export function looksLikeHeader(tokens) {
  const list = Array.isArray(tokens) ? tokens : [];
  if (list.length < 2) return false;
  return list.every((t) => {
    const s = String(t ?? '').trim();
    if (!s) return false;
    if (Number.isFinite(Number(s))) return false;
    return /^[A-Za-z_][\w .%/-]*$/.test(s);
  });
}

/** Sayı gibi okunan alan mı? (`Number("") === 0` tuzağı kapatılır.) */
function isNumericToken(token) {
  const s = String(token ?? '').trim();
  return s !== '' && Number.isFinite(Number(s));
}

/**
 * Tek metin satırının akıştaki TÜRÜ.
 *
 * - `json`    → satır bir JSON değeriyle başlıyor; JSON birleştiricisi okur.
 * - `row`     → tamamı sayısal, en az iki alan: ölçüm satırı (sayı dizisi).
 * - `columns` → başlık adayı: sütun adı mesajı (satır genişliği eşleşirse
 *               `collectLegacyRows` bunları sütun adı olarak kullanır).
 * - `blank`   → boş satır (sayılmaz).
 * - `garbage` → okunamayan satır: SESSİZCE yutulmaz, `droppedCount` artar.
 *
 * Tek sayısal alan satırı ölçüm satırı SAYILMAZ: iki boyutlu bir tarama noktası
 * değildir ve tek değeri konum sanmak uydurma nokta üretirdi.
 *
 * @returns {{kind:'json'|'row'|'columns'|'blank'|'garbage', values?:number[], names?:string[], delimiter?:string|null}}
 */
export function classifyStreamLine(line) {
  const text = String(line ?? '').trim();
  if (!text) return { kind: 'blank' };
  const first = text[0];
  if (first === '{' || first === '[') return { kind: 'json' };
  const { tokens, delimiter } = splitProfileLine(text);
  if (!tokens.length) return { kind: 'blank' };
  if (tokens.length >= 2 && tokens.every(isNumericToken)) {
    return { kind: 'row', values: tokens.map(Number), delimiter };
  }
  if (looksLikeHeader(tokens)) {
    return { kind: 'columns', names: tokens.map((t) => String(t).trim()), delimiter };
  }
  return { kind: 'garbage', delimiter };
}
