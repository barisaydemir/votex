#!/usr/bin/env node
/**
 * arrivalGapProbe.mjs — GELİŞ BOŞLUKLARI: duraklama (sessizlik) kapısının ölçümü.
 *
 * Soru: "bağlıyken veri kaç ms susunca uyarı düşmeli?" Kapı `ui/device/linkHealth.js`
 * içindeki `LINK_SILENT_MS`tir ve 0.4.761'e kadar **4 000 ms**ydi. Bu sonda kapıyı
 * TAHMİNLE değil, gerçek arşivdeki alım damgalarından seçer.
 *
 * Ölçüm ÜRETİM ayrıştırıcısından gelir (`parseArrivals`, `clockArrivalProbe.mjs`):
 * aynı başlık/bozuk satır kuralı — ikinci bir ayrıştırıcı yazma.
 *
 * Boşluk = ardışık iki `arrived_ms` farkı. `arrived_ms` BİLGİSAYARIN ALIM anıdır;
 * cihazın örnekleme anı ve BLE yığınının batch gecikmesi veride yok. Yine de kapı
 * için doğru ölçüdür: panel `lastDataAt`i aynı olaydan (`bt-data`) yazar, yani
 * ölçülen şey kapının gördüğü şeydir.
 *
 * ÇALIŞTIRMA (düz `node` olmaz: `parseArrivals` zinciri üretim modüllerini,
 * `../ui/device/linkHealth.js`i içe aktarır, Vite gerekir):
 *   VOTEX_ARRIVAL_GAP_AUDIT=1 npx vitest run scripts/arrivalGapProbe.test.js
 *   (isteğe bağlı: VOTEX_ARRIVAL_GAP_LIMIT=500 · VOTEX_RECORD_DIR=<klasör>)
 * Çıktı: reports/kayit-analizi/alim-boslugu.md
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { LINK_SILENT_MS } from "../ui/device/linkHealth.js";
import { arrivalsPathOf, parseArrivals } from "./clockArrivalProbe.mjs";
import { LIVE_EVIDENCE_NAME, analyseLinkSilence } from "./linkSilenceLiveProbe.mjs";
import { RECOVERY_EVIDENCE_NAME, recoverySummary } from "./linkRecoveryProbe.mjs";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "reports", "kayit-analizi");

/** Karar için gereken en az boşluk sayısı (tek kaydın gürültüsüyle eşik yazma). */
export const MIN_GAPS = 10_000;

/** Karar için gereken en az ölçülebilen kayıt sayısı. */
export const MIN_RECORDS = 2;

/** Kapı = en büyük boşluğun bu katı (gerçek boşluk kapıyı tetiklemesin). */
export const GATE_HEADROOM = 1.5;

/** Kapı bu adımın katına YUKARI yuvarlanır (ms). */
export const GATE_STEP_MS = 500;

/** Kapı bu süreden aşağı inmez: tek kaydın kuyruğu kapıyı 1 sn'ye çekmesin. */
export const GATE_MIN_MS = 1500;

/** En büyük boşluk p99,9'un bu katındaysa dağılım İKİ KÜMELİ (duraklama veride). */
export const BIMODAL_RATIO = 10;

/** Dağılım kovaları — sınırlar [min, max] KAPALI aralıktır. */
export const GAP_BUCKETS = Object.freeze([
  { label: "≤49 ms", min: 0, max: 49 },
  { label: "50–99 ms", min: 50, max: 99 },
  { label: "100–149 ms", min: 100, max: 149 },
  { label: "150–199 ms", min: 150, max: 199 },
  { label: "200–299 ms", min: 200, max: 299 },
  { label: "300–499 ms", min: 300, max: 499 },
  { label: "500–999 ms", min: 500, max: 999 },
  { label: "1–2 s", min: 1000, max: 1999 },
  { label: "2–4 s", min: 2000, max: 3999 },
  { label: "≥4 s", min: 4000, max: Infinity },
]);

/**
 * Alım satırlarından boşlukları çıkarır.
 *
 * Sıra bozulmuş/aynı damga (fark ≤ 0) boşluk sayılmaz, SAYILIR (gizlenmez) ve
 * önceki damga yerinde kalır — geri damgadan sonraki fark uydurulmaz.
 * @param {Array<{ms:number}>} arrivals
 * @returns {{gaps:number[], outOfOrder:number}}
 */
export function gapsOf(arrivals = []) {
  // `Number(null) === 0` tuzağı: null/boş damga "ölçülmüş 0" sayılmaz.
  const rows = (Array.isArray(arrivals) ? arrivals : []).filter((row) => {
    const raw = row?.ms;
    if (raw === null || raw === undefined || raw === "") return false;
    const ms = Number(raw);
    return Number.isFinite(ms) && ms > 0;
  });
  const gaps = [];
  let outOfOrder = 0;
  let previous = rows.length ? Number(rows[0].ms) : null;
  for (let i = 1; i < rows.length; i += 1) {
    const ms = Number(rows[i].ms);
    const gap = ms - previous;
    if (gap > 0) {
      gaps.push(gap);
      previous = ms;
    } else {
      // Geri/sabit damga boşluk ÜRETMEZ: önceki damga yerinde kalır (uydurma
      // 10 ms'lik fark yazma), yalnız sayılır.
      outOfOrder += 1;
    }
  }
  return { gaps, outOfOrder };
}

const quantile = (sorted, p) => (
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : null
);

/**
 * Boşluk dağılımının özeti. Seçim kuralı: `sorted[floor(n·p)]` (p50 dört
 * değerde üçüncüsüdür) — tek kural, testte kilitli.
 * @param {number[]} gaps
 */
export function gapStats(gaps = []) {
  const sorted = (Array.isArray(gaps) ? gaps : [])
    .filter((gap) => Number.isFinite(gap) && gap >= 0)
    .sort((a, b) => a - b);
  if (!sorted.length) {
    return {
      count: 0, min: null, p50: null, p90: null, p95: null, p99: null, p999: null,
      p9999: null, max: null, gte1s: 0, gte2s: 0, gte4s: 0, totalMs: 0,
    };
  }
  return {
    count: sorted.length,
    min: sorted[0],
    p50: quantile(sorted, 0.5),
    p90: quantile(sorted, 0.9),
    p95: quantile(sorted, 0.95),
    p99: quantile(sorted, 0.99),
    p999: quantile(sorted, 0.999),
    p9999: quantile(sorted, 0.9999),
    max: sorted[sorted.length - 1],
    gte1s: sorted.filter((gap) => gap >= 1000).length,
    gte2s: sorted.filter((gap) => gap >= 2000).length,
    gte4s: sorted.filter((gap) => gap >= 4000).length,
    totalMs: sorted.reduce((sum, gap) => sum + gap, 0),
  };
}

/** Kovalar: her boşluk TEK kovaya düşer (kapalı aralık, aralar boşluksuz). */
export function gapHistogram(gaps = []) {
  const list = (Array.isArray(gaps) ? gaps : []).filter((gap) => Number.isFinite(gap));
  const total = list.length;
  return GAP_BUCKETS.map((bucket) => {
    const count = list.filter((gap) => gap >= bucket.min && gap <= bucket.max).length;
    return {
      label: bucket.label,
      min: bucket.min,
      max: bucket.max === Infinity ? null : bucket.max,
      count,
      share: total ? count / total : null,
    };
  });
}

/** Adımın katına YUKARI yuvarlar; ölçü yoksa `null` (uydurma sayı yok). */
export function roundUpTo(ms, step = GATE_STEP_MS) {
  const value = Number(ms);
  const size = Number(step);
  if (!Number.isFinite(value) || value <= 0) return null;
  if (!Number.isFinite(size) || size <= 0) return null;
  return Math.ceil(value / size) * size;
}

// Rapor biçimi (arayüz değil): Türkçe ondalık virgül + binlik ayırıcı boşluk.
const decimal = (value) => String(value).replace(".", ",");
const thousands = (value) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") : "—";
};
const pct = (share) => {
  if (!Number.isFinite(share)) return "—";
  const percent = share * 100;
  // Sıfıra yuvarlanan ama VAR OLAN pay "%0,00" diye silinmez.
  if (percent > 0 && percent < 0.005) return "<%0,01";
  return `%${percent.toFixed(2).replace(".", ",")}`;
};

/**
 * Duraklama kapısını ÖLÇÜMDEN seçer.
 *
 * Net ölçüm şartları: ≥ `minRecords` kayıt, ≥ `minGaps` boşluk ve DURAKLAMA YOK
 * (en büyük boşluk p99,9'un `BIMODAL_RATIO` katından küçük — iki kümeli dağılım,
 * yani kayıt içinde gerçek duraklama/kesinti demektir; o zaman boşluk dağılımı
 * "normal sessizlik" bandını vermez).
 * Kapı = `GATE_HEADROOM` × en büyük boşluk, 500 ms katına yukarı yuvarlanır,
 * [`GATE_MIN_MS`, mevcut kapı] aralığına kırpılır — ölçüm yalnız DARALTABİLİR
 * (mevcut kapıyı büyütmek, veride ölçülmemiş duraklamayı meşru saymak olurdu).
 * @param {{stats?:object, records?:number, minGaps?:number, minRecords?:number,
 *   currentMs?:number}} [input]
 */
export function gapGate({
  stats = {},
  records = 0,
  minGaps = MIN_GAPS,
  minRecords = MIN_RECORDS,
  currentMs = LINK_SILENT_MS,
} = {}) {
  const current = Number.isFinite(Number(currentMs)) ? Number(currentMs) : GATE_MIN_MS;
  const base = { currentMs: current, gateMs: null, wantedMs: null, decisive: false };
  const measured = Number(records) || 0;
  if (measured < minRecords) {
    return { ...base, reason: `ölçülebilen kayıt yetersiz (${measured} < ${minRecords})` };
  }
  const count = Number(stats?.count) || 0;
  if (count < minGaps) {
    return { ...base, reason: `boşluk sayısı yetersiz (${thousands(count)} < ${thousands(minGaps)})` };
  }
  const max = Number(stats?.max);
  if (!(max > 0)) {
    return { ...base, reason: "en büyük boşluk ölçülmedi" };
  }
  const p999 = Number(stats?.p999);
  if (p999 > 0 && max >= p999 * BIMODAL_RATIO) {
    return {
      ...base,
      reason: `iki kümeli dağılım: en büyük ${thousands(max)} ms ≥ ${BIMODAL_RATIO}× p99,9 ${thousands(p999)} ms`,
    };
  }
  const wantedMs = roundUpTo(max * GATE_HEADROOM);
  const gateMs = Math.min(Math.max(wantedMs, GATE_MIN_MS), current);
  return {
    currentMs: current,
    gateMs,
    wantedMs,
    decisive: true,
    tightens: gateMs < current,
    maxMs: max,
    reason: gateMs < current
      ? `en büyük ${thousands(max)} ms · ${decimal(GATE_HEADROOM)}× → ${thousands(wantedMs)} ms`
        + ` · kapı ${thousands(current)} → ${thousands(gateMs)} ms`
      : `en büyük ${thousands(max)} ms · ${decimal(GATE_HEADROOM)}× → ${thousands(wantedMs)} ms`
        + ` ≥ mevcut ${thousands(current)} ms — daraltma yok`,
  };
}

/**
 * Canlı doğrulama kanıtını oku (yoksa null — bölüm yazılmaz).
 * Kanıt `linkSilenceLiveProbe.mjs` tarafından yazılır; rapor ÜRETİCİSİ onu
 * yeniden çözer (kayıttaki `result`a güvenmez — tek çözümleyici `analyseLinkSilence`).
 */
export function readLiveEvidence(outDir) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(outDir, LIVE_EVIDENCE_NAME), "utf8"));
    return raw && typeof raw === "object" ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Canlı doğrulama bölümü — VERİDEN yazılır; kanıt yoksa boş dizi (bölüm yok).
 * @param {object|null} live `alim-boslugu-canli.json` içeriği
 */
export function liveSilenceSection(live) {
  if (!live || typeof live !== "object") return [];
  const samples = Array.isArray(live.samples) ? live.samples : [];
  if (!samples.length) return [];
  const gateMs = Number.isFinite(Number(live.gateMs)) ? Number(live.gateMs) : LINK_SILENT_MS;
  const result = analyseLinkSilence(samples, { gateMs });
  const sec = (ms) => (
    Number.isFinite(Number(ms)) ? `${decimal((Number(ms) / 1000).toFixed(1))} sn` : "—"
  );
  const device = live.device
    ? `${live.device.name || "(isimsiz)"}${live.device.id ? ` · \`${live.device.id}\`` : ""}`
    : null;
  const lines = [
    "",
    "## 4) Canlı doğrulama — gerçek cihaz",
    "",
    `- Ölçüm: ${live.measuredAt || "—"}${device ? ` · cihaz: ${device}` : ""}`,
  ];
  if (live.page?.title) lines.push(`- Sayfa: \`${live.page.title}\``);
  if (result.ok) {
    lines.push(`- Uyarı metni: "${String(result.silentText || "").trim()}"`);
    lines.push(
      `- Son veri → uyarı: **${sec(result.silentMs)}** (eşik **${sec(gateMs)}**)\n`
      + `  · uyarının basılma gecikmesi **${thousands(result.displayDelayMs)} ms**`
      + " (sağlık satırı 1 sn'lik tikle basılır).",
    );
    lines.push(
      `- Veri dönüşü: uyarı **${sec(result.silentDurationMs)}** sürdü;`
      + ` son veriden **${sec(result.recoveryMs)}** sonra kalktı.`,
    );
    lines.push("- Hüküm: **canlı akışta doğrulandı** — uyarı eşiği aşınca düştü ve veri gelince kalktı.");
  } else {
    lines.push(`- Hüküm: **doğrulanamadı** — ${result.reason}`);
    if (Number.isFinite(Number(result.silentMs))) {
      // Uyarı ÖLÇÜLDÜ, toparlanma yakalanmadı: ikisini karıştırma (0.4.764).
      lines.push(
        `- Uyarı yine de ölçüldü: "${String(result.silentText || "").trim()}"`
        + ` — son veriden **${sec(result.silentMs)}** sonra düştü (eşik **${sec(gateMs)}**).`,
        "- Toparlanma bu koşumda yakalanmadı: prob koptuğu anda durdu (0.4.764'te düzeltildi);",
        "  kontrollü kesinti ölçümü §5'te.",
        Number.isFinite(Number(result.offlineAt))
          ? `- Bağlantı, uyarıdan **${sec(result.offlineAt - result.silentAt)}** sonra koptu`
            + ` (${new Date(Number(result.offlineAt)).toISOString()}); uygulama kendi politikasıyla geri bağlandı.`
          : "",
      );
    }
  }
  lines.push(
    "",
    "### Canlı doğrulama sınırları",
    "",
    "- Sessizlik süresi uyarı METNİNDEN okunur (panel kendi ölçümünü yazar); DOM 100 ms'de bir"
      + " örneklenir ama satır 1 sn'lik sağlık tikiyle basılır — uyarı eşiğin 0–1 sn üstünde görünebilir.",
    "- \"Veri dönünce kalktı\", `#bt-link-health` düzeyinin yeniden `ok` olmasıdır; kopma anı"
      + " 0.4.764'ten beri kayda geçer (`offlineAt`), toparlanma §5'te ölçülür.",
    "- Tek cihaz, tek oturum; bölüm 1–3 arşiv dağılımıdır, bu bölüm onun canlı karşılığıdır.",
  );
  return lines;
}

/**
 * Kontrollü kesinti kanıtını oku (yoksa null — bölüm yazılmaz).
 * Kanıt `linkRecoveryProbe.mjs` tarafından yazılır; rapor ÜRETİCİSİ onu
 * yeniden çözer (`recoverySummary`), kayıttaki `result`a güvenmez.
 */
export function readRecoveryEvidence(outDir) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(outDir, RECOVERY_EVIDENCE_NAME), "utf8"));
    return raw && typeof raw === "object" && raw.kind === "recovery" ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Kontrollü kesinti → toparlanma bölümü — VERİDEN yazılır; kanıt yoksa boş dizi.
 * Kesinti YAPAYDIR (uygulama içi `Kes` düğmesi) ve bölüm bunu açıkça yazar.
 * @param {object|null} cycle `alim-boslugu-toparlanma.json` içeriği
 */
export function liveRecoverySection(cycle) {
  if (!cycle || typeof cycle !== "object") return [];
  const samples = Array.isArray(cycle.samples) ? cycle.samples : [];
  if (!samples.length) return [];
  const result = recoverySummary(samples);
  const sec = (ms) => (
    Number.isFinite(Number(ms)) ? `${decimal((Number(ms) / 1000).toFixed(1))} sn` : "—"
  );
  const dbm = Number.isFinite(Number(cycle.device?.dbm))
    ? ` · ${decimal(String(cycle.device.dbm))} dBm`
    : "";
  const cutText = Number.isFinite(Number(cycle.cutAt))
    ? "`Kes` düğmesi · " + new Date(Number(cycle.cutAt)).toISOString()
    : "`Kes` düğmesi";
  const lines = [
    "",
    "## 5) Kontrollü kesinti — toparlanma (yapay)",
    "",
    `- Ölçüm: ${cycle.measuredAt || "—"}${cycle.device?.link ? ` · cihaz: ${cycle.device.link}` : ""}${dbm}`,
  ];
  if (result.ok) {
    lines.push(
      `- Kesinti → veri dönüşü: **${sec(result.outageMs)}**`
      + `${result.offlineAt ? ` (bağlantı ${sec(result.offlineAt - result.cutAt)} sonra koptu)` : ""}.`,
      `- Paket hızı: önce **${result.rateBefore}/sn** → sonra **${result.rateAfter}/sn**.`,
      "- Hüküm: **kesinti ve toparlanma ölçüldü** — uygulama kendi yeniden bağlanma politikasıyla veriye döndü.",
    );
  } else {
    lines.push(`- Hüküm: **toparlanma ölçülemedi** — ${result.reason}`);
  }
  lines.push(
    "",
    "### Kontrollü kesinti sınırları",
    "",
    `- Kesinti KENDİ üretildi (${cutText}): cihaz uzaklaştırılmadı`,
    "  — MENZİL testi DEĞİL; bağlantı katmanının kesme/toparlanma davranışının ölçümüdür.",
    "- Gerçek (menzil) sessizliği §4'te ölçülür; bu bölüm onun yerine geçmez.",
    `- Yeniden bağlanma uygulamanın kendi politikasıdır (ilk bekleme ${thousands(cycle.reconnectBaseDelayMs || 0)} ms,`,
    "  üstel artış); süre ağ/cihaz davranışına göre değişir, tek oturum ölçümdür.",
  );
  return lines;
}

/**
 * Ölçümü koş ve raporu yaz. Dönüş ÖZET ÖLÇÜMDÜR (hüküm değil).
 * @param {{limit?:number, dir?:string, outDir?:string, currentMs?:number}} [options]
 *   `currentMs` = ÖLÇÜM GÜNÜNDEKİ kapı (varsayılan bugünkü `LINK_SILENT_MS`).
 *   Karar kaydı bozulmasın diye 0.4.762 kararı 4 000 ms'e karşı yeniden üretilir.
 */
export function runArrivalGapProbe({
  limit: limitArg = null, dir: dirArg = null, outDir: outDirArg = null,
  currentMs: currentMsArg = null,
} = {}) {
  const limit = Math.max(1, Number(limitArg ?? process.env.VOTEX_ARRIVAL_GAP_LIMIT ?? 500) || 500);
  const dir = path.resolve(
    dirArg ?? process.env.VOTEX_RECORD_DIR ?? path.join(APPDATA, "Votex", "recordings"),
  );
  const allBins = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((name) => name.toLowerCase().endsWith(".bin"))
    : [];
  const withArrivals = allBins
    .map((name) => path.join(dir, name))
    .filter((file) => {
      try {
        return fs.statSync(file).size > 0 && fs.existsSync(arrivalsPathOf(file));
      } catch {
        return false;
      }
    });
  const files = withArrivals
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
    .slice(0, limit);
  if (!files.length) {
    return { files: 0, dir, error: `alım yan dosyası olan kayıt yok: ${dir}`, reportPath: null };
  }
  // Rapor klasörü testte geçici klasöre çevrilebilir (gerçek raporu ezmeden).
  const outDir = path.resolve(outDirArg ?? OUT_DIR);

  console.log(`alım boşlukları: ${files.length}/${allBins.length} kayıt (alım yan dosyalı) · ${dir}`);
  const records = files.map((file) => {
    const name = path.basename(file);
    const parsed = parseArrivals(fs.readFileSync(arrivalsPathOf(file), "utf8"));
    const { gaps, outOfOrder } = gapsOf(parsed.rows);
    const record = {
      name,
      arrivals: parsed.rows.length,
      skipped: parsed.skipped,
      outOfOrder: parsed.outOfOrder + outOfOrder,
      list: gaps,
      stats: gapStats(gaps),
    };
    console.log(
      `${name} · ${record.arrivals} alım · ${record.list.length} boşluk`
      + ` · p50 ${thousands(record.stats.p50)} ms · en büyük ${thousands(record.stats.max)} ms`
      + ` · ≥200 ms ${record.list.filter((gap) => gap >= 200).length}`
      + ` · ≥1 s ${record.stats.gte1s}`,
    );
    return record;
  });

  const pool = records.flatMap((record) => record.list);
  const stats = gapStats(pool);
  const histogram = gapHistogram(pool);
  const gate = gapGate({
    stats,
    records: records.length,
    // `Number(null) === 0` tuzağı: verilmeyen argüman "0 ms kapı" SAYILMAZ.
    ...(currentMsArg !== null && currentMsArg !== undefined && currentMsArg !== ""
      && Number.isFinite(Number(currentMsArg)) ? { currentMs: Number(currentMsArg) } : {}),
  });
  const lines = [
    "# Alım boşlukları — duraklama (sessizlik) kapısının ölçümü",
    "",
    `- Kayıt klasörü: \`${dir}\``,
    `- Ölçüm: ${new Date().toISOString()}`,
    `- Arşiv: **${allBins.length}** \`.bin\` · **${withArrivals.length}** \`.arrivals.csv\``,
    `- Ölçüme giren: **${records.length}** kayıt · **${thousands(stats.count)}** boşluk`,
    `- En büyük boşluk: **${thousands(stats.max)} ms** · ≥1 s **${thousands(stats.gte1s)}**`
    + ` · ≥2 s **${thousands(stats.gte2s)}** · ≥4 s **${thousands(stats.gte4s)}**`,
    "",
    "## Yöntem",
    "",
    "1. Alım yan dosyası ÜRETİM ayrıştırıcısıyla okunur (`parseArrivals`, `clockArrivalProbe.mjs`):",
    "   başlık ve bozuk satır atlanır, sıra bozulması sayılır.",
    "2. Boşluk = ardışık iki `arrived_ms` farkı; fark ≤ 0 boşluk sayılmaz ama SAYILIR.",
    "3. `arrived_ms` bilgisayarın ALIM anıdır — panel `lastDataAt`i aynı `bt-data` olayından yazar,",
    "   yani burada ölçülen şey duraklama kapısının gördüğü şeydir.",
    `4. Karar kuralı: net ölçüm = ≥ ${MIN_RECORDS} kayıt · ≥ ${thousands(MIN_GAPS)} boşluk · duraklama yok`,
    `   (en büyük boşluk < ${BIMODAL_RATIO} × p99,9). Kapı = ${decimal(GATE_HEADROOM)} × en büyük,`,
    `   ${thousands(GATE_STEP_MS)} ms katına yukarı yuvarlanır, [${thousands(GATE_MIN_MS)} ms, mevcut kapı] aralığına`,
    "   kırpılır — ölçüm yalnız DARALTIR.",
    "",
    "## 1) Dağılım",
    "",
    "| aralık | boşluk | pay |",
    "|---|---|---|",
  ];
  for (const bucket of histogram) {
    lines.push(`| ${bucket.label} | ${thousands(bucket.count)} | ${pct(bucket.share)} |`);
  }
  lines.push(
    "",
    "| özet | değer (ms) |",
    "|---|---|",
    `| en küçük | ${thousands(stats.min)} |`,
    `| p50 | ${thousands(stats.p50)} |`,
    `| p90 | ${thousands(stats.p90)} |`,
    `| p95 | ${thousands(stats.p95)} |`,
    `| p99 | ${thousands(stats.p99)} |`,
    `| p99,9 | ${thousands(stats.p999)} |`,
    `| p99,99 | ${thousands(stats.p9999)} |`,
    `| en büyük | ${thousands(stats.max)} |`,
    "",
    "## 2) Kayıtlar (en büyük boşluğa göre)",
    "",
    "| kayıt | alım | boşluk | p50 | p99 | en büyük | ≥200 ms | ≥1 s |",
    "|---|---|---|---|---|---|---|---|",
  );
  const notable = [...records].sort((a, b) => (b.stats.max ?? 0) - (a.stats.max ?? 0));
  const important = notable.filter((record) => (record.stats.max ?? 0) >= 200);
  for (const record of important) {
    const list = record.list;
    lines.push(
      `| ${record.name} | ${thousands(record.arrivals)} | ${thousands(record.list.length)}`
      + ` | ${thousands(record.stats.p50)} | ${thousands(record.stats.p99)} | ${thousands(record.stats.max)}`
      + ` | ${thousands(list.filter((gap) => gap >= 200).length)} | ${thousands(record.stats.gte1s)} |`,
    );
  }
  const quiet = records.length - important.length;
  if (quiet > 0) {
    lines.push(`| _kalan ${quiet} kayıt_ | — | — | — | — | < 200 ms | 0 | 0 |`);
  }
  lines.push(
    "",
    "## 3) Karar",
    "",
    gate.decisive
      ? `- Ölçüm **NET**: ${gate.reason}`
      : `- Ölçüm **NET DEĞİL**: ${gate.reason}`,
    gate.decisive
      ? `- Duraklama kapısı (\`LINK_SILENT_MS\`): **${thousands(gate.currentMs)} → ${thousands(gate.gateMs)} ms**`
        + ` (en büyük gerçek boşluğun ${decimal((gate.gateMs / Math.max(1, gate.maxMs)).toFixed(2))} katı).`
      : `- \`LINK_SILENT_MS\` = **${gate.currentMs} ms** DEĞİŞTİRİLMEDİ (kanıtsız eşik yazma).`,
    gate.decisive && gate.tightens
      ? `- Uyarı ${thousands(gate.currentMs - gate.gateMs)} ms daha erken düşer; arşivdeki hiçbir boşluk yeni kapıyı tetiklemez.`
      : "",
    // Karar günündeki kapı ile bugünkü sabit ayrı yazılır: okuyan "şu an hangisi?" diye tahmin etmesin.
    gate.decisive && gate.currentMs !== LINK_SILENT_MS
      ? `- Bugünkü sabit (\`LINK_SILENT_MS\`): **${thousands(LINK_SILENT_MS)} ms** — ölçümün kararı uygulanmış.`
      : "",
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- Boşluk, KAYIT anındaki append zamanıdır; cihazın örnekleme anı ve BLE batch gecikmesi veride yok.",
    "- Kayıt duraklatıldığında dosya kapanır ve yenisi açılır: dosya İÇİNDEKİ boşluklar akış boşluklarıdır.",
    `  Ölçümde ≥2 s boşluk **${thousands(stats.gte2s)}** çıktı;`
      + (Number(stats.gte2s) === 0
        ? " yani bu arşivde kayıt içi duraklama yok —"
        : " yani arşivde kayıt içi duraklama VAR, önce o kayıtlar ayrılmalı —"),
    Number(stats.gte2s) === 0
      ? "  kapı bu yüzden yalnız \"akış sessizleşti\" bandını temsil eder, operatör duraklamasını değil."
      : "  bu yüzden bu arşivle kapı seçilmez; duraklamalı kayıt temizlenmeden eşik yazma.",
    // En büyük boşluğu ve p99,99'u SABİT yazma: ikisi de ölçümden gelir.
    ...(gate.decisive
      ? [
        `- Tek bir ${thousands(stats.max)} ms boşluk`
          + ` (${(notable[0]?.name ?? "").replace(/\.bin$/i, "") || "—"} kaydında) kapıyı belirler:`
          + ` p99,99 yalnız ${thousands(stats.p9999)} ms olsa da böyle bir boşluk gerçekten`,
        "  yaşandığı için kapı ONUN ÜSTÜNDE kalır; kuyruğu yok sayan eşik yazma.",
      ]
      : []),
    "- Bu sayı bir VERİ KALİTESİ eşiği değildir: yalnız \"bağlı ama veri gelmiyor\" uyarısının süresidir.",
  );
  const liveLines = liveSilenceSection(readLiveEvidence(outDir));
  if (liveLines.length) lines.push(...liveLines);
  const recoveryLines = liveRecoverySection(readRecoveryEvidence(outDir));
  if (recoveryLines.length) lines.push(...recoveryLines);
  fs.mkdirSync(outDir, { recursive: true });
  const reportPath = path.join(outDir, "alim-boslugu.md");
  fs.writeFileSync(reportPath, `${lines.filter((line, i, all) => !(line === "" && all[i - 1] === "")).join("\n")}\n`, "utf8");
  console.log(`\nkarar: ${gate.decisive ? `${gate.currentMs} → ${gate.gateMs} ms` : `değişiklik yok (${gate.reason})`}`);
  console.log(`rapor: ${reportPath}`);
  return { files: files.length, dir, records, stats, histogram, gate, reportPath };
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/kayit-analizi/alim-boslugu.md",
];
