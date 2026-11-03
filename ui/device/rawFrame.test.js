/**
 * rawFrame.test.js — HAM BAYT TEŞHİS SATIRI.
 *
 * Ölçülen iddialar:
 *  - Cihazın GERÇEK bildirimi (12 alan, 11 virgül, CRLF) satırda ham metniyle
 *    görünür ve "çerçeve CİHAZDAN" der; virgül/alan sayısı ham metinden gelir.
 *  - Alan sayısı uyuşmazsa suç cihaza atılmaz: "DÜŞÜREN BİZİZ" yazar.
 *  - ASCII olmayan bayt "ikili" sayılır (metin iddiası yok), satır sonu yoksa
 *    "yarım çerçeve" denir, hiç bildirim yoksa "bildirim yok" yazılır.
 *  - Uzun bildirim kırpılır ama bayt sayısı ve alan sayısı TAM kalır.
 */
import { describe, expect, it, beforeEach } from "vitest";
import {
  RAW_FRAME_NONE,
  RAW_FRAME_TEXT_LIMIT,
  hexPreview,
  inspectRawFrame,
  isAsciiText,
  latestRawFrame,
  noteRawFrame,
  rawFrameLine,
  resetRawFrame,
  subscribeRawFrame,
} from "./rawFrame.js";

/** Cihazın diskteki gerçek ilk bildirimi (bayt bayt). */
const DEVICE_LINE = "93,803,802,536,85,-244,105,-210,-127,853,0,149\r\n";
const DEVICE_FIELDS = [93, 803, 802, 536, 85, -244, 105, -210, -127, 853, 0, 149];

const b64Of = (text) => Buffer.from(text, "utf8").toString("base64");

/**
 * ÖLÇÜLEN 14 baytlık bildirim (gerçek BLE kaydının ilk çerçevesi,
 * `cihaz-ble-20261102-153815-638.bin`): sayaç · zaman · 6 veri baytı.
 * Karakter kodu = baytın kendisi (`noteRawFrame` baytları birebir yazar).
 */
const BINARY_FRAME =
  "\u00b5F\u0000\u0000`_\u00e2\u0003\u0013\u00018\u0012\u00017";

beforeEach(() => resetRawFrame());

describe("inspectRawFrame", () => {
  it("gerçek bildirimi metin olarak ölçer: 12 alan, 11 virgül, tam satır", () => {
    const info = inspectRawFrame(DEVICE_LINE);
    expect(info.isText).toBe(true);
    expect(info.complete).toBe(true);
    expect(info.commas).toBe(11);
    expect(info.fieldCount).toBe(12);
    expect(info.fields).toEqual(DEVICE_FIELDS);
    expect(info.lines).toBe(1);
  });

  it("satır sonu yoksa yarım çerçeve sayar (tamponda bekleyen parça)", () => {
    const info = inspectRawFrame("93,803,802");
    expect(info.complete).toBe(false);
    expect(info.fieldCount).toBe(3);
  });

  it("ASCII olmayan baytı metin saymaz", () => {
    expect(isAsciiText("12,34")).toBe(true);
    expect(isAsciiText("12,\u0001\u00ff")).toBe(false);
    expect(inspectRawFrame("12,\u0000,34").isText).toBe(false);
  });

  it("uzun bildirimi kırpar ama alan sayısını korur", () => {
    const many = Array.from({ length: 40 }, (_, i) => i).join(",");
    const info = inspectRawFrame(many);
    expect(info.truncated).toBe(true);
    expect(info.shown.length).toBe(RAW_FRAME_TEXT_LIMIT + 1); // + "…"
    expect(info.fieldCount).toBe(40);
  });
});

describe("rawFrameLine", () => {
  it("ham metni ve alanları YAN YANA yazar, çerçeveyi cihaza verir", () => {
    const line = rawFrameLine({
      raw: DEVICE_LINE,
      parsed: DEVICE_FIELDS,
      byteLength: 47,
    });
    expect(line).toContain("«93,803,802,536,85,-244,105,-210,-127,853,0,149\\r\\n»");
    expect(line).toContain("47 bayt");
    expect(line).toContain("11 virgül");
    expect(line).toContain("12 alan");
    expect(line).toContain("çerçeve CİHAZDAN");
  });

  it("ayrıştırma alan düşürdüyse suçu cihaza atmaz", () => {
    const line = rawFrameLine({ raw: DEVICE_LINE, parsed: DEVICE_FIELDS.slice(0, 11) });
    expect(line).toContain("ham 12 alan ≠ ayrıştırılan 11 alan");
    expect(line).toContain("DÜŞÜREN BİZİZ");
    expect(line).not.toContain("CİHAZDAN (aynı satır)");
  });

  it("alan sayısı tutup sayılar farklıysa sonraki satırı söyler", () => {
    const line = rawFrameLine({ raw: DEVICE_LINE, parsed: DEVICE_FIELDS.map((v) => v + 1) });
    expect(line).toContain("ayrıştırma sonraki satırı okudu");
  });

  it("ayrıştırma henüz satır üretmediyse ham alan sayısını yazar", () => {
    const line = rawFrameLine({ raw: DEVICE_LINE, parsed: null });
    expect(line).toContain("ham 12 alan");
    expect(line).toContain("henüz satır üretmedi");
  });

  it("ikili çerçeveyi metin gibi göstermez", () => {
    const line = rawFrameLine({ raw: "\u0000\u0001\u0002\u0003" });
    expect(line).toContain("ikili çerçeve");
    expect(line).not.toContain("CİHAZDAN");
  });

  it("ikili çerçevede mojibake yerine HEX yazar (14 bayt tam)", () => {
    expect(BINARY_FRAME.length).toBe(14);
    const line = rawFrameLine({ raw: BINARY_FRAME, byteLength: 14 });
    expect(line).toContain("ham hex b5 46 00 00 60 5f e2 03 13 01 38 12 01 37");
    expect(line).toContain("14 bayt");
    expect(line).toContain("ikili çerçeve");
    // Eski cümle operatöre "baytı göremezsin" diyordu — kaldırıldı.
    expect(line).not.toContain("hex gösterilmez");
    // Metin sanılmasın: virgül/alan sayımı ikili bildirimde yazılmaz.
    expect(line).not.toContain("virgül");
  });

  it("hex önizlemesi uzun bildirimi kırpar, bayt sayısı satırda TAM kalır", () => {
    const raw = "\u0000".repeat(40);
    expect(hexPreview(raw).endsWith("…")).toBe(true);
    const line = rawFrameLine({ raw, byteLength: 40 });
    expect(line).toContain("40 bayt");
    // Kırpılmış hex'e uydurma bayt eklenmez: 16 bayt + ellipsis.
    expect(line).toContain(`${Array.from({ length: 16 }, () => "00").join(" ")} …`);
  });

  it("yarım çerçeveyi tam satır gibi göstermez", () => {
    const line = rawFrameLine({ raw: "93,803,802" });
    expect(line).toContain("satır sonu YOK");
  });

  it("bildirim yoksa iddia yazmaz", () => {
    expect(rawFrameLine({ raw: "" })).toBe(RAW_FRAME_NONE);
    expect(rawFrameLine({})).toBe(RAW_FRAME_NONE);
  });
});

describe("bildirim deposu (bt-data → panel)", () => {
  it("base64 bildirimi birebir metne çevirir (bayt sayısı Rust'tan)", () => {
    const latest = noteRawFrame({ b64: b64Of(DEVICE_LINE), len: 47 });
    expect(latest.raw).toBe(DEVICE_LINE);
    expect(latest.byteLength).toBe(47);
    expect(latestRawFrame()).toBe(latest);
    // Panelin okuyacağı satır aynı hamdan gelir.
    expect(rawFrameLine({ raw: latest.raw, parsed: DEVICE_FIELDS, byteLength: latest.byteLength }))
      .toContain("çerçeve CİHAZDAN");
  });

  it("dinleyiciyi bildirim başına BİR kez çağırır, abonelik kaldırılınca susar", () => {
    const seen = [];
    const off = subscribeRawFrame((frame) => seen.push(frame?.raw ?? null));
    noteRawFrame({ text: DEVICE_LINE });
    noteRawFrame({ text: "1,2,3\r\n" });
    expect(seen).toEqual([DEVICE_LINE, "1,2,3\r\n"]);
    off();
    noteRawFrame({ text: "4,5,6\r\n" });
    expect(seen).toHaveLength(2);
  });

  it("boş bildirim depoyu temizler (0 bayt temiz çerçeve sayılmaz)", () => {
    noteRawFrame({ text: DEVICE_LINE });
    noteRawFrame({ b64: "" });
    expect(latestRawFrame()).toBeNull();
  });
});
