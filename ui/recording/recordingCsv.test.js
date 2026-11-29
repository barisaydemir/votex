import { describe, it, expect } from "vitest";
import { CSV_SEPARATOR, recordingCsv } from "./recordingCsv.js";
import { APPROVAL_LABEL } from "./recordingApproval.js";

const row = (over = {}) => ({
  index: 0,
  type: "void",
  verdict: "draw",
  repeatCount: 2,
  tier: "confirmed",
  widthM: 2,
  lengthM: 2.2,
  depth: 1.5,
  depthKnown: true,
  rangeText: "3.20 birim · kuzeydoğu",
  reason: "tekrar var (bu ölçü bandında 2 tespit ≥ 2) · kademe onaylı (confirmed) → ÇİZ",
  ...over,
});

describe("recordingCsv — tablo dışa aktarma", () => {
  it("başlık ve satırları ayırıcıyla yazar", () => {
    const text = recordingCsv([row()]);
    const lines = text.trimEnd().split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[0].split(CSV_SEPARATOR)).toEqual([
      "#", "tür", "hüküm", "tekrar", "kademe", "en", "boy", "derinlik", "referans", "gerekçe", "onay",
    ]);
    const cells = lines[1].split(CSV_SEPARATOR);
    expect(cells[0]).toBe("1");
    expect(cells[1]).toBe("void");
    expect(cells[2]).toBe("ÇİZ");
    expect(cells[5]).toBe("2.00");
    expect(cells[6]).toBe("2.20");
    expect(cells[7]).toBe("1.50");
  });

  it("ayırıcı/çift tırnak taşıyan alanı kaçışlar", () => {
    const text = recordingCsv([row({ type: "a;b", reason: "dedi \"tamam\"" })]);
    const line = text.trimEnd().split("\r\n")[1];
    expect(line).toContain("\"a;b\"");
    expect(line).toContain("\"dedi \"\"tamam\"\"\"");
  });

  it("metraj birimini başlığa ekler; bilinmeyen derinlik boş kalır", () => {
    const text = recordingCsv([row({ depthKnown: false })], { unit: " (m)" });
    const [header, line] = text.trimEnd().split("\r\n");
    expect(header).toContain("en (m)");
    expect(line.split(CSV_SEPARATOR)[7]).toBe("");
  });

  it("onay sütunu APPROVAL_LABEL sözcüğünü kullanır (hüküm/ölçüm değişmez)", () => {
    const rows = [row(), row({ index: 1, verdict: "candidate" })];
    const text = recordingCsv(rows, { approved: new Set([1]) });
    const [header, first, second] = text.trimEnd().split("\r\n");
    expect(header.split(CSV_SEPARATOR).at(-1)).toBe("onay");
    expect(first.split(CSV_SEPARATOR).at(-1)).toBe("");
    expect(second.split(CSV_SEPARATOR).at(-1)).toBe(APPROVAL_LABEL);
    // Onay sütunu eklenmesi hüküm/ölçü sütunlarını DEĞİŞTİRMEZ.
    expect(first.split(CSV_SEPARATOR)).toHaveLength(11);
    expect(first.split(CSV_SEPARATOR)[2]).toBe("ÇİZ");
    expect(second.split(CSV_SEPARATOR)[2]).toBe("ADAY");
    expect(recordingCsv([row()]).trimEnd().split("\r\n")[1].split(CSV_SEPARATOR).at(-1)).toBe("");
  });

  it("boş liste yalnız başlık üretir", () => {
    const lines = recordingCsv([]).trimEnd().split("\r\n");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("gerekçe");
  });
});
