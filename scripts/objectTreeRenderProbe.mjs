#!/usr/bin/env node
/**
 * objectTreeRenderProbe.mjs — OBJE AĞACI GERÇEK SAYFADA (canlı 3B + 3B radar).
 *
 * Soru (operatör): canlı 3B listesi ve 3B radar listesi GERÇEK render'da doğru
 * mu? Ağaç varsayılan kapalı mı, düğme üyeleri açıyor mu, girinti/taşma/ok
 * görünürlüğü bozuk mu, radar 40 satırda kaydırıyor mu?
 *
 * Yol (üretimin kendisi):
 *   Vite 1420 + Chromium CDP → GERÇEK uygulama sayfası → CANLI 3D sekmesi
 *   → `__VOTEX_TEST_FEED__` kapısındaki `__votexTestSetAnalysis` (panel GERÇEK
 *     `rebuildLiveRows` + `renderAnalysis` yolundan geçer; üretimde kapalı)
 *   → `#live-structure-list` ölçülür → ağaç düğmesine GERÇEK `.click()`
 *   → 3B RADAR sekmesi → `state` + `renderRadarObjectTree` (üretim çizicisi)
 *   → `#radar-object-tree` ölçülür (45 satır: 40 sınırı + kaydırma).
 *
 * Ölçüm köprüsü (1422) KULLANILMAZ: açık uygulama köprüyü tutuyor olabilir.
 * Girdi sentetiktir; satırlar, ağaç süzgeci ve çizim üretim kodudur.
 *
 * Kayıt analizi kategorisi ayrı sonda (GERÇEK Chromium, gerçek panel HTML'i):
 * `ui/recording/__tests__/screenLayoutRender.test.js`.
 *
 * Kullanım: `node scripts/objectTreeRenderProbe.mjs`
 * Çıkış: tüm kontroller geçerse 0, kalan varsa 1, ölçüm yapılamadıysa 2.
 */

import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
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

const DEV_URL = "http://localhost:1420/";
const CDP_PORT = 9346;
const REPORT_PATH = join(process.cwd(), "reports", "canli-bina", "agac-gorsel-olcum.md");
const SHOT_DIR = join(process.cwd(), "reports", "canli-bina");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const READ_UI = `(() => {
  const info = (host, rowSel) => {
    if (!host) return null;
    const hr = host.getBoundingClientRect();
    const rows = [...host.querySelectorAll(rowSel)].map((el) => {
      const r = el.getBoundingClientRect();
      const btn = (el.firstElementChild && el.firstElementChild.tagName === "BUTTON")
        ? el.firstElementChild
        : el.querySelector(".obj-tree-toggle");
      const br = btn ? btn.getBoundingClientRect() : null;
      const cs = getComputedStyle(el);
      return {
        text: String(el.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 90),
        merged: el.classList.contains("obj-row-merged") || el.classList.contains("radar-object-merged"),
        member: el.classList.contains("obj-row-member") || el.classList.contains("radar-object-member"),
        width: Math.round(r.width * 10) / 10,
        height: Math.round(r.height * 10) / 10,
        overflowX: el.scrollWidth - el.clientWidth,
        overflowY: el.scrollHeight - el.clientHeight,
        padLeft: Math.round((parseFloat(cs.paddingLeft) || 0) * 10) / 10,
        kids: [...el.children].map((c) => c.tagName + ":" + String(c.className || "")).join(","),
        // DÜZ alanlar: iç içe nesne CDP dönüşünde kaybolabiliyor (ölçüldü).
        arrow: btn ? String(btn.textContent || "") : "",
        arrowAria: btn ? String(btn.getAttribute("aria-expanded")) : "",
        arrowW: btn ? Math.round(br.width * 10) / 10 : 0,
        arrowH: btn ? Math.round(br.height * 10) / 10 : 0,
        arrowX: btn ? Math.round((br.x - r.x) * 10) / 10 : 0,
      };
    });
    return {
      hidden: host.hidden,
      display: getComputedStyle(host).display,
      width: Math.round(hr.width * 10) / 10,
      height: Math.round(hr.height * 10) / 10,
      clientW: host.clientWidth,
      scrollW: host.scrollWidth,
      clientH: host.clientHeight,
      scrollH: host.scrollHeight,
      overflowY: getComputedStyle(host).overflowY,
      rows,
      note: String(host.querySelector(".radar-object-note")?.textContent || "").trim(),
    };
  };
  return {
    module: String(document.body?.dataset?.module || ""),
    live: info(document.getElementById("live-structure-list"), "li"),
    radar: info(document.getElementById("radar-object-tree"), ".radar-object-row"),
    analysisNote: String(document.getElementById("live-analysis-note")?.textContent || "").trim(),
  };
})()`;

/** Sayfada besleme: detections + bodies → panelin GERÇEK satır yolu. */
const FEED = (spec) => `(async () => {
  const spec = ${JSON.stringify(spec)};
  const { objectRows, objectRow } = await import("/ui/hybrid/objectSummary.js");
  const dets = [];
  for (let i = 0; i < spec.count; i += 1) {
    const col = i % 9, row = Math.floor(i / 9);
    dets.push({
      type: i % 2 ? "metal" : "tünel", x: 1 + col * 2, y: 0, z: 1 + row * 2,
      widthM: 1.2, lengthM: 1.2, depth: 2.4, depthKnown: true,
      tier: "kesinleşti", confidence: 0.8, strongest: i === 0,
      band: { longM: 1.2, shortM: 1.2 },
    });
  }
  const bodies = spec.merged ? [{
    ...objectRow({ type: "tünel", x: 2.5, y: 0, z: 3, widthM: 6.8, lengthM: 5.8, depth: 2.4, depthKnown: true }, 0),
    index: 0, label: "BİNA", members: dets.map((_, i) => i), memberCount: dets.length,
  }] : [];
  const analysis = {
    detections: dets, bodies, frame: { widthM: 20, lengthM: 12 },
    gridRes: 0.5, depthUnit: "m", passes: 2,
  };
  globalThis.__votexTestResetTree?.();
  globalThis.__votexTestSetAnalysis(analysis);
  // RADAR: aynı analiz, üretim çizicisi (state + renderRadarObjectTree).
  const { state } = await import("/ui/app/state.js");
  state.voxelRadarAnomalies = dets.filter((d) => d.depthKnown !== false);
  state.voxelRadarBodies = bodies;
  const { renderRadarObjectTree } = await import("/ui/ui/voxelRadarController.js");
  renderRadarObjectTree();
  return { rows: analysis.rows?.length ?? null };
})()`;

function verdicts({ liveCollapsed, liveExpanded, radarCollapsed, radarExpanded, narrowLive, narrowRadar, cardLive, capped, cappedRadar, errors }) {
  const checks = [];
  const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });
  const lc = liveCollapsed?.live?.rows || [];
  const le = liveExpanded?.live?.rows || [];
  const rc = radarCollapsed?.radar?.rows || [];
  const re = radarExpanded?.radar?.rows || [];
  const members = (rows) => rows.filter((row) => row.member);
  const toggleOf = (rows) => (rows || []).find((row) => row.merged) || null;

  check("CANLI 3B: birleşik gövde satırı var", lc.some((row) => row.merged), lc.map((r) => r.text).join(" · ").slice(0, 160));
  check("CANLI 3B: ağaç VARSAYILAN KAPALI (üye satırı DOM'da yok)", members(lc).length === 0,
    `${lc.length} satır · ${members(lc).length} üye`);
  check("CANLI 3B: ok görünür ve KAPALI (▸ · aria-expanded=false)",
    toggleOf(lc)?.arrow === "▸" && toggleOf(lc)?.arrowAria === "false"
      && (toggleOf(lc)?.arrowW || 0) >= 8 && (toggleOf(lc)?.arrowH || 0) >= 8,
    `${JSON.stringify(toggleOf(lc))} · çocuklar: ${lc[0]?.kids || "yok"}`);
  check("CANLI 3B: gövde satırı yatay taşmıyor", lc.every((row) => row.overflowX <= 1),
    lc.map((row) => `${row.overflowX}px`).join(","));
  check("CANLI 3B: liste kabı yatay taşmıyor", (liveCollapsed?.live?.scrollW || 0) <= (liveCollapsed?.live?.clientW || 0) + 1,
    `${liveCollapsed?.live?.scrollW} / ${liveCollapsed?.live?.clientW}`);

  check("CANLI 3B: TIKLAYINCA açıldı (üyeler göründü)", members(le).length >= 1,
    `${le.length} satır · ${members(le).length} üye`);
  check("CANLI 3B: açık ok ▾ · aria-expanded=true",
    toggleOf(le)?.arrow === "▾" && toggleOf(le)?.arrowAria === "true",
    JSON.stringify(toggleOf(le)));
  check("CANLI 3B: üyeler gövdeden SONRA ve girintili",
    members(le).length > 0
      && le.findIndex((row) => row.merged) === 0
      && le.slice(1).every((row) => row.member && row.padLeft > le[0].padLeft + 4),
    le.map((row) => `${row.member ? "üye" : "gövde"}:${row.padLeft}px`).join(" · "));
  check("CANLI 3B: açık hâlde taşma yok",
    le.every((row) => row.overflowX <= 1) && (liveExpanded?.live?.scrollW || 0) <= (liveExpanded?.live?.clientW || 0) + 1,
    le.map((row) => `${row.overflowX}px`).join(","));

  check("3B RADAR: ağaç listesi çizildi", (rc.length + re.length) > 0 && radarCollapsed?.radar?.hidden === false,
    `${rc.length}/${re.length} satır · gizli ${radarCollapsed?.radar?.hidden}`);
  check("3B RADAR: ağaç VARSAYILAN KAPALI (üye DOM'da yok)", members(rc).length === 0,
    `${rc.length} satır · ${members(rc).length} üye`);
  check("3B RADAR: ok görünür ve KAPALI (▸)",
    toggleOf(rc)?.arrow === "▸" && toggleOf(rc)?.arrowAria === "false"
      && (toggleOf(rc)?.arrowW || 0) >= 8,
    `${JSON.stringify(toggleOf(rc))} · çocuklar: ${rc[0]?.kids || "yok"}`);
  check("3B RADAR: gövde satırı yatay taşmıyor", rc.every((row) => row.overflowX <= 1),
    rc.map((row) => `${row.overflowX}px`).join(","));
  check("3B RADAR: TIKLAYINCA açıldı (üyeler girintili)",
    members(re).length >= 1 && re.slice(1).every((row) => row.member && row.padLeft > re[0].padLeft + 4),
    re.map((row) => `${row.member ? "üye" : "gövde"}:${row.padLeft}px · ${row.text.slice(0, 24)}`).join(" | ").slice(0, 220));
  check("3B RADAR: açık hâlde yatay taşma yok",
    re.every((row) => row.overflowX <= 1) && (radarExpanded?.radar?.scrollW || 0) <= (radarExpanded?.radar?.clientW || 0) + 1,
    `${radarExpanded?.radar?.scrollW} / ${radarExpanded?.radar?.clientW} · ${re.map((row) => `${row.overflowX}px`).join(",")}`);

  const narrowOf = (ui, key) => ui?.[key]?.rows || [];
  const fitCheck = (label, ui, key, { maxWidth = 385, indent = true } = {}) => {
    const host = ui?.[key];
    const rows = narrowOf(ui, key);
    const arrow = rows.find((row) => row.merged) || null;
    check(`${label}: kap 380 px'i aşmıyor`, (host?.clientW || 0) > 0 && (host?.clientW || 0) <= maxWidth,
      `${host?.clientW}px · içerik ${host?.scrollW}px`);
    check(`${label}: liste yatay taşmıyor`, (host?.scrollW || 0) <= (host?.clientW || 0) + 1,
      `${host?.scrollW} / ${host?.clientW}`);
    check(`${label}: satırlarda yatay/dikey kırpılma yok`, rows.every((row) => row.overflowX <= 1 && row.overflowY <= 1),
      rows.map((row) => `${row.overflowX}/${row.overflowY}`).join(","));
    check(`${label}: ok görünür`, arrow?.arrow && (arrow?.arrowW || 0) >= 8 && (arrow?.arrowH || 0) >= 8,
      `${arrow?.arrow || "yok"} · ${arrow?.arrowW}×${arrow?.arrowH} px`);
    if (indent) {
      check(`${label}: üye girintisi > 0`, rows.filter((row) => row.member).length > 0
        && rows.filter((row) => row.member).every((row) => row.padLeft > 0),
      rows.filter((row) => row.member).map((row) => `${row.padLeft}px`).join(","));
    }
  };
  fitCheck("CANLI 3B DAR", narrowLive, "live");
  fitCheck("3B RADAR DAR", narrowRadar, "radar");
  const cards = cardLive?.live?.rows || [];
  const cardArrow = cards.find((row) => row.merged) || null;
  check("SAHA KARTI: kart düzeni kuruldu (her satır ≥ 250 px)", cards.length >= 4 && cards.every((row) => row.width >= 250),
    cards.map((row) => `${row.width}px`).join(","));
  check("SAHA KARTI: ok görünür", cardArrow?.arrow && (cardArrow?.arrowW || 0) >= 8,
    `${cardArrow?.arrow || "yok"} · ${cardArrow?.arrowW}×${cardArrow?.arrowH} px`);
  check("SAHA KARTI: üye girintisi > 0", cards.filter((row) => row.member).every((row) => row.padLeft > 0),
    cards.filter((row) => row.member).map((row) => `${row.padLeft}px`).join(","));
  check("SAHA KARTI: kart içinde yatay/dikey kırpılma yok", cards.every((row) => row.overflowX <= 1 && row.overflowY <= 1),
    cards.map((row) => `${row.overflowX}/${row.overflowY}`).join(","));

  check("40 SATIR: canlı liste 40 satırda kesiliyor", (capped?.live?.rows || []).length === 40,
    `${(capped?.live?.rows || []).length} satır`);
  check("40 SATIR: radar listesi 40 satırda kesiliyor", (cappedRadar?.radar?.rows || []).length === 40,
    `${(cappedRadar?.radar?.rows || []).length} satır · not: ${cappedRadar?.radar?.note || "—"}`);
  check("40 SATIR: radar kabı KAYDIRIYOR (scrollHeight > clientHeight, overflow auto)",
    (cappedRadar?.radar?.scrollH || 0) > (cappedRadar?.radar?.clientH || 0)
      && /auto|scroll/.test(String(cappedRadar?.radar?.overflowY || "")),
    `${cappedRadar?.radar?.scrollH} / ${cappedRadar?.radar?.clientH} · ${cappedRadar?.radar?.overflowY}`);
  check("40 SATIR: radar yatay taşmıyor", (cappedRadar?.radar?.scrollW || 0) <= (cappedRadar?.radar?.clientW || 0) + 1,
    `${cappedRadar?.radar?.scrollW} / ${cappedRadar?.radar?.clientW}`);
  check("sayfada yakalanan hata yok", errors.length === 0, errors.slice(0, 3).join(" · "));
  return checks;
}

async function waitForFeedGate(client) {
  for (let i = 0; i < 60; i += 1) {
    const flag = await evaluate(client, "globalThis.__VOTEX_TEST_FEED__ === true", 5_000).catch(() => false);
    if (flag === true) return true;
    await wait(250);
  }
  return false;
}

async function main() {
  const started = { server: null, browser: null };
  const errors = [];
  let client = null;
  const shutdown = () => {
    try { client?.close(); } catch { /* kapalı */ }
    stopStarted(started);
    if (started.browser?.pid) spawnSync("taskkill", ["/PID", String(started.browser.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
  };
  try {
    if (!(await waitForServer(DEV_URL, 4000))) {
      started.server = spawn("npm", ["run", "dev:vite"], { cwd: process.cwd(), shell: true, stdio: "ignore" });
      if (!(await waitForServer(DEV_URL, 120_000))) throw new Error("Vite dev sunucusu açılamadı");
    }

    const target = await (async () => {
      const candidates = browserCandidates();
      if (!candidates.length) throw new Error("Chromium bulunamadı — VOTEX_E2E_BROWSER ile yol ver");
      started.browser = spawn(candidates[0], [
        `--remote-debugging-port=${CDP_PORT}`,
        `--user-data-dir=${join(tmpdir(), `votex-tree-${process.pid}`)}`,
        "--headless=new",
        "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--hide-scrollbars",
        "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
        "--window-size=1500,1000",
        "about:blank",
      ], { stdio: "ignore" });
      return waitForTargets(CDP_PORT, 40_000);
    })();
    if (!target) throw new Error("CDP sayfası bulunamadı");

    client = await CdpClient.connect(target.webSocketDebuggerUrl);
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
    await client.send("Emulation.setDeviceMetricsOverride", { width: 1500, height: 1000, deviceScaleFactor: 1, mobile: false });
    await client.send("Page.addScriptToEvaluateOnNewDocument", { source: "globalThis.__VOTEX_TEST_FEED__ = true;" });
    await client.send("Page.navigate", { url: `${DEV_URL}?run=${Date.now()}` });
    const feedGate = await waitForFeedGate(client);
    if (!feedGate) throw new Error("__VOTEX_TEST_FEED__ kurulamadı (sınama kapısı yok)");

    const readUi = async () => evaluate(client, READ_UI, 30_000);
    const untilUi = async (predicate, timeoutMs = 30_000) => {
      const t0 = Date.now();
      let last = null;
      for (;;) {
        last = await readUi().catch(() => null);
        if (last && predicate(last)) return last;
        if (Date.now() - t0 > timeoutMs) return last;
        await wait(250);
      }
    };
    const shot = async (name) => {
      await evaluate(client, `(() => {
        document.querySelectorAll("details").forEach((d) => { d.open = true; });
        const sel = ${JSON.stringify(name.includes("radar") ? "#radar-object-tree" : (name.includes("dar") || name.includes("kart")) ? "#live-structure-list" : "#live-detections-fold")};
        const el = document.querySelector(sel);
        el?.scrollIntoView({ block: "center" });
        return true;
      })()`, 10_000);
      await wait(400);
      const box = await evaluate(client, `(() => {
        const sel = ${JSON.stringify(name.includes("radar") ? "#radar-object-tree" : (name.includes("dar") || name.includes("kart")) ? "#live-structure-list" : "#live-detections-fold")};
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0
          ? { x: r.x + window.scrollX, y: r.y + window.scrollY, width: r.width, height: r.height }
          : null;
      })()`, 10_000);
      if (!box) return null;
      const out = await client.send("Page.captureScreenshot", {
        format: "png",
        clip: {
          x: Math.max(0, box.x - 6),
          y: Math.max(0, box.y - 6),
          width: Math.min(box.width + 12, 900),
          height: Math.min(box.height + 12, 900),
          scale: 2,
        },
      }).catch(() => null);
      if (!out?.data) return null;
      mkdirSync(SHOT_DIR, { recursive: true });
      const path = join(SHOT_DIR, `${name}.png`);
      writeFileSync(path, Buffer.from(out.data, "base64"));
      return path;
    };

    await untilUi((ui) => ui.module === "live", 60_000);
    await evaluate(client, "document.querySelector('#votex-ray [data-mod=live]')?.click(); true", 10_000);
    const live = await untilUi((ui) => ui.module === "live" && typeof ui.analysisNote === "string", 45_000);
    if (live?.module !== "live") throw new Error(`CANLI 3D açılmadı (modül "${live?.module ?? "?"}")`);
    await evaluate(client, "(() => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); return true; })()", 10_000);
    let feedReady = false;
    for (let i = 0; i < 80; i += 1) {
      feedReady = await evaluate(client, "typeof globalThis.__votexTestSetAnalysis === 'function'", 5_000).catch(() => false);
      if (feedReady === true) break;
      await wait(250);
    }
    if (!feedReady) {
      const diag = await evaluate(client, "({ feed: globalThis.__VOTEX_TEST_FEED__, diag: typeof globalThis.__votexSurfaceDiag, set: typeof globalThis.__votexTestSetAnalysis })", 5_000).catch((e) => String(e?.message || e));
      throw new Error(`sınama kapısı kurulmadı: ${JSON.stringify(diag)}`);
    }

    // ── 1) Ağaç: 1 birleşik gövde + 3 üye ──────────────────────────────────
    const fed = await evaluate(client, FEED({ count: 3, merged: true }), 30_000);
    if (fed === null) throw new Error("besleme kurulamadı (__votexTestSetAnalysis yok mu?)");
    const liveCollapsed = await untilUi((ui) => (ui.live?.rows || []).some((row) => row.merged)
      && (ui.live?.rows || []).every((row) => !row.member), 20_000);
    console.log(`canlı kapalı: ${liveCollapsed?.live?.rows?.length ?? 0} satır · ${liveCollapsed?.live?.rows?.filter((r) => r.merged).length ?? 0} gövde`);
    const liveShotCollapsed = await shot("agac-canli-kapali");

    await evaluate(client, "document.querySelector('#live-structure-list button.obj-tree-toggle')?.click(); true", 10_000);
    const liveExpanded = await untilUi((ui) => (ui.live?.rows || []).some((row) => row.member), 20_000);
    console.log(`canlı açık: ${liveExpanded?.live?.rows?.length ?? 0} satır · ${liveExpanded?.live?.rows?.filter((r) => r.member).length ?? 0} üye`);
    const liveShotExpanded = await shot("agac-canli-acik");

    // ── 2) Radar ağacı: aynı besleme, radar sekmesi ─────────────────────────
    await evaluate(client, "document.querySelector('#votex-ray [data-mod=radar]')?.click(); true", 10_000);
    const radarCollapsed = await untilUi((ui) => (ui.radar?.rows || []).length > 0 && ui.radar?.hidden === false, 30_000);
    console.log(`radar kapalı: ${radarCollapsed?.radar?.rows?.length ?? 0} satır · not: ${radarCollapsed?.radar?.note || "—"}`);
    await evaluate(client, "document.querySelector('#radar-object-tree button.obj-tree-toggle')?.click(); true", 10_000);
    const radarExpanded = await untilUi((ui) => (ui.radar?.rows || []).some((row) => row.member), 20_000);
    console.log(`radar açık: ${radarExpanded?.radar?.rows?.length ?? 0} satır · ${radarExpanded?.radar?.rows?.filter((r) => r.member).length ?? 0} üye`);
    const radarShot = await shot("agac-radar-acik");

    // ── 2b) DAR PANEL (380 px): aynı ağaç, dar kap ──────────────────────────
    await evaluate(client, `(() => {
      const radar = document.getElementById("radar-object-tree");
      if (radar) { radar.style.width = "380px"; radar.style.maxWidth = "380px"; }
      return true;
    })()`, 10_000);
    await wait(350);
    const narrowRadar = await readUi();
    console.log(`radar dar: kap ${narrowRadar?.radar?.clientW}px · taşma ${narrowRadar?.radar?.scrollW}/${narrowRadar?.radar?.rows?.map((r) => r.overflowX).join(",")}`);
    const narrowRadarShot = await shot("agac-radar-dar");

    await evaluate(client, "document.querySelector('#votex-ray [data-mod=live]')?.click(); true", 10_000);
    await wait(450);
    await evaluate(client, `(() => {
      const fold = document.getElementById("live-detections-fold");
      if (fold) { fold.style.width = "380px"; fold.style.maxWidth = "380px"; }
      return true;
    })()`, 10_000);
    await wait(350);
    const narrowLive = await readUi();
    console.log(`canlı dar: kap ${narrowLive?.live?.clientW}px · taşma ${narrowLive?.live?.scrollW}/${narrowLive?.live?.rows?.map((r) => r.overflowX).join(",")}`);
    const narrowLiveShot = await shot("agac-canli-dar");

    // ── 2c) SAHA / TABLET KART DÜZENİ: yatay kart şeridi ────────────────────
    await evaluate(client, "document.body.dataset.saha = '1'; true", 10_000);
    await wait(450);
    const cardLive = await readUi();
    console.log(`canlı kart: ${cardLive?.live?.rows?.length ?? 0} kart · ilk kart ${cardLive?.live?.rows?.[0]?.width}px · şerit ${cardLive?.live?.scrollW}/${cardLive?.live?.clientW}`);
    const cardLiveShot = await shot("agac-canli-kart");
    await evaluate(client, "delete document.body.dataset.saha; true", 10_000);
    await wait(250);

    // ── 3) 40 satır sınırı + kaydırma: 45 ayrı tespit ──────────────────────
    await evaluate(client, "document.querySelector('#votex-ray [data-mod=live]')?.click(); true", 10_000);
    await wait(400);
    await evaluate(client, FEED({ count: 45, merged: false }).replace("return { rows", "return { rows"), 30_000);
    const capped = await untilUi((ui) => (ui.live?.rows || []).length >= 40, 20_000);
    console.log(`40 sınırı (canlı): ${capped?.live?.rows?.length ?? 0} satır`);
    const cappedShot = await shot("agac-canli-40");
    await evaluate(client, "document.querySelector('#votex-ray [data-mod=radar]')?.click(); true", 10_000);
    const cappedRadar = await untilUi((ui) => (ui.radar?.rows || []).length >= 40, 30_000);
    console.log(`40 sınırı (radar): ${cappedRadar?.radar?.rows?.length ?? 0} satır · kaydırma ${cappedRadar?.radar?.scrollH}/${cappedRadar?.radar?.clientH} · not: ${cappedRadar?.radar?.note || "—"}`);
    const cappedRadarShot = await shot("agac-radar-40");

    const checks = verdicts({ liveCollapsed, liveExpanded, radarCollapsed, radarExpanded, narrowLive, narrowRadar, cardLive, capped, cappedRadar, errors });
    const failed = checks.filter((c) => !c.ok);
    for (const c of checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);

    const REL = (p) => (p ? String(p).replace(/\\/g, "/").replace(`${String(process.cwd()).replace(/\\/g, "/")}/`, "") : "—");
    mkdirSync(dirname(REPORT_PATH), { recursive: true });
    writeFileSync(REPORT_PATH, [
      "# Obje ağacı — gerçek sayfada ölçüm (canlı 3B + 3B radar)",
      "",
      `Koşum: \`node scripts/objectTreeRenderProbe.mjs\` · ${new Date().toISOString()}`,
      `Ortam: ${DEV_URL} Vite dev + Chromium (CDP · headless · yazılım çizim) · 1500×1000`,
      "Yol: GERÇEK uygulama sayfası → CANLI 3D sekmesi → `__VOTEX_TEST_FEED__` kapısı → `__votexTestSetAnalysis` → panelin GERÇEK `rebuildLiveRows` + `renderAnalysis` yolu → `#live-structure-list` → GERÇEK ağaç `.click()` → 3B RADAR sekmesi → `state` + üretim `renderRadarObjectTree` → `#radar-object-tree`",
      "",
      "## Ölçümler",
      "",
      "| ölçüm | canlı 3B | 3B radar |",
      "|---|---|---|",
      `| varsayılan satır | ${liveCollapsed?.live?.rows?.length ?? "?"} | ${radarCollapsed?.radar?.rows?.length ?? "?"} |`,
      `| varsayılan üye satırı | ${(liveCollapsed?.live?.rows || []).filter((r) => r.member).length} | ${(radarCollapsed?.radar?.rows || []).filter((r) => r.member).length} |`,
      `| açık satır | ${liveExpanded?.live?.rows?.length ?? "?"} | ${radarExpanded?.radar?.rows?.length ?? "?"} |`,
      `| açık üye satırı | ${(liveExpanded?.live?.rows || []).filter((r) => r.member).length} | ${(radarExpanded?.radar?.rows || []).filter((r) => r.member).length} |`,
      `| ok | ${JSON.stringify((liveCollapsed?.live?.rows || []).find((r) => r.merged) || null).slice(0, 220)} | ${JSON.stringify((radarCollapsed?.radar?.rows || []).find((r) => r.merged) || null).slice(0, 220)} |`,
      `| yatay taşma (px) | ${(liveExpanded?.live?.rows || []).map((r) => r.overflowX).join(",") || "—"} | ${(radarExpanded?.radar?.rows || []).map((r) => r.overflowX).join(",") || "—"} |`,
      `| 40 satır | ${capped?.live?.rows?.length ?? "?"} | ${cappedRadar?.radar?.rows?.length ?? "?"} |`,
      `| kaydırma (scrollH/clientH) | — | ${cappedRadar?.radar?.scrollH ?? "?"} / ${cappedRadar?.radar?.clientH ?? "?"} (${cappedRadar?.radar?.overflowY ?? "?"}) |`,
      "",
      `Radar gizli satır notu: ${cappedRadar?.radar?.note || "—"}`,
      "",
      "## Dar panel (380 px) ve saha kart düzeni",
      "",
      "| ölçüm | canlı dar | radar dar | saha kartı |",
      "|---|---|---|---|",
      `| kap genişliği (clientW) | ${narrowLive?.live?.clientW ?? "?"} | ${narrowRadar?.radar?.clientW ?? "?"} | şerit ${cardLive?.live?.clientW ?? "?"} |`,
      `| içerik genişliği (scrollW) | ${narrowLive?.live?.scrollW ?? "?"} | ${narrowRadar?.radar?.scrollW ?? "?"} | ${cardLive?.live?.scrollW ?? "?"} |`,
      `| satır yatay taşması | ${(narrowLive?.live?.rows || []).map((r) => r.overflowX).join(",") || "—"} | ${(narrowRadar?.radar?.rows || []).map((r) => r.overflowX).join(",") || "—"} | ${(cardLive?.live?.rows || []).map((r) => r.overflowX).join(",") || "—"} |`,
      `| satır dikey taşması | ${(narrowLive?.live?.rows || []).map((r) => r.overflowY).join(",") || "—"} | ${(narrowRadar?.radar?.rows || []).map((r) => r.overflowY).join(",") || "—"} | ${(cardLive?.live?.rows || []).map((r) => r.overflowY).join(",") || "—"} |`,
      `| üye girintisi (px) | ${(narrowLive?.live?.rows || []).filter((r) => r.member).map((r) => r.padLeft).join(",") || "—"} | ${(narrowRadar?.radar?.rows || []).filter((r) => r.member).map((r) => r.padLeft).join(",") || "—"} | ${(cardLive?.live?.rows || []).filter((r) => r.member).map((r) => r.padLeft).join(",") || "—"} |`,
      `| ok boyutu (px) | ${JSON.stringify((narrowLive?.live?.rows || []).find((r) => r.merged) ? { w: (narrowLive.live.rows.find((r) => r.merged).arrowW), h: (narrowLive.live.rows.find((r) => r.merged).arrowH) } : null)} | ${JSON.stringify((narrowRadar?.radar?.rows || []).find((r) => r.merged) ? { w: (narrowRadar.radar.rows.find((r) => r.merged).arrowW), h: (narrowRadar.radar.rows.find((r) => r.merged).arrowH) } : null)} | ${JSON.stringify((cardLive?.live?.rows || []).find((r) => r.merged) ? { w: (cardLive.live.rows.find((r) => r.merged).arrowW), h: (cardLive.live.rows.find((r) => r.merged).arrowH) } : null)} |`,
      `| kart genişliği | — | — | ilk ${cardLive?.live?.rows?.[0]?.width ?? "?"} px |`,
      "",
      `Dar/kart ekran: \`agac-canli-dar.png\` · \`agac-radar-dar.png\` · \`agac-canli-kart.png\``,
      "",
      "## Satır dökümü (canlı, açık)",
      "",
      ...((liveExpanded?.live?.rows || []).map((row) => `- ${row.merged ? "[gövde] " : row.member ? "[üye] " : ""}${row.text}`)),
      "",
      "## Kontroller",
      "",
      ...checks.map((c) => `- ${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`),
      "",
      "## Ekran",
      "",
      `- Canlı, kapalı: \`${REL(liveShotCollapsed)}\``,
      `- Canlı, açık: \`${REL(liveShotExpanded)}\``,
      `- Radar, açık: \`${REL(radarShot)}\``,
      `- Canlı, dar 380 px: \`${REL(narrowLiveShot)}\``,
      `- Radar, dar 380 px: \`${REL(narrowRadarShot)}\``,
      `- Canlı, saha kartı: \`${REL(cardLiveShot)}\``,
      `- Canlı, 40 satır: \`${REL(cappedShot)}\``,
      `- Radar, 40 satır: \`${REL(cappedRadarShot)}\``,
      "",
      "## Sınırlar",
      "",
      "- Girdi SENTETİKTİR: ölçüm köprüsü (1422) KULLANILMADI çünkü açık uygulama köprüyü tutuyor; besleme `__VOTEX_TEST_FEED__` kapısından girer (üretimde kapalı). Satır, ağaç süzgeci ve çizim üretim kodudur.",
      "- Ekran görüntüsü headless Chromium'un yazılım çizimidir (SwiftShader), gerçek GPU değil.",
      `- Sayfa hatası: ${errors.length ? errors.join(" · ") : "yok"}`,
      "",
    ].join("\n"), "utf8");

    console.log(`\n📝 rapor: ${REPORT_PATH}`);
    console.log(`SONUÇ: ${failed.length ? "KALDI" : "GEÇTİ"} · ${checks.length - failed.length}/${checks.length} kontrol`);
    clearTimeout(watchdog);
    shutdown();
    process.exit(failed.length ? 1 : 0);
  } catch (error) {
    console.error(`❌ obje ağacı ölçümü çalıştırılamadı: ${error?.message || error}`);
    if (errors.length) console.error(`   sayfa hatası: ${errors.slice(0, 3).join(" · ")}`);
    clearTimeout(watchdog);
    shutdown();
    process.exit(2);
  }
}

const watchdog = setTimeout(() => {
  console.error("❌ ölçüm 9 dakikada bitmedi — durduruldu");
  process.exit(2);
}, 9 * 60_000);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/canli-bina/agac-gorsel-olcum.md",
];
