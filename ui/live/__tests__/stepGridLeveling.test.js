/**
 * stepGridLeveling.test.js — canlı sıra ızgarasında kırılma seviyelemesi (0.4.902).
 *
 * Kilitlenen sözleşmeler:
 *  - kaşık deseni (sıçrama + kalıcı taban kayması) canlı haritada da geri alınır;
 *  - `breakLeveling:false` eski değerleri bit-bit verir (A/B);
 *  - dönme satırları (jiroskop büyük) seviye ölçümüne girmez ama ofseti alır;
 *  - pusula okuyucusu TEK kaynaktan (`compassHeadingOf`), kayıt ve canlı yol aynı.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { stepGridPoints } from "../stepGrid.js";
import { compassHeadingOf } from "../breakLeveling.js";

function noise(i) {
  return ((i * 7919) % 61) - 30;
}

/** Satır: [|B|, gx, gy, gz, hx, hy, hz]. */
function rows(count, levelAt, { extra = () => 0, gyro = () => 0, metal = () => false } = {}) {
  return Array.from({ length: count }, (_, r) => [
    5000 + levelAt(r) + noise(r) + extra(r),
    gyro(r), 1, 1,
    metal(r) ? 400 : 200, 0, 0,
  ]);
}

const opts = {
  signalOf: (row) => row[0],
  vectorOf: (row) => [row[1], row[2], row[3]],
  headingOf: (row) => [row[4], row[5], row[6]],
  valueIndex: -1,
};

describe("stepGrid — kırılma seviyelemesi canlı haritada", () => {
  it("kaşık deseni: sıçrama sonrası +200 kayma geri alınır, A/B eski değeri verir", () => {
    const list = rows(700, (r) => (r > 320 ? 200 : 0), {
      extra: (r) => (r >= 300 && r <= 320 ? (r % 2 ? -1500 : 500) : 0),
    });
    const on = stepGridPoints({ rows: list, ...opts });
    const off = stepGridPoints({ rows: list, ...opts, breakLeveling: false });
    expect(on.ok).toBe(true);
    expect(on.breaksLeveled).toBe(1);
    expect(on.note).toContain("taban kırılması seviyelendi");
    expect(off.breaksLeveled).toBe(null);
    const lateOn = on.points.slice(500).map((p) => p.magnetic);
    const lateOff = off.points.slice(500).map((p) => p.magnetic);
    const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    expect(Math.abs(mean(lateOff) - mean(lateOn) - 200)).toBeLessThan(30);
    // Kırılmadan önce dokunulmaz.
    expect(on.points.slice(0, 200).map((p) => p.magnetic)).toEqual(off.points.slice(0, 200).map((p) => p.magnetic));
  });

  it("dönüş: jiroskop büyük satırlar ölçüme girmez, sonraki yön ofseti seviyelenir", () => {
    const list = rows(700, (r) => (r > 360 ? -1100 : 0), {
      gyro: (r) => (r >= 340 && r <= 360 ? 3000 : 2),
    });
    const on = stepGridPoints({ rows: list, ...opts });
    expect(on.breaksLeveled).toBe(1);
    const late = on.points.slice(450).map((p) => p.magnetic);
    const avg = late.reduce((s, v) => s + v, 0) / late.length;
    expect(Math.abs(avg - 5000)).toBeLessThan(40);
  });

  it("geri dönen yerel anomali (gerçek hedef) silinmez", () => {
    const list = rows(700, () => 0, { extra: (r) => (r >= 300 && r < 330 ? -900 : 0) });
    const on = stepGridPoints({ rows: list, ...opts });
    const off = stepGridPoints({ rows: list, ...opts, breakLeveling: false });
    expect(on.breaksLeveled).toBe(0);
    expect(on.points.map((p) => p.magnetic)).toEqual(off.points.map((p) => p.magnetic));
  });

  it("pusula okuyucusu rol eşlemesinden ya da #7–#9'dan; eksikse null", () => {
    const cols = ["#1", "#2", "#3", "#4", "#5", "#6", "#7", "#8", "#9", "#10"];
    const read = compassHeadingOf(cols, null);
    expect(read([0, 0, 0, 0, 0, 0, 7, 8, 9, 10])).toEqual([7, 8, 9]);
    const mapped = compassHeadingOf(["a", "b", "c"], { heading_x: "c", heading_y: "b", heading_z: "a" });
    expect(mapped([1, 2, 3])).toEqual([3, 2, 1]);
    expect(compassHeadingOf(["#7", "#8"], null)).toBe(null);
  });

  it("canlı ve kayıt yolu pusulayı aynı yardımcıdan okur", () => {
    const root = path.resolve(__dirname, "..", "..");
    const device = fs.readFileSync(path.join(root, "ui", "deviceLink.js"), "utf8");
    const stream = fs.readFileSync(path.join(root, "live", "liveStream.js"), "utf8");
    expect(device).toContain("headingOf: compassHeadingOf(columns, roles)");
    expect(stream).toContain("compassHeadingOf(columns, roles)");
    expect(stream).not.toContain('["heading_x", "heading_y", "heading_z"]');
  });
});
