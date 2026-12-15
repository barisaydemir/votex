/**
 * positionCalibration.js — KONUM SÜTUNLARINI BİLİNEN MESAFEYLE ÖLÇEN KARAR (saf).
 *
 * Neden: canlı harita profil eşlemesine (`x_pos:#2 / y_pos:#3`) güveniyordu, ama
 * `#2/#3` çiftinin BÜYÜKLÜĞÜ sabit (|çift| CV %1,5–7) — yani çift uzamıyor,
 * DÖNÜYOR; bu yerçekimi (eğim/yönelim) imzasıdır, konum değil. Konum iddiası
 * ancak **bilinen bir mesafe** kaydırılıp sütunun ne kadar ilerlediği ölçülerek
 * kurulabilir; kimlik testinin `shift_x` / `shift_y` adımları zaten "1 m kaydır"
 * talimatıyla koşuyor ve pencereleri 💾 ile dosyaya yazılıyor.
 *
 * ÖLÇÜLEN KARAR (uydurma eşik yok):
 *  - `stance` penceresi GÜRÜLTÜ TABANIDIR: her sütun için ardışık farkların
 *    medyan mutlak sapması (MAD) → "kaç gürültü adımı" cinsinden tepki.
 *  - Her kaydırma penceresi için Δ = (son çeyreğin medyanı) − (ilk çeyreğin
 *    medyanı). Yürüyüş sırasında sütun ilerler, sonra durur; bu yüzden iki uç.
 *  - Aday = Δ'sı gürültüsünün `POSITION_MIN_SNR` katından büyük sütunlar.
 *  - EKSEN AYRIMI: X kaydırmasının adayı, Y kaydırmasında gürültü kadar bile
 *    oynamamalı (ve tersi). Aynı sütun iki eksende de kazanırsa ya da "kazanan"
 *    öteki eksende de oynuyorsa karar VERİLMEZ — dönen çift budur.
 *  - Ölçek: `unitsPerMetre = |Δ| / distanceM`. Birim, cihazın kendi sayacıdır;
 *    "cm" ya da "m" DENMEZ.
 *
 * Sınır: tek koşum tek ölçümdür; etiket (yer gerçeği) mesafenin kendisidir —
 * operatörün şerit metreyle 1 m kaydırması. Kaydırma 1 m değilse ölçek yanlış
 * çıkar; bu yüzden mesafe ÇAĞIRANDAN gelir (`POSITION_SLIDE_DISTANCE_M`).
 */

/** Kimlik testi talimatının söylediği mesafe (m). */
export const POSITION_SLIDE_DISTANCE_M = 1.0;

/**
 * Tepki/gürültü oranı alt sınırı. Bu bir "kalibre edilmiş eşik" DEĞİL: ölçüm
 * birimi kendi gürültüsüdür (MAD) ve 5 kat, gürültünün 5 katı bir sıçramayı
 * şans eseri görmenin pratikte olmadığı yer. Bant ölçüldükçe buraya yazılır.
 */
export const POSITION_MIN_SNR = 5;

/** Bir pencerenin uçlarını hesaplamak için asgari satır. */
export const POSITION_MIN_ROWS = 40;

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const median = (list) => {
  if (!list.length) return null;
  const sorted = [...list].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Sütun dizisi (satırlar × genişlik → sütunlar), geçersiz hücre atılır. */
export function columnsOf(rows = [], width = 0) {
  const list = Array.isArray(rows) ? rows : [];
  const cols = Array.from({ length: Math.max(0, width) }, () => []);
  for (const row of list) {
    if (!Array.isArray(row) || row.length !== width) continue;
    for (let i = 0; i < width; i += 1) {
      const v = num(row[i]);
      if (v !== null) cols[i].push(v);
    }
  }
  return cols;
}

/** Gürültü: ardışık farkların medyan mutlak sapması (MAD) — sıçramaya dayanıklı. */
export function noiseOf(values = []) {
  const list = Array.isArray(values) ? values : [];
  if (list.length < 3) return null;
  const diffs = [];
  for (let i = 1; i < list.length; i += 1) diffs.push(list[i] - list[i - 1]);
  const med = median(diffs.map((d) => Math.abs(d)));
  return med === null ? null : med;
}

/** Pencerenin uçları: Δ = son çeyrek medyanı − ilk çeyrek medyanı. */
export function windowDelta(values = []) {
  const list = Array.isArray(values) ? values : [];
  if (list.length < POSITION_MIN_ROWS) return null;
  const cut = Math.max(1, Math.floor(list.length / 4));
  const first = median(list.slice(0, cut));
  const last = median(list.slice(-cut));
  if (first === null || last === null) return null;
  return last - first;
}

/**
 * Kaydırma pencerelerinden konum eşlemesini ölçer.
 *
 * @param {{names?:string[], windows?:Record<string, number[][]>}} input
 *   `windows`: kimlik koşumunun ham pencereleri (`stance`, `shift_x`, `shift_y`).
 * @param {{distanceM?:number, minSnr?:number}} [options]
 * @returns {{ok:boolean, reason:string, measured:boolean,
 *   x:object|null, y:object|null, noise:number[], rows:object}}
 */
export function calibratePosition(
  { names = [], windows = {} } = {},
  { distanceM = POSITION_SLIDE_DISTANCE_M, minSnr = POSITION_MIN_SNR } = {},
) {
  const width = Array.isArray(names) && names.length
    ? names.length
    : Math.max(0, ...Object.values(windows || {}).map((rows) => (Array.isArray(rows?.[0]) ? rows[0].length : 0)));
  const distance = Number(distanceM);
  const rows = {
    stance: Array.isArray(windows?.stance) ? windows.stance.length : 0,
    shift_x: Array.isArray(windows?.shift_x) ? windows.shift_x.length : 0,
    shift_y: Array.isArray(windows?.shift_y) ? windows.shift_y.length : 0,
  };
  const empty = { ok: false, measured: false, reason: "", x: null, y: null, noise: [], rows };
  if (!Number.isFinite(distance) || distance <= 0) {
    return { ...empty, reason: "mesafe verilmedi — ölçek yazılamaz (--distance 1.0)" };
  }
  if (!width) {
    return { ...empty, reason: "sütun yok — pencere dosyası boş" };
  }
  for (const [id, label] of [["stance", "duruş"], ["shift_x", "kaydır X"], ["shift_y", "kaydır Y"]]) {
    if (rows[id] < POSITION_MIN_ROWS) {
      return {
        ...empty,
        reason: `${label} penceresi yetersiz (${rows[id]} < ${POSITION_MIN_ROWS} satır) — ölçüm yapılmadı`,
      };
    }
  }

  const stanceCols = columnsOf(windows.stance, width);
  const xCols = columnsOf(windows.shift_x, width);
  const yCols = columnsOf(windows.shift_y, width);

  const noise = [];
  const xDelta = [];
  const yDelta = [];
  for (let i = 0; i < width; i += 1) {
    noise.push(noiseOf(stanceCols[i]));
    xDelta.push(windowDelta(xCols[i]));
    yDelta.push(windowDelta(yCols[i]));
  }
  const usable = (i) => noise[i] !== null && xDelta[i] !== null && yDelta[i] !== null;
  if (!Array.from({ length: width }, (_, i) => i).some(usable)) {
    return { ...empty, reason: "sütunlar çözülemedi — pencere genişliği tutmuyor", noise, rows };
  }

  // Gürültü tabanı sıfır olabilir (sabit/kuantize sütun): o zaman tepki/gürültü
  // oranı tanımsızdır. 0'a bölüp "sonsuz tepki" yazmak, HİÇ oynamayan bir sütunu
  // (Δ birkaç birim) iki eksenin de kazananı yapıyordu — gerçek kayıtlarda tam
  // olarak bu oldu (`#7`: duruşta jitter 0, Δ 14 birim). Taban, verinin KENDİ
  // çözünürlüğüdür: aynı duruş penceresindeki en küçük POZİTİF gürültü. Hiçbir
  // sütun jitter göstermiyorsa oran ölçülemez — karar verilmez.
  const resolution = noise.reduce(
    (min, value) => (value !== null && value > 0 && (min === null || value < min) ? value : min),
    null,
  );
  const floor = resolution === null ? null : resolution;
  const effectiveNoise = (i) => (noise[i] !== null && noise[i] > 0 ? noise[i] : floor);
  if (floor === null) {
    return {
      ...empty,
      noise,
      measured: true,
      reason: "gürültü tabanı sıfır (hiçbir sütun duruşta jitter göstermiyor) — tepki/gürültü oranı ölçülemez",
    };
  }
  const score = (delta, i) => {
    const n = effectiveNoise(i);
    if (n === null || delta === null) return null;
    return Math.abs(delta) / n;
  };

  const pick = (deltas) => {
    let best = null;
    for (let i = 0; i < width; i += 1) {
      if (!usable(i)) continue;
      const s = score(deltas[i], i);
      if (s === null || s < minSnr) continue;
      if (!best || s > best.snr) best = { index: i, snr: s, delta: deltas[i] };
    }
    return best;
  };

  const xi = pick(xDelta);
  const yi = pick(yDelta);
  const nameOf = (i) => String(names[i] ?? `#${i + 1}`);
  if (!xi || !yi) {
    return {
      ...empty,
      noise,
      measured: true,
      reason: `kaydırmada eşik üstü tepki yok (X ${xi ? nameOf(xi.index) : "—"} · Y ${yi ? nameOf(yi.index) : "—"} · eşik ${minSnr}× gürültü) — konum sütunu kanıtlanmadı`,
    };
  }
  if (xi.index === yi.index) {
    return {
      ...empty,
      noise,
      measured: true,
      reason: `aynı sütun iki eksende de kazandı (${nameOf(xi.index)}) — dik kaydırma ayrımı yok, eşleme yazılmaz`,
    };
  }
  // Eksen ayrımı: X adayı Y kaydırmasında, Y adayı X kaydırmasında OYNAMAMALI.
  const leakX = score(yDelta[xi.index], xi.index);
  const leakY = score(xDelta[yi.index], yi.index);
  const leakLimit = minSnr;
  if ((leakX !== null && leakX >= leakLimit) || (leakY !== null && leakY >= leakLimit)) {
    return {
      ...empty,
      noise,
      measured: true,
      reason: `eksenler ayrışmadı (${nameOf(xi.index)} karşı kaydırmada ${fmt(leakX)}× · ${nameOf(yi.index)} ${fmt(leakY)}× gürültü) — dönen çift konum sayılmaz`,
    };
  }

  const x = {
    index: xi.index,
    column: nameOf(xi.index),
    delta: xi.delta,
    snr: xi.snr,
    unitsPerMetre: Math.abs(xi.delta) / distance,
    sign: Math.sign(xi.delta),
  };
  const y = {
    index: yi.index,
    column: nameOf(yi.index),
    delta: yi.delta,
    snr: yi.snr,
    unitsPerMetre: Math.abs(yi.delta) / distance,
    sign: Math.sign(yi.delta),
  };
  return {
    ok: true,
    measured: true,
    reason: `konum ölçüldü: X ← ${x.column} (${fmt(x.unitsPerMetre)} birim/m · ${fmt(x.snr)}× gürültü) · Y ← ${y.column} (${fmt(y.unitsPerMetre)} birim/m · ${fmt(y.snr)}×)`,
    x,
    y,
    noise,
    rows,
  };
}

const fmt = (value) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const rounded = Math.abs(value) >= 100 ? Math.round(value) : Math.round(value * 100) / 100;
  return String(rounded).replace(".", ",");
};

/** Ölçülen eşlemeyi profilde kullanılacak rol çiftine çevirir. */
export function measuredRoles(calibration) {
  if (!calibration?.ok) return null;
  return { x_pos: calibration.x.column, y_pos: calibration.y.column };
}
