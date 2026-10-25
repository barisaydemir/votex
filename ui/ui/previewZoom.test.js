import { describe, expect, it } from "vitest";
import { clampScale, zoomAtPoint, clampPan, resetTransform } from "./previewZoom.js";

describe("previewZoom saf matematiği", () => {
  it("clampScale 1–6 aralığını korur", () => {
    expect(clampScale(1)).toBe(1);
    expect(clampScale(6)).toBe(6);
    expect(clampScale(0.2)).toBe(1);
    expect(clampScale(99)).toBe(6);
    expect(clampScale(NaN)).toBe(1);
  });

  it("zoomAtPoint imleç altındaki noktayı ekranda sabit tutar", () => {
    const cases = [
      { s: 1, t: { tx: 0, ty: 0 }, p: { x: 120, y: 60 }, next: 1.25 },
      { s: 2, t: { tx: -40, ty: 15 }, p: { x: 300, y: 90 }, next: 4 },
      { s: 4, t: { tx: -300, ty: -120 }, p: { x: 55, y: 12 }, next: 1 },
    ];
    for (const c of cases) {
      const before = { x: (c.p.x - c.t.tx) / c.s, y: (c.p.y - c.t.ty) / c.s };
      const out = zoomAtPoint(c.s, c.t.tx, c.t.ty, c.p.x, c.p.y, c.next);
      expect(out.scale).toBe(c.next);
      expect((c.p.x - out.tx) / out.scale).toBeCloseTo(before.x, 9);
      expect((c.p.y - out.ty) / out.scale).toBeCloseTo(before.y, 9);
    }
  });

  it("clampPan scale=1'de kimliği (0,0)'a zorlar", () => {
    expect(clampPan(50, -30, 1, { x: 0, y: 0, w: 400, h: 200 }, 400, 200)).toEqual({ tx: 0, ty: 0 });
  });

  it("clampPan görüntünün en az bir şeridini görünür tutar", () => {
    const view = { w: 400, h: 200 };
    const box = { x: 0, y: 0, w: view.w, h: view.h };
    const scale = 2;
    // Çok sola kaçırılmış çeviri sağ kenarı görünür alanda tutar
    const c1 = clampPan(-5000, 0, scale, box, view.w, view.h, 48);
    expect(c1.tx + scale * (box.x + box.w)).toBeGreaterThanOrEqual(48);
    // Çok sağa kaçırılmış çeviri sol kenarı görünür alanda tutar
    const c2 = clampPan(5000, 0, scale, box, view.w, view.h, 48);
    expect(c2.tx + scale * box.x).toBeLessThanOrEqual(view.w - 48);
    // Dikey aynı kurala uyar
    const c3 = clampPan(0, 9999, scale, box, view.w, view.h, 48);
    expect(c3.ty + scale * box.y).toBeLessThanOrEqual(view.h - 48);
  });

  it("resetTransform kimlik döndürür", () => {
    expect(resetTransform()).toEqual({ scale: 1, tx: 0, ty: 0 });
  });
});
