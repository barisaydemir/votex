/**
 * livePolar.js — CANLI 2B haritanın KUTUP (yön) görünümü (saf + testli).
 *
 * Neden: ölçüm, `#2/#3`'ü düz Kartezyen metre gibi çizince sabit yarıçaplı bir
 * yay çıkarıyor (ölçüldü: `|#2#3|` = 1 023–1 037 birim, 10 kayıt, CV %3–6).
 * O iki sayı yer koordinatı değil, cihazın yön vektörünün iki bileşeni. Bu modül
 * aynı noktaları YÖN olarak okur:
 *
 *   açı (deg)  = atan2(y, x)        → KONUM YÖNÜ (#2/#3 = konum, prob yönü DEĞİL)
 *   yarıçap    = |B| (ölçüm birimi) → o yönde ÖLÇÜLEN alan büyüklüğü
 *
 * Kurallar:
 * - Hiçbir sayı UYDURULMAZ: yön ve yarıçap yalnız gerçekten gelen noktalardan.
 *   Okunamayan nokta çizilmez, sayıya katılmaz ve `skipped` olarak SÖYLENİR.
 * - "Kuzey" iddiası yoktur: açı cihazın kendi çerçevesindedir, metin bunu yazar.
 * - AÇI DİLİ TEK (0.4.533): 0° = haritanın sağı, 90° = haritanın AŞAĞISI —
 *   Kartezyen harita ve cetvel (`planCompass`) ile AYNI. Çizim `cy + sin`
 *   kullanır; düşey ayna kaldırıldı (ölçüldü: aynayla aynı ölçüm ters tarafta
 *   görünüyordu — `reports/canli-sinyal/yon-tersligi.md`).
 * - Ölçüm yoksa model boştur (`count: 0`) — harita sahte nokta basmaz.
 *
 * Çizim bu dosyada DEĞİL: tuval `ui/ui/livePlanView.js` → `renderLivePolar`.
 */

/** Açı dilimi sayısı (doluluk ölçümü) — 30°'lik dilimler. */
export const POLAR_SECTOR_COUNT = 12;

/** Halka sayısı (yarıçap ızgarası). */
export const POLAR_RING_COUNT = 4;

import { MAG_UNIT_LABEL } from "../device/magUnit.js";

/** Ölçüm yokken künye satırı. */
export const POLAR_NO_MEASUREMENT = "kutup görünümü · ölçüm yok — nokta çizilmedi";

/**
 * Kutup kipinde 3B önizlemenin KAPALI olma sebebi — tek cümle, ekranda bu yazılır.
 *
 * 3B yüzey ölçülen ızgaradan METRE çerçevesinde kurulur (x/y düzlemi + manyetik
 * yükseklik). Kutup kipinin eksenleri derece ve ölçüm BİRİMİdir; aynı sahneyi o eksenlere
 * "taşımak" nT → metre gibi UYDURMA bir gösterim ölçeği isterdi. Bu yüzden çizim
 * durdurulur ve sebep yazılır — sessizce eski (metre) sahne gösterilmez.
 */
export const POLAR_SCENE_OFF_NOTE = `3B yüzey kapalı — metre çerçevesinde (x/y) çizilir, bu kipte eksenler derece ve ${MAG_UNIT_LABEL} · Metre kipine dönünce geri gelir`;

const DEG_PER_RAD = 180 / Math.PI;

/** Açıyı 0..360 aralığına indirger. */
export function normaliseDeg(deg) {
  const value = Number(deg);
  if (!Number.isFinite(value)) return 0;
  const wrapped = value % 360;
  return wrapped < 0 ? wrapped + 360 : wrapped;
}

/** İki açı arasındaki en kısa fark (−180…180). */
export function shortestDeg(delta) {
  const value = Number(delta);
  if (!Number.isFinite(value)) return 0;
  return ((value + 540) % 360) - 180;
}

/** Binlik ayırıcı olarak ince boşluk: "1 700" (yerel ayara bağlı değil). */
function spaced(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return "—";
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/**
 * Sayıyı okur; `null`/`undefined`/boş metin ÖLÇÜM DEĞİLDİR.
 *
 * `Number(null) === 0` tuzağı: eksik manyetik alan "0 nT" sanılıp merkeze
 * nokta konurdu (depoda tekrarlayan hata — testle kilitli).
 */
function readNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Dereceyi tam sayı yazar (yarım derece yuvarlanır). */
function degText(value) {
  const n = Number(value);
  return Number.isFinite(n) ? String(Math.round(n)) : "—";
}

/**
 * Noktaları kutup modeline çevirir.
 *
 * @param {Array<{x:number, y:number, magnetic:number}>} [points] — panelin
 *   `planPoints()` listesi (metre + |B| nT)
 * @param {{sectors?:number}} [options]
 * @returns {{
 *   spots: Array<{deg:number, radius:number, value:number}>,
 *   count:number, skipped:number,
 *   meanDeg:number|null, spanDeg:number|null, degFrom:number|null, degTo:number|null,
 *   radius:{min:number, max:number}|null, value:{min:number, max:number}|null,
 *   maxRadius:number, fullTurn:boolean,
 *   sectors:{count:number, counts:number[], empty:number}
 * }}
 */
export function polarModel(points = [], { sectors = POLAR_SECTOR_COUNT } = {}) {
  const list = Array.isArray(points) ? points : [];
  const sectorCount = Math.max(1, Math.floor(Number(sectors) || POLAR_SECTOR_COUNT));
  const counts = new Array(sectorCount).fill(0);
  const spots = [];
  let skipped = 0;
  let valueMin = Infinity;
  let valueMax = -Infinity;
  let radiusMin = Infinity;
  let radiusMax = -Infinity;
  let sumCos = 0;
  let sumSin = 0;

  for (const point of list) {
    const x = readNumber(point?.x);
    const y = readNumber(point?.y);
    const value = readNumber(point?.magnetic);
    // Okunamayan nokta çizilmez ve sayıya katılmaz (uydurma sıfır yok).
    if (x === null || y === null || value === null) {
      skipped += 1;
      continue;
    }
    const deg = normaliseDeg(Math.atan2(y, x) * DEG_PER_RAD);
    const radius = Math.abs(value);
    spots.push({ deg, radius, value });
    sumCos += Math.cos(deg / DEG_PER_RAD);
    sumSin += Math.sin(deg / DEG_PER_RAD);
    valueMin = Math.min(valueMin, value);
    valueMax = Math.max(valueMax, value);
    radiusMin = Math.min(radiusMin, radius);
    radiusMax = Math.max(radiusMax, radius);
    const index = Math.min(sectorCount - 1, Math.floor((deg / 360) * sectorCount));
    counts[index] += 1;
  }

  if (spots.length === 0) {
    return {
      spots: [],
      count: 0,
      skipped,
      meanDeg: null,
      spanDeg: null,
      degFrom: null,
      degTo: null,
      radius: null,
      value: null,
      maxRadius: 0,
      fullTurn: false,
      sectors: { count: sectorCount, counts, empty: counts.length },
    };
  }

  // Dairesel ortalama (bilgi amaçlı): yay 0/360 sınırını aşsa da bozulmaz.
  const meanDeg = normaliseDeg(Math.atan2(sumSin, sumCos) * DEG_PER_RAD);

  // Kapsanan yay = 360 − EN BÜYÜK BOŞLUK (dairesel aralık). Rastgele dağılımda
  // iki uç noktanın farkını almak yayı olduğundan dar gösterir; boşluk yöntemi
  // hem dar yayda hem 0/360 sınırını aşan veride doğru aralığı verir.
  const sortedDeg = spots.map((spot) => spot.deg).sort((a, b) => a - b);
  let gapIndex = 0;
  let largestGap = -1;
  for (let index = 0; index < sortedDeg.length; index += 1) {
    const next = index === sortedDeg.length - 1 ? sortedDeg[0] + 360 : sortedDeg[index + 1];
    const gap = next - sortedDeg[index];
    if (gap > largestGap) {
      largestGap = gap;
      gapIndex = index;
    }
  }
  const spanDeg = Math.max(0, Math.min(360, 360 - largestGap));
  // "Tam tur" = HER 30°'lik dilimde ölçüm var (boş dilim yok). Sabit bir
  // derece eşiği yazma: 6 noktalı yapay veri 360° kapsamaz, gerçek tarama kapsar.
  const empty = counts.filter((count) => count === 0).length;
  const fullTurn = empty === 0;

  return {
    spots,
    count: spots.length,
    skipped,
    meanDeg,
    spanDeg,
    degFrom: normaliseDeg(sortedDeg[(gapIndex + 1) % sortedDeg.length]),
    degTo: normaliseDeg(sortedDeg[gapIndex]),
    radius: { min: radiusMin, max: radiusMax },
    value: { min: valueMin, max: valueMax },
    maxRadius: radiusMax,
    fullTurn,
    sectors: { count: sectorCount, counts, empty },
  };
}

/**
 * Künye satırı — panel kendi cümlesini kurmaz.
 *
 * @param {ReturnType<typeof polarModel>} model
 */
export function polarMapText(model = null, { positionNote = "" } = {}) {
  if (!model || !model.count) return String(positionNote || "").trim() || POLAR_NO_MEASUREMENT;
  const bearing = model.fullTurn
    ? "yön tam tur (0…360°)"
    : `yön ${degText(model.degFrom)}°…${degText(model.degTo)}° (prob çerçevesi)`;
  const bits = [
    `kutup görünümü · ${bearing}`,
    `yarıçap |B| ${spaced(model.radius.min)}…${spaced(model.radius.max)} ${MAG_UNIT_LABEL}`,
    `${spaced(model.count)} nokta`,
  ];
  if (model.skipped > 0) bits.push(`${spaced(model.skipped)} satır okunamadı`);
  return bits.join(" · ");
}
