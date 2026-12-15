#!/usr/bin/env node
/**
 * liveTrackAnchorPanelProbe.mjs — İZ KİMLİK ÇAPASI GERÇEK SAYFADA ÇALIŞIYOR MU?
 *
 * Soru (kod değişikliği `ui/live/livePanel.js` + `ui/live/liveDetectionTrack.js`):
 * canlı liste iz katmanını okur (`analyzeLiveCells` → `tracker`). Çapa AÇIKKEN
 * eşleştirme izin İLK ölçü kutusuna göre yapılır; KAPALIYKEN referans son ölçüye
 * kayar ve zincir kurup komşu tespiti yutabilir. Bu sonda AYNI girdiyi gerçek
 * sayfada iki kez akıtır: bir kez çapa açık, bir kez kapalı (`__VOTEX_TEST_TRACK_ANCHOR__`
 * sınama kapısı), ve sayıları DOM + `__votexSurfaceDiag()` üzerinden okur.
 *
 * Yol (üretim): Node → ölçüm köprüsü (1497) → sayfa `relayClient` (fetch :1422 →
 * 1497) → panelin canlı turu → `drawSurface` → GERÇEK "Analiz Et" düğmesi →
 * `analyzeLiveCells` → `updateDetectionTracker` → `#live-structure-list` +
 * `__votexSurfaceDiag().tracks`.
 *
 * OYNATMA: panelin kendi dosya seçicisi + GERÇEK ▶/⏹ düğmeleri; oynatmada
 * `matchAnchor` KAPALI olmalı (120 ms kare ölçülmedi) ve oynatma izleri çapa
 * taşımamalı. Oynatma sonrası canlı tur çapayı yeniden açar (regresyon yok).
 *
 * Kullanım: `node scripts/liveTrackAnchorPanelProbe.mjs [--headed] [--port=9343]`
 * Çıkış: tüm kontroller geçerse 0. Rapor: reports/canli-sinyal/iz-capasi.md
 */

import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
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
import { latestRecording, PANEL_PROBE_RELAY_PORT } from "./liveGridResetPanelProbe.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const REPORT_PATH = join(ROOT, "reports", "canli-sinyal", "iz-capasi.md");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Çapa AÇIK/KAPALI aynı girdi: tek tepeli 12 × 12 m tarama (metre). */
export function peakScan({ span = 12, step = 1, peakX = 6, peakY = 6, amp = 420, sigma = 0.7 } = {}) {
  const points = [];
  for (let x = 0; x <= span + 1e-9; x += step) {
    for (let y = 0; y <= span + 1e-9; y += step) {
      const d2 = (x - peakX) ** 2 + (y - peakY) ** 2;
      points.push({
        x: Number(x.toFixed(3)),
        y: Number(y.toFixed(3)),
        magnetic: Number((100 + amp * Math.exp(-d2 / (2 * sigma * sigma))).toFixed(1)),
      });
    }
  }
  return points;
}

/**
 * Sayfadan okunan iki koşumdan HÜKÜMLER — karar Node'da (sayfa hüküm vermez).
 *
 * @param {{on?:object|null, off?:object|null, replay?:object|null,
 *   liveAfterReplay?:object|null, errors?:string[]}} input
 */
export function trackAnchorVerdicts({
  on = null,
  off = null,
  replay = null,
  liveAfterReplay = null,
  errors = [],
} = {}) {
  const checks = [];
  const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });
  const tracks = (read) => (Array.isArray(read?.tracks) ? read.tracks : []);
  const rows = (read) => Number(read?.rows) || 0;
  const ids = (read) => tracks(read).map((t) => t.id);
  const anchor = (read) => tracks(read)[0]?.anchor ?? null;
  const detection = (read) => tracks(read)[0]?.detection ?? null;

  check("çapa AÇIK: ilk turda tek iz, çapa ilk ölçüde dolu",
    tracks(on?.base).length === 1 && !!anchor(on?.base),
    `iz ${tracks(on?.base).length} · çapa ${JSON.stringify(anchor(on?.base))}`);
  check("çapa AÇIK: aynı cisim kayınca YENİ iz açmaz (kimlik korunur)",
    tracks(on?.drift).length === 1 && ids(on?.drift)[0] === ids(on?.base)[0],
    `iz ${ids(on?.base).join(",")} → ${ids(on?.drift).join(",")}`);
  check("çapa AÇIK: çapa SABİT kalır, gösterilen ölçü tazelenir",
    anchor(on?.drift)?.x === anchor(on?.base)?.x
      && Number(detection(on?.drift)?.x) !== Number(detection(on?.base)?.x),
    `çapa ${anchor(on?.base)?.x} → ${anchor(on?.drift)?.x} · ölçü ${detection(on?.base)?.x} → ${detection(on?.drift)?.x}`);
  check("çapa AÇIK: komşu yapı ayrı iz olarak KALIR (zincirleme yutma yok)",
    tracks(on?.final).length >= 2 && new Set(ids(on?.final)).size === tracks(on?.final).length,
    `iz ${ids(on?.final).join(",")} · liste ${rows(on?.final)} satır`);
  check("çapa KAPALI: aynı girdi zinciri kurar (komşu kimliği yutulur)",
    tracks(off?.final).length < tracks(on?.final).length,
    `kapalı ${ids(off?.final).join(",") || "—"} · açık ${ids(on?.final).join(",")}`);
  check("çapa AÇIK eşleşen iz sayısı KAPALI'dan az değil",
    tracks(on?.final).length >= tracks(off?.final).length,
    `açık ${tracks(on?.final).length} · kapalı ${tracks(off?.final).length}`);
  check("çapa AÇIK listenin DOM'u da KAPALI'dan eksik değil",
    rows(on?.final) >= rows(off?.final) && rows(on?.final) >= 1,
    `açık ${rows(on?.final)} · kapalı ${rows(off?.final)}`);
  check("OYNATMA: eşleştirme çapası KAPALI (120 ms kare ölçülmedi)",
    replay?.matchAnchor === false && Number(replay?.pass) > 0,
    `matchAnchor ${replay?.matchAnchor} · tur ${replay?.pass}`);
  check("OYNATMA: izler çapa taşımaz (canlı kuralı oynatmaya sızmaz)",
    tracks(replay).every((t) => t.anchor === null),
    `${tracks(replay).length} iz · çapalı ${tracks(replay).filter((t) => t.anchor).length}`);
  check("oynatma sonrası CANLI tur çapayı yine açar (regresyon yok)",
    liveAfterReplay?.matchAnchor === true && tracks(liveAfterReplay).some((t) => !!t.anchor),
    `matchAnchor ${liveAfterReplay?.matchAnchor} · çapalı iz ${tracks(liveAfterReplay).filter((t) => t.anchor).length}`);
  check("sayfada yakalanan hata yok", Array.isArray(errors) && errors.length === 0,
    (errors || []).slice(0, 3).join(" · "));
  return checks;
}

const READ_UI = `(() => {
  const diag = typeof globalThis.__votexSurfaceDiag === "function" ? globalThis.__votexSurfaceDiag() : null;
  const list = document.getElementById("live-structure-list");
  return {
    diag,
    rows: list ? list.children.length : 0,
    stream: String(document.getElementById("live-stream-status")?.textContent || "").trim(),
    analysisNote: String(document.getElementById("live-analysis-note")?.textContent || "").trim(),
    replaying: /^oynatma:/.test(String(document.getElementById("live-stream-status")?.textContent || "").trim()),
    module: String(document.body?.dataset?.module || ""),
    startDisabled: document.getElementById("btn-live-replay-start")?.disabled ?? null,
    replayStatus: String(document.getElementById("live-replay-status")?.textContent || "").trim(),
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
      record: { active: true, text: "iz çapası ölçümü" },
      points,
    }),
  }).then((res) => ({ ok: res.ok, status: res.status }))
    .catch((error) => ({ ok: false, status: 0, text: String(error) }));
}

export async function runTrackAnchorPanelProbe(opts = {}, deps = {}) {
  const log = deps.log || ((line) => console.log(line));
  const started = { server: null, browser: null, relay: null };
  const devUrl = opts.devUrl || "http://localhost:1420/";
  const relayUrl = opts.relayUrl || `http://127.0.0.1:${PANEL_PROBE_RELAY_PORT}/`;
  const port = Number(opts.port) || 9343;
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
      `--user-data-dir=${join(tmpdir(), `votex-track-anchor-${process.pid}`)}`,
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
  const reads = { on: {}, off: {}, replay: null, liveAfterReplay: null };
  let recordingInfo = null;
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
    // Sınama kapısı + köprü adresi: modül yüklenmeden önce yazılır (diag ancak
    // `__VOTEX_TEST_FEED__` açıkken kurulur; üretimde kapalı).
    await client.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
        globalThis.__VOTEX_TEST_FEED__ = true;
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

    await evaluate(client, "[...document.querySelectorAll('#votex-ray [data-mod=live]')][0]?.click(); true", 10_000);
    const readUi = async (timeoutMs = 15_000) => {
      try { return await evaluate(client, READ_UI, timeoutMs); } catch { return null; }
    };
    const untilUi = async (predicate, timeoutMs = 30_000) => {
      const t0 = Date.now();
      let last = null;
      for (;;) {
        last = await readUi();
        if (last && predicate(last)) return last;
        if (Date.now() - t0 > timeoutMs) return last;
        await wait(250);
      }
    };
    const live = await untilUi((ui) => ui.module === "live" && !!ui.diag, 40_000);
    if (live?.module !== "live") throw new Error("CANLI 3D modülü açılmadı");
    // Otomatik analiz KAPATILIR: her fazın turu yalnız gerçek düğmeyle atılır.
    await evaluate(client, `(() => {
      const box = document.getElementById("live-auto-analyze");
      if (box && box.checked) box.click();
      return true;
    })()`, 10_000);
    log("🔵 CANLI 3D hazır · otomatik analiz kapatıldı");

    const clearScene = async () => {
      await evaluate(client, `(() => { document.getElementById("btn-live-clear")?.click(); return true; })()`, 10_000);
      await wait(400);
    };
    const feed = async (points, note) => {
      // YENİ ÇİZİM imza değişimiyle beklenir: nokta sayısı aynı kalır (kayma
      // fazları), sayı tek başına "çizildi" demek değildir.
      const beforeSig = String((await readUi())?.diag?.liveSignature ?? "");
      const res = await publish(relayUrl, points, note);
      if (!res.ok) throw new Error(`yayın reddedildi: ${JSON.stringify(res)}`);
      const drawn = await untilUi((ui) => String(ui.diag?.liveSignature ?? "") !== beforeSig
        && Number(ui.diag?.livePoints) >= points.length
        && Number(ui.diag?.gridRes) > 0, 30_000);
      if (String(drawn?.diag?.liveSignature ?? "") === beforeSig) {
        throw new Error("yüzey yeni noktalarla çizilmedi (imza değişmedi)");
      }
      return drawn;
    };
    const analyze = async (label) => {
      const before = Number((await readUi())?.diag?.trackerPass) || 0;
      const clicked = await evaluate(client, `(() => {
        const btn = document.getElementById("btn-live-analyze");
        if (!btn || btn.disabled) return false;
        btn.click();
        return true;
      })()`, 10_000);
      if (!clicked) throw new Error(`analiz düğmesi basılamadı (${label})`);
      const after = await untilUi((ui) => (Number(ui.diag?.trackerPass) || 0) > before, 20_000);
      if (!((Number(after?.diag?.trackerPass) || 0) > before)) throw new Error(`analiz turu ilerlemedi (${label})`);
      return after;
    };

    // ── GEOMETRİ: taban turu + ölçülen kimlik çapası/menzili ──
    const basePeak = { x: 3, y: 6 };
    const steps = 4;
    const ampAt = (i) => 420 + i;
    const newestDetection = (read) => {
      const list = Array.isArray(read?.diag?.tracks) ? read.diag.tracks : [];
      let best = null;
      let bestId = -1;
      for (const track of list) {
        const n = Number(String(track?.id || "").replace(/\D/g, ""));
        if (Number.isFinite(n) && n > bestId) { bestId = n; best = track; }
      }
      return best?.detection?.x ?? null;
    };
    const feedPhase = async (peakX, amp, label) => {
      await feed(peakScan({ peakX, peakY: basePeak.y, amp }), label);
      await analyze(label);
      return readUi();
    };

    await clearScene();
    const geoBase = await feedPhase(basePeak.x, 420, "ölçü: taban");
    const anchorX = Number(geoBase?.diag?.tracks?.[0]?.anchor?.x);
    const widthM = Number(geoBase?.diag?.tracks?.[0]?.anchor?.widthM);
    const cellM = Number(geoBase?.diag?.plan?.cellM) || 0.125;
    if (!Number.isFinite(anchorX) || !(widthM > 0)) {
      const gate = await evaluate(client, "globalThis.__VOTEX_TEST_TRACK_ANCHOR__ ?? null", 10_000);
      throw new Error(`taban izde çapa/ölçü okunamadı · matchAnchor ${geoBase?.diag?.matchAnchor} · gate ${JSON.stringify(gate)} · iz ${JSON.stringify(geoBase?.diag?.tracks)}`);
    }
    const half = widthM / 2;
    // İz eşleştirme menzili ÜRETİM formülüyle: hücre adımı `cellStepOf` =
    // (EN+BOY)/2/res; kutu örtüşmesi (merkez farkı < 2×yarı) YA DA 3 hücre.
    const frameW = Number(geoBase?.diag?.frame?.widthM);
    const frameL = Number(geoBase?.diag?.frame?.lengthM);
    const resNow = Number(geoBase?.diag?.gridRes);
    const latticeM = frameW > 0 && frameL > 0 && resNow > 0
      ? (frameW + frameL) / 2 / resNow
      : cellM;
    const reach = Math.max(2 * half, 3 * latticeM);
    // Kayma: çapa menzilinin ALTINDA kalır (aynı cisim tek iz), ama son ölçü
    // referansını yeterince ileri taşır (kapalı koşumda komşu zincirlensin).
    const drift = reach * 0.7;
    const stepM = drift / steps;
    log(`🔵 ölçü: çapa x ${anchorX.toFixed(3)} · EN ${widthM.toFixed(2)} m · adım ${latticeM.toFixed(3)} m · menzil ${reach.toFixed(2)} · kayma ${drift.toFixed(2)} m`);
    for (let i = 1; i <= steps; i += 1) {
      await feedPhase(basePeak.x + stepM * i, ampAt(i), `ölçü: kayma ${i}`);
    }
    const geoDrift = await readUi();
    const driftDetX = Number(newestDetection(geoDrift));
    const driftDet = driftDetX - anchorX;
    log(`🔵 ölçü/kayma: iz ${JSON.stringify(geoDrift?.diag?.tracks?.map((t) => ({ id: t.id, a: t.anchor?.x, d: t.detection?.x })))}`);
    if (!(driftDet > 0.25)) throw new Error(`kayma tespit uzayında okunamadı: ${driftDet}`);
    if ((geoDrift?.diag?.tracks?.length ?? 0) !== 1) {
      throw new Error(`kayma çapa menzilini aştı (iz ${geoDrift?.diag?.tracks?.length}) — girdi büyütülmemeli`);
    }

    // ── KOMŞU KONUMU: çapa menzilinin DIŞI, kayan referansın İÇİ (KALİBRASYON) ──
    // Tespit uzayı hücrelere oturduğu için tepe→tespit oranı doğrusal değil;
    // ölçülen iki noktadan tahmin edilir ve ±1,2 m arasında 5 aday sınanır.
    // Uygun aday BULUNUNCA sahne temizlenir; asıl iki koşum aynı tepeyi kullanır.
    const scale = driftDet / drift;
    if (!(scale > 0.3 && scale < 1.5)) throw new Error(`tepe→tespit oranı güvenilmez: ${scale}`);
    const targetDet = anchorX + reach + driftDet / 2;
    const predicted = (targetDet - anchorX) / scale;
    let chosenPeakX = null;
    const tried = [];
    for (const [index, delta] of [-1.2, -0.6, 0, 0.6, 1.2].entries()) {
      const peakX = Number((basePeak.x + predicted + delta).toFixed(3));
      if (!(peakX > 0 && peakX < 12)) continue;
      const read = await feedPhase(peakX, 430 + index, `kalibrasyon ${index + 1}`);
      const det = Number(newestDetection(read));
      const dAnchor = Math.abs(det - anchorX);
      const dOff = Math.abs(det - driftDetX);
      tried.push({ peakX, det, dAnchor, dOff });
      if (Number.isFinite(det) && dAnchor > reach + 0.1 && dOff < reach - 0.1) {
        chosenPeakX = peakX;
        break;
      }
    }
    if (chosenPeakX === null) {
      throw new Error(`komşu tepe bulunamadı (menzil ${reach.toFixed(2)}): ${JSON.stringify(tried)}`);
    }
    log(`🔵 kalibrasyon: komşu tepe x ${chosenPeakX} · denenen ${JSON.stringify(tried)}`);

    // ── İKİ KOŞUM: AYNI girdi (taban · kayma · komşu), tek fark çapa bayrağı ──
    const runSequence = async (label) => {
      await clearScene();
      const base = await feedPhase(basePeak.x, 420, `${label}: taban`);
      for (let i = 1; i <= steps; i += 1) {
        await feedPhase(basePeak.x + stepM * i, ampAt(i), `${label}: kayma ${i}`);
      }
      const driftRead = await readUi();
      const final = await feedPhase(chosenPeakX, 420, `${label}: komşu`);
      log(`🔵 ${label}: matchAnchor ${final?.diag?.matchAnchor} · gridRes ${final?.diag?.gridRes} · plan.res ${final?.diag?.plan?.gridRes} · cellM ${final?.diag?.plan?.cellM}`);
      return { base, drift: driftRead, final };
    };

    // KOŞUM 1: ÇAPA AÇIK (üretim varsayılanı)
    Object.assign(reads.on, await runSequence("çapa açık"));
    log(`🔵 açık: taban ${JSON.stringify(reads.on.base?.diag?.tracks?.map((t) => t.id))} · kayma ${JSON.stringify(reads.on.drift?.diag?.tracks?.map((t) => ({ id: t.id, a: t.anchor?.x, d: t.detection?.x })))} · komşu ${JSON.stringify(reads.on.final?.diag?.tracks?.map((t) => ({ id: t.id, a: t.anchor?.x, d: t.detection?.x })))} · liste ${reads.on.final?.rows}`);

    // KOŞUM 2: ÇAPA KAPALI (aynı girdi, sınama kapısı)
    await evaluate(client, "globalThis.__VOTEX_TEST_TRACK_ANCHOR__ = false; true", 10_000);
    Object.assign(reads.off, await runSequence("çapa kapalı"));
    log(`🔵 kapalı: kayma ${JSON.stringify(reads.off.drift?.diag?.tracks?.map((t) => ({ id: t.id, a: t.anchor?.x, d: t.detection?.x })))} · komşu ${JSON.stringify(reads.off.final?.diag?.tracks?.map((t) => ({ id: t.id, a: t.anchor?.x, d: t.detection?.x })))} · liste ${reads.off.final?.rows}`);

    // ── OYNATMA: çapa KAPALI kalmalı, izler çapasız doğmalı ──
    await evaluate(client, "globalThis.__VOTEX_TEST_TRACK_ANCHOR__ = undefined; true", 10_000);
    await clearScene();
    const entry = recordingEntry;
    const tmpDir = join(tmpdir(), `votex-track-anchor-replay-${process.pid}`);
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
    recordingInfo = { name: entry.name, bytes: entry.bytes };
    const armed = await untilUi((ui) => ui.startDisabled === false && ui.replayStatus.includes(entry.name), 60_000);
    if (armed?.startDisabled !== false) throw new Error(`oynatma düğmesi etkinleşmedi: ${armed?.replayStatus}`);
    const passBeforeReplay = Number((await readUi())?.diag?.trackerPass) || 0;
    await evaluate(client, `(() => { document.getElementById("btn-live-replay-start")?.click(); return true; })()`, 10_000);
    const playing = await untilUi((ui) => ui.replaying === true
      && (Number(ui.diag?.trackerPass) || 0) > passBeforeReplay, 40_000);
    reads.replay = await readUi();
    log(`🔵 oynatma: ${String(playing?.stream).slice(0, 50)} · matchAnchor ${reads.replay?.diag?.matchAnchor} · iz ${reads.replay?.diag?.tracks?.length}`);
    await evaluate(client, `(() => { document.getElementById("btn-live-replay-stop")?.click(); return true; })()`, 10_000);
    try { rmSync(tmpDir, { recursive: true, force: true }); } catch { /* geçici dosya zaten yok */ }
    await wait(500);

    // Oynatma sonrası canlı tur: sahne temizlenir (oynatma izleri taşınmaz),
    // çapa yine açık.
    await clearScene();
    await feed(peakScan({ peakX: 6, peakY: 6, amp: 420 }), "çapa: oynatma sonrası");
    await analyze("oynatma sonrası canlı");
    reads.liveAfterReplay = await readUi();
    log(`🔵 oynatma sonrası: matchAnchor ${reads.liveAfterReplay?.diag?.matchAnchor} · iz ${reads.liveAfterReplay?.diag?.tracks?.length}`);
  } finally {
    client.close();
  }

  const normalize = (read) => (read?.diag
    ? { ...read.diag, rows: read.rows, stream: read.stream, pass: read.diag.trackerPass ?? 0 }
    : null);
  const checks = trackAnchorVerdicts({
    on: { base: normalize(reads.on.base), drift: normalize(reads.on.drift), final: normalize(reads.on.final) },
    off: { base: normalize(reads.off.base), drift: normalize(reads.off.drift), final: normalize(reads.off.final) },
    replay: normalize(reads.replay),
    liveAfterReplay: normalize(reads.liveAfterReplay),
    errors,
  });
  return {
    checks,
    info: {
      devUrl,
      relayUrl,
      recording: recordingInfo,
      on: {
        base: normalize(reads.on.base),
        drift: normalize(reads.on.drift),
        final: normalize(reads.on.final),
      },
      off: {
        base: normalize(reads.off.base),
        drift: normalize(reads.off.drift),
        final: normalize(reads.off.final),
      },
      replay: normalize(reads.replay),
      liveAfterReplay: normalize(reads.liveAfterReplay),
      errors: errors.slice(0, 6),
    },
    started,
  };
}

/** Rapor (probe her koşumda yazar; elle bölüm ekleme). */
export function formatAnchorReport(report = {}, meta = {}) {
  const checks = Array.isArray(report.checks) ? report.checks : [];
  const info = report.info || {};
  const passed = checks.filter((c) => c.ok).length;
  const failed = checks.filter((c) => !c.ok);
  const fmt = (value) => (Number.isFinite(Number(value)) ? Number(value).toFixed(2) : "—");
  const ids = (read) => (Array.isArray(read?.tracks) ? read.tracks.map((t) => t.id).join(", ") : "—");
  const anchors = (read) => (Array.isArray(read?.tracks) ? read.tracks.map((t) => (t.anchor ? fmt(t.anchor.x) : "—")).join(", ") : "—");
  const dets = (read) => (Array.isArray(read?.tracks) ? read.tracks.map((t) => (Number.isFinite(Number(t.detection?.x)) ? fmt(t.detection.x) : "—")).join(", ") : "—");
  return [
    "# İz kimlik çapası — gerçek sayfa ölçümü",
    "",
    `Koşum: \`npm run test:e2e:live-track-anchor\` · ${new Date().toISOString()}`,
    `Ortam: ${meta.devUrl || info.devUrl} · 1400×950 · Chromium (CDP${meta.headed ? " · pencereli" : " · headless"})`,
    "Yol: ölçüm köprüsü (1497) → `relayClient` → panelin canlı turu → `drawSurface` → GERÇEK \"Analiz Et\" → `analyzeLiveCells` → `updateDetectionTracker` → `#live-structure-list` + `__votexSurfaceDiag().tracks`",
    `Oynatma kaydı: \`${info.recording?.name || "—"}\` · panelin kendi dosya seçicisi → kendi \`loadLiveRecording\`i → GERÇEK ▶/⏹`,
    "",
    "| koşum | faz | iz kimlikleri | çapa x | gösterilen ölçü x | liste satırı |",
    "|---|---|---|---|---|---|",
    `| çapa AÇIK | taban | ${ids(info.on?.base)} | ${anchors(info.on?.base)} | ${dets(info.on?.base)} | ${info.on?.base?.rows ?? "—"} |`,
    `| çapa AÇIK | kayma | ${ids(info.on?.drift)} | ${anchors(info.on?.drift)} | ${dets(info.on?.drift)} | ${info.on?.drift?.rows ?? "—"} |`,
    `| çapa AÇIK | komşu | ${ids(info.on?.final)} | ${anchors(info.on?.final)} | ${dets(info.on?.final)} | ${info.on?.final?.rows ?? "—"} |`,
    `| çapa KAPALI | taban | ${ids(info.off?.base)} | ${anchors(info.off?.base)} | ${dets(info.off?.base)} | ${info.off?.base?.rows ?? "—"} |`,
    `| çapa KAPALI | kayma | ${ids(info.off?.drift)} | ${anchors(info.off?.drift)} | ${dets(info.off?.drift)} | ${info.off?.drift?.rows ?? "—"} |`,
    `| çapa KAPALI | komşu | ${ids(info.off?.final)} | ${anchors(info.off?.final)} | ${dets(info.off?.final)} | ${info.off?.final?.rows ?? "—"} |`,
    `| oynatma | kare | ${ids(info.replay)} | ${anchors(info.replay)} | ${dets(info.replay)} | ${info.replay?.rows ?? "—"} |`,
    `| oynatma sonrası canlı | tur | ${ids(info.liveAfterReplay)} | ${anchors(info.liveAfterReplay)} | ${dets(info.liveAfterReplay)} | ${info.liveAfterReplay?.rows ?? "—"} |`,
    "",
    `- Oynatma \`matchAnchor\`: ${info.replay?.matchAnchor ?? "—"} · tur ${info.replay?.pass ?? "—"}`,
    `- Oynatma sonrası canlı \`matchAnchor\`: ${info.liveAfterReplay?.matchAnchor ?? "—"}`,
    `- Kontroller: **${passed}/${checks.length}**${failed.length ? ` · KALAN: ${failed.map((c) => c.name).join(" · ")}` : ""}`,
    `- Sayfa hatası: ${(info.errors || []).length ? info.errors.join(" · ") : "yok"}`,
    "",
    "## Kontroller",
    "",
    ...checks.map((c) => `- ${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`),
    "",
    "## Sınırlar (hüküm değil)",
    "",
    "- Girdi sentetik taramadır (gerçek BLE/sensör yok); yol ÜRETİMİN kendisidir (köprü → panel turu → analiz → iz → liste).",
    "- Aynı tepe koordinatları iki koşumda BİREBİR aynıdır; tek değişen çapa bayrağıdır (sınama kapısı).",
    "- Oynatma 120 ms karede çapasız kalır (ölçülmediği için bilinçli); bu koşum yalnız \"kapalı ve regresyonsuz\" olduğunu gösterir.",
    "- Tespit sayıları nesne kanıtı değildir; ölçülen şey iz kimliği/çapa davranışıdır.",
  ].join("\n");
}

async function main() {
  const opts = { port: 9343, headed: false, recording: null };
  for (const raw of process.argv.slice(2)) {
    const arg = String(raw);
    if (arg.startsWith("--port=")) opts.port = Number(arg.slice(7)) || opts.port;
    else if (arg.startsWith("--recording=")) opts.recording = arg.slice("--recording=".length);
    else if (arg === "--headed") opts.headed = true;
  }
  try {
    const out = await runTrackAnchorPanelProbe(opts);
    const failed = out.checks.filter((c) => !c.ok);
    console.log("");
    for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);
    mkdirSync(dirname(REPORT_PATH), { recursive: true });
    writeFileSync(REPORT_PATH, `${formatAnchorReport({ checks: out.checks, info: out.info }, {
      devUrl: out.info.devUrl,
      headed: opts.headed,
    })}\n`, "utf8");
    console.log(`\n📝 rapor: ${REPORT_PATH}`);
    console.log(`SONUÇ: ${failed.length ? "KALDI" : "GEÇTİ"} · ${out.checks.length - failed.length}/${out.checks.length} kontrol`);
    stopStarted(out.started);
    if (out.started?.relay) { try { out.started.relay.kill(); } catch { /* yok say */ } }
    process.exit(failed.length ? 1 : 0);
  } catch (error) {
    console.error(`❌ iz çapası arayüz ölçümü çalıştırılamadı: ${error?.message || error}`);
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
  "reports/canli-sinyal/iz-capasi.md",
];
