import { buildSurface3d, deepStructureScan, stagedDepthScan, waterBlueScan, getAppSettings, setHints3dVisible, setMapScale, suggestMapScale, isTauriRuntime, getAppVersion, setStructureLabels } from "./api/tauri.js";
import { rescaleSurfacePlan } from "./viewer/planRescale.js";
import { enableDualAnalysis, setModuleEnabled, getPackStatus } from "./hybrid/dualAnalysisPack.js";
import { setClipEnabled, setClipHeight } from "./viewer/scene.js";
import { setXray } from "./viewer/xray.js";
import { initDepthProfile, drawProfile, setProfileMode, getProfileMode, exportProfilePNG } from "./viewer/depthProfile.js";
// GÖVDE SEÇİMİ KESİT DEĞİLDİR: aynı basışta 3B'de analiz gövdesi seçildiyse bu
// tıklama kesit/profil çizmez. İşaret tek kaynakta (`liveBodyPick`).
import { consumeBodyPickClick } from "./live/liveBodyPick.js";
import { setRotation, setRotationFree, toggleFlipX, toggleFlipZ, setScale, setOffset, autoFit, resetAlignment, getAlignmentStatus, setCompareMode, setBlendOpacity, setSplitPos, compareMode } from "./viewer/mapAlignment.js";
import { bindColorizer, bindColorizerCycle, applyColorizer, onPaletteChange } from "./viewer/colorizer.js";
import { bind2DColorizer, bind2DColorizerCycle, applyMapColorizer, undoMapColorizer, redoMapColorizer, resetMapColorizer, getActiveMapPalette, setSyncingFrom3D, updateSwatchUI, bindExportButton, bindOpacitySlider } from "./viewer/mapColorizer.js";
import { initColorAnalysis, reanalyzeWithColor, saveOriginalResult, clearCache, getCacheStatus, renderCacheStatusHTML, setAnalysisFunction, getOriginalResult } from "./hybrid/colorBasedAnalysis.js";
import { compareResults, formatComparison } from "./hybrid/colorCompare.js";
import { applyStructureColors, resetStructureColors } from "./viewer/structureColors.js";
import { bindViewerKeys } from "./ui/viewerKeys.js";
import { initAIPanel } from "./ai/aiPanel.js";
import { $, state } from "./app/state.js";
import { setStatus } from "./app/status.js";
import { openNativeFileDialog, setPendingFile } from "./io/files.js";
import { buildMesh } from "./viewer/mesh.js";
// Yeni görüntü seçildiğinde ÖNCEKİ analizin ekrandaki izlerini kaldıran tek yol
// (3B harita + yapı listesi + özet + ipuçları) — sözleşme `analysisReset.js`te.
import { analysisSurface, clearAnalysisSurface } from "./app/analysisContract.js";
import "./viewer/analysisReset.js";
import { normalizeScaleFlags } from "./viewer/coords.js";
import { showHints, clearHints, setHintsVisible } from "./viewer/hintEngine.js";
import { applyFreeDrawVisibility } from "./viewer/builders/freeDraw.js";
import { updatePreviewMarks, bindPreviewLayers } from "./ui/previewMarks.js";
import { bindPreviewZoom } from "./ui/previewZoom.js";
import { buildMarkList, markLabel } from "./ui/previewMarkModel.js";
import { calculateSensitivityParameters } from "./hybrid/sensitivity.js";
import { bindMapRuler, redrawRuler } from "./ui/mapRuler.js";
import { selectedShotType, selectedTargetKind, targetKindLabel, updateShotHint } from "./ui/shotType.js";
import { formatSoilLine, selectedSoilProfile, startSoilMonitor, updateSoilHint } from "./ui/soilProfile.js";
import { startThroughRedMonitor, updateThroughRedHint } from "./ui/throughRed.js";
import { bindStructureKotApply, bindStructureVerdictApply, renderStructureList } from "./ui/structureList.js";
// Toplu inceleme: yapıları klavyeyle sırayla işaretleyen tur (karar aynı yola gider).
import { createLabelTour, formatTourSummary, TOUR_HINT } from "./ui/labelTour.js";
// HİBRİT sekmesi de doğrulama kararı verebilir: yazım yolu TEK (yukarıdaki
// `applyStructureVerdict`), olaylar da buradan yayılır.
// Olay ADLARI hafif modülden alınır: panelin kendisi (→ csvPanel → LEGACY
// zinciri) statik import edilirse tabletin saha kipinde ≈200 kB boşuna iner.
import { STRUCTURE_LABEL_EVENT, STRUCTURE_TOUR_EVENT } from "./hybrid/structureEvents.js";
// Operatör doğrulama kararı: tek sözlük + tek kayıt (arşiv paketine yazılır).
import {
  clearStructureLabel,
  formatStructureLabelSummary,
  setStructureLabel,
  structureLabelMatch,
  structureLabelOf,
  structureLabelRecord,
} from "./viewer/structureLabels.js";
import { bindFreeDrawPanel, renderFreeDrawPanel } from "./ui/freeDrawPanel.js";
import { refreshVoidSlice, setVoidStrokes } from "./viewer/voidSliceView.js";
import { exportReport, exportSceneImage } from "./ui/reportExport.js";
import { exportToKml } from "./ui/kmlExport.js";
import { undo, redo, canUndo, canRedo, onHistoryChange, pushState } from "./ui/undoRedo.js";
import { saveSession as saveTimeSeries, compareSessions, getSessionList, formatComparisonHTML } from "./ui/timeSeries.js";
import { bindRoutePlanner, setActive as setRouteActive } from "./viewer/routePlanner.js";
import { bindCompareMode, toggle as toggleCompare } from "./ui/compareMode.js";
import { bindAnnotations, toggleAnnotationMode, renderAnnotationPins } from "./ui/annotations.js";
import { renderIntelSummary, resetIntelSummary } from "./ui/intelSummary.js";
import { logLine } from "./ui/telemetry.js";
import { startScanSweep, stopScanSweep } from "./ui/scanFx.js";
import { activeModule, bindModuleRail, setModule } from "./modules/rail.js";
import { initHeartbeat, heartbeatSet } from "./ui/heartbeat.js";
import { applyRightPanelFoldMemory, initTreeAnimations } from "./ui/treeAnimate.js";
import { bindTabletCheck } from "./app/tabletCheck.js";
import { FIELD_MODULE, FIELD_MODULES, applyFieldMode } from "./app/fieldMode.js";
// ÜRÜN ANALİTİĞİ (PostHog): rıza kapısı, anonim kimlik ve olay sözlüğü TEK
// kaynakta (`ui/app/analytics.js`). Burada yalnız olay yazılır; anahtar koda
// gömülmez (derleme ortamı: `VITE_POSTHOG_KEY`).
import {
  ANALYTICS_EVENTS,
  bindAnalyticsConsentControl,
  startProductAnalytics,
  trackEvent,
} from "./app/analytics.js";
import { applyDtaLinkStatus, refreshDtaLink, startDtaLinkMonitor } from "./ui/dtaLink.js";

import { logProbFromSurface, startProbEngineMonitor, refreshProbEngine } from "./ui/probEngine.js";
import { syncStageHudFromSurface } from "./ui/stageHud.js";
import { wireLicenseUi, refreshLicenseBadge } from "./ui/licenseBadge.js";
import { dismissBootSplash, setBootSplashMessage } from "./ui/bootSplash.js";

import { bindMapHintsPanel, refreshMapHintsPanel } from "./ui/mapHints.js";
import { startUpdateMonitor, refreshUpdateStatus } from "./ui/updater.js";
import { initI18n, onLocaleChange, t, tPhrase, getLocale } from "./i18n/index.js";
import { focusBestStrongMetalAnomaly, focusStructure } from "./viewer/labels.js";
import { initTheme } from "./ui/themeToggle.js";
import { saveSession, loadSession, listSessions, deleteSession, autoSave, loadAutoSave, startAutoSave, exportSessionJson } from "./ui/sessionManager.js";
import { startMeasurement, stopMeasurement, isMeasuring, handleMeasurementClick, getMeasurementResult } from "./viewer/measurementTool.js";
import { initShortcutHelp, toggleShortcutHelp } from "./ui/shortcutHelp.js";
import { bindFilterPanel, filterStructures } from "./ui/filterPanel.js";
import { clusterStructures, formatClusterHTML, getClusterStats } from "./viewer/clustering.js";
import { initBatchDta, batchState } from "./ui/batchDta.js";
import { metalAlarm } from "./viewer/metalAlarm.js";

import { initDepthSliceAnimation } from "./viewer/depthSliceAnimator.js";
import { bindStagePaneControls } from "./ui/stageLayout.js";
import { bindVoxelRadarControls } from "./ui/voxelRadarController.js";
import { APP_MODE, appLabelFor, defaultModuleFor, isArtemisMode, moduleInfo } from "./app/appMode.js";

// ── SAHA (tablet) KİPİ: MASAÜSTÜ MODÜLLERİ HİÇ İNDİRİLMEZ ────────────────────
// Tablet yalnız CANLI 3D'yi görür; CSV · LEGACY · ARŞİV · GÖRÜNTÜ panelleri
// o kipte ne gerekir ne yüklenir. Bu yüzden ağır masaüstü modülleri statik
// `import` DEĞİL, `desktopModule()` ile (yalnız masaüstünde) çözülür. Ölçüm:
// `reports/` altındaki saha notu — aynı sayfa, 23 parça → saha kipinde yalnız
// CANLI 3D zinciri iner.
const sahaMode = applyFieldMode();
/**
 * Masaüstü modülünü istek üzerine yükler; saha kipinde **hiç** yüklemez.
 *
 * @template T
 * @param {() => Promise<T>} loader dinamik `import()`
 * @returns {Promise<T|null>} saha kipinde `null`
 */
function desktopModule(loader) {
  if (sahaMode) return Promise.resolve(null);
  return loader().catch((e) => {
    console.warn("[votex] masaüstü modülü yüklenemedi:", e);
    return null;
  });
}

await initI18n();
document.documentElement.dataset.appMode = APP_MODE;
initTheme();
setBootSplashMessage(t("boot.ui"));

/** 🔴 Metal alarm'ı image analizinden gelen metallere göre aktifleştir */
function activateMetalAlarm(surface) {
  try {
    const metals = surface.structures?.metals || [];
    const sideView = (surface.viewMode || surface.view_mode) === "side";
    const vertExag = (Number($("z-scale").value) || 10) / 10;
    const alarmBadge = $("alarm-badge");
    if (metals.length > 0) {
      // buildGroundSurface tarafından hesaplanmış gerçek boyutları kullan
      const alarmMapW = surface._computedMapW ?? Number(surface.mapWidthM ?? surface.map_width_m ?? surface.mapSizeM ?? surface.map_size_m ?? 24);
      const alarmMapD = surface._computedMapD ?? Number(surface.mapDepthM ?? surface.map_depth_m ?? alarmMapW);
      metalAlarm.activate(
        metals,
        alarmMapW,
        alarmMapD,
        vertExag,
        sideView
      );
      if (alarmBadge) {
        alarmBadge.textContent = metals.length;
        alarmBadge.style.display = "";
      }
    } else {
      metalAlarm.deactivate();
      if (alarmBadge) alarmBadge.style.display = "none";
    }
    const alarmStatus = $("alarm-status");
    if (alarmStatus) {
      alarmStatus.textContent = metals.length > 0
        ? `Durum: Aktif — ${metals.length} metal algılandı`
        : "Durum: Pasif — metal bulunamadı";
    }
  } catch (e) {
    console.warn('[MetalAlarm] Aktivasyon hatası:', e);
  }
}

function applySurface(surface, minConfidenceFallback = 0.45, { resetKot = false } = {}) {
  normalizeScaleFlags(surface);
  state.surfaceState = surface;
  // Operatör kararı pakete bu kimlikle yazılır (`build_surface_3d` arşive
  // yazdıktan SONRA doldurur). Arşivden açılan yüzeyde alan yoktur — o yolu
  // `ui/ui/archive.js` `openEntry` kendi kimliğiyle kurar.
  const archiveId = surface?.archiveId ?? surface?.archive_id;
  if (archiveId) state.currentArchiveId = String(archiveId);
  if (resetKot) state.structureKotM = {};
  // Rapor paneli OTOMATİK AÇILMAZ — 📊 Analiz Raporu butonu ile manuel açılır.
  const vertExag = (Number($("z-scale").value) || 10) / 10;
  const wire = $("wireframe").value === "1";
  const depScale = (Number($("depression-scale")?.value) || 10) / 10;
  metalAlarm.clearAll(); // Önceki alarm sphere'larını temizle
  buildMesh(surface, vertExag, wire, depScale);
  // 🎨 Renklendirmeyi yeniden uygula (yeni ground mesh ile)
  const cm = state.colorizerMode;
  if (cm && cm !== "none") {
    requestAnimationFrame(() => applyColorizer(cm));
  }
  // İpuçlarını göster (DTA/Image analizinden)
  try {
    showHints(state.scene, surface.structures, {
      mapW: Number(surface._computedMapW ?? surface.mapWidthM ?? surface.map_width_m ?? surface.mapSizeM ?? surface.map_size_m ?? 24),
      mapD: Number(surface._computedMapD ?? surface.mapDepthM ?? surface.map_depth_m ?? surface.mapWidthM ?? surface.map_width_m ?? 24),
      vertExag,
      source: "dta",
    });
  } catch (e) {
    console.warn('[Hints] İpucu hatası:', e);
  }
  renderStructureList(surface);
  renderFreeDrawPanel();
  renderIntelSummary(surface);
  window.dispatchEvent(new CustomEvent("votex:surface-applied"));
  // Kümeleme butonunu aktifleştir
  const clusterBtn2 = $("cluster-run");
  if (clusterBtn2) clusterBtn2.disabled = false;
  syncStageHudFromSurface(surface);
  logProbFromSurface(surface);
  refreshMapHintsPanel();

  const edge = surface.edgeAnalysis || surface.edge_analysis;
  const edgeStats = $("image-edge-stats");
  if (edgeStats && edge) {
    const edgeCells = Number(edge.edgeCellCount ?? edge.edge_cell_count ?? 0);
    const edgeMean = Number(edge.meanMagnitude ?? edge.mean_magnitude ?? 0);
    const edgeMax = Number(edge.maxMagnitude ?? edge.max_magnitude ?? 0);
    const contours = (edge.contourLevels || edge.contour_levels || []).length;
    edgeStats.textContent = `Resim işlem sonucu · Kenar hücresi: ${edgeCells} · |∇B| ort: ${edgeMean.toFixed(3)} · maksimum: ${edgeMax.toFixed(3)} · ${contours} iso-seviye`;
  } else if (edgeStats) {
    edgeStats.textContent = "—";
  }
  const cleaned = surface.cleanedPreviewBase64 || surface.cleaned_preview_base64;
  if (cleaned) {
    const prev = $("preview");
    prev.src = cleaned;
    prev.classList.add("visible");
    prev.addEventListener(
      "load",
      () => {
        updatePreviewMarks(surface);
        redrawRuler();
      },
      { once: true }
    );
    // Compact preview'ı da göster (üstteki mini harita)
    const compactPrev = $("preview-compact");
    if (compactPrev) {
      compactPrev.src = cleaned;
      const wrapCompact = $("preview-wrap-compact");
      if (wrapCompact) wrapCompact.style.display = '';
      compactPrev.addEventListener(
        "load",
        () => updateCompactMarks(surface),
        { once: true }
      );
    }
  } else {
    updatePreviewMarks(surface);
    redrawRuler();
  }

  const s = surface.structures || {};
  const chambers = s.chambers || [];
  const tunnels = s.tunnels || [];
  const metals = s.metals || [];
  const nRoom = chambers.filter((c) => c.kind === "room" || c.kind === "tomb").length;
  const nShaft = chambers.filter((c) => c.kind === "shaft").length;
  const viewLabel = (surface.viewMode || surface.view_mode) === "side" ? t("stats.side") : t("stats.top");
  const accepted =
    s.acceptedCount ?? s.accepted_count ?? nRoom + nShaft + tunnels.length + metals.length;
  const rejected = s.rejectedCount ?? s.rejected_count ?? 0;
  const thr = s.minConfidence ?? s.min_confidence ?? minConfidenceFallback;
  const soilLine = formatSoilLine(surface);
  $("surface-stats").textContent = t("stats.line", {
    view: viewLabel,
    accepted,
    rejected,
    thr: Number(thr).toFixed(2),
    rooms: nRoom,
    shafts: nShaft,
    tunnels: tunnels.length,
    metals: metals.length,
    soil: soilLine,
  });
  const deepBtn = $("btn-deep-scan");
  if (deepBtn) deepBtn.disabled = false;
  const stagedBtn = $("btn-staged-scan");
  if (stagedBtn) stagedBtn.disabled = false;
  const waterBtn = $("btn-water-scan");
  if (waterBtn) waterBtn.disabled = false;
  const shapeBtn = $("btn-shape-scan");
  if (shapeBtn) shapeBtn.disabled = false;
  return { viewLabel, accepted, rejected, nRoom, nShaft, tunnels, metals };
}
// CSV panelinin erişebilmesi için global'e ata
window.__applySurface = applySurface;
window.__ensureViewer = async () => {
  const { ensureViewer } = await import("./viewer/scene.js");
  ensureViewer();
};
window.__focusCsv = (csvData, mapW, mapD) => {
  if (!state.camera || !state.controls) return;
  const dist = Math.max(mapW, mapD) * 1.2;
  state.camera.position.set(dist * 0.7, dist * 0.5, dist * 0.8);
  state.controls.target.set(0, 0, 0);
  state.controls.update();
};
// AI Panel erişimi için surface state ve image callback
Object.defineProperty(window, '__surfaceState', {
  get() { return state.surfaceState || null; },
  configurable: true,
});
window.__aiAnalyzeImage = async () => {
  const { aiClient } = await import("./ai/aiClient.js");
  const img = state.pendingFile?.base64;
  if (!img) throw new Error("Önce bir görsel yükleyin.");
  // base64 prefix'i temizle
  const raw = img.includes(",") ? img.split(",")[1] : img;
  return aiClient.analyzeImage(raw);
};

let deepBaseSurface = null;

async function runDeepScan() {
  if (!state.surfaceState) {
    setStatus(t("status.analyzeFirst"));
    return;
  }
  const btn = $("btn-deep-scan");
  const undo = $("btn-deep-undo");
  try {
    btn.disabled = true;
    setStatus(t("msg.deepRunning"));
    logLine(t("msg.deepStart"), "info");
    startScanSweep();
    // Geri alma için temel yüzeyi sakla (deep sonucu değilse)
    deepBaseSurface = state.surfaceState;
    const res = await deepStructureScan();
    if (!res?.ok || !res.surface) {
      logLine(tPhrase(res?.message) || t("msg.deepNoSession"), "warn");
      setStatus(tPhrase(res?.message) || t("msg.deepFail"));
      deepBaseSurface = null;
      return;
    }
    const stats = applySurface(res.surface);
    activateMetalAlarm(res.surface);
    logLine(
      t("msg.deepDone", {
        accepted: stats.accepted,
        rooms: stats.nRoom,
        shafts: stats.nShaft,
        tunnels: stats.tunnels.length,
        metals: stats.metals.length,
      }),
      "ok"
    );
    setStatus(tPhrase(res.message) || t("msg.deepOk"));
    if (undo) undo.hidden = false;
    if (focusBestStrongMetalAnomaly(res.surface)) logLine(t("msg.metalFocus"), "ok");
  } catch (e) {
    setStatus(t("status.error", { e }));
    logLine(t("msg.deepErr", { e }), "err");
    deepBaseSurface = null;
  } finally {
    stopScanSweep();
    $("btn-deep-scan").disabled = !state.surfaceState;
  }
}

function undoDeepScan() {
  if (!deepBaseSurface) return;
  applySurface(deepBaseSurface, undefined, { resetKot: false });
  deepBaseSurface = null;
  const undo = $("btn-deep-undo");
  if (undo) undo.hidden = true;
  logLine(t("msg.deepUndo"), "info");
  setStatus(t("msg.deepUndoStatus"));
}

let stagedBaseSurface = null;

async function runStagedScan() {
  if (!state.surfaceState) {
    setStatus(t("status.analyzeFirst"));
    return;
  }
  const btn = $("btn-staged-scan");
  const undo = $("btn-staged-undo");
  try {
    btn.disabled = true;
    setStatus(t("msg.stagedRunning"));
    logLine(t("msg.stagedStart"), "info");
    startScanSweep();
    // Geri alma için temel yüzeyi sakla
    stagedBaseSurface = state.surfaceState;
    const res = await stagedDepthScan();
    if (!res?.ok || !res.surface) {
      logLine(tPhrase(res?.message) || t("msg.stagedNoSession"), "warn");
      setStatus(tPhrase(res?.message) || t("msg.stagedFail"));
      stagedBaseSurface = null;
      return;
    }
    const stats = applySurface(res.surface);
    activateMetalAlarm(res.surface);
    const t1 = Number(res.tier1 ?? 0);
    const t2 = Number(res.tier2 ?? 0);
    logLine(t("msg.stagedIntel", { t1, t2 }), t1 + t2 > 0 ? "ok" : "warn");
    logLine(
      t("msg.stagedTotal", {
        accepted: stats.accepted,
        rooms: stats.nRoom,
        shafts: stats.nShaft,
        tunnels: stats.tunnels.length,
      }),
      "info"
    );
    setStatus(tPhrase(res.message) || t("msg.stagedOk"));
    if (undo) undo.hidden = false;
    if (focusBestStrongMetalAnomaly(res.surface)) logLine(t("msg.metalFocus"), "ok");
  } catch (e) {
    setStatus(t("status.error", { e }));
    logLine(t("msg.stagedErr", { e }), "err");
    stagedBaseSurface = null;
  } finally {
    stopScanSweep();
    $("btn-staged-scan").disabled = !state.surfaceState;
  }
}

function undoStagedScan() {
  if (!stagedBaseSurface) return;
  applySurface(stagedBaseSurface, undefined, { resetKot: false });
  stagedBaseSurface = null;
  const undo = $("btn-staged-undo");
  if (undo) undo.hidden = true;
  logLine(t("msg.stagedUndo"), "info");
  setStatus(t("msg.stagedUndoStatus"));
}

let waterBaseSurface = null;

async function runWaterScan() {
  if (!state.surfaceState) {
    setStatus(t("status.analyzeFirst"));
    return;
  }
  const btn = $("btn-water-scan");
  const undo = $("btn-water-undo");
  try {
    btn.disabled = true;
    setStatus(t("msg.waterRunning"));
    logLine(t("msg.waterStart"), "info");
    startScanSweep();
    waterBaseSurface = state.surfaceState;
    const res = await waterBlueScan();
    if (!res?.ok || !res.surface) {
      logLine(tPhrase(res?.message) || t("msg.waterNoSession"), "warn");
      setStatus(tPhrase(res?.message) || t("msg.waterFail"));
      waterBaseSurface = null;
      return;
    }
    applySurface(res.surface);
    activateMetalAlarm(res.surface);
    const n = Number(res.waterCount ?? res.water_count ?? 0);
    logLine(t("msg.waterIntel", { n }), n > 0 ? "ok" : "warn");
    setStatus(tPhrase(res.message) || t("msg.waterOk"));
    if (undo) undo.hidden = false;
  } catch (e) {
    setStatus(t("status.error", { e }));
    logLine(t("msg.waterErr", { e }), "err");
    waterBaseSurface = null;
  } finally {
    stopScanSweep();
    $("btn-water-scan").disabled = !state.surfaceState;
  }
}

function undoWaterScan() {
  if (!waterBaseSurface) return;
  applySurface(waterBaseSurface, undefined, { resetKot: false });
  waterBaseSurface = null;
  const undo = $("btn-water-undo");
  if (undo) undo.hidden = true;
  logLine(t("msg.waterUndo"), "info");
  setStatus(t("msg.waterUndoStatus"));
}

function syncPoolButtons() {
  const undo = $("btn-shape-undo");
  const drain = $("btn-shape-pool");
  const on = !!state.useFootprintShape;
  if (undo) undo.hidden = !on;
  if (drain) {
    drain.hidden = !on;
    drain.textContent = state.poolFilled !== false ? t("ops.poolDrain") : t("ops.poolFill");
  }
}

function runShapeScan() {
  if (!state.surfaceState) {
    setStatus(t("status.analyzeFirst"));
    return;
  }
  state.useFootprintShape = true;
  state.poolFilled = true;
  state.freeDrawBands = {};
  applySurface(state.surfaceState, undefined, { resetKot: false });
  syncPoolButtons();
  const n = Number(state.freeDrawGroup?.userData?.counts?.poolN || 0);
  const mid = Number(state.freeDrawGroup?.userData?.counts?.midN || 0);
  const walls = Number(state.freeDrawGroup?.userData?.counts?.wallN || 0);
  const reds = Number(state.freeDrawGroup?.userData?.counts?.redN || 0);
  const ct = Number(state.freeDrawGroup?.userData?.counts?.contactN || 0);
  logLine(t("msg.shapeIntel", { n, mid, walls, reds, ct }), "ok");
  setStatus(t("msg.shapeOk"));
}

function undoShapeScan() {
  state.useFootprintShape = false;
  state.poolFilled = true;
  state.freeDrawBands = {};
  if (state.surfaceState) {
    applySurface(state.surfaceState, undefined, { resetKot: false });
  }
  syncPoolButtons();
  logLine(t("msg.shapeUndo"), "info");
  setStatus(t("msg.shapeUndoStatus"));
}

function togglePoolFill() {
  if (!state.useFootprintShape) return;
  state.poolFilled = state.poolFilled === false;
  applyFreeDrawVisibility();
  syncPoolButtons();
  if (state.poolFilled) {
    logLine(t("msg.poolFilled"), "ok");
    setStatus(t("msg.poolFilled"));
  } else {
    logLine(t("msg.poolDrained"), "ok");
    setStatus(t("msg.poolDrained"));
  }
}

async function build3D() {
  if (!state.pendingFile) {
    setStatus(t("status.loadFirst"));
    logLine(t("msg.noFileReject"), "err");
    return;
  }
  try {
    setStatus(t("msg.computing"));
    $("btn-build-3d").disabled = true;
    const viewMode = selectedShotType();
    const targetKind = selectedTargetKind();
    // Hassasiyet slider'ı → teknik eşikler (min güven 0.80 ↔ 0.15)
    const sens = calculateSensitivityParameters(state.sensitivityPercent);
    const minConfidence = state.confidencePercent / 100;
    const modeLabel = viewMode === "side" ? t("stats.side") : t("stats.top");
    const targetLabel = t("msg.targetBit", { label: targetKindLabel(targetKind) });
    logLine(t("msg.analyzeStart", { mode: modeLabel, target: targetLabel, thr: minConfidence.toFixed(2) }), "info");
    startScanSweep();

    const surface = await buildSurface3d({
      imageBase64: state.pendingFile.base64,
      fileName: state.pendingFile.name,
      lutStripPx: 24,
      minArea: sens.minArea,
      sensitivity: sens.normalized,
      matchThreshold: sens.matchThreshold,
      confidencePercent: state.confidencePercent,
      signalRatioPercent: state.signalRatioPercent,
      wallSupportPercent: state.wallSupportPercent,
      viewMode,
      minConfidence,
      targetKind,
      soilProfile: selectedSoilProfile(),
      // Harita okuma scalası — GÖRÜNTÜ sekmesi en/boy metre (0 = otomatik)
      mapWidthM: mapScaleValue("map-scale-width"),
      mapDepthM: mapScaleValue("map-scale-depth"),
    });
    const stats = applySurface(surface, minConfidence, { resetKot: true });
    // Ürün hunisinin son adımı: açılış → görüntü seçimi → ANALİZ. Sayılar
    // ölçümden gelir; dosya adı/konum gönderilmez (bkz. analytics.js kural 3).
    trackEvent(ANALYTICS_EVENTS.analysisCompleted, {
      tab: "image",
      accepted: stats.accepted,
      rooms: stats.nRoom,
      shafts: stats.nShaft,
      tunnels: stats.tunnels.length,
      metals: stats.metals.length,
    });
    // 🔴 Metal alarm — SADECE image analizinden gelen metallere göre konumlandır
    activateMetalAlarm(surface);
    // Yeni analiz → önceki derin tarama geri-al durumunu temizle
    deepBaseSurface = null;
    const undoBtn = $("btn-deep-undo");
    if (undoBtn) undoBtn.hidden = true;
    stagedBaseSurface = null;
    const stagedUndoBtn = $("btn-staged-undo");
    if (stagedUndoBtn) stagedUndoBtn.hidden = true;
    waterBaseSurface = null;
    const waterUndoBtn = $("btn-water-undo");
    if (waterUndoBtn) waterUndoBtn.hidden = true;
    state.useFootprintShape = false;
    state.poolFilled = true;
    state.freeDrawBands = {};
    const shapeUndoBtn = $("btn-shape-undo");
    if (shapeUndoBtn) shapeUndoBtn.hidden = true;
    const poolBtn = $("btn-shape-pool");
    if (poolBtn) poolBtn.hidden = true;
    logLine(
      t("msg.analyzeDone", {
        accepted: stats.accepted,
        rejected: stats.rejected,
        rooms: stats.nRoom,
        shafts: stats.nShaft,
        tunnels: stats.tunnels.length,
        metals: stats.metals.length,
      }),
      "ok"
    );
    logLine(t("msg.archived"), "ok");
    desktopModule(() => import("./ui/archive.js")).then((m) => m?.refreshArchiveList());
    if (stats.tunnels.length === 0 && targetKind === "well") {
      logLine(t("msg.wellHint"), "warn");
    }
    const gr = surface.structures?.geometryReport || surface.structures?.geometry_report || {};
    const meanSym = Number(gr.meanSymmetry ?? gr.mean_symmetry ?? 0);
    if (meanSym > 0) {
      logLine(
        t("msg.geoLine", {
          pct: (meanSym * 100).toFixed(0),
          hi: gr.highSymmetryCount ?? gr.high_symmetry_count ?? 0,
        }),
        "info"
      );
    }
    setStatus(t("msg.ready3d", { view: stats.viewLabel }));
    desktopModule(() => import("./viewer/viewEnhancements.js")).then((m) => m?.refreshSelectedGuides());
    refreshDtaLink();
    if (focusBestStrongMetalAnomaly(surface)) logLine(t("msg.metalFocus"), "ok");
  } catch (e) {
    setStatus(t("status.error", { e }));
    logLine(t("status.error", { e }), "err");
    console.error(e);
  } finally {
    stopScanSweep();
    $("btn-build-3d").disabled = !state.pendingFile;
  }
}

function updateCompactMarks(surface) {
  // Compact preview — tam özellikli 2D harita: yapı noktaları + etiketler + derinlik skalası
  const img = $("preview-compact");
  const canvas = $("preview-marks-compact");
  if (!img || !canvas || !surface || !img.naturalWidth) return;

  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w < 8 || h < 8) return;

  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, w, h);

  // structureList ile aynı filtre/numara: etiketler kart numaralarıyla eşleşir
  const layers = state.previewLayers || {};
  const marks = buildMarkList(surface, {
    displayConfidencePercent: state.displayConfidencePercent,
    symmetryPercent: state.symmetryPercent,
  });

  // Renk haritası
  const colors = { room: "#3aa8ff", tomb: "#3aa8ff", shaft: "#3aa8ff", tunnel: "#4ec0d4", metal: "#e23a3a" };
  const r = Math.max(4, Math.min(w, h) * 0.018);
  const fontSize = Math.max(10, Math.min(w, h) * 0.025);
  ctx.font = `bold ${fontSize}px 'Segoe UI', sans-serif`;

  marks.forEach(m => {
    if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) return;
    const px = Math.min(1, Math.max(0, m.x)) * w;
    const py = Math.min(1, Math.max(0, m.y)) * h;
    const color = colors[m.kind] || "#3aa8ff";

    if (layers.rings !== false) {
      // Dış halka (gölge)
      ctx.beginPath();
      ctx.arc(px, py, r + 2, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fill();

      // Ana nokta
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.9;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Etiket ("Oda 3 · 12 m" — alttaki 2D önizleme ile aynı model)
    if (layers.labels !== false) {
      const text = markLabel(m);
      const tw = ctx.measureText(text).width;
      const lx = px + r + 4;
      const ly = py - fontSize * 0.3;
      // Arka plan
      ctx.fillStyle = "rgba(5,8,12,0.85)";
      ctx.fillRect(lx - 2, ly - fontSize + 2, tw + 6, fontSize + 4);
      // Kenarlık
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.strokeRect(lx - 2, ly - fontSize + 2, tw + 6, fontSize + 4);
      // Metin
      ctx.fillStyle = color;
      ctx.fillText(text, lx + 1, ly);
    }
  });

  // Derinlik skalası (sol kenar)
  const maxDepth = Math.max(...marks.map(m => m.depth || 0), 10);
  const scaleY = h * 0.7;
  const startY = h * 0.15;
  const barW = 6;
  const barX = w - 22;

  // Skala arka planı
  ctx.fillStyle = "rgba(5,8,12,0.8)";
  ctx.fillRect(barX - 16, startY - 4, 22, scaleY + 12);

  // Gradyan çiz
  const grad = ctx.createLinearGradient(0, startY, 0, startY + scaleY);
  grad.addColorStop(0, "#3edc8c");
  grad.addColorStop(0.5, "#eab308");
  grad.addColorStop(1, "#e23a3a");
  ctx.fillStyle = grad;
  ctx.fillRect(barX, startY, barW, scaleY);

  // Etiketler
  ctx.fillStyle = "rgba(230,237,242,0.7)";
  ctx.font = `${Math.max(8, fontSize * 0.7)}px 'Segoe UI', sans-serif`;
  const depthSteps = [0, Math.round(maxDepth / 2), Math.round(maxDepth)];
  depthSteps.forEach((d, i) => {
    const y = startY + (i / 2) * scaleY;
    ctx.fillText(`${d} m`, barX - 14, y + 4);
  });
}

function refreshMeshSettings() {
    if (!state.surfaceState) return;
    const vertExag = (Number($("z-scale").value) || 10) / 10;
    const wire = $("wireframe").value === "1";
    const depScale = (Number($("depression-scale")?.value) || 10) / 10;
    buildMesh(state.surfaceState, vertExag, wire, depScale);
    // Heatmap opacity'yi yeniden uygula (buildMesh sıfırlayabilir)
    const heatOpEl2 = $("heatmap-opacity");
    if (heatOpEl2) {
      const pct = (Number(heatOpEl2.value) || 82) / 100;
      if (state.groundPlane?.material) {
        state.groundPlane.material.opacity = pct;
        state.groundPlane.material.needsUpdate = true;
      }
      if (state.csvOverlay) {
        state.csvOverlay.traverse(obj => {
          if (obj.isMesh && obj.material && obj.material.transparent) {
            obj.material.opacity = pct;
            obj.material.needsUpdate = true;
          }
        });
      }
    }
  logLine(
    t("msg.viewChange", {
      exag: vertExag.toFixed(1),
      wire: wire ? t("msg.wireOn") : t("msg.wireOff"),
    }),
    "info"
  );
}

async function bindDtaGuide() {
  if (!isTauriRuntime()) return;
  try {
    const { listen } = await import("@tauri-apps/api/event");
    await listen("dta-guide", (event) => {
      const payload = event.payload || {};
      const surface = payload.surface;
      if (!surface) {
        logLine(tPhrase(payload.message) || t("msg.dtaHints"), "info");
        refreshDtaLink();
        refreshMapHintsPanel();
        return;
      }
      const stats = applySurface(surface);
      const n = payload.hintCount ?? 0;
      logLine(
        t("msg.dtaGuided", {
          n,
          accepted: stats.accepted,
          rooms: stats.nRoom,
          tunnels: stats.tunnels.length,
        }),
        "ok"
      );
      setStatus(tPhrase(payload.message) || t("msg.dtaUpdated", { view: stats.viewLabel }));
      refreshMapHintsPanel();
      applyDtaLinkStatus({
        state: "linked",
        label: t("msg.dtaLinked", { n }),
        bridgeListening: true,
        hasSession: true,
        lastHintCount: n,
      });
    });
    await listen("dta-bridge", () => {
      refreshDtaLink();
    });
    logLine(t("msg.dtaBridge"), "info");
  } catch (e) {
    console.warn("DTA guide listen:", e);
  }
}

$("btn-browse").addEventListener("click", openNativeFileDialog);
$("btn-build-3d").addEventListener("click", build3D);
$("btn-deep-scan").addEventListener("click", runDeepScan);
$("btn-deep-undo").addEventListener("click", undoDeepScan);
$("btn-staged-scan").addEventListener("click", runStagedScan);
$("btn-staged-undo").addEventListener("click", undoStagedScan);
$("btn-water-scan").addEventListener("click", runWaterScan);
$("btn-water-undo").addEventListener("click", undoWaterScan);
$("btn-shape-scan").addEventListener("click", runShapeScan);
$("btn-shape-undo").addEventListener("click", undoShapeScan);
$("btn-shape-pool")?.addEventListener("click", togglePoolFill);

  // ── Çift Analiz Paketi Kontrolleri ──
  const dualToggle = $("dual-toggle");
  const dualModuleList = $("dual-module-list");
  const dualBadge = $("dual-pack-badge");
  const dualReport = $("dual-pack-report");

  if (dualToggle) {
    dualToggle.addEventListener("change", () => {
      const enabled = dualToggle.checked;
      if (dualModuleList) dualModuleList.style.display = enabled ? "block" : "none";
      if (dualBadge) dualBadge.style.display = enabled ? "inline" : "none";

      const overrides = {
        feedbackLoop: $("dual-mod-feedback")?.checked ?? true,
        consensusVisuals: $("dual-mod-consensus")?.checked ?? true,
        unifiedConfidence: $("dual-mod-confidence")?.checked ?? true,
        geometricCompare: $("dual-mod-geometric")?.checked ?? true,
        fusionDetection: $("dual-mod-fusion")?.checked ?? true,
      };
      enableDualAnalysis(enabled, overrides);
    });
  }

  // Modül bazlı açma/kapama
  ["feedback", "consensus", "confidence", "geometric", "fusion"].forEach(mod => {
    const el = $(`dual-mod-${mod}`);
    if (!el) return;
    el.addEventListener("change", () => {
      const moduleMap = {
        feedback: "feedbackLoop",
        consensus: "consensusVisuals",
        confidence: "unifiedConfidence",
        geometric: "geometricCompare",
        fusion: "fusionDetection",
      };
      setModuleEnabled(moduleMap[mod], el.checked);
    });
  });
  $("btn-export-report")?.addEventListener("click", exportReport);
  $("btn-export-png")?.addEventListener("click", exportSceneImage);
  $("btn-export-kml")?.addEventListener("click", exportToKml);
  $("btn-undo")?.addEventListener("click", () => {
    const entry = undo();
    if (entry) {
      applyUndoEntry(entry, false);
      setStatus(`Geri alındı: ${entry.label}`);
    }
  });
  $("btn-redo")?.addEventListener("click", () => {
    const entry = redo();
    if (entry) {
      applyUndoEntry(entry, true);
      setStatus(`İleri alındı: ${entry.label}`);
    }
  });
  // ── Zaman Serisi Kontrolleri ──
  function refreshTsSessionList() {
    const sessions = getSessionList();
    const countBadge = $("ts-session-count");
    if (countBadge) {
      countBadge.textContent = sessions.length;
      countBadge.style.display = sessions.length > 0 ? '' : 'none';
    }
    const listEl = $("ts-session-list");
    if (listEl) {
      listEl.innerHTML = sessions.map((s, i) =>
        `<div style="display:flex;justify-content:space-between;align-items:center;padding:0.15rem 0;border-bottom:1px solid var(--line);">
          <span>${s.label}</span>
          <span style="color:var(--muted);">${s.structureCount} yapı</span>
        </div>`
      ).join('') || '<span>Kayıtlı oturum yok</span>';
    }
    // Select'leri güncelle
    ["ts-select-a", "ts-select-b"].forEach(id => {
      const sel = $(id);
      if (!sel) return;
      const prev = sel.value;
      sel.innerHTML = '<option value="">— Seçin —</option>' +
        sessions.map((s, i) => `<option value="${i}">${s.label}</option>`).join('');
      sel.value = prev;
    });
    // Karşılaştır butonunu güncelle
    const compareBtn = $("ts-compare");
    if (compareBtn) {
      compareBtn.disabled = sessions.length < 2;
    }
  }

  $("ts-save")?.addEventListener("click", () => {
    const label = prompt('Oturum adı:', new Date().toLocaleDateString('tr-TR'));
    if (label === null) return;
    saveTimeSeries(label || new Date().toLocaleDateString('tr-TR'));
    refreshTsSessionList();
  });

  $("ts-compare")?.addEventListener("click", () => {
    const a = Number($("ts-select-a")?.value);
    const b = Number($("ts-select-b")?.value);
    if (isNaN(a) || isNaN(b) || a === b) {
      alert('İki farklı oturum seçin.');
      return;
    }
    const diff = compareSessions(a, b);
    const resultEl = $("ts-result");
    if (resultEl && diff) {
      resultEl.style.display = '';
      resultEl.innerHTML = formatComparisonHTML(diff);
    }
  });

  $("btn-route-planner")?.addEventListener("click", async () => {
    const mod = await import("./viewer/routePlanner.js");
    mod.setActive(!mod.isActive());
  });
  $("btn-compare")?.addEventListener("click", toggleCompare);  $("z-scale").addEventListener("input", refreshMeshSettings);
  $("wireframe").addEventListener("change", refreshMeshSettings);
  // İçe çökme slider'ı
  const depSlider = $("depression-scale");
  const depLabel = $("depression-scale-label");
  if (depSlider) {
    depSlider.addEventListener("input", () => {
      const val = (Number(depSlider.value) || 10) / 10;
      if (depLabel) depLabel.textContent = val.toFixed(1) + '×';
      refreshMeshSettings();
    });
  }
  // Kesit (clipping) modu: zemini yatay düzlemle kes
  const clipToggle = $("clip-enabled");
  const clipSlider = $("clip-height");
  const clipLabel = $("clip-height-label");
  clipToggle?.addEventListener("change", () => {
    pushState('clip-toggle', { enabled: !!clipToggle.checked, height: Number(clipSlider?.value) || 0 });
    if (clipSlider) clipSlider.disabled = !clipToggle.checked;
    setClipEnabled(clipToggle?.checked);
  });
  clipSlider?.addEventListener("input", () => {
    const v = Number(clipSlider.value) || 0;
    if (clipLabel) clipLabel.textContent = `${v} m`;
    setClipHeight(v);
  });
  // X-Ray / fresnel görünümü
  $("xray-toggle")?.addEventListener("change", (e) => {
    pushState('xray-toggle', { enabled: !!e.target?.checked });
    setXray(e.target?.checked);
  });
  // 🎨 3D Renklendirme paleti (colorizer.js — modüler, silinebilir)
  bindColorizer();
  bindColorizerCycle();
  // 🎨 2D Harita renklendirme (analizden önce)
  bind2DColorizer();
  bind2DColorizerCycle();
  bindExportButton();
  bindOpacitySlider();
  // 3D colorizer'ı harita renklendiriciye aç
  window.__applyColorizer3D = applyColorizer;
  // 🎨 2D renklendirme geri al butonu
  $("btn-map-color-undo")?.addEventListener("click", () => {
    const entry = undo();
    if (entry) {
      applyUndoEntry(entry);
      setStatus(`Geri alındı: ${entry.label}`);
    }
  });
  // 🎨 Renk-bazlı analiz tekrarı — renk değişince analizi tekrar çalıştır
  initColorAnalysis();
  let _lastAnalysisFn = null; // son analiz fonksiyonu referansı
  // Otomatik tekrar analiz bayrağı + debounce
  let _autoReanalyze = false;
  let _autoReanalyzeTimer = null;

  // "Otomatik" checkbox bağla
  const autoCheckEl = $("color-auto-reanalyze");
  if (autoCheckEl) {
    autoCheckEl.addEventListener("change", () => {
      _autoReanalyze = !!autoCheckEl.checked;
      console.log(`[ColorAnalysis] Otomatik mod: ${_autoReanalyze ? "açık" : "kapalı"}`);
    });
  }

  // 🎨 2D harita renklendirmesini 3D palet ile senkronize et
  onPaletteChange(async (newKey) => {
    // Swatch seçim UI'ını güncelle
    updateSwatchUI(newKey);
    // 2D preview'a da uygula — 3D senkronizasyonu olduğu için undo oluşturmayacak
    setSyncingFrom3D(true);
    const { apply2DColorizer } = await import("./viewer/mapColorizer.js");
    apply2DColorizer(newKey);
    setSyncingFrom3D(false);
  });

  onPaletteChange(async (newKey, oldKey) => {
    const statusEl = $("color-analysis-status");

    // Yapı renklerini güncelle
    if (newKey === "none") {
      resetStructureColors();
      // Orijinale dön — önbellekten yükle
      const cached = getCacheStatus().keys.includes("none");
      console.log(`[ColorAnalysis] none moduna dönüldü (önbellek: ${cached})`);
      // Karşılaştırmayı gizle
      const compareEl = $("color-compare-result");
      if (compareEl) compareEl.style.display = "none";
      if (statusEl) statusEl.innerHTML = renderCacheStatusHTML();
      return;
    }
    // Yapı renklerini şemaya göre ayarla
    applyStructureColors(newKey);

    if (statusEl) statusEl.innerHTML = renderCacheStatusHTML();

    // Otomatik mod açıksa ve analiz fonksiyonu kayıtlıysa
    if (_autoReanalyze) {
      const fn = _lastAnalysisFn || getAnalysisFunction();
      if (!fn) {
        console.log("[ColorAnalysis] Otomatik analiz için fonksiyon yok");
        return;
      }
      // Debounce — 500ms bekle
      if (_autoReanalyzeTimer) clearTimeout(_autoReanalyzeTimer);
      _autoReanalyzeTimer = setTimeout(async () => {
        setStatus(`🔄 Otomatik analiz: ${newKey}...`);
        const newResult = await reanalyzeWithColor(newKey, fn);
        if (statusEl) statusEl.innerHTML = renderCacheStatusHTML();
        // Karşılaştır
        if (newResult) {
          const orig = getOriginalResult();
          if (orig) {
            const diff = compareResults(orig, newResult);
            const compareEl = $("color-compare-result");
            if (compareEl) {
              compareEl.innerHTML = formatComparison(diff, newKey);
              compareEl.style.display = "block";
            }
          }
        }
        setStatus(`✅ Otomatik analiz tamamlandı: ${newKey}`);
      }, 500);
    }
  });
  // "Tekrar Analiz" butonu
  $("btn-color-reanalyze")?.addEventListener("click", async () => {
    const fn = _lastAnalysisFn || getAnalysisFunction();
    if (!fn) {
      setStatus("Analiz fonksiyonu henüz bağlanmadı — önce analiz çalıştırın");
      return;
    }
    const pal = state.colorizerMode || "none";
    setStatus(`"${pal}" şemasıyla yeniden analiz ediliyor...`);
    const newResult = await reanalyzeWithColor(pal, fn);
    const statusEl = $("color-analysis-status");
    if (statusEl) statusEl.innerHTML = renderCacheStatusHTML();
    // Karşılaştırma göster
    if (newResult && pal !== "none") {
      const orig = getOriginalResult();
      if (orig) {
        const diff = compareResults(orig, newResult);
        const compareEl = $("color-compare-result");
        if (compareEl) {
          compareEl.innerHTML = formatComparison(diff, pal);
          compareEl.style.display = "block";
        }
      }
    }
  });
  // "Önbelleği Temizle" butonu
  $("btn-color-clear-cache")?.addEventListener("click", () => {
    clearCache();
    setStatus("Renk analiz önbelleği temizlendi");
    const statusEl = $("color-analysis-status");
    if (statusEl) statusEl.innerHTML = renderCacheStatusHTML();
  });
  // Klavye kısayolları (K kesit · X X-Ray · ↑/↓ yükseklik)
  bindViewerKeys();
  desktopModule(() => import("./viewer/viewEnhancements.js")).then((m) => m?.init3DViewEnhancements());
  initDepthSliceAnimation();

  // Ölçümlü ↔ dekoratif anahtarı: yüzey mesh'i + DIK katmanı birlikte yeniden kurulur.
  window.addEventListener("votex:measured-scale-mode", () => {
    try {
      const vertExag = (Number($("z-scale")?.value) || 10) / 10;
      const wire = $("wireframe")?.value === "1";
      const depScale = (Number($("depression-scale")?.value) || 10) / 10;
      metalAlarm.clearAll();
      if (state.surfaceState) buildMesh(state.surfaceState, vertExag, wire, depScale);
      if (state.legacyDikResult) {
        const legacyDik = state.legacyDikResult;
        desktopModule(() => import("./viewer/legacyDikOverlay.js")).then((m) =>
          m?.addLegacyDikShapesToScene(legacyDik)
        );
      }
    } catch (e) {
      console.warn("[measured-scale] katman yeniden kurulamadı:", e);
    }
  });

  // ── Undo/Redo Kısayolları ──
  function updateUndoRedoUI() {
    const undoBtn = $("btn-undo");
    const redoBtn = $("btn-redo");
    if (undoBtn) {
      undoBtn.disabled = !canUndo();
      undoBtn.style.opacity = canUndo() ? '1' : '0.4';
    }
    if (redoBtn) {
      redoBtn.disabled = !canRedo();
      redoBtn.style.opacity = canRedo() ? '1' : '0.4';
    }
    // 2D renklendirme geri al butonu
    const mcUndoBtn = $("btn-map-color-undo");
    if (mcUndoBtn) {
      mcUndoBtn.style.display = canUndo() ? '' : 'none';
    }
  }
  onHistoryChange(updateUndoRedoUI);
  updateUndoRedoUI();

  document.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
      e.preventDefault();
      const entry = undo();
      if (entry) {
        applyUndoEntry(entry);
        setStatus(`Geri alındı: ${entry.label}`);
      }
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) {
      e.preventDefault();
      const entry = redo();
      if (entry) {
        applyUndoEntry(entry, true);
        setStatus(`İleri alındı: ${entry.label}`);
      }
    }
    // Ctrl+S → Oturum kaydet
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      const snap = saveSession();
      setStatus(`Oturum kaydedildi: ${snap.name}`);
      logLine(`Oturum kaydedildi: ${snap.name}`, 'info');
    }
    // Ctrl+M → Ölçüm modu
    if ((e.ctrlKey || e.metaKey) && e.key === 'm') {
      e.preventDefault();
      if (isMeasuring()) {
        stopMeasurement();
        setStatus('Ölçüm modu kapatıldı');
      } else {
        startMeasurement();
        setStatus('Ölçüm modu açık — 3D sahneye tıklayın');
      }
    }
    // Ctrl+I → AI Panel
    if ((e.ctrlKey || e.metaKey) && e.key === 'i') {
      e.preventDefault();
      window.__showAIPanel?.();
    }
  });

  // ── Undo/Redo Yardımcı Fonksiyonu ──
  function applyUndoEntry(entry, isRedo = false) {
    if (entry.label === 'alignment') {
      Object.assign(state.csvAlignment, entry.data);
      rebuildCsvIfNeeded();
      updateAlignSliderLabels();
      const a = state.csvAlignment;
      const angSlider = $("align-angle"); if (angSlider) angSlider.value = a.rotation;
      const sxSlider = $("align-scalex"); if (sxSlider) sxSlider.value = a.scaleX;
      const szSlider = $("align-scalez"); if (szSlider) szSlider.value = a.scaleZ;
      const oxSlider = $("align-offsetx"); if (oxSlider) oxSlider.value = a.offsetX;
      const ozSlider = $("align-offsetz"); if (ozSlider) ozSlider.value = a.offsetZ;
    } else if (entry.label === 'color-change') {
      applyColorizer(isRedo ? entry.data.next : entry.data.prev);
    } else if (entry.label === 'map-color-change') {
      const paletteKey = isRedo ? entry.data.next : entry.data.prev;
      undoMapColorizer(paletteKey);
      // 2D renklendirme swatch UI'ını güncelle
      updateSwatchUI(paletteKey);
    } else if (entry.label === 'clip-toggle') {
      const ct = $("clip-enabled");
      if (ct) ct.checked = entry.data.enabled;
      setClipEnabled(entry.data.enabled);
    } else if (entry.label === 'clip-height') {
      setClipHeight(entry.data.height);
    } else if (entry.label === 'xray-toggle') {
      const xt = $("xray-toggle");
      if (xt) xt.checked = entry.data.enabled;
      setXray(entry.data.enabled);
    } else if (entry.label === 'void-stroke') {
      // Boşluk dilimi işareti: yığın TAM listeyi taşır (delta değil), katman
      // sıfırdan kurulur — ayrı bir geri al yığını yok.
      setVoidStrokes(isRedo ? entry.data.next : entry.data.prev);
    }
  }

  // Heatmap şeffaflık slider'ı — hem DTA ground hem CSV heatmap'i kontrol eder
  const heatOpEl = $("heatmap-opacity");
  const heatOpLabel = $("heatmap-opacity-label");
  if (heatOpEl) {
    const syncHeatmapOpacity = () => {
      const pct = Number(heatOpEl.value) || 82;
      if (heatOpLabel) heatOpLabel.textContent = pct + '%';
      // DTA ground plane
      if (state.groundPlane?.material) {
        state.groundPlane.material.opacity = pct / 100;
        state.groundPlane.material.needsUpdate = true;
      }
      // CSV heatmap group
      if (state.csvOverlay) {
        state.csvOverlay.traverse(obj => {
          if (obj.isMesh && obj.material && obj.material.transparent) {
            obj.material.opacity = pct / 100;
            obj.material.needsUpdate = true;
          }
        });
      }
    };
    heatOpEl.addEventListener('input', syncHeatmapOpacity);
    syncHeatmapOpacity();
  }
const minConfEl = $("main-sensitivity-slider");
const mainSensBadge = $("main-sensitivity-badge");
const mainSensDesc = $("main-sensitivity-desc");
let mainSensDebounce = null;

if (minConfEl) {
  const syncConf = () => {
    const raw = Number(minConfEl.value);
    const val = Number.isFinite(raw) ? raw : 50;
    state.sensitivityPercent = val;
    const params = calculateSensitivityParameters(val);
    if (mainSensBadge) {
      const cleanLabel = params.label.replace(/^[^a-zA-ZÇĞİÖŞÜçğıöşü]+/, '').trim();
      mainSensBadge.textContent = `%${params.percent} (${cleanLabel})`;
      mainSensBadge.style.color = params.badgeColor;
      mainSensBadge.style.borderColor = `${params.badgeColor}44`;
      mainSensBadge.style.background = `${params.badgeColor}18`;
    }
    if (mainSensDesc) {
      mainSensDesc.textContent = params.description;
    }
    window.dispatchEvent(new CustomEvent("votex:sensitivity-change", { detail: { percent: val, params } }));
  };

  // Arşiv geri yükleme / AUTO uygulama gibi render-only senkron:
  // slider değeri değişmiş olur, yeniden analiz tetiklenmez.
  minConfEl.addEventListener("votex:sensitivity-sync", () => syncConf());

  minConfEl.addEventListener("input", () => {
    syncConf();
    if (mainSensDebounce) clearTimeout(mainSensDebounce);
    mainSensDebounce = setTimeout(() => {
      if (state.pendingFile && !$("btn-build-3d")?.disabled) {
        console.log(`[Main] Hassasiyet canlı yenileniyor (%${minConfEl.value})...`);
        build3D();
      }
    }, 150);
  });
  syncConf();
}
const extraSensitivityControls = [
  ["main-confidence-slider", "main-confidence-value", "confidencePercent"],
  ["main-display-confidence-slider", "main-display-confidence-value", "displayConfidencePercent"],
  ["main-symmetry-slider", "main-symmetry-value", "symmetryPercent"],
  ["main-signal-slider", "main-signal-value", "signalRatioPercent"],
  ["main-wall-slider", "main-wall-value", "wallSupportPercent"],
];
for (const [sliderId, valueId, stateKey] of extraSensitivityControls) {
  const slider = $(sliderId);
  const value = $(valueId);
  if (!slider) continue;
  const syncExtra = () => {
    const next = Number(slider.value);
    state[stateKey] = Number.isFinite(next) ? next : 50;
    if (value) value.textContent = stateKey === "symmetryPercent" && state[stateKey] === 0
      ? "Kapalı"
      : `%${state[stateKey]}`;
    window.dispatchEvent(new CustomEvent("votex:analysis-tuning-change", {
      detail: { key: stateKey, value: state[stateKey] },
    }));
  };
  slider.addEventListener("input", () => {
    syncExtra();
    if (["displayConfidencePercent", "symmetryPercent"].includes(stateKey) && state.surfaceState) {
      const vertExag = (Number($("z-scale")?.value) || 10) / 10;
      const wire = $("wireframe")?.value === "1";
      const depScale = (Number($("depression-scale")?.value) || 10) / 10;
      buildMesh(state.surfaceState, vertExag, wire, depScale);
      renderStructureList(state.surfaceState);
      return;
    }
    if (mainSensDebounce) clearTimeout(mainSensDebounce);
    mainSensDebounce = setTimeout(() => {
      if (state.pendingFile && !$("btn-build-3d")?.disabled) build3D();
    }, 150);
  });
  slider.addEventListener("votex:analysis-tuning-sync", syncExtra);
  syncExtra();
}
document.querySelectorAll('input[name="shot-type"]').forEach((el) => {
  el.addEventListener("change", () => {
    updateShotHint();
    logLine(
      t("msg.shotLog", { mode: selectedShotType() === "side" ? t("msg.shotSide") : t("msg.shotTop") }),
      "info"
    );
  });
});
document.querySelectorAll('input[name="target-kind"]').forEach((el) => {
  el.addEventListener("change", () => {
    updateShotHint();
    logLine(t("msg.targetLog", { label: targetKindLabel() }), "info");
  });
});
updateShotHint();
// ── Derinlik Profili Kesiti ──
const depthCanvas = $("depth-profile-canvas");
if (depthCanvas) {
  initDepthProfile(depthCanvas);
  const btnH = $("btn-depth-profile-h");
  const btnV = $("btn-depth-profile-v");
  const infoEl = $("depth-profile-info");
  const setMode = (m) => {
    setProfileMode(m);
    if (btnH) btnH.classList.toggle("active", m === "horizontal");
    if (btnV) btnV.classList.toggle("active", m === "vertical");
  };
  if (btnH) btnH.addEventListener("click", () => setMode("horizontal"));
  if (btnV) btnV.addEventListener("click", () => setMode("vertical"));

  // 3D sahne üzerinde tıklama ile kesit noktası seç
  const viewerEl = document.getElementById("viewer");
  if (viewerEl) {
    const canvas3d = viewerEl.querySelector("canvas");
    if (canvas3d) {
      canvas3d.addEventListener("click", async (e) => {
        // Aynı basış gövde seçimiyse kesit/profil çalışmaz (ölçüm yolu ayrı).
        if (consumeBodyPickClick()) return;
        if (!state.camera || !state.scene) return;
        const rect = canvas3d.getBoundingClientRect();
        const mx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const my = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        const THREE = await import("three");
        const rc = new THREE.Raycaster();
        const mouse = new THREE.Vector2(mx, my);
        rc.setFromCamera(mouse, state.camera);
        const hits = rc.intersectObjects(state.scene.children, true);
        if (hits && hits.length > 0) {
          const pt = hits[0].point;
          const grid = state.csvOverlay?.userData?.csvPoints
            || state.lastAnalysisResult?.fusionGrid
            || [];
          const poolEl = $("csv-pool-size");
          const pool = poolEl ? (Number(poolEl.value) || 30) : 30;
          drawProfile(grid, { x: pt.x, z: pt.z }, getProfileMode(), { poolSizeM: pool, gridRes: 64 });
          if (infoEl) infoEl.textContent = `Nokta: (${pt.x.toFixed(1)}, ${pt.z.toFixed(1)}) — ${getProfileMode() === "horizontal" ? "Yatay" : "Dikey"} kesit`;
        }
      });
    }
  }
}
// 3D ipuçları aç/kapa — tercih kayıtlı ayarlarda saklanır (yeniden başlasa da hatırlanır)
const hintsToggle = $("hints-3d-visible");
// İpucu tercihi başka bir yüzeyden de değişebilir (HİBRİT paneli katman
// düğmesi) — kutu aynı kaynağı yansıtsın.
if (hintsToggle) {
  window.addEventListener("votex:hints-visibility", (ev) => {
    hintsToggle.checked = !!ev?.detail?.visible;
  });
}
if (hintsToggle) {
  hintsToggle.addEventListener("change", async () => {
    const on = hintsToggle.checked;
    setHintsVisible(on);
    logLine(on ? t("msg.hintsShow") : t("msg.hintsHide"), "info");
    try {
      await setHints3dVisible(on);
    } catch (e) {
      console.warn("hints visibility setting:", e);
    }
  });
  // Başlangıç: kayıtlı tercihi uygula
  (async () => {
    try {
      const s = await getAppSettings();
      const on = s?.hints3dVisible ?? s?.hints_3d_visible;
      if (on != null) {
        hintsToggle.checked = !!on;
        setHintsVisible(!!on);
      }
    } catch (e) {
      console.warn("hints visibility load:", e);
    }
  })();
}
bindPreviewZoom();
bindPreviewLayers();
bindMapRuler();
bindRoutePlanner();
bindCompareMode();
bindAnnotations();
// Katman çipleri compact haritayı da tazeler (labels/rings)
window.addEventListener("votex:preview-layers-change", () => {
  if (state.surfaceState) updateCompactMarks(state.surfaceState);
});
desktopModule(() => import("./ui/archive.js")).then((m) => m?.bindArchiveApply((surface) => {
  // Arşivden yeni kayıt = yeni inceleme birimi: açık tur eski kayda aitti.
  stopLabelTour("newRecord");
  return applySurface(surface);
}));
bindFreeDrawPanel();
// 📱 Cihaz bağlantısı (BLE / COM): kutu TEK ve `device-fold` içinde; hangi
// modülde görünürse görünsün bağlı olmalı. Modül yükleyicisine bırakılırsa
// Artemis'te (CSV paneli hiç bağlanmaz) düğmeler ölü kalır.
void import("./ui/deviceLink.js").then((m) => m.bindDeviceLink());
if (isArtemisMode()) {
  // VotexArtemis derlemesinde GÖRÜNTÜ/CSV/HİBRİT modülleri yok: CSV paneli
  // hiç bağlanmaz. LEGACY3DMAG panelini normalde csvPanel bağlar, o yüzden
  // Artemis'te doğrudan bağlıyoruz — seçim/rapor mantığı yine tek yerde
  // (legacyDikPanel) kalır, paralel bir bağlayıcı açılmaz.
  void import("./ui/legacyDikPanel.js").then((m) => m.bindLegacyDikPanel());
} else {
  desktopModule(() => import("./ui/csvPanel.js")).then((m) => m?.bindCsvPanel());
}

// 🗺 Harita okuma scalası (GÖRÜNTÜ sekmesi) — en/boy metre, ayar olarak kalıcı
function mapScaleValue(id) {
  const v = Number($(id)?.value);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/** En/Boy özet satırını tazeler (öneri ön-doldurmasında da kullanılır). */
function renderMapScaleSummary() {
  const summary = $("map-scale-summary");
  if (!summary) return;
  const w = mapScaleValue("map-scale-width");
  const d = mapScaleValue("map-scale-depth");
  summary.textContent = w
    ? `${w} m × ${d ? `${d} m` : t("ops.mapScaleAuto")}`
    : t("ops.mapScaleAuto");
}

function initMapScaleControls() {
  const widthInput = $("map-scale-width");
  const depthInput = $("map-scale-depth");
  if (!widthInput || !depthInput) return;
  let saveTimer = null;
  const scheduleSave = () => {
    renderMapScaleSummary();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const w = mapScaleValue("map-scale-width");
      const d = mapScaleValue("map-scale-depth");
      try {
        await setMapScale(w, d, state.pendingFile?.base64 || null);
      } catch (e) {
        console.warn("map scale save:", e);
      }
      applyLiveMapScale(w, d);
    }, 350);
  };
  widthInput.addEventListener("input", scheduleSave);
  depthInput.addEventListener("input", scheduleSave);
  (async () => {
    try {
      const s = await getAppSettings();
      const w = Number(s?.mapScaleWidthM ?? s?.map_scale_width_m ?? 0);
      const d = Number(s?.mapScaleDepthM ?? s?.map_scale_depth_m ?? 0);
      if (w > 0) widthInput.value = String(w);
      if (d > 0) depthInput.value = String(d);
    } catch (e) {
      console.warn("map scale load:", e);
    }
    renderMapScaleSummary();
  })();
}
initMapScaleControls();

/** Harita seçildiğinde kayıtlı en/boy ölçeğini ön-doldurarak öner. */
async function suggestScaleForPendingFile() {
  const b64 = state.pendingFile?.base64;
  if (!b64) return;
  try {
    const sug = await suggestMapScale(b64);
    const w = Number(sug?.widthM ?? sug?.width_m ?? 0);
    const d = Number(sug?.depthM ?? sug?.depth_m ?? 0);
    if (!(w > 0 || d > 0)) return;
    const wi = $("map-scale-width");
    const di = $("map-scale-depth");
    if (!wi || !di) return;
    wi.value = w > 0 ? String(w) : "";
    di.value = d > 0 ? String(d) : "";
    renderMapScaleSummary();
    try {
      // Genel ayarı da bu haritanın son kullanılan ölçeğiyle eşitle
      await setMapScale(w, d, b64);
    } catch (e) {
      console.warn("map scale sync:", e);
    }
    logLine(
      `📋 Kayıtlı harita ölçeği önerildi: ${w > 0 ? `${w} m` : t("ops.mapScaleAuto")} × ${d > 0 ? `${d} m` : t("ops.mapScaleAuto")}`,
      "info"
    );
  } catch (e) {
    console.warn("map scale suggest:", e);
  }
}

window.addEventListener("votex:pending-file-set", () => {
  // Yeni kare = yeni analiz: önceki sonuç (3B harita/liste/özet/ipuçları)
  // ekrandan kalkar, harita ölçeği önerisi ondan SONRA okunur. Temizlik TEK
  // sözleşmeden geçer (`analysisContract`) — sekmenin kendi kuralı ikinci kez
  // burada yazılmaz.
  // Açık bir doğrulama turu varsa eski kareye aitti: kartlar kalkmadan bitir.
  stopLabelTour("newImage");
  clearAnalysisSurface("image");
  // HİBRİT AYNI görüntüyü girdi olarak okur: yeni kare onun 2D haritasını,
  // obje listesini ve 3B sahnesini de geçersiz kılar. Yalnız GÖRÜNTÜ sekmesi
  // temizlendiği için operatör HİBRİT'te "yeni kare + eski objeler" görüyordu.
  // Modül henüz yüklenmediyse (kayıt yok) çizilmiş bir HİBRİT sonucu da yoktur.
  if (analysisSurface("hybrid")) clearAnalysisSurface("hybrid");
  suggestScaleForPendingFile();
  // Huni adımı: iki yükleme yolu (sürükle-bırak + yerel diyalog) bu tek olaydan
  // geçer. Dosya adı gönderilmez (bkz. `ui/app/analytics.js` kural 3).
  trackEvent(ANALYTICS_EVENTS.imageSelected, { app_mode: APP_MODE });
});

/**
 * En/Boy değişince yüklü yüzeyi yeniden analiz etmeden anında ölçekler.
 * CSV overlay kendi havuz ölçeğini kullandığı için atlanır.
 */
function applyLiveMapScale(widthM, depthM) {
  const surf = state.surfaceState;
  if (!surf || state.csvOverlay) return;
  const next = rescaleSurfacePlan(surf, widthM, depthM);
  if (!next) return;
  applySurface(next, state.confidencePercent / 100, { resetKot: false });
  redrawRuler();
  updatePreviewMarks(next);
  logLine(
    `🗺 Harita okuma scalası uygulandı: ${next.mapWidthM} m × ${next.mapDepthM} m (yeniden analiz yok)`,
    "ok"
  );
}

// ── Hizalama Kontrolleri ──
function rebuildCsvIfNeeded() {
  if (!state.csvData) return;
  import("./viewer/csvOverlay.js").then(({ addCsvOverlayToScene, renderCsvHeatmap }) => {
    addCsvOverlayToScene(state.csvData, {
      poolSizeM: Number(($("csv-pool-size") || {}).value) || 30,
      fitFactor: (Number(($("csv-fit") || {}).value) || 85) / 100,
      gridRes: Number(($("csv-grid-res") || {}).value) || 32,
      sigma: Number(($("csv-sigma") || {}).value) || 2,
      slice: Number(($("csv-depth-slice") || {}).value) || 0,
      sliceCount: Number(($("csv-slice-count") || {}).value) || 8,
      threshold: Number(($("csv-threshold") || {}).value) || 0.9,
      minStrength: Number(($("csv-min-strength") || {}).value) || 0.45,
      undergroundOnly: ($("csv-underground-filter") || {}).checked !== false,
      structures: state.csvStructures,
      surface: state.surface,
    });
    renderCsvHeatmap(state.csvData);
  }).catch(() => {});
}

// Filtre değişikliğinde CSV'yi yeniden oluştur
window.addEventListener("votex:rebuild-csv", () => rebuildCsvIfNeeded());

function updateAlignSliderLabels() {
  const a = state.csvAlignment || {};
  const angEl = $("align-angle-label");
  if (angEl) angEl.textContent = (a.rotation || 0) + "°";
  const sxEl = $("align-scalex-label");
  if (sxEl) sxEl.textContent = (a.scaleX || 1).toFixed(2);
  const szEl = $("align-scalez-label");
  if (szEl) szEl.textContent = (a.scaleZ || 1).toFixed(2);
  const oxEl = $("align-offsetx-label");
  if (oxEl) oxEl.textContent = (a.offsetX || 0).toFixed(1) + " m";
  const ozEl = $("align-offsetz-label");
  if (ozEl) ozEl.textContent = (a.offsetZ || 0).toFixed(1) + " m";
  const statusEl = $("align-status");
  if (statusEl) statusEl.textContent = getAlignmentStatus();
}

// Döndürme butonları
$("align-90")?.addEventListener("click", () => { setRotation(90); rebuildCsvIfNeeded(); updateAlignSliderLabels(); });
$("align-180")?.addEventListener("click", () => { setRotation(180); rebuildCsvIfNeeded(); updateAlignSliderLabels(); });
$("align-270")?.addEventListener("click", () => { setRotation(270); rebuildCsvIfNeeded(); updateAlignSliderLabels(); });
// Ters çevirme butonları
$("align-flip-x")?.addEventListener("click", () => { toggleFlipX(); rebuildCsvIfNeeded(); updateAlignSliderLabels(); });
$("align-flip-z")?.addEventListener("click", () => { toggleFlipZ(); rebuildCsvIfNeeded(); updateAlignSliderLabels(); });
// Serbest açı sliderı
$("align-angle")?.addEventListener("input", (e) => {
  setRotationFree(Number(e.target.value));
  rebuildCsvIfNeeded();
  updateAlignSliderLabels();
});
// Ölçek sliderları
$("align-scalex")?.addEventListener("input", (e) => {
  const sz = Number(($("align-scalez") || {}).value) || 1;
  setScale(Number(e.target.value), sz);
  rebuildCsvIfNeeded();
  updateAlignSliderLabels();
});
$("align-scalez")?.addEventListener("input", (e) => {
  const sx = Number(($("align-scalex") || {}).value) || 1;
  setScale(sx, Number(e.target.value));
  rebuildCsvIfNeeded();
  updateAlignSliderLabels();
});
// Kaydırma sliderları
$("align-offsetx")?.addEventListener("input", (e) => {
  const oz = Number(($("align-offsetz") || {}).value) || 0;
  setOffset(Number(e.target.value), oz);
  rebuildCsvIfNeeded();
  updateAlignSliderLabels();
});
$("align-offsetz")?.addEventListener("input", (e) => {
  const ox = Number(($("align-offsetx") || {}).value) || 0;
  setOffset(ox, Number(e.target.value));
  rebuildCsvIfNeeded();
  updateAlignSliderLabels();
});
// Otomatik sığdırma
$("align-auto-fit")?.addEventListener("click", () => {
  if (!state.csvData) return;
  const bounds = state.csvData.bounds;
  const poolSize = Number(($("csv-pool-size") || {}).value) || 30;
  autoFit(bounds, poolSize, (Number(($("csv-fit") || {}).value) || 85) / 100);
  rebuildCsvIfNeeded();
  updateAlignSliderLabels();
  // Slider'ları güncelle
  const a = state.csvAlignment;
  const angSlider = $("align-angle"); if (angSlider) angSlider.value = a.rotation;
  const sxSlider = $("align-scalex"); if (sxSlider) sxSlider.value = a.scaleX;
  const szSlider = $("align-scalez"); if (szSlider) szSlider.value = a.scaleZ;
});
// Sıfırla
$("align-reset")?.addEventListener("click", () => {
  resetAlignment();
  rebuildCsvIfNeeded();
  updateAlignSliderLabels();
  // Slider'ları sıfırla
  const angSlider = $("align-angle"); if (angSlider) angSlider.value = 0;
  const sxSlider = $("align-scalex"); if (sxSlider) sxSlider.value = 1;
  const szSlider = $("align-scalez"); if (szSlider) szSlider.value = 1;
  const oxSlider = $("align-offsetx"); if (oxSlider) oxSlider.value = 0;
  const ozSlider = $("align-offsetz"); if (ozSlider) ozSlider.value = 0;
});

// ── Karşılaştırma Kontrolleri ──
function updateCompareUI() {
  const st = $("compare-status");
  if (st) {
    st.textContent = compareMode.enabled ? `Aktif: ${compareMode.type}` : 'Kapali';
    st.style.color = compareMode.enabled ? '#3edc8c' : '';
  }
  // Buton vurguları
  ['compare-split','compare-blend','compare-grid','compare-off'].forEach(id => {
    const btn = $(id);
    if (btn) btn.style.borderColor = '';
  });
  if (compareMode.enabled) {
    const activeBtn = $(`compare-${compareMode.type}`);
    if (activeBtn) activeBtn.style.borderColor = '#3edc8c';
  }
}

$("compare-split")?.addEventListener("click", () => {
  setCompareMode('split'); rebuildCsvIfNeeded(); updateCompareUI();
});
$("compare-blend")?.addEventListener("click", () => {
  setCompareMode('blend'); rebuildCsvIfNeeded(); updateCompareUI();
});
$("compare-grid")?.addEventListener("click", () => {
  setCompareMode('grid'); rebuildCsvIfNeeded(); updateCompareUI();
});
$("compare-off")?.addEventListener("click", () => {
  setCompareMode(null); rebuildCsvIfNeeded(); updateCompareUI();
});
$("compare-opacity")?.addEventListener("input", (e) => {
  setBlendOpacity(Number(e.target.value) / 100);
  $("compare-opacity-label").textContent = e.target.value + '%';
  rebuildCsvIfNeeded();
});
$("compare-split-slider")?.addEventListener("input", (e) => {
  setSplitPos(Number(e.target.value) / 100);
  $("compare-split-label").textContent = e.target.value + '%';
  rebuildCsvIfNeeded();
});

// ── DEBUG: Start-up button state ──
console.log('[STARTUP] === ALL CSV BUTTONS ===');
['btn-csv-pick','btn-csv-build','btn-csv-toggle'].forEach(id => {
  const el = document.getElementById(id);
  console.log(`[STARTUP] ${id}: exists=${!!el} disabled=${el?.disabled} display=${el ? getComputedStyle(el).display : 'N/A'}`);
});
console.log('[STARTUP] csvData=', !!state.csvData, 'csvOverlay=', !!state.csvOverlay, 'scene=', !!state.scene);
bindStructureKotApply((id, kotM) => {
  if (!state.surfaceState) return;
  refreshMeshSettings();
  logLine(t("msg.kotLog", { id, sign: kotM >= 0 ? "+" : "", m: kotM.toFixed(1) }), "ok");
  setStatus(t("msg.kotStatus", { id, sign: kotM >= 0 ? "+" : "", m: kotM.toFixed(1) }));
  renderStructureList(state.surfaceState);
});

/**
 * Operatörün ✓ Doğrulandı / ✗ Reddedildi kararı — kayıt TEK yerde
 * (`ui/viewer/structureLabels.js`) tutulur, yazım arşiv paketine yapılır
 * (`surface.json` → `structures.labels`). Etiketli sınama tam bu kaydı okur;
 * panel ikinci bir etiket deposu (localStorage vb.) açmaz.
 *
 * Aynı düğmeye ikinci basış kararı GERİ ALIR (yanlış işaret kalmasın).
 */
/**
 * Kararın YAZIMI — kart düğmesi de doğrulama turu da buradan geçer (tek yol):
 * aynı düğmeye ikinci basış kararı geri alır, arşiv paketine yazılır.
 *
 * Üç kimlik biçimi vardır:
 *   · GÖRÜNTÜ yapısı: `focusId` + kartın taşıdığı ölçülen normalize çapa.
 *   · CSV dilim yapısı / füzyon tespiti: HİBRİT `measure` gönderir — kaynak ·
 *     girdi parmak izi · tür · ÖLÇÜLEN merkez (kaynak birimi) + çerçeve.
 *     Sıra/index kimliğe GİRMEZ; yeniden analizde karar aynı tespite döner
 *     (`structureLabelMatch`) ve girdi değişirse BAŞKA veriye taşınmaz.
 *
 * @param {string} focusId — görünüm bağı (GÖRÜNTÜ'de kalıcı, tespitte indeksli)
 * @param {"confirmed"|"rejected"} status
 * @param {Object|null} [measureOverride] — `{nx, ny}` ya da tespit kimliği
 */
function applyStructureVerdict(focusId, status, measureOverride = null) {
  const surface = state.surfaceState;
  if (!surface?.structures) {
    setStatus("Saha doğrulaması yazılamadı: arşiv kaydı yok");
    return;
  }
  const measure = measureOverride && typeof measureOverride === "object" ? measureOverride : null;
  const source = String(measure?.source || "");
  const kind = String(measure?.kind || String(focusId).split("-")[0]);
  const card = source
    ? null
    : [...document.querySelectorAll(".sc-verdict-btn[data-focus-id]")]
        .find((el) => el.dataset.focusId === focusId && el.dataset.verdict === status);
  // Çağıran ÖLÇÜLEN merkezi verebilir (HİBRİT satırı kartından yazar: orada
  // GÖRÜNTÜ kartı dom'da olmayabilir). Verilmezse kartın kendi çapası okunur.
  const anchor = measure
    ? { nx: measure.nx ?? null, ny: measure.ny ?? null }
    : {
        nx: card?.dataset.nx === "" || card?.dataset.nx == null ? null : Number(card.dataset.nx),
        ny: card?.dataset.ny === "" || card?.dataset.ny == null ? null : Number(card.dataset.ny),
      };
  const labels0 = surface.structures.labels || [];
  const identity = source
    ? {
        source,
        kind,
        input: String(measure?.input || ""),
        x: measure?.x ?? null,
        y: measure?.y ?? null,
        frame: measure?.frame ?? null,
      }
    : null;
  const current = identity
    ? structureLabelMatch(labels0, identity)
    : structureLabelOf(labels0, focusId);
  const record = identity
    ? structureLabelRecord({
        focusId,
        kind,
        status,
        ...identity,
        widthM: measure?.widthM ?? null,
        lengthM: measure?.lengthM ?? null,
      })
    : structureLabelRecord({ focusId, kind, anchor, status });
  if (!record) {
    setStatus(
      identity
        ? "Doğrulama yazılmadı: tespit kimliği eksik (girdi parmak izi / ölçülen merkez / çerçeve)"
        : "Doğrulama yazılmadı: karar veya yapı kimliği geçersiz"
    );
    logLine("Doğrulama yazılmadı: kimlik doğrulanamadı", "err");
    return;
  }
  // Geri alma ÖNCEKİ kaydın kimliğiyle yapılır (tespit yeniden analizde yeni
  // odak kimliği alsa da karar tek kayıttır; kopya açılmaz).
  const labels = current?.status === status
    ? clearStructureLabel(labels0, current.focusId)
    : setStructureLabel(labels0, record);
  surface.structures.labels = labels;
  renderStructureList(surface);
  // HİBRİT satırları/kartı AYNI kaydı gösterir: tazeleme olayla yayılır
  // (ikinci bir etiket deposu/tazeleme yolu yok).
  try {
    window.dispatchEvent(new CustomEvent(STRUCTURE_LABEL_EVENT, { detail: { focusId, status, labels } }));
  } catch {
    /* olay yayılamazsa karar yine yazıldı; yalnız HİBRİT görünümü eski kalır */
  }
  void persistStructureLabels(labels);
}
bindStructureVerdictApply(applyStructureVerdict);
// HİBRİT sekmesi de karar verebilir — YAZIM yine bu fonksiyondan geçer.
desktopModule(() => import("./hybrid/unifiedPanel.js")).then((m) => m?.setStructureVerdictWriter(applyStructureVerdict));

/** Kararı arşiv kaydına yazar; paket yoksa/başarısızsa DÜRÜSTÇE söyler. */
async function persistStructureLabels(labels) {
  const summary = formatStructureLabelSummary(labels);
  const archiveId = state.currentArchiveId;
  if (!archiveId) {
    setStatus(`Saha doğrulaması bu oturumda — arşiv kaydı yok, pakete yazılamadı (${summary || "karar yok"})`);
    logLine("Doğrulama kaydedilemedi: arşiv kaydı yok", "err");
    return false;
  }
  try {
    await setStructureLabels(archiveId, labels);
    setStatus(`Saha doğrulaması pakete yazıldı · ${summary || "karar yok"}`);
    logLine(`Doğrulama pakete yazıldı · ${summary}`, "ok");
    return true;
  } catch (err) {
    setStatus(`Doğrulama pakete YAZILAMADI: ${err}`);
    logLine(`Doğrulama yazım hatası: ${err}`, "err");
    return false;
  }
}

/**
 * Doğrulama turu (toplu inceleme): EKRANDAKİ kartları sırayla gezer, her
 * kararı `applyStructureVerdict`e verir — kart düğmesiyle aynı yol, aynı arşiv
 * yazımı. Turun kendi etiket deposu yoktur; işaretli kart turda sorulmaz.
 */
const labelTour = createLabelTour({
  root: () => document.getElementById("structure-list"),
  onVerdict: (focusId, status) => applyStructureVerdict(focusId, status),
  onFocus: (focusId) => {
    try {
      focusStructure(focusId);
    } catch {
      /* odak süslemesi turu durdurmaz */
    }
  },
  onProgress: (p) => renderTourState(p),
  onEnd: (summary) => {
    renderTourState({ active: false, text: "" });
    // Pakete yazılamadıysa tur özeti bunu GİZLEMEZ: `persistStructureLabels`
    // kararı yazamadığında söylüyordu, özet satırı onun üstüne yazıyordu.
    const text = state.currentArchiveId
      ? formatTourSummary(summary)
      : `${formatTourSummary(summary)} — arşiv kaydı yok, kararlar pakete yazılamadı`;
    setStatus(text);
    logLine(text, summary.reason === "complete" && state.currentArchiveId ? "ok" : "info");
  },
});

/** Tur durum satırı TEK yerde: düğme + ilerleme metni (ikinci sayaç yok). */
function renderTourState(p = {}) {
  const btn = $("btn-structure-tour");
  if (btn) {
    btn.classList.toggle("active", !!p.active);
    btn.setAttribute("aria-pressed", p.active ? "true" : "false");
    btn.textContent = p.active ? "■ Turu bitir" : "▶ Doğrulama turu";
    btn.title = p.active ? TOUR_HINT : "Yapıları klavyeyle sırayla işaretle";
  }
  const el = $("structure-tour-status");
  if (el) el.textContent = p.active ? `${p.text} · ${TOUR_HINT}` : "";
}

/** Açık turu bitirir (yeni kare seçildiğinde kuyruk eski kareye aittir). */
function stopLabelTour(reason = "stopped") {
  if (!labelTour?.active) return;
  labelTour.stop(reason);
}

$("btn-structure-tour")?.addEventListener("click", (ev) => {
  ev.preventDefault();
  if (labelTour.active) {
    labelTour.stop();
    return;
  }
  // Diğer yüzeyin turu açıksa kapanır: karar tuşları tek turundur.
  try {
    window.dispatchEvent(new CustomEvent(STRUCTURE_TOUR_EVENT, { detail: { tour: "image" } }));
  } catch {
    /* olay yayılamazsa tur yine çalışır */
  }
  if (!labelTour.start()) {
    setStatus("Tur: işaretlenecek yapı yok — liste boş ya da hepsi işaretlenmiş");
  }
});

// HİBRİT turu başlarsa GÖRÜNTÜ turu kapanır (aynı tuşları iki tur okumaz).
window.addEventListener(STRUCTURE_TOUR_EVENT, (ev) => {
  if (ev?.detail?.tour === "image") return;
  stopLabelTour("otherTour");
});

// Tur tuşları YAKALAMA evresinde okunur: kart Enter'ı ve kısayollar turu
// bozmasın (tur aktifken tuş turun, değilse hiçbir şey değişmez).
window.addEventListener(
  "keydown",
  (ev) => {
    if (!labelTour.active) return;
    if (!labelTour.handleKey(ev)) return;
    ev.preventDefault();
    ev.stopPropagation();
  },
  true
);

bindMapHintsPanel({
  onSurface: (surface) => applySurface(surface),
  onLog: (msg, kind) => {
    logLine(msg, kind || "info");
    setStatus(msg);
  },
});
desktopModule(() => import("./ui/archive.js")).then((m) => m?.bindArchiveUi());
refreshMapHintsPanel();
startUpdateMonitor();
bindDtaGuide();
startDtaLinkMonitor();
desktopModule(() => import("./ui/dtaChatPanel.js")).then((m) => m?.bindDtaChatPanel());
// Cihaz profili varsayılanı moda bağlıdır (dtaChatPanel → defaultDeviceProfileFor):
// VotexArtemis derlemesi LEGACY3DMAG profiliyle açılır ve DTA'ya bildirir.
startSoilMonitor();
startThroughRedMonitor({
  onSurface: (surface) => applySurface(surface),
});
startProbEngineMonitor();

// ── Manyetik Zemin Haritası Kontrolleri ──
import("./viewer/groundMagneticOverlay.js").then((mod) => {
  const chk = document.getElementById("mag-ground-toggle");
  const slider = document.getElementById("mag-ground-opacity");
  const valLabel = document.getElementById("mag-ground-opacity-val");
  const optionsEl = document.getElementById("mag-ground-options");
  const modeSelect = document.getElementById("mag-ground-mode");
  const arrowsCheck = document.getElementById("mag-ground-arrows");
  const contoursCheck = document.getElementById("mag-ground-contours");
  const autoScaleCheck = document.getElementById("mag-ground-auto-scale");
  const scaleLowInput = document.getElementById("mag-ground-scale-low");
  const scaleHighInput = document.getElementById("mag-ground-scale-high");
  const rebuild = () => {
    if (state.csvOverlay && state.showMagneticGround) {
      mod.updateGroundMagneticOverlay(state.csvOverlay, state.surfaceState);
    }
  };
  if (chk) {
    chk.addEventListener("change", () => {
      const on = chk.checked;
      mod.toggleMagneticGround(on);
      if (optionsEl) optionsEl.style.display = on ? "flex" : "none";
      // CSV yüklüyse yeniden oluştur
      if (on) rebuild();
    });
  }
  if (modeSelect) {
    modeSelect.addEventListener("change", () => {
      mod.setMagneticOverlayMode(modeSelect.value);
      rebuild();
    });
  }
  if (arrowsCheck) {
    arrowsCheck.addEventListener("change", () => {
      mod.setMagneticOverlayArrows(arrowsCheck.checked);
    });
  }
  if (contoursCheck) {
    contoursCheck.addEventListener("change", () => {
      mod.setMagneticOverlayContours(contoursCheck.checked);
    });
  }
  if (autoScaleCheck) {
    autoScaleCheck.addEventListener("change", () => {
      state.magneticOverlayAutoScale = autoScaleCheck.checked;
      if (scaleLowInput) scaleLowInput.disabled = autoScaleCheck.checked;
      if (scaleHighInput) scaleHighInput.disabled = autoScaleCheck.checked;
      rebuild();
    });
  }
  const updateManualScale = () => {
    const low = Number(scaleLowInput?.value);
    const high = Number(scaleHighInput?.value);
    state.magneticOverlayScaleLow = Number.isFinite(low) ? low : null;
    state.magneticOverlayScaleHigh = Number.isFinite(high) ? high : null;
    rebuild();
  };
  scaleLowInput?.addEventListener("change", updateManualScale);
  scaleHighInput?.addEventListener("change", updateManualScale);
  if (slider) {
    slider.addEventListener("input", () => {
      const v = Number(slider.value) / 100;
      mod.setMagneticOverlayOpacity(v);
      if (valLabel) valLabel.textContent = slider.value + "%";
    });
  }
  // CSV yüklendiğinde kontrolleri göster
  const ctrlEl = document.getElementById("mag-ground-controls");
  if (ctrlEl) {
    // CSV yüklendiğinde göster, kaldırınd gizle
    const observer = new MutationObserver(() => {
      if (state.csvOverlay) ctrlEl.style.display = "block";
      else ctrlEl.style.display = "none";
    });
    // Basit polling — state.csvOverlay değişimi için
    const checkCsv = setInterval(() => {
      const hasCsv = !!state.csvOverlay;
      if (ctrlEl.style.display !== (hasCsv ? "block" : "none")) {
        ctrlEl.style.display = hasCsv ? "block" : "none";
      }
    }, 1000);
    // Cleanup için sayfadan ayrılınca
    window.addEventListener("beforeunload", () => clearInterval(checkCsv));
  }
}).catch(() => {});

// ── GPS Koordinat Desteği ──
import("./viewer/gpsTransform.js").then((gpsMod) => {
  const btnSet = document.getElementById("btn-gps-set");
  const btnClear = document.getElementById("btn-gps-clear");
  const latInput = document.getElementById("gps-lat");
  const lonInput = document.getElementById("gps-lon");
  const localXInput = document.getElementById("gps-local-x");
  const localZInput = document.getElementById("gps-local-z");
  const statusEl = document.getElementById("gps-status");
  const resultEl = document.getElementById("gps-result");

  function updateGpsStatus() {
    const s = gpsMod.getGpsState();
    if (s.active) {
      const coords = `<b>${s.gpsRef.lat.toFixed(6)}°N, ${s.gpsRef.lon.toFixed(6)}°E</b>`;
      statusEl.innerHTML = `✅ Referans aktif: ${coords}`;
      statusEl.style.color = "#3edc8c";
      // KÖKEN (kaynak + yaş + belirsizlik) TEK kaynaktan yazılır; modül
      // yüklenemezse "kaynak yazılmadı" denir — kaynak UYDURULMAZ.
      import("./konum/internetLocation.js")
        .then((m) => {
          statusEl.innerHTML = `✅ Referans aktif: ${coords} · ${m.gpsReferenceText(s.reference)}`;
        })
        .catch(() => {
          statusEl.innerHTML = `✅ Referans aktif: ${coords} · kaynak yazılmadı`;
        });
    } else {
      statusEl.innerHTML = "⚠ GPS referansı ayarlanmadı";
      statusEl.style.color = "#e85858";
    }
  }

  // Referans başka yüzeyden de değişebilir (SİSTEM → Konum (internet) →
  // "GPS referansına aktar"); tek olayla bu panel tazelenir.
  window.addEventListener(gpsMod.GPS_REFERENCE_EVENT, updateGpsStatus);

  if (btnSet) {
    btnSet.addEventListener("click", () => {
      const lat = parseFloat(latInput?.value);
      const lon = parseFloat(lonInput?.value);
      if (isNaN(lat) || isNaN(lon)) {
        statusEl.innerHTML = "❌ Geçerli enlem/boylam girin";
        statusEl.style.color = "#e85858";
        return;
      }
      const localX = parseFloat(localXInput?.value) || 0;
      const localZ = parseFloat(localZInput?.value) || 0;
      // Bu panel OPERATÖR girdisidir: köken "operatör girdisi — doğrulanmadı".
      gpsMod.setGpsReference(
        { lat, lon },
        { x: localX, z: localZ },
        { source: "manual", at: Date.now() },
      );
      window.__gpsMod = gpsMod;
      updateGpsStatus();
      // Sonuç göster
      if (resultEl) {
        resultEl.style.display = "block";
        const testLocal = gpsMod.localToGps(localX, localZ);
        const dms = gpsMod.toDMS;
        resultEl.innerHTML = [
          `📍 <b>${dms(lat, 'lat')}, ${dms(lon, 'lon')}</b>`,
          `Lokal: X=${localX} m, Z=${localZ} m`,
          `Google Maps: <a href="${gpsMod.googleMapsUrl(lat, lon)}" target="_blank" style="color:#7ec8e8;"> Aç</a>`,
        ].join("<br>");
      }
    });
  }
  if (btnClear) {
    btnClear.addEventListener("click", () => {
      gpsMod.clearGpsReference();
      updateGpsStatus();
      if (resultEl) resultEl.style.display = "none";
    });
  }
}).catch(() => {});

// ── Konum (internet): bilgisayarın konumu + yön (SİSTEM → NET) ──
// Kaynak yalnız masaüstünde yüklenir; panel açılışta ağ isteği YAPMAZ.
// `desktop` bayrağı: masaüstü WebView tarayıcı konumu iznini isteyemez — panel
// not/satırı bunu söyler (tarayıcı görünümünde varsayılan `false`).
desktopModule(() => import("./konum/internetLocationPanel.js"))
  .then((m) => m?.bindInternetLocationPanel({ desktop: isTauriRuntime() }));

// Tree section animasyonlu açılış/kapanış
initTreeAnimations();

// Touch cihazlarda panel scroll iyileştirmesi
initTouchScroll();

const dropzone = $("dropzone");
// Sadece butona tıklayınca dosya dialogu açılır — dropzone'a tıklama devre dışı
["dragenter", "dragover"].forEach((evt) => {
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.add("dragover");
  });
});
["dragleave", "drop"].forEach((evt) => {
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
  });
});
dropzone.addEventListener("drop", (e) => {
  const file = e.dataTransfer?.files?.[0];
  if (file) setPendingFile(file);
});

logLine(t("msg.sysReady"), "ok");
setStatus(t("status.readyHint"));
initHeartbeat();
heartbeatSet("GÖRÜNTÜ · DTA");
bindStagePaneControls({ getTab: () => activeModule(), onLayoutChange: () => import("./viewer/scene.js").then(({ onResize }) => onResize()) }); // 3D alanı için sol/sağ/DTA panellerini aç-kapat
bindVoxelRadarControls({ get: (id) => $(id), setStatus }); // Ultra-HD 3B Voksel / Radar denetleyicisi
// SAHA KATMANI (K1+K2): yalnız dokunmatik + dar ekranda 3B ilk ekranı alır ve
// rayda CANLI 3D kalır (`ui/app/fieldMode.js`). Masaüstünde medya eşleşmez →
// `data-saha` YAZILMAZ, CSS bloğu hiç uygulanmaz. Ray ilk modülü uyguladıktan
// SONRA CANLI 3D'ye çekilir: sıra belirsizliği bırakma (iki yarışan setModule).
// Saha/tablet kipinde ray YALNIZ CANLI 3D + 3D RADAR'ı tanır: açılışta başka
// bir modül (kayıtlı sekme) yüklenirse CSV/LEGACY zinciri de inerdi — hafiflik
// ölçümü bunu buldu. İki ekran da aynı canlı ölçüm hattını kullanır.
bindModuleRail(sahaMode ? { start: FIELD_MODULE, only: FIELD_MODULES } : {}).then(() => {
  if (sahaMode) setModule(FIELD_MODULE);
});
// SİSTEM → Arayüz: kayıtlı belleği sil + varsayılan durumu HEMEN uygula
// (bölümler kapalı, varsayılan sekme). Bellek/durum kuralları tek kaynakta.
// Masaüstü SİSTEM paneli: saha kipinde bu modül hiç inmez.
desktopModule(() => import("./ui/uiMemoryControl.js")).then((m) =>
  m?.bindUiMemoryReset({
    defaultLabel: moduleInfo(defaultModuleFor())?.label || "",
    onAfterReset: () => {
      applyRightPanelFoldMemory();
      setModule(defaultModuleFor());
    },
  })
);
// SİSTEM → Arayüz: belleğin NE TUTTUĞUNU göster (canlı döküm + kopyalanabilir
// tanı metni). Kayıt tek kaynaktan (`readUiMemory`) okunur, etiketler çekirdekten
// (appMode / worldLayers) gelir — burada ikinci bir bellek okuması yazılmaz.
desktopModule(() => import("./ui/uiMemoryControl.js")).then((m) =>
  m?.bindUiMemoryDiagnostics({
    appLabel: appLabelFor(),
    getVersion: getAppVersion,
    defaultModule: defaultModuleFor(),
    defaultLabel: moduleInfo(defaultModuleFor())?.label || "",
  })
);
// SİSTEM → Tablet bağlantısı: sahada üç kontrol (sayfa 1421 · köprü 1422 ·
// güvenlik duvarı kuralı) tek düğmeyle. Ölçüm Rust'tan gelir, hüküm metni tek
// kaynaktan (`tabletCheckText`) — burada ikinci bir hazırlık kuralı yok.
bindTabletCheck();
dismissBootSplash(t("boot.ready"));
wireLicenseUi();
// ── ÜRÜN ANALİTİĞİ (PostHog) ──
// Rıza yüzeyi SİSTEM → Arayüz'dedir; onay yoksa SDK yüklenmez ve hiçbir olay
// gitmez. Anahtar yoksa modül kapalı kalır ve panel bunu söyler (sahte "açık"
// durum yazılmaz). Sürüm/yerel ayar yalnız kimlik özelliğidir, kişisel veri
// değildir.
const analyticsVersion = await getAppVersion().catch(() => null);
bindAnalyticsConsentControl({
  version: analyticsVersion,
  locale: getLocale(),
  notify: setStatus,
});
await startProductAnalytics({ version: analyticsVersion, locale: getLocale() });

onLocaleChange(() => {
  logLine(t("msg.langSet", { lang: getLocale().toUpperCase() }), "ok");
  updateShotHint();
  updateSoilHint();
  updateThroughRedHint();
  refreshLicenseBadge();
  refreshDtaLink();
  refreshProbEngine?.();
  syncPoolButtons();
  desktopModule(() => import("./ui/archive.js")).then((m) => m?.refreshArchiveList());
  refreshMapHintsPanel();
  refreshUpdateStatus?.();
  const fn = $("file-name");
  if (fn && !state.pendingFile) fn.textContent = t("ops.noFile");
  if (state.surfaceState) {
    applySurface(state.surfaceState, undefined, { resetKot: false });
  } else {
    resetIntelSummary();
    const host = $("structure-list");
    if (host) host.innerHTML = `<p class="hint">${t("list.empty")}</p>`;
    const stats = $("surface-stats");
    if (stats) stats.textContent = "—";
    renderFreeDrawPanel();
  }
  setStatus(state.surfaceState ? t("msg.ready3d", { view: (state.surfaceState.viewMode || state.surfaceState.view_mode) === "side" ? t("stats.side") : t("stats.top") }) : t("status.readyHint"));
});

// ── Oturum Kaydet/Yükle ──
initShortcutHelp();
startAutoSave();

// Otomatik kaydı yükle (varsa)
if (loadAutoSave()) {
  logLine("Otomatik kayıt yüklendi", "info");
  // Oturumdan gelen boşluk işaretleri CSV paneli bağlandıktan SONRA çizilir.
  refreshVoidSlice();
}

// Kaydet butonu
$("session-save")?.addEventListener("click", () => {
  const name = prompt("Oturum adı:", "Saha Çekimi");
  if (name) {
    const snap = saveSession(name);
    setStatus(`Oturum kaydedildi: ${snap.name}`);
    logLine(`Oturum kaydedildi: ${snap.name}`, "info");
    renderSessionList();
  }
});

// Oturum listesini göster
function renderSessionList() {
  const host = $("session-list");
  if (!host) return;
  const sessions = listSessions();
  if (!sessions.length) {
    host.innerHTML = `<p style="font-size:11px;color:var(--muted,#666);padding:4px 0;">Kayıtlı oturum yok</p>`;
    return;
  }
  host.innerHTML = sessions.map((s) => {
    const flags = (s.hasSurface ? "[S]" : "") + (s.hasCsv ? "[C]" : "");
    return `<div style="display:flex;align-items:center;gap:6px;padding:4px 6px;border-radius:4px;background:var(--bg-hover,#1a1a3a);margin-bottom:2px;font-size:11px;">` +
      `<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;" title="Yukle: ${s.name}">${s.name}</span>` +
      `<span style="color:var(--muted,#666);font-size:10px;">${flags}</span>` +
      `<button class="btn-sess-load" data-id="${s.id}" style="background:none;border:none;color:var(--accent,#00ff88);cursor:pointer;font-size:12px;">Y</button>` +
      `<button class="btn-sess-del" data-id="${s.id}" style="background:none;border:none;color:#ff4444;cursor:pointer;font-size:12px;">X</button>` +
      `</div>`;
  }).join("");
  // Yükleme
  host.querySelectorAll(".btn-sess-load").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      if (loadSession(id)) {
        setStatus("Oturum yüklendi");
        logLine("Oturum yüklendi", "info");
        if (state.surfaceState) applySurface(state.surfaceState);
        refreshVoidSlice();
      }
    });
  });
  // Silme
  host.querySelectorAll(".btn-sess-del").forEach((btn) => {
    btn.addEventListener("click", () => {
      deleteSession(btn.dataset.id);
      renderSessionList();
    });
  });
}
renderSessionList();

// Dışa aktar butonu
$("session-export")?.addEventListener("click", () => {
  const json = exportSessionJson();
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `votex-session-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  setStatus("Oturum dışa aktarıldı");
});

// AI Paneli
initAIPanel();

// Kısayol yardımı butonu
$("btn-shortcut-help")?.addEventListener("click", toggleShortcutHelp);

// ── 3D Ölçüm Modu Entegrasyonu ──
$("btn-measure-start")?.addEventListener("click", () => {
  startMeasurement();
  setStatus("Ölçüm modu açık — 3D sahneye tıklayın");
  $("btn-measure-start").style.display = "none";
  $("btn-measure-stop").style.display = "";
});
$("btn-measure-stop")?.addEventListener("click", () => {
  stopMeasurement();
  setStatus("Ölçüm modu kapatıldı");
  $("btn-measure-start").style.display = "";
  $("btn-measure-stop").style.display = "none";
  $("measure-result").textContent = "";
});
// Measurement tool click handler'ı 3D canvas'a bağla
const viewerEl3d = $("viewer");
if (viewerEl3d) {
  const canvasMeas = viewerEl3d.querySelector("canvas");
  if (canvasMeas) {
    canvasMeas.addEventListener("click", async (e) => {
      if (!isMeasuring() || !state.camera || !state.scene) return;
      const rect = canvasMeas.getBoundingClientRect();
      const mx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const my = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const THREE = await import("three");
      const rc = new THREE.Raycaster();
      const mouse = new THREE.Vector2(mx, my);
      rc.setFromCamera(mouse, state.camera);
      const hits = rc.intersectObjects(state.scene.children, true);
      if (handleMeasurementClick(hits)) {
        const result = getMeasurementResult();
        if (result) setStatus(`Ölçüm: ${result.text}`);
      }
    });
  }
}

// ── Veri Filtreleme Paneli ──
bindFilterPanel();
window.addEventListener("votex:highlight-detection", (event) => {
  const id = event.detail?.id;
  if (!id || !state.csvData || !state.csvStructures) return;
  const entry = state.structureTargets?.[id];
  if (entry?.csvKind != null && entry.csvIndex != null) {
    state.csvHighlightDet = { type: entry.csvKind, idx: entry.csvIndex };
    window.dispatchEvent(new CustomEvent("votex:rebuild-csv"));
  }
});
window.addEventListener("votex:filter-change", () => {
  if (state.surfaceState) {
    logLine("Filtre değişikliği — sahne yeniden oluşturuluyor", "info");
    // Filtre uygulanırsa mevcut analizi yeniden çalıştır
    if (state.csvData) {
      window.dispatchEvent(new CustomEvent("votex:rebuild-csv"));
    }
  }
});

// ── Anomali Kümeleme ──
const clusterBtn = $("cluster-run");
if (clusterBtn) {
  clusterBtn.addEventListener("click", () => {
    if (!state.surfaceState) return;
    const chambers = state.surfaceState.chambers || [];
    const tunnels = state.surfaceState.tunnels || [];
    const metals = state.surfaceState.metals || [];
    if (chambers.length + tunnels.length + metals.length < 2) {
      setStatus("Kümeleme için en az 2 yapı gerekli");
      return;
    }
    const clusters = clusterStructures(chambers, tunnels, metals, { eps: 8, minPts: 2 });
    const resultEl = $("cluster-result");
    if (resultEl) resultEl.innerHTML = formatClusterHTML(clusters);
    const badge = $("cluster-count");
    if (badge) {
      badge.textContent = clusters.length;
      badge.style.display = clusters.length > 0 ? "" : "none";
    }
    setStatus(`Kümeleme tamamlandı: ${clusters.length} küme bulundu`);
  });
}

// ── Toplu DTA İşleme ──
initBatchDta();
const batchBadge = $("batch-dta-count");
if (batchBadge) {
  // Batch state değişikliğini izle
  setInterval(() => {
    const count = batchState.files.length;
    batchBadge.textContent = count;
    batchBadge.style.display = count > 0 ? "" : "none";
  }, 2000);
}

// ── Metal Alarm Kontrolleri ──
{
  const enabledCb = $("alarm-enabled");
  const soundCb = $("alarm-sound");
  const volSlider = $("alarm-volume");
  const intervalSlider = $("alarm-interval");
  const speedSlider = $("alarm-speed");
  const testBtn = $("alarm-test");
  const statusEl = $("alarm-status");
  const badgeEl = $("alarm-badge");

  if (enabledCb) {
    enabledCb.addEventListener("change", () => {
      metalAlarm.toggle();
      if (statusEl) {
        const s = metalAlarm.getState();
        statusEl.textContent = s.enabled
          ? `Durum: Aktif — ${s.activeSpheres} metal algılandı`
          : "Durum: Kapalı";
      }
    });
  }
  if (soundCb) {
    soundCb.addEventListener("change", () => {
      metalAlarm.toggleSound();
    });
  }
  const soundStyleSelect = $("alarm-sound-style");
  if (soundStyleSelect) {
    soundStyleSelect.addEventListener("change", () => {
      metalAlarm.setSoundStyle(soundStyleSelect.value);
    });
  }
  if (volSlider) {
    volSlider.addEventListener("input", () => {
      metalAlarm.setVolume(Number(volSlider.value) / 100);
    });
  }
  if (intervalSlider) {
    intervalSlider.addEventListener("input", () => {
      metalAlarm.setInterval(Number(intervalSlider.value));
    });
  }
  if (speedSlider) {
    speedSlider.addEventListener("input", () => {
      metalAlarm.setFlashSpeed(Number(speedSlider.value) / 10);
    });
  }
  if (testBtn) {
    testBtn.addEventListener("click", () => {
      metalAlarm.testBeep();
      testBtn.textContent = "🔔 Çalındı!";
      setTimeout(() => { testBtn.textContent = "🔔 Test Ses"; }, 1200);
    });
  }
}

/**
 * Touch cihazlarda panel scroll zincirleme engelleme
 * ve overscroll-glow efekti.
 */
function initTouchScroll() {
  // Sadece touch cihazlarda aktif
  if (!window.matchMedia("(pointer: coarse)").matches) return;

  const panels = [".panel-intel", ".panel-ops"].map((sel) => $(sel)).filter(Boolean);

  for (const panel of panels) {
    // Scroll zincirleme: panel dolduğunda üst element kaymasın
    panel.addEventListener("touchmove", (e) => {
      const { scrollTop, scrollHeight, clientHeight } = panel;
      const atTop = scrollTop <= 0;
      const atBottom = scrollTop + clientHeight >= scrollHeight - 2;
      const scrollingUp = e.touches[0]?.clientY > (panel._lastTouchY || e.touches[0].clientY);
      const scrollingDown = !scrollingUp;

      // Üstte yukarı kaydırma veya altta aşağı kaydırma → zinciri kes
      if ((atTop && scrollingUp) || (atBottom && scrollingDown)) {
        e.preventDefault();
      }

      panel._lastTouchY = e.touches[0]?.clientY || 0;
    }, { passive: false });

    // Touch başlangıç konumunu kaydet
    panel.addEventListener("touchstart", (e) => {
      panel._lastTouchY = e.touches[0]?.clientY || 0;
    }, { passive: true });
  }
}

// ── ⚡ AUTO — Akıllı Ayarlar ──
// Veri kaynaklarını panele ver; buton bağlanır. Görsel veya CSV yüklendiğinde çalışır.
// GÖRÜNTÜ/CSV panellerine ait araçlar: saha kipinde indirilmez.
desktopModule(() => import("./ui/autoTunePanel.js")).then((m) =>
  m?.bindAutoTune(() => ({
    imageBase64: state.pendingFile?.base64 || null,
    csvData: state.csvData || null,
  }))
);
// Dil değişince kartı sıfırla (i18n anahtarları yeniden yazılır)
onLocaleChange(() => {
  desktopModule(() => import("./ui/autoTunePanel.js")).then((m) => m?.hideCard());
});

// ── Boşta 3B ısıtma ──
// İlk CANLI 3B açılışının gölgelendirici derlemesini TIKLAMA KARESİNDEN çıkarır
// (ölçüm ve gerekçe `ui/viewer/warmViewer.js`); saha kipinde kendini atlar.
import("./viewer/warmViewer.js").then((m) => m.scheduleIdleViewerWarm());
