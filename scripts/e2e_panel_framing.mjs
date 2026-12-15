/* e2e_panel_framing.mjs — HİBRİT panel bağlayıcılarının gerçek tarayıcı kontrolü.
 *
 * Ne yapar: Vite dev sunucusunu (gerekirse) ve bir Chromium'u ayağa kaldırır,
 * uygulamayı açar, `scripts/e2e_panel_framing_page.js` betiğini CDP
 * `Runtime.evaluate` ile SAYFA İÇİNDE koşturur ve dönen kontrol listesini basar.
 * Sayfa betiği paneli GERÇEK düğmelerden sürer (ray → HİBRİT, sürükle-bırak ile
 * girdi, 🚀 BAŞLAT, 🟡 İpuçları, 🗂 Katmanlar, dünya düğmeleri) ve kamera/kadraj/
 * sis durumunu sahnenin gerçek durumundan okur.
 *
 * Neden ayrı bir koşum: `npm run test:js` (vitest/node) DOM + WebGL kurmaz, bu
 * yüzden panel bağlayıcısı ve gerçek render yolu orada koşmaz. Bu kontrol
 * kullanıcının gördüğü arayüzden geçer.
 *
 * Kullanım:
 *   npm run test:e2e:panel              (Vite'ı ve tarayıcıyı kendi başlatır)
 *   npm run test:e2e:panel -- --url=http://localhost:1420/ --port=9333
 *   VOTEX_E2E_BROWSER="C:\\...\\chrome.exe" npm run test:e2e:panel
 *
 * Zaten açık bir Chromium'u kullanmak için `--no-launch` ver ve tarayıcıyı
 * `--remote-debugging-port=<port>` ile başlat. `--headed` tarayıcıyı görünür
 * açar (WebGL yazılım yedeği sorun çıkarırsa faydalıdır).
 *
 * Çıkış kodu: tüm kontroller geçerse 0, aksi hâlde 1.
 */

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

/* ── Saf yardımcılar (birim testli) ─────────────────────────────────── */

/** Argümanları oku: --url=…, --port=…, --no-launch, --no-server, --headed. */
export function parseArgs(argv = []) {
  const opts = {
    url: "http://localhost:1420/",
    port: 9333,
    launch: true,
    server: true,
    headed: false,
    timeoutMs: 180_000,
  };
  for (const raw of argv) {
    const arg = String(raw);
    if (arg.startsWith("--url=")) opts.url = arg.slice(6);
    else if (arg.startsWith("--port=")) {
      const p = Number(arg.slice(7));
      if (Number.isFinite(p) && p > 0) opts.port = p;
    } else if (arg.startsWith("--timeout=")) {
      const t = Number(arg.slice(10));
      if (Number.isFinite(t) && t > 0) opts.timeoutMs = t;
    } else if (arg.startsWith("--viewports=")) {
      const widths = arg.slice(12).split(",").map((w) => Number(w.trim())).filter((w) => Number.isFinite(w) && w > 0);
      if (widths.length) opts.viewports = widths;
    } else if (arg.startsWith("--screenshot=")) opts.screenshot = arg.slice(13);
    else if (arg === "--no-launch") opts.launch = false;
    else if (arg === "--no-server") opts.server = false;
    else if (arg === "--headed") opts.headed = true;
  }
  return opts;
}

/**
 * Chromium adayları (platforma göre). `VOTEX_E2E_BROWSER` her zaman kazanır.
 * @returns {string[]} var olan dosyalar (yoksa boş liste)
 */
export function browserCandidates(env = process.env, platform = process.platform) {
  const override = env.VOTEX_E2E_BROWSER || env.CHROME_PATH;
  if (override) return existsSync(override) ? [override] : [];
  const paths = [];
  if (platform === "win32") {
    const pf = env["ProgramFiles"] || "C:\\Program Files";
    const pf86 = env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const local = env.LOCALAPPDATA || "";
    paths.push(
      join(pf, "Google", "Chrome", "Application", "chrome.exe"),
      join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
      join(local, "Google", "Chrome", "Application", "chrome.exe"),
      join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
      join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
    );
  } else if (platform === "darwin") {
    paths.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    );
  } else {
    paths.push(
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/usr/bin/microsoft-edge",
    );
  }
  return paths.filter((p) => p && existsSync(p));
}

/** Sayfa betiğinin döndürdüğü raporu okunur satırlara çevir. */
/**
 * İzin durumunu 'prompt'a ZORLA ve DOĞRULA.
 *
 * Ölçüldü (0.4.755): `Browser.resetPermissions` WebView2'de "izinler
 * sıfırlandı" diye loglarken sayfa hâlâ `granted` okuyabiliyor — ardından
 * yapılan ölçüm cihaz yoluna düşüp dört sözleşmeyi bozuyordu. Bu yüzden açık
 * `Browser.setPermission(setting:"prompt")` + sayfadan durum okuma yapılır;
 * `prompt`a dönmezse çağıran ölçümü GEÇERSİZ sayar (uydurma A–E yazmaz).
 *
 * @returns {Promise<string>} sayfanın okuduğu son durum (`prompt` = temiz)
 */
export async function forcePermissionPrompt(client, {
  origin,
  pageEval,
  sessionId = null,
  log = () => {},
  timeoutMs = 6000,
} = {}) {
  const stateOf = async () => {
    try {
      const state = await pageEval(
        'navigator.permissions.query({name:"geolocation"}).then((s) => s.state).catch((e) => `hata: ${e && e.message || e}`)',
        5000,
      );
      return typeof state === "string" && state ? state : "yok";
    } catch {
      return "okunamadı";
    }
  };
  try {
    await client.send("Browser.setPermission", {
      permission: { name: "geolocation" },
      setting: "prompt",
      origin,
    }, sessionId);
  } catch (error) {
    log(`⚠ izin 'prompt'a ayarlanamadı: ${error?.message || error}`);
  }
  try {
    await client.send("Browser.resetPermissions", {}, sessionId);
  } catch {
    /* yok say: doğrulama aşağıda */
  }
  const t0 = Date.now();
  let state = await stateOf();
  while (state !== "prompt" && Date.now() - t0 < timeoutMs) {
    await new Promise((r) => setTimeout(r, 200));
    state = await stateOf();
  }
  return state;
}

export function summarize(report = {}) {
  const checks = Array.isArray(report.checks) ? report.checks : [];
  const failed = checks.filter((c) => !c.ok);
  const lines = checks.map((c) => `${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);
  return { checks, failed, lines, ok: checks.length > 0 && failed.length === 0 };
}

/** Sayfa raporunu insan okunur metne çevir (info + hatalar dahil). */
export function formatReport(report = {}) {
  const { lines, ok, failed } = summarize(report);
  const out = [...lines];
  const info = report.info || {};
  if (info.worlds && Object.keys(info.worlds).length) {
    out.push("", "Ölçümler:");
    if (info.fog) out.push(`  sis zarfı: ${info.fog.near} / ${info.fog.far} m`);
    if (info.cameraDistance) out.push(`  kamera uzaklığı: ${info.cameraDistance} m`);
    for (const [world, w] of Object.entries(info.worlds)) {
      const bits = [];
      if (typeof w.worstNdc === "number") bits.push(`|NDC|max=${w.worstNdc}`);
      if (typeof w.moved === "number") bits.push(`kamera=${w.moved} m`);
      if (w.empty) bits.push("çizilen katman yok");
      out.push(`  ${world}: ${bits.join(" · ") || "-"}`);
    }
  }
  const errors = Array.isArray(report.errors) ? report.errors.filter(Boolean) : [];
  if (errors.length) out.push("", `Sayfa hataları (${errors.length}):`, ...errors.slice(0, 5).map((e) => `  ⚠ ${e}`));
  out.push("", ok ? `✅ TÜM KONTROLLER GEÇTİ (${report.checks.length})` : `❌ ${failed.length} KONTROL BAŞARISIZ`);
  return out.join("\n");
}

/* ── CDP istemcisi ──────────────────────────────────────────────────── */

export async function cdpTargets(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/list`);
    if (!res.ok) return [];
    return await res.json();
  } catch {
    return [];
  }
}

export async function waitForTargets(port, timeoutMs) {
  const t0 = Date.now();
  for (;;) {
    const list = await cdpTargets(port);
    const page = list.find((t) => t.type === "page");
    if (page) return page;
    if (Date.now() - t0 > timeoutMs) return null;
    await new Promise((r) => setTimeout(r, 400));
  }
}

export async function waitForServer(url, timeoutMs) {
  const t0 = Date.now();
  for (;;) {
    try {
      const res = await fetch(url, { method: "GET" });
      if (res.ok) return true;
    } catch {
      /* sunucu henüz yok */
    }
    if (Date.now() - t0 > timeoutMs) return false;
    await new Promise((r) => setTimeout(r, 500));
  }
}

export class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    this.handlers = new Map();
  }

  /** Olay dinleyicisi (ör. `Fetch.requestPaused`) — oturum bilgisi de gelir. */
  on(method, handler) {
    const list = this.handlers.get(method) || [];
    list.push(handler);
    this.handlers.set(method, list);
  }

  static async connect(wsUrl) {
    const client = new CdpClient(wsUrl);
    client.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && client.pending.has(msg.id)) {
        const { res, rej } = client.pending.get(msg.id);
        client.pending.delete(msg.id);
        msg.error ? rej(new Error(JSON.stringify(msg.error))) : res(msg.result);
      } else if (msg.method) {
        client.events.push(msg);
        for (const handler of client.handlers.get(msg.method) || []) {
          try {
            handler(msg.params, msg);
          } catch {
            /* dinleyici hatası koşumu durdurmaz; sayfa betiği ölçer */
          }
        }
      }
    };
    await new Promise((res, rej) => {
      client.ws.onopen = res;
      client.ws.onerror = () => rej(new Error("CDP bağlantısı kurulamadı"));
    });
    return client;
  }

  send(method, params = {}, sessionId = undefined) {
    const mid = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(mid, { res, rej });
      this.ws.send(JSON.stringify({ id: mid, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {
      /* yok say */
    }
  }
}

export async function evaluate(client, expression, timeoutMs, sessionId = undefined) {
  const out = await Promise.race([
    client.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    }, sessionId),
    new Promise((_, rej) => setTimeout(() => rej(new Error("Runtime.evaluate zaman aşımı")), timeoutMs)),
  ]);
  if (out.exceptionDetails) {
    throw new Error(`sayfa betiği hata verdi: ${JSON.stringify(out.exceptionDetails.exception?.description || out.exceptionDetails)}`);
  }
  return out.result?.value;
}

/* ── Akış ───────────────────────────────────────────────────────────── */

/** Başlattığımız süreçleri kapat (yalnız KENDİ başlattıklarımız). */
export function stopStarted(started = {}, platform = process.platform) {
  for (const key of ["browser", "server"]) {
    const child = started?.[key];
    if (!child || child.killed) continue;
    try {
      if (platform === "win32" && child.pid) {
        spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      } else {
        child.kill();
      }
    } catch {
      /* yok say */
    }
  }
}

export async function runE2ePanelFraming(opts = parseArgs(process.argv.slice(2)), deps = {}) {
  const log = deps.log || ((line) => console.log(line));
  const pageScript = deps.pageScript || readFileSync(join(HERE, "e2e_panel_framing_page.js"), "utf8");
  // Süreç yaşam döngüsü çağıranda kalır: hata olsa da kapanabilsin.
  const started = deps.started || { server: null, browser: null };

  // 1) Dev sunucusu
  const url = opts.url;
  const reachable = await waitForServer(url, opts.server ? 1500 : 5000);
  if (!reachable) {
    if (!opts.server) throw new Error(`dev sunucusu yok ve --no-server verildi: ${url}`);
    log(`🔵 Vite dev sunucusu başlatılıyor: ${url}`);
    const child = spawn("npm", ["run", "dev:vite"], { cwd: ROOT, shell: true, stdio: "ignore", detached: false });
    started.server = child;
    if (!(await waitForServer(url, 60_000))) {
      try {
        child.kill();
      } catch {
        /* yok say */
      }
      throw new Error(`Vite dev sunucusu açılamadı: ${url}`);
    }
  } else {
    log(`🔵 Dev sunucusu hazır: ${url}`);
  }

  // 2) Tarayıcı + CDP hedefi
  let target = (await cdpTargets(opts.port)).find((t) => t.type === "page");
  if (!target) {
    if (!opts.launch) throw new Error(`CDP portunda sayfa yok (${opts.port}) ve --no-launch verildi`);
    const candidates = browserCandidates();
    if (!candidates.length) {
      throw new Error(
        "Chromium bulunamadı — VOTEX_E2E_BROWSER ile yol ver ya da tarayıcıyı "
        + `--remote-debugging-port=${opts.port} ile başlatıp --no-launch kullan`,
      );
    }
    const bin = candidates[0];
    const args = [
      `--remote-debugging-port=${opts.port}`,
      `--user-data-dir=${join(tmpdir(), `votex-e2e-${process.pid}`)}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--enable-unsafe-swiftshader",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--window-size=1400,900",
    ];
    if (!opts.headed) args.push("--headless=new");
    log(`🔵 Tarayıcı başlatılıyor: ${bin}${opts.headed ? "" : " (headless)"}`);
    started.browser = spawn(bin, [...args, url], { stdio: "ignore" });
    target = await waitForTargets(opts.port, 30_000);
    if (!target) {
      try {
        started.browser.kill();
      } catch {
        /* yok say */
      }
      throw new Error("tarayıcı açıldı ama CDP sayfası bulunamadı");
    }
  } else {
    log(`🔵 Var olan tarayıcıya bağlanıldı (port ${opts.port})`);
  }

  const client = await CdpClient.connect(target.webSocketDebuggerUrl);
  try {
    await client.send("Runtime.enable");
    await client.send("Page.enable");
    const targetUrl = target.url || "";
    if (targetUrl && !targetUrl.startsWith(url.replace(/\/$/, ""))) {
      log(`🔵 Sayfa açılıyor: ${url}`);
      await client.send("Page.navigate", { url });
      await new Promise((r) => setTimeout(r, 1500));
    }
    // Uygulama YÜKLENENE kadar bekle: CDP'ye bağlanmak sayfanın kurulduğu
    // anlamına gelmez (ölçüldü: ilk değerlendirme `rail=0` döndürdü ve
    // koşum "uygulama yüklenmedi" diye düştü — oysa sayfa ~1 sn sonra
    // hazırdı). Tek denemelik okuma, yavaş makinede/testte yanlış hata verir.
    const bootT0 = Date.now();
    let ready = null;
    while (Date.now() - bootT0 < 30_000) {
      try {
        ready = await evaluate(
          client,
          "({ ready: document.readyState, rail: document.querySelectorAll('#votex-ray .vr-btn').length })",
          15_000,
        );
      } catch {
        ready = null;
      }
      if (ready?.rail > 0) break;
      await new Promise((r) => setTimeout(r, 400));
    }
    if (!ready?.rail) {
      throw new Error(`uygulama yüklenmedi (rail düğmesi yok, readyState=${ready?.ready ?? "bilinmiyor"})`);
    }

    // Birden çok GENİŞLİK istendiyse gerçek pencereyi ölç (Emulation): dar panel
    // koşulu ancak viewport daraltılarak gerçeklenir — panel elementine inline
    // genişlik yazmak iç içe zarfları daraltmıyordu (ölçüldü: not 0 px kaldı).
    if (Array.isArray(opts.viewports) && opts.viewports.length) {
      const merged = { checks: [], info: { viewports: {} }, errors: [] };
      for (const width of opts.viewports) {
        await client.send("Emulation.setDeviceMetricsOverride", {
          width,
          height: opts.viewportHeight || 760,
          deviceScaleFactor: 1,
          mobile: false,
        });
        await new Promise((r) => setTimeout(r, 500));
        const rep = await evaluate(client, pageScript, opts.timeoutMs);
        const tag = `${width}px`;
        merged.info.viewports[tag] = rep?.info || {};
        for (const c of rep?.checks || []) merged.checks.push({ ...c, name: `[${tag}] ${c.name}` });
        for (const e of rep?.errors || []) merged.errors.push(`[${tag}] ${e}`);
      }
      await client.send("Emulation.clearDeviceMetricsOverride");
      return { report: merged, started };
    }

    const report = await evaluate(client, pageScript, opts.timeoutMs);
    // İsteğe bağlı ekran görüntüsü: sayfa betiği bitirdiği DURUMU çeker (görsel
    // kontrol için; ölçüm/karar değildir).
    if (opts.screenshot && report) {
      const shot = await client.send("Page.captureScreenshot", { format: "png" });
      mkdirSync(dirname(opts.screenshot), { recursive: true });
      writeFileSync(opts.screenshot, Buffer.from(shot.data, "base64"));
      log(`📸 ekran görüntüsü: ${opts.screenshot}`);
    }
    return { report, started };
  } finally {
    client.close();
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const started = { server: null, browser: null };
  try {
    const result = await runE2ePanelFraming(opts, { started });
    console.log("");
    console.log(formatReport(result.report));
    const { ok } = summarize(result.report);
    stopStarted(started);
    process.exit(ok ? 0 : 1);
  } catch (e) {
    stopStarted(started);
    console.error(`❌ e2e panel kadraj kontrolü çalıştırılamadı: ${e?.message || e}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
