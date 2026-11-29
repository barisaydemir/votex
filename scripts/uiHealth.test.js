import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

function findPython() {
  for (const cand of ["python", "python3"]) {
    const r = spawnSync(cand, ["--version"], { encoding: "utf8" });
    if (!r.error && r.status === 0) return cand;
  }
  return null;
}

const PY = findPython();
const SCRIPT = resolve("modules/dft_packager/build_single_setup.py");
// Windows'ta python spawn (Defender/IO) release sırasında 5 sn'yi aşabiliyor —
// vitest default timeout bu yüzden false-negative kırıyordu.
const SPAWN_TIMEOUT_MS = 30_000;
// Windows konsol kod sayfası Türkçe çıktıyı boğmasın
const ENV = { ...process.env, PYTHONIOENCODING: "utf-8" };

// Ray butonları kayıtlı modüllerden olmalı (ui/app/appMode.js MODULE_REGISTRY).
const RAIL = `
  <nav id="votex-ray">
    <button class="vr-btn" data-mod="image">GÖRÜNTÜ</button>
    <button class="vr-btn" data-mod="csv">CSV VERİ</button>
    <button class="vr-btn" data-mod="hybrid">HİBRİT</button>
    <button class="vr-btn" data-mod="live">CANLI 3D</button>
    <button class="vr-btn" data-mod="radar">3D RADAR</button>
    <button class="vr-btn" data-mod="recording">KAYIT ANALİZİ</button>
    <button class="vr-btn" data-mod="tools">ARAÇLAR</button>
    <button class="vr-btn" data-mod="sys">SİSTEM</button>
  </nav>`;

const GOOD = `<!doctype html>
<html><body>
<main class="layout">
  <section id="panel-ops">
    <div id="ops-core-a">
      <details class="tree-section"><summary>TOPRAK</summary>
        <div class="tree-body"><p id="soil-hint">ipucu</p></div>
      </details>
    </div>
    <div id="ops-core-b">
      <details class="tree-section" id="csv-fold"><summary>CSV</summary>
        <div class="tree-body"><p id="csv-hint">csv</p></div>
      </details>
      <details class="tree-section" id="unified-fold"><summary>HİBRİT</summary>
        <div class="tree-body"><p id="hybrid-hint">hibrit</p></div>
      </details>
      <details class="tree-section" id="live-fold"><summary>CANLI 3D</summary>
        <div class="tree-body"><p id="live-hint">canlı</p></div>
      </details>
      <details class="tree-section" id="radar-fold"><summary>3D RADAR</summary>
        <div class="tree-body"><p id="radar-hint">radar</p></div>
      </details>
      <details class="tree-section" id="recording-fold"><summary>KAYIT ANALİZİ</summary>
        <div class="tree-body"><p id="recording-hint">kayıt</p></div>
      </details>
      <div id="panel-fold-zone">${RAIL}</div>
    </div>
  </section>
  <section id="panel-stage"><div class="view-tabs"><span>s</span></div></section>
  <section id="panel-intel"><button type="button">b</button></section>
</main>
</body></html>`;

function run(args) {
  const r = spawnSync(PY, args, {
    encoding: "utf8",
    env: ENV,
    timeout: SPAWN_TIMEOUT_MS,
  });
  return { status: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

function check(html, mode) {
  const dir = mkdtempSync(join(tmpdir(), "votex-ui-health-"));
  const file = join(dir, "index.html");
  writeFileSync(file, html, "utf8");
  const args = [SCRIPT, "--check-ui", file];
  if (mode) args.push("--app-mode", mode);
  return run(args);
}

describe.skipIf(!PY)(
  "build_single_setup.py — zorunlu arayüz sağlık kontrolü",
  () => {
    it("gerçek index.html her iki modda da geçerli (regresyon muhafızı)", () => {
      for (const mode of ["elic", "artemis"]) {
        const r = run([SCRIPT, "--check-ui", resolve("index.html"), "--app-mode", mode]);
        expect(r.out, mode).toBeTruthy();
        expect(r.status, `${mode}: ${r.out}`).toBe(0);
      }
    }, SPAWN_TIMEOUT_MS);

    it("sağlıklı HTML geçer", () => {
      const r = check(GOOD);
      expect(r.status).toBe(0);
    }, SPAWN_TIMEOUT_MS);

    it("kapanmamış details/div (arayüz yutma hatası) yakalanır", () => {
      const bad = GOOD.replace(
        '<div class="tree-body"><p id="soil-hint">ipucu</p></div>\n      </details>',
        '<div class="tree-body"><p id="soil-hint">ipucu</p>'
      );
      expect(bad).not.toBe(GOOD);
      const r = check(bad);
      expect(r.status).toBe(1);
      expect(r.out).toMatch(/kapanmadan|yetim/);
    }, SPAWN_TIMEOUT_MS);

    it("yetim </div> yakalanır", () => {
      const bad = GOOD.replace("</main>", "</div>\n</main>");
      const r = check(bad);
      expect(r.status).toBe(1);
      expect(r.out).toContain("yetim");
    }, SPAWN_TIMEOUT_MS);

    it("panel düzeni sözleşmesi ihlali yakalanır (panel iç içe)", () => {
      const bad = GOOD.replace(
        '<section id="panel-stage"><div class="view-tabs"><span>s</span></div></section>',
        ""
      ).replace(
        "</details>\n    </div>",
        '</details>\n      <section id="panel-stage"><div class="view-tabs"><span>s</span></div></section>\n    </div>'
      );
      expect(bad).not.toBe(GOOD);
      const r = check(bad);
      expect(r.status).toBe(1);
      expect(r.out).toMatch(/sözleşmesi/);
    }, SPAWN_TIMEOUT_MS);

    it("kayıtsız ray butonu (data-mod) yakalanır — modül sahipliği beyan edilmeli", () => {
      const bad = GOOD.replace('data-mod="sys"', 'data-mod="yeni_modul"');
      expect(bad).not.toBe(GOOD);
      const r = check(bad);
      expect(r.status).toBe(1);
      expect(r.out).toMatch(/modül kaydında yok/);
    }, SPAWN_TIMEOUT_MS);

    it("Votex modunun arayüz çapası silinirse paketleme durur", () => {
      const bad = GOOD.replace('<div id="ops-core-b">', '<div id="ops-core-b-silinmis">');
      expect(bad).not.toBe(GOOD);
      const r = check(bad, "elic");
      expect(r.status).toBe(1);
      expect(r.out).toMatch(/çapaları eksik/);
      expect(r.out).toContain("ops-core-b");
    }, SPAWN_TIMEOUT_MS);

    it("Artemis modu LEGACY3DMAG çapasını ister, eksikse durur", () => {
      const eksik = check(GOOD, "artemis");
      expect(eksik.status).toBe(1);
      expect(eksik.out).toMatch(/çapaları eksik/);
      expect(eksik.out).toContain("legacy-dik-box");

      const tam = check(
        GOOD.replace(
          '<div id="ops-core-b">',
          '<div id="legacy-dik-box"></div>\n    <div id="ops-core-b">'
        ),
        "artemis"
      );
      expect(tam.status, tam.out).toBe(0);
    }, SPAWN_TIMEOUT_MS);
  }
);
