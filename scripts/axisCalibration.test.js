import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyGate,
  buildReport,
  calibrate,
  main,
  parseArgs,
  readWindowsDir,
  readWindowsFile,
} from "./axisCalibration.mjs";

const jit = (i, amp, seed) => Math.sin((i + 1) * (1.91 + seed * 0.37)) * amp;

/** 12 sütunlu satır — mıknatıs sıçraması verilen sütuna. */
function row(i, { spike = -1, amp = 0 } = {}) {
  const base = [i, 100, 200, 10 + jit(i, 1, 1), 10 + jit(i, 1, 2), 10 + jit(i, 1, 3), -100, -120, -80, 900, 0, 100];
  if (spike >= 0) {
    const on = i % 20 < 6 ? amp : 0;
    base[spike] += on + jit(i, 1, spike);
  }
  return base;
}

const rows = (n, opts) => Array.from({ length: n }, (_, i) => row(i, opts));
const names = Array.from({ length: 12 }, (_, i) => `#${i + 1}`);

/** Eksenler AYRIŞAN koşum (X→#4, Y→#5, Z→#6). */
const separated = {
  names,
  steps: {
    stance: rows(60),
    magnet_x: rows(60, { spike: 3, amp: 400 }),
    magnet_y: rows(60, { spike: 4, amp: 400 }),
    magnet_z: rows(60, { spike: 5, amp: 400 }),
  },
};

/** Aynı sütun üç eksende de tepki veriyor → ayrım YOK (eski 5 adımlı hatanın tablosu). */
const leaked = {
  names,
  steps: {
    stance: rows(60),
    magnet_x: rows(60, { spike: 3, amp: 400 }),
    magnet_y: rows(60, { spike: 3, amp: 400 }),
    magnet_z: rows(60, { spike: 3, amp: 400 }),
  },
};

function tempDir() {
  return mkdtempSync(join(tmpdir(), "votex-eksen-"));
}

/** Dosya biçimi (`steps`) → ölçüm girdisi (`windows`). */
const toWindows = (fixture) => ({ names: fixture.names, windows: { ...fixture.steps } });

describe("axisCalibration — argümanlar ve okuma", () => {
  it("bayrakları okur, bilinmeyen argümanı SESSİZCE yutmaz", () => {
    expect(parseArgs(["--windows", "a.json", "--apply", "--no-write"])).toMatchObject({
      windows: "a.json",
      apply: true,
      write: false,
    });
    expect(() => parseArgs(["--yok"])).toThrow(/bilinmeyen argüman/);
    // Panel satırındaki iki sayı (virgüllü yazım da okunur).
    expect(parseArgs(["--band", "1,05", "3,00"]).band).toEqual({ leakMax: 1.05, ownMin: 3 });
    expect(() => parseArgs(["--band", "1,05"])).toThrow(/iki sayı/);
  });

  it("pencere dosyasını ve klasörü okur (boş adımlar atılır)", () => {
    const dir = tempDir();
    const path = join(dir, "kimlik.json");
    writeFileSync(path, JSON.stringify({ names, steps: { stance: rows(50), magnet_x: [] } }), "utf8");
    const loaded = readWindowsFile(path);
    expect(Object.keys(loaded.windows)).toEqual(["stance"]);
    expect(loaded.names.length).toBe(12);
    expect(readWindowsFile(join(dir, "yok.json"))).toBeNull();

    writeFileSync(join(dir, "miknatis-x.dat"), rows(40, { spike: 3, amp: 400 }).map((r) => r.join(",")).join("\n"), "utf8");
    const fromDir = readWindowsDir(dir);
    expect(Object.keys(fromDir.windows)).toEqual(["magnet_x"]);
  });
});

describe("axisCalibration — ölçüm ve karar", () => {
  it("eksenler ayrışınca banttan eşik önerir ve panel satırı ✓ taşır", () => {
    const out = calibrate(toWindows(separated));
    expect(out.measured).toBe(true);
    expect(out.axisCount).toBe(3);
    expect(out.gateText).toContain("✓");
    expect(out.recommendation.ok).toBe(true);
    expect(out.recommendation.recommended).toBeGreaterThanOrEqual(1.05);
    expect(out.recommendation.recommended).toBeLessThanOrEqual(3);
  });

  it("aynı sütun üç eksende tepki veriyorsa eşik ÖNERİLMEZ (ölçülen sayılar sebebe yazılır)", () => {
    const out = calibrate(toWindows(leaked));
    expect(out.measured).toBe(true);
    expect(out.recommendation.ok).toBe(false);
    expect(out.recommendation.recommended).toBeNull();
    expect(out.recommendation.reason).toMatch(/sızma|ayrım/);
  });

  it("ölçülecek pencere yoksa ölçülmedi der", () => {
    const out = calibrate({ names, windows: {} });
    expect(out.measured).toBe(false);
    expect(out.recommendation.ok).toBe(false);
  });
});

describe("axisCalibration — eşiği koda yazma", () => {
  it("geçerli öneriyi hedef dosyanın TEK satırına yazar (idempotent)", () => {
    const dir = tempDir();
    const target = join(dir, "identityProbe.js");
    writeFileSync(target, readFileSync(resolve("ui/device/identityProbe.js"), "utf8"), "utf8");
    const out = calibrate(toWindows(separated));
    const first = applyGate(out, { target });
    expect(first.written).toBe(true);
    const text = readFileSync(target, "utf8");
    expect(text).toContain(`magnetAxisDominance: ${out.recommendation.recommended},`);
    // Aynı öneri ikinci kez yazılmaz.
    const again = applyGate({ ...out, current: out.recommendation.recommended }, { target });
    expect(again.written).toBe(false);
    expect(again.reason).toContain("yazılacak değişiklik yok");
  });

  it("öneri yoksa dosyaya DOKUNMAZ", () => {
    const dir = tempDir();
    const target = join(dir, "identityProbe.js");
    const original = readFileSync(resolve("ui/device/identityProbe.js"), "utf8");
    writeFileSync(target, original, "utf8");
    const out = calibrate(toWindows(leaked));
    const res = applyGate(out, { target });
    expect(res.written).toBe(false);
    expect(readFileSync(target, "utf8")).toBe(original);
  });
});

describe("axisCalibration — CLI", () => {
  it("ayrışan koşumda çıkış 0, sızdıranda çıkış 2", () => {
    const dir = tempDir();
    const good = join(dir, "iyi.json");
    const bad = join(dir, "kotu.json");
    writeFileSync(good, JSON.stringify(separated), "utf8");
    writeFileSync(bad, JSON.stringify(leaked), "utf8");
    expect(main(["--windows", good, "--no-write"])).toBe(0);
    expect(main(["--windows", bad, "--no-write"])).toBe(2);
    expect(main(["--windows", join(dir, "yok.json"), "--no-write"])).toBe(1);
    expect(main(["--no-write"])).toBe(1);
  });

  it("--band: panel bandından eşiği yazar, boş bantta dokunmaz", () => {
    const dir = tempDir();
    const target = join(dir, "identityProbe.js");
    writeFileSync(target, readFileSync(resolve("ui/device/identityProbe.js"), "utf8"), "utf8");
    expect(main(["--band", "1.05", "3", "--apply", "--target", target, "--no-write"])).toBe(0);
    // Aynı formül: sqrt(1,05 × 3) = 1,77.
    expect(readFileSync(target, "utf8")).toContain("magnetAxisDominance: 1.77,");
    // Boş bant (sızma ≥ tavan) → öneri yok, dosya değişmez.
    const before = readFileSync(target, "utf8");
    expect(main(["--band", "3", "3", "--apply", "--target", target, "--no-write"])).toBe(2);
    expect(readFileSync(target, "utf8")).toBe(before);
  });

  it("rapor metni ölçülen sayıları taşır (uydurma cümle yok)", () => {
    const out = calibrate(toWindows(separated));
    const md = buildReport({ calibration: out, applied: null, source: "test.json", generatedAt: "2026-10-29 13:00:00" });
    expect(md).toContain("Eksen baskınlık eşiği");
    expect(md).toContain("koddaki değer:");
    expect(md).toContain("Sınır");
  });

  it("panel bandı raporu kaynağı yazar", () => {
    const md = buildReport({
      calibration: {
        measured: true,
        source: "band",
        reason: "panel bandı",
        band: { leakMax: 1.05, ownMin: 3 },
        gateText: "",
        current: 1.25,
        recommendation: { ok: true, reason: "bant", band: { leakMax: 1.05, ownMin: 3 }, recommended: 1.77, sample: 0 },
        axisCount: 0,
        rows: 0,
      },
      applied: { written: true, reason: "eşik 1,25× → 1,77×", previous: 1.25, next: 1.77 },
      source: "panel bandı",
      generatedAt: "2026-10-29 14:40:00",
    });
    expect(md).toContain("## Panel bandı");
    expect(md).toContain("kaynak: canlı panelin");
    expect(md).toContain("eşik 1,25× → 1,77×");
  });
});
