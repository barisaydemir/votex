#!/usr/bin/env node
/**
 * dipolePairingProbe.mjs — DİPOL EŞLEŞTİRMESİNİN GERÇEK KAYITLARDA ETKİSİ (ölçüm).
 *
 * Üretim zinciri (kayıt → `pointsOf` → `planRecording` → `buildDataGrid` →
 * `analyzeDepth` → `buildStructureDetections` → `tieredStructureSets`) her
 * kayıtta İKİ KEZ koşar: eşleştirme KAPALI ve AÇIK. Ölçülenler:
 *   - operatörün gördüğü negatif tespit (boşluk/oda/tünel/kuyu/iz) sayısının
 *     kaç tanesinin metal kanadı olarak ayrıldığı;
 *   - kanat genlik oranı (kanat düşüşü / metal yükselişi) dağılımı;
 *   - kanat YÖNÜ: induklenmiş dipolde kanat tek yönde (kuzey) toplanmalı.
 *     Toplanma ölçüsü ortalama bileşke uzunluğu R (0 = dağınık, 1 = tek yön).
 *   - KONTROL: aynı hücrelerin manyetiği karıştırılır. Bitişik +/− çiftleri
 *     fiziğe özgüyse karışık veride çift sayısı ve R düşmelidir.
 *
 * ÇALIŞTIRMA (üretim modülleri JSON içe aktarır — düz node olmaz):
 *   VOTEX_DIPOLE_AUDIT=1 npx vitest run scripts/dipolePairingProbe.test.js
 * Ayar: VOTEX_DIPOLE_ROWS (kayıt sayısı, varsayılan tümü).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeDepth } from "../ui/hybrid/depthAnalysis.js";
import { normaliseFrame } from "../ui/hybrid/frameScale.js";
import { robustDisplayRange } from "../ui/hybrid/gridRender.js";
import { LOW_FIELD_K } from "../ui/hybrid/lowField.js";
import { calculateSensitivityParameters, tieredStructureSets } from "../ui/hybrid/sensitivity.js";
import { buildStructureDetections } from "../ui/hybrid/structureTiers.js";
import { boxGapM, pairDipoles } from "../ui/hybrid/dipolePairing.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { pointsOf, savedRoles, shuffled } from "./buildingTunnelGateProbe.mjs";
import { splitSections, templateFromSections, writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Bu sondanın yazdığı rapor (rapor koruması okur). */
export const REPORT_PATHS = ["reports/canli-bina/dipol-eslestirme.md"];
const OUT = path.join(ROOT, ...REPORT_PATHS[0].split("/"));

/** Operatörün mavi gördüğü negatif türler. */
export const LOW_TYPES = Object.freeze(["void", "chamber", "tunnel", "shaft", "trace"]);

export function lowCount(detections = []) {
  return (Array.isArray(detections) ? detections : []).filter((d) => Number(d?.sign) < 0).length;
}

/** Yön listesinin ortalama bileşke uzunluğu (0..1) ve ortalama yönü. */
export function bearingConcentration(bearings = []) {
  const list = bearings.filter(Number.isFinite);
  if (!list.length) return { n: 0, R: null, meanDeg: null };
  let sx = 0;
  let sz = 0;
  for (const deg of list) {
    const rad = (deg * Math.PI) / 180;
    sx += Math.sin(rad);
    sz += Math.cos(rad);
  }
  const R = Math.hypot(sx, sz) / list.length;
  const mean = ((Math.atan2(sx, sz) * 180) / Math.PI + 360) % 360;
  return { n: list.length, R, meanDeg: mean };
}

/** Sekiz yön dilimi sayımı (0 = +z). */
export function bearingSectors(bearings = []) {
  const out = [0, 0, 0, 0, 0, 0, 0, 0];
  for (const deg of bearings.filter(Number.isFinite)) out[Math.floor(((deg + 22.5) % 360) / 45)] += 1;
  return out;
}

/** Üretimle aynı tespit adımı (canlı analiz parametreleri). */
function detectionsOf(cells, frame, res, sensitivity, dipolePairing) {
  const parameters = calculateSensitivityParameters(sensitivity);
  const resolved = normaliseFrame(frame, { fallbackM: 30 });
  const ntRange = robustDisplayRange(cells.map((c) => Number(c.magnetic ?? c.nT)));
  const cellSizeM = res > 0 ? ((resolved.widthM + resolved.lengthM) / 2) / res : 0;
  const depth = analyzeDepth({ fusionGrid: cells, gridRes: res, ntRange, cellSizeM, anomalyOnly: true });
  const raw = buildStructureDetections({
    fusionGrid: cells,
    depthResult: depth,
    frameWidthM: resolved.widthM,
    frameLengthM: resolved.lengthM,
    gridRes: res,
    sensitivityParams: {
      seedZ: parameters.seedZ,
      confirmedZ: parameters.confirmedZ,
      confirmedConf: parameters.confirmedConf,
      minConfidence: parameters.minConfidence,
      minArea: parameters.minArea,
      lowSeedZ: LOW_FIELD_K,
    },
    dipolePairing,
  });
  return { raw, kept: tieredStructureSets(raw, sensitivity).kept, cellSizeM };
}

/**
 * TANI: her metalin en yakın negatif komşusu — boşluk (hücre), genlik oranı,
 * alan oranı. Kapıların hangisinin çifti tuttuğunu/düşürdüğünü gösterir.
 */
export function nearestLows(detections = [], cells = [], cellM = 0) {
  const vals = cells.map((c) => Number(c?.magnetic ?? c?.nT)).filter(Number.isFinite).sort((a, b) => a - b);
  const bg = vals.length ? vals[Math.floor(vals.length / 2)] : null;
  if (bg === null || !(cellM > 0)) return [];
  const box = (d) => ({ x0: d.x - d.widthM / 2, x1: d.x + d.widthM / 2, z0: d.z - d.lengthM / 2, z1: d.z + d.lengthM / 2 });
  const lows = detections.filter((d) => Number(d?.sign) < 0);
  const out = [];
  for (const m of detections.filter((d) => d?.type === "metal" && Number(d?.sign) > 0)) {
    let best = null;
    for (const l of lows) {
      const gap = boxGapM(box(m), box(l)) / cellM;
      if (!best || gap < best.gapCells) {
        best = {
          gapCells: gap,
          ratio: (bg - l.magnetic) / Math.max(1e-9, m.magnetic - bg),
          areaRatio: Math.max(1, l.area || 1) / Math.max(1, m.area || 1),
        };
      }
    }
    if (best) out.push(best);
  }
  return out;
}

function measureCells(cells, frame, res, sensitivity) {
  const off = detectionsOf(cells, frame, res, sensitivity, false);
  const on = detectionsOf(cells, frame, res, sensitivity, true);
  const pairing = pairDipoles(off.raw, { cells, cellM: off.cellSizeM });
  return {
    nearest: nearestLows(off.raw, cells, off.cellSizeM),
    metals: off.kept.filter((d) => d.type === "metal").length,
    lowOff: lowCount(off.kept),
    lowOn: lowCount(on.kept),
    pairs: pairing.pairs.map((p) => ({ ratio: p.ratio, bearingDeg: p.bearingDeg, lobeType: p.lobeType })),
  };
}

export function measureRecordDipoles(file, roles, sensitivity = 50) {
  const name = path.basename(file);
  const { source, points } = pointsOf(file, roles);
  if (!points.length) return { name, error: "nokta yok" };
  const plan = source === "points" ? planRecording({ points }) : null;
  const grid = buildDataGrid({ points, frame: plan?.frame ?? null, gridRes: plan?.gridRes });
  const real = measureCells(grid.cells, grid.frame, grid.gridRes, sensitivity);
  const values = shuffled(grid.cells.map((c) => c.magnetic));
  const controlCells = grid.cells.map((c, i) => ({ ...c, magnetic: values[i], nT: values[i] }));
  const control = measureCells(controlCells, grid.frame, grid.gridRes, sensitivity);
  return { name, source, real, control };
}

const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d).replace(".", ",") : "—");
const pct = (values, p) => {
  const list = values.filter(Number.isFinite).sort((a, b) => a - b);
  return list.length ? list[Math.min(list.length - 1, Math.floor((list.length - 1) * p))] : null;
};

export function summarise(records = []) {
  const usable = records.filter((r) => !r.error);
  const side = (key) => {
    const sum = (pick) => usable.reduce((t, r) => t + (Number(pick(r[key])) || 0), 0);
    const pairs = usable.flatMap((r) => r[key].pairs);
    const byType = {};
    for (const p of pairs) byType[p.lobeType] = (byType[p.lobeType] || 0) + 1;
    return {
      metals: sum((s) => s.metals),
      lowOff: sum((s) => s.lowOff),
      lowOn: sum((s) => s.lowOn),
      pairs: pairs.length,
      withPair: usable.filter((r) => r[key].pairs.length > 0).length,
      ratios: pairs.map((p) => p.ratio),
      bearing: bearingConcentration(pairs.map((p) => p.bearingDeg)),
      sectors: bearingSectors(pairs.map((p) => p.bearingDeg)),
      byType,
      nearest: usable.flatMap((r) => r[key].nearest || []),
    };
  };
  return { records: records.length, usable: usable.length, real: side("real"), control: side("control") };
}

export function reportLines(summary, { sensitivity = 50, recordDir = "" } = {}) {
  const { real, control } = summary;
  const lines = [];
  lines.push("# Dipol eşleştirme — gerçek kayıtlarda etki", "");
  lines.push(`Kaynak: \`${recordDir}\` · ${summary.usable}/${summary.records} kayıt · hassasiyet %${sensitivity} · üretici: \`scripts/dipolePairingProbe.mjs\``);
  lines.push("", "## Operatörün gördüğü negatif tespitler", "");
  lines.push("| | gerçek | kontrol (karıştırılmış) |", "|---|---|---|");
  lines.push(`| metal | ${real.metals} | ${control.metals} |`);
  lines.push(`| negatif tespit — eşleştirme KAPALI | ${real.lowOff} | ${control.lowOff} |`);
  lines.push(`| negatif tespit — eşleştirme AÇIK | ${real.lowOn} | ${control.lowOn} |`);
  lines.push(`| metale bağlanan kanat | ${real.pairs} | ${control.pairs} |`);
  lines.push(`| kanadı olan kayıt | ${real.withPair} | ${control.withPair} |`);
  lines.push("", "## Kanat türü (eşleştirme olmasa ne çizilirdi)", "");
  const types = [...new Set([...Object.keys(real.byType), ...Object.keys(control.byType)])].sort();
  lines.push("| tür | gerçek | kontrol |", "|---|---|---|");
  for (const t of types) lines.push(`| ${t || "—"} | ${real.byType[t] || 0} | ${control.byType[t] || 0} |`);
  if (!types.length) lines.push("| — | 0 | 0 |");
  lines.push("", "## Kanat genlik oranı (kanat düşüşü / metal yükselişi)", "");
  lines.push("| | p10 | p50 | p90 |", "|---|---|---|---|");
  lines.push(`| gerçek | ${fmt(pct(real.ratios, 0.1))} | ${fmt(pct(real.ratios, 0.5))} | ${fmt(pct(real.ratios, 0.9))} |`);
  lines.push(`| kontrol | ${fmt(pct(control.ratios, 0.1))} | ${fmt(pct(control.ratios, 0.5))} | ${fmt(pct(control.ratios, 0.9))} |`);
  lines.push("", "## Kanat yönü (metal → kanat; 0° = çerçeve +z)", "");
  lines.push("| | n | R (0 dağınık · 1 tek yön) | ortalama yön | 0° | 45° | 90° | 135° | 180° | 225° | 270° | 315° |", "|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const [label, s] of [["gerçek", real], ["kontrol", control]]) {
    lines.push(`| ${label} | ${s.bearing.n} | ${fmt(s.bearing.R)} | ${fmt(s.bearing.meanDeg, 0)}° | ${s.sectors.join(" | ")} |`);
  }
  lines.push("", "## Tanı — her metalin en yakın negatif komşusu", "");
  lines.push("| | metal (komşulu) | boşluk ≤ 1 hücre | ≤ 3 hücre | oran ≤ 1 (≤1 hücrede) | alan ≤ 3× (≤1 hücrede) | boşluk p50 (hücre) | oran p50 |", "|---|---|---|---|---|---|---|---|");
  for (const [label, s] of [["gerçek", real], ["kontrol", control]]) {
    const n = s.nearest;
    const near = n.filter((x) => x.gapCells <= 1 + 1e-9);
    lines.push(`| ${label} | ${n.length} | ${near.length} | ${n.filter((x) => x.gapCells <= 3).length} | ${near.filter((x) => x.ratio <= 1).length} | ${near.filter((x) => x.areaRatio <= 3).length} | ${fmt(pct(n.map((x) => x.gapCells), 0.5), 1)} | ${fmt(pct(n.map((x) => x.ratio), 0.5))} |`);
  }
  lines.push("", "## Sınırlar", "");
  lines.push("- Yer gerçeği yok: kanadın gerçekten metalin dipol kanadı olduğu bu ölçümle KANITLANMAZ; ölçülen, kuralın kaç negatif tespiti ayırdığı ve bunun karıştırılmış kontrolden farkıdır.");
  lines.push("- Çerçeve her kayıtta kuzeye hizalı değil (pusula montaj işareti kalibre edilmedi); yön toplanması bu yüzden zayıflayabilir.");
  lines.push("- Kural yön koşulu kullanmaz; yalnız bitişiklik, genlik oranı ve alan oranı.");
  lines.push("");
  return lines;
}

export function runDipolePairingProbe({ limit = null, dir = null, sensitivity = 50, write = true } = {}) {
  const recordDir = path.resolve(dir ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  const roles = savedRoles();
  const files = fs.existsSync(recordDir)
    ? fs.readdirSync(recordDir)
      .filter((n) => n.toLowerCase().endsWith(".bin"))
      .map((n) => path.join(recordDir, n))
      .filter((f) => { try { return fs.statSync(f).size > 0; } catch { return false; } })
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      .slice(0, Math.max(1, Number(limit) || 1e9))
    : [];
  const records = files.map((file) => {
    try {
      return measureRecordDipoles(file, roles, sensitivity);
    } catch (error) {
      return { name: path.basename(file), error: String(error?.message || error) };
    }
  });
  const summary = summarise(records);
  const lines = reportLines(summary, { sensitivity, recordDir });
  if (write) {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    if (!fs.existsSync(OUT)) {
      const parts = splitSections(lines);
      const title = parts.preamble[0]?.startsWith("# ") ? parts.preamble.shift() : "";
      fs.writeFileSync(OUT, templateFromSections({ title, sections: parts.sections }), "utf8");
    }
    writeSectionsReport({ reportPath: OUT, jsonPath: OUT.replace(/\.md$/, ".json"), measurement: { root: recordDir }, lines });
  }
  return { summary, lines, reportPath: OUT };
}
