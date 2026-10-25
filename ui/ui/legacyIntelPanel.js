/**
 * legacyIntelPanel.js — VotexArtemis LEGACY3DMAG sağ panel (INTEL) raporunun
 * GÖRÜNÜMÜ: saha özeti · objeler · oranlar · yapılar.
 *
 * Ayrım: satır/oran VERİSİ saf modülden gelir (`ui/viewer/legacyIntelSummary.js`),
 * burası yalnız HTML'e çevirir ve tıklamayı çözer. Ölçü/oran/sıralama mantığını
 * burada yeniden yazmayın; satır biçimi de tek yerde kalır (HİBRİT deseni).
 *
 * Seçim TEK kaynaktan okunur (`legacyTargetSession` + `legacySelectedMergedTargetId`)
 * ve tıklama, komutları DIŞARIDAN alır (`bindLegacyIntelReport`): böylece sağ
 * panel sol panelin komutlarını çağırır, paralel bir seçim durumu kurmaz.
 *
 * Sağ panel grup görünürlüğü burada YÖNETİLMEZ — karar `ui/app/intelPanels.js`te
 * (`data-intel-mod="legacy"`).
 */
import { state } from "../app/state.js";
import { escapeLegacyHtml } from "../viewer/legacyDikModel.js";
import { selectedDetectionOf } from "../viewer/legacyTargetSession.js";
import { buildLegacyIntelSummary } from "../viewer/legacyIntelSummary.js";

/**
 * Eylem → bağlayıcı KOMUT YUVASI eşlemesi TEK kaynaktır. Bildirilen eylem
 * listeleri (LEGACY_INTEL_ACTIONS) buradan türer, bağlayıcının komut haritaları
 * da buradan kurulur: ikisi ayrı yazılırsa bir eylem bildirilir ama komutsuz
 * kalır ve düğme SESSİZCE ölür (basılır, hiçbir şey olmaz). Bir eylem eklemek =
 * buraya bir satır yazmak. Yuva adları `bindLegacyIntelReport` parametreleridir.
 */
export const LEGACY_INTEL_COMMAND_SLOTS = Object.freeze({
  object: Object.freeze({ section: "openSection", report: "toggleReport", calibrate: "calibrate" }),
  structure: Object.freeze({ inspect: "inspectStructure", report: "toggleStructureReport", split: "splitStructure" }),
});

/**
 * Eylem şeridi DAR bir panelde yaşar: bu yüzden yalnız SEÇİLİ satırın altında
 * basılır (her satırda sürekli düğmeler listeyi okunmaz hale getiriyordu).
 * Eylem kimlikleri `resolveLegacyIntelAction` ile okunur; KOMUTLAR dışarıdan
 * gelir (`bindLegacyIntelReport`), böylece sağ panel sol panelin komutlarını
 * çağırır — ikinci bir seçim/komut yolu açılmaz.
 */
export const LEGACY_INTEL_ACTIONS = Object.freeze({
  OBJECT: Object.freeze(Object.keys(LEGACY_INTEL_COMMAND_SLOTS.object)),
  STRUCTURE: Object.freeze(Object.keys(LEGACY_INTEL_COMMAND_SLOTS.structure)),
});

/**
 * Bağlı komut kümesinde KARŞILIĞI OLMAYAN bildirilen eylemler — saf ölçüm.
 * Bağlayıcı bunu hem bağlama anında hem de tıklamada okur; hiçbir eylem
 * komutsuz kalmaz, kalırsa sessizce yutulmaz.
 * @param {object} commands bağlayıcıya verilen komut yuvası haritası
 * @returns {Array<{kind:string, action:string, slot:string}>}
 */
export function legacyIntelUnboundActions(commands = {}) {
  const missing = [];
  for (const [kind, slots] of Object.entries(LEGACY_INTEL_COMMAND_SLOTS)) {
    for (const [action, slot] of Object.entries(slots)) {
      if (typeof commands?.[slot] !== "function") missing.push({ kind, action, slot });
    }
  }
  return missing;
}


/** Sağ panel raporunun yuvaları (markup id'leri) — tek kaynak. */
export const LEGACY_INTEL_HOSTS = Object.freeze({
  summary: "legacy-intel-summary",
  trace: "legacy-intel-trace",
  objects: "legacy-intel-objects",
  objectsBadge: "legacy-intel-object-count",
  ratios: "legacy-intel-ratios",
  structures: "legacy-intel-structures",
  structuresBadge: "legacy-intel-structure-count",
  notes: "legacy-intel-notes",
});

const COLS = Object.freeze({
  anomaly: "#f4c875",
  metal: "#e85858",
});

function host(get, id) {
  if (typeof get === "function") return get(id);
  return globalThis.document?.getElementById?.(id) || null;
}

function numberText(value, digits = 2) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(digits) : "—";
}

/** Saha özeti: sayaçlar + öncelikli tespit + analiz akışı kabı. */
export function legacyIntelSummaryHtml(summary = {}, options = {}) {
  const fileName = options.fileName ? `<div class="legacy-intel-file">${escapeLegacyHtml(options.fileName)}</div>` : "";
  if (!summary.detectionCount && !summary.stepCount) {
    return `${fileName}<p class="hint" style="font-size:0.62rem;">Analiz sonucu yok · LEGACY3DMAG JSON yükleyin.</p>`;
  }
  const first = summary.objects?.[0];
  const metrics = `<div class="intel-metrics">
    <div class="metric"><span>Adım</span><strong>${summary.stepCount || 0}</strong></div>
    <div class="metric"><span>Tespit</span><strong>${summary.detectionCount || 0}</strong></div>
    <div class="metric warn"><span>Güçlü</span><strong>${summary.strongCount || 0}</strong></div>
  </div>`;
  const priority = first
    ? `<div class="legacy-intel-priority"><b>${escapeLegacyHtml(first.kindLabel)} · ${escapeLegacyHtml(first.shapeLabel)}</b> (${escapeLegacyHtml(first.sourceLabel)})<br/>Adım ${first.stepIndex == null ? "—" : escapeLegacyHtml(first.stepIndex)} · hat ${numberText(first.stationM)} m · ${escapeLegacyHtml(first.depthText)} · güven %${first.confidencePct} · ${escapeLegacyHtml(first.sigmaText)}</div>`
    : `<div class="legacy-intel-priority">Belirgin tespit yok.</div>`;
  return `${fileName}${metrics}${priority}`;
}

/** Raporda olan tespit kimlikleri (tek kaynak: vaka deposu durumu). */
export function legacyReportIds(source = state) {
  const list = Array.isArray(source?.legacyReportTargetIds) ? source.legacyReportTargetIds : [];
  return new Set(list.map(String));
}

/**
 * Obje satırının eylem düğmeleri. "Raporda" etiketi ÖLÇÜLEN durumdan gelir
 * (`legacyReportTargetIds`), tahmin edilmez.
 */
export function legacyIntelObjectActionItems(row, reportIds) {
  const inReport = reportIds?.has?.(String(row?.key)) === true;
  return [
    { action: "section", label: "🔎 Kesit aç", title: "Hedef kesitini aç, saha özetini ve kartı bu hedefe getir" },
    { action: "report", label: inReport ? "📋 Raporda" : "📋 Rapora ekle", title: "Bu hedefi saha raporuna ekle / çıkar", pressed: inReport },
    { action: "calibrate", label: "🧭 Kalibrasyona al", title: "Bu hedefin bilinen derinliğiyle kalibrasyon" },
  ];
}

/** Yapı (birleşik hedef) satırının eylemleri — "Ayır" yalnız çok kanıtlı hedefte. */
export function legacyIntelStructureActionItems(row, reportIds) {
  const evidence = Array.isArray(row?.evidenceIds) ? row.evidenceIds : [];
  const inReport = evidence.length > 0 && evidence.every((id) => reportIds?.has?.(String(id)) === true);
  const items = [
    { action: "inspect", label: "🧷 İncelemeyi aç", title: "Kanıt görünümünü ve inceleme alanını aç" },
    { action: "report", label: inReport ? "📋 Raporda" : "📋 Rapora ekle", title: "Birleşik hedefin kanıtlarını rapora ekle / çıkar", pressed: inReport },
  ];
  if (Number(row?.evidenceCount) > 1) {
    items.push({ action: "split", label: "✂ Ayır", title: "Ayrı hedefler olarak işaretle (birleşmeyi çöz)" });
  }
  return items;
}

/** Eylem şeridi HTML'i (yalnız seçili satırda basılır). */
export function legacyIntelActionsHtml(items = [], key = "", kind = "object") {
  const list = (Array.isArray(items) ? items : []).filter(Boolean);
  if (!list.length) return "";
  const rowKind = kind === "structure" ? "structure" : "object";
  return `<div class="legacy-intel-row-actions">${list.map((item) => `<button type="button" class="mil legacy-intel-action" data-legacy-intel-action="${escapeLegacyHtml(item.action)}" data-legacy-intel-kind="${rowKind}" data-legacy-intel-key="${escapeLegacyHtml(key)}"${item.pressed ? ' aria-pressed="true"' : ""} title="${escapeLegacyHtml(item.title || item.label)}">${escapeLegacyHtml(item.label)}</button>`).join("")}</div>`;
}

function objectRowHtml(row, selectedKey, reportIds) {
  const selected = row.key === selectedKey;
  return `<div class="legacy-intel-item${selected ? " is-selected" : ""}">
    <button type="button" class="legacy-intel-row${row.num === 1 ? " is-review-first" : ""}" data-legacy-intel-object="${escapeLegacyHtml(row.key)}" title="3B'de odakla ve obje kartını aç">
      <span class="legacy-intel-row-title"><span style="color:${COLS[row.kind] || COLS.anomaly};">${row.num === 1 ? "★" : "◆"} #${row.num}</span> <b>${escapeLegacyHtml(row.kindLabel)}</b> · ${escapeLegacyHtml(row.shapeLabel)} · ${escapeLegacyHtml(row.sourceLabel)} <span class="legacy-intel-status is-${escapeLegacyHtml(row.status)}">${escapeLegacyHtml(row.statusLabel)}</span></span>
      <span class="legacy-intel-row-meta">${row.stepIndex == null ? "Adım belirsiz" : `Adım ${escapeLegacyHtml(row.stepIndex)}`} · hat ${numberText(row.stationM)} m · ${escapeLegacyHtml(row.depthText)}</span>
      <span class="legacy-intel-row-meta">güven %${row.confidencePct} · ${escapeLegacyHtml(row.sigmaText)} · ölçü ${escapeLegacyHtml(row.sizeText)} · ${escapeLegacyHtml(row.volumeText)}</span>
    </button>
    ${selected ? legacyIntelActionsHtml(legacyIntelObjectActionItems(row, reportIds), row.key, "object") : ""}
  </div>`;
}

/** Obje satırları — sıra `legacyIntelSummary`ten, biçim burada. */
export function legacyIntelObjectsHtml(rows = [], options = {}) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return `<p class="hint" style="font-size:0.62rem;">Tespit bulunamadı · ölçülen obje üretilmedi.</p>`;
  const reportIds = options.reportIds || new Set();
  return list.map((row) => objectRowHtml(row, options.selectedKey ?? null, reportIds)).join("");
}

function barRow(label, count, pct, variant) {
  return `<div class="bar-row">
    <span>${escapeLegacyHtml(label)}</span>
    <div class="bar-track"><div class="bar-fill ${variant}" style="width: ${Math.max(0, Math.min(100, pct))}%"></div></div>
    <em>%${pct} (${count})</em>
  </div>`;
}

/** Oranlar: durum · tür · şekil kaynağı · derinlik bandı · adım doluluğu/kapsama. */
export function legacyIntelRatiosHtml(ratios = {}) {
  const rows = [];
  const push = (title, items, variantOf) => {
    if (!items?.length) return;
    rows.push(`<div class="legacy-intel-ratio-title">${escapeLegacyHtml(title)}</div>`);
    for (const item of items) rows.push(barRow(item.label, item.count, item.pct, variantOf(item)));
  };
  push("Durum", ratios.status, () => "void");
  push("Tür", ratios.kinds, (item) => (item.id === "metal" ? "metal" : "void"));
  push("Şekil kaynağı", ratios.shapeSource, (item) => (item.id === "grid-contour" ? "underground" : "dropped"));
  push("Derinlik bandı", ratios.depthBands, () => "void");

  const fill = ratios.stepFill || {};
  const coverage = ratios.coverage || {};
  const extras = `<div class="legacy-intel-fill">
    <span><b>Adım doluluğu</b> ${fill.stepsWithDetection || 0}/${fill.stepCount || 0} adımda tespit · %${fill.pct || 0}</span>
    <span><b>Matris kapsaması</b> ${coverage.pct == null ? "matris girilmedi" : `${coverage.scannedSteps}/${coverage.matrixCells} hücre · %${coverage.pct}`}</span>
  </div>`;
  const notes = Array.isArray(ratios.notes) && ratios.notes.length
    ? `<div class="legacy-intel-notes">${ratios.notes.map((note) => `<span>• ${escapeLegacyHtml(note)}</span>`).join("")}</div>`
    : "";
  return `<div class="intel-bars">${rows.join("")}</div>${extras}${notes}`;
}

function structureRowHtml(row, selectedKey, reportIds) {
  const selected = row.key === selectedKey;
  const review = row.rank === 1 ? " is-review-first" : "";
  return `<div class="legacy-intel-item${selected ? " is-selected" : ""}">
    <button type="button" class="legacy-intel-row${review}" data-legacy-intel-structure="${escapeLegacyHtml(row.key)}" title="Birleşik hedefi seç ve ilk kanıta odaklan">
      <span class="legacy-intel-row-title"><span>${row.rank === 1 ? "★" : "◆"}</span> <b>${escapeLegacyHtml(row.label)}</b> · ${escapeLegacyHtml(row.typeLabel)} <span class="legacy-intel-status is-normal">${row.evidenceCount} kanıt</span></span>
      <span class="legacy-intel-row-meta">${escapeLegacyHtml(row.stepsText)} · ${escapeLegacyHtml(row.consistencyLabel)} · ${row.connectorCount ? `${row.connectorCount} yatay bağlantı` : "bağlantı yok"}</span>
      <span class="legacy-intel-row-meta">${escapeLegacyHtml(row.depthText)} · güven %${row.confidencePct}</span>
    </button>
    ${selected ? legacyIntelActionsHtml(legacyIntelStructureActionItems(row, reportIds), row.key, "structure") : ""}
  </div>`;
}

/** Yapılar (birleşik hedefler) — inceleme sırası veriden gelir. */
export function legacyIntelStructuresHtml(rows = [], options = {}) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return `<p class="hint" style="font-size:0.62rem;">Birleşik hedef oluşmadı · tek kanıtlı tespitler objeler listesinde.</p>`;
  const reportIds = options.reportIds || new Set();
  return list.map((row) => structureRowHtml(row, options.selectedKey ?? null, reportIds)).join("");
}

/**
 * Tıklanan eylem düğmesini saf olarak çözer (DOM'suz test edilir).
 * Eylem, satırın TÜRÜNE ait listede değilse çözülmez (obje düğmesi yapı
 * komutunu çağırmaz).
 * @returns {{action:string, key:string, kind:"object"|"structure"}|null}
 */
export function resolveLegacyIntelAction(node) {
  const action = String(node?.dataset?.legacyIntelAction ?? "").trim();
  const kind = String(node?.dataset?.legacyIntelKind ?? "").trim() === "structure" ? "structure" : "object";
  const allowed = kind === "structure" ? LEGACY_INTEL_ACTIONS.STRUCTURE : LEGACY_INTEL_ACTIONS.OBJECT;
  if (!action || !allowed.includes(action)) return null;
  const key = String(node?.dataset?.legacyIntelKey ?? "").trim();
  if (!key) return null;
  return { action, key, kind };
}

export function legacyIntelNotesHtml(notes = []) {
  const list = (Array.isArray(notes) ? notes : []).filter(Boolean);
  if (!list.length) return "";
  return `<div class="legacy-intel-notes">${list.map((note) => `<span>• ${escapeLegacyHtml(note)}</span>`).join("")}</div>`;
}

/** Şu anki seçimi işaretler (paralel durum yok: oturum + birleşik hedef alanı). */
export function legacyIntelSelectionKeys(source = state) {
  return {
    detectionId: selectedDetectionOf(source?.legacyTargetSession) ?? null,
    targetId: source?.legacySelectedMergedTargetId ?? null,
  };
}

/** Son basılan özet — seçim/durum değişince listeler bu veriden yeniden basılır. */
let _lastSummary = null;

/**
 * Obje ve yapı listelerini basar (seçim işareti + seçili satırın eylem şeridi).
 * Tek yerden basılır: seçim değişince liste yeniden üretilir — "Raporda"
 * etiketi ve şeridin hangi satırda göründüğü böylece tek kurala bağlı kalır.
 */
function paintLegacyIntelLists({ summary = _lastSummary, get = null } = {}) {
  if (!summary) return;
  const keys = legacyIntelSelectionKeys();
  const reportIds = legacyReportIds();
  const objectsHost = host(get, LEGACY_INTEL_HOSTS.objects);
  if (objectsHost) {
    objectsHost.innerHTML = legacyIntelObjectsHtml(summary.objects, { selectedKey: keys.detectionId, reportIds });
  }
  const structuresHost = host(get, LEGACY_INTEL_HOSTS.structures);
  if (structuresHost) {
    structuresHost.innerHTML = legacyIntelStructuresHtml(summary.structures, { selectedKey: keys.targetId, reportIds });
  }
}

/**
 * Raporu basar. Veri saf modülden gelir; eksik yuva sessizce atlanır.
 * @returns {object} basılan özet (test/teshis için)
 */
export function renderLegacyIntelReport({
  fieldModel = null,
  normalized = null,
  fileName = "",
  traceHtml = "",
  get = null,
} = {}) {
  const summary = buildLegacyIntelSummary(fieldModel, normalized);
  _lastSummary = summary;
  const summaryHost = host(get, LEGACY_INTEL_HOSTS.summary);
  if (summaryHost) summaryHost.innerHTML = legacyIntelSummaryHtml(summary, { fileName });
  const traceHost = host(get, LEGACY_INTEL_HOSTS.trace);
  if (traceHost) traceHost.innerHTML = traceHtml || "";
  paintLegacyIntelLists({ summary, get });
  const objectBadge = host(get, LEGACY_INTEL_HOSTS.objectsBadge);
  if (objectBadge) objectBadge.textContent = String(summary.detectionCount);
  const ratiosHost = host(get, LEGACY_INTEL_HOSTS.ratios);
  if (ratiosHost) ratiosHost.innerHTML = legacyIntelRatiosHtml(summary.ratios);
  const structureBadge = host(get, LEGACY_INTEL_HOSTS.structuresBadge);
  if (structureBadge) structureBadge.textContent = String(summary.structures.length);
  const notesHost = host(get, LEGACY_INTEL_HOSTS.notes);
  if (notesHost) notesHost.innerHTML = legacyIntelNotesHtml(summary.notes);
  return summary;
}

/**
 * Seçim veya rapor durumu değişince listeleri tazeler (eylem şeridi yalnız
 * seçili satırda olduğu için durum tazelemesi de listeyi yeniden basar).
 */
export function syncLegacyIntelSelection({ get = null } = {}) {
  paintLegacyIntelLists({ get });
}

/** Boş durum: sonuç temizlenince sağ panel eski raporu göstermesin. */
export function clearLegacyIntelReport({ get = null } = {}) {
  return renderLegacyIntelReport({ fieldModel: null, normalized: null, fileName: "", traceHtml: "", get });
}

// Bağlanan grup düğümüne göre işaretlenir: aynı düğüme iki listener eklenmez,
// ama yuva (stage düzeni) düğümü yeniden kurarsa YENİ düğüm bağlanır.
const _boundGroups = new WeakSet();

/**
 * Tıklamayı çözer — KOMUTLAR dışarıdan gelir (sol panelin kullandığı
 * fonksiyonlar), böylece sağ panel ikinci bir seçim/komut yolu açmaz.
 *
 * Komut yuvaları `LEGACY_INTEL_COMMAND_SLOTS` tablosundan kurulur (tek kaynak).
 * Bildirilen bir eylemin komutu yoksa düğme SESSİZCE ölmez: `onUnbound`
 * bildirir — hem bağlama anında (eksik yuva) hem tıklamada (komutsuz eylem).
 *
 * @param {object} commands — `ui/ui/legacyDikPanel.js` dışa açtığı komutlar:
 *   focusObject · selectStructure · openSection · toggleReport · calibrate ·
 *   inspectStructure · toggleStructureReport · splitStructure
 * @param {(missing:{kind:string,action:string,slot:string,key:string|null,at:"bind"|"click"})=>void} [onUnbound]
 */
export function bindLegacyIntelReport({
  focusObject = null,
  selectStructure = null,
  openSection = null,
  toggleReport = null,
  calibrate = null,
  inspectStructure = null,
  toggleStructureReport = null,
  splitStructure = null,
  onUnbound = null,
  get = null,
} = {}) {
  const group = host(get, "intel-legacy") || globalThis.document?.getElementById?.("intel-legacy");
  if (!group || _boundGroups.has(group)) return;
  _boundGroups.add(group);
  const commands = { focusObject, selectStructure, openSection, toggleReport, calibrate, inspectStructure, toggleStructureReport, splitStructure };
  for (const missing of legacyIntelUnboundActions(commands)) {
    onUnbound?.({ ...missing, key: null, at: "bind" });
  }
  group.addEventListener("click", (event) => {
    const actionNode = event.target.closest?.("[data-legacy-intel-action]");
    if (actionNode) {
      const resolved = resolveLegacyIntelAction(actionNode);
      if (resolved) {
        const slot = LEGACY_INTEL_COMMAND_SLOTS[resolved.kind]?.[resolved.action] || null;
        const run = slot ? commands[slot] : null;
        if (typeof run !== "function") {
          // Komutsuz eylem: sessiz ölüm yok — bildirilir ve yanlış komut çağrılmaz.
          onUnbound?.({ kind: resolved.kind, action: resolved.action, slot, key: resolved.key, at: "click" });
        } else {
          run(resolved.key);
        }
        syncLegacyIntelSelection({ get });
      }
      return;
    }
    const objectRow = event.target.closest("[data-legacy-intel-object]");
    if (objectRow) {
      focusObject?.(objectRow.dataset.legacyIntelObject);
      syncLegacyIntelSelection({ get });
      return;
    }
    const structureRow = event.target.closest("[data-legacy-intel-structure]");
    if (structureRow) {
      selectStructure?.(structureRow.dataset.legacyIntelStructure);
      syncLegacyIntelSelection({ get });
    }
  });
}
