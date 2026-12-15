/**
 * shaftTypeProbe.test.js — dikey yapı (kuyu) sınıfı ölçümünün koşucusu.
 *
 * Varsayılan pakette KOŞMAZ (kayıt klasörü gerekir). Ölçümü tazelemek için:
 *   VOTEX_SHAFT_TYPE_AUDIT=1 npx vitest run scripts/shaftTypeProbe.test.js
 * Raporu yazar: reports/canli-bina/dikey-yapi.md
 */

import { describe, expect, it } from "vitest";

import { runShaftTypeProbe } from "./shaftTypeProbe.mjs";

describe("shaft type probe", () => {
  it.skipIf(!process.env.VOTEX_SHAFT_TYPE_AUDIT)("gerçek kayıtlarda kuyu sınıfı ölçümü", () => {
    const limit = Number(process.env.VOTEX_BUILDING_ASSEMBLY_ROWS) || null;
    const result = runShaftTypeProbe({ limit });
    // Değişmezler: örneklem ve pozitif koşum boş değil. Karıştırılmış kontrol
    // karşılaştırması TESTE bağlanmaz — sonuç raporda yazılır (kapı ayrışmıyorsa
    // bu bir bulgudur, test kusuru değil).
    expect(result.records).toBeGreaterThan(0);
    expect(result.positiveRuns).toBeGreaterThan(0);
  }, 900_000);
});
