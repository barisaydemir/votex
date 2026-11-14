/**
 * sourceFingerprint.mjs — "bu paket hangi kodu içeriyor?" sorusunun cevabı.
 *
 * Kanal manifestine (`manifest.json → source`) yazılır; setup tarafındaki
 * Python ikizi `modules/dft_packager/source_fingerprint.py` AYNI alanları
 * üretir (biri değişirse ikisi de değişir).
 *
 * `gitSha` commit'i, `dirty`/`dirtyFiles` commit DIŞINDAKİ değişiklikleri
 * söyler: `dirty: false` ise paketin kodu tam olarak `gitSha`dadır.
 * Git okunamazsa `null` döner — "temiz" DENMEZ.
 */

import { execFileSync } from "node:child_process";

export const DIRTY_LIMIT = 20;

function git(root, args) {
  try {
    return execFileSync("git", ["-c", "core.quotepath=false", ...args], {
      cwd: root,
      encoding: "utf8",
      timeout: 30_000,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
}

/** @returns {{gitSha:string, branch:string, dirty:boolean,
 *            dirtyCount:number, dirtyFiles:string[]}|null} */
export function sourceFingerprint(root = process.cwd()) {
  const sha = String(git(root, ["rev-parse", "HEAD"]) ?? "").trim();
  const status = git(root, ["status", "--porcelain", "-uall"]);
  if (!sha || status === null) return null;
  const lines = status
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return {
    gitSha: sha,
    branch: String(git(root, ["rev-parse", "--abbrev-ref", "HEAD"]) ?? "").trim(),
    dirty: lines.length > 0,
    dirtyCount: lines.length,
    dirtyFiles: lines.slice(0, DIRTY_LIMIT),
  };
}

/** Tek satır özet: `kaynak: abc1234 (main) · KİRLİ · 12 dosya`. */
export function fingerprintLine(fp) {
  if (!fp) return "kaynak: bilinmiyor (git yok ya da depo değil)";
  const state = fp.dirty ? `KİRLİ · ${fp.dirtyCount} dosya` : "temiz";
  return `kaynak: ${fp.gitSha.slice(0, 12)} (${fp.branch || "?"}) · ${state}`;
}
