#!/usr/bin/env node
/* recordNameSegmentShellProbe.mjs — AD PENCERESİ + BÖLÜT ETİKETİ, PAKETLENMİŞ KABUKTA.
 *
 * Soru: (1) kayıt başlayınca "Kayda isim ver" penceresi GERÇEKTEN ekrana geliyor
 * mu, (2) "Hayır" tarih-saat adını DİSKE yazıyor mu, (3) listede "bölüt 2/3"
 * görünüyor mu?
 *
 * Nerede: gerçek masaüstü ikilisinde (`target/release/votex.exe`, gömülü `dist`,
 * Vite YOK) → sayfa `http://tauri.localhost/`, WebView2 + GERÇEK Rust komutları.
 *
 * Veri: operatörün `%APPDATA%\Votex\recordings` klasöründeki UYGULAMANIN KENDİ
 * ürettiği çok bölütlü oturum (varsayılan 3 bölüt → "bölüt 2/3") geçici bir
 * `%APPDATA%`ya KOPYALANIR. İzolasyon: geçici `%APPDATA%` (lisans `DFT` kopyası)
 * + geçici WebView2 profili; operatörün kayıtları/ayarları YAZILMAZ.
 *
 * Cihaz yok: paketlenmiş kabukta `__TAURI_INTERNALS__.invoke` dondurulmuş
 * (ölçüldü) → bağlantı kurulamıyor. Rust `link_record_start` TAŞIMA İSTEMİYOR
 * (yalnız dosya açar); bu yüzden sınama kapısı (`__VOTEX_TEST_FEED__`, üretimde
 * kapalı) bağlantı DURUMUNU işaretler — kayıt dosyası, ad penceresi ve ad
 * yazımı ÜRETİM kodudur. Rust bağlantısı (BLE bayt akışı) ölçülmez.
 *
 * Kullanım: npm run test:e2e:record-name [-- --keep --port=9355 --segments=3]
 * Çıkış: tüm kontroller geçerse 0, ölçüm yapılamadıysa 2, koşum hatası 1.
 * Ölçüm: reports/kayit/ad-penceresi-bolut-olcumu.json + ekran görüntüleri.
 */

import { spawn } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

import { CdpClient, cdpTargets, evaluate, stopStarted } from "./e2e_panel_framing.mjs";
import { webviewEnv } from "./e2e_net_location_webview.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Koşum argümanları (saf). */
export function parseArgs(argv = []) {
  const opts = {
    port: 9355,
    keep: false,
    segments: 3,
    // GERÇEK CİHAZ: sınama kapısı yerine gerçek COM/SPP bağlantısı kurulur.
    real: false,
    // Cihazın seri portu (yoksa port taraması veren portu seçer).
    devicePort: "",
    baud: 115200,
    // Ekran görüntüsü öneki (`<önek>-1-liste-bolut.png` …).
    shots: "pencere",
    binary: join("target", "release", "votex.exe"),
    source: join(process.env.APPDATA || "", "Votex", "recordings"),
    json: join("reports", "kayit", "ad-penceresi-bolut-olcumu.json"),
  };
  for (const raw of argv) {
    const arg = String(raw);
    if (arg.startsWith("--port=")) {
      const port = Number(arg.slice(7));
      if (Number.isFinite(port) && port > 0) opts.port = port;
    } else if (arg === "--keep") opts.keep = true;
    else if (arg === "--real") opts.real = true;
    else if (arg.startsWith("--device-port=")) opts.devicePort = arg.slice(14);
    else if (arg.startsWith("--baud=")) {
      const baud = Number(arg.slice(7));
      if (Number.isFinite(baud) && baud > 0) opts.baud = Math.round(baud);
    } else if (arg.startsWith("--shots=")) opts.shots = arg.slice(8);
    else if (arg.startsWith("--segments=")) {
      const n = Number(arg.slice(11));
      if (Number.isFinite(n) && n >= 2) opts.segments = Math.round(n);
    } else if (arg.startsWith("--binary=")) opts.binary = arg.slice(9);
    else if (arg.startsWith("--source=")) opts.source = arg.slice(9);
    else if (arg.startsWith("--json=")) opts.json = arg.slice(7);
  }
  return opts;
}

/**
 * Diskten bölütlü oturum seç: AYNI `sessionId`yi paylaşan `segments` dosya.
 * İstenen bölüt sayısı yoksa en çok bölütlü oturum (≥ 2) seçilir.
 *
 * @returns {{sessionId:string, entries:Array<{base:string,index:number,bytes:number}>}|null}
 */
export function pickSegmentSession(dir, segments = 3) {
  if (!dir || !existsSync(dir)) return null;
  const groups = new Map();
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".meta.json")) continue;
    let meta = null;
    try {
      meta = JSON.parse(readFileSync(join(dir, file), "utf8"));
    } catch {
      continue;
    }
    const sessionId = String(meta?.sessionId ?? "").trim();
    if (!sessionId) continue;
    const base = file.slice(0, -".meta.json".length);
    const list = groups.get(sessionId) || [];
    list.push({ base, index: Number(meta?.segmentIndex) || 0, bytes: Number(meta?.bytes) || 0 });
    groups.set(sessionId, list);
  }
  const usable = [...groups.entries()]
    .map(([sessionId, entries]) => ({
      sessionId,
      entries: entries.slice().sort((a, b) => a.index - b.index),
    }))
    .filter((g) => g.entries.length >= 2);
  const exact = usable.find((g) => g.entries.length === segments);
  if (exact) return exact;
  usable.sort((a, b) => b.entries.length - a.entries.length);
  return usable[0] || null;
}

/** Seçilen oturumun dosyalarını hedef klasöre kopyala (bin + meta). */
export function copySessionFiles(source, target, session) {
  const copied = [];
  for (const entry of session?.entries || []) {
    for (const suffix of [".bin", ".meta.json"]) {
      const from = join(source, `${entry.base}${suffix}`);
      if (!existsSync(from)) continue;
      const to = join(target, `${entry.base}${suffix}`);
      copyFileSync(from, to);
      copied.push({ file: `${entry.base}${suffix}`, bytes: statSync(to).size });
    }
  }
  return copied;
}

/** Seçenek/satır metinlerinden bölüt etiketlerini çıkar. */
export function segmentLabels(texts = []) {
  const out = [];
  for (const text of Array.isArray(texts) ? texts : []) {
    const match = String(text ?? "").match(/bölüt\s+(\d+)\/(\d+)/i);
    if (match) out.push({ index: Number(match[1]), total: Number(match[2]), text: String(text) });
  }
  return out;
}

/** Tarih-saat adı biçimi (`gg.aa.yyyy ss:dd`). */
export function stampName(text) {
  const match = String(text ?? "").match(/\b\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}\b/);
  return match ? match[0] : "";
}

/**
 * HÜKÜM — mantık TEK yerde; sayfa yalnız olgu toplar.
 * @param {object} m ölçüm nesnesi
 * @returns {Array<{name:string, ok:boolean, detail:string}>}
 */
export function verdicts(m = {}) {
  const labels = Array.isArray(m.labels) ? m.labels : [];
  const totals = new Set(labels.map((l) => l.total));
  const rows = Array.isArray(m.rowsAfter) ? m.rowsAfter : [];
  const pageUrl = m.runtime?.pageUrl ?? m.pageUrl ?? "";
  const native = m.runtime?.native ?? m.native;
  const nameRow = !!(m.name || "") && rows.some((row) => String(row).includes(m.name));
  // Ad ve bölüt AYNI satırda olmak zorunda değil: ad YENİ kaydın satırında,
  // bölüt kopyalanan oturumun satırlarında. İkisi de listede olmalı.
  const labelRow = rows.some((row) => /bölüt\s+\d+\/\d+/i.test(String(row)));
  return [
    {
      name: "sayfa PAKETLENMİŞ masaüstü kabuğu (Vite değil)",
      ok: !!pageUrl && /tauri\.localhost|^https?:\/\/(127\.0\.0\.1|localhost):\d+/.test(String(pageUrl)) && !/:1420\b/.test(String(pageUrl)) && native === true,
      detail: `${pageUrl || "—"} · native ${native}`,
    },
    {
      name: "izole %APPDATA% yürürlükte (operatörün klasörü değil)",
      ok: !!(m.recordFolder && m.appdata && String(m.recordFolder).includes(String(m.appdata))),
      detail: `klasör: ${m.recordFolder || "—"}`,
    },
    {
      name: "gerçek bölütlü oturum listede (bölüt n/n)",
      ok: labels.length >= 2 && totals.size === 1 && [...totals][0] === (m.segments || totals.size),
      detail: labels.map((l) => `bölüt ${l.index}/${l.total}`).join(" · ") || "etiket yok",
    },
    {
      name: "kayıt başlatınca isim penceresi EKRANDA",
      ok: m.modal?.visible === true && m.modal?.width > 0 && m.modal?.height > 0,
      detail: m.modal ? `görünür ${m.modal.visible} · ${m.modal.width}×${m.modal.height} px · başlık "${m.modal.title}"` : "pencere yok",
    },
    {
      name: "isim penceresi EN ÜST katmanda (görsel olarak önde)",
      ok: m.modalTop?.inside === true,
      detail: m.modalTop ? `işaret noktası: ${m.modalTop.tag || "?"}${m.modalTop.id ? `#${m.modalTop.id}` : ""}` : "ölçülmedi",
    },
    {
      name: "pencere metni Hayır'ın sonucunu yazıyor",
      ok: !!m.fallback && String(m.modal?.msg || "").includes("Hayır derseniz") && String(m.modal?.msg || "").includes(m.fallback),
      detail: `beklenen ad "${m.fallback || "—"}"`,
    },
    {
      name: "Hayır → tarih-saat adı DİSKE yazıldı",
      ok: !!m.fallback && String(m.diskName || "") === m.fallback,
      detail: `diskteki ad "${m.diskName || "—"}" · beklenen "${m.fallback || "—"}"`,
    },
    {
      name: "ad satırı operatöre yazıldı",
      ok: /tarih ve saatle/i.test(String(m.note || "")),
      detail: String(m.note || "—").slice(0, 160),
    },
    {
      name: "KAYIT listesinde AD + bölüt etiketi",
      ok: !!nameRow && !!labelRow,
      detail: nameRow ? "ad satırı var" : "ad satırı yok",
    },
    {
      name: "bölüt satırları EKRANDA görünür (başlık açıldı)",
      ok: m.segmentsVisible === true,
      detail: m.segmentsVisible ? "bölüt kutusu açık ve yüksekliği var" : "bölüt kutusu kapalı/görünmez",
    },
    // GERÇEK CİHAZ koşumunda iki ek hüküm: bağlantı ve akan veri.
    ...(m.real
      ? [
          {
            name: "GERÇEK CİHAZ: seri bağlantı kuruldu",
            ok: m.real.connected === true,
            detail: `${m.real.port || "—"} @ ${m.real.baud || "—"} · durum: ${m.real.status || "—"} · tarama: ${m.real.scan || "—"}`,
          },
          {
            name: "GERÇEK VERİ: yeni kayıt dosyası bayt taşıyor",
            ok: Number(m.real.recordBytes) > 0,
            detail: `${m.real.recordFile || "—"} · ${Number(m.real.recordBytes) || 0} bayt`,
          },
        ]
      : []),
  ];
}

/* ── CDP yardımcıları ───────────────────────────────────────────────── */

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
    await wait(200);
  }
}

async function clickSelector(ctx, selector) {
  const info = await evalOne(ctx, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return { ok: false, reason: "düğüm yok" };
    const fold = el.closest("details");
    if (fold && fold.open !== true) fold.open = true;
    el.scrollIntoView({ block: "center" });
    const r = el.getBoundingClientRect();
    return { ok: true, x: r.x + r.width / 2, y: r.y + r.height / 2, width: r.width, height: r.height, disabled: el.disabled === true };
  })()`);
  if (!info?.ok) return info;
  await pageSend(ctx, "Input.dispatchMouseEvent", { type: "mouseMoved", x: info.x, y: info.y });
  await pageSend(ctx, "Input.dispatchMouseEvent", { type: "mousePressed", x: info.x, y: info.y, button: "left", clickCount: 1 });
  await pageSend(ctx, "Input.dispatchMouseEvent", { type: "mouseReleased", x: info.x, y: info.y, button: "left", clickCount: 1 });
  return info;
}

/**
 * Tıkla ve BEKLENEN durumu doğrula. Önce gerçek fare olayı (`Input`), durum
 * değişmezse öğenin kendi `click()`i denenir — hangisinin işlediği ölçüme yazılır
 * (WebView2 yakınlaştırması fare koordinatını kaydırabiliyor).
 */
async function clickAndWait(ctx, selector, checkExpr, label, timeoutMs = 15_000) {
  const info = await clickSelector(ctx, selector);
  try {
    const value = await until(ctx, checkExpr, 3_000, label);
    return { method: "fare", info, value };
  } catch {
    const js = await evalOne(ctx, `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
    const value = await until(ctx, checkExpr, timeoutMs, label);
    return { method: js ? "click()" : "yok", info, value };
  }
}

async function scrollTo(ctx, selector) {
  await evalOne(ctx, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    const fold = el.closest("details");
    if (fold && fold.open !== true) fold.open = true;
    el.scrollIntoView({ block: "center" });
    return true;
  })()`);
}

async function screenshot(ctx, file) {
  const { data } = await pageSend(ctx, "Page.captureScreenshot", { format: "png" });
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(data, "base64"));
  return file;
}

/** En yeni `.bin` kaydı (`sinceMs` sonrası) — akan verinin ölçüsü. */
export function newestBin(dir, sinceMs = 0) {
  if (!dir || !existsSync(dir)) return { file: null, bytes: 0, atMs: 0 };
  let best = { file: null, bytes: 0, atMs: 0 };
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".bin")) continue;
    const full = join(dir, file);
    const at = statSync(full).mtimeMs;
    if (at < sinceMs || at <= best.atMs) continue;
    best = { file, bytes: statSync(full).size, atMs: at };
  }
  return best;
}

/**
 * GERÇEK CİHAZ BAĞLANTISI — sınama kapısı DEĞİL.
 *
 * Adımlar panelin kendi düğmeleriyle: taşıma = Seri port → ⟳ Portları Yenile →
 * ⚡ Tüm Portları Dene (gerçek bayt veren port+hızı seçer) → Bağlan. Düğmeler
 * gerçek fare olayıyla basılır. Bağlantı `#bt-link-status` "Bağlandı" satırıyla
 * doğrulanır — "bağlandı" iddiası ölçülen metinden gelir.
 */
async function connectRealDevice(ctx, opts, log) {
  const out = { transport: null, ports: [], scan: "", port: "", baud: 0, status: "", connected: false, error: "" };
  await evalOne(ctx, `(() => {
    const box = document.getElementById("bt-device-box");
    if (box) {
      const fold = box.closest("details");
      if (fold) fold.open = true;
      box.scrollIntoView({ block: "center" });
    }
    const t = document.getElementById("bt-transport");
    if (t) { t.value = "serial"; t.dispatchEvent(new Event("change", { bubbles: true })); }
    return true;
  })()`);
  out.transport = await evalOne(ctx, `document.getElementById("bt-transport")?.value || null`);
  await clickAndWait(
    ctx,
    `#btn-bt-port-refresh`,
    `document.querySelectorAll("#bt-port-list option").length > 1`,
    "port listesi",
    30_000,
  );
  out.ports = await evalOne(ctx, `[...document.querySelectorAll("#bt-port-list option")].map((o) => o.value).filter(Boolean)`);
  log(`🔵 taşıma: ${out.transport} · portlar: ${out.ports.join(", ") || "yok"}`);

  // TARAMA: port × 5 hız, gerçek bayt veren kombinasyonu SEÇER (oturum kurmaz).
  try {
    await clickAndWait(
      ctx,
      `#btn-bt-port-scan`,
      `String(document.getElementById("bt-port-probe")?.textContent || "").length > 0`,
      "port taraması",
      180_000,
    );
    out.scan = await evalOne(ctx, `String(document.getElementById("bt-port-probe")?.textContent || "")`);
    out.port = await evalOne(ctx, `String(document.getElementById("bt-port-list")?.value || "")`);
    out.baud = Number(await evalOne(ctx, `Number(document.getElementById("bt-baud")?.value || 0)`));
    log(`🔵 tarama: ${out.scan} · seçili ${out.port || "—"} @ ${out.baud || "—"}`);
  } catch (error) {
    out.error = `tarama: ${error?.message || error}`;
    log(`⚠ port taraması tamamlanmadı: ${out.error}`);
  }

  // Tarama port seçmediyse cihazın portunu doğrudan seç (operatörün bildiği port).
  const wanted = out.port || opts.devicePort || out.ports[0] || "";
  if (wanted) {
    await evalOne(ctx, `(() => {
      const list = document.getElementById("bt-port-list");
      if (list) { list.value = ${JSON.stringify(wanted)}; list.dispatchEvent(new Event("change", { bubbles: true })); }
      const baud = document.getElementById("bt-baud");
      if (baud) { baud.value = ${JSON.stringify(String(opts.baud))}; baud.dispatchEvent(new Event("change", { bubbles: true })); }
      return true;
    })()`);
    out.port = wanted;
    if (!out.baud) out.baud = opts.baud;
  }
  const ready = await evalOne(ctx, `(() => {
    const b = document.getElementById("btn-bt-connect");
    return { disabled: b ? b.disabled === true : null, port: document.getElementById("bt-port-list")?.value || "", baud: Number(document.getElementById("bt-baud")?.value || 0) };
  })()`);
  log(`🔵 BAĞLAN hazırlığı: ${JSON.stringify(ready)}`);
  if (ready.disabled) {
    out.error = out.error || "BAĞLAN düğmesi pasif (port seçilmedi)";
    return out;
  }

  // GERÇEK BAĞLANTI: panelin kendi düğmesi (gerçek fare olayı).
  try {
    await clickAndWait(
      ctx,
      `#btn-bt-connect`,
      // Panel bağlantı satırı "Bağlı: COM3 · seri · 115200" yazar ("Bağlandı"
      // yalnız durum satırında); ikisi de bağlantı kanıtıdır.
      `/Bağl/.test(String(document.getElementById("bt-link-status")?.textContent || "")) && !/Bağlı değil/.test(String(document.getElementById("bt-link-status")?.textContent || ""))`,
      "seri bağlantı",
      90_000,
    );
    out.connected = true;
  } catch (error) {
    out.error = out.error || `bağlantı: ${error?.message || error}`;
  }
  out.status = await evalOne(ctx, `String(document.getElementById("bt-link-status")?.textContent || "").trim()`);
  // Bağlantı satırı "Bağlı: …" ise oturum GERÇEKTEN açıldı (Rust durumu).
  if (/^Bağlı[:\s]/.test(out.status)) out.connected = true;
  out.port = await evalOne(ctx, `String(document.getElementById("bt-port-list")?.value || "")`) || out.port;
  out.baud = Number(await evalOne(ctx, `Number(document.getElementById("bt-baud")?.value || 0)`)) || out.baud;
  log(`🔴 CİHAZ: ${out.connected ? "BAĞLANDI" : "BAĞLANAMADI"} · ${out.port} @ ${out.baud} · "${out.status}"`);
  return out;
}

/** En yeni analiz notu (`<kayıt>.analysis.json`) — adı diske YAZILAN tek depo. */
export function newestAnalysisName(dir, sinceMs = 0) {
  if (!dir || !existsSync(dir)) return { file: null, name: "", atMs: 0 };
  let best = { file: null, name: "", atMs: 0 };
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".analysis.json")) continue;
    const full = join(dir, file);
    const at = statSync(full).mtimeMs;
    if (at < sinceMs || at <= best.atMs) continue;
    try {
      const note = JSON.parse(readFileSync(full, "utf8"));
      best = { file, name: String(note?.name ?? ""), atMs: at };
    } catch {
      /* bozuk not: ad okunamaz, "yazıldı" DENMEZ */
    }
  }
  return best;
}

/* ── Akış ───────────────────────────────────────────────────────────── */

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const started = { browser: null };
  let client = null;
  let workDir = null;
  let profileDir = null;
  const log = (line) => console.log(line);
  try {
    const binary = join(ROOT, opts.binary);
    if (!existsSync(binary)) throw new Error(`masaüstü ikilisi yok: ${opts.binary}`);
    const source = opts.source;
    const session = pickSegmentSession(source, opts.segments);
    if (!session) throw new Error(`bölütlü oturum yok: ${source}`);

    workDir = mkdtempSync(join(tmpdir(), "votex-record-name-"));
    const appdata = join(workDir, "appdata");
    const recordings = join(appdata, "Votex", "recordings");
    mkdirSync(recordings, { recursive: true });
    const licenseDir = join(process.env.APPDATA || "", "DFT");
    if (existsSync(licenseDir)) {
      try { cpSync(licenseDir, join(appdata, "DFT"), { recursive: true }); } catch { /* lisans yoksa demo */ }
    }
    const copied = copySessionFiles(source, recordings, session);
    profileDir = join(workDir, "webview2-profile");
    log(`🔵 İkili: ${opts.binary} · ${statSync(binary).size} B`);
    log(`🔵 Oturum: ${session.sessionId} · ${session.entries.length} bölüt · kopyalanan ${copied.length} dosya`);
    log(`🔵 Geçici APPDATA: ${appdata}`);

    started.browser = spawn(binary, [], {
      cwd: ROOT,
      env: webviewEnv({
        ...process.env,
        APPDATA: appdata,
        WEBVIEW2_USER_DATA_FOLDER: profileDir,
      }, opts.port),
      stdio: "ignore",
    });

    let meta = null;
    for (let i = 0; i < 240 && !meta; i += 1) {
      try {
        const res = await fetch(`http://127.0.0.1:${opts.port}/json/version`);
        if (res.ok) meta = await res.json();
      } catch { /* CDP henüz yok */ }
      if (!meta) await wait(250);
    }
    if (!meta) throw new Error("WebView2 açıldı ama CDP hazır değil");
    log(`🔵 WebView2: ${meta.Browser}`);

    client = await CdpClient.connect(meta.webSocketDebuggerUrl);
    let page = null;
    for (let i = 0; i < 150 && !page; i += 1) {
      page = (await cdpTargets(opts.port)).find((t) => t.type === "page") || null;
      if (!page) await wait(300);
    }
    if (!page) throw new Error("WebView2 sayfa hedefi yok");
    const { sessionId } = await client.send("Target.attachToTarget", { targetId: page.id, flatten: true });
    const ctx = { client, sessionId };
    await pageSend(ctx, "Page.enable");
    await pageSend(ctx, "Runtime.enable");
    // GERÇEK FARE: pencere önde ve odaklı değilse `Input` olayları düğüme
    // varmaz (0.4.830 koşumunda tıklamalar bu yüzden `click()`e düştü).
    await pageSend(ctx, "Page.bringToFront").catch(() => {});
    await pageSend(ctx, "Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    // SINAMA BAYRAĞI modüller YÜKLENMEDEN önce: sınama kapısı import anında kurulur.
    await pageSend(ctx, "Page.addScriptToEvaluateOnNewDocument", {
      source: "globalThis.__VOTEX_TEST_FEED__ = true;",
    });
    await pageSend(ctx, "Page.navigate", { url: "http://tauri.localhost/" });

    await until(ctx, `document.querySelectorAll("#votex-ray .vr-btn").length > 0`, 60_000, "ray");
    await until(ctx, `typeof globalThis.__votexTestConnect === "function"`, 20_000, "sınama kapısı");
    log("🔵 kabuk hazır · sınama kapısı kuruldu");

    // LİSANS KAPISI: taze profilde açılışta açılır ve HER ŞEYİN üstünü örter.
    // Gerçek kullanıcı gibi "Devam" ile kapatılır; kapanmadan yapılan ölçüm
    // pencerenin görünürlüğünü kanıtlamaz (0.4.828'de tam bu yakalandı).
    // LİSANS GEÇ AÇILABİLİR (durum okuması asenkron — 0.4.830 koşumunda tam bu
    // oldu: kontrol "kapalı" dedi, kapı 1 sn sonra açıldı ve HER ŞEYİ örttü).
    // Bu yüzden 8 sn boyunca İZLENİR; açıldıysa kapatılır.
    let gate = null;
    for (let i = 0; i < 40; i += 1) {
      gate = await evalOne(ctx, `(() => {
        const g = document.getElementById("license-gate");
        if (!g) return null;
        return { hidden: g.hidden === true, continueDisabled: document.getElementById("license-gate-continue")?.disabled === true };
      })()`);
      if (gate && gate.hidden === false) break;
      await wait(200);
    }
    let license = { opened: !!(gate && gate.hidden === false), method: null, hiddenAfter: gate ? gate.hidden : null };
    if (license.opened) {
      await until(ctx, `document.getElementById("license-gate-continue")?.disabled === false`, 20_000, "lisans durumu");
      const cleared = await clickAndWait(ctx, `#license-gate-continue`, `document.getElementById("license-gate")?.hidden === true`, "lisans kapısı kapandı", 10_000);
      license = { ...license, method: cleared.method, hiddenAfter: true };
      log(`🔵 Lisans kapısı kapatıldı (${cleared.method})`);
    }

    // CANLI 3D: kayıt listesi + Kaydı başlat düğmesi.
    const liveSwitch = await clickAndWait(ctx, `.vr-btn[data-mod="live"]`, `document.body.dataset.module === "live"`, "canlı sekmesi");
    log(`🔵 CANLI sekmesi: ${liveSwitch.method}`);
    await until(ctx, `document.body.dataset.liveBound === "1"`, 30_000, "canlı panel");
    await until(ctx, `document.querySelectorAll("#live-record-recent option").length >= 2`, 20_000, "kayıt listesi");

    const folderTitle = await evalOne(ctx, `String(document.getElementById("btn-live-record-folder")?.title || "")`);
    if (!folderTitle.includes(appdata)) {
      throw new Error(`kayıt klasörü izole APPDATA değil — yazma yapılmadı (${folderTitle || "başlık yok"})`);
    }

    const listBefore = await evalOne(ctx, `[...document.querySelectorAll("#live-record-recent option")].map((o) => String(o.textContent || ""))`);
    const labels = segmentLabels(listBefore);
    // Kanıt görüntüsü: liste EKRANDA görünsün (sayfa başı değil).
    await scrollTo(ctx, "#live-record-recent");
    await screenshot(ctx, join(ROOT, "reports", "kayit", `${opts.shots}-1-liste-bolut.png`));
    log(`🔵 liste (${listBefore.length}): ${listBefore.slice(0, 3).join(" | ")}`);

    const modalBefore = await evalOne(ctx, `(() => {
      const m = document.getElementById("record-name-modal");
      const r = m ? m.getBoundingClientRect() : null;
      return { hidden: m ? m.hidden === true : null, width: r ? Math.round(r.width) : 0, height: r ? Math.round(r.height) : 0 };
    })()`);

    const startInfo = await evalOne(ctx, `(() => {
      const b = document.getElementById("btn-live-record-start");
      return b ? { disabled: b.disabled === true, text: String(b.textContent || "").trim() } : null;
    })()`);

    const t0 = Date.now();
    const MODAL_OPEN = `!!(document.getElementById("record-name-modal") && document.getElementById("record-name-modal").hidden === false)`;
    // GERÇEK CİHAZ: sınama kapısı çağrılmaz; bağlantı panelin kendi düğmesiyle
    // kurulur ve kayıt/pencere onun ardından KENDİLİĞİNDEN doğar.
    let real = null;
    let connected = null;
    let startClick = null;
    if (opts.real) {
      real = await connectRealDevice(ctx, opts, log);
      connected = { source: "gerçek COM (panel düğmesi)", connected: real.connected, port: real.port, baud: real.baud };
    } else {
      connected = await evalOne(ctx, `globalThis.__votexTestConnect()`);
    }
    log(`🔵 bağlantı durumu: ${JSON.stringify(connected)} · başlat düğmesi: ${JSON.stringify(startInfo)}`);
    if (opts.real) {
      try {
        await until(ctx, MODAL_OPEN, 20_000, "isim penceresi (bağlantı sonrası)");
        startClick = { method: "bağlantı (kendiliğinden)", info: null };
      } catch {
        // Kayıt kendiliğinden açılmadıysa panel düğmesiyle açılır (sebep yazılır).
        startClick = await clickAndWait(ctx, `#btn-live-record-start`, MODAL_OPEN, "isim penceresi", 15_000);
      }
    } else {
      startClick = await clickAndWait(ctx, `#btn-live-record-start`, MODAL_OPEN, "isim penceresi", 15_000);
    }
    const modal = await until(ctx, `(() => {
      const m = document.getElementById("record-name-modal");
      if (!m || m.hidden !== false) return null;
      const r = m.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return null;
      return {
        visible: true,
        hidden: false,
        width: Math.round(r.width),
        height: Math.round(r.height),
        title: String(document.getElementById("record-name-title")?.textContent || "").trim(),
        msg: String(document.getElementById("record-name-msg")?.textContent || "").trim(),
        inputPlaceholder: String(document.getElementById("record-name-input")?.placeholder || ""),
        saveText: String(document.getElementById("btn-record-name-save")?.textContent || "").trim(),
        skipText: String(document.getElementById("btn-record-name-skip")?.textContent || "").trim(),
        inputVisible: !!document.getElementById("record-name-input"),
      };
    })()`, 15_000, "isim penceresi");
    const fallback = stampName(modal.msg);
    // EN ÜST KATMAN KANITI: pencerenin ortasındaki gerçek öğe pencerenin
    // içinde mi? (Arkasında kalan bir pencere "göründü" sayılmaz.)
    const modalTop = await evalOne(ctx, `(() => {
      const modal = document.getElementById("record-name-modal");
      const panel = modal?.querySelector(".record-name-panel") || modal;
      const r = panel ? panel.getBoundingClientRect() : null;
      if (!r) return null;
      const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { inside: !!(modal && el && modal.contains(el)), tag: el ? el.tagName : null, id: el ? el.id : null };
    })()`);
    await screenshot(ctx, join(ROOT, "reports", "kayit", `${opts.shots}-2-isim.png`));
    log(`🔴 PENCERE: "${modal.title}" · ${modal.width}×${modal.height} px · Hayır → "${fallback}"`);

    const skipClick = await clickAndWait(
      ctx,
      `#btn-record-name-skip`,
      `document.getElementById("record-name-modal")?.hidden === true`,
      "pencere kapandı",
      10_000,
    );
    // GERÇEK VERİ: kayıt açıkken birkaç saniye bekle, yeni `.bin`in baytı ölçülür.
    if (opts.real) await wait(4_000);
    else await wait(1200); // ad yazımı + liste tazelemesi (Rust not yazımı)
    const note = await evalOne(ctx, `String(document.getElementById("bt-record-note")?.textContent || "").trim()`);
    const liveNote = await evalOne(ctx, `String(document.getElementById("live-record-note")?.textContent || "").trim()`);
    const disk = newestAnalysisName(recordings, t0 - 5_000);
    if (opts.real) {
      const bin = newestBin(recordings, t0 - 1_000);
      real.recordBytes = bin.bytes;
      real.recordFile = bin.file;
      log(`🔴 YENİ KAYIT: ${bin.file || "—"} · ${bin.bytes} bayt`);
    }
    await screenshot(ctx, join(ROOT, "reports", "kayit", `${opts.shots}-3-ad-yazildi.png`));
    log(`🔴 HAYIR tıklandı (${JSON.stringify(skipClick)}) · not: "${note}" · disk: "${disk.name}" (${disk.file || "—"})`);

    // KAYIT ANALİZİ listesi: ad + bölüt aynı satırlarda.
    const recordingSwitch = await clickAndWait(ctx, `.vr-btn[data-mod="recording"]`, `document.body.dataset.module === "recording"`, "kayıt sekmesi");
    log(`🔵 KAYIT sekmesi: ${recordingSwitch.method}`);
    await until(ctx, `document.querySelectorAll("#recording-recent-rows .rec-recent-row").length > 0`, 25_000, "kayıt listesi");
    // BÖLÜTLER EKRANDA: oturum başlığı gerçek fareyle açılır (kapalıyken
    // bölüt satırları görünmez — "listede" demek için gözle görünmeli).
    const expanded = await clickSelector(ctx, `#recording-recent-rows .rec-recent-head`);
    if (expanded?.ok) await wait(300);
    const rowsAfter = await evalOne(ctx, `[...document.querySelectorAll("#recording-recent-rows .rec-recent-row")].map((el) => String(el.textContent || "").replace(/\\s+/g, " ").trim())`);
    const segmentsVisible = await evalOne(ctx, `[...document.querySelectorAll("#recording-recent-rows .rec-recent-segments")].some((el) => el.hidden === false && el.getBoundingClientRect().height > 0)`);
    await scrollTo(ctx, "#recording-recent-rows");
    await screenshot(ctx, join(ROOT, "reports", "kayit", `${opts.shots}-5-bolutler.png`));
    await screenshot(ctx, join(ROOT, "reports", "kayit", `${opts.shots}-4-liste-ad-bolut.png`));
    const labelsAfter = segmentLabels(rowsAfter);

    const errors = await evalOne(ctx, `(globalThis.__votexPageErrors || []).slice(0, 5)`).catch(() => []);

    const measurement = {
      at: new Date().toISOString(),
      exe: { path: opts.binary, bytes: statSync(binary).size, mtime: statSync(binary).mtime.toISOString() },
      runtime: { browser: meta.Browser, pageUrl: await evalOne(ctx, `String(location.href)`), native: await evalOne(ctx, `Boolean(window.__TAURI_INTERNALS__)`) },
      appdata,
      recordFolder: folderTitle.replace(/^[^:]*:\s*/, ""),
      segments: session.entries.length,
      sessionId: session.sessionId,
      copied,
      modalBefore,
      license,
      modalTop,
      real,
      segmentsVisible,
      liveSwitch: liveSwitch.method,
      recordingSwitch: recordingSwitch.method,
      connected,
      startInfo,
      modal,
      fallback,
      startClick: { method: startClick.method, info: startClick.info },
      skipClick: { method: skipClick.method, info: skipClick.info },
      note,
      liveNote,
      diskName: disk.name,
      diskFile: disk.file,
      // Listede ARANAN ad: diske yazılan ad (yoksa pencerenin gösterdiği ad).
      name: disk.name || fallback,
      listBefore,
      labels: labelsAfter.length ? labelsAfter : labels,
      rowsAfter: rowsAfter.slice(0, 12),
      screenshots: [
        `reports/kayit/${opts.shots}-1-liste-bolut.png`,
        `reports/kayit/${opts.shots}-2-isim.png`,
        `reports/kayit/${opts.shots}-3-ad-yazildi.png`,
        `reports/kayit/${opts.shots}-4-liste-ad-bolut.png`,
        `reports/kayit/${opts.shots}-5-bolutler.png`,
      ],
      errors,
    };
    measurement.checks = verdicts(measurement);
    measurement.ok = measurement.checks.every((c) => c.ok);

    mkdirSync(dirname(join(ROOT, opts.json)), { recursive: true });
    writeFileSync(join(ROOT, opts.json), JSON.stringify(measurement, null, 2));
    log("");
    for (const check of measurement.checks) log(`${check.ok ? "✅" : "❌"} ${check.name} — ${check.detail}`);
    log(`📄 ölçüm: ${opts.json}`);
    process.exitCode = measurement.ok ? 0 : 2;
  } catch (error) {
    console.error(`❌ ölçüm çalıştırılamadı: ${error?.message || error}`);
    process.exitCode = 1;
  } finally {
    client?.close();
    if (started.browser) stopStarted(started);
    if (profileDir) {
      try { rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* kilit */ }
    }
    if (workDir && !opts.keep) {
      try { rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* kilit */ }
    } else if (workDir) {
      console.log(`📁 korunan çalışma klasörü: ${workDir}`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
