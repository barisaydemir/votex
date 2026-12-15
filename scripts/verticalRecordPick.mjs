/**
 * verticalRecordPick.mjs — gerçek kayıt listesi (dikey gövde sondaları için).
 *
 * Kaydı SEÇMEZ: aday listesi verir; hangi kaydın dikey gövde ürettiğini
 * üretim zinciri söyler (`verticalBodyScreenProbe.chainOf`).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");

export function filesOf(limit = 40) {
  const dir = path.resolve(process.env.VOTEX_RECORD_DIR || path.join(APPDATA, "Votex", "recordings"));
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.toLowerCase().endsWith(".bin")) continue;
    try {
      const stat = fs.statSync(path.join(dir, name));
      if (stat.size > 0) files.push({ file: path.join(dir, name), mtimeMs: stat.mtimeMs });
    } catch {
      // atla
    }
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return files.slice(0, Math.max(1, Number(limit) || 40)).map((entry) => entry.file);
}
