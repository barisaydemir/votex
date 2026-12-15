/**
 * linkFreshness.test.js — taşıma-duyarlı tazelik.
 *
 * Sözleşmeler: link yoksa tazelik YAZILMAZ; kopuk/sessiz link bayattır; kapı
 * link sağlığından okunur (ikinci eşik yok); ölçülemeyen sessizlik 0 uydurmaz.
 */

import { describe, expect, it } from "vitest";

import { LINK_HEALTH_LEVELS, LINK_SILENT_MS } from "../../device/linkHealth.js";
import {
  LINK_FRESHNESS_LEVELS,
  linkFreshness,
  linkFreshnessText,
} from "../linkFreshness.js";

describe("taşıma-duyarlı tazelik", () => {
  it("link yoksa tazelik YAZILMAZ (davranış değişmez)", () => {
    const fresh = linkFreshness();
    expect(fresh.level).toBe(LINK_FRESHNESS_LEVELS.UNKNOWN);
    expect(fresh.stale).toBe(null);
    expect(linkFreshness({ link: {} }).stale).toBe(null);
    expect(linkFreshnessText(fresh)).toBe("");
  });

  it("bağlantı koptuysa BAYAT — sebep 'bağlantı koptu'", () => {
    const fresh = linkFreshness({ link: { level: LINK_HEALTH_LEVELS.OFFLINE } });
    expect(fresh.level).toBe(LINK_FRESHNESS_LEVELS.STALE);
    expect(fresh.stale).toBe(true);
    expect(fresh.reason).toBe("bağlantı koptu");
    expect(linkFreshnessText(fresh)).toBe("bayat: bağlantı koptu");
  });

  it("bağlı ama sessizse BAYAT — yaş saniyeyle yazılır", () => {
    const fresh = linkFreshness({
      link: { level: LINK_HEALTH_LEVELS.SILENT, silentMs: 5200, gateMs: LINK_SILENT_MS },
    });
    expect(fresh.stale).toBe(true);
    expect(fresh.reason).toBe("cihaz sessiz (5.2 sn)");
    expect(linkFreshnessText(fresh)).toContain("5.2 sn");
  });

  it("kapı link sağlığından okunur: altında taze, eşikte bayat", () => {
    const below = linkFreshness({
      link: { level: LINK_HEALTH_LEVELS.OK, silentMs: LINK_SILENT_MS - 1 },
    });
    expect(below.stale).toBe(false);
    expect(linkFreshnessText(below)).toBe("");
    const at = linkFreshness({
      link: { level: LINK_HEALTH_LEVELS.OK, silentMs: LINK_SILENT_MS },
    });
    expect(at.stale).toBe(true);
  });

  it("link'in kendi kapısı tabanı ezer (ikinci eşik yok)", () => {
    const late = linkFreshness({ link: { level: LINK_HEALTH_LEVELS.OK, silentMs: 1200, gateMs: 1000 } });
    expect(late.stale).toBe(true);
    expect(late.gateMs).toBe(1000);
    const ok = linkFreshness({ link: { level: LINK_HEALTH_LEVELS.OK, silentMs: 999, gateMs: 1000 } });
    expect(ok.stale).toBe(false);
  });

  it("bozuk/eksik kapı taban `LINK_SILENT_MS`e düşer (0 uydurulmaz)", () => {
    for (const gateMs of [0, -1, Number.NaN, "abc", null]) {
      const fresh = linkFreshness({
        link: { level: LINK_HEALTH_LEVELS.OK, silentMs: LINK_SILENT_MS, gateMs },
      });
      expect(fresh.gateMs).toBe(LINK_SILENT_MS);
      expect(fresh.stale).toBe(true);
    }
  });

  it("bağlı ilk an (henüz veri yok) TAZE — 'cihaz sessiz' denmez", () => {
    const fresh = linkFreshness({ link: { level: LINK_HEALTH_LEVELS.WAITING, silentMs: 0 } });
    expect(fresh.stale).toBe(false);
    expect(fresh.reason).toBe("");
    expect(linkFreshnessText(fresh)).toBe("");
  });

  it("metin yalnız bayatta doğar (taze/eksikte boş dize)", () => {
    expect(linkFreshnessText(linkFreshness({
      link: { level: LINK_HEALTH_LEVELS.OK, silentMs: 100 },
    }))).toBe("");
    expect(linkFreshnessText(null)).toBe("");
    expect(linkFreshnessText({ stale: true, reason: "" })).toBe("bayat: bağlantı");
  });
});
