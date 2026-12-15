#!/usr/bin/env node
/**
 * labelIdentityAudit.mjs — ARŞİVDEKİ etiketler yeniden analizde AYNI tespite
 * dönüyor mu? Ölçer; ölçemiyorsa nedenini yazar.
 *
 * Soru (operatör): CSV dilim yapıları ve füzyon tespitleri artık işaretlenebiliyor;
 * kararlar yeniden analizde yerinde kalıyor mu, yoksa başka bir tespitin üstüne mi
 * biniyor?
 *
 * Veri kaynağı: uygulamanın kendi analiz arşivi (`%APPDATA%\Votex\archive` ve
 * `…\VotexArtemis\archive`) — her vakanın `surface.json`ı ve içindeki
 * `structures.labels` kayıtları.
 *
 * Yöntem (uydurma yok):
 *   · GÖRÜNTÜ (ELIC) etiketi: kayıt ÖLÇÜLEN normalize merkezi taşır; aynı
 *     vakadaki aynı tür yapıların merkezlerine Chebyshev uzaklığı ölçülür.
 *     Eşleme payı `LABEL_MATCH_TOLERANCE` (±0,02) — Rust etiket denetimiyle
 *     (`archive_audit::labeled_structure_decisions…`) AYNI sayı, ikinci eşik yok.
 *   · CSV dilim / füzyon tespiti etiketi: `surface.json` bu iki kaynağın TESPİT
 *     LİSTESİNİ saklamaz (tespitler her analizde yeniden üretilir) — bu yüzden
 *     "aynı tespite döndü" DENEMEZ; kayıt "ölçülemedi" sayılır ve sebep yazılır.
 *     Yalnız kayıt turu (yaz → JSON → normalize → `structureLabelMatch`)
 *     ölçülebilir; o da kimliğin kendini bulduğunu söyler, yeniden analizi DEĞİL.
 *   · Bozuk kayıt (kaynak/parmak izi/merkez/çerçeve eksik) sessizce atılmaz:
 *     ayrı sayılır, eksik alanlar yazılır.
 *   · Eşleme payının ayırt ediciliği: aynı vakadaki aynı tür tespit çiftlerinin
 *     normalize uzaklığı ölçülür; ±0,02 içinde kalan çift = iki tespit tek
 *     etiketle karışabilir (bu sayı YALNIZ ölçümdür, etiket değil).
 *
 * Kullanım:
 *   node scripts/labelIdentityAudit.mjs                 ← arşivleri tara, rapor yaz
 *   node scripts/labelIdentityAudit.mjs --root <dir>    ← tek arşiv kökü
 *   node scripts/labelIdentityAudit.mjs --json          ← özet JSON'u konsola bas
 *
 * Çıktı: reports/label-identity/latest.md · latest.json
 * Çıkış: 0 = rapor yazıldı · 2 = arşiv/vaka yok (rapor yazılmadı).
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  LABEL_MATCH_TOLERANCE,
  normalizeStructureLabel,
  structureLabelAnchor,
  structureLabelMatch,
} from "../ui/viewer/structureLabels.js";

const ROOT = join(import.meta.dirname, "..");

/** Rapor klasörü (repo köküne göre). */
export const REPORT_DIR = join("reports", "label-identity");

/** Vaka arşiv kökleri (varsayılan). */
export function defaultRoots(env = process.env) {
  const appData = env.APPDATA || join(homedir(), "AppData", "Roaming");
  return [join(appData, "Votex", "archive"), join(appData, "VotexArtemis", "archive")];
}

/** Etiket türü → `surface.json` içindeki yapı listesi (Rust denetimiyle aynı). */
export const STRUCTURE_LISTS = Object.freeze({
  chamber: "chambers",
  tunnel: "tunnels",
  metal: "metals",
  water: "waters",
});

/** Karar sözcükleri — raporda tek yerden okunur. */
export const AUDIT_VERDICTS = Object.freeze({
  matched: "aynı tespit",
  lost: "kayıp",
  unmeasured: "ölçülemedi",
  broken: "bozuk kayıt",
});

const num = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const round = (value, digits = 4) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);

/**
 * Bozuk kaydın EKSİK alanları — yalnız teşhis metni için (doğrulama kuralı
 * `normalizeStructureLabel`da; burada ikinci bir kapı yok).
 */
export function missingLabelFields(raw, normalized) {
  if (normalized) return [];
  const record = raw && typeof raw === "object" ? raw : {};
  const missing = [];
  if (!String(record.focusId ?? record.focus_id ?? "").trim()) missing.push("odak kimliği");
  const kind = String(record.kind ?? "").trim();
  if (!STRUCTURE_LISTS[kind]) missing.push("tür");
  const status = String(record.status ?? "").trim();
  if (status !== "confirmed" && status !== "rejected") missing.push("karar");
  const source = String(record.source ?? "").trim();
  if (source && !["csv", "fusion"].includes(source)) missing.push("kaynak");
  if (source) {
    if (!String(record.input ?? "").trim()) missing.push("girdi parmak izi");
    if (num(record.x) === null || num(record.y) === null) missing.push("ölçülen merkez");
    const frame = record.frame;
    const box = frame && typeof frame === "object" ? frame : null;
    const okFrame = box
      && num(box.xMin ?? box.x_min) !== null
      && num(box.xMax ?? box.x_max) !== null
      && num(box.yMin ?? box.y_min) !== null
      && num(box.yMax ?? box.y_max) !== null;
    if (!okFrame) missing.push("ölçüm çerçevesi");
    if (num(record.nx) === null || num(record.ny) === null) missing.push("normalize çapa");
  }
  return missing;
}

/** Aynı tür tespitlerin normalize merkezleri (`structureLabelAnchor` — kartın okuduğu kural). */
export function detectionAnchors(surface, kind) {
  const list = surface?.structures?.[STRUCTURE_LISTS[kind]];
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    const anchor = structureLabelAnchor(kind, item);
    if (anchor.nx === null || anchor.ny === null) continue;
    out.push({ nx: anchor.nx, ny: anchor.ny });
  }
  return out;
}

/** Chebyshev uzaklığı (eşleme payı iki eksende ayrı sınanır — Rust kuralı). */
export function anchorDistance(a, b) {
  if (!a || !b) return null;
  const dx = Math.abs(Number(a.nx) - Number(b.nx));
  const dy = Math.abs(Number(a.ny) - Number(b.ny));
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  return Math.max(dx, dy);
}

/**
 * Bir vakanın etiketleri + aynı tür tespit çiftlerinin uzaklıkları.
 *
 * @param {Object} surface — `surface.json` içeriği
 * @param {string} caseId
 * @param {number} [tolerance]
 */
export function auditCase(surface, caseId = "", tolerance = LABEL_MATCH_TOLERANCE) {
  const rawLabels = Array.isArray(surface?.structures?.labels) ? surface.structures.labels : [];
  const rows = [];
  for (const raw of rawLabels) {
    const record = normalizeStructureLabel(raw);
    const source = String(raw?.source ?? "").trim();
    const base = {
      caseId,
      focusId: String(raw?.focusId ?? raw?.focus_id ?? "").trim(),
      kind: String(raw?.kind ?? "").trim(),
      status: String(raw?.status ?? "").trim(),
      source: source || "image",
      at: String(raw?.at ?? "").trim(),
      distance: null,
      roundTrip: null,
      reason: "",
    };
    if (!record) {
      rows.push({
        ...base,
        verdict: "broken",
        reason: `sözleşmeyi taşımıyor: ${missingLabelFields(raw, record).join(", ") || "geçersiz kayıt"}`,
      });
      continue;
    }
    if (record.source) {
      // CSV/füzyon tespiti: arşiv tespit listesini saklamıyor → "aynı tespit"
      // denemez. Kayıt turu ölçülebilir (yaz → oku → eşle).
      const reread = normalizeStructureLabel(JSON.parse(JSON.stringify(record)));
      const self = structureLabelMatch([reread], {
        source: record.source,
        kind: record.kind,
        input: record.input,
        x: record.x,
        y: record.y,
        frame: record.frame,
      }, tolerance);
      rows.push({
        ...base,
        verdict: "unmeasured",
        roundTrip: !!self,
        reason: "tespit listesi arşivde saklanmıyor (yeniden analizde üretilir)",
      });
      continue;
    }
    if (record.nx === null || record.ny === null) {
      rows.push({ ...base, verdict: "unmeasured", reason: "kayıtta ölçülmüş konum yok" });
      continue;
    }
    const anchors = detectionAnchors(surface, record.kind);
    let best = null;
    for (const anchor of anchors) {
      const distance = anchorDistance({ nx: record.nx, ny: record.ny }, anchor);
      if (distance !== null && (best === null || distance < best)) best = distance;
    }
    rows.push({
      ...base,
      verdict: best !== null && best <= tolerance ? "matched" : "lost",
      distance: round(best),
      reason: best === null
        ? "aynı türde konumu ölçülmüş yapı yok"
        : best <= tolerance
          ? `en yakın aynı tür yapı ${round(best)} ≤ ${tolerance}`
          : `en yakın aynı tür yapı ${round(best)} > ${tolerance}`,
    });
  }

  // Eşleme payının ayırt ediciliği: aynı tür çiftlerin uzaklıkları.
  const pairs = [];
  let pairCount = 0;
  let withinTolerance = 0;
  let withinDouble = 0;
  let minPair = null;
  for (const kind of Object.keys(STRUCTURE_LISTS)) {
    const anchors = detectionAnchors(surface, kind);
    for (let i = 0; i < anchors.length; i++) {
      for (let j = i + 1; j < anchors.length; j++) {
        const distance = anchorDistance(anchors[i], anchors[j]);
        if (distance === null) continue;
        pairCount += 1;
        if (minPair === null || distance < minPair) minPair = distance;
        if (distance <= tolerance) withinTolerance += 1;
        if (distance <= tolerance * 2) {
          withinDouble += 1;
          pairs.push({ kind, distance: round(distance) });
        }
      }
    }
  }
  return { caseId, rows, separation: { pairCount, withinTolerance, withinDouble, minPair: round(minPair), pairs } };
}

/**
 * Kökleri tarar. Bozuk `surface.json` atlanır ama sayılır (sessiz yutma yok).
 */
export function auditArchive({ roots = [], deps = {} } = {}) {
  const exists = deps.exists || existsSync;
  const read = deps.read || readFileSync;
  const list = deps.list || readdirSync;
  const stat = deps.stat || statSync;
  let newestCaseAt = null;
  const perRoot = [];
  const rows = [];
  const separation = [];
  let cases = 0;
  for (const root of roots) {
    let rootCases = 0;
    const brokenCases = [];
    if (root && exists(root)) {
      for (const id of list(root)) {
        const path = join(root, id, "surface.json");
        if (!exists(path)) continue;
        rootCases += 1;
        try {
          const mtime = stat(path)?.mtimeMs;
          if (Number.isFinite(mtime) && (newestCaseAt === null || mtime > newestCaseAt)) newestCaseAt = mtime;
          const surface = JSON.parse(read(path, "utf-8"));
          const result = auditCase(surface, id);
          cases += 1;
          rows.push(...result.rows);
          separation.push(result.separation);
        } catch {
          brokenCases.push(id);
        }
      }
    }
    perRoot.push({ root, cases: rootCases, broken: brokenCases });
  }
  return { cases, perRoot, rows, separation, newestCaseAt };
}

/**
 * Raporun zaman damgası VERİDEN gelir (yeniden koşum aynı baytları yazsın):
 * en yeni etiket anı, yoksa en yeni `surface.json` yazma anı. Duvar saati
 * kullanılmaz — ikinci koşum metni değiştirmez.
 *
 * @param {{rows?:Array, newestCaseAt?:number|null}} input
 * @returns {string|null} ISO damga ya da veri yoksa null
 */
export function reportStamp({ rows = [], newestCaseAt = null } = {}) {
  let newest = Number.isFinite(newestCaseAt) ? newestCaseAt : null;
  for (const row of rows) {
    const at = Date.parse(String(row?.at ?? ""));
    if (Number.isFinite(at) && (newest === null || at > newest)) newest = at;
  }
  return newest === null ? null : new Date(newest).toISOString();
}

/** Ölçümlerden hüküm — hiçbir sayı burada uydurulmaz. */
export function auditVerdict({ rows = [], separation = [], cases = 0 } = {}) {
  const counts = { matched: 0, lost: 0, unmeasured: 0, broken: 0 };
  const bySource = { image: 0, csv: 0, fusion: 0 };
  const roundTrip = { ok: 0, fail: 0 };
  for (const row of rows) {
    counts[row.verdict] = (counts[row.verdict] || 0) + 1;
    bySource[row.source] = (bySource[row.source] || 0) + 1;
    if (row.roundTrip === true) roundTrip.ok += 1;
    if (row.roundTrip === false) roundTrip.fail += 1;
  }
  const detectionLabels = (bySource.csv || 0) + (bySource.fusion || 0);
  const detectionRows = rows.filter((row) => row.source === "csv" || row.source === "fusion");
  const detectionMeasured = detectionRows.filter(
    (row) => row.verdict === "matched" || row.verdict === "lost",
  ).length;
  // Tek vaka ölçümü de verilebilir (dizi ya da tek nesne) — ikinci hesap yok.
  const sepList = Array.isArray(separation) ? separation : separation ? [separation] : [];
  const pairs = sepList.reduce((sum, s) => sum + s.pairCount, 0);
  const within = sepList.reduce((sum, s) => sum + s.withinTolerance, 0);
  const withinDouble = sepList.reduce((sum, s) => sum + s.withinDouble, 0);
  const mins = sepList.map((s) => s.minPair).filter((v) => Number.isFinite(v));
  const claim = detectionMeasured > 0
    ? {
        status: "measured",
        text: `CSV/füzyon etiketlerinin ${detectionMeasured}/${detectionLabels} tanesi arşivdeki tespit listesinde bulundu.`,
      }
    : detectionLabels === 0
      ? {
          status: "unmeasured",
          text: "ÖLÇÜLEMEDİ — arşivde CSV dilim / füzyon tespiti etiketi yok (0).",
        }
      : {
          status: "unmeasured",
          text: `ÖLÇÜLEMEDİ — ${detectionLabels} etiket var ama arşiv tespit listesini saklamıyor; yeniden analiz çıktısı olmadan "aynı tespite döndü" denemez.`,
        };
  return {
    cases,
    labels: rows.length,
    bySource,
    counts,
    detectionLabels,
    detectionMeasured,
    roundTrip,
    claim,
    separation: {
      pairs,
      withinTolerance: within,
      withinDouble,
      minPair: mins.length ? round(Math.min(...mins)) : null,
    },
  };
}

const verdictText = (verdict) => AUDIT_VERDICTS[verdict] || verdict;

/** Rapor metni — tüm sayılar `auditVerdict`ten gelir. */
export function reportMarkdown({ verdict, perRoot = [], rows = [], roots = [], generatedAt = "" } = {}) {
  const v = verdict || auditVerdict({});
  const lines = [
    "# Etiket → tespit dönüşü denetimi",
    "",
    generatedAt ? `Ölçüm: ${generatedAt}` : "",
    `Veri: ${(roots || []).join(" · ") || "(kök verilmedi)"}`,
    "",
    "## Hüküm",
    "",
    `**${v.claim.text}**`,
    "",
    `- vaka: **${v.cases}** · etiket: **${v.labels}**`,
    `- kaynak: GÖRÜNTÜ ${v.bySource.image || 0} · CSV ${v.bySource.csv || 0} · füzyon ${v.bySource.fusion || 0}`,
    `- sonuç: aynı tespit ${v.counts.matched || 0} · kayıp ${v.counts.lost || 0} · ölçülemedi ${v.counts.unmeasured || 0} · bozuk kayıt ${v.counts.broken || 0}`,
    v.detectionLabels
      ? `- CSV/füzyon kayıt turu (yaz → oku → eşle): ${v.roundTrip.ok}/${v.detectionLabels} bulundu`
      : "",
    "",
    "## Etiketler",
    "",
    ...(rows.length
      ? [
          "| Vaka | Odak | Kaynak | Karar | Mesafe | Hüküm | Gerekçe |",
          "| --- | --- | --- | --- | --- | --- | --- |",
          ...rows.map(
            (row) =>
              `| ${row.caseId} | ${row.focusId || "(kimliksiz)"} | ${row.source} | ${row.status || "—"} | ${row.distance === null ? "—" : row.distance} | ${verdictText(row.verdict)} | ${row.reason} |`,
          ),
        ]
      : ["Arşivde etiket yok — ölçülecek karar bulunamadı."]),
    "",
    "## CSV dilim ve füzyon etiketleri",
    "",
    v.claim.status === "measured"
      ? "Her etiket, arşivdeki tespit listesindeki aynı tür tespitle ölçülen merkez (±0,02) ve girdi parmak izi üzerinden eşlendi."
      : "Bu denetim, etiketin yazıldığı tespitin yeniden analizde aynı yerde çıkıp çıkmadığını ancak iki veri varsa söyleyebilir: (1) kayıtlı etiket, (2) yeniden analizin ürettiği tespit listesi. `surface.json` yalnız ELIC yapılarını saklar; CSV dilim ve füzyon tespitleri her koşumda yeniden üretilir — yani **tespit listesi arşivde saklanmıyor**. Bu yüzden bugünkü koşumda **hüküm verilmedi** — \"kayıp\" da denmedi.",
    "",
    "Ölçüm için gereken: etiketin yazıldığı tespitin ölçülen kimliği (kaynak · girdi parmak izi · tür · merkez · çerçeve) arşivde tutulmalı ya da denetim, yeniden analizin tespit listesiyle birlikte koşmalı. Kimlik sözleşmesi tam da bunu taşıyor (`detectionIdentity` → `structures.labels`); eksik olan, tespit listesinin arşivde bırakılmaması.",
    "",
    "Bu kayıtlar Rust etiketli sınamasında (`labeled_structure_decisions…`) `source` dolu oldukları için ayrı sayılır ve AUC'ye KATILMAZ — yani bugün yalnız insan kararı olarak duruyorlar; sınıflandırma eşiği onlardan türetilmiyor.",
    "",
    "## Eşleme payının ayırt ediciliği",
    "",
    `- aynı tür tespit çifti: **${v.separation.pairs}**`,
    `- ±${LABEL_MATCH_TOLERANCE} içinde kalan çift: **${v.separation.withinTolerance}** (iki tespit tek etiketle karışabilir)`,
    `- ±${LABEL_MATCH_TOLERANCE * 2} içinde kalan çift: ${v.separation.withinDouble}`,
    `- en yakın çift uzaklığı: ${v.separation.minPair === null ? "—" : v.separation.minPair}`,
    "",
    "Bu sayı yalnız gerçek arşiv geometrisinden ölçülür; \"tespit doğru\" demek değildir, eşleme payının iki tespiti ayırıp ayıramadığını söyler.",
    "",
    "## Arşiv taraması",
    "",
    ...(perRoot.length
      ? perRoot.map(
          (p) => `- ${p.root}: ${p.cases} vaka${p.broken.length ? ` · bozuk surface.json: ${p.broken.join(", ")}` : ""}`,
        )
      : ["- (kök taranmadı)"]),
    "",
  ];
  const trimmed = [...lines];
  while (trimmed.length && String(trimmed[trimmed.length - 1]).trim() === "") trimmed.pop();
  return trimmed.join("\n");
}

function printHelp() {
  console.log(
    "Kullanım: node scripts/labelIdentityAudit.mjs [--root <arşiv>]... [--json]\n" +
      "  Arşivdeki yapı etiketlerini okur, her birinin hâlâ aynı tespite dönüp\n" +
      "  dönmediğini ölçer; ölçülemeyeni \"ölçülemedi\" diye yazar ve rapor üretir.",
  );
}

function main() {
  const argv = process.argv.slice(2);
  const roots = [];
  let jsonOut = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--root") roots.push(argv[++i] ?? "");
    else if (a === "--json") jsonOut = true;
    else if (a === "-h" || a === "--help") return printHelp();
    else {
      console.error(`❌ Bilinmeyen argüman: ${a}`);
      printHelp();
      process.exit(1);
    }
  }
  const scanRoots = roots.filter(Boolean).length ? roots.filter(Boolean) : defaultRoots();
  const { cases, perRoot, rows, separation, newestCaseAt } = auditArchive({ roots: scanRoots });

  if (!cases) {
    console.error("❌ Arşivde vaka bulunamadı — denetim yapılmadı.");
    console.error(`   taranan kökler: ${scanRoots.join(" · ")}`);
    process.exit(2);
  }

  const verdict = auditVerdict({ rows, separation, cases });
  const at = reportStamp({ rows, newestCaseAt });
  const generatedAt = at
    ? new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeStyle: "short" }).format(new Date(at))
    : "";
  const dir = join(ROOT, REPORT_DIR);
  mkdirSync(dir, { recursive: true });
  const measurement = { at: at ?? undefined, generatedAt, roots: scanRoots, perRoot, verdict, rows };
  writeSectionsReport({
    reportPath: join(dir, "latest.md"),
    jsonPath: join(dir, "latest.json"),
    measurement,
    lines: reportMarkdown({ verdict, perRoot, rows, roots: scanRoots, generatedAt }).split("\n"),
  });

  console.log("🏷️  Etiket → tespit dönüşü denetimi");
  console.log(`   vaka: ${cases} · etiket: ${verdict.labels}`);
  console.log(`   kaynak: GÖRÜNTÜ ${verdict.bySource.image || 0} · CSV ${verdict.bySource.csv || 0} · füzyon ${verdict.bySource.fusion || 0}`);
  console.log(`   sonuç: aynı tespit ${verdict.counts.matched} · kayıp ${verdict.counts.lost} · ölçülemedi ${verdict.counts.unmeasured} · bozuk ${verdict.counts.broken}`);
  console.log(`   ${verdict.claim.text}`);
  console.log(`   rapor: ${join(dir, "latest.md")}`);
  if (jsonOut) console.log(JSON.stringify({ verdict, perRoot }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
import { writeSectionsReport } from "./reportBlocks.mjs";

/**
 * BİLDİRİM — bu betiğin yazdığı rapor yolları (çalışma alanına göre).
 * Keşif dosya adı tahmini yapmaz: `reportRegistry.discoverProbeReports`
 * yalnız bu listeyi okur. Yeni bir rapor yazacaksan yolu BURAYA ekle.
 */
export const REPORT_PATHS = [
  "reports/label-identity/latest.md",
];
