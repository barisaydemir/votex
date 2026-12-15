import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  FULL_PACKAGE_FILE_SEED,
  HEADLESS_MARKER,
  HEADLESS_SEEDS,
  SHIP_SHUFFLE_COMMAND,
  fileListHash,
  fullPackageShuffleArgs,
  headlessShuffleArgs,
  headlessTestFiles,
  hookTimeoutLimit,
  parseTestFilesSummary,
  parseVitestSummary,
  runSeeds,
} from "./testShufflePolicy.mjs";
import { filesForMode, parseCli, vitestArgsFor } from "./testJsShuffle.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const releaseSource = readFileSync(join(ROOT, "scripts/release.mjs"), "utf8");

describe("sıra kapısı — keşif", () => {
  it("ui altındaki 44 başsız dosyayı işaretten bulur, sıralı ve göreli döner", () => {
    const files = headlessTestFiles(ROOT);
    expect(files).toHaveLength(44);
    expect(files).toEqual([...files].sort());
    for (const file of files) {
      expect(file.startsWith("ui/")).toBe(true);
      expect(file.endsWith(".test.js")).toBe(true);
      expect(readFileSync(join(ROOT, file), "utf8")).toContain(HEADLESS_MARKER);
    }
  });

  it("liste parmak izi 64 haneli ve kararlı", () => {
    const files = headlessTestFiles(ROOT);
    const again = headlessTestFiles(ROOT);
    expect(fileListHash(files)).toMatch(/^[0-9a-f]{64}$/);
    expect(fileListHash(files)).toBe(fileListHash(again));
    expect(fileListHash(files)).not.toBe(fileListHash(files.slice(1)));
  });
});

describe("sıra kapısı — argümanlar", () => {
  it("sabit seedler benzersiz pozitif tam sayı; tam paket tek seed", () => {
    expect(HEADLESS_SEEDS.length).toBeGreaterThan(0);
    expect(new Set(HEADLESS_SEEDS).size).toBe(HEADLESS_SEEDS.length);
    for (const seed of HEADLESS_SEEDS) expect(Number.isInteger(seed) && seed > 0).toBe(true);
    expect(Number.isInteger(FULL_PACKAGE_FILE_SEED) && FULL_PACKAGE_FILE_SEED > 0).toBe(true);
  });

  it("başsız mod TEST sırası shuffle, dosyalar ve seed taşır", () => {
    const files = ["ui/a.test.js", "ui/b.test.js"];
    expect(headlessShuffleArgs(files, 8)).toEqual([
      "run",
      "ui/a.test.js",
      "ui/b.test.js",
      "--sequence.shuffle",
      "--sequence.seed=8",
    ]);
  });

  it("tam paket modu DOSYA sırası shuffle, dosya listesi YOK, tek seed", () => {
    expect(fullPackageShuffleArgs()).toEqual([
      "run",
      "--sequence.shuffle.files",
      `--sequence.seed=${FULL_PACKAGE_FILE_SEED}`,
    ]);
  });

  it("CLI: varsayılan liste, --files tek seed, --seed daraltır, bilinmeyen hata", () => {
    const base = parseCli([]);
    expect(base.mode).toBe("headless");
    expect(base.seeds).toEqual([...HEADLESS_SEEDS]);

    const files = parseCli(["--files"]);
    expect(files.mode).toBe("files");
    expect(files.seeds).toEqual([FULL_PACKAGE_FILE_SEED]);
    expect(filesForMode(files, ROOT)).toEqual([]);

    expect(parseCli(["--seed=8"]).seeds).toEqual([8]);
    expect(() => parseCli(["--seed=0"])).toThrow(/pozitif/);
    expect(() => parseCli(["--bilinmeyen"])).toThrow(/tanınmayan/);
  });

  it("vitestArgsFor modu tek yerden çözer", () => {
    const headless = parseCli(["--seed=3"]);
    expect(vitestArgsFor(headless, ["ui/a.test.js"])).toContain("--sequence.shuffle");
    const filesMode = parseCli(["--files"]);
    expect(vitestArgsFor(filesMode, [])).toContain("--sequence.shuffle.files");
  });
});

describe("sıra kapısı — çıktı ayrıştırma", () => {
  it("passed / failed / skipped / toplam", () => {
    expect(parseVitestSummary(" Tests  659 passed (659)\n")).toEqual({
      passed: 659, failed: 0, skipped: 0, total: 659,
    });
    expect(parseVitestSummary(" Tests  1 failed | 658 passed (659)\n")).toEqual({
      passed: 658, failed: 1, skipped: 0, total: 659,
    });
    expect(parseVitestSummary(" Tests  659 passed | 75 skipped (734)\n")).toEqual({
      passed: 659, failed: 0, skipped: 75, total: 734,
    });
    expect(parseVitestSummary("özet yok")).toBeNull();
  });

  it("ANSI renkli özet de okunur", () => {
    expect(parseVitestSummary("\u001b[32m Tests  12 passed (12)\u001b[0m")).toEqual({
      passed: 12, failed: 0, skipped: 0, total: 12,
    });
  });

  it("dosya özeti ve hook sınırı vitest.config.js'ten okunur", () => {
    expect(parseTestFilesSummary(" Test Files  40 passed (40)\n")).toEqual({ passed: 40, total: 40 });
    expect(hookTimeoutLimit(ROOT)).toBe(30_000);
  });
});

describe("sıra kapısı — koşum sözleşmesi", () => {
  it("ilk kırmızıda durur; sonraki seed koşmaz", () => {
    const seen = [];
    const lines = [];
    const code = runSeeds({
      seeds: [3, 8, 13],
      runSeed: (seed) => { seen.push(seed); return seed !== 8; },
      log: (line) => lines.push(line),
    });
    expect(code).toBe(1);
    expect(seen).toEqual([3, 8]);
    expect(lines.join("\n")).toContain("seed 8 KIRMIZI");
  });

  it("hepsi yeşilse 0", () => {
    expect(runSeeds({ seeds: [1, 2], runSeed: () => true, log: () => {} })).toBe(0);
  });

  it("ship hattı ve paket komutları aynı politikaya bağlı", () => {
    expect(pkg.scripts["test:js:shuffle"]).toBe("node scripts/testJsShuffle.mjs");
    expect(pkg.scripts["test:js:shuffle:files"]).toBe("node scripts/testJsShuffle.mjs --files");
    expect(SHIP_SHUFFLE_COMMAND).toBe("npm run test:js:shuffle:files");
    // release.mjs komutu politikadan import eder ve doğrulama adımında koşar.
    expect(releaseSource).toContain('from "./testShufflePolicy.mjs"');
    expect(releaseSource).toContain("SHIP_SHUFFLE_COMMAND");
    expect(releaseSource).toContain("run(\"JS Testleri (dosya sırası shuffle)\", SHIP_SHUFFLE_COMMAND)");
  });
});
