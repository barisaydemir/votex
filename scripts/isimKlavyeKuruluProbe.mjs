#!/usr/bin/env node
/* isimKlavyeKuruluProbe.mjs — İSİM PENCERESİNİN KLAVYE YOLU, KURULU UYGULAMADA.
 *
 * npm: `npm run test:e2e:record-name-keyboard` · hüküm kuralı kilitli:
 * `scripts/isimKlavyeKuruluProbe.test.js`. Uygulama yoksa atlandı yazar,
 * çıkış 0 (hüküm verilmez).
 *
 * Ölçülen (GERÇEK klavye olayları, CDP Input.dispatchKeyEvent — `el.click()`
 * kestirmesi YOK):
 *  1) pencere açılınca odak isim girdisinde mi,
 *  2) Tab sırası: girdi → ad düğmeleri (ad + ×) → Kaydet → Hayır → başa döner
 *     (odak pencere DIŞINA çıkmaz),
 *  3) her durakta GÖRÜNÜR odak halkası var mı (`outline` clip-path ile
 *     kırpılmıyor ya da içe çizilmiş `box-shadow` var),
 *  4) Shift+Tab geri sarar mı,
 *  5) Escape pencereyi kapatıp tarih-saat adını yazıyor mu,
 *  6) Enter yazılan adı kaydediyor mu.
 *
 * İzolasyon: geçici `%APPDATA%` + geçici WebView2 profili; kayıtlar sabit bağ
 * ile aynalanır, yeni kayıt yalnız geçici klasöre yazılır.
 *
 * Çıkış: tüm hükümler geçerse 0, kırmızı varsa 2, koşum hatası 1.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  cpSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { CdpClient, cdpTargets, evaluate, stopStarted } from "./e2e_panel_framing.mjs";
import { webviewEnv } from "./e2e_net_location_webview.mjs";
import { DEFAULT_CHANNEL_DIR } from "./publish_update.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const STAMP_RE = /^\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}$/;
const MODAL = 'document.getElementById("record-name-modal")';
const args = new Map(
  process.argv
    .slice(2)
    .filter((a) => a.startsWith("--") && a.includes("="))
    .map((a) => [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)]),
);
const BIN = resolve(args.get("--binary") || "C:\\Program Files\\VOTEX\\Votex.exe");
const CHANNEL = DEFAULT_CHANNEL_DIR;
const REAL_RECORDINGS = join(process.env.APPDATA || "", "Votex", "recordings");

/** Koşum atlanmalı mı? İkili yoksa ölçüm YAPILMAZ, temiz atlanır. */
export function skipReason(binary, exists = existsSync) {
  if (!binary) return "ikili yolu yok";
  if (!exists(binary)) return `kurulu uygulama yok: ${binary}`;
  return null;
}

/** Bir durağın kısa imzası — sıra karşılaştırması bunun üzerinden yapılır. */
export function focusSignature(node) {
  if (!node) return "";
  return [node.id || "", node.cls || "", node.text || ""].join("|");
}

/**
 * HÜKÜM — sayfa yalnız olgu toplar, karar burada.
 * @param {object} m ölçüm
 */
export function keyboardVerdicts(m = {}) {
  const tab = m.tab || {};
  const expected = Array.isArray(tab.expected) ? tab.expected : [];
  const seen = Array.isArray(tab.seen) ? tab.seen : [];
  const expectedSigs = expected.map(focusSignature);
  const seenSigs = seen.map(focusSignature);
  return [
    {
      name: "paketlenmiş uygulama kanal sürümünde (kurulu kopya kanalla aynı bayt)",
      ok:
        !!m.version &&
        !!m.sha256 &&
        (m.exe?.installedCopy === false || m.sha256 === m.channelSha256),
      detail: `kanal sürümü ${m.version || "—"} · sha256 ${String(m.sha256 || "").slice(0, 12)}…`,
    },
    {
      name: "sayfa paketlenmiş masaüstü kabuğu (Vite değil)",
      ok: /tauri\.localhost/.test(String(m.pageUrl || "")) && m.native === true,
      detail: `${m.pageUrl || "—"} · native ${m.native}`,
    },
    {
      name: "pencere açılınca odak İSİM GİRDİSİNDE",
      ok: m.initial?.id === "record-name-input" && m.initial?.inside === true,
      detail: `odak ${m.initial?.id || m.initial?.tag || "—"}`,
    },
    {
      name: "Tab sırası girdi → ad (ad + ×) → Kaydet → Hayır ve pencere dışına çıkmaz",
      ok:
        expectedSigs.length >= 3 &&
        JSON.stringify(expectedSigs) === JSON.stringify(seenSigs) &&
        seen.every((n) => n.inside === true) &&
        tab.wrapped === true,
      detail: `beklenen ${expectedSigs.length} durak · görülen ${seenSigs.length} · dışarı çıktı ${seen.filter((n) => n.inside !== true).length} kez`,
    },
    {
      name: "her Tab durağında GÖRÜNÜR odak halkası var (clip-path kırpmıyor)",
      ok: seen.length > 0 && seen.every((n) => n.ring === true),
      detail:
        seen
          .filter((n) => n.ring !== true)
          .map((n) => `${n.id || n.cls || n.tag}(outline ${n.outlineWidth} ${n.outlineStyle} · clip ${n.clip})`)
          .join(" · ") || `${seen.length}/${seen.length} durakta halka var`,
    },
    {
      name: "odak girdideyken Shift+Tab GERİ sarar (Hayır düğmesine)",
      ok: m.shiftTab?.to === "btn-record-name-skip" && m.shiftTab?.inside === true,
      detail: `Shift+Tab → ${m.shiftTab?.to || "—"}`,
    },
    {
      name: "Escape pencereyi kapattı ve TARİH-SAAT adını yazdı",
      ok: m.escape?.closed === true && STAMP_RE.test(String(m.escape?.note || "")),
      detail: `kapandı ${m.escape?.closed === true} · ad "${m.escape?.note || "—"}"`,
    },
    {
      name: "Enter yazılan adı kaydetti",
      ok: m.enter?.closed === true && m.enter?.note === m.enter?.typed && !!m.enter?.typed,
      detail: `yazılan "${m.enter?.typed || "—"}" · yazılan ad "${m.enter?.note || "—"}"`,
    },
  ].map((c) => ({ ...c, ok: c.ok === true }));
}

async function evalOne(ctx, expression, timeoutMs = 8000) {
  return evaluate(ctx.client, expression, timeoutMs, ctx.sessionId);
}

async function pageSend(ctx, method, params = {}) {
  return ctx.client.send(method, params, ctx.sessionId);
}

async function until(ctx, expression, timeoutMs, label) {
  const t0 = Date.now();
  let last = null;
  for (;;) {
    try {
      last = await evalOne(ctx, expression);
      if (last) return last;
    } catch {
      /* sayfa yükleniyor */
    }
    if (Date.now() - t0 > timeoutMs) throw new Error(`zaman aşımı: ${label} (son: ${JSON.stringify(last)})`);
    await sleep(200);
  }
}

/** GERÇEK tuş olayı (CDP): bas + bırak. */
async function pressKey(ctx, key, vk, modifiers = 0) {
  const base = { key, code: key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
  await pageSend(ctx, "Input.dispatchKeyEvent", { type: "rawKeyDown", ...base });
  await pageSend(ctx, "Input.dispatchKeyEvent", { type: "keyUp", ...base });
  await sleep(140);
}

/** GERÇEK fare tıklaması — yalnız kaydı başlat/durdur için. */
async function clickAt(ctx, x, y) {
  await pageSend(ctx, "Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  for (const type of ["mousePressed", "mouseReleased"]) {
    await pageSend(ctx, "Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  }
  await sleep(150);
}

async function centerOf(ctx, selector) {
  const box = await evalOne(
    ctx,
    `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) };
    })()`,
  );
  if (!box) throw new Error(`düğüm yok: ${selector}`);
  await sleep(400);
  return box;
}

/** O anki odak + görünürlük ölçüsü. */
async function focusInfo(ctx) {
  return evalOne(
    ctx,
    `(() => {
      const modal = ${MODAL};
      const el = document.activeElement;
      if (!el) return null;
      const cs = getComputedStyle(el);
      const outline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
      const clipped = cs.clipPath !== "none";
      const inset = /inset/.test(cs.boxShadow || "");
      return {
        tag: el.tagName,
        id: el.id || "",
        cls: String(el.className || "").slice(0, 40),
        text: String(el.textContent || "").trim().slice(0, 24),
        inside: !!(modal && modal.contains(el)),
        outline, clip: clipped, inset,
        outlineWidth: cs.outlineWidth, outlineStyle: cs.outlineStyle,
        ring: (outline && !clipped) || inset,
      };
    })()`,
  );
}

/** DOM'dan BAĞIMSIZ beklenen Tab sırası. */
async function expectedTabOrder(ctx) {
  return evalOne(
    ctx,
    `(() => {
      const modal = ${MODAL};
      const nodes = [
        document.getElementById("record-name-input"),
        ...modal.querySelectorAll("#record-name-choices .record-name-choice, #record-name-choices .record-name-choice-hide"),
        document.getElementById("btn-record-name-save"),
        document.getElementById("btn-record-name-skip"),
      ].filter(Boolean);
      return nodes.map((el) => ({
        tag: el.tagName,
        id: el.id || "",
        cls: String(el.className || "").slice(0, 40),
        text: String(el.textContent || "").trim().slice(0, 24),
        inside: true,
      }));
    })()`,
  );
}

/** En yeni analiz notunun adı (ad deposu TEK: kaydın yanındaki not). */
function newestNoteName(dir) {
  const rows = [];
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".analysis.json")) continue;
    const full = join(dir, file);
    let name = "";
    try {
      name = String(JSON.parse(readFileSync(full, "utf8"))?.name ?? "").trim();
    } catch {
      /* bozuk not */
    }
    rows.push({ file, name, modifiedMs: statSync(full).mtimeMs });
  }
  rows.sort((a, b) => b.modifiedMs - a.modifiedMs);
  return rows[0] ? { file: rows[0].file, name: rows[0].name } : null;
}

/** Operatörün kayıtlarını SABİT BAĞ ile aynala. */
function seedLibrary(source, target) {
  mkdirSync(target, { recursive: true });
  let linked = 0;
  let copied = 0;
  for (const file of readdirSync(source)) {
    if (!/\.(bin|meta\.json|analysis\.json)$/.test(file)) continue;
    const from = join(source, file);
    const to = join(target, file);
    try {
      linkSync(from, to);
      linked += 1;
    } catch {
      try {
        copyFileSync(from, to);
        const { atime, mtime } = statSync(from);
        utimesSync(to, atime, mtime);
        copied += 1;
      } catch {
        /* atlanır */
      }
    }
  }
  return { linked, copied };
}

const sha256Of = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

async function screenshot(ctx, file) {
  const { data } = await pageSend(ctx, "Page.captureScreenshot", { format: "png" });
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(data, "base64"));
  return file;
}

async function main() {
  const skipped = skipReason(BIN);
  if (skipped) {
    console.log(`⏭️ atlandı: ${skipped} — ölçüm yapılmadı`);
    return;
  }
  const port = 9440 + Math.floor(Math.random() * 60);
  const version = JSON.parse(readFileSync(join(CHANNEL, "manifest.json"), "utf8")).version;
  const sha256 = sha256Of(BIN);
  const channelSha256 = existsSync(join(CHANNEL, "Votex.exe")) ? sha256Of(join(CHANNEL, "Votex.exe")) : null;
  const installedCopy = /Program Files/i.test(BIN);
  if (installedCopy && sha256 !== channelSha256) {
    throw new Error("kurulu ikili kanal ikilisiyle aynı değil — sürüm uyuşmuyor");
  }

  const workDir = mkdtempSync(join(tmpdir(), "votex-kurulu-klavye-"));
  const appdata = join(workDir, "appdata");
  const recordings = join(appdata, "Votex", "recordings");
  const profile = join(workDir, "webview2-profile");
  if (!existsSync(REAL_RECORDINGS)) throw new Error("operatörün kayıt klasörü yok — düğme ölçülemez");

  let client = null;
  const started = {};
  let debug = null;
  try {
    mkdirSync(recordings, { recursive: true });
    if (existsSync(join(process.env.APPDATA || "", "DFT"))) {
      // DFT lisans verisi kopyalanır (yoksa lisans kapısı kapanmaz).
      cpSync(join(process.env.APPDATA, "DFT"), join(appdata, "DFT"), { recursive: true });
    }
    const seed = seedLibrary(REAL_RECORDINGS, recordings);
    console.log(`🔵 ikili: ${BIN} · ${statSync(BIN).size} B · ${version}`);
    console.log(`🔵 izole APPDATA: ${appdata} · sabit bağ ${seed.linked} · kopya ${seed.copied}`);

    started.browser = spawn(BIN, [], {
      cwd: ROOT,
      env: webviewEnv({ ...process.env, APPDATA: appdata, WEBVIEW2_USER_DATA_FOLDER: profile }, port),
      stdio: "ignore",
    });

    let meta = null;
    for (let i = 0; i < 240 && !meta; i += 1) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json/version`);
        if (res.ok) meta = await res.json();
      } catch {
        /* CDP henüz yok */
      }
      if (!meta) await sleep(250);
    }
    if (!meta) throw new Error("WebView2 açıldı ama CDP hazır değil");
    console.log(`🔵 WebView2: ${meta.Browser}`);

    client = await CdpClient.connect(meta.webSocketDebuggerUrl);
    let page = null;
    for (let i = 0; i < 150 && !page; i += 1) {
      page = (await cdpTargets(port)).find((t) => t.type === "page") || null;
      if (!page) await sleep(300);
    }
    if (!page) throw new Error("WebView2 sayfa hedefi yok");
    const { sessionId } = await client.send("Target.attachToTarget", { targetId: page.id, flatten: true });
    const ctx = { client, sessionId };
    await pageSend(ctx, "Page.enable");
    await pageSend(ctx, "Runtime.enable");
    await pageSend(ctx, "Page.bringToFront").catch(() => {});
    await pageSend(ctx, "Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    await pageSend(ctx, "Page.addScriptToEvaluateOnNewDocument", {
      source: "globalThis.__VOTEX_TEST_FEED__ = true;",
    });
    await pageSend(ctx, "Page.navigate", { url: "http://tauri.localhost/" });

    await until(ctx, `document.querySelectorAll("#votex-ray .vr-btn").length > 0`, 60_000, "ray");
    await until(ctx, `typeof globalThis.__votexTestConnect === "function"`, 20_000, "sınama kapısı");

    let gateOpen = false;
    for (let i = 0; i < 40; i += 1) {
      gateOpen = await evalOne(ctx, `document.getElementById("license-gate")?.hidden === false`);
      if (gateOpen) break;
      if (i === 39) break;
      await sleep(200);
    }
    if (gateOpen) {
      await until(ctx, `document.getElementById("license-gate-continue")?.disabled === false`, 20_000, "lisans durumu");
      const p = await centerOf(ctx, "#license-gate-continue");
      await clickAt(ctx, p.x, p.y);
      await until(ctx, `document.getElementById("license-gate")?.hidden === true`, 10_000, "lisans kapısı kapandı");
      console.log("🔵 lisans kapısı kapatıldı");
    }

    const live = await centerOf(ctx, `.vr-btn[data-mod="live"]`);
    await clickAt(ctx, live.x, live.y);
    await until(ctx, `document.body.dataset.module === "live"`, 20_000, "canlı sekmesi");
    await until(ctx, `document.body.dataset.liveBound === "1"`, 30_000, "canlı panel");
    await until(ctx, `document.getElementById("live-record-library")?.textContent?.includes(${JSON.stringify(appdata)})`, 10_000, "kayıt klasörü satırı");

    await evalOne(ctx, `globalThis.__votexTestConnect()`);
    const start = await centerOf(ctx, "#btn-live-record-start");
    await clickAt(ctx, start.x, start.y);
    await until(ctx, `${MODAL} && ${MODAL}.hidden === false`, 20_000, "isim penceresi");
    await until(ctx, `document.querySelectorAll("#record-name-choices .record-name-choice").length > 0`, 20_000, "ad düğmeleri");

    const modal = await evalOne(
      ctx,
      `(() => {
        const r = document.querySelector("#record-name-modal .record-name-panel").getBoundingClientRect();
        return { open: true, title: document.getElementById("record-name-title").textContent.trim(), width: Math.round(r.width), height: Math.round(r.height) };
      })()`,
    );
    // Hızlı ad düğmeleri TEK satırda mı? Satır = düğmelerin üst kenar sayısı.
    const choices = await evalOne(
      ctx,
      `(() => {
        const box = document.getElementById("record-name-choices");
        const items = [...box.children];
        const tops = [...new Set(items.map((el) => Math.round(el.getBoundingClientRect().top)))];
        return {
          count: items.length,
          rows: tops.length,
          scrollWidth: Math.round(box.scrollWidth),
          clientWidth: Math.round(box.clientWidth),
          wrap: getComputedStyle(box).flexWrap,
        };
      })()`,
    );
    const initial = await focusInfo(ctx);
    // TEK SATIR kanıtı: liste baştan görünürken (kaydırma 0) ekran.
    const rowShot = "reports/kayit/kurulu-isim-tek-satir.png";
    const rowEndShot = "reports/kayit/kurulu-isim-tek-satir-son.png";
    await screenshot(ctx, join(ROOT, rowShot));
    // Satırın SONU: kalan adlar aynı satırda, yatay kaydırmayla gelir.
    await evalOne(
      ctx,
      `(() => { const b = document.getElementById("record-name-choices"); b.scrollLeft = b.scrollWidth; return b.scrollLeft; })()`,
    );
    await sleep(300);
    await screenshot(ctx, join(ROOT, rowEndShot));
    await evalOne(
      ctx,
      `(() => { const b = document.getElementById("record-name-choices"); b.scrollLeft = 0; return b.scrollLeft; })()`,
    );

    // ── TAB: baştan sona yürü, sonra bir Tab daha (başa dönüş) ──────────────
    const expected = await expectedTabOrder(ctx);
    const seen = [];
    for (let i = 0; i < expected.length; i += 1) {
      seen.push(await focusInfo(ctx));
      await pressKey(ctx, "Tab", 9);
    }
    const wrapped = await focusInfo(ctx);
    await screenshot(ctx, join(ROOT, "reports/kayit/kurulu-isim-klavye-odak.png"));

    // Shift+Tab: girdideyken geri sarar (Hayır'a).
    await pressKey(ctx, "Tab", 9, 8);
    const shiftTab = await focusInfo(ctx);
    // Girdiye dön (bir Tab) ve Escape ölçümüne geç.
    await pressKey(ctx, "Tab", 9);

    // ── ESCAPE: kapanır, tarih-saat adı yazılır ─────────────────────────────
    await pressKey(ctx, "Escape", 27);
    await until(ctx, `${MODAL}.hidden === true`, 10_000, "Escape pencereyi kapattı");
    // Not dosyası diskten okunur (tek ad deposu).
    let escape = { closed: true, note: "" };
    for (let i = 0; i < 40; i += 1) {
      const note = newestNoteName(recordings);
      if (note && STAMP_RE.test(note.name)) {
        escape.note = note.name;
        break;
      }
      await sleep(250);
    }
    // ── ENTER: kaydı durdur, yeniden başlat, ad yaz, Enter ─────────────────
    const stop = await centerOf(ctx, "#btn-live-record-stop");
    await clickAt(ctx, stop.x, stop.y);
    await sleep(900);
    const start2 = await centerOf(ctx, "#btn-live-record-start");
    await clickAt(ctx, start2.x, start2.y);
    await until(ctx, `${MODAL} && ${MODAL}.hidden === false`, 20_000, "ikinci isim penceresi");
    await until(ctx, `document.activeElement && document.activeElement.id === "record-name-input"`, 5000, "girdi odağı");
    const typed = "klavye kaya";
    await pageSend(ctx, "Input.insertText", { text: typed });
    await sleep(200);
    await pressKey(ctx, "Enter", 13);
    await until(ctx, `${MODAL}.hidden === true`, 10_000, "Enter pencereyi kapattı");
    let enter = { closed: true, typed, note: "" };
    for (let i = 0; i < 40; i += 1) {
      const note = newestNoteName(recordings);
      if (note && note.name === typed) {
        enter.note = note.name;
        break;
      }
      await sleep(250);
    }

    const pageUrl = await evalOne(ctx, "String(location.href)");
    const native = await evalOne(ctx, "Boolean(window.__TAURI_INTERNALS__)");

    const measurement = {
      at: new Date().toISOString(),
      version,
      sha256,
      channelSha256,
      exe: { path: BIN, bytes: statSync(BIN).size, installedCopy },
      appdata,
      recordFolder: recordings,
      pageUrl,
      native,
      modal,
      choices,
      initial,
      tab: { expected, seen, wrapped: focusSignature(wrapped) === focusSignature(seen[0]) },
      shiftTab: { to: shiftTab?.id || shiftTab?.tag || "", inside: shiftTab?.inside === true },
      escape,
      enter,
      seed,
      screenshots: [rowShot, rowEndShot, "reports/kayit/kurulu-isim-klavye-odak.png"],
    };
    measurement.checks = keyboardVerdicts(measurement);
    measurement.ok = measurement.checks.every((c) => c.ok);

    const json = join(ROOT, "reports/kayit/isim-klavye-kurulu.json");
    writeFileSync(json, JSON.stringify(measurement, null, 2));
    console.log("");
    for (const check of measurement.checks) console.log(`${check.ok ? "✅" : "❌"} ${check.name} — ${check.detail}`);
    console.log(
      `📐 hızlı ad: ${choices.count} düğme · ${choices.rows} satır · ${choices.scrollWidth}/${choices.clientWidth} px · flex-wrap ${choices.wrap}`,
    );
    console.log(`📄 ölçüm: reports/kayit/isim-klavye-kurulu.json`);
    console.log(`🖼️ ekran: reports/kayit/kurulu-isim-klavye-odak.png`);
    process.exitCode = measurement.ok ? 0 : 2;
  } catch (error) {
    console.error(`❌ ölçüm çalıştırılamadı: ${error?.message || error}`);
    if (debug) console.error(`🔎 durum: ${JSON.stringify(debug, null, 2)}`);
    process.exitCode = 1;
  } finally {
    client?.close();
    if (started.browser) stopStarted(started);
    try {
      rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    } catch {
      /* WebView2 kilidi */
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
