/**
 * analysisReset.js — GÖRÜNTÜ sekmesinde YENİ DOSYA seçildiğinde ÖNCEKİ analizin
 * ekrandaki izlerini kaldıran TEK yol.
 *
 * Operatör bulgusu (0.4.351): GÖRÜNTÜ'de yeni bir kare seçildiğinde yalnız
 * önizleme resmi/işaretleri tazeleniyordu; 3B harita (zemin + yapılar + ipucu
 * topları), yapı listesi, INTEL özeti ve istatistik satırları ÖNCEKİ karenin
 * analizinden kalıyordu — yeni resim gösterilirken harita eski resme aitti, yani
 * "bu kare böyle çıktı" diye okunuyordu. HİBRİT'te kurulan sözleşme burada da
 * geçerlidir: yeni girdi geldiğinde önceki analiz kaldırılır, ekran BOŞ kalır ve
 * NEDENİNİ söyler (sessiz temizlik de bilgi kaybıdır).
 *
 * Kural tek: `clearPreviousImageAnalysis()`. İki yükleme yolu (sürükle-bırak ve
 * yerel diyalog) de aynı olayı yayar (`votex:pending-file-set`, `ui/io/files.js`)
 * ve `main.js` bu olayda buradan geçer — ikinci bir temizlik yolu yazma.
 *
 * Seçilen dosya (`state.pendingFile`), önizleme resmi ve harita ölçeği
 * girdileri SİLİNMEZ: temizlenen şey ANALİZ SONUCUDUR; operatör "3D OLUŞTUR"
 * ile yeni kareyi aynı akıştan çözer.
 */

import { $, state } from "../app/state.js";
import { clearStructures } from "./scene.js";
import { clearHints } from "./hintEngine.js";
import { metalAlarm } from "./metalAlarm.js";
import { resetIntelSummary } from "../ui/intelSummary.js";
import { renderStructureList } from "../ui/structureList.js";
import { clearPreviewMarks } from "../ui/previewMarks.js";
import { clearRuler } from "../ui/mapRuler.js";
import { renderFreeDrawPanel } from "../ui/freeDrawPanel.js";
import { analysisNote, registerAnalysisSurface } from "../app/analysisContract.js";

/** Analiz sonrası etkinleşen tarama düğmeleri (yeni dosyada pasife döner). */
const ANALYSIS_BUTTON_IDS = [
  "btn-deep-scan",
  "btn-staged-scan",
  "btn-water-scan",
  "btn-shape-scan",
  "cluster-run",
];

/**
 * Önceki görüntü analizini ekrandan kaldır.
 *
 * @param {{note?: string}} [options]
 * @returns {boolean} kaldırılacak bir şey var mıydı
 */
export function clearPreviousImageAnalysis({ note = NEW_IMAGE_NOTE } = {}) {
  const hadAnalysis = Boolean(
    state.surfaceState
    || state.structureGroup
    || state.groundPlane
    || state.legacyDikGroup
    || state.csvOverlay
  );

  // Durum: analiz sonucu artık YOK. Seçili dosya (`pendingFile`) ve harita
  // ölçeği girdileri korunur (yeni kare aynı ayarlarla çözülecek).
  state.surfaceState = null;
  // Arşiv kimliği de gider: yeni kare henüz bir kayda yazılmadı, operatör
  // doğrulaması ÖNCEKİ kaydın paketine düşmemeli.
  state.currentArchiveId = null;
  state.structureKotM = {};
  state.selectedStructureId = null;
  state.useFootprintShape = false;
  state.poolFilled = true;
  state.freeDrawBands = {};

  // 3B: zemin + yapılar + serbest çizim + eski CSV/legacy katmanları tek
  // kaynaktan kalkar (`clearStructures`); ipuçları ayrı gruptur, o da gider.
  if (state.scene) {
    try {
      clearHints(state.scene);
    } catch (err) {
      console.warn("[AnalysisReset] İpuçları kaldırılamadı:", err?.message || err);
    }
  }
  clearStructures();
  try {
    metalAlarm.deactivate?.();
    metalAlarm.clearAll();
  } catch (err) {
    console.warn("[AnalysisReset] Metal alarm temizlenemedi:", err?.message || err);
  }

  // Panel satırları: liste boş duruma döner (metin tek kaynaktan:
  // `renderStructureList`), özet sayaçları sıfırlanır, önizleme işaretleri ve
  // cetvel (önceki resme çizilmişti) kalkar.
  try {
    renderStructureList({ structures: {} });
  } catch (err) {
    console.warn("[AnalysisReset] Yapı listesi temizlenemedi:", err?.message || err);
  }
  resetIntelSummary();
  renderFreeDrawPanel();
  clearPreviewMarks();
  try {
    clearRuler();
  } catch (err) {
    console.warn("[AnalysisReset] Cetvel temizlenemedi:", err?.message || err);
  }

  // İstatistik satırları: eski sayılar yeni karenin altında durmaz; not nedenini
  // söyler (HİBRİT'te aynı sözleşme `#unified-edge-stats`e yazılır).
  const stats = $("surface-stats");
  if (stats) stats.textContent = note;
  const edgeStats = $("image-edge-stats");
  if (edgeStats) edgeStats.textContent = "—";
  const alarmStatus = $("alarm-status");
  if (alarmStatus) alarmStatus.textContent = "Durum: Pasif — analiz yok";
  const alarmBadge = $("alarm-badge");
  if (alarmBadge) alarmBadge.style.display = "none";

  // Analiz sonrası açılan düğmeler yeni dosyada pasif: sonuç yokken "derin
  // tarama" çalıştırılabilir görünmesin.
  for (const id of ANALYSIS_BUTTON_IDS) {
    const el = $(id);
    if (el) el.disabled = true;
  }

  return hadAnalysis;
}

// Temizlik sözleşmesi: GÖRÜNTÜ sekmesinin sonucu bu fonksiyonla kalkar.
// Girdi yolu (`main.js` → `votex:pending-file-set`) sözleşmenin kapısından geçer
// (`clearAnalysisSurface("image")`), ikinci bir temizlik kuralı yazılmaz.
registerAnalysisSurface({
  tab: "image",
  label: "GÖRÜNTÜ",
  inputLabel: "görüntü seçildi",
  hint: "3D OLUŞTUR ile bu kareyi çözün.",
  clear: clearPreviousImageAnalysis,
});

/**
 * Yeni dosya sonrası istatistik satırına yazılan dürüst not.
 * Cümle sözleşmeden gelir — elle yazılmış ikinci bir metin yok.
 */
export const NEW_IMAGE_NOTE = analysisNote("image");
