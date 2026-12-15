#!/usr/bin/env node
/**
 * axisCalibration.mjs — EKSEN BASKINLIK EŞİĞİNİ ÖLÇÜMLE KOYAR.
 *
 * Neden: kimlik testinin manyetik üçlüsü "bu sütun kendi ekseninde ötekilere
 * göre ne kadar baskın" sorusuna dayanıyor ve eşik (`PROBE_LIMITS.magnetAxisDominance`)
 * bugüne kadar SEÇİLMİŞ bir sayıydı (1,25×) — sahada ölçülmemişti. Bu betik
 * koşumun HAM pencerelerinden iki sayıyı ölçer:
 *
 *   kendi (own)  → kazanan sütunun kendi eksenindeki tepkisi / öteki eksenlerdeki en büyük tepki
 *   sızma (leak) → aynı eksende İKİNCİ sıradaki sütunun aynı oranı
 *
 * Eşik bandın ARASINA düşer (`leak < eşik ≤ own`); bant boşsa (leak ≥ own) veri
 * ayrımı DESTEKLEMİYORdur ve betik eşik YAZMAZ (çıkış 2) — uydurma yok.
 *
 * Girdi: canlı panelin yazdığı pencere dosyası (💾 Adım kayıtları düğmesi) ya da
 * adım adı dosya adında olan bir klasör (`.dat/.txt/.csv`). Ölçüm/karar kuralı
 * `ui/device/axisDominance.js` + `ui/device/identityProbe.js`te — burada ikinci
 * bir eşik/kimlik kuralı YOK.
 *
 * Kullanım:
 *   node scripts/axisCalibration.mjs --windows kimlik-pencereleri.json
 *   node scripts/axisCalibration.mjs --dir "C:\\olcum"
 *   node scripts/axisCalibration.mjs --band 1.05 3.00        # panelin yazdığı bant
 *   node scripts/axisCalibration.mjs --windows … --apply   # eşiği KODA yazar
 *
 *   --band <sızma> <kazanan>  pencere dosyası YOKKEN: panelin `kalibrasyon: bant
 *                    A× … B×` satırındaki iki sayı. Aynı formülden geçer (`gateFromBand`).
 *   --apply          önerilen eşiği `ui/device/identityProbe.js`e yazar (bant geçerliyse)
 *   --target <path>  yazılacak dosya (varsayılan kimlik modülü; testler geçici kopya verir)
 *   --no-write       rapor yazmaz
 *   --json           ölçümü JSON olarak basar
 *
 * Çıktı: `reports/cihaz-kimlik/eksen-kalibrasyonu.md`
 * Çıkış kodu: 0 = ölçüldü ve öneri var · 2 = ölçülemedi / ayrım kanıtlanmadı · 1 = hata
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { IDENTITY_STEPS, PROBE_LIMITS, identifyColumns, stepFileAliasMatch } from "../ui/device/identityProbe.js";
import { axisGateText, axisNumber, gateFromBand, recommendAxisGate } from "../ui/device/axisDominance.js";
import { parseTextRecording } from "./deviceIdentityTest.mjs";

const REPORT_DIR = resolve("reports", "cihaz-kimlik");
const REPORT_MD = "eksen-kalibrasyonu.md";
const DEFAULT_TARGET = resolve("ui", "device", "identityProbe.js");
/** Eşiğin koddaki TEK yazım yeri (satır biçimi testle kilitli). */
const GATE_LINE = /(\n\s*magnetAxisDominance:\s*)([0-9]+(?:\.[0-9]+)?)(,)/;

/** Argümanları ayır (bilinmeyen bayrak → hata, sessiz yutma yok). */
export function parseArgs(argv = []) {
  const out = { windows: "", dir: "", band: null, apply: false, target: "", write: true, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") out.apply = true;
    else if (arg === "--no-write") out.write = false;
    else if (arg === "--json") out.json = true;
    else if (arg === "--windows") out.windows = argv[++i] || "";
    else if (arg === "--band") {
      const rawLow = String(argv[++i] ?? "").trim();
      const rawHigh = String(argv[++i] ?? "").trim();
      const low = Number(rawLow.replace(",", "."));
      const high = Number(rawHigh.replace(",", "."));
      // Boş dize `Number("")=0` tuzağı: ham metin de kontrol edilir.
      if (!rawLow || !rawHigh || !Number.isFinite(low) || !Number.isFinite(high)) {
        throw new Error("--band iki sayı ister: --band <sızma> <kazanan>");
      }
      out.band = { leakMax: low, ownMin: high };
    }
    else if (arg === "--dir") out.dir = argv[++i] || "";
    else if (arg === "--target") out.target = argv[++i] || "";
    else throw new Error(`bilinmeyen argüman: ${arg}`);
  }
  return out;
}

/**
 * Panelin yazdığı pencere dosyasını oku (`{names, steps:{id: rows}}`).
 * @returns {{names:string[], windows:Record<string, number[][]>}|null}
 */
export function readWindowsFile(path) {
  if (!existsSync(path)) return null;
  const raw = JSON.parse(readFileSync(path, "utf8"));
  const steps = raw?.steps && typeof raw.steps === "object" ? raw.steps : {};
  const windows = {};
  for (const [id, rows] of Object.entries(steps)) {
    if (Array.isArray(rows) && rows.length) windows[id] = rows;
  }
  const names = Array.isArray(raw?.names) && raw.names.length
    ? raw.names.map((n) => String(n ?? ""))
    : [];
  return { names, windows };
}

/** Klasörden adım dosyalarını bul (adım adı dosya adında; eksen zorunlu). */
export function readWindowsDir(dir) {
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir).filter((f) => /\.(dat|txt|csv)$/i.test(f));
  const windows = {};
  let width = 0;
  for (const step of IDENTITY_STEPS) {
    const file = files.find((f) => stepFileAliasMatch(f, step));
    if (!file) continue;
    const parsed = parseTextRecording(readFileSync(join(dir, file), "utf8"));
    if (!parsed.rows.length) continue;
    windows[step.id] = parsed.rows;
    width = Math.max(width, parsed.width);
  }
  const names = width ? Array.from({ length: width }, (_, i) => `#${i + 1}`) : [];
  return { names, windows };
}

/**
 * Ölçüm + öneri — TEK yol: pencereler → `identifyColumns` → `axisBand` → `recommendAxisGate`.
 *
 * @returns {{measured:boolean, reason:string, band:object|null, gateText:string,
 *   current:number, recommendation:object, axisCount:number, rows:number}}
 */
export function calibrate({ names = [], windows = {} } = {}) {
  const result = identifyColumns({ names, windows });
  const current = PROBE_LIMITS.magnetAxisDominance;
  if (!result.measured) {
    return {
      measured: false,
      reason: result.reason,
      band: null,
      gateText: "",
      current,
      recommendation: { ok: false, reason: result.reason, band: null, recommended: null, sample: 0 },
      axisCount: 0,
      rows: 0,
    };
  }
  const band = result.axisBand || null;
  const recommendation = recommendAxisGate(band);
  const axisCount = (band?.axes || []).filter((a) => a.axis).length;
  return {
    measured: true,
    reason: result.noteText,
    band,
    gateText: result.axisGateText || "",
    current,
    recommendation,
    axisCount,
    rows: result.rows,
  };
}

/**
 * Eşiği koda YAZ (tek satır). Bant geçerli değilse YAZMAZ.
 *
 * @returns {{written:boolean, reason:string, previous:number, next:number}}
 */
export function applyGate({ recommendation, current }, { target = DEFAULT_TARGET } = {}) {
  if (!recommendation?.ok || !Number.isFinite(recommendation.recommended)) {
    return { written: false, reason: `eşik yazılmadı: ${recommendation?.reason || "öneri yok"}`, previous: current, next: current };
  }
  const next = recommendation.recommended;
  if (!existsSync(target)) {
    return { written: false, reason: `hedef dosya yok: ${target}`, previous: current, next: current };
  }
  const text = readFileSync(target, "utf8");
  const match = text.match(GATE_LINE);
  if (!match) {
    return { written: false, reason: `eşik satırı bulunamadı (magnetAxisDominance): ${target}`, previous: current, next: current };
  }
  if (Math.abs(Number(match[2]) - next) < 1e-9) {
    return { written: false, reason: `eşik zaten ${axisNumber(next)}× — yazılacak değişiklik yok`, previous: current, next };
  }
  const patched = text.replace(GATE_LINE, `${match[1]}${next}${match[3]}`);
  writeFileSync(target, patched, "utf8");
  return { written: true, reason: `eşik ${axisNumber(current)}× → ${axisNumber(next)}×`, previous: current, next };
}

/** Rapor metni — ölçülen sayılar + karar (uydurma cümle yok). */
export function buildReport({ calibration, applied, source, generatedAt }) {
  const { recommendation, band } = calibration;
  const lines = [
    "# Eksen baskınlık eşiği — ölçümle kalibrasyon",
    "",
    `Tarih: ${generatedAt}`,
    `Kaynak: \`${source}\``,
    "",
    "## Ne ölçülüyor",
    "",
    "Kimlik testinin manyetik üçlüsü \"bu sütun KENDİ ekseninde ötekilere göre ne kadar baskın\"",
    "sorusuna dayanır. İki sayı ölçülür: **kendi** (kazanan sütun / öteki eksenlerin en büyüğü) ve",
    "**sızma** (aynı eksende ikinci sıradaki sütunun aynı oranı). Eşik ikisinin ARASINA düşmelidir",
    "(`sızma < eşik ≤ kendi`); bant boşsa veri ayrımı desteklemiyordur ve eşik yazılmaz.",
    "",
  ];
  if (!calibration.measured) {
    lines.push(
      "## Sonuç: ölçülemedi",
      "",
      `**${calibration.reason}**`,
      "",
      "Eşik değiştirilmedi. Doğru sıra: canlı panelde **Kimlik testi (5 adım)** koş → **💾 Adım kayıtları**",
      "ile pencereleri yaz → `node scripts/axisCalibration.mjs --windows <dosya> --apply`.",
      "",
    );
    return lines.join("\n");
  }
  lines.push(
    calibration.source === "band" ? "## Panel bandı" : "## Ölçülen eksenler",
    "",
    ...(calibration.gateText ? [`- ${calibration.gateText}`] : []),
    `- bant: sızma ${axisNumber(band?.leakMax)}× … kazanan ${axisNumber(band?.ownMin)}×`,
    calibration.source === "band"
      ? "- kaynak: canlı panelin `kalibrasyon: bant … → öneri …` satırı (ham pencere dosyası bu makinede yok)"
      : `- ölçülen pencere: ${calibration.axisCount} eksen`,
    "",
    "## Karar",
    "",
    recommendation.ok
      ? `- öneri: **${axisNumber(recommendation.recommended)}×** (${recommendation.reason})`
      : `- **eşik önerilmedi**: ${recommendation.reason}`,
    `- koddaki değer: ${axisNumber(calibration.current)}×`,
    applied?.reason ? `- yazım: ${applied.reason}` : "",
    "",
    applied?.written
      ? "Eşik koda yazıldı; `ui/device/identityProbe.js` → `PROBE_LIMITS.magnetAxisDominance`."
      : "Kodda değişiklik yok — gerekçe bir üstteki satırda.",
    "",
    "### Sınır",
    "",
    "- Öneri TEK koşumdan gelir: bant ve oranlar ölçümdür, ama koşum sayısı 1'dir — tek koşumun",
    "  \"temsili\" olduğu iddia edilmiyor. Tekrar koşumlar bandı daraltır/doğrular.",
    "- Etiket (yer gerçeği) yok: bu eşik \"hangi sütun doğru bileşen\" sorusunu DEĞİL, \"hangi sütun",
    "  kendi ekseninde ötekilerden ne kadar ayrışıyor\" sorusunu ölçer.",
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
  if (!args.windows && !args.dir && !args.band) {
    console.error("❌ girdi yok: --windows <json> · --dir <klasör> · --band <sızma> <kazanan>");
    return 1;
  }
  // PANEL BANDI: pencere dosyası yoksa eşik yine de ÖLÇÜLEN bandtan gelir —
  // formül tek yerde (`gateFromBand`), uydurma yok.
  if (args.band) {
    const gate = gateFromBand(args.band);
    const calibration = {
      measured: true,
      reason: "panel bandı (canlı koşumun `kalibrasyon:` satırı)",
      band: { ownMin: args.band.ownMin, leakMax: args.band.leakMax },
      gateText: "",
      current: PROBE_LIMITS.magnetAxisDominance,
      recommendation: { ok: gate.ok, reason: gate.reason, band: args.band, recommended: gate.recommended, sample: 0 },
      axisCount: 0,
      rows: 0,
      source: "band",
    };
    console.log(`📥 panel bandı: sızma ${axisNumber(args.band.leakMax)}× … kazanan ${axisNumber(args.band.ownMin)}×`);
    const applied = args.apply ? applyGate(calibration, { target: args.target || DEFAULT_TARGET }) : null;
    if (gate.ok) {
      console.log(`✅ öneri: ${axisNumber(gate.recommended)}× (${gate.reason}) · kodda ${axisNumber(calibration.current)}×`);
      if (applied) console.log(`${applied.written ? "✍️" : "•"} ${applied.reason}`);
    } else {
      console.log(`⛔ eşik önerilmedi: ${gate.reason}`);
    }
    if (args.json) console.log(JSON.stringify({ calibration, applied }, null, 2));
    if (args.write) {
      mkdirSync(REPORT_DIR, { recursive: true });
      const generatedAt = new Date().toISOString().slice(0, 19).replace("T", " ");
      writeFileSync(
        join(REPORT_DIR, REPORT_MD),
        `${buildReport({ calibration, applied, source: `panel bandı (${axisNumber(args.band.leakMax)}× … ${axisNumber(args.band.ownMin)}×)`, generatedAt })}\n`,
        "utf8",
      );
      console.log(`\n✅ Rapor: reports/cihaz-kimlik/${REPORT_MD}`);
    }
    return gate.ok ? 0 : 2;
  }
  const loaded = args.windows ? readWindowsFile(args.windows) : readWindowsDir(args.dir);
  if (!loaded) {
    console.error(`❌ girdi okunamadı: ${args.windows || args.dir}`);
    return 1;
  }
  const stepCount = Object.keys(loaded.windows).length;
  console.log(`📥 ${stepCount} adım penceresi okundu (${args.windows || args.dir})`);
  if (!stepCount) {
    console.log("⛔ ölçülecek pencere yok — eksen eşiği bu girdiyle kalibre edilemez");
    return 2;
  }
  const calibration = calibrate(loaded);
  if (!calibration.measured) {
    console.log(`⛔ ${calibration.reason}`);
    return 2;
  }
  console.log(`🔬 ${calibration.gateText}`);
  console.log(`   bant: sızma ${axisNumber(calibration.band?.leakMax)}× … kazanan ${axisNumber(calibration.band?.ownMin)}×`);
  const applied = args.apply ? applyGate(calibration, { target: args.target || DEFAULT_TARGET }) : null;
  if (calibration.recommendation.ok) {
    console.log(`✅ öneri: ${axisNumber(calibration.recommendation.recommended)}× (${calibration.recommendation.reason}) · kodda ${axisNumber(calibration.current)}×`);
    if (applied) console.log(`${applied.written ? "✍️" : "•"} ${applied.reason}`);
  } else {
    console.log(`⛔ eşik önerilmedi: ${calibration.recommendation.reason}`);
  }
  if (args.json) console.log(JSON.stringify({ calibration, applied }, null, 2));
  if (args.write) {
    mkdirSync(REPORT_DIR, { recursive: true });
    const generatedAt = new Date().toISOString().slice(0, 19).replace("T", " ");
    writeFileSync(
      join(REPORT_DIR, REPORT_MD),
      `${buildReport({ calibration, applied, source: args.windows || args.dir, generatedAt })}\n`,
      "utf8",
    );
    console.log(`\n✅ Rapor: reports/cihaz-kimlik/${REPORT_MD}`);
  }
  return calibration.recommendation.ok ? 0 : 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main());
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/cihaz-kimlik/eksen-kalibrasyonu.md",
];
