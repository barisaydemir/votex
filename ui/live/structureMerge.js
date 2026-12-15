/**
 * structureMerge.js — CANLI 3D: tek tek boşlukları, TEKRAR EDEN ölçüden
 * (EN/BOY + derinlik) tek gövdeye birleştirir; gövdenin üstündeki simetrik
 * çıkıntıları ve giriş adayını ÖLÇEREK yazar (saf, DOM'suz, testli).
 *
 * Operatör sorusu: "boşluklar tek tek duruyor; hangisi tünel, hangisi oda,
 * hangisi mezar/sandık, giriş nerede?" Bu modül o soruyu ölçüyle yanıtlar:
 *
 *   1. TEKRAR (`recurringSizeBands`): aynı EN/BOY bandında birden çok tespit
 *      varsa o ölçü tekrar ediyordur — bir yapının parçaları aynı ölçüyü verir.
 *   2. BİRLEŞTİRME (`mergeVoids`): aynı kutup (negatif) + derinlik uyumu +
 *      en çok `MAX_GAP_CELLS` hücre aralık → tek gövde. **Ölçü bandı şart
 *      değildir**: değen/örtüşen ya da bir hücreye kadar yaklaşan boşluklar
 *      zayıf sinyalle de birleşir (operatör kuralı). Güven/genlik kapısı yoktur.
 *      KAPSAM: `void` · `tunnel` · `chamber` (düşük alan sınıfları) birlikte
 *      birleşir — binada parçalanan tünel/oda tek gövdeye toplanır. METAL
 *      kapsam dışıdır (kanıtı genlik, biçim değil).
 *   3. BİÇİM: birleşik gövdenin türü mevcut bant tablosundan okunur
 *      (`objectShape.SHAPE_BANDS`, ikinci tablo yok); tek boşluğa tür verme
 *      yasağı (`objectShape` boşluk dalı) AYNEN durur — bant yalnız birleşme
 *      kanıtıyla (`evidence.merged`) devreye girer.
 *   4. ÇIKINTI (`symmetricProtrusions`): gövdenin üst halkasındaki yüksek
 *      hücreler gövdenin ÖLÇÜLEN simetri eksenine göre aynalı eşleşiyorsa
 *      "simetrik çıkıntı". Eşleşme yoksa iddia yok.
 *   5. GİRİŞ (`symmetricProtrusions(...).entrance`): halka yeterince kapalıysa
 *      en büyük ÖLÇÜLEN boşluk giriş adayıdır; halka eksikse aday YAZILMAZ
 *      ("halka eksik — giriş iddia edilmez").
 *
 * DEĞİŞMEZLER (AGENTS: kanıt kadar iddia):
 *   - Ölçü uydurulmaz: tüm sayılar tespitlerin/ hücrelerin kendi alanlarından
 *     okunur; ölçülemeyen eksen `null` kalır ve metin "ölçülmedi" der.
 *   - Eşikler ÖLÇÜLDÜ (2026-11-09): `scripts/structureMergeThresholdProbe.mjs`
 *     gerçek kayıtlarda (10 kayıt × hassasiyet %20/%35/%50/%65/%80 = 50 koşum)
 *     her adayı GERÇEK ↔ KARIŞTIRILMIŞ kontrolle süpürdü. Sahada boşluk tespiti
 *     neredeyse yok (toplam 10 boşluk · 5 çift · 9/10 kayıtta 0) → süpürme
 *     dejenere: 140 ayarın hepsi 0 gövde/0 üye, üretim eşiği 0/50 koşumda
 *     kontrolü geçti → **sabitler DEĞİŞTİRİLMEDİ**. Ölçülen TEK çift göreli
 *     EN/BOY 0,333 · kutu boşluğu 4,83 hücre → üretim eşiği onu hem ölçüden
 *     (0,333 > 0,25) hem boşluktan (4,83 > 1) reddeder, birleştirmez.
 *     Yeni bir eşik değeri ancak ayrışma ölçülünce yazılır; rapor:
 *     `reports/birlesik-bosluk/esik-olcumu.md`.
 *   - Bant sözlüğü TEK: `objectShape.SHAPE_BANDS` (mezar/sandık/küp/oda-mezar/
 *     tünel). Burada ikinci bir ölçü bandı yazma.
 */

import { SHAPE_BANDS, SHAPE_LABELS, classifyObjectShape } from "../hybrid/objectShape.js";
// Derinlik metninin birim sözcüğü TEK kaynaktan ("m" yalnız metre kanıtı varsa).
import { depthUnitWord } from "../hybrid/objectSummary.js";
import { computeGridStats, zScoreOf } from "../hybrid/structureTiers.js";

/** Birleştirme eşikleri — SÜPÜRME AYRIŞMA GÖSTERMEDİ, DEĞİŞTİRİLMEDİ (modül başlığı + rapor). */
export const MERGE = {
  /** Aynı EN/BOY bandı sayılmak için göreli tolerans (uzun kenarın oranı). */
  SIZE_TOLERANCE: 0.25,
  /** Aynı yapının parçası sayılmak için en az kaç tespit aynı ölçüde olmalı. */
  MIN_RECURRENCE: 2,
  /** Ölçülmüş iki derinlik bu kadar ayrışırsa aynı gövde DENMEZ (m). */
  DEPTH_TOLERANCE_M: 0.5,
  /** İki tespit arasında izin verilen en büyük boşluk (hücre). */
  MAX_GAP_CELLS: 1,
};

/**
 * Birleşebilen düşük-alan türleri. Metal YOK: metalin kanıtı genliktir,
 * boşluk gövdesinin parçası değildir (`metalInVoid` ayrı sınıf).
 */
export const MERGEABLE_TYPES = Object.freeze(new Set(["void", "tunnel", "chamber"]));

/** Çıkıntı/giriş eşikleri — HENÜZ ÖLÇÜLMEDİ (gerekçe: modül başlığı; birleşme süpürmesi bunları kapsamaz). */
export const PROTRUSION = {
  /** Gövde sınırına bu kadar yakın (hücre) yüksek hücreler halkaya girer. */
  RING_CELLS: 1,
  /** Aynalı eşleşme toleransı (hücre). */
  MIRROR_TOLERANCE_CELLS: 1,
  /** "Simetrik çıkıntı" iddiası için en az eşleşmiş çift sayısı. */
  MIN_PAIRS: 2,
  /** Giriş adayı için halkadaki en büyük boşluğun en az genişliği (hücre). */
  ENTRANCE_MIN_GAP_CELLS: 3,
  /** Halka bu orandan az kaplıysa giriş iddia EDİLMEZ (halka eksik). */
  MIN_RING_COVERAGE: 0.5,
};

/** Birleşik gövdenin satır/sahne etiketi (tek sözcük kaynağı). */
export const MERGED_BODY_LABEL = "BİRLEŞİK BOŞLUK";

/**
 * Bina ayak izi modunun gövde etiketi. Bina bir ÖLÇÜ BANDI değildir
 * (`SHAPE_BANDS`e bina bandı yazılmaz): mod operatör beyanıdır ve ayak izi
 * içindeki TÜM düşük yapıları tek gövdede toplar.
 */
export const BUILDING_BODY_LABEL = "BİNA";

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

/** Ölçülen en/boy → uzun/kısa kenar (ölçü yoksa `null`). */
export function sizeSides(widthM, lengthM) {
  const w = positive(widthM);
  const l = positive(lengthM);
  if (w === null || l === null) return null;
  return { widthM: w, lengthM: l, long: Math.max(w, l), short: Math.min(w, l) };
}

/**
 * İki ölçü AYNI bantta mı? Tolerans uzun kenara GÖRELİDİR — 2,1 m'lik bir
 * mezar ile 2,6 m'lik bir oda aynı bantta sayılmaz, ama 2,1 ↔ 2,2 sayılır.
 * Mutlak santimetre yazmak ölçeğe bağlı olurdu.
 */
/** Ölçü taşıyan her biçim: `{widthM,lengthM}` · bant `{longM,shortM}`. */
function sidesOf(value) {
  if (!value || typeof value !== "object") return null;
  const long = num(value.longM);
  const short = num(value.shortM);
  if (long !== null && short !== null && long > 0 && short > 0) {
    return { widthM: long, lengthM: short, long: Math.max(long, short), short: Math.min(long, short) };
  }
  return sizeSides(value.widthM ?? value.w, value.lengthM ?? value.l);
}

export function sameSizeBand(a, b, tolerance = MERGE.SIZE_TOLERANCE) {
  const x = sidesOf(a);
  const y = sidesOf(b);
  if (!x || !y) return false;
  const tol = Number.isFinite(Number(tolerance)) && Number(tolerance) >= 0
    ? Number(tolerance)
    : MERGE.SIZE_TOLERANCE;
  const limit = Math.max(x.long, y.long) * tol;
  return Math.abs(x.long - y.long) <= limit && Math.abs(x.short - y.short) <= limit;
}

/**
 * Tekrar eden ölçü bantları: aynı EN/BOY'da `MIN_RECURRENCE` ve üzeri tespit.
 *
 * Bant üyeleri açgözlü eşleştirilir (ilk tespit bandın çapasıdır): ölçü sırası
 * sabit olduğu için aynı girdi aynı bandı verir (test edilebilir).
 *
 * @param {Array} detections
 * @param {{tolerance?:number, minRecurrence?:number}} [options]
 * @returns {Array<{longM:number, shortM:number, count:number, indices:number[]}>}
 */
export function recurringSizeBands(detections = [], { tolerance = MERGE.SIZE_TOLERANCE, minRecurrence = MERGE.MIN_RECURRENCE } = {}) {
  const min = Number.isFinite(Number(minRecurrence)) && Number(minRecurrence) >= 1
    ? Math.floor(Number(minRecurrence))
    : MERGE.MIN_RECURRENCE;
  const bands = [];
  (Array.isArray(detections) ? detections : []).forEach((detection, index) => {
    const sides = sizeSides(detection?.widthM, detection?.lengthM);
    if (!sides) return;
    const found = bands.find((band) => sameSizeBand(
      { longM: band.longM, shortM: band.shortM },
      { longM: sides.long, shortM: sides.short },
      tolerance,
    ));
    if (found) {
      found.indices.push(index);
      found.count = found.indices.length;
      // Bant ölçüsü üyelerin ORTALAMASI: tek bir uç değer bandı kaydırmasın.
      found.longM = round((found.longM * (found.count - 1) + sides.long) / found.count);
      found.shortM = round((found.shortM * (found.count - 1) + sides.short) / found.count);
      return;
    }
    bands.push({ longM: round(sides.long), shortM: round(sides.short), count: 1, indices: [index] });
  });
  return bands.filter((band) => band.count >= min);
}

/**
 * Tespitin çerçeve koordinatlarındaki kutusu (ölçü yoksa `null`).
 *
 * Dışa açıktır: canlı tespit defteri (`liveDetectionLedger`) aynı cismin
 * yeniden ölçümünü BUNUNLA eşleştirir — ikinci bir kutu/komşuluk kuralı yok.
 */
export function detectionBox(detection) {
  const sides = sizeSides(detection?.widthM, detection?.lengthM);
  const cx = num(detection?.x);
  const cz = num(detection?.z);
  if (!sides || cx === null || cz === null) return null;
  const halfW = sides.widthM / 2;
  const halfL = sides.lengthM / 2;
  return { cx, cz, widthM: sides.widthM, lengthM: sides.lengthM, x0: cx - halfW, x1: cx + halfW, z0: cz - halfL, z1: cz + halfL };
}

/** İki kutu arasındaki Chebyshev boşluğu (m) — değiyorsa 0. */
export function boxGapM(a, b) {
  if (!a || !b) return null;
  const dx = Math.max(0, a.x0 - b.x1, b.x0 - a.x1);
  const dz = Math.max(0, a.z0 - b.z1, b.z0 - a.z1);
  return Math.max(dx, dz);
}

/** Bant üyesi iki tespit aynı gövdeye girebilir mi? (ölçü + kutup + derinlik + boşluk) */
function joinable(a, b, { gapLimitM, depthToleranceM = MERGE.DEPTH_TOLERANCE_M }) {
  if (!a || !b) return false;
  // Kutup: birleşme yalnız DÜŞÜK alan sınıflarında yapılır (void · tunnel ·
  // chamber). Metal bir boşluğun parçası değildir (kanıtı genlik, biçimi değil).
  if (!MERGEABLE_TYPES.has(String(a.type)) || !MERGEABLE_TYPES.has(String(b.type))) return false;
  const gap = boxGapM(detectionBox(a), detectionBox(b));
  // Float artığı: TAM bir hücrelik boşluk 1.0000000000000009 çıkabiliyor ve
  // `1 > 1` sayılıp sınırda birleşme reddediliyordu. Epsilon eşik DEĞİL,
  // yuvarlama artığıdır (sınırın kendisi değişmedi).
  if (gap === null || gap - gapLimitM > 1e-9) return false;
  // Derinlik: iki taraf da ÖLÇÜLMÜŞSE uyum aranır; biri okunamıyorsa çelişki
  // uydurulmaz (0.4.361 kuralı: ölçülemeyen eksen çelişki üretmez) ama gövde
  // derinliği de iddia edilmez (`depthKnown=false`).
  if (a.depthKnown === true && b.depthKnown === true) {
    if (Math.abs(Number(a.depth) - Number(b.depth)) > depthToleranceM) return false;
  }
  return true;
}

/** Basit birleştirme (union-find) — aynı gövdeye düşen üyeler. */
function groupsOf(items, linked) {
  const parent = items.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (const [i, j] of linked) {
    const a = find(i);
    const b = find(j);
    if (a !== b) parent[b] = a;
  }
  const groups = new Map();
  items.forEach((item, i) => {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(item);
  });
  return [...groups.values()];
}

/**
 * Komşu düşük-alan yapılarını tek gövdeye birleştir — `void` · `tunnel` ·
 * `chamber` (metal kapsam dışı).
 *
 * Şartlar: aynı kutup (negatif) · ölçülebilir kutu boşluğu ≤ `gapLimitM` ·
 * derinlik uyumu · en az iki üye. **Ölçü bandı şart değil**; band yalnız
 * biçim/etiket kanıtı olarak `mixedSize=false` durumunda kullanılır. Sağlanmazsa
 * `bodies` BOŞ döner ve tespitler bugünkü gibi tek tek kalır (uydurma gövde yok).
 *
 * @param {Array} detections — `structureTiers` çıktısı (x/z metre, widthM/lengthM/depth)
 * @param {{frame?:object|null, gridRes?:number, cellStepM?:number,
 *   gapCells?:number, tolerance?:number, minRecurrence?:number}} [options]
 * @returns {{bodies:Array, bands:Array, note:string, gapLimitM:number|null}}
 */
export function mergeVoids(detections = [], {
  frame = null,
  gridRes = 0,
  cellStepM = null,
  gapCells = MERGE.MAX_GAP_CELLS,
  tolerance = MERGE.SIZE_TOLERANCE,
  minRecurrence = MERGE.MIN_RECURRENCE,
  // BİNA AYAK İZİ MODU (operatör düğmesi): açıkken komşuluk/derinlik/ölçü
  // şartı aranmaz — ayak izi içindeki TÜM düşük yapılar tek BİNA gövdesine
  // girer, iç duvarlarla ayrılan parçalar üye olarak listelenir.
  building = false,
  // Derinlik toleransı parametre: yalnız ÖLÇÜM sondası süpürme yapar
  // (`scripts/structureMergeThresholdProbe.mjs`); üretim çağrısı varsayılanı
  // kullanır → tek kural, ikinci bir eşik yazılmadı.
  depthToleranceM = MERGE.DEPTH_TOLERANCE_M,
} = {}) {
  const list = (Array.isArray(detections) ? detections : []).filter((d) => d && typeof d === "object");
  // Ölçü tekrarı YALNIZ boşluklarda aranır: metal tespitinin kanıtı genliktir,
  // biçim birleşmesi değil (`structureTiers.classifyCluster` aynı ayrımı yapar).
  const voidOnly = list
    .map((detection, index) => ({ detection, index }))
    .filter(({ detection }) => MERGEABLE_TYPES.has(String(detection.type)));
  // Hücre adımı: metraj çerçevesi ve ızgara çözünürlüğünden (ikinci ölçü yok).
  const width = positive(frame?.widthM);
  const length = positive(frame?.lengthM);
  const res = positive(gridRes);
  const step = positive(cellStepM) ?? (width !== null && length !== null && res !== null
    ? (width + length) / 2 / res
    : null);
  const bands = recurringSizeBands(voidOnly.map(({ detection }) => detection), { tolerance, minRecurrence });
  const empty = {
    bodies: [],
    bands,
    gapLimitM: null,
    // Aday kümesi TÜM boşluklar (ölçü bandı şart değil): sebep metni de
    // "tekrar eden ölçü yok" deyip adayları gizlemez.
    note: voidOnly.length >= 2
      ? `birleşik gövde yok — ${voidOnly.length} düşük yapı komşuluk/derinlik tutmadı`
      : "birleşik gövde yok — birleşecek ikinci boşluk yok",
  };
  // Ölçü adımı okunamıyorsa komşuluk ÖLÇÜLEMEZ: birleştirme yapılmaz (cm
  // uydurmak yerine iddia edilmez).
  if (step === null) return { ...empty, note: "birleşik gövde yok — hücre adımı ölçülmedi" };

  const requested = Number(gapCells);
  const cells = Number.isFinite(requested) && requested >= 0 ? requested : MERGE.MAX_GAP_CELLS;
  // Tolerans AŞAĞI yuvarlanmaz: `round` (2 ondalık) 0,484'lük hücreyi 0,48
  // yapıyordu; tam BİR hücrelik boşluk (0,482) "1 hücreden uzak" sayılıp
  // birleşme reddediliyordu (0.4.843'te panelde ölçüldü: 4 boşluk, 0 gövde).
  // Tavan yuvarlama niyeti korur, eşiği DEĞİŞTİRMEZ.
  const gapLimitM = Math.ceil(cells * step * 100) / 100;
  // ADAY KÜMESİ TÜM BOŞLUKLAR: operatör "zayıf sinyal bile olsa, birleşim
  // varsa tek yapıya çevir" dedi. Güven/genlik kapısı YOK — kutup zaten
  // `void` (düşük alan). Ölçü bandı da ŞART DEĞİL: bir hücreye kadar yaklaşan
  // farklı ölçüler de aynı gövdeye girer; `joinable` yalnız boşluk+derinlik bakar.
  const items = [...voidOnly];
  // BİNA AYAK İZİ MODU: ayak izi sınırı = bu turun tüm düşük yapıları. Tek
  // gövde üretilir; metal kapsam dışıdır (kanıtı genlik). Kanıtsız birleşme
  // yoktur: mod operatör beyanıdır, üye sayısı ve ölçüler değişmez.
  if (building === true) {
    if (items.length < 2) {
      return { ...empty, gapLimitM, note: "bina ayak izi: birleşecek ikinci düşük yapı yok" };
    }
    const body = buildBody(items, { id: 0, tolerance, gapLimitM, building: true });
    return {
      bodies: [body],
      bands,
      gapLimitM,
      note: `bina ayak izi: 1 gövde · ${body.memberCount} üye · iç duvarlar üye olarak listelenir`,
    };
  }
  const linked = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (joinable(items[i].detection, items[j].detection, { gapLimitM, depthToleranceM })) linked.push([i, j]);
    }
  }
  const bodies = groupsOf(items, linked)
    .filter((group) => group.length >= Math.max(2, Math.floor(Number(minRecurrence) || MERGE.MIN_RECURRENCE)))
    .map((group, id) => buildBody(group, { id, tolerance, gapLimitM }));

  if (!bodies.length) return { ...empty, gapLimitM };
  const members = bodies.reduce((sum, body) => sum + body.memberCount, 0);
  const adjacent = bodies.some((body) => body.mergeEvidence?.reason === "adjacent");
  return {
    bodies,
    bands,
    gapLimitM,
    note: `birleşik: ${bodies.length} gövde · ${members} tespit${adjacent ? " · komşu/örtüşen boşluklar" : " · aynı ölçü bandından"}`,
  };
}

/** Birleşik gövdeyi üyelerinden ÖLÇEREK kur (uydurma ölçü yok). */
function buildBody(group, { id, tolerance, gapLimitM, building = false }) {
  const detections = group.map((item) => item.detection);
  const boxes = detections.map(detectionBox).filter(Boolean);
  const x0 = Math.min(...boxes.map((box) => box.x0));
  const x1 = Math.max(...boxes.map((box) => box.x1));
  const z0 = Math.min(...boxes.map((box) => box.z0));
  const z1 = Math.max(...boxes.map((box) => box.z1));
  const widthM = round(x1 - x0);
  const lengthM = round(z1 - z0);
  // Ayak izi yalnız ÖLÇÜLEN üyelerden: ölçüsü okunamayan üye varsa gövde ölçüsü
  // eksik olur, o yüzden üye sayısı ayrıca yazılır (metin bunu söyler).
  const knownDepths = detections.map((det) => (det.depthKnown === true ? num(det.depth) : null)).filter((d) => d !== null);
  const depthKnown = knownDepths.length === detections.length && knownDepths.length > 0;
  const sorted = [...knownDepths].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  // Derinlik ancak TÜM üyelerde ölçülmüşse iddia edilir (biri okunamıyorsa gövde
  // derinliği yazılmaz — ölçülemeyen eksen iddia üretmez).
  const depth = depthKnown && sorted.length ? round(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2) : null;
  const depthSpreadM = knownDepths.length ? round(Math.max(...knownDepths) - Math.min(...knownDepths)) : null;
  const syms = detections.map((det) => num(det.symmetry)).filter((s) => s !== null);
  const symmetry = syms.length ? round(syms.reduce((a, b) => a + b, 0) / syms.length, 3) : null;
  const reliable = detections.every((det) => det.symmetryReliable === true) && syms.length === detections.length;
  // Simetri EKSENİ: üyelerin ölçtüğü eksenler varsa daha simetrik olan eksen
  // gövdenin aynalama eksenidir (çıkıntı eşleşmesi bunu okur).
  const axes = detections.map((det) => det.symmetryAxes).filter((a) => a && typeof a === "object");
  let symmetryAxes = null;
  if (axes.length) {
    const meanOf = (key) => round(axes.reduce((sum, a) => sum + (Number(a[key]) || 0), 0) / axes.length, 3);
    symmetryAxes = { x: meanOf("x"), y: meanOf("y") };
  }
  const bandDetections = detections.filter((det) => sizeSides(det.widthM, det.lengthM));
  const bandLong = bandDetections.length
    ? round(bandDetections.reduce((sum, det) => sum + Math.max(det.widthM, det.lengthM), 0) / bandDetections.length)
    : null;
  const bandShort = bandDetections.length
    ? round(bandDetections.reduce((sum, det) => sum + Math.min(det.widthM, det.lengthM), 0) / bandDetections.length)
    : null;
  // BİÇİM, TEKRAR EDEN BİRİMİN ölçüsünden okunur (union ayak izinden DEĞİL):
  // iki mezarı birleştirmek ölçüyü büyütür ve tek mezar bandı kaybolurdu;
  // "gerçek form" burada yapının birimidir (operatörün gördüğü tek gömü).
  // Bant tablosu TEK (`SHAPE_BANDS`); bant yalnız birleşme kanıtıyla devreye girer.
  // Farklı ölçüler değen/örtüşen kutularda birleşebilir; o zaman "tekrar eden
  // birim" YOKTUR ve ortalama ölçüden tür uydurulmaz.
  const mixedSize = !detections.every((det) => sameSizeBand(
    det,
    { longM: bandLong, shortM: bandShort },
    tolerance,
  ));
  // BİRİM ÖLÇÜSÜNDEN BİÇİM (değişmez kural): bant yalnız birleşme kanıtıyla.
  const unitShape = !mixedSize && bandLong !== null && bandShort !== null
    ? classifyObjectShape({
      type: "void",
      widthM: bandLong,
      lengthM: bandShort,
      // BANT YALNIZ BİRLEŞME KANITIYLA: tek boşluğa tür verme yasağı durur.
      evidence: { merged: true, recurrence: group.length, tolerance },
    })
    : {
      shape: "unknown",
      label: SHAPE_LABELS.unknown,
      why: mixedSize
        ? "farklı ölçüler birleşti — tür uydurulmadı"
        : "tekrar eden birim ölçüsü okunamadı — tür uydurulmadı",
      inBand: false,
    };
  // BİRİM BELİRSİZSE BİÇİM ÖLÇÜLEN BİRLEŞİK AYAK İZİNDEN: üyeler `void`
  // olmak zorunda ve `void` tespitleri kısa/dar olduğu için birim ölçüsü
  // tünel (oran ≥ 2,5 · boy ≥ 4) ya da oda (iki kenar ≥ 2,5) bandına hiç
  // giremiyordu → bu iki sınıfın düğmeleri listeyi HİÇ değiştiremiyordu
  // (0.4.843'te panelde ölçüldü: 3 düğme etkisiz). Bant yine aynı tablodan
  // (`SHAPE_BANDS`), yeni eşik yok; birimin okunabildiği durumlar DEĞİŞMEZ.
  const unionLong = Math.max(widthM, lengthM);
  const unionShort = Math.min(widthM, lengthM);
  const unionAspect = unionShort > 0 ? unionLong / unionShort : 0;
  // TÜNEL BİÇİMİ KAPIDAN GEÇMİŞ ÜYE İSTER: birleşik gövde, üyelerinin tünel
  // kanıtını (duvar çifti + derinlik) MİRAS alır. Tek yüzeyli/sığ şeritlerin
  // birleşimi uzun + ince çıksa bile tünel etiketi yazılmaz.
  const hasGatedTunnel = detections.some(
    (det) => String(det?.type) === "tunnel" || det?.evidence?.tunnelWalls?.ok === true,
  );
  // Karışık ölçülerde tür uydurulmaz (değişmez kural): union kuralı yalnız
  // TEK biçimli grupta, birim bandı okunamadığında devreye girer.
  const unionShape = mixedSize || unitShape.shape !== "unknown"
    ? null
    : (hasGatedTunnel && unionAspect >= SHAPE_BANDS.tunnel.minAspect && unionLong >= SHAPE_BANDS.tunnel.minLength
      ? classifyObjectShape({ type: "tunnel", widthM, lengthM })
      : (unionShort >= SHAPE_BANDS.tombRoom.minBoth
        ? classifyObjectShape({
          type: "void",
          widthM,
          lengthM,
          evidence: { merged: true, recurrence: group.length, tolerance },
        })
        : null));
  // BİNA modunda biçim ölçü bandından OKUNMAZ: gövde bina olarak çizilir,
  // üyeler (iç duvarlarla ayrılan düşük yapılar) altında listelenir.
  const buildingShape = {
    shape: "building",
    label: SHAPE_LABELS.building,
    why: `bina ayak izi modu: ${group.length} düşük yapı tek gövdede · iç duvarlar üye`,
    inBand: false,
  };
  const shapeInfo = building === true
    ? buildingShape
    : (!mixedSize && unitShape.shape !== "unknown" ? unitShape : (unionShape || unitShape));
  const area = detections.reduce((sum, det) => sum + (num(det.area) || 0), 0);
  return {
    id,
    merged: true,
    type: "void",
    sign: -1,
    label: building === true ? BUILDING_BODY_LABEL : MERGED_BODY_LABEL,
    members: group.map((item) => item.index),
    memberCount: group.length,
    x: round((x0 + x1) / 2),
    z: round((z0 + z1) / 2),
    // 3B yerleşimi: en sığ üyenin derinliği (gövdenin üst yüzü) — ölçülmemişse
    // üyelerin kendi y'si kullanılmaz, sahne `depthKnown`e bakar.
    y: detections.reduce((sum, det) => sum + (num(det.y) || 0), 0) / detections.length,
    x0: round(x0),
    z0: round(z0),
    x1: round(x1),
    z1: round(z1),
    widthM,
    lengthM,
    depth,
    depthKnown,
    depthSpreadM,
    symmetry,
    symmetryAxes,
    symmetryReliable: reliable,
    shape: shapeInfo.shape,
    shapeLabel: shapeInfo.label,
    shapeWhy: shapeInfo.why,
    shapeInBand: shapeInfo.inBand,
    area: area > 0 ? area : null,
    claimsArea: area > 0 ? area : null,
    // Tekrar eden birim (üyelerin ortalama EN/BOY'u) — biçim kararının ölçüsü.
    unit: {
      longM: bandLong,
      shortM: bandShort,
      count: bandDetections.length,
    },
    mixedSize,
    mergeEvidence: {
      recurrence: group.length,
      sizeTolerance: tolerance,
      bandLongM: bandLong,
      bandShortM: bandShort,
      depthSpreadM,
      gapLimitM,
      reason: mixedSize ? "adjacent" : "recurring-band",
    },
    why: building === true
      ? buildingShape.why
      : (mixedSize
        ? `birleşik boşluk: ${group.length} tespit komşu/örtüşen kutularda · arada ≤ ${gapLimitM} m`
        : `birleşik boşluk: ${group.length} tespit aynı EN/BOY bandında (${bandLong ?? "?"} × ${bandShort ?? "?"} m) · arada ≤ ${gapLimitM} m`),
  };
}

/** Ölçülen sayı biçimi (Türkçe ondalık; `null` → `—`). */
function fmt(value, digits = 1) {
  const n = num(value);
  if (n === null) return "—";
  return n.toFixed(digits).replace(".", ",");
}

/**
 * Gövdenin üst halkasındaki YÜKSEK hücreler → aynalı çiftler → giriş adayı.
 *
 * "Üstte" ölçülebilir olan şeydir: gövdenin kapladığı alanın (ayak izinin) bir
 * hücre içindeki yüksek manyetik hücreler. Yüksek eşiği YENİ BİR SAYI DEĞİL:
 * analizde zaten kullanılan tohum eşiği (`seedZ`, çubuk %50'de 1,75) — aynı
 * eşik, ikinci kural yok. Simetri ekseni gövdenin ÖLÇÜLEN ekseninden gelir;
 * ölçülmemişse aynalı eşleşme iddia edilmez.
 *
 * @param {Object} body — `mergeVoids` çıktısı
 * @param {{cells?:Array, frame?:object|null, gridRes?:number, seedZ?:number}} [input]
 * @returns {{measured:boolean, axis:"x"|"y"|null, pairs:Array, protrusions:Array,
 *   entrance:{x:number, z:number, gapM:number, atDeg:number}|null, coverage:number|null, why:string}}
 */
export function symmetricProtrusions(body, { cells = [], frame = null, gridRes = 0, seedZ = 1.75 } = {}) {
  const none = (why) => ({ measured: false, axis: null, pairs: [], protrusions: [], entrance: null, coverage: null, why });
  if (!body || body.merged !== true) return none("birleşik gövde değil — çıkıntı ölçümü yapılmadı");
  const width = positive(frame?.widthM);
  const length = positive(frame?.lengthM);
  const res = positive(gridRes);
  const list = (Array.isArray(cells) ? cells : []).filter((cell) => cell && typeof cell === "object");
  if (width === null || length === null || res === null || !list.length) {
    return none("çerçeve/ızgara okunamadı — çıkıntı ölçülmedi");
  }
  const axes = body.symmetryAxes;
  const axis = axes && Number(axes.x) >= Number(axes.y) ? "x" : (axes ? "y" : null);
  if (!axis) return none("gövdenin simetri ekseni ölçülmedi — aynalı çıkıntı iddia edilmez");

  const stepX = width / res;
  const stepZ = length / res;
  const step = (stepX + stepZ) / 2;
  const pad = PROTRUSION.RING_CELLS * step;
  const x0 = Number(body.x0) - pad;
  const x1 = Number(body.x1) + pad;
  const z0 = Number(body.z0) - pad;
  const z1 = Number(body.z1) + pad;
  const stats = computeGridStats(list);
  const gate = Number.isFinite(Number(seedZ)) ? Number(seedZ) : 1.75;
  const protrusions = [];
  for (const cell of list) {
    const nx = num(cell.x);
    const ny = num(cell.y);
    const magnetic = num(cell.magnetic ?? cell.nT);
    if (nx === null || ny === null || magnetic === null) continue;
    // Hücrenin çerçeve metre koordinatı (merkez = 0) — tespitlerle AYNI uzay.
    const cx = (nx - 0.5) * width;
    const cz = (ny - 0.5) * length;
    if (cx < x0 || cx > x1 || cz < z0 || cz > z1) continue;
    if (zScoreOf(magnetic, stats) < gate) continue;
    protrusions.push({ x: round(cx), z: round(cz), magnetic, score: round(zScoreOf(magnetic, stats), 2) });
  }
  const cxBody = (Number(body.x0) + Number(body.x1)) / 2;
  const czBody = (Number(body.z0) + Number(body.z1)) / 2;
  // Açı/konum GÖVDENİN yarı boyutlarıyla normalize edilir (çerçevenin değil):
  // çerçeve yarısıyla bölmek 4 × 1 m gövdede tüm noktaları 0°ye sıkıştırıyordu.
  const halfW = Math.max((Number(body.x1) - Number(body.x0)) / 2, 1e-6);
  const halfL = Math.max((Number(body.z1) - Number(body.z0)) / 2, 1e-6);
  const tolerance = PROTRUSION.MIRROR_TOLERANCE_CELLS * step;
  const used = new Set();
  const pairs = [];
  for (let i = 0; i < protrusions.length; i++) {
    if (used.has(i)) continue;
    const p = protrusions[i];
    // Eksen "x" ise gövde x boyunca uzanır: ayna z'de (öteki eksende) alınır.
    const mirror = axis === "x"
      ? { x: p.x, z: 2 * czBody - p.z }
      : { x: 2 * cxBody - p.x, z: p.z };
    let best = -1;
    let bestDist = Infinity;
    for (let j = 0; j < protrusions.length; j++) {
      if (j === i || used.has(j)) continue;
      const q = protrusions[j];
      const dist = Math.hypot(q.x - mirror.x, q.z - mirror.z);
      if (dist <= tolerance && dist < bestDist) {
        best = j;
        bestDist = dist;
      }
    }
    if (best >= 0) {
      used.add(i);
      used.add(best);
      pairs.push({ a: p, b: protrusions[best], axis, distanceM: round(bestDist) });
    }
  }
  const measured = pairs.length >= PROTRUSION.MIN_PAIRS;
  // HALKA KAPSAMASI: çevre 12 eşit açı dilimine bölünür, kaç dilimde çıkıntı
  // var? Ölçü bu (hücre sayısı değil — hücre sayısı ızgarayla ölçeklenirdi).
  // Halka eksikse giriş iddia edilmez: "giriş burada" demek için çevrenin
  // gerçekten okunmuş olması gerekir.
  const SECTORS = 12;
  const sectorDeg = 360 / SECTORS;
  const angleOf = (p) => {
    const deg = (Math.atan2(
      (p.z - czBody) / halfL,
      (p.x - cxBody) / halfW,
    ) * 180) / Math.PI;
    return (deg + 360) % 360;
  };
  const occupied = new Array(SECTORS).fill(false);
  for (const p of protrusions) {
    occupied[Math.min(SECTORS - 1, Math.floor(angleOf(p) / sectorDeg))] = true;
  }
  const coverage = round(occupied.filter(Boolean).length / SECTORS, 3);
  let entrance = null;
  let why = measured
    ? `${pairs.length} simetrik çıkıntı çifti (eksen ${axis})`
    : "simetrik çıkıntı ölçülmedi (aynalı çift yok)";
  if (measured && coverage >= PROTRUSION.MIN_RING_COVERAGE) {
    // Giriş adayı = halkadaki EN BÜYÜK BOŞ YAY (döngüsel): çevre dilimlerinde
    // ardışık boş dilimlerin en uzunu; metre karşılığı çevreden hesaplanır.
    let best = { start: 0, len: 0 };
    let run = 0;
    let runStart = 0;
    for (let i = 0; i < SECTORS * 2; i++) {
      const bit = i % SECTORS;
      if (!occupied[bit]) {
        if (run === 0) runStart = i;
        run += 1;
        if (run > best.len) best = { start: runStart, len: run };
      } else {
        run = 0;
      }
    }
    const gapDeg = Math.min(SECTORS, best.len) * sectorDeg;
    const perimeter = 2 * (Number(body.widthM) + Number(body.lengthM));
    const arcM = round((gapDeg / 360) * perimeter);
    if (best.len > 0 && arcM >= PROTRUSION.ENTRANCE_MIN_GAP_CELLS * step) {
      const midDeg = ((best.start % SECTORS) + Math.min(SECTORS, best.len) / 2) * sectorDeg;
      const rad = (midDeg * Math.PI) / 180;
      entrance = {
        x: round(cxBody + halfW * Math.cos(rad) * 0.92),
        z: round(czBody + halfL * Math.sin(rad) * 0.92),
        gapM: arcM,
        atDeg: round(midDeg, 0),
      };
      why += ` · giriş adayı: halkadaki ${fmt(entrance.gapM)} m boşluk (${Math.round(entrance.atDeg)}°)`;
    } else {
      why += " · giriş adayı yok (halkada anlamlı boşluk ölçülmedi)";
    }
  } else if (measured) {
    why += " · giriş iddia edilmedi (halka eksik)";
  }
  return { measured, axis, pairs, protrusions, entrance, coverage, why };
}

/**
 * Birleşik gövde satırı: "BİRLEŞİK BOŞLUK · 2,1 × 0,7 m · 2 tespit · mezar".
 * Panel kendi cümlesini kurmaz (tek metin kaynağı).
 */
export function mergedBodyText(body = {}) {
  const parts = [
    typeof body.label === "string" && body.label ? body.label : MERGED_BODY_LABEL,
    `${fmt(body.widthM)} × ${fmt(body.lengthM)} m`,
    `${Math.max(0, Math.floor(Number(body.memberCount) || 0))} tespit`,
  ];
  if (body.depthKnown === true) parts.push(`${fmt(body.depth)} ${depthUnitWord(body.depthUnit)} derinlik`);
  else parts.push("derinlik ölçülmedi");
  // Tekrar eden BİRİM ölçüsü: gövde ayak izi union olduğu için biçim buradan okunur.
  // Farklı ölçüler yalnız değme/örtüşmeyle birleştiyse ortalama "birim" diye yazılmaz.
  const unitLong = num(body.unit?.longM);
  const unitShort = num(body.unit?.shortM);
  // Bina gövdesinin "birim" ölçüsü yoktur: tek bina, üyelerin birim bandı değil.
  if (body.shape !== "building" && body.mixedSize !== true && unitLong !== null && unitShort !== null) {
    parts.push(`birim ${fmt(unitLong)} × ${fmt(unitShort)} m`);
  }
  const shape = typeof body.shape === "string" && body.shape !== "unknown" ? (body.shapeLabel || body.shape) : null;
  if (shape) parts.push(shape);
  return parts.join(" · ");
}

/**
 * Analiz künyesi için tek satır: kaç birleşik gövde, kaç giriş adayı.
 * Birleşme yoksa sebebi söylenir (`mergeVoids.note`).
 */
export function mergeNoteText({ bodies = [], note = "" } = {}) {
  const list = Array.isArray(bodies) ? bodies : [];
  if (!list.length) return String(note || "birleşik gövde yok");
  const entrances = list.filter((body) => body.entrance && Number.isFinite(Number(body.entrance.x))).length;
  const members = list.reduce((sum, body) => sum + (Number(body.memberCount) || 0), 0);
  const shapeWord = list
    .map((body) => (typeof body.shape === "string" && body.shape !== "unknown" ? (body.shapeLabel || body.shape) : null))
    .filter(Boolean);
  const shapes = shapeWord.length ? ` · biçim: ${[...new Set(shapeWord)].join(", ")}` : "";
  return `birleşik: ${list.length} gövde · ${members} tespit${shapes}${entrances ? ` · ${entrances} giriş adayı` : ""}`;
}
