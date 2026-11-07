import { beforeEach, describe, expect, it } from "vitest";
import { state } from "../../app/state.js";
import { clearHistory, undo } from "../../ui/undoRedo.js";
import {
  VOID_RESET_NOTE,
  VOID_SLICE_IDS,
  VOID_SLICE_SIZE,
  bindVoidSliceCard,
  drawVoidSlice,
  getVoidSliceModel,
  getVoidStrokes,
  refreshVoidSlice,
  renderVoidSlice,
  resetVoidSlice,
  setVoidBrushRadius,
  setVoidStrokes,
  voidSliceUnitScale,
} from "../voidSliceView.js";
import { VOID_UNDO_LABEL, buildVoidSlice, cellIndexAtFraction } from "../voidSlices.js";

/**
 * Boşluk dilimi KARTI: tuval çizimi, fırça etkileşimi, geri al kaydı ve
 * oturum geri yükleme. Karar/geometri `voidSlices`te; burada yalnız bağlama.
 */

function fakeCtx() {
  return {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    fills: [],
    strokes: [],
    clears: 0,
    clearRect() { this.clears += 1; },
    fillRect(x, y, w, h) { this.fills.push({ style: this.fillStyle, x, y, w, h }); },
    strokeRect(x, y, w, h) { this.strokes.push({ style: this.strokeStyle, x, y, w, h }); },
  };
}

function fakeNode(id) {
  const listeners = {};
  return {
    id,
    value: "",
    textContent: "",
    width: 0,
    height: 0,
    style: {},
    listeners,
    addEventListener(type, fn) {
      (listeners[type] ||= []).push(fn);
    },
    fire(type, ev = {}) {
      for (const fn of listeners[type] || []) {
        fn({ preventDefault() {}, pointerId: 1, ...ev });
      }
    },
  };
}

function fakeHost({ slice = "0", sliceCount = "8", brush = "2" } = {}) {
  const nodes = new Map();
  const ctx = fakeCtx();
  const canvas = fakeNode(VOID_SLICE_IDS.canvas);
  canvas.getContext = () => ctx;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: VOID_SLICE_SIZE, height: VOID_SLICE_SIZE });
  canvas.setPointerCapture = () => {};
  nodes.set(VOID_SLICE_IDS.canvas, canvas);
  nodes.set(VOID_SLICE_IDS.wrap, fakeNode(VOID_SLICE_IDS.wrap));
  nodes.set(VOID_SLICE_IDS.title, fakeNode(VOID_SLICE_IDS.title));
  nodes.set(VOID_SLICE_IDS.note, fakeNode(VOID_SLICE_IDS.note));
  nodes.set(VOID_SLICE_IDS.stat, fakeNode(VOID_SLICE_IDS.stat));
  nodes.set(VOID_SLICE_IDS.clear, fakeNode(VOID_SLICE_IDS.clear));
  const brushNode = fakeNode(VOID_SLICE_IDS.brush);
  brushNode.value = brush;
  nodes.set(VOID_SLICE_IDS.brush, brushNode);
  nodes.set(VOID_SLICE_IDS.brushLabel, fakeNode(VOID_SLICE_IDS.brushLabel));
  const slider = fakeNode(VOID_SLICE_IDS.sliceSlider);
  slider.value = slice;
  nodes.set(VOID_SLICE_IDS.sliceSlider, slider);
  const count = fakeNode(VOID_SLICE_IDS.sliceCount);
  count.value = sliceCount;
  nodes.set(VOID_SLICE_IDS.sliceCount, count);
  return {
    nodes,
    ctx,
    get: (id) => nodes.get(id) || null,
    slider,
    count,
    brush: brushNode,
    canvas,
  };
}

/** Derinlik dilimlerine yayılmış, x–z planı dolu küçük bir tarama. */
function scanPoints(passes = 6, perPass = 6) {
  const points = [];
  for (let pass = 0; pass < passes; pass += 1) {
    for (let i = 0; i < perPass; i += 1) {
      points.push({
        x: -20 + i * 2,
        y: -1 - pass * 2,
        z: -20 + pass * 2,
        magnetic: 5 + i + pass,
      });
    }
  }
  return points;
}

function pointerAtCell(model, index) {
  const gx = index % model.gridSize;
  const gy = Math.floor(index / model.gridSize);
  return {
    clientX: ((gx + 0.5) / model.gridSize) * VOID_SLICE_SIZE,
    clientY: ((gy + 0.5) / model.gridSize) * VOID_SLICE_SIZE,
  };
}

function drag(host, model, path) {
  const [first, ...rest] = path.map((idx) => pointerAtCell(model, idx));
  host.canvas.fire("pointerdown", first);
  for (const p of rest) host.canvas.fire("pointermove", p);
  host.canvas.fire("pointerup", rest[rest.length - 1] || first);
}

let host;

beforeEach(() => {
  clearHistory();
  state.csvData = { points: scanPoints(), unit: null };
  host = fakeHost();
  bindVoidSliceCard(host);
  resetVoidSlice();
  refreshVoidSlice();
});

describe("boşluk dilimi — tuval", () => {
  it("delik hücre BOYANMAZ; çizilen hücre sayısı modelin dolgusuyla aynı", () => {
    const model = getVoidSliceModel();
    expect(model).not.toBeNull();
    host.ctx.fills.length = 0;
    renderVoidSlice();
    const heat = host.ctx.fills.filter((f) => f.style.startsWith("rgb("));
    expect(heat.length).toBe(model.filledCells);
    expect(model.filledCells).toBeLessThan(model.cellCount);
    expect(host.ctx.clears).toBeGreaterThan(0);
  });

  it("yatay plan x–z: modelin eksenleri CSV'nin x ve z aralığıdır", () => {
    const model = getVoidSliceModel();
    const raw = scanPoints();
    expect(model.xMin).toBe(Math.min(...raw.map((p) => p.x)));
    expect(model.zMax).toBe(Math.max(...raw.map((p) => p.z)));
    expect(model.unitScaleM).toBeNull();
  });

  it("çizim model null iken yalnız arka planı boyar (uydurma hücre yok)", () => {
    const stats = drawVoidSlice(fakeCtx(), null, [], {});
    expect(stats).toEqual({ drawnCells: 0, marks: 0, markCells: 0 });
  });
});

describe("boşluk dilimi — fırça ve geri al", () => {
  it("tek sürükleme TEK işaret ve TEK geri al adımı üretir", () => {
    const model = getVoidSliceModel();
    drag(host, model, [100, 101, 102]);

    const strokes = getVoidStrokes();
    expect(strokes.length).toBe(1);
    expect(strokes[0].slice).toBe(0);
    expect(strokes[0].cellCount).toBeGreaterThan(0);
    expect(host.get(VOID_SLICE_IDS.stat).textContent).toContain("1 işaret");

    const entry = undo();
    expect(entry.label).toBe(VOID_UNDO_LABEL);
    expect(entry.data.prev).toEqual([]);
    expect(entry.data.next.length).toBe(1);
  });

  it("geri al ve ileri al tam listeyi geri yükler (delta yok)", () => {
    const model = getVoidSliceModel();
    drag(host, model, [100]);
    drag(host, model, [200]);
    expect(getVoidStrokes().length).toBe(2);

    const first = undo();
    expect(first.data.prev.length).toBe(1);
    setVoidStrokes(first.data.prev);
    expect(getVoidStrokes().length).toBe(1);
    setVoidStrokes(first.data.next);
    expect(getVoidStrokes().length).toBe(2);
  });

  it("fırça yarıçapı büyüyünce aynı vuruş daha çok hücre işaretler", () => {
    const model = getVoidSliceModel();
    setVoidBrushRadius(1);
    drag(host, model, [120]);
    const small = getVoidStrokes()[0].cellCount;

    setVoidStrokes([]);
    setVoidBrushRadius(4);
    drag(host, model, [120]);
    const big = getVoidStrokes()[0].cellCount;
    expect(big).toBeGreaterThan(small);
  });

  it("tuval dışına basmak işaret üretmez", () => {
    host.canvas.fire("pointerdown", { clientX: -5, clientY: 40 });
    host.canvas.fire("pointerup", { clientX: -5, clientY: 40 });
    expect(getVoidStrokes()).toEqual([]);
  });

  it("işaret yalnız kendi diliminde çizilir", () => {
    const model = getVoidSliceModel();
    drag(host, model, [100]);
    expect(renderVoidSlice().markCells).toBe(getVoidStrokes()[0].cellCount);

    host.slider.value = "4";
    refreshVoidSlice();
    expect(renderVoidSlice().markCells).toBe(0);
    expect(getVoidSliceModel().slice).toBe(4);
    expect(getVoidStrokes().length).toBe(1);
  });

  it("Temizle yalnız bu dilimin işaretlerini siler ve geri alınabilir", () => {
    const model = getVoidSliceModel();
    drag(host, model, [100]);

    host.slider.value = "4";
    refreshVoidSlice();
    drag(host, getVoidSliceModel(), [50]);
    expect(getVoidStrokes().length).toBe(2);

    host.get(VOID_SLICE_IDS.clear).fire("click");
    const left = getVoidStrokes();
    expect(left.length).toBe(1);
    expect(left[0].slice).toBe(0);

    const entry = undo();
    expect(entry.label).toBe(VOID_UNDO_LABEL);
    expect(entry.data.prev.length).toBe(2);
    expect(entry.data.next.length).toBe(1);
  });
});

describe("boşluk dilimi — kayıt ve birim", () => {
  it("oturumdan gelen işaretler geri yüklenir, bozuk kayıt düşer", () => {
    setVoidStrokes([
      { gridSize: 48, cells: [0, 1, 2], slice: 0, areaM2: null },
      { gridSize: 48, cells: [] },
    ]);
    expect(getVoidStrokes().length).toBe(1);
    expect(getVoidStrokes()[0].areaM2).toBeNull();
    expect(renderVoidSlice().markCells).toBe(3);
    expect(host.get(VOID_SLICE_IDS.stat).textContent).toContain("3 hücre işaretli · birim yok");
  });

  it("yeni veri temizliği işaretleri, planı ve tuvalleri birlikte kaldırır", () => {
    drag(host, getVoidSliceModel(), [100]);
    resetVoidSlice();
    expect(getVoidStrokes()).toEqual([]);
    expect(getVoidSliceModel()).toBeNull();
    expect(host.get(VOID_SLICE_IDS.wrap).style.display).toBe("none");
    expect(host.get(VOID_SLICE_IDS.note).textContent).toBe(VOID_RESET_NOTE);
  });

  it("metre kanıtı varsa işaret alanı m² yazılır, yoksa hücre", () => {
    expect(voidSliceUnitScale({ points: [], unit: null })).toBeNull();
    expect(voidSliceUnitScale({ points: [], unit: "m" })).toBe(1);
    expect(voidSliceUnitScale({ points: [], unit: "cm" })).toBeCloseTo(0.01, 9);

    state.csvData = { points: scanPoints(), unit: "m" };
    refreshVoidSlice();
    drag(host, getVoidSliceModel(), [100]);
    expect(getVoidStrokes()[0].areaM2).toBeGreaterThan(0);
    expect(host.get(VOID_SLICE_IDS.stat).textContent).toContain("m² işaretli");
  });

  it("boş dilimde tuval gizlenir ve gerekçe yazılır (boşluk iddiası yok)", () => {
    host.slider.value = "3";
    refreshVoidSlice();
    // 6 geçişli tarama 8 dilime bölünür; 3. dilim dolu olabilir → kesin boş dilim için
    // noktası olmayan bir bandı seç: tek geçişli veride 2. dilim boştur.
    state.csvData = { points: scanPoints(1, 4), unit: null };
    host.slider.value = "4";
    const model = refreshVoidSlice();
    expect(model).toBeNull();
    expect(host.get(VOID_SLICE_IDS.wrap).style.display).toBe("none");
    expect(host.get(VOID_SLICE_IDS.note).textContent).toContain("nokta yok");
  });
});

describe("boşluk dilimi — model ile kart aynı kaynaktan", () => {
  it("kartın modeli ile doğrudan kurulan model aynı ızgarayı verir", () => {
    const kart = getVoidSliceModel();
    const direct = buildVoidSlice(state.csvData.points, { slice: 0, sliceCount: 8, gridSize: 48 });
    expect(kart.filledCells).toBe(direct.filledCells);
    expect(kart.pointCount).toBe(direct.pointCount);
    expect(cellIndexAtFraction(kart, 0.5, 0.5)).toBe(cellIndexAtFraction(direct, 0.5, 0.5));
  });
});
