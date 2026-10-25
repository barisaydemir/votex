import { describe, expect, it } from "vitest";
import {
  REPORT_DRAFT_FILE_SUFFIX,
  REPORT_DRAFT_TITLE,
  buildFieldReportDraft,
  reportDraftFileName,
} from "../reportDraft.js";

function fixtureModel() {
  return {
    steps: [
      { stepIndex: 1, stationM: 1 },
      { stepIndex: 2, stationM: 2 },
      { stepIndex: 3, stationM: 3 },
    ],
    detections: [
      {
        detectionId: "d1",
        stepIndex: 1,
        type: "Metal",
        stationM: 1,
        offsetM: 0,
        depthTopM: 2.4,
        depthBottomM: 3.1,
        confidence: 0.82,
        strength: 4.9,
        status: "confirmed",
      },
      {
        detectionId: "d2",
        stepIndex: 2,
        type: "Metal",
        stationM: 2,
        offsetM: 0.5,
        depthTopM: 2.6,
        depthBottomM: 3.4,
        confidence: 0.66,
        strength: 3.1,
        status: "unverified",
      },
      {
        detectionId: "d3",
        stepIndex: 3,
        type: "Anomali",
        stationM: 3,
        offsetM: 0,
        depthTopM: 6.2,
        depthBottomM: 7.0,
        confidence: 0.41,
        strength: 1.8,
        status: "unverified",
      },
    ],
    mergedTargets: [
      {
        targetId: "t-metal",
        type: "Metal",
        depthTopM: 2.4,
        depthBottomM: 3.4,
        confidence: 0.74,
        detectionIds: ["d1", "d2"],
        stepIndices: [1, 2],
        connectors: [{}],
        evidenceQuality: "repeated",
        consistency: { level: "tight", evidenceCount: 2 },
      },
      {
        targetId: "t-anomali",
        type: "Anomali",
        depthTopM: 6.2,
        depthBottomM: 7.0,
        confidence: 0.41,
        detectionIds: ["d3"],
        stepIndices: [3],
        connectors: [],
        evidenceQuality: "single",
        consistency: { level: "loose", evidenceCount: 1 },
      },
    ],
    evidenceRelations: [{ fromDetectionId: "d1", toDetectionId: "d2", scorePct: 62 }],
  };
}

const ctx = (extra = {}) => ({
  fieldModel: fixtureModel(),
  fileName: "saha-42.json",
  fingerprint: "abc123def4567890",
  generatedAt: "2026-10-09T19:20:30.000Z",
  ...extra,
});

describe("buildFieldReportDraft — yazdırılabilir saha raporu taslağı", () => {
  it("veri yoksa boş taslak döner (uydurma yok)", () => {
    const draft = buildFieldReportDraft({});
    expect(draft.empty).toBe(true);
    expect(draft.text).toBe("");
    expect(draft.html).toBe("");
    expect(draft.sections).toEqual([]);
  });

  it("yedi bölümlü taslak ve künyeyi üretir", () => {
    const draft = buildFieldReportDraft(ctx());
    expect(draft.empty).toBe(false);
    expect(draft.sections.map((s) => s.heading)).toEqual([
      "1. Künye",
      "2. Tarama",
      "3. Bulgular",
      "4. Operatör gözlemleri",
      "5. Saha denetimi",
      "6. Ölçüm sınırı",
      "7. Not ve imza",
    ]);
    expect(draft.text).toContain(REPORT_DRAFT_TITLE.toLocaleUpperCase("tr-TR"));
    expect(draft.text).toContain("saha-42.json");
    expect(draft.text).toContain("abc123def456");
    expect(draft.text).toContain("Adım: 3");
    expect(draft.text).toContain("birleşik hedef: 2");
  });

  it("seçili (raporda işaretli) hedefleri önceler", () => {
    const draft = buildFieldReportDraft(ctx({ reportTargetIds: ["t-anomali"] }));
    expect(draft.findingCount).toBe(1);
    expect(draft.text).toContain("Rapora seçilen hedef: 1");
    expect(draft.text).toContain("Anomali");
    expect(draft.text).not.toContain("adımlar 1, 2");
  });

  it("panel seçimini (tespit kimlikleri) birleşik hedefe çözer", () => {
    // state.legacyReportTargetIds TESPİT kimlikleri tutar ("Rapora ekle" düğmesi).
    const draft = buildFieldReportDraft(ctx({ reportTargetIds: ["d1"] }));
    expect(draft.findingCount).toBe(1);
    expect(draft.text).toContain("Rapora seçilen hedef: 1 (operatör işaretlemesi)");
    expect(draft.text).toContain("1. Metal");
    expect(draft.text).not.toContain("6.20–7.00 m");
  });

  it("seçim hiçbir hedefle eşleşmezse inceleme sırasına düşer", () => {
    const draft = buildFieldReportDraft(ctx({ reportTargetIds: ["yok-boyle-bir-id"] }));
    expect(draft.findingCount).toBe(2);
    expect(draft.text).toContain("inceleme sırasına göre ilk 2 hedef");
  });

  it("seçim yoksa inceleme sırasına düşer ve bunu yazar", () => {
    const draft = buildFieldReportDraft(ctx());
    expect(draft.text).toContain("Rapora seçili hedef yok; inceleme sırasına göre ilk 2 hedef yazıldı.");
    expect(draft.text).toContain("1. Metal");
    expect(draft.text).toContain("2.40–3.40 m");
    expect(draft.text).toContain("güven %74");
    expect(draft.text).toContain("tutarlılık tight");
  });

  it("operatör gözlemleri ve ölçüm sınırı dürüstçe yazılır", () => {
    const draft = buildFieldReportDraft(ctx());
    // Üç tespitin hiçbiri karara bağlanmadı → hepsi bekliyor (tespit sayısı, hedef sayısı değil).
    expect(draft.text).toContain("Karar bekleyen tespit: 3");
    expect(draft.text).toContain("Derinlik kalibrasyonu uygulanmadı");
    expect(draft.text).toContain("proxy göstergeleridir");
    expect(draft.text).toContain("Operatör notu: (doldurulacak)");
    expect(draft.text).toContain("İkinci gözlemci");
  });

  it("denetim uyarılarını taslağa taşır", () => {
    const draft = buildFieldReportDraft(ctx());
    expect(draft.text).toContain("Sonuç:");
    expect(Array.isArray(draft.openWarnings)).toBe(true);
    expect(draft.openWarnings.some((w) => /kapsama|yürüyüş izi/i.test(w))).toBe(true);
  });

  it("yazdırılabilir HTML: yazdır düğmesi, A4 kuralı ve taslak uyarısı", () => {
    const draft = buildFieldReportDraft(ctx());
    expect(draft.html).toContain("window.print()");
    expect(draft.html).toContain("@media print");
    expect(draft.html).toContain("<h1>");
    expect(draft.html).toContain("saha-42.json");
    expect(draft.html).toContain("TASLAKTIR");
    expect(draft.html).toContain("lang=\"tr\"");
  });

  it("HTML dosya adı ve metni kaçırır (kullanıcı verisi güvenli)", () => {
    const draft = buildFieldReportDraft(ctx({ fileName: "<img src=x onerror=alert(1)>.json" }));
    expect(draft.html).not.toContain("<img src=x");
    expect(draft.html).toContain("&lt;img");
    const name = reportDraftFileName("<img src=x>.json", "2026-10-09T19:00:00.000Z");
    expect(name.endsWith(REPORT_DRAFT_FILE_SUFFIX)).toBe(true);
    expect(name).not.toContain("<");
  });

  it("derinliği olmayan hedefte sayı uydurmaz", () => {
    const model = fixtureModel();
    model.mergedTargets = [
      {
        targetId: "t-nodepth",
        type: "Anomali",
        confidence: 0.3,
        detectionIds: ["d3"],
        stepIndices: [],
        connectors: [],
        evidenceQuality: "single",
      },
    ];
    const draft = buildFieldReportDraft(ctx({ fieldModel: model }));
    expect(draft.text).toContain("derinlik yok");
    expect(draft.text).toContain("adımlar —");
    expect(draft.text).toMatch(/güven %30/);
  });

  it("dosya adı önerisi tarihli ve uzantılıdır", () => {
    expect(reportDraftFileName("saha-42.json", "2026-10-09T19:00:00.000Z")).toBe(
      `saha-42_2026-10-09${REPORT_DRAFT_FILE_SUFFIX}`
    );
    expect(reportDraftFileName("", "")).toContain(REPORT_DRAFT_FILE_SUFFIX);
  });
});
