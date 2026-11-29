import { describe, expect, it } from "vitest";
import * as THREE from "three";

// `viewer/scene.invalidate` bir sonraki kareyi ister; başsız testte tarayıcı
// döngüsü yok. Kare isteğini taklit et — çizim kuralı DEĞİŞMEZ.
globalThis.requestAnimationFrame = globalThis.requestAnimationFrame || (() => 0);

import {
  PLAN_NUMBER_PX,
  RECORDING_HIGHLIGHT_NAME,
  RECORDING_HOVER_EMISSIVE_ADD,
  RECORDING_SELECTION_COLOR,
  clearRecordingHighlight,
  clearRecordingHover,
  drawRecordingStructures,
  highlightRecordingStructure,
  hoverRecordingStructure,
  paintRecordingPlan,
} from "./recordingScene.js";

/**
 * TABLO NUMARASI + SEÇİM İŞARETİ (2B plan · 3B gövde).
 *
 * Operatör isteği: "2B planda tespitlere tablo numaralarını yaz ve tablo satırı
 * seçilince plandaki şekil ile 3B gövde işaretlensin; kamera oynamasın,
 * hüküm/ölçüm değişmesin."
 *
 * Ölçülen iddialar:
 *  · Plandaki sayı TABLO numarasıdır (tespit indeksi + 1) — plan kendi sırasını
 *    numaralamaz; sayı verilmezse hiç sayı çizilmez (eski davranış).
 *  · Seçili tespitin şekli kalın `RECORDING_SELECTION_COLOR` konturla işaretlenir;
 *    dolgu/kontur hükmü ve ölçü DEĞİŞMEZ (aynı sayıda şekil çizilir).
 *  · 3B'de seçili gövdenin ÖLÇÜLEN sınır kutusu çerçevelenir; gövde kimliği
 *    `userData.drawn`dır (ikinci konum/ölçü hesabı yok). Yeniden çizimde bayat
 *    çerçeve kalmaz.
 */

const det = (over = {}) => ({
  type: "void",
  x: 0,
  y: -1.2,
  z: 0,
  widthM: 2,
  lengthM: 2.2,
  depth: 1.2,
  depthKnown: true,
  tier: "confirmed",
  confidence: 0.8,
  ...over,
});

/** 2B tuval taklidi: çizilen her kontur/metin KAYDEDİLİR. */
function ctxStub() {
  const texts = [];
  const strokes = [];
  const g = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "left",
    textBaseline: "alphabetic",
    clearRect() {},
    fillRect() {},
    strokeRect(x, y, w, h) {
      strokes.push({ x, y, w, h, color: g.strokeStyle, width: g.lineWidth });
    },
    setLineDash() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    arc() {},
    fillText(text, x, y) {
      texts.push({ text: String(text), font: g.font, color: g.fillStyle, x, y });
    },
    measureText(text) {
      return { width: String(text).length * 5 };
    },
  };
  return { g, texts, strokes };
}

describe("2B plan — tablo numarası", () => {
  it("her şekle TABLO numarası yazılır (plan sırası değil, tespit indeksi)", () => {
    const d0 = det({ x: -3 });
    const d1 = det({ x: 0, type: "metal" });
    const d2 = det({ x: 4 });
    const { g, texts } = ctxStub();
    // Çizim sırası: dolu → aday → en güçlü; TABLO numarası 3 · 1 · 2'dir.
    const out = paintRecordingPlan({ width: 320, height: 200 }, {
      draw: [d2], candidate: [d0], strongest: [d1],
    }, {
      ctx: g,
      numbers: new Map([[d2, 3], [d0, 1], [d1, 2]]),
    });

    expect(out.drawn).toBe(3);
    expect(out.numbers).toBe(3);
    const numbers = texts.filter((t) => t.font === `bold ${PLAN_NUMBER_PX}px sans-serif`);
    expect(numbers.map((t) => t.text).sort()).toEqual(["1", "2", "3"]);
    // Sayı ölçek çubuğu etiketiyle karışmaz (o `10px sans-serif`).
    expect(texts.length).toBeGreaterThan(numbers.length);
  });

  it("sayı haritası verilmezse hiç sayı çizilmez (eski davranış)", () => {
    const { g, texts } = ctxStub();
    const out = paintRecordingPlan({ width: 320, height: 200 }, { draw: [det()] }, { ctx: g });
    expect(out.numbers).toBe(0);
    expect(texts.some((t) => t.font.startsWith("bold"))).toBe(false);
  });

  it("seçili şekil kalın konturla işaretlenir; şekil sayısı/hükmü değişmez", () => {
    const d0 = det({ x: -3 });
    const d1 = det({ x: 1, lengthM: 1.4 });
    const numbers = new Map([[d0, 1], [d1, 2]]);
    const plain = ctxStub();
    const plainOut = paintRecordingPlan({ width: 320, height: 200 }, { draw: [d0, d1] }, {
      ctx: plain.g, numbers,
    });

    const marked = ctxStub();
    const markedOut = paintRecordingPlan({ width: 320, height: 200 }, { draw: [d0, d1] }, {
      ctx: marked.g, numbers, selected: d1,
    });

    // HÜKÜM/ÖLÇÜ DEĞİŞMEZ: aynı şekiller, aynı sayılar.
    expect(markedOut.draw).toBe(plainOut.draw);
    expect(markedOut.drawn).toBe(plainOut.drawn);
    expect(markedOut.numbers).toBe(2);
    // Seçim işareti AYRI konturdur (yeni şekil değil) ve rengi tektir.
    expect(markedOut.highlighted).toBe(2);
    expect(marked.strokes.length).toBe(plain.strokes.length + 1);
    const selection = marked.strokes.find((s) => s.color === "#7dd3fc");
    expect(selection).toBeTruthy();
    expect(selection.width).toBe(2.5);
    // Seçim rengi TEK kaynaktan gelir (3B çerçeveyle aynı).
    expect(`#${RECORDING_SELECTION_COLOR.toString(16).padStart(6, "0")}`).toBe("#7dd3fc");
  });

  it("seçim yoksa `highlighted` boş kalır", () => {
    const { g } = ctxStub();
    const out = paintRecordingPlan({ width: 320, height: 200 }, { draw: [det()] }, {
      ctx: g, numbers: new Map([[det(), 1]]),
    });
    expect(out.highlighted).toBeNull();
  });
});

describe("3B — hover vurgusu", () => {
  /** Gövdenin malzemeleri (kimlik `userData.drawn`; seçim çerçevesiyle aynı). */
  const materialsOf = (scene, detection) => {
    const out = [];
    const structures = scene.getObjectByName("recordingStructures");
    for (const bucket of structures?.children || []) {
      for (const body of bucket.children || []) {
        if (body.userData?.drawn !== detection) continue;
        body.traverse((node) => { if (node.material) out.push(node.material); });
      }
    }
    return out;
  };

  it("hover gövdeyi IŞIMAYLA belirginleştirir; opaklık nakil kanalında kalır", () => {
    const scene = new THREE.Scene();
    const metal = det({ x: 3, z: 1, type: "metal" });
    // ADAY: opaklığı 1'in altında — vurgu artışı ölçülebilir.
    drawRecordingStructures({ draw: [], candidate: [metal] }, { scene });
    const mats = materialsOf(scene, metal);
    expect(mats.length).toBeGreaterThan(0);
    const before = mats.map((m) => ({ opacity: m.opacity, emissive: m.emissiveIntensity }));

    const out = hoverRecordingStructure(metal, { scene });
    expect(out.hovered).toBe(true);
    expect(out.parts).toBeGreaterThan(0);
    mats.forEach((m, i) => {
      // OPAKLIK DEĞİŞMEZ: onu nakil (reveal) efekti yönetir (`applyRevealProgress`).
      expect(m.opacity).toBeCloseTo(before[i].opacity, 6);
      // Kesik kenar malzemesinde `emissiveIntensity` YOKTUR: dokunulmaz.
      if (Number.isFinite(before[i].emissive)) {
        expect(m.emissiveIntensity).toBeCloseTo(before[i].emissive + RECORDING_HOVER_EMISSIVE_ADD, 6);
      } else {
        expect(m.emissiveIntensity).toBeUndefined();
      }
    });

    expect(clearRecordingHover({ scene })).toBeGreaterThan(0);
    mats.forEach((m, i) => {
      expect(m.opacity).toBeCloseTo(before[i].opacity, 6);
      if (Number.isFinite(before[i].emissive)) expect(m.emissiveIntensity).toBeCloseTo(before[i].emissive, 6);
      expect(m.userData.recordingHoverBase).toBeUndefined();
    });
  });

  it("hover başka gövdeye geçince önceki vurgu KALMAZ", () => {
    const scene = new THREE.Scene();
    const left = det({ x: -3, z: 0 });
    const right = det({ x: 3, z: 1, type: "metal" });
    drawRecordingStructures({ draw: [left], candidate: [right] }, { scene });
    const leftMats = materialsOf(scene, left);
    const base = leftMats.map((m) => m.opacity);
    hoverRecordingStructure(left, { scene });
    hoverRecordingStructure(right, { scene });
    leftMats.forEach((m, i) => expect(m.opacity).toBeCloseTo(base[i], 6));
    expect(clearRecordingHover({ scene })).toBeGreaterThan(0);
  });

  it("seçim çerçevesine dokunmaz; sahnede yoksa sessiz döner", () => {
    const scene = new THREE.Scene();
    const metal = det({ x: 3, z: 1, type: "metal" });
    drawRecordingStructures({ draw: [], candidate: [metal] }, { scene });
    highlightRecordingStructure(metal, { scene });
    hoverRecordingStructure(metal, { scene });
    expect(scene.getObjectByName(RECORDING_HIGHLIGHT_NAME)).toBeTruthy();
    expect(hoverRecordingStructure(null, { scene }).reason).toBe("hover yok");
    expect(hoverRecordingStructure(det({ x: 99 }), { scene })).toEqual({
      hovered: false, parts: 0, reason: "gövde bulunamadı",
    });
    expect(hoverRecordingStructure(metal, { scene: null }).reason).toBe("gövde çizili değil");
  });
});

describe("3B — seçili gövdenin işareti", () => {
  const sceneWith = () => {
    const scene = new THREE.Scene();
    const left = det({ x: -3, z: 0 });
    const right = det({ x: 3, z: 1, type: "metal" });
    drawRecordingStructures({ draw: [left], candidate: [right] }, { scene });
    return { scene, left, right };
  };

  it("seçili tespitin gövdesi ölçülen kutusuyla çerçevelenir", () => {
    const { scene, right } = sceneWith();
    const out = highlightRecordingStructure(right, { scene });
    expect(out.marked).toBe(true);
    expect(out.parts).toBeGreaterThan(0);
    const frame = scene.getObjectByName(RECORDING_HIGHLIGHT_NAME);
    expect(frame).toBeTruthy();
    expect(frame.userData.recordingHighlight).toBe(true);
    expect(frame.material.color.getHex()).toBe(RECORDING_SELECTION_COLOR);
    // Gövde sahne koordinatında çizilir: çerçeve onun üstüne oturur.
    expect(Math.abs(frame.position.x - 3)).toBeLessThan(1.5);
    // Kamera yok: bu yol sahneye kamera eklemez (uçuş çağrısı da yok).
    expect(scene.getObjectByProperty("isCamera", true)).toBeUndefined();
  });

  it("seçim başka gövdeye geçince eski çerçeve KALMAZ", () => {
    const { scene, left, right } = sceneWith();
    highlightRecordingStructure(right, { scene });
    highlightRecordingStructure(left, { scene });
    const frames = [];
    scene.traverse((node) => {
      if (node.name === RECORDING_HIGHLIGHT_NAME) frames.push(node);
    });
    expect(frames).toHaveLength(1);
    expect(Math.abs(frames[0].position.x - (-3))).toBeLessThan(1.5);
  });

  it("yeniden çizimde bayat çerçeve kaldırılır (seçim panelde korunur)", () => {
    const { scene, right } = sceneWith();
    highlightRecordingStructure(right, { scene });
    expect(scene.getObjectByName(RECORDING_HIGHLIGHT_NAME)).toBeTruthy();
    drawRecordingStructures({ draw: [right] }, { scene });
    expect(scene.getObjectByName(RECORDING_HIGHLIGHT_NAME)).toBeFalsy();
  });

  it("sahne dışı tespit işaretlenmez; seçim yoksa/kaldırınca sessiz döner", () => {
    const { scene } = sceneWith();
    const missing = highlightRecordingStructure(det({ x: 99 }), { scene });
    expect(missing.marked).toBe(false);
    expect(missing.reason).toBe("gövde bulunamadı");
    expect(highlightRecordingStructure(null, { scene }).reason).toBe("seçim yok");
    highlightRecordingStructure(det({ x: 99 }), { scene });
    expect(clearRecordingHighlight({ scene })).toBe(false);
    highlightRecordingStructure(scene.getObjectByName("recordingStructures")?.children?.[0]?.children?.[0]?.userData?.drawn, { scene });
    expect(clearRecordingHighlight({ scene })).toBe(true);
    expect(highlightRecordingStructure(det(), { scene: null }).reason).toBe("sahne yok");
  });
});
