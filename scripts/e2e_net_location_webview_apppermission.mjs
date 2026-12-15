/* e2e_net_location_webview_apppermission.mjs — #1: izin kararı UYGULAMANIN.
 *
 * 0.4.760 ölçümü: WebView2 istem göstermeden sessizce izin veriyordu. Bu koşum
 * yeni köprüyü GERÇEK WebView2'de (taze profil, Edg/158) üç modda sınar:
 *
 *   --mode=pending  Kullanıcı HİÇBİR ŞEY yapmaz: istek yanıtsız/askıda kalmalı,
 *                   izin `prompt` kalmalı — sessiz izin OLMAMALI. Uygulamanın
 *                   kendi istemi görünür olmalı (tarayıcı istemi değil).
 *   --mode=allow    Uygulama isteminde "İzin ver"e basılır: konum dönmeli,
 *                   izin `granted` olmalı.
 *   --mode=deny     "Engelle": istek kod 1 ile dönmeli, izin `denied` olmalı.
 *
 * Sunucu zaten koşuyor olmalı (`npm run dev:vite`) ve ikili YENİ derleme
 * olmalı (`cargo build`). Kullanım:
 *   node scripts/e2e_net_location_webview_apppermission.mjs --no-server --mode=pending
 * Çıkış: 0 ölçüldü · 2 ölçülemedi · 1 koşum hatası.
 */

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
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
import { parseWebviewProbeArgs, webviewEnv } from "./e2e_net_location_webview.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

/** Uygulama isteminin düğüm kimlikleri (geoPermissionPrompt.js ile aynı). */
export const APP_PROMPT_IDS = Object.freeze({
  root: "netkonum-perm-ask",
  text: "netkonum-perm-text",
  allow: "netkonum-perm-allow",
  deny: "netkonum-perm-deny",
});

export const APP_PERMISSION_MODES = Object.freeze(["pending", "allow", "deny"]);

/** Mod argümanı (saf; testli). */
export function parseAppPermissionArgs(argv = []) {
  const opts = { mode: "pending" };
  for (const raw of argv) {
    const arg = String(raw);
    if (arg.startsWith("--mode=")) {
      const mode = arg.slice(7);
      if (APP_PERMISSION_MODES.includes(mode)) opts.mode = mode;
    }
  }
  return opts;
}

/**
 * HÜKÜM — asıl sözleşme: kararı uygulama verir.
 *
 * `pending`: istem görünür + istek askıda + izin hâlâ `prompt`.
 * `allow`  : konum döndü + izin `granted`.
 * `deny`   : kod 1 + izin `denied`.
 */
export function appPermissionVerdict({
  mode,
  settled = null,
  promptVisible = false,
  permissionBefore = "unknown",
  permissionAfter = "unknown",
  pendingMs = null,
} = {}) {
  if (permissionBefore !== "prompt") {
    return { measured: false, verdict: `ölçüm geçersiz — başlangıç izni '${permissionBefore}'` };
  }
  const kind = settled?.kind || "yok";
  const code = Number.isFinite(Number(settled?.code)) ? Number(settled.code) : null;
  const detail = code !== null ? ` kod ${code}` : "";
  if (!promptVisible) {
    return { measured: false, verdict: "uygulama istemi görünmedi — karar kanıtı yok" };
  }
  if (mode === "pending") {
    if (settled) {
      const tag = kind === "position" ? " (sessiz izin)" : code === 1 ? " (sessiz ret)" : "";
      return { measured: false, verdict: `istem yanıtlanmadan istek '${kind}'${detail} ile döndü${tag}` };
    }
    if (permissionAfter !== "prompt") {
      return { measured: false, verdict: `istek askıdayken izin '${permissionAfter}' oldu` };
    }
    const secs = pendingMs === null ? "?" : Math.round(Number(pendingMs) / 1000);
    return {
      measured: true,
      verdict: `istem gösterildi, istek ${secs} s yanıtsız askıda kaldı — sessiz izin YOK`,
    };
  }
  if (mode === "allow") {
    if (kind !== "position") {
      return { measured: false, verdict: `izin verildi ama konum dönmedi ('${kind}'${detail})` };
    }
    if (permissionAfter !== "granted") {
      return { measured: false, verdict: `konum geldi ama izin '${permissionAfter}'` };
    }
    return { measured: true, verdict: "uygulama isteminde 'İzin ver' → konum döndü, izin granted" };
  }
  if (mode === "deny") {
    if (!(kind === "error" && code === 1)) {
      return { measured: false, verdict: `engelle beklenirdi; istek '${kind}'${detail} ile döndü` };
    }
    if (permissionAfter !== "denied") {
      return { measured: false, verdict: `kod 1 geldi ama izin '${permissionAfter}'` };
    }
    return { measured: true, verdict: "uygulama isteminde 'Engelle' → kod 1, izin denied" };
  }
  return { measured: false, verdict: `bilinmeyen mod '${mode}'` };
}

async function cdpVersion(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

async function main() {
  const opts = parseWebviewProbeArgs(process.argv.slice(2));
  const { mode } = parseAppPermissionArgs(process.argv.slice(2));
  if (!opts.jsonGiven) {
    opts.json = join("reports", "konum", `internet-konum-webview2-uygulama-izni-${mode}.json`);
  }
  const log = (line) => console.log(line);
  const workDir = mkdtempSync(join(tmpdir(), "votex-appperm-"));
  const started = { browser: null };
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
    profileDir = join(tmpdir(), `votex-appperm-profile-${process.pid}`);
    log(`🔵 ${opts.binary} · taze profil · mod '${mode}'`);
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
    for (let i = 0; i < 120; i += 1) {
      try {
        const count = await pageEval("document.querySelectorAll('#votex-ray .vr-btn').length", 5000);
        if (Number(count) > 0) break;
      } catch { /* yükleniyor */ }
      await new Promise((r) => setTimeout(r, 400));
    }
    await new Promise((r) => setTimeout(r, 1500));
    await pageEval('localStorage.removeItem("votex-net-konum-v1"); true', 5000);

    const readPermission = () => pageEval(
      'navigator.permissions.query({ name: "geolocation" }).then((s) => s.state).catch((e) => `hata: ${e && e.message || e}`)',
      5000,
    );
    const readProbe = async () => {
      const raw = await pageEval("JSON.stringify(window.__appPermProbe ?? null)", 5000);
      return raw ? JSON.parse(raw) : null;
    };
    const readPrompt = async () => {
      const raw = await pageEval(`(() => {
        const el = document.getElementById(${JSON.stringify(APP_PROMPT_IDS.root)});
        const textEl = document.getElementById(${JSON.stringify(APP_PROMPT_IDS.text)});
        return JSON.stringify({
          visible: !!(el && el.hidden === false),
          text: textEl ? textEl.textContent : "",
        });
      })()`, 5000);
      return raw ? JSON.parse(raw) : { visible: false, text: "" };
    };

    const permissionBefore = await forcePermissionPrompt(client, { origin, pageEval, log });
    log(`🔵 izin (önce): '${permissionBefore}'`);
    if (permissionBefore !== "prompt") {
      throw new Error(`izin 'prompt' değil ('${permissionBefore}') — koşum GEÇERSİZ`);
    }
    const promptBefore = await readPrompt();

    await pageEval(`(() => {
      window.__appPermProbe = { startedAt: Date.now(), settled: null };
      try {
        navigator.geolocation.getCurrentPosition(
          (position) => {
            window.__appPermProbe.settled = {
              kind: "position",
              ms: Date.now() - window.__appPermProbe.startedAt,
              timestamp: Number(position?.timestamp) || null,
            };
          },
          (error) => {
            window.__appPermProbe.settled = {
              kind: "error",
              ms: Date.now() - window.__appPermProbe.startedAt,
              code: Number(error?.code) || null,
              message: String(error?.message ?? ""),
            };
          },
          { enableHighAccuracy: false, timeout: 90000, maximumAge: 0 },
        );
      } catch (error) {
        window.__appPermProbe.settled = { kind: "threw", message: String(error?.message ?? "") };
      }
      return "started";
    })()`, 5000);
    log("🔵 istek başlatıldı · girdi verilmiyor");

    // Uygulama istemi görünene kadar bekle (en çok 15 s).
    let promptDuring = { visible: false, text: "" };
    for (let i = 0; i < 60; i += 1) {
      promptDuring = await readPrompt();
      if (promptDuring.visible) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    log(`🔵 uygulama istemi: görünür=${promptDuring.visible}${promptDuring.text ? ` · "${promptDuring.text}"` : ""}`);

    let settled = null;
    let pendingMs = null;
    if (mode === "pending") {
      // Hiçbir şeye basılmaz: 4 s ve 12 s'de hâlâ askıda olmalı.
      await new Promise((r) => setTimeout(r, 4000));
      const at4 = await readProbe();
      await new Promise((r) => setTimeout(r, 8000));
      settled = await readProbe();
      pendingMs = settled?.settled ? null : 12_000;
      log(`🔵 +4 s: ${JSON.stringify(at4?.settled ?? null)} · +12 s: ${JSON.stringify(settled?.settled ?? null)}`);
      settled = settled?.settled ?? null;
    } else {
      const buttonId = mode === "allow" ? APP_PROMPT_IDS.allow : APP_PROMPT_IDS.deny;
      const clicked = await pageEval(
        `(() => { const b = document.getElementById(${JSON.stringify(buttonId)}); if (!b) return false; b.click(); return true; })()`,
        5000,
      );
      if (!clicked) throw new Error(`uygulama istemi düğmesi yok: ${buttonId}`);
      log(`🔵 '${mode}' düğmesine basıldı`);
      for (let i = 0; i < 240 && !settled; i += 1) {
        const probe = await readProbe();
        settled = probe?.settled ?? null;
        if (!settled) await new Promise((r) => setTimeout(r, 250));
      }
    }
    const permissionAfter = await readPermission();
    const promptAfter = await readPrompt();
    log(`🔵 istek: ${JSON.stringify(settled)} · izin (sonra): '${permissionAfter}'`);

    const behavior = appPermissionVerdict({
      mode,
      settled,
      promptVisible: promptDuring.visible,
      permissionBefore,
      permissionAfter,
      pendingMs,
    });

    const payload = {
      at: new Date().toISOString(),
      url: opts.url,
      runtime: { browser: meta.Browser, userAgent: meta["User-Agent"] ?? null, mode: "launched" },
      origin,
      mode,
      permission: { before: permissionBefore, after: permissionAfter },
      settled,
      prompt: {
        visibleBefore: promptBefore.visible,
        visibleDuring: promptDuring.visible,
        visibleAfter: promptAfter.visible,
        text: promptDuring.text,
      },
      pendingMs,
      behavior,
      verdict: behavior.verdict,
      workDir,
    };
    mkdirSync(dirname(opts.json), { recursive: true });
    writeFileSync(opts.json, JSON.stringify(payload, null, 2));
    log(`📄 ölçüm dosyası: ${opts.json}`);
    log("");
    log(`📊 Hüküm: ${behavior.verdict}`);
    process.exitCode = behavior.measured ? 0 : 2;
  } catch (error) {
    console.error(`❌ uygulama izni koşumu çalıştırılamadı: ${error?.message || error}`);
    process.exitCode = 1;
  } finally {
    client?.close();
    if (started.browser) stopStarted({ browser: started.browser });
    if (profileDir) {
      try {
        rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
      } catch (error) {
        log(`⚠ geçici profil silinemedi: ${profileDir} — ${error?.message || error}`);
      }
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
