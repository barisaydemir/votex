/**
 * syntheticFieldProbe.mjs — YAPAY SAHA PUANLAMASI (yapı çıkarma planı Faz 0).
 *
 * Soru: "bilinen bir yapının üstünden geçince zincir onu doğru yerde, doğru
 * türde buluyor mu; hiçbir şey yokken bir şey uyduruyor mu?" Gerçek sahada
 * doğru cevap bilinmediği için kayıt `syntheticField.mjs`ten gelir (yeri/boyu
 * bilinen hedef + ölçülmüş cihaz kusurları, ayrı ayrı açılıp kapanır).
 *
 * Zincir ÜRETİMİN KENDİSİDİR (ikinci kural yok): `.bin` → `radarDepthFromRecording`
 * (konum kapısı → adım izi → iz ızgarası → plan → ilerlemeli analiz). Tespitler
 * gerçek hedeflerle MERKEZ UZAKLIĞIYLA eşleşir: metal ≤ 1 m, boşluk ≤ 2 m, tür
 * uyuşmalı. `recordingScore`un kutu örtüşmesi (IoU ≥ 0,5) bu tespitler için
 * ölçemez: kayıt tespitleri ~0,2 m'lik şeritlerdir, 0,6 m'lik kutuyla IoU hep
 * < 0,5 (ölçüldü 2026-12-15: 105 koşuda resmi puan hep 0). O yüzden resmi
 * puan YALNIZ yan sütun olarak yazılır.
 *
 * ÇERÇEVE: zincirin izi göreli (başlangıç 0,0) ve yürüyüş başına göre 90°
 * dönüktür (baş 0° yürüyüş → iz tx = y, ty = −x). Öteleme TAHMİN EDİLMEZ:
 * iz ızgarasının ölçülmüş noktaları `row` taşır; her noktanın gerçek konumu
 * bilindiği için öteleme onlardan oturtulur, sonra `buildDataGrid` kuralı
 * (veri sınır kutusunun merkezi çerçeve merkezine) uygulanır. Sınır kutusundan
 * ötelemeyi kestirmek 1–2 m kaydırıyordu (ölçüldü).
 *
 * KOŞUM (düz `node` üretimdeki JSON içe aktarması yüzünden çalışmaz):
 *   VOTEX_SYNTHETIC_FIELD_AUDIT=1 npx vitest run scripts/syntheticFieldProbe.test.js -t "tam koşum"
 * Rapor: `reports/yapay-saha/puanlama.md` (sonda yazar; elle sayı ekleme).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { radarDepthFromRecording } from "../ui/radar/radarReplay.js";
import { makeSurvey, toFiles } from "./syntheticField.mjs";

export const REPORT_PATH = path.join(process.cwd(), "reports", "yapay-saha", "puanlama.md");
/** Tür eşleşmesi: zincirin düşük alan sınıfları boşluk sayılır. */
export const VOID_TYPES = new Set(["void", "tunnel", "chamber", "cavity"]);
/** İsabet yarıçapı (m). */
export const HIT_RADIUS = { metal: 1, void: 2 };
/** Sahte sayılmama yarıçapı (m): hedefin bu kadar yakınındaki parça sahte değildir. */
export const NEAR_RADIUS = { metal: 1.5, void: 3 };

/** Senaryolar — hedefler sahanın gerçek koordinatında (x doğu, y kuzey, m). */
export const SCENARIOS = Object.freeze({
  metal: [
    { id: "m1", type: "metal", x: 1.3, y: 4, depthM: 0.3, amp: 4000 },
    { id: "m2", type: "metal", x: 3.9, y: 11, depthM: 0.5, amp: 4000 },
    { id: "m3", type: "metal", x: 2.6, y: 7.5, depthM: 0.6, amp: 2500 },
  ],
  // Belirgin boşluk: −150 (gürültünün 5 katı) — zincirin YETENEĞİ.
  bosluk: [{ id: "v1", type: "void", x: 2.6, y: 8, widthM: 3, lengthM: 4, depthM: 1, amp: -150 }],
  // Gemlik ileri modeli: χ 1e-3'te ≈ −4,5 birim — gürültünün çok altında.
  gemlik: [{ id: "v1", type: "void", x: 2.6, y: 8, widthM: 3, lengthM: 4, depthM: 1, amp: -5 }],
  bos: [],
  karma: [
    { id: "m1", type: "metal", x: 1.3, y: 3, depthM: 0.3, amp: 4000 },
    { id: "v1", type: "void", x: 3.2, y: 9.5, widthM: 3, lengthM: 4, depthM: 1, amp: -150 },
  ],
});

export const DEFECTS = Object.freeze(["noise", "drift", "breaks", "turnOff", "spikes"]);
const only = (list, extra = {}) => ({ ...Object.fromEntries(DEFECTS.map((d) => [d, list.includes(d)])), ...extra });
/** Kusur setleri: hepsi kapalı → tek tek (gürültüyle) → hepsi açık. */
export const DEFECT_SETS = Object.freeze({
  temiz: only([]),
  gürültü: only(["noise"]),
  "+kayma": only(["noise", "drift"]),
  "+kırılma": only(["noise", "breaks"]),
  "+dönüşOfseti": only(["noise", "turnOff"]),
  "+jiroSıçrama": only(["noise", "spikes"]),
  tümü: only(DEFECTS),
});
/** Gürültü düzeyi taraması (eşik göreli mi?): yalnız gürültü, sd değişir. */
export const NOISE_SWEEP = Object.freeze({
  "gürültü3": only(["noise"], { noiseSd: 3 }),
  "gürültü10": only(["noise"], { noiseSd: 10 }),
  "gürültü30": only(["noise"], { noiseSd: 30 }),
  "gürültü100": only(["noise"], { noiseSd: 100 }),
});

/** Yürüyüş planı (tüm senaryolarda aynı): 5 hat × 16 m, 1,3 m ara (2 adım). */
export const SURVEY = Object.freeze({ lines: 5, lineLengthM: 16, spacingM: 1.3, headingDeg: 0 });

/**
 * Gerçek koordinattan zincirin tespit çerçevesine eşleyici (bkz. ÇERÇEVE).
 * @param {object} decoded `radarDepthFromRecording` sonucu
 * @param {Array<{x:number,y:number}>} truth satır başına gerçek konum
 * @returns {((x:number, y:number) => {x:number, z:number})|null}
 */
export function frameMapper(decoded, truth) {
  const points = decoded?.recording?.radarPoints || [];
  const measured = points.filter((p) => !p.filled && Number.isInteger(p.row) && truth[p.row]);
  if (measured.length === 0) return null;
  let ox = 0;
  let oy = 0;
  for (const p of measured) {
    const t = truth[p.row];
    ox += p.x - t.y;
    oy += p.y + t.x;
  }
  ox /= measured.length;
  oy /= measured.length;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cz = (Math.min(...ys) + Math.max(...ys)) / 2;
  return (x, y) => ({ x: y + ox - cx, z: -x + oy - cz });
}

/**
 * Tespitleri hedeflerle eşle (merkez uzaklığı, tür uyuşmalı).
 * @returns {{hits:number, targets:number, distances:number[], falseMetal:number,
 *   falseVoid:number, trace:number, detections:number, byTarget:Array}}
 */
export function centerScore(targets, map, detections) {
  const placed = targets.map((t) => ({ ...t, at: map(t.x, t.y) }));
  const out = { hits: 0, targets: targets.length, distances: [], falseMetal: 0, falseVoid: 0, trace: 0, detections: detections.length, byTarget: [] };
  for (const t of placed) {
    const fits = (d) => (t.type === "metal" ? d.type === "metal" : VOID_TYPES.has(String(d.type)));
    const ds = detections.filter(fits).map((d) => Math.hypot(d.x - t.at.x, d.z - t.at.z));
    const best = ds.length ? Math.min(...ds) : null;
    const hit = best !== null && best <= HIT_RADIUS[t.type];
    if (hit) {
      out.hits += 1;
      out.distances.push(best);
    }
    out.byTarget.push({ id: t.id, type: t.type, hit, nearestM: best });
  }
  for (const d of detections) {
    const type = String(d.type);
    if (type === "trace") {
      out.trace += 1;
      continue;
    }
    const near = placed.some((t) => Math.hypot(d.x - t.at.x, d.z - t.at.z) <= NEAR_RADIUS[t.type]);
    if (near) continue;
    if (type === "metal") out.falseMetal += 1;
    else out.falseVoid += 1;
  }
  return out;
}

/** Üretim zinciri konsola yazar ([Depth] …); sonda çıktısını kirletmesin. */
async function quietly(fn) {
  const log = console.log;
  console.log = () => {};
  try {
    return await fn();
  } finally {
    console.log = log;
  }
}

/**
 * Tek koşu: üret → zincir → puan.
 * @param {{scenario:string, set:string, defects:object, seed:number, dir?:string|null}} input
 */
export async function runOne({ scenario, set, defects, seed, dir = null }) {
  const targets = SCENARIOS[scenario];
  const { rows, truth } = makeSurvey({ ...SURVEY, targets, defects, seed: seed * 101 });
  const files = toFiles(rows);
  const fileName = `yapay-${scenario}-${set}-${seed}.bin`;
  if (dir) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, fileName), files.bin, "latin1");
    fs.writeFileSync(path.join(dir, fileName.replace(/\.bin$/, ".arrivals.csv")), files.arrivals);
  }
  const decoded = await quietly(() => radarDepthFromRecording({
    file: { base64: Buffer.from(files.bin, "latin1").toString("base64"), fileName },
    progressive: true,
  }));
  const base = { scenario, set, seed, rows: rows.length };
  if (!decoded?.ok) return { ...base, ok: false, reason: decoded?.reason || "kayıt çözülemedi" };
  const track = decoded.recording?.magneticTrack;
  if (track?.ok !== true) return { ...base, ok: false, reason: "adım izi yok" };
  const map = frameMapper(decoded, truth);
  if (!map) return { ...base, ok: false, reason: "iz ızgarasında ölçülmüş nokta yok" };
  const detections = Array.isArray(decoded.analysis?.detections) ? decoded.analysis.detections : [];
  return { ...base, ok: true, steps: track.steps, ...centerScore(targets, map, detections) };
}

/** Koşuları senaryo × set başına topla. */
export function summarize(results) {
  const groups = new Map();
  for (const r of results) {
    if (!r.ok) continue;
    const key = `${r.scenario}|${r.set}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const mean = (list, f) => list.reduce((s, x) => s + x[f], 0) / list.length;
  return [...groups.entries()].map(([key, list]) => {
    const [scenario, set] = key.split("|");
    const distances = list.flatMap((r) => r.distances);
    return {
      scenario,
      set,
      runs: list.length,
      hits: list.reduce((s, r) => s + r.hits, 0),
      targets: list.reduce((s, r) => s + r.targets, 0),
      meanDistM: distances.length ? distances.reduce((s, v) => s + v, 0) / distances.length : null,
      falseMetal: mean(list, "falseMetal"),
      falseVoid: mean(list, "falseVoid"),
      trace: mean(list, "trace"),
      detections: mean(list, "detections"),
    };
  });
}

const fmt = (v, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toFixed(d).replace(".", ","));

/** Rapor Markdown'u (saf). */
export function reportMarkdown(summary, { generatedAt = new Date(), seeds = 0, failures = [] } = {}) {
  const lines = [
    "# Yapay saha puanlaması (Faz 0)",
    "",
    `Ölçüm: ${new Date(generatedAt).toISOString().slice(0, 10)} · tohum/koşu: ${seeds} · `
      + `yürüyüş ${SURVEY.lines} hat × ${SURVEY.lineLengthM} m, ${SURVEY.spacingM} m ara`,
    "",
    "Zincir üretimin kendisi (`radarDepthFromRecording`, ilerlemeli). İsabet: tür uyuşan tespit "
      + `merkezi hedefe metal ≤ ${HIT_RADIUS.metal} m, boşluk ≤ ${HIT_RADIUS.void} m. Sahte: hedeften `
      + `uzak (metal > ${NEAR_RADIUS.metal} m, boşluk > ${NEAR_RADIUS.void} m) metal/boşluk tespiti; `
      + "`trace` ayrı sayılır. Sahte/iz/tespit sütunları koşu başına ortalamadır.",
    "",
    "| senaryo | kusur seti | isabet | ort. merkez hatası (m) | sahte metal | sahte boşluk | iz | tespit |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const s of summary) {
    lines.push(`| ${s.scenario} | ${s.set} | ${s.hits}/${s.targets} | ${fmt(s.meanDistM, 2)} | `
      + `${fmt(s.falseMetal)} | ${fmt(s.falseVoid)} | ${fmt(s.trace)} | ${fmt(s.detections)} |`);
  }
  if (failures.length) {
    lines.push("", `Çözülemeyen koşu: ${failures.length} — ${failures.map((f) => `${f.scenario}/${f.set}/${f.seed}: ${f.reason}`).join("; ")}`);
  }
  lines.push("");
  return lines.join("\n");
}

/**
 * Tam koşum.
 * @param {{scenarios?:string[], sets?:object, seeds?:number, write?:boolean, keepDir?:string|null}} [options]
 */
export async function runSyntheticFieldProbe({
  scenarios = Object.keys(SCENARIOS),
  sets = { ...DEFECT_SETS, ...NOISE_SWEEP },
  seeds = 3,
  write = false,
  keepDir = null,
} = {}) {
  const results = [];
  for (const scenario of scenarios) {
    for (const [set, defects] of Object.entries(sets)) {
      for (let seed = 1; seed <= seeds; seed += 1) {
        results.push(await runOne({ scenario, set, defects, seed, dir: keepDir }));
      }
    }
  }
  const summary = summarize(results);
  const markdown = reportMarkdown(summary, { seeds, failures: results.filter((r) => !r.ok) });
  if (write) {
    fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    fs.writeFileSync(REPORT_PATH, markdown);
  }
  return { results, summary, markdown };
}

/** Elle bakmak için kayıtların bırakılacağı geçici klasör. */
export const KEEP_DIR = path.join(os.tmpdir(), "votex-yapay-saha");
