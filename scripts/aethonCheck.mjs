#!/usr/bin/env node
/**
 * aethonCheck.mjs — TEK KOMUT: tablette kurulumdan sonra "VOTEX yayını geldi mi?"
 *
 * İki yolu da ölçer ve hangisinin taze olduğunu söyler:
 *   · AETHON düğümü  : bu makinedeki AETHON (`127.0.0.1:9090`, `x-api-key`) →
 *     `/healthz` (sürüm) + `/api/v1/ledger` → `votex.live` kaydı + tazelik,
 *   · köprü          : PC'deki köprü (`http://<PC-IP>:1422`) → sayfa + `/snapshot`;
 *     "akıyor" hükmü İKİ okuma arasında yayının DEĞİŞMESİYLE kurulur (tek okuma
 *     donmuş bir yayını canlı gösterirdi).
 *
 * Dürüstlük kapıları (mevcut modüllerin AYNISI — ikinci tazelik kuralı yok):
 *  - tazelik `ui/live/aethonFeed.js` (AETHON_STALE_MS) ve `ui/live/relayClient.js`
 *    (RELAY_STALE_MS) kararlarından okunur,
 *  - nokta çözümü `snapshotFromAethonRecord` / `relaySnapshotFromJson` ile yapılır;
 *    çözülemeyen yayın "geldi" SAYILMAZ,
 *  - ulaşılamayan düğüm ile "düğüm var ama yayın yok" AYRI sebep ve AYRI çıkış kodu.
 *
 * Çıkış kodu: 0 = taze yayın var (AETHON ve/veya köprü) · 1 = erişildi ama taze
 * yayın yok · 2 = hiçbir yol erişilemedi (AETHON kapalı / köprü kapalı).
 *
 * Kullanım:
 *   node scripts/aethonCheck.mjs                        (yalnız AETHON, yerel)
 *   node scripts/aethonCheck.mjs --lan 192.168.1.23      (AETHON + köprü 1422)
 *   node scripts/aethonCheck.mjs --relay http://192.168.1.23:1422
 *   node scripts/aethonCheck.mjs --base http://127.0.0.1:9090 --key <anahtar> --json
 */
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { AETHON_API_BASE, AETHON_DEV_KEY, AETHON_TOPIC, snapshotFromAethonRecord } from "../ui/live/aethonPublish.js";
import { AETHON_STALE_MS, aethonLedgerUrl, latestTopicRecord, readAethonRecord } from "../ui/live/aethonFeed.js";
import { RELAY_STALE_MS, relaySnapshotFromJson } from "../ui/live/relayClient.js";
import { RELAY_PORT } from "./liveRelay.mjs";

/** Tek okuma zaman aşımı (ms) — kapalı portta komut asılı kalmasın. */
export const CHECK_TIMEOUT_MS = 3000;
/** "Akıyor" hükmü için iki köprü okuması arası bekleme (ms). */
export const RELAY_FLOW_WINDOW_MS = 1300;

/**
 * AETHON defter satırlarından okuma hükmü (saf).
 *
 * @param {{records?:Array, now?:number, staleMs?:number, topic?:string}} input
 */
export function aethonReading({ records = [], now = Date.now(), staleMs = AETHON_STALE_MS, topic = AETHON_TOPIC } = {}) {
  const list = Array.isArray(records) ? records : [];
  const topicRecords = list.filter((row) => String(row?.topic || "") === String(topic)).length;
  const record = latestTopicRecord(list, { topic });
  const verdict = readAethonRecord(record, { now, staleMs, topic });
  const snapshot = verdict.snapshot || null;
  const at = Number(snapshot?.at);
  return {
    records: list.length,
    topicRecords,
    fresh: Boolean(snapshot),
    points: snapshot ? snapshot.points.length : 0,
    at: Number.isFinite(at) && at > 0 ? at : null,
    ageMs: Number.isFinite(at) && at > 0 ? Math.max(0, Number(now) - at) : null,
    reason: verdict.reason,
  };
}

/** Köprü anlık görüntüsünden okuma hükmü (saf). `receivedAt` = yerel alma zamanı. */
export function relayReading({ payload = null, receivedAt = 0, now = 0, staleMs = RELAY_STALE_MS } = {}) {
  const snapshot = relaySnapshotFromJson(payload);
  if (!snapshot.ok) return { fresh: false, points: 0, at: snapshot.at, reason: snapshot.reason };
  const age = Math.max(0, Number(now || receivedAt) - Number(receivedAt || now || 0));
  if (!(age <= Number(staleMs))) {
    return { fresh: false, points: snapshot.points.length, at: snapshot.at, reason: `köprü yayını ${Math.round(age / 1000)} sn önce alındı (bayat)` };
  }
  return { fresh: true, points: snapshot.points.length, at: snapshot.at, reason: null };
}

/** İki köprü okuması "akıyor" mu? Tek okuma donmuş yayını canlı gösteremez. */
export function relayFlow({ first = null, second = null } = {}) {
  const a = first?.at ?? null;
  const b = second?.at ?? null;
  const pointsChanged = Number(first?.points || 0) !== Number(second?.points || 0);
  if (!a || !b) return { flowing: false, reason: "iki okumadan biri boş" };
  if (a === b && !pointsChanged) return { flowing: false, reason: "iki okuma arasında yayın DEĞİŞMEDİ (donmuş)" };
  return { flowing: true, reason: null };
}

/**
 * Hüküm: taze yayın var mı? `exitCode` üç kademeli (0 taze · 1 ulaşıldı ama yok · 2 ulaşılamadı).
 */
export function checkVerdict({ aethon = null, relay = null } = {}) {
  const aethonFresh = aethon?.fresh === true;
  const relayFresh = relay?.fresh === true;
  const reached = aethon?.reachable === true || relay?.reachable === true;
  const ok = aethonFresh || relayFresh;
  return {
    ok,
    aethonFresh,
    relayFresh,
    exitCode: ok ? 0 : reached ? 1 : 2,
    source: aethonFresh && relayFresh ? "ikisi" : aethonFresh ? "aethon" : relayFresh ? "relay" : "yok",
  };
}

const fmtAge = (ms) => {
  if (ms === null || ms === undefined || !Number.isFinite(Number(ms))) return "yaş bilinmiyor";
  const seconds = Math.round(Number(ms) / 1000);
  return seconds <= 0 ? "şimdi" : `${seconds} sn önce`;
};

/** Rapor satırları (saf; CLI ve test aynı metni okur). */
export function reportLines({ aethon = null, relay = null, latency = {} } = {}) {
  const lines = [];
  const a = aethon || {};
  if (a.skipped) {
    lines.push(`  · AETHON düğümü : atlandı (${a.reason || "istenmedi"})`);
  } else if (!a.reachable) {
    lines.push(`  ✗ AETHON düğümü : ${a.baseUrl || AETHON_API_BASE} yanıt vermedi (${a.reason || "sebep yok"})`);
    lines.push("    → AETHON kapalı: kurulum klasöründeki BASLAT.cmd ile başlat");
  } else {
    lines.push(`  ✓ AETHON düğümü : ${a.baseUrl || AETHON_API_BASE} · sürüm ${a.version || "?"} · ${a.records ?? 0} kayıt`);
    if (a.fresh) {
      lines.push(`  ✓ yayın (AETHON): ${AETHON_TOPIC} · ${a.points} nokta · ${fmtAge(a.ageMs)} (taze)`);
    } else {
      lines.push(`  ✗ yayın (AETHON): ${a.reason || "yayın yok"}${a.topicRecords ? ` · ${AETHON_TOPIC} kaydı var ama taze değil` : ""}`);
      lines.push("    → PC'de VOTEX açık ve cihaza bağlı olmalı (yayın 1 sn'de bir gider)");
    }
  }

  const r = relay || {};
  if (r.skipped) {
    lines.push(`  · köprü         : atlandı (${r.reason || "--relay/--lan verilmedi"})`);
  } else if (!r.reachable) {
    lines.push(`  ✗ köprü         : ${r.baseUrl || "?"} yanıt vermedi (${r.reason || "sebep yok"})`);
    lines.push("    → PC'de köprüyü aç: npm run relay");
  } else {
    lines.push(`  ✓ köprü sayfası : ${r.baseUrl} · ${r.pageStatus} ${r.contentType || ""}`);
    if (r.fresh && r.flowing !== false) {
      lines.push(`  ✓ yayın (köprü) : ${r.points} nokta · ${latency.relayMs ? `${latency.relayMs} ms` : "iki okuma arasında değişti"}`);
    } else {
      lines.push(`  ✗ yayın (köprü) : ${r.reason || "yayın yok"}`);
      lines.push("    → PC'de uygulama açık + cihazdan ölçüm geliyor olmalı");
    }
  }

  const verdict = checkVerdict({ aethon, relay });
  lines.push("");
  if (verdict.ok) {
    lines.push(`HÜKÜM: VOTEX yayını ULAŞIYOR (${verdict.source === "ikisi" ? "AETHON + köprü" : verdict.source === "aethon" ? "AETHON düğümü" : "köprü"})`);
  } else if (verdict.exitCode === 1) {
    lines.push("HÜKÜM: yola erişildi ama TAZE VOTEX yayını YOK — yukarıdaki sebep");
  } else {
    lines.push("HÜKÜM: hiçbir yola erişilemedi — AETHON düğümü ve/veya köprü kapalı");
  }
  return lines;
}

async function fetchJson(url, { apiKey = "", timeoutMs = CHECK_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: apiKey ? { "x-api-key": apiKey } : undefined,
      signal: controller.signal,
      cache: "no-store",
    });
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return { status: res.status, ok: res.ok === true, contentType: res.headers.get("content-type") || "", body };
  } finally {
    clearTimeout(timer);
  }
}

/** AETHON düğümünü ve `votex.live` yayınını ölçer. */
export async function runAethonCheck({ baseUrl = AETHON_API_BASE, apiKey = AETHON_DEV_KEY, now = () => Date.now(), staleMs = AETHON_STALE_MS } = {}) {
  const base = String(baseUrl || AETHON_API_BASE).replace(/\/+$/, "");
  let health;
  try {
    health = await fetchJson(`${base}/healthz`);
  } catch (error) {
    return { skipped: false, reachable: false, baseUrl: base, reason: error instanceof Error ? error.message : String(error) };
  }
  if (!health.ok) {
    return { skipped: false, reachable: false, baseUrl: base, reason: `healthz HTTP ${health.status}` };
  }
  const version = String(health.body?.version || "");
  let ledger;
  try {
    ledger = await fetchJson(aethonLedgerUrl(base), { apiKey });
  } catch (error) {
    return { skipped: false, reachable: true, baseUrl: base, version, reason: `defter okunamadı: ${error instanceof Error ? error.message : String(error)}` };
  }
  if (!ledger.ok) {
    return { skipped: false, reachable: true, baseUrl: base, version, reason: `defter HTTP ${ledger.status}${ledger.status === 401 ? " — anahtar (x-api-key) yanlış" : ""}` };
  }
  const reading = aethonReading({ records: ledger.body?.records, now: now(), staleMs });
  return { skipped: false, reachable: true, baseUrl: base, version, ...reading };
}

/** Köprüyü ölçer: sayfa + iki `/snapshot` okuması (akış kanıtı). */
export async function runRelayCheck({ relayUrl = "", now = () => Date.now(), staleMs = RELAY_STALE_MS, flowWindowMs = RELAY_FLOW_WINDOW_MS } = {}) {
  const base = String(relayUrl || "").replace(/\/+$/, "");
  if (!base) return { skipped: true, reason: "--relay/--lan verilmedi" };
  let page;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
    try {
      const res = await fetch(`${base}/`, { signal: controller.signal, cache: "no-store" });
      page = { status: res.status, ok: res.ok === true, contentType: res.headers.get("content-type") || "" };
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    return { skipped: false, reachable: false, baseUrl: base, reason: error instanceof Error ? error.message : String(error) };
  }
  if (!page.ok) return { skipped: false, reachable: false, baseUrl: base, reason: `sayfa HTTP ${page.status}` };

  let first;
  try {
    first = await fetchJson(`${base}/snapshot`);
  } catch (error) {
    return { skipped: false, reachable: true, baseUrl: base, pageStatus: page.status, contentType: page.contentType, reason: `snapshot okunamadı: ${error instanceof Error ? error.message : String(error)}` };
  }
  const startedAt = now();
  const reading = relayReading({ payload: first.body, receivedAt: startedAt, now: startedAt, staleMs });
  if (!reading.fresh) {
    return { skipped: false, reachable: true, baseUrl: base, pageStatus: page.status, contentType: page.contentType, ...reading };
  }
  await new Promise((done) => setTimeout(done, Math.max(300, Number(flowWindowMs) || RELAY_FLOW_WINDOW_MS)));
  let second;
  try {
    second = await fetchJson(`${base}/snapshot`);
  } catch (error) {
    return { skipped: false, reachable: true, baseUrl: base, pageStatus: page.status, contentType: page.contentType, fresh: false, points: reading.points, reason: `ikinci okuma başarısız: ${error instanceof Error ? error.message : String(error)}` };
  }
  const after = now();
  const secondReading = relayReading({ payload: second.body, receivedAt: after, now: after, staleMs });
  const flow = relayFlow({ first: reading, second: secondReading });
  return {
    skipped: false,
    reachable: true,
    baseUrl: base,
    pageStatus: page.status,
    contentType: page.contentType,
    fresh: secondReading.fresh && flow.flowing,
    flowing: flow.flowing,
    points: secondReading.points,
    reason: flow.flowing ? null : flow.reason,
    latencyMs: after - startedAt,
  };
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isCli) {
  const args = process.argv.slice(2);
  const argOf = (name, fallback = "") => {
    const index = args.indexOf(name);
    return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
  };
  const lan = argOf("--lan");
  const baseUrl = argOf("--base", AETHON_API_BASE);
  const apiKey = argOf("--key", AETHON_DEV_KEY);
  const relayUrl = argOf("--relay", lan ? `http://${lan}:${RELAY_PORT}` : "");
  const wantJson = args.includes("--json");
  const skipAethon = args.includes("--no-aethon");

  const started = Date.now();
  const [aethon, relay] = await Promise.all([
    skipAethon ? Promise.resolve({ skipped: true, reason: "--no-aethon" }) : runAethonCheck({ baseUrl, apiKey }),
    runRelayCheck({ relayUrl }),
  ]);
  const verdict = checkVerdict({ aethon, relay });

  if (wantJson) {
    console.log(JSON.stringify({ at: new Date(started).toISOString(), aethon, relay, verdict }, null, 2));
  } else {
    console.log("AETHON / köprü — VOTEX yayın kontrolü");
    for (const line of reportLines({ aethon, relay, latency: { relayMs: relay?.latencyMs || 0 } })) console.log(line);
  }
  process.exitCode = verdict.exitCode;
}
