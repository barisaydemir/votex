/**
 * targetLockBadge testleri — SAĞ ÜST rozeti (cihaza göre yön + ok açısı).
 *
 * Sentetik model: `guidanceModel`in kendi alanları (`visible` · `relativeDeg`
 * · `distanceM`) taklit edilir — ölçüm yolu burada yeniden sınanmaz.
 *
 * Kilitlenenler:
 *  1. Sekiz yön sözcüğü aynı tablodan (sağ = +, sol = −).
 *  2. Dikey sözcük yalnız ölçülmüş fark eşiği geçerse.
 *  3. Yön ölçülmediyse ok açısı `null` ve yazı sebebi söyler.
 *  4. Kilit durumu yazıya ve bayrağa geçer; ölçüm yoksa rozet susar.
 */
import { describe, expect, it } from "vitest";

import {
  DEVICE_DIRECTION_SECTORS,
  DEVICE_VERTICAL_MIN_M,
  GUIDANCE_NO_HEADING,
  TARGET_BADGE_NO_TARGET,
  deviceDirectionWord,
  deviceVerticalWord,
  targetLockBadge,
} from "../targetGuidance.js";

const modelAt = (deg, distanceM = 4.2) => ({ visible: true, relativeDeg: deg, distanceM });

describe("deviceDirectionWord — cihaza göre sekiz yön", () => {
  it("sağ pozitif, sol negatif; aynı mutlak açı aynı sözcüğü seçer", () => {
    expect(deviceDirectionWord(0)).toBe("önde");
    expect(deviceDirectionWord(40)).toBe("önde sağda");
    expect(deviceDirectionWord(90)).toBe("sağda");
    expect(deviceDirectionWord(140)).toBe("arkada sağda");
    expect(deviceDirectionWord(180)).toBe("arkada");
    expect(deviceDirectionWord(-140)).toBe("arkada solda");
    expect(deviceDirectionWord(-90)).toBe("solda");
    expect(deviceDirectionWord(-40)).toBe("önde solda");
  });

  it("sektör tablosu artan ve 180'de biter (tek kaynak)", () => {
    const bounds = DEVICE_DIRECTION_SECTORS.map((sector) => sector.maxDeg);
    expect(bounds).toEqual([...bounds].sort((a, b) => a - b));
    expect(bounds[bounds.length - 1]).toBe(180);
  });

  it("ölçülmemiş açıda sözcük yok (önde varsayılmaz)", () => {
    expect(deviceDirectionWord(null)).toBeNull();
    expect(deviceDirectionWord("")).toBeNull();
    expect(deviceDirectionWord("a")).toBeNull();
  });
});

describe("deviceVerticalWord — yalnız ölçülmüş dikey fark", () => {
  it("eşiğin üstünde üstünde/altında, altında sessiz", () => {
    expect(deviceVerticalWord(1.3)).toBe("üstünde");
    expect(deviceVerticalWord(-1.3)).toBe("altında");
    expect(deviceVerticalWord(DEVICE_VERTICAL_MIN_M / 2)).toBeNull();
    expect(deviceVerticalWord(null)).toBeNull();
  });
});

describe("targetLockBadge — sağ üst rozeti", () => {
  it("kilitli hedefte yön + mesafe yazar, ok açısını ölçümden alır", () => {
    const badge = targetLockBadge({
      model: modelAt(53.1, 4.96),
      lock: { ok: true, reason: null },
      verticalOffsetM: 1.34,
    });
    expect(badge.visible).toBe(true);
    expect(badge.locked).toBe(true);
    expect(badge.deg).toBe(53.1);
    expect(badge.words).toBe("önde sağda");
    expect(badge.vertical).toBe("üstünde");
    expect(badge.text).toBe("kilitli · hedef önde sağda · üstünde · 5 m");
  });

  it("kilit bırakıldıysa rozet bunu saklamaz", () => {
    const badge = targetLockBadge({
      model: modelAt(90, 6),
      lock: { ok: false, released: true, reason: "hedef kayboldu — aday 12 m uzakta (> 3 m, kilit bırakıldı)" },
    });
    expect(badge.released).toBe(true);
    expect(badge.locked).toBe(false);
    expect(badge.text).toBe("kilit bırakıldı · hedef sağda · 6 m");
  });

  it("kilit yoksa rozet susar ve sebebi yazar", () => {
    const badge = targetLockBadge({ model: null, lock: { ok: false, reason: "hedef kayboldu — tespit yok (kilit bırakıldı)" } });
    expect(badge.visible).toBe(false);
    expect(badge.text).toBe("");
    expect(badge.reason).toContain("hedef kayboldu");
  });

  it("kilit hiç kurulmadıysa 'obje seçilmedi' der", () => {
    const badge = targetLockBadge({ model: null, lock: null });
    expect(badge.visible).toBe(false);
    expect(TARGET_BADGE_NO_TARGET).toBe("hedef kilidi yok — obje seçilmedi");
  });

  it("yön ölçülmediyse ok açısı null ve yazı sebebi söyler (sayı uydurulmaz)", () => {
    const badge = targetLockBadge({ model: modelAt(null), lock: { ok: true } });
    expect(badge.visible).toBe(true);
    expect(badge.deg).toBeNull();
    expect(badge.text).toBe(`kilitli · ${GUIDANCE_NO_HEADING}`);
    expect(badge.text).not.toContain("°");
  });

  it("mesafe ölçülmediyse metne metre yazılmaz", () => {
    const badge = targetLockBadge({ model: modelAt(0, null), lock: { ok: true } });
    expect(badge.text).toBe("kilitli · hedef önde");
    expect(badge.text).not.toContain(" m");
  });
});
