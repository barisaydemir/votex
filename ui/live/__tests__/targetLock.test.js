/**
 * targetLock testleri — CANLI 3D OBJE KİLİDİ (sentetik fikstür).
 *
 * Kilitlenenler:
 *  1. Kilit yalnız ölçülmüş konumlu adaya takılır; çerçeve karıştırılmaz.
 *  2. Aynı yerde duran aday kilidi korur (numara değişse bile).
 *  3. Sınırı aşan aday kilidi BIRAKIR ve sebep ölçülen mesafeyle yazılır.
 *  4. Ölçüm yoksa sayı uydurulmaz.
 */
import { describe, expect, it } from "vitest";

import {
  TARGET_LOCK_LOST,
  TARGET_LOCK_NONE,
  TARGET_LOCK_MAX_JUMP_M,
  lockFrom,
  lockTarget,
  targetName,
  targetPosition,
  verticalOffsetM,
} from "../targetLock.js";

const MAP_LOCK = Object.freeze({ position: Object.freeze({ frame: "map", x: 2, z: 3 }) });

describe("targetPosition — çerçeve ayrımı", () => {
  it("harita konumu varsa harita çerçevesini döndürür", () => {
    expect(targetPosition({ x: 1, z: 2, scanX: 9, scanY: 9 })).toEqual({ frame: "map", x: 1, z: 2 });
  });

  it("harita konumu yoksa tarama konumunu döndürür", () => {
    expect(targetPosition({ scanX: 4, scanY: 5 })).toEqual({ frame: "scan", x: 4, z: 5 });
  });

  it("konum okunamıyorsa null (0 uydurulmaz)", () => {
    expect(targetPosition({ label: "METAL" })).toBeNull();
    expect(targetPosition({ x: null, z: 2 })).toBeNull();
    expect(targetPosition(null)).toBeNull();
  });

  it("ad yoksa null döner", () => {
    expect(targetName({ label: "METAL" })).toBe("METAL");
    expect(targetName({ label: "" })).toBeNull();
    expect(targetName({})).toBeNull();
  });
});

describe("lockFrom — seçilen objeyi kilide çevir", () => {
  it("ölçülmüş konumu olan seçimi kilide çevirir", () => {
    const lock = lockFrom({ x: 4, z: 5, label: "METAL" });
    expect(lock.position).toEqual({ frame: "map", x: 4, z: 5 });
    expect(lock.name).toBe("METAL");
    // Kurulan kilit sonraki turda kendini korur (a-ynı obje, 0,5 m kayma).
    const kept = lockTarget({ previous: lock, detections: [{ x: 4.4, z: 5.2, label: "METAL" }] });
    expect(kept.ok).toBe(true);
    expect(kept.index).toBe(0);
  });

  it("konumu okunamayan seçimde kilit kurulmaz (yer uydurulmaz)", () => {
    expect(lockFrom({ label: "METAL" })).toBeNull();
    expect(lockFrom(null)).toBeNull();
  });
});

describe("lockTarget — kilidi aynı objede tut", () => {
  it("kilit yoksa 'obje seçilmedi' der ve aday uydurmaz", () => {
    const lock = lockTarget({ detections: [{ x: 1, z: 1, label: "METAL" }] });
    expect(lock.ok).toBe(false);
    expect(lock.locked).toBe(false);
    expect(lock.released).toBe(false);
    expect(lock.reason).toBe(TARGET_LOCK_NONE);
  });

  it("numara değişse de aynı yerdeki aday kilidi korur", () => {
    const lock = lockTarget({
      previous: { position: { frame: "map", x: 2, z: 3 } },
      detections: [
        { x: 20, z: 20, label: "BOŞLUK" },
        { x: 2.4, z: 3.1, label: "METAL" },
      ],
    });
    expect(lock.ok).toBe(true);
    expect(lock.locked).toBe(true);
    expect(lock.index).toBe(1);
    expect(lock.name).toBe("METAL");
    expect(lock.movedM).toBeLessThan(TARGET_LOCK_MAX_JUMP_M);
    expect(lock.reason).toBeNull();
  });

  it("sınırı aşan aday kilidi bırakır ve sebebi ölçülen mesafeyle yazar", () => {
    const lock = lockTarget({
      previous: { position: { frame: "map", x: 0, z: 0 } },
      detections: [{ x: 12, z: 0, label: "METAL" }],
    });
    expect(lock.ok).toBe(false);
    expect(lock.released).toBe(true);
    expect(lock.movedM).toBe(12);
    expect(lock.reason.startsWith(TARGET_LOCK_LOST)).toBe(true);
    expect(lock.reason).toContain("12 m");
    expect(lock.reason).toContain("> 3 m");
  });

  it("tespit listesi boşsa 'tespit yok' diyerek bırakır", () => {
    const lock = lockTarget({ previous: MAP_LOCK, detections: [] });
    expect(lock.released).toBe(true);
    expect(lock.reason.startsWith(TARGET_LOCK_LOST)).toBe(true);
    expect(lock.reason).toContain("tespit yok");
  });

  it("başka çerçevedeki aday kilide eşleşmez", () => {
    const lock = lockTarget({
      previous: { position: { frame: "map", x: 2, z: 3 } },
      detections: [{ scanX: 2, scanY: 3, label: "METAL" }],
    });
    expect(lock.ok).toBe(false);
    expect(lock.released).toBe(true);
    expect(lock.reason).toContain("harita çerçevesinde");
  });
});

describe("verticalOffsetM — yalnız ölçülmüş dikey fark", () => {
  it("hedef üstteyse pozitif, alttaysa negatif döner", () => {
    expect(verticalOffsetM({ probe: { y: 0 }, target: { y: 1.34 } })).toBe(1.3);
    expect(verticalOffsetM({ probe: { y: 0.5 }, target: { y: -0.8 } })).toBe(-1.3);
  });

  it("iki uçtan biri okunamıyorsa null (uydurma 0 yok)", () => {
    expect(verticalOffsetM({ probe: { y: 0 } })).toBeNull();
    expect(verticalOffsetM({ target: { y: 1 } })).toBeNull();
  });
});
