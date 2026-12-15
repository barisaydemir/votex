#!/usr/bin/env node
/**
 * buildingTruthProbe.mjs — BİLİNEN BİNAYA KARŞI ÇİZİM DOĞRULAMASI (ölçüm).
 *
 * Operatörün verdiği yer gerçeği: **düz, simetrik, 5 katlı, dikdörtgen prizma**
 * bir bina — taban, yan duvarlar, tavan; beton + demir çubuk (donatı). Böyle bir
 * binada **tünel, boşluk ve oda YOKTUR**; demir çubuk vardır.
 *
 * Bu sonda ÜRETİM zincirini koşar (kayıt → `pointsOf` → `planRecording` →
 * `buildDataGrid` → `analyzeLiveCells`) ve çizimin sınıf sayılarını yer
 * gerçeğiyle karşılaştırır:
 *   - `metal` → beklenen (donatı; hedef değil, bilgi),
 *   - `void` / `chamber` / `tunnel` → DOĞRULANMIŞ yapı iddiası; bu binada YANLIŞ,
 *   - `trace` → doğrulanmamış düşük alan ayak izi ("manyetik iz"); yapı değil.
 *
 * İki denetim daha:
 *   1. KONTROL: aynı hücrelerin manyetiği deterministik karıştırılır. Karışık
 *      veri gerçek veriden DAHA FAZLA yapısal iddia üretiyorsa kural gürültüyü
 *      yapı sayıyor demektir.
 *   2. KENAR: izlerin tarama çerçevesinin kenarına uzaklığı — kenara yığılmış
 *      iz ızgara/kenar artefaktıdır.
 *
 * ÇALIŞTIRMA (düz node olmaz — üretim modülleri JSON içe aktarır):
 *   VOTEX_BUILDING_TRUTH_AUDIT=1 npx vitest run scripts/buildingTruthProbe.test.js
 * Ayarlar: VOTEX_BUILDING_TRUTH_ROWS (kayıt sayısı, varsayılan tümü).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { planRecording } from "../ui/live/liveRecording.js";
import { pointsOf, savedRoles, shuffled } from "./buildingTunnelGateProbe.mjs";
import { writeSectionsReport } from "./reportBlocks.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const OUT_PATH = path.join(ROOT, "reports", "canli-bina", "bina-dogrulama.md");

/** Yer gerçeğine göre sınıf karşılığı (operatörün verdiği bina tanımı). */
export const TRUTH = Object.freeze({
  expected: ["metal"],           // donatı: binada VAR
  falseClaims: ["tunnel", "void", "chamber"], // doğrulanmış yapı iddiası: binada YOK
  trace: "trace",                // yapı değil: manyetik ayak izi
});

/** Sınıf sayımı (tek yer; rapor da bu sayımı okur). */
export function typeCounts(detections = []) {
  const out = { total: 0, metal: 0, tunnel: 0, void: 0, chamber: 0, trace: 0, other: 0 };
  for (const det of Array.isArray(detections) ? detections : []) {
    const type = String(det?.type || "other");
    out.total += 1;
    if (type in out && type !== "total") out[type] += 1;
    else out.other += 1;
  }
  return out;
}

/** DOĞRULANMIŞ yapı iddiaları — yer gerçeğinde YANLIŞ olan sınıflar. */
export function structureClaims(detections = []) {
  return (Array.isArray(detections) ? detections : [])
    .filter((det) => TRUTH.falseClaims.includes(String(det?.type)));
}

/** Doğrulanmamış manyetik izler (yapı değil). */
export function traces(detections = []) {
  return (Array.isArray(detections) ? detections : [])
    .filter((det) => String(det?.type) === TRUTH.trace);
}

/** Geriye dönük ad: düşük (yapı) iddiaları. */
export const lowClaims = structureClaims;

/**
 * Tespit merkezinin tarama çerçevesinin en yakın kenarına uzaklığı (m).
 * Çerçeve merkezi 0'dır (`x`/`z` buna göre yazılır).
 */
export function edgeDistanceM(det, frame) {
  // `Number(null) === 0` tuzağı: yokluk sıfır koordinat sayılırsa "kenarda"
  // görünür. Boş değer ölçüm sayılmaz.
  const num = (value) => {
    if (value === null || value === undefined || value === "") return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  };
  const x = num(det?.x);
  const z = num(det?.z);
  const width = num(frame?.widthM);
  const length = num(frame?.lengthM);
  if (x === null || z === null || !(width > 0) || !(length > 0)) return null;
  return Math.min(width / 2 - Math.abs(x), length / 2 - Math.abs(z));
}

/** Tek kaydın SON turu: üretim çizimi + karıştırılmış kontrol. */
export function measureRecordTruth(file, roles, sensitivity = 50) {
  const name = path.basename(file);
  const { source, points } = pointsOf(file, roles);
  if (!points.length) return { name, error: "nokta yok" };
  const framePlan = source === "points" ? planRecording({ points }) : null;
  const grid = buildDataGrid({ points, frame: framePlan?.frame ?? null, gridRes: framePlan?.gridRes });
  const frame = grid.frame;
  const res = grid.gridRes;
  const analysis = analyzeLiveCells({ cells: grid.cells, frame, gridRes: res, sensitivity });
  // KONTROL: aynı hücrelerin manyetiği karıştırılır; ızgara/çerçeve AYNI kalır.
  const values = shuffled(grid.cells.map((cell) => cell.magnetic));
  const controlCells = grid.cells.map((cell, index) => ({ ...cell, magnetic: values[index], nT: values[index] }));
  const control = analyzeLiveCells({ cells: controlCells, frame, gridRes: res, sensitivity });
  const dets = analysis.detections || [];
  const spots = traces(dets);
  const cellStepM = res > 0 ? ((Number(frame?.widthM) || 0) + (Number(frame?.lengthM) || 0)) / 2 / res : null;
  const edges = spots.map((det) => edgeDistanceM(det, frame)).filter((v) => Number.isFinite(v));
  const numOf = (value) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  };
  return {
    name,
    source,
    points: points.length,
    cells: grid.cells.length,
    gridRes: res,
    frame,
    cellStepM,
    types: typeCounts(dets),
    controlTypes: typeCounts(control.detections || []),
    traces: spots.length,
    edges,
    // Tünel ADAYI olan izler: duvar ölçüleri (neden doğrulanmadı sorusunun kanıtı).
    traceDetails: spots.map((det) => ({
      candidateType: String(det?.candidateType || ""),
      widthM: numOf(det?.widthM),
      lengthM: numOf(det?.lengthM),
      depthM: det?.depthKnown === true ? numOf(det?.depth) : null,
      cohesion: numOf(det?.cohesion),
      solidity: numOf(det?.solidity),
      x: numOf(det?.x),
      z: numOf(det?.z),
      wallsOk: det?.evidence?.tunnelWalls?.ok === true,
      wallCoverage: numOf(det?.evidence?.wallSupport),
      sideZA: numOf(det?.evidence?.tunnelWalls?.sideZA),
      sideZB: numOf(det?.evidence?.tunnelWalls?.sideZB),
      background: numOf(det?.evidence?.tunnelWalls?.background),
      noise: numOf(det?.evidence?.tunnelWalls?.noise),
    })),
  };
}

const round = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);
const pctOf = (values, p) => {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!list.length) return null;
  return list[Math.min(list.length - 1, Math.max(0, Math.floor((list.length - 1) * p)))];
};
const medianOf = (values) => pctOf(values, 0.5);
const maxOf = (values) => values.reduce((m, v) => (Number.isFinite(v) && v > m ? v : m), -Infinity);
const share = (part, all) => (all > 0 ? `${((part / all) * 100).toFixed(1)}%` : "—");

/** Kayıtları ölç, yer gerçeğiyle karşılaştır ve raporu yaz. */
export function runBuildingTruthProbe({ limit = null, dir = null, sensitivity = 50 } = {}) {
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
      .slice(0, Math.max(1, Number(limit) || 1e9))
    : [];

  const records = files.map((file) => {
    try {
      return measureRecordTruth(file, roles, sensitivity);
    } catch (error) {
      return { name: path.basename(file), error: String(error?.message || error) };
    }
  });
  const usable = records.filter((rec) => !rec.error);
  const sum = (pick) => usable.reduce((total, rec) => total + (Number(pick(rec)) || 0), 0);

  const metals = sum((rec) => rec.types.metal);
  const tunnels = sum((rec) => rec.types.tunnel);
  const voids = sum((rec) => rec.types.void);
  const chambers = sum((rec) => rec.types.chamber);
  const structural = tunnels + voids + chambers;
  const tracesTotal = sum((rec) => rec.traces);
  const controlStructural = sum((rec) => {
    const t = rec.controlTypes;
    return t.tunnel + t.void + t.chamber;
  });
  const controlTraces = sum((rec) => rec.controlTypes.trace);
  const withTrace = usable.filter((rec) => rec.traces > 0).length;
  const withStructural = usable.filter((rec) => rec.types.tunnel + rec.types.void + rec.types.chamber > 0).length;
  const allEdges = usable.flatMap((rec) => rec.edges);
  const nearEdge = usable.flatMap((rec) => rec.edges.map((d) => d <= (Number(rec.cellStepM) > 0 ? rec.cellStepM : 1)));
  const allDetails = usable.flatMap((rec) => rec.traceDetails.map((det) => ({ ...det, name: rec.name })));
  const tunnelCandidates = allDetails.filter((det) => det.candidateType === "tunnel");
  const traceSizes = allDetails.map((det) => Math.max(det.widthM ?? NaN, det.lengthM ?? NaN));
  const traceCohesion = allDetails.map((det) => det.cohesion);
  const realPerRecord = usable.length ? tracesTotal / usable.length : 0;
  const controlPerRecord = usable.length ? controlTraces / usable.length : 0;
  const nf = (v, digits = 2) => (Number.isFinite(v) ? Number(v.toFixed(digits)) : null);

  const lines = [];
  lines.push("# Bina çizimi — bilinen yapıya karşı doğrulama (gerçek kayıt ölçümü)");
  lines.push("");
  lines.push(`Koşum: ${new Date().toISOString()} · klasör: \`${recordDir}\``);
  lines.push(`Zincir: kayıt → \`pointsOf\` → \`planRecording\` → \`buildDataGrid\` → \`analyzeLiveCells\` (üretim) · hassasiyet %${sensitivity}`);
  lines.push(`Örneklem: **${usable.length} kayıt** (atlanan ${records.length - usable.length}) · her kayıtta **tüm tarama** (son tur = bitmiş çizim)`);
  lines.push("");
  lines.push("## 0) Yer gerçeği (operatörün verdiği)");
  lines.push("");
  lines.push("Düz, **simetrik**, **5 katlı** bina: dikdörtgen prizma — taban, yan duvarlar, tavan. Malzeme **beton + demir çubuk (donatı)**.");
  lines.push("");
  lines.push("| çizimdeki sınıf | bu binada | çizimde ne demek |");
  lines.push("|---|---|---|");
  lines.push("| `metal` | **VAR** (donatı) | beklenen; hedef değil, bilgi |");
  lines.push("| `void` · `chamber` · `tunnel` | **YOK** | doğrulanmış yapı iddiası — yanlış |");
  lines.push("| `trace` (manyetik iz) | — | doğrulanmamış düşük alan ayak izi; **yapı değil** |");
  lines.push("");
  lines.push("## 1) Çizimde ne var (son tur, tüm kayıtlar toplamı)");
  lines.push("");
  lines.push("| sınıf | iddia | kayıt başına p50 | kayıt başına maks |");
  lines.push("|---|---:|---:|---:|");
  const perRecord = (key) => usable.map((rec) => rec.types[key] || 0);
  lines.push(`| metal (beklenen) | **${metals}** | ${nf(medianOf(perRecord("metal")), 1)} | ${maxOf(perRecord("metal"))} |`);
  lines.push(`| **doğrulanmış yapı iddiası** (tünel+boşluk+oda) | **${structural}** | ${nf(medianOf(usable.map((rec) => rec.types.tunnel + rec.types.void + rec.types.chamber)), 1)} | ${maxOf(usable.map((rec) => rec.types.tunnel + rec.types.void + rec.types.chamber))} |`);
  lines.push(`| — tünel | ${tunnels} | ${nf(medianOf(perRecord("tunnel")), 1)} | ${maxOf(perRecord("tunnel"))} |`);
  lines.push(`| — boşluk | ${voids} | ${nf(medianOf(perRecord("void")), 1)} | ${maxOf(perRecord("void"))} |`);
  lines.push(`| — oda | ${chambers} | ${nf(medianOf(perRecord("chamber")), 1)} | ${maxOf(perRecord("chamber"))} |`);
  lines.push(`| manyetik iz (yapı değil) | **${tracesTotal}** | ${nf(medianOf(usable.map((rec) => rec.traces)), 1)} | ${maxOf(usable.map((rec) => rec.traces))} |`);
  lines.push("");
  lines.push(`- Yapısal iddia içeren kayıt: **${withStructural} / ${usable.length}** (${share(withStructural, usable.length)}).`);
  lines.push(`- Manyetik iz içeren kayıt: **${withTrace} / ${usable.length}** (${share(withTrace, usable.length)}).`);
  lines.push("");
  lines.push("## 1b) Manyetik iz (yapı değil) — biçim");
  lines.push("");
  lines.push(`- Ölçü (en büyük kenar): p50 **${nf(medianOf(traceSizes), 1)} m** · p90 **${nf(pctOf(traceSizes, 0.9), 1)} m** (n=${allDetails.length}).`);
  lines.push(`- Küme komşuluğu (kapı eşiği ≥0,5): p50 **${nf(medianOf(traceCohesion), 2)}** · p10 **${nf(pctOf(traceCohesion, 0.1), 2)}**.`);
  lines.push("");
  lines.push("## 1c) Tünel adayı izler — neden doğrulanmadı");
  lines.push("");
  if (!tunnelCandidates.length) {
    lines.push("Bu örneklemde tünel adayı iz yok.");
  } else {
    lines.push("| kayıt | ölçü (m) | duvar kapısı | duvar kapsamı | yan z A / B | arka plan | gürültü |");
    lines.push("|---|---|---:|---:|---:|---:|---:|");
    for (const det of tunnelCandidates) {
      lines.push(`| ${det.name} | ${nf(det.widthM, 1)} × ${nf(det.lengthM, 1)} | ${det.wallsOk ? "geçti" : "kaldı"} | ${nf(det.wallCoverage, 2) ?? "—"} | ${nf(det.sideZA, 2) ?? "—"} / ${nf(det.sideZB, 2) ?? "—"} | ${nf(det.background, 1) ?? "—"} | ${nf(det.noise, 1) ?? "—"} |`);
    }
  }
  lines.push("");
  lines.push("## 2) KONTROL: aynı hücreler, karıştırılmış manyetik");
  lines.push("");
  lines.push("Gerçek ve karıştırılmış veri AYNI üretim zincirinden geçti. Karışık veri DAHA ÇOK yapısal iddia üretirse kural gürültüyü yapı sayıyor demektir.");
  lines.push("");
  lines.push("| ölçüm | gerçek | karıştırılmış |");
  lines.push("|---|---:|---:|");
  lines.push(`| yapısal iddia (tünel+boşluk+oda) | **${structural}** | **${controlStructural}** |`);
  lines.push(`| manyetik iz | ${tracesTotal} | ${controlTraces} |`);
  lines.push(`| metal | ${metals} | ${sum((rec) => rec.controlTypes.metal)} |`);
  lines.push("");
  const structuralOk = controlStructural <= structural;
  lines.push(`- Kayıt başına manyetik iz: gerçek **${nf(realPerRecord, 1)}** · kontrol **${nf(controlPerRecord, 1)}**.`);
  lines.push(`- **Yapısal iddia kuralı: ${structuralOk ? "GEÇTİ" : "KALDI"}** — karışık veri (${controlStructural}) gerçek veriden (${structural}) fazla yapısal iddia üretmemeli.`);
  lines.push("");
  lines.push("## 3) İzler nerede (kenar denetimi)");
  lines.push("");
  lines.push(`- İzlerin tarama çerçevesinin en yakın kenarına uzaklığı: p10 **${nf(pctOf(allEdges, 0.1))} m** · p50 **${nf(medianOf(allEdges))} m** · p90 **${nf(pctOf(allEdges, 0.9))} m** (n=${allEdges.length}).`);
  lines.push(`- Bir hücre adımı içinde (kenar bandı): **${nearEdge.filter(Boolean).length} / ${nearEdge.length}** (${share(nearEdge.filter(Boolean).length, nearEdge.length)}).`);
  lines.push("");
  lines.push("## Hüküm (ölçümden)");
  lines.push("");
  lines.push(`- **Yapısal iddia ${structural === 0 ? "YOK" : `${structural} TANE — yanlış`}.** ${structural === 0 ? "Çizim bu binada tünel/boşluk/oda olarak hiçbir şey göstermiyor." : "Yer gerçeğinde bu sınıflar yok."}`);
  lines.push(`- **Manyetik iz ${tracesTotal}** (${withTrace}/${usable.length} kayıt): düşük alan ayak izi gösterilir, YAPI olarak etiketlenmez; birleşik gövde/oda/tünel üretmez.`);
  lines.push(`- **Metal ${metals}** (${usable.filter((rec) => rec.types.metal > 0).length}/${usable.length} kayıt): donatı beklenir; çizim metal iddiasını korur.`);
  lines.push(`- **Karıştırılmış kontrol:** yapısal iddia gerçek **${structural}** ↔ karışık **${controlStructural}**; iz gerçek **${tracesTotal}** ↔ karışık **${controlTraces}**.`);
  lines.push("");
  lines.push("## Sınırlar");
  lines.push("");
  lines.push("- Yer gerçeği OPERATÖRÜN sözüdür; kayıtların hepsi o binadan alınmış varsayılır. Başka yerden kayıt varsa o satır yanlış sınıflanır.");
  lines.push("- Derinlik cihazın z ekseni değil, `depthAnalysis` modelinin tahminidir.");
  lines.push("- Kontrol gürültüsü aynı hücre değerlerini karıştırır: doku korunur, konum bozulur. \"Kanıt yok\" ile \"sinyal yok\" aynı şey değildir.");
  lines.push("- Bu sonda eşik/etiket DEĞİŞTİRMEZ; yalnız üretim çıktısını ölçer.");
  lines.push("");

  const text = lines.join("\n");
  try {
    fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
    writeSectionsReport({ reportPath: OUT_PATH, jsonPath: String(OUT_PATH).replace(/\.md$/, ".json"), lines: String(text).split("\n") });
  } catch {
    // rapor yazılamazsa metin döner
  }
  return {
    records: records.length,
    usable: usable.length,
    skipped: records.length - usable.length,
    types: { metal: metals, tunnel: tunnels, void: voids, chamber: chambers, trace: tracesTotal, structural },
    control: { structural: controlStructural, trace: controlTraces, metal: sum((rec) => rec.controlTypes.metal) },
    withTrace,
    withStructural,
    traceCandidates: tunnelCandidates.length,
    edges: { p10: pctOf(allEdges, 0.1), p50: medianOf(allEdges), p90: pctOf(allEdges, 0.9), n: allEdges.length },
    structuralOk,
    text,
    outPath: OUT_PATH,
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-bina/bina-dogrulama.md",
];
