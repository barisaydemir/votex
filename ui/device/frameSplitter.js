/**
 * frameSplitter.js — gelen bayt akışını ÇERÇEVELERE böler (saf + testli).
 *
 * Neden gerekli: `frameProfile.js` satır sonu (\\n) bekler; bazı cihazlar satır
 * sonu göndermez — JSON nesnelerini bitişik yazar ya da sabit uzunlukta ikili
 * kayıtlar yollar. Bu modül kipi KENDİ öğrenir:
 *
 *   1) `line`  — akışta satır sonu göründüyse (\n, \r\n, \r)
 *   2) `json`  — ilk anlamlı bayt `{` ya da `[` ise: dengeli, dizgi-farkında
 *                ayrıştırma (bitişik JSON belgeleri tek tek çıkar)
 *   3) `fixed` — ne satır sonu ne JSON: otokorelasyonla TEKRAR EDEN KAYIT
 *                BOYU öğrenilir (≥ `LEARN_MIN_BYTES` bayt sonrası) ve akış o
 *                boyda parçalanır
 *   4) `chunk` — `LEARN_MAX_BYTES`e kadar boy bulunamazsa: 64 baytlık pencereler
 *                üretilir ve panel "ayırıcı öğrenilemedi" der (sessizce
 *                yutmaz/uydurmaz)
 *
 * Öğrenilen boy OTOKORELASYONLA bulunur: `b[i] === b[i+p]` oranı yüksek olan en
 * küçük p. Bu ölçüt hizalama kaymasına duyarsızdır (pencere başlangıcı kayık
 * olsa da periyot aynıdır); bu yüzden `fixed` kipinde çerçeve SINIRLARI sabit
 * bir faz kadar kayık olabilir — modül bunu iddia etmez, yalnız boyu söyler.
 *
 * Satır/JSON kipinde çerçeve metni `TextDecoder` ile çözülür; ham bayt dökümü
 * (`rawDump.js`) her zaman baytları tuttuğu için çözümleme kaybı veri kaybı
 * değildir.
 */

import { extractCompleteJsonValues } from './btStream.js';

/** Kip kimlikleri — panel kendi sözcüğünü yazmaz, buradan okur. */
export const FRAME_SPLITTER_MODES = Object.freeze({
  PENDING: 'pending',
  LINE: 'line',
  JSON: 'json',
  FIXED: 'fixed',
  CHUNK: 'chunk',
});

/** Kip sözcükleri (özet metinleri). */
export const FRAME_SPLITTER_MODE_LABELS = Object.freeze({
  pending: 'çerçeve aranıyor',
  line: 'satır sonu',
  json: 'bitişik JSON',
  fixed: 'sabit kayıt boyu',
  chunk: 'bölünmüş pencere',
});

/** Öğrenme için gereken en az bayt (tek baytta periyot aramak anlamsız). */
export const LEARN_MIN_BYTES = 64;

/** Öğrenme denemesi bu bayta kadar sürer; sonrasında `chunk` kipine düşer. */
export const LEARN_MAX_BYTES = 4096;

/** Öğrenilebilecek en küçük/en büyük kayıt boyu (bayt). */
export const LEARN_MIN_PERIOD = 4;
export const LEARN_MAX_PERIOD = 256;

/** Otokorelasyon eşiği: güçlü periyot (kayıtlar neredeyse birebir aynı). */
export const LEARN_MATCH_RATIO = 0.95;

/**
 * Zayıf periyot eşiği: gerçek sensör kayıtlarında gövde değişir, yalnız
 * başlık/senkron baytı sabittir. Bu oranın üstünde ayrıca SABİT BİR OFSET
 * aranır: `o, o+p, o+2p…` baytlarının hepsi aynıysa (senkron baytı) boy kabul
 * edilir; sabit sütun yoksa zayıf eşleşme çerçeve kanıtı sayılmaz.
 */
export const LEARN_SYNC_RATIO = 0.6;

/** Öğrenilemezse üretilen pencere boyu. */
export const CHUNK_FALLBACK_BYTES = 64;

/** Baytları birleştirir (küçük tamponlar; `Uint8Array` döner). */
function concatBytes(a, b) {
  if (!a || a.length === 0) return new Uint8Array(b || []);
  if (!b || b.length === 0) return a;
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

/** Tampon ağırlıklı yazdırılabilir metin mi (karar verilmemiş kuyruk için). */
export function isMostlyPrintable(bytes, ratio = 0.9) {
  const list = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (!list.length) return false;
  let printable = 0;
  for (let i = 0; i < list.length; i += 1) {
    const b = list[i];
    if (b === 0x09 || b === 0x0a || b === 0x0d || (b >= 0x20 && b <= 0x7e) || b >= 0x80) printable += 1;
  }
  return printable / list.length >= ratio;
}

/** İlk anlamlı (boşluk olmayan) bayt. */
function firstMeaningful(bytes) {
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (b !== 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d) return b;
  }
  return -1;
}

/**
 * Tekrar eden kayıt boyunu öğrenir (saf — birim testli).
 *
 * En küçük `p` döner: `[LEARN_MIN_PERIOD, LEARN_MAX_PERIOD]` aralığında,
 * tamponda en az üç periyot var ve `b[i] === b[i+p]` oranı
 * `LEARN_MATCH_RATIO` üstünde. Sabit (varyanssız) akışta `0` döner —
 * her periyot "eşleşirdi", bu bir çerçeve kanıtı değildir.
 *
 * @param {Uint8Array} bytes
 * @param {{minPeriod?:number, maxPeriod?:number, matchRatio?:number}} [options]
 * @returns {number} 0 = öğrenilemedi
 */
export function learnPeriod(bytes, options = {}) {
  const list = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const minPeriod = Math.max(2, Math.floor(Number(options.minPeriod) || LEARN_MIN_PERIOD));
  const maxPeriod = Math.max(minPeriod, Math.floor(Number(options.maxPeriod) || LEARN_MAX_PERIOD));
  const ratio = Math.min(1, Math.max(0.5, Number(options.matchRatio) || LEARN_MATCH_RATIO));
  const n = list.length;

  let distinct = 0;
  let first = -1;
  for (let i = 0; i < n; i += 1) {
    if (first < 0) first = list[i];
    else if (list[i] !== first) {
      distinct = 1;
      break;
    }
  }
  if (!distinct) return 0; // düz akış: periyot iddiası yok

  for (let p = minPeriod; p <= Math.min(maxPeriod, Math.floor(n / 3)); p += 1) {
    const limit = n - p;
    let matches = 0;
    for (let i = 0; i < limit; i += 1) if (list[i] === list[i + p]) matches += 1;
    const score = matches / limit;
    if (score >= ratio) return p;
    if (score < LEARN_SYNC_RATIO) continue;
    // Senkron baytı: bir ofsette tüm tekrarlar aynı (en az 3 tekrar).
    for (let offset = 0; offset < p; offset += 1) {
      const value = list[offset];
      let same = true;
      let repeats = 1;
      for (let k = offset + p; k < n; k += p) {
        repeats += 1;
        if (list[k] !== value) {
          same = false;
          break;
        }
      }
      if (same && repeats >= 3) return p;
    }
  }
  return 0;
}

/**
 * Akışı çerçevelere bölen çözümleyici.
 *
 * @param {{minPeriod?:number, maxPeriod?:number, learnMaxBytes?:number,
 *          chunkBytes?:number, mode?:string}} [options]
 */
export function createFrameSplitter(options = {}) {
  const learnMaxBytes = Math.max(LEARN_MIN_BYTES, Math.floor(Number(options.learnMaxBytes) || LEARN_MAX_BYTES));
  const chunkBytes = Math.max(1, Math.floor(Number(options.chunkBytes) || CHUNK_FALLBACK_BYTES));
  let mode = Object.values(FRAME_SPLITTER_MODES).includes(options.mode)
    ? options.mode
    : FRAME_SPLITTER_MODES.PENDING;
  let frameSize = Number(options.frameSize) > 0 ? Math.floor(Number(options.frameSize)) : 0;
  if (
    (mode === FRAME_SPLITTER_MODES.FIXED || mode === FRAME_SPLITTER_MODES.CHUNK) &&
    frameSize <= 0
  ) {
    // Seçilmiş kipte boy yoksa pencere boyuna düş — sıfır boy sonsuz döngü olurdu.
    frameSize = chunkBytes;
  }
  let buffer = new Uint8Array(0);
  let bytesIn = 0;
  let framesOut = 0;
  let droppedBytes = 0;
  // Öğrenme denemesi her baytta değil, tampon `LEARN_MIN_BYTES` kadar büyüdükçe
  // yapılır (4096 bayta kadar her push'ta O(p·n) tarama boşa işti).
  let learnAttemptBytes = 0;
  // Kip kararı akış çözücüsünü kullanır; çerçeve metni AYRI çözücüyle çözülür ki
  // yarım kalan çok baytlı karakter karar durumunu bozmasın.
  let decoder = new TextDecoder('utf-8');
  const frameDecoder = new TextDecoder('utf-8');

  function decodeFrame(bytes) {
    return frameDecoder.decode(bytes);
  }

  function frame(bytes, frameMode) {
    framesOut += 1;
    return { bytes, text: decodeFrame(bytes), mode: frameMode };
  }

  function decide() {
    if (mode !== FRAME_SPLITTER_MODES.PENDING) return;
    if (buffer.length === 0) return;
    for (let i = 0; i < buffer.length; i += 1) {
      if (buffer[i] === 0x0a || buffer[i] === 0x0d) {
        mode = FRAME_SPLITTER_MODES.LINE;
        return;
      }
    }
    const head = firstMeaningful(buffer);
    if (head === 0x7b || head === 0x5b) {
      mode = FRAME_SPLITTER_MODES.JSON;
      return;
    }
    if (buffer.length < LEARN_MIN_BYTES) return;
    if (buffer.length < learnMaxBytes && buffer.length < learnAttemptBytes + LEARN_MIN_BYTES) {
      return; // aynı tamponu tekrar tekrar taramayın
    }
    learnAttemptBytes = buffer.length;
    const period = learnPeriod(buffer, options);
    if (period > 0) {
      mode = FRAME_SPLITTER_MODES.FIXED;
      frameSize = period;
      return;
    }
    if (buffer.length >= learnMaxBytes) {
      mode = FRAME_SPLITTER_MODES.CHUNK;
      frameSize = chunkBytes;
    }
  }

  function drain(limit = Infinity) {
    const out = [];
    for (;;) {
      if (out.length >= limit) break;
      if (mode === FRAME_SPLITTER_MODES.PENDING) {
        decide();
        if (mode === FRAME_SPLITTER_MODES.PENDING) break;
      }
      if (mode === FRAME_SPLITTER_MODES.LINE) {
        let cut = -1;
        let termLen = 1;
        for (let i = 0; i < buffer.length; i += 1) {
          if (buffer[i] === 0x0a) {
            cut = i;
            termLen = 1;
            break;
          }
          if (buffer[i] === 0x0d) {
            cut = i;
            termLen = buffer[i + 1] === 0x0a ? 2 : 1;
            break;
          }
        }
        if (cut < 0) break;
        const lineBytes = buffer.subarray(0, cut);
        buffer = buffer.subarray(cut + termLen);
        out.push(frame(new Uint8Array(lineBytes), FRAME_SPLITTER_MODES.LINE));
        continue;
      }
      if (mode === FRAME_SPLITTER_MODES.JSON) {
        let text = decoder.decode(buffer, { stream: true });
        if (text.indexOf('{') < 0 && text.indexOf('[') < 0) break; // daha fazla bayt bekle
        const start = Math.min(
          ...[text.indexOf('{'), text.indexOf('[')].filter((i) => i >= 0)
        );
        if (start > 0) {
          // JSON dışı baş kısım bayt olarak sayılır (sessizce yutulmaz).
          const junkBytes = new TextEncoder().encode(text.slice(0, start));
          droppedBytes += junkBytes.length;
          text = text.slice(start);
          buffer = new TextEncoder().encode(text);
        }
        const { values, rest, dropped } = extractCompleteJsonValues(text);
        droppedBytes += Number(dropped) || 0;
        buffer = new TextEncoder().encode(rest);
        for (const value of values) {
          const bytes = new TextEncoder().encode(JSON.stringify(value));
          out.push(frame(bytes, FRAME_SPLITTER_MODES.JSON));
        }
        break;
      }
      if (mode === FRAME_SPLITTER_MODES.FIXED || mode === FRAME_SPLITTER_MODES.CHUNK) {
        if (buffer.length < frameSize) break;
        const slice = new Uint8Array(buffer.subarray(0, frameSize));
        buffer = buffer.subarray(frameSize);
        out.push(frame(slice, mode));
        continue;
      }
      break;
    }
    return out;
  }

  return {
    /** Ham bayt parçası → tamamlanan çerçeveler. */
    pushBytes(input) {
      const list = input instanceof Uint8Array ? input : new Uint8Array(input || []);
      if (!list.length) return [];
      bytesIn += list.length;
      buffer = concatBytes(buffer, list);
      return drain();
    },
    /** base64 (bt-data olayı) → çerçeveler. */
    pushBase64(b64) {
      const clean = String(b64 ?? '').replace(/\s+/g, '');
      if (!clean) return [];
      let bin = '';
      try {
        bin = atob(clean);
      } catch (_) {
        return [];
      }
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      return this.pushBytes(bytes);
    },
    /** Metin parçası (testler, metin tabanlı cihazlar). */
    pushText(text) {
      return this.pushBytes(new TextEncoder().encode(String(text ?? '')));
    },
    /** Akış bitti: bekleyen kuyruk tek çerçeve olarak verilir (kayıp yok). */
    flush() {
      decoder.decode();
      if (!buffer.length) return [];
      const out = [];
      if (mode === FRAME_SPLITTER_MODES.LINE || mode === FRAME_SPLITTER_MODES.JSON) {
        const rest = buffer;
        buffer = new Uint8Array(0);
        out.push(frame(rest, mode));
      } else if (mode === FRAME_SPLITTER_MODES.PENDING && isMostlyPrintable(buffer)) {
        // Kip hiç öğrenilmedi ama kuyruk yazdırılabilir: son satır metin olarak verilir.
        const rest = buffer;
        buffer = new Uint8Array(0);
        out.push(frame(rest, FRAME_SPLITTER_MODES.LINE));
      } else {
        // Sabit/pencere kipinde son eksik parça da çerçeve olarak verilir.
        while (buffer.length) {
          const size = mode === FRAME_SPLITTER_MODES.PENDING ? CHUNK_FALLBACK_BYTES : frameSize;
          const slice = new Uint8Array(buffer.subarray(0, size));
          buffer = buffer.subarray(Math.min(size, buffer.length));
          out.push(frame(slice, mode === FRAME_SPLITTER_MODES.PENDING ? FRAME_SPLITTER_MODES.CHUNK : mode));
        }
      }
      decoder = new TextDecoder('utf-8');
      return out;
    },
    /** Öğrenilen kip ve boy (panel özeti buradan okur). */
    stats() {
      return {
        mode,
        modeLabel: FRAME_SPLITTER_MODE_LABELS[mode] || mode,
        frameSize,
        bytesIn,
        framesOut,
        pendingBytes: buffer.length,
        droppedBytes,
        learnFailed: mode === FRAME_SPLITTER_MODES.CHUNK,
      };
    },
    reset() {
      mode = FRAME_SPLITTER_MODES.PENDING;
      frameSize = 0;
      buffer = new Uint8Array(0);
      bytesIn = 0;
      framesOut = 0;
      droppedBytes = 0;
      learnAttemptBytes = 0;
      decoder = new TextDecoder('utf-8');
    },
  };
}

/**
 * Tek satır kip özeti — "cihaz nasıl çerçeveliyor?" sorusunun yanıtı.
 * Öğrenilemediyse bunu açıkça söyler (uydurma kip yok).
 */
export function splitterSummaryText(stats) {
  const s = stats || {};
  const label = FRAME_SPLITTER_MODE_LABELS[s.mode] || s.mode || 'bilinmiyor';
  if (s.mode === FRAME_SPLITTER_MODES.PENDING) {
    return s.pendingBytes > 0
      ? `çerçeve aranıyor · ${s.pendingBytes} bayt tamponda`
      : 'çerçeve aranıyor';
  }
  if (s.mode === FRAME_SPLITTER_MODES.FIXED) return `${label} · ${s.frameSize} bayt`;
  if (s.mode === FRAME_SPLITTER_MODES.CHUNK) return `${label} · ${s.frameSize} bayt (ayırıcı öğrenilemedi)`;
  return label;
}
