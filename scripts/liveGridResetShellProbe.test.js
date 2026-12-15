/**
 * liveGridResetShellProbe.test.js — PAKETLENMİŞ kabuk kanıtının sözleşmesi.
 *
 * Gerçek pencere koşumu OPT-IN (`npm run test:e2e:live-grid-resets-shell`);
 * burada faz satırları, köprü hook'u, hükümler ve rapor bölümü kilitlenir.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  INTERFACE_END,
  INTERFACE_START,
  SHELL_END,
  SHELL_START,
  extractInterfaceSection,
  extractShellSection,
  mergeInterfaceSection,
  writeInterfaceSection,
  writeShellSection,
} from "./liveGridResetReport.mjs";
import {
  BRIDGE_HOOK,
  formatShellSection,
  prepareIsolatedAppData,
  shellPhases,
  shellRows,
  shellVerdicts,
} from "./liveGridResetShellProbe.mjs";

const TRANSITION = "kafes sıfırı 1 · son 40,1×30,1 → 12,1×12,1 m · hücre 1 → 0,1 m · res 41 → 96";

function goodReads() {
  return {
    base: {
      phases: {
        start: { rowText: "kafes sıfırı 0", stream: "canlı: 169 nokta" },
        growth: { rowText: "kafes sıfırı 0", stream: "canlı: 336 nokta", frameNote: "Çerçeve 40.1 × 30.1 m · cihazdan" },
        transition: { rowText: TRANSITION, stream: "canlı: 9409 nokta" },
      },
      fold: { rowExists: true, rowInFold: true, foldOpen: true, rowVisible: true, rowWidth: 380, rowHeight: 16, display: "block" },
      replay: { replaying: true, rowText: "", stream: "oynatma: 3/120 ölçüm (%3)" },
      afterReplay: { replaying: false, rowText: TRANSITION, stream: "canlı: 2401 nokta" },
      shot: { path: "reports/canli-sinyal/kafes-sifirlama-arayuz-kabuk.png", bytes: 90_000 },
      errors: [],
    },
    bridge: {
      pageUrl: "http://tauri.localhost/",
      native: true,
      probeReady: true,
      probeEmitted: 26000,
      probeError: "",
    },
    exe: { path: "D:/votex_Artemis/Votex.exe", bytes: 12_055_040 },
  };
}

describe("kabuk fazları — cihaz satırı biçimi", () => {
  it("adlı sütunlar + ÇEVRE yürüyüşü (konum kapısı kararlı geçer)", () => {
    const rows = shellRows({ spanX: 2, spanY: 2, step: 1 });
    // 2 × 2 m: (0,0)(1,0)(2,0) alt kenar, (2,1)(2,2) sağ kenar, (1,2)(0,2) üst.
    expect(rows).toHaveLength(7);
    expect(Object.keys(rows[0]).sort()).toEqual(["bx", "by", "bz", "time", "x_coords", "y_coords"]);
    expect([rows[0].x_coords, rows[0].y_coords]).toEqual([0, 0]);
    expect([rows[1].x_coords, rows[1].y_coords]).toEqual([100, 0]);
    expect([rows[2].x_coords, rows[2].y_coords]).toEqual([200, 0]);
    expect([rows[3].x_coords, rows[3].y_coords]).toEqual([200, 100]);
    expect([rows[6].x_coords, rows[6].y_coords]).toEqual([0, 200]);
    expect([rows[2].bx, rows[2].by, rows[2].bz]).toEqual([10, 20, 30]);
    expect(rows[6].time).toBeGreaterThan(rows[0].time);
  });

  it("fazlar tarayıcı koşumuyla aynı ölçülerde ve nokta sayıları FARKLI", () => {
    const set = shellPhases();
    // Çevre: 2*(EN/hücre) + (BOY/hücre) + 1
    expect(set.start).toHaveLength(2 * 12 + 12 + 1);
    expect(set.growth).toHaveLength(2 * 20 + 15 + 1);
    expect(set.transition).toHaveLength(2 * 48 + 48 + 1);
    expect(set.afterReplay).toHaveLength(2 * 24 + 24 + 1);
    // Çizim kapısı (`unchanged`) yeni kareyi atlamasın: sayaç farklı.
    expect(set.transition.length).not.toBe(set.afterReplay.length);
  });
});

describe("köprü hook'u", () => {
  it("sınama bayrağını koyar, satırı aynı çözücüye verir, olay teslimini sayar", () => {
    // Paketlenmiş kabukta `__TAURI_INTERNALS__.invoke` YAZILAMAZ (ölçüldü:
    // own prop non-writable + window property non-configurable) → bağlantı ve
    // `bt-data` dinleyicisi kurulamıyor. Hook bu yüzden IPC'yi sarmaz; panelin
    // SINAMA KAPISINI açar (üretimde bayrak yoktur).
    expect(BRIDGE_HOOK).toContain("__VOTEX_TEST_FEED__");
    // IPC sarmalanmaz: donmuş köprüye dokunmak sessizce başarısız oluyordu.
    expect(BRIDGE_HOOK).not.toContain("transformCallback");
    expect(BRIDGE_HOOK).not.toContain("plugin:event|listen");
    expect(BRIDGE_HOOK).toContain("__votexProbeEmit");
    expect(BRIDGE_HOOK).toContain("window.__votexFeedDeviceRow(text)");
    // Kapı kurulmazsa "hazır" DENMEZ: faz hükmü kırmızı olur.
    expect(BRIDGE_HOOK).toContain("ready: false");
    expect(BRIDGE_HOOK).toContain("sınama kapısı kurulmadı");
  });
});

describe("kabuk hükümleri", () => {
  it("paketlenmiş sayfa + etkin köprü + teslim + ikili ile 13/13 geçer", () => {
    const checks = shellVerdicts(goodReads());
    expect(checks).toHaveLength(13);
    expect(checks.filter((c) => !c.ok)).toEqual([]);
  });

  it("dev sunucu / köprü yok / olay teslim edilmedi / ikili yok → KIRMIZI", () => {
    const dev = goodReads();
    dev.bridge.pageUrl = "http://localhost:1420/";
    expect(shellVerdicts(dev).find((c) => c.name.includes("PAKETLENMİŞ"))?.ok).toBe(false);

    const noBridge = goodReads();
    noBridge.bridge.native = false;
    noBridge.bridge.probeReady = false;
    noBridge.bridge.probeEmitted = 0;
    const names = shellVerdicts(noBridge).filter((c) => !c.ok).map((c) => c.name);
    expect(names.some((n) => n.includes("Tauri köprüsü"))).toBe(true);
    expect(names.some((n) => n.includes("bt-data"))).toBe(true);

    const noExe = goodReads();
    noExe.exe = null;
    expect(shellVerdicts(noExe).find((c) => c.name.includes("paketlenmiş exe"))?.ok).toBe(false);

    const hookError = goodReads();
    hookError.bridge.probeError = "boom";
    expect(shellVerdicts(hookError).find((c) => c.name.includes("bt-data"))?.ok).toBe(false);
  });

  it("taban kontroller kabukta da bağlayıcı: oynatma boş değilse KIRMIZI", () => {
    const stale = goodReads();
    stale.base.replay.rowText = TRANSITION;
    expect(shellVerdicts(stale).find((c) => c.name.includes("OYNATMA"))?.ok).toBe(false);
    // Oynatma sonrası canlı sayaç 0'a düşerse (bayat) da kırmızı.
    const zero = goodReads();
    zero.base.afterReplay.rowText = "kafes sıfırı 0";
    expect(shellVerdicts(zero).find((c) => c.name.includes("bayat"))?.ok).toBe(false);
  });
});

describe("rapor bölümü — iki kanıt yan yana korunur", () => {
  const base = goodReads();
  const checks = shellVerdicts(base);
  const shell = formatShellSection(
    { checks, info: { ...base.base, exe: base.exe, pageUrl: base.bridge.pageUrl, delivered: { start: 169, growth: 336, transition: 9409, afterReplay: 2401 }, recording: { name: "cihaz-ble.bin" } } },
    { pageUrl: base.bridge.pageUrl, port: 9342 },
  );

  it("kabuk bölümü işaretli ve ölçülen metinleri taşır", () => {
    expect(shell.startsWith(SHELL_START)).toBe(true);
    expect(shell.endsWith(SHELL_END)).toBe(true);
    expect(shell).toContain("kafes sıfırı 0");
    expect(shell).toContain("kafes sıfırı 1 · son 40,1×30,1");
    expect(shell).toContain("kafes-sifirlama-arayuz-kabuk.png");
    expect(shell).toContain("13/13");
    expect(shell).toContain("Votex.exe");
  });

  it("ölçüm koşumu İKİ bölümü de silmez", () => {
    const existing = `# Rapor\n\n${INTERFACE_START}\n## Tarayıcı\n\n- 9/9\n${INTERFACE_END}\n\n${shell}\n\n## Sınırlar\n\n- s`;
    const merged = mergeInterfaceSection(["# Rapor", "## Sınırlar", "- s"], existing).join("\n");
    expect(extractInterfaceSection(merged)).toContain("## Tarayıcı");
    expect(extractShellSection(merged)).toBe(shell);
    expect(merged.indexOf(INTERFACE_START)).toBeLessThan(merged.indexOf(SHELL_START));
    expect(merged.indexOf(SHELL_START)).toBeLessThan(merged.indexOf("## Sınırlar"));
  });

  it("kabuk yazımı yalnız KENDİ bölümünü değiştirir", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-shell-report-"));
    const file = path.join(dir, "rapor.md");
    try {
      fs.writeFileSync(file, "# Rapor\n\n## Sınırlar\n- s\n", "utf8");
      writeInterfaceSection(file, `${INTERFACE_START}\n## Tarayıcı\n\n- 9/9\n${INTERFACE_END}`);
      writeShellSection(file, shell);
      let body = fs.readFileSync(file, "utf8");
      expect(body.split(INTERFACE_START)).toHaveLength(2);
      expect(body.split(SHELL_START)).toHaveLength(2);

      const second = shell.replace("13/13", "13/13 (ikinci koşum)");
      writeShellSection(file, second);
      body = fs.readFileSync(file, "utf8");
      expect(body.split(SHELL_START)).toHaveLength(2);
      expect(body).toContain("ikinci koşum");
      // Tarayıcı bölümü dokunulmadan durur.
      expect(extractInterfaceSection(body)).toContain("- 9/9");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("izolasyon — operatörün verisi kopyalanmaz", () => {
  let root = null;
  afterEach(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true });
    root = null;
  });

  it("lisans + tek kayıt kopyalanır, kayıt klasörü geçici kökte kalır", () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "votex-shell-iso-"));
    const sourceAppData = path.join(root, "gercek-appdata");
    fs.mkdirSync(path.join(sourceAppData, "DFT"), { recursive: true });
    fs.writeFileSync(path.join(sourceAppData, "DFT", "license.dat"), "lisans", "utf8");
    fs.mkdirSync(path.join(sourceAppData, "Votex", "recordings"), { recursive: true });
    fs.writeFileSync(path.join(sourceAppData, "Votex", "recordings", "baska.bin"), "x", "utf8");

    const recPath = path.join(root, "kayit.bin");
    fs.writeFileSync(recPath, "SATIR", "utf8");
    const appdata = prepareIsolatedAppData(path.join(root, "tmp"), { path: recPath, name: "kayit.bin" }, sourceAppData);

    expect(fs.existsSync(path.join(appdata, "DFT", "license.dat"))).toBe(true);
    expect(fs.existsSync(path.join(appdata, "Votex", "recordings", "kayit.bin"))).toBe(true);
    // Operatörün diğer kayıtları taşınmaz.
    expect(fs.existsSync(path.join(appdata, "Votex", "recordings", "baska.bin"))).toBe(false);
    // Kaynak dosyaya dokunulmadı.
    expect(fs.readFileSync(recPath, "utf8")).toBe("SATIR");
  });
});

describe("tanı kapısı (sınama bayrağı)", () => {
  it("panel teşhisi YALNIZ `__VOTEX_TEST_FEED__` bayrağında kurar", () => {
    const panel = fs.readFileSync(path.join(process.cwd(), "ui", "live", "livePanel.js"), "utf8");
    expect(panel).toMatch(/if \(globalThis\.__VOTEX_TEST_FEED__ === true\) \{\s*globalThis\.__votexSurfaceDiag/);
    // Bayrak yoksa hiçbir şey kurulmaz: ikinci bir koşulsuz atama yok.
    expect(panel.match(/__votexSurfaceDiag\s*=/g) || []).toHaveLength(1);
  });

  it("sonda teşhisi okur (plan/sayaç/kaynak satıra yazılır)", () => {
    const probe = fs.readFileSync(path.join(process.cwd(), "scripts", "liveGridResetShellProbe.mjs"), "utf8");
    expect(probe).toContain('typeof window.__votexSurfaceDiag === "function"');
    expect(probe).toContain("diag: typeof window.__votexSurfaceDiag");
  });
});
