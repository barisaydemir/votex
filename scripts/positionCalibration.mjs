#!/usr/bin/env node
/**
 * positionCalibration.mjs — KONUM SÜTUNLARINI BİLİNEN MESAFEYLE YAZAR.
 *
 * Neden: profil `x_pos:#2 / y_pos:#3` diyordu ama bu çiftin büyüklüğü sabit —
 * dönen yerçekimi vektörü, konum değil. Konum eşlemesi ancak **1 m kaydırıp**
 * hangi sütunun ilerlediğini ölçerek yazılabilir. Kimlik koşumunun `shift_x` /
 * `shift_y` adımları zaten "1 m kaydır" talimatıyla koşuyor ve 💾 Adım
 * kayıtları pencereleri dosyaya yazıyor; karar `ui/device/positionCalibration.js`te.
 *
 * Kullanım:
 *   node scripts/positionCalibration.mjs --windows kimlik-pencereleri.json
 *   node scripts/positionCalibration.mjs --dir "C:\olcum" --distance 1.0
 *   node scripts/positionCalibration.mjs --windows … --apply   # ölçülen eşlemeyi yazar
 *
 *   --distance <m>  operatörün gerçekten kaydırdığı mesafe (varsayılan 1.0 = adım talimatı)
 *   --apply         ölçüm geçerse `shared/positionCalibration.json` yazılır
 *   --json          ölçümü JSON basar
 *   --no-write      rapor yazmaz
 *
 * Çıktı: `reports/konum-kanali/kalibrasyon.md`
 * Çıkış: 0 = ölçüldü ve eşleme geçerli · 2 = ölçülemedi/kanıt yok (dosya YAZILMAZ) · 1 = hata
 */

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import {
  POSITION_SLIDE_DISTANCE_M,
  calibratePosition,
  measuredRoles,
} from "../ui/device/positionCalibration.js";
import { readWindowsDir, readWindowsFile } from "./axisCalibration.mjs";

const REPORT_DIR = resolve("reports", "konum-kanali");
const REPORT_MD = "kalibrasyon.md";
const SHARED_FILE = resolve("shared", "positionCalibration.json");

export function parseArgs(argv = []) {
  const out = { windows: "", dir: "", distance: POSITION_SLIDE_DISTANCE_M, apply: false, write: true, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") out.apply = true;
    else if (arg === "--no-write") out.write = false;
    else if (arg === "--json") out.json = true;
    else if (arg === "--windows") out.windows = argv[++i] || "";
    else if (arg === "--dir") out.dir = argv[++i] || "";
    else if (arg === "--distance") {
      const raw = String(argv[++i] ?? "").trim();
      const value = Number(raw.replace(",", "."));
      // Boş dize `Number("")=0` tuzağı: ham metin de kontrol edilir.
      if (!raw || !Number.isFinite(value) || value <= 0) {
        throw new Error("--distance pozitif sayı ister (ör. 1.0)");
      }
      out.distance = value;
    } else throw new Error(`bilinmeyen argüman: ${arg}`);
  }
  return out;
}

/** Ölçümü paylaşılan dosyaya yazar — YALNIZ ölçüm geçerliyse. */
export function applyCalibration(calibration, { distanceM, target = SHARED_FILE, measuredAt = "" } = {}) {
  const roles = measuredRoles(calibration);
  if (!calibration?.ok || !roles) {
    return { written: false, reason: `eşleme yazılmadı: ${calibration?.reason || "ölçüm yok"}` };
  }
  const payload = {
    version: 1,
    measuredAt: measuredAt || new Date().toISOString().slice(0, 19),
    distanceM,
    roles,
    unitsPerMetre: { x: calibration.x.unitsPerMetre, y: calibration.y.unitsPerMetre },
    sign: { x: calibration.x.sign, y: calibration.y.sign },
    evidence: {
      x: { column: calibration.x.column, delta: calibration.x.delta, snr: calibration.x.snr },
      y: { column: calibration.y.column, delta: calibration.y.delta, snr: calibration.y.snr },
      rows: calibration.rows,
    },
    note:
      "Ölçülen konum eşlemesi: sütunlar 1 m'lik kaydırmada gürültünün belirgin üstünde ilerledi "
      + "ve iki eksen ayrıştı. Bu dosya YOKSA hiçbir eşleme iddia edilmez.",
  };
  mkdirSync(resolve("shared"), { recursive: true });
  writeFileSync(target, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return { written: true, reason: `${target} yazıldı: X ← ${roles.x_pos} · Y ← ${roles.y_pos}`, payload };
}

export function buildReport({ calibration, applied, source, distanceM, generatedAt }) {
  const lines = [
    "# Konum sütunları — bilinen mesafeyle ölçüm",
    "",
    `Tarih: ${generatedAt}`,
    `Kaynak: \`${source}\``,
    `Kaydırma mesafesi: ${String(distanceM).replace(".", ",")} m`,
    "",
    "## Ne ölçülüyor",
    "",
    "Kimlik koşumunun iki dik kaydırma penceresi (`shift_x`, `shift_y`) ile duruş penceresi (`stance`)",
    "karşılaştırılır: her sütun için Δ = (pencere sonunun medyanı − başının medyanı), gürültü ise duruş",
    "penceresinin ardışık fark medyanıdır (MAD). Konum sütunu, kaydırma sırasında gürültüsünün",
    "belirgin katı kadar ilerleyen ve KARŞI eksende oynamayan sütundur.",
    "",
  ];
  if (!calibration?.ok) {
    lines.push(
      "## Sonuç: eşleme yazılmadı",
      "",
      `**${calibration?.reason || "ölçüm yok"}**`,
      "",
      calibration?.measured
        ? "Ölçüm koştu ama kanıt eşlemeyi desteklemiyor; dosya yazılmadı."
        : "Ölçüm koşmadı (girdi eksik); dosya yazılmadı.",
      "",
      "Not: yeni 5 adımlı kimlik testinde kaydırma adımı YOK; bu betik eski kaydırma kayıtlarını ister →",
      "**💾 Adım kayıtları** ile pencereleri yaz → `node scripts/positionCalibration.mjs --windows <dosya> --apply`.",
      "",
      "### Sınır",
      "",
      "- Ölçek yalnız GERÇEKTEN kaydırılan mesafeyle doğrudur; kaydırma 1 m değilse `--distance` ile gerçek mesafeyi ver.",
      "- Tek koşum tek ölçümdür; tekrar koşum ölçeği daraltır/doğrular.",
      "",
    );
    return lines.join("\n");
  }
  lines.push(
    "## Ölçülen eşleme",
    "",
    `- **X ← ${calibration.x.column}** · Δ ${calibration.x.delta} · ${calibration.x.snr.toFixed(1)}× gürültü · ${calibration.x.unitsPerMetre.toFixed(1)} birim/m`,
    `- **Y ← ${calibration.y.column}** · Δ ${calibration.y.delta} · ${calibration.y.snr.toFixed(1)}× gürültü · ${calibration.y.unitsPerMetre.toFixed(1)} birim/m`,
    `- adım pencereleri: duruş ${calibration.rows.stance} · X ${calibration.rows.shift_x} · Y ${calibration.rows.shift_y} satır`,
    "",
    "## Karar",
    "",
    applied?.written ? `- ${applied.reason}` : "- yazım yapılmadı (--apply verilmedi)",
    "",
    "### Sınır",
    "",
    "- Ölçek cihazın KENDİ sayacındadır (birim/m); \"cm\" ya da \"m\" denmez — ham sayı bölünerek metreye çevrilir.",
    "- Etiket (yer gerçeği) burada mesafenin kendisidir: şerit metreyle 1 m. Kaydırma düz değilse ölçek bozulur.",
    "",
  );
  return lines.join("\n");
}

export function main(argv = process.argv.slice(2)) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (err) {
    console.error(`❌ ${err.message}`);
    return 1;
  }
  if (!args.windows && !args.dir) {
    console.error("❌ girdi yok: --windows <json> · --dir <klasör>");
    return 1;
  }
  if (args.windows && !existsSync(args.windows)) {
    console.error(`❌ pencere dosyası yok: ${args.windows}`);
    return 1;
  }
  const loaded = args.windows ? readWindowsFile(args.windows) : readWindowsDir(args.dir);
  if (!loaded) {
    console.error(`❌ girdi okunamadı: ${args.windows || args.dir}`);
    return 1;
  }
  const steps = Object.keys(loaded.windows).length;
  console.log(`📥 ${steps} adım penceresi okundu (${args.windows || args.dir})`);
  const calibration = calibratePosition(loaded, { distanceM: args.distance });
  console.log(calibration.ok ? `✅ ${calibration.reason}` : `⛔ ${calibration.reason}`);

  let applied = null;
  if (calibration.ok && args.apply) {
    applied = applyCalibration(calibration, { distanceM: args.distance });
    console.log(`${applied.written ? "✍️" : "•"} ${applied.reason}`);
  }
  if (args.json) console.log(JSON.stringify({ calibration, applied }, null, 2));
  if (args.write) {
    mkdirSync(REPORT_DIR, { recursive: true });
    const generatedAt = new Date().toISOString().slice(0, 19).replace("T", " ");
    writeFileSync(
      join(REPORT_DIR, REPORT_MD),
      `${buildReport({ calibration, applied, source: args.windows || args.dir, distanceM: args.distance, generatedAt })}\n`,
      "utf8",
    );
    console.log(`\n✅ Rapor: reports/konum-kanali/${REPORT_MD}`);
  }
  if (!calibration.measured) return 2;
  return calibration.ok ? 0 : 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main());
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur.
 */
export const REPORT_PATHS = [
  "reports/konum-kanali/kalibrasyon.md",
];
