#!/usr/bin/env node
/**
 * aethonTabletPair.mjs — TABLET için tek tık eşleştirme dosyası üretir.
 *
 * Neden: tablette Node/JSON aracı olmayabilir; kullanıcı çift tıklasın yeter.
 * Üretilen `.ps1` PC'nin kimliğini (peer_id) ve LAN adresini İÇİNDE taşır:
 *   1) yerel AETHON ayakta mı?                     (değilse çıkış 2 + ne yapmalı)
 *   2) PC'yi güvenilir eş yap                      (POST /api/v1/trust)
 *   3) PC'ye bağlan                                (POST /api/v1/dial, /p2p/<peer>)
 *   4) durumu yeniden oku → "HAZIR" yalnız connected_peers ≥ 1 ise (çıkış 1 değilse)
 * `-DryRun` hiçbir istek GÖNDERMEZ, yalnız planı yazar (sınanabilir).
 *
 * Kimlik/anahtar gömülüdür ama parametreyle ezilebilir (-ApiBase, -ApiKey).
 * Dosyalar varsayılan `AETHON-PAKET/` altına yazılır; tablete kopyalanır.
 */
import os from "node:os";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { PAIR_DIR } from "./aethonPair.mjs";

export const PAIR_SCRIPT_NAME = "AETHON-ESLESTIR";
export const DEFAULT_API_BASE = "http://127.0.0.1:9090";
export const DEFAULT_API_KEY = "aethon-local-dev-key";

/** Ticket klasöründeki en yeni geçerli ticket (yoksa `null`). */
export function latestTicket(dir) {
  if (!existsSync(dir)) return null;
  let best = null;
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    try {
      const parsed = JSON.parse(readFileSync(join(dir, name), "utf8"));
      const peerId = String(parsed?.peer_id || "").trim();
      if (!peerId) continue;
      const at = Number(parsed?.at) || 0;
      if (!best || at > best.at) best = { peerId, addrs: Array.isArray(parsed?.addrs) ? parsed.addrs.map(String) : [], at };
    } catch {
      /* bozuk dosya atlanır */
    }
  }
  return best;
}

/** Karşı makinede denenebilir adresler (loopback hariç, `/tcp/` taşıyanlar). */
/**
 * Geçerli hedef biçimi: yalnız `/ip4/<IPv4>/tcp/<port>`.
 *
 * ÖLÇÜLDÜ (Git Bash + MSYS): `--addr /ip4/192.168.1.4/tcp/9000` argümanı yol
 * sanılıp Windows yoluna çevriliyor (`/ip4/C:/Users/.../ip4/192.168.1.4/tcp/9000`)
 * ve dosyaya BOZUK hedef gömülüyordu; eski filtre yalnız `/tcp/` aradığı için
 * bunu kabul ediyordu. Artık biçim tam denetlenir — bozuk hedefle dosya üretilmez
 * (kabukta `MSYS_NO_PATHCONV=1` kullan ya da IPv4'ü `--addr` ile ver).
 */
export const LAN_TARGET_PATTERN = /^\/ip4\/(?:\d{1,3}\.){3}\d{1,3}\/tcp\/\d{1,5}$/;

/**
 * Bu makinenin KULLANILABİLİR LAN IPv4'leri (saf: `os.networkInterfaces()` çıktısı verilir).
 *
 * ÖLÇÜLDÜ (2026-11-12): PC'nin DHCP adresi bir günde `.23` → `.4` oldu ve gömülü
 * hedef bayatladı. Bu yüzden adres ARTIK ELLE yazılmıyor: oturumda o anki
 * arayüzlerden okunur. Loopback, APIPA (`169.254.x`) ve IPv6 elenir; özel LAN
 * aralıkları (192.168 / 10 / 172.16-31) öne alınır.
 */
export function lanTargets(interfaces = {}, port = 9000) {
  const out = [];
  for (const [name, list] of Object.entries(interfaces || {})) {
    for (const item of Array.isArray(list) ? list : []) {
      if (!item || item.internal) continue;
      const family = typeof item.family === "number" ? item.family : String(item.family || "");
      if (family !== 4 && family !== "IPv4") continue;
      const ip = String(item.address || "");
      if (!/^(?:\d{1,3}\.){3}\d{1,3}$/.test(ip)) continue;
      if (ip.startsWith("127.") || ip.startsWith("169.254.")) continue;
      out.push({ name, ip, addr: `/ip4/${ip}/tcp/${Number(port)}` });
    }
  }
  const rank = (ip) =>
    ip.startsWith("192.168.") ? 0 : ip.startsWith("10.") ? 1 : /^172\.(?:1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3;
  out.sort((a, b) => rank(a.ip) - rank(b.ip) || a.ip.localeCompare(b.ip));
  const seen = new Set();
  return out.filter((entry) => (seen.has(entry.addr) ? false : (seen.add(entry.addr), true)));
}

/** O anki LAN hedefleri (`/ip4/<IP>/tcp/<port>`), tekilleştirilmiş. */
export function detectAddrs({ port = 9000, interfaces = null } = {}) {
  const nets = interfaces || os.networkInterfaces();
  return reachableAddrs(lanTargets(nets, port).map((entry) => entry.addr));
}

/**
 * Eşleştirme hedeflerinin kaynağı — TEK karar yeri (CLI, oturum betiği ve test aynı).
 *
 * Sıra: açık `--addr` → `--from-ticket` → o anki arayüzler (`auto`) → ticket.
 * Yani IP değişince dosya kendiliğinden tazelenir; bayat dosya üretilmez.
 */
export function resolvePairAddrs({ explicitAddr = "", detected = [], ticketAddrs = [], useTicket = false, port = 9000 } = {}) {
  const clean = (value) => String(value || "").trim();
  if (clean(explicitAddr)) {
    const raw = clean(explicitAddr);
    const normalised = raw.startsWith("/")
      ? raw
      : raw.includes(":")
        ? `/ip4/${raw.split(":")[0]}/tcp/${raw.split(":")[1] || port}`
        : `/ip4/${raw.replace(/^\/+|\/+$/g, "")}/tcp/${Number(port)}`;
    return { addrs: reachableAddrs([normalised]), source: "explicit" };
  }
  if (useTicket && ticketAddrs.length) return { addrs: reachableAddrs(ticketAddrs), source: "ticket" };
  if (detected.length) return { addrs: reachableAddrs(detected), source: "auto" };
  if (ticketAddrs.length) return { addrs: reachableAddrs(ticketAddrs), source: "ticket" };
  return { addrs: [], source: "none" };
}

export function reachableAddrs(addrs = []) {
  return (Array.isArray(addrs) ? addrs : [])
    .map(String)
    .map((addr) => addr.replace(/\/p2p\/.*$/, ""))
    .filter((addr) => LAN_TARGET_PATTERN.test(addr))
    .filter((addr) => !addr.startsWith("/ip4/127."))
    .filter((addr, index, list) => list.indexOf(addr) === index);
}

const psString = (text) => String(text ?? "").replace(/`/g, "``").replace(/"/g, '`"').replace(/\$/g, "`$");

/** PowerShell gövdesi — plan/istek/hüküm tek dosyada. */
export function tabletPairScript({ peerId = "", addrs = [], apiBase = DEFAULT_API_BASE, apiKey = DEFAULT_API_KEY } = {}) {
  const id = String(peerId || "").trim();
  if (!id) throw new Error("peer_id gerekli — üretim yapılmaz");
  const targets = reachableAddrs(addrs);
  if (!targets.length) throw new Error("erişilebilir LAN adresi gerekli (--addr /ip4/<PC-IP>/tcp/9000)");
  const addrsPs = targets.map((addr) => `"${psString(addr)}"`).join(", ");
  return [
    "<#",
    `  ${PAIR_SCRIPT_NAME}.ps1 — AETHON tablet eşleştirme (tek tık).`,
    "  Bu dosya PC'nin kimliğini taşır; tablete kopyalanıp AETHON-ESLESTIR.cmd ile çalıştırılır.",
    "  -DryRun: hiçbir istek göndermez, yalnız planı yazar.",
    "#>",
    "param(",
    "  [switch]$DryRun,",
    `  [string]$ApiBase = "${psString(apiBase)}",`,
    `  [string]$ApiKey = "${psString(apiKey)}"`,
    ")",
    '$ErrorActionPreference = "Stop"',
    "",
    "function Fail($message, $code) {",
    '  Write-Host ""',
    '  Write-Host ("✗ " + $message) -ForegroundColor Red',
    "  exit $code",
    "}",
    "",
    `$PcPeerId = "${psString(id)}"`,
    `$PcAddrs = @(${addrsPs})`,
    "$Headers = @{ \"x-api-key\" = $ApiKey }",
    "$JsonHeaders = @{ \"x-api-key\" = $ApiKey; \"Content-Type\" = \"application/json\" }",
    "",
    "Write-Host \"AETHON eşleştirme — PC: $PcPeerId\"",
    "Write-Host (\"API: \" + $ApiBase)",
    "",
    "# 1) yerel düğüm ayakta mı?",
    "try {",
    '  $status = Invoke-RestMethod -Uri "$ApiBase/api/v1/status" -Headers $Headers -TimeoutSec 5',
    "} catch {",
    '  Fail "AETHON çalışmıyor ($ApiBase). Masaüstündeki AETHON kısayoluyla başlat, sonra bu dosyayı tekrar çalıştır." 2',
    "}",
    'Write-Host ("  yerel kimlik : " + $status.peer_id)',
    'Write-Host ("  defter       : " + $status.ledger_height)',
    "",
    "if ($DryRun) {",
    '  Write-Host "  [deneme] güven  : POST $ApiBase/api/v1/trust"',
    // PowerShell'de kaçış BACKTICK'tir; `\\"` sözdizimini bozuyordu (ölçüldü).
    // Bu yüzden tek tırnaklı (literal) PS dizesi kullanılır.
    "  $previewBody = '{\"peer_id\":\"' + $PcPeerId + '\"}'",
    '  Write-Host ("  [deneme] gövde  : " + $previewBody)',
    "  foreach ($addr in $PcAddrs) {",
    '    Write-Host ("  [deneme] dial   : POST $ApiBase/api/v1/dial  ->  " + $addr + "/p2p/" + $PcPeerId)',
    "  }",
    '  Write-Host "  [deneme] hiçbir istek GÖNDERİLMEDİ." -ForegroundColor Yellow',
    "  exit 0",
    "}",
    "",
    "# 2) PC'yi güvenilir eş yap",
    "try {",
    '  $body = @{ peer_id = $PcPeerId } | ConvertTo-Json -Compress',
    '  Invoke-RestMethod -Method Post -Uri "$ApiBase/api/v1/trust" -Headers $JsonHeaders -Body $body -TimeoutSec 8 | Out-Null',
    '  Write-Host "  güven        : eklendi"',
    "} catch {",
    '  Fail ("trust isteği başarısız: " + $_.Exception.Message) 3',
    "}",
    "",
    "# 3) PC'ye bağlan (LAN adresi varsa)",
    "$dialOk = $false",
    "foreach ($addr in $PcAddrs) {",
    "  $multiaddr = $addr + \"/p2p/\" + $PcPeerId",
    "  try {",
    '    $dialBody = @{ multiaddr = $multiaddr } | ConvertTo-Json -Compress',
    '    Invoke-RestMethod -Method Post -Uri "$ApiBase/api/v1/dial" -Headers $JsonHeaders -Body $dialBody -TimeoutSec 8 | Out-Null',
    '    Write-Host ("  dial         : " + $multiaddr)',
    "    $dialOk = $true",
    "    break",
    "  } catch {",
    '    Write-Host ("  dial uyarı   : " + $addr + " -> " + $_.Exception.Message) -ForegroundColor Yellow',
    "  }",
    "}",
    'if (-not $dialOk) { Write-Host "  dial         : atlandı (adres denenemedi) — güven eklendi" -ForegroundColor Yellow }',
    "",
    "# 4) bağlantı gerçekten kuruldu mu?",
    "Start-Sleep -Seconds 3",
    "try {",
    '  $after = Invoke-RestMethod -Uri "$ApiBase/api/v1/status" -Headers $Headers -TimeoutSec 5',
    "} catch {",
    '  Fail "durum yeniden okunamadı" 4',
    "}",
    'Write-Host ""',
    'Write-Host ("  güvenilen eş : " + $after.trusted_peers)',
    'Write-Host ("  bağlı düğüm  : " + $after.connected_peers)',
    'Write-Host ("  senin kimliğin (PC tarafına bildir): " + $after.peer_id)',
    "",
    "if ([int]$after.connected_peers -ge 1) {",
    '  Write-Host "HÜKÜM: eşleşme HAZIR — düğümler bağlı." -ForegroundColor Green',
    "  exit 0",
    "}",
    'Write-Host "HÜKÜM: güven eklendi ama BAĞLANTI YOK." -ForegroundColor Yellow',
    'Write-Host "  · İki cihaz aynı ağda mı? (PC hotspot / telefon hotspot)"',
    'Write-Host "  · Windows güvenlik duvarında TCP 9000 izinli mi? (PC tarafı)"',
    'Write-Host "  · PC tarafında AETHON çalışıyor mu?"',
    "exit 1",
    "",
  ].join("\r\n");
}

/** Çift tıklanan başlatıcı (.cmd) — PowerShell'i baypas politikasıyla çağırır. */
export function tabletLauncher({ scriptName = PAIR_SCRIPT_NAME } = {}) {
  return [
    "@echo off",
    "setlocal",
    // .cmd yalnız ASCII: cmd konsolu Türkçe karakterleri kod sayfasına göre bozar.
    "title AETHON eslestirme",
    `powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0${scriptName}.ps1" %*`,
    "set CODE=%ERRORLEVEL%",
    "echo.",
    "if not \"%CODE%\"==\"0\" echo Cikis kodu: %CODE% -- yukaridaki mesaja bak.",
    "pause",
    "",
  ].join("\r\n");
}

/** İki dosyayı yazar; yazılan yolları döner. */
export function writeTabletPair({ outDir, peerId, addrs, apiBase, apiKey }) {
  mkdirSync(outDir, { recursive: true });
  const ps1Path = join(outDir, `${PAIR_SCRIPT_NAME}.ps1`);
  const cmdPath = join(outDir, `${PAIR_SCRIPT_NAME}.cmd`);
  // BOM ŞART: Windows PowerShell 5.1 BOM'suz UTF-8 dosyayı ANSI okur ve Türkçe
  // karakterler string sınırlarını bozar (ölçüldü: "Missing closing '}'" + bozuk metin).
  writeFileSync(ps1Path, `\uFEFF${tabletPairScript({ peerId, addrs, apiBase, apiKey })}`, "utf8");
  writeFileSync(cmdPath, tabletLauncher(), "utf8");
  return { ps1Path, cmdPath };
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isCli) {
  const args = process.argv.slice(2);
  const argOf = (name, fallback = "") => {
    const index = args.indexOf(name);
    return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
  };
  const outDir = resolve(argOf("--out", "AETHON-PAKET"));
  const explicitPeer = argOf("--peer");
  const explicitAddr = argOf("--addr");
  const port = Number(argOf("--port", "9000"));
  const ticket = explicitPeer ? null : latestTicket(resolve(argOf("--from", PAIR_DIR)));
  const peerId = explicitPeer || ticket?.peerId || "";
  // IP ARTIK OTOMATİK: `--addr` verilmediyse o anki arayüzlerden okunur (bayat dosya yok).
  const { addrs, source } = resolvePairAddrs({
    explicitAddr,
    detected: explicitAddr ? [] : detectAddrs({ port }),
    ticketAddrs: ticket?.addrs || [],
    useTicket: args.includes("--from-ticket"),
    port,
  });
  const apiBase = argOf("--base", DEFAULT_API_BASE);
  const apiKey = argOf("--key", DEFAULT_API_KEY);

  try {
    const { ps1Path, cmdPath } = writeTabletPair({ outDir, peerId, addrs, apiBase, apiKey });
    console.log("✅ tablet eşleştirme dosyaları hazır:");
    console.log(`   PC kimliği : ${peerId}`);
    console.log(`   PC adresi  : ${reachableAddrs(addrs).join(", ")} (kaynak: ${source})`);
    console.log(`   ${cmdPath}`);
    console.log(`   ${ps1Path}`);
    console.log("   → iki dosyayı tablete kopyala, AETHON-ESLESTIR.cmd çift tıkla (denemek için: -DryRun)");
  } catch (error) {
    console.error(`✗ üretilmedi: ${error instanceof Error ? error.message : error}`);
    console.error("  → PC'de önce: node scripts/aethonPair.mjs   (ticket yazar) ya da --peer/--addr ver");
    process.exitCode = 2;
  }
}
