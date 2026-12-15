#!/usr/bin/env node
/**
 * snapshot_app_binary.mjs — Tauri derlemesinin ikilisini moda özel adla saklar.
 *
 * Neden: iki program aynı kaynaktan derlenir ve Tauri ikiliyi productName'den
 * adlandırmaz — her iki derleme de `target/release/votex.exe` üretir, yani
 * ikincisi birincinin üzerine yazar. Paketleyici paylaşılan bu dosyaya güvenirse
 * yanlış derleme modunun arayüzü setup'a girebilir (örn. Votex kurulumuna
 * LEGACY3DMAG ekranı). Bu yüzden her tauri derlemesinden HEMEN SONRA kendi
 * kopyası alınır:
 *
 *   elic    → target/release/votex-elic.exe     (Votex: GÖRÜNTÜ/CSV/HİBRİT)
 *   artemis → target/release/votex-artemis.exe  (VotexArtemis: LEGACY3DMAG)
 *
 * Kullanım (npm script'lerinden): node scripts/snapshot_app_binary.mjs elic|artemis
 * Paketleyici (modules/dft_packager/build_single_setup.py) yalnız bu kopyaları
 * stage eder; kopya yoksa paketleme durur.
 */

import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { uiPayloadAssets, writeAssetsRecord } from "./uiPayloadAssets.mjs";

const MODE_ELIC = "elic";
const MODE_ARTEMIS = "artemis";

/** Mod → snapshot dosya adı (saf; birim testlenir). */
export function snapshotName(mode) {
  return mode === MODE_ARTEMIS ? "votex-artemis.exe" : "votex-elic.exe";
}

/** Mod → hangi npm script'inin bu snapshot'ı ürettiği (hata mesajları için). */
export function snapshotSource(mode) {
  return mode === MODE_ARTEMIS ? "npm run build:installer:artemis" : "npm run build:installer";
}

/**
 * Aday release klasörleri: workspace kökü target/ ya da src-tauri/target/.
 * İkilinin gerçekten bulunduğu klasör seçilir.
 */
export function releaseDirCandidates(root) {
  return [join(root, "target", "release"), join(root, "src-tauri", "target", "release")];
}

function main() {
  const mode = process.argv[2] === MODE_ARTEMIS ? MODE_ARTEMIS : MODE_ELIC;
  const root = join(import.meta.dirname, "..");
  const built = releaseDirCandidates(root)
    .map((dir) => join(dir, "votex.exe"))
    .find((p) => existsSync(p));
  if (!built) {
    console.error(
      `❌ votex.exe bulunamadı (${releaseDirCandidates(root).join(" | ")}) — ` +
        `${snapshotSource(mode)} derlemesi tamamlanmadı mı?`
    );
    process.exit(1);
  }
  const target = join(built.replace(/[\\/]votex\.exe$/i, ""), snapshotName(mode));
  mkdirSync(join(target, ".."), { recursive: true });
  copyFileSync(built, target);
  const sizeMb = (statSync(target).size / (1024 * 1024)).toFixed(1);
  const hash = createHash("sha256").update(readFileSync(target)).digest("hex").slice(0, 16);
  console.log(
    `🧬 ${mode} ikilisi saklandı: ${target.replace(root + "\\", "").replace(root + "/", "")} ` +
      `(${sizeMb} MB, sha256 ${hash}…)`
  );

  // ARAYÜZ KAYDI: hangi varlık dosyaları bu derlemeden geldi? Kapı CANLI dist'e
  // değil bu kayda bakar (Vite adları derleme başına değişebilir).
  let version = "";
  try {
    version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version || "";
  } catch {
    version = "";
  }
  const assets = uiPayloadAssets({ distDir: join(root, "dist", "assets") });
  const record = writeAssetsRecord({ exe: target, assets, version });
  console.log(
    `🧾 arayüz kaydı: ${record.path.replace(root + "\\", "").replace(root + "/", "")} ` +
      `(${assets.length} varlık${assets.length ? `: ${assets.map((a) => a.name).join(", ")}` : ""})`
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
