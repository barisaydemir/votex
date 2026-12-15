import { describe, expect, it } from "vitest";
import { analyseLinkSilence, silentSecondsOf } from "./linkSilenceLiveProbe.mjs";

const OK = (t, text = "Bağlı · 40 paket/sn · son veri 60 ms önce") => ({ t, level: "ok", text });
const SILENT = (t, text = "Bağlı ama 2.5 sn veri yok — cihaz sessiz") => ({ t, level: "silent", text });

describe("linkSilenceLiveProbe — uyarı metni", () => {
  it("sessizlik süresini metinden okur (nokta ve virgül)", () => {
    expect(silentSecondsOf("Bağlı ama 2.5 sn veri yok — cihaz sessiz")).toBe(2500);
    expect(silentSecondsOf("Bağlı ama 2,5 sn veri yok — cihaz sessiz")).toBe(2500);
    expect(silentSecondsOf("Bağlı ama 12.3 sn veri yok — cihaz sessiz")).toBe(12_300);
  });

  it("okunamayan metinde sayı uydurmaz", () => {
    expect(silentSecondsOf("Bağlı · 40 paket/sn")).toBe(null);
    expect(silentSecondsOf("")).toBe(null);
    expect(silentSecondsOf(null)).toBe(null);
  });
});

describe("linkSilenceLiveProbe — sessizlik çevrimi", () => {
  const cycle = [
    OK(1000),
    OK(1200),
    SILENT(3500),
    { t: 4100, level: "ok", text: "Bağlı · 0 paket/sn · son veri 0 ms önce" },
  ];

  it("2,5 sn'de düşen ve veri dönünce kalkan çevrimi çözer", () => {
    const out = analyseLinkSilence(cycle, { gateMs: 2500 });
    expect(out.ok).toBe(true);
    expect(out.silentMs).toBe(2500);
    // Eşik aşımı ile uyarının basılması arasındaki fark (burada 0: metin 2.5 diyor).
    expect(out.displayDelayMs).toBe(0);
    expect(out.lastDataAt).toBe(1000);
    expect(out.silentAt).toBe(3500);
    expect(out.recoveredAt).toBe(4100);
    expect(out.silentDurationMs).toBe(600);
    expect(out.recoveryMs).toBe(3100);
    expect(out.silentText).toContain("cihaz sessiz");
  });

  it("geç basılan uyarıyı gecikme olarak yazar", () => {
    const out = analyseLinkSilence([OK(0), SILENT(3600, "Bağlı ama 3.4 sn veri yok — cihaz sessiz"), OK(4200)]);
    expect(out.ok).toBe(true);
    expect(out.displayDelayMs).toBe(900);
  });

  it("uyarı yoksa / süre okunamazsa / veri dönmezse hüküm vermez", () => {
    expect(analyseLinkSilence([OK(0), OK(100)]).reason).toContain("sessizlik uyarısı görülmedi");
    expect(analyseLinkSilence([OK(0), SILENT(3000, "Bağlı ama veri yok"), OK(4000)]).reason)
      .toContain("sessizlik süresi okunamadı");
    expect(analyseLinkSilence([OK(0), SILENT(3000)]).reason).toContain("veri dönüşü görülmedi");
  });

  it("uyarıdan sonra kopma olursa 'veri dönmeden koptu' der", () => {
    const out = analyseLinkSilence([OK(0), SILENT(3000), { t: 5000, level: "offline", text: "Bağlı değil" }]);
    expect(out.ok).toBe(false);
    expect(out.reason).toContain("bağlantı koptu");
    expect(out.silentMs).toBe(2500);
  });

  it("uyarıdan ÖNCE canlı örnek yoksa çevrim sayılmaz", () => {
    expect(analyseLinkSilence([SILENT(3000), OK(4000)]).reason).toContain("canlı (ok) örnek yok");
    expect(analyseLinkSilence([]).reason).toContain("boş");
    // `Number(null) === 0` tuzağı: damgasız örnek çevrime girmez.
    expect(analyseLinkSilence([{ t: null, level: "ok", text: "x" }]).reason).toContain("boş");
  });
});
