/**
 * offlineConsensusWiring.test.js — çevrimdışı doğrulama CANLI yola bağlanmaz.
 *
 * CPU bütçesi çelişkisi bu ayrımla çözülür: canlı `hybridEngine` üretimdeki
 * `crossValidate`yi kendi turunda koşar; `offlineConsensus` yalnız çevrimdışı
 * koşum/probe tarafından çağrılır. Modül `crossValidation` üretimini yeniden
 * kullanır (ikinci bir uzlaşma formülü yok).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

const moduleSource = read("../offlineConsensus.js");
const engineSource = read("../hybridEngine.js");

describe("çevrimdışı konsensüs bağlantısı", () => {
  it("üretim crossValidate + findConsensusDetections tekrar kullanılır", () => {
    expect(moduleSource).toContain('from "./crossValidation.js"');
    expect(moduleSource).toContain("crossValidate({");
    expect(moduleSource).toContain("findConsensusDetections(");
  });

  it("canlı motor çevrimdışı doğrulamayı import ETMEZ", () => {
    expect(engineSource).toContain("crossValidate({");
    expect(engineSource).not.toContain("offlineConsensus");
  });

  it("çift sınırı ve CPU bütçesi çevrimdışı modülde tanımlı", () => {
    expect(moduleSource).toContain("OFFLINE_CONSENSUS_MAX_PAIRS");
    expect(moduleSource).toContain("OFFLINE_CONSENSUS_BUDGET_MS");
    expect(moduleSource).toContain("overBudget");
  });
});
