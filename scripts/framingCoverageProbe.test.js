/**
 * framingCoverageProbe.test.js — 3B yüzeylerin kadrajı cihaz + objeleri
 * GERÇEKTEN içine alıyor mu? (opt-in ölçüm)
 *
 * Koşum:
 *   VOTEX_FRAMING_AUDIT=1 npx vitest run scripts/framingCoverageProbe.test.js
 *
 * Yöntem: her yüzeyin ÜRETİM kadraj fonksiyonu koşar, sonra cihaz izi/prob
 * işareti ile tespit merkezleri kameranın gerçek projeksiyonundan geçirilir
 * (`Vector3.project` → NDC). NDC |x|,|y| ≤ 1 ve 0 ≤ z ≤ 1 "görüş hacminde".
 */
import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { analyzeRecording } from "../ui/recording/recordingAnalysis.js";
import { recordingTrackOf } from "../ui/recording/recordingRange.js";
import { recordingFramePlan } from "../ui/recording/recordingScene.js";
import { flyCameraPose } from "../ui/viewer/labels.js";
import { applyLiveFraming, liveFraming } from "../ui/live/liveScene.js";
import { frameHybridContent } from "../ui/hybrid/viewFit.js";
import { state } from "../ui/app/state.js";

const AUDIT = process.env.VOTEX_FRAMING_AUDIT === "1";
const DIR = join(process.env.APPDATA || "", "Votex", "recordings");
const LIMIT = Math.max(1, Number(process.env.VOTEX_FRAMING_LIMIT) || 3);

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

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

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

function detectionPoints(dets) {
  return (Array.isArray(dets) ? dets : [])
    .filter((d) => num(d?.x) !== null && num(d?.z) !== null)
    .map((d) => ({ x: num(d.x), y: num(d.y) ?? 0, z: num(d.z) }));
}

/** Kayıt analizi: panelin GERÇEK çağrısı (`flyCameraPose` distScale 2.6 / 0.95). */
function recordingCoverage(dets, track) {
  const plan = recordingFramePlan(dets, { track });
  expect(plan).not.toBeNull();
  const pose = flyCameraPose({ x: plan.cx, y: plan.cy, z: plan.cz }, plan.radiusM, {
    distScale: 2.6,
    heightScale: 0.95,
  });
  const camera = new THREE.PerspectiveCamera(50, 513 / 363, 0.1, 5000);
  camera.position.copy(pose.position);
  camera.lookAt(pose.target);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return {
    frame: { cx: plan.cx, cy: plan.cy, cz: plan.cz, radiusM: Number(plan.radiusM.toFixed(2)) },
    track: projectStats(camera, track),
    detections: projectStats(camera, detectionPoints(dets)),
  };
}

/** Canlı 3B: sahne içeriği (yüzey plakası + prob işareti + gövde kutuları). */
function liveCoverage(dets, track, frame) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 513 / 363, 0.1, 5000);
  const controls = { target: new THREE.Vector3() };
  scene.add(new THREE.AmbientLight(0xffffff, 1));
  // Yüzey: ölçülen çerçeve düzlemi.
  const w = num(frame?.widthM) || 30;
  const l = num(frame?.lengthM) || 30;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshBasicMaterial());
  plane.rotation.x = -Math.PI / 2;
  plane.userData.votexLayer = "hybrid";
  scene.add(plane);
  // CİHAZ: son ölçüm noktasında prob işareti (canlı 3B'nin kendi yüksekliği).
  const last = track[track.length - 1];
  if (last) {
    const probe = new THREE.Mesh(
      new THREE.ConeGeometry(0.25, 1.15, 12),
      new THREE.MeshBasicMaterial(),
    );
    probe.position.set(last.x, 1.15 / 2 + 0.95, last.z);
    probe.userData.votexLayer = "hybrid";
    scene.add(probe);
  }
  // OBJELER: tespit kutuları.
  for (const d of dets) {
    if (num(d?.x) === null || num(d?.z) === null) continue;
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    box.position.set(num(d.x), num(d.y) ?? 0, num(d.z));
    box.userData.votexLayer = "hybrid";
    scene.add(box);
  }
  scene.updateMatrixWorld(true);
  const framing = liveFraming(scene, camera, null);
  const applied = applyLiveFraming(scene, camera, controls, framing);
  const marker = last ? [{ x: last.x, y: 1.15 / 2 + 0.95, z: last.z }] : [];
  return {
    applied,
    fitted: framing?.fitted === true,
    marker: projectStats(camera, marker),
    detections: projectStats(camera, detectionPoints(dets)),
  };
}

/**
 * HİBRİT / CSV: çizilen içerik (normalizasyon küpü + tespit kutuları) ve
 * ÜRETİM kadrajı `frameHybridContent({ world })`. "Önce" ölçümü VARSAYILAN
 * kamera pozuyla (26,18,30 — ui/viewer/scene.js) aynı köşeleri sınar.
 */
function worldCoverage(world, dets, poolSizeM) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 513 / 363, 0.1, 5000);
  camera.position.set(26, 18, 30); // uygulama varsayılanı
  const controls = {
    target: new THREE.Vector3(),
    update() {
      camera.lookAt(this.target);
      camera.updateMatrixWorld(true);
    },
  };
  const n = num(poolSizeM) || 30;
  const group = new THREE.Group();
  group.userData.votexLayer = world;
  const cube = new THREE.Mesh(new THREE.BoxGeometry(n, n, n), new THREE.MeshBasicMaterial());
  group.add(cube);
  for (const d of dets) {
    if (num(d?.x) === null || num(d?.z) === null) continue;
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    box.position.set(num(d.x), num(d.y) ?? 0, num(d.z));
    group.add(box);
  }
  scene.add(group);
  scene.updateMatrixWorld(true);
  const corners = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    corners.push({ x: (sx * n) / 2, y: (sy * n) / 2, z: (sz * n) / 2 });
  }
  const prev = { scene: state.scene, camera: state.camera, controls: state.controls };
  state.scene = scene;
  state.camera = camera;
  state.controls = controls;
  try {
    controls.update();
    const before = projectStats(camera, corners);
    const framed = frameHybridContent({ camera, controls, root: scene, world });
    controls.update();
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    const after = projectStats(camera, corners);
    return {
      framed: framed?.fitted === true,
      beforeDefaultCamera: before,
      afterFraming: after,
    };
  } finally {
    state.scene = prev.scene;
    state.camera = prev.camera;
    state.controls = prev.controls;
  }
}

(AUDIT ? describe : describe.skip)("3B kadraj kapsaması (opt-in)", () => {
  it("kayıt / canlı / hibrit / CSV: cihaz ve objeler kadrajda mı?", async () => {
    // `invalidate()` gerçek uygulamada rAF ister; başsız ölçümde çizim yok.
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
      const dets = res.analysis?.detections || [];
      const track = recordingTrackOf(res.recording, res.built, { scale: res.rangeScale });
      const liveTrack = track.length ? track : [];
      const pool = Math.max(
        num(res.operatorFrame?.widthM) || 0,
        num(res.operatorFrame?.lengthM) || 0,
        num(res.built?.frame?.widthM) || 0,
        num(res.built?.frame?.lengthM) || 0,
        30,
      );
      const levels = {
        recording: recordingCoverage(dets, track),
        live: liveCoverage(dets, liveTrack, res.built?.frame),
        hybridWorld: worldCoverage("hybrid", dets, pool),
        csvWorld: worldCoverage("csv", dets, pool),
      };
      console.log(JSON.stringify({
        file: f.name,
        points: track.length,
        detections: dets.length,
        ...levels,
      }, null, 1));
      // KANIT: her yüzeyde cihaz + objeler eksiksiz görüş hacminde.
      expect(levels.recording.track.inside).toBe(levels.recording.track.total);
      expect(levels.recording.detections.inside).toBe(levels.recording.detections.total);
      expect(levels.live.marker.inside).toBe(1);
      expect(levels.live.detections.inside).toBe(levels.live.detections.total);
      for (const key of ["hybridWorld", "csvWorld"]) {
        expect(levels[key].framed).toBe(true);
        expect(levels[key].afterFraming.inside).toBe(levels[key].afterFraming.total);
      }
    }
  }, 180000);
});
