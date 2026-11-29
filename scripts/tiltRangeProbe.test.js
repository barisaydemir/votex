/**
 * tiltRangeProbe.test.js — eğimden menzil aday modelinin ölçümü.
 *
 * Deterministik testler dosya okumaz; gerçek kayıt koşumu opt-in'dir:
 *
 *   VOTEX_TILT_RANGE_AUDIT=1 npx vitest run scripts/tiltRangeProbe.test.js
 *   (isteğe bağlı: VOTEX_TILT_RANGE_LIMIT=12 · VOTEX_RECORD_DIR=…)
 *
 * Test HÜKÜM VERMEZ: ölçümün koştuğunu ve raporun yazıldığını doğrular.
 * Modelin üretime alınmadığını da kilitler (`tiltRangeVerdict().ok === false`).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  TILT_MIN_SAMPLES,
  auditLabels,
  dropForRangeM,
  labelAuditLines,
  labelComparison,
  percentile,
  readLabel,
  runTiltRangeProbe,
  summariseTilt,
  tiltDegFromAccel,
  tiltRangeM,
  tiltRangeRelativeError,
  tiltRangeVerdict,
  tiltRowText,
  gravityMagnitude,
} from "./tiltRangeProbe.mjs";

const RUN = process.env.VOTEX_TILT_RANGE_AUDIT === "1";

describe("eğim ölçümü (tek kaynak: yerçekimi üçlüsü)", () => {
  it("düz duruş 0°, yan duruş 90°, ters 180° — Rust Tilt::from_accel ile aynı", () => {
    expect(tiltDegFromAccel([0, 0, 1035])).toBe(0);
    expect(tiltDegFromAccel([1035, 0, 0])).toBe(90);
    expect(tiltDegFromAccel([0, 0, -1035])).toBe(180);
  });

  it("ölçülemeyen üçlü null döner (0° uydurulmaz)", () => {
    expect(tiltDegFromAccel([0, 0, 0])).toBeNull();
    expect(tiltDegFromAccel([0, 0])).toBeNull();
    expect(tiltDegFromAccel(["", 0, 1035])).toBeNull();
    expect(tiltDegFromAccel([Number.NaN, 0, 1035])).toBeNull();
    expect(tiltDegFromAccel(null)).toBeNull();
    expect(gravityMagnitude([0, 0, 0])).toBe(0);
    expect(gravityMagnitude([3, 4, 0])).toBe(5);
    expect(gravityMagnitude(null)).toBeNull();
  });
});

describe("aday model: d = Δh · tan α", () => {
  it("45° ve Δh = 1 m → 1 m; 0° → yatay bileşen yok", () => {
    expect(tiltRangeM({ tiltDeg: 45, dropM: 1 })).toBe(1);
    expect(tiltRangeM({ tiltDeg: 0, dropM: 1 })).toBe(0);
  });

  it("model tanımsızken null: baz yok, baz 0, α ≥ 85° (tan patlaması)", () => {
    expect(tiltRangeM({ tiltDeg: 45, dropM: null })).toBeNull();
    expect(tiltRangeM({ tiltDeg: 45, dropM: 0 })).toBeNull();
    expect(tiltRangeM({ tiltDeg: 86, dropM: 1 })).toBeNull();
    expect(tiltRangeM({ dropM: 1 })).toBeNull();
  });

  it("ters denklem aynı sonucu verir (1 m menzil için gereken Δh)", () => {
    const drop = dropForRangeM({ rangeM: 1, tiltDeg: 45 });
    expect(drop).toBe(1);
    const tilt = 63.43;
    expect(tiltRangeM({ tiltDeg: tilt, dropM: 0.5 })).toBeCloseTo(1, 2);
    expect(dropForRangeM({ rangeM: 1, tiltDeg: tilt })).toBeCloseTo(0.5, 2);
    expect(dropForRangeM({ rangeM: 1, tiltDeg: 0 })).toBeNull();
    expect(dropForRangeM({ rangeM: 90, tiltDeg: 1 })).toBeCloseTo(5155.8, 0);
  });
});

describe("duyarlılık: açı hatası menzile nasıl geçer", () => {
  it("45°'de 1° hata ≈ %3,5 (σα / (sinα·cosα))", () => {
    expect(tiltRangeRelativeError({ tiltDeg: 45, tiltSigmaDeg: 1 })).toBeCloseTo(0.0349, 3);
  });

  it("açı dikey ya da yataya yaklaştıkça hata BÜYÜR (tan türevi)", () => {
    const at45 = tiltRangeRelativeError({ tiltDeg: 45, tiltSigmaDeg: 5 });
    expect(tiltRangeRelativeError({ tiltDeg: 15, tiltSigmaDeg: 5 })).toBeGreaterThan(at45);
    expect(tiltRangeRelativeError({ tiltDeg: 75, tiltSigmaDeg: 5 })).toBeGreaterThan(at45);
  });

  it("sıfır gürültü sıfır hata; ölçülemeyen girdi null", () => {
    expect(tiltRangeRelativeError({ tiltDeg: 30, tiltSigmaDeg: 0 })).toBe(0);
    expect(tiltRangeRelativeError({ tiltDeg: null, tiltSigmaDeg: 3 })).toBeNull();
    expect(tiltRangeRelativeError({ tiltDeg: 30, tiltSigmaDeg: null })).toBeNull();
  });
});

describe("eğim özeti", () => {
  const sample = (tiltDeg, magnitude = 1035) => ({ tiltDeg, magnitude });

  it("medyan, p10–p90, adım gürültüsü ve ivme kapısı ölçülür", () => {
    const summary = summariseTilt([sample(10), sample(20), sample(30)]);
    expect(summary.tiltPoints).toBe(3);
    expect(summary.medianDeg).toBe(20);
    expect(summary.p10Deg).toBeCloseTo(12, 5);
    expect(summary.p90Deg).toBeCloseTo(28, 5);
    expect(summary.stepSigmaDeg).toBe(10);
    expect(summary.magnitudeMedian).toBe(1035);
    expect(summary.gateShare).toBe(1);
  });

  it("ivme kapısı düşen satırı sayar (eğim o satırda ölçülmezdi)", () => {
    const summary = summariseTilt([sample(10, 1000), sample(12, 700), sample(14, 1000)]);
    expect(summary.gateShare).toBeCloseTo(2 / 3, 3);
  });

  it("boş örnekte sayı uydurulmaz", () => {
    const summary = summariseTilt([]);
    expect(summary.medianDeg).toBeNull();
    expect(summary.gateShare).toBeNull();
    expect(summary.stepSigmaDeg).toBeNull();
  });

  it("yüzdelik doğrusal ara değer verir", () => {
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(percentile([], 0.5)).toBeNull();
  });
});

/** Geçici kayıt + (istenirse) yanına etiket JSON'u; test sonunda klasör silinir. */
function tempRecording(label) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-label-"));
  const bin = path.join(dir, "etiket-A-150.bin");
  fs.writeFileSync(bin, "");
  if (label !== undefined) {
    fs.writeFileSync(bin.replace(/\.bin$/i, ".json"), JSON.stringify(label));
  }
  return { bin, dir };
}

describe("saha etiketi (kaydın yanındaki .json)", () => {
  it("etiket yoksa sayı uydurmaz: 'etiket yok'", () => {
    const { bin, dir } = tempRecording();
    try {
      const label = readLabel(bin);
      expect(label.ok).toBe(false);
      expect(label.reason).toBe("etiket yok");
      const cell = labelComparison({ summary: { medianDeg: 45 }, label });
      expect(cell.reason).toBe("etiket yok");
      expect(cell.modelM).toBeUndefined();
      expect(cell.relativeError).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("dropM ve tapeM okunur, d_model ile d_tape karşılaştırılır", () => {
    const { bin, dir } = tempRecording({ dropM: 1, tapeM: 2, aimed: true });
    try {
      expect(readLabel(bin)).toMatchObject({ ok: true, dropM: 1, tapeM: 2, aimed: true });
      const cell = labelComparison({ summary: { medianDeg: 63.43 }, label: readLabel(bin) });
      expect(cell.modelM).toBeCloseTo(2, 2);
      expect(cell.tapeM).toBe(2);
      expect(cell.relativeError).toBeCloseTo(0, 2);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("aimed yazılmamışsa nişan doğrulanmış SAYILMAZ", () => {
    const { bin, dir } = tempRecording({ dropM: 0.75, tapeM: 1.5 });
    try {
      const label = readLabel(bin);
      expect(label).toMatchObject({ ok: true, dropM: 0.75, tapeM: 1.5, aimed: null });
      const cell = labelComparison({ summary: { medianDeg: 60 }, label });
      expect(cell.reason).toBe("nişan beyan edilmedi (aimed yok)");
      expect(cell.modelM).toBeUndefined();
      const verdict = tiltRangeVerdict(
        summariseTilt([{ tiltDeg: 60, magnitude: 1035 }, { tiltDeg: 60.2, magnitude: 1036 }]),
        { label },
      );
      expect(verdict.missing.join(" | ")).toContain("nişan beyan edilmedi");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("nişansız kol: α ölçerden, nişan aranmaz, açı hatası model hatasından ayrılır", () => {
    const { bin, dir } = tempRecording({ arm: "kalibrasyon", angleDeg: 45, dropM: 1, tapeM: 0.98 });
    try {
      const label = readLabel(bin);
      expect(label).toMatchObject({ ok: true, arm: "kalibrasyon", angleDeg: 45, dropM: 1, tapeM: 0.98 });
      // aimed hiç yazılmadı: nişanlı kolda reddedilirdi, nişansız kolda aranmaz.
      const cell = labelComparison({ summary: { medianDeg: 46.5 }, label });
      expect(cell.arm).toBe("kalibrasyon");
      expect(cell.modelM).toBeCloseTo(1, 2);
      expect(cell.tapeM).toBe(0.98);
      expect(cell.angleErrorDeg).toBeCloseTo(1.5, 2);
      expect(cell.relativeError).toBeCloseTo(0.0204, 3);
      const verdict = tiltRangeVerdict(
        summariseTilt([{ tiltDeg: 46.4, magnitude: 1035 }, { tiltDeg: 46.6, magnitude: 1036 }]),
        { label },
      );
      expect(verdict.ok).toBe(false);
      expect(verdict.missing.join(" | ")).not.toContain("nişan");
      expect(verdict.missing.join(" | ")).toContain("kabul sınırı");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("kalibrasyon kolunda ölçer açısı yok/geçersizse etiket geçersizdir", () => {
    const { bin, dir } = tempRecording({ arm: "kalibrasyon", dropM: 1, tapeM: 1 });
    const side = bin.replace(/\.bin$/i, ".json");
    try {
      expect(readLabel(bin).reason).toBe("etiket eksik (kalibrasyon angleDeg)");
      fs.writeFileSync(side, JSON.stringify({ arm: "kalibrasyon", angleDeg: 90, dropM: 1, tapeM: 1 }));
      expect(readLabel(bin).ok).toBe(false);
      const cell = labelComparison({ summary: { medianDeg: 45 }, label: readLabel(bin) });
      expect(cell.modelM).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("eksik alan ve aimed:false karşılaştırma üretmez", () => {
    const { bin, dir } = tempRecording({ dropM: 0.75 });
    const side = bin.replace(/\.bin$/i, ".json");
    try {
      expect(readLabel(bin).reason).toBe("etiket eksik (dropM/tapeM)");
      fs.writeFileSync(side, JSON.stringify({ dropM: 0.75, tapeM: 1.5, aimed: false }));
      const cell = labelComparison({ summary: { medianDeg: 60 }, label: readLabel(bin) });
      expect(cell.reason).toContain("nişan yok");
      expect(cell.modelM).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("etiket denetimi (klasördeki tüm .json)", () => {
  function auditDir(setup) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-audit-"));
    setup(dir);
    return dir;
  }

  it("kaydı olmayan, bozuk ve küme dışı etiketleri AYIRIR; bağlıyı sayar", () => {
    const dir = auditDir((d) => {
      fs.writeFileSync(path.join(d, "a.bin"), "");
      fs.writeFileSync(path.join(d, "a.json"), JSON.stringify({ dropM: 1, tapeM: 1, aimed: true }));
      fs.writeFileSync(path.join(d, "b.json"), JSON.stringify({ dropM: 1, tapeM: 1 }));
      fs.writeFileSync(path.join(d, "c.bin"), "");
      fs.writeFileSync(path.join(d, "c.json"), "{bozuk");
      fs.writeFileSync(path.join(d, "e.bin"), "");
      fs.writeFileSync(path.join(d, "e.json"), JSON.stringify({ dropM: 1, tapeM: 1 }));
      fs.writeFileSync(path.join(d, "kal-150.bin"), "");
      fs.writeFileSync(path.join(d, "kal-150-ek.json"), JSON.stringify({ dropM: 1, tapeM: 1 }));
      fs.writeFileSync(path.join(d, "f.bin"), "");
      fs.writeFileSync(path.join(d, "f.json"), JSON.stringify({}));
      // Kayıt yan dosyası (metadata): etiket değil, "kaydı yok" sayılmamalı.
      fs.writeFileSync(path.join(d, "a.meta.json"), JSON.stringify({ rows: 1 }));
    });
    try {
      const audit = auditLabels(dir, [path.join(dir, "a.bin"), path.join(dir, "c.bin"), path.join(dir, "f.bin")]);
      expect(audit.total).toBe(7);
      expect(audit.sidecar.map((item) => item.file)).toEqual(["a.meta.json"]);
      expect(audit.paired.map((item) => item.file)).toEqual(["a.json"]);
      expect(audit.broken.map((item) => item.file).sort()).toEqual(["c.json", "f.json"]);
      expect(audit.broken.find((item) => item.file === "c.json").reason).toContain("bozuk JSON");
      expect(audit.broken.find((item) => item.file === "f.json").reason).toContain("dropM/tapeM");
      expect(audit.orphan.map((item) => item.file).sort()).toEqual(["b.json", "kal-150-ek.json"]);
      expect(audit.orphan.find((item) => item.file === "b.json").nearRecord).toBeNull();
      // Ad benzerliği yalnız ADAY olarak yazılır; etiket bağlanmaz.
      expect(audit.orphan.find((item) => item.file === "kal-150-ek.json").nearRecord).toBe("kal-150.bin");
      expect(audit.outside.map((item) => item.file)).toEqual(["e.json"]);
      const text = labelAuditLines(audit).join("\n");
      expect(text).toContain("**7** JSON dosyası: 1 kayda bağlı etiket · 2 bozuk · 2 kaydı yok · 1 sınanan küme dışında (limit) · 1 kayıt yan dosyası (etiket değil)");
      expect(text).toContain("ADAY, bağlanmadı");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("etiket dosyası yoksa sayı uydurmaz", () => {
    const dir = auditDir((d) => fs.writeFileSync(path.join(d, "a.bin"), ""));
    try {
      const audit = auditLabels(dir, [path.join(dir, "a.bin")]);
      expect(audit.total).toBe(0);
      expect(labelAuditLines(audit).join("\n")).toContain("etiket (`.json`) dosyası yok");
      expect(labelAuditLines(null).join("\n")).toContain("dosyası yok");
      expect(audit.sidecar).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("olmayan klasör boş denetim döner (çökmez)", () => {
    const audit = auditLabels(path.join(os.tmpdir(), "votex-yok-" + Date.now()));
    expect(audit).toMatchObject({ total: 0, paired: [], broken: [], orphan: [], outside: [] });
  });
});

describe("kapı: menzil yazılır mı?", () => {
  it("dikey baz ve nişan ölçülmediği için karar HAYIR", () => {
    const verdict = tiltRangeVerdict(summariseTilt([
      { tiltDeg: 20, magnitude: 1035 },
      { tiltDeg: 22, magnitude: 1036 },
    ]));
    expect(verdict.ok).toBe(false);
    expect(verdict.missing.join(" | ")).toContain("dikey baz");
    expect(verdict.missing.join(" | ")).toContain("doğrultuldu");
    expect(verdict.missing.join(" | ")).toContain("referans menzil");
  });

  it("etiketli kayıtta girdi eksiği yerine kabul sınırı eksiği yazılır", () => {
    const verdict = tiltRangeVerdict(
      summariseTilt([{ tiltDeg: 20, magnitude: 1035 }, { tiltDeg: 22, magnitude: 1036 }]),
      { label: { ok: true, dropM: 0.75, tapeM: 1.5, aimed: true } },
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.missing.join(" | ")).not.toContain("dikey baz");
    expect(verdict.missing.join(" | ")).toContain("kabul sınırı");
  });

  it("örnek ve eğim yoksa sebep yazılır", () => {
    const fewer = tiltRangeVerdict(summariseTilt([{ tiltDeg: 20, magnitude: 1035 }]));
    expect(fewer.missing[0]).toContain(`< ${TILT_MIN_SAMPLES}`);
    expect(tiltRangeVerdict(null).missing[0]).toContain("eğim ölçülemedi");
  });

  it("satır metni ölçülen sayıları yazar", () => {
    const text = tiltRowText({
      name: "a.bin",
      rows: 100,
      summary: { tiltPoints: 90, medianDeg: 21.5, p10Deg: 15, p90Deg: 30, stepSigmaDeg: 2, magnitudeMedian: 1035, gateShare: 0.9 },
      verdict: { relativeError: 0.1 },
    });
    expect(text).toContain("a.bin");
    expect(text).toContain("medyan 21,5°");
    expect(text).toContain("kapı %90");
  });

  it("etiket varsa satır metni d_model/d_tape hatasını yazar", () => {
    const text = tiltRowText({
      name: "b.bin",
      rows: 10,
      summary: { tiltPoints: 10, medianDeg: 45, p10Deg: 44, p90Deg: 46, stepSigmaDeg: 0.2, magnitudeMedian: 1035, gateShare: 1 },
      verdict: { relativeError: 0.01 },
      comparison: { dropM: 1, tapeM: 1, tiltDeg: 45, modelM: 1, relativeError: 0 },
    });
    expect(text).toContain("d_model 1 m / d_tape 1 m");
    expect(text).toContain("hata ~%0");
  });

  it("nişansız satır metni ölçer açısını ve kayıt açısını birlikte yazar", () => {
    const text = tiltRowText({
      name: "kal.bin",
      rows: 10,
      summary: { tiltPoints: 10, medianDeg: 46.5, p10Deg: 46, p90Deg: 47, stepSigmaDeg: 0.2, magnitudeMedian: 1035, gateShare: 1 },
      verdict: { relativeError: 0.01 },
      comparison: {
        arm: "kalibrasyon", dropM: 1, tapeM: 1, tiltDeg: 46.5, angleDeg: 45,
        angleErrorDeg: 1.5, modelM: 1, relativeError: 0,
      },
    });
    expect(text).toContain("ölçer α 45° / kayıt 46,5°");
  });
});

describe.skipIf(!RUN)("eğim → menzil — gerçek kayıt koşumu", () => {
  it("kayıtları ölçer, raporu yazar; model üretime alınmamış kalır", () => {
    const result = runTiltRangeProbe({
      limit: Number(process.env.VOTEX_TILT_RANGE_LIMIT || 12),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    expect(result.reportPath.endsWith("egim-menzil.md")).toBe(true);
    expect(result.measured.length, "hiçbir kayıtta eğim ölçülemedi").toBeGreaterThan(0);
    // Etiket yoksa karşılaştırma da yok: sonda sayı uydurmamalı.
    expect(result.labelled.length).toBeGreaterThanOrEqual(result.compared.length);
    for (const cell of result.compared) {
      expect(Number.isFinite(cell.modelM)).toBe(true);
      expect(Number.isFinite(cell.relativeError)).toBe(true);
    }
    for (const record of result.measured) {
      expect(record.summary.tiltPoints).toBeGreaterThan(0);
      expect(record.verdict.ok).toBe(false);
      expect(record.summary.medianDeg).toBeGreaterThanOrEqual(0);
      expect(record.summary.medianDeg).toBeLessThanOrEqual(180);
    }
  }, 600_000);
});
