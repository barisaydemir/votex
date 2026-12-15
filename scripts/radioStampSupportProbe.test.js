import { describe, expect, it } from "vitest";

import {
  fieldNamesOf,
  radioStampVerdict,
  valueNotificationBlock,
} from "./radioStampSupportProbe.mjs";

const BTLEPLUG = `pub struct ValueNotification {
    /// UUID of the characteristic that fired the notification.
    pub uuid: Uuid,
    /// The new value of the characteristic.
    pub value: Vec<u8>,
}`;

describe("radioStampSupportProbe — kaynak denetimi", () => {
  it("ValueNotification bloğunu kaynaktan çıkarır", () => {
    const block = valueNotificationBlock(`fn foo() {}\n${BTLEPLUG}\nfn bar() {}`);
    expect(block).toContain("pub struct ValueNotification");
    expect(block).toContain("pub value: Vec<u8>");
    expect(valueNotificationBlock("pub struct Other { pub a: u8 }")).toBeNull();
  });

  it("alanları okur ve timestamp YOK hükmü verir (gerçek btleplug 0.11.8)", () => {
    expect(fieldNamesOf(BTLEPLUG)).toEqual(["uuid", "value"]);
    expect(radioStampVerdict(BTLEPLUG)).toMatchObject({
      hasTimestamp: false,
      verdict: "desteklenmiyor",
    });
  });

  it("timestamp alanı varsa destekleniyor der (uydurma değil, kaynak)", () => {
    const withStamp = BTLEPLUG.replace("pub value: Vec<u8>,", "pub value: Vec<u8>,\n    pub timestamp: u64,");
    expect(radioStampVerdict(withStamp)).toMatchObject({
      hasTimestamp: true,
      verdict: "destekleniyor",
    });
  });

  it("boş/blok yok girdi çökertmez", () => {
    expect(radioStampVerdict(null)).toEqual({
      fields: [],
      hasTimestamp: false,
      verdict: "desteklenmiyor",
    });
  });
});
