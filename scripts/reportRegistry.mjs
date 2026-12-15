/**
 * reportRegistry.mjs — HANGİ RAPOR AUTO BLOK MOTORUYLA ÜRETİLİYOR?
 *
 * `MANAGED`: sayıları `scripts/reportBlocks.mjs` motorunun ürettiği raporlar.
 *   Bu dosyaların blok DIŞINDA sayı taşıması yasaktır ve dosya, şablon + JSON'dan
 *   üretilenle bayt bayt aynı olmak zorundadır (ilgili testler).
 *
 * `LEGACY`: henüz taşınmamış, sayısını kendi metnine gömen raporlar. Bu liste
 *   BORÇ listesidir: yeni bir rapor buraya eklenemez. Yeni bir sonda raporu
 *   yazacaksa AUTO bloğuyla yazmalı ve `MANAGED`a girmelidir — koruma testi
 *   (`scripts/reportGuard.test.js`) bunu zorlar.
 */

import fs from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Auto blok motoruna geçmiş raporlar (sayı yalnız bloktan). */
export const MANAGED = [
  "reports/yapay-saha/puanlama.md",
  "reports/cihaz-kimlik/lidar-duvar-testi.md",
  "reports/canli-bina/dipol-eslestirme.md",
  "reports/cihaz-kimlik/kanal-haritasi-olcum.md",
  "reports/tarama/cekim-kipleri.md",
  "reports/canli-sinyal/analiz-ritmi.md",
  "reports/canli-sinyal/analiz-churn.md",
  "reports/canli-sinyal/sira-izgarasi.md",
  "reports/canli-sinyal/adim-izgara-sinyali.md",
  "reports/canli-sinyal/canli-tur-kaymasi.md",
  "reports/canli-sinyal/tespit-sayisi.md",
  "reports/canli-sinyal/gecikme-butcesi.md",
  "reports/canli-sinyal/doygunluk.md",
  "reports/canli-sinyal/bindirme-izi.md",
  "reports/birlesik-bosluk/esikler-latest.md",
  "reports/canli-bina/dikey-yapi.md",
  "reports/canli-sinyal/alan-tabani.md",
  "reports/canli-sinyal/analiz-butcesi.md",
  "reports/canli-sinyal/defter-eslestirme.md",
  "reports/canli-sinyal/egim-menzil.md",
  "reports/canli-sinyal/hareket-modeli.md",
  "reports/canli-sinyal/kalibrasyon-kaymasi.md",
  "reports/canli-sinyal/konum-tahmini.md",
  "reports/canli-sinyal/kurtarilan-ciftler.md",
  "reports/canli-sinyal/offline-konsensus.md",
  "reports/canli-sinyal/tespit-kalicilik.md",
  "reports/canli-sinyal/tespit-takip.md",
  "reports/kayit-analizi/saat-alim-sapmasi.md",
  "reports/tarama/odak-penceresi.md",
  "reports/tarama/oruntu-tekrar.md",
  "reports/tarama/p0-donus-olcumu.md",
  "reports/canli-sinyal/desen-rozeti.md",
  "reports/canli-sinyal/birlestirme-dugmeleri-tiklama.md",
  "reports/canli-bina/tunel-kapisi-olcumu.md",
  "reports/canli-insa/golge-matris.md",
  "reports/canli-sinyal/iz-ic-derinligi.md",
  "reports/canli-bina/derinlik-kararliligi.md",
  "reports/canli-bina/duvar-parca-yigilma.md",
  "reports/canli-bina/lego-montaj.md",
  "reports/canli-sinyal/derinlik-birimi.md",
  "reports/canli-sinyal/govde-geometrisi.md",
  "reports/canli-sinyal/nokta-sabitleme.md",
  "reports/canli-sinyal/radar-odak.md",
  "reports/kayit/periyotlu-kayit-olcum.md",
  "reports/canli-bina/bina-dogrulama.md",
  "reports/canli-bina/panel-kalinligi.md",
  "reports/canli-bina/tohum-esigi-parca.md",
  "reports/canli-sinyal/derinlik-bandi.md",
  "reports/canli-sinyal/iki-yarim.md",
  "reports/canli-sinyal/nokta-birlestirme.md",
  "reports/kayit-analizi/zaman-konum-birlestirme.md",
  "reports/kayit-analizi/metal-tekrar-ziyaret.md",
  "reports/konum-kaynagi-ag/measured-cift-sinamasi.md",
  "reports/konum-kaynagi-ag/canli-cift-sinamasi.md",
  "reports/canli-sinyal/integral.md",
  "reports/degerli-metal/esik-olcumu.md",
  "reports/manyetik-kalibrasyon/latest.md",
  "reports/metal-birlestirme/esik-olcumu.md",
  "reports/metal-calibration/latest.md",
  "reports/degerli-metal/yayilim-olcumu.md",
  "reports/label-identity/latest.md",
  "reports/canli-bina/plan-iki-yol.md",
];

/**
 * BÖLÜM BAZLI üretilen raporlar (JSON'da `preamble` + `sections` taşır).
 * Şablon bir kez yazılır, gövdeyi sonda JSON'u besler.
 */
export const SECTION_REPORTS = [
  { md: "reports/canli-sinyal/doygunluk.md", json: "reports/canli-sinyal/doygunluk.json" },
  { md: "reports/canli-sinyal/bindirme-izi.md", json: "reports/canli-sinyal/bindirme-izi.json" },
  { md: "reports/birlesik-bosluk/esikler-latest.md", json: "reports/birlesik-bosluk/esikler-latest.json" },
  { md: "reports/canli-bina/dikey-yapi.md", json: "reports/canli-bina/dikey-yapi.json" },
  { md: "reports/canli-sinyal/alan-tabani.md", json: "reports/canli-sinyal/alan-tabani.json" },
  { md: "reports/canli-sinyal/analiz-butcesi.md", json: "reports/canli-sinyal/analiz-butcesi.json" },
  { md: "reports/canli-sinyal/defter-eslestirme.md", json: "reports/canli-sinyal/defter-eslestirme.json" },
  { md: "reports/canli-sinyal/egim-menzil.md", json: "reports/canli-sinyal/egim-menzil.json" },
  { md: "reports/canli-sinyal/hareket-modeli.md", json: "reports/canli-sinyal/hareket-modeli.json" },
  { md: "reports/canli-sinyal/kalibrasyon-kaymasi.md", json: "reports/canli-sinyal/kalibrasyon-kaymasi.json" },
  { md: "reports/canli-sinyal/konum-tahmini.md", json: "reports/canli-sinyal/konum-tahmini.json" },
  { md: "reports/canli-sinyal/kurtarilan-ciftler.md", json: "reports/canli-sinyal/kurtarilan-ciftler.json" },
  { md: "reports/canli-sinyal/offline-konsensus.md", json: "reports/canli-sinyal/offline-konsensus.json" },
  { md: "reports/canli-sinyal/tespit-kalicilik.md", json: "reports/canli-sinyal/tespit-kalicilik.json" },
  { md: "reports/canli-sinyal/tespit-takip.md", json: "reports/canli-sinyal/tespit-takip.json" },
  { md: "reports/kayit-analizi/saat-alim-sapmasi.md", json: "reports/kayit-analizi/saat-alim-sapmasi.json" },
  { md: "reports/tarama/odak-penceresi.md", json: "reports/tarama/odak-penceresi.json" },
  { md: "reports/tarama/oruntu-tekrar.md", json: "reports/tarama/oruntu-tekrar.json" },
  { md: "reports/tarama/p0-donus-olcumu.md", json: "reports/tarama/p0-donus-olcumu.json" },
  { md: "reports/canli-sinyal/desen-rozeti.md", json: "reports/canli-sinyal/desen-rozeti.json" },
  { md: "reports/canli-sinyal/birlestirme-dugmeleri-tiklama.md", json: "reports/canli-sinyal/birlestirme-dugmeleri-tiklama.json" },
  { md: "reports/canli-bina/tunel-kapisi-olcumu.md", json: "reports/canli-bina/tunel-kapisi-olcumu.json" },
  { md: "reports/canli-insa/golge-matris.md", json: "reports/canli-insa/golge-matris.json" },
  { md: "reports/canli-sinyal/iz-ic-derinligi.md", json: "reports/canli-sinyal/iz-ic-derinligi.json" },
  { md: "reports/canli-bina/derinlik-kararliligi.md", json: "reports/canli-bina/derinlik-kararliligi.json" },
  { md: "reports/canli-bina/duvar-parca-yigilma.md", json: "reports/canli-bina/duvar-parca-yigilma.json" },
  { md: "reports/canli-bina/lego-montaj.md", json: "reports/canli-bina/lego-montaj.json" },
  { md: "reports/canli-sinyal/derinlik-birimi.md", json: "reports/canli-sinyal/derinlik-birimi.json" },
  { md: "reports/canli-sinyal/govde-geometrisi.md", json: "reports/canli-sinyal/govde-geometrisi.json" },
  { md: "reports/canli-sinyal/nokta-sabitleme.md", json: "reports/canli-sinyal/nokta-sabitleme.json" },
  { md: "reports/canli-sinyal/radar-odak.md", json: "reports/canli-sinyal/radar-odak.json" },
  { md: "reports/kayit/periyotlu-kayit-olcum.md", json: "reports/kayit/periyotlu-kayit-olcum.json" },
  { md: "reports/canli-bina/bina-dogrulama.md", json: "reports/canli-bina/bina-dogrulama.json" },
  { md: "reports/canli-bina/panel-kalinligi.md", json: "reports/canli-bina/panel-kalinligi.json" },
  { md: "reports/canli-bina/tohum-esigi-parca.md", json: "reports/canli-bina/tohum-esigi-parca.json" },
  { md: "reports/canli-sinyal/derinlik-bandi.md", json: "reports/canli-sinyal/derinlik-bandi.json" },
  { md: "reports/canli-sinyal/iki-yarim.md", json: "reports/canli-sinyal/iki-yarim.json" },
  { md: "reports/canli-sinyal/nokta-birlestirme.md", json: "reports/canli-sinyal/nokta-birlestirme.json" },
  { md: "reports/kayit-analizi/zaman-konum-birlestirme.md", json: "reports/kayit-analizi/zaman-konum-birlestirme.json" },
  { md: "reports/kayit-analizi/metal-tekrar-ziyaret.md", json: "reports/kayit-analizi/metal-tekrar-ziyaret.json" },
  { md: "reports/konum-kaynagi-ag/measured-cift-sinamasi.md", json: "reports/konum-kaynagi-ag/measured-cift-sinamasi.json" },
  { md: "reports/konum-kaynagi-ag/canli-cift-sinamasi.md", json: "reports/konum-kaynagi-ag/canli-cift-sinamasi.json" },
  { md: "reports/canli-sinyal/integral.md", json: "reports/canli-sinyal/integral.json" },
  { md: "reports/degerli-metal/esik-olcumu.md", json: "reports/degerli-metal/esik-olcumu.json" },
  { md: "reports/manyetik-kalibrasyon/latest.md", json: "reports/manyetik-kalibrasyon/latest.json" },
  { md: "reports/metal-birlestirme/esik-olcumu.md", json: "reports/metal-birlestirme/esik-olcumu.json" },
  { md: "reports/metal-calibration/latest.md", json: "reports/metal-calibration/latest.json" },
  { md: "reports/degerli-metal/yayilim-olcumu.md", json: "reports/degerli-metal/yayilim-olcumu.json" },
  { md: "reports/label-identity/latest.md", json: "reports/label-identity/latest.json" },
  { md: "reports/canli-bina/plan-iki-yol.md", json: "reports/canli-bina/plan-iki-yol.json" },
  { md: "reports/cihaz-kimlik/kanal-haritasi-olcum.md", json: "reports/cihaz-kimlik/kanal-haritasi-olcum.json" },
  { md: "reports/canli-bina/dipol-eslestirme.md", json: "reports/canli-bina/dipol-eslestirme.json" },
  { md: "reports/cihaz-kimlik/lidar-duvar-testi.md", json: "reports/cihaz-kimlik/lidar-duvar-testi.json" },
  { md: "reports/yapay-saha/puanlama.md", json: "reports/yapay-saha/puanlama.json" },
];

/**
 * BLOK HARİTALI raporlar: bölüm motoruna geçmemiş, sayılarını kendi
 * `REPORT_BLOCKS` haritasından üreten raporlar. Bölüm raporlarından tek farkı
 * bu: JSON + üreteç burada da tek kaynaktır, markdown elle yazılmaz.
 *
 *   - `module`: blokları tanımlayan üretim dosyası,
 *   - `blockExport`: o modüldeki blok haritasının adı,
 *   - `metaExport` (isteğe bağlı): raporun kendi meta üreteci (varsayılan
 *     `{date, version}` yetmediğinde; ör. kaynak parmak izi taşıyan başlık).
 */
export const BLOCK_REPORTS = [
  {
    md: "reports/tarama/cekim-kipleri.md",
    json: "reports/tarama/cekim-kipleri-olcum.json",
    module: "scripts/shotModesReport.mjs",
    blockExport: "REPORT_BLOCKS",
    metaExport: "metaOf",
  },
  {
    md: "reports/canli-sinyal/analiz-ritmi.md",
    json: "reports/canli-sinyal/analiz-ritmi.json",
    module: "scripts/liveAutoAnalyzeCadenceProbe.mjs",
    blockExport: "REPORT_BLOCKS",
  },
  {
    md: "reports/canli-sinyal/analiz-churn.md",
    json: "reports/canli-sinyal/analiz-churn.json",
    module: "scripts/liveChurnCadenceProbe.mjs",
    blockExport: "REPORT_BLOCKS",
  },
  {
    md: "reports/canli-sinyal/sira-izgarasi.md",
    json: "reports/canli-sinyal/sira-izgarasi.json",
    module: "scripts/liveStepGridShapeProbe.mjs",
    blockExport: "REPORT_BLOCKS",
  },
  {
    md: "reports/canli-sinyal/adim-izgara-sinyali.md",
    json: "reports/canli-sinyal/adim-izgara-sinyali.json",
    module: "scripts/liveStepGridSignalProbe.mjs",
    blockExport: "REPORT_BLOCKS",
  },
  {
    md: "reports/canli-sinyal/canli-tur-kaymasi.md",
    json: "reports/canli-sinyal/canli-tur-kaymasi.json",
    module: "scripts/liveAnalysisChurnProbe.mjs",
    blockExport: "REPORT_BLOCKS",
  },
  {
    md: "reports/canli-sinyal/tespit-sayisi.md",
    json: "reports/canli-sinyal/tespit-sayisi.json",
    module: "scripts/liveDetectionCountProbe.mjs",
    blockExport: "REPORT_BLOCKS",
  },
  {
    md: "reports/canli-sinyal/gecikme-butcesi.md",
    json: "reports/canli-sinyal/gecikme-butcesi.json",
    module: "scripts/liveLatencyProbe.mjs",
    blockExport: "REPORT_BLOCKS",
  },
];

/** Denetlenen TÜM rapor yolları (bölüm + blok haritalı). */
export function checkedReportPaths() {
  return [...SECTION_REPORTS.map((report) => report.md), ...BLOCK_REPORTS.map((report) => report.md)];
}

/** Raporun ölçüm JSON yolu (ikinci bir eşleme yazma). */
export function jsonOf(report) {
  const entry = [...SECTION_REPORTS, ...BLOCK_REPORTS].find((row) => row.md === report);
  return entry ? entry.json : String(report).replace(/\.md$/, ".json");
}

/**
 * Borç listesi. Dosya: `scripts/reportLegacy.json`.
 * Her satır `{report, status, reason}`:
 *   - `blocked` — bu makinede ÜRETİLEMEZ (gerekçe zorunlu),
 *   - `pending` — headless koşabilir ama henüz blok düzenine taşınmadı,
 *   - `orphan` — bu yolu BİLDİREN betik yok; rapor elle yazılmış belge. Bu
 *     satırlar üretilmediği için bayatlık denetimine girmez, ama yine de
 *     kayıtlıdır ve gerekçe taşır (sessizce silinmez).
 * Eski düz metin satırlar `{report, status:"pending", reason:"(gerekçe yok)"}`
 * olarak okunur.
 *
 * @returns {Array<{report:string, status:string, reason:string}>}
 */
export function legacyReports(root = ROOT) {
  try {
    const raw = JSON.parse(fs.readFileSync(join(root, "scripts", "reportLegacy.json"), "utf8"));
    return raw.map((entry) => (typeof entry === "string"
      ? { report: entry, status: "pending", reason: "(gerekçe yok)" }
      : { report: String(entry.report), status: String(entry.status || "pending"), reason: String(entry.reason || "") }));
  } catch {
    return [];
  }
}

/**
 * BİLDİRİM BIÇİMİ — her üretici betik kendi yazdığı rapor yollarını dışa açar:
 *
 *   export const REPORT_PATHS = [
 *     "reports/canli-sinyal/gecikme-butcesi.md",
 *   ];
 *
 * Yollar ÇALIŞMA ALANINA göredir. Birden çok betik aynı raporu yazabiliyorsa
 * (ör. panel + başsız sonda) her biri aynı yolu bildirir; keşif yazarları
 * birleştirir.
 */
export const REPORT_PATHS_EXPORT = "REPORT_PATHS";

/**
 * Bir kaynak metindeki `REPORT_PATHS` bildirimini okur. Tahmin yoktur: yalnız
 * dizi içindeki yol metinleri alınır, başka bir dosya adı eşleştirilmez.
 *
 * @param {string} source
 * @returns {string[]}
 */
export function declaredReportPaths(source) {
  const text = String(source || "");
  const at = text.search(new RegExp(`export const ${REPORT_PATHS_EXPORT}\\s*=\\s*\\[`));
  if (at < 0) return [];
  const start = text.indexOf("[", at);
  const end = text.indexOf("]", start);
  if (start < 0 || end < 0) return [];
  return [...text.slice(start, end).matchAll(/"([^"]+\.md)"|'([^']+\.md)'/g)]
    .map((match) => match[1] || match[2])
    .map((value) => value.split("\\").join("/").replace(/^\.\//, ""));
}

/**
 * `scripts/` altındaki ÜRETİM dosyalarının BİLDİRDİĞİ raporları bulur.
 * Dosya adı eşleştirmesi YOKTUR: bir betik `REPORT_PATHS` bildirmüyorsa
 * hiçbir raporun yazarı sayılmaz (`latest.md` gibi ortak adlar artık yanlış
 * betiklere bağlanmaz). Test dosyaları (`*.test.js`) sayılmaz — onlar geçici
 * klasöre yazar.
 *
 * @param {string} [root]
 * @returns {Array<{report:string, writers:string[]}>}
 */
export function discoverProbeReports(root = ROOT) {
  const scriptsDir = join(root, "scripts");
  const scripts = fs.readdirSync(scriptsDir)
    .filter((name) => /\.(mjs|js)$/.test(name))
    .filter((name) => !/\.test\.(mjs|js)$/.test(name));
  const out = new Map();
  for (const name of scripts) {
    const text = fs.readFileSync(join(scriptsDir, name), "utf8");
    for (const report of declaredReportPaths(text)) {
      if (!out.has(report)) out.set(report, new Set());
      out.get(report).add(`scripts/${name}`);
    }
  }
  return [...out.entries()]
    .map(([report, writers]) => ({ report, writers: [...writers].sort() }))
    .sort((a, b) => a.report.localeCompare(b.report));
}

/** Sınıflandırma: "managed" · "legacy" · "unknown" (yeni, kayıtsız rapor). */
export function classifyReport(report, { managed = MANAGED, legacy = legacyReports() } = {}) {
  if (managed.includes(report)) return "managed";
  const names = legacy.map((entry) => (typeof entry === "string" ? entry : entry.report));
  if (names.includes(report)) return "legacy";
  return "unknown";
}
