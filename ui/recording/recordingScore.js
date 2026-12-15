/**
 * recordingScore.js — KAYIT PUANLAMA: kayıtlı oturumu ANNOTATION'a karşı
 * puanlar (saf, DOM'suz, testli).
 *
 * Neden ayrı modül: `recordingVerdict` kaydın kendi tespitlerini "çiz / aday /
 * ele" diye böler ama DOĞRULUĞU ölçmez — tekrar ölçü bandı bir nesne etiketi
 * değildir. Operatörün sorusu "hat doğru mu buluyor?" ancak dışarıdan verilen
 * (annotation) etiketle cevaplanır. Bu modül o ölçümün TEK yeridir:
 *
 *   annotation (JSON) · kayıt (kare = tur, tespitler) → eşleşme → metrikler
 *
 * Kurallar:
 *  - Eşleşme KUTU ÖRTÜŞMESİdir (IoU ≥ eşik) ve BİRE BİRDİR: bir tespit bir
 *    etikete, bir etiket bir tespite bağlanır. Kutu kuralı `structureMerge.
 *    detectionBox`tur (ikinci kutu/komşuluk tanımı yazılmaz); x/z MERKEZdir.
 *  - Ölçülemeyen metrik `null` döner ve metin "ölçülemedi" der; 0 uydurulmaz.
 *  - Tanımsız bölme (0/0) `null`; tespit yokken duyarlılık 0'dır (kaçırılan
 *    var), kesinlik `null`dır (tahmin yok).
 *  - Kimlik sürekliliği YALNIZ iki tarafta da kimlik varsa ölçülür; yoksa
 *    `applied:false` ve sebep yazılır — kimlik uydurulmaz.
 *
 * Annotation biçimi (kaydın yanına `.annotations.json`):
 *   { "version":1, "file":"<ad>.bin",
 *     "frame":{"widthM":6,"lengthM":8},
 *     "frames":[{"pass":1,"objects":[
 *       {"id":"a","x":1.0,"z":2.0,"widthM":0.6,"lengthM":0.4,"type":"metal"}]}] }
 *   `pass` KAYIT ANALİZİNİN tur sayısıdır ve 2'den başlar (`recordingPassCount`
 *   en az iki tur koşar); x/z nesnenin MERKEZidir (m).
 *
 * SINIR: bu puanlama "annotation doğrudur" demez — etiketin kendisi ölçümün
 * referansıdır. Gecikme (hangi aşama ne kadar) bu modülün işi DEĞİLDİR; onu
 * uçtan uca gecikme bütçesi ölçer.
 */

import { detectionBox } from "../live/structureMerge.js";

/** Varsayılan eşleşme eşiği (IoU) — üretim değeri; sonda parametre geçirir. */
export const SCORE_IOU_DEFAULT = 0.5;

/**
 * İlk geçerli tur: kayıt analizi en az İKİ tur koşar
 * (`radarReplay.RECORDING_PASS_CHOICES` = 2…8) — tur 1 diye bir koşu yoktur.
 */
export const SCORE_PASS_MIN = 2;

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const positive = (value) => {
  const n = num(value);
  return n !== null && n > 0 ? n : null;
};

const round = (value, digits = 2) => Number(Number(value).toFixed(digits));

const text = (value) => (typeof value === "string" ? value.trim() : "");

function passOf(value) {
  const n = num(value);
  return n !== null && Number.isInteger(n) && n >= SCORE_PASS_MIN ? n : null;
}

/**
 * Annotation nesnesinin kutusu (merkez x/z + en/boy) — `detectionBox` ile AYNI
 * kural; ölçü yoksa `null` (uydurma kutu yok).
 */
export function boxOf(object) {
  return detectionBox(object) || null;
}

/** İki kutunun kesişim/birleşim oranı (IoU, 0..1; kutu yoksa 0). */
export function iouOfBoxes(a, b) {
  if (!a || !b) return 0;
  const dx = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const dz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
  if (!(dx > 0) || !(dz > 0)) return 0;
  const inter = dx * dz;
  const areaA = (a.x1 - a.x0) * (a.z1 - a.z0);
  const areaB = (b.x1 - b.x0) * (b.z1 - b.z0);
  const union = areaA + areaB - inter;
  return union > 0 ? Math.max(0, Math.min(1, inter / union)) : 0;
}

/**
 * Annotation JSON'unu çöz (nesne ya da metin; bozuk satır ATLANIR, sayılır).
 *
 * @param {object|string|null} raw
 * @param {{fileName?:string}} [options]
 * @returns {{ok:boolean, reason:string, file:string, version:number,
 *   frame:object|null, frames:Array<{pass:number, objects:Array}>, objects:number,
 *   skipped:number}}
 */
export function parseAnnotations(raw, { fileName = "" } = {}) {
  const empty = (reason, extra = {}) => ({
    ok: false,
    reason,
    file: String(fileName || ""),
    version: 1,
    frame: null,
    frames: [],
    objects: 0,
    skipped: 0,
    ...extra,
  });
  if (raw === null || raw === undefined || raw === "") return empty("annotation boş");
  let data = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return empty("annotation JSON okunamadı");
    }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return empty("annotation nesnesi değil");
  }
  const list = Array.isArray(data.frames) ? data.frames : null;
  if (!list || list.length === 0) return empty("annotation çerçevesi yok");

  let skipped = 0;
  let objects = 0;
  const byPass = new Map();
  for (const frame of list) {
    const pass = passOf(frame?.pass);
    const items = Array.isArray(frame?.objects) ? frame.objects : [];
    if (pass === null) {
      skipped += Math.max(1, items.length);
      continue;
    }
    if (byPass.has(pass)) {
      // Aynı tur iki kez yazılmış: SONRAKİ çerçeve atlanır (sessiz birleştirme
      // yok — hangi çerçevenin kullanıldığı belli olsun).
      skipped += Math.max(1, items.length);
      continue;
    }
    const valid = [];
    for (const object of items) {
      const box = boxOf(object);
      if (!box) {
        skipped += 1;
        continue;
      }
      valid.push({
        id: text(object?.id) || null,
        x: round(box.cx, 3),
        z: round(box.cz, 3),
        widthM: round(box.widthM, 3),
        lengthM: round(box.lengthM, 3),
        type: text(object?.type) || null,
      });
    }
    if (valid.length === 0) {
      skipped += 1;
      continue;
    }
    byPass.set(pass, valid);
    objects += valid.length;
  }
  if (byPass.size === 0) {
    return empty(`geçerli annotation çerçevesi yok (${skipped} satır atlandı)`, { skipped });
  }
  const frames = [...byPass.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([pass, valid]) => ({ pass, objects: valid }));
  const frame = data.frame && typeof data.frame === "object"
    ? {
      widthM: positive(data.frame.widthM),
      lengthM: positive(data.frame.lengthM),
    }
    : null;
  return {
    ok: true,
    reason: "",
    file: text(data.file) || String(fileName || ""),
    version: Number(data.version) || 1,
    frame: frame && frame.widthM && frame.lengthM ? frame : null,
    frames,
    objects,
    skipped,
  };
}

/**
 * Bir karede tespitleri etiketlerle BİRE BİR eşleştir (en yüksek IoU kazanır).
 *
 * @param {Array} detections
 * @param {Array} objects — annotation nesneleri
 * @param {{iou?:number}} [options]
 * @returns {{matches:Array<{detectionIndex:number, objectIndex:number, iou:number}>,
 *   missed:number[], falsePositives:number[], meanIoU:number|null}}
 */
export function frameMatches(detections = [], objects = [], { iou = SCORE_IOU_DEFAULT } = {}) {
  const dets = Array.isArray(detections) ? detections : [];
  const truths = Array.isArray(objects) ? objects : [];
  const limit = Number.isFinite(Number(iou)) ? Math.max(0, Math.min(1, Number(iou))) : SCORE_IOU_DEFAULT;
  const detBoxes = dets.map((detection) => detectionBox(detection) || null);
  const truthBoxes = truths.map((object) => boxOf(object));
  const pairs = [];
  for (let d = 0; d < detBoxes.length; d += 1) {
    if (!detBoxes[d]) continue;
    for (let o = 0; o < truthBoxes.length; o += 1) {
      if (!truthBoxes[o]) continue;
      const value = iouOfBoxes(detBoxes[d], truthBoxes[o]);
      if (value <= 0 || value < limit) continue;
      pairs.push({ detectionIndex: d, objectIndex: o, iou: value });
    }
  }
  // Sıra SABİT: yüksek IoU → düşük tespit indeksi → düşük nesne indeksi.
  pairs.sort((a, b) => (
    b.iou - a.iou
    || a.detectionIndex - b.detectionIndex
    || a.objectIndex - b.objectIndex
  ));
  const usedDetections = new Set();
  const usedObjects = new Set();
  const matches = [];
  for (const pair of pairs) {
    if (usedDetections.has(pair.detectionIndex) || usedObjects.has(pair.objectIndex)) continue;
    usedDetections.add(pair.detectionIndex);
    usedObjects.add(pair.objectIndex);
    matches.push({ ...pair, iou: round(pair.iou, 3) });
  }
  const missed = [];
  for (let o = 0; o < truths.length; o += 1) if (!usedObjects.has(o)) missed.push(o);
  const falsePositives = [];
  for (let d = 0; d < dets.length; d += 1) if (!usedDetections.has(d)) falsePositives.push(d);
  const mean = matches.length
    ? round(matches.reduce((sum, match) => sum + match.iou, 0) / matches.length, 3)
    : null;
  return { matches, missed, falsePositives, meanIoU: mean };
}

/**
 * Eşleşmiş çiftlerin merkez uzaklık hatası (m).
 *
 * @param {Array<{from:{x:number,z:number}, to:{x:number,z:number}}>} pairs
 * @returns {{count:number, meanM:number|null, rmsM:number|null, p90M:number|null}}
 */
export function positionError(pairs = []) {
  const distances = [];
  for (const pair of Array.isArray(pairs) ? pairs : []) {
    const from = pair?.from;
    const to = pair?.to;
    const dx = num(to?.x) !== null && num(from?.x) !== null ? num(to.x) - num(from.x) : null;
    const dz = num(to?.z) !== null && num(from?.z) !== null ? num(to.z) - num(from.z) : null;
    if (dx === null || dz === null) continue;
    distances.push(Math.hypot(dx, dz));
  }
  if (distances.length === 0) return { count: 0, meanM: null, rmsM: null, p90M: null };
  const mean = distances.reduce((sum, d) => sum + d, 0) / distances.length;
  const rms = Math.sqrt(distances.reduce((sum, d) => sum + d * d, 0) / distances.length);
  const sorted = [...distances].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * 0.9) - 1));
  return {
    count: distances.length,
    meanM: round(mean, 3),
    rmsM: round(rms, 3),
    p90M: round(sorted[index], 3),
  };
}

/**
 * Tespit kimliği — kayıt defteri (tur) kimliği ya da izleyici kimliği.
 *
 * Kutu kimliği `id` alanı NESNEDİR; `ledger.id` tur kimliğidir (`3.2` =
 * tur.sıra). Öncelik defterdedir (kayıt turu izi), yoksa izleyici, yoksa düz
 * `id` — ikinci bir kimlik seçim kuralı yazılmaz.
 */
export function detectionIdOf(detection) {
  return text(detection?.ledger?.id)
    || text(detection?.tracking?.id)
    || text(detection?.id)
    || "";
}

/**
 * Kimlik sürekliliği: etiket kimliği ↔ tespit kimliği (tur sırasıyla).
 *
 * Yalnız iki tarafta da kimlik varsa ölçülür. Her etiket için BASKIN tespit
 * kimliği (en çok eşleştiği) `carrier`dır; `switches` tur sırasında ardışık
 * eşleşmelerin BAŞKA kimliğe geçme sayısıdır. `dominantShare` = baskın kimlik
 * üzerindeki eşleşmelerin tüm eşleşmelere oranı — kimlik ne kadar tutarlı.
 *
 * @param {Array<{pass:number, objectId:string, detectionId:string}>} rows
 * @returns {{applied:boolean, reason:string, objects:Array, matches:number,
 *   objectCount:number, switches:number, dominantShare:number|null}}
 */
export function identityContinuity(rows = []) {
  const list = (Array.isArray(rows) ? rows : []).filter((row) => (
    row && text(row.objectId) && text(row.detectionId)
  ));
  if (list.length === 0) {
    return {
      applied: false,
      reason: "kimlik yok (etiket ya da tespit kimliği okunamadı)",
      objects: [],
      matches: 0,
      objectCount: 0,
      switches: 0,
      dominantShare: null,
    };
  }
  const clean = list.map((row) => ({
    pass: num(row.pass) ?? 0,
    objectId: text(row.objectId),
    detectionId: text(row.detectionId),
  }));
  const byObject = new Map();
  for (const row of clean) {
    if (!byObject.has(row.objectId)) byObject.set(row.objectId, []);
    byObject.get(row.objectId).push(row);
  }
  let switches = 0;
  let dominant = 0;
  const objects = [];
  for (const [objectId, group] of byObject.entries()) {
    const ordered = [...group].sort((a, b) => a.pass - b.pass);
    const votes = new Map();
    for (const row of ordered) votes.set(row.detectionId, (votes.get(row.detectionId) || 0) + 1);
    let carrier = "";
    let best = 0;
    for (const row of ordered) {
      const count = votes.get(row.detectionId) || 0;
      if (count > best) {
        carrier = row.detectionId;
        best = count;
      }
    }
    let objectSwitches = 0;
    for (let i = 1; i < ordered.length; i += 1) {
      if (ordered[i].detectionId !== ordered[i - 1].detectionId) objectSwitches += 1;
    }
    switches += objectSwitches;
    dominant += best;
    objects.push({
      objectId,
      carrier,
      matches: ordered.length,
      switches: objectSwitches,
    });
  }
  const total = clean.length;
  return {
    applied: true,
    reason: "",
    objects: objects.sort((a, b) => b.matches - a.matches || a.objectId.localeCompare(b.objectId)),
    matches: total,
    objectCount: objects.length,
    switches,
    dominantShare: total > 0 ? round(dominant / total, 3) : null,
  };
}

/**
 * Kayıtlı oturumu annotation'a karşı puanla (turlar eşleşir).
 *
 * @param {{frames?:Array<{pass:number, detections:Array}>,
 *   annotation?:object|string|null, iou?:number}} [input]
 * @returns {object} `ok:false` yalnız annotation yoksa/bozuksa; aksi hâlde
 *   sayılar (ölçülemeyen `null`) ve `text` (`scoreText`) döner.
 */
export function scoreRecording({ frames = [], annotation = null, iou = SCORE_IOU_DEFAULT } = {}) {
  const parsed = annotation && annotation.ok === true ? annotation : parseAnnotations(annotation);
  if (!parsed?.ok) {
    return {
      ok: false,
      reason: parsed?.reason || "annotation yok",
      text: scoreText({ ok: false, reason: parsed?.reason || "annotation yok" }),
      frames: 0,
      annotatedFrames: 0,
      unannotatedFrames: 0,
      missingFrames: 0,
      coverage: null,
      counts: { annotated: 0, detected: 0, tp: 0, fp: 0, fn: 0 },
      precision: null,
      recall: null,
      f1: null,
      meanIoU: null,
      position: { count: 0, meanM: null, rmsM: null, p90M: null },
      identity: { applied: false, reason: "annotation yok", switches: null, dominantShare: null },
      rows: [],
      note: "",
    };
  }
  const list = (Array.isArray(frames) ? frames : [])
    .filter((frame) => frame && passOf(frame.pass) !== null)
    .map((frame) => ({ pass: passOf(frame.pass), detections: Array.isArray(frame.detections) ? frame.detections : [] }));
  const byPass = new Map();
  for (const frame of list) {
    if (!byPass.has(frame.pass)) byPass.set(frame.pass, frame.detections);
  }
  const annotationPasses = parsed.frames.map((frame) => frame.pass);
  const annotated = new Set(annotationPasses);
  const positionPairs = [];
  const identityRows = [];
  const rows = [];
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let missingFrames = 0;
  for (const frame of parsed.frames) {
    const detections = byPass.get(frame.pass);
    if (detections === undefined) missingFrames += 1;
    const detected = detections || [];
    const match = frameMatches(detected, frame.objects, { iou });
    tp += match.matches.length;
    fp += match.falsePositives.length;
    fn += match.missed.length;
    for (const pair of match.matches) {
      const detection = detected[pair.detectionIndex];
      const object = frame.objects[pair.objectIndex];
      positionPairs.push({ from: detection, to: object });
      identityRows.push({
        pass: frame.pass,
        objectId: text(object?.id),
        detectionId: detectionIdOf(detection),
      });
    }
    rows.push({
      pass: frame.pass,
      detections: detected.length,
      objects: frame.objects.length,
      matched: match.matches.length,
      missed: match.missed.length,
      falsePositives: match.falsePositives.length,
      meanIoU: match.meanIoU,
    });
  }
  const unannotatedFrames = list.filter((frame) => !annotated.has(frame.pass)).length;
  const detectedTotal = list.reduce((sum, frame) => sum + frame.detections.length, 0);
  const objectTotal = parsed.objects;
  const precision = tp + fp > 0 ? round(tp / (tp + fp), 3) : null;
  const recall = tp + fn > 0 ? round(tp / (tp + fn), 3) : null;
  const f1 = precision !== null && recall !== null && precision + recall > 0
    ? round((2 * precision * recall) / (precision + recall), 3)
    : null;
  const matches = tp;
  const meanIoU = matches > 0
    ? round(rows.reduce((sum, row) => sum + (row.meanIoU ?? 0) * row.matched, 0) / matches, 3)
    : null;
  const position = positionError(positionPairs);
  const identity = identityContinuity(identityRows);
  const coverage = list.length > 0 ? round(annotated.size / list.length, 3) : null;
  const note = unannotatedFrames > 0
    ? `${unannotatedFrames} kare annotation dışında (puanlanmadı)`
    : "";
  const result = {
    ok: true,
    reason: "",
    file: parsed.file,
    frames: list.length,
    annotatedFrames: annotated.size,
    unannotatedFrames,
    missingFrames,
    coverage,
    counts: { annotated: objectTotal, detected: detectedTotal, tp, fp, fn },
    precision,
    recall,
    f1,
    meanIoU,
    position,
    identity,
    rows,
    note,
  };
  return { ...result, text: scoreText(result) };
}

const fmt = (value, digits = 2) => (
  value === null || value === undefined || !Number.isFinite(Number(value))
    ? "—"
    : Number(value).toFixed(digits).replace(".", ",")
);

/**
 * Puanın tek satır metni (panel/rapor aynı sözcüğü okur; ikinci biçim yok).
 *
 * @param {object|null} score `scoreRecording` çıktısı
 * @returns {string}
 */
export function scoreText(score = null) {
  if (!score) return "puanlama yok — annotation okunamadı";
  if (score.ok !== true) return `puanlama yok — ${text(score.reason) || "annotation yok"}`;
  const counts = score.counts || {};
  const position = score.position || {};
  const identity = score.identity || {};
  const parts = [
    `${Number(score.annotatedFrames) || 0} kare (${Number(score.frames) || 0} tur)`,
    `${Number(counts.tp) || 0} eşleşme · ${Number(counts.fp) || 0} yanlış pozitif · ${Number(counts.fn) || 0} kaçırılan`,
    `kesinlik ${fmt(score.precision)} · duyarlılık ${fmt(score.recall)} · F1 ${fmt(score.f1)}`,
    `IoU ort. ${fmt(score.meanIoU)}`,
    `konum RMSE ${fmt(position.rmsM)} m · p90 ${fmt(position.p90M)} m`,
  ];
  if (identity.applied === true) {
    parts.push(
      `kimlik ${Number(identity.switches) || 0} geçiş · baskın ${fmt(identity.dominantShare)}`,
    );
  } else {
    parts.push("kimlik ölçülemedi");
  }
  if (score.note) parts.push(score.note);
  return `puanlama: ${parts.join(" · ")}`;
}
