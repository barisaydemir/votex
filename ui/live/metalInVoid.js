/**
 * metalInVoid.js — CANLI 3D: metal tespitlerini birleştirir ve ÖLÇÜLEN
 * birleşik boşluğun (tünel · oda · mezar · sandık) AYAK İZİ içinde olanları
 * yazar.
 *
 * Operatör sorusu: "boşluk içi metal, tünel içi metal, oda içi metal, hatta
 * mezar ya da sandık içinde metal gösterilsin." Bu modül o soruyu GEOMETRİ ile
 * yanıtlar — "hazine var" hükmü vermez:
 *
 *   - Birleşik boşluğun ayak izi `structureMerge.mergeVoids`ten gelir (kutu
 *     `x0..x1` / `z0..z1`, metre). İkinci bir kutu kuralı yazılmaz.
 *   - Metal, bu kutunun İÇİNDE (merkez) ise "… içi metal" etiketi alır. Sınıf
 *     sözcüğü gövdenin KENDİ ölçülmüş biçiminden gelir (`objectShape`:
 *     tünel · oda-mezar · mezar · sandık); biçim bilinmiyorsa genel
 *     "BOŞLUK İÇİ METAL".
 *   - Derinlik: iki taraf da ölçülmüşse (`depthKnown`) `DEPTH_TOLERANCE_M`den
 *     fazla ayrışan metal "içinde" SAYILMAZ — kutu aynı yere düşse de farklı
 *     derinlikteki metal başka şeydir. Derinlik okunamıyorsa çelişki
 *     uydurulmaz, ama gerekçe `depthCompared=false` olarak taşınır.
 *   - Metal-metal birleştirme: aynı kutup + kutu boşluğu ≤ 1 hücre + en az 2
 *     üye (`structureMerge` komşuluk kuralıyla aynı ölçü: `detectionBox`,
 *     `boxGapM`, hücre adımı çerçeveden).
 *
 * SINIR (dürüstlük): etiket "aynı ayak izinde ölçüldü" demektir. Boşluğun
 * İÇİNDE değerli metal olduğu hükmü bu modülden ÇIKMAZ; metal tespitinin
 * kanıtı genliktir (`metalSignature`), boşluğun kanıtı düşük alandır.
 *
 * Saf: DOM/THREE/zaman bağımlılığı yok (test edilebilir).
 */

import { SHAPE_LABELS } from "../hybrid/objectShape.js";
import { MERGE, boxGapM, detectionBox } from "./structureMerge.js";

/** Metal birleştirme sınırları — boşluk komşuluğuyla AYNI ölçü (hücre). */
export const METAL_MERGE = Object.freeze({
  /**
   * İki metal arasında izin verilen en büyük kutu boşluğu (hücre).
   * KALİBRE (2026-12-11): gerçek kayıtlarda donatı ağı (en büyük metal öbeği)
   * 3 hücreye kadar bağ boşluğuyla tek parça oluyor; ölçüm
   * `reports/metal-birlestirme/esik-olcumu.md` (69 ağ koşumu, oy 3 hücre).
   * Eşik ağ dışındaki en yakın metale atlamıyor (minInter > 3 hücre).
   */
  GAP_CELLS: 3,
  /** Birleşik metal için en az üye sayısı. */
  MIN_MEMBERS: 2,
  /** Derinlik uyumu toleransı (m) — `structureMerge.MERGE` ile aynı sayı. */
  DEPTH_TOLERANCE_M: MERGE.DEPTH_TOLERANCE_M,
});

/** Birleşik metal grubunun satır etiketi (tek sözcük kaynağı). */
export const METAL_GROUP_LABEL = "BİRLEŞİK METAL";

/**
 * Birleştirme sınıfları (operatör düğmeleri): hangi yapı sınıfı birleştirilir.
 * Boşluk sınıfları VARSAYILAN AÇIK; `metal` öbeği de VARSAYILAN AÇIK
 * (2026-12-11: eşik gerçek donatı ağıyla kalibre edildi). "… içi metal"
 * ETİKETİ bu anahtara bağlı DEĞİL: metal yuvası ölçülürse etiket her zaman
 * yazılır. `void` = tünel/oda dışındaki boşluk gövdeleri (mezar, sandık, küp,
 * bilinmeyen). Bina modu VARSAYILAN KAPALI (liste sırasını değiştirir).
 */
export const MERGE_CLASSES = Object.freeze({ void: true, tunnel: true, room: true, building: false, metal: true });

/** Yuva sayılan düşük-alan türleri (metal yuva değildir). */
// KUYU (dikey yapı) da düşük alan yuvasıdır: içindeki metal "KUYU İÇİ METAL"
// etiketi alır (ELIC dökümündeki `shaft` yuvasıyla aynı dil).
export const LOW_CONTAINER_TYPES = new Set(["void", "tunnel", "chamber", "shaft"]);

/** Gövde biçimi → birleştirme sınıfı (tünel · oda · bina · geri kalan boşluk). */
export function bodyClassOf(shape) {
  if (shape === "tunnel") return "tunnel";
  if (shape === "tombRoom") return "room";
  if (shape === "building") return "building";
  return "void";
}

/** Sınıf süzgeci: geçerli boolean değeri alır, yoksa VARSAYILANA döner. */
export function normaliseMergeClasses(value) {
  const src = value && typeof value === "object" ? value : {};
  const out = {};
  for (const key of Object.keys(MERGE_CLASSES)) {
    out[key] = typeof src[key] === "boolean" ? src[key] : MERGE_CLASSES[key];
  }
  return out;
}

/**
 * Biçim → "… içi metal" sözcüğü. TEK sözlük: panel kendi cümlesini kurmaz.
 * `unknown` (ölçü bandı dışı) genel etiketi alır — tür uydurulmaz.
 */
export const CONTAINMENT_WORDS = Object.freeze({
  building: "BİNA İÇİ METAL",
  tunnel: "TÜNEL İÇİ METAL",
  tombRoom: "ODA İÇİ METAL",
  shaft: "KUYU İÇİ METAL",
  grave: "MEZAR İÇİ METAL",
  chest: "SANDIK İÇİ METAL",
  jar: "KÜP İÇİ METAL",
  unknown: "BOŞLUK İÇİ METAL",
});

/** Gövde biçimi → içinde metal sözcüğü (bilinmeyen biçim genel sözcüğü alır). */
export function metalContainerLabel(shape) {
  const key = typeof shape === "string" && Object.prototype.hasOwnProperty.call(CONTAINMENT_WORDS, shape)
    ? shape
    : "unknown";
  return CONTAINMENT_WORDS[key];
}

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

/** Türkçe ondalık biçim (durum cümlesi tek biçim kullanır). */
const fmt = (value, digits = 1) => {
  const n = num(value);
  return n === null ? "—" : n.toFixed(digits).replace(".", ",");
};

const isMetal = (detection) => String(detection?.type) === "metal";

/**
 * "Metal için yuva YOK" cümlesi — operatör etiketi neden görmediğini okur.
 * TEK kaynak: panel/sonda kendi cümlesini yazmaz.
 */
export const METAL_VOID_NONE = "boşluk ayak izi ölçülmedi — metal için yuva yok";

/**
 * En yakın metal ↔ boşluk ayak izi boşluğu (m). Ölçülemeyen kutu atlanır;
 * hiç çift yoksa `null` (uydurma mesafe yok).
 */
export function nearestMetalVoidGapM(metals = [], containers = []) {
  let best = null;
  for (const metal of Array.isArray(metals) ? metals : []) {
    if (!isMetal(metal)) continue;
    const mb = detectionBox(metal);
    if (!mb) continue;
    for (const container of Array.isArray(containers) ? containers : []) {
      const cb = detectionBox(container);
      if (!cb) continue;
      const gap = boxGapM(mb, cb);
      if (gap !== null && (best === null || gap < best)) best = gap;
    }
  }
  return best === null ? null : round(best);
}

/**
 * Operatöre DÜRÜST durum satırı: kaç metal var, kaç boşluk ayak izi ölçüldü,
 * hiçbiri metal içermiyorsa en yakın mesafe. Etiket varken boş dize döner
 * (özet zaten `annotateMetalsInVoids.note`ta).
 */
export function metalVoidStatusText({
  metals = 0,
  containers = 0,
  inside = 0,
  depthConflicts = 0,
  nearestGapM = null,
} = {}) {
  const m = Math.max(0, Math.floor(Number(metals) || 0));
  const c = Math.max(0, Math.floor(Number(containers) || 0));
  const i = Math.max(0, Math.floor(Number(inside) || 0));
  const d = Math.max(0, Math.floor(Number(depthConflicts) || 0));
  const kind = metalVoidStatusKind({ metals: m, containers: c, inside: i });
  if (kind === "labelled" || kind === "silent") return "";
  if (kind === "no-container") return `${m} metal · ${METAL_VOID_NONE}`;
  const gap = num(nearestGapM);
  const near = gap !== null ? ` (en yakın ${fmt(gap)} m)` : "";
  if (d > 0) {
    return `${m} metal · ${c} boşluk ayak izi var · ${d} metal kutunun içinde ama derinlik uyuşmuyor${near}`;
  }
  return `${m} metal · ${c} boşluk ayak izi var, hiçbiri metali içermiyor${near}`;
}

/**
 * Hücre adımı (m): metal birleştirme komşuluğu için çerçeve + ızgara.
 * Okunamıyorsa `null` — birleştirme yapılmaz (cm uydurulmaz).
 */
function cellStepOf(frame, gridRes) {
  const width = positive(frame?.widthM);
  const length = positive(frame?.lengthM);
  const res = positive(gridRes);
  if (width === null || length === null || res === null) return null;
  return (width + length) / 2 / res;
}

/** Kutup: metal tespitleri pozitif alan; yoksa varsayılan +1. */
function polarityOf(detection) {
  const sign = num(detection?.sign);
  if (sign !== null) return Math.sign(sign) || 1;
  return 1;
}

/**
 * Komşu metal tespitlerini tek gruba bağlar (union-find).
 *
 * @param {Array} detections — `liveAnalysis` tespit listesi (x/z metre)
 * @param {{frame?:object|null, gridRes?:number, gapCells?:number}} [options]
 * @returns {{bodies:Array, grouped:Set<number>, note:string, gapLimitM:number|null,
 *   dropped:Array<number>}} `grouped`: birleşik gruba giren tespit indeksleri
 */
export function mergeMetalDetections(detections = [], {
  frame = null,
  gridRes = 0,
  gapCells = METAL_MERGE.GAP_CELLS,
} = {}) {
  const list = (Array.isArray(detections) ? detections : []).filter((d) => d && typeof d === "object");
  const metals = list
    .map((detection, index) => ({ detection, index }))
    .filter(({ detection }) => isMetal(detection));
  const empty = {
    bodies: [],
    grouped: new Set(),
    dropped: [],
    gapLimitM: null,
    note: metals.length < METAL_MERGE.MIN_MEMBERS
      ? "birleşik metal yok — ikinci metal tespiti yok"
      : "birleşik metal yok — metaller komşu/derinlik tutmadı",
  };
  const step = cellStepOf(frame, gridRes);
  if (step === null) return { ...empty, note: "birleşik metal yok — hücre adımı ölçülmedi" };
  const requested = Number(gapCells);
  const cells = Number.isFinite(requested) && requested >= 0 ? requested : METAL_MERGE.GAP_CELLS;
  // Boşluk birleştirmesiyle AYNI düzeltme: 2 ondalığa aşağı yuvarlama bir
  // hücrelik toleransı kırpıyordu (0,484 → 0,48; tam bir hücrelik boşluk
  // 0,482 reddediliyordu). Eşik değişmiyor, niyet korunuyor.
  const gapLimitM = Math.ceil(cells * step * 100) / 100;

  const linked = [];
  const dropped = [];
  for (let i = 0; i < metals.length; i += 1) {
    for (let j = i + 1; j < metals.length; j += 1) {
      const a = metals[i].detection;
      const b = metals[j].detection;
      // Aynı kutup: artı ve eksi metal aynı gövde değildir.
      if (polarityOf(a) !== polarityOf(b)) continue;
      const gap = boxGapM(detectionBox(a), detectionBox(b));
      if (gap === null) {
        // Ayak izi okunamayan metal: birleştirilmez, gerekçe listelenir.
        if (!dropped.includes(metals[i].index)) dropped.push(metals[i].index);
        if (!dropped.includes(metals[j].index)) dropped.push(metals[j].index);
        continue;
      }
      if (gap > gapLimitM) continue;
      // Derinlik: iki taraf da ölçülmüşse uyum aranır.
      if (a.depthKnown === true && b.depthKnown === true) {
        const da = num(a.depth);
        const db = num(b.depth);
        if (da !== null && db !== null && Math.abs(da - db) > METAL_MERGE.DEPTH_TOLERANCE_M) continue;
      }
      linked.push([i, j]);
    }
  }

  const parent = metals.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (const [i, j] of linked) {
    const a = find(i);
    const b = find(j);
    if (a !== b) parent[b] = a;
  }
  const groups = new Map();
  metals.forEach((item, i) => {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(item);
  });

  const grouped = new Set();
  const bodies = [];
  for (const group of groups.values()) {
    if (group.length < METAL_MERGE.MIN_MEMBERS) continue;
    const boxes = group.map((item) => detectionBox(item.detection)).filter(Boolean);
    if (boxes.length !== group.length) continue;
    const x0 = Math.min(...boxes.map((box) => box.x0));
    const x1 = Math.max(...boxes.map((box) => box.x1));
    const z0 = Math.min(...boxes.map((box) => box.z0));
    const z1 = Math.max(...boxes.map((box) => box.z1));
    const depths = group
      .map((item) => (item.detection.depthKnown === true ? num(item.detection.depth) : null))
      .filter((value) => value !== null);
    const depthKnown = depths.length === group.length && depths.length > 0;
    const sorted = [...depths].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const depth = depthKnown
      ? round(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2)
      : null;
    const members = group.map((item) => item.index).sort((a, b) => a - b);
    for (const index of members) grouped.add(index);
    bodies.push({
      id: `metal-${bodies.length}`,
      type: "metal",
      merged: true,
      sign: polarityOf(group[0].detection),
      label: METAL_GROUP_LABEL,
      members,
      memberCount: members.length,
      x: round((x0 + x1) / 2),
      z: round((z0 + z1) / 2),
      x0: round(x0),
      x1: round(x1),
      z0: round(z0),
      z1: round(z1),
      widthM: round(x1 - x0),
      lengthM: round(z1 - z0),
      depth,
      depthKnown,
      gapLimitM,
      mergeText: `${METAL_GROUP_LABEL} · ${round(x1 - x0)} × ${round(z1 - z0)} m · ${members.length} tespit`,
    });
  }

  const note = bodies.length
    ? `birleşik metal: ${bodies.length} öbek · ${[...grouped].length} tespit`
    : empty.note;
  return { bodies, grouped, dropped, gapLimitM, note };
}

/**
 * Metal, birleşik boşluğun AYAK İZİ içinde mi? (merkez + derinlik kapısı)
 *
 * @param {object} metal
 * @param {object} body — `mergeVoids` gövdesi (x0/x1/z0/z1 metre)
 * @param {{depthToleranceM?:number}} [options]
 * @returns {{inside:boolean, depthCompared:boolean, depthConflict:boolean}}
 */
export function insideBodyFootprint(metal, body, {
  depthToleranceM = METAL_MERGE.DEPTH_TOLERANCE_M,
  ignoreDepth = false,
} = {}) {
  const x = num(metal?.x);
  const z = num(metal?.z);
  // Kutu TEK kuraldan (`structureMerge.detectionBox`, ölçü + merkez).
  // Tespit nesnesinin kendi `x0/z0` alanları BAŞKA bir şey olabilir (hücre
  // sınırı); onlara güvenilmez. Kutu kurulamazsa alanlar `null` kalır.
  const box = detectionBox(body);
  const x0 = num(box?.x0) ?? num(body?.x0);
  const x1 = num(box?.x1) ?? num(body?.x1);
  const z0 = num(box?.z0) ?? num(body?.z0);
  const z1 = num(box?.z1) ?? num(body?.z1);
  if (x === null || z === null || x0 === null || x1 === null || z0 === null || z1 === null) {
    return { inside: false, depthCompared: false, depthConflict: false };
  }
  if (x < Math.min(x0, x1) || x > Math.max(x0, x1) || z < Math.min(z0, z1) || z > Math.max(z0, z1)) {
    return { inside: false, depthCompared: false, depthConflict: false };
  }
  // DERİNLİĞİ YOK SAY: "kutu içinde ama yalnız derinlik yüzünden elendi"
  // sayısı bu yoldan ölçülür (ayrı tolerans/tavan uydurulmaz).
  if (ignoreDepth === true) return { inside: true, depthCompared: false, depthConflict: false };
  const bothKnown = metal?.depthKnown === true && body?.depthKnown === true;
  const dm = num(metal?.depth);
  const db = num(body?.depth);
  if (bothKnown && dm !== null && db !== null) {
    const conflict = Math.abs(dm - db) > (Number.isFinite(Number(depthToleranceM))
      ? Number(depthToleranceM)
      : METAL_MERGE.DEPTH_TOLERANCE_M);
    return { inside: !conflict, depthCompared: true, depthConflict: conflict };
  }
  return { inside: true, depthCompared: false, depthConflict: false };
}

/**
 * Kaç metal, yuvalardan en az birinin ayak izinin içinde? Derinlik kapısı
 * varsayılan AÇIK; `ignoreDepth:true` "kutu içinde, derinlik ne olursa olsun"
 * sayar. Panel ve sonda aynı kuralı buradan okur (ikinci sayım yazma).
 */
export function countMetalsInFootprint(metals = [], containers = [], { ignoreDepth = false } = {}) {
  const list = (Array.isArray(metals) ? metals : []).filter(isMetal);
  const bodies = Array.isArray(containers) ? containers : [];
  return list.filter((metal) => bodies.some((body) => (
    insideBodyFootprint(metal, body, { ignoreDepth }).inside
  ))).length;
}

/**
 * Dürüst durumun SINIFI (tek karar yeri): `labelled` (etiket var) · `silent`
 * (metal yok) · `no-container` (yuva yok) · `not-inside` (yuva var, metal
 * hiçbirinin içinde değil). Sonda özet sayacı bu sınıfı sayar.
 */
export function metalVoidStatusKind({ metals = 0, containers = 0, inside = 0 } = {}) {
  if ((Number(inside) || 0) > 0) return "labelled";
  if ((Number(metals) || 0) === 0) return "silent";
  if ((Number(containers) || 0) === 0) return "no-container";
  return "not-inside";
}

/**
 * Her metale, içinde bulunduğu birleşik gövdeyi yazar (kutu + sınıf sözcüğü).
 *
 * @param {Array} detections — analiz tespitleri (dizi DEĞİŞTİRİLMEZ)
 * @param {Array} bodies — yuva adayları: birleşik boşluklar VE tek boşluk
 *   tespitleri (tek boşluğun biçimi genelde `unknown` → genel etiket)
 * @returns {{detections:Array, rows:Array, inside:number, byShape:object, note:string}}
 */
export function annotateMetalsInVoids(detections = [], bodies = []) {
  const list = Array.isArray(detections) ? detections : [];
  // YUVA TÜRLERİ: motor düşük alanı `void` · `tunnel` · `chamber` diye
  // sınıflar (`structureTiers`); üçü de bir boşluk ayak izidir. Metal tespiti
  // (`type: "metal"`) yuva SAYILMAZ.
  const containers = (Array.isArray(bodies) ? bodies : [])
    .filter((body) => body && LOW_CONTAINER_TYPES.has(String(body.type)));
  const rows = [];
  let inside = 0;
  const byShape = {};
  const out = list.map((detection) => {
    if (!isMetal(detection)) return detection;
    let found = null;
    for (const body of containers) {
      const hit = insideBodyFootprint(detection, body);
      if (!hit.inside) continue;
      // Birden çok gövde içeriyorsa en KÜÇÜK ayak izi seçilir (en yakın yuva).
      const box = detectionBox(body);
      const x0 = box?.x0 ?? num(body.x0);
      const x1 = box?.x1 ?? num(body.x1);
      const z0 = box?.z0 ?? num(body.z0);
      const z1 = box?.z1 ?? num(body.z1);
      const area = x0 !== null && x1 !== null && z0 !== null && z1 !== null
        ? Math.abs((x1 - x0) * (z1 - z0))
        : Infinity;
      if (!found || area < found.area) found = { body, hit, area };
    }
    if (!found) return { ...detection, container: null, containerLabel: null, containerWhy: null };
    const shape = typeof found.body.shape === "string" ? found.body.shape : "unknown";
    const label = metalContainerLabel(shape);
    inside += 1;
    byShape[shape] = (byShape[shape] || 0) + 1;
    rows.push({ label, shape, bodyId: found.body.id ?? null, metalIndex: rows.length });
    const why = found.hit.depthCompared
      ? `metal ayak izi birleşik ${SHAPE_LABELS[shape] || "boşluk"} içinde; derinlik uyumlu`
      : `metal ayak izi birleşik ${SHAPE_LABELS[shape] || "boşluk"} içinde; derinlik karşılaştırılamadı`;
    return { ...detection, container: found.body.id ?? null, containerLabel: label, containerWhy: why };
  });
  const parts = [];
  if (inside > 0) {
    // "birleşik" DENMEZ: yuva tek boşluk tespiti de olabilir; cümle yalnız
    // ölçülen ayak izini söyler.
    parts.push(`${inside} metal boşluk ayak izinin içinde`);
    const detail = Object.entries(byShape)
      .map(([shape, count]) => `${MP_WORD(shape)} ${count}`)
      .join(" · ");
    if (detail) parts.push(detail);
  }
  return { detections: out, rows, inside, byShape, note: parts.join(" · ") };
}

/** Sınıf sayısı metni için kısa sözcük (etiketin küçük hâli). */
function MP_WORD(shape) {
  const label = metalContainerLabel(shape);
  return label.charAt(0) + label.slice(1).toLocaleLowerCase("tr");
}

/**
 * Birleşik metal satırı: "BİRLEŞİK METAL · 1,2 × 0,8 m · 3 tespit".
 * Panel kendi cümlesini kurmaz.
 */
export function metalGroupText(body = {}) {
  const parts = [
    METAL_GROUP_LABEL,
    `${round(Number(body.widthM) || 0)} × ${round(Number(body.lengthM) || 0)} m`,
    `${Math.max(0, Math.floor(Number(body.memberCount) || 0))} tespit`,
  ];
  if (body.depthKnown === true && num(body.depth) !== null) parts.push(`${round(body.depth)} m derinlik`);
  return parts.join(" · ");
}

/**
 * Birleşik metal öbeklerine de "… içi metal" etiketi yaz (gövde satırı).
 * Kural TEK: `insideBodyFootprint`.
 */
export function annotateMetalBodies(metalBodies = [], voidBodies = []) {
  const containers = (Array.isArray(voidBodies) ? voidBodies : [])
    .filter((body) => body && LOW_CONTAINER_TYPES.has(String(body.type)));
  return (Array.isArray(metalBodies) ? metalBodies : []).map((body) => {
    let found = null;
    for (const container of containers) {
      const hit = insideBodyFootprint(body, container);
      if (!hit.inside) continue;
      const box = detectionBox(container);
      const area = box ? Math.abs((box.x1 - box.x0) * (box.z1 - box.z0)) : Infinity;
      if (!found || area < found.area) found = { container, area };
    }
    if (!found) return { ...body, container: null, containerLabel: null, containerWhy: null };
    const shape = typeof found.container.shape === "string" ? found.container.shape : "unknown";
    return {
      ...body,
      container: found.container.id ?? null,
      containerLabel: metalContainerLabel(shape),
      containerShape: shape,
      containerWhy: `metal öbeği birleşik ${SHAPE_LABELS[shape] || "boşluk"} içinde`,
    };
  });
}

/** Metal birleştirme notu (analiz künyesi tek satırda basar). */
export function metalMergeNoteText({ bodies = [], note = "" } = {}) {
  const list = Array.isArray(bodies) ? bodies : [];
  if (!list.length) return String(note || "birleşik metal yok");
  const members = list.reduce((sum, body) => sum + (Number(body.memberCount) || 0), 0);
  return `birleşik metal: ${list.length} öbek · ${members} tespit`;
}
