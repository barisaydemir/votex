import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_CHANNEL_DIR,
  resolveChannelDir,
} from "./publish_update.mjs";

const BAT = join(import.meta.dirname, "..", "YENI-SETUP.bat");
const text = readFileSync(BAT, "utf-8");

describe("kanal klasörü — tek kaynak (D:\\votex_Artemis)", () => {
  it("varsayılan kanal operatörün istediği klasördür", () => {
    expect(DEFAULT_CHANNEL_DIR).toBe("D:\\votex_Artemis");
  });

  it("mutlak yolu olduğu gibi döndürür (yeniden çözmez)", () => {
    // `path.resolve` platforma bağlı: Windows yolu POSIX'te bozulurdu.
    expect(resolveChannelDir("D:\\votex_Artemis")).toBe("D:\\votex_Artemis");
    expect(resolveChannelDir("\\\\sunucu\\paylasim\\UpdatePackage")).toBe(
      "\\\\sunucu\\paylasim\\UpdatePackage",
    );
  });

  it("göreli yolu depo köküne ekler, boş girdi kökü verir", () => {
    const root = join(import.meta.dirname, "..");
    expect(resolveChannelDir("modules/dft_packager/dist/UpdatePackage")).toBe(
      join(root, "modules/dft_packager/dist/UpdatePackage"),
    );
    expect(resolveChannelDir("", root)).toBe(root);
    expect(resolveChannelDir(null, root)).toBe(root);
  });

  it("release varsayılanı bu tek kaynaktan okur (ikinci kural yok)", () => {
    const release = readFileSync(join(import.meta.dirname, "release.mjs"), "utf-8");
    expect(release).toContain("resolveChannelDir()");
    // Depo içi sabit varsayılan geri gelmesin.
    expect(release).not.toContain("join(ROOT, DEFAULT_CHANNEL_DIR)");
    expect(release).not.toContain("DEFAULT_CHANNEL_DIR,");
  });
});

describe("YENI-SETUP.bat — güncellemeyi kendi klasörüne yazar", () => {
  it("CRLF satır sonu ve Türkçe çıktı için kod sayfası", () => {
    // cmd.exe LF ile etiketleri/blokları kaçırabilir.
    expect(text.includes("\r\n")).toBe(true);
    expect(/(^|[^\r])\n/.test(text)).toBe(false);
    expect(text).toContain("chcp 65001");
  });

  it("ETİKETSİZ ve düz: elle kopyalanan dosya yarım kalmasın", () => {
    // Kırılganlığın kaynağı goto/blok yapısıydı: elle yazılan dosyada etiket
    // kopunca pencere sessizce kapanıyordu. Yeni sözleşme: goto YOK.
    expect(text).not.toMatch(/^\s*goto\s/m);
    expect(text).not.toMatch(/^\s*:[A-Za-z]/m);
    expect(text).not.toMatch(/^\s*\(\s*$/m); // çok satırlı blok yok
  });

  it("her hata yolunda pencereyi açık tutar (sessiz kapanma yok)", () => {
    // Hata çıkışlarının hepsi aynı satırda pause taşır; sonda da pause var.
    const exits = text.split("\n").filter((l) => l.includes("exit /b 1"));
    expect(exits.length).toBeGreaterThan(0);
    for (const line of exits) expect(line).toContain("pause");
    expect(text.trimEnd().endsWith("pause")).toBe(true);
  });

  it("kanal = dosyanın klasörü, sondaki ters bölü temizlenir", () => {
    // `%~dp0` her zaman "\\" ile biter; tırnak içinde --dir bozulmasın.
    expect(text).toContain('for %%I in ("%~dp0.") do set "KANAL=%%~fI"');
    expect(text).toContain('--dir "%KANAL%"');
  });

  it("varsayılan hat SETUP ÜRETMEZ (ship), release hattını çağırmaz", () => {
    expect(text).toContain("npm run ship -- patch --title");
    expect(text).not.toContain("npm run release");
    expect(text).toContain('call npm run ship');
  });

  it("depoyu önce kendi klasöründe, sonra bilinen yerlerde arar", () => {
    expect(text).toContain('if exist "%KANAL%\\package.json" set "REPO=%KANAL%"');
    expect(text).toContain('if exist "C:\\votex\\package.json" set "REPO=C:\\votex"');
    expect(text).toContain('cd /d "%REPO%"');
  });

  it("duman testini ve testleri SESSİZCE atlamaz", () => {
    expect(text).not.toContain("--skip-installer-smoke");
    expect(text).not.toContain("--skip-tests");
    expect(text).not.toContain("--no-setup");
  });

  it("başlık ve not zorunlu — boşsa yayın başlamaz", () => {
    expect(text).toContain('set /p "BASLIK=');
    expect(text).toContain("if not defined BASLIK");
    expect(text).toContain('set /p "NOT1=');
    expect(text).toContain("if not defined NOT1");
  });

  it("bittiğinde paketin yerini söyler", () => {
    expect(text).toContain("manifest.json + Votex.exe");
  });
});

describe("tek araç — kurulum betiği yok", () => {
  it("ayrı KUR betiği kaldırıldı (kanal klasörü deponun kendisi)", () => {
    // Araç zaten kanal klasöründe (D:\votex_Artemis = depo kökü); ikinci bir
    // kurulum betiği "tek yol" kuralını bozar.
    expect(() => readFileSync(join(import.meta.dirname, "..", "KUR-YENI-SETUP.bat"))).toThrow();
  });
});
