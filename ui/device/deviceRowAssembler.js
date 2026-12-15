/**
 * deviceRowAssembler.js — bildirim akışını TEK satır tabanına indirger.
 *
 * İki biçim yan yana yaşar:
 *  - **metin** (eski davranış): `btStream.createBtJsonAssembler` — satır/JSON
 *    gönderen cihazlar (12 alanlı Legacy çıktısı).
 *  - **ikili** (`GLOBAL 3D`): `g3dFrames.createG3dAssembler` — 14 baytlık sabit
 *    çerçeve. Bu biçim metin çözücüsünden geçtiğinde yalnız mojibake üretir.
 *
 * Karar ÖLÇÜMDEN gelir: ikili çözücü en az `G3D_MIN_FRAMES` çerçeve kanıtı
 * bulursa akış ikili kabul edilir ve metin yolu SIFIRLANIR (mojibake satırları
 * ölçüm gibi görünmesin). Kanıt yoksa metin yolu birebir eskisi gibi koşar —
 * yeni modül mevcut cihazların davranışını değiştirmez.
 */

import { createBtJsonAssembler } from './btStream.js';
import { createG3dAssembler, G3D_COLUMNS } from './g3dFrames.js';

/** Akış biçimleri (panel sözcükleri buradan okur). */
export const STREAM_FORMAT = Object.freeze({
  UNKNOWN: 'unknown',
  TEXT: 'text',
  G3D: 'g3d',
});

/** Biçim sözcükleri. */
export const STREAM_FORMAT_LABELS = Object.freeze({
  unknown: 'biçim aranıyor',
  text: 'metin (satır)',
  g3d: 'ikili 14 bayt (GLOBAL 3D)',
});

export function createDeviceRowAssembler() {
  const text = createBtJsonAssembler();
  const g3d = createG3dAssembler();
  let format = STREAM_FORMAT.UNKNOWN;

  return {
    /** base64 bildirim → tamamlanan çerçeveler/satırlar. */
    pushBase64(b64) {
      if (format === STREAM_FORMAT.G3D) return g3d.pushBase64(b64);
      const rows = g3d.pushBase64(b64);
      if (g3d.active()) {
        // İkili akış KANITLANDI: metin yolu bugüne kadar yalnız çöp üretti.
        format = STREAM_FORMAT.G3D;
        text.reset();
        return rows;
      }
      const out = text.pushBase64(b64);
      if (format === STREAM_FORMAT.UNKNOWN && out.length) format = STREAM_FORMAT.TEXT;
      return out;
    },
    /** Ham bayt parçası (testler · kayıt oynatma). */
    pushBytes(input) {
      if (format === STREAM_FORMAT.G3D) return g3d.pushBytes(input);
      const rows = g3d.pushBytes(input);
      if (g3d.active()) {
        format = STREAM_FORMAT.G3D;
        text.reset();
        return rows;
      }
      return [];
    },
    /** Metin parçası (testler · metin tabanlı cihazlar). */
    pushText(value) {
      if (format === STREAM_FORMAT.G3D) return [];
      format = STREAM_FORMAT.TEXT;
      return text.pushText(value);
    },
    /** Akış bitti: metin kuyruğu kapatılır. */
    flush() {
      return format === STREAM_FORMAT.G3D ? [] : text.flush();
    },
    /** `collectLegacyRows` girdisi. */
    values() {
      return format === STREAM_FORMAT.G3D ? g3d.values() : text.values();
    },
    /**
     * Kopyasız görünüm (sıcak yol). Metin biçiminde `btStream` görünümüne
     * devreder; ikili biçimde kopya tabanlı `values()`a düşer.
     */
    length() {
      return format === STREAM_FORMAT.G3D ? g3d.values().length : text.length();
    },
    valuesFrom(start) {
      return format === STREAM_FORMAT.G3D ? g3d.values().slice(start) : text.valuesFrom(start);
    },
    arrivedAtOf(i) {
      return format === STREAM_FORMAT.G3D ? null : text.arrivedAtOf(i);
    },
    /** Demet-farkında etkin zaman (G3D satırlarında yok → null). */
    effectiveAtOf(i) {
      return format === STREAM_FORMAT.G3D ? null : text.effectiveAtOf(i);
    },
    /** Oturum kadansı (ms); G3D biçiminde ölçüm yok → null. */
    cadenceMs() {
      return format === STREAM_FORMAT.G3D ? null : text.cadenceMs();
    },
    /** Metin biçimi için sayaç: ikili kuyruğa geçişte de artar (sıfırlanmaz). */
    generation() {
      return text.generation();
    },
    stats() {
      const base = format === STREAM_FORMAT.G3D
        ? (() => {
          const s = g3d.stats();
          return {
            messageCount: s.totalRows,
            pointCount: s.totalRows,
            byteCount: s.bytesIn,
            droppedCount: 0,
            bufferedChars: 0,
          };
        })()
        : text.stats();
      return {
        ...base,
        format,
        formatLabel: STREAM_FORMAT_LABELS[format] || format,
        binary: format === STREAM_FORMAT.G3D,
        columns: format === STREAM_FORMAT.G3D ? G3D_COLUMNS.slice() : [],
        binarySummary: g3d.summary(),
        binaryStats: g3d.stats(),
      };
    },
    reset() {
      text.reset();
      g3d.reset();
      format = STREAM_FORMAT.UNKNOWN;
    },
    /** Biçim (panel/teşhis). */
    format() {
      return format;
    },
    formatLabel() {
      return STREAM_FORMAT_LABELS[format] || format;
    },
  };
}
