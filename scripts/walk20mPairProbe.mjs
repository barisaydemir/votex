/**
 * walk20mPairProbe.mjs — 20 m düz yürüyüş kaydında #1/#10 çiftinin salınımı ve
 * yürüyüş ilerlemesi. Salt okunur: mapping/derinlik koduna dokunmaz.
 * Koşum: npx vite-node scripts/walk20mPairProbe.mjs <kayit-adi-veya-.bin>
 */
import fs from "node:fs";
import path from "node:path";
import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import { collectLegacyRows } from "../ui/device/btStream.js";
import { positionPairEvidence } from "../ui/device/positionSource.js";

const dir = path.join(process.env.APPDATA, "Votex", "recordings");
const arg = process.argv[2] || "cihaz-ble-20261122-150457-852";
const name = arg.endsWith(".bin") ? arg : `${arg}.bin`;
const file = path.join(dir, name);

const assembler = createDeviceRowAssembler();
assembler.pushBase64(fs.readFileSync(file).toString("base64"));
const { columns, rows } = collectLegacyRows(assembler.values());
const numeric = rows
  .map((row) => (Array.isArray(row) ? row : columns.map((c) => row?.[c])))
  .map((row) => row.map((v) => (Number.isFinite(Number(v)) ? Number(v) : null)));

let meta = null;
try { meta = JSON.parse(fs.readFileSync(file.replace(/\.bin$/, ".meta.json"), "utf8")); } catch {}
const unit = meta?.cues?.unit || "cm";
const scale = unit === "cm" ? 0.01 : unit === "mm" ? 0.001 : 1;

console.log(JSON.stringify({ file: name, columns, rows: numeric.length, unit, complete: meta?.complete ?? null }));

const i = columns.indexOf("#1");
const j = columns.indexOf("#10");
if (i < 0 || j < 0) {
  console.log("#1 veya #10 kolonu yok; kolonlar:", columns.join(","));
  process.exit(0);
}
const xs = numeric.map((r) => (r[i] === null ? null : r[i] * scale));
const ys = numeric.map((r) => (r[j] === null ? null : r[j] * scale));
const ev = positionPairEvidence({ xs, ys });
console.log(JSON.stringify({
  pair: `#1/#10`,
  ok: ev.ok,
  kind: ev.kind ?? null,
  spanX: ev.spanX ?? null,
  spanY: ev.spanY ?? null,
  span: ev.span ?? null,
  cv: ev.cv ?? null,
  walk: ev.walk ?? null,
  pathLength: ev.pathLength ?? ev.path ?? null,
  netDisplacement: ev.net ?? ev.netDisplacement ?? null,
}, null, 2));
