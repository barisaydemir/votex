/**
 * screenLayoutRender.mjs — 1280 / 1440 px YERLEŞİMİNİ GERÇEK CHROMIUM'DA ÖLÇER.
 *
 * Neden ayrı: `ui/app/screenLayout.js` bir BÜTÇE MODELİDİR (CSS sayılarıyla
 * hesap). "Taşma yok" iddiası ancak gerçek yerleşimde `scrollWidth` /
 * `getBoundingClientRect` okunarak kanıtlanır. Bu sonda:
 *
 *   1. `ui/styles.css`i olduğu gibi yükler,
 *   2. ÜRETİM markup'ını `index.html`ten çıkarır — kopya yok:
 *        · `#screen-record-group` (kayıt destesi + katlanır kayıt kartı)
 *        · `#live-indicators` kabı + `screenIndicators.indicatorRow()` modelinden
 *          basılan beş çip (kanonik sıra/etiket üretimden),
 *        · `#intel-recording` (KAYIT ANALİZİ sonuç paneli); tablo satırları
 *          ÇAĞIRANDAN gelir (test panelin GERÇEK `#recording-rows` HTML'ini
 *          üretip buraya verir),
 *   3. görünüm alanını CDP `Emulation` ile TAM 1280 / 1440 px yapar,
 *   4. sayfa · panel · gösterge şeridi · deste başlığı · tablo · HER HÜCRE için
 *      yatay taşma ve kırpılma ölçer.
 *
 * Tarayıcı yoksa `null` döner — "geçti" DENMEZ (çağıran atlar ve gerekçe yazar).
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { indicatorRow } from "../ui/app/screenIndicators.js";
import { CdpClient, evaluate, waitForTargets } from "./e2e_panel_framing.mjs";

const INDEX = new URL("../index.html", import.meta.url);
const CSS = new URL("../ui/styles.css", import.meta.url);

const CANDIDATES = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

/** İlk bulunan Chromium/Chrome yolu; yoksa `null`. */
export function findBrowser() {
  return CANDIDATES.find((path) => existsSync(path)) || null;
}

/**
 * `<div …>` açılışından dengeli kapanışa kadar olan ÜRETİM dilimini al.
 */
export function balancedDivSlice(html, opener) {
  const start = html.indexOf(opener);
  if (start < 0) throw new Error(`üretim markup'ı bulunamadı: ${opener}`);
  const re = /<div\b|<\/div>/g;
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[0] === "</div>" ? -1 : 1;
    if (depth === 0) return html.slice(start, m.index + m[0].length);
  }
  throw new Error(`kapanmayan div: ${opener}`);
}

const esc = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

/** Üretim destesi (kayıt destesi + katlanır kayıt kartı) — `index.html`ten. */
export function deckMarkup(html = readFileSync(INDEX, "utf8")) {
  return balancedDivSlice(html, '<div id="screen-record-group"');
}

/**
 * KAYIT ANALİZİ sağ paneli — `index.html`ten; tablo satırları `tableHtml` ile
 * `#recording-rows` yuvasına yazılır (panel kendi HTML'ini üretir).
 */
export function intelMarkup(tableHtml = "", html = readFileSync(INDEX, "utf8")) {
  const slice = balancedDivSlice(html, '<div id="intel-recording"');
  const slot = '<div id="recording-rows" style="margin-top:0.3rem;"></div>';
  if (!slice.includes(slot)) throw new Error("index.html: #recording-rows yuvası değişmiş");
  return slice.replace(slot, `<div id="recording-rows">${tableHtml}</div>`);
}

/** En kötü durum gösterge metinleri (kutu taşarsa burada taşar). */
export const WORST_INDICATORS = Object.freeze({
  source: { state: "ok", text: "dosya", title: "kayıt dosyası açıldı" },
  record: { state: "ok", text: "1024 KB", title: "kayıt okundu" },
  replay: { state: "live", text: "oynatılıyor", title: "3B cihaz izi oynuyor" },
  analysis: { state: "ok", text: "tamam", title: "analiz bitti" },
  findings: { state: "warn", text: "128 tespit", title: "tespit listesi" },
});

/** Beş çip — kabuk `paintIndicators` ile AYNI (i · b · .ind-value). */
export function indicatorChipsHtml(values = WORST_INDICATORS) {
  return indicatorRow(values).map((chip) => (
    `<span class="screen-indicator" data-indicator="${esc(chip.key)}" data-state="${esc(chip.state)}"`
    + ` title="${esc(chip.title)}" aria-label="${esc(`${chip.label}: ${chip.text}`)}">`
    + `<i aria-hidden="true">${esc(chip.icon)}</i><b>${esc(chip.label)}</b>`
    + `<span class="ind-value">${esc(chip.text)}</span></span>`
  )).join("");
}

/**
 * Ölçüm ifadesi — sayfada koşar, sonucu DEĞER olarak döndürür (CDP).
 * Hücre kırpılması `scrollWidth > clientWidth` VE çocuk kutularının hücre
 * dolgu kutusu dışına çıkmasıyla ölçülür.
 */
export const MEASURE_EXPRESSION = `(() => {
  const round = (n) => Math.round(Number(n) * 100) / 100;
  const box = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      width: round(r.width),
      client: el.clientWidth,
      scroll: el.scrollWidth,
      overflow: el.scrollWidth > el.clientWidth + 1,
    };
  };
  const cellOf = (cell) => {
    const style = getComputedStyle(cell);
    const padL = parseFloat(style.paddingLeft) || 0;
    const padR = parseFloat(style.paddingRight) || 0;
    const r = cell.getBoundingClientRect();
    const left = r.left + padL - 0.5;
    const right = r.right - padR + 0.5;
    let childrenOutside = false;
    for (const child of cell.children) {
      const b = child.getBoundingClientRect();
      if (b.width > 0 && (b.left < left - 0.5 || b.right > right + 0.5)) childrenOutside = true;
    }
    return {
      col: cell.cellIndex,
      head: cell.tagName === "TH",
      text: (cell.textContent || "").trim().slice(0, 40),
      width: round(r.width),
      height: round(r.height),
      client: cell.clientWidth,
      scroll: cell.scrollWidth,
      clipped: cell.scrollWidth > cell.clientWidth + 1,
      childrenOutside,
    };
  };
  const doc = document.documentElement;
  const cells = Array.from(document.querySelectorAll(".recording-table th, .recording-table td")).map(cellOf);
  const chips = Array.from(document.querySelectorAll(".screen-indicator")).map((chip) => {
    const value = chip.querySelector(".ind-value");
    return {
      key: chip.dataset.indicator,
      width: round(chip.getBoundingClientRect().width),
      client: chip.clientWidth,
      scroll: chip.scrollWidth,
      overflow: chip.scrollWidth > chip.clientWidth + 1,
      valueClient: value ? value.clientWidth : 0,
      valueScroll: value ? value.scrollWidth : 0,
      valueEllipsis: value ? value.scrollWidth > value.clientWidth + 1 : false,
    };
  });
  return {
    width: innerWidth,
    height: innerHeight,
    page: {
      client: doc.clientWidth,
      scroll: doc.scrollWidth,
      overflow: doc.scrollWidth > doc.clientWidth + 1,
    },
    layout: box(document.querySelector(".layout")),
    leftPanel: box(document.getElementById("panel-ops")),
    rightPanel: box(document.getElementById("panel-intel")),
    indicators: box(document.getElementById("live-indicators")),
    deck: box(document.querySelector(".screen-deck-head")),
    deckGroup: box(document.getElementById("screen-record-group")),
    intel: box(document.getElementById("intel-recording")),
    rows: box(document.getElementById("recording-rows")),
    table: box(document.querySelector(".recording-table")),
    chips,
    cells,
    clippedCells: cells.filter((c) => c.clipped || c.childrenOutside).length,
  };
})()`;

/**
 * Sonda sayfası — gerçek CSS + gerçek markup, `.layout` gerçek ızgarası.
 * Sol = operasyon paneli (deste + gösterge), sağ = `#panel-intel` (sonuç).
 */
export function probeHtml({ tableHtml = "", css = readFileSync(CSS, "utf8") } = {}) {
  const html = readFileSync(INDEX, "utf8");
  return `<!doctype html>
<html><head><meta charset="utf-8">
<style>${css}</style>
<style>
  html, body { margin: 0; padding: 0; height: 100%; background: #05080c; }
  body { display: flex; flex-direction: column; }
  .layout { height: 100%; }
</style>
</head><body>
<div class="layout">
  <section class="panel panel-ops" id="panel-ops">
    ${deckMarkup(html)}
    <div class="screen-indicators" id="live-indicators" data-indicators="live">${indicatorChipsHtml()}</div>
  </section>
  <main id="panel-stage"></main>
  <section class="panel panel-intel" id="panel-intel">
    ${intelMarkup(tableHtml, html)}
  </section>
</div>
</body></html>`;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function stopBrowser(child, platform = process.platform) {
  if (!child || child.killed) return;
  try {
    if (platform === "win32" && child.pid) {
      spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      child.kill();
    }
  } catch {
    /* yok say */
  }
}

/**
 * Verilen genişliklerde GERÇEK yerleşimi ölç (görünüm alanı CDP ile tam ayarlı).
 * @returns {Promise<null|{results:object[]}>} tarayıcı yoksa `null`.
 */
export async function measureScreenLayout({
  widths = [1280, 1440],
  tableHtml = "",
  browser = findBrowser(),
  timeoutMs = 25_000,
  screenshotDir = null,
} = {}) {
  if (!browser) return null;
  const css = readFileSync(CSS, "utf8");
  const dir = mkdtempSync(join(tmpdir(), "votex-layout-"));
  const profile = mkdtempSync(join(tmpdir(), "votex-layout-profile-"));
  const port = 9400 + Math.floor(Math.random() * 400);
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
  const results = [];
  try {
    const target = await waitForTargets(port, timeoutMs);
    if (!target) throw new Error("CDP sayfası açılmadı");
    const client = await CdpClient.connect(target.webSocketDebuggerUrl);
    try {
      await client.send("Runtime.enable");
      await client.send("Page.enable");
      for (const width of widths) {
        const file = join(dir, `layout-${width}.html`);
        writeFileSync(file, probeHtml({ tableHtml, css }), "utf8");
        await client.send("Emulation.setDeviceMetricsOverride", {
          width,
          height: 900,
          deviceScaleFactor: 1,
          mobile: false,
        });
        await client.send("Page.navigate", { url: pathToFileURL(file).href });
        const readyAt = Date.now();
        let ready = "";
        while (Date.now() - readyAt < timeoutMs) {
          ready = await evaluate(client, "document.readyState", 5000).catch(() => "");
          if (ready === "complete") break;
          await sleep(100);
        }
        if (ready !== "complete") throw new Error(`sayfa yüklenmedi (${width}px): ${ready || "bilinmiyor"}`);
        // Yerleşim senkron; bir kare bekle (font/scrollbar otursun).
        await sleep(120);
        const measured = await evaluate(client, MEASURE_EXPRESSION, timeoutMs);
        // KAYIT KATEGORİSİ EKRANI: panelin kendisi (340 px dar panel) kırpılır.
        if (screenshotDir) {
          const box = await evaluate(client, `(() => {
            const el = document.getElementById("panel-intel");
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width, height: r.height };
          })()`, timeoutMs).catch(() => null);
          if (box?.width > 0) {
            const shot = await client.send("Page.captureScreenshot", {
              format: "png",
              clip: { x: box.x, y: box.y, width: box.width, height: Math.min(box.height, 880), scale: 1.5 },
            }).catch(() => null);
            if (shot?.data) {
              mkdirSync(screenshotDir, { recursive: true });
              const path = join(screenshotDir, `kayit-kategori-${width}.png`);
              writeFileSync(path, Buffer.from(shot.data, "base64"));
              measured.screenshot = path;
            }
          }
        }
        results.push(measured);
      }
    } finally {
      client.close();
    }
  } finally {
    stopBrowser(child);
    // Windows: kapanan tarayıcının profil kilidi birkaç yüz ms sürebilir.
    // Temizlik ÖLÇÜMÜ düşürmemeli (geçici klasör, kalırsa da zarar yok).
    for (const target of [profile, dir]) {
      try {
        rmSync(target, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
      } catch {
        /* yok say: kilitli geçici profil */
      }
    }
  }
  return { results };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const tableArg = process.argv.find((arg) => arg.startsWith("--table="));
  const tableHtml = tableArg ? readFileSync(tableArg.slice(8), "utf8") : "";
  const out = await measureScreenLayout({ tableHtml });
  if (!out) {
    console.log("ölçülemedi: Chromium/Chrome bulunamadı");
    process.exit(2);
  }
  for (const r of out.results) {
    console.log(
      `\n${r.width}px · sayfa ${r.page.scroll}/${r.page.client} taşma=${r.page.overflow}`
      + ` · sol ${r.leftPanel?.width} sağ ${r.rightPanel?.width}`
      + ` · şerit ${r.indicators?.scroll}/${r.indicators?.client}`
      + ` · tablo ${r.table?.scroll}/${r.table?.client}`
      + ` · kırpık hücre=${r.clippedCells}/${r.cells.length}`,
    );
    for (const c of r.cells.filter((cell) => cell.clipped || cell.childrenOutside)) {
      console.log(`  ✗ sütun ${c.col} "${c.text}" metin ${c.scroll}/${c.client} dışta=${c.childrenOutside}`);
    }
  }
  process.exit(0);
}
