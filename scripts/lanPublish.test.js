/**
 * lanPublish.test.js — saha LAN yayını sondasının SAF kararları.
 *
 * Kilitlenen sözleşmeler:
 *  - IP seçimi paket göndermez, link-local/IPv6/loopback seçmez, özel ağı öne alır,
 *  - adresler port sabitlerinden türetilir (1421 sayfa · 1422 köprü),
 *  - güvenlik duvarı hükmü ÖLÇÜLEMEZ ise "yok" denmez,
 *  - hazırlık hükmü eksik servisde 1, IP yoksa 2 kodu verir.
 */
import { describe, expect, it } from "vitest";

import {
  FIREWALL_RULE,
  PAGE_PORT,
  RELAY_PORT,
  detectExe,
  firewallAddCommand,
  firewallProgramMatch,
  firewallVerdict,
  fixMessage,
  pickLanIp,
  privateRank,
  readiness,
  tabletUrls,
} from "./lanPublish.mjs";

/** Arayüz taklidi: `os.networkInterfaces()` biçimi. */
const iface = (address, { family = "IPv4", internal = false } = {}) => ({ address, family, internal });

describe("pickLanIp — gerçek arayüzden, paket göndermeden", () => {
  it("loopback, IPv6 ve link-local adresleri seçmez", () => {
    expect(pickLanIp({
      lo: [iface("127.0.0.1", { internal: true })],
      wifi: [iface("fe80::1", { family: "IPv6" }), iface("169.254.7.9")],
    })).toBe(null);
  });

  it("192.168 adresini 10.x'e, onu da diğerlerine tercih eder", () => {
    const best = pickLanIp({
      eth: [iface("10.1.2.3")],
      wifi: [iface("192.168.1.4")],
      tap: [iface("203.0.113.7")],
    });
    expect(best).toEqual({ address: "192.168.1.4", iface: "wifi", rank: 0 });
    expect(pickLanIp({ eth: [iface("10.1.2.3")], tap: [iface("203.0.113.7")] }).address).toBe("10.1.2.3");
    expect(privateRank("172.20.1.1")).toBe(2);
    expect(privateRank("172.32.1.1")).toBe(3);
  });
});

describe("tabletUrls — portlar tek kaynaktan", () => {
  it("sayfa ve anlık görüntü adresini aynı IP'den kurar", () => {
    expect(tabletUrls("192.168.1.4")).toEqual({
      page: `http://192.168.1.4:${PAGE_PORT}/`,
      relay: `http://192.168.1.4:${RELAY_PORT}`,
      snapshot: `http://192.168.1.4:${RELAY_PORT}/snapshot`,
    });
    expect(PAGE_PORT).toBe(1421);
    expect(RELAY_PORT).toBe(1422);
  });

  it("IP yoksa adres UYDURMAZ", () => {
    expect(tabletUrls("")).toEqual({ page: "", relay: "", snapshot: "" });
    expect(tabletUrls(null).page).toBe("");
  });
});

describe("firewallVerdict — ölçülemedi ≠ kural yok", () => {
  it("kural adı çıktıda varsa 'present'", () => {
    expect(firewallVerdict({ ran: true, ok: true, output: `Kural Adı: ${FIREWALL_RULE}\nEtkin: Evet` })).toBe("present");
  });

  it("netsh koşmadıysa 'unknown' kalır, 'missing' denmez", () => {
    expect(firewallVerdict({ ran: false, ok: false, output: "" })).toBe("unknown");
    expect(firewallVerdict(null)).toBe("unknown");
    expect(firewallVerdict({ ran: true, ok: true, output: "" })).toBe("missing");
    expect(firewallVerdict({ ran: true, ok: false, output: "başka kural" })).toBe("missing");
  });

  it("başarı iddiası YENİDEN SORGUYA bağlı (yöneticisiz deneme 'eklendi' diyemez)", () => {
    // Ölçülen kusur (0.4.497): netsh hata kodu → stderr, sarmalayıcı "çıktı var"
    // diye başarı sanıp "kural eklendi" yazdı; kural YOKTU.
    const denied = fixMessage({ after: "missing", addOk: false, addOutput: "Bu işlem için yönetici ayrıcalığı gerekir.\r\n" });
    expect(denied).toContain("EKLENEMEDİ");
    expect(denied).toContain("yönetici");
    expect(denied).not.toContain("eklendi (");
    expect(fixMessage({ after: "present", addOk: true })).toContain("doğrulandı");
    expect(fixMessage({ after: "present", addOk: false })).toContain("zaten vardı");
    expect(fixMessage({ after: "unknown", addOk: false })).toContain("ÖLÇÜLEMEDİ");
  });

  it("ekleme komutu iki portu, any profili ve exe yolunu taşır", () => {
    const cmd = firewallAddCommand("C:\\Votex\\votex.exe");
    expect(cmd).toContain(`name="${FIREWALL_RULE}"`);
    expect(cmd).toContain("localport=1421,1422");
    expect(cmd).toContain("profile=any");
    expect(cmd).toContain('program="C:\\Votex\\votex.exe"');
    // Yol verilmezse yer tutucu yazılır (sessizce yanlış yol yazılmaz).
    expect(firewallAddCommand("")).toContain("program=\"<votex.exe yolu>\"");
  });
});

describe("firewallProgramMatch — kural BAŞKA exe için mi", () => {
  it("aynı yolu büyük/küçük harf ve eğik çizgi farkıyla eşler", () => {
    const probe = { ran: true, output: "Kural Adı: Votex tablet\r\nProgram: D:\\votex_Artemis\\target\\release\\votex.exe\r\n" };
    const out = firewallProgramMatch(probe, "d:/votex_artemis/target/release/Votex.exe");
    expect(out.state).toBe("match");
  });

  it("başka kurulumun yolunu 'mismatch' dizer (kural adı 'var' görünür ama trafik engellenir)", () => {
    const probe = { ran: true, output: "Program: C:\\Program Files\\Votex\\Votex.exe\r\n" };
    const out = firewallProgramMatch(probe, "D:\\votex_Artemis\\target\\release\\votex.exe");
    expect(out.state).toBe("mismatch");
    expect(out.program).toContain("Program Files");
  });

  it("yol okunamazsa 'unknown' — uydurma hüküm yok", () => {
    expect(firewallProgramMatch({ ran: false }, "x.exe").state).toBe("unknown");
    expect(firewallProgramMatch({ ran: true, output: "Kural Adı: Votex tablet" }, "x.exe").state).toBe("unknown");
    expect(firewallProgramMatch({ ran: true, output: "Program: D:\\a\\votex.exe" }, "").state).toBe("unknown");
  });
});

describe("readiness — eksik her unsur kendi satırını yazar", () => {
  it("kural başka exe için ise HAZIR demez", () => {
    const out = readiness({ ip: "192.168.1.4", page: true, relay: true, firewall: "present", firewallProgram: "mismatch" });
    expect(out.code).not.toBe(0);
    expect(out.lines.join(" ")).toContain("BAŞKA bir exe");
  });

  it("iki servis + IP + kural varsa HAZIR (kod 0)", () => {
    const out = readiness({ ip: "192.168.1.4", page: true, relay: true, firewall: "present", firewallProgram: "match" });
    expect(out.code).toBe(0);
    expect(out.ready).toBe(true);
    expect(out.lines.join(" ")).toContain("http://192.168.1.4:1421/");
    expect(out.lines.join(" ")).toContain("/snapshot");
  });

  it("köprü kapalıysa HAZIR DEĞİL (kod 1) ve sebebi yazar", () => {
    const out = readiness({ ip: "192.168.1.4", page: true, relay: false, firewall: "present" });
    expect(out.code).toBe(1);
    expect(out.ready).toBe(false);
    expect(out.lines.join(" ")).toContain("Köprü (1422) DİNLENMİYOR");
  });

  it("kural yoksa uyarır ama tek başına kod 1 yapar; IP yoksa kod 2", () => {
    expect(readiness({ ip: "192.168.1.4", page: true, relay: true, firewall: "missing" }).code).toBe(1);
    const noIp = readiness({ ip: null, page: true, relay: true, firewall: "present" });
    expect(noIp.code).toBe(2);
    expect(noIp.lines.join(" ")).toContain("LAN IP bulunamadı");
    // Ölçülemeyen duvar "yok" sayılmaz: hükmü düşürmez, uyarı satırı yazar.
    const unknown = readiness({ ip: "192.168.1.4", page: true, relay: true, firewall: "unknown" });
    expect(unknown.code).toBe(0);
    expect(unknown.lines.join(" ")).toContain("ÖLÇÜLEMEDİ");
  });
});

describe("detectExe — depo derlemesini bulur, yoksa null", () => {
  it("var olan yolu döndürür (yarış yok: gerçek dosya)", () => {
    const found = detectExe(process.cwd(), process.platform);
    if (found) expect(typeof found).toBe("string");
    else expect(found).toBe(null);
  });
});
