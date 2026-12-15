/**
 * headingReferenceProbe.mjs — BAĞIMSIZ YÖN REFERANSI var mı, varsa ekran açısı
 * bilinen yönle örtüşüyor mu?
 *
 * Soru iki parçalı:
 *  A) KANAL BAĞIMSIZLIĞI: kayıtta ekranın girdisinden BAĞIMSIZ bir yön kanalı
 *     (jiroskop integrali / rotation vektörü) var mı? Yöntem: her kanalın
 *     adım-adım DÖNÜŞLE (`Δgösterim açısı`) korelasyonu. Ekran açısı `#7–#9`
 *     pusulasından türetilir; bağımsız bir rate kanalı olsaydı |corr| ≈ 1
 *     çıkardı. `#7–#9`'un kendisi girdidir (kanıt değil), `#1–#3` yerçekimidir
 *     (yaw'a duyarsız), `#4–#6` metal sinyalidir.
 *  B) BİLİNEN YÖN İŞARETLERİ: kayıt künyesinde `cues.headings` varsa
 *     (`[{atMs, headingDeg}]`, canlı kayıtta ⚑ düğmesiyle damgalanır) üretim
 *     hattının o andaki gösterim açısı bilinen yönle karşılaştırılır. YOKSA
 *     hiçbir sayı uydurulmaz: tablo boş kalır ve "bağımsız referans yok" yazılır.
 *
 * Kullanım:
 *   node scripts/headingReferenceProbe.mjs [--limit=40] [--json]
 *   VOTEX_RECORDINGS=<klasör>
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";

import {
  createHeadingTracker,
  headingSampleFromRow,
  headingTrackerFeed,
} from "../ui/live/heading.js";
import { summariseHeadingReferences } from "../ui/live/headingReference.js";

const args = process.argv.slice(2);
const limitArg = args.find((a) => a.startsWith("--limit="));
const limit = limitArg ? Math.max(1, Number(limitArg.slice(8)) || 1) : 40;
const asJson = args.includes("--json");

const RECORDINGS = process.env.VOTEX_RECORDINGS
  || path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Votex", "recordings");

/** Kayıt/kanal sütun adları (12 sütunlu metin akışı). */
export const COLUMNS = Object.freeze([
  "acc_x", "acc_y", "acc_z", "m1", "m2", "m3",
  "bx", "by", "bz", "x", "y", "z",
]);

const median = (list) => {
  if (!list.length) return null;
  const sorted = [...list].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const corr = (a, b) => {
  const n = Math.min(a.length, b.length);
  if (n < 10) return null;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i += 1) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let sa = 0;
  let sb = 0;
  let sab = 0;
  for (let i = 0; i < n; i += 1) {
    const da = a[i] - ma;
    const db = b[i] - mb;
    sa += da * da;
    sb += db * db;
    sab += da * db;
  }
  if (!(sa > 1e-12) || !(sb > 1e-12)) return null;
  return sab / Math.sqrt(sa * sb);
};

export function parseRows(text) {
  const rows = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(",").map((v) => Number(v.trim()));
    if (parts.length !== 12 || !parts.every((v) => Number.isFinite(v))) continue;
    rows.push(parts);
  }
  return rows;
}

/** `.arrivals.csv` → `[{at, offset, bytes}]` (başlık satırı atlanır). */
export function readArrivals(file) {
  const csv = file.replace(/\.bin$/i, ".arrivals.csv");
  if (!fs.existsSync(csv)) return null;
  const packets = [];
  for (const raw of fs.readFileSync(csv, "utf8").split(/\r?\n/)) {
    const parts = raw.trim().split(",").map((v) => Number(v.trim()));
    if (parts.length < 3 || !parts.every(Number.isFinite)) continue;
    packets.push({ at: parts[0], offset: parts[1], bytes: parts[2] });
  }
  return packets.length ? packets : null;
}

/** Satır → akış zamanı (satırı TAMAMLAYAN paketin geliş anı). */
export function rowStamps(text, packets) {
  if (!packets) return null;
  const lines = String(text).split(/\r?\n/);
  const stamps = [];
  let cum = 0;
  let p = 0;
  for (const line of lines) {
    cum += Buffer.byteLength(line, "utf8") + 2;
    while (p < packets.length - 1 && packets[p].offset + packets[p].bytes < cum) p += 1;
    // Boş satır SATIR DEĞİLDİR (parseRows da atlar): damga listesi satırlarla hizalı kalmalı.
    if (!line.trim()) continue;
    stamps.push(packets[p].at);
  }
  return stamps;
}

/** Bir damga dizisinde verilen ana en yakın indeks (kayıt işareti ↔ satır). */
export function nearestIndexAtTime(stamps, atMs) {
  if (!Array.isArray(stamps) || !stamps.length) return -1;
  const at = Number(atMs);
  if (!Number.isFinite(at)) return -1;
  let lo = 0;
  let hi = stamps.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (stamps[mid] < at) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(stamps[lo - 1] - at) <= Math.abs(stamps[lo] - at)) return lo - 1;
  return lo;
}

/** Kaydedilmiş bilinen yön işaretleri (künyeden). */
export function readHeadingCues(file) {
  const meta = file.replace(/\.bin$/i, ".meta.json");
  if (!fs.existsSync(meta)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(meta, "utf8"));
    const list = data?.cues?.headings;
    if (!Array.isArray(list)) return [];
    return list
      .map((item) => ({ atMs: Number(item?.atMs), headingDeg: Number(item?.headingDeg) }))
      .filter((item) => Number.isFinite(item.atMs) && Number.isFinite(item.headingDeg));
  } catch {
    return [];
  }
}

/**
 * Kayıtta bağımsız yön kanalı var mı?
 *
 * Yöntem: gösterim açısı AÇILMIS (unwrap) hâliyle her kanalın seviyesiyle
 * karşılaştırılır. Ekran açısı `#7–#9`den türetildiği için o üçlü yüksek
 * korelasyon VERİR — kanıt değil, girdinin kendisidir. Bağımsız bir yön kanalı
 * (jiroskop integralı ölçekli, rotation vektörü) olsaydı onun da |r| ≈ 1
 * çıkardı. Yerçekimi (acc) YAW'A DUYARSIZdir: `α = atan2(acc_y, acc_x)` ile
 * gösterim açısı arasındaki korelasyon ~0 olmalıdır; değilse ölçüm şüphelidir.
 */
export function channelAudit(rows) {
  const tracker = createHeadingTracker();
  const shown = [];
  const alpha = [];
  const values = COLUMNS.map(() => []);
  for (const row of rows) {
    const sample = headingSampleFromRow(row);
    const { facing } = headingTrackerFeed(tracker, sample, { referenceM: 20 });
    if (!facing?.ok) continue;
    shown.push(Number(facing.deg));
    alpha.push((Math.atan2(row[1], row[0]) * 180) / Math.PI);
    for (let c = 0; c < 12; c += 1) values[c].push(row[c]);
  }
  const unwrap = (list) => {
    if (!list.length) return [];
    const out = [list[0]];
    for (let i = 1; i < list.length; i += 1) {
      out.push(out[i - 1] + (((list[i] - out[i - 1] + 540) % 360) - 180));
    }
    return out;
  };
  const unw = unwrap(shown);
  const audit = {};
  for (let c = 0; c < 12; c += 1) {
    const r = corr(unw, values[c]);
    audit[COLUMNS[c]] = r === null ? null : Math.round(r * 1000) / 1000;
  }
  const tiltR = corr(unw, alpha);
  return {
    samples: shown.length,
    spread: shown.length ? Math.max(...shown) - Math.min(...shown) : 0,
    corr: audit,
    alphaCorr: tiltR === null ? null : Math.round(tiltR * 1000) / 1000,
  };
}

function listRecordings() {
  if (!fs.existsSync(RECORDINGS)) return [];
  return fs.readdirSync(RECORDINGS)
    .filter((name) => name.toLowerCase().endsWith(".bin"))
    .map((name) => path.join(RECORDINGS, name))
    .sort()
    .reverse();
}

function analyse(file) {
  const text = fs.readFileSync(file, "utf8");
  const rows = parseRows(text);
  if (!rows.length) return null;
  const packets = readArrivals(file);
  const stamps = rowStamps(text, packets);
  const marks = readHeadingCues(file);
  const tracker = createHeadingTracker();
  const shown = [];
  for (let i = 0; i < rows.length; i += 1) {
    const sample = headingSampleFromRow(rows[i]);
    const { facing } = headingTrackerFeed(tracker, sample, { referenceM: 20 });
    shown.push(facing?.ok ? Number(facing.deg) : null);
  }
  const audit = channelAudit(rows);
  const referenceRows = marks.map((mark) => {
    const index = stamps ? nearestIndexAtTime(stamps, mark.atMs) : -1;
    const measured = index >= 0 ? shown[index] : null;
    return {
      atMs: mark.atMs,
      headingDeg: mark.headingDeg,
      measuredDeg: measured,
      lagMs: index >= 0 && stamps ? Math.round(stamps[index] - mark.atMs) : null,
    };
  });
  return {
    file: path.basename(file),
    rows: rows.length,
    marks: marks.length,
    audit,
    reference: summariseHeadingReferences(referenceRows),
  };
}

/** Doğrudan `node ...` çağrısında koş; test içe aktarmasında dosya TARANMAZ. */
const invokedDirectly = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return path.basename(entry) === path.basename(new URL(import.meta.url).pathname);
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
const files = listRecordings().slice(0, limit);
const measured = files.map(analyse).filter(Boolean);

if (asJson) {
  console.log(JSON.stringify({ recordings: RECORDINGS, measured }, null, 2));
} else {
  console.log(`kayıt klasörü: ${RECORDINGS}`);
  console.log("");
  console.log(`A) KANAL BAĞIMSIZLIĞI (${measured.length} kayıt, AÇILMIŞ gösterim açısıyla korelasyon)`);
  console.log("dosya\törnek\taralık°\tacc_x\tacc_y\tacc_z\tm1\tm2\tm3\tbx\tby\tbz\tα(tilt)");
  const rotating = measured.filter((item) => item.audit.spread > 60);
  for (const item of measured) {
    const r = item.audit.corr;
    const row = [
      "acc_x", "acc_y", "acc_z", "m1", "m2", "m3", "bx", "by", "bz",
    ].map((key) => (r[key] === null ? "—" : r[key].toFixed(2)));
    console.log(`${item.file}\t${item.audit.samples}\t${item.audit.spread.toFixed(1)}\t${row.join("\t")}\t${item.audit.alphaCorr ?? "—"}`);
  }
  const metal = rotating.map((item) => Math.max(
    Math.abs(item.audit.corr.m1 ?? 0),
    Math.abs(item.audit.corr.m2 ?? 0),
    Math.abs(item.audit.corr.m3 ?? 0),
  ));
  const accs = rotating.map((item) => Math.max(
    Math.abs(item.audit.corr.acc_x ?? 0),
    Math.abs(item.audit.corr.acc_y ?? 0),
    Math.abs(item.audit.corr.acc_z ?? 0),
  ));
  console.log("");
  console.log(`DÖNEN kayıt: ${rotating.length}/${measured.length} (aralık > 60°)`);
  console.log(`  metal (#4–#6) en büyük |r|: ${metal.length ? Math.max(...metal).toFixed(3) : "—"} — bağımsız yön kanalı olsaydı ≈1`);
  console.log(`  ivmeölçer en büyük |r|: ${accs.length ? Math.max(...accs).toFixed(3) : "—"} — yaw'a duyarsız olması beklenir`);
  console.log("  `#7–#9` (pusula) yüksek korelasyon verir: ekranın GİRDİSİdir, bağımsız kanıt değil.");
  console.log("");
  const withMarks = measured.filter((item) => item.marks > 0);
  console.log(`B) BİLİNEN YÖN İŞARETLERİ — ${withMarks.length}/${measured.length} kayıtta var`);
  if (!withMarks.length) {
    console.log("BAĞIMSIZ REFERANS YOK: hiçbir kayıtta `cues.headings` işareti bulunmadı.");
    console.log("Vektör uydurulmadı. Canlı kayıtta CANLI 3D > Oturum kaydı > ⚑ Yönü damgala ile");
    console.log("cihazı bilinen yöne (yerdeki 0/90/180/270 çizgisi) tutup işaretleyin.");
  } else {
    console.log("dosya\t#\tbilinen°\tölçülen°\tfark°\tgecikme_ms");
    for (const item of withMarks) {
      for (let i = 0; i < item.reference.rows.length; i += 1) {
        const row = item.reference.rows[i];
        console.log(`${item.file}\t${i + 1}\t${row.knownDeg}\t${row.measuredDeg ?? "—"}\t${row.deltaDeg ?? "—"}\t${row.lagMs ?? "—"}`);
      }
      console.log(`${item.file}\tÖZET\tişaret ${item.reference.matched}/${item.reference.count}\ten büyük ${item.reference.maxAbs?.toFixed(2) ?? "—"}°\tortalama ${item.reference.meanAbs?.toFixed(2) ?? "—"}°`);
    }
  }
}

}
