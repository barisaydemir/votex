import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * SÖZLEŞME: kilit kayma telafisi + "ne oldu?" günlüğü uçtan uca zincirde
 * kopmadan durur — HTML'de yuva, panelde çağrı (geçmiş + adım + tahmin),
 * saf modüllerde karar. Katmanlardan biri sessizce düşerse kilit yine
 * düşer ya da günlük her turda basar; davranış testleri `lockDrift.test.js`te.
 */
const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

describe("kilit kayma telafisi — panel zinciri", () => {
  it("panel kilide geçmişi, hücre boyunu ve tahmini geçirir", () => {
    const panel = read("ui/live/livePanel.js");
    expect(panel).toContain('from "./targetLock.js"');
    expect(panel).toContain("TARGET_LOCK_PREDICT_DEFAULT");
    expect(panel).toContain("stepM: lockStepM");
    expect(panel).toContain("predict: TARGET_LOCK_PREDICT_DEFAULT");
    // Geçmiş KABUL EDİLEN kilitlerle büyür; kilidin KENDİSİNDE taşınır —
    // ikinci bir dizi (targetLockHistory) yok.
    expect(panel).toContain("history: [...(previousLock?.history || []), badgeLock.position].slice(-3)");
    expect(panel).not.toContain("targetLockHistory");
  });

  it("günlük yuvası HTML'de ve panel yalnız DEĞİŞİMDE yazar", () => {
    const html = read("index.html");
    expect(html).toContain('id="live-lock-log"');
    // Çok satırlı geçmiş görünür kalsın (satır = olay).
    expect(html).toContain("white-space:pre-line");
    const panel = read("ui/live/livePanel.js");
    expect(panel).toContain('from "./lockLog.js"');
    expect(panel).toContain("const lockEvent = lockChangeText({");
    expect(panel).toContain("if (lockEvent) lockLogWrite(lockEvent);");
    // GEÇMİŞ TEK DEPO: panel kendi dizisini tutmaz, yazma DOM adaptöründen.
    expect(panel).toContain('from "./lockLogView.js"');
    expect(panel).toContain('writeLockLog($("live-lock-log"), text);');
    expect(panel).not.toContain("liveLockHistory");
    expect(panel).not.toContain("lockLogEvents");
  });

  it("günlük kuralı TEK: kapasite sabit, çağrıya göre değişen parametre yok", () => {
    const mod = read("ui/live/lockLog.js");
    expect(mod).toContain("slice(0, LOCK_LOG_CAPACITY - 1)");
    // Test-only kapasite parametresi geri sızmasın (ikinci kural = ikinci doğru).
    expect(mod).not.toContain("capacity = LOCK_LOG_CAPACITY");
  });

  it("günlük geçmişi sıfırlama/temizleme noktalarında boşaltılır", () => {
    const panel = read("ui/live/livePanel.js");
    // Yeni seçim + odağı bırakma + sahne temizleme + oturum kapanışı.
    const clears = panel.match(/lockLogWrite\(""\);/g) || [];
    expect(clears.length).toBeGreaterThanOrEqual(4);
  });

  it("günlük metni tahmini ölçüm gibi sunmaz; eşik kaynağını taşır", () => {
    const mod = read("ui/live/lockLog.js");
    expect(mod).toContain("kilit taşındı (tahmin)");
    expect(mod).toContain("belirsizlik");
    expect(mod).toContain("gösterim politikası");
    expect(mod).toContain("sameSizeBand");
  });

  it("ölçüm sondaya üretim zinciri bağlıdır (ikinci kural yok)", () => {
    const probe = read("scripts/liveLockDriftProbe.mjs");
    expect(probe).toContain("measureLedgerIdentity");
    expect(probe).toContain("collectPasses: true");
    expect(probe).toContain("lockTarget({");
    expect(probe).toContain("referenceLimits");
  });
});
