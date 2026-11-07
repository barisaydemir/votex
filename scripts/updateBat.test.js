import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const BAT = join(import.meta.dirname, "..", "GUNCELLE.bat");
const text = readFileSync(BAT, "utf-8");

describe("GUNCELLE.bat — geliştirme sonrası tek tık güncelleme", () => {
  it("CRLF satır sonu (cmd.exe LF ile etiketleri kaçırabilir)", () => {
    expect(text.includes("\r\n")).toBe(true);
    expect(/(^|[^\r])\n/.test(text)).toBe(false);
  });

  it("varsayılan hat SETUP ÜRETMEZ (ship = --no-setup)", () => {
    expect(text).toContain("npm run ship -- patch --title");
    // Varsayılan (Enter → 1) ship hattıdır; setup hattı yalnız 3. seçenekte çağrılır.
    expect(text).toContain('if "%SECIM%"=="1" set KOMUT=npm run ship');
    expect(text).not.toContain('if "%SECIM%"=="1" set KOMUT=npm run release');
  });

  it("setup hattı yalnız yeni makine için ayrı seçenek", () => {
    const setupLine = text
      .split("\r\n")
      .find((line) => line.includes("npm run release --") && line.includes("patch"));
    expect(setupLine).toBeTruthy();
    // Setup hattı "ship" olmadan, ayrı seçenek numarasıyla çağrılır.
    expect(setupLine).toContain('if "%SECIM%"=="3"');
  });

  it("prova (dry-run), kanal kontrolü ve disk araçları bağlı", () => {
    expect(text).toContain("--dry-run");
    expect(text).toContain("npm run release -- --channel-check-only");
    expect(text).toContain("npm run setup:prune");
    expect(text).toContain("npm run setup:prune -- --apply --keep 2");
  });

  it("duman testini SESSİZCE atlamaz (kurulum kapısı baypas edilmez)", () => {
    expect(text).not.toContain("--skip-installer-smoke");
    expect(text).not.toContain("--skip-tests");
  });

  it("başlık ve not zorunlu — boşsa yayın başlamaz", () => {
    expect(text).toContain("if not defined BASLIK");
    expect(text).toContain("if not defined NOT1");
  });

  it("Türkçe çıktı için kod sayfası ayarlanır, depo köküne geçer", () => {
    expect(text).toContain("chcp 65001");
    expect(text).toContain('cd /d "%~dp0"');
  });

  it("kendi yolunu gösterir (dosya PC'de nerede?)", () => {
    expect(text).toContain("%~f0");
    expect(text).toContain("Konum: ");
  });

  it("yayın sonrası kanal doğrulamasını KENDİ koşar (1 ve 3)", () => {
    expect(text).toContain(":dogrula");
    expect(text).toContain('if "%SECIM%"=="1" goto :dogrula');
    expect(text).toContain('if "%SECIM%"=="3" goto :dogrula');
    // `:kosson` hem goto hedefi hem etiket olarak geçer — bölümü ETİKET
    // tanımından kes (son geçiş), yoksa dilim boş kalır.
    const verify = text.slice(text.indexOf(":dogrula"), text.lastIndexOf(":kosson"));
    expect(verify.length).toBeGreaterThan(100);
    expect(verify).toContain("npm run release -- --channel-check-only");
    // Doğrulama sonucu sessizce yutulmaz: çıkış kodu ayrı okunur ve raporlanır.
    expect(verify).toContain('set "VR=%ERRORLEVEL%"');
    expect(verify).toContain("[OK]");
    expect(verify).toContain("[DIKKAT]");
  });

  it("çıkış kodu korunur ve günlüğe yazılır", () => {
    expect(text).toContain('set "RC=%ERRORLEVEL%"');
    expect(text).toContain('set "LOG=logs\\guncelleme.log"');
  });
});
