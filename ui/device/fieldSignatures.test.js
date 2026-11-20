/**
 * fieldSignatures.test.js — ölçülen alan imzasının DÜRÜSTLÜK kapıları.
 *
 * Kilitlenen kurallar:
 *   • ölçüm yoksa AD YOK: her alan "ölçüm yok" kalır, uydurma etiket yazılmaz;
 *   • imza yalnız BAŞLIKSIZ `#1…#12` akışında ölçülür (sıra kanıtı yoksa
 *     ölçüm yapılmaz — yanlış indeks yanlış alanı adlandırırdı);
 *   • gürültü tabanı için tekrar eden 5 cm hücre gerekir;
 *   • sözcükler tek kaynaktan (`signatureLabel`) gelir, panel kendi sözcüğünü
 *     kurmaz; sabit büyüklüklü üçlü anomali kanalı sayılmaz.
 */
import { describe, expect, it } from "vitest";

import {
  NO_SIGNATURE_TEXT,
  SIGNATURE_LABELS,
  SIGNATURE_MIN_ROWS,
  measureStreamSignatures,
  signatureLabel,
} from "./fieldSignatures.js";

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const names12 = Array.from({ length: 12 }, (_, i) => `#${i + 1}`);

/** 40 konum × 4 tekrar = 160 satır, gerçek cihaz düzenine benzer. */
function rows12({ repeats = 4, cells = 40 } = {}) {
  const rnd = lcg(4242);
  const out = [];
  for (let c = 0; c < cells; c += 1) {
    const x = 100 + c * 5;
    const y = -50 - c * 3;
    for (let k = 0; k < repeats; k += 1) {
      const jitter = () => Math.round((rnd() - 0.5) * 2);
      const theta = 0.05 * c + 0.01 * k;
      const spike = c === 7 && k === 0 ? 5000 : 0;
      out.push([
        Math.round((rnd() - 0.5) * 600),
        x + jitter(),
        y + jitter(),
        Math.round(5 + (rnd() - 0.5) * 80) + spike,
        Math.round(5 + (rnd() - 0.5) * 80),
        Math.round(5 + (rnd() - 0.5) * 80),
        Math.round(230 * Math.cos(theta) + (rnd() - 0.5) * 16),
        Math.round(230 * Math.sin(theta) + (rnd() - 0.5) * 16),
        Math.round((rnd() - 0.5) * 16),
        Math.round((rnd() - 0.5) * 2000),
        0,
        x - y + jitter(),
      ]);
    }
  }
  return out;
}

const byName = (result, name) => result.fields.find((f) => f.name === name);

describe("measureStreamSignatures — ölçüm yoksa ad yok", () => {
  it("az satırda imza üretmez ve her alan 'ölçüm yok' kalır", () => {
    const result = measureStreamSignatures({ names: names12, rows: rows12().slice(0, 20) });
    expect(result.measured).toBe(false);
    expect(result.rows).toBe(20);
    expect(result.reason).toContain(`en az ${SIGNATURE_MIN_ROWS} satır`);
    expect(result.fields).toHaveLength(12);
    for (const field of result.fields) {
      expect(field.signature).toBeNull();
      expect(field.label).toBe(NO_SIGNATURE_TEXT);
      expect(field.label).not.toMatch(/konum|manyetik|sabit/i);
    }
  });

  it("başlıksız #1…#12 dışındaki sırada ölçüm YAPMAZ", () => {
    const named = ["x", "y", "z", "bx", "by", "bz", "c", "d", "e", "f", "g", "h"];
    const result = measureStreamSignatures({ names: named, rows: rows12() });
    expect(result.measured).toBe(false);
    expect(result.reason).toContain("başlıksız");
  });

  it("12 dışı genişlikte ölçüm yapmaz", () => {
    const six = names12.slice(0, 6);
    const result = measureStreamSignatures({ names: six, rows: rows12().map((r) => r.slice(0, 6)) });
    expect(result.measured).toBe(false);
    expect(result.reason).toContain("12 alanlı");
  });

  it("tekrar eden hücre yoksa gürültü tabanı ölçülmez", () => {
    // 90 satır (satır kapısı geçer) ama her hücrede TEK okuma → gürültü tabanı yok.
    const rows = rows12({ repeats: 1, cells: 90 });
    const result = measureStreamSignatures({ names: names12, rows });
    expect(result.measured).toBe(false);
    expect(result.reason).toContain("5 cm hücrede");
  });
});

describe("measureStreamSignatures — ölçülen imzalar", () => {
  const result = measureStreamSignatures({ names: names12, rows: rows12() });

  it("ölçüm başlar ve satır/hücre sayısını yazar", () => {
    expect(result.measured).toBe(true);
    expect(result.rows).toBe(160);
    expect(result.cells).toBeGreaterThan(0);
  });

  it("konum, manyetik ve sabit alanları ayırır", () => {
    expect(byName(result, "#2").signature).toBe("konum");
    expect(byName(result, "#3").signature).toBe("konum");
    expect(byName(result, "#4").signature).toBe("manyetik (anomali)");
    expect(byName(result, "#11").signature).toBe("sabit");
  });

  it("sabit büyüklüklü üçlü anomali kanalı SAYILMAZ", () => {
    for (const name of ["#7", "#8", "#9"]) {
      expect(byName(result, name).signature).toBe("sabit büyüklüklü yön vektörü");
    }
  });

  it("fazladan konum benzeri alan kimlik iddia etmez", () => {
    expect(byName(result, "#12").signature).toBe("konum benzeri (kimlik yok)");
  });

  it("dönen #2/#3 çiftini konum saymaz (canlı harita kapısıyla aynı)", () => {
    const rnd = lcg(9191);
    const rotating = [];
    for (let c = 0; c < 40; c += 1) {
      const theta = (c / 40) * Math.PI * 2;
      for (let k = 0; k < 4; k += 1) {
        const jitter = () => Math.round((rnd() - 0.5) * 2);
        rotating.push([
          Math.round((rnd() - 0.5) * 600),
          Math.round(1000 + 300 * Math.cos(theta)) + jitter(),
          Math.round(1000 + 300 * Math.sin(theta)) + jitter(),
          Math.round(5 + (rnd() - 0.5) * 80),
          Math.round(5 + (rnd() - 0.5) * 80),
          Math.round(5 + (rnd() - 0.5) * 80),
          Math.round(230 * Math.cos(theta) + (rnd() - 0.5) * 16),
          Math.round(230 * Math.sin(theta) + (rnd() - 0.5) * 16),
          Math.round((rnd() - 0.5) * 16),
          Math.round((rnd() - 0.5) * 2000),
          0,
          Math.round((rnd() - 0.5) * 100),
        ]);
      }
    }
    const out = measureStreamSignatures({ names: names12, rows: rotating });
    expect(out.measured).toBe(true);
    expect(byName(out, "#2").signature).toBe("dönen çift (konum değil)");
    expect(byName(out, "#3").signature).toBe("dönen çift (konum değil)");
    for (const name of ["#7", "#8", "#9"]) {
      expect(byName(out, name).signature).toBe("sabit büyüklüklü yön vektörü");
    }
  });

  it("her alanın notu ölçülen sayı taşır (imza sözcüğü tekrarlanmaz)", () => {
    expect(byName(result, "#2").note).toContain("hücre içi yayılım");
    expect(byName(result, "#4").note).toContain("|B|");
    expect(byName(result, "#7").note).toContain("büyüklük CV");
    expect(byName(result, "#1").note).toContain("adlandırmaya yetmiyor");
  });
});

describe("sözcükler tek kaynakta", () => {
  it("her imza için okunur etiket var", () => {
    for (const key of ["konum", "dönen çift (konum değil)", "manyetik (anomali)", "sabit büyüklüklü yön vektörü", "tanımsız"]) {
      expect(SIGNATURE_LABELS[key]).toBeTruthy();
      expect(signatureLabel(key)).toBe(SIGNATURE_LABELS[key]);
    }
  });

  it("bilinmeyen imzada uydurma sözcük üretmez", () => {
    expect(signatureLabel("başka-bir-imza")).toBe("başka-bir-imza");
    expect(signatureLabel(null)).toBe("");
  });
});
