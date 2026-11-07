/**
 * e2eFieldBearing.test.js — K4 saha kerteriz e2e koşucusunun SÖZLEŞMESİ.
 *
 * Ölçülen iddialar (tarayıcı gerekmez):
 *  - Hüküm `skip`i (ölçülemedi) arıza SAYMAZ ama başarı da saymaz;
 *  - Markdown raporu üç durumu ayrı işaretler ve sayı uydurmaz;
 *  - Kayıt zarfı gerçek baytları base64 olarak taşır, en yeni `.bin`i seçer,
 *    olmayan yolda uydurma dosya üretmez.
 *
 * Tarayıcı ölçümünün kendisi `scripts/e2e_field_bearing.mjs` koşumudur
 * (`npm run test:e2e:field-bearing`) — burada tekrarlanmaz.
 */
import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  fieldBearingVerdict,
  formatMarkdown,
  newestRecording,
  recordingEnvelope,
  viewportFromArg,
} from "./e2e_field_bearing.mjs";

const DIRS = [];
const tempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "votex-bearing-"));
  DIRS.push(dir);
  return dir;
};

afterEach(() => {
  while (DIRS.length) {
    const dir = DIRS.pop();
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* yok say */
    }
  }
});

describe("fieldBearingVerdict — ölçülemedi ≠ başarı, ≠ arıza", () => {
  it("yalnız ok ve skip varsa hüküm GEÇTİ", () => {
    const out = fieldBearingVerdict([
      { name: "a", ok: true },
      { name: "b", ok: false, state: "skip" },
    ]);
    expect(out.ok).toBe(true);
    expect(out.failed).toHaveLength(0);
    expect(out.skipped).toHaveLength(1);
  });

  it("gerçek başarısızlık hükmü düşürür", () => {
    const out = fieldBearingVerdict([
      { name: "a", ok: true },
      { name: "b", ok: false, state: "fail" },
    ]);
    expect(out.ok).toBe(false);
    expect(out.failed.map((c) => c.name)).toEqual(["b"]);
  });

  it("hiç ölçüm yoksa hüküm geçmez (boş liste başarı değildir)", () => {
    expect(fieldBearingVerdict([]).ok).toBe(false);
    expect(fieldBearingVerdict().ok).toBe(false);
  });
});

describe("formatMarkdown — üç durum ayrı yazılır", () => {
  const report = {
    checks: [
      { name: "karta dokun", ok: true, detail: "ok 203,4°" },
      { name: "oynatma yolu", ok: false, state: "skip", detail: "konum yok — çift eğim" },
      { name: "ok döndü", ok: false, state: "fail", detail: "dönmedi" },
    ],
    info: { fileName: "cihaz.bin", first: "203°", strip: "967×31 px" },
    errors: [],
  };

  it("✓ / — / ✗ işaretleri ve sayılar", () => {
    const md = formatMarkdown(report, { recording: "C:/kayit/cihaz.bin" });
    expect(md).toContain("- ✓ **karta dokun** — ok 203,4°");
    expect(md).toContain("- — **oynatma yolu**");
    expect(md).toContain("ölçülemedi — hüküm değil");
    expect(md).toContain("- ✗ **ok döndü** — dönmedi");
    expect(md).toContain("❌ 1/2 KONTROL BAŞARISIZ · 1 ölçülemedi");
    expect(md).toContain("şerit: 967×31 px");
  });

  it("skip dışında hata yoksa rapor GEÇTİ der (ölçülen sayıyı yazar)", () => {
    const md = formatMarkdown({
      checks: [
        { name: "a", ok: true },
        { name: "b", ok: false, state: "skip" },
      ],
      info: {},
      errors: [],
    });
    expect(md).toContain("✅ TÜM KONTROLLER GEÇTİ (1 ölçüldü · 1 ölçülemedi)");
  });
});

describe("görünüm argümanı — yatay tablet ölçümü", () => {
  it("1280x800 okunur (× işareti de)", () => {
    expect(viewportFromArg("1280x800")).toEqual({ width: 1280, height: 800 });
    expect(viewportFromArg("1280×800")).toEqual({ width: 1280, height: 800 });
    expect(viewportFromArg(" 1024 x 768 ")).toEqual({ width: 1024, height: 768 });
  });

  it("geçersiz değer null — sessiz varsayılana düşmez", () => {
    expect(viewportFromArg("1280")).toBeNull();
    expect(viewportFromArg("1280x")).toBeNull();
    expect(viewportFromArg("0x800")).toBeNull();
    expect(viewportFromArg("")).toBeNull();
  });
});

describe("kayıt zarfı — gerçek bayt, uydurma yol yok", () => {
  it("base64 geri çözülünce aynı baytlar", () => {
    const dir = tempDir();
    const file = path.join(dir, "cihaz-ble-20261106-142525-104.bin");
    const bytes = Buffer.from("1,-15,932,468,-3,8\r\n2,-17,927,469,-1,10\r\n", "utf8");
    fs.writeFileSync(file, bytes);
    const env = recordingEnvelope(file);
    expect(env.name).toBe("cihaz-ble-20261106-142525-104.bin");
    expect(env.bytes).toBe(bytes.length);
    const match = /base64":"([^"]+)"/.exec(env.prefix);
    expect(match).not.toBeNull();
    expect(Buffer.from(match[1], "base64").equals(bytes)).toBe(true);
  });

  it("en yeni .bin seçilir (meta dosyaları sayılmaz)", () => {
    const dir = tempDir();
    const older = path.join(dir, "eski.bin");
    const newer = path.join(dir, "yeni.bin");
    fs.writeFileSync(older, "a");
    fs.writeFileSync(newer, "b");
    fs.writeFileSync(path.join(dir, "yeni.meta.json"), "{}");
    fs.utimesSync(older, new Date(1_000_000), new Date(1_000_000));
    fs.utimesSync(newer, new Date(2_000_000), new Date(2_000_000));
    expect(newestRecording(dir)).toBe(newer);
  });

  it("klasör/ dosya yoksa null · zarf hata verir (sessiz boş kayıt yok)", () => {
    expect(newestRecording(path.join(os.tmpdir(), "votex-yok-boyle-klasor"))).toBeNull();
    expect(() => recordingEnvelope("")).toThrow(/gerçek kayıt bulunamadı/);
  });
});
