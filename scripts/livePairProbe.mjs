#!/usr/bin/env node
/**
 * livePairProbe.mjs — DÖRT AYIRT EDİCİ CANLI AKIŞ YOLUNDA DA KOŞAR.
 *
 * `measuredPairProbe` 7 `measured` çifti aday havuzundan (66 çiftin taraması)
 * sınadı. Ama operatörün gördüğü yol canlı akıştır: panel çifti HAZIR PROFİLDEN
 * (kayıtlı alan eşlemesi) alır, birim dönüşümünden geçirir ve kapıya verir. Aynı
 * `measured` hükmü orada da tek başına kanıt sayılmamalı — bu yüzden dört ayırt
 * edici (TEKRAR · YAPI · SIRA · EŞTEN BAĞIMSIZLIK) canlı yolun KENDİ fonksiyonlarıyla
 * koşar:
 *
 *   assembler : `btStream.createBtJsonAssembler`   (canlı/oynatma çözücüsü)
 *   satırlar  : `btStream.collectLegacyRows`
 *   eşleme    : `fieldRoles.applyFieldRoles`        (kayıtlı cihaz eşlemesi)
 *   kapı      : `btStream.legacyPositionEvidence`   → `positionSource.positionPairEvidence`
 *   birim     : `deviceUnits` (kapının içinde; ikinci çarpan YOK)
 *   karar     : `measuredPairProbe.decideMappingCandidate` — TEK kural, kopya yok
 *
 * Yolun iki hâli ölçülür (karıştırılmaz):
 *   A) **eşlemesiz canlı yol**: sütun adları `#1…#12` → `resolveLegacyFieldColumns`
 *      X/Y bulamaz → kapı HÜKÜM VERMEZ ("kanıt yok"). Bu bir arıza değil, ölçümdür:
 *      adlandırılmamış akışta konum kanalı İDDİA EDİLMEZ.
 *   B) **eşlemeli canlı yol**: kayıtlı eşleme (varsayılan `ble:PROTON`) sütunları
 *      kanonik ada çevirir; çift metre uzayında ölçülür.
 *
 * Dört ayırt edici (aynı sıra ve aynı eşikler `measuredPairProbe`tan):
 *   1) TEKRAR  : aynı çift kaç oturumda canlı yolda `measured`?
 *   2) YAPI    : canlı çiftin adım CV'si + düz koşu payı (`pairStructure`)
 *   3) SIRA    : SATIR SIRASI karıştırılınca canlı yol ne diyor?
 *   4) EŞ     : partner sütun yerine aynı ölçekte GÜRÜLTÜ konunca canlı yol ne diyor?
 *
 * Sınır (raporda yazılır): ölçüm KAYITTAN beslenir — bu makinede bağlı cihaz yok,
 * yani "canlı BLE akışı" ölçülmedi; ölçülen şey canlı yolun kendi kodudur.
 *
 * Kullanım:
 *   node scripts/livePairProbe.mjs [--dir <klasör>] [--out <rapor.md>]
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { collectLegacyRows, createBtJsonAssembler, legacyPositionEvidence } from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { coordUnitFactor } from "../ui/device/deviceUnits.js";
import {
  MIN_SESSIONS,
  MIN_STRAIGHTNESS,
  MAX_STEP_CV,
  decideMappingCandidate,
  mulberry32,
  pairStructure,
  shuffled,
} from "./measuredPairProbe.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};

const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");

/** Kayıtlı cihaz eşlemesi — YALNIZ `deviceFieldRoles`/`deviceUnits` iki anahtarı okunur. */
export function readLiveMapping(settingsPath = path.join(appData, "Votex", "settings.json")) {
  try {
    const settings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
    const store = settings?.deviceFieldRoles || {};
    const key = Object.keys(store)[0] || null;
    const roles = key ? store[key] || null : null;
    const units = settings?.deviceUnits || {};
    const unit = key ? String(units[key] ?? roles?.unit ?? "") : String(roles?.unit ?? "");
    return { key, roles, unit };
  } catch {
    return { key: null, roles: null, unit: "" };
  }
}

/**
 * CANLI YOLUN KENDİSİ — panel/oynatma ile aynı zincir:
 * eşleme → `legacyPositionEvidence` (sütun çözümü + birim + kapı).
 *
 * @param {string[]} columns
 * @param {Array<Array<unknown>>} rows
 * @param {{roles?:object|null, unit?:string}} [options]
 */
export function livePath(columns, rows, { roles = null, unit = "" } = {}) {
  const mapped = roles ? applyFieldRoles(columns, roles) : null;
  const shown = mapped?.ok ? mapped.columns : columns;
  const probe = legacyPositionEvidence(shown, rows, { unit });
  return {
    mapped: !!mapped?.ok,
    shown,
    cols: probe.cols,
    converted: probe.converted,
    evidence: probe.evidence,
    kind: probe.evidence?.kind || "kanıt yok",
  };
}

/** Canlı çiftin METRE değerleri (kapının kendi dönüşümünden sonra). */
export function livePairValues(probe) {
  const cols = probe?.cols;
  const rows = probe?.converted?.rows;
  if (!cols || !Array.isArray(rows)) return { xs: [], ys: [] };
  const xs = [];
  const ys = [];
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const x = Number(row[cols.xm]);
    const y = Number(row[cols.ym]);
    xs.push(Number.isFinite(x) ? x : null);
    ys.push(Number.isFinite(y) ? y : null);
  }
  return { xs, ys };
}

/** Satır SIRASINI deterministik karıştırır (değerler aynı, sıra bozulur). */
export function shuffleRows(rows, seed = 101) {
  return shuffled(Array.isArray(rows) ? rows : [], mulberry32(seed));
}

/**
 * Partner sütunu GÜRÜLTÜYLE değiştirir — X dokunulmaz.
 *
 * Gürültü, partnerin GERÇEK salınımına eşit ölçekte üretilir (metre), sonra
 * kaydın birimine geri yazılır: canlı yol yine aynı birim dönüşümünden geçsin.
 *
 * @param {Array<Array<unknown>>} rows
 * @param {{ym:number, unit?:string}} input
 */
export function noisePartnerRows(rows, { ym, spanM = 1.5, unit = "", seed = 997 } = {}) {
  const factor = coordUnitFactor(unit) || 1;
  const span = Math.max(0.5, Math.min(3, Number(spanM) || 1.5));
  const rand = mulberry32(seed);
  return (Array.isArray(rows) ? rows : []).map((row) => {
    if (!Array.isArray(row)) return row;
    const next = row.slice();
    next[ym] = ((rand() - 0.5) * span) / factor;
    return next;
  });
}

/** Kayıt → canlı yol ölçümü (tek dosya, iki hâl: eşlemesiz · eşlemeli). */
export function measureFile(file, mapping, { unitOverride = "" } = {}) {
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createBtJsonAssembler();
  assembler.pushBase64(base64);
  const { columns, rows } = collectLegacyRows(assembler.values());
  const unit = unitOverride || mapping?.unit || "";
  const bare = livePath(columns, rows, { roles: null, unit });
  const roles = mapping?.roles || null;
  const mapped = livePath(columns, rows, { roles, unit });
  const pair = livePairValues(mapped);
  const clean = {
    xs: pair.xs.filter((v) => v !== null),
    ys: pair.ys.filter((v) => v !== null),
  };
  const structure = pairStructure(clean);
  const spanY = mapped.evidence?.spanY ?? 1.5;
  const shuffledKind = mapped.cols
    ? livePath(columns, shuffleRows(rows, 101 + (mapped.cols.ym || 0)), { roles, unit }).kind
    : "kanıt yok";
  const noiseKind = mapped.cols
    ? livePath(columns, noisePartnerRows(rows, { ym: mapped.cols.ym, spanM: spanY, unit }), {
        roles,
        unit,
      }).kind
    : "kanıt yok";
  return {
    file: path.basename(file),
    rows: rows.length,
    width: columns.length,
    columns: columns.slice(),
    bareKind: bare.kind,
    bareResolved: !!bare.cols,
    mapped: mapped.mapped,
    kind: mapped.kind,
    evidence: mapped.evidence,
    pairLabel: mapped.cols
      ? `${roles?.x_pos || `#${mapped.cols.xm + 1}`}/${roles?.y_pos || `#${mapped.cols.ym + 1}`}`
      : "—",
    structure,
    shuffledKind,
    noiseKind,
  };
}

const r3 = (n) => (Number.isFinite(n) ? String(Math.round(n * 1000) / 1000).replace(".", ",") : "—");
const r2 = (n) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100).replace(".", ",") : "—");

/**
 * Ölçümü koştur, raporu yaz.
 * @param {{directory?:string, out?:string}} [options]
 */
export function runLiveProbe({ directory = "", out = "" } = {}) {
  const dir = directory || arg("--dir", path.join(appData, "Votex", "recordings"));
  const mapping = readLiveMapping();
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".bin"))
    .map((f) => path.join(dir, f))
    .filter((f) => fs.statSync(f).size > 0)
    .sort();

  const results = files.map((file) => measureFile(file, mapping));

  // 1) TEKRAR — aynı çift kaç OTURUMDA canlı yolda measured?
  const sessions = {};
  for (const r of results) {
    if (r.kind !== "measured" || !r.pairLabel || r.pairLabel === "—") continue;
    sessions[r.pairLabel] = (sessions[r.pairLabel] || 0) + 1;
  }

  const decided = results.map((r) => {
    const count = r.kind === "measured" ? sessions[r.pairLabel] || 0 : 0;
    const decision = decideMappingCandidate({
      realKind: r.kind,
      sessions: count,
      shuffledKind: r.shuffledKind,
      noisePartnerKind: r.noiseKind,
      structure: r.structure,
    });
    return { ...r, sessions: count, decision };
  });

  const byKind = {};
  for (const r of results) byKind[r.kind] = (byKind[r.kind] || 0) + 1;
  const measured = decided.filter((r) => r.kind === "measured");
  const candidates = decided.filter((r) => r.decision.candidate);

  const lines = [];
  lines.push("# Canlı akış yolunda `measured` hükmü — dört ayırt edici");
  lines.push("");
  lines.push(`Tarih: ${new Date().toISOString()}`);
  lines.push(`Klasör: \`${dir}\` · kayıt: ${results.length}`);
  lines.push(
    `Kayıtlı eşleme: ${mapping.key ? `\`${mapping.key}\`` : "(yok)"} · birim: ${
      mapping.unit ? `\`${mapping.unit}\`` : "verilmedi (canlı yolun varsayılanı)"
    }`,
  );
  lines.push("");
  lines.push("## Canlı yol (kopya yok, üretim fonksiyonları)");
  lines.push("");
  lines.push(
    "`btStream.createBtJsonAssembler` → `collectLegacyRows` → `fieldRoles.applyFieldRoles` → " +
      "`btStream.legacyPositionEvidence` (sütun çözümü + `deviceUnits` birim dönüşümü + " +
      "`positionSource.positionPairEvidence`) · karar `measuredPairProbe.decideMappingCandidate`.",
  );
  lines.push("");
  lines.push(
    `Eşikler (aynı kaynaktan): tekrar ≥${MIN_SESSIONS} oturum · düz koşu ≥${MIN_STRAIGHTNESS} · ` +
      `adım CV ≤${MAX_STEP_CV} (kaba kapı).`,
  );
  lines.push("");
  lines.push("## Ölçüm");
  lines.push("");
  lines.push("| kayıt | satır | sütun | eşlemesiz canlı yol | eşleme | canlı `measured` | çift | eş | sıra | adım CV | düz koşu |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of decided) {
    lines.push(
      `| ${r.file} | ${r.rows} | ${r.width} | ${r.bareKind}${r.bareResolved ? "" : " (sütun çözülmedi)"} | ${
        r.mapped ? "uygulandı" : "yok"
      } | ${r.kind} | ${r.pairLabel} | ${r.noiseKind} | ${r.shuffledKind} | ${r3(
        r.structure?.stepCV,
      )} | ${r2(r.structure?.straightness)} |`,
    );
  }
  lines.push("");
  lines.push("## Karar (tek yer: `decideMappingCandidate` — canlı yol değerleriyle)");
  lines.push("");
  if (!measured.length) {
    lines.push(
      "- Canlı yolda `measured` çıkan kayıt YOK — dört ayırt ediciye girecek aday yok, " +
        "hüküm verilmedi (bu bir başarı değil, ölçümdür).",
    );
  } else {
    for (const r of measured) {
      lines.push(
        `- **${r.pairLabel}** (${r.file}): ${r.decision.candidate ? "EŞLEME ADAYI" : "öneri yok"} — ${
          r.decision.reasons.length ? r.decision.reasons.join(" · ") : "dört ayırt edici de geçti"
        }`,
      );
    }
  }
  lines.push("");
  lines.push("## Özet");
  lines.push("");
  lines.push(`- canlı yol kararı: ${Object.entries(byKind).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
  lines.push(`- eşlemesiz canlı yol: ${results.filter((r) => !r.bareResolved).length}/${results.length} kayıtta sütun çözülmedi (hüküm yok)`);
  lines.push(`- canlı yolda \`measured\`: ${measured.length} kayıt · eşleme adayı: ${candidates.length}`);
  lines.push("");
  lines.push(
    `**Sonuç: canlı akış yolunda ${candidates.length ? `${candidates.length} eşleme adayı` : "EŞLEME ÖNERİSİ ÇIKMADI"}.** ` +
      "Canlı yol da `measured` hükmünü tek başına kanıt saymıyor: dört ayırt edici geçmedikçe öneri üretilmiyor.",
  );
  lines.push("");
  lines.push("## Sınırlar");
  lines.push("");
  lines.push(
    "- Ölçüm KAYITTAN beslenir: bu makinede bağlı cihaz yok, yani gerçek canlı BLE akışı ölçülmedi — " +
      "ölçülen şey canlı yolun kendi kodu ve aynı fonksiyonlar.",
  );
  lines.push(
    "- Eşikler `measuredPairProbe`ta SEÇİLMİŞ eşiklerdir (kontrollere göre), bu iş için yeniden kalibre edilmedi; " +
      "ikinci bir eşik kümesi yazılmadı.",
  );
  lines.push(
    "- Sütun çözülmeyen (eşlemesiz) kayıtta canlı yol kapıya HİÇ varmıyor: \"kanıt yok\" ≠ \"konum değil\"; " +
      "bu yüzden o kayıtlar karara girmiyor, tabloda ayrı görünüyor.",
  );
  lines.push("");

  const outDir = path.join(root, "reports", "konum-kaynagi-ag");
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = out || path.join(outDir, "canli-cift-sinamasi.md");
  writeSectionsReport({ reportPath: outFile, jsonPath: String(outFile).replace(/\.md$/, ".json"), lines: String(`${lines.join("\n")}\n`).split("\n") });;
  return { results: decided, summary: { byKind, measured: measured.length, candidates }, out: outFile, lines, mapping };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { lines, summary, out, mapping } = runLiveProbe();
  console.log(lines.join("\n"));
  console.log(`\nrapor: ${out}`);
  console.log(
    `JSON: ${JSON.stringify({
      mapping: mapping.key,
      unit: mapping.unit || "(varsayılan)",
      kinds: summary.byKind,
      measured: summary.measured,
      candidates: summary.candidates,
    })}`,
  );
}
import { writeSectionsReport } from "./reportBlocks.mjs";

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/konum-kaynagi-ag/canli-cift-sinamasi.md",
];
