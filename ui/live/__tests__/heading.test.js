import { describe, expect, it } from "vitest";
import {
  HEADING_FRAME_NOTE,
  HEADING_LENGTH_SHARE,
  HEADING_MIN_FIELD_DC,
  HEADING_JUMP_DEG,
  HEADING_JUMP_MIN_SAMPLES,
  HEADING_SAMPLE_LIMIT,
  headingDrawKey,
  headingStepDeg,
  headingEvidence,
  headingIndicator,
  headingSampleFromRow,
  manualDeviceFacing,
  tiltCompensatedHeading,
} from "../heading.js";
// PUSULA BAŞI aynı kuralı okumak zorunda: işaret anlaşmazlığı ölçülmüştü
// (`reports/canli-sinyal/yon-tersligi.md`: aynı girdi 53° ↔ 307°).
import { tiltCompensatedHeading as compassHeading } from "../../device/magneticPosition.js";
import { anomalySamples, compassSamples } from "../../hybrid/__tests__/helpers/headingSamples.js";

/**
 * heading.test.js — GERÇEK BAŞ (yönelim) ölçümü ve kanıt kapısı.
 *
 * Kilitlenen iddialar:
 *  - Baş `atan2(mag·yh, mag·xh)`dir: eğim telafili, 0° = +x, saat yönünde.
 *  - Yerçekimi tek başına yaw vermez; anomali kanalı (DC'siz) pusula sayılmaz.
 *  - Kapı ÖLÇER: pusula alanı, yerçekimi referansı, tekrarlanabilirlik.
 *  - Kanıt yoksa ok çizilmez ve sebep ölçülen sayıyı taşır.
 */

describe("tiltCompensatedHeading — eğim telafili baş", () => {
  it("düz zeminde yatay manyetik yönü dereceye çevirir (0° = +x)", () => {
    // 0.4.803: `acc` = YERÇEKİMİ (aşağı); model yukarıyı tersinden alır.
    // Kuzeyin cihaz çerçevesindeki bileşeni (cosψ, −sinψ): ψ = cihaz +x'in azimutu.
    expect(tiltCompensatedHeading({ acc: [0, 0, 1000], mag: [300, 0, 0] })).toBe(0);
    expect(tiltCompensatedHeading({ acc: [0, 0, 1000], mag: [0, 300, 0] })).toBe(270);
    expect(tiltCompensatedHeading({ acc: [0, 0, 1000], mag: [-300, 0, 0] })).toBe(180);
    expect(tiltCompensatedHeading({ acc: [0, 0, 1000], mag: [0, -300, 0] })).toBe(90);
  });

  it("EĞİM TELAFİSİ: cihaz yatıkken de aynı yönü verir", () => {
    // Yerçekimi yatıksa (pitch/roll) manyetik vektörün yatay izdüşümü alınır;
    // ham açı kayar ama telafili baş AYNI kalır.
    const flat = tiltCompensatedHeading({ acc: [0, 0, 1000], mag: [300, 0, 0] });
    const pitched = tiltCompensatedHeading({ acc: [0, 600, 800], mag: [300, 0, 0] });
    const rolled = tiltCompensatedHeading({ acc: [600, 0, 800], mag: [300, 0, 180] });
    expect(pitched).toBe(flat);
    expect(rolled).toBe(flat);
  });

  it("yerçekimine paralel manyetik vektör ve okunamayan üçlü baş ÜRETMEZ", () => {
    expect(tiltCompensatedHeading({ acc: [0, 0, 1000], mag: [0, 0, 300] })).toBeNull();
    expect(tiltCompensatedHeading({ acc: [1000, 0, 0], mag: [300, 0, 0] })).toBeNull();
    expect(tiltCompensatedHeading({ acc: [0, 0, 1000], mag: null })).toBeNull();
    expect(tiltCompensatedHeading(null)).toBeNull();
  });
});

describe("headingEvidence — pusula alanı / yerçekimi / tekrarlanabilirlik", () => {
  it("pusula gibi davranan akışta KANIT tamamdır ve baş raporlanır", () => {
    const out = headingEvidence(compassSamples(53));
    expect(out.ok).toBe(true);
    // Ham pusula açısı = cihaz +x'in azimutu; gösterim ekseni +y olduğu için
    // EKRAN yönü `deg + HEADING_DEVICE_AXIS_DEG`dir (53°).
    expect(out.deg).toBe(323);
    expect(out.reason).toBeNull();
    expect(out.gates).toEqual({ field: true, gravity: true });
    expect(out.dcRatio).toBeGreaterThanOrEqual(HEADING_MIN_FIELD_DC);
    expect(out.gravityCv).toBe(0);
    expect(out.spreadDeg).toBe(0);
  });

  it("manyetik kanal DC taşımıyorsa (anomali) pusula SAYILMAZ", () => {
    const out = headingEvidence(anomalySamples());
    expect(out.ok).toBe(false);
    expect(out.gates.field).toBe(false);
    expect(out.dcRatio).toBeLessThan(HEADING_MIN_FIELD_DC);
    // Pusulasız cihazda yokluk ARIZA gibi yazılmaz: harita cihaz çerçevesinde.
    expect(out.reason).toContain("cihazda pusula yok");
    expect(out.reason).toContain("harita çerçevesine göre");
    expect(out.deviceFrame).toBe(true);
    // Ölçülen oran sebebe yazılır (uydurma cümle değil).
    expect(out.reason).toContain(String(out.dcRatio).replace(".", ","));
  });

  it("ivme üçlüsü yoksa ya da yerçekimi sabit değilse eğim referansı reddedilir", () => {
    const noAcc = compassSamples(90).map((s) => ({ mag: s.mag }));
    const a = headingEvidence(noAcc);
    expect(a.ok).toBe(false);
    expect(a.gates).toEqual({ field: true, gravity: false });
    expect(a.reason).toContain("yerçekimi referansı geçersiz");
    expect(a.reason).toContain("ivmeölçer üçlüsü yok");
    // Sallanan ivme (1G DEĞİL): CV eşiği aşılır ve ölçülen yüzde yazılır.
    const shaky = compassSamples(90).map((s, i) => ({
      mag: s.mag,
      acc: [0, 0, i % 2 === 0 ? 600 : 1600],
    }));
    const b = headingEvidence(shaky);
    expect(b.gates.gravity).toBe(false);
    expect(b.reason).toContain("|g| CV %");
  });

  it("her yöne dönen alan (DC yok) yayılımıyla birlikte reddedilir", () => {
    // Pusula alanı gibi görünse de yön her örnekte değişiyorsa DC baskın değildir:
    // ölçülen yayılım raporlanır, kapı kapalı kalır (ikinci bir eşik YOK).
    let seed = 3;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const wild = Array.from({ length: 24 }, () => {
      const rad = (rnd() * 360 * Math.PI) / 180;
      return { acc: [0, 0, 1000], mag: [500 * Math.cos(rad), 500 * Math.sin(rad), 0] };
    });
    const out = headingEvidence(wild);
    expect(out.ok).toBe(false);
    expect(out.gates.field).toBe(false);
    expect(out.spreadDeg).toBeGreaterThan(60);
    expect(out.reason).toContain("cihazda pusula yok");
  });

  it("örnek yetmezse kanıt kurulmaz (tek örnek yayılım/DC taşımaz)", () => {
    const out = headingEvidence(compassSamples(10, { count: 3 }));
    expect(out.ok).toBe(false);
    expect(out.gates.field).toBe(false);
    expect(out.reason).toBe("kanıt için örnek yetmiyor (3 < 12)");
  });

  it("boş/bozuk girdi hata atmaz, sebep yazar", () => {
    for (const input of [null, undefined, [], "baş", [{ mag: [1, 2] }]]) {
      const out = headingEvidence(input);
      expect(out.ok).toBe(false);
      expect(typeof out.reason).toBe("string");
      expect(out.reason.length).toBeGreaterThan(0);
    }
  });
});

/** Gerçek 12 kanallı akış satırı: #1–#3 ivme, #4–#6 B, #7–#9 pusula, #10–#12 diğer. */
function deviceRow(deg) {
  // `deg` = EKRANDAKİ cihaz yönü. Pusula üçlüsü cihaz +x'in azimutudur:
  // ψ = deg − 90°, kuzey bileşeni (cosψ, −sinψ) — 0.4.803 fiziği.
  const psi = ((deg - 90) * Math.PI) / 180;
  return [0, 0, 1050, 12, 13, 14, 250 * Math.cos(psi), -250 * Math.sin(psi), 0, 853, 0, 149];
}

describe("headingSampleFromRow — 12 kanallı satırdan baş örneği", () => {
  it("ivme #1–#3 ve pusula #7–#9 örneği üretir; B/anomali sütunları pusula SAYILMAZ", () => {
    const sample = headingSampleFromRow(deviceRow(53));
    expect(sample.acc).toEqual([0, 0, 1050]);
    expect(sample.mag[0]).toBeCloseTo(250 * Math.cos(((-37) * Math.PI) / 180), 9);
    expect(sample.mag[1]).toBeCloseTo(-250 * Math.sin(((-37) * Math.PI) / 180), 9);
    expect(sample.mag[2]).toBe(0);
  });

  it("satır eksik/bozuksa örnek ÜRETMEZ (uydurma örnek yok)", () => {
    expect(headingSampleFromRow(null)).toBeNull();
    expect(headingSampleFromRow([0, 0, 1050, 1, 2, 3, 4, 5])).toBeNull();
    expect(headingSampleFromRow([0, 0, 1050, 1, 2, 3, null, 5, 0])).toBeNull();
    expect(headingSampleFromRow([0, 0, 1050, 1, 2, 3, "x", 5, 0])).toBeNull();
  });

  it("halka KAPIYI geçer ve satırın açısını verir (sentetik 12 kanallı satır)", () => {
    const ring = Array.from({ length: HEADING_SAMPLE_LIMIT }, () => headingSampleFromRow(deviceRow(53)));
    const out = headingIndicator(ring, { referenceM: 20 });
    expect(out.ok).toBe(true);
    expect(out.deg).toBe(53);
    expect(out.reason).toBeNull();
  });

  it("TEK İŞARET: canlı baş · pusula başı · tiltCompensatedHeading aynı açıyı okur", () => {
    for (const deg of [0, 53, 90, 180, 206]) {
      const row = deviceRow(deg);
      const sample = headingSampleFromRow(row);
      const ring = Array.from({ length: HEADING_SAMPLE_LIMIT }, () => sample);
      const live = headingIndicator(ring, { referenceM: 20 });
      const compass = compassHeading(sample.acc, sample.mag);
      // TEK İŞARET: pusula HAM açısı ψ = deg − 90°; ekran yönü ψ + 90° = deg.
      expect(live.deg, `${deg}° canlı baş`).toBeCloseTo(deg, 1);
      expect(compass.ok, `${deg}° pusula kapısı`).toBe(true);
      // `compassHeading`/`tiltCompensatedHeading` (cihaz modülü) EKRAN açısını
      // verir: ham ψ + HEADING_DEVICE_AXIS_DEG = deg.
      expect(compass.headingDeg, `${deg}° pusula başı`).toBeCloseTo(deg, 1);
    }
  });
});

describe("headingDrawKey — çizim anahtarı (baş değişince tazele)", () => {
  it("ölçülen başta açıyı taşır; aynı açı AYNI anahtar (çizim yok)", () => {
    expect(headingDrawKey({ ok: true, deg: 53 })).toBe("ok:53.0");
    expect(headingDrawKey({ ok: true, deg: 53.04 })).toBe("ok:53.0");
    expect(headingDrawKey({ ok: true, deg: 233 })).toBe("ok:233.0");
  });

  it("kapı düşünce sebep anahtara girer (ölçüm yok çizilir), ölçüm yokken 'none'", () => {
    expect(headingDrawKey({ ok: false, deg: null, reason: "pusula yok" })).toBe("no:pusula yok");
    expect(headingDrawKey(null)).toBe("none");
    expect(headingDrawKey(undefined)).toBe("none");
    expect(headingDrawKey({ ok: true, deg: null })).toBe("no:");
  });
});

describe("headingIndicator — çizim sözleşmesi", () => {
  it("kanıt varsa yön/derece/etiket/gösterim uzunluğu üretir", () => {
    const out = headingIndicator(compassSamples(53), { referenceM: 20 });
    expect(out.ok).toBe(true);
    expect(out.deg).toBe(53);
    expect(out.label).toBe(`53° · ${HEADING_FRAME_NOTE}`);
    expect(out.label).toContain("cihaz yönü");
    // 0° = +x (sağ) kuralı: yön 2B haritanın/cetvelin diliyle aynı.
    expect(out.direction[0]).toBeCloseTo(Math.cos((53 * Math.PI) / 180), 9);
    expect(out.direction[1]).toBe(0);
    expect(out.direction[2]).toBeCloseTo(Math.sin((53 * Math.PI) / 180), 9);
    expect(out.lengthM).toBeCloseTo(20 * HEADING_LENGTH_SHARE, 3);
  });

  it("kanıt yoksa ok yok: çizim alanları boş, sebep ölçülen ölçüyü taşır", () => {
    const out = headingIndicator(anomalySamples(), { referenceM: 20 });
    expect(out.ok).toBe(false);
    expect(out.deg).toBeNull();
    expect(out.direction).toBeNull();
    expect(out.label).toBeNull();
    // Uzunluk yalnız referanstan türer; ok çizilmese de gösterim uzunluğu bilinir.
    expect(out.lengthM).toBeCloseTo(20 * HEADING_LENGTH_SHARE, 3);
    expect(out.reason).toBe(headingEvidence(anomalySamples()).reason);
  });

  it("referans yoksa gösterim uzunluğu uydurulmaz", () => {
    expect(headingIndicator(compassSamples(53), {}).lengthM).toBeNull();
    expect(headingIndicator(compassSamples(53), { referenceM: null }).lengthM).toBeNull();
  });
});

describe("manualDeviceFacing — elle girilen cihaz yönü (ÖLÇÜM değil)", () => {
  it("girilen açıyı sahne sözleşmesine çevirir ve DOĞRULANMADI etiketi taşır", () => {
    const facing = manualDeviceFacing(270, { referenceM: 20 });
    expect(facing).toMatchObject({
      ok: true,
      manual: true,
      deg: 270,
      reason: null,
      compassDeg: null,
    });
    expect(facing.direction[0]).toBeCloseTo(0, 9);
    expect(facing.direction[1]).toBe(0);
    expect(facing.direction[2]).toBeCloseTo(-1, 9);
    expect(facing.label).toBe("270° · elle girildi — doğrulanmadı");
    expect(facing.lengthM).toBeCloseTo(20 * HEADING_LENGTH_SHARE, 3);
  });

  it("360→0, taşan açı normalleşir; boş/sayı olmayan girdi yön üretmez", () => {
    expect(manualDeviceFacing(360).deg).toBe(0);
    expect(manualDeviceFacing(360).label).toContain("0°");
    expect(manualDeviceFacing(-90).deg).toBe(270);
    expect(manualDeviceFacing("")).toBeNull();
    expect(manualDeviceFacing(null)).toBeNull();
    expect(manualDeviceFacing("x")).toBeNull();
    // Ölçüm sözleşmesi taklit edilmez: pusula açısı/kapı ölçüleri YOK.
    expect(manualDeviceFacing(90).compassDeg).toBeNull();
    expect(manualDeviceFacing(90).spreadDeg).toBeNull();
  });

  it("çizim anahtarı açıyı taşır: elle yön değişince sahne tazelenir", () => {
    expect(headingDrawKey(manualDeviceFacing(270))).toBe("ok:270.0");
    expect(headingDrawKey(manualDeviceFacing(270))).not.toBe(headingDrawKey(manualDeviceFacing(90)));
  });
});

describe("baş sıçraması — pencere sıfırlama (0.4.794)", () => {
  // `deg` = HAM pusula açısı (cihaz +x azimutu). Sıçrama/eşik kararları ham
  // açıyla karşılaştırılır; ekran yönü ayrıca +90° taşır.
  const rowAt = (deg, field = 250) => {
    const rad = (deg * Math.PI) / 180;
    return [0, 0, 1050, 10, 10, 10, field * Math.cos(rad), -field * Math.sin(rad), 0, 853, 0, 149];
  };
  const samplesAt = (deg, n) => {
    const out = [];
    for (let i = 0; i < n; i += 1) out.push(headingSampleFromRow(rowAt(deg)));
    return out;
  };

  it("headingStepDeg: en kısa yay (0..180), sarmada doğru, ölçü yoksa null", () => {
    expect(headingStepDeg(53, 233)).toBe(180);
    expect(headingStepDeg(233, 53)).toBe(180);
    expect(headingStepDeg(350, 10)).toBe(20);
    expect(headingStepDeg(10, 350)).toBe(20);
    expect(headingStepDeg(53, 53)).toBe(0);
    expect(headingStepDeg(null, 53)).toBeNull();
    expect(headingStepDeg(53, null)).toBeNull();
  });

  it("sıçrama eşiği: 60°'nin üstü sıçrama, altı normal dönüş", () => {
    expect(HEADING_JUMP_DEG).toBe(60);
    expect(headingStepDeg(53, 120) > HEADING_JUMP_DEG).toBe(true);
    expect(headingStepDeg(53, 100) > HEADING_JUMP_DEG).toBe(false);
  });

  it("hızlı kanıt: 6 örnek yeter (alan/yerçekimi kapıları aynı), 12 örnekte katı eşik", () => {
    const six = samplesAt(233, HEADING_JUMP_MIN_SAMPLES);
    const fast = headingEvidence(six, { minSamples: HEADING_JUMP_MIN_SAMPLES });
    expect(fast.ok).toBe(true);
    expect(Math.abs(fast.deg - 233)).toBeLessThanOrEqual(1);
    expect(fast.minSamples).toBe(6);
    // Aynı 6 örnek KATI eşikte reddedilir (sıçrama yoksa örnek sayısı hâlâ 12).
    const strict = headingEvidence(six);
    expect(strict.ok).toBe(false);
    expect(strict.reason).toContain("6 < 12");
    // 5 örnek hızlı eşikte de reddedilir (asgari sayı korunur).
    const five = headingEvidence(samplesAt(233, 5), { minSamples: HEADING_JUMP_MIN_SAMPLES });
    expect(five.ok).toBe(false);
    expect(five.reason).toContain("5 < 6");
  });

  it("hızlı kanıt ALAN kapısını gevşetmez: pusulasız alan (DC/SD düşük) yine reddedilir", () => {
    // Sıfır ortalamalı anomali kanalı: |ort|/SD ≈ 0 → kapı düşer.
    const noisy = [];
    for (let i = 0; i < HEADING_JUMP_MIN_SAMPLES; i += 1) {
      noisy.push(headingSampleFromRow([0, 0, 1050, 10, 10, 10, i % 2 ? 300 : -300, 0, 0, 853, 0, 149]));
    }
    const evidence = headingEvidence(noisy, { minSamples: HEADING_JUMP_MIN_SAMPLES });
    expect(evidence.ok).toBe(false);
    expect(evidence.gates.field).toBe(false);
  });

  it("headingIndicator hızlı eşiği geçirir (etiket ve yön aynı kuraldan)", () => {
    const six = samplesAt(233, HEADING_JUMP_MIN_SAMPLES);
    const fast = headingIndicator(six, { minSamples: HEADING_JUMP_MIN_SAMPLES });
    expect(fast.ok).toBe(true);
    expect(fast.label).toContain("323°");
    expect(fast.direction[0]).toBeCloseTo(Math.cos((323 * Math.PI) / 180), 2);
    expect(headingIndicator(six).ok).toBe(false);
  });
});
