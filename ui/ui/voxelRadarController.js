/**
 * voxelRadarController.js — Ultra-HD 3B Voksel / Radar Kullanıcı Arayüzü Denetleyicisi.
 *
 * Buton tıklamaları, HUD telemetri güncellemeleri, slider kontrolleri ve
 * kamera ön ayarlarını yönetir.
 *
 * VERİ KAYNAĞI TEK YERDE: `state.voxelRadarSource`
 *   · "live"  → CANLI 3D analizinin ÖLÇÜLEN derinlik hücreleri (varsayılan)
 *   · "sim"   → Tur 83 eğitim/asimilasyon alanı (uydurma; açıkça seçilir)
 *   · "legacy"→ eski DİK 2B ızgara (varsa)
 * Ölçüm yokken canlı kaynak BOŞ kalır; HUD "0" yazar, uydurma dolgu çizilmez.
 */

import * as THREE from "three";
import { state } from "../app/state.js";
import { ensureViewer, invalidate } from "../viewer/scene.js";
import { STRUCTURE_COLORS } from "../hybrid/structureMeshes.js";
import {
  DETECTION_CLASS_KEYS,
  detectionCardModel,
  detectionClassWord,
  formatDetectionClassCounts,
} from "../hybrid/detectionClass.js";
import {
  addVoxelRadar,
  removeVoxelRadar,
  toggleVoxelRadar,
  isVoxelRadarActive,
  updateVoxelRadarUniforms,
  updateVoxelRadarPosition,
  getVoxelRadarStats,
  VOXEL_MODES,
} from "../viewer/voxelRadarEngine.js";
import { depthBandLegendText, depthCellsFromAnalysis, frameExtent, measuredExtent } from "../viewer/voxelDepthCloud.js";
// Derinlik birimi sözcüğü TEK kaynak ("m" yalnız metre kanıtı varsa).
import { depthUnitWord, normaliseDepthUnit } from "../hybrid/objectSummary.js";
// MODÜL STANDARDI: HUD + odak derinlik ölçeği CANLI 3B ile aynı kapıdan.
import { showStageDepthFocus } from "./stageDepthFocus.js";
import { createRadarDepthLedger, resetRadarDepthLedger, updateRadarDepthLedger } from "../live/radarDepthLedger.js";
import { fieldModeOn } from "../app/fieldMode.js";
import {
  radarFieldDepthBands,
  radarFieldFocusLabel,
  radarFieldSliceLabel,
} from "./radarField.js";

let _hudInterval = null;
let _relayRowsTimer = null;
let _cameraLockTimer = null;
let _lastFrame = 0;
let _lastFpsTime = performance.now();
let _fps = null;
let _selectedAnomaly = null;
let _selectionBound = false;
/** Saha odak modu: ilk saha açılışında açık, düğmeyle kapanır. */
let _fieldFocus = true;
let _fieldFocusInitialized = false;
/** Seçili saha dilimi; `null` = tüm derinlik. */
let _fieldSlice = null;

const MODE_BUTTONS = Object.freeze([
  { id: "btn-voxel-mode-pointcloud", mode: VOXEL_MODES.POINTCLOUD },
  { id: "btn-voxel-mode-volumetric", mode: VOXEL_MODES.VOLUMETRIC },
  { id: "btn-voxel-mode-slicer", mode: VOXEL_MODES.SLICER },
]);

/** Mod düğmelerinin aktifliği TEK yerden yazılır (masaüstü + saha). */
function syncModeButtons(mode, get) {
  for (const { id, mode: buttonMode } of MODE_BUTTONS) {
    const el = get(id);
    if (!el) continue;
    el.classList.toggle("active", buttonMode === mode);
    el.classList.toggle("accent", buttonMode === mode);
  }
}

/**
 * GERÇEK FPS: renderer'ın kendi kare sayacından (`info.render.frame`) ölçülür.
 * Eski sayaç HUD tıkında artıyordu (500 ms'de 1) ve ekranda "2 FPS" yazıyordu.
 */
function measureFps() {
  const frames = Number(state.renderer?.info?.render?.frame);
  if (!Number.isFinite(frames)) return null;
  const now = performance.now();
  const dt = now - _lastFpsTime;
  if (dt >= 500) {
    _fps = Math.round(((frames - _lastFrame) * 1000) / dt);
    _lastFrame = frames;
    _lastFpsTime = now;
  }
  return _fps;
}

/**
 * Görsel ayarlar (enterpolasyon / gürültü / katmanlar) BURADA tutulur.
 * Eski kod her yeniden kurulumda bunları `true`ya döndürüyordu; checkbox
 * kapalı görünürken katman açık kalıyordu.
 */
const _visual = { interpolation: true, noiseFilter: true, showStrata: true };

/** Derinlik hücresi defteri — sahne temizliğinde açıkça sıfırlanır. */
const _depthLedger = createRadarDepthLedger();

/**
 * Radar haritasının sabit merkezi (sahne uzayı).
 *
 * Ölçülen yayılımın ortası her karede yeniden hesaplanınca yeni hücreler
 * merkezi kaydırıyor ve TÜM noktalar sahne içinde zıplıyordu. Merkez bir kez
 * çerçeveden sabitlenir; yeni hücreler konumlarını değiştirmez. `null` = henüz
 * veri yok ya da açık temizlik yapıldı.
 */
let _centerM = null;

/** Yeniden kurulumda kullanılan TAM seçenek kümesi (state + görsel bayraklar). */
function addOptions(extra = {}) {
  return {
    gridResolution: state.voxelRadarGridRes,
    source: state.voxelRadarSource,
    depthCells: state.voxelRadarDepthCells,
    anomalies: state.voxelRadarAnomalies,
    frame: state.voxelRadarFrame,
    // KONUM İZİ: 2B konum modülünün sabit merkeze göre izi; radar yeniden
    // kurulduğunda (sekme/depth tazeleme) kaybolmaz.
    positionTrack: state.voxelRadarPositionTrack || null,
    // SABİT MERKEZ: tespit koordinatlarıyla aynı çerçeve merkezi; yeniden
    // çizimde noktalar kaymaz.
    center: _centerM,
    threshold: state.voxelRadarThreshold,
    zSlice: state.voxelRadarZSlice,
    sliceFrom: state.voxelRadarSliceFrom,
    sliceTo: state.voxelRadarSliceTo,
    pointSize: state.voxelRadarPointSize,
    opacity: state.voxelRadarOpacity,
    renderMode: state.voxelRadarMode,
    ..._visual,
    ...extra,
  };
}

/** Kaynak satırı: panelin durum çubuğuna yazılan tek cümle. */
export function voxelRadarSourceStatus() {
  const count = state.voxelRadarDepthCells?.length || 0;
  if (state.voxelRadarSource === "sim") {
    return "Tur 83 eğitim simülasyonu · ÖLÇÜM DEĞİL";
  }
  if (state.voxelRadarSource === "legacy") {
    return "Eski DİK 2B ızgarası 3B hacme genişletildi";
  }
  const label = String(state.voxelRadarRecordingLabel || "").trim();
  const stale = Math.max(0, Number(state.voxelRadarStaleCount) || 0);
  const staleNote = stale > 0 ? ` · ${stale} önceki turdan` : "";
  if (count <= 0) return "Ölçülen derinlik hücresi yok — harita boş";
  // SINIF SAYAÇLARI TEK KAYNAKTAN (`detectionClass.formatDetectionClassCounts`):
  // dört sınıf her zaman yazılır, toplam tespit sayısına eşittir; oda/tünel
  // "metal" sayılmaz.
  const anomalies = Array.isArray(state.voxelRadarAnomalies) ? state.voxelRadarAnomalies : [];
  const counts = formatDetectionClassCounts(anomalies);
  // "Bulundu" ile "kayboldu" ayrı okunur: defterde bu tur görülmeyen nesne
  // sahnede soluk kalır, sayısı da durum satırında yazar.
  const lost = anomalies.filter((det) => det?.ledger?.stale === true || Number(det?.ledger?.misses) > 0).length;
  const lostNote = lost > 0 ? ` · ${lost} kayıp izleniyor` : "";
  const anomalyNote = counts ? ` · ${counts}${lostNote}` : "";
  // YETKİLİ ÇERÇEVE: 3B/2B ile aynı sayı. Hücre yayılımı + pay YAZILMAZ.
  const extent = frameExtent(state.voxelRadarFrame);
  const unit = normaliseDepthUnit(state.voxelRadarDepthUnit);
  const depthNote = depthRangeText(state.voxelRadarDepthCells || [], unit);
  // "1 m" de bir birim iddiasıdır: adım ızgarasında hücre tarama sırasıdır.
  const scaleNote = extent
    ? ` · ${extent.widthM.toFixed(1)}×${extent.lengthM.toFixed(1)} ${depthUnitWord(unit)} · ızgara 1 ${depthUnitWord(unit)}${depthNote ? ` · ${depthNote}` : ""}`
    : "";
  return label
    ? `Kayıttan: ${label} · ${count} derinlik hücresi${staleNote} · noktasal 3B harita${anomalyNote}${scaleNote}`
    : `Ölçülen ${count} derinlik hücresi${staleNote} · noktasal 3B harita${anomalyNote}${scaleNote}`;
}

export function updateVoxelRadarHudTelemetry(get = (id) => document.getElementById(id)) {
  if (!isVoxelRadarActive()) return;

  const stats = getVoxelRadarStats();
  if (!stats) return;

  // NOKTА = gerçekten çizilen (eşiği geçen) ölçüm sayısı; 0 ise 0 yazar.
  const ptsEl = get("voxel-hud-points");
  if (ptsEl) ptsEl.textContent = Number(stats.activeCount ?? 0).toLocaleString("tr-TR");

  const voxEl = get("voxel-hud-voxels");
  if (voxEl) voxEl.textContent = stats.dimensions || "—";

  // TEPE = normalize yoğunluk (0..1). Birim YOK: desibel değil.
  const peakEl = get("voxel-hud-peak");
  if (peakEl) {
    peakEl.textContent = stats.peakIntensity;
    peakEl.title = stats.source === "live"
      ? "Tur içi en güçlü ölçüm genliği (0..1 normalize)"
      : "Eğitim simülasyonu yoğunluğu (0..1) — ölçüm değil";
  }

  const fpsEl = get("voxel-hud-fps");
  if (fpsEl) {
    const fps = measureFps();
    fpsEl.textContent = fps === null ? "—" : String(fps);
  }
}

export function syncVoxelRadarUi(get = (id) => document.getElementById(id)) {
  const active = isVoxelRadarActive();

  const hud = get("stage-voxel-radar-hud");
  if (hud) {
    hud.hidden = !active;
    if (active) {
      updateVoxelRadarHudTelemetry(get);
      if (!_hudInterval) {
        _hudInterval = setInterval(() => updateVoxelRadarHudTelemetry(get), 500);
      }
    } else {
      if (_hudInterval) {
        clearInterval(_hudInterval);
        _hudInterval = null;
      }
    }
  }

  // Radar panelinin durum satırı (ayrı sekme) — kaynak ve hücre sayısı.
  const statusEl = get("radar-status");
  if (statusEl) statusEl.textContent = voxelRadarSourceStatus();
  // Legend derinlik bantları: metre sınırları TEK kaynaktan (`voxelDepthCloud`).
  const bandsEl = get("radar-legend-depth-bands");
  if (bandsEl) bandsEl.textContent = depthBandLegendText();
  // Legend sınıf renkleri TEK paletten (`STRUCTURE_COLORS`), sözcükler
  // `detectionClass`ten — burada ikinci renk/sözlük yazılmaz.
  for (const key of DETECTION_CLASS_KEYS) {
    const swatch = get(`radar-legend-${key}`);
    if (swatch) swatch.style.background = `#${(STRUCTURE_COLORS[key] || 0xffffff).toString(16).padStart(6, "0")}`;
    const label = get(`radar-legend-${key}-label`);
    if (label) label.textContent = detectionClassWord({ type: key });
  }
  // Sekme panelindeki katman düğmesi (HUD'ı kapatınca yeniden açma yolu).
  const layerBtn = get("radar-layer-toggle");
  if (layerBtn) layerBtn.textContent = active ? "Katmanı kapat" : "Katmanı aç";

  // SAHA derinlik skalası + odak modu: masaüstünde gizli, karar tek yerde.
  syncRadarFieldControls(get);
}

/**
 * SAHA katmanı: büyük derinlik skalasını ölçülen hücrelerden bas.
 *
 * Yalnız saha modu + radar katmanı açıkken görünür. Bant düğmeleri tek
 * dokunuşla dilim seçer; aynı bant tekrar seçildiğinde yeniden kurulmaz.
 */
export function syncRadarFieldControls(get = (id) => document.getElementById(id)) {
  const controls = get("radar-field-controls");
  const panel = get("radar-panel");
  const field = fieldModeOn();
  const visible = field && isVoxelRadarActive();

  const body = globalThis.document?.body;
  if (!field) {
    _fieldFocusInitialized = false;
    _fieldFocus = true;
    panel?.classList.remove("radar-focus");
    body?.classList.remove("radar-field-focus");
  }
  if (controls) controls.hidden = !visible;
  if (!visible) {
    body?.classList.remove("radar-field-focus");
    return false;
  }

  if (!_fieldFocusInitialized) {
    _fieldFocusInitialized = true;
    _fieldFocus = true;
  }
  panel?.classList.toggle("radar-focus", _fieldFocus);
  // Odak yalnız radar sekmesinde: canlıya özgü INTEL yüzeyi de gizlenir.
  body?.classList.toggle("radar-field-focus", _fieldFocus);

  const focusBtn = get("radar-field-focus");
  if (focusBtn) {
    focusBtn.textContent = radarFieldFocusLabel(_fieldFocus);
    focusBtn.setAttribute?.("aria-pressed", _fieldFocus ? "true" : "false");
  }
  const statusEl = get("radar-field-slice-status");
  const unitWord = depthUnitWord(normaliseDepthUnit(state.voxelRadarDepthUnit));
  if (statusEl) statusEl.textContent = radarFieldSliceLabel(_fieldSlice, unitWord);

  const model = radarFieldDepthBands(state.voxelRadarDepthCells || [], { unitWord });
  const rangeEl = get("radar-depth-scale-range");
  if (rangeEl) rangeEl.textContent = model.rangeLabel;

  const bandsEl = get("radar-depth-scale-bands");
  const signature = model.visible
    ? model.bands.map((band) => `${band.fromM}-${band.toM}:${band.count}`).join("|")
    : "empty";
  if (bandsEl && bandsEl.dataset.fieldSignature !== signature) {
    bandsEl.dataset.fieldSignature = signature;
    if (!model.visible) {
      bandsEl.innerHTML = '<div class="radar-depth-empty">Ölçülen derinlik yok — dilim seçilemez.</div>';
    } else {
      bandsEl.innerHTML = model.bands.map((band, index) => `<button type="button" class="radar-depth-band" data-index="${index}" data-from="${band.fromM}" data-to="${band.toM}" aria-pressed="false" title="${band.title}"><span class="radar-depth-band-label">${band.label}</span><small>${band.count} hücre</small></button>`).join("");
    }
    bandsEl.style?.setProperty?.("--bands", String(Math.max(1, model.bands.length)));
  }
  if (bandsEl?.querySelectorAll) {
    for (const button of bandsEl.querySelectorAll(".radar-depth-band")) {
      const fromM = Number(button.dataset?.from);
      const active = !!_fieldSlice && Math.abs(Number(_fieldSlice.fromM) - fromM) < 1e-6;
      button.setAttribute?.("aria-pressed", active ? "true" : "false");
      button.classList.toggle("active", active);
    }
  }

  const allBtn = get("radar-depth-all");
  if (allBtn) {
    const allActive = !_fieldSlice && state.voxelRadarMode !== VOXEL_MODES.SLICER;
    allBtn.setAttribute?.("aria-pressed", allActive ? "true" : "false");
    allBtn.classList.toggle("active", allActive);
    allBtn.disabled = !model.visible && !_fieldSlice;
  }
  return true;
}

/** Tek dokunuş: saha dilimini shader'a uygula ve slicer moduna geç. */
export function applyRadarFieldSlice(band, { get = (id) => document.getElementById(id), setStatus = () => {} } = {}) {
  const fromM = Number(band?.fromM);
  const toM = Number(band?.toM);
  if (!Number.isFinite(fromM) || !Number.isFinite(toM) || toM <= fromM) return false;
  _fieldSlice = { fromM, toM };
  updateVoxelRadarUniforms({
    renderMode: VOXEL_MODES.SLICER,
    zSlice: fromM,
    sliceFrom: fromM,
    sliceTo: toM,
  });
  syncModeButtons(VOXEL_MODES.SLICER, get);
  const slider = get("slider-voxel-zslice");
  if (slider) slider.value = String(fromM);
  const value = get("val-voxel-zslice");
  if (value) value.textContent = `${fromM.toFixed(1)}–${toM.toFixed(1)} m`;
  syncRadarFieldControls(get);
  setStatus(`Radar dilimi ${fromM.toFixed(1)}–${toM.toFixed(1)} m · ${Number(band.count) || 0} hücre`);
  return true;
}

/** “Tüm derinlik”: dilim filtresini ve slicer modunu kaldır. */
export function resetRadarFieldSlice({ get = (id) => document.getElementById(id), setStatus = () => {} } = {}) {
  _fieldSlice = null;
  updateVoxelRadarUniforms({
    renderMode: VOXEL_MODES.POINTCLOUD,
    zSlice: 0,
    sliceFrom: 0,
    sliceTo: 0,
  });
  syncModeButtons(VOXEL_MODES.POINTCLOUD, get);
  const slider = get("slider-voxel-zslice");
  if (slider) slider.value = "0";
  const value = get("val-voxel-zslice");
  if (value) value.textContent = "0.0 m - 15.0 m";
  syncRadarFieldControls(get);
  setStatus("Radar: tüm derinlik");
  return true;
}

/**
 * "Veriye sığdır" pozu — ÖLÇÜLEN metraj ve tepe derinlikten (saf; test edilebilir).
 * @param {{widthM?:number, lengthM?:number, peakDepthM?:number}} [data]
 * @returns {{position:[number,number,number], target:[number,number,number]}}
 */
export function radarFitPose({ widthM, lengthM, peakDepthM } = {}) {
  const span = Math.max(2, Number(widthM) || 0, Number(lengthM) || 0);
  const depth = Math.max(2, Number(peakDepthM) || 0);
  // Hedef derinliğin ÜST yarısında: kamera yer altına inmeden hacmi görsün.
  const target = [0, -depth * 0.35, 0];
  const radius = Math.hypot(span / 2, depth * 0.4);
  const distance = Math.max(6, radius * 2.1);
  const dir = [0.60, 0.50, 0.66];
  return {
    position: [target[0] + dir[0] * distance, target[1] + dir[1] * distance, target[2] + dir[2] * distance],
    target,
  };
}

/**
 * Derinlik aralığı — radar durum satırı için TEK hesap.
 *
 * Ölçülemeyen/negatif derinlik yazılmaz; hücre yoksa `null` (uydurma aralık yok).
 * BİRİM: "m" yalnız derinlik metre ise; adım ızgarasında `unit = "frame"`
 * geçilir ve metin "birim" der (hücre tarama sırasıdır — ölçü uydurulmaz).
 *
 * @param {Array} cells
 * @param {string} [unit] — "m" | "frame"
 * @returns {{min:number, max:number, text:string}|null}
 */
/**
 * HUD ölçeğini radarın ÖLÇÜLEN derinlik hücrelerinden kur.
 *
 * Tek kaynak `state.voxelRadarDepthCells` (defterin yayınladığı hücreler);
 * radar kendi derinlik listesini yeniden hesaplamaz. Hücre yoksa `show`
 * çağrılmaz — HUD görünürlüğüne dokunulmaz (uydurma ölçek yok).
 */
function setRadarStageDepthFocus() {
  const depths = (Array.isArray(state.voxelRadarDepthCells) ? state.voxelRadarDepthCells : [])
    .map((cell) => Number(cell?.depth))
    .filter((depth) => Number.isFinite(depth) && depth > 0);
  // ÖLÇÜM YOKSA HUD AÇILMAZ: modül kapısı `show` görünürlüğü her zaman yazar,
  // bu yüzden boş veriyle çağrılırsa radar sekmesinde ölçüsüz bir HUD açılırdı.
  // Kapı burada tutulur (ölçülen: veri yokken HUD gizli kalır).
  if (depths.length === 0) return null;
  return showStageDepthFocus(depths);
}

export function radarDepthRange(cells = [], unit = "m") {
  const values = (Array.isArray(cells) ? cells : [])
    .map((cell) => Number(cell?.depth))
    .filter((depth) => Number.isFinite(depth) && depth > 0);
  if (!values.length) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  return { min, max, text: `derinlik ${min.toFixed(1)}–${max.toFixed(1)} ${depthUnitWord(unit)}` };
}

function depthRangeText(cells, unit = "m") {
  return radarDepthRange(cells, unit)?.text || "";
}

/**
 * ÖLÇÜLEN veriye kamera pozu (saf): radar açılışı ve "Veriye sığdır" aynı
 * kuralı okur — ikinci bir kadraj hesabı yazma.
 *
 * Veri yoksa `null`: sabit açı korunur, uydurma çerçeve kurulmaz.
 *
 * @param {Array} cells — derinlik hücreleri
 * @param {{widthM?:number, lengthM?:number}|null} frame
 * @returns {{pose:object, extent:object, peakDepthM:number, range:object}|null}
 */
export function radarDataPose(cells = [], frame = null, unit = "m") {
  // Kadraj da HUD/3B ile aynı çerçeveyi okur; hücre seyrekliği ölçüyü büyütmez.
  const extent = frameExtent(frame)
    || measuredExtent(Array.isArray(cells) ? cells : [], frame);
  if (!extent) return null;
  const peakDepthM = (Array.isArray(cells) ? cells : [])
    .reduce((m, cell) => Math.max(m, Number(cell.depth) || 0), 0);
  return {
    pose: radarFitPose({ widthM: extent.widthM, lengthM: extent.lengthM, peakDepthM }),
    extent,
    peakDepthM,
    unit: depthUnitWord(unit),
    range: radarDepthRange(cells, unit),
  };
}

/** Ölçülen veriye tek seferlik kamera uyumu (otomatik kadraj değil, düğme). */
function fitRadarToData(get = (id) => document.getElementById(id)) {
  const fit = radarDataPose(state.voxelRadarDepthCells || [], state.voxelRadarFrame, state.voxelRadarDepthUnit);
  if (!fit || !state.camera) return false;
  const { pose, extent, peakDepthM, range, unit } = fit;
  state.camera.position.set(...pose.position);
  state.controls?.target?.set?.(...pose.target);
  state.camera.lookAt(...pose.target);
  state.controls?.update?.();
  invalidate();
  const note = `Kadraj: ölçülen ${extent.widthM.toFixed(1)}×${extent.lengthM.toFixed(1)} m · tepe derinlik ${peakDepthM.toFixed(1)} ${unit}${range ? ` · ${range.text}` : ""}`;
  get("radar-legend-depth-bands")?.setAttribute("title", note);
  return true;
}

/** Radar açılışı: [22,16,24] · hedef (0,−6.5,0) — kısa süre sabitlenir. */
function lockRadarCamera() {
  if (_cameraLockTimer) clearInterval(_cameraLockTimer);
  let left = 5;
  const apply = () => {
    if (state.camera) {
      state.camera.position.set(22, 16, 24);
      state.camera.lookAt(0, -6.5, 0);
      state.controls?.target?.set?.(0, -6.5, 0);
      state.controls?.update?.();
    }
    left -= 1;
    if (left <= 0) {
      clearInterval(_cameraLockTimer);
      _cameraLockTimer = null;
    }
  };
  apply();
  _cameraLockTimer = setInterval(apply, 120);
}

/**
 * CANLI 3D analizi → radar katmanı. Ölçülen derinlik hücrelerini yayınlar;
 * katman açıksa YALNIZ noktaları tazeler (kamera yerinde kalır).
 *
 * @param {object|null} analysis — `analyzeLiveCells` çıktısı
 * @returns {number} yayınlanan hücre sayısı
 */
export function syncVoxelRadarDepth(analysis, { reset = false, smoothing = 0, retractPasses = null } = {}) {
  // Canlı temizlik (`null`) kayıt etiketini de siler: etiket yalnız eldeki
  // verinin kaynağını söyler, kalıcı bir "mod" değildir.
  if (!analysis) state.voxelRadarRecordingLabel = "";
  if (reset) {
    resetRadarDepthLedger(_depthLedger);
    _centerM = null;
  }
  if (!analysis) {
    // Açık temizlik: defter ve katman birlikte sıfırlanır.
    resetRadarDepthLedger(_depthLedger);
    _centerM = null;
    state.voxelRadarDepthCells = [];
    state.voxelRadarStaleCount = 0;
    state.voxelRadarDepthUnit = "m";
    // Veri bitti: saha dilimi de biter (boş haritada "dilim" iddiası kalmaz).
    if (_fieldSlice) {
      _fieldSlice = null;
      state.voxelRadarSliceFrom = 0;
      state.voxelRadarSliceTo = 0;
      if (isVoxelRadarActive() && state.voxelRadarMode === VOXEL_MODES.SLICER) {
        updateVoxelRadarUniforms({ renderMode: VOXEL_MODES.POINTCLOUD, sliceFrom: 0, sliceTo: 0, zSlice: 0 });
      }
    }
  } else {
    // DERİNLİK KAYBOLMAZ: bu turda ölçülmeyen hücre, taranan alanın içindeyse
    // `RADAR_DEPTH_RETRACT_PASSES` (ölçülmüş 48) tur korunur (`radarDepthLedger` tek kural).
    const tracked = updateRadarDepthLedger(_depthLedger, depthCellsFromAnalysis(analysis), {
      smoothing,
      ...(Number.isFinite(Number(retractPasses)) ? { retractPasses: Number(retractPasses) } : {}),
    });
    state.voxelRadarDepthCells = tracked.cells;
    state.voxelRadarStaleCount = tracked.kept;
    // BİRİM: analiz "m" demediyse radar da "m" yazmaz (adım ızgarası =
    // çerçeve birimi). Karar analizden okunur, radar kendi birimini uydurmaz.
    state.voxelRadarDepthUnit = normaliseDepthUnit(analysis.depthUnit);
  }
  const cells = state.voxelRadarDepthCells || [];
  // Tespitler haritaya renkli işaret olarak girer; derinliği ölçülemeyen
  // tespit çizilmez (kural `buildAnomalyPoints`).
  state.voxelRadarAnomalies = Array.isArray(analysis?.detections)
    ? analysis.detections.filter((det) => det && det.depthKnown !== false)
    : [];
  // ÇERÇEVE DEĞİŞİRSE MERKEZ DE DEĞİŞİR: canlı tarama küçük bir izle başlar ve
  // çerçeve büyür (ör. 10,82 × 1,97 m). Merkez ilk küçük karede sabit kalırsa
  // yeni noktalar sahne merkezinden kayar, kadraj dışına düşer ve radar
  // "hemen kayboluyor" görünür. Hücre eklenmesi merkezi KAYDIRMAZ; yalnız
  // yetkili çerçeve değişince merkez `frame/2`ye oturur (3B/2B ile aynı).
  const nextWidthM = Number(analysis?.frame?.widthM);
  const nextLengthM = Number(analysis?.frame?.lengthM);
  const frameChanged = Number.isFinite(nextWidthM) && nextWidthM > 0
    && Number.isFinite(nextLengthM) && nextLengthM > 0
    && (Math.abs(nextWidthM - Number(state.voxelRadarFrame?.widthM)) > 1e-6
      || Math.abs(nextLengthM - Number(state.voxelRadarFrame?.lengthM)) > 1e-6);
  if (Number.isFinite(nextWidthM) && nextWidthM > 0
    && Number.isFinite(nextLengthM) && nextLengthM > 0) {
    state.voxelRadarFrame = { widthM: nextWidthM, lengthM: nextLengthM };
  }
  if (analysis && (!_centerM || frameChanged)) {
    const widthM = Number(state.voxelRadarFrame?.widthM);
    const lengthM = Number(state.voxelRadarFrame?.lengthM);
    if (Number.isFinite(widthM) && widthM > 0 && Number.isFinite(lengthM) && lengthM > 0) {
      _centerM = { xM: widthM / 2, yM: lengthM / 2 };
    } else {
      const extent = measuredExtent(cells, state.voxelRadarFrame);
      if (extent) _centerM = { xM: extent.centerX, yM: extent.centerY };
    }
  }
  state.voxelRadarCenter = _centerM;
  if (isVoxelRadarActive() && state.voxelRadarSource === "live") {
    addVoxelRadar(addOptions({ keepCamera: true }));
    syncVoxelRadarUi();
    // HUD ölçeği her tazelemede güncellenir (aynı hücre kaynağı).
    if (isVoxelRadarActive()) setRadarStageDepthFocus();
    invalidate();
  }
  return cells.length;
}

/**
 * KONUM İZİ → 3B RADAR. Konum modülü canlı/oynatma karesinde buraya yayınlar.
 *
 * Katman aktifse YALNIZ konum grubu tazelenir (`updateVoxelRadarPosition`);
 * derinlik noktaları, defter, tespitler ve kamera yerinde kalır. Katman kapalı
 * ya da kaynak sim/legacy ise iz state'te bekler; radar açılınca geri gelir.
 *
 * @param {object|null} track — `buildVoxelPositionTrack` sözleşmesi
 * @returns {object|null} saklanan iz
 */
export function syncVoxelRadarPosition(track) {
  state.voxelRadarPositionTrack = track?.ok === true ? track : null;
  if (isVoxelRadarActive() && state.voxelRadarSource === "live") {
    updateVoxelRadarPosition(state.voxelRadarPositionTrack);
  }
  return state.voxelRadarPositionTrack;
}

/**
 * AYRI RADAR SEKMESİ: katmanı kur ve HUD'ı göster.
 *
 * Sekme yaşam döngüsünden çağrılır (`modules/rail.js`); başka sekmelerde
 * katman kurulmaz, yani CANLI 3D'nin sahnesi bu modülden etkilenmez.
 */
export function openVoxelRadarPanel(get = (id) => document.getElementById(id)) {
  ensureViewer();
  addVoxelRadar(addOptions());
  syncVoxelRadarUi(get);
  // HUD STANDARDI: pusula/derinlik cetveli/"şimdi" kutusu radar sekmesinde de
  // görünür; ölçek eldeki ÖLÇÜLEN derinlik hücrelerinden kurulur.
  setRadarStageDepthFocus();
  // RADAR GÖRÜNÜMÜ: ölçülen veri varsa kamera VERİYE sığdırılır — sabit uzak
  // açı sığ derinlikleri (ör. 0,7–1,5 m) düzleştirip "derinlik yok" gösteriyordu.
  // Veri yoksa canlı sekmeden kalan kadraj devralınmaz; kısa kilit sabit açıya
  // oturur. Sonrasında operatör kamerayı serbestçe döndürebilir.
  if (!fitRadarToData(get)) lockRadarCamera();
  // 12 KANAL MONİTÖRÜ (bu sekmede): satır kaynağı CANLI 3D'nin köprü okuyucusu;
  // canlı tur radar sekmesinde koşmadığı için satırlar burada tazelenir.
  // Çizim/kadraj YOK — yalnız satır (masaüstünde abonelik zaten besliyor).
  if (!_relayRowsTimer) {
    _relayRowsTimer = setInterval(() => {
      import("../live/livePanel.js")
        .then((m) => m.refreshRelayRowsNow?.())
        .catch(() => {});
    }, 800);
  }
  return true;
}

/** Sekmeden çıkış: katmanı kaldır (sahne temiz kalır). */
export function closeVoxelRadarPanel(get = (id) => document.getElementById(id)) {
  const hadFieldSlice = !!_fieldSlice;
  removeVoxelRadar();
  clearRadarSelection(get);
  // SAHA geçici görünümü sekmeyle birlikte biter; masaüstü ayarları kalmaz.
  _fieldSlice = null;
  _fieldFocus = true;
  _fieldFocusInitialized = false;
  state.voxelRadarSliceFrom = 0;
  state.voxelRadarSliceTo = 0;
  if (hadFieldSlice) {
    state.voxelRadarMode = VOXEL_MODES.POINTCLOUD;
    state.voxelRadarZSlice = 0;
  }
  get("radar-panel")?.classList.remove("radar-focus");
  if (_relayRowsTimer) {
    clearInterval(_relayRowsTimer);
    _relayRowsTimer = null;
  }
  if (_cameraLockTimer) {
    clearInterval(_cameraLockTimer);
    _cameraLockTimer = null;
  }
  syncVoxelRadarUi(get);
  // HUD kapanışı TEK yoldan yapılır (`modules/rail.js` sekme kapısı); burada
  // ikinci bir gizleme yazma — radar katmanı yalnız kendi sahnesini kaldırır.
  return false;
}

function escapeRadarText(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

/** Seçilen tespitin kartı — metin/alanlar `detectionClass.detectionCardModel`ten. */
export function radarSelectionCardHtml(det) {
  const model = detectionCardModel(det || {});
  const hex = STRUCTURE_COLORS[model.classKey];
  const color = Number.isFinite(hex) ? `#${hex.toString(16).padStart(6, "0")}` : "#c9d6e2";
  const rows = model.fields
    .map((field) => `<div style="display:flex;gap:0.4rem;padding:0.08rem 0;"><span style="min-width:4.6rem;color:var(--muted);">${escapeRadarText(field.label)}</span><span>${escapeRadarText(field.value)}</span></div>`)
    .join("");
  return `<div style="display:flex;align-items:center;gap:0.35rem;margin-bottom:0.25rem;"><span style="width:9px;height:9px;border-radius:2px;background:${color};"></span><strong style="font-size:0.66rem;">${escapeRadarText(model.title)}</strong></div>`
    + `<div style="font-size:0.58rem;color:var(--muted);margin-bottom:0.25rem;">${escapeRadarText(model.line)}</div>`
    + `<div style="font-size:0.58rem;">${rows}</div>`;
}

function clearRadarSelection(get = (id) => document.getElementById(id)) {
  _selectedAnomaly = null;
  const card = get("radar-selection-card");
  if (card) {
    card.innerHTML = "";
    card.hidden = true;
  }
}

function showRadarSelection(det, get = (id) => document.getElementById(id)) {
  _selectedAnomaly = det || null;
  const card = get("radar-selection-card");
  if (!card) return;
  if (!det) {
    clearRadarSelection(get);
    return;
  }
  card.innerHTML = radarSelectionCardHtml(det);
  card.hidden = false;
}

/**
 * Haritada tespit seçimi: ekran koordinatına en yakın ÖLÇÜLMÜŞ tespit.
 * Noktalar shader ile çizildiği için THREE.Raycaster yerine projeksiyon
 * kullanılır (aynı kamera, ikinci bir sahne kuralı yok).
 */
function pickRadarAnomaly(event, get = (id) => document.getElementById(id)) {
  if (!isVoxelRadarActive() || !state.camera || !state.renderer?.domElement) return;
  const anomalies = Array.isArray(state.voxelRadarAnomalies) ? state.voxelRadarAnomalies : [];
  if (anomalies.length === 0) return;
  const rect = state.renderer.domElement.getBoundingClientRect?.();
  if (!rect || rect.width <= 0 || rect.height <= 0) return;
  const pointer = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  );
  let best = null;
  let bestPx = 26; // dokunmatik için cömert hedef; hiçbiri yoksa temizle
  for (const det of anomalies) {
    const v = new THREE.Vector3(Number(det.x) || 0, Number(det.y) || 0, Number(det.z) || 0).project(state.camera);
    if (v.z < -1 || v.z > 1) continue;
    const sx = (v.x + 1) * 0.5 * rect.width;
    const sy = (1 - v.y) * 0.5 * rect.height;
    const px = Math.hypot(event.clientX - rect.left - sx, event.clientY - rect.top - sy);
    if (px <= bestPx) {
      best = det;
      bestPx = px;
    }
  }
  showRadarSelection(best, get);
  // SEÇİM HUD'u da yönetir (üç modülde aynı kural): seçilen tespitin ÖLÇÜLEN
  // derinliği ölçeğe girer; derinliği yoksa tüm hücrelerin ölçeği kalır.
  if (best) {
    const depth = Number(best.depth);
    if (best.depthKnown !== false && Number.isFinite(depth)) showStageDepthFocus([depth]);
    else setRadarStageDepthFocus();
  }
}

function bindRadarSelection(get = (id) => document.getElementById(id)) {
  if (_selectionBound) return;
  const host = get("viewer");
  if (!host?.addEventListener) return;
  _selectionBound = true;
  host.addEventListener("click", (event) => pickRadarAnomaly(event, get));
}

export function bindVoxelRadarControls({ get = (id) => document.getElementById(id), setStatus = () => {} } = {}) {
  bindRadarSelection(get);
  // 1. Tek Aç/Kapa: sol menüdeki katman düğmesi (sahne üst düğmeler kaldırıldı).
  const handleToggle = () => {
    ensureViewer();
    const active = toggleVoxelRadar(addOptions());
    syncVoxelRadarUi(get);
    setStatus(active ? voxelRadarSourceStatus() : "3B Voksel Radar kapatıldı");
  };

  get("radar-layer-toggle")?.addEventListener("click", handleToggle);
  // Veriye sığdır: tek seferlik kamera uyumu (radar otomatik kadraj yapmaz).
  get("radar-fit")?.addEventListener("click", () => {
    const ok = fitRadarToData(get);
    setStatus(ok ? voxelRadarSourceStatus() : "Sığdırılacak ölçüm yok");
  });

  // 2. Görselleştirme Mod Butonları
  MODE_BUTTONS.forEach(({ id, mode }) => {
    get(id)?.addEventListener("click", () => {
      // Masaüstü mod seçimi saha dilim aralığını devralmaz.
      _fieldSlice = null;
      updateVoxelRadarUniforms({ renderMode: mode, sliceFrom: 0, sliceTo: 0 });
      syncModeButtons(mode, get);
      syncRadarFieldControls(get);
      setStatus(`3B Görünüm modu: ${mode}`);
    });
  });

  // 4. Slider Kontrolleri
  const sliderThreshold = get("slider-voxel-threshold");
  const valThreshold = get("val-voxel-threshold");
  sliderThreshold?.addEventListener("input", (e) => {
    const val = parseFloat(e.target.value);
    if (valThreshold) valThreshold.textContent = val.toFixed(2);
    updateVoxelRadarUniforms({ threshold: val });
  });

  const sliderZSlice = get("slider-voxel-zslice");
  const valZSlice = get("val-voxel-zslice");
  sliderZSlice?.addEventListener("input", (e) => {
    const val = parseFloat(e.target.value);
    if (valZSlice) valZSlice.textContent = `${val.toFixed(1)} m - 15.0 m`;
    // Operatör kaydırıcıyı elle oynattıysa saha bant seçimi bırakılır.
    _fieldSlice = null;
    updateVoxelRadarUniforms({ zSlice: val, sliceFrom: 0, sliceTo: 0 });
    syncRadarFieldControls(get);
  });

  const sliderSize = get("slider-voxel-size");
  const valSize = get("val-voxel-size");
  sliderSize?.addEventListener("input", (e) => {
    const val = parseFloat(e.target.value);
    if (valSize) valSize.textContent = val.toFixed(1);
    updateVoxelRadarUniforms({ pointSize: val });
  });

  const sliderOpacity = get("slider-voxel-opacity");
  const valOpacity = get("val-voxel-opacity");
  sliderOpacity?.addEventListener("input", (e) => {
    const val = parseFloat(e.target.value);
    if (valOpacity) valOpacity.textContent = val.toFixed(2);
    updateVoxelRadarUniforms({ opacity: val });
  });

  // 5. Izgara Çözünürlüğü Seçimi (yalnız hacim yollarında; canlı bulut hücre sayısından gelir)
  const selectGrid = get("select-voxel-grid");
  const valGrid = get("val-voxel-grid");
  selectGrid?.addEventListener("change", (e) => {
    const res = parseInt(e.target.value, 10);
    state.voxelRadarGridRes = res;
    if (valGrid) valGrid.textContent = `${res}`;
    if (isVoxelRadarActive()) {
      addVoxelRadar(addOptions({ keepCamera: true }));
      syncVoxelRadarUi(get);
    }
  });

  // 6. Veri Kaynağı Anahtarı (Tur 83 simülasyonu ↔ ölçülen derinlik hücreleri)
  get("toggle-voxel-sim")?.addEventListener("change", (e) => {
    const sim = e.target.checked;
    state.voxelRadarSimulation = sim;
    state.voxelRadarSource = sim ? "sim" : "live";
    if (isVoxelRadarActive()) {
      addVoxelRadar(addOptions({ keepCamera: true }));
      syncVoxelRadarUi(get);
      setStatus(voxelRadarSourceStatus());
    }
  });

  // 7. Katman ve Enterpolasyon Anahtarları (durum korunur — yeniden kurulumda sıfırlanmaz)
  get("toggle-voxel-strata")?.addEventListener("change", (e) => {
    _visual.showStrata = e.target.checked;
    if (isVoxelRadarActive()) {
      addVoxelRadar(addOptions({ keepCamera: true }));
      syncVoxelRadarUi(get);
    }
  });

  get("toggle-voxel-interp")?.addEventListener("change", (e) => {
    _visual.interpolation = e.target.checked;
    if (isVoxelRadarActive()) {
      addVoxelRadar(addOptions({ keepCamera: true }));
      syncVoxelRadarUi(get);
    }
  });

  get("toggle-voxel-noise")?.addEventListener("change", (e) => {
    _visual.noiseFilter = e.target.checked;
    if (isVoxelRadarActive()) {
      addVoxelRadar(addOptions({ keepCamera: true }));
      syncVoxelRadarUi(get);
    }
  });

  // 8. Hızlı Kamera Açıları
  get("cam-voxel-iso")?.addEventListener("click", () => {
    if (state.camera && state.controls) {
      state.camera.position.set(22, 16, 24);
      state.controls.target.set(0, -6.5, 0);
      invalidate();
    }
  });

  get("cam-voxel-top")?.addEventListener("click", () => {
    if (state.camera && state.controls) {
      state.camera.position.set(0, 28, 0.01);
      state.controls.target.set(0, -7.5, 0);
      invalidate();
    }
  });

  get("cam-voxel-side")?.addEventListener("click", () => {
    if (state.camera && state.controls) {
      state.camera.position.set(0, -6.5, 29);
      state.controls.target.set(0, -6.5, 0);
      invalidate();
    }
  });

  // 9. SAHA: büyük derinlik skalası + tek dokunuş dilim + odak modu.
  get("radar-field-focus")?.addEventListener("click", () => {
    _fieldFocus = !_fieldFocus;
    syncRadarFieldControls(get);
    setStatus(_fieldFocus ? "Radar odak modu: canlı kontroller gizli" : "Radar odak modu kapalı");
  });
  get("radar-depth-all")?.addEventListener("click", () => {
    resetRadarFieldSlice({ get, setStatus });
  });
  const fieldBands = get("radar-depth-scale-bands");
  if (fieldBands && fieldBands.dataset.fieldBound !== "1") {
    fieldBands.dataset.fieldBound = "1";
    fieldBands.addEventListener("click", (event) => {
      const button = event.target?.closest?.(".radar-depth-band");
      if (!button) return;
      const fromM = Number(button.dataset?.from);
      const toM = Number(button.dataset?.to);
      const band = radarFieldDepthBands(state.voxelRadarDepthCells || [], {
        unitWord: depthUnitWord(normaliseDepthUnit(state.voxelRadarDepthUnit)),
      }).bands
        .find((item) => Math.abs(item.fromM - fromM) < 1e-6 && Math.abs(item.toM - toM) < 1e-6);
      if (band) applyRadarFieldSlice(band, { get, setStatus });
    });
  }

  // İlk bağlamada saha görünümünü kur (masaüstünde görünmez).
  syncRadarFieldControls(get);
}
