/**
 * walk20mReversalProbe.mjs — #1/#10 çiftinde yön değişimi (reversal) sayımı ve
 * pencere başına net/yol oranı. Salt okunur.
 * Koşum: npx vite-node scripts/walk20mReversalProbe.mjs <kayit-adi> [<kayit-adi> ...]
 */
import fs from "node:fs";
import path from "node:path";
import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import { collectLegacyRows } from "../ui/device/btStream.js";
import { filterWalkPoints } from "./walkNoiseFilter.mjs";

const dir = path.join(process.env.APPDATA, "Votex", "recordings");
const WINDOW = 20;
const NOISE_M = Number(process.env.VOTEX_NOISE_M ?? 0.02); // bir adımın yön sayımına girmesi için asgari uzunluk (m)
// Gürültü filtresi (isteğe bağlı): VOTEX_DEADBAND_M = m cinsinden deadband, VOTEX_MEDIAN_WIN = tek sayı medyan penceresi.
// Tanımsız bırakılırsa filtre kapalıdır ve çıktı eskisiyle aynıdır.
const FILTER = {
  deadband: Number(process.env.VOTEX_DEADBAND_M ?? 0),
  medianWindow: Number(process.env.VOTEX_MEDIAN_WIN ?? 1),
};

function load(arg) {
  const name = arg.endsWith(".bin") ? arg : `${arg}.bin`;
  const file = path.join(dir, name);
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(fs.readFileSync(file).toString("base64"));
  const { columns, rows } = collectLegacyRows(assembler.values());
  let meta = null;
  try { meta = JSON.parse(fs.readFileSync(file.replace(/\.bin$/, ".meta.json"), "utf8")); } catch {}
  const unit = meta?.cues?.unit || "cm";
  const scale = unit === "cm" ? 0.01 : unit === "mm" ? 0.001 : 1;
  const i = columns.indexOf("#1");
  const j = columns.indexOf("#10");
  const pts = [];
  for (const row of rows) {
    const arr = Array.isArray(row) ? row : columns.map((c) => row?.[c]);
    const x = Number(arr[i]);
    const y = Number(arr[j]);
    if (Number.isFinite(x) && Number.isFinite(y)) pts.push([x * scale, y * scale]);
  }
  const filtered = filterWalkPoints(pts, FILTER);
  return { name, unit, total: rows.length, pts: filtered, rawCount: pts.length };
}

function analyse({ name, unit, total, pts, rawCount }) {
  // Adımlar
  const steps = [];
  for (let k = 1; k < pts.length; k++) {
    const dx = pts[k][0] - pts[k - 1][0];
    const dy = pts[k][1] - pts[k - 1][1];
    steps.push({ dx, dy, len: Math.hypot(dx, dy) });
  }
  // Yön değişimi: ardışık anlamlı adımların (uzunluk > NOISE_M) iç çarpımı < 0
  const sig = steps.filter((s) => s.len > NOISE_M);
  let reversals = 0;
  for (let k = 1; k < sig.length; k++) {
    const dot = sig[k].dx * sig[k - 1].dx + sig[k].dy * sig[k - 1].dy;
    if (dot < 0) reversals++;
  }
  // Pencere başına net / yol
  const windows = [];
  for (let s = 0; s + WINDOW < pts.length; s += WINDOW) {
    const a = pts[s];
    const b = pts[s + WINDOW];
    let path = 0;
    for (let k = s + 1; k <= s + WINDOW; k++) {
      path += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
    }
    const net = Math.hypot(b[0] - a[0], b[1] - a[1]);
    windows.push({ start: s, net: +net.toFixed(3), path: +path.toFixed(3), ratio: path > 0 ? +(net / path).toFixed(3) : null });
  }
  const ratios = windows.map((w) => w.ratio).filter((r) => r !== null).sort((p, q) => p - q);
  const med = ratios.length ? ratios[Math.floor(ratios.length / 2)] : null;
  let totalPath = 0;
  for (const s of steps) totalPath += s.len;
  const first = pts[0];
  const last = pts[pts.length - 1];
  return {
    name,
    unit,
    rows: total,
    usable: pts.length,
    rawUsable: rawCount,
    filter: FILTER,
    totalPath: +totalPath.toFixed(2),
    netOverall: first && last ? +Math.hypot(last[0] - first[0], last[1] - first[1]).toFixed(2) : null,
    significantSteps: sig.length,
    reversals,
    windowCount: windows.length,
    windowRatioMedian: med,
    windowRatioMin: ratios[0] ?? null,
    windowRatioMax: ratios[ratios.length - 1] ?? null,
    windowsFirst12: windows.slice(0, 12),
  };
}

const args = process.argv.slice(2);
const list = args.length ? args : ["cihaz-ble-20261119-160517-752", "cihaz-ble-20261116-155947-619"];
for (const a of list) {
  try {
    console.log(JSON.stringify(analyse(load(a)), null, 2));
  } catch (e) {
    console.log(JSON.stringify({ name: a, error: String(e?.message ?? e) }));
  }
}
