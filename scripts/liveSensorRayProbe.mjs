/* liveSensorRayProbe.mjs — CANLI 3D: sensör ucu ışını · cihaz–obje yakınlığı ·
 * yapı kalıcılığının GERÇEK Vite dev sayfasındaki ölçümü.
 *
 * Ne yapar: köprüyü (:1422) ve Vite dev sayfasını (:1420) ayağa kaldırır; başsız
 * Chromium'u yazılım WebGL ile açar; sayfayı TEK normal yüklemeyle açar; operatör
 * gibi CANLI 3D sekmesine tıklar (elle `setModule`/`bindLivePanel` YOK); noktaları
 * köprüye NODE'dan basar (`/publish`, geri döngü). Ölçüm:
 *   FAZ 1 — ışın grubu + metre + yakınlık metni (seçimden sonra).
 *   FAZ 2 — obje yok taramaları altında satır/gövdenin kaç saniye kaldığı.
 *
 * Kullanım: `npm run test:e2e:live-sensor-ray [-- --headed]`
 * Çıkış: tüm kontroller geçerse 0; ham satırlar stdout'a yazılır.
 */
import { spawn } from "node:child_process";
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
  stopStarted,
  summarize,
  waitForServer,
  waitForTargets,
} from "./e2e_panel_framing.mjs";
import { parseLiveProbeArgs, publishPoints } from "./stageTargetLockLiveProbe.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** 12×6 m tarama (0,25 m aralık), tepe 420 nT — obje sahnede. */
export function scanPoints(dip, { peak = 420, sigma = 0.7, noise = 6, spanX = 12, spanY = 6 } = {}) {
  const points = [];
  let seed = 7;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648 - 0.5;
  };
  for (let x = 0; x <= spanX; x += 0.25) {
    for (let y = 0; y <= spanY; y += 0.25) {
      const d2 = (x - dip.x) ** 2 + (y - dip.y) ** 2;
      const magnetic = 100 + noise * rand() + peak * Math.exp(-d2 / (2 * sigma * sigma));
      points.push({ x: +x.toFixed(2), y: +y.toFixed(2), magnetic: +magnetic.toFixed(1) });
    }
  }
  return points;
}

/** Obje yok taraması: tepe yok, yalnız taban + gürültü (gövde sahneden kalkar). */
export function flatScanPoints({ noise = 6, spanX = 12, spanY = 6 } = {}) {
  const points = [];
  let seed = 11;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648 - 0.5;
  };
  for (let x = 0; x <= spanX; x += 0.25) {
    for (let y = 0; y <= spanY; y += 0.25) {
      points.push({ x: +x.toFixed(2), y: +y.toFixed(2), magnetic: +(100 + noise * rand()).toFixed(1) });
    }
  }
  return points;
}

async function publishFlatScan(relayUrl) {
  return publishPoints(relayUrl, flatScanPoints(), "ölçüm: obje yok (kalıcılık turu)");
}

export async function runSensorRayProbe(opts, deps = {}) {
  const log = deps.log || ((line) => console.log(line));
  const publish = deps.publish || publishPoints;
  const pageScript = readFileSync(join(HERE, "liveSensorRayProbePage.js"), "utf8");
  const started = { server: null, browser: null, relay: null };

  if (!(await waitForServer(opts.relayUrl, opts.server ? 1200 : 4000))) {
    if (!opts.server) throw new Error(`köprü yok: ${opts.relayUrl}`);
    log(`🔵 Köprü başlatılıyor (port ${opts.relayPort})…`);
    started.relay = spawn("node", ["scripts/liveRelay.mjs"], {
      cwd: ROOT,
      shell: true,
      stdio: "ignore",
      env: { ...process.env, VOTEX_RELAY_PORT: String(opts.relayPort) },
    });
    if (!(await waitForServer(opts.relayUrl, 30_000))) throw new Error("köprü açılamadı");
  }
  if (!(await waitForServer(opts.url, opts.server ? 1200 : 4000))) {
    if (!opts.server) throw new Error(`dev sunucusu yok: ${opts.url}`);
    log(`🔵 Vite dev sunucusu başlatılıyor: ${opts.url}`);
    started.server = spawn("npm", ["run", "dev:vite"], { cwd: ROOT, shell: true, stdio: "ignore" });
    if (!(await waitForServer(opts.url, 60_000))) throw new Error("Vite dev sunucusu açılamadı");
  }

  let target = (await cdpTargets(opts.port)).find((t) => t.type === "page") || null;
  if (!target) {
    if (!opts.launch) throw new Error(`CDP sayfası yok (${opts.port})`);
    const candidates = browserCandidates();
    if (!candidates.length) {
      throw new Error("Chromium bulunamadı — VOTEX_E2E_BROWSER ile yol ver");
    }
    const args = [
      `--remote-debugging-port=${opts.port}`,
      `--user-data-dir=${join(tmpdir(), `votex-ray-${process.pid}`)}`,
      "--no-first-run", "--no-default-browser-check", "--disable-extensions",
      "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
      "--window-size=1400,950",
    ];
    if (!opts.headed) args.push("--headless=new");
    log(`🔵 Tarayıcı başlatılıyor: ${candidates[0]}${opts.headed ? "" : " (headless)"}`);
    started.browser = spawn(candidates[0], [...args, `${opts.url}?run=${Date.now()}`], { stdio: "ignore" });
    target = await waitForTargets(opts.port, 30_000);
    if (!target) throw new Error("tarayıcı açıldı ama CDP sayfası bulunamadı");
  }

  const client = await CdpClient.connect(target.webSocketDebuggerUrl);
  const pageErrors = [];
  const exceptions = [];
  const flatPublish = { timer: null, sent: 0, failed: 0 };
  try {
    await client.send("Runtime.enable");
    await client.send("Page.enable");
    client.on("Runtime.exceptionThrown", (p) => {
      const text = String(p?.exceptionDetails?.exception?.description || p?.exceptionDetails?.text || "");
      if (text) exceptions.push(text.split("\n").slice(0, 2).join(" · ").slice(0, 300));
    });
    client.on("Runtime.consoleAPICalled", (p) => {
      if (p?.type !== "error") return;
      const text = (p?.args || []).map((a) => String(a?.value ?? a?.description ?? "")).join(" ").slice(0, 300);
      if (text) pageErrors.push(`[error] ${text}`);
    });
    await client.send("Emulation.setDeviceMetricsOverride", {
      width: 1400, height: 900, deviceScaleFactor: 1, mobile: false,
    });
    const bootUrl = `${opts.url}?run=${Date.now()}`;
    log(`🔵 Sayfa tazeleniyor: ${bootUrl}`);
    await client.send("Page.navigate", { url: bootUrl });

    // 1) AÇILIŞ: uygulama rayı KENDİSİ bağlar; elle bağlama YOK.
    let boot = null;
    const bootAt = Date.now();
    while (Date.now() - bootAt < 90_000) {
      try {
        boot = await evaluate(client, `({
          bound: document.getElementById('votex-ray')?.dataset?.bound ?? '',
          module: document.body.dataset.module || '',
          splash: document.getElementById('boot-splash')?.hidden ?? null,
          address: location.href,
        })`, 15_000);
      } catch {
        boot = null;
      }
      if (boot?.bound === "1" && boot?.module && boot?.splash === true) break;
      await wait(500);
    }
    log(`🔵 Açılış: ${JSON.stringify(boot)} (${Math.round((Date.now() - bootAt) / 1000)} s)`);
    if (boot?.bound !== "1") throw new Error("ray açılışta bağlanmadı (uygulama kendi akışı)");

    // 2) Operatör tıklaması: CANLI 3D sekmesi.
    await evaluate(client, "[...document.querySelectorAll('#votex-ray [data-mod=live]')][0]?.click(); true", 10_000);
    let liveReady = null;
    const liveAt = Date.now();
    for (;;) {
      liveReady = await evaluate(client, `({
        module: document.body.dataset.module || '',
        canvas: document.querySelectorAll('#viewer canvas').length,
      })`, 15_000);
      if (liveReady?.module === "live" && Number(liveReady.canvas) > 0) break;
      if (Date.now() - liveAt > 40_000) break;
      await wait(400);
    }
    log(`🔵 CANLI 3D: ${JSON.stringify(liveReady)}`);

    // 3) Köprüye gerçek tarama: obje var (tepe 6,3 m).
    await publish(opts.relayUrl, scanPoints({ x: 6, y: 3 }), "ölçüm: tepe 6,3 m (obje sahnede)");
    let rowsNow = 0;
    const rowsAt = Date.now();
    while (Date.now() - rowsAt < 60_000) {
      rowsNow = Number(await evaluate(
        client,
        "document.getElementById('live-structure-list')?.children?.length ?? 0",
        10_000,
      )) || 0;
      if (rowsNow > 0) break;
      if (rowsNow === 0) {
        // Köprü 6 sn sonra bayat sayılır: aynı taramayı tekrar bas.
        await publish(opts.relayUrl, scanPoints({ x: 6, y: 3 }), "ölçüm: tepe 6,3 m (yinelenen)");
      }
      await wait(2500);
    }
    log(`🔵 Liste satırı: ${rowsNow}`);

    await evaluate(client, "globalThis.__votexRayPhase = 1; true", 10_000);
    const phase1 = await evaluate(client, pageScript, opts.timeoutMs);
    log(`🔵 FAZ 1: ${JSON.stringify(phase1?.info || {}).slice(0, 1200)}`);

    // 4) Kalıcılık: obje yok taramaları her 1,8 s'de bir basılır.
    flatPublish.timer = setInterval(() => {
      void publishFlatScan(opts.relayUrl).then((res) => {
        if (res?.ok) flatPublish.sent += 1;
        else flatPublish.failed += 1;
      });
    }, 1800);
    await evaluate(client, "globalThis.__votexRayPhase = 2; true", 10_000);
    const phase2 = await evaluate(client, pageScript, 180_000);
    clearInterval(flatPublish.timer);
    flatPublish.timer = null;
    log(`🔵 FAZ 2: ${JSON.stringify(phase2?.info || {}).slice(0, 2200)}`);

    const report = {
      checks: [...(phase1?.checks || []), ...(phase2?.checks || [])],
      info: {
        boot,
        liveReady,
        ...(phase1?.info || {}),
        ...(phase2?.info || {}),
        flatPublish: { sent: flatPublish.sent, failed: flatPublish.failed },
        exceptions: exceptions.slice(0, 6),
        pageErrors: pageErrors.slice(0, 6),
      },
      errors: [...(phase1?.errors || []), ...(phase2?.errors || []), ...exceptions, ...pageErrors],
    };
    if (opts.screenshot) {
      const shot = await client.send("Page.captureScreenshot", { format: "png" });
      mkdirSync(dirname(opts.screenshot), { recursive: true });
      writeFileSync(opts.screenshot, Buffer.from(shot.data, "base64"));
      log(`📸 ekran görüntüsü: ${opts.screenshot}`);
    }
    return { report, started };
  } finally {
    if (flatPublish.timer) clearInterval(flatPublish.timer);
    client.close();
  }
}

async function main() {
  const opts = parseLiveProbeArgs(process.argv.slice(2));
  // Bu ölçüm HER ZAMAN gerçek Vite dev sayfasını kullanır (`--built` kabul edilmez).
  opts.url = `http://localhost:${opts.devPort}/`;
  opts.relayUrl = `http://127.0.0.1:${opts.relayPort}/`;
  opts.builtPage = false;
  let started = null;
  try {
    const out = await runSensorRayProbe(opts);
    started = out.started;
    console.log("");
    console.log(formatReport(out.report));
    console.log(`   bilgi: ${JSON.stringify(out.report.info).slice(0, 6000)}`);
    if (out.report?.info?.exceptions?.length) {
      console.log(`   istisnalar: ${out.report.info.exceptions.join(" | ").slice(0, 500)}`);
    }
    if (out.report?.info?.pageErrors?.length) {
      console.log(`   sayfa hataları: ${out.report.info.pageErrors.join(" | ").slice(0, 500)}`);
    }
    const verdict = summarize(out.report);
    const passed = (verdict.checks || []).filter((c) => c.ok).length;
    console.log(`SONUÇ: ${verdict.ok ? "GEÇTİ" : "KALDI"} · ${passed}/${(verdict.checks || []).length} kontrol`);
    stopStarted(started);
    process.exit(verdict.ok ? 0 : 1);
  } catch (error) {
    stopStarted(started || { server: null, browser: null, relay: null });
    console.error(`❌ canlı ışın ölçümü çalıştırılamadı: ${error?.message || error}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
