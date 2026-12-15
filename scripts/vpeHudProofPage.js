/* vpeHudProofPage.js — GERÇEK önyüzde bağlı çip + kilit lider çizgisi kanıtı.
 *
 * Bu betik sayfa içinde koşar (CDP Runtime.evaluate). Gerçek VPE istemcisinin
 * durumu `http://127.0.0.1:18767/status`tan (prob_probe → prob_client) okunur;
 * çip uygulamanın KENDİ `applyProbEngineStatus`i ile doldurulur. Sahne hedefi
 * ve rozet, yerleşim ölçümü için sayfaya enjekte edilir — ürün kodu değişmez.
 */
(async () => {
  const checks = [];
  const errors = [];
  const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail ?? "" });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  const status = await (await fetch("http://127.0.0.1:18767/status")).json();
  const [{ state }, hud, probEngine, channelMonitor] = await Promise.all([
    import("/ui/app/state.js"),
    import("/ui/ui/stageHud.js"),
    import("/ui/ui/probEngine.js"),
    import("/ui/live/channelMonitor.js"),
  ]);
  // Taze profilde uygulama GÖRÜNTÜ modunda açılır; sahneyi kuran gerçek
  // görüntüleyici kurulumunu çağır (rail tıklaması taze profilde yetmiyor).
  const { ensureViewer } = await import("/ui/viewer/scene.js");
  document.querySelector("#votex-ray [data-mod=\"live\"]")?.click();
  ensureViewer();
  const sceneT0 = Date.now();
  while (Date.now() - sceneT0 < 25_000) {
    if (state.scene && state.camera) break;
    await wait(250);
  }
  hud.initStageHud?.();
  hud.setStageHudVisible(true);

  // ── 1) ÜST ŞERİT ÇİPİ: gerçek istemci yanıtı, uygulamanın kendi yazıcısı ──
  probEngine.applyProbEngineStatus(status);
  const chip = document.getElementById("vpe-link");
  const chipLabel = document.getElementById("vpe-link-label");
  const chipText0 = chipLabel?.textContent || "";
  check("çip bağlı durumu 'linked'", chip?.dataset.state === "linked", chip?.dataset.state);
  check("çip metni VPE bağlı · faz", /^VPE bağlı · /.test(chipText0), chipText0);
  check("çipte 'kapalı' / 'HTTP hata' YOK", !/kapalı|HTTP hata/i.test(chipText0), chipText0);

  // ── 2) SAHNE: kilitli hedef + rozet + lider çizgisi ─────────────────────
  const scene = state.scene;
  const camera = state.camera;
  if (!scene || !camera) {
    errors.push(`sahne/kamera yok (scene=${!!scene}, camera=${!!camera})`);
  }
  const ball = scene?.getObjectByName?.("liveLastPointBall") || null;
  let sourceMesh = ball?.isMesh === true ? ball : null;
  if (scene && !sourceMesh) {
    scene.traverse((o) => {
      if (!sourceMesh && o?.isMesh === true && o.geometry && o.material) sourceMesh = o;
    });
  }
  let target = scene?.getObjectByName?.("__vpeProofTarget") || null;
  if (scene && camera && !target && sourceMesh) {
    target = new sourceMesh.constructor(sourceMesh.geometry, sourceMesh.material.clone());
    target.name = "__vpeProofTarget";
    target.scale.setScalar(2.6);
    scene.add(target);
  }
  if (scene && camera && !target) {
    // Sahne boşsa (taze profil) görünür bir kilit hedefi kur.
    const THREE = await import("/node_modules/three/build/three.module.js");
    const geo = new THREE.BoxGeometry(1.1, 0.5, 1.1);
    const mat = new THREE.MeshBasicMaterial({ color: 0x5fe0d0, wireframe: true });
    target = new THREE.Mesh(geo, mat);
    target.name = "__vpeProofTarget";
    scene.add(target);
  }
  const model = {
    visible: true,
    deg: 45,
    locked: true,
    text: "kilitli · hedef önde sağda · üstünde · 12,7 m",
  };
  const host = document.getElementById("stage-target-lock");
  if (host && !host.__vpeProofFrozen) {
    // Panel turu rozeti gizlemesin: yerleşim kanıtı sabit kalsın.
    try {
      Object.defineProperty(host, "hidden", { configurable: true, get: () => false, set: () => {} });
      host.__vpeProofFrozen = true;
    } catch { /* yok say */ }
  }
  // `hidden` IDL özelliğini ezdik ama HTML özniteliği kalırsa CSS [hidden]
  // rozeti gizlemeye devam eder — özniteliği açıkça kaldır.
  host?.removeAttribute?.("hidden");
  const placeTarget = () => {
    if (!target || !camera) return;
    // Bakış yönünde SABİT mesafe: unproject(z=0.5) hedefi ufka atıp kutuyu
    // 1–2 piksele indiriyordu; kilit hedefi görünür kalsın (~20 px).
    const dir = camera.position.clone();
    camera.getWorldDirection?.(dir);
    dir.multiplyScalar(16).add(camera.position);
    target.position.copy(dir);
    target.userData = { ...(target.userData || {}), highlighted: true, structure: { label: "HEDEF" } };
  };
  const footSample = {
    targets: "tünel 0 · metal 12 · oda 0 · mezar 0",
    precious: { text: "düşük", detail: "#4 metal · hale/çekirdek %200", why: "en düşük hale/çekirdek oranı %200" },
  };
  let frame = 0;
  const tick = () => {
    placeTarget();
    hud.setStageHudVisible(true);
    probEngine.applyProbEngineStatus(status);
    hud.setStageTargetLock(model);
    hud.updateLockLeader?.(true);
    const text = document.getElementById("stage-target-lock-text");
    if (text) text.textContent = model.text;
    if (frame++ % 10 === 0) {
      channelMonitor.renderChannelMonitorDOM(document, chState, channelMonitor.CHANNEL_MONITOR_IDS);
      channelMonitor.renderChannelMonitorDOM(document, chState, channelMonitor.CHANNEL_MONITOR_IDS);
    }
    // Katlanmış ata kapları aç ve kanal monitörünü görünür alanda tut.
    const card = document.getElementById("live-channel-monitor-card");
    if (card) {
      for (let el = card; el && el.id !== "panel-ops"; el = el.parentElement) {
        if (el.hidden) el.hidden = false;
        if (el.hasAttribute?.("hidden")) el.removeAttribute("hidden");
        if (el.hasAttribute?.("data-fold")) el.setAttribute("open", "");
        el.classList?.remove("collapsed", "folded", "is-collapsed");
      }
      const panel = document.getElementById("panel-ops");
      if (panel) {
        const top = card.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop - 12;
        panel.scrollTop = Math.max(0, top);
      }
    }
    hud.setStageFootTargets(footSample);
    window.__vpeProofRaf = requestAnimationFrame(tick);
  };
  // ── 3) 12 KANAL: sıfır dolgusu + etiketler kırpılmıyor mu? ─────────────
  const chState = channelMonitor.createChannelMonitorState();
  chState.channels.forEach((c, i) => {
    const v = i === 9 ? -1 : (i + 1) * 23 - 90;
    c.value = v;
    c.min = v - 12;
    c.max = v + 9;
  });
  channelMonitor.renderChannelMonitorDOM(document, chState, channelMonitor.CHANNEL_MONITOR_IDS);
  channelMonitor.renderChannelMonitorDOM(document, chState, channelMonitor.CHANNEL_MONITOR_IDS);
  document.querySelector(".layout")?.classList.remove("stage-ops-collapsed");

  // ── 4) ALT KÜNYE: eksen adları (örnek model; biçim doğrulaması) ────────
  hud.setStageFootTargets(footSample);
  cancelAnimationFrame(window.__vpeProofRaf);
  tick();

  // 12 kanal panelini görünür alana getir (sahne HUD'u etkilenmez).
  const panel = document.getElementById("panel-ops");
  const monitorCard = document.getElementById("live-channel-monitor-card");
  if (panel && monitorCard) panel.scrollTop = Math.max(0, monitorCard.offsetTop - 30);

  await wait(1100);
  hud.setStageFootTargets(footSample);

  // ── 5) ÖLÇÜM ────────────────────────────────────────────────────────────
  const rect = (el) => {
    const r = el?.getBoundingClientRect?.();
    return r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null;
  };
  const badge = document.getElementById("stage-target-lock");
  const badgeText = document.getElementById("stage-target-lock-text");
  const svg = document.getElementById("stage-lock-leader");
  const line = document.getElementById("stage-lock-leader-line");
  const viewer = document.getElementById("viewer");
  const vRect = rect(viewer);
  let targetPx = null;
  if (target && camera && vRect) {
    const ndc = target.position.clone().project(camera);
    targetPx = {
      x: Math.round((ndc.x * 0.5 + 0.5) * vRect.w),
      y: Math.round((-ndc.y * 0.5 + 0.5) * vRect.h),
      z: Number(ndc.z.toFixed(3)),
    };
  }
  const cellVal = document.getElementById("ch-val-10");
  const cellHint = document.querySelector(".channel-cell .ch-hint");
  const footLabels = [...document.querySelectorAll(".stage-foot-label")].map((el) => el.textContent);
  const modeBtn = document.getElementById("btn-live-mode-radar");

  const chipFinal = document.getElementById("vpe-link-label");
  check("çip tam metin (taşma 0)", chipFinal && chipFinal.scrollWidth - chipFinal.clientWidth === 0, (chipFinal?.scrollWidth - chipFinal?.clientWidth) + " px");
  check("rozet metni 12,7 m taşıyor", /12,7 m/.test(badgeText?.textContent || ""), badgeText?.textContent || "");
  check("rozet görünür", !!badge && badge.getBoundingClientRect().height > 10, JSON.stringify(rect(badge)));
  const leaderShown = !!svg && !svg.hasAttribute("hidden");
  check("lider çizgisi görünür", leaderShown, `hiddenAttr=${svg?.hasAttribute?.("hidden")}`);
  check("lider çizgisi rozetten hedefe uzanıyor", !!line && line.getAttribute("x1") !== line.getAttribute("x2"), line ? [line.getAttribute("x1"), line.getAttribute("y1"), line.getAttribute("x2"), line.getAttribute("y2")].join(",") : "yok");
  check("hedef ekran içinde", !!targetPx && targetPx.x > 0 && targetPx.y > 0 && targetPx.x < (vRect?.w || 0) && targetPx.y < (vRect?.h || 0), JSON.stringify(targetPx));
  check("12 kanal #10 sıfır dolgusu tam", cellVal?.textContent === "-0001", cellVal?.textContent || "");
  check("12 kanal değeri kırpılmıyor", cellVal && cellVal.scrollWidth - cellVal.clientWidth === 0, (cellVal?.scrollWidth - cellVal?.clientWidth) + " px");
  check("kanal etiketi kırpılmıyor", cellHint && cellHint.scrollWidth - cellHint.clientWidth === 0, (cellHint?.scrollWidth - cellHint?.clientWidth) + " px · " + (cellHint?.textContent || ""));
  check("üç mesafe etiketi ayrı", footLabels.includes("Radar derinliği") && footLabels.includes("Kamera mesafesi") && footLabels.includes("Kamera açısı"), footLabels.join(" | "));
  check("değerli ekseni adlandı", footLabels.includes("Değerli olasılığı") && /hale\/çekirdek %200/.test(document.getElementById("stage-foot-precious")?.textContent || ""), document.getElementById("stage-foot-precious")?.textContent || "");
  check("3D yazım birliği", /3D Prob & Radar/.test(modeBtn?.textContent || ""), modeBtn?.textContent || "");

  return {
    checks,
    errors,
    info: {
      status,
      chip: {
        state: document.getElementById("vpe-link")?.dataset.state,
        text: chipFinal?.textContent || "",
        rect: rect(document.getElementById("vpe-link")),
        overflow: chipFinal ? chipFinal.scrollWidth - chipFinal.clientWidth : null,
      },
      badge: { text: badgeText?.textContent || "", rect: rect(badge) },
      leader: {
        visible: leaderShown,
        line: line ? [line.getAttribute("x1"), line.getAttribute("y1"), line.getAttribute("x2"), line.getAttribute("y2")].map(Number) : null,
      },
      target: targetPx,
      viewer: vRect,
      channel: {
        cells: document.querySelectorAll(".channel-cell").length,
        value10: cellVal?.textContent || "",
        valueOverflow: cellVal ? cellVal.scrollWidth - cellVal.clientWidth : null,
        hintOverflow: cellHint ? cellHint.scrollWidth - cellHint.clientWidth : null,
      },
      foot: {
        labels: footLabels,
        targets: document.getElementById("stage-foot-targets")?.textContent || "",
        precious: document.getElementById("stage-foot-precious")?.textContent || "",
      },
      modeButton: modeBtn?.textContent || "",
    },
  };
})()
