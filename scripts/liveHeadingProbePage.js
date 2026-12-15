/* liveHeadingProbePage.js — SAYFA İÇİ ÖLÇÜM (elle `setModule`/`bindLivePanel` YOK).
 *
 * Üç faz, AYNI sayfada: `globalThis.__votexHeadingPhase` seçer.
 *   1 — baş 53°: sahne iğnesi + etiket + yön vektörü, rozet, yönlendirme satırı.
 *   2 — pusula kanalı yok: iğne YOK, gerekçe metni, rozet/satır açı yazmıyor.
 *   3 — baş 233° (A/B): iğne ters yöne döndü.
 *
 * Ölçüm KAYNAKLARI: sahne nesnesi (`liveSceneGroup` → `userData.kind === "facing"`
 * iğnesi), `liveFacingState` (çizildi mi / sebebi ne) ve panelin KENDİ yazdığı
 * DOM düğümleri. Sayfa hüküm VERMEZ — karar Node tarafında (`headingVerdicts`).
 */
(async () => {
  const PHASE = Number(globalThis.__votexHeadingPhase || 1);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const byId = (id) => document.getElementById(id);
  const info = { phase: PHASE };
  const errors = [];
  window.addEventListener("error", (e) => errors.push(String(e.error?.message || e.message)));
  window.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason?.message || e.reason)));

  const { state } = await import("/ui/app/state.js");
  const liveScene = await import("/ui/live/liveScene.js");

  const facingArrow = () => {
    const group = liveScene.liveSceneGroup(state.scene);
    if (!group) return null;
    return (group.children || []).find((child) => child?.userData?.kind === "facing") || null;
  };
  const facingNow = () => liveScene.liveFacingState(state.scene) || { shown: false, note: null };
  const arrowDeg = (label) => {
    const match = String(label ?? "").match(/(-?\d+(?:[.,]\d+)?)\s*°/);
    return match ? Number(match[1].replace(",", ".")) : null;
  };
  const read = () => {
    const arrow = facingArrow();
    const facing = facingNow();
    return {
      arrowShown: facing.shown === true && !!arrow,
      arrowLabel: arrow?.userData?.label ?? null,
      arrowDeg: arrowDeg(arrow?.userData?.label),
      arrowDirection: Array.isArray(arrow?.userData?.direction)
        ? arrow.userData.direction.map((v) => +Number(v).toFixed(3))
        : null,
      facingNote: facing.note ?? null,
      badge: (byId("stage-target-lock-text")?.textContent || "").trim(),
      badgeArrowHidden: byId("stage-target-lock-arrow")?.hidden !== false,
      guidance: (byId("live-target-guidance")?.textContent || "").trim(),
      status: (byId("live-stream-status")?.textContent || "").trim(),
      // TEŞHİS: köprü satırı panele ULAŞTI mı? `applyRelayRow` ham satırı ve
      // 12 kanal monitörünü yazar; ikisi de boşsa satır hiç gelmemiş demektir.
      frameRaw: (byId("live-frame-raw")?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 240),
      channelRow: (byId("live-channel-rows")?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 240),
    };
  };
  const until = async (fn, timeoutMs, stepMs = 200) => {
    const t0 = performance.now();
    for (;;) {
      let ok = false;
      try { ok = !!fn(); } catch { ok = false; }
      if (ok) return true;
      if (performance.now() - t0 > timeoutMs) return false;
      await wait(stepMs);
    }
  };

  // Her fazda SEÇİM tazelenir: sapma noktası değiştiği için analiz yeniden
  // koşar ve seçim düşebilir; rozet/satır ancak seçim varken yazılır.
  const selectFirst = async () => {
    const list = byId("live-structure-list");
    const first = [...(list?.children || [])].find((el) => el.getAttribute?.("role") === "option")
      || list?.children?.[0] || null;
    if (first && first.classList?.contains("active") !== true) first.click();
    await wait(700);
  };

  if (PHASE === 1) {
    const t0 = performance.now();
    await until(() => read().arrowShown, 40_000);
    info.firstAppearMs = Math.round(performance.now() - t0);
    await selectFirst();
    Object.assign(info, read());
    // Kanıt ayrıca: örnek halkası panelin kendi yolundan mı geldi (satır sayacı).
    info.pointsText = (byId("live-structure-list")?.children?.length ?? 0);
    return { info, errors };
  }

  if (PHASE === 2) {
    // Pusula kanalı 0: kapı düşünce iğne KALKAR ve sebep yazılır.
    const t0 = performance.now();
    await until(() => read().arrowShown === false && String(read().facingNote || "").length > 0, 40_000);
    info.gateDropMs = Math.round(performance.now() - t0);
    await selectFirst();
    Object.assign(info, read());
    return { info, errors };
  }

  const t0 = performance.now();
  await until(() => {
    const now = read();
    return now.arrowShown && Number.isFinite(now.arrowDeg) && Math.abs(now.arrowDeg - 233) <= 2;
  }, 90_000);
  // KANIT SÜRESİ: ilk 233° karesinden iğnenin 233°'ye dönmesine kadar. Nokta
  // verisi bu sürede DEĞİŞMEDİ (sonda aynı diziyi basar); gecikme kanıt
  // penceresinden (40 örnek) gelir, nokta imzası beklenmeden — eski kusur tam
  // burada iğneyi hiç döndürmüyordu.
  info.flipMs = Math.round(performance.now() - t0);
  await selectFirst();
  Object.assign(info, read());
  return { info, errors };
})()
