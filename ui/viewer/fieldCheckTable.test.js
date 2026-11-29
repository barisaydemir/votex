import { describe, it, expect } from "vitest";
import { buildFieldCheckTable } from "./fieldCheckTable.js";

describe("buildFieldCheckTable", () => {
  it("5 m x 5 m sahada beklenen köşegen √50 ve ilk köşegen 7.07 m", () => {
    const t = buildFieldCheckTable({ width: 5, length: 5, diagonals: [7.07] });
    expect(t.expectedDiagonal).toBeCloseTo(Math.SQRT2 * 5, 9);
    expect(t.rows[0].status).toBe("ölçüldü");
    expect(t.rows[0].measured).toBe(7.07);
    expect(t.rows[0].deviation).toBeCloseTo(7.07 - 7.0710678, 6);
  });

  it("ikinci köşegen verilmezse bekliyor olarak kalır", () => {
    const t = buildFieldCheckTable({ width: 5, length: 5, diagonals: [7.07] });
    expect(t.rows[1]).toEqual({ label: "Köşegen 2", measured: null, deviation: null, status: "bekliyor" });
  });

  it("geçersiz boyutu reddeder", () => {
    expect(() => buildFieldCheckTable({ width: 0, length: 5 })).toThrow();
  });
});
