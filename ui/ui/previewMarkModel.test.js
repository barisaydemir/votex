import { beforeAll, describe, expect, it } from "vitest";
import { initI18n, setLocale } from "../i18n/index.js";
import { buildMarkList, filterStructures, hitTestMark, markLabel } from "./previewMarkModel.js";

beforeAll(async () => { await initI18n(); });

/** Kart listesiyle birebir aynı filtre/numara sözleşmesi. */
const surface = {
  structures: {
    chambers: [
      { kind: "room", cx: 0.1, cy: 0.1, confidence: 0.9 },
      // Çizim eşiğinin altında → hem kartta hem haritada görünmez
      { kind: "room", cx: 0.2, cy: 0.2, confidence: 0.1 },
      // cavity: filtrede kalır ama numara/halka almaz (indeks kaydırır)
      { kind: "cavity", cx: 0.3, cy: 0.3, confidence: 0.9 },
      { kind: "tomb", cx: 0.4, cy: 0.4, confidence: 0.8, topFromSurfaceM: 12.4 },
    ],
    tunnels: [
      { x0: 0.1, y0: 0.5, x1: 0.3, y1: 0.6, confidence: 0.9 },
      { x0: 0.6, y0: 0.6, x1: 0.7, y1: 0.7, confidence: 0.2 },
    ],
    metals: [
      { cx: 0.5, cy: 0.5, depthFromSurfaceM: 7 },
      { cx: 0.8, cy: 0.2 },
    ],
  },
};
const opts = { displayConfidencePercent: 50, symmetryPercent: 0 };

describe("previewMarkModel — filtre, focusId ve numara", () => {
  it("çizim eşiğini uygular ve filtre indeksini korur", () => {
    const f = filterStructures(surface, opts);
    expect(f.chambers.map(({ i }) => i)).toEqual([0, 2, 3]);
    expect(f.tunnels.map(({ i }) => i)).toEqual([0]);
    expect(f.metals.map(({ i }) => i)).toEqual([0, 1]);
  });

  it("cavity harita işaretine dönüşmez ama focusId indeksini kaydırır", () => {
    const marks = buildMarkList(surface, opts);
    expect(marks.map((m) => m.focusId)).toEqual([
      "chamber-0", "chamber-3", "tunnel-0", "metal-0", "metal-1",
    ]);
    expect(marks.map((m) => m.num)).toEqual([1, 2, 3, 4, 5]);
    // 0.2'deki düşük güvenli oda üretilmez
    expect(marks.some((m) => m.focusId === "chamber-1")).toBe(false);
  });

  it("tünel işareti segment taşır ve orta noktada durur", () => {
    const t = buildMarkList(surface, opts).find((m) => m.kind === "tunnel");
    expect(t.seg).toEqual([0.1, 0.5, 0.3, 0.6]);
    expect(t.x).toBeCloseTo(0.2, 9);
    expect(t.y).toBeCloseTo(0.55, 9);
  });

  it("derinlik alanlarını okur (top/crown/depthFromSurfaceM)", () => {
    const marks = buildMarkList(surface, opts);
    expect(marks.find((m) => m.focusId === "chamber-3").depth).toBeCloseTo(12.4, 6);
    expect(marks.find((m) => m.focusId === "metal-0").depth).toBe(7);
    expect(marks.find((m) => m.focusId === "metal-1").depth).toBe(0);
  });

  it("simetri filtresi de structureList gibi devreye girer", () => {
    const sym = {
      structures: {
        chambers: [
          { kind: "room", cx: 0.1, cy: 0.1, confidence: 0.9, geometry: { symmetryIndex: 0.9 } },
          { kind: "room", cx: 0.2, cy: 0.2, confidence: 0.9, geometry: { symmetryIndex: 0.2 } },
        ],
      },
    };
    const marks = buildMarkList(sym, { displayConfidencePercent: 50, symmetryPercent: 50 });
    expect(marks.map((m) => m.focusId)).toEqual(["chamber-0"]);
  });
});

describe("previewMarkModel — etiketler", () => {
  it("TR: Oda/Mezar/Tünel/Metal adları ve derinlik eki", () => {
    const marks = buildMarkList(surface, opts);
    expect(markLabel(marks.find((m) => m.focusId === "chamber-0"))).toBe("Oda 1");
    expect(markLabel(marks.find((m) => m.focusId === "chamber-3"))).toBe("Mezar 2 · 12 m");
    expect(markLabel(marks.find((m) => m.focusId === "tunnel-0"))).toBe("Tünel 3");
    expect(markLabel(marks.find((m) => m.focusId === "metal-0"))).toBe("Metal 4 · 7 m");
    expect(markLabel(marks.find((m) => m.focusId === "metal-1"))).toBe("Metal 5");
  });

  it("EN: etiketler çevrilir", async () => {
    await setLocale("en", { persist: false, silent: true });
    const marks = buildMarkList(surface, opts);
    expect(markLabel(marks.find((m) => m.focusId === "chamber-0"))).toBe("Room 1");
    expect(markLabel(marks.find((m) => m.focusId === "tunnel-0"))).toBe("Tunnel 3");
    await setLocale("tr", { persist: false, silent: true });
  });
});

describe("previewMarkModel — tıklama ile odak (hit-test)", () => {
  const marks = buildMarkList(surface, opts);

  it("halka içindeki noktayı bulur", () => {
    expect(hitTestMark(marks, 0.1, 0.1, 0.05, 1)?.focusId).toBe("chamber-0");
    expect(hitTestMark(marks, 0.5, 0.5, 0.05, 1)?.focusId).toBe("metal-0");
  });

  it("eşiğin dışındaki nokta için null döndürür", () => {
    expect(hitTestMark(marks, 0.9, 0.9, 0.02, 1)).toBeNull();
  });

  it("tünelde herhangi bir noktadan (segment boyunca) vurur", () => {
    // Çizgi üzerinde ikinci nokta: (0.1,0.5)→(0.3,0.6)
    expect(hitTestMark(marks, 0.2, 0.57, 0.05, 1)?.focusId).toBe("tunnel-0");
    expect(hitTestMark(marks, 0.105, 0.503, 0.05, 1)?.focusId).toBe("tunnel-0");
  });

  it("en yakını seçer; tolerans dışı en yakın bile null'dır", () => {
    const near = hitTestMark(marks, 0.41, 0.41, 0.08, 1);
    expect(near?.focusId).toBe("chamber-3");
    expect(hitTestMark(marks, 0.45, 0.45, 0.01, 1)).toBeNull();
    expect(hitTestMark(marks, NaN, 0.4, 0.05, 1)).toBeNull();
  });
});
