/* e2e_live_note.mjs — CANLI 3D kadraj satırının gerçek tarayıcıda satır sayısı.
 *
 * Ne yapar: `scripts/e2e_panel_framing.mjs`in başlatıcısını (Vite + Chromium +
 * CDP) AYNEN kullanır, ama sayfada `scripts/e2e_live_note_page.js`i koşturur.
 * O betik CANLI 3D panelini 262 px'e indirir (300 px pencerenin karşılığı) ve
 * `#live-frame-note`un ürettiği tüm cümleleri `Range.getClientRects` ile sayar.
 *
 * Neden: birim testi yalnız karakter bütçesini kilitler ve bütçe garanti
 * değildir (ölçüldü: 129 karakter iki satır, 128 karakter üç satır). "İki
 * satırda kalsın" iddiası ancak gerçek düzende doğrulanabilir.
 *
 * Kullanım:
 *   npm run test:e2e:live-note
 *   npm run test:e2e:live-note -- --url=http://localhost:1442/   (koşan sunucuyu kullan)
 *
 * Genişlikler VARSAYILAN olarak 360 · 320 · 300 px viewportlarıdır (CDP
 * `Emulation.setDeviceMetricsOverride`); 300 px pencerede panel 262 px ve
 * satır 218 px olur — operatörün istediği dar koşul.
 *
 * Çıkış kodu: tüm kontroller geçerse 0, aksi hâlde 1.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  formatReport,
  parseArgs,
  runE2ePanelFraming,
  stopStarted,
  summarize,
} from "./e2e_panel_framing.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Kadraj satırı kontrolünü koştur (başlatıcı paylaşılır). */
export async function runLiveNoteE2e(opts = parseArgs(process.argv.slice(2)), deps = {}) {
  const withViewports = opts.viewports ? opts : { ...opts, viewports: [360, 320, 300] };
  return runE2ePanelFraming(withViewports, {
    ...deps,
    pageScript: deps.pageScript || readFileSync(join(HERE, "e2e_live_note_page.js"), "utf8"),
  });
}

/** Ölçülen genişlikleri rapora ekle (formatReport yalnız `worlds` basıyor). */
export function formatWidths(report = {}) {
  const viewports = report.info?.viewports;
  if (!viewports) return "";
  const rows = Object.entries(viewports).map(([w, m]) =>
    `  viewport ${w} → panel ${m.panelWidth} px · not ${m.noteWidth} px · en uzun ${m.maxLines} satır (${Object.keys(m.rows || {}).length} cümle)`
    + (m.chain ? ` · zincir ${m.chain.join(" < ")}` : ""));
  return ["", "Ölçülen satır düzeni:", ...rows].join("\n");
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const started = { server: null, browser: null };
  try {
    const result = await runLiveNoteE2e(opts, { started });
    console.log("");
    console.log(formatReport(result.report));
    const widths = formatWidths(result.report);
    if (widths) console.log(widths);
    const { ok } = summarize(result.report);
    stopStarted(started);
    process.exit(ok ? 0 : 1);
  } catch (e) {
    stopStarted(started);
    console.error(`❌ e2e kadraj satırı kontrolü çalıştırılamadı: ${e?.message || e}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
