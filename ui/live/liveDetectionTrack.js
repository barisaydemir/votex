/**
 * liveDetectionTrack.js — CANLI 3D tespitlerini KARE KARE takip eden süreklilik
 * katmanı (saf, DOM'suz).
 *
 * Neden ayrı: `liveDetectionLedger` kaybolan satırı tutar ama yeni tespiti
 * "olgunlaşma" ve konum/kanıt yakınlığıyla eşleştirme yoktu; tek karelik
 * gürültü yeni satır açıyor, ızgara kayınca aynı hedef yeni kimlik alıyordu.
 * Bu modül her tespiti bir İZ (track) olarak taşır:
 *
 *   - ilk görüşte `tentative`, `TRACK_CONFIRM_HITS` ardışık turda görülünce
 *     `confirmed`; güven 0,5 → 1,0 (kısa onay/olgunlaşma),
 *   - eşleştirme KONUM + KUTUP + KANIT yakınlığıdır (kutu örtüşmesi ya da
 *     hücre cinsinden yakınlık; genlik/derinlik farkı skoru cezalandırır),
 *   - `matchAnchor` AÇIKKEN eşleştirme izin İLK ölçü kutusuna göre yapılır
 *     (gösterilen ölçü yine tazelenir): satır her turda son ölçüye taşınınca
 *     komşu tespitleri yutuyordu — defterde ölçülen aynı hata (0.4.675)
 *     canlı listede iz katmanında açık kalmıştı.
 *   - kaybolan iz en az `TRACK_MIN_VISIBLE_PASSES` tur görünür kalır ve
 *     `TRACK_RETRACT_PASSES` tura kadar kademeli söner; tek karede silinmez,
 *   - çıktı `tracking {id, age, hits, misses, confidence, state, confirmed}`
 *     taşır; render katmanı bu kimliği/yaşı doğrudan okur.
 *
 * SINIR: iz kimliği "aynı nesne" iddiası değildir; yalnız ölçülen kutuların
 * sürekliliğidir. Taranmayan alanda eksik sayılmaz (`detectionCoveredThisPass`
 * aynı kuralı kullanır).
 */

import { detectionBox } from "./structureMerge.js";
import {
  cellStepOf,
  detectionCoveredThisPass,
  detectionPolarity,
  overlapArea,
} from "./liveDetectionLedger.js";

import { captureTag } from "./detectionCapture.js";

/** İz "onaylandı" sayılmak için gereken ardışık tur sayısı. */
export const TRACK_CONFIRM_HITS = 2;

/** Kaybolan izin görünür kaldığı en az tur (tek karelik düşüşü yutar). */
export const TRACK_MIN_VISIBLE_PASSES = 3;

/**
 * Kaybolan izin söndürülerek tutulduğu tur sayısı (canlı varsayılanı).
 *
 * 6 → 10 (0.4.790): operatör "çizilen yapı çok hızlı kayboluyor, kilitleme zor
 * oluyor" dedi. Canlı analiz ritmi 2,5 s olduğu için 6 tur ≈ 15 s idi; 10 tur
 * ≈ 25 s. ALAN eşiği DEĞİL, gösterim histerezisidir — eşleştirme kuralı (kutu
 * örtüşmesi / hücre yakınlığı) DEĞİŞMEDİ.
 */
export const TRACK_RETRACT_PASSES = 10;

/** Oynatma: 120 ms karede 12 tur ≈ 1,4 s (defterin oynatma penceresiyle aynı). */
export const REPLAY_TRACK_RETRACT_PASSES = 12;

/** Kutu örtüşmese de aynı iz sayılan en büyük merkez uzaklığı (hücre). */
export const TRACK_MATCH_CELLS = 3;

/** Hücre boyu okunamazsa metre cinsinden eşleştirme yarıçapı. */
export const TRACK_MATCH_METERS = 2;

/** Genlik farkı skoru: 1'e yakın fark eşleşmeyi zayıflatır, silmez. */
export const TRACK_AMPLITUDE_TOLERANCE = 0.75;

/** Ölçülmüş iki derinlik bu kadar ayrışırsa skor cezalanır (m). */
export const TRACK_DEPTH_TOLERANCE_M = 1.2;

/** Konum/ölçü yumuşatma oranı: render titremesini azaltır, ölçüyü silmez. */
export const TRACK_SMOOTHING = 0.45;

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const round = (value, digits = 2) => (
  Number.isFinite(value) ? Number(value.toFixed(digits)) : null
);

export function createDetectionTracker() {
  return { tracks: [], pass: 0, nextId: 1 };
}

export function resetDetectionTracker(tracker) {
  if (!tracker || typeof tracker !== "object") return createDetectionTracker();
  tracker.tracks = [];
  tracker.pass = 0;
  tracker.nextId = 1;
  return tracker;
}

/** Ölçülen genlik (yoksa `null`; 0 uydurulmaz). */
function amplitudeOf(detection) {
  const raw = detection?.magnetic;
  if (raw === null || raw === undefined || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.abs(value) : null;
}

/** İki tespitin kanıt yakınlığı 0..1 (0 = aynı, 1 = çok farklı). */
function evidenceDistance(track, detection) {
  const a = amplitudeOf(track.detection);
  const b = amplitudeOf(detection);
  let amp = 0;
  if (a !== null && b !== null) {
    const scale = Math.max(1, a, b);
    amp = Math.min(1, Math.abs(a - b) / scale / TRACK_AMPLITUDE_TOLERANCE);
  }
  let depth = 0;
  const da = track.detection?.depthKnown === true ? num(track.detection.depth) : null;
  const db = detection?.depthKnown === true ? num(detection.depth) : null;
  if (da !== null && db !== null) {
    depth = Math.min(1, Math.abs(da - db) / TRACK_DEPTH_TOLERANCE_M);
  }
  return { amp, depth };
}

/**
 * Bir tespiti izle eşleştir (kutu örtüşmesi ya da hücre yakınlığı).
 *
 * @returns {{track:object, score:number}|null}
 */
function matchTrack(tracks, detection, { stepM = null, used = null, matchAnchor = false } = {}) {
  const polarity = detectionPolarity(detection);
  const box = detectionBox(detection);
  if (!box) return null;
  const radiusM = stepM !== null && stepM > 0
    ? stepM * TRACK_MATCH_CELLS
    : TRACK_MATCH_METERS;
  let best = null;
  for (const track of tracks) {
    if (used?.has(track)) continue;
    // Çapa açıksa eşleştirme referansı izin İLK ölçüsüdür; son ölçü (yumuşatılmış
    // `detection`) yalnız gösterimi tazeler. Çapa kapalıyken davranış eskisidir.
    const reference = matchAnchor === true && track.anchor ? track.anchor : track.detection;
    if (detectionPolarity(reference) !== polarity) continue;
    const previous = detectionBox(reference);
    if (!previous) continue;
    const overlap = overlapArea(previous, box);
    const distance = Math.hypot(box.cx - previous.cx, box.cz - previous.cz);
    if (!(overlap > 0) && distance > radiusM) continue;
    const evidence = evidenceDistance(track, detection);
    const position = overlap > 0
      ? 0
      : Math.min(1, distance / Math.max(1e-6, radiusM));
    const score = position + evidence.amp * 0.3 + evidence.depth * 0.2;
    if (!best || score < best.score) best = { track, score };
  }
  return best;
}

/** Ölçüyü yumuşat: her alan yalnız ölçülmüşse taşınır (`0` uydurulmaz). */
function smoothedDetection(previous, current) {
  const keys = ["x", "y", "z", "widthM", "lengthM", "depth"];
  const out = { ...current };
  for (const key of keys) {
    const a = num(previous?.[key]);
    const b = num(current?.[key]);
    if (a === null || b === null) continue;
    out[key] = round(a + (b - a) * TRACK_SMOOTHING, 3);
  }
  // SON ÖLÇÜLEN DERİNLİK KAYBOLMAZ: yeni turda temas yeniden bulunup derinlik
  // hücresi gelmezse (`depthKnown === false`, `depth` nötr 5 m yerleşimi) iz
  // önceki ÖLÇÜLMÜŞ derinliği taşır. Aksi hâlde `{...current}` bu bilgiyi ezer,
  // 3B radar `depthKnown !== false` filtresinde teması anında düşürür ve tutma
  // penceresi hiç çalışmaz. Konum/ölçü yine bu turun ölçümünden gelir.
  const currentDepth = num(current?.depth);
  const previousDepth = num(previous?.depth);
  const currentDepthKnown = current?.depthKnown !== false
    && currentDepth !== null && currentDepth > 0;
  const previousDepthKnown = previous?.depthKnown !== false
    && previousDepth !== null && previousDepth > 0;
  if (!currentDepthKnown && previousDepthKnown) {
    out.depth = round(previousDepth, 3);
    out.y = round(num(previous?.y) ?? -previousDepth, 3);
    out.depthKnown = true;
  }
  return out;
}

/**
 * Yeni turun tespitlerini iz defteriyle birleştir.
 *
 * @param {{tracks:Array, pass:number, nextId:number}} tracker — yerinde güncellenir
 * @param {Array} detections — bu turun ÖLÇÜLEN tespitleri
 * @param {{frame?:object|null, gridRes?:number, cells?:Array,
 *   confirmHits?:number, minVisiblePasses?:number, retractPasses?:number}} [options]
 * @returns {{detections:Array, added:number, confirmed:number, dropped:number,
 *   kept:number, note:string}} — `detections` görünür izler (tentative dahil;
 *   `tracking.confirmed` ile ayrılır)
 */
export function updateDetectionTracker(tracker, detections = [], {
  frame = null,
  gridRes = 0,
  cells = [],
  confirmHits = TRACK_CONFIRM_HITS,
  minVisiblePasses = TRACK_MIN_VISIBLE_PASSES,
  retractPasses = TRACK_RETRACT_PASSES,
  // KİMLİK ÇAPASI (varsayılan KAPALI): eşleştirme izin İLK ölçü kutusuna göre;
  // ölçü yine tazelenir. Defterde ölçüldü (0.4.675): satır her turda son ölçüye
  // taşınınca komşu tespitleri yutuyor ve tur sayısı arttıkça görünür yapı
  // düşüyordu (48 turda 76 → 42; çapayla düşüş yok). Canlı liste iz katmanını
  // okuduğu için aynı hata burada açık kalmıştı.
  matchAnchor = false,
  // YAKALAMA ETİKETİ (0.4.805): iz İLK kurulduğunda yazılır, sonra korunur.
  capture = null,
} = {}) {
  const book = tracker && typeof tracker === "object" ? tracker : createDetectionTracker();
  const captureOf = (detection) => captureTag({
    atMs: capture?.atMs,
    scanX: detection?.scanX,
    scanY: detection?.scanY,
    devicePoint: capture?.devicePoint ?? null,
    unit: capture?.unit ?? null,
  });
  if (!Array.isArray(book.tracks)) book.tracks = [];
  book.pass = Math.max(0, Math.floor(Number(book.pass) || 0)) + 1;
  const pass = book.pass;
  const list = (Array.isArray(detections) ? detections : [])
    .filter((detection) => detection && typeof detection === "object");
  const stepM = cellStepOf({ frame, gridRes });
  const needHits = Math.max(1, Math.floor(Number(confirmHits) || TRACK_CONFIRM_HITS));
  const minVisible = Math.max(1, Math.floor(Number(minVisiblePasses) || TRACK_MIN_VISIBLE_PASSES));
  const retractAfter = Math.max(minVisible, Math.floor(Number(retractPasses) || TRACK_RETRACT_PASSES));
  const used = new Set();
  const untouched = new Set(book.tracks);
  let added = 0;
  let confirmed = 0;

  for (const detection of list) {
    const hit = matchTrack(book.tracks, detection, { stepM, used, matchAnchor });
    if (hit) {
      const track = hit.track;
      track.detection = smoothedDetection(track.detection, detection);
      track.raw = detection;
      track.lastPass = pass;
      track.hits = Math.max(0, Number(track.hits) || 0) + 1;
      track.misses = 0;
      if (track.hits >= needHits && track.confirmed !== true) {
        track.confirmed = true;
        confirmed += 1;
      }
      used.add(track);
      untouched.delete(track);
      continue;
    }
    const created = {
      id: `t${book.nextId}`,
      detection,
      capture: captureOf(detection),
      raw: detection,
      // Çapa yalnız açıkken saklanır (kapalı yolda iz kaydı değişmez).
      ...(matchAnchor === true ? { anchor: detection } : {}),
      firstPass: pass,
      lastPass: pass,
      hits: 1,
      misses: 0,
      confirmed: needHits <= 1,
    };
    book.nextId += 1;
    book.tracks.push(created);
    used.add(created);
    added += 1;
    if (created.confirmed) confirmed += 1;
  }

  let dropped = 0;
  const survivors = [];
  for (const track of book.tracks) {
    if (!track) continue;
    if (!untouched.has(track)) {
      survivors.push(track);
      continue;
    }
    const covered = detectionCoveredThisPass(track.detection, {
      cells,
      frame,
      stepM: stepM ?? 0,
    });
    // Taranmayan alan eksik sayılmaz: iz korunur, yaşlanmaz.
    if (covered === true) track.misses = Math.max(0, Number(track.misses) || 0) + 1;
    const age = pass - track.firstPass + 1;
    if (covered === true && age >= minVisible && track.misses >= retractAfter) {
      dropped += 1;
      continue;
    }
    survivors.push(track);
  }
  book.tracks = survivors;

  const visible = book.tracks.map((track) => {
    const age = Math.max(1, pass - track.firstPass + 1);
    const hits = Math.max(1, Number(track.hits) || 1);
    const misses = Math.max(0, Number(track.misses) || 0);
    const isConfirmed = track.confirmed === true;
    // Güven: onay olgunluğu × tazelik. Eksik tur arttıkça düşer, sıfırlanmaz.
    const freshness = 1 - Math.min(1, misses / (retractAfter + 1));
    const confidence = round((isConfirmed ? 1 : Math.min(1, hits / needHits)) * freshness, 2);
    const det = track.detection;
    return {
      ...det,
      capture: track.capture || null,
      tracking: {
        id: track.id,
        age,
        hits,
        misses,
        confidence,
        state: misses > 0 ? "coasting" : (isConfirmed ? "confirmed" : "tentative"),
        confirmed: isConfirmed,
      },
      // Eski defter alanı: liste/sahne aynı solma penceresini okur.
      ledger: {
        id: track.id,
        firstPass: track.firstPass,
        lastPass: track.lastPass,
        misses,
        stale: misses > 0,
        retractPasses: retractAfter,
      },
    };
  });

  const kept = visible.filter((det) => det.tracking.misses > 0).length;
  const tentative = visible.filter((det) => !det.tracking.confirmed).length;
  const parts = [];
  if (kept > 0) parts.push(`${kept} iz sönümleniyor`);
  if (tentative > 0) parts.push(`${tentative} iz onay bekliyor`);
  if (added > 0) parts.push(`${added} yeni iz`);
  if (dropped > 0) parts.push(`${dropped} iz düştü (${retractAfter} tur görünür kaldı)`);
  return {
    detections: visible,
    added,
    confirmed,
    dropped,
    kept,
    note: parts.length ? `iz: ${parts.join(" · ")}` : "",
  };
}
