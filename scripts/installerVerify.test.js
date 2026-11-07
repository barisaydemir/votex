/**
 * installerVerify.test.js — sandbox ölçüm akışı (ev sahibinde KURULUM YOK).
 *
 * Kilitlenen kurallar:
 *   • ev sahibinde çalıştırılan tek program `WindowsSandbox.exe` — kurulum
 *     paketi asla doğrudan başlatılmaz (test: spawn tek çağrı, hedef sandbox);
 *   • sandbox yoksa koşum YAPILMAZ (ölçülemedi kalır, ev sahibine düşülmez);
 *   • olgu dosyası gelmezse sonuç "ölçülemedi"dir — "kurulamadı" DENMEZ;
 *   • arşiv klasörü sandbox'a SALT-OKUNUR eşelenir, yalnız çıktı yazılabilir;
 *   • misafir betiği SMOKETEST kapısı GEÇMEZ ve hüküm VERMEZ (yalnız olgu).
 */
import { afterEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LOG_SUCCESS_MARKER, expectedFiles } from "./installerSmoke.mjs";
import { QUARANTINE_DIR, SUSPECT_STATE, newestWorking } from "./installerCleanup.mjs";
import { verdictKey } from "./installerVerdicts.mjs";
import { scanArchive } from "./installerScan.mjs";
import {
  ENABLE_COMMAND,
  GUEST_OUT,
  GUEST_SHARE,
  SANDBOX_EXE,
  factsToVerdict,
  guestScripts,
  parseJsonLoose,
  runOne,
  sandboxStatus,
  verifyReportMarkdown,
  verifyTargets,
  wsbConfig,
} from "./installerVerify.mjs";

const temps = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "votex-verify-test-"));
  temps.push(dir);
  return dir;
};
afterEach(() => {
  while (temps.length) rmSync(temps.pop(), { recursive: true, force: true });
});

const row = (version, state = SUSPECT_STATE, extra = {}) => ({
  product: "artemis",
  label: "VotexArtemis",
  version,
  name: `VotexArtemis_${version}_Kurulum.exe`,
  state,
  quarantined: true,
  sizeMB: 60,
  ...extra,
});

const okFacts = () => ({
  product: "artemis",
  version: "0.4.300",
  exitCode: 0,
  timedOut: false,
  error: "",
  files: expectedFiles("artemis"),
  logText: `Log started\n${LOG_SUCCESS_MARKER}\n`,
  durationMs: 4000,
});

describe("installerVerify — sandbox durumu", () => {
  it("Windows değilse ölçüm yapılmaz", () => {
    const status = sandboxStatus({ platform: "linux", exists: () => true });
    expect(status.available).toBe(false);
    expect(status.reason).toContain("Windows değil");
  });

  it("sandbox yoksa etkinleştirme komutunu söyler (ev sahibine düşmez)", () => {
    const status = sandboxStatus({ platform: "win32", exists: () => false });
    expect(status.available).toBe(false);
    expect(status.reason).toContain("Enable-WindowsOptionalFeature");
    expect(status.reason).toContain("yeniden başlatma");
    expect(ENABLE_COMMAND).toContain("Containers-DisposableClientVM");
  });

  it("kuruluysa hazır der", () => {
    expect(sandboxStatus({ platform: "win32", exists: () => true }).available).toBe(true);
  });
});

describe("installerVerify — hedef seçimi", () => {
  it("yalnız şüphelileri, sürüm sırasıyla seçer", () => {
    const rows = [
      row("0.4.300"),
      row("0.4.151"),
      row("0.4.333", "documented-broken"),
      row("0.4.337", "measured-ok", { quarantined: false }),
      row("0.4.200", "unmeasured"),
    ];
    expect(verifyTargets({ rows, limit: 0 }).map((item) => item.version)).toEqual(["0.4.151", "0.4.300"]);
    expect(verifyTargets({ rows, limit: 1 }).map((item) => item.version)).toEqual(["0.4.151"]);
  });

  it("sürüm filtresi ve --force (yeniden ölçüm) çalışır", () => {
    const rows = [row("0.4.300"), row("0.4.336", "measured-ok")];
    expect(verifyTargets({ rows, version: "0.4.300" }).map((item) => item.version)).toEqual(["0.4.300"]);
    expect(verifyTargets({ rows }).map((item) => item.version)).toEqual(["0.4.300"]);
    expect(verifyTargets({ rows, force: true, limit: 0 }).map((item) => item.version)).toEqual([
      "0.4.300",
      "0.4.336",
    ]);
  });

  it("ölçülemedi sınıfını kendiliğinden ölçmez (kapsam dışı)", () => {
    expect(verifyTargets({ rows: [row("0.4.200", "unmeasured")] })).toEqual([]);
  });
});

describe("installerVerify — .wsb ve misafir betikleri", () => {
  it("arşivi SALT-OKUNUR, yalnız çıktıyı yazılabilir eşeler", () => {
    const xml = wsbConfig({
      packageDir: "C:\\KURULUM_PAKETLERI\\_kirik-artemis",
      runDir: "C:\\runs\\artemis-0.4.300",
      logonCommand: `powershell.exe -File "${join(GUEST_OUT, "verify.logon.ps1")}"`,
    });
    expect(xml).toContain(`<SandboxFolder>${GUEST_SHARE}</SandboxFolder>`);
    expect(xml).toContain(`<SandboxFolder>${GUEST_OUT}</SandboxFolder>`);
    expect(xml.match(/<ReadOnly>true<\/ReadOnly>/g)).toHaveLength(1);
    expect(xml).toContain("<ReadOnly>false</ReadOnly>");
    expect(xml).toContain("verify.logon.ps1");
  });

  it("yolları XML için kaçırır (& ve <)", () => {
    const xml = wsbConfig({ packageDir: "C:\\a & b <x>", runDir: "C:\\r", logonCommand: "x" });
    expect(xml).toContain("C:\\a &amp; b &lt;x&gt;");
  });

  it("misafir betiği SMOKETEST GEÇMEZ ve hüküm VERMEZ, olgu toplar", () => {
    const scripts = guestScripts({ product: "artemis", version: "0.4.300", exeName: "VotexArtemis_0.4.300_Kurulum.exe" });
    const install = scripts.install;
    expect(install).not.toContain("SMOKETEST");
    expect(install).toContain("/VERYSILENT");
    expect(install).toContain("/DIR=");
    expect(install).toContain("/LOG=");
    expect(install).toContain("facts.json");
    expect(install).toContain("ConvertTo-Json");
    expect(install).toContain("unins000.exe");
    // Karar ev sahibinde: misafir "kuruldu/kurulamadı" YAZMAZ.
    expect(install).not.toContain("kuruldu");
    expect(install).not.toContain("measured");
    expect(scripts.logon).toContain("SYSTEM");
    expect(scripts.logon).toContain("RunLevel Highest");
    expect(scripts.logon).toContain("facts.json");
    expect(scripts.logon).toContain("shutdown.exe");
  });

  it("BOM'lu olgu JSON'unu okur, bozuk metinde null döner", () => {
    expect(parseJsonLoose(`\uFEFF{"exitCode":0}`)).toEqual({ exitCode: 0 });
    expect(parseJsonLoose("")).toBeNull();
    expect(parseJsonLoose("{yarım")).toBeNull();
  });

  it("olgular hükme aynı karar noktasından dönüşür", () => {
    const ok = factsToVerdict(okFacts());
    expect(ok.ok).toBe(true);
    const bad = factsToVerdict({ ...okFacts(), exitCode: 2, logText: "Log started\nRuntime error: Internal error" });
    expect(bad.ok).toBe(false);
  });
});

describe("installerVerify — koşum (ev sahibinde kurulum yok)", () => {
  it("sandbox yoksa spawn ETMEZ, ölçülemedi döner", async () => {
    const calls = [];
    const pkg = join(tempDir(), "VotexArtemis_0.4.300_Kurulum.exe");
    writeFileSync(pkg, "x");
    const result = await runOne({
      row: row("0.4.300"),
      packagePath: pkg,
      runRoot: tempDir(),
      deps: {
        spawn: (...args) => calls.push(args),
        exists: (path) => path === pkg,
        sleep: async () => {},
        now: () => 1,
      },
    });
    expect(result.state).toBe("unmeasured");
    expect(result.reason).toContain("Windows Sandbox");
    expect(calls).toHaveLength(0);
  });

  it("sandbox'ı .wsb ile başlatır (kurulum EXE'sini DEĞİL)", async () => {
    const calls = [];
    const root = tempDir();
    const pkg = join(root, "VotexArtemis_0.4.300_Kurulum.exe");
    writeFileSync(pkg, "x");
    let tick = 0;
    const result = await runOne({
      row: row("0.4.300"),
      packagePath: pkg,
      runRoot: join(root, "runs"),
      timeoutMs: 1000,
      deps: {
        spawn: (cmd, args) => {
          calls.push([cmd, args]);
          return { on() {} };
        },
        exists: (path) => path === SANDBOX_EXE || path === pkg,
        sleep: async () => {},
        now: () => (tick++ === 0 ? 0 : 5000),
      },
    });
    expect(result.state).toBe("unmeasured"); // olgu gelmedi → hüküm yok
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe(SANDBOX_EXE);
    expect(calls[0][1][0].endsWith(".wsb")).toBe(true);
    expect(calls[0][0]).not.toBe(pkg);
    // Artefaktlar denetlenebilir kalır.
    expect(readFileSync(calls[0][1][0], "utf-8")).toContain("<ReadOnly>true</ReadOnly>");
    expect(existsSync(join(result.artifacts.runDir, "install.ps1"))).toBe(true);
  });

  it("olgu dosyası gelince ölçüm hükme dönüşür", async () => {
    const root = tempDir();
    const pkg = join(root, "VotexArtemis_0.4.300_Kurulum.exe");
    writeFileSync(pkg, "x");
    const runRoot = join(root, "runs");
    let factsPath = "";
    const result = await runOne({
      row: row("0.4.300"),
      packagePath: pkg,
      runRoot,
      deps: {
        spawn: () => ({ on() {} }),
        exists: (path) => {
          if (path.endsWith("facts.json")) factsPath ||= path;
          return path === SANDBOX_EXE || path === pkg || path === factsPath;
        },
        read: (path) =>
          path === factsPath
            ? JSON.stringify(okFacts())
            : `Log started\n${LOG_SUCCESS_MARKER}\n`,
        sleep: async () => {},
        now: () => 7,
      },
    });
    expect(result.state).toBe("measured-ok");
    expect(result.verdict.ok).toBe(true);
    expect(result.verdict.source).toBe("sandbox");
  });

  it("olgu yoksa 'kurulamadı' DEMEZ — ölçülemedi kalır", async () => {
    const root = tempDir();
    const pkg = join(root, "VotexArtemis_0.4.301_Kurulum.exe");
    writeFileSync(pkg, "x");
    let tick = 0;
    const result = await runOne({
      row: row("0.4.301"),
      packagePath: pkg,
      runRoot: join(root, "runs"),
      timeoutMs: 1000,
      deps: {
        spawn: () => ({ on() {} }),
        exists: (path) => path === SANDBOX_EXE || path === pkg,
        sleep: async () => {},
        now: () => (tick++ === 0 ? 0 : 5000),
      },
    });
    expect(result.state).toBe("unmeasured");
    expect(result.verdict).toBeUndefined();
    expect(result.reason).toContain("olgu dosyası gelmedi");
  });
});

describe("installerVerify — rapor", () => {
  it("hükümleri ölçüm olarak yazar, ölçülmeyeni hüküm saymaz", () => {
    const store = new Map([
      [verdictKey("artemis", "0.4.300"), factsToVerdict(okFacts())],
      [
        verdictKey("artemis", "0.4.301"),
        factsToVerdict({ ...okFacts(), version: "0.4.301", exitCode: 3, logText: "Runtime error: x" }),
      ],
    ]);
    const md = verifyReportMarkdown({ verdicts: store, generatedAt: "20 Ekim 2026" });
    expect(md).toContain("0.4.300");
    expect(md).toContain("✅ kuruldu");
    expect(md).toContain("❌ kurulamadı");
    expect(md).toContain("hata kodu döndürdü: 3");
    expect(md).toContain("ölçüldü (kuruldu): **1**");
    expect(md).toContain("ölçüldü (kurulamadı): **1**");
    expect(md).toContain("Sandbox");
  });
});

describe("installerVerify — tarama bağlantısı", () => {
  it("sandbox hükmü taramada 'ölçüldü' hükmüne dönüşür", () => {
    const dir = tempDir();
    // Karantinadaki (download yüzeyinden çekilmiş) paket: kanıt kaybolmaz,
    // ama işaretçi onu "çalışan sürüm" diye göstermez.
    mkdirSync(join(dir, QUARANTINE_DIR), { recursive: true });
    writeFileSync(join(dir, QUARANTINE_DIR, "VotexArtemis_0.4.300_Kurulum.exe"), "x");
    const rows = scanArchive({
      dir,
      product: "artemis",
      run: false,
      verdicts: new Map([[verdictKey("artemis", "0.4.300"), factsToVerdict(okFacts())]]),
    }).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].state).toBe("measured-ok");
    expect(rows[0].verdict).toContain("sandbox");
    expect(rows[0].measuredIn).toBe("sandbox");
    // Karantinadaki eski paket "çalışan sürüm" olarak işaret edilmez.
    expect(newestWorking(rows)).toBeNull();
    // Süre iddiası YOK: varsayılan 5 sn, tam paket paralel koşarken test
    // sırası gelmeden dolabiliyordu (ölçüldü: yüklü makinede 5.4 sn).
  }, 30_000);
});
