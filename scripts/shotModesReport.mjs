#!/usr/bin/env node
/**
 * shotModesReport.mjs — ÇEKİM KİPLERİ RAPORUNU ÖLÇÜMDEN ÜRETİR.
 *
 * Sorun: rapor elle yazılıyordu ve ölçüm sayıları iki yerde duruyordu (JSON +
 * markdown). Bir sayı değişince markdown eski sayıyı taşımaya devam ediyordu.
 *
 * Kural: `reports/tarama/cekim-kipleri.md` ELLE yazılır, SAYILARI elle
 * yazılmaz. Sayı taşıyan her yer iki biçimden biridir:
 *   1. `<!-- AUTO:ad --> … <!-- /AUTO:ad -->` bloğu — koşumda JSON'dan üretilir,
 *   2. `{{date}}` / `{{version}}` yer tutucusu — ölçümden/`package.json`dan dolar.
 *
 * Sonda (`scripts/shotModesLiveProbe.mjs`) JSON'u yazdıktan sonra bu modülü
 * çağırır ve markdown kendiliğinden tazelenir. Tek başına yeniden üretmek için:
 *
 *   node scripts/shotModesReport.mjs
 *   node scripts/shotModesReport.mjs --json <ölçüm.json> --md <rapor.md>
 *
 * Blok motoru ortaktır: `scripts/reportBlocks.mjs` (aynı kural canlı-sinyal
 * raporlarında da koşar). Bu dosya yalnız çekim kipleri bloklarını tanımlar.
 */

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { dateOf, fmt, refreshReport, renderReport as renderBlocks } from "./reportBlocks.mjs";
import { fingerprintLine } from "./sourceFingerprint.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const REPORT_JSON = join("reports", "tarama", "cekim-kipleri-olcum.json");
export const REPORT_MD = join("reports", "tarama", "cekim-kipleri.md");

// Biçimleyici ortak modülden gelir (ikinci kopya yok), eski adla dışa açılır.
export { fmt };

/** İki ölçü aynı mı (kayan nokta toleransı). */
function near(a, b, tol = 1e-6) {
  const x = Number(a);
  const y = Number(b);
  return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= tol;
}

/** İki nokta dilimi aynı mı (sayı + ilk/son nokta). */
function sameSlice(a, b) {
  return !!a && !!b && a.count === b.count
    && a.first?.x === b.first?.x && a.first?.y === b.first?.y
    && a.last?.x === b.last?.x && a.last?.y === b.last?.y;
}

/** Kare: `20,1 × 10,1`. */
function frameText(frame) {
  if (!frame) return "—";
  return `${fmt(frame.widthM)} × ${fmt(frame.lengthM)}`;
}

/** Radar diski beklenen yarıçapı — üretim kuralı: kısa kenar / 2, en az 3 m. */
function radarRadius(frame) {
  const w = Number(frame?.widthM);
  const l = Number(frame?.lengthM);
  if (!Number.isFinite(w) || !Number.isFinite(l) || w <= 0 || l <= 0) return null;
  return Math.max(3, Math.min(w / 2, l / 2));
}

/** Konum satırından iz: `16 adım → (9,50; 4,23) m`. */
function trackText(frameNote) {
  const text = String(frameNote || "");
  const step = /son adım (\d+)/.exec(text);
  const pos = /merkezden \(([-\d,.]+), ([-\d,.]+)\) m/.exec(text);
  const out = [];
  if (step) out.push(`iz ${step[1]} adım`);
  if (pos) out.push(`(${pos[1]}; ${pos[2]}) m`);
  return out.length ? out.join(" → ") : "iz";
}

/** Geçişin iki ucu: ölçülmüş karelerden (sonda çıktısındaki sırayla). */
function edges(measurement) {
  const unlocked = measurement?.targetUnlocked?.frame || null;
  const locked = measurement?.targetLocked?.frame || null;
  const released = measurement?.targetReleased?.frame || null;
  return { lock: { a: unlocked, b: locked }, release: { a: locked, b: released } };
}

function transitionRow({ label, edge, item }) {
  const tr = item?.transition || {};
  const radii = tr.radii || {};
  const radiiText = radii.same
    ? `${fmt(radii.A)} m (iki alanda aynı)`
    : `${fmt(radii.A)} → **${fmt(radii.B)}** m`;
  return `| ${label}: ${frameText(edge.a)} → **${frameText(edge.b)}** m · yarıçap ${radiiText}`
    + ` | **${tr.samples ?? 0}** | ${tr.before ?? 0} | ${tr.after ?? 0}`
    + ` | **${tr.mixed ?? 0}** | **${tr.other ?? 0}** |`;
}

/* ── OTOMATİK BLOKLAR ─────────────────────────────────────────────────── */

/** Üç kip: DOM cümlesi · çizilen kare · kaynak. */
function modesBlock(d) {
  const rows = [
    `| Hareketli, ${trackText(d?.moving?.frameNote)} | \`${d?.moving?.note}\` | \`${frameText(d?.moving?.frame)}\` m | \`${d?.moving?.source || "—"}\` |`,
    `| Sabit, EN ${fmt(d?.fixed?.frame?.widthM)} · BOY ${fmt(d?.fixed?.frame?.lengthM)} | \`${d?.fixed?.note}\` | \`${frameText(d?.fixed?.frame)}\` m | \`${d?.fixed?.source || "—"}\` |`,
    `| Sabit, ${trackText(d?.fixedAfterMoreWalk?.frameNote)} (iz büyüdü) | \`${d?.fixedAfterMoreWalk?.note}\` | \`${frameText(d?.fixedAfterMoreWalk?.frame)}\` m (değişmedi) | \`${d?.fixed?.source || "—"}\` |`,
    `| Hedef, kilit YOK | \`${d?.targetUnlocked?.note}\` | \`${frameText(d?.targetUnlocked?.frame)}\` m | \`position\` |`,
    `| Hedef, kilit VAR | \`${d?.targetLocked?.note}\` | \`${frameText(d?.targetLocked?.frame)}\` m | \`${d?.targetLocked?.source || "—"}\` |`,
    `| Hedef, kilit BIRAKILDI | \`${d?.targetReleased?.note}\` | \`${frameText(d?.targetReleased?.frame)}\` m | \`${d?.targetReleased?.source || "—"}\` |`,
  ];
  return [
    "| Durum | Kip satırı (DOM) | Sahne çerçevesi (`__votexSurfaceDiag().frame`) | Kaynak |",
    "| --- | --- | --- | --- |",
    ...rows,
    "",
    `- Konum satırı izi metre cinsinden yazar: \`${d?.moving?.frameNote}\`.`,
    `- 3B, 2B, radar ve analiz AYNI çerçeveyi kullanır: tur çerçevesi tek yerde`,
    "  (`liveStepFrame` → `runLiveTurn({frame})`) verilir; yukarıdaki \"sahne",
    "  çerçevesi\" çizimin gerçekten kullandığı çerçevedir ve kip satırındaki",
    "  sayıyla aynıdır.",
    `- Kilit kurulunca çizilen alan ${frameText(d?.targetLocked?.frame)} m'ye`,
    `  büyür, bırakılınca ${frameText(d?.targetReleased?.frame)} m'ye döner.`,
  ].join("\n");
}

/** Kilit → 3B kare, 2B harita, radar diski (aynı örnek). */
function lockMapBlock(d) {
  const { lock, release } = edges(d);
  const row = (label, edge, item) => `| ${label} | \`${frameText(edge.b)}\` m`
    + ` | \`${frameText(item?.planFrame)}\` m | **${fmt(item?.radarDiskRadiusM)} m**`
    + ` | **${item?.ms ?? "—"} ms** |`;
  const keyOf = (item) => {
    const parts = String(item?.planKey || "").split("|");
    return parts.length >= 4 ? `${fmt(parts[2])} | ${fmt(parts[3])}` : "—";
  };
  const radiusOk = (edge, item) => near(item?.radarDiskRadiusM, radarRadius(edge.b));
  const radiusText = (edge, item) => `${fmt(radarRadius(edge.b))} m`
    + ` (ölçülen \`${fmt(item?.radarDiskRadiusM)} m\` — ${radiusOk(edge, item) ? "AYNI" : "FARKLI"})`;
  return [
    "| Olay | 3B kare (`frame`) | 2B harita (`planKey` → kare) | Radar diski yarıçapı | İlk tutarlı örnek |",
    "| --- | --- | --- | --- | --- |",
    row("Hedef kilidi kuruldu", lock, d?.targetLocked),
    row("Kilit bırakıldı", release, d?.targetReleased),
    "",
    "- 2B haritanın çizim anahtarı (`panel.planKey`) kare en/boy'unu taşır;",
    `  kilit örneğinde 3./4. alan \`${keyOf(d?.targetLocked)}\`, bırakma örneğinde`,
    `  \`${keyOf(d?.targetReleased)}\` yazdı — harita DOM metni değil, çizimi`,
    "  tetikleyen anahtar ölçüldü.",
    "- Radar diski üretim kuralıyla (kısa kenar / 2, en az alt sınır) karşılaştırıldı:",
    `  kilitli alanda beklenen ${radiusText(lock, d?.targetLocked)}, bırakılan alanda`,
    `  beklenen ${radiusText(release, d?.targetReleased)}.`,
    `- Not, 3B kare, 2B harita ve radar diski AYNI örnekte okundu`,
    `  (\`sameSample\`: kilit \`${d?.targetLocked?.sameSample}\`, bırakma \`${d?.targetReleased?.sameSample}\`).`,
  ].join("\n");
}

/** Geçiş boyunca her kare: karışık kare var mı. */
function transitionBlock(d) {
  const { lock, release } = edges(d);
  const sampling = d?.sampling || {};
  const lockTr = d?.targetLocked?.transition || {};
  const releaseTr = d?.targetReleased?.transition || {};
  const mixedExamples = (lockTr.mixed ?? 0) + (releaseTr.mixed ?? 0);
  const otherExamples = (lockTr.other ?? 0) + (releaseTr.other ?? 0);
  const examples = [...(lockTr.examples || []), ...(releaseTr.examples || [])].slice(0, 3);
  const verdict = mixedExamples === 0 && otherExamples === 0
    ? "üç yüzey her örnekte AYNI etiketi taşıdı; arada bir yüzeyin eski alanda kaldığı tek bir örnek yok."
    : `KARIŞIK kare var; ilk örnekler: \`${JSON.stringify(examples)}\`.`;
  return [
    `Örnekleyici tıklamadan ÖNCE kurulur: \`requestAnimationFrame\` + **${sampling.intervalMs ?? "—"} ms**`,
    `aralık (tavan ${sampling.maxSamples ?? "—"} örnek / ${sampling.maxMs ?? "—"} ms). Her örnekte 3B kare`,
    "(`diag.frame`), 2B harita anahtarı (`planKey` → 3./4. alan) ve radar diski",
    "yarıçapı aynı anda yazılır; her yüzey \"önce (A) / sonra (B) / başka (?)\"",
    "diye etiketlenir. **Karışık kare** = yüzeylerden biri A'da, başka biri B'de.",
    "",
    "| Geçiş | Örnek | A'da | B'de | Karışık | Başka |",
    "| --- | --- | --- | --- | --- | --- |",
    transitionRow({ label: "Kilit kuruldu", edge: lock, item: d?.targetLocked }),
    transitionRow({ label: "Kilit bırakıldı", edge: release, item: d?.targetReleased }),
    "",
    `- Karışık kare toplamı **${mixedExamples}**, üçüncü değerde kalan yüzey **${otherExamples}**:`,
    `  ${verdict}`,
    `- İlk tutarlı örnek (yeni cümle + yeni çerçeve aynı okumada): kilit`,
    `  **${d?.targetLocked?.ms ?? "—"} ms**, bırakma **${d?.targetReleased?.ms ?? "—"} ms**.`,
    `- Sınır: örnek aralığı ${sampling.intervalMs ?? "—"} ms; bundan kısa bir karışık durum bu ölçümle`,
    "  görülmez (insan gözünün ayırt ettiği sürenin çok altında). Nokta beslemesi",
    "  sentetiktir; gerçek BLE zamanlaması ölçülmedi.",
  ].join("\n");
}

/** 2B harita: kare/hücre sayısı aynı, hücre DEĞERLERİ farklı. */
function cellsBlock(d) {
  const c = d?.cellValues || {};
  const sigOf = (key) => {
    const parts = String(c[key] || "").split("|");
    return parts.length ? parts[parts.length - 1] : "—";
  };
  const fields = String(c.planKeyBefore || "").split("|").length;
  const canvasChanged = !!c.canvasBefore && !!c.canvasAfter
    && (c.canvasBefore.hash !== c.canvasAfter.hash || c.canvasBefore.bytes !== c.canvasAfter.bytes);
  const canvas = (snap) => (snap
    ? `${snap.bytes} bayt · hash \`${snap.hash}\``
    : "—");
  return [
    `Aynı konumlar iki kez beslendi (\`__votexTestFeedPoints\`); ikinci besleme yalnız`,
    `hücre DEĞERLERİNİ değiştirdi. Ölçüm: **${c.fed ?? "—"} nokta / ${c.scenePoints ?? "—"} hücre**,`,
    `kare iki beslemede de \`${frameText(c.frameBefore)}\` m.`,
    "",
    "| Ölçüt | Önce | Sonra |",
    "| --- | --- | --- |",
    `| Hücre sayısı (\`planKey\` 1. alan) | ${c.cellsBefore ?? "—"} | ${c.cellsAfter ?? "—"} |`,
    `| Kare (\`planKey\` 3./4. alan) | ${frameText(c.frameBefore)} | ${frameText(c.frameAfter)} |`,
    `| Hücre imzası (\`planKey\` son alan) | \`${sigOf("planKeyBefore")}\` | \`${sigOf("planKeyAfter")}\` |`,
    `| 2B tuval piksel özeti | ${canvas(c.canvasBefore)} | ${canvas(c.canvasAfter)} |`,
    `| Değişen tek anahtar alanı mı | \`${c.otherFieldsSame}\` (${fields} alan) | |`,
    "",
    "- **Düzeltme:** harita anahtarı hücre SAYISINI taşıyordu, değerlerini değil.",
    "  Aynı konumlara yeni değer basıldığında anahtarın hiçbir alanı değişmiyordu",
    "  (künye metni de aynı) ve harita eski renklerde kalıyordu. Anahtara",
    "  `sceneSignature(panel.scene.cells)` eklendi — analiz imzasıyla AYNI kural,",
    "  ikinci bir özet yazılmadı.",
    `- Kanıt: ${fields} alanın yalnız SON alanı mı değişti: \`${c.otherFieldsSame}\`;`,
    `  tuval piksel özeti değişti mi: \`${canvasChanged}\`; hücre sayısı aynı mı:`,
    `  \`${c.cellsBefore === c.cellsAfter}\`.`,
    `  Yani harita ${canvasChanged ? "gerçekten yeniden çizildi" : "YENİDEN ÇİZİLMEDİ"}.`,
    "- Birim testi: `livePanel.test.js` → \"2B HARİTA: kare ve hücre SAYISI aynı",
    "  kalırken hücre DEĞERLERİ değişince yeniden çizilir\".",
  ].join("\n");
}

/** Kilit → kare: dolu nokta dilimi. */
function sliceBlock(d) {
  const lockedSame = sameSlice(d?.targetLocked?.sliceBefore, d?.targetLocked?.sceneSlice);
  const releasedSame = sameSlice(d?.targetReleased?.sliceBefore, d?.targetReleased?.sceneSlice);
  const sliceText = (s) => (s
    ? `**${s.count} nokta** · (${fmt(s.first?.x)}; ${fmt(s.first?.y)}) → (${fmt(s.last?.x)}; ${fmt(s.last?.y)}) m`
    : "—");
  const row = (label, item) => `| ${label} | **${item?.ms ?? "—"} ms**`
    + ` | \`${item?.note}\` | \`${frameText(item?.frame)}\` m · \`${item?.source || "—"}\``
    + ` | ${sliceText(item?.sceneSlice)} |`;
  return [
    "Sonda kilit kurulumundan/bırakılmasından SONRA **hiç satır beslemez**; ama",
    "çizilen dilim boş değildir: sonda kendi ürettiği metre konumlarını panelin",
    "KENDİ nokta musluğundan geçirir (`__votexTestFeedPoints` → `panel.readPoints`),",
    "kare/not yolu üretimdeki aynı yerlerden koşar. Noktalar kilitsiz alanın içinde",
    "kalır (alan yalnız kilit/bırakma ile değişsin). Otomatik analiz bu fazda",
    "KAPALIDIR: dolu dilim analizi tetikleyip hedef tespitini ezip kilidi düşürürdü.",
    "",
    "| Olay | İlk tutarlı örnek | Not (DOM) | Sahne çerçevesi | Çizilen dilim (`sceneSlice`) |",
    "| --- | --- | --- | --- | --- |",
    row("Hedef kilidi kuruldu", d?.targetLocked),
    row("Kilit bırakıldı", d?.targetReleased),
    "",
    `- Kilit örneğinde dilim \`${d?.targetLocked?.scenePoints ?? "—"}\` nokta (önceki okumayla aynı mı:`,
    `  \`${lockedSame}\`), bırakma örneğinde \`${d?.targetReleased?.scenePoints ?? "—"}\` nokta`,
    `  (önceki okumayla aynı mı: \`${releasedSame}\`). Yani kare tazelemesi yeniden okuma`,
    `  ${lockedSame && releasedSame ? "yapmadı" : "YAPTI"}.`,
    "- Not ve çizim aynı örnekte tutarlı; kilit/bırakma anından sonra yeni okuma yok.",
  ].join("\n");
}

/** Sondanın kendi kapıları. */
function checksBlock(d) {
  const list = Array.isArray(d?.checks) ? d.checks : [];
  const errors = Array.isArray(d?.errors) ? d.errors : [];
  const passed = list.filter((c) => c?.ok === true).length;
  const green = passed === list.length && errors.length === 0;
  const rows = list.map((c, i) => `| ${i + 1} | ${c?.name ?? "—"} | ${c?.ok === true ? "✅" : "❌"} |`);
  return [
    `Sonda **${passed}/${list.length}** kapı geçti · \`errors: ${errors.length}\` · çıkış kodu ${green ? 0 : 1}.`,
    "",
    "| # | Kapı | Sonuç |",
    "| --- | --- | --- |",
    ...rows,
  ].join("\n");
}

/** Ekran görüntüleri: dosya adları ölçümdeki yollardan gelir. */
function shotsBlock(d) {
  const name = (p) => (p ? `\`${String(p).split(/[\\/]/).pop()}\`` : "—");
  const groups = [
    [`Hareketli: ${trackText(d?.moving?.frameNote)}`, d?.moving],
    [`Sabit: girilen alan ${frameText(d?.fixed?.frame)} m`, d?.fixed],
    ["Hedef: kilit yok", d?.targetUnlocked],
    ["Hedef: kilitli", d?.targetLocked],
    ["Hedef: kilit bırakıldı", d?.targetReleased],
  ];
  const rows = groups.map(([label, item]) => `| ${label} | ${name(item?.shot)}`
    + ` | ${name(item?.noteShot)} | ${name(item?.planShot)} | ${name(item?.radarShot)} |`);
  return [
    "| Davranış | Tam ekran | Kip şeridi + durum cümlesi | 2B harita | Radar diski |",
    "| --- | --- | --- | --- | --- |",
    ...rows,
  ].join("\n");
}

export const REPORT_BLOCKS = {
  // Başlık da üretilir: tarih ve sürüm ÖLÇÜMDEN gelir (sonda `version` alanını
  // kendi `package.json`undan yazar). Sonraki sürüm yükseltmesi bu satırı
  // ESKİTMEZ, çünkü yazan şey ölçümün hangi sürümde alındığıdır.
  header: (_d, meta) => `Tarih: ${meta.date} · Ölçüm sürümü: **${meta.version}**`
    + `\n\`${fingerprintLine(meta.source)}\``,
  modes: modesBlock,
  "lock-map": lockMapBlock,
  transition: transitionBlock,
  cells: cellsBlock,
  slice: sliceBlock,
  checks: checksBlock,
  shots: shotsBlock,
};

/**
 * Parmak izi yalnız TAM ise kullanılır: SHA (40 hane), dal, kirli bayrağı ve
 * kirli sayısı birlikte yoksa `null` döner ve başlık "bilinmiyor" yazar.
 * Eksik alan "temiz" gibi okunmaz (yanlış kaynak iddiası kurulmaz).
 */
function provenanceOf(source) {
  if (!source) return null;
  if (!/^[0-9a-f]{40}$/.test(String(source.gitSha || ""))) return null;
  if (typeof source.branch !== "string") return null;
  if (typeof source.dirty !== "boolean") return null;
  if (!Number.isInteger(source.dirtyCount)) return null;
  return source;
}

/** Ölçümün başlık bilgisi: tarih, sürüm ve kaynak parmak izi ÖLÇÜMDEN gelir. */
export function metaOf(measurement) {
  return {
    date: dateOf(measurement.at),
    version: String(measurement.version || "—"),
    source: provenanceOf(measurement.source),
  };
}

/**
 * Rapor markdown'unu ölçümden üretir (ortak motor: `reportBlocks`).
 */
export function renderReport(markdown, measurement) {
  return renderBlocks(markdown, measurement, { blocks: REPORT_BLOCKS, meta: metaOf(measurement) });
}

/** Raporu yerinde tazeler; sonda bunu JSON'u yazdıktan sonra çağırır. */
export function updateShotReport({
  measurement,
  reportPath = join(ROOT, REPORT_MD),
} = {}) {
  return refreshReport({
    reportPath,
    measurement,
    blocks: REPORT_BLOCKS,
    meta: metaOf(measurement),
  });
}

function argOf(args, name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

function main() {
  const args = process.argv.slice(2);
  const jsonPath = resolve(argOf(args, "--json") || join(ROOT, REPORT_JSON));
  const mdPath = resolve(argOf(args, "--md") || join(ROOT, REPORT_MD));
  const measurement = JSON.parse(readFileSync(jsonPath, "utf8"));
  const result = updateShotReport({ measurement, reportPath: mdPath });
  console.log(`rapor tazelendi: ${result.blocks} otomatik blok · ${result.tokens} yer tutucu → ${result.path}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/tarama/cekim-kipleri.md",
];
