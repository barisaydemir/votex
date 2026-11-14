#!/usr/bin/env node
/**
 * aethonPair.mjs — TEK KOMUT: AETHON'u yeniden derle + iki düğümü eşleştir.
 *
 * Neden: AETHON API'si YALNIZ geri döngüde dinler, yani PC'den tablete komut
 * gönderilemez. Bu yüzden eşleştirme "ticket" dosyasıyla yapılır:
 *
 *   1) PC'de:      node scripts/aethonPair.mjs --rebuild
 *      → düğümü durdurur, `cargo build --release` koşar, düğümü yeniden başlatır,
 *        kendi kimliğini `.aethon-pair/aethon-<peer>.json` olarak YAZAR.
 *   2) Dosyayı tablete kopyala, orada:  node scripts/aethonPair.mjs --ticket <dosya>
 *      → PC'yi güvenilir eş yapar (trust + dial), KENDİ ticket'ını aynı klasöre yazar.
 *   3) O dosyayı PC'ye geri kopyala, PC'de komutu bir kez daha koş
 *      → tabletin ticket'ını otomatik bulur ve iki yönlü eşleşme tamamlanır.
 *
 * Dürüstlük kapıları:
 *  - "eşleşti" hükmü yalnız `trusted_peers` artar ve `connected_peers ≥ 1` ise verilir;
 *    trust isteği 200 dönse bile bağlantı kurulmadıysa "bağlantı YOK" denir,
 *  - karşı ticket'ta yalnız GERÇEK ağ adresleri denenir (127.0.0.1 atlanır — karşı
 *    makinenin loopback'i buradan erişilemez),
 *  - derleme başarısızsa düğüm yeniden başlatılmaz ve eşleştirme yapılmaz.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { AETHON_API_BASE, AETHON_DEV_KEY } from "../ui/live/aethonPublish.js";
import { parseStatus, pairPlan } from "./aethonSetup.mjs";

/** Varsayılan ticket klasörü (depo kökünde). */
export const PAIR_DIR = ".aethon-pair";
/** Derleme sonrası düğümün ayağa kalkması için beklenecek süre. */
export const START_TIMEOUT_MS = 30_000;

/** netstat çıktısından portu dinleyen PID (yoksa 0). */
export function parseListeningPid(text, port = 9000) {
  const lines = String(text ?? "").split(/\r?\n/);
  for (const line of lines) {
    if (!line.includes("LISTENING")) continue;
    if (!new RegExp(`:${port}\\s`).test(line)) continue;
    const pid = Number(line.trim().split(/\s+/).pop());
    if (Number.isInteger(pid) && pid > 0) return pid;
  }
  return 0;
}

/** Bu makinenin eşleştirme ticket'ı (kimlik + erişilebilir adresler). */
export function pairTicket({ peerId = "", addrs = [], name = "", role = "", now = Date.now() } = {}) {
  const id = String(peerId || "").trim();
  if (!id) throw new Error("peer_id okunamadı — ticket yazılmaz");
  return {
    peer_id: id,
    addrs: (Array.isArray(addrs) ? addrs : []).map(String).filter(Boolean),
    name: String(name || ""),
    role: String(role || ""),
    at: Number(now),
  };
}

/** Ticket dosya adı — kimlik başına tek dosya (üzerine yazılır). */
export function ticketFileName(peerId) {
  return `aethon-${String(peerId || "").trim()}.json`;
}

/**
 * Karşı tarafın ticket'ında DENERİLECEK adresler.
 * Loopback atlanır (karşı makinenin 127.0.0.1'i buradan erişilemez) ve
 * `/p2p/<peer>` eklenir (libp2p dial biçimi).
 */
export function dialTargets({ addrs = [], peerId = "" } = {}) {
  const id = String(peerId || "").trim();
  if (!id) return [];
  const out = [];
  for (const raw of Array.isArray(addrs) ? addrs : []) {
    const addr = String(raw || "").trim();
    if (!addr.includes("/tcp/")) continue;
    if (addr.includes("/ip4/127.") || addr.includes("/ip6/::1")) continue;
    const base = addr.replace(/\/p2p\/.*$/, "");
    const full = `${base}/p2p/${id}`;
    if (!out.includes(full)) out.push(full);
  }
  return out;
}

/** Klasördeki ticket'lardan bizim olmayanı seçer (yoksa `null`). */
export function foreignTicket(tickets = [], ownPeerId = "") {
  const own = String(ownPeerId || "").trim();
  for (const ticket of Array.isArray(tickets) ? tickets : []) {
    const id = String(ticket?.peer_id || "").trim();
    if (id && id !== own) return ticket;
  }
  return null;
}

/** Ticket dosyası içeriğini okur (bozuk → `null`). */
export function readTicket(text) {
  try {
    const parsed = JSON.parse(String(text || ""));
    const id = String(parsed?.peer_id || "").trim();
    if (!id) return null;
    return {
      peer_id: id,
      addrs: Array.isArray(parsed?.addrs) ? parsed.addrs.map(String) : [],
      name: String(parsed?.name || ""),
      role: String(parsed?.role || ""),
      at: Number(parsed?.at) || 0,
    };
  } catch {
    return null;
  }
}

/** Eşleşme hükmü: güvenilen eş sayısı ve bağlantı birlikte okunur. */
export function pairVerdict({ trusted = [], connected = 0, theirPeerId = "" } = {}) {
  const list = Array.isArray(trusted) ? trusted.map(String) : [];
  const theirs = String(theirPeerId || "").trim();
  const trustedThem = theirs ? list.includes(theirs) : false;
  const online = Number(connected) > 0;
  if (trustedThem && online) return { ok: true, text: "iki yönlü eşleşme HAZIR — düğümler bağlı" };
  if (trustedThem && !online) return { ok: false, text: "güven eklendi ama BAĞLANTI YOK — ağ/port (TCP 9000) ve güvenlik duvarı" };
  if (!theirs) return { ok: false, text: "karşı ticket yok — diğer makinede komutu koş, dosyayı buraya kopyala" };
  return { ok: false, text: `karşı peer güvenilir listede DEĞİL (${theirs}) — trust isteği başarısız olmuş olabilir` };
}

async function apiJson(base, path, { apiKey = AETHON_DEV_KEY, method = "GET", body = null, timeoutMs = 6000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { "x-api-key": String(apiKey || ""), ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    let json = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { status: res.status, ok: res.ok === true, json };
  } finally {
    clearTimeout(timer);
  }
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Portu dinleyen AETHON süreçlerini kapatır (yalnız o PID). */
function stopDaemon(port) {
  let pids = [];
  try {
    const text = execFileSync("netstat", ["-ano"], { encoding: "utf8", windowsHide: true });
    const lines = text.split(/\r?\n/).filter((line) => line.includes("LISTENING") && new RegExp(`:${port}\\s`).test(line));
    pids = [...new Set(lines.map((line) => Number(line.trim().split(/\s+/).pop())).filter((pid) => Number.isInteger(pid) && pid > 0))];
  } catch {
    pids = [];
  }
  for (const pid of pids) {
    try {
      execFileSync("taskkill", ["/F", "/PID", String(pid)], { stdio: "ignore", windowsHide: true });
    } catch {
      /* zaten kapalı */
    }
  }
  // Port dinlemiyor ama ikiliyi kilitleyen bir aethon olabilir (mesh-only ya da
  // API'si bağlanamamış artık). ÖLÇÜLDÜ: yalnız port PID'ini kapatmak yetmedi,
  // cargo "failed to remove … aethon.exe (os error 5)" verdi. Derleme hedefi bu
  // depo olduğu için imgenin tamamı kapatılır; kurulu AETHON ayrı klasörde koşar.
  try {
    execFileSync("taskkill", ["/IM", "aethon.exe", "/F"], { stdio: "ignore", windowsHide: true });
  } catch {
    /* çalışan aethon yok */
  }
  return pids;
}

/** Düğümü arka planda başlatır ve API yanıt verene kadar bekler. */
async function startDaemon({ dir, base, apiKey }) {
  const exe = join(dir, "target", "release", "aethon.exe");
  if (!existsSync(exe)) return { ok: false, reason: `ikili yok: ${exe}` };
  const child = spawn(exe, [], { cwd: dir, detached: true, stdio: "ignore", windowsHide: true });
  child.unref();
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(700);
    try {
      const res = await apiJson(base, "/healthz", { apiKey, timeoutMs: 2000 });
      if (res.ok) return { ok: true, pid: child.pid, version: String(res.json?.version || "") };
    } catch {
      /* henüz açılmadı */
    }
  }
  return { ok: false, reason: `${Math.round(START_TIMEOUT_MS / 1000)} sn içinde API açılmadı` };
}

/** AETHON'u (yeniden) derler; düğüm çalışıyorsa önce durdurur. */
export async function rebuildAethon({ dir, apiPort = 9090, base = AETHON_API_BASE, apiKey = AETHON_DEV_KEY, log = console.log } = {}) {
  const root = resolve(dir || "");
  if (!existsSync(join(root, "Cargo.toml"))) {
    return { ok: false, reason: `AETHON projesi bulunamadı: ${root} (--dir ile ver)` };
  }
  const stopped = stopDaemon(apiPort);
  log(`  derleme     : cargo build --release (${root}) · durdurulan PID: ${stopped.join(", ") || "yok"}`);
  try {
    execFileSync("cargo", ["build", "--release"], { cwd: root, stdio: "inherit", windowsHide: true });
  } catch (error) {
    return { ok: false, reason: `derleme başarısız (${error?.status ?? "?"}) — düğüm BAŞLATILMADI` };
  }
  const started = await startDaemon({ dir: root, base, apiKey });
  return started.ok
    ? { ok: true, version: started.version, pid: started.pid, dir: root }
    : { ok: false, reason: `derleme tamam ama düğüm açılmadı: ${started.reason}` };
}

/** Ticket klasöründeki tüm ticket'lar. */
export function readTickets(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    try {
      const ticket = readTicket(readFileSync(join(dir, name), "utf8"));
      if (ticket) out.push({ file: join(dir, name), ...ticket });
    } catch {
      /* bozuk dosya atlanır */
    }
  }
  return out;
}

export function parseArgs(argv = []) {
  const argOf = (name, fallback = "") => {
    const index = argv.indexOf(name);
    return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
  };
  return {
    rebuild: argv.includes("--rebuild"),
    dir: argOf("--dir", "D:\\AETHON"),
    base: argOf("--base", AETHON_API_BASE),
    apiKey: argOf("--key", AETHON_DEV_KEY),
    out: resolve(argOf("--out", PAIR_DIR)),
    ticketPath: argOf("--ticket"),
    role: argOf("--role", ""),
    json: argv.includes("--json"),
  };
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isCli) {
  const opts = parseArgs(process.argv.slice(2));
  const base = String(opts.base).replace(/\/+$/, "");
  const lines = [];
  const log = (text) => (opts.json ? null : lines.push(text));

  log(`AETHON eşleştirme — ${base}`);

  if (opts.rebuild) {
    const built = await rebuildAethon({ dir: opts.dir, base, apiKey: opts.apiKey, log });
    if (!built.ok) {
      console.error(`✗ ${built.reason}`);
      process.exitCode = 2;
    } else {
      log(`  düğüm       : yeniden başlatıldı · sürüm ${built.version} · PID ${built.pid}`);
    }
  }

  if (!process.exitCode) {
    let status = null;
    try {
      status = parseStatus((await apiJson(base, "/api/v1/status", { apiKey: opts.apiKey })).json);
    } catch (error) {
      console.error(`✗ AETHON API'ye ulaşılamadı (${base}): ${error instanceof Error ? error.message : error}`);
      console.error("  → düğümü başlat (AETHON kısayolu / aethon.exe) ya da --base ile doğru adresi ver");
      process.exitCode = 2;
    }

    if (status) {
      mkdirSync(opts.out, { recursive: true });
      const ticket = pairTicket({ peerId: status.peerId, addrs: status.addrs, name: status.name, role: opts.role || "pc" });
      const ownPath = join(opts.out, ticketFileName(status.peerId));
      writeFileSync(ownPath, `${JSON.stringify(ticket, null, 2)}\n`, "utf8");
      const lan = status.addrs.filter((addr) => !addr.includes("/ip4/127.") && !addr.includes("/ip6/::1"));
      log(`  kimlik      : ${status.peerId || "okunamadı"}`);
      log(`  adres       : ${lan.join(", ") || "LAN adresi yok (mesh kapalı?)"}`);
      log(`  ticket      : ${ownPath}`);

      // Karşı taraf: açıkça verilen dosya ya da klasördeki yabancı ticket.
      let foreign = null;
      if (opts.ticketPath) {
        const text = existsSync(opts.ticketPath) ? readFileSync(resolve(opts.ticketPath), "utf8") : "";
        foreign = readTicket(text);
        if (!foreign) log(`  ⚠ ticket okunamadı: ${opts.ticketPath}`);
      }
      if (!foreign) foreign = foreignTicket(readTickets(opts.out), status.peerId);

      let theirs = "";
      if (foreign) {
        theirs = foreign.peer_id;
        const plan = pairPlan({ localPeerId: status.peerId, remotePeerId: foreign.peer_id, remoteAddrs: dialTargets(foreign) });
        const trust = await apiJson(base, "/api/v1/trust", { apiKey: opts.apiKey, method: "POST", body: plan.trustBody });
        log(`  karşı       : ${theirs}${foreign.name ? ` (${foreign.name})` : ""} · trust ${trust.status}`);
        if (plan.dialAddr) {
          const dial = await apiJson(base, "/api/v1/dial", { apiKey: opts.apiKey, method: "POST", body: { multiaddr: plan.dialAddr } });
          log(`  dial        : ${dial.status} · ${plan.dialAddr}`);
        } else {
          log("  dial        : atlandı (karşı tarafta LAN adresi yok) — yalnız güven eklendi");
        }
      }

      // Hüküm TEK okumadan: durum ve güven listesi birer kez çekilir.
      const statusJson = (await apiJson(base, "/api/v1/status", { apiKey: opts.apiKey })).json;
      const trustJson = (await apiJson(base, "/api/v1/trust", { apiKey: opts.apiKey })).json;
      const trustList = Array.isArray(trustJson?.peers) ? trustJson.peers.map(String) : [];
      const connected = Number(statusJson?.connected_peers) || 0;
      const verdict = pairVerdict({ trusted: trustList, connected, theirPeerId: theirs });
      log(`  güvenilen eş: ${trustList.length} · bağlı: ${connected}`);
      log("");
      log(`HÜKÜM: ${verdict.text}`);
      if (!foreign) log(`  → karşı makinede aynı komutu koş, ${ownPath} dosyasını bu klasöre getir/ticket olarak ver`);

      if (opts.json) {
        console.log(JSON.stringify({ ok: verdict.ok, own: ticket, foreign, verdict }, null, 2));
      } else {
        for (const line of lines) console.log(line);
      }
      process.exitCode = verdict.ok ? 0 : 1;
    }
  }
}
