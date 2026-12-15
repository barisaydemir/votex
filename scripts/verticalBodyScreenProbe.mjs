#!/usr/bin/env node
/**
 * verticalBodyScreenProbe.mjs — DİKEY GÖVDENİN GERÇEK UYGULAMA EKRANINDA KANITI.
 *
 * Yol (üretimin kendisi):
 *   gerçek .bin kayıt → `pointsOf` (düğüm tarafı) → sayfada
 *   `__votexTestFeedPoints` (panel GERÇEK okuma seam'i `panel.readPoints`)
 *   → uygulama turu (`drawSurface`) → `#btn-live-analyze` GERÇEK tıklama
 *   → `runLiveAnalysis` → `analyzeLiveCells` → `showLiveStructures`
 *   → liste satırları + alt sayaç + 3B gövde sayısı sahne grubundan okunur
 *   → ekran görüntüleri (tam ekran · 3B tuval · liste).
 *
 * Ölçüm köprüsü (1422) KULLANILMAZ. Girdi GERÇEK kayıttır.
 *
 * Kullanım: `node scripts/verticalBodyScreenProbe.mjs`
 * Çıkış: 0 geçti · 1 kaldı · 2 ölçüm yapılamadı.
 */

import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

import {
  CdpClient,
  browserCandidates,
  evaluate,
  stopStarted,
  waitForServer,
  waitForTargets,
} from "./e2e_panel_framing.mjs";
import { pointsOf, savedRoles } from "./buildingTunnelGateProbe.mjs";
import { planRecording } from "../ui/live/liveRecording.js";
import { buildDataGrid } from "../ui/hybrid/dataGrid.js";
import { analyzeLiveCells } from "../ui/live/liveAnalysis.js";
import { filesOf } from "./verticalRecordPick.mjs";

const DEV_URL = "http://localhost:1420/";
const CDP_PORT = 9361;
const SHOT_DIR = join(process.cwd(), "reports", "canli-bina");
const REPORT_PATH = join(SHOT_DIR, "dikey-govde-ekran.md");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const READ_UI = `(() => {
  const list = document.getElementById("live-structure-list");
  const rows = list ? [...list.children] : [];
  const diag = typeof globalThis.__votexSurfaceDiag === "function" ? globalThis.__votexSurfaceDiag() : null;
  return {
    module: String(document.body?.dataset?.module || ""),
    sub: String(document.getElementById("live-detections-sub")?.textContent || "").trim(),
    title: String(document.getElementById("live-detections-title")?.textContent || "").trim(),
    // SINIF SAYACI EKRANDA: analiz künyesi (formatObjectCounts).
    analysisNote: String(document.getElementById("live-analysis-note")?.textContent || "").trim(),
    rows: rows.map((li) => String(li.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 200)),
    verticalRows: rows.filter((li) => String(li.textContent || "").includes("dikey metal")).length,
    diag: diag ? { detections: diag.detections ?? null, total: diag.total ?? null, rows: diag.rows ?? null, pass: diag.pass ?? diag.trackerPass ?? null, verticalBodies: diag.verticalBodies ?? null, frame: diag.frame ?? null } : null,
    // EN BÜYÜK GÖRÜNÜR TUVAL (3B sahne): sahne kabı içindeki WebGL tuvali.
    canvas: (() => {
      const boxes = [...document.querySelectorAll("canvas")].map((c) => {
        const r = c.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height, id: c.id || "" };
      }).filter((box) => box.width > 200 && box.height > 200 && box.x >= 0 && box.y >= 0);
      boxes.sort((a, b) => b.width * b.height - a.width * a.height);
      return boxes[0] || null;
    })(),
  };
})()`;

async function clickCenter(client, selector) {
  let center = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await evaluate(client, `document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({ block: "center", inline: "nearest" })`, 10_000);
    await wait(attempt === 0 ? 450 : 300);
    center = await evaluate(client, `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return null;
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      const top = document.elementFromPoint(x, y);
      return { x, y, text: String(el.textContent || "").trim(), hit: top ? (top.id ? "#" + top.id : top.tagName) : "yok", blocked: !(top === el || el.contains(top)) };
    })()`, 10_000);
    if (center && !center.blocked) break;
  }
  if (!center) throw new Error(`tıklanacak düğüm yok: ${selector}`);
  await client.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: center.x, y: center.y });
  await client.send("Input.dispatchMouseEvent", { type: "mousePressed", x: center.x, y: center.y, button: "left", buttons: 1, clickCount: 1 });
  await client.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: center.x, y: center.y, button: "left", buttons: 0, clickCount: 1 });
  return center;
}

async function shotClip(client, name, box) {
  if (!box) return null;
  const out = await client.send("Page.captureScreenshot", {
    format: "png",
    clip: {
      x: Math.max(0, box.x),
      y: Math.max(0, box.y),
      width: Math.min(box.width, 1400),
      height: Math.min(box.height, 1000),
      scale: 1,
    },
  }).catch(() => null);
  if (!out?.data) return null;
  mkdirSync(SHOT_DIR, { recursive: true });
  const file = join(SHOT_DIR, `${name}.png`);
  writeFileSync(file, Buffer.from(out.data, "base64"));
  return file;
}

async function shotViewport(client, name) {
  const out = await client.send("Page.captureScreenshot", { format: "png" }).catch(() => null);
  if (!out?.data) return null;
  mkdirSync(SHOT_DIR, { recursive: true });
  const file = join(SHOT_DIR, `${name}.png`);
  writeFileSync(file, Buffer.from(out.data, "base64"));
  return file;
}

/** Gerçek kaydın dikey gövdeli olduğunu düğüm tarafında doğrula. */
function chainOf(file) {
  const roles = savedRoles ? savedRoles() : null;
  const { source, points } = pointsOf(file, roles);
  if (!points.length) return null;
  const plan = source === "points" ? planRecording({ points }) : null;
  const grid = buildDataGrid({ points, frame: plan?.frame ?? null, gridRes: plan?.gridRes });
  const analysis = analyzeLiveCells({ cells: grid.cells, frame: grid.frame, gridRes: grid.gridRes, sensitivity: 0.5 });
  if (!analysis) return null;
  return { points, analysis };
}

function pointJson(points) {
  return JSON.stringify(points.map((point) => ({
    x: Number(point.x),
    y: Number(point.y),
    magnetic: Number(point.magnetic ?? point.nT ?? 0),
  })));
}

export async function main() {
  const started = { server: null, browser: null };
  const errors = [];
  let client = null;
  const shutdown = () => {
    try { client?.close(); } catch { /* kapalı */ }
    stopStarted(started);
    if (started.browser?.pid) spawnSync("taskkill", ["/PID", String(started.browser.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
  };
  const watchdog = setTimeout(() => {
    console.error("❌ ölçüm 9 dakikada bitmedi — durduruldu");
    shutdown();
    process.exit(2);
  }, 9 * 60_000);

  try {
    // ── 0) GERÇEK KAYITLAR: düğüm tarafında dikey gövde üretenler ──────────
    // CANLI yolun çerçevesi `planRecording`ten farklıdır (yüzey kendi
    // kadrajını kurar) → aynı kayıt iki yolda farklı hücre/tespit verebilir.
    // Bu yüzden adaylar önceden sıralanır, SAYFADA sırayla denenir.
    const files = filesOf(Number(process.env.VOTEX_VERTICAL_SCREEN_ROWS || 40));
    const pool = [];
    for (const file of files) {
      const chain = chainOf(file);
      if (!chain) continue;
      const vertical = (chain.analysis.detections || [])
        .filter((det) => det.shape === "column" || det.type === "shaft").length;
      if (!vertical) continue;
      pool.push({ file, ...chain, vertical });
    }
    pool.sort((a, b) => b.vertical - a.vertical);
    const candidatesPool = pool.slice(0, 6);
    if (!candidatesPool.length) throw new Error("dikey gövdeli gerçek kayıt bulunamadı");
    console.log(`aday havuzu: ${candidatesPool.map((entry) => `${entry.file.split(/[\\/]/).pop()} (${entry.vertical})`).join(" · ")}`);

    if (!(await waitForServer(DEV_URL, 4000))) {
      started.server = spawn("npm", ["run", "dev:vite"], { cwd: process.cwd(), shell: true, stdio: "ignore" });
      if (!(await waitForServer(DEV_URL, 120_000))) throw new Error("Vite dev sunucusu açılamadı");
    }
    const candidates = browserCandidates();
    if (!candidates.length) throw new Error("Chromium bulunamadı — VOTEX_E2E_BROWSER ile yol ver");
    started.browser = spawn(candidates[0], [
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${join(tmpdir(), `votex-vertical-${process.pid}`)}`,
      "--headless=new",
      "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--hide-scrollbars",
      "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
      "--window-size=1500,1000",
      "about:blank",
    ], { stdio: "ignore" });
    const target = await waitForTargets(CDP_PORT, 40_000);
    if (!target) throw new Error("CDP sayfası bulunamadı");

    client = await CdpClient.connect(target.webSocketDebuggerUrl);
    await client.send("Runtime.enable");
    await client.send("Page.enable");
    client.on("Runtime.exceptionThrown", (p) => {
      const text = String(p?.exceptionDetails?.exception?.description || p?.exceptionDetails?.text || "");
      if (text) errors.push(text.split("\n").slice(0, 2).join(" · ").slice(0, 300));
    });
    await client.send("Emulation.setDeviceMetricsOverride", { width: 1500, height: 1000, deviceScaleFactor: 1, mobile: false });
    await client.send("Page.addScriptToEvaluateOnNewDocument", { source: "globalThis.__VOTEX_TEST_FEED__ = true;" });
    await client.send("Page.navigate", { url: `${DEV_URL}?run=${Date.now()}` });

    const read = () => evaluate(client, READ_UI, 30_000).catch(() => null);
    const until = async (predicate, timeoutMs = 30_000) => {
      const t0 = Date.now();
      let last = null;
      for (;;) {
        last = await read();
        if (last && predicate(last)) return last;
        if (Date.now() - t0 > timeoutMs) return last;
        await wait(250);
      }
    };

    await until((ui) => ui.module === "live", 60_000);
    await evaluate(client, "document.querySelector('#votex-ray [data-mod=live]')?.click(); true", 10_000);
    await until((ui) => ui.module === "live", 45_000);
    for (let i = 0; i < 80; i += 1) {
      const ready = await evaluate(client, "typeof globalThis.__votexTestFeedPoints === 'function'", 5_000).catch(() => false);
      if (ready === true) break;
      await wait(250);
    }
    await evaluate(client, "(() => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); return true; })()", 10_000);

    // ── 1) GERÇEK NOKTA → GERÇEK ÇİZİM → GERÇEK ANALİZ ────────────────────
    // Her aday SAYFADA koşar (gerçek çizim + gerçek 🔎); dikey gövde üreten
    // ilk kayıt kanıt olur. Tespit/gövde ÜRETİM kodundan okunur.
    let ui = null;
    let chosen = null;
    for (const entry of candidatesPool) {
      const fed = await evaluate(client, `globalThis.__votexTestFeedPoints(${pointJson(entry.points)})`, 90_000);
      if (!fed) continue;
      await wait(1600);
      await clickCenter(client, "#btn-live-analyze");
      ui = await until((next) => (next.diag?.detections ?? 0) > 0, 45_000);
      if (!(ui?.diag?.detections > 0)) {
        await clickCenter(client, "#btn-live-analyze");
        ui = await until((next) => (next.diag?.detections ?? 0) > 0, 30_000);
      }
      // Dikey gövde sayısı SAHNEDEN okunur.
      ui = await until((next) => (next.diag?.verticalBodies ?? 0) > 0, 12_000);
      const name = entry.file.split(/[\\/]/).pop();
      console.log(`denendi: ${name} → ${ui?.diag?.detections} tespit · sahnede dikey gövde ${ui?.diag?.verticalBodies}`);
      if ((ui?.diag?.verticalBodies ?? 0) > 0) {
        chosen = entry;
        break;
      }
    }
    if (!chosen) throw new Error(`hiçbir adayda sahnede dikey gövde yok (${candidatesPool.length} aday)`);
    const record = chosen.file.split(/[\\/]/).pop();
    console.log(`seçilen kayıt: ${record} · ${chosen.points.length} nokta`);
    console.log(`analiz: ${ui?.diag?.detections} tespit · ${ui?.diag?.rows} satır · sahnede dikey gövde ${ui?.diag?.verticalBodies}`);
    console.log(`alt satır: ${ui?.sub}`);
    console.log(`analiz künyesi: ${ui?.analysisNote}`);
    console.log(`tuval: ${JSON.stringify(ui?.canvas)}`);
    console.log(`liste satırı "dikey metal": ${ui?.verticalRows}`);
    if (ui?.rows?.length) console.log(`ilk satır: ${ui.rows.find((row) => row.includes("dikey metal")) || ui.rows[0]}`);

    await wait(600);
    const shotScreen = await shotViewport(client, "dikey-govde-ekran");
    const shotScene = await shotClip(client, "dikey-govde-sahne-3b", ui?.canvas ? {
      x: ui.canvas.x, y: ui.canvas.y, width: ui.canvas.width, height: ui.canvas.height,
    } : null);
    const listBox = await evaluate(client, `(() => {
      const el = document.getElementById("live-detections-fold");
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    })()`, 10_000).catch(() => null);
    const shotList = await shotClip(client, "dikey-govde-liste", listBox);

    const checks = [];
    const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });
    check("gerçek kayıt analizde tespit üretti", (ui?.diag?.detections ?? 0) > 0, JSON.stringify(ui?.diag));
    check("SAHNEDE dikey gövde var", (ui?.diag?.verticalBodies ?? 0) > 0, `sahnede ${ui?.diag?.verticalBodies}`);
    check("analiz künyesi dikey sınıfı SAYIYLA yazıyor", String(ui?.analysisNote || "").includes("dikey metal"), ui?.analysisNote);
    check("liste satırı dikey metal yazıyor", (ui?.verticalRows ?? 0) > 0, `${ui?.verticalRows} satır`);
    check("3B ekran görüntüsü kaydedildi", !!shotScene, shotScene || "yok");
    check("ekran görüntüsü kaydedildi", !!shotScreen, shotScreen || "yok");
    const failed = checks.filter((item) => !item.ok);
    for (const item of checks) console.log(`${item.ok ? "✓" : "✗"} ${item.name} — ${item.detail}`);

    const REL = (file) => (file ? file.replace(/\\/g, "/").replace(`${process.cwd().replace(/\\/g, "/")}/`, "") : "—");
    writeFileSync(REPORT_PATH, [
      "# Dikey gövde — gerçek kayıtta uygulama ekranı kanıtı",
      "",
      `Koşum: \`node scripts/verticalBodyScreenProbe.mjs\` · ${new Date().toISOString()}`,
      `Ortam: ${DEV_URL} Vite dev + Chromium (CDP · headless · yazılım çizim) · 1500×1000`,
      `Kayıt: \`${record}\` (${chosen.points.length} nokta · gerçek cihaz kaydı)`,
      "",
      "## Yol",
      "",
      "gerçek .bin → `pointsOf` → sayfada `__votexTestFeedPoints` (`panel.readPoints`) → uygulama turu (`drawSurface`) → `#btn-live-analyze` GERÇEK tıklama → `runLiveAnalysis` → `analyzeLiveCells` → `showLiveStructures`. Tespit, satır, sayaç ve gövde ÜRETİM kodudur.",
      "",
      "## Ölçüm",
      "",
      "| ölçüm | değer |",
      "|---|---|",
      `| tespit | ${ui?.diag?.detections ?? "?"} |`,
      `| liste satırı | ${ui?.diag?.rows ?? ui?.rows?.length ?? "?"} |`,
      `| SAHNEDE dikey gövde | ${ui?.diag?.verticalBodies ?? "?"} |`,
      `| satırda \"dikey metal\" | ${ui?.verticalRows ?? "?"} |`,
      `| alt sayaç | ${ui?.sub || "—"} |`,
      `| analiz künyesi (sınıf sayacı) | ${ui?.analysisNote || "—"} |`,
      `| çerçeve | ${ui?.diag?.frame ? `${ui.diag.frame.widthM} × ${ui.diag.frame.lengthM} m` : "—"} |`,
      "",
      "## Satırlar (dikey) ",
      "",
      ...(ui?.rows || []).filter((row) => row.includes("dikey metal")).slice(0, 8).map((row) => `- ${row}`),
      "",
      "## Kontroller",
      "",
      ...checks.map((item) => `- ${item.ok ? "✓" : "✗"} ${item.name} — ${item.detail}`),
      "",
      "## Ekran",
      "",
      `- 3B tuval: \`${REL(shotScene)}\``,
      `- Tam ekran: \`${REL(shotScreen)}\``,
      `- Liste: \`${REL(shotList)}\``,
      "",
      "## Sınırlar",
      "",
      "- Girdi GERÇEK kayıttır; nokta beslemesi `__votexTestFeedPoints` (üretimde kapalı) ile verilir — çizim/analiz/satır/gövde üretim kodudur.",
      "- Dikey gövde boyu MODEL derinliğidir; gövdenin yüzeyden o derinliğe kesintisiz gittiği varsayımdır (katman verisi yok).",
      "- Ekran görüntüsü headless Chromium'un yazılım çizimidir (SwiftShader), gerçek GPU değil.",
      `- Sayfa hatası: ${errors.length ? errors.slice(0, 3).join(" · ") : "yok"}`,
      "",
    ].join("\n"), "utf8");

    console.log(`\n📝 rapor: ${REPORT_PATH}`);
    console.log(`SONUÇ: ${failed.length ? "KALDI" : "GEÇTİ"} · ${checks.length - failed.length}/${checks.length} kontrol`);
    clearTimeout(watchdog);
    shutdown();
    return {
      ok: failed.length === 0,
      checks,
      verticalBodies: ui?.diag?.verticalBodies ?? 0,
      detections: ui?.diag?.detections ?? 0,
      sub: ui?.sub ?? "",
      analysisNote: ui?.analysisNote ?? "",
      record,
      shots: { screen: shotScreen, scene: shotScene, list: shotList },
    };
  } catch (error) {
    clearTimeout(watchdog);
    shutdown();
    if (errors.length) console.error(`   sayfa hatası: ${errors.slice(0, 3).join(" · ")}`);
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .then((result) => process.exit(result?.ok ? 0 : 1))
    .catch((error) => {
      console.error(`❌ dikey gövde ekran ölçümü çalıştırılamadı: ${error?.message || error}`);
      process.exit(2);
    });
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-bina/dikey-govde-ekran.md",
];
