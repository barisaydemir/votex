#!/usr/bin/env node
/**
 * aethonFieldSession.mjs — SAHA OTURUMU: tek komutla köprü + AETHON + erişim ölçümü.
 *
 * Neden: sahada internet yok; PC VOTEX'i (PROTON ELIC'e BLE ile bağlı) çalıştırır,
 * tablet tarayıcıdan aynı canlı görünümü açar. Bunun için gereken şey internet
 * değil, iki cihaz arasında YEREL bir link (router / ad-hoc) + PC'de köprü.
 *
 * Bu betik oturumu tek yerden yönetir:
 *   1. köprüyü (1422) açık değilse başlatır (`/snapshot` yanıt verene kadar bekler),
 *      → saha yolu KÖPRÜ TEK BAŞINA çalışır; AETHON varsayılan olarak açılmaz,
 *   1b. `--with-node` verilirse AETHON düğümünü de başlatır (healthz 200 olana kadar bekler),
 *   3. **tablet eşleştirme dosyalarını o anki LAN IP'leriyle yeniden üretir**
 *      (adres elle yazılmaz → IP değişince dosya bayatlamaz),
 *   4. erişimi ölçer (AETHON `votex.live` tazeliği + köprü akışı),
 *   5. Enter/Ctrl+C ile TEMİZ kapanır: yalnız kendi başlattığı süreçleri kapatır.
 *
 * Kullanım:
 *   node scripts/aethonFieldSession.mjs                 (oturum; Enter ile biter)
 *   node scripts/aethonFieldSession.mjs --help          (kullanım + çıkış kodları)
 *   node scripts/aethonFieldSession.mjs --check         (ölç, kapat, çıkış kodu ver)
 *   node scripts/aethonFieldSession.mjs --watch         (taze yayın gelene kadar bekle)
 *   node scripts/aethonFieldSession.mjs --dry           (hiçbir şey başlatmadan planı yaz)
 *   node scripts/aethonFieldSession.mjs --link-only    (yalnız bağlantı yolu + Wi-Fi AP — tablette de koşar)
 *   node scripts/aethonFieldSession.mjs --with-node     (AETHON'u da aç/ölç; mesh yolu)
 *   node scripts/aethonFieldSession.mjs --no-relay      (köprü zaten açık)
 *   node scripts/aethonFieldSession.mjs --allow-public  (Public profilde, 1422/9000 Public
 *                                                        kuralı VARSA erişimi doğrulanmış say)
 *
 * Çıkış kodları: 0 oturum/ölçüm hazır · 1 erişim var ama taze yayın yok ·
 *                2 başlatılamadı (port dolu / ikili yok / healthz gelmedi) ·
 *                3 tablet erişimi DOĞRULANAMADI (profil Public)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { runAethonCheck, runRelayCheck, reportLines, checkVerdict } from "./aethonCheck.mjs";
import { PAIR_DIR } from "./aethonPair.mjs";
import { detectAddrs, latestTicket, writeTabletPair } from "./aethonTabletPair.mjs";

/**
 * Çıkış kodu açıklamaları — TEK kaynak: `--help` ve `SAHA-KARTI.txt` bunu yazar
 * (iki yerde ayrı cümle yazma; kod değişirse burası değişir, test kilitler).
 */
export const EXIT_CODE_LINES = Object.freeze([
  "0  oturum/ölçüm hazır — taze VOTEX yayını ULAŞIYOR",
  "1  yol erişilebilir ama TAZE VOTEX yayını yok",
  "2  başlatılamadı ya da hiçbir yola erişilemedi (port dolu / ikili yok / healthz gelmedi /",
  "   köprü kapalı — AETHON varsayılan kapalıyken tek yol köprüdür)",
  "3  TABLET ERİŞİMİ DOĞRULANAMADI (ağ profili Public · --allow-public ile aşılabilir)",
]);

/** `--help` metni (saf; test aynı satırları okur). */
export function helpText() {
  return [
    "SAHA OTURUMU — AETHON + köprü (1422) + VOTEX yayın kontrolü",
    "",
    "Kullanım: npm run saha -- [seçenekler]",
    "",
    "  --check                 ölç, kapat, çıkış kodu ver",
    "  --watch                 taze yayın gelene kadar bekle (üst sınır --watch-timeout dk, aralık --watch-interval ms)",
    "  --dry                   hiçbir şey başlatmadan planı yaz",
    "  --link-only             hiçbir süreç başlatmadan YALNIZ bağlantı yolunu + Wi-Fi AP desteğini yaz",
    "                          (aynı komut tablette de koşar · çıkış 0 = LAN IP var, 1 = yok)",
    "  --with-node             AETHON düğümünü de başlat/ölç (VARSAYILAN: KAPALI — köprü tek başına yeterli)",
    "  --no-relay              köprü zaten açık, yeniden başlatma",
    "  --allow-public          profil Public olsa da, 1422/9000 için PUBLIC profilini kapsayan",
    "                          gelen kural VARSA erişimi doğrulanmış say (varsayılan: KAPALI)",
    "  --port / --relay-port / --api / --key / --exe / --out   varsayılanları değiştir",
    "",
    "ÇIKIŞ KODLARI",
    ...EXIT_CODE_LINES.map((line) => `  ${line}`),
    "",
    "Varsayılan hüküm değişmez: Public profil, --allow-public verilmedikçe DOĞRULANMAMIŞ sayılır.",
    "--allow-public yalnız güvenlik duvarı kuralları Public profilini de kapsıyorsa işe yarar.",
    "AETHON varsayılan KAPALIDIR: saha yolu köprü (1422) üzerinden yürür; mesh/`votex.live` yolu",
    "için --with-node ver (düğüm yoksa ölçüm onu suçlamaz, yalnız atlandığını yazar).",
    "--no-node artık gereksizdir (varsayılan kapalı); geriye dönük uyum için kabul edilir.",
  ];
}

/** Sahada kullanılan sabitler (tek kaynak). */
export const FIELD_DEFAULTS = Object.freeze({
  port: 9000,
  apiPort: 9090,
  relayPort: 1422,
  apiKey: "aethon-local-dev-key",
  outDir: "AETHON-PAKET",
  readyTimeoutMs: 25000,
});

/**
 * Oturum durumu dosyası: terminal PENCERE KAPATILARAK öldürülürse Node'a hiçbir
 * geri çağrı gelmez (Windows CTRL_CLOSE_EVENT'i JS'e ulaşmıyor). Bu yüzden
 * başlatılan PID'ler dosyaya yazılır ve ayrı bir "bekçi" süreç ebeveyn ölünce
 * bunları kapatır. Dosya adı ebeveyn PID'i taşır (ikinci oturum karışmaz).
 */
export function sessionStatePath(parentPid, dir = tmpdir()) {
  return join(dir, `votex-saha-${Number(parentPid)}.json`);
}

/** Süreç yaşıyor mu (sinyal 0 = yalnız varlık kontrolü; EPERM = yaşıyor). */
export function processAlive(pid) {
  const id = Number(pid);
  if (!Number.isInteger(id) || id <= 0) return false;
  try {
    process.kill(id, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

/** Bekçi kararı: ebeveyn gittiyse ve kapatılacak PID varsa temizle. */
export function shouldReap({ parentAlive = true, pids = [] } = {}) {
  const list = Array.isArray(pids) ? pids.filter((pid) => Number(pid) > 0) : [];
  return !parentAlive && list.length > 0;
}

/** Durum dosyasını yaz (bekçi okur). */
export function writeSessionState(path, state) {
  try {
    writeFileSync(path, JSON.stringify(state), "utf8");
  } catch {
    /* yazılamazsa bekçi devre dışı — oturum yine çalışır */
  }
}

/** Durum dosyasını sil (temiz kapanış). */
export function clearSessionState(path) {
  try {
    rmSync(path, { force: true });
  } catch {
    /* zaten yok */
  }
}

/** AETHON API anahtarı: ortam değişkeni varsa o, yoksa saha varsayılanı. */
export function apiKeyOf(env = process.env) {
  return String(env?.AETHON_API_KEY || FIELD_DEFAULTS.apiKey);
}

/**
 * AETHON ikilisinin aranacağı yollar — ilk var olan kullanılır.
 * Sıra: saha paketi → kurulu uygulama → geliştirme derlemesi.
 */
export function exeCandidates(root = process.cwd(), env = process.env) {
  const local = env?.LOCALAPPDATA ? join(env.LOCALAPPDATA, "Programs", "AETHON", "aethon.exe") : "";
  return [
    join(root, "AETHON-PAKET", "AETHON", "aethon.exe"),
    local,
    "D:/AETHON/target/release/aethon.exe",
    join(root, "..", "AETHON", "target", "release", "aethon.exe"),
  ].filter(Boolean);
}

/** İlk var olan yol (yoksa boş dize). */
export function firstExisting(paths = []) {
  for (const path of paths) {
    try {
      if (path && existsSync(path)) return path;
    } catch {
      /* atlanır */
    }
  }
  return "";
}

/** Port dinliyor mu (kısa zaman aşımı; kapalı portta takılmaz). */
export function portOpen(port, { host = "127.0.0.1", timeoutMs = 700 } = {}) {
  return new Promise((done) => {
    const socket = net.connect({ host, port: Number(port) });
    const finish = (value) => {
      socket.removeAllListeners();
      socket.destroy();
      done(value);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

/**
 * Oturum planı (saf): hangi servis başlatılacak, hangisi zaten açık.
 * CLI bayrakları ve port durumu tek yerde karara dönüşür.
 */
export function sessionPlan({ wantNode = true, wantRelay = true, nodeUp = false, relayUp = false } = {}) {
  return {
    startNode: Boolean(wantNode) && !nodeUp,
    reuseNode: Boolean(wantNode) && Boolean(nodeUp),
    startRelay: Boolean(wantRelay) && !relayUp,
    reuseRelay: Boolean(wantRelay) && Boolean(relayUp),
    nodeSkipped: !wantNode,
    relaySkipped: !wantRelay,
  };
}

/**
 * AETHON isteniyor mu? VARSAYILAN: HAYIR — saha yolu köprü (1422) üzerinden yürür.
 * Yalnız `--with-node` açar; `--no-node` geriye dönük olarak kapatmaya devam eder.
 */
export function nodeRequested(args = []) {
  const list = Array.isArray(args) ? args : [];
  return list.includes("--with-node") && !list.includes("--no-node");
}

/** Başlatmayı engelleyen durumlar (boş dizi = engel yok). */
export function preflightProblems({ plan = {}, exePath = "", relayScript = "", targets = [] } = {}) {
  const problems = [];
  if (plan.startNode && !exePath) problems.push("AETHON ikilisi bulunamadı (--exe ile ver)");
  if (plan.startRelay && !relayScript) problems.push("köprü betiği bulunamadı (scripts/liveRelay.mjs)");
  if (!targets.length) problems.push("LAN IPv4 adresi yok — tablet PC'ye ulaşamaz (ağ/hotspot bağlantısını kontrol et)");
  return problems;
}

/** Sahada açık olması gereken gelen portlar (köprü + mesh). */
export const FIELD_PORTS = Object.freeze([FIELD_DEFAULTS.relayPort, FIELD_DEFAULTS.port]);

/**
 * `netsh advfirewall firewall show rule name=all` çıktısını kurallara çevirir.
 * Bloklar boş satırla ayrılır; bilinmeyen/eksik alan kuralı ATMAZ (adı olan girer).
 */
export function parseFirewallRules(text = "") {
  const rules = [];
  for (const block of String(text || "").split(/\r?\n\s*\r?\n/)) {
    const field = (label) => {
      const match = block.match(new RegExp(`^\\s*${label}:\\s*(.*)$`, "m"));
      return match ? match[1].trim() : "";
    };
    const name = field("Rule Name");
    if (!name) continue;
    rules.push({
      name,
      enabled: /^yes$/i.test(field("Enabled")),
      direction: field("Direction").toLowerCase(),
      profiles: field("Profiles"),
      protocol: field("Protocol"),
      localPorts: field("LocalPort"),
      remoteIp: field("RemoteIP"),
      action: field("Action").toLowerCase(),
    });
  }
  return rules;
}

/** `LocalPort` alanı liste (`1421,1422`) veya aralık (`9000-9010`) olabilir. */
export function portCovered(spec = "", port = 0) {
  const wanted = Number(port);
  if (!Number.isFinite(wanted)) return false;
  for (const part of String(spec || "").split(",")) {
    const value = part.trim();
    if (!value) continue;
    const range = value.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      if (wanted >= Number(range[1]) && wanted <= Number(range[2])) return true;
      continue;
    }
    if (Number(value) === wanted) return true;
  }
  return false;
}

/**
 * Port kapsaması: kendi (TAM eşleşen) kuralımız mı, yoksa yalnız geniş aralıklı
 * başka bir uygulamanın kuralı mı?
 *
 * Neden ayrım var (ÖLÇÜLDÜ): Zoom'un `7200-17210` TCP kuralı 9000'i "kapsıyor"
 * görünüyordu; oysa AETHON için kendi kuralımız yok. Bu tesadüfe güvenmek,
 * Zoom kaldırılınca mesh'in sessizce kapanması demek — bu yüzden ayrı UYARI.
 * Ayrıca protokol denetlenir: UDP kuralı TCP portunu kapatmış saymaz.
 */
export function portCoverage(rules = [], port = 0) {
  const exact = [];
  const ranged = [];
  for (const rule of Array.isArray(rules) ? rules : []) {
    if (!rule || rule.enabled !== true || rule.direction !== "in" || rule.action !== "allow") continue;
    const protocol = String(rule.protocol || "").toLowerCase();
    if (protocol && protocol !== "tcp" && protocol !== "any") continue;
    if (!portCovered(rule.localPorts, port)) continue;
    const entries = String(rule.localPorts || "").split(",").map((entry) => entry.trim());
    if (entries.includes(String(Number(port)))) exact.push(rule.name);
    else ranged.push(rule.name);
  }
  return { covered: exact.length + ranged.length > 0, explicit: exact.length > 0, exact, ranged };
}

/** Port için AKTİF gelen izin kuralı var mı (Enabled + In + Allow + TCP). */
export function inboundAllowed(rules = [], port = 0) {
  return portCoverage(rules, port).covered;
}

/**
 * Gelen trafik uyarıları (boş dizi = sorun yok). Uyarıdır, oturumu ENGELLEMEZ.
 * Metin TEK kaynak: hem konsol hem `SAHA-KARTI.txt` bunu yazar.
 */
/** `/ip4/192.168.1.4/tcp/9000` → `192.168.1.4` (başka biçimde boş dize). */
export function ipOfTarget(addr = "") {
  const match = String(addr || "").match(/^\/ip4\/(\d{1,3}(?:\.\d{1,3}){3})\/tcp\/\d{1,5}/);
  return match ? match[1] : "";
}

/**
 * Gelen trafik uyarıları (boş dizi = sorun yok). Uyarıdır, oturumu ENGELLEMEZ.
 *
 * `profiles` verilirse (LAN IP'sini taşıyan adaptör başına) PUBLIC olan her IP
 * AYRI anılır: profil, arayüze göre değişebilir ve yalnız global ad okumak
 * yanlış adaptörü işaret edebilir (ölçüldü: tek Wi-Fi + farklı profiller).
 */
export function inboundWarnings({ profile = "", profiles = [], rules = [], ports = FIELD_PORTS } = {}) {
  const warnings = [];
  const publicProfiles = (Array.isArray(profiles) ? profiles : []).filter((entry) => /^public$/i.test(String(entry?.category || "").trim()));
  if (publicProfiles.length) {
    for (const entry of publicProfiles) {
      warnings.push(
        `Ağ profili PUBLIC (${entry.ip || "?"} · ${entry.alias || "arayüz?"}): Windows gelen bağlantıları bloklar — tablet bu IP'ye ulaşamaz. ` +
          "Ayarlar → Ağ ve Internet → ağ profili: Özel (ya da TCP kurallarını ekle).",
      );
    }
  } else if (!(Array.isArray(profiles) && profiles.length) && /^public$/i.test(String(profile || "").trim())) {
    warnings.push(
      "Ağ profili PUBLIC: Windows gelen bağlantıları bloklar — tablet bu bilgisayara ulaşamaz. " +
        "Ayarlar → Ağ ve Internet → Wi-Fi → ağ profili: Özel (ya da aşağıdaki kuralı ekle).",
    );
  }
  for (const port of ports) {
    const coverage = portCoverage(rules, port);
    const command =
      `netsh advfirewall firewall add rule name="VOTEX ${Number(port)}" dir=in action=allow protocol=TCP localport=${Number(port)} profile=private,public`;
    if (coverage.explicit) continue;
    if (coverage.covered) {
      warnings.push(
        `TCP ${Number(port)} için KENDİ kuralımız yok; şu an yalnız geniş aralıklı başka uygulama kuralı kapsıyor ` +
          `(${coverage.ranged.slice(0, 2).join(", ")}) — o kural kalkarsa port kapanır. Yönetici olarak: ${command}`,
      );
      continue;
    }
    warnings.push(`TCP ${Number(port)} için AKTİF gelen (In/Allow) kuralı yok → yönetici olarak: ${command}`);
  }
  return warnings;
}

/**
 * Bu makinenin gelen trafik durumu: LAN IP'sini TAŞIYAN adaptörün profili + kurallar.
 * Yönetici GEREKTİRMEZ (yalnız okuma). `targets` verilmezse global ilk profil okunur.
 */
/**
 * Hedef LAN IP'lerinin profil bilgisi (ip · alias · kategori) — güvenlik duvarı
 * kurallarını OKUMAZ. `--link-only` bunu kullanır: tablette 682 kural taramak gereksiz.
 */
export function collectTargetProfiles({ targets = [], exec = execFileSync } = {}) {
  const profiles = [];
  const ips = [...new Set((Array.isArray(targets) ? targets : []).map(ipOfTarget).filter(Boolean))];
  if (!ips.length) return profiles;
  const script = ips
    .map((ip) => {
      const alias = `(Get-NetIPAddress -IPAddress '${ip}' -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty InterfaceAlias)`;
      return `$a=${alias}; if($a){ $c=(Get-NetConnectionProfile -InterfaceAlias $a -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty NetworkCategory); "${ip}|$a|$c" }`;
    })
    .join("; ");
  try {
    const text = String(exec("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8", windowsHide: true }) || "");
    for (const line of text.split(/\r?\n/)) {
      const [ip, alias, category] = line.trim().split("|");
      if (!ip || !alias) continue;
      profiles.push({ ip, alias, category: category || "" });
    }
  } catch {
    /* profil okunamadı */
  }
  return profiles;
}

export function collectInboundState({ ports = FIELD_PORTS, targets = [], exec = execFileSync } = {}) {
  let profile = "";
  const profiles = collectTargetProfiles({ targets, exec });
  if (profiles.length) {
    profile = profiles[0]?.category || "";
  } else if (!(Array.isArray(targets) && targets.length)) {
    // Hedef IP yokken eski davranış: global ilk profil (yalnız genel bilgi).
    try {
      const text = String(
        exec("powershell", ["-NoProfile", "-Command", "Get-NetConnectionProfile | Select-Object -ExpandProperty NetworkCategory"], {
          encoding: "utf8",
          windowsHide: true,
        }) || "",
      );
      profile = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)[0] || "";
    } catch {
      profile = "";
    }
  }
  let rules = [];
  try {
    const text = String(
      exec("netsh", ["advfirewall", "firewall", "show", "rule", "name=all"], {
        encoding: "utf8",
        windowsHide: true,
        maxBuffer: 32 * 1024 * 1024,
      }) || "",
    );
    rules = parseFirewallRules(text);
  } catch {
    rules = [];
  }
  const warnings = inboundWarnings({ profile, profiles, rules, ports });
  const list = (Array.isArray(ports) ? ports : FIELD_PORTS).map((value) => Number(value));
  return {
    profile,
    profiles,
    rules,
    ports: list,
    warnings,
    publicTargets: profiles.filter((entry) => /^public$/i.test(entry.category)).map((entry) => entry.ip),
  };
}

/** `netsh wlan show drivers` → arayüz başına AP (hosted network) desteği. */
export function parseHostedNetwork(text = "") {
  const blocks = String(text || "").split(/^\s*Interface name:\s*/m).slice(1);
  const interfaces = [];
  for (const block of blocks) {
    const name = String(block.split(/\r?\n/)[0] || "").trim();
    const match = block.match(/Hosted network supported\s*:\s*(Yes|No)/i);
    interfaces.push({ name, supported: match ? /^yes$/i.test(match[1]) : null });
  }
  const known = interfaces.filter((entry) => entry.supported !== null);
  return { interfaces, supported: known.length ? known.some((entry) => entry.supported === true) : null };
}

/** `netsh wlan show interfaces` → ad/açıklama/durum/SSID/kanal (bağlı olan yol). */
export function parseWlanInterfaces(text = "") {
  const out = [];
  let current = null;
  for (const line of String(text || "").split(/\r?\n/)) {
    const match = line.match(/^\s{2,}(Name|Description|State|SSID|Channel|Signal)\s*:\s*(.*)$/);
    if (!match) continue;
    const key = match[1].toLowerCase();
    const value = match[2].trim();
    if (key === "name") {
      current = { name: value, description: "", state: "", ssid: "", channel: "", signal: "" };
      out.push(current);
      continue;
    }
    if (!current) continue;
    if (key === "description") current.description = value;
    if (key === "state") current.state = value;
    if (key === "ssid") current.ssid = value;
    if (key === "channel") current.channel = value;
    if (key === "signal") current.signal = value;
  }
  return out;
}

/** Wi-Fi bağlantı yeteneklerini oku (yalnız okuma; yönetici gerekmez). */
export function collectLinkState({ exec = execFileSync } = {}) {
  const read = (args) => {
    try {
      return String(exec("netsh", args, { encoding: "utf8", windowsHide: true }) || "");
    } catch {
      return "";
    }
  };
  const driversText = read(["wlan", "show", "drivers"]);
  const interfacesText = read(["wlan", "show", "interfaces"]);
  return {
    hosted: parseHostedNetwork(driversText),
    wifi: parseWlanInterfaces(interfacesText),
    driversRead: Boolean(driversText),
    interfacesRead: Boolean(interfacesText),
  };
}

/**
 * Bağlantı yolu satırları: köprü hangi arayüz/IP üzerinden erişiliyor + Wi-Fi AP
 * (hosted network) desteği. Destek yoksa saha seçeneği önerilir (mini router / AP
 * modlu harici adaptör). Metin TEK yerde: konsol ve `SAHA-KARTI.txt` aynı satırları yazar.
 */
export function linkLines({ inbound = {}, link = {}, relayPort = FIELD_DEFAULTS.relayPort } = {}) {
  const lines = [];
  const wifi = Array.isArray(link.wifi) ? link.wifi : [];
  const active = wifi.find((entry) => /^connected$/i.test(String(entry.state || "").trim())) || null;
  const profiles = Array.isArray(inbound.profiles) ? inbound.profiles : [];
  for (const entry of profiles) {
    const same = active && active.name === entry.alias;
    const details = [
      same && active?.ssid ? `SSID ${active.ssid}` : "",
      same && active?.channel ? `kanal ${active.channel}` : "",
      entry.category ? `profil ${entry.category}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    lines.push(
      `  · köprü yolu    : http://${entry.ip}:${Number(relayPort)}/ ← ${entry.alias}` +
        `${same && active?.description ? ` (${active.description})` : ""}${details ? ` · ${details}` : ""}`,
    );
  }
  if (!profiles.length) lines.push("  ? köprü yolu    : LAN arayüzü okunamadı (hedef IP yok)");

  const supported = link?.hosted?.supported ?? null;
  if (supported === true) {
    lines.push("  ✓ Wi-Fi AP      : hosted network DESTEKLENİYOR — kendi erişim noktanı kurabilirsin (2,4 GHz: BLE çakışmasını ölç)");
  } else if (supported === false) {
    lines.push("  ✗ Wi-Fi AP      : hosted network DESTEKLENMİYOR → saha için mini router (5 GHz) ya da AP modlu harici adaptör");
  } else {
    lines.push("  ? Wi-Fi AP      : ölçülemedi (netsh wlan show drivers okunamadı) — elle: netsh wlan show drivers");
  }
  return lines;
}

/**
 * Köprü bu makinenin LAN IP'sinden yanıt veriyor mu?
 *
 * Ayrım ÖNEMLİ: yerel köprü (127.0.0.1:<port>) dinlemiyorsa bu cihaz köprüyü
 * ÇALIŞTIRMIYOR demektir (tablet) — "kapalı" ya da "erişilemedi" yazmak yanlış
 * olurdu; "ölçülmedi" yazılır. Süreç BAŞLATILMAZ.
 */
export async function probeBridge({ relayPort = FIELD_DEFAULTS.relayPort, targets = [], localListening = null, fetchImpl = fetch } = {}) {
  const url = targets.length ? `http://${ipOfTarget(targets[0])}:${Number(relayPort)}/` : "";
  const listening = localListening === null ? await portOpen(Number(relayPort)) : Boolean(localListening);
  if (!listening) return { state: "unmeasured", url, reason: "bu cihazda köprü çalışmıyor (tablette normaldir)" };
  if (!url) return { state: "unmeasured", url, reason: "LAN IP yok" };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetchImpl(url, { cache: "no-store", signal: controller.signal });
      return { state: res.ok ? "ok" : "fail", url, http: res.status, reason: res.ok ? null : `HTTP ${res.status}` };
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    return { state: "fail", url, reason: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * `--link-only` raporu (saf): hiçbir süreç başlatılmaz; arayüz + Wi-Fi AP + köprü yanıtı.
 * Aynı metin PC'de ve tablette okunur (tablette köprü yanıtı "ölçülmedi" kalır).
 */
export function linkOnlyLines({ targets = [], inbound = {}, link = {}, bridge = null, relayPort = FIELD_DEFAULTS.relayPort } = {}) {
  const bridgeLine =
    bridge?.state === "ok"
      ? `  ✓ köprü yanıtı : ${bridge.url} · HTTP ${bridge.http} (bu makinenin LAN IP'sinden)`
      : bridge?.state === "fail"
        ? `  ✗ köprü yanıtı : ${bridge.url} yanıt vermedi (${bridge.reason}) — köprü kapalı: npm run relay`
        : `  · köprü yanıtı : ölçülmedi (${bridge?.reason || "bu cihazda köprü çalışmıyor"})`;
  return [
    "BAĞLANTI YOLU — yalnız ölçüm (hiçbir süreç başlatılmadı, köprü/AETHON başlatılmadı)",
    `  arayüz/IP: ${targets.length ? targets.join(", ") : "(LAN IPv4 adresi yok — bu cihaz ağda görünmüyor)"}`,
    bridgeLine,
    ...linkLines({ inbound, link, relayPort }),
    "  not: aynı komut tablette de koşar; tablette köprü yanıtı 'ölçülmedi' kalır (köprü PC'de çalışır).",
  ];
}

/**
 * ERİŞİM HÜKMÜ — "erişildi" demeden önce tablet yolunun GERÇEKTEN açık olduğuna bak.
 *
 * ÖLÇÜLDÜ: profil Public iken köprü geri döngüden 200 dönüyor; bu "tablet erişti"
 * demek DEĞİL (gelen trafik bloklu). Bu yüzden Public varsa hüküm ayrı:
 *   unverified (çıkış 3) → erişim doğrulanamadı
 *   ok (0) · no-fresh (1) · unreachable (2)
 */
export function accessVerdict({ verdict = {}, inbound = {}, allowPublic = false } = {}) {
  const blocked = Array.isArray(inbound.publicTargets) ? inbound.publicTargets : [];
  if (blocked.length) {
    if (!allowPublic) {
      return {
        state: "unverified",
        code: 3,
        message: `TABLET ERİŞİMİ DOĞRULANAMADI — ağ profili Public (${blocked.join(", ")}): gelen bağlantılar bloklu.`,
      };
    }
    // --allow-public YALNIZ kurallar Public profilini de kapsıyorsa işe yarar:
    // aksi hâlde "doğrulanmış" demek, engelli yolu açık sanmak olurdu.
    const ports = Array.isArray(inbound.ports) && inbound.ports.length ? inbound.ports : FIELD_PORTS;
    const coverage = publicPortsCovered({ rules: inbound.rules, ports });
    if (!coverage.covered) {
      return {
        state: "unverified",
        code: 3,
        message:
          `TABLET ERİŞİMİ DOĞRULANAMADI — profil Public ve ${coverage.missing.join("/")} için Public kapsayan gelen kural YOK ` +
          "(--allow-public verildi ama kural yok).",
      };
    }
    const base = baseAccessState(verdict);
    return {
      ...base,
      allowed: true,
      message: `${base.message} (profil Public · ${ports.join("/")} Public kuralı var · --allow-public ile doğrulanmış sayıldı)`,
    };
  }
  return baseAccessState(verdict);
}

/** ProfilPublic → port eşleşmesini yalnız Public kapsayan AKTİF gelen kurallarla ölç. */
export function publicPortsCovered({ rules = [], ports = FIELD_PORTS } = {}) {
  const missing = [];
  for (const port of ports) {
    const ok = (Array.isArray(rules) ? rules : []).some((rule) => {
      if (!rule || rule.enabled !== true || rule.direction !== "in" || rule.action !== "allow") return false;
      const protocol = String(rule.protocol || "").toLowerCase();
      if (protocol && protocol !== "tcp" && protocol !== "any") return false;
      if (!/(^|,)\s*public\s*(,|$)/i.test(String(rule.profiles || ""))) return false;
      return portCovered(rule.localPorts, port);
    });
    if (!ok) missing.push(Number(port));
  }
  return { covered: missing.length === 0, missing };
}

/** Yayın ölçümünden temel hüküm (Public engeli YOKKEN). */
function baseAccessState(verdict = {}) {
  if (verdict?.ok === true) return { state: "ok", code: 0, message: "VOTEX yayını ULAŞIYOR" };
  if (Number(verdict?.exitCode) === 1) return { state: "no-fresh", code: 1, message: "ERİŞİM DOĞRULANDI ama TAZE VOTEX YAYINI YOK" };
  return { state: "unreachable", code: 2, message: "hiçbir yola erişilemedi — köprü kapalı (AETHON yalnız --with-node ile ölçülür)" };
}

/** `SAHA-KARTI.txt` içeriği (BOM'suz; yazarken BOM eklenir — Notepad Türkçe). */
export function cardFileContent({ lines = [], warnings = [], targets = [], relayPort = FIELD_DEFAULTS.relayPort, apiPort = FIELD_DEFAULTS.apiPort, allowPublic = false, withNode = false, at = Date.now() } = {}) {
  const lan = targets.length ? targets.map((target) => target.replace(/^\/ip4\//, "").replace(/\/tcp\/.*$/, "")).join(" · ") : "(yok)";
  return [
    "AETHON / VOTEX — SAHA KARTI",
    `yazıldı: ${new Date(at).toISOString()}`,
    `PC LAN: ${lan}`,
    `köprü: http://<PC-IP>:${Number(relayPort)}/  ·  AETHON API: http://127.0.0.1:${Number(apiPort)}`,
    withNode
      ? "AETHON: AÇIK (--with-node · mesh/`votex.live` yolu ölçülüyor)"
      : "AETHON: KAPALI (varsayılan · saha yolu yalnız köprü · mesh için --with-node)",
    "",
    ...lines,
    ...(allowPublic
      ? ["  · Public modu    : --allow-public AÇIK (yalnız 1422/9000 Public kuralı varsa doğrulanmış sayılır)"]
      : []),
    "",
    warnings.length ? "UYARILAR:" : "UYARILAR: yok (gelen trafik açık görünüyor)",
    ...warnings.map((warning) => `  ! ${warning}`),
    "",
    "ÇIKIŞ KODLARI (npm run saha -- --check):",
    ...EXIT_CODE_LINES.map((line) => `  ${line}`),
    "",
    "Public profil: --allow-public yalnız 1422/9000 Public kuralı VARSA erişimi doğrulanmış sayar;",
    "varsayılan hüküm değişmez (Public = doğrulanamadı, çıkış 3).",
    "",
  ].join("\r\n");
}

/** İzleme kararı: taze yayın geldi mi, süre doldu mu, yoksa beklemeye devam mı. */
export function watchDecision({ verdict = {}, elapsedMs = 0, timeoutMs = 30 * 60_000, timeoutReason = "süre doldu — taze yayın gelmedi" } = {}) {
  if (verdict?.ok === true) return { done: true, code: 0, reason: "taze yayın geldi" };
  if (Number(elapsedMs) >= Number(timeoutMs)) return { done: true, code: 1, reason: timeoutReason };
  return { done: false, code: null, reason: "bekliyor" };
}

/**
 * Operatör kartı: tablete girilecek adres, eşleştirme dosyası, uyarılar.
 * Metin TEK yerde; CLI ve test aynı satırları okur.
 */
export function fieldCard({ targets = [], relayPort = FIELD_DEFAULTS.relayPort, pairDir = "", pairWritten = false, apiPort = FIELD_DEFAULTS.apiPort } = {}) {
  const lines = ["", "SAHA KARTI — tablette yapılacaklar:"];
  if (!targets.length) {
    lines.push("  ✗ LAN adresi yok: tablet PC'ye ulaşamaz.");
  } else {
    const first = targets[0].replace(/^\/ip4\//, "").replace(/\/tcp\/.*$/, "");
    lines.push(`  · Tablet tarayıcı : http://${first}:${Number(relayPort)}/`);
    lines.push(`  · PC LAN adresi  : ${targets.map((t) => t.replace(/^\/ip4\//, "").replace(/\/tcp\/.*$/, "")).join(" · ")}`);
  }
  if (pairWritten) {
    lines.push(`  · Eşleştirme     : ${join(pairDir, "AETHON-ESLESTIR.cmd")} → tablete kopyala, çift tıkla`);
  } else {
    lines.push("  · Eşleştirme     : üretilemedi (PC kimliği okunamadı) — AETHON açıkken yeniden dene");
  }
  lines.push(`  · AETHON API     : http://127.0.0.1:${Number(apiPort)} (yalnız bu bilgisayar)`);
  lines.push("  · Bitirmek için  : Enter (yalnız bu oturumun başlattığı süreçler kapanır)");
  return lines;
}

/** AETHON düğümünün peer_id'sini oku (yoksa ticket'tan). */
export async function resolvePeerId({ baseUrl = `http://127.0.0.1:${FIELD_DEFAULTS.apiPort}`, apiKey = "", pairDir = "", timeoutMs = 4000 } = {}) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${baseUrl}/api/v1/status`, { headers: apiKey ? { "x-api-key": apiKey } : undefined, signal: controller.signal, cache: "no-store" });
      if (res.ok) {
        const body = await res.json().catch(() => null);
        const peerId = String(body?.peer_id || "").trim();
        if (peerId) return peerId;
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    /* düğüm kapalı olabilir */
  }
  const ticket = latestTicket(pairDir || PAIR_DIR);
  return String(ticket?.peerId || "").trim();
}

/** URL yanıt verene kadar bekle (bounded). */
async function waitFor(url, { timeoutMs = FIELD_DEFAULTS.readyTimeoutMs, intervalMs = 400 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastError = "zaman aşımı";
  while (Date.now() < deadline) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      try {
        const res = await fetch(url, { cache: "no-store", signal: controller.signal });
        if (res.ok) return { ok: true, status: res.status };
        lastError = `HTTP ${res.status}`;
      } finally {
        clearTimeout(timer);
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((done) => setTimeout(done, intervalMs));
  }
  return { ok: false, reason: lastError };
}

/** Süreç ağacını kapat (yalnız verilen PID). */
export function stopTree(pid, { quiet = true } = {}) {
  if (!pid) return false;
  try {
    execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: quiet ? "ignore" : "inherit" });
    return true;
  } catch {
    return false;
  }
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    for (const line of helpText()) console.log(line);
    return;
  }
  const argOf = (name, fallback = "") => {
    const index = args.indexOf(name);
    return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
  };

  // BEKÇİ MODU: ebeveyn ölünce durum dosyasındaki PID'leri kapatır.
  // Terminal penceresi kapatıldığında da çalışır (ayrı süreç, ayrı konsol).
  if (args.includes("--reap")) {
    const statePath = argOf("--reap", "");
    const startedAt = Date.now();
    let missingRounds = 0;
    while (Date.now() - startedAt < 12 * 60 * 60 * 1000) {
      let state = null;
      try {
        state = JSON.parse(readFileSync(statePath, "utf8"));
      } catch {
        state = null;
      }
      if (!state) {
        missingRounds += 1;
        // Dosya hiç yazılmadıysa ya da temiz kapanışta silindiyse bekçi çıkar.
        if (missingRounds >= 3) return;
        await new Promise((done) => setTimeout(done, 1200));
        continue;
      }
      missingRounds = 0;
      const parentPid = Number(state.parentPid) || 0;
      const pids = Array.isArray(state.pids) ? state.pids : [];
      if (shouldReap({ parentAlive: processAlive(parentPid), pids })) {
        for (const pid of pids) stopTree(pid);
        clearSessionState(statePath);
        return;
      }
      if (!processAlive(parentPid)) {
        clearSessionState(statePath);
        return;
      }
      await new Promise((done) => setTimeout(done, 1200));
    }
    return;
  }

  const root = process.cwd();
  const apiPort = Number(argOf("--api", String(FIELD_DEFAULTS.apiPort)));
  const port = Number(argOf("--port", String(FIELD_DEFAULTS.port)));
  const relayPort = Number(argOf("--relay-port", String(FIELD_DEFAULTS.relayPort)));
  const outDir = resolve(argOf("--out", join(root, FIELD_DEFAULTS.outDir)));
  const apiKey = argOf("--key", apiKeyOf());
  const wantNode = nodeRequested(args);
  const wantRelay = !args.includes("--no-relay");
  const dryRun = args.includes("--dry");
  const checkOnly = args.includes("--check");
  const watchMode = args.includes("--watch");
  const allowPublic = args.includes("--allow-public");
  const exePath = argOf("--exe", firstExisting(exeCandidates(root)));
  const relayScript = firstExisting([join(root, "scripts", "liveRelay.mjs")]);
  const apiBase = `http://127.0.0.1:${apiPort}`;

  // YALNIZ BAĞLANTI: süreç yok, HTTP yok, güvenlik duvarı taraması yok.
  // Tablet dahil her Windows'ta koşabilir (salt okuma). Port dinleme kontrolünden de önce.
  if (args.includes("--link-only")) {
    const linkTargets = detectAddrs({ port });
    const linkInbound = { profiles: collectTargetProfiles({ targets: linkTargets }) };
    const link = collectLinkState();
    const bridge = await probeBridge({ relayPort, targets: linkTargets });
    for (const line of linkOnlyLines({ targets: linkTargets, inbound: linkInbound, link, bridge, relayPort })) console.log(line);
    process.exitCode = linkTargets.length ? 0 : 1;
    return;
  }

  const nodeUp = await portOpen(apiPort);
  const relayUp = await portOpen(relayPort);
  const plan = sessionPlan({ wantNode, wantRelay, nodeUp, relayUp });
  const targets = detectAddrs({ port });
  const problems = preflightProblems({ plan, exePath, relayScript, targets });

  if (dryRun) {
    console.log("SAHA OTURUMU — plan (hiçbir süreç başlatılmadı)");
    const nodeState = plan.startNode
      ? "başlatılacak"
      : plan.reuseNode
        ? "zaten açık"
        : wantNode
          ? "atlandı (--no-node)"
          : "atlandı (--with-node verilmedi)";
    console.log(`  AETHON : ${nodeState} · ${wantNode ? exePath || "(ikili yok)" : "köprü tek başına"}`);
    console.log(`  köprü  : ${plan.startRelay ? "başlatılacak" : plan.reuseRelay ? "zaten açık" : "atlandı"} · ${relayScript || "(betik yok)"} · port ${relayPort}`);
    console.log(`  hedefler: ${targets.join(", ") || "(LAN adresi yok)"}`);
    for (const line of fieldCard({ targets, relayPort, pairDir: outDir, pairWritten: Boolean(targets.length), apiPort })) console.log(line);
    for (const problem of problems) console.log(`  ! ${problem}`);
    process.exitCode = problems.some((p) => p.includes("LAN IPv4")) ? 1 : 0;
  } else if (problems.length && (plan.startNode || plan.startRelay)) {
    console.error("✗ saha oturumu başlatılamadı:");
    for (const problem of problems) console.error(`  · ${problem}`);
    process.exitCode = 2;
  } else {
    const started = {};
    let exitCode = 0;
    const statePath = sessionStatePath(process.pid);
    const trackState = () => {
      writeSessionState(statePath, {
        parentPid: process.pid,
        pids: [started.node?.pid, started.relay?.pid].filter(Boolean),
        at: Date.now(),
      });
    };
    const cleanup = () => {
      // Yalnız BU oturumun başlattığı süreçler kapanır (zaten açık olanlara dokunulmaz).
      if (started.relay) stopTree(started.relay.pid);
      if (started.node) stopTree(started.node.pid);
      started.relay = null;
      started.node = null;
      clearSessionState(statePath);
    };
    const onSignal = () => {
      cleanup();
      console.log("");
      console.log("oturum kapandı — başlattığı süreçler durduruldu.");
      process.exit(0);
    };
    process.on("SIGINT", onSignal);
    process.on("SIGTERM", onSignal);
    process.on("SIGHUP", onSignal);
    process.on("exit", () => {
      // Son şans: PID'ler hâlâ duruyorsa kapat (temiz kapanış yolları).
      if (started.relay) stopTree(started.relay.pid);
      if (started.node) stopTree(started.node.pid);
      clearSessionState(statePath);
    });
    // BEKÇİ: terminal PENCERESİ kapatılırsa bu sürece hiçbir olay gelmez;
    // ayrı süreç ebeveynin öldüğünü görüp başlatılanları kapatır.
    try {
      const watchdog = spawn(process.execPath, [fileURLToPath(import.meta.url), "--reap", statePath], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
      watchdog.unref();
    } catch {
      /* bekçi kurulamazsa SIGINT/SIGTERM yolu yine var */
    }

    console.log("SAHA OTURUMU başlatılıyor…");
    try {
      if (plan.startNode) {
        started.node = spawn(exePath, [], {
          cwd: join(exePath, ".."),
          env: { ...process.env, AETHON_API_KEY: apiKey, AETHON_LISTEN_PORT: String(port) },
          stdio: "ignore",
          windowsHide: true,
        });
        trackState();
        const ready = await waitFor(`${apiBase}/healthz`);
        if (!ready.ok) {
          console.error(`✗ AETHON açılmadı (${ready.reason}) — günlük: %USERPROFILE%\\.aethon\\logs`);
          cleanup();
          process.exitCode = 2;
          return;
        }
        console.log(`  ✓ AETHON açıldı (PID ${started.node.pid}) · port ${port} · API ${apiPort}`);
      } else if (plan.reuseNode) {
        console.log(`  · AETHON zaten açık (API ${apiPort})`);
      }

      if (plan.startRelay) {
        started.relay = spawn(process.execPath, [relayScript], { cwd: root, stdio: "ignore", windowsHide: true });
        trackState();
        const ready = await waitFor(`http://127.0.0.1:${relayPort}/snapshot`);
        if (!ready.ok) {
          console.error(`✗ köprü açılmadı (${ready.reason}) — port ${relayPort} başka bir süreçte olabilir`);
          cleanup();
          process.exitCode = 2;
          return;
        }
        console.log(`  ✓ köprü açıldı (PID ${started.relay.pid}) · port ${relayPort}`);
      } else if (plan.reuseRelay) {
        console.log(`  · köprü zaten açık (port ${relayPort})`);
      }

      // Eşleştirme dosyaları: o anki LAN IP'leriyle YENİDEN yazılır (bayat dosya yok).
      const peerId = await resolvePeerId({ baseUrl: apiBase, apiKey, pairDir: outDir });
      let pairWritten = false;
      if (peerId && targets.length) {
        mkdirSync(outDir, { recursive: true });
        writeTabletPair({ outDir, peerId, addrs: targets, apiBase, apiKey });
        pairWritten = true;
        console.log(`  ✓ eşleştirme dosyaları tazelendi: ${join(outDir, "AETHON-ESLESTIR.cmd")}`);
      } else if (!peerId) {
        console.log("  ! eşleştirme üretilmedi: PC kimliği okunamadı");
      }

      // Gelen trafik kapısı: Public profil / 1422-9000 kuralları — UYARI (oturumu engellemez).
      const inbound = collectInboundState({ ports: [relayPort, port], targets });
      if (inbound.warnings.length) {
        console.log("  ! gelen trafik uyarısı:");
        for (const warning of inbound.warnings) console.log(`    · ${warning}`);
      } else {
        console.log(`  ✓ gelen trafik: profil ${inbound.profile || "?"} · ${relayPort}/${port} kuralları açık`);
      }

      // Bağlantı yolu: köprü hangi arayüz/IP üzerinden erişiliyor + Wi-Fi AP yeteneği.
      const link = collectLinkState();
      const linkInfo = linkLines({ inbound, link, relayPort });

      // Erişim ölçümü: AETHON yayını + köprü akışı (LAN adresinden).
      const lanBase = targets.length ? `http://${targets[0].replace(/^\/ip4\//, "").replace(/\/tcp\/.*$/, "")}:${relayPort}` : "";
      // AETHON varsayılan KAPALI: istenmediyse hiç yoklanmaz (kapalı düğüm "erişilemedi" diye
      // hükme girmesin) — ölçüm yalnız köprüyü görür.
      const aethonSkipped = { skipped: true, reason: "istenmedi — varsayılan; mesh için --with-node" };
      const [aethon, relay] = await Promise.all([
        wantNode ? runAethonCheck({ baseUrl: apiBase, apiKey }) : Promise.resolve(aethonSkipped),
        runRelayCheck({ relayUrl: lanBase }),
      ]);
      const verdict = checkVerdict({ aethon, relay });
      // "Erişildi" demeden önce tablet yolunun açık olduğuna bak (Public → doğrulanamadı).
      const access = accessVerdict({ verdict, inbound, allowPublic });
      console.log("");
      console.log("AETHON / köprü — VOTEX yayın kontrolü");
      for (const line of reportLines({ aethon, relay, latency: { relayMs: relay?.latencyMs || 0 } }).filter((entry) => !entry.startsWith("HÜKÜM:"))) console.log(line);
      console.log(`HÜKÜM: ${access.message}`);
      if (access.allowed) console.log("  · --allow-public: Public profil kuralı doğrulandı, erişim doğrulanmış sayıldı.");
      const cardLines = fieldCard({ targets, relayPort, pairDir: outDir, pairWritten, apiPort });
      cardLines.push("", "BAĞLANTI YOLU:", ...linkInfo);
      for (const line of cardLines) console.log(line);

      // Saha kartı DOSYASI: tablet başına geçmeden okunacak hâli (UTF-8 BOM: Notepad Türkçe).
      const cardPath = join(outDir, "SAHA-KARTI.txt");
      try {
        mkdirSync(outDir, { recursive: true });
        writeFileSync(cardPath, `\uFEFF${cardFileContent({ lines: cardLines, warnings: inbound.warnings, targets, relayPort, apiPort, allowPublic, withNode: wantNode })}`, "utf8");
        console.log(`  · saha kartı dosyası: ${cardPath}`);
      } catch (error) {
        console.log(`  ! saha kartı yazılamadı: ${error instanceof Error ? error.message : String(error)}`);
      }

      if (checkOnly) {
        cleanup();
        process.exitCode = access.code;
        return;
      }

      // İZLEME MODU: taze yayın gelene kadar ölçer (VOTEX + cihaz bağlanana kadar bekler).
      if (watchMode) {
        const timeoutMs = Math.max(1, Number(argOf("--watch-timeout", "30"))) * 60_000;
        const intervalMs = Math.max(1000, Number(argOf("--watch-interval", "5000")));
        const watchStart = Date.now();
        let lastLine = "";
        console.log("");
        console.log(`izleme modu: taze yayın gelene kadar (üst sınır ${Math.round(timeoutMs / 60000)} dk · ${intervalMs} ms aralık · Ctrl+C ile çık)`);
        for (;;) {
          const [watchAethon, watchRelay] = await Promise.all([
            wantNode ? runAethonCheck({ baseUrl: apiBase, apiKey }) : Promise.resolve(aethonSkipped),
            runRelayCheck({ relayUrl: lanBase }),
          ]);
          const watchInbound = collectInboundState({ ports: [relayPort, port], targets });
          const watchVerdict = checkVerdict({ aethon: watchAethon, relay: watchRelay });
          const watchAccess = accessVerdict({ verdict: watchVerdict, inbound: watchInbound, allowPublic });
          const decision = watchDecision({
            verdict: { ok: watchAccess.code === 0 },
            elapsedMs: Date.now() - watchStart,
            timeoutMs,
            timeoutReason:
              watchAccess.state === "unverified"
                ? "süre doldu — TABLET ERİŞİMİ DOĞRULANAMADI (profil Public)"
                : "süre doldu — taze yayın gelmedi",
          });
          const stateText =
            watchAccess.state === "unverified"
              ? "✗ erişim doğrulanamadı (Public)"
              : watchAccess.state === "ok"
                ? "✓ TAZE"
                : "… bekliyor";
          const line = `  ${stateText} · köprü nokta ${watchRelay?.points ?? 0} · votex.live ${watchAethon?.fresh ? "taze" : watchAethon?.skipped ? "ölçülmedi" : "yok"}${watchAccess.allowed ? " · --allow-public" : ""}`;
          if (line !== lastLine) {
            console.log(line);
            lastLine = line;
          }
          if (decision.done) {
            console.log("");
            for (const text of reportLines({ aethon: watchAethon, relay: watchRelay }).filter((entry) => !entry.startsWith("HÜKÜM:"))) console.log(text);
            console.log(`HÜKÜM (izleme): ${decision.reason}`);
            cleanup();
            process.exitCode = decision.code;
            return;
          }
          await new Promise((done) => setTimeout(done, intervalMs));
        }
      }

      exitCode = access.code;
      console.log("");
      console.log("oturum açık — tablette canlı görünüm hazır. Bitirmek için Enter.");
      process.stdin.resume();
      process.stdin.once("data", () => {
        cleanup();
        console.log("oturum kapandı — başlattığı süreçler durduruldu.");
        process.exit(exitCode);
      });
    } catch (error) {
      console.error(`✗ oturum hatası: ${error instanceof Error ? error.message : String(error)}`);
      cleanup();
      process.exitCode = 2;
    }
  }
}

if (isCli) main();
