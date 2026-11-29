/**
 * recordingApproval.js — ADAYIN OPERATÖR ONAYI (köken etiketli, saf).
 *
 * Onay bir HÜKÜM DEĞİLDİR: tespit aday kalır, ölçüm/eşik değişmez. Operatör
 * yalnız \"bunu ben gördüm/doğruladım\" der; etiket onayın KÖKENİNİ taşır —
 * hangi hükümden, hangi kademeden ve hangi skorla geldiği yazılır ki sonraki
 * okuyan onayı ölçüm sanmasın.
 */

/** Onayın görünen adı (panel/CSV aynı sözcüğü okur). */
export const APPROVAL_LABEL = "operatör onayı";

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const fmt = (value) => {
  const n = num(value);
  return n === null ? "—" : n.toFixed(2).replace(".", ",");
};

/**
 * Onayın köken etiketi.
 *
 * `row` → `recordingVerdict().rows` satırı. Köken alanları satırda yoksa
 * \"—\" yazılır; sayı uydurulmaz.
 *
 * @param {object|null} row
 * @returns {string} ör. \"operatör onayı · köken: aday · kademe confirmed · skor 0,80\"
 */
export function approvalLabel(row) {
  if (!row || typeof row !== "object") return "";
  const origin = row.verdict === "candidate" ? "aday" : (row.verdict || "—");
  return `${APPROVAL_LABEL} · köken: ${origin} · kademe ${row.tier || "—"} · skor ${fmt(row.score)}`;
}

/**
 * Onay yalnız ÇİZİLEN aday satırlarında anlamlıdır (çiz/elem zaten hükümlü).
 * @param {object|null} row
 * @returns {boolean}
 */
export function isApprovable(row) {
  return !!row && row.verdict === "candidate";
}

/** Tespitin üzerinde taşınan onay kimliği alanı (veri çerçevesi imzası). */
export const APPROVAL_ID_FIELD = "approvalId";

/** Depo kimliği önekleri: yol varsa yol, yoksa dosya adı kullanılır. */
const PATH_PREFIX = "path:";
const NAME_PREFIX = "name:";

/**
 * KAYDIN KİMLİĞİ — onay imzaları bu kimliğin altında saklanır.
 *
 * Onay imzası TESPİTİN kendisidir (`approvalKey`); hangi KAYDA ait olduğu ise
 * buradan gelir. Masaüstünde tam yol vardır (kayıt notu da bu yola yazılır):
 * yol kullanılır, ters bölü eğik çizgiye çevrilir ve Windows yol kuralı gereği
 * küçük harfe indirilir — aynı dosya iki yazımla iki kimlik almasın. Tarayıcıda
 * yol yoktur, dosya adı kalır.
 *
 * SINIR: yalnız dosya adı bilindiğinde iki farklı klasördeki aynı adlı kayıt
 * aynı kimliği paylaşır. Yol uydurulmaz (kayıt notu da yalnız tam yolda yazılır).
 *
 * @param {{path?:string, fileName?:string}|null} file — panelin `_lastFile`i
 * @returns {string} boş dize = kimlik yok (onay saklanmaz)
 */
export function recordingApprovalId(file) {
  if (!file || typeof file !== "object") return "";
  const path = typeof file.path === "string" ? file.path.trim() : "";
  if (path) return `${PATH_PREFIX}${path.replace(/\\/g, "/").toLowerCase()}`;
  const name = typeof file.fileName === "string" ? file.fileName.trim() : "";
  return name ? `${NAME_PREFIX}${name}` : "";
}

/**
 * Depodaki onay imzaları (kayıt kimliği → dizi).
 *
 * Bozuk/eksik girdi BOŞ dizi döner: depodaki çöpten onay uydurulmaz.
 *
 * @param {object|null} store — `uiMemory.recordingApprovals`
 * @param {string} recordingId
 * @returns {string[]}
 */
export function approvalsOf(store, recordingId) {
  const id = String(recordingId ?? "").trim();
  if (!id || !store || typeof store !== "object" || Array.isArray(store)) return [];
  const list = store[id];
  return Array.isArray(list) ? list.filter((key) => typeof key === "string" && key) : [];
}

/**
 * Onayın KİMLİĞİ — satır indeksi DEĞİL, ölçülen tespit imzası.
 *
 * Referans/metraj değişip analiz yeniden koşunca tespit sırası kayabilir; onay
 * satır numarasına bağlanırsa yanlış yapıya yapışır. İmza ölçülen alanlardan
 * kurulur (tür + merkez + ayak izi); aynı tespit yeniden analizde aynı anahtarı
 * alır, farklı tespit onayı devralmaz.
 *
 * BİRİM: imza VERİ çerçevesinde (tarama birimi) kurulur ve ölçekten ÖNCE
 * tespitin üstüne yazılır (`withApprovalId`). Metraj girilince
 * `withMetricGeometry` x/y/z ile ölçüyü metreye böler; imza her seferinde
 * geometriden yeniden kurulsaydı onay metrajla birlikte kaybolurdu. Bu yüzden
 * taşınan alan ÖNCE okunur; alan yoksa (ham tespit) geometriden kurulur.
 *
 * @param {object|null} detection — `analysis.detections[i]`
 * @returns {string} boş dize = onaylanamaz
 */
export function approvalKey(detection) {
  if (!detection || typeof detection !== "object") return "";
  const carried = typeof detection[APPROVAL_ID_FIELD] === "string"
    ? detection[APPROVAL_ID_FIELD]
    : "";
  if (carried) return carried;
  const num = (value) => {
    if (value === null || value === undefined || value === "") return "—";
    const n = Number(value);
    return Number.isFinite(n) ? n.toFixed(2) : "—";
  };
  return [
    detection.type || "?",
    num(detection.x),
    num(detection.y),
    num(detection.z),
    num(detection.widthM),
    num(detection.lengthM),
  ].join("|");
}

/**
 * Tespitlere onay kimliğini ÖLÇEKTEN ÖNCE yaz — veri çerçevesi imzası.
 *
 * `withMetricGeometry` nesneyi `...det` ile kopyaladığı için alan metraj
 * ölçeğinden sağ çıkar: aynı tespit birimde de metrede de AYNI imzayı taşır.
 *
 * @param {Array} detections
 * @returns {Array} aynı sıra, `approvalId` eklenmiş
 */
export function withApprovalId(detections = []) {
  const list = Array.isArray(detections) ? detections : [];
  return list.map((det) => {
    if (!det || typeof det !== "object") return det;
    const id = approvalKey(det);
    return id ? { ...det, [APPROVAL_ID_FIELD]: id } : det;
  });
}

/** Eldeki tespitlerin onay imzaları (küme). */
export function approvalKeysOf(detections = []) {
  const keys = new Set();
  for (const det of Array.isArray(detections) ? detections : []) {
    const key = approvalKey(det);
    if (key) keys.add(key);
  }
  return keys;
}

/**
 * Onayları ELDEKİ analize daralt: sonuçta bulunmayan imza onay taşımaz.
 *
 * Metraj/referans değişimi analizi yeniden koşturur. Eski sonucun onayları
 * kümede kalırsa künye sayısı tablodan kopar (tabloda ✓ yok, künyede sayı
 * var). Budama her analizde koşar; küme YERİNDE budanır ve geri döner.
 *
 * @param {Set<string>|null} approved
 * @param {Array} detections — eldeki analizin tespitleri
 * @returns {Set<string>} budanmış küme
 */
export function pruneApprovals(approved, detections = []) {
  const live = approvalKeysOf(detections);
  if (approved && typeof approved.delete === "function") {
    for (const key of [...approved]) {
      if (!live.has(key)) approved.delete(key);
    }
  }
  return approved;
}

/**
 * Tabloda ✓ GÖRÜNEN satırların İNDEKSLERİ — onay→satır eşlemesinin TEK yeri.
 *
 * Yalnız onaylanabilir (aday) satırlar girer: hükmü çiz/elem olan tespit düğme
 * göstermez. Tablo işareti, künye sayısı ve CSV `onay` sütunu AYNI kümeyi
 * okur — üçüncü bir eşleme yazılmaz.
 *
 * @param {Array} rows — `verdict.rows`
 * @param {Array} detections — `analysis.detections`
 * @param {Set<string>|null} approved — onay imzaları
 * @returns {Set<number>} satır indeksleri
 */
export function approvedRowIndices(rows = [], detections = [], approved = null) {
  const indices = new Set();
  if (!approved || typeof approved.has !== "function") return indices;
  const list = Array.isArray(rows) ? rows : [];
  const dets = Array.isArray(detections) ? detections : [];
  for (const row of list) {
    if (!isApprovable(row)) continue;
    const key = approvalKey(dets[row.index]);
    if (key && approved.has(key)) indices.add(Number(row.index));
  }
  return indices;
}

/**
 * Tabloda ✓ GÖRÜNEN onay sayısı — künye bunu yazar.
 *
 * Sayı `approvedRowIndices`ten gelir; `_approved.size` tek başına tablodan
 * kopabilir (hükmü çiz olan tespit düğme göstermez).
 *
 * @param {Array} rows — `verdict.rows`
 * @param {Array} detections — `analysis.detections`
 * @param {Set<string>|null} approved
 * @returns {number}
 */
export function visibleApprovedCount(rows = [], detections = [], approved = null) {
  return approvedRowIndices(rows, detections, approved).size;
}
