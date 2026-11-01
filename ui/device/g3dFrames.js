/**
 * g3dFrames.js — 14 baytlık İKİLİ ölçüm çerçevesini çözer (saf + testli).
 *
 * Neden ayrı modül: `frameSplitter`/`frameProfile` metin (satır) akışı için
 * yazıldı; bu cihaz ASCII göndermiyor. Ölçülen çerçeve (operatörün kendi ham
 * dökümü, ~457 çerçeve, offset 0xb990–0xd890):
 *
 *   00 33 50 00 00 | 40 db 67 04 | f6 00 | 3e | f5 00 | 3e
 *      └ sayaç ──┘   └── zaman ──┘  └ K1 ─┘ A1  └ K2 ─┘ A2
 *
 *  - 0–3  sayaç (u32 LE)  : her çerçevede tam +1 (0x5033 … 0x50FF, 0x5100 …)
 *  - 4–7  zaman  (u32 LE) : her çerçevede tam +3600 — birim ÖLÇÜLMEDİ
 *  - 8–9  K1 (u16 LE) · 10 A1 (u8) · 11–12 K2 (u16 LE) · 13 A2 (u8)
 *
 * Kurallar:
 *  - Kanal ADLARI uydurulmaz (`K1/K2/A1/A2`): hangi fiziksel büyüklük olduğu
 *    etiket (uyaran) ölçümü olmadan bilinmiyor — operatör eşler.
 *  - Çerçeve SINIRI sayaca+zamana bakılarak doğrulanır; araya giren kısa
 *    mesajlar (`cd 08 3d 73 0b` gibi) ölçüm satırı sayılmaz, sayılır.
 *  - Hizalama kayarsa ileriye doğru YENİDEN HİZALANIR ve atlanan bayt sayısı
 *    raporlanır — sessiz yutma yok.
 *  - Yeterli kanıt (3 çerçeve) yoksa hiçbir şey iddia edilmez (`detected:false`).
 *
 * Satır biçimi `btStream.collectLegacyRows`in beklediği gibidir: bir kez sütun
 * adları (dizi), sonra her çerçeve için sayı dizisi.
 */

/** Ölçülen çerçeve boyu (bayt). */
export const G3D_FRAME_BYTES = 14;

/** Çerçeve kanıtı için gereken en az çerçeve sayısı. */
export const G3D_MIN_FRAMES = 3;

/** Sütun adları — TEK kaynak (panel/analiz kendi adını yazmaz). */
export const G3D_COLUMNS = Object.freeze(['adim', 'zaman', 'K1', 'K2', 'A1', 'A2']);

/** Yeniden hizalama için ileriye bakılacak en fazla bayt. */
export const G3D_RESYNC_WINDOW = 64;

/** Hiza aranırken iki çerçeve yeter (iddia için `G3D_MIN_FRAMES` gerekir). */
const DETECT_MIN = 2;

const u16 = (b, i) => b[i] | (b[i + 1] << 8);
const u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

/**
 * İki konumun ARDIŞIK çerçeve olup olmadığını ölçer (sayaç +1, zaman ileri).
 * @returns {number} zaman farkı (geçerli değilse -1)
 */
function continuationDelta(bytes, p, q) {
  if (q + G3D_FRAME_BYTES > bytes.length) return -1;
  const seqA = u32(bytes, p);
  const seqB = u32(bytes, q);
  if (seqB !== ((seqA + 1) >>> 0)) return -1;
  const dt = u32(bytes, q + 4) - u32(bytes, p + 4);
  if (!(dt > 0 && dt <= 0x7fffffff)) return -1;
  return dt;
}

/**
 * Akışın başında çerçeve hizasını bulur (saf).
 *
 * Her aday başlangıç için 14 bayt aralıkla EN AZ `DETECT_MIN` çerçeve arar;
 * en uzun hizalı koşuyu veren başlangıcı seçer. Bulunamazsa `-1`.
 *
 * @param {Uint8Array} bytes
 * @returns {number}
 */
export function findFrameStart(bytes) {
  const b = bytes;
  if (!b || b.length < G3D_FRAME_BYTES * DETECT_MIN) return -1;
  let best = -1;
  let bestRun = 0;
  for (let start = 0; start < G3D_FRAME_BYTES; start += 1) {
    let p = start;
    let run = 1;
    let d = -1;
    while (p + G3D_FRAME_BYTES * 2 <= b.length) {
      const step = continuationDelta(b, p, p + G3D_FRAME_BYTES);
      if (step < 0) break;
      if (d < 0) d = step;
      // Zaman adımı SABİT olmalı: sayaç +1 olsa da zaman sıçrarsa çerçeve değil.
      if (step !== d) break;
      run += 1;
      p += G3D_FRAME_BYTES;
    }
    if (run > bestRun) {
      bestRun = run;
      best = start;
    }
  }
  return bestRun >= DETECT_MIN ? best : -1;
}

/**
 * Bir çerçeveyi alanlara ayırır (saf).
 * @returns {{seq:number,time:number,k1:number,k2:number,a1:number,a2:number}}
 */
export function readFrame(bytes, p) {
  return {
    seq: u32(bytes, p),
    time: u32(bytes, p + 4),
    k1: u16(bytes, p + 8),
    k2: u16(bytes, p + 11),
    a1: bytes[p + 10],
    a2: bytes[p + 13],
  };
}

/**
 * Tampondaki çerçeveleri çözer (saf).
 *
 * @param {Uint8Array|number[]} input
 * @param {{start?:number, expectedDelta?:number}} [options]
 *   `start`: bilinen hiza (verilmezse aranır). `expectedDelta`: bilinen zaman
 *   adımı (verilirse yalnız o adım kabul edilir).
 * @returns {{frames:Array<object>, detected:boolean, start:number,
 *   nextOffset:number, skippedBytes:number, resyncs:number}}
 *   `nextOffset`: çözülen çerçevelerden sonraki bayt (kuyruk) — çağıran
 *   tamponu buradan kırpar.
 */
export function decodeG3dFrames(input, options = {}) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || []);
  const start = Number.isInteger(options.start) && options.start >= 0
    ? Math.min(options.start, bytes.length)
    : findFrameStart(bytes);
  if (start < 0) {
    return { frames: [], detected: false, start: -1, nextOffset: 0, skippedBytes: 0, resyncs: 0 };
  }
  const frames = [];
  let skippedBytes = 0;
  let resyncs = 0;
  let delta = Number(options.expectedDelta) > 0 ? Number(options.expectedDelta) : -1;
  let p = start;

  for (;;) {
    if (p + G3D_FRAME_BYTES > bytes.length) break;
    frames.push(readFrame(bytes, p));
    const next = p + G3D_FRAME_BYTES;
    if (next + G3D_FRAME_BYTES > bytes.length) {
      p = next;
      break; // kuyruk: sonraki push'ta tamamlanır
    }
    const step = continuationDelta(bytes, p, next);
    if (step > 0 && (delta < 0 || step === delta)) {
      if (delta < 0) delta = step;
      p = next;
      continue;
    }
    // Hizalama kaydı: ileriye bak, sayaç+zaman tutan ilk konuma atla.
    let found = -1;
    const limit = Math.min(next + G3D_RESYNC_WINDOW, bytes.length - G3D_FRAME_BYTES);
    for (let q = p + 1; q <= limit; q += 1) {
      const s = continuationDelta(bytes, p, q);
      if (s > 0 && (delta < 0 || s === delta)) {
        found = q;
        break;
      }
    }
    if (found < 0) {
      p = next;
      break;
    }
    skippedBytes += Math.max(0, found - next);
    resyncs += 1;
    p = found;
  }

  return {
    frames,
    detected: frames.length >= G3D_MIN_FRAMES,
    start,
    nextOffset: p,
    skippedBytes,
    resyncs,
  };
}

/**
 * Çerçeveleri satır tablosuna çevirir (saf).
 *
 * `adim` = çerçeve SAYACININ ilk çerçeveye göre farkı + 1: sıra numarası
 * uydurulmaz, cihazın kendi sayacından gelir (düşen çerçeve olsa da kaymaz).
 *
 * @param {Array<object>} frames
 * @param {{baseSeq?:number}} [options]
 * @returns {number[][]}
 */
export function g3dRows(frames, options = {}) {
  const list = Array.isArray(frames) ? frames : [];
  if (!list.length) return [];
  const base = Number.isFinite(Number(options.baseSeq)) ? Number(options.baseSeq) : Number(list[0].seq);
  return list.map((f) => [
    Number(f.seq) - base + 1,
    Number(f.time),
    Number(f.k1),
    Number(f.k2),
    Number(f.a1),
    Number(f.a2),
  ]);
}

function concatBytes(a, b) {
  if (!b || b.length === 0) return a;
  if (!a || a.length === 0) return b;
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

/**
 * Bildirim akışı için durum tutan çözücü (base64 parçaları → satırlar).
 *
 * `values()` çıktısı doğrudan `btStream.collectLegacyRows`e verilebilir:
 * ilk öğe sütun adları, sonrası sayı satırları. Aynı çerçeve İKİ KEZ sayılmaz
 * (tüketilen baytlar tampondan kırpılır).
 */
export function createG3dAssembler() {
  let buffer = new Uint8Array(0);
  let locked = false;
  let delta = -1;
  let baseSeq = null;
  let lastSeq = null;
  let lastTime = null;
  let frames = 0;
  let skippedBytes = 0;
  let resyncs = 0;
  let bytesIn = 0;
  const rows = [];

  /** Son çerçeve boyundan kısa artığı tut (çerçeve iki bildirime bölünebilir). */
  function keepTail() {
    const keep = Math.min(buffer.length, G3D_FRAME_BYTES - 1);
    buffer = buffer.subarray(buffer.length - keep);
  }

  function emit(list) {
    if (!list.length) return [];
    if (baseSeq == null) baseSeq = Number(list[0].seq);
    if (delta < 0 && list.length >= 2) delta = Number(list[1].time) - Number(list[0].time);
    const out = g3dRows(list, { baseSeq });
    rows.push(...out);
    frames += list.length;
    const last = list[list.length - 1];
    lastSeq = Number(last.seq);
    lastTime = Number(last.time);
    return out;
  }

  function absorb(bytes) {
    buffer = concatBytes(buffer, bytes);
    const fresh = [];

    // Kilitliyken hiza korunuyor mu? Sayaç+zaman tutmuyorsa yeniden hizala.
    if (locked && buffer.length >= G3D_FRAME_BYTES) {
      const head = readFrame(buffer, 0);
      const continuous = lastSeq == null
        || (head.seq === ((lastSeq + 1) >>> 0) && (delta < 0 || head.time - lastTime === delta));
      if (!continuous) {
        const probe = decodeG3dFrames(buffer, {});
        const skip = probe.start >= 0 ? probe.start : buffer.length;
        skippedBytes += skip;
        resyncs += 1;
        buffer = buffer.subarray(skip);
      }
    }

    if (!locked && buffer.length < G3D_FRAME_BYTES * DETECT_MIN) return fresh;

    const out = decodeG3dFrames(buffer, locked ? { start: 0, expectedDelta: delta } : {});
    if (out.start < 0 || (!locked && !out.detected)) {
      if (!locked) {
        // Hiza BULUNDU ama kanıt eşiği (3 çerçeve) dolmadı: tampon KORUNUR,
        // sonraki bildirimle birlikte yeniden denenir (kırpılırsa çerçeve
        // hiçbir zaman birikmezdi).
        if (out.start >= 0) {
          if (buffer.length > 8192) buffer = buffer.subarray(buffer.length - 4096);
          return fresh;
        }
        // Hiza yok: yalnız son çerçeve boyundan kısa artığı sakla.
        if (buffer.length > G3D_FRAME_BYTES * 4) skippedBytes += buffer.length - (G3D_FRAME_BYTES - 1);
        keepTail();
      }
      return fresh;
    }
    if (!locked) {
      if (out.start > 0) skippedBytes += out.start;
      locked = true;
      buffer = buffer.subarray(out.start);
    }
    skippedBytes += out.skippedBytes;
    resyncs += out.resyncs;
    fresh.push(...emit(out.frames));
    // `nextOffset` ESKİ tampona göredir: hiza kaydırıldıysa o kadar düş.
    const shift = locked && out.start === 0 ? 0 : out.start;
    const consumed = Math.max(0, out.nextOffset - shift);
    buffer = buffer.subarray(Math.min(consumed, buffer.length));
    return fresh;
  }

  return {
    /** base64 bildirim → çözülen YENİ satırlar. */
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
      bytesIn += bytes.length;
      return absorb(bytes);
    },
    pushBytes(input) {
      const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || []);
      if (!bytes.length) return [];
      bytesIn += bytes.length;
      return absorb(bytes);
    },
    /** Akış bu biçim mi (yeterli çerçeve kanıtı var mı)? */
    active() {
      return frames >= G3D_MIN_FRAMES;
    },
    /** `collectLegacyRows`in beklediği biçim: [sütunlar, ...satırlar]. */
    values() {
      return frames > 0 ? [G3D_COLUMNS.slice(), ...rows] : [];
    },
    stats() {
      return {
        binary: frames > 0,
        frameBytes: G3D_FRAME_BYTES,
        frames,
        bytesIn,
        skippedBytes,
        resyncs,
        pendingBytes: buffer.length,
        totalRows: rows.length,
      };
    },
    reset() {
      buffer = new Uint8Array(0);
      locked = false;
      delta = -1;
      baseSeq = null;
      lastSeq = null;
      lastTime = null;
      frames = 0;
      skippedBytes = 0;
      resyncs = 0;
      bytesIn = 0;
      rows.length = 0;
    },
    /** Künye metni — panel kendi cümlesini kurmaz. */
    summary() {
      if (!frames) return 'ikili çerçeve yok';
      const bits = [`${frames} çerçeve · ${G3D_FRAME_BYTES} bayt`];
      if (resyncs) bits.push(`${resyncs} yeniden hizalama`);
      if (skippedBytes) bits.push(`${skippedBytes} bayt mesaj/atık`);
      return bits.join(' · ');
    },
  };
}
