import { describe, it, expect } from "vitest";
import path from "node:path";
import {
  DEFAULT_PASSES_CAP,
  annotationOf,
  annotationPathFor,
  recordingsIn,
  runRecordingScoreProbe,
  scoreRecordingFile,
  scoreReportMarkdown,
} from "./recordingScoreProbe.mjs";

const ANNOTATION = JSON.stringify({
  version: 1,
  frames: [{ pass: 2, objects: [{ id: "a", x: 0, z: 0, widthM: 2, lengthM: 2 }] }],
});

const DETECTION = { type: "void", x: 0, z: 0, widthM: 2, lengthM: 2, ledger: { id: "2.1" } };

describe("recordingScoreProbe — annotation yolu ve okuma", () => {
  it("kayıt adından annotation yolunu türetir (.bin → .annotations.json)", () => {
    const file = path.join("kayitlar", "cihaz-ble-1.bin");
    expect(annotationPathFor(file)).toBe(path.join("kayitlar", "cihaz-ble-1.annotations.json"));
    expect(annotationPathFor("")).toBe("");
  });

  it("dosya yoksa 'annotation dosyası yok' der; varsa metni döner", () => {
    const missing = annotationOf(path.join("dir", "a.bin"), { exists: () => false });
    expect(missing.ok).toBe(false);
    expect(missing.reason).toContain("annotation dosyası yok");
    const found = annotationOf(path.join("dir", "a.bin"), {
      exists: () => true,
      read: () => ANNOTATION,
    });
    expect(found.ok).toBe(true);
    expect(found.raw).toBe(ANNOTATION);
    expect(found.path).toContain("a.annotations.json");
  });

  it("kayıt listesi yalnız .bin dosyalarını en yeniden eskiye seçer", () => {
    const list = recordingsIn("dir", 2, {
      exists: () => true,
      readdir: () => ["a.bin", "b.annotations.json", "b.bin", "c.BIN"],
      stat: (file) => {
        const name = path.basename(file);
        return { mtimeMs: name === "c.BIN" ? 3 : name.startsWith("b.bin") ? 2 : 1 };
      },
    });
    expect(list.map((entry) => entry.name)).toEqual(["c.BIN", "b.bin"]);
    expect(recordingsIn("", 2)).toEqual([]);
    expect(recordingsIn("dir", 2, { exists: () => false })).toEqual([]);
  });
});

describe("recordingScoreProbe — rapor", () => {
  it("annotation yoksa doğruluk sayısı YAZMAZ, 'ölçülemedi' der", () => {
    const markdown = scoreReportMarkdown([
      { file: "a.bin", ok: false, annotation: false, reason: "annotation dosyası yok", passes: 4, detections: 12, score: null },
    ], { generatedAt: new Date("2026-01-02T00:00:00Z"), iou: 0.5, passesCap: DEFAULT_PASSES_CAP });
    expect(markdown).toContain("annotation yok — doğruluk ölçülemedi");
    expect(markdown).toContain("a.bin");
    expect(markdown).toContain("annotation dosyası yok");
    expect(markdown).toContain("tur tavanı 4");
    expect(markdown).not.toContain("kesinlik 1,00");
  });

  it("annotation'lı satırı tek satır puan metniyle yazar", () => {
    const markdown = scoreReportMarkdown([{
      file: "b.bin",
      ok: true,
      annotation: true,
      passes: 3,
      scoredPasses: 2,
      detections: 1,
      score: {
        ok: true,
        counts: { tp: 1, fp: 0, fn: 0 },
        precision: 1,
        recall: 1,
        f1: 1,
        meanIoU: 1,
        position: { rmsM: 0, p90M: 0 },
        identity: { applied: true, switches: 0 },
        note: "",
      },
    }], { generatedAt: new Date("2026-01-02T00:00:00Z") });
    expect(markdown).toContain("Annotation'lı kayıt: 1/1");
    expect(markdown).toContain("b.bin");
    expect(markdown).toContain("kesinlik 1,00");
    expect(markdown).toContain("kimlik 0 geçiş");
  });
});

describe("recordingScoreProbe — uçtan uca puanlama (sahte okuyucu)", () => {
  const decode = async () => ({
    ok: true,
    recording: {
      points: [{ x: 0, z: 0 }],
      radarPoints: [],
      plan: { frame: { widthM: 10, lengthM: 10 }, gridRes: 8 },
    },
    analysis: { passes: 3, detections: [] },
  });
  const perPass = ({ passes }) => ({
    analysis: { detections: [{ ...DETECTION, ledger: { id: `${passes}.1` } }] },
  });

  it("annotation varsa tur tur koşar ve puanı üretir", async () => {
    const row = await scoreRecordingFile({
      filePath: path.join("dir", "k.bin"),
      passes: 3,
      iou: 0.5,
      read: () => Buffer.from("kayit"),
      readAnnotation: () => ANNOTATION,
      exists: () => true,
      decode,
      perPass,
    });
    expect(row.ok).toBe(true);
    expect(row.annotation).toBe(true);
    expect(row.scoredPasses).toBe(2);
    expect(row.score.ok).toBe(true);
    expect(row.score.precision).toBe(1);
    expect(row.score.recall).toBe(1);
    expect(row.score.counts).toMatchObject({ tp: 1, fp: 0, fn: 0 });
  });

  it("annotation yoksa tespit sayısını yazar ama puan üretmez", async () => {
    const row = await scoreRecordingFile({
      filePath: path.join("dir", "k.bin"),
      read: () => Buffer.from("kayit"),
      exists: () => false,
      decode,
      perPass,
    });
    expect(row.ok).toBe(false);
    expect(row.reason).toContain("annotation dosyası yok");
    expect(row.passes).toBe(3);
    expect(row.score).toBeNull();
  });

  it("kayıt çözülemezse nokta uydurmaz", async () => {
    const row = await scoreRecordingFile({
      filePath: path.join("dir", "k.bin"),
      read: () => Buffer.from("kayit"),
      decode: async () => ({ ok: false, reason: "kayıtta konum noktası yok" }),
    });
    expect(row.ok).toBe(false);
    expect(row.reason).toContain("konum noktası yok");
    expect(row.points).toBe(0);
  });

  it("probe enjeksiyonla koşar ve raporu üretir (dosya yazmaz)", async () => {
    const result = await runRecordingScoreProbe({
      files: [path.join("dir", "k.bin")],
      write: false,
      scoreFile: scoreRecordingFile,
      passes: 2,
      iou: 0.5,
    });
    expect(result.rows).toHaveLength(1);
    expect(result.reportPath).toBe("");
    expect(result.markdown).toContain("Kayıt puanlama");
  });
});

const AUDIT = process.env.VOTEX_RECORDING_SCORE_AUDIT === "1";

describe.skipIf(!AUDIT)("recordingScoreProbe — gerçek kayıt koşumu (opt-in)", () => {
  it("en yeni kayıtlarda puanlama raporunu yazar; annotation yoksa ölçülemedi der", async () => {
    const result = await runRecordingScoreProbe({ limit: 2, passes: 3, write: true });
    expect(Array.isArray(result.rows)).toBe(true);
    expect(result.markdown).toContain("annotation");
    // Annotation yoksa satırlarda sayı uydurulmaz: puan null kalır.
    for (const row of result.rows) {
      if (row.ok !== true) expect(row.score).toBeNull();
    }
  }, 180000);
});
