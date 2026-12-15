/* liveDeviceMarkProbePage.js — SAYFA İÇİ ÖLÇÜM (gerçek Vite dev sayfası).
 *
 * Soru: canlı 3B sahnede KAÇ cihaz temsili var ve cihaz ölçüm noktasıyla
 * birlikte hareket ediyor mu? Sayfa hüküm VERMEZ; sahne ağacından okur:
 *  - `liveLastPoint` (sarı CİHAZ topu) · `liveVirtualProbe` · `liveRadarDisk`
 *    nesnelerinin SAYISI, GÖRÜNÜRLÜĞÜ ve KONUMU,
 *  - topun `CİHAZ` etiketi taşıyıp taşımadığı,
 *  - sahne kökeninde (0,0) kalan nesne adları (kökeye çivilenmiş cihaz kalıyor mu?),
 *  - kameranın cihazı ekrana düşürdüğü piksel (yakın çekim kırpması için).
 *
 * KAMERA SABİT: iki fazda AYNI poz (tepeden, köken merkezli) — böylece iki
 * kare arasındaki tek fark CİHAZIN kendisidir. Poz, süren kadraj uçuşu
 * bitmeden yazılmaz (uçuş kamerayı geri çekerdi).
 *
 * Karar Node tarafında (`deviceMarkVerdicts`).
 */
(async () => {
  const PHASE = Number(globalThis.__votexDevicePhase || 1);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const info = { phase: PHASE };
  const errors = [];
  window.addEventListener("error", (e) => errors.push(String(e.error?.message || e.message)));
  window.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason?.message || e.reason)));

  const { state } = await import("/ui/app/state.js");
  const liveScene = await import("/ui/live/liveScene.js");
  const viewer = await import("/ui/viewer/scene.js");

  const camera = state.camera || null;
  const controls = state.controls || null;

  // 1) KADRAJ UÇUŞU BİTSİN: kamera 400 ms boyunca kıpırdamıyorsa sabit.
  const cameraKey = () => (camera
    ? `${camera.position.x.toFixed(4)}|${camera.position.y.toFixed(4)}|${camera.position.z.toFixed(4)}`
    : "none");
  let previous = cameraKey();
  let stable = false;
  const stableAt = performance.now();
  while (performance.now() - stableAt < 12_000) {
    await wait(400);
    const now = cameraKey();
    if (now === previous) { stable = true; break; }
    previous = now;
  }
  info.cameraStable = stable;

  // 2) SABİT POZ: tepeden, sahne kökenine bakar; iki fazda AYNI.
  const pose = { x: 0, y: 22, z: 0.01, tx: 0, ty: 0, tz: 0 };
  const applyPose = () => {
    if (!camera) return false;
    camera.position.set(pose.x, pose.y, pose.z);
    if (controls?.target) controls.target.set(pose.tx, pose.ty, pose.tz);
    controls?.update?.();
    camera.lookAt(pose.tx, pose.ty, pose.tz);
    camera.updateMatrixWorld?.(true);
    viewer.invalidate?.();
    return true;
  };
  // KADRAJ UÇUŞU veri turunda yeniden başlayabilir: poz, kamera 500 ms boyunca
  // kıpırdamayana kadar yazılır. Son yazma ile okuma arası kısa — kare pozu taşır.
  const atPose = () => !!camera
    && Math.abs(camera.position.x - pose.x) < 0.02
    && Math.abs(camera.position.y - pose.y) < 0.02
    && Math.abs(camera.position.z - pose.z) < 0.02;
  let cameraHeld = false;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    applyPose();
    await wait(250);
    if (!atPose()) continue;
    await wait(500);
    if (atPose()) { cameraHeld = true; break; }
  }
  info.poseApplied = true;
  info.cameraHeld = cameraHeld;
  info.camera = camera ? {
    x: Number(camera.position.x.toFixed(3)),
    y: Number(camera.position.y.toFixed(3)),
    z: Number(camera.position.z.toFixed(3)),
  } : null;
  info.cameraMatchesPose = cameraHeld
    && Math.abs(camera.position.x - pose.x) < 0.05
    && Math.abs(camera.position.y - pose.y) < 0.05
    && Math.abs(camera.position.z - pose.z) < 0.05;

  const NAMES = { mark: "liveLastPoint", probe: "liveVirtualProbe", radar: "liveRadarDisk" };
  const group = liveScene.liveSceneGroup(state.scene);
  const countNamed = (name) => {
    let n = 0;
    group?.traverse?.((object) => { if (object?.name === name) n += 1; });
    return n;
  };
  // `three` çıplak adı ham `Runtime.evaluate` içinde çözülemez; dünya konumu
  // matristen okunur, projeksiyon için nesnenin KENDİ Vector3 sınıfı kullanılır.
  const world = (object) => {
    if (!object) return null;
    object.updateWorldMatrix?.(true, false);
    const e = object.matrixWorld?.elements;
    if (!e) return null;
    const r = (v) => Number(Number(v).toFixed(4));
    return { x: r(e[12]), y: r(e[13]), z: r(e[14]) };
  };
  const local = (object) => {
    if (!object) return null;
    const r = (v) => Number(Number(v).toFixed(4));
    return { x: r(object.position.x), y: r(object.position.y), z: r(object.position.z) };
  };
  const find = (name) => group?.getObjectByName?.(name) || null;

  const mark = find(NAMES.mark);
  const probe = find(NAMES.probe);
  const radar = find(NAMES.radar);
  const rect = document.getElementById("viewer")?.getBoundingClientRect?.() || null;

  info.group = !!group;
  if (group) {
    info.childNames = group.children.map((child) => String(child?.name || "(isimsiz)"));
    info.originChildren = group.children
      .filter((child) => Math.abs(Number(child?.position?.x) || 0) < 1e-6
        && Math.abs(Number(child?.position?.z) || 0) < 1e-6)
      .map((child) => String(child?.name || "(isimsiz)"));
  }
  info.counts = {
    mark: countNamed(NAMES.mark),
    probe: countNamed(NAMES.probe),
    radar: countNamed(NAMES.radar),
  };
  info.visible = {
    mark: mark?.visible === true,
    probe: probe?.visible === true,
    radar: radar?.visible === true,
  };
  info.local = { mark: local(mark), probe: local(probe), radar: local(radar) };
  info.world = { mark: world(mark), probe: world(probe), radar: world(radar) };
  info.markChildren = mark ? (mark.children || []).map((child) => String(child?.name || "(isimsiz)")) : null;
  info.markHasDeviceLabel = !!mark?.children?.some?.((child) => /Label$/.test(String(child?.name || "")));
  info.viewerRect = rect ? {
    x: Math.round(rect.x), y: Math.round(rect.y),
    width: Math.round(rect.width), height: Math.round(rect.height),
  } : null;
  info.devicePixelRatio = Number(globalThis.devicePixelRatio) || 1;
  info.module = String(document.body?.dataset?.module || "");
  info.status = String(document.getElementById("live-stream-status")?.textContent || "").trim().slice(0, 260);
  info.viewModePressed = document.getElementById("btn-live-mode-radar")?.getAttribute("aria-pressed") ?? null;

  // CİHAZIN EKRAN KONUMU: yakın çekim kırpması kameranın kendi izdüşümünden.
  // Radar halkalarının EKRANDAKİ merkezi de ölçülür: disk gövdesi cihazda olsa
  // bile halkalar kökende çiziliyorsa kare bunu ele verir.
  const canvas = document.querySelector("#viewer canvas");
  if (canvas && camera) {
    camera.updateMatrixWorld?.(true);
    camera.updateProjectionMatrix?.();
    const Vector3 = camera.position?.constructor;
    const box = canvas.getBoundingClientRect();
    const toScreen = (v) => {
      const p = v.clone().project(camera);
      return {
        x: Number((box.x + ((p.x + 1) / 2) * box.width).toFixed(1)),
        y: Number((box.y + ((1 - p.y) / 2) * box.height).toFixed(1)),
      };
    };
    const rectInfo = { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
    if (Vector3 && info.world.mark) {
      const p = new Vector3(info.world.mark.x, info.world.mark.y, info.world.mark.z).project(camera);
      info.deviceScreen = {
        x: Number((box.x + ((p.x + 1) / 2) * box.width).toFixed(1)),
        y: Number((box.y + ((1 - p.y) / 2) * box.height).toFixed(1)),
        ndcZ: Number(p.z.toFixed(3)),
        canvas: rectInfo,
      };
    } else {
      info.deviceScreen = null;
    }
    info.originScreen = Vector3 ? toScreen(new Vector3(0, 0, 0)) : null;
    // TEŞHİS: sahnedeki en büyük geometriler (karedeki halkalar hangi nesne?).
    const objects = [];
    group?.traverse?.((object) => {
      if (!object?.geometry || !Vector3) return;
      object.geometry.computeBoundingSphere?.();
      const bs = object.geometry.boundingSphere;
      if (!bs) return;
      object.updateWorldMatrix?.(true, false);
      const center = new Vector3(bs.center.x, bs.center.y, bs.center.z).applyMatrix4(object.matrixWorld);
      objects.push({
        name: String(object.name || "(isimsiz)"),
        type: String(object.type),
        parent: String(object.parent?.name || "-"),
        radiusM: Number(bs.radius.toFixed(2)),
        at: [Number(center.x.toFixed(2)), Number(center.y.toFixed(2)), Number(center.z.toFixed(2))],
        visible: object.visible !== false,
      });
    });
    info.objects = objects.sort((a, b) => b.radiusM - a.radiusM).slice(0, 10);
    const ringsGroup = radar?.getObjectByName?.("radarRingsGroup") || null;
    info.radarRings = Vector3 && ringsGroup
      ? ringsGroup.children.map((child) => {
        child.geometry?.computeBoundingSphere?.();
        const bs = child.geometry?.boundingSphere;
        if (!bs) return { type: String(child.type), radiusM: null, center: null, radiusPx: null };
        const center = new Vector3(bs.center.x, bs.center.y, bs.center.z);
        child.updateWorldMatrix?.(true, false);
        center.applyMatrix4(child.matrixWorld);
        const centerScreen = toScreen(center);
        const edgeScreen = toScreen(center.clone().add(new Vector3(bs.radius, 0, 0)));
        return {
          type: String(child.type),
          radiusM: Number(bs.radius.toFixed(2)),
          center: centerScreen,
          radiusPx: Number(Math.abs(edgeScreen.x - centerScreen.x).toFixed(1)),
        };
      })
      : [];
  } else {
    info.deviceScreen = null;
  }
  return { info, errors };
})()
