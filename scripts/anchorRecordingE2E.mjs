#!/usr/bin/env node
/**
 * anchorRecordingE2E.mjs — ÇIPA/MENZİL YOLUNU GERÇEK UYGULAMA YÜKLEME YOLUNDAN KOŞAR.
 *
 * Girdi: gerçek bir 12 kanallı `.bin` kaydı (varsayılan: `%APPDATA%/Votex/recordings`
 * içindeki en yeni). Kaydın yanına ÜÇ ayrı `.meta.json` künyesi yazılır:
 *
 *   1. `cipali`   — 4 çıpa + menzil → Rust `load_session_recording` → panel çıpa çözümü
 *   2. `cipasiz`  — çıpa alanı yok     → manyetik göreli iz, künyede sebep
 *   3. `eksik`    — 2 çıpa (geçersiz)  → manyetik göreli iz, künyede düşme sebebi
 *
 * Panel, Tauri'nin GERÇEK `load_session_recording` komutunu kullanır. CDP
 * (`--remote-debugging-port=9333`) üzerinden CANLI 3D sekmesi açılır, kayıt
 * yüklenir, oynatma başlatılır ve DOM künyeleri okunur. Çıpa imlecinin haritada
 * çizildiği ayrıca ekran görüntüsüne alınır.
 *
 * Kullanım:
 *   node scripts/anchorRecordingE2E.mjs [kayit.bin] [--port 9333]
 *
 * Ön koşul: uygulama `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333`
 * ile açık olmalı (`npm run dev:app`).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const portIndex = args.indexOf("--port");
const port = portIndex >= 0 ? Number(args[portIndex + 1]) || 9333 : 9333;
const explicit = args.find((arg, i) => !arg.startsWith("--") && i !== portIndex + 1) || "";
const recordings = process.env.APPDATA
  ? path.join(process.env.APPDATA, "Votex", "recordings")
  : "";

function newestRecording() {
  if (!recordings || !fs.existsSync(recordings)) return "";
  return fs.readdirSync(recordings)
    .filter((name) => name.endsWith(".bin"))
    .map((name) => ({ name, mtime: fs.statSync(path.join(recordings, name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)
    .map((entry) => path.join(recordings, entry.name))[0] || "";
}

const sourceBin = explicit ? path.resolve(explicit) : newestRecording();
if (!sourceBin || !fs.existsSync(sourceBin)) {
  console.error("kayıt bulunamadı — yol ver: node scripts/anchorRecordingE2E.mjs <kayit.bin>");
  process.exit(2);
}
const sourceMeta = sourceBin.replace(/\.bin$/i, ".meta.json");
const baseMeta = fs.existsSync(sourceMeta)
  ? JSON.parse(fs.readFileSync(sourceMeta, "utf8"))
  : { version: 1, transport: "ble", complete: true };
const baseCues = baseMeta.cues && typeof baseMeta.cues === "object" ? baseMeta.cues : {};

const target = { x: 10, y: 2 };
const anchors = [
  { id: "A", x: 0, y: 0 },
  { id: "B", x: 20, y: 0 },
  { id: "C", x: 0, y: 20 },
  { id: "D", x: 20, y: 20 },
];
const measurements = anchors.map((anchor) => ({
  anchorId: anchor.id,
  distanceM: Number(Math.hypot(target.x - anchor.x, target.y - anchor.y).toFixed(3)),
}));

const work = fs.mkdtempSync(path.join(os.tmpdir(), "votex-anchor-e2e-"));
const scenarios = [
  { id: "cipali", cues: { ...baseCues, anchors, measurements } },
  { id: "cipasiz", cues: { ...baseCues } },
  {
    id: "eksik",
    cues: { ...baseCues, anchors: anchors.slice(0, 2), measurements: measurements.slice(0, 2) },
  },
];

for (const scenario of scenarios) {
  const bin = path.join(work, `${scenario.id}.bin`);
  fs.copyFileSync(sourceBin, bin);
  fs.writeFileSync(
    bin.replace(/\.bin$/i, ".meta.json"),
    JSON.stringify({ ...baseMeta, dataFile: bin, complete: true, cues: scenario.cues }, null, 2),
  );
}

async function cdpPage() {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = list.find((item) => item.type === "page" && /localhost:1420|127\.0\.0\.1:1420/.test(item.url));
  if (!page) throw new Error(`CDP sayfası yok (port ${port}) — uygulama açık mı?`);
  return page;
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const pending = new Map();
    let nextId = 0;
    ws.onopen = () => resolve({
      send(method, params = {}) {
        return new Promise((res, rej) => {
          const id = ++nextId;
          pending.set(id, { res, rej });
          ws.send(JSON.stringify({ id, method, params }));
        });
      },
      close: () => ws.close(),
    });
    ws.onerror = (event) => reject(event?.error || new Error("CDP bağlantısı kurulamadı"));
    ws.onmessage = (event) => {
      const msg = JSON.parse(String(event.data));
      if (!msg.id || !pending.has(msg.id)) return;
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(msg.error.message));
      else res(msg.result);
    };
  });
}

async function evaluate(client, expression) {
  const result = await client.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });
  if (result.exceptionDetails) {
    const text = result.exceptionDetails.exception?.description
      || result.exceptionDetails.text
      || "CDP değerlendirmesi başarısız";
    throw new Error(text);
  }
  return result.result?.value;
}

const page = await cdpPage();
const client = await connect(page.webSocketDebuggerUrl);
try {
  await client.send("Runtime.enable");
  await evaluate(client, `document.querySelector('[data-mod="live"]')?.click(); true`);
  await new Promise((resolve) => setTimeout(resolve, 600));
  // Vite HMR modül URL'ine `?t=` ekliyor. Düz `/ui/live/livePanel.js` import'u
  // AYRI bir modül örneği açar: not güncellenir ama düğme dinleyicisi eski
  // paneli okur (oynatma başlamaz). Uygulamanın YÜKLEDİĞİ URL'i kullan.
  const panelUrl = await evaluate(client, `(() => {
    const hit = performance.getEntriesByType('resource')
      .map((entry) => entry.name)
      .find((name) => /\\/ui\\/live\\/livePanel\\.js/.test(name));
    return hit || '/ui/live/livePanel.js';
  })()`);

  const output = { sourceBin, work, target, scenarios: [] };
  for (const scenario of scenarios) {
    const bin = path.join(work, `${scenario.id}.bin`);
    const loaded = await evaluate(client, `(async () => {
      const mod = await import(${JSON.stringify(panelUrl)});
      await mod.loadLiveRecording(${JSON.stringify(bin)});
      return { ok: true };
    })()`);
    if (!loaded?.ok) throw new Error(`${scenario.id}: panel yüklemesi dönmedi`);
    // Oynatma HARİTAYI çizer (yükleme yalnız künyeyi tazeler).
    await evaluate(client, `document.querySelector('#btn-live-replay-start')?.click(); true`);
    await new Promise((resolve) => setTimeout(resolve, 2600));
    const dom = await evaluate(client, `(() => {
      const text = (id) => document.querySelector(id)?.textContent || "";
      const canvas = document.querySelector('#live-plan-canvas');
      let cursorPixels = 0;
      try {
        const ctx = canvas?.getContext?.('2d');
        const data = ctx?.getImageData(0, 0, canvas.width, canvas.height).data || [];
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] === 242 && data[i + 1] === 247 && data[i + 2] === 250 && data[i + 3] === 255) {
            cursorPixels += 1;
          }
        }
      } catch { /* canvas yoksa 0 kalır */ }
      return {
        replayStatus: text('#live-replay-status'),
        replayNote: text('#live-replay-note'),
        streamStatus: text('#live-stream-status'),
        planNote: text('#live-plan-note'),
        modeNote: text('#live-mode-note'),
        canvas: canvas ? { width: canvas.width, height: canvas.height } : null,
        cursorPixels,
      };
    })()`);
    output.scenarios.push({ id: scenario.id, bin, ...dom });
    // İlk senaryonun haritasını görsel kanıt olarak sakla.
    if (scenario.id === "cipali") {
      // HARİTA TUVALİNİ doğrudan al: sağ panel kendi kaydırma kabında ve panel
      // turu kaydırmayı geri alabiliyor; tuvalin kendi PNG'si imleci kanıtlar.
      const dataUrl = await evaluate(client, `document.querySelector('#live-plan-canvas')?.toDataURL('image/png') || ''`);
      if (String(dataUrl).startsWith("data:image/png;base64,")) {
        const shotPath = path.join(process.cwd(), "reports", "konum", "cipali-harita.png");
        fs.writeFileSync(shotPath, Buffer.from(String(dataUrl).split(",")[1], "base64"));
        output.screenshot = shotPath;
      }
    }
    // Sonraki senaryo yeni yükleme yapsın: oynatmayı durdur.
    await evaluate(client, `document.querySelector('#btn-live-replay-stop')?.click(); true`);
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  console.log(JSON.stringify(output, null, 2));
  const anchored = output.scenarios.find((item) => item.id === "cipali");
  const missing = output.scenarios.find((item) => item.id === "cipasiz");
  const invalid = output.scenarios.find((item) => item.id === "eksik");
  const checks = [
    ["çıpalı konum üretildi", /çıpa konumu \(2B\).*merkezden \(10,00, 2,00\) m/.test(anchored.planNote || anchored.replayNote || "")],
    ["çıpalı haritada imleç çizildi", anchored.cursorPixels > 0],
    ["çıpasız manyetik yola düştü", /manyetik konum \(2B\)/.test(missing.planNote || "")],
    ["çıpasız düşme sebebi künyede", /çıpa konumu yok — kayıt künyesinde çıpa\/menzil yok/.test(missing.planNote || "")],
    ["eksik çıpa manyetik yola düştü", /manyetik konum \(2B\)/.test(invalid.planNote || "")],
    ["eksik çıpa düşme sebebi künyede", /çıpa konumu yok — en az 3/.test(invalid.planNote || "")],
  ];
  for (const [name, ok] of checks) console.log(`KONTROL ${ok ? "OK" : "HAYIR"} — ${name}`);
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
} finally {
  client.close();
}
