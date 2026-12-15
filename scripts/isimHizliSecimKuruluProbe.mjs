#!/usr/bin/env node
/* isimHizliSecimKuruluProbe.mjs — HIZLI AD DÜĞMELERİ, KURULU UYGULAMADA.
 *
 * npm: `npm run test:e2e:record-name-installed` · hüküm kuralı kilitli:
 * `scripts/isimHizliSecimKuruluProbe.test.js`. Uygulama yoksa atlandı yazar,
 * çıkış 0 (hüküm verilmez).
 *
 * Nerede: `C:\Program Files\VOTEX\Votex.exe` (0.4.832, gömülü `dist`, Vite YOK)
 * → sayfa `http://tauri.localhost/`, WebView2 + GERÇEK Rust komutları.
 *
 * Ölçülen: (1) kayıt başlatınca "Kayda isim ver" penceresi ekrana geliyor mu,
 * (2) son adlar düğme olarak görünüyor mu (en çok 8, tarih-saat adı yok, en
 * yeni başta), (3) GERÇEK fare tıklaması yalnız isim girdisini dolduruyor mu
 * (başka alan değişmez, pencere açık kalır). Ekran görüntüsü kanıttır.
 *
 * İzolasyon: geçici `%APPDATA%` + geçici WebView2 profili. Kayıtlar operatörün
 * klasöründen SABİT BAĞ ile aynalanır (kopya değil, yer kaplamaz); yeni kayıt
 * yalnız geçici klasöre yazılır, operatörün klasörü DEĞİŞMEZ.
 *
 * Cihaz YOK: paketlenmiş kabukta `invoke` dondurulmuş (ölçüldü) → sınama kapısı
 * `__VOTEX_TEST_FEED__` yalnız bağlantı DURUMUNU işaretler. Pencerenin kendisi,
 * kitaplık okuması, düğme basımı ve ad yazımı ÜRETİM kodudur.
 *
 * Çıkış: tüm hükümler geçerse 0, kırmızı varsa 2, koşum hatası 1.
 * Uygulama (ikili) yoksa ölçüm YAPILMAZ: "atlandı" yazıp 0 ile döner.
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
const CHOICE = "#record-name-choices .record-name-choice";
const MODAL = "document.getElementById(\"record-name-modal\")";
// Kurulu ikili varsayılan; `--binary=` ile paketlenmiş başka derleme ölçülür.
const args = new Map(
  process.argv
    .slice(2)
    .filter((a) => a.startsWith("--") && a.includes("="))
    .map((a) => [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)]),
);
const BIN = resolve(args.get("--binary") || "C:\\Program Files\\VOTEX\\Votex.exe");
const CHANNEL = DEFAULT_CHANNEL_DIR;
const REAL_RECORDINGS = join(process.env.APPDATA || "", "Votex", "recordings");

/**
 * Koşum atlanmalı mı? Uygulama (ikili) yoksa ölçüm YAPILMAZ, temiz atlanır.
 * Dönüş: atlama sebebi metni ya da null (koşulur).
 */
export function skipReason(binary, exists = existsSync) {
  if (!binary) return "ikili yolu yok";
  if (!exists(binary)) return `kurulu uygulama yok: ${binary}`;
  return null;
}

/** Beklenen düğmeler — üretim modülünden BAĞIMSIZ hesap (ikinci tanık). */
export function expectedChoices(rows, limit = 8) {
  const out = [];
  const seen = new Set();
  for (const row of Array.isArray(rows) ? rows : []) {
    const name = String(row?.name ?? "").trim();
    if (!name || STAMP_RE.test(name)) continue;
    const key = name.toLocaleLowerCase("tr");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= limit) break;
  }
  return out;
}

/** Kayıt klasörünü Rust `scan_library` sırasıyla oku (yeniden eskiye). */
function libraryRows(dir) {
  const rows = [];
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".bin")) continue;
    let name = "";
    try {
      name = String(JSON.parse(readFileSync(join(dir, file.replace(/\.bin$/, ".analysis.json")), "utf8"))?.name ?? "").trim();
    } catch {
      /* notsuz kayıt: adı yok */
    }
    rows.push({ file, name, modifiedMs: statSync(join(dir, file)).mtimeMs });
  }
  return rows.sort((a, b) => b.modifiedMs - a.modifiedMs || (a.file < b.file ? 1 : -1));
}

/** Operatörün kayıtlarını SABİT BAĞ ile aynala (kopya yok, mtime korunur). */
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

const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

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

/** GERÇEK fare tıklaması (CDP). */
async function clickAt(ctx, x, y) {
  await pageSend(ctx, "Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  for (const type of ["mousePressed", "mouseReleased"]) {
    await pageSend(ctx, "Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  }
  await sleep(150);
}

/**
 * Düğümü görünür alana kaydır, kaydırma OTURANA kadar bekle, nişan kanıtını yaz.
 * `first` = kaydırmadan hemen sonraki ölçü, `settled` = tıklamada kullanılan ölçü.
 */
async function aimAt(ctx, selector, settleMs = 450) {
  const first = await evalOne(
    ctx,
    `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), scrollY: Math.round(window.scrollY), behavior: getComputedStyle(document.documentElement).scrollBehavior };
    })()`,
  );
  if (!first) return null;
  await sleep(settleMs);
  const settled = await evalOne(
    ctx,
    `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      const box = (node) => {
        if (!node) return null;
        const b = node.getBoundingClientRect();
        const cs = getComputedStyle(node);
        return {
          tag: node.tagName, id: node.id || "", cls: String(node.className || "").slice(0, 30),
          x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height),
          pos: cs.position, z: cs.zIndex, pe: cs.pointerEvents, disp: cs.display,
        };
      };
      return {
        x, y,
        width: Math.round(r.width), height: Math.round(r.height),
        scrollY: Math.round(window.scrollY),
        disabled: el.disabled === true,
        button: box(el),
        hit: hit ? { tag: hit.tagName, id: hit.id || "", cls: String(hit.className || "").slice(0, 40) } : null,
        hitInside: !!(hit && el.contains(hit)),
        stack: document.elementsFromPoint(x, y).slice(0, 6).map(box),
      };
    })()`,
  );
  return { first, settled };
}

/** Düğümün oturmuş merkezi (kaydırma sonrası son ölçü). */
async function centerOf(ctx, selector) {
  const aim = await aimAt(ctx, selector);
  return aim ? aim.settled : null;
}

/**
 * Tıkla ve BEKLENEN durumu doğrula. GERÇEK fare iki kez denenir (kaydırma oturmuş,
 * taze ölçüyle); olmazsa öğenin kendi `click()`i — hangisinin işlediği ölçülür.
 */
async function clickAndWait(ctx, selector, checkExpr, label, timeoutMs = 20_000) {
  const aim = await aimAt(ctx, selector);
  if (!aim) throw new Error(`düğüm yok: ${selector}`);
  await clickAt(ctx, aim.settled.x, aim.settled.y);
  try {
    return { method: "fare", aim, value: await until(ctx, checkExpr, 3_000, label) };
  } catch {
    const retry = await aimAt(ctx, selector);
    await clickAt(ctx, retry.settled.x, retry.settled.y);
    try {
      return { method: "fare-2", aim, retry, value: await until(ctx, checkExpr, 3_000, label) };
    } catch {
      await evalOne(ctx, `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (el) el.click(); return true; })()`);
      return { method: "click()", aim, retry, value: await until(ctx, checkExpr, timeoutMs, label) };
    }
  }
}

/** Pencere + düğme durumu. */
async function readModal(ctx) {
  return evalOne(
    ctx,
    `(() => {
      const modal = ${MODAL};
      const buttons = [...document.querySelectorAll(${JSON.stringify(CHOICE)})];
      const panel = modal.querySelector(".record-name-panel").getBoundingClientRect();
      return {
        hidden: modal.hidden === true,
        open: modal.dataset.open || "",
        title: String(document.getElementById("record-name-title")?.textContent || "").trim(),
        message: String(document.getElementById("record-name-msg")?.textContent || "").trim(),
        input: document.getElementById("record-name-input")?.value ?? "",
        panel: { width: Math.round(panel.width), height: Math.round(panel.height) },
        boxHidden: document.getElementById("record-name-choices").hidden,
        labels: buttons.map((b) => b.textContent),
        count: buttons.length,
        visible: buttons.filter((b) => b.getBoundingClientRect().height > 0).length,
      };
    })()`,
  );
}

/** Pencere DIŞINDAKİ tüm id'li alanların metin/değer izi (değişmezlik kanıtı). */
async function snapshotOutside(ctx) {
  return evalOne(
    ctx,
    `(() => {
      const modal = ${MODAL};
      const out = {};
      for (const el of document.querySelectorAll("[id]")) {
        if (el === modal || modal.contains(el)) continue;
        out[el.id] = ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)
          ? String(el.value ?? "")
          : String(el.textContent ?? "").trim().slice(0, 120);
      }
      return out;
    })()`,
  );
}

async function screenshot(ctx, file) {
  const { data } = await pageSend(ctx, "Page.captureScreenshot", { format: "png" });
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(data, "base64"));
  return file;
}

/** HÜKÜM — sayfa yalnız olgu toplar, karar burada. */
export function verdicts(m = {}) {
  const labels = Array.isArray(m.modal?.labels) ? m.modal.labels : [];
  const outsideDiff = Array.isArray(m.outsideDiff) ? m.outsideDiff : [];
  const key = (name) => String(name ?? "").trim().toLocaleLowerCase("tr");
  const has = (list, name) => (Array.isArray(list) ? list : []).some((n) => key(n) === key(name));
  return [
    {
      name: "paketlenmiş uygulama kanal sürümünde (kurulu kopya kanalla aynı bayt)",
      ok:
        !!m.version &&
        !!m.sha256 &&
        (m.exe?.installedCopy === false || m.sha256 === m.channelSha256),
      detail: `kanal sürümü ${m.version || "—"} · sha256 ${String(m.sha256 || "").slice(0, 12)}…${m.exe?.installedCopy === false ? ` (${m.exe.path})` : ` = kanal ${String(m.channelSha256 || "").slice(0, 12)}…`}`,
    },
    {
      name: "sayfa paketlenmiş masaüstü kabuğu (Vite değil)",
      ok: /tauri\.localhost/.test(String(m.pageUrl || "")) && m.native === true,
      detail: `${m.pageUrl || "—"} · native ${m.native}`,
    },
    {
      name: "izole %APPDATA% yürürlükte (operatörün klasörü değil)",
      ok: !!m.recordFolder && !!m.appdata && String(m.recordFolder).includes(String(m.appdata)),
      detail: `klasör: ${m.recordFolder || "—"}`,
    },
    {
      name: "OTURUM KAYDI katlaması KAPALI kaldı (düğme katlamaya bağlı değil)",
      ok: m.fold?.openBefore === false && m.fold?.openAfter === false,
      detail: `önce açık ${m.fold?.openBefore === true} · sonra açık ${m.fold?.openAfter === true} · katlama hiç açılmadı`,
    },
    {
      name: "kayıt başlat düğmesine KATLAMA KAPALIYKEN gerçek fare vurdu (vuruş alanı düğümede)",
      ok:
        m.fold?.openBefore === false &&
        m.startClick === "fare" &&
        m.startAim?.settled?.hitInside === true &&
        m.startAim?.settled?.disabled === false &&
        m.startAim?.settled?.width > 0 &&
        m.startAim?.settled?.height > 0,
      detail: `yol ${m.startClick || "—"} · nişan (${m.startAim?.settled?.x}, ${m.startAim?.settled?.y}) · düğme ${m.startAim?.settled?.width}×${m.startAim?.settled?.height} px · üstteki öğe ${m.startAim?.settled?.hitInside ? "düğme" : m.startAim?.settled?.hit?.id || "?"}`,
    },
    {
      name: "kayıt başlayınca yeni dosya İZOLE klasöre yazıldı",
      ok: Number(m.newRecording?.after) > Number(m.newRecording?.before),
      detail: `.bin sayısı ${m.newRecording?.before} → ${m.newRecording?.after} · yeni: ${m.newRecording?.file || "—"}`,
    },
    {
      name: "kayıt başlatınca isim penceresi EKRANDA ve EN ÜSTTE",
      ok: m.modal?.hidden === false && m.modal?.panel?.width > 0 && m.modal?.panel?.height > 0 && m.top?.inside === true,
      detail: `${m.modal?.panel?.width}×${m.modal?.panel?.height} px · başlık "${m.modal?.title || "—"}" · işaret noktası ${m.top?.tag || "?"}${m.top?.id ? `#${m.top.id}` : ""}`,
    },
    {
      name: "son adlar DÜĞME olarak görünüyor (en çok 8)",
      ok: labels.length > 0 && labels.length <= 8 && m.modal?.visible === labels.length && m.modal?.boxHidden === false,
      detail: `${labels.length} düğme (görünen ${m.modal?.visible}) · ${labels.join(" · ") || "yok"}`,
    },
    {
      name: "tarih-saat biçimli ad düğmesi YOK",
      ok: labels.every((l) => !STAMP_RE.test(l)),
      detail: labels.filter((l) => STAMP_RE.test(l)).join(" · ") || "0 eşleşme",
    },
    {
      name: "en son kullanılan ad EN BAŞTA (sıra beklenenle birebir)",
      ok: labels.length > 0 && JSON.stringify(labels) === JSON.stringify(m.expected || []),
      detail: `ilk "${labels[0] || "—"}" · beklenen ${(m.expected || []).join(" · ")}`,
    },
    {
      name: "GERÇEK tıklama YALNIZ isim girdisini doldurdu",
      ok:
        !!m.click?.target &&
        m.after?.input === m.click.target &&
        m.after?.hidden === false &&
        m.after?.open === "1" &&
        outsideDiff.length === 0 &&
        m.after?.message === m.modal?.message,
      detail: `düğme "${m.click?.target || "—"}" · vuruş düğmede ${m.click?.hitInside === true} · girdi "${m.after?.input || ""}" · pencere açık ${m.after?.hidden === false} · dış fark ${outsideDiff.length}`,
    },
    {
      name: "× ile ad listeden gizlendi (tercih depoya yazıldı)",
      ok:
        m.hide?.hitInside === true &&
        !has(m.hide?.afterHide?.labels, m.hide?.name) &&
        has(m.hide?.hiddenStore, m.hide?.name),
      detail: `gizlenen "${m.hide?.name || "—"}" · kalan ${m.hide?.afterHide?.count} düğme · depo ${(m.hide?.hiddenStore || []).join(" · ") || "—"}`,
    },
    {
      name: "gizlenen ad YENİDEN AÇILAN pencerede çıkmadı",
      ok:
        (m.secondTurn?.labels || []).length > 0 && !has(m.secondTurn?.labels, m.hide?.name),
      detail: `ikinci açılış: ${(m.secondTurn?.labels || []).join(" · ") || "düğme yok"}`,
    },
  ].map((c) => ({ ...c, ok: c.ok === true }));
}

async function main() {
  // Uygulama yoksa hüküm VERİLMEZ ve koşum hatası da DENMEZ: temiz atla.
  const skipped = skipReason(BIN);
  if (skipped) {
    console.log(`⏭️ atlandı: ${skipped} — ölçüm yapılmadı`);
    return;
  }
  const port = 9370 + Math.floor(Math.random() * 60);
  // Sürüm KANALDAN okunur: kurulu klasördeki manifest bayat olabilir (ölçüldü 0.4.600).
  const version = JSON.parse(readFileSync(join(CHANNEL, "manifest.json"), "utf8")).version;
  const sha256 = sha256Of(BIN);
  const channelSha256 = existsSync(join(CHANNEL, "Votex.exe")) ? sha256Of(join(CHANNEL, "Votex.exe")) : null;
  // Kurulu kopya kanal ikilisiyle aynı olmalı; başka derleme ölçülüyorsa bu kapı atlanır (yol yazılır).
  const installedCopy = /Program Files/i.test(BIN);
  if (installedCopy && sha256 !== channelSha256) {
    throw new Error("kurulu ikili kanal ikilisiyle aynı değil — sürüm uyuşmuyor");
  }

  const workDir = mkdtempSync(join(tmpdir(), "votex-kurulu-ad-"));
  const appdata = join(workDir, "appdata");
  const recordings = join(appdata, "Votex", "recordings");
  const profile = join(workDir, "webview2-profile");
  const expected = expectedChoices(libraryRows(REAL_RECORDINGS));
  if (expected.length < 2) throw new Error("operatörün kayıtlarında ad yok — düğme ölçülemez");

  const started = {};
  let client = null;
  let debug = null;
  let startClick = null;
  let foldAfter = null;
  try {
    mkdirSync(recordings, { recursive: true });
    if (existsSync(join(process.env.APPDATA || "", "DFT"))) {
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
    // Gerçek fare olayları öndeki/odaklı pencerede düğüme varır.
    await pageSend(ctx, "Page.bringToFront").catch(() => {});
    await pageSend(ctx, "Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    // Sınama bayrağı modüller YÜKLENMEDEN önce (kapı import anında kurulur).
    await pageSend(ctx, "Page.addScriptToEvaluateOnNewDocument", {
      source: "globalThis.__VOTEX_TEST_FEED__ = true;",
    });
    await pageSend(ctx, "Page.navigate", { url: "http://tauri.localhost/" });

    await until(ctx, `document.querySelectorAll("#votex-ray .vr-btn").length > 0`, 60_000, "ray");
    await until(ctx, `typeof globalThis.__votexTestConnect === "function"`, 20_000, "sınama kapısı");

    // LİSANS KAPISI geç açılabilir (0.4.830'da ölçüldü): 8 s izlenir, açılırsa kapatılır.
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
    // 0.4.834: BAŞLAT/DURDUR katlamanın DIŞINDA. Kanıt katlama KAPALIYKEN
    // toplanır: düğme boyanır ve gerçek tıklama düğmeye varır (0.4.833'te
    // tıklama alttaki tarama kartına gidiyordu). Katlama hiç açılmaz.
    const foldBefore = await evalOne(
      ctx,
      `(() => { const f = document.getElementById("live-record-fold"); return f ? { open: f.open === true, display: getComputedStyle(f).display } : null; })()`,
    );
    // Klasör satırının METNİ katlama kapalıyken de yazılır (panel her çizimde yazar).
    await until(ctx, `String(document.getElementById("live-record-library")?.textContent || "").includes(${JSON.stringify(appdata)})`, 10_000, "kayıt klasörü satırı");
    const libraryLine = await evalOne(ctx, `String(document.getElementById("live-record-library")?.textContent || "").trim()`);
    const recordFolder = libraryLine.replace(/^[^:]*:\s*/, "").split(" · ")[0];
    const bins = () => readdirSync(recordings).filter((f) => f.endsWith(".bin"));
    const binsBefore = bins();

    await evalOne(ctx, `globalThis.__votexTestConnect()`);
    try {
      startClick = await clickAndWait(ctx, "#btn-live-record-start", `!!(${MODAL} && ${MODAL}.hidden === false)`, "isim penceresi");
      // Katlama tıklamadan sonra da KAPALI kalmalı (düğme onu açmaz).
      foldAfter = await evalOne(ctx, `document.getElementById("live-record-fold")?.open === true`);
    } catch (error) {
      debug = await evalOne(
        ctx,
        `(() => ({
          start: (() => { const b = document.getElementById("btn-live-record-start"); return b ? { disabled: b.disabled === true, text: String(b.textContent || "").trim() } : null; })(),
          linkStatus: String(document.getElementById("bt-link-status")?.textContent || "").trim(),
          recordNote: String(document.getElementById("live-record-note")?.textContent || "").trim(),
          modalHidden: document.getElementById("record-name-modal")?.hidden,
          errors: (globalThis.__votexPageErrors || []).slice(0, 5),
        }))()`,
      ).catch(() => null);
      throw error;
    }
    console.log(`🔵 kayıt başlat: ${startClick.method} · nişan ${JSON.stringify(startClick.aim?.settled)}`);
    await until(ctx, `document.querySelectorAll(${JSON.stringify(CHOICE)}).length > 0`, 20_000, "hızlı ad düğmeleri");

    const modal = await readModal(ctx);
    // EN ÜST KATMAN: pencerenin ortasındaki gerçek öğe pencerenin içinde mi?
    const top = await evalOne(
      ctx,
      `(() => {
        const modal = ${MODAL};
        const r = modal.querySelector(".record-name-panel").getBoundingClientRect();
        const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return { inside: modal.contains(el), tag: el?.tagName || null, id: el?.id || "" };
      })()`,
    );
    const outsideBefore = await snapshotOutside(ctx);

    // GERÇEK fare: İKİNCİ düğme (ilk değil — düğmenin kendi adını yazdığı görülsün).
    const info = await evalOne(
      ctx,
      `(() => {
        const b = [...document.querySelectorAll(${JSON.stringify(CHOICE)})][1];
        if (!b) return null;
        b.scrollIntoView({ block: "center" });
        const r = b.getBoundingClientRect();
        const x = r.x + r.width / 2;
        const y = r.y + r.height / 2;
        const hit = document.elementFromPoint(x, y);
        return { label: b.textContent, x, y, hitInside: !!(hit && b.contains(hit)), hit: hit ? (hit.id || hit.tagName) : null };
      })()`,
    );
    if (!info) throw new Error("ikinci düğme yok");
    await clickAt(ctx, info.x, info.y);
    const after = await readModal(ctx);
    const outsideAfter = await snapshotOutside(ctx);
    const outsideDiff = Object.keys({ ...outsideBefore, ...outsideAfter })
      .filter((k) => outsideBefore[k] !== outsideAfter[k])
      .map((k) => ({ id: k, before: outsideBefore[k], after: outsideAfter[k] }));

    const binsAfter = bins();
    const newRecording = {
      before: binsBefore.length,
      after: binsAfter.length,
      file: binsAfter.find((f) => !binsBefore.includes(f)) || "",
    };

    const shot = join(ROOT, "reports/kayit/kurulu-isim-hizli-ad.png");
    await screenshot(ctx, shot);

    // GİZLE: ilk adın yanındaki "×" GERÇEK fareyle tıklanır → ad listeden düşer.
    const hideInfo = await evalOne(
      ctx,
      `(() => {
        const item = document.querySelector("#record-name-choices .record-name-choice-item");
        const b = item?.querySelector(".record-name-choice-hide");
        if (!b) return null;
        const r = b.getBoundingClientRect();
        const x = r.x + r.width / 2;
        const y = r.y + r.height / 2;
        const hit = document.elementFromPoint(x, y);
        return {
          name: item.querySelector(".record-name-choice")?.textContent || "",
          aria: b.getAttribute("aria-label") || "",
          x, y,
          hitInside: !!(hit && b.contains(hit)),
        };
      })()`,
    );
    if (!hideInfo) throw new Error("gizleme düğmesi yok");
    await clickAt(ctx, hideInfo.x, hideInfo.y);
    await sleep(300);
    const afterHide = await readModal(ctx);
    const hiddenStore = await evalOne(
      ctx,
      `(() => { try { return JSON.parse(localStorage.getItem("votex-ui-memory-v1") || "{}").hiddenRecordNames || []; } catch { return null; } })()`,
    );
    await screenshot(ctx, join(ROOT, "reports/kayit/kurulu-isim-hizli-gizle.png"));
    console.log(`🔵 gizlendi: "${hideInfo.name}" · kalan ${afterHide.count} düğme · depo ${JSON.stringify(hiddenStore)}`);

    // Pencereyi kapat ("Hayır"), kaydı durdur, YENİDEN BAŞLAT: ad penceresi
    // ikinci kez açılır — gizlenen ad burada düğme olmamalı (tercih kalıcı).
    const skip = await centerOf(ctx, "#btn-record-name-skip");
    await clickAt(ctx, skip.x, skip.y);
    await sleep(700);
    await clickAndWait(
      ctx,
      "#btn-live-record-stop",
      `String(document.getElementById("live-record-status")?.textContent || "").includes("durdur")`,
      "kayıt durdu",
      15_000,
    ).catch(() => null);
    await sleep(700);
    await clickAndWait(ctx, "#btn-live-record-start", `!!(${MODAL} && ${MODAL}.hidden === false)`, "ikinci isim penceresi", 20_000);
    await until(ctx, `document.querySelectorAll(${JSON.stringify(CHOICE)}).length > 0`, 20_000, "ikinci tur düğmeleri");
    const secondTurn = await readModal(ctx);
    await screenshot(ctx, join(ROOT, "reports/kayit/kurulu-isim-hizli-ikinci.png"));
    const skip2 = await centerOf(ctx, "#btn-record-name-skip");
    await clickAt(ctx, skip2.x, skip2.y);
    await sleep(800);
    const pageUrl = await evalOne(ctx, `String(location.href)`);
    const native = await evalOne(ctx, `Boolean(window.__TAURI_INTERNALS__)`);

    const measurement = {
      at: new Date().toISOString(),
      version,
      sha256,
      channelSha256,
      exe: { path: BIN, bytes: statSync(BIN).size, installedCopy },
      appdata,
      fold: { openBefore: foldBefore?.open ?? null, openAfter: foldAfter, display: foldBefore?.display ?? null },
      libraryLine,
      recordFolder,
      newRecording,
      hide: { name: hideInfo.name, aria: hideInfo.aria, hitInside: hideInfo.hitInside, afterHide, hiddenStore },
      secondTurn,
      seed,
      pageUrl,
      native,
      expected,
      modal,
      top,
      startClick: startClick.method,
      startAim: startClick.aim || null,
      startAimRetry: startClick.retry || null,
      click: { target: info.label, method: "fare", hitInside: info.hitInside, hit: info.hit },
      after,
      outsideDiff,
      screenshot: "reports/kayit/kurulu-isim-hizli-ad.png",
    };
    measurement.checks = verdicts(measurement);
    measurement.ok = measurement.checks.every((c) => c.ok);

    const json = join(ROOT, "reports/kayit/isim-hizli-secim-kurulu.json");
    writeFileSync(json, JSON.stringify(measurement, null, 2));
    console.log("");
    for (const check of measurement.checks) console.log(`${check.ok ? "✅" : "❌"} ${check.name} — ${check.detail}`);
    console.log(`📄 ölçüm: reports/kayit/isim-hizli-secim-kurulu.json`);
    console.log(`🖼️ ekran: reports/kayit/kurulu-isim-hizli-ad.png`);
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

function sha256Of(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
