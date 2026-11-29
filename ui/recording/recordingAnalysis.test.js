import { describe, expect, it } from "vitest";
import {
  analyzeRecording,
  noteWithRecordingName,
  recordingAnalysisNote,
  recordingPassNote,
} from "./recordingAnalysis.js";
import { captureOriginAt } from "./recordingRange.js";
import { approvalKey } from "./recordingApproval.js";

/**
 * Cihazın gerçek kayıt biçimi: başlıksız 12 alanlı CSV satırı.
 * `#2/#3` konum, `#4–#6` eksenler (|B| bunlardan), `#10` mıknatıs tepkisi.
 */
function csvRow(t, xCm, yCm, magnitude = 100) {
  return [t, xCm, yCm, magnitude * 0.5, magnitude * 0.25, 0, -100, -120, -80, magnitude, 0, 100 + t];
}

/** Sıralı tarama: satır satır serpentin ızgara (konum kapısı geçsin). */
function surveyRows(cols = 12, rows = 10) {
  const out = [];
  let t = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x = r % 2 === 0 ? c : cols - 1 - c;
      t += 1;
      const dx = x - cols / 2;
      const dy = r - rows / 2;
      const magnitude = 80 + Math.round(220 * Math.exp(-(dx * dx + dy * dy) / 18));
      out.push(csvRow(t, x * 100, r * 100, magnitude));
    }
  }
  return out;
}

const base64 = Buffer.from(
  `${surveyRows().map((r) => r.join(",")).join("\r\n")}\r\n`,
  "utf8",
).toString("base64");

const readRecording = async () => ({
  fileName: "cihaz-ble-test.bin",
  base64,
  transport: "ble",
  port: null,
  fieldRoles: null,
  unit: "",
});

describe("recordingAnalysis — operatör metrajı tüm geometriyi metreye çevirir", () => {
  it("metraj yokken birim davranışı aynı kalır", async () => {
    const result = await analyzeRecording({ readRecording, path: "cihaz-ble-test.bin" });
    expect(result.ok).toBe(true);
    expect(result.rangeScale).toBeNull();
    expect(result.rangeUnit).toBeNull();
    // Konum kapısı geçtiği için birim "m" DEĞİL, çerçeve birimidir.
    expect(result.analysis.depthUnit).toBe("frame");
    expect(result.verdict.counts.total).toBeGreaterThan(0);
    // Tespitler tarama biriminde: derinlik birimi "frame" (panel "birim" basar).
    expect(result.analysis.detections[0].depthUnit).toBe("frame");
  });

  it("metraj varken ölçü, derinlik ve konum aynı ölçekten geçer", async () => {
    const base = await analyzeRecording({ readRecording, path: "cihaz-ble-test.bin" });
    const metric = await analyzeRecording({
      readRecording,
      path: "cihaz-ble-test.bin",
      frame: { widthM: 6, lengthM: 5 },
    });
    expect(metric.ok).toBe(true);
    expect(metric.rangeScale.x).toBeGreaterThan(0);
    expect(metric.rangeScale.y).toBeGreaterThan(0);
    expect(metric.rangeUnit).toBe("m");
    expect(metric.analysis.depthUnit).toBe("m");
    // Ölçek yalnız sunum/geometri: tespit SAYISI değişmez.
    expect(metric.verdict.counts.total).toBe(base.verdict.counts.total);

    const a = base.analysis.detections[0];
    const b = metric.analysis.detections[0];
    const sx = metric.rangeScale.x;
    const sy = metric.rangeScale.y;
    const sz = (sx + sy) / 2;
    expect(b.x).toBeCloseTo(a.x / sx, 2);
    expect(b.z).toBeCloseTo(a.z / sy, 2);
    expect(b.widthM).toBeCloseTo(a.widthM / sx, 2);
    expect(b.lengthM).toBeCloseTo(a.lengthM / sy, 2);
    expect(b.depth).toBeCloseTo(a.depth / sz, 2);
    expect(b.y).toBeCloseTo(a.y / sz, 2);
    expect(b.depthUnit).toBe("m");
  });

  it("onay imzası metrajla DEĞİŞMEZ: aynı tespit aynı imzayı taşır", async () => {
    const base = await analyzeRecording({ readRecording, path: "cihaz-ble-test.bin" });
    const metric = await analyzeRecording({
      readRecording,
      path: "cihaz-ble-test.bin",
      frame: { widthM: 6, lengthM: 5 },
    });
    const a = base.analysis.detections;
    const b = metric.analysis.detections;
    expect(b).toHaveLength(a.length);
    // İmza veri çerçevesinde kurulur: geometri metreye dönerken onay kimliği
    // aynı kalır (aksi hâlde metraj girişi operatör onaylarını düşürürdü).
    expect(b.map((det) => approvalKey(det))).toEqual(a.map((det) => approvalKey(det)));
  });

  it("çizim geometrisi de metre: 2B sınırlar ölçeklenir", async () => {
    const { planBoundsOf } = await import("./recordingScene.js");
    const base = await analyzeRecording({ readRecording, path: "cihaz-ble-test.bin" });
    const metric = await analyzeRecording({
      readRecording,
      path: "cihaz-ble-test.bin",
      frame: { widthM: 6, lengthM: 5 },
    });
    const a = planBoundsOf(base.analysis.detections);
    const b = planBoundsOf(metric.analysis.detections);
    expect(b.widthM).toBeCloseTo(a.widthM / metric.rangeScale.x, 1);
    expect(b.lengthM).toBeCloseTo(a.lengthM / metric.rangeScale.y, 1);
  });

  it("seçilen referans uzaklıkları değiştirir; varsayılan ilk ölçüm kalır", async () => {
    const base = await analyzeRecording({ readRecording, path: "cihaz-ble-test.bin" });
    expect(base.referenceApplied).toBe(false);
    const reference = { fx: 0.2, fy: 0.2 };
    const picked = await analyzeRecording({ readRecording, path: "cihaz-ble-test.bin", reference });
    expect(picked.referenceApplied).toBe(true);
    // Referans TESPİT uzayına çevrilir (çerçeve yoksa ilk ölçüme dönülür).
    expect(picked.captureOrigin).toEqual(captureOriginAt(reference, { frame: base.analysis.frame }));
    expect(picked.verdict.counts.total).toBe(base.verdict.counts.total);
    // Aynı tespit, farklı referans → farklı uzaklık metni.
    expect(picked.verdict.rows[0].rangeText).not.toBe(base.verdict.rows[0].rangeText);
  });

  it("kayıt notu metrajı ve analiz özetini taşır", async () => {
    const frame = { widthM: 6, lengthM: 5 };
    const reference = { fx: 0.2, fy: 0.2, label: "2B plan" };
    const result = await analyzeRecording({
      readRecording,
      path: "cihaz-ble-test.bin",
      frame,
      reference,
    });
    const note = recordingAnalysisNote(result, { frame, reference });
    expect(note.frame).toEqual(frame);
    expect(note.rangeUnit).toBe("m");
    expect(note.rangeScale).toEqual(result.rangeScale);
    expect(note.reference).toEqual(reference);
    expect(note.counts).toEqual(result.verdict.counts);
    expect(note.rows).toHaveLength(result.verdict.rows.length);
    expect(note.rows[0]).toMatchObject({
      type: result.verdict.rows[0].type,
      verdict: result.verdict.rows[0].verdict,
      repeatCount: result.verdict.rows[0].repeatCount,
    });
    // Metraj yokken not çerçeve UYDURMAZ; başarısız analiz not yazmaz.
    expect(recordingAnalysisNote(result).frame).toBe(null);
    expect(recordingAnalysisNote({ ok: false })).toBe(null);
    // KAYIT ADI: notta taşınır (analiz yazımı adı SİLMEZ), boşsa alan null.
    expect(recordingAnalysisNote(result, { name: "  Kuzey tünel  " }).name).toBe("Kuzey tünel");
    expect(recordingAnalysisNote(result).name).toBe(null);
    // AD YAZIMI mevcut notu KORUR (okuma-birleştirme-yazma tek yerde).
    const existing = { version: 1, file: "a.bin", frame, counts: { total: 3 }, rows: [{ type: "void" }] };
    const merged = noteWithRecordingName(existing, "  Kuzey  ", "b.bin");
    expect(merged).toMatchObject({ file: "a.bin", frame, counts: { total: 3 }, name: "Kuzey" });
    expect(merged.rows).toEqual([{ type: "void" }]);
    // Not yoksa en küçük geçerli not; boş ad alanı null yapar (ad uydurulmaz).
    expect(noteWithRecordingName(null, "", "a.bin")).toEqual({ version: 1, file: "a.bin", name: null });
  });

  it("tur satırı: seçilen tur + kaynağı; panel kendi cümlesini kurmaz", () => {
    // Canlı benzetimi hedefi: hedef de yazılır (liste neden kısaldı sorusu).
    expect(recordingPassNote({ passes: 4, passesMeasured: true, passTarget: 75 }))
      .toBe("tur 4 · kaynak: canlı benzetimi (hedef 75 yapı)");
    // Hedef ölçülemediyse sayı uydurulmaz, kaynak yine söylenir.
    expect(recordingPassNote({ passes: 2, passesMeasured: true }))
      .toBe("tur 2 · kaynak: canlı benzetimi");
    // Süre okunamadı → yedek koşu; "canlı hedefi" DENMEZ.
    expect(recordingPassNote({ passes: 5, passesMeasured: false }))
      .toBe("tur 5 · kaynak: yedek (süre okunmadı)");
    // Tur yok/bozuksa satır YOK (boş dize).
    expect(recordingPassNote(null)).toBe("");
    expect(recordingPassNote({})).toBe("");
    expect(recordingPassNote({ passes: 1 })).toBe("");
    expect(recordingPassNote({ passes: "abc" })).toBe("");
  });
});
