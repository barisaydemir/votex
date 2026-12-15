#!/usr/bin/env node
/**
 * linkRecoveryProbe.mjs — kesintiden TOPARLANMA süresini ölçer (kontrollü kesinti).
 *
 * Soru (operatör, 2026-12-02): "akış kesilince uyarı düşüyor, veri dönünce
 * kalkıyor mu?" Bu sonda ikinci yarıyı ölçer: uyarı ne kadar sonra kalkıyor?
 * Kesinti KENDİ ÜRETİLİR: `#btn-bt-disconnect` ("Kes") tıklanır; uygulama kendi
 * yeniden bağlanma politikasını (`ui/device/reconnectPolicy.js`: ilk bekleme 1,5 s
 * → 3 → 6 … 30 s tavan) uygularsa toparlanma kendiliğinden gelir. Gelmezse
 * (`Kes` hedefi siliyor) cihaz `--connect` ile YENİDEN bağlanır ve bu durum
 * kanıtta `manualReconnect: true` olarak AÇIKÇA yazılır.
 *
 * BU YAPAYDIR — menzil testi DEĞİL: cihaz uzaklaştırılmadı; ölçüm bağlantı
 * katmanının kesme/toparlanma davranışıdır ve rapor bölümü (§5) bunu açar.
 * Gerçek (menzil) sessizliği `linkSilenceLiveProbe.mjs`nindir.
 *
 * ÇALIŞTIRMA:
 *   node scripts/linkRecoveryProbe.mjs --port 9333 --connect PROTON
 *     [--wait-ms 60000] [--json reports/kayit-analizi/alim-boslugu-toparlanma.json]
 *
 * Ön koşul: uygulama
 *   WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333
 * ile açık olmalı. Cihaz bağlı değilse `--connect` ile taranır ve bağlanılır.
 * Kanıt JSON'unu rapor ÜRETİCİSİ (`arrivalGapProbe.mjs` → §5) okur.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { connectDevice, openCdp } from "./linkSilenceLiveProbe.mjs";
import { RECONNECT_BASE_DELAY_MS } from "../ui/device/reconnectPolicy.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const RECOVERY_EVIDENCE_NAME = "alim-boslugu-toparlanma.json";
const DEFAULT_JSON = path.join(ROOT, "reports", "kayit-analizi", RECOVERY_EVIDENCE_NAME);
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

/** "Bağlı · 19 paket/sn · son veri 0 ms önce" → 19; okunamazsa null (uydurulmaz). */
export function packetRateOf(text) {
  const match = String(text ?? "").match(/(\d+(?:[.,]\d+)?)\s*paket\/sn/i);
  if (!match) return null;
  const rate = Number(match[1].replace(",", "."));
  return Number.isFinite(rate) ? rate : null;
}

/** "PROTON · -58 dBm" → -58; yoksa null (sinyal gücü uydurulmaz). */
export function dbmOf(text) {
  const match = String(text ?? "").match(/(-?\d+(?:[.,]\d+)?)\s*dBm/i);
  if (!match) return null;
  const dbm = Number(match[1].replace(",", "."));
  return Number.isFinite(dbm) ? dbm : null;
}

/** Veri akıyor mu: düzey `ok` VE paket hızı okunuyor (tek başına `ok` yetmez). */
function flowing(sample) {
  return !!sample && sample.level === "ok" && packetRateOf(sample.text) !== null;
}

/**
 * Düzey geçişlerinden kesinti/toparlanma çevrimini çözer.
 *
 * Çevrim: `ok` (veri akıyor) → `ok` olmayan (koptu/bağlanıyor) → `ok` (veri
 * döndü). Toparlanma = ilk `ok` olmayan örnekten, veri akıyor düzeyine dönüşe
 * kadar. Taban ve dönüş örnekleri PAKET HIZI taşımalı.
 *
 * @param {Array<{t:number, level:string, text:string}>} samples
 */
export function recoverySummary(samples) {
  // `Number(null) === 0` tuzağı: damgasız örnek "0 ms" SAYILMAZ.
  const list = (Array.isArray(samples) ? samples : [])
    .filter((s) => s && s.t !== null && s.t !== undefined && s.t !== ""
      && Number.isFinite(Number(s.t)))
    .map((s) => ({ t: Number(s.t), level: String(s.level ?? ""), text: String(s.text ?? "") }));
  if (!list.length) return { ok: false, reason: "gözlem kaydı boş" };
  const baseIndex = list.findIndex((s) => flowing(s));
  if (baseIndex < 0) return { ok: false, reason: "veri akışı (ok) görülmedi" };
  const baseline = list[baseIndex];
  const cutIndex = list.findIndex((s) => s.level && s.level !== "ok");
  if (cutIndex < 0) return { ok: false, reason: "kesinti görülmedi" };
  const cut = list[cutIndex];
  const after = list.slice(cutIndex + 1);
  const resumed = after.find((s) => flowing(s));
  const offline = after.find((s) => s.level === "offline");
  if (!resumed) {
    return {
      ok: false,
      reason: "toparlanma görülmedi",
      cutAt: cut.t,
      cutLevel: cut.level,
      offlineAt: cut.level === "offline" ? cut.t : (offline ? offline.t : null),
      baselineText: baseline.text,
      rateBefore: packetRateOf(baseline.text),
    };
  }
  return {
    ok: true,
    cutAt: cut.t,
    cutLevel: cut.level,
    offlineAt: offline && offline.t < resumed.t ? offline.t : null,
    resumedAt: resumed.t,
    outageMs: resumed.t - cut.t,
    baselineText: baseline.text,
    resumeText: resumed.text,
    rateBefore: packetRateOf(baseline.text),
    rateAfter: packetRateOf(resumed.text),
  };
}

function parseArgs(argv) {
  const opts = { port: 9333, connect: "", waitMs: 60_000, json: DEFAULT_JSON };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[++i];
    if (arg === "--port") opts.port = Number(next()) || opts.port;
    else if (arg === "--connect") opts.connect = String(next() ?? "");
    else if (arg === "--wait-ms") opts.waitMs = Math.max(5_000, Number(next()) || opts.waitMs);
    else if (arg === "--json") opts.json = path.resolve(String(next() ?? opts.json));
  }
  return opts;
}

/** Sayfadan sağlık düzeyini, bağlantı satırını ve listedeki cihaz satırını okur. */
function stateExpression() {
  return `(() => {
    const el = document.getElementById("bt-link-health");
    const link = document.getElementById("bt-link-status");
    const sel = document.getElementById("bt-device-list");
    const linkText = (link && link.textContent ? link.textContent : "").trim();
    const name = linkText.replace(/^Bağlı:\\s*/i, "").trim();
    let option = null;
    if (sel && name) {
      const hit = Array.from(sel.options || []).find((o) => (o.textContent || "").includes(name));
      if (hit) option = (hit.textContent || "").trim();
    }
    return {
      t: Date.now(),
      level: el ? (el.dataset.health || "") : "",
      text: el ? (el.textContent || "").trim() : "",
      hidden: el ? !!el.hidden : null,
      link: linkText,
      option,
    };
  })()`;
}

/** Veri akıyor düzeyini `ms` boyunca bekle; son örneği döndür (yoksa null). */
async function waitFlowing(cdp, samples, ms, log = true) {
  const deadline = Date.now() + ms;
  let lastKey = "";
  while (Date.now() < deadline) {
    const state = await cdp.evaluate(stateExpression());
    if (!state) return null;
    const key = `${state.level}|${state.text}`;
    if (samples && key !== lastKey) {
      lastKey = key;
      samples.push(state);
      if (log) {
        const rate = state.level === "ok" ? packetRateOf(state.text) : null;
        console.log(
          `[${new Date(state.t).toISOString().slice(11, 23)}] ${state.level || "—"}`
          + `${rate ? ` · ${rate} paket/sn` : ""} · ${String(state.text || "").trim()}`,
        );
      }
    }
    if (flowing(state)) return state;
    await sleep(150);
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
    console.error("  Uygulamayı WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333 ile açın.");
    process.exit(2);
  }

  try {
    // 1) Taban: veri akmalı; bağlı değilse `--connect` ile bağlan.
    const samples = [];
    let base = await waitFlowing(cdp, samples, 8_000, false);
    if (!base && opts.connect) {
      const device = await connectDevice(cdp, opts.connect);
      if (!device) {
        console.error(`Listede "${opts.connect}" eşleşen cihaz bulunamadı.`);
        process.exit(3);
      }
      console.log(`bağlanıyor: ${device.text}`);
      base = await waitFlowing(cdp, samples, 30_000);
    }
    if (!base) {
      console.error("veri akışı yok (ok) — cihaz bağlanmadı; kesinti üretilmedi.");
      process.exit(3);
    }
    console.log(`taban: ${base.text}${base.option ? ` · ${base.option}` : ""}`);

    // 2) Kesinti: `Kes` tıklanır; uyarı düşüşü aynı kayıtta yakalanır.
    const cutAt = Date.now();
    const clicked = await cdp.evaluate(`(() => {
      const btn = document.getElementById("btn-bt-disconnect");
      const ok = !!btn && !btn.disabled;
      if (ok) btn.click();
      return ok;
    })()`);
    if (!clicked) {
      console.error("'Kes' düğmesi basılamadı (yok/kapalı) — kesinti üretilmedi.");
      process.exit(3);
    }
    console.log(`kesinti: ${new Date(cutAt).toISOString()} · 'Kes' tıklandı — toparlanma bekleniyor…`);

    // 3) Toparlanma: önce uygulamanın kendi politikasına şans ver
    //    (ilk bekleme 1,5 s), gelmezse `--connect` ile kendimiz bağlan.
    let manualReconnect = false;
    let resumed = await waitFlowing(cdp, samples, 12_000);
    if (!resumed && opts.connect) {
      const device = await connectDevice(cdp, opts.connect);
      if (device) {
        manualReconnect = true;
        console.log(`elle yeniden bağlanılıyor: ${device.text}`);
        resumed = await waitFlowing(cdp, samples, Math.max(20_000, opts.waitMs));
      }
    }

    const result = recoverySummary(samples);
    const pageInfo = await cdp.evaluate(`({ title: document.title, href: location.href })`);
    const evidence = {
      version: 1,
      kind: "recovery",
      artificial: true,
      manualReconnect,
      measuredAt: new Date().toISOString(),
      cutAt,
      reconnectBaseDelayMs: RECONNECT_BASE_DELAY_MS,
      device: {
        link: base.link,
        option: base.option,
        dbm: dbmOf(base.option),
      },
      page: pageInfo,
      result,
      samples,
    };
    fs.mkdirSync(path.dirname(opts.json), { recursive: true });
    fs.writeFileSync(opts.json, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
    console.log(`\nsonuç: ${result.ok ? "TOPARLANDI" : `ölçülemedi — ${result.reason}`}`);
    if (result.ok) {
      const offlineMs = result.offlineAt ? result.offlineAt - result.cutAt : 0;
      console.log(`  kesinti: ${(result.outageMs / 1000).toFixed(1)} sn`
        + ` (bağlantı ${(offlineMs / 1000).toFixed(1)} sn sonra koptu)`);
      console.log(`  paket hızı: ${result.rateBefore} → ${result.rateAfter} /sn`);
      console.log(`  toparlanma: ${manualReconnect ? "elle (yapay)" : "uygulamanın kendi politikasıyla"}`);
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
