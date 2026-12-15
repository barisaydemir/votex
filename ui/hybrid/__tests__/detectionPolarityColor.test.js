import { describe, expect, it } from "vitest";
import {
  ANOMALY_SIGN_COLORS,
  STRUCTURE_COLORS,
  detectionBodyColor,
} from "../structureMeshes.js";
import { buildStructureDetections } from "../structureTiers.js";

/**
 * ÖLÇÜLEN KUTUPLULUK → RENK (operatör kuralı: negatif MAVİ, pozitif KIRMIZI).
 *
 * Ölçülen iddialar:
 *  - Motor tespitin geldiği kümenin z-skor İŞARETİNİ taşır (`det.sign`) —
 *    tür sözlüğü bunu kapsayamaz (oda da tünel de negatif olabilir).
 *  - Renk kuralı TEK fonksiyondadır ve türden bağımsızdır: aynı TÜR iki
 *    kutuplulukta iki farklı renk alır.
 *  - İmzasız (eski/elle kurulmuş) kayıtta renk UYDURULMAZ: tür rengi kalır.
 * `Number(null) = 0` tuzağı: `sign: null` negatif/pozitif sayılmaz.
 */
const RES = 12;
/** Gerçek kayıt deseni: 500 nT taban ± gürültü + geniş düşük bölge + tek tepe. */
function grid() {
  const cells = [];
  for (let gy = 0; gy < RES; gy += 1) {
    for (let gx = 0; gx < RES; gx += 1) {
      const inDip = gx >= 4 && gx <= 7 && gy >= 4 && gy <= 7;
      const noise = (((gx * 7 + gy * 3) % 5) - 2) * 3;
      cells.push({
        x: gx / RES,
        y: gy / RES,
        gx,
        gy,
        magnetic: inDip ? 300 : gx === 0 && gy === 0 ? 2000 : 500 + noise,
      });
    }
  }
  return cells;
}

describe("detectionBodyColor — kutupluluk kuralı", () => {
  it("negatif MAVİ, pozitif KIRMIZI ve ikisi karışmaz", () => {
    expect(detectionBodyColor({ sign: -1, type: "tunnel" })).toBe(ANOMALY_SIGN_COLORS.negative);
    expect(detectionBodyColor({ sign: 1, type: "metal" })).toBe(ANOMALY_SIGN_COLORS.positive);
    expect(ANOMALY_SIGN_COLORS.negative).toBe(STRUCTURE_COLORS.void);
    expect(ANOMALY_SIGN_COLORS.positive).toBe(STRUCTURE_COLORS.metal);
    const blue = ANOMALY_SIGN_COLORS.negative & 0xff;
    const red = (ANOMALY_SIGN_COLORS.positive >> 16) & 0xff;
    expect(blue).toBeGreaterThan(200);
    expect(red).toBeGreaterThan(200);
  });

  it("renk TÜRDEN bağımsızdır: aynı tür iki kutuplulukta iki renk", () => {
    const negative = detectionBodyColor({ sign: -1, type: "chamber" });
    const positive = detectionBodyColor({ sign: 1, type: "chamber" });
    expect(negative).not.toBe(positive);
    expect(negative).toBe(ANOMALY_SIGN_COLORS.negative);
    expect(positive).toBe(ANOMALY_SIGN_COLORS.positive);
  });

  it("imzasız kayıtta renk uydurulmaz (tür rengi kalır) — `null` işaret DEĞİL", () => {
    expect(detectionBodyColor({ type: "chamber" })).toBe(STRUCTURE_COLORS.chamber);
    expect(detectionBodyColor({ type: "void", sign: null })).toBe(STRUCTURE_COLORS.void);
    expect(detectionBodyColor({ sign: 0, type: "tunnel" })).toBe(STRUCTURE_COLORS.tunnel);
    // Tür de yoksa beyaz: renk/sınıf uydurulmaz.
    expect(detectionBodyColor({})).toBe(0xffffff);
    expect(detectionBodyColor()).toBe(0xffffff);
  });
});

describe("motor kutupluluğu taşır (üretim yolu)", () => {
  it("düşük bölge sign −1 ama YAPI DEĞİL → gri; tepe sign +1 → kutup rengi", () => {
    const dets = buildStructureDetections({
      fusionGrid: grid(),
      frameWidthM: 12,
      frameLengthM: 12,
      gridRes: RES,
      sensitivityParams: { seedZ: 1.75 },
    });
    const negative = dets.filter((d) => d.sign < 0);
    const positive = dets.filter((d) => d.sign > 0);
    // İki yol da doğdu: düşük bölge (manyetik iz) + tepe (metal).
    expect(negative.length).toBeGreaterThan(0);
    expect(positive.length).toBeGreaterThan(0);
    // 0.4.862: düşük alan yapı olarak doğrulanmıyor → kutup rengi değil, GRİ
    // "manyetik iz" rengi. Yüksek tepede (metal) kutup rengi korunur.
    expect(negative.every((d) => d.type === "trace")).toBe(true);
    expect(negative.every((d) => detectionBodyColor(d) === STRUCTURE_COLORS.trace)).toBe(true);
    expect(positive.every((d) => detectionBodyColor(d) === ANOMALY_SIGN_COLORS.positive)).toBe(true);
    // Kutupluluk ÖLÇÜLMÜŞ bir alan: hepsinde sonlu bir işaret var.
    expect(dets.every((d) => Number.isFinite(d.sign))).toBe(true);
  });
});
