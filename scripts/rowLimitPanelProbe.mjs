#!/usr/bin/env node
/**
 * rowLimitPanelProbe.mjs — 40 SATIR SINIRI + "TÜMÜNÜ GÖSTER" GERÇEK SAYFADA.
 *
 * Soru (operatör): gizli satır çubuğu gerçekten görünüyor mu, düğme gizli
 * sayısını doğru yazıyor mu, tümünü gösterince 40'tan sonraki satırlar DOM'a
 * giriyor mu, gizli satır GERÇEK FARE tıklamasıyla seçiliyor mu, geri dönüş
 * 40 satıra iniyor mu ve uzun liste kart/panel dışına taşmıyor mu?
 *
 * Yol (üretimin kendisi):
 *   Vite 1420 + Chromium CDP → GERÇEK uygulama sayfası → CANLI 3D sekmesi
 *   → `__VOTEX_TEST_FEED__` kapısındaki `__votexTestSetAnalysis` (panel GERÇEK
 *     `rebuildLiveRows` + `renderAnalysis` yolundan geçer; üretimde kapalı)
 *   → 45 tespit → çubuk/düğme metni + ölçüler
 *   → düğmeye `Input.dispatchMouseEvent` ile GERÇEK fare tıklaması
 *   → 45 satır → 45. satıra GERÇEK fare tıklaması → seçim göstergesi
 *   → düğmeye tekrar tıkla → 40 satır, gizli satır DOM'da yok
 *
 * Ölçüm köprüsü (1422) KULLANILMAZ. Girdi sentetiktir; satırlar, sınır ve
 * seçim üretim kodudur.
 *
 * Kullanım: `node scripts/rowLimitPanelProbe.mjs`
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
const CDP_PORT = 9351;
const REPORT_PATH = join(process.cwd(), "reports", "canli-bina", "satir-siniri-olcum.md");
const SHOT_DIR = join(process.cwd(), "reports", "canli-bina");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Sayfadaki ölçüm: çubuk, düğme, liste, kart ve satırların geometrisi. */
const READ_UI = `(() => {
  const rectOf = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10,
      width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10,
      hidden: el.hidden === true,
      display: cs.display,
      visible: r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden",
    };
  };
  const list = document.getElementById("live-structure-list");
  const fold = document.getElementById("live-detections-fold");
  const bar = document.getElementById("live-row-limit-bar");
  const button = document.getElementById("btn-live-show-all");
  const rows = list ? [...list.children] : [];
  const active = rows.filter((li) => li.classList.contains("active"));
  const diag = typeof globalThis.__votexSurfaceDiag === "function" ? globalThis.__votexSurfaceDiag() : null;
  return {
    module: String(document.body?.dataset?.module || ""),
    diag: diag ? { rows: diag.rows, hidden: diag.hidden, total: diag.total, selected: diag.selected } : null,
    sub: String(document.getElementById("live-detections-sub")?.textContent || "").trim(),
    bar: rectOf(bar),
    button: button ? {
      ...rectOf(button),
      text: String(button.textContent || "").trim(),
      disabled: button.disabled === true,
    } : null,
    list: list ? {
      ...rectOf(list),
      clientW: list.clientWidth, scrollW: list.scrollWidth,
      clientH: list.clientHeight, scrollH: list.scrollHeight,
      overflowY: getComputedStyle(list).overflowY,
      count: rows.length,
    } : null,
    fold: fold ? {
      ...rectOf(fold),
      clientW: fold.clientWidth, scrollW: fold.scrollWidth,
      clientH: fold.clientHeight, scrollH: fold.scrollHeight,
    } : null,
    // KARTIN KABI: uzun liste panelde kaydırılarak okunmalı (kırpılmamalı).
    scrollHost: (() => {
      let el = fold?.parentElement || null;
      while (el && el !== document.body) {
        const cs = getComputedStyle(el);
        if (/auto|scroll/.test(cs.overflowY)) {
          return { id: el.id || "", cls: String(el.className || "").slice(0, 40),
            clientH: el.clientHeight, scrollH: el.scrollHeight, overflowY: cs.overflowY };
        }
        el = el.parentElement;
      }
      return { id: "(sayfa)", cls: "", clientH: window.innerHeight,
        scrollH: document.documentElement.scrollHeight, overflowY: "sayfa" };
    })(),
    viewport: { w: window.innerWidth, h: window.innerHeight, docH: document.documentElement.scrollHeight },
    rowOverflowX: rows.map((li) => li.scrollWidth - li.clientWidth),
    active: active.map((li) => ({
      text: String(li.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 120),
      bg: getComputedStyle(li).backgroundColor,
      boxShadow: getComputedStyle(li).boxShadow,
      rect: rectOf(li),
    })),
    rows: rows.map((li) => String(li.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 80)),
  };
})()`;

/** 45 ayrı tespit: panelin GERÇEK satır yolu (`__votexTestSetAnalysis`). */
const FEED = `(async () => {
  const dets = [];
  for (let i = 0; i < 45; i += 1) {
    const col = i % 9, row = Math.floor(i / 9);
    dets.push({
      type: "metal", x: 1 + col * 2, y: 0, z: 1 + row * 2,
      widthM: 0.8, lengthM: 0.8, depth: 2.4, depthKnown: true,
      tier: "kesinleşti", confidence: 0.8,
    });
  }
  const analysis = {
    detections: dets, bodies: [], frame: { widthM: 20, lengthM: 12 },
    gridRes: 0.5, depthUnit: "m", passes: 2,
  };
  globalThis.__votexTestResetTree?.();
  globalThis.__votexTestSetAnalysis(analysis);
  return globalThis.__votexSurfaceDiag();
})()`;

async function clickCenter(client, selector) {
  const center = await evaluate(client, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: "center", inline: "nearest" });
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, text: String(el.textContent || "").trim() };
  })()`, 10_000);
  if (!center) throw new Error(`tıklanacak düğüm yok: ${selector}`);
  await client.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: center.x, y: center.y });
  await client.send("Input.dispatchMouseEvent", { type: "mousePressed", x: center.x, y: center.y, button: "left", buttons: 1, clickCount: 1 });
  await client.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: center.x, y: center.y, button: "left", buttons: 0, clickCount: 1 });
  return center;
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
  const watchdog = setTimeout(() => {
    console.error("❌ ölçüm 9 dakikada bitmedi — durduruldu");
    shutdown();
    process.exit(2);
  }, 9 * 60_000);

  try {
    if (!(await waitForServer(DEV_URL, 4000))) {
      started.server = spawn("npm", ["run", "dev:vite"], { cwd: process.cwd(), shell: true, stdio: "ignore" });
      if (!(await waitForServer(DEV_URL, 120_000))) throw new Error("Vite dev sunucusu açılamadı");
    }

    const candidates = browserCandidates();
    if (!candidates.length) throw new Error("Chromium bulunamadı — VOTEX_E2E_BROWSER ile yol ver");
    started.browser = spawn(candidates[0], [
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${join(tmpdir(), `votex-rowlimit-${process.pid}`)}`,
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
    client.on("Runtime.consoleAPICalled", (p) => {
      if (p?.type !== "error") return;
      const text = (p?.args || []).map((a) => String(a?.value ?? a?.description ?? "")).join(" ").slice(0, 300);
      if (text) errors.push(`[error] ${text}`);
    });
    await client.send("Emulation.setDeviceMetricsOverride", { width: 1500, height: 1000, deviceScaleFactor: 1, mobile: false });
    await client.send("Page.addScriptToEvaluateOnNewDocument", { source: "globalThis.__VOTEX_TEST_FEED__ = true;" });
    await client.send("Page.navigate", { url: `${DEV_URL}?run=${Date.now()}` });

    const until = async (predicate, timeoutMs = 30_000) => {
      const t0 = Date.now();
      let last = null;
      for (;;) {
        last = await evaluate(client, READ_UI, 20_000).catch(() => null);
        if (last && predicate(last)) return last;
        if (Date.now() - t0 > timeoutMs) return last;
        await wait(250);
      }
    };

    await until((ui) => ui.module === "live", 60_000);
    await evaluate(client, "document.querySelector('#votex-ray [data-mod=live]')?.click(); true", 10_000);
    await until((ui) => ui.module === "live", 45_000);
    for (let i = 0; i < 80; i += 1) {
      const ready = await evaluate(client, "typeof globalThis.__votexTestSetAnalysis === 'function'", 5_000).catch(() => false);
      if (ready === true) break;
      await wait(250);
    }
    await evaluate(client, "(() => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); return true; })()", 10_000);

    // ── 1) 45 tespit: sınırlı liste ─────────────────────────────────────────
    const fed = await evaluate(client, FEED, 30_000);
    if (!fed) throw new Error("besleme kurulamadı");
    const limited = await until((ui) => ui.diag?.rows === 40 && ui.list?.count === 40, 20_000);
    console.log(`sınırlı: ${limited?.diag?.rows} satır · gizli ${limited?.diag?.hidden} · alt bilgi "${limited?.sub}"`);
    console.log(`çubuk: hidden=${limited?.bar?.hidden} display=${limited?.bar?.display} görünür=${limited?.bar?.visible} · düğme "${limited?.button?.text}"`);
    const shotLimited = await shot(client, "satir-siniri-kapali");

    // ── 2) Düğmeye GERÇEK fare tıklaması ────────────────────────────────────
    const buttonClick = await clickCenter(client, "#btn-live-show-all");
    const expanded = await until((ui) => ui.diag?.rows === 45 && ui.list?.count === 45, 20_000);
    console.log(`tıklanan düğme: "${buttonClick.text}" → ${expanded?.diag?.rows} satır · gizli ${expanded?.diag?.hidden} · düğme "${expanded?.button?.text}"`);
    const shotAll = await shot(client, "satir-siniri-tumu");

    // ── 3) 45. satıra (sınırlıyken gizliydi) GERÇEK fare tıklaması ──────────
    const hiddenRowText = expanded?.rows?.[44] || "";
    const rowClick = await clickCenter(client, "#live-structure-list li:nth-child(45)");
    const selected = await until((ui) => (ui.active?.length || 0) === 1, 15_000);
    console.log(`tıklanan satır: "${String(rowClick.text).replace(/\s+/g, " ").slice(0, 90)}"`);
    console.log(`seçim: ${JSON.stringify(selected?.diag?.selected)} · active=${selected?.active?.length} · metin "${selected?.active?.[0]?.text?.slice(0, 90)}"`);
    const shotSelected = await shot(client, "satir-siniri-secili");

    // ── 4) "İlk 40 satırı göster"e GERÇEK fare tıklaması ────────────────────
    const backClick = await clickCenter(client, "#btn-live-show-all");
    const back = await until((ui) => ui.diag?.rows === 40 && ui.list?.count === 40, 20_000);
    const backRows = back?.rows || [];
    console.log(`geri dönüş düğmesi: "${backClick.text}" → ${back?.diag?.rows} satır · gizli ${back?.diag?.hidden} · 45. satır DOM'da=${backRows.includes(hiddenRowText)}`);
    const shotBack = await shot(client, "satir-siniri-geri");

    // ── 5) Dar panel (380 px): çubuk ve düğme kartın içinde mi? ─────────────
    await evaluate(client, `(() => {
      const fold = document.getElementById("live-detections-fold");
      if (fold) { fold.style.width = "380px"; fold.style.maxWidth = "380px"; }
      return true;
    })()`, 10_000);
    await wait(400);
    const narrow = await until((ui) => (ui.list?.count || 0) === 40, 10_000);
    const narrowShot = await shot(client, "satir-siniri-dar");

    // ── 6) 40 tespit: çubuk gerçekten GİZLİ mi? (`hidden` + satır içi flex) ──
    await evaluate(client, `(() => {
      const fold = document.getElementById("live-detections-fold");
      if (fold) { fold.style.width = ""; fold.style.maxWidth = ""; }
      return true;
    })()`, 10_000);
    const feed40 = await evaluate(client, `(async () => {
      const dets = [];
      for (let i = 0; i < 40; i += 1) {
        const col = i % 8, row = Math.floor(i / 8);
        dets.push({ type: "metal", x: 1 + col * 2, y: 0, z: 1 + row * 2,
          widthM: 0.8, lengthM: 0.8, depth: 2.4, depthKnown: true, tier: "kesinleşti", confidence: 0.8 });
      }
      globalThis.__votexTestSetAnalysis({ detections: dets, bodies: [], frame: { widthM: 20, lengthM: 12 }, gridRes: 0.5, depthUnit: "m", passes: 2 });
      return globalThis.__votexSurfaceDiag();
    })()`, 20_000);
    const atLimit = await until((ui) => ui.diag?.rows === 40 && ui.diag?.hidden === 0, 20_000);
    console.log(`40 tespit: çubuk hidden=${atLimit?.bar?.hidden} display=${atLimit?.bar?.display} görünür=${atLimit?.bar?.visible}`);
    const shotAtLimit = await shot(client, "satir-siniri-tam40");

    const checks = [];
    const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });

    // 1) Sınırlı liste ve çubuk
    check("45 tespit → liste 40 satır", limited?.diag?.rows === 40 && limited?.list?.count === 40, `${limited?.diag?.rows} satır`);
    check("gizli sayı 5 ve alt bilgi yazar", limited?.diag?.hidden === 5 && String(limited?.sub).includes("5 satır gizli"), limited?.sub);
    check("gizli çubuğu GÖRÜNÜR", limited?.bar?.visible === true && limited?.bar?.height > 0, JSON.stringify(limited?.bar));
    check("düğme gizli sayısını yazar", limited?.button?.text === "Tümünü göster (5 gizli)", limited?.button?.text);
    check("çubuk kartın İÇİNDE", inside(limited?.bar, limited?.fold), `${JSON.stringify(limited?.bar)} ⊂ ${JSON.stringify(limited?.fold)}`);
    check("çubuk listeden SONRA, üst üste binmiyor",
      (limited?.bar?.y || 0) >= (limited?.list?.y || 0) + (limited?.list?.height || 0) - 1,
      `çubuk y=${limited?.bar?.y} · liste alt=${(limited?.list?.y || 0) + (limited?.list?.height || 0)}`);
    check("düğme çubuğun içinde", inside(limited?.button, limited?.bar), JSON.stringify(limited?.button));

    // 2) Tümünü göster sonrası
    check("düğme tıklaması listeyi 45 satıra çıkardı", expanded?.diag?.rows === 45 && expanded?.list?.count === 45, `${expanded?.list?.count} satır`);
    check("tümü açıkken gizli 0", expanded?.diag?.hidden === 0, String(expanded?.diag?.hidden));
    check("düğme 'İlk 40 satırı göster' oldu", expanded?.button?.text === "İlk 40 satırı göster", expanded?.button?.text);
    check("45 satırın hepsi DOM'da ve 45. satır yeni", (expanded?.rows || []).length === 45, `${(expanded?.rows || []).length} satır`);
    check("satırlarda yatay kırpılma yok", (expanded?.rowOverflowX || []).every((px) => px <= 1), (expanded?.rowOverflowX || []).join(","));
    check("liste kartın İÇİNDE", inside(expanded?.list, expanded?.fold), `${JSON.stringify(expanded?.list)} ⊂ ${JSON.stringify(expanded?.fold)}`);
    check("çubuk açıkken de kartın içinde", inside(expanded?.bar, expanded?.fold), JSON.stringify(expanded?.bar));
    check("liste yatay taşmıyor", (expanded?.list?.scrollW || 0) <= (expanded?.list?.clientW || 0) + 1,
      `${expanded?.list?.scrollW} / ${expanded?.list?.clientW}`);

    // 3) Gizli satır seçimi
    check("gizli satıra gerçek fare tıklaması SEÇTİ", (selected?.active?.length || 0) === 1, JSON.stringify(selected?.active));
    check("seçim tespit indeksi 44 (45. satır)", JSON.stringify(selected?.diag?.selected) === "[44]", JSON.stringify(selected?.diag?.selected));
    check("seçilen satırın metni tıklanan satırla AYNI",
      normalize(selected?.active?.[0]?.text) === normalize(hiddenRowText),
      `"${selected?.active?.[0]?.text}" ↔ "${hiddenRowText}"`);
    check("seçim GÖSTERGESİ o satırda (yeşil zemin/çerçeve)",
      /rgba?\(62, 220, 140/.test(String(selected?.active?.[0]?.bg)) || String(selected?.active?.[0]?.boxShadow).includes("62, 220, 140"),
      `${selected?.active?.[0]?.bg} · ${selected?.active?.[0]?.boxShadow}`);

    // 4) Geri dönüş
    check("geri dönüş listeyi 40 satıra indirdi", back?.diag?.rows === 40 && back?.list?.count === 40, `${back?.list?.count} satır`);
    check("gizli sayı geri geldi (5)", back?.diag?.hidden === 5, String(back?.diag?.hidden));
    check("önceden seçilen gizli satır artık DOM'da DEĞİL", !backRows.includes(hiddenRowText) && backRows.length === 40, `${backRows.length} satır`);

    // 5) Dar panel
    check("dar 380 px: çubuk ve düğme kartın içinde",
      inside(narrow?.bar, narrow?.fold) && inside(narrow?.button, narrow?.bar),
      `çubuk ${JSON.stringify(narrow?.bar)} · düğme ${JSON.stringify(narrow?.button)}`);
    check("dar 380 px: liste yatay taşmıyor", (narrow?.list?.scrollW || 0) <= (narrow?.list?.clientW || 0) + 1,
      `${narrow?.list?.scrollW} / ${narrow?.list?.clientW}`);

    // 6) Uzun liste ve 40 tespit
    check("uzun liste kartı yatay taşmıyor", (expanded?.fold?.scrollW || 0) <= (expanded?.fold?.clientW || 0) + 1,
      `${expanded?.fold?.scrollW} / ${expanded?.fold?.clientW}`);
    check("uzun liste KAYDIRILARAK okunuyor (kart kırpılmıyor)",
      (expanded?.scrollHost?.scrollH || 0) > (expanded?.scrollHost?.clientH || 0)
        && /auto|scroll|sayfa/.test(String(expanded?.scrollHost?.overflowY || "")),
      JSON.stringify(expanded?.scrollHost));
    check("40 tespitte çubuk GERÇEKTEN gizli (display none)",
      atLimit?.bar?.hidden === true && atLimit?.bar?.display === "none" && atLimit?.bar?.visible === false,
      JSON.stringify(atLimit?.bar));
    check("40 tespitte düğme gizli ve satır sayısı 40",
      atLimit?.button?.hidden === true && atLimit?.list?.count === 40 && feed40?.hidden === 0,
      `düğme hidden=${atLimit?.button?.hidden} · ${atLimit?.list?.count} satır`);
    check("sayfada yakalanan hata yok", errors.length === 0, errors.slice(0, 3).join(" · "));

    const failed = checks.filter((c) => !c.ok);
    for (const c of checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);

    const REL = (p) => (p ? String(p).replace(/\\/g, "/").replace(`${String(process.cwd()).replace(/\\/g, "/")}/`, "") : "—");
    mkdirSync(dirname(REPORT_PATH), { recursive: true });
    writeFileSync(REPORT_PATH, [
      "# 40 satır sınırı + \"Tümünü göster\" — gerçek sayfada ölçüm",
      "",
      `Koşum: \`node scripts/rowLimitPanelProbe.mjs\` · ${new Date().toISOString()}`,
      `Ortam: ${DEV_URL} Vite dev + Chromium (CDP · headless · yazılım çizim) · 1500×1000`,
      "Yol: GERÇEK uygulama sayfası → CANLI 3D → `__VOTEX_TEST_FEED__` → `__votexTestSetAnalysis` (panel GERÇEK `rebuildLiveRows` + `renderAnalysis`) → `Input.dispatchMouseEvent` ile GERÇEK fare tıklaması",
      "",
      "## Gözlemlenen kanıt",
      "",
      "| adım | satır | gizli | düğme | çubuk görünür |",
      "|---|---:|---:|---|---|",
      `| 45 tespit (başlangıç) | ${limited?.list?.count ?? "?"} | ${limited?.diag?.hidden ?? "?"} | ${limited?.button?.text ?? "?"} | ${limited?.bar?.visible} |`,
      `| düğmeye gerçek tıklama | ${expanded?.list?.count ?? "?"} | ${expanded?.diag?.hidden ?? "?"} | ${expanded?.button?.text ?? "?"} | ${expanded?.bar?.visible} |`,
      `| geri dönüş tıklaması | ${back?.list?.count ?? "?"} | ${back?.diag?.hidden ?? "?"} | ${back?.button?.text ?? "?"} | ${back?.bar?.visible} |`,
      "",
      `- Alt bilgi: \`${limited?.sub ?? ""}\``,
      `- Tıklanan gizli satır: \`${normalize(hiddenRowText)}\``,
      `- Seçim: \`${JSON.stringify(selected?.diag?.selected)}\` · active satır: \`${selected?.active?.[0]?.text ?? "—"}\``,
      `- Seçim göstergesi: zemin \`${selected?.active?.[0]?.bg ?? "—"}\` · gölge \`${selected?.active?.[0]?.boxShadow ?? "—"}\``,
      `- Geri dönüşte gizli satır DOM'da: **${backRows.includes(hiddenRowText) ? "VAR" : "YOK"}** (${backRows.length} satır)`,
      "",
      "## Yerleşim (px)",
      "",
      "| ölçüm | sınırlı | tümü açık | dar 380 px |",
      "|---|---|---|---|",
      `| kart (fold) | y ${limited?.fold?.y} · h ${limited?.fold?.height} | y ${expanded?.fold?.y} · h ${expanded?.fold?.height} | y ${narrow?.fold?.y} · h ${narrow?.fold?.height} |`,
      `| liste | y ${limited?.list?.y} · h ${limited?.list?.height} · ${limited?.list?.clientW}/${limited?.list?.scrollW} | y ${expanded?.list?.y} · h ${expanded?.list?.height} · ${expanded?.list?.clientW}/${expanded?.list?.scrollW} | y ${narrow?.list?.y} · h ${narrow?.list?.height} · ${narrow?.list?.clientW}/${narrow?.list?.scrollW} |`,
      `| çubuk | y ${limited?.bar?.y} · ${limited?.bar?.width}×${limited?.bar?.height} | y ${expanded?.bar?.y} · ${expanded?.bar?.width}×${expanded?.bar?.height} | y ${narrow?.bar?.y} · ${narrow?.bar?.width}×${narrow?.bar?.height} |`,
      `| düğme | y ${limited?.button?.y} · ${limited?.button?.width}×${limited?.button?.height} | y ${expanded?.button?.y} · ${expanded?.button?.width}×${expanded?.button?.height} | y ${narrow?.button?.y} · ${narrow?.button?.width}×${narrow?.button?.height} |`,
      `| kart yatay (client/scroll) | ${limited?.fold?.clientW}/${limited?.fold?.scrollW} | ${expanded?.fold?.clientW}/${expanded?.fold?.scrollW} | ${narrow?.fold?.clientW}/${narrow?.fold?.scrollW} |`,
      `| kaydırılan kap | ${JSON.stringify(limited?.scrollHost)} | ${JSON.stringify(expanded?.scrollHost)} | ${JSON.stringify(narrow?.scrollHost)} |`,
      `| tam 40 tespit: çubuk | hidden=${atLimit?.bar?.hidden} · display=${atLimit?.bar?.display} | — | — |`,
      "",
      "## Kontroller",
      "",
      ...checks.map((c) => `- ${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`),
      "",
      "## Ekran",
      "",
      `- Sınırlı (40 satır): \`${REL(shotLimited)}\``,
      `- Tümünü göster (45 satır): \`${REL(shotAll)}\``,
      `- Gizli satır seçili: \`${REL(shotSelected)}\``,
      `- Geri dönüş (40 satır): \`${REL(shotBack)}\``,
      `- Dar 380 px: \`${REL(narrowShot)}\``,
      `- Tam 40 tespit (çubuk gizli): \`${REL(shotAtLimit)}\``,
      "",
      "## Sınırlar",
      "",
      "- Girdi SENTETİKTİR: 45 tespit `__VOTEX_TEST_FEED__` kapısından girer (üretimde kapalı). Satır, sınır, seçim ve yerleşim üretim kodudur.",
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
    console.error(`❌ satır sınırı ölçümü çalıştırılamadı: ${error?.message || error}`);
    if (errors.length) console.error(`   sayfa hatası: ${errors.slice(0, 3).join(" · ")}`);
    clearTimeout(watchdog);
    shutdown();
    process.exit(2);
  }
}

function normalize(text) {
  return String(text ?? "").replace(/\s+/g, " ").trim();
}

function inside(inner, outer) {
  if (!inner || !outer || inner.visible === false) return false;
  return inner.x >= outer.x - 1
    && inner.y >= outer.y - 1
    && inner.x + inner.width <= outer.x + outer.width + 1
    && inner.y + inner.height <= outer.y + outer.height + 1;
}

async function shot(client, name) {
  await evaluate(client, `(() => {
    const fold = document.getElementById("live-detections-fold");
    fold?.scrollIntoView({ block: "center" });
    return true;
  })()`, 10_000);
  await wait(350);
  const box = await evaluate(client, `(() => {
    const el = document.getElementById("live-detections-fold");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? { x: r.x + window.scrollX, y: r.y + window.scrollY, width: r.width, height: r.height } : null;
  })()`, 10_000);
  if (!box) return null;
  const out = await client.send("Page.captureScreenshot", {
    format: "png",
    clip: {
      x: Math.max(0, box.x - 6),
      y: Math.max(0, box.y - 6),
      width: Math.min(box.width + 12, 1200),
      height: Math.min(box.height + 12, 1400),
      scale: 1,
    },
  }).catch(() => null);
  if (!out?.data) return null;
  mkdirSync(SHOT_DIR, { recursive: true });
  const path = join(SHOT_DIR, `${name}.png`);
  writeFileSync(path, Buffer.from(out.data, "base64"));
  return path;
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
  "reports/canli-bina/satir-siniri-olcum.md",
];
