/**
 * clusterSymmetry.js — bir DÜŞÜK bölgenin biçim simetrisi (saf, DOM'suz,
 * testli).
 *
 * Neden ayrı modül: tür sınıflandırması bugüne kadar yalnız uzama oranına ve
 * ölçülen açıklığa bakıyordu; "simetrik düşük = ODA, tek yana kayan (eğimli)
 * düşük = TÜNEL" ayrımı ölçülebilir bir sayı ister. Sayı burada üretilir,
 * `structureTiers.classifyCluster` yalnız OKUR (ikinci bir simetri kuralı
 * yazma).
 *
 * ÖLÇÜLEN YER: tohum eşiğini geçen hücrelerin SINIR KUTUSU (+2 hücre pay)
 * içindeki TÜM hücreler — yalnız tohumlar değil. Ölçüldü: tohumlarda (|z| ≥
 * eşik) eğimli bir çukur 1–2 sütuna iniyor ve biçim simetrik görünüyordu; eşik
 * altı hücreler hesaba katılınca eğim görünür oluyor. Bu yüzden EKSİK
 * (deficit) profili kullanılır:
 *
 *   `deficit = max(0, ortalama − v)` (negatif bölge) · `max(0, v − ortalama)`
 *   (pozitif bölge) — bölgenin çevresine göre "ne kadar düşük/ne kadar yüksek"
 *   olduğu. Düz zemin 0'dır ve ölçüyü bozmaz.
 *
 * ÖLÇÜ: her eksende sütun ortalamaları, sınır kutusu merkezine göre aynalanır
 * ve eşleşen sütun çiftleri karşılaştırılır:
 *
 *   `sim = 1 − Σ|a−b| / Σ(a+b)`   (0..1; 1 = tam simetrik)
 *
 * Sınıf kararı EN ASİMETRİK eksenden (`symmetryMin`) verilir — ortalama
 * kullanıldığında simetrik eksen eğimi örtüyordu. Doğrusal trend (Pearson |r|)
 * de denendi, ayna kadar ayırmadı; maske simetrisi ise dolu her dikdörtgeni
 * simetrik okuduğu için hiçbir şeyi ayırmadı (ikisi de ölçüldü).
 *
 * GÜVENİLİRLİK KAPISI (`reliable`): ölçü, çukurun kaç HÜCREYE yayıldığına
 * bağlı. Ölçüldü (ekili saha, 32/48/64 ızgara, 0–40 nT gürültü): bölge
 * eksende ≥ 5 sütuna yayıldığında simetrik çukur %89–%100, tek yana kayan
 * çukur %72–%83 — ayrışıyor. 4 sütunun altında gürültü farkı kapatıyor
 * (simetrik %73 ↔ eğimli %72). Bu yüzden sınıf YALNIZ `reliable` iken
 * değişir; değilse sayı yazılır ama tür geometrik kuralda kalır (uydurma
 * sınıf yok).
 *
 * Sınırlar: ölçü bölgenin SINIR KUTUSUDUR, kayan bir bölütleme değil; komşu
 * bir yapı kutunun içine girerse ölçüyü etkiler.
 */

/** Ölçüm için en az hücre: tek hücrenin simetrisi tanımsızdır. */
export const SYMMETRY_MIN_CELLS = 2;

/** Güvenilir ölçü için bölgenin KISA eksende en az sütun sayısı (ölçüldü). */
export const SYMMETRY_MIN_COLUMNS = 5;

/**
 * "Simetrik bölge" sınırı — EN ASİMETRİK EKSENDE (ölçüldü).
 *
 * Güvenilir ölçülerde iki dağılım: simetrik çukur %89–%100 · eğimli (tek yana
 * kayan) çukur %72–%83. Sınır ikisinin ortasında: %85. Çentikli (L) bölge
 * %64–%71'de kalır ve İKİ eksende asimetriktir.
 */
export const SYMMETRY_AXIS_MIN = 0.85;

/** Sayıyı iki ondalıkla yaz. */
const r2 = (value) => Math.round(value * 100) / 100;

/** %0–100 metni (satır/kart gerekçesi). */
export function symmetryPercent(value) {
  // `Number(null) === 0` tuzağı: ölçülmemiş simetri "%0" diye yazılmaz.
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? `${Math.round(Math.max(0, Math.min(1, n)) * 100)}%` : null;
}

function cellKey(gx, gy) {
  return `${gx},${gy}`;
}

/**
 * Izgarayı `"gx,gy" → magnetic` indeksine çevir — bir kez kurulur.
 *
 * Neden dışarıda: birden çok kümeyi ölçen çağrı (tespit üretimi) indeksi HER
 * küme için yeniden kurmamalı; 96 × 96 ızgarada 30 bölge 276 bin gereksiz
 * yazma demekti. İkinci bir yerleştirme kuralı değil, aynı ızgaranın indeksi.
 */
export function buildCellIndex(grid = []) {
  const index = new Map();
  for (const cell of Array.isArray(grid) ? grid : []) {
    if (!cell || !Number.isFinite(Number(cell.gx)) || !Number.isFinite(Number(cell.gy))) continue;
    index.set(cellKey(Math.round(Number(cell.gx)), Math.round(Number(cell.gy))), Number(cell.magnetic) || 0);
  }
  return index;
}

/**
 * Tek eksende profil ayna simetrisi.
 *
 * @param {Array<{pos:number, value:number}>} entries
 * @param {number} sum — minPos + maxPos (ayna merkezi bu simetrik toplamdan)
 * @returns {number|null} 0..1 · eşleşen çift yoksa `null`
 */
function profileSymmetry(entries, sum) {
  const acc = new Map();
  for (const { pos, value } of entries) {
    const slot = acc.get(pos) || [0, 0];
    slot[0] += value;
    slot[1] += 1;
    acc.set(pos, slot);
  }
  let diff = 0;
  let total = 0;
  let pairs = 0;
  for (const [pos, [sumValue, count]] of acc) {
    const mirror = sum - pos;
    if (mirror <= pos) continue; // çift bir kez sayılır; merkez sütunu atlanır
    const other = acc.get(mirror);
    if (!other) continue;
    const a = sumValue / count;
    const b = other[0] / other[1];
    diff += Math.abs(a - b);
    total += a + b;
    pairs += 1;
  }
  if (!pairs || total <= 0) return null;
  return Math.max(0, Math.min(1, 1 - diff / total));
}

/**
 * Kümenin bölgesinden simetri ölç.
 *
 * @param {Object} input
 * @param {Object} input.cluster — `structureTiers.clusterSeeds` kümesi (üyeler `gx/gy` taşır)
 * @param {Array} [input.grid] — TAM füzyon ızgarası (`gx/gy/magnetic`); verilmezse
 *   yalnız küme üyeleri kullanılır (ölçü tohumlardan okunur — daha zayıf,
 *   `region:false` gerekçede yazılır).
 * @param {Map} [input.gridIndex] — `buildCellIndex` çıktısı (çağıran bir kez kurar)
 * @param {{mean:number, std:number}} [input.stats] — ızgara istatistikleri
 * @param {boolean} [input.region=true] — bölge (sınır kutusu) mi, yalnız üyeler mi
 * @returns {{measured:boolean, reliable:boolean, cells:number, columns:number,
 *   symX:number|null, symY:number|null, symmetry:number|null,
 *   symmetryMin:number|null, spanCells:number, region:boolean, why:string}}
 */
export function clusterSymmetry({ cluster = null, grid = [], gridIndex = null, stats = null, region = true, padCells = 2 } = {}) {
  const members = (Array.isArray(cluster?.cells) ? cluster.cells : []).filter(
    (cell) => cell && Number.isFinite(Number(cell.gx)) && Number.isFinite(Number(cell.gy))
  );
  const sign = Number(cluster?.sign) < 0 ? -1 : 1;
  const base = {
    measured: false,
    reliable: false,
    cells: members.length,
    columns: 0,
    symX: null,
    symY: null,
    symmetry: null,
    symmetryMin: null,
    spanCells: 0,
    region: false,
    why: `simetri ölçülmedi (${members.length} hücre — küme yok)`,
  };
  if (members.length < SYMMETRY_MIN_CELLS) return base;

  let minGx = Infinity;
  let maxGx = -Infinity;
  let minGy = Infinity;
  let maxGy = -Infinity;
  for (const cell of members) {
    const gx = Math.round(Number(cell.gx));
    const gy = Math.round(Number(cell.gy));
    if (gx < minGx) minGx = gx;
    if (gx > maxGx) maxGx = gx;
    if (gy < minGy) minGy = gy;
    if (gy > maxGy) maxGy = gy;
  }
  const spanX = maxGx - minGx;
  const spanY = maxGy - minGy;

  const mean = Number(stats?.mean);
  const hasGrid = gridIndex instanceof Map || (Array.isArray(grid) && grid.length > 0);
  const useRegion = region === true && hasGrid && Number.isFinite(mean);
  const index = useRegion
    ? (gridIndex instanceof Map ? gridIndex : buildCellIndex(grid))
    : new Map();

  const sample = [];
  if (useRegion) {
    const pad = Math.max(0, Math.floor(Number(padCells) || 0));
    for (let gy = minGy - pad; gy <= maxGy + pad; gy += 1) {
      for (let gx = minGx - pad; gx <= maxGx + pad; gx += 1) {
        const value = index.get(cellKey(gx, gy));
        if (value === undefined) continue; // delik: hücre yok
        const deficit = sign < 0 ? mean - value : value - mean;
        sample.push({ gx, gy, value: Math.max(0, deficit) });
      }
    }
  } else {
    for (const cell of members) {
      sample.push({
        gx: Math.round(Number(cell.gx)),
        gy: Math.round(Number(cell.gy)),
        value: Math.abs(Number(cell.magnetic) || 0),
      });
    }
  }

  // Ayna merkezi bölgenin (paylı) sınır kutusunun simetrik toplamıdır.
  const pad = useRegion ? Math.max(0, Math.floor(Number(padCells) || 0)) : 0;
  const sumX = (minGx - pad) + (maxGx + pad);
  const sumY = (minGy - pad) + (maxGy + pad);
  const symX = profileSymmetry(sample.map((cell) => ({ pos: cell.gx, value: cell.value })), sumX);
  const symY = profileSymmetry(sample.map((cell) => ({ pos: cell.gy, value: cell.value })), sumY);
  const parts = [symX, symY].filter((value) => value !== null);
  const symmetry = parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
  // Sınıf kararı EN ASİMETRİK eksenden (gerekçe `SYMMETRY_AXIS_MIN`de).
  const symmetryMin = parts.length ? Math.min(...parts) : null;
  // Güvenilirlik: BÖLGENİN kendi kısa ekseni kaç sütun? (pay sayılmaz)
  const columns = Math.min(spanX, spanY) + 1;
  const reliable = symmetry !== null && columns >= SYMMETRY_MIN_COLUMNS;

  const pct = (value) => `%${Math.round(value * 100)}`;
  let why;
  if (symmetry === null) {
    why = `simetri ölçülemedi (${sample.length} hücre)`;
  } else {
    why = [
      `simetri ${pct(symmetry)}`,
      `x ${symX === null ? "—" : pct(symX)} · y ${symY === null ? "—" : pct(symY)}`,
    ].join(" · ");
    if (!reliable) {
      // Sınırda iddia yok: kaba ızgarada simetrik/eğimli ayrımı ölçülemiyor.
      why += ` · sınıf için yetersiz çözünürlük (${columns} sütun < ${SYMMETRY_MIN_COLUMNS})`;
    }
  }
  return {
    measured: symmetry !== null,
    reliable,
    cells: sample.length,
    columns,
    symX: symX === null ? null : r2(symX),
    symY: symY === null ? null : r2(symY),
    symmetry: symmetry === null ? null : r2(symmetry),
    symmetryMin: symmetryMin === null ? null : r2(symmetryMin),
    spanCells: Math.max(spanX, spanY) + 1,
    region: useRegion,
    why,
  };
}
