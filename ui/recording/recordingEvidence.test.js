import { describe, expect, it } from "vitest";

import {
  headingMarkRows,
  headingMarkText,
  headingReferenceLine,
  integrityLine,
  needsRecordingRows,
} from "./recordingEvidence.js";

describe("kayıt analizi — bilinen yön damgası", () => {
  it("damga anındaki ölçülen açıyla sapmayı yazar", () => {
    const rows = headingMarkRows({
      marks: [{ atMs: 5, headingDeg: 270, measuredDeg: 263.5, note: "Batı", stale: false }],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].deltaDeg).toBe(6.5);
    expect(headingMarkText(rows[0])).toBe(
      "damga 270,0° · ekran 263,5° · sapma 6,5° · Batı"
    );
  });

  it("sessizlikte basılan damga AYRI işaretlenir", () => {
    const rows = headingMarkRows({
      marks: [{ atMs: 9, headingDeg: 270, measuredDeg: null, stale: true, dataAgeMs: 3400 }],
    });
    const text = headingMarkText(rows[0]);
    expect(text).toContain("ekran —");
    expect(text).toContain("⚠ damga akış sessizken (3,4 s)");
  });

  it("bayat damganın ölçüsü görünür ama sapmaya KATILMAZ", () => {
    const rows = headingMarkRows({
      marks: [{ atMs: 2, headingDeg: 0, measuredDeg: 90, stale: true, dataAgeMs: 4000 }],
    });
    // Ölçüm satırda kalır (ne görüldüğü dürüstçe yazılır) …
    expect(rows[0].measuredDeg).toBe(90);
    // … ama donmuş kare sapma kanıtı sayılmaz.
    expect(rows[0].deltaDeg).toBeNull();
    expect(headingMarkText(rows[0])).toContain("sapma —");
  });

  it("karışık damgada sapma yalnız tazeden gelir, bayat AYRI sayılır", () => {
    const line = headingReferenceLine({
      marks: [
        { atMs: 1, headingDeg: 0, measuredDeg: 5, note: "Kuzey", stale: false },
        { atMs: 2, headingDeg: 0, measuredDeg: 90, note: null, stale: true, dataAgeMs: 4000 },
      ],
    });
    expect(line).toMatchObject({ freshCount: 1, staleCount: 1 });
    expect(line.rows[0].deltaDeg).toBe(5);
    expect(line.rows[1].deltaDeg).toBeNull();
    expect(line.text).toContain("1 bayat damga sapmaya katılmaz");
  });

  it("bayat damga için kayıt gövdesi çözülmez (hesaplanacak sapma yok)", () => {
    expect(needsRecordingRows([{ stale: true, measuredDeg: null, rowIndex: 0 }])).toBe(false);
    expect(needsRecordingRows([{ stale: false, measuredDeg: null, rowIndex: 0 }])).toBe(true);
  });

  it("ölçülen açı yoksa UYDURULMAZ (eski kayıt)", () => {
    const line = headingReferenceLine({
      marks: [{ atMs: 1, headingDeg: 90, note: null }],
      // 12 sütunlu ama kapıları geçmeyen satır: açı üretilemez.
      text: "1,2,3,4,5,6,7,8,9,10,11,12",
    });
    expect(line.rows[0].measuredDeg).toBeNull();
    expect(line.rows[0].deltaDeg).toBeNull();
    expect(line.text).toContain("sapma —");
  });

  it("damga yoksa karşılaştırma yok der", () => {
    expect(headingReferenceLine({ marks: [] }).text).toContain("damgası yok");
  });
});

describe("kayıt bütünlüğü satırı", () => {
  it("doğrulanmış kayıt hangi alanların denetlendiğini söyler", () => {
    expect(integrityLine({ ok: true, checked: ["sha256", "bytes", "rows"] }))
      .toBe("bütünlük: doğrulandı (sha256 · bytes · rows)");
  });

  it("bozulma sebebi görünür", () => {
    expect(integrityLine({ ok: false, problems: ["içerik hash'i künyeden farklı"] }))
      .toBe("⚠ bütünlük: içerik hash'i künyeden farklı");
  });

  it("eski kayıtta hüküm YOK (sağlam denmez)", () => {
    expect(integrityLine({ ok: null, reason: "kayıt tamamlanmadı — bütünlük hükmü verilmez" }))
      .toBe("bütünlük: kayıt tamamlanmadı — bütünlük hükmü verilmez");
    expect(integrityLine(null)).toBe("");
  });
});
