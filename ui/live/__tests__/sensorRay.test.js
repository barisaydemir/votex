import { describe, expect, it } from "vitest";
import {
  PROXIMITY_MID_M,
  PROXIMITY_NEAR_M,
  SENSOR_RAY_NAME,
  proximityMetres,
  proximityText,
  proximityWord,
  sensorRayModel,
} from "../sensorRay.js";

describe("sensorRay — sensör ucu ↔ hedef ışını ve cihaz–obje yakınlığı", () => {
  it("iki ölçülmüş noktadan uzunluğu ve metni üretir", () => {
    const model = sensorRayModel({
      probe: { x: 0, y: 1, z: 0 },
      target: { x: 0, y: 1, z: 3.4 },
    });
    expect(model.ok).toBe(true);
    expect(model.lengthM).toBe(3.4);
    expect(model.text).toBe("cihaz–obje 3,4 m · orta");
    expect(model.from).toEqual({ x: 0, y: 1, z: 0 });
    expect(model.to).toEqual({ x: 0, y: 1, z: 3.4 });
    expect(model.reason).toBeNull();
  });

  it("hedef okunamazsa ışın YOK — sebep yazar, sayı uydurmaz", () => {
    const model = sensorRayModel({ probe: { x: 0, y: 1, z: 0 }, target: null });
    expect(model.ok).toBe(false);
    expect(model.lengthM).toBeNull();
    expect(model.text).toBe("");
    expect(model.reason).toContain("hedef");
  });

  it("sensör ucu okunamazsa ışın YOK — sebep ucu söyler", () => {
    const model = sensorRayModel({
      probe: { x: null, y: 1, z: 0 },
      target: { x: 0, y: 1, z: 3 },
    });
    expect(model.ok).toBe(false);
    expect(model.reason).toContain("sensör");
  });

  it("yakınlık sözcüğü TEK eşikten: yakın · orta · uzak", () => {
    expect(PROXIMITY_NEAR_M).toBe(2);
    expect(PROXIMITY_MID_M).toBe(8);
    expect(proximityWord(1.2)).toBe("yakın");
    expect(proximityWord(2)).toBe("yakın");
    expect(proximityWord(2.4)).toBe("orta");
    expect(proximityWord(8)).toBe("orta");
    expect(proximityWord(12)).toBe("uzak");
    expect(proximityWord(null)).toBeNull();
    expect(proximityWord(-3)).toBeNull();
  });

  it("metin yoklukta boş; sayı biçimi Türkçe ondalık", () => {
    expect(proximityText(null)).toBe("");
    expect(proximityText(7)).toBe("cihaz–obje 7 m · orta");
    expect(proximityMetres(3.44)).toBe(3.4);
    expect(proximityMetres("")).toBeNull();
    expect(SENSOR_RAY_NAME).toBe("liveSensorRay");
  });
});
