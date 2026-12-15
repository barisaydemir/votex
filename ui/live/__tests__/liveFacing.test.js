import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  LIVE_FACING_NAME,
  LIVE_SCENE_NAME,
  liveFacingState,
  liveSceneGroup,
  updateLiveScene,
} from "../liveScene.js";
import { headingIndicator, manualDeviceFacing } from "../heading.js";
import { anomalySamples, compassSamples } from "../../hybrid/__tests__/helpers/headingSamples.js";
import { installDomStubs, restoreDomStubs } from "../../hybrid/__tests__/helpers/headlessScene.js";

/**
 * liveFacing.test.js — CANLI 3D haritasındaki istikamet iğnesi.
 *
 * Ölçülenler: iğne SON ÖLÇÜM NOKTASINA takılır (uydurma konum yok), karar
 * `hybrid/directionIndicator`ten gelir, `#2/#3` okunamıyorsa ya da KADRAN
 * KANITI yoksa iğne ÇİZİLMEZ ve sebep saklanır (sessizce eski yön kalmaz).
 * Açı matematiği/kanıt eşiği `liveSurface`te TEKRARLANMAZ — tek kaynak modül
 * (3B iğne ile 2B ok aynı `ok` bayrağını okur).
 */

const FRAME = { widthM: 20, lengthM: 10 };
const CELL = { x: 0.75, y: 0.25 }; // → sahne (5, y, −2.5)
const LAST = { x: 12, y: -4 };

beforeEach(() => {
  installDomStubs();
});

afterEach(() => {
  restoreDomStubs();
});

describe("CANLI 3D istikamet iğnesi", () => {
  it("ölçülen yön iğnesi son ölçüm noktasına takılır ve etiketi taşır", () => {
    const scene = new THREE.Scene();
    const facing = headingIndicator(compassSamples(53), { referenceM: 20 });
    const out = updateLiveScene(scene, {
      cells: [],
      frame: FRAME,
      gridRes: 0,
      lastCell: CELL,
      facing,
    });
    const arrow = liveSceneGroup(scene).getObjectByName(LIVE_FACING_NAME);
    expect(arrow).toBeTruthy();
    expect(out.facing).toBe(true);
    // Konum ÖLÇÜLEN son noktadır (hücre → sahne dönüşümü tek kaynak).
    expect(arrow.position.x).toBeCloseTo(5, 6);
    expect(arrow.position.z).toBeCloseTo(-2.5, 6);
    expect(arrow.getObjectByName("directionArrowLabel")).toBeTruthy();
    expect(arrow.userData.label).toBe(facing.label);
    expect(liveFacingState(scene)).toEqual({ shown: true, note: null });
  });

  it("elle girilen yön iğneyi çizer; etiket DOĞRULANMADI der (ölçüm değil)", () => {
    const scene = new THREE.Scene();
    const facing = manualDeviceFacing(270, { referenceM: 20 });
    expect(facing.ok).toBe(true);
    const out = updateLiveScene(scene, {
      cells: [],
      frame: FRAME,
      gridRes: 0,
      lastCell: CELL,
      facing,
    });
    const arrow = liveSceneGroup(scene).getObjectByName(LIVE_FACING_NAME);
    expect(arrow).toBeTruthy();
    expect(arrow.userData.label).toBe("270° · elle girildi — doğrulanmadı");
    expect(arrow.userData.label).not.toContain("manyetik referans");
    expect(liveFacingState(scene)).toEqual({ shown: true, note: null });
    expect(out.facing).toBe(true);
  });

  it("veri zayıfsa iğne ÇİZİLMEZ ve sebep saklanır", () => {
    const scene = new THREE.Scene();
    const facing = headingIndicator(anomalySamples(), { referenceM: 20 });
    expect(facing.ok).toBe(false);
    const out = updateLiveScene(scene, {
      cells: [],
      frame: FRAME,
      gridRes: 0,
      lastCell: CELL,
      facing,
    });
    const group = liveSceneGroup(scene);
    expect(group.getObjectByName(LIVE_FACING_NAME)).toBeUndefined();
    // Sebep MODÜLÜN cümlesidir: cihazda pusula yok → harita çerçevesi.
    expect(group.userData.facingNote).toBe(facing.reason);
    expect(liveFacingState(scene)).toEqual({ shown: false, note: facing.reason });
    expect(facing.reason).toContain("cihazda pusula yok");
    expect(out.facing).toBe(false);
  });

  it("PUSULA KANITI yoksa 3B iğne çizilmez (anomali kanalı yön vermez)", () => {
    const scene = new THREE.Scene();
    const facing = headingIndicator(anomalySamples(), { referenceM: 20 });
    expect(facing.ok).toBe(false);
    expect(facing.reason).toContain("|ort|/SD");
    updateLiveScene(scene, {
      cells: [],
      frame: FRAME,
      gridRes: 0,
      lastCell: CELL,
      facing,
    });
    const group = liveSceneGroup(scene);
    expect(group.getObjectByName(LIVE_FACING_NAME)).toBeUndefined();
    // Sebep MODÜLÜN cümlesidir (panel kendi cümlesini kurmaz).
    expect(liveFacingState(scene)).toEqual({ shown: false, note: facing.reason });
  });

  it("ölçüm noktası yoksa takılacak yer de yoktur (uydurma konum yazılmaz)", () => {
    const scene = new THREE.Scene();
    updateLiveScene(scene, {
      cells: [],
      frame: FRAME,
      gridRes: 0,
      lastCell: null,
      facing: headingIndicator(compassSamples(53), { referenceM: 20 }),
    });
    const group = liveSceneGroup(scene);
    expect(group.getObjectByName(LIVE_FACING_NAME)).toBeUndefined();
    expect(liveFacingState(scene).note).toBe("ölçüm noktası yok");
  });

  it("yeni turda iğne BAYATLAMAZ: geçerli yön gidince ok kalkar", () => {
    const scene = new THREE.Scene();
    updateLiveScene(scene, {
      cells: [],
      frame: FRAME,
      gridRes: 0,
      lastCell: CELL,
      facing: headingIndicator(compassSamples(53), { referenceM: 20 }),
    });
    expect(liveFacingState(scene).shown).toBe(true);
    updateLiveScene(scene, {
      cells: [],
      frame: FRAME,
      gridRes: 0,
      lastCell: CELL,
      facing: headingIndicator([], { referenceM: 20 }),
    });
    expect(liveSceneGroup(scene).getObjectByName(LIVE_FACING_NAME)).toBeUndefined();
    expect(liveFacingState(scene).shown).toBe(false);
    // Sahne grubu hâlâ tek (ikinci bir grup açılmaz).
    expect(scene.children.filter((c) => c.name === LIVE_SCENE_NAME)).toHaveLength(1);
  });

  it("sahne yoksa kutu şekli sabit kalır (facing alanları taşınır)", () => {
    const out = updateLiveScene(null, {
      facing: headingIndicator(compassSamples(53), { referenceM: 20 }),
    });
    expect(out).toMatchObject({ group: null, cells: 0, facing: false, facingNote: null });
  });

  it("kaynak: açı matematiği `liveSurface`te TEKRARLANMAZ, karar modülden gelir", () => {
    const src = readFileSync(join(process.cwd(), "ui", "live", "liveSurface.js"), "utf8");
    expect(src).toContain('import { headingIndicator } from "./heading.js";');
    expect(src).toContain("headingIndicator(list");
    expect(src).toContain("facing,");
    expect(src).not.toContain("atan2");
    expect(src).not.toContain("Math.PI");
  });

  it("kaynak: panel sebebi 3B kart notuna YAZAR (kendi cümlesini kurmaz)", () => {
    // Başsız koşumda 3B kart kurulamadığı için (WebGL yok, `miniError` dolu)
    // pozitif dal burada koşamaz; kural kaynak düzeyinde kilitlenir — kart
    // ölüyken notu DEĞİŞTİRMEDİĞİ ise panel testinde (tam metin) ölçülür.
    const src = readFileSync(join(process.cwd(), "ui", "live", "livePanel.js"), "utf8");
    expect(src).toContain("liveFacingState,");
    expect(src).toContain("const facing = liveFacingState(state.scene);");
    // Cümle TEK kaynaktan (`liveScene.facingStatusText`): panel "iğne çizildi
    // mi / sebebi ne" kararını yeniden kurmaz, kendi metnini yazmaz.
    expect(src).toContain('const facingText = miniReady ? facingStatusText(facing) : "";');
    expect(src).not.toContain("` · istikamet: ");
    // DURUM SATIRI da aynı kaynağı okur: sarı top konumdur, yön değil.
    expect(src).toContain("facingStatusText(liveFacingState(state.scene))");
    expect(src).toContain("const miniReady = hasContent && !panel.miniError;");
    // Açı/cümle panelin BU kararında kurulmaz (3B kart notu dışında hesap yok).
    const at = src.indexOf("const facing = liveFacingState(state.scene);");
    expect(at).toBeGreaterThan(src.indexOf("function renderMini()"));
    const body = src.slice(at, at + 400);
    expect(body).toContain("miniReady");
    expect(body).not.toContain("atan2");
    expect(body).not.toContain("Math.PI");
  });
});
