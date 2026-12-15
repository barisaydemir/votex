#!/usr/bin/env node
/**
 * liveLockDriftProbe.mjs — "KİLİT KAYMA TELAFİSİ KİMLİK KAYBINI DÜŞÜRÜYOR MU?"
 *
 * Soru: canlı kilit `lockTarget` eski kutunun boşalmasıyla kimliği düşürüyor
 * (sıçrama sınırı aşıldı). ÜRETİMDEKİ tahmin (`lockTarget predict:true`, son iki
 * turun hızı + ±belirsizlik) kimliği koruyor mu; korurken YANLIŞ birleştirme
 * yapıyor mu?
 *
 * Ölçüm ÜRETİM zincirini koşar: kayıt → `measureLedgerIdentity(collectPasses)`
 * ile aynı analiz turlarının HAM tespit listeleri. Her turdaki her tespit bir
 * kilit tohumudur; kilit sonraki turlara TAŞINIR:
 *
 *   base  — `lockTarget({predict:false})`: bugünkü davranış.
 *   modeller — `lockTarget({predict:true, predictModel})`: belirsizlik modeli
 *              adayları (hız katsayısı + hücre dolgusu + sınır).
 *
 * Sayılanlar:
 *   - kilit-tur (izlenen geçiş), bırakma, bırakma/tur (kimlik kaybı oranı),
 *   - tahmin sayısı ve belirsizlik (hücre) dağılımı,
 *   - YANLIŞ BİRLEŞTİRME: kabul edilen tahmin çiftinin imzası referans
 *     (üretim eşleşmeleri = aynı cisim) p90 kapısından geçmiyor mu.
 *
 * Referans sınırlar UYDURULMAZ: aynı fikstürdeki üretim eşleşmelerinin
 * (`korunan`) ölçü/güç p90'ı (`splitRescued` ile AYNI hesap).
 *
 * ÇALIŞTIRMA (opt-in):
 *   VOTEX_LOCK_DRIFT_AUDIT=1 npx vitest run scripts/liveLockDriftProbe.test.js
 *   (VOTEX_LOCK_SECONDS=60 · VOTEX_CHURN_LIMIT=3 · VOTEX_RECORD_MATCH=… · VOTEX_RECORD_DIR=…)
 * Çıktı: reports/canli-sinyal/kilit-kayma-telafisi.md
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  BASELINE_RULE,
  matchDetections,
  measureLedgerIdentity,
  pairSignature,
  splitRescued,
} from "./liveLedgerIdentityProbe.mjs";
import { savedRoles } from "./structureMergeThresholdProbe.mjs";
import {
  TARGET_LOCK_PREDICT_DEFAULT,
  TARGET_LOCK_PREDICT_MAX_CELLS,
  TARGET_LOCK_PREDICT_MODEL,
  lockTarget,
  targetPosition,
} from "../ui/live/targetLock.js";
import { LOCK_LOG_CAPACITY } from "../ui/live/lockLog.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPORT = path.join(HERE, "..", "reports", "canli-sinyal", "kilit-kayma-telafisi.md");
// KOŞUM GEÇMİŞİ: her ölçüm tek satır ekler; rapor "önceki koşum"u buradan okur.
// Böylece yeni koşum eskisini ezse bile eski sayılar kaybolmaz.
const HISTORY = path.join(HERE, "..", "reports", "canli-sinyal", "kilit-kayma-telafisi-gecmis.md");
const APPDATA = process.env.APPDATA || path.join(process.env.USERPROFILE || "", "AppData", "Roaming");

const round = (value, digits = 2) => (Number.isFinite(Number(value)) ? Number(Number(value).toFixed(digits)) : null);
const pct = (share) => (Number.isFinite(Number(share)) ? `%${Math.round(Number(share) * 100)}` : "—");
/** Karar satırları için bir ondalıklı yüzde (bütçe sınırı yuvarlanıp gizlenmesin). */
const pct1 = (share) => (Number.isFinite(Number(share))
  ? `%${String(round(Number(share) * 100, 1)).replace(".", ",")}`
  : "—");

/**
 * Belirsizlik modelleri (ölçüm adayları). Üretim modeli İLK sırada ve
 * `TARGET_LOCK_PREDICT_MODEL`in KENDİSİDİR — adaylar üretimi değiştirmez,
 * kazanan raporda yazılır ve sabit ona göre güncellenir.
 */
const labelOf = (model) => `hız×${model.velocityScale} + ${model.padCells} hücre · sınır ${model.maxCells}`;

const alternative = (velocityScale, padCells, maxCells) => ({ velocityScale, padCells, maxCells });

export const PREDICT_MODELS = Object.freeze([
  { id: "mevcut", model: TARGET_LOCK_PREDICT_MODEL },
  { id: "tam+1h", model: alternative(1, 1, 3) },
  { id: "tam+2h", model: alternative(1, 2, 4) },
].map((variant) => Object.freeze({ ...variant, label: labelOf(variant.model) })));

/** Sayı listesi → medyan/p90 (boş listede `null` — 0 uydurulmaz). */
export function spread(values = []) {
  const list = (Array.isArray(values) ? values : [])
    .map(Number)
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);
  if (!list.length) return { count: 0, median: null, p90: null, max: null };
  const at = (q) => list[Math.min(list.length - 1, Math.floor(q * list.length))];
  return { count: list.length, median: round(at(0.5)), p90: round(at(0.9)), max: round(list[list.length - 1]) };
}

/**
 * Tek kural için kilit simülasyonu.
 *
 * @param {{passes:Array, predict:boolean, model?:object}} input
 * @returns {{tracked:number, releases:number, releaseRate:number|null,
 *   seeds:number, steps:number, estimates:number, uncertaintyCells:number[],
 *   losses:Array, audits:Array, rejectReasons:Object}}
 */
export function simulateLock({ passes = [], predict = false, model = TARGET_LOCK_PREDICT_MODEL } = {}) {
  const list = (Array.isArray(passes) ? passes : []).filter((pass) => Array.isArray(pass?.list) && pass.list.length);
  let tracked = 0;
  let releases = 0;
  let seeds = 0;
  let steps = 0;
  let estimates = 0;
  const uncertaintyCells = [];
  const losses = [];
  const audits = [];
  // TÜM kabul edilen eşleşmeler: tabanın yanlış birleştirme payını da aynı
  // referans kapıyla ölçebilmek için (tahminin "artırıp artırmadığı" ancak
  // tabanla kıyaslanınca söylenir).
  const matches = [];
  const rejectReasons = {};

  for (let i = 0; i < list.length - 1; i += 1) {
    const cellM = Number(list[i].cellM) || 0;
    for (const seed of list[i].list) {
      const position = targetPosition(seed);
      if (!position) continue;
      seeds += 1;
      let previous = { position, detection: seed, history: [position], name: seed?.label ?? null };
      for (let j = i + 1; j < list.length; j += 1) {
        const stepM = Number(list[j - 1]?.cellM) || cellM;
        const out = lockTarget({
          detections: list[j].list,
          previous,
          stepM,
          predict,
          predictModel: model,
        });
        tracked += 1;
        if (!out.ok) {
          releases += 1;
          const cells = stepM > 0 && Number.isFinite(out.movedM) ? out.movedM / stepM : null;
          losses.push({ cells: round(cells), movedM: out.movedM, tick: list[j].tick ?? j });
          const reason = String(out.reason || "");
          const key = reason.includes("tahmin belirsizliği")
            ? "tahmin belirsizliği"
            : reason.includes("iki tespit")
              ? "tahmin adayı belirsiz"
              : reason.includes("bandı uyan")
                ? "ölçü bandı uymadı"
                : reason.includes("hücre boyu")
                  ? "hücre boyu yok"
                  : reason.includes("hız ölçülmedi")
                    ? "hız ölçülmedi (tek tur)"
                    : reason.includes("aday yok")
                      ? "aynı çerçevede aday yok"
                      : "sıçrama sınırı";
          rejectReasons[key] = (Number(rejectReasons[key]) || 0) + 1;
          break;
        }
        steps += 1;
        const pair = {
          cellM: stepM,
          previousDetection: previous.detection,
          detection: list[j].list[out.index],
          uncertaintyCells: out.uncertaintyCells,
          movedM: out.movedM,
        };
        matches.push(pair);
        if (out.estimated === true) {
          estimates += 1;
          if (Number.isFinite(Number(out.uncertaintyCells))) uncertaintyCells.push(Number(out.uncertaintyCells));
          audits.push(pair);
        }
        previous = {
          position: out.position,
          detection: list[j].list[out.index],
          history: [...(previous.history || []), out.position].slice(-3),
          name: out.name,
        };
      }
    }
  }
  return {
    seeds,
    tracked,
    steps,
    releases,
    releaseRate: tracked ? round(releases / tracked, 4) : null,
    estimates,
    uncertaintyCells,
    losses,
    audits,
    matches,
    rejectReasons,
  };
}

/** Referans (aynı cisim) imza sınırları — üretim eşleşmelerinden p90. */
export function referenceLimits(passes = []) {
  const groups = { [BASELINE_RULE.id]: [] };
  for (let i = 1; i < passes.length; i += 1) {
    const prev = passes[i - 1];
    const next = passes[i];
    const matched = matchDetections(prev.list, next.list, { rule: BASELINE_RULE, cellM: Number(prev.cellM) || 0 });
    for (const pair of matched.matches) {
      groups[BASELINE_RULE.id].push(pairSignature(
        prev.list[pair.prevIndex],
        next.list[pair.index],
        Number(prev.cellM) || 0,
      ));
    }
  }
  const split = splitRescued(groups, BASELINE_RULE.id)[BASELINE_RULE.id] || {};
  return { longLimit: split.longLimit ?? null, strengthLimit: split.strengthLimit ?? null };
}

/** Tahmin çifti referans kapıdan geçiyor mu? (sınır yoksa hüküm yok) */
export function auditEstimate(audit, limits) {
  if (!audit || !limits) return null;
  const signature = pairSignature(audit.previousDetection, audit.detection, audit.cellM);
  const measurable = Number.isFinite(limits.longLimit) && Number.isFinite(limits.strengthLimit);
  const pass = measurable
    ? signature.band === true
      && Number.isFinite(signature.relLong) && signature.relLong <= limits.longLimit
      && Number.isFinite(signature.strengthRel) && signature.strengthRel <= limits.strengthLimit
    : null;
  return { signature, pass };
}

/** Geçmiş dosyasındaki ölçüm satırları (eskiden yeniye). */
function historyLines() {
  try {
    return fs.readFileSync(HISTORY, "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.startsWith("- "));
  } catch {
    return [];
  }
}

/**
 * Önceki koşumları TEKRARSIZ göster (zaman damgası hariç içerik anahtarı).
 * Aynı fikstür iki kez koşulunca raporda iki özdeş satır görünmesin; 20 kayıtlık
 * ilk ölçüm gibi eski bir referans da pencereden düşmesin (son 4 farklı koşum).
 */
function previousRuns(limit = 4) {
  const seen = new Set();
  const distinct = [];
  for (const line of historyLines()) {
    const key = line.split(" · ").slice(1).join(" · ");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    distinct.push(line);
  }
  return distinct.slice(-Math.max(1, limit));
}

/** Boş havuz (ölçüm yoksa oranlar `null`). */
function emptyPool() {
  return {
    tracked: 0,
    releases: 0,
    rate: null,
    estimates: 0,
    audits: 0,
    wrong: 0,
    wrongShare: null,
    uncertainty: { count: 0, median: null, p90: null, max: null },
  };
}

/**
 * Kayıtları ölç, modelleri süpür, raporu yaz.
 * @param {{limit?:number, dir?:string, seconds?:number, match?:string, intervalMs?:number}} [options]
 */
export function runLockDriftProbe({
  limit: limitArg = null,
  dir: dirArg = null,
  seconds = null,
  match: matchArg = null,
  intervalMs = null,
} = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_CHURN_LIMIT ?? 3) || 3);
  const span = Math.max(10, Number(seconds ?? process.env.VOTEX_LOCK_SECONDS ?? 60) || 60);
  const match = String(matchArg ?? process.env.VOTEX_RECORD_MATCH ?? "").trim().toLowerCase();
  const dir = path.resolve(dirArg ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"));
  const files = fs.existsSync(dir)
    ? fs.readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith(".bin"))
      .map((name) => path.join(dir, name))
      .filter((file) => {
        try { return fs.statSync(file).size > 0; } catch { return false; }
      })
      .filter((file) => !match || path.basename(file).toLowerCase().includes(match))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
      .slice(0, limit)
    : [];
  if (!files.length) return { files: 0, error: `kayıt yok: ${dir}`, reportPath: null };

  // Rol eşlemesi kimlik sondayla AYNI yerden okunur (ikinci okuma yok).
  const roles = savedRoles();
  console.log(`kilit kayma telafisi: ${files.length} kayıt · ${span} s`);

  const records = files.map((file) => {
    const measured = measureLedgerIdentity(file, roles, {
      seconds: span,
      collectPasses: true,
      ...(intervalMs ? { intervalMs } : {}),
    });
    const passes = (measured.passes || []).filter((pass) => Array.isArray(pass.list) && pass.list.length);
    if (measured.error || passes.length < 2) {
      console.log(`${measured.name} · ÖLÇÜLEMEDİ: ${measured.error || "tek tur"}`);
      return { name: measured.name, error: measured.error || "tek tur", passes: 0 };
    }
    const base = simulateLock({ passes, predict: false });
    const limits = referenceLimits(passes);
    const baseAudits = base.matches.map((audit) => auditEstimate(audit, limits)).filter(Boolean);
    const baseDecided = baseAudits.filter((entry) => entry.pass !== null);
    const baseWrong = baseDecided.filter((entry) => entry.pass === false).length;
    const variants = PREDICT_MODELS.map((variant) => {
      const run = simulateLock({ passes, predict: true, model: variant.model });
      const audits = run.audits.map((audit) => auditEstimate(audit, limits)).filter(Boolean);
      const decided = audits.filter((entry) => entry.pass !== null);
      const wrong = decided.filter((entry) => entry.pass === false).length;
      return {
        id: variant.id,
        label: variant.label,
        model: variant.model,
        run,
        audits: decided.length,
        wrong,
        wrongShare: decided.length ? round(wrong / decided.length, 4) : null,
      };
    });
    console.log(
      `${measured.name} · ${passes.length} tur · taban ${base.releases}/${base.tracked}`
      + variants.map((variant) => ` · ${variant.id} ${variant.run.releases}/${variant.run.tracked} (yanlış ${variant.wrong}/${variant.audits})`).join(""),
    );
    return {
      name: measured.name,
      passes: passes.length,
      detections: passes.reduce((sum, pass) => sum + pass.list.length, 0),
      base,
      baseAudits: baseDecided.length,
      baseWrong,
      variants,
      limits,
    };
  });

  const ok = records.filter((record) => !record.error);
  const poolOf = (variantId) => {
    if (!ok.length) return emptyPool();
    const entries = ok.map((record) => (variantId === null
      ? { run: record.base, audits: 0, wrong: 0 }
      : record.variants.find((variant) => variant.id === variantId)));
    const tracked = entries.reduce((sum, entry) => sum + entry.run.tracked, 0);
    const releases = entries.reduce((sum, entry) => sum + entry.run.releases, 0);
    const audits = entries.reduce((sum, entry) => sum + entry.audits, 0);
    const wrong = entries.reduce((sum, entry) => sum + entry.wrong, 0);
    return {
      tracked,
      releases,
      rate: tracked ? round(releases / tracked, 4) : null,
      estimates: entries.reduce((sum, entry) => sum + entry.run.estimates, 0),
      audits,
      wrong,
      wrongShare: audits ? round(wrong / audits, 4) : null,
      uncertainty: spread(entries.flatMap((entry) => entry.run.uncertaintyCells)),
    };
  };

  const pooled = { base: poolOf(null) };
  for (const variant of PREDICT_MODELS) pooled[variant.id] = poolOf(variant.id);
  pooled.base = {
    ...pooled.base,
    audits: ok.reduce((sum, record) => sum + record.baseAudits, 0),
    wrong: ok.reduce((sum, record) => sum + record.baseWrong, 0),
  };
  pooled.base.wrongShare = pooled.base.audits ? round(pooled.base.wrong / pooled.base.audits, 4) : null;
  pooled.losses = spread(ok.flatMap((record) => record.base.losses.map((loss) => loss.cells)));
  pooled.reasons = ok.reduce((acc, record) => {
    const run = record.variants[0]?.run;
    for (const [key, value] of Object.entries(run?.rejectReasons || {})) {
      acc[key] = (Number(acc[key]) || 0) + Number(value);
    }
    return acc;
  }, {});

  // Karar: yanlış birleştirme payı %10'u aşmayan modeller arasından EN DÜŞÜK
  // bırakma oranı. Kazanç yoksa varsayılan KAPALI kalır (gerekçe yazılır).
  const baseWrongShare = pooled.base.wrongShare ?? 0;
  const candidates = PREDICT_MODELS
    .map((variant) => ({ ...variant, pool: pooled[variant.id] }))
    // Yanlış birleştirme TABANIN payını ARTIRMAYACAK (pay ölçülemediyse kabul).
    .filter((variant) => variant.pool.wrongShare === null || variant.pool.wrongShare <= baseWrongShare + 0.01);
  const best = candidates.sort((a, b) => (a.pool.rate ?? 1) - (b.pool.rate ?? 1))[0] || null;
  // Kazanç eşiği: bırakma oranında en az 0,5 puan iyileşme (gürültü değil).
  const gain = Boolean(best && best.pool.rate !== null && pooled.base.rate !== null && best.pool.rate <= pooled.base.rate - 0.005);
  const wrongOk = Boolean(best && (best.pool.wrongShare === null || best.pool.wrongShare <= baseWrongShare + 0.01));
  // OPERATÖR BÜTÇESİ (2026-12-05): yanlış birleştirme 125 tahminde 3'ü geçmesin
  // (≈%2,4). Kazanç tek başına yetmez: 40 kayıtlık taze koşumda kazanç dururken
  // oran %4'e çıktı ve varsayılan bu kapıyla KAPATILDI.
  const WRONG_PER_125 = 3;
  const wrongBudgetShare = WRONG_PER_125 / 125;
  const budgetOk = Boolean(best && best.pool.wrongShare !== null && best.pool.wrongShare < wrongBudgetShare);
  const keepDefault = Boolean(gain && wrongOk && budgetOk);

  const priorRuns = previousRuns();
  const production = pooled[PREDICT_MODELS[0].id] || pooled.mevcut;
  const summaryLine = `${new Date().toISOString()} · ${ok.length} kayıt · taban ${pooled.base.releases}/${pooled.base.tracked} (${pct(pooled.base.rate)})`
    + ` · mevcut ${production.releases}/${production.tracked} (${pct(production.rate)})`
    + ` · tahmin ${production.estimates} · yanlış ${production.wrong}/${production.audits} (${pct(production.wrongShare)})`;

  const lines = [];
  lines.push("# Kilit kayma telafisi — öncesi/sonrası (gerçek kayıt)");
  lines.push("");
  lines.push(`- Ölçüm: ${new Date().toISOString()} · ${ok.length} kayıt · pencere ${span} s`);
  lines.push("- Zincir: kayıt → `measureLedgerIdentity(collectPasses)` (üretim analizi) → her turdaki her tespit bir kilit tohumu; her tohum sonraki turlara `lockTarget` ile taşınır.");
  lines.push("- `taban` = bugünkü kilit (`predict:false`) · diğer satırlar = tahmin modelleri (`predict:true`).");
  lines.push("- Kimlik kaybı = kilit bırakma. Yanlış birleştirme = kabul edilen tahmin çiftinin, aynı fikstürdeki ÜRETİM eşleşmelerinden okunan ölçü/güç p90 kapısından geçmemesi.");
  lines.push(`- ÜRETİM: TARGET_LOCK_PREDICT_DEFAULT = ${String(TARGET_LOCK_PREDICT_DEFAULT)} · model ${JSON.stringify(TARGET_LOCK_PREDICT_MODEL)} · günlük \`live/lockLog\` yalnız kilit DEĞİŞTİĞİNDE satır üretir; #live-lock-log son ${LOCK_LOG_CAPACITY} olayı en yeni başta tutar.`);
  lines.push("");
  lines.push("## Önceki ölçümler (geçmiş dosyası)");
  lines.push("");
  if (priorRuns.length) {
    for (const run of priorRuns) lines.push(run);
  } else {
    lines.push("- Kayıt yok — bu, geçmiş dosyasındaki ilk ölçüm.");
  }
  lines.push("");
  lines.push("## Havuz — öncesi/sonrası");
  lines.push("");
  lines.push("| kural | kilit-tur | bırakma | bırakma/tur | tahmin | yanlış birleştirme | belirsizlik medyan | p90 |");
  lines.push("|---|---|---|---|---|---|---|---|");
  lines.push(`| taban | ${pooled.base.tracked} | ${pooled.base.releases} | ${pct(pooled.base.rate)} | 0 | — | — | — |`);
  for (const variant of PREDICT_MODELS) {
    const pool = pooled[variant.id];
    lines.push(
      `| ${variant.id} (${variant.label}) | ${pool.tracked} | ${pool.releases} | ${pct(pool.rate)} | `
      + `${pool.estimates} | ${pool.wrong}/${pool.audits} (${pct(pool.wrongShare)}) | `
      + `${pool.uncertainty.median ?? "—"} | ${pool.uncertainty.p90 ?? "—"} |`,
    );
  }
  lines.push("");
  lines.push(`- Taban kaybının hücre dağılımı: medyan ${pooled.losses.median ?? "—"} · p90 ${pooled.losses.p90 ?? "—"} hücre (${pooled.losses.count} kayıp).`);
  lines.push(`- YANLIŞ BİRLEŞTİRME TABANI: kabul edilen ${pooled.base.audits} taban eşleşmesinden ${pooled.base.wrong} tanesi imza kapısından geçmiyor (${pct(pooled.base.wrongShare)}) — tahmin modelinin "artırıp artırmadığı" bununla kıyaslanır.`);
  lines.push(`- Tahmin sınırı (üretim): ${TARGET_LOCK_PREDICT_MAX_CELLS} hücre · ${Object.entries(pooled.reasons).map(([key, value]) => `${key} ${value}`).join(" · ") || "red yok"}`);
  lines.push("");
  lines.push("## Kayıt bazında");
  lines.push("");
  lines.push("| kayıt | tur | taban bırakma | " + PREDICT_MODELS.map((variant) => `${variant.id} bırakma`).join(" | ") + " |");
  lines.push("|---|---|---|" + PREDICT_MODELS.map(() => "---").join("|") + "|");
  for (const record of ok) {
    lines.push(
      `| ${record.name} | ${record.passes} | ${record.base.releases}/${record.base.tracked} | `
      + record.variants.map((variant) => `${variant.run.releases}/${variant.run.tracked}`).join(" | ")
      + " |",
    );
  }
  lines.push("");
  lines.push("## Karar");
  lines.push("");
  if (keepDefault && best) {
    lines.push(`- Kazanan model: **${best.id}** (${best.label}) — bırakma ${pct(pooled.base.rate)} → ${pct(best.pool.rate)}, yanlış birleştirme ${pct(best.pool.wrongShare)} (taban ${pct(pooled.base.wrongShare)}).`);
    lines.push(`- Varsayılan AÇIK önerisi: model ${JSON.stringify(best.model)}.`);
  } else {
    lines.push(`- **Varsayılan KAPALI** (üretim: ${String(TARGET_LOCK_PREDICT_DEFAULT)}).`);
    if (best) {
      lines.push(`- En iyi aday **${best.id}** — bırakma ${pct(pooled.base.rate)} → ${pct(best.pool.rate)} (kazanç ${gain ? "var" : "yok"}), yanlış birleştirme ${best.pool.wrong}/${best.pool.audits} (${pct1(best.pool.wrongShare)}; taban ${pct1(pooled.base.wrongShare)}).`);
    }
    if (!gain) lines.push(`- Gerekçe: hiçbir model bırakma oranını en az 0,5 puan düşürmedi (taban ${pct(pooled.base.rate)}).`);
    if (!budgetOk) lines.push(`- Gerekçe: yanlış birleştirme bütçesi aşıldı — ${best?.pool.wrong ?? 0}/${best?.pool.audits ?? 0} (${pct1(best?.pool.wrongShare)}), bütçe ${WRONG_PER_125}/125 (${pct1(wrongBudgetShare)}).`);
    if (!wrongOk) lines.push(`- Gerekçe: yanlış birleştirme tabanın payını (${pct1(pooled.base.wrongShare)}) aştı.`);
  }
  lines.push("- Sınırlar: taban kaybı bir \"gerçek cisim\" etiketi değil, kilit bırakmasıdır; fikstür bu makinedeki kayıtlardır, saha hükmü değildir. Yanlış birleştirme denetimi yalnız KABUL EDİLEN tahmin çiftlerine bakar.");
  lines.push("");
  lines.push("## Günlük geçmişi (panel)");
  lines.push("");
  lines.push(`- \`#live-lock-log\` son ${LOCK_LOG_CAPACITY} olayı EN YENİ BAŞTA gösterir; depo yuvanın kendi metnidir, panelde ikinci dizi yok.`);
  lines.push("- Olay yalnız gerçek değişimde doğar (düşme / tahminli taşıma / kimlik değişimi); yeni seçim, odak bırakma, sahne temizleme ve oturum kapanışı geçmişi boşaltır.");
  lines.push("- Sınır testleri `ui/live/__tests__/lockLogHistory.test.js`: 0 (temizle), 1, tam 5, 6. olay, tekrar aynı olaylar, satır sonu katlama, DOM adaptörü.");
  lines.push("- Üretim varsayılanı KAPALI olduğundan \"kilit taşındı (tahmin)\" satırı sahada yalnız bayrak açıkken görünür; düşme/kimlik satırları aynen kalır.");
  lines.push("");
  lines.push("## Uygulama");
  lines.push("");
  lines.push("- `ui/live/targetLock.js`: `lockVelocity`/`lockPrediction` + `lockTarget({predict, predictModel})` — tahminli eşleşme `estimated` ve `uncertaintyCells` ile etiketlenir; belirsizlik/band/tek-aday kapıları burada.");
  lines.push("- `ui/live/lockLog.js`: `lockChangeText` — YALNIZ bırakma / tahminli taşıma / kimlik değişiminde satır (kimlik kaybı hücre+metre, yeni tespit, eşik kaynakları); `pushLockLog` son 5 olayı en yeni başta tutar.");
  lines.push("- `ui/live/lockLogView.js` + `#live-lock-log`: geçmiş yuvanın KENDİ metninde (panelde ikinci dizi yok); sıfırlama/temizleme yuvayı boşaltır.");
  lines.push("- `ui/live/livePanel.js` + `index.html`: kilit geçmişi (son 3 konum), `cellStepOf` hücre boyu, çok satırlı günlük yuvası.");
  lines.push("- Testler: `ui/live/__tests__/lockDrift.test.js` (telafi + günlük), `scripts/liveLockDriftProbe.test.js` (ölçüm), `scripts/lockDriftWiring.test.js` (zincir).");
  lines.push("");
  fs.mkdirSync(path.dirname(REPORT), { recursive: true });
  fs.writeFileSync(REPORT, lines.join("\n"), "utf8");
  // Geçmişe bu koşumun tek satırlık özeti eklenir (sonraki rapor "önceki koşum"der).
  const historyLines = fs.existsSync(HISTORY)
    ? fs.readFileSync(HISTORY, "utf8").split(/\r?\n/)
    : ["# Kilit kayma telafisi — koşum geçmişi", ""];
  while (historyLines.length && historyLines[historyLines.length - 1] === "") historyLines.pop();
  historyLines.push(`- ${summaryLine}`);
  historyLines.push("");
  fs.writeFileSync(HISTORY, historyLines.join("\n"), "utf8");
  return {
    files: files.length,
    records: ok,
    pooled,
    best,
    gain,
    wrongOk,
    budgetOk,
    keepDefault,
    wrongBudgetShare,
    reportPath: REPORT,
    historyPath: HISTORY,
    summaryLine,
  };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/kilit-kayma-telafisi.md",
  "reports/canli-sinyal/kilit-kayma-telafisi-gecmis.md",
];
