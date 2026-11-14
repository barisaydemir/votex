import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { DIRTY_LIMIT, fingerprintLine, sourceFingerprint } from "./sourceFingerprint.mjs";

function git(cwd, ...args) {
  return execFileSync(
    "git",
    ["-c", "user.email=test@example.com", "-c", "user.name=Test", ...args],
    { cwd, encoding: "utf8" }
  );
}

/** Geçici depo: tek commit'li temiz ağaç. */
function repo() {
  const dir = mkdtempSync(join(tmpdir(), "fp-"));
  git(dir, "init", "-q");
  writeFileSync(join(dir, "a.txt"), "a\n");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "ilk");
  return dir;
}

describe("sourceFingerprint — temiz ağaç", () => {
  it("commit SHA'sını ve 'kirli değil' bilgisini verir", () => {
    const fp = sourceFingerprint(repo());
    expect(fp.gitSha).toMatch(/^[0-9a-f]{40}$/);
    expect(fp.branch).not.toBe("");
    expect(fp.dirty).toBe(false);
    expect(fp.dirtyCount).toBe(0);
    expect(fp.dirtyFiles).toEqual([]);
  });
});

describe("sourceFingerprint — kirli ağaç", () => {
  it("değişen ve izlenmeyen dosyaları listeler (commit tek başına yetmez)", () => {
    const dir = repo();
    writeFileSync(join(dir, "a.txt"), "değişti\n");
    writeFileSync(join(dir, "yeni.txt"), "yeni\n");
    const fp = sourceFingerprint(dir);

    expect(fp.dirty).toBe(true);
    expect(fp.dirtyCount).toBe(2);
    expect(fp.dirtyFiles).toContain("M a.txt");
    expect(fp.dirtyFiles).toContain("?? yeni.txt");
  });

  it("liste sınırı aşılırsa kırpar ama SAYIYI tam söyler", () => {
    const dir = repo();
    for (let i = 0; i <= DIRTY_LIMIT; i++) writeFileSync(join(dir, `f${i}.txt`), "x\n");
    const fp = sourceFingerprint(dir);
    expect(fp.dirtyCount).toBe(DIRTY_LIMIT + 1);
    expect(fp.dirtyFiles).toHaveLength(DIRTY_LIMIT);
  });
});

describe("sourceFingerprint — depo değil", () => {
  it("bilinmeyen kaynağı 'temiz' diye uydurmaz", () => {
    const dir = mkdtempSync(join(tmpdir(), "fp-yok-"));
    expect(sourceFingerprint(dir)).toBeNull();
    expect(fingerprintLine(null)).toContain("bilinmiyor");
  });

  it("tek satır özeti okunur", () => {
    const dir = repo();
    expect(fingerprintLine(sourceFingerprint(dir))).toMatch(/kaynak: [0-9a-f]{12} .* · temiz/);
    writeFileSync(join(dir, "yeni.txt"), "x\n");
    expect(fingerprintLine(sourceFingerprint(dir))).toContain("KİRLİ · 1 dosya");
  });
});
