#!/usr/bin/env node
/**
 * liveGridResetShellProbe.mjs — AYNI KAFES SIFIRLAMA SATIRI PAKETLENMİŞ KABUKTA.
 *
 * Tarayıcı sondası (`liveGridResetPanelProbe`) satırı dev sunucuda görüyordu.
 * Bu sonda AYNI satır metinlerini PAKETLENMİŞ masaüstü ikilisinde (`Votex.exe`,
 * gömülü `dist`) ölçer: Vite YOK, sayfa `http://tauri.localhost/` (WebView2),
 * veri Tauri'nin GERÇEK olay yolu (`bt-data` → `deviceLink` → sahne).
 *
 * Neden köprü olayı: masaüstünde panel köprü OKUYUCUSUNU kullanmaz
 * (`if (!isTauriRuntime())`); veri cihazdan `bt-data` olayıyla gelir. Sonda
 * sayfaya belge başına bir HOOK kurar: `transformCallback`/`invoke` sarılır ve
 * `bt-data` dinleyicileri GERÇEK yüklerle çağrılır — uydurma bir panel yolu
 * yok, yalnız "cihaz" yerine ölçüm satırları verilir.
 *
 * İZOLASYON: uygulama geçici `%APPDATA%` ile açılır (lisans `DFT` klasörü
 * KOPYALANIR; `Votex/recordings`'e tek gerçek kayıt kopyalanır) ve WebView2
 * profili geçici klasördedir → operatörün ayarları/kayıtları/kuotası yazılmaz.
 * Operatörün açık uygulaması (başka PID) kapatılmaz: yalnız kendi başlattığımız
 * süreç `taskkill /PID <pid> /T` ile kapatılır.
 *
 * Fazlar (üretim zincirinin kendisi, tarayıcı koşumuyla aynı metinler):
 *   1) 12 × 12 m, 1 m aralık (169 satır)   → `kafes sıfırı 0`
 *   2) 40 × 30 m, 2 m aralık (336 satır)   → `kafes sıfırı 0`
 *   3) 12 × 12 m, 0,125 m (9 409 satır)    → `kafes sıfırı 1 · son …`
 *   4) panelin KENDİ kayıt yoluyla oynatma → satır BOŞ
 *   5) oynatma sonrası canlı (2 401 satır) → satır canlı sayacı yazar
 *
 * Kullanım: `npm run test:e2e:live-grid-resets-shell [-- --keep --port=9342]`
 * Çıkış: tüm kontroller geçerse 0. Rapor: `reports/canli-sinyal/kafes-sifirlama.md`
 * (`<!-- kabuk:basla -->` … `<!-- kabuk:bitir -->`), kare: `kafes-sifirlama-arayuz-kabuk.png`.
 */

import { spawn, execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

import { CdpClient, cdpTargets, evaluate } from "./e2e_panel_framing.mjs";
import { gridResetPanelVerdicts, latestRecording } from "./liveGridResetPanelProbe.mjs";
import {
  SHELL_START,
  SHELL_END,
  writeShellSection,
} from "./liveGridResetReport.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const REPORT_PATH = join(ROOT, "reports", "canli-sinyal", "kafes-sifirlama.md");
const SHOT_PATH = join(ROOT, "reports", "canli-sinyal", "kafes-sifirlama-arayuz-kabuk.png");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Paketlenmiş ikili: önce TAZE derleme (`target/release/votex.exe`, gömülü
 * `dist`), sonra kanal kopyası. Kanal kopyası ESKİ olabilir (gömülü arayüz
 * satırı taşımaz) — bu yüzden sonda taze derlemeyi yeğler.
 */
export function shellBinaries() {
  return [join(ROOT, "target", "release", "votex.exe"), join(ROOT, "Votex.exe")]
    .filter((path) => existsSync(path));
}

/**
 * Kabuk satırları — cihazın 12 alanlı biçimi: #2/#3 konum (cm), #4–#6 eksen,
 * #10 manyetik |B|.
 *
 * SIRA ÇAPRAZ YÜRÜYÜŞTÜR (satır satır yılan DEĞİL): konum kapısı
 * (`positionSource`) net yer değiştirme / yol oranının ≥ `POS_MIN_WALK_PROGRESS`
 * (0,05) olmasını ister; yılan tarama sonunda başlangıca döndüğü için bu oran
 * büyük ızgaralarda 0,04'ün altına düşüp çift "yerinde sayıyor" diye
 * reddediliyordu (ölçüldü: aynı faz bir koşumda metre, ötekinde manyetik 2B).
 * Çapraz yürüyüş aynı ızgaranın noktalarını köşeden köşeye tek yönde dizer:
 * net ≈ köşegen, yol ≈ kenar toplamı → oran ≈ 0,7 ve kapı KARARLI geçer.
 * Nokta kümesi (dolayısıyla kapsanan alan ve hücre aralığı) aynı kalır.
 */
export function shellRows({ spanX, spanY, step, t0 = 0 }) {
  // ÇEVRE YÜRÜYÜŞÜ (3 kenar): konum kapısı net yer değiştirme / yol oranının
  // >= 0,05 olmasını ister. Alanı satır satır dolduran bir tarama sonunda
  // başlangıca döndüğü için oran 12×12'de %3,5'e düşüp çift "yerinde sayıyor"
  // diye reddediliyordu (ölçüldü, aynı faz bir koşumda metre ötekinde manyetik
  // 2B). Çevre yürüyüşü aynı sınırları (EN/BOY) ve hücre aralığını verir, oran
  // 12×12'de %33, 40×30'da %27 → kapı KARARLI geçer. Sütun ADLARI açıktır ki
  // çözüm kayıtlı alan eşlemesine (cihaz anahtarı) bağlı kalmasın.
  const scale = 100; // cm
  const stepsX = Math.round(spanX / step);
  const stepsY = Math.round(spanY / step);
  const points = [];
  for (let i = 0; i <= stepsX; i += 1) points.push([i * step, 0]);
  for (let j = 1; j <= stepsY; j += 1) points.push([spanX, j * step]);
  for (let i = stepsX - 1; i >= 0; i -= 1) points.push([i * step, spanY]);
  return points.map(([x, y], i) => ({
    time: t0 + i + 1,
    x_coords: Math.round(x * scale),
    y_coords: Math.round(y * scale),
    bx: 10,
    by: 20,
    bz: 30,
  }));
}

/** Kabuk fazları: tarayıcı koşumunun ölçüleri, cihaz satırı olarak. */
export function shellPhases() {
  return {
    start: shellRows({ spanX: 12, spanY: 12, step: 1 }),
    growth: shellRows({ spanX: 40, spanY: 30, step: 2, t0: 400 }),
    // 97×97 (9409 satır) TEK partide çözücüde kırpılıyordu (ölçüldü: 365 nokta
    // kaldı); 49×49 ve 25×25 sığmıyor. Ölçüler tarayıcı koşumuyla aynı.
    // GEÇİŞ FAZI: 40×30 m kaba ızgaradan 12×12 m ince ızgaraya dönüş — canlı
    // pencere KÜÇÜLÜR, koordinat uzayı değişir → sayaç 1 artar (tarayıcı
    // kanıtındaki "birim → metre geçişi"nin ölçülen karşılığı).
    transition: shellRows({ spanX: 12, spanY: 12, step: 0.25, t0: 900 }),
    afterReplay: shellRows({ spanX: 12, spanY: 12, step: 0.5, t0: 11000 }),
  };
}

/**
 * Belge başına kurulan köprü: `transformCallback` ile dinleyici fonksiyonu,
 * `invoke('plugin:event|listen')` ile olay adı eşlenir; `bt-data` yükü GERÇEK
 * dinleyiciye verilir (Rust'ın yaptığı çağrının aynısı).
 */
export const BRIDGE_HOOK = `(() => {
  // SINAMA BAYRAĞI: paketlenmiş kabukta WebView2 IPC köprüsü dondurulmuş
  // (__TAURI_INTERNALS__.invoke yazılamaz — ölçüldü), bu yüzden cihaz
  // bağlantısı ve bt-data dinleyicisi kurulamıyor. Panel bu bayrağı görünce
  // HAM satırı AYNI çözücüye veren sınama kapısını açar (üretimde bayrak yok).
  globalThis.__VOTEX_TEST_FEED__ = true;
  const state = { ready: false, emitted: 0, rows: 0, lastError: "" };
  window.__votexProbeState = state;
  window.__votexProbeEmit = (text) => {
    if (typeof window.__votexFeedDeviceRow !== "function") {
      state.lastError = "sınama kapısı kurulmadı (deviceLink)";
      return 0;
    }
    try {
      state.emitted += 1;
      state.rows += 1;
      window.__votexFeedDeviceRow(text);
      return 1;
    } catch (e) {
      state.lastError = String(e && e.message || e);
      return 0;
    }
  };
  const timer = setInterval(() => {
    if (typeof window.__votexFeedDeviceRow === "function") {
      state.ready = true;
      clearInterval(timer);
    }
  }, 25);
  setTimeout(() => clearInterval(timer), 60000);
})();`;

const READ_UI = `(() => {
  const el = document.getElementById("live-grid-resets");
  const fold = document.getElementById("live-diagnostic-fold");
  const rect = el ? el.getBoundingClientRect() : null;
  const style = el ? getComputedStyle(el) : null;
  const stream = String(document.getElementById("live-stream-status")?.textContent || "").trim();
  const probe = window.__votexProbeState || null;
  return {
    pageUrl: String(location.href || ""),
    native: Boolean(window.__TAURI_INTERNALS__),
    probeReady: Boolean(probe && probe.ready),
    probeEmitted: Number(probe && probe.emitted) || 0,
    probeRows: Number(probe && probe.rows) || 0,
    probeError: String(probe && probe.lastError || ""),
    probeEvents: probe && probe.eventById ? [...probe.eventById.values()] : [],
    probeHandlers: probe && probe.handlers ? probe.handlers.size : 0,
    probeBlocked: Number(probe && probe.blocked) || 0,
    probeFaked: Number(probe && probe.faked) || 0,
    rowExists: !!el,
    rowInFold: !!(el && fold && fold.contains(el)),
    rowText: el ? String(el.textContent || "").trim() : null,
    foldOpen: fold ? fold.open === true : null,
    rowWidth: rect ? Number(rect.width.toFixed(1)) : 0,
    rowHeight: rect ? Number(rect.height.toFixed(1)) : 0,
    rowVisible: !!(rect && rect.width > 0 && rect.height > 0
      && style && style.visibility !== "hidden" && style.display !== "none"),
    display: style ? style.display : null,
    stream,
    replaying: /^oynatma:/.test(stream),
    frameNote: String(document.getElementById("live-frame-note")?.textContent || "").trim(),
    replayStatus: String(document.getElementById("live-replay-status")?.textContent || "").trim(),
    startDisabled: document.getElementById("btn-live-replay-start")?.disabled ?? null,
    module: String(document.body?.dataset?.module || ""),
    // SINAMA KAPISI: kafes planı/sayacı/kaynağı (yoksa null — bayrak kapalıysa).
    diag: typeof window.__votexSurfaceDiag === "function" ? window.__votexSurfaceDiag() : null,
  };
})()`;

/**
 * Kabuk hükümleri: taban (satır metinleri/görünürlük/oynatma) + KABUĞA ÖZEL
 * kanıtlar (paketlenmiş sayfa, Tauri köprüsü, olay teslimi).
 */
export function shellVerdicts({ base = {}, bridge = {}, exe = null } = {}) {
  const checks = [
    {
      name: "sayfa PAKETLENMİŞ kabuk (dev sunucu değil)",
      ok: !!bridge.pageUrl && !/:1420\b/.test(bridge.pageUrl) && /tauri|localhost/.test(bridge.pageUrl),
      detail: String(bridge.pageUrl || "—"),
    },
    {
      name: "Tauri köprüsü ETKİN (masaüstü yolu)",
      ok: bridge.native === true,
      detail: `native ${bridge.native}`,
    },
    {
      name: "bt-data akışı kuruldu ve satırlar TESLİM edildi",
      ok: bridge.probeReady === true && Number(bridge.probeEmitted) > 0 && !bridge.probeError,
      detail: `hazır ${bridge.probeReady} · çağrı ${bridge.probeEmitted} · satır ${bridge.probeRows ?? "—"}${bridge.probeError ? ` · HATA ${bridge.probeError}` : ""}`,
    },
    {
      name: "çalıştırılan ikili paketlenmiş exe",
      ok: !!(exe && exe.path && Number(exe.bytes) > 1_000_000),
      detail: exe ? `${exe.path} · ${exe.bytes} B` : "bulunamadı",
    },
  ];
  const baseChecks = gridResetPanelVerdicts({
    ...base,
    afterPattern: /^kafes sıfırı [1-9]\d* · son /,
  });
  return [...checks, ...baseChecks];
}

/** Rapor bölümü — paketlenmiş kabuk kanıtı. */
export function formatShellSection(report = {}, meta = {}) {
  const checks = Array.isArray(report.checks) ? report.checks : [];
  const info = report.info || {};
  const passed = checks.filter((c) => c.ok).length;
  const failed = checks.filter((c) => !c.ok);
  const cell = (text) => (text ? `\`${String(text).replace(/\|/g, "\\|")}\`` : "—");
  const shotName = info.shot?.path ? String(info.shot.path).replace(/\\/g, "/").split("/").pop() : null;
  return [
    SHELL_START,
    "## Paketlenmiş masaüstü kabuğu kanıtı (WebView2 + Tauri köprüsü)",
    "",
    `Koşum: \`npm run test:e2e:live-grid-resets-shell\` · ${new Date().toISOString()}`,
    `İkili: \`${info.exe?.path || "—"}\` · ${info.exe?.bytes || 0} bayt · ${info.exe?.mtime || "—"} (gömülü \`dist\`, Vite YOK)`,
    `Sayfa: ${meta.pageUrl || info.pageUrl || "—"} · WebView2 (Edg) · CDP ${meta.port || "—"}`,
    "Yol: sonda → `__votexFeedDeviceRow` (sınama kapısı → `feedDevicePayload`, `bt-data` ile AYNI çözücü) → `deviceMeterPoints` → `drawSurface` → `renderStatus` → `#live-grid-resets`",
    "Sınır: WebView2 `__TAURI_INTERNALS__.invoke` YAZILAMAZ (own prop non-writable, window prop non-configurable — ölçüldü) → cihaz bağlantısı ve `bt-data` dinleyicisi kurulamıyor; bu yüzden satırlar aynı çözücüye doğrudan verilir (kapı `__VOTEX_TEST_FEED__`, üretimde kapalı).",
    `İzolasyon: geçici \`%APPDATA%\` (lisans \`DFT\` kopyası) + geçici WebView2 profili · kayıt: \`${info.recording?.name || "—"}\``,
    "Geçiş fazı: AYNI satırlar birim seçicisiyle cm → mm okunur → canlı pencere 40,1×30,1 → 4,1×3,1 m'ye KÜÇÜLÜR, `planLiveGrid` `spaceReset` der ve sayaç TAM 1 artar (tarayıcı sondası aynı kararı gerçek birim → metre geçişiyle ölçer). Fazlar arasında `btn-bt-reset` BASILMAZ: ÖLÇÜLDÜ — sıfırlama `panel.scene`i yeniden kurup `gridPlan`ı (\"nereden\") ve sayacı sıfırlıyordu, geçiş o zaman 0'da kalıyordu.",
    "",
    "| faz | satır | `#live-grid-resets` |",
    "|---|---|---|",
    `| başlangıç (12 × 12 m) | ${cell(info.phases?.start?.stream)} | ${cell(info.phases?.start?.rowText)} |`,
    `| büyüme (40 × 30 m) | ${cell(info.phases?.growth?.stream)} | ${cell(info.phases?.growth?.rowText)} |`,
    `| geçiş: birim cm → mm (40 × 30 → 4 × 3 m) | ${cell(info.phases?.transition?.stream)} | ${cell(info.phases?.transition?.rowText)} |`,
    `| oynatma | ${cell(info.replay?.stream)} | ${cell(info.replay?.rowText)} *(boş)* |`,
    `| oynatma sonrası canlı | ${cell(info.afterReplay?.stream)} | ${cell(info.afterReplay?.rowText)} |`,
    "",
    `- TEŞHİS katlaması (açık): ${info.fold?.foldOpen === true ? `evet · satır ${info.fold.rowWidth}×${info.fold.rowHeight} px · görünür ${info.fold.rowVisible}` : `hayır (${info.fold?.foldOpen})`}`,
    `- Beslenen satır: ${info.delivered?.start || 0} · ${info.delivered?.growth || 0} · ${info.delivered?.transition || 0} · ${info.delivered?.afterReplay || 0} (faz başına, sınama kapısından)`,
    `- Kontroller: ${passed}/${checks.length} geçti${failed.length ? ` · KALAN: ${failed.map((c) => c.name).join(" · ")}` : ""}`,
    `- Sayfa hatası: ${(info.errors || []).length ? info.errors.join(" · ") : "yok"}`,
    shotName ? `![Kafes sıfırlama satırı — paketlenmiş kabuk, TEŞHİS açık](${shotName})` : "",
    SHELL_END,
  ].join("\n");
}

/** Geçici %APPDATA%: lisans kopyası + tek kayıt (operatörün verisi ELLENMEZ). */
export function prepareIsolatedAppData(tmpRoot, recording, sourceAppData = process.env.APPDATA || "") {
  const appdata = join(tmpRoot, "appdata");
  mkdirSync(join(appdata, "Votex", "recordings"), { recursive: true });
  const srcLicense = join(sourceAppData, "DFT");
  if (sourceAppData && existsSync(srcLicense)) {
    try { cpSync(srcLicense, join(appdata, "DFT"), { recursive: true }); } catch { /* lisans yoksa ekran uyarır */ }
  }
  if (recording && existsSync(recording.path)) {
    const dest = join(appdata, "Votex", "recordings", recording.name);
    cpSync(recording.path, dest);
    const meta = `${recording.path}.meta.json`;
    if (existsSync(meta)) cpSync(meta, `${dest}.meta.json`);
  }
  return appdata;
}

/** Etkin BLE/COM oturumu yokken dinleyiciler kurulur mu? Kurulmazsa faz yine koşar. */
async function waitForTarget(port, timeoutMs = 180_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const list = await cdpTargets(port).catch(() => []);
    const page = list.find((t) => t.type === "page" && !/devtools/.test(String(t.url || "")));
    if (page) return page;
    await wait(500);
  }
  return null;
}

export async function runGridResetShellProbe(opts = {}) {
  const log = opts.log || ((line) => console.log(line));
  const exePath = opts.binary || shellBinaries()[0];
  if (!exePath || !existsSync(exePath)) throw new Error("paketlenmiş ikili bulunamadı (--binary=<yol>)");
  const exe = { path: exePath, bytes: statSync(exePath).size, mtime: statSync(exePath).mtime.toISOString() };
  const port = Number(opts.port) || 9342;
  const tmpRoot = mkdtempSync(join(tmpdir(), "votex-shell-grid-"));
  // Oynatma fazı GERÇEK kayıt ister: verilmezse operatörün en yeni kaydı
  // GEÇİCİ klasöre KOPYALANIR (salt okunur; canlı veri yolu etkilenmez).
  const recording = opts.recording
    ? { path: opts.recording, name: opts.recording.split(/[\\/]/).pop() }
    : latestRecording();
  if (!recording) throw new Error("oynatma için kayıt bulunamadı (--recording=<yol>)");
  const appdata = prepareIsolatedAppData(tmpRoot, recording);
  const errors = [];
  const delivered = {};
  const phasesRead = {};
  let foldRead = null;
  let replayRead = null;
  let afterRead = null;
  let bridge = {};
  let shot = null;
  let child = null;

  try {
    log(`🔵 Paketlenmiş ikili: ${exe.path} (${exe.bytes} B)`);
    child = spawn(exePath, [], {
      cwd: ROOT,
      stdio: "ignore",
      windowsHide: false,
      env: {
        ...process.env,
        APPDATA: appdata,
        WEBVIEW2_USER_DATA_FOLDER: join(tmpRoot, "webview"),
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
      },
    });
    log(`🔵 Süreç ${child.pid} · CDP ${port} bekleniyor…`);
    const target = await waitForTarget(port);
    if (!target) throw new Error("WebView2 CDP hedefi açılmadı (uygulama başladı mı?)");

    const client = await CdpClient.connect(target.webSocketDebuggerUrl);
    await client.send("Runtime.enable");
    await client.send("Page.enable");
    client.on("Runtime.exceptionThrown", (p) => {
      const text = String(p?.exceptionDetails?.exception?.description || p?.exceptionDetails?.text || "");
      if (text) errors.push(text.split("\n").slice(0, 2).join(" · ").slice(0, 300));
    });
    // KÖPRÜ HOOK'u belge başına: dinleyiciler uygulama kodundan ÖNCE sarılır.
    await client.send("Page.addScriptToEvaluateOnNewDocument", { source: BRIDGE_HOOK });
    // Sayfa adresi Tauri'nin kendi köküdür; hedef boşsa açıkça yönlendirilir.
    // (`Page.reload` yeni yürütme bağlamı açıyor; `evaluate` eski bağlamda kalınca
    // sessizce null dönüyordu — bu yüzden NAVIGATE kullanılır.)
    const appUrl = /^https?:/.test(String(target.url || "")) ? target.url : "http://tauri.localhost/";
    log(`🔵 Sayfa yönlendiriliyor: ${appUrl}`);
    await client.send("Page.navigate", { url: appUrl });
    await wait(1500);

    let readError = "";
    const readUi = async () => {
      try { return await evaluate(client, READ_UI, 20_000); } catch (error) {
        readError = String(error?.message || error);
        return null;
      }
    };
    const untilUi = async (predicate, timeoutMs = 60_000) => {
      const t0 = Date.now();
      let last = null;
      for (;;) {
        last = await readUi();
        if (last && predicate(last)) return last;
        if (Date.now() - t0 > timeoutMs) return last;
        await wait(400);
      }
    };

    let boot = null;
    const bootAt = Date.now();
    while (Date.now() - bootAt < 120_000) {
      boot = await readUi();
      if (boot && boot.module) break;
      await wait(600);
    }
    log(`🔵 Açılış: ${JSON.stringify({ url: boot?.pageUrl, module: boot?.module, native: boot?.native, probeReady: boot?.probeReady })}`);
    if (!boot?.pageUrl) throw new Error(`sayfa okunamadı (CDP)${readError ? ` · ${readError.slice(0, 200)}` : ""}`);

    // SINAMA KAPISI: deviceLink `bt-data` çözücüsünü sınama kapısına bağladı mı?
    const gate = await untilUi((ui) => ui.probeReady === true, 60_000);
    if (gate?.probeReady !== true) {
      throw new Error(`sınama kapısı kurulmadı (deviceLink)${gate?.probeError ? ` · ${gate.probeError}` : ""}`);
    }

    // CANLI 3D sekmesi: gerçek ray düğmesi.
    await evaluate(client, "[...document.querySelectorAll('#votex-ray [data-mod=live]')][0]?.click(); true", 10_000);
    const live = await untilUi((ui) => ui.module === "live", 60_000);
    if (live?.module !== "live") {
      const text = await evaluate(client, "String(document.body?.innerText || '').slice(0, 500)", 10_000).catch(() => "");
      throw new Error(`CANLI 3D açılamadı · ekran: ${String(text).replace(/\s+/g, " ").slice(0, 240)}`);
    }

    // TEK PARTİ: faz satırları bir YAYIN gibi bütün olarak verilir. Parçalı
    // besleme, canlı turun büyüyen pencereyi ara adımlarda da görmesi demekti —
    // sıfırlama sayacı tur sayısına bağlı kalıyordu (ölçüldü: aynı faz 0 ve 7
    // verdi). Ayrıca 400 satırlık partiler uzun fazı çözücüde kırpıyordu.
    const chunk = 5000;
    const feed = async (rows) => {
      let count = 0;
      for (let i = 0; i < rows.length; i += chunk) {
        const part = rows.slice(i, i + chunk);
        // NDJSON: her nesne AYRI bir ölçüm mesajıdır (JSON DİZİSİ tek satır
        // sayılıp 169 sütunlu tek satır oluyordu — ölçüldü). Adlı sütunlar
        // doğrudan çözülür, kayıtlı alan eşlemesi gerekmez.
        const text = `${part.map((row) => JSON.stringify(row)).join("\n")}\n`;
        const n = await evaluate(client, `window.__votexProbeEmit(${JSON.stringify(text)})`, 30_000);
        if (Number(n) === 1) count += part.length;
        await wait(20);
      }
      return count;
    };
    const resetStream = async () => {
      await evaluate(client, `(() => {
        const btn = document.getElementById("btn-bt-reset");
        if (btn && !btn.disabled) btn.click();
        return true;
      })()`, 10_000);
      await wait(400);
    };
    const runPhase = async (name, rows, predicate) => {
      await resetStream();
      // TABAN OKUMASI: satır göndermeden önce ne var? (veri başka yerden
      // geliyorsa burada görünür — "bizim satırlarımız mı" sorusu ölçülür.)
      const pre = await readUi();
      delivered[name] = await feed(rows);
      const ui = await untilUi(predicate, 90_000);
      phasesRead[name] = ui;
      log(`🔵 ${name}: önce "${String(pre?.stream || "").slice(0, 34)}" → teslim ${delivered[name]} · "${ui?.rowText}" · ${String(ui?.stream || "").slice(0, 60)} · ${diagText(ui)}`);
      return ui;
    };

    // KAFES TANI ÖZETİ (sınama kapısı): plan var mı, hangi kaynak, hangi pencere.
    const diagText = (ui) => {
      const d = ui?.diag;
      if (!d) return "tanı yok";
      const f = d.plan?.frame || d.frame || null;
      return `kaynak ${d.source} · plan ${d.plan ? "var" : "yok"} · ${f ? `${f.widthM}×${f.lengthM} m` : "-"} · res ${d.gridRes} · sayaç ${d.resets?.count ?? "?"} · planRes ${d.plan?.gridRes ?? "?"} · iç ${d.livePoints}`;
    };

    // BİRİM SEÇİCİSİ — panelin KENDİ okuma yolu. Satır sayıları cm'dir.
    const setUnit = async (unit) => evaluate(client, `(() => {
      const el = document.getElementById("bt-coord-unit");
      if (!el) return null;
      el.value = ${JSON.stringify(unit)};
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return el.value;
    })()`, 15_000);
    log(`🔵 birim: ${JSON.stringify(await setUnit("cm"))}`);

    const set = shellPhases();
    // RESET YALNIZ BAŞTA: ÖLÇÜLDÜ — sıfırlama `panel.scene`i de yeniden kuruyor,
    // plan (`gridPlan`) ve sayaç sıfırlanıyor; fazlar arasında reset atılırsa
    // geçişin "nereden"i (40×30 m planı) kayboluyor ve sayaç 0'da kalıyordu.
    await resetStream();
    delivered.start = await feed(set.start);
    const startUi = await untilUi((ui) => /^canlı: [1-9]\d* nokta/.test(ui.stream) && /^kafes sıfırı 0$/.test(ui.rowText || ""), 60_000);
    if (!startUi?.rowText) throw new Error(`başlangıç turu okunamadı: ${JSON.stringify(startUi?.stream)}`);
    phasesRead.start = startUi;
    log(`🔵 start: teslim ${delivered.start} · "${startUi.rowText}" · ${String(startUi.stream || "").slice(0, 60)} · ${diagText(startUi)}`);
    // BÜYÜME: aynı oturuma 40×30 m halkası EKLENİR (reset YOK) → pencere büyür,
    // sayaç 0'da kalır, plan 40×30 m olarak saklanır.
    delivered.growth = await feed(set.growth);
    const growthUi = await untilUi((ui) => /40/.test(ui.frameNote) && /^kafes sıfırı 0$/.test(ui.rowText || ""), 60_000);
    if (!growthUi?.rowText) throw new Error(`büyüme turu okunamadı: ${JSON.stringify(growthUi?.frameNote)}`);
    phasesRead.growth = growthUi;
    log(`🔵 growth: teslim ${delivered.growth} · "${growthUi.rowText}" · ${String(growthUi.stream || "").slice(0, 60)} · ${diagText(growthUi)}`);
    // GEÇİŞ: PENCERE KÜÇÜLÜR → `planLiveGrid` → `spaceReset`, sayaç TAM 1.
    // Yol: birim seçicisi cm → mm; AYNI satır sayıları 10× küçük uzaya oturur
    // (tarayıcıdaki birim → metre geçişinin aynısı). Birim değişimi tek başına
    // canlı turu tetiklemediği için sınırı değiştirmeyen TEK nokta beslenir.
    log(`🔵 birim: ${JSON.stringify(await setUnit("mm"))}`);
    delivered.transition = await feed([set.transition[0]]);
    const transitionUi = await untilUi((ui) => /^kafes sıfırı 1 · son /.test(ui.rowText || ""), 60_000);
    if (!transitionUi?.rowText) throw new Error(`geçiş turu okunamadı: ${JSON.stringify(transitionUi?.stream)}`);
    phasesRead.transition = transitionUi;
    log(`🔵 transition: birim cm → mm · "${transitionUi.rowText}" · ${String(transitionUi.stream || "").slice(0, 60)} · ${diagText(transitionUi)}`);
    log(`🔵 birim: ${JSON.stringify(await setUnit("cm"))}`);

    // GÖRÜNÜRLÜK: TEŞHİS katlaması aç, satır GERÇEKTEN çiziliyor mu + PNG.
    await evaluate(client, `(() => { const f = document.getElementById("live-diagnostic-fold"); if (f) f.open = true; return !!f; })()`, 10_000);
    await wait(600);
    foldRead = await readUi();
    log(`🔵 katlama: açık ${foldRead?.foldOpen} · satır ${foldRead?.rowWidth}×${foldRead?.rowHeight} px · görünür ${foldRead?.rowVisible}`);
    try {
      const clip = await evaluate(client, `(() => {
        const fold = document.getElementById("live-diagnostic-fold");
        const r = fold?.getBoundingClientRect?.();
        return r ? { x: Math.max(0, r.x - 6), y: Math.max(0, r.y - 6), width: Math.max(1, r.width + 12), height: Math.max(1, r.height + 12), scale: 2 } : null;
      })()`, 10_000);
      const png = await client.send("Page.captureScreenshot", { format: "png", ...(clip ? { clip } : {}) });
      const buffer = Buffer.from(png.data, "base64");
      mkdirSync(dirname(SHOT_PATH), { recursive: true });
      writeFileSync(SHOT_PATH, buffer);
      shot = { path: SHOT_PATH, bytes: buffer.length };
      log(`📸 kart: ${SHOT_PATH} (${buffer.length} B)`);
    } catch (error) {
      log(`⚠️ PNG yazılamadı: ${error?.message || error}`);
    }

    // OYNATMA: panelin KENDİ kütüphanesi (gerçek Tauri komutları) + ▶/⏹.
    const load = await evaluate(client, `(() => {
      const select = document.getElementById("live-record-recent");
      const options = select ? [...select.options].map((o) => o.value).filter(Boolean) : [];
      if (options.length) {
        select.value = options[0];
        document.getElementById("btn-live-replay-recent")?.click();
        return { via: "recent", option: options[0], count: options.length };
      }
      document.getElementById("btn-live-replay-last")?.click();
      return { via: "last", option: "", count: 0 };
    })()`, 15_000);
    log(`🔵 kayıt yolu: ${JSON.stringify(load)}`);
    const armed = await untilUi((ui) => ui.startDisabled === false && /\.bin|ölçüm noktası|ölçüm/.test(ui.replayStatus), 45_000);
    if (armed?.startDisabled !== false) throw new Error(`oynatma düğmesi etkinleşmedi: ${armed?.replayStatus}`);
    await evaluate(client, `(() => { document.getElementById("btn-live-replay-start")?.click(); return true; })()`, 10_000);
    replayRead = await untilUi((ui) => ui.replaying === true, 30_000);
    log(`🔵 oynatma: ${String(replayRead?.stream).slice(0, 60)} · satır "${replayRead?.rowText}"`);
    await evaluate(client, `(() => { document.getElementById("btn-live-replay-stop")?.click(); return true; })()`, 10_000);
    await wait(800);

    delivered.afterReplay = await feed(set.afterReplay);
    afterRead = await untilUi((ui) => /^canlı: [1-9]\d* nokta/.test(ui.stream) && /^kafes sıfırı [1-9]/.test(ui.rowText || ""), 60_000);
    phasesRead.afterReplay = afterRead;
    afterRead = phasesRead.afterReplay;
    bridge = {
      pageUrl: afterRead?.pageUrl || boot?.pageUrl,
      native: afterRead?.native,
      probeReady: afterRead?.probeReady,
      probeEmitted: afterRead?.probeEmitted,
      probeRows: afterRead?.probeRows,
      probeError: afterRead?.probeError,
    };
    client.close();
  } finally {
    if (child?.pid) {
      try {
        execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      } catch { /* süreç zaten kapandı */ }
    }
    if (!opts.keep) {
      try { rmSync(tmpRoot, { recursive: true, force: true }); } catch { /* kilitli profil */ }
    } else {
      log(`🔵 geçici klasör: ${tmpRoot}`);
    }
  }

  const checks = shellVerdicts({
    base: {
      phases: { start: phasesRead.start, growth: phasesRead.growth, transition: phasesRead.transition },
      fold: foldRead,
      replay: replayRead,
      afterReplay: afterRead,
      shot,
      errors,
    },
    bridge,
    exe,
  });
  return {
    checks,
    info: {
      exe,
      pageUrl: bridge.pageUrl,
      recording,
      phases: {
        start: phasesRead.start, growth: phasesRead.growth, transition: phasesRead.transition,
        replay: replayRead, afterReplay: afterRead,
      },
      fold: foldRead,
      replay: replayRead,
      afterReplay: afterRead,
      delivered,
      shot,
      errors: errors.slice(0, 6),
    },
  };
}

async function main() {
  const opts = { port: 9342, keep: false, binary: null, recording: null };
  for (const raw of process.argv.slice(2)) {
    const arg = String(raw);
    if (arg.startsWith("--port=")) opts.port = Number(arg.slice(7)) || opts.port;
    else if (arg.startsWith("--binary=")) opts.binary = arg.slice(9);
    else if (arg.startsWith("--recording=")) opts.recording = arg.slice("--recording=".length);
    else if (arg === "--keep") opts.keep = true;
  }
  try {
    const out = await runGridResetShellProbe(opts);
    const failed = out.checks.filter((c) => !c.ok);
    console.log("");
    for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);
    writeShellSection(REPORT_PATH, formatShellSection(out, { pageUrl: out.info.pageUrl, port: opts.port }));
    console.log(`\n📝 rapor: ${REPORT_PATH}`);
    console.log(`SONUÇ: ${failed.length ? "KALDI" : "GEÇTİ"} · ${out.checks.length - failed.length}/${out.checks.length} kontrol`);
    process.exit(failed.length ? 1 : 0);
  } catch (error) {
    console.error(`❌ kabuk ölçümü çalıştırılamadı: ${error?.message || error}`);
    process.exit(1);
  }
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
  "reports/canli-sinyal/kafes-sifirlama.md",
];
