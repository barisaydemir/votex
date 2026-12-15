/* liveHeadingProbe.mjs — CİHAZ YÖNÜ (ÖLÇÜLMÜŞ BAŞ) gerçek Vite sayfasında.
 *
 * Soru: "canlı panel cihazın baktığı yönü ve açısını gösteriyor mu, yoksa
 * gösterdiği şey hedefin kerterizi mi?" Tahminle değil, uygulamanın KENDİ veri
 * hattıyla ölçülür:
 *
 *   Node → köprü (`/publish`, 12 kanallı `row`: #1–#3 ivme · #7–#9 pusula)
 *        → sayfa `relayClient` (taze satır) → `applyRelayRow` →
 *        `feedDevicePosition` → `pushHeadingSample` → `headingIndicator`
 *        (kanıt kapıları) → `drawSurface({facing})` → sahne iğnesi + rozet +
 *        yönlendirme satırı.
 *
 * FAZ 1 — baş 53°: sahne iğnesi ÇİZİLİR, etiketi "53°", yönü (cos53, 0, sin53);
 *         rozet yön sözcüğü + satır dönüş cümlesi yazar.
 * FAZ 2 — pusula kanalı 0 (kapı düşer): iğne ÇİZİLMEZ, gerekçe yazılır,
 *         hiçbir yerde "ölçülmüş baş" diye bir açı görünmez.
 * FAZ 3 — baş 233° (A/B): iğne etiketi ve yönü TERS yöne döner.
 *
 * Kullanım: `npm run test:e2e:live-heading [-- --headed]`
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
import { parseLiveProbeArgs } from "./stageTargetLockLiveProbe.mjs";
import { scanPoints } from "./liveSensorRayProbe.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 12 kanallı cihaz satırı — SIRA BELGELENMİŞ AKIŞ SIRASIDIR:
 * #1–#3 ivme · #4–#6 |B| ekseni · #7–#9 pusula · #10–#12 diğer.
 *
 * @param {{deg?:number, field?:number, acc?:number[]}} [spec]
 *   `deg`: manyetik kuzeyin gövde çerçevesindeki açısı (0° = +X, saat yönü).
 *   `field`: yatay manyetik büyüklük — `0` pusula kanalı YOK demektir (kapı düşer).
 */
export function deviceRow({ deg = 53, field = 250, acc = [0, 0, 1050] } = {}) {
  const rad = (Number(deg) * Math.PI) / 180;
  const h = Number(field) || 0;
  return [
    Number(acc[0]) || 0, Number(acc[1]) || 0, Number(acc[2]) || 0,
    10, 10, 10,
    +(h * Math.cos(rad)).toFixed(2), +(h * Math.sin(rad)).toFixed(2), 0,
    853, 0, 149,
  ];
}

/** Köprüye nokta + 12 kanallı satır basar (geri döngü → yetkili). */
export function publishFrame(relayUrl, { points = [], row = null, note = "" } = {}) {
  const body = JSON.stringify({
    at: Date.now(),
    unit: "m",
    positionNote: note,
    row,
    record: { active: false, text: "cihaz yönü ölçümü" },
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

/**
 * Sayfa ölçümünden HÜKÜMLER — karar tek yerde (Node).
 *
 * @param {{phase1:Object, phase2:Object, phase3:Object}} measured
 * @returns {Array<{name:string, ok:boolean, detail:string}>}
 */
export function headingVerdicts({ phase1 = {}, phase2 = {}, phase3 = {} } = {}) {
  const checks = [];
  const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });
  const p1 = phase1 || {};
  const p2 = phase2 || {};
  const p3 = phase3 || {};

  const deg1 = Number(p1.arrowDeg);
  const dir1 = p1.arrowDirection || null;
  const want1 = 53;
  check(
    "FAZ 1 · baş 53°: sahne iğnesi ÇİZİLDİ (kapı geçti)",
    p1.arrowShown === true,
    `çizildi ${p1.arrowShown} · etiket "${p1.arrowLabel ?? ""}" · not ${JSON.stringify(p1.facingNote ?? null)}`,
  );
  check(
    "FAZ 1 · iğne etiketi ÖLÇÜLEN açıyı yazıyor (53°)",
    Number.isFinite(deg1) && Math.abs(deg1 - want1) <= 2,
    `etiket "${p1.arrowLabel ?? ""}" → ${p1.arrowDeg}`,
  );
  check(
    "FAZ 1 · iğne YÖNÜ beklenen açıda (0° = haritanın sağı, saat yönü)",
    Array.isArray(dir1) && dir1.length === 3
      && Math.abs(dir1[0] - Math.cos((want1 * Math.PI) / 180)) <= 0.05
      && Math.abs(dir1[2] - Math.sin((want1 * Math.PI) / 180)) <= 0.05,
    `yön ${JSON.stringify(dir1)}`,
  );
  check(
    "FAZ 1 · rozet ÖLÇÜLEN yönü yazıyor (cihaz yönü ölçülmedi DEMİYOR)",
    typeof p1.badge === "string" && p1.badge.trim().length > 0
      && !/cihaz yönü ölçülmedi/.test(p1.badge) && /hedef/.test(p1.badge),
    `rozet "${p1.badge ?? ""}"`,
  );
  check(
    "FAZ 1 · yönlendirme satırı DÖNÜŞ cümlesi taşıyor (ölçülen başa göre)",
    typeof p1.guidance === "string" && !/cihaz yönü ölçülmedi/.test(p1.guidance)
      && /sağa dön|sola dön|düz git|arkanda/.test(p1.guidance),
    `satır "${(p1.guidance ?? "").slice(0, 140)}"`,
  );

  check(
    "FAZ 2 · pusula kanalı yokken iğne ÇİZİLMEDİ (uydurma açı yok)",
    p2.arrowShown === false,
    `çizildi ${p2.arrowShown} · etiket ${JSON.stringify(p2.arrowLabel ?? null)}`,
  );
  check(
    "FAZ 2 · kapı GEREKÇESİ yazıldı (hangi ölçü eksik)",
    typeof p2.facingNote === "string" && p2.facingNote.trim().length > 0
      && typeof p2.guidance === "string" && /cihaz yönü ölçülmedi/.test(p2.guidance),
    `not "${p2.facingNote ?? ""}" · satır "${(p2.guidance ?? "").slice(0, 120)}"`,
  );
  check(
    "FAZ 2 · radar/prob açısı 'ölçülmüş cihaz yönü' diye SUNULMADI",
    !p2.arrowShown && !/°/.test(String(p2.badge ?? "")),
    `rozet "${p2.badge ?? ""}"`,
  );

  const deg3 = Number(p3.arrowDeg);
  const dir3 = p3.arrowDirection || null;
  check(
    "FAZ 3 · baş 233°: iğne TERS yöne döndü (A/B)",
    p3.arrowShown === true && Number.isFinite(deg3) && Math.abs(deg3 - 233) <= 2,
    `etiket "${p3.arrowLabel ?? ""}" → ${p3.arrowDeg} · ${p3.flipMs ?? "?"} ms · ${p3.frames ?? "?"} kare`,
  );
  // NOKTA VERİSİ SABİTKEN tazelenme: sonda her karede AYNI nokta dizisini basar,
  // yani iğnenin dönmesi nokta imzasına bağlı olamaz. Eski kapı bu durumda
  // hiç çizmiyordu (`reason:"unchanged"`).
  check(
    "FAZ 3 · NOKTA VERİSİ SABİTken yalnız baş değişti (nokta imzası beklemeden)",
    p3.arrowShown === true && Number.isFinite(Number(p3.flipMs)) && Number(p3.frames) > 0,
    `nokta dizisi sabit · ${p3.frames ?? "?"} yayın · dönüş ${p3.flipMs ?? "?"} ms`,
  );
  // SÜRE KAPISI: 180°'lik sıçrama pencereyi atar ve hızlı kanıt eşiğiyle
  // (6 örnek) iğne ~1,5 s'de döner. Eski davranış 40 örneklik halkayı bekliyordu
  // (ölçüldü: 29,7 s). 2 s üstü = düzeltme etkisiz.
  check(
    "FAZ 3 · iğne 2 s İÇİNDE yeni açıya döndü (sıçrama → pencere sıfır)",
    Number.isFinite(Number(p3.flipMs)) && Number(p3.flipMs) <= 2000,
    `dönüş ${p3.flipMs ?? "?"} ms (nokta verisi sabit · ${p3.frames ?? "?"} yayın)`,
  );
  check(
    "FAZ 3 · dönüş cümlesi YENİ açıya göre (206°−233° = −27° → sol)",
    typeof p3.guidance === "string" && !/cihaz yönü ölçülmedi/.test(p3.guidance)
      && /sola/.test(p3.guidance) && !/sağa dön/.test(p3.guidance),
    `satır "${(p3.guidance ?? "").slice(0, 140)}"`,
  );
  check(
    "FAZ 3 · yön vektörü 53°'nin tersi (cos233, 0, sin233)",
    Array.isArray(dir3) && dir3.length === 3
      && Math.abs(dir3[0] - Math.cos((233 * Math.PI) / 180)) <= 0.05
      && Math.abs(dir3[2] - Math.sin((233 * Math.PI) / 180)) <= 0.05,
    `yön ${JSON.stringify(dir3)}`,
  );
  return checks;
}

export async function runHeadingProbe(opts, deps = {}) {
  const log = deps.log || ((line) => console.log(line));
  const publish = deps.publish || publishFrame;
  const pageScript = readFileSync(join(HERE, "liveHeadingProbePage.js"), "utf8");
  const started = { server: null, browser: null, relay: null };
  const points = scanPoints({ x: 6, y: 3 }, { spanX: 12, spanY: 6 });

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
    if (!candidates.length) throw new Error("Chromium bulunamadı — VOTEX_E2E_BROWSER ile yol ver");
    const args = [
      `--remote-debugging-port=${opts.port}`,
      `--user-data-dir=${join(tmpdir(), `votex-heading-${process.pid}`)}`,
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
  let publisher = null;
  /** Yayınlanan kare sayısı (faz başına) — ölçümde raporlanır. */
  let frames = 0;
  // NOKTALAR BİREBİR AYNI: her yayında AYNI dizi gönderilir (nokta imzası sabit).
  // Ölçülen şey tam olarak bu: nokta verisi değişmeden YALNIZ baş değişince
  // iğnenin/rozetin aynı turda tazelenmesi (`headingDrawKey`, 0.4.793).
  const publishLoop = (row, note) => {
    if (publisher) clearInterval(publisher);
    frames = 0;
    publisher = setInterval(() => {
      frames += 1;
      void publish(opts.relayUrl, { points, row, note });
      // 120 ms: sıçramadan sonra panel HER TURDA (250 ms) köprüyü yoklar; hızlı
      // kanıt 6 örnek ≈ 1,5 s'de dolar. Önce 300 ms'de bir basılıyordu.
    }, 120);
  };
  const measure = async (phase) => {
    await evaluate(client, `globalThis.__votexHeadingPhase = ${phase}; true`, 10_000);
    const out = await evaluate(client, pageScript, opts.timeoutMs);
    log(`🔵 FAZ ${phase}: ${JSON.stringify(out?.info || {}).slice(0, 900)}`);
    return out?.info || {};
  };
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

    let boot = null;
    const bootAt = Date.now();
    while (Date.now() - bootAt < 90_000) {
      try {
        boot = await evaluate(client, `({
          bound: document.getElementById('votex-ray')?.dataset?.bound ?? '',
          module: document.body.dataset.module || '',
          splash: document.getElementById('boot-splash')?.hidden ?? null,
        })`, 15_000);
      } catch {
        boot = null;
      }
      if (boot?.bound === "1" && boot?.module && boot?.splash === true) break;
      await wait(500);
    }
    log(`🔵 Açılış: ${JSON.stringify(boot)} (${Math.round((Date.now() - bootAt) / 1000)} s)`);
    if (boot?.bound !== "1") throw new Error("ray açılışta bağlanmadı (uygulama kendi akışı)");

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

    // Tarama: tespit doğsun (seçim yapılabilir olsun diye).
    let rowsNow = 0;
    const rowsAt = Date.now();
    while (Date.now() - rowsAt < 60_000) {
      await publish(opts.relayUrl, { points, row: null, note: "ölçüm: tarama (obje sahnede)" });
      rowsNow = Number(await evaluate(
        client,
        "document.getElementById('live-structure-list')?.children?.length ?? 0",
        10_000,
      )) || 0;
      if (rowsNow > 0) break;
      await wait(2500);
    }
    log(`🔵 Liste satırı: ${rowsNow}`);
    await evaluate(client, `(() => {
      const list = document.getElementById('live-structure-list');
      const row = [...(list?.children || [])].find((el) => el.getAttribute?.('role') === 'option') || list?.children?.[0] || null;
      row?.click();
      return !!row;
    })()`, 10_000);

    // FAZ 1 — baş 53° (12+ örnek: 400 ms'de bir yayın).
    publishLoop(deviceRow({ deg: 53 }), "ölçüm: baş 53°");
    const phase1 = { ...(await measure(1)), frames };
    // FAZ 2 — pusula kanalı 0: kapı düşer, gerekçe yazılır.
    publishLoop(deviceRow({ deg: 53, field: 0 }), "ölçüm: pusula kanalı yok");
    const phase2 = { ...(await measure(2)), frames };
    // FAZ 3 — A/B: baş 233°, NOKTALAR AYNI.
    publishLoop(deviceRow({ deg: 233 }), "ölçüm: baş 233°");
    const phase3 = { ...(await measure(3)), frames };

    const report = {
      checks: headingVerdicts({ phase1, phase2, phase3 }),
      info: {
        boot,
        liveReady,
        rowsNow,
        // Ölçümün kurulumu: nokta dizisi aynı (imza sabit) — baş dışında hiçbir
        // girdi değişmedi.
        pointsFrozen: true,
        pointsCount: points.length,
        phase1,
        phase2,
        phase3,
        exceptions: exceptions.slice(0, 6),
        pageErrors: pageErrors.slice(0, 6),
      },
      errors: [...exceptions, ...pageErrors],
    };
    if (opts.screenshot) {
      const shot = await client.send("Page.captureScreenshot", { format: "png" });
      mkdirSync(dirname(opts.screenshot), { recursive: true });
      writeFileSync(opts.screenshot, Buffer.from(shot.data, "base64"));
      log(`📸 ekran görüntüsü: ${opts.screenshot}`);
    }
    return { report, started };
  } finally {
    if (publisher) clearInterval(publisher);
    client.close();
  }
}

async function main() {
  const opts = parseLiveProbeArgs(process.argv.slice(2));
  // Bu ölçüm HER ZAMAN gerçek Vite dev sayfasını kullanır.
  opts.url = `http://localhost:${opts.devPort}/`;
  opts.relayUrl = `http://127.0.0.1:${opts.relayPort}/`;
  opts.builtPage = false;
  let started = null;
  try {
    const out = await runHeadingProbe(opts);
    started = out.started;
    console.log("");
    console.log(formatReport(out.report));
    console.log(`   bilgi: ${JSON.stringify(out.report.info).slice(0, 6000)}`);
    if (out.report?.info?.exceptions?.length) {
      console.log(`   istisnalar: ${out.report.info.exceptions.join(" | ").slice(0, 500)}`);
    }
    const verdict = summarize(out.report);
    const passed = (verdict.checks || []).filter((c) => c.ok).length;
    console.log(`SONUÇ: ${verdict.ok ? "GEÇTİ" : "KALDI"} · ${passed}/${(verdict.checks || []).length} kontrol`);
    stopStarted(started);
    process.exit(verdict.ok ? 0 : 1);
  } catch (error) {
    stopStarted(started || { server: null, browser: null, relay: null });
    console.error(`❌ cihaz yönü ölçümü çalıştırılamadı: ${error?.message || error}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
