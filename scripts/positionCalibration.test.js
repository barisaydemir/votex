import { describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { applyCalibration, main, parseArgs } from "./positionCalibration.mjs";
import { calibratePosition } from "../ui/device/positionCalibration.js";

const width = 6;
const rows = 120;
const slide = (delta) => (i) => (i < 40 ? 0 : i < 60 ? (delta * (i - 39)) / 20 : delta);
const wobble = (i) => (i % 2 === 0 ? 1 : -1);

function windows({ withSlides = true } = {}) {
  const build = (fn) => Array.from({ length: rows }, (_, i) => Array.from({ length: width }, (_, c) => fn(c, i)));
  const steps = {
    stance: build((c, i) => (c === 4 || c === 5 ? wobble(i) : 0)),
    shift_x: build((c, i) => (withSlides && c === 4 ? slide(1200)(i) : wobble(i))),
    shift_y: build((c, i) => (withSlides && c === 5 ? slide(1100)(i) : wobble(i))),
  };
  return { version: 1, names: Array.from({ length: width }, (_, i) => `#${i + 1}`), steps };
}

function tempDir() {
  return mkdtempSync(join(tmpdir(), "votex-position-"));
}

describe("parseArgs", () => {
  it("virgüllü mesafeyi okur", () => {
    expect(parseArgs(["--windows", "a.json", "--distance", "1,5"]).distance).toBe(1.5);
  });

  it("boş/geçersiz mesafeyi reddeder (Number('')=0 tuzağı)", () => {
    expect(() => parseArgs(["--distance", ""])).toThrow(/pozitif sayı/);
    expect(() => parseArgs(["--distance", "0"])).toThrow(/pozitif sayı/);
    expect(() => parseArgs(["--distance", "abc"])).toThrow(/pozitif sayı/);
  });

  it("bilinmeyen argümanı sessizce yutmaz", () => {
    expect(() => parseArgs(["--nope"])).toThrow(/bilinmeyen argüman/);
  });
});

describe("applyCalibration", () => {
  it("ölçüm geçmezse dosyaya YAZMAZ", () => {
    const dir = tempDir();
    const target = join(dir, "positionCalibration.json");
    const refused = calibratePosition({ names: ["#1"], windows: {} });
    const result = applyCalibration(refused, { distanceM: 1, target });
    expect(result.written).toBe(false);
    expect(result.reason).toContain("yazılmadı");
    expect(existsSync(target)).toBe(false);
    rmSync(dir, { recursive: true, force: true });
  });

  it("ölçülen eşlemeyi rolleriyle yazar", () => {
    const dir = tempDir();
    const target = join(dir, "positionCalibration.json");
    const calibration = calibratePosition(
      { names: windows().names, windows: { stance: windows().steps.stance, shift_x: windows().steps.shift_x, shift_y: windows().steps.shift_y } },
      { distanceM: 1 },
    );
    const result = applyCalibration(calibration, { distanceM: 1, target });
    expect(result.written).toBe(true);
    expect(result.payload.roles).toEqual({ x_pos: "#5", y_pos: "#6" });
    expect(existsSync(target)).toBe(true);
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("CLI", () => {
  it("kanıt yoksa çıkış 2 verir ve paylaşılan dosyayı yazmaz", () => {
    const dir = tempDir();
    const file = join(dir, "kimlik-pencereleri.json");
    writeFileSync(file, JSON.stringify(windows({ withSlides: false })), "utf8");
    const before = existsSync(join(process.cwd(), "shared", "positionCalibration.json"));
    const code = main(["--windows", file, "--apply", "--no-write"]);
    const after = existsSync(join(process.cwd(), "shared", "positionCalibration.json"));
    expect(code).toBe(2);
    expect(after).toBe(before);
    rmSync(dir, { recursive: true, force: true });
  });

  it("dosya yoksa çıkış 1 (sessiz başarı yok)", () => {
    expect(main(["--windows", join(tmpdir(), "yok-boyle-bir-dosya.json"), "--no-write"])).toBe(1);
  });

  it("girdi bayrağı yoksa çıkış 1", () => {
    expect(main(["--no-write"])).toBe(1);
  });
});
