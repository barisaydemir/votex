/**
 * fieldSignatures.js — cihaz alanlarının ÖLÇÜLEN imzası (saf + testli).
 *
 * Neden: cihaz 12 alan gönderiyor, hat bunların 5'ini kullanıyor; kalan alanların
 * adı firmware'de tanımlı ve depoda belge YOK. Bir alanı "manyetik" diye
 * adlandırmak ancak VERİDEN çıkan imzayla olur. Bu modül o kararın TEK
 * kaynağıdır: `scripts/deviceFieldAudit.mjs` raporu, cihaz rol ekranı ve testler
 * aynı kuralları buradan okur — ikinci bir sınıflandırma yazma.
 *
 * İmzalar:
 *  - `sabit`                      : her kayıtta tek değer (0 gibi) → kullanılmıyor
 *  - `konum`                      : aynı 5 cm hücrede tekrar eden okumaların
 *                                   yayılımı ≤ 3 cm, açıklık ≥ 100 cm VE
 *                                   `positionSource` çifti yürüyüş izi olarak
 *                                   kabul ediyor (dönen çift konum DEĞİL)
 *  - `dönen çift (konum değil)`   : #2/#3 gibi sabit büyüklüklü, yerinde sayan
 *                                   veya dönen çift — bileşenleri oynar, konum değildir
 *  - `manyetik (anomali)`         : #4-#6 üçlüsü, |B| en büyüğü ortancanın > 5 katı
 *  - `sabit büyüklüklü yön vektörü`: #7-#9 üçlüsü, büyüklük CV ≤ %12 ve anomali
 *                                   kanalıyla korelasyon ≤ 0,40 (yön referansı)
 *  - `konum benzeri (kimlik yok)` : konum gibi davranır ama ilk iki koordinat
 *                                   dışında kalan fazlalık — adı YAZILMAZ
 *  - `tanımsız`                   : hiçbir kanıta uymuyor
 *
 * KURAL: kanıt yoksa AD YOK. `measureStreamSignatures` yeterli satır yoksa
 * imza üretmez ve sebebini söyler ("ölçüm yok") — tahmin yazmaz.
 *
 * SIRA ÖNEMLİ: üçlü (7-9) ve anomali (4-6) kanalları, genel "konum benzeri"
 * testinden ÖNCE sınanır. Aksi hâlde dönen bir yön vektörü de hücre içi
 * yayılımı küçük olduğu için yanlışlıkla konum sanılıyordu (ölçüldü).
 */

import { positionPairEvidence } from "./positionSource.js";

/** Konum sayılması için hücre içi yayılım sınırı (cm). */
export const POSITION_MAX_WITHIN_SD = 3;
/** Konum sayılması için asgari açıklık (cm). */
export const POSITION_MIN_RANGE = 100;
/** Anomali kanalı sayılması için |B| zirvesi / ortanca oranı. */
export const MAGNETIC_PEAK_RATIO = 5;
/** "Sabit yön" kanalı: üçlü büyüklük CV sınırı. */
export const TRIAD_MAX_CV = 0.12;
/** "Sabit yön" kanalı: anomali kanalıyla bileşen korelasyon sınırı. */
export const TRIAD_MAX_CROSS_CORR = 0.4;
/** Rapor notu: anomali zirvelerinde beklenen sapma sınırı (destekleyici ölçü). */
export const TRIAD_MAX_Z = 0.9;

/** Tekrar hücresi boyu (cm) — gürültü tabanı bundan okunur. */
export const REPEAT_CELL_CM = 5;
/** Bir hücrenin "tekrar" sayılması için en az okuma sayısı. */
export const REPEAT_MIN_SAMPLES = 4;

/** Arayüzde imza yazmak için gereken en az satır ve tekrar hücresi. */
export const SIGNATURE_MIN_ROWS = 60;
export const SIGNATURE_MIN_REPEAT_CELLS = 4;

// ── küçük yardımcılar ──
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
const sd = (a) => {
  if (a.length < 2) return NaN;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length);
};
const quantile = (a, p) => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const at = Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))));
  return s[at];
};
const median = (a) => quantile(a, 0.5);
const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

/** Pearson korelasyonu (sabit dizide `null` — 0 uydurulmaz). */
export function correlation(x, y) {
  const n = Math.min(x.length, y.length);
  if (n < 3) return null;
  const mx = mean(x.slice(0, n));
  const my = mean(y.slice(0, n));
  let sx = 0;
  let sy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i += 1) {
    const a = x[i] - mx;
    const b = y[i] - my;
    sx += a * a;
    sy += b * b;
    sxy += a * b;
  }
  if (sx <= 0 || sy <= 0) return null;
  return round(sxy / Math.sqrt(sx * sy), 2);
}

/**
 * Dairesel-dairesel korelasyon — SINIRLI [-1,1] yaklaşım: iki açının cos ve sin
 * bileşenlerinin Pearson korelasyonlarının ortalaması. Jammalamadaka formülü
 * tek başına 1'in üstüne çıkabiliyordu (ölçüldü: 9,46) — sınırsız bir sayı
 * "yön takip ediyor" iddiası için kullanılmaz.
 */
export function circularCorrelation(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 3) return null;
  const ca = [];
  const sa = [];
  const cb = [];
  const sb = [];
  for (let i = 0; i < n; i += 1) {
    ca.push(Math.cos(a[i]));
    sa.push(Math.sin(a[i]));
    cb.push(Math.cos(b[i]));
    sb.push(Math.sin(b[i]));
  }
  const r1 = correlation(ca, cb);
  const r2 = correlation(sa, sb);
  if (r1 == null || r2 == null) return null;
  return round((r1 + r2) / 2, 2);
}

/** Kayıt metnini alan satırlarına çevir (bozuk satır sayısıyla). */
export function parseRecording(text) {
  const rows = [];
  let bad = 0;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const nums = line.split(',').map((p) => Number(p.trim()));
    if (nums.length !== 12 || nums.some((v) => !Number.isFinite(v))) {
      bad += 1;
      continue;
    }
    rows.push(nums);
  }
  return { rows, bad };
}

/** Bir kaydın alan bazlı ölçümleri. */
export function auditRecording(rows, { cellCm = REPEAT_CELL_CM } = {}) {
  const n = rows.length;
  const fields = Array.from({ length: 12 }, (_, i) => rows.map((r) => r[i]));
  // Aynı hücrede tekrar eden okumalar = cihazın KENDİ gürültüsü.
  const cells = new Map();
  for (const r of rows) {
    const key = `${Math.round(r[1] / cellCm)}_${Math.round(r[2] / cellCm)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(r);
  }
  const repeated = [...cells.values()].filter((g) => g.length >= REPEAT_MIN_SAMPLES);

  const perField = fields.map((values, i) => {
    const within = repeated.map((g) => sd(g.map((r) => r[i]))).filter(Number.isFinite);
    return {
      field: i + 1,
      min: Math.min(...values),
      max: Math.max(...values),
      mean: round(mean(values)),
      sd: round(sd(values)),
      p05: round(quantile(values, 0.05)),
      p50: round(quantile(values, 0.5)),
      p95: round(quantile(values, 0.95)),
      unique: new Set(values).size,
      integer: values.every(Number.isInteger),
      withinCellSd: round(quantile(within, 0.5)),
      cv: round(sd(values) / Math.abs(mean(values)) || 0, 3),
    };
  });

  // İki üçlü: #4-#6 (Bx/By/Bz) ve #7-#9 (vektör davranışı).
  const mag = rows.map((r) => Math.hypot(r[3], r[4], r[5]));
  const triad2 = rows.map((r) => Math.hypot(r[6], r[7], r[8]));
  const magMean = mean(mag);
  const triad2Mean = mean(triad2);
  const order = [...Array(n).keys()].sort((a, b) => mag[b] - mag[a]);
  const topCount = Math.max(3, Math.round(n * 0.01));
  const zAt = (idxs) => {
    const s = sd(triad2);
    if (!(s > 0)) return null;
    return round(mean(idxs.map((i) => (triad2[i] - triad2Mean) / s)), 2);
  };

  // 20 cm harita: hücre başına ortalamadan korelasyon.
  const grid = new Map();
  for (const r of rows) {
    const key = `${Math.round(r[1] / 20)}_${Math.round(r[2] / 20)}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(r);
  }
  const cellRows = [...grid.values()]
    .filter((g) => g.length >= 3)
    .map((g) => Array.from({ length: 12 }, (_, i) => mean(g.map((r) => r[i]))));
  const cellMag = cellRows.map((r) => Math.hypot(r[3], r[4], r[5]));
  const cellCorr = (pick) => correlation(cellMag, cellRows.map(pick));

  // Hareket yönü (7 örnek pencere): üçlü açısı yönle dönüyor mu?
  const W = 7;
  const heading = [];
  for (let i = 0; i < n; i += 1) {
    const a = Math.max(0, i - W);
    const b = Math.min(n - 1, i + W);
    const dx = fields[1][b] - fields[1][a];
    const dy = fields[2][b] - fields[2][a];
    heading.push({ h: Math.atan2(dy, dx), mag: Math.hypot(dx, dy) });
  }
  const moving = [...Array(n).keys()].filter((i) => heading[i].mag > 5);
  // Açı dizileri BİR KEZ hesaplanır: her örnek için yeniden hesaplamak O(n²)
  // yapıyordu (54k satırlık kayıtta dakikalar).
  const angle = (x, y) => fields[x].map((v, i) => Math.atan2(fields[y][i], v));
  const triadAngles = angle(6, 7);
  const magAngles = angle(3, 4);
  const picked = (angles) => moving.map((i) => angles[i]);
  const movingHeadings = moving.map((i) => heading[i].h);

  return {
    rows: n,
    cells: cellRows.length,
    // Gürültü tabanının kaynağı: aynı 5 cm hücrede en az 4 okuma olan hücre sayısı.
    repeatCells: repeated.length,
    // #2/#3 çiftinin KONUM olup olmadığı — canlı haritanın kullandığı kapının
    // aynısı (ikinci bir eşik yazma). Birim: ham cm → metre.
    position: positionPairEvidence({
      xs: fields[1].map((v) => v / 100),
      ys: fields[2].map((v) => v / 100),
    }),
    fields: perField,
    anomalies: {
      magMedian: round(median(mag)),
      magMax: round(Math.max(...mag)),
      magCv: round(sd(mag) / magMean, 3),
      triadMagnitude: { median: round(median(triad2)), cv: round(sd(triad2) / triad2Mean, 3) },
      triadAtMagPeaksZ: zAt(order.slice(0, topCount)),
      triadAtMagLowsZ: zAt(order.slice(-topCount)),
      // #7-#9 bileşenleri anomali bileşenleriyle korelasyon taşıyor mu?
      triadVsMagComponents: [correlation(fields[6], fields[3]), correlation(fields[7], fields[4]), correlation(fields[8], fields[5])],
      mapCorrelation: {
        triad: [6, 7, 8].map((i) => cellCorr((r) => r[i])),
        field10: cellCorr((r) => r[9]),
        field12: cellCorr((r) => r[11]),
      },
    },
    heading: {
      samples: moving.length,
      triadAngle: circularCorrelation(picked(triadAngles), movingHeadings),
      magAngle: circularCorrelation(picked(magAngles), movingHeadings),
    },
    field12PositionR2: leastSquares(fields[11], [fields[1], fields[2]]),
  };
}

/** En küçük kareler: y ~ 1 + cols → { r2, beta }. */
export function leastSquares(y, cols) {
  const n = y.length;
  if (n < cols.length + 2) return null;
  const m = cols.length;
  const A = Array.from({ length: m + 1 }, () => new Array(m + 1).fill(0));
  const b = new Array(m + 1).fill(0);
  for (let i = 0; i < n; i += 1) {
    const x = [1, ...cols.map((c) => c[i])];
    for (let a = 0; a <= m; a += 1) {
      b[a] += x[a] * y[i];
      for (let c = 0; c <= m; c += 1) A[a][c] += x[a] * x[c];
    }
  }
  const beta = solveLinear(A, b);
  if (!beta) return null;
  const pred = y.map((_, i) => beta[0] + cols.reduce((s, c, j) => s + c[i] * beta[j + 1], 0));
  const my = mean(y);
  const sst = y.reduce((s, v) => s + (v - my) ** 2, 0);
  const sse = y.reduce((s, v, i) => s + (v - pred[i]) ** 2, 0);
  return { r2: round(1 - sse / sst, 3), beta: beta.map((v) => round(v, 3)) };
}

function solveLinear(A, b) {
  const m = A.length;
  const aug = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < m; c += 1) {
    let p = c;
    for (let r = c + 1; r < m; r += 1) if (Math.abs(aug[r][c]) > Math.abs(aug[p][c])) p = r;
    [aug[c], aug[p]] = [aug[p], aug[c]];
    const d = aug[c][c];
    if (Math.abs(d) < 1e-9) return null;
    for (let k = c; k <= m; k += 1) aug[c][k] /= d;
    for (let r = 0; r < m; r += 1) {
      if (r === c) continue;
      const f = aug[r][c];
      for (let k = c; k <= m; k += 1) aug[r][k] -= f * aug[c][k];
    }
  }
  return aug.map((r) => r[m]);
}

/**
 * İmza için kullanılabilir kayıtlar: en az `SIGNATURE_MIN_ROWS` satır.
 * Kısa/boş kayıtlar tek başına birkaç örnekle korelasyonu ve sabitliği
 * çarpıtıyordu (6 satırlık dosya #7-#9'u 0,79 korelasyona çekti).
 */
export function signatureAudits(files) {
  return files
    .map((f) => f.audit)
    .filter((a) => a && a.rows >= SIGNATURE_MIN_ROWS && Array.isArray(a.fields));
}

/**
 * Kayıtların TAMAMINA bakarak alan imzası (tek dosyada yanılabilir).
 *
 * @param {Array<{audit:object}>} files
 * @param {number} fieldIndex 1..12
 */
export function fieldSignature(files, fieldIndex) {
  const audits = signatureAudits(files);
  // Kullanılabilir kayıt yoksa da AD YOK: dosya varsa "tanımsız", hiç yoksa "—".
  if (!audits.length) return files.length ? "tanımsız" : "—";
  const per = audits.map((a) => a.fields[fieldIndex - 1]);
  if (per.every((f) => f.unique === 1)) return "sabit";

  // ÜÇLÜ KANITI ÖNCE: #7-#9 dönen bir yön vektörüdür; hücre içi yayılımı
  // küçük olduğu için genel konum testi onu yanlışlıkla "konum" sayıyordu.
  if (fieldIndex >= 7 && fieldIndex <= 9) {
    const triadCv = median(audits.map((a) => a.anomalies.triadMagnitude?.cv ?? 1));
    // Tipik kayıt: tek bir oturumun aykırı korelasyonu ortak imzayı bozmasın.
    const crossCorr = median(
      audits.map((a) =>
        Math.max(...(a.anomalies.triadVsMagComponents ?? [0]).map((v) => Math.abs(v ?? 0))),
      ),
    );
    if (triadCv <= TRIAD_MAX_CV && crossCorr <= TRIAD_MAX_CROSS_CORR) return "sabit büyüklüklü yön vektörü";
  }

  // ANOMALİ ÜÇLÜSÜ: #4-#6 sıfır merkezli, zirveli anomali kanalıdır.
  const magMax = Math.max(...audits.map((a) => a.anomalies.magMax ?? 0));
  const magMedian = median(audits.map((a) => a.anomalies.magMedian ?? 0));
  if (fieldIndex >= 4 && fieldIndex <= 6 && magMedian > 0 && magMax > MAGNETIC_PEAK_RATIO * magMedian) {
    return "manyetik (anomali)";
  }

  // #2/#3 çifti: canlı harita kapısı reddediyorsa "konum" YAZMA. Kanıt
  // `positionSource.positionPairEvidence`ten gelir (dönen/yerinde çift).
  if (fieldIndex === 2 || fieldIndex === 3) {
    const rejected = audits.filter((a) => a.position && a.position.ok === false).length;
    if (rejected > audits.length / 2) return "dönen çift (konum değil)";
  }

  const posLike = (i) => {
    const pan = audits.map((a) => a.fields[i - 1]);
    const hits = pan.filter(
      (f) => f.withinCellSd != null && f.withinCellSd <= POSITION_MAX_WITHIN_SD && f.max - f.min >= POSITION_MIN_RANGE,
    ).length;
    return hits > audits.length / 2;
  };
  if (posLike(fieldIndex)) {
    // Konum gibi davranan ilk İKİ alan koordinattır (profil de #2/#3'ü öyle eşler);
    // fazladan konum-benzeri bir alan varsa adı UYDURULMAZ.
    const positional = Array.from({ length: 12 }, (_, i) => i + 1).filter(posLike);
    return positional.indexOf(fieldIndex) < 2 ? "konum" : "konum benzeri (kimlik yok)";
  }
  return "tanımsız";
}

function fmt(v, digits = 2) {
  if (v == null || Number.isNaN(v)) return "—";
  return String(Number.isInteger(v) ? v : Number(v).toFixed(digits)).replace(".", ",");
}

/** Toplu özet satırı: alanın tüm kayıtlardaki aralığı ve tipik ölçüleri. */
export function combinedFieldRows(files) {
  return Array.from({ length: 12 }, (_, i) => {
    const idx = i + 1;
    const per = files.map((f) => f.audit.fields[i]);
    return {
      field: idx,
      min: Math.min(...per.map((f) => f.min)),
      max: Math.max(...per.map((f) => f.max)),
      withinCellSd: round(median(per.map((f) => f.withinCellSd).filter((v) => v != null))),
      cv: round(median(per.map((f) => f.cv ?? 0)) * 100, 0),
      integer: per.every((f) => f.integer),
      signature: fieldSignature(files, idx),
    };
  });
}

/** İmza → insan cümlesi (panel kendi sözcüğünü kurmaz). */
export const SIGNATURE_LABELS = Object.freeze({
  "sabit": "sabit · hep aynı değer",
  "konum": "konum",
  "dönen çift (konum değil)": "dönen çift (konum değil)",
  "manyetik (anomali)": "manyetik (anomali)",
  "sabit büyüklüklü yön vektörü": "sabit büyüklüklü yön vektörü",
  "konum benzeri (kimlik yok)": "konum benzeri (kimlik yok)",
  "tanımsız": "tanımsız",
});

/** İmza metni (bilinmeyen imzada ham değer — uydurma sözcük yok). */
export function signatureLabel(signature) {
  return SIGNATURE_LABELS[signature] || String(signature ?? "");
}

/** Ölçüm yokken yazılan cümle — alan ADI bu durumda asla yazılmaz. */
export const NO_SIGNATURE_TEXT = "ölçüm yok";

/**
 * AKIŞTAN ölçüm: son N satırı 12 alanlık matrise oturtup aynı kuralları koşar.
 *
 * `rows` ham akışın sayısal satırlarıdır (`frameProfile` son N satırı tutar).
 * Sütun sayısı 12 değilse alan sırası yine korunur: `#1…#N`. Eksik sütun
 * UYDURULMAZ; 5'ten az sütun ya da yetersiz satır varsa imza üretilmez.
 *
 * @param {{names?:string[], rows?:Array<number[]>}} [input]
 * @returns {{measured:boolean, reason:string, rows:number, cells:number,
 *   fields:Array<{name:string, index:number, signature:string|null, label:string,
 *     samples:number, note:string}>}}
 */
export function measureStreamSignatures({ names = [], rows = [] } = {}) {
  const namesList = (Array.isArray(names) ? names : []).map((n, i) => {
    const s = String(n ?? "").trim();
    return s || `#${i + 1}`;
  });
  const width = namesList.length;
  const cleanRows = (Array.isArray(rows) ? rows : [])
    .filter((r) => Array.isArray(r) && r.length === width && r.every((v) => Number.isFinite(v)))
    .slice(-4000);

  const empty = (reason) => ({
    measured: false,
    reason,
    rows: cleanRows.length,
    cells: 0,
    fields: namesList.map((name, i) => ({
      name,
      index: i + 1,
      signature: null,
      label: NO_SIGNATURE_TEXT,
      samples: cleanRows.length,
      note: reason,
    })),
  });

  if (width < 5) return empty("imza için en az 5 alan gerekir");
  if (cleanRows.length < SIGNATURE_MIN_ROWS) {
    return empty(`imza için en az ${SIGNATURE_MIN_ROWS} satır gerekir (${cleanRows.length} var)`);
  }

  // Ölçüm kanal SIRASINA dayanır (konum #2/#3, anomali #4-#6, üçlü #7-#9).
  // Sıra yalnız başlıksız `#1…#12` akışında kanıtlıdır; adlı sütunlarda
  // (x, y, data…) hangi sıranın ne olduğu bilinmediği için ölçüm YAPILMAZ —
  // yanlış indeks yanlış alanı adlandırırdı.
  if (width !== 12) {
    return empty(`imza 12 alanlı akışta ölçülür (${width} alan geldi)`);
  }
  const headerless = namesList.every((name, i) => name === `#${i + 1}`);
  if (!headerless) {
    return empty("imza yalnız başlıksız #1…#12 akışında ölçülür (sütun sırası bilinmiyor)");
  }

  const audit = auditRecording(cleanRows);
  const repeatCells = audit.repeatCells ?? 0;
  if (repeatCells < SIGNATURE_MIN_REPEAT_CELLS) {
    return empty(
      `gürültü tabanı için aynı 5 cm hücrede ${REPEAT_MIN_SAMPLES} tekrar gerekir (${repeatCells} hücre ölçüldü)`,
    );
  }

  const files = [{ audit }];
  const fields = namesList.map((name, i) => {
    const f = audit.fields[i];
    const signature = fieldSignature(files, i + 1);
    const samples = cleanRows.length;
    let note = "";
    if (signature === "konum") note = `hücre içi yayılım ${fmt(f.withinCellSd)} cm · aralık ${fmt(f.min, 0)}…${fmt(f.max, 0)}`;
    else if (signature === "manyetik (anomali)") note = `|B| zirvesi ${fmt(audit.anomalies.magMax, 0)} · ortanca ${fmt(audit.anomalies.magMedian, 0)}`;
    else if (signature === "sabit büyüklüklü yön vektörü") {
      note = `büyüklük CV %${fmt((audit.anomalies.triadMagnitude.cv ?? 0) * 100, 1)} · #4-#6 ile en çok |r| ${fmt(
        Math.max(...(audit.anomalies.triadVsMagComponents ?? [0]).map((v) => Math.abs(v ?? 0))),
      )}`;
    } else if (signature === "sabit") note = `hep ${fmt(f.min, 0)}`;
    else if (signature === "dönen çift (konum değil)") {
      const ev = audit.position || {};
      note = `|çift| CV %${fmt((ev.cv ?? 0) * 100, 1)} · yürüyüş izi %${fmt((ev.walk?.progress ?? 0) * 100, 1)} · ${ev.kind || "kanıt yok"}`;
    }
    else if (signature === "konum benzeri (kimlik yok)") note = "konum gibi davranıyor — koordinat olduğu kanıtlanmadı";
    else note = "veri bu alanı adlandırmaya yetmiyor";
    return { name, index: i + 1, signature, label: signatureLabel(signature), samples, note };
  });

  return { measured: true, reason: "", rows: cleanRows.length, cells: repeatCells, fields };
}
