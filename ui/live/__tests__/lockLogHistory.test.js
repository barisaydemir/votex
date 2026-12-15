/**
 * lockLogHistory.test.js — kilit günlüğünün kısa oturum geçmişi.
 *
 * Kilitlenenler:
 *  1. Sıralama/kırpma TEK kaynak (`lockLog.js`): en yeni ilk satır, en fazla
 *     `LOCK_LOG_CAPACITY` olay. Kapasite ÇAĞRIYA GÖRE DEĞİŞMEZ: parametre yok,
 *     testler gerçek kapasiteyle yazılır.
 *  2. Sınırlar: 0 kayıt (boş günlük), 1 kayıt, tam 5, 6. olay (en eski düşer),
 *     tekrar aynı olaylar (kapasite korunur).
 *  3. Depo DOM yuvasının KENDİSİ: panel ikinci bir dizi tutmaz; adaptör
 *     (`lockLogView.writeLockLog`) yalnız `textContent`e yazar.
 */
import { describe, expect, it } from "vitest";

import { LOCK_LOG_CAPACITY, pushLockLog } from "../lockLog.js";
import { writeLockLog } from "../lockLogView.js";

const lines = (text) => text.split("\n");

describe("pushLockLog — sıralama ve kapasite", () => {
  it("kapasite sabiti 5'tir; kural çağrıya göre değişmez (parametre yok)", () => {
    expect(LOCK_LOG_CAPACITY).toBe(5);
    // Üçüncü argüman kapasiteyi değiştirmez: tek sabit, tek kural.
    expect(pushLockLog("eski", "yeni", 1)).toBe("yeni\neski");
  });

  it("0 kayıt: boş günlüğe ilk olayı yazar; boş olay günlüğü TEMİZLER", () => {
    expect(pushLockLog("", "kilit düştü")).toBe("kilit düştü");
    expect(pushLockLog("kilit düştü", "")).toBe("");
    expect(pushLockLog("kilit düştü", "   ")).toBe("");
    expect(pushLockLog("kilit düştü", null)).toBe("");
  });

  it("1 kayıt: tek olaylı günlük büyür, en yeni başta kalır", () => {
    expect(lines(pushLockLog("e1", "e0"))).toEqual(["e0", "e1"]);
  });

  it("tam 5 kayıtta hepsi korunur (en yeni başta)", () => {
    const text = pushLockLog("e2\ne3\ne4\ne5", "e1");
    expect(lines(text)).toEqual(["e1", "e2", "e3", "e4", "e5"]);
  });

  it("6. olayda en eski düşer, en yeni başta kalır", () => {
    const text = pushLockLog("e2\ne3\ne4\ne5\ne6", "e1");
    expect(lines(text)).toEqual(["e1", "e2", "e3", "e4", "e5"]);
    expect(text).not.toContain("e6");
  });

  it("tekrar aynı olaylar çökmez, kapasiteyi aşmaz (her olay bir kayıttır)", () => {
    let text = "";
    for (let i = 0; i < 6; i += 1) text = pushLockLog(text, "kilit düştü");
    expect(lines(text)).toEqual(Array(LOCK_LOG_CAPACITY).fill("kilit düştü"));
  });

  it("olay içindeki satır sonu tek satıra katlanır (satır = olay)", () => {
    expect(pushLockLog("", "kilit düştü\n  x 7")).toBe("kilit düştü x 7");
  });

  it("günlükteki boş/bozuk satırlar sayılmaz, satırlar kırpılır", () => {
    expect(lines(pushLockLog("a\n\n b \n", "c"))).toEqual(["c", "a", "b"]);
  });
});

describe("writeLockLog — DOM yuvası tek depo", () => {
  it("yuvaya yazar, en yeni başta 5 olay tutar ve temizler", () => {
    const el = { textContent: "" };
    for (let i = 1; i <= 5; i += 1) writeLockLog(el, `olay ${i}`);
    expect(lines(el.textContent)).toEqual(["olay 5", "olay 4", "olay 3", "olay 2", "olay 1"]);
    writeLockLog(el, "olay 6");
    expect(lines(el.textContent)).toEqual(["olay 6", "olay 5", "olay 4", "olay 3", "olay 2"]);
    expect(writeLockLog(el, "")).toBe("");
    expect(el.textContent).toBe("");
  });

  it("tek olayda mevcut tek satırlık davranış korunur", () => {
    const el = { textContent: "" };
    expect(writeLockLog(el, "kilit düştü — 2 hücre")).toBe("kilit düştü — 2 hücre");
    expect(el.textContent).toBe("kilit düştü — 2 hücre");
  });

  it("yuva metni DEĞİŞMEDEN okunur-yazılır: ikinci dizi yok", () => {
    const el = { textContent: "" };
    writeLockLog(el, "olay 1");
    expect(el.textContent).toBe("olay 1");
    writeLockLog(el, "olay 2");
    // Depo yalnız yuvanın metni: iki olay, iki satır — başka alan yok.
    expect(Object.keys(el)).toEqual(["textContent"]);
    expect(el.textContent).toBe("olay 2\nolay 1");
  });

  it("yuva yoksa sessiz döner (çökmez)", () => {
    expect(writeLockLog(null, "olay")).toBe("");
    expect(writeLockLog(undefined, "olay")).toBe("");
  });
});
