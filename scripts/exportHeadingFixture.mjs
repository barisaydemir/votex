import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const RECORDINGS = path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Votex", "recordings");
const name = "cihaz-serial-20261203-155943-769.bin";
const file = path.join(RECORDINGS, name);
const text = fs.readFileSync(file, "utf8");
const lines = String(text).split(/\r?\n/).filter((l) => l.trim());

const csv = file.replace(/\.bin$/i, ".arrivals.csv");
const packets = fs.readFileSync(csv, "utf8").split(/\r?\n/)
  .map((raw) => raw.split(",").map(Number))
  .filter((parts) => parts.length >= 3 && parts.every(Number.isFinite))
  .map(([at, offset, bytes]) => ({ at, offset, bytes }));

// Satır → paket zamanı: satırı TAMAMLAYAN paketin geliş anı.
const stamps = [];
let cum = 0;
let p = 0;
for (const line of lines) {
  cum += Buffer.byteLength(line, "utf8") + 2;
  while (p < packets.length - 1 && packets[p].offset + packets[p].bytes < cum) p += 1;
  stamps.push(packets[p].at);
}

const START = 300;
const N = 120;
const rows = lines.slice(START, START + N).map((line) => line.split(",").map(Number));
const slice = stamps.slice(START, START + N);

const out = {
  source: name,
  note: "GERÇEK kayıt (Votex/recordings) — üretim hattı regresyonu; değerler değiştirilmedi.",
  columns: 12,
  startRow: START,
  rows,
  stampsMs: slice,
};
const dest = path.join("ui", "live", "__tests__", "fixtures", "headingRecording-real.json");
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, JSON.stringify(out));
console.log(dest, rows.length, "satır", "damga", slice[0], "→", slice[slice.length - 1], "paket", packets.length);
