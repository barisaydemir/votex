/**
 * csvDatCompare.test.js — GERÇEK `.dat` dosyalarında CSV bulguları sinyale mi bağlı,
 * ve ham sayı yoğunluktan BAĞIMSIZ hale getirilebilir mi?
 *
 * Ölçülen sorun: aynı `Data` rastgele konumlara dağıtılınca yapı sayısı 24,6×
 * artıyordu → ham sayı örnekleme geometrisinin fonksiyonu, sinyalin değil.
 *
 * Çözüm (ölçülen): **vekil (surrogate) dağılımı**. Aynı koordinatlar korunur,
 * yalnız `Data` karıştırılır ve K kez koşulur; raporlanan metrik ham sayı değil
 * `excess = real − mean(surrogate)` ve `z = (real − mean)/sd` (`csvDensityNorm`).
 * Geometri ne olursa olsun vekil de aynı geometriden geçtiği için z, geometriden
 * bağımsız kalır.
 *
 * Varyantlar (hepsi AYNI motor, panel varsayılanları: 8 dilim · 64 ızgara · 30 m):
 *   real      : dosyanın kendi noktaları + kendi `Data`sı
 *   shuffled  : aynı koordinatlar, `Data` karışık (klasik kontrol)
 *   scatter   : aynı sınırlarda rastgele X/Z, `Data` gerçek
 *   permuted  : koordinat satırları karışık
 *
 * Kullanım (opt-in; gerçek dosya okur):
 *   VOTEX_DAT_AUDIT=1 VOTEX_DAT_FILES="C:\\...\\den.dat,C:\\...\\em3dik.dat" \
 *     npx vitest run scripts/csvDatCompare.test.js
 *
 * Çıktı: `reports/csv-vs-canli/dat-kontrolleri.md`
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { analyzeDepthSlices } from "../ui/viewer/csvAnalysis.js";
import { seededShuffle, surrogateExcess, zText } from "../ui/viewer/csvDensityNorm.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPORT_PATH = path.join(root, "reports", "csv-vs-canli", "dat-kontrolleri.md");

/** Panel varsayılanları (CSV sekmesi). */
export const DAT_OPTS = Object.freeze({ sliceCount: 8, gridRes: 64, poolSizeM: 30 });

/** Vekil koşum sayısı (K): sd için asgari 3, gürültüyü azaltmak için 5. */
export const DAT_SURROGATES = 5;

/** `"X"\t"Y"\t"Z"\t"Data"` başlıklı TSV'yi noktalara çevirir. */
export function parseDat(text) {
  const lines = String(text ?? "").split(/\r?\n/);
  const points = [];
  let skipped = 0;
  for (const line of lines) {
    const raw = line.trim();
    if (!raw) continue;
    const cells = raw.split(/\t|;|,/).map((c) => c.replace(/^"|"$/g, "").trim());
    if (cells.length < 4) continue;
    const nums = cells.slice(0, 4).map((c) => Number(c.replace(",", ".")));
    if (!nums.every((v) => Number.isFinite(v))) {
      skipped += 1; // başlık satırı ya da bozuk satır
      continue;
    }
    const [x, y, z, magnetic] = nums;
    points.push({ x, y, z, magnetic });
  }
  return { points, skipped };
}

const bounds = (points) => {
  let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
  let zMin = Infinity, zMax = -Infinity;
  for (const p of points) {
    xMin = Math.min(xMin, p.x); xMax = Math.max(xMax, p.x);
    yMin = Math.min(yMin, p.y); yMax = Math.max(yMax, p.y);
    zMin = Math.min(zMin, p.z); zMax = Math.max(zMax, p.z);
  }
  return { xMin, xMax, yMin, yMax, zMin, zMax };
};

/** Aynı sınırlarda rastgele X/Z (Y=derinlik korunur → dilimler karşılaştırılabilir). */
export function scatterPoints(points, seed = 20261029) {
  const b = bounds(points);
  let state = seed >>> 0;
  const rnd = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  return points.map((p) => ({
    x: b.xMin + rnd() * (b.xMax - b.xMin || 1),
    y: p.y,
    z: b.zMin + rnd() * (b.zMax - b.zMin || 1),
    magnetic: p.magnetic,
  }));
}

/** Koordinat satırlarını karıştır (marj dağılımı korunur, eşleşme bozulur). */
export function permutedPoints(points, seed = 20261029) {
  const xs = seededShuffle(points.map((p) => p.x), seed);
  const ys = seededShuffle(points.map((p) => p.y), seed + 1);
  const zs = seededShuffle(points.map((p) => p.z), seed + 2);
  return points.map((p, i) => ({ x: xs[i], y: ys[i], z: zs[i], magnetic: p.magnetic }));
}

const totalsOf = (run) => ({
  chambers: run?.totals?.chambers || 0,
  tunnels: run?.totals?.tunnels || 0,
  metals: run?.totals?.metals || 0,
});

const runOn = (points) => totalsOf(analyzeDepthSlices(points, DAT_OPTS));

/**
 * Bir varyantın VEKİL serisini kurar: koordinatlar aynı, `Data` K kez karıştırılır.
 * Dönen: çağrıya hazır toplamlar (aşım hesabı `csvDensityNorm`ta).
 */
export function surrogatesFor(points, count = DAT_SURROGATES) {
  const values = points.map((p) => p.magnetic);
  const out = [];
  for (let k = 0; k < count; k += 1) {
    const shuffled = seededShuffle(values, 101 + k);
    out.push(runOn(points.map((p, i) => ({ ...p, magnetic: shuffled[i] }))));
  }
  return out;
}

/** Tek dosyada dört varyantı + her varyantın vekil z-skorunu ölçer. */
export function compareDat(file, opts = DAT_OPTS) {
  void opts; // parametreler modül sabitinden gelir (tek kural)
  const { points } = parseDat(fs.readFileSync(file, "utf8"));
  if (points.length < 10) return { file: path.basename(file), skipped: "nokta yok" };
  const realPoints = points;
  const shuffledValues = seededShuffle(points.map((p) => p.magnetic), 7);
  const shuffledPoints = points.map((p, i) => ({ ...p, magnetic: shuffledValues[i] }));
  const scatterList = scatterPoints(points);
  const permutedList = permutedPoints(points);

  const real = runOn(realPoints);
  const shuffled = runOn(shuffledPoints);
  const scatter = runOn(scatterList);
  const permuted = runOn(permutedList);

  const mags = points.map((p) => p.magnetic);
  const mean = mags.reduce((s, v) => s + v, 0) / mags.length;
  const sd = Math.sqrt(mags.reduce((s, v) => s + (v - mean) ** 2, 0) / mags.length);
  return {
    file: path.basename(file),
    points: points.length,
    magCv: mean !== 0 ? sd / Math.abs(mean) : 0,
    real,
    shuffled,
    scatter,
    permuted,
    // Ham sayı geometriye duyarlı; z duyarsız olmalı.
    realNorm: surrogateExcess(real, surrogatesFor(realPoints)),
    scatterNorm: surrogateExcess(scatter, surrogatesFor(scatterList)),
    permutedNorm: surrogateExcess(permuted, surrogatesFor(permutedList)),
  };
}

const sumOf = (t) => t.chambers + t.tunnels + t.metals;

/** Rapor metni (sayılardan; uydurma cümle yok). */
export function buildDatReport(results) {
  const fmt = (t) => `${t.chambers}/${t.tunnels}/${t.metals}`;
  const lines = [];
  lines.push("# Gerçek .dat dosyaları — CSV bulguları sinyale mi geometriye mi bağlı?");
  lines.push("");
  lines.push(`Tarih: ${new Date().toISOString().slice(0, 19).replace("T", " ")}`);
  lines.push("");
  lines.push("## Düzen");
  lines.push("");
  lines.push("Motor üretimdeki aynı: `analyzeDepthSlices` (8 dilim · 64 ızgara · 30 m havuz).");
  lines.push("Varyantlar: `real` (dosyanın kendisi) · `shuffled` (aynı koordinat, `Data` karışık) ·");
  lines.push("`scatter` (aynı sınırlarda rastgele X/Z, `Data` gerçek) · `permuted` (koordinat satırları karışık).");
  lines.push("");
  lines.push("## Ham sayı (geometriye duyarlı)");
  lines.push("");
  lines.push("| dosya | nokta | Data CV | real (o/t/m) | shuffled | scatter | permuted |");
  lines.push("|---|---|---|---|---|---|---|");
  for (const r of results) {
    if (r.skipped) {
      lines.push(`| ${r.file} | — | — | — | — | — | — (${r.skipped}) |`);
      continue;
    }
    lines.push(
      `| ${r.file} | ${r.points} | ${(r.magCv * 100).toFixed(1)}% | ${fmt(r.real)} | ${fmt(r.shuffled)}` +
        ` | ${fmt(r.scatter)} | ${fmt(r.permuted)} |`,
    );
  }
  lines.push("");
  lines.push("## Vekil normalizasyonu (aynı koordinat, `Data` karıştırılmış; 5 koşum)");
  lines.push("");
  lines.push("Metrik: `excess = real − ortalama(vekil)` ve `z = (real − ortalama)/sapma`.");
  lines.push("");
  lines.push("| dosya | real | vekil ort. | fazla | real z | scatter z | permuted z |");
  lines.push("|---|---|---|---|---|---|---|");
  for (const r of results) {
    if (r.skipped) {
      lines.push(`| ${r.file} | — | — | — | — | — | — |`);
      continue;
    }
    lines.push(
      `| ${r.file} | ${r.realNorm.total.real} | ${r.realNorm.total.mean.toFixed(1)} |` +
        ` ${r.realNorm.total.excess.toFixed(1)} | **${zText(r.realNorm.total.z)}** |` +
        ` ${zText(r.scatterNorm.total.z)} | ${zText(r.permutedNorm.total.z)} |`,
    );
  }
  lines.push("");
  lines.push("## Karar (sayılardan)");
  lines.push("");
  const measured = results.filter((r) => !r.skipped);
  const rawTotal = (key) => measured.reduce((s, r) => s + sumOf(r[key]), 0);
  const realTotal = rawTotal("real");
  const shuffledTotal = rawTotal("shuffled");
  const scatterTotal = rawTotal("scatter");
  const permutedTotal = rawTotal("permuted");
  const realZ = measured.map((r) => r.realNorm.total.z).filter((z) => Number.isFinite(z));
  const scatterZ = measured.map((r) => r.scatterNorm.total.z).filter((z) => Number.isFinite(z));
  const meanOf = (list) => (list.length ? list.reduce((s, v) => s + v, 0) / list.length : null);
  const realZMean = meanOf(realZ);
  const scatterZMean = meanOf(scatterZ);
  lines.push(
    `- ham: real **${realTotal}** · shuffled **${shuffledTotal}** · scatter **${scatterTotal}** · permuted **${permutedTotal}**`,
  );
  lines.push(
    `- vekil z ortalaması: real **${realZMean === null ? "—" : realZMean.toFixed(1)}** ·`,
  );
  lines.push("");
  if (realZMean !== null && scatterZMean !== null) {
    lines.push(
      `- aynı metrikle rastgele konum: **${scatterZMean.toFixed(1)}** (geometri artefaktı varsa 0'a yakın kalmalı)`,
    );
    lines.push("");
    if (realZMean >= 3) {
      lines.push(
        `**Sinyal VARLIĞI karşılaştırılabilir:** gerçek veri kendi vekilinin ortalamada **${realZMean.toFixed(1)}** sapma`+
          " üstünde — yani bu dosyalarda `Data`nın uzamsal yapısı şansın ötesinde. `z`, dosyalar arasında"+
          " karşılaştırılabilir bir **sinyal ölçüsü**dür.",
      );
    } else {
      lines.push(
        "**Sinyal ayrışmadı:** gerçek veri kendi vekilinden <3 sapma uzakta — bu dosyalarda 'fazla yapı' iddiası kanıtsız.",
      );
    }
    if (scatterZMean !== null && scatterZMean >= 3) {
      lines.push(
        `**Ama yapı SAYISI hâlâ geometriye bağlı:** rastgele konumda da z **${scatterZMean.toFixed(1)}**`+
          ` ve ham sayı ${scatterTotal} (gerçek ${realTotal}) — sayı, alanın parçalanma derecesini ölçüyor.`+
          " Ham sayı dosyalar arasında KARŞILAŞTIRILAMAZ; `z` yalnız 'sinyal var mı' sorusunu cevaplar, 'kaç yapı var'ı değil.",
      );
    } else if (scatterZMean !== null) {
      lines.push(
        `**Sayı da geometriden bağımsız:** rastgele konumda z **${scatterZMean.toFixed(1)}** (<3) — ham sayı da karşılaştırılabilir hale geldi.`,
      );
    }
  } else {
    lines.push("Vekil z'si ölçülemedi (vekil koşum yetersiz) — karşılaştırma yapılmadı.");
  }
  lines.push("");
  lines.push("## Sınır");
  lines.push("");
  lines.push("- Etiket (yer gerçeği) yok: `z` DOĞRULUK değil, \"sinyale mi geometriye mi bağlı\" ölçüsüdür.");
  lines.push("- Vekil sayısı 5; sd bu örnekle gürültülüdür. `z` tek başına kalite iddiası değildir.");
  lines.push("- `scatter`/`permuted` gerçek taramayı taklit etmez; amaç sinyal-geometri ayrımıdır.");
  return `${lines.join("\n")}\n`;
}

const enabled = process.env.VOTEX_DAT_AUDIT === "1";

describe.skipIf(!enabled)("gerçek .dat dosyaları — CSV kontrol varyantları", () => {
  it("dört varyantı ve vekil z-skorunu ölçer, raporu yazar", () => {
    const files = String(process.env.VOTEX_DAT_FILES || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .filter((f) => fs.existsSync(f));
    const results = files.map((file) => compareDat(file));
    fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    const report = buildDatReport(results);
    fs.writeFileSync(REPORT_PATH, report, "utf8");
    // eslint-disable-next-line no-console
    console.log(report);
    expect(fs.existsSync(REPORT_PATH)).toBe(true);
    expect(results.length).toBe(files.length);
  });
});
