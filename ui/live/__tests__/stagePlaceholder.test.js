import { describe, expect, it } from "vitest";
import { syncStagePlaceholder } from "../liveSurface.js";

/**
 * SAHNE İPUCU — canlı veri varken gizlenir.
 *
 * Ölçülen hata (gerçek köprü, 1024×768 ve 1280×800): canlı yayın varken
 * "JPG / PNG yükle → çekim tipi seç → Analizi Başlat" yazısı 3B tuvalinin
 * üstünde duruyordu (11 698 px² örtüşme). Görüntü yolu ipucunu gizliyordu
 * (`viewer/mesh.js`), canlı yol gizlemiyordu.
 */
const fakeDoc = () => {
  const el = { style: { display: "" }, dataset: {} };
  return { el, doc: { getElementById: () => el } };
};

describe("syncStagePlaceholder", () => {
  it("canlı nokta varken ipucunu gizler", () => {
    const { el, doc } = fakeDoc();
    expect(syncStagePlaceholder(42, doc)).toBe("hidden");
    expect(el.style.display).toBe("none");
  });

  it("nokta kalmayınca YALNIZ kendi gizlediğini geri açar", () => {
    const { el, doc } = fakeDoc();
    syncStagePlaceholder(5, doc);
    expect(syncStagePlaceholder(0, doc)).toBe("shown");
    expect(el.style.display).toBe("");
    expect(el.dataset.liveHidden).toBeUndefined();
  });

  it("başka yolun gizlediği ipucunu geri getirmez", () => {
    const { el, doc } = fakeDoc();
    el.style.display = "none"; // ör. görüntü sahnesi (`buildMesh`) gizledi
    expect(syncStagePlaceholder(0, doc)).toBe("untouched");
    expect(el.style.display).toBe("none");
  });

  it("ipucu yoksa patlamaz", () => {
    expect(syncStagePlaceholder(3, { getElementById: () => null })).toBe(null);
    expect(syncStagePlaceholder(3, null)).toBe(null);
  });
});
