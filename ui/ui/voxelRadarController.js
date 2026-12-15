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
// ÜÇ EKRANIN ORTAK GÖSTERGE ŞERİDİ: aynı beş yuva, aynı durum sözlüğü.
import { indicatorStateFromText, paintIndicators } from "../app/screenIndicators.js";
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
import {
  ANOMALY_MIN_FOOTPRINT_M,
  anomalyDepthM,
  buildDepthCloudData,
  depthBandLegendText,
  depthCellsFromAnalysis,
  frameExtent,
  measuredExtent,
} from "../viewer/voxelDepthCloud.js";
import { buildVoxelPositionTrack } from "../viewer/voxelPositionTrack.js";
// Derinlik birimi sözcüğü TEK kaynak ("m" yalnız metre kanıtı varsa).
import { depthUnitWord, formatObjectRow, normaliseDepthUnit, objectRows } from "../hybrid/objectSummary.js";
import { objectTreeVisibleRows } from "../hybrid/objectTree.js";
import { LIVE_VISIBLE_ROW_LIMIT } from "../live/liveAnalysis.js";
// MODÜL STANDARDI: HUD + odak derinlik ölçeği CANLI 3B ile aynı kapıdan.
import { showStageDepthFocus } from "./stageDepthFocus.js";
import { createRadarDepthLedger, resetRadarDepthLedger, updateRadarDepthLedger } from "../live/radarDepthLedger.js";
import { fieldModeOn } from "../app/fieldMode.js";
// "Sığdır" onay/gerekçe cümlesi TEK kaynak (üç ekran aynı dili konuşur).
import { fitStatusText } from "../app/screenActionText.js";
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
/** AĞAÇ: açık gövde numaraları (varsayılan boş = kapalı). */
let _radarExpandedBodies = new Set();
let _selectionBound = false;
/** Saha odak modu: ilk saha açılışında açık, düğmeyle kapanır. */
let _fieldFocus = true;
let _fieldFocusInitialized = false;
/** Seçili saha dilimi; `null` = tüm derinlik. */
let _fieldSlice = null;
/**
 * OTOMATİK kadrajın bıraktığı kamera pozu.
 *
 * Tarama büyürken içerik kadrajdan çıkarsa kadraj tazelenir — AMA yalnız
 * kamera hâlâ bu otomatik pozdaysa. Operatör kamerayı elle oynattıysa hiçbir
 * tazeleme onun görünümünü EZMEZ.
 */
let _autoFitPose = null;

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

/**
 * BİRLEŞİK OBJE AĞACI: gövde satırı + üyeleri. Varsayılan KAPALI; düğme
 * üyeleri açar. Sıra/numara `objectRows`tan gelir (ikinci kural yok).
 */
export function renderRadarObjectTree(get = (id) => document.getElementById(id)) {
  const host = get("radar-object-tree");
  if (!host) return;
  // Test DOM'unda createElement olmayabilir; çizim sessizce atlanır.
  if (typeof globalThis.document?.createElement !== "function") return;
  const dets = Array.isArray(state.voxelRadarAnomalies) ? state.voxelRadarAnomalies : [];
  const bodies = Array.isArray(state.voxelRadarBodies) ? state.voxelRadarBodies : [];
  if (dets.length === 0) {
    host.hidden = true;
    host.innerHTML = "";
    return;
  }
  host.hidden = false;
  const { rows, hidden } = objectRows(dets, { bodies, limit: LIVE_VISIBLE_ROW_LIMIT });
  const visible = objectTreeVisibleRows(rows, _radarExpandedBodies);
  host.innerHTML = "";
  // SIRA NUMARASI: gövdesiz düz listede `objectRows` numara yazmaz (yalnız
  // ağaç kurulurken numaralar) → her satır "0" görünüyordu (0.4.851'de gerçek
  // radar render'ında ölçüldü). Canlı liste gibi görünür sıra kullanılır.
  visible.forEach((row, position) => {
    const el = document.createElement("div");
    el.className = "radar-object-row";
    if (row.parentBody) el.classList.add("radar-object-member");
    if (row.merged) el.classList.add("radar-object-merged");
    el.textContent = formatObjectRow(row, row.number ?? position + 1);
    if (row.merged) {
      const open = _radarExpandedBodies.has(String(row.number ?? ""));
      const btn = document.createElement("button");
      btn.type = "button";
      if (btn.classList?.add) btn.classList.add("obj-tree-toggle");
      else btn.className = "obj-tree-toggle";
      btn.textContent = open ? "▾" : "▸";
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      btn.title = open ? "üyeleri kapat" : `üyeleri aç (${Math.max(0, Number(row.memberCount) || 0)} tespit)`;
      btn.addEventListener("click", (event) => {
        event?.stopPropagation?.();
        const key = String(row.number ?? "");
        if (_radarExpandedBodies.has(key)) _radarExpandedBodies.delete(key);
        else _radarExpandedBodies.add(key);
        renderRadarObjectTree(get);
      });
      if (typeof el.insertBefore === "function") el.insertBefore(btn, el.firstChild ?? null);
      else el.appendChild(btn);
    }
    host.appendChild(el);
  });
  if (hidden > 0) {
    const note = document.createElement("div");
    note.className = "radar-object-note";
    note.textContent = `${hidden} satır gizli`;
    host.appendChild(note);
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
  // STANDART GÖSTERGE ŞERİDİ — CANLI 3D ile AYNI beş yuva. Metinler mevcut
  // durum satırlarından okunur; radar kendi ikinci cümlesini kurmaz.
  const indicators = get("radar-indicators");
  if (indicators) {
    const recordText = String(get("live-record-status")?.textContent || "kayıt yok");
    const replayText = String(get("live-replay-status")?.textContent || "oynatma yok");
    const analysisText = String(get("live-analysis-note")?.textContent || "");
    // Katman KAPALIYKEN motor mesh'i kaldırır ve istatistik `null` döner
    // (`closeVoxelRadarPanel` → `removeVoxelRadar` → buraya). Bu durumda
    // şerit "yok" yazmalı; okuma patlaması kapanışı yarıda bırakıyordu.
    const stats = getVoxelRadarStats();
    const cells = Number(stats?.activeCount ?? 0);
    paintIndicators(indicators, {
      source: {
        state: active ? "live" : "idle",
        text: active
          ? (state.voxelRadarSource === "sim"
            ? "sim"
            : (state.voxelRadarSource === "legacy" ? "eski" : "canlı"))
          : "kapalı",
        title: statusEl?.textContent || "radar kaynağı yok",
      },
      record: {
        state: indicatorStateFromText(recordText),
        text: indicatorStateFromText(recordText) === "live" ? "sürüyor" : (recordText.includes("yok") ? "yok" : "durdu"),
        title: recordText,
      },
      replay: {
        state: indicatorStateFromText(replayText),
        text: indicatorStateFromText(replayText) === "live" ? "oynatılıyor" : (replayText.includes("yok") ? "yok" : "yüklü"),
        title: replayText,
      },
      analysis: {
        state: analysisText ? indicatorStateFromText(analysisText) : "idle",
        text: analysisText ? "tamam" : "bekle",
        title: analysisText || "analiz çalışmadı",
      },
      findings: {
        state: cells > 0 ? "ok" : "idle",
        text: cells > 0 ? `${cells.toLocaleString("tr-TR")} hücre` : "yok",
        title: `Ölçülen derinlik hücresi: ${cells.toLocaleString("tr-TR")}`,
      },
    });
  }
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

  // ORTAK EYLEM ÇUBUĞU: radar aynı ölçüm hattını gösterir; analiz/CSV'nin
  // açık-kapalı durumu CANLI 3D'nin kanonik düğmesinden okunur (ikinci kural yok).
  for (const [id, sourceId] of [
    ["radar-action-analyze", "btn-live-analyze"],
    ["radar-action-csv", "btn-live-capture-csv"],
  ]) {
    const btn = get(id);
    const src = get(sourceId);
    if (btn && src) btn.disabled = !!src.disabled;
  }

  // SAHA derinlik skalası + odak modu: masaüstünde gizli, karar tek yerde.
  syncRadarFieldControls(get);
  // BİRLEŞİK OBJE AĞACI (varsayılan kapalı).
  renderRadarObjectTree(get);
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

/** Radar kamerasının sabit bakış yönü (hedef → kamera). */
const RADAR_CAMERA_DIR = Object.freeze([0.60, 0.50, 0.66]);
/** Varsayılan dikey görüş açısı — `state.camera` okunamazsa. */
const RADAR_FOV_DEFAULT_DEG = 45;
/** Kadraj taban uzaklığı (m): dejenere/boş içerikte kamera içeriğe girmez. */
const RADAR_MIN_DISTANCE_M = 6;

/** Birim yön (yön sabiti bir kez normalize edilir). */
function radarCameraDirection() {
  const len = Math.hypot(...RADAR_CAMERA_DIR);
  return RADAR_CAMERA_DIR.map((value) => value / len);
}

/** Okunmuş sınır: eksik/bozuk alan `null` (uydurma kutu yok). */
function normaliseBounds(bounds) {
  if (!bounds || typeof bounds !== "object") return null;
  const keys = ["minX", "maxX", "minY", "maxY", "minZ", "maxZ"];
  if (!keys.every((key) => Number.isFinite(Number(bounds[key])))) return null;
  const box = Object.fromEntries(keys.map((key) => [key, Number(bounds[key])]));
  if (box.minX > box.maxX || box.minY > box.maxY || box.minZ > box.maxZ) return null;
  return box;
}

/** Kutunun 8 köşesi. */
function boxCorners(box) {
  const out = [];
  for (const x of [box.minX, box.maxX]) {
    for (const y of [box.minY, box.maxY]) {
      for (const z of [box.minZ, box.maxZ]) out.push([x, y, z]);
    }
  }
  return out;
}

/**
 * "Veriye sığdır" pozu — İÇERİĞİN KUTUSUNU görüş hacmine oturtur (saf; test edilebilir).
 *
 * Ölçüldü (0.4.730): eski kural yalnız metraj + tepe derinlikle mesafe tahmin
 * ediyordu (`radius * 2.1`) ve 29,8 m'lik sahnede cihaz işareti ekranın
 * DIŞINDA kalıyordu (NDC |x| 1.098). Artık kutu, hedefe olan en uzak köşe
 * yarıçapı ve görüş açısı kullanılır: küre, koninin içine tam oturur — yani
 * çizilen her nokta kadrajdadır. Yatay/dikey dar olan eksen (aspect) seçilir.
 *
 * @param {{widthM?:number, lengthM?:number, peakDepthM?:number,
 *   bounds?:object|null, fovDeg?:number, aspect?:number}} [data]
 *   `bounds` verilirse metraj/derinlik yerine DOĞRUDAN o kutu kadrajlanır.
 * @returns {{position:[number,number,number], target:[number,number,number],
 *   bounds:object, radiusM:number, distanceM:number}}
 */
export function radarFitPose({ widthM, lengthM, peakDepthM, bounds, fovDeg, aspect } = {}) {
  const box = normaliseBounds(bounds) || (() => {
    // Genişlik X, uzunluk Z: 12 × 8 m'lik sahne kare gibi kadrajlanmaz.
    const w = Math.max(2, Number(widthM) || 0);
    const l = Math.max(2, Number(lengthM) || 0);
    const depth = Math.max(2, Number(peakDepthM) || 0);
    return { minX: -w / 2, maxX: w / 2, minY: -depth, maxY: 0, minZ: -l / 2, maxZ: l / 2 };
  })();
  const target = [
    (box.minX + box.maxX) / 2,
    (box.minY + box.maxY) / 2,
    (box.minZ + box.maxZ) / 2,
  ];
  // Hedefe en uzak köşe: küre yarıçapı. Tüm içerik bu kürenin içindedir.
  let radius = 0;
  for (const corner of boxCorners(box)) {
    radius = Math.max(radius, Math.hypot(corner[0] - target[0], corner[1] - target[1], corner[2] - target[2]));
  }
  const vfov = Math.min(120, Math.max(5, Number(fovDeg) || RADAR_FOV_DEFAULT_DEG));
  const aspectN = Number(aspect) > 0 ? Number(aspect) : 1;
  // Yatay yarı-açı: aspect < 1 ise DAR olan eksen yataydır; ikisinin küçüğü.
  const hfov = 2 * Math.atan(Math.tan((vfov * Math.PI) / 360) * aspectN);
  const halfAngle = (Math.min(vfov, (hfov * 180) / Math.PI) * Math.PI) / 360;
  const distance = Math.max(RADAR_MIN_DISTANCE_M, radius / Math.max(1e-6, Math.sin(halfAngle)));
  const dir = radarCameraDirection();
  return {
    position: [target[0] + dir[0] * distance, target[1] + dir[1] * distance, target[2] + dir[2] * distance],
    target,
    bounds: box,
    radiusM: Number(radius.toFixed(3)),
    distanceM: Number(distance.toFixed(3)),
  };
}

/**
 * 3B RADAR'ın ÇİZDİĞİ içeriğin sınır kutusu (sahne uzayı).
 *
 * Derinlik bulutu motorda nasıl yerleştiriliyorsa ÖYLE hesaplanır
 * (`buildDepthCloudData` — ikinci koordinat kuralı yok); tespitlerin ÖLÇÜLEN
 * ayak izi ve konum izi de kutuya girer. Hiç içerik yoksa `null`.
 */
function radarContentBounds({ extent, cells, frame, anomalies, track }) {
  let box = null;
  const grow = (x, y, z) => {
    if (![x, y, z].every((value) => Number.isFinite(value))) return;
    if (!box) box = { minX: x, maxX: x, minY: y, maxY: y, minZ: z, maxZ: z };
    else {
      box.minX = Math.min(box.minX, x);
      box.maxX = Math.max(box.maxX, x);
      box.minY = Math.min(box.minY, y);
      box.maxY = Math.max(box.maxY, y);
      box.minZ = Math.min(box.minZ, z);
      box.maxZ = Math.max(box.maxZ, z);
    }
  };
  if (extent) {
    const cloud = buildDepthCloudData({
      depthCells: cells,
      frame,
      center: { xM: extent.centerX, yM: extent.centerY },
      extent,
    });
    for (let i = 0; i + 2 < cloud.positions.length; i += 3) {
      grow(cloud.positions[i], cloud.positions[i + 1], cloud.positions[i + 2]);
    }
  }
  for (const det of Array.isArray(anomalies) ? anomalies : []) {
    if (!det || det.depthKnown === false) continue;
    const x = Number(det.x);
    const z = Number(det.z);
    const depth = anomalyDepthM(det);
    if (!Number.isFinite(x) || !Number.isFinite(z) || depth === null) continue;
    const hw = Math.max(ANOMALY_MIN_FOOTPRINT_M, Number(det.widthM) || 0) / 2;
    const hl = Math.max(ANOMALY_MIN_FOOTPRINT_M, Number(det.lengthM) || 0) / 2;
    for (const dx of [-hw, hw]) for (const dz of [-hl, hl]) grow(x + dx, -depth, z + dz);
    grow(x, 0, z);
  }
  const trackGeo = buildVoxelPositionTrack(track);
  if (trackGeo.ok) {
    for (const point of trackGeo.points) grow(point.x, point.y, point.z);
    if (trackGeo.marker) grow(trackGeo.marker.x, trackGeo.marker.y, trackGeo.marker.z);
  }
  return box;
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
 * @param {{track?:object|null, anomalies?:Array, fovDeg?:number, aspect?:number}} [content]
 *   `track` = 3B RADAR'ın çizdiği konum izi, `anomalies` = çizilen tespitler;
 *   ikisi de kadraj kutusuna girer (cihaz ve objeler AYNI kadrajda).
 * @returns {{pose:object, extent:object, boundaries:object|null,
 *   peakDepthM:number, range:object}|null}
 */
export function radarDataPose(cells = [], frame = null, unit = "m", content = {}) {
  // Kadraj da HUD/3B ile aynı çerçeveyi okur; hücre seyrekliği ölçüyü büyütmez.
  const extent = frameExtent(frame)
    || measuredExtent(Array.isArray(cells) ? cells : [], frame);
  if (!extent) return null;
  const peakDepthM = (Array.isArray(cells) ? cells : [])
    .reduce((m, cell) => Math.max(m, Number(cell.depth) || 0), 0);
  const boundaries = radarContentBounds({
    extent,
    cells: Array.isArray(cells) ? cells : [],
    frame,
    anomalies: content?.anomalies,
    track: content?.track,
  });
  return {
    pose: radarFitPose({
      widthM: extent.widthM,
      lengthM: extent.lengthM,
      peakDepthM,
      bounds: boundaries,
      fovDeg: content?.fovDeg,
      aspect: content?.aspect,
    }),
    extent,
    boundaries,
    peakDepthM,
    unit: depthUnitWord(unit),
    range: radarDepthRange(cells, unit),
  };
}

/** Ölçülen veriye tek seferlik kamera uyumu (otomatik kadraj değil, düğme). */
function fitRadarToData(get = (id) => document.getElementById(id), { auto = false } = {}) {
  const fit = radarDataPose(
    state.voxelRadarDepthCells || [],
    state.voxelRadarFrame,
    state.voxelRadarDepthUnit,
    {
      // CİHAZ + OBJELER AYNI KADRAJDA: konum izi ve tespit ayak izleri kutuya girer.
      track: state.voxelRadarPositionTrack || null,
      anomalies: state.voxelRadarAnomalies || [],
      fovDeg: state.camera?.fov,
      aspect: state.camera?.aspect,
    },
  );
  // ÖLÇÜM YOKSA KADRAJ KURULMAZ: yetkili çerçeve duruyor ama içine çizilecek
  // içerik yoksa (hücre/tespit/iz) kutu UYDURULMAZ — çizilmiş içeriğin kutusu
  // boşsa "kadraj kuruldu" demek ölçüsüz bir iddia olurdu.
  if (!fit || !fit.boundaries) {
    return { ok: false, reason: "ölçülen derinlik hücresi yok" };
  }
  if (!state.camera) return { ok: false, reason: "3B kamera hazır değil" };
  const { pose, extent, peakDepthM, range, unit } = fit;
  state.camera.position.set(...pose.position);
  state.controls?.target?.set?.(...pose.target);
  state.camera.lookAt(...pose.target);
  state.controls?.update?.();
  // Otomatik kadraj pozu hatırlanır: tarama büyürse yalnız bu pozdayken tazelenir.
  _autoFitPose = auto && state.controls?.target
    ? { position: state.camera.position.toArray(), target: state.controls.target.toArray() }
    : null;
  invalidate();
  const note = `Kadraj: ölçülen ${extent.widthM.toFixed(1)}×${extent.lengthM.toFixed(1)} m · tepe derinlik ${peakDepthM.toFixed(1)} ${unit}${range ? ` · ${range.text}` : ""}`;
  get("radar-legend-depth-bands")?.setAttribute("title", note);
  return { ok: true, extent, peakDepthM, unit, range };
}

/** Otomatik poz eşitlik payı: kamerayı biz kurduğumuz için yalnız kayan nokta gürültüsü. */
const AUTO_POSE_EPS = 1e-6;

/** Kamera hâlâ otomatik kadrajın bıraktığı pozdaysa `true` (operatör oynatmadı). */
function autoFitOwnsCamera() {
  if (!_autoFitPose || !state.camera) return false;
  const p = state.camera.position;
  if (Math.abs(p.x - _autoFitPose.position[0]) > AUTO_POSE_EPS) return false;
  if (Math.abs(p.y - _autoFitPose.position[1]) > AUTO_POSE_EPS) return false;
  if (Math.abs(p.z - _autoFitPose.position[2]) > AUTO_POSE_EPS) return false;
  if (!_autoFitPose.target) return true;
  const t = state.controls?.target;
  if (!t) return false;
  return Math.abs(t.x - _autoFitPose.target[0]) <= AUTO_POSE_EPS
    && Math.abs(t.y - _autoFitPose.target[1]) <= AUTO_POSE_EPS
    && Math.abs(t.z - _autoFitPose.target[2]) <= AUTO_POSE_EPS;
}

/** Radar açılışı: [22,16,24] · hedef (0,−6.5,0) — kısa süre sabitlenir. */
function lockRadarCamera() {
  _autoFitPose = null;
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
  // İLK ÖLÇÜM MÜ? Radar veri yokken açıldıysa kamera sabit poza kilitlenir
  // (`openVoxelRadarPanel` → `lockRadarCamera`); ilk veri gelince kadraj BİR
  // kez içeriğe oturtulur. Sonraki tazelemeler operatörün kamerasını EZMEZ.
  const hadDepthCells = !reset && (state.voxelRadarDepthCells?.length || 0) > 0;
  if (reset) {
    resetRadarDepthLedger(_depthLedger);
    _centerM = null;
    _autoFitPose = null;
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
  // AĞAÇ: birleşik gövdeler de saklanır (liste `objectRows` ile kurulur).
  state.voxelRadarBodies = Array.isArray(analysis?.bodies) ? analysis.bodies : [];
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
    // İLK VERİ: sabit kilidin pozu (22,16,24) ölçülen 29,8 m sahnede izin
    // 2 noktasını dışarıda bırakıyordu (NDC |x| 1.014). Kadraj tek kuralla
    // (`fitRadarToData` → `radarDataPose`) içeriğe oturtulur. TARAMA BÜYÜRSE
    // (çerçeve değişti) yalnız kamera HÂLÂ otomatik pozdaysa tazelenir —
    // operatörün elle kurduğu görünüm korunur.
    const refitForGrowth = frameChanged && autoFitOwnsCamera();
    if (cells.length > 0 && (!hadDepthCells || refitForGrowth)) {
      fitRadarToData(undefined, { auto: true });
    }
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
  if (!fitRadarToData(get, { auto: true }).ok) lockRadarCamera();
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
  _autoFitPose = null;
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

/**
 * Köprü hatasının TEK metni: hangi eylem + okunabilir sebep.
 *
 * `setStatus` çubuğun kendi durum satırıdır; hata oraya yazılır ki düğme
 * "hiçbir şey yapmadı" gibi görünmesin (sessiz yutma yok).
 */
function bridgeErrorText(action, err) {
  const reason = err instanceof Error ? err.message : String(err ?? "bilinmeyen hata");
  return `${action} başarısız: ${reason}`;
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
    // Operatörün kendi isteği: bundan sonra otomatik tazeleme yok.
    // GÖRÜNÜR ONAY tek kaynaktan: başarıda "kadraj kuruldu", yoksa SEBEP.
    setStatus(fitStatusText(fitRadarToData(get, { auto: false })));
  });

  // ORTAK EYLEM ÇUBUĞU (radar): üç ekranda aynı dört eylem. Sığdır yukarıda;
  // temizle/analiz/CSV kanonik yolu CANLI 3D'dedir — radar ikinci kopya yazmaz.
  //
  // KÖPRÜ HATASI SESSİZ KALMAZ: modül yüklenemezse ya da köprü içinde hata
  // olursa düğme "hiçbir şey yapmamış" gibi görünmesin diye sebep çubuğun
  // KENDİ durum satırına yazılır (başarı yolundaki metinler değişmez).
  get("radar-action-clear")?.addEventListener("click", () => {
    void import("../live/livePanel.js").then((live) => {
      live.clearLiveScreenFromRadar();
      syncVoxelRadarUi(get);
      setStatus("Sahne temizlendi");
    }).catch((err) => setStatus(bridgeErrorText("Temizle", err)));
  });
  get("radar-action-analyze")?.addEventListener("click", () => {
    void import("../live/livePanel.js").then((live) => {
      const result = live.analyzeLiveScreenFromRadar();
      setStatus(result ? "Analiz koştu" : "Analiz için ölçüm yok");
      syncVoxelRadarUi(get);
    }).catch((err) => setStatus(bridgeErrorText("Analiz", err)));
  });
  get("radar-action-csv")?.addEventListener("click", () => {
    // METİN TEK KAYNAKTAN: CANLI'nın dışa aktarma cümlesi (satır sayısı + dosya
    // adı) DÖNER ve aynen Temizle/Analiz ile aynı durum çubuğuna yazılır — radar
    // ikinci bir biçim icat etmez, gizli `live-capture-note` düğümüne bel bağlamaz.
    // Metin boş dönse bile satır SESSİZ kalmaz (köprü hatası dili).
    void import("../live/livePanel.js")
      .then(async (live) => {
        const result = await live.exportLiveCapturedCsv();
        setStatus(String(result?.text || "").trim() || bridgeErrorText("CSV", "metin dönmedi"));
      })
      .catch((err) => setStatus(bridgeErrorText("CSV", err)));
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
