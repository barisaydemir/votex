/**
 * relayCommand.test.js — TABLET → MASAÜSTÜ komut yolu.
 *
 * Ölçülen iddialar:
 *  - Komut yalnız sabit eylem listesinden gider; bilinmeyen eylem AĞA ÇIKMAZ.
 *  - Gönderim hatası sessiz kalmaz, sebebi metne yazılır.
 *  - Yoklayıcı kuyruğu okur, bilinmeyen satırı atlar, köprü yoksa durumu yazar.
 */
import { describe, expect, it, vi } from "vitest";
import {
  RELAY_COMMAND_ACTIONS,
  RELAY_COMMAND_LABELS,
  createRelayCommandPoller,
  relayCommandBase,
  relayCommandNoteText,
  relayCommandsUrl,
  sendRelayCommand,
} from "../relayCommand.js";

const okRes = (json = { ok: true }) => ({ ok: true, status: 200, json: async () => json });

describe("adresler ve etiketler", () => {
  it("tablet köprü tabanını sayfanın ana makinesinden türetir", () => {
    expect(relayCommandBase({ hostname: "192.168.1.23" })).toBe("http://192.168.1.23:1422");
    expect(relayCommandBase({})).toBe("");
  });

  it("masaüstü kuyruğu geri döngüde okunur", () => {
    expect(relayCommandsUrl()).toBe("http://127.0.0.1:1422/commands");
  });

  it("eylem listesi sabittir (kayıt başlat/durdur)", () => {
    expect(RELAY_COMMAND_ACTIONS).toEqual(["record.start", "record.stop"]);
    expect(RELAY_COMMAND_LABELS["record.start"]).toBe("kaydı başlat");
  });
});

describe("sendRelayCommand", () => {
  it("eylemi JSON olarak köprüye bırakır", async () => {
    const fetchImpl = vi.fn(async () => okRes());
    const result = await sendRelayCommand("record.start", { baseUrl: "http://pc:1422", fetchImpl });
    expect(result.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("http://pc:1422/command");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ action: "record.start" });
  });

  it("bilinmeyen eylemi göndermez", async () => {
    const fetchImpl = vi.fn(async () => okRes());
    const result = await sendRelayCommand("dosya.sil", { baseUrl: "http://pc:1422", fetchImpl });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("bilinmeyen komut");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("HTTP hatasında sunucunun sebebini taşır", async () => {
    const result = await sendRelayCommand("record.stop", {
      baseUrl: "http://pc:1422",
      fetchImpl: async () => ({ ok: false, status: 422, json: async () => ({ reason: "bilinmeyen komut: x" }) }),
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("bilinmeyen komut: x");
  });

  it("köprü kapalıyken fırlatmaz, sebebi döndürür", async () => {
    const result = await sendRelayCommand("record.start", {
      baseUrl: "http://pc:1422",
      fetchImpl: async () => { throw new Error("ECONNREFUSED"); },
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("ECONNREFUSED");
  });

  it("adres yoksa istek atmaz", async () => {
    const fetchImpl = vi.fn();
    const result = await sendRelayCommand("record.start", { baseUrl: "", fetchImpl });
    expect(result.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("relayCommandNoteText", () => {
  it("başarıda 'başladı' DEMEZ, isteğin gönderildiğini söyler", () => {
    const text = relayCommandNoteText({ action: "record.start", ok: true });
    expect(text).toContain("gönderildi");
    expect(text).toContain("masaüstünde");
    expect(text).not.toContain("kayıt başladı");
  });

  it("hatada sebebi yazar, sebep yoksa köprüyü işaret eder", () => {
    expect(relayCommandNoteText({ action: "record.stop", ok: false, reason: "HTTP 403" })).toContain("HTTP 403");
    expect(relayCommandNoteText({ action: "record.stop", ok: false })).toContain("köprü yok");
  });
});

describe("createRelayCommandPoller", () => {
  it("kuyruğu okur ve geçerli eylemleri çağırana verir", async () => {
    const handled = [];
    const poller = createRelayCommandPoller({
      url: "http://127.0.0.1:1422/commands",
      fetchImpl: async () => okRes({ commands: [{ action: "record.start" }, { action: "x" }, { action: "record.stop" }] }),
      onCommand: (action) => handled.push(action),
    });
    expect(await poller.poll()).toBe(2);
    expect(handled).toEqual(["record.start", "record.stop"]);
    expect(poller.state.handled).toBe(2);
  });

  it("köprü yoksa durumu yazar ve eylem çağırmaz", async () => {
    const onCommand = vi.fn();
    const poller = createRelayCommandPoller({
      url: "http://127.0.0.1:1422/commands",
      fetchImpl: async () => { throw new Error("ECONNREFUSED"); },
      onCommand,
    });
    expect(await poller.poll()).toBe(0);
    expect(onCommand).not.toHaveBeenCalled();
    expect(poller.state.error).toContain("ECONNREFUSED");
  });

  it("start/stop zamanlayıcı kurar ve temizler", () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(async () => okRes({ commands: [] }));
    const poller = createRelayCommandPoller({ url: "http://127.0.0.1:1422/commands", fetchImpl, intervalMs: 500 });
    poller.start();
    vi.advanceTimersByTime(1600);
    poller.stop();
    const calls = fetchImpl.mock.calls.length;
    expect(calls).toBeGreaterThanOrEqual(3);
    vi.advanceTimersByTime(2000);
    expect(fetchImpl.mock.calls.length).toBe(calls);
    vi.useRealTimers();
  });
});
