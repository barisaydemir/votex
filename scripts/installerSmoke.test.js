/**
 * installerSmoke.test.js — kurulum duman testi kararları.
 *
 * Kurulumun kendisi (gerçek setup.exe) burada koşmaz; paketleri gerçekten
 * kurup kaldıran yol `node scripts/installerSmoke.mjs`dir ve sürüm yayınında
 * (release.mjs, adım 6a) çalışır. Burada argüman sözleşmesi ve günlük/döküm
 * kararları kilitlenir: kuruluma yanlış bayrak gitmesi ya da günlükteki bir
 * hata satırının görülmemesi sessizce paket yayınlatırdı.
 */
import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  GUARDED_DIRS,
  LOG_FATAL_MARKERS,
  LOG_SUCCESS_MARKER,
  SMOKE_PARAM,
  UNINSTALL_KEYS,
  guardChanges,
  guardSnapshot,
  installArgs,
  installLogProblems,
  logSucceeded,
  smokeTargets,
  snapshotChanged,
  snapshotDir,
  timeoutMsFrom,
  uninstallArgs,
} from "./installerSmoke.mjs";

const temps = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "votex-smoke-test-"));
  temps.push(dir);
  return dir;
};

afterEach(() => {
  while (temps.length) rmSync(temps.pop(), { recursive: true, force: true });
});

describe("installerSmoke — kurulum argümanları", () => {
  it("sessiz, yöneticisiz, kısayolsuz ve SMOKETEST kapılı kurar", () => {
    const args = installArgs({ dir: "C:\\Temp\\smoke", log: "C:\\Temp\\smoke.log" });
    expect(args).toContain("/VERYSILENT");
    expect(args).toContain("/SUPPRESSMSGBOXES");
    expect(args).toContain("/NORESTART");
    expect(args).toContain("/CURRENTUSER");
    expect(args).toContain("/NOICONS");
    expect(args).toContain('/TASKS=""');
    // Değer TIRNAKSIZ: içine tirnak konunca Inno ayrıştırması bozuluyordu (ölçüldü).
    expect(args).toContain("/DIR=C:\\Temp\\smoke");
    expect(args).toContain("/LOG=C:\\Temp\\smoke.log");
    expect(args.filter((arg) => arg.includes('"') && /^\/(DIR|LOG)=/.test(arg))).toEqual([]);
    expect(args).toContain(`/${SMOKE_PARAM}=1`);
  });

  it("SMOKETEST parametresi .iss kapısının okuduğu adla aynı", () => {
    expect(SMOKE_PARAM).toBe("SMOKETEST");
  });

  it("kaldırıcı da sessiz koşar", () => {
    expect(uninstallArgs()).toEqual(["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"]);
  });
});

describe("installerSmoke — paket listesi", () => {
  it("iki paketi sürüm adıyla üretir", () => {
    const targets = smokeTargets({ root: "C:\\repo", version: "0.4.335" });
    expect(targets.map((t) => t.key)).toEqual(["votex", "artemis"]);
    expect(targets[0].exe).toBe(join("C:\\repo", "KURULUM_PAKETLERI", "Votex_0.4.335_Kurulum.exe"));
    expect(targets[1].exe).toBe(
      join("C:\\repo", "KURULUM_PAKETLERI", "VotexArtemis_0.4.335_Kurulum.exe"),
    );
  });

  it("kurulumdan sonra beklenen dosyalar /DIR altında aranır", () => {
    const [votex, artemis] = smokeTargets({ root: "C:\\repo", version: "0.4.335" });
    expect(votex.expected).toContain(join("VOTEX", "Votex.exe"));
    expect(votex.expected).toContain(join("DerinTaramaAsistan", "launcher.py"));
    expect(artemis.expected).toContain("VotexArtemis.exe");
    expect(artemis.expected).toContain("VotexProb.exe");
  });

  it("--only ile tek paket seçilir", () => {
    expect(smokeTargets({ root: "C:\\repo", version: "1.0.0", only: "artemis" })).toHaveLength(1);
    expect(smokeTargets({ root: "C:\\repo", version: "1.0.0", only: "artemis" })[0].key).toBe(
      "artemis",
    );
    expect(smokeTargets({ root: "C:\\repo", version: "1.0.0", only: "" })).toHaveLength(2);
  });
});

describe("installerSmoke — kurulum günlüğü", () => {
  it("0.4.333 hatasını günlükten yakalar", () => {
    const log = [
      "2026-10-20 11:19:52.795   Installing the file.",
      "2026-10-20 11:19:53.102   Runtime error (at 34:1203):",
      "2026-10-20 11:19:53.102   Internal error: Unknown constant 'userprofile'",
    ].join("\r\n");
    const problems = installLogProblems(log);
    expect(problems).toHaveLength(2);
    expect(problems.join(" ")).toContain("Unknown constant 'userprofile'");
  });

  it("temiz günlükte sorun yok", () => {
    const log = [
      "2026-10-20 12:21:58.513   Installation process succeeded.",
      "2026-10-20 12:21:58.929   Need to restart Windows? No",
    ].join("\r\n");
    expect(installLogProblems(log)).toEqual([]);
    expect(logSucceeded(log)).toBe(true);
  });

  it("başarı satırı olmayan günlük başarılı sayılmaz", () => {
    expect(logSucceeded("Log opened.\r\n")).toBe(false);
    expect(LOG_FATAL_MARKERS.length).toBeGreaterThan(0);
    expect(LOG_SUCCESS_MARKER).toBe("Installation process succeeded.");
  });
});

describe("installerSmoke — yan etki ölçümü", () => {
  it("dokunulmayan klasör değişiklik göstermez", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "Votex.exe"), "x");
    expect(snapshotChanged(snapshotDir(dir), snapshotDir(dir))).toEqual([]);
  });

  it("yeni dosya/klasör değişiklik olarak görünür", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "Votex.exe"), "x");
    const before = snapshotDir(dir);
    mkdirSync(join(dir, "VOTEX-SMOKE"));
    expect(snapshotChanged(before, snapshotDir(dir))).toEqual(["VOTEX-SMOKE"]);
    expect(snapshotChanged("yok", snapshotDir(dir))).toContain("Votex.exe");
  });

  it("korumalı konumlar kullanıcı/sistem klasörlerini kapsar", () => {
    const dirs = GUARDED_DIRS({
      LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local",
      APPDATA: "C:\\Users\\u\\AppData\\Roaming",
      ProgramFiles: "C:\\Program Files",
    });
    expect(dirs).toContain(join("C:\\Users\\u\\AppData\\Local", "Programs", "VOTEX"));
    expect(dirs).toContain(join("C:\\Program Files", "DFT_Suite"));
    expect(dirs).toContain(
      join("C:\\Users\\u\\AppData\\Roaming", "Microsoft", "Windows", "Start Menu", "Programs", "VotexArtemis"),
    );
  });

  it("guardSnapshot/guardChanges aynı dökümde boş döner, değişende yolu verir", () => {
    const dir = tempDir();
    const guards = [{ path: dir, dump: snapshotDir(dir) }];
    expect(guardChanges(guards, guardSnapshot([dir]))).toEqual([]);
    writeFileSync(join(dir, "yeni.txt"), "x");
    expect(guardChanges(guards, guardSnapshot([dir]))).toEqual([dir]);
  });

  it("gerçek kurulumların kaldırma kayıtları izlenir", () => {
    expect(UNINSTALL_KEYS).toHaveLength(4);
    expect(UNINSTALL_KEYS.join("\n")).toContain("VOTEXDTA0001");
    expect(UNINSTALL_KEYS.join("\n")).toContain("VOTEXART0002");
  });

  it("zaman aşımı ortam değişkeniyle ayarlanır", () => {
    expect(timeoutMsFrom({})).toBe(20 * 60_000);
    expect(timeoutMsFrom({ VOTEX_SMOKE_TIMEOUT_MS: "1234" })).toBe(1234);
    expect(timeoutMsFrom({ VOTEX_SMOKE_TIMEOUT_MS: "abc" })).toBe(20 * 60_000);
  });
});
