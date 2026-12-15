/* e2e_field_bearing.mjs — K4 SAHA KERTERİZ ŞERİDİ: GERÇEK kayıtla uçtan uca ölçüm.
 *
 * Ne yapar: `scripts/e2e_panel_framing.mjs` başlatıcısını (Vite + Chromium + CDP)
 * AYNEN kullanır, sayfayı `?saha=1` ile 1024×768'de açar ve
 * `scripts/e2e_field_bearing_page.js`i sayfa içinde koşturur. Kayıt baytları
 * GERÇEKTİR (diskteki `.bin`, base64 olarak sayfaya verilir) ve panele ÜRETİM
 * yolundan girer: yalnız köprü komutları (`session_recording_library` ·
 * `load_session_recording`) taklit edilir — panelin kendi yükleme/çözme/oynatma/
 * analiz kodu değişmez.
 *
 * Ölçülen: saha işareti · karta dokunuşta şerit doluyor mu · şerit metni seçilen
 * satırın kendi menzil satırı mı · ok AÇISI yazılan kerteriz mi · ikinci kartta
 * ok dönüyor mu · kamera döndürülünce ok DEĞİŞMİYOR mu · çoklu seçimde şerit
 * kapanıyor mu · şerit 3B'yi örtmüyor mu (tuval aşağı kayıyor mu).
 *
 * Kullanım:
 *   npm run test:e2e:field-bearing
 *   npm run test:e2e:field-bearing -- --recording="C:\\...\\cihaz-ble-....bin"
 *   npm run test:e2e:field-bearing -- --headed
 *
 * Çıkış kodu: tüm kontroller geçerse 0, aksi hâlde 1.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs, runE2ePanelFraming, stopStarted } from "./e2e_panel_framing.mjs";

/**
 * Kontrol satırlarını bas: `skip` (ölçülemedi) ayrı işaretlenir.
 *
 * Hazır `formatReport` yalnız `ok` bayrağını bildiği için "ölçülemedi"yi
 * "başarısız" gibi basıyordu — bu koşumun kendi dili var.
 *
 * @param {Array} checks
 * @returns {string}
 */
export function formatChecks(checks = []) {
  return (Array.isArray(checks) ? checks : [])
    .map((c) => `${c.state === "skip" ? "—" : c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`)
    .join("\n");
}

/**
 * Hüküm: `skip` (ölçülemedi) KONTROL DEĞİLDİR — arıza sayılmaz, başarı da sayılmaz.
 *
 * @param {Array} checks
 * @returns {{failed:Array, skipped:Array, ok:boolean}}
 */
export function fieldBearingVerdict(checks = []) {
  const list = Array.isArray(checks) ? checks : [];
  const failed = list.filter((c) => c.state !== "skip" && !c.ok);
  const skipped = list.filter((c) => c.state === "skip");
  return { failed, skipped, ok: failed.length === 0 && list.some((c) => c.ok) };
}

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
export const OUT = join(ROOT, "reports", "saha-kerteriz", "latest.md");

/** Varsayılan kayıt klasörü (uygulamanın kendi yolu). */
export const RECORDINGS_DIR = join(process.env.APPDATA || "", "Votex", "recordings");

/** Klasördeki en yeni `.bin` kaydı (yoksa `null` — uydurma yol yok). */
export function newestRecording(dir = RECORDINGS_DIR) {
  if (!dir || !existsSync(dir)) return null;
  const list = readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith(".bin"))
    .map((f) => {
      const path = join(dir, f);
      return { path, mtimeMs: statSync(path).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
  return list[0]?.path ?? null;
}

/**
 * `--viewport=1280x800` → `{width, height}`.
 *
 * Saha ölçümü yalnız dikey 1024×768'de yapılıyordu; yatay tablet düzeni
 * (1280×800) aynı sayfa betiğiyle ölçülür — betik ölçümleri
 * `getBoundingClientRect`ten okur, görünüme bağlı değil.
 *
 * @param {string} value — `1280x800` (× işareti de kabul)
 * @returns {{width:number, height:number}|null} geçersizse `null`
 */
export function viewportFromArg(value) {
  const m = /^(\d{3,5})\s*[x×]\s*(\d{3,5})$/i.exec(String(value ?? "").trim());
  if (!m) return null;
  const width = Number(m[1]);
  const height = Number(m[2]);
  return width > 0 && height > 0 ? { width, height } : null;
}

/**
 * Kaydı sayfaya taşıyan ön eki hazırla.
 *
 * @param {string} path — `.bin` yolu
 * @returns {{prefix:string, name:string, bytes:number}}
 */
export function recordingEnvelope(path) {
  if (!path || !existsSync(path)) {
    throw new Error(`gerçek kayıt bulunamadı: ${path || "(yol yok)"} (--recording=<yol> verin)`);
  }
  const bytes = readFileSync(path);
  const name = basename(path);
  return {
    name,
    bytes: bytes.length,
    prefix: `window.__VOTEX_E2E_RECORDING__ = ${JSON.stringify({
      name,
      bytes: bytes.length,
      base64: bytes.toString("base64"),
    })};\n`,
  };
}

/** Ölçümü koştur (süreç yaşam döngüsü çağıranda). */
export async function runFieldBearingE2e(opts = {}, deps = {}) {
  const path = opts.recording || newestRecording();
  const envelope = recordingEnvelope(path);
  const pageScript = deps.pageScript || readFileSync(join(HERE, "e2e_field_bearing_page.js"), "utf8");
  return runE2ePanelFraming(
    {
      ...opts,
      // Saha katmanı ZORLANIR (`?saha=1`): gerçek tablette bu işareti medya
      // sorgusu yazar; CSS aynı bloktur.
      url: opts.url || "http://localhost:1420/?saha=1",
      viewports: opts.viewports || [1024],
      viewportHeight: opts.viewportHeight || 768,
    },
    { ...deps, pageScript: envelope.prefix + pageScript },
  );
}

/** Sayıyı Türkçe ondalıkla yaz (rapor dili). */
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? String(v).replace(".", ",") : "—");

/**
 * Ölçüm raporunu Markdown'a çevir.
 *
 * Hüküm VERMEZ: kontrol listesi + ölçülen değerler yazılır (karar okuyanda).
 *
 * @param {object} report — sayfa betiğinin döndürdüğü `{checks, info, errors}`
 * @param {{recording?:string, viewport?:string}} [meta]
 * @returns {string}
 */
export function formatMarkdown(report = {}, meta = {}) {
  const checks = Array.isArray(report.checks) ? report.checks : [];
  const { failed, skipped, ok } = fieldBearingVerdict(checks);
  const info = report.info || {};
  const lines = [];
  lines.push("# K4 — SAHA KERTERİZ ŞERİDİ: gerçek kayıtla uçtan uca ölçüm");
  lines.push("");
  lines.push(`Tarih: ${new Date().toISOString()}`);
  if (meta.recording) lines.push(`Kayıt: \`${meta.recording}\``);
  lines.push(`Görünüm: ${meta.viewport || "1024×768 · ?saha=1"} · gerçek Chromium (kendi penceresi, örtük sekme değil)`);
  lines.push("");
  lines.push("## Kontroller");
  lines.push("");
  for (const c of checks) {
    const mark = c.state === "skip" ? "—" : c.ok ? "✓" : "✗";
    const tail = c.state === "skip" ? " *(ölçülemedi — hüküm değil)*" : "";
    lines.push(`- ${mark} **${c.name}**${c.detail ? ` — ${c.detail}` : ""}${tail}`);
  }
  lines.push("");
  lines.push("## Ölçümler");
  lines.push("");
  const push = (label, value) => {
    if (value === undefined || value === null || value === "") return;
    lines.push(`- ${label}: ${value}`);
  };
  push("kayıt", info.fileName ? `\`${info.fileName}\` · ${num(info.bytes)} bayt` : "");
  push("nokta", info.points != null ? `${num(info.points)} ölçüm noktası` : "");
  push("yükleme / oynatma / analiz", info.loadMs != null ? `${num(info.loadMs)} / ${num(info.playMs)} / ${num(info.analyzeMs)} ms` : "");
  push("analiz satırı", info.rows != null ? `${num(info.rows)} satır · ${num(info.cells)} hücre` : "");
  push("menzil + kerteriz taşıyan satır", info.rangeRows != null ? `${num(info.rangeRows)}` : "");
  push("1. dokunuş", info.first || "");
  push("2. dokunuş", info.second || "");
  push("şerit", info.strip || "");
  push("3B tuvali", info.viewer || "");
  push("kamera", info.camera || "");
  push("çoklu seçim", info.multi || "");
  push("konsol hatası", report.errors?.length ? `${report.errors.length}` : "yok");
  lines.push("");
  lines.push(
    ok
      ? `✅ TÜM KONTROLLER GEÇTİ (${checks.length - skipped.length} ölçüldü · ${skipped.length} ölçülemedi)`
      : `❌ ${failed.length}/${checks.length - skipped.length} KONTROL BAŞARISIZ${skipped.length ? ` · ${skipped.length} ölçülemedi` : ""}`,
  );
  if (report.errors?.length) {
    lines.push("");
    lines.push("Sayfa hataları:");
    for (const e of report.errors.slice(0, 8)) lines.push(`- ⚠ ${e}`);
  }
  lines.push("");
  return lines.join("\n");
}

async function main() {
  const opts = { ...parseArgs(process.argv.slice(2)) };
  let recording = null;
  let viewportArg = null;
  let outPath = OUT;
  for (const raw of process.argv.slice(2)) {
    const arg = String(raw);
    if (arg.startsWith("--recording=")) recording = arg.slice("--recording=".length);
    else if (arg.startsWith("--viewport=")) viewportArg = arg.slice("--viewport=".length);
    else if (arg.startsWith("--out=")) outPath = arg.slice("--out=".length);
  }
  const viewport = viewportArg ? viewportFromArg(viewportArg) : null;
  if (viewportArg && !viewport) {
    console.error(`❌ görünüm okunamadı: --viewport=${viewportArg} (ör. --viewport=1280x800)`);
    process.exit(1);
  }
  const started = { server: null, browser: null };
  try {
    const result = await runFieldBearingE2e(
      {
        ...opts,
        recording,
        ...(viewport ? { viewports: [viewport.width], viewportHeight: viewport.height } : {}),
      },
      { started },
    );
    console.log("");
    console.log(formatChecks(result.report?.checks));
    const info = result.report?.info || {};
    if (info.first) console.log(`  ilk dokunuş: ${info.first}`);
    if (info.second) console.log(`  ikinci dokunuş: ${info.second}`);
    if (info.strip) console.log(`  şerit: ${info.strip}`);
    if (info.camera) console.log(`  kamera: ${info.camera}`);
    const md = formatMarkdown(result.report, {
      recording: info.fileName || recording || newestRecording(),
      viewport: viewport
        ? `${viewport.width}×${viewport.height} · ?saha=1`
        : "1024×768 · ?saha=1",
    });
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, md, "utf8");
    console.log(`\n📝 rapor: ${outPath}`);
    const { ok, skipped } = fieldBearingVerdict(result.report?.checks);
    if (skipped.length) console.log(`\n— ölçülemedi (${skipped.length}): ${skipped.map((c) => c.name).join(" · ")}`);
    stopStarted(started);
    process.exit(ok ? 0 : 1);
  } catch (e) {
    stopStarted(started);
    console.error(`❌ e2e saha kerteriz ölçümü çalıştırılamadı: ${e?.message || e}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/saha-kerteriz/latest.md",
];
