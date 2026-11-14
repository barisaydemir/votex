import { beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  DTA_UI_DIR,
  assertDtaDepsUnchanged,
  collectDtaUiFiles,
  dtaUiManifest,
  dtaUiSummary,
  isSafeRelPath,
  normaliseRel,
  planDtaUi,
  sha256Text,
  writeDtaUiPayload,
} from "./dtaUiPayload.mjs";

let root;
const write = (rel, text) => {
  const abs = join(root, rel);
  mkdirSync(join(abs, ".."), { recursive: true });
  writeFileSync(abs, text, "utf-8");
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "dta-ui-"));
});

describe("dtaUiPayload — taşınacak dosya kümesi", () => {
  it("arayüz kaynağını toplar, runtime/test/veri klasörlerini TAŞIMAZ", () => {
    write("ui.py", "ui");
    write("main.py", "main");
    write("launcher.py", "launcher");
    write("actions/weather.py", "w");
    write("core/license_manager.py", "l");
    write("actions/__pycache__/weather.cpython-312.pyc", "x");
    write("tests/test_ui.py", "t");
    write("tools/build.py", "t");
    write("runtime/python312-amd64/site.py", "r");
    write("config/app_settings.json", "{}");
    write("actions/notes.txt", "n");

    expect(collectDtaUiFiles(root)).toEqual([
      "actions/weather.py",
      "core/license_manager.py",
      "launcher.py",
      "main.py",
      "ui.py",
    ]);
  });

  it("ui.py yoksa plan üretmez (boş yük yayınlanmaz)", () => {
    write("main.py", "main");
    expect(() => planDtaUi({ root, version: "0.4.566" })).toThrow(/ui.py/);
  });

  it("sürüm yoksa plan üretmez", () => {
    write("ui.py", "ui");
    expect(() => planDtaUi({ root, version: "  " })).toThrow(/sürüm/);
  });
});

describe("dtaUiPayload — manifest sözleşmesi", () => {
  it("her dosyanın sha256'sını taşır (updater.rs kopyalamadan ÖNCE doğrular)", () => {
    write("ui.py", "ui-content");
    write("actions/x.py", "x");
    const plan = planDtaUi({ root, version: "0.4.566" });
    const manifest = dtaUiManifest(plan);

    expect(manifest.version).toBe("0.4.566");
    expect(manifest.dir).toBe(DTA_UI_DIR);
    expect(Object.keys(manifest.files).sort()).toEqual(["actions/x.py", "ui.py"]);
    expect(manifest.files["ui.py"]).toBe(sha256Text("ui-content"));
    expect(dtaUiSummary(plan)).toContain("2 dosya");
  });

  it("yol normalizasyonu platformdan bağımsız (manifest POSIX)", () => {
    expect(normaliseRel(".\\actions\\x.py")).toBe("actions/x.py");
    expect(normaliseRel("./ui.py")).toBe("ui.py");
  });
});

describe("dtaUiPayload — yol güvenliği", () => {
  it("DTA klasörünün dışına yazan yolları reddeder", () => {
    expect(isSafeRelPath("ui.py")).toBe(true);
    expect(isSafeRelPath("actions/x.py")).toBe(true);
    expect(isSafeRelPath("../kacis.py")).toBe(false);
    expect(isSafeRelPath("a/../../b.py")).toBe(false);
    expect(isSafeRelPath("/mutlak.py")).toBe(false);
    expect(isSafeRelPath("C:/windows/x.py")).toBe(false);
    expect(isSafeRelPath("")).toBe(false);
  });
});

describe("dtaUiPayload — kanal yazımı", () => {
  it("DTA-UI klasörünü TAZELER: eski sürümden kalan dosya kalırsa karışık sürüm olurdu", () => {
    write("ui.py", "ui");
    write("actions/x.py", "x");
    const plan = planDtaUi({ root, version: "0.4.566" });

    const channel = mkdtempSync(join(tmpdir(), "channel-"));
    const stale = join(channel, DTA_UI_DIR, "eski_modul.py");
    mkdirSync(join(channel, DTA_UI_DIR), { recursive: true });
    writeFileSync(stale, "eski", "utf-8");

    const out = writeDtaUiPayload({ plan, channelDir: channel });
    expect(out.written).toBe(2);
    expect(out.removed).toBe(true);
    expect(existsSync(stale)).toBe(false);
    expect(readFileSync(join(channel, DTA_UI_DIR, "ui.py"), "utf-8")).toBe("ui");
    expect(readdirSync(join(channel, DTA_UI_DIR)).sort()).toEqual(["actions", "ui.py"]);
  });
});

describe("dtaUiPayload — bağımlılık kapısı", () => {
  it("requirements değiştiyse yayını durdurur (kanal runtime taşımaz)", () => {
    const first = assertDtaDepsUnchanged(null, "Pillow==13.0.0\n");
    expect(first).toHaveLength(64);

    // Aynı requirements → geçer, hash devralınır.
    expect(assertDtaDepsUnchanged({ dtaRequirementsSha256: first }, "Pillow==13.0.0\n")).toBe(first);

    // Değişti → setup gerekir.
    expect(() =>
      assertDtaDepsUnchanged({ dtaRequirementsSha256: first }, "Pillow==13.0.0\npsutil==7.2.2\n")
    ).toThrow(/setup/);
  });

  it("hash yoksa (ilk yayın) taban yazılır, engel değil", () => {
    expect(assertDtaDepsUnchanged({ version: "0.4.565" }, "a==1\n")).toBe(sha256Text("a==1\n"));
  });
});
