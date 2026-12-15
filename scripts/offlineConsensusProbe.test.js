/**
 * offlineConsensusProbe.test.js — çevrimdışı konsensüs ölçümünün koştuğunu doğrular.
 *
 * Gerçek arşiv/dedektör çıktısı gerekmez; bilinen çiftler üretim yolundan
 * geçirilir. Test HÜKÜM VERMEZ: yalnız koşumun, CPU bütçesinin ve raporun
 * sınır bölümüyle yazıldığını doğrular.
 *
 *   VOTEX_OFFLINE_CONSENSUS_AUDIT=1 npx vitest run scripts/offlineConsensusProbe.test.js
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

import { runOfflineConsensusProbe } from "./offlineConsensusProbe.mjs";

const RUN = process.env.VOTEX_OFFLINE_CONSENSUS_AUDIT === "1";

describe.skipIf(!RUN)("iki dedektör uzlaşması — çevrimdışı ölçüm", () => {
  it("bilinen çiftleri üretim yolundan geçirir, CPU bütçesini ve sınırları yazar", () => {
    const result = runOfflineConsensusProbe();
    expect(result.cases.length).toBe(3);
    expect(result.summary.allPassed).toBe(true);
    expect(result.summary.fp).toBe(0);
    expect(result.summary.fn).toBe(0);
    expect(result.summary.tp).toBe(146);
    expect(result.totalPairs).toBeLessThanOrEqual(result.maxPairs);
    expect(result.elapsedMs).not.toBeNull();
    expect(result.reportPath).toBeTruthy();
    expect(fs.existsSync(result.reportPath)).toBe(true);
    const report = fs.readFileSync(result.reportPath, "utf8");
    expect(report).toContain("iki dedektör uzlaşması çevrimdışı doğrulaması");
    expect(report).toContain("CPU bütçesi çelişkisi");
    expect(report).toContain("Gerçek dedektör çıktısı değil");
    expect(report).toContain("Canlı analiz davranışı DEĞİŞMEDİ");
  }, 120_000);
});
