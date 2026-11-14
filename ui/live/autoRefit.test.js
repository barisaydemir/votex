import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  AUTO_REFIT,
  autoRefitText,
  autoRefitWaitText,
  contentSignature,
  shouldAutoRefit,
} from "./autoRefit.js";
import {
  normaliseLiveAutoRefit,
  readUiMemory,
  rememberLiveAutoRefit,
} from "../app/uiMemory.js";

const base = {
  enabled: true,
  hasContent: true,
  signature: "1234x1500/90",
  lastSignature: "",
  focusLocked: false,
  idleMs: Number.POSITIVE_INFINITY,
  sinceLastMs: Number.POSITIVE_INFINITY,
};

describe("shouldAutoRefit — karar sırası", () => {
  it("varsayılan: açık + içerik var → kurar", () => {
    expect(shouldAutoRefit(base)).toEqual({ refit: true, reason: "ok", trigger: "content" });
  });

  it("operatör kamerayı oynatıp durduysa VERİ DEĞİŞMESE DE bir kez kurar", () => {
    // İmza aynı ve tur zaten kadrajlamış olsa bile: bozulan şey veri değil, kamera.
    const decision = shouldAutoRefit({
      ...base,
      lastSignature: base.signature,
      reframed: true,
      gestureReturn: true,
    });
    expect(decision).toEqual({ refit: true, reason: "ok", trigger: "gesture" });
  });

  it("operatör hareketi sürerken (idle < eşik) geri kurmaz", () => {
    expect(
      shouldAutoRefit({ ...base, gestureReturn: true, idleMs: AUTO_REFIT.idleMs - 1 }).reason
    ).toBe("gesture");
  });

  it("operatör yolu da en az aralık ve odak kilidi kurallarına uyar", () => {
    expect(
      shouldAutoRefit({ ...base, gestureReturn: true, sinceLastMs: 0 }).reason
    ).toBe("throttled");
    expect(
      shouldAutoRefit({ ...base, gestureReturn: true, focusLocked: true }).reason
    ).toBe("focus-locked");
  });

  it("anahtar kapalıysa içerik olsa da kurmaz", () => {
    expect(shouldAutoRefit({ ...base, enabled: false }).reason).toBe("off");
  });

  it("boş sahne / imzasız çerçeve kadraj kurmaz", () => {
    expect(shouldAutoRefit({ ...base, hasContent: false }).reason).toBe("empty");
    expect(shouldAutoRefit({ ...base, signature: "" }).reason).toBe("empty");
  });

  it("radar odağı kilitliyken kamera çekilmez", () => {
    expect(shouldAutoRefit({ ...base, focusLocked: true }).reason).toBe("focus-locked");
  });

  it("aynı içerik imzası ikinci kez kadrajlanmaz", () => {
    expect(
      shouldAutoRefit({ ...base, lastSignature: base.signature }).reason
    ).toBe("unchanged");
  });

  it("tur zaten yumuşak kadraj kurduysa üstüne anında kadraj kurulmaz", () => {
    // Uçuş kesilmez ve `live-frame-note`in ÖLÇÜLEN doluluğu (`dikey %N`) silinmez.
    expect(shouldAutoRefit({ ...base, reframed: true }).reason).toBe("framed");
    expect(shouldAutoRefit({ ...base, reframed: false })).toEqual({
      refit: true,
      reason: "ok",
      trigger: "content",
    });
  });

  it("operatörün hareketi bitmeden (idle < eşik) beklemez → kurmaz", () => {
    expect(shouldAutoRefit({ ...base, idleMs: AUTO_REFIT.idleMs - 1 }).reason).toBe("gesture");
    expect(shouldAutoRefit({ ...base, idleMs: AUTO_REFIT.idleMs })).toEqual({
      refit: true,
      reason: "ok",
      trigger: "content",
    });
  });

  it("iki otomatik kadraj arası en az süre korunur", () => {
    expect(
      shouldAutoRefit({ ...base, sinceLastMs: AUTO_REFIT.minIntervalMs - 1 }).reason
    ).toBe("throttled");
  });

  it("eşikler dışarıdan verilebilir (test/ölçüm), sabit değişmez", () => {
    expect(
      shouldAutoRefit({ ...base, idleMs: 500, idleLimitMs: 400, minIntervalMs: 100 }).refit
    ).toBe(true);
    expect(AUTO_REFIT.idleMs).toBe(2500);
    expect(AUTO_REFIT.minIntervalMs).toBe(1500);
  });
});

describe("panel satırı (tetiklendiği GÖRÜNÜR)", () => {
  it("tetiklenince sebep + ÖLÇÜLEN doluluk yazılır", () => {
    expect(autoRefitText({ trigger: "gesture", percent: 42 })).toBe(
      "🎯 otomatik kadraj · kamera durdu · dikey %42"
    );
    expect(autoRefitText({ trigger: "content", percent: 45 })).toBe(
      "🎯 otomatik kadraj · yeni ölçüm · dikey %45"
    );
  });

  it("doluluk ölçülemediyse yüzde UYDURULMAZ", () => {
    expect(autoRefitText({ trigger: "gesture", percent: null })).toBe(
      "🎯 otomatik kadraj · kamera durdu"
    );
    expect(autoRefitText({ trigger: "gesture", percent: 0 })).not.toContain("%0");
  });

  it("bekleme satırı süreyi saniye olarak yazar", () => {
    expect(autoRefitWaitText()).toBe(
      "🎯 otomatik: kamera hareket etti — 2,5 s sonra kadraj kurulacak"
    );
    expect(autoRefitWaitText(4000)).toContain("4,0 s sonra");
  });
});

describe("contentSignature", () => {
  it("çerçeve ölçüsü + nokta sayısını santimetre duyarlılığında imzalar", () => {
    expect(contentSignature({ widthM: 12.345, lengthM: 15 }, 90)).toBe("1235x1500/90");
    expect(contentSignature({ widthM: 12.345, lengthM: 15 }, 90)).toBe(
      contentSignature({ widthM: 12.345, lengthM: 15 }, 90)
    );
  });

  it("geçersiz çerçeve boş imza döndürür (kadraj kurulmaz)", () => {
    expect(contentSignature(null, 10)).toBe("");
    expect(contentSignature({ widthM: 0, lengthM: 5 }, 10)).toBe("");
    expect(contentSignature({ widthM: 5 }, 10)).toBe("");
  });

  it("nokta sayısı da imzaya girer (aynı çerçeve, yeni nokta = yeni imza)", () => {
    expect(contentSignature({ widthM: 10, lengthM: 10 }, 10)).not.toBe(
      contentSignature({ widthM: 10, lengthM: 10 }, 11)
    );
  });
});

describe("tercih kaydı (`liveAutoRefit`)", () => {
  function fakeStorage(initial = {}) {
    let box = { ...initial };
    return {
      getItem: (key) => (key in box ? box[key] : null),
      setItem: (key, value) => {
        box[key] = String(value);
      },
      dump: () => box,
    };
  }

  it("kayıt yok/bozuk → AÇIK kalır (yalnız gerçek false kapatır)", () => {
    expect(normaliseLiveAutoRefit(undefined)).toBe(true);
    expect(normaliseLiveAutoRefit("false")).toBe(true);
    expect(normaliseLiveAutoRefit(0)).toBe(true);
    expect(normaliseLiveAutoRefit(false)).toBe(false);
  });

  it("kapatma ve açma yazılır, okunan kayıt aynı kararı verir", () => {
    const storage = fakeStorage();
    rememberLiveAutoRefit(false, storage);
    expect(readUiMemory(storage).liveAutoRefit).toBe(false);
    rememberLiveAutoRefit(true, storage);
    expect(readUiMemory(storage).liveAutoRefit).toBe(true);
  });
});

describe("panel sözleşmesi (index.html)", () => {
  const html = readFileSync(path.join(process.cwd(), "index.html"), "utf8");

  it("🎯 otomatik anahtarı kadraj düğmesinin yanında ve varsayılan AÇIK", () => {
    const refit = html.indexOf('id="btn-live-refit"');
    const auto = html.indexOf('id="live-auto-refit"');
    expect(refit).toBeGreaterThan(0);
    expect(auto).toBeGreaterThan(refit);
    const tag = html.slice(auto - 160, auto + 120);
    expect(tag).toContain('type="checkbox"');
    expect(tag).toContain("checked");
  });

  it("otomatik kadraj satırı panelde var ve başlangıçta gizli", () => {
    const note = html.indexOf('id="live-refit-note"');
    expect(note).toBeGreaterThan(html.indexOf('id="live-auto-refit"'));
    expect(html.slice(note - 60, note + 120)).toContain("hidden");
  });
});
