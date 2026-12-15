/* stageTargetLockLiveProbe.mjs — KİLİT DÜŞMESİNİN GERÇEK VERİ HATTI ölçümü.
 *
 * Ne yapar: köprüyü (`scripts/liveRelay.mjs`, :1422) ve Vite dev sayfasını
 * (:1420, aynı KAYNAK modüller) ayağa kaldırır; noktaları NODE'dan köprüye
 * basar (`/publish`, geri döngü) — sayfa onları `relayClient`ten okur. Yani
 * kilit düşmesi uygulamanın KENDİ veri hattından tetiklenir:
 *   `tickLivePanel` → `runLiveTurn` → analiz → `renderStatus` →
 *   `syncTargetGuidance` → `stageHud` (rozet).
 *
 * Akış: FAZ 1 (noktalar basıldı → HUD + seçim + "kilitli"), FAZ 2 (tepe
 * 6,4 m kaydı → "kilit bırakıldı · …"). Rozet görünürlüğü ZORLANMAZ.
 *
 * Kullanım: `npm run test:e2e:stage-lock-live` (`-- --headed`).
 * Çıkış: tüm kontroller geçerse 0.
 */
import http from "node:http";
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
import { RELAY_PORT } from "./liveRelay.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function parseLiveProbeArgs(argv = []) {
  const opts = {
    port: 9337,
    relayPort: RELAY_PORT,
    devPort: 1420,
    launch: true,
    headed: false,
    server: true,
    // SAHA SAYFASI VARSAYILAN: kilit rozeti saha hattinde (köprü sayfası) koşar;
    // Vite dev sayfası 3B yüzeyi kurmuyor (ölçüldü: "çizilmiş hücre yok").
    builtPage: true,
    timeoutMs: 240_000,
  };
  for (const raw of argv) {
    const arg = String(raw);
    if (arg.startsWith("--port=")) {
      const p = Number(arg.slice(7));
      if (Number.isFinite(p) && p > 0) opts.port = p;
    } else if (arg.startsWith("--relay-port=")) {
      const p = Number(arg.slice(13));
      if (Number.isFinite(p) && p > 0) opts.relayPort = p;
    } else if (arg.startsWith("--dev-port=")) {
      const p = Number(arg.slice(11));
      if (Number.isFinite(p) && p > 0) opts.devPort = p;
    } else if (arg.startsWith("--screenshot=")) opts.screenshot = arg.slice(13);
    else if (arg === "--no-launch") opts.launch = false;
    else if (arg === "--built") opts.builtPage = true;
    else if (arg === "--dev-page") opts.builtPage = false;
    else if (arg === "--no-server") opts.server = false;
    else if (arg === "--headed") opts.headed = true;
  }
  opts.url = `http://localhost:${opts.devPort}/`;
  opts.relayUrl = `http://127.0.0.1:${opts.relayPort}/`;
  // SAHA UYGULAMASI (="köprü sayfası"): saha hattı (kilit rozeti) orada koşar —
  // Vite dev sayfası 3B yüzeyi kurmuyor. `--built` derlemeyi ölçer.
  if (opts.builtPage) opts.url = `${opts.relayUrl}`;
  return opts;
}

/** 20×10 m tarama (0,25 m aralık): taban 100 nT + gürültü + tepe (gauss). */
export function liveScanPoints(dip, {
  peak = 420,
  sigma = 0.7,
  noise = 6,
  spanX = 20,
  spanY = 10,
} = {}) {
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

/** Köprüye GERÇEK ölçüm bas (geri döngü → yetkili). */
export function publishPoints(relayUrl, points, note) {
  const body = JSON.stringify({
    at: Date.now(),
    unit: "m",
    positionNote: note,
    row: null,
    record: { active: true, text: "kilit rozeti ölçümü" },
    points,
  });
  return new Promise((resolve) => {
    const url = new URL("publish", relayUrl);
    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname,
        method: "POST",
        headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) },
      },
      (res) => {
        let text = "";
        res.on("data", (chunk) => { text += chunk; });
        res.on("end", () => resolve({ ok: res.statusCode === 200, status: res.statusCode, text: text.slice(0, 160) }));
      },
    );
    req.on("error", (error) => resolve({ ok: false, status: 0, text: String(error?.message || error) }));
    req.write(body);
    req.end();
  });
}

export async function runLiveProbe(opts = parseLiveProbeArgs(process.argv.slice(2)), deps = {}) {
  const log = deps.log || ((line) => console.log(line));
  const pageScript = deps.pageScript
    || readFileSync(join(HERE, "stageTargetLockLiveProbePage.js"), "utf8");
  const started = deps.started || { server: null, browser: null, relay: null };
  const publish = deps.publish || publishPoints;

  // 1) Köprü (veri hattı) — yalnız yoksa başlat.
  if (!(await waitForServer(opts.relayUrl, opts.server ? 1200 : 4000))) {
    if (!opts.server) throw new Error(`köprü yok ve --no-server verildi: ${opts.relayUrl}`);
    log(`🔵 Köprü başlatılıyor (port ${opts.relayPort})…`);
    started.relay = spawn("node", ["scripts/liveRelay.mjs"], {
      cwd: ROOT,
      shell: true,
      stdio: "ignore",
      env: { ...process.env, VOTEX_RELAY_PORT: String(opts.relayPort) },
    });
    if (!(await waitForServer(opts.relayUrl, 30_000))) throw new Error(`köprü açılamadı: ${opts.relayUrl}`);
  } else {
    log(`🔵 Köprü hazır: ${opts.relayUrl}`);
  }

  // 2) Vite dev sayfası (kaynak modüller) — aynı uygulama, gerçek CSS.
  if (!(await waitForServer(opts.url, opts.server ? 1200 : 4000))) {
    if (!opts.server) throw new Error(`dev sunucusu yok ve --no-server verildi: ${opts.url}`);
    log(`🔵 Vite dev sunucusu başlatılıyor: ${opts.url}`);
    started.server = spawn("npm", ["run", "dev:vite"], { cwd: ROOT, shell: true, stdio: "ignore" });
    if (!(await waitForServer(opts.url, 60_000))) throw new Error(`Vite dev sunucusu açılamadı: ${opts.url}`);
  } else {
    log(`🔵 Dev sunucusu hazır: ${opts.url}`);
  }

  // 3) Tarayıcı + CDP
  let target = (await cdpTargets(opts.port)).find((t) => t.type === "page") || null;
  if (!target) {
    if (!opts.launch) throw new Error(`CDP portunda sayfa yok (${opts.port}) ve --no-launch verildi`);
    const candidates = browserCandidates();
    if (!candidates.length) {
      throw new Error(
        "Chromium bulunamadı — VOTEX_E2E_BROWSER ile yol ver ya da tarayıcıyı "
        + `--remote-debugging-port=${opts.port} ile başlat ve --no-launch kullan`,
      );
    }
    const args = [
      `--remote-debugging-port=${opts.port}`,
      `--user-data-dir=${join(tmpdir(), `votex-lock-live-${process.pid}`)}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--enable-unsafe-swiftshader",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--window-size=1400,950",
    ];
    if (!opts.headed) args.push("--headless=new");
    log(`🔵 Tarayıcı başlatılıyor: ${candidates[0]}${opts.headed ? "" : " (headless)"}`);
    started.browser = spawn(candidates[0], [...args, `${opts.url}?run=${Date.now()}`], { stdio: "ignore" });
    target = await waitForTargets(opts.port, 30_000);
    if (!target) throw new Error("tarayıcı açıldı ama CDP sayfası bulunamadı");
  } else {
    log(`🔵 Var olan tarayıcıya bağlanıldı (port ${opts.port})`);
  }

  const client = await CdpClient.connect(target.webSocketDebuggerUrl);
  const pageErrors = [];
  const exceptions = [];
  try {
    await client.send("Runtime.enable");
    await client.send("Page.enable");
    client.on("Runtime.exceptionThrown", (p) => {
      const text = String(p?.exceptionDetails?.exception?.description || p?.exceptionDetails?.text || "");
      if (!text) return;
      exceptions.push(text.split("\n").slice(0, 2).join(" · ").slice(0, 300));
    });
    const frameDiag = [];
    const consoleTail = [];
    client.on("Runtime.consoleAPICalled", (p) => {
      if (p?.type === "warning" || p?.type === "warn") {
        const text = (p.args || []).map((a) => String(a?.value ?? a?.description ?? "")).join(" ");
        if (text) consoleTail.push(`[warn] ${text.slice(0, 220)}`);
        return;
      }
      if (p?.type === "info") {
        const text = (p.args || []).map((a) => String(a?.value ?? a?.description ?? "")).join(" ");
        if (text.includes("[live-frame]")) frameDiag.push(text.slice(0, 200));
        return;
      }
      if (p?.type !== "error") return;
      const text = (p.args || []).map((a) => String(a?.value ?? a?.description ?? "")).join(" ").slice(0, 300);
      if (text) pageErrors.push(`[error] ${text}`);
    });
    await client.send("Emulation.setDeviceMetricsOverride", {
      width: 1400,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    const bootUrl = `${opts.url}?run=${Date.now()}`;
    log(`🔵 Sayfa tazeleniyor: ${bootUrl}`);
    await client.send("Page.navigate", { url: bootUrl });
    const t0 = Date.now();
    let ready = null;
    while (Date.now() - t0 < 40_000) {
      try {
        ready = await evaluate(
          client,
          "({ ready: document.readyState, ray: !!document.querySelector('#votex-ray'), viewer: !!document.getElementById('viewer') })",
          15_000,
        );
      } catch {
        ready = null;
      }
      if (ready?.ray && ready?.viewer) break;
      await wait(400);
    }
    if (!ready?.ray) throw new Error(`uygulama yüklenmedi (#votex-ray yok, readyState=${ready?.ready ?? "?"})`);

    // FAZ 1: İLK ölçüm basılır, sonra sayfa fazı koşar.
    const first = await publish(
      opts.relayUrl,
      liveScanPoints({ x: 6, y: 3 }, { spanX: 12, spanY: 6 }),
      "sonda: ilk tarama (tepe 6,3 m · 12 × 6 m)",
    );
    log(`🔵 FAZ 1 ölçümü: HTTP ${first.status} ${first.text}`);
    const phase1 = await evaluate(client, "globalThis.__votexLivePhase = 1; true", 10_000);
    void phase1;
    const report1 = await evaluate(client, pageScript, opts.timeoutMs);

    // FAZ 2: Tepe 6,4 m kaydırılır → kilit kapsamı dışında.
    const second = await publish(
      opts.relayUrl,
      // HEDEF SAHNEDEN KALKTI: yeni tarama DÜZ (tepe yok) — uygulamanın kendi
      // analizi "tespit yok" der ve kilit düşer (sentetik aynı-konum taraması
      // değil; gerçek akış: operatör aynı yeri yeniden tarar, obje yok).
      liveScanPoints({ x: 6, y: 3 }, { peak: 0, sigma: 0.2, spanX: 12, spanY: 6 }),
      "sonda: tepe yok (obje sahnede değil)",
    );
    log(`🔵 FAZ 2 ölçümü: HTTP ${second.status} ${second.text}`);
    await evaluate(client, "globalThis.__votexLivePhase = 2; true", 10_000);
    const report2 = await evaluate(client, pageScript, opts.timeoutMs);

    const merged = {
      checks: [...(report1?.checks || []), ...(report2?.checks || [])],
      info: { ...(report1?.info || {}), ...(report2?.info || {}) },
      errors: [...(report1?.errors || []), ...(report2?.errors || []), ...exceptions, ...pageErrors],
    };
    merged.info.publish1 = { status: first.status, text: first.text };
    merged.info.publish2 = { status: second.status, text: second.text };
    merged.info.exceptions = exceptions.slice(0, 6);
    merged.info.frameDiag = frameDiag.slice(-4);
    merged.info.consoleTail = consoleTail.slice(-6);
    if (opts.screenshot) {
      const shot = await client.send("Page.captureScreenshot", { format: "png" });
      mkdirSync(dirname(opts.screenshot), { recursive: true });
      writeFileSync(opts.screenshot, Buffer.from(shot.data, "base64"));
      log(`📸 ekran görüntüsü: ${opts.screenshot}`);
    }
    return { report: merged, started };
  } finally {
    client.close();
  }
}

async function main() {
  const opts = parseLiveProbeArgs(process.argv.slice(2));
  const started = { server: null, browser: null, relay: null };
  try {
    const { report } = await runLiveProbe(opts, { started });
    console.log("");
    console.log(formatReport(report));
    if (report?.info) console.log(`   bilgi: ${JSON.stringify(report.info).slice(0, 700)}`);
    if (report?.info?.exceptions?.length) {
      console.log(`   sayfa istisnaları: ${report.info.exceptions.join(" | ").slice(0, 500)}`);
    }
    stopStarted(started);
    process.exit(summarize(report).ok ? 0 : 1);
  } catch (error) {
    stopStarted(started);
    console.error(`❌ canlı kilit düşmesi ölçümü çalıştırılamadı: ${error?.message || error}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
