#!/usr/bin/env node
/**
 * structureMergeThresholdProbe.mjs — BİRLEŞME EŞİKLERİNİ GERÇEK KAYITTA SÜPÜR.
 *
 * Soru: `MERGE.SIZE_TOLERANCE` · `MERGE.DEPTH_TOLERANCE_M` · `MERGE.MAX_GAP_CELLS`
 * gerçek sahada ayrışıyor mu, yoksa uydurma mı? Eşiği tahminle değiştirmek
 * yerine her aday değer GERÇEK kayıtta ve KARIŞTIRILMIŞ değer kontrolünde
 * koşulur; ayrışma yoksa sabit DEĞİŞTİRİLMEZ, sınır rapora yazılır.
 *
 * Zincir ÜRETİMİN kendisidir (ikinci bir tespit/birleştirme kuralı yok):
 *   kayıt → `pointsFromRecordingBase64` (konum kapısı)
 *         → konum reddedilirse CANLI yolun geri dönüşü `stepGridPoints`
 *   sinyal → `legacyRowMagnitude` (üç eksen → hypot · tek kanal → kendi değeri)
 *   ızgara → `dataGrid.buildDataGrid`
 *   tespit → `liveAnalysis.analyzeLiveCells`
 *   eşleştirme → `structureMerge.mergeVoids` (tolerans/boşluk/derinlik parametre)
 *
 * ÖLÇÜ BİRİMİ DÜRÜSTLÜĞÜ:
 *   - Konum kanalı olan kayıtta uzunluk/derinlik METREDİR (`path: "points"`).
 *   - Konum kapısı reddedince (bu makinenin kayıtlarının çoğu) canlı yol adım
 *     ızgarasına düşer: hücre = TARAMA SIRASI, metre iddiası YOKTUR
 *     (`path: "step-grid"`). Orada ölçülen oranlar (göreli EN/BOY, hücre
 *     cinsinden boşluk, model birimi derinlik) hâlâ karşılaştırılabilir;
 *     ama "0,5 m" gibi bir hüküm YAZILMAZ.
 *
 * HASSASİYET: boşluk tespiti hassasiyet yüzdesine bağlıdır (`tieredStructureSets`
 * kesimi). Ölçüm tek bir yüzdeye bakmaz; kademelerin hepsinde koşar — "boşluk
 * hiç yok" hükmü ancak tüm kademelerde doğruysa yazılır.
 *
 * ÇALIŞTIRMA (düz `node` olmaz: üretim modülleri JSON içe aktarır, Vite gerekir):
 *   VOTEX_STRUCTURE_MERGE_AUDIT=1 npx vitest run scripts/structureMergeThresholdProbe.test.js
 *   (isteğe bağlı: VOTEX_MERGE_LIMIT=12 · VOTEX_RECORD_DIR=<klasör> ·
 *    VOTEX_MERGE_SENSITIVITIES=20,35,50,65,80)
 * Çıktı: reports/birlesik-bosluk/esikler-latest.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import { collectLegacyRows, legacyRowMagnitude, resolveLegacyFieldColumns } from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { findStepColumn, stepGridPoints } from "../ui/live/stepGrid.js";
import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { boxGapM, detectionBox, mergeVoids } from "../ui/live/structureMerge.js";
import { vectorEdgeSegments } from "../ui/hybrid/vectorEdges.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "birlesik-bosluk");

export const TOLERANCES = [0.05, 0.1, 0.15, 0.2, 0.25, 0.35, 0.5];
export const GAP_CELLS = [0, 1, 2, 3];
export const DEPTHS = [0.2, 0.35, 0.5, 0.75, 1.0];
export const SENSITIVITIES = [20, 35, 50, 65, 80];

const round = (v, d = 3) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
const sortNums = (values) => [...values.filter((v) => Number.isFinite(v))].sort((x, y) => x - y);
const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : null);

/** Deterministik karıştırma (kontrol grubu; `structureMergeProbe.test.js` ile aynı LCG). */
export function shuffled(values, seed = 20261109) {
  const list = [...values];
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Uygulamanın KAYITLI alan eşlemesi (sonda kendi eşlemesini uydurmaz). */
export function savedRoles() {
  try {
    const file = path.join(APPDATA, "Votex", "settings.json");
    if (!fs.existsSync(file)) return null;
    const settings = JSON.parse(fs.readFileSync(file, "utf8"));
    const roles = settings.deviceFieldRoles || {};
    const profiles = settings.deviceProfiles || {};
    const key = Object.keys(roles)[0] || null;
    if (!key || !roles[key] || typeof roles[key] !== "object") return null;
    return { key, fieldRoles: roles[key], unit: String(profiles[key]?.unit || "cm") };
  } catch {
    return null;
  }
}

/** Kayıt → noktalar (konum varsa metrelik, yoksa CANLI yolun adım ızgarası). */
export function pointsOf(file, roles) {
  const base64 = fs.readFileSync(file).toString("base64");
  const positional = pointsFromRecordingBase64(base64, {
    fieldRoles: roles?.fieldRoles ?? null,
    unit: roles?.unit ?? "cm",
  });
  if (positional.points?.length) {
    return { path: "points", points: positional.points, positionNote: "" };
  }
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const { columns, rows } = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(columns, roles.fieldRoles) : null;
  const shown = mapped?.ok ? mapped.columns : columns;
  const cols = resolveLegacyFieldColumns(shown);
  // SİNYAL ÜRETİM KURALINDAN: |B| = `legacyRowMagnitude` (üç eksen → hypot, tek
  // kanal → kendi değeri), `stepGridPoints`e `signalOf` ile verilir — canlı hat da
  // böyle yapar (sütun kopyalama yok; hesap ikinci kez yazılmadı).
  const grid = stepGridPoints({
    rows,
    stepIndex: findStepColumn(rows),
    signalOf: (row) => legacyRowMagnitude(row, cols),
  });
  return {
    path: "step-grid",
    points: grid.ok ? grid.points : [],
    positionNote: positional.positionNote || grid.shortNote || "",
  };
}

/**
 * Bir kayıt için verilen hassasiyette gerçek + kontrol ızgaraları.
 * @param {string} file
 * @param {{fieldRoles?:object, unit?:string}|null} roles
 * @param {number} sensitivity
 */
export function measure(file, roles, sensitivity = 50) {
  const { path: source, points, positionNote } = pointsOf(file, roles);
  if (!points.length) return { source, sensitivity, error: "nokta yok (konum ve adım ızgarası veri döndürmedi)", positionNote };
  // Çerçeve üretimin kayıt planıyla kurulur (`planRecording`): metre yalnız konum
  // noktalarından gelir. Adım ızgarası (`step-grid`) için çerçeve metre değildir.
  const framePlan = source === "points" ? planRecording({ points }) : null;
  const grid = buildDataGrid({
    points,
    frame: framePlan?.frame ?? null,
    gridRes: framePlan?.gridRes,
  });
  // Üretimin boşluk kenarı + gruplanmış boşluk kutuları (`vectorEdgeSegments(...).gaps`).
  const vectorGaps = vectorEdgeSegments(grid.cells, { gridRes: grid.gridRes, frame: grid.frame }).gaps;
  const numericCells = (grid.cells || []).filter((cell) => Number.isFinite(Number(cell?.magnetic ?? cell?.nT))).length;
  const analysis = analyzeLiveCells({ cells: grid.cells, frame: grid.frame, gridRes: grid.gridRes, sensitivity });
  const controlValues = shuffled(grid.cells.map((cell) => cell.magnetic));
  const controlCells = grid.cells.map((cell, index) => ({ ...cell, magnetic: controlValues[index], nT: controlValues[index] }));
  const control = analyzeLiveCells({ cells: controlCells, frame: grid.frame, gridRes: grid.gridRes, sensitivity });
  const stepM = (Number(grid.frame.widthM) + Number(grid.frame.lengthM)) / 2 / (Number(grid.gridRes) || 1);

  // Tespit çifti dağılımı: eşiklerin NEREYE düştüğünü ölçen ham sayılar.
  const voids = (analysis.detections || []).filter((det) => det.type === "void");
  const relLong = [];
  const relShort = [];
  const gapCells = [];
  const depthDiff = [];
  for (let i = 0; i < voids.length; i += 1) {
    for (let j = i + 1; j < voids.length; j += 1) {
      const a = voids[i];
      const b = voids[j];
      const la = Math.max(Number(a.widthM) || 0, Number(a.lengthM) || 0);
      const lb = Math.max(Number(b.widthM) || 0, Number(b.lengthM) || 0);
      const sa = Math.min(Number(a.widthM) || 0, Number(a.lengthM) || 0);
      const sb = Math.min(Number(b.widthM) || 0, Number(b.lengthM) || 0);
      if (!(la > 0 && lb > 0)) continue;
      relLong.push(Math.abs(la - lb) / Math.max(la, lb));
      relShort.push(Math.abs(sa - sb) / Math.max(sa, sb));
      const gap = boxGapM(detectionBox(a), detectionBox(b));
      if (gap !== null && stepM > 0) gapCells.push(gap / stepM);
      if (a.depthKnown === true && b.depthKnown === true) depthDiff.push(Math.abs(Number(a.depth) - Number(b.depth)));
    }
  }
  return {
    source,
    sensitivity,
    positionNote,
    cells: numericCells,
    detections: analysis.detections || [],
    controlDetections: control.detections || [],
    frame: grid.frame,
    gridRes: grid.gridRes,
    vectorGaps: vectorGaps.map((gap) => ({ cells: gap.cells, widthM: gap.widthM, lengthM: gap.lengthM })),
    voids: voids.length,
    pairs: {
      count: relLong.length,
      relLong: sortNums(relLong),
      relShort: sortNums(relShort),
      gapCells: sortNums(gapCells),
      depthDiff: sortNums(depthDiff),
    },
  };
}

/**
 * Hassasiyet kademelerini oku. Boş/bozuk değer VARSAYILANA düşer — `"".split(",")`
 * `[""]` verir ve `Number("") === 0` yüzünden süpürme sessizce tek kademe (%0)
 * koşuyordu (ölçüldü).
 * @param {string|undefined|null} value
 */
export function parseSensitivities(value) {
  const list = String(value ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter((v) => v !== "")
    .map(Number)
    .filter((v) => Number.isFinite(v) && v >= 0 && v <= 100);
  return list.length ? list : SENSITIVITIES;
}

/** Tolerans/boşluk/derinlik süpürmesi: gerçek ↔ kontrol. */
export function sweep(rec) {
  const rows = [];
  for (const tolerance of TOLERANCES) {
    for (const gapCells of GAP_CELLS) {
      for (const depthToleranceM of DEPTHS) {
        const common = { frame: rec.frame, gridRes: rec.gridRes, tolerance, gapCells, depthToleranceM };
        const real = mergeVoids(rec.detections, common);
        const control = mergeVoids(rec.controlDetections, common);
        const realMembers = real.bodies.reduce((sum, body) => sum + (body.memberCount || 0), 0);
        const controlMembers = control.bodies.reduce((sum, body) => sum + (body.memberCount || 0), 0);
        rows.push({
          sensitivity: rec.sensitivity,
          tolerance,
          gapCells,
          depthToleranceM,
          realBodies: real.bodies.length,
          realMembers,
          controlBodies: control.bodies.length,
          controlMembers,
        });
      }
    }
  }
  return rows;
}

/**
 * Ölçümü koş ve raporu yaz. Dönüş değeri özet ÖLÇÜMDÜR (hüküm değil).
 * @param {{limit?:number, dir?:string, sensitivities?:number[]}} [options]
 */
export function runThresholdProbe({ limit: limitArg = null, dir: dirArg = null, sensitivities: sensArg = null } = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_MERGE_LIMIT ?? 8) || 8);
  const dir = path.resolve(dirArg ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  const sensitivities = Array.isArray(sensArg) && sensArg.length
    ? sensArg
    : parseSensitivities(process.env.VOTEX_MERGE_SENSITIVITIES);
  const roles = savedRoles();
  const files = fs.existsSync(dir)
    ? fs.readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith(".bin"))
      .map((name) => path.join(dir, name))
      .filter((file) => {
        try { return fs.statSync(file).size > 0; } catch { return false; }
      })
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      .slice(0, limit)
    : [];
  if (!files.length) return { files: 0, usable: 0, error: `kayıt yok: ${dir}`, reportPath: null };

  console.log(`eşik süpürmesi: ${files.length} kayıt · hassasiyet ${sensitivities.join("/")} · ${dir}`);
  console.log(`roles: ${roles ? roles.key : "(kayıtlı eşleme yok — adım ızgarası)"}`);
  const records = [];
  for (const file of files) {
    for (const sensitivity of sensitivities) {
      const rec = measure(file, roles, sensitivity);
      rec.name = path.basename(file);
      records.push(rec);
      if (rec.error) {
        if (sensitivity === sensitivities[0]) console.log(`${rec.name} · ÖLÇÜLEMEDİ: ${rec.error}`);
        continue;
      }
      const p = rec.pairs;
      if (!rec.voids && sensitivity !== 50) continue; // sessiz: yalnız %50 satırı + boşluk olanlar
      console.log(
        `${rec.name} · ${rec.source} · %${sensitivity} · ${rec.cells} hücre · boşluk ${rec.voids} · çift ${p.count}`
        + ` · göreli EN/BOY p50 ${round(pct(p.relLong, 0.5))} / p90 ${round(pct(p.relLong, 0.9))}`
        + ` · boşluk(hücre) p50 ${round(pct(p.gapCells, 0.5), 2)} / p90 ${round(pct(p.gapCells, 0.9), 2)}`
        + ` · derinlik farkı p50 ${round(pct(p.depthDiff, 0.5), 2)}`,
      );
    }
  }

  const usable = records.filter((rec) => !rec.error);
  const configs = new Map();
  for (const rec of usable) {
    for (const row of sweep(rec)) {
      const key = `${row.sensitivity}|${row.tolerance}|${row.gapCells}|${row.depthToleranceM}`;
      const acc = configs.get(key) || {
        sensitivity: row.sensitivity,
        tolerance: row.tolerance,
        gapCells: row.gapCells,
        depthToleranceM: row.depthToleranceM,
        realBodies: 0,
        realMembers: 0,
        controlBodies: 0,
        controlMembers: 0,
        records: 0,
        split: 0,
      };
      acc.realBodies += row.realBodies;
      acc.realMembers += row.realMembers;
      acc.controlBodies += row.controlBodies;
      acc.controlMembers += row.controlMembers;
      acc.records += 1;
      acc.split += row.realMembers > row.controlMembers ? 1 : 0;
      configs.set(key, acc);
    }
  }
  const ranked = [...configs.values()].sort(
    (a, b) => (b.realMembers - b.controlMembers) - (a.realMembers - a.controlMembers) || a.tolerance - b.tolerance,
  );
  const production = [...configs.values()].filter(
    (row) => row.tolerance === 0.25 && row.gapCells === 1 && row.depthToleranceM === 0.5,
  );
  const totalVoids = usable.reduce((sum, rec) => sum + rec.voids, 0);
  const totalPairs = usable.reduce((sum, rec) => sum + rec.pairs.count, 0);
  const splitRuns = production.reduce((sum, row) => sum + row.split, 0);
  const productionMembers = production.reduce((sum, row) => sum + row.realMembers + row.controlMembers, 0);

  console.log("\n== SÜPÜRME (gerçek − kontrol) ==");
  for (const row of ranked.slice(0, 12)) {
    console.log(
      `%${row.sensitivity} · tolerans ${row.tolerance} · boşluk ${row.gapCells} hücre · derinlik ${row.depthToleranceM}`
      + ` → gerçek ${row.realBodies} gövde/${row.realMembers} üye · kontrol ${row.controlBodies}/${row.controlMembers}`
      + ` · ayrışan kayıt ${row.split}/${row.records}`,
    );
  }
  console.log(`\nboşluk tespiti: ${totalVoids} · boşluk çifti: ${totalPairs} · koşum: ${usable.length}`);
  console.log(
    `ÜRETİMDEKİ EŞİK (0.25 · 1 hücre · 0.5): ayrışan koşum ${splitRuns}/${usable.length}`
    + ` · toplam üye (gerçek+kontrol) ${productionMembers}`,
  );

  const lines = [
    "# Birleşme eşikleri — gerçek kayıt süpürmesi",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Alan eşlemesi: \`${roles ? roles.key : "(yok)"}\``,
    `- Hassasiyet kademeleri: ${sensitivities.map((s) => `%${s}`).join(" · ")}`,
    `- Ölçüm: ${new Date().toISOString()}`,
    `- Kayıt: ${files.length} · koşum: ${usable.length} · boşluk tespiti: ${totalVoids} · boşluk çifti: ${totalPairs}`,
    "",
    "## Tespit çifti dağılımı (eşiklerin düştüğü yer)",
    "",
    "| kayıt | yol | hassasiyet | hücre | boşluk | çift | göreli EN/BOY p50 / p90 | boşluk (hücre) p50 / p90 | derinlik farkı p50 |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  for (const rec of records) {
    if (rec.error) {
      lines.push(`| ${rec.name} | — | — | — | — | — | ölçülemedi: ${rec.error} | — |`);
      continue;
    }
    const p = rec.pairs;
    lines.push(
      `| ${rec.name} | ${rec.source} | %${rec.sensitivity} | ${rec.cells} | ${rec.voids} | ${p.count}`
      + ` | ${round(pct(p.relLong, 0.5))} / ${round(pct(p.relLong, 0.9))}`
      + ` | ${round(pct(p.gapCells, 0.5), 2)} / ${round(pct(p.gapCells, 0.9), 2)}`
      + ` | ${round(pct(p.depthDiff, 0.5), 2)} |`,
    );
  }
  // Boşluk kenarlarının metre ölçüsü (yalnız konum yolunda; step-grid'de null).
  const gapRows = [];
  for (const rec of usable) {
    for (const gap of rec.vectorGaps || []) gapRows.push({ rec, gap });
  }
  const gapW = sortNums(gapRows.map((g) => g.gap.widthM));
  const gapL = sortNums(gapRows.map((g) => g.gap.lengthM));
  console.log(
    `\nvectorGaps: ${gapRows.length} boşluk · metre ${gapW.length} · `
    + `en p50 ${round(pct(gapW, 0.5), 2)} / boy p50 ${round(pct(gapL, 0.5), 2)} m`,
  );
  lines.push(
    "",
    "## surface.vectorGaps (metre)",
    "",
    `- Boşluk kenarı sayısı: ${gapRows.length} · metre ölçülen: ${gapW.length}`,
    `- En (m): min ${round(gapW[0], 3) ?? "—"} · p50 ${round(pct(gapW, 0.5), 3) ?? "—"} · p90 ${round(pct(gapW, 0.9), 3) ?? "—"} · max ${round(gapW[gapW.length - 1], 3) ?? "—"}`,
      `- Boy (m): min ${round(gapL[0], 3) ?? "—"} · p50 ${round(pct(gapL, 0.5), 3) ?? "—"} · p90 ${round(pct(gapL, 0.9), 3) ?? "—"} · max ${round(gapL[gapL.length - 1], 3) ?? "—"}`,
    "",
    "| kayıt | yol | hassasiyet | hücre | en (m) | boy (m) |",
    "|---|---|---|---|---|---|",
    ...(gapRows.length
      ? gapRows.map(({ rec, gap }) => `| ${rec.name} | ${rec.source} | %${rec.sensitivity} | ${gap.cells} | ${gap.widthM ?? "—"} | ${gap.lengthM ?? "—"} |`)
      : ["| — | — | — | — | — | — |"]),
    "",
    "## Süpürmenin ilk sıraları (gerçek − kontrol)",
    "",
    "| hassasiyet | tolerans | boşluk (hücre) | derinlik | gerçek gövde | gerçek üye | kontrol gövde | kontrol üye | ayrışan koşum |",
    "|---|---|---|---|---|---|---|---|---|",
  );
  for (const row of ranked.slice(0, 20)) {
    lines.push(
      `| %${row.sensitivity} | ${row.tolerance} | ${row.gapCells} | ${row.depthToleranceM} | ${row.realBodies} | ${row.realMembers}`
      + ` | ${row.controlBodies} | ${row.controlMembers} | ${row.split}/${row.records} |`,
    );
  }
  lines.push(
    "",
    "## Üretimdeki eşik",
    "",
    "| hassasiyet | ayrışan koşum | gerçek üye | kontrol üye |",
    "|---|---|---|---|",
  );
  for (const row of production) {
    lines.push(`| %${row.sensitivity} | ${row.split}/${row.records} | ${row.realMembers} | ${row.controlMembers} |`);
  }
  lines.push(
    "",
    "## Sınırlar (hüküm değil, ölçüm sınırı)",
    "",
    `- Ölçülen yol: ${[...new Set(usable.map((rec) => rec.source))].join(", ") || "—"}.`,
    "- `step-grid` yolunda hücre TARAMA SIRASIDIR: göreli EN/BOY oranı ve hücre cinsinden boşluk karşılaştırılabilir, METRE iddiası yoktur.",
    "- Derinlik model birimidir; metreye çevrilmeden eşik hükmü yazılmaz.",
    "- Karıştırılmış kontrol gerçeği geçiyorsa sayı eşikten değil ızgara geometrisinden doğuyor demektir.",
    `- Üretim eşiği ${splitRuns}/${usable.length} koşumda kontrolü geçti; boşluk çifti ${totalPairs} → eşik sırası ayrıştırılabilir mi sorusunun cevabı bu sayılardadır.`,
  );
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = path.join(OUT_DIR, "esikler-latest.md");
  writeSectionsReport({ reportPath: reportPath, jsonPath: String(reportPath).replace(/\.md$/, ".json"), lines: lines });
  console.log(`\nrapor: ${reportPath}`);
  return {
    files: files.length,
    usable: usable.length,
    totalVoids,
    totalPairs,
    production,
    ranked,
    reportPath,
    paths: [...new Set(usable.map((rec) => rec.source))],
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/birlesik-bosluk/esikler-latest.md",
];
