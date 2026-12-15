/**
 * autoSurveyPlan.test.js — otonom tarama karar katmanı.
 *
 * Kural testleri saf; DOM, BLE ve gerçek kayıt yok.
 */
import { describe, expect, it } from "vitest";

import {
  AUTO_SURVEY_NO_TARGET,
  REFINE_MAX_PASSES,
  advancePass,
  autoSurveyText,
  classifyFindings,
  clearTarget,
  createAutoSurvey,
  markTarget,
  navigationStep,
  rangeSample,
  rangeTrend,
  refinePlan,
} from "../autoSurveyPlan.js";
import { GUIDANCE_BANDS, GUIDANCE_MANUAL_HEADING } from "../targetGuidance.js";

const frame = { widthM: 10, lengthM: 10 };
const detection = {
  type: "metal",
  label: "METAL",
  x: 2,
  z: 1,
  scanX: 7,
  scanY: 6,
  widthM: 1,
  lengthM: 0.6,
  depth: 2.4,
  depthKnown: true,
  tier: "confirmed",
};

describe("bulgu sınıflandırma", () => {
  it("türleri tek kaynaktan sayar, payı ve metni üretir", () => {
    const findings = classifyFindings([
      detection,
      { ...detection, type: "metal", label: "METAL" },
      { ...detection, type: "void", label: "BOŞLUK" },
    ]);
    expect(findings.total).toBe(3);
    expect(findings.classes.map((entry) => [entry.type, entry.count])).toEqual([
      ["metal", 2],
      ["void", 1],
    ]);
    expect(findings.classes[0].share).toBeCloseTo(2 / 3, 10);
    expect(findings.text).toBe("2 METAL · 1 BOŞLUK");
  });

  it("bulgu yokken sıfır ve açık metin", () => {
    const findings = classifyFindings([]);
    expect(findings.total).toBe(0);
    expect(findings.classes).toEqual([]);
    expect(findings.text).toBe("bulgu yok");
  });
});

describe("hedef işaretleme", () => {
  it("ölçülmüş konum + ayak izi + ızgara varsa hedef ve pencere kurulur", () => {
    const result = markTarget(createAutoSurvey(), { detection, frame, gridRes: 10, atMs: 1000 });
    expect(result.reason).toBe(null);
    expect(result.target.scanX).toBe(7);
    expect(result.target.scanY).toBe(6);
    expect(result.target.cellM).toBe(1);
    expect(result.target.window).toMatchObject({ gxMin: expect.any(Number), colCount: expect.any(Number) });
    expect(result.state.target).toBe(result.target);
    expect(result.state.passIndex).toBe(0);
  });

  it("tarama konumu yoksa hedef kurmaz (olmayan yere yürütmez)", () => {
    const result = markTarget(createAutoSurvey(), {
      detection: { ...detection, scanX: null },
      frame,
      gridRes: 10,
    });
    expect(result.target).toBe(null);
    expect(result.reason).toContain("tarama konumu");
  });

  it("ölçülmüş ayak izi yoksa hedef kurmaz", () => {
    const result = markTarget(createAutoSurvey(), {
      detection: { ...detection, widthM: null },
      frame,
      gridRes: 10,
    });
    expect(result.target).toBe(null);
    expect(result.reason).toContain("ayak izi");
  });

  it("ızgara yoksa pencere kurulmaz", () => {
    const result = markTarget(createAutoSurvey(), { detection, frame, gridRes: 0 });
    expect(result.target).toBe(null);
    expect(result.reason).toContain("ızgara");
  });

  it("hedef bırakılabilir", () => {
    const marked = markTarget(createAutoSurvey(), { detection, frame, gridRes: 10 });
    expect(clearTarget(marked.state).target).toBe(null);
  });
});

describe("ayrıntılı tarama planı", () => {
  const target = {
    label: "METAL",
    scanX: 7,
    scanY: 6,
    widthM: 1,
    lengthM: 0.6,
    cellM: 0.25,
  };

  it("geçiş sayısı ölçülen uzun kenar / hücre boyundan türer ve kırpılır", () => {
    const plan = refinePlan(target);
    // 1 / 0,25 = 4 geçiş.
    expect(plan.ok).toBe(true);
    expect(plan.passes).toHaveLength(4);
    expect(plan.step.text).toBe("geçiş 1/4 · hedefin kısa ekseninde %13");
    expect(plan.note).toContain("4 geçiş");
    expect(plan.note).toContain("operatör beyanı");
    const wide = refinePlan({ ...target, widthM: 100 });
    expect(wide.passes).toHaveLength(REFINE_MAX_PASSES);
  });

  it("hücre boyu veya ayak izi yoksa plan YOK (sayı uydurulmaz)", () => {
    expect(refinePlan({ ...target, cellM: null }).ok).toBe(false);
    expect(refinePlan({ ...target, widthM: 0, lengthM: 0 }).ok).toBe(false);
    expect(refinePlan(null).ok).toBe(false);
    expect(refinePlan(null).reason).toBe(AUTO_SURVEY_NO_TARGET);
  });

  it("geçiş ilerletme sonda durur", () => {
    const state = { target, passIndex: 0 };
    const first = advancePass(state);
    expect(first.state.passIndex).toBe(1);
    const last = advancePass({ target, passIndex: 3 });
    expect(last.state.passIndex).toBe(3);
    expect(last.done).toBe(true);
  });
});

describe("navigasyon", () => {
  const target = {
    label: "METAL",
    scanX: 10,
    scanY: 0,
    widthM: 1,
    lengthM: 0.6,
  };
  // `facingPlaneVector` cihaz üçlüsünü okur: harita düzlemi x/z, `deg` 0 = +x.
  const facingRight = { ok: true, deg: 0, direction: [1, 0, 0] };

  it("hedef tam önündeyse mesafeyle \"ilerle\" der", () => {
    const nav = navigationStep({
      target,
      probe: { x: 0, y: 0 },
      facing: facingRight,
      unit: "m",
      bands: GUIDANCE_BANDS,
    });
    expect(nav.state).toBe("navigate");
    expect(nav.turn.key).toBe("duz");
    expect(nav.text).toContain("hedef önünde");
    expect(nav.text).toContain("10 m");
    expect(nav.text).toContain("ilerle");
  });

  it("yakın hedefte \"üzerindesin\" der (ölçülen kısa kenarın yarısı)", () => {
    const nav = navigationStep({
      target,
      probe: { x: 9.8, y: 0 },
      facing: facingRight,
      unit: "m",
    });
    expect(nav.onTarget).toBe(true);
    expect(nav.state).toBe("on-target");
    expect(nav.text).toContain("hedef üzerindesin");
  });

  it("menzil metre kanıtlı değilse yakınlık iddiası kurmaz", () => {
    const nav = navigationStep({
      target,
      probe: { x: 9.8, y: 0 },
      facing: facingRight,
      unit: null,
    });
    expect(nav.onTarget).toBe(false);
  });

  it("cihaz yönü yoksa dönüş cümlesi yazmaz", () => {
    const nav = navigationStep({ target, probe: { x: 0, y: 0 }, facing: null, unit: "m" });
    expect(nav.state).toBe("no-heading");
    expect(nav.text).toContain("cihaz yönü ölçülmedi");
    expect(nav.text).not.toMatch(/(sağa|sola) dön/);
  });

  it("elle girilen yönle dönüş TAMAMLANIR, sözcük 'elle yön (doğrulanmadı)' olur", () => {
    const nav = navigationStep({
      target,
      probe: { x: 0, y: 0 },
      facing: { ok: true, deg: 0, direction: [1, 0, 0], manual: true },
      unit: "m",
    });
    expect(nav.state).toBe("navigate");
    expect(nav.text).toContain(GUIDANCE_MANUAL_HEADING);
    expect(nav.text).not.toContain("cihaz yönüne göre");
    expect(nav.text).toContain("ilerle");
  });

  it("hedef yoksa açık cümle", () => {
    const nav = navigationStep({});
    expect(nav.state).toBe("no-target");
    expect(nav.text).toBe(AUTO_SURVEY_NO_TARGET);
  });

  it("sağ/sol kararı hedefin yanında doğru banttan gelir", () => {
    const right = navigationStep({
      target: { ...target, scanX: 0, scanY: 10 },
      probe: { x: 0, y: 0 },
      facing: facingRight,
      unit: "m",
    });
    expect(right.relativeDeg).toBeGreaterThan(0);
    expect(right.turn.side).toBe("sağ");
  });
});

describe("sıcak/soğuk (menzil trendi)", () => {
  const metres = (rangeM) => rangeSample({ rangeM, rangeUnits: rangeM, unit: "m" });

  it("iki metre ölçümü arasındaki değişimden ısınıyorsun/soğuyorsun der", () => {
    const closer = rangeTrend({ previous: metres(10), current: metres(7), resolution: 1 });
    expect(closer.ok).toBe(true);
    expect(closer.direction).toBe("closer");
    expect(closer.text).toContain("ısınıyorsun");
    expect(closer.text).toContain("−3 m");
    const farther = rangeTrend({ previous: metres(7), current: metres(10), resolution: 1 });
    expect(farther.direction).toBe("farther");
    expect(farther.text).toContain("soğuyorsun");
    expect(farther.text).toContain("yanlış yöne gidiyorsun");
  });

  it("ölçülen hücreden küçük değişim \"aynı\" sayılır (eşik uydurulmaz)", () => {
    const steady = rangeTrend({ previous: metres(10), current: metres(9.5), resolution: 1 });
    expect(steady.direction).toBe("steady");
    expect(steady.text).toContain("mesafe aynı");
    expect(steady.text).not.toContain("yanlış");
  });

  it("birim kanıtsız menzilde trend HAM BİRİMLE yazılır", () => {
    const units = (rangeUnits) => rangeSample({ rangeUnits, unit: null });
    const trend = rangeTrend({ previous: units(20), current: units(14), resolution: 1 });
    expect(trend.unit).toBe(null);
    expect(trend.text).toContain("ısınıyorsun");
    expect(trend.text).toContain("birim");
  });

  it("birim değiştiyse ya da önceki örnek yoksa trend YAZILMAZ", () => {
    expect(rangeTrend({ previous: null, current: metres(7), resolution: 1 }).ok).toBe(false);
    const mixed = rangeTrend({
      previous: rangeSample({ rangeUnits: 8, unit: null }),
      current: metres(4),
      resolution: 1,
    });
    expect(mixed.ok).toBe(false);
    expect(mixed.text).toBe("");
  });

  it("navigasyon satırı trendi taşır (menzil örneği de döner)", () => {
    const target = { label: "METAL", scanX: 10, scanY: 0, widthM: 1, lengthM: 0.6, cellM: 1 };
    const nav = navigationStep({
      target,
      probe: { x: 0, y: 0 },
      facing: null,
      unit: "m",
      previous: metres(15),
    });
    expect(nav.state).toBe("no-heading");
    expect(nav.text).toContain("ısınıyorsun");
    expect(nav.sample.rangeM).toBe(10);
    const units = navigationStep({
      target,
      probe: { x: 0, y: 0 },
      facing: null,
      unit: null,
      previous: rangeSample({ rangeUnits: 18, unit: null }),
    });
    expect(units.text).toContain("birim");
    expect(units.text).toContain("ısınıyorsun");
  });
});

describe("özet metni", () => {
  it("hedef ve geçiş ilerlemesini tek satırda yazar", () => {
    const findings = classifyFindings([detection]);
    const text = autoSurveyText({
      findings,
      target: { label: "METAL", scanX: 7, scanY: 6 },
      plan: { ok: true, passIndex: 1, passes: [0, 1, 2, 3] },
      navigation: { text: "hedef önünde · 3 m — ilerle" },
    });
    expect(text).toContain("1 METAL");
    expect(text).toContain("geçiş 2/4");
    expect(text).toContain("hedef önünde");
  });

  it("hedef yokken işaretleme çağrısı yazar", () => {
    expect(autoSurveyText({ findings: classifyFindings([]) })).toBe(
      `otonom tarama: ${AUTO_SURVEY_NO_TARGET}`,
    );
  });
});
