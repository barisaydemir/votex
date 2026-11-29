/**
 * structureDefects.js — gövde YÜZEY kusurları (girinti/çıkıntı + duvar deliği)
 * ve "boşluğun içindeki metal" kuralı. SAF: three.js yok, ölçü üretmez.
 *
 * Operatör isteği (2026-11-26): "gövde detayını girinti çıkıntılarla çizmek
 * istiyorum; içindeki boşluk ya da delik olan yerleri yapısal bozulmalar gibi
 * ve içinde metal anomalisi varsa içine çizim yap — bunu kayıt analizinde
 * görmek istiyorum".
 *
 * SINIR (kanıt kuralı): buradaki her sayı GÖSTERİM kararıdır — ölçüm değil.
 * Kusurların boyutu/konumu ölçülen gövde boyutundan TÜRETİLİR ve deterministik
 * tohumla sabitlenir (aynı gövde her turda aynı kusuru taşır, "her analizde
 * değişen yapı" olmaz). Hiçbir çıktı "şurada şu kadar oyuk var" demez; çizim
 * yüzeyi pürüzlendirir, kanıt üretmez.
 *
 * Metal-in-boşluk kuralı İSTİSNADIR: bu bir ÖLÇÜM iddiasıdır (ayak izi
 * kapsama) — metal tespitinin merkezi, boşluk/oda tespitinin ölçülen ayak izi
 * içindeyse metal o gövdenin İÇİNE çizilir. Kapsama tutmuyorsa hiçbir şey
 * taşınmaz (uydurma "içeride" yok).
 */

/** Yüzey kusuru oranları — gövdenin EN KÜÇÜK kenarına göre (gösterim). */
export const DEFECT_STYLE = Object.freeze({
  /** Çıkıntı yarıçapı = min kenar × bu oran. */
  bumpFraction: 0.07,
  /** Girinti yarıçapı = min kenar × bu oran. */
  dentFraction: 0.055,
  /** Metre cinsinden alt/üst sınır (çok küçük/küçük gövdede okunur kalsın). */
  minRadiusM: 0.006,
  maxRadiusM: 0.16,
  /**
   * Çıkıntı sayısı — YALNIZ YAN yüzler (−x,+x,−z,+z), yüz başına eşit dağılır.
   * Üst/alt yüze çıkıntı konmaz: çekirdek `shrinkM` kadar küçültüldüğü için
   * tek yönlü çıkıntı gövdeyi çapasından kaydırıyordu (0.4.657'de ölçüldü:
   * dikey merkez 3,5 cm kaydı, `liveBodyGeometryProbe` kırmızı).
   * Operatör geri bildirimi (0.4.658): "deformeler daha fazla olabilir" →
   * 4 → 8 (yüz başına 2).
   */
  bumps: 8,
  /** Girinti sayısı (gövdenin içine doğru) — 3 → 6 (0.4.658, operatör). */
  dents: 6,
  /** Deliğin duvar boyunca payı (duvar uzunluğunun oranı). */
  breachMinFraction: 0.16,
  breachMaxFraction: 0.34,
  /** Deliğin yükseklik payı (duvar yüksekliğinin oranı, tabandan yukarı). */
  breachHeightFraction: 0.72,
  /** Delik ağzındaki moloz parçası sayısı. */
  rubble: 3,
});

/**
 * Tünel içi moloz/döküntü: ölçülen uzunluk boyunca deterministik parçalar.
 * Tünel bir BOŞLUK olduğu için "delik" zaten kendisidir; bu moloz içindeki
 * yapısal bozulmayı (çökme/döküntü) okutur. Konumlar gösterimdir.
 *
 * @returns {Array<{along:number, side:number, r:number}>|null} `along` −0,5..0,5
 */
export function tunnelDebrisSpec({ widthM, lengthM, heightM } = {}) {
  const size = bodySize({ widthM, lengthM, heightM });
  if (!size) return null;
  const { w, l } = size;
  const rand = randOf(seedOf("tunnel-debris", w.toFixed(3), l.toFixed(3)));
  const count = Math.max(3, Math.min(8, Math.round(l / 1.6)));
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const r = Math.max(0.05, Math.min(0.28, w * (0.07 + rand() * 0.06)));
    // Parça KEMERİN İÇİNDE kalmalı: uçtan taşarsa ölçülen uzunluk büyür.
    const limit = Math.max(0, 0.5 - (r + 0.02) / l);
    const along = Math.max(-limit, Math.min(limit, -0.42 + (i / Math.max(1, count - 1)) * 0.84 + (rand() - 0.5) * 0.08));
    const side = (rand() - 0.5) * Math.min(w * 0.55, w - 0.2);
    out.push({ along, side, r });
  }
  return out;
}

/**
 * Tünel TAVAN GÖÇÜĞÜ: kemerin iç yüzeyine oturan koyu oyuklar (gösterim).
 * Tünelin duvarı yok — "delik" yerine iç yüzeyde göçük okunur. Tepe ölçülen
 * yüksekliği AŞMAZ (merkez `h/2 − r`, dış uç tam `h/2`).
 *
 * @returns {Array<{along:number, r:number}>|null} `along` −0,5..0,5
 */
export function tunnelCollapseSpec({ widthM, lengthM, heightM } = {}) {
  const size = bodySize({ widthM, lengthM, heightM });
  if (!size) return null;
  const { w, l } = size;
  const rand = randOf(seedOf("tunnel-collapse", w.toFixed(3), l.toFixed(3)));
  const count = Math.max(2, Math.min(5, Math.round(l / 2.5)));
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const r = Math.max(0.08, Math.min(0.45, w * (0.14 + rand() * 0.12)));
    // Göçük uzunlamasına ölçeği 1,25: uçtan taşmasın (ölçülen boy büyümesin).
    const limit = Math.max(0, 0.5 - (r * 1.25 + 0.02) / l);
    const along = Math.max(-limit, Math.min(limit, -0.4 + (i / Math.max(1, count - 1)) * 0.8 + (rand() - 0.5) * 0.1));
    out.push({ along, r });
  }
  return out;
}

/** Yüzey kusuru taşıyan gövde biçimleri (metal/küp kendi dilini korur). */
export const RELIEF_SHAPES = Object.freeze(["unknown", "grave", "chest"]);

/**
 * Boşluk sayılan (içine çizim yapılabilen) gövde biçimleri — KÜÇÜK HARF.
 * Karşılaştırmalar `String(shape).toLowerCase()` ile yapılır; listeye camelCase
 * yazmak "tombRoom" tespitini sessizce kaçırır (bir kez ölçüldü).
 */
/** Boşluk sayılan (içine çizim yapılabilen) gövde biçimleri — KÜÇÜK HARF. */
export const VOID_SHAPES = Object.freeze(["tombroom", "void", "room", "tunnel"]);

/**
 * DUVARLI boşluklar (duvarda delik açılabilenler). Tünel burada DEĞİL: onun
 * boşluğu D-kemerin kendisidir, duvarı yok — tünel içi döküntüsü ayrı kural
 * (`tunnelDebrisSpec`).
 */
export const ROOM_SHAPES = Object.freeze(["tombroom", "void", "room"]);

/** Deterministik tohum: biçim + ölçü (m, 3 hane) → 32 bit. */
function seedOf(...parts) {
  const text = parts.map((part) => String(part)).join("|");
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

/** Tohumlu doğrusal eşleşme üreteci (0..1). */
function randOf(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const num = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null);

/** Ölçülen üç kenar (m) — biri yoksa `null` (uydurma kutu yok). */
export function bodySize({ widthM, lengthM, heightM } = {}) {
  const w = num(widthM);
  const l = num(lengthM);
  const h = num(heightM);
  if (w === null || l === null || h === null) return null;
  return { w, l, h };
}

/** Yarıçapı ölçülen gövdeye göre sınırla (gösterim). */
function radiusFor(shortest, fraction) {
  const raw = shortest * fraction;
  return Math.max(DEFECT_STYLE.minRadiusM, Math.min(DEFECT_STYLE.maxRadiusM, raw));
}

/**
 * Gövde yüzey kusuru: 5 yüzde çıkıntı + içeri doğru girintiler.
 *
 * Konumlar gövde MERKEZLİ yerel uzaydadır (m). Çıkıntı merkezi çekirdek
 * yüzeyinin üstünde durur, dış ucu ÖLÇÜLEN yarı-kenara tam oturur — yani
 * gövde zarfı büyümez (`shrinkM` kadar küçültülen çekirdek + çıkıntı = ölçü).
 *
 * @returns {{shrinkM:number, bumps:Array<{x:number,y:number,z:number,r:number}>,
 *   dents:Array<{x:number,y:number,z:number,r:number}>}|null} ölçü yoksa `null`
 */
export function reliefSpec({ shape = "unknown", widthM, lengthM, heightM } = {}) {
  const key = String(shape || "unknown").toLowerCase();
  if (!RELIEF_SHAPES.includes(key)) return null;
  const size = bodySize({ widthM, lengthM, heightM });
  if (!size) return null;
  const { w, l, h } = size;
  const shortest = Math.min(w, l, h);
  const r = radiusFor(shortest, DEFECT_STYLE.bumpFraction);
  // Çekirdek her eksende `r` kadar küçülür; çıkıntı dış ucu ölçülen yarı-kenara
  // değer. Çok ince gövdede çekirdek sıfıra düşmesin diye yarıçap kırpılır.
  const shrink = Math.min(r, Math.min(w, l, h) * 0.25);
  const rand = randOf(seedOf("relief", key, w.toFixed(3), l.toFixed(3), h.toFixed(3)));
  const cx = w / 2 - shrink;
  const cy = h / 2 - shrink;
  const cz = l / 2 - shrink;
  const spread = () => 0.2 + rand() * 0.6;
  // Yüz başına TEK çıkıntı: dış uçları zarfı tam tutar (ölçü değişmez).
  const faces = [
    { x: -cx, y: 0, z: 0 },
    { x: cx, y: 0, z: 0 },
    { x: 0, y: 0, z: -cz },
    { x: 0, y: 0, z: cz },
  ];
  // `cy` yalnız çekirdek yarı-yüksekliği; üst/alt yüz çıkıntısı YOK (bkz.
  // `DEFECT_STYLE.bumps`) — zarf dikeyde simetrik kalır.
  // Çıkıntı YALNIZ yan yüzlerde; yüz başına `perFace` tane. Kayma, çıkıntının
  // kendi yarıçapı kadar İÇERİDE tutulur: zarf (ölçülen yarı-kenar) aşılmaz.
  const within = (extent, radius, t) => (t - 0.5) * Math.max(0, extent - 2 * radius) * 0.9;
  const perFace = Math.max(1, Math.round(DEFECT_STYLE.bumps / faces.length));
  const bumps = [];
  for (const face of faces) {
    for (let k = 0; k < perFace; k += 1) {
      // Aynı yüzdeki çıkıntılar üst üste binmesin: dilim ortası + sapma.
      const u = Math.min(0.95, Math.max(0.05, (k + 0.5) / perFace + (rand() - 0.5) * 0.3));
      const v = spread();
      if (face.x !== 0) {
        bumps.push({ x: face.x, y: within(h, shrink, v), z: within(l, shrink, u), r: shrink });
      } else {
        bumps.push({ x: within(w, shrink, u), y: within(h, shrink, v), z: face.z, r: shrink });
      }
    }
  }
  const dr = radiusFor(shortest, DEFECT_STYLE.dentFraction);
  const dents = [];
  for (let i = 0; i < DEFECT_STYLE.dents; i += 1) {
    // Girinti yüzeyin hemen İÇİNDE: dış ucu yüzeyin altında kalır (zarf büyümez).
    const axis = i % 3;
    const u = spread();
    const v = spread();
    if (axis === 0) dents.push({ x: (u > 0.5 ? 1 : -1) * (w / 2 - dr * 1.6), y: (v - 0.5) * h * 0.5, z: (u - 0.5) * l * 0.6, r: dr });
    else if (axis === 1) dents.push({ x: (u - 0.5) * w * 0.6, y: (v - 0.5) * h * 0.5, z: (u > 0.5 ? 1 : -1) * (l / 2 - dr * 1.6), r: dr });
    else dents.push({ x: (u - 0.5) * w * 0.6, y: h / 2 - dr * 1.8, z: (v - 0.5) * l * 0.6, r: dr });
  }
  return { shrinkM: shrink, bumps, dents };
}

/**
 * Oda/boşluk duvarındaki YAPISAL BOZULMA (delik): hangi duvar, duvar boyunca
 * hangi aralık. Duvar uzunluğu ve yüksekliği ÖLÇÜLEN gövdeden gelir; deliğin
 * boyu orandır (gösterim), konumu deterministiktir.
 *
 * @returns {{wall:"north"|"south"|"west"|"east", from:number, to:number,
 *   height:number, wallLengthM:number, heightM:number}|null}
 */
export function breachSpec({ shape = "tombRoom", widthM, lengthM, heightM } = {}) {
  const size = bodySize({ widthM, lengthM, heightM });
  if (!size) return null;
  if (!ROOM_SHAPES.includes(String(shape || "tombRoom").toLowerCase())) return null;
  const { w, l, h } = size;
  const rand = randOf(seedOf("breach", shape, w.toFixed(3), l.toFixed(3), h.toFixed(3)));
  const walls = ["north", "south", "west", "east"];
  const wall = walls[Math.floor(rand() * walls.length) % walls.length];
  const wallLengthM = wall === "north" || wall === "south" ? w : l;
  const fraction = DEFECT_STYLE.breachMinFraction
    + rand() * (DEFECT_STYLE.breachMaxFraction - DEFECT_STYLE.breachMinFraction);
  const openingM = Math.min(wallLengthM * fraction, wallLengthM * 0.6);
  // Delik duvarın ORTASINDAN kaçık durur (kapı gibi değil, kırık gibi).
  const center = (rand() - 0.5) * (wallLengthM - openingM) * 0.7;
  return {
    wall,
    from: center - openingM / 2,
    to: center + openingM / 2,
    height: h * DEFECT_STYLE.breachHeightFraction,
    wallLengthM,
    heightM: h,
    widthM: w,
    lengthM: l,
  };
}

/**
 * "Boşluğun İÇİNDEKİ metal": metal tespitinin merkezi, bir boşluk/oda
 * tespitinin ÖLÇÜLEN ayak izinin içindeyse o gövdenin içine çizilir.
 *
 * Birden çok gövde kapsıyorsa EN KÜÇÜK ayak izli seçilir (en özel gövde);
 * eşitlikte liste sırası (deterministik). Metal zaten kendi gövdesiyse atlanır.
 *
 * @param {Array<Object>} structures — `{type, shape, x, z, widthM, lengthM}` tespitleri
 * @returns {{contents: Map<number, number[]>, insideOf: Map<number, number>}}
 *   `contents`: gövde indeksi → içine çizilecek metal indeksleri
 *   `insideOf`: metal indeksi → gövde indeksi
 */
export function metalInsideRule(structures = []) {
  const contents = new Map();
  const insideOf = new Map();
  const list = Array.isArray(structures) ? structures : [];
  const isVoid = (s) => {
    const shape = String(s?.shape || "").toLowerCase();
    const type = String(s?.type || "").toLowerCase();
    return VOID_SHAPES.includes(shape) || type === "void" || shape === "tombroom";
  };
  const isMetal = (s) => {
    const shape = String(s?.shape || "").toLowerCase();
    const type = String(s?.type || "").toLowerCase();
    return shape === "metal" || type === "metal";
  };
  // `Number(null) === 0` TUZAĞI: koordinatsız tespit 0,0'da sanılıp bir
  // boşluğun "içinde" sayılıyordu — boş/`null` değer ölçüm SAYILMAZ.
  const numOf = (value) => {
    if (value === null || value === undefined || value === "") return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  };
  list.forEach((item, metalIndex) => {
    if (!isMetal(item)) return;
    const mx = numOf(item.x);
    const mz = numOf(item.z);
    if (mx === null || mz === null) return;
    let best = null;
    list.forEach((body, bodyIndex) => {
      if (bodyIndex === metalIndex || !isVoid(body)) return;
      const bx = numOf(body.x);
      const bz = numOf(body.z);
      const bw = numOf(body.widthM);
      const bl = numOf(body.lengthM);
      if (bx === null || bz === null || bw === null || bl === null) return;
      if (Math.abs(mx - bx) > bw / 2 || Math.abs(mz - bz) > bl / 2) return;
      const area = bw * bl;
      if (!best || area < best.area) best = { bodyIndex, area };
    });
    if (!best) return;
    insideOf.set(metalIndex, best.bodyIndex);
    const bucket = contents.get(best.bodyIndex) || [];
    bucket.push(metalIndex);
    contents.set(best.bodyIndex, bucket);
  });
  return { contents, insideOf };
}
