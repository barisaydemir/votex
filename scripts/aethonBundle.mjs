#!/usr/bin/env node
/**
 * aethonBundle.mjs — AETHON'u BAŞKA PC'ye (tablet/dizüstü) kurmak için paket üretir.
 *
 * Neden: tablet artık lite paketiyle değil, **AETHON düğümü + tarayıcı** ile
 * çalışıyor. Diğer makineye tek klasör kopyalanıp çalıştırılabilsin diye
 * ikili + yapılandırma + başlat/durdur + okuma notu TEK pakette toplanır.
 *
 * Paket içeriği (sabit liste — `BUNDLE_FILES`):
 *   AETHON/aethon.exe      · derlenmiş daemon (sha256 manifestte)
 *   AETHON/aethon.toml     · bu makineye özel port/anahtar/identity
 *   AETHON/BASLAT.cmd      · daemon'ı konsolda başlatır (panel adresini yazar)
 *   AETHON/DURDUR.cmd      · yalnız `aethon.exe` süreçlerini kapatır
 *   AETHON/OKU.txt         · adım adım kurulum + eşleştirme + güvenlik duvarı
 *   AETHON/manifest.json   · sürüm (ÖLÇÜLEN, sahte değil) + sha256 + portlar
 *
 * Dürüstlük: sürüm ve sağlık hükmü **çalıştırılarak** ölçülür (`--smoke`);
 * daemon ayağa kalkmazsa paket "hazır" DENMEZ. Paket üretimi bu makinede
 * AETHON defterine (gerçek `~/.aethon`) yazmaz — yalnız başlat/healthz/kapat.
 *
 * Kullanım:
 *   node scripts/aethonBundle.mjs --build [--out <klasör>] [--source <aethon.exe>]
 *     [--port 9000] [--api 9090] [--key aethon-local-dev-key] [--name aethon-node] [--smoke]
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Paket içinde taşınan sabit dosya listesi (tek kaynak). */
export const BUNDLE_FILES = Object.freeze([
  "AETHON/aethon.exe",
  "AETHON/aethon.toml",
  "AETHON/BASLAT.cmd",
  "AETHON/DURDUR.cmd",
  "AETHON/OKU.txt",
  "AETHON/manifest.json",
]);

/** Varsayılan mesh portu / API portu / kimlik. */
export const BUNDLE_DEFAULTS = Object.freeze({
  port: 9000,
  apiPort: 9090,
  apiKey: "aethon-local-dev-key",
  identity: "aethon-node",
});

/** Windows'ta `aethon.exe` aranacak yollar (ilk var olan kullanılır). */
export function aethonExeCandidates(root = process.cwd()) {
  return [
    join(root, "target", "release", "aethon.exe"),
    join(root, "target", "debug", "aethon.exe"),
    join(root, "..", "AETHON", "target", "release", "aethon.exe"),
    resolve("D:/AETHON/target/release/aethon.exe"),
  ];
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

/** `aethon.toml` içeriği — bu makineye özel port/kimlik/anahtar. */
export function aethonConfigText({ port = BUNDLE_DEFAULTS.port, apiPort = BUNDLE_DEFAULTS.apiPort, apiKey = BUNDLE_DEFAULTS.apiKey, identity = BUNDLE_DEFAULTS.identity } = {}) {
  const mesh = Number(port);
  const api = Number(apiPort);
  if (!Number.isInteger(mesh) || mesh < 1 || mesh > 65535) throw new Error(`geçersiz mesh portu: ${port}`);
  if (!Number.isInteger(api) || api < 1 || api > 65535) throw new Error(`geçersiz API portu: ${apiPort}`);
  const key = String(apiKey || "").trim();
  if (!key) throw new Error("API anahtarı boş olamaz");
  return [
    `# AETHON — VOTEX paketi (scripts/aethonBundle.mjs üretti)`,
    `# ortam değişkenleriyle ezilebilir: AETHON_API_KEY, AETHON_API_BIND, AETHON_LISTEN_PORT`,
    "",
    "[node]",
    `name = "aethon"`,
    `mode = "single"`,
    `listen_port = ${mesh}`,
    `identity_name = "${String(identity || BUNDLE_DEFAULTS.identity)}"`,
    "",
    "[api]",
    `bind = "127.0.0.1:${api}"`,
    `api_key = "${key}"`,
    "",
    "[network]",
    "bootstrap_nodes = []",
    "static_peers = []",
    "enable_relay = false",
    "topic_qos = true",
    "",
  ].join("\r\n");
}

/** Başlatma betiği: konsolda çalışır, panel/API adresini yazar. */
export function startCmdText({ apiPort = BUNDLE_DEFAULTS.apiPort } = {}) {
  return [
    "@echo off",
    "setlocal",
    'cd /d "%~dp0"',
    "title AETHON",
    `echo AETHON baslatiliyor — panel/API: http://127.0.0.1:${Number(apiPort)}/`,
    "echo Kapatmak icin bu pencereyi kapat ya da DURDUR.cmd calistir.",
    "echo.",
    '"%~dp0aethon.exe"',
    "echo.",
    "echo AETHON durdu.",
    "pause",
    "",
  ].join("\r\n");
}

/** Durdurma betiği: YALNIZ aethon.exe sürecini kapatır (başka süreçlere dokunmaz). */
export function stopCmdText() {
  return [
    "@echo off",
    "taskkill /IM aethon.exe /F",
    "if errorlevel 1 (echo AETHON calismiyor olabilir.) else (echo AETHON kapatildi.)",
    "timeout /t 2 /nobreak >nul",
    "",
  ].join("\r\n");
}

/**
 * Okuma notu — kurulum + eşleştirme + güvenlik duvarı adımları.
 * `lanIp` bilinmiyorsa yer tutucu yazılır (uydurma IP yazılmaz).
 */
export function readmeText({ port = BUNDLE_DEFAULTS.port, apiPort = BUNDLE_DEFAULTS.apiPort, lanIp = "<BU-PC-NIN-IP>" } = {}) {
  return [
    "AETHON — başka bilgisayara kurulum",
    "",
    "1) Bu klasörü hedef PC'ye kopyala (ör. Masaüstü\\AETHON).",
    "2) BASLAT.cmd çift tıkla — siyah pencerede 'AETHON baslatiliyor' yazar.",
    `3) Tarayıcıda http://127.0.0.1:${Number(apiPort)}/ açılırsa düğüm çalışıyor.`,
    "",
    "EŞLEŞTİRME (iki makine birbirini görmeli):",
    "  · PC'de ve tablette: node scripts/aethonSetup.mjs --role pc  (peer_id yazar)",
    "  · Karşı tarafta: node scripts/aethonSetup.mjs --pair --peer <karşı-peer_id> --addr /ip4/<karşı-IP>/tcp/" + Number(port),
    "  · İki tarafta da AYNI iki adım yapılır (güven iki yönlüdür).",
    "",
    "AĞ: API yalnız geri döngüde dinler; makineler arası yol mesh'tir (TCP " + Number(port) + " + mDNS).",
    "  · İki cihaz aynı ağda olmalı (PC hotspot / telefon hotspot / USB tethering).",
    "  · Windows güvenlik duvarında TCP " + Number(port) + " izni gerekir (ilk çalıştırmada sorulur).",
    `  · Bu makinenin adresi örnek: /ip4/${lanIp}/tcp/${Number(port)}`,
    "",
    "DURDURMA: DURDUR.cmd (yalnız aethon.exe kapatır).",
    "",
  ].join("\r\n");
}

/** Paket manifesti — ÖLÇÜLEN sürüm + sha256 + boyut. */
export function bundleManifest({ version = "", exePath = "", port = BUNDLE_DEFAULTS.port, apiPort = BUNDLE_DEFAULTS.apiPort, smoke = null } = {}) {
  let sha256 = null;
  let bytes = 0;
  try {
    sha256 = createHash("sha256").update(readFileSync(exePath)).digest("hex");
    bytes = statSync(exePath).size;
  } catch {
    sha256 = null;
    bytes = 0;
  }
  return {
    product: "AETHON",
    version: String(version || ""),
    exe: "AETHON/aethon.exe",
    bytes,
    sha256,
    ports: { mesh: Number(port), api: Number(apiPort) },
    files: [...BUNDLE_FILES],
    smoke: smoke ? { ok: smoke.ok === true, detail: String(smoke.detail || ""), measuredAt: Number(smoke.measuredAt) || 0 } : null,
  };
}

/** Duman hükmü: healthz 200 + sürüm yazılı olmalı. */
export function smokeVerdict({ status = 0, version = "", error = "" } = {}) {
  const measured = String(version || "").trim();
  if (String(error || "").trim()) return { ok: false, detail: `başlatılamadı: ${error}`, version: "" };
  if (Number(status) !== 200) return { ok: false, detail: `healthz HTTP ${status}`, version: measured };
  if (!measured) return { ok: false, detail: "sürüm okunamadı — paket 'hazır' sayılmaz", version: "" };
  // Ölçülen sürüm hükümle BİRLİKTE taşınır: manifest ondan yazılır (ikinci okuma yok).
  return { ok: true, detail: `healthz 200 · sürüm ${measured}`, version: measured };
}

/**
 * Paketlenen daemon'ı GEÇİCİ olarak çalıştırır, healthz/sürümü ölçer, kapatır.
 *
 * Defter gerçek `~/.aethon` altına yazılır (AETHON veri kökünü env ile
 * değiştirmiyor); bu yüzden duman YALNIZ başlat/oku/kapat yapar, yayın yapmaz.
 */
export async function runSmoke(exePath, { apiPort = 9393, port = 9303, bundleDir = "" } = {}) {
  const { spawn } = await import("node:child_process");
  const cwd = bundleDir || dirname(exePath);
  const child = spawn(exePath, [], {
    cwd,
    env: { ...process.env, AETHON_API_BIND: `127.0.0.1:${apiPort}`, AETHON_LISTEN_PORT: String(port), AETHON_API_KEY: BUNDLE_DEFAULTS.apiKey },
    stdio: "ignore",
  });
  const stop = () => {
    try {
      child.kill();
    } catch {
      /* zaten kapalı */
    }
    try {
      execFileSync("taskkill", ["/F", "/PID", String(child.pid)], { stdio: "ignore" });
    } catch {
      /* süreç bitti */
    }
  };
  try {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await new Promise((done) => setTimeout(done, 500));
      try {
        const res = await fetch(`http://127.0.0.1:${apiPort}/healthz`);
        if (res.ok) {
          const body = await res.json().catch(() => null);
          const version = String(body?.version || "");
          stop();
          return smokeVerdict({ status: res.status, version });
        }
      } catch {
        /* henüz açılmadı */
      }
    }
    stop();
    return smokeVerdict({ status: 0, error: "healthz yanıt vermedi (10 sn)" });
  } catch (error) {
    stop();
    return smokeVerdict({ status: 0, error: error instanceof Error ? error.message : String(error) });
  }
}

/** Paketi klasöre yazar; yazılan manifesti döner. */
export function writeBundle({ outDir, exePath, port = BUNDLE_DEFAULTS.port, apiPort = BUNDLE_DEFAULTS.apiPort, apiKey = BUNDLE_DEFAULTS.apiKey, identity = BUNDLE_DEFAULTS.identity, smoke = null } = {}) {
  const dir = join(outDir, "AETHON");
  mkdirSync(dir, { recursive: true });
  copyFileSync(exePath, join(dir, "aethon.exe"));
  writeFileSync(join(dir, "aethon.toml"), aethonConfigText({ port, apiPort, apiKey, identity }), "utf8");
  writeFileSync(join(dir, "BASLAT.cmd"), startCmdText({ apiPort }), "utf8");
  writeFileSync(join(dir, "DURDUR.cmd"), stopCmdText(), "utf8");
  writeFileSync(join(dir, "OKU.txt"), readmeText({ port, apiPort }), "utf8");
  const manifest = bundleManifest({ version: smoke?.version || "", exePath: join(dir, "aethon.exe"), port, apiPort, smoke });
  writeFileSync(join(dir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  return { dir, manifest };
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isCli) {
  const args = process.argv.slice(2);
  const argOf = (name, fallback = "") => {
    const index = args.indexOf(name);
    return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
  };
  if (!args.includes("--build")) {
    console.log("AETHON paket üretici — kullanım:");
    console.log("  node scripts/aethonBundle.mjs --build [--out <klasör>] [--source <aethon.exe>] [--smoke]");
    console.log("  paket dosyaları: " + BUNDLE_FILES.join(", "));
    process.exitCode = 0;
  } else {
    const outDir = resolve(argOf("--out", join(process.cwd(), "KURULUM_PAKETLERI", "AETHON-PAKET")));
    const source = argOf("--source") || firstExisting(aethonExeCandidates(process.cwd()));
    const port = Number(argOf("--port", String(BUNDLE_DEFAULTS.port)));
    const apiPort = Number(argOf("--api", String(BUNDLE_DEFAULTS.apiPort)));
    const apiKey = argOf("--key", BUNDLE_DEFAULTS.apiKey);
    const identity = argOf("--name", BUNDLE_DEFAULTS.identity);
    if (!source || !existsSync(source)) {
      console.error("✗ aethon.exe bulunamadı — --source <yol> ver (ör. D:\\AETHON\\target\\release\\aethon.exe)");
      process.exitCode = 2;
    } else {
      const smoke = args.includes("--smoke") ? await runSmoke(source, { bundleDir: dirname(source) }) : null;
      if (smoke && !smoke.ok) {
        console.error(`✗ duman testi BAŞARISIZ — paket ÜRETİLMEDİ: ${smoke.detail}`);
        process.exitCode = 2;
      } else {
        const { dir, manifest } = writeBundle({ outDir, exePath: source, port, apiPort, apiKey, identity, smoke });
        console.log(`✅ AETHON paketi: ${dir}`);
        console.log(`   sürüm: ${manifest.version || "ölçülmedi"} · ${manifest.bytes} B · sha256 ${String(manifest.sha256).slice(0, 16)}…`);
        console.log(`   portlar: mesh ${manifest.ports.mesh} · API ${manifest.ports.api}`);
        console.log(`   duman: ${manifest.smoke ? manifest.smoke.detail : "koşulmadı (--smoke)"}`);
        console.log("   kurulum: klasörü hedef PC'ye kopyala → BASLAT.cmd");
      }
    }
  }
}
