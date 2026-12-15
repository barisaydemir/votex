#!/usr/bin/env node
/**
 * buildingTunnelGateProbe.mjs — BİNA / TÜNEL KAPISI ÖLÇÜMÜ (gerçek kayıt).
 *
 * Soru: tünel sınıfı betonarme binada hangi kanıtla ayrılır? Bu sonda ÜRETİM
 * zincirini koşar (kayıt → noktalar → ızgara → `analyzeLiveCells`) ve her düşük
 * tespit için ölçer:
 *   - karşılıklı iki duvar desteği (`tunnelWalls.opposingWalls`),
 *   - derinlik / hücre adımı oranı,
 *   - mevcut (eski) tünel sayısı ve yeni kapıdan geçen tünel sayısı.
 *
 * Kontrol: aynı hücrelerin manyetiği deterministik karıştırılır; ayrışma
 * gerçek ↔ karıştırılmış karşılaştırmasından okunur.
 *
 * ÇALIŞTIRMA (düz node olmaz):
 *   VOTEX_BUILDING_GATE_AUDIT=1 npx vitest run scripts/buildingTunnelGateProbe.test.js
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
import { computeGridStats } from "../ui/hybrid/structureTiers.js";
import { mergeVoids } from "../ui/live/structureMerge.js";
import { clusterBoxOfDetection, opposingWalls, surfaceDepthReference, tunnelDepthGate } from "../ui/hybrid/tunnelWalls.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "canli-bina");

const round = (v, d = 3) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

export function shuffled(values, seed = 20261211) {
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

export function pointsOf(file, roles) {
  const base64 = fs.readFileSync(file).toString("base64");
  const positional = pointsFromRecordingBase64(base64, {
    fieldRoles: roles?.fieldRoles ?? null,
    unit: roles?.unit ?? "cm",
  });
  if (positional.points?.length) return { source: "points", points: positional.points };
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const { columns, rows } = collectLegacyRows(assembler.values());
  const mapped = roles?.fieldRoles ? applyFieldRoles(columns, roles.fieldRoles) : null;
  const shown = mapped?.ok ? mapped.columns : columns;
  const cols = resolveLegacyFieldColumns(shown);
  const grid = stepGridPoints({
    rows,
    stepIndex: findStepColumn(rows),
    signalOf: (row) => legacyRowMagnitude(row, cols),
  });
  return { source: "step-grid", points: grid.ok ? grid.points : [] };
}

/** Tek kayıt: eski/yeni tünel sayısı + duvar/derinlik dağılımı. */
export function measureBuildingGate(file, roles, sensitivity = 50) {
  const name = path.basename(file);
  const { source, points } = pointsOf(file, roles);
  if (!points.length) return { name, source, error: "nokta yok" };
  const framePlan = source === "points" ? planRecording({ points }) : null;
  const grid = buildDataGrid({ points, frame: framePlan?.frame ?? null, gridRes: framePlan?.gridRes });
  const frame = grid.frame;
  const res = grid.gridRes;
  const analysis = analyzeLiveCells({ cells: grid.cells, frame, gridRes: res, sensitivity });
  const stats = computeGridStats(grid.cells);
  const widthM = Number(frame?.widthM);
  const lengthM = Number(frame?.lengthM);
  const cellStepM = widthM > 0 && lengthM > 0 && res > 0 ? ((widthM + lengthM) / 2) / res : null;
  const seedZ = analysis.parameters?.seedZ ?? 1.75;

  const controlValues = shuffled(grid.cells.map((cell) => cell.magnetic));
  const controlCells = grid.cells.map((cell, index) => ({ ...cell, magnetic: controlValues[index], nT: controlValues[index] }));
  const control = analyzeLiveCells({ cells: controlCells, frame, gridRes: res, sensitivity });

  const inspect = (detections, depthGrid) => {
    const lows = (detections || []).filter((det) => ["void", "tunnel", "chamber"].includes(String(det.type)));
    // Derinlik referansı ÜRETİMLE aynı kuraldan (tek kaynak
    // `surfaceDepthReference`): turun TÜM derinlik ızgarasının medyanı.
    // Aday listesinden okunmaz — tek aday kendi referansını üretmesin.
    const referenceDepthM = surfaceDepthReference(depthGrid);
    return lows.map((det) => {
      const box = clusterBoxOfDetection(det, { widthM, lengthM });
      const walls = opposingWalls({ cells: grid.cells, cluster: box, gridRes: res, stats, seedZ });
      const depth = tunnelDepthGate({ depth: det.depth, depthKnown: det.depthKnown === true, referenceDepthM });
      return {
        type: det.type,
        walls,
        depth,
        referenceDepthM,
        tunnelNow: det.type === "tunnel",
        tunnelGated: det.type === "tunnel" && walls.ok && depth.ok,
      };
    });
  };
  const rows = inspect(analysis.detections, analysis.depth?.depthGrid);
  const controlRows = inspect(control.detections, control.depth?.depthGrid);
  const tunnels = rows.filter((row) => row.tunnelNow);
  // BİRLEŞTİRME ÖNCE/SONRA: eski kapsam = yalnız `void` girdisi; yeni kapsam =
  // aynı fonksiyon tüm düşük sınıflarla (void · tunnel · chamber).
  const mergeAll = mergeVoids(analysis.detections || [], { frame, gridRes: res });
  const mergeVoidOnly = mergeVoids(
    (analysis.detections || []).filter((det) => String(det.type) === "void"),
    { frame, gridRes: res },
  );
  // ESKİ SINIF KURALI (0.4.846): uzun+ince düşük → tünel, kapı yok. Aynı
  // tespitler üzerinde yeniden kurulur ki birleştirme ÖNCE/SONRA aynı girdiyle
  // karşılaştırılsın (yeni kural bu tespitleri void bıraktı).
  const legacy = (analysis.detections || []).map((det) => {
    if (String(det.type) !== "void") return det;
    const long = Math.max(Number(det.widthM) || 0, Number(det.lengthM) || 0);
    const short = Math.min(Number(det.widthM) || 0, Number(det.lengthM) || 0);
    const aspect = short > 0 ? long / short : 0;
    return aspect >= 2.5 && (Number(det.area) || 0) >= 5 ? { ...det, type: "tunnel" } : det;
  });
  const legacyTunnels = legacy.filter((det) => String(det.type) === "tunnel").length;
  const legacyAll = inspect(legacy, analysis.depth?.depthGrid).filter((row) => row.tunnelNow);
  const legacyRows = legacyAll;
  const legacyMergeOld = mergeVoids(legacy.filter((det) => String(det.type) === "void"), { frame, gridRes: res });
  const legacyMergeNew = mergeVoids(legacy, { frame, gridRes: res });
  return {
    name,
    source,
    cells: grid.cells.length,
    frame,
    gridRes: res,
    cellStepM: round(cellStepM, 3),
    detections: analysis.detections?.length ?? 0,
    lows: rows.length,
    tunnels: tunnels.length,
    gated: rows.filter((row) => row.tunnelGated).length,
    legacyTunnels,
    legacyGated: legacyRows.filter((row) => row.tunnelGated).length,
    legacyAboveNoise: legacyRows.filter((row) => row.walls.ok === true).length,
    legacySideZ: legacyRows.flatMap((row) => [row.walls.sideZA, row.walls.sideZB]).filter((v) => typeof v === "number"),
    legacyNoise: legacyRows.map((row) => row.walls.noise).filter((v) => typeof v === "number"),
    legacyFloor: legacyRows.map((row) => row.walls.background).filter((v) => typeof v === "number"),
    referenceDepthM: rows[0]?.referenceDepthM ?? null,
    bodiesOldScope: mergeVoidOnly.bodies.length,
    bodiesNewScope: mergeAll.bodies.length,
    mergedMembersNew: mergeAll.bodies.reduce((total, body) => total + (body.memberCount || 0), 0),
    // Aynı (eski) tespit kümesi üzerinde kapsam öncesi/sonrası gövde sayısı.
    legacyBodiesOld: legacyMergeOld.bodies.length,
    legacyBodiesNew: legacyMergeNew.bodies.length,
    controlTunnels: controlRows.filter((row) => row.tunnelNow).length,
    controlGated: controlRows.filter((row) => row.tunnelGated).length,
    tunnelWalls: tunnels.map((row) => row.walls.coverage),
    tunnelSideZA: tunnels.map((row) => row.walls.sideZA),
    tunnelSideZB: tunnels.map((row) => row.walls.sideZB),
    tunnelSideMedA: tunnels.map((row) => row.walls.sideA),
    tunnelSideMedB: tunnels.map((row) => row.walls.sideB),
    tunnelBackground: tunnels.map((row) => row.walls.background),
    tunnelNoise: tunnels.map((row) => row.walls.noise),
    tunnelDepths: tunnels.map((row) => round(row.depth.depthM, 2)),
    tunnelDepthCells: tunnels.map((row) => (cellStepM > 0 && row.depth.depthM !== null ? round(row.depth.depthM / cellStepM, 2) : null)),
    wallCoverage: rows.map((row) => row.walls.coverage),
    lowDepthCells: rows.map((row) => (cellStepM > 0 && row.depth.depthM !== null ? round(row.depth.depthM / cellStepM, 2) : null)),
  };
}

/** Koşum: kayıtlar → ölçüm → rapor. */
export function runBuildingGateProbe({ limit = 12, dir = null, sensitivity = 50 } = {}) {
  const recordDir = path.resolve(dir ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  const roles = savedRoles();
  const files = fs.existsSync(recordDir)
    ? fs.readdirSync(recordDir)
      .filter((name) => name.toLowerCase().endsWith(".bin"))
      .map((name) => path.join(recordDir, name))
      .filter((file) => {
        try { return fs.statSync(file).size > 0; } catch { return false; }
      })
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      .slice(0, Math.max(1, limit))
    : [];
  const records = files.map((file) => measureBuildingGate(file, roles, sensitivity));
  const usable = records.filter((rec) => !rec.error);
  const sum = (key) => usable.reduce((total, rec) => total + (Number(rec[key]) || 0), 0);
  const summary = {
    records: usable.length,
    skipped: records.length - usable.length,
    detections: sum("detections"),
    lows: sum("lows"),
    tunnels: sum("tunnels"),
    gated: sum("gated"),
    controlTunnels: sum("controlTunnels"),
    controlGated: sum("controlGated"),
  };
  const lines = [];
  lines.push("# Bina / tünel kapısı — gerçek kayıt ölçümü");
  lines.push("");
  lines.push(`- Tarih: ${new Date().toISOString()} · klasör: \`${recordDir}\``);
  lines.push(`- Zincir: kayıt → noktalar → ızgara → \`analyzeLiveCells\` (üretim) · hassasiyet %${sensitivity}`);
  lines.push("- Duvar: `tunnelWalls.opposingWalls` — İKİ yan bandın medyanı da `arka plan + MAD gürültüsü` ÜSTÜNDE. Sabit σ çarpanı yok; eşik her turda ölçülür.");
  lines.push("- Derinlik: `tunnelWalls.tunnelDepthGate` — mutlak metre eşiği yok; referans turun TÜM derinlik ızgarasının medyanıdır (`surfaceDepthReference`). Aday kendi referansını üretmez. Derinlik modelin tahminidir (cihaz z göndermiyor).");
  lines.push("");
  lines.push("| kayıt | kaynak | hücre | tespit | düşük | tünel | kontrol tünel | gövde (void kapsam) | gövde (yeni kapsam) |");
  lines.push("|---|---|---|---|---|---|---|---|---|");
  for (const rec of records) {
    if (rec.error) {
      lines.push(`| ${rec.name} | — | — | — | — | — | — | — | — |`);
      continue;
    }
    lines.push(`| ${rec.name} | ${rec.source} | ${rec.cells} | ${rec.detections} | ${rec.lows} | ${rec.tunnels} | ${rec.controlTunnels} | ${rec.bodiesOldScope} | ${rec.bodiesNewScope} |`);
  }
  lines.push("");
  lines.push("## Hüküm (ölçüm)");
  lines.push("");
  lines.push(`- Kayıt: **${summary.records}** (atlanan ${summary.skipped})`);
  lines.push(`- Tespit: **${summary.detections}** · düşük (void/tunnel/chamber): **${summary.lows}**`);
  const zs = usable.flatMap((rec) => rec.legacySideZ || []).sort((a, b) => a - b);
  const pctOf = (p) => (zs.length ? zs[Math.min(zs.length - 1, Math.floor(zs.length * p))] : null);
  lines.push(`- Tünel satırı — ESKİ kural (yeniden kuruldu): **${sum("legacyTunnels")}** · YENİ kapı: **${summary.tunnels}** · kontrol (karıştırılmış): **${summary.controlTunnels}**`);
  lines.push(`- ESKİ tünel adaylarında yan duvar yüksekliği (arka plana göre, yalnız BİLGİ): p50 **${pctOf(0.5) ?? "—"}σ** · p90 **${pctOf(0.9) ?? "—"}σ** · maks **${zs.length ? zs[zs.length - 1] : "—"}σ** · iki yanı birlikte gürültü üstü: **${sum("legacyAboveNoise")}/${sum("legacyTunnels")}** · kapıyı geçen **${sum("legacyGated")}/${sum("legacyTunnels")}**`);
  const noises = usable.flatMap((rec) => rec.legacyNoise || []).sort((a, b) => a - b);
  const noisePct = (p) => (noises.length ? noises[Math.min(noises.length - 1, Math.floor(noises.length * p))] : null);
  const refs = usable.map((rec) => rec.referenceDepthM).filter((v) => typeof v === "number").sort((a, b) => a - b);
  const refMid = refs.length ? refs[Math.floor(refs.length / 2)] : null;
  lines.push(`- Ölçülen kapı girdileri: gürültü (MAD) p50 **${noisePct(0.5) ?? "—"}** · maks **${noises.length ? noises[noises.length - 1] : "—"}** · derinlik referansı (tur derinlik dağılımı medyanı) p50 **${refMid ?? "—"}**`);
  lines.push(`- ESKİ tespit kümesinde birleşik gövde — void kapsamı: **${sum("legacyBodiesOld")}** · yeni kapsam: **${sum("legacyBodiesNew")}**`);
  lines.push(`- YENİ tespit kümesinde birleşik gövde — void kapsamı: **${sum("bodiesOldScope")}** · yeni kapsam: **${sum("bodiesNewScope")}** · üye: **${sum("mergedMembersNew")}**`);
  lines.push("");
  lines.push("## Tünel adaylarının ölçüleri");
  lines.push("");
  lines.push("| kayıt | tünel | yan medyan A | yan medyan B | arka plan | gürültü (MAD) | derinlik (m) | derinlik (hücre) |");
  lines.push("|---|---|---|---|---|---|---|---|");
  for (const rec of usable) {
    for (let i = 0; i < rec.tunnels; i += 1) {
      lines.push(`| ${rec.name} | ${i + 1} | ${rec.tunnelSideMedA[i] ?? "—"} | ${rec.tunnelSideMedB[i] ?? "—"} | ${rec.tunnelBackground[i] ?? "—"} | ${rec.tunnelNoise[i] ?? "—"} | ${rec.tunnelDepths[i] ?? "—"} | ${rec.tunnelDepthCells[i] ?? "—"} |`);
    }
  }
  lines.push("");
  lines.push("## Eşik durumu (ölçüldü / ölçülmedi)");
  lines.push("");
  lines.push("| eşik | kaynak | durum |");
  lines.push("|---|---|---|");
  lines.push("| Duvar: yan medyan > arka plan + MAD | Her turda hücrelerden ölçülür (medyan + medyan mutlak sapma) | ÖLÇÜLDÜ — sabit çarpan yok |");
  lines.push("| Duvar: iki yanın birlikte geçmesi (pozitif/negatif ayrımı) | Gerçek kayıtta iki yanı birlikte geçen ESKİ tünel adayı sayısı | ÖLÇÜLMEDİ — pozitif sınıf yok; kapı muhafazakâr |");
  lines.push("| Derinlik: aday ≥ tur derinlik dağılımı medyanı | Turun TÜM derinlik ızgarasının medyanı (`surfaceDepthReference`) | ÖLÇÜLDÜ (göreli, model derinliği) — mutlak metre sınırı yok |");
  lines.push("| Derinlik: sığ/sayısal kesim | Sığ aday ile derin aday ayrımı | ÖLÇÜLMEDİ — ayrışan sınır veride yok |");
  const text = lines.join("\n");
  try {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    writeSectionsReport({ reportPath: path.join(OUT_DIR, "tunel-kapisi-olcumu.md"), jsonPath: String(path.join(OUT_DIR, "tunel-kapisi-olcumu.md")).replace(/\.md$/, ".json"), lines: String(text).split("\n") });
  } catch {
    // rapor yazılamazsa metin döner
  }
  return { records, summary, text };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-bina/tunel-kapisi-olcumu.md",
];
