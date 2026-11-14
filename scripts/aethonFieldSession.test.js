import { describe, expect, it } from "vitest";

import {
  FIELD_DEFAULTS,
  apiKeyOf,
  EXIT_CODE_LINES,
  accessVerdict,
  cardFileContent,
  collectInboundState,
  collectLinkState,
  collectTargetProfiles,
  exeCandidates,
  fieldCard,
  helpText,
  inboundAllowed,
  inboundWarnings,
  ipOfTarget,
  linkLines,
  linkOnlyLines,
  nodeRequested,
  parseHostedNetwork,
  parseWlanInterfaces,
  probeBridge,
  parseFirewallRules,
  portCoverage,
  portCovered,
  publicPortsCovered,
  preflightProblems,
  processAlive,
  sessionPlan,
  sessionStatePath,
  shouldReap,
  watchDecision,
} from "./aethonFieldSession.mjs";
import { checkVerdict } from "./aethonCheck.mjs";
import { spawnSync } from "node:child_process";

describe("sessionPlan — ne başlatılacak, ne yeniden kullanılacak", () => {
  it("kapalı servisi başlatır, açık olanı YENİDEN kullanır", () => {
    const plan = sessionPlan({ wantNode: true, wantRelay: true, nodeUp: false, relayUp: true });
    expect(plan).toMatchObject({ startNode: true, reuseNode: false, startRelay: false, reuseRelay: true });
  });

  it("bayrakla kapatılan servis atlanır (--no-node / --no-relay)", () => {
    const plan = sessionPlan({ wantNode: false, wantRelay: true, nodeUp: false, relayUp: false });
    expect(plan.nodeSkipped).toBe(true);
    expect(plan.startNode).toBe(false);
    expect(plan.startRelay).toBe(true);
  });
});

describe("preflightProblems — başlatmayı engelleyen durumlar", () => {
  it("ikili, betik ve LAN adresi eksiklerini BİRLİKTE bildirir", () => {
    const problems = preflightProblems({ plan: { startNode: true, startRelay: true }, exePath: "", relayScript: "", targets: [] });
    expect(problems).toHaveLength(3);
    expect(problems.join(" ")).toMatch(/ikili/);
    expect(problems.join(" ")).toMatch(/köprü/);
    expect(problems.join(" ")).toMatch(/LAN IPv4/);
  });

  it("servis zaten açıksa ikili/betik aranmaz", () => {
    const problems = preflightProblems({
      plan: { startNode: false, startRelay: false },
      exePath: "",
      relayScript: "",
      targets: ["/ip4/192.168.1.4/tcp/9000"],
    });
    expect(problems).toEqual([]);
  });

  it("LAN adresi yoksa ölçüm yine yapılır ama uyarı verilir", () => {
    const problems = preflightProblems({ plan: { startNode: true }, exePath: "x.exe", relayScript: "relay.mjs", targets: [] });
    expect(problems).toEqual(["LAN IPv4 adresi yok — tablet PC'ye ulaşamaz (ağ/hotspot bağlantısını kontrol et)"]);
  });
});

describe("fieldCard — tablete girilecek adres", () => {
  it("ilk LAN hedefinden tarayıcı adresini ve eşleştirme yolunu yazar", () => {
    const text = fieldCard({
      targets: ["/ip4/192.168.137.1/tcp/9000", "/ip4/192.168.1.4/tcp/9000"],
      relayPort: 1422,
      pairDir: "D:\\repo\\AETHON-PAKET",
      pairWritten: true,
      apiPort: 9090,
    }).join("\n");
    expect(text).toContain("http://192.168.137.1:1422/");
    expect(text).toContain("AETHON-ESLESTIR.cmd");
    expect(text).toContain("http://127.0.0.1:9090");
  });

  it("LAN adresi yoksa uydurma IP yazmaz, açıkça söyler", () => {
    const text = fieldCard({ targets: [] }).join("\n");
    expect(text).toContain("LAN adresi yok");
    // API satırı 127.0.0.1 taşır (kendi bilgisayarı); LAN adresi UYDURULMAZ.
    expect(text).toContain("127.0.0.1");
    expect(text).not.toMatch(/192\.168\.|10\.\d+\.\d+\.\d+/);
  });

  it("eşleştirme yazılmadıysa nedenini yazar", () => {
    const text = fieldCard({ targets: ["/ip4/10.0.0.2/tcp/9000"], pairWritten: false }).join("\n");
    expect(text).toContain("üretilemedi");
  });
});

describe("gelen trafik kontrolü (Public profil / 1422-9000)", () => {
  const NETSH_ORNEK = [
    "Rule Name:                            Votex tablet",
    "----------------------------------------------------------------------",
    "Enabled:                              Yes",
    "Direction:                            In",
    "Profiles:                             Domain,Private,Public",
    "Protocol:                             TCP",
    "LocalPort:                            1421,1422",
    "Action:                               Allow",
    "",
    "Rule Name:                            Eski kural",
    "----------------------------------------------------------------------",
    "Enabled:                              No",
    "Direction:                            In",
    "Profiles:                             Public",
    "Protocol:                             TCP",
    "LocalPort:                            9000",
    "Action:                               Allow",
    "",
  ].join("\r\n");

  it("netsh çıktısını kurallara ayırır", () => {
    const rules = parseFirewallRules(NETSH_ORNEK);
    expect(rules).toHaveLength(2);
    expect(rules[0]).toMatchObject({ name: "Votex tablet", enabled: true, direction: "in", localPorts: "1421,1422", action: "allow" });
    expect(rules[1]).toMatchObject({ enabled: false, localPorts: "9000" });
  });

  it("port kapsaması: liste ve aralık", () => {
    expect(portCovered("1421,1422", 1422)).toBe(true);
    expect(portCovered("1421,1422", 1423)).toBe(false);
    expect(portCovered("9000-9010", 9005)).toBe(true);
    expect(portCovered("Any", 9000)).toBe(false);
  });

  it("kapalı (Enabled=No) kural portu KAPATMIŞ saymaz", () => {
    const rules = parseFirewallRules(NETSH_ORNEK);
    expect(inboundAllowed(rules, 1422)).toBe(true);
    expect(inboundAllowed(rules, 9000)).toBe(false);
  });

  it("UDP kuralı TCP portunu kapatmış SAYMAZ", () => {
    const rules = [{ name: "udp", enabled: true, direction: "in", action: "allow", protocol: "UDP", localPorts: "9000" }];
    expect(inboundAllowed(rules, 9000)).toBe(false);
  });

  it("geniş aralık kapsar ama KENDİ kuralımız sayılmaz (Zoom 7200-17210 vakası)", () => {
    const rules = [{ name: "Airhost service for Zoom", enabled: true, direction: "in", action: "allow", protocol: "TCP", localPorts: "7200-17210" }];
    const coverage = portCoverage(rules, 9000);
    expect(coverage.covered).toBe(true);
    expect(coverage.explicit).toBe(false);
    expect(coverage.ranged).toEqual(["Airhost service for Zoom"]);
    const warnings = inboundWarnings({ profile: "Private", rules, ports: [9000] });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/KENDİ kuralımız yok/);
  });

  it("tam eşleşen kendi kuralı uyarı üretmez", () => {
    const rules = [{ name: "VOTEX 9000", enabled: true, direction: "in", action: "allow", protocol: "TCP", localPorts: "9000" }];
    expect(inboundWarnings({ profile: "Private", rules, ports: [9000] })).toEqual([]);
  });

  it("Public profil + eksik 9000 kuralı uyarı üretir", () => {
    const rules = parseFirewallRules(NETSH_ORNEK);
    const warnings = inboundWarnings({ profile: "Public", rules, ports: [1422, 9000] });
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toMatch(/PUBLIC/);
    expect(warnings[1]).toContain("TCP 9000");
  });

  it("profil Özel ve iki port da açıksa uyarı YOK", () => {
    const rules = [
      { name: "a", enabled: true, direction: "in", action: "allow", localPorts: "1421,1422" },
      { name: "b", enabled: true, direction: "in", action: "allow", localPorts: "9000" },
    ];
    expect(inboundWarnings({ profile: "Private", rules, ports: [1422, 9000] })).toEqual([]);
  });
});

describe("erişim hükmü — Public iken \"erişildi\" denmez", () => {
  it("profil Public ise erişim DOĞRULANAMADI (çıkış 3)", () => {
    const access = accessVerdict({ verdict: { ok: false, exitCode: 1 }, inbound: { publicTargets: ["192.168.1.4"] } });
    expect(access.state).toBe("unverified");
    expect(access.code).toBe(3);
    expect(access.message).toMatch(/DOĞRULANAMADI/);
    expect(access.message).toContain("192.168.1.4");
  });

  it("profil açık + taze yayın → 0, sadece erişim → 1, kapalı → 2", () => {
    expect(accessVerdict({ verdict: { ok: true, exitCode: 0 }, inbound: {} }).code).toBe(0);
    expect(accessVerdict({ verdict: { ok: false, exitCode: 1 }, inbound: {} })).toMatchObject({ code: 1, state: "no-fresh" });
    expect(accessVerdict({ verdict: { ok: false, exitCode: 2 }, inbound: {} })).toMatchObject({ code: 2, state: "unreachable" });
  });
});

describe("profil, LAN IP'sini taşıyan adaptörden okunur", () => {
  it("hedef adresten IP çıkarır", () => {
    expect(ipOfTarget("/ip4/192.168.1.4/tcp/9000")).toBe("192.168.1.4");
    expect(ipOfTarget("/ip4/10.0.0.9/tcp/9300/p2p/abc")).toBe("10.0.0.9");
    expect(ipOfTarget("192.168.1.4:9000")).toBe("");
  });

  it("collectInboundState: arayüz adı + kategori hedef başına okunur", () => {
    const sample = [
      "Rule Name:                            Votex tablet",
      "Enabled:                              Yes",
      "Direction:                            In",
      "Profiles:                             Domain,Private,Public",
      "Protocol:                             TCP",
      "LocalPort:                            1421,1422",
      "Action:                               Allow",
      "",
    ].join("\r\n");
    const seen = [];
    const fakeExec = (command, args) => {
      seen.push(command);
      return command === "powershell" ? "192.168.1.4|Wi-Fi|Public\n" : sample;
    };
    const state = collectInboundState({ ports: [1422, 9000], targets: ["/ip4/192.168.1.4/tcp/9000"], exec: fakeExec });
    expect(seen).toContain("powershell");
    expect(state.profiles).toEqual([{ ip: "192.168.1.4", alias: "Wi-Fi", category: "Public" }]);
    expect(state.publicTargets).toEqual(["192.168.1.4"]);
    expect(state.warnings.join(" ")).toContain("PUBLIC (192.168.1.4 · Wi-Fi");
    expect(state.warnings.join(" ")).toContain("TCP 9000");
  });

  it("profil Özel iken Public uyarısı çıkmaz", () => {
    const state = collectInboundState({
      ports: [1422],
      targets: ["/ip4/192.168.1.4/tcp/9000"],
      exec: (command) =>
        command === "powershell"
          ? "192.168.1.4|Wi-Fi|Private\n"
          : "Rule Name:  VOTEX 1422\r\nEnabled:  Yes\r\nDirection:  In\r\nProtocol:  TCP\r\nLocalPort:  1422\r\nAction:  Allow\r\n",
    });
    expect(state.publicTargets).toEqual([]);
    expect(state.warnings).toEqual([]);
  });
});

describe("--help ve çıkış kodları", () => {
  it("yardım metni 4 çıkış kodunu ve --allow-public'i yazar", () => {
    const text = helpText().join("\n");
    expect(text).toContain("ÇIKIŞ KODLARI");
    for (const line of EXIT_CODE_LINES) expect(text).toContain(line);
    expect(text).toContain("--allow-public");
    expect(text).toContain("--watch");
    expect(text).toContain("Varsayılan hüküm değişmez");
    // 2 iki durumu birden anlatır: başlatma hatası VE köprüye ulaşılamaması.
    expect(text).toContain("başlatılamadı ya da hiçbir yola erişilemedi");
    expect(text).toContain("köprü kapalı");
  });

  it("kart dosyası çıkış kodlarını ve Public notunu taşır", () => {
    const text = cardFileContent({ lines: ["  · Tablet tarayıcı : http://192.168.1.4:1422/"], warnings: [] });
    expect(text).toContain("ÇIKIŞ KODLARI (npm run saha -- --check):");
    for (const line of EXIT_CODE_LINES) expect(text).toContain(line);
    expect(text).toContain("--allow-public yalnız 1422/9000 Public kuralı VARSA");
    expect(text).not.toContain("Public modu");
  });

  it("--allow-public açıkken kart bunu ayrı satırda söyler", () => {
    const text = cardFileContent({ lines: [], warnings: [], allowPublic: true });
    expect(text).toContain("Public modu    : --allow-public AÇIK");
  });
});

describe("AETHON varsayılan KAPALI, yalnız --with-node", () => {
  it("bayrak yoksa istenmez; --no-node kapatmaya devam eder", () => {
    expect(nodeRequested([])).toBe(false);
    expect(nodeRequested(["--check"])).toBe(false);
    expect(nodeRequested(["--with-node"])).toBe(true);
    expect(nodeRequested(["--with-node", "--no-node"])).toBe(false);
  });

  it("kart varsayılan KAPALI satırını, --with-node ile AÇIK satırını yazar", () => {
    expect(cardFileContent({ lines: [], warnings: [] })).toContain("AETHON: KAPALI (varsayılan");
    expect(cardFileContent({ lines: [], warnings: [], withNode: true })).toContain("AETHON: AÇIK (--with-node");
  });

  it("yardım metni varsayılanın kapalı olduğunu söyler", () => {
    const text = helpText().join("\n");
    expect(text).toContain("--with-node");
    expect(text).toContain("VARSAYILAN: KAPALI");
    expect(text).toContain("köprü (1422) üzerinden");
  });

  it("atlanan AETHON hükme \"erişilemedi\" diye girmez (köprü taze değilse 1)", () => {
    const access = accessVerdict({
      verdict: checkVerdict({ aethon: { skipped: true, reason: "istenmedi" }, relay: { reachable: true, fresh: false } }),
      inbound: { publicTargets: [], ports: [1422, 9000], rules: [] },
    });
    expect(access.code).toBe(1);
    expect(access.message).toContain("ERİŞİM DOĞRULANDI");
  });
});

describe("--allow-public — Public kuralı VARSA erişim doğrulanmış sayılır", () => {
  const publicRules = [
    { name: "Votex tablet", enabled: true, direction: "in", action: "allow", protocol: "TCP", profiles: "Domain,Private,Public", localPorts: "1421,1422" },
    { name: "VOTEX 9000", enabled: true, direction: "in", action: "allow", protocol: "TCP", profiles: "Private,Public", localPorts: "9000" },
  ];
  const inbound = { publicTargets: ["192.168.1.4"], rules: publicRules, ports: [1422, 9000] };

  it("varsayılan (bayrak YOK) hüküm değişmez: çıkış 3", () => {
    const access = accessVerdict({ verdict: { ok: true, exitCode: 0 }, inbound });
    expect(access).toMatchObject({ state: "unverified", code: 3 });
    expect(access.allowed).toBeUndefined();
  });

  it("bayrak VAR + Public kuralı VAR → yayın hükmüne düşer (erişim doğrulanmış)", () => {
    const access = accessVerdict({ verdict: { ok: false, exitCode: 1 }, inbound, allowPublic: true });
    expect(access).toMatchObject({ state: "no-fresh", code: 1, allowed: true });
    expect(access.message).toContain("doğrulanmış sayıldı");
    expect(accessVerdict({ verdict: { ok: true, exitCode: 0 }, inbound, allowPublic: true }).code).toBe(0);
  });

  it("bayrak VAR ama Public kuralı YOK → yine 3 (kural olmadan \"doğrulandı\" denmez)", () => {
    const onlyPrivate = [{ name: "VOTEX 9000", enabled: true, direction: "in", action: "allow", protocol: "TCP", profiles: "Private", localPorts: "9000" }];
    const access = accessVerdict({ verdict: { ok: true, exitCode: 0 }, inbound: { publicTargets: ["192.168.1.4"], rules: onlyPrivate, ports: [1422, 9000] }, allowPublic: true });
    expect(access).toMatchObject({ state: "unverified", code: 3 });
    expect(access.message).toContain("1422/9000");
    expect(access.message).toContain("kural YOK");
  });

  it("publicPortsCovered: Public profili taşımayan / UDP / kapalı kural kapsamaz", () => {
    expect(publicPortsCovered({ rules: publicRules, ports: [1422, 9000] })).toEqual({ covered: true, missing: [] });
    expect(publicPortsCovered({ rules: publicRules, ports: [1422, 9000, 9300] }).missing).toEqual([9300]);
    const udp = [{ name: "u", enabled: true, direction: "in", action: "allow", protocol: "UDP", profiles: "Public", localPorts: "9000" }];
    expect(publicPortsCovered({ rules: udp, ports: [9000] }).covered).toBe(false);
    const off = [{ name: "o", enabled: false, direction: "in", action: "allow", protocol: "TCP", profiles: "Public", localPorts: "9000" }];
    expect(publicPortsCovered({ rules: off, ports: [9000] }).covered).toBe(false);
  });
});

describe("bağlantı yolu — Wi-Fi AP yeteneği + köprü arayüzü", () => {
  const DRIVERS_NO = [
    "Interface name: Wi-Fi",
    "    Vendor                    : Realtek Semiconductor Corp.",
    "    Radio types supported     : 802.11ax 802.11ac",
    "    Hosted network supported  : No",
    "",
  ].join("\r\n");
  const IFACES = [
    "    Name                   : Wi-Fi",
    "    Description            : Realtek RTL8852BE WiFi 6 802.11ax PCIe Adapter",
    "    State                  : connected",
    "    SSID                   : SUPERONLINE_Wi-Fi_41FE",
    "    Channel                : 40",
    "    Signal                 : 100% ",
    "",
  ].join("\r\n");

  it("hosted network desteğini arayüz başına okur", () => {
    expect(parseHostedNetwork(DRIVERS_NO)).toEqual({ interfaces: [{ name: "Wi-Fi", supported: false }], supported: false });
    const mixed = ["Interface name: Wi-Fi", "    Hosted network supported  : No", "", "Interface name: Wi-Fi 2", "    Hosted network supported  : Yes"].join("\r\n");
    expect(parseHostedNetwork(mixed).supported).toBe(true);
    expect(parseHostedNetwork(mixed).interfaces).toHaveLength(2);
    expect(parseHostedNetwork("Interface name: Wi-Fi").supported).toBeNull();
    expect(parseHostedNetwork("").supported).toBeNull();
  });

  it("wlan arayüzlerini (SSID/kanal) okur", () => {
    const list = parseWlanInterfaces(IFACES);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: "Wi-Fi", state: "connected", ssid: "SUPERONLINE_Wi-Fi_41FE", channel: "40" });
  });

  it("köprü hangi arayüz/IP'den erişiliyor + destek yoksa öneri", () => {
    const lines = linkLines({
      inbound: { profiles: [{ ip: "192.168.1.4", alias: "Wi-Fi", category: "Private" }] },
      link: { hosted: { supported: false }, wifi: [{ name: "Wi-Fi", description: "RTL8852BE", state: "connected", ssid: "SUPERONLINE", channel: "40" }] },
    }).join("\n");
    expect(lines).toContain("http://192.168.1.4:1422/ ← Wi-Fi (RTL8852BE)");
    expect(lines).toContain("SSID SUPERONLINE");
    expect(lines).toContain("kanal 40");
    expect(lines).toContain("profil Private");
    expect(lines).toContain("DESTEKLENMİYOR");
    expect(lines).toContain("mini router (5 GHz)");
    expect(lines).toContain("harici adaptör");
  });

  it("destek varsa / ölçülemezse ayrı cümle", () => {
    const base = { inbound: { profiles: [{ ip: "192.168.1.4", alias: "Wi-Fi", category: "Private" }] }, link: { wifi: [] } };
    expect(linkLines({ ...base, link: { hosted: { supported: true } } }).join("\n")).toContain("DESTEKLENİYOR");
    expect(linkLines({ ...base, link: { hosted: { supported: null } } }).join("\n")).toContain("ölçülemedi");
    expect(linkLines({ inbound: { profiles: [] }, link: {} }).join("\n")).toContain("LAN arayüzü okunamadı");
  });

  it("collectLinkState iki netsh çağrısını ayrıştırır", () => {
    const calls = [];
    const state = collectLinkState({
      exec: (command, args) => {
        calls.push([command, ...args].join(" "));
        return args.includes("drivers") ? DRIVERS_NO : IFACES;
      },
    });
    expect(calls).toEqual(["netsh wlan show drivers", "netsh wlan show interfaces"]);
    expect(state.hosted.supported).toBe(false);
    expect(state.wifi[0].ssid).toBe("SUPERONLINE_Wi-Fi_41FE");
    expect(state.driversRead).toBe(true);
  });
});

describe("--link-only — süreç başlatmadan yalnız bağlantı yolu", () => {
  it("rapor başlık + LAN IP + Wi-Fi AP satırlarını taşır", () => {
    const lines = linkOnlyLines({
      targets: ["/ip4/192.168.1.4/tcp/9000"],
      inbound: { profiles: [{ ip: "192.168.1.4", alias: "Wi-Fi", category: "Private" }] },
      link: { hosted: { supported: false }, wifi: [{ name: "Wi-Fi", description: "RTL8852BE", state: "connected", ssid: "SUPERONLINE", channel: "40" }] },
    });
    const text = lines.join("\n");
    expect(lines[0]).toContain("yalnız ölçüm");
    expect(lines[0]).toContain("hiçbir süreç başlatılmadı");
    expect(text).toContain("/ip4/192.168.1.4/tcp/9000");
    expect(text).toContain("köprü yolu");
    expect(text).toContain("DESTEKLENMİYOR");
    expect(text).toContain("tablette de koşar");
  });

  it("köprü yanıtı üç hâli ayrı yazar (ok / yanıt yok / ölçülmedi)", () => {
    const ok = linkOnlyLines({ targets: ["/ip4/192.168.1.4/tcp/9000"], inbound: { profiles: [{ ip: "192.168.1.4", alias: "Wi-Fi", category: "Private" }] }, link: { hosted: { supported: false } }, bridge: { state: "ok", url: "http://192.168.1.4:1422/", http: 200 } }).join("\n");
    expect(ok).toContain("✓ köprü yanıtı : http://192.168.1.4:1422/ · HTTP 200");
    expect(ok).toContain("bu makinenin LAN IP'sinden");
    const fail = linkOnlyLines({ targets: [], inbound: {}, link: {}, bridge: { state: "fail", url: "http://192.168.1.4:1422/", reason: "fetch failed" } }).join("\n");
    expect(fail).toContain("✗ köprü yanıtı");
    expect(fail).toContain("npm run relay");
    const unmeasured = linkOnlyLines({ targets: [], inbound: {}, link: {}, bridge: { state: "unmeasured", reason: "bu cihazda köprü çalışmıyor" } }).join("\n");
    expect(unmeasured).toContain("ölçülmedi");
    expect(linkOnlyLines({ targets: [], inbound: {}, link: {} }).join("\n")).toContain("ölçülmedi");
  });

  it("probeBridge: yerel köprü yoksa HTTP'ye HİÇ gitmez (tablet dalı)", async () => {
    let called = 0;
    const state = await probeBridge({ relayPort: 1422, targets: ["/ip4/192.168.1.4/tcp/9000"], localListening: false, fetchImpl: () => { called += 1; return { ok: true, status: 200 }; } });
    expect(state.state).toBe("unmeasured");
    expect(called).toBe(0);
  });

  it("probeBridge: dinliyorsa LAN IP'sine sorar, 200 → ok, hata → fail", async () => {
    const asked = [];
    const ok = await probeBridge({ relayPort: 1422, targets: ["/ip4/10.0.0.5/tcp/9000"], localListening: true, fetchImpl: (url) => { asked.push(url); return { ok: true, status: 200 }; } });
    expect(ok).toMatchObject({ state: "ok", http: 200 });
    expect(asked).toEqual(["http://10.0.0.5:1422/"]);
    const fail = await probeBridge({ relayPort: 1422, targets: ["/ip4/10.0.0.5/tcp/9000"], localListening: true, fetchImpl: () => { throw new Error("fetch failed"); } });
    expect(fail).toMatchObject({ state: "fail" });
    expect(fail.reason).toContain("fetch failed");
  });

  it("LAN IP yoksa bunu açar ve ipucu verir", () => {
    const text = linkOnlyLines({ targets: [], inbound: { profiles: [] }, link: {} }).join("\n");
    expect(text).toContain("LAN IPv4 adresi yok");
    expect(text).toContain("LAN arayüzü okunamadı");
    expect(text).toContain("ölçülemedi");
  });

  // CLI'ı gerçekten koşturur: "argOf tanımlanmadan kullan" tipi başlatma hataları
  // (bir kez `--link-only` bloğu yanlış yere konunca ReferenceError verdi) burada yakalanır.
  // Gerçek süreç + netsh çağrıları: tam paket paralel koşarken 5 sn'lik varsayılan
  // süre yetmiyordu ("Test timed out in 5000ms" ile ölçüldü); süreç kendi
  // zaman aşımını 120 sn tutuyor, testin sınırı ondan kısa olmamalı.
  it("CLI --link-only süreç başlatmadan çalışır (ReferenceError yok)", () => {
    const result = spawnSync(process.execPath, ["scripts/aethonFieldSession.mjs", "--link-only"], { encoding: "utf8", timeout: 120000 });
    expect([0, 1]).toContain(result.status);
    expect(result.stdout).toContain("BAĞLANTI YOLU");
    expect(result.stdout).toContain("Wi-Fi AP");
    expect(result.stderr || "").not.toContain("ReferenceError");
    expect(result.stderr || "").not.toContain("before initialization");
  }, 60000);

  it("collectTargetProfiles güvenlik duvarı kurallarını OKUMAZ", () => {
    const calls = [];
    const profiles = collectTargetProfiles({
      targets: ["/ip4/10.1.2.3/tcp/9000"],
      exec: (command, args) => {
        calls.push([command, ...args].join(" "));
        return "10.1.2.3|Ethernet|Public\n";
      },
    });
    expect(profiles).toEqual([{ ip: "10.1.2.3", alias: "Ethernet", category: "Public" }]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("powershell");
    expect(calls.join(" ")).not.toContain("advfirewall");
  });
});

describe("SAHA-KARTI.txt içeriği", () => {
  it("kart satırlarını, LAN adresini ve uyarıları taşır", () => {
    const text = cardFileContent({
      lines: ["  · Tablet tarayıcı : http://192.168.1.4:1422/"],
      warnings: ["TCP 9000 için AKTİF gelen (In/Allow) kuralı yok"],
      targets: ["/ip4/192.168.1.4/tcp/9000"],
      relayPort: 1422,
      apiPort: 9090,
      at: Date.UTC(2026, 10, 12, 6, 0, 0),
    });
    expect(text).toContain("AETHON / VOTEX — SAHA KARTI");
    expect(text).toContain("PC LAN: 192.168.1.4");
    expect(text).toContain("http://192.168.1.4:1422/");
    expect(text).toContain("UYARILAR:");
    expect(text.split("\r\n").length).toBeGreaterThan(6);
  });

  it("uyarı yoksa bunu açıkça yazar", () => {
    expect(cardFileContent({ lines: [], warnings: [] })).toContain("UYARILAR: yok");
  });
});

describe("izleme kararı (--watch)", () => {
  it("taze yayın gelince 0 ile biter", () => {
    expect(watchDecision({ verdict: { ok: true }, elapsedMs: 5000, timeoutMs: 60_000 })).toEqual({ done: true, code: 0, reason: "taze yayın geldi" });
  });

  it("süre dolunca 1 ile biter, erken bitmez", () => {
    expect(watchDecision({ verdict: { ok: false }, elapsedMs: 1000, timeoutMs: 60_000 }).done).toBe(false);
    expect(watchDecision({ verdict: { ok: false }, elapsedMs: 60_000, timeoutMs: 60_000 })).toEqual({
      done: true,
      code: 1,
      reason: "süre doldu — taze yayın gelmedi",
    });
  });

  it("erişim doğrulanamıyorsa süre doluşu bunu söyler", () => {
    expect(watchDecision({ verdict: { ok: false }, elapsedMs: 60_000, timeoutMs: 60_000, timeoutReason: "süre doldu — TABLET ERİŞİMİ DOĞRULANAMADI (profil Public)" }).reason).toContain("DOĞRULANAMADI");
  });
});

describe("bekçi — terminal kapatılınca temizlik", () => {
  it("durum dosyası adı ebeveyn PID'ini taşır (oturumlar karışmaz)", () => {
    expect(sessionStatePath(4321, "C:\\tmp")).toContain("votex-saha-4321.json");
  });

  it("ebeveyn ölmüş ve kapatılacak PID varsa temizlenir", () => {
    expect(shouldReap({ parentAlive: false, pids: [10, 20] })).toBe(true);
    expect(shouldReap({ parentAlive: true, pids: [10, 20] })).toBe(false);
    expect(shouldReap({ parentAlive: false, pids: [] })).toBe(false);
    expect(shouldReap({ parentAlive: false, pids: [0, null, undefined] })).toBe(false);
  });

  it("processAlive: geçersiz PID false, kendi süreç true", () => {
    expect(processAlive(0)).toBe(false);
    expect(processAlive(-5)).toBe(false);
    expect(processAlive(process.pid)).toBe(true);
  });
});

describe("exeCandidates / apiKeyOf", () => {
  it("saha paketini ilk sıraya koyar, kurulu yolu da listeler", () => {
    const list = exeCandidates("D:\\repo", { LOCALAPPDATA: "C:\\Users\\x\\AppData\\Local" });
    expect(list[0]).toContain("AETHON-PAKET");
    expect(list.join("|")).toContain("Programs");
  });

  it("ortam anahtarı varsa onu, yoksa saha varsayılanını kullanır", () => {
    expect(apiKeyOf({ AETHON_API_KEY: "abc" })).toBe("abc");
    expect(apiKeyOf({})).toBe(FIELD_DEFAULTS.apiKey);
  });
});
