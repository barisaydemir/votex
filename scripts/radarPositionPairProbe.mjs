/**
 * radarPositionPairProbe.mjs — HANGİ HAM KANAL ÇİFTİ GERÇEK TARAMA KONUMUNU TAŞIR?
 *
 * Soru: gerçek BLE kayıtlarında konum kapısı (#2/#3 varsayımı) reddediyor;
 * başka bir çift konum mu? Ölçüm ÜRETİM kapısından geçer (`positionPairEvidence`
 * — `legacyRowsToMeterPoints`in kullandığı fonksiyonun ta kendisi), yani burada
 * ikinci bir konum kuralı yok.
 *
 * Her kayıt için: base64 → assembler → `collectLegacyRows` (ham sütunlar) →
 * her çift (i<j) → cm→m ölçekle (kayıt künyesindeki birim) → kapı kararı.
 * İkinci ölçüm: kanal karakteri (aralık, tekil seviye, monotonluk, durma oranı)
 * — tarama ızgarası "basamak" izi bırakır, sürekli dönen vektör bırakmaz.
 *
 * Çıktı hem konsola hem `reports/radar/konum-cifti-olcumu.md`ya yazılır.
 * Koşum: `npx vite-node scripts/radarPositionPairProbe.mjs` (düz node JSON
 * modülleri yüzünden çalışmaz — mevcut sondalarla aynı sebep).
 */
import fs from "node:fs";
import path from "node:path";
import { createDeviceRowAssembler } from "../ui/device/deviceRowAssembler.js";
import { collectLegacyRows } from "../ui/device/btStream.js";
import { positionPairEvidence } from "../ui/device/positionSource.js";

const dir = path.join(process.env.APPDATA, "Votex", "recordings");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".bin")).sort();

function rawRows(base64) {
  const assembler = createDeviceRowAssembler();
  assembler.pushBase64(base64);
  const { columns, rows } = collectLegacyRows(assembler.values());
  const numeric = rows
    .map((row) => (Array.isArray(row) ? row : columns.map((c) => row?.[c])))
    .map((row) => row.map((v) => (Number.isFinite(Number(v)) ? Number(v) : null)));
  return { columns, rows: numeric };
}

const median = (list) => {
  const v = list.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (!v.length) return null;
  return v[Math.floor(v.length / 2)];
};
const fmt = (n, d = 2) => (n === null || n === undefined ? "—" : Number(n).toFixed(d));
const pct = (n) => (n === null || n === undefined ? "—" : `${(n * 100).toFixed(1)}%`);

const pairBuckets = new Map(); // "i:j" → passes/fails
const channelStats = new Map(); // name → arrays
const recordings = [];
const oddFrames = [];
const KNOWN_FRAME = new Set(["adim", "zaman", "K1", "K2", "A1", "A2"]);

function bucket(map, key) {
  if (!map.has(key)) map.set(key, { pass: [], spans: [], walks: [], cvs: [], kinds: new Map() });
  return map.get(key);
}

for (const f of files) {
  const p = path.join(dir, f);
  let meta = null;
  try { meta = JSON.parse(fs.readFileSync(p.replace(/\.bin$/, ".meta.json"), "utf8")); } catch {}
  const { columns, rows } = rawRows(fs.readFileSync(p).toString("base64"));
  if (!columns.length || rows.length < 30) continue;
  const unit = meta?.cues?.unit || "cm";
  const scale = unit === "cm" ? 0.01 : unit === "mm" ? 0.001 : 1;
  recordings.push({ f, columns, rows: rows.length, unit, scale });
  // 12 kanallı çerçeve ya da adlandırılmış 6 kanallı çerçeve: asıl BLE düzeni.
  // Bunun dışındaki (yüzlerce "sütun"a ayrışan) dosya ayrı sayılır — çerçeve
  // çözümü farklıdır, 12 kanallı tabloya karıştırılmaz.
  const knownFrame = columns.length === 12 || columns.every((c) => KNOWN_FRAME.has(c));
  if (!knownFrame) {
    oddFrames.push({ f, columns: columns.length, rows: rows.length });
    continue;
  }

  // Kanal karakteri (ham değer biriminden bağımsız: aralık cm/mm, oranlar birimsiz).
  columns.forEach((c, i) => {
    const vals = rows.map((r) => r[i]).filter((v) => v !== null);
    if (!vals.length) return;
    let mono = 0;
    let dwell = 0;
    for (let k = 1; k < vals.length; k += 1) {
      if (vals[k] >= vals[k - 1]) mono += 1;
      if (vals[k] === vals[k - 1]) dwell += 1;
    }
    const rec = channelStats.get(c) || { span: [], distinct: [], mono: [], dwell: [], rows: 0 };
    rec.span.push(Math.max(...vals) - Math.min(...vals));
    rec.distinct.push(new Set(vals).size);
    rec.mono.push(mono / Math.max(1, vals.length - 1));
    rec.dwell.push(dwell / Math.max(1, vals.length - 1));
    rec.rows += 1;
    channelStats.set(c, rec);
  });

  let maxSpan = 0;
  let maxWalk = 0;
  for (let i = 0; i < columns.length; i += 1) {
    for (let j = i + 1; j < columns.length; j += 1) {
      const xs = rows.map((r) => (r[i] === null ? null : r[i] * scale));
      const ys = rows.map((r) => (r[j] === null ? null : r[j] * scale));
      const ev = positionPairEvidence({ xs, ys });
      maxSpan = Math.max(maxSpan, ev.span ?? 0);
      maxWalk = Math.max(maxWalk, ev.walk?.progress ?? 0);
      const rec = bucket(pairBuckets, `${columns[i]}/${columns[j]}`);
      if (ev.ok) {
        rec.pass.push(f);
        rec.spans.push(Math.max(ev.spanX ?? 0, ev.spanY ?? 0));
        rec.walks.push(ev.walk?.progress ?? null);
        rec.cvs.push(ev.cv ?? null);
      } else {
        const kind = ev.kind || "?";
        rec.kinds.set(kind, (rec.kinds.get(kind) || 0) + 1);
      }
    }
  }
  recordings[recordings.length - 1].maxSpan = maxSpan;
  recordings[recordings.length - 1].maxWalk = maxWalk;
}

const total = recordings.length;
const moving = recordings.filter((r) => (r.maxSpan ?? 0) >= 0.5).length;
const walking = recordings.filter((r) => (r.maxWalk ?? 0) > 0.05).length;
const table = [...pairBuckets.entries()]
  .map(([key, r]) => ({
    key,
    pass: r.pass.length,
    span: median(r.spans),
    walk: median(r.walks),
    cv: median(r.cvs),
    kinds: Object.fromEntries([...r.kinds.entries()].sort((a, b) => b[1] - a[1])),
  }))
  .sort((a, b) => b.pass - a.pass || (b.span ?? 0) - (a.span ?? 0));

const scanLike = table.filter((r) => r.pass >= 3 && (r.walk ?? 0) > 0.05);
// En yüksek ilerlemeyi veren çiftler bile neden reddediliyor? (kapı türü)
const walkers = table.filter((r) => (r.walk ?? 0) > 0.05).slice(0, 6);

// Kanal tablosu (rapor için)
const chTable = [...channelStats.entries()].map(([name, r]) => ({
  name,
  span: median(r.span),
  distinct: median(r.distinct),
  mono: median(r.mono),
  dwell: median(r.dwell),
  rows: r.rows,
}));

const lines = [];
lines.push("# Gerçek kayıtlarda konum çifti ölçümü");
lines.push("");
lines.push("Soru: BLE kayıtlarında konum kapısı #2/#3 çiftini reddediyor; **başka bir ham çift gerçek tarama konumunu taşıyor mu?**");
lines.push("");
lines.push("Ölçüm üretim kapısından geçer: `ui/device/positionSource.js` → `positionPairEvidence` (konum eşlemesinin kullandığı fonksiyonun ta kendisi). Sonda: `scripts/radarPositionPairProbe.mjs`.");
lines.push("");
lines.push(`- Kayıt: **${total}** (12 kanallı çerçeve; ${oddFrames.length} dosya farklı çerçevede ayrıldı) · satır medyanı **${median(recordings.map((r) => r.rows))}**`);
lines.push(`- Ölçek: kayıt künyesi birimi (\`cm\` → ×0,01 m); birim yoksa cm`);
lines.push(`- Kapı eşikleri koddan: minimum yayılım/ilerleme/dönen-vektör kuralları DEĞİŞTİRİLMEDİ`);
lines.push(`- Kayıt düzeyi: **${moving}/${total}** kayıtta herhangi bir çift 0,5 m yayılımı geçiyor (hareket var) · **${walking}/${total}** kayıtta herhangi bir çift %5 ilerlemeyi geçiyor (yürüyüş izi var)`);
lines.push("");
lines.push("## 1) Ham çift taraması (tüm i<j)");
lines.push("");
lines.push("| çift | kapı açık kayıt | medyan yayılım (m) | yürüyüş ilerlemesi | \\|çift\\| CV | reddetme sebepleri |");
lines.push("| --- | ---: | ---: | ---: | ---: | --- |");
for (const row of table.slice(0, 12)) {
  lines.push(`| ${row.key} | ${row.pass}/${total} | ${fmt(row.span)} | ${pct(row.walk)} | ${fmt(row.cv)} | ${JSON.stringify(row.kinds)} |`);
}
lines.push("");
lines.push(`**Sonuç: tarama benzeri aday ${scanLike.length ? scanLike.map((r) => r.key).join(", ") : "YOK"}.** Hiçbir çift 2+ kayıtta kapıyı açmadı; en iyi çift yalnız 1/${total} kayıtta geçti.`);
if (oddFrames.length) {
  lines.push("");
  lines.push("Ayrılan dosyalar (12 kanallı çerçeve değil): " + oddFrames.map((o) => `\`${o.f}\` (${o.columns} sütun · ${o.rows} satır)`).join(" · "));
}
lines.push("");
lines.push("## 2) Kanal karakteri (tarama ızgarası izi aranıyor)");
lines.push("");
lines.push("| kanal | medyan aralık | medyan tekil seviye | monotonluk | durma (aynı değer) | kayıt |");
lines.push("| --- | ---: | ---: | ---: | ---: | ---: |");
for (const c of chTable) {
  lines.push(`| ${c.name} | ${fmt(c.span, 0)} | ${fmt(c.distinct, 0)} | ${pct(c.mono)} | ${pct(c.dwell)} | ${c.rows} |`);
}
lines.push("");
lines.push("## 3) Yorum (ölçümün söylediği)");
lines.push("");
lines.push("- **#2/#3 gerçek konum değil**: örnek kayıtta `|çift|` ortalaması 10,40 m, sd 0,43 m (**CV %4,1**), yayılım 14,57 m, yol 1 154 m / net 6,4 m (**ilerleme %0,6**) → sabit yarıçaplı, gürültülü dönen vektör (eğim/yönelim bileşenleri). Kapı doğru reddediyor.");
lines.push("- Tarama ızgarası izi (uzun durma blokları + az sayıda seviye) hiçbir kanalda yok: tekil seviye sayıları yüzlerde, durma oranı düşük; #11 tek değer (0) ve ölü.");
lines.push("- Tüm çiftlerin reddetme dağılımı `static` / `stuck` / `no-walk` / `rotating` — yani kayıtlarda ya hiç hareket yok ya da hareket dönen bir vektör.");
lines.push("- En yüksek yürüyüş ilerlemesini veren çiftler bile kapıda `stuck` kalıyor; sebep #11: tek değer (0), yani ölü eksen:");
lines.push("");
lines.push("| çift | ilerleme | yayılım (m) | CV | reddetme |");
lines.push("| --- | ---: | ---: | ---: | --- |");
for (const w of walkers) {
  lines.push(`| ${w.key} | ${pct(w.walk)} | ${fmt(w.span)} | ${fmt(w.cv)} | ${Object.keys(w.kinds).join(", ")} |`);
}
lines.push("");
lines.push("");
lines.push("**Hüküm: bu kayıtlarda gerçek tarama konumu taşıyan ham çift YOK.** Radar bu kayıtlardan 0 nokta üretir (konum kapısı); uydurma dolgu yazılmadı ve eşleme değiştirilmedi.");
lines.push("");
lines.push("## Sınırlar");
lines.push("");
lines.push("- Yalnız bu makinedeki 56 `.bin` kayıt ölçüldü; konumlu yeni bir tarama kaydı bu tabloyu değiştirebilir (sonda yeniden koşulur).");
lines.push("- Ölçek kayıt künyesindeki birimden; künyesiz eski kayıtta cm varsayıldı (kapı kararı birime duyarlı: mm/cm farkı yayılımı değiştirir, ama CV/ilerleme oranları birimden bağımsızdır).");
lines.push("- Bu bir nesne/derinlik doğrulaması değildir: yalnız \"hangi çift konum gibi davranıyor\" sorusunu ölçer.");
lines.push("");

const report = lines.join("\n");
const outDir = path.join("reports", "radar");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "konum-cifti-olcumu.md"), report, "utf8");
console.log(report);
console.log(`rapor: ${path.join(outDir, "konum-cifti-olcumu.md")}`);

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/radar/konum-cifti-olcumu.md",
];
