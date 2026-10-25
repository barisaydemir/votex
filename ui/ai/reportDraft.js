/**
 * reportDraft.js — Legacy3DMAG saha raporu TASLAĞI üreticisi (saf).
 *
 * Amaç: yerel asistanın (DTA gerekmez) ölçülen vaka verisinden yazdırılabilir
 * Türkçe rapor taslağı hazırlaması. Taslak bir metin gövdesi + tek dosyalık
 * yazdırılabilir HTML olarak döner; kullanıcı kaydedip Yazdır/PDF alabilir.
 *
 * Uydurma yok: veri olmayan bölüm "veri yok"/"belirtilmedi" der, ölçüm sınırı
 * her taslakta yazılıdır ve operatörün doldurması için alanlar boş bırakılır.
 * Girdi/çıktı saftır (DOM yok, ağ yok) → test edilebilir.
 */

import { buildLegacyDtaCaseBrief } from "../viewer/legacyDtaBridge.js";
import { buildScanChecklist } from "../viewer/legacyFieldReport.js";
import { rankLegacyTargetsForReview } from "../viewer/legacyMergedTargetModel.js";

export const REPORT_DRAFT_TITLE = "Legacy3DMAG Saha Raporu Taslağı";
export const REPORT_DRAFT_FILE_SUFFIX = ".saha-rapor-taslagi.html";

const MAX_FINDINGS = 8;

/**
 * Rapor taslağı üretir.
 * @param {object} context { fieldModel, casePackage, brief, checklist, reportTargetIds, fileName, fingerprint, generatedAt, depthParams, mergeProfile, operator }
 * @param {object} [options] { maxFindings }
 * @returns {{title, generatedAt, fileName, sections: Array<{heading: string, lines: string[]}>, text: string, html: string, findingCount: number, openWarnings: string[]}}
 */
export function buildFieldReportDraft(context = {}, options = {}) {
  const brief = briefOf(context);
  if (!brief) {
    return {
      title: REPORT_DRAFT_TITLE,
      generatedAt: "",
      fileName: String(context.fileName || ""),
      sections: [],
      text: "",
      html: "",
      findingCount: 0,
      openWarnings: [],
      empty: true,
    };
  }

  const checklist = context.checklist || safeChecklist(brief);
  const ranked = rankLegacyTargetsForReview(brief.mergedTargets || []);
  const selectedIds = new Set((context.reportTargetIds || []).map(String));
  const maxFindings = Math.max(1, Math.floor(Number(options.maxFindings) || MAX_FINDINGS));

  // Panel seçimi (state.legacyReportTargetIds) TESPİT kimliklerini tutar; kanonik
  // özet bunları birleşik hedefe çözer (target.inReport). Doğrudan hedef kimliği
  // de kabul edilir; ikisi eşleşmezse inceleme sırasına düşülür.
  const inReportTargetIds = new Set(
    (brief.mergedTargets || []).filter((target) => target.inReport).map((target) => String(target.targetId))
  );
  // Ham modele erişim varsa tespit→hedef üyeliği oradan da çözülür (brief
  // hedefleri yalnız sayı taşır, detectionIds taşımaz).
  const membersByTarget = new Map(
    (context.fieldModel?.mergedTargets || []).map((target) => [
      String(target.targetId),
      (target.detectionIds || []).map(String),
    ])
  );
  const isInReport = (target) => {
    const id = String(target.targetId);
    if (inReportTargetIds.has(id) || selectedIds.has(id)) return true;
    const members = membersByTarget.get(id) || (target.detectionIds || []).map(String);
    return members.some((member) => selectedIds.has(member));
  };
  const hasSelection = selectedIds.size > 0 || inReportTargetIds.size > 0;

  const chosen = hasSelection ? ranked.filter(isInReport) : [];
  // Seçim var ama hiçbir hedefle eşleşmiyorsa inceleme sırasına düşülür ve bu
  // durum bölüm 3'te açıkça yazılır (sessizce "seçili" denmez).
  const usedSelection = chosen.length > 0;
  const findings = (usedSelection ? chosen : ranked).slice(0, maxFindings);

  const generatedAt = String(context.generatedAt || new Date().toISOString());
  const fileName = String(context.fileName || brief.source?.fileName || "—");
  const fingerprint = String(context.fingerprint || brief.source?.fingerprint || "");

  const findingsLines = findings.length
    ? findings.flatMap((target, index) => findingLines(target, brief, index + 1))
    : ["- Ölçülmüş birleşik hedef yok; bulgu bölümü boş bırakıldı."];

  const warnings = (checklist?.items || []).filter((item) => item.status !== "ok");
  const pending = (brief.detections || []).filter((d) => !d.review?.reviewed).length;

  const sections = [
    {
      heading: "1. Künye",
      lines: [
        `Dosya: ${fileName}`,
        `Vaka parmak izi (fingerprint): ${fingerprint || "belirtilmedi"}`,
        `Tarih: ${generatedAt.slice(0, 19).replace("T", " ")}`,
        `Program: VOTEX ${appModeLabel(context)}`,
        `Birleşme profili: ${brief.mergeProfile || "normal"}`,
      ],
    },
    {
      heading: "2. Tarama",
      lines: [
        `Adım: ${brief.scan.stepCount}${brief.scan.matrixLabel ? ` · matris ${brief.scan.matrixLabel}` : ""}`,
        `Tespit: ${brief.scan.detectionCount} · birleşik hedef: ${brief.scan.mergedTargetCount}`,
        brief.depthParams
          ? `Derinlik parametreleri: sensör yüksekliği ${brief.depthParams.sensorHeightM} m · bipolar ${brief.depthParams.bipolarSepFactor} · dipol %${Math.round(Number(brief.depthParams.dipoleBlend || 0) * 100)}`
          : "Derinlik parametreleri: belirtilmedi",
        brief.scan.truncated ? "Not: özet listesi kırpıldı (kanonik limit)." : null,
      ].filter(Boolean),
    },
    {
      heading: "3. Bulgular",
      lines: [
        usedSelection
          ? `Rapora seçilen hedef: ${findings.length} (operatör işaretlemesi)`
          : `Rapora seçili hedef yok; inceleme sırasına göre ilk ${findings.length} hedef yazıldı.`,
        ...findingsLines,
      ],
    },
    {
      heading: "4. Operatör gözlemleri",
      lines: [
        `İncelenen tespit: ${brief.observations?.reviewedCount ?? 0} · raporda: ${brief.observations?.reportCount ?? 0} · not girilen: ${brief.observations?.notesCount ?? 0}`,
        pending ? `Karar bekleyen tespit: ${pending} — doğrulanınca eşik öğrenmesi güncellenir.` : "Karar bekleyen tespit yok.",
        (context.operator?.notes || "").trim() || "Operatör notu: (doldurulacak)",
      ],
    },
    {
      heading: "5. Saha denetimi",
      lines: checklist
        ? [`Sonuç: ${checklist.verdictLabel}`, ...(warnings.length ? warnings.map((item) => `- ${item.text}`) : ["- Denetim maddelerinin tamamı temiz."])]
        : ["Denetim üretilemedi (kapsama verisi yok)."],
    },
    {
      heading: "6. Ölçüm sınırı",
      lines: [
        brief.calibration?.applied
          ? `Derinlik kalibrasyonu uygulandı: ${brief.calibration.mode} · referans ${brief.calibration.referenceDepthM} m / okuma ${brief.calibration.observedM ?? "—"} m · kalite ${brief.calibration.quality || "—"}`
          : "Derinlik kalibrasyonu uygulanmadı — derinlikler model/proxy çıktısıdır.",
        brief.lateralEvidence?.relationCount
          ? `Lateral yanıt adayı: ${brief.lateralEvidence.relationCount} ilişki · en yüksek %${brief.lateralEvidence.maxScorePct}. ${brief.lateralEvidence.disclaimer || ""}`.trim()
          : "Lateral yanıt adayı yok.",
        "Yüzdeler ve derinlikler saha ölçümünden türetilen proxy göstergeleridir; kesin teşhis, kazı kararı veya CAD çıktısı değildir.",
      ],
    },
    {
      heading: "7. Not ve imza",
      lines: [
        "Operatör: ____________________    Tarih: ____________",
        "İkinci gözlemci: ______________    Tarih: ____________",
        "Saha notu: ____________________________________________",
      ],
    },
  ];

  const text = renderText(sections, fileName, generatedAt);
  return {
    title: REPORT_DRAFT_TITLE,
    generatedAt,
    fileName,
    sections,
    text,
    html: renderPrintableHtml({ sections, fileName, fingerprint, generatedAt, context }),
    findingCount: findings.length,
    openWarnings: warnings.map((item) => item.text),
    empty: false,
  };
}

/** Taslak için önerilen dosya adı (yazdırılabilir HTML). */
export function reportDraftFileName(fileName = "", generatedAt = new Date().toISOString()) {
  const base = String(fileName || "legacy.json").replace(/\.[^.]+$/, "").replace(/[^\w\-.]+/g, "_");
  const stamp = String(generatedAt).slice(0, 10) || "tarih";
  return `${base || "legacy"}_${stamp}${REPORT_DRAFT_FILE_SUFFIX}`;
}

/* ── gövde yardımcıları ──────────────────────────────────────────────────── */

function findingLines(target, brief, index) {
  const lines = [
    `- ${index}. ${target.type || "Anomali"} — adımlar ${stepsText(target)} · ${depthText(target)} · güven %${target.confidencePct ?? "—"} · ${target.evidenceCount ?? 0} kanıt · kanıt kalitesi ${target.evidenceQuality || "—"}${target.consistency ? ` · tutarlılık ${target.consistency}` : ""}`,
  ];
  const detections = (brief.detections || []).filter((d) => (target.stepIndices || []).includes(d.stepIndex));
  const reviewed = detections.filter((d) => d.review?.reviewed).length;
  const inReport = detections.filter((d) => d.review?.inReport).length;
  if (detections.length) {
    lines.push(`  Kapsanan tespit: ${detections.length} · incelenen: ${reviewed} · raporda işaretli: ${inReport}`);
  }
  const note = detections.map((d) => d.review?.notePreview).find(Boolean);
  if (note) lines.push(`  Operatör notu: ${note}`);
  if (target.connectorCount) lines.push(`  Yatay bağlantı: ${target.connectorCount} (model onaylı küçük aralıklar)`);
  return lines;
}

function stepsText(target) {
  const steps = Array.isArray(target.stepIndices) ? target.stepIndices.filter((s) => s != null) : [];
  if (!steps.length) return "—";
  const sorted = [...steps].sort((a, b) => a - b);
  return sorted.length > 6 ? `${sorted[0]}–${sorted[sorted.length - 1]} (${sorted.length} adım)` : sorted.join(", ");
}

function depthText(target) {
  const top = Number(target.depthTopM);
  const bottom = Number(target.depthBottomM ?? target.depthTopM);
  // Kanonik özet eksik derinliği 0'a normalize eder; 0 m gerçek bir ölçüm
  // değildir. Sayı uydurmak yerine "derinlik yok" yazılır.
  if (!Number.isFinite(top) || top <= 0) return "derinlik yok";
  const bottomText = Number.isFinite(bottom) && bottom > 0 ? bottom.toFixed(2) : top.toFixed(2);
  return `${top.toFixed(2)}–${bottomText} m`;
}

function renderText(sections, fileName, generatedAt) {
  const head = [
    REPORT_DRAFT_TITLE.toLocaleUpperCase("tr-TR"),
    "=".repeat(REPORT_DRAFT_TITLE.length),
    `Dosya: ${fileName} · Tarih: ${generatedAt.slice(0, 19).replace("T", " ")}`,
    "",
  ];
  const body = sections.flatMap((section) => [
    section.heading.toLocaleUpperCase("tr-TR"),
    "-".repeat(section.heading.length),
    ...section.lines,
    "",
  ]);
  return [...head, ...body].join("\n").trimEnd();
}

function renderPrintableHtml({ sections, fileName, fingerprint, generatedAt, context }) {
  const esc = (value) =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const body = sections
    .map(
      (section) =>
        `<section><h2>${esc(section.heading)}</h2><ul>${section.lines
          .map((line) => `<li>${esc(String(line).replace(/^- /, ""))}</li>`)
          .join("")}</ul></section>`
    )
    .join("\n");
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<title>${esc(REPORT_DRAFT_TITLE)}${fileName ? ` · ${esc(fileName)}` : ""}</title>
<style>
  @page { size: A4 portrait; margin: 14mm; }
  body { margin: 0; padding: 18px 20px; font-family: "Segoe UI", Arial, sans-serif; color: #14202e; background: #fff; font-size: 12px; line-height: 1.45; }
  h1 { font-size: 16px; margin: 0 0 2px; }
  .sub { color: #56657a; font-size: 10.5px; margin-bottom: 10px; }
  h2 { font-size: 12.5px; margin: 12px 0 4px; border-bottom: 1px solid #cdd8e6; padding-bottom: 2px; }
  ul { margin: 0; padding-left: 16px; }
  li { margin: 2px 0; }
  .stamp { margin-top: 14px; border-top: 1px solid #cdd8e6; padding-top: 6px; color: #56657a; font-size: 10px; }
  .print-btn { margin: 0 0 12px; padding: 8px 14px; }
  @media print { .print-btn { display: none; } }
</style>
</head>
<body>
<button class="print-btn" onclick="window.print()">Yazdır / PDF kaydet</button>
<h1>${esc(REPORT_DRAFT_TITLE)}</h1>
<p class="sub">${esc(fileName)}${fingerprint ? ` · fingerprint ${esc(fingerprint.slice(0, 12))}` : ""} · ${esc(generatedAt.slice(0, 19).replace("T", " "))}${context && context.programLabel ? ` · ${esc(context.programLabel)}` : ""}</p>
${body}
<p class="stamp">Bu bir TASLAKTIR: operatör notu, imza ve karar alanları doldurulmalıdır. Sayılar saha ölçümünden; yüzde ve derinlikler proxy göstergesidir.</p>
</body>
</html>`;
}

function briefOf(context = {}) {
  if (context.brief) return context.brief;
  try {
    // Seçim/not girdileri brief'e aktarılır: inReport ve gözlem sayaçları
    // (raporda/not girilen) ancak böyle doğru çıkar.
    return buildLegacyDtaCaseBrief({
      fieldModel: context.fieldModel,
      casePackage: context.casePackage,
      reportTargetIds: context.reportTargetIds,
      observations: context.observations,
      getNotes: context.getNotes,
      mergeProfile: context.mergeProfile,
    });
  } catch {
    return null;
  }
}

function safeChecklist(brief) {
  try {
    return buildScanChecklist({ scan: { droppedCount: 0 }, targets: brief.mergedTargets || [] });
  } catch {
    return null;
  }
}

function appModeLabel(context) {
  return context.programLabel ? String(context.programLabel) : "VotexArtemis";
}
