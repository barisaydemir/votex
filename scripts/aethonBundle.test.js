/**
 * aethonBundle.test.js — AETHON paket üreticisinin saf kararları.
 *
 * Ölçülen iddialar:
 *  - yapılandırma portları/kimliği taşır, bozuk port veya boş anahtar PAKET ÜRETMEZ,
 *  - başlat/durdur betikleri yalnız kendi işini yapar (DURDUR yalnız aethon.exe),
 *  - okuma notu eşleştirme ve güvenlik duvarı adımlarını yazar, uydurma IP yazmaz,
 *  - duman hükmü üç şart ister: HTTP 200 · sürüm · hata yok (sürüm yoksa "hazır" DEMEZ),
 *  - manifest ölçülen sürümü/sha256'yı taşır, ölçülmeyen sürümü boş bırakır.
 */
import { describe, expect, it } from "vitest";

import {
  BUNDLE_DEFAULTS,
  BUNDLE_FILES,
  aethonConfigText,
  bundleManifest,
  readmeText,
  smokeVerdict,
  startCmdText,
  stopCmdText,
} from "./aethonBundle.mjs";

describe("aethonConfigText", () => {
  it("port, kimlik ve anahtarı yapılandırmaya yazar", () => {
    const text = aethonConfigText({ port: 9100, apiPort: 9190, apiKey: "k-123", identity: "tablet-a" });
    expect(text).toContain("listen_port = 9100");
    expect(text).toContain('bind = "127.0.0.1:9190"');
    expect(text).toContain('api_key = "k-123"');
    expect(text).toContain('identity_name = "tablet-a"');
    expect(text).toContain('mode = "single"');
  });

  it("geçersiz port veya boş anahtarda PAKET ÜRETMEZ (hata atar)", () => {
    expect(() => aethonConfigText({ port: 0 })).toThrow(/mesh portu/);
    expect(() => aethonConfigText({ apiPort: 70000 })).toThrow(/API portu/);
    expect(() => aethonConfigText({ apiKey: "  " })).toThrow(/anahtar/);
  });
});

describe("betikler", () => {
  it("BASLAT kendi klasöründe çalışır ve panel adresini yazar", () => {
    const text = startCmdText({ apiPort: 9091 });
    expect(text).toContain('cd /d "%~dp0"');
    expect(text).toContain('"%~dp0aethon.exe"');
    expect(text).toContain("127.0.0.1:9091");
  });

  it("DURDUR yalnız aethon.exe süreçlerini kapatır (başka süreç yok)", () => {
    const text = stopCmdText();
    expect(text).toContain("taskkill /IM aethon.exe /F");
    expect(text.match(/taskkill/g)).toHaveLength(1);
    expect(text).not.toContain("/PID");
  });
});

describe("readmeText", () => {
  it("kurulum + eşleştirme + güvenlik duvarı adımlarını taşır", () => {
    const text = readmeText({ port: 9000, apiPort: 9090, lanIp: "192.168.1.50" });
    expect(text).toContain("BASLAT.cmd");
    expect(text).toContain("--pair --peer");
    expect(text).toContain("TCP 9000");
    expect(text).toContain("/ip4/192.168.1.50/tcp/9000");
  });

  it("IP bilinmiyorsa uydurmaz, yer tutucu yazar", () => {
    expect(readmeText({})).toContain("<BU-PC-NIN-IP>");
  });
});

describe("smokeVerdict", () => {
  it("200 + sürüm → hazır ve sürüm hükümle birlikte taşınır", () => {
    const out = smokeVerdict({ status: 200, version: "0.2.8" });
    expect(out.ok).toBe(true);
    expect(out.version).toBe("0.2.8");
  });

  it("sürüm okunamazsa 'hazır' DEMEZ", () => {
    const out = smokeVerdict({ status: 200, version: "" });
    expect(out.ok).toBe(false);
    expect(out.detail).toContain("sürüm okunamadı");
  });

  it("HTTP hatası ve başlatma hatası ayrı sebepler", () => {
    expect(smokeVerdict({ status: 500, version: "0.2.8" }).detail).toContain("healthz HTTP 500");
    expect(smokeVerdict({ status: 0, version: "", error: "ENOENT" }).detail).toContain("ENOENT");
  });
});

describe("bundleManifest", () => {
  it("ölçülmeyen sürümü boş bırakır, dosya listesi sabittir", () => {
    const manifest = bundleManifest({ exePath: "D:\\yok\\aethon.exe" });
    expect(manifest.version).toBe("");
    expect(manifest.sha256).toBe(null);
    expect(manifest.bytes).toBe(0);
    expect(manifest.files).toEqual([...BUNDLE_FILES]);
    expect(manifest.ports).toEqual({ mesh: BUNDLE_DEFAULTS.port, api: BUNDLE_DEFAULTS.apiPort });
  });

  it("duman hükmünü manifeste taşır", () => {
    const manifest = bundleManifest({ smoke: { ok: true, detail: "healthz 200 · sürüm 0.2.8", measuredAt: 5 } });
    expect(manifest.smoke).toMatchObject({ ok: true, measuredAt: 5 });
    expect(manifest.smoke.detail).toContain("0.2.8");
  });
});
