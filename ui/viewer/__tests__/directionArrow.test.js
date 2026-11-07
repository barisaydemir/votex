import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  DIRECTION_ARROW_GROUP,
  buildDirectionArrow,
  buildDirectionArrows,
  disposeDirectionArrows,
  indicatorColor,
} from "../directionArrow.js";
import { ANOMALY_SIGN_COLORS } from "../../hybrid/structureMeshes.js";
import { installDomStubs, restoreDomStubs } from "../../hybrid/__tests__/helpers/headlessScene.js";

/**
 * directionArrow.test.js — oku iki harita da bu modülden çiziyor.
 *
 * Ölçülenler: uzunluk = verilen gösterim uzunluğu (ölçü değil), yön = verilen
 * birim vektör (koni +Y'den yöne döner), renk TEK kaynaktan
 * (`ANOMALY_SIGN_COLORS`), etiket ok ucunda ve görünür, geçersiz girdide ok YOK.
 */

const SPEC = {
  direction: [0, 0, 1],
  lengthM: 4,
  colorKey: "positive",
  label: "metal 327°/−42° · prob çerçevesi",
  kind: "metal",
};

beforeEach(() => {
  installDomStubs();
});

afterEach(() => {
  restoreDomStubs();
});

describe("ok geometrisi", () => {
  it("şaft ve ok başı verilen uzunluğa oturur; yön +Y'den vektöre döner", () => {
    const arrow = buildDirectionArrow(SPEC);
    const shaft = arrow.getObjectByName("directionArrowShaft");
    const head = arrow.getObjectByName("directionArrowHead");
    const shaftTip = shaft.geometry.getAttribute("position").array;
    // Şaft 0 → 0,78·L
    expect(shaftTip[1]).toBeCloseTo(0, 9);
    expect(shaftTip[4]).toBeCloseTo(4 * 0.78, 6);
    // Koni, uzunluğun ucunda (kendi boyunun yarısı kadar geride).
    expect(head.position.y).toBeCloseTo(4 - (4 * 0.22) / 2, 6);
    // Grup dönüşü: yerel +Y artık verilen yöne bakar.
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(arrow.quaternion);
    expect(up.x).toBeCloseTo(0, 6);
    expect(up.y).toBeCloseTo(0, 6);
    expect(up.z).toBeCloseTo(1, 6);
    // Gösterim uzunluğu işaretlidir: ölçülen mesafe DEĞİL.
    expect(arrow.userData).toMatchObject({ nominalLength: true, lengthM: 4, kind: "metal" });
  });

  it("renk kutupluluk sözlüğünden gelir; açık renk verilirse o kazanır", () => {
    expect(indicatorColor("positive")).toBe(ANOMALY_SIGN_COLORS.positive);
    expect(indicatorColor("negative")).toBe(ANOMALY_SIGN_COLORS.negative);
    const metal = buildDirectionArrow(SPEC);
    expect(metal.getObjectByName("directionArrowHead").material.color.getHex())
      .toBe(ANOMALY_SIGN_COLORS.positive);
    const facing = buildDirectionArrow({ ...SPEC, colorKey: null, color: 0xffd23f });
    expect(facing.getObjectByName("directionArrowHead").material.color.getHex()).toBe(0xffd23f);
  });

  it("etiket ok ucunda ve görünür (derece + çerçeve uyarısı metni taşınır)", () => {
    const arrow = buildDirectionArrow(SPEC);
    const label = arrow.getObjectByName("directionArrowLabel");
    expect(label.visible).toBe(true);
    expect(label.material.map).toBeTruthy();
    // Etiket uçtan biraz ötede, ok başını örtmeden durur.
    expect(label.position.z).toBeGreaterThan(4);
    expect(arrow.userData.label).toContain("prob çerçevesi");
  });

  it("yön ya da uzunluk yoksa ok ÜRETİLMEZ (uydurma ok yok)", () => {
    expect(buildDirectionArrow({ ...SPEC, direction: [0, 0, 0] })).toBeNull();
    expect(buildDirectionArrow({ ...SPEC, direction: null })).toBeNull();
    expect(buildDirectionArrow({ ...SPEC, lengthM: null })).toBeNull();
    expect(buildDirectionArrow({ ...SPEC, lengthM: 0 })).toBeNull();
    // Uzunluk spec'te yoksa seçenekten okunur.
    expect(buildDirectionArrow({ ...SPEC, lengthM: null }, { lengthM: 2 })).not.toBeNull();
  });
});

describe("ok grubu", () => {
  it("birden çok oku tek grupta toplar; bozuk olanı düşürür", () => {
    const group = buildDirectionArrows([SPEC, { ...SPEC, kind: "void", direction: [1, 0, 0] }]);
    expect(group.name).toBe(DIRECTION_ARROW_GROUP);
    expect(group.children).toHaveLength(2);
    expect(group.children.map((c) => c.userData.kind)).toEqual(["metal", "void"]);
    const onlyBad = buildDirectionArrows([{ ...SPEC, direction: null }]);
    expect(onlyBad).toBeNull();
    expect(buildDirectionArrows([])).toBeNull();
    expect(buildDirectionArrows(null)).toBeNull();
  });

  it("temizlik: grup üst öğesinden çıkar (ikinci bir kaldırma yolu yok)", () => {
    const host = new THREE.Group();
    const group = buildDirectionArrows([SPEC]);
    host.add(group);
    expect(host.children).toHaveLength(1);
    disposeDirectionArrows(group);
    expect(host.children).toHaveLength(0);
    // Boş/eksik girdi temizliği patlatmaz.
    expect(() => disposeDirectionArrows(null)).not.toThrow();
  });
});
