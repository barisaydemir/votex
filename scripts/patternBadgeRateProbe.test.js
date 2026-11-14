/**
 * patternBadgeRateProbe.test.js — desen rozetinin oynatımda görünme oranı ölçümü.
 *
 * Deterministik testler dosya okumaz; gerçek kayıt koşumu opt-in'dir:
 *
 *   VOTEX_PATTERN_BADGE_AUDIT=1 npx vitest run scripts/patternBadgeRateProbe.test.js
 *   (isteğe bağlı: VOTEX_BADGE_LIMIT=3 · VOTEX_BADGE_TURNS=40 · VOTEX_RECORD_DIR=…)
 *
 * Test HÜKÜM VERMEZ: hesabın doğru olduğunu ve ölçümün koştuğunu doğrular.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { badgeRate, runPatternBadgeProbe } from "./patternBadgeRateProbe.mjs";

const RUN = process.env.VOTEX_PATTERN_BADGE_AUDIT === "1";

describe("rozet oranı hesabı", () => {
  it("aday/rozetli toplamı ve payı tur satırlarından okur", () => {
    const stats = badgeRate([
      { candidates: 4, badged: 1, rows: 5 },
      { candidates: 0, badged: 0, rows: 2 },
      { candidates: 6, badged: 3, rows: 8 },
    ]);
    expect(stats.turns).toBe(3);
    expect(stats.candidates).toBe(10);
    expect(stats.badged).toBe(4);
    expect(stats.share).toBe(40);
    expect(stats.turnsWithCandidates).toBe(2);
    expect(stats.turnsWithBadge).toBe(2);
    expect(stats.turnShare).toBe(66.7);
    // Son kare operatörün durduğu andır: satır payı oradan okunur.
    expect(stats.lastRows).toBe(8);
    expect(stats.lastBadged).toBe(3);
    expect(stats.lastShare).toBe(37.5);
  });

  it("hiç aday yokken pay `null` (yüzde 0 YAZILMAZ)", () => {
    // Sıfır satır \"hiç çıkmıyor\" demek değildir: ölçüm yoktur.
    const stats = badgeRate([{ candidates: 0, badged: 0, rows: 0 }, { candidates: 0, badged: 0, rows: 3 }]);
    expect(stats.candidates).toBe(0);
    expect(stats.badged).toBe(0);
    expect(stats.share).toBeNull();
    expect(stats.turnShare).toBe(0);
    // Son karede SATIR var ama rozet yok: pay ÖLÇÜLDÜ (0), `null` değil.
    expect(stats.lastRows).toBe(3);
    expect(stats.lastShare).toBe(0);
    // Satır da yoksa pay yazılmaz.
    expect(badgeRate([{ candidates: 0, badged: 0, rows: 0 }]).lastShare).toBeNull();
  });

  it("atlanan tur sayılmaz; boş girdi çökmez", () => {
    const stats = badgeRate([{ skipped: true, candidates: 9, badged: 9 }, { candidates: 2, badged: 1 }]);
    expect(stats.turns).toBe(1);
    expect(stats.skipped).toBe(1);
    expect(stats.candidates).toBe(2);
    expect(stats.badged).toBe(1);
    expect(badgeRate([])).toMatchObject({ turns: 0, candidates: 0, badged: 0, share: null, lastRows: 0 });
    expect(badgeRate(null)).toMatchObject({ turns: 0, share: null });
  });
});

describe.skipIf(!RUN)("desen rozeti — gerçek kayıt oynatımı", () => {
  it("kaydı panelin oynatma yolundan geçirir, rozet oranını ve raporu yazar", () => {
    const result = runPatternBadgeProbe({
      limit: Number(process.env.VOTEX_BADGE_LIMIT || 3),
      turns: Number(process.env.VOTEX_BADGE_TURNS || 40),
      dir: process.env.VOTEX_RECORD_DIR || null,
    });
    expect(result.files, "kayıt bulunamadı").toBeGreaterThan(0);
    expect(result.reportPath).toBeTruthy();
    expect(fs.existsSync(result.reportPath)).toBe(true);
    const measured = (result.records || []).filter((rec) => (rec.turns || []).length > 0);
    expect(measured.length, "hiçbir kayıtta oynatma karesi ölçülmedi").toBeGreaterThan(0);
    for (const rec of measured) {
      // Her ölçülen karede defter kimliği taşınır ve aday sayısı rozetliyi kapsar.
      for (const row of rec.turns) {
        expect(row.candidates).toBeGreaterThanOrEqual(row.badged);
        expect(row.pass).toBeGreaterThan(0);
      }
    }
  }, 240_000);
});
