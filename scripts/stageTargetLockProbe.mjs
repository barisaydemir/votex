/* stageTargetLockProbe.mjs — sağ üst kilit rozetinin GERÇEK tarayıcı ölçümü.
 *
 * Ne yapar: Vite dev sunucusunu (gerekirse) ve bir Chromium'u ayağa kaldırır,
 * uygulamayı açar, `scripts/stageTargetLockProbePage.js` betiğini CDP
 * `Runtime.evaluate` ile SAYFA İÇİNDE koşturur ve kontrol listesini basar.
 * Her genişlik (varsayılan 420 · 760 · 1400 px) ayrı ölçülür: dar panelde
 * sarma/çakışma ancak gerçek yerleşimle görülür (jsdom yerleşim hesaplamaz).
 *
 * Kullanım:
 *   npm run test:e2e:stage-lock
 *   npm run test:e2e:stage-lock -- --viewports=380,760,1440
 *   npm run test:e2e:stage-lock -- --headed --screenshot=reports/canli-sinyal/rozet.png
 *
 * Çıkış kodu: tüm kontroller geçerse 0, aksi hâlde 1.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";

import {
  CdpClient,
  browserCandidates,
  cdpTargets,
  evaluate,
  formatReport,
  summarize,
  waitForServer,
  waitForTargets,
} from "./e2e_panel_framing.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

/** Argümanlar: --url / --port / --viewports / --screenshot / --no-launch / --no-server / --headed. */
export function parseProbeArgs(argv = []) {
  const opts = {
    url: "http://127.0.0.1:1420/",
    port: 9334,
    viewports: [420, 760, 1400],
    launch: true,
    server: true,
    headed: false,
    timeoutMs: 180_000,
  };
  for (const raw of argv) {
    const arg = String(raw);
    if (arg.startsWith("--url=")) opts.url = arg.slice(6);
    else if (arg.startsWith("--port=")) {
      const p = Number(arg.slice(7));
      if (Number.isFinite(p) && p > 0) opts.port = p;
    } else if (arg.startsWith("--viewports=")) {
      const widths = arg.slice(12).split(",").map((w) => Number(w.trim())).filter((w) => Number.isFinite(w) && w >= 320);
      if (widths.length) opts.viewports = widths;
    } else if (arg.startsWith("--screenshot=")) opts.screenshot = arg.slice(13);
    else if (arg === "--no-launch") opts.launch = false;
    else if (arg === "--no-server") opts.server = false;
    else if (arg === "--headed") opts.headed = true;
  }
  return opts;
}

function stopStarted(started, platform = process.platform) {
  for (const key of ["browser", "server"]) {
    const child = started?.[key];
    if (!child || child.killed) continue;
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
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function runStageTargetLockProbe(opts = parseProbeArgs(process.argv.slice(2)), deps = {}) {
  const log = deps.log || ((line) => console.log(line));
  const pageScript = deps.pageScript || readFileSync(join(HERE, "stageTargetLockProbePage.js"), "utf8");
  const started = deps.started || { server: null, browser: null };

  // 1) Dev sunucusu (gerçek uygulama sayfası)
  const url = opts.url;
  if (!(await waitForServer(url, opts.server ? 1500 : 5000))) {
    if (!opts.server) throw new Error(`dev sunucusu yok ve --no-server verildi: ${url}`);
    log(`🔵 Vite dev sunucusu başlatılıyor: ${url}`);
    const child = spawn("npm", ["run", "dev:vite"], { cwd: ROOT, shell: true, stdio: "ignore" });
    started.server = child;
    if (!(await waitForServer(url, 60_000))) throw new Error(`Vite dev sunucusu açılamadı: ${url}`);
  } else {
    log(`🔵 Dev sunucusu hazır: ${url}`);
  }

  // 2) Tarayıcı + CDP hedefi
  const existing = (await cdpTargets(opts.port)).find((t) => t.type === "page");
  let target = existing || null;
  if (!target) {
    if (!opts.launch) throw new Error(`CDP portunda sayfa yok (${opts.port}) ve --no-launch verildi`);
    const candidates = browserCandidates();
    if (!candidates.length) {
      throw new Error(
        "Chromium bulunamadı — VOTEX_E2E_BROWSER ile yol ver ya da tarayıcıyı "
        + `--remote-debugging-port=${opts.port} ile başlat ve --no-launch kullan`,
      );
    }
    const bin = candidates[0];
    const args = [
      `--remote-debugging-port=${opts.port}`,
      `--user-data-dir=${join(tmpdir(), `votex-stage-lock-${process.pid}`)}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--enable-unsafe-swiftshader",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--window-size=1500,900",
    ];
    if (!opts.headed) args.push("--headless=new");
    log(`🔵 Tarayıcı başlatılıyor: ${bin}${opts.headed ? "" : " (headless)"}`);
    started.browser = spawn(bin, [...args, url], { stdio: "ignore" });
    target = await waitForTargets(opts.port, 30_000);
    if (!target) throw new Error("tarayıcı açıldı ama CDP sayfası bulunamadı");
  } else {
    log(`🔵 Var olan tarayıcıya bağlanıldı (port ${opts.port})`);
  }

  const client = await CdpClient.connect(target.webSocketDebuggerUrl);
  try {
    await client.send("Runtime.enable");
    await client.send("Page.enable");
    const currentUrl = target.url || "";
    if (currentUrl && !currentUrl.startsWith(url.replace(/\/$/, ""))) {
      log(`🔵 Sayfa açılıyor: ${url}`);
      await client.send("Page.navigate", { url });
      await wait(1500);
    }
    // Uygulama YÜKLENENE kadar bekle: CDP hedefi sayfanın hazır olduğu anlamına
    // gelmez (rail düğmesi yoksa değerlendirme boş modül döndürür).
    const bootT0 = Date.now();
    let ready = null;
    while (Date.now() - bootT0 < 30_000) {
      try {
        ready = await evaluate(
          client,
          "({ ready: document.readyState, rail: document.querySelectorAll('#votex-ray .vr-btn').length, viewer: !!document.getElementById('viewer') })",
          15_000,
        );
      } catch {
        ready = null;
      }
      if (ready?.viewer) break;
      await wait(400);
    }
    if (!ready?.viewer) {
      throw new Error(`uygulama yüklenmedi (#viewer yok, readyState=${ready?.ready ?? "bilinmiyor"})`);
    }

    const merged = { checks: [], info: { viewports: {} }, errors: [] };
    let first = true;
    for (const width of opts.viewports) {
      // Her genişlik TEZE SAYFA: önceki ölçümün HUD durumu/kilitleri taşınmaz
      // (760/1400'de gizli HUD 0×0 okuyordu — ölçüm kendi kendini bozuyordu).
      if (!first) {
        await client.send("Page.navigate", { url });
        await wait(2200);
        const t0 = Date.now();
        let ok = false;
        while (Date.now() - t0 < 30_000) {
          try {
            const st = await evaluate(client, "({ viewer: !!document.getElementById('viewer'), ready: document.readyState })", 10_000);
            if (st?.viewer) { ok = true; break; }
          } catch { /* henüz yükleniyor */ }
          await wait(400);
        }
        if (!ok) merged.errors.push(`[${width}px] sayfa yeniden yüklenmedi`);
      }
      first = false;
      await client.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: Number(opts.height) || 760,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await wait(500);
      const rep = await evaluate(client, pageScript, opts.timeoutMs);
      const tag = `${width}px`;
      merged.info.viewports[tag] = rep?.info || {};
      for (const c of rep?.checks || []) merged.checks.push({ ...c, name: `[${tag}] ${c.name}` });
      for (const e of rep?.errors || []) merged.errors.push(`[${tag}] ${e}`);
      if (opts.screenshot) {
        const shot = await client.send("Page.captureScreenshot", { format: "png" });
        mkdirSync(dirname(opts.screenshot), { recursive: true });
        writeFileSync(opts.screenshot.replace(".png", `-${width}.png`), Buffer.from(shot.data, "base64"));
        log(`📸 ekran görüntüsü: ${opts.screenshot.replace(".png", `-${width}.png`)}`);
      }
    }
    await client.send("Emulation.clearDeviceMetricsOverride");
    return { report: merged, started };
  } finally {
    client.close();
  }
}

async function main() {
  const opts = parseProbeArgs(process.argv.slice(2));
  const started = { server: null, browser: null };
  try {
    const { report } = await runStageTargetLockProbe(opts, { started });
    console.log("");
    console.log(formatReport(report));
    const layout = report.info.viewports || {};
    for (const [tag, info] of Object.entries(layout)) {
      const l = info.layout || {};
      const b = l.badge || {};
      const c = l.compass || {};
      const r = l.rail || {};
      console.log(
        `  ${tag}: rozet ${Math.round(b.w || 0)}×${Math.round(b.h || 0)} · pusula alt ${Math.round(c.bottom || 0)}`
        + ` · cetvel sağ ${Math.round(r.right || 0)} · taşma ${l.overflow} px · yazı "${l.text || ""}"`,
      );
      const nodes = info.nodes || {};
      for (const [kind, list] of Object.entries(nodes)) {
        for (const n of list || []) {
          console.log(
            `    ${tag} ${kind}: #${n.id || "-"} .${String(n.cls).split(" ").join(".")}`
            + ` top ${n.top} · alt ${n.bottom} · sol ${n.left} · sağ ${n.right} · ${n.display}`,
          );
        }
      }
    }
    stopStarted(started);
    process.exit(summarize(report).ok ? 0 : 1);
  } catch (error) {
    stopStarted(started);
    console.error(`❌ kilit rozeti ölçümü çalıştırılamadı: ${error?.message || error}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
