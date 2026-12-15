#!/usr/bin/env node
/**
 * liveGridResetPanelProbe.mjs — KAFES SIFIRLAMA SATIRI GERÇEK ARAYÜZDE GÖRÜNÜYOR MU?
 *
 * Soru: `#live-grid-resets` satırı çalışan uygulamada (Vite + Chromium) doğru
 * metinle render oluyor mu — büyüme turunda `kafes sıfırı 0`, birim → metre
 * geçişinde `kafes sıfırı 1 · …`, oynatmada BOŞ, oynatma sonrası canlıda yine
 * canlı sayacın kendisi?
 *
 * Ölçüm ÜRETİM zincirinden geçer (ikinci bir kurulum yok):
 *   Node → ölçüm köprüsü (1497) → sayfa `relayClient` (fetch :1422 → 1497)
 *        → panelin kendi canlı turu → `drawSurface` → `renderStatus`
 *        → `#live-grid-resets` DOM metni
 * Oynatma yolu: panelin kendi `loadLiveRecording`i + GERÇEK ▶/⏹ düğmeleri;
 * yalnız köprü komutları (`session_recording_library` · `load_session_recording`)
 * taklit edilir (mevcut e2e sonda sözleşmesi).
 *
 * SATIR GÖRÜNÜRLÜĞÜ: satır TEŞHİS katlamasının içindedir (varsayılan KAPALI).
 * Bu sonda katlamayı açar, satırın GERÇEKTEN çizildiğini `getBoundingClientRect`
 * ile ölçer ve kartın PNG'sini yazar — yalnız `textContent` yetmez.
 *
 * Kullanım: `node scripts/liveGridResetPanelProbe.mjs [--headed] [--port=9341]`
 * Çıkış: tüm kontroller geçerse 0.
 */

import { spawn } from "node:child_process";
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  CdpClient,
  browserCandidates,
  cdpTargets,
  evaluate,
  stopStarted,
  waitForServer,
  waitForTargets,
} from "./e2e_panel_framing.mjs";

import {
  INTERFACE_START,
  INTERFACE_END,
  writeInterfaceSection,
} from "./liveGridResetReport.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Ölçüm köprüsü ayrı portta: uygulamanın kendi 1422 yayını karışmaz. */
export const PANEL_PROBE_RELAY_PORT = 1497;

/** Kayıt klasörü (uygulamanın kendi yolu). */
export function recordingsDir() {
  return join(process.env.APPDATA || "", "Votex", "recordings");
}

/**
 * Oynatma kaydı: EN YENİ `.bin` (boyut sınırı: dosya tarayıcıya verilir).
 * Konum kapısı bir kaydı reddetse de oynatma konumsuz seriyi oynatır
 * (`recordingHasPlayable`) — bu yüzden nokta sayısı seçim ölçütü değil.
 */
export function latestRecording({ dir = recordingsDir(), maxBytes = 8_000_000 } = {}) {
  try {
    const entries = readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith(".bin"))
      .map((name) => ({ path: join(dir, name), name, bytes: statSync(join(dir, name)).size, mtimeMs: statSync(join(dir, name)).mtimeMs }))
      .filter((entry) => entry.bytes > 0 && entry.bytes <= maxBytes)
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
    return entries[0] || null;
  } catch {
    return null;
  }
}


const REPORT_PATH = join(ROOT, "reports", "canli-sinyal", "kafes-sifirlama.md");
const SHOT_PATH = join(ROOT, "reports", "canli-sinyal", "kafes-sifirlama-arayuz.png");

/** Deterministik ölçüm noktaları: x/y 0…span, sabit taban + (6,3) tepesi. */
export function scanPoints(spanX, spanY, step) {
  const points = [];
  for (let x = 0; x <= spanX + 1e-9; x += step) {
    for (let y = 0; y <= spanY + 1e-9; y += step) {
      const d2 = (x - 6) ** 2 + (y - 3) ** 2;
      points.push({
        x: Number(x.toFixed(3)),
        y: Number(y.toFixed(3)),
        magnetic: Number((100 + 420 * Math.exp(-d2 / (2 * 0.7 * 0.7))).toFixed(1)),
      });
    }
  }
  return points;
}

/**
 * Fazlar: başlangıç (12 m) → büyüme (40×30 m) → geçiş (12 m) → oynatma sonrası
 * canlı (12 m, farklı nokta sayısı: çizim kapısı `unchanged` yeni kareyi atlamaz).
 */
export function phases() {
  return {
    start: scanPoints(12, 12, 1),
    growth: scanPoints(40, 30, 2),
    transition: scanPoints(12, 12, 0.125),
    afterReplay: scanPoints(12, 12, 0.25),
  };
}

const ZERO = /^kafes sıfırı 0$/;
const ONE = /^kafes sıfırı 1 · son \d+(?:,\d+)?×\d+(?:,\d+)? → \d+(?:,\d+)?×\d+(?:,\d+)? m · hücre \d+(?:,\d+)? → \d+(?:,\d+)? m · res \d+ → \d+$/;

/** Sayfadan okunan ham ölçümlerden HÜKÜMLER — karar Node'da (sayfa hüküm vermez). */
export function gridResetPanelVerdicts({
  phases = {},
  fold = null,
  replay = null,
  afterReplay = null,
  shot = null,
  errors = [],
  // Oynatma sonrası canlı satır deseni: tarayıcı koşumu TAM 1 bekler; kabuk
  // koşumu en az 1 (kayıt planından sonra sayaç artmış olabilir) — "bayat/0"
  // yine elenir.
  afterPattern = /^kafes sıfırı 1 · son /,
} = {}) {
  const checks = [];
  const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });
  const row = (phase) => String(phase?.rowText ?? "");
  const start = row(phases.start);
  const growth = row(phases.growth);
  const transition = row(phases.transition);
  const replayText = String(replay?.rowText ?? "…");
  const afterText = String(afterReplay?.rowText ?? "…");

  check("satır DOM'da ve TEŞHİS katlamasının İÇİNDE", fold?.rowExists === true && fold?.rowInFold === true,
    `var ${fold?.rowExists} · katlama içinde ${fold?.rowInFold}`);
  check("başlangıç turu: \"kafes sıfırı 0\"", ZERO.test(start), `"${start}"`);
  check("büyüme turu: sayaç 0'da KALIR (yanlış sıfırlama yok)", ZERO.test(growth) && growth === start,
    `"${growth}" · büyüme çerçevesi ${String(phases.growth?.frameNote ?? "").slice(0, 60)}`);
  check("birim → metre geçişinde sayaç TAM 1 ve geçiş ölçüleri yazılır", ONE.test(transition), `"${transition}"`);
  check("katlama açılınca satır GÖRÜNÜR çizilir (yükseklik > 0)", fold?.foldOpen === true
    && fold?.rowVisible === true && Number(fold?.rowHeight) >= 8,
    `açık ${fold?.foldOpen} · görünür ${fold?.rowVisible} · ${fold?.rowWidth}×${fold?.rowHeight} px · display ${fold?.display}`);
  check("OYNATMA sırasında satır BOŞ", replay?.replaying === true && replayText === "",
    `oynatma ${replay?.replaying} · "${replayText}"`);
  check("oynatma sonrası canlı tur: satır yine canlı sayacı yazar (bayat sayı yok)",
    afterPattern.test(afterText) && afterReplay?.replaying === false,
    `"${afterText}"`);
  check("kart PNG'si yazıldı (boş kare değil)", Number(shot?.bytes) > 8_000, `${shot?.path || "yok"} · ${shot?.bytes || 0} B`);
  check("sayfada yakalanan hata yok", Array.isArray(errors) && errors.length === 0, (errors || []).slice(0, 3).join(" · "));
  return checks;
}

/** Sayfa içi okuma: satır metni + katlama görünürlüğü + durum satırları. */
const READ_UI = `(() => {
  const el = document.getElementById("live-grid-resets");
  const fold = document.getElementById("live-diagnostic-fold");
  const rect = el ? el.getBoundingClientRect() : null;
  const style = el ? getComputedStyle(el) : null;
  const stream = String(document.getElementById("live-stream-status")?.textContent || "").trim();
  return {
    rowExists: !!el,
    rowInFold: !!(el && fold && fold.contains(el)),
    rowText: el ? String(el.textContent || "").trim() : null,
    foldOpen: fold ? fold.open === true : null,
    rowWidth: rect ? Number(rect.width.toFixed(1)) : 0,
    rowHeight: rect ? Number(rect.height.toFixed(1)) : 0,
    rowVisible: !!(rect && rect.width > 0 && rect.height > 0
      && style && style.visibility !== "hidden" && style.display !== "none"),
    display: style ? style.display : null,
    stream,
    replaying: /^oynatma:/.test(stream),
    startDisabled: document.getElementById("btn-live-replay-start")?.disabled ?? null,
    frameNote: String(document.getElementById("live-frame-note")?.textContent || "").trim(),
    replayStatus: String(document.getElementById("live-replay-status")?.textContent || "").trim(),
    module: String(document.body?.dataset?.module || ""),
  };
})()`;

function publish(relayUrl, points, note) {
  return fetch(new URL("publish", relayUrl), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      at: Date.now(),
      unit: "m",
      positionNote: note,
      row: null,
      record: { active: true, text: "kafes sıfırlama ölçümü" },
      points,
    }),
  }).then((res) => ({ ok: res.ok, status: res.status }))
    .catch((error) => ({ ok: false, status: 0, text: String(error) }));
}

export async function runGridResetPanelProbe(opts = {}, deps = {}) {
  const log = deps.log || ((line) => console.log(line));
  const started = { server: null, browser: null, relay: null };
  const devUrl = opts.devUrl || "http://localhost:1420/";
  const relayUrl = opts.relayUrl || `http://127.0.0.1:${PANEL_PROBE_RELAY_PORT}/`;
  const port = Number(opts.port) || 9341;
  const recordingEntry = opts.recording
    ? { path: opts.recording, name: opts.recording.split(/[\\/]/).pop(), bytes: statSync(opts.recording).size }
    : latestRecording();
  if (!recordingEntry) throw new Error("oynatma kaydı bulunamadı (--recording=<yol> verin)");

  if (!(await waitForServer(relayUrl, 1200))) {
    log(`🔵 Ölçüm köprüsü (port ${PANEL_PROBE_RELAY_PORT})…`);
    started.relay = spawn(process.execPath, ["scripts/liveRelay.mjs"], {
      cwd: ROOT,
      stdio: "ignore",
      windowsHide: true,
      env: { ...process.env, VOTEX_RELAY_PORT: String(PANEL_PROBE_RELAY_PORT) },
    });
    if (!(await waitForServer(relayUrl, 30_000))) throw new Error("ölçüm köprüsü açılamadı");
  }
  if (!(await waitForServer(devUrl, 4000))) {
    log("🔵 Vite dev sunucusu…");
    started.server = spawn("npm", ["run", "dev:vite"], { cwd: ROOT, shell: true, stdio: "ignore" });
    if (!(await waitForServer(devUrl, 60_000))) throw new Error("Vite dev sunucusu açılamadı");
  }

  let target = (await cdpTargets(port)).find((t) => t.type === "page") || null;
  if (!target) {
    const candidates = browserCandidates();
    if (!candidates.length) throw new Error("Chromium bulunamadı — VOTEX_E2E_BROWSER ile yol ver");
    const args = [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${join(tmpdir(), `votex-grid-reset-${process.pid}`)}`,
      "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--hide-scrollbars",
      "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
      "--window-size=1400,950",
    ];
    if (!opts.headed) args.push("--headless=new");
    log(`🔵 Tarayıcı: ${candidates[0]}${opts.headed ? "" : " (headless)"}`);
    started.browser = spawn(candidates[0], [...args, `${devUrl}?run=${Date.now()}`], { stdio: "ignore" });
    target = await waitForTargets(port, 30_000);
    if (!target) throw new Error("CDP sayfası bulunamadı");
  }

  const client = await CdpClient.connect(target.webSocketDebuggerUrl);
  const errors = [];
  const phasesRead = {};
  let foldRead = null;
  let replayRead = null;
  let afterRead = null;
  let shot = null;
  let recordingInfo = null;
  let publisher = null;
  const stopPublishing = () => {
    if (publisher) clearInterval(publisher);
    publisher = null;
  };
  const pump = (points, note) => {
    stopPublishing();
    publisher = setInterval(() => { void publish(relayUrl, points, note); }, 400);
  };
  const readUi = async (timeoutMs = 20_000) => {
    try {
      return await evaluate(client, READ_UI, timeoutMs);
    } catch {
      return null;
    }
  };
  const untilUi = async (predicate, timeoutMs = 60_000) => {
    const t0 = Date.now();
    let last = null;
    for (;;) {
      last = await readUi();
      if (last && predicate(last)) return last;
      if (Date.now() - t0 > timeoutMs) return last;
      await wait(350);
    }
  };

  try {
    await client.send("Runtime.enable");
    await client.send("Page.enable");
    client.on("Runtime.exceptionThrown", (p) => {
      const text = String(p?.exceptionDetails?.exception?.description || p?.exceptionDetails?.text || "");
      if (text) errors.push(text.split("\n").slice(0, 2).join(" · ").slice(0, 300));
    });
    client.on("Runtime.consoleAPICalled", (p) => {
      if (p?.type !== "error") return;
      const text = (p?.args || []).map((a) => String(a?.value ?? a?.description ?? "")).join(" ").slice(0, 300);
      if (text) errors.push(`[error] ${text}`);
    });
    await client.send("Emulation.setDeviceMetricsOverride", {
      width: 1400, height: 950, deviceScaleFactor: 1, mobile: false,
    });
    // KÖPRÜ ADRESİ SAYFADA 1497'YE ÇEVRİLİR: masaüstü uygulamasının 1422 yayını
    // ölçüme karışmaz; veri yolu aynıdır (relayClient → panel → drawSurface).
    await client.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
        const original = globalThis.fetch;
        if (typeof original !== "function") return;
        globalThis.fetch = function (input, init) {
          try {
            const url = typeof input === "string" ? input : (input && input.url);
            if (typeof url === "string" && url.includes(":1422")) {
              return original.call(this, url.replace(":1422", ":${PANEL_PROBE_RELAY_PORT}"), init);
            }
          } catch { /* aynen geçir */ }
          return original.call(this, input, init);
        };
      })();`,
    });
    const bootUrl = `${devUrl}?run=${Date.now()}`;
    log(`🔵 Sayfa: ${bootUrl} · oynatma kaydı ${recordingEntry.name}`);
    await client.send("Page.navigate", { url: bootUrl });

    let boot = null;
    const bootAt = Date.now();
    while (Date.now() - bootAt < 90_000) {
      try {
        boot = await evaluate(client, `({
          bound: document.getElementById('votex-ray')?.dataset?.bound ?? '',
          module: document.body.dataset.module || '',
        })`, 15_000);
      } catch {
        boot = null;
      }
      if (boot?.bound === "1" && boot?.module) break;
      await wait(500);
    }
    log(`🔵 Açılış: ${JSON.stringify(boot)}`);
    if (boot?.bound !== "1") throw new Error("ray açılışta bağlanmadı");

    // CANLI 3D sekmesi: gerçek ray düğmesi; bağlanmadan tıklama düşebiliyor.
    await evaluate(client, "[...document.querySelectorAll('#votex-ray [data-mod=live]')][0]?.click(); true", 10_000);
    const liveReady = await untilUi((ui) => ui.module === "live", 40_000);
    log(`🔵 CANLI 3D: ${JSON.stringify({ module: liveReady?.module })}`);
    if (liveReady?.module !== "live") throw new Error("CANLI 3D modülü açılmadı");

    // ── FAZ 1: başlangıç (12 × 12 m) → sayaç 0 ──
    const set = phases();
    pump(set.start, "kafes: başlangıç");
    const start = await untilUi((ui) => /^canlı: [1-9]\d* nokta/.test(ui.stream) && ZERO.test(ui.rowText || ""), 60_000);
    phasesRead.start = start;
    log(`🔵 başlangıç: "${start?.rowText}" · ${start?.stream}`);

    // ── FAZ 2: BÜYÜME (40 × 30 m) → sayaç 0'da kalır ──
    pump(set.growth, "kafes: büyüme");
    const growth = await untilUi((ui) => /40/.test(ui.frameNote) && ZERO.test(ui.rowText || ""), 60_000);
    phasesRead.growth = growth;
    log(`🔵 büyüme: "${growth?.rowText}" · ${growth?.frameNote}`);

    // ── FAZ 3: BİRİM → METRE (12 × 12 m) → sayaç 1 ──
    pump(set.transition, "kafes: geçiş");
    const transition = await untilUi((ui) => /^kafes sıfırı 1 · son /.test(ui.rowText || ""), 90_000);
    phasesRead.transition = transition;
    log(`🔵 geçiş: "${transition?.rowText}"`);

    // ── GÖRÜNÜRLÜK: katlamayı aç, satır GERÇEKTEN çiziliyor mu + PNG ──
    await evaluate(client, `(() => {
      const fold = document.getElementById("live-diagnostic-fold");
      if (fold) fold.open = true;
      return !!fold;
    })()`, 10_000);
    await wait(500);
    foldRead = await readUi();
    log(`🔵 katlama: açık ${foldRead?.foldOpen} · satır ${foldRead?.rowWidth}×${foldRead?.rowHeight} px · görünür ${foldRead?.rowVisible}`);
    try {
      const clip = await evaluate(client, `(() => {
        const fold = document.getElementById("live-diagnostic-fold");
        const r = fold?.getBoundingClientRect?.();
        return r ? { x: Math.max(0, r.x - 6), y: Math.max(0, r.y - 6), width: Math.max(1, r.width + 12), height: Math.max(1, r.height + 12), scale: 2 } : null;
      })()`, 10_000);
      const png = await client.send("Page.captureScreenshot", { format: "png", ...(clip ? { clip } : {}) });
      const buffer = Buffer.from(png.data, "base64");
      mkdirSync(dirname(SHOT_PATH), { recursive: true });
      writeFileSync(SHOT_PATH, buffer);
      shot = { path: SHOT_PATH, bytes: buffer.length, clip };
      log(`📸 kart: ${SHOT_PATH} (${buffer.length} B)`);
    } catch (error) {
      log(`⚠️ PNG yazılamadı: ${error?.message || error}`);
    }

    // ── OYNATMA: satır BOŞ kalmalı ──
    stopPublishing();
    // YÜKLEME PANELİN KENDİ YOLUNDAN: "Dosya seç" düğmesi tarayıcıda dosya
    // girişini açar ve dosyayı panelin KENDİ `loadLiveRecording`ine verir.
    // Modülü ayrıca `import` etmek ikinci bir modül örneği açıyordu: yükleme
    // oraya yazılıyor, panelin ▶ dinleyicisi kendi (boş) durumunu görüyor ve
    // oynatma BAŞLAMIYORDU. Köprü taklidi de gerekmez: dosya doğrudan verilir.
    const entry = recordingEntry;
    // Dosya KENDİ adıyla verilir: panelin künyesi gerçek kayıt adını yazsın.
    const tmpDir = join(tmpdir(), `votex-replay-${process.pid}`);
    mkdirSync(tmpDir, { recursive: true });
    const tmpRecording = join(tmpDir, entry.name);
    writeFileSync(tmpRecording, readFileSync(entry.path));
    await client.send("DOM.enable").catch(() => {});
    await client.send("Page.setInterceptFileChooserDialog", { enabled: true });
    const chooser = new Promise((resolve) => {
      client.on("Page.fileChooserOpened", (payload) => resolve(payload));
      setTimeout(() => resolve(null), 15_000);
    });
    await evaluate(client, `(() => { document.getElementById("btn-live-replay-pick")?.click(); return true; })()`, 10_000);
    const opened = await chooser;
    if (!opened?.backendNodeId) throw new Error("dosya seçici açılmadı");
    await client.send("DOM.setFileInputFiles", { files: [tmpRecording], backendNodeId: opened.backendNodeId });
    await client.send("Page.setInterceptFileChooserDialog", { enabled: false }).catch(() => {});
    log(`🔵 dosya: ${entry.name} (${entry.bytes} B)`);
    recordingInfo = { name: entry.name, bytes: entry.bytes };
    const armed = await untilUi((ui) => ui.startDisabled === false && ui.replayStatus.includes(entry.name), 60_000);
    log(`🔵 oynatma hazır: ${armed?.replayStatus} · ▶ pasif ${armed?.startDisabled}`);
    if (armed?.startDisabled !== false) throw new Error(`oynatma düğmesi etkinleşmedi: ${armed?.replayStatus}`);
    await evaluate(client, `(() => { document.getElementById('btn-live-replay-start')?.click(); return true; })()`, 10_000);
    const playing = await untilUi((ui) => ui.replaying === true, 30_000);
    replayRead = playing;
    log(`🔵 oynatma: ${String(playing?.stream).slice(0, 60)} · satır "${playing?.rowText}"`);
    await evaluate(client, `(() => { document.getElementById('btn-live-replay-stop')?.click(); return true; })()`, 10_000);
    try { rmSync(tmpDir, { recursive: true, force: true }); } catch { /* geçici dosya zaten yok */ }
    await wait(600);

    // ── OYNATMA SONRASI CANLI TUR: satır canlı sayacın kendisi olmalı ──
    pump(set.afterReplay, "kafes: oynatma sonrası");
    afterRead = await untilUi((ui) => /^canlı: [1-9]\d* nokta/.test(ui.stream) && /^kafes sıfırı 1 · son /.test(ui.rowText || ""), 60_000);
    log(`🔵 oynatma sonrası: "${afterRead?.rowText}" · ${afterRead?.stream}`);
  } finally {
    stopPublishing();
    client.close();
  }

  const checks = gridResetPanelVerdicts({
    phases: phasesRead, fold: foldRead, replay: replayRead, afterReplay: afterRead, shot, errors,
  });
  return {
    checks,
    info: {
      devUrl,
      relayUrl,
      recording: recordingInfo,
      phases: phasesRead,
      fold: foldRead,
      replay: replayRead,
      afterReplay: afterRead,
      shot,
      errors: errors.slice(0, 6),
    },
    started,
  };
}

/** Rapor bölümü — gerçek arayüz kanıtı (işaretlerin arasına yazılır). */
export function formatInterfaceSection(report = {}, meta = {}) {
  const checks = Array.isArray(report.checks) ? report.checks : [];
  const info = report.info || {};
  const passed = checks.filter((c) => c.ok).length;
  const failed = checks.filter((c) => !c.ok);
  const line = (label, value) => `- ${label}: ${value || "—"}`;
  const shotName = info.shot?.path ? String(info.shot.path).replace(/\\/g, "/").split("/").pop() : null;
  return [
    INTERFACE_START,
    "## Gerçek arayüz kanıtı (dev sunucu + Chromium)",
    "",
    `Koşum: \`npm run test:e2e:live-grid-resets\` · ${new Date().toISOString()}`,
    `Ortam: ${meta.devUrl || info.devUrl} · 1400×950 · Chromium (CDP${meta.headed ? " · pencereli" : " · headless"})`,
    "Yol: ölçüm köprüsü (1497) → `relayClient` (sayfada `:1422` → 1497) → panelin üretim turu → `drawSurface` → `renderStatus` → `#live-grid-resets`",
    `Kayıt (oynatma): \`${info.recording?.name || "—"}\` · ${info.recording?.bytes || 0} bayt — panelin kendi dosya seçicisi (\`#btn-live-replay-pick\`) → kendi \`loadLiveRecording\`i → GERÇEK ▶/⏹ düğmeleri`,
    "",
    "| faz | durum satırı | `#live-grid-resets` |",
    "|---|---|---|",
    `| başlangıç (12 × 12 m) | ${cell(info.phases?.start?.stream)} | ${cell(info.phases?.start?.rowText)} |`,
    `| büyüme (40 × 30 m) | ${cell(info.phases?.growth?.stream)} | ${cell(info.phases?.growth?.rowText)} |`,
    `| birim → metre (12 × 12 m) | ${cell(info.phases?.transition?.stream)} | ${cell(info.phases?.transition?.rowText)} |`,
    `| oynatma | ${cell(info.replay?.stream)} | ${cell(info.replay?.rowText)} *(boş)* |`,
    `| oynatma sonrası canlı | ${cell(info.afterReplay?.stream)} | ${cell(info.afterReplay?.rowText)} |`,
    "",
    line("TEŞHİS katlaması (açık)", info.fold?.foldOpen === true
      ? `evet · satır ${info.fold.rowWidth}×${info.fold.rowHeight} px · görünür ${info.fold.rowVisible}`
      : `hayır (${info.fold?.foldOpen})`),
    line("Kontroller", `${passed}/${checks.length} geçti${failed.length ? ` · KALAN: ${failed.map((c) => c.name).join(" · ")}` : ""}`),
    line("Sayfa hatası", (info.errors || []).length ? info.errors.join(" · ") : "yok"),
    shotName ? `![Kafes sıfırlama satırı — TEŞHİS katlaması açık](${shotName})` : "",
    INTERFACE_END,
  ].join("\n");
}

function cell(text) {
  const value = String(text ?? "");
  return value ? `\`${value.replace(/\|/g, "\\|")}\`` : "—";
}

async function main() {
  const opts = { port: 9341, headed: false, recording: null };
  for (const raw of process.argv.slice(2)) {
    const arg = String(raw);
    if (arg.startsWith("--port=")) opts.port = Number(arg.slice(7)) || opts.port;
    else if (arg.startsWith("--recording=")) opts.recording = arg.slice("--recording=".length);
    else if (arg === "--headed") opts.headed = true;
  }
  try {
    const out = await runGridResetPanelProbe(opts);
    const failed = out.checks.filter((c) => !c.ok);
    console.log("");
    for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);
    // KANIT rapora yazılır (üretim raporunun işaretli bölümü; koşum onu korur).
    writeInterfaceSection(REPORT_PATH, formatInterfaceSection({ checks: out.checks, info: out.info }, {
      devUrl: out.info.devUrl,
      headed: opts.headed,
    }));
    console.log(`\n📝 rapor: ${REPORT_PATH}`);
    console.log(`SONUÇ: ${failed.length ? "KALDI" : "GEÇTİ"} · ${out.checks.length - failed.length}/${out.checks.length} kontrol`);
    stopStarted(out.started);
    if (out.started?.relay) { try { out.started.relay.kill(); } catch { /* yok say */ } }
    process.exit(failed.length ? 1 : 0);
  } catch (error) {
    console.error(`❌ kafes sıfırlama arayüz ölçümü çalıştırılamadı: ${error?.message || error}`);
    stopStarted({});
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-sinyal/kafes-sifirlama.md",
];
