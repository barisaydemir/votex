import { describe, expect, it } from "vitest";
import {
  DTA_PROVIDER,
  LOCAL_ASSISTANT_PROVIDER,
  PROXY_NOTE,
  assistantProviderFor,
  detectIntent,
  localAssistantReady,
  localAssistantStatus,
  planLocalAnswer,
} from "../localAssistant.js";

/** Gerçekçi küçük LEGACY3DMAG vaka modeli (kanonik brief girdisi). */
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
        status: "unverified",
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
    evidenceRelations: [
      { fromDetectionId: "d1", toDetectionId: "d2", scorePct: 62 },
    ],
  };
}

const context = (extra = {}) => ({ fieldModel: fixtureModel(), ...extra });

describe("localAssistant — DTA'sız yanıt sağlayıcısı", () => {
  it("DTA bağlıysa DTA sağlayıcısı kazanır (özellik kaybı yok)", () => {
    expect(assistantProviderFor({ dtaOnline: true })).toBe(DTA_PROVIDER);
    expect(assistantProviderFor({ dtaOnline: false })).toBe(LOCAL_ASSISTANT_PROVIDER);
    expect(assistantProviderFor()).toBe(LOCAL_ASSISTANT_PROVIDER);
  });

  it("vaka verisi yokken hazır değildir ve dürüst yönlendirme yapar", () => {
    expect(localAssistantReady({})).toBe(false);
    expect(localAssistantReady({ fieldModel: { steps: [], detections: [], mergedTargets: [] } })).toBe(false);
    expect(localAssistantReady(context())).toBe(true);

    const plan = planLocalAnswer("özet", {});
    expect(plan.intent).toBe("empty");
    expect(plan.text).toContain("LEGACY3DMAG");
    expect(plan.sources).toEqual([]);
  });

  it("durum satırı veri varlığına göre değişir", () => {
    expect(localAssistantStatus({ ready: true })).toEqual({
      state: "local",
      text: "Yerel asistan · ölçüm verisinden",
    });
    expect(localAssistantStatus({ ready: false }).state).toBe("off");
    expect(localAssistantStatus({ ready: false }).text).toContain("LEGACY3DMAG");
  });

  it("Türkçe karakter farkı niyet eşlemesini bozmaz", () => {
    expect(detectIntent("ÖZET ver")).toBe("summary");
    expect(detectIntent("derinlik kaç metre")).toBe("depth");
    expect(detectIntent("1. hedefi açıkla")).toBe("target");
    expect(detectIntent("ne yapmalıyım?")).toBe("advice");
    expect(detectIntent("VotexProb motoru")).toBe("engine");
    expect(detectIntent("kalibrasyon uygulandı mı")).toBe("calibration");
    expect(detectIntent("arşivde benzer vaka var mı")).toBe("archive");
    expect(detectIntent("güven yüzdesi ne")).toBe("confidence");
    expect(detectIntent("merhaba")).toBe("help");
  });

  it("özet: ölçülen sayıları ve öncelik sırasını verir, proxy sınırını söyler", () => {
    const plan = planLocalAnswer("özet", context());
    expect(plan.intent).toBe("summary");
    expect(plan.provider).toBe(LOCAL_ASSISTANT_PROVIDER);
    expect(plan.text).toContain("3 adım");
    expect(plan.text).toContain("3 tespit");
    expect(plan.text).toContain("2 birleşik hedef");
    expect(plan.text).toContain("1. inceleme sırası");
    expect(plan.text).toContain(PROXY_NOTE);
    expect(plan.sources).toContain("kanonik vaka özeti");
  });

  it("hedef sorusu: panel sıralamasının 1. hedefini ölçümleriyle anlatır", () => {
    const plan = planLocalAnswer("1. hedefi açıkla", context());
    expect(plan.intent).toBe("target");
    // En çok kanıtlı hedef önce gelir (panel/ray ile aynı sıralama).
    expect(plan.text).toContain("1. inceleme sırası: Metal");
    expect(plan.text).toContain("adımlar 1, 2");
    expect(plan.text).toContain("2.40–3.40 m");
    expect(plan.text).toContain("%74");
    expect(plan.text).toContain("2 tespit");
    expect(plan.text).toContain("tutarlılık tight");
  });

  it("hedef sorusu: 2. sırayı ister ve sırada olmayanı dürüstçe reddeder", () => {
    const second = planLocalAnswer("2. hedefi açıkla", context());
    expect(second.text).toContain("2. inceleme sırası: Anomali");

    const outOfRange = planLocalAnswer("7. hedefi açıkla", context());
    expect(outOfRange.text).toContain("sırada 2 hedef var");
  });

  it("derinlik: kalibrasyon yoksa proxy olduğunu söyler", () => {
    const plan = planLocalAnswer("derinlik ne kadar", context());
    expect(plan.intent).toBe("depth");
    expect(plan.text).toContain("2.40–3.40 m");
    expect(plan.text).toMatch(/proxy/);
    expect(plan.text).toContain("saha kazığı kalibrasyonu uygulanmadı");
  });

  it("derinlik: kalibrasyon uygulanmışsa referansı raporlar", () => {
    const model = fixtureModel();
    model.lateralCalibration = {
      mode: "field-stake",
      applied: true,
      referenceDepthM: 3.4,
      observedM: 2.9,
      readingCount: 2,
      depthScale: 0.85,
      quality: "good",
    };
    const plan = planLocalAnswer("derinlik", { fieldModel: model });
    expect(plan.text).toContain("field-stake");
    expect(plan.text).toContain("3.4 m");
    expect(plan.text).not.toContain("saha kazığı kalibrasyonu uygulanmadı");
  });

  it("motor sorusu: VPE kapalıyken yerel ölçümden yanıt verildiğini söyler", () => {
    const off = planLocalAnswer("motor durumu", context({ engine: { online: false } }));
    expect(off.intent).toBe("engine");
    expect(off.text).toContain("kapalı");
    expect(off.text).toContain("GÖRÜNTÜ/CSV hattında üretilir");

    const on = planLocalAnswer("vpe durumu", context({ engine: { online: true, label: "VPE 1.4" } }));
    expect(on.text).toContain("bağlı");
    expect(on.text).toContain("VPE 1.4");
    expect(on.sources).toContain("hesap motoru bağlı");
  });

  it("arşiv sorusu: karar geçmişi yoksa karşılaştırma uydurmaz", () => {
    const plan = planLocalAnswer("arşivde benzer vaka", context());
    expect(plan.intent).toBe("archive");
    expect(plan.text).toContain("Karar kayıtlı arşiv karşılaştırması yok");
  });

  it("arşiv sorusu: karar geçmişi verilirse benzerliği listeler", () => {
    const plan = planLocalAnswer("benzer vaka var mı", context({
      reviewedHistory: [
        {
          caseKey: "eski-1",
          fingerprint: "eski-1",
          decision: "confirmed",
          detection: {
            type: "Metal",
            depthTopM: 2.5,
            depthBottomM: 3.3,
            confidence: 0.7,
            strength: 4.5,
          },
        },
      ],
    }));
    expect(plan.text).toContain("operatör kararı: doğrulandı");
    expect(plan.text).toContain("kopyalamayın");
  });

  it("yardım yanıtı neleri yanıtlayabildiğini listeler", () => {
    const plan = planLocalAnswer("merhaba", context());
    expect(plan.intent).toBe("help");
    expect(plan.limited).toBe(true);
    expect(plan.text).toContain("DTA gerekmez");
    expect(plan.text).toContain("\"derinlik\" / \"kalibrasyon\"");
  });

  it("öneri yanıtı karar bekleyen tespitleri ve denetim uyarılarını taşır", () => {
    const plan = planLocalAnswer("ne yapmalıyım", context());
    expect(plan.intent).toBe("advice");
    expect(plan.text).toContain("Önce Metal hedefini inceleyin");
    expect(plan.text).toContain("gözden geçirilmemiş 3 tespit");
    expect(plan.text).toContain("lateral yanıt adayı");
  });
});
