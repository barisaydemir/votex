/**
 * planRescale.js — Harita okuma scalası (en/boy metre) değiştiğinde YÜKLÜ yüzeyi
 * yeniden analiz etmeden yeniden ölçekler.
 *
 * Kapsam: YALNIZ plan (XZ) ölçüleri.
 * - Normalize konumlar (cx/cy/rx/ry/outline, tünel x0..y1) değişmez: renderer
 *   bunları mapWidthM/mapDepthM ile dünya koordinatına çevirir.
 * - Dikey alanlar (depth_range_m, *_from_surface_m, height_m, depth_estimate_m,
 *   plume_height_m, depth/height normalize) değişmez — dikey aralık tek kaynaktır.
 * - Kalibrasyon bayrakları değişmez (0.4.188 fiziksel metre semantiği).
 * - mapWidthM <= 0 olan (0.4.189–0.4.222 dönemi kalibre-olmayan) arşivlerde
 *   hiçbir şey yapmaz (null döner).
 *
 * Tüm dönüşler safdır: girdi yüzey mutasyona uğramaz.
 */

const num = (v) => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

const pick = (obj, camel, snake) => (obj ? (obj[camel] ?? obj[snake] ?? null) : null);

const geom = (a, b) => Math.sqrt(Math.abs(a * b));

function hasKey(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/** Ölçeklenecek tek bir plan metresi alanını günceller (camel + varsa snake). */
function scaleKey(obj, camel, snake, factor) {
  const raw = obj[camel] ?? obj[snake];
  const value = num(raw);
  if (value == null) return;
  const scaled = value * factor;
  obj[camel] = scaled;
  if (hasKey(obj, snake)) obj[snake] = scaled;
}

function setBoth(obj, camel, snake, value) {
  obj[camel] = value;
  if (hasKey(obj, snake)) obj[snake] = value;
}

/**
 * Mevcut ve hedef plan ölçeğini + çarpanları çöz.
 * @returns {{curW:number,curD:number,nextW:number,nextD:number,fw:number,fd:number}|null}
 */
export function resolvePlanScale(surface, widthM, depthM) {
  if (!surface) return null;
  const curW = num(pick(surface, "mapWidthM", "map_width_m")) ?? num(pick(surface, "mapSizeM", "map_size_m"));
  if (!(curW > 0)) return null;
  const gridW = num(surface.gridW ?? surface.grid_w) || 1;
  const gridH = num(surface.gridH ?? surface.grid_h) || 1;
  const aspect = gridH / Math.max(gridW, 1);
  const curD = num(pick(surface, "mapDepthM", "map_depth_m")) ?? curW * aspect;
  const nextW = num(widthM) && widthM > 0 ? Number(widthM) : 24;
  const nextD = num(depthM) && depthM > 0 ? Number(depthM) : nextW * aspect;
  return {
    curW,
    curD,
    nextW,
    nextD,
    fw: nextW / curW,
    fd: nextD / curD,
  };
}

function scaleChamber(c, fw, fd) {
  const n = { ...c };
  scaleKey(n, "widthM", "width_m", fw);
  scaleKey(n, "lengthM", "length_m", fd);
  return n;
}

function scaleTunnel(t, g) {
  const n = { ...t };
  // Koridor genişliği kesit boyutu: yön bilinmediğinden geometrik ortalama
  scaleKey(n, "widthM", "width_m", g);
  return n;
}

function scaleMetal(m, fw, fd, g) {
  const n = { ...m };
  scaleKey(n, "widthM", "width_m", fw);
  scaleKey(n, "lengthM", "length_m", fd);
  scaleKey(n, "sizeM", "size_m", g);
  scaleKey(n, "spreadM", "spread_m", g);
  return n;
}

function scaleWater(w, fw, fd) {
  const n = { ...w };
  scaleKey(n, "widthM", "width_m", fw);
  scaleKey(n, "lengthM", "length_m", fd);
  scaleKey(n, "areaM2", "area_m2", fw * fd);
  return n;
}

/**
 * Yüklü yüzeyi en/boy metre değerlerine göre yeniden ölçekler.
 * Değişiklik yoksa / uygulanamazsa null döner.
 */
export function rescaleSurfacePlan(surface, widthM, depthM) {
  const plan = resolvePlanScale(surface, widthM, depthM);
  if (!plan) return null;
  if (Math.abs(plan.fw - 1) < 1e-6 && Math.abs(plan.fd - 1) < 1e-6) return null;

  const g = geom(plan.fw, plan.fd);
  const out = { ...surface };

  setBoth(out, "mapWidthM", "map_width_m", plan.nextW);
  setBoth(out, "mapSizeM", "map_size_m", plan.nextW);
  setBoth(out, "mapDepthM", "map_depth_m", plan.nextD);
  setBoth(out, "renderWidthUnits", "render_width_units", plan.nextW);
  setBoth(out, "renderDepthUnits", "render_depth_units", plan.nextD);
  // buildMesh yeniden hesaplar; bayraklara ve render_depth_units_range'e dokunulmaz
  delete out._computedMapW;
  delete out._computedMapD;

  const s = surface.structures || {};
  out.structures = {
    ...s,
    chambers: (s.chambers || []).map((c) => scaleChamber(c, plan.fw, plan.fd)),
    tunnels: (s.tunnels || []).map((t) => scaleTunnel(t, g)),
    metals: (s.metals || []).map((m) => scaleMetal(m, plan.fw, plan.fd, g)),
    waters: (s.waters || []).map((w) => scaleWater(w, plan.fw, plan.fd)),
  };

  return out;
}
