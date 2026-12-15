/* e2e_net_location_webview_prompt.mjs — WebView2 izin istemi GÖRÜNÜR MÜ?
 *
 * Soru (#1): uygulama `PermissionRequested` işleyicisi kaydetmezken WebView2
 * tarayıcı konumu için bir izin istemi gösteriyor mu — yoksa sessizce mi karar
 * veriyor?
 *
 * Ölçüm ÜÇ kanaldan:
 *   1. DAVRANIŞ (birincil): taze profilde izin durumu `prompt` iken
 *      `getCurrentPosition` 90 s zaman aşımıyla başlatılır ve HİÇBİR girdi
 *      verilmez. İstek kullanıcı etkileşimi olmadan konumla dönerse istem
 *      gösterilmemiş (sessiz izin); kod 1 ile dönerse sessiz ret; zaman
 *      aşımına (kod 3) düşerse karar VERİLEMEZ (istem görünmüş olabilir).
 *   2. GÖRSEL: istekten önce/sonra pencerenin KENDİ yüzeyi `PrintWindow` ile
 *      yakalanır ve Windows OCR ile okunur; yeni istem sözcükleri aranır.
 *      WebView2 yüzeyi örtülüyken boş çizilirse görsel kanal "ölçülemedi"
 *      kalır — bu, davranış kanıtını geçersiz kılmaz, ayrı raporlanır.
 *   3. PENCERE DÜRÜMÜ: Win32 üst/alt pencereler; yeni görünür pencere istem
 *      kanıtıdır.
 *
 * `--permission=prompt` (varsayılan) · `--permission=denied` (ret kontrolü;
 * izin katmanının gerçekten uygulandığını kanıtlar) · `--permission=none`
 * (hiç dokunma).
 *
 * Sunucu zaten koşuyor olmalı (önce `npm run dev:vite`, sonra bu betik).
 * Kullanım: node scripts/e2e_net_location_webview_prompt.mjs --no-server
 * Çıkış: 0 ölçüldü · 2 kararsız/ölçülemedi · 1 koşum hatası.
 * Dosya: reports/konum/internet-konum-webview2-izin-istemi.json
 */

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import {
  CdpClient,
  cdpTargets,
  evaluate,
  forcePermissionPrompt,
  stopStarted,
  waitForServer,
} from "./e2e_panel_framing.mjs";
import {
  parseWebviewProbeArgs,
  webviewEnv,
} from "./e2e_net_location_webview.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

/** İstem metninde geçen, sayfanın kendi metninde olmayan sözcükler. */
export const PROMPT_WORDS = Object.freeze([
  "allow",
  "block",
  "izin",
  "engelle",
  "eriş",
  "erişmek",
  "location",
  "konumunuzu",
  "konumunuza",
  "site",
]);

/** Koşum argümanları: izin modu (saf; testli). */
export function parsePromptProbeArgs(argv = []) {
  const opts = { permission: "prompt" };
  for (const raw of argv) {
    const arg = String(raw);
    if (arg.startsWith("--permission=")) {
      const mode = arg.slice(13);
      if (["prompt", "denied", "none"].includes(mode)) opts.permission = mode;
    }
  }
  return opts;
}

/** OCR metnini karşılaştırılabilir hâle getir (Türkçe bozuk harfler uzaya). */
export function normalizeLine(text) {
  return String(text)
    // `İ`.toLowerCase() "i" + birleşik nokta (U+0307) üretir; o nokta sözcüğü
    // bölerdi ("İZİN" → "i zi n"). Önce İ'yi I'ya çevir, sonra birleşik
    // işaretleri at — "izin" tek sözcük kalır.
    .replace(/İ/g, "I")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9çğıöşü ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** İki örnek arasında YENİ sözcükleri bul (taban − ölçüm). */
export function newWords(baselineLines = [], duringLines = []) {
  const base = new Set(baselineLines.join(" ").split(" ").filter(Boolean));
  const seen = new Set();
  const out = [];
  for (const line of duringLines) {
    for (const word of line.split(" ")) {
      if (!word || base.has(word) || seen.has(word)) continue;
      seen.add(word);
      out.push(word);
    }
  }
  return out;
}

/** Görsel kanıt: yeni istem sözcükleri / yeni görünür pencere var mı? */
export function visualVerdict({ baselineLines = [], duringLines = [], windowChange = false } = {}) {
  const contentSeen = baselineLines.length >= 5;
  const words = newWords(baselineLines, duringLines);
  const hits = words.filter((word) => PROMPT_WORDS.some((needle) => word.includes(needle)));
  return {
    contentSeen,
    shown: hits.length > 0 || windowChange,
    promptWords: hits,
    newWords: words,
  };
}

/**
 * DAVRANIŞ HÜKMÜ — asıl soru: kullanıcı hiçbir şeye basmadan istek ne oldu?
 *
 * `prompt` + konum        → istem GÖSTERİLMEDİ (sessiz izin)
 * `prompt` + kod 1        → istem GÖSTERİLMEDİ (sessiz ret)
 * `prompt` + kod 3        → KARARSIZ (istem görünmüş ama yanıtsız kalmış olabilir)
 * `denied` + kod 1        → KONTROL: ret gerçekten uygulandı
 */
export function behaviorVerdict({ permissionBefore, permissionAfter, settled } = {}) {
  const kind = settled?.kind || "yok";
  const code = Number.isFinite(Number(settled?.code)) ? Number(settled.code) : null;
  const ms = Number.isFinite(Number(settled?.ms)) ? Math.round(Number(settled.ms)) : null;
  const position = kind === "position";
  const denied = kind === "error" && code === 1;
  const timedOut = kind === "error" && code === 3;
  if (permissionBefore === "denied") {
    return denied
      ? { measured: true, verdict: "kontrol — ret uygulandı (kod 1)", ms }
      : { measured: false, verdict: `kontrol beklenmedik: ${kind}${code !== null ? ` (kod ${code})` : ""}`, ms };
  }
  if (permissionBefore !== "prompt") {
    return { measured: false, verdict: `ölçüm geçersiz — başlangıç izni '${permissionBefore}'`, ms };
  }
  if (position) {
    return {
      measured: true,
      verdict: "istem gösterilmedi — istek etkileşimsiz konumla döndü (sessiz izin)",
      ms,
      permissionAfter,
    };
  }
  if (denied) {
    return {
      measured: true,
      verdict: "istem gösterilmedi — istek etkileşimsiz kod 1 ile döndü (sessiz ret)",
      ms,
      permissionAfter,
    };
  }
  if (timedOut) {
    return {
      measured: false,
      verdict: "kararsız — istek zaman aşımına düştü; istem görünmüş ama yanıtsız kalmış olabilir",
      ms,
      permissionAfter,
    };
  }
  return {
    measured: false,
    verdict: `kararsız — istek '${kind}'${code !== null ? ` (kod ${code})` : ""} ile döndü`,
    ms,
    permissionAfter,
  };
}

/** Görünür üst pencerelerin özeti (dürümde "yeni pencere" kanıtı). */
export function visibleWindows(dump = {}) {
  const tops = Array.isArray(dump.winTops) ? dump.winTops : [];
  return tops
    .filter((win) => win?.visible && win.rect !== "" && !/,0x0$/.test(String(win.rect)))
    .map((win) => ({ pid: win.pid, text: win.text, cls: win.cls, rect: win.rect }))
    .sort((a, b) => String(a.text).localeCompare(String(b.text)));
}

/** Dürüm farkı: yeni görünür pencere var mı? */
export function windowChanged(before = [], after = []) {
  const key = (win) => `${win.pid}|${win.text}|${win.cls}|${win.rect}`;
  const base = new Set(before.map(key));
  return after.some((win) => !base.has(key(win)));
}

async function cdpVersion(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

function runPowerShell(script, args) {
  return new Promise((resolve) => {
    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, ...args],
      { cwd: ROOT },
    );
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => { out += String(chunk); });
    child.stderr.on("data", (chunk) => { err += String(chunk); });
    child.on("error", (error) => resolve({ code: -1, out, err: String(error?.message || error) }));
    child.on("close", (code) => resolve({ code, out, err }));
  });
}

async function captureWindow(pid, dir, tag) {
  const file = join(dir, `${tag}.png`);
  const res = await runPowerShell(join(ROOT, "scripts", "webview2_window_capture.ps1"),
    ["-ProcessId", String(pid), "-OutFile", file, "-Mode", "print"]);
  if (res.code !== 0 || !/ok=True/.test(res.out)) {
    return { ok: false, file: null, log: `${res.out}${res.err}`.trim() };
  }
  return { ok: true, file, log: res.out.trim() };
}

async function readWindowText(file, dir) {
  const out = join(dir, `${basename(file, ".png")}.ocr.json`);
  const res = await runPowerShell(join(ROOT, "scripts", "webview2_ocr.ps1"),
    ["-InFile", file, "-OutFile", out]);
  if (res.code !== 0 || !existsSync(out)) {
    return { ok: false, lines: [], log: `${res.out}${res.err}`.trim() };
  }
  const payload = JSON.parse(readFileSync(out, "utf8"));
  const lines = (payload.lines || [])
    .map((line) => normalizeLine(line.text))
    .filter(Boolean);
  return { ok: true, lines, log: res.out.trim() };
}

async function dumpWindows(pid, dir, tag) {
  const out = join(dir, tag);
  const res = await runPowerShell(join(ROOT, "scripts", "webview2_window_dump.ps1"),
    ["-ProcessId", String(pid), "-OutDir", out]);
  const file = join(out, "dump.json");
  if (!existsSync(file)) return { ok: false, tops: [], children: 0, log: `${res.out}${res.err}`.trim() };
  const dump = JSON.parse(readFileSync(file, "utf8"));
  const children = Array.isArray(dump.winChildren)
    ? dump.winChildren.filter((win) => win?.visible).length
    : 0;
  return { ok: true, tops: visibleWindows(dump), children, log: res.out.trim() };
}

async function measure(pid, dir, tag) {
  const shot = await captureWindow(pid, dir, tag);
  if (!shot.ok) return { ok: false, tag, lines: [], tops: [], children: 0, log: shot.log };
  const text = await readWindowText(shot.file, dir);
  const windows = await dumpWindows(pid, dir, `dump-${tag}`);
  return {
    ok: text.ok,
    tag,
    file: shot.file,
    lines: text.lines,
    tops: windows.tops,
    children: windows.children,
    log: `${shot.log} · ${text.log} · ${windows.log}`,
  };
}

async function waitSettled(pageEval, timeoutMs) {
  const t0 = Date.now();
  for (;;) {
    let settled = null;
    try {
      const raw = await pageEval("JSON.stringify(window.__promptProbe?.settled ?? null)", 5000);
      settled = raw ? JSON.parse(raw) : null;
    } catch {
      settled = null;
    }
    if (settled) return settled;
    if (Date.now() - t0 > timeoutMs) return null;
    await new Promise((r) => setTimeout(r, 250));
  }
}

async function main() {
  const opts = parseWebviewProbeArgs(process.argv.slice(2));
  const mode = parsePromptProbeArgs(process.argv.slice(2)).permission;
  if (!opts.jsonGiven) {
    opts.json = join("reports", "konum", "internet-konum-webview2-izin-istemi.json");
  }
  const started = { browser: null, server: null };
  const log = (line) => console.log(line);
  const workDir = mkdtempSync(join(tmpdir(), "votex-prompt-"));
  let client = null;
  let profileDir = null;
  try {
    if (!(await waitForServer(opts.url, opts.server ? 1500 : 5000))) {
      throw new Error(`dev sunucusu yok: ${opts.url} — önce npm run dev:vite`);
    }
    const binary = join(ROOT, opts.binary);
    if (!existsSync(binary)) {
      throw new Error(`masaüstü ikilisi yok: ${opts.binary} — önce cargo build`);
    }
    profileDir = join(tmpdir(), `votex-prompt-profile-${process.pid}`);
    log(`🔵 Masaüstü uygulaması: ${opts.binary} · taze profil · izin modu '${mode}'`);
    started.browser = spawn(binary, [], {
      cwd: ROOT,
      env: webviewEnv({ ...process.env, WEBVIEW2_USER_DATA_FOLDER: profileDir }, opts.port),
      stdio: "ignore",
    });
    let meta = null;
    for (let i = 0; i < 240 && !meta; i += 1) {
      meta = await cdpVersion(opts.port);
      if (!meta) await new Promise((r) => setTimeout(r, 250));
    }
    if (!meta) throw new Error("WebView2 açıldı ama CDP hazır değil");
    log(`🔵 WebView2: ${meta.Browser}`);

    client = await CdpClient.connect(meta.webSocketDebuggerUrl);
    const origin = new URL(opts.url).origin;
    let page = null;
    for (let i = 0; i < 150 && !page; i += 1) {
      const targets = await cdpTargets(opts.port);
      page = targets.find((t) => t.type === "page" && String(t.url).startsWith(origin)) || null;
      if (!page) await new Promise((r) => setTimeout(r, 400));
    }
    if (!page) throw new Error("WebView2 sayfa hedefi yok");
    const { sessionId } = await client.send("Target.attachToTarget", { targetId: page.id, flatten: true });
    const pageSend = (method, params) => client.send(method, params, sessionId);
    const pageEval = (expression, timeoutMs) => evaluate(client, expression, timeoutMs, sessionId);
    await pageSend("Page.enable");
    await pageSend("Runtime.enable");

    await pageSend("Page.navigate", { url: opts.url });
    const railReady = async () => {
      const t0 = Date.now();
      for (;;) {
        try {
          const count = await pageEval("document.querySelectorAll('#votex-ray .vr-btn').length", 5000);
          if (Number(count) > 0) return true;
        } catch { /* sayfa yükleniyor */ }
        if (Date.now() - t0 > 45_000) return false;
        await new Promise((r) => setTimeout(r, 400));
      }
    };
    if (!(await railReady())) throw new Error("taze sayfa yüklenmedi");
    await new Promise((r) => setTimeout(r, 1500));
    await pageEval('localStorage.removeItem("votex-net-konum-v1"); true', 5000);

    const readPermission = () => pageEval(
      'navigator.permissions.query({ name: "geolocation" }).then((s) => s.state).catch((e) => `hata: ${e && e.message || e}`)',
      5000,
    );
    let permissionBefore = await readPermission();
    if (mode === "prompt") {
      permissionBefore = await forcePermissionPrompt(client, { origin, pageEval, log });
    } else if (mode === "denied") {
      try {
        await client.send("Browser.setPermission", {
          permission: { name: "geolocation" },
          setting: "denied",
          origin,
        }, sessionId);
      } catch (error) {
        log(`⚠ izin 'denied'a ayarlanamadı: ${error?.message || error}`);
      }
      permissionBefore = await readPermission();
    }
    log(`🔵 izin (önce): '${permissionBefore}'`);
    if (permissionBefore !== mode && !(mode === "none")) {
      throw new Error(`izin '${mode}' değil ('${permissionBefore}') — koşum GEÇERSİZ`);
    }

    const pid = started.browser.pid;
    const baseline = await measure(pid, workDir, "taban");
    log(`🔵 taban: ${baseline.lines.length} OCR satırı · görünür üst pencere ${baseline.tops.length} · görünür alt ${baseline.children}`);

    await pageEval(`(() => {
      window.__promptProbe = { startedAt: Date.now(), settled: null };
      try {
        navigator.geolocation.getCurrentPosition(
          (position) => {
            window.__promptProbe.settled = {
              kind: "position",
              ms: Date.now() - window.__promptProbe.startedAt,
              timestamp: Number(position?.timestamp) || null,
            };
          },
          (error) => {
            window.__promptProbe.settled = {
              kind: "error",
              ms: Date.now() - window.__promptProbe.startedAt,
              code: Number(error?.code) || null,
              message: String(error?.message ?? ""),
            };
          },
          { enableHighAccuracy: false, timeout: 90000, maximumAge: 0 },
        );
      } catch (error) {
        window.__promptProbe.settled = { kind: "threw", message: String(error?.message ?? "") };
      }
      return "started";
    })()`, 5000);
    log("🔵 istek başlatıldı (bekliyor · tıklanmıyor)");

    await new Promise((r) => setTimeout(r, 2000));
    const duringFirst = await measure(pid, workDir, "istek-2s");
    log(`🔵 +2 s: ${duringFirst.lines.length} OCR satırı · görünür üst ${duringFirst.tops.length}`);

    await new Promise((r) => setTimeout(r, 1500));
    const duringSecond = await measure(pid, workDir, "istek-3.5s");
    log(`🔵 +3,5 s: ${duringSecond.lines.length} OCR satırı · görünür üst ${duringSecond.tops.length}`);

    log("🔵 istek sonucu bekleniyor (en çok 95 s)…");
    const settled = await waitSettled(pageEval, 95_000);
    const permissionAfter = await readPermission();
    log(`🔵 istek: ${JSON.stringify(settled)} · izin (sonra): '${permissionAfter}'`);

    const windowChange = windowChanged(baseline.tops, duringFirst.tops)
      || windowChanged(baseline.tops, duringSecond.tops);
    const visual = visualVerdict({
      baselineLines: baseline.lines,
      duringLines: [...duringFirst.lines, ...duringSecond.lines],
      windowChange,
    });
    const behavior = behaviorVerdict({ permissionBefore, permissionAfter, settled });

    const payload = {
      at: new Date().toISOString(),
      url: opts.url,
      runtime: { browser: meta.Browser, userAgent: meta["User-Agent"] ?? null, mode: "launched" },
      origin,
      mode,
      permission: { before: permissionBefore, after: permissionAfter },
      settled,
      baseline: {
        ocrLines: baseline.lines,
        windows: baseline.tops,
        visibleChildren: baseline.children,
      },
      during: {
        first: { atMs: 2000, ocrLines: duringFirst.lines, windows: duringFirst.tops, visibleChildren: duringFirst.children },
        second: { atMs: 3500, ocrLines: duringSecond.lines, windows: duringSecond.tops, visibleChildren: duringSecond.children },
      },
      visual,
      windowChange,
      behavior,
      verdict: behavior.verdict,
      workDir,
    };
    mkdirSync(dirname(opts.json), { recursive: true });
    writeFileSync(opts.json, JSON.stringify(payload, null, 2));
    log(`📄 ölçüm dosyası: ${opts.json}`);
    log("");
    log(`📊 Davranış: ${behavior.verdict} (${behavior.ms ?? "?"} ms)`);
    log(`📊 Görsel: içerik göründü=${visual.contentSeen} · istem sözcükleri=${visual.promptWords.join(", ") || "(yok)"}`);
    log(`📊 Yeni sözcükler: ${visual.newWords.slice(0, 24).join(", ") || "(yok)"}`);
    log(`📊 Pencere değişti: ${windowChange} · izin: '${permissionBefore}' → '${permissionAfter}'`);
    process.exitCode = behavior.measured ? 0 : 2;
  } catch (error) {
    console.error(`❌ izin istemi ölçümü çalıştırılamadı: ${error?.message || error}`);
    process.exitCode = 1;
  } finally {
    client?.close();
    if (started.browser) stopStarted({ browser: started.browser });
    if (profileDir) {
      try {
        rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
      } catch (error) {
        console.log(`⚠ geçici profil silinemedi: ${profileDir} — ${error?.message || error}`);
      }
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
