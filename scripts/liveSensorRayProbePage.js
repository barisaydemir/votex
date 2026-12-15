/* liveSensorRayProbePage.js — SAYFA İÇİ ÖLÇÜM (elle `setModule`/`bindLivePanel` YOK).
 *
 * Faz 1: operatör gibi satır seçilir; CANLI 3D sahnesinde `liveSensorRay`
 *        grubu (uç → hedef, etiket METRE), rozet ve yönlendirme satırı okunur.
 *        Işın uzunluğu, sahnedeki ölçülmüş iki uç arasındaki uzaklıkla
 *        karşılaştırılır (±0,25 m).
 * Faz 2: obje yok taramaları altında satır/gövde sayısı izlenir — çizilen
 *        yapının kaç saniye ekranda kaldığı ÖLÇÜLÜR (kilit süresi).
 */
(async () => {
  const PHASE = Number(globalThis.__votexRayPhase || 1);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const byId = (id) => document.getElementById(id);
  const until = async (fn, timeoutMs = 30000, stepMs = 150) => {
    const t0 = performance.now();
    for (;;) {
      let ok = false;
      try { ok = !!fn(); } catch { ok = false; }
      if (ok) return true;
      if (performance.now() - t0 > timeoutMs) return false;
      await wait(stepMs);
    }
  };
  const checks = [];
  const info = {};
  const errors = [];
  const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });
  window.addEventListener("error", (e) => errors.push(String(e.error?.message || e.message)));
  window.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason?.message || e.reason)));

  const rows = () => [...(byId("live-structure-list")?.children || [])];
  const badgeText = () => byId("stage-target-lock-text")?.textContent || "";
  const guidanceText = () => byId("live-target-guidance")?.textContent || "";
  const badgeHidden = () => byId("stage-target-lock")?.hidden !== false;

  if (PHASE === 1) {
    const canvas0 = document.querySelectorAll("#viewer canvas").length;
    info.canvasAtFirstLoad = canvas0;
    check("ilk yüklemede 3B tuval kurulu (elle kanca yok)", canvas0 > 0, `${canvas0} tuval`);

    await until(() => rows().length > 0, 40000);
    const selectable = rows().find((row) => row.getAttribute?.("role") === "option") || rows()[0] || null;
    info.rowText = selectable?.textContent?.slice(0, 90) || "(yok)";
    check("listede seçilebilir yapı satırı var", !!selectable, info.rowText);
    selectable?.click();
    await until(() => badgeText().trim().length > 0 && !badgeHidden(), 10000);
    info.badge = badgeText();
    info.badgeHidden = badgeHidden();
    info.guidance = guidanceText();

    const { state } = await import("/ui/app/state.js");
    const scene = state.scene || null;
    info.scene = !!scene;
    const ray = scene?.getObjectByName?.("liveSensorRay") || null;
    await until(() => !!ray, 8000);
    info.rayExists = !!ray;
    info.rayChildren = ray ? ray.children.length : 0;
    info.rayLengthM = ray?.userData?.lengthM ?? null;
    info.rayText = ray?.userData?.text ?? "";
    check("sensör ucu → hedef ışını sahnede çizildi", !!ray && info.rayChildren > 0, `çocuk ${info.rayChildren}`);
    check(
      "ışın METRE değeri taşıyor ('cihaz–obje N m')",
      /cihaz–obje \d+([.,]\d+)? m/.test(info.rayText) && Number(info.rayLengthM) > 0,
      `"${info.rayText}" · ${info.rayLengthM} m`,
    );

    // Işın uçları ÇİZİLEN çizgiden okunur; çizgi ucu GERÇEKTEN seçili gövdede mi?
    try {
      const live = await import("/ui/live/liveScene.js");
      const tip = live.liveSensorTipM(scene);
      const line = ray?.getObjectByName?.("liveSensorRay-line") || null;
      const pos = line?.geometry?.attributes?.position?.array || null;
      if (tip && pos && pos.length >= 6) {
        const from = { x: pos[0], y: pos[1], z: pos[2] };
        const to = { x: pos[3], y: pos[4], z: pos[5] };
        info.lineFrom = { x: +from.x.toFixed(2), y: +from.y.toFixed(2), z: +from.z.toFixed(2) };
        info.lineTo = { x: +to.x.toFixed(2), y: +to.y.toFixed(2), z: +to.z.toFixed(2) };
        info.tipDeltaM = +Math.hypot(from.x - tip.x, from.y - tip.y, from.z - tip.z).toFixed(2);
        info.lineLengthM = +Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z).toFixed(2);
        // Sahnedeki gövde konumları (DÜNYA uzayı) — en yakın gövde çizgi ucunda mı?
        let nearestM = null;
        for (const body of live.liveStructuresGroup(scene)?.children || []) {
          body.updateWorldMatrix?.(true, false);
          const e = body.matrixWorld?.elements || null;
          if (!e) continue;
          const d = Math.hypot(e[12] - to.x, e[13] - to.y, e[14] - to.z);
          if (nearestM === null || d < nearestM.d) {
            nearestM = { d: +d.toFixed(2), x: +e[12].toFixed(2), y: +e[13].toFixed(2), z: +e[14].toFixed(2) };
          }
        }
        info.nearestBodyM = nearestM;
        check("ışın ölçülmüş sensör ucundan başlıyor (çizgi ↔ uç ±0,05 m)", info.tipDeltaM <= 0.05, `${info.tipDeltaM} m`);
        check(
          "çizgi uzunluğu ışın modeliyle aynı (etiket metre = çizgi, ±0,05 m)",
          Math.abs(info.lineLengthM - Number(info.rayLengthM)) <= 0.05,
          `çizgi ${info.lineLengthM} m · etiket ${info.rayLengthM} m`,
        );
        check(
          "ışın ucu sahnedeki SEÇİLİ gövdede bitiyor (en yakın gövde ≤ 0,15 m)",
          !!nearestM && nearestM.d <= 0.15,
          `en yakın gövde ${nearestM ? `${nearestM.d} m @ ${nearestM.x}/${nearestM.y}/${nearestM.z}` : "(yok)"}`,
        );
      } else {
        check("ışın çizgisi uçlarla ölçüldü", false, `uç ${!!tip} · çizgi ${!!pos}`);
      }
    } catch (error) {
      info.geometryError = String(error?.message || error).slice(0, 200);
      check("ışın çizgisi uçlarla ölçüldü", false, info.geometryError);
    }

    // CİHAZ–OBJE YAKINLIĞI: rozet ÖLÇÜLEN RF menzilini taşır (tasarım: menzil
    // kazanır); yakınlık metni sahne ışın etiketinde yazılır. Kontrol: metin
    // GÖRÜNÜR (sahne etiketi ya da rozet/satır) ve uzaklık "ölçülmedi" DENMEZ.
    check(
      "cihaz–obje yakınlığı yazıyor (sahne ışın etiketi ya da rozet)",
      /cihaz–obje/.test(info.rayText) || /cihaz–obje/.test(info.badge) || /cihaz–obje/.test(info.guidance),
      `etiket "${info.rayText}" · rozet "${info.badge}" · satır "${info.guidance}"`,
    );
    check(
      "rozet/satır UZAKLIĞI ölçülmedi DEMİYOR (tespit seçili)",
      info.badge.trim().length > 0
        && !/uzaklık ölçülmedi|yakınlık ölçülmedi/.test(info.badge)
        && !/uzaklık ölçülmedi|yakınlık ölçülmedi/.test(info.guidance),
      `rozet "${info.badge}"`,
    );
    info.rows = rows().length;
    check("çizilen yapı ekranda (liste + 3B gövde)", info.rows > 0, `${info.rows} satır`);
    return { checks, info, errors };
  }

  // FAZ 2 — KALICILIK: obje yokken satır/gövde kaç saniye kalıyor?
  const t0 = performance.now();
  const samples = [];
  let rowsGoneAt = null;
  let bodiesGoneAt = null;
  const { state } = await import("/ui/app/state.js");
  const scene = state.scene || null;
  info.rowsAtStart = rows().length;
  for (;;) {
    const elapsed = (performance.now() - t0) / 1000;
    const rowCount = rows().length;
    const bodies = scene?.getObjectByName?.("liveStructures")?.children?.length ?? -1;
    samples.push({ s: +elapsed.toFixed(1), rows: rowCount, bodies });
    if (rowsGoneAt === null && rowCount === 0) rowsGoneAt = +elapsed.toFixed(1);
    if (bodiesGoneAt === null && bodies <= 0) bodiesGoneAt = +elapsed.toFixed(1);
    if (elapsed > 120) break;
    if (rowsGoneAt !== null && bodiesGoneAt !== null) break;
    await wait(400);
  }
  info.retentionSamples = samples.length;
  info.rowsGoneAtS = rowsGoneAt;
  info.bodiesGoneAtS = bodiesGoneAt;
  info.keptS = rowsGoneAt ?? +((performance.now() - t0) / 1000).toFixed(1);
  info.sampleTable = samples.filter((s, i) => i % 3 === 0 || s.rows === 0).slice(0, 40);
  info.statusText = byId("live-stream-status")?.textContent || "";
  check(
    "çizilen yapı kilitlenecek kadar ekranda kalıyor (≥ 20 s)",
    Number(info.keptS) >= 20,
    `satır ${info.rowsGoneAtS ?? "(hâlâ)"} s · gövde ${info.bodiesGoneAtS ?? "(hâlâ)"} s`,
  );
  return { checks, info, errors };
})()
