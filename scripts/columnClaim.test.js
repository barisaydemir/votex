/**
 * columnClaim.test.js — "#12 = renk skalasını süren Data" iddiasının ölçümü.
 *
 * Ölçülen iddialar:
 *  - Mıknatısa tepki veren sütun → iddia DOĞRULANDI.
 *  - Mıknatıs sıçraması BAŞKA sütunlara giderken #12 susuyorsa → iddia ÇÜRÜDÜ.
 *  - 90° çevirmede çiftiyle dönen sütun → "Data değil, yön vektörü".
 *  - Sabit sütun → Data olamaz.
 *  - Mıknatıs kaydı yoksa HÜKÜM VERİLMEZ: "ölçülemedi" + çıkış kodu 2.
 *  - Rapor yalnız ÖLÇÜLEN sayıları ve testin sınırını taşır.
 */
import { describe, expect, it } from "vitest";
import {
  CLAIM_CODES,
  DEFAULT_COLUMN,
  EXIT_UNMEASURED,
  buildClaimMarkdown,
  claimVerdict,
  main,
  measureClaim,
} from "./columnClaim.mjs";
import { PROBE_LIMIT_NOTE, identifyColumns } from "../ui/device/identityProbe.js";

const COL = DEFAULT_COLUMN; // 12 → indeks 11

const jitter = (i, amp, seed) => Math.sin((i + 1) * (1.7 + seed * 0.31)) * amp;
const rowsOf = (count, fn) => Array.from({ length: count }, (_, i) => fn(i, count));

/** Yön vektörü çifti (sabit büyüklük): #11/#12 olarak yerleştirilir. */
const vectorAt = (deg, i) => {
  const rad = (deg * Math.PI) / 180;
  const r = 220 + jitter(i, 1, 7);
  return [r * Math.cos(rad), r * Math.sin(rad)];
};

/** Mıknatıs sıçramasının gideceği sütunlar (indeks): manyetik üçlü #4–#6. */
const SPIKE_TARGETS = [3, 4, 5];

/**
 * 12 sütunluk pencereler.
 *
 * @param {{col12?:Function, col11?:Function, spike12?:boolean}} cfg
 *   `col12(i,count)` testin sütunu · `spike12` mıknatıs sıçraması #12'ye de vursun mu
 */
function windows({ col12 = (i) => 130 + jitter(i, 1, 12), col11 = (i) => 20 + jitter(i, 0.4, 10), spike12 = false, rotate12 = true } = {}) {
  const build = (count, magnetPhase = false) => rowsOf(count, (i) => {
    const row = [
      i,
      100 + jitter(i, 0.6, 1),
      200 + jitter(i, 0.6, 2),
      jitter(i, 2, 3),
      jitter(i, 2, 4),
      jitter(i, 2, 5),
      jitter(i, 2, 6),
      jitter(i, 2, 7),
      jitter(i, 2, 8),
      jitter(i, 2, 9),
      col11(i, count),
      col12(i, count),
    ];
    if (magnetPhase) {
      // Protokol mıknatısı İKİ kez uygular: iki ayrı sıçrama, arada dönüş.
      const p = i / count;
      const on = (p > 0.2 && p < 0.35) || (p > 0.6 && p < 0.75);
      if (on) {
        for (const c of SPIKE_TARGETS) row[c] += 400;
        if (spike12) row[11] += 400;
      }
    }
    return row;
  });
  const stance = build(240);
  const magnet = build(140, true);
  const rotate = build(160);
  // Çevirme: #11/#12 çifti 90° süpürür (sabit büyüklük).
  // Süpürme çifti: #12 dahil (varsayılan) ya da başka bir çift (`rotate12:false`).
  const [ca, cb] = rotate12 ? [10, 11] : [6, 7];
  rotate.forEach((row, i) => {
    const [x, y] = vectorAt(12 + 90 * (i / rotate.length), i);
    row[ca] = x;
    row[cb] = y;
  });
  return { stance, magnet, rotate };
}

const runWith = (cfg) => identifyColumns({ windows: windows(cfg) });

describe("claimVerdict", () => {
  it("mıknatısa tepki veren sütun: iddia DOĞRULANDI", () => {
    const result = runWith({ spike12: true });
    expect(result.columns[COL - 1].identity).toBe("magnetic");
    const v = claimVerdict({ result, column: COL });
    expect(v.code).toBe(CLAIM_CODES.VERIFIED);
    expect(v.head).toContain("TEPKİ VERDİ");
    expect(v.detail).toMatch(/2 ayrı sıçrama/);
  });

  it("mıknatıs sıçraması manyetik üçlüye giderken #12 susuyorsa: iddia ÇÜRÜDÜ", () => {
    const result = runWith({ spike12: false, rotate12: false });
    // Uyaran GERÇEKTEN uygulandı: #4 manyetik çıkar.
    expect(result.columns[3].identity).toBe("magnetic");
    expect(result.columns[11].identity).not.toBe("magnetic");
    const v = claimVerdict({ result, column: COL });
    expect(v.code).toBe(CLAIM_CODES.REFUTED);
    expect(v.head).toContain("eşik üstü tepki VERMEDİ");
    expect(v.detail).toContain("mıknatıs");
  });

  it("90° çevirmede çiftiyle dönen sütun: Data değil, yön vektörü", () => {
    const result = runWith({ spike12: false });
    expect(result.columns[11].identity).toBe("orientation");
    const v = claimVerdict({ result, column: COL });
    expect(v.code).toBe(CLAIM_CODES.REFUTED);
    expect(v.head).toContain("YÖN VEKTÖRÜ");
  });

  it("sabit sütun: Data olamaz", () => {
    const result = runWith({ col12: () => 0, spike12: false, rotate12: false });
    expect(result.columns[11].identity).toBe("constant");
    const v = claimVerdict({ result, column: COL });
    expect(v.code).toBe(CLAIM_CODES.REFUTED);
    expect(v.head).toContain("hiçbir adımda değişmedi");
  });

  it("mıknatıs kaydı yoksa hüküm VERMEZ (ölçülemedi)", () => {
    const result = identifyColumns({ windows: { stance: windows().stance } });
    const v = claimVerdict({ result, column: COL });
    expect(v.code).toBe(CLAIM_CODES.UNMEASURED);
    expect(v.head).toContain("sınanmadı");
    expect(v.head).toContain("mıknatıs adımı yok");
  });

  it("duruş bile yoksa 'ölçülemedi' der", () => {
    const v = claimVerdict({ result: identifyColumns({ windows: {} }), column: COL });
    expect(v.code).toBe(CLAIM_CODES.UNMEASURED);
    expect(v.detail).toContain("duruş");
  });
});

describe("ölçüm + rapor", () => {
  it("kayıt yokken ölçüm YAPILMAZ, rapor bunu açıkça yazar", () => {
    const { verdict, markdown, result } = measureClaim({ column: COL });
    expect(verdict.code).toBe(CLAIM_CODES.UNMEASURED);
    expect(result?.measured).toBe(false);
    expect(markdown).toContain("#12. sütun");
    expect(markdown).toContain("HÜKÜM DEĞİLDİR");
    expect(markdown).toContain(PROBE_LIMIT_NOTE);
  });

  it("ölçüldüğünde raporda ÖLÇÜLEN sayılar ve kaynak durur", () => {
    const result = runWith({ spike12: true });
    const verdict = claimVerdict({ result, column: COL });
    const md = buildClaimMarkdown({
      column: COL,
      verdict,
      result,
      sources: { magnet: "miknatis.bin", stance: "durus.bin" },
    });
    expect(md).toContain("DOĞRULANDI");
    expect(md).toContain("| mıknatıs sıçraması | 2 |");
    expect(md).toContain("miknatis.bin");
    expect(md).toContain("durus.bin");
    expect(md).toContain(PROBE_LIMIT_NOTE);
  });

  it("kayıt yokken CLI ölçüm YAPMAZ: çıkış 2 (hüküm değil)", () => {
    const code = main(["--stance", "yok-durus.bin", "--magnet", "yok-miknatis.bin", "--no-write"]);
    expect(code).toBe(EXIT_UNMEASURED);
  });
});
