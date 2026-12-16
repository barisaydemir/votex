/**
 * thermalGroundView.js — "TERMAL 3D" SEKMESİ: zemine izdüşümlü termal harita.
 *
 * Kural ve geometri `device/thermalGround.js`te (saf, testli); bu modül yalnız
 * biriktirir, ayarları tutar ve çizer. Ana 3B sahneye dokunmaz: kendi
 * Three.js sahnesi `#viewer` üstündeki örtüde (`#thermal3d`) açılır; sekme
 * kapalıyken çizim döngüsü durur ama veri birikmeye devam eder.
 *
 * Pusula: sabit demir sapması oturumdan oturuma değişiyor (X'te −4…−240, alan
 * ~200) → ham yön güvenilmez. Gelen #7–#9 örnekleriyle `fitMagCalibration`
 * kapıları geçene kadar denenir; geçince sabitlenir ve harita yeniden başlar
 * (önceki noktalar ayarsız yönle yerleşmişti). Ayar yokken harita çizilir ama
 * durum satırı uyarır.
 */

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

import { applyMagCalibration, fitMagCalibration } from "../device/magCalibration.js";
import {
  THERMAL_GROUND_DEFAULTS,
  createThermalGroundMap,
  projectThermalFrame,
} from "../device/thermalGround.js";
import { createThermalFlatField, thermalFlatText } from "../device/thermalFlatField.js";
import { thermalColor, thermalScale } from "../device/thermalView.js";

const STORE_KEY = "votex.thermalGround.v1";
/** Piksel sapmaları sensöre aittir: oturumlar arası saklanır. */
const FLAT_KEY = "votex.thermalFlat.v1";
/** Kaç güncellemede bir piksel sapmaları saklanır. */
const FLAT_SAVE_EVERY = 20;
/** Bu kadar saniyedir okunmayan hücre soluk çizilir. */
export const CELL_STALE_S = 15;
/** Pusula ayarı kaç örnekte bir yeniden denenir / en çok kaç örnek tutulur. */
const MAG_FIT_EVERY = 40;
const MAG_SAMPLES_MAX = 3000;

const SETTING_KEYS = ["fovDeg", "rotation", "mirror", "headingSign", "fallbackHeightCm"];

function loadSettings() {
  const base = { ...THERMAL_GROUND_DEFAULTS };
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(STORE_KEY) || "null");
    if (raw && typeof raw === "object") for (const k of SETTING_KEYS) if (k in raw) base[k] = raw[k];
  } catch (_) {
    /* bozuk kayıt: varsayılan */
  }
  return base;
}

function saveSettings(settings) {
  try {
    const out = {};
    for (const k of SETTING_KEYS) out[k] = settings[k];
    globalThis.localStorage?.setItem(STORE_KEY, JSON.stringify(out));
  } catch (_) {
    /* depolama yoksa yalnız oturumluk */
  }
}

function loadFlat() {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(FLAT_KEY) || "null");
  } catch (_) {
    return null;
  }
}

const FLAT = { field: createThermalFlatField(loadFlat()), seen: 0, dirty: false, lifecycleBound: false };

/** Uygulama kapanırken / aralıklı olarak öğrenilen sapmaları kaydeder. @returns {boolean} yazıldı mı */
export function flushThermalFlat() {
  const store = globalThis.localStorage;
  if (!FLAT.dirty || !store?.setItem) return false;
  try {
    store.setItem(FLAT_KEY, JSON.stringify({ offsets: FLAT.field.snapshot().offsets }));
    FLAT.dirty = false;
    return true;
  } catch (_) {
    return false;
  }
}

/** Piksel sapmasını sıfırlar (düğme ve sınama için tek yol). */
export function resetThermalFlat() {
  FLAT.field.reset();
  FLAT.dirty = false;
  try {
    globalThis.localStorage?.removeItem(FLAT_KEY);
  } catch (_) {
    /* yok */
  }
}

/**
 * Ham termal güncellemeyi PİKSEL AYARINDAN geçirir (öğren + düzelt) — 8×8
 * kutu ve TERMAL 3D aynı düzeltilmiş kareyi kullanır (tek kaynak).
 * Öğrenilen sapmalar aralıklı (FLAT_SAVE_EVERY) ve kapanışta (pagehide/
 * beforeunload → `flushThermalFlat`) saklanır; kısa oturumda da kaybolmaz.
 * @returns {object} düzeltilmiş güncelleme (girdi değişmez)
 */
export function prepareThermalFrame(payload) {
  if (FLAT.field.learn(payload)) FLAT.dirty = true;
  FLAT.seen += 1;
  if (FLAT.seen % FLAT_SAVE_EVERY === 0) flushThermalFlat();
  return FLAT.field.apply(payload);
}

/** Piksel ayarı durum metni (kutu ve sekme aynı cümleyi basar). */
export function thermalFlatStatusText() {
  return thermalFlatText(FLAT.field.status());
}

/** Lidar geçerliyken yedek yükseklik değişikliği haritayı sıfırlamaz (geometri aynı). */
export function settingResetsMap(key, last) {
  if (key === "fallbackHeightCm" && last?.heightSource === "lidar") return false;
  return true;
}

const S = {
  settings: loadSettings(),
  map: createThermalGroundMap({ cellM: THERMAL_GROUND_DEFAULTS.cellM }),
  magSamples: [],
  magCal: null,
  magTried: 0,
  refAzimuthDeg: null,
  last: null,
  lastHead: null,
  frames: 0,
  note: "",
};

/** Ayar ya da pusula değişince harita baştan kurulur (eski geometri karışmaz). */
function restartMap(note) {
  S.map.reset();
  S.refAzimuthDeg = null;
  S.note = note || "";
}

function noteMagSample(head) {
  if (S.magCal?.ok) return;
  const mag = head.slice(6, 9).map(Number);
  if (!mag.every(Number.isFinite)) return;
  S.magSamples.push({ mag });
  if (S.magSamples.length > MAG_SAMPLES_MAX) S.magSamples.splice(0, S.magSamples.length - MAG_SAMPLES_MAX);
  S.magTried += 1;
  if (S.magTried % MAG_FIT_EVERY !== 0) return;
  const fit = fitMagCalibration(S.magSamples);
  S.magCal = fit;
  if (fit.ok) restartMap("pusula ayarlandı — harita yeniden başladı");
}

/**
 * `bt-thermal` yükü (deviceLink'ten). Sekme kapalıyken de biriktirir.
 * @param {{pixels:Array<number|null>, age:number[], head:number[], rx_at_ms?:number}} payload
 */
export function feedThermalGround(payload) {
  const head = Array.isArray(payload?.head) ? payload.head.map(Number) : null;
  if (!head || head.length < 12) return;
  S.frames += 1;
  S.lastHead = head;
  noteMagSample(head);
  const mag = S.magCal?.ok ? applyMagCalibration(head.slice(6, 9), S.magCal) : null;
  const res = projectThermalFrame(payload, {
    ...S.settings,
    mag,
    refAzimuthDeg: S.refAzimuthDeg ?? undefined,
  });
  if (S.refAzimuthDeg == null && res.azimuthDeg != null) S.refAzimuthDeg = res.azimuthDeg;
  S.last = res;
  if (res.ok) S.map.add(res.points, nowMs());
  if (VIEW.open) VIEW.dirty = true;
}

function nowMs() {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/** Durum satırı (saf; test edilir). */
export function thermalGroundStatus({ frames, last, magCal, stats, note, flat }) {
  if (!frames) return "Termal veri yok — cihazın anahtarını THERMAL konumuna alın.";
  const bits = [];
  if (last?.heightCm != null) {
    bits.push(`yükseklik ${Math.round(last.heightCm)} cm (${last.heightSource === "lidar" ? "lidar" : "yedek değer — lidar zemini görmüyor"})`);
  }
  if (last?.tiltDeg != null) bits.push(`eğim ${Math.round(last.tiltDeg)}°`);
  bits.push(magCal?.ok ? "pusula ayarlı" : "pusula AYARSIZ: yerinde durup cihazı yavaşça her yöne çevirin");
  if (flat) bits.push(flat);
  if (stats?.count) {
    const f = (c) => c.toFixed(1).replace(".", ",");
    bits.push(`${stats.count} hücre · ${f(stats.minC)}–${f(stats.maxC)} °C`);
  }
  if (last && !last.ok && last.reason) bits.push(last.reason);
  if (note) bits.push(note);
  return bits.join(" · ");
}

// ── çizim ──
const VIEW = {
  open: false,
  dirty: true,
  renderer: null,
  scene: null,
  camera: null,
  controls: null,
  cells: null,
  capacity: 0,
  device: null,
  aimLine: null,
  footprint: null,
  raf: 0,
  resize: null,
  drawnVersion: -1,
  drawnAt: 0,
};

const $ = (id) => document.getElementById(id);

/** Harita (x sağ, y ileri, z yukarı) → Three (x, y yukarı, −z ileri). */
const v3 = (x, y, z = 0) => new THREE.Vector3(x, z, -y);

function ensureScene() {
  if (VIEW.renderer) return true;
  const host = $("thermal3d-canvas");
  if (!host) return false;
  try {
    VIEW.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch (e) {
    console.warn("[termal3d] WebGL açılamadı:", e);
    return false;
  }
  VIEW.renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1));
  host.appendChild(VIEW.renderer.domElement);
  VIEW.scene = new THREE.Scene();
  VIEW.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 100);
  VIEW.camera.position.set(0, 3.2, 2.6);
  VIEW.controls = new OrbitControls(VIEW.camera, VIEW.renderer.domElement);
  VIEW.controls.target.set(0, 0, -1.2);
  VIEW.controls.update();
  VIEW.controls.addEventListener("change", () => { VIEW.dirty = true; });

  const grid = new THREE.GridHelper(10, 20, 0x3edc8c, 0x2a3a34);
  grid.material.transparent = true;
  grid.material.opacity = 0.35;
  VIEW.scene.add(grid);
  // "İleri" oku: ilk karenin baktığı yön.
  VIEW.scene.add(new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), v3(0, 0, 0.002), 0.6, 0x3aa8ff, 0.12, 0.07));

  VIEW.device = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), new THREE.MeshBasicMaterial({ color: 0x3edc8c }));
  VIEW.scene.add(VIEW.device);
  VIEW.aimLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x3edc8c }));
  VIEW.scene.add(VIEW.aimLine);
  VIEW.footprint = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
  VIEW.scene.add(VIEW.footprint);

  VIEW.resize = new ResizeObserver(() => resize());
  VIEW.resize.observe(host);
  resize();
  return true;
}

function resize() {
  const host = $("thermal3d-canvas");
  if (!host || !VIEW.renderer) return;
  const w = Math.max(1, host.clientWidth);
  const h = Math.max(1, host.clientHeight);
  VIEW.renderer.setSize(w, h, false);
  VIEW.renderer.domElement.style.width = "100%";
  VIEW.renderer.domElement.style.height = "100%";
  VIEW.camera.aspect = w / h;
  VIEW.camera.updateProjectionMatrix();
  VIEW.dirty = true;
}

function ensureCapacity(n) {
  if (VIEW.cells && n <= VIEW.capacity) return;
  if (VIEW.cells) {
    VIEW.scene.remove(VIEW.cells);
    VIEW.cells.geometry.dispose();
    VIEW.cells.material.dispose();
  }
  VIEW.capacity = Math.min(S.map.maxCells, Math.max(1024, 2 ** Math.ceil(Math.log2(Math.max(1, n)))));
  const size = S.map.cellM * 0.96;
  const geo = new THREE.PlaneGeometry(size, size);
  geo.rotateX(-Math.PI / 2);
  VIEW.cells = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), VIEW.capacity);
  VIEW.cells.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  VIEW.scene.add(VIEW.cells);
}

const _m = new THREE.Matrix4();
const _c = new THREE.Color();
const STALE_GRAY = new THREE.Color(0x30363c);

function drawCells() {
  const cells = S.map.cells();
  const stats = S.map.stats();
  ensureCapacity(cells.length);
  const n = Math.min(cells.length, VIEW.capacity);
  const sc = thermalScale(stats);
  const now = nowMs();
  for (let i = 0; i < n; i += 1) {
    const cell = cells[i];
    _m.makeTranslation(cell.x, 0.003, -cell.y);
    VIEW.cells.setMatrixAt(i, _m);
    const [r, g, b] = sc ? thermalColor((cell.c - sc.lo) / (sc.hi - sc.lo)) : [128, 128, 128];
    _c.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
    if ((now - cell.t) / 1000 > CELL_STALE_S) _c.lerp(STALE_GRAY, 0.6);
    VIEW.cells.setColorAt(i, _c);
  }
  VIEW.cells.count = n;
  VIEW.cells.instanceMatrix.needsUpdate = true;
  if (VIEW.cells.instanceColor) VIEW.cells.instanceColor.needsUpdate = true;
  renderLegend(stats, sc);
}

function drawDevice() {
  const last = S.last;
  const h = last?.heightCm != null ? last.heightCm / 100 : 1;
  VIEW.device.position.copy(v3(0, 0, h));
  const aim = last?.aim;
  VIEW.aimLine.visible = !!aim;
  if (aim) VIEW.aimLine.geometry.setFromPoints([v3(0, 0, h), v3(aim.x, aim.y, 0.004)]);
  // Görüş alanının zemindeki izi: köşe pikselleri bu duruşla düşürülür.
  const head = S.lastHead;
  let corners = null;
  if (head) {
    const probe = projectThermalFrame(
      { head, pixels: new Array(64).fill(0), age: new Array(64).fill(0) },
      {
        ...S.settings,
        mag: S.magCal?.ok ? applyMagCalibration(head.slice(6, 9), S.magCal) : null,
        refAzimuthDeg: S.refAzimuthDeg ?? undefined,
      },
    );
    const at = (k) => probe.points.find((p) => p.k === k);
    const pts = [0, 7, 63, 56].map(at);
    if (pts.every(Boolean)) corners = pts.map((p) => v3(p.x, p.y, 0.005));
  }
  VIEW.footprint.visible = !!corners;
  if (corners) VIEW.footprint.geometry.setFromPoints(corners);
}

function renderLegend(stats, sc) {
  const el = $("thermal3d-legend");
  if (!el) return;
  if (!sc) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const stops = [0, 0.25, 0.5, 0.75, 1].map((t) => `rgb(${thermalColor(t).join(",")}) ${t * 100}%`).join(",");
  const f = (c) => `${c.toFixed(1).replace(".", ",")} °C`;
  el.innerHTML = `<span>${f(sc.lo)}</span><span class="thermal3d-bar" style="background:linear-gradient(90deg,${stops})"></span><span>${f(sc.hi)}</span>`;
}

function renderStatus() {
  const el = $("thermal3d-status");
  if (el) {
    el.textContent = thermalGroundStatus({
      frames: S.frames,
      last: S.last,
      magCal: S.magCal,
      stats: S.map.stats(),
      note: S.note,
      flat: thermalFlatStatusText(),
    });
  }
}

function loop() {
  VIEW.raf = 0;
  if (!VIEW.open) return;
  const now = nowMs();
  // Bayatlama zamanla da değişir: veri gelmese de saniyede bir yeniden boya.
  if (VIEW.dirty || S.map.version() !== VIEW.drawnVersion || now - VIEW.drawnAt > 1000) {
    drawCells();
    drawDevice();
    renderStatus();
    VIEW.drawnVersion = S.map.version();
    VIEW.drawnAt = now;
    VIEW.dirty = false;
    VIEW.renderer.render(VIEW.scene, VIEW.camera);
  }
  VIEW.raf = requestAnimationFrame(loop);
}

export function openThermalGround() {
  const box = $("thermal3d");
  if (!box) return;
  box.hidden = false;
  VIEW.open = true;
  $("view-thermal3d")?.classList.add("active");
  if (!ensureScene()) {
    renderStatus();
    const el = $("thermal3d-status");
    if (el) el.textContent = "3B çizim açılamadı (WebGL yok).";
    return;
  }
  resize();
  VIEW.dirty = true;
  if (!VIEW.raf) VIEW.raf = requestAnimationFrame(loop);
}

export function closeThermalGround() {
  VIEW.open = false;
  const box = $("thermal3d");
  if (box) box.hidden = true;
  $("view-thermal3d")?.classList.remove("active");
  if (VIEW.raf) cancelAnimationFrame(VIEW.raf);
  VIEW.raf = 0;
}

function syncControls() {
  const s = S.settings;
  const set = (id, prop, value) => {
    const el = $(id);
    if (el) el[prop] = value;
  };
  set("thermal3d-fov", "value", String(s.fovDeg));
  set("thermal3d-rotation", "value", String(s.rotation));
  set("thermal3d-mirror", "checked", !!s.mirror);
  set("thermal3d-heading-flip", "checked", Number(s.headingSign) < 0);
  set("thermal3d-height", "value", String(s.fallbackHeightCm));
}

function applySetting(key, value) {
  S.settings = { ...S.settings, [key]: value };
  saveSettings(S.settings);
  if (settingResetsMap(key, S.last)) {
    restartMap("ayar değişti — harita yeniden başladı");
  } else {
    S.note = "yedek yükseklik değişti (lidar kullanılıyor — harita korundu)";
  }
  VIEW.dirty = true;
  if (VIEW.open) renderStatus();
}

/** Düğme ve ayarları bağlar (bir kez). */
export function bindThermalGroundView() {
  const toggle = $("view-thermal3d");
  if (!toggle || toggle.dataset.bound === "1") return;
  toggle.dataset.bound = "1";
  toggle.addEventListener("click", () => (VIEW.open ? closeThermalGround() : openThermalGround()));
  $("thermal3d-close")?.addEventListener("click", closeThermalGround);
  $("thermal3d-clear")?.addEventListener("click", () => {
    restartMap("harita temizlendi");
    VIEW.dirty = true;
  });
  $("thermal3d-recal")?.addEventListener("click", () => {
    S.magCal = null;
    S.magSamples = [];
    S.magTried = 0;
    restartMap("pusula ayarı yeniden başladı — cihazı yavaşça her yöne çevirin");
    VIEW.dirty = true;
  });
  $("thermal3d-flat-reset")?.addEventListener("click", () => {
    resetThermalFlat();
    restartMap("piksel ayarı sıfırlandı — cihazı gezdirin");
    VIEW.dirty = true;
  });
  // Kapanışta öğrenilen sapmalar yazılır (kısa oturumda da kalmaz).
  if (!FLAT.lifecycleBound && typeof globalThis.addEventListener === "function") {
    FLAT.lifecycleBound = true;
    globalThis.addEventListener("pagehide", flushThermalFlat);
    globalThis.addEventListener("beforeunload", flushThermalFlat);
  }
  syncControls();
  $("thermal3d-fov")?.addEventListener("change", (e) => applySetting("fovDeg", Number(e.target.value) || 60));
  $("thermal3d-rotation")?.addEventListener("change", (e) => applySetting("rotation", Number(e.target.value) || 0));
  $("thermal3d-mirror")?.addEventListener("change", (e) => applySetting("mirror", !!e.target.checked));
  $("thermal3d-heading-flip")?.addEventListener("change", (e) => applySetting("headingSign", e.target.checked ? -1 : 1));
  $("thermal3d-height")?.addEventListener("change", (e) => {
    const v = Math.min(300, Math.max(10, Number(e.target.value) || 100));
    e.target.value = String(v);
    applySetting("fallbackHeightCm", v);
  });
}

/** Yalnız sınama: iç durum (salt okunur özet). */
export function _thermalGroundState() {
  return { frames: S.frames, cells: S.map.stats().count, refAzimuthDeg: S.refAzimuthDeg, magOk: !!S.magCal?.ok, open: VIEW.open };
}
