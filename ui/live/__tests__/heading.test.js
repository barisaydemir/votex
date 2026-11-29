import { describe, expect, it } from "vitest";
import {
  HEADING_FRAME_NOTE,
  HEADING_LENGTH_SHARE,
  HEADING_MIN_FIELD_DC,
  headingEvidence,
  headingIndicator,
  tiltCompensatedHeading,
} from "../heading.js";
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
    expect(tiltCompensatedHeading({ acc: [0, 0, 1000], mag: [300, 0, 0] })).toBe(0);
    expect(tiltCompensatedHeading({ acc: [0, 0, 1000], mag: [0, 300, 0] })).toBe(90);
    expect(tiltCompensatedHeading({ acc: [0, 0, 1000], mag: [-300, 0, 0] })).toBe(180);
    expect(tiltCompensatedHeading({ acc: [0, 0, 1000], mag: [0, -300, 0] })).toBe(270);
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
    expect(out.deg).toBe(53);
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

describe("headingIndicator — çizim sözleşmesi", () => {
  it("kanıt varsa yön/derece/etiket/gösterim uzunluğu üretir", () => {
    const out = headingIndicator(compassSamples(53), { referenceM: 20 });
    expect(out.ok).toBe(true);
    expect(out.deg).toBe(53);
    expect(out.label).toBe(`53° · ${HEADING_FRAME_NOTE}`);
    expect(out.label).toContain("manyetik kuzey");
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
