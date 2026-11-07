import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { state } from "../../app/state.js";
import { buildCsvOverlay, setCsvOverlayDirection } from "../csvOverlay.js";
import { DIRECTION_ARROW_GROUP } from "../directionArrow.js";
import { findTargetDirection } from "../../hybrid/directionFinding.js";
import { installDomStubs, restoreDomStubs } from "../../hybrid/__tests__/helpers/headlessScene.js";

/**
 * csvOverlayDirection.test.js — GERÇEK overlay yolu: küre taraması → ok.
 *
 * Ölçülenler: ok, overlay'in KENDİ normalizasyonundan gelen ölçek ve yarıçapla
 * kurulur (ikinci dönüşüm yok), kanıt yoksa ok ÇİZİLMEZ ve sebep overlay'de
 * kalır, yeni veri yüklenince eski istikamet sonucu düşer.
 */

const RADIUS = 300;

/** Küre yön taraması: her yönde tam 300 birim (gerçek `.dat` dosyası gibi). */
function spherePoints(directional = true) {
  const points = [];
  for (let i = 0; i < 24; i += 1) {
    const theta = (i / 24) * Math.PI * 2;
    for (let j = 1; j < 12; j += 1) {
      const phi = (j / 12) * Math.PI - Math.PI / 2;
      const x = Math.cos(phi) * Math.cos(theta);
      const y = Math.cos(phi) * Math.sin(theta);
      const z = Math.sin(phi);
      // Yöne bağlı cevap: +X çevresinde pozitif tepe, −X çevresinde çukur.
      const magnetic = directional ? 700 * x : 120;
      points.push({ x: x * RADIUS, y: y * RADIUS, z: z * RADIUS, magnetic });
    }
  }
  return points;
}

const bounds = (points) => ({
  xMin: Math.min(...points.map((p) => p.x)),
  xMax: Math.max(...points.map((p) => p.x)),
  yMin: Math.min(...points.map((p) => p.y)),
  yMax: Math.max(...points.map((p) => p.y)),
  zMin: Math.min(...points.map((p) => p.z)),
  zMax: Math.max(...points.map((p) => p.z)),
});

function overlayFor(points) {
  const overlay = buildCsvOverlay(
    { points, ...bounds(points) },
    { poolSizeM: 30, rawMode: true, undergroundOnly: false, gridN: 16 },
  );
  expect(overlay).toBeTruthy();
  return overlay;
}

beforeEach(() => {
  installDomStubs();
});

afterEach(() => {
  restoreDomStubs();
  state.csvOverlay = null;
});

describe("CSV VERİ 3B haritası — istikamet okları (uçtan uca)", () => {
  it("ölçülen istikamet overlay'in kendi ölçeğiyle çizilir", () => {
    const points = spherePoints();
    const overlay = overlayFor(points);
    // Oklar kurulum anında yok: ölçüm henüz verilmedi.
    expect(overlay.getObjectByName(DIRECTION_ARROW_GROUP)).toBeUndefined();
    state.csvOverlay = overlay;
    const result = findTargetDirection(points);
    expect(result.ok, "sentetik küre cevabı kanıt kapısını geçmeli").toBe(true);
    const drawn = setCsvOverlayDirection(result);
    // Sentetik cevap iki uçlu (+X tepe, −X çukur): iki ok AYRI çizilir.
    expect(drawn.arrows).toBe(2);
    const group = overlay.getObjectByName(DIRECTION_ARROW_GROUP);
    const [metal, empty] = group.children;
    // Uzunluk ÇİZİLEN bulutun yarıçapına bağlı (gösterim uzunluğu).
    for (const arrow of group.children) {
      expect(arrow.userData.lengthM).toBeCloseTo((overlay.userData.directionRadiusM) * 0.9, 6);
      // Yön çizim uzayındadır ve birimdir.
      expect(Math.hypot(...arrow.userData.direction)).toBeCloseTo(1, 9);
    }
    // Tepe +X'e, çukur −X'e bakar (veri uzayındaki yön çizim uzayına taşınır).
    expect(metal.userData.kind).toBe("metal");
    expect(metal.userData.direction[0]).toBeGreaterThan(0);
    expect(empty.userData.kind).toBe("void");
    expect(empty.userData.direction[0]).toBeLessThan(0);
    expect(drawn.note).toContain("metal");
    expect(drawn.note).toContain("boşluk");
    expect(overlay.userData.directionNote).toContain("prob çerçevesi");
  });

  it("kanıt yoksa ok ÇİZİLMEZ ve sebep overlay'de kalır", () => {
    const flat = spherePoints(false); // yön bağımlılığı yok
    const overlay = overlayFor(flat);
    state.csvOverlay = overlay;
    const result = findTargetDirection(flat);
    expect(result.ok).toBe(false);
    const drawn = setCsvOverlayDirection(result);
    expect(drawn.arrows).toBe(0);
    expect(overlay.getObjectByName(DIRECTION_ARROW_GROUP)).toBeUndefined();
    expect(overlay.userData.directionNote).toContain("İstikamet göstergesi yok");
    expect(overlay.userData.directionNote).toContain(result.reason);
  });

  it("kaynak: eski sonuç yeni veriye taşınmaz (removeCsvOverlay temizler)", () => {
    const src = readFileSync(join(process.cwd(), "ui", "viewer", "csvOverlay.js"), "utf8");
    const at = src.indexOf("export function removeCsvOverlay()");
    expect(src.slice(at, at + 300)).toContain("_directionResult = null;");
    // Ok grubu overlay'in İÇİNDE kurulur: temizlik overlay'le birlikte olur.
    const draw = src.slice(src.indexOf("export function drawDirectionIndicators("));
    expect(draw.slice(0, 1200)).toContain("overlay.add(arrows);");
  });
});
