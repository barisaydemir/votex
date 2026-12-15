import { describe, it, expect } from "vitest";
import {
  SCORE_IOU_DEFAULT,
  SCORE_PASS_MIN,
  boxOf,
  detectionIdOf,
  frameMatches,
  identityContinuity,
  iouOfBoxes,
  parseAnnotations,
  positionError,
  scoreRecording,
  scoreText,
} from "./recordingScore.js";

const obj = (over = {}) => ({ x: 0, z: 0, widthM: 2, lengthM: 2, ...over });
const det = (over = {}) => ({ type: "void", x: 0, z: 0, widthM: 2, lengthM: 2, ...over });

const ANNOTATION = {
  version: 1,
  file: "kayit.bin",
  frame: { widthM: 12, lengthM: 8 },
  frames: [
    {
      pass: 2,
      objects: [
        { id: "a", x: 0, z: 0, widthM: 2, lengthM: 2 },
        { id: "b", x: 10, z: 0, widthM: 2, lengthM: 2 },
      ],
    },
    { pass: 3, objects: [{ id: "a", x: 0.1, z: 0, widthM: 2, lengthM: 2 }] },
  ],
};

describe("recordingScore — annotation çözümü", () => {
  it("geçerli annotation'ı tur sırasıyla çözer, bozuk satırı sayar", () => {
    const parsed = parseAnnotations({
      frames: [
        { pass: 3, objects: [{ x: 0, z: 0, widthM: 2, lengthM: 2 }] },
        { pass: 2, objects: [{ id: "a", x: 0, z: 0, widthM: 2, lengthM: 2 }, { x: 1 }] },
      ],
      file: "k.bin",
    });
    expect(parsed.ok).toBe(true);
    expect(parsed.frames.map((frame) => frame.pass)).toEqual([2, 3]);
    expect(parsed.objects).toBe(2);
    // Ölçüsüz nesne (x var, en/boy yok) atlandı.
    expect(parsed.skipped).toBe(1);
    expect(parsed.frames[0].objects[0]).toMatchObject({ id: "a", widthM: 2, lengthM: 2 });
  });

  it("JSON metnini kabul eder, aynı tur iki kez yazılırsa SONRAKİNİ atlar", () => {
    const raw = JSON.stringify({
      frames: [
        { pass: 2, objects: [{ x: 0, z: 0, widthM: 2, lengthM: 2 }] },
        { pass: 2, objects: [{ x: 9, z: 9, widthM: 2, lengthM: 2 }] },
      ],
    });
    const parsed = parseAnnotations(raw);
    expect(parsed.ok).toBe(true);
    expect(parsed.frames).toHaveLength(1);
    expect(parsed.frames[0].objects[0].x).toBe(0);
    expect(parsed.skipped).toBe(1);
  });

  it("annotation yoksa/bozuksa ok=false ve sebep yazar (uydurma çerçeve yok)", () => {
    expect(parseAnnotations(null).ok).toBe(false);
    expect(parseAnnotations("bozuk json").reason).toContain("okunamadı");
    expect(parseAnnotations({ frames: [] }).reason).toContain("çerçevesi yok");
    expect(parseAnnotations({ frames: [{ pass: 0, objects: [obj()] }] }).reason).toContain("geçerli");
  });

  it("tur 2'den başlar: tur 1 geçerli sayılmaz (kayıt analizi en az iki tur)", () => {
    expect(SCORE_PASS_MIN).toBe(2);
    const parsed = parseAnnotations({ frames: [{ pass: 1, objects: [obj()] }] });
    expect(parsed.ok).toBe(false);
    expect(parsed.skipped).toBe(1);
  });

  it("çerçeve künyesini yalnız iki ölçü de varsa taşır", () => {
    expect(parseAnnotations(ANNOTATION).frame).toEqual({ widthM: 12, lengthM: 8 });
    const half = parseAnnotations({ frames: ANNOTATION.frames, frame: { widthM: 12 } });
    expect(half.frame).toBeNull();
  });
});

describe("recordingScore — kutu ve IoU", () => {
  it("kutu merkezden kurulur; aynı kutu IoU 1, kenar teması 0", () => {
    const a = boxOf(obj());
    const b = boxOf(obj());
    expect(a).toMatchObject({ cx: 0, cz: 0, widthM: 2, lengthM: 2 });
    expect(a.x0).toBe(-1);
    expect(iouOfBoxes(a, b)).toBe(1);
    expect(iouOfBoxes(boxOf(obj()), boxOf(obj({ x: 2 })))).toBe(0);
    expect(iouOfBoxes(null, b)).toBe(0);
  });

  it("yarım örtüşen kutu IoU 1/3 verir", () => {
    const a = boxOf(obj({ x: 0, z: 0, widthM: 2, lengthM: 2 }));
    const b = boxOf(obj({ x: 1, z: 0, widthM: 2, lengthM: 2 }));
    expect(iouOfBoxes(a, b)).toBeCloseTo(1 / 3, 3);
  });
});

describe("recordingScore — kare eşleşmesi", () => {
  it("bire bir eşleşir: bir tespit bir etikete bağlanır, en yüksek IoU kazanır", () => {
    const detections = [det({ x: 0.2, z: 0 }), det({ x: 0.9, z: 0 })];
    const objects = [obj({ x: 0 }), obj({ x: 10 })];
    const out = frameMatches(detections, objects, { iou: 0.3 });
    expect(out.matches).toHaveLength(1);
    expect(out.matches[0].detectionIndex).toBe(0);
    expect(out.matches[0].objectIndex).toBe(0);
    expect(out.meanIoU).toBeGreaterThan(0.3);
    expect(out.falsePositives).toEqual([1]);
    expect(out.missed).toEqual([1]);
  });

  it("eşik altı eşleşmez; boş karelerde ortalama null", () => {
    const out = frameMatches([det({ x: 3, z: 0 })], [obj({ x: 0 })], { iou: 0.5 });
    expect(out.matches).toEqual([]);
    expect(out.meanIoU).toBeNull();
    expect(out.missed).toEqual([0]);
    expect(out.falsePositives).toEqual([0]);
    expect(frameMatches([], [], { iou: 0.5 }).meanIoU).toBeNull();
    expect(SCORE_IOU_DEFAULT).toBe(0.5);
  });
});

describe("recordingScore — tur puanlaması", () => {
  it("bilinen sayılarla kesinlik/duyarlılık/F1 verir", () => {
    // Tur 2: eşleşen a (IoU büyük) + yanlış pozitif; b kaçırıldı → tp 1, fp 1, fn 1.
    const score = scoreRecording({
      frames: [{ pass: 2, detections: [det({ x: 0.2, z: 0.1 }), det({ x: 30, z: 0 })] }],
      annotation: {
        frames: [{ pass: 2, objects: [obj({ x: 0 }), obj({ x: 10 })] }],
      },
      iou: 0.5,
    });
    expect(score.ok).toBe(true);
    expect(score.counts).toMatchObject({ tp: 1, fp: 1, fn: 1 });
    expect(score.precision).toBe(0.5);
    expect(score.recall).toBe(0.5);
    expect(score.f1).toBe(0.5);
    expect(score.position.count).toBe(1);
    expect(score.position.rmsM).toBeCloseTo(0.2236, 3);
    expect(score.meanIoU).toBeCloseTo(0.746, 2);
  });

  it("tespit yoksa duyarlılık 0, kesinlik null (tahmin yok)", () => {
    const score = scoreRecording({
      frames: [{ pass: 2, detections: [] }],
      annotation: { frames: [{ pass: 2, objects: [obj()] }] },
    });
    expect(score.counts).toMatchObject({ tp: 0, fp: 0, fn: 1 });
    expect(score.recall).toBe(0);
    expect(score.precision).toBeNull();
    expect(score.f1).toBeNull();
    expect(score.meanIoU).toBeNull();
  });

  it("kayıtta tespit/annotation turu eşleşmezse eksik tur sayılır, annotation dışı kare puanlanmaz", () => {
    const score = scoreRecording({
      frames: [
        { pass: 2, detections: [det()] },
        { pass: 3, detections: [det()] },
      ],
      annotation: { frames: [{ pass: 3, objects: [obj()] }] },
    });
    expect(score.ok).toBe(true);
    expect(score.annotatedFrames).toBe(1);
    expect(score.unannotatedFrames).toBe(1);
    expect(score.note).toContain("annotation dışında");
    expect(score.coverage).toBe(0.5);
    const missing = scoreRecording({
      frames: [{ pass: 4, detections: [det()] }],
      annotation: { frames: [{ pass: 2, objects: [obj()] }] },
    });
    expect(missing.missingFrames).toBe(1);
    // Annotation turu kayıtta yok: tahmin yok → kesinlik null, duyarlılık 0
    // (etiket var, eşleşme yok).
    expect(missing.precision).toBeNull();
    expect(missing.recall).toBe(0);
  });

  it("annotation yoksa ok=false; metin sebebi yazar (sayı uydurulmaz)", () => {
    const score = scoreRecording({ frames: [{ pass: 2, detections: [det()] }], annotation: null });
    expect(score.ok).toBe(false);
    expect(score.precision).toBeNull();
    expect(scoreText(score)).toContain("puanlama yok");
    expect(scoreText(score)).toContain("annotation");
  });

  it("metin ölçülen sayıları tek satırda yazar", () => {
    const score = scoreRecording({
      frames: [{ pass: 2, detections: [det({ x: 0.2 })] }],
      annotation: { frames: [{ pass: 2, objects: [obj()] }] },
    });
    const line = scoreText(score);
    expect(line).toContain("1 kare");
    expect(line).toContain("kesinlik 1,00");
    expect(line).toContain("duyarlılık 1,00");
    expect(line).toContain("konum RMSE 0,20 m");
    expect(line).toContain("kimlik ölçülemedi");
  });
});

describe("recordingScore — konum ve kimlik", () => {
  it("konum hatası ortalama/RMSE/p90 verir", () => {
    const out = positionError([
      { from: { x: 0, z: 0 }, to: { x: 3, z: 4 } },
      { from: { x: 0, z: 0 }, to: { x: 0, z: 1 } },
    ]);
    expect(out.count).toBe(2);
    expect(out.meanM).toBe(3);
    expect(out.rmsM).toBeCloseTo(Math.sqrt((25 + 1) / 2), 3);
    expect(out.p90M).toBe(5);
    expect(positionError([{ from: { x: 0, z: 0 }, to: { x: null, z: 0 } }]).count).toBe(0);
  });

  it("kimlik: baskın kimlik + geçiş sayısı (turlar sıralı)", () => {
    const out = identityContinuity([
      { pass: 3, objectId: "a", detectionId: "d2" },
      { pass: 2, objectId: "a", detectionId: "d1" },
      { pass: 4, objectId: "a", detectionId: "d1" },
      { pass: 2, objectId: "b", detectionId: "d3" },
      { pass: 3, objectId: "b", detectionId: "d3" },
    ]);
    expect(out.applied).toBe(true);
    // Sıra: 2:d1 → 3:d2 → 4:d1 = iki geçiş; taşıyıcı yine d1 (2 eşleşme).
    const a = out.objects.find((object) => object.objectId === "a");
    expect(a).toMatchObject({ carrier: "d1", matches: 3, switches: 2 });
    expect(out.switches).toBe(2);
    // Baskın kimlik 4/5 (a: d1×2, b: d3×2).
    expect(out.dominantShare).toBe(0.8);
  });

  it("kimlik yoksa uygulanmaz ve sebep yazar", () => {
    const out = identityContinuity([{ pass: 2, objectId: "", detectionId: "" }]);
    expect(out.applied).toBe(false);
    expect(out.reason).toContain("kimlik yok");
    expect(out.dominantShare).toBeNull();
  });

  it("tespit kimliği defter → izleyici → düz id sırasıyla okunur", () => {
    expect(detectionIdOf({ ledger: { id: "2.1" }, tracking: { id: "t" }, id: "x" })).toBe("2.1");
    expect(detectionIdOf({ tracking: { id: "t" }, id: "x" })).toBe("t");
    expect(detectionIdOf({ id: "x" })).toBe("x");
    expect(detectionIdOf({})).toBe("");
  });

  it("puanlama kimliği eşleşen çiftlerden kurar (defter kimliği)", () => {
    const score = scoreRecording({
      frames: [
        { pass: 2, detections: [det({ ledger: { id: "2.1" } })] },
        { pass: 3, detections: [det({ ledger: { id: "3.1" } })] },
      ],
      annotation: {
        frames: [
          { pass: 2, objects: [obj({ id: "a" })] },
          { pass: 3, objects: [obj({ id: "a", x: 0.05 })] },
        ],
      },
    });
    expect(score.identity.applied).toBe(true);
    expect(score.identity.switches).toBe(1);
    expect(score.identity.objects[0]).toMatchObject({ objectId: "a", matches: 2 });
    expect(score.text).toContain("kimlik 1 geçiş");
  });
});
