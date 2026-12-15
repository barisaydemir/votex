#!/usr/bin/env node
/**
 * linkSilenceLiveProbe.mjs — 2 500 ms sessizlik kapısını GERÇEK cihazla CANLI doğrular.
 *
 * Soru: "akış kesilince `#bt-link-health` uyarısı gerçekten ~2,5 sn'de düşüyor mu,
 * veri dönünce kalkıyor mu?" Sonda ÜRETİMİN kendisini ölçer: CDP ile gerçek
 * WebView2 penceresine bağlanır, `#bt-link-health` düğümünü izler (MutationObserver
 * + 100 ms örnekleme) ve düzey/metin geçişlerini zaman damgasıyla kaydeder.
 *
 * Eşik KOPYALANMAZ: `gateMs` `ui/device/linkHealth.js` → `LINK_SILENT_MS`ten gelir.
 * Uyarının düştüğü an, uyarı METNİNDEKİ "X sn veri yok" değerinden türer (panel o
 * sayıyı kendi ölçümünden yazar); böylece "kaç ms sonra düştü" sorusu DOM
 * örnekleme fazına değil, panelin kendi ölçümüne dayanır.
 *
 * ÇALIŞTIRMA:
 *   node scripts/linkSilenceLiveProbe.mjs --port 9333 [--connect <ad parçası>]
 *     [--wait-ms 180000] [--json reports/kayit-analizi/alim-boslugu-canli.json]
 *
 * Ön koşul: uygulama
 *   WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333
 * ile açık olmalı. `--connect` verilirse tarama yapılır, listede adı eşleşen
 * cihaz seçilir ve "Bağlan" tıklanır (yalnız bu pencerenin kendi DOM'u).
 *
 * Ölçüm bittikten sonra raporu ÜRETEN sonda (`arrivalGapProbe.mjs`) bu JSON'u
 * `alim-boslugu-canli.json` adıyla okur ve rapora "Canlı doğrulama" bölümü ekler —
 * elle rapor metni yazma (yeniden üretimde bölüm kaybolmaz).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { LINK_SILENT_MS } from "../ui/device/linkHealth.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const LIVE_EVIDENCE_NAME = "alim-boslugu-canli.json";
const DEFAULT_JSON = path.join(ROOT, "reports", "kayit-analizi", LIVE_EVIDENCE_NAME);

/**
 * Uyarı metninden sessizlik süresini (ms) okur: "⚠ 2.5 sn veri yok — cihaz sessiz".
 * Biçim `formatSeconds`ten gelir (sn için ondalık nokta); virgüllü metin de kabul.
 * @returns {number|null} ms — okunamazsa null (sayı uydurulmaz).
 */
export function silentSecondsOf(text) {
  const match = String(text ?? "").match(/(\d+(?:[.,]\d+)?)\s*sn\s+veri yok/i);
  if (!match) return null;
  const seconds = Number(match[1].replace(",", "."));
  return Number.isFinite(seconds) ? seconds * 1000 : null;
}

/**
 * Düzey/metin geçişlerinden sessizlik çevrimini çözer.
 *
 * Çevrim: `ok` (veri akıyor) → `silent` (uyarı düştü) → `ok` (veri döndü, uyarı kalktı).
 * Koptu (`offline`) ve veri hiç dönmediyse hüküm YOKTUR (ölçülemedi).
 *
 * @param {Array<{t:number, level:string, text:string}>} samples
 * @param {{gateMs?:number}} [options]
 */
export function analyseLinkSilence(samples, { gateMs = LINK_SILENT_MS } = {}) {
  const gate = Number.isFinite(Number(gateMs)) ? Number(gateMs) : LINK_SILENT_MS;
  // `Number(null) === 0` tuzağı: damgasız örnek "0 ms" SAYILMAZ.
  const list = (Array.isArray(samples) ? samples : [])
    .filter((s) => s && s.t !== null && s.t !== undefined && s.t !== ""
      && Number.isFinite(Number(s.t)))
    .map((s) => ({ t: Number(s.t), level: String(s.level ?? ""), text: String(s.text ?? "") }));
  if (!list.length) return { ok: false, reason: "gözlem kaydı boş" };

  const firstSilent = list.findIndex((s) => s.level === "silent");
  if (firstSilent < 0) return { ok: false, reason: "sessizlik uyarısı görülmedi" };
  const before = list.slice(0, firstSilent).filter((s) => s.level === "ok");
  if (!before.length) return { ok: false, reason: "uyarıdan önce canlı (ok) örnek yok" };

  const silent = list[firstSilent];
  const silentMs = silentSecondsOf(silent.text);
  if (silentMs === null) {
    return { ok: false, reason: "uyarı metninde sessizlik süresi okunamadı", silentText: silent.text };
  }

  const after = list.slice(firstSilent + 1);
  const recovered = after.find((s) => s.level === "ok");
  const offline = after.find((s) => s.level === "offline");
  const lastDataAt = silent.t - silentMs;
  if (!recovered) {
    return {
      ok: false,
      reason: offline ? "veri dönmeden bağlantı koptu" : "veri dönüşü görülmedi",
      silentText: silent.text,
      silentMs,
      lastDataAt,
      silentAt: silent.t,
    };
  }

  // Sessizlik KOPTUĞU anda biter (0.4.764): koptu→veri dönüşü ayrı ölçülür,
  // yoksa "sessizlik 78 sn sürdü" yalanı doğar (uyarı zaten 2,9 sn'de düştü).
  const silentEnd = offline && offline.t < recovered.t ? offline : recovered;
  return {
    ok: true,
    silentText: silent.text,
    silentMs,
    gateMs: gate,
    lastDataAt,
    silentAt: silent.t,
    // Eşiğin aşılması ile uyarının basılması arasındaki fark: sağlık satırı
    // 1 sn'lik tikle basılır, yani bu sayı 0–1 sn bandındadır (ölçüm, iddia değil).
    displayDelayMs: Math.max(0, Math.round(silentMs - gate)),
    recoveredAt: recovered.t,
    recoveredText: recovered.text,
    offlineAt: silentEnd === recovered ? null : offline.t,
    silentDurationMs: silentEnd.t - silent.t,
    reconnectMs: silentEnd === recovered ? 0 : recovered.t - offline.t,
    recoveryMs: recovered.t - lastDataAt,
  };
}

/** Sayfa içine geçiş kaydediciyi kur (idempotent: önceki kayıt durdurulur). */
function recorderExpression() {
  return `(() => {
    const el = document.getElementById("bt-link-health");
    if (!el) return { ok: false, reason: "bt-link-health yok" };
    if (window.__votexLinkSilence) {
      try { window.__votexLinkSilence.stop(); } catch (_) {}
    }
    const log = [];
    let last = null;
    const take = () => {
      const rec = {
        t: Date.now(),
        level: el.dataset.health || "",
        text: el.textContent || "",
        hidden: !!el.hidden,
      };
      const changed = !last || rec.level !== last.level || rec.text !== last.text
        || rec.hidden !== last.hidden;
      if (changed) { log.push(rec); last = rec; }
    };
    take();
    const mo = new MutationObserver(take);
    mo.observe(el, { attributes: true, childList: true, characterData: true, subtree: true });
    const timer = setInterval(take, 100);
    window.__votexLinkSilence = {
      log,
      startedAt: Date.now(),
      stop() { mo.disconnect(); clearInterval(timer); return log.length; },
    };
    return { ok: true, level: el.dataset.health || "", text: el.textContent || "" };
  })()`;
}

function parseArgs(argv) {
  const opts = { port: 9333, connect: "", best: false, waitMs: 180_000, json: DEFAULT_JSON };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[++i];
    if (arg === "--port") opts.port = Number(next()) || opts.port;
    else if (arg === "--connect") opts.connect = String(next() ?? "");
    else if (arg === "--connect-best") opts.best = true;
    else if (arg === "--wait-ms") opts.waitMs = Math.max(1000, Number(next()) || opts.waitMs);
    else if (arg === "--json") opts.json = path.resolve(String(next() ?? opts.json));
  }
  return opts;
}

/** Minimal CDP istemcisi (Node >= 22 global WebSocket) — bağlı olduğu sürece tek soket. */
export async function openCdp(port) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = list.find((t) => t.type === "page" && /Votex/i.test(t.title || "")) || list[0];
  if (!page) throw new Error("CDP sayfa hedefi yok");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? rej(new Error(JSON.stringify(msg.error))) : res(msg.result);
    }
  };
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  const send = (method, params) => new Promise((res, rej) => {
    const mid = ++id;
    pending.set(mid, { res, rej });
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  const evaluate = async (expression) => {
    const out = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (out?.exceptionDetails) throw new Error(out.exceptionDetails.text || "sayfa hatası");
    return out?.result?.value;
  };
  return { page, evaluate, close: () => ws.close() };
}

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

/** `--connect`: listede adı eşleşen cihazı seç ve "Bağlan"a bas. */
export async function connectDevice(cdp, needle, pickBest = false) {
  await cdp.evaluate(`(() => {
    const sel = document.getElementById("bt-transport");
    if (sel && sel.value !== "ble") { sel.value = "ble"; sel.dispatchEvent(new Event("change", { bubbles: true })); }
    document.getElementById("btn-bt-scan")?.click();
    return true;
  })()`);
  const want = String(needle || "").toLowerCase();
  for (let i = 0; i < 40; i += 1) {
    await sleep(500);
    const picked = await cdp.evaluate(`(() => {
      const sel = document.getElementById("bt-device-list");
      if (!sel) return null;
      const opts = Array.from(sel.options || []).filter((o) => o.value);
      const dbm = (o) => { const m = String(o.textContent).match(/(-?\\d+(?:[.,]\\d+)?)\\s*dBm/i); return m ? Number(m[1].replace(",", ".")) : -999; };
      const hit = ${pickBest ? "true" : "false"}
        ? opts.slice().sort((a, b) => dbm(b) - dbm(a))[0]
        : opts.find((o) => o.textContent.toLowerCase().includes(${JSON.stringify(want)}));
      if (!hit) return null;
      sel.value = hit.value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      const btn = document.getElementById("btn-bt-connect");
      const clicked = !!btn && !btn.disabled;
      if (clicked) btn.click();
      return { text: hit.textContent.trim(), value: hit.value, clicked };
    })()`);
    if (picked?.clicked) return picked;
  }
  return null;
}

/** Bağlantı satırı görünür ve `offline` değilse cihaz bağlıdır. */
async function waitConnected(cdp, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await cdp.evaluate(`(() => {
      const el = document.getElementById("bt-link-health");
      return el ? { level: el.dataset.health || "", hidden: !!el.hidden, text: el.textContent || "" } : null;
    })()`);
    // VERİ AKIŞI (ok) beklenir: "bağlı" tek başına yetmez, uyarıdan önce
    // gerçek veri örneği olmalı; yoksa çevrim ölçülemez.
    if (state && !state.hidden && state.level === "ok") return state;
    await sleep(500);
  }
  return null;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  let cdp;
  try {
    cdp = await openCdp(opts.port);
  } catch (error) {
    console.error(`CDP'ye bağlanılamadı (${opts.port}): ${error.message}`);
    console.error("   Uygulamayı WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333 ile açın.");
    process.exit(2);
  }

  try {
    let device = null;
    if (opts.connect || opts.best) {
      device = await connectDevice(cdp, opts.connect, opts.best);
      if (!device) {
        console.error(opts.best
          ? "Listede bağlanabilir cihaz bulunamadı."
          : `Listede "${opts.connect}" eşleşen cihaz bulunamadı.`);
        process.exit(3);
      }
      console.log(`bağlanıyor: ${device.text}`);
      const connected = await waitConnected(cdp, 30_000);
      if (!connected) {
        console.error("cihaz bağlanmadı (30 s)");
        process.exit(3);
      }
      console.log(`bağlı: ${connected.text}`);
    }

    const armed = await cdp.evaluate(recorderExpression());
    if (!armed?.ok) {
      console.error(`kayıt kurulamadı: ${armed?.reason || "bilinmeyen"}`);
      process.exit(3);
    }
    console.log(`hazır: ${armed.text}`);
    console.log("akışı şimdi kesin (cihazı kapatın/uzaklaştırın), ~10 sn sonra geri açın…");

    const deadline = Date.now() + opts.waitMs;
    let cursor = 0;
    const samples = [];
    let silentSeen = false;
    let finished = false;
    while (Date.now() < deadline && !finished) {
      await sleep(500);
      const chunk = await cdp.evaluate(`(() => {
        const rec = window.__votexLinkSilence;
        return rec ? rec.log.slice(${cursor}) : [];
      })()`);
      if (Array.isArray(chunk) && chunk.length) {
        cursor += chunk.length;
        for (const sample of chunk) {
          samples.push(sample);
          const seconds = sample.level === "silent" ? Number(silentSecondsOf(sample.text) || 0) / 1000 : null;
          console.log(
            `[${new Date(sample.t).toISOString().slice(11, 23)}] ${sample.level || "—"}`
            + `${seconds ? ` · ${seconds.toFixed(1)} sn` : ""} · ${String(sample.text || "").trim()}`,
          );
          if (sample.level === "silent") silentSeen = true;
          // Koptu→toparlanma da ölçülsün: yalnız VERİ DÖNDÜĞÜNDE bitir (0.4.764).
          else if (silentSeen && sample.level === "ok") finished = true;
        }
      }
    }

    const result = analyseLinkSilence(samples, { gateMs: LINK_SILENT_MS });
    const pageInfo = await cdp.evaluate(`({ title: document.title, href: location.href, ua: navigator.userAgent })`);
    const evidence = {
      version: 1,
      measuredAt: new Date().toISOString(),
      gateMs: LINK_SILENT_MS,
      device: device ? { name: device.text, id: device.value } : null,
      page: pageInfo,
      result,
      samples,
    };
    fs.mkdirSync(path.dirname(opts.json), { recursive: true });
    fs.writeFileSync(opts.json, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
    console.log(`\nsonuç: ${result.ok ? "DOĞRULANDI" : `ölçülemedi — ${result.reason}`}`);
    if (result.ok) {
      console.log(`  uyarı: ${(result.silentMs / 1000).toFixed(1)} sn (eşik ${(result.gateMs / 1000).toFixed(1)} sn)`
        + ` · görünme gecikmesi ${result.displayDelayMs} ms`);
      console.log(`  veri dönüşü: ${(result.silentDurationMs / 1000).toFixed(1)} sn sonra kalktı`);
    }
    console.log(`kanıt: ${opts.json}`);
    process.exit(result.ok ? 0 : 4);
  } finally {
    try { cdp.close(); } catch (_) {}
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
