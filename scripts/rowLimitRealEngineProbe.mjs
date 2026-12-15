#!/usr/bin/env node
/**
 * rowLimitRealEngineProbe.mjs — 40/41 SINIRI GERÇEK ANALİZ MOTORUYLA + GÖRSEL.
 *
 * Soru (operatör): 40 ve 41 tespit sınırı SENTETİK analizle değil, uygulamanın
 * KENDİ motoruyla da aynı mı? 40 satır görsel olarak kaydırma alanına sığıyor
 * mu (kırpılmıyor, üst üste binmiyor, son satıra kaydırarak ulaşılıyor mu)?
 *
 * Yol (üretimin kendisi):
 *   Vite 1420 + Chromium CDP → GERÇEK uygulama sayfası → CANLI 3D
 *   → `__VOTEX_TEST_FEED__` kapısındaki `__votexTestFeedPoints` ile ölçüm
 *     noktaları panelin GERÇEK okuma seam'ine (`panel.readPoints`) verilir
 *   → uygulama turu (`tickLivePanel` → `runLiveTurn` → `drawSurface`) hücreleri
 *     kurar
 *   → `#btn-live-analyze` düğmesine GERÇEK fare tıklaması → `runLiveAnalysis`
 *     → `analyzeLiveCells` (HİBRİT motoru) → `rebuildLiveRows`
 *   → 40 ve 41 tespit için satır sayısı, gizli sayısı, çubuk/düğme metni
 *   → ekran görüntüsü + kaydırma alanı ölçümü (liste, kart, panel)
 *
 * Ölçüm köprüsü (1422) KULLANILMAZ. Girdi noktaları sentetiktir; tespit,
 * satır, sınır, seçim ve yerleşim ÜRETİM kodudur.
 *
 * Kullanım: `node scripts/rowLimitRealEngineProbe.mjs`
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
const CDP_PORT = 9353;
const REPORT_PATH = join(process.cwd(), "reports", "canli-bina", "satir-siniri-gercek-motor.md");
const SHOT_DIR = join(process.cwd(), "reports", "canli-bina");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Sayfadaki ölçüm: satırlar, çubuk, kart, liste ve kaydırma kabı. */
const READ_UI = `(() => {
  const rectOf = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10,
      width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10,
      hidden: el.hidden === true, display: cs.display,
      visible: r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden",
    };
  };
  const list = document.getElementById("live-structure-list");
  const fold = document.getElementById("live-detections-fold");
  const bar = document.getElementById("live-row-limit-bar");
  const button = document.getElementById("btn-live-show-all");
  const rows = list ? [...list.children] : [];
  const diag = typeof globalThis.__votexSurfaceDiag === "function" ? globalThis.__votexSurfaceDiag() : null;
  // KAYDIRMA KABI: kartın en yakın dikey kaydırılan atası (yoksa sayfa).
  let host = fold?.parentElement || null;
  while (host && host !== document.body) {
    const cs = getComputedStyle(host);
    if (/auto|scroll/.test(cs.overflowY)) break;
    host = host.parentElement;
  }
  const hostBox = host && host !== document.body ? host : null;
  const hostRect = hostBox ? hostBox.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  return {
    module: String(document.body?.dataset?.module || ""),
    diag: diag ? { rows: diag.rows, hidden: diag.hidden, total: diag.total, selected: diag.selected, detections: diag.detections, pass: diag.trackerPass } : null,
    sub: String(document.getElementById("live-detections-sub")?.textContent || "").trim(),
    bar: rectOf(bar),
    button: button ? { ...rectOf(button), text: String(button.textContent || "").trim() } : null,
    fold: fold ? { ...rectOf(fold), clientW: fold.clientWidth, scrollW: fold.scrollWidth, clientH: fold.clientHeight, scrollH: fold.scrollHeight } : null,
    list: list ? {
      ...rectOf(list), clientW: list.clientWidth, scrollW: list.scrollWidth,
      clientH: list.clientHeight, scrollH: list.scrollHeight,
      overflowY: getComputedStyle(list).overflowY, count: rows.length,
    } : null,
    host: hostBox ? {
      id: hostBox.id || "", clientH: hostBox.clientHeight, scrollH: hostBox.scrollHeight,
      clientW: hostBox.clientWidth, scrollW: hostBox.scrollWidth, scrollTop: hostBox.scrollTop,
      x: Math.round(hostRect.x), width: Math.round(hostRect.width),
      top: Math.round(hostRect.top), bottom: Math.round(hostRect.bottom),
      overflowY: getComputedStyle(hostBox).overflowY,
    } : { id: "(sayfa)", clientH: window.innerHeight, scrollH: document.documentElement.scrollHeight, scrollTop: window.scrollY, x: 0, width: window.innerWidth, top: 0, bottom: window.innerHeight, overflowY: "sayfa" },
    viewport: { w: window.innerWidth, h: window.innerHeight },
    rowOverflowX: rows.map((li) => li.scrollWidth - li.clientWidth),
    rowBoxes: rows.map((li) => { const r = li.getBoundingClientRect(); return { top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10, height: Math.round(r.height * 10) / 10 }; }),
    active: rows.filter((li) => li.classList.contains("active")).map((li) => ({
      text: String(li.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 140),
      bg: getComputedStyle(li).backgroundColor,
    })),
    rows: rows.map((li) => String(li.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 90)),
  };
})()`;

/**
 * 3 hücrelik YATAY düşük şeritler: yama arası 2 hücre boşluk, her yama
 * 1 tespit (ölçülen oran 1:1). 3×3 yamada bir yama 3 tespit doğuruyordu ve
 * 40/41 tutturulamıyordu. Izgara 9 sütun × 5 satır; en çok 45 yama.
 */
function patchPoints(n) {
  const PITCH = 5;
  const cols = 9;
  const out = [];
  const count = Math.max(1, Math.min(45, Math.floor(n)));
  const width = cols * PITCH;
  const rows = Math.ceil(count / cols);
  for (let gx = 0; gx < width; gx += 1) {
    for (let gy = 0; gy < rows * PITCH; gy += 1) {
      const col = Math.floor(gx / PITCH);
      const row = Math.floor(gy / PITCH);
      const index = row * cols + col;
      const inPatch = index < count
        && gx % PITCH >= 1 && gx % PITCH <= 3
        && gy % PITCH === 1;
      const base = 400 + ((gx * 37 + gy * 53) % 200);
      out.push({ x: gx * 0.5, y: gy * 0.5, magnetic: inPatch ? 40 : base });
    }
  }
  return out;
}

async function clickCenter(client, selector) {
  // YUMUŞAK KAYDIRMA: kart `scroll-behavior: smooth` ile kayar; kutu anında
  // yerine oturmaz. `scrollIntoView` sonrası ölçülen kutu ESKİ yer olabilir —
  // bu yüzden vuruş alanı birkaç denemede yeniden ölçülür.
  let center = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await evaluate(client, `document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({ block: "center", inline: "nearest" })`, 10_000);
    await wait(attempt === 0 ? 450 : 300);
    center = await evaluate(client, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    const owns = (node) => node === el || el.contains(node);
    const desc = (node) => node ? (node.id ? '#' + node.id : node.tagName) : 'yok';
    const points = [
      [r.x + r.width / 2, r.y + r.height / 2],
      [r.x + 6, r.y + r.height / 2],
      [r.x + r.width - 6, r.y + r.height / 2],
      [r.x + r.width / 2, r.y + 3],
      [r.x + r.width / 2, r.y + r.height - 3],
    ];
    for (const [x, y] of points) {
      const top = document.elementFromPoint(x, y);
      if (owns(top)) return { x, y, text: String(el.textContent || '').trim(), hit: desc(top) };
    }
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, text: String(el.textContent || '').trim(), hit: desc(top), blocked: true };
  })()`, 10_000);
    if (center && !center.blocked) break;
  }
  if (!center) throw new Error(`tıklanacak düğüm yok: ${selector}`);
  if (center.blocked) console.log(`⚠ tıklama noktası örtülü: ${selector} · üstte ${center.hit}`);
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
      `--user-data-dir=${join(tmpdir(), `votex-rowlimit-engine-${process.pid}`)}`,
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

    const read = () => evaluate(client, READ_UI, 20_000).catch(() => null);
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

    /** Gerçek motor turu: noktaları ver → çizim turu → 🔎 GERÇEK tıklama. */
    const enginePass = async (n) => {
      const before = (await read())?.diag?.pass ?? 0;
      const fed = await evaluate(client, `globalThis.__votexTestFeedPoints(${JSON.stringify(patchPoints(n))})`, 20_000);
      if (!fed) throw new Error("nokta beslemesi kurulamadı");
      // Uygulama turu hücreleri kursun (tick 250 ms'de bir).
      await wait(800);
      await clickCenter(client, "#btn-live-analyze");
      return until((ui) => (ui.diag?.pass ?? 0) > before && ui.diag?.total != null, 20_000);
    };

    /** Hedef SATIR sayısına motorla yaklaş (girdi sayısı, motor eşiği değil). */
    const reach = async (target) => {
      let n = target;
      let ui = null;
      for (let i = 0; i < 12; i += 1) {
        ui = await enginePass(n);
        const found = ui?.diag?.total ?? 0;
        if (found === target) return { ui, n };
        n = Math.max(1, Math.min(45, n + (target - found)));
      }
      return { ui, n };
    };

    // ── 1) 40 tespit — gerçek motor, tam sınır ───────────────────────────
    const at40 = await reach(40);
    console.log(`40 hedefi: ${at40.n} yama → ${at40.ui?.diag?.detections} tespit · ${at40.ui?.diag?.total} satır · gizli ${at40.ui?.diag?.hidden}`);
    const forty = await until((ui) => (ui.diag?.rows ?? -1) === 40 && ui.list?.count === 40, 20_000);
    await scrollListTop(client);
    const shot40 = await shot(client, "gercek-motor-40");
    const screen40 = await shotViewport(client, "gercek-motor-40-ekran");
    // 40 satırın sonuna kaydır: son satır panelin görünür alanında TAM mı?
    // GERÇEK KAYDIRMA: panelin üstüne fareyle gel, TEKERLEKLE en alta in
    // (kullanıcının yaptığı iş) — programatik `scrollTop` değil.
    await wheelToBottom(client);
    await wait(600);
    const fortyBottom = await read();
    const shot40Bottom = await shotViewport(client, "gercek-motor-40-son-ekran");

    // ── 2) 41 tespit — sınırın bir üstü ──────────────────────────────────
    const at41 = await reach(41);
    console.log(`41 hedefi: ${at41.n} yama → ${at41.ui?.diag?.detections} tespit · ${at41.ui?.diag?.total} satır · gizli ${at41.ui?.diag?.hidden}`);
    const fortyOne = await until((ui) => (ui.diag?.rows ?? -1) === 40 && (ui.diag?.hidden ?? -1) === 1, 20_000);
    console.log(`41 durumu: çubuk hidden=${fortyOne?.bar?.hidden} görünür=${fortyOne?.bar?.visible} · düğme "${fortyOne?.button?.text}" · alt "${fortyOne?.sub}"`);
    await scrollListTop(client);
    const shot41 = await shot(client, "gercek-motor-41");
    const screen41 = await shotViewport(client, "gercek-motor-41-ekran");

    // ── 3) "Tümünü göster" GERÇEK tıklama → 41 satır ─────────────────────
    const clickAll = await clickCenter(client, "#btn-live-show-all");
    let all = await until((ui) => (ui.diag?.rows ?? -1) === 41 && ui.list?.count === 41, 8_000);
    if (all?.list?.count !== 41) {
      console.log(`↻ düğme tıklaması listeyi açmadı (${all?.list?.count} satır) — yeniden tıklanıyor`);
      await clickCenter(client, "#btn-live-show-all");
      all = await until((ui) => (ui.diag?.rows ?? -1) === 41 && ui.list?.count === 41, 10_000);
    }
    console.log(`tümü: "${clickAll.text}" (vuruş ${clickAll.hit}) → ${all?.list?.count} satır · gizli ${all?.diag?.hidden} · düğme "${all?.button?.text}"`);
    const shotAll = await shot(client, "gercek-motor-41-tumu");
    const screenAll = await shotViewport(client, "gercek-motor-41-tumu-ekran");

    // 41. satırı GERÇEK fareyle seç (tümü açıkken).
    await clickCenter(client, "#live-structure-list li:nth-child(41)");
    const picked = await until((ui) => (ui.active?.length || 0) === 1, 15_000);
    const shotPicked = await shot(client, "gercek-motor-41-secili");

    const checks = [];
    const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });

    // Gerçek motor: 40 / 41
    check("40 hedefi GERÇEK motorda tam 40 tespit/40 satır", at40.ui?.diag?.detections === 40 && at40.ui?.diag?.total === 40, `${at40.ui?.diag?.detections} tespit · ${at40.ui?.diag?.total} satır · ${at40.n} yama`);
    check("40 tespit → TAM 40 satır, gizli 0", forty?.diag?.rows === 40 && forty?.diag?.hidden === 0 && forty?.list?.count === 40, JSON.stringify(forty?.diag));
    check("40 tespitte çubuk gizli (display none)", forty?.bar?.hidden === true && forty?.bar?.display === "none" && forty?.bar?.visible === false, JSON.stringify(forty?.bar));
    check("40 tespitte alt bilgi 'gizli' demez", !String(forty?.sub || "").includes("gizli"), forty?.sub);
    check("41 hedefi GERÇEK motorda tam 41 tespit", at41.ui?.diag?.detections === 41 && at41.ui?.diag?.total === 41, `${at41.ui?.diag?.detections} tespit · ${at41.ui?.diag?.total} satır · ${at41.n} yama`);
    check("41 tespit → 40 satır, gizli 1", fortyOne?.diag?.rows === 40 && fortyOne?.diag?.hidden === 1 && fortyOne?.list?.count === 40, JSON.stringify(fortyOne?.diag));
    check("41'de çubuk GÖRÜNÜR ve düğme 1 gizli yazar", fortyOne?.bar?.visible === true && fortyOne?.button?.text === "Tümünü göster (1 gizli)", `${JSON.stringify(fortyOne?.bar)} · "${fortyOne?.button?.text}"`);
    check("41'de alt bilgi 41'in 1'i der", String(fortyOne?.sub || "").includes("41 satır · 41 tespit") && String(fortyOne?.sub || "").includes("1 satır gizli") && String(fortyOne?.sub || "").includes("41 satırın 1'i"), fortyOne?.sub);
    check("41. satır sınırlıyken DOM'da YOK", (fortyOne?.list?.count ?? 0) === 40
      && fortyOne?.rows?.[39] !== all?.rows?.[40]
      && (all?.rows || []).length === 41, `${fortyOne?.list?.count} satır · tümü ${all?.list?.count}`);

    // Tümünü göster + seçim
    check("düğme 41 satırın hepsini DOM'a koydu", all?.list?.count === 41 && all?.diag?.hidden === 0, `${all?.list?.count} satır · gizli ${all?.diag?.hidden}`);
    check("düğme 'İlk 40 satırı göster' oldu", all?.button?.text === "İlk 40 satırı göster", all?.button?.text);
    check("41. satıra gerçek tıklama SEÇTİ", (picked?.active?.length || 0) === 1, JSON.stringify(picked?.diag?.selected));
    check("seçim indeksi 40 ve yeşil gösterge", picked?.diag?.selected?.[0] === 40 && /rgba?\(62, 220, 140/.test(String(picked?.active?.[0]?.bg)), `${JSON.stringify(picked?.diag?.selected)} · ${picked?.active?.[0]?.bg}`);

    // GÖRSEL YERLEŞİM — 40 satır kaydırma alanına sığıyor mu?
    check("40 satırın hepsi listeye sığıyor (liste iç kırpma yok)", forty?.list?.scrollH <= forty?.list?.clientH + 1, `${forty?.list?.clientH}/${forty?.list?.scrollH}`);
    check("40 satır yatay kırpılmıyor", (forty?.rowOverflowX || []).every((px) => px <= 1) && (forty?.list?.scrollW || 0) <= (forty?.list?.clientW || 0) + 1, `${forty?.list?.clientW}/${forty?.list?.scrollW} · satır ${(forty?.rowOverflowX || []).join(",")}`);
    check("liste KARTIN İÇİNDE ve çubuk gizli", inside(forty?.list, forty?.fold) && forty?.bar?.visible === false, `${JSON.stringify(forty?.fold)}`);
    check("kart panelin GENİŞLİĞİNE sığıyor (yatay kırpma yok)",
      (forty?.fold?.x || 0) >= (forty?.host?.x || 0) - 1
        && (forty?.fold?.x || 0) + (forty?.fold?.width || 0) <= (forty?.host?.x || 0) + (forty?.host?.width || 0) + 1,
      `kart x=${forty?.fold?.x} w=${forty?.fold?.width} · panel x=${forty?.host?.x} w=${forty?.host?.width}`);
    check("kart panelin KAYDIRMA içeriğinde (yükseklik kaydırılıyor)",
      (forty?.host?.scrollH || 0) >= (forty?.fold?.height || 0) && (forty?.fold?.height || 0) > (forty?.host?.clientH || 0),
      `kart h=${forty?.fold?.height} · kap ${forty?.host?.clientH}/${forty?.host?.scrollH}`);
    check("uzun liste panelde KAYDIRIYOR (tüm satırlara ulaşılır)", (forty?.host?.scrollH || 0) > (forty?.host?.clientH || 0) && /auto|scroll|sayfa/.test(String(forty?.host?.overflowY || "")), `${forty?.host?.clientH}/${forty?.host?.scrollH} · ${forty?.host?.overflowY}`);
    const lastBox = fortyBottom?.rowBoxes?.[39];
    check("kaydırma gerçekten yapıldı (scrollTop > 0)", (fortyBottom?.host?.scrollTop || 0) > 0, `scrollTop ${fortyBottom?.host?.scrollTop} · kap ${fortyBottom?.host?.clientH}/${fortyBottom?.host?.scrollH}`);
    check("son satır kaydırınca panelin görünür alanında TAM görünür",
      !!lastBox && lastBox.height > 0 && lastBox.top >= (fortyBottom?.host?.top ?? 0) - 1 && lastBox.bottom <= (fortyBottom?.host?.bottom ?? 0) + 1,
      `satır ${JSON.stringify(lastBox)} · kap ${JSON.stringify(fortyBottom?.host)}`);
    check("40 satırda hiçbir satır yükseklik 0 değil", (forty?.rowBoxes || []).every((b) => b.height > 0), JSON.stringify(forty?.rowBoxes?.[0]));
    check("satırlar üst üste binmiyor (her satır öncekinin altında)",
      (forty?.rowBoxes || []).every((b, i, arr) => i === 0 || b.top >= arr[i - 1].bottom - 0.5),
      `${forty?.rowBoxes?.[0]?.top}…${forty?.rowBoxes?.[39]?.bottom}`);
    check("çubuk son satırdan SONRA (üst üste binmiyor)", (fortyOne?.bar?.y || 0) >= (fortyOne?.list?.y || 0) + (fortyOne?.list?.height || 0) - 1, `çubuk y=${fortyOne?.bar?.y} · liste alt=${(fortyOne?.list?.y || 0) + (fortyOne?.list?.height || 0)}`);
    check("sayfada yakalanan hata yok", errors.length === 0, errors.slice(0, 3).join(" · "));

    const failed = checks.filter((c) => !c.ok);
    for (const c of checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);

    const REL = (p) => (p ? String(p).replace(/\\/g, "/").replace(`${String(process.cwd()).replace(/\\/g, "/")}/`, "") : "—");
    mkdirSync(dirname(REPORT_PATH), { recursive: true });
    writeFileSync(REPORT_PATH, [
      "# 40/41 satır sınırı — GERÇEK analiz motoru + görsel yerleşim",
      "",
      `Koşum: \`node scripts/rowLimitRealEngineProbe.mjs\` · ${new Date().toISOString()}`,
      `Ortam: ${DEV_URL} Vite dev + Chromium (CDP · headless · yazılım çizim) · 1500×1000`,
      "Yol: GERÇEK uygulama sayfası → CANLI 3D → `__votexTestFeedPoints` (panelin gerçek `readPoints` seam'i) → uygulama turu `drawSurface` → `#btn-live-analyze` GERÇEK fare tıklaması → `analyzeLiveCells` (HİBRİT motoru) → `rebuildLiveRows`",
      "",
      "## Gözlemlenen kanıt",
      "",
      "| adım | yama | tespit | satır | gizli | düğme | çubuk görünür |",
      "|---|---:|---:|---:|---:|---|---|",
      `| 40 hedefi | ${at40.n} | ${at40.ui?.diag?.detections ?? "?"} | ${forty?.list?.count ?? "?"} | ${forty?.diag?.hidden ?? "?"} | ${forty?.button?.text ?? "—"} | ${forty?.bar?.visible} |`,
      `| 41 hedefi | ${at41.n} | ${at41.ui?.diag?.detections ?? "?"} | ${fortyOne?.list?.count ?? "?"} | ${fortyOne?.diag?.hidden ?? "?"} | ${fortyOne?.button?.text ?? "—"} | ${fortyOne?.bar?.visible} |`,
      `| tümünü göster | ${at41.n} | ${all?.diag?.total ?? "?"} | ${all?.list?.count ?? "?"} | ${all?.diag?.hidden ?? "?"} | ${all?.button?.text ?? "—"} | ${all?.bar?.visible} |`,
      "",
      `- 40 alt bilgi: \`${forty?.sub ?? ""}\``,
      `- 41 alt bilgi: \`${fortyOne?.sub ?? ""}\``,
      `- 41. satıra gerçek tıklama: seçim \`${JSON.stringify(picked?.diag?.selected)}\` · metin \`${picked?.active?.[0]?.text ?? "—"}\``,
      "",
      "## Görsel yerleşim (px)",
      "",
      "| ölçüm | 40 tespit (üst) | 40 tespit (sona kaydırılmış) | 41 tespit | tümü (41 satır) |",
      "|---|---|---|---|---|",
      `| panel/kap clientH | ${forty?.host?.clientH} | ${fortyBottom?.host?.clientH} | ${fortyOne?.host?.clientH} | ${all?.host?.clientH} |`,
      `| panel/kap scrollH | ${forty?.host?.scrollH} | ${fortyBottom?.host?.scrollH} | ${fortyOne?.host?.scrollH} | ${all?.host?.scrollH} |`,
      `| panel scrollTop | ${forty?.host?.scrollTop} | ${fortyBottom?.host?.scrollTop} | ${fortyOne?.host?.scrollTop} | ${all?.host?.scrollTop} |`,
      `| liste client/scroll (dikey) | ${forty?.list?.clientH}/${forty?.list?.scrollH} | ${fortyBottom?.list?.clientH}/${fortyBottom?.list?.scrollH} | ${fortyOne?.list?.clientH}/${fortyOne?.list?.scrollH} | ${all?.list?.clientH}/${all?.list?.scrollH} |`,
      `| liste client/scroll (yatay) | ${forty?.list?.clientW}/${forty?.list?.scrollW} | ${fortyBottom?.list?.clientW}/${fortyBottom?.list?.scrollW} | ${fortyOne?.list?.clientW}/${fortyOne?.list?.scrollW} | ${all?.list?.clientW}/${all?.list?.scrollW} |`,
      `| kart y | ${forty?.fold?.y} · h ${forty?.fold?.height} | ${fortyBottom?.fold?.y} · h ${fortyBottom?.fold?.height} | ${fortyOne?.fold?.y} · h ${fortyOne?.fold?.height} | ${all?.fold?.y} · h ${all?.fold?.height} |`,
      `| çubuk | hidden ${forty?.bar?.hidden} | — | ${fortyOne?.bar?.width}×${fortyOne?.bar?.height} | ${all?.bar?.width}×${all?.bar?.height} |`,
      `| son satır kutusu | ${JSON.stringify(forty?.rowBoxes?.[39])} | ${JSON.stringify(lastBox)} | ${JSON.stringify(fortyOne?.rowBoxes?.[39])} | ${JSON.stringify(all?.rowBoxes?.[40])} |`,
      "",
      `- 40 satır TEK EKRANA SIĞMIYOR (satır başına ~42 px, kart ${forty?.fold?.height} px, panel görünür alanı ${forty?.host?.clientH} px). Liste İÇİNDE kırpma yok (liste ${forty?.list?.clientH}/${forty?.list?.scrollH}); tüm 40 satıra panel kaydırmasıyla ulaşılıyor ve son satır kaydırınca panelin görünür alanında TAM görünüyor.`,
      "",
      "## Kontroller",
      "",
      ...checks.map((c) => `- ${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`),
      "",
      "## Ekran",
      "",
      `- 40 satır — kart: \`${REL(shot40)}\` · ekran: \`${REL(screen40)}\``,
      `- 40 satır — sona kaydırılmış ekran: \`${REL(shot40Bottom)}\``,
      `- 41 tespit (çubuk görünür) — kart: \`${REL(shot41)}\` · ekran: \`${REL(screen41)}\``,
      `- Tümünü göster (41 satır) — kart: \`${REL(shotAll)}\` · ekran: \`${REL(screenAll)}\``,
      `- 41. satır seçili: \`${REL(shotPicked)}\``,
      "",
      "## Sınırlar",
      "",
      "- Girdi SENTETİKTİR: ölçüm noktaları `__votexTestFeedPoints` (üretimde kapalı) ile verilir. Tespit, satır, sınır, seçim ve yerleşim ÜRETİM kodudur (`analyzeLiveCells` · `rebuildLiveRows` · `renderAnalysis`).",
      "- Ölçüm sentetik analiz nesnesi KULLANMAZ: her tur motorun kendisi koşar (🔎 düğmesi gerçek fareyle tıklanır).",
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
    console.error(`❌ gerçek motor ölçümü çalıştırılamadı: ${error?.message || error}`);
    if (errors.length) console.error(`   sayfa hatası: ${errors.slice(0, 3).join(" · ")}`);
    clearTimeout(watchdog);
    shutdown();
    process.exit(2);
  }
}

function inside(inner, outer) {
  if (!inner || !outer || inner.visible === false) return false;
  return inner.x >= outer.x - 1
    && inner.y >= outer.y - 1
    && inner.x + inner.width <= outer.x + outer.width + 1
    && inner.y + inner.height <= outer.y + outer.height + 1;
}

async function wheelToBottom(client) {
  const box = await evaluate(client, `(() => {
    const el = document.getElementById("panel-intel");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`, 10_000);
  if (!box) return;
  await client.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y });
  for (let i = 0; i < 14; i += 1) {
    await client.send("Input.dispatchMouseEvent", {
      type: "mouseWheel", x: box.x, y: box.y, deltaX: 0, deltaY: 400, button: "none",
    });
    await wait(120);
  }
}

async function scrollListTop(client) {
  await evaluate(client, `(() => {
    const el = document.getElementById("live-detections-fold");
    el?.scrollIntoView({ block: "start" });
    const host = (() => { let p = el?.parentElement; while (p && p !== document.body) { const cs = getComputedStyle(p); if (/auto|scroll/.test(cs.overflowY)) return p; p = p.parentElement; } return null; })();
    if (host) host.scrollTop = 0;
    return true;
  })()`, 10_000);
  await wait(400);
}

async function shotViewport(client, name) {
  const out = await client.send("Page.captureScreenshot", { format: "png" }).catch(() => null);
  if (!out?.data) return null;
  mkdirSync(SHOT_DIR, { recursive: true });
  const path = join(SHOT_DIR, `${name}.png`);
  writeFileSync(path, Buffer.from(out.data, "base64"));
  return path;
}

async function shot(client, name) {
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
  "reports/canli-bina/satir-siniri-gercek-motor.md",
];
