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
  getVoxelRadarStats,
  VOXEL_MODES,
} from "../viewer/voxelRadarEngine.js";
import { depthBandLegendText, depthCellsFromAnalysis, measuredExtent } from "../viewer/voxelDepthCloud.js";
import { isTauriRuntime, loadSessionRecording, pickSessionRecording } from "../api/tauri.js";

/** Ham bayt → base64 (tarayıcı kayıt seçimi; Rust okuyucusunun yerine). */
function bytesToBase64(bytes) {
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

let _hudInterval = null;
let _relayRowsTimer = null;
let _cameraLockTimer = null;
let _lastFrame = 0;
let _lastFpsTime = performance.now();
let _fps = null;
let _selectedAnomaly = null;
let _selectionBound = false;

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

/** Yeniden kurulumda kullanılan TAM seçenek kümesi (state + görsel bayraklar). */
function addOptions(extra = {}) {
  return {
    gridResolution: state.voxelRadarGridRes,
    source: state.voxelRadarSource,
    depthCells: state.voxelRadarDepthCells,
    anomalies: state.voxelRadarAnomalies,
    frame: state.voxelRadarFrame,
    threshold: state.voxelRadarThreshold,
    zSlice: state.voxelRadarZSlice,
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
  if (count <= 0) return "Ölçülen derinlik hücresi yok — harita boş";
  // SINIF SAYAÇLARI TEK KAYNAKTAN (`detectionClass.formatDetectionClassCounts`):
  // dört sınıf her zaman yazılır, toplam tespit sayısına eşittir; oda/tünel
  // "metal" sayılmaz.
  const anomalies = Array.isArray(state.voxelRadarAnomalies) ? state.voxelRadarAnomalies : [];
  const counts = formatDetectionClassCounts(anomalies);
  const anomalyNote = counts ? ` · ${counts}` : "";
  // ÖLÇÜLEN metraj + ızgara aralığı: harita büyüyüp küçüldüğü için sayı şart.
  const extent = measuredExtent(state.voxelRadarDepthCells || [], state.voxelRadarFrame);
  const scaleNote = extent
    ? ` · ${extent.widthM.toFixed(1)}×${extent.lengthM.toFixed(1)} m · ızgara 1 m`
    : "";
  return label
    ? `Kayıttan: ${label} · ${count} derinlik hücresi · noktasal 3B harita${anomalyNote}${scaleNote}`
    : `Ölçülen ${count} derinlik hücresi · noktasal 3B harita${anomalyNote}${scaleNote}`;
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

  // Placeholder gizleme/gösterme (boş sahnede simülatör açılınca yer tutucuyu gizle)
  const placeholder = get("placeholder");
  if (placeholder) {
    if (active) {
      placeholder.dataset.hiddenByVoxel = "1";
      placeholder.style.display = "none";
    } else if (placeholder.dataset.hiddenByVoxel === "1") {
      delete placeholder.dataset.hiddenByVoxel;
      placeholder.style.display = "";
    }
  }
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

/** Ölçülen veriye tek seferlik kamera uyumu (otomatik kadraj değil, düğme). */
function fitRadarToData(get = (id) => document.getElementById(id)) {
  const extent = measuredExtent(state.voxelRadarDepthCells || [], state.voxelRadarFrame);
  if (!extent || !state.camera) return false;
  const peakDepthM = (state.voxelRadarDepthCells || []).reduce((m, cell) => Math.max(m, Number(cell.depth) || 0), 0);
  const pose = radarFitPose({ widthM: extent.widthM, lengthM: extent.lengthM, peakDepthM });
  state.camera.position.set(...pose.position);
  state.controls?.target?.set?.(...pose.target);
  state.camera.lookAt(...pose.target);
  state.controls?.update?.();
  invalidate();
  const note = `Kadraj: ölçülen ${extent.widthM.toFixed(1)}×${extent.lengthM.toFixed(1)} m · tepe derinlik ${peakDepthM.toFixed(1)} m`;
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
export function syncVoxelRadarDepth(analysis) {
  // Canlı temizlik (`null`) kayıt etiketini de siler: etiket yalnız eldeki
  // verinin kaynağını söyler, kalıcı bir "mod" değildir.
  if (!analysis) state.voxelRadarRecordingLabel = "";
  const cells = depthCellsFromAnalysis(analysis);
  state.voxelRadarDepthCells = cells;
  // Tespitler haritaya renkli işaret olarak girer; derinliği ölçülemeyen
  // tespit çizilmez (kural `buildAnomalyPoints`).
  state.voxelRadarAnomalies = Array.isArray(analysis?.detections)
    ? analysis.detections.filter((det) => det && det.depthKnown !== false)
    : [];
  if (analysis?.frame && Number(analysis.frame.widthM) > 0 && Number(analysis.frame.lengthM) > 0) {
    state.voxelRadarFrame = { widthM: Number(analysis.frame.widthM), lengthM: Number(analysis.frame.lengthM) };
  }
  if (isVoxelRadarActive() && state.voxelRadarSource === "live") {
    addVoxelRadar(addOptions({ keepCamera: true }));
    syncVoxelRadarUi();
    invalidate();
  }
  return cells.length;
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
  // RADAR GÖRÜNÜMÜ SABİT AÇI: canlı sekmeden kalan kadraj uçuşu/pozu radar
  // açılışında devralınmaz. Kısa bir kilit, uçuşun son karelerini de ezer;
  // sonrasında operatör kamerayı serbestçe döndürebilir.
  lockRadarCamera();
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
  removeVoxelRadar();
  clearRadarSelection(get);
  if (_relayRowsTimer) {
    clearInterval(_relayRowsTimer);
    _relayRowsTimer = null;
  }
  if (_cameraLockTimer) {
    clearInterval(_cameraLockTimer);
    _cameraLockTimer = null;
  }
  syncVoxelRadarUi(get);
  return false;
}

/**
 * KAYITTAN radar: dosyayı ÜRETİM zincirinden geçirip (çözüm → çerçeve/ızgara →
 * `analyzeLiveCells` → `depth.depthGrid`) derinlik bulutunu yayınlar.
 *
 * Zincir `ui/radar/radarReplay.js`te TEK yerde; burada ikinci bir derinlik
 * kuralı yok. Kayıt gerçek ölçümdür — simülasyon değildir, `source` "live" kalır.
 *
 * @param {string} path — `pick_session_recording` / kütüphaneden gelen dosya
 * @returns {Promise<object>} `radarDepthFromRecording` özeti
 */
export async function loadRadarRecording(path, { fileName = "", readRecording = null } = {}) {
  const target = String(path || "").trim();
  if (!target) return { ok: false, reason: "kayıt seçilmedi", cloudCount: 0, depthGridCount: 0 };
  const [{ radarDepthFromRecording }, { savedFieldRoleMaps, savedDeviceProfiles }] = await Promise.all([
    import("../radar/radarReplay.js"),
    import("./deviceLink.js"),
  ]);
  // Tarayıcı geliştirmesinde Rust okuyucusu YOK (`dev:vite`): dosya tarayıcıdan
  // seçilirse aynı çözücüye ham bayt olarak verilir (zincir değişmez).
  const reader = typeof readRecording === "function"
    ? readRecording
    : () => loadSessionRecording(target).then((file) => ({ ...file, fileName: file?.fileName || fileName }));
  const result = await radarDepthFromRecording({
    readRecording: reader,
    path: target,
    savedRoles: savedFieldRoleMaps(),
    savedProfiles: savedDeviceProfiles(),
  });
  if (!result.ok) return result;

  state.voxelRadarRecordingLabel = result.fileName;
  state.voxelRadarSource = "live";
  if (!isVoxelRadarActive()) addVoxelRadar(addOptions());
  syncVoxelRadarDepth(result.analysis);
  invalidate();
  return result;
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

  // 1b. KAYITTAN yükle (prob bağlı değilken gerçek ölçümle radar).
  const fileInput = get("radar-recording-file");
  const publishRecordingResult = (result) => {
    if (!result.ok) {
      setStatus(`Kayıt radarı kurulamadı: ${result.reason || "bilinmeyen sebep"}`);
      return;
    }
    syncVoxelRadarUi(get);
    setStatus(voxelRadarSourceStatus());
  };

  get("radar-load-recording")?.addEventListener("click", async () => {
    try {
      // Tarayıcı geliştirmesi: dosya girişi (Tauri invoke yok).
      if (!isTauriRuntime()) {
        if (!fileInput) {
          setStatus("Kayıt seçici yok — masaüstü uygulamasında çalıştırın");
          return;
        }
        fileInput.click();
        return;
      }
      setStatus("Kayıt seçiliyor…");
      const path = await pickSessionRecording();
      if (!path) {
        setStatus("Kayıt seçilmedi");
        return;
      }
      setStatus("Kayıt çözülüyor…");
      publishRecordingResult(await loadRadarRecording(path));
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    }
  });

  fileInput?.addEventListener("change", async (e) => {
    const file = e.target?.files?.[0];
    if (!file) return;
    try {
      setStatus("Kayıt çözülüyor…");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const result = await loadRadarRecording(file.name, {
        fileName: file.name,
        readRecording: async () => ({
          fileName: file.name,
          base64: bytesToBase64(bytes),
          transport: "ble",
          port: null,
          fieldRoles: null,
          unit: "",
        }),
      });
      publishRecordingResult(result);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      e.target.value = "";
    }
  });

  // 2. Görselleştirme Mod Butonları
  const modeBtns = [
    { id: "btn-voxel-mode-pointcloud", mode: VOXEL_MODES.POINTCLOUD },
    { id: "btn-voxel-mode-volumetric", mode: VOXEL_MODES.VOLUMETRIC },
    { id: "btn-voxel-mode-slicer", mode: VOXEL_MODES.SLICER },
  ];

  modeBtns.forEach(({ id, mode }) => {
    get(id)?.addEventListener("click", () => {
      modeBtns.forEach((b) => {
        const el = get(b.id);
        if (el) {
          el.classList.remove("active", "accent");
        }
      });
      const activeEl = get(id);
      if (activeEl) activeEl.classList.add("active", "accent");

      updateVoxelRadarUniforms({ renderMode: mode });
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
    updateVoxelRadarUniforms({ zSlice: val });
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
}
