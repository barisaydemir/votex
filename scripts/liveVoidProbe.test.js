/**
 * liveVoidProbe.test.js — GERÇEK kayıtta "tutarlı düşük bölge" (boşluk) var mı?
 *
 * Operatör sorusu: "3×3'lük tutarlı bir düşük bölge oluşuyor mu, düşük tohumu
 * geçen bitişik hücreler hangileri ve ne kadar sürüyor?" Bu betik ÜRETİM
 * zincirini çağırır (ikinci bir tespit kuralı yazmaz):
 *
 *   nokta  → `liveStream.pointsFromRecordingBase64` (konum kapısı, kayıtlı roller)
 *   ızgara → `dataGrid.buildDataGrid`
 *   tespit → `liveAnalysis.analyzeLiveCells` (HİBRİT motoru)
 *   tohum  → `structureTiers.clusterSeeds` + `lowField.LOW_FIELD_K` (üretimle aynı)
 *
 * İKİ EŞLEME: (1) uygulamanın KAYITLI eşlemesi, (2) `bz` → #6 kontrolü. İkincisi
 * "kayıtta düşük bölge yok" hükmünün eşleme hatasından mı doğduğunu ayırır;
 * kayıtlı eşleme değiştirilmez, yalnız aynı hat iki eşlemeyle ölçülür.
 *
 * SÜRE: kayıtta saat damgası YOK; ölçüm nokta aralığı + segment (1/8 … 8/8)
 * olarak raporlanır. Uydurma saniye yazılmaz.
 *
 * Opt-in (gerçek kayıt okur):
 *   VOTEX_LIVE_VOID_AUDIT=1 npx vitest run scripts/liveVoidProbe.test.js
 * Çıktı: reports/canli-bosluk/latest.md
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { pointsFromRecordingBase64 } from "../ui/live/liveStream.js";
import {
  analyzeLiveCells,
  LIVE_ANALYSIS_SENSITIVITY,
} from "../ui/live/liveAnalysis.js";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import {
  clusterSeeds,
  computeGridStats,
  robustGridStats,
  VOID_MIN_CELLS,
  VOID_MIN_SPAN_M,
} from "../ui/hybrid/structureTiers.js";
import { LOW_FIELD_K } from "../ui/hybrid/lowField.js";
import {
  collectLegacyRows,
  createBtJsonAssembler,
  legacyPositionEvidence,
  legacyRowMagnitude,
} from "../ui/device/btStream.js";
import { applyFieldRoles } from "../ui/device/fieldRoles.js";
import { calculateSensitivityParameters } from "../ui/hybrid/sensitivity.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPORT_PATH = path.join(root, "reports", "canli-bosluk", "latest.md");
const SEGMENTS = 8;
const RUN = process.env.VOTEX_LIVE_VOID_AUDIT === "1";

/**
 * Operatörün KAYITLI alan eşlemesi (uygulamanın gördüğü hâl).
 *
 * Profil listesinde ilk `ble:` anahtarı rol taşımıyor olabilir (`ble:PROTON`
 * taşır) — bu yüzden anahtar ROL deposundan seçilir; roller yoksa ölçüm
 * yapılmaz ("uydurma eşleme" yok).
 */
export function savedRoles(appData = process.env.APPDATA || "") {
  try {
    const file = path.join(appData, "Votex", "settings.json");
    if (!fs.existsSync(file)) return null;
    const settings = JSON.parse(fs.readFileSync(file, "utf8"));
    const roles = settings.deviceFieldRoles || {};
    const profiles = settings.deviceProfiles || {};
    const key = Object.keys(roles)[0] || null;
    if (!key || !roles[key] || typeof roles[key] !== "object") return null;
    return {
      key,
      fieldRoles: roles[key],
      unit: String(profiles[key]?.unit || "cm"),
    };
  } catch {
    return null;
  }
}

/** `bz` kanalı #6 kontrol eşlemesi (kayıtlı eşleme DEĞİŞTİRİLMEZ). */
export function correctedRoles(roles) {
  if (!roles?.fieldRoles) return null;
  const { value, ...rest } = roles.fieldRoles;
  return { ...roles, fieldRoles: { ...rest, bz: "#6" } };
}

export function recordingFiles(dir, limit = 4) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith(".bin"))
    .map((name) => path.join(dir, name))
    .filter((file) => fs.statSync(file).size > 0)
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
    .slice(0, limit);
}

const r2 = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? "—" : Number(Number(v).toFixed(2)));

/**
 * Düşük kümeler: üretim tohumlaması (`clusterSeeds`) + üretim kapısı
 * (`VOID_MIN_CELLS` · `VOID_MIN_SPAN_M`). Küme ölçüleri normalize yayılımdan
 * metraj çerçevesiyle metreye çevrilir (motorun yaptığı çevrim).
 */
export function lowRegion(grid, seedZ) {
  const cells = grid.cells || [];
  const stats = computeGridStats(cells);
  const robust = robustGridStats(cells);
  const clusters = clusterSeeds(cells, stats, seedZ, grid.gridRes, robust, LOW_FIELD_K)
    .filter((c) => c.sign < 0)
    .map((c) => {
      const spanXm = (c.maxX - c.minX) * grid.frame.widthM;
      const spanYm = (c.maxY - c.minY) * grid.frame.lengthM;
      return {
        area: c.area,
        spanXm,
        spanYm,
        peakZ: c.peakZ,
        gate: Math.max(spanXm, spanYm) >= VOID_MIN_SPAN_M && c.area >= VOID_MIN_CELLS,
      };
    })
    .sort((a, b) => b.area - a.area);
  const lowCells = clusters.reduce((sum, c) => sum + c.area, 0);
  return {
    cells: cells.length,
    gridRes: grid.gridRes,
    threshold: Number.isFinite(robust.sigma) && robust.sigma > 0 ? robust.center - LOW_FIELD_K * robust.sigma : null,
    median: robust.center,
    sigma: robust.sigma,
    lowCells,
    clusters,
  };
}

function analyze(points) {
  const grid = buildDataGrid({ points, frame: null });
  const analysis = analyzeLiveCells({
    cells: grid.cells,
    frame: grid.frame,
    gridRes: grid.gridRes,
    origin: grid.stats?.origin || null,
  });
  const voids = (analysis.detections || []).filter((d) => d.type === "void");
  return { grid, analysis, voids };
}

function decode(file, roles) {
  const base64 = fs.readFileSync(file).toString("base64");
  return pointsFromRecordingBase64(base64, roles ? { fieldRoles: roles.fieldRoles, unit: roles.unit } : {});
}

/** Tek eşlemeyle ölçüm: tüm noktalar + 8 segment. */
function measureMapping(file, roles, withSegments) {
  const decoded = decode(file, roles);
  const points = decoded.points || [];
  if (!points.length) {
    return { skipped: decoded.positionNote || "nokta yok" };
  }
  const seed = calculateSensitivityParameters(LIVE_ANALYSIS_SENSITIVITY).seedZ;
  const full = analyze(points);
  const low = lowRegion(full.grid, seed);
  const segments = [];
  if (withSegments) {
    const per = Math.max(1, Math.ceil(points.length / SEGMENTS));
    for (let i = 0; i < SEGMENTS; i += 1) {
      const slice = points.slice(i * per, (i + 1) * per);
      if (slice.length < 4) continue;
      const run = analyze(slice);
      const region = lowRegion(run.grid, seed);
      segments.push({
        index: i + 1,
        rows: `${i * per}–${Math.min(points.length, (i + 1) * per) - 1}`,
        points: slice.length,
        cells: region.cells,
        gridRes: region.gridRes,
        threshold: region.threshold,
        lowCells: region.lowCells,
        biggest: region.clusters[0] || null,
        voids: run.voids.length,
      });
    }
  }
  const square = low.clusters.some(
    (c) => c.area >= 9 && c.spanXm >= VOID_MIN_SPAN_M && c.spanYm >= VOID_MIN_SPAN_M,
  );
  const segSquare = segments.filter(
    (s) => s.biggest && s.biggest.area >= 9
      && s.biggest.spanXm >= VOID_MIN_SPAN_M && s.biggest.spanYm >= VOID_MIN_SPAN_M,
  );
  return {
    points: points.length,
    cells: low.cells,
    gridRes: low.gridRes,
    threshold: low.threshold,
    median: low.median,
    sigma: low.sigma,
    lowCells: low.lowCells,
    clusters: low.clusters,
    claims: low.clusters.filter((c) => c.gate).length,
    voids: full.voids.length,
    square,
    segments,
    segSquare: segSquare.length,
  };
}

/**
 * SİNYAL düzeyi ölçüm — yalnız konum kapısı veri vermediğinde.
 *
 * Konum reddedilirse ızgara kurulamaz (boşluk "hücre"sidir); bu bölüm aynı
 * kaydın |B| serisinde ARDIŞIK düşük okumaları ölçer. MEKÂNSAL bir iddia
 * DEĞİLDİR: "3×3 hücre" kanıtı sayılmaz, yalnız sinyalin kendi sürekliliğini
 * gösterir.
 */
function signalProbe(file, roles) {
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createBtJsonAssembler();
  assembler.pushBase64(base64);
  const { columns, rows } = collectLegacyRows(assembler.values());
  const mapped = roles ? applyFieldRoles(columns, roles.fieldRoles) : null;
  const shown = mapped?.ok ? mapped.columns : columns;
  const { cols } = legacyPositionEvidence(shown, rows, { unit: roles?.unit || "" });
  if (!cols) return { skipped: "|B| kolonları çözülemedi" };
  const mags = [];
  for (const row of rows) {
    const m = legacyRowMagnitude(row, cols);
    if (Number.isFinite(m)) mags.push(m);
  }
  if (!mags.length) return { skipped: "|B| değeri okunamadı" };
  const robust = robustGridStats(mags.map((magnetic) => ({ magnetic })));
  const threshold = Number.isFinite(robust.sigma) && robust.sigma > 0
    ? robust.center - LOW_FIELD_K * robust.sigma
    : null;
  const isLow = (m) => threshold !== null && m <= threshold;
  const runs = [];
  let start = -1;
  for (let i = 0; i < mags.length; i += 1) {
    if (isLow(mags[i])) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      runs.push({ from: start, to: i - 1, length: i - start });
      start = -1;
    }
  }
  if (start >= 0) runs.push({ from: start, to: mags.length - 1, length: mags.length - start });
  runs.sort((a, b) => b.length - a.length);
  const per = Math.max(1, Math.ceil(mags.length / SEGMENTS));
  const segments = [];
  for (let i = 0; i < SEGMENTS; i += 1) {
    const slice = mags.slice(i * per, (i + 1) * per);
    if (!slice.length) continue;
    let low = 0;
    let best = 0;
    let run = 0;
    for (const m of slice) {
      if (isLow(m)) { low += 1; run += 1; if (run > best) best = run; } else run = 0;
    }
    segments.push({ index: i + 1, rows: `${i * per}–${Math.min(mags.length, (i + 1) * per) - 1}`, samples: slice.length, low, share: low / slice.length, longest: best });
  }
  return {
    rows: rows.length,
    samples: mags.length,
    median: robust.center,
    sigma: robust.sigma,
    threshold,
    lowCount: mags.filter(isLow).length,
    runs: runs.length,
    longest: runs[0] || null,
    segments,
  };
}

describe("canlı boşluk ölçümü (gerçek kayıt)", () => {
  it("kayıtlarda düşük bölge/küme/süre tablosu", () => {
    if (!RUN) {
      expect(true).toBe(true);
      return;
    }
    const dir = path.join(process.env.APPDATA || "", "Votex", "recordings");
    const files = recordingFiles(dir, 4);
    const saved = savedRoles();
    const fixed = correctedRoles(saved);
    const lines = [];
    lines.push("# CANLI boşluk ölçümü — düşük tohum (medyan − 1,75σ) geçen bitişik hücreler");
    lines.push("");
    lines.push(`Tarih: ${new Date().toISOString()} · kayıt klasörü: \`${dir}\``);
    lines.push(`Eşleme: ${saved ? `\`${saved.key}\` → ${JSON.stringify(saved.fieldRoles)} (birim ${saved.unit})` : "YOK — ölçüm yapılamaz"}`);
    lines.push(`Kontrol: \`bz\` → #6, \`value\` çıkarıldı (kayıtlı eşleme DEĞİŞTİRİLMEDİ)`);
    lines.push(`Kapılar: en az ${VOID_MIN_CELLS} hücre · en uzun açıklık ≥ ${VOID_MIN_SPAN_M} m · tohum LOW_FIELD_K = ${LOW_FIELD_K}σ`);
    lines.push("");
    if (!files.length || !saved) {
      lines.push(`**Ölçülemedi:** ${files.length ? "kayıtlı alan eşlemesi yok" : "kayıt dosyası yok"}.`);
      fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
      fs.writeFileSync(REPORT_PATH, lines.join("\n") + "\n");
      for (const line of lines) console.log(line);
      return;
    }
    const results = files.map((file) => ({
      file: path.basename(file),
      live: measureMapping(file, saved, true),
      ctrl: measureMapping(file, fixed, false),
    }));

    lines.push("## 1) Kayıt başına (tüm noktalar tek ızgarada)");
    lines.push("");
    lines.push("| kayıt | eşleme | nokta | hücre | ızgara | eşik (nT) | düşük hücre | düşük küme | en büyük küme (hücre · m × m) | kapıyı geçen | BOŞLUK (3B) |");
    lines.push("|---|---|---|---|---|---|---|---|---|---|---|");
    for (const r of results) {
      for (const [label, m] of [["kayıtlı", r.live], ["bz→#6", r.ctrl]]) {
        if (m.skipped) {
          lines.push(`| ${r.file} | ${label} | — | — | — | — | — | — | — | — | ölçülemedi: ${m.skipped} |`);
          continue;
        }
        const big = m.clusters[0];
        lines.push(`| ${r.file} | ${label} | ${m.points} | ${m.cells} | ${m.gridRes}² | ${r2(m.threshold)} | ${m.lowCells} | ${m.clusters.length} | ${big ? `${big.area} · ${r2(big.spanXm)} × ${r2(big.spanYm)}` : "yok"} | ${m.claims} | ${m.voids} |`);
      }
    }
    lines.push("");
    lines.push("## 1b) Sinyal düzeyi — konum reddedildiğinde |B| serisinde ARDIŞIK düşük okumalar (mekânsal değil)");
    lines.push("");
    lines.push("| kayıt | satır | okuma | medyan | σ | eşik (nT) | düşük okuma | oran | düşük blok | en uzun blok (okuma · aralık) |");
    lines.push("|---|---|---|---|---|---|---|---|---|---|");
    for (const r of results) {
      const s = signalProbe(path.join(dir, r.file), saved);
      r.signal = s;
      if (s.skipped) {
        lines.push(`| ${r.file} | — | — | — | — | — | — | — | — | ${s.skipped} |`);
        continue;
      }
      const share = s.samples ? s.lowCount / s.samples : 0;
      lines.push(`| ${r.file} | ${s.rows} | ${s.samples} | ${r2(s.median)} | ${r2(s.sigma)} | ${r2(s.threshold)} | ${s.lowCount} | %${r2(share * 100)} | ${s.runs} | ${s.longest ? `${s.longest.length} · ${s.longest.from}–${s.longest.to}` : "yok"} |`);
    }
    lines.push("");
    lines.push("### Sinyal — segment başına (8 eşit okuma dilimi)");
    lines.push("");
    lines.push("| kayıt | segment | satır | okuma | düşük okuma | oran | en uzun blok |");
    lines.push("|---|---|---|---|---|---|---|");
    for (const r of results) {
      if (!r.signal || r.signal.skipped) continue;
      for (const s of r.signal.segments) {
        lines.push(`| ${r.file} | ${s.index}/8 | ${s.rows} | ${s.samples} | ${s.low} | %${r2(s.share * 100)} | ${s.longest} |`);
      }
    }
    lines.push("");
    lines.push("## 2) Segment başına — kayıtlı eşleme (kayıt 8 eşit nokta dilimine bölündü; \"süre\" nokta aralığıdır)");
    lines.push("");
    for (const r of results) {
      if (r.live.skipped) continue;
      lines.push(`### ${r.file}`);
      lines.push("");
      lines.push("| segment | nokta aralığı | nokta | hücre | eşik (nT) | düşük hücre | en büyük küme (hücre · m × m) | kapı | BOŞLUK |");
      lines.push("|---|---|---|---|---|---|---|---|---|");
      for (const s of r.live.segments) {
        const b = s.biggest;
        lines.push(`| ${s.index}/8 | ${s.rows} | ${s.points} | ${s.cells} | ${r2(s.threshold)} | ${s.lowCells} | ${b ? `${b.area} · ${r2(b.spanXm)} × ${r2(b.spanYm)}` : "yok"} | ${b && b.gate ? "geçti" : "geçmedi"} | ${s.voids} |`);
      }
      lines.push("");
    }
    lines.push("## 3) Hüküm (ölçülen satırlardan)");
    lines.push("");
    for (const r of results) {
      if (r.live.skipped) continue;
      const big = r.live.clusters[0];
      lines.push(`- **${r.file}** (kayıtlı): en büyük düşük küme ${big ? `${big.area} hücre (${r2(big.spanXm)} × ${r2(big.spanYm)} m)` : "yok"} · 3×3 (≥9 hücre, iki eksen ≥ ${VOID_MIN_SPAN_M} m): ${r.live.square ? "VAR" : "YOK"} · segmentlerde 3×3: ${r.live.segSquare}/${r.live.segments.length} · üretim boşluk tespiti: ${r.live.voids}`);
      if (!r.ctrl.skipped) {
        const cbig = r.ctrl.clusters[0];
        lines.push(`  - bz→#6 kontrolü: en büyük küme ${cbig ? `${cbig.area} hücre (${r2(cbig.spanXm)} × ${r2(cbig.spanYm)} m)` : "yok"} · 3×3: ${r.ctrl.square ? "VAR" : "YOK"} · boşluk tespiti: ${r.ctrl.voids}`);
      }
    }
    fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    fs.writeFileSync(REPORT_PATH, lines.join("\n") + "\n");
    for (const line of lines) console.log(line);
    expect(results.length).toBeGreaterThan(0);
  }, 600000);
});
