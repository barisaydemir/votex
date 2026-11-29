import { describe, it, expect } from "vitest";
import { MERGE } from "../live/structureMerge.js";
import {
  VERDICT, VERDICT_LABELS, recordingRowCardLabel, recordingVerdict, verdictText,
} from "./recordingVerdict.js";

const det = (over = {}) => ({
  type: "void",
  x: 1,
  z: 1,
  widthM: 2,
  lengthM: 2.2,
  depth: 1.5,
  depthKnown: true,
  tier: "confirmed",
  confidence: 0.8,
  ...over,
});

describe("recordingVerdict — tek çekim · tek analiz", () => {
  it("aynı ölçü bandında tekrar eden onaylı tespitler ÇİZ olur", () => {
    const out = recordingVerdict({ detections: [det(), det({ x: 4 })] });
    expect(out.counts.total).toBe(2);
    expect(out.counts.draw).toBe(2);
    expect(out.counts.bands).toBe(1);
    expect(out.rows.every((row) => row.verdict === VERDICT.DRAW)).toBe(true);
    expect(out.rows[0].repeatCount).toBe(MERGE.MIN_RECURRENCE);
    expect(out.kept).toHaveLength(2);
  });

  it("çekim noktası alan dışı bayrağı satıra taşınır", () => {
    const out = recordingVerdict({
      detections: [det({ captureOriginOutside: true }), det({ x: 4 })],
    });
    expect(out.rows[0].originOutside).toBe(true);
    expect(out.rows[1].originOutside).toBe(false);
  });

  it("tekrar etmeyen onaylı tespit ADAY olur (elenecek kadar zayıf değil)", () => {
    const out = recordingVerdict({ detections: [det()] });
    expect(out.rows[0].repeated).toBe(false);
    expect(out.rows[0].verdict).toBe(VERDICT.CANDIDATE);
    expect(out.counts.draw).toBe(0);
  });

  it("tekrar eden ama onaysız tespit ADAY olur", () => {
    const out = recordingVerdict({ detections: [det({ tier: "candidate" }), det({ x: 3, tier: "candidate" })] });
    expect(out.rows.every((row) => row.repeated)).toBe(true);
    expect(out.rows.every((row) => row.confirmed)).toBe(false);
    expect(out.rows.every((row) => row.verdict === VERDICT.CANDIDATE)).toBe(true);
  });

  it("ne tekrar ne onay → ELE", () => {
    const out = recordingVerdict({ detections: [det({ tier: "noise" }), det({ x: 9, widthM: 6, lengthM: 7, tier: "noise" })] });
    expect(out.rows.every((row) => row.verdict === VERDICT.DROP)).toBe(true);
    expect(out.counts.drop).toBe(2);
  });

  it("ölçüsüz tespit çökmez ve tekrar sayılmaz", () => {
    const out = recordingVerdict({ detections: [det({ widthM: null, lengthM: null }), det({ widthM: null, lengthM: null })] });
    expect(out.counts.bands).toBe(0);
    expect(out.rows.every((row) => row.repeatCount === 1)).toBe(true);
    expect(out.rows.every((row) => row.verdict === VERDICT.CANDIDATE)).toBe(true);
  });

  it("boş analiz hüküm üretmez", () => {
    const out = recordingVerdict({ detections: [] });
    expect(out.counts).toMatchObject({ total: 0, draw: 0, candidate: 0, drop: 0, bands: 0 });
    expect(verdictText({ counts: out.counts })).toBe("tespit yok — çizilecek ya da elenecek yapı yok");
  });

  it("ölçü toleransı bandı genişletir; varsayılan üretim değeridir", () => {
    // 2,0 × 2,2 ile 3,2 × 3,4: uzun kenar farkı 1,2 m; üretim toleransında
    // (0,25 × 3,4 = 0,85) ayrı, 0,55'te (1,87) aynı bant.
    const detections = [det(), det({ x: 4, widthM: 3.2, lengthM: 3.4, tier: "noise" })];
    expect(recordingVerdict({ detections }).counts.bands).toBe(0);
    expect(recordingVerdict({ detections, sizeTolerance: MERGE.SIZE_TOLERANCE }).counts.bands).toBe(0);
    expect(recordingVerdict({ detections, sizeTolerance: 0.55 }).counts.bands).toBe(1);
  });

  it("gerekçe tekrar ve kademeyi aynı sayılarla yazar", () => {
    const out = recordingVerdict({ detections: [det(), det({ x: 4 })] });
    expect(out.rows[0].reason).toContain("tekrar var");
    expect(out.rows[0].reason).toContain("2 tespit ≥ 2");
    expect(out.rows[0].reason).toContain("kademe onaylı (confirmed)");
    expect(out.rows[0].reason.endsWith("→ ÇİZ")).toBe(true);
  });

  it("gerekçe elemede iki şartın da tutmadığını yazar", () => {
    const out = recordingVerdict({ detections: [det({ tier: "noise" })] });
    expect(out.rows[0].reason).toContain("tekrar yok (bu ölçü bandında 1 tespit < 2)");
    expect(out.rows[0].reason).toContain("kademe onaylı değil (noise)");
    expect(out.rows[0].reason.endsWith("→ ELE")).toBe(true);
  });

  it("en güçlü aday: en yüksek kademe skoru (`score`), eşitlikte güven", () => {
    const out = recordingVerdict({
      detections: [
        det({ x: 1, widthM: 1, lengthM: 1, score: 0.4 }),
        det({ x: 5, widthM: 3, lengthM: 3, score: 0.9 }),
        det({ x: 9, widthM: 6, lengthM: 6, score: 0.6 }),
      ],
    });
    expect(out.counts.candidate).toBe(3);
    expect(out.strongest?.index).toBe(1);
    expect(out.rows.filter((row) => row.strongest)).toHaveLength(1);
    expect(out.rows[1].strongest).toBe(true);
    expect(verdictText({ counts: out.counts, strongest: out.strongest }))
      .toContain("en güçlü aday: #2 void (skor 0,90)");
  });

  it("skor ölçülmediyse en güçlü aday SEÇİLMEZ (kanıtsız denmez)", () => {
    const out = recordingVerdict({ detections: [det(), det({ x: 4, widthM: 3, lengthM: 3 })] });
    expect(out.counts.candidate).toBe(2);
    expect(out.strongest).toBeNull();
    expect(out.rows.every((row) => row.strongest === false)).toBe(true);
    expect(verdictText({ counts: out.counts, strongest: out.strongest }))
      .toContain("en güçlü aday: — (skor ölçülmedi)");
  });

  it("çiz hükmündeki tespit en güçlü aday yarışına girmez", () => {
    const out = recordingVerdict({ detections: [det({ score: 0.99 }), det({ x: 4, score: 0.98 })] });
    expect(out.counts.draw).toBe(2);
    expect(out.strongest).toBeNull();
  });

  it("hover çipi satır kimliğini tablodan okur (#n · tür · hüküm)", () => {
    const out = recordingVerdict({ detections: [det(), det({ x: 4, type: "metal" })] });
    expect(recordingRowCardLabel(out.rows, 0)).toBe(`#1 · void · ${VERDICT_LABELS[out.rows[0].verdict]}`);
    expect(recordingRowCardLabel(out.rows, 1)).toBe(`#2 · metal · ${VERDICT_LABELS[out.rows[1].verdict]}`);
    // Satır yoksa yalnız numara: uydurma tür/hüküm yazılmaz.
    expect(recordingRowCardLabel(out.rows, 9)).toBe("#10");
    expect(recordingRowCardLabel(null, 2)).toBe("#3");
  });

  it("durum metni sayaçları ve konum sınırını yazar", () => {
    const out = recordingVerdict({ detections: [det(), det({ x: 4 }), det({ x: 20, widthM: 5, lengthM: 5, tier: "noise" })] });
    const withPosition = verdictText({ counts: out.counts, positionKnown: true });
    expect(withPosition).toContain("3 tespit");
    expect(withPosition).toContain("2 çiz");
    expect(withPosition).toContain("1 ele");
    expect(withPosition).not.toContain("konum yok");
    expect(verdictText({ counts: out.counts, positionKnown: false })).toContain("konum yok: birim tarama sırası");
  });
});
