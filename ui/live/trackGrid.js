/**
 * trackGrid.js — |B| ÖLÇÜMLERİNİ YÜRÜYÜŞ İZİNE BAĞLA (saf + testli).
 *
 * Neden: konum kapısı #2/#3'ü (eğim) reddedince radar ölçümleri TARAMA SIRASI
 * ızgarasına diziliyordu (`stepGrid`) — serpantin hücreler gerçek yerle ilgisiz,
 * mavi boşluk sahada nereye düştüğünü söylemiyordu. Ayrı konum modülü
 * (`konum/localizer`) ivme + pusuladan satır damgalı bir adım izi üretiyor;
 * burada her ölçüm satırı o izin X/Y'sine (satır numarasıyla ara değerleme)
 * oturtulur.
 *
 * Ölçüm kuralları (sahada ölçüldü, 2026-11-19 kayıtları):
 *  - #4–#6 durağanken ~0, cihaz dönünce yüzlerce birim sıçrıyor → bu anlardaki
 *    |B| okumaları HAREKET ARTEFAKTIDIR, haritaya girmez (`motionLimit`).
 *  - #7–#9 (Dünya alanı / pusula) büyüklüğü referanstan belirgin saparsa yakında
 *    ÇELİK var demektir; o okuma "metal" sayılır, boşluk adayı olmaz.
 *  - #10 tabanı kayıttan kayda binlerce birim kayıyor → mutlak değer değil,
 *    SAĞLAM ZEMİN REFERANSINA (ilk adımdan önceki duruş; varsa son adımdan
 *    sonraki duruşla doğrusal kayma) göre fark kullanılır.
 *
 * Dürüstlük sınırları (notta YAZILIR):
 *  - konum adım sayımıdır (varsayılan adım boyu), belirsizlik ±m yazılır;
 *  - referans duruşu yoksa fark kaydın medyanına göredir ve bu söylenir.
 *  - metal geçişinden / dönüşten sonra #10 tabanı kalıcı kayabiliyor (kaşık
 *    testi 2026-12-15): kırılmanın iki yanı süreklilikle seviyelenir
 *    (`breakLeveling`); kapatılırsa (`breakLeveling:false`) eski davranış.
 */

import { breakLevelOffsets } from "./breakLeveling.js";

/** Hücre boyu (m): aynı hücreye düşen okumaların medyanı tek nokta olur. */
export const TRACK_GRID_CELL_M = 0.5;
/** Koridor yarı genişliği (m): ölçülen hücre çevresi bu kadar doldurulur. */
export const TRACK_GRID_CORRIDOR_M = 1;
/** Haritanın kenar payı (m): iz (0,0)'dan değil bu paydan başlar. */
export const TRACK_GRID_MARGIN_M = 1;
/** Hareket eşiği tabanı: #4–#6 büyüklüğü bunu aşarsa okuma atılır. */
export const TRACK_GRID_MOTION_MIN = 100;
/** Hareket eşiği çarpanı: durağan medyanın bu katı (taban eşikten büyükse). */
export const TRACK_GRID_MOTION_K = 6;
/** Pusula büyüklüğü bu orandan fazla saparsa okuma "metal" sayılır. */
export const TRACK_GRID_METAL_RATIO = 0.25;
/** Referans duruşu için asgari okuma sayısı. */
export const TRACK_GRID_REF_MIN = 50;
/** Izgara için asgari adım (altında harita kurulmaz). */
export const TRACK_GRID_MIN_STEPS = 2;
/**
 * CANLI kip referans penceresi (satır): hareket/pusula eşikleri ilk bu kadar
 * okumadan alınır ve DONAR (sıra ızgarasının `STEP_LEVEL_REF_ROWS`'u ile aynı).
 */
export const TRACK_GRID_LIVE_REF_ROWS = 540;
/** Şerit ölçeği sınırları: bunun dışı yanlış giriş / bozuk iz sayılır. */
export const TRACK_GRID_LINE_SCALE_MIN = 0.25;
export const TRACK_GRID_LINE_SCALE_MAX = 4;
/** İz başı→sonu bunun altındaysa (yerinde dönme) şerit ölçeği uygulanmaz. */
export const TRACK_GRID_LINE_MIN_SPAN_M = 0.5;

/**
 * ŞERİT ÖLÇEĞİ: operatörün şeritle ölçtüğü hat boyu (m) / izin başlangıç→bitiş
 * mesafesi. Adım boyu varsayımı (~%26 hata) yerine gerçek uzunluk; düz hat
 * yürüyüşünde uçlar şerit ölçüsüne oturur, ara noktalar orantılı kayar.
 * @returns {{scale:number, lineLengthM:number|null, spanM:number, rejected:string}}
 */
export function lineScaleFor(knots, lineLengthM) {
  const wanted = finite(lineLengthM);
  const first = knots[0];
  const last = knots[knots.length - 1];
  const spanM = first && last ? Math.hypot(last.x - first.x, last.y - first.y) : 0;
  if (wanted === null || wanted <= 0) return { scale: 1, lineLengthM: null, spanM, rejected: "" };
  if (spanM < TRACK_GRID_LINE_MIN_SPAN_M) {
    return { scale: 1, lineLengthM: wanted, spanM, rejected: `iz başı-sonu ${spanM.toFixed(1)} m (düz hat değil)` };
  }
  const scale = wanted / spanM;
  if (scale < TRACK_GRID_LINE_SCALE_MIN || scale > TRACK_GRID_LINE_SCALE_MAX) {
    return { scale: 1, lineLengthM: wanted, spanM, rejected: `ölçek ×${scale.toFixed(2)} akıl dışı (iz ${spanM.toFixed(1)} m)` };
  }
  return { scale, lineLengthM: wanted, spanM, rejected: "" };
}

function finite(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function median(list) {
  if (!list.length) return null;
  const sorted = [...list].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function norm(vector) {
  if (!Array.isArray(vector) || vector.length < 3) return null;
  const v = vector.slice(0, 3).map(finite);
  if (v.some((n) => n === null)) return null;
  return Math.hypot(v[0], v[1], v[2]);
}

/**
 * İzin düğümleri: satır numarası → (x, y). Başlangıç noktası (adım 0, satırsız)
 * satır 0'a bağlanır; adım noktaları kendi `row` damgasını taşır.
 */
export function trackKnots(track) {
  const points = Array.isArray(track?.points) ? track.points : [];
  const knots = [];
  for (const point of points) {
    const x = finite(point?.x);
    const y = finite(point?.y);
    if (x === null || y === null) continue;
    const step = Number(point?.step) || 0;
    const row = Number.isInteger(point?.row) ? point.row : (step === 0 ? 0 : null);
    if (row === null) continue;
    knots.push({ row, x, y, step });
  }
  knots.sort((a, b) => a.row - b.row);
  return knots;
}

/** Satırın izdeki konumu: düğümler arası doğrusal; uçlarda sabit. */
export function positionAtRow(knots, row) {
  if (!knots.length) return null;
  if (row <= knots[0].row) return { x: knots[0].x, y: knots[0].y };
  const last = knots[knots.length - 1];
  if (row >= last.row) return { x: last.x, y: last.y };
  let lo = 0;
  let hi = knots.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (knots[mid].row <= row) lo = mid;
    else hi = mid;
  }
  const a = knots[lo];
  const b = knots[hi];
  const t = b.row === a.row ? 0 : (row - a.row) / (b.row - a.row);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/**
 * Ölçümleri yürüyüş izine bağla.
 *
 * @param {{rows?:Array, track?:object|null, signalOf?:Function|null,
 *   vectorOf?:Function|null, headingOf?:Function|null, cellM?:number,
 *   marginM?:number}} [input]
 * @returns {{ok:boolean, points:Array, reason:string, note:string,
 *   shortNote:string, stats:object}}
 */
export function trackGridPoints({
  rows = [],
  track = null,
  signalOf = null,
  vectorOf = null,
  headingOf = null,
  cellM = TRACK_GRID_CELL_M,
  marginM = TRACK_GRID_MARGIN_M,
  corridorM = TRACK_GRID_CORRIDOR_M,
  lineLengthM = null,
  breakLeveling = true,
  // CANLI KİP (`deviceLink.deviceMeterPoints`): liste her turda büyür, eski
  // noktalar KAYMAMALI (canlı seviyeleyici/kafes önek kararlılığı ister).
  //  - yerleşim: sabit kafes (ilk adım 0,0; x = i·hücre) — kayıt kipi en
  //    küçük koordinata + paya taşır, yürüyüş yeni yöne uzayınca tüm harita
  //    0,5–2 m kayıyordu (ölçüldü, 8 kayıt);
  //  - taban: yalnız BAŞLANGIÇ duruşu (bitiş duruşu canlıda belirince tüm
  //    değerler kayardı);
  //  - hareket/pusula eşikleri ilk `TRACK_GRID_LIVE_REF_ROWS` okumadan, donar;
  //  - kırılma seviyelemesi yalnız KESİNLEŞMİŞ kırılmayı uygular.
  live = false,
} = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const empty = (reason) => ({ ok: false, points: [], metalPoints: [], reason, note: "", shortNote: "", stats: null });
  if (typeof signalOf !== "function") return empty("|B| kanalı yok");
  if (track?.ok !== true) return empty("sensör izi yok");
  const rawKnots = trackKnots(track);
  const line = lineScaleFor(rawKnots, lineLengthM);
  const origin = rawKnots[0];
  const knots = line.scale === 1 ? rawKnots : rawKnots.map((k) => ({
    ...k,
    x: origin.x + (k.x - origin.x) * line.scale,
    y: origin.y + (k.y - origin.y) * line.scale,
  }));
  const stepKnots = knots.filter((k) => k.step > 0);
  if (stepKnots.length < TRACK_GRID_MIN_STEPS) return empty("sensör izi çok kısa (duruş kaydı)");
  const firstStepRow = stepKnots[0].row;
  const lastStepRow = stepKnots[stepKnots.length - 1].row;

  // 1) Okumalar + hareket/pusula büyüklükleri.
  const samples = [];
  for (let i = 0; i < list.length; i += 1) {
    const value = finite(signalOf(list[i]));
    if (value === null) continue;
    samples.push({
      row: i,
      value,
      motion: typeof vectorOf === "function" ? norm(vectorOf(list[i])) : null,
      heading: typeof headingOf === "function" ? norm(headingOf(list[i])) : null,
    });
  }
  if (samples.length === 0) return empty("|B| okunamadı");

  // 2) Hareket eşiği: durağan medyana göre, tabanın altına inmez.
  const refSamples = live && samples.length > TRACK_GRID_LIVE_REF_ROWS
    ? samples.slice(0, TRACK_GRID_LIVE_REF_ROWS)
    : samples;
  const motions = refSamples.map((s) => s.motion).filter((m) => m !== null);
  const motionMedian = median(motions);
  const motionLimit = motionMedian === null
    ? Infinity
    : Math.max(TRACK_GRID_MOTION_MIN, TRACK_GRID_MOTION_K * motionMedian);
  // 3) Pusula referansı: kaydın medyan Dünya alanı büyüklüğü.
  const headingRef = median(refSamples.map((s) => s.heading).filter((h) => h !== null && h > 0));

  let motionDropped = 0;
  let metalCount = 0;
  const kept = [];
  for (const s of samples) {
    if (s.motion !== null && s.motion > motionLimit) {
      motionDropped += 1;
      continue;
    }
    const metal = headingRef !== null && s.heading !== null
      && Math.abs(s.heading - headingRef) / headingRef > TRACK_GRID_METAL_RATIO;
    if (metal) metalCount += 1;
    kept.push({ ...s, metal });
  }

  // 3b) Kırılma seviyelemesi: metal/dönüş sonrası kalıcı taban kayması geri alınır.
  const leveling = breakLeveling === false ? null : breakLevelOffsets(kept, { settledOnly: live === true });
  if (leveling?.applied) {
    for (const s of kept) s.value -= leveling.offsetAt(s.row);
  }

  // 4) Referans: ilk adımdan önceki ve son adımdan sonraki duruşlar.
  const clean = kept.filter((s) => !s.metal);
  const startVals = clean.filter((s) => s.row < firstStepRow).map((s) => s.value);
  const endVals = clean.filter((s) => s.row > lastStepRow).map((s) => s.value);
  const refStart = startVals.length >= TRACK_GRID_REF_MIN ? median(startVals) : null;
  const refEnd = !live && endVals.length >= TRACK_GRID_REF_MIN ? median(endVals) : null;
  const fallback = median(clean.map((s) => s.value)) ?? median(kept.map((s) => s.value)) ?? 0;
  let referenceSource;
  let baseline;
  if (refStart !== null && refEnd !== null) {
    referenceSource = "start+end";
    const span = Math.max(1, lastStepRow - firstStepRow);
    baseline = (row) => {
      const t = Math.min(1, Math.max(0, (row - firstStepRow) / span));
      return refStart + (refEnd - refStart) * t;
    };
  } else if (refStart !== null || refEnd !== null) {
    referenceSource = refStart !== null ? "start" : "end";
    const ref = refStart ?? refEnd;
    baseline = () => ref;
  } else {
    referenceSource = "median";
    baseline = () => fallback;
  }

  // 5) Hücrelere topla (aynı yerde duruş haritayı tek noktada şişirmesin).
  const cell = Number(cellM) > 0 ? Number(cellM) : TRACK_GRID_CELL_M;
  const cells = new Map();
  for (const s of kept) {
    const at = positionAtRow(knots, s.row);
    if (!at) continue;
    const key = `${Math.round(at.x / cell)}|${Math.round(at.y / cell)}`;
    let bucket = cells.get(key);
    if (!bucket) {
      bucket = { order: cells.size, xs: [], ys: [], values: [], metalValues: [], firstRow: s.row };
      cells.set(key, bucket);
    }
    bucket.xs.push(at.x);
    bucket.ys.push(at.y);
    // Metal okuması boşluk değerine KARIŞMAZ (çelik |B|'yi aşağı da çekebilir).
    (s.metal ? bucket.metalValues : bucket.values).push(s.value - baseline(s.row));
  }
  const buckets = [...cells.entries()].sort((a, b) => a[1].order - b[1].order);
  if (buckets.length < TRACK_GRID_MIN_STEPS) return empty("iz tek hücrede kaldı");

  // ÖLÇÜLEN hücreler: düzenli kafes merkezinde (motorun ızgarası aralığı
  // buradan okur; medyan konumlar 5 cm'lik sahte aralık üretiyordu).
  const measured = buckets.map(([key, b]) => {
    const [i, j] = key.split("|").map(Number);
    return {
      i,
      j,
      magnetic: b.values.length ? median(b.values) : median(b.metalValues),
      samples: b.values.length + b.metalValues.length,
      // Hücrenin TÜMÜ metal ise boşluk adayı değildir: ayrı listeye gider.
      metal: b.values.length === 0,
      row: b.firstRow,
      filled: false,
    };
  });
  // KORİDOR: ölçülen hücrelerin `corridorM` yakınındaki boş hücreler, yakın
  // ölçülen hücrelerden ters-uzaklık ağırlıklı doldurulur (sensör ayak izi
  // varsayımı — notta yazılır). Metal hücre kaynak olmaz.
  const sources = measured.filter((m) => !m.metal);
  const reach = Math.max(0, Math.round((Number(corridorM) || 0) / cell));
  const taken = new Set(measured.map((m) => `${m.i}|${m.j}`));
  const corridor = [];
  if (reach > 0) {
    const byKey = new Map(sources.map((m) => [`${m.i}|${m.j}`, m]));
    const seen = new Set();
    for (const m of sources) {
      for (let di = -reach; di <= reach; di += 1) {
        for (let dj = -reach; dj <= reach; dj += 1) {
          if (di * di + dj * dj > reach * reach) continue;
          const key = `${m.i + di}|${m.j + dj}`;
          if (taken.has(key) || seen.has(key)) continue;
          seen.add(key);
          let wSum = 0;
          let vSum = 0;
          let nearRow = m.row;
          let nearD = Infinity;
          for (let ei = -reach; ei <= reach; ei += 1) {
            for (let ej = -reach; ej <= reach; ej += 1) {
              const src = byKey.get(`${m.i + di + ei}|${m.j + dj + ej}`);
              if (!src) continue;
              const d2 = ei * ei + ej * ej;
              if (d2 > reach * reach) continue;
              const w = 1 / d2;
              wSum += w;
              vSum += w * src.magnetic;
              if (d2 < nearD) {
                nearD = d2;
                nearRow = src.row;
              }
            }
          }
          if (wSum > 0) {
            corridor.push({
              i: m.i + di,
              j: m.j + dj,
              magnetic: vSum / wSum,
              samples: 0,
              metal: false,
              row: nearRow,
              filled: true,
            });
          }
        }
      }
    }
  }
  const all = [...measured, ...corridor];
  const minI = live ? 0 : Math.min(...all.map((p) => p.i));
  const minJ = live ? 0 : Math.min(...all.map((p) => p.j));
  const margin = live ? 0 : (Number(marginM) >= 0 ? Number(marginM) : TRACK_GRID_MARGIN_M);
  const placed = all.map((p) => ({
    x: Number(((p.i - minI) * cell + margin).toFixed(4)),
    y: Number(((p.j - minJ) * cell + margin).toFixed(4)),
    z: null,
    magnetic: Number(p.magnetic.toFixed(3)),
    samples: p.samples,
    row: p.row,
    metal: p.metal,
    ...(p.filled ? { filled: true } : {}),
  }));
  // Oynatma sırası = ilk ziyaret satırı (koridor hücresi en yakın ölçümünkü).
  placed.sort((a, b) => a.row - b.row);
  const points = placed.filter((p) => !p.metal).map(({ metal, ...p }, i) => ({ ...p, step: i + 1 }));
  const metalPoints = placed.filter((p) => p.metal).map(({ metal, ...p }) => p);
  const measuredCount = measured.filter((m) => !m.metal).length;
  if (measuredCount < TRACK_GRID_MIN_STEPS) return empty("izin tamamı metal etkisinde");

  const widthM = Math.max(...placed.map((p) => p.x)) + margin;
  const lengthM = Math.max(...placed.map((p) => p.y)) + margin;
  // Ölçek uygulandıysa yol ve belirsizlik de aynı oranda (uçlar şeritte sabit;
  // kalan belirsizlik ara noktaların adım dağılımıdır).
  const uncertaintyM = (finite(track?.uncertaintyM) ?? 0) * line.scale;
  const pathM = (finite(track?.pathM) ?? 0) * line.scale;
  const lineWord = line.lineLengthM === null
    ? ""
    : line.rejected
      ? ` · şerit ölçüsü UYGULANMADI (${line.rejected})`
      : ` · uzunluk: şerit ${line.lineLengthM} m (iz ${line.spanM.toFixed(1)} m, ×${line.scale.toFixed(2)})`;
  const refWord = {
    "start+end": "referans: baş+son duruş (kayma düzeltildi)",
    start: "referans: baştaki duruş",
    end: "referans: sondaki duruş",
    median: "referans duruşu YOK — fark kayıt medyanına göre",
  }[referenceSource];
  const stats = {
    samples: samples.length,
    kept: kept.length,
    motionDropped,
    motionLimit: Number.isFinite(motionLimit) ? Number(motionLimit.toFixed(1)) : null,
    metalCount,
    breaks: leveling ? leveling.breaks.length : null,
    breaksLeveled: leveling ? leveling.applied : null,
    referenceSource,
    refStart,
    refEnd,
    steps: stepKnots.length,
    pathM,
    uncertaintyM,
    lineLengthM: line.lineLengthM,
    lineSpanM: Number(line.spanM.toFixed(3)),
    lineScale: line.scale,
    lineRejected: line.rejected,
    cells: points.length,
    measuredCells: measuredCount,
    corridorCells: corridor.length,
    corridorM: reach * cell,
    metalCells: metalPoints.length,
    widthM: Number(widthM.toFixed(2)),
    lengthM: Number(lengthM.toFixed(2)),
  };
  const note = `iz ızgarası — sensör izinden (${stepKnots.length} adım · ${pathM.toFixed(1)} m · ±${uncertaintyM.toFixed(1)} m)`
    + lineWord
    + ` · ${measuredCount} ölçülen hücre`
    + (corridor.length ? ` + ${corridor.length} koridor hücresi (±${(reach * cell).toFixed(1)} m ayak izi varsayımı)` : "")
    + ` · ${refWord}`
    + (motionDropped ? ` · ${motionDropped} dönme okuması atıldı` : "")
    + (leveling?.applied ? ` · ${leveling.applied} taban kırılması seviyelendi (metal/dönüş sonrası)` : "")
    + (metalCount ? ` · ${metalCount} metal okuması (${metalPoints.length} hücre boşluk dışı)` : "");
  return {
    ok: true,
    points,
    metalPoints,
    reason: "",
    note,
    shortNote: `iz ızgarası (±${uncertaintyM.toFixed(1)} m)`,
    frame: { widthM: stats.widthM, lengthM: stats.lengthM },
    stats,
  };
}
