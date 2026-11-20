/**
 * voxelRadarEngine.js — VOTEX Ultra-HD 3B Yer Altı Radar ve Anomali Voksel Motoru.
 *
 * GPU hızlandırmalı GLSL ShaderMaterial & 3B nokta bulutu / voksel hacmi.
 * Mevcut sahne, kamera ve analiz yapılarını bozmadan tak-çıkar katman olarak çalışır.
 * Hem sanal saha simülasyonunu (Tur 83 kalibrasyon kutusu, metalik oda, tünel)
 * hem de gerçek ölçüm matrisinin 3B tersinir (inversion) hacmini çizer.
 */

import * as THREE from "three";
import { state } from "../app/state.js";
import { invalidate, onPreRender, offPreRender } from "./scene.js";
import { normalizeLegacyResult } from "./legacyNormalize.js";
import {
  buildAnomalyOutlines,
  buildAnomalyPoints,
  buildDepthCloudData,
  filterAnomaliesByDepthRange,
  frameExtent,
  measuredExtent,
  unknownAnomalyPositions,
} from "./voxelDepthCloud.js";
import { buildVoxelPositionTrack } from "./voxelPositionTrack.js";

export const VOXEL_RADAR_LAYER_NAME = "voxelRadarLayer";
export const VOXEL_POINTS_NAME = "voxelRadarPoints";
export const VOXEL_ANOMALY_NAME = "voxelRadarAnomalies";
export const VOXEL_ANOMALY_OUTLINE_NAME = "voxelRadarAnomalyOutlines";
export const VOXEL_UNKNOWN_LABEL_NAME = "voxelRadarUnknownLabels";
export const VOXEL_GRID_NAME = "voxelRadarGrid";
export const VOXEL_STRATA_NAME = "voxelRadarStrata";
export const VOXEL_CALIBRATION_NAME = "voxelRadarCalibration";
export const VOXEL_SLICER_PLANE_NAME = "voxelRadarSlicerPlane";
export const VOXEL_POSITION_TRACK_NAME = "voxelRadarPositionTrack";
export const VOXEL_POSITION_MARKER_NAME = "voxelRadarPositionMarker";

export const VOXEL_MODES = Object.freeze({
  POINTCLOUD: "pointcloud",
  VOLUMETRIC: "volumetric",
  SLICER: "slicer",
});

/** Varsayılan boyutlar (metre) */
export const DEFAULT_FRAME = Object.freeze({
  WIDTH: 24.0,  // X ekseni
  HEIGHT: 15.0, // Z ekseni (sahada derinlik plan genişliği)
  DEPTH: 15.0,  // Y ekseni (yeraltı derinliği, 0 -> -15m)
});

/** GLSL Vertex Shader: Dinamik nokta ölçekleme, derinlik sönümlemesi ve kesit elemesi */
export const VERTEX_SHADER = `
  attribute float aIntensity;
  attribute float aFade;
  attribute vec3 aColor;

  uniform float uPointSize;
  uniform float uThreshold;
  uniform float uZSlice;
  // SAHA dilim aralığı: uSliceTo > uSliceFrom ise yalnız [from,to] çizilir.
  // 0/0 = kapalı; masaüstü slicer'ın ±1.2 m davranışı aynen korunur.
  uniform float uSliceFrom;
  uniform float uSliceTo;
  uniform float uMode; // 0: pointcloud, 1: volumetric, 2: slicer
  uniform float uTime;
  uniform float uDepthScale; // ÖLÇÜLEN en derin nokta (m)
  uniform float uDepthCue;   // 1: derinlik boyut/opaklık ipucu açık

  varying vec3 vColor;
  varying float vIntensity;
  varying float vFade;
  varying float vDepthCue;
  varying float vVisible;

  void main() {
    vColor = aColor;
    vIntensity = aIntensity;
    vFade = aFade;

    // Sahne koordinatlarında Y ekseni derinliktir (0 yüzey, negatif yeraltı)
    float depthMeters = -position.y;
    // Derinlik ipucu ÖLÇEKLİ: en derin ölçüme göre 0..1. Yakın nokta büyük/
    // parlak, uzak nokta küçük/soluk — renk bandı da aynı derinlikten gelir.
    vDepthCue = clamp(depthMeters / max(uDepthScale, 0.01), 0.0, 1.0) * uDepthCue;
    vVisible = 1.0;

    if (aIntensity < uThreshold || depthMeters < uZSlice) {
      vVisible = 0.0;
    }

    // SAHA dilim aralığı: seçilen bandın DIŞINDA kalan ölçüm çizilmez.
    // Aralık kapalıysa masaüstü Kesit Analiz davranışı (uZSlice ±1.2 m) korunur.
    if (uSliceTo > uSliceFrom) {
      if (depthMeters < uSliceFrom || depthMeters > uSliceTo) {
        vVisible = 0.0;
      }
    } else if (uMode > 1.5) {
      // Kesit Analiz Modu (Slicer): Sadece kesit düzlemine yakın 1.2m dilimi göster
      float distToSlice = abs(depthMeters - uZSlice);
      if (distToSlice > 1.2) {
        vVisible = 0.0;
      }
    }

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float intensityBoost = 0.75 + (aIntensity * 1.15);
    if (uMode > 0.5 && uMode < 1.5) {
      // Voksel modunda daha dolgun blok görünümü
      intensityBoost *= 1.85;
    }

    // Derinlik: uzak nokta küçülür (en fazla ~%45). Solma ayrı kanaldan gelir:
    // defterde eskiyen nokta da küçülür ama shader eşiği onu silmez.
    float depthScale = mix(1.0, mix(1.2, 0.55, vDepthCue), uDepthCue);
    float ageScale = 0.5 + 0.5 * clamp(aFade, 0.0, 1.0);

    float wave = sin(position.x * 0.4 - uTime * 2.5) * 0.08;
    float distZ = max(-mvPosition.z, 0.1);
    // EKRANDA KAYBOLMAYAN TABAN: kamera uzaklaşınca nokta 1 px altına düşüp
    // "hemen kayboluyor" görünüyordu. Derinlik/yaş ölçeği küçültmeye devam
    // eder, ama nokta en az 2 px kalır (iz görünür, ölçü değişmez).
    gl_PointSize = max(2.0, (uPointSize * intensityBoost + wave) * (180.0 / distZ) * depthScale * ageScale);

    if (vVisible < 0.5) {
      gl_PointSize = 0.0;
    }
  }
`;

/** GLSL Fragment Shader: Dairesel parçacık veya kare voksel blok ve sıcak çekirdek parlaması */
export const FRAGMENT_SHADER = `
  uniform float uOpacity;
  uniform float uMode;

  varying vec3 vColor;
  varying float vIntensity;
  varying float vFade;
  varying float vDepthCue;
  varying float vVisible;

  void main() {
    if (vVisible < 0.5) discard;

    vec2 coord = gl_PointCoord - vec2(0.5);
    float dist = length(coord);

    if (uMode > 0.5 && uMode < 1.5) {
      // Voksel modu: Kare blok görünümü
      if (abs(coord.x) > 0.46 || abs(coord.y) > 0.46) discard;
    } else {
      // Nokta bulutu & Kesit modu: Dairesel disk
      if (dist > 0.5) discard;
    }

    float radialFalloff = 1.0 - smoothstep(0.15, 0.5, dist);
    // Ölçüm parlaklığı (vIntensity) eşikte kullanılır; yaş solması (vFade) ve
    // derinlik (vDepthCue) yalnız opaklığı azaltır — ani yok olma yok.
    float ageAlpha = mix(0.25, 1.0, clamp(vFade, 0.0, 1.0));
    float depthAlpha = 1.0 - 0.45 * clamp(vDepthCue, 0.0, 1.0);
    float finalAlpha = uOpacity * radialFalloff * (0.45 + vIntensity * 0.55) * ageAlpha * depthAlpha;

    // Yüksek anomalide sıcak çekirdek parlaması
    vec3 finalColor = vColor + (vec3(0.25, 0.25, 0.25) * pow(clamp(vIntensity, 0.0, 1.0), 3.0) * radialFalloff);

    gl_FragColor = vec4(finalColor, finalAlpha);
  }
`;

/** Jeofizik Renk Haritası (Jet/Viridis melezi: Koyu Mavi -> Camgöbeği -> Yeşil -> Sarı -> Kırmızı -> Beyaz) */
export function getGeophysicalColor(val) {
  const c = new THREE.Color();
  const v = Math.max(0.0, Math.min(1.0, Number(val) || 0.0));
  if (v < 0.25) {
    c.setRGB(0.05, 0.2 + v * 2.0, 0.65 + v * 1.4);
  } else if (v < 0.5) {
    const t = (v - 0.25) * 4.0;
    c.setRGB(0.05 + t * 0.15, 0.7 + t * 0.2, 1.0 - t * 0.55);
  } else if (v < 0.78) {
    const t = (v - 0.5) / 0.28;
    c.setRGB(0.2 + t * 0.8, 0.9 - t * 0.15, 0.45 - t * 0.4);
  } else {
    const t = (v - 0.78) / 0.22;
    c.setRGB(1.0, 0.15 + t * 0.85, 0.05 + t * 0.95);
  }
  return c;
}

/** Sentetik Zemin ve Hedef Anomali Alan Simülasyonu */
export function evaluateSubsurfaceField(x, y, z, options = {}) {
  const applyNoise = options.noiseFilter !== false;
  const applyInterp = options.interpolation !== false;

  // 1. Çok Katmanlı Stratigrafi
  const undulation = Math.sin(x * 0.35) * Math.cos(y * 0.4) * 0.65;
  let strataVal = 0.12;
  if (z >= 2.5 + undulation && z < 8.5 + undulation * 1.3) {
    strataVal = 0.22;
  } else if (z >= 8.5 + undulation * 1.3) {
    strataVal = 0.30;
  }

  // 2. Ana Oda / Metalik Boşluk (X=14.2m, Y=7.8m, Z=7.8m)
  const dx1 = (x - 14.2) / 2.6;
  const dy1 = (y - 7.8) / 2.1;
  const dz1 = (z - 7.8) / 1.8;
  const distChamber = Math.sqrt(dx1 * dx1 + dy1 * dy1 + dz1 * dz1);
  const chamberSignal = distChamber < 1.35 ? Math.exp(-distChamber * distChamber * 1.8) * 0.98 : 0.0;

  // 3. Doğrusal İletken Tünel / Galeri
  const tunnelX = 6.2 + (y - 4.0) * 0.28;
  const tunnelZ = 5.2 + (y - 4.0) * 0.15;
  const distTunnel = Math.sqrt(Math.pow((x - tunnelX) / 0.95, 2) + Math.pow((z - tunnelZ) / 0.85, 2));
  const tunnelSignal = (y >= 2.5 && y <= 13.2 && distTunnel < 1.4)
    ? Math.exp(-distTunnel * distTunnel * 2.1) * 0.84
    : 0.0;

  // 4. Dağınık Mineral Cepleri
  const pocket1 = Math.exp(-((x - 19.5) ** 2 + (y - 3.2) ** 2 + (z - 4.2) ** 2) / 1.8) * 0.72;
  const pocket2 = Math.exp(-((x - 18.2) ** 2 + (y - 11.8) ** 2 + (z - 10.5) ** 2) / 2.4) * 0.79;
  const pocket3 = Math.exp(-((x - 10.5) ** 2 + (y - 11.5) ** 2 + (z - 11.2) ** 2) / 1.5) * 0.68;

  let intensity = Math.max(strataVal, chamberSignal, tunnelSignal, pocket1, pocket2, pocket3);

  if (!applyInterp) {
    intensity = Math.round(intensity * 6) / 6;
  }

  const pseudoNoise = Math.abs(Math.sin(x * 12.9898 + y * 78.233 + z * 37.719)) * 0.14;
  intensity += applyNoise ? pseudoNoise * 0.18 : pseudoNoise;

  return Math.min(1.0, Math.max(0.0, intensity));
}

/** Gerçek Ölçüm Matrisini 3B Hacme Enterpole Et */
function evaluateRealGridField(x, y, z, grid, frameW, frameH, frameD) {
  if (!grid || !grid.values?.length) return 0.0;
  const gw = grid.w;
  const gh = grid.h;

  // X ve Y koordinatlarını grid indeksine normalize et [0, 1]
  const u = Math.max(0, Math.min(1, x / frameW));
  const v = Math.max(0, Math.min(1, y / frameH));

  const gx = u * (gw - 1);
  const gy = v * (gh - 1);

  const x0 = Math.floor(gx);
  const x1 = Math.min(gw - 1, x0 + 1);
  const y0 = Math.floor(gy);
  const y1 = Math.min(gh - 1, y0 + 1);

  const tx = gx - x0;
  const ty = gy - y0;

  const v00 = Number(grid.values[y0 * gw + x0]) || 0;
  const v10 = Number(grid.values[y0 * gw + x1]) || 0;
  const v01 = Number(grid.values[y1 * gw + x0]) || 0;
  const v11 = Number(grid.values[y1 * gw + x1]) || 0;

  // Bilinear planar enterpolasyon
  const surfaceVal = (1 - tx) * (1 - ty) * v00 +
                     tx * (1 - ty) * v10 +
                     (1 - tx) * ty * v01 +
                     tx * ty * v11;

  // Derinlik sönümlemesi (manyetik dipol 1/r^2.5 düşüş modeli)
  const normVal = Math.min(1.0, Math.abs(surfaceVal) / Math.max(1e-4, grid.maxAbs || 1.0));
  const depthFactor = 1.0 / (1.0 + Math.pow(z / Math.max(1.0, frameD * 0.4), 2.2));

  return Math.min(1.0, Math.max(0.0, normVal * depthFactor));
}

/**
 * ÖLÇÜLEN derinlik hücrelerinden BufferGeometry kur.
 *
 * Hücre yoksa 0 noktalı geometri döner: ekran boş kalır (uydurma dolgu yok).
 * Aynı shader kullanılır — `uThreshold` düşük genlikli hücreleri eler.
 */
export function buildLiveDepthGeometry(cloud) {
  const data = cloud || { count: 0, positions: new Float32Array(0), colors: new Float32Array(0), intensities: new Float32Array(0), fades: new Float32Array(0), widthM: DEFAULT_FRAME.WIDTH, lengthM: DEFAULT_FRAME.HEIGHT, peakDepthM: 0 };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(data.positions, 3));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(data.colors, 3));
  geometry.setAttribute("aIntensity", new THREE.BufferAttribute(data.intensities, 1));
  // Yaş solması AYRI kanal: `aIntensity` ölçüm genliği olarak kalır ve shader
  // eşiği yalnız onu eler; eskiyen hücre eşiğe takılıp bir karede silinmez.
  geometry.setAttribute("aFade", new THREE.BufferAttribute(data.fades || new Float32Array(data.count || 0).fill(1), 1));
  geometry.userData = {
    totalPoints: data.count,
    activeCount: data.count,
    source: "live",
    // Ölçüm yoksa metraj da yazılmaz (uydurma çerçeve gösterme).
    dimensions: data.count > 0 ? `${Math.round(data.widthM)}×${Math.round(data.lengthM)}m` : "—",
    peakVal: data.intensities.reduce((m, v) => Math.max(m, v), 0),
    peakDepthM: data.peakDepthM,
    maxAbs: data.maxAbs || 0,
  };
  return geometry;
}

/** Voksel / Nokta Bulutu Geometrisini Kur */
export function buildVoxelGeometry(options = {}) {
  const res = options.gridResolution || 128;
  const frameW = options.frameWidth || DEFAULT_FRAME.WIDTH;
  const frameH = options.frameHeight || DEFAULT_FRAME.HEIGHT;
  const frameD = options.frameDepth || DEFAULT_FRAME.DEPTH;
  const isSimulation = options.simulation !== false;
  const realGrid = options.realGrid || null;

  let nx, ny, nz;
  if (res <= 14) { nx = 16; ny = 12; nz = 14; }
  else if (res <= 83) { nx = 44; ny = 30; nz = 34; }
  else if (res <= 96) { nx = 52; ny = 35; nz = 38; }
  else if (res <= 128) { nx = 62; ny = 42; nz = 44; }
  else { nx = 72; ny = 48; nz = 48; } // 256 Ultra-HD: 165,888 voksel

  const totalPoints = nx * ny * nz;
  const positions = new Float32Array(totalPoints * 3);
  const colors = new Float32Array(totalPoints * 3);
  const intensities = new Float32Array(totalPoints);
  const fades = new Float32Array(totalPoints).fill(1);

  const stepX = frameW / Math.max(1, nx - 1);
  const stepY = frameH / Math.max(1, ny - 1);
  const stepZ = frameD / Math.max(1, nz - 1);

  let ptr = 0;
  let peakVal = 0.0;
  let activeCount = 0;
  const threshold = options.threshold !== undefined ? options.threshold : 0.22;

  for (let ix = 0; ix < nx; ix++) {
    const x = ix * stepX;
    for (let iy = 0; iy < ny; iy++) {
      const y = iy * stepY;
      for (let iz = 0; iz < nz; iz++) {
        const z = iz * stepZ;

        const jx = (options.interpolation !== false) ? (Math.sin(iy * 3.1 + iz) * stepX * 0.18) : 0;
        const jy = (options.interpolation !== false) ? (Math.cos(ix * 2.7 + iz) * stepY * 0.18) : 0;
        const jz = (options.interpolation !== false) ? (Math.sin(ix * 1.9 + iy) * stepZ * 0.18) : 0;

        let intensity;
        if (!isSimulation && realGrid) {
          intensity = evaluateRealGridField(x + jx, y + jy, z + jz, realGrid, frameW, frameH, frameD);
        } else if (isSimulation) {
          intensity = evaluateSubsurfaceField(x + jx, y + jy, z + jz, options);
        } else {
          // GERÇEK mod istendi ama ölçüm yok: uydurma alana DÜŞÜLMEZ.
          // (Önceki kod burada `evaluateSubsurfaceField` çağırıyordu; simülasyon
          // kapatılsa bile aynı uydurma hacim “gerçek ölçüm” diye çiziliyordu.)
          intensity = 0.0;
        }

        if (intensity > peakVal) peakVal = intensity;
        if (intensity >= threshold) activeCount++;

        // Sahne hizalaması: X [-W/2, +W/2], Y derinlik [0, -D], Z genişlik [-H/2, +H/2]
        positions[ptr * 3]     = (x + jx) - frameW / 2;
        positions[ptr * 3 + 1] = -(z + jz);
        positions[ptr * 3 + 2] = (y + jy) - frameH / 2;

        intensities[ptr] = intensity;

        const col = getGeophysicalColor(intensity);
        colors[ptr * 3]     = col.r;
        colors[ptr * 3 + 1] = col.g;
        colors[ptr * 3 + 2] = col.b;

        ptr++;
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aIntensity", new THREE.BufferAttribute(intensities, 1));
  geometry.setAttribute("aFade", new THREE.BufferAttribute(fades, 1));
  geometry.userData = {
    totalPoints,
    dimensions: [nx, ny, nz],
    peakVal,
    activeCount,
  };

  return geometry;
}

/** Çerçeve, Katmanlar ve Kalibrasyon Yardımcıları */
export function buildEnvironmentHelpers(frameW, frameH, frameD, options = {}) {
  const group = new THREE.Group();
  group.name = VOXEL_STRATA_NAME;

  // 1. Ana Hacim Sınır Kutusu
  const boxGeo = new THREE.BoxGeometry(frameW, frameD, frameH);
  const edges = new THREE.EdgesGeometry(boxGeo);
  const lineMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 });
  const boundingBox = new THREE.LineSegments(edges, lineMat);
  boundingBox.position.set(0, -frameD / 2, 0);
  group.add(boundingBox);

  // 2. Yüzey Izgarası (Z = 0m)
  const surfaceGrid = new THREE.GridHelper(frameW, 24, 0x0284c7, 0x1e293b);
  surfaceGrid.scale.set(1, 1, frameH / frameW);
  surfaceGrid.position.set(0, 0, 0);
  group.add(surfaceGrid);

  // 3. Jeolojik Katman Çizgileri (-2.5m, -8.5m, -15m)
  const depths = [
    { z: -2.5, color: 0x10b981, opacity: 0.25 },
    { z: -8.5, color: 0xf59e0b, opacity: 0.25 },
    { z: -frameD, color: 0x64748b, opacity: 0.30 },
  ];
  depths.forEach((d) => {
    const planeGeo = new THREE.PlaneGeometry(frameW, frameH);
    const planeEdges = new THREE.EdgesGeometry(planeGeo);
    const pLine = new THREE.LineSegments(
      planeEdges,
      new THREE.LineBasicMaterial({ color: d.color, transparent: true, opacity: d.opacity * 2.0 }),
    );
    pLine.rotation.x = Math.PI / 2;
    pLine.position.set(0, d.z, 0);
    group.add(pLine);
  });

  // 4. Tur 83 Kalibrasyon Referans Kutusu (-0.2m, -2.4m)
  const calGroup = new THREE.Group();
  calGroup.name = VOXEL_CALIBRATION_NAME;
  const calBoxGeo = new THREE.BoxGeometry(1.0, 0.35, 1.0);
  const calMat = new THREE.MeshBasicMaterial({ color: 0xd946ef, wireframe: true, transparent: true, opacity: 0.9 });
  calGroup.add(new THREE.Mesh(calBoxGeo, calMat));

  const calCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xf0abfc }),
  );
  calGroup.add(calCore);
  calGroup.position.set(-frameW / 2 - 0.2, 0.18, -frameH / 2 - 2.4);
  group.add(calGroup);

  // 5. Etkileşimli Z-Derinlik Kesit Düzlemi (Slicer Plane)
  const sliceGeo = new THREE.PlaneGeometry(frameW + 0.4, frameH + 0.4);
  const sliceMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: options.renderMode === VOXEL_MODES.SLICER ? 0.22 : 0.08,
    depthWrite: false,
  });
  const slicerPlane = new THREE.Mesh(sliceGeo, sliceMat);
  slicerPlane.name = VOXEL_SLICER_PLANE_NAME;
  slicerPlane.rotation.x = Math.PI / 2;
  slicerPlane.position.set(0, 0, 0);
  group.add(slicerPlane);

  return group;
}

/** Saha dilimi aralığı: 0/0 veya ters aralık = süzgeç yok. */
function sliceRange(fromM, toM) {
  const from = Math.max(0, Number(fromM) || 0);
  const to = Math.max(0, Number(toM) || 0);
  return to > from ? { fromM: from, toM: to } : null;
}

/** Katmandaki adlı tespit görselini kaldır (geometri/malzeme sızdırmadan). */
function removeAnomalyVisual(layer, name) {
  const obj = layer?.getObjectByName?.(name);
  if (!obj) return;
  disposeObject(obj);
  obj.parent?.remove(obj);
}

/**
 * Tespit görsellerini kur/yenile: nokta, ayak izi + derinlik çubuğu ve
 * "?" etiketi. `range` verilirse üçü de aynı ölçülen derinliğe süzülür.
 *
 * Ayrı yardımcı çünkü saha dilimi değişince yalnız bu katman tazelenir;
 * derinlik bulutu, kamera ve konum izi yeniden kurulmaz.
 */
function attachAnomalyVisuals(layer, anomalies, range, baseMaterial, pointSize) {
  if (!layer) return null;
  removeAnomalyVisual(layer, VOXEL_ANOMALY_NAME);
  removeAnomalyVisual(layer, VOXEL_ANOMALY_OUTLINE_NAME);
  removeAnomalyVisual(layer, VOXEL_UNKNOWN_LABEL_NAME);

  const filtered = filterAnomaliesByDepthRange(anomalies, range);
  const anomalyPoints = buildAnomalyPoints(filtered);
  if (!baseMaterial || !anomalyPoints || anomalyPoints.count <= 0) return null;

  const anomalyGeometry = new THREE.BufferGeometry();
  anomalyGeometry.setAttribute("position", new THREE.BufferAttribute(anomalyPoints.positions, 3));
  anomalyGeometry.setAttribute("aColor", new THREE.BufferAttribute(anomalyPoints.colors, 3));
  anomalyGeometry.setAttribute("aIntensity", new THREE.BufferAttribute(anomalyPoints.intensities, 1));
  anomalyGeometry.setAttribute("aFade", new THREE.BufferAttribute(anomalyPoints.fades, 1));
  anomalyGeometry.userData = {
    totalPoints: anomalyPoints.count,
    kinds: anomalyPoints.kinds,
  };
  // `ShaderMaterial.clone()` uniform'ları zaten kopyalar — taban malzemenin
  // nokta boyu/eşiği bozulmaz.
  const anomalyMaterial = baseMaterial.clone();
  anomalyMaterial.uniforms.uPointSize.value = pointSize * 1.9;
  anomalyMaterial.uniforms.uThreshold.value = 0;
  // Nesne işareti de derinliğe göre hafifçe küçülür/solar; ayak izi ve dikey
  // çubuk tam ölçüyü taşır. Tam kapatma yakın/uzak işaretleri aynı boyutta
  // gösteriyordu; tam açma sığ işareti fazla küçültür.
  anomalyMaterial.uniforms.uDepthCue.value = 0.7;
  const anomalyMesh = new THREE.Points(anomalyGeometry, anomalyMaterial);
  anomalyMesh.name = VOXEL_ANOMALY_NAME;
  layer.add(anomalyMesh);

  // AYAK İZİ + DERİNLİK ÇUBUĞU: tespitin ÖLÇÜLEN widthM/lengthM kutusu ve
  // derinliğe inen çubuk. Nokta "nerede", çizgi "ne kadar büyük/derin" der.
  const outlines = buildAnomalyOutlines(filtered, range);
  if (outlines.count > 0) {
    const outlineGeometry = new THREE.BufferGeometry();
    outlineGeometry.setAttribute("position", new THREE.BufferAttribute(outlines.positions, 3));
    outlineGeometry.setAttribute("color", new THREE.BufferAttribute(outlines.colors, 3));
    outlineGeometry.userData = { totalPoints: outlines.count };
    const outlineMesh = new THREE.LineSegments(
      outlineGeometry,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }),
    );
    outlineMesh.name = VOXEL_ANOMALY_OUTLINE_NAME;
    layer.add(outlineMesh);
  }

  // SINIF BELİRSİZ: kutu yok ("sınıf ölçüldü" demek olurdu); noktanın üstünde
  // küçük bir "?" etiketi. Etiket yalnız simetri ölçülemediğinde doğar.
  const unknown = unknownAnomalyPositions(filtered);
  if (unknown.length > 0) {
    const labelGroup = new THREE.Group();
    labelGroup.name = VOXEL_UNKNOWN_LABEL_NAME;
    const sprite = makeQuestionSprite();
    if (sprite) {
      for (const point of unknown) {
        const clone = sprite.clone();
        clone.position.set(point.x, point.y + 0.65, point.z);
        labelGroup.add(clone);
      }
    }
    if (labelGroup.children.length > 0) layer.add(labelGroup);
  }
  return { count: anomalyPoints.count, outlines: outlines.count };
}

/** Saha dilimi değişince YALNIZ tespit katmanını yeniden kur. */
function refreshAnomalyVisuals(layer) {
  const options = layer?.userData?.options;
  const baseMaterial = layer?.getObjectByName?.(VOXEL_POINTS_NAME)?.material;
  if (!options || !baseMaterial) return false;
  attachAnomalyVisuals(
    layer,
    options.anomalies || [],
    sliceRange(options.sliceFrom, options.sliceTo),
    baseMaterial,
    Number(options.pointSize) || 3.2,
  );
  return true;
}

// ── Modül İçi Tekil Referanslar ──────────────────────────────
let _voxelLayer = null;
let _pointMesh = null;
let _animRegistered = false;
let _animStartTime = performance.now();

function animateHook() {
  if (!_pointMesh?.material?.uniforms) return;
  const t = (performance.now() - _animStartTime) * 0.001;
  _pointMesh.material.uniforms.uTime.value = t;

  const cal = _voxelLayer?.getObjectByName(VOXEL_CALIBRATION_NAME);
  if (cal) {
    cal.rotation.y = t * 1.5;
  }
  invalidate();
}

export function getVoxelRadarLayer() {
  return state.scene?.getObjectByName(VOXEL_RADAR_LAYER_NAME) || _voxelLayer;
}

export function isVoxelRadarActive() {
  return !!getVoxelRadarLayer();
}

/** Voksel Radar Katmanını Ekle */
export function addVoxelRadar(options = {}) {
  removeVoxelRadar();
  if (!state.scene) return null;

  const merged = {
    gridResolution: options.gridResolution || state.voxelRadarGridRes || 128,
    renderMode: options.renderMode || state.voxelRadarMode || VOXEL_MODES.POINTCLOUD,
    threshold: options.threshold !== undefined ? options.threshold : (state.voxelRadarThreshold ?? 0.22),
    zSlice: options.zSlice !== undefined ? options.zSlice : (state.voxelRadarZSlice ?? 0.0),
    sliceFrom: options.sliceFrom !== undefined ? options.sliceFrom : (state.voxelRadarSliceFrom ?? 0.0),
    sliceTo: options.sliceTo !== undefined ? options.sliceTo : (state.voxelRadarSliceTo ?? 0.0),
    pointSize: options.pointSize !== undefined ? options.pointSize : (state.voxelRadarPointSize ?? 3.2),
    opacity: options.opacity !== undefined ? options.opacity : (state.voxelRadarOpacity ?? 0.85),
    interpolation: options.interpolation !== false,
    noiseFilter: options.noiseFilter !== false,
    showStrata: options.showStrata !== false,
    simulation: options.simulation !== undefined ? options.simulation : (state.voxelRadarSimulation ?? true),
    frameWidth: options.frameWidth || DEFAULT_FRAME.WIDTH,
    frameHeight: options.frameHeight || DEFAULT_FRAME.HEIGHT,
    frameDepth: options.frameDepth || DEFAULT_FRAME.DEPTH,
    realGrid: options.realGrid || null,
    // VERİ KAYNAĞI: "live" = ÖLÇÜLEN derinlik hücreleri (varsayılan),
    // "sim" = Tur 83 eğitim/asimilasyon alanı, "legacy" = eski DİK 2B ızgara.
    source: options.source || state.voxelRadarSource || "live",
    depthCells: options.depthCells || state.voxelRadarDepthCells || [],
    // Tespitler (boşluk/metal) haritanın içine renkli işaret olarak girer.
    anomalies: options.anomalies || state.voxelRadarAnomalies || [],
    frame: options.frame || state.voxelRadarFrame || null,
    // SABİT HARİTA MERKEZİ: canlı radar her karede ölçülen yayılımın ortasına
    // yeniden ortalanınca tüm hedefler kayıyordu. Denetleyici merkezi bir kez
    // sabitler; tespit koordinatları da aynı çerçeve merkezindedir.
    center: options.center || null,
    // KONUM İZİ: 2B konum modülünün radar merkezine göre izi. Derinlik hücreleri
    // gibi her kurulumda state'ten geri gelir; ayrı güncelleme yolu
    // (`updateVoxelRadarPosition`) tüm radarı yeniden kurmaz.
    positionTrack: options.positionTrack !== undefined
      ? options.positionTrack
      : (state.voxelRadarPositionTrack || null),
    // Yeniden kurulumda kamera operatörün bıraktığı yerde kalsın (tazeleme).
    keepCamera: options.keepCamera === true,
  };

  // Gerçek grid verisi varsa ve simülasyon kapalıysa
  if (!merged.simulation && !merged.realGrid && state.legacyDikResult) {
    const norm = normalizeLegacyResult(state.legacyDikResult);
    if (norm?.gridValues?.length) {
      const maxAbs = Math.max(...norm.gridValues.map((v) => Math.abs(Number(v) || 0)), 1e-4);
      merged.realGrid = {
        w: norm.gridW || 10,
        h: norm.gridH || 10,
        values: norm.gridValues,
        maxAbs,
      };
      if (state.legacyDikGroup?.userData?.gridWidthM) {
        merged.frameWidth = Math.max(2, Number(state.legacyDikGroup.userData.gridWidthM));
      }
      if (state.legacyDikGroup?.userData?.gridDepthM) {
        merged.frameHeight = Math.max(2, Number(state.legacyDikGroup.userData.gridDepthM));
      }
    }
  }

  _voxelLayer = new THREE.Group();
  _voxelLayer.name = VOXEL_RADAR_LAYER_NAME;
  _voxelLayer.userData.isVoxelRadar = true;
  _voxelLayer.userData.options = merged;

  // 1. Geometri — KAYNAK AYRIMI TEK YERDE:
  //    live → ölçülen derinlik hücreleri (uydurma yok, hücre yoksa nokta yok)
  //    sim/legacy → eski hacim yolları (eğitim/asimilasyon)
  let geometry;
  if (merged.source === "live") {
    // HARİTA ÖLÇÜSÜ YETKİLİ ÇERÇEVEDEN: canlı 3B/2B/radar AYNI sayıyı gösterir.
    // Hücre yayılımı + pay kullanılsaydı radar 10,8 × 2,0 m yerine ~11,8 × 3,0 m
    // yazıyordu. Çerçeve yoksa (eski/sim yol) ölçülen yayılım yedeği korunur.
    const extent = frameExtent(merged.frame)
      || measuredExtent(merged.depthCells, merged.frame);
    const cloud = buildDepthCloudData({
      depthCells: merged.depthCells,
      // `frame` ÖLÇEK için (normalize hücre × metraj), `extent` HARİTA ÖLÇÜSÜ
      // için (veri yayılımı). Merkez SABİT: yeni hücreler haritayı kaydırmaz.
      frame: merged.frame,
      center: merged.center || (extent ? { xM: extent.centerX, yM: extent.centerY } : null),
      extent,
    });
    merged.frameWidth = cloud.widthM;
    merged.frameHeight = cloud.lengthM;
    merged.frameDepth = Math.max(2, cloud.peakDepthM || DEFAULT_FRAME.DEPTH * 0.5);
    geometry = buildLiveDepthGeometry(cloud);
  } else {
    geometry = buildVoxelGeometry(merged);
  }

  // 2. Shader Material
  const modeVal = merged.renderMode === VOXEL_MODES.POINTCLOUD ? 0.0 : (merged.renderMode === VOXEL_MODES.VOLUMETRIC ? 1.0 : 2.0);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uPointSize: { value: merged.pointSize },
      uThreshold: { value: merged.threshold },
      uZSlice: { value: merged.zSlice },
      uSliceFrom: { value: merged.sliceFrom },
      uSliceTo: { value: merged.sliceTo },
      uMode: { value: modeVal },
      uOpacity: { value: merged.opacity },
      uTime: { value: 0.0 },
      // ÖLÇÜLEN derinlik: nokta boyu/opaklığı bu aralığa göre ölçeklenir.
      uDepthScale: { value: Math.max(0.5, Number(geometry.userData.peakDepthM) || merged.frameDepth || 1) },
      uDepthCue: { value: 1.0 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  _pointMesh = new THREE.Points(geometry, material);
  _pointMesh.name = VOXEL_POINTS_NAME;
  _voxelLayer.add(_pointMesh);

  // TESPİT KATMANI (nokta + ayak izi + derinlik çubuğu + "?"): tek yardımcı.
  // Saha dilimi seçiliyse üçü DE aynı aralıktan süzülür; aralık dışındaki
  // çizgiler şader'ın kapsamadığı LineSegments katmanında kalamaz.
  if (merged.source === "live") {
    attachAnomalyVisuals(
      _voxelLayer,
      merged.anomalies || [],
      sliceRange(merged.sliceFrom, merged.sliceTo),
      material,
      merged.pointSize,
    );
  }

  // METRİK ZEMİN IZGARASI: 1 m aralıklı referans. Yalnız ÖLÇÜM varken çizilir
  // (boş haritada "taranmış alan" izlenimi vermesin).
  if (merged.source === "live" && geometry.userData.totalPoints > 0) {
    const size = Math.max(4, Math.ceil(Math.max(merged.frameWidth, merged.frameHeight)));
    const divisions = Math.max(4, Math.min(48, Math.round(size)));
    const grid = new THREE.GridHelper(size, divisions, 0x2f5568, 0x1f3a46);
    grid.name = VOXEL_GRID_NAME;
    grid.position.y = -0.02;
    grid.material.transparent = true;
    grid.material.opacity = 0.35;
    _voxelLayer.add(grid);
  }

  // KONUM İZİ: YALNIZ canlı/gerçek konumda. Simülasyon alanında konum modülü
  // verisi yoktur; uydurma bir iz çizmek yanlış olurdu. Katman, derinlik
  // noktalarından bağımsızdır ve sabit radar merkezine göre yüzeyde durur.
  if (merged.source === "live") {
    attachPositionTrack(_voxelLayer, merged.positionTrack);
  }

  // 3. Ortam yardımcıları — ölçüm yokken çerçeve/katman da çizilmez.
  if (merged.showStrata && geometry.userData.totalPoints > 0) {
    const envHelpers = buildEnvironmentHelpers(merged.frameWidth, merged.frameHeight, merged.frameDepth, merged);
    _voxelLayer.add(envHelpers);
  }

  state.scene.add(_voxelLayer);
  state.voxelRadarVisible = true;

  // Kamera ve kontrolleri voksel hacmine hizala (yalnız ilk açılış / kaynak değişimi).
  if (!merged.keepCamera && state.camera && state.controls) {
    state.camera.position.set(22, 16, 24);
    state.controls.target.set(0, -6.5, 0);
    state.camera.lookAt(0, -6.5, 0);
    state.controls.update();
  }

  // Pre-render animasyon kancası
  if (!_animRegistered) {
    onPreRender(animateHook);
    _animRegistered = true;
  }

  invalidate();
  return _voxelLayer;
}

/** "?" etiketi için canvas dokusu (SINIF BELİRSİZ tespitler). */
function makeQuestionSprite() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;
  ctx.fillStyle = "rgba(8,12,16,0.72)";
  ctx.beginPath();
  ctx.arc(32, 32, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#c9d6e2";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 40px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("?", 32, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(0.85, 0.85, 0.85);
  return sprite;
}

/**
 * Konum imleci: yüzeyde halka + artı, yukarı kısa bir direk ve ok ucu.
 *
 * `depthTest:false`: imleç derinlik bulutunun içinde kaybolmasın (operatörün
 * "neredeyim" işareti). Konumun DERİNLİĞİ yoktur; dikey çubuk yalnız işareti
 * kalabalık nokta bulutunda görünür kılar, ölçülmüş bir derinlik iddia etmez.
 */
function buildPositionMarker() {
  const marker = new THREE.Group();
  marker.name = VOXEL_POSITION_MARKER_NAME;

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.44, 32), ringMaterial);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.015;
  ring.renderOrder = 30;
  marker.add(ring);

  const crossGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-0.62, 0, 0), new THREE.Vector3(0.62, 0, 0),
    new THREE.Vector3(0, 0, -0.62), new THREE.Vector3(0, 0, 0.62),
    // Direk: yüzeyden yukarı, imleci nokta bulutunun üstünde tutar.
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1.35, 0),
  ]);
  const crossMaterial = new THREE.LineBasicMaterial({
    color: 0x67e8f9,
    transparent: true,
    opacity: 0.95,
    depthTest: false,
    depthWrite: false,
  });
  const cross = new THREE.LineSegments(crossGeometry, crossMaterial);
  cross.renderOrder = 31;
  marker.add(cross);

  const tipMaterial = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.95,
    depthTest: false,
    depthWrite: false,
  });
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 16), tipMaterial);
  tip.position.y = 1.5;
  tip.renderOrder = 31;
  marker.add(tip);

  return marker;
}

function disposeObject(root) {
  root?.traverse?.((obj) => {
    if (obj.geometry) obj.geometry.dispose?.();
    if (obj.material) {
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m?.dispose?.());
      else obj.material.dispose?.();
    }
  });
}

/**
 * İmleç ölçeği haritanın metre genişliğinden gelir.
 *
 * Sabit 0,4 m halka 100 m'lik sahada birkaç piksele düşüp kayboluyordu.
 * Ölçek dünya biriminde büyür (2B haritadaki imleç gibi görünür kalır);
 * konumun kendisi değişmez, yalnız işaretin boyu.
 */
function positionMarkerScale(layer) {
  const options = layer?.userData?.options || {};
  const span = Math.max(
    Number(options.frameWidth) || DEFAULT_FRAME.WIDTH,
    Number(options.frameHeight) || DEFAULT_FRAME.HEIGHT,
    4,
  );
  return Math.max(1.2, Math.min(4, span / 50));
}

/**
 * Konum grubunu katmana tak. Önceki grup (varsa) yalnız konum grubudur;
 * derinlik noktaları/tespitler/DEFTER hiç dokunulmaz.
 */
function attachPositionTrack(layer, track) {
  if (!layer) return null;
  const previous = layer.getObjectByName(VOXEL_POSITION_TRACK_NAME);
  if (previous) {
    disposeObject(previous);
    previous.parent?.remove(previous);
  }
  const data = buildVoxelPositionTrack(track);
  if (!data.ok) return null;

  const group = new THREE.Group();
  group.name = VOXEL_POSITION_TRACK_NAME;
  group.userData = {
    mode: data.mode,
    count: data.count,
    static: data.static,
  };

  if (data.points.length >= 2) {
    const geometry = new THREE.BufferGeometry().setFromPoints(
      data.points.map((p) => new THREE.Vector3(p.x, p.y, p.z)),
    );
    const line = new THREE.Line(
      geometry,
      new THREE.LineBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.8,
        depthTest: false,
        depthWrite: false,
      }),
    );
    line.renderOrder = 25;
    group.add(line);
  }

  const marker = buildPositionMarker();
  marker.position.set(data.marker.x, data.marker.y, data.marker.z);
  marker.scale.setScalar(positionMarkerScale(layer));
  group.add(marker);
  layer.add(group);
  return group;
}

/**
 * KONUM İZİNİ YALNIZ KONUM GRUBUNDA güncelle.
 *
 * `addVoxelRadar` tüm katmanı söker/yeniden kurar; her ölçüm turunda onu
 * çağırmak derinlik noktalarını da yeniden kurardı. Bu yol yalnız konum
 * grubunu değiştirir; derinlik/defter/persistans ve kamera korunur.
 */
export function updateVoxelRadarPosition(track) {
  const layer = getVoxelRadarLayer();
  if (!layer) return false;
  if (state.voxelRadarSource !== "live") {
    const previous = layer.getObjectByName(VOXEL_POSITION_TRACK_NAME);
    if (previous) {
      disposeObject(previous);
      previous.parent?.remove(previous);
    }
    invalidate();
    return false;
  }
  const group = attachPositionTrack(layer, track);
  invalidate();
  return !!group;
}

/** Voksel Radar Katmanını Güvenle Kaldır */
export function removeVoxelRadar() {
  const layer = state.scene?.getObjectByName(VOXEL_RADAR_LAYER_NAME) || _voxelLayer;
  if (!layer && !_voxelLayer) {
    state.voxelRadarVisible = false;
    return false;
  }

  if (_animRegistered) {
    offPreRender(animateHook);
    _animRegistered = false;
  }

  const target = layer || _voxelLayer;
  if (target) {
    target.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m?.dispose?.());
        else obj.material.dispose?.();
      }
    });
    target.parent?.remove(target);
    if (state.scene && state.scene.children.includes(target)) {
      state.scene.remove(target);
    }
  }

  _voxelLayer = null;
  _pointMesh = null;
  state.voxelRadarVisible = false;
  invalidate();
  return true;
}

/** Aç / Kapa */
export function toggleVoxelRadar(options = {}) {
  if (isVoxelRadarActive()) {
    removeVoxelRadar();
    return false;
  }
  addVoxelRadar(options);
  return true;
}

/** Uniforms Güncelleme (Anında GPU yansıması) */
export function updateVoxelRadarUniforms(changes = {}) {
  if (!_pointMesh?.material?.uniforms) return;
  const u = _pointMesh.material.uniforms;
  let sliceChanged = false;

  if (changes.threshold !== undefined) {
    u.uThreshold.value = Number(changes.threshold);
    state.voxelRadarThreshold = u.uThreshold.value;
  }
  if (changes.zSlice !== undefined) {
    u.uZSlice.value = Number(changes.zSlice);
    state.voxelRadarZSlice = u.uZSlice.value;
    const slicer = _voxelLayer?.getObjectByName(VOXEL_SLICER_PLANE_NAME);
    if (slicer) slicer.position.y = -u.uZSlice.value;
  }
  if (changes.sliceFrom !== undefined) {
    const from = Math.max(0, Number(changes.sliceFrom) || 0);
    u.uSliceFrom.value = from;
    state.voxelRadarSliceFrom = from;
    sliceChanged = true;
  }
  if (changes.sliceTo !== undefined) {
    const to = Math.max(0, Number(changes.sliceTo) || 0);
    u.uSliceTo.value = to;
    state.voxelRadarSliceTo = to;
    sliceChanged = true;
  }
  // AYAK İZİ + DERİNLİK ÇUBUĞU: LineSegments şader'dan geçmez. Dilim aralığı
  // değişince tespit katmanı aynı süzgeçle yeniden kurulur; aralık dışındaki
  // hat kalmaz. Nokta/çubuk/etiket birlikte tazelenir (ayrı kural yok).
  if (sliceChanged && _voxelLayer) {
    const options = _voxelLayer.userData?.options;
    if (options) {
      options.sliceFrom = u.uSliceFrom.value;
      options.sliceTo = u.uSliceTo.value;
    }
    refreshAnomalyVisuals(_voxelLayer);
  }
  if (changes.pointSize !== undefined) {
    u.uPointSize.value = Number(changes.pointSize);
    state.voxelRadarPointSize = u.uPointSize.value;
  }
  if (changes.opacity !== undefined) {
    u.uOpacity.value = Number(changes.opacity);
    state.voxelRadarOpacity = u.uOpacity.value;
  }
  if (changes.renderMode !== undefined) {
    const m = changes.renderMode;
    u.uMode.value = m === VOXEL_MODES.POINTCLOUD ? 0.0 : (m === VOXEL_MODES.VOLUMETRIC ? 1.0 : 2.0);
    state.voxelRadarMode = m;
    const slicer = _voxelLayer?.getObjectByName(VOXEL_SLICER_PLANE_NAME);
    if (slicer?.material) {
      slicer.material.opacity = m === VOXEL_MODES.SLICER ? 0.22 : 0.08;
    }
  }

  invalidate();
}

/** Canlı İstatistikler */
export function getVoxelRadarStats() {
  const geo = _pointMesh?.geometry;
  if (!geo) return null;
  const d = geo.userData?.dimensions || [0, 0, 0];
  return {
    totalPoints: geo.userData?.totalPoints || 0,
    // `dimensions` hazır metin olabilir (canlı derinlik bulutu).
    dimensions: typeof geo.userData?.dimensions === "string"
      ? geo.userData.dimensions
      : `${d[0]}×${d[1]}×${d[2]}`,
    peakIntensity: (geo.userData?.peakVal || 0).toFixed(2),
    activeCount: geo.userData?.activeCount ?? geo.userData?.totalPoints ?? 0,
    source: geo.userData?.source || "volume",
    peakDepthM: geo.userData?.peakDepthM ?? null,
  };
}
