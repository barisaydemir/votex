/**
 * aethonTabletPair.test.js — tablet tek tık eşleştirmesinin sözleşmesi.
 *
 * Ölçülen iddialar:
 *  - kimlik/adres yoksa ÜRETİM YOK (eksik dosya tablete gitmez),
 *  - script PC peer_id'sini ve /p2p/<peer> dial adresini taşır,
 *  - AETHON kapalıyken çıkış kodu 2 + "nasıl başlatılır" metni,
 *  - "HAZIR" hükmü yalnız connected_peers ≥ 1 ise; değilse çıkış 1 + kontrol listesi,
 *  - -DryRun hiçbir istek GÖNDERMEZ (istek satırları "[deneme]" ile yazılır),
 *  - .cmd PowerShell'i ExecutionPolicy Bypass ile çağırır ve sonuçta bekler.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  DEFAULT_API_KEY,
  PAIR_SCRIPT_NAME,
  detectAddrs,
  lanTargets,
  latestTicket,
  reachableAddrs,
  resolvePairAddrs,
  tabletLauncher,
  tabletPairScript,
  writeTabletPair,
} from "./aethonTabletPair.mjs";

const PEER = "12D3KooWMDEG2sdeBwx85nKWT9qVSb2T4cy2PSDsFNHemEe49YEu";
const script = tabletPairScript({ peerId: PEER, addrs: ["/ip4/192.168.1.23/tcp/9000", "/ip4/127.0.0.1/tcp/9000"] });

describe("reachableAddrs", () => {
  it("loopback'i atar, /p2p ekini temizler, tekrarları birleştirir", () => {
    const out = reachableAddrs(["/ip4/192.168.1.23/tcp/9000", "/ip4/127.0.0.1/tcp/9000", "/ip4/192.168.1.23/tcp/9000", "/ip4/10.0.0.5/udp/9000"]);
    expect(out).toEqual(["/ip4/192.168.1.23/tcp/9000"]);
  });

  it("MSYS'in yola çevirdiği bozuk hedefi REDDEDER (dosyaya gömülmez)", () => {
    const mangled = "/ip4/C:/Users/cpbar/AppData/Local/Programs/x/ip4/192.168.1.4/tcp/9000";
    expect(reachableAddrs([mangled])).toEqual([]);
    expect(reachableAddrs([mangled, "/ip4/192.168.1.4/tcp/9000"])).toEqual(["/ip4/192.168.1.4/tcp/9000"]);
  });

  it("biçimi tam olmayan hedefi reddeder (udp, portsuz, sonda /p2p)", () => {
    expect(reachableAddrs(["/ip4/10.0.0.5/udp/9000", "/ip4/10.0.0.5/tcp"])).toEqual([]);
    expect(reachableAddrs(["/ip4/10.0.0.5/tcp/9000/p2p/12D3KooWMDEG2sdeBwx85nKWT9qVSb2T4cy2PSDsFNHemEe49YEu"])).toEqual(["/ip4/10.0.0.5/tcp/9000"]);
  });
});

describe("lanTargets / detectAddrs (IP değişince dosya bayatlamaz)", () => {
  const nets = {
    "Wi-Fi": [
      { address: "192.168.1.4", family: "IPv4", internal: false },
      { address: "fe80::1234", family: "IPv6", internal: false },
    ],
    "Loopback": [{ address: "127.0.0.1", family: "IPv4", internal: true }],
    "Hotspot": [
      { address: "192.168.137.1", family: "IPv4", internal: false },
      { address: "169.254.10.5", family: "IPv4", internal: false },
    ],
  };

  it("loopback, APIPA ve IPv6'yı eler; özel LAN aralığını öne alır", () => {
    const out = lanTargets(nets, 9000).map((entry) => entry.addr);
    expect(out).toEqual(["/ip4/192.168.1.4/tcp/9000", "/ip4/192.168.137.1/tcp/9000"]);
    expect(out.some((addr) => addr.includes("127.0.0.1"))).toBe(false);
    expect(out.some((addr) => addr.includes("169.254."))).toBe(false);
  });

  it("detectAddrs gerçek arayüz çıktısından hedef üretir", () => {
    expect(detectAddrs({ port: 9000, interfaces: nets })).toEqual(["/ip4/192.168.1.4/tcp/9000", "/ip4/192.168.137.1/tcp/9000"]);
  });

  it("sayısal family (4) de kabul edilir", () => {
    const numeric = { "Wi-Fi": [{ address: "10.0.0.9", family: 4, internal: false }] };
    expect(detectAddrs({ port: 9300, interfaces: numeric })).toEqual(["/ip4/10.0.0.9/tcp/9300"]);
  });
});

describe("resolvePairAddrs — hedef kaynağı tek karar yerinde", () => {
  it("açık --addr kazanır (host:port ve çıplak IP kabul)", () => {
    expect(resolvePairAddrs({ explicitAddr: "192.168.8.10:9000", detected: ["/ip4/192.168.1.4/tcp/9000"] })).toEqual({
      addrs: ["/ip4/192.168.8.10/tcp/9000"],
      source: "explicit",
    });
    expect(resolvePairAddrs({ explicitAddr: "192.168.8.11", port: 9200 }).addrs).toEqual(["/ip4/192.168.8.11/tcp/9200"]);
  });

  it("verilmezse O ANKİ IP kullanılır; bayat ticket adresi yok sayılır", () => {
    expect(resolvePairAddrs({ detected: ["/ip4/192.168.1.4/tcp/9000"], ticketAddrs: ["/ip4/192.168.1.23/tcp/9000"] })).toEqual({
      addrs: ["/ip4/192.168.1.4/tcp/9000"],
      source: "auto",
    });
  });

  it("--from-ticket zorlanırsa ticket kullanılır", () => {
    const result = resolvePairAddrs({ detected: ["/ip4/192.168.1.4/tcp/9000"], ticketAddrs: ["/ip4/192.168.1.23/tcp/9000"], useTicket: true });
    expect(result.source).toBe("ticket");
    expect(result.addrs).toEqual(["/ip4/192.168.1.23/tcp/9000"]);
  });

  it("hiçbiri yoksa boş liste — uydurma adres yazılmaz", () => {
    expect(resolvePairAddrs({})).toEqual({ addrs: [], source: "none" });
  });
});

describe("tabletPairScript", () => {
  it("PC kimliğini ve dial adresini gömer", () => {
    expect(script).toContain(PEER);
    expect(script).toContain("/ip4/192.168.1.23/tcp/9000");
    expect(script).toContain('$multiaddr = $addr + "/p2p/" + $PcPeerId');
    expect(script).toContain("$ApiBase/api/v1/trust");
    expect(script).toContain("$ApiBase/api/v1/dial");
    expect(script).toContain(DEFAULT_API_KEY);
  });

  it("AETHON kapalıysa çıkış 2 ve başlatma talimatı verir", () => {
    expect(script).toContain("AETHON çalışmıyor");
    expect(script).toMatch(/Fail "AETHON çalışmıyor[\s\S]*?2/);
  });

  it("HAZIR hükmü connected_peers ≥ 1 şartına bağlı; değilse çıkış 1 + kontrol listesi", () => {
    expect(script).toContain("if ([int]$after.connected_peers -ge 1) {");
    expect(script).toContain("exit 1");
    expect(script).toContain("TCP 9000");
    expect(script).toContain("aynı ağda mı");
  });

  it("-DryRun istek göndermeden planı yazar", () => {
    expect(script).toContain("if ($DryRun) {");
    expect(script).toContain("[deneme] hiçbir istek GÖNDERİLMEDİ.");
    const dryIndex = script.indexOf("if ($DryRun) {");
    const trustIndex = script.indexOf("Invoke-RestMethod -Method Post");
    expect(dryIndex).toBeGreaterThan(0);
    expect(dryIndex).toBeLessThan(trustIndex);
  });

  it("kimlik/adres yoksa üretim YOK", () => {
    expect(() => tabletPairScript({ peerId: "", addrs: ["/ip4/10.0.0.5/tcp/9000"] })).toThrow(/peer_id/);
    expect(() => tabletPairScript({ peerId: PEER, addrs: ["/ip4/127.0.0.1/tcp/9000"] })).toThrow(/LAN adresi/);
  });

  it("peer_id içindeki PowerShell kaçış karakterleri metni bozmaz", () => {
    const odd = tabletPairScript({ peerId: "abc`def", addrs: ["/ip4/10.0.0.5/tcp/9000"] });
    expect(odd).toContain("abc``def");
  });
});

describe("tabletLauncher", () => {
  it("PowerShell'i Bypass ile çağırır, kod yazdırır ve bekler", () => {
    const cmd = tabletLauncher();
    expect(cmd).toContain(`-File "%~dp0${PAIR_SCRIPT_NAME}.ps1"`);
    expect(cmd).toContain("-ExecutionPolicy Bypass");
    expect(cmd).toContain("pause");
    expect(cmd).toContain("%ERRORLEVEL%");
  });
});

describe("writeTabletPair — kodlama", () => {
  it("ps1 UTF-8 BOM ile yazılır; .cmd saf ASCII (kod sayfası bozmasın)", () => {
    const dir = mkdtempSync(join(tmpdir(), "aethon-pair-"));
    try {
      const { ps1Path, cmdPath } = writeTabletPair({ outDir: dir, peerId: "12D3KooWx", addrs: ["/ip4/10.0.0.5/tcp/9000"] });
      const bytes = readFileSync(ps1Path);
      expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
      const cmd = readFileSync(cmdPath, "utf8");
      expect(/^[\x00-\x7F]*$/.test(cmd)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("latestTicket", () => {
  it("klasör yoksa null (uydurma kimlik yok)", () => {
    expect(latestTicket("D:\\yok\\boyle\\bir\\klasor")).toBe(null);
  });
});
