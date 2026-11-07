/**
 * KONUM KAYNAĞI ÖLÇÜMÜ — gerçek kayıtlar (`reports/konum-kaynagi-ag/latest.md`).
 *
 * Soru: kapı bu kayıtlarda neden reddediyor ve `#1/#2` dışında kullanılabilir
 * bir konum kanalı var mı?
 *
 * Ölçüm ÜRETİM kurallarından okur, kopyalamaz:
 *   - kapı: `positionPairEvidence` (CV ≤ 0,20 · salınım ≥ 0,5 m → `rotating`),
 *   - birim: kayıtta birim alanı yok → varsayılan cm, kapıya metre girer
 *     (`btStream.legacyPositionEvidence` sözleşmesi).
 *
 * Kapıyı geçmek "konum" demek DEĞİLDİR: sabit bir kanal + gürültülü kanal
 * çifti de kapıyı geçer (CV büyük). Bu yüzden her çift için ayrıca YÜRÜYÜŞ
 * imzası ölçülür: `ilerleme = net yer değiştirme / yol`. Dönen çiftte ölçülen
 * 0,0006–0,038; yürüyüşte 0,30+ beklenir (bu eşik SEÇİLMİŞTİR, ölçümle
 * sınanmamıştır — satırda sayılar da yazılır, hüküm ona göre okunur).
 *
 * Koşum opt-in:
 *   VOTEX_LIVE_POSITION_AUDIT=1 npx vitest run scripts/livePositionProbe.test.js
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseRecording } from "../ui/device/fieldSignatures.js";
import {
  POS_MAX_PAIR_CV,
  POS_MIN_COMPONENT_SPAN,
  POS_MIN_PAIR_SPAN,
  POS_MIN_WALK_PROGRESS,
  positionPairEvidence,
  positionSourceText,
} from "../ui/device/positionSource.js";

const RUN = process.env.VOTEX_LIVE_POSITION_AUDIT === "1";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const RECORDINGS = path.join(os.homedir(), "AppData", "Roaming", "Votex", "recordings");
const SETTINGS = path.join(os.homedir(), "AppData", "Roaming", "Votex", "settings.json");
const OUT = path.join(ROOT, "reports", "konum-kaynagi-ag", "latest.md");
const SEGMENTS = 8;
/** Kayıtta birim alanı yok → varsayılan `cm`; kapı metre ister. */
const UNIT_DIVISOR = 100;
/** Kapı eşikleri ÜRETİMDEN okunur (`positionSource`), burada kopya yok. */
const KINDS = ["rotating", "static", "stuck", "no-walk", "measured", "unverified"];

const r2 = (n) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100).replace(".", ",") : "—");
const r3 = (n) => (Number.isFinite(n) ? String(Math.round(n * 1000) / 1000).replace(".", ",") : "—");

function median(list) {
  const s = [...list].sort((a, b) => a - b);
  if (!s.length) return NaN;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function mad(list) {
  if (list.length < 3) return NaN;
  const m = median(list);
  return median(list.map((v) => Math.abs(v - m)));
}

function readRoles() {
  try {
    const settings = JSON.parse(fs.readFileSync(SETTINGS, "utf8"));
    const store = settings?.deviceFieldRoles || {};
    const key = Object.keys(store)[0];
    if (!key) return { key: null, roles: null };
    return { key, roles: store[key] || null };
  } catch {
    return { key: null, roles: null };
  }
}

/** Bir sütunun tek başına imzası (ham birim). */
function columnMetrics(values) {
  const n = values.length;
  if (n < 3) return null;
  let min = Infinity;
  let max = -Infinity;
  const distinct = new Set();
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
    distinct.add(v);
  }
  const diffs = [];
  for (let i = 1; i < n; i += 1) diffs.push(values[i] - values[i - 1]);
  const noise = mad(diffs);
  let path = 0;
  let up = 0;
  let down = 0;
  for (const d of diffs) {
    path += Math.abs(d);
    if (d > 0) up += 1;
    else if (d < 0) down += 1;
  }
  const net = Math.abs(values[n - 1] - values[0]);
  const range = max - min;
  const hold = diffs.length ? diffs.filter((d) => d === 0).length / diffs.length : 0;
  return {
    n,
    min,
    max,
    range,
    distinct: distinct.size,
    noise,
    snr: noise > 0 ? range / noise : Infinity,
    progress: path > 0 ? net / path : 0,
    monotonic: diffs.length ? Math.max(up, down) / diffs.length : 0,
    hold,
  };
}

/** Üçlünün büyüklük sabitliği — "dönen vektör (yön)" kanıtı. */
function triadMetrics(cols, ids) {
  const mags = cols[ids[0]].map((v, k) => Math.hypot(v, cols[ids[1]][k], cols[ids[2]][k]));
  const m = mean(mags);
  const sdv = Math.sqrt(mean(mags.map((v) => (v - m) ** 2)));
  return { mean: m, cv: m > 0 ? sdv / m : NaN };
}

function mean(list) {
  return list.length ? list.reduce((s, v) => s + v, 0) / list.length : NaN;
}

/** Çift imzası: kapı kararı + yürüyüş imzası (`evidence.walk`, metre uzayında). */
function pairMetrics(cols, i, j) {
  const evidence = positionPairEvidence({
    xs: cols[i].map((v) => v / UNIT_DIVISOR),
    ys: cols[j].map((v) => v / UNIT_DIVISOR),
  });
  const walk = evidence.walk || { path: 0, net: 0, progress: 0 };
  return { evidence, path: walk.path, net: walk.net, progress: walk.progress };
}

const round2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : v);

function buildReport() {
  const files = fs.existsSync(RECORDINGS)
    ? fs
        .readdirSync(RECORDINGS)
        .filter((f) => f.endsWith(".bin"))
        .map((f) => ({ f, t: fs.statSync(path.join(RECORDINGS, f)).mtimeMs }))
        .sort((a, b) => b.t - a.t)
        .slice(0, 4)
        .map((x) => x.f)
    : [];
  const { key: roleKey, roles } = readRoles();
  const savedX = roles?.x_pos ?? null;
  const savedY = roles?.y_pos ?? null;
  const lines = [];
  lines.push("# Konum kapısı — neden reddediyor, başka kanal var mı?");
  lines.push("");
  lines.push(`Tarih: ${new Date().toISOString()} · kayıt klasörü: \`${RECORDINGS}\``);
  lines.push(
    `Eşleme: \`${roleKey || "—"}\` → x_pos ${savedX || "—"} · y_pos ${savedY || "—"}` +
      (roles ? ` · birim alanı ${roles.unit ? `\`${roles.unit}\`` : "YOK → varsayılan cm"}` : ""),
  );
  lines.push(
    `Kapı: \`positionPairEvidence\` · iki eksen ≥ ${r2(POS_MIN_COMPONENT_SPAN)} m · |çift| CV > ${r2(POS_MAX_PAIR_CV)} · salınım ≥ ${r2(POS_MIN_PAIR_SPAN)} m · yürüyüş izi (net/yol) ≥ ${r2(POS_MIN_WALK_PROGRESS)}`,
  );
  lines.push("");
  const perFile = [];

  for (const file of files) {
    const text = fs.readFileSync(path.join(RECORDINGS, file), "utf8");
    const parsed = parseRecording(text);
    const rows = parsed.rows;
    if (rows.length < 30) {
      perFile.push({ file, skipped: `satır yok (${rows.length})` });
      continue;
    }
    const cols = Array.from({ length: 12 }, (_, i) => rows.map((r) => r[i]));
    const names = cols.map((_, i) => `#${i + 1}`);
    const metrics = cols.map(columnMetrics);
    const idx = (name) => (name ? names.indexOf(name) : -1);
    const sx = idx(savedX);
    const sy = idx(savedY);
    const saved = sx >= 0 && sy >= 0 ? pairMetrics(cols, sx, sy) : null;
    const profilePair = pairMetrics(cols, 1, 2); // `votex-ble-12`: #2/#3
    const pairs = [];
    for (let i = 0; i < 12; i += 1) {
      for (let j = i + 1; j < 12; j += 1) {
        const m = pairMetrics(cols, i, j);
        pairs.push({ i, j, ...m });
      }
    }
    const passed = pairs.filter((p) => p.evidence.ok);
    const kinds = Object.fromEntries(KINDS.map((k) => [k, pairs.filter((p) => p.evidence.kind === k).length]));
    const walk = passed.slice().sort((a, b) => b.progress - a.progress);
    const triads = {
      gravity: triadMetrics(cols, [0, 1, 2]),
      direction: triadMetrics(cols, [6, 7, 8]),
    };
    perFile.push({ file, rows: rows.length, bad: parsed.bad, metrics, triads, saved, profilePair, passed, kinds, walk, pairs });
  }

  // 1) kayıtlı çift
  lines.push("## 1) Kayıtlı çift (#1/#2) — kapı kararı");
  lines.push("");
  lines.push("| kayıt | satır | bozuk satır | \|çift\| CV | salınım (m) | kapı | karar |");
  lines.push("|---|---|---|---|---|---|---|");
  for (const r of perFile) {
    if (r.skipped) {
      lines.push(`| ${r.file} | — | — | — | — | — | ${r.skipped} |`);
      continue;
    }
    const ev = r.saved?.evidence;
    lines.push(
      `| ${r.file} | ${r.rows} | ${r.bad} | ${ev?.cv == null ? "—" : `%${r2(ev.cv * 100)}`} | ${r2(ev?.span)} | ${ev ? (ev.ok ? ev.kind : "RED") : "—"} | ${ev ? positionSourceText(ev).slice(0, 120) : "—"} |`,
    );
  }
  lines.push("");
  lines.push(
    "Not: `votex-ble-12` hazır profili `#2/#3` eşler; bu makinenin kayıtlı eşlemesi `#1/#2`. İkisi de aynı yerçekimi üçlüsünden (`#1–#3`) ikişer bileşendir.",
  );
  lines.push("");

  // 2) sütun imzaları
  lines.push("## 2) Sütun imzaları (ham birim) — hangi kanal sayaç/konum gibi?");
  lines.push("");
  lines.push(
    "`adım tutarlılığı` = aynı yönde giden ardışık farkların payı (sayaçta yüksek) · `ilerleme` = |son−ilk| / Σ|fark| (sayaçta ≈1, gürültüde ≈0) · `SNR` = açıklık / fark MAD.",
  );
  lines.push("");
  for (const r of perFile) {
    if (r.skipped) continue;
    lines.push(`### ${r.file} (${r.rows} satır)`);
    lines.push("");
    lines.push("| alan | min | max | açıklık | tekil | fark MAD | SNR | ilerleme | adım tutarlılığı | tutma payı |");
    lines.push("|---|---|---|---|---|---|---|---|---|---|");
    r.metrics.forEach((m, i) => {
      if (!m) return;
      lines.push(
        `| #${i + 1} | ${r2(m.min)} | ${r2(m.max)} | ${r2(m.range)} | ${m.distinct} | ${r3(m.noise)} | ${m.snr === Infinity ? "∞" : r2(m.snr)} | ${r2(m.progress)} | ${r2(m.monotonic)} | ${r2(m.hold)} |`,
      );
    });
    lines.push("");
    lines.push(`Üçlü büyüklükleri: \`#1–#3\` ort ${r2(r.triads.gravity.mean)} · CV %${r2(r.triads.gravity.cv * 100)} · \`#7–#9\` ort ${r2(r.triads.direction.mean)} · CV %${r2(r.triads.direction.cv * 100)}`);
    lines.push("");
  }

  // 3) çift taraması
  lines.push("## 3) 66 çiftin taraması — kapıyı geçen / yürüyüş gibi olan");
  lines.push("");
  lines.push(
    `| kayıt | rotating | static | stuck | no-walk | measured | en yüksek ilerleme (hangi çift) |`,
  );
  lines.push("|---|---|---|---|---|---|---|");
  for (const r of perFile) {
    if (r.skipped) continue;
    const best = r.walk[0];
    lines.push(
      `| ${r.file} | ${r.kinds.rotating} | ${r.kinds.static} | ${r.kinds.stuck} | ${r.kinds["no-walk"]} | ${r.kinds.measured} | ${best ? `#${best.i + 1}/#${best.j + 1} · ${r2(best.progress)}` : "yok"} |`,
    );
  }
  lines.push("");
  lines.push(`### En yüksek yürüyüş oranı (ilk 6 — kapı kararı sütunda)`);
  lines.push("");
  lines.push("| kayıt | çift | kapı | ilerleme | yol (m) | net (m) | CV | salınım (m) | X / Y salınımı (m) |");
  lines.push("|---|---|---|---|---|---|---|---|---|");
  for (const r of perFile) {
    if (r.skipped) continue;
    const top = [...r.pairs].sort((a, b) => b.progress - a.progress).slice(0, 6);
    for (const p of top) {
      lines.push(
        `| ${r.file} | #${p.i + 1}/#${p.j + 1} | ${p.evidence.kind} | ${r2(p.progress)} | ${r2(p.path)} | ${r2(p.net)} | %${r2((p.evidence.cv ?? 0) * 100)} | ${r2(p.evidence.span)} | ${r2(p.evidence.spanX)} / ${r2(p.evidence.spanY)} |`,
      );
    }
  }
  lines.push("");

  // 4) hüküm
  lines.push("## 4) Hüküm (ölçülen satırlardan)");
  lines.push("");
  const reasons = [];
  for (const r of perFile) {
    if (r.skipped) {
      reasons.push(`- ${r.file}: ${r.skipped}`);
      continue;
    }
    reasons.push(
      `- ${r.file}: kayıtlı çift CV %${r2((r.saved.evidence.cv ?? 0) * 100)} · salınım ${r2(r.saved.evidence.span)} m → ${r.saved.evidence.kind}; 66 çift: rotating ${r.kinds.rotating} · static ${r.kinds.static} · stuck ${r.kinds.stuck} · no-walk ${r.kinds["no-walk"]} · **measured ${r.kinds.measured}** (en yüksek ilerleme ${r2(r.walk[0]?.progress ?? 0)}).`,
    );
  }
  const anyMeasured = perFile.filter((r) => !r.skipped && r.kinds.measured > 0).length;
  reasons.push(
    `- Kapının \`measured\` dediği çift bulunan kayıt: **${anyMeasured}/${perFile.filter((r) => !r.skipped).length}**.`,
  );
  for (const r of perFile) {
    if (r.skipped) continue;
    const outside = r.passed.filter((p) => p.i > 2 && p.j > 2);
    const bestOutside = outside.sort((a, b) => b.progress - a.progress)[0];
    reasons.push(
      `- ${r.file}: \`#1–#3\` büyüklük ort ${r2(r.triads.gravity.mean)} (CV %${r2(r.triads.gravity.cv * 100)}) · \`#7–#9\` ort ${r2(r.triads.direction.mean)} (CV %${r2(r.triads.direction.cv * 100)}) → iki üçlü de SABİT büyüklüklü; \`#1–#3\` dışında kalan kapıyı geçen çift ${outside.length}, en iyi ilerleme ${bestOutside ? r2(bestOutside.progress) : "—"}.`,
    );
  }
  const scanCol = perFile.filter((r) => !r.skipped).map((r) => {
    const m = r.metrics[11];
    return m ? `${r.file.slice(0, 22)}… #12 ilerleme ${r2(m.progress)} · tutarlılık ${r2(m.monotonic)} · SNR ${r2(m.snr)}` : null;
  }).filter(Boolean);
  if (scanCol.length) reasons.push(`- #12 (tarama/sayaç kanalı) tek başına: ${scanCol.join(" · ")}`);
  lines.push(...reasons);
  lines.push("");
  return { text: lines.join("\n"), perFile };
}

describe("konum kaynağı ölçümü (gerçek kayıt)", () => {
  it.skipIf(!RUN)("kayıtlı çift neden reddediliyor + başka kanal var mı", () => {
    const report = buildReport();
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, `${report.text}\n`, "utf8");
    console.log(report.text);
    expect(fs.existsSync(OUT)).toBe(true);
  });
});
