/**
 * stageDepthFocus.js — MODÜL STANDARDI: 3B sahnenin HUD yaşam döngüsü.
 *
 * SORUMLULUK SINIRI (tek yönlü):
 *   stageHud         → ÇİZER: HUD DOM'u, pusula, cetvel, bant. Görünürlük
 *                      ilkeli `setStageHudVisible`, ölçek `setStageDepthFocus`.
 *   stageDepthFocus  → MODÜL KAPISI: "bu sekmenin 3B çıktısı başladı/bitti".
 *                      `show` = HUD görünür + (ölçülebiliyorsa) odak ölçeği;
 *                      `hide` = ölçek temiz + HUD gizli. Modüller HUD'a
 *                      DOĞRUDAN dokunmaz: KAYIT ANALİZİ, 3D RADAR ve CANLI 3B
 *                      aynı iki kapıyı çağırır.
 *
 * GÖRÜNÜRLÜK VERİDEN BAĞIMSIZDIR: HUD chrome'u modülün, derinlik ölçeği
 * ölçümün. Tek derinlikte/ölçüm yoksa bant ve çentik çizilmez ("uydurma bant
 * yok" kuralı `liveDepthScale`te) ama HUD açık kalır — "hangi modüldeyim"
 * bilgisi ölçümün varlığına bağlanmaz. Bu yüzden çağıranlar ayrıca
 * `setStageHudVisible` çağırmaz; ölçek modeli `liveFocusCamera` ve
 * `liveDepthScale`ten gelir, burada ikinci bir kural yazılmaz.
 */

import { clearStageDepthFocus, setStageDepthFocus, setStageHudVisible } from "./stageHud.js";
import { focusCameraForDepths } from "../live/liveFocusCamera.js";
import { depthScaleForFocus } from "../live/liveDepthScale.js";

/**
 * Modülün 3B çıktısını HUD'a bildir: HUD'u görünür yap ve ÖLÇÜLEN
 * derinliklerden odak ölçeğini kur.
 *
 * @param {Array<number>} depths — ölçülen derinlikler (m/birim); sayı olmayan
 *   ve `null` değerler ELENİR (sıfır uydurulmaz).
 * @returns {object} `depthScaleForFocus` modeli (çağıran `visible`i okuyabilir)
 */
export function showStageDepthFocus(depths = []) {
  const list = (Array.isArray(depths) ? depths : [])
    // BOŞ DEĞER SIFIR DEĞİLDİR: `Number(null) === 0` tuzağı — ölçülmemiş
    // derinlik "0 m" diye ölçeğe girmez.
    .map((depth) => (depth === null || depth === undefined || depth === "" ? NaN : Number(depth)))
    .filter((depth) => Number.isFinite(depth));
  const model = depthScaleForFocus(focusCameraForDepths(list), list);
  setStageHudVisible(true);
  // Ölçek çizilemiyorsa eski bant KALMAZ; HUD chrome'u görünür kalır.
  if (model.visible) setStageDepthFocus(model);
  else clearStageDepthFocus();
  return model;
}

/**
 * Modülün 3B çıktısı bitti: odak ölçeğini temizle ve HUD'u gizle.
 *
 * Tek kapanış kapısı: sekme çıkışı (`modules/rail.js`), sahne temizliği ve
 * başarısız/boş analiz buradan geçer.
 */
export function hideStageDepthFocus() {
  clearStageDepthFocus();
  setStageHudVisible(false);
}
