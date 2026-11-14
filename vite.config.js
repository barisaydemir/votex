import { defineConfig } from "vite";
import { copyFileSync, mkdirSync, readdirSync, statSync } from "fs";
import { resolve } from "path";

/**
 * İki program, tek kaynak: vite modu hem modül kümesini (.env.artemis →
 * VITE_APP_MODE) hem çıktı klasörünü seçer. Tauri profilleri bu klasörleri
 * okur: tauri.conf.json → dist/ , tauri.artemis.conf.json → dist-artemis/.
 */
const ARTEMIS_MODE = "artemis";
const OUT_DIRS = { elic: "dist", artemis: "dist-artemis" };

/** build sırasında docs/ klasörünü <outDir>/docs/ içine kopyala */
function copyDocs(outDir) {
  const src = resolve("docs");
  const dst = resolve(outDir, "docs");
  try {
    mkdirSync(dst, { recursive: true });
    for (const f of readdirSync(src)) {
      if (statSync(resolve(src, f)).isFile()) {
        copyFileSync(resolve(src, f), resolve(dst, f));
      }
    }
  } catch { /* ilk build'te outDir yoksa atla */ }
}

/**
 * Mod damgası: index.html köküne `data-app-mode="elic|artemis"` yazar.
 * Böylece CSS/JS daha ilk boyamada hangi programın derlendiğini bilir
 * (ui/app/appMode.js ile aynı değer; oradaki APP_MODE tek gerçektir).
 */
function appModePlugin(outDir, appMode) {
  return {
    name: "votex-app-mode",
    transformIndexHtml(html) {
      return html.replace(/<html(?![^>]*data-app-mode)/, `<html data-app-mode="${appMode}"`);
    },
    closeBundle() {
      copyDocs(outDir);
    },
  };
}

/**
 * SAHA (tablet) KİPİNDE HİÇ İNMEMESİ GEREKEN PARÇALAR.
 *
 * Vite, girişin dinamik import haritasındaki parçaları da `modulepreload` ile
 * HTML'e yazıyor; tarayıcı onları ÇALIŞTIRMASA da İNDİRİYOR. Ölçüldü
 * (2026-11-12): saha kipinde CSV/LEGACY/rapor zinciri 224 kB fazladan iniyordu.
 * Bu parçalar listeden düşünce dinamik `import()` anında gelirler — masaüstünde
 * davranış değişmez, yalnız ilk açılışta paralel ön yükleme olmaz.
 */
const SAHA_SKIP_CHUNKS = [
  "csvPanel",
  "csvOverlay",
  "csvFilter",
  "dataGrid",
  "legacyDikPanel",
  "legacyDikOverlay",
  "legacyFieldReport",
  "legacyGridTemplate",
  "legacyUnifiedObjectMap",
  "legacyTargetSession",
  "archive",
  "fieldReportView",
  "viewEnhancements",
  "detectionNotes",
  "labels",
  "sessionRecord",
];

export default defineConfig(({ mode }) => {
  const appMode = mode === ARTEMIS_MODE ? ARTEMIS_MODE : "elic";
  const outDir = OUT_DIRS[appMode];
  return {
    clearScreen: false,
    server: {
      port: 1420,
      strictPort: true,
      // Rust build çıktısı ve loglar izlenmesin — target/ yüz binlerce dosya
      // içerir; chokidar bunları izlerse dev sunucusu boşta CPU yakar.
      watch: {
        ignored: ["**/target/**", "**/target-artemis/**", "**/dist/**", "**/dist-artemis/**", "**/logs/**"],
      },
    },
    envPrefix: ["VITE_", "TAURI_"],
    plugins: [appModePlugin(outDir, appMode)],
    build: {
      target: "esnext",
      outDir,
      minify: !process.env.TAURI_DEBUG ? "esbuild" : false,
      // Saha kipinin indirmediği parçalar ön yüklenmez (gerekçe: yukarıdaki
      // SAHA_SKIP_CHUNKS). `polyfill: false`: polyfill ayrı istek eklemesin.
      modulePreload: {
        polyfill: false,
        resolveDependencies(_filename, deps) {
          return deps.filter((dep) =>
            !SAHA_SKIP_CHUNKS.some((name) => dep.includes(`/${name}-`))
          );
        },
      },
      sourcemap: !!process.env.TAURI_DEBUG,
      copyPublicDir: true,
      rollupOptions: {
        // TEK SAYFA: masaüstü arayüzü (index.html). Tablet de bu arayüzü
        // açar (köprü/1421 aynı kökten verir); ayrı hafif sayfa KALDIRILDI.
        input: {
          main: resolve("index.html"),
        },
        output: {
          manualChunks: {
            three: ["three"],
            "three-addons": ["three/addons/controls/OrbitControls.js", "three/addons/environments/RoomEnvironment.js", "three/addons/objects/MarchingCubes.js"],
          },
        },
      },
    },
  };
});
