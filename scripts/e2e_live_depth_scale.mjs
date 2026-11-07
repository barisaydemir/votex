/* e2e_live_depth_scale.mjs — CANLI 3D odak derinlik ölçeğinin GERÇEK tarayıcı ölçümü.
 *
 * Ne yapar: `scripts/e2e_panel_framing.mjs`in başlatıcısını (Vite + Chromium +
 * CDP) AYNEN kullanır ve sayfada `scripts/e2e_live_depth_scale_page.js`i koşturur.
 * Kayıt baytları GERÇEKTİR: diskteki `.bin` base64 olarak sayfaya verilir ve
 * panelin kendi yükleme yolundan (`session_recording_library` +
 * `load_session_recording` köprü komutları taklit edilerek) geçer — panelin
 * üretim kodu değiştirilmez.
 *
 * Kullanım:
 *   npm run test:e2e:live-depth
 *   npm run test:e2e:live-depth -- --recording="C:\\...\\cihaz-ble-....bin"
 *   npm run test:e2e:live-depth -- --shot-width=200 --screenshot=screenshots/kare.png
 *     (`--shot-width` yalnız ÇEKİM karesinin tuval genişliği; ölçüm yine 220/200 px'te
 *      kendi daraltmasıyla koşar, `--screenshot` karar değil görsel kontroldür)
 *
 * Çıkış kodu: tüm kontroller geçerse 0, aksi hâlde 1.
 */

import { readFileSync, existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  formatReport,
  parseArgs,
  runE2ePanelFraming,
  stopStarted,
  summarize,
} from "./e2e_panel_framing.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Varsayılan kayıt: bu makinede ölçülen gerçek oturum dosyası. */
export const DEFAULT_RECORDING = join(
  process.env.APPDATA || "",
  "Votex",
  "recordings",
  "cihaz-ble-20261021-145804-380.bin",
);

/**
 * Kaydı sayfaya taşıyan ön eki hazırla.
 *
 * @param {string} path — `.bin` yolu
 * @returns {{prefix:string, name:string, bytes:number}} sayfaya enjekte edilecek
 *   `window.__VOTEX_E2E_RECORDING__` tanımı + künye
 */
export function recordingEnvelope(path = DEFAULT_RECORDING) {
  if (!path || !existsSync(path)) {
    throw new Error(`gerçek kayıt bulunamadı: ${path} (--recording=<yol> verin)`);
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

/** Ölçümü koştur (başlatıcı paylaşılır; süreç yaşam döngüsü çağıranda). */
export async function runLiveDepthScaleE2e(opts = {}, deps = {}) {
  const path = opts.recording || DEFAULT_RECORDING;
  const envelope = recordingEnvelope(path);
  const pageScript = (deps.pageScript || readFileSync(join(HERE, "e2e_live_depth_scale_page.js"), "utf8"));
  // Çekim karesinin tuval genişliği (`--shot-width=`, görsel kontrol için).
  const shotPrefix = opts.shotWidth
    ? `window.__VOTEX_E2E_SHOT_WIDTH__ = ${JSON.stringify(Number(opts.shotWidth))};\n`
    : "";
  return runE2ePanelFraming({ ...opts, viewports: undefined }, {
    ...deps,
    pageScript: shotPrefix + envelope.prefix + pageScript,
  });
}

/** Ölçülen sayıları rapora ekle (formatReport yalnız kontrolleri basıyor). */
export function formatMeasurements(report = {}) {
  const info = report.info || {};
  if (!info.points) return "";
  const rows = [
    `  kayıt: ${info.fileName} · ${info.bytes} bayt → ${info.points} ölçüm noktası`,
    `  analiz: ${info.rows} satır · derinlik ${info.depthMin}–${info.depthMax} m`,
    `  seçim: ${info.selectedRows} satır · ölçek ${info.scaleLabel}`,
    `  çubuk: ${info.railHeight} px · bant ${info.bandPx} px (${info.bandShare}%) · çentik ${info.tickCount}`,
    `  iki uç çentik arası: ${info.tickGapPx} px · bant uçları çentiklerle ${info.edgeErrorPx} px içinde`,
    `  yazı: "${info.caption}" (${info.captionWidth} px, taşma ${info.captionOverflow ? "VAR" : "yok"})`,
    `  kamera eğimi: ${info.cameraRatio}`,
    `  tüm satırlar: ${info.allRows} seçim · bant ${info.allBandPx} px`,
    `  kümeler: ${info.allTileCount} çizgi (${info.allClusterSum} ayrı derinlik · ${info.allClusterBodies} gövde) · en büyük ×${info.allClusterMax} · etiketli ${info.allClusterLabeled} · gövde etiketli ${info.allClusterBodyLabels} · bant yazısı yanına kaydırılan ${info.allClusterShifted ?? 0}`,
    `  çizgi aralığı: en az ${info.allTickGapMin} px / ort ${info.allTickGapMean} px`,
    `  etiket: ${info.labelMaxWidth} px geniş · sağ uç ${info.labelNeededPx} px (tuval ${info.labelViewerWidth}) · dar tuval ${info.labelNarrow}`,
    `  dar tuval yazıları: ${info.narrowLabels}`,
    `  dar tuval metinleri: ${info.narrowTexts}`,
    `  kısa form açıklaması: geniş tuvalde ${info.legendWide} · dar tuvalde ${info.legend}`,
    `  derinlik okuması: ${info.readout}`,
    `  Escape sonrası: bant ${info.afterEscapeBand} · HUD ${info.afterEscapeHud}`,
  ];
  return ["", "Ölçümler:", ...rows].join("\n");
}

async function main() {
  const opts = { ...parseArgs(process.argv.slice(2)) };
  for (const raw of process.argv.slice(2)) {
    const arg = String(raw);
    if (arg.startsWith("--recording=")) opts.recording = arg.slice("--recording=".length);
    else if (arg.startsWith("--shot-width=")) opts.shotWidth = Number(arg.slice("--shot-width=".length));
  }
  const started = { server: null, browser: null };
  try {
    const result = await runLiveDepthScaleE2e(opts, { started });
    console.log("");
    console.log(formatReport(result.report));
    const measurements = formatMeasurements(result.report);
    if (measurements) console.log(measurements);
    const { ok } = summarize(result.report);
    stopStarted(started);
    process.exit(ok ? 0 : 1);
  } catch (e) {
    stopStarted(started);
    console.error(`❌ e2e odak ölçeği kontrolü çalıştırılamadı: ${e?.message || e}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
