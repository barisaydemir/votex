/**
 * planCompass.js — 2B HARİTANIN CETVELİ: pusula çerçevesi + ölçek çubuğu (saf).
 *
 * Operatör isteği: "haritanın yanına bir cetvel koy; kuzey güney batı doğu
 * şeklinde görüntünün üst kısmına dereceli olarak." Bu modül cetvelin
 * GEOMETRİSİNİ üretir: çizim `ui/livePlanView`, yerleşim `live/livePlanMap`.
 *
 * AÇI KURALI TEK — haritadaki yön okuyla AYNI:
 *   0° haritanın SAĞI (D), saat yönünde artar (90° ekranın altı = G, 180° sol =
 *   B, 270° üst = K). Harita `#2`yi sağa, `#3`ü aşağı yazar; yön oku da
 *   (`ui/live/heading`) aynı kuralı yazar, yani cetvelin taksimatı okla aynı
 *   dili konuşur (ikinci bir açı kuralı YOK).
 *
 * KUZEY İDDİASI YOK: cihaz manyetik kuzey ÖLÇMEZ (`#4-#6` anomali kanalı,
 * `#2/#3` konum/encoder). "K" harfi HARİTANIN ÜSTÜNÜ gösterir, pusula kuzeyini
 * değil; künye bunu her zaman yazar (`planCompassText` → `pusula kuzeyi değil`).
 *
 * ÖLÇEK ÇUBUĞU ölçülen çerçeveden türer (`planBounds`). Çerçeve yoksa çubuk
 * ÇİZİLMEZ ve sebep yazılır — uydurma metre yok. Okunur adımlar (0,1 · 0,25 ·
 * 1 · 5 · 25 m …) çubuk 40–90 px arasında kalsın diye seçilir.
 *
 * Taksimat yerleşimi ÇEMBER DEĞİL KARE kenarıdır: ışın haritanın kendi kare
 * sınırını nerede kesiyorsa tik oraya düşer (`t = half / max(|dx|,|dy|)`), yani
 * 45° köşeye, 0°/90°/180°/270° kenar ortasına gelir — haritanın gördüğü açıyla
 * birebir.
 */

/** Tik aralığı (derece): 15° → 24 tik. */
export const PLAN_COMPASS_TICK_DEG = 15;

/** Etiketli taksimat aralığı (derece): 45° → 8 etiket (4'ü harf). */
export const PLAN_COMPASS_LABEL_DEG = 45;

/**
 * Yön harfleri — bu çerçevede sabittir (açı kuralı yukarıda).
 * `deg` ÖLÇÜLEN derece değil, haritanın kendi eksenidir.
 */
export const PLAN_COMPASS_CARDINALS = [
  { deg: 0, letter: "D", name: "doğu" },
  { deg: 90, letter: "G", name: "güney" },
  { deg: 180, letter: "B", name: "batı" },
  { deg: 270, letter: "K", name: "kuzey" },
];

/** Künyede her zaman duran çerçeve uyarısı — tek kaynak. */
export const PLAN_COMPASS_NO_NORTH = "pusula kuzeyi değil";

/* * Tik boyları (px): küçük · 45° · harf. Kart tuvali ~0,53 × küçüldüğü için
 * (ölçüldü: 199 CSS px) tiksler ekranda ~3/4/6 px kalır.
 */
const TICK_MINOR_PX = 5;
const TICK_MAJOR_PX = 8;
const TICK_CARDINAL_PX = 12;
/** Etiketin tikten uzaklığı (px). */
const LABEL_GAP_PX = 6;

/** Yazı boyları (px, tuval uzayı): harf büyük, derece küçük. */
export const PLAN_COMPASS_LETTER_FONT = "600 16px monospace";
export const PLAN_COMPASS_DEGREE_FONT = "13px monospace";
export const PLAN_SCALE_FONT = "13px monospace";

/** Ölçek çubuğu: okunur metre adımları ve px sınırları. */
export const PLAN_SCALE_STEPS_M = [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200];
export const PLAN_SCALE_MIN_PX = 40;
export const PLAN_SCALE_MAX_PX = 90;

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Derecenin harfi (yalnız tam 0/90/180/270'te) — yoksa `null`. */
export function compassLetter(deg) {
  const d = finite(deg);
  if (d === null) return null;
  const hit = PLAN_COMPASS_CARDINALS.find((item) => item.deg === ((d % 360) + 360) % 360);
  return hit ? hit.letter : null;
}

/**
 * Bir derecenin haritanın kare sınırını kestiği nokta ve dışa bakan birim yön.
 * @returns {{dx:number, dy:number, x:number, y:number, t:number}}
 */
function edgePoint(cx, cy, half, deg) {
  const rad = (deg * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  // Kare: ışın ya düşey ya yatay kenara `half` uzaklıkta varır.
  const t = half / Math.max(Math.abs(dx), Math.abs(dy));
  return { dx, dy, x: cx + dx * t, y: cy + dy * t, t };
}

/**
 * Pusula çerçevesi (tiks + etiketler) — haritanın KENDİ kare sınırına kurulur.
 *
 * @param {{layout?:{ox:number,oy:number,size:number}|null}} [input]
 * @returns {{cx:number, cy:number, half:number,
 *   ticks:Array<{deg:number, major:boolean, cardinal:boolean, letter:string|null,
 *     x1:number, y1:number, x2:number, y2:number}>,
 *   labels:Array<{deg:number, text:string, letter:string|null,
 *     x:number, y:number, align:"left"|"right"|"center"}>}|null}
 *   düzen okunamıyorsa `null` (çerçeve uydurulmaz)
 */
export function planCompassRing({ layout = null } = {}) {
  const size = finite(layout?.size);
  const ox = finite(layout?.ox);
  const oy = finite(layout?.oy);
  if (size === null || !(size > 0) || ox === null || oy === null) return null;
  const half = size / 2;
  const cx = ox + half;
  const cy = oy + half;
  const ticks = [];
  const labels = [];
  for (let deg = 0; deg < 360; deg += PLAN_COMPASS_TICK_DEG) {
    const letter = compassLetter(deg);
    const cardinal = letter !== null;
    const major = deg % PLAN_COMPASS_LABEL_DEG === 0;
    const len = cardinal ? TICK_CARDINAL_PX : major ? TICK_MAJOR_PX : TICK_MINOR_PX;
    const edge = edgePoint(cx, cy, half, deg);
    ticks.push({
      deg,
      major,
      cardinal,
      letter,
      x1: edge.x,
      y1: edge.y,
      // Tik DIŞA bakar: harita verisinin üstüne yazılmaz.
      x2: edge.x + edge.dx * len,
      y2: edge.y + edge.dy * len,
    });
    if (!major) continue;
    const out = len + LABEL_GAP_PX;
    labels.push({
      deg,
      // Harf varsa yalnız harf (K/D/G/B); diğer 45°'ler derece yazar.
      text: cardinal ? letter : String(deg),
      letter,
      x: edge.x + edge.dx * out,
      y: edge.y + edge.dy * out,
      // Kenara yakın etiket İÇERİ doğru büyüsün (tuvalden taşmasın).
      align: edge.dx > 0.2 ? "right" : edge.dx < -0.2 ? "left" : "center",
    });
  }
  return { cx, cy, half, ticks, labels };
}

/**
 * Ölçek çubuğu — ÖLÇÜLEN çerçeveden.
 *
 * Uzunluk, çubuk 40–90 px arasında kalacak şekilde okunur adımlardan seçilir;
 * hiçbiri aralığa girmiyorsa en yakını alınır (yine ölçülen `pxPerM`den, sabit
 * metre yazılmaz).
 *
 * @param {{bounds?:object|null, layout?:object|null}} [input]
 * @returns {{ok:boolean, reason:string|null, lengthM:number|null, px:number,
 *   x:number, y:number, label:string|null, pxPerM:number|null}}
 */
export function planCompassScale({ bounds = null, layout = null } = {}) {
  const size = finite(layout?.size);
  const ox = finite(layout?.ox);
  const oy = finite(layout?.oy);
  const spanX = finite(bounds?.xMax) !== null && finite(bounds?.xMin) !== null
    ? Number(bounds.xMax) - Number(bounds.xMin)
    : null;
  const missing = (reason) => ({
    ok: false,
    reason,
    lengthM: null,
    px: 0,
    x: ox === null ? 0 : ox,
    y: oy === null ? 0 : oy,
    label: null,
    pxPerM: null,
  });
  if (size === null || !(size > 0) || ox === null || oy === null) return missing("harita düzeni yok");
  if (spanX === null || !(spanX > 0)) return missing("harita çerçevesi yok");
  const pxPerM = size / spanX;
  const inRange = PLAN_SCALE_STEPS_M.filter((m) => {
    const px = m * pxPerM;
    return px >= PLAN_SCALE_MIN_PX && px <= PLAN_SCALE_MAX_PX;
  });
  const lengthM = inRange.length > 0
    ? inRange[inRange.length - 1]
    : PLAN_SCALE_STEPS_M.reduce((best, m) => (
      Math.abs(m * pxPerM - (PLAN_SCALE_MIN_PX + PLAN_SCALE_MAX_PX) / 2)
        < Math.abs(best * pxPerM - (PLAN_SCALE_MIN_PX + PLAN_SCALE_MAX_PX) / 2) ? m : best
    ), PLAN_SCALE_STEPS_M[0]);
  return {
    ok: true,
    reason: null,
    lengthM,
    px: lengthM * pxPerM,
    // Sol alt köşe: K/G harfleri kenar ortasında, çubuk altta kalır.
    x: ox + 4,
    y: oy + size + 30,
    label: `${lengthM} m`,
    pxPerM,
  };
}

/**
 * Cetvel modeli (çerçeve + ölçek) — haritanın TEK modeline eklenir.
 * @param {{layout?:object|null, bounds?:object|null}} [input]
 */
export function planCompassModel({ layout = null, bounds = null } = {}) {
  return {
    // Yerleşim de modelde taşınır: çizim kareyi ikinci kez ölçmez.
    layout: layout || null,
    ring: planCompassRing({ layout }),
    scale: planCompassScale({ bounds, layout }),
  };
}

/**
 * Cetvel künyesi — panel cümle KURMAZ.
 *
 * Çerçeve her zaman yazılır (harita kendi eksenini anlatır); ölçek varsa
 * ölçülen metre, yoksa SEBEBİ. "Kuzey" iddiası her cümlede reddedilir.
 *
 * @param {object|null} compass — `planCompassModel` çıktısı
 * @param {{scaleClaim?:boolean}} [options] — `false`: konum çifti konum DEĞİL
 *   (eğim/yönelim), ölçek metresi iddia edilmez: "ölçek yok — konum çifti eğim"
 *   yazılır (çerçeve sayıları yine ölçülen yayılımdır, yalnız metre DENMEZ).
 * @returns {string} çerçeve yoksa boş dize (uydurma cetvel künyesi yok)
 */
export function planCompassText(compass = null, { scaleClaim = true } = {}) {
  if (!compass?.ring) return "";
  const parts = ["K üstte", "0° = D (haritanın sağı)"];
  if (scaleClaim !== true) parts.push("ölçek yok — konum çifti eğim/yönelim (metre iddiası yok)");
  else if (compass.scale?.ok === true) parts.push(`ölçek ${compass.scale.lengthM} m`);
  else parts.push(`ölçek yok${compass.scale?.reason ? ` — ${compass.scale.reason}` : ""}`);
  parts.push(PLAN_COMPASS_NO_NORTH);
  return `cetvel: ${parts.join(" · ")}`;
}

/**
 * KÖŞE GÜLÜ — haritanın SAĞ ÜST köşesine basılan pusula gülü (dört yön + ok).
 *
 * Kare çerçeve (`planCompassRing`) yalnız KARE haritaya kurulur; CSV ısı haritası
 * gibi en-boy oranı serbest tuvallerde çerçeve kenara oturmaz. Bu yüzden aynı
 * AÇI KURALIYLA (0° = sağ = D, 90° = alt = G, 180° = sol = B, 270° = üst = K)
 * köşeye kompakt bir gül üretilir — harfler `PLAN_COMPASS_CARDINALS`ten gelir,
 * ikinci bir yön listesi YOK.
 *
 * KUZEY İDDİASI YOK: ok haritanın ÜSTÜNÜ gösterir; künye (`planCompassRoseText`)
 * bunu her zaman yazar (`PLAN_COMPASS_NO_NORTH`).
 *
 * @param {{width?:number|null, height?:number|null, size?:number, gap?:number}} [input]
 * @returns {{ok:boolean, reason:string|null, center:{x:number,y:number}|null,
 *   radius:number, box:{x:number,y:number,w:number,h:number},
 *   letters:Array<{letter:string, name:string, deg:number, x:number, y:number,
 *     align:"left"|"right"|"center"}>,
 *   arrow:{x:number, y0:number, y1:number}|null}} tuval okunamıyorsa `ok:false`
 */
export function planCompassRose({ width = null, height = null, size = 46, gap = 7 } = {}) {
  const w = finite(width);
  const h = finite(height);
  const s = finite(size);
  const g = finite(gap);
  const empty = (reason) => ({
    ok: false,
    reason,
    center: null,
    radius: 0,
    box: { x: 0, y: 0, w: 0, h: 0 },
    letters: [],
    arrow: null,
  });
  if (w === null || h === null || !(w > 0) || !(h > 0)) return empty("harita tuvali yok");
  const margin = 4;
  const radius = Math.max(5, Math.min((s ?? 46) / 2 - (g ?? 7), w / 6, h / 5));
  const gg = Math.max(3, g ?? 7);
  // Harf kutusu: harfler dairenin dışında ama kutunun İÇİNDE kalır (taşma yok).
  const half = radius + gg + 6;
  if (half * 2 > w - margin * 2 || half * 2 > h - margin * 2) {
    return empty("harita gül için çok küçük");
  }
  const cx = w - margin - half;
  const cy = margin + half;
  const letters = PLAN_COMPASS_CARDINALS.map((item) => {
    const rad = (item.deg * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const d = radius + gg;
    return {
      letter: item.letter,
      name: item.name,
      deg: item.deg,
      x: cx + dx * d,
      y: cy + dy * d,
      // Kenardaki harf İÇERİ doğru büyür — tuvalden taşmaz.
      align: dx > 0.2 ? "left" : dx < -0.2 ? "right" : "center",
    };
  });
  return {
    ok: true,
    reason: null,
    center: { x: cx, y: cy },
    radius,
    box: { x: cx - half, y: cy - half, w: half * 2, h: half * 2 },
    letters,
    // Ok yukarı bakar: K harfi haritanın üstünü gösterir (kuzey ÖLÇÜLMEDİ).
    arrow: { x: cx, y0: cy + radius - 2, y1: cy - radius + 1 },
  };
}

/** Gül harfinin kenar sözcüğü (0° sağ = "sağda" …) — tek yer. */
const ROSE_EDGE_WORDS = { 0: "sağda", 90: "altta", 180: "solda", 270: "üstte" };

/**
 * Gül künyesi — panel/overlay cümle KURMAZ.
 *
 * Künye her zaman dört yönü ADIYLA yazar (operatör "kuzey güney batı doğu"
 * istedi) ve kuzeyin ölçülmediğini `PLAN_COMPASS_NO_NORTH` ile söyler.
 */
export function planCompassRoseText() {
  const parts = PLAN_COMPASS_CARDINALS.map((item) => {
    const edge = ROSE_EDGE_WORDS[item.deg] || "";
    return `${item.name} ${edge} (${item.letter})`;
  });
  parts.push(PLAN_COMPASS_NO_NORTH);
  return `yön: ${parts.join(" · ")}`;
}
