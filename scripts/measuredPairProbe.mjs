#!/usr/bin/env node
/**
 * measuredPairProbe.mjs — "kapı measured dedi" ≠ "kanal konum".
 *
 * `positionGateScan` 2 244 çiftin 7'sinde `measured` buldu (eşlenmemiş). Bu betik
 * o çiftleri AYRI bir ölçümle sınar: hüküm gerçekten iki KONUM kanalından mı
 * doğuyor, yoksa tek bir kanalın yapısı + rastgele bir eşten mi?
 *
 * Kullanılan ayırt ediciler (her biri tek başına yeterli değil, birlikte karar):
 *  1) TEKRAR: aynı çift kaç ayrı oturumda `measured`? Gerçek bir konum çifti
 *     cihazın her kaydında aynı yerdedir; tesadüfi geçiş tek oturumda kalır.
 *  2) YAPI: gerçek yürüyüşte adım boyu DAR dağılır (sabit hız, ara sıra durma),
 *     dönüşler seyrektir; gürültüde adım dağılımı geniş, dönüş sıktır.
 *     Referans: `walkControl` (bilinen düz yürüyüş) ve `noiseControl`.
 *  3) SIRA: satır sırası karıştırılınca hüküm kaybolmalı (yürüyüş sıraya bağlıdır).
 *  4) EŞTEN BAĞIMSIZLIK: partner kanal yerine aynı ölçekte GÜRÜLTÜ konunca hüküm
 *     hâlâ `measured` ise, kararı partner değil tek kanal veriyor → koordinat değil.
 *
 * Karar TEK yerde: `decideMappingCandidate`. Eşikler SEÇİLMİŞTİR (kontrollere
 * göre), ölçümle kalibre edilmiş değildir — raporda böyle yazılır.
 *
 * Birim: kayıtta birim alanı yok → üretim varsayılanı cm; kapıya metre girer.
 *
 * Kullanım:
 *   node scripts/measuredPairProbe.mjs [--dir <klasör>]
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { collectLegacyRows, createBtJsonAssembler } from "../ui/device/btStream.js";
import { positionPairEvidence } from "../ui/device/positionSource.js";
import { writeSectionsReport } from "./reportBlocks.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};

/** Kayıtta birim alanı yok → üretim varsayılanı santimetre. */
export const UNIT_DIVISOR = 100;

/** Eşleme önerisi için gereken asgari oturum sayısı (SEÇİLMİŞ eşik). */
export const MIN_SESSIONS = 2;

/** Bilinen-yürüyüş kontrolü için adım boyu dağılımı sınırı (SEÇİLMİŞ eşik). */
export const MAX_STEP_CV = 1.5;

/** Bilinen-yürüyüş kontrolü için düz koşu payı (SEÇİLMİŞ eşik). */
export const MIN_STRAIGHTNESS = 0.5;

/** Deterministik PRNG (aynı girdi → aynı karıştırma; ölçüm tekrarlanabilir). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Satır sırasını deterministik karıştır (değerler aynı, sıra bozulur). */
export function shuffled(values, rand) {
  const out = [...values];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const median = (list) => {
  if (!list.length) return NaN;
  const s = [...list].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/**
 * YÜRÜYÜŞ YAPISI — adım dağılımı ve dönüşler.
 *
 * Gerçek taşıma: adım boyu dar (sabit hız, duraklar), yön uzun süre korunur.
 * Gürültü: adım boyu geniş, yön her örnekte değişir.
 *
 * `straightness` = aynı yönde (±25°) giden en uzun koşunun adım sayısına oranı;
 * `reversalsPer100` = 150°'den büyük dönüş sayısı (geri dönüş).
 *
 * @param {{xs:number[], ys:number[]}} pair — metre
 */
export function pairStructure(pair) {
  const xs = Array.isArray(pair?.xs) ? pair.xs.filter((v) => Number.isFinite(v)) : [];
  const ys = Array.isArray(pair?.ys) ? pair.ys.filter((v) => Number.isFinite(v)) : [];
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  const steps = [];
  for (let i = 1; i < n; i += 1) {
    const dx = xs[i] - xs[i - 1];
    const dy = ys[i] - ys[i - 1];
    steps.push({ len: Math.hypot(dx, dy), ang: Math.atan2(dy, dx) });
  }
  const lens = steps.map((s) => s.len).filter((v) => v > 0);
  const med = median(lens);
  const mean = lens.length ? lens.reduce((a, b) => a + b, 0) / lens.length : 0;
  const sd = lens.length
    ? Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length)
    : 0;
  const cut = med * 2;
  const p90 = (() => {
    if (!lens.length) return 0;
    const s = [...lens].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.floor(s.length * 0.9))];
  })();
  const norm = (a) => {
    let v = a;
    while (v > Math.PI) v -= 2 * Math.PI;
    while (v < -Math.PI) v += 2 * Math.PI;
    return v;
  };
  let best = 0;
  let run = 1;
  let reversals = 0;
  for (let i = 1; i < steps.length; i += 1) {
    if (steps[i].len <= 0) continue;
    const turn = Math.abs(norm(steps[i].ang - steps[i - 1].ang));
    if (turn <= (25 * Math.PI) / 180) run += 1;
    else run = 1;
    if (turn >= (150 * Math.PI) / 180) reversals += 1;
    best = Math.max(best, run);
  }
  return {
    samples: n,
    stepMedian: med,
    stepP90: p90,
    stepCV: mean > 1e-9 ? sd / mean : null,
    stepSpread: med > 1e-9 ? p90 / med : null,
    outlierShare: lens.length ? lens.filter((v) => v > cut).length / lens.length : null,
    straightness: steps.length ? best / steps.length : 0,
    reversalsPer100: steps.length ? (reversals / steps.length) * 100 : 0,
  };
}

/** Bilinen düz yürüyüş (pozitif kontrol): sabit hız + hafif eğri + küçük gürültü. */
export function walkControl(n = 600, seed = 7) {
  const rand = mulberry32(seed);
  const xs = [];
  const ys = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < n; i += 1) {
    const drift = 0.02; // 2 cm/adım
    x += drift * Math.cos(i / 200);
    y += drift * Math.sin(i / 200);
    xs.push(x + (rand() - 0.5) * 0.002);
    ys.push(y + (rand() - 0.5) * 0.002);
  }
  return { xs, ys };
}

/** Bilinen gürültü (negatif kontrol): iki bağımsız, 1,5 m açıklıklı seri. */
export function noiseControl(n = 600, seed = 11) {
  const rand = mulberry32(seed);
  const xs = [];
  const ys = [];
  for (let i = 0; i < n; i += 1) {
    xs.push((rand() - 0.5) * 1.5);
    ys.push((rand() - 0.5) * 1.5);
  }
  return { xs, ys };
}

/**
 * EŞLEME ÖNERİSİ KARARI — tek yer.
 *
 * Dört ayırt edici birden geçmedikçe "öneri" YOKTUR. Geçen bir çift olsa bile
 * bu "konum ölçüldü" demek değildir: eşleme operatör kararıdır, öneri yalnız
 * "bu çift diğerlerinden ayrışıyor" demektir.
 *
 * @param {{realKind:string, sessions:number, shuffledKind:string,
 *   noisePartnerKind:string, structure:object|null}} r
 */
export function decideMappingCandidate(r = {}) {
  const reasons = [];
  const s = r.structure || null;
  if (r.realKind !== "measured") reasons.push(`gerçek veride measured değil (${r.realKind || "—"})`);
  if (!(Number(r.sessions) >= MIN_SESSIONS)) {
    reasons.push(`aynı çift ${r.sessions ?? 0} oturumda measured (≥${MIN_SESSIONS} gerekir)`);
  }
  if (r.shuffledKind === "measured") {
    reasons.push("satır sırası karıştırılınca da measured — hüküm yürüyüş sırasına bağlı değil");
  }
  if (r.noisePartnerKind === "measured") {
    reasons.push("partner yerine gürültü konunca da measured — karar tek kanaldan geliyor");
  }
  if (!s) reasons.push("yapı ölçülemedi (örnek yok)");
  else {
    if (!(s.stepCV <= MAX_STEP_CV)) {
      reasons.push(`adım boyu dağılımı geniş (CV ${s.stepCV?.toFixed(2)} > ${MAX_STEP_CV})`);
    }
    if (!(s.straightness >= MIN_STRAIGHTNESS)) {
      reasons.push(`düz koşu payı düşük (${s.straightness?.toFixed(2)} < ${MIN_STRAIGHTNESS})`);
    }
  }
  return { candidate: reasons.length === 0, reasons };
}

/* ── Veri ───────────────────────────────────────────────────────────── */

function readPairs(file) {
  const base64 = fs.readFileSync(file).toString("base64");
  const assembler = createBtJsonAssembler();
  assembler.pushBase64(base64);
  const { rows } = collectLegacyRows(assembler.values());
  const width = rows.length ? Math.max(...rows.map((r) => (Array.isArray(r) ? r.length : 0))) : 0;
  const cols = Array.from({ length: width }, (_, i) =>
    rows.map((r) => {
      const v = Number(r?.[i]);
      return Number.isFinite(v) ? v / UNIT_DIVISOR : null;
    }),
  );
  return { rows: rows.length, width, cols };
}

const pairOf = (cols, i, j) => ({ xs: cols[i], ys: cols[j] });

/** Aday çiftler (0 tabanlı) — `positionGateScan` çıktısındaki 7 çift. */
export const CANDIDATES = [
  { file: "cihaz-ble-20261025-111538-986.bin", i: 6, j: 7 },
  { file: "cihaz-ble-20261024-152710-967.bin", i: 0, j: 6 },
  { file: "cihaz-ble-20261024-152710-967.bin", i: 0, j: 7 },
  { file: "cihaz-ble-20261024-152710-967.bin", i: 0, j: 8 },
  { file: "cihaz-ble-20261024-152710-967.bin", i: 0, j: 11 },
  { file: "cihaz-ble-20261024-152710-967.bin", i: 6, j: 8 },
  { file: "cihaz-ble-20261024-152710-967.bin", i: 6, j: 11 },
];

/**
 * Ölçümü koştur ve raporu yaz.
 * @param {{directory?:string}} [options]
 */
export function runProbe({ directory = "" } = {}) {
  const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
  const dir = directory || arg("--dir", path.join(appData, "Votex", "recordings"));

  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".bin"))
    .map((f) => path.join(dir, f))
    .filter((f) => fs.statSync(f).size > 0);

  // 1) TEKRAR — aynı çift kaç oturumda measured?
  const sessionCount = new Map();
  const fileCache = new Map();
  const load = (file) => {
    if (!fileCache.has(file)) fileCache.set(file, readPairs(file));
    return fileCache.get(file);
  };
  for (const file of files) {
    const { cols, width } = load(file);
    for (const c of CANDIDATES) {
      if (c.i >= width || c.j >= width) continue;
      const ev = positionPairEvidence(pairOf(cols, c.i, c.j));
      const key = `${c.i + 1}/${c.j + 1}`;
      const entry = sessionCount.get(key) || { measured: 0, kinds: {} };
      entry.kinds[ev.kind] = (entry.kinds[ev.kind] || 0) + 1;
      if (ev.kind === "measured") entry.measured += 1;
      sessionCount.set(key, entry);
    }
  }

  // 2–4) Aday başına yapı, sıra ve eşten bağımsızlık
  const walk = walkControl();
  const noisePair = noiseControl();
  const controls = {
    walk: pairStructure(walk),
    noise: pairStructure(noisePair),
  };

  const results = [];
  for (const c of CANDIDATES) {
    const file = path.join(dir, c.file);
    const { cols, width } = load(file);
    const pair = pairOf(cols, c.i, c.j);
    const real = positionPairEvidence(pair);
    const clean = {
      xs: pair.xs.filter((v) => v !== null),
      ys: pair.ys.filter((v) => v !== null),
    };
    const rand = mulberry32(101 + c.i * 17 + c.j);
    const shuffledEvidence = positionPairEvidence({
      xs: shuffled(clean.xs, rand),
      ys: shuffled(clean.ys, rand),
    });
    // Partner yerine aynı örnek sayısında gürültü (ölçeği partnerin salınımına eşit).
    const noiseRand = mulberry32(997 + c.j);
    const partnerSpan = Math.max(0.5, Math.min(3, Number(real.spanY) || 1.5));
    const noiseY = clean.ys.map(() => (noiseRand() - 0.5) * partnerSpan);
    const noiseEvidence = positionPairEvidence({ xs: clean.xs, ys: noiseY });
    const structure = pairStructure(clean);
    const key = `${c.i + 1}/${c.j + 1}`;
    const sessions = sessionCount.get(key)?.measured ?? 0;
    const decision = decideMappingCandidate({
      realKind: real.kind,
      sessions,
      shuffledKind: shuffledEvidence.kind,
      noisePartnerKind: noiseEvidence.kind,
      structure,
    });
    results.push({
      file: c.file,
      pair: key,
      realKind: real.kind,
      real,
      fabricated: { shuffled: shuffledEvidence.kind, noisePartner: noiseEvidence.kind },
      sessions,
      structure,
      decision,
      note: width < 12 ? `kanal sayısı ${width}` : "",
    });
  }

  /* ── Rapor ────────────────────────────────────────────────────────── */

  const r2 = (n) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100).replace(".", ",") : "—");
  const r3 = (n) => (Number.isFinite(n) ? String(Math.round(n * 1000) / 1000).replace(".", ",") : "—");

  const lines = [];
  lines.push("# `measured` çiftler gerçekten konum mu? — ayrı ölçüm");
  lines.push("");
  lines.push(`Tarih: ${new Date().toISOString()}`);
  lines.push(`Klasör: \`${dir}\` · aday çift: ${CANDIDATES.length} · birim: kayıtta yok → cm varsayımı (kapıya metre)`);
  lines.push("");
  lines.push("## Kontroller (referans yapı)");
  lines.push("");
  lines.push("| kontrol | adım ort (m) | adım CV | p90/medyan | düz koşu payı | dönüş/100 |");
  lines.push("|---|---|---|---|---|---|");
  for (const [name, s] of Object.entries(controls)) {
    lines.push(
      `| ${name === "walk" ? "bilinen düz yürüyüş" : "bilinen gürültü"} | ${r3(s.stepMedian)} | ${r3(s.stepCV)} | ${r2(s.stepSpread)} | ${r2(s.straightness)} | ${r2(s.reversalsPer100)} |`,
    );
  }
  lines.push("");
  lines.push(
    `Not: adım CV eşiği (${MAX_STEP_CV}) KABA bir kapıdır — bilinen gürültünün CV'si `
      + `${r3(controls.noise.stepCV)} ile bu eşiğin ALTINDA kalır. Asıl ayırt edici **düz koşu payı** `
      + `(yürüyüş ${r2(controls.walk.straightness)} · gürültü ${r2(controls.noise.straightness)}) ile `
      + "TEKRAR ve EŞ ayırt edicileridir.",
  );
  lines.push("");
  lines.push("## Aday çiftler — gerçek / karıştırılmış / gürültü-eş");
  lines.push("");
  lines.push("| kayıt | çift | gerçek | oturum | karıştırılmış | gürültü-eş | adım CV | düz koşu | dönüş/100 |");
  lines.push("|---|---|---|---|---|---|---|---|---|");
  for (const r of results) {
    lines.push(
      `| ${r.file} | #${r.pair} | ${r.realKind} | ${r.sessions} | ${r.fabricated.shuffled} | ${r.fabricated.noisePartner} | ${r3(r.structure?.stepCV)} | ${r2(r.structure?.straightness)} | ${r2(r.structure?.reversalsPer100)} |`,
    );
  }
  lines.push("");
  lines.push("## Karar (tek yer: `decideMappingCandidate`)");
  lines.push("");
  for (const r of results) {
    lines.push(
      `- **${r.pair}** (${r.file}): ${r.decision.candidate ? "EŞLEME ADAYI" : "öneri yok"} — ${r.decision.reasons.length ? r.decision.reasons.join(" · ") : "dört ayırt edici de geçti"}`,
    );
  }
  lines.push("");
  const candidates = results.filter((r) => r.decision.candidate);
  lines.push(
    `**Sonuç: ${candidates.length}/${results.length} çift eşleme adayı — `
      + `${candidates.length ? "aday var" : "EŞLEME ÖNERİSİ ÇIKMADI"}.** `
      + "Aday olsa bile bu \"konum ölçüldü\" demek değildir: eşleme operatör kararıdır ve "
      + "metre iddiası ancak bilinen mesafeli bir yürüyüşle kurulur.",
  );
  lines.push("");
  lines.push(
    "Öneri çıkması için DÖRDÜ birlikte gerekir: aynı çift ≥" + MIN_SESSIONS
      + " oturumda `measured` · satır sırası karıştırılınca hüküm düşmeli · partner yerine "
      + "gürültü konunca `measured` OLMAMALI · düz koşu payı ≥" + MIN_STRAIGHTNESS
      + " (adım CV yalnız kaba kapı, ≤" + MAX_STEP_CV + ").",
  );
  lines.push("");

  const outDir = path.join(root, "reports", "konum-kaynagi-ag");
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, "measured-cift-sinamasi.md");
  // Sonda TEK satır sonu: fazladan boş satır `git diff --check`i düşürüyordu.
writeSectionsReport({ reportPath: out, jsonPath: String(out).replace(/\.md$/, ".json"), lines: lines });;
  return { results, controls, sessionCount, out, lines };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { lines, results, sessionCount, out } = runProbe();
  console.log(lines.join("\n"));
  console.log(`\nrapor: ${out}`);
  console.log(
    `JSON: ${JSON.stringify({
      candidates: results.length,
      mappingCandidates: results.filter((r) => r.decision.candidate).map((r) => `${r.pair}@${r.file}`),
      sessions: Object.fromEntries([...sessionCount].map(([k, v]) => [k, v.measured])),
    })}`,
  );
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/konum-kaynagi-ag/measured-cift-sinamasi.md",
];
