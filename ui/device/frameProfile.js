/**
 * frameProfile.js — Cihazdan akan veride HANGİ ALANLAR var? (saf + testli)
 *
 * Neden ayrı modül: `rawDump.js` baytları gösterir ama "x, y, z, data dışında
 * ne geliyor?" sorusunu yanıtlamaz — operatör 256 KB hex içinden alan adı
 * çıkaramaz. Bu modül gelen satırları çözer ve ÖLÇÜLEN bir alan envanteri
 * basar: her alan için kaç kez geldi, sayı mı metin mi, en küçük/en büyük
 * değer, son değer ve ilk örnek.
 *
 * Kurallar:
 * - Uydurma alan/değer ÜRETİLMEZ: yalnız gerçekten gelen satırlar sayılır.
 *   Çözülemeyen satır `garbageLines` olarak SAYILIR (gizlenmez) ve panel
 *   "ham dökümde görünür" der.
 * - Değişken biçimler (JSON nesne, JSON dizi, başlıklı/başlıksız CSV, tek
 *   değer) aynı envantere yazılır; biçim başına sayaç `shapes`tedir.
 * - Satır sonu gelmeyen cihazda veri `pendingChars` olarak bekler ve panel
 *   bunu söyler (sessizce yutulmaz).
 * - Alan sayısı `FRAME_PROFILE_MAX_FIELDS` ile sınırlıdır ve sınır aşılırsa
 *   panel "liste sınırlandı" der — sessiz kırpma yok.
 *
 * Bayt → metin çözümü `rawDump.js` `base64ToBytes` ile AYNIdır (ikinci bir
 * base64 çözücü yazma).
 */

import { base64ToBytes } from './rawDump.js';
import { FRAME_SPLITTER_MODES, createFrameSplitter } from './frameSplitter.js';
import { DELIMITER_NAMES, looksLikeHeader, splitProfileLine } from './lineFrames.js';

// Satır/ayırıcı/başlık kuralları TEK kaynakta (`lineFrames.js`); buradan
// yeniden dışa açılır ki mevcut çağıranlar ve testler aynı adları okusun.
export {
  DELIMITER_NAMES,
  detectDelimiter,
  looksLikeHeader,
  shiftCompleteLine,
  splitProfileLine,
  takeCompleteLines,
} from './lineFrames.js';

/** Envanterde tutulan en fazla alan (bellek sınırı; aşılırsa söylenir). */
export const FRAME_PROFILE_MAX_FIELDS = 64;

/** Gösterilecek en fazla farklı çerçeve biçimi (gerisi sayaçla toplanır). */
export const FRAME_PROFILE_MAX_SHAPES = 8;

/**
 * Alan başına tutulan farklı sayısal değer sayısı sınırı.
 *
 * Neden: "tekrar eden değer" bir konum sütununun en güçlü kanıtıdır (tarama
 * ızgarası aynı X/Y değerlerini döndürür); manyetik bileşenler ise neredeyse
 * hiç tekrar etmez. Sınır aşılırsa sayı UYDURULMAZ: `uniqueCount: null` +
 * `uniqueSaturated: true` yazılır ("sınırdan fazla").
 */
export const FRAME_PROFILE_MAX_UNIQUE = 512;

/** Örnek/özet metinlerinde tutulan en fazla karakter. */
export const FRAME_PROFILE_SAMPLE_CHARS = 40;

/**
 * Alan imzası ölçümü için tutulan son SAYISAL satır sayısı.
 *
 * Neden: hücre içi gürültü ve anomali tepkisi yalnız EŞLEŞMİŞ satırlardan
 * ölçülebilir (aynı anda gelen X/Y + manyetik). Tek alan toplamları (min/max)
 * bu ölçümü vermez. Sınır bellektir: 1200 satır × 12 alan ≈ 14 bin sayı.
 */
export const FRAME_PROFILE_MAX_ROWS = 1200;

/** Sayı gösterimi: tam sayı olduğu gibi, ondalık en çok 3 hane. */
export function formatProfileNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return String(Number.isInteger(n) ? n : Number(n.toFixed(3)));
}

/** Değeri sayı gibi okunuyor mu (cihaz çoğu zaman `"12.5"` gönderir). */
function numericValue(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function truncate(text, limit = FRAME_PROFILE_SAMPLE_CHARS) {
  const s = String(text ?? '');
  return s.length > limit ? `${s.slice(0, limit)}…` : s;
}

function shapeKeyOfJson(value) {
  if (Array.isArray(value)) return `dizi [${value.length}]`;
  const keys = Object.keys(value || {});
  return truncate(`nesne {${keys.join(', ')}}`, 72);
}

/**
 * Gelen akıştan alan envanteri çıkaran profil.
 *
 * @param {{maxFields?:number, maxShapes?:number}} [options]
 */
export function createFrameProfiler(options = {}) {
  const maxFields = Math.max(1, Math.floor(Number(options.maxFields) || FRAME_PROFILE_MAX_FIELDS));
  const maxShapes = Math.max(1, Math.floor(Number(options.maxShapes) || FRAME_PROFILE_MAX_SHAPES));

  // Çerçeveleme artık `frameSplitter`ta: satır sonu olmayan cihazda JSON/sabit
  // boy/pencere kipi kendi öğrenilir — burada ikinci bir bölme kuralı YOK.
  const splitter = createFrameSplitter(options.splitter);
  const maxRows = Math.max(1, Math.floor(Number(options.maxRows) || FRAME_PROFILE_MAX_ROWS));
  let bytes = 0;
  let frames = 0;
  let binaryFrames = 0;
  /** @type {Map<number, number>} ikili çerçeve boyu → kaç kez */
  const frameSizes = new Map();
  let binarySample = '';
  let headerLines = 0;
  let garbageLines = 0;
  let blankLines = 0;
  let fieldsTruncated = false;
  /** @type {string[]|null} */
  let header = null;
  /** @type {string|null} */
  let delimiter = null;
  /** @type {Map<string, any>} */
  let fields = new Map();
  /** @type {Map<string, {key:string, count:number, sample:string}>} */
  let shapes = new Map();
  /** Gövdesiz sayı dizilerinde arite → alan adları (`#1`, `#2`…) ya da başlık. */
  const arityNames = new Map();
  /** Son sayısal satırlar (alan imzası ölçümü; adlar değişince sıfırlanır). */
  let rowBuffer = [];
  let rowNames = [];
  let rowKey = '';
  /**
   * Satır muslukları — kimlik testi gibi AKIŞI satır satır izleyen tüketiciler
   * için (panel yalnız bağlar). Halka tampondan OKUMAZ: tampon kırpılır, musluk
   * her satırı bir kez görür. Tüketici hatası akışı durdurmaz.
   */
  const rowSinks = new Set();

  /**
   * EŞLEŞMİŞ sayısal satırı sakla. Alan kümesi değişirse tampon SIFIRLANIR:
   * farklı genişlikteki satırlar aynı matriste hizasız olurdu (uydurma sütun
   * yok). Tampon `maxRows` ile sınırlı; taşma blok hâlinde atılır.
   */
  function recordNumericRow(names, values) {
    if (!values.length) return;
    const key = names.join('\u0000');
    if (key !== rowKey) {
      rowKey = key;
      rowNames = names.slice();
      rowBuffer = [];
    }
    rowBuffer.push(values.slice());
    if (rowBuffer.length >= maxRows * 2) rowBuffer.splice(0, rowBuffer.length - maxRows);
    for (const sink of rowSinks) {
      try {
        sink(names.slice(), values.slice());
      } catch (_) {
        // Tüketici hatası akışı/ölçümü durdurmaz; sayaç tutulmaz (gürültü olurdu).
      }
    }
  }

  function fieldFor(name) {
    let f = fields.get(name);
    if (f) return f;
    if (fields.size >= maxFields) {
      fieldsTruncated = true;
      return null;
    }
    f = {
      name,
      count: 0,
      numericCount: 0,
      textCount: 0,
      emptyCount: 0,
      min: null,
      max: null,
      first: null,
      prev: null,
      upSteps: 0,
      downSteps: 0,
      sameSteps: 0,
      /** @type {Set<number>} */
      unique: new Set(),
      uniqueSaturated: false,
      last: '',
      lastKind: 'boş',
      sample: '',
    };
    fields.set(name, f);
    return f;
  }

  function recordValue(name, value) {
    const f = fieldFor(name);
    if (!f) return;
    f.count += 1;
    if (value === null || value === undefined || String(value).trim() === '') {
      f.emptyCount += 1;
      f.last = '';
      f.lastKind = 'boş';
      return;
    }
    const n = numericValue(value);
    if (n !== null) {
      f.numericCount += 1;
      f.min = f.min === null ? n : Math.min(f.min, n);
      f.max = f.max === null ? n : Math.max(f.max, n);
      if (f.first === null) f.first = n;
      // Yön adımları: konum sütunu ızgara boyunca ilerler, manyetik bileşen
      // salınır. Karşılaştırma ARDIŞIK sayısal değerler arasındadır (boş/metin
      // değer zinciri keser) — bu yüzden sayaç "kaç örnek" değil "kaç adım"dır.
      if (f.prev !== null) {
        if (n > f.prev) f.upSteps += 1;
        else if (n < f.prev) f.downSteps += 1;
        else f.sameSteps += 1;
      }
      f.prev = n;
      if (!f.uniqueSaturated) {
        f.unique.add(n);
        if (f.unique.size > FRAME_PROFILE_MAX_UNIQUE) {
          f.unique.clear();
          f.uniqueSaturated = true;
        }
      }
      f.last = formatProfileNumber(n);
      f.lastKind = 'sayı';
      return;
    }
    const text = truncate(
      typeof value === 'object' ? JSON.stringify(value) : String(value)
    );
    f.textCount += 1;
    if (!f.sample) f.sample = text;
    f.last = text;
    f.lastKind = 'metin';
  }

  function noteShape(key, sample) {
    const existing = shapes.get(key);
    if (existing) {
      existing.count += 1;
      return;
    }
    if (shapes.size >= maxShapes) {
      // Yeni biçim için yer yok: en küçük kovaya "diğer" olarak eklenir.
      const other = shapes.get('diğer biçimler');
      if (other) other.count += 1;
      else shapes.set('diğer biçimler', { key: 'diğer biçimler', count: 1, sample: '' });
      return;
    }
    shapes.set(key, { key, count: 1, sample: truncate(sample, 60) });
  }

  /** Gövdesiz dizide arite için ad listesi (başlık varsa başlık kazanır). */
  function namesForArity(arity) {
    if (header && header.length === arity) return header;
    const cached = arityNames.get(arity);
    if (cached) return cached;
    const names = Array.from({ length: arity }, (_, i) => `#${i + 1}`);
    arityNames.set(arity, names);
    return names;
  }

  /**
   * Başlık ADAYI: ancak bir SONRAKİ aynı genişlikte sayısal satırla onaylanırsa
   * başlık olur. "cihaz hazır" gibi bir açılış cümlesi veri satırıyla
   * eşleşmediği için alan adına dönüşmez (uydurma başlık yok).
   */
  let pendingHeader = null;

  function commitHeader(tokens, d) {
    header = tokens.map((t) => String(t).trim());
    headerLines += 1;
    if (d) delimiter = d;
    pendingHeader = null;
  }

  /** Onaylanmayan aday başlık: cümle/etiket sayılır (alan açılmaz). */
  function dropPendingHeader() {
    if (!pendingHeader) return;
    pendingHeader = null;
    garbageLines += 1;
  }

  function absorbDataTokens(tokens, d, sample) {
    frames += 1;
    noteShape(`satır ${tokens.length} alan`, sample);
    const names = header && header.length === tokens.length ? header : namesForArity(tokens.length);
    if (d) delimiter = delimiter || d;
    tokens.forEach((token, i) => recordValue(names[i] || `#${i + 1}`, token));
    // Alan imzası ölçümü için EŞLEŞMİŞ satır: yalnız tamamen sayısal satırlar
    // (metin/boş alan satırı ortalamaya sokulmaz).
    const nums = tokens.map(numericValue);
    if (nums.every((v) => v !== null)) {
      recordNumericRow(tokens.map((_, i) => names[i] || `#${i + 1}`), nums);
    }
  }

  function absorbLine(rawLine) {
    const line = String(rawLine ?? '').trim();
    if (!line) {
      blankLines += 1;
      return;
    }
    // 1) JSON (nesne ya da dizi) — cihaz çoğu zaman satır başına bir JSON yollar.
    const first = line[0];
    if (first === '{' || first === '[') {
      let value = null;
      let parsed = false;
      try {
        value = JSON.parse(line);
        parsed = true;
      } catch (_) {
        // Bozuk JSON: ayırıcı yoluyla okunabiliyorsa okunur (aşağıda).
      }
      if (parsed) {
        if (pendingHeader) {
          const isArray = Array.isArray(value);
          const arity = isArray ? value.length : Object.keys(value || {}).length;
          const numericArray = isArray && value.every((v) => numericValue(v) !== null);
          if (numericArray && arity === pendingHeader.tokens.length) {
            commitHeader(pendingHeader.tokens, pendingHeader.delimiter);
          } else {
            dropPendingHeader();
          }
        }
        frames += 1;
        noteShape(shapeKeyOfJson(value), line);
        if (Array.isArray(value)) {
          const names = namesForArity(value.length);
          value.forEach((v, i) => recordValue(names[i] || `#${i + 1}`, v));
          const nums = value.map(numericValue);
          if (nums.every((v) => v !== null)) recordNumericRow(names, nums);
        } else {
          for (const [key, v] of Object.entries(value)) recordValue(key, v);
          const entries = Object.entries(value);
          const nums = entries.map(([, v]) => numericValue(v));
          if (nums.every((v) => v !== null)) recordNumericRow(entries.map(([k]) => k), nums);
        }
        return;
      }
    }
    // 2) Ayırıcılı satır (CSV / boşluk).
    const { tokens, delimiter: d } = splitProfileLine(line);
    if (tokens.length === 0) {
      blankLines += 1;
      return;
    }
    if (tokens.length === 1) {
      dropPendingHeader();
      const n = numericValue(tokens[0]);
      if (n === null) {
        garbageLines += 1;
        return;
      }
      frames += 1;
      noteShape('tek değer', line);
      recordValue('#1', n);
      return;
    }

    const allNumeric = tokens.every((t) => numericValue(t) !== null);
    const hasNumeric = tokens.some((t) => numericValue(t) !== null);
    if (pendingHeader) {
      // Onay: aynı genişlik + en az bir sayısal alan (durum/metin kolonlu
      // tablolar da onaylar; sayısız cümle satırı onaylamaz).
      if (hasNumeric && tokens.length === pendingHeader.tokens.length) {
        commitHeader(pendingHeader.tokens, pendingHeader.delimiter);
      } else {
        dropPendingHeader();
      }
    }
    // Başlık yokken sayısal olmayan çok alanlı satır veri DEĞİLDİR (cümle/etiket).
    if (!header && !allNumeric && looksLikeHeader(tokens)) {
      pendingHeader = { tokens, delimiter: d };
      return;
    }
    if (!header && !allNumeric) {
      garbageLines += 1;
      return;
    }
    absorbDataTokens(tokens, d, line);
  }

  /** İkili çerçeve: alan adı UYDURULMAZ; boy ve ham örnek sayılır. */
  function absorbBinaryFrame(frame) {
    binaryFrames += 1;
    const size = frame?.bytes?.length || 0;
    frameSizes.set(size, (frameSizes.get(size) || 0) + 1);
    if (!binarySample && size > 0) {
      binarySample = [...frame.bytes.subarray(0, 16)]
        .map((b) => b.toString(16).padStart(2, '0'))
        .join(' ');
    }
  }

  function absorbFrame(frame) {
    if (!frame) return;
    if (
      frame.mode === FRAME_SPLITTER_MODES.LINE ||
      frame.mode === FRAME_SPLITTER_MODES.JSON
    ) {
      absorbLine(frame.text);
      return;
    }
    absorbBinaryFrame(frame);
  }

  return {
    /** Ham bayt parçası (testler ve metin yolu). */
    pushBytes(bytesIn) {
      const list = bytesIn instanceof Uint8Array ? bytesIn : new Uint8Array(bytesIn || []);
      if (!list.length) return 0;
      bytes += list.length;
      for (const f of splitter.pushBytes(list)) absorbFrame(f);
      return list.length;
    },
    /** base64 (bt-data olayı) → çerçeveler → alanlar. */
    pushBase64(b64) {
      return this.pushBytes(base64ToBytes(b64));
    },
    /**
     * Satır musluğu: her EŞLEŞMİŞ sayısal satır (`names`, `values`) tüketiciye
     * gider. Dönen fonksiyon aboneliği bırakır. `reset()` muslukları SİLMEZ
     * (abone panel yaşamı boyunca kalır).
     * @param {(names:string[], values:number[]) => void} fn
     * @returns {() => void}
     */
    onRow(fn) {
      if (typeof fn !== 'function') return () => {};
      rowSinks.add(fn);
      return () => rowSinks.delete(fn);
    },
    /** Metin parçası (testler, metin tabanlı cihazlar). */
    pushText(text) {
      const s = String(text ?? '');
      bytes += new TextEncoder().encode(s).length;
      for (const f of splitter.pushText(s)) absorbFrame(f);
      return s.length;
    },
    /** Akış bitti: bekleyen kuyruk çerçeve olarak tüketilir (kayıp yok). */
    flush() {
      for (const f of splitter.flush()) absorbFrame(f);
    },
    /** Görünüm için dondurulmuş envanter — panel yalnız bunu basar. */
    snapshot() {
      const fieldRows = [...fields.values()].map((f) => {
        const kind = f.numericCount && f.textCount ? 'karışık' : f.numericCount ? 'sayı' : f.textCount ? 'metin' : 'boş';
        const range =
          f.numericCount > 0
            ? `${formatProfileNumber(f.min)} … ${formatProfileNumber(f.max)}`
            : '—';
        return {
          name: f.name,
          count: f.count,
          kind,
          range,
          last: f.last,
          lastKind: f.lastKind,
          sample: f.sample,
          // Öneri motorunun okuduğu ÖLÇÜLEN sinyaller (uydurma değer yok):
          // aralık, ilk değer, ardışık yön adımları ve tekrar eden değer sayısı.
          numericCount: f.numericCount,
          min: f.min,
          max: f.max,
          first: f.first,
          upSteps: f.upSteps,
          downSteps: f.downSteps,
          sameSteps: f.sameSteps,
          uniqueCount: f.uniqueSaturated ? null : f.unique.size,
          uniqueSaturated: f.uniqueSaturated,
        };
      });
      const split = splitter.stats();
      return {
        frames,
        headerLines,
        garbageLines,
        blankLines,
        bytes,
        pendingChars: split.pendingBytes,
        framing: { mode: split.mode, frameSize: split.frameSize, label: split.modeLabel },
        binaryFrames,
        binarySample,
        frameSizes: [...frameSizes.entries()]
          .slice()
          .sort((a, b) => b[1] - a[1])
          .map(([size, count]) => ({ size, count })),
        header: header ? [...header] : null,
        pendingHeader: pendingHeader ? [...pendingHeader.tokens] : null,
        // Alan imzası ölçümü: son sayısal satırlar + o satırların alan adları.
        rows: rowBuffer.slice(-maxRows).map((r) => r.slice()),
        rowsNames: rowNames.slice(),
        delimiter,
        delimiterName: delimiter ? DELIMITER_NAMES[delimiter] || delimiter : null,
        fields: fieldRows,
        fieldsTruncated,
        maxFields,
        shapes: [...shapes.values()]
          .slice()
          .sort((a, b) => b.count - a.count)
          .map((s) => ({ ...s })),
      };
    },
    reset() {
      splitter.reset();
      bytes = 0;
      frames = 0;
      binaryFrames = 0;
      binarySample = '';
      frameSizes.clear();
      headerLines = 0;
      garbageLines = 0;
      blankLines = 0;
      fieldsTruncated = false;
      header = null;
      delimiter = null;
      fields = new Map();
      shapes = new Map();
      arityNames.clear();
      rowBuffer = [];
      rowNames = [];
      rowKey = '';
    },
  };
}

/**
 * Tek satır özet — bağlanır bağlanmaz "ne geliyor?" sorusunun yanıtı.
 * Alan adları cihazdan geldiği sırayla yazılır (uydurma sıralama yok).
 */
export function profileSummaryText(snapshot) {
  const s = snapshot || {};
  // Karar verilmemişken (pending) "çerçeve aranıyor" satırı bilgi taşımaz.
  const framing =
    s.framing?.label && s.framing.mode !== 'pending'
      ? ` · çerçeve: ${s.framing.label}${s.framing.frameSize ? ` ${s.framing.frameSize} bayt` : ''}`
      : '';
  if (!s.frames) {
    // İkili çerçeve geldiyse "satır yok" demek yanıltırdı: boyu ve sayısı yazılır.
    if (s.binaryFrames > 0) {
      const sizes = (s.frameSizes || []).map((f) => `${f.size} bayt × ${f.count}`).join(' · ');
      const bits = [`${s.binaryFrames} ikili çerçeve`];
      if (sizes) bits.push(sizes);
      bits.push('alan adı yok');
      if (s.pendingChars > 0) bits.push(`${s.pendingChars} bayt tamponda`);
      return `${bits.join(' · ')}${framing}`;
    }
    const bits = ['henüz çözülen satır yok'];
    if (s.bytes > 0) bits.push(`${s.bytes} bayt geldi`);
    if (s.pendingChars > 0) bits.push(`${s.pendingChars} karakter yarım satırda`);
    if (s.garbageLines > 0) bits.push(`${s.garbageLines} çözülemeyen satır`);
    return `${bits.join(' · ')}${framing}`;
  }
  const names = (s.fields || []).map((f) => f.name);
  const bits = [`${s.frames} çerçeve`, `${names.length} alan`];
  const list = names.length ? `: ${names.join(' · ')}` : '';
  const extras = [];
  if (s.binaryFrames > 0) extras.push(`${s.binaryFrames} ikili çerçeve`);
  if (s.garbageLines > 0) extras.push(`${s.garbageLines} çözülemeyen satır`);
  if (s.pendingChars > 0) extras.push(`${s.pendingChars} karakter yarım satırda`);
  const extra = extras.length ? ` · ${extras.join(' · ')}` : '';
  return `${bits.join(' · ')}${list}${extra}${framing}`;
}

/** Biçim satırı: hangi çerçeve biçimi kaç kez geldi (ölçülen sayılar). */
export function profileShapeText(snapshot) {
  const shapes = snapshot?.shapes || [];
  const bits = shapes.map((s) => `${s.key} × ${s.count}`);
  if (snapshot?.binaryFrames > 0) {
    const sizes = (snapshot.frameSizes || []).map((f) => `${f.size} bayt × ${f.count}`).join(' · ');
    bits.push(sizes ? `ikili: ${sizes}` : `${snapshot.binaryFrames} ikili çerçeve`);
  }
  return bits.join(' · ');
}

/**
 * Panelin altına yazdığı uyarı: çözülemeyen/yarım kalan veri varsa söylenir.
 * Uyarı yoksa boş metin döner (panel boş satır basmaz).
 */
export function profileNoteText(snapshot) {
  const s = snapshot || {};
  const bits = [];
  if (s.pendingHeader?.length) {
    bits.push(`başlık adayı veri bekliyor: ${s.pendingHeader.join(' · ')}`);
  }
  if (s.fieldsTruncated) bits.push(`alan listesi ${s.maxFields || FRAME_PROFILE_MAX_FIELDS} ile sınırlandı`);
  if (s.garbageLines > 0) {
    bits.push(`${s.garbageLines} satır bu tabloya giremedi — baytlar ham dökümde duruyor`);
  }
  if (s.framing?.mode === 'chunk') {
    bits.push(
      `ayırıcı öğrenilemedi (sabit kayıt boyu yok) — ${s.framing.frameSize} baytlık pencereler`
    );
  }
  if (s.binaryFrames > 0) {
    bits.push('ikili çerçevede alan adı yok — ham dökümde hex görünümünü kullan');
    if (s.binarySample) bits.push(`ilk baytlar: ${s.binarySample}`);
  }
  if (s.pendingChars > 0) {
    bits.push(`yarım satır/tampon bekliyor (${s.pendingChars} bayt)`);
  }
  return bits.join(' · ');
}
