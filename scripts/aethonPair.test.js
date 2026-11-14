/**
 * aethonPair.test.js — tek komutluk eşleştirmenin saf kararları.
 *
 * Ölçülen iddialar:
 *  - ticket kimliksiz yazılmaz, kimlik başına tek dosya,
 *  - dial YALNIZ karşı makinede erişilebilir adreslere yapılır (loopback atlanır,
 *    /p2p/<peer> eklenir, tekrarlar birleşir),
 *  - yabancı ticket seçimi kendi kimliğimizi atlar; bozuk ticket okunmaz,
 *  - "eşleşti" hükmü hem güven hem BAĞLANTI ister,
 *  - netstat ayrıştırması yalnız LISTENING satırından PID alır.
 */
import { describe, expect, it } from "vitest";

import {
  PAIR_DIR,
  dialTargets,
  foreignTicket,
  pairTicket,
  pairVerdict,
  parseListeningPid,
  parseArgs,
  readTicket,
  ticketFileName,
} from "./aethonPair.mjs";

const NETSTAT = [
  "  TCP    0.0.0.0:9000           0.0.0.0:0              LISTENING       25624",
  "  TCP    127.0.0.1:9090         0.0.0.0:0              LISTENING       25624",
  "  TCP    127.0.0.1:9090         127.0.0.1:55026        TIME_WAIT       0",
].join("\r\n");

describe("parseListeningPid", () => {
  it("portu dinleyen PID'i bulur, TIME_WAIT satırını saymaz", () => {
    expect(parseListeningPid(NETSTAT, 9090)).toBe(25624);
    expect(parseListeningPid(NETSTAT, 9000)).toBe(25624);
    expect(parseListeningPid(NETSTAT, 1422)).toBe(0);
    expect(parseListeningPid("", 9090)).toBe(0);
  });
});

describe("pairTicket", () => {
  it("kimlik + adresleri taşır; kimliksiz ticket yazılmaz", () => {
    const ticket = pairTicket({ peerId: "12D3KooWabc", addrs: ["/ip4/192.168.1.23/tcp/9000"], name: "node-a", role: "pc", now: 5 });
    expect(ticket).toMatchObject({ peer_id: "12D3KooWabc", name: "node-a", role: "pc", at: 5 });
    expect(ticketFileName("12D3KooWabc")).toBe("aethon-12D3KooWabc.json");
    expect(() => pairTicket({ peerId: "" })).toThrow(/peer_id/);
  });
});

describe("readTicket / foreignTicket", () => {
  it("bozuk ticket okunmaz, kendi kimliğimiz yabancı sayılmaz", () => {
    expect(readTicket("{}")).toBe(null);
    expect(readTicket("bozuk")).toBe(null);
    const parsed = readTicket('{"peer_id":"12D3KooWx","addrs":["/ip4/10.0.0.5/tcp/9000"]}');
    expect(parsed.peer_id).toBe("12D3KooWx");
    expect(foreignTicket([{ peer_id: "ben" }], "ben")).toBe(null);
    expect(foreignTicket([{ peer_id: "ben" }, { peer_id: "karsi" }], "ben").peer_id).toBe("karsi");
  });
});

describe("dialTargets", () => {
  it("loopback'i atlar, /p2p/<peer> ekler, tekrarları birleştirir", () => {
    const out = dialTargets({
      peerId: "12D3KooWx",
      addrs: ["/ip4/192.168.1.23/tcp/9000", "/ip4/127.0.0.1/tcp/9000", "/ip6/::1/tcp/9000", "/ip4/192.168.1.23/tcp/9000", "/ip4/10.0.0.5/udp/9000/quic-v1"],
    });
    expect(out).toEqual(["/ip4/192.168.1.23/tcp/9000/p2p/12D3KooWx"]);
    expect(dialTargets({ peerId: "", addrs: ["/ip4/10.0.0.5/tcp/9000"] })).toEqual([]);
  });

  it("zaten /p2p taşıyan adresi ikinci kez eklemez", () => {
    expect(dialTargets({ peerId: "12D3KooWx", addrs: ["/ip4/10.0.0.5/tcp/9000/p2p/12D3KooWx"] })).toEqual([
      "/ip4/10.0.0.5/tcp/9000/p2p/12D3KooWx",
    ]);
  });
});

describe("pairVerdict", () => {
  it("güven + bağlantı birlikte 'HAZIR' der", () => {
    expect(pairVerdict({ trusted: ["a", "b"], connected: 1, theirPeerId: "b" }).ok).toBe(true);
  });

  it("güven var bağlantı yok → HAZIR DEMEZ (sebep ağ/port)", () => {
    const out = pairVerdict({ trusted: ["b"], connected: 0, theirPeerId: "b" });
    expect(out.ok).toBe(false);
    expect(out.text).toContain("BAĞLANTI YOK");
    expect(out.text).toContain("TCP 9000");
  });

  it("karşı peer güvenilir listede değilse / ticket yoksa ayrı sebep", () => {
    expect(pairVerdict({ trusted: ["a"], connected: 1, theirPeerId: "b" }).text).toContain("güvenilir listede DEĞİL");
    expect(pairVerdict({ trusted: [], connected: 0, theirPeerId: "" }).text).toContain("karşı ticket yok");
  });
});

describe("parseArgs", () => {
  it("varsayılanlar ve verilen bayraklar", () => {
    const def = parseArgs([]);
    expect(def.rebuild).toBe(false);
    expect(def.out.endsWith(PAIR_DIR)).toBe(true);
    expect(def.apiKey).toBe("aethon-local-dev-key");
    const given = parseArgs(["--rebuild", "--dir", "D:\\X", "--ticket", "t.json", "--role", "tablet", "--json"]);
    expect(given).toMatchObject({ rebuild: true, dir: "D:\\X", ticketPath: "t.json", role: "tablet", json: true });
  });
});
