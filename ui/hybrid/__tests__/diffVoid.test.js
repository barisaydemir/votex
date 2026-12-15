/**
 * diffVoid.test.js — #10'un hat boyu farkından boşluk (jiroskop yalnız maske).
 *
 * Kilitlenen:
 *  - iki komşu hatta düşüş + yükseliş → tek boşluk, gerçek yerinde;
 *  - boş saha (yalnız gürültü) → hiçbir şey;
 *  - hat başına sabit yön ofseti (ters yürüyüş) kenar ÜRETMEZ;
 *  - tek yanlı basamak (taban kırılması) çift değildir;
 *  - jiroskop sıçraması / dönüş maskelenir, hatları böler;
 *  - tek hatta görülen parça yalnız ADAY;
 *  - metal çevresi kenar aramaz;
 *  - σ cihaz gürültüsünden ölçülür, tabanı DIFF_SIGMA_MIN.
 */
import { describe, expect, it } from "vitest";
import {
  DIFF_NEEDS_POSITION,
  DIFF_SIGMA_MIN,
  diffVoidSceneGaps,
  diffVoidSummaryText,
  diffVoids,
  diffVoidsFromKnots,
  diffVoidsFromPoints,
  diffVoidsUpTo,
  legSegments,
  rowNoiseSigma,
  rowNoiseModel,
  splitLegs,
} from "../diffVoid.js";

function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function gauss(rand) {
  return Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
}

/**
 * Serpantin hatlar: x = hat·ara, y 0→L / L→0. Satır başı 0,036 m (18 Hz, 0,65 m/s).
 * field(x,y) + hat ofseti + gürültü; hatlar arası dönüşte jiroskop 800.
 */
function survey({ lines = 4, L = 12, spacing = 1, noise = 20, seed = 3, field = () => 0, legOffset = () => 0 } = {}) {
  const rand = rng(seed);
  const rows = [];
  const ds = 0.036;
  for (let k = 0; k < lines; k += 1) {
    const x = k * spacing;
    for (let s = 0; s <= L; s += ds) {
      const y = k % 2 ? L - s : s;
      rows.push({ value: 1000 + legOffset(k) + field(x, y) + noise * gauss(rand), gyro: 5 + 3 * rand(), x, y });
    }
    if (k < lines - 1) {
      for (let t = 0; t < 30; t += 1) rows.push({ value: 1000 + 300 * Math.sin(t / 5), gyro: 800, x, y: k % 2 ? 0 : L });
    }
  }
  return rows;
}

const prism = (cx, cy, w, l, amp) => (x, y) => (Math.abs(x - cx) <= w / 2 && Math.abs(y - cy) <= l / 2 ? amp : 0);

describe("diffVoid — fark kenarından boşluk", () => {
  it("komşu hatlarda düşüş + yükseliş → tek boşluk, gerçek yerinde", () => {
    const rows = survey({ field: prism(1.5, 6, 2.2, 3, -120) });
    const out = diffVoids(rows);
    const claimed = out.voids.filter((v) => v.claimed);
    expect(claimed).toHaveLength(1);
    expect(Math.hypot(claimed[0].x - 1.5, claimed[0].y - 6)).toBeLessThan(1);
    expect(claimed[0].lengthM).toBeGreaterThan(2);
    expect(claimed[0].lengthM).toBeLessThan(4.5);
    expect(out.note).toContain("1 boşluk");
  });

  it("boş saha (yalnız gürültü) → hiçbir şey", () => {
    for (const seed of [1, 2, 3, 4]) {
      const out = diffVoids(survey({ seed, noise: 30 }));
      expect(out.voids).toHaveLength(0);
      expect(out.ridges).toHaveLength(0);
    }
  });

  it("artı iz (örgü/tonoz) → artı yapı, boşluk DEĞİL; boşluk da artı yapı üretmez", () => {
    const wall = diffVoids(survey({ field: prism(1.5, 6, 2.2, 3, 120) }));
    const claimed = wall.ridges.filter((v) => v.claimed);
    expect(claimed).toHaveLength(1);
    expect(Math.hypot(claimed[0].x - 1.5, claimed[0].y - 6)).toBeLessThan(1);
    expect(wall.voids.filter((v) => v.claimed)).toHaveLength(0);
    expect(wall.note).toContain("1 artı yapı");
    const hole = diffVoids(survey({ field: prism(1.5, 6, 2.2, 3, -120) }));
    expect(hole.ridges.filter((v) => v.claimed)).toHaveLength(0);
  });

  it("dar artı tepe (genişlik < DIFF_RIDGE_MIN_WIDTH_M) artı yapı sayılmaz", () => {
    const out = diffVoids(survey({ field: prism(1.5, 6, 2.2, 0.6, 150) }));
    expect(out.ridges.filter((v) => v.claimed)).toHaveLength(0);
  });

  it("ters yürüyüşün hat başına sabit ofseti kenar üretmez", () => {
    const out = diffVoids(survey({ legOffset: (k) => (k % 2 ? 300 : -250) }));
    expect(out.segments).toBe(0);
  });

  it("tek yanlı basamak (taban kırılması) çift sayılmaz", () => {
    const step = (x, y) => (y > 6 ? 180 : 0);
    expect(diffVoids(survey({ field: step })).segments).toBe(0);
  });

  it("jiroskop dönüşü maskelenir ve hatları böler", () => {
    const rows = survey({ lines: 3 });
    expect(splitLegs(rows)).toHaveLength(3);
    // tek satırlık sıçrama hattı bölmez (DIFF_GAP_ROWS altında)
    rows[100] = { ...rows[100], gyro: 255, value: 5000 };
    expect(splitLegs(rows)).toHaveLength(3);
    expect(splitLegs(rows).flat()).not.toContain(100);
  });

  it("tek hatta görülen parça yalnız ADAY", () => {
    const rows = survey({ field: prism(0, 6, 0.6, 3, -150) });
    const out = diffVoids(rows);
    expect(out.voids.filter((v) => v.claimed)).toHaveLength(0);
    expect(out.voids.length).toBeGreaterThanOrEqual(1);
  });

  it("metal çevresi kenar aramaz", () => {
    const dipole = (x, y) => {
      const r = Math.hypot(x - 1.5, y - 6);
      return r < 1 ? 2000 * (1 - r) - 600 * Math.max(0, r - 0.4) : 0;
    };
    const out = diffVoids(survey({ field: dipole }));
    expect(out.voids.filter((v) => v.claimed)).toHaveLength(0);
  });

  it("σ cihaz gürültüsünden ölçülür; tabanı DIFF_SIGMA_MIN", () => {
    const rand = rng(9);
    const noisy = Array.from({ length: 4000 }, () => 30 * gauss(rand));
    expect(rowNoiseSigma(noisy)).toBeGreaterThan(25);
    expect(rowNoiseSigma(noisy)).toBeLessThan(35);
    expect(rowNoiseSigma(new Array(100).fill(7))).toBe(DIFF_SIGMA_MIN);
    // Yinelenen okuma (kanal aynı değeri 4 satır tutuyor) σ'yı düşürmez.
    const held = noisy.flatMap((v) => [v, v, v, v]);
    expect(rowNoiseSigma(held)).toBeGreaterThan(25);
  });

  it("hat içi iniş-çıkış eğimi (metal kanadı) σ'yı şişirmez — ikinci fark", () => {
    // Sabit eğim tek farka yalnız sabit kayma ekler (MAD medyana göre, etkilenmez);
    // kanat ise İNİP ÇIKAR: tek fark ±27 iki tepeli olur, MAD şişer. İkinci fark
    // yalnız dönüm noktasında görür.
    const rand = rng(11);
    const noise = Array.from({ length: 3000 }, () => 30 * gauss(rand));
    const ramp = noise.map((v, k) => v + 3 * (100 - Math.abs((k % 200) - 100))); // üçgen, eğim ±3/satır
    const flat = rowNoiseModel(noise);
    const tilted = rowNoiseModel(ramp);
    expect(Math.abs(tilted.sigma - flat.sigma)).toBeLessThan(1);
    expect(Math.abs(tilted.rho - flat.rho)).toBeLessThan(0.05);
  });

  it("kısa hat kenar aramaz", () => {
    const rows = survey({ lines: 1, L: 2, field: prism(0, 1, 1, 0.8, -200) });
    expect(legSegments(rows, splitLegs(rows)[0], 20).segments).toHaveLength(0);
  });
});

describe("diffVoid — uygulama girişleri", () => {
  const field = prism(1.5, 6, 2.2, 3, -120);

  it("jiroskop olmadan da serpantin dönüşü hattı böler (yön 60°+)", () => {
    const rows = survey({ lines: 3 }).filter((r) => r.gyro < 100).map((r) => ({ ...r, gyro: null }));
    // Hatlar arası 1 m yan adım kendi kısa parçasıdır (kenar araması 3 m altını atlar).
    const long = splitLegs(rows).filter((leg) => leg.length > 100);
    expect(long).toHaveLength(3);
    for (const leg of long) expect(new Set(leg.map((i) => rows[i].x)).size).toBe(1);
  });

  it("kayıt yolu: ham satır + ölçülmüş düğümlerden ara değer, düğüm dışı konumsuz", () => {
    const rows = survey({ field });
    const knots = rows
      .map((r, row) => ({ row, x: r.x, y: r.y }))
      .filter((k, i) => i % 18 === 0 && rows[k.row].gyro < 100);
    const out = diffVoidsFromKnots({ values: rows.map((r) => r.value), gyros: rows.map((r) => r.gyro), knots });
    const claimed = out.voids.filter((v) => v.claimed);
    expect(claimed).toHaveLength(1);
    expect(Math.hypot(claimed[0].x - 1.5, claimed[0].y - 6)).toBeLessThan(1);
    expect(Number.isInteger(claimed[0].lastOrder)).toBe(true);
  });

  it("nokta yolu: yalnız satır damgalı ölçülmüş nokta; filled girmez; sıra row'dan", () => {
    const rows = survey({ field });
    const points = rows.map((r, i) => ({ x: r.x, y: r.y, magnetic: r.value, mag: [r.gyro, 0, 0], row: i }));
    const a = diffVoidsFromPoints(points);
    const b = diffVoidsFromPoints([...points].reverse());
    expect(a.voids.filter((v) => v.claimed)).toHaveLength(1);
    expect(b.voids.filter((v) => v.claimed)).toHaveLength(1);
    expect(diffVoidsFromPoints(points.map((p) => ({ ...p, filled: true }))).legs).toBe(0);
  });

  it("sıra ızgarası (adım sırası, satır damgası yok) boşluk ÜRETMEZ, sebebi yazar", () => {
    const rows = survey({ field });
    const steps = rows.map((r, i) => ({ x: r.x, y: r.y, magnetic: r.value, step: i }));
    const out = diffVoidsFromPoints(steps);
    expect(out.voids).toEqual([]);
    expect(out.blocked).toBe(DIFF_NEEDS_POSITION);
    expect(diffVoidSummaryText(out)).toBe(`boşluk (fark kenarı): çizilmez — ${DIFF_NEEDS_POSITION}`);
  });

  it("oynatma süzgeci: kutu iddia sırasına varınca görünür", () => {
    const out = diffVoids(survey({ field }));
    const v = out.voids.find((x) => x.claimed);
    expect(diffVoidsUpTo(out, v.lastOrder - 1).voids.some((x) => x.claimed)).toBe(false);
    expect(diffVoidsUpTo(out, v.lastOrder).voids.some((x) => x.claimed)).toBe(true);
    expect(diffVoidsUpTo(out, null)).toBe(out);
  });

  it("sahne kutusu ızgara tabanından metre; aday çizilmez; satır metni", () => {
    const result = {
      sigma: 29.6,
      voids: [
        { x: 3, y: 7, widthM: 2, lengthM: 3, legs: 2, claimed: true },
        { x: 9, y: 9, widthM: 1, lengthM: 1, legs: 1, claimed: false },
      ],
    };
    expect(diffVoidSceneGaps(result, { x: 1, y: 2 })).toEqual([
      { x: 2, z: 5, widthM: 2, lengthM: 3, legs: 2, source: "diffVoid", kind: "void" },
    ]);
    expect(diffVoidSceneGaps(result, null)).toEqual([]);
    expect(diffVoidSummaryText(result)).toBe("boşluk (fark kenarı): 1 · 1 tek hat adayı · σ 30");
  });
});
