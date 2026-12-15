#!/usr/bin/env node
/**
 * radioStampSupportProbe.mjs — Windows/WinRT BLE RADYO alım damgası var mı?
 *
 * Soru: bildirim olayının 100 ns birimli alım zamanı yakalanabilir mi? Karar
 * TAHMİNLE değil, kullanılan kütüphanenin KAYNAK KODUNDAN verilir: btleplug
 * `ValueNotification` yalnız `uuid` + `value` taşır (0.11.8, `src/api/mod.rs:86`);
 * timestamp/radio alanı YOKTUR. Bu yüzden radyo damgası **DESTEKLENMİYOR** —
 * taklit etme; en yakın gerçek eksen Rust'ın monotik `Instant`'ıdır (bt_link
 * `rx_at_ms`).
 *
 * ÇALIŞTIRMA (düz `node` yeterli: DOM/üretim modülü yok):
 *   node scripts/radioStampSupportProbe.mjs [--crate <yol>] [--json <yol>]
 * Çıktı: reports/kayit-analizi/radyo-damgasi.json
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const RADIO_EVIDENCE_NAME = "radyo-damgasi.json";
const DEFAULT_JSON = path.join(ROOT, "reports", "kayit-analizi", RADIO_EVIDENCE_NAME);

/** `ValueNotification` yapısını kaynaktan çıkarır (yoksa null). */
export function valueNotificationBlock(text) {
  const source = String(text ?? "");
  const at = source.indexOf("pub struct ValueNotification");
  if (at < 0) return null;
  const open = source.indexOf("{", at);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(at, i + 1);
    }
  }
  return null;
}

/** Alan adları (`pub <ad>: <tip>`) — yapı bloğundan. */
export function fieldNamesOf(block) {
  const out = [];
  for (const line of String(block ?? "").split(/\r?\n/)) {
    const m = line.match(/^\s*pub\s+([A-Za-z_][A-Za-z0-9_]*)\s*:/);
    if (m) out.push(m[1]);
  }
  return out;
}

/**
 * Yapı bloğundan karar: timestamp/radyo damgası alanı var mı?
 * @returns {{fields:string[], hasTimestamp:boolean, verdict:"destekleniyor"|"desteklenmiyor"}}
 */
export function radioStampVerdict(block) {
  const fields = fieldNamesOf(block);
  const hasTimestamp = fields.some((name) => /timestamp|radio|arrival|rx_?time/i.test(name));
  return {
    fields,
    hasTimestamp,
    verdict: hasTimestamp ? "destekleniyor" : "desteklenmiyor",
  };
}

function parseArgs(argv) {
  const opts = { crate: "", json: DEFAULT_JSON };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--crate") opts.crate = String(argv[++i] ?? "");
    else if (argv[i] === "--json") opts.json = path.resolve(String(argv[++i] ?? opts.json));
  }
  return opts;
}

/** Kayıt defterindeki btleplug kaynağını bulur (yoksa null). */
export function findCrateApi(registryRoot = path.join(os.homedir(), ".cargo", "registry", "src")) {
  try {
    const dirs = fs.readdirSync(registryRoot);
    for (const dir of dirs) {
      const base = path.join(registryRoot, dir);
      for (const entry of fs.readdirSync(base)) {
        if (!/^btleplug-/.test(entry)) continue;
        const api = path.join(base, entry, "src", "api", "mod.rs");
        if (fs.existsSync(api)) return api;
      }
    }
  } catch (_) {
    return null;
  }
  return null;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const api = opts.crate || findCrateApi();
  if (!api) {
    console.error("btleplug kaynağı bulunamadı — ölçüm yapılmadı.");
    process.exit(2);
  }
  const block = valueNotificationBlock(fs.readFileSync(api, "utf8"));
  if (!block) {
    console.error("ValueNotification yapısı kaynakta bulunamadı — ölçüm yapılmadı.");
    process.exit(2);
  }
  const verdict = radioStampVerdict(block);
  const evidence = {
    version: 1,
    measuredAt: new Date().toISOString(),
    crate: api,
    struct: "ValueNotification",
    fields: verdict.fields,
    hasTimestamp: verdict.hasTimestamp,
    verdict: verdict.verdict,
    note: "Windows BLE radyo damgası kütüphanede YOK — en yakın gerçek eksen Rust monotik `Instant` (`bt_link.rx_at_ms`).",
  };
  fs.mkdirSync(path.dirname(opts.json), { recursive: true });
  fs.writeFileSync(opts.json, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
  console.log(`alanlar: ${verdict.fields.join(", ")}`);
  console.log(`hüküm: ${verdict.verdict}`);
  console.log(`kanıt: ${opts.json}`);
  process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
