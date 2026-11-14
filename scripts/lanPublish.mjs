#!/usr/bin/env node
/**
 * lanPublish.mjs — SAHADA TEK KOMUT: LAN IP'yi bul, 1421/1422'yi denetle,
 * tablete yazılacak adresi bas.
 *
 * Neden: sahada internet yok; tablet aynı ağdaki tarayıcıda çalışıyor ve
 * yayın PC'nin LAN IP'sinden gider. Operatörün elle `ipconfig` okuyup port
 * denetlemesi yerine tek çıktı: "tablete şu adresi yaz".
 *
 * Ölçüm kuralları (tahmin yok):
 *  - IP YALNIZ gerçek arayüzlerden okunur (`os.networkInterfaces`), paket
 *    gönderilmez; link-local (169.254) ve IPv6 adresleri seçilmez.
 *  - PORT denetimi TCP BAĞLANTISIYLA ölçülür (127.0.0.1): dinleyen yoksa
 *    "kapalı" denir, "açık olmalı" denmez.
 *  - GÜVENLİK DUVARI kuralı `netsh` ile SORULUR; netsh yoksa/okunamıyorsa
 *    sonuç "ölçülemedi" kalır (uydurma "kural var" yazılmaz).
 *  - Kural YAZILMAZ: varsayılan yalnız denetimdir. `--fix-firewall` yönetici
 *    ister; komut ekrana yazılır, başarısızsa sebebi yazılır.
 *
 * Kullanım:
 *   npm run lan                     # denetim + tablet adresi
 *   npm run lan -- --json           # makine okunur
 *   npm run lan -- --exe "C:\...\votex.exe"   # kural komutunda bu exe
 *   npm run lan -- --fix-firewall   # kuralı eklemeyi DENE (yönetici gerekir)
 */

import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

/** Tablet sayfası (gömülü arayüz) — Rust `TABLET_PAGE_ADDR` ile aynı. */
export const PAGE_PORT = 1421;
/** Köprü (salt-okuma anlık görüntü) — Rust `TABLET_RELAY_ADDR` ile aynı. */
export const RELAY_PORT = 1422;
/** Kural adı: tek yerde durur (ekleme komutu ve denetim aynı adı kullanır). */
export const FIREWALL_RULE = "Votex tablet";
/** Port denetimi için bağlantı zaman aşımı. */
export const PROBE_TIMEOUT_MS = 700;

/**
 * Özel ağ sıralaması: 192.168 > 10 > 172.16-31 > diğer. Hotspot (192.168.137.x)
 * ve ev/ofis ağları (192.168.x, 10.x) öne çıksın diye; genel IP arama YOK
 * (sahada internet olmayabilir).
 */
export function privateRank(address) {
  const parts = String(address || "").split(".").map((v) => Number(v));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return 9;
  const [a, b] = parts;
  if (a === 192 && b === 168) return 0;
  if (a === 10) return 1;
  if (a === 172 && b >= 16 && b <= 31) return 2;
  return 3;
}

/**
 * LAN IP'sini GERÇEK arayüzlerden seçer.
 *
 * Elenenler: iç adresler (loopback), IPv6, link-local (169.254 — DHCP yoksa
 * görünen adres; tablet ona ulaşamaz) ve 0.0.0.0.
 * @param {ReturnType<typeof os.networkInterfaces>} [interfaces]
 * @returns {{address:string, iface:string, rank:number}|null}
 */
export function pickLanIp(interfaces = os.networkInterfaces()) {
  const candidates = [];
  for (const [iface, list] of Object.entries(interfaces || {})) {
    for (const info of list || []) {
      const family = typeof info.family === "string" ? info.family : `IPv${info.family}`;
      if (family !== "IPv4") continue;
      if (info.internal) continue;
      const address = String(info.address || "").trim();
      if (!address || address === "0.0.0.0") continue;
      if (address.startsWith("169.254.")) continue;
      const rank = privateRank(address);
      if (rank === 9) continue;
      candidates.push({ address, iface: String(iface), rank });
    }
  }
  candidates.sort((a, b) => a.rank - b.rank || a.address.localeCompare(b.address));
  return candidates[0] || null;
}

/** Tabletin yazacağı adresler (IP yoksa boş dizge — uydurma adres yok). */
export function tabletUrls(ip, { pagePort = PAGE_PORT, relayPort = RELAY_PORT } = {}) {
  const host = String(ip || "").trim();
  if (!host) return { page: "", relay: "", snapshot: "" };
  return {
    page: `http://${host}:${pagePort}/`,
    relay: `http://${host}:${relayPort}`,
    snapshot: `http://${host}:${relayPort}/snapshot`,
  };
}

/** TCP ile "dinliyor mu?" ölçümü (bağlantı kurulursa açık). */
export function probePort(port, host = "127.0.0.1", timeoutMs = PROBE_TIMEOUT_MS) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (open) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(open);
    };
    const socket = net.connect({ port, host });
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

/**
 * netsh çıktısından kural hükmü.
 *
 * Üç durum AYRI: `unknown` = netsh hiç koşmadı (ölçülemedi, "yok" denmez),
 * `missing` = koştu ama kural yok, `present` = kural adı çıktıda var.
 * Etkinlik metnine bakılmaz (çıktı yerelleştirilmiş: "Enabled"/"Etkin").
 *
 * @param {{ran:boolean, ok:boolean, output?:string}} probe
 * @returns {"present"|"missing"|"unknown"}
 */
export function firewallVerdict(probe) {
  if (!probe || probe.ran !== true) return "unknown";
  return String(probe.output || "").includes(FIREWALL_RULE) ? "present" : "missing";
}

/**
 * Kural ekleme denemesinin DÜRÜST hükmü.
 *
 * Ölçülen kusur (0.4.497): netsh hata kodu döndürdüğünde hata stderr'e gidiyordu
 * ve sarmalayıcı "çıktı var" diye başarı sanıyordu — yönetici olmadan
 * "kural eklendi" yazıldı, oysa kural YOKTU. Bu yüzden karar yalnız EKLEME
 * SONRASI YENİDEN SORGUYA bakar.
 *
 * @param {{after:"present"|"missing"|"unknown", addOk:boolean, addOutput?:string}} result
 * @returns {string}
 */
export function fixMessage({ after, addOk, addOutput }) {
  if (after === "present") return addOk ? "kural eklendi (yeniden sorguyla doğrulandı)" : "kural zaten vardı";
  if (after === "unknown") return "kural durumu ÖLÇÜLEMEDİ — netsh okunamadı";
  const first = String(addOutput || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)[0] || "netsh hata kodu";
  return `kural EKLENEMEDİ — yönetici gerekir (${first})`;
}

/** Kuralı ekleme komutu (yönetici kabuğunda tek satır). */
export function firewallAddCommand(exePath, { rule = FIREWALL_RULE } = {}) {
  const exe = String(exePath || "").trim();
  const program = exe ? `program="${exe}"` : 'program="<votex.exe yolu>"';
  return `netsh advfirewall firewall add rule name="${rule}" dir=in action=allow ${program} protocol=TCP localport=${PAGE_PORT},${RELAY_PORT} profile=any`;
}

/**
 * Hazırlık hükmü: tablet sahada açabilir mi?
 *
 * `ready` YALNIZ iki servis de dinliyorken ve LAN IP varsa true; eksik her
 * unsur kendi satırını ve komutunu üretir (tek "hazır değil" cümlesi operatörü
 * kör bırakırdı).
 */
export function readiness({ ip, page, relay, firewall, firewallProgram = "unknown" }) {
  const lines = [];
  let code = 0;
  if (!ip) {
    code = 2;
    lines.push("✗ LAN IP bulunamadı — PC bir ağa bağlı değil (Wi-Fi/hotspot açın, ağ türünü ÖZEL yapın)");
  } else {
    const urls = tabletUrls(ip);
    lines.push(`✅ LAN IP: ${ip}`);
    lines.push(`📱 Tabletin adres çubuğuna: ${urls.page}`);
    lines.push(`🔗 Köprü (sayfa kendi bulur, elle girmek gerekmez): ${urls.snapshot}`);
  }
  if (!page) {
    code = code || 1;
    lines.push(`✗ Sayfa servisi (${PAGE_PORT}) DİNLENMİYOR — masaüstü uygulamasını açın (açılışta kendisi açar)`);
    lines.push("  kaynaktan çalışıyorsanız: npm run dev:tablet  (+ köprü için: npm run relay)");
  } else {
    lines.push(`✅ Sayfa servisi ${PAGE_PORT} dinliyor`);
  }
  if (!relay) {
    code = code || 1;
    lines.push(`✗ Köprü (${RELAY_PORT}) DİNLENMİYOR — tablet canlı veri ALAMAZ (harita boş kalır)`);
    lines.push("  masaüstü uygulaması köprüyü açılışta kurar; kaynaktan: npm run relay");
  } else {
    lines.push(`✅ Köprü ${RELAY_PORT} dinliyor`);
  }
  if (firewall === "present" && firewallProgram === "mismatch") {
    code = code || 1;
    lines.push("⚠️ Kural BAŞKA bir exe için tanımlı — bu kurulumun gelen trafiği Public profilde ENGELLENİR");
    lines.push("   saha Wi-Fi'si internetsizken Windows ağı PUBLIC sayar; kuralı bu exe için ekleyin:");
    lines.push("   yönetici kabuğunda bir kez: npm run lan -- --fix-firewall");
  } else if (firewall === "missing") {
    code = code || 1;
    lines.push("⚠️ Gelen (inbound) kuralı YOK — saha ağı çoğu zaman Public olur ve tablet bağlanamaz");
    lines.push("   yönetici kabuğunda bir kez: npm run lan -- --fix-firewall");
  } else if (firewall === "present") {
    lines.push("✅ Güvenlik duvarı kuralı var");
  } else {
    lines.push("⚠️ Güvenlik duvarı ÖLÇÜLEMEDİ (netsh yok/okunamadı) — Windows'ta ilk açılışta izin isteyin");
  }
  return { ready: code === 0, code, lines };
}

/** `--exe` verilmediyse depodaki derlemeler aranır (kurulu yol bilinmiyorsa null). */
export function detectExe(root, platform = process.platform) {
  const name = platform === "win32" ? "votex.exe" : "votex";
  const candidates = [
    path.join(root, "target", "release", name),
    path.join(root, "target", "release", "votex-elic.exe"),
  ];
  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) return file;
    } catch {
      /* erişilemeyen aday atlanır */
    }
  }
  return null;
}

function netsh(args) {
  try {
    const output = execFileSync("netsh", args, { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    return { ran: true, ok: true, output: String(output || "") };
  } catch (error) {
    // netsh yoksa "ölçülemedi"; koştuysa hata metni stdout/stderr'den birlikte okunur.
    if (error?.code === "ENOENT") return { ran: false, ok: false, output: "" };
    const text = `${error?.stdout || ""}${error?.stderr || ""}`.trim();
    return { ran: true, ok: false, output: text };
  }
}

/**
 * Kuralın HANGİ exe için tanımlı olduğunu okur.
 *
 * Ölçülen tuzak: kural yalnız ADIYLA soruluyordu; eski kurulumun yolunu
 * (`C:\\Program Files\\Votex\\Votex.exe`) taşıyan bir kural "var" görünür ama
 * sahada farklı bir kopya çalıştırıldığında o kopyanın gelen trafiği Public
 * profilde ENGELLENİR — evde ağ ÖZEL, sahada (internetsiz) PUBLIC olur.
 *
 * @param {{ran:boolean, output?:string}} probe
 * @param {string} exePath ölçülen/çalışan exe yolu
 * @returns {{state:"match"|"mismatch"|"unknown", program:string|null}}
 */
export function firewallProgramMatch(probe, exePath) {
  if (!probe || probe.ran !== true) return { state: "unknown", program: null };
  const m = /(?:program|uygulama)[^\r\n:]*:\s*([^\r\n]+\.exe)/i.exec(String(probe.output || ""));
  const program = m ? m[1].trim() : null;
  const exe = String(exePath || "").trim();
  if (!program || !exe) return { state: "unknown", program };
  const normal = (value) => String(value).replace(/"/g, "").replace(/\//g, "\\").trim().toLowerCase();
  return { state: normal(program) === normal(exe) ? "match" : "mismatch", program };
}

function checkFirewall(exe = "") {
  if (process.platform !== "win32") return { verdict: "unknown", probe: null, program: "unknown", programPath: null };
  const probe = netsh(["advfirewall", "firewall", "show", "rule", `name=${FIREWALL_RULE}`, "dir=in"]);
  const match = firewallProgramMatch(probe, exe);
  return { verdict: firewallVerdict(probe), probe, program: match.state, programPath: match.program };
}

async function main() {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const fix = args.includes("--fix-firewall");
  const exeArgIndex = args.indexOf("--exe");
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const ip = pickLanIp();
  const [page, relay] = await Promise.all([probePort(PAGE_PORT), probePort(RELAY_PORT)]);
  const exe = (exeArgIndex >= 0 ? args[exeArgIndex + 1] : null) || detectExe(root) || "";
  const ruleCommand = firewallAddCommand(exe);
  const initial = checkFirewall(exe);
  const initialVerdict = initial.verdict;
  let program = initial.program;
  let programPath = initial.programPath;

  // Kural ekleme YALNIZ --fix-firewall ile denenir; başarı iddiası yeniden sorguya bağlı.
  let fixResult = null;
  let verdict = initialVerdict;
  if (fix && process.platform === "win32") {
    const add = netsh(["advfirewall", "firewall", "add", "rule", `name=${FIREWALL_RULE}`, "dir=in",
      "action=allow", `program=${exe}`, "protocol=TCP", `localport=${PAGE_PORT},${RELAY_PORT}`, "profile=any"]);
    const after = checkFirewall(exe);
    verdict = after.verdict;
    program = after.program;
    programPath = after.programPath;
    fixResult = fixMessage({ after: verdict, addOk: add.ok, addOutput: add.output });
  }
  const report = readiness({ ip: ip?.address || null, page, relay, firewall: verdict, firewallProgram: program });

  if (json) {
    console.log(JSON.stringify({
      ip: ip || null,
      urls: tabletUrls(ip?.address || ""),
      ports: { page, relay },
      firewall: verdict,
      firewallProgram: { state: program, path: programPath },
      firewallRule: FIREWALL_RULE,
      firewallCommand: ruleCommand,
      exe: exe || null,
      ready: report.ready,
      code: report.code,
      fix: fixResult,
    }, null, 2));
    process.exitCode = report.code;
    return;
  }

  console.log("VOTEX — saha LAN yayını");
  console.log(`   arayüz: ${ip ? `${ip.iface} · ${ip.address}` : "ağ yok"} · internet GEREKMEZ`);
  for (const line of report.lines) console.log(`   ${line}`);
  if (verdict === "missing") console.log(`   komut: ${ruleCommand}`);
  if (program === "mismatch") console.log(`   kuralın exe yolu: ${programPath || "(okunamadı)"}`);
  if (fixResult) console.log(`   ${fixResult}`);
  console.log(report.ready ? "\n✅ HAZIR — tablet aynı ağda adresi açabilir."
    : "\n✗ HAZIR DEĞİL — yukarıdaki eksikleri kapatın.");
  process.exitCode = report.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`ölçüm başarısız: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  });
}
