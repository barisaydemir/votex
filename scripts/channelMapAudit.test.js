import { describe, expect, it } from "vitest";
import { auditWindows, reportMarkdown } from "./channelMapAudit.mjs";

/** 12 kanallı satır: ivme (≈1 g), jiroskop 0, pusula ≈ 240, prob, 0, lidar adayı. */
function row({ gyro = 0, probe = 100, ch12 = 30, tilt = 0, noise = 0 } = {}) {
  return [
    -40 + noise, 1030 - tilt + noise, 20 + tilt + noise,
    gyro + noise, gyro + noise, gyro + noise,
    -90 + noise, -200 + noise, -80 + noise,
    probe + noise, 0, ch12 + noise,
  ];
}
const rows = (n, opts) => Array.from({ length: n }, (_, i) => row({ ...opts, noise: (i % 3) - 1 }));

describe("channelMapAudit — kimlik pencerelerinden kanal haritası", () => {
  it("cihaz kıpırdamadan mıknatıs adımını TEMİZ sayar ve tepkiyi #10'a yazar", () => {
    const audit = auditWindows({
      names: Array.from({ length: 12 }, (_, i) => `#${i + 1}`),
      steps: {
        stance: rows(40),
        magnet_y: [...rows(10), ...rows(10, { probe: 13_000 }), ...rows(10)],
        rotate: rows(30, { gyro: 400, tilt: 600 }),
      },
    });
    expect(audit.ok).toBe(true);
    expect(audit.accel).toBeGreaterThan(1000);
    expect(audit.accel).toBeLessThan(1060);
    expect(audit.clean.map((c) => c.step)).toEqual(["magnet_y"]);
    expect(audit.clean[0].probe.delta).toBeGreaterThan(12_000);
    expect(audit.clean[0].gyroMaxZ).toBeLessThan(10);
  });

  it("cihaz dönerken yapılan mıknatıs adımı temiz sayılmaz", () => {
    const audit = auditWindows({
      names: Array.from({ length: 12 }, (_, i) => `#${i + 1}`),
      steps: { stance: rows(40), magnet_x: rows(30, { gyro: 300, probe: 9000 }) },
    });
    expect(audit.clean).toEqual([]);
    expect(reportMarkdown([{ file: "a.json", audit }], "x")).toContain("temiz mıknatıs adımı yok");
  });

  it("duruş penceresi yoksa ölçüm uydurmaz", () => {
    const audit = auditWindows({ names: ["#1"], steps: {} });
    expect(audit.ok).toBe(false);
  });
});
