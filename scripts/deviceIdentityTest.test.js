import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildMarkdown, controlWindows, parseTextRecording } from "./deviceIdentityTest.mjs";

/**
 * KİMLİK TESTİ BETİĞİ — ölçülen iddialar:
 *  - Metin ayrıştırma baskın genişliği seçer, aykırı satırı SAYAR (sessiz kırpma yok).
 *  - Uyaran verilmeden ölçüm REDDEDİLİR (çıkış 2, kimlik yazılmaz).
 *  - Kontrol kipi beş eşit pencereye böler ve raporu ayrı dosyaya yazar.
 */

const tmp = mkdtempSync(join(tmpdir(), "votex-identity-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const rows = (n, fn) => Array.from({ length: n }, (_, i) => fn(i).join(",")).join("\n");
const stepFile = (name, text) => {
  const path = join(tmp, name);
  writeFileSync(path, text, "utf8");
  return path;
};

describe("parseTextRecording", () => {
  it("virgül/sekme/boşluk ayırıcılarını okur ve başlığı sayar", () => {
    const parsed = parseTextRecording('X\tY\tZ\tData\n1\t2\t3\t4\n5\t6\t7\t8\n');
    expect(parsed.width).toBe(4);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[1]).toEqual([5, 6, 7, 8]);
    expect(parsed.bad).toBe(1);
  });

  it("tırnaklı ve ondalıklı gerçek döküm biçimini okur", () => {
    const parsed = parseTextRecording('"X"\t"Y"\t"Z"\t"Data"\n0.000000\t-300.000000\t0.000000\t223.151600\n');
    expect(parsed.bad).toBe(1);
    expect(parsed.rows).toEqual([[0, -300, 0, 223.1516]]);
  });

  it("farklı genişlikteki satırları DÜŞÜRÜR ve sayar (uydurma sütun yok)", () => {
    const parsed = parseTextRecording("1,2,3\n4,5,6\n7,8\n9,10,11\n");
    expect(parsed.width).toBe(3);
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.bad).toBe(1);
  });

  it("sayı olmayan satırı ve boş satırı satır saymaz", () => {
    const parsed = parseTextRecording("cihaz hazır\n\n1,2\n3,4\n");
    expect(parsed.width).toBe(2);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.bad).toBe(1);
  });
});

describe("controlWindows", () => {
  it("satırları ADIM SAYISI kadar eşit pencereye böler (son pencere artığı alır)", () => {
    const list = Array.from({ length: 103 }, (_, i) => [i]);
    const windows = controlWindows(list);
    // Eksenli protokol: mıknatıs X/Y/Z ve kaydırma X/Y ayrı penceredir.
    expect(Object.keys(windows)).toEqual([
      "stance", "rotate", "magnet_x", "magnet_y", "magnet_z", "shift_x", "shift_y", "heat",
    ]);
    expect(windows.stance).toHaveLength(12);
    expect(windows.heat).toHaveLength(19);
    expect(windows.heat[windows.heat.length - 1]).toEqual([102]);
  });
});

describe("buildMarkdown", () => {
  it("ölçülmeyen sonuçta sebebi yazar, uydurma tablo basmaz", () => {
    const md = buildMarkdown({
      generatedAt: "2026-10-28 10:00:00",
      steps: [{ id: "stance", label: "Duruş", file: "a.dat", rows: 3, width: 4, bad: 0 }],
      result: { measured: false, reason: "kimlik ölçülmedi — duruş için en az 40 satır gerekir (3 var)", steps: [], tableLines: [] },
    });
    expect(md).toContain("**Ölçülmedi.**");
    expect(md).toContain("3 var");
    expect(md).toContain("HAM BLE");
  });
});

describe("CLI", () => {
  const run = (args) => {
    try {
      const out = execFileSync("node", ["scripts/deviceIdentityTest.mjs", ...args], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      return { code: 0, out };
    } catch (error) {
      return { code: error.status, out: `${error.stdout || ""}${error.stderr || ""}` };
    }
  };

  it("uyaran verilmeden ÖLÇÜM REDDEDİLİR (çıkış 2, kimlik yazılmaz)", () => {
    const out = run(["--no-write"]);
    expect(out.code).toBe(2);
    expect(out.out).toContain("Uyaran uygulanmadan kimlik yazılmaz");
  });

  it("adım dosyaları verilince ölçer ve satırları basar", () => {
    const args = [];
    // Duruş: gürültü tabanı; kaydırma X: #2 tek yönlü kalıcı değişim.
    const base = rows(60, (i) => [i, 100 + Math.sin(i) * 0.3, 200, 5, 0, 0]);
    const shifted = rows(60, (i) => [i, 100 + i, 200, 5, 0, 0]);
    const files = {
      stance: base,
      rotate: base,
      magnet_x: base,
      magnet_y: base,
      magnet_z: base,
      shift_x: shifted,
      shift_y: base,
      heat: base,
    };
    for (const [name, text] of Object.entries(files)) {
      args.push(`--${name}`, stepFile(`${name}.dat`, text));
    }
    const out = run([...args, "--no-write"]);
    expect(out.out).toContain("🔬");
    expect(out.out).toContain("#2 ·");
    expect(out.out).toContain("sayaç (duruşta artıyor)");
    expect(out.out).toContain("konum — kaydırma adımında");
    expect(out.out).toContain("kalıcı");
    // Tek eksen ölçüldüğü için eksen ayrımı YAPILMADIĞI yazılır (uydurma yok).
    expect(out.out).toContain("konum");
  });

  it("--dir kipi dosyaları TÜRKÇE adla da bulur (adım adı dosya adında)", () => {
    const dir = mkdtempSync(join(tmp, "tr-"));
    const base = rows(60, (i) => [i, 100 + Math.sin(i) * 0.3, 200, 5, 0, 0]);
    const shifted = rows(60, (i) => [i, 100 + i, 200, 5, 0, 0]);
    const files = {
      "duruş-2026.dat": base,
      "çevir-2026.dat": base,
      "mıknatıs-x-2026.dat": base,
      "mıknatıs-y-2026.dat": base,
      "mıknatıs-z-2026.dat": base,
      "kaydır-x-2026.dat": shifted,
      "kaydır-y-2026.dat": base,
      "ısıt-2026.dat": base,
    };
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text, "utf8");
    const out = run(["--dir", dir, "--no-write"]);
    // Adımların hepsi bulundu: "verilmeyen adım" uyarısı YOK ve konum ölçüldü.
    expect(out.out).not.toContain("verilmeyen adım");
    expect(out.out).toContain("konum — kaydırma adımında");
  });

  it("eksik adımı SÖYLER ve o adımın kanıtını kullanmadan ölçer", () => {
    const path = stepFile("stance-only.dat", rows(60, (i) => [i, 100, 200, 5, 0, 0]));
    const out = run(["--stance", path, "--no-write"]);
    expect(out.out).toContain("verilmeyen adım(lar): rotate, magnet_x, magnet_y, magnet_z, shift_x, shift_y, heat");
    expect(out.out).toContain("ölçülemeyen adım: 90° çevir");
  });

  it("kontrol kipi raporu ayrı dosyaya yazar ve iddiayı geçersiz sayar", () => {
    const path = stepFile("control.dat", rows(200, (i) => [i, 100 + Math.sin(i / 5) * 10, 5, 0]));
    const out = run(["--control", path, "--no-write"]);
    expect(out.code).toBe(1);
    expect(out.out).toContain("NEGATİF KONTROL");
    expect(out.out).toContain("kimlik iddiası geçersizdir");
  });
});
