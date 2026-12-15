#!/usr/bin/env node
/**
 * shotModesLiveProbe.mjs — ÇEKİM KİPLERİNİ ÇALIŞAN ARAYÜZDE UÇTAN UCA SÜRER.
 *
 * Soru (operatör): sabit · hareketli · hedef çekim kipleri gerçek sayfada
 * gerçekten çalışıyor mu? Hareketli kipte alan ölçülen izin en uzak noktasını
 * kapsıyor mu, sabit kipte girilen en/boy'da kalıyor mu, hedef kipte kilitli
 * hedef + cihaz izi birlikte kapsanıp kilitsiz durumda "hedef kilidi yok"
 * yazıyor mu?
 *
 * Yol (üretimin kendisi):
 *   Vite 1420 + Chromium CDP → sayfa başında `__VOTEX_TEST_FEED__ = true`
 *   → CANLI 3D sekmesi
 *   → `__votexFeedDeviceRow` ile 12 kanallı CSV satırları (ivme #1–#3,
 *     manyetometre #7–#9) → panelin KENDİ satır hattı → `magneticTracker`
 *   → `#live-shot-mode-note` + `__votexSurfaceDiag().frame` okunur
 *   → kip düğmelerine GERÇEK DOM tıklaması, alan kutularına `change`
 *   → hedef: `__votexTestSetAnalysis` (panel GERÇEK `rebuildLiveRows`) + satır
 *     tıklaması → kilit → not + çerçeve.
 *
 * Simülasyon sentetiktir; alan kuralı, iz, kilit ve çizim ÜRETİM kodudur.
 * Üretimde kalıcı test kancası YOK: yalnız var olan `__VOTEX_TEST_FEED__` kapısı.
 *
 * Kullanım: `node scripts/shotModesLiveProbe.mjs`
 * Çıkış: tüm kontroller geçerse 0, kalan varsa 1, ölçüm yapılamadıysa 2.
 */

import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { withSourceData } from "./reportBlocks.mjs";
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
import { updateShotReport } from "./shotModesReport.mjs";
import { sourceFingerprint } from "./sourceFingerprint.mjs";

const DEV_URL = "http://localhost:1420/";
const CDP_PORT = 9361;
const SHOT_DIR = join(process.cwd(), "reports", "tarama");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Geçiş örnekleyicisinin ayarları — hem sayfaya hem rapora AYNI kaynaktan. */
const TRANSITION_SAMPLE = { intervalMs: 6, maxSamples: 800, maxMs: 3000 };

/** Sayfadaki ölçüm: kip düğmeleri, alan kutuları, kip notu, çerçeve satırı, teşhis. */
const READ_UI = `(() => {
  const note = (id) => String(document.getElementById(id)?.textContent || "").trim();
  const diag = typeof globalThis.__votexSurfaceDiag === "function" ? globalThis.__votexSurfaceDiag() : null;
  return {
    module: String(document.body?.dataset?.module || ""),
    shotNote: note("live-shot-mode-note"),
    frameNote: note("live-frame-note"),
    bars: [...document.querySelectorAll("#live-shot-bar button")].map((b) => ({
      id: b.id, pressed: b.getAttribute("aria-pressed"),
    })),
    width: document.getElementById("live-shot-width")?.value ?? null,
    length: document.getElementById("live-shot-length")?.value ?? null,
    diag: diag ? {
      frame: diag.frame,
      source: diag.source,
      rows: diag.rows,
      detections: diag.detections,
      selected: diag.selected,
      // Nokta diliminin imzası: kilit kurulunca/bırakılınca kare YENİ SATIR
      // gelmeden çizilsin diye ölçümde bu iki sayı değişmemeli.
      liveCount: diag.liveCount,
      liveSignature: diag.liveSignature,
      livePoints: diag.livePoints,
      scenePoints: diag.scenePoints,
      sceneSlice: diag.sceneSlice ?? null,
      // 2B haritanın çizim anahtarı (kare en/boy'u 3./4. alan) ve radar
      // diskinin yarıçapı: üç yüzey de AYNI örnekte aynı alana geçmeli.
      planKey: diag.planKey ?? "",
      radarDiskRadiusM: diag.radarDiskRadiusM ?? null,
    } : null,
  };
})()`;

/** 12 kanallı CSV satırı: #1–#3 ivme, #4–#6 anomali (0), #7–#9 pusula, #10–#12 yok. */
function rowLine(accel, mag) {
  return [accel[0], accel[1], accel[2], 0, 0, 0, mag[0], mag[1], mag[2], 0, 0, 0]
    .map((v) => String(v))
    .join(",");
}

/**
 * Yürüyüş satırları: her adım iki tepe satırı (1150 → 1130) ve 8 taban satırı.
 * Baş vektörü `headingDeg` yönünde sabit manyetometre üçlüsüdür; adım algısı
 * `magneticPosition` modülünün kendi eşiğinden (|a| tabanı + 35) geçer.
 */
function walkText({ steps = 16, headingDeg = 66, warmup = 40, tail = 20 } = {}) {
  // Düz cihazda okunan baş = 90° − φ (φ = manyetometre vektörünün açısı).
  // ÖLÇÜLDÜ: φ=-24° → 114°, φ=-72° → 162°. İstenen yürüyüş başı için ters
  // çözüm; eğim/eksen kuralı `heading.js`te kalır, burada kopyası yok.
  const rad = ((90 - headingDeg) * Math.PI) / 180;
  const mag = [
    Number((250 * Math.cos(rad)).toFixed(2)),
    Number((250 * Math.sin(rad)).toFixed(2)),
    0,
  ];
  const base = [0, 0, 1050];
  const lines = [];
  const push = (accel) => lines.push(rowLine(accel, mag));
  for (let i = 0; i < warmup; i += 1) push(base);
  for (let s = 0; s < steps; s += 1) {
    for (let i = 0; i < 8; i += 1) push(base);
    push([0, 0, 1150]);
    push([0, 0, 1130]);
  }
  for (let i = 0; i < tail; i += 1) push(base);
  return { text: `${lines.join("\n")}\n`, steps, headingDeg, rows: lines.length };
}

/**
 * ÇİZİLEN DİLİMİN SENTETİK İÇERİĞİ (metre): sonda kendi ürettiği konumları
 * panelin nokta musluğundan (`__votexTestFeedPoints`) geçirir — cihaz satırı
 * beklenmez, kare/not yolu üretimdeki aynı yerlerden koşar. `steps` arttıkça
 * dilim büyür; aynı çağrı aynı içeriği verir (karşılaştırma birebir).
 */
function slicePoints({ steps = 24, headingDeg = 66, stepM = 0.65 } = {}) {
  const rad = (headingDeg * Math.PI) / 180;
  const dx = Math.sin(rad) * stepM;
  const dy = Math.cos(rad) * stepM;
  const list = [];
  for (let s = 1; s <= steps; s += 1) {
    for (let k = 0; k < 3; k += 1) {
      list.push({
        x: Number((s * dx + k * 0.05).toFixed(3)),
        y: Number((s * dy).toFixed(3)),
        magnetic: 200 + ((s + k) % 7) * 12,
      });
    }
  }
  return list;
}

/** 2B haritanın anahtarından çizilen kare (en/boy) — yoksa `null`. */
function planFrameOf(ui) {
  const parts = String(ui?.diag?.planKey || "").split("|");
  const widthM = Number(parts[2]);
  const lengthM = Number(parts[3]);
  return Number.isFinite(widthM) && Number.isFinite(lengthM) ? { widthM, lengthM } : null;
}

/** Radar diskinin beklenen yarıçapı — üretim kuralıyla AYNI (`radarDiskRadiusM`). */
function radarRadiusFor(frame) {
  const w = Number(frame?.widthM);
  const l = Number(frame?.lengthM);
  if (!Number.isFinite(w) || !Number.isFinite(l) || w <= 0 || l <= 0) return null;
  return Math.max(3, Math.min(w / 2, l / 2));
}

/**
 * GEÇİŞ ÖRNEKLEYİCİ (sayfada): her `requestAnimationFrame`da üç yüzeyi okur.
 *
 * Kare sınırında örnek almak "arada karışık kare kaldı mı" sorusunu YAKALAMAZ:
 * 100 ms yoklama geçişin tamamını atlayabilir. Burada kare kare okunur; üç
 * yüzeyin (3B kare · 2B harita anahtarı · radar diski) ETİKETİ aynı anda
 * karşılaştırılır. Ölçüm salt okur; çizim yoluna dokunmaz.
 */
const START_TRANSITION_SAMPLE = `(() => {
  const samples = [];
  let running = true;
  const startedAt = performance.now();
  const read = () => {
    const d = globalThis.__votexSurfaceDiag?.();
    const parts = String(d?.planKey || "").split("|");
    return {
      t: Math.round((performance.now() - startedAt) * 10) / 10,
      frameW: Number(d?.frame?.widthM), frameL: Number(d?.frame?.lengthM),
      planW: Number(parts[2]), planL: Number(parts[3]),
      radiusM: Number(d?.radarDiskRadiusM),
    };
  };
  // KARE kancası tek başına yetmez: başsız Chromium'da rAF seyrek çalıştı
  // (ölçüldü: geçişte 1–2 örnek). 6 ms'lik KISA ARALIK görevler ARASINDA da
  // örnek alır, yani yüzeyler ayrı görevlerde yazılıyorsa arada yakalanır.
  const tick = () => {
    if (!running || performance.now() - startedAt > ${TRANSITION_SAMPLE.maxMs}) return;
    samples.push(read());
    if (samples.length < ${TRANSITION_SAMPLE.maxSamples / 2}) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  const timer = setInterval(() => {
    if (!running || performance.now() - startedAt > ${TRANSITION_SAMPLE.maxMs}
      || samples.length >= ${TRANSITION_SAMPLE.maxSamples}) return;
    samples.push(read());
  }, ${TRANSITION_SAMPLE.intervalMs});
  globalThis.__votexStopTransitionSample = () => {
    running = false;
    clearInterval(timer);
    return samples;
  };
  return true;
})()`;

/** Sayfadaki örnekleyiciyi durdur ve kareleri al. */
async function stopTransitionSample(client) {
  const list = await evaluate(client, `(() => {
    const list = globalThis.__votexStopTransitionSample?.() || [];
    delete globalThis.__votexStopTransitionSample;
    return list;
  })()`, 20_000).catch(() => null);
  return Array.isArray(list) ? list : [];
}

/**
 * Geçiş karelerini sınıflandır: her karede üç yüzey A (önce) mi B (sonra) mi?
 * Karışık kare = yüzeylerden biri A'da, başka biri B'de (ya da üçüncü bir
 * değerde). Radar yarıçapı iki alanda da aynıysa (en az 3 m tavanı) ayrım
 * yapılamaz ve o yüzey karşılaştırmaya girmez.
 */
function transitionReport(samples, beforeFrame, afterFrame) {
  const a = { w: Number(beforeFrame?.widthM), l: Number(beforeFrame?.lengthM), r: radarRadiusFor(beforeFrame) };
  const b = { w: Number(afterFrame?.widthM), l: Number(afterFrame?.lengthM), r: radarRadiusFor(afterFrame) };
  const near = (x, y) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) < 0.01;
  const dims = (w, l) => (near(w, a.w) && near(l, a.l) ? "A" : (near(w, b.w) && near(l, b.l) ? "B" : "?"));
  const radiusSame = a.r !== null && b.r !== null && Math.abs(a.r - b.r) < 1e-9;
  const radius = (r) => (radiusSame ? "=" : (near(r, a.r) ? "A" : (near(r, b.r) ? "B" : "?")));
  const rows = (Array.isArray(samples) ? samples : []).map((s) => ({
    t: s.t,
    f: dims(s.frameW, s.frameL),
    p: dims(s.planW, s.planL),
    r: radius(s.radiusM),
  }));
  const mixed = rows.filter((row) => row.f !== row.p || (row.r !== "=" && row.r !== row.f));
  const other = rows.filter((row) => row.f === "?" || row.p === "?" || row.r === "?");
  const labels = { A: `${a.w}×${a.l}`, B: `${b.w}×${b.l}`, radii: { A: a.r, B: b.r, same: radiusSame } };
  const allA = rows.filter((row) => row.f === "A" && row.p === "A" && (row.r === "=" || row.r === "A")).length;
  const allB = rows.filter((row) => row.f === "B" && row.p === "B" && (row.r === "=" || row.r === "B")).length;
  return {
    samples: rows.length,
    before: allA,
    after: allB,
    mixed: mixed.length,
    other: other.length,
    radii: labels.radii,
    frames: { A: labels.A, B: labels.B },
    examples: mixed.slice(0, 3),
    otherExamples: other.slice(0, 3),
  };
}

/** İki dilim aynı mı (sayı + ilk/son nokta) — kare tazeleme kanıtı. */
function sameSlice(a, b) {
  if (!a || !b) return false;
  return a.count === b.count
    && a.first?.x === b.first?.x && a.first?.y === b.first?.y
    && a.last?.x === b.last?.x && a.last?.y === b.last?.y;
}

/** Hedef tespiti: panelin GERÇEK satır yolundan geçen tek `metal` bulgu. */
const TARGET_FEED = `(() => {
  const analysis = {
    detections: [{
      type: "metal", x: 20, y: 0, z: 10,
      widthM: 0.8, lengthM: 0.8, depth: 2.4, depthKnown: true,
      tier: "kesinleşti", confidence: 0.8,
    }],
    bodies: [], frame: { widthM: 30, lengthM: 20 },
    gridRes: 0.5, depthUnit: "m", passes: 2,
  };
  globalThis.__votexTestResetTree?.();
  globalThis.__votexTestSetAnalysis(analysis);
  return globalThis.__votexSurfaceDiag();
})()`;

const EMPTY_FEED = `(() => {
  globalThis.__votexTestSetAnalysis({
    detections: [], bodies: [], frame: { widthM: 30, lengthM: 20 },
    gridRes: 0.5, depthUnit: "m", passes: 2,
  });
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

/** Kip şeridi + durum cümlesi YAKIN ÇEKİM: 0,62 rem yazı tam sayfada küçük kalır. */
async function shotNote(client, name) {
  await evaluate(client, `document.getElementById("live-shot-bar")?.scrollIntoView({ block: "start" }); true`, 10_000);
  await wait(250);
  const box = await evaluate(client, `(() => {
    const bar = document.getElementById("live-shot-bar");
    const note = document.getElementById("live-shot-mode-note");
    if (!bar || !note) return null;
    const a = bar.getBoundingClientRect();
    const b = note.getBoundingClientRect();
    return { x: a.x + window.scrollX - 8, y: a.y + window.scrollY - 8, width: Math.max(a.width, b.width) + 16, height: b.y + b.height - a.y + 16 };
  })()`, 10_000);
  if (!box) return null;
  const out = await client.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: Math.max(0, box.x), y: Math.max(0, box.y), width: box.width, height: box.height, scale: 2 },
  }).catch(() => null);
  if (!out?.data) return null;
  mkdirSync(SHOT_DIR, { recursive: true });
  const path = join(SHOT_DIR, `${name}-not.png`);
  writeFileSync(path, Buffer.from(out.data, "base64"));
  return path;
}

/** TEK ÖĞE yakın çekimi (2B harita kartı · 3B sahne) — öğeyi ortala, kırp. */
async function shotElement(client, selector, name, scale = 1) {
  const box = await evaluate(client, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: "center", inline: "nearest" });
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return {
      x: Math.max(0, r.x + window.scrollX - 8),
      y: Math.max(0, r.y + window.scrollY - 8),
      width: r.width + 16,
      height: r.height + 16,
    };
  })()`, 10_000);
  if (!box) return null;
  await wait(350);
  const out = await client.send("Page.captureScreenshot", {
    format: "png",
    clip: { ...box, scale },
  }).catch(() => null);
  if (!out?.data) return null;
  mkdirSync(SHOT_DIR, { recursive: true });
  const path = join(SHOT_DIR, `${name}.png`);
  writeFileSync(path, Buffer.from(out.data, "base64"));
  return path;
}

/** Çekim şeridi + kip notu + sahne görünür olsun: şeridi üste getirip tam sayfa çek. */
async function shot(client, name) {
  await evaluate(client, `(() => {
    document.getElementById("live-shot-bar")?.scrollIntoView({ block: "start", inline: "nearest" });
    return true;
  })()`, 10_000);
  await wait(400);
  const box = await evaluate(client, `(() => ({
    x: window.scrollX, y: window.scrollY,
    width: Math.min(window.innerWidth, 1600),
    height: Math.min(document.documentElement.scrollHeight - window.scrollY, 1080),
  }))()`, 10_000);
  const out = await client.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: box.x, y: box.y, width: box.width, height: box.height, scale: 1 },
  }).catch(() => null);
  if (!out?.data) return null;
  mkdirSync(SHOT_DIR, { recursive: true });
  const path = join(SHOT_DIR, `${name}.png`);
  writeFileSync(path, Buffer.from(out.data, "base64"));
  return path;
}

async function main() {
  const started = { server: null, browser: null };
  const errors = [];
  const checks = [];
  let client = null;
  // KAYNAK PARMAK İZİ ÖLÇÜMDEN ÖNCE alınır: aşağıdaki sayıları üreten ağacın
  // kendisidir. Koşum sonunda yeniden okunur ve AYNI kalmalı; değiştiyse
  // sayılar ile parmak izi tek ağacı anlatmıyor demektir (kapı kırmızı).
  const fingerprint = sourceFingerprint(process.cwd());
  const shutdown = () => {
    try { client?.close(); } catch { /* kapalı */ }
    stopStarted(started);
  };
  const watchdog = setTimeout(() => {
    console.error("❌ ölçüm 9 dakikada bitmedi — durduruldu");
    shutdown();
    process.exit(2);
  }, 9 * 60_000);
  const check = (name, ok, detail) => {
    checks.push({ name, ok: ok === true, detail });
    console.log(`${ok === true ? "✅" : "❌"} ${name}: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
  };

  try {
    if (!(await waitForServer(DEV_URL, 4000))) {
      started.server = spawn("npm", ["run", "dev:vite"], { cwd: process.cwd(), shell: true, stdio: "ignore" });
      if (!(await waitForServer(DEV_URL, 120_000))) throw new Error("Vite dev sunucusu açılamadı");
    }
    const candidates = browserCandidates();
    if (!candidates.length) throw new Error("Chromium bulunamadı — VOTEX_E2E_BROWSER ile yol ver");
    started.browser = spawn(candidates[0], [
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${join(tmpdir(), `votex-shotmodes-${process.pid}`)}`,
      "--headless=new",
      "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--hide-scrollbars",
      "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
      "--window-size=1600,1100",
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
    await client.send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1100, deviceScaleFactor: 1, mobile: false });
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
    const ready = await until(() => true, 30_000);
    check("canlı ekran açıldı ve kip şeridi var", Array.isArray(ready?.bars) && ready.bars.length === 3,
      ready?.bars);

    /** Satır yığınını panelin kendi satır hattına ver (250'lik dilimler). */
    const feed = async (text) => {
      const lines = text.split("\n").filter((line) => line.trim());
      let fed = 0;
      for (let i = 0; i < lines.length; i += 200) {
        const batch = `${lines.slice(i, i + 200).join("\n")}\n`;
        const n = await evaluate(client, `(() => {
          const ready = typeof globalThis.__votexFeedDeviceRow === "function";
          return ready ? globalThis.__votexFeedDeviceRow(${JSON.stringify(batch)}) : -1;
        })()`, 30_000);
        if (n === -1) throw new Error("__votexFeedDeviceRow yok (sınama kapısı kurulmadı)");
        fed += Math.min(200, lines.length - i);
      }
      return fed;
    };

    // ── EL SIKIŞMA: panelin SATIR MUSLUĞU bağlanana kadar bekle ─────────────
    // Panel bağlanmadan beslenen satırlar hiçbir izleyiciye ulaşmaz (ölçüldü:
    // ilk yığın 16 adımın tamamı kayboldu, iz yalnız sonraki yığından doğdu).
    // Kanıt satırı `#live-frame-raw`: ayrıştırıcının çıkardığı son satırı yazar.
    const bindProbe = rowLine([0, 0, 1050], [228.4, 101.7, 0]);
    let bound = false;
    for (let i = 0; i < 40 && !bound; i += 1) {
      await feed(`${bindProbe}\n`);
      await wait(250);
      bound = await evaluate(client, `String(document.getElementById("live-frame-raw")?.textContent || "").includes("1050")`, 10_000).catch(() => false);
    }
    check("panelin satır musluğu bağlandı (son satır ayrıştırıldı)", bound === true, bound);

    // ── 1) HAREKETLİ ÇEKİM: 0 → (≈9,5; ≈4,2) ────────────────────────────────
    await clickCenter(client, "#btn-live-shot-moving");
    await wait(300);
    const walk = walkText({ steps: 16, headingDeg: 66 });
    const fed = await feed(walk.text);
    // Not turun BAŞINDA yazılır, sahne çerçevesi aynı turda çizilir: kadrajın
    // da aynı sayıya varmasını ayrıca bekle (yoksa önceki turun çerçevesi okunur).
    const moving = await until((ui) => /Hareketli çekim · alan ulaşılan/.test(ui.shotNote)
      && Number(ui.diag?.frame?.widthM) >= 9.5 && Number(ui.diag?.frame?.lengthM) >= 4.2, 25_000);
    const movingShot = await shot(client, "cekim-hareketli-iz");
    const movingNoteShot = await shotNote(client, "cekim-hareketli-iz");
    const mFrame = moving?.diag?.frame || null;
    console.log(`beslenen satır: ${fed} · baş ${walk.headingDeg}° · adım ${walk.steps}`);
    console.log(`hareketli not: "${moving?.shotNote}"`);
    console.log(`hareketli çerçeve satırı: "${moving?.frameNote}"`);
    console.log(`hareketli sahne çerçevesi: ${JSON.stringify(mFrame)} (kaynak ${moving?.diag?.source})`);
    check("hareketli: alan ≥ 9 × 4 m (iz (9,5; 4,2))",
      Number(mFrame?.widthM) >= 9 && Number(mFrame?.lengthM) >= 4, mFrame);
    check("hareketli: kip notu izi kaynak gösteriyor",
      /\(cihaz izi\)/.test(moving?.shotNote || ""), moving?.shotNote);

    // ── 2) SABİT ÇEKİM: 12 × 8 girilir; iz daha da büyür ama alan SABİT kalır ─
    await clickCenter(client, "#btn-live-shot-fixed");
    await wait(300);
    const inputs = await evaluate(client, `(() => {
      const w = document.getElementById("live-shot-width");
      const l = document.getElementById("live-shot-length");
      if (!w || !l) return false;
      w.value = "12"; l.value = "8";
      w.dispatchEvent(new Event("change", { bubbles: true }));
      l.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    })()`, 10_000);
    const fixed = await until((ui) => /Sabit çekim · tarama alanı 12 × 8 m/.test(ui.shotNote), 20_000);
    const fixedShot = await shot(client, "cekim-sabit-alan");
    const fixedNoteShot = await shotNote(client, "cekim-sabit-alan");
    const fFrame = fixed?.diag?.frame || null;
    console.log(`sabit kutular yazıldı: ${inputs} · en/boy ${fixed?.width}/${fixed?.length}`);
    console.log(`sabit not: "${fixed?.shotNote}"`);
    console.log(`sabit çerçeve satırı: "${fixed?.frameNote}"`);
    console.log(`sabit sahne çerçevesi: ${JSON.stringify(fFrame)} (kaynak ${fixed?.diag?.source})`);
    check("sabit: alan girilen 12 × 8 m", Number(fFrame?.widthM) === 12 && Number(fFrame?.lengthM) === 8, fFrame);
    check("sabit: kip notu 'girilen alan' diyor", /\(girilen alan\)/.test(fixed?.shotNote || ""), fixed?.shotNote);

    // İz SABİT kipte büyümeye devam eder: 8 adım daha → iz en az (11,6; 5,3)
    const walkMore = walkText({ steps: 8, headingDeg: 66, warmup: 12, tail: 20 });
    await feed(walkMore.text);
    await wait(1200);
    const fixedAfter = await until((ui) => /Sabit çekim · tarama alanı 12 × 8 m/.test(ui.shotNote)
      && /son adım 24/.test(ui.frameNote), 15_000);
    const fAfter = fixedAfter?.diag?.frame || null;
    console.log(`sabit · iz büyüdükten sonra not: "${fixedAfter?.shotNote}"`);
    console.log(`sabit · iz büyüdükten sonra konum satırı: "${fixedAfter?.frameNote}"`);
    console.log(`sabit · iz büyüdükten sonra çerçeve: ${JSON.stringify(fAfter)}`);
    console.log(`sabit · iz büyüdükten sonra nokta dili: live=${fixedAfter?.diag?.livePoints} çizilen=${fixedAfter?.diag?.scenePoints}`);
    check("sabit: iz büyüse de alan 12 × 8 m'de sabit",
      Number(fAfter?.widthM) === 12 && Number(fAfter?.lengthM) === 8, fAfter);

    // ── 3) HEDEF ÇEKİMİ: önce kilitsiz, sonra kilitli ──────────────────────
    await clickCenter(client, "#btn-live-shot-target");
    await wait(600);
    const unlocked = await until((ui) => /Hedef çekimi · hedef kilidi yok/.test(ui.shotNote), 15_000);
    const unlockedShot = await shot(client, "cekim-hedef-kilit-yok");
    const unlockedNoteShot = await shotNote(client, "cekim-hedef-kilit-yok");
    console.log(`hedef · kilitsiz not: "${unlocked?.shotNote}"`);
    check("hedef: kilitsiz satır 'hedef kilidi yok' diyor",
      /hedef kilidi yok/.test(unlocked?.shotNote || ""), unlocked?.shotNote);
    check("hedef: kilitsizken hedef kapsama iddiası yok",
      !/kilitli hedefe kadar/.test(unlocked?.shotNote || ""), unlocked?.shotNote);

    // OTOMATİK ANALİZ KAPATILIR: dolu nokta dilimi analiz turunu tetikleyip
    // TARGET_FEED tespitini EZERSE kilidi kuracak satır kalmaz (ölçüldü: seçim
    // boş kalıyordu). Kilit yolu bu turda YALNIZ sonda beslemesiyle sınanır.
    await evaluate(client, `(() => {
      const box = document.getElementById("live-auto-analyze");
      if (box && box.checked) box.click();
      return box ? box.checked : null;
    })()`, 10_000);
    // ÇİZİLEN DİLİMİ DOLDUR: panelin KENDİ nokta musluğundan (`__votexTestFeedPoints`)
    // sentetik konum noktaları geçirilir. Cihaz satırı beklenmez; kare/not yolu
    // üretimdeki aynı yerlerden koşar ve dilim artık BOŞ değildir.
    // Noktalar KİLİTSİZ alanın (iz) içinde kalır: kare yalnız alan değişimiyle
    // büyür, dışarı taşan nokta ızgarayı kendiliğinden genişletmesin.
    const lockSlice = slicePoints({ steps: 24, stepM: 0.55 });
    await evaluate(client,
      `(() => { globalThis.__votexTestFeedPoints(${JSON.stringify(lockSlice)}); return true; })()`, 20_000);
    const drawnBeforeLock = await until((ui) => Number(ui.diag?.scenePoints) === lockSlice.length, 20_000);
    check("hedef: kilitlemeden önce çizilen dilim DOLU (nokta sayısı + temsilî içerik)",
      Number(drawnBeforeLock?.diag?.scenePoints) === lockSlice.length
      && drawnBeforeLock?.diag?.sceneSlice?.count === lockSlice.length, {
        fed: lockSlice.length, scenePoints: drawnBeforeLock?.diag?.scenePoints,
        slice: drawnBeforeLock?.diag?.sceneSlice, source: drawnBeforeLock?.diag?.source,
      });

    const fedTarget = await evaluate(client, TARGET_FEED, 20_000);
    console.log(`hedef analizi yazıldı: ${JSON.stringify({ detections: fedTarget?.detections, rows: fedTarget?.rows })}`);
    // GEÇİŞ ÖRNEKLEMESİ: tıklamadan ÖNCE başlar; her karede üç yüzey okunur.
    await evaluate(client, START_TRANSITION_SAMPLE, 10_000);
    await clickCenter(client, "#live-structure-list li:nth-child(1)");
    // YENİ SATIR BESLENMEZ: kilit kurulunca alan kendiliğinden çizilmeli ve not
    // aynı turda yazılmalı. Ölçüm 100 ms'lik yoklamayla ilk tutarlı örneği arar
    // (aynı örnekte hem yeni cümle hem yeni çerçeve) ve geçen süreyi yazar.
    const lockStart = Date.now();
    let locked = null;
    let lockMs = null;
    let lockSameSample = false;
    for (;;) {
      const ui = await evaluate(client, READ_UI, 20_000).catch(() => null);
      if (ui && /Hedef çekimi · alan kilitli hedefe kadar/.test(ui.shotNote)) {
        lockMs = Date.now() - lockStart;
        lockSameSample = Number(ui.diag?.frame?.widthM) >= 20 && Number(ui.diag?.frame?.lengthM) >= 10;
        locked = ui;
        break;
      }
      locked = ui;
      if (Date.now() - lockStart > 20_000) break;
      await wait(100);
    }
    check("hedef: kilit kurulunca not ve çizim AYNI örnekte (yeni satır beslenmedi)",
      lockSameSample === true, {
        ms: lockMs, frame: locked?.diag?.frame, source: locked?.diag?.source,
        not: locked?.shotNote, scenePoints: locked?.diag?.scenePoints,
        livePoints: locked?.diag?.livePoints,
      });
    check("hedef: kilit kurulunca çizilen dilim BOŞ DEĞİL ve aynı kaldı (yeni okuma yok)",
      Number(locked?.diag?.scenePoints) > 0
      && Number(locked?.diag?.scenePoints) === Number(drawnBeforeLock?.diag?.scenePoints)
      && sameSlice(locked?.diag?.sceneSlice, drawnBeforeLock?.diag?.sceneSlice), {
        before: drawnBeforeLock?.diag?.sceneSlice, after: locked?.diag?.sceneSlice,
        frame: locked?.diag?.frame, source: locked?.diag?.source,
      });
    // 2B HARİTA + RADAR DİSKİ AYNI ÖRNEKTE: not/3B kare ile aynı okumada
    // anahtar ve yarıçap yeni alanı göstermeli.
    const lockedPlanFrame = planFrameOf(locked);
    const lockedRadarRadius = Number(locked?.diag?.radarDiskRadiusM);
    const lockedRadarExpected = radarRadiusFor(locked?.diag?.frame);
    check("hedef: 2B harita AYNI örnekte yeni alana geçti",
      !!lockedPlanFrame
      && Number(lockedPlanFrame.widthM) === Number(locked?.diag?.frame?.widthM)
      && Number(lockedPlanFrame.lengthM) === Number(locked?.diag?.frame?.lengthM), {
        planFrame: lockedPlanFrame, frame: locked?.diag?.frame, planKey: locked?.diag?.planKey,
      });
    check("hedef: radar diski AYNI örnekte yeni alana geçti",
      Number.isFinite(lockedRadarRadius) && lockedRadarExpected !== null
      && Math.abs(lockedRadarRadius - lockedRadarExpected) < 1e-6, {
        radiusM: locked?.diag?.radarDiskRadiusM, expectedM: lockedRadarExpected,
        frame: locked?.diag?.frame,
      });
    // GEÇİŞ KARELERİ: üç yüzey kare kare karşılaştırılır (karışık kare sayısı).
    await wait(400);
    const lockSamples = await stopTransitionSample(client);
    const lockTransition = transitionReport(lockSamples, drawnBeforeLock?.diag?.frame, locked?.diag?.frame);
    console.log(`geçiş (kilit): ${JSON.stringify(lockTransition)}`);
    check("hedef: kilit geçişinde KARIŞIK kare yok (üç yüzey her karede aynı alanda)",
      lockTransition.samples >= 8 && lockTransition.mixed === 0 && lockTransition.other === 0,
      lockTransition);
    const lockedShot = await shot(client, "cekim-hedef-kilitli");
    const lockedNoteShot = await shotNote(client, "cekim-hedef-kilitli");
    const lockedPlanShot = await shotElement(client, ".live-plan-card", "cekim-hedef-kilitli-2b", 2);
    const lockedRadarShot = await shotElement(client, "#viewer", "cekim-hedef-kilitli-radar");
    const tFrame = locked?.diag?.frame || null;
    console.log(`hedef · kilitli not: "${locked?.shotNote}"`);
    console.log(`hedef · seçim ${JSON.stringify(locked?.diag?.selected)} · çerçeve ${JSON.stringify(tFrame)}`);
    check("hedef: kilit kuruldu (seçim 1, not 'kilitli hedefe kadar')",
      (locked?.diag?.selected || []).length === 1
      && /kilitli hedefe kadar/.test(locked?.shotNote || ""), locked?.shotNote);
    check("hedef: alan cihaz izini + hedefi (20; 10) kapsıyor",
      Number(tFrame?.widthM) >= 20 && Number(tFrame?.lengthM) >= 10, tFrame);

    // KİLİDİ BIRAK: tespitler boşalınca kilit düşer, satır 'hedef kilidi yok'
    // der ve kare AYNI turda iz alanına döner — yeni satır beslenmez.
    // Önce dilim yine doldurulur (farklı içerik): bırakma örneğinde de dolu.
    const releaseSlice = slicePoints({ steps: 20, stepM: 0.6 });
    await evaluate(client,
      `(() => { globalThis.__votexTestFeedPoints(${JSON.stringify(releaseSlice)}); return true; })()`, 20_000);
    const drawnBeforeRelease = await until((ui) => Number(ui.diag?.scenePoints) === releaseSlice.length, 20_000);
    check("hedef: kilidi bırakmadan önce çizilen dilim DOLU",
      Number(drawnBeforeRelease?.diag?.scenePoints) === releaseSlice.length
      && drawnBeforeRelease?.diag?.sceneSlice?.count === releaseSlice.length, {
        fed: releaseSlice.length, scenePoints: drawnBeforeRelease?.diag?.scenePoints,
        slice: drawnBeforeRelease?.diag?.sceneSlice,
      });
    await evaluate(client, START_TRANSITION_SAMPLE, 10_000);
    await evaluate(client, EMPTY_FEED, 20_000);
    const releaseStart = Date.now();
    let released = null;
    let releaseMs = null;
    let releaseSameSample = false;
    for (;;) {
      const ui = await evaluate(client, READ_UI, 20_000).catch(() => null);
      if (ui && /Hedef çekimi · hedef kilidi yok/.test(ui.shotNote)) {
        releaseMs = Date.now() - releaseStart;
        releaseSameSample = Number(ui.diag?.frame?.widthM) < 20;
        released = ui;
        break;
      }
      released = ui;
      if (Date.now() - releaseStart > 20_000) break;
      await wait(100);
    }
    check("hedef: kilit bırakılınca not ve çizim AYNI örnekte (yeni satır beslenmedi)",
      releaseSameSample === true, {
        ms: releaseMs, frame: released?.diag?.frame, source: released?.diag?.source,
        not: released?.shotNote, scenePoints: released?.diag?.scenePoints,
      });
    check("hedef: kilit bırakılınca çizilen dilim BOŞ DEĞİL ve aynı kaldı (yeni okuma yok)",
      Number(released?.diag?.scenePoints) > 0
      && Number(released?.diag?.scenePoints) === Number(drawnBeforeRelease?.diag?.scenePoints)
      && sameSlice(released?.diag?.sceneSlice, drawnBeforeRelease?.diag?.sceneSlice), {
        before: drawnBeforeRelease?.diag?.sceneSlice, after: released?.diag?.sceneSlice,
        frame: released?.diag?.frame, source: released?.diag?.source,
      });
    const releasedPlanFrame = planFrameOf(released);
    const releasedRadarRadius = Number(released?.diag?.radarDiskRadiusM);
    const releasedRadarExpected = radarRadiusFor(released?.diag?.frame);
    check("hedef: kilit bırakılınca 2B harita AYNI örnekte iz alanına döndü",
      !!releasedPlanFrame
      && Number(releasedPlanFrame.widthM) === Number(released?.diag?.frame?.widthM)
      && Number(releasedPlanFrame.lengthM) === Number(released?.diag?.frame?.lengthM), {
        planFrame: releasedPlanFrame, frame: released?.diag?.frame, planKey: released?.diag?.planKey,
      });
    check("hedef: kilit bırakılınca radar diski AYNI örnekte iz alanına döndü",
      Number.isFinite(releasedRadarRadius) && releasedRadarExpected !== null
      && Math.abs(releasedRadarRadius - releasedRadarExpected) < 1e-6, {
        radiusM: released?.diag?.radarDiskRadiusM, expectedM: releasedRadarExpected,
        frame: released?.diag?.frame,
      });
    await wait(400);
    const releaseSamples = await stopTransitionSample(client);
    const releaseTransition = transitionReport(releaseSamples, locked?.diag?.frame, released?.diag?.frame);
    console.log(`geçiş (bırakma): ${JSON.stringify(releaseTransition)}`);
    check("hedef: kilit bırakma geçişinde KARIŞIK kare yok (üç yüzey her karede aynı alanda)",
      releaseTransition.samples >= 8 && releaseTransition.mixed === 0 && releaseTransition.other === 0,
      releaseTransition);
    const releasedShot = await shot(client, "cekim-hedef-kilit-birakildi");
    const releasedNoteShot = await shotNote(client, "cekim-hedef-kilit-birakildi");
    const releasedPlanShot = await shotElement(client, ".live-plan-card", "cekim-hedef-kilit-birakildi-2b", 2);
    const releasedRadarShot = await shotElement(client, "#viewer", "cekim-hedef-kilit-birakildi-radar");

    // ── 4) 2B HARİTA: kare ve hücre SAYISI sabit, hücre DEĞERLERİ değişir ────
    // Aynı konumlar iki kez beslenir; ikinci besleme yalnız DEĞERLERİ değiştirir.
    // Ölçüt: haritanın çizim anahtarı ve TUVAL PİKSELLERİ değişmeli.
    const cellGrid = (base, flip) => {
      const list = [];
      for (let iy = 0; iy < 9; iy += 1) {
        for (let ix = 0; ix < 9; ix += 1) {
          const t = flip ? 8 - ix + (8 - iy) : ix + iy;
          list.push({ x: ix * 0.5, y: iy * 0.5, magnetic: base + t * 25 });
        }
      }
      return list;
    };
    const readPlanCanvas = () => evaluate(client, `(() => {
      const canvas = document.getElementById("live-plan-canvas");
      if (!canvas) return null;
      let text = "";
      try { text = typeof canvas.toDataURL === "function" ? canvas.toDataURL() : ""; } catch { text = ""; }
      let hash = 0;
      for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) | 0;
      return { width: Number(canvas.width) || 0, height: Number(canvas.height) || 0, bytes: text.length, hash };
    })()`, 20_000).catch(() => null);
    const firstCells = cellGrid(200, false);
    await evaluate(client,
      `(() => { globalThis.__votexTestFeedPoints(${JSON.stringify(firstCells)}); return true; })()`, 20_000);
    const firstDrawn = await until((ui) => Number(ui.diag?.scenePoints) === firstCells.length, 20_000);
    await wait(900);
    const firstPlan = await until(() => true, 5_000);
    const firstCanvas = await readPlanCanvas();
    const secondCells = cellGrid(900, true);
    await evaluate(client,
      `(() => { globalThis.__votexTestFeedPoints(${JSON.stringify(secondCells)}); return true; })()`, 20_000);
    const secondPlan = await until((ui) => String(ui.diag?.planKey || "").split("|").at(-1)
      !== String(firstPlan?.diag?.planKey || "").split("|").at(-1), 15_000);
    await wait(400);
    const secondCanvas = await readPlanCanvas();
    const firstParts = String(firstPlan?.diag?.planKey || "").split("|");
    const secondParts = String(secondPlan?.diag?.planKey || "").split("|");
    // Yalnız hücre imzası mı değişti? Diğer alanlar aynıysa eski anahtar DEĞİŞMEZDİ
    // (düzeltme öncesi harita bu turda yeniden çizilmiyordu).
    const otherFieldsSame = firstParts.length === secondParts.length
      && firstParts.slice(0, -1).every((part, i) => part === secondParts[i]);
    const cellPlan = {
      otherFieldsSame,
      fed: firstCells.length, scenePoints: firstDrawn?.diag?.scenePoints,
      frameBefore: firstPlan?.diag?.frame, frameAfter: secondPlan?.diag?.frame,
      cellsBefore: Number(firstParts[0]), cellsAfter: Number(secondParts[0]),
      planKeyBefore: firstPlan?.diag?.planKey, planKeyAfter: secondPlan?.diag?.planKey,
      canvasBefore: firstCanvas, canvasAfter: secondCanvas,
    };
    console.log(`2B harita · hücre değeri: ${JSON.stringify(cellPlan)}`);
    check("2B harita: kare AYNI kaldı (yalnız değerler değişti)",
      JSON.stringify(cellPlan.frameBefore) === JSON.stringify(cellPlan.frameAfter), cellPlan.frameBefore);
    check("2B harita: hücre SAYISI AYNI kaldı",
      Number.isFinite(cellPlan.cellsBefore) && cellPlan.cellsBefore === cellPlan.cellsAfter,
      { before: cellPlan.cellsBefore, after: cellPlan.cellsAfter });
    check("2B harita: hücre DEĞERLERİ değişince çizim anahtarı değişti (yeniden çizildi)",
      cellPlan.planKeyBefore !== cellPlan.planKeyAfter, {
        before: firstParts.at(-1), after: secondParts.at(-1),
      });
    check("2B harita: değişen TEK anahtar alanı hücre imzası (diğer alanlar aynı)",
      otherFieldsSame === true, { otherFieldsSame, parts: firstParts.length });
    check("2B harita: tuval PİKSELLERİ de değişti (harita gerçekten yeniden çizildi)",
      !!firstCanvas && !!secondCanvas && firstCanvas.hash !== secondCanvas.hash, {
        before: firstCanvas, after: secondCanvas,
      });
    // Sayılar ile parmak izi AYNI ağacı anlatmalı: koşum sırasında kod
    // değişmediyse parmak izi birebir aynıdır.
    const fingerprintAfter = sourceFingerprint(process.cwd());
    const sameFingerprint = (a, b) => !!a && !!b
      && a.gitSha === b.gitSha && a.branch === b.branch
      && a.dirty === b.dirty && a.dirtyCount === b.dirtyCount;
    check("ölçüm sırasında ağaç değişmedi (parmak izi önce = sonra)",
      sameFingerprint(fingerprint, fingerprintAfter), {
        before: fingerprint, after: fingerprintAfter,
      });
    const rFrame = released?.diag?.frame || null;
    console.log(`hedef · kilit bırakıldı not: "${released?.shotNote}"`);
    console.log(`hedef · kilit bırakıldı çerçeve: ${JSON.stringify(rFrame)}`);
    check("hedef: kilit bırakılınca satır yine 'hedef kilidi yok' diyor",
      /hedef kilidi yok/.test(released?.shotNote || "") && !/kilitli hedefe kadar/.test(released?.shotNote || ""),
      released?.shotNote);

    const out = {
      at: new Date().toISOString(),
      // Sürüm ÖLÇÜMDEN gelir: rapor başlığı `package.json`ı ayrıca okumaz,
      // yani sürüm yükseltmesi raporu bayatlatmaz.
      version: JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")).version,
      // Sayıların HANGİ koddan çıktığı ölçümde durur: git SHA · dal · kirli
      // dosya sayısı. Parmak izi ölçümden ÖNCE alındı (tek modül:
      // `sourceFingerprint`), ikinci bir git okuma yolu yazılmaz.
      source: fingerprint,
      sampling: TRANSITION_SAMPLE,
      walk: { rows: fed, steps: walk.steps, headingDeg: walk.headingDeg },
      moving: { note: moving?.shotNote, frameNote: moving?.frameNote, frame: mFrame, source: moving?.diag?.source, shot: movingShot, noteShot: movingNoteShot },
      fixed: { note: fixed?.shotNote, frameNote: fixed?.frameNote, frame: fFrame, source: fixed?.diag?.source, shot: fixedShot, noteShot: fixedNoteShot },
      fixedAfterMoreWalk: { note: fixedAfter?.shotNote, frameNote: fixedAfter?.frameNote, frame: fAfter },
      targetUnlocked: {
        note: unlocked?.shotNote, frame: unlocked?.diag?.frame,
        scenePoints: drawnBeforeLock?.diag?.scenePoints, sceneSlice: drawnBeforeLock?.diag?.sceneSlice,
        shot: unlockedShot, noteShot: unlockedNoteShot,
      },
      targetLocked: {
        note: locked?.shotNote, frame: tFrame, source: locked?.diag?.source,
        transition: lockTransition,
        selected: locked?.diag?.selected, ms: lockMs, sameSample: lockSameSample,
        scenePoints: locked?.diag?.scenePoints, sceneSlice: locked?.diag?.sceneSlice,
        sliceBefore: drawnBeforeLock?.diag?.sceneSlice,
        planFrame: lockedPlanFrame, planKey: locked?.diag?.planKey,
        radarDiskRadiusM: locked?.diag?.radarDiskRadiusM,
        liveCount: locked?.diag?.liveCount, shot: lockedShot, noteShot: lockedNoteShot,
        planShot: lockedPlanShot, radarShot: lockedRadarShot,
      },
      targetReleased: {
        note: released?.shotNote, frame: rFrame, source: released?.diag?.source,
        transition: releaseTransition,
        ms: releaseMs, sameSample: releaseSameSample,
        scenePoints: released?.diag?.scenePoints, sceneSlice: released?.diag?.sceneSlice,
        sliceBefore: drawnBeforeRelease?.diag?.sceneSlice,
        planFrame: releasedPlanFrame, planKey: released?.diag?.planKey,
        radarDiskRadiusM: released?.diag?.radarDiskRadiusM,
        liveCount: released?.diag?.liveCount, shot: releasedShot, noteShot: releasedNoteShot,
        planShot: releasedPlanShot, radarShot: releasedRadarShot,
      },
      cellValues: cellPlan,
      checks,
      errors,
    };
    mkdirSync(SHOT_DIR, { recursive: true });
    writeFileSync(join(SHOT_DIR, "cekim-kipleri-olcum.json"), `${JSON.stringify(withSourceData(out), null, 2)}\n`, "utf8");
    // RAPOR KENDİLİĞİNDEN TAZELENİR: tablo ve sayılar JSON'dan üretilir,
    // markdown'a elle sayı yazılmaz (tek kaynak: bu koşumun ölçümü).
    const report = updateShotReport({
      measurement: out,
      reportPath: join(SHOT_DIR, "cekim-kipleri.md"),
    });
    console.log(`rapor tazelendi: ${report.blocks} otomatik blok · ${report.tokens} yer tutucu → ${report.path}`);
    const failed = checks.filter((c) => !c.ok);
    if (failed.length) {
      console.error(`❌ ${failed.length} kontrol kaldı: ${failed.map((c) => c.name).join(" · ")}`);
      shutdown();
      process.exit(1);
    }
    if (errors.length) console.log(`⚠ sayfa hataları (${errors.length}): ${errors.slice(0, 3).join(" | ")}`);
    console.log("✅ üç kip de çalışan arayüzde doğrulandı");
    clearTimeout(watchdog);
    shutdown();
    process.exit(0);
  } catch (error) {
    console.error(`❌ ölçüm yapılamadı: ${error?.message || error}`);
    clearTimeout(watchdog);
    shutdown();
    process.exit(2);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur.
 */
export const REPORT_PATHS = [
  "reports/tarama/cekim-kipleri.md",
];
