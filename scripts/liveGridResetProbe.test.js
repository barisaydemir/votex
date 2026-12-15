/**
 * liveGridResetProbe.test.js — kafes sıfırlama ölçümünün sözleşmesi.
 *
 * Deterministik testler dosya okumaz; gerçek kayıt koşumu opt-in'dir:
 *
 *   VOTEX_GRID_RESET_AUDIT=1 npx vitest run scripts/liveGridResetProbe.test.js
 *   (isteğe bağlı: VOTEX_CHURN_LIMIT=4 · VOTEX_RECORD_DIR=…)
 *
 * Test HÜKÜM VERMEZ: sayacın yalnız `spaceReset`i saydığını, kapının/bulgunun
 * ölçülemeyen kaydı uydurmadığını ve raporun yazıldığını doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import {
  gateText,
  measureGrowthResets,
  probeGate,
  recordRowText,
  runGridResetProbe,
} from "./liveGridResetProbe.mjs";

const RUN = process.env.VOTEX_GRID_RESET_AUDIT === "1";

describe("kafes sıfırlama ölçümü — sözleşme", () => {
  it("boş satırda tur/sayaç uydurulmaz", () => {
    const out = measureGrowthResets([], null);
    expect(out.turns).toEqual([]);
    expect(out.resets).toBe(0);
    expect(out.error).toBe("tur kurulamadı");
  });

  it("kapı: büyümede 0 ve geçişte 1 ise YEŞİL; eksik/kirlide KIRMIZI", () => {
    const green = probeGate([
      { name: "a", growth: { resets: 0 }, switch: { resets: 1 } },
      { name: "b", growth: { resets: 0 }, switch: { resets: 1 } },
    ]);
    expect(green).toMatchObject({ records: 2, growthResets: 0, switchResets: 2, ok: true });
    expect(gateText(green)).toContain("KAPI YEŞİL");

    const red = probeGate([
      { name: "a", growth: { resets: 0 }, switch: { resets: 0 } },
      { name: "b", growth: { resets: 2 }, switch: { resets: 1 } },
    ]);
    expect(red.ok).toBe(false);
    expect(red.missed).toEqual(["a"]);
    expect(red.spurious).toEqual(["b"]);
    const text = gateText(red);
    expect(text).toContain("KAPI KIRMIZI");
    expect(text).toContain("a");
    expect(text).toContain("b");

    // Ölçülemeyen kayıt kapıya girmez, sessizce "temiz" sayılmaz.
    const none = probeGate([{ name: "x", error: "alan sütunları çözülemedi" }]);
    expect(none.records).toBe(0);
    expect(none.ok).toBe(false);
    expect(gateText(none)).toContain("KAPI ÖLÇÜLEMEDİ");
  });

  it("tablo satırı geçiş ölçülerini yazar; ölçülemeyende tire kalır", () => {
    const row = recordRowText({
      name: "kayit.bin",
      rows: 1200,
      points: 900,
      growth: { turns: [{}, {}, {}], resets: 0 },
      switch: {
        resets: 1,
        last: { fromWidthM: 62, fromLengthM: 62, fromCellM: 1, widthM: 12, lengthM: 12, cellM: 0.13 },
      },
    });
    expect(row).toContain("kayit.bin");
    expect(row).toContain("| 3 | 0 | 1 |");
    expect(row).toContain("62×62 → 12×12 m");
    expect(row).toContain("hücre 1 → 0,13 m");

    const failed = recordRowText({ name: "bozuk.bin", rows: 3, error: "adım ızgarası kurulamadı" });
    expect(failed).toContain("bozuk.bin");
    expect(failed).toContain("—");
  });

});

describe.skipIf(!RUN)("kafes sıfırlama — gerçek kayıt koşumu", () => {
  it("sayaçları ölçer, raporu yazar: büyümede 0, geçişte 1", () => {
    const result = runGridResetProbe({ limit: Number(process.env.VOTEX_CHURN_LIMIT || 4) });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(fs.existsSync(result.reportPath)).toBe(true);
    const body = fs.readFileSync(result.reportPath, "utf8");
    expect(body).toContain("Kafes sıfırlama (spaceReset) ölçümü");
    expect(body).toContain("## Ekranda nasıl okunur");
    expect(body).toContain("kafes sıfırı");
    expect(result.measured, "hiçbir kayıtta ölçüm yok").toBeGreaterThan(0);
    // GEÇİŞ HER ÖLÇÜLEN KAYITTA TAM 1: birim uzayından metre çerçevesine
    // geçiş kuralı gerçek veride tetikleniyor (ve yalnız bir kez).
    for (const rec of result.records) {
      if (rec.error) continue;
      expect(rec.switch.resets, `${rec.name} geçiş sıfırı`).toBe(1);
      expect(rec.growth.resets, `${rec.name} büyümede yanlış sıfır`).toBe(0);
    }
    expect(result.gate.ok).toBe(true);
  }, 600_000);
});
