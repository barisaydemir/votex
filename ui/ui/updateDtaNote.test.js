import { describe, expect, it } from "vitest";
import { DTA_SKIP_DEV_COPY, dtaNoteHidden, dtaNoteText } from "./updateDtaNote.js";

const t = (key) => `[${key}]`;

describe("DTA atlama notu", () => {
  it("geliştirme kopyasında nedeni yazar", () => {
    expect(dtaNoteText({ dtaSkipReason: DTA_SKIP_DEV_COPY }, t)).toBe(
      "[upd.dtaSkipDevCopy]",
    );
    expect(dtaNoteHidden({ dtaSkipReason: DTA_SKIP_DEV_COPY }, t)).toBe(false);
  });

  it("atlanmadığında satır basmaz", () => {
    expect(dtaNoteText({ dtaSkipReason: null }, t)).toBe("");
    expect(dtaNoteText({}, t)).toBe("");
    expect(dtaNoteText(null, t)).toBe("");
    expect(dtaNoteHidden({}, t)).toBe(true);
  });

  it("bilinmeyen sebep için cümle uydurmaz", () => {
    expect(dtaNoteText({ dtaSkipReason: "başka" }, t)).toBe("");
  });

  it("eski snake_case alanı da okur", () => {
    expect(dtaNoteText({ dta_skip_reason: DTA_SKIP_DEV_COPY }, t)).toBe(
      "[upd.dtaSkipDevCopy]",
    );
  });
});
