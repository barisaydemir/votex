/**
 * installerVerdicts.test.js — sandbox ölçümünün HÜKMÜ.
 *
 * Kilitlenen kurallar:
 *   • "kuruldu" yalnız dört olgu birden sağlandığında denir (çıkış kodu ·
 *     günlük · başarı satırı · beklenen dosyalar);
 *   • olgu eksikse hüküm VERİLMEZ (decideVerdict çağrılmaz), depo bozuk/eksik
 *     kaydı sessizce atar;
 *   • depo yazıp okumak aynı hükmü verir (tarama ile ölçüm aynı kararı okur).
 */
import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LOG_SUCCESS_MARKER, expectedFiles } from "./installerSmoke.mjs";
import {
  VERDICT_FILE,
  decideVerdict,
  loadVerdicts,
  measuredFromVerdict,
  saveVerdicts,
  verdictKey,
  verdictSummary,
  verdictsFromObject,
  withVerdict,
} from "./installerVerdicts.mjs";

const temps = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "votex-verdict-test-"));
  temps.push(dir);
  return dir;
};
afterEach(() => {
  while (temps.length) rmSync(temps.pop(), { recursive: true, force: true });
});

const goodLog = `Log started\n${LOG_SUCCESS_MARKER}\n`;
const artemisFiles = expectedFiles("artemis");

const okFacts = (overrides = {}) => ({
  product: "artemis",
  version: "0.4.300",
  exitCode: 0,
  logText: goodLog,
  files: artemisFiles,
  timedOut: false,
  error: "",
  durationMs: 1234,
  ...overrides,
});

describe("installerVerdicts — karar", () => {
  it("dört olgu da sağlanınca 'kuruldu' der", () => {
    const verdict = decideVerdict(okFacts());
    expect(verdict.ok).toBe(true);
    expect(verdict.reasons).toEqual([]);
    expect(verdict.source).toBe("sandbox");
    expect(verdict.files).toContain("unins000.exe");
  });

  it("çıkış kodu 0 değilse kurulamadı — sebebi ölçülen hâliyle yazar", () => {
    const verdict = decideVerdict(okFacts({ exitCode: 2 }));
    expect(verdict.ok).toBe(false);
    expect(verdict.reasons.join(" ")).toContain("hata kodu döndürdü: 2");
  });

  it("günlükteki ölümcül satır (0.4.333 vakası) kurulamadı yapar", () => {
    const verdict = decideVerdict(
      okFacts({
        exitCode: 1,
        logText: `Log started\nRuntime error: Internal error: Unknown constant 'userprofile'\n`,
      }),
    );
    expect(verdict.ok).toBe(false);
    expect(verdict.reasons.join(" ")).toContain("Unknown constant");
  });

  it("eksik dosya ve başarı satırı yokluğu ayrı ayrı sebep olur", () => {
    const verdict = decideVerdict(okFacts({ files: ["VotexArtemis.exe"], logText: "Log started" }));
    expect(verdict.ok).toBe(false);
    expect(verdict.reasons.join(" ")).toContain("kurulmayan dosyalar");
    expect(verdict.reasons.join(" ")).toContain("başarı satırı yok");
  });

  it("zaman aşımı ve ölçüm hatası hüküm gerekçesine girer", () => {
    const verdict = decideVerdict(okFacts({ timedOut: true, exitCode: null, error: "task yok" }));
    expect(verdict.ok).toBe(false);
    expect(verdict.reasons.join(" ")).toContain("zaman aşımı");
    expect(verdict.reasons.join(" ")).toContain("çıkış kodu okunamadı");
    expect(verdict.reasons.join(" ")).toContain("task yok");
  });

  it("ürünün beklenen dosya listesi tek kaynaktan gelir", () => {
    const votexFiles = expectedFiles("votex");
    expect(votexFiles).toContain(join("VOTEX", "Votex.exe"));
    const verdict = decideVerdict(okFacts({ product: "votex", files: votexFiles }));
    expect(verdict.ok).toBe(true);
  });
});

describe("installerVerdicts — depo", () => {
  it("eksik/bozuk dosya boş depo döner (hüküm uydurmaz)", () => {
    const dir = tempDir();
    expect(loadVerdicts({ dir }).size).toBe(0);
    writeFileSync(join(dir, VERDICT_FILE), "{ bozuk json");
    expect(loadVerdicts({ dir }).size).toBe(0);
  });

  it("bozuk satırları atar, geçerli olanı okur", () => {
    const map = verdictsFromObject({
      verdicts: [
        { product: "artemis", version: "0.4.300", ok: true, reasons: [] },
        { product: "artemis", version: "0.4.301" }, // ok yok → at
        { product: "", version: "0.4.302", ok: true }, // ürün yok → at
      ],
    });
    expect(map.size).toBe(1);
    expect(map.get(verdictKey("artemis", "0.4.300")).ok).toBe(true);
  });

  it("yaz-oku aynı hükmü verir ve sayaçlar türer", () => {
    const dir = tempDir();
    let store = withVerdict(new Map(), decideVerdict(okFacts()));
    store = withVerdict(store, decideVerdict(okFacts({ version: "0.4.301", exitCode: 3 })));
    saveVerdicts(store, { dir });
    const reloaded = loadVerdicts({ dir });
    expect(reloaded.size).toBe(2);
    expect(verdictSummary(reloaded)).toEqual({ total: 2, ok: 1, fail: 1 });
    expect(reloaded.get(verdictKey("artemis", "0.4.301")).ok).toBe(false);
  });

  it("hüküm tarama satırına aynı kararla geçer", () => {
    const ok = measuredFromVerdict(decideVerdict(okFacts()));
    expect(ok.ok).toBe(true);
    expect(ok.where).toBe("sandbox");
    expect(ok.verdictText).toContain("sandbox");
    expect(ok.verdictText).toContain("kuruldu");
    const bad = measuredFromVerdict(decideVerdict(okFacts({ exitCode: 5 })));
    expect(bad.verdictText).toContain("KURULAMADI");
    expect(bad.reason).toContain("5");
  });
});
