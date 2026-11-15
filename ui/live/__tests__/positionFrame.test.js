import { describe, expect, it } from "vitest";
import { positionTrackFrame } from "../positionFrame.js";
import { stepGridPoints } from "../stepGrid.js";

describe("positionTrackFrame", () => {
  it("alanı izin ÖLÇÜLEN yayılımından kurar (örnek sayısından değil)", () => {
    const frame = positionTrackFrame({
      ok: true,
      points: [
        { x: 0, y: 0 },
        { x: 10.72, y: 1.87 },
      ],
    });
    expect(frame).not.toBeNull();
    // 10,72 + 0,10 kenar payı; 1,87 + 0,10.
    expect(frame.widthM).toBeCloseTo(10.82, 6);
    expect(frame.lengthM).toBeCloseTo(1.97, 6);
  });

  it("iz yoksa çerçeve uydurmaz", () => {
    expect(positionTrackFrame(null)).toBeNull();
    expect(positionTrackFrame({ ok: false, points: [{ x: 1, y: 2 }] })).toBeNull();
    // Çıpa çözümü adım izi taşımaz: tek mutlak nokta alan tanımlamaz.
    expect(positionTrackFrame({ ok: true, points: [] })).toBeNull();
    expect(positionTrackFrame({ ok: true, points: [{ x: 1, y: 2 }] })).toBeNull();
  });

  it("ok henüz false olsa da iz noktaları varsa alanı kurar (ilk satırlar)", () => {
    const frame = positionTrackFrame({
      ok: false,
      points: [{ x: 0, y: 0 }, { x: 3, y: 1 }],
    });
    expect(frame).toMatchObject({ widthM: 3.1, lengthM: 1.1 });
  });

  it("sıra ızgarası iz çerçevesine sığar, 100 m'lik kare üretmez", () => {
    const rows = Array.from({ length: 100 }, (_, i) => [i + 1, (i % 9) + 1]);
    const grid = stepGridPoints({
      rows,
      frame: { widthM: 10.82, lengthM: 1.97 },
      frameSource: "position",
    });
    expect(grid.ok).toBe(true);
    const xs = grid.points.map((p) => p.x);
    const ys = grid.points.map((p) => p.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(10.82);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(1.97);
    expect(grid.note).toContain("KONUM İZİNDEN");
    expect(grid.note).not.toContain("OPERATÖR METRAJINDAN");
  });
});
