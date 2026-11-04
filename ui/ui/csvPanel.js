import { $, state } from "../app/state.js";
import { formatDepthUnit } from "../viewer/depthDisplay.js";
import { buildSurfaceFromCsv, pickCsvFile, analyzeCsvData, parseExcelData, deepStructureScan, getAppSettings, setCsvFilterPrefs } from "../api/tauri.js";
import { initMultiCsv, addFile, addCsvContent, removeDataset, clearAll, selectDataset, setMergeMode, getMergedData, getDatasets, getDatasetCount, setDatasetVisible } from "./multiCsvLoader.js";
import { selectedShotType, selectedTargetKind } from "./shotType.js";
import { ensureViewer } from "../viewer/scene.js";
import { addCsvOverlayToScene, removeCsvOverlay, toggleCsvOverlay, anomalyStatsString, renderCsvHeatmap, setCsvOverlayDirection } from "../viewer/csvOverlay.js";
import { analysisNote, clearAnalysisSurface, registerAnalysisSurface } from "../app/analysisContract.js";
import { bindLegacyDikPanel } from "./legacyDikPanel.js";
import { detectStructuresFromTerrain } from "../viewer/csvAnalysis.js";
import { filterUnderground, autoBoxFor, computeBounds } from "../viewer/csvFilter.js";
import { selectSlicePoints } from "../viewer/sliceBandSelect.js";
import { analyzeDepthSlices, build2DGrid, STRUCT_FIELD, slicesFromStructures } from "../viewer/csvAnalysis.js";
import { bindHeatmapPick } from "../viewer/csvHeatmap.js";
import { getHeatmapZoom, zoomHeatmapStep, zoomHeatmapAt, resetHeatmapZoom, resolveHeatmapView, heatmapViewFractions, formatHeatmapZoom, HEATMAP_ZOOM_MIN, HEATMAP_ZOOM_MAX } from "../viewer/heatmapZoom.js";
import { flyCameraTo, focusStructure } from "../viewer/labels.js";
import * as THREE from "three";
import { dimensionsOf, volumeM3Of, formatVolumeM3 } from "../viewer/volume.js";
import { t } from "../i18n/index.js";
import { formatCsvResultSummary, formatSurrogateBadge } from "./csvResultSummary.js";
import { applyCsvSurfaceBadges } from "./csvSurfaceBadges.js";
import { seededShuffle, surrogateExcess } from "../viewer/csvDensityNorm.js";
import { autoTuneNoteText, applySuggestions } from "../hybrid/autoTune.js";
import { applyCsvAutoTune } from "./autoTunePanel.js";
import { stepTuneValues, countsFromReport, formatTuneNote, detectionKey, markNewDetections, detectionInSlice, newMarksFromReport, firstNewSlice } from "./csvQuickTune.js";
import { suggestCsvUnit, appliedCsvUnit, csvUnitSuffix } from "../hybrid/csvUnits.js";
import { findTargetDirection, formatDirectionNote } from "../hybrid/directionFinding.js";
import { targetRange } from "../hybrid/targetRange.js";
import { bindVoidSliceCard, getVoidStrokes, refreshVoidSlice, resetVoidSlice } from "../viewer/voidSliceView.js";
import { depthRulerModel } from "../viewer/depthRuler.js";
import { scanDirection, formatScanDirectionNote } from "../viewer/scanDirection.js";

// Havuz boyutunu otomatik geçir — yapılar havuz-relative koordinatlarda
/** Son ısı haritası çağrısı — yakınlaştırma AYNI girdiyle yeniden çizer. */
let _lastHeatmap = null;

function _heatmap(csvData, opts = {}) {
  _lastHeatmap = { csvData, opts };
  const poolSizeM = Number($("csv-pool-size")?.value) || 30;
  // Normalize dönüşüm parametreleri (yapıları normalize→CSV'ye çevirir)
  const np = state.csvOverlay ? {
    scale: state.csvOverlay.userData?.anomalyStats?.scale || null,
    center: state.csvOverlay.userData?.normCenter || null,
  } : null;
  // Çekim yönü TEK kaynaktan: ölçüm SIRASI (`scanDirection`). Harita rozeti,
  // künye ve SCAN başlığı aynı değeri okur; pusula kuzeyi iddiası yok.
  const scan = scanDirection(state.csvData?.points || csvData?.points || []);
  renderCsvHeatmap(csvData, { ...opts, poolSizeM, normParams: np, scanDirection: scan });
  // Boşluk dilimi kartı AYNI veriyle tazelenir: 2B harita çizildiğinde yatay
  // plan da çizilir (tek tazeleme yolu — dilim kaydırıcısı, yeni dosya, filtre).
  refreshVoidSlice();
}

let _invoke = null;
async function invoke(cmd, args) {
  if (!_invoke) {
    try {
      const mod = await import("@tauri-apps/api/core");
      _invoke = mod.invoke;
    } catch {
      _invoke = () => Promise.reject(new Error("Tauri API not available"));
    }
  }
  return _invoke(cmd, args);
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * CSV dosyasını oku ve analiz et (önizleme).
 */
async function analyzeCsv(content, fileName, unit = null) {
  try {
    const result = await analyzeCsvData({
      csvContent: content,
      fileName,
      viewMode: selectedShotType(),
      // Birim SEÇİLDİYSE ayrıştırıcı ölçeği uygular (her CSV biçiminde).
      // Seçilmezse yalnız ELIC küre kanıtı ölçekler — `unit` gönderilmez.
      ...(unit ? { unit } : {}),
    });
    if (result?.sphere) {
      console.log(
        `[CSV] ELIC küre algılandı: r=${result.sphere.radiusM?.toFixed(2)} m ` +
        `(${result.sphere.unit} varsayımı, ${result.sphere.pointCount} nokta), ` +
        `max derinlik ${formatDepthUnit(result.sphere.maxDepthM, result)} (ham CSV)`
      );
    }
    return result;
  } catch (e) {
    console.error("CSV analiz hatası:", e);
    return null;
  }
}

/**
 * CSV verisinden 3D yüzey oluştur.
 */
async function buildFromCsv(content, fileName, options = {}) {
  const req = {
    csvContent: content,
    fileName,
    viewMode: options.viewMode || selectedShotType(),
    mapSizeM: options.mapSizeM || 30,
    // 3D yüzey aynı birimi okur: yüzey ızgarası ile dilim raporu ayrışmasın.
    ...(options.unit ? { unit: options.unit } : {}),
  };
  return buildSurfaceFromCsv(req);
}

/**
 * Birim satırını (seçici + not) TEK yerden bas.
 *
 * Seçici yalnız UYGULANAN birimi gösterir; öneri seçili göstermez (öneriyi
 * "uygulandı" gibi göstermek sessiz metre iddiası olurdu).
 */
/** Excel'de birim seçimi yok (ayrıştırıcı reddeder) — seçici kilitlenir. */
function csvUnitLocked() {
  return /\.(xlsx|xls)$/i.test(String(state.csvFileName || ""));
}

/**
 * Küre yön taraması → hedef istikameti satırı.
 *
 * Karar ve metin `hybrid/directionFinding.js`te (tek kaynak); panel yalnız
 * basar. Kanıt yetmezse modül AÇI yazmaz, sebebini yazar — panel kendi
 * eşiğini ya da kendi cümlesini kurmaz.
 *
 * Sonuç 3B haritanın oklarına da AYNI çağrıdan gider (`setCsvOverlayDirection`):
 * satır ile harita tek fit okur, harita kendi açısını hesaplamaz.
 */
function refreshCsvDirection(csvData) {
  const note = $("csv-direction-note");
  if (!note) return;
  const points = Array.isArray(csvData?.points) ? csvData.points : [];
  if (!points.length) {
    note.textContent = "";
    note.style.display = "none";
    setCsvOverlayDirection(null);
    return;
  }
  const result = findTargetDirection(points);
  setCsvOverlayDirection(result);
  note.textContent = formatDirectionNote(result);
  note.style.display = "";
  // Renk: iki uçtan (tepe/boşluk) biri kanıtlıysa satır canlı, hiç kanıt yoksa soluk.
  note.style.color = result.ok || result.voidDirection?.ok ? "#38bdf8" : "var(--muted)";
}

function refreshCsvUnitState(csvData) {
  // Yön satırı da AYNI tazeleme yolundan geçer (ikinci çağrı yeri yok).
  refreshCsvDirection(csvData);
  const sel = $("csv-unit");
  const note = $("csv-unit-note");
  const applied = appliedCsvUnit(csvData);
  const locked = csvUnitLocked();
  if (sel) {
    sel.value = applied || "";
    sel.disabled = locked;
  }
  if (!note) return;
  if (locked) {
    note.textContent = "Excel'de birim seçimi yok — koordinatlar ham kalır; metre için CSV olarak yükleyin.";
    note.style.color = "#eab308";
    return;
  }
  const suggestion = suggestCsvUnit(csvData);
  if (applied) {
    note.textContent = `${suggestion.note} · değiştirmek için birim seçin`;
    note.style.color = "#3edc8c";
    return;
  }
  if (suggestion.unit) {
    note.textContent = `${suggestion.note} — onaylamak için seçiciden "${suggestion.unit}" seçin`;
  } else {
    note.textContent = suggestion.note;
  }
  note.style.color = "#eab308";
}

/**
 * Birim değişimini uygula: TEK yeniden ayrıştırma yolu.
 *
 * Noktalar/sınırlar sunucuda ölçeklenir (ikinci bir çarpım yazılmaz), sonra
 * ısı haritası, dilim raporu ve varsa 3B yeniden kurulur.
 */
async function reparseWithUnit(unit) {
  if (!state.csvContent || csvUnitLocked()) {
    refreshCsvUnitState(state.csvData);
    return;
  }
  // Birim değişimi = yeni okuma: önceki ölçekte üretilmiş analiz kalkar.
  clearAnalysisSurface("csv", { input: "birim", hint: "Veri yeniden okunuyor…" });
  setStatus("Birim uygulanıyor...");
  const next = await analyzeCsv(state.csvContent, state.csvFileName, unit || null);
  if (!next) {
    refreshCsvUnitState(state.csvData);
    setStatus("Birim uygulanamadı");
    return;
  }
  state.csvData = next;
  state.csvStructures = null;
  refreshCsvUnitState(next);
  try {
    _heatmap(next, {});
    _bindHeatmapPick(next);
  } catch (hmErr) {
    console.warn("[CSV] Birim sonrası heatmap hatası:", hmErr);
  }
  runSliceAnalysis();
  if (state.csvOverlay) {
    try {
      await build3dFromCsv(true);
    } catch (e) {
      console.warn("[CSV] Birim sonrası 3D hatası:", e?.message || e);
    }
  }
  renderCsvPanel();
  setStatus(`Birim ${appliedCsvUnit(next) || "belirsiz"} · ${next.pointCount} nokta`);
}

// ── Sade düzen ve otonom akış ──

/**
 * Sonuç blokları: kullanıcının CSV yükledikten sonra görmek istediği çıktı.
 * Düğme satırının hemen altına taşınır — eskiden sekmeyi baştan sona
 * kaydırmadan görünmüyordu.
 */
const RESULT_IDS = [
  "csv-preview",
  "csv-heatmap-wrap",
  "csv-heatmap-tooltip",
  "csv-struct-info",
  "csv-slice-report",
];

/** Uzman/ikincil kontroller: varsayılan olarak KATLI durur. */
const EXTRA_IDS = ["multi-csv-list", "mag-ground-controls", "gps-fold", "align-fold"];

/** Katlanmayacak, sekme başında kalan çapalar. */
const KEEP_TOP_IDS = ["csv-dropzone", "legacy-dik-box"];

function collectIds(root) {
  const ids = [];
  if (root.id) ids.push(root.id);
  root.querySelectorAll?.("[id]").forEach((el) => ids.push(el.id));
  return ids;
}

/** Katlanmış ayar grubu (mevcut panel sözlüğüyle aynı işaretleme). */
function makeFold(id, title, hint) {
  const fold = document.createElement("details");
  fold.className = "dta-settings-fold";
  fold.id = id;
  fold.innerHTML = `
    <summary>
      <span class="panel-tag">⚙</span>
      <span>${esc(title)}</span>
    </summary>
    <div class="dta-settings">
      <p class="hint compact" style="margin:0 0 0.35rem;font-size:0.62rem;">${esc(hint)}</p>
    </div>`;
  return fold;
}

/**
 * CSV sekmesini okunur hâle getir: sonuç üstte, ince ayarlar katlı.
 *
 * Yalnız ÜST KATMAN yerleşimi değişir; hiçbir ID, dinleyici veya işaretleme
 * kaldırılmaz (paketleme sağlık kontrolü ve main.js bağlayıcıları ID'lere
 * bağlıdır). Bir kez çalışır.
 */
function simplifyCsvLayout() {
  const panel = $("csv-panel");
  if (!panel || panel.dataset.simplified === "1") return;
  panel.dataset.simplified = "1";

  const resultSection = document.createElement("div");
  resultSection.id = "csv-result-section";
  resultSection.style.cssText =
    "margin-top:0.5rem;padding:0.45rem 0.5rem;border:1px solid var(--line);border-radius:var(--r-sharp);background:rgba(62,220,140,0.04);";
  resultSection.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:0.4rem;">
      <span class="legacy-section-kicker">📊 SONUÇ</span>
      <span id="csv-result-state" style="font-size:0.6rem;color:var(--muted);">Bekleniyor</span>
    </div>
    <div id="csv-result-summary" aria-live="polite" style="margin-top:0.2rem;font-size:0.68rem;color:var(--text);">CSV dosyası seçin — analiz kendiliğinden başlar.</div>
    <div id="csv-autotune-note" style="display:none;margin-top:0.2rem;font-size:0.62rem;color:#fbbf24;"></div>
    <div id="csv-quick-tune" style="display:none;margin-top:0.3rem;align-items:center;gap:0.3rem;flex-wrap:wrap;">
      <span class="panel-tag">⚙</span>
      <button type="button" id="csv-tune-loosen" class="mil compact" title="Tespit eşiğini ve min gücü bir adım düşür — daha çok yapı bulur">🔎 Gevşet</button>
      <button type="button" id="csv-tune-tighten" class="mil compact" title="Bir adım yükselt — yalnız güçlü yapılar kalır">🎯 Sık</button>
      <button type="button" id="csv-tune-reset" class="mil compact" title="Veriden seçilen değerlere dön">↺ Veriden seçilene dön</button>
      <button type="button" id="csv-tune-new" class="mil compact" style="display:none" title="Denemede yeni bulunan yapıları 3D'de sırayla odakla">⭐ Yeniler</button>
      <span id="csv-tune-note" style="font-size:0.62rem;color:var(--muted);"></span>
    </div>`;

  const fineFold = makeFold(
    "csv-fine-fold",
    "İnce ayar · eşikler ve filtreler",
    "Tespit eşiği, min güç, sigma ve dilim sayısı yüklediğiniz veriden kendiliğinden seçilir; burada yalnız elle geçersiz kılabilirsiniz."
  );
  const extraFold = makeFold(
    "csv-extra-fold",
    "Ek görünümler · GPS · hizalama",
    "Çoklu dosya, manyetik zemin, GPS referansı ve yön/ölçek hizalaması."
  );
  const fineBody = fineFold.querySelector(".dta-settings");
  const extraBody = extraFold.querySelector(".dta-settings");

  const anchor = Array.from(panel.children).find((el) => el.classList?.contains("btn-row"))
    || panel.firstElementChild;

  let introHintKept = false;
  for (const child of Array.from(panel.children)) {
    if (child.id && KEEP_TOP_IDS.includes(child.id)) continue;
    if (child.classList?.contains("btn-row")) continue;
    // İlk açıklama satırı sekme başında kalır; sonrakiler ait oldukları
    // sonuç bloğuna (ısı haritası/dilim raporu) taşınır.
    if (child.classList?.contains("hint")) {
      if (!introHintKept) { introHintKept = true; continue; }
      resultSection.appendChild(child);
      continue;
    }
    const ids = collectIds(child);
    if (ids.some((id) => RESULT_IDS.includes(id))) { resultSection.appendChild(child); continue; }
    if (ids.some((id) => EXTRA_IDS.includes(id))) { extraBody.appendChild(child); continue; }
    fineBody.appendChild(child);
  }

  // GRID çözünürlüğü + anomali eşikleri panelin kardeşi olan .slider-row içinde.
  const foldRoot = panel.parentElement;
  const sliderRow = foldRoot ? Array.from(foldRoot.children).find((el) => el.classList?.contains("slider-row")) : null;
  if (sliderRow) fineBody.appendChild(sliderRow);

  anchor?.after(resultSection);
  panel.append(fineFold, extraFold);
}

/**
 * Sonuç satırını güncelle (saf biçimlendirme `csvResultSummary.js`'te).
 */
function updateResultSummary() {
  const summaryEl = $("csv-result-summary");
  const stateEl = $("csv-result-state");
  if (!summaryEl) return;

  const points = state.csvData?.points || [];
  const kept = points.length
    ? filterUnderground(points).keptCount
    : undefined;
  const { headline, detail } = formatCsvResultSummary({
    pointCount: state.csvData?.pointCount ?? points.length,
    keptCount: kept,
    structures: state.csvStructures,
  });

  const badge = formatSurrogateBadge(_csvSurrogate);
  summaryEl.innerHTML = `
    <div style="font-weight:600;">${esc(headline)}</div>
    <div style="margin-top:0.15rem;color:var(--muted);">${esc(detail)}</div>` +
    (badge.text
      ? `<div id="csv-surrogate-badge" title="${esc(badge.title)}" style="margin-top:0.15rem;font-size:0.62rem;color:var(--muted);">${esc(badge.text)}</div>`
      : "");

  // Otonom ayar notu — yalnız gerçekten öneri uygulandıysa görünür (uydurma metin yok).
  const noteEl = $("csv-autotune-note");
  if (noteEl) {
    if (_csvAutoTuneNote) {
      noteEl.textContent = _csvAutoTuneNote;
      noteEl.style.display = "";
    } else {
      noteEl.textContent = "";
      noteEl.style.display = "none";
    }
  }

  // Hızlı eşik denemesi çubuğu — yalnız veri varken görünür; kenarda düğmeler kapanır.
  const tuneRow = $("csv-quick-tune");
  if (tuneRow) {
    if (points.length) {
      tuneRow.style.display = "flex";
      renderTuneNote();
    } else {
      tuneRow.style.display = "none";
      _csvTuneNote = "";
    }
  }

  if (stateEl) {
    if (!points.length) {
      stateEl.textContent = "Bekleniyor";
      stateEl.style.color = "var(--muted)";
    } else if (state.csvOverlay) {
      stateEl.textContent = "Harita + 3D hazır";
      stateEl.style.color = "#3edc8c";
    } else {
      stateEl.textContent = "Harita hazır";
      stateEl.style.color = "#eab308";
    }
  }
}

/**
 * Yeni veri geldiğinde ÖNCEKİ analizi ekrandan kaldır (analiz sözleşmesi).
 *
 * Operatör bulgusu (0.4.353): CSV VERİ sekmesi sözleşmeye bağlı değildi — yeni
 * dosya seçilince 3B overlay, dilim raporu, yapı kartı ve sonuç satırı ÖNCEKİ
 * dosyanın analizinden kalıyordu; yeni dosya ayrıştırılamazsa ekran "yeni dosya
 * yüklendi" derken eski tespitleri gösteriyordu. Girdi VERİSİ (`state.csvData`,
 * önizleme tablosu) SİLİNMEZ — temizlenen şey analiz SONUCUDUR; yeni dosya
 * okununca analiz aynı akıştan yeniden kurulur.
 *
 * Tek yol: `clearAnalysisSurface("csv")` → bu fonksiyon. İkinci bir temizlik
 * kuralı yazma.
 *
 * @param {{note?: string}} [options]
 * @returns {boolean} kaldırılacak bir analiz var mıydı
 */
export function clearCsvAnalysis({ note = analysisNote("csv") } = {}) {
  const hadResult = Boolean(
    state.csvOverlay
    || state.csvStructures
    || state.csvSliceReport
    || state.csvHighlightDet
    || _csvNewKeys.size
    // Boşluk işaretleri de ÖNCEKİ dosyanın kaydıdır: yalnız işaret varken
    // "temizlenecek bir şey yoktu" demek yanlış olurdu.
    || getVoidStrokes().length
  );

  try {
    removeCsvOverlay();
  } catch (err) {
    console.warn("[CSV] Önceki 3D katman kaldırılamadı:", err?.message || err);
  }
  state.csvOverlay = null;
  state.csvStructures = null;
  state.csvSliceReport = null;
  state.csvHighlightDet = null;

  // Otonom ayar/eşik denemesi de önceki dosyanın KARARIDIR: yeni veriyle
  // taşınmaz (yoksa "bu dosya için seçildi" gibi okunur).
  _csvAutoTuneNote = "";
  _csvAutoValues = null;
  _csvTuneNote = "";
  _csvNewKeys = new Set();
  _csvNewCursor = 0;
  // Rozet de önceki dosyanın VEKİL dağılımıdır: yeni veriyle taşınmaz ve
  // bayat koşu sonucu yazmaz (koşu sayacı geçersiz kılar).
  _csvSurrogate = null;
  _csvSurrogateRun += 1;

  const sliceEl = $("csv-slice-report");
  if (sliceEl) { sliceEl.innerHTML = ""; sliceEl.style.display = "none"; }
  const structEl = $("csv-struct-info");
  if (structEl) { structEl.innerHTML = ""; structEl.style.display = "none"; }
  const autoEl = $("csv-autotune-note");
  if (autoEl) { autoEl.textContent = ""; autoEl.style.display = "none"; }
  // Yön satırı da önceki dosyanın iddiasıdır — yeni veriyle taşınmaz.
  const dirEl = $("csv-direction-note");
  if (dirEl) { dirEl.textContent = ""; dirEl.style.display = "none"; }
  const tuneRow = $("csv-quick-tune");
  if (tuneRow) tuneRow.style.display = "none";
  const tuneNote = $("csv-tune-note");
  if (tuneNote) tuneNote.textContent = "";
  const newBtn = $("csv-tune-new");
  if (newBtn) { newBtn.style.display = "none"; newBtn.textContent = "⭐ Yeniler (0)"; }
  // 2D ısı haritası ÖNCEKİ dosyanın çizimidir: yeni dosya çizilene kadar
  // gizlenir (eski ısı haritası yeni dosyanın sanılmaz).
  const heatWrap = $("csv-heatmap-wrap");
  if (heatWrap) heatWrap.style.display = "none";
  // Boşluk işaretleri ÖNCEKİ dosyanın verisine aittir: yeni veriyle taşınmaz
  // (çizim analiz değildir ama yanlış haritaya iliştirilmiş görünürdü).
  resetVoidSlice();
  // Yakınlaştırma da önceki dosyanın görünümüdür: yeni veri 1× ile açılır.
  resetHeatmapZoom();
  _lastHeatmap = null;
  updateHeatmapZoomLabel();
  const heatStats = $("csv-heatmap-stats");
  if (heatStats) heatStats.textContent = "";
  const playBtn = $("csv-depth-play");
  if (playBtn) playBtn.disabled = true;
  // Derinlik cetveli önceki dosyanın aralığıdır — yeni veriyle taşınmaz.
  const rulerEl = $("viewer-depth-ruler");
  if (rulerEl) { rulerEl.hidden = true; rulerEl.innerHTML = ""; }

  // Sonuç satırı NEDENİNİ söyler (sessiz temizlik de bilgi kaybıdır).
  const summaryEl = $("csv-result-summary");
  if (summaryEl) summaryEl.innerHTML = esc(note);
  const stateEl = $("csv-result-state");
  if (stateEl) {
    stateEl.textContent = "Bekleniyor";
    stateEl.style.color = "var(--muted)";
  }

  return hadResult;
}

// Temizlik sözleşmesi: CSV VERİ sekmesinin sonucu bu fonksiyonla kalkar.
registerAnalysisSurface({
  tab: "csv",
  label: "CSV VERİ",
  inputLabel: "veri seçildi",
  hint: "Dosya okunuyor…",
  clear: clearCsvAnalysis,
});

/** Otonom ayarın kullanıcıya gösterilen tek satır özeti ("" = gizli). */
let _csvAutoTuneNote = "";
/** Otonom seçilen eşikler — "Veriden seçilene dön" bunlara döner. */
let _csvAutoValues = null;
/** Son hızlı denemenin tek satır raporu ("" = gizli). */
let _csvTuneNote = "";
/**
 * Son hızlı denemede YENİ bulunan tespitlerin çip kimlikleri
 * (`detectionKey`) — rapor çipleri bu kümeye göre "yeni" etiketi alır.
 * Elle eşik değişimi, yeni yükleme ve `↺` kümeyi temizler (bayat işaret kalmaz).
 */
let _csvNewKeys = new Set();
/** "⭐ Yeniler" düğmesinin sıradaki yeni tespiti (rapor sırası). */
let _csvNewCursor = 0;
/**
 * Vekil z-skoru rozetinin son durumu (`surrogateExcess` çıktısı ya da
 * `{ pending: true }`; `null` = rozet gizli). Dilim motoruna aittir
 * (`state.csvSliceReport`), Rust `deepStructureScan` sayılarıyla
 * karıştırılmaz — rozet metni kaynağı söyler.
 */
let _csvSurrogate = null;
/** Rozet koşu sayacı: yeni analiz başlayan eski vekil koşuyu geçersiz kılar. */
let _csvSurrogateRun = 0;
/**
 * Ekrandaki vekil koşum sayısı. Denetim K=5 ile koşar; panelde 3
 * (`MIN_SURROGATES` asgarisi) arayüzü kilitlememek için — z aynı formülle
 * hesaplanır, yalnız sd daha gürültülüdür; sayı rozette yazılır.
 */
const SURROGATE_RUNS = 3;

/**
 * Hızlı ayar satırını ve düğme durumlarını güncelle: kenarda olan yön devre
 * dışı kalır, kullanıcı boşa tıklamaz.
 */
function renderTuneNote() {
  const note = $("csv-tune-note");
  if (note) note.textContent = _csvTuneNote;
  const cur = getDetectionThresholds();
  const loosen = $("csv-tune-loosen");
  const tighten = $("csv-tune-tighten");
  if (loosen) loosen.disabled = !stepTuneValues(cur, -1).changed;
  if (tighten) tighten.disabled = !stepTuneValues(cur, 1).changed;
  const reset = $("csv-tune-reset");
  if (reset) reset.disabled = !_csvAutoValues;
  // "⭐ Yeniler" yalnız işaretli tespit varken görünür — sıfırda boş düğme olmaz.
  const newBtn = $("csv-tune-new");
  if (newBtn) {
    const n = _csvNewKeys.size;
    newBtn.style.display = n ? "" : "none";
    newBtn.textContent = `⭐ Yeniler (${n})`;
    newBtn.disabled = n === 0;
  }
}

/**
 * İki eşiği SESSİZCE yaz (event yok): slider dinleyicileri ağır 3D işini ayrı
 * ayrı zamanlamasın, çağıran tek seferde yeniler.
 */
function applyThresholdValues(values) {
  applySuggestions(
    [
      { id: "csv-threshold", value: values.threshold },
      { id: "csv-min-strength", value: values.minStrength },
    ],
    null,
    { silent: true }
  );
}

/**
 * Tek tıkla eşikleri bir adım gevşet (−1) / sık (+1): dilim analizi yeniden
 * koşar, bulunan yapı sayısı ve farkı satırda bildirilir. İnce ayar açılmaz.
 */
async function quickTuneCsv(direction) {
  if (!state.csvData?.points?.length) return;
  const from = getDetectionThresholds();
  const { next, changed } = stepTuneValues(from, direction);
  if (!changed) {
    // Kenarda: hiçbir şey uygulanmaz, yalnız sınır bildirilir.
    _csvTuneNote = formatTuneNote({ direction, from, to: null });
    renderTuneNote();
    return;
  }
  const beforeReport = state.csvSliceReport;
  const before = countsFromReport(beforeReport);
  applyThresholdValues(next);
  runSliceAnalysis();
  // Yeni koşuda çıkan tespitler önceki raporla karşılaştırılır: rapor çipleri
  // ⭐ "yeni" etiketi alır (ölçüm yoksa işaret de yok).
  _csvNewKeys = markNewDetections(beforeReport, state.csvSliceReport, { cellSize: analysisCellSize() });
  _csvNewCursor = 0;
  if (_csvNewKeys.size) {
    renderSliceReport();
    // 3B "Tümü" görünümündeyse dilim sınırları birleşir ve yeni yapılar
    // damgalanamaz: ilk yeni dilime geç ki işaretler odaklanmadan görünsün.
    const slider = $("csv-depth-slice");
    if (state.csvOverlay && slider && (Number(slider.value) || 0) === 0) {
      selectDepthSlice(firstNewSlice(_csvNewKeys));
    }
  }
  _csvTuneNote = formatTuneNote({
    direction,
    from,
    to: next,
    before,
    after: countsFromReport(state.csvSliceReport),
    newCount: _csvNewKeys.size,
  });
  updateResultSummary();
  if (state.csvOverlay) {
    try {
      await build3dFromCsv(true);
    } catch (e) {
      console.warn("[CSV] Hızlı ayar 3D yenileme hatası:", e);
    }
  }
}

/** Veriden seçilen (otonom) eşiklere dön. */
async function resetTuneCsv() {
  if (!_csvAutoValues) return;
  applyThresholdValues(_csvAutoValues);
  runSliceAnalysis();
  _csvTuneNote = "";
  _csvNewKeys = new Set();
  _csvNewCursor = 0;
  renderSliceReport();
  updateResultSummary();
  if (state.csvOverlay) {
    try {
      await build3dFromCsv(true);
    } catch (e) {
      console.warn("[CSV] Otonom değerlere dönüş 3D hatası:", e);
    }
  }
}

/**
 * Yüklemeden sonra tek tuş bekletmeden çalışan zincir: parametrelerin veriden
 * seçilmesi → dilim analizi → yapı tespiti/3D → sonuç özeti.
 * Hata olsa bile yükleme akışı bozulmaz.
 */
async function autoAnalyzeCsv() {
  if (!state.csvData?.points?.length) {
    updateResultSummary();
    return;
  }
  // 1) Dilim sayısı, tespit eşiği, min güç ve sigma VERİDEN seçilir (öğrenilmiş
  //    kullanıcı tercihi varsa o kazanır). Isı haritası yükleme yolunda eski
  //    sigma ile eşiklenmişti — sigma değiştiyse burada tazelenir.
  _csvTuneNote = "";
  _csvNewKeys = new Set();
  _csvNewCursor = 0;
  try {
    const sigmaBefore = Number($("csv-sigma")?.value) || 2;
    const tuned = await applyCsvAutoTune(state.csvData);
    if (tuned) {
      _csvAutoTuneNote = autoTuneNoteText(tuned.suggestions);
      const thr = tuned.suggestions.find((s) => s.id === "csv-threshold");
      const ms = tuned.suggestions.find((s) => s.id === "csv-min-strength");
      _csvAutoValues = thr && ms ? { threshold: thr.value, minStrength: ms.value } : null;
      const sigmaAfter = Number($("csv-sigma")?.value);
      if (Number.isFinite(sigmaAfter) && Math.abs(sigmaAfter - sigmaBefore) > 1e-9) {
        _heatmap(state.csvData, {
          sigma: sigmaAfter,
          undergroundOnly: $("csv-underground-filter")?.checked !== false,
          structures: state.csvStructures,
          structureFilter: state.csvScanFilter,
          highlight: state.csvHighlightDet || null,
        });
      }
    }
  } catch (e) {
    console.warn("[CSV] Otomatik ayar hatası (varsayılanlarla devam):", e);
  }
  try {
    runSliceAnalysis();
  } catch (e) {
    console.warn("[CSV] Otomatik dilim analizi hatası:", e);
  }
  try {
    await build3dFromCsv(true);
  } catch (e) {
    console.warn("[CSV] Otomatik 3D kurulumu hatası:", e);
  }
  updateResultSummary();
}

/** Dilim analizinin ızgara çözünürlüğü (runSliceAnalysis ile AYNI değer). */
const SLICE_GRID_RES = 64;

/**
 * Dilim analizinin bir ızgara hücresinin ham koordinat cinsinden boyu.
 * "Yeni bulunan yapı" eşleştirmesinde pay olarak kullanılır: eşik değişince
 * bir bölge bir hücre kayabilir, bu kayma yeni yapı değildir.
 *
 * @returns {number|null} hücre boyu; veri yoksa null (uydurma pay yok)
 */
function analysisCellSize() {
  const d = state.csvData;
  if (!d) return null;
  const spanX = Math.abs(Number(d.xMax) - Number(d.xMin));
  const spanZ = Math.abs(Number(d.yMax) - Number(d.yMin));
  const span = Math.max(spanX, spanZ);
  return Number.isFinite(span) && span > 0 ? span / SLICE_GRID_RES : null;
}

/**
 * 3B'yi bir derinlik dilimine getir: slider + etiket. Kamera UÇMAZ ve 3D
 * kurulmaz — çağıran taraf `build3dFromCsv` ile tek seferde yeniler (böylece
 * hem ısı haritası hem hacim aynı dilimden çizilir).
 *
 * @param {number} slice - 1..sliceCount (0 = Tümü, atlanır)
 * @returns {boolean} slider gerçekten değişti mi
 */
function selectDepthSlice(slice) {
  const slider = $("csv-depth-slice");
  const count = getSliceCount();
  if (!slider || !(slice > 0) || slice > count) return false;
  // Rapordan/3B'den dilim seçimi TEK yol: radyo "Tek dilim"e alınır. "Tüm
  // dilimler" modunda kaydırıcı pasiftir; alınmazsa seçilen dilim görünmezdi.
  if (getSliceMode() !== "one") applySliceMode("one");
  const changed = Number(slider.value) !== slice;
  slider.max = String(count);
  slider.value = String(slice);
  const lbl = $("csv-depth-slice-label");
  if (lbl) {
    const sd = slicePointsFor(slice, count);
    lbl.textContent = `${slice}/${count} (${fmtSlice(sd.yMin)}..${fmtSlice(sd.yMax)})`;
  }
  return changed;
}

/**
 * Kullanıcı seçimli dilim sayısı (4-16).
 */
function getSliceCount() {
  const el = $("csv-slice-count");
  const v = Number(el?.value) || 8;
  return Math.max(4, Math.min(16, Math.floor(v)));
}

/**
 * Tespit eşiği slider'larını oku (sınırlarla kenetlenmiş).
 */
function getDetectionThresholds() {
  const thr = Number($("csv-threshold")?.value);
  const minStr = Number($("csv-min-strength")?.value);
  return {
    threshold: Number.isFinite(thr) ? Math.max(0.3, Math.min(2.0, thr)) : 0.9,
    minStrength: Number.isFinite(minStr) ? Math.max(0.05, Math.min(1.0, minStr)) : 0.45,
  };
}

/**
 * Dilim bandını etiket için format (ham koordinat birimleri).
 */
function fmtSlice(v) {
  const n = Number(v);
  if (n === 0 || !Number.isFinite(n)) return "Tümü";
  return n.toLocaleString();
}

/**
 * Büyük koordinatları kısa M biçiminde göster (örn. -262.5M).
 */
function fmtCoord(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  const m = Math.abs(n) / 1e6;
  if (m >= 1) {
    return (n < 0 ? "-" : "") + (m >= 100 ? m.toFixed(0) : m.toFixed(1)) + "M";
  }
  return n.toLocaleString();
}

/**
 * 3B haritanın yanındaki DERİNLİK CETVELİ — yüzey (0) → en derin nokta.
 * Tik geometrisi tek kaynaktan (`depthRuler`); panel yalnız basar. Birim
 * bilinmiyorsa etiket "birim" yazar (metre UYDURULMAZ).
 */
function renderDepthRuler() {
  const el = $("viewer-depth-ruler");
  if (!el) return;
  const d = state.csvData;
  const model = d ? depthRulerModel({ yMin: d.yMin, yMax: d.yMax, unitSuffix: csvUnitSuffix(d) }) : null;
  if (!model) {
    el.hidden = true;
    el.innerHTML = "";
    return;
  }
  el.innerHTML = `<span class="vdr-title">DERİNLİK</span>`
    + model.ticks.map((t) => `<span class="vdr-tick" style="top:${(t.frac * 100).toFixed(2)}%">${esc(t.label)}</span>`).join("");
  el.title = `Derinlik cetveli — yüzey 0${model.unit} · ${model.source} · adım ${model.step}${model.unit}`;
  el.hidden = false;
}

/**
 * Seçili dilimin NOKTA KÜMESİ — tek kaynak `sliceBandSelect`.
 *
 * Rapor varsa band sınırı RAPORDAN gelir: rapor bantları tüm noktalardan,
 * seçim ise varsayılan yeraltı kapısıyla kurulsaydı aynı NUMARA başka bir
 * derinlik bandına düşer ve raporda 5. dilim denince 3B başka bandı gösterirdi
 * (operatör bulgusu 0.4.472). Burada ikinci bir bant kuralı YOK.
 */
function slicePointsFor(slice, count = getSliceCount(), points = state.csvData?.points || []) {
  return selectSlicePoints(points, slice, count, { report: state.csvSliceReport });
}

/** Seçili dilim gösterimi: "all" (tüm dilimler) ya da "one" (tek dilim). */
function getSliceMode() {
  return $("csv-slice-mode-one")?.checked ? "one" : "all";
}

/**
 * Radyo seçimini uygula: "Tüm dilimler" → kaydırıcı 0 (tümü), "Tek dilim" →
 * kaydırıcı seçili/1. dilim (yüzey). 3B ve ısı haritası ÇAĞIRAN tarafta
 * yenilenir (burada ikinci bir yeniden kurma yolu yok).
 */
function applySliceMode(mode) {
  const m = mode === "one" ? "one" : "all";
  const allR = $("csv-slice-mode-all");
  const oneR = $("csv-slice-mode-one");
  if (allR) allR.checked = m === "all";
  if (oneR) oneR.checked = m === "one";
  const slider = $("csv-depth-slice");
  if (!slider) return m;
  if (m === "all") {
    slider.value = "0";
    slider.disabled = true;
  } else {
    slider.max = String(getSliceCount());
    if (!(Number(slider.value) > 0)) slider.value = "1";
    slider.disabled = !state.csvData;
  }
  return m;
}

/**
 * Dilim bazlı yapı raporunu #csv-slice-report içine render et.
 */
function renderSliceReport() {
  const el = $("csv-slice-report");
  if (!el) return;
  const rep = state.csvSliceReport;
  if (!rep || !rep.slices || rep.slices.length === 0) {
    el.style.display = "none";
    return;
  }
  el.style.display = "";
  const n = (a) => (a ? a.length : 0);
  // Görünürlük filtresi — durum state'te tutulur, onay kutularından değişir
  const filt = state.csvScanFilter || (state.csvScanFilter = { chamber: true, tunnel: true, metal: true });
  const visible = (kind) => filt[kind] !== false;
  // Tekrar rozeti: birleşik kayıt kaç dilimde görüldü. Yalnız GERÇEK tekrar
  // (occurrences ≥ 2) işaretlenir — tek dilimde görülen tespit rozet almaz.
  // Kaynak `merged[].members` (dilim + çip sırası); çipte ikinci bir eşleme yok.
  const occByKey = new Map();
  for (const kind of ["chamber", "tunnel", "metal"]) {
    for (const m of rep.merged?.[STRUCT_FIELD[kind]] || []) {
      const cnt = Number(m.occurrences) || 1;
      if (cnt < 2) continue;
      for (const mem of m.members || []) {
        occByKey.set(`${kind}:${mem.slice}:${mem.idx}`, { n: cnt, slices: m.slices || [mem.slice] });
      }
    }
  }
  const occLookup = (kind, slice, idx) => occByKey.get(`${kind}:${slice}:${idx}`) || null;
  // Bir tespitin boyut/güç özeti (çip tooltip'i ve detay satırı için)
  const detSummary = (kind, it) => {
    const g = it.strength != null ? `güç ${Number(it.strength).toFixed(2)} · ` : "";
    // Birim TEK kaynaktan: ölçek kanıtı/operatör seçimi yoksa "birim" yazılır
    // (ham koordinatı "m" diye yazmak devasa ölçülerin kaynağıydı). Tünel boyu
    // da aynı birimdedir — eskiden yalnız boy `/1000` ile bölünüyordu.
    const u = csvUnitSuffix(state.csvData);
    if (kind === "tunnel") {
      const len = Math.hypot(Number(it.x1 || 0) - Number(it.x0 || 0), Number(it.y1 || 0) - Number(it.y0 || 0));
      return `${g}boy ${len.toFixed(1)}${u} × gen ${Number(it.widthM || 0).toFixed(1)}${u}`;
    }
    const w = Number(it.widthM || 0);
    const l = Number(it.lengthM || it.widthM || 0);
    return `${g}${w.toFixed(1)}${u} × ${l.toFixed(1)}${u}`;
  };
  const rowChips = (s) => {
    const chips = [];
    // Hızlı eşik denemesinde YENİ bulanan tespitler çip üzerinde işaretlenir.
    const isNew = (kind, i) => _csvNewKeys.has(detectionKey(kind, s.slice, i));
    const push = (kind, items, label) => {
      if (!visible(kind)) return;
      const list = items || [];
      const shown = list.slice(0, 12); // çok kalabalık olmasın
      shown.forEach((it, i) => {
        const fresh = isNew(kind, i);
        const occ = occLookup(kind, s.slice, i);
        const occTip = occ ? ` · aynı nesne ${occ.n} dilimde görüldü (dilim ${occ.slices.join(", ")})` : "";
        chips.push(
          `<button class="det-chip det-${kind}${fresh ? " det-new" : ""}" data-kind="${kind}" data-slice="${s.slice}" data-idx="${i}" title="${fresh ? "yeni · " : ""}${label} ${i + 1} · ${detSummary(kind, it)}${occTip} — 3D'de odakla">${label} ${i + 1}${occ ? `<em class="det-occ">×${occ.n}</em>` : ""}${fresh ? `<em class="det-new-tag">yeni</em>` : ""}</button>`
        );
      });
      if (list.length > 12) {
        chips.push(`<span class="det-more">+${list.length - 12}</span>`);
      }
    };
    push("chamber", s.chambers, "oda");
    push("tunnel", s.tunnels, "tünel");
    push("metal", s.metals, "metal");
    return chips.join("");
  };
  // Her tespit için güç + boyut satırı (güçlüden zayıfa — motor zaten sıralı)
  const rowDetails = (s) => {
    const lines = [];
    const push = (kind, items, label, cls) => {
      if (!visible(kind)) return;
      (items || []).slice(0, 12).forEach((it, i) => {
        const fresh = _csvNewKeys.has(detectionKey(kind, s.slice, i));
        lines.push(
          `<span class="sd-line ${cls}${fresh ? " sd-new" : ""}" data-kind="${kind}" data-slice="${s.slice}" data-idx="${i}"><b>${label} ${i + 1}</b> ${fresh ? "⭐ yeni · " : ""}${detSummary(kind, it)}</span>`
        );
      });
    };
    push("chamber", s.chambers, "oda", "sd-chamber");
    push("tunnel", s.tunnels, "tünel", "sd-tunnel");
    push("metal", s.metals, "metal", "sd-metal");
    return lines.join("");
  };
  const rows = [];
  const totals = { chamber: 0, tunnel: 0, metal: 0 };
  const allTotals = { chamber: 0, tunnel: 0, metal: 0 };
  // Dilimler YÜZEYDEN AŞAĞIYA sıralanır (operatör isteği): en sığ bant (en
  // büyük yMax) ilk satırdır. Sıra veriden gelir; ayrı numaralandırma yok.
  const ordered = [...rep.slices].sort((a, b) => Number(b.yMax) - Number(a.yMax));
  for (const s of ordered) {
    const ch = visible("chamber") ? n(s.chambers) : 0;
    const tu = visible("tunnel") ? n(s.tunnels) : 0;
    const me = visible("metal") ? n(s.metals) : 0;
    allTotals.chamber += n(s.chambers);
    allTotals.tunnel += n(s.tunnels);
    allTotals.metal += n(s.metals);
    const found = ch + tu + me;
    if (found === 0) continue; // filtrelenmiş satırı hiç gösterme
    if (filt.chamber !== false) totals.chamber += ch;
    if (filt.tunnel !== false) totals.tunnel += tu;
    if (filt.metal !== false) totals.metal += me;
    rows.push(`<div class="slice-row">
      <span class="slice-idx">${s.slice}/${rep.slices.length}</span>
      <span class="slice-depth">${fmtCoord(s.yMin)}..${fmtCoord(s.yMax)}</span>
      <span class="slice-count">${s.count} nkt</span>
      <span class="slice-found"><span class="det-chips">${rowChips(s)}</span></span>
      <div class="slice-dets">${rowDetails(s)}</div>
    </div>`);
  }
  // BİRLEŞİK sayı: aynı ayak izi komşu dilimlerde tek nesnedir → dilim sayısı
  // kaydırılınca sayı değişmez. Ham "tekrar" sayısı parantezde kalır (kaç
  // dilimde görüldüğü bilgisi kaybolmasın). Eski rapor şeklinde birleşik yoksa
  // ham toplama düşülür — sayaç uydurulmaz.
  const mergedRep = rep.merged || null;
  const mergedCounts = mergedRep
    ? {
        chamber: visible("chamber") ? mergedRep.chambers.length : 0,
        tunnel: visible("tunnel") ? mergedRep.tunnels.length : 0,
        metal: visible("metal") ? mergedRep.metals.length : 0,
      }
    : { chamber: totals.chamber, tunnel: totals.tunnel, metal: totals.metal };
  const presets = [
    { label: "Tümü", id: "all", chamber: true, tunnel: true, metal: true },
    { label: "Boşluk", id: "void", chamber: true, tunnel: true, metal: false },
    { label: "Metal", id: "metal", chamber: false, tunnel: false, metal: true },
    { label: "Oda", id: "room", chamber: true, tunnel: false, metal: false },
  ];
  const presetBtns = presets.map(p => {
    const active = filt.chamber === p.chamber && filt.tunnel === p.tunnel && filt.metal === p.metal;
    return `<button class="scan-preset${active ? " active" : ""}" data-preset="${p.id}">${p.label}</button>`;
  }).join("");
  const filterBar = `
    <div class="scan-filters">
      <span class="scan-filters-title">Göster:</span>
      <div class="scan-preset-row">${presetBtns}</div>
      <label class="scan-f-check sf-chamber"><input type="checkbox" class="scan-f" data-kind="chamber" ${visible("chamber") ? "checked" : ""} /> oda <em class="sf-count">(${allTotals.chamber})</em></label>
      <label class="scan-f-check sf-tunnel"><input type="checkbox" class="scan-f" data-kind="tunnel" ${visible("tunnel") ? "checked" : ""} /> tünel <em class="sf-count">(${allTotals.tunnel})</em></label>
      <label class="scan-f-check sf-metal"><input type="checkbox" class="scan-f" data-kind="metal" ${visible("metal") ? "checked" : ""} /> metal <em class="sf-count">(${allTotals.metal})</em></label>
    </div>
  `;
  // Geometri notu: yön küresinde yeraltı kapısı KAPALIDIR (noktaların tamamı
  // analiz edilir). Bunu yazmayan rapor "kaç nokta okundu" sorusunu yanıtsız
  // bırakıyordu — sayı `analyzeDepthSlices`in kendi kararından gelir.
  const geomHint = rep.geometry === "shell"
    ? `<em class="det-hint" title="${rep.geometryReason || ""}"> · yön küresi: yeraltı filtresi kapalı (tüm noktalar)</em>`
    : "";
  // Kaynak notu: rapor 3B taramasının yapılarını mı, dilim motorunu mu okudu.
  const srcHint = rep.source === "scene"
    ? `<em class="det-hint" title="${rep.reason || ""}"> · yapılar 3B taramasından, derinliğe göre dilimlendi${rep.unplaced ? ` (${rep.unplaced} yerleşmedi)` : ""}</em>`
    : "";
  // Çekim yönü — rapor başlığında da yazılır; cümle haritanın künyesiyle AYNI
  // (`scanDirection`), eksen ölçüm sırasından ölçülür, pusula kuzeyi değil.
  const scanHint = `<em class="det-hint" title="Ölçüm sırasından türetilen eksen — pusula kuzeyi değil"> · ${formatScanDirectionNote(scanDirection(state.csvData?.points || []))}</em>`;
  const allOff = !visible("chamber") && !visible("tunnel") && !visible("metal");
  el.innerHTML = `
    <div class="slice-head"><span class="panel-tag">SCAN</span> Dilim Bazlı Yapı Analizi · ${rep.slices.length} dilim <em class="det-hint">(yüzeyden aşağıya · çip = 3D'de odakla · <b>×N</b> = aynı nesne N dilimde)</em>${geomHint}${srcHint}${scanHint}</div>
    ${filterBar}
    ${allOff ? `<div class="slice-none-row">Tüm türler gizli — bir filtreyi açın</div>` : `<div class="slice-rows">${rows.join("")}</div>`}
    ${allOff ? "" : `<div class="slice-total">Birleşik: ${mergedCounts.chamber} oda · ${mergedCounts.tunnel} tünel · ${mergedCounts.metal} metal <em class="det-hint">(${rep.slices.length} dilimde ${totals.chamber + totals.tunnel + totals.metal} tekrar → tek nesne)</em></div>`}
  `;
}

/**
 * Bir tespitin 3D dünya koordinatı — `buildStructuresInCube` ile AYNI uzay.
 *
 * Tespit koordinatları overlay'de ham veri birimindedir (kutu/nokta bulutu
 * kendi normalizasyonunu yapar; yapı grubu dönüştürülmez). Eski `× 0.001`
 * çarpanı tespiti çizildiği yerden uzaklaştırıyor, odak yanlış noktaya
 * uçuyordu. Odak artık çizimle aynı ham değeri okur.
 */
function detectionWorldPos(kind, det) {
  if (kind === "tunnel") {
    const x0 = Number(det.x0) || 0;
    const z0 = Number(det.y0) || 0;
    const x1 = Number(det.x1) || 0;
    const z1 = Number(det.y1) || 0;
    const depth = Number(det.floorFromSurfaceM) || 2;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const wM = Number(det.widthM) || 1.2;
    return {
      pos: new THREE.Vector3((x0 + x1) / 2, -depth, (z0 + z1) / 2),
      radius: Math.max(len / 2 + 1.5, wM * 0.5 + 1.5),
    };
  }
  const cx = Number(det.cx) || 0;
  const cz = Number(det.cy) || 0;
  if (kind === "metal") {
    const depth = Number(det.depthFromSurfaceM) || 1;
    const wM = Number(det.widthM) || 1.2;
    return {
      pos: new THREE.Vector3(cx, -depth, cz),
      radius: Math.max(wM * 0.5 + 1, 2.5),
    };
  }
  // chamber: top/bottom ortası
  const topM = Number(det.topFromSurfaceM ?? 0.4) || 0.4;
  const botM = Number(det.bottomFromSurfaceM ?? topM + 2.5) || topM + 2.5;
  const wM = Number(det.widthM) || 2;
  const lM = Number(det.lengthM) || wM;
  return {
    pos: new THREE.Vector3(cx, -((topM + botM) / 2), cz),
    radius: Math.max(Math.max(wM, lM) * 0.5 + 1.5, 3),
  };
}

/**
 * Rapor çipinden tespite git: seçili dilime geçir, 3D'yi kur, kamerayı odakla.
 */
async function goToDetection(kind, slice, idx) {
  const rep = state.csvSliceReport;
  const s = rep?.slices?.[slice - 1];
  const det = detectionInSlice(s, kind, idx);
  if (!det) return;
  ensureViewer();

  // Tespit hangi dilimdeyse o dilime geç (3D o bandı gösterecek);
  // build3dFromCsv aşağıda heatmap'i de güncellediği için burada sadece etiket güncellenir.
  selectDepthSlice(slice);
  if (state.csvData) await build3dFromCsv(true);

  const overlay = state.csvOverlay;
  if (!overlay) {
    setStatus("Önce 3D oluşturun — tespit bulunamadı");
    return;
  }
  const { pos, radius } = detectionWorldPos(kind, det);
  const label = { chamber: "oda", tunnel: "tünel", metal: "metal" }[kind] || kind;
  flyCameraTo(pos, radius, `Tespit ${slice}/${rep.slices.length} · ${label} ${idx + 1}`);
}

/**
 * Bir tespite git: 2D ısı haritasında vurgula, bilgi panelini doldur ve 3D'de
 * odakla. Rapor çipi/tıklaması ve "⭐ Yeniler" düğmesi AYNI yolu kullanır.
 */
async function focusDetection(kind, slice, idx) {
  // Heatmap vurgusu
  state.csvHighlightDet = { type: kind, idx };
  if (state.csvData) {
    const sd = slicePointsFor(Number($("csv-depth-slice")?.value) || 0);
    const b = { xMin: state.csvData.xMin, xMax: state.csvData.xMax, yMin: state.csvData.yMin, yMax: state.csvData.yMax };
    _heatmap(
      { ...state.csvData, points: sd.points, pointCount: sd.points.length },
      { bounds: b, slice: Number($("csv-depth-slice")?.value) || 0, sliceCount: getSliceCount(), undergroundOnly: true, structures: state.csvStructures, structureFilter: state.csvScanFilter, highlight: state.csvHighlightDet }
    );
  }

  // Bilgi paneli
  const s = state.csvSliceReport?.slices?.[slice - 1];
  const det = detectionInSlice(s, kind, idx);
  if (det) {
    renderCsvStructInfo({ type: { chamber: "oda", tunnel: "tünel", metal: "metal" }[kind] || kind, data: det, dist: null });
  }

  await goToDetection(kind, slice, idx);
}

/**
 * "⭐ Yeniler" — işaretli tespitleri rapor sırasında dolaşır; her tık bir
 * sonrakini 3D'de odaklar. İşaret yoksa hiçbir şey yapmaz (uydurma yok).
 */
function focusNextNewDetection() {
  const picks = [];
  for (const s of state.csvSliceReport?.slices || []) {
    for (const kind of ["chamber", "tunnel", "metal"]) {
      (s[STRUCT_FIELD[kind]] || []).forEach((_it, i) => {
        if (_csvNewKeys.has(detectionKey(kind, s.slice, i))) picks.push({ kind, slice: s.slice, idx: i });
      });
    }
  }
  if (!picks.length) return;
  const p = picks[_csvNewCursor % picks.length];
  _csvNewCursor = (_csvNewCursor + 1) % picks.length;
  void focusDetection(p.kind, p.slice, p.idx);
}

/**
 * Dilim analizini çalıştırıp state + panel günceller.
 */
function runSliceAnalysis() {
  if (!state.csvData?.points?.length) {
    state.csvSliceReport = null;
    renderSliceReport();
    refreshSurrogateBadge();
    return;
  }
  const poolSizeM = Number($("csv-pool-size")?.value) || 30;
  const { threshold, minStrength } = getDetectionThresholds();
  try {
    // 3B/2B taraması yapı bulduysa rapor ONU dilimlere böler: iki ayrı
    // sınıflandırıcı aynı dosyada çelişiyordu (haritada oda/metal, raporda
    // yalnız tünel). Sahne yapısı yoksa dilim motoru devreye girer.
    const scene = state.csvStructures;
    const sceneRep = scene && ["chambers", "tunnels", "metals"].some((k) => (scene[k] || []).length > 0)
      ? slicesFromStructures(scene, state.csvData.points, { sliceCount: getSliceCount() })
      : null;
    state.csvSliceReport = sceneRep?.source === "scene"
      ? sceneRep
      : analyzeDepthSlices(state.csvData.points, {
        sliceCount: getSliceCount(),
        poolSizeM,
        gridRes: SLICE_GRID_RES,
        threshold,
        minStrength,
      });
    renderSliceReport();
  } catch (e) {
    console.warn("[CSV] Dilim analizi hatası:", e);
    state.csvSliceReport = null;
    renderSliceReport();
  }
  refreshSurrogateBadge();
}

/** Rozet satırını yalnız tazeler (özet başlığı/sayısı yeniden kurulmaz). */
function paintSurrogateBadge() {
  const summaryEl = $("csv-result-summary");
  if (!summaryEl) return;
  const badge = formatSurrogateBadge(_csvSurrogate);
  let badgeEl = $("csv-surrogate-badge");
  if (!badge.text) {
    if (badgeEl) badgeEl.remove();
    return;
  }
  if (!badgeEl) {
    badgeEl = document.createElement("div");
    badgeEl.id = "csv-surrogate-badge";
    badgeEl.style.cssText = "margin-top:0.15rem;font-size:0.62rem;color:var(--muted);";
    summaryEl.appendChild(badgeEl);
  }
  badgeEl.textContent = badge.text;
  badgeEl.title = badge.title;
}

/**
 * Vekil z-skoru rozetini eşzamansız tazeler.
 *
 * Aynı noktalar, AYNI dilim ayarı (dilim sayısı/ızgara/havuz/eşik) ile K kez
 * `Data` karıştırılıp `analyzeDepthSlices` koşar; `surrogateExcess` aşımı
 * ölçer. Ana sonuç ÖNCE basılır ("z ölçülüyor…"), vekiller arayüzü
 * kilitlemesin diye koşular arası nefesle (`setTimeout 0`) ilerler. Yeni
 * analiz başlarsa bayat koşu sonucu yazmaz (`_csvSurrogateRun` kapısı).
 * Eşik/hüküm YOK: rozet yalnız sayıyı basar (`formatSurrogateBadge`).
 */
function refreshSurrogateBadge() {
  const points = state.csvData?.points || [];
  const report = state.csvSliceReport;
  const run = ++_csvSurrogateRun;
  if (!points.length || !report?.totals) {
    _csvSurrogate = null;
    paintSurrogateBadge();
    return;
  }
  const opts = {
    sliceCount: report.sliceCount || getSliceCount(),
    poolSizeM: Number($("csv-pool-size")?.value) || 30,
    gridRes: SLICE_GRID_RES,
    ...getDetectionThresholds(),
  };
  const real = {
    chambers: report.totals.chambers || 0,
    tunnels: report.totals.tunnels || 0,
    metals: report.totals.metals || 0,
  };
  _csvSurrogate = { pending: true };
  paintSurrogateBadge();
  const values = points.map((p) => p.magnetic);
  const surrs = [];
  const step = (k) => {
    if (run !== _csvSurrogateRun) return;
    try {
      if (k < SURROGATE_RUNS) {
        const shuffled = seededShuffle(values, 101 + k);
        const pts = points.map((p, i) => ({ ...p, magnetic: shuffled[i] }));
        const r = analyzeDepthSlices(pts, opts);
        surrs.push({
          chambers: r.totals.chambers || 0,
          tunnels: r.totals.tunnels || 0,
          metals: r.totals.metals || 0,
        });
        setTimeout(() => step(k + 1), 0);
        return;
      }
      if (run !== _csvSurrogateRun) return;
      _csvSurrogate = surrogateExcess(real, surrs);
    } catch (e) {
      if (run !== _csvSurrogateRun) return;
      _csvSurrogate = { measured: false, reason: `vekil koşum hatası — ${e?.message || e}`, samples: surrs.length };
    }
    paintSurrogateBadge();
  };
  setTimeout(() => step(0), 0);
}

export function renderCsvPanel() {
  const panel = $("csv-panel");
  if (!panel) return;

  const hasData = !!state.csvData;
  const preview = $("csv-preview");
  const buildBtn = $("btn-csv-build");

  // ── Buton durumlarını HEMEN ayarla (hata olsa bile) ──
  if (buildBtn) {
    buildBtn.disabled = !hasData;
    console.log('[CSV-BTN] buildBtn.disabled=', buildBtn.disabled, 'hasData=', hasData, 'csvData=', !!state.csvData, 'points=', state.csvData?.pointCount);
  } else {
    console.warn('[CSV-BTN] buildBtn NOT FOUND! id=btn-csv-build');
  }
  const toggleBtn = $("btn-csv-toggle");
  if (toggleBtn) {
    toggleBtn.disabled = !state.csvOverlay;
    toggleBtn.textContent = !!state.csvOverlay?.visible
      ? (t("csv.hideOverlay") || "Overlay Kapat")
      : (t("csv.showOverlay") || "Overlay Aç");
    console.log('[CSV-BTN] toggleBtn.disabled=', toggleBtn.disabled, 'overlay=', !!state.csvOverlay, 'visible=', state.csvOverlay?.visible);
  } else {
    console.warn('[CSV-BTN] toggleBtn NOT FOUND! id=btn-csv-toggle');
  }

  // Tümünü Gör butonu — yapı varsa aktif
  const zoomAllBtn = $("btn-csv-zoom-all");
  if (zoomAllBtn) {
    const hasStructs = !!(state.csvStructures && (
      (state.csvStructures.chambers || []).length +
      (state.csvStructures.tunnels || []).length +
      (state.csvStructures.metals || []).length
    ) > 0);
    zoomAllBtn.disabled = !hasStructs;
  }

  const ug = hasData ? filterUnderground(state.csvData.points || []) : { keptCount: 0 };

  if (preview) {
    if (hasData) {
      const stats = state.csvData;
      const total = Math.max(stats.pointCount || 0, 1);
      const keptPct = (ug.keptCount / total) * 100;
      const droppedPct = 100 - keptPct;
      const pct = (v) => `${(v).toFixed(v >= 10 ? 0 : 1)}%`;
      preview.innerHTML = `
        <div class="csv-stats">
          <span class="csv-stat"><strong>${stats.pointCount}</strong> nokta</span>
          <span class="csv-stat" style="color:#3edc8c;">Yer altı: <strong>${ug.keptCount}</strong> (${esc(
            stats.pointCount - ug.keptCount
          )} elendi)</span>
          <span class="csv-stat">X: ${esc(stats.xMin != null ? Number(stats.xMin).toLocaleString() : '—')} → ${esc(stats.xMax != null ? Number(stats.xMax).toLocaleString() : '—')}</span>
          <span class="csv-stat">Y: ${esc(stats.yMin != null ? Number(stats.yMin).toLocaleString() : '—')} → ${esc(stats.yMax != null ? Number(stats.yMax).toLocaleString() : '—')}</span>
          <span class="csv-stat">Z: ${esc(stats.zMin != null ? Number(stats.zMin).toLocaleString() : '—')} → ${esc(stats.zMax != null ? Number(stats.zMax).toLocaleString() : '—')}</span>
          <span class="csv-stat">Manyetik: ${esc(stats.magneticMin?.toFixed(1))}–${esc(stats.magneticMax?.toFixed(1))}</span>
        </div>
        <div class="csv-filter-bar">
          <div class="bar-row">
            <span>Yer altı</span>
            <div class="bar-track">
              <div class="bar-fill underground" style="width: ${pct(keptPct)}"></div>
            </div>
            <em>${pct(keptPct)}</em>
          </div>
          <div class="bar-row">
            <span>Elendi</span>
            <div class="bar-track">
              <div class="bar-fill dropped" style="width: ${pct(droppedPct)}"></div>
            </div>
            <em>${pct(droppedPct)}</em>
          </div>
        </div>
        <div class="csv-preview-table" id="csv-table"></div>
      `;
      renderCsvTable(stats.points?.slice(0, 20) || []);
    } else {
      preview.innerHTML = `<p class="hint compact" data-i18n="csv.emptyHint">CSV dosyası seçilmedi</p>`;
    }
  }

  // Derinlik dilimi slider — veri yüklüyse aktif
  const sliceSlider = $("csv-depth-slice");
  const sliceLabel = $("csv-depth-slice-label");
  const sliceCount = getSliceCount();
  if (sliceSlider && sliceLabel) {
    const has = hasData && ug.keptCount > 0;
    // "Tüm dilimler" radyosunda kaydırıcı pasiftir (seçim radyoda).
    sliceSlider.disabled = !has || getSliceMode() === "all";
    if (!has) {
      sliceSlider.max = "0";
      sliceSlider.value = "0";
      sliceLabel.textContent = "Tümü";
      const playButton = $("csv-depth-play");
      if (playButton) playButton.disabled = true;
    } else {
      sliceSlider.max = String(sliceCount);
      const v = Number(sliceSlider.value) || 0;
      if (v > 0) {
        const sd = slicePointsFor(v, sliceCount);
        sliceLabel.textContent = `${v}/${sliceCount} (${fmtSlice(sd.yMin)}..${fmtSlice(sd.yMax)})`;
      } else {
        sliceLabel.textContent = "Tümü";
      }
      const playButton = $("csv-depth-play");
      if (playButton) playButton.disabled = false;
    }
  }

  // Radyo ↔ kaydırıcı tutarlılığı + 3B yanındaki derinlik cetveli.
  applySliceMode(getSliceMode());
  renderDepthRuler();

  // Dilim sayısı slider senkronu
  const scSlider = $("csv-slice-count");
  const scLabel = $("csv-slice-count-label");
  if (scSlider && scLabel) {
    scSlider.disabled = !hasData;
    scLabel.textContent = String(sliceCount);
  }

  // Tespit eşiği sliderları — veri yoksa devre dışı
  const thrSlider = $("csv-threshold");
  const thrLabel = $("csv-threshold-label");
  if (thrSlider && thrLabel) {
    thrSlider.disabled = !hasData;
    thrLabel.textContent = (Number(thrSlider.value) || 0.9).toFixed(2);
  }
  const msSlider = $("csv-min-strength");
  const msLabel = $("csv-min-strength-label");
  if (msSlider && msLabel) {
    msSlider.disabled = !hasData;
    msLabel.textContent = (Number(msSlider.value) || 0.45).toFixed(2);
  }

  // Anomali istatistikleri
  const statsEl = $("csv-anomaly-stats");
  if (statsEl && state.csvOverlay) {
    const stats = state.csvOverlay.userData?.anomalyStats;
    if (stats) {
      statsEl.innerHTML = `
        <div class="csv-anomaly-info">
          <span class="csv-stat anomaly-pos">+${stats.positive} baseline üstü</span>
          <span class="csv-stat anomaly-neg">−${stats.negative} baseline altı</span>
          <span class="csv-stat">Toplam: ${stats.total} ölçüm</span>
        </div>
        <div class="csv-anomaly-thresholds">
          Eşik: ${stats.lowThreshold?.toFixed(1)} — ${stats.highThreshold?.toFixed(1)}
        </div>
      `;
    }
  }

  // Multi-CSV listesini güncelle
  renderMultiCsvList();

  // Sonuç satırını güncelle (sonuç bloğunun en üstü)
  updateResultSummary();
}

/**
 * CSV önizleme tablosunu render et.
 */
function renderCsvTable(points) {
  const table = $("csv-table");
  if (!table || !points.length) return;

  const headers = ["X", "Y", "Z", "Manyetik"];
  const fmtM = (v) => v != null ? Number(v).toLocaleString() : "—";
  const rows = points.map((p) => [
    fmtM(p.x),
    fmtM(p.y),
    fmtM(p.z),
    p.magnetic?.toFixed(1) ?? "—",
  ]);

  table.innerHTML = `
    <table class="csv-table">
      <thead>
        <tr>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>
      </thead>
      <tbody>
        ${rows
          .map(
            (row) =>
              `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`
          )
          .join("")}
      </tbody>
    </table>
    ${points.length >= 20 ? `<p class="hint compact">… ve daha fazlası</p>` : ""}
  `;
}

/**
 * CSV dosyası seç (native dialog).
 */
async function pickCsv() {
  try {
    const result = await pickCsvFile();
    if (!result) return;

    const { fileName, content } = result;
    const isExcel = fileName.endsWith(".xlsx") || fileName.endsWith(".xls");

    // YENİ VERİ → önceki analiz (3B katman, dilim raporu, yapı kartı, ayar
    // notu) kalkar. Ayrıştırma başarısız olursa ekran eski tespitleri göstermez.
    clearAnalysisSurface("csv");

    setStatus(t("csv.loading", { name: fileName }) || `Yükleniyor: ${fileName}...`);

    let stats;
    if (isExcel) {
      // Excel dosyası — base64 olarak parse et
      stats = await parseExcelData(content);
    } else {
      // CSV dosyası
      stats = await analyzeCsv(content, fileName);
    }

    if (!stats) {
      setStatus(t("csv.parseError") || "Dosya ayrıştırma hatası");
      return;
    }

    state.csvData = stats;
    state.csvContent = content;
    state.csvFileName = fileName;
    refreshCsvUnitState(stats);

    // Multi-CSV listesine ekle (eğer tek dosya modunda)
    try {
      addCsvContent(content, fileName, fileName).then(() => renderMultiCsvList()).catch(() => {});
    } catch (_) {}

    // ── Butonu HEMEN enable et (heatmap hata verse bile çalışsın) ──
    const bBtn = $("btn-csv-build");
    if (bBtn) { bBtn.disabled = false; console.log('[CSV-BTN] pickCsv → buildBtn.enabled=true, points=', stats.pointCount); }
    const tBtn = $("btn-csv-toggle");
    if (tBtn) tBtn.disabled = false;

    // 2D heatmap'i hemen göster (hata olsa bile butonlar çalışmaya devam eder)
    try {
      _heatmap(stats, {});
      _bindHeatmapPick(stats);
    } catch (hmErr) {
      console.warn('[CSV] Heatmap çizim hatası (atlanıyor):', hmErr);
    }

    renderCsvPanel();
    renderMultiCsvList();
    runSliceAnalysis();

    // Otonom: sonuç ve 3D tek tuşa basılmadan hazırlanır.
    void autoAnalyzeCsv();
    const sp = stats?.sphere;
    if (sp) {
      setStatus(
        `ELIC küre CSV: ${stats.pointCount} nokta, r=${sp.radiusM?.toFixed(2)} m ` +
        `(${sp.unit} iç hesap ölçeği) — max derinlik ${formatDepthUnit(sp.maxDepthM, stats)} (ham CSV)`
      );
    } else {
      setStatus(t("csv.loaded", { n: stats.pointCount }) || `${stats.pointCount} nokta yüklendi`);
    }
  } catch (e) {
    console.error("Dosya seçim hatası:", e);
    setStatus(t("csv.error") || "Hata");
  }
}

/**
 * Veri dosyalarını CSV VERİ sekmesinin KENDİ akışından yükle.
 *
 * Kayıtlar File nesnesi (tarayıcı seçimi / sürükle-bırak) veya
 * `{ name, content }` olabilir — yerel diyalog yolu (HİBRİT paneli) dosya
 * içeriğini metin olarak döndürür.
 *
 * Akış tek kaynaktır: parse → state → ısı haritası → dilim analizi →
 * `autoAnalyzeCsv()`. Paralel bir yükleme zinciri yazmayın; HİBRİT sekmesinde
 * görüntüyle AYNI anda yüklenen veri dosyası da buradan geçer.
 *
 * @param {Array<File|{name?:string, content?:string}>} entries
 * @returns {Promise<Array>} eklenen dataset'ler (nokta sayısı panelde durur)
 */
export async function loadDataFiles(entries) {
  const list = Array.from(entries || []).filter(Boolean);
  if (!list.length) return [];

  // YENİ VERİ → önceki analiz kalkar (sözleşme; ikinci bir temizlik yolu yok).
  clearAnalysisSurface("csv", { input: "veri yüklendi", hint: "Dosyalar okunuyor…" });

  setStatus(`Veri yükleniyor: ${list.length} dosya...`);
  const datasets = [];
  for (const entry of list) {
    const name = entry.name || entry.fileName || null;
    try {
      const ds = typeof entry.content === "string"
        ? await addCsvContent(entry.content, name || `Veri ${list.length}`, name || `Veri ${list.length}`)
        : await addFile(entry);
      if (ds) datasets.push(ds);
    } catch (e) {
      console.warn("[CSV] Dosya yüklenemedi:", name || entry, e?.message || e);
    }
  }

  if (!datasets.length) {
    setStatus("Veri okunamadı — dosya boş veya ayrıştırılamadı");
    return [];
  }

  // Son dosya aktif veri olur (çoklu yüklemede liste panelde kalır).
  const last = datasets[datasets.length - 1];
  state.csvData = last.csvData;
  state.csvContent = last.csvContent;
  state.csvFileName = last.fileName;
  refreshCsvUnitState(last.csvData);

  const bBtn = $("btn-csv-build");
  if (bBtn) bBtn.disabled = false;
  const tBtn = $("btn-csv-toggle");
  if (tBtn) tBtn.disabled = false;

  try {
    _heatmap(last.csvData, {});
    _bindHeatmapPick(last.csvData);
  } catch (hmErr) {
    console.warn("[CSV] Heatmap çizim hatası (atlanıyor):", hmErr);
  }

  renderCsvPanel();
  renderMultiCsvList();
  runSliceAnalysis();

  // Otonom: sonuç ve 3D tek tuşa basılmadan hazırlanır.
  void autoAnalyzeCsv();

  const total = datasets.reduce((s, d) => s + (d.pointCount || 0), 0);
  setStatus(`${datasets.length} dosya yüklendi — toplam ${total} nokta`);
  return datasets;
}

/**
 * CSV'den 3D yüzey oluştur.
 */
async function build3dFromCsv(quiet = false) {
  console.log('[CSV-BUILD] START quiet=', quiet, 'csvContent=', !!state.csvContent, 'csvData=', !!state.csvData);
  if (!state.csvContent) {
    if (!quiet) setStatus(t("csv.noData") || "Önce CSV dosyası seçin");
    return;
  }

  try {
    if (!quiet) {
      setStatus(t("csv.building") || "3D oluşturuluyor...");
      const b = $("btn-csv-build");
      if (b) { b.disabled = true; console.log('[CSV-BUILD] buildBtn disabled=true'); }
    }

    const csvData = state.csvData;
    if (!csvData || !csvData.points || csvData.points.length === 0) {
      setStatus("Veri yok");
      return;
    }

    // 1) Three.js sahnesini başlat
    ensureViewer();
    console.log("[CSV] Viewer başlatıldı, scene:", !!state.scene);

    // 2) Eski CSV overlay'ı temizle
    removeCsvOverlay();

    // Parametreleri oku (önce tanımla!)
    const sigma = Math.max(1, Math.min(4, Number($("csv-sigma")?.value) || 2));
    const manualLow = $("csv-thresh-low")?.value ? Number($("csv-thresh-low").value) : undefined;
    const manualHigh = $("csv-thresh-high")?.value ? Number($("csv-thresh-high").value) : undefined;
    const poolSizeM = Number($("csv-pool-size")?.value) || 30;
    const pointSize = Number($("csv-point-size")?.value) || 0.2;
    const undergroundOnly = $("csv-underground-filter")?.checked !== false;
    const fitFactor = (Number($("csv-fit")?.value) || 85) / 100;

    // Otomatik sığdırma — kutu veri dağılımına göre boyutlandırılır (tüm eksenler ayrı)
    const autoBox = $("csv-auto-box")?.checked
      ? autoBoxFor(csvData.points || [], fitFactor)
      : null;
    if (autoBox) {
      console.log(`[CSV] Otomatik sığdırma: kutu ${autoBox.w.toFixed(1)} × ${autoBox.h.toFixed(1)} × ${autoBox.d.toFixed(1)} m`);
    }

    // Derinlik dilimi — seçilen dilim sayısına göre overlay sadece o bandın noktalarını kullanır
    const sliceEl = $("csv-depth-slice");
    const slice = sliceEl ? Number(sliceEl.value) || 0 : 0;
    const sliceCount = getSliceCount();
    const sliceActive = slice > 0 && sliceCount > 1;
    let fixedBounds = null;
    let cData = csvData;
    if (sliceActive) {
      const sd = slicePointsFor(slice, sliceCount, csvData.points || []);
      if (sd.points.length > 0) {
        fixedBounds = {
          xMin: csvData.xMin, xMax: csvData.xMax,
          yMin: csvData.yMin, yMax: csvData.yMax,
          zMin: csvData.zMin, zMax: csvData.zMax,
        };
        cData = { ...csvData, points: sd.points, pointCount: sd.points.length };
      }
    }

    // 3) Legacy yapı tahminleri
    let structures = null;
    {
      try {
        const surface = await buildFromCsv(state.csvContent, state.csvFileName, {
          viewMode: selectedShotType(),
          mapSizeM: poolSizeM,
          // Yüzey ızgarası da aynı birimi okur (dilim raporuyla ayrışmasın).
          unit: state.csvData?.unit || undefined,
        });
        console.log(`[CSV] Surface oluşturuldu: gridW=${surface?.gridW}, gridH=${surface?.gridH}`);
        try {
          const scanResult = await deepStructureScan();
          if (scanResult?.structures) {
            structures = scanResult.structures;
            // These are inferred scene depths, not raw-coordinate slice detections.
            for (const records of Object.values(structures)) {
              if (Array.isArray(records)) records.forEach((record) => { record.depthDisplaySource = "scene"; });
            }
            console.log(`[CSV] Yapılar tespit edildi: ${(structures.chambers||[]).length} oda, ${(structures.tunnels||[]).length} tünel, ${(structures.metals||[]).length} metal`);
          }
        } catch (e2) {
          console.warn(`[CSV] deep_structure_scan hatası (atlanıyor):`, e2.message || e2);
        }
      } catch (e) {
        console.warn(`[CSV] buildFromCsv hatası (atlanıyor, overlay yine de oluşturulacak):`, e.message || e);
      }
    }
    const gridN = Number($("csv-grid-res")?.value) || 32;
    const detThr = getDetectionThresholds();
    const overlay = addCsvOverlayToScene(cData, {
      sigma,
      manualLow,
      manualHigh,
      poolSizeM,
      pointSize,
      gridN,
      autoBox,
      structures,
      undergroundOnly: sliceActive ? true : undergroundOnly,
      fixedBounds,
      bounds: fixedBounds,
      slice: sliceActive ? slice : 0,
      sliceCount: sliceActive ? sliceCount : 1,
      fitFactor,
      autoBox,
      threshold: detThr.threshold,
      minStrength: detThr.minStrength,
      structureFilter: state.csvScanFilter,
      // Hızlı eşik denemesinde yeni bulunanlar 3B'de de işaretlenir (★/altın).
      newMarks: newMarksFromReport(state.csvSliceReport, _csvNewKeys),
    });

    console.log("[CSV] Overlay oluşturuldu:", !!overlay, "scene children:", state.scene?.children?.length);
    if (!overlay) {
      setStatus("Overlay oluşturulamadı");
      return;
    }
    // Yapıları state'e kaydet — heatmap sembolleri için
    // deepStructureScan başarısız olursa overlay içinden Heatmap grid'den tespit et
    if (!structures && overlay) {
      try {
        const hm = overlay.children.find(c => c.name === 'magneticHeatmap');
        const gd = hm?.userData?.gridData;
        if (gd) {
          const detThr = getDetectionThresholds();
          const mGrid = gd.mGrid;
          let mMin = Infinity, mMax = -Infinity;
          for (let i = 0; i < mGrid.length; i++) {
            if (mGrid[i] < mMin) mMin = mGrid[i];
            if (mGrid[i] > mMax) mMax = mGrid[i];
          }
          const mMid = (mMax + mMin) / 2;
          const mHalf = Math.max(Math.abs(mMax - mMid), Math.abs(mMid - mMin), 1);
          const mStats = { mean: mMid, stddev: mHalf / 2, min: mMin, max: mMax, median: mMid };
          structures = detectStructuresFromTerrain(
            gd.yGrid, gd.mGrid, gd.counts, gd.gridRes, poolSizeM, mStats,
            { threshold: detThr.threshold, minStrength: detThr.minStrength, bounds: gd.gBounds || null }
          );
          console.log(`[CSV] Heatmap grid'den yapı tespiti: ${(structures.chambers||[]).length} oda, ${(structures.tunnels||[]).length} tünel, ${(structures.metals||[]).length} metal`);
        }
      } catch (e) {
        console.warn('[CSV] Heatmap grid yapı tespiti hatası:', e);
      }
    }
    state.csvStructures = structures;

    // Heatmap'i yapı sembolleriyle yeniden çiz
    if (structures && state.csvData) {
      const sd = slicePointsFor(sliceActive ? slice : 0, sliceActive ? sliceCount : 1);
      const b = { xMin: state.csvData.xMin, xMax: state.csvData.xMax, yMin: state.csvData.yMin, yMax: state.csvData.yMax };
      _heatmap(
        { ...state.csvData, points: sd.points, pointCount: sd.points.length },
        { bounds: b, slice: sliceActive ? slice : 0, sliceCount: sliceActive ? sliceCount : 1, undergroundOnly: true, structures, structureFilter: state.csvScanFilter, highlight: state.csvHighlightDet || null }
      );
    }

    // Heatmap pick'i yapılarla yeniden bağla
    if (state.csvData) _bindHeatmapPick(state.csvData);

    // 4) Kamerayı yan açıdan ayarla (hacme göre)
    if (state.camera && state.controls) {
      const boxH = autoBox ? autoBox.h : poolSizeM;
      const boxW = autoBox ? autoBox.w : poolSizeM;
      const dist = Math.max(40, (autoBox ? Math.max(autoBox.w, autoBox.h, autoBox.d) : poolSizeM) * 2.7);
      state.camera.position.set(dist * 0.6, dist * 0.3, dist * 0.5);
      state.controls.target.set(0, boxH / 2, 0);
      state.controls.update();
      console.log("[CSV] Kamera ayarlandı, pozisyon:", state.camera.position.toArray());
    }

    if (!quiet) renderCsvPanel();
    runSliceAnalysis();
    if (!quiet) setStatus(t("csv.built") || "3D hazır — " + csvData.pointCount + " nokta");
    console.log("[CSV] Tamamlandı!");
  } catch (e) {
    console.error("CSV 3D hatası:", e);
    setStatus(t("csv.buildError") || "Hata: " + e.message);    } finally {
    if (!quiet) {
      const b = $("btn-csv-build");
      if (b) { b.disabled = false; console.log('[CSV-BUILD] FINALLY buildBtn disabled=false'); }
    }
  }
}

function setStatus(msg) {
  const el = $("status");
  if (el) el.textContent = msg;
}

// ──────────────────────────────────────────────────────────
// ELIC referans doğrulama (Aşama 2) — ELIC küre CSV'si yapı ÇİZMEZ;
// VOTEX'in kendi Aşama-1 tespitlerinin konumlarını bağımsız doğrular.
// ──────────────────────────────────────────────────────────


/**
 * Multi-CSV dosya listesini render et.
 * #multi-csv-list container'ını günceller.
 */
function renderMultiCsvList() {
  const datasets = getDatasets();
  const container = $("multi-csv-list");
  const itemsEl = $("multi-csv-items");
  const countEl = $("multi-csv-count");
  if (!container || !itemsEl) return;

  if (datasets.length === 0) {
    container.style.display = "none";
    // Stale düğüm bırakma: clear-all sonrası gizli .multi-csv-item'lar DOM'da
    // kalırsa liste-bağımlı kontroller (ve otomatik testler) eski listeyi
    // görür; sayacı da sıfırla.
    itemsEl.innerHTML = "";
    if (countEl) countEl.textContent = "0 dosya";
    return;
  }

  container.style.display = "";
  if (countEl) countEl.textContent = `${datasets.length} dosya · ${datasets.reduce((s, d) => s + d.pointCount, 0).toLocaleString()} nkt`;

  const selectedId = state.multiCsv?.selectedId;
  itemsEl.innerHTML = datasets.map(ds => {
    const isSelected = ds.id === selectedId;
    const isActive = state.csvFileName === ds.fileName;
    return `<div class="multi-csv-item" style="display:flex;align-items:center;gap:0.3rem;padding:0.2rem 0.3rem;margin-bottom:0.15rem;border-radius:3px;cursor:pointer;font-size:0.6rem;background:${isActive ? 'rgba(62,220,140,0.1)' : 'transparent'};border-left:2px solid ${ds.color};" data-ds-id="${ds.id}">
      <span style="width:8px;height:8px;border-radius:50%;background:${ds.color};flex-shrink:0;"></span>
      <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:${isActive ? '#fff' : 'var(--muted)'};">${esc(ds.name)}</span>
      <span style="color:${ds.color};font-size:0.55rem;flex-shrink:0;">${ds.pointCount.toLocaleString()}</span>
      <button class="multi-csv-vis" data-ds-id="${ds.id}" style="background:none;border:none;cursor:pointer;font-size:0.55rem;padding:0 0.15rem;color:${ds.visible ? ds.color : '#555'};">${ds.visible ? '👁' : '👁‍🗨'}</button>
      <button class="multi-csv-del" data-ds-id="${ds.id}" style="background:none;border:none;cursor:pointer;font-size:0.55rem;padding:0 0.15rem;color:#e85858;">✕</button>
    </div>`;
  }).join("");

  // Event listeners
  itemsEl.querySelectorAll(".multi-csv-item").forEach(el => {
    el.addEventListener("click", (e) => {
      if (e.target.closest(".multi-csv-vis") || e.target.closest(".multi-csv-del")) return;        const id = el.dataset.dsId;
        const ds = datasets.find(d => d.id === id);
        if (ds) {
          selectDataset(id);
          state.csvData = ds.csvData;
          state.csvContent = ds.csvContent;
          state.csvFileName = ds.fileName;
          try {
            _heatmap(ds.csvData, {});
            _bindHeatmapPick(ds.csvData);
          } catch (err) {}
          renderCsvPanel();
          renderMultiCsvList();
          runSliceAnalysis();
          void autoAnalyzeCsv();
          setStatus(`Seçildi: ${ds.name} (${ds.pointCount} nokta)`);
        }
    });
  });
  itemsEl.querySelectorAll(".multi-csv-vis").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.dsId;
      const ds = datasets.find(d => d.id === id);
      if (ds) {
        setDatasetVisible(id, !ds.visible);
        renderMultiCsvList();
      }
    });
  });
  itemsEl.querySelectorAll(".multi-csv-del").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.dsId;
      removeDataset(id);
      const remaining = getDatasets();
      if (remaining.length > 0) {
        const last = remaining[remaining.length - 1];
        state.csvData = last.csvData;
        state.csvContent = last.csvContent;
        state.csvFileName = last.fileName;
        refreshCsvUnitState(last.csvData);
        try {
          _heatmap(last.csvData, {});
          _bindHeatmapPick(last.csvData);
        } catch (err) {}
      } else {
        state.csvData = null;
        state.csvContent = null;
        state.csvFileName = null;
      }
      renderCsvPanel();
      renderMultiCsvList();
      runSliceAnalysis();
    });
  });
}

let _cleanupPick = null;

/**
 * CSV yapı bilgi paneli — 2D heatmap sembolü veya 3D yapı kutusu tıklamasıyla açılır.
 * Panel ilk kullanımda oluşturulur (DTA paneliyle çakışmasın diye sol altta).
 */
function getCsvStructInfoPanel() {
  let el = document.getElementById('csv-struct-info');
  if (!el) {
    el = document.createElement('div');
    el.id = 'csv-struct-info';
    el.className = 'struct-info-panel';
    el.style.cssText = 'position:fixed;bottom:16px;left:16px;z-index:998;min-width:280px;max-width:360px;display:none;';
    document.body.appendChild(el);
  }
  return el;
}

/**
 * Yapının PLAN noktası (CSV koordinat uzayı): tünelde kenar ortası, diğerlerinde
 * merkez. Sayı UYDURULMAZ: alan yoksa `Number(undefined)||0` yerine `null`
 * döner — merkezi (0,0) sanıp "hedef orijinde" demek yanlış iddia olurdu.
 */
function structPlanPoint(type, d) {
  const key = String(type || '').toLowerCase();
  const val = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  if (key === 'tünel') {
    const x0 = val(d?.x0), x1 = val(d?.x1), y0 = val(d?.y0), y1 = val(d?.y1);
    if (x0 === null || x1 === null || y0 === null || y1 === null) return null;
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  }
  const x = val(d?.cx), y = val(d?.cy);
  return x === null || y === null ? null : { x, y };
}

export function renderCsvStructInfo(hit) {
  const panel = getCsvStructInfoPanel();
  if (!hit) {
    panel.style.display = 'none';
    // Vurguyu temizle
    state.csvHighlightDet = null;
    if (state.csvData) {
      const sd = slicePointsFor(Number($("csv-depth-slice")?.value) || 0);
      const b = { xMin: state.csvData.xMin, xMax: state.csvData.xMax, yMin: state.csvData.yMin, yMax: state.csvData.yMax };
      _heatmap(
        { ...state.csvData, points: sd.points, pointCount: sd.points.length },
        { bounds: b, slice: Number($("csv-depth-slice")?.value) || 0, sliceCount: getSliceCount(), undergroundOnly: true, structures: state.csvStructures, structureFilter: state.csvScanFilter, highlight: null }
      );
    }
    return;
  }
  const { type, data: d, dist } = hit;
  // MENZİL + YÖN: tarama orijini → seçili yapı. Karar TEK yerde
  // (`hybrid/targetRange`): iki nokta aynı çerçevede ve birim kanıtlıysa metre,
  // değilse "birim" yazılır (uydurma metre yok). Panel kendi `hypot`/`atan2`'sini
  // bu satır için YAZMAZ.
  const planPoint = structPlanPoint(type, d);
  const rangeUnit = suggestCsvUnit(state.csvData || {}).unit;
  const planRange = planPoint
    ? targetRange({ from: { x: 0, y: 0 }, to: planPoint, unit: rangeUnit })
    : null;
  const depthContext = d.depthDisplaySource === "scene" ? {} : state.csvData;
  const num = d._num || '';
  const typeKey = String(type || '').toLowerCase();
  const topForVolume = Number(d.topFromSurfaceM ?? d.top_from_surface_m);
  const bottomForVolume = Number(d.bottomFromSurfaceM ?? d.bottom_from_surface_m);
  const heightForVolume = typeKey === 'oda'
    ? Math.max((Number.isFinite(topForVolume) && Number.isFinite(bottomForVolume) ? bottomForVolume - topForVolume : 0) || 0.2, 0.2)
    : typeKey === 'metal'
      ? Math.max(Number(d.heightM ?? d.height_m ?? d.plumeHeightM ?? d.plume_height_m) || (Number(d.widthM ?? d.width_m) || 1) * 0.5, 0.2)
      : Math.max(Number(d.heightM ?? d.height_m) || 1.5, 0.2);
  const volumeRecord = typeKey === 'tünel'
    ? { ...d, kind: 'tunnel' }
    : typeKey === 'metal'
      ? { ...d, kind: 'metal', shapeType: 'rectangle', lengthM: Number(d.lengthM ?? d.length_m) || Number(d.widthM ?? d.width_m) }
      : { ...d, kind: 'room' };
  const overlayDims = state.csvOverlay?.userData?.anomalyStats?.dims || {};    const volume = volumeM3Of(volumeRecord, {
      mapWidthM: Number(overlayDims.w) || Number(state.csvOverlay?.userData?.anomalyStats?.poolSizeM) || 30,
      mapDepthM: Number(overlayDims.d) || Number(state.csvOverlay?.userData?.anomalyStats?.poolSizeM) || 30,
      height: heightForVolume,
      tunnelProfile: 'cylinder',
    });
  let rows = '';
  if (type === 'oda') {
    const top = Number(d.topFromSurfaceM) || 0;
    const bot = Number(d.bottomFromSurfaceM) || (top + 2.5);
    const w = Number(d.widthM) || 0;
    const l = Number(d.lengthM) || w;
    const h = heightForVolume;
    const strength = d.strength != null ? d.strength.toFixed(3) : '—';
    rows = [
      `<div class="si-row"><span class="si-label">Konum (X,Z)</span><span class="si-value">${Number(d.cx||0).toFixed(1)} m, ${Number(d.cy||0).toFixed(1)} m</span></div>`,
      `<div class="si-row"><span class="si-label">Derinlik</span><span class="si-value">${formatDepthUnit(top, depthContext)} – ${formatDepthUnit(bot, depthContext)}</span></div>`,
      `<div class="si-row"><span class="si-label">Boyut</span><span class="si-value">${w.toFixed(1)} × ${l.toFixed(1)} m</span></div>`,
      `<div class="si-row"><span class="si-label">Yükseklik</span><span class="si-value">${h.toFixed(1)} m</span></div>`,
      `<div class="si-row"><span class="si-label">Hacim</span><span class="si-value">${formatVolumeM3(volume)}</span></div>`,
      `<div class="si-row"><span class="si-label">Manyetik güç</span><span class="si-value" style="color:#7eb6ff">${strength}</span></div>`,
    ].join('');
  } else if (type === 'tünel') {
    const x0 = Number(d.x0)||0, z0 = Number(d.y0)||0;
    const x1 = Number(d.x1)||0, z1 = Number(d.y1)||0;
    const len = volumeM3Of(volumeRecord, {
      mapWidthM: Number(overlayDims.w) || 30,
      mapDepthM: Number(overlayDims.d) || 30,
      height: heightForVolume,
      tunnelProfile: 'cylinder',
    }) > 0 ? Math.hypot(x1-x0, z1-z0) : 0;
    const depth = Number(d.floorFromSurfaceM) || 0;
    const w = Number(d.widthM) || 0;
    const strength = d.strength != null ? d.strength.toFixed(3) : '—';
    rows = [
      `<div class="si-row"><span class="si-label">Başlangıç</span><span class="si-value">X:${x0.toFixed(1)} Z:${z0.toFixed(1)}</span></div>`,
      `<div class="si-row"><span class="si-label">Bitiş</span><span class="si-value">X:${x1.toFixed(1)} Z:${z1.toFixed(1)}</span></div>`,
      `<div class="si-row"><span class="si-label">Uzunluk</span><span class="si-value">${len.toFixed(1)} m</span></div>`,
      `<div class="si-row"><span class="si-label">Derinlik</span><span class="si-value">${formatDepthUnit(depth, depthContext)}</span></div>`,
      `<div class="si-row"><span class="si-label">Genişlik</span><span class="si-value">${w.toFixed(1)} m</span></div>`,
      `<div class="si-row"><span class="si-label">Hacim</span><span class="si-value">${formatVolumeM3(volume)}</span></div>`,
      `<div class="si-row"><span class="si-label">Manyetik güç</span><span class="si-value" style="color:#4ec0d4">${strength}</span></div>`,
    ].join('');
  } else if (type === 'metal') {
    const depth = Number(d.depthFromSurfaceM ?? d.depth_from_surface_m);
    const w = Number(d.widthM ?? d.width_m);
    const l = Number(d.lengthM ?? d.length_m) || w;
    const h = heightForVolume;
    const strength = d.strength != null ? d.strength.toFixed(3) : '—';
    const hasPlanMetric = Number.isFinite(w) && w > 0 && Number.isFinite(l) && l > 0;
    const hasDepthMetric = Number.isFinite(depth) && depth >= 0;
    rows = [
      `<div class="si-row"><span class="si-label">Konum (X,Z)</span><span class="si-value">${Number(d.cx||0).toFixed(1)}, ${Number(d.cy||0).toFixed(1)} (${d.coordinateSpace === "meters" ? "CSV metre" : "yerel koordinat"})</span></div>`,
      `<div class="si-row"><span class="si-label">Derinlik</span><span class="si-value">${formatDepthUnit(hasDepthMetric ? depth : null, depthContext)}</span></div>`,
      `<div class="si-row"><span class="si-label">Boyut</span><span class="si-value">${hasPlanMetric && Number.isFinite(h) ? `${w.toFixed(1)} × ${l.toFixed(1)} × ${h.toFixed(1)} m` : "Şematik / ölçülmemiş"}</span></div>`,
      ...(hasPlanMetric && hasDepthMetric ? [`<div class="si-row"><span class="si-label">Hacim</span><span class="si-value">${formatVolumeM3(volume)}</span></div>`] : []),
      `<div class="si-row"><span class="si-label">Manyetik güç</span><span class="si-value" style="color:#ff6a4a">${strength}</span></div>`,
    ].join('');
  }
  const badgeCls = type === 'oda' ? 'oda' : type === 'tünel' ? 'tunel' : 'metal';
  const label = type.charAt(0).toUpperCase() + type.slice(1);

  // ── Yakın yapılar listesi ──
  let nearbyHtml = '';
  const structs = state.csvStructures;
  if (structs) {
    // Seçili yapının merkez koordinatını al
    let myX = 0, myZ = 0;
    if (type === 'oda' || type === 'metal') {
      myX = Number(d.cx) || 0; myZ = Number(d.cy) || 0;
    } else if (type === 'tünel') {
      myX = ((Number(d.x0)||0) + (Number(d.x1)||0)) / 2;
      myZ = ((Number(d.y0)||0) + (Number(d.y1)||0)) / 2;
    }
    const allStructs = [];
    (structs.chambers || []).forEach((s, i) => {
      allStructs.push({ kind: 'Oda', num: i + 1, x: Number(s.cx)||0, z: Number(s.cy)||0, strength: s.strength });
    });
    (structs.tunnels || []).forEach((s, i) => {
      allStructs.push({ kind: 'Tünel', num: allStructs.length + 1, x: ((Number(s.x0)||0)+(Number(s.x1)||0))/2, z: ((Number(s.y0)||0)+(Number(s.y1)||0))/2, strength: s.strength });
    });
    (structs.metals || []).forEach((s, i) => {
      allStructs.push({ kind: 'Metal', num: allStructs.length + 1, x: Number(s.cx)||0, z: Number(s.cy)||0, strength: s.strength });
    });
    const nearby = allStructs
      .map(s => ({ ...s, dist: Math.hypot(s.x - myX, s.z - myZ) }))
      .filter(s => s.dist > 0.05)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 3);
    if (nearby.length > 0) {
      const colorMap = { 'Oda': '#7eb6ff', 'Tünel': '#4ec0d4', 'Metal': '#ff6a4a' };
      nearbyHtml = `<div class="si-nearby">Yakın: ${nearby.map(s =>
        `<span style="color:${colorMap[s.kind]||'#aaa'}">${s.kind} #${s.num}</span> (${s.dist.toFixed(1)} m)`
      ).join(' · ')}</div>`;
    }
  }

  panel.innerHTML = [
    `<div class="si-header">`,
      `<span class="si-badge ${badgeCls}">${label}${num ? ' ' + num : ''}</span>`,
      `<span class="si-title">${label} Detayı</span>`,
      `<button class="si-close" id="si-close-btn">✕</button>`,
    `</div>`,
    rows,
    dist != null ? `<div class="si-nearby">Tıklama mesafesi: ${dist.toFixed(1)} m</div>` : '',
    planRange?.text ? `<div class="si-nearby">Tarama orijinine göre: ${planRange.text}</div>` : '',
    nearbyHtml,
  ].join('');
  panel.style.display = '';

  // ── 2D heatmap senkronizasyonu: tıklanan yapıyı haritada vurgula ──
  if (state.csvData && state.csvStructures) {
    const kindMap = { oda: 'chamber', tunel: 'tunnel', metal: 'metal' };
    const structKind = kindMap[type];
    if (structKind && num) {
      state.csvHighlightDet = { type: structKind, idx: (Number(num) || 1) - 1 };
      const sd = slicePointsFor(Number($("csv-depth-slice")?.value) || 0);
      const b = { xMin: state.csvData.xMin, xMax: state.csvData.xMax, yMin: state.csvData.yMin, yMax: state.csvData.yMax };
      _heatmap(
        { ...state.csvData, points: sd.points, pointCount: sd.points.length },
        { bounds: b, slice: Number($("csv-depth-slice")?.value) || 0, sliceCount: getSliceCount(), undergroundOnly: true, structures: state.csvStructures, structureFilter: state.csvScanFilter, highlight: state.csvHighlightDet }
      );
    }
  }

  document.getElementById('si-close-btn')?.addEventListener('click', () => {
    panel.style.display = 'none';
    state.csvHighlightDet = null;
    if (state.csvData) {
      const sd = slicePointsFor(Number($("csv-depth-slice")?.value) || 0);
      const b = { xMin: state.csvData.xMin, xMax: state.csvData.xMax, yMin: state.csvData.yMin, yMax: state.csvData.yMax };
      _heatmap(
        { ...state.csvData, points: sd.points, pointCount: sd.points.length },
        { bounds: b, slice: Number($("csv-depth-slice")?.value) || 0, sliceCount: getSliceCount(), undergroundOnly: true, structures: state.csvStructures, structureFilter: state.csvScanFilter, highlight: null }
      );
    }
  });
}

function _bindHeatmapPick(csvData) {
  if (_cleanupPick) { _cleanupPick(); _cleanupPick = null; }
  if (!csvData?.points?.length) return;
  const canvas = document.getElementById('csv-heatmap-canvas');
  const tooltip = document.getElementById('csv-heatmap-tooltip');
  if (!canvas || !tooltip) return;

  const bounds = {
    xMin: csvData.xMin,
    xMax: csvData.xMax,
    yMin: csvData.yMin,
    yMax: csvData.yMax,
  };
  const gridW = Math.min(128, Math.max(32, Math.ceil(Math.sqrt(csvData.points.length) / 2)));
  // normParams: piksel→metre dönüşümü için overlay'den al
  const overlay = state.csvOverlay;
  const normParams = overlay?.userData?.normCenter
    ? { scale: overlay.userData.anomalyStats?.scale || null, center: overlay.userData.normCenter }
    : null;
  _cleanupPick = bindHeatmapPick(canvas, csvData.points, bounds, tooltip, {
    gridW, gridH: gridW,
    // Yakınlaştırma penceresi: ipucu ekrandaki hücreyi okur, ızgaranın
    // köşesini değil (tek kaynak: heatmapZoom).
    view: heatmapViewFractions(resolveHeatmapView(bounds, getHeatmapZoom()), bounds),
    structures: state.csvStructures || null,
    structureFilter: state.csvScanFilter || null,
    onStructureClick: renderCsvStructInfo,
    normParams,
  });
}

// ── Isı haritası yakınlaştırması (büyütme/küçültme) ──

/** Ekrandaki ölçek etiketi + düğme sınırları (tek yerden yazılır). */
function updateHeatmapZoomLabel() {
  const { zoom } = getHeatmapZoom();
  const label = $("csv-zoom-label");
  if (label) label.textContent = formatHeatmapZoom(zoom);
  const out = $("csv-zoom-out");
  if (out) out.disabled = zoom <= HEATMAP_ZOOM_MIN;
  const into = $("csv-zoom-in");
  if (into) into.disabled = zoom >= HEATMAP_ZOOM_MAX;
}

/**
 * Yakınlaştırma değişti: haritayı SON girdiyle yeniden çiz ve ipucunu yeni
 * pencereye bağla. Ölçek yalnız GÖRÜNÜMÜ değiştirir — analiz, eşik, dilim ve
 * yapı listesi yeniden hesaplanmaz.
 */
function applyHeatmapZoom() {
  updateHeatmapZoomLabel();
  const last = _lastHeatmap;
  if (!last?.csvData) return;
  try {
    _heatmap(last.csvData, last.opts);
    _bindHeatmapPick(last.csvData);
  } catch (err) {
    console.warn("[CSV] Yakınlaştırma çizilemedi:", err?.message || err);
  }
}

/** Isı haritası yakınlaştırma olaylarını bağla (düğmeler + tekerlek). */
function bindCsvZoom() {
  const panel = $("csv-panel");
  if (!panel || panel.dataset.zoomBound === "1") return;
  panel.dataset.zoomBound = "1";

  $("csv-zoom-in")?.addEventListener("click", () => { zoomHeatmapStep(1); applyHeatmapZoom(); });
  $("csv-zoom-out")?.addEventListener("click", () => { zoomHeatmapStep(-1); applyHeatmapZoom(); });
  $("csv-zoom-reset")?.addEventListener("click", () => { resetHeatmapZoom(); applyHeatmapZoom(); });

  // Tekerlek: imlecin ALTINDAKİ nokta imlecin altında kalır (merkeze ışınlama yok).
  for (const id of ["csv-heatmap-canvas", "split-heatmap-canvas"]) {
    const canvas = document.getElementById(id);
    if (!canvas) continue;
    canvas.addEventListener("wheel", (e) => {
      const data = _lastHeatmap?.csvData;
      if (!data) return;
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const fx = rect.width ? (e.clientX - rect.left) / rect.width : 0.5;
      const fy = rect.height ? (e.clientY - rect.top) / rect.height : 0.5;
      const bounds = { xMin: data.xMin, xMax: data.xMax, yMin: data.yMin, yMax: data.yMax };
      const vf = heatmapViewFractions(resolveHeatmapView(bounds, getHeatmapZoom()), bounds);
      zoomHeatmapAt(
        { x: vf.x0 + fx * (vf.x1 - vf.x0), y: vf.y0 + fy * (vf.y1 - vf.y0) },
        e.deltaY < 0 ? 1 : -1
      );
      applyHeatmapZoom();
    }, { passive: false });
  }

  updateHeatmapZoomLabel();
}

// ── CSV filtre tercihlerini kaydet / yükle ──

let _csvPrefsLoaded = false;

/** Slider mevcut değerlerini AppSettings'e kaydet (debounce). */
let _persistTimer = null;
function persistCsvPrefs() {
  if (_persistTimer) clearTimeout(_persistTimer);
  _persistTimer = setTimeout(() => {
    setCsvFilterPrefs({
      poolSize: Number($("csv-pool-size")?.value) || 30,
      sigma: Number($("csv-sigma")?.value) || 2,
      fit: Number($("csv-fit")?.value) || 85,
      autoBox: !!$("csv-auto-box")?.checked,
      pointSize: Number($("csv-point-size")?.value) || 0.2,
      sliceCount: Number($("csv-slice-count")?.value) || 8,
      threshold: Number($("csv-threshold")?.value) || 0.9,
      minStrength: Number($("csv-min-strength")?.value) || 0.45,
      gridRes: Number($("csv-grid-res")?.value) || 32,
      undergroundOnly: $("csv-underground-filter")?.checked !== false,
    }).catch(e => console.warn('[CSV] Ayarlar kaydedilemedi:', e));
  }, 350);
}

/** AppSettings'ten CSV tercihlerini oku ve slider'lara uygula (bir kez). */
async function loadCsvPrefs() {
  if (_csvPrefsLoaded) return;
  _csvPrefsLoaded = true;
  try {
    const s = await getAppSettings();
    if (!s) return;
    const setSlider = (id, val, labelId, fmt) => {
      const el = $(id);
      if (el && val != null) { el.value = val; }
      if (labelId && el) {
        const lbl = $(labelId);
        if (lbl) lbl.textContent = fmt ? fmt(el.value) : el.value;
      }
    };
    setSlider("csv-pool-size", s.csvPoolSize ?? s.csv_pool_size, "csv-pool-size-label", v => v + ' m');
    setSlider("csv-sigma", s.csvSigma ?? s.csv_sigma, "csv-sigma-label", v => Number(v).toFixed(1));
    setSlider("csv-fit", s.csvFit ?? s.csv_fit, "csv-fit-label", v => v + '%');
    setSlider("csv-point-size", s.csvPointSize ?? s.csv_point_size, "csv-point-size-label", v => Number(v).toFixed(2));
    setSlider("csv-slice-count", s.csvSliceCount ?? s.csv_slice_count, "csv-slice-count-label", v => v);
    setSlider("csv-threshold", s.csvThreshold ?? s.csv_threshold, "csv-threshold-label", v => Number(v).toFixed(2));
    setSlider("csv-min-strength", s.csvMinStrength ?? s.csv_min_strength, "csv-min-strength-label", v => Number(v).toFixed(2));
    setSlider("csv-grid-res", s.csvGridRes ?? s.csv_grid_res, "csv-grid-res-label", v => v + '³');
    const autoBox = $("csv-auto-box");
    if (autoBox) autoBox.checked = !!(s.csvAutoBox ?? s.csv_auto_box);
    const ug = $("csv-underground-filter");
    if (ug) ug.checked = !!(s.csvUndergroundOnly ?? s.csv_underground_only ?? true);
    console.log('[CSV] Kayıtlı tercihler yüklendi');
  } catch (e) {
    console.warn('[CSV] Tercih yükleme hatası:', e);
  }
}

/**
 * Tüm CSV yapılarının sığıdığı bir kamera açısı hesapla ve flyTo ile oraya git.
 * Bounding box'ı XZ düzleminde (yatay) ve Y ekseninde (derinlik) hesaplar.
 */
function zoomToFitAll() {
  const structs = state.csvStructures;
  if (!structs) return;
  const allPts = [];
  (structs.chambers || []).forEach(ch => {
    if (ch.kind === 'cavity') return;
    const cx = Number(ch.cx) || 0;
    const cy = Number(ch.cy) || 0;
    const top = Number(ch.topFromSurfaceM) || 0.4;
    const bot = Number(ch.bottomFromSurfaceM) || (top + 2.5);
    const w = Number(ch.widthM) || 2;
    const l = Number(ch.lengthM) || 2;
    allPts.push(
      { x: cx - w / 2, y: -bot, z: cy - l / 2 },
      { x: cx + w / 2, y: -top, z: cy + l / 2 },
    );
  });
  (structs.tunnels || []).forEach(t => {
    const x0 = Number(t.x0) || 0, z0 = Number(t.y0) || 0;
    const x1 = Number(t.x1) || 0, z1 = Number(t.y1) || 0;
    const depth = Number(t.floorFromSurfaceM) || 2;
    const w = Number(t.widthM) || 1.2;
    allPts.push(
      { x: Math.min(x0, x1) - w / 2, y: -depth - 0.5, z: Math.min(z0, z1) - w / 2 },
      { x: Math.max(x0, x1) + w / 2, y: -depth + 0.5, z: Math.max(z0, z1) + w / 2 },
    );
  });
  (structs.metals || []).forEach(m => {
    const cx = Number(m.cx) || 0;
    const cy = Number(m.cy) || 0;
    const depth = Number(m.depthFromSurfaceM) || 1;
    const w = Number(m.widthM) || 1.2;
    allPts.push(
      { x: cx - w / 2, y: -depth - 0.3, z: cy - w / 2 },
      { x: cx + w / 2, y: -depth + 0.3, z: cy + w / 2 },
    );
  });
  if (allPts.length === 0) return;

  // Bounding box hesapla
  let xMin = Infinity, xMax = -Infinity;
  let yMin = Infinity, yMax = -Infinity;
  let zMin = Infinity, zMax = -Infinity;
  for (const p of allPts) {
    if (p.x < xMin) xMin = p.x; if (p.x > xMax) xMax = p.x;
    if (p.y < yMin) yMin = p.y; if (p.y > yMax) yMax = p.y;
    if (p.z < zMin) zMin = p.z; if (p.z > zMax) zMax = p.z;
  }

  // Merkez ve yarıçap
  const cx = (xMin + xMax) / 2;
  const cy = (yMin + yMax) / 2;
  const cz = (zMin + zMax) / 2;
  const dx = xMax - xMin;
  const dy = yMax - yMin;
  const dz = zMax - zMin;
  const radius = Math.max(dx, dy, dz, 2) * 0.7;

  const pos = new THREE.Vector3(cx, cy, cz);
  const nCh = (structs.chambers || []).length;
  const nTu = (structs.tunnels || []).length;
  const nMe = (structs.metals || []).length;
  flyCameraTo(pos, radius, `Tüm yapılar (${nCh} oda, ${nTu} tünel, ${nMe} metal)`,
    { duration: 700, distScale: 2.8, heightScale: 0.60 });
}

/**
 * CSV panel olaylarını bağla.
 */
export function bindCsvPanel() {
  const panel = $("csv-panel");
  if (!panel || panel.dataset.bound === "1") return;
  panel.dataset.bound = "1";

  // Multi-CSV modülünü başlat
  initMultiCsv();

  // Kayıtlı tercihleri slider'lara uygula (bir kez)
  loadCsvPrefs();

  // Sekmeyi sadeleştir: sonuç blokları üstte, ince ayarlar katlı.
  simplifyCsvLayout();

  // Her çubuğun HANGİ yüzeyi yenilediğini yaz (rozet): CSV katmanı ile HİBRİT
  // metraj çerçevesi aynı görsel dilde çizildiği için karışıyordu
  // (reports/csv-kalibrasyon.md §4.1). Eşleme/metin tek kaynak: csvSurfaceBadges.
  applyCsvSurfaceBadges();

  // Isı haritası yakınlaştırması: büyütme/küçültme düğmeleri + tekerlek.
  bindCsvZoom();

  // ── Toplu Yükle butonu (CSV/DAT/TSV/Excel) — akış `loadDataFiles`tir ──
  const multiPickBtn = $("btn-csv-pick-multi");
  if (multiPickBtn) {
    multiPickBtn.addEventListener("click", () => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".csv,.dat,.txt,.tsv,.xlsx,.xls";
      input.multiple = true;
      input.onchange = async () => {
        if (!input.files?.length) return;
        await loadDataFiles(Array.from(input.files));
      };
      input.click();
    });
  }

  // ── Birleştir / Ayrı / Temizle butonları ──
  $("btn-csv-merge-overlay")?.addEventListener("click", () => {
    setMergeMode("overlay");
    const merged = getMergedData();
    if (merged) {
      state.csvData = merged;
      state.csvContent = merged.points.map(p => `${p.x},${p.y},${p.z},${p.magnetic}`).join('\n');
      try {
        _heatmap(merged, {});
        _bindHeatmapPick(merged);
      } catch (e) {}
      renderCsvPanel();
      renderMultiCsvList();
      runSliceAnalysis();
      void autoAnalyzeCsv();
      setStatus(`Birleştirildi: ${merged.pointCount} toplam nokta`);
    }
  });
  $("btn-csv-merge-separate")?.addEventListener("click", () => {
    setMergeMode("separate");
    renderMultiCsvList();
    setStatus("Ayrı mod: her dosya ayrı işleniyor");
  });
  $("btn-csv-clear-all")?.addEventListener("click", () => {
    clearAll();
    state.csvData = null;
    state.csvContent = null;
    state.csvFileName = null;
    renderCsvPanel();
    renderMultiCsvList();
    setStatus("Tüm CSV dosyaları temizlendi");
  });

  // ── Drop zone: çoklu dosya desteği ──
  const dropzone = $("csv-dropzone");
  if (dropzone) {
    dropzone.addEventListener("dragover", (e) => { e.preventDefault(); dropzone.classList.add("dragover"); });
    dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
    dropzone.addEventListener("drop", async (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
      const files = e.dataTransfer?.files;
      if (!files?.length) return;
      // Tek dosya da çoklu dosya da aynı akıştan geçer — tek dosyada dosya
      // diyalogu açmak (eski davranış) bırakılan dosyayı yok sayıyordu.
      await loadDataFiles(Array.from(files));
    });
  }

  console.log('[CSV-BIND] bindCsvPanel called, panel=', !!panel, 'bound=', panel.dataset.bound);
  const pickBtn = $("btn-csv-pick");
  const buildBtnEl = $("btn-csv-build");
  const toggleBtnEl = $("btn-csv-toggle");
  console.log('[CSV-BIND] pickBtn=', !!pickBtn, 'buildBtn=', !!buildBtnEl, 'toggleBtn=', !!toggleBtnEl);
  console.log('[CSV-BIND] pickBtn.disabled=', pickBtn?.disabled, 'buildBtn.disabled=', buildBtnEl?.disabled, 'toggleBtn.disabled=', toggleBtnEl?.disabled);
  pickBtn?.addEventListener("click", () => { console.log('[CSV-BTN] pickBtn CLICKED'); pickCsv(); });
  buildBtnEl?.addEventListener("click", () => { console.log('[CSV-BTN] buildBtn CLICKED, csvContent=', !!state.csvContent); build3dFromCsv(); });

  bindLegacyDikPanel();
  // Cihaz bağlantısı kutusu (BLE/COM) main.js'te bağlanır: kutu artık
  // `device-fold` içinde ve iki programda da görünür — bağlama modüle bağlı olamaz.

  // Sigma slider label + 3D overlay otomatik yeniden oluşturma
  const sigmaSlider = $("csv-sigma");
  const sigmaLabel = $("csv-sigma-label");
  let _sigmaRebuildTimer = null;
  const SIGMA_MIN = 1;
  const SIGMA_MAX = 4;
  function clampSigma(v) {
    return Math.max(SIGMA_MIN, Math.min(SIGMA_MAX, v));
  }
  function getSigma() {
    return clampSigma(Number(sigmaSlider?.value) || 2);
  }
  if (sigmaSlider && sigmaLabel) {
    sigmaSlider.addEventListener("input", () => {
      const raw = Number(sigmaSlider.value) || 2;
      const val = clampSigma(raw);
      if (val !== raw) sigmaSlider.value = val;
      sigmaLabel.textContent = val.toFixed(1);
      // Dış sınırdayken renkli uyarı
      sigmaLabel.style.color = (val <= SIGMA_MIN || val >= SIGMA_MAX) ? '#e8a858' : '';
      if (state.csvData) {
        _heatmap(state.csvData, { sigma: val, structures: state.csvStructures, structureFilter: state.csvScanFilter, highlight: state.csvHighlightDet || null });
      }
      // 3D overlay varsa debounce ile yeniden oluştur
      if (state.csvData && state.csvOverlay) {
        if (_sigmaRebuildTimer) clearTimeout(_sigmaRebuildTimer);
        _sigmaRebuildTimer = setTimeout(() => {
          build3dFromCsv(true);
        }, 400);
      }
    });
  }

  // Havuz boyutu slider — label güncelle + 3D overlay'ı otomatik yeniden oluştur
  const poolSlider = $("csv-pool-size");
  const poolLabel = $("csv-pool-size-label");
  let _poolRebuildTimer = null;
  if (poolSlider && poolLabel) {
    poolSlider.addEventListener("input", () => {
      poolLabel.textContent = poolSlider.value + " m";
      // Overlay varsa debounce ile otomatik yeniden oluştur
      if (state.csvData && state.csvOverlay) {
        if (_poolRebuildTimer) clearTimeout(_poolRebuildTimer);
        _poolRebuildTimer = setTimeout(() => {
          build3dFromCsv(true);
        }, 300);
      }
    });
  }

  // Koordinat birimi — operatör onayı TEK yeniden ayrıştırma yolundan geçer
  // (nokta/sınır ölçeği sunucuda uygulanır; ikinci çarpım yazılmaz).
  const unitSelect = $("csv-unit");
  if (unitSelect) {
    unitSelect.addEventListener("change", () => {
      void reparseWithUnit(unitSelect.value);
    });
  }

  // Yeraltı filtresi — heatmap + 3D overlay otomatik yeniden oluştur
  const ufBox = $("csv-underground-filter");
  let _ufRebuildTimer = null;
  if (ufBox) {
    ufBox.addEventListener("change", () => {
      const on = ufBox.checked;
      if (state.csvData) _heatmap(state.csvData, { undergroundOnly: on, structures: state.csvStructures, structureFilter: state.csvScanFilter, highlight: state.csvHighlightDet || null });
      if (state.csvData && state.csvOverlay) {
        if (_ufRebuildTimer) clearTimeout(_ufRebuildTimer);
        _ufRebuildTimer = setTimeout(() => build3dFromCsv(true), 300);
      }
    });
  }

  // Derinlik dilimi slider — 2D heatmap'ı anında, 3D overlay'ı debounce ile güncelle
  const sliceSlider = $("csv-depth-slice");
  const sliceLabel = $("csv-depth-slice-label");
  let _sliceRebuildTimer = null;
  function refreshSliceView() {
    const v = Number(sliceSlider?.value) || 0;
    const total = getSliceCount();
    if (!state.csvData) return;
    const sd = slicePointsFor(v, total);
    const labelText = v === 0
      ? "Tümü"
      : `${v}/${total} (${fmtSlice(sd.yMin)}..${fmtSlice(sd.yMax)})`;
    if (sliceLabel) sliceLabel.textContent = labelText;
    const playButton = $("csv-depth-play");
    if (playButton) playButton.disabled = !state.csvData || !sliceSlider || Number(sliceSlider.max) <= 0;
    const bounds = {
      xMin: state.csvData.xMin,
      xMax: state.csvData.xMax,
      yMin: state.csvData.yMin,
      yMax: state.csvData.yMax,
    };
    _heatmap(
      { ...state.csvData, points: sd.points, pointCount: sd.points.length },
      { bounds, slice: v, sliceCount: total, undergroundOnly: true, structures: state.csvStructures, structureFilter: state.csvScanFilter, highlight: state.csvHighlightDet || null }
    );
  }
  if (sliceSlider && sliceLabel) {
    sliceSlider.addEventListener("input", () => {
      refreshSliceView();
      if (state.csvOverlay) {
        if (_sliceRebuildTimer) clearTimeout(_sliceRebuildTimer);
        _sliceRebuildTimer = setTimeout(() => build3dFromCsv(true), 350);
      }
    });
  }

  // Dilim gösterimi radyosu (operatör isteği): "Tüm dilimler" ↔ "Tek dilim".
  // Seçim kaydırıcıya yazılır; 3B + ısı haritası aynı yoldan yenilenir.
  for (const [id, mode] of [["csv-slice-mode-all", "all"], ["csv-slice-mode-one", "one"]]) {
    const radio = $(id);
    if (!radio) continue;
    radio.addEventListener("change", () => {
      applySliceMode(mode);
      refreshSliceView();
      if (state.csvOverlay) {
        if (_sliceRebuildTimer) clearTimeout(_sliceRebuildTimer);
        _sliceRebuildTimer = setTimeout(() => build3dFromCsv(true), 250);
      }
    });
  }

  // Dilim sayısı — 4..16; aktif dilimi kenetler, rapor + heatmap + 3D günceller
  const scSlider = $("csv-slice-count");
  const scLabel = $("csv-slice-count-label");
  let _scRebuildTimer = null;
  if (scSlider && scLabel) {
    scSlider.addEventListener("input", () => {
      const sc = getSliceCount();
      if (scLabel) scLabel.textContent = String(sc);
      if (!state.csvData) return;
      // Aktif dilim yeni üst sınırı aşarsa kenarına çek
      if (sliceSlider) {
        const v = Number(sliceSlider.value) || 0;
        if (v > sc) sliceSlider.value = String(sc);
        if (v > 0) {
          // Slider max yeni sayıya ayarlansın
          sliceSlider.max = String(sc);
          refreshSliceView();
        }
      }
      runSliceAnalysis();
      if (state.csvOverlay) {
        if (_scRebuildTimer) clearTimeout(_scRebuildTimer);
        _scRebuildTimer = setTimeout(() => build3dFromCsv(true), 350);
      }
    });
  }

  // Boşluk dilimi kartı (yatay x–z plan + fırça). Kartın kendi kuralları
  // `voidSliceView`/`voidSlices`te; panel yalnız bağlar.
  bindVoidSliceCard();

  // Tespit eşiği sliderları — rapor + 3D overlay canlı güncelle (debounce)
  let _thrTimer = null;
  function rebindThresholds() {
    const thrEl = $("csv-threshold");
    const msEl = $("csv-min-strength");
    const thrLabel = $("csv-threshold-label");
    const msLabel = $("csv-min-strength-label");
    if (thrLabel) thrLabel.textContent = (Number(thrEl?.value) || 0.9).toFixed(2);
    if (msLabel) msLabel.textContent = (Number(msEl?.value) || 0.45).toFixed(2);
    // Elle değişim → önceki hızlı deneme satırı ve "yeni" işaretleri geçersiz
    _csvTuneNote = "";
    _csvNewKeys = new Set();
    _csvNewCursor = 0;
    renderTuneNote();
    if (!state.csvData) return;
    runSliceAnalysis();
    if (state.csvOverlay) {
      if (_thrTimer) clearTimeout(_thrTimer);
      _thrTimer = setTimeout(() => build3dFromCsv(true), 350);
    }
  }
  const thrSlider = $("csv-threshold");
  if (thrSlider) {
    thrSlider.addEventListener("input", rebindThresholds);
  }
  const msSlider = $("csv-min-strength");
  if (msSlider) {
    msSlider.addEventListener("input", rebindThresholds);
  }

  // Sığdırma payı slider — 3D overlay'ı otomatik yeniden oluştur
  const fitSlider = $("csv-fit");
  const fitLabel = $("csv-fit-label");
  let _fitRebuildTimer = null;
  if (fitSlider && fitLabel) {
    fitSlider.addEventListener("input", () => {
      fitLabel.textContent = fitSlider.value + "%";
      if (state.csvData && state.csvOverlay) {
        if (_fitRebuildTimer) clearTimeout(_fitRebuildTimer);
        _fitRebuildTimer = setTimeout(() => build3dFromCsv(true), 300);
      }
    });
  }

  // Otomatik sığdırma onay kutusu — 3D overlay'ı yeniden oluştur
  const autoBoxEl = $("csv-auto-box");
  let _autoBoxRebuildTimer = null;
  if (autoBoxEl) {
    autoBoxEl.addEventListener("change", () => {
      if (state.csvData && state.csvOverlay) {
        if (_autoBoxRebuildTimer) clearTimeout(_autoBoxRebuildTimer);
        _autoBoxRebuildTimer = setTimeout(() => build3dFromCsv(true), 300);
      }
    });
  }

  // Nokta boyutu slider — live update (sadece material size, rebuild yok)
  const ptSizeSlider = $("csv-point-size");
  const ptSizeLabel = $("csv-point-size-label");
  if (ptSizeSlider && ptSizeLabel) {
    ptSizeSlider.addEventListener("input", () => {
      const val = Number(ptSizeSlider.value);
      ptSizeLabel.textContent = val.toFixed(2);
      // Overlay içindeki pointsMesh material'ını güncelle
      if (state.csvOverlay) {
        state.csvOverlay.traverse(obj => {
          if (obj.isPoints && obj.material) {
            obj.material.size = val;
            obj.material.needsUpdate = true;
          }
        });
      }
    });
  }

  // Grid çözünürlüğü slider — debounce ile 3D overlay'ı yeniden oluştur
  const gridResSlider = $("csv-grid-res");
  const gridResLabel = $("csv-grid-res-label");
  let _gridRebuildTimer = null;
  if (gridResSlider && gridResLabel) {
    gridResSlider.addEventListener("input", () => {
      const val = Number(gridResSlider.value) || 20;
      gridResLabel.textContent = val + "³";
      if (state.csvData && state.csvOverlay) {
        if (_gridRebuildTimer) clearTimeout(_gridRebuildTimer);
        _gridRebuildTimer = setTimeout(() => {
          build3dFromCsv(true);
        }, 400);
      }
    });
  }

  $("btn-csv-toggle")?.addEventListener("click", () => {
    if (!state.csvOverlay) return;
    const visible = !state.csvOverlay.visible;
    toggleCsvOverlay(visible);
    renderCsvPanel();
  });

  // Tümünü Gör — tüm CSV yapılarını sığdır
  $("btn-csv-zoom-all")?.addEventListener("click", () => {
    zoomToFitAll();
  });

  // Tespit çipleri / detay satırları — tıklayınca 3D'de o yapıya git + 2D heatmap'te vurgula
  const reportEl = $("csv-slice-report");
  if (reportEl) {
    reportEl.addEventListener("click", (e) => {
      const btn = e.target.closest(".det-chip, .sd-line");
      if (!btn) return;
      void focusDetection(
        btn.dataset.kind,
        Number(btn.dataset.slice) || 1,
        Number(btn.dataset.idx) || 0
      );
    });

    // Rapor filtreleri (oda / tünel / metal onay kutuları) — görünürlük + 3D rebuild
    let _filterRebuildTimer = null;
    const scheduleFilterRebuild = () => {
      clearTimeout(_filterRebuildTimer);
      _filterRebuildTimer = setTimeout(() => {
        build3dFromCsv();
        // Heatmap sembollerini de güncelle
        if (state.csvData) {
          const sd = slicePointsFor(Number(sliceSlider?.value) || 0);
          const b = { xMin: state.csvData.xMin, xMax: state.csvData.xMax, yMin: state.csvData.yMin, yMax: state.csvData.yMax };
          _heatmap(
            { ...state.csvData, points: sd.points, pointCount: sd.points.length },
            { bounds: b, slice: Number(sliceSlider?.value) || 0, sliceCount: getSliceCount(), undergroundOnly: true, structures: state.csvStructures, structureFilter: state.csvScanFilter, highlight: state.csvHighlightDet || null }
          );
        }
      }, 300);
    };
    reportEl.addEventListener("change", (e) => {
      const cb = e.target.closest(".scan-f");
      if (!cb?.dataset?.kind) return;
      const filt = state.csvScanFilter || (state.csvScanFilter = { chamber: true, tunnel: true, metal: true });
      filt[cb.dataset.kind] = cb.checked;
      renderSliceReport();
      scheduleFilterRebuild();
    });

    // Hazır önayar butonları: tek tıkla filtre setleri
    reportEl.addEventListener("click", (e) => {
      const btn = e.target.closest(".scan-preset");
      if (!btn?.dataset?.preset) return;
      const PRESETS = {
        all:   { chamber: true,  tunnel: true,  metal: true },
        void:  { chamber: true,  tunnel: true,  metal: false },
        metal: { chamber: false, tunnel: false, metal: true },
        room:  { chamber: true,  tunnel: false, metal: false },
      };
      const p = PRESETS[btn.dataset.preset];
      if (!p) return;
      const filt = state.csvScanFilter || (state.csvScanFilter = { chamber: true, tunnel: true, metal: true });
      filt.chamber = p.chamber;
      filt.tunnel = p.tunnel;
      filt.metal = p.metal;
      renderSliceReport();
      scheduleFilterRebuild();
    });
  }

  // ── Hızlı eşik denemesi (sonuç bloğu) — İnce ayar açılmadan ──
  $("csv-tune-loosen")?.addEventListener("click", () => { void quickTuneCsv(-1); });
  $("csv-tune-tighten")?.addEventListener("click", () => { void quickTuneCsv(1); });
  $("csv-tune-new")?.addEventListener("click", () => { focusNextNewDetection(); });
  $("csv-tune-reset")?.addEventListener("click", () => { void resetTuneCsv(); });

  // ── Tüm CSV slider/checkbox değişimlerini yakala → kaydet ──
  panel.addEventListener("input", (e) => {
    if (e.target.matches('input[type=range]')) persistCsvPrefs();
  });
  panel.addEventListener("change", (e) => {
    if (e.target.matches('input[type=checkbox]')) persistCsvPrefs();
  });

}
