/**
 * deviceFieldAudit.test.js — cihaz alan envanterinin DÜRÜSTLÜK kapıları.
 *
 * Kilitlenen kurallar:
 *   • alan adı VERİDEN gelir: imza yoksa "tanımsız" yazılır, ad uydurulmaz;
 *   • "konum" iddiası için aynı 5 cm hücrede en az 4 tekrar (gürültü tabanı)
 *     gerekir — tekrar yoksa alan adlandırılmaz;
 *   • konum gibi davranan ilk İKİ alan koordinattır; fazladan biri
 *     "konum benzeri (kimlik yok)" kalır;
 *   • sabit büyüklüklü üçlü, anomali kanalıyla korelasyonsuz ise YÖN vektörüdür;
 *   • dairesel korelasyon [-1,1] sınırında kalır (eski formül 9,46 veriyordu);
 *   • rapor tablosu markdown'da kırılmaz (|B| kaçırılır) ve kayıt sayılarını yazar.
 */
import { describe, expect, it } from "vitest";

import {
  TRIAD_MAX_CROSS_CORR,
  auditRecording,
  buildMarkdown,
  circularCorrelation,
  combinedFieldRows,
  leastSquares,
  parseRecording,
} from "./deviceFieldAudit.mjs";

// ── deterministik gürültü (tekrar üretilebilir test) ──
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Sentetik kayıt: 40 konum × 4 tekrar = 160 satır.
 * - #2/#3 konum (tekrar içinde ±1 gürültü)
 * - #4-#6 manyetik: gürültü ±40 (hücre içi yayılım > 3 cm) + tek büyük sıçrama
 * - #7-#9 sabit büyüklüklü dönen vektör (|V| ≈ 230, ±8 gürültü)
 * - #10 geniş gürültü, #11 sabit 0, #12 X−Y (fazladan konum benzeri)
 */
function syntheticRows({ repeats = 4, cellCm = 5 } = {}) {
  const rnd = lcg(12345);
  const rows = [];
  for (let c = 0; c < 40; c += 1) {
    const x = 100 + c * cellCm;
    const y = -50 - c * 3;
    for (let k = 0; k < repeats; k += 1) {
      const jitter = () => Math.round((rnd() - 0.5) * 2);
      const theta = 0.05 * c + 0.01 * k;
      const spike = c === 7 && k === 0 ? 5000 : 0;
      rows.push([
        Math.round((rnd() - 0.5) * 600), // #1 tanımsız gürültü
        x + jitter(), // #2 konum X
        y + jitter(), // #3 konum Y
        Math.round(5 + (rnd() - 0.5) * 80) + spike, // #4 manyetik X
        Math.round(5 + (rnd() - 0.5) * 80), // #5
        Math.round(5 + (rnd() - 0.5) * 80), // #6
        Math.round(230 * Math.cos(theta) + (rnd() - 0.5) * 16), // #7 yön vektörü
        Math.round(230 * Math.sin(theta) + (rnd() - 0.5) * 16), // #8
        Math.round((rnd() - 0.5) * 16), // #9
        Math.round((rnd() - 0.5) * 2000), // #10 tanımsız gürültü
        0, // #11 sabit
        x - y + jitter(), // #12 konum benzeri
      ]);
    }
  }
  return rows;
}

const syntheticFiles = (opts) => [1, 2, 3].map(() => ({ audit: auditRecording(syntheticRows(opts)) }));
const sig = (files, field) => combinedFieldRows(files).find((r) => r.field === field).signature;

/** Dönen #2/#3 çifti: sabit büyüklük, sıfır yürüyüş ilerlemesi. */
function rotatingRows() {
  const rnd = lcg(9191);
  const rows = [];
  for (let c = 0; c < 40; c += 1) {
    const theta = (c / 40) * Math.PI * 2;
    const spike = c === 7 ? 5000 : 0;
    for (let k = 0; k < 4; k += 1) {
      const jitter = () => Math.round((rnd() - 0.5) * 2);
      rows.push([
        Math.round((rnd() - 0.5) * 600),
        Math.round(1000 + 300 * Math.cos(theta)) + jitter(),
        Math.round(1000 + 300 * Math.sin(theta)) + jitter(),
        Math.round(5 + (rnd() - 0.5) * 80) + spike,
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
  return rows;
}

describe("parseRecording", () => {
  it("12 alanlı satırları alır, bozuk satırı sayar", () => {
    const text = ["1,2,3,4,5,6,7,8,9,10,11,12", "1,2,3", "1,2,3,4,5,6,7,8,9,10,11,abc", "", "2,3,4,5,6,7,8,9,10,11,12,13"].join("\n");
    const { rows, bad } = parseRecording(text);
    expect(rows).toHaveLength(2);
    expect(bad).toBe(2);
    expect(rows[1][11]).toBe(13);
  });
});

describe("alan imzaları — ad yalnız ölçümden gelir", () => {
  it("konum kanalları: küçük hücre içi yayılım + geniş açıklık", () => {
    const files = syntheticFiles();
    expect(sig(files, 2)).toBe("konum");
    expect(sig(files, 3)).toBe("konum");
  });

  it("fazladan konum benzeri alan ADLANDIRILMAZ (ilk iki koordinattır)", () => {
    const files = syntheticFiles();
    expect(sig(files, 12)).toBe("konum benzeri (kimlik yok)");
  });

  it("tekrarsız kayıt konum iddiası ÜRETMEZ (gürültü tabanı yok)", () => {
    const files = syntheticFiles({ repeats: 1 });
    expect(sig(files, 2)).toBe("tanımsız");
  });

  it("sıfırda sabit alan 'sabit'", () => {
    expect(sig(syntheticFiles(), 11)).toBe("sabit");
  });

  it("sıçramalı üçlü 'manyetik (anomali)'", () => {
    expect(sig(syntheticFiles(), 4)).toBe("manyetik (anomali)");
  });

  it("sabit büyüklüklü, anomaliyle korelasyonsuz üçlü 'yön vektörü'", () => {
    const files = syntheticFiles();
    for (const field of [7, 8, 9]) expect(sig(files, field)).toBe("sabit büyüklüklü yön vektörü");
    const audit = files[0].audit;
    const cross = Math.max(...audit.anomalies.triadVsMagComponents.map((v) => Math.abs(v)));
    expect(cross).toBeLessThanOrEqual(TRIAD_MAX_CROSS_CORR);
  });

  it("hiçbir imzaya uymayan alan 'tanımsız' kalır", () => {
    const files = syntheticFiles();
    expect(sig(files, 1)).toBe("tanımsız");
    expect(sig(files, 10)).toBe("tanımsız");
  });

  it("anomali kanalına BAĞLI üçlü yön vektörü sayılmaz", () => {
    // #7-#9 doğrudan #4-#6'nın kopyası: büyüklük CV'si de korelasyon da bağlı.
    const rows = syntheticRows().map((r) => [...r.slice(0, 6), r[3], r[4], r[5], r[9], r[10], r[11]]);
    const files = [{ audit: auditRecording(rows) }];
    expect(sig(files, 7)).not.toBe("sabit büyüklüklü yön vektörü");
  });

  it("kısa/boş ve azınlık aykırı kayıt ortak imzayı bozmaz", () => {
    const files = syntheticFiles();
    // Aynı kayıtların #7-#9'u #4-#6 kopyası olan iki aykırı oturum.
    const anomalous = syntheticRows().map((r) => [...r.slice(0, 6), r[3], r[4], r[5], r[9], r[10], r[11]]);
    files.push({ audit: auditRecording(anomalous) }, { audit: auditRecording(anomalous) });
    files.push({ audit: auditRecording([]) });
    for (const field of [7, 8, 9]) expect(sig(files, field)).toBe("sabit büyüklüklü yön vektörü");
    expect(sig(files, 11)).toBe("sabit");
  });
});

describe("yardımcı ölçüler", () => {
  it("dairesel korelasyon sınırlı ve aynı açıda 1", () => {
    const a = [0, 0.2, 0.9, 1.4, 2.1, 2.9, 3.3];
    const b = a.map((v) => v + 0.1);
    expect(circularCorrelation(a, b)).toBeCloseTo(1, 1);
    const wild = circularCorrelation(a, [5, 0, 3, 1, 6, 2, 4]);
    expect(Math.abs(wild)).toBeLessThanOrEqual(1);
  });

  it("en küçük kareler tam doğrusal ilişkide R²=1", () => {
    const x = [0, 1, 2, 3, 4, 5];
    const y = x.map((v) => 2 * v + 3);
    const fit = leastSquares(y, [x]);
    expect(fit.r2).toBeCloseTo(1, 3);
    expect(fit.beta[1]).toBeCloseTo(2, 3);
  });

  it("aynı hücredeki tekrarlar gürültü tabanını verir", () => {
    const audit = auditRecording(syntheticRows());
    expect(audit.rows).toBe(160);
    expect(audit.fields[1].withinCellSd).toBeLessThanOrEqual(3);
    expect(audit.fields[3].withinCellSd).toBeGreaterThan(3);
  });
});

describe("rapor", () => {
  const files = syntheticFiles().map((f, i) => ({ name: `kayit-${i}.bin`, bytes: 1, bad: 0, audit: f.audit }));

  it("markdown tablosu kaçırılmış borularla kırılmıyor", () => {
    const md = buildMarkdown({ files, dirs: ["/test"], generatedAt: "2026-01-01 00:00:00" });
    expect(md).toContain("\\|B\\|");
    const header = md.split("\n").find((l) => l.startsWith("| Kayıt |"));
    expect(header.split("\\|").length - 1).toBe(2); // yalnız kaçırılmış |B| çiftleri
  });

  it("imzalar ve kayıt sayısı raporda yazılır", () => {
    const md = buildMarkdown({ files, dirs: ["/test"], generatedAt: "2026-01-01 00:00:00" });
    expect(md).toContain("kayıt: **3**");
    expect(md).toContain("sabit büyüklüklü yön vektörü");
    expect(md).toContain("konum benzeri (kimlik yok)");
    expect(md).toMatch(/\| #11 \| 0…0 \|[^|]*\|[^|]*\| sabit \|/);
  });

  it("her rapor satırı sınıflandırıcı çıktısıyla birebir (dönen #2/#3 dahil)", () => {
    const rotating = [{ name: "donen.bin", bytes: 1, bad: 0, audit: auditRecording(rotatingRows()) }];
    const md = buildMarkdown({ files: rotating, dirs: ["/test"], generatedAt: "2026-01-01 00:00:00" });
    const combined = combinedFieldRows(rotating);
    for (const row of combined) {
      const line = md.split("\n").find((l) => l.startsWith(`| #${row.field} |`));
      expect(line, `#${row.field} rapor satırı`).toBeTruthy();
      expect(line).toContain(`| ${row.signature} |`);
    }
    expect(combined.find((r) => r.field === 2).signature).toBe("dönen çift (konum değil)");
    expect(combined.find((r) => r.field === 3).signature).toBe("dönen çift (konum değil)");
    expect(md).toContain("| #2 | dönen çift (konum değil) |");
    expect(md).not.toContain("`votex-ble-12` bu iki alanı zaten Konum X/Y");
  });
});
