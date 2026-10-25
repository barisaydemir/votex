/**
 * localAssistant.js — DTA'sız yerel asistan çekirdeği.
 *
 * Neden: VotexArtemis DTA'yı paketlemez ve makinede kurulu DTA olmayabilir.
 * Bu modül aynı sohbet yüzeyini DTA'sız da çalıştırır: soruyu sahadaki
 * ÖLÇÜLMÜŞ veriden (kanonik vaka özeti + yerel denetim + hesap motoru durumu)
 * yanıtlar. Hiçbir şey uydurmaz: veri yoksa "yok" der, ölçüt yoksa sınırını
 * söyler ve hangi kaynağı kullandığını listeler.
 *
 * Girdi/çıktı saftır (DOM yok, ağ yok) → test edilebilir. Yanıt üretirken
 * mevcut tek kaynakları yeniden kullanır:
 *   - buildLegacyDtaCaseBrief      → kanonik vaka özeti (ui/viewer/legacyDtaBridge.js)
 *   - buildScanChecklist           → kapsama/karar denetimi (ui/viewer/legacyFieldReport.js)
 *   - findSimilarReviewedCases     → arşiv karşılaştırması (karar geçmişi verilirse)
 *   - rankLegacyTargetsForReview   → panel/ray ile AYNI inceleme sırası
 *
 * Hesap motoru (VotexProb/VPE) hakkındaki gerçek: motor kararları
 * (boşluk/derinlik/bağlantı/metal) GÖRÜNTÜ/CSV hattında üretilir
 * (src-tauri/src/structures/prob_apply.rs). LEGACY3DMAG vakası için bu modül
 * yerel ölçümleri yorumlar ve motorun durumunu/etiketini dürüstçe bildirir.
 */

import { buildLegacyDtaCaseBrief } from "../viewer/legacyDtaBridge.js";
import { buildScanChecklist } from "../viewer/legacyFieldReport.js";
import { findSimilarReviewedCases } from "../viewer/legacyReviewedCaseSearch.js";
import { rankLegacyTargetsForReview } from "../viewer/legacyMergedTargetModel.js";
import { buildFieldReportDraft, reportDraftFileName } from "./reportDraft.js";

export const LOCAL_ASSISTANT_PROVIDER = "local";
export const DTA_PROVIDER = "dta";

/** Ölçüm/proxy sınırı — her ölçüte dayalı yanıtta görünür. */
export const PROXY_NOTE =
  "Sayılar saha ölçümünden; yüzde ve derinlikler proxy göstergesidir, kesin teşhis değildir.";

/**
 * Sohbet yüzeyinin hangi sağlayıcıyla yanıt vereceği (saf).
 * DTA bağlıysa DTA kazanır — yerel asistan onun yerini almaz, yalnız boşluğu
 * doldurur (özellik kaybı yok).
 */
export function assistantProviderFor({ dtaOnline = false } = {}) {
  return dtaOnline ? DTA_PROVIDER : LOCAL_ASSISTANT_PROVIDER;
}

/** Panel durum satırı (saf). */
export function localAssistantStatus({ ready = false } = {}) {
  return ready
    ? { state: "local", text: "Yerel asistan · ölçüm verisinden" }
    : { state: "off", text: "Vaka verisi yok — LEGACY3DMAG JSON analiz edin" };
}

/** Vaka özeti üretilebiliyor mu (yani asistanın konuşacak verisi var mı). */
export function localAssistantReady(context = {}) {
  return !!caseBriefOf(context);
}

/** Soru → niyet eşlemesi (deterministik; TR karakterlere duyarsız). */
export function detectIntent(question = "") {
  const q = fold(question);
  if (!q) return "help";
  if (/\b(motor|vpe|votexprob|prob|hesap motoru)\b/.test(q)) return "engine";
  // "raporu kaydet" hem rapor hem kaydet içerir → önce kaydet niyeti
  if (/(rapor|taslak).*(kaydet|yazdir|pdf|disa aktar)|(kaydet|yazdir).*(rapor|taslak)/.test(q)) return "report-save";
  if (/(rapor|taslak|tutanak|pdf)/.test(q)) return "report";
  if (/(derinlik|kac metre|metre derin|ne kadar derin)/.test(q)) return "depth";
  if (/(kalibrasyon|saha kazigi|scale|olcek)/.test(q)) return "calibration";
  if (/(ne yapmali|oner|tavsiye|sirada|sonraki|oncelik|once ne)/.test(q)) return "advice";
  if (/(arsiv|benzer|gecmis vaka|karsilastir)/.test(q)) return "archive";
  if (/(guven|kanit|tutarlilik|yuzde)/.test(q)) return "confidence";
  if (/(ozet|tumu|hepsi|genel|durum|rapor)/.test(q)) return "summary";
  if (/(hedef|tespit|bulgu|anomali)/.test(q)) return "target";
  return "help";
}

/**
 * Yerel yanıt planı (saf).
 * @param {string} question
 * @param {object} context  { fieldModel, casePackage, selectedTargetId, engine, reviewedHistory, checklist }
 * @returns {{provider: string, intent: string, text: string, sources: string[], limited: boolean}}
 */
export function planLocalAnswer(question, context = {}) {
  const brief = caseBriefOf(context);
  if (!brief) {
    return {
      provider: LOCAL_ASSISTANT_PROVIDER,
      intent: "empty",
      limited: true,
      sources: [],
      text: [
        "Yerel asistan vaka verisi bulamadı.",
        "GÖRÜNTÜ panelleri bu programda yok; LEGACY3DMAG sekmesinden JSON dik çekimini veya CSV/DAT ölçümünü açın, ardından özet/derinlik/hedef sorularını yanıtlayabilirim.",
      ].join("\n"),
    };
  }

  const intent = detectIntent(question);
  const ctx = { brief, ...context };
  switch (intent) {
    case "report":
    case "report-save": {
      const draft = buildFieldReportDraft(ctx);
      const plan = answer(ctx, intent, draft.text || "Rapor taslağı üretilemedi — vaka verisi yetersiz.");
      plan.attachment = {
        kind: "report",
        html: draft.html,
        fileName: reportDraftFileName(ctx.fileName || brief.source?.fileName, draft.generatedAt),
      };
      if (intent === "report") {
        plan.text = `${plan.text}\n\nKaydetmek/yazdırmak için "raporu kaydet" yazın (yazdırılabilir HTML olarak kaydedilir).`;
      }
      return plan;
    }
    case "engine":
      return answer(ctx, intent, engineText(context));
    case "depth":
      return answer(ctx, intent, depthText(ctx));
    case "calibration":
      return answer(ctx, intent, calibrationText(ctx));
    case "advice":
      return answer(ctx, intent, adviceText(ctx));
    case "archive":
      return answer(ctx, intent, archiveText(ctx));
    case "confidence":
      return answer(ctx, intent, confidenceText(ctx));
    case "summary":
      return answer(ctx, intent, summaryText(ctx));
    case "target":
      return answer(ctx, intent, targetText(ctx, question));
    default:
      return answer(ctx, intent, helpText(ctx));
  }
}

/* ── yanıt gövdeleri ─────────────────────────────────────────────────────── */

function summaryText({ brief, checklist }) {
  const lines = [
    `Tarama: ${brief.scan.stepCount} adım${brief.scan.matrixLabel ? ` (${brief.scan.matrixLabel})` : ""} · ${brief.scan.detectionCount} tespit · ${brief.scan.mergedTargetCount} birleşik hedef.`,
  ];
  const top = rankedTargets(brief)[0];
  if (top) {
    const rank = 1;
    lines.push(
      `${rank}. inceleme sırası: ${top.type} · adımlar ${stepsOf(top)} · ${depthRange(top)} · güven %${top.confidencePct} · ${top.evidenceCount} kanıt.`
    );
  } else {
    lines.push("Birleşik hedef yok — tespitler tek tek değerlendirilmeli.");
  }
  const list = checklist || checkOf({ brief });
  lines.push(`Saha denetimi: ${list.verdictLabel} — ${list.items.filter((i) => i.status !== "ok").slice(0, 3).map((i) => i.text).join(" · ") || "tüm maddeler temiz"}`);
  lines.push(PROXY_NOTE);
  return lines.join("\n");
}

function targetText(ctx, question) {
  const { brief } = ctx;
  const ranked = rankedTargets(brief);
  if (!ranked.length) return `Birleşik hedef yok. ${brief.scan.detectionCount} tespit var; hedef sorularını birleştirme sonrası yanıtlayabilirim.`;

  const requested = requestedRank(question);
  const index = requested ? Math.min(requested, ranked.length) - 1 : 0;
  const target = ranked[index];
  const lines = [
    `${index + 1}. inceleme sırası: ${target.type}${requested && requested > ranked.length ? ` (istenen ${requested}. hedef yok; sırada ${ranked.length} hedef var)` : ""}.`,
    `Konum: adımlar ${stepsOf(target)} · ${depthRange(target)}.`,
    `Kanıt: ${target.evidenceCount} tespit · ${target.connectorCount} yatay bağlantı · kanıt kalitesi ${target.evidenceQuality}${target.consistency ? ` · tutarlılık ${target.consistency}` : ""}.`,
    `Güven: %${target.confidencePct}.`,
  ];
  const lateral = lateralOf(brief, target);
  if (lateral) lines.push(lateral);
  lines.push(PROXY_NOTE);
  return lines.join("\n");
}

function depthText({ brief }) {
  const ranked = rankedTargets(brief);
  const lines = [];
  if (ranked.length) {
    const top = ranked[0];
    lines.push(`En öncelikli hedef derinliği: ${depthRange(top)} (${top.evidenceCount} kanıt).`);
    const spans = ranked.map((t) => `${t.type} ${depthRange(t)}`).slice(0, 4);
    if (spans.length > 1) lines.push(`Sıradaki hedefler: ${spans.slice(1).join(" · ")}.`);
  } else {
    const depths = (brief.detections || []).map((d) => `${d.depthTopM}–${d.depthBottomM} m`);
    lines.push(depths.length ? `Tespit derinlikleri: ${[...new Set(depths)].slice(0, 6).join(" · ")}.` : "Derinlik verisi yok.");
  }
  const cal = brief.calibration;
  lines.push(
    cal?.applied
      ? `Kalibrasyon: ${cal.mode} · referans ${cal.referenceDepthM} m / okuma ${cal.observedM} m · kalite ${cal.quality}.`
      : "Derinlikler sensör yüksekliği + dipol modelinden türetilen proxy değerlerdir; saha kazığı kalibrasyonu uygulanmadı."
  );
  return lines.join("\n");
}

function calibrationText({ brief, checklist }) {
  const cal = brief.calibration;
  const lines = [];
  if (cal) {
    lines.push(`Kalibrasyon modu: ${cal.mode} · uygulandı: ${cal.applied ? "evet" : "hayır"}.`);
    if (cal.applied) {
      lines.push(`Referans ${cal.referenceDepthM} m · okuma ${cal.observedM ?? "—"} m · ölçek ${cal.depthScale ?? "—"} · okuma sayısı ${cal.readingCount} · kalite ${cal.quality || "—"}.`);
    }
  } else {
    lines.push("Bu vakada kayıtlı saha kalibrasyonu yok; derinlikler model çıktısıdır.");
  }
  const list = checklist || checkOf({ brief });
  const calibItem = list.items.find((i) => /kalibrasyon|kapsama/i.test(i.text));
  if (calibItem) lines.push(`Denetim: ${calibItem.text}`);
  return lines.join("\n");
}

function adviceText({ brief, checklist }) {
  const ranked = rankedTargets(brief);
  const list = checklist || checkOf({ brief });
  const lines = [];
  if (ranked.length) {
    const top = ranked[0];
    lines.push(`Önce ${top.type} hedefini inceleyin: adımlar ${stepsOf(top)} · ${depthRange(top)} · güven %${top.confidencePct} · ${top.evidenceCount} kanıt.`);
  }
  const pending = { brief };
  const unresolved = (pending.brief.detections || []).filter((d) => !d.review?.reviewed).length;
  if (unresolved) lines.push(`Henüz gözden geçirilmemiş ${unresolved} tespit var; karar verilen tespitler eşik öğrenmesini besler.`);
  const warn = list.items.filter((i) => i.status !== "ok");
  if (warn.length) lines.push(`Denetim uyarıları: ${warn.slice(0, 3).map((i) => i.text).join(" · ")}.`);
  const lateralCount = brief.lateralEvidence?.relationCount || 0;
  if (lateralCount) lines.push(`${lateralCount} lateral yanıt adayı var; bunlar aynı kaynağın yanıt olasılığıdır, fiziksel bağlantı değildir.`);
  lines.push(PROXY_NOTE);
  return lines.join("\n");
}

function archiveText({ brief, reviewedHistory, fieldModel }) {
  // Karşılaştırma HAM tespit ölçütleriyle yapılır (confidence 0..1, strength σ).
  // Brief'teki güven yüzdesi geri ölçeklenir; birim karışırsa benzerlik yanlış çıkar.
  const raw = Array.isArray(fieldModel?.detections) ? fieldModel.detections[0] : null;
  const briefDetection = brief.detections?.[0];
  const current = raw || (briefDetection
    ? {
        id: briefDetection.id,
        type: briefDetection.type,
        depthTopM: briefDetection.depthTopM,
        depthBottomM: briefDetection.depthBottomM,
        confidence: Number(briefDetection.confidencePct || 0) / 100,
        strength: briefDetection.strengthSigma,
      }
    : null);
  const matches = current ? findSimilarReviewedCases({ detection: current }, reviewedHistory) : [];
  if (!matches.length) {
    return [
      "Karar kayıtlı arşiv karşılaştırması yok.",
      "Benzer vaka önerisi için tespitlere doğrulandı/reddedildi kararı verilmiş arşiv kayıtları gerekir; bu oturumda eşleşen kayıt bulunamadı.",
    ].join("\n");
  }
  return [
    "BENZER, KARAR KAYITLI ARŞİV ÖRNEKLERİ (yalnızca karşılaştırma bağlamı):",
    ...matches.map((m) => `· yakınlık %${m.similarityPct} · ${m.type} · operatör kararı: ${m.decision === "confirmed" ? "doğrulandı" : "reddedildi"} · ${Number(m.depthTopM).toFixed(2)}–${Number(m.depthBottomM).toFixed(2)} m · güven %${m.confidencePct}`),
    "Yakınlık istatistiksel benzerliktir; arşiv kararını bu vakaya kopyalamayın.",
  ].join("\n");
}

function confidenceText({ brief }) {
  const targets = brief.mergedTargets || [];
  const strongest = [...targets].sort((a, b) => b.confidencePct - a.confidencePct)[0];
  const lines = [];
  if (strongest) lines.push(`En yüksek güven: %${strongest.confidencePct} — ${strongest.type} · ${strongest.evidenceCount} kanıt · ${depthRange(strongest)}.`);
  const singleEvidence = targets.filter((t) => t.evidenceCount < 2).length;
  if (singleEvidence) lines.push(`${singleEvidence} hedef tek kanıtta (çapraz doğrulama yok).`);
  const lateral = brief.lateralEvidence || {};
  if (lateral.relationCount) lines.push(`Lateral kanıt: ${lateral.relationCount} ilişki · en yüksek %${lateral.maxScorePct}${lateral.calibrated ? " · saha kalibrasyonu uygulandı" : ""}. ${lateral.disclaimer || ""}`.trim());
  lines.push(PROXY_NOTE);
  return lines.join("\n");
}

function helpText({ brief }) {
  return [
    `Yerel asistan çalışıyor (DTA gerekmez). ${brief.scan.stepCount} adım · ${brief.scan.detectionCount} tespit · ${brief.scan.mergedTargetCount} birleşik hedef okudum.`,
    "Şunları sorabilirsiniz:",
    "· \"özet\" — tarama ve öncelik sırası",
    "· \"1. hedefi açıkla\" — sıradaki hedefin ölçümleri",
    "· \"derinlik\" / \"kalibrasyon\"",
    "· \"ne yapmalıyım\" — inceleme ve denetim önerisi",
    "· \"güven\" — kanıt ve tutarlılık dağılımı",
    "· \"motor\" — hesap motoru (VotexProb) durumu",
    "· \"rapor taslağı hazırla\" — seçili hedeflerden yazdırılabilir saha raporu taslağı (\"raporu kaydet\" ile HTML olarak kaydedilir)",
  ].join("\n");
}

function engineText(context) {
  const engine = engineInfo(context);
  const lines = [];
  lines.push(
    engine.online
      ? `Hesap motoru (VotexProb) bağlı${engine.label ? ` · ${engine.label}` : ""} — 127.0.0.1:18766.`
      : "Hesap motoru (VotexProb) kapalı — motor kararları (boşluk/derinlik/bağlantı/metal) yok, yanıtlar yerel ölçümden."
  );
  lines.push(
    "Motor kararları GÖRÜNTÜ/CSV hattında üretilir; LEGACY3DMAG vakası için bu asistan yerel ölçümleri ve denetimi kullanır."
  );
  if (engine.policy) lines.push(`Politika: ${engine.policy}.`);
  return lines.join("\n");
}

/* ── yardımcılar ─────────────────────────────────────────────────────────── */

function answer(ctx, intent, text) {
  return {
    provider: LOCAL_ASSISTANT_PROVIDER,
    intent,
    text,
    limited: intent === "help" || intent === "empty",
    sources: sourcesOf(ctx, intent),
  };
}

function sourcesOf({ brief, checklist, engine }, intent) {
  const sources = [];
  const list = checklist || checkOf({ brief });
  if (list) sources.push("saha kontrol listesi");
  switch (intent) {
    case "engine":
      sources.push("VotexProb durumu");
      break;
    case "archive":
      sources.push("arşiv karar geçmişi");
      break;
    case "report":
    case "report-save":
      sources.push("saha raporu taslağı");
      break;
    default:
      sources.push("kanonik vaka özeti");
  }
  if (list) sources.push(`denetim: ${list.verdictLabel}`);
  if (engine?.online) sources.push("hesap motoru bağlı");
  return sources;
}

function caseBriefOf(context = {}) {
  const { fieldModel, casePackage, brief } = context;
  if (brief) return brief;
  try {
    // Operatör seçimi/notları brief'e aktarılır: rapor taslağının "raporda"
    // sayaçları ve hedef seçimi ancak böyle doğru çıkar.
    return buildLegacyDtaCaseBrief({
      fieldModel,
      casePackage,
      reportTargetIds: context.reportTargetIds,
      observations: context.observations,
      getNotes: context.getNotes,
      mergeProfile: context.mergeProfile,
    });
  } catch {
    return null;
  }
}

function checkOf({ brief, checklist, checklistInput }) {
  if (checklist) return checklist;
  try {
    return buildScanChecklist({
      scan: { droppedCount: 0 },
      targets: brief.mergedTargets || [],
      ...(checklistInput || {}),
    });
  } catch {
    return null;
  }
}

function rankedTargets(brief) {
  return rankLegacyTargetsForReview(brief.mergedTargets || []);
}

function stepsOf(target) {
  const steps = Array.isArray(target.stepIndices) ? target.stepIndices.filter((s) => s != null) : [];
  if (!steps.length) return "—";
  const sorted = [...steps].sort((a, b) => a - b);
  return sorted.length > 6 ? `${sorted[0]}–${sorted[sorted.length - 1]} (${sorted.length} adım)` : sorted.join(", ");
}

function depthRange(target) {
  const top = Number(target.depthTopM);
  const bottom = Number(target.depthBottomM ?? target.depthTopM);
  // Kanonik özet eksik derinliği 0'a normalize eder; 0 m ölçülmüş bir derinlik
  // değildir → "derinlik yok" (sayı uydurulmaz).
  if (!Number.isFinite(top) || top <= 0) return "derinlik yok";
  const bottomText = Number.isFinite(bottom) && bottom > 0 ? bottom.toFixed(2) : top.toFixed(2);
  return `${top.toFixed(2)}–${bottomText} m`;
}

function lateralOf(brief, target) {
  const relations = brief.lateralEvidence;
  if (!relations?.relationCount) return "";
  return `Lateral yanıt adayı: ${relations.relationCount} ilişki · en yüksek %${relations.maxScorePct} — fiziksel bağlantı veya birleşme kararı değildir.`;
}

function requestedRank(question) {
  const q = fold(question);
  const numbered = q.match(/(\d+)\s*(?:\.|\))?\s*(?:inci|nci|uncu|hedef|sira|sıra)?/);
  if (numbered) {
    const value = Number(numbered[1]);
    if (Number.isFinite(value) && value >= 1) return Math.floor(value);
  }
  const words = { birinci: 1, ikinci: 2, ucuncu: 3, dorduncu: 4, besinci: 5 };
  for (const [word, rank] of Object.entries(words)) {
    if (q.includes(word)) return rank;
  }
  return 0;
}

function engineInfo(context = {}) {
  const engine = context.engine || {};
  return {
    online: !!engine.online,
    label: String(engine.label || ""),
    policy: String(engine.policy || ""),
  };
}

/** TR metni karşılaştırma için sadeleştirir (ı/i, ş/s, ğ/g… farkı kalkar). */
function fold(value) {
  return String(value || "")
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/\s+/g, " ")
    .trim();
}
