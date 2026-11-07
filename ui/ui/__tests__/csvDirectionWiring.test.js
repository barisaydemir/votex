import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { state } from "../../app/state.js";
import { drawDirectionIndicators, setCsvOverlayDirection } from "../../viewer/csvOverlay.js";
import { DIRECTION_ARROW_GROUP } from "../../viewer/directionArrow.js";
import { installDomStubs, restoreDomStubs } from "../../hybrid/__tests__/helpers/headlessScene.js";

/**
 * CSV VERİ — küre yön taraması satırının BAĞLANTISI (kaynak düzeyinde).
 *
 * Kural: karar ve metin TEK yerde (`hybrid/directionFinding.js`). Panel kendi
 * eşiğini, kendi açı formülünü ya da kendi cümlesini kurmaz; satır aynı
 * tazeleme yolundan (birim notuyla birlikte) güncellenir ve yeni veri
 * geldiğinde TEMİZLENİR. Davranışın kendisi `directionFinding.test.js`te.
 */
const read = (...parts) => readFileSync(join(process.cwd(), ...parts), "utf8");

const panelSrc = read("ui", "ui", "csvPanel.js");
const htmlSrc = read("index.html");
const overlaySrc = read("ui", "viewer", "csvOverlay.js");

beforeEach(() => {
  installDomStubs();
});

afterEach(() => {
  restoreDomStubs();
  state.csvOverlay = null;
});

function fnBody(src, marker, length = 900) {
  const at = src.indexOf(marker);
  expect(at, `${marker} bulunmalı`).toBeGreaterThan(-1);
  return src.slice(at, at + length);
}

describe("CSV VERİ — hedef istikameti satırı", () => {
  it("yön kararı modülden okunur (panel ikinci kural yazmaz)", () => {
    expect(panelSrc).toContain(
      'import { findTargetDirection, formatDirectionNote } from "../hybrid/directionFinding.js";',
    );
    const body = fnBody(panelSrc, "function refreshCsvDirection(csvData)");
    expect(body).toContain("findTargetDirection(points)");
    expect(body).toContain("formatDirectionNote(result)");
    // Açı matematiği panelde TEKRARLANMAZ (tek kaynak modül).
    expect(body).not.toContain("atan2");
    expect(body).not.toContain("asin");
    expect(body).not.toContain("Math.PI");
  });

  it("satır birim notuyla AYNI tazeleme yolundan geçer", () => {
    const body = fnBody(panelSrc, "function refreshCsvUnitState(csvData)", 420);
    expect(body).toContain("refreshCsvDirection(csvData)");
  });

  it("yeni veri seçilince yön iddiası TEMİZLENİR", () => {
    const body = fnBody(panelSrc, "export function clearCsvAnalysis(", 1800);
    expect(body).toContain('$("csv-direction-note")');
    expect(body).toContain("dirEl.textContent = \"\"");
  });

  it("3B harita AYNI sonuçtan beslenir — ikinci bir fit yok", () => {
    const body = fnBody(panelSrc, "function refreshCsvDirection(csvData)", 1400);
    expect(body).toContain("setCsvOverlayDirection(result);");
    // Tek çağrı: harita kendi açısını hesaplamıyor, satırın sonucunu alıyor.
    expect(body.match(/findTargetDirection\(/g) || []).toHaveLength(1);
    // Yeni veri seçildiğinde harita da temizlenir (bayat ok kalmaz).
    expect(body).toContain("setCsvOverlayDirection(null);");
  });

  it("oklar çizim sahibinden kurulur (ikinci ok geometrisi yok)", () => {
    expect(overlaySrc).toContain('from "./directionArrow.js"');
    expect(overlaySrc).toContain('from "../hybrid/directionIndicator.js"');
    expect(overlaySrc).toContain("sphereDirectionIndicators(");
    expect(overlaySrc).toContain("drawDirectionIndicators(group);");
    // Ölçek ve yarıçap ÇİZİLEN buluttan yazılır (ikinci bir dönüşüm yok).
    expect(overlaySrc).toContain("group.userData.directionScale = { x: scale.xz, y: scale.y, z: scale.z };");
    expect(overlaySrc).toContain("group.userData.directionRadiusM = cubeRef / 2;");
    // Açı matematiği overlay'de TEKRARLANMAZ.
    const body = fnBody(overlaySrc, "export function drawDirectionIndicators(", 2000);
    expect(body).not.toContain("atan2");
    expect(body).not.toContain("Math.PI");
    // Yeni veri yüklenince eski istikamet sonucu da düşer.
    const removeBody = fnBody(overlaySrc, "export function removeCsvOverlay() {", 400);
    expect(removeBody).toContain("_directionResult = null;");
  });

  it("harita okları kanıtla kurulur, kanıt gidince kalkar", () => {
    const overlay = new THREE.Group();
    overlay.userData.directionScale = { x: 1, y: 1, z: 1 };
    overlay.userData.directionRadiusM = 3;
    state.csvOverlay = overlay;
    const peak = {
      ok: true,
      bearing: { horizontalDeg: 327, verticalDeg: -42 },
      direction: [0.62, -0.4, -0.67],
    };
    const voidEnd = {
      ok: true,
      bearing: { horizontalDeg: 167, verticalDeg: -25 },
      direction: [-0.31, -0.42, 0.85],
    };
    const drawn = setCsvOverlayDirection({ ...peak, voidDirection: voidEnd });
    expect(drawn.arrows).toBe(2);
    expect(drawn.note).toContain("metal 327°/−42°");
    expect(drawn.note).toContain("boşluk 167°/−25°");
    const group = overlay.getObjectByName(DIRECTION_ARROW_GROUP);
    expect(group).toBeTruthy();
    expect(group.children).toHaveLength(2);
    // Ok uzunluğu çizilen yarıçaptan türer (gösterim uzunluğu).
    expect(group.children[0].userData.lengthM).toBeCloseTo(3 * 0.9, 6);
    expect(group.children[0].userData.nominalLength).toBe(true);

    // Kanıt yok: ok KALKAR, sebep yazılır (eski ok haritada kalmaz).
    const cleared = setCsvOverlayDirection({ ok: false, reason: "yön bağımlılığı zayıf (R² 0)" });
    expect(cleared.arrows).toBe(0);
    expect(cleared.note).toContain("yön bağımlılığı zayıf");
    expect(overlay.getObjectByName(DIRECTION_ARROW_GROUP)).toBeUndefined();
    expect(overlay.userData.directionNote).toContain("yön bağımlılığı zayıf");
    // Overlay yoksa çizim sessizce boş döner (hata değil).
    expect(drawDirectionIndicators(null)).toEqual({ arrows: 0, note: "" });
  });

  it("yön yuvası HTML'de var ve varsayılan olarak gizli", () => {
    expect(htmlSrc).toContain('id="csv-direction-note"');
    const at = htmlSrc.indexOf('id="csv-direction-note"');
    const tag = htmlSrc.slice(htmlSrc.lastIndexOf("<div", at), htmlSrc.indexOf(">", at) + 1);
    expect(tag).toContain("display:none");
  });
});
