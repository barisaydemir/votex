import { describe, expect, it } from "vitest";
import { GUIDANCE_NO_RANGE, guidanceModel, targetLockBadge } from "../targetGuidance.js";

/** Ölçülmüş ba: harita düzleminde +x'e bakan cihaz. */
const FACING_EAST = { ok: true, direction: [1, 0, 0], label: "%100 doğu", deg: 0 };

/** Menzil RF ölçülmedi (sebebiyle), tespit yine de var. */
const detNoRange = () => ({
  type: "metal",
  label: "Metal",
  range: {
    ok: false,
    bearingDeg: null,
    rangeM: null,
    text: "",
    reason: "menzil ölçülmedi",
  },
});

describe("cihaz–obje yakınlığı — menzil yokken satır susmaz", () => {
  it("guidanceModel menzil yoksa ÖLÇÜLMÜŞ cihaz–obje uzaklığını yazar", () => {
    const model = guidanceModel({
      detection: detNoRange(),
      facing: FACING_EAST,
      proximityM: 3.4,
    });
    expect(model.visible).toBe(true);
    expect(model.distanceM).toBe(3.4);
    expect(model.text).toContain("cihaz–obje 3,4 m · orta");
    // RF menzilinin sebebi de satırda kalır (ikisi birlikte, uydurma yok).
    expect(model.text).toContain("menzil ölçülmedi");
  });

  it("RF menzili ölçüldüyse menzil kazanır (ikinci sayı yazılmaz)", () => {
    const det = detNoRange();
    det.range = { ok: true, bearingDeg: 0, rangeM: 5, text: "bana 5 m" };
    const model = guidanceModel({ detection: det, facing: FACING_EAST, proximityM: 3.4 });
    expect(model.distanceM).toBe(5);
    expect(model.text).toContain("bana 5 m");
    expect(model.text).not.toContain("cihaz–obje");
  });

  it("ne menzil ne yakınlık ölçülmüşse \"menzil ölçülmedi\" yazar", () => {
    const model = guidanceModel({ detection: detNoRange(), facing: FACING_EAST });
    expect(model.distanceM).toBeNull();
    expect(model.text).toContain(GUIDANCE_NO_RANGE);
  });

  it("rozet menzil yokken cihaz–obje metresini, menzil varken menzili yazar", () => {
    const model = { visible: true, relativeDeg: 30, distanceM: null, text: "", alert: null };
    const lock = {
      ok: true,
      key: "Metal|map|1|2",
      name: "Metal",
      position: { frame: "map", x: 1, z: 2 },
    };
    const byProximity = targetLockBadge({ model, lock, proximityM: 3.4 });
    expect(byProximity.text).toContain("cihaz–obje 3,4 m · orta");
    const byRange = targetLockBadge({
      model: { ...model, distanceM: 5 },
      lock,
      proximityM: 3.4,
    });
    expect(byRange.text).toContain("5 m");
    expect(byRange.text).not.toContain("cihaz–obje");
  });
});
