/**
 * BLE bildirim akışını tam JSON mesajlarına böler ve Legacy3DMag belgesine derler.
 *
 * Saf modül: DOM/Tauri bağımlılığı yoktur, vitest ile doğrudan test edilir.
 * Cihaz protokolü ne olursa olsun dört akış biçimi desteklenir:
 *   1) Tek parça JSON belgeleri (metadata + scan içeren),
 *   2) Satır mesajları — nesne kayıtları ({time, x, y, ...}),
 *   3) Satır mesajları — sayı dizileri ([t, x, y, z, x_coords, y_coords]),
 *   4) Düz METİN satırları — `-4,943,452,10,6,5,…` (ayırıcı kuralı
 *      `lineFrames.js`; satır türü: sayısal satır, sütun başlığı ya da artık).
 * Parçalanmış (yarım) mesajlar tamamlanana kadar tamponlanır; okunamayan
 * satırlar sessizce yutulmaz (sayaç: droppedCount). Uydurma desen/örüntü
 * üretilmez — yalnızca gerçekten gelen satırlar haritaya girer.
 *
 * Ayrıca satırları canlı 2D ısı haritası noktalarına eşler (legacyRowToHeatPoint);
 * sütun çözümlemesi Rust `parse_outer_and_table` ile birebir aynı takma adları,
 * ısı değeri `analyze.rs::magnitude` ile aynı |B| = hypot(bx,by,bz) kullanır.
 */

import { applyFieldRoles } from "./fieldRoles.js";
import { cellNumber, coordUnit, convertRowsForAnalysis } from "./deviceUnits.js";
import { positionPairEvidence, positionSourceShortText, positionSourceText } from "./positionSource.js";
import { classifyStreamLine, shiftCompleteLine } from "./lineFrames.js";
import { burstEffectiveTimes, createCadenceMeter } from "./cadence.js";

/** Legacy cihaz çıktılarının standart sütun dizilimi (6 sütunlu satırlar için). */
export const LEGACY_STANDARD_COLUMNS = ["time", "x", "y", "z", "x_coords", "y_coords"];

/** CSV heatmap eksen ölçeği: 1 m = 10⁷ piksel (csvOverlay drawAxes ile aynı). */
export const HEAT_PX_PER_M = 1e7;

// Rust parse_outer_and_table ile birebir sütun takma adları.
const B_X_ALIASES = ["bx", "mag_x", "magnetic_x", "field_x"];
const B_Y_ALIASES = ["by", "mag_y", "magnetic_y", "field_y"];
const B_Z_ALIASES = ["bz", "mag_z", "magnetic_z", "field_z"];
// TEK KANALLI SİNYAL: üç eksen yerine tek büyüklük gönderen cihaz (ör. 14 baytlık
// GLOBAL 3D çerçevesi). Kanonik ad `fieldRoles.applyFieldRoles`ten gelir; diğer
// adlar yalnız kendi başlığını taşıyan akışlar içindir (uydurma eşleme yok).
const B_MAG_ALIASES = ["b_mag", "bmag", "b_abs", "b_magnitude"];
const POS_X_ALIASES = ["x_coords", "x_coord", "pos_x", "position_x", "east", "easting"];
const POS_Y_ALIASES = ["y_coords", "y_coord", "pos_y", "position_y", "north", "northing"];
const POS_Z_ALIASES = ["z_coords", "z_coord", "pos_z", "position_z"];
// İvmeölçer (yerçekimi referansı) — YALNIZ adı açıkça söyleyen akışlarda çözülür;
// `#1…#12` gibi adsız kanallarda hangi üçlünün ivme olduğu TAHMİN EDİLMEZ.
const ACC_X_ALIASES = ["acc_x", "ax", "accelerometer_x", "grav_x"];
const ACC_Y_ALIASES = ["acc_y", "ay", "accelerometer_y", "grav_y"];
const ACC_Z_ALIASES = ["acc_z", "az", "accelerometer_z", "grav_z"];

/** Bir JSON değeri tam belge mi (metadata/scan/table içeren)? */
export function isDocMessage(value) {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    ("scan" in value ||
      "table" in value ||
      "metadata" in value ||
      "meta" in value ||
      (Array.isArray(value.data) && ("columns" in value || "rows" in value)))
  );
}

/** Bir JSON değeri ölçüm satırı mı (sayı dizisi ya da düz kayıt nesnesi)? */
export function isPointMessage(value) {
  if (Array.isArray(value)) {
    return value.length > 0 && value.every((v) => typeof v === "number" || v == null || v === "");
  }
  if (value && typeof value === "object") return !isDocMessage(value);
  return false;
}

/**
 * Tampondan tamamlanmış JSON değerlerini çıkarır.
 * Yarım kalan değer `rest` içinde bekler; bozuk/JSON dışı parçalar `dropped`
 * olarak sayılır. Dizgi içi süslü parantezler (ör. "a}b") güvenle atlanır.
 */
export function extractCompleteJsonValues(buffer) {
  const values = [];
  let rest = String(buffer ?? "");
  let dropped = 0;
  for (;;) {
    const start = rest.search(/[[{]/);
    if (start < 0) {
      if (rest.trim().length) dropped += 1; // yalnızca gerçek artık — boşluk değil
      rest = "";
      break;
    }
    if (start > 0) {
      if (rest.slice(0, start).trim().length) dropped += 1;
      rest = rest.slice(start);
    }
    const open = rest[0];
    const close = open === "{" ? "}" : "]";
    let depth = 0;
    let inString = false;
    let escaped = false;
    let end = -1;
    for (let i = 0; i < rest.length; i++) {
      const ch = rest[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') {
        inString = true;
        continue;
      }
      if (ch === open) depth += 1;
      else if (ch === close) {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end < 0) break; // yarım kalan mesaj tamamlanana kadar bekle
    const raw = rest.slice(0, end + 1);
    rest = rest.slice(end + 1);
    try {
      values.push(JSON.parse(raw));
    } catch (_) {
      dropped += 1;
    }
  }
  return { values, rest, dropped };
}

/**
 * BLE/COM bildirim akışı birleştiricisi — base64 bayt parçalarını alır,
 * tamamlanan JSON mesajlarını ve metin (CSV) satır çerçevelerini biriktirir.
 */
export function createBtJsonAssembler() {
  let decoder = new TextDecoder("utf-8");
  let buffer = "";
  // APPEND-ONLY depo: satırlar hiçbir zaman silinmez/kırpılmaz. `arrivedAt`
  // her satırın geliş zamanını (ms) tutar; kuyruk yaşı ve artımlı analiz bunu okur.
  let values = [];
  let arrivedAt = [];
  // Demet-farkında ETKİN zaman: birleştirme bunu okur, `arrivedAt` HAM kalır.
  let effectiveAt = [];
  let lastChunkAt = null;
  const cadence = createCadenceMeter();
  // Her `reset` yeni bir nesil açar: artımlı tüketiciler eski imleci atar.
  let generation = 0;
  let byteCount = 0;
  let droppedCount = 0;
  let pointCount = 0;

  function append(value) {
    values.push(value);
    arrivedAt.push(Date.now());
  }

  /**
   * Bir varış (chunk) kapandı: yeni satırlara etkin zaman yaz, kadansı besle.
   * HAM damga `arrivedAt`ta durur; `effectiveAt` demet içi sırayı koruyarak
   * kadansla geriye serer (son kare varışta, ilki en eskide).
   */
  function commitChunk(chunkAt, before) {
    const added = values.length - before;
    if (added <= 0) return;
    if (lastChunkAt !== null) cadence.sampleGap(chunkAt - lastChunkAt);
    lastChunkAt = chunkAt;
    for (const t of burstEffectiveTimes(chunkAt, added, cadence.cadenceMs())) {
      effectiveAt.push(t);
    }
  }

  /**
   * Tamponun başındaki TAM metin satırlarını çerçeveye çevirir.
   *
   * Neden gerekli: cihazların çoğu JSON değil `-4,943,452,…` satırları yolluyor
   * (ölçüldü: 12 alanlı Legacy çıktısı). Yalnız JSON okuyan birleştirici böyle
   * bir akışın TAMAMINI "bozuk" sayıp atıyordu — ölçüm hattına tek satır
   * girmiyordu. Satır türü kararı TEK kaynakta (`lineFrames.classifyStreamLine`):
   * alan envanteri ile birleştirici aynı satırı aynı şekilde görür.
   */
  function drainLineFrames() {
    const frames = [];
    for (;;) {
      const part = shiftCompleteLine(buffer);
      if (!part) break; // yarım satır: tamponda bekler
      const frame = classifyStreamLine(part.line);
      if (frame.kind === "json") break; // JSON değerini JSON birleştiricisi okur
      buffer = part.rest;
      if (frame.kind === "blank") continue;
      if (frame.kind === "garbage") {
        droppedCount += 1;
        continue;
      }
      // Sütun adı satırı: `collectLegacyRows` bunları başlık olarak kullanır.
      if (frame.kind === "columns") {
        append(frame.names);
        frames.push(frame.names);
        continue;
      }
      append(frame.values);
      pointCount += 1;
      frames.push(frame.values);
    }
    return frames;
  }

  function absorb(text) {
    const chunkAt = Date.now();
    const before = values.length;
    buffer += String(text ?? "");
    const frames = drainLineFrames();
    // JSON birleştirici YALNIZ tamponda JSON başlangıcı varsa koşar: aksi hâlde
    // satır sonu bekleyen metin çerçevesini "artık" sayıp tamponu boşaltırdı
    // (son ölçüm satırı yoksa kaybolurdu). Artık satırlar `drainLineFrames`te
    // zaten sayılır; tamponda kalan şey yarım satırdır ve `flush` onu okur.
    if (/[[{]/.test(buffer)) {
      const r = extractCompleteJsonValues(buffer);
      buffer = r.rest;
      droppedCount += r.dropped;
      if (r.values.length) {
        pointCount += r.values.filter(isPointMessage).length;
        for (const v of r.values) append(v);
        frames.push(...r.values);
      }
    }
    commitChunk(chunkAt, before);
    return frames;
  }

  return {
    /** base64 bildirim katmanı (bt-data olayı) → ham baytlar. */
    pushBase64(b64) {
      const bin = atob(String(b64 ?? "").replace(/\s+/g, ""));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      byteCount += bytes.length;
      return absorb(decoder.decode(bytes, { stream: true }));
    },
    /** Metin parçası (testler ve metin tabanlı cihazlar için). */
    pushText(text) {
      return absorb(text);
    },
    /**
     * UTF-8 kuyruğunu kapatır; yarım kalan JSON reddedilir, tam satır okunur.
     *
     * Satır sonu olmayan son çerçeve ÖNCE ayrılır: `extractCompleteJsonValues`
     * JSON olmayan artığı "bozuk" sayıp tamponu boşalttığı için son ölçüm satırı
     * yoksa kaybolurdu.
     */
    flush() {
      const chunkAt = Date.now();
      const before = values.length;
      buffer += decoder.decode();
      const lastBreak = Math.max(buffer.lastIndexOf("\n"), buffer.lastIndexOf("\r"));
      let tail = "";
      if (lastBreak < 0) {
        tail = buffer;
        buffer = "";
      } else if (lastBreak < buffer.length - 1) {
        tail = buffer.slice(lastBreak + 1);
        buffer = buffer.slice(0, lastBreak + 1);
      }
      const extracted = absorb("");
      if (tail.trim()) {
        const frame = classifyStreamLine(tail);
        if (frame.kind === "row" || frame.kind === "columns") {
          const value = frame.kind === "row" ? frame.values : frame.names;
          append(value);
          if (frame.kind === "row") pointCount += 1;
          extracted.push(value);
        } else if (frame.kind === "json") {
          buffer = tail; // tam JSON değeri: birleştirici okur (yarımı reddedilir)
          extracted.push(...absorb(""));
        } else {
          droppedCount += 1; // okunamayan artık
        }
      }
      if (buffer.length) droppedCount += 1; // yarım kalan JSON / çözülemeyen artık
      buffer = "";
      commitChunk(chunkAt, before);
      return extracted;
    },
    /** Tüm satırların KOPYASI (eski tüketiciler için). Sıcak yol `length`/`valuesFrom` kullanır. */
    values() {
      return values.slice();
    },
    /** Depodaki satır sayısı (salt okunur, kopyasız). */
    length() {
      return values.length;
    },
    /** `start` indeksinden itibaren satırların kopyası — yalnız YENİ satırlar taşınır. */
    valuesFrom(start) {
      return values.slice(Math.max(0, start | 0));
    },
    /** Satırın HAM geliş zamanı (ms), yoksa null. */
    arrivedAtOf(index) {
      return index >= 0 && index < arrivedAt.length ? arrivedAt[index] : null;
    },
    /** Satırın DEMET-FARKINDA etkin zamanı (ms), yoksa null. */
    effectiveAtOf(index) {
      return index >= 0 && index < effectiveAt.length ? effectiveAt[index] : null;
    },
    /** Oturum kadansı (ms) — ölçüm yoksa varsayılan. */
    cadenceMs() {
      return cadence.cadenceMs();
    },
    /** Oturum p90 boşluğu (ms) — yeterli örnek yoksa null. */
    cadenceP90Ms() {
      return cadence.p90Ms();
    },
    /** Kadans örneği sayısı. */
    cadenceCount() {
      return cadence.count();
    },
    /** Nesil: `reset` her çağrıldığında artar; eski artımlı imleç geçersizdir. */
    generation() {
      return generation;
    },
    stats() {
      return {
        messageCount: values.length,
        pointCount,
        byteCount,
        droppedCount,
        bufferedChars: buffer.length,
      };
    },
    reset() {
      decoder = new TextDecoder("utf-8");
      buffer = "";
      values = [];
      arrivedAt = [];
      effectiveAt = [];
      lastChunkAt = null;
      cadence.reset();
      generation += 1;
      byteCount = 0;
      droppedCount = 0;
      pointCount = 0;
    },
  };
}

const normalizeCell = (value) => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  // Okunamayan hücre 0 YAPILMAZ: 0 gerçek bir ölçüm gibi görünür ve bozuk satır
  // haritada sıfır noktasına yerleşirdi. `null` "ölçüm yok" demektir — Rust
  // `cell_f32` null'ı atlar, dönüşüm raporu da satırı nedenle sayar.
  return null;
};

/**
 * Mesajları tek satır tabanına toplar (belge tabloları + kayıtlar + diziler).
 * Sütunlar bilinmiyorsa satır genişliğinden standart Legacy dizilimine düşer.
 * @returns {{ columns: string[], rows: number[][], docMeta: object|null,
 *             segmentRanges: array|null, singleDoc: boolean }}
 */
export function collectLegacyRows(values) {
  const list = Array.isArray(values) ? values.filter((v) => v != null) : [];
  let columns = [];
  const pushColumn = (name) => {
    const s = String(name);
    if (s && !columns.includes(s)) columns.push(s);
  };
  const rows = []; // dizi satırlar
  const records = []; // nesne satırlar
  let docMeta = null;
  let segmentRanges = null;
  let docMessageCount = 0;
  let otherCount = 0;

  const absorbTable = (table) => {
    if (!table || typeof table !== "object") return;
    if (Array.isArray(table.columns)) {
      for (const c of table.columns) if (typeof c === "string") pushColumn(c);
    }
    const data = Array.isArray(table.data)
      ? table.data
      : Array.isArray(table.rows)
        ? table.rows
        : [];
    for (const row of data) {
      if (Array.isArray(row)) {
        rows.push(row);
      } else if (row && typeof row === "object") {
        Object.keys(row).forEach(pushColumn);
        records.push(row);
      }
    }
  };

  for (const value of list) {
    if (Array.isArray(value)) {
      if (value.length && value.every((v) => typeof v === "string")) {
        value.forEach(pushColumn); // sütun başlığı mesajı
      } else {
        rows.push(value);
      }
      otherCount += 1;
      continue;
    }
    if (!isDocMessage(value)) {
      Object.keys(value).forEach(pushColumn);
      records.push(value);
      otherCount += 1;
      continue;
    }
    docMessageCount += 1;
    const meta = value.metadata || value.meta;
    if (meta && typeof meta === "object") docMeta = { ...(docMeta || {}), ...meta };
    if (Array.isArray(value.segment_ranges)) segmentRanges = value.segment_ranges;
    absorbTable(
      value.scan ||
        value.table ||
        (Array.isArray(value.data) || Array.isArray(value.rows)
          ? { columns: value.columns, rows: Array.isArray(value.data) ? value.data : value.rows }
          : null)
    );
  }

  // Satırları tek biçime (dizi) indir — parse_scan_table karışık satır türlerini sevmez.
  for (const rec of records) rows.push(columns.map((c) => normalizeCell(rec[c])));

  let width = columns.length;
  for (const row of rows) width = Math.max(width, row.length);
  if (!columns.length) {
    // Sütun adları bilinmiyorsa satır genişliğinden standart Legacy dizilimine düş.
    // Başlıksız satırların adı `#1…`dir — `frameProfile` alan envanteri de aynı
    // adı basar; operatörün eşlemesi (`#2 → Konum X`) bu yüzden satırlara uyar.
    columns =
      width === LEGACY_STANDARD_COLUMNS.length
        ? [...LEGACY_STANDARD_COLUMNS]
        : Array.from({ length: width }, (_, i) => `#${i + 1}`);
  } else {
    // Başlık daha kısa kaldıysa eksik sütunun adı da KONUMUNDAN gelir.
    while (columns.length < width) columns.push(`#${columns.length + 1}`);
  }
  const data = rows.map((row) => columns.map((_, i) => normalizeCell(row[i])));

  return {
    columns,
    rows: data,
    docMeta,
    segmentRanges,
    singleDoc: docMessageCount === 1 && otherCount === 0,
  };
}

/**
 * Manyetik (Bx/By/Bz) ve konum (x_m/y_m, opsiyonel z_m) sütun indekslerini çözer.
 * Rust `parse_outer_and_table` ile birebir aynı kurallar: B bileşen takma adları
 * yoksa x/y/z manyetik sayılır; konum sütunu yoksa sessiz tahmin üretilmez.
 * Z konumu OPSİYONELDİR (`zm` yoksa -1): kapı ve zorunlu çözüm X/Y'de kalır,
 * Z yalnız eşlenmişse taşınır — kanıtlanmamış Z uydurulmaz.
 * @returns {{ bx: number, by: number, bz: number, xm: number, ym: number, zm: number } | null}
 */
export function resolveLegacyFieldColumns(columns) {
  const lower = (Array.isArray(columns) ? columns : []).map((c) => String(c).toLowerCase());
  const find = (names) => lower.findIndex((c) => names.includes(c));
  // TEK KANAL YOLU: `b_mag` sütunu varsa |B| o sütunun DEĞERİDİR (hypot yok —
  // aynı sütunu üç kez okumak sinyali √3 ile şişirirdi). Konum yine ölçülür:
  // X/Y yoksa nokta üretilmez.
  const bMag = find(B_MAG_ALIASES);
  if (bMag >= 0) {
    let xm = find(POS_X_ALIASES);
    let ym = find(POS_Y_ALIASES);
    if (xm < 0) xm = lower.indexOf("x");
    if (ym < 0) ym = lower.indexOf("y");
    if (xm < 0 || ym < 0) return null;
    if (xm === bMag || ym === bMag) return null;
    const zm = find(POS_Z_ALIASES);
    if (zm >= 0 && (zm === xm || zm === ym || zm === bMag)) return null;
    // |B| eşlenen tek kanaldan ÖLÇÜLÜR. Ayrıca bx/by/bz eksenleri de
    // eşlenmişse vektör KORUNUR (canlı vektör kenarları için); büyüklük yine
    // `bMag` sütunundan gelir — eksenlerden hypot ile ikinci kez hesaplanmaz.
    const bx = find(B_X_ALIASES);
    const by = find(B_Y_ALIASES);
    const bz = find(B_Z_ALIASES);
    const used = new Set([bMag, xm, ym, zm >= 0 ? zm : -1]);
    const axes = bx >= 0 && by >= 0 && bz >= 0
      && new Set([bx, by, bz]).size === 3
      && ![bx, by, bz].some((index) => used.has(index));
    // Eksen yoksa tüketiciler `bMag` bayrağını okuyup tek değeri kullanır.
    return axes
      ? { bx, by, bz, bMag, xm, ym, zm, acc: null }
      : { bx: bMag, by: bMag, bz: bMag, bMag, xm, ym, zm, acc: null };
  }
  const hasB = find(B_X_ALIASES) >= 0;
  // İVMEÖLÇER İSTEĞE BAĞLIDIR: baş (yönelim) için yerçekimi referansı gerekir.
  // Akış ivme sütunu taşımıyorsa indeks `-1` kalır — nokta yine üretilir, baş
  // ölçülemez (`ui/live/heading` kapısı bunu söyler). Uydurma eşleme YOK.
  const ax = find(ACC_X_ALIASES);
  const ay = find(ACC_Y_ALIASES);
  const az = find(ACC_Z_ALIASES);
  const acc = ax >= 0 && ay >= 0 && az >= 0 ? { ax, ay, az } : null;
  let bx;
  let by;
  let bz;
  if (hasB) {
    bx = find(B_X_ALIASES);
    by = find(B_Y_ALIASES);
    bz = find(B_Z_ALIASES);
  } else {
    bx = lower.indexOf("x");
    by = lower.indexOf("y");
    bz = lower.indexOf("z");
  }
  let xm = find(POS_X_ALIASES);
  let ym = find(POS_Y_ALIASES);
  if (xm < 0 && hasB) xm = lower.indexOf("x");
  if (ym < 0 && hasB) ym = lower.indexOf("y");
  if (bx < 0 || by < 0 || bz < 0 || xm < 0 || ym < 0) return null;
  // Aynı kolon hem manyetik hem konum olamaz — sessiz tahmin yok (Rust ile aynı).
  if (bx === xm || by === ym || bz === xm || bz === ym) return null;
  const zm = find(POS_Z_ALIASES);
  if (zm >= 0 && (zm === bx || zm === by || zm === bz || zm === xm || zm === ym)) return null;
  return { bx, by, bz, xm, ym, zm, acc };
}

/**
 * Legacy satırını METRE uzayında ölçüm noktasına çevirir.
 *
 * Tek dönüşüm yeri: ısı haritası (piksel) ve HİBRİT veri ızgarası (metre) aynı
 * satırı buradan okur — ikinci bir sütun çözümü/manyetik hesabı yazılmaz.
 * Manyetik değer analizdeki `magnitude()` ile aynı: |B| = hypot(bx, by, bz).
 *
 * @returns {{x:number,y:number,magnetic:number}|null} konum yoksa null
 */
export function legacyRowVector(row, cols) {
  if (!cols || !Array.isArray(row)) return null;
  // Tek kanallı akışta vektör YOKTUR: üç eksen aynı |B| sütununa işaret eder.
  // Eksenler AYRICA eşlenmişse (bx/by/bz farklı sütunlar) vektör korunur.
  if (Number(cols.bMag) >= 0
    && cols.bx === cols.bMag && cols.by === cols.bMag && cols.bz === cols.bMag) return null;
  const bx = cellNumber(row[cols.bx]);
  const by = cellNumber(row[cols.by]);
  const bz = cellNumber(row[cols.bz]);
  if (bx == null || by == null || bz == null) return null;
  return [bx, by, bz];
}

/**
 * Legacy satırının |B| büyüklüğü — TEK formül.
 */
export function legacyRowMagnitude(row, cols) {
  if (!cols || !Array.isArray(row)) return null;
  // `Number(null) === 0` tuzağı: okunamayan hücre sıfır sayılmaz.
  // TEK KANAL: |B| = sütunun kendi değeri (hypot DEĞİL — aynı sütun üç kez
  // okunursa değer √3 ile şişer).
  if (Number(cols.bMag) >= 0) {
    return cellNumber(row[cols.bMag]);
  }
  const bx = cellNumber(row[cols.bx]);
  const by = cellNumber(row[cols.by]);
  const bz = cellNumber(row[cols.bz]);
  if (bx == null || by == null || bz == null) return null;
  return Math.hypot(bx, by, bz);
}

/**
 * Legacy satırını METRE uzayında ölçüm noktasına çevirir.
 *
 * Tek dönüşüm yeri: ısı haritası (piksel) ve HİBRİT veri ızgarası (metre) aynı
 * satırı buradan okur — ikinci bir sütun çözümü/manyetik hesabı yazılmaz.
 * Manyetik değer analizdeki `magnitude()` ile aynı: |B| = hypot(bx, by, bz).
 * Z OPSİYONELDİR: `cols.zm` yoksa (-1) nokta `z: null` taşır — uydurma 0
 * yazılmaz; DAT dışa aktarımı bu durumda eski 3 sütunda kalır.
 *
 * @returns {{x:number,y:number,z:number|null,magnetic:number}|null} konum yoksa null
 */
export function legacyRowToMeterPoint(row, cols) {
  if (!cols || !Array.isArray(row)) return null;
  const xM = cellNumber(row[cols.xm]);
  const yM = cellNumber(row[cols.ym]);
  const zM = cols.zm != null && cols.zm >= 0 ? cellNumber(row[cols.zm]) : null;
  const magnetic = legacyRowMagnitude(row, cols);
  if (magnetic == null || xM == null || yM == null) return null;
  // Manyetik üçlü KORUNUR: baş (yönelim) kararı `ui/live/heading` için girdidir;
  // |B| tek başına yön vermez. İvme üçlüsü varsa o da taşınır (yoksa alan yok).
  const ax = cols.acc ? cellNumber(row[cols.acc.ax]) : null;
  const ay = cols.acc ? cellNumber(row[cols.acc.ay]) : null;
  const az = cols.acc ? cellNumber(row[cols.acc.az]) : null;
  const acc = ax != null && ay != null && az != null ? [ax, ay, az] : null;
  return {
    x: xM,
    y: yM,
    z: zM,
    magnetic,
    // Manyetik üçlü KORUNUR (baş/yönelim girdisi); |B| yukarıda tek formülden.
    // Tek kanallı akışta üçlü YOKTUR: yalnız ölçülen tek değer taşınır (kalan
    // iki eksen `null` — sıfır yazmak "ölçüldü" gibi okunurdu). Eksenler
    // ayrıca eşlenmişse gerçek üçlü taşınır; |B| yine eşlenen b_mag'dan gelir.
    mag: Number(cols.bMag) >= 0
      && cols.bx === cols.bMag && cols.by === cols.bMag && cols.bz === cols.bMag
      ? [cellNumber(row[cols.bMag]), null, null]
      : [
        cellNumber(row[cols.bx]),
        cellNumber(row[cols.by]),
        cellNumber(row[cols.bz]),
      ],
    acc,
  };
}

/**
 * KONUMSUZ ÖLÇÜM SERİSİ: yalnız ÖLÇÜLEN |B|, ölçüm sırasıyla.
 *
 * Konum kapısı bir kaydı reddettiğinde (çift eğim) harita çizilmez ama veri
 * yok sayılmaz: |B| ölçülmüştür ve seri olarak gösterilebilir. Noktanın x/y'si
 * UYDURULMAZ — burada dönen şey nokta değil, SIRA + büyüklüktür.
 *
 * @returns {{values:number[], cols:object|null}} `values`: ölçülen |B| dizisi
 */
export function legacyRowsToMagSeries(columns, rows, options = {}) {
  const cols = resolveLegacyFieldColumns(columns);
  if (!cols) return { values: [], cols: null };
  const converted = convertRowsForAnalysis(rows, cols, { unit: options.unit });
  const values = [];
  for (const row of converted.rows || []) {
    const value = legacyRowMagnitude(row, cols);
    if (value != null) values.push(value);
  }
  return { values, cols };
}

/**
 * CİHAZ EKSENLERİ: #10 + #12 — ÖLÇÜLEN ham dizi.
 *
 * ANAHTAR ADLARI TARİHSELDİR: dönen `lidar` dizisi #10'u taşır — ölçüme göre
 * #10 MANYETİK PROBDUR (mıknatıs testi), lidar değil. `scan` dizisi #12'yi
 * taşır — #12 lidar ADAYIDIR (kanıtlanmadı). Anahtarlar kayıt dosyalarına
 * (`liveRecording` axes) yazıldığı için adları değiştirilmez; anlam
 * `channelRoles.CHANNEL_SEMANTICS`tedir.
 *
 * Konum kapısı reddettiğinde (#2/#3 = eğim) harita çizilmez ama bu iki kanal
 * hâlâ ölçüdür: aday havuzun eksenleri buradan kurulur. Sütun adı `#N`
 * konumundan gelir (`collectLegacyRows`); adlı sütunda bu kanallar YOKTUR
 * (uydurma eşleme yok — boş dizi döner). Birim çevrimi YOKTUR: havuz aday
 * çerçevedir, metre iddiası taşımaz (`livePool` notu bunu söyler).
 *
 * @returns {{lidar:number[], scan:number[]}}
 */
/** Tarihsel ad: #10 manyetik probdur (`lidar` anahtarına yazılır). */
export const DEVICE_LIDAR_COLUMN = "#10";
/** #12 lidar mesafesi (duvar testiyle ölçüldü · `scan` anahtarına yazılır). */
export const DEVICE_SCAN_COLUMN = "#12";
export function legacyRowsToDeviceAxes(columns, rows) {
  const names = Array.isArray(columns) ? columns.map((c) => String(c)) : [];
  const li = names.indexOf(DEVICE_LIDAR_COLUMN);
  const si = names.indexOf(DEVICE_SCAN_COLUMN);
  const lidar = [];
  const scan = [];
  if (li < 0 && si < 0) return { lidar, scan };
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!Array.isArray(row)) continue;
    if (li >= 0) {
      const v = cellNumber(row[li]);
      if (v != null) lidar.push(v);
    }
    if (si >= 0) {
      const v = cellNumber(row[si]);
      if (v != null) scan.push(v);
    }
  }
  return { lidar, scan };
}

/**
 * Legacy satırını canlı heatmap noktasına çevirir (piksel ölçeği).
 * Gerçek Z eşlenmişse o kullanılır; yoksa eski davranış korunur (z = y) —
 * heatmap dikey eksen etiketleri z aralığından okunur.
 */
export function legacyRowToHeatPoint(row, cols) {
  const point = legacyRowToMeterPoint(row, cols);
  if (!point) return null;
  const zM = Number.isFinite(point.z) ? point.z : point.y;
  return {
    x: point.x * HEAT_PX_PER_M,
    y: point.y * HEAT_PX_PER_M,
    z: zM * HEAT_PX_PER_M,
    magnetic: point.magnetic,
  };
}

/**
 * KONUM KAYNAĞI KAPISI + birim dönüşümü (TEK yer).
 *
 * Harita/ızgara çizmeden ÖNCE eşlenen x/y çiftinin gerçekten konum olup
 * olmadığı ölçülür (`positionSource`): sabit büyüklüklü bir çift dönen
 * vektördür (bu cihazda `#2/#3` = yerçekimi bileşenleri) ve konum diye
 * çizilirse salınımdan "yapı" üretilir. Kapı `ok:false` ise çağıran nokta
 * ÜRETMEZ; yarım çizim yok.
 *
 * @returns {{cols:object|null, converted:object|null, evidence:object|null}}
 */
export function legacyPositionEvidence(columns, rows, options = {}) {
  const cols = resolveLegacyFieldColumns(columns);
  if (!cols) return { cols: null, converted: null, evidence: null };
  // Birim dönüşümü TEK yerde (`deviceUnits`): ısı haritası piksel ölçeği de
  // metre uzayına göre kurulduğu için cm/mm satırları önce metreye çevrilir.
  const converted = convertRowsForAnalysis(rows, cols, { unit: options.unit });
  const list = converted.rows || [];
  const evidence = positionPairEvidence({
    xs: list.map((row) => cellNumber(row[cols.xm])),
    ys: list.map((row) => cellNumber(row[cols.ym])),
  });
  return { cols, converted, evidence };
}

/**
 * HANGİ ÇİZİM YOLU KAPIYI AÇAR — TEK karar ("harita modu", operatör 2026-10-29).
 *
 * Kapı (`positionSource`) çiftin konum olduğunu ÖLÇER; reddettiğinde ne
 * yapılacağı çağırana aittir:
 *   - HİBRİT/DİK yolu kapıyı DİNLER (yanlış konumdan yapı üretmek daha pahalı),
 *   - CANLI ekran noktaları çizer (`allowUnmeasuredPosition: true`) çünkü nokta
 *     üretmemek ölçümü tamamen görünmez yapıyordu; metre gösterimi açıktır
 *     (`positionDrawPolicy.scaleClaim = true`, 2026-11-17 operatör kararı).
 *
 * Bayrağı varsayılan AÇIK yapma: sessizce "her veri konumdur" demek olurdu.
 */
export const LIVE_MAP_MODE = Object.freeze({ allowUnmeasuredPosition: true });

/** Satır tabanını heatmap noktalarına çevirir (çözümlenemeyen satırlar atlanır). */
export function legacyRowsToHeatPoints(columns, rows, options = {}) {
  const { cols, converted, evidence } = legacyPositionEvidence(columns, rows, options);
  if (!cols || !converted) return [];
  if (evidence?.ok === false && options.allowUnmeasuredPosition !== true) return [];
  const points = [];
  for (const row of converted.rows || []) {
    const p = legacyRowToHeatPoint(row, cols);
    if (p) points.push(p);
  }
  return points;
}

/**
 * Satır tabanını METRE uzayındaki ölçüm noktalarına çevirir.
 * HİBRİT veri-yerlisi ızgarasının girdisi (`ui/hybrid/dataGrid.js`).
 * Konum/manyetik kolonları okunamıyorsa ya da konum kaynağı çift KONUM DEĞİLSE
 * boş dizi — ızgara uydurulmaz.
 */
export function legacyRowsToMeterPoints(columns, rows, options = {}) {
  const { cols, converted, evidence } = legacyPositionEvidence(columns, rows, options);
  if (!cols || !converted) return [];
  // `allowUnmeasuredPosition` yalnız CANLI harita yolunda açılır (`LIVE_MAP_MODE`).
  if (evidence?.ok === false && options.allowUnmeasuredPosition !== true) return [];
  const points = [];
  for (const row of converted.rows || []) {
    const p = legacyRowToMeterPoint(row, cols);
    if (p) points.push(p);
  }
  return points;
}

/**
 * Canlı heatmap biriktiricisi — mesaj sayısına göre önbellekli nokta üretimi.
 * Sütun bilgisi geç gelirse (başlık mesajı) eşleme geriye dönük uygulanır.
 */
export function createLiveHeatAccumulator(options = {}) {
  // Operatörün alan eşlemesi (varsa) sütunları kanonik ada çevirir; eksik/
  // geçersiz eşleme YARIM uygulanmaz — varsayılan çözüm yürürlükte kalır.
  const fieldRoles = options.fieldRoles && typeof options.fieldRoles === "object" ? options.fieldRoles : null;
  let cachedCount = -1;
  let cachedPoints = [];
  // Artımlı yol için: sütun düzeni ve birim sabitlenmiş olmalı.
  let frozen = null; // { columns: string[] } — ilk tam hesapta kaydedilir
  let cachedGen = null;
  const mapOpts = () => ({
    unit: options.unit,
    // Canlı ısı haritası da "harita modu"nda çizer (aynı bayrak, ikinci
    // kural yok) — konum reddi künyede yazılır, çizim sessizce silinmez.
    allowUnmeasuredPosition: options.allowUnmeasuredPosition === true,
  });
  const isNumericRow = (v) => Array.isArray(v) && v.length > 0
    && v.every((c) => typeof c === "number" || c == null || c === "");
  return {
    /**
     * @param {Array|{length:()=>number, valuesFrom:(i:number)=>Array}} source
     *   dizi ya da `createBtJsonAssembler` görünümü (kopya almadan okur)
     */
    update(source) {
      const isView = !!source && typeof source.valuesFrom === "function";
      const total = isView ? source.length() : Array.isArray(source) ? source.length : 0;
      // Akış sıfırlandıysa (generation değişti) önceki önbellek geçersizdir.
      const gen = isView && typeof source.generation === "function" ? source.generation() : null;
      if (gen !== cachedGen) {
        cachedGen = gen;
        cachedCount = -1;
        frozen = null;
      }
      if (total === cachedCount) return cachedPoints;
      const fromIndex = (start) => (isView ? source.valuesFrom(start) : (Array.isArray(source) ? source.slice(start) : []));
      // ARTIMLI YOL: yalnız YENİ satırlar işlenir. Koşul: önceki tam hesap
      // sonrası sütun düzeni değişmedi (yeni başlık/belge yok), yeni öğeler
      // sayısal satır, ve konum kapısı satır-yerel (canlı mod). Bu durumda
      // satır başına dönüşüm, tam yeniden hesapla aynı noktaları üretir.
      if (frozen && total > cachedCount && cachedCount >= 0
        && options.allowUnmeasuredPosition === true) {
        const newer = fromIndex(cachedCount);
        const tail = newer.every(isNumericRow) ? collectLegacyRows(newer) : null;
        if (tail && tail.rows.length && tail.columns.length <= frozen.columns.length) {
          const padded = tail.rows.map((row) => frozen.columns.map((_, i) => row[i] ?? null));
          cachedPoints = cachedPoints.concat(
            legacyRowsToHeatPoints(frozen.mappedColumns, padded, mapOpts()),
          );
          cachedCount = total;
          return cachedPoints;
        }
        // Koşul sağlanmadı (sayısal olmayan satır ya da yeni sütun): satır
        // atlanmasın diye tam yeniden hesaba düş.
        frozen = null;
      }
      const { columns, rows } = collectLegacyRows(fromIndex(0));
      const mapped = fieldRoles ? applyFieldRoles(columns, fieldRoles) : null;
      const mappedColumns = mapped?.ok ? mapped.columns : columns;
      cachedPoints = legacyRowsToHeatPoints(mappedColumns, rows, mapOpts());
      frozen = { columns, mappedColumns };
      cachedCount = total;
      return cachedPoints;
    },
    /** Analizin son işlediği satır sayısı (kuyruk derinliği = toplam − bu). */
    processedCount() {
      return Math.max(0, cachedCount);
    },
    reset() {
      cachedCount = -1;
      cachedPoints = [];
      frozen = null;
      cachedGen = null;
    },
  };
}

/**
 * Toplanan JSON mesajlarını tek bir Legacy3DMag belgesine derler.
 * Çıktı, Rust `parse_scan_table` şemasına uygun snake_case metadata içerir.
 *
 * KONUM KAYNAĞI KAPISI BURADADIR (0.4.425): DİK haritası da aynı kuraldan geçer —
 * eşlenen `x/y` çifti sabit büyüklüklü bir vektörse (bu cihazda `#2/#3` =
 * yerçekimi bileşenleri) belge ÜRETİLMEZ, motor çağrılmaz ve 2B/3B harita
 * çizilmez. Sebep ÖLÇÜLENDEN gelir (`positionSource`); karar kapıyı çağıran
 * iki yolda AYNI (canlı harita + DİK) — panele ikinci bir eşik yazma.
 *
 * @returns {{ ok: boolean, content?: string, columns?: string[], pointCount: number,
 *   message?: string, reason?: "position", positionNote?: string }}
 */
export function buildLegacyJsonFromMessages(values, options = {}) {
  const list = Array.isArray(values) ? values.filter((v) => v != null) : [];
  if (!list.length) {
    return { ok: false, message: "Canlı akışta henüz veri yok", pointCount: 0 };
  }

  const { columns, rows, docMeta, segmentRanges, singleDoc } = collectLegacyRows(list);
  if (!rows.length) {
    return { ok: false, message: "Akışta ölçüm satırı yok", pointCount: 0 };
  }

  // Metadata — Rust parse tarafı snake_case okur (x_meters / y_meters).
  const meta = {
    device_code: "Legacy3DMagDevice",
    date: new Date().toISOString(),
    ...(docMeta || {}),
  };
  const xMeters = Number(options.xMeters);
  const yMeters = Number(options.yMeters);
  if (meta.x_meters == null && meta.xMeters == null && Number.isFinite(xMeters) && xMeters > 0) {
    meta.x_meters = xMeters;
  }
  if (meta.y_meters == null && meta.yMeters == null && Number.isFinite(yMeters) && yMeters > 0) {
    meta.y_meters = yMeters;
  }

  // Alan eşlemesi (varsa) sütunları kanonik adlara çevirir — Rust ayrıştırıcısı
  // bx/by/bz + x_coords/y_coords adlarını zaten tanır; satır sırası değişmez.
  const mapped = options.fieldRoles ? applyFieldRoles(columns, options.fieldRoles) : null;
  const outColumns = mapped?.ok ? mapped.columns : columns;
  // BİRİM DÖNÜŞÜMÜ — belgeye girmeden ÖNCE, tek yerde. Konum sütunları metreye
  // çevrilir (manyetik bileşenler birimsizdir, dokunulmaz) ve satırlar hakkında
  // sessiz kayıp raporu üretilir (`conversion`).
  //
  // Belge KENDİ birimini söylüyorsa (`coordinate_unit`) seçici onu ezmez: aksi
  // hâlde daha önce metreye çevrilmiş bir belge ikinci kez ölçeklenirdi.
  const declared = String(meta.coordinate_unit ?? "").trim().toLowerCase();
  const requested = ["m", "cm", "mm"].includes(declared) ? declared : options.unit;
  const converted = convertRowsForAnalysis(rows, resolveLegacyFieldColumns(outColumns), {
    unit: requested,
  });
  const unit = coordUnit(requested);
  // `coordinate_unit` BELGEDE YAZILI değerlerin birimidir — dönüşümden sonra
  // metre (ham birimde birim YOK, metre iddia edilmez). Cihazın gönderdiği birim
  // ve uygulanan ölçek ayrıca taşınır.
  meta.coordinate_unit = unit.verified ? "m" : "";
  if (unit.verified && unit.id !== "m") meta.coordinate_input_unit = unit.id;
  if (unit.factor !== 1) meta.coordinate_scale = unit.factor;
  if (!unit.verified) meta.coordinate_unit_verified = false;
  else delete meta.coordinate_unit_verified;
  // KONUM KAYNAĞI: belge kurulmadan ÖNCE ölçülür (birim dönüşümü çoktan koştu,
  // yani çift metredir — eşikler bu birimde). Reddedilen çiftle belge üretmek
  // motoru "eğimden yapı" üretmeye zorlardı.
  const resolvedCols = resolveLegacyFieldColumns(outColumns);
  const positionEvidence = resolvedCols
    ? positionPairEvidence({
      xs: (converted.rows || []).map((row) => cellNumber(row[resolvedCols.xm])),
      ys: (converted.rows || []).map((row) => cellNumber(row[resolvedCols.ym])),
    })
    : null;
  if (positionEvidence?.ok === false) {
    return {
      ok: false,
      reason: "position",
      // Durum satırı/log bu TAM cümleyi yazar; "... haritası çizilmedi" eki
      // kullanıcının bir sonraki adımını (gerçek konum kanalı) söyler.
      message: `${positionSourceText(positionEvidence)} · DİK haritası çizilmedi`,
      positionNote: positionSourceShortText(positionEvidence),
      pointCount: converted.report.rowsOut,
      columns: outColumns,
    };
  }
  const doc = { metadata: meta, scan: { columns: outColumns, data: converted.rows } };
  // segment_ranges yalnızca tek belge akışında anlamlıdır (ek satır geldiyse düşer).
  if (singleDoc && Array.isArray(segmentRanges)) {
    doc.segment_ranges = segmentRanges;
  }

  return {
    ok: true,
    content: JSON.stringify(doc),
    columns: outColumns,
    pointCount: converted.report.rowsOut,
    // Panel "eşleme uygulandı mı, neyi eksik?" sorusunu buradan yanıtlar.
    fieldRoles: mapped ? { ok: mapped.ok, renamed: mapped.renamed, missing: mapped.missing } : null,
    // Dönüşüm raporu: birim, ölçek, kaç satır kullanılabilir, düşen satırın nedeni
    // ve belgede GERÇEKTEN olan alan ölçüsü (yoksa `null` — uydurma yok).
    conversion: { ...converted.report, field: documentFieldSize(meta) },
  };
}

/** Belgedeki alan ölçüsü (metadata'dan); ikisi de yoksa `null` döner. */
function documentFieldSize(meta) {
  const width = Number(meta?.x_meters ?? meta?.xMeters);
  const length = Number(meta?.y_meters ?? meta?.yMeters);
  const okW = Number.isFinite(width) && width > 0;
  const okL = Number.isFinite(length) && length > 0;
  return { widthM: okW ? width : null, lengthM: okL ? length : null };
}

/**
 * Tarama kapsama hesabı — hedef matrisin (rows × cols) hangi karelerinin en az
 * bir ölçüm aldığını, hangilerinin atlandığını çıkarır. Amaç: "kenar boş kaldı"
 * sorununu sahadayken göstermek. Uydurma ölçüm üretilmez; boş kare açıkça
 * boş raporlanır.
 *
 * Hücreler alan tanımından (xMeters/yMeters × origin) bölünür. Alan tanımı yoksa
 * ya da veri alanın tamamen dışındaysa (cihaz mutlak koordinat gönderiyorsa)
 * veri sınırlarına düşülür — bu modda eksik kenar kareleri tespit edilemez;
 * `boundsFromField: false` ile dürüstçe bildirilir.
 *
 * @param {Array<{x:number,y:number}>} points heatmap noktaları (HEAT_PX_PER_M ölçekli)
 * @param {{rows?:number, cols?:number, xMeters?:number, yMeters?:number,
 *          originX?:number, originY?:number}} options
 * @returns {null | {
 *   rows:number, cols:number, totalCells:number, visitedCount:number,
 *   unvisitedCount:number, coverage:number, cellCounts:number[],
 *   unvisited: Array<{row:number, col:number, index:number}>,
 *   outOfFieldCount:number, boundsFromField:boolean,
 *   fieldPx: {xMin:number, xMax:number, yMin:number, yMax:number}
 * }}
 */
export function computeScanCoverage(points, options = {}) {
  const rows = Math.floor(Number(options.rows));
  const cols = Math.floor(Number(options.cols));
  const list = Array.isArray(points)
    ? points.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
    : [];
  if (!(rows > 0) || !(cols > 0) || !list.length) return null;

  const pts = list.map((p) => ({ x: p.x / HEAT_PX_PER_M, y: p.y / HEAT_PX_PER_M }));
  let dMinX = Infinity, dMaxX = -Infinity, dMinY = Infinity, dMaxY = -Infinity;
  for (const p of pts) {
    if (p.x < dMinX) dMinX = p.x;
    if (p.x > dMaxX) dMaxX = p.x;
    if (p.y < dMinY) dMinY = p.y;
    if (p.y > dMaxY) dMaxY = p.y;
  }

  const xMeters = Number(options.xMeters);
  const yMeters = Number(options.yMeters);
  const originX = Number.isFinite(Number(options.originX)) ? Number(options.originX) : 0;
  const originY = Number.isFinite(Number(options.originY)) ? Number(options.originY) : 0;
  const hasField = Number.isFinite(xMeters) && xMeters > 0 && Number.isFinite(yMeters) && yMeters > 0;
  const boundsFromField =
    hasField &&
    pts.some(
      (p) =>
        p.x >= originX && p.x <= originX + xMeters && p.y >= originY && p.y <= originY + yMeters
    );

  let g0x, g1x, g0y, g1y;
  let outOfFieldCount = 0;
  if (boundsFromField) {
    // Alanı hafifçe aşan veri heatmap'ten kaybolmasın diye sınırlar veriyle birleşir;
    // alan tamamen kapsandığında hücreler matris kareleriyle birebir örtüşür.
    g0x = Math.min(originX, dMinX);
    g1x = Math.max(originX + xMeters, dMaxX);
    g0y = Math.min(originY, dMinY);
    g1y = Math.max(originY + yMeters, dMaxY);
    outOfFieldCount = pts.filter(
      (p) =>
        p.x < originX || p.x > originX + xMeters || p.y < originY || p.y > originY + yMeters
    ).length;
  } else {
    g0x = dMinX;
    g1x = dMaxX;
    g0y = dMinY;
    g1y = dMaxY;
  }
  // Tek nokta / sıfır aralık koruması.
  if (g1x - g0x < 1e-9) {
    g0x -= 0.5;
    g1x += 0.5;
  }
  if (g1y - g0y < 1e-9) {
    g0y -= 0.5;
    g1y += 0.5;
  }

  const cellCounts = new Array(rows * cols).fill(0);
  const cellW = (g1x - g0x) / cols;
  const cellH = (g1y - g0y) / rows;
  for (const p of pts) {
    let c = Math.floor((p.x - g0x) / cellW);
    let r = Math.floor((p.y - g0y) / cellH);
    c = Math.min(cols - 1, Math.max(0, c));
    r = Math.min(rows - 1, Math.max(0, r));
    cellCounts[r * cols + c] += 1;
  }

  const unvisited = [];
  let visitedCount = 0;
  for (let i = 0; i < cellCounts.length; i++) {
    if (cellCounts[i] > 0) visitedCount += 1;
    else unvisited.push({ row: Math.floor(i / cols), col: i % cols, index: i });
  }
  const totalCells = rows * cols;
  return {
    rows,
    cols,
    totalCells,
    visitedCount,
    unvisitedCount: totalCells - visitedCount,
    coverage: visitedCount / totalCells,
    cellCounts,
    unvisited,
    outOfFieldCount,
    boundsFromField,
    fieldPx: {
      xMin: g0x * HEAT_PX_PER_M,
      xMax: g1x * HEAT_PX_PER_M,
      yMin: g0y * HEAT_PX_PER_M,
      yMax: g1y * HEAT_PX_PER_M,
    },
  };
}

/**
 * Yürüyüş izi — örnekleri varış sırasına göre tutar; `minStepPx`'den yakın
 * ardışık tekrarları (aynı noktaya tekrar basan çekimler) atar.
 */
export function heatPointsToTrail(points, minStepPx = 0) {
  const trail = [];
  let last = null;
  for (const p of Array.isArray(points) ? points : []) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (last) {
      const step = Math.hypot(p.x - last.x, p.y - last.y);
      if (step <= minStepPx) continue;
    }
    trail.push({ x: p.x, y: p.y });
    last = p;
  }
  return trail;
}
