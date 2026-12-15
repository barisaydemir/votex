/**
 * dipolePairing.js — METALİN NEGATİF KANADINI boşluktan ayır (saf, DOM'suz, testli).
 *
 * FİZİK: gömülü demir cisim Dünya alanında İNDÜKLENMİŞ bir dipoldür. Türkiye'de
 * alan yere ≈ 55–62° eğimle girer; böyle bir dipolün manyetik izi TEK tepe
 * değil, bir POZİTİF tepe ile ona bitişik, daha zayıf bir NEGATİF kanattır
 * (kuzey hemisferde kanat tepenin kuzeyindedir). Sınıflandırma kuralı
 * "pozitif = metal (kırmızı), negatif = boşluk (mavi)" olduğu için bu kanat
 * metalin hemen yanında SAHTE bir mavi boşluk olarak çiziliyordu.
 *
 * KURAL (yön koşulu YOK — çerçeve her zaman kuzeye hizalı değil, pusula montaj
 * işareti kalibre edilmedi): bir negatif tespit bir metal tespitinin kanadı
 * sayılır ancak ÜÇ koşul birlikte sağlanırsa:
 *   1. BİTİŞİK: iki ayak izi kutusu arasındaki boşluk ≤ `DIPOLE_GAP_CELLS` hücre;
 *   2. ZAYIF: kanadın genliği (arka plandan düşüş) metalin genliğini
 *      (arka plandan yükseliş) aşmaz — oran ≤ `DIPOLE_MAX_LOBE_RATIO`;
 *   3. KÜÇÜK: kanadın ayak izi metalinkinin en çok `DIPOLE_MAX_AREA_RATIO` katı —
 *      metalin yanındaki büyük bir oda/boşluk kanat sayılmaz.
 * Arka plan = hücrelerin manyetik MEDYANI. Eşleştirme bire birdir: her metal en
 * çok bir kanat alır; aday çiftler önce boşluğa, sonra orana göre sıralanır.
 *
 * SONUÇ: kanat tespit listesinden ÇIKAR (boşluk sayılmaz, mavi çizilmez) ve
 * metal satırına `dipole` olarak bağlanır (kanat konumu, oran, boşluk, yön).
 * Yön (`bearingDeg`) bilgi içindir: çerçeve kuzeye hizalıysa kanatların aynı
 * yönde toplanması dipol fiziğini doğrular (`scripts/dipolePairingProbe`).
 */

/** Ayak izi kutuları arasındaki en büyük boşluk (hücre). 1 = komşu hücre. */
export const DIPOLE_GAP_CELLS = 1;

/** Kanat genliği / metal genliği üst sınırı (kanat tepeden güçlü olamaz). */
export const DIPOLE_MAX_LOBE_RATIO = 1;

/** Kanat ayak izi / metal ayak izi üst sınırı (alan, hücre sayısı). */
export const DIPOLE_MAX_AREA_RATIO = 3;

function median(values) {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return null;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

/** Tespitin yatay ayak izi kutusu (x: en, z: boy; merkez tespit konumu). */
function boxOf(det) {
  const x = Number(det?.x);
  const z = Number(det?.z);
  const w = Math.max(0, Number(det?.widthM) || 0);
  const l = Math.max(0, Number(det?.lengthM) || 0);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  return { x0: x - w / 2, x1: x + w / 2, z0: z - l / 2, z1: z + l / 2 };
}

/** İki kutu arasındaki boşluk (m); örtüşüyorsa 0. */
export function boxGapM(a, b) {
  const dx = Math.max(0, a.x0 - b.x1, b.x0 - a.x1);
  const dz = Math.max(0, a.z0 - b.z1, b.z0 - a.z1);
  return Math.hypot(dx, dz);
}

/**
 * Metal → kanat yönü (derece, 0 = +z, 90 = +x). Çerçeve kuzeye hizalıysa
 * +z kuzeydir (`magneticPosition`: y kuzey); değilse yalnız çerçeve yönüdür.
 */
export function lobeBearingDeg(metal, lobe) {
  const dx = Number(lobe.x) - Number(metal.x);
  const dz = Number(lobe.z) - Number(metal.z);
  if (!Number.isFinite(dx) || !Number.isFinite(dz) || (dx === 0 && dz === 0)) return null;
  const deg = (Math.atan2(dx, dz) * 180) / Math.PI;
  return Number(((deg + 360) % 360).toFixed(1));
}

/**
 * Metal tespitlerinin negatif kanatlarını bul ve listeden ayır.
 *
 * @param {Array<object>} detections — `buildStructureDetections` çıktısı
 * @param {{cells?:Array<{magnetic?:number}>, cellM?:number, gapCells?:number,
 *   maxLobeRatio?:number, maxAreaRatio?:number}} [options]
 * @returns {{detections:Array<object>, pairs:Array<object>, background:number|null}}
 */
export function pairDipoles(detections = [], {
  cells = [],
  cellM = 0,
  gapCells = DIPOLE_GAP_CELLS,
  maxLobeRatio = DIPOLE_MAX_LOBE_RATIO,
  maxAreaRatio = DIPOLE_MAX_AREA_RATIO,
} = {}) {
  const list = Array.isArray(detections) ? detections : [];
  const background = median((Array.isArray(cells) ? cells : []).map((c) => Number(c?.magnetic ?? c?.nT)));
  const step = Number(cellM) > 0 ? Number(cellM) : 0;
  // Arka plan ya da hücre boyu ölçülmediyse eşleştirme YAPILMAZ (uydurma yok).
  if (background === null || step === 0) return { detections: list, pairs: [], background };
  const gapLimit = Math.max(0, Number(gapCells) || 0) * step + 1e-9;

  const candidates = [];
  list.forEach((metal, mi) => {
    if (!(Number(metal?.sign) > 0) || metal?.type !== "metal") return;
    const up = Number(metal.magnetic) - background;
    const mBox = boxOf(metal);
    if (!(up > 0) || !mBox) return;
    list.forEach((lobe, li) => {
      if (!(Number(lobe?.sign) < 0)) return;
      const down = background - Number(lobe.magnetic);
      const lBox = boxOf(lobe);
      if (!(down > 0) || !lBox) return;
      const ratio = down / up;
      if (ratio > maxLobeRatio) return;
      const metalArea = Math.max(1, Number(metal.area) || 1);
      const lobeArea = Math.max(1, Number(lobe.area) || 1);
      if (lobeArea / metalArea > maxAreaRatio) return;
      const gapM = boxGapM(mBox, lBox);
      if (gapM > gapLimit) return;
      candidates.push({ mi, li, ratio, gapM, lobeArea, metalArea });
    });
  });
  candidates.sort((a, b) => (a.gapM - b.gapM) || (a.ratio - b.ratio));

  const usedMetal = new Set();
  const usedLobe = new Set();
  const pairs = [];
  for (const c of candidates) {
    if (usedMetal.has(c.mi) || usedLobe.has(c.li)) continue;
    usedMetal.add(c.mi);
    usedLobe.add(c.li);
    const metal = list[c.mi];
    const lobe = list[c.li];
    pairs.push({
      metalIndex: c.mi,
      lobeIndex: c.li,
      ratio: Number(c.ratio.toFixed(3)),
      gapM: Number(c.gapM.toFixed(3)),
      bearingDeg: lobeBearingDeg(metal, lobe),
      lobeType: String(lobe.type || ""),
      lobeArea: c.lobeArea,
      metalArea: c.metalArea,
      lobeX: Number(lobe.x),
      lobeZ: Number(lobe.z),
    });
  }
  if (!pairs.length) return { detections: list, pairs, background };

  const byMetal = new Map(pairs.map((p) => [p.metalIndex, p]));
  const out = [];
  list.forEach((det, i) => {
    if (usedLobe.has(i)) return;
    const pair = byMetal.get(i);
    if (!pair) {
      out.push(det);
      return;
    }
    out.push({
      ...det,
      dipole: {
        lobeX: pair.lobeX,
        lobeZ: pair.lobeZ,
        ratio: pair.ratio,
        gapM: pair.gapM,
        bearingDeg: pair.bearingDeg,
        lobeType: pair.lobeType,
        lobeArea: pair.lobeArea,
      },
    });
  });
  return { detections: out, pairs, background };
}

/** Kısa durum metni: kaç negatif kanat metale bağlandı. */
export function dipoleNoteText(pairs = []) {
  const n = Array.isArray(pairs) ? pairs.length : 0;
  return n > 0 ? `${n} negatif kanat metale bağlandı (dipol · boşluk sayılmadı)` : "";
}
