/**
 * updateBaseline.test.js — ESKİ İKİLİ KALICI TABANI.
 *
 * Kilitlenen değişmezler:
 *  1. Taban sürüm adıyla saklanır ve kaydı hash + dosya sürümü taşır.
 *  2. Dosya sürümü istenen sürüme eşit değilse taban YAZILMAZ (yanlış ikili
 *     "0.4.893 tabanı" diye saklanamaz).
 *  3. Kayıt sağlamlığı ölçülür: hash ya da sürüm değişirse verify kırmızı.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  baselineDir,
  baselineExePath,
  listBaselines,
  pinBaseline,
  pinAndVerifyBaseline,
  readBaseline,
  sha256File,
  verifyBaseline,
  versionMatches,
} from "./updateBaseline.mjs";

const temps = [];
afterEach(() => {
  while (temps.length) rmSync(temps.pop(), { recursive: true, force: true });
  vi.restoreAllMocks();
});

function tempRoot() {
  const dir = mkdtempSync(path.join(tmpdir(), "vxbase-"));
  temps.push(dir);
  const root = path.join(dir, "repo");
  mkdirSync(root, { recursive: true });
  return root;
}

describe("updateBaseline — kalıcı taban", () => {
  it("sürüm eşleşmesi tam metin karşılaştırılır", () => {
    expect(versionMatches("0.4.893", "0.4.893")).toBe(true);
    expect(versionMatches(" 0.4.893 ", "0.4.893")).toBe(true);
    expect(versionMatches("0.4.892", "0.4.893")).toBe(false);
    expect(versionMatches("", "0.4.893")).toBe(false);
  });

  it("taban yolu sürüm adını taşır", () => {
    const root = tempRoot();
    expect(baselineDir("0.4.822", root).replace(/\\/g, "/")).toMatch(/KURULUM_PAKETLERI\/BASELINE\/0\.4\.822$/);
    expect(baselineExePath("0.4.822", root).replace(/\\/g, "/")).toMatch(/BASELINE\/0\.4\.822\/Votex\.exe$/);
  });

  it("sürümü uyuşan ikili sabitlenir, kayıt hash ve boyut taşır", () => {
    const root = tempRoot();
    const exe = path.join(root, "eski.exe");
    writeFileSync(exe, Buffer.from("eski-ikili"));
    const result = pinBaseline({
      version: "0.4.822",
      exe,
      root,
      note: "test",
      fileVersionOf: () => "0.4.822",
    });
    expect(result.ok, result.problems.join(" · ")).toBe(true);
    const saved = readBaseline("0.4.822", root);
    expect(saved.version).toBe("0.4.822");
    expect(saved.fileVersion).toBe("0.4.822");
    expect(readFileSync(saved.exe)).toEqual(Buffer.from("eski-ikili"));
    expect(saved.bytes).toBe(10);
    expect(saved.sha256).toBe(sha256File(saved.exe));
    expect(listBaselines(root).map((row) => row.version)).toEqual(["0.4.822"]);
    expect(verifyBaseline("0.4.822", root, { fileVersionOf: () => "0.4.822" }).ok).toBe(true);
  });

  it("sürümü uyuşmayan ikili tabana YAZILMAZ", () => {
    const root = tempRoot();
    const exe = path.join(root, "yanlis.exe");
    writeFileSync(exe, Buffer.from("x"));
    const result = pinBaseline({ version: "0.4.893", exe, root, fileVersionOf: () => "0.4.822" });
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toMatch(/dosya sürümü 0\.4\.822 ≠ 0\.4\.893/);
    expect(readBaseline("0.4.893", root)).toBeNull();
  });

  it("boş ikili listesi patlamaz, kayıt yoksa null döner", () => {
    const root = tempRoot();
    expect(listBaselines(root)).toEqual([]);
    expect(readBaseline("0.4.893", root)).toBeNull();
    expect(verifyBaseline("0.4.893", root).ok).toBe(false);
  });

  it("pinAndVerifyBaseline: yazılan taban diskten doğrulanır", () => {
    const root = tempRoot();
    const exe = path.join(root, "yeni.exe");
    writeFileSync(exe, Buffer.from("yayinlanan-ikili"));
    const result = pinAndVerifyBaseline({
      version: "0.4.900",
      exe,
      root,
      fileVersionOf: () => "0.4.900",
    });
    expect(result.ok, result.problems.join(" · ")).toBe(true);
    expect(result.meta.sha256).toBe(sha256File(exe));
    expect(readBaseline("0.4.900", root).sha256).toBe(sha256File(exe));
  });

  it("pinAndVerifyBaseline: doğrulama kırmızıysa ok=false (sessiz başarı yok)", () => {
    const root = tempRoot();
    const exe = path.join(root, "yeni.exe");
    writeFileSync(exe, Buffer.from("yayinlanan-ikili"));
    let calls = 0;
    const result = pinAndVerifyBaseline({
      version: "0.4.900",
      exe,
      root,
      fileVersionOf: () => (++calls === 1 ? "0.4.900" : "0.4.800"),
    });
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toMatch(/dosya sürümü 0\.4\.800 ≠ 0\.4\.900/);
  });

  it("pinAndVerifyBaseline: dosya sürümü uymazsa hiç yazmaz", () => {
    const root = tempRoot();
    const exe = path.join(root, "yanlis.exe");
    writeFileSync(exe, Buffer.from("x"));
    const result = pinAndVerifyBaseline({ version: "0.4.900", exe, root, fileVersionOf: () => "0.4.899" });
    expect(result.ok).toBe(false);
    expect(readBaseline("0.4.900", root)).toBeNull();
  });
});
