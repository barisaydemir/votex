/**
 * aethonSetup.test.js — kurulum rehberi + çoğalma ölçümünün saf kararları.
 *
 * Ölçülen iddialar:
 *  - işaret benzersizdir ve yayın gövdesi `payload`ı DİZGE taşır (AETHON 422 verir),
 *  - defterde işaret yalnız KONU + marker eşleşirse bulunur (bozuk kayıt atlanır),
 *  - `peers_notified=0` "çoğaldı" sayılmaz; hüküm karşı defterde aramaya bağlıdır,
 *  - eşleştirme planı trust + dial adresini doğru kurar, eksikte dial atmaz,
 *  - rehber iki makineyi de adım adım yazar (ölçüm ayrı bölüm).
 */
import { describe, expect, it } from "vitest";

import {
  AETHON_TEST_TOPIC,
  ledgerHasMarker,
  verifyVerdictText,
  makeMarker,
  markerBody,
  pairPlan,
  parseStatus,
  setupGuideText,
  setupSteps,
} from "./aethonSetup.mjs";

describe("makeMarker / markerBody", () => {
  it("işaret zaman + nonce taşır, iki çağrı farklıdır", () => {
    const a = makeMarker(1_800_000_000_000, () => 0.123456);
    const b = makeMarker(1_800_000_000_000, () => 0.9);
    expect(a.startsWith("votex-")).toBe(true);
    expect(a).not.toBe(b);
  });

  it("gövde konu `votex.linktest` ve payload DİZGE", () => {
    const body = markerBody("votex-x", { at: 1_800_000_000_000 });
    expect(body.topic).toBe(AETHON_TEST_TOPIC);
    expect(typeof body.payload).toBe("string");
    expect(JSON.parse(body.payload).marker).toBe("votex-x");
    expect(markerBody("")).toBe(null);
  });
});

describe("parseStatus", () => {
  it("peer/adres/defter alanlarını okur", () => {
    const out = parseStatus({ ok: true, peer_id: "12D3K", listen_addrs: ["/ip4/192.168.1.5/tcp/9000"], ledger_height: 4, trusted_peers: 1, node_name: "pc" });
    expect(out).toMatchObject({ ok: true, peerId: "12D3K", height: 4, trusted: 1, name: "pc" });
    expect(out.addrs).toHaveLength(1);
  });

  it("bozuk yanıtta alan UYDURMAZ", () => {
    const out = parseStatus(null);
    expect(out.peerId).toBe("");
    expect(out.height).toBe(null);
    expect(out.trusted).toBe(null);
  });
});

describe("ledgerHasMarker", () => {
  const rec = (marker, topic = AETHON_TEST_TOPIC) => ({ topic, payload: JSON.stringify({ marker }) });

  it("konu + marker eşleşirse bulur", () => {
    expect(ledgerHasMarker([rec("votex-a")], "votex-a")).toBe(true);
  });

  it("başka konu/başka marker/bozuk kayıt bulunmuş sayılmaz", () => {
    expect(ledgerHasMarker([rec("votex-a", "votex.live")], "votex-a")).toBe(false);
    expect(ledgerHasMarker([rec("votex-b")], "votex-a")).toBe(false);
    expect(ledgerHasMarker([{ topic: AETHON_TEST_TOPIC, payload: "{bozuk" }], "votex-a")).toBe(false);
    expect(ledgerHasMarker(null, "votex-a")).toBe(false);
    expect(ledgerHasMarker([rec("votex-a")], "")).toBe(false);
  });
});

describe("verifyVerdictText — 'çoğaldı' iddiası YOK", () => {
  it("bulundu metni karşı makineyi şart koşar, bağımsız 'çoğaldı' demez", () => {
    const text = verifyVerdictText({ found: true, marker: "votex-a" });
    expect(text).toContain("bu düğümün defterinde");
    expect(text).toContain("KARŞI makinede");
    expect(text).not.toContain("ÇOĞALDI");
  });

  it("bulunamadı/boş işaret ayrı hükümler", () => {
    expect(verifyVerdictText({ found: false, marker: "votex-a" })).toContain("KANITLANMADI");
    expect(verifyVerdictText({ found: true, marker: "" })).toContain("işaret boş");
  });
});

describe("pairPlan", () => {
  it("trust gövdesi + /p2p ekli dial adresi kurar", () => {
    const plan = pairPlan({
      remotePeerId: "12D3K",
      remoteAddrs: ["/ip4/192.168.1.9/tcp/9000"],
    });
    expect(plan.trustBody).toEqual({ peer_id: "12D3K" });
    expect(plan.dialAddr).toBe("/ip4/192.168.1.9/tcp/9000/p2p/12D3K");
  });

  it("adres yoksa dial ATILMAZ, güven yine kurulur", () => {
    const plan = pairPlan({ remotePeerId: "12D3K", remoteAddrs: [] });
    expect(plan.trustBody).toEqual({ peer_id: "12D3K" });
    expect(plan.dialAddr).toBe("");
  });

  it("peer yoksa plan kurulmaz ve sebep yazar", () => {
    const plan = pairPlan({});
    expect(plan.trustBody).toBe(null);
    expect(plan.note).toContain("peer_id");
  });
});

describe("setupSteps / setupGuideText", () => {
  it("PC ve tablet adımları ayrı; ölçüm bölümü çoğalma kanıtını söyler", () => {
    const steps = setupSteps({ lanIp: "192.168.1.23" });
    expect(steps.pc.join(" ")).toContain("npm run relay");
    expect(steps.tablet.join(" ")).toContain("192.168.1.23:1422");
    expect(steps.measure.join(" ")).toContain("--verify");
    const text = setupGuideText({ lanIp: "192.168.1.23" });
    expect(text).toContain("PC:");
    expect(text).toContain("TABLET:");
    expect(text).toContain("ÖLÇÜM");
  });
});
