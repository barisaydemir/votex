#!/usr/bin/env node
/**
 * updateNegativePostflight.mjs — güncelleme batch'inin HATA yollarını izole
 * hedefte ölçer. Canlı kuruluma, gerçek ayarlara veya gerçek kayıtlara dokunmaz.
 *
 * Kapsam:
 *   - normal kopyalama + kalıcı sonuç dosyası,
 *   - VPE opsiyonel (yoksa Votex yine kopyalanır, sonuç vpe:0),
 *   - boş/bozuk paket (batch empty_votex yazar),
 *   - kilitli hedef (paylaşım kipi write'a kapalı; batch copy_votex yazar),
 *   - hedef yolu dosya değil klasör (target_dir),
 *   - manifestte olmayan kaynak (probe batch'i başlatmadan durur).
 *
 * Sonuç dosyası: <hedef>/_update_staging/apply_update.result.json
 * Rapor: reports/guncelleme/0.4.563-negative-postflight.md
 *
 * ÇALIŞTIRMA:
 *   node scripts/updateNegativePostflight.mjs
 *   node scripts/updateNegativePostflight.mjs --keep
 */

import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const REPORT_PATH = path.join(ROOT, "reports", "guncelleme", "0.4.563-negative-postflight.md");
export const RESULT_NAME = "apply_update.result.json";
const FROM = "0.4.562";
const TO = "9.9.9";

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export function resultPath(target) {
  return path.join(target, "_update_staging", RESULT_NAME);
}

/** Batch'in yazdığı JSON'u katı biçimde oku; bozuk/eksik sonuç başarı sayılmaz. */
export function parseApplyResult(text) {
  const parsed = JSON.parse(String(text || ""));
  if (!parsed || typeof parsed !== "object" || typeof parsed.ok !== "boolean") {
    throw new Error("sonuç JSON'unda ok alanı yok");
  }
  return parsed;
}

function ensureProbe() {
  const exe = path.join(
    ROOT,
    "target",
    "debug",
    process.platform === "win32" ? "update_apply_probe.exe" : "update_apply_probe",
  );
  const build = spawnSync(
    "cargo",
    ["build", "--manifest-path", "src-tauri/Cargo.toml", "--bin", "update_apply_probe"],
    { cwd: ROOT, encoding: "utf8", timeout: 300_000, windowsHide: true },
  );
  if (build.status !== 0) {
    throw new Error(`cargo build --bin update_apply_probe başarısız:\n${build.stderr || build.stdout || ""}`);
  }
  if (!existsSync(exe)) throw new Error(`probe üretilmedi: ${exe}`);
  return exe;
}

function makeWorkDir() {
  return mkdtempSync(path.join(tmpdir(), "vxneg-"));
}

function writePackage(dir, {
  votex = Buffer.from("NEGATIVE-PACKAGE-VOTEX\n".repeat(8)),
  vpe = Buffer.from("NEGATIVE-PACKAGE-VPE\n".repeat(4)),
  manifestVotex = "Votex.exe",
} = {}) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "manifest.json"), `${JSON.stringify({
    schemaVersion: 1,
    product: "votex-suite",
    version: TO,
    votexVersion: TO,
    vpeVersion: TO,
    files: { votex: manifestVotex, vpe: "VotexProb.exe" },
  }, null, 2)}\n`);
  if (votex !== null) writeFileSync(path.join(dir, manifestVotex), votex);
  if (vpe !== null) writeFileSync(path.join(dir, "VotexProb.exe"), vpe);
}

function makeTarget(dir) {
  mkdirSync(dir, { recursive: true });
  const votex = Buffer.from("OLD-TARGET-VOTEX\n");
  const vpe = Buffer.from("OLD-TARGET-VPE\n");
  writeFileSync(path.join(dir, "Votex.exe"), votex);
  writeFileSync(path.join(dir, "VotexProb.exe"), vpe);
  return { votex, vpe };
}

function runProbe(probe, packageDir, targetDir) {
  const out = spawnSync(
    probe,
    [
      "--dir", packageDir,
      "--target", targetDir,
      "--current", FROM,
      "--expect-version", TO,
      "--json",
    ],
    { cwd: ROOT, encoding: "utf8", timeout: 120_000, windowsHide: true },
  );
  return {
    status: out.status,
    text: `${out.stdout || ""}\n${out.stderr || ""}`.trim(),
    error: out.error ? String(out.error.message || out.error) : "",
  };
}

function waitForResult(file, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(file)) {
      try {
        const raw = readFileSync(file, "utf8");
        return { ok: true, result: parseApplyResult(raw), raw };
      } catch (error) {
        return { ok: false, error: `sonuç okunamadı: ${error?.message || error}` };
      }
    }
    sleep(100);
  }
  return { ok: false, error: "sonuç dosyası 20 s içinde yazılmadı" };
}

function lockTarget(file) {
  const escaped = file.replace(/'/g, "''");
  const script = [
    "$ErrorActionPreference='Stop'",
    `$f=[IO.File]::Open('${escaped}','Open','ReadWrite','None')`,
    "[Console]::Out.WriteLine('READY')",
    "[Console]::Out.Flush()",
    "Start-Sleep -Seconds 30",
    "$f.Close()",
  ].join("; ");
  const child = spawn("powershell", ["-NoProfile", "-Command", script], {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  return child;
}

function waitForReady(child, timeoutMs = 8_000) {
  return new Promise((resolve, reject) => {
    let buffer = "";
    let stderr = "";
    const timer = setTimeout(() => {
      reject(new Error(`kilit yardımcısı hazır olmadı${stderr ? `: ${stderr.trim()}` : ""}`));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      buffer += String(chunk);
      if (buffer.includes("READY")) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function waitForExit(child, timeoutMs = 3_000) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      try { child.kill(); } catch { /* zaten bitmiş olabilir */ }
      resolve();
    }, timeoutMs);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

function sameBytes(file, expected) {
  return existsSync(file) && readFileSync(file).equals(expected);
}

async function runCase(probe, name, body) {
  const work = makeWorkDir();
  const packageDir = path.join(work, "package");
  const targetDir = path.join(work, "target");
  const lines = [];
  const problems = [];
  try {
    const result = await body({ work, packageDir, targetDir, lines, problems });
    return {
      name,
      ok: problems.length === 0,
      problems,
      lines,
      result,
      work,
    };
  } catch (error) {
    problems.push(error?.message || String(error));
    return { name, ok: false, problems, lines, work };
  } finally {
    if (!process.env.VOTEX_KEEP_NEGATIVE_WORK) {
      try { rmSync(work, { recursive: true, force: true }); } catch { /* kilitli olabilir */ }
    }
  }
}

/**
 * İzole negatif postflight. Dönüş: her senaryo + rapor yolu.
 * @param {{keep?:boolean}} [options]
 */
export async function runNegativePostflight({ keep = false } = {}) {
  const probe = ensureProbe();
  const cases = [];

  cases.push(await runCase(probe, "normal kopyalama + kalıcı sonuç", async ({ packageDir, targetDir, lines, problems }) => {
    writePackage(packageDir);
    const old = makeTarget(targetDir);
    const probeRun = runProbe(probe, packageDir, targetDir);
    lines.push(`- probe çıkışı: **${probeRun.status}** · ${probeRun.text || "(çıktı yok)"}`);
    if (probeRun.status !== 0) problems.push("probe başarısız");
    const waited = waitForResult(resultPath(targetDir));
    if (!waited.ok) {
      problems.push(waited.error);
      return null;
    }
    lines.push(`- sonuç: \`${waited.raw.trim()}\``);
    if (waited.result.ok !== true) problems.push("sonuç ok:true değil");
    if (!sameBytes(path.join(targetDir, "Votex.exe"), readFileSync(path.join(packageDir, "Votex.exe")))) {
      problems.push("Votex hedefi kaynakla aynı değil");
    }
    if (!sameBytes(path.join(targetDir, "VotexProb.exe"), readFileSync(path.join(packageDir, "VotexProb.exe")))) {
      problems.push("VPE hedefi kaynakla aynı değil");
    }
    if (waited.result.vpe !== 1) problems.push(`vpe bayrağı ${waited.result.vpe} ≠ 1`);
    if (sameBytes(path.join(targetDir, "Votex.exe"), old.votex)) problems.push("hedef eski binary'de kaldı");
    return waited.result;
  }));

  cases.push(await runCase(probe, "VPE yok — Votex yine kopyalanır", async ({ packageDir, targetDir, lines, problems }) => {
    writePackage(packageDir, { vpe: null });
    makeTarget(targetDir);
    const probeRun = runProbe(probe, packageDir, targetDir);
    lines.push(`- probe çıkışı: **${probeRun.status}**`);
    if (probeRun.status !== 0) problems.push("probe başarısız");
    const waited = waitForResult(resultPath(targetDir));
    if (!waited.ok) {
      problems.push(waited.error);
      return null;
    }
    lines.push(`- sonuç: \`${waited.raw.trim()}\``);
    if (waited.result.ok !== true) problems.push("VPE yokken Votex kopyası başarısız sayıldı");
    if (waited.result.vpe !== 0) problems.push(`vpe bayrağı ${waited.result.vpe} ≠ 0`);
    if (!sameBytes(path.join(targetDir, "Votex.exe"), readFileSync(path.join(packageDir, "Votex.exe")))) {
      problems.push("Votex hedefi kaynakla aynı değil");
    }
    return waited.result;
  }));

  cases.push(await runCase(probe, "boş paket — empty_votex", async ({ packageDir, targetDir, lines, problems }) => {
    writePackage(packageDir, { votex: Buffer.alloc(0) });
    const old = makeTarget(targetDir);
    const probeRun = runProbe(probe, packageDir, targetDir);
    lines.push(`- probe çıkışı: **${probeRun.status}**`);
    const waited = waitForResult(resultPath(targetDir));
    if (!waited.ok) {
      problems.push(waited.error);
      return null;
    }
    lines.push(`- sonuç: \`${waited.raw.trim()}\``);
    if (waited.result.ok !== false) problems.push("boş paket ok:true döndü");
    if (waited.result.error !== "empty_votex") problems.push(`hata ${waited.result.error || "(yok)"} ≠ empty_votex`);
    if (!sameBytes(path.join(targetDir, "Votex.exe"), old.votex)) problems.push("boş pakette hedef değişti");
    return waited.result;
  }));

  cases.push(await runCase(probe, "kilitli hedef — copy_votex", async ({ packageDir, targetDir, lines, problems }) => {
    writePackage(packageDir);
    const old = makeTarget(targetDir);
    const locker = lockTarget(path.join(targetDir, "Votex.exe"));
    let outcome = null;
    try {
      await waitForReady(locker);
      lines.push("- kilit: hedef `FileShare.None` ile açık");
      const probeRun = runProbe(probe, packageDir, targetDir);
      lines.push(`- probe çıkışı: **${probeRun.status}**`);
      const waited = waitForResult(resultPath(targetDir));
      if (!waited.ok) {
        problems.push(waited.error);
      } else {
        lines.push(`- sonuç: \`${waited.raw.trim()}\``);
        outcome = waited.result;
        if (outcome.ok !== false) problems.push("kilitli hedefte ok:true döndü");
        if (outcome.error !== "copy_votex") problems.push(`hata ${outcome.error || "(yok)"} ≠ copy_votex`);
      }
    } finally {
      // Kilit bırakılmadan hedefi okumak EBUSY verir; önce serbest bırak.
      try { locker.kill(); } catch { /* kapanmış olabilir */ }
      await waitForExit(locker);
    }
    if (!sameBytes(path.join(targetDir, "Votex.exe"), old.votex)) problems.push("kilitli hedefte binary değişti");
    return outcome;
  }));

  cases.push(await runCase(probe, "hedef dosya değil klasör — target_dir", async ({ packageDir, targetDir, lines, problems }) => {
    writePackage(packageDir);
    mkdirSync(targetDir, { recursive: true });
    mkdirSync(path.join(targetDir, "Votex.exe"), { recursive: true });
    const probeRun = runProbe(probe, packageDir, targetDir);
    lines.push(`- probe çıkışı: **${probeRun.status}**`);
    const waited = waitForResult(resultPath(targetDir));
    if (!waited.ok) {
      problems.push(waited.error);
      return null;
    }
    lines.push(`- sonuç: \`${waited.raw.trim()}\``);
    if (waited.result.ok !== false) problems.push("klasör hedefte ok:true döndü");
    if (waited.result.error !== "target_dir") problems.push(`hata ${waited.result.error || "(yok)"} ≠ target_dir`);
    if (!statSync(path.join(targetDir, "Votex.exe")).isDirectory()) problems.push("hedef klasör korunmadı");
    return waited.result;
  }));

  cases.push(await runCase(probe, "kaynak yok — batch başlamaz", async ({ packageDir, targetDir, lines, problems }) => {
    writePackage(packageDir, { manifestVotex: "Missing.exe", votex: null });
    const old = makeTarget(targetDir);
    const probeRun = runProbe(probe, packageDir, targetDir);
    lines.push(`- probe çıkışı: **${probeRun.status}** · ${probeRun.text || "(çıktı yok)"}`);
    if (probeRun.status === 0) problems.push("eksik kaynakta probe başarılı döndü");
    if (existsSync(resultPath(targetDir))) problems.push("eksik kaynakta batch sonucu yazıldı");
    if (!sameBytes(path.join(targetDir, "Votex.exe"), old.votex)) problems.push("eksik kaynakta hedef değişti");
    return { status: probeRun.status };
  }));

  const lines = [
    "# Güncelleme batch'i — negatif postflight (izole)",
    "",
    `Tarih: ${new Date().toISOString()}`,
    `Kaynak → hedef: **${FROM} → ${TO}** (sentetik paket; gerçek kurulum değil)`,
    "",
    "Bu koşum gerçek kurulumu, gerçek ayarları veya gerçek kayıtları DEĞİŞTİRMEZ.",
    "Her senaryo kendi geçici paketi ve hedefiyle çalışır; sonuç dosyası hedefin `_update_staging` klasöründedir.",
    "",
    "## Senaryolar",
    "",
  ];
  for (const item of cases) {
    lines.push(`### ${item.ok ? "GEÇTİ" : "BAŞARISIZ"} — ${item.name}`);
    if (item.lines.length) {
      lines.push("");
      lines.push(...item.lines);
    }
    if (item.problems.length) {
      lines.push("");
      lines.push("**Sorunlar:**");
      for (const problem of item.problems) lines.push(`- ${problem}`);
    }
    lines.push("");
  }
  const failed = cases.filter((item) => !item.ok);
  lines.push("## Hüküm");
  lines.push("");
  lines.push(`- Geçen: **${cases.length - failed.length}/${cases.length}**`);
  lines.push(`- Başarısız: **${failed.length}**`);
  lines.push(`- Batch sonuç sözleşmesi: \`ok\`, \`error\`, \`votexBytes\`, \`vpe\` alanları okunuyor.`);
  if (keep) lines.push(`- Çalışma klasörleri: korundu (\`${cases.map((item) => item.work).join("`, `")}\`)`);

  mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  writeFileSync(REPORT_PATH, `${lines.join("\n")}\n`, "utf8");
  for (const line of lines) console.log(line);
  console.log(`\nrapor: ${REPORT_PATH}`);
  return { ok: failed.length === 0, cases, reportPath: REPORT_PATH };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const keep = process.argv.includes("--keep");
  if (keep) process.env.VOTEX_KEEP_NEGATIVE_WORK = "1";
  runNegativePostflight({ keep }).then((result) => {
    if (!result.ok) process.exit(1);
  }).catch((error) => {
    console.error(error?.stack || error);
    process.exit(1);
  });
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur.
 */
export const REPORT_PATHS = [
  "reports/guncelleme/0.4.563-negative-postflight.md",
];
