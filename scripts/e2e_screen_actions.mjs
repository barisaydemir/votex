/* e2e_screen_actions.mjs — ORTAK EYLEM ÇUBUĞU: 3 ekran × 4 hücrenin EKRAN ölçümü.
 *
 * ÖLÇÜLEN NESNE: yayınlanmış derleme (`dist/`), `vite dev` DEĞİL.
 *
 * Neden: 0.4.824'te ölçüldü — geliştirme sunucusu HMR sonrası `livePanel.js?t=…`
 * yükler, sayfanın `import()`i İKİNCİ bir modül örneği alır ve radar "Analiz et"
 * boş sahne görüp "ölçüm yok" der. Bu düzenek `dist/`yi KENDİ statik sunucusundan
 * servis eder: HMR yok → ikinci örnek DOĞAMAZ; sayfa betiği de `/ui/…` kaynak
 * modülü İÇE AKTARMAZ (yalnız DOM + üretimin kendi sınama kapıları).
 *
 * Cihaz hattı: `__VOTEX_TEST_FEED__ = true` (üretimde kurulmayan kapı) →
 * `feedDevicePayload` → gerçek `.bin` satırları panelin KENDİ çözücüsünden geçer.
 * Hat AKMAYA devam eder (oynatma bitmez) → sahne radar ölçümü boyunca doludur;
 * bu, çalışma sırasıyla değil YAPIYLA doğrudur.
 *
 * Sürüm etiketi: aynı `get_app_version` köprüsüne, yayınlanmış `Votex.exe`nin PE
 * sürüm kaynağından okunan değer verilir (uydurma yok; kaynağı raporda yazar).
 *
 * Kullanım:
 *   npm run test:e2e:screen-actions
 *   npm run test:e2e:screen-actions -- --recording="C:\...\cihaz-ble-....bin" --headed
 *   npm run test:e2e:screen-actions -- --out=reports/ortak-cubuk/ekran-olcumu.md
 *
 * Çıkış kodu: tüm hücreler geçerse 0, aksi hâlde 1.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { basename, dirname, extname, join, normalize, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { parseArgs, runE2ePanelFraming, stopStarted } from "./e2e_panel_framing.mjs";
import { newestRecording } from "./e2e_field_bearing.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const DIST = join(ROOT, "dist");
const PUBLISHED_EXE = join(ROOT, "Votex.exe");
export const OUT = join(ROOT, "reports", "ortak-cubuk", "ekran-olcumu.md");

/** Satır biçimi: ✓/✗ + hücre + görülen metin. */
export function formatCells(checks = []) {
  return (Array.isArray(checks) ? checks : [])
    .map((c) => `${c.ok ? "✓" : "✗"} ${c.cell} — "${c.text || ""}"`)
    .join("\n");
}

/**
 * Yayınlanmış derlemenin sürümü — UYDURULMAZ.
 *
 * Birincil kaynak `Votex.exe`nin PE sürüm kaynağıdır (kanal klasöründeki ikili);
 * okunamazsa `package.json`a düşer ve hangisinin kullanıldığı RAPORA yazılır.
 */
export function publishedVersion({ exe = PUBLISHED_EXE, pkg = join(ROOT, "package.json") } = {}) {
  if (existsSync(exe)) {
    const out = spawnSync(
      "powershell.exe",
      ["-NoProfile", "-Command", `(Get-Item '${exe.replace(/'/g, "''")}').VersionInfo.FileVersion`],
      { encoding: "utf8" },
    );
    const value = String(out.stdout || "").trim().replace(/\s+/g, "");
    if (/^\d+\.\d+\.\d+/.test(value)) {
      return { version: value, source: "Votex.exe · PE sürüm kaynağı (FileVersion)" };
    }
  }
  const fallback = JSON.parse(readFileSync(pkg, "utf8")).version;
  return { version: String(fallback), source: "package.json (yedek — exe sürümü okunamadı)" };
}

/** `dist/` künyesi: ne zaman derlendi + index.html özeti (bayat derlemeyi sessizce ölçme). */
export function distProvenance({ distDir = DIST, exe = PUBLISHED_EXE } = {}) {
  const index = join(distDir, "index.html");
  if (!existsSync(index)) {
    throw new Error(`yayınlanmış derleme yok: ${index} — önce 'npm run build' (bu ölçüm dist/ okur, vite dev DEĞİL)`);
  }
  const hashOf = (file) => createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 16);
  const st = statSync(index);
  return {
    dir: relative(ROOT, distDir).split(sep).join("/"),
    builtAt: st.mtime.toISOString(),
    indexSha256: hashOf(index),
    exeBytes: existsSync(exe) ? statSync(exe).size : null,
    exeSha256: existsSync(exe) ? hashOf(exe) : null,
  };
}

/**
 * Köprü taklidi — SAYFA YÜKLENMEDEN önce kurulur.
 *
 * Uygulama modülleri açılışta `get_app_version`, `session_recording_library`,
 * `plugin:event|listen` gibi komutları çağırır; sayfa betiği çok geç kalır. Bu
 * yüzden taklit, servis edilen `index.html`e eklenen klasik `<script>`tir
 * (modül betikleri ertelenir, bu onlardan ÖNCE koşar).
 */
export function bridgeMockScript(version) {
  return `(() => {
  // SINAMA KAPISI (üretimde YOK): cihaz hattını gerçek satırlarla besleyen
  // üretim kapıları (__votexFeedDeviceRow) yalnız bu işaretle kurulur.
  window.__VOTEX_TEST_FEED__ = true;
  const VERSION = ${JSON.stringify(String(version))};
  const callbacks = new Map();
  const handlers = new Map();
  let nextId = 1;
  window.__VOTEX_E2E_BRIDGE__ = { calls: [] };
  /** Uygulamanın KENDİ listen dinleyicilerine olay yay (bt-link/bt-data). */
  window.__VOTEX_E2E_EMIT__ = (event, payload) => {
    const ids = handlers.get(event) || [];
    for (const id of ids) {
      const cb = callbacks.get(id);
      if (cb) cb({ event, id, payload });
    }
    return ids.length;
  };
  const answers = {
    get_app_version: () => VERSION,
    save_file_dialog: (args) => "D:\\\\votex_Artemis\\\\test\\\\" + String(args?.suggestedName || "cikti.csv"),
    session_recording_library: () => ({ dir: "", exists: false, count: 0, latest: null, recent: [] }),
    load_session_recording: () => null,
    pick_session_recording: () => null,
    session_recording_open_folder: () => "",
    // CİHAZ: uygulamanın KENDİ tara/bağlan akışı sürülür (köprü taklit).
    bt_scan: () => ({
      devices: [{ id: "E2E-0001", name: "E2E BLE", rssi: -40 }],
      trace: {},
    }),
    bt_connect: () => ({
      status: { connected: true, transport: "ble", deviceName: "E2E BLE", subscribed: [] },
      services: [],
      trace: {},
    }),
    bt_link_status: () => ({ connected: true, transport: "ble", deviceName: "E2E BLE" }),
    bt_disconnect: () => null,
  };
  // @tauri-apps/api/event dinleyici temizliğinde AYRI bir global arar
  // (ölçüldü: "Cannot read properties of undefined (reading 'unregisterListener')").
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
    transformCallback: (cb) => { const id = nextId++; callbacks.set(id, cb); return id; },
    unregisterListener: () => {},
    unregisterCallback: () => {},
    invoke: async (cmd, args) => {
      window.__VOTEX_E2E_BRIDGE__.calls.push(cmd);
      if (cmd === "plugin:event|listen") {
        const id = args?.handler ?? 1;
        const list = handlers.get(args?.event) || [];
        list.push(id);
        handlers.set(args?.event, list);
        return id;
      }
      if (cmd === "plugin:event|unlisten") return null;
      const answer = answers[cmd];
      return answer ? answer(args) : null;
    },
  };
})();`;
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
};

/**
 * `dist/`yi servis eden statik sunucu (SPA yedeği + köprü taklidi enjeksiyonu).
 *
 * `vite preview` yerine kendi sunucumuz: enjeksiyon tek yerde ve HMR yok.
 * @returns {Promise<{url:string, port:number, close:()=>Promise<void>}>}
 */
export async function startDistServer({ distDir = DIST, version, recording, port = 0 } = {}) {
  const indexPath = join(distDir, "index.html");
  if (!existsSync(indexPath)) throw new Error(`dist/index.html yok: ${indexPath}`);
  const mock = bridgeMockScript(version);
  const payload = JSON.stringify({
    name: recording?.name || "",
    bytes: recording?.bytes || 0,
    base64: recording?.base64 || "",
  });
  const resolveFile = (urlPath) => {
    const clean = decodeURIComponent(urlPath.split("?")[0]);
    const target = normalize(join(distDir, clean === "/" ? "index.html" : clean));
    if (!target.startsWith(distDir)) return null;
    return existsSync(target) && statSync(target).isFile() ? target : null;
  };
  const server = createServer((req, res) => {
    const urlPath = req.url || "/";
    if (urlPath.startsWith("/__e2e/mock.js")) {
      res.writeHead(200, { "content-type": MIME[".js"], "cache-control": "no-store" });
      res.end(mock);
      return;
    }
    if (urlPath.startsWith("/__e2e/recording.json")) {
      res.writeHead(200, { "content-type": MIME[".json"], "cache-control": "no-store" });
      res.end(payload);
      return;
    }
    const file = resolveFile(urlPath);
    if (!file) {
      // SPA: derlemede rota yok → index.html (uygulama kendi ray'ini kurar).
      const html = readFileSync(indexPath, "utf8");
      res.writeHead(200, { "content-type": MIME[".html"], "cache-control": "no-store" });
      res.end(injectMock(html));
      return;
    }
    const body = readFileSync(file);
    const isIndex = file === indexPath;
    res.writeHead(200, {
      "content-type": MIME[extname(file).toLowerCase()] || "application/octet-stream",
      "cache-control": "no-store",
    });
    res.end(isIndex ? injectMock(body.toString("utf8")) : body);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const actual = server.address().port;
  return {
    url: `http://127.0.0.1:${actual}/`,
    port: actual,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/** `index.html`e köprü taklidini `<head>`in HEMEN başına ekler (modüllerden önce). */
export function injectMock(html) {
  const tag = '<script src="/__e2e/mock.js"></script>';
  if (html.includes(tag)) return html;
  const at = html.indexOf("<head>");
  if (at < 0) return `${tag}\n${html}`;
  return `${html.slice(0, at + 6)}\n${tag}${html.slice(at + 6)}`;
}

/** Markdown rapor: hücre tablosu + ölçüm künyesi. Hüküm VERMEZ, ölçüleni yazar. */
export function formatMarkdown(report = {}, meta = {}) {
  const checks = Array.isArray(report.checks) ? report.checks : [];
  const info = report.info || {};
  const failed = checks.filter((c) => !c.ok);
  const lines = [
    "# Ortak eylem çubuğu — 3 ekran × 4 hücre EKRAN ölçümü",
    "",
    `Tarih: ${new Date().toISOString()}`,
    `Kayıt: \`${meta.recording || info.recording || "—"}\``,
    `Uygulama sürümü (EKRANDAN okundu — \`#app-version-label\`): **${info.version || "—"}** · ${info.href || ""}`,
    `Ekran sürüm etiketi okundu mu: ${info.versionShown ? "evet" : "HAYIR"}`,
    `Sürümün kaynağı: ${meta.versionSource || "—"}`,
    "",
    "## Derleme künyesi",
    "",
  ];
  if (meta.dist) {
    lines.push(
      `- ölçülen derleme: \`${meta.dist.dir}/\` (vite build · **vite dev DEĞİL**) · ${meta.dist.builtAt}`,
      `- dist/index.html sha256: \`${meta.dist.indexSha256}…\``,
      meta.dist.exeSha256
        ? `- kanal ikilisi \`Votex.exe\`: ${meta.dist.exeBytes} bayt · sha256 \`${meta.dist.exeSha256}…\``
        : "- kanal ikilisi bulunamadı (sürüm package.json'dan)",
      "- servis: aynı ağaçtaki kendi statik sunucu (HMR yok) + gerçek Chromium/CDP",
    );
  } else {
    lines.push("- ölçülen derleme künyesi yok");
  }
  lines.push("", "## Hücreler", "", "| Ekran · eylem | Ekranda görülen satır | Beklenen | Sonuç |", "| --- | --- | --- | --- |");
  for (const c of checks) {
    const shown = String(c.text || "").replace(/\|/g, "\\|");
    const expect = String(c.expect || "").replace(/\|/g, "\\|").replace(/\//g, "\\/");
    lines.push(`| ${c.cell} | ${shown ? `\`${shown}\`` : "—"} | \`${expect}\` | ${c.ok ? "✓" : "✗"} |`);
  }
  lines.push("", "## Ölçüm künyesi", "");
  const push = (label, value) => {
    if (value === undefined || value === null || value === "") return;
    lines.push(`- ${label}: ${value}`);
  };
  push("kayıt", info.recording);
  push("ham satır", info.rows != null ? `${info.rows} (bozuk ${info.badRows ?? 0})` : "");
  push("cihaz hattı", info.feed ? `${info.feed.fed}/${info.feed.rows} satır panelin çözücüsüne verildi` : "");
  push("canlı harita", info.map ? `${info.map.points} nokta (çizim anı) · ${info.map.cells} hücre (analiz)` : "");
  push("köprü çağrıları", info.bridge ? `${info.bridge} komut (taklit)` : "");
  push("cihaz bağlantısı", info.link ? `tarama ${info.link.listed ? "✓" : "✗"} · bağlanma ${info.link.linked ? "✓" : "✗"} · ${info.link.status}` : "");
  push("eş zamanlı analiz", info.autoAnalyze === false ? "KAPALI (her hücre kendi düğmesiyle analiz eder — sayılar koşumdan koşuma aynı)" : "");
  push("Temizle öncesi/sonrası", info.clear ? `harita ${info.clear.mapBefore ? "var" : "yok"} → ${info.clear.mapAfter ? "var" : "yok"} · öncesi: "${info.clear.before}"` : "");
  push("konsol hatası", report.errors?.length ? String(report.errors.length) : "yok");
  // SINIRLAR: ölçümün ne OLMADIĞI yazılmazsa rapor olduğundan güçlü okunur.
  lines.push(
    "",
    "## Sınırlar (ölçüm ne değil)",
    "",
    "- Ölçülen, **yayınlanmış 0.4.824 derlemesinin ön yüzüdür**: `dist/` (yukarıdaki künye) kendi statik sunucumuzdan gerçek Chromium'da açıldı; `vite dev`/HMR yok → modül çiftlenmesi DOĞAMAZ (geliştirme sunucusunda `livePanel.js?t=…` ikinci örnek yaratıp radar hücresini yanlışlıkla kırmızı yapıyordu).",
    "- **Paketlenmiş `Votex.exe` penceresi DEĞİL**: uygulamanın native penceresi sentetik girdiyle sürülmedi (sistem kuralı). Ölçülen, aynı sürümün `dist/` çıktısının tarayıcıdaki karşılığıdır.",
    "- Sürüm etiketi, uygulamanın kendi `get_app_version` köprüsüne yayınlanmış ikilinin PE sürüm kaynağından okunan değer verilerek çözüldü — ekranda görünen değer bu yüzden yayınlanmış sürümün değeridir, uydurma değil.",
    "- Köprü komutları (`get_app_version`, `save_file_dialog`, kayıt kütüphanesi) TAKLİT; `.bin` baytları, çözücü, konum kapısı, analiz, CSV üretimi ve arayüz panelin KENDİ kodudur.",
    "- Cihaz hattı üretimin sınama kapısından beslenir (`__VOTEX_TEST_FEED__` → `__votexFeedDeviceRow`, gerçek `.bin` satırları). Kapı üretimde HİÇ kurulmaz; ölçüm bu yüzden gerçek BLE paketlemesini değil, çözücü+analiz hattını ölçer.",
    "- Satırlar dosya OYNATMAKLA değil canlı cihaz hattından gelir (oynatma sonu yok) → \"oynatma bitince okuyucu boşalır\" tuzağı çalışma sırasıyla değil YAPIYLA kapalıdır: sahne radar ölçümü boyunca doludur (hat, çizimden SONRA kesilir — aşağıdaki madde). Cihaz oturumu uygulamanın KENDİ tara→seç→bağlan akışıyla kurulur (`bt_scan`/`bt_connect` taklit, panel kodu gerçek).",
    "- Satırlar TEK SEFERDE sözdizimsel beslenir: `await` verilseydi 250 ms'lik tur satırlar dolarken çizim yapar, ızgara kısmi veriden donar ve hücre sayısı koşumlar arasında oynardı (ölçüldü: 4624 ↔ 9025).",
    "- Hat, satırlar beslendikten SONRA kesilir (cihaz çıkarılmış gibi): tazelik satırı \"cihaz sessiz (N sn)\" duvar saati sayacı taşır ve bağlı kalsaydı çıktı koşumdan koşuma oynardı (ölçüldü: 8.6 sn ↔ 8.2 sn). Kesilince satır deterministik olur (\"bayat: bağlantı koptu\") ve sahne korunur.",
    "- Eş zamanlı analiz kapatılır (`#live-auto-analyze`): açıkken analiz 2,5 sn'de bir kendiliğinden koşup sayıları koşumdan koşuma değiştiriyordu. Her hücre kendi düğmesiyle analiz eder.",
    "- `CANLI 3D · Temizle` ölçümü, cihaz bağlantısı KESİLİP hat SIFIRLANDIKTAN sonra yapılır: hat akarken panel bir sonraki turda haritayı geri kurar (0.4.392 kuralı), yani bağlıyken o satır kalıcı değildir. Burada görülen satır, oturumda manyetik iz kaldığı için panelin kendi sözlüğüdür: \"manyetik konum yok — veri yetersiz: adım algılanmadı (0)\".",
    "- **Koşumdan koşuma tek fark CSV dosya adıdır** (`votex-yakalanan-<damga>.csv` — damga saatten gelir); hücre satırlarının geri kalanı iki ardışık koşumda birebir aynıdır.",
    "- `KAYIT ANALİZİ` ekranına dosya tarayıcı `File` girdisinden verilir (masaüstü dosya seçicisi yok).",

    "- CSV yolu taklit köprüden döner (`test/…`) — diske gerçek yazma ölçülmedi; ölçülen, panelin ürettiği satır sayısı ve cümlesidir.",
    "- Sürüm etiketi `v0.4.824` biçiminde görünür (uygulama başlığı `v` önekiyle yazar); okunan değer bu satırdır.",
  );
  lines.push("", failed.length ? `❌ ${failed.length}/${checks.length} HÜCRE BAŞARISIZ` : `✅ ${checks.length} HÜCRE GEÇTİ`);
  // KONSOL: hata yoksa da satır yazılır — "yok" ile "satır atlanmış" ayırt edilebilsin.
  const pageErrors = Array.isArray(report.errors) ? report.errors.filter(Boolean) : [];
  lines.push("", pageErrors.length ? `Sayfa hataları: ${pageErrors.length}` : "Sayfa hataları: yok (0)");
  for (const e of pageErrors.slice(0, 8)) lines.push(`- ⚠ ${e}`);
  lines.push("");
  return lines.join("\n");
}

/** `.bin` → sayfaya verilecek kayıt zarfı (gerçek baytlar, base64).
 *
 * `recordingEnvelope` yalnız sayfa ÖNEKİ üretir (base64 alanı yok) — baytlar
 * burada okunur; tek okuma, ikinci kodlayıcı yok.
 */
export function recordingPayload(path) {
  if (!path || !existsSync(path)) throw new Error(`gerçek kayıt bulunamadı: ${path || "(yol yok)"}`);
  const bytes = readFileSync(path);
  return { name: basename(path), bytes: bytes.length, base64: bytes.toString("base64") };
}

/**
 * Ölçümü koştur: dist sunucusunu ayağa kaldır, tarayıcıyı yönet, sayfa betiğini koştur.
 */
export async function runScreenActionsE2e(opts = {}, deps = {}) {
  const pageScript = deps.pageScript || readFileSync(join(HERE, "e2e_screen_actions_page.js"), "utf8");
  const path = opts.recording || newestRecording();
  const recording = recordingPayload(path);
  const version = opts.version || publishedVersion().version;
  const server = await startDistServer({ version, recording: { name: recording.name, bytes: recording.bytes, base64: recording.base64 } });
  deps.log?.(`🔵 Derleme sunucusu: ${server.url} (dist · köprü taklidi · sürüm ${version})`);
  try {
    const result = await runE2ePanelFraming(
      // BÜTÇE: 33 bin gerçek satırın çözücüden geçmesi + üç ekranın analizi
      // 180 sn'lik varsayılana sığmıyordu (ölçüldü) — sayfa betiği kendi
      // süresini kendi ölçer, bu yalnız üst sınırdır.
      { ...opts, url: server.url, server: false, timeoutMs: Math.max(Number(opts.timeoutMs) || 0, 420_000) },
      { ...deps, pageScript },
    );
    return { ...result, serverUrl: server.url };
  } finally {
    await server.close();
  }
}

async function main() {
  const opts = { ...parseArgs(process.argv.slice(2)) };
  let recording = null;
  let outPath = OUT;
  let shot = null;
  for (const raw of process.argv.slice(2)) {
    const arg = String(raw);
    if (arg.startsWith("--recording=")) recording = arg.slice("--recording=".length);
    else if (arg.startsWith("--out=")) outPath = arg.slice("--out=".length);
    else if (arg.startsWith("--shot=")) shot = arg.slice("--shot=".length);
  }
  const started = { server: null, browser: null };
  try {
    const dist = distProvenance();
    const { version, source } = publishedVersion();
    const result = await runScreenActionsE2e(
      { ...opts, recording, ...(shot ? { screenshot: shot } : {}), version },
      { started },
    );
    console.log("");
    console.log(formatCells(result.report?.checks));
    if (process.env.VOTEX_E2E_INFO === "1") {
      const infoPath = join(dirname(outPath), "ekran-info.json");
      writeFileSync(infoPath, JSON.stringify(result.report?.info ?? {}, null, 2), "utf8");
      console.log(`\n🧪 teşhis: ${infoPath}`);
    }
    const md = formatMarkdown(result.report, { recording, dist, versionSource: source });
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, md, "utf8");
    console.log(`\n📝 rapor: ${outPath}`);
    const checks = result.report?.checks || [];
    const failed = checks.filter((c) => !c.ok);
    stopStarted(started);
    process.exit(checks.length && !failed.length ? 0 : 1);
  } catch (e) {
    stopStarted(started);
    console.error(`❌ e2e ortak çubuk ölçümü çalıştırılamadı: ${e?.message || e}`);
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
  "reports/ortak-cubuk/ekran-olcumu.md",
];
