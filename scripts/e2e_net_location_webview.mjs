/* e2e_net_location_webview.mjs — aynı DÖRT SÖZLEŞMEYİ gerçek masaüstü WebView2
 * penceresinde ölçer.
 *
 * Neden ayrı koşum: `e2e_net_location.mjs` kendi başlattığı Chromium'da
 * `Browser.grantPermissions` + ayrı tarayıcı bağlamı kurar. Masaüstü uygulaması
 * ise Tauri'nin GERÇEK WebView2 penceresidir: farklı runtime (Edg), farklı izin
 * sağlayıcısı ve panelde `desktop:true` yolu. Bu koşum o pencereye CDP ile
 * bağlanır (`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333`)
 * ve AYNI sayfa betiğini (`e2e_net_location_page.js`) sürer.
 *
 * ÖLÇÜLEN (bu makinede sonda ile doğrulandı, 2026-12-02):
 *   - WebView2 varsayılan izin durumu `prompt` (uygulama `PermissionRequested`
 *     işleyicisi kaydetmiyor) ve `Browser.resetPermissions` ile geri kurulabiliyor,
 *   - `Browser.grantPermissions` WebView2'de ÇALIŞIYOR → dört sözleşme gerçek
 *     pencerede de ölçülebiliyor,
 *   - `Fetch.enable`/`Fetch.fulfillRequest` çalışıyor → IP çifti ağ katmanında,
 *   - izin `prompt`ken doğrudan `getCurrentPosition` istem GÖSTERMİYOR: çağrı
 *     kendi sınırında kod 3 (Timeout expired) ile düşüyor, izin durumu `prompt`
 *     kalıyor — yani hiçbir karar yazılmıyor (istem gösterilseydi yanıt gerekirdi).
 *
 * SIRA ÖNEMLİ: önce izin VERİLMEDEN "istem kanıtı" adımı koşar, sonra izin
 * verilip dört sözleşme ölçülür; çıkışta izinler `prompt`a geri alınır.
 *
 * `--real-ip`: sabitleme YOK — panel gerçek ağdan (ipwho.is → geojs → ipapi)
 * iki düzeltme alır; yön oku yine çizilmemelidir. Ölçüm dosyası ayrıdır
 * (`internet-konum-webview2-gercek-ag.json`); izin istemi adımı ve elle/otomatik
 * konum adımları koşmaz (onlar başka sözleşmelerdir).
 *
 * Kullanım: npm run test:e2e:net-location-webview [-- --no-launch --port=9333 --real-ip]
 * Çıkış: tüm kontroller geçerse 0. Ölçüm: `reports/konum/internet-konum-webview2.json`
 * (gerçek ağda `reports/konum/internet-konum-webview2-gercek-ag.json`).
 */

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import {
  CdpClient,
  cdpTargets,
  evaluate,
  forcePermissionPrompt,
  formatReport,
  stopStarted,
  summarize,
  waitForServer,
} from "./e2e_panel_framing.mjs";
import {
  ipPairPayloads,
  mergePhases,
  serveIpPayloads,
} from "./e2e_net_location.mjs";
// Gerçek ağ akışı Chromium koşumuyla AYNI yardımcıdan (tekrar yok).
import { runRealIpFlow } from "./e2e_net_location_real_ip.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

/** Koşum argümanları (saf; testli). */
export function parseWebviewProbeArgs(argv = []) {
  const opts = {
    url: "http://localhost:1420/",
    port: 9333,
    launch: true,
    server: true,
    binary: join("target", "debug", "votex.exe"),
    lat: 41.0082,
    lon: 28.9784,
    freshLat: 41.0182,
    realIp: false,
    jsonGiven: false,
    json: join("reports", "konum", "internet-konum-webview2.json"),
  };
  for (const raw of argv) {
    const arg = String(raw);
    if (arg.startsWith("--url=")) opts.url = arg.slice(6);
    else if (arg.startsWith("--port=")) {
      const port = Number(arg.slice(7));
      if (Number.isFinite(port) && port > 0) opts.port = port;
    } else if (arg.startsWith("--binary=")) opts.binary = arg.slice(9);
    else if (arg.startsWith("--lat=")) {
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
    } else if (arg === "--no-launch") opts.launch = false;
    else if (arg === "--no-server") opts.server = false;
    else if (arg === "--real-ip") opts.realIp = true;
  }
  // Gerçek ağ koşumu ayrı kanıt dosyasına yazar (iki kanıt yan yana okunur).
  if (!opts.jsonGiven && opts.realIp) {
    opts.json = join("reports", "konum", "internet-konum-webview2-gercek-ag.json");
  }
  return opts;
}

/** WebView2 uzaktan hata ayıklamayı açan ortam (taban ortam korunur). */
export function webviewEnv(base = process.env, port = 9333) {
  return {
    ...base,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
  };
}

/**
 * İZİN İSTEMİ HÜKMÜ — mantık TEK yerde (sayfa yalnız olgu toplar).
 *
 * `shown:false` demek için iki şey birlikte gerekir: çağrı kullanıcı yanıtı
 * beklemeden düştü VE izin durumu değişmedi (hiçbir karar yazılmadı). Sınırda
 * kesilen çağrı (`guard`) hüküm VERMEZ: gösterilmiş bir istem de o şekilde
 * bekleyebilirdi.
 *
 * @param {{stateBefore?:string, stateAfter?:string,
 *   call?:{settled?:string, ms?:number, code?:number|null, message?:string}}} [measurement]
 * @returns {{ok:boolean, shown:boolean|null, decision:string, note:string}}
 */
export function promptVerdict({
  stateBefore = null,
  stateAfter = null,
  call = null,
  changeOffsetMs = null,
  settledOffsetMs = null,
} = {}) {
  const before = typeof stateBefore === "string" ? stateBefore : "bilinmiyor";
  const after = typeof stateAfter === "string" ? stateAfter : "bilinmiyor";
  const settled = call && typeof call.settled === "string" ? call.settled : "yok";
  const code = call && Number.isFinite(Number(call.code)) ? Number(call.code) : null;
  const ms = Math.round(Number(call?.ms) || 0);
  const decided = before === "prompt" && after !== before;
  // Geçiş anı yalnız aynı sayfa saatinden (`performance.now`) okunur; ölçüm
  // yoksa "sonra oldu" DENMEZ — eski (kararsız) hüküm geçerlidir.
  // `Number(null) === 0` tuzağı: yalnız gerçek sayı ölçüm kabul edilir.
  const offsetsKnown = typeof changeOffsetMs === "number"
    && Number.isFinite(changeOffsetMs)
    && typeof settledOffsetMs === "number"
    && Number.isFinite(settledOffsetMs);
  const late = decided && offsetsKnown
    && Number(changeOffsetMs) > Number(settledOffsetMs);
  const offsetText = offsetsKnown
    ? `değişim ${Math.round(Number(changeOffsetMs))} ms > oturma ${Math.round(Number(settledOffsetMs))} ms`
    : "geçiş anı ölçülmedi";

  if (before !== "prompt") {
    return {
      ok: false,
      shown: null,
      decision: after,
      note: `ölçüm geçersiz — başlangıç durumu '${before}' (izin verilmiş ya da reddedilmiş)`,
    };
  }
  if (settled === "guard" || settled === "yok") {
    return {
      ok: false,
      shown: null,
      decision: decided ? after : "yok",
      note: `çağrı sınırda kesildi (${settled}, ${ms} ms) — istem olasılığı dışlanamaz`,
    };
  }
  if (!decided) {
    return {
      ok: true,
      shown: false,
      decision: "yok",
      note: settled === "error"
        ? `çağrı sessizce düştü (kod ${code ?? "?"}, ${ms} ms) · izin durumu 'prompt' kaldı — istem gösterilmedi`
        : `çağrı yanıtlandı (${settled}, ${ms} ms) · izin durumu 'prompt' kaldı — istem gösterilmedi`,
    };
  }
  // İzin 'prompt' → 'granted' geçişi, çağrı OTURDUKTAN SONRA olduysa istem
  // çağrıyı engellememiştir (ortamın OS/WebView2 otomatik yanıtı). Aksi hâlde
  // istem olasılığı dışlanamaz — kırmızı kalır.
  if (settled === "error" && late) {
    return {
      ok: true,
      shown: false,
      decision: after,
      note: `izin '${before}' → '${after}' çağrı OTURDUKTAN SONRA (${offsetText}): ortam (OS/WebView2) otomatik yanıtı · çağrı zaten kod ${code ?? "?"} ile düşmüştü (${ms} ms) — istem çağrıyı engellemedi`,
    };
  }
  return {
    ok: true,
    shown: true,
    decision: after,
    note: `izin durumu '${before}' → '${after}': ${settled === "error" ? "çağrıyla eşzamanlı/önce" : "çağrı yanıtlandı"} bir karar yazıldı (istem gösterilmiş olabilir) · ${offsetText}`,
  };
}

/**
 * DÖRT SÖZLEŞME İZİN VERİLMİŞKEN KOŞTU MU? — izin durumunun sırası dört
 * ölçüme sızamaz: dört adım da CDP izni VERİLDİKTEN sonra koşar; herhangi biri
 * `granted` dışında başlarsa ölçüm geçersizdir (0 m / damga kanıtı sayılmaz).
 */
export function fourContractsPermissionGate(states = {}) {
  const names = ["manual", "auto", "manualFresh", "ip"];
  const checks = names.map((key) => ({
    name: `dört sözleşme '${key}' adımı izin VERİLMİŞKEN koştu (izin sırası bağımsız)`,
    ok: states?.[key] === "granted",
    detail: String(states?.[key] ?? "yok"),
  }));
  return { checks, info: { fourContractsPermission: { ...states } } };
}

/** Hükümden kontroller (saf; testli). */
export function promptChecks(verdict = {}, measurement = {}) {
  const note = String(verdict?.note || "");
  const changed = measurement?.stateBefore === "prompt" && measurement?.stateAfter !== "prompt";
  return [
    {
      name: "izin durumu başlangıçta 'prompt' (izin verilmemiş)",
      ok: measurement?.stateBefore === "prompt",
      detail: String(measurement?.stateBefore ?? "yok"),
    },
    {
      name: "izin istemi GÖSTERİLMEDİ (karar yazılmadı, çağrı sessizce düştü)",
      ok: verdict?.ok === true && verdict?.shown === false,
      detail: note,
    },
    changed
      ? {
        name: "izin durumu 'prompt' → 'granted' çağrı OTURDUKTAN SONRA (ortam otomatik yanıtı)",
        ok: verdict?.shown === false && measurement?.stateAfter === "granted",
        detail: `${measurement?.changeOffsetMs ?? "?"} ms > ${measurement?.settledOffsetMs ?? "?"} ms`,
      }
      : {
        name: "izin durumu çağrıdan sonra da 'prompt' kaldı",
        ok: measurement?.stateAfter === "prompt",
        detail: String(measurement?.stateAfter ?? "yok"),
      },
  ];
}

async function cdpVersion(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

async function main() {
  const opts = parseWebviewProbeArgs(process.argv.slice(2));
  const started = { browser: null, server: null };
  const log = (line) => console.log(line);
  let client = null;
  let ip = null;
  let permissionsTouched = false;
  let profileDir = null;
  try {
    // 1) Dev sunucusu (uygulama devUrl'i yükler)
    if (!(await waitForServer(opts.url, opts.launch ? 1500 : 5000))) {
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

    // 2) Gerçek WebView2 penceresi (CDP)
    let meta = await cdpVersion(opts.port);
    if (meta) {
      log(`🔵 Var olan masaüstü penceresine bağlanılıyor (port ${opts.port})`);
    } else {
      if (!opts.launch) {
        throw new Error(
          `WebView2 CDP yok (port ${opts.port}) — uygulamayı `
          + `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=${opts.port} ile aç`,
        );
      }
      const binary = join(ROOT, opts.binary);
      if (!existsSync(binary)) {
        throw new Error(`masaüstü ikilisi yok: ${opts.binary} — önce \`npm run dev:app\` ile derleyin`);
      }
      // TAZE WebView2 profili: izin deposu koşumlar arasında taşınmaz (ölçüldü:
      // paylaşılan profilde izin `granted` kalıyor ve `prompt`a indirilemiyor).
      if (!process.env.WEBVIEW2_USER_DATA_FOLDER) {
        profileDir = join(tmpdir(), `votex-e2e-webview2-${process.pid}`);
      }
      log(`🔵 Masaüstü uygulaması başlatılıyor: ${opts.binary}${profileDir ? " · taze profil" : ""}`);
      started.browser = spawn(binary, [], {
        cwd: ROOT,
        env: webviewEnv({
          ...process.env,
          ...(profileDir ? { WEBVIEW2_USER_DATA_FOLDER: profileDir } : {}),
        }, opts.port),
        stdio: "ignore",
      });
      for (let i = 0; i < 240 && !meta; i += 1) {
        meta = await cdpVersion(opts.port);
        if (!meta) await new Promise((r) => setTimeout(r, 250));
      }
      if (!meta) throw new Error("WebView2 açıldı ama CDP hazır değil");
    }
    log(`🔵 WebView2: ${meta.Browser}`);

    client = await CdpClient.connect(meta.webSocketDebuggerUrl);
    let page = null;
    for (let i = 0; i < 150 && !page; i += 1) {
      const origin = new URL(opts.url).origin;
      const targets = await cdpTargets(opts.port);
      page = targets.find((t) => t.type === "page" && String(t.url).startsWith(origin)) || null;
      if (!page) await new Promise((r) => setTimeout(r, 400));
    }
    if (!page) throw new Error("WebView2 sayfa hedefi yok (uygulama pencereyi açtı mı?)");
    const { sessionId } = await client.send("Target.attachToTarget", { targetId: page.id, flatten: true });
    const pageSend = (method, params) => client.send(method, params, sessionId);
    const pageEval = (expression, timeoutMs) => evaluate(client, expression, timeoutMs, sessionId);
    await pageSend("Page.enable");
    await pageSend("Runtime.enable");

    // 3) İzin durumunu ÖLÇÜM İÇİN temizle (önceki koşumun izni kanıtı bozmasın;
    //    gerçek ağ modunda izin sözleşmesi ölçülmüyor — operatörün iznine dokunma)
    if (!opts.realIp) {
      // Her koşum TAZE sayfayla başlar: panelin BELLEKTEKİ eski düzeltmesi
      // (ölçüldü 0.4.755: önceki IP konumu 87,6 km'lik yön kararı üretti)
      // yön başlığına sızmasın.
      await pageSend("Page.navigate", { url: opts.url });
      const railReady = async () => {
        const t0 = Date.now();
        for (;;) {
          try {
            const count = await pageEval("document.querySelectorAll('#votex-ray .vr-btn').length", 5000);
            if (Number(count) > 0) return true;
          } catch {
            /* sayfa yükleniyor */
          }
          if (Date.now() - t0 > 45_000) return false;
          await new Promise((r) => setTimeout(r, 400));
        }
      };
      if (!(await railReady())) throw new Error("taze sayfa yüklenmedi (ray düğmesi yok)");
      await new Promise((r) => setTimeout(r, 1500));
      await pageEval('localStorage.removeItem("votex-net-konum-v1"); true', 5000);
      log("🔵 taze sayfa · ölçüm deposu temizlendi");
      const resetState = await forcePermissionPrompt(client, {
        origin: new URL(opts.url).origin,
        pageEval,
        log,
      });
      permissionsTouched = true;
      if (resetState !== "prompt") {
        throw new Error(
          `izin durumu 'prompt'a dönmedi (${resetState}) — ölçüm GEÇERSİZ: `
          + "pencereyi kapatıp yeniden açın",
        );
      }
      log("🔵 izin 'prompt' (doğrulandı)");
    }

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

    // 4) İZİN İSTEMİ KANITI — izin VERİLMEDEN (gerçek ağ modunda koşmaz)
    let verdict = null;
    if (!opts.realIp) {
      const promptPhase = await step("izin istemi kanıtı (izin verilmeden)", "window.__netProbe.promptEvidence()", 90_000);
      const measurement = promptPhase?.info?.prompt && typeof promptPhase.info.prompt === "object"
        ? promptPhase.info.prompt
        : {};
      verdict = promptVerdict(measurement);
      // Geçiş anı (`changeOffsetMs`) hükme AYNEN geçer: geç saatli grant
      // ortam otomatik yanıtı sayılır (46/48 yarışı kapanır).
      const checks = promptChecks(verdict, measurement);
      for (const check of checks) {
        log(`   ${check.ok ? "✓" : "✗"} ${check.name}${check.detail ? ` — ${check.detail}` : ""}`);
      }
      phases.push({ checks, info: { promptVerdict: verdict } });
    }

    // 5) İzin ver + konum A → dört sözleşme (gerçek masaüstü pencere)
    const origin = new URL(opts.url).origin;
    await client.send("Browser.grantPermissions", { origin, permissions: ["geolocation"] });
    permissionsTouched = true;
    await pageSend("Emulation.setGeolocationOverride", {
      latitude: opts.lat,
      longitude: opts.lon,
      accuracy: 25,
    });
    log(`🔵 İzin verildi (${origin}) · konum A: ${opts.lat}, ${opts.lon}`);

    // Gerçek ağ: sabitleme yok; akış Chromium koşumuyla aynı yardımcıdan
    // (ön kontrol → sayfaya gerçek yanıt → hazırlık → iki düzeltme → kanıt).
    let ipPreflight = null;
    if (opts.realIp) {
      ({ ipPreflight } = await runRealIpFlow({
        log,
        pageEval,
        step,
        phases,
        prepareTimeoutMs: 90_000,
      }));
    } else {
      await step("panel hazırlığı", "window.__netProbe.prepare()", 90_000);
      const manualPhase = await step("elle konum bul (A)", "window.__netProbe.manual()", 45_000);
      const autoPhase = await step("otomatik tur (1 dk, önbellek)", "window.__netProbe.auto()", 150_000);

      await pageSend("Emulation.setGeolocationOverride", {
        latitude: opts.freshLat,
        longitude: opts.lon,
        accuracy: 25,
      });
      log(`🔵 Konum B: ${opts.freshLat}, ${opts.lon}`);
      const freshPhase = await step("elle konum bul (B, önbelleksiz)", "window.__netProbe.manualFresh()", 60_000);

      ip = await serveIpPayloads(client, sessionId, ipPairPayloads(), log);
      let ipPairPhase = null;
      try {
        ipPairPhase = await step("iki IP düzeltmesi (yön oku yok)", "window.__netProbe.ipPair()", 120_000);
      } finally {
        await ip.stop();
      }
      // Dört sözleşme izin VERİLMİŞKEN koştu mu — izin durumunun sırası dört
      // ölçüme sızamaz (her adım `granted` başlamalı).
      phases.push(fourContractsPermissionGate({
        manual: manualPhase?.info?.permission,
        auto: autoPhase?.info?.permission,
        manualFresh: freshPhase?.info?.permission,
        ip: ipPairPhase?.info?.permission,
      }));
    }

    // 6) Rapor
    const report = mergePhases(phases);
    console.log("");
    console.log(formatReport(report));
    console.log("", "Ölçülen değerler:", JSON.stringify(report.info, null, 2));
    const payload = {
      at: new Date().toISOString(),
      url: opts.url,
      runtime: {
        browser: meta.Browser,
        userAgent: meta["User-Agent"] ?? null,
        protocol: meta["Protocol-Version"] ?? null,
        mode: started.browser ? "launched" : "attached",
        pageTitle: page.title ?? null,
      },
      mode: opts.realIp ? "real-network" : "pinned-ip",
      geolocation: {
        first: { lat: opts.lat, lon: opts.lon },
        second: { lat: opts.freshLat, lon: opts.lon },
      },
      ipPreflight,
      ipPayloadsServed: ip?.served?.() ?? null,
      promptVerdict: verdict,
      ...report,
    };
    mkdirSync(dirname(opts.json), { recursive: true });
    writeFileSync(opts.json, JSON.stringify(payload, null, 2));
    log(`📄 ölçüm dosyası: ${opts.json}`);

    const { ok } = summarize(report);
    // İzinleri geri al: operatörün uygulaması verilmiş izinle kalmasın.
    if (permissionsTouched) {
      await client.send("Browser.resetPermissions", {}).catch(() => {});
    }
    stopStarted(started);
    process.exit(ok ? 0 : 1);
  } catch (error) {
    console.error(`❌ WebView2 konum ölçümü çalıştırılamadı: ${error?.message || error}`);
    if (client && permissionsTouched) {
      await client.send("Browser.resetPermissions", {}).catch(() => {});
    }
    stopStarted(started);
    process.exit(1);
  } finally {
    client?.close();
    // Geçici WebView2 profili makinede kalmasın (kilitli dosyalar olabilir).
    if (profileDir) {
      try {
        rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch (error) {
        console.log(`⚠ geçici profil silinemedi: ${profileDir} — ${error?.message || error}`);
      }
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
