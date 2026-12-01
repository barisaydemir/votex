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
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { analyzeRecording } from "../ui/recording/recordingAnalysis.js";
import { recordingTrackOf } from "../ui/recording/recordingRange.js";
import { updateLiveScene, frameLiveScene, LIVE_SCENE_NAME, focusLiveStructures } from "../ui/live/liveScene.js";
import { showLiveStructures } from "../ui/live/liveScene.js";
import { refitIfContentGrew, refitSurface } from "../ui/live/liveSurface.js";
import { PROBE_VIEW_MODES, probeBeamDepthM } from "../ui/live/probeRadarView.js";
import { radarFocusTarget } from "../ui/live/liveRadarFocus.js";
import { focusCameraForDepths, frameFitDistanceM } from "../ui/live/liveFocusCamera.js";
import { flyCameraPose, FLY_CAMERA_DEFAULT_HEIGHT_SCALE } from "../ui/viewer/labels.js";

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

/**
 * Kadraj uçuşunu ELLE koştur (başsız koşumda kare gelmez).
 *
 * `refitIfContentGrew` pencere büyümesiyle AYNI yoldan YUMUŞAK tazeler
 * (`startFramingGlide`): kamera hedefe 520 ms'de oturur. Ölçüm "oturmuş kadraj"
 * üzerinde yapılır — bu yüzden kareler burada deterministik boşaltılır; ikinci
 * bir kadraj kuralı YAZILMAZ (uçuşun kendi hedefi koşar).
 */
function runFrames(fn) {
  const saved = globalThis.requestAnimationFrame;
  let queue = [];
  globalThis.requestAnimationFrame = (cb) => { queue.push(cb); return queue.length; };
  try {
    const result = fn();
    const now = performance.now() + 5000;
    for (let round = 0; round < 8 && queue.length > 0; round += 1) {
      const pending = queue;
      queue = [];
      for (const cb of pending) cb(now);
    }
    return result;
  } finally {
    globalThis.requestAnimationFrame = saved;
  }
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
  it("çizilen tüm öğeler (yüzey · cihaz · gövdeler · prob) kadrajda mı?", async () => {
    globalThis.requestAnimationFrame = globalThis.requestAnimationFrame || (() => 0);
    globalThis.cancelAnimationFrame = globalThis.cancelAnimationFrame || (() => {});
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
        // → eski davranış. SONRA aynı sözleşme (`refitIfContentGrew`) koşar:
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
            const grew = runFrames(() => refitIfContentGrew({ surface: surf, stage: s2 }));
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
});
