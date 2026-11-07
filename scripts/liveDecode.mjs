#!/usr/bin/env node
/**
 * liveDecode.mjs — GERÇEK kayıt dosyasını ÜRETİM çözücüsünden geçirir (saf ölçüm).
 *
 * Neden: "veri çözüldü mü" sorusu tahminle değil, aynı kodla yanıtlanır. Bu sonda
 * ikinci bir çözücü yazmaz — `ui/device/g3dFrames.createG3dAssembler` (canlı yolun
 * kendisi) ve `ui/device/btStream.collectLegacyRows` çağrılır. Yeni bir ayrıştırma
 * kuralı eklemek burada YASAK: canlı yol değişirse sonda onu izler.
 *
 * Kullanım:
 *   node scripts/liveDecode.mjs                 # en yeni kayıt (Votex + VotexArtemis)
 *   node scripts/liveDecode.mjs <dosya.bin>     # belirli kayıt
 *   node scripts/liveDecode.mjs --watch         # dosyayı izle, yeni baytları anında çöz
 *
 * Çıktı ÖLÇÜMDÜR: çerçeve sayısı, atık bayt, yeniden hizalama, kanal aralıkları ve
 * "adım" ilerlemesi. Kanal adları cihazın kendi sırasıdır (`K1/A1/K2/A2`) — hangi
 * fiziksel büyüklük olduğu etiket ölçümü olmadan İDDİA EDİLMEZ.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createG3dAssembler, G3D_COLUMNS } from "../ui/device/g3dFrames.js";
import { collectLegacyRows } from "../ui/device/btStream.js";

const ROOT = path.resolve(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"));

/** Bilinen kayıt klasörleri (uygulamanın kendi yolları). */
const RECORDING_DIRS = [
  path.join(ROOT, "Votex", "recordings"),
  path.join(ROOT, "VotexArtemis", "recordings"),
];

/** Klasörlerdeki en yeni `.bin` kaydı (meta dosyaları hariç). */
export function newestRecording(dirs = RECORDING_DIRS) {
  let best = null;
  for (const dir of dirs) {
    let names = [];
    try {
      names = fs.readdirSync(dir);
    } catch (_) {
      continue;
    }
    for (const name of names) {
      if (!name.toLowerCase().endsWith(".bin")) continue;
      const full = path.join(dir, name);
      let stat;
      try {
        stat = fs.statSync(full);
      } catch (_) {
        continue;
      }
      if (!best || stat.mtimeMs > best.mtimeMs) best = { path: full, mtimeMs: stat.mtimeMs, size: stat.size };
    }
  }
  return best;
}

/** Sayı dizisinin ölçülen aralığı; boş seride null (uydurma yok). */
export function seriesStats(values) {
  const list = (Array.isArray(values) ? values : []).filter((v) => Number.isFinite(v));
  if (!list.length) return { count: 0, min: null, max: null, span: null, unique: 0, stepUpShare: null };
  let min = Infinity;
  let max = -Infinity;
  const seen = new Set();
  let up = 0;
  let steps = 0;
  let prev = null;
  for (const v of list) {
    if (v < min) min = v;
    if (v > max) max = v;
    seen.add(v);
    if (prev != null) {
      steps += 1;
      if (v > prev) up += 1;
    }
    prev = v;
  }
  return {
    count: list.length,
    min,
    max,
    span: max - min,
    unique: seen.size,
    stepUpShare: steps ? up / steps : null,
  };
}

/** Çözülen satırlardan kanal başına ölçüm (sütun adları cihazın kendi adları). */
export function channelReport(values) {
  const { columns, rows } = collectLegacyRows(values);
  const channels = columns.map((name, index) => ({
    name,
    ...seriesStats(rows.map((row) => row[index])),
  }));
  return { columns, rowCount: rows.length, channels, firstRows: rows.slice(0, 3), lastRows: rows.slice(-3) };
}

const fmt = (v) => (v == null ? "—" : typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toFixed(3)) : String(v));

/** Raporu okunur satırlara çevirir (panel metni değil, terminal ölçümü). */
export function formatReport(report) {
  const lines = [];
  lines.push(`çerçeve: ${report.stats.frames} · bayt: ${report.stats.bytesIn} · atık: ${report.stats.skippedBytes} · resync: ${report.stats.resyncs} · bekleyen: ${report.stats.pendingBytes}`);
  if (!report.channels.rowCount) {
    lines.push("satır YOK — akışta 14 baytlık ölçüm çerçevesi bulunamadı");
    return lines.join("\n");
  }
  lines.push(`satır: ${report.channels.rowCount} · sütunlar: ${report.channels.columns.join(", ")}`);
  for (const ch of report.channels.channels) {
    lines.push(
      `  ${ch.name.padEnd(6)} n=${String(ch.count).padStart(4)} · min ${fmt(ch.min)} · max ${fmt(ch.max)} · aralık ${fmt(ch.span)} · tekil ${ch.unique} · artan adım ${ch.stepUpShare == null ? "—" : (ch.stepUpShare * 100).toFixed(0) + "%"}`
    );
  }
  lines.push(`  ilk: ${report.channels.firstRows.map((r) => r.map(fmt).join(" ")).join(" | ")}`);
  lines.push(`  son: ${report.channels.lastRows.map((r) => r.map(fmt).join(" ")).join(" | ")}`);
  return lines.join("\n");
}

/** Baytları ÜRETİM birleştiricisinden geçirir (14'lük parçalar = gerçek bildirim boyu). */
export function decodeBytes(bytes) {
  const assembler = createG3dAssembler();
  const chunk = 14;
  for (let i = 0; i < bytes.length; i += chunk) {
    assembler.pushBytes(bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  const values = assembler.values();
  return {
    stats: assembler.stats(),
    active: assembler.active(),
    summary: assembler.summary(),
    values,
    channels: channelReport(values),
    columns: G3D_COLUMNS,
  };
}

function main() {
  const args = process.argv.slice(2);
  const watch = args.includes("--watch");
  const explicit = args.find((a) => !a.startsWith("--"));
  const target = explicit ? { path: path.resolve(explicit), size: null } : newestRecording();
  if (!target) {
    console.error("kayıt dosyası bulunamadı (Votex/VotexArtemis recordings)");
    process.exitCode = 2;
    return;
  }
  console.log(`kayıt: ${target.path}`);
  const bytes = fs.readFileSync(target.path);
  const report = decodeBytes(bytes);
  console.log(formatReport(report));
  if (!watch) return;

  // CANLI KUYRUK: yalnız YENİ baytlar çözücüye verilir (ikinci okuma yolu yok).
  // Panelde "Kayıt başlat"a basılınca YENİ dosya açılır; sonda en yeni kaydı
  // kendisi takip eder (yeniden başlatma gerekmez).
  let current = target.path;
  let offset = bytes.length;
  let assembler = createG3dAssembler();
  assembler.pushBytes(bytes);
  console.log(`\n--watch: ${path.basename(current)} yeni baytlar bekleniyor (Ctrl+C biter)`);
  setInterval(() => {
    const newest = newestRecording();
    if (newest && newest.path !== current) {
      current = newest.path;
      offset = 0;
      assembler = createG3dAssembler();
      console.log(`\n[yeni kayıt] ${path.basename(current)}`);
    }
    let stat;
    try {
      stat = fs.statSync(current);
    } catch (_) {
      return;
    }
    if (stat.size <= offset) return;
    const fd = fs.openSync(current, "r");
    const buf = Buffer.alloc(stat.size - offset);
    fs.readSync(fd, buf, 0, buf.length, offset);
    fs.closeSync(fd);
    offset = stat.size;
    assembler.pushBytes(new Uint8Array(buf));
    const values = assembler.values();
    const ch = channelReport(values);
    const s = assembler.stats();
    const last = ch.lastRows.at(-1) || [];
    const line = ch.columns.map((name, i) => `${name}=${fmt(last[i])}`).join(" ");
    console.log(`[${new Date().toISOString().slice(11, 19)}] +${buf.length} B · çerçeve ${s.frames} · atık ${s.skippedBytes} · bekleyen ${s.pendingBytes} · ${line || "çerçeve yok"}`);
  }, 500);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
