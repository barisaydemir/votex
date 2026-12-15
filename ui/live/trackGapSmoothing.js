/**
 * trackGapSmoothing.js — İZ BOŞLUKLARINI KÖPRÜLEME (Fikir 13).
 *
 * Neden ayrı: 2B harita izi ve bindirme yalnız ARDIŞIK ölçüm noktalarını
 * çiziyordu; bir karede tespit kaçınca iz kopuyor, iki ayrı kuyruk gibi
 * görünüyordu. Bu modül iz GEÇMİŞİNİ tutar ve ÖLÇÜLEN iki nokta arasındaki
 * kısa boşluğu doğrusal köprüyle kapatır — yeni bir tespit/hareket modeli
 * YAZMAZ.
 *
 * DÜRÜSTLÜK KURALLARI:
 *  - Köprü ÖLÇÜLEN iki kare arasındaki doğrusal yoldur; "cisim şuraya gitti"
 *    iddiası değildir. Köprü noktaları `bridged:true` taşır.
 *  - Boşluk `TRAIL_MAX_GAP_PASSES`ten uzunsa köprü KURULMAZ: segment bölünür
 *    (`breakBefore:true`) ve uydurma nokta üretilmez.
 *  - İz yalnız ÖLÇÜLEN kestirimlerden (`estimate.ok === true`) beslenir;
 *    sönümlenen tur ölçüm sayılmaz (aynı konum tekrar sayılıp iz şişmez).
 *  - Boşluk/köprü SAYISI ölçümdür; doğruluk hükmü DEĞİLDİR. Gerçek sahada
 *    "doğru köprü" etiketi (ground truth) yoktur — rapor bunu yazar.
 *
 * @module trackGapSmoothing
 */

/** Köprü kurulabilecek en uzun boşluk (tur). 1 tur = iki ardışık ölçüm. */
export const TRAIL_MAX_GAP_PASSES = 2;

/** İz başına bellekte tutulan en fazla ÖLÇÜM noktası. */
export const TRAIL_MAX_POINTS = 120;

/** Bellekte tutulan en fazla iz (uzun oturumda bellek sınırı). */
export const TRAIL_MAX_TRACKS = 32;

/** Biçim sürümü — durum JSON'a yazılabilir. */
export const TRAIL_SMOOTHER_VERSION = 1;

export const TRAIL_ASSUMPTIONS = Object.freeze([
  "köprü ÖLÇÜLEN iki kare arasındaki doğrusal yoldur; hareket/tespit iddiası değildir",
  "boşluk TRAIL_MAX_GAP_PASSES'ten uzunsa köprü KURULMAZ (segment bölünür, nokta uydurulmaz)",
  "iz yalnız ÖLÇÜLEN kestirimlerden beslenir; sönümlenen tur ölçüm sayılmaz",
]);

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

const trackIdOf = (estimate) => {
  const id = estimate?.trackId ?? estimate?.tracking?.id ?? null;
  return id === null || id === undefined || id === "" ? null : String(id);
};

/** Boş, saf durum — gizli mutable singleton YOK. */
export function createTrailSmoother() {
  return { version: TRAIL_SMOOTHER_VERSION, pass: 0, tracks: {} };
}

function cloneSmoother(smoother) {
  const base = smoother && typeof smoother === "object" ? smoother : {};
  const tracks = {};
  for (const [id, entry] of Object.entries(base.tracks || {})) {
    if (!entry || typeof entry !== "object") continue;
    tracks[id] = {
      id,
      points: Array.isArray(entry.points)
        ? entry.points
          .filter((point) => Number.isFinite(Number(point?.x)) && Number.isFinite(Number(point?.y)))
          .map((point) => ({
            x: Number(point.x),
            y: Number(point.y),
            pass: Math.max(0, Math.floor(Number(point.pass) || 0)),
          }))
        : [],
    };
  }
  return {
    version: TRAIL_SMOOTHER_VERSION,
    pass: Math.max(0, Math.floor(Number(base.pass) || 0)),
    tracks,
  };
}

/**
 * Bir analiz turunun ÖLÇÜLEN kestirimlerini iz geçmişine ekle.
 *
 * Aynı turda ikinci çağrı (panel bir karede iki kez koşabilir) noktayı İKİ KEZ
 * yazmaz; geçersiz/eksik kestirim iz açmaz.
 *
 * @param {object} smoother — `createTrailSmoother()` çıktısı
 * @param {Array} estimates — `liveAnalysis.positionEstimates`
 * @param {{maxPoints?:number, maxTracks?:number}} [options]
 * @returns {{state:object, updated:number, skipped:number, tracks:number}}
 */
export function appendTrailEstimates(smoother, estimates = [], {
  maxPoints = TRAIL_MAX_POINTS,
  maxTracks = TRAIL_MAX_TRACKS,
} = {}) {
  const state = cloneSmoother(smoother);
  const cap = Math.max(4, Math.floor(Number(maxPoints) || TRAIL_MAX_POINTS));
  const trackCap = Math.max(1, Math.floor(Number(maxTracks) || TRAIL_MAX_TRACKS));
  const pass = state.pass + 1;
  state.pass = pass;
  const list = Array.isArray(estimates) ? estimates : [];
  let updated = 0;
  let skipped = 0;

  for (const estimate of list) {
    if (!estimate || estimate.ok !== true) {
      skipped += 1;
      continue;
    }
    const id = trackIdOf(estimate);
    const x = num(estimate.x);
    const y = num(estimate.y);
    if (!id || x === null || y === null) {
      skipped += 1;
      continue;
    }
    const entry = state.tracks[id] || { id, points: [] };
    const last = entry.points[entry.points.length - 1];
    if (last && last.pass === pass) continue;
    entry.points.push({ x, y, pass });
    if (entry.points.length > cap) entry.points.splice(0, entry.points.length - cap);
    state.tracks[id] = entry;
    updated += 1;
  }

  const ids = Object.keys(state.tracks);
  if (ids.length > trackCap) {
    const ranked = ids
      .map((id) => ({
        id,
        lastPass: state.tracks[id].points[state.tracks[id].points.length - 1]?.pass ?? 0,
      }))
      .sort((a, b) => b.lastPass - a.lastPass);
    for (const item of ranked.slice(trackCap)) delete state.tracks[item.id];
  }

  return { state, updated, skipped, tracks: Object.keys(state.tracks).length };
}

/**
 * Ölçülen noktalar arasındaki kısa boşlukları doğrusal köprüyle kapat.
 *
 * @param {Array<{x:number,y:number,pass:number}>} points — eskiden yeniye
 * @param {{maxGapPasses?:number}} [options]
 * @returns {{points:Array<{x:number,y:number,pass:number,bridged:boolean,
 *   breakBefore:boolean}>, bridges:number, breaks:number, maxGap:number}}
 */
export function bridgeTrail(points = [], { maxGapPasses = TRAIL_MAX_GAP_PASSES } = {}) {
  const limit = Math.max(1, Math.floor(Number(maxGapPasses) || TRAIL_MAX_GAP_PASSES));
  const list = (Array.isArray(points) ? points : [])
    .filter((point) => Number.isFinite(Number(point?.x)) && Number.isFinite(Number(point?.y)))
    .map((point) => ({
      x: Number(point.x),
      y: Number(point.y),
      pass: Math.max(0, Math.floor(Number(point.pass) || 0)),
    }))
    .sort((a, b) => a.pass - b.pass);
  const out = [];
  let bridges = 0;
  let breaks = 0;
  let maxGap = 0;

  for (let index = 0; index < list.length; index += 1) {
    const point = list[index];
    const previous = index > 0 ? list[index - 1] : null;
    if (!previous) {
      out.push({ ...point, bridged: false, breakBefore: false });
      continue;
    }
    const gap = point.pass - previous.pass;
    maxGap = Math.max(maxGap, gap);
    if (gap <= 1) {
      out.push({ ...point, bridged: false, breakBefore: false });
      continue;
    }
    if (gap <= limit + 1) {
      // Köprü: ölçülen iki karenin doğrusal arası (yeni tespit değil).
      for (let step = 1; step < gap; step += 1) {
        const t = step / gap;
        out.push({
          x: previous.x + (point.x - previous.x) * t,
          y: previous.y + (point.y - previous.y) * t,
          pass: previous.pass + step,
          bridged: true,
          breakBefore: false,
        });
        bridges += 1;
      }
      out.push({ ...point, bridged: false, breakBefore: false });
      continue;
    }
    // Boşluk sınırın üstünde: köprü YOK, segment bölünür (uydurma nokta yok).
    out.push({ ...point, bridged: false, breakBefore: true });
    breaks += 1;
  }

  return { points: out, bridges, breaks, maxGap };
}

/**
 * İz satırı metni: ölçülen nokta + köprü + kesinti sayısı.
 * @param {{points?:Array, bridges?:number, breaks?:number, maxGap?:number}} [trail]
 * @returns {string} nokta yoksa boş dize (uydurma iz yok)
 */
export function trailText(trail = null) {
  const list = Array.isArray(trail?.points) ? trail.points : [];
  const measured = list.filter((point) => point?.bridged !== true).length;
  if (measured === 0) return "";
  const bridges = Math.max(0, Number(trail?.bridges) || 0);
  const breaks = Math.max(0, Number(trail?.breaks) || 0);
  const parts = [`iz ${list.length} nokta`, `${measured} ölçüm`];
  if (bridges > 0) parts.push(`${bridges} köprü`);
  if (breaks > 0) parts.push(`${breaks} kesinti`);
  return parts.join(" · ");
}
