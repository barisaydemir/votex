/**
 * recordingBodyPick.test.js — KAYIT ANALİZİ 3B tıklama hattının sözleşmesi.
 *
 * Gerçek uygulamada ölçülen (0.4.714, Vite + Chromium, 27 tespitli kayıt):
 *  - gövdeye tıklama satırı seçiyor (seçili=1, durum "#1 … plan ve 3B işaretlendi"),
 *  - pointerdown→pointerup +30 px sürükleme seçim yapmıyor (seçim/durum değişmiyor),
 *  - sahnede satırı olmayan kimliksiz gövde ne seçim yapıyor ne mevcut seçimi bozuyor.
 *
 * Bu dosya o üç davranışı birimde kilitler: pay tek yerde
 * (`liveBodyPick.isBodyPickDrag`), ışın/seçici tek yerde (`pickBodyAt`), kimlik
 * `userData.structure`/`drawn` → `detections.indexOf`.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { BODY_PICK_DRAG_PX } from "../live/liveBodyPick.js";
import { pickRecordingRow, recordingDetectionIndex } from "./recordingBodyPick.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const panelSrc = readFileSync(join(HERE, "recordingPanel.js"), "utf8");

function bodyMesh(det, { size = 2, add = true } = {}) {
  const body = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshBasicMaterial());
  if (det !== undefined) body.userData = { structure: det };
  if (add) body.userData = { ...(body.userData || {}), drawn: det };
  return body;
}

function sceneWith(...bodies) {
  const group = new THREE.Group();
  group.name = "recordingStructures";
  const bucket = new THREE.Group();
  bucket.name = "recordingStructures:draw";
  group.add(bucket);
  bucket.add(...bodies);
  return group;
}

function camera() {
  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
  cam.position.set(0, 12, 12);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld(true);
  return cam;
}

function viewer() {
  return {
    clientWidth: 400,
    clientHeight: 400,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
  };
}

const click = (x = 200, y = 200) => ({ x, y });

/** Tıklama girdisi: gövde ekran merkezinde, kamera 45° yukarıdan bakıyor. */
function pick({ bodies, detections, start = click(), end = click(), clientX = 200, clientY = 200 }) {
  return pickRecordingRow({
    viewer: viewer(),
    camera: camera(),
    group: sceneWith(...bodies),
    detections,
    start,
    end,
    clientX,
    clientY,
  });
}

describe("KAYIT ANALİZİ 3B tıklaması", () => {
  it("gövdeye TIKLAMA tablo satırını seçer", () => {
    const det = { type: "metal", x: 0 };
    expect(pick({ bodies: [bodyMesh(det)], detections: [det] })).toBe(0);
  });

  it("SÜRÜKLEME tıklama sayılmaz (paydan fazla kayma)", () => {
    const det = { type: "metal" };
    const result = pick({
      bodies: [bodyMesh(det)],
      detections: [det],
      end: click(200 + BODY_PICK_DRAG_PX + 1, 200),
    });
    expect(result).toBeNull();
  });

  it("pay tam sınırında tıklama kabul edilir, bir px fazlası sürüklemedir", () => {
    const det = { type: "metal" };
    expect(pick({ bodies: [bodyMesh(det)], detections: [det], end: click(200 + BODY_PICK_DRAG_PX, 200) })).toBe(0);
    expect(pick({ bodies: [bodyMesh(det)], detections: [det], end: click(200 + BODY_PICK_DRAG_PX + 0.5, 200) })).toBeNull();
  });

  it("satırı OLMAYAN gövde seçim yapmaz (başka satıra kaymaz)", () => {
    const rowDet = { type: "void" };
    const strays = { type: "metal" }; // listede YOK
    expect(pick({ bodies: [bodyMesh(strays)], detections: [rowDet] })).toBeNull();
  });

  it("kimliksiz yüzey/işaret seçim sayılmaz", () => {
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(4, 4));
    expect(pick({ bodies: [surface], detections: [{ type: "void" }] })).toBeNull();
  });

  it("kimlik `structure` yoksa `drawn` yedeğinden okunur", () => {
    const det = { type: "metal" };
    const body = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2));
    body.userData = { drawn: det };
    expect(recordingDetectionIndex(body, [det])).toBe(0);
  });

  it("basış yoksa / tespit listesi boşsa seçim yok", () => {
    const det = { type: "metal" };
    const body = bodyMesh(det);
    expect(pick({ bodies: [body], detections: [det], start: null })).toBeNull();
    expect(pick({ bodies: [body], detections: [] })).toBeNull();
  });
});

describe("panel hattı — tek kural", () => {
  it("panel jesti CANLI 3B bağlayıcısından alır, ikinci pointer dinleyicisi yazmaz", () => {
    expect(panelSrc).toContain('import { bindLiveBodyPick, releaseLiveBodyPickHover } from "../live/liveBodyPick.js"');
    expect(panelSrc).toContain("recordingDetectionIndex");
    expect(panelSrc).toContain('owner: "recording"');
    expect(panelSrc).not.toContain("BODY_PICK_DRAG_PX");
    expect(panelSrc).not.toContain("Math.hypot(Number(event.clientX)");
    // Elle pointerdown/pointerup hattı yok: tıklama `bindLiveBodyPick`te.
    expect(panelSrc).not.toContain('viewer?.addEventListener?.(\"pointerdown\"');
    expect(panelSrc).not.toContain('viewer?.addEventListener?.(\"pointerup\"');
  });

  it("bayat hover yeni analizde ve temizlikte bırakılır", () => {
    // Gövdeler yeniden kurulunca çip eski nesneye/satıra işaret ediyordu.
    const calls = panelSrc.match(/releaseLiveBodyPickHover\(\)/g) || [];
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(panelSrc).toContain('import { bindLiveBodyPick, releaseLiveBodyPickHover }');
  });

  it("sürükleme payı tek yerde: liveBodyPick", () => {
    const liveSrc = readFileSync(join(HERE, "..", "live", "liveBodyPick.js"), "utf8");
    expect(liveSrc).toContain("export function isBodyPickDrag");
    expect(liveSrc).not.toContain("Math.hypot(px - press.x");
  });
});
