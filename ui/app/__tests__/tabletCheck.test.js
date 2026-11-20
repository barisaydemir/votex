/**
 * tabletCheck.test.js — SİSTEM → "Tablet bağlantısı" hükmü ve düğmesi.
 *
 * Kilitlenen kararlar:
 *  - Hüküm ÖLÇÜLEN alanlardan gelir: portlar `true` değilse hazır değil.
 *  - `unknown` (netsh okunamadı) "yok" SAYILMAZ ve hazır hükmünü düşürmez;
 *    `missing` düşürür (`scripts/lanPublish.mjs` ile aynı kural).
 *  - Tarayıcıda (tablet) düğme "masaüstü uygulaması gerekir" der, ölçüm yapmaz.
 *  - Ikinci bağlama reddedilir; düğüm yoksa sessizce geçer.
 */

import { describe, expect, it, vi } from "vitest";

import {
  TABLET_CHECK_BROWSER_NOTE,
  TABLET_CHECK_BUTTON_ID,
  TABLET_CHECK_NOTE_ID,
  TABLET_FIREWALL_HINT,
  TABLET_PAIRING_DEVICES_ID,
  TABLET_PAIRING_NOTE_ID,
  TABLET_PAIRING_PIN_ID,
  TABLET_PAIRING_REFRESH_BUTTON_ID,
  TABLET_PAIRING_REFRESH_URL,
  TABLET_PAIRING_REVOKE_URL,
  bindTabletCheck,
  renderTabletPairingDevices,
  tabletCheckLines,
  tabletCheckShortNote,
  tabletCheckText,
} from "../tabletCheck.js";

function report(overrides = {}) {
  return {
    lanIp: "192.168.1.4",
    pagePort: 1421,
    relayPort: 1422,
    pageListening: true,
    relayListening: true,
    tabletUrl: "http://192.168.1.4:1421/",
    firewall: "present",
    firewallRule: "Votex tablet",
    ...overrides,
  };
}

function fakeNode() {
  const listeners = {};
  return {
    dataset: {},
    textContent: "",
    innerHTML: "",
    disabled: false,
    addEventListener(type, fn) {
      (listeners[type] ||= []).push(fn);
    },
    async click() {
      for (const fn of listeners.click || []) await fn();
    },
    async emit(type, event) {
      for (const fn of listeners[type] || []) await fn(event);
    },
  };
}

function fakeRoot(nodes) {
  return { getElementById: (id) => nodes[id] || null };
}

describe("tabletCheckLines — hüküm ölçülen alanlardan gelir", () => {
  it("üç kontrol de iyiyse hazırdır ve adresi basar", () => {
    const { ready, lines, url } = tabletCheckLines(report());
    expect(ready).toBe(true);
    expect(url).toBe("http://192.168.1.4:1421/");
    expect(lines[0]).toContain("LAN IP: 192.168.1.4");
    expect(lines.join(" ")).toContain("Sayfa servisi 1421 dinliyor");
    expect(lines.join(" ")).toContain("Köprü 1422 dinliyor");
    expect(lines.join(" ")).toContain("Güvenlik duvarı kuralı var");
    expect(lines.join(" ")).toContain("📱 Tabletin adres çubuğuna: http://192.168.1.4:1421/");
  });

  it("sayfa kapalıysa hazır değildir (sessiz 'hazır' yok)", () => {
    const { ready, lines } = tabletCheckLines(report({ pageListening: false }));
    expect(ready).toBe(false);
    expect(lines.join(" ")).toContain("DİNLENMİYOR");
  });

  it("köprü kapalıysa hazır değildir ve sonucu söyler", () => {
    const { ready, lines } = tabletCheckLines(report({ relayListening: false }));
    expect(ready).toBe(false);
    expect(lines.join(" ")).toContain("Köprü 1422 DİNLENMİYOR");
  });

  it("kural YOKSA hazır değildir ve ekleme yolunu söyler", () => {
    const { ready, lines } = tabletCheckLines(report({ firewall: "missing" }));
    expect(ready).toBe(false);
    expect(lines.join(" ")).toContain(TABLET_FIREWALL_HINT);
  });

  it("kural ÖLÇÜLEMEDİYSE uyarı yazar ama 'yok' demez, hükmü düşürmez", () => {
    const { ready, lines } = tabletCheckLines(report({ firewall: "unknown" }));
    expect(ready).toBe(true);
    expect(lines.join(" ")).toContain("ÖLÇÜLEMEDİ");
    expect(lines.join(" ")).not.toContain(TABLET_FIREWALL_HINT);
  });

  it("LAN IP yoksa hazır değildir ve adres satırı basılmaz", () => {
    const { ready, lines, url } = tabletCheckLines(
      report({ lanIp: null, tabletUrl: null }),
    );
    expect(ready).toBe(false);
    expect(url).toBe("");
    expect(lines.join(" ")).toContain("LAN IP okunamadı");
    expect(lines.join(" ")).not.toContain("Tabletin adres çubuğuna");
  });

  it("bozuk/eksik rapor uydurma 'hazır' üretmez", () => {
    expect(tabletCheckLines(null).ready).toBe(false);
    expect(tabletCheckLines({}).ready).toBe(false);
  });
});

describe("tabletCheckText / tabletCheckShortNote", () => {
  it("tam metin hükmü son satırda yazar", () => {
    const text = tabletCheckText(report());
    expect(text.split("\n").at(-1)).toContain("HAZIR");
    expect(tabletCheckText(report({ pageListening: false })).split("\n").at(-1)).toContain(
      "HAZIR DEĞİL",
    );
  });

  it("kısa not eksik OLANLARI adıyla yazar", () => {
    expect(tabletCheckShortNote(report())).toBe("📶 Tablet hazır · http://192.168.1.4:1421/");
    const note = tabletCheckShortNote(
      report({ relayListening: false, firewall: "missing" }),
    );
    expect(note).toContain("köprü 1422 kapalı");
    expect(note).toContain("duvar kuralı yok");
    expect(tabletCheckShortNote(report({ firewall: "unknown" }))).toContain("ölçülemedi");
  });
});

describe("eşleşmiş tabletler — liste, iptal, PIN yenileme", () => {
  const noLan = () => report({ lanIp: null, tabletUrl: null });

  it("ekran bağlanınca PIN'i kendiliğinden gösterir", async () => {
    const pin = fakeNode();
    const note = fakeNode();
    const devices = fakeNode();
    const root = fakeRoot({
      [TABLET_CHECK_BUTTON_ID]: fakeNode(),
      [TABLET_CHECK_NOTE_ID]: fakeNode(),
      [TABLET_PAIRING_PIN_ID]: pin,
      [TABLET_PAIRING_NOTE_ID]: note,
      [TABLET_PAIRING_DEVICES_ID]: devices,
    });
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, pin: "123456", paired: 0, devices: [] }),
    }));
    bindTabletCheck({ root, getReport: async () => noLan(), isDesktop: () => true, notify: () => {}, fetchImpl });
    await vi.waitFor(() => expect(pin.textContent).toBe("PIN: 123456"));
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(note.textContent).toContain("yalnız PIN: 123456");
  });

  it("listeyi etiket + iptal kimliğiyle basar; token sızdırmaz", () => {
    const devices = fakeNode();
    const root = fakeRoot({ [TABLET_PAIRING_DEVICES_ID]: devices });
    renderTabletPairingDevices(root, [
      { id: "dev-1-abc", label: "Tablet 1", createdAt: 1_700_000_000_000 },
      { id: "dev-2-def", label: "Tablet 2", createdAt: 0 },
    ]);
    expect(devices.innerHTML).toContain("Tablet 1");
    expect(devices.innerHTML).toContain("Tablet 2");
    expect(devices.innerHTML).toContain('data-pairing-revoke="dev-1-abc"');
    expect(devices.innerHTML).toContain('data-pairing-revoke="dev-2-def"');
    expect(devices.innerHTML).not.toMatch(/token/i);
  });

  it("PIN yenile düğmesi loopback yenileme ucunu çağırır ve cihazları korur", async () => {
    const refresh = fakeNode();
    const pin = fakeNode();
    const note = fakeNode();
    const devices = fakeNode();
    const root = fakeRoot({
      [TABLET_CHECK_BUTTON_ID]: fakeNode(),
      [TABLET_CHECK_NOTE_ID]: fakeNode(),
      [TABLET_PAIRING_REFRESH_BUTTON_ID]: refresh,
      [TABLET_PAIRING_PIN_ID]: pin,
      [TABLET_PAIRING_NOTE_ID]: note,
      [TABLET_PAIRING_DEVICES_ID]: devices,
    });
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        pin: "654321",
        paired: 1,
        devices: [{ id: "dev-1-abc", label: "Tablet 1", createdAt: 0 }],
      }),
    }));
    bindTabletCheck({ root, getReport: async () => noLan(), isDesktop: () => true, notify: () => {}, fetchImpl });
    await refresh.click();
    expect(fetchImpl).toHaveBeenCalledWith(TABLET_PAIRING_REFRESH_URL, expect.objectContaining({ method: "POST" }));
    expect(pin.textContent).toBe("PIN: 654321");
    expect(devices.innerHTML).toContain("Tablet 1");
    expect(note.textContent).toContain("eşleşmiş cihazlar çalışmaya devam ediyor");
    expect(refresh.disabled).toBe(false);
  });

  it("İptal düğmesi yalnız o cihazın kimliğini gönderir", async () => {
    const devices = fakeNode();
    const note = fakeNode();
    const root = fakeRoot({
      [TABLET_CHECK_BUTTON_ID]: fakeNode(),
      [TABLET_CHECK_NOTE_ID]: fakeNode(),
      [TABLET_PAIRING_NOTE_ID]: note,
      [TABLET_PAIRING_DEVICES_ID]: devices,
    });
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        pin: "123456",
        paired: 0,
        devices: [],
        revoked: "dev-1-abc",
      }),
    }));
    bindTabletCheck({ root, getReport: async () => noLan(), isDesktop: () => true, notify: () => {}, fetchImpl });
    const revoke = { dataset: { pairingRevoke: "dev-1-abc" }, disabled: false };
    await devices.emit("click", { target: { closest: () => revoke } });
    expect(fetchImpl).toHaveBeenCalledWith(
      TABLET_PAIRING_REVOKE_URL,
      expect.objectContaining({ method: "POST", body: JSON.stringify({ id: "dev-1-abc" }) }),
    );
    expect(note.textContent).toContain("Cihaz iptal edildi");
    expect(devices.innerHTML).toContain("Eşleşmiş cihaz yok");
  });
});

describe("bindTabletCheck — düğme", () => {
  it("masaüstünde ölçümü basar ve durum çubuğuna yazar", async () => {
    const button = fakeNode();
    const note = fakeNode();
    const root = fakeRoot({ [TABLET_CHECK_BUTTON_ID]: button, [TABLET_CHECK_NOTE_ID]: note });
    const notify = vi.fn();
    const getReport = vi.fn(async () => report());
    expect(bindTabletCheck({ root, getReport, isDesktop: () => true, notify })).toBe(true);
    await button.click();
    expect(getReport).toHaveBeenCalledTimes(1);
    expect(note.textContent).toContain("HAZIR");
    expect(note.dataset.ready).toBe("1");
    expect(notify).toHaveBeenCalledWith("📶 Tablet hazır · http://192.168.1.4:1421/");
    expect(button.disabled).toBe(false);
  });

  it("tarayıcıda (tablet) ölçüm YAPMAZ, masaüstü uygulamasını söyler", async () => {
    const button = fakeNode();
    const note = fakeNode();
    const root = fakeRoot({ [TABLET_CHECK_BUTTON_ID]: button, [TABLET_CHECK_NOTE_ID]: note });
    const getReport = vi.fn(async () => report());
    bindTabletCheck({ root, getReport, isDesktop: () => false, notify: () => {} });
    expect(note.textContent).toBe(TABLET_CHECK_BROWSER_NOTE);
    await button.click();
    expect(getReport).not.toHaveBeenCalled();
    expect(note.textContent).toBe(TABLET_CHECK_BROWSER_NOTE);
  });

  it("ölçüm patlarsa 'hazır' yazmaz, sebebi yazar", async () => {
    const button = fakeNode();
    const note = fakeNode();
    const root = fakeRoot({ [TABLET_CHECK_BUTTON_ID]: button, [TABLET_CHECK_NOTE_ID]: note });
    bindTabletCheck({
      root,
      getReport: async () => {
        throw new Error("köprü yok");
      },
      isDesktop: () => true,
      notify: () => {},
    });
    await button.click();
    expect(note.textContent).toContain("Denetim yapılamadı");
    expect(note.textContent).toContain("köprü yok");
    expect(note.dataset.ready).toBe("0");
  });

  it("ikinci bağlama reddedilir; düğüm yoksa sessizce geçer", () => {
    const button = fakeNode();
    const note = fakeNode();
    const root = fakeRoot({ [TABLET_CHECK_BUTTON_ID]: button, [TABLET_CHECK_NOTE_ID]: note });
    const options = { root, getReport: async () => report(), isDesktop: () => true, notify: () => {} };
    expect(bindTabletCheck(options)).toBe(true);
    expect(bindTabletCheck(options)).toBe(false);
    expect(bindTabletCheck({ root: fakeRoot({}), getReport: null })).toBe(false);
  });
});
