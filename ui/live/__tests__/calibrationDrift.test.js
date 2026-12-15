/**
 * calibrationDrift.test.js — referans/artık kalibrasyon kayması sözleşmesi.
 *
 * Referans yoksa kayma HESAPLANMAZ; sütun/işaret değişirse karşılaştırılmaz;
 * eşiğin altı sabit, üstü kayma; iki eksenin en büyüğü kararı verir.
 */
import { describe, expect, it } from "vitest";

import {
  CALIBRATION_DRIFT_TOLERANCE,
  auditCalibrationDrift,
  calibrationDriftText,
} from "../calibrationDrift.js";

const contract = ({ x = 1000, y = 1200, roles = ["#2", "#3"], signs = [1, 1] } = {}) => ({
  version: 1,
  distanceM: 1,
  roles: { x_pos: roles[0], y_pos: roles[1] },
  unitsPerMetre: { x, y },
  sign: { x: signs[0], y: signs[1] },
});

describe("calibrationDrift — referans ve artık", () => {
  it("referans yoksa kayma hesaplanmaz, ilk ölçüm taban olur", () => {
    const audit = auditCalibrationDrift({ baseline: null, measured: contract() });
    expect(audit.ok).toBe(false);
    expect(audit.code).toBe("no-reference");
    expect(audit.drift).toBeNull();
    expect(calibrationDriftText(audit)).toContain("referans yok");
    expect(calibrationDriftText(audit)).toContain("eşik %5");
  });

  it("yeni ölçüm yoksa kayma yazılmaz", () => {
    const audit = auditCalibrationDrift({ baseline: contract(), measured: null });
    expect(audit.code).toBe("no-measurement");
    expect(audit.drift).toBeNull();
    expect(calibrationDriftText(audit)).toContain("yeni ölçüm yok");
  });

  it("eşik altındaki göreli fark SABİT, üstündeki KAYMA", () => {
    const base = contract({ x: 1000, y: 1200 });
    const near = auditCalibrationDrift({
      baseline: base,
      measured: contract({ x: 1040, y: 1236 }),
    });
    expect(near.code).toBe("stable");
    expect(near.drift.stable).toBe(true);
    expect(near.drift.x).toBeCloseTo(0.04, 4);
    expect(near.drift.y).toBeCloseTo(0.03, 4);
    expect(calibrationDriftText(near)).toContain("sabit");
    expect(calibrationDriftText(near)).toContain("X +4%");
    expect(calibrationDriftText(near)).toContain("Y +3%");

    const far = auditCalibrationDrift({
      baseline: base,
      measured: contract({ x: 1060, y: 1200 }),
    });
    expect(far.code).toBe("drift");
    expect(far.drift.worstAxis).toBe("x");
    expect(far.drift.worst).toBeCloseTo(0.06, 4);
    expect(calibrationDriftText(far)).toContain("KAYMA");
    expect(calibrationDriftText(far)).toContain("en büyük X");
  });

  it("negatif kayma da eşikle karşılaştırılır (mutlak)", () => {
    const audit = auditCalibrationDrift({
      baseline: contract({ x: 1000, y: 1200 }),
      measured: contract({ x: 940, y: 1260 }),
    });
    expect(audit.code).toBe("drift");
    expect(audit.drift.x).toBeCloseTo(-0.06, 4);
    expect(audit.drift.y).toBeCloseTo(0.05, 4);
    expect(calibrationDriftText(audit)).toContain("X −6%");
    expect(calibrationDriftText(audit)).toContain("Y +5%");
  });

  it("sütun eşlemesi veya işaret değişirse KARŞILAŞTIRILAMAZ", () => {
    const base = contract();
    const roles = auditCalibrationDrift({
      baseline: base,
      measured: contract({ roles: ["#4", "#5"] }),
    });
    expect(roles.code).toBe("incompatible");
    expect(roles.drift).toBeNull();
    expect(calibrationDriftText(roles)).toContain("sütun eşlemesi değişti");

    const signs = auditCalibrationDrift({
      baseline: base,
      measured: contract({ signs: [-1, 1] }),
    });
    expect(signs.code).toBe("incompatible");
    expect(calibrationDriftText(signs)).toContain("eksen işareti döndü");
  });

  it("eşik varsayılanı sabittir; bozuk eşik NaN üretmez", () => {
    expect(CALIBRATION_DRIFT_TOLERANCE).toBe(0.05);
    const audit = auditCalibrationDrift({
      baseline: contract(),
      measured: contract(),
      tolerance: 9,
    });
    expect(audit.tolerance).toBe(CALIBRATION_DRIFT_TOLERANCE);
    expect(audit.code).toBe("stable");
    expect(Number.isFinite(audit.drift.worst)).toBe(true);
    expect(calibrationDriftText(null)).toContain("ölçüm yok");
  });
});
