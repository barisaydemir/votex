/**
 * liveContentFramingProbe.test.js — CANLI 3D sekmesi ÇİZİLEN her şeyi kadrajda
 * gösteriyor mu? (opt-in ölçüm)
 *
 * Koşum:
 *   VOTEX_LIVE_CONTENT_AUDIT=1 npx vitest run scripts/liveContentFramingProbe.test.js
 *
 * Yöntem: gerçek kayıt → `analyzeRecording` (`built.cells/frame/gridRes/stats`) →
 * ÜRETİM sahne kurucusu `updateLiveScene` → ÜRETİM kadrajı `frameLiveScene`
 * (drawSurface'in ilk kadrajı) → analiz gövdeleri `showLiveStructures` +
 * `refitSurface` (panel `runLiveAnalysis` sırası) → sahnedeki GÖRÜNÜR her
 * yaprağın dünya kutusu `Vector3.project` ile NDC'ye. Ölçüt: |x|,|y| ≤ 1,
 * 0 ≤ z ≤ 1. İkinci kadraj kuralı yok; yalnız üretim fonksiyonları koşar.
 */
import { afterEach, beforeEach, describe, it, expect } from "vitest";
import * as THREE from "three";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { analyzeRecording } from "../ui/recording/recordingAnalysis.js";
import { recordingTrackOf } from "../ui/recording/recordingRange.js";
import { updateLiveScene, frameLiveScene, LIVE_SCENE_NAME, focusLiveStructures, liveFraming } from "../ui/live/liveScene.js";
import { showLiveStructures } from "../ui/live/liveScene.js";
import * as liveSurfaceApi from "../ui/live/liveSurface.js";
import { contentPartsForWorld, selectFitBoxes } from "../ui/hybrid/viewFit.js";
import { refitIfContentChanged, refitSurface } from "../ui/live/liveSurface.js";
import { PROBE_VIEW_MODES, probeBeamDepthM } from "../ui/live/probeRadarView.js";
import { radarFocusTarget } from "../ui/live/liveRadarFocus.js";
import { focusCameraForDepths, frameFitDistanceM } from "../ui/live/liveFocusCamera.js";
import { flyCameraPose, FLY_CAMERA_DEFAULT_HEIGHT_SCALE } from "../ui/viewer/labels.js";
// Başsız kare kuyruğu TEK yerden: `refitIfContentChanged` yumuşak uçtuğu için
// ölçüm "oturmuş kadraj" üzerinde yapılır (ikinci bir rAF stub'ı yazma).
import { flushFrames, installDomStubs, restoreDomStubs } from "../ui/hybrid/__tests__/helpers/headlessScene.js";

const AUDIT = process.env.VOTEX_LIVE_CONTENT_AUDIT === "1";
const DIR = join(process.env.APPDATA || "", "Votex", "recordings");
const LIMIT = Math.max(1, Number(process.env.VOTEX_LIVE_CONTENT_LIMIT) || 3);
const ASPECT = 513 / 363;

function newest(limit) {
  if (!existsSync(DIR)) return [];
  return readdirSync(DIR)
    .filter((n) => n.toLowerCase().endsWith(".bin"))
    .map((n) => {
      const p = join(DIR, n);
      return { name: n, path: p, mtimeMs: statSync(p).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, limit);
}

const isLeaf = (obj) => !!(obj.isMesh || obj.isLine || obj.isLineSegments || obj.isPoints || obj.isSprite);

function categoryOf(obj) {
  const chain = [];
  let node = obj;
  while (node) {
    if (node.name) chain.push(node.name);
    node = node.parent;
  }
  const text = chain.join("/");
  if (text.includes("liveStructures")) return "structures";
  if (text.includes("liveBuildUp")) return "buildUp";
  if (text.includes("liveMagneticSurface")) return "surface";
  if (text.includes("liveLowFieldOverlay")) return "lowField";
  if (text.includes("liveVectorEdges")) return "vectorEdges";
  if (text.includes("liveVectorGaps")) return "vectorGaps";
  if (text.includes("liveLastPoint")) return "deviceMark";
  if (text.includes("liveVirtualProbe")) return "probe";
  if (text.includes("liveRadarDisk")) return "radarDisk";
  if (text.includes("liveFrameOutline")) return "frameOutline";
  if (text.includes("liveSurvey")) return "survey";
  if (text.includes("liveGround")) return "ground";
  return "other";
}

function projectStats(camera, points) {
  const ndc = [];
  for (const p of points) {
    const v = new THREE.Vector3(p.x, p.y ?? 0, p.z).project(camera);
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) continue;
    ndc.push({ x: v.x, y: v.y, z: v.z, inView: Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z >= 0 && v.z <= 1 });
  }
  const inside = ndc.filter((n) => n.inView).length;
  const maxAbsX = ndc.reduce((m, n) => Math.max(m, Math.abs(n.x)), 0);
  const maxAbsY = ndc.reduce((m, n) => Math.max(m, Math.abs(n.y)), 0);
  return {
    total: ndc.length,
    inside,
    insidePct: ndc.length ? Math.round((inside / ndc.length) * 100) : 0,
    maxAbsX: Number(maxAbsX.toFixed(3)),
    maxAbsY: Number(maxAbsY.toFixed(3)),
  };
}

/** Sahnedeki görünür HER yaprağın 8 dünya köşesi (kategoriye ayrılmış). */
function drawnCorners(scene) {
  const byCategory = new Map();
  const groups = scene.getObjectByName(LIVE_SCENE_NAME);
  const root = groups || scene;
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (obj !== root && !obj.visible) return;
    if (!isLeaf(obj)) return;
    // Kamera çerçevesine sabit, kadraj girdisi olmayan plakalar hariç değil:
    // "çizilen her şey" ölçülür; kategori ayrımı raporda görünür.
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return;
    const key = categoryOf(obj);
    const list = byCategory.get(key) || [];
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) list.push({ x, y, z });
      }
    }
    byCategory.set(key, list);
  });
  return byCategory;
}

function markCellFromTrack(track, stats, frame) {
  const last = track[track.length - 1];
  const origin = stats?.origin;
  if (!last || !origin || !(Number(frame?.widthM) > 0) || !(Number(frame?.lengthM) > 0)) return null;
  const x = (Number(last.x) - origin.x) / frame.widthM;
  const y = (Number(last.z) - origin.y) / frame.lengthM;
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function makeStage(aspect = ASPECT) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 5000);
  const controls = {
    target: new THREE.Vector3(),
    update() {
      camera.lookAt(this.target);
      camera.updateMatrixWorld(true);
    },
  };
  return { scene, camera, controls };
}

(AUDIT ? describe : describe.skip)("CANLI 3D içerik kadrajı (opt-in)", () => {
  beforeEach(() => installDomStubs());
  afterEach(() => restoreDomStubs());
  it("çizilen tüm öğeler (yüzey · cihaz · gövdeler · prob) kadrajda mı?", async () => {
    const files = newest(LIMIT);
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const bytes = readFileSync(f.path);
      const res = await analyzeRecording({
        file: {
          fileName: f.name,
          base64: bytes.toString("base64"),
          bytes: bytes.length,
          totalBytes: bytes.length,
          truncated: false,
        },
      });
      const frame = res.built?.frame || null;
      const cells = res.built?.cells || [];
      const gridRes = Number(res.built?.gridRes) || 0;
      const stats = res.built?.stats || null;
      const dets = res.analysis?.detections || [];
      const track = recordingTrackOf(res.recording, res.built, { scale: res.rangeScale });
      const lastCell = markCellFromTrack(track, stats, frame);
      expect(cells.length).toBeGreaterThan(0);
      expect(frame).not.toBeNull();

      for (const mode of ["grid", PROBE_VIEW_MODES.PROBE_RADAR]) {
        const stage = makeStage();
        const surface = {};
        // 1) Sekme açılışı: yüzey + cihaz işareti, üretim kadrajı.
        updateLiveScene(stage.scene, {
          cells,
          frame,
          gridRes,
          lastCell,
          origin: stats?.origin ?? null,
          viewMode: mode,
        });
        frameLiveScene(stage.scene, stage.camera, stage.controls);
        // 1b) OTOMATİK ANALİZ YOLU (`runLiveAnalysis({refit:false})`): kadraj
        // YÜZEYLE kurulur, gövdeler/kirpıntılar SONRA eklenir. Kamera kıpırdamaz
        // → eski davranış. SONRA aynı sözleşme (`refitIfContentChanged`) koşar:
        // içerik büyüdüyse ve kamera otomatik pozdaysa kadraj tazelenir.
        if (mode === "grid") {
          for (const asp of [ASPECT, 0.6, 1.8]) {
            const s2 = makeStage(asp);
            const surf = {};
            updateLiveScene(s2.scene, {
              cells,
              frame,
              gridRes,
              lastCell,
              origin: stats?.origin ?? null,
              viewMode: mode,
            });
            // 1) Yüzey-only kadraj (kamera + kadraj kutusu + poz kaydı).
            refitSurface({ surface: surf, stage: s2 });
            s2.camera.updateMatrixWorld(true);
            const surfaceOnly = projectStats(s2.camera, [...drawnCorners(s2.scene).values()].flat());
            const poseBefore = s2.camera.position.clone();
            // 2) Analiz gövdeleri SONRA: canlı akış / otomatik analiz sırası.
            showLiveStructures(s2.scene, dets, { frame, origin: stats?.origin ?? null });
            s2.camera.updateMatrixWorld(true);
            const stale = Object.fromEntries(
              [...drawnCorners(s2.scene).entries()].map(([key, points]) => [key, projectStats(s2.camera, points)]),
            );
            const staleAll = projectStats(
              s2.camera,
              [...drawnCorners(s2.scene).values()].flat(),
            );
            const grew = refitIfContentChanged({ surface: surf, stage: s2 });
            // Uçuşu oturt: ölçüm oturmuş kadraj üzerinde.
            flushFrames(4, performance.now() + 5000);
            s2.camera.updateMatrixWorld(true);
            const after = Object.fromEntries(
              [...drawnCorners(s2.scene).entries()].map(([key, points]) => [key, projectStats(s2.camera, points)]),
            );
            const afterAll = projectStats(s2.camera, [...drawnCorners(s2.scene).values()].flat());
            console.log(JSON.stringify({
              file: f.name,
              mode: "structuresAfterFrame",
              aspect: Number(asp.toFixed(3)),
              surfaceOnlyPct: surfaceOnly.insidePct,
              refitApplied: grew,
              cameraMovedM: Number(s2.camera.position.distanceTo(poseBefore).toFixed(3)),
              before: staleAll,
              after: afterAll,
              beforeByCategory: stale,
              afterByCategory: after,
            }, null, 1));
            expect(grew, `${f.name} · ${asp} · büyüme tazelenmeli`).toBe(true);
            expect(afterAll.inside, `${f.name} · ${asp} · tazeleme sonrası`).toBe(afterAll.total);
          }
        }
        // 2) Analiz turu: gövdeler eklenir ve panelin refit çağrısı koşar.
        showLiveStructures(stage.scene, dets, { frame, origin: stats?.origin ?? null });
        refitSurface({ surface, stage });
        stage.camera.updateMatrixWorld(true);
        stage.camera.updateProjectionMatrix();

        const byCategory = drawnCorners(stage.scene);
        const levels = {};
        for (const [key, points] of byCategory) levels[key] = projectStats(stage.camera, points);
        const all = [...byCategory.values()].flat();
        const overall = projectStats(stage.camera, all);
        console.log(JSON.stringify({
          file: f.name,
          mode,
          frame,
          cells: cells.length,
          detections: dets.length,
          overall,
          byCategory: levels,
        }, null, 1));
        expect(overall.inside, `${f.name} · ${mode}`).toBe(overall.total);
        for (const [key, level] of Object.entries(levels)) {
          expect(level.inside, `${f.name} · ${mode} · ${key}`).toBe(level.total);
        }

        // RADAR KİLİDİ (CANLI 3D > PROB & RADAR): otomatik kamera hedefe uçar.
        // TÜM ölçülmüş adaylar taranır (tek hedefle yetinilmez): kırpma en kötü
        // hedefte çıkar. Panelin ÇAĞRISI birebir.
        if (mode === PROBE_VIEW_MODES.PROBE_RADAR) {
          const worst = { key: null, level: null, byCategory: null, pose: null };
          for (const det of dets) {
            const target = radarFocusTarget([det]);
            if (!target) continue;
            const hit = focusLiveStructures(stage.scene, [target.detection]);
            if (!hit) continue;
            const depth = probeBeamDepthM([target.detection]);
            const focus = focusCameraForDepths(depth === null ? [] : [depth], {
              radiusM: hit.radiusM,
              fovDeg: 45,
            });
            const heightScale = depth === null ? FLY_CAMERA_DEFAULT_HEIGHT_SCALE : focus.heightScale;
            const minDistanceM = frameFitDistanceM({
              frame,
              point: hit.position,
              heightScale,
              fovDeg: 45,
              aspect: ASPECT,
            });
            const pose = flyCameraPose(hit.position, hit.radiusM, {
              heightScale,
              minDistanceM: minDistanceM ?? undefined,
            });
            stage.camera.position.copy(pose.position);
            stage.controls.target.copy(pose.target);
            stage.camera.lookAt(pose.target);
            stage.camera.updateMatrixWorld(true);
            const cat = drawnCorners(stage.scene);
            const levels = {};
            for (const [key, points] of cat) levels[key] = projectStats(stage.camera, points);
            const level = projectStats(stage.camera, [...cat.values()].flat());
            if (!worst.level || level.inside < worst.level.inside) {
              worst.key = target.key;
              worst.level = level;
              worst.byCategory = levels;
              worst.pose = { distanceM: Number(pose.distanceM.toFixed(2)), minDistanceM: minDistanceM === null ? null : Number(minDistanceM.toFixed(2)) };
            }
          }
          console.log(JSON.stringify({
            file: f.name,
            mode: "radarLockWorst",
            candidates: dets.length,
            target: worst.key,
            ...worst.pose,
            overall: worst.level,
            byCategory: worst.byCategory,
          }, null, 1));
        }
      }
    }
  }, 180000);

  it("kadraj sözleşmesi: tek aykırı · küçülme · kilit çözülme (opt-in)", async () => {
    const refitChanged = liveSurfaceApi.refitIfContentChanged || refitIfContentChanged;
    const files = newest(LIMIT);
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const bytes = readFileSync(f.path);
      const res = await analyzeRecording({
        file: {
          fileName: f.name,
          base64: bytes.toString("base64"),
          bytes: bytes.length,
          totalBytes: bytes.length,
          truncated: false,
        },
      });
      const frame = res.built?.frame || null;
      const cells = res.built?.cells || [];
      const gridRes = Number(res.built?.gridRes) || 0;
      const stats = res.built?.stats || null;
      const dets = res.analysis?.detections || [];
      const stage = makeStage();
      const surface = {};
      updateLiveScene(stage.scene, {
        cells,
        frame,
        gridRes,
        lastCell: markCellFromTrack(recordingTrackOf(res.recording, res.built, { scale: res.rangeScale }), stats, frame),
        origin: stats?.origin ?? null,
      });
      refitSurface({ surface, stage });
      flushFrames(4, performance.now() + 5000);
      const surfaceDistanceM = stage.camera.position.distanceTo(stage.controls.target);
      // Gövdeler SONRA (üretim sırası): kadraj tazelenir, bu "taban" poz olur.
      showLiveStructures(stage.scene, dets, { frame, origin: stats?.origin ?? null });
      refitChanged({ surface, stage });
      flushFrames(4, performance.now() + 5000);
      const basePose = stage.camera.position.clone();
      const baseDistanceM = stage.camera.position.distanceTo(stage.controls.target);
      const baseCorners = [...drawnCorners(stage.scene).values()].flat();
      // PARÇA DAĞILIMI (aykırı eşiği buradan seçilir): merkezlerin medyan
      // merkezden uzaklığı; medyan/p95/maks ve en büyük GAP oranı.
      const spread = (() => {
        const { parts } = contentPartsForWorld(stage.scene, "hybrid", { x: 0.6, y: 0.4, z: 0.5 });
        const centers = parts.map((b) => b.getCenter(new THREE.Vector3()));
        if (centers.length < 3) return null;
        const median = (vals) => {
          const sorted = [...vals].sort((a, b) => a - b);
          return sorted[Math.floor(sorted.length / 2)];
        };
        const mx = median(centers.map((c) => c.x));
        const my = median(centers.map((c) => c.y));
        const mz = median(centers.map((c) => c.z));
        const d = centers.map((c) => Math.hypot(c.x - mx, c.y - my, c.z - mz)).sort((a, b) => a - b);
        const pick = (q) => d[Math.min(d.length - 1, Math.floor(q * (d.length - 1)))];
        let gapRatio = 0;
        let gapAt = 0;
        for (let i = 1; i < d.length; i += 1) {
          if (d[i] <= 1e-6) continue;
          const ratio = d[i] / Math.max(d[i - 1], 1e-6);
          if (ratio > gapRatio) { gapRatio = ratio; gapAt = i; }
        }
        const round = (v) => Number(v.toFixed(3));
        return {
          parts: d.length,
          p50: round(pick(0.5)),
          p95: round(pick(0.95)),
          p99: round(pick(0.99)),
          max: round(d[d.length - 1]),
          maxOverP95: round(d[d.length - 1] / Math.max(pick(0.95), 1e-6)),
          maxGapRatio: round(gapRatio),
          gapOutliers: gapAt ? d.length - gapAt : 0,
        };
      })();

      // 60 m ötede TEK parça: aykırı süzgecinin sınavı.
      const addStray = (x) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
        mesh.position.set(x, 0, 0);
        mesh.userData.votexLayer = "hybrid";
        stage.scene.add(mesh);
        return mesh;
      };
      const settle = () => flushFrames(4, performance.now() + 5000);

      // 1) TEK AYKIRI: kamera taban çizgisinde kalmalı, parça "kadraj dışı".
      const stray = addStray(60);
      const grew = refitChanged({ surface, stage });
      settle();
      const outlierDistanceM = stage.camera.position.distanceTo(stage.controls.target);
      const outlierMoveM = stage.camera.position.distanceTo(basePose);
      stage.camera.updateMatrixWorld(true);
      const baseAfterStray = projectStats(stage.camera, baseCorners);
      const strayBox = new THREE.Box3().setFromObject(stray);
      const strayCorners = [];
      for (const x of [strayBox.min.x, strayBox.max.x]) {
        for (const y of [strayBox.min.y, strayBox.max.y]) {
          for (const z of [strayBox.min.z, strayBox.max.z]) strayCorners.push({ x, y, z });
        }
      }
      const strayStats = projectStats(stage.camera, strayCorners);
      const offFrameAfterStray = surface.offFrameCount ?? null;
      let oscillation = 0;
      for (let i = 0; i < 5; i += 1) {
        if (refitChanged({ surface, stage })) oscillation += 1;
        settle();
      }
      stray.removeFromParent();
      settle();

      // 2) TESPİTLER SİLİNDİ (gerçek kayıt): kutu küçülüyor mu, kamera dönüyor mu?
      const beforeDetections = stage.camera.position.clone();
      showLiveStructures(stage.scene, [], { frame, origin: stats?.origin ?? null });
      const detectionShrank = refitChanged({ surface, stage });
      settle();
      const detectionDistanceM = stage.camera.position.distanceTo(stage.controls.target);
      const detectionMoveM = stage.camera.position.distanceTo(beforeDetections);
      let detectionOscillation = 0;
      for (let i = 0; i < 5; i += 1) {
        if (refitChanged({ surface, stage })) detectionOscillation += 1;
        settle();
      }
      // Gövdeler geri (canlı akışta analiz yeniden dolar): kamera yine kadraja.
      showLiveStructures(stage.scene, dets, { frame, origin: stats?.origin ?? null });
      refitChanged({ surface, stage });
      settle();
      const restoredM = stage.camera.position.distanceTo(stage.controls.target);

      // 3) MATERYAL KÜÇÜLME: aykırı OLMAYAN uzak parça eklenir/silinir.
      const wide = addStray(25);
      const wideGrew = refitChanged({ surface, stage });
      settle();
      const wideDistanceM = stage.camera.position.distanceTo(stage.controls.target);
      wide.removeFromParent();
      const materialShrank = refitChanged({ surface, stage });
      settle();
      const backDistanceM = stage.camera.position.distanceTo(stage.controls.target);
      let materialOscillation = 0;
      for (let i = 0; i < 5; i += 1) {
        if (refitChanged({ surface, stage })) materialOscillation += 1;
        settle();
      }

      // 4) OPERATÖR ELLE OYNATTIYSA: küçülme/büyüme kameraya DOKUNMAZ.
      const operatorPose = stage.camera.position.clone();
      stage.camera.position.x += 6;
      stage.camera.lookAt(stage.controls.target);
      const operatorBefore = stage.camera.position.clone();
      const extra = addStray(25);
      const refitWhileMoved = refitChanged({ surface, stage });
      extra.removeFromParent();
      const refitMovedAfterRemoval = refitChanged({ surface, stage });
      const operatorMoveM = stage.camera.position.distanceTo(operatorBefore);
      // 5) OTOMATİK POZA DÖN (radar kilidinden dönüşün aynı yolu).
      stage.camera.position.copy(operatorPose).add(new THREE.Vector3(4, 2, 4));
      stage.camera.lookAt(stage.controls.target);
      const autoPose = surface.autoPose?.position || null;
      const fromOperatorM = autoPose ? stage.camera.position.distanceTo(autoPose) : null;
      const returnAppliedStandalone = !!liveSurfaceApi.returnToAutoPose?.({ surface, stage, invalidate: () => {} });
      settle();
      const returnedStandaloneM = autoPose ? stage.camera.position.distanceTo(autoPose) : null;

      // 6) RADAR KİLİDİ ÇÖZÜLÜNCE dönüş pozu.
      let lockRelease = { target: null, lockedM: null, returnedM: null, returnApplied: false };
      const focus = dets.length ? radarFocusTarget(dets) : null;
      if (focus && autoPose) {
        const hit = focusLiveStructures(stage.scene, [focus.detection]);
        if (hit) {
          const pose = flyCameraPose(hit.position, hit.radiusM, {
            heightScale: FLY_CAMERA_DEFAULT_HEIGHT_SCALE,
          });
          stage.camera.position.copy(pose.position);
          stage.controls.target.copy(pose.target);
          stage.camera.lookAt(pose.target);
          const lockedM = Number(stage.camera.position.distanceTo(autoPose).toFixed(3));
          const returnApplied = !!liveSurfaceApi.returnToAutoPose?.({
            surface, stage, invalidate: () => {},
          });
          settle();
          const returnedM = Number(stage.camera.position.distanceTo(autoPose).toFixed(3));
          lockRelease = { target: focus.key, lockedM, returnedM, returnApplied };
        }
      }
      console.log(JSON.stringify({
        file: f.name,
        mode: "framingContract",
        detections: dets.length,
        spread,
        surfaceDistanceM: Number(surfaceDistanceM.toFixed(3)),
        baseDistanceM: Number(baseDistanceM.toFixed(3)),
        outlier: {
          grew,
          outlierDistanceM: Number(outlierDistanceM.toFixed(3)),
          outlierMoveM: Number(outlierMoveM.toFixed(3)),
          baseInside: baseAfterStray.inside,
          baseTotal: baseAfterStray.total,
          strayInside: strayStats.inside,
          strayTotal: strayStats.total,
          offFrame: offFrameAfterStray,
          oscillation,
        },
        detectionRemoval: {
          shrank: detectionShrank,
          distanceM: Number(detectionDistanceM.toFixed(3)),
          moveM: Number(detectionMoveM.toFixed(3)),
          oscillation: detectionOscillation,
          restoredM: Number(restoredM.toFixed(3)),
        },
        materialShrink: {
          grew: wideGrew,
          wideDistanceM: Number(wideDistanceM.toFixed(3)),
          shrank: materialShrank,
          backDistanceM: Number(backDistanceM.toFixed(3)),
          moveM: Number((backDistanceM - wideDistanceM).toFixed(3)),
          oscillation: materialOscillation,
        },
        operatorGuard: {
          refitWhileMoved,
          refitMovedAfterRemoval,
          moveM: Number(operatorMoveM.toFixed(3)),
        },
        returnPose: {
          applied: returnAppliedStandalone,
          fromOperatorM: fromOperatorM === null ? null : Number(fromOperatorM.toFixed(3)),
          returnedM: returnedStandaloneM === null ? null : Number(returnedStandaloneM.toFixed(3)),
        },
        shrink: {
          shrank: detectionShrank,
          shrinkDistanceM: Number(detectionDistanceM.toFixed(3)),
          shrinkMoveM: Number(detectionMoveM.toFixed(3)),
          oscillation: detectionOscillation,
        },
        lockRelease,
      }, null, 1));
      expect(baseAfterStray.inside).toBeGreaterThan(0);
    }
  }, 180000);
});
