/**
 * uiSweep.mjs — ÇALIŞAN uygulamada (vite dev, localhost:1420) her ana ekranı
 * 1280 ve 1440 px'te açar, GERÇEK kayıtla besler, `scripts/uiAudit.mjs`
 * denetimini koşar ve ekran görüntüsünü diske yazar.
 *
 * Neden ayrı: tek tek elle tıklamak yerine aynı ölçüm her koşumda birebir
 * tekrarlanır; düzeltme ÖNCESİ/SONRASI aynı komutla alınır.
 *
 *   node scripts/uiSweep.mjs --tag=once
 *   node scripts/uiSweep.mjs --tag=sonra
 *
 * Çıktı: screenshots/audit/<tag>/<genişlik>-<ekran>.png + konsolda tablo.
 * Dev sunucu yoksa çıkış 2 (ölçüm YAPILMADI).
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CdpClient, evaluate, waitForTargets } from "./e2e_panel_framing.mjs";

const CANDIDATES = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
];

const BASE = process.env.VOTEX_UI_BASE || "http://localhost:1420/";
const RECORDING = process.env.VOTEX_UI_RECORDING || "/tmp/ui-audit/cihaz-ble-20261124-134339-165.bin";
const SCREENS = ["GÖRÜNTÜ", "CSV VERİ", "ARAÇLAR", "HİBRİT", "CANLI 3D", "3D RADAR", "KAYIT ANALİZİ", "SİSTEM"];
const SLUG = {
  "GÖRÜNTÜ": "goruntu",
  "CSV VERİ": "csv",
  "ARAÇLAR": "araclar",
  "HİBRİT": "hibrit",
  "CANLI 3D": "canli3d",
  "3D RADAR": "radar",
  "KAYIT ANALİZİ": "kayit-analizi",
  "SİSTEM": "sistem",
};

/**
 * ESKİ HÂL CANLANDIRMASI (`--legacy`): ürün kaynağı DEĞİŞMEZ; yalnız bu
 * sayfaya enjekte edilen CSS ile tur başındaki kök punto (14,08 px), tek
 * satırlık gösterge çipleri (değer 3 px'e çöküyordu), 3 px geçiş işareti,
 * dar `#` sütunu ve `nowrap` alt künye geri alınır. Amaç: "önce" ekran
 * görüntülerinde ölçülebilir eski kusuru GERÇEK VERİYLE göstermek.
 */
export const LEGACY_CSS = `
  html { font-size: 14.08px !important; }
  body { font-size: 0.88rem !important; }
  /* Tur başında 0,5–0,58rem olan (7,0–8,2 px) seçiciler */
  #heartbeat-label { font-size: 8.2px !important; }
  .screen-deck-sub { font-size: 7.9px !important; }
  .csv-surface-badge { font-size: 7px !important; }
  .screen-indicator b, .screen-indicator i { font-size: 8.2px !important; }
  .screen-indicator .ind-value { font-size: 8.2px !important; }
  /* Gösterge çipi: ESKİ tek satır (değer kutusu 3–4 px'e çöküyordu) */
  .screen-indicator { flex-wrap: nowrap !important; gap: 3px !important; }
  .screen-indicator .ind-value { flex: 0 1 auto !important; }
  /* Zaman çizelgesi işareti: ESKİ 3 px düğme */
  .recording-transport-mark { width: 3px !important; background: #ffd23f !important; }
  .recording-transport-mark::before { display: none !important; }
  /* Tablo: ESKİ sütun bütçesi + 9 px satır düğmeleri */
  #recording-rows colgroup col:nth-child(1) { width: 13% !important; }
  #recording-rows colgroup col:nth-child(2) { width: 11% !important; }
  #recording-rows colgroup col:nth-child(3) { width: 18% !important; }
  #recording-rows colgroup col:nth-child(4) { width: 8% !important; }
  #recording-rows colgroup col:nth-child(5) { width: 8% !important; }
  #recording-rows colgroup col:nth-child(6) { width: 16% !important; }
  #recording-rows colgroup col:nth-child(7) { width: 10% !important; }
  #recording-rows colgroup col:nth-child(8) { width: 16% !important; }
  .recording-table td:first-child button,
  .recording-table .recording-focus-btn,
  .recording-table .recording-pass-btn,
  .recording-table .recording-reference-btn {
    min-width: 0 !important; min-height: 0 !important; font-size: 9px !important; padding: 0 1px !important;
  }
  /* Alt künye: ESKİ nowrap (320 px'te kırpıyordu) */
  .stage-foot-cell { max-width: none !important; }
  .stage-foot-cell.wide .stage-foot-value { white-space: nowrap !important; }
`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const tag = (process.argv.find((a) => a.startsWith("--tag=")) || "--tag=once").slice(6);
const legacy = process.argv.includes("--legacy");
const widths = (process.env.VOTEX_UI_WIDTHS || "1280,1440").split(",").map(Number);
const browser = CANDIDATES.find((p) => existsSync(p));
if (!browser) {
  console.log("ölçülemedi: Chromium/Chrome bulunamadı");
  process.exit(2);
}

// Denetim modülünü sayfaya enjekte edilebilir hale getir (ESM `export`lerini at).
const auditSource = readFileSync(new URL("./uiAudit.mjs", import.meta.url), "utf8")
  .replace(/export function /g, "function ")
  + "\nwindow.__auditUi = auditUi; window.__auditSummary = auditSummary; 0;";

const outDir = join(process.cwd(), "screenshots", "audit", tag);
mkdirSync(outDir, { recursive: true });

const port = 9500 + Math.floor(Math.random() * 300);
const profile = mkdtempSync(join(tmpdir(), "votex-ui-sweep-"));
const child = spawn(browser, [
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  "--headless=new",
  "--disable-gpu",
  "--no-first-run",
  "--no-default-browser-check",
  "--force-device-scale-factor=1",
  "about:blank",
], { stdio: "ignore" });

let exitCode = 0;
try {
  const target = await waitForTargets(port, 25_000);
  if (!target) throw new Error("CDP sayfası açılmadı");
  const client = await CdpClient.connect(target.webSocketDebuggerUrl);
  const rows = [];
  try {
    await client.send("Runtime.enable");
    await client.send("Page.enable");
    await client.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await client.send("Page.navigate", { url: BASE });
    for (let i = 0; i < 120; i += 1) {
      const ready = await evaluate(client, "document.querySelectorAll('[role=\\\"tab\\\"]').length", 4000).catch(() => 0);
      if (ready === 8) break;
      await sleep(150);
    }
    await evaluate(client, auditSource, 10_000);
    if (legacy) {
      // ESKİ HÂL: yalnız bu sayfaya enjekte edilir; ürün kaynağı değişmez.
      await evaluate(client, `(() => {
        const style = document.createElement('style');
        style.id = 'legacy-emulation';
        style.textContent = ${JSON.stringify(LEGACY_CSS)};
        document.head.appendChild(style);
        return true;
      })()`, 5000);
    }
    // Panel dinleyicileri bağlanmadan dosya verme: kayıt yüklenmiyordu.
    await sleep(1200);

    // GERÇEK kayıt: uygulamanın kendi dosya girişinden (üretim analiz yolu).
    const loaded = await evaluate(client, `(async () => {
      // KAYIT ANALİZİ sekmesi TEMBEL yüklenir: dinleyici ancak sekme açılınca
      // bağlanır (rail.js). Dosyayı vermeden önce sekmeyi aç ve bekle.
      const tab = [...document.querySelectorAll('[role="tab"]')].find((n) => n.textContent.includes('KAYIT ANALİZİ'));
      tab?.click();
      await new Promise((r) => setTimeout(r, 2500));
      const res = await fetch(${JSON.stringify(RECORDING)});
      if (!res.ok) return { ok: false, status: res.status };
      const buf = await res.arrayBuffer();
      const file = new File([buf], 'cihaz-ble-20261124-134339-165.bin', { type: 'application/octet-stream' });
      const input = document.getElementById('recording-file-input');
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      const waitRows = async (limit) => {
        const at = Date.now();
        while (Date.now() - at < limit) {
          if (document.querySelectorAll('#recording-rows tbody tr').length > 0) return true;
          await new Promise((r) => setTimeout(r, 150));
        }
        return false;
      };
      input.dispatchEvent(new Event('change', { bubbles: true }));
      if (!(await waitRows(8000))) {
        input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        await waitRows(8000);
      }
      return { ok: true, bytes: buf.byteLength, rows: document.querySelectorAll('#recording-rows tbody tr').length };
    })()`, 20_000);
    console.log(`kayıt: ${JSON.stringify(loaded)}`);

    for (const width of widths) {
      await client.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(250);
      for (const label of SCREENS) {
        const clicked = await evaluate(client, `(() => {
          const t = [...document.querySelectorAll('[role="tab"]')].find((n) => n.textContent.includes(${JSON.stringify(label)}));
          if (!t) return false;
          t.click();
          return true;
        })()`, 5000);
        if (!clicked) {
          rows.push({ width, label, missing: true });
          continue;
        }
        await sleep(700);
        const audit = await evaluate(client, "window.__auditUi({ maxSamples: 6 })", 20_000);
        const shot = await client.send("Page.captureScreenshot", { format: "png", fromSurface: true });
        const file = join(outDir, `${width}-${SLUG[label]}.png`);
        writeFileSync(file, Buffer.from(shot.data, "base64"));
        // KATLANMIŞ bölümler de denetlenir: varsayılan kapalı fold'lar
        // (ayarlar/araçlar/oturumlar) görünür kusur taşıyabilir.
        await evaluate(client, "document.querySelectorAll('details').forEach((d) => { d.open = true; }); 0", 5000);
        await sleep(450);
        const expanded = await evaluate(client, "window.__auditUi({ maxSamples: 6 })", 20_000);
        await evaluate(client, "document.querySelectorAll('details').forEach((d) => { d.open = false; }); 0", 5000);
        await sleep(200);
        rows.push({ width, label, counts: audit.counts, issues: audit.issues, expanded: expanded.counts, expandedIssues: expanded.issues, file });
      }
    }
  } finally {
    client.close();
  }

  const pad = (v) => String(v).padStart(2);
  console.log(`\n### ${tag} · ${BASE} · gerçek kayıt: ${RECORDING}`);
  console.log("genişlik | ekran           | taşma | kırpık | dışarı | harf | minik | düğme | üst üste | sıkışmış");
  for (const r of rows) {
    if (r.missing) {
      console.log(`${pad(r.width)} | ${r.label} — SEKMESİZ`);
      exitCode = 1;
      continue;
    }
    const c = r.counts;
    console.log(`${pad(r.width)} | ${r.label.padEnd(15)} | ${pad(c.docOverflowX)}    | ${pad(c.clipped)}     | ${pad(c.offscreen)}     | ${pad(c.midWordBreak)}    | ${pad(c.tinyText)}    | ${pad(c.tinyButtons)}    | ${pad(c.overlap)}     | ${pad(c.squeezed)}`);
    const e = r.expanded;
    if (e && (e.docOverflowX || e.clipped || e.offscreen || e.midWordBreak || e.tinyText || e.tinyButtons || e.overlap || e.squeezed)) {
      console.log(`   + açık fold: taşma ${e.docOverflowX} · kırpık ${e.clipped} · dışarı ${e.offscreen} · harf ${e.midWordBreak} · minik ${e.tinyText} · düğme ${e.tinyButtons} · üst üste ${e.overlap} · sıkışmış ${e.squeezed}`);
    }
    const detail = r.issues;
    for (const [key, list] of Object.entries(detail)) {
      if (!Array.isArray(list) || list.length === 0) continue;
      for (const item of list.slice(0, 3)) {
        console.log(`   ✗ ${key}: ${JSON.stringify(item)}`);
      }
    }
    for (const [key, list] of Object.entries(r.expandedIssues || {})) {
      if (!Array.isArray(list) || list.length === 0) continue;
      for (const item of list.slice(0, 2)) {
        console.log(`   ✗ açık ${key}: ${JSON.stringify(item)}`);
      }
    }
  }
  writeFileSync(join(outDir, "audit.json"), JSON.stringify({ tag, legacy, base: BASE, recording: RECORDING, rows }, null, 2));
} catch (err) {
  console.error(`ölçüm hatası: ${err?.message || err}`);
  exitCode = 3;
} finally {
  try {
    if (process.platform === "win32" && child.pid) {
      spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      child.kill();
    }
  } catch { /* yok say */ }
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
  } catch { /* kilitli geçici profil */ }
}
process.exit(exitCode);
