/**
 * rawDump.js — Cihazdan gelen HAM BAYTLARIN dökümü (saf + testli).
 *
 * Neden ayrı modül: `btStream.js` gelen akışı JSON mesajlarına çevirir; protokolü
 * bilinmeyen bir cihazda ise operatörün ilk ihtiyacı "gerçekten ne geliyor?"
 * sorusudur. O soruyu yanıtlayan şey bu modüldür: baytları gösterir, sayaç tutar,
 * gelen veriyi YORUMLAMAZ (uydurma mesaj/nokta üretmez).
 *
 * Kural: halka tampon SINIRLIDIR (son `limitBytes`), ama toplam bayt sayacı
 * kırpılanı da sayar — "kaç bayt geldi" ile "kaçı elimde" ayrı yazılır.
 *
 * Duraklatma GÖRÜNÜMÜ dondurur, akışı değil: duraklatılmışken gelen baytlar
 * tampona yazılır, sayaçlar ilerler ve `pendingWhilePaused` bunu söyler.
 */

/** Halka tampon üst sınırı (bayt). */
export const RAW_DUMP_LIMIT_BYTES = 256 * 1024;

/** Hex görünümünde satır başına bayt. */
export const RAW_DUMP_LINE_BYTES = 16;

/** Kaydetme dosyası uzantısı. */
export const RAW_DUMP_SAVE_EXT = 'txt';

/** Görünüm kipleri. Panel kendi sözcüğünü yazmaz, buradan okur. */
export const RAW_DUMP_MODES = Object.freeze({ TEXT: 'text', HEX: 'hex' });

/** base64 → baytlar (bozuk/boş girdi boş dizi; uydurma bayt yok). */
export function base64ToBytes(b64) {
  const clean = String(b64 ?? '').replace(/\s+/g, '');
  if (!clean) return new Uint8Array(0);
  let bin = '';
  try {
    bin = atob(clean);
  } catch (_) {
    return new Uint8Array(0);
  }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Yazdırılabilir ASCII gösterimi (hex görünümünün sağ kolonu).
 * Yazdırılamayan bayt `.` olur.
 */
export function asciiOf(bytes) {
  let out = '';
  for (const b of bytes) out += b >= 32 && b <= 126 ? String.fromCharCode(b) : '.';
  return out;
}

/**
 * Hex dökümü satırları: `00000000  xx xx …  |ascii|`.
 * @param {Uint8Array} bytes
 * @param {{perLine?:number, offset?:number}} [options]
 * @returns {string[]}
 */
export function hexDumpLines(bytes, options = {}) {
  const list = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const perLine = Math.max(1, Math.floor(Number(options.perLine) || RAW_DUMP_LINE_BYTES));
  const offset = Math.max(0, Math.floor(Number(options.offset) || 0));
  const lines = [];
  for (let i = 0; i < list.length; i += perLine) {
    const row = list.subarray(i, i + perLine);
    const hex = [...row].map((b) => b.toString(16).padStart(2, '0')).join(' ');
    const pad = ' '.repeat(Math.max(0, perLine * 3 - 1 - hex.length));
    lines.push(
      `${(offset + i).toString(16).padStart(8, '0')}  ${hex}${pad}  |${asciiOf(row)}|`
    );
  }
  return lines;
}

/**
 * Ham bayt dökümü halkası.
 *
 * @param {{limitBytes?:number}} [options]
 */
export function createRawDump(options = {}) {
  const limit = Math.max(
    1,
    Math.floor(Number(options.limitBytes) || RAW_DUMP_LIMIT_BYTES)
  );
  /** @type {{bytes:Uint8Array, text:string}[]} */
  let chunks = [];
  let keptBytes = 0;
  let totalBytes = 0;
  let trimmedBytes = 0;
  let pendingWhilePaused = 0;
  let paused = false;
  let decoder = new TextDecoder('utf-8');

  function trim() {
    while (keptBytes > limit && chunks.length > 0) {
      const first = chunks[0];
      const excess = keptBytes - limit;
      if (first.bytes.length <= excess) {
        chunks.shift();
        keptBytes -= first.bytes.length;
        trimmedBytes += first.bytes.length;
      } else {
        // Parçanın başından kırp (bayt ve metin birlikte).
        const cut = first.bytes.length - excess;
        const text = first.text;
        first.bytes = first.bytes.subarray(first.bytes.length - cut);
        first.text = text.length > cut ? text.slice(text.length - cut) : '';
        keptBytes -= excess;
        trimmedBytes += excess;
      }
    }
  }

  /** Gelen parçayı tampona yaz (ham bayt + akış metni). */
  function absorb(bytes) {
    if (!bytes || bytes.length === 0) return 0;
    const copy = new Uint8Array(bytes); // çağıranın tamponu değişmesin
    const text = decoder.decode(copy, { stream: true });
    chunks.push({ bytes: copy, text });
    keptBytes += copy.length;
    totalBytes += copy.length;
    if (paused) pendingWhilePaused += copy.length;
    trim();
    return copy.length;
  }

  return {
    /** base64 (bt-data olayı) → tampon. */
    pushBase64(b64) {
      return absorb(base64ToBytes(b64));
    },
    /** Ham bayt parçası (testler ve metin yolu). */
    pushBytes(bytes) {
      return absorb(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []));
    },
    /** UTF-8 kuyruğunu boşalt (akış bittiğinde çağrılır). */
    flush() {
      chunks.push({ bytes: new Uint8Array(0), text: decoder.decode() });
    },
    /** Baytların birleşik kopyası (görünüm isteği üzerine hesaplanır). */
    bytes() {
      const out = new Uint8Array(keptBytes);
      let at = 0;
      for (const c of chunks) {
        out.set(c.bytes, at);
        at += c.bytes.length;
      }
      return out;
    },
    /** Metin görünümü (akış çözücü; yarım karakter sonraki parçayla tamamlanır). */
    text() {
      return chunks.map((c) => c.text).join('');
    },
    /** Hex görünümü satırları. */
    hexLines(opts = {}) {
      return hexDumpLines(this.bytes(), opts);
    },
    /** Sayacı okuma anındaki dondurulmuş değerler (görünüm bunları basar). */
    stats() {
      return {
        totalBytes,
        keptBytes,
        trimmedBytes,
        pendingWhilePaused,
        paused,
        chunkCount: chunks.length,
        limitBytes: limit,
      };
    },
    pause() {
      paused = true;
    },
    resume() {
      paused = false;
      pendingWhilePaused = 0;
    },
    isPaused() {
      return paused;
    },
    /** Tamponu boşalt (sayaçlar sıfırlanır — temizleme bilinçli bir sıfırdır). */
    clear() {
      chunks = [];
      keptBytes = 0;
      totalBytes = 0;
      trimmedBytes = 0;
      pendingWhilePaused = 0;
      decoder = new TextDecoder('utf-8');
    },
  };
}

/** Döküm başlığı — kaydetme metninin ilk satırları (ölçülen değerler). */
export function rawDumpHeader(fields = {}) {
  const parts = [
    `taşıma: ${fields.transport || 'bilinmiyor'}`,
    fields.port ? `port: ${fields.port}` : '',
    fields.baud ? `baud: ${fields.baud}` : '',
    `paket: ${Number(fields.messageCount) || 0}`,
    `bayt: ${Number(fields.byteCount) || 0}`,
    Number(fields.trimmedBytes) > 0 ? `kırpılan: ${fields.trimmedBytes} bayt (son 256 KB tutuluyor)` : '',
  ].filter(Boolean);
  return [`# Votex cihaz ham dökümü`, `# ${parts.join(' · ')}`].join('\n');
}

/** Görünümün sonunda tutulan metin (karakter) — DOM'a 256 KB basmak kare düşürür. */
export const RAW_DUMP_VIEW_TAIL_CHARS = 12000;

/** Hex görünümünde tutulan son satır sayısı (16 bayt/satır). */
export const RAW_DUMP_VIEW_TAIL_LINES = 400;

/**
 * Ekran için sayı gösterimi: işaretsiz değerler 4 haneye sıfırla tamamlanır
 * (`559` → `0559`); negatif değerde işaretten sonraki hane 4'e tamamlanır
 * (`-45` → `-0045`). 5 haneli değerler olduğu gibi kalır (padStart kesmez).
 * Yalnız EKRAN içindir: kayıt dosyası ve kaydetme metni bunu kullanmaz.
 * @param {number|string} value
 * @returns {string}
 */
export function padDisplayValue(value) {
  const text = String(value);
  const m = /^(-?)(\d+)$/.exec(text);
  if (!m) return text;
  return m[1] + m[2].padStart(4, '0');
}

/**
 * Ham metindeki tam sayı alanlarını ekran için tamamlar.
 * Ondalıklı (`12.5`) ve harf içeren parçalar olduğu gibi kalır.
 * @param {string} text
 * @returns {string}
 */
export function padDisplayText(text) {
  return String(text ?? '').replace(/(?<![\d.])-?\d+(?![\d.])/g, (token) => padDisplayValue(token));
}

/**
 * Görünüm metni (satırlar) — panel yalnız bunu basar.
 *
 * Görünüm SON parçayı gösterir (canlı akışta güncel baytlar okunur); tamponun
 * tamamı `bytes()`/`text()`te durur ve `Kaydet` hepsini yazar. Kırpıldığında
 * bunu AÇIKÇA söyler — sessiz kırpma "veri bu kadar" yanılgısı üretirdi.
 *
 * @param {{mode?:string, text?:string, hexLines?:string[]}} view
 * @param {{tailChars?:number, tailLines?:number}} [options]
 * @returns {string}
 */
export function rawDumpView(view = {}, options = {}) {
  const mode = view.mode === RAW_DUMP_MODES.HEX ? RAW_DUMP_MODES.HEX : RAW_DUMP_MODES.TEXT;
  if (mode === RAW_DUMP_MODES.HEX) {
    const lines = view.hexLines || [];
    const keep = Math.max(1, Math.floor(Number(options.tailLines) || RAW_DUMP_VIEW_TAIL_LINES));
    if (lines.length <= keep) return lines.join('\n');
    const hidden = lines.length - keep;
    return [`… önceki ${hidden} satır görünümde yok (Kaydet tamamını yazar)`, ...lines.slice(lines.length - keep)].join('\n');
  }
  const text = padDisplayText(String(view.text ?? ''));
  const keep = Math.max(1, Math.floor(Number(options.tailChars) || RAW_DUMP_VIEW_TAIL_CHARS));
  if (text.length <= keep) return text;
  return `… önceki ${text.length - keep} karakter görünümde yok (Kaydet tamamını yazar)\n${text.slice(text.length - keep)}`;
}

/**
 * Kaydetme metni: başlık + TAM ham veri. Ekran tamamlaması ve görünüm kırpması
 * burada yoktur; dosya tampondaki baytların metnini birebir taşır.
 */
export function rawDumpSaveText(view = {}, fields = {}) {
  const body = view.mode === RAW_DUMP_MODES.HEX
    ? (view.hexLines || []).join('\n')
    : String(view.text ?? '');
  return [rawDumpHeader(fields), body].filter((part) => part && part.length).join('\n');
}
