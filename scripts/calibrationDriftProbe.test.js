/**
 * calibrationDriftProbe.test.js — kalibrasyon kayması ölçümünün koştuğunu doğrular.
 *
 * Deterministik testler dosya okumaz; gerçek kimlik koşumu opt-in'dir:
 *
 *   VOTEX_DRIFT_AUDIT=1 npx vitest run scripts/calibrationDriftProbe.test.js
 *   (isteğe bağlı: VOTEX_DRIFT_TRIALS=200 · VOTEX_DRIFT_LIMIT=12 ·
 *    VOTEX_IDENTITY_DIR=…)
 *
 * Test HÜKÜM VERMEZ: ölçümün koştuğunu, sentetik eşik/kayma kararlarının ve
 * raporun sınırlar bölümüyle yazıldığını doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { runDriftProbe } from "./calibrationDriftProbe.mjs";

const RUN = process.env.VOTEX_DRIFT_AUDIT === "1";

describe.skipIf(!RUN)("kalibrasyon kayması — gerçek kimlik koşumu", () => {
  it("gerçek oturumları ölçer, sentetik eşik/kayma kararlarını yazar", () => {
    const result = runDriftProbe({
      trials: Number(process.env.VOTEX_DRIFT_TRIALS || 200),
      limit: Number(process.env.VOTEX_DRIFT_LIMIT || 12),
      identityDir: process.env.VOTEX_IDENTITY_DIR || null,
    });
    expect(result.files, "kimlik penceresi bulunamadı").toBeGreaterThan(0);
    expect(result.reportPath).toBeTruthy();
    expect(fs.existsSync(result.reportPath)).toBe(true);
    expect(result.sessions.length).toBe(result.files);
    expect(result.noise.accepted, "sentetik kalibrasyon kabul edilmedi").toBeGreaterThan(0);
    expect(result.noise.x.p95).not.toBeNull();
    expect(result.noise.y.p95).not.toBeNull();
    // Semantiğin sınırı: kabul edilen yoksa gerçek kayma çifti YOK, 0 yazılmaz.
    expect(result.realDrifts.length).toBe(result.accepted < 2 ? 0 : result.realDrifts.length);
    const byLabel = (label) => result.driftCases.find((entry) => entry.label === label);
    expect(byLabel("+0%").audit.code).toBe("stable");
    expect(byLabel("+4% / +3%").audit.code).toBe("stable");
    expect(byLabel("+5,1%").audit.code).toBe("drift");
    expect(byLabel("−4% / −3%").audit.code).toBe("stable");
    expect(byLabel("sütun değişti").audit.code).toBe("incompatible");
    expect(byLabel("işaret döndü").audit.code).toBe("incompatible");
    const report = fs.readFileSync(result.reportPath, "utf8");
    expect(report).toContain("kalibrasyon kayması denetimi");
    expect(report).toContain("Gerçek kayma — ölçülemedi");
    expect(report).toContain("Sınırlar (hüküm değil)");
    expect(report).toContain("Gerçek saha kayma sıklığı ölçülmedi");
  }, 240_000);
});
