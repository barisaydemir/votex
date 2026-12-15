#!/usr/bin/env node
/**
 * uiPayloadAssets.mjs — "ikili hangi arayüzü içeriyor?" sorusunun TEK kaynağı.
 *
 * Neden ayrı modül: Tauri ikiliye varlıkları SIKIŞTIRARAK gömer, yani ikilinin
 * içinde `showStepGridOutline` metni aranamaz (ölçüldü: 0 eşleşme). Ama varlık
 * ADLARI düz yazılır ve ad içerik özetidir (`liveScene-<hash>.js`).
 *
 * Adlar derleme başına değişebilir (Vite aynı kod için farklı özet üretebildi:
 * aynı gün `liveScene-Bn4ut-Ot.js` ve `liveScene-CS_VjwGo.js` ölçüldü). Bu
 * yüzden kapı CANLI `dist`e değil, İKİLİYLE AYNI DERLEMEDE yazılan KAYDA bakar:
 * `snapshot_app_binary.mjs` ikiliyi saklarken `<ikili>.assets.json` dosyasını
 * yazar (ikilinin sha256'sı + o derlemenin varlık adları). Kayıt ikilinin
 * hash'iyle eşleşmiyorsa kapı ÖLÇÜLEMEDİ sayılır — bayat kayıtla yeşil basılmaz.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Yeni plan / adım ızgarası kodunun arayüzdeki izleri. */
export const UI_PAYLOAD_NEEDLES = ["showStepGridOutline", "adım ızgarası yolu"];

/** `dist/assets` içinde aranan izi taşıyan varlık dosyaları (ad + bulunan iz). */
export function uiPayloadAssets({ distDir, needles = UI_PAYLOAD_NEEDLES } = {}) {
  if (!distDir) return [];
  let names = [];
  try {
    names = readdirSync(distDir);
  } catch {
    return [];
  }
  const out = [];
  for (const name of names.filter((entry) => entry.endsWith(".js")).sort()) {
    let text = "";
    try {
      text = readFileSync(path.join(distDir, name), "utf8");
    } catch {
      continue;
    }
    const found = needles.filter((needle) => text.includes(needle));
    if (found.length) out.push({ name, needles: found });
  }
  return out;
}

/** İkilinin baytlarında düz metin var mı? (varlık ADLARI sıkıştırılmaz). */
export function binaryHasText(file, text) {
  try {
    return readFileSync(file).includes(Buffer.from(String(text), "utf8"));
  } catch {
    return false;
  }
}

/**
 * Arayüz kapısı: varlık adları ikilide VAR mı?
 * Negatif kontrolde AYNI işlev koşar (eski ikilde KIRMIZI beklenir) — böylece
 * "yeşil" ile "boş test" karışmaz.
 */
export function uiPayloadGate({ exe, assets = [] } = {}) {
  const present = [];
  const missing = [];
  for (const asset of assets) {
    if (binaryHasText(exe, asset.name)) present.push(asset.name);
    else missing.push(asset.name);
  }
  return { ok: assets.length > 0 && missing.length === 0, present, missing };
}

export function assetsRecordPath(exePath) {
  return String(exePath ?? "").replace(/\.exe$/i, "") + ".assets.json";
}

export function sha256File(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

/**
 * Derleme kaydını yazar (ikili saklanırken, AYNI derlemenin `dist`iyle).
 * @returns {{path:string, record:object}}
 */
export function writeAssetsRecord({ exe, assets = [], version = "", generatedAt = new Date().toISOString() }) {
  const file = assetsRecordPath(exe);
  const record = {
    version: String(version || ""),
    exe,
    exeSha256: sha256File(exe),
    generatedAt,
    assets: assets.map((asset) => ({ name: asset.name, needles: asset.needles })),
  };
  writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  return { path: file, record };
}

/** Kaydı okur (yok/bozuksa null). */
export function readAssetsRecord(exePath) {
  try {
    const file = assetsRecordPath(exePath);
    if (!existsSync(file)) return null;
    const record = JSON.parse(readFileSync(file, "utf8"));
    if (!record || !Array.isArray(record.assets)) return null;
    return record;
  } catch {
    return null;
  }
}

/**
 * İkilinin KENDİ derleme kaydı (hash eşleşmeli). Eşleşmiyorsa null — bayat
 * kayıtla "yeşil" basılmaz.
 */
export function recordedAssetsFor(exePath) {
  const record = readAssetsRecord(exePath);
  if (!record || !record.exeSha256) return null;
  try {
    if (sha256File(exePath) !== record.exeSha256) return null;
  } catch {
    return null;
  }
  return record;
}
