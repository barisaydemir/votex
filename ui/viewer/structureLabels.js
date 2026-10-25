/**
 * structureLabels.js — operatörün yapı doğrulama kararı (TEK sözlük + TEK kayıt).
 *
 * Amaç: sahadaki "bulundu / bulunamadı" bilgisi pakete yazılabilsin ve etiketli
 * sınama (Rust `labeled_structure_decisions_separate_measured_evidence`) bu
 * GERÇEK kararlarla koşabilsin. Bu makinede yıllardır doğrulanmış vaka yoktu;
 * karar artık operatörün kendi işaretlemesinden gelir.
 *
 * Sözleşme:
 * - Karar sözcükleri Rust ile aynı: `confirmed` | `rejected`. `reviewed` bir
 *   KARAR değildir (inceleme işareti), burada kabul edilmez.
 * - Kayıt yapının ÖLÇÜLEN merkezini (`nx`/`ny`, normalize 0–1) taşır; kimlik
 *   sıraya (index) bağlanmaz çünkü liste yeniden analizde kayar. Ölçü yoksa
 *   konum `null` yazılır — uydurulmaz, etiketli sınama "eşleşmedi" sayar.
 * - Saf modül: DOM/Three.js/Tauri bilmez. Kalıcı yazım çağıranın işidir
 *   (`ui/main.js` → `setStructureLabels` → arşiv `surface.json`).
 */

/** Kabul edilen kararlar (Rust `StructureLabel.status` ile birebir). */
export const STRUCTURE_LABEL_STATUSES = Object.freeze(["confirmed", "rejected"]);

/**
 * Kararın hangi modelden geldiği (kalıcı kimliğin parçası).
 *
 * `image` (boş dize) = GÖRÜNTÜ sekmesinin ELIC yapıları; kimliği odak kimliği +
 * ölçülen normalize merkezdir. `csv` = CSV dilim yapısı, `fusion` = füzyon
 * tespiti; ikisinde de tespit yeniden koşumda YENİDEN üretilir, o yüzden kayıt
 * ÖLÇÜLEN merkezi + kaynak çerçevesini + girdi parmak izini taşır. Parmak izi
 * eşleşmezse karar BAŞKA bir veri kümesine uygulanmaz (kanıt taşınmaz).
 */
export const STRUCTURE_LABEL_SOURCES = Object.freeze({ image: "", csv: "csv", fusion: "fusion" });

const LABEL_SOURCE_VALUES = Object.freeze(Object.values(STRUCTURE_LABEL_SOURCES));

/**
 * Ölçülen merkez eşleme payı (normalize, çerçevenin büyük kenarına oranla).
 * Rust etiketli sınaması da aynı payı kullanır (`MATCH_TOLERANCE`) — ikinci
 * bir eşik yazma.
 */
export const LABEL_MATCH_TOLERANCE = 0.02;

/**
 * Paneldeki iki düğme. `mark`/`label` metinleri tek kaynak: liste de, rozet de
 * buradan okur (ikinci bir sözcük listesi yazma).
 */
export const STRUCTURE_LABEL_OPTIONS = Object.freeze([
  Object.freeze({
    status: "confirmed",
    mark: "✓",
    label: "Doğrulandı",
    title: "Sahada doğrulandı — etiketli sınamada onaylı örnek sayılır",
  }),
  Object.freeze({
    status: "rejected",
    mark: "✗",
    label: "Reddedildi",
    title: "Sahada bulunamadı / yanlış — etiketli sınamada reddedilmiş örnek sayılır",
  }),
]);

/** Karar verilebilen yapı türleri (kaba tür; `chamber` oda+mezar+şaftı kapsar). */
export const STRUCTURE_LABEL_KINDS = Object.freeze(["chamber", "tunnel", "metal", "water"]);

function finiteOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function text(value) {
  return String(value ?? "").trim();
}

/**
 * Kayıt çerçevesi — ölçümün yapıldığı koordinat çerçevesi (kaynak birimiyle).
 *
 * CSV'de veri sınırları, füzyonda sahne çerçevesi (metre). Çerçeve kayda
 * yazılır çünkü yeniden koşumda çerçeve biraz kayabilir; eşleme tespitin HAM
 * merkezini KAYDIN çerçevesine göre normalize eder (etiket kendi ölçüsünü
 * taşır, ikinci bir çerçeve kuralı yok).
 */
export function normaliseLabelFrame(raw) {
  const frame = raw && typeof raw === "object" ? raw : null;
  if (!frame) return null;
  const xMin = finiteOrNull(frame.xMin ?? frame.x_min);
  const xMax = finiteOrNull(frame.xMax ?? frame.x_max);
  const yMin = finiteOrNull(frame.yMin ?? frame.y_min);
  const yMax = finiteOrNull(frame.yMax ?? frame.y_max);
  if (xMin === null || xMax === null || yMin === null || yMax === null) return null;
  if (!(xMax > xMin) || !(yMax > yMin)) return null;
  return { xMin, xMax, yMin, yMax };
}

/** Çerçevenin büyük kenarı (eşleme payının ölçeği); geçersiz çerçevede 0. */
export function labelFrameSpan(frame) {
  const f = normaliseLabelFrame(frame);
  if (!f) return 0;
  return Math.max(f.xMax - f.xMin, f.yMax - f.yMin);
}

/**
 * Ölçülen merkezi çerçeveye göre 0–1'e indirger (nx/ny'nin TEK kuralı).
 *
 * @param {{x:number, y:number}} point — kaynak biriminde ölçülen merkez
 * @param {{xMin:number,xMax:number,yMin:number,yMax:number}} frame
 * @returns {{nx:number, ny:number}|null} çerçeve/ölçü geçersizse `null`
 */
export function normaliseLabelCenter(point, frame) {
  const f = normaliseLabelFrame(frame);
  const x = finiteOrNull(point?.x);
  const y = finiteOrNull(point?.y);
  if (!f || x === null || y === null) return null;
  return {
    nx: (x - f.xMin) / (f.xMax - f.xMin),
    ny: (y - f.yMin) / (f.yMax - f.yMin),
  };
}

/** Bir seçeneği durum sözcüğünden okur; bilinmeyen durum `null`. */
export function structureLabelOption(status) {
  const key = text(status);
  return STRUCTURE_LABEL_OPTIONS.find((option) => option.status === key) || null;
}

export function isStructureLabelStatus(status) {
  return STRUCTURE_LABEL_STATUSES.includes(text(status));
}

/**
 * Yapının ETİKET ÇAPASI — ölçülen normalize merkez.
 *
 * Ölçüm yoksa `{ nx: null, ny: null }`: sıfıra yuvarlamak etiketi yanlış yapıya
 * bağlardı. Tünel iki uçla verilir; merkez uçların ortasıdır (Rust denetimi de
 * aynı noktayı hesaplar — bu bir kural değil, doğru parçasının tanımı).
 */
export function structureLabelAnchor(kind, structure) {
  const s = structure && typeof structure === "object" ? structure : {};
  if (text(kind) === "tunnel") {
    const x0 = finiteOrNull(s.x0 ?? s.x_0);
    const x1 = finiteOrNull(s.x1 ?? s.x_1);
    const y0 = finiteOrNull(s.y0 ?? s.y_0);
    const y1 = finiteOrNull(s.y1 ?? s.y_1);
    return {
      nx: x0 == null || x1 == null ? null : (x0 + x1) / 2,
      ny: y0 == null || y1 == null ? null : (y0 + y1) / 2,
    };
  }
  return { nx: finiteOrNull(s.cx ?? s.c_x), ny: finiteOrNull(s.cy ?? s.c_y) };
}

/**
 * Bozuk/eski kaydı atar; geçerli kaydı normalize eder.
 *
 * CSV/füzyon kaydı (`source` dolu) KENDİNİ KANITLAMAK zorundadır: girdi parmak
 * izi, ölçülen merkez (`x`/`y`), çerçeve ve normalize çapa yoksa kayıt
 * okunmaz — kimliksiz karar başka bir tespitle eşleşebilirdi.
 */
export function normalizeStructureLabel(raw) {
  const record = raw && typeof raw === "object" ? raw : null;
  if (!record) return null;
  const focusId = text(record.focusId ?? record.focus_id);
  const kind = text(record.kind);
  const status = text(record.status);
  if (!focusId || !STRUCTURE_LABEL_KINDS.includes(kind)) return null;
  if (!isStructureLabelStatus(status)) return null;
  const source = text(record.source);
  if (!LABEL_SOURCE_VALUES.includes(source)) return null;
  const nx = finiteOrNull(record.nx);
  const ny = finiteOrNull(record.ny);
  const x = finiteOrNull(record.x);
  const y = finiteOrNull(record.y);
  const frame = normaliseLabelFrame(record.frame);
  const input = text(record.input);
  if (source) {
    if (!input || x === null || y === null || nx === null || ny === null || !frame) return null;
  }
  return {
    focusId,
    kind,
    status,
    nx,
    ny,
    at: text(record.at),
    source,
    input: source ? input : "",
    x: source ? x : null,
    y: source ? y : null,
    frame: source ? frame : null,
    widthM: finiteOrNull(record.widthM ?? record.width_m),
    lengthM: finiteOrNull(record.lengthM ?? record.length_m),
  };
}

export function normalizeStructureLabels(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const item of list) {
    const record = normalizeStructureLabel(item);
    if (!record) continue;
    // Aynı odak için son kayıt geçerlidir (tek karar).
    const existing = out.findIndex((entry) => entry.focusId === record.focusId);
    if (existing >= 0) out[existing] = record;
    else out.push(record);
  }
  return out;
}

/**
 * Panelden gelen tek kararı kayıt nesnesine çevirir.
 *
 * GÖRÜNTÜ yapısında `anchor` verilirse (kartın taşıdığı ölçülmüş merkez) o
 * kullanılır; verilmezse yapı nesnesinden okunur. CSV/füzyon tespitinde ise
 * konum ÖLÇÜLEN merkezden (`x`/`y`) ve kaydın çerçevesinden türetilir —
 * `anchor` ikinci bir kural olarak okunmaz.
 *
 * @param {{ focusId: string, kind: string, structure?: object,
 *   anchor?: {nx:number|null, ny:number|null}, status: string, at?: string,
 *   source?: string, input?: string, x?: number|null, y?: number|null,
 *   frame?: Object|null, widthM?: number|null, lengthM?: number|null }} input
 * @returns {Object|null} kayıt · kimlik kendini kanıtlamıyorsa `null`
 */
export function structureLabelRecord({
  focusId, kind, structure, anchor = null, status, at = "",
  source = "", input = "", x = null, y = null, frame = null,
  widthM = null, lengthM = null,
} = {}) {
  const id = text(focusId);
  const type = text(kind);
  const decision = text(status);
  if (!id || !STRUCTURE_LABEL_KINDS.includes(type)) return null;
  if (!isStructureLabelStatus(decision)) return null;
  const origin = text(source);
  if (!LABEL_SOURCE_VALUES.includes(origin)) return null;

  if (origin) {
    const inputKey = text(input);
    const box = normaliseLabelFrame(frame);
    const center = normaliseLabelCenter({ x, y }, box);
    if (!inputKey || !box || !center) return null;
    return {
      focusId: id,
      kind: type,
      status: decision,
      nx: center.nx,
      ny: center.ny,
      at: text(at) || nowIso(),
      source: origin,
      input: inputKey,
      x: finiteOrNull(x),
      y: finiteOrNull(y),
      frame: box,
      widthM: finiteOrNull(widthM),
      lengthM: finiteOrNull(lengthM),
    };
  }

  const point = anchor && typeof anchor === "object"
    ? { nx: finiteOrNull(anchor.nx), ny: finiteOrNull(anchor.ny) }
    : structureLabelAnchor(type, structure);
  return {
    focusId: id,
    kind: type,
    status: decision,
    nx: point.nx,
    ny: point.ny,
    at: text(at) || nowIso(),
    source: "",
    input: "",
    x: null,
    y: null,
    frame: null,
    widthM: finiteOrNull(widthM),
    lengthM: finiteOrNull(lengthM),
  };
}

/**
 * İki kayıt AYNI tespiti mi gösteriyor? (kaynak · girdi · tür · ölçülen konum)
 *
 * Kimlik sıraya/index'e bağlanmaz: yeniden analizde `focusId` kayar, ölçülen
 * merkez ±`LABEL_MATCH_TOLERANCE` içinde kalır. Girdi parmak izi farklıysa
 * "aynı tespit" DENMEZ (karar başka veri kümesine taşınmaz).
 *
 * @param {Object} a — normalize kayıt
 * @param {Object} b — normalize kayıt
 * @param {number} [tolerance]
 */
export function sameLabelTarget(a, b, tolerance = LABEL_MATCH_TOLERANCE) {
  if (!a || !b) return false;
  if (a.source !== b.source || a.input !== b.input || a.kind !== b.kind) return false;
  if (!a.source) return false; // GÖRÜNTÜ kaydı odak kimliğiyle eşlenir
  if (a.x === null || b.x === null || a.y === null || b.y === null) return false;
  const span = labelFrameSpan(a.frame);
  if (!(span > 0)) return false;
  const dx = Math.abs(Number(a.x) - Number(b.x)) / span;
  const dy = Math.abs(Number(a.y) - Number(b.y)) / span;
  return dx <= tolerance && dy <= tolerance;
}

/**
 * Kayıtlı kararı ÖLÇÜLEN konuma göre bul (CSV/füzyon tespitleri).
 *
 * `structureLabelOf` odak kimliğine bakar; o kimlik yalnız GÖRÜNTÜ listesinde
 * kalıcıdır. Burada karar, kaydın kendi çerçevesinde ölçülen merkeze ve girdi
 * parmak izine göre bulunur — yeniden analizde sıra değişse de aynı tespit.
 *
 * @param {Array} labels
 * @param {{source:string, kind:string, input:string, x:number, y:number, frame:Object}} probe
 * @param {number} [tolerance]
 * @returns {Object|null} eşleşen kayıt (en yakın) · yoksa `null`
 */
export function structureLabelMatch(labels, probe = {}, tolerance = LABEL_MATCH_TOLERANCE) {
  const source = text(probe.source);
  if (!source) return null;
  const kind = text(probe.kind);
  const input = text(probe.input);
  const x = finiteOrNull(probe.x);
  const y = finiteOrNull(probe.y);
  if (!kind || !input || x === null || y === null) return null;
  let best = null;
  for (const entry of normalizeStructureLabels(labels)) {
    if (entry.source !== source || entry.kind !== kind || entry.input !== input) continue;
    const span = labelFrameSpan(entry.frame);
    if (!(span > 0) || entry.x === null || entry.y === null) continue;
    const dx = Math.abs(x - entry.x) / span;
    const dy = Math.abs(y - entry.y) / span;
    if (dx > tolerance || dy > tolerance) continue;
    const distance = Math.max(dx, dy);
    if (!best || distance < best.distance) best = { record: entry, distance };
  }
  return best?.record || null;
}

/**
 * Kararı listeye yazar: aynı odak/tespit varsa DEĞİŞTİRİR, yoksa ekler.
 *
 * CSV/füzyon tespitinde odak kimliği yeniden analizde kayar; aynı tespit
 * ölçülen konumdan (`sameLabelTarget`) tanınır — böylece tek karar kalır,
 * kopya kayıt açılmaz.
 */
export function setStructureLabel(labels, record) {
  const normalized = normalizeStructureLabel(record);
  if (!normalized) return normalizeStructureLabels(labels);
  const list = normalizeStructureLabels(labels).filter(
    (entry) => entry.focusId !== normalized.focusId && !sameLabelTarget(entry, normalized)
  );
  list.push(normalized);
  return list;
}

/** Kararı listeden siler (operatör işareti geri alır). */
export function clearStructureLabel(labels, focusId) {
  const id = text(focusId);
  if (!id) return normalizeStructureLabels(labels);
  return normalizeStructureLabels(labels).filter((entry) => entry.focusId !== id);
}

export function structureLabelOf(labels, focusId) {
  const id = text(focusId);
  if (!id) return null;
  return normalizeStructureLabels(labels).find((entry) => entry.focusId === id) || null;
}

export function structureLabelCounts(labels) {
  const list = normalizeStructureLabels(labels);
  const confirmed = list.filter((entry) => entry.status === "confirmed").length;
  return { confirmed, rejected: list.length - confirmed, total: list.length };
}

/** "3 doğrulandı · 1 reddedildi" — karar yoksa boş metin (rozet basılmaz). */
export function formatStructureLabelSummary(labels) {
  const counts = structureLabelCounts(labels);
  if (!counts.total) return "";
  const parts = [];
  if (counts.confirmed) parts.push(`${counts.confirmed} doğrulandı`);
  if (counts.rejected) parts.push(`${counts.rejected} reddedildi`);
  return parts.join(" · ");
}

/** Kart rozeti: seçenek sözlüğünden okur, ikinci bir eşleme yok. */
export function structureLabelBadge(record) {
  const option = structureLabelOption(record?.status);
  if (!option) return null;
  return { status: option.status, mark: option.mark, label: option.label };
}

function nowIso() {
  try {
    return new Date().toISOString().slice(0, 19);
  } catch {
    return "";
  }
}
