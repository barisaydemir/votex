/**
 * liveMotionModelProbe.test.js — hareket modeli ölçümünün koştuğunu doğrular.
 *
 * Deterministik testler dosya okumaz; gerçek kayıt koşumu opt-in'dir:
 *
 *   VOTEX_MOTION_AUDIT=1 npx vitest run scripts/liveMotionModelProbe.test.js
 *   (isteğe bağlı: VOTEX_MOTION_TURNS=30 · VOTEX_MOTION_LIMIT=3 ·
 *    VOTEX_RECORD_DIR=…)
 *
 * Test HÜKÜM VERMEZ: ölçümün koştuğunu, model dağılımının ve sentetik
 * doğrulamanın rapora yazıldığını doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { runMotionProbe } from "./liveMotionModelProbe.mjs";

const RUN = process.env.VOTEX_MOTION_AUDIT === "1";

describe.skipIf(!RUN)("hareket modeli — gerçek kayıt koşumu", () => {
  it("model dağılımını ve sentetik doğrulamayı ölçüp raporu yazar", () => {
    const result = runMotionProbe({
      limit: Number(process.env.VOTEX_MOTION_LIMIT || 3),
      turns: Number(process.env.VOTEX_MOTION_TURNS || 30),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(result.reportPath).toBeTruthy();
    expect(fs.existsSync(result.reportPath)).toBe(true);
    const measured = result.records.filter((rec) => !rec.error && rec.turns > 0);
    expect(measured.length, "hiçbir kayıtta tur ölçülmedi").toBeGreaterThan(0);
    expect(result.totalTracks, "hiçbir izde hareket modeli yok").toBeGreaterThan(0);
    // Sentetik doğrulama üretim yolundan: düz çizgi hareketli, sabit nokta duran.
    expect(result.synthetic.metalLine?.model).toBe("moving");
    expect(result.synthetic.nonmetalLine?.model).toBe("moving");
    expect(result.synthetic.stationary?.model).toBe("stationary");
    expect(result.synthetic.metalLine?.speedUnit).toBe("m/tur");
    const report = fs.readFileSync(result.reportPath, "utf8");
    expect(report).toContain("sınıfa özgü IMM hareket modeli");
    expect(report).toContain("Sentetik doğrulama");
    expect(report).toContain("Sınırlar (hüküm değil)");
  }, 240_000);
});
