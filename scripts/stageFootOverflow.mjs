/**
 * stageFootOverflow.mjs — ALT KÜNYENİN gerçek yerleşimini ölçer.
 *
 * Neden tarayıcı: test ortamı sahte DOM'dur (`globalThis.document` elle kurulur),
 * orada genişlik/yükseklik YOKTUR — `getBoundingClientRect()` her zaman 0 döner,
 * yani "taşmıyor" iddiası orada kurulamaz. Bu sonda gerçek `ui/styles.css`i ve
 * ÜRETİM markup'ını (`ui/ui/stageHud.js` içindeki `.stage-foot` bloğu) Chromium'a
 * yükler, en kötü durum metinlerini basar ve ÖLÇER:
 *
 *   - `clipped`     : değer kutusunda metin kırpılıyor mu (`scrollWidth > clientWidth`)
 *   - `spillsViewer`: hücre tuvalin dışına çıkıyor mu (sol < 0 ya da sağ > tuval)
 *   - `footOverflow`: hücre şeridin kendi kutusundan taşıyor mu (`scrollWidth > clientWidth`)
 *
 * Markup kopyalanmaz: `stageHud.js` kaynağından çıkarılır (kopya sürüklenmesin).
 * Tarayıcı yoksa `null` döner — "geçti" DENMEZ.
 */
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const HUDSRC = new URL("../ui/ui/stageHud.js", import.meta.url);
const CSS = new URL("../ui/styles.css", import.meta.url);

/** En kötü durum: dört sınıf × üç haneli sayı + en uzun olasılık sözcüğü. */
export const WORST_TEXT = {
  "stage-depth-readout": "999,9 m",
  "stage-foot-distance": "999,9 m",
  "stage-foot-view": "999,9°",
  "stage-foot-targets": "999 tünel · 999 metal · 999 oda · 999 mezar",
  "stage-foot-precious": "ölçülmedi",
};

const CANDIDATES = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

/** İlk bulunan Chromium yolunu döndürür; yoksa `null`. */
export function findBrowser() {
  return CANDIDATES.find((path) => existsSync(path)) || null;
}

/** Üretim markup'ı: `stageHud.js` içindeki `.stage-foot` bloğu (kopya yok). */
export function stageFootMarkup() {
  const source = readFileSync(HUDSRC, "utf8");
  const match = source.match(/<div class="stage-foot" id="stage-foot">[\s\S]*?<\/div>/);
  if (!match) throw new Error("stageHud.js içinde .stage-foot markup'ı bulunamadı");
  return match[0];
}

function probeHtml(markup, width) {
  const css = pathToFileURL(CSS.pathname.replace(/^\/([A-Za-z]:)/, "$1")).href;
  return `<!doctype html>
<html><head><meta charset="utf-8">
<link rel="stylesheet" href="${css}">
<style>
  html, body { margin: 0; padding: 0; background: #000; }
  #viewer { position: relative; width: ${width}px; height: 480px; overflow: hidden; }
</style>
</head><body>
<div id="viewer">${markup}</div>
<pre id="probe">pending</pre>
<script>
  const text = ${JSON.stringify(WORST_TEXT)};
  for (const [id, value] of Object.entries(text)) {
    const el = document.getElementById(id);
    if (!el) throw new Error("HUD hücresi yok: " + id);
    el.textContent = value;
  }
  const viewer = document.getElementById("viewer");
  const foot = document.getElementById("stage-foot");
  const vw = viewer.getBoundingClientRect().width;
  const cells = Array.from(foot.querySelectorAll(".stage-foot-cell")).map((cell) => {
    const r = cell.getBoundingClientRect();
    const value = cell.querySelector(".stage-foot-value");
    const v = value.getBoundingClientRect();
    return {
      id: value.id,
      left: Math.round(r.left * 10) / 10,
      right: Math.round(r.right * 10) / 10,
      width: Math.round(r.width * 10) / 10,
      valueClient: value.clientWidth,
      valueScroll: value.scrollWidth,
      valueRight: Math.round(v.right * 10) / 10,
      clipped: value.scrollWidth > value.clientWidth + 1,
      spillsViewer: r.left < -0.5 || r.right > vw + 0.5,
    };
  });
  const result = {
    width: ${width},
    viewer: Math.round(vw * 10) / 10,
    footWidth: Math.round(foot.getBoundingClientRect().width * 10) / 10,
    footClient: foot.clientWidth,
    footScroll: foot.scrollWidth,
    footOverflow: foot.scrollWidth > foot.clientWidth + 1,
    cells,
    clipped: cells.some((c) => c.clipped),
    spillsViewer: cells.some((c) => c.spillsViewer),
  };
  document.getElementById("probe").textContent = JSON.stringify(result);
</script>
</body></html>`;
}

function runBrowser(browser, file, width) {
  const profile = mkdtempSync(join(tmpdir(), "votex-foot-"));
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    `--user-data-dir=${profile}`,
    `--window-size=${width},600`,
    "--virtual-time-budget=2000",
    "--dump-dom",
    pathToFileURL(file).href,
  ];
  return new Promise((resolve) => {
    execFile(browser, args, { timeout: 30_000, maxBuffer: 8 * 1024 * 1024 }, (error, stdout) => {
      rmSync(profile, { recursive: true, force: true });
      resolve({ error, stdout: String(stdout ?? "") });
    });
  });
}

/**
 * Verilen tuval genişliklerinde ölçer.
 * @returns {Promise<null|{browser:string, widths:number[], results:object[]}>}
 *   Tarayıcı yoksa `null` (çağıran "ölçülemedi" der, geçti saymaz).
 */
export async function measureStageFoot({ widths = [320, 360, 412, 480], browser = findBrowser() } = {}) {
  if (!browser) return null;
  const markup = stageFootMarkup();
  const dir = mkdtempSync(join(tmpdir(), "votex-foot-"));
  const results = [];
  try {
    for (const width of widths) {
      const file = join(dir, `foot-${width}.html`);
      writeFileSync(file, probeHtml(markup, width), "utf8");
      const { error, stdout } = await runBrowser(browser, file, width);
      const match = stdout.match(/<pre id="probe">([\s\S]*?)<\/pre>/);
      if (!match) {
        throw new Error(
          `tarayıcı ölçüm vermedi (${width}px): ${error ? error.message : "pre yok"}`,
        );
      }
      results.push(JSON.parse(match[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&")));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return { browser, widths, results };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = await measureStageFoot({ widths: [320, 360, 412, 480, 640] });
  if (!out) {
    console.log("ölçülemedi: Chromium/Chrome bulunamadı");
    process.exit(2);
  }
  for (const r of out.results) {
    console.log(
      `\n${r.width}px · şerit ${r.footWidth}/${r.footClient} · taşma=${r.footOverflow} · ` +
        `kırpma=${r.clipped} · tuval dışı=${r.spillsViewer}`,
    );
    for (const c of r.cells) {
      console.log(
        `  ${c.id.padEnd(20)} ${String(c.width).padStart(7)}px  ` +
          `sol ${String(c.left).padStart(6)} · sağ ${String(c.right).padStart(6)} · ` +
          `metin ${c.valueScroll}/${c.valueClient}${c.clipped ? " KIRPIK" : ""}${c.spillsViewer ? " TAŞTI" : ""}`,
      );
    }
  }
  process.exit(0);
}
