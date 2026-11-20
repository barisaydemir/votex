/**
 * probeRadarView.js — 3D CANLI sekmesinde 3B SANAL PROB & ZEMİN RADAR DİSKİ.
 *
 * Neden: Cihazdan (#2/#3) gelen eğim/yerçekimi açısı düz Kartezyen metreye
 * vurulduğunda sahnede kavisli/yay şeklinde yapay bir şerit oluşturuyordu.
 * Bu modül o kavisli şerit yerine:
 *   1) Merkezde operatörün elindeki eğim ve yönelimle eşzamanlı dönen
 *      3B SANAL PROB (sensör ucu, anomali LED'i ve konik tarama hüzmesi),
 *   2) Zemin düzleminde (Y=0) dümdüz açılan 360° POLAR RADAR DİSKİ
 *      (mesafe halkaları, eksenler ve açı taramasıyla boyanan zemin).
 *
 * Sorumluluklar:
 *   - Sanal prob Three.js gövdesi ve anomali şiddetine göre renk değişimi.
 *   - Zemin radar diski tuvali, açı dilimlerinin manyetik şiddetle boyanması,
 *     tarama çizgisi (sweep ray).
 *   - Mod geçişi: Kavisli şerit ↔ Prob & Radar Diski.
 */

import * as THREE from "three";

export const VIRTUAL_PROBE_NAME = "liveVirtualProbe";
export const RADAR_DISK_NAME = "liveRadarDisk";

/** Prob ve Radar Modu kimlikleri */
export const PROBE_VIEW_MODES = Object.freeze({
  GRID: "grid",
  PROBE_RADAR: "probe_radar",
});

/** Varsayılan radar zemin yarıçapı (metre) */
export const DEFAULT_RADAR_RADIUS_M = 4.0;

/** Radar halka mesafeleri (m) */
export const RADAR_RINGS_M = Object.freeze([1.0, 2.0, 3.0, 4.0]);

/**
 * Tarama huzmesi (konik ızgara): taban uzunluğu, sınırlar ve sıklık.
 *
 * Huzme YAPININ BULUNDUĞU SINIRA kadar uzatılır (`setProbeBeamDepth`); uzunluk
 * bilinmiyorsa taban uzunluk (sensör ucu → zemin) geçerlidir. Genişlik uzunlukla
 * birlikte ölçeklenir: huzme bir "tarama hacmi"dir, ölçüm iddiası değildir.
 */
export const PROBE_BEAM_BASE_DEPTH_M = 1.15;
export const PROBE_BEAM_MIN_DEPTH_M = 0.6;
export const PROBE_BEAM_MAX_DEPTH_M = 30.0;
export const PROBE_BEAM_RADIAL_SEGMENTS = 24;
export const PROBE_BEAM_HEIGHT_SEGMENTS = 8;
/**
 * Izgara çizgileri ve şeffaf kabuk saydamlığı.
 *
 * Operatör: koni derinlikle büyürken görüntüyü kapatıyordu. Koni artık ÇOK
 * soluk bir hacim işaretidir; altındaki yüzey/gövdeler her açıdan okunur.
 */
export const PROBE_BEAM_GRID_OPACITY = 0.12;
export const PROBE_BEAM_SHELL_OPACITY = 0.018;
/** Uyarı/orta ve güçlü anomali huzmesi de görüntüyü kapatmayacak kadar soluk. */
export const PROBE_BEAM_ATTENTION_OPACITY = 0.18;
export const PROBE_BEAM_ALERT_OPACITY = 0.26;

/** Renk paleti */
const COLOR_NORMAL = 0x3edc8c;      // Yeşil/Cyan (Normal zemin / arka plan)
const COLOR_ATTENTION = 0xf4c875;   // Sarı (Orta anomali / metal eşiği)
const COLOR_ANOMALY = 0xff5c35;     // Turuncu/Kırmızı (Güçlü metal anomali)
const COLOR_VOID = 0x3a88fe;        // Mavi (Düşük alan / boşluk)
const COLOR_RADAR_BG = "#060b10";   // Koyu zemin
const COLOR_RADAR_GRID = "rgba(42, 64, 80, 0.45)";
const COLOR_RADAR_SWEEP = "#7ec8e8";

/**
 * 3B Sanal Prob Three.js grubunu oluşturur.
 *
 * @returns {THREE.Group}
 */
export function createVirtualProbeGroup() {
  const group = new THREE.Group();
  group.name = VIRTUAL_PROBE_NAME;
  group.position.set(0, 1.15, 0); // Yerden 1.15 m yukarıda (elde tutuş yüksekliği)

  // Prob Gövdesi (Şaft)
  const shaftGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.75, 16);
  const shaftMat = new THREE.MeshStandardMaterial({
    color: 0x24303c,
    roughness: 0.35,
    metalness: 0.8,
  });
  const shaft = new THREE.Mesh(shaftGeo, shaftMat);
  shaft.name = "probeShaft";
  group.add(shaft);

  // Tutma Kolu (Grip)
  const gripGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.22, 16);
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x11161d,
    roughness: 0.8,
    metalness: 0.2,
  });
  const grip = new THREE.Mesh(gripGeo, gripMat);
  grip.position.set(0, 0.25, 0);
  grip.name = "probeGrip";
  group.add(grip);

  // Sensör Kafası (Alt Uç)
  const headGeo = new THREE.CylinderGeometry(0.045, 0.04, 0.14, 16);
  const headMat = new THREE.MeshStandardMaterial({
    color: 0x182430,
    roughness: 0.4,
    metalness: 0.7,
  });
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.set(0, -0.38, 0);
  head.name = "probeHead";
  group.add(head);

  // Sensör LED Işığı (Anomali indikatörü)
  const ledGeo = new THREE.SphereGeometry(0.024, 16, 12);
  const ledMat = new THREE.MeshBasicMaterial({ color: COLOR_NORMAL });
  const led = new THREE.Mesh(ledGeo, ledMat);
  led.position.set(0, -0.45, 0);
  led.name = "probeLed";
  group.add(led);

  // Tarama Huzmesi (ızgara + şeffaf kabuk)
  // Tepe noktası sensör ucunda (y = -0.45); uzunluk `setProbeBeamDepth` ile
  // YAPININ BULUNDUĞU SINIRA kadar büyür. Izgara çizgileri ve çok düşük
  // saydamlıktaki kabuk, altındaki yapıların görünmesini engellemez.
  const beamHeight = PROBE_BEAM_BASE_DEPTH_M;
  const beamRadius = 0.42;
  const beamGeo = new THREE.ConeGeometry(
    beamRadius,
    beamHeight,
    PROBE_BEAM_RADIAL_SEGMENTS,
    PROBE_BEAM_HEIGHT_SEGMENTS,
    true,
  );
  beamGeo.translate(0, -beamHeight / 2, 0); // Tepe noktası origin'de olsun
  const beamMat = new THREE.MeshBasicMaterial({
    color: COLOR_NORMAL,
    transparent: true,
    opacity: PROBE_BEAM_GRID_OPACITY,
    wireframe: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, -0.45, 0);
  beam.name = "probeBeam";
  group.add(beam);

  const shellMat = new THREE.MeshBasicMaterial({
    color: COLOR_NORMAL,
    transparent: true,
    opacity: PROBE_BEAM_SHELL_OPACITY,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const shell = new THREE.Mesh(beamGeo, shellMat);
  shell.position.copy(beam.position);
  shell.name = "probeBeamShell";
  shell.renderOrder = -1;
  group.add(shell);

  group.userData = { ...group.userData, beamDepthM: PROBE_BEAM_BASE_DEPTH_M };

  return group;
}

/**
 * Yapı tespitlerinden TARAMA SINIRINI (m) çıkar: en derin gövdenin derinliği.
 *
 * Tek kural: huzme uzunluğu buradan gelir (sahne ve panel aynı sayıyı okur).
 * Tespit yoksa/derinlik okunamıyorsa `null` — uydurma derinlik yazılmaz.
 *
 * @param {Array} detections — `{depthM|depthFromSurfaceM|y, …}` listesi
 * @returns {number|null} sınır derinliği (m), ölçüm yoksa null
 */
export function probeBeamDepthM(detections = []) {
  const list = Array.isArray(detections) ? detections : [];
  let deepest = null;
  for (const det of list) {
    if (!det || typeof det !== "object") continue;
    const raw = [det.depthM, det.depthFromSurfaceM, det.depth_from_surface_m, det.y]
      .map((value) => Number(value))
      .find((value) => Number.isFinite(value));
    if (raw === undefined) continue;
    const depth = Math.abs(raw);
    if (!(depth > 0)) continue;
    if (deepest === null || depth > deepest) deepest = depth;
  }
  if (deepest === null) return null;
  return Math.min(PROBE_BEAM_MAX_DEPTH_M, Math.max(PROBE_BEAM_MIN_DEPTH_M, deepest));
}

/**
 * Tarama huzmesini verilen sınıra kadar uzatır (geometri yeniden kurulmaz).
 *
 * @param {THREE.Group} group — sanal prob grubu
 * @param {number|null} depthM — bulunan yapının derinliği (m); yoksa taban
 * @returns {number} uygulanan uzunluk (m)
 */
export function setProbeBeamDepth(group, depthM) {
  if (!group) return PROBE_BEAM_BASE_DEPTH_M;
  const requested = Number(depthM);
  const resolved = Number.isFinite(requested) && requested > 0
    ? Math.min(PROBE_BEAM_MAX_DEPTH_M, Math.max(PROBE_BEAM_MIN_DEPTH_M, requested))
    : PROBE_BEAM_BASE_DEPTH_M;
  const scale = resolved / PROBE_BEAM_BASE_DEPTH_M;
  for (const name of ["probeBeam", "probeBeamShell"]) {
    const mesh = group.getObjectByName(name);
    if (mesh) mesh.scale.set(scale, scale, scale);
  }
  group.userData = { ...group.userData, beamDepthM: resolved };
  return resolved;
}

/** Sanal probun "aşağı" ekseni: sensör ucu bu yöne bakar (modelde −Y). */
export const PROBE_DOWN_AXIS = Object.freeze([0, -1, 0]);

/**
 * Yerçekimi üçlüsü → SAHNE yönü (tek eşleme; ikinci bir eksen kuralı yazma).
 *
 * Cihaz çerçevesi → sahne: **x → x · y → z (harita aşağısı) · z → −y (yukarı)**.
 * Sonda ekseni cihazın z eksenidir: 12 kanal monitörü #2/#3'ü "eğim X/Y" diye
 * adlandırır, yani sonda eksenine DİK iki yerçekimi bileşeni. Cihaz düz
 * tutulduğunda ölçüm (0, 0, +g) gelir ve sonda dümdüz aşağı bakar.
 *
 * Ölçüm yoksa (üçlü eksik/bozuk/sıfır) `null`: duruş UYDURULMAZ.
 *
 * @param {number[]|null} gravity — ölçülen yerçekimi üçlüsü (cihaz çerçevesi)
 * @returns {number[]|null} sahne çerçevesinde birim vektör
 */
export function gravitySceneVector(gravity) {
  const list = Array.isArray(gravity)
    ? gravity.map((value) => (value === null || value === undefined || value === "" ? Number.NaN : Number(value)))
    : [];
  if (list.length !== 3 || !list.every((value) => Number.isFinite(value))) return null;
  const [gx, gy, gz] = list;
  const length = Math.hypot(gx, gy, gz);
  if (!(length > 0)) return null;
  // `-0` sızmasın: eşitlik karşılaştırmaları -0 ile 0'ı ayrı görür.
  return [gx / length, -gz / length, gy / length].map((value) => (value === 0 ? 0 : value));
}

/**
 * Probun duruşunu ÖLÇÜLEN yerçekimine oturtur.
 *
 * Neden Euler değil: eski yol `atan2(#3, #2)` açısını X eksenine "pitch" diye
 * yazıyordu. Tek bir açı üç boyutlu duruşu taşımaz — cihaz x'te eğilirken hiç
 * eğilmiyor, y'de eğilirken 90°'ye sıçrıyor ve işaret ters düşüyordu. Burada
 * sonda ucu doğrudan ölçülen yönle hizalanır: hangi eksende ve hangi yönde
 * eğilirse o yöne eğilir (işaret ve eksen ölçümden gelir).
 *
 * @param {THREE.Group} group
 * @param {number[]|null} gravity — ölçülen yerçekimi üçlüsü
 * @returns {number[]|null} uygulanan sahne yönü (ölçüm yoksa null)
 */
export function applyProbeStance(group, gravity) {
  if (!group) return null;
  const direction = gravitySceneVector(gravity);
  if (!direction) {
    group.quaternion.identity();
    group.userData = { ...group.userData, stance: { measured: false, direction: null } };
    return null;
  }
  group.quaternion.setFromUnitVectors(
    new THREE.Vector3(PROBE_DOWN_AXIS[0], PROBE_DOWN_AXIS[1], PROBE_DOWN_AXIS[2]),
    new THREE.Vector3(direction[0], direction[1], direction[2]),
  );
  group.userData = { ...group.userData, stance: { measured: true, direction } };
  return direction;
}

/**
 * Sanal probun duruşunu ve anomali rengini günceller.
 *
 * `gravity` ölçüldüyse duruş ondan gelir (`applyProbeStance`); yoksa prob düz
 * durur — ölçülmemiş bir eğim gösterilmez. `headingDeg` yalnız zemin radar
 * dilimini sürer (aynı nesne `updateRadarSweep`e geçer): yön açısı ölçülen
 * eğimin AZİMUTUNU ikinci kez döndürmemeli.
 *
 * @param {THREE.Group} group
 * @param {{gravity?:number[]|null, headingDeg?:number, magneticNorm?:number,
 *   depthM?:number|null}} options
 */
export function updateVirtualProbe(group, {
  gravity = null,
  headingDeg = 0,
  magneticNorm = 0,
  depthM = null,
} = {}) {
  if (!group) return;

  applyProbeStance(group, gravity);

  // Manyetik anomaliye göre LED ve ışın rengi
  const mag = Math.abs(Number(magneticNorm) || 0);
  let colorHex = COLOR_NORMAL;
  let beamOpacity = PROBE_BEAM_GRID_OPACITY;

  if (mag >= 300) {
    colorHex = COLOR_ANOMALY; // Şiddetli metal anomali (kırmızı)
    beamOpacity = PROBE_BEAM_ALERT_OPACITY;
  } else if (mag >= 100) {
    colorHex = COLOR_ATTENTION; // Orta anomali (sarı/altın)
    beamOpacity = PROBE_BEAM_ATTENTION_OPACITY;
  }

  const led = group.getObjectByName("probeLed");
  if (led?.material) {
    led.material.color.setHex(colorHex);
  }

  const beam = group.getObjectByName("probeBeam");
  if (beam?.material) {
    beam.material.color.setHex(colorHex);
    beam.material.opacity = beamOpacity;
  }

  const shell = group.getObjectByName("probeBeamShell");
  if (shell?.material) {
    shell.material.color.setHex(colorHex);
    shell.material.opacity = PROBE_BEAM_SHELL_OPACITY * (1 + mag / 400);
  }

  // Sınır derinliği her turda yazılır: yeni tespit huzmeyi büyütür, tespit
  // kalmadıysa taban uzunluğa döner (eski sınır sahada asılı kalmaz).
  setProbeBeamDepth(group, depthM);
}

/**
 * 360° Polar Zemin Radar Diski grubunu oluşturur.
 *
 * @param {{radiusM?:number}} options
 * @returns {THREE.Group}
 */
export function createRadarDiskGroup({ radiusM = DEFAULT_RADAR_RADIUS_M } = {}) {
  const group = new THREE.Group();
  group.name = RADAR_DISK_NAME;
  group.position.set(0, -0.01, 0); // Zemin plakasının hemen üstü

  // 1. Zemin Diski için Canvas Texture (512x512)
  const size = 512;
  const canvas = globalThis.document?.createElement?.("canvas") || {
    width: size,
    height: size,
    style: {},
    getContext: () => null,
  };
  canvas.width = size;
  canvas.height = size;

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;

  const diskGeo = new THREE.PlaneGeometry(radiusM * 2, radiusM * 2);
  const diskMat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const diskMesh = new THREE.Mesh(diskGeo, diskMat);
  diskMesh.rotation.x = -Math.PI / 2;
  diskMesh.name = "radarDiskMesh";
  group.add(diskMesh);

  // 2. 3D Konsantrik Çizgi Halkaları (1m, 2m, 3m, 4m)
  const ringsGroup = new THREE.Group();
  ringsGroup.name = "radarRingsGroup";

  for (const r of RADAR_RINGS_M) {
    if (r > radiusM) continue;
    const ringPts = [];
    const segments = 64;
    for (let i = 0; i <= segments; i += 1) {
      const theta = (i / segments) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(theta) * r, 0, Math.sin(theta) * r));
    }
    const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
    const ringLine = new THREE.Line(
      ringGeo,
      new THREE.LineBasicMaterial({
        color: 0x2e485c,
        transparent: true,
        opacity: 0.55,
      }),
    );
    ringsGroup.add(ringLine);
  }

  // 3. Eksen Çapraz Çizgileri (Kuzey-Güney, Doğu-Batı)
  const axesPts = [
    new THREE.Vector3(-radiusM, 0, 0),
    new THREE.Vector3(radiusM, 0, 0),
    new THREE.Vector3(0, 0, -radiusM),
    new THREE.Vector3(0, 0, radiusM),
  ];
  const axesGeo = new THREE.BufferGeometry().setFromPoints(axesPts);
  const axesLine = new THREE.LineSegments(
    axesGeo,
    new THREE.LineBasicMaterial({
      color: 0x223646,
      transparent: true,
      opacity: 0.45,
    }),
  );
  ringsGroup.add(axesLine);
  group.add(ringsGroup);

  // Durum deposu
  group.userData = {
    canvas,
    texture,
    radiusM,
    sectors: new Array(72).fill(0), // 72 dilim (her biri 5°)
    lastHeadingDeg: 0,
  };

  // İlk tuval çizimi
  drawRadarCanvas(group.userData);

  return group;
}

/**
 * Radar tuvalinde derece → tuval açısı (TEK kural, 0.4.534).
 *
 * 0° = haritanın SAĞI, 90° = haritanın AŞAĞISI — Kartezyen harita, cetvel ve
 * kutup görünümüyle AYNI dil. Tuval y'si aşağı büyüdüğü için dönüşüm düz
 * radyandır; eski `− π/2` kaydırması diski harita dilinin 90° dönmüşü yapıyordu
 * (aynı ölçüm ekranda başka tarafa düşüyordu — `reports/canli-sinyal/yon-tersligi.md`).
 * Boyanan dilim ve tarama çizgisi İKİSİ de buradan geçer; ikinci kural yazma.
 *
 * @param {number} deg
 * @returns {number} tuval açısı (radyan, 0 = +x sağ, +π/2 = +y AŞAĞI)
 */
export function radarCanvasAngle(deg) {
  const value = Number(deg);
  return ((Number.isFinite(value) ? value : 0) * Math.PI) / 180;
}

/**
 * Radar 2D canvas dokusunu baştan çizer.
 *
 * @param {object} data
 */
function drawRadarCanvas(data) {
  const { canvas, texture, sectors, lastHeadingDeg } = data;
  if (!canvas || typeof canvas.getContext !== "function") return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const maxR = w / 2 - 8;

  // Temizle
  ctx.clearRect(0, 0, w, h);

  // Koyu dairesel arka plan
  ctx.beginPath();
  ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
  ctx.fillStyle = COLOR_RADAR_BG;
  ctx.fill();

  // Dilimleri (manyetik ısı haritası) çiz
  const sectorCount = sectors.length;
  const dTheta = (Math.PI * 2) / sectorCount;

  for (let i = 0; i < sectorCount; i += 1) {
    const val = sectors[i];
    if (val === 0) continue;

    // Dilim merkezi = derecenin kendisi: 0° sağ · 90° aşağı (harita dili).
    const startAngle = radarCanvasAngle((i * 360) / sectorCount);
    const endAngle = startAngle + dTheta;

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, maxR, startAngle, endAngle);
    ctx.closePath();

    // Renk skalası: negatif/sıfır = zemin/mavi, orta = sarı, yüksek = kırmızı
    let fillStyle = "rgba(62, 220, 140, 0.4)";
    if (val >= 300) {
      fillStyle = "rgba(255, 92, 53, 0.75)";
    } else if (val >= 100) {
      fillStyle = "rgba(244, 200, 117, 0.6)";
    } else if (val < -50) {
      fillStyle = "rgba(58, 136, 254, 0.55)";
    }

    ctx.fillStyle = fillStyle;
    ctx.fill();
  }

  // Konsantrik iç ızgara halkaları
  ctx.strokeStyle = COLOR_RADAR_GRID;
  ctx.lineWidth = 1.2;
  for (let step = 1; step <= 4; step += 1) {
    const r = (maxR / 4) * step;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Çapraz eksenler
  ctx.beginPath();
  ctx.moveTo(cx, cy - maxR);
  ctx.lineTo(cx, cy + maxR);
  ctx.moveTo(cx - maxR, cy);
  ctx.lineTo(cx + maxR, cy);
  ctx.stroke();

  // Anlık Tarama Işını (Sweep line) — dilimlerle AYNI açı kuralı: 0° sağ · 90° aşağı.
  const sweepAngle = radarCanvasAngle(lastHeadingDeg);
  const sx = cx + Math.cos(sweepAngle) * maxR;
  const sy = cy + Math.sin(sweepAngle) * maxR;

  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(sx, sy);
  ctx.strokeStyle = COLOR_RADAR_SWEEP;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  if (texture) texture.needsUpdate = true;
}

/**
 * Radar diskine anlık ölçüm açısını ve değerini ekler.
 *
 * @param {THREE.Group} group
 * @param {{headingDeg?:number, magneticNorm?:number}} options
 */
export function updateRadarSweep(group, {
  headingDeg = 0,
  magneticNorm = 0,
} = {}) {
  if (!group || !group.userData) return;
  const data = group.userData;

  const deg = ((((Number(headingDeg) || 0) % 360) + 360) % 360);
  data.lastHeadingDeg = deg;

  const sectorIndex = Math.min(
    data.sectors.length - 1,
    Math.floor((deg / 360) * data.sectors.length),
  );

  const mag = Number(magneticNorm) || 0;
  // Dilimdeki en yüksek anomaliyi koru
  if (Math.abs(mag) > Math.abs(data.sectors[sectorIndex])) {
    data.sectors[sectorIndex] = mag;
  } else if (data.sectors[sectorIndex] === 0) {
    data.sectors[sectorIndex] = mag;
  }

  drawRadarCanvas(data);
}

/**
 * Radar diskini temizler.
 *
 * @param {THREE.Group} group
 */
export function clearRadarDisk(group) {
  if (!group || !group.userData) return;
  const data = group.userData;
  data.sectors.fill(0);
  data.lastHeadingDeg = 0;
  drawRadarCanvas(data);
}
