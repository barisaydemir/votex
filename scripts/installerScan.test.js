/**
 * installerScan.test.js — arşiv taramasının kararları.
 *
 * Taramanın kendisi (yüzlerce MB setup, gerçek kurulum) burada koşmaz; burada
 * "hangi sürüme hangi hükmü verebiliriz" kuralı kilitlenir. Kritik olan iki
 * şey: (1) duman kapıları olmayan paket ASLA "kuruldu" sayılmaz — çünkü
 * çalıştırılmadı; (2) statik kanıt ve belgelenmiş kırıklık, uydurma hükme
 * dönüşmez.
 */
import { describe, expect, it } from "vitest";

import {
  DOCUMENTED_BREAKAGE,
  GATED_FROM,
  classifyPackage,
  compareVersions,
  documentedBreakage,
  isGated,
  parseInstallerName,
  reportMarkdown,
  scanSummary,
  versionGaps,
} from "./installerScan.mjs";

const entry = (version, product = "artemis") => ({
  product,
  label: product === "artemis" ? "VotexArtemis" : "Votex",
  version,
  sizeMB: 62.5,
  name: `VotexArtemis_${version}_Kurulum.exe`,
});

describe("installerScan — paket adı ve sürüm", () => {
  it("iki ürünün paket adını ayırır", () => {
    expect(parseInstallerName("Votex_0.4.331_Kurulum.exe")).toMatchObject({
      product: "votex",
      version: "0.4.331",
    });
    expect(parseInstallerName("VotexArtemis_0.4.333_Kurulum.exe")).toMatchObject({
      product: "artemis",
      version: "0.4.333",
    });
    expect(parseInstallerName("Votex_0.4.331_Kurulum.exe.zip")).toBeNull();
    expect(parseInstallerName("OKU.txt")).toBeNull();
  });

  it("sürümleri sayısal karşılaştırır", () => {
    expect(compareVersions("0.4.9", "0.4.10")).toBeLessThan(0);
    expect(compareVersions("0.4.335", "0.4.335")).toBe(0);
    expect(compareVersions("0.5.0", "0.4.999")).toBeGreaterThan(0);
  });

  it("duman kapısı eşiği tek kaynaktan gelir", () => {
    expect(GATED_FROM).toBe("0.4.335");
    expect(isGated("0.4.334")).toBe(false);
    expect(isGated("0.4.335")).toBe(true);
    expect(isGated("0.4.400")).toBe(true);
  });

  it("arşiv boşluklarını aynı minor içinde bulur", () => {
    expect(versionGaps(["0.4.305", "0.4.310", "0.4.311"])).toEqual([
      "0.4.306",
      "0.4.307",
      "0.4.308",
      "0.4.309",
    ]);
    expect(versionGaps(["0.4.1", "0.5.1"])).toEqual([]);
  });
});

describe("installerScan — hüküm (kanıt seviyesi)", () => {
  it("ölçülen paket 'kuruldu' der, sebep uydurmaz", () => {
    const ok = classifyPackage({ entry: entry("0.4.335"), measured: { ok: true } });
    expect(ok.state).toBe("measured-ok");
    expect(ok.verdict).toContain("ölçüldü");

    const fail = classifyPackage({
      entry: entry("0.4.335"),
      measured: { ok: false, reason: "kurulum hata kodu döndürdü: 1" },
    });
    expect(fail.state).toBe("measured-fail");
    expect(fail.note).toContain("hata kodu");
  });

  it("statik kanıt: tanımsız sabit varsa KURULAMAZ", () => {
    const broken = classifyPackage({
      entry: entry("0.4.120"),
      iss: { sha: "abc1234", problems: ["tanımsız sabit {userprofile}"] },
    });
    expect(broken.state).toBe("static-broken");
    expect(broken.note).toContain("{userprofile}");

    const clean = classifyPackage({
      entry: entry("0.4.120"),
      iss: { sha: "abc1234", problems: [] },
    });
    expect(clean.state).toBe("static-ok");
    expect(clean.note).toBe("git abc1234");
  });

  it("0.4.333 Artemis ÖLÇÜLMÜŞ kırık sayılır, daha yenisi sayılmaz", () => {
    expect(documentedBreakage("artemis", "0.4.333")).toBeTruthy();
    expect(documentedBreakage("artemis", "0.4.334")).toBeNull();
    expect(documentedBreakage("votex", "0.4.333")).toBeNull();

    const row = classifyPackage({ entry: entry("0.4.333") });
    expect(row.state).toBe("documented-broken");
    expect(row.verdict).toContain("ölçülmüş");
    expect(row.note).toContain("Unknown constant");
    expect(DOCUMENTED_BREAKAGE[0].measured).toBe("0.4.333");
  });

  it("aynı sınıfın ölçülmemiş sürümü 'şüpheli' der (kurulamaz DEĞİL)", () => {
    const row = classifyPackage({ entry: entry("0.4.300") });
    expect(row.state).toBe("documented-suspect");
    expect(row.verdict).toContain("şüpheli");
    expect(row.note).toContain("ölçülmedi");
  });

  it("kapısız ve kanıtsız paket 'ölçülemedi' der — kuruldu/kurulamadı DEMEZ", () => {
    const row = classifyPackage({ entry: entry("0.4.300", "votex") });
    expect(row.state).toBe("unmeasured");
    expect(row.verdict).toBe("ölçülemedi");
    expect(row.note).toContain("gerçek kuruluma dokunur");
    expect(row.gated).toBe(false);
  });

  it("kapılı paket koşum kapalıyken ölçülemedi kalır", () => {
    const row = classifyPackage({ entry: entry("0.4.335") });
    expect(row.state).toBe("unmeasured");
    expect(row.note).toContain("--no-run");
    expect(row.gated).toBe(true);
  });
});

describe("installerScan — özet ve rapor", () => {
  const rows = [
    classifyPackage({ entry: entry("0.4.335"), measured: { ok: true } }),
    classifyPackage({ entry: entry("0.4.334") }),
    classifyPackage({ entry: entry("0.4.333") }),
    classifyPackage({ entry: entry("0.4.300") }),
    classifyPackage({ entry: entry("0.4.120"), iss: { sha: "abc1234", problems: [] } }),
  ];

  it("sayaçlar satırlardan türer", () => {
    const summary = scanSummary(rows);
    expect(summary).toEqual({
      total: 5,
      measuredOk: 1,
      measuredFail: 0,
      staticOk: 1,
      staticBroken: 0,
      documented: 1,
      suspect: 1,
      unmeasured: 1,
    });
  });

  it("rapor satırları ve 'ölçülemedi' uyarısını taşır", () => {
    const markdown = reportMarkdown({ rows, summary: scanSummary(rows), generatedAt: "20 Ekim 2026" });
    expect(markdown).toContain("VotexArtemis 0.4.335");
    expect(markdown).toContain("kuruldu + kaldırıldı (ölçüldü)");
    expect(markdown).toContain("KURULAMAZ (ölçülmüş)");
    expect(markdown).toContain("şüpheli (belgelenmiş sınıf)");
    expect(markdown).toContain("ölçülemedi");
    expect(markdown).toContain("izole bir makine/sandbox");
  });
});
