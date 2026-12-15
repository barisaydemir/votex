/* e2e_net_location.mjs — Konum (internet) panelini GERÇEK Chromium'da ölçer.
 *
 * Neden ayrı koşum: vitest kararı sahte `getCurrentPosition` ile ölçer ama
 * tarayıcının GERÇEK `maximumAge` önbelleğini, `position.timestamp`ini ve
 * verilmiş izni kurmaz. Bu koşum Chrome'u CDP ile açar, izni GERÇEKTEN verir
 * (`Browser.grantPermissions` + ayrı tarayıcı bağlamı: ölçüldü — varsayılan
 * bağlamda komut kabul ediliyor ama sayfa `prompt` görüyor; bağlam kimliğiyle
 * `granted` oluyor) ve `Emulation.setGeolocationOverride` ile konumu sabitler.
 *
 * Sayfa betiği `e2e_net_location_page.js` panelin gerçek düğmelerini sürer.
 * Ölçülen sözleşmeler:
 *   A. yaş `position.timestamp`ten gelir (`at = timestamp`; teslim gecikmesi karışmaz),
 *   B. elle "Konumu bul" `maximumAge: 0` ister → önbellek YOK (taze damga),
 *   C. otomatik tur `maximumAge: 60000` ister → Chromium önbelleği sunabilir,
 *   D. iki IP düzeltmesi yön oku ÇİZMEZ ("ölçülmedi", ibre gizli),
 *   E. durum satırı kaynak etiketini bir kez yazar.
 *
 * IP servisi yanıtları Chromium'un AĞ katmanında karşılanır (`Fetch.fulfillRequest`);
 * böylece panelin bağlanma anında yakaladığı gerçek `fetch` yolu korunur.
 *
 * `--real-ip`: sabitleme YOK — panel gerçek ağdan (ipwho.is → geojs → ipapi)
 * iki düzeltme alır ve yön oku yine çizilmemelidir. Koşum önce AYNI servis
 * zinciriyle (`fetchInternetLocation`) gerçek yanıtı alır, sonra panelin iki
 * düzeltmesini o yanıtla karşılaştırır; aradaki yer değişimi uygulamanın kendi
 * `greatCircle`iyle ölçülür (ikinci jeodezi formülü yok).
 *
 * Kullanım: npm run test:e2e:net-location [-- --headed --port=9334 --no-launch]
 * Çıkış: tüm kontroller geçerse 0. Ölçüm: `reports/konum/internet-konum-olcum.json`.
 */

import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import {
  CdpClient,
  browserCandidates,
  evaluate,
  formatReport,
  stopStarted,
  summarize,
  waitForServer,
} from "./e2e_panel_framing.mjs";
// Gerçek ağ akışı (ön kontrol → sayfaya gerçek yanıt → hazırlık → iki düzeltme
// → Node kanıtı) TEK yardımcıda; WebView2 koşumu da aynısını çağırır.
import {
  preflightRealIp,
  realIpPairEvidence,
  runRealIpFlow,
} from "./e2e_net_location_real_ip.mjs";

// Testler bu adları buradan da okur (tek kaynak yeni dosya).
export { preflightRealIp, realIpPairEvidence };

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

/** Koşum argümanları (saf; testli). */
export function parseNetProbeArgs(argv = []) {
  const opts = {
    url: "http://localhost:1420/",
    port: 9334,
    headed: false,
    launch: true,
    server: true,
    lat: 41.0082,
    lon: 28.9784,
    freshLat: 41.0182,
    timeoutMs: 240_000,
    realIp: false,
    jsonGiven: false,
    json: join("reports", "konum", "internet-konum-olcum.json"),
  };
  for (const raw of argv) {
    const arg = String(raw);
    if (arg.startsWith("--url=")) opts.url = arg.slice(6);
    else if (arg.startsWith("--port=")) {
      const port = Number(arg.slice(7));
      if (Number.isFinite(port) && port > 0) opts.port = port;
    } else if (arg.startsWith("--lat=")) {
      const lat = Number(arg.slice(6));
      if (Number.isFinite(lat)) opts.lat = lat;
    } else if (arg.startsWith("--lon=")) {
      const lon = Number(arg.slice(6));
      if (Number.isFinite(lon)) opts.lon = lon;
    } else if (arg.startsWith("--fresh-lat=")) {
      const lat = Number(arg.slice(12));
      if (Number.isFinite(lat)) opts.freshLat = lat;
    } else if (arg.startsWith("--json=")) {
      opts.json = arg.slice(7);
      opts.jsonGiven = true;
    }
    else if (arg.startsWith("--timeout=")) {
      const ms = Number(arg.slice(10));
      if (Number.isFinite(ms) && ms > 0) opts.timeoutMs = ms;
    } else if (arg === "--headed") opts.headed = true;
    else if (arg === "--no-launch") opts.launch = false;
    else if (arg === "--no-server") opts.server = false;
    else if (arg === "--real-ip") opts.realIp = true;
  }
  // Gerçek ağ koşumu ayrı kanıt dosyasına yazar: sabitlenmiş ölçümün üzerine
  // yazmaz (iki kanıt yan yana okunur).
  if (!opts.jsonGiven && opts.realIp) opts.json = join("reports", "konum", "internet-konum-gercek-ag.json");
  return opts;
}

/** Adım raporlarını tek raporda birleştir (sıra korunur; info birleşir). */
export function mergePhases(phases = []) {
  const checks = [];
  const info = {};
  const errors = [];
  for (const phase of phases) {
    if (!phase || typeof phase !== "object") continue;
    for (const check of Array.isArray(phase.checks) ? phase.checks : []) {
      if (check && typeof check.name === "string") checks.push(check);
    }
    for (const error of Array.isArray(phase.errors) ? phase.errors : []) {
      if (error) errors.push(String(error));
    }
    Object.assign(info, phase.info && typeof phase.info === "object" ? phase.info : {});
  }
  return { checks, info, errors };
}

/** IP sağlayıcısının iki (farklı) yanıtı — ağ katmanında karşılanır. */
export function ipPairPayloads() {
  return [
    { success: true, latitude: 41.0082, longitude: 28.9784, city: "İstanbul", country: "Türkiye" },
    { success: true, latitude: 41.0182, longitude: 28.9784, city: "İstanbul", country: "Türkiye" },
  ];
}

/**
 * `https://ipwho.is/` isteklerini Chromium ağ katmanında sırayla karşıla.
 * Panel gerçek `fetch`i kullanır; sahteleme tarayıcının altında kalır.
 */
export async function serveIpPayloads(client, sessionId, payloads, log = () => {}) {
  let index = 0;
  const handler = async (params, message) => {
    const payload = payloads[Math.min(index, payloads.length - 1)];
    index += 1;
    log(`   ↪ IP yanıtı ${index}: ${payload.latitude}`);
    try {
      await client.send("Fetch.fulfillRequest", {
        requestId: params.requestId,
        responseCode: 200,
        responseHeaders: [
          { name: "Content-Type", value: "application/json" },
          { name: "Access-Control-Allow-Origin", value: "*" },
        ],
        body: Buffer.from(JSON.stringify(payload), "utf8").toString("base64"),
      }, message?.sessionId || sessionId);
    } catch {
      /* iptal edilmiş istek: ölçüm devam eder */
    }
  };
  client.on("Fetch.requestPaused", handler);
  await client.send("Fetch.enable", {
    patterns: [{ urlPattern: "https://ipwho.is/*", requestStage: "Request" }],
  }, sessionId);
  return {
    served: () => index,
    async stop() {
      try {
        await client.send("Fetch.disable", {}, sessionId);
      } catch {
        /* kapanışta yok say */
      }
    },
  };
}

async function waitForRail(evalFn, timeoutMs = 30_000) {
  const t0 = Date.now();
  for (;;) {
    try {
      const value = await evalFn(
        "({ ready: document.readyState, rail: document.querySelectorAll('#votex-ray .vr-btn').length })",
        10_000,
      );
      if (value?.rail > 0) return value;
    } catch {
      /* sayfa henüz yükleniyor */
    }
    if (Date.now() - t0 > timeoutMs) return null;
    await new Promise((r) => setTimeout(r, 400));
  }
}

async function main() {
  const opts = parseNetProbeArgs(process.argv.slice(2));
  const started = { server: null, browser: null };
  const log = (line) => console.log(line);
  let client = null;
  let browserContextId = null;
  try {
    // 1) Dev sunucusu
    if (!(await waitForServer(opts.url, opts.server ? 1500 : 5000))) {
      if (!opts.server) throw new Error(`dev sunucusu yok: ${opts.url}`);
      log(`🔵 Vite dev sunucusu başlatılıyor: ${opts.url}`);
      started.server = spawn("npm", ["run", "dev:vite"], {
        cwd: ROOT,
        shell: true,
        stdio: "ignore",
      });
      if (!(await waitForServer(opts.url, 60_000))) throw new Error(`Vite açılamadı: ${opts.url}`);
    }
    log(`🔵 Dev sunucusu hazır: ${opts.url}`);

    // 2) Chromium (CDP)
    let versionUrl = `http://127.0.0.1:${opts.port}/json/version`;
    if (opts.launch) {
      const candidates = browserCandidates();
      if (!candidates.length) throw new Error("Chromium bulunamadı — VOTEX_E2E_BROWSER ile yol ver");
      const bin = candidates[0];
      const args = [
        `--remote-debugging-port=${opts.port}`,
        `--user-data-dir=${join(tmpdir(), `votex-net-${process.pid}`)}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--enable-unsafe-swiftshader",
        "--window-size=1400,900",
      ];
      if (!opts.headed) args.push("--headless=new");
      log(`🔵 Tarayıcı: ${bin}${opts.headed ? "" : " (headless)"}`);
      started.browser = spawn(bin, [...args, "about:blank"], { stdio: "ignore" });
      let meta = null;
      for (let i = 0; i < 120 && !meta; i += 1) {
        try {
          const res = await fetch(versionUrl);
          if (res.ok) meta = await res.json();
        } catch {
          /* henüz yok */
        }
        if (!meta) await new Promise((r) => setTimeout(r, 250));
      }
      if (!meta) throw new Error("Chrome açıldı ama CDP hazır değil");
    } else {
      log(`🔵 Var olan tarayıcıya bağlanılıyor (port ${opts.port})`);
    }

    const meta = await (await fetch(versionUrl)).json();
    client = await CdpClient.connect(meta.webSocketDebuggerUrl);

    // 3) Ayrı tarayıcı bağlamı + GERÇEK izin (ölçüldü: varsayılan bağlamda
    //    grantPermissions kabul ediliyor ama sayfa `prompt` görüyor)
    const origin = new URL(opts.url).origin;
    ({ browserContextId } = await client.send("Target.createBrowserContext", {}));
    await client.send("Browser.grantPermissions", {
      origin,
      permissions: ["geolocation"],
      browserContextId,
    });
    const { targetId } = await client.send("Target.createTarget", {
      url: "about:blank",
      browserContextId,
    });
    const { sessionId } = await client.send("Target.attachToTarget", { targetId, flatten: true });
    const pageSend = (method, params) => client.send(method, params, sessionId);
    const pageEval = (expression, timeoutMs) => evaluate(client, expression, timeoutMs, sessionId);
    await pageSend("Page.enable");
    await pageSend("Runtime.enable");

    // 4) Sabit konum (A) + uygulama
    await pageSend("Emulation.setGeolocationOverride", {
      latitude: opts.lat,
      longitude: opts.lon,
      accuracy: 25,
    });
    await pageSend("Page.navigate", { url: opts.url });
    if (!(await waitForRail(pageEval))) throw new Error("uygulama yüklenmedi (ray düğmesi yok)");
    log(`🔵 İzin verildi (${origin}) · konum A: ${opts.lat}, ${opts.lon}`);

    // 5) Panel adımları
    const pageScript = readFileSync(join(HERE, "e2e_net_location_page.js"), "utf8");
    await pageEval(pageScript, 30_000);
    const phases = [];
    const step = async (name, expression, timeoutMs) => {
      log(`▶ ${name}`);
      const phase = await pageEval(expression, timeoutMs);
      phases.push(phase);
      const list = Array.isArray(phase?.checks) ? phase.checks : [];
      log(`   ${list.filter((c) => c.ok).length}/${list.length} kontrol geçti`);
      for (const check of list.filter((c) => !c.ok)) {
        log(`   ✗ ${check.name}${check.detail ? ` — ${check.detail}` : ""}`);
      }
      if (list.some((c) => !c.ok) && phase?.info && Object.keys(phase.info).length) {
        log(`   tanı: ${JSON.stringify(phase.info)}`);
      }
      return phase;
    };

    // Gerçek ağ modu: sabitleme YOK; tüm akış tek yardımcıda (hazırlık dahil).
    let ipPreflight = null;
    let ip = null;
    if (opts.realIp) {
      ({ ipPreflight } = await runRealIpFlow({
        log,
        pageEval,
        step,
        phases,
        prepareTimeoutMs: 60_000,
      }));
    } else {
      await step("panel hazırlığı", "window.__netProbe.prepare()", 60_000);
      await step("elle konum bul (A)", "window.__netProbe.manual()", 45_000);
      await step("otomatik tur (1 dk, önbellek)", "window.__netProbe.auto()", 150_000);

      await pageSend("Emulation.setGeolocationOverride", {
        latitude: opts.freshLat,
        longitude: opts.lon,
        accuracy: 25,
      });
      log(`🔵 Konum B: ${opts.freshLat}, ${opts.lon}`);
      await step("elle konum bul (B, önbelleksiz)", "window.__netProbe.manualFresh()", 60_000);

      ip = await serveIpPayloads(client, sessionId, ipPairPayloads(), log);
      try {
        await step("iki IP düzeltmesi (yön oku yok)", "window.__netProbe.ipPair()", 120_000);
      } finally {
        await ip.stop();
      }
    }

    // 6) Rapor
    const report = mergePhases(phases);
    console.log("");
    console.log(formatReport(report));
    console.log("", "Ölçülen değerler:", JSON.stringify(report.info, null, 2));
    const payload = {
      at: new Date().toISOString(),
      url: opts.url,
      browser: started.browser ? "launched" : "attached",
      mode: opts.realIp ? "real-network" : "pinned-ip",
      geolocation: {
        first: { lat: opts.lat, lon: opts.lon },
        second: { lat: opts.freshLat, lon: opts.lon },
      },
      ipPreflight,
      ipPayloadsServed: ip ? ip.served() : null,
      ...report,
    };
    mkdirSync(dirname(opts.json), { recursive: true });
    writeFileSync(opts.json, JSON.stringify(payload, null, 2));
    log(`📄 ölçüm dosyası: ${opts.json}`);

    const { ok } = summarize(report);
    if (browserContextId) {
      await client.send("Target.disposeBrowserContext", { browserContextId }).catch(() => {});
    }
    stopStarted(started);
    process.exit(ok ? 0 : 1);
  } catch (error) {
    stopStarted(started);
    console.error(`❌ Konum ölçümü çalıştırılamadı: ${error?.message || error}`);
    process.exit(1);
  } finally {
    client?.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
