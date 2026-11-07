/* e2e_panel_framing_page.js — HİBRİT panel bağlayıcılarının GERÇEK tarayıcı
 * kontrolü. Bu dosya SAYFA İÇİNDE koşar; runner `scripts/e2e_panel_framing.mjs`
 * içeriğini CDP `Runtime.evaluate` ile çalıştırır.
 *
 * Neden: birim testleri kararın girdilerini ölçer (kutu büyüdü mü) ve tazeleme
 * fonksiyonunu doğrudan çağırır; ama PANEL BAĞLAYICISI — ray düğmesi, ipucu
 * düğmesi, derinlik katmanı düğmesi, dünya düğmeleri ve dosya bırakma yolu —
 * yalnız DOM + modül rayı kurulunca çalışır. Bu kontrol o yolu koşturur ve
 * kamera/kadrajı 3B sahnenin GERÇEK durumundan okur (uydurma yok).
 *
 * Kullanıcının gördüğü arayüzden sürülür:
 *   · ray → HİBRİT düğmesi,
 *   · `#unified-sources` üzerine sürükle-bırak (tarayıcı yolunda panelin
 *     önerdiği yükleme biçimi; masaüstünde yerel diyalog birincildir),
 *   · `🚀 BAŞLAT`, `🟡 İpuçları`, `🗂 Katmanlar` ve `#unified-world-buttons`.
 *
 * Ölçülen sözleşmeler:
 *   1. analiz sonrası kamera kurulur ve sahnenin SİS zarfı çizilen içeriği
 *      kapsar (içerik sisten muaf),
 *   2. ipuçlarını GİZLEMEK içeriği küçültür → kamera KIPIRDAMAZ,
 *   3. derinlik katmanları havuz kutusunun içindedir → kamera KIPIRDAMAZ,
 *   4. dünya değişimi kadrajı çizilen içeriğe kurar (boş dünyada kıpırdamaz),
 *   5. ipuçları son kadraj KURULDUKTAN sonra açılırsa içerik kadrajın dışına
 *      büyür → kadraj tazelenir ve içerik kadrajın İÇİNDE kalır,
 *   6. görüntü kartı kaynak maskesi görüntüyle hizalıdır: eşleşen/eşik dışı
 *      pikseller boyanır, yeşil zemin ve renk şeridi SAYDAM kalır (sayaç satırı
 *      aynı ölçümü yazar),
 *   7. ISI GÖRÜNÜMÜ düğmesi 2D haritayı ve 3B yüzeyi birlikte çevirir: harita
 *      renkleri değişir, yüzey `support` moduna boyanır, not ölçülen desteği
 *      yazar; kabartma aynı kaldığı için KAMERA ve KADRAJ kıpırdamaz, geri
 *      dönüşte manyetik renk imzası aynen gelir.
 *
 * Dönüş: { checks:[{name, ok, detail}], info:{...}, errors:[...] }
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, timeoutMs = 30000, stepMs = 200) => {
    const t0 = performance.now();
    for (;;) {
      try {
        if (fn()) return true;
      } catch {
        /* henüz hazır değil */
      }
      if (performance.now() - t0 > timeoutMs) return false;
      await wait(stepMs);
    }
  };
  const checks = [];
  const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });

  const st = await import("/ui/app/state.js");
  const vf = await import("/ui/hybrid/viewFit.js");
  const wl = await import("/ui/app/worldLayers.js");
  const rail = await import("/ui/modules/rail.js");
  const hintEngine = await import("/ui/viewer/hintEngine.js");

  const scene = () => st.state.scene;
  const cam = () => st.state.camera;
  const drawnWorld = () => wl.worldForModule(rail.activeModule(), st.state.hybridWorld);
  const boxOf = (world) => vf.contentBoxForWorld(scene(), world);
  const pos = () => cam().position.clone();
  const movedBy = (a, b) => Number(a.distanceTo(b).toFixed(3));

  /** Kutunun köşelerinin kadrajdaki en büyük |NDC| değeri (1'den büyükse taşar). */
  const worstNdc = (box) => {
    if (!box || box.isEmpty()) return null;
    cam().updateMatrixWorld();
    let worst = 0;
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) {
          const p = box.min.clone().set(x, y, z).project(cam());
          worst = Math.max(worst, Math.abs(p.x), Math.abs(p.y));
        }
      }
    }
    return Number(worst.toFixed(3));
  };

  /** Sis faktörü (0 = net, 1 = tamamen sisli). */
  const fogFactor = (distance) => {
    const fog = scene()?.fog;
    if (!fog || !(fog.far > fog.near)) return 0;
    return Math.min(1, Math.max(0, (distance - fog.near) / (fog.far - fog.near)));
  };

  /** Kamera merkezden uzaklığı + içerik köşegeni → içeriğin en uzak köşesi. */
  const contentFarDistance = () => {
    const box = boxOf(drawnWorld());
    if (box.isEmpty()) return 0;
    const center = box.getCenter(box.min.clone());
    return pos().distanceTo(center) + box.getSize(center.clone()).length() / 2;
  };

  const info = { module: null, fog: null, cameraDistance: null, worlds: {} };
  const errors = [];
  const onError = (e) => errors.push(String(e?.message || e));
  window.addEventListener("error", (e) => onError(e.error || e.message));
  window.addEventListener("unhandledrejection", (e) => onError(e.reason));

  // ── 1) Ray → HİBRİT (gerçek düğme) ──────────────────────────────
  const railBtn = document.querySelector('#votex-ray [data-mod="hybrid"]');
  check("ray'da HİBRİT düğmesi var", !!railBtn);
  if (!railBtn) return { checks, info, errors };
  railBtn.click();
  const panelReady = await until(
    () =>
      document.getElementById("btn-unified-start")
      && document.getElementById("unified-hints-toggle")
      && document.getElementById("unified-depth-layers-toggle")
      && document.getElementById("unified-sources")
      && document.querySelector("#unified-world-buttons [data-world]"),
    20000,
  );
  info.module = document.body.dataset.module;
  check("HİBRİT paneli bağlandı (ray → panel)", panelReady && info.module === "hybrid", `modül=${info.module}`);

  // ── 2) Sentetik girdiler: panelin tarayıcı yolu (sürükle-bırak) ──
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 240;
  const ctx = canvas.getContext("2d");
  for (let y = 0; y < 240; y++) {
    const t = y / 239;
    ctx.fillStyle = `hsl(${240 * t}, 90%, ${50 - 20 * Math.abs(0.5 - t) * 2}%)`;
    ctx.fillRect(0, y, 20, 1); // sol renk şeridi (LUT: yukarı sıcak → aşağı soğuk)
  }
  ctx.fillStyle = "rgb(0,140,60)";
  ctx.fillRect(20, 0, 300, 240); // yeşil zemin = veri yok
  ctx.fillStyle = "rgb(230,40,40)";
  ctx.fillRect(90, 60, 70, 50); // pozitif anomali
  ctx.fillStyle = "rgb(20,30,150)";
  ctx.fillRect(200, 140, 60, 45); // negatif anomali
  ctx.fillStyle = "rgb(150, 150, 150)";
  ctx.fillRect(250, 30, 30, 30); // gri: şerit paletine uymaz = eşik dışı (900 px)
  const png = await new Promise((r) => canvas.toBlob(r, "image/png"));
  const imageFile = new File([png], "e2e_sentetik_elic.png", { type: "image/png" });

  const rows = ["x,y,z,magnetic"];
  for (let i = 0; i < 40; i++) {
    const x = (i % 8) * 3;
    const y = Math.floor(i / 8) * 3;
    rows.push(`${x},${y},${i % 10},${(200 * Math.sin(i / 3) - 60).toFixed(1)}`);
  }
  const dataFile = new File([rows.join("\n")], "e2e_sentetik.csv", { type: "text/csv" });

  const dt = new DataTransfer();
  dt.items.add(imageFile);
  dt.items.add(dataFile);
  document
    .getElementById("unified-sources")
    .dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
  const loadNote = () => document.getElementById("unified-load-status")?.textContent || "";
  const loaded = await until(() => /yüklendi/.test(loadNote()), 25000);
  check("görüntü + veri yüklendi (panel satırı)", loaded, loadNote());

  // ── 3) Analiz (gerçek BAŞLAT düğmesi) ───────────────────────────
  const startBtn = document.getElementById("btn-unified-start");
  check("BAŞLAT etkin (girdiler hazır)", !!startBtn && !startBtn.disabled);
  startBtn?.click();
  const built = await until(() => scene()?.getObjectByName("unifiedScene") && cam(), 90000, 300);
  check("birleşik analiz 3B sahneyi kurdu", built);
  if (!built) return { checks, info, errors };

  info.fog = { near: Number(scene().fog.near.toFixed(2)), far: Number(scene().fog.far.toFixed(2)) };
  info.cameraDistance = Number(pos().length().toFixed(2));

  // ── 3b) Görüntü kartı KAYNAK MASKESİ (analizden gelen piksel sınıfları) ──
  const maskCanvas = document.getElementById("unified-mask-canvas");
  const maskNote = document.getElementById("unified-mask-note");
  const imgCanvas = document.getElementById("unified-image-canvas");
  const noteText = maskNote?.textContent || "";
  check(
    "maske katmanı görüntü tuvaliyle aynı bitmap (hizalı)",
    !!maskCanvas && !!imgCanvas && maskCanvas.width === imgCanvas.width && maskCanvas.height === imgCanvas.height,
    `${maskCanvas?.width}×${maskCanvas?.height} · görüntü ${imgCanvas?.width}×${imgCanvas?.height}`,
  );
  check(
    "maske sayacı yazıldı (eşleşen · eşik dışı · zemin)",
    !!maskNote && maskNote.style.display !== "none" && /kaynak maskesi: eşleşen [\d.]+ · eşik dışı [\d.]+ · zemin [\d.]+/.test(noteText),
    noteText.slice(0, 140),
  );

  // Boyanan pikseller: eşleşen/eşik dışı görünür, zemin + şerit saydam.
  let painted = 0;
  let totalPx = 0;
  let stripPainted = 0;
  let anomalyPositive = -1;
  let anomalyNegative = -1;
  if (maskCanvas) {
    const mw = maskCanvas.width;
    const mh = maskCanvas.height;
    const data = maskCanvas.getContext("2d").getImageData(0, 0, mw, mh).data;
    const alphaAt = (x, y) => data[(Math.round(y) * mw + Math.round(x)) * 4 + 3];
    // Şerit ekranda x < 20/320 oranında: orada HİÇ boyama olmamalı.
    const stripEdge = Math.floor((18 / 320) * mw);
    for (let y = 0; y < mh; y++) {
      for (let x = 0; x < mw; x++) {
        const a = data[(y * mw + x) * 4 + 3];
        totalPx++;
        if (a > 0) {
          painted++;
          if (x < stripEdge) stripPainted++;
        }
      }
    }
    // Sentetik anomalilerin ekran karşılığı (görüntü 320×240 → tuval oranı).
    anomalyPositive = alphaAt((125 / 320) * mw, (85 / 240) * mh);
    anomalyNegative = alphaAt((230 / 320) * mw, (162 / 240) * mh);
  }
  info.mask = { painted, totalPx, stripPainted, note: noteText.slice(0, 140) };
  check("maske zemin/şerit SAYDAM kalır", totalPx > 0 && painted > 0 && stripPainted === 0, `boyanan=${painted}/${totalPx} · şeritte boyanan=${stripPainted}`);
  check(
    "maske sınıfları anomalilerin üstünde boyanıyor",
    anomalyPositive > 0 && anomalyNegative > 0,
    `pozitif alfa=${anomalyPositive} · negatif alfa=${anomalyNegative}`,
  );
  check(
    "boyanan alan ölçüyle uyuşur (zemin çoğunluk, tüm tuval değil)",
    painted / Math.max(1, totalPx) < 0.35,
    `oran=${(painted / Math.max(1, totalPx)).toFixed(3)}`,
  );

  // İkinci satır: eşik dışı piksellerin TON kümeleri + ölçülen gerekçe.
  const noteLines = noteText.split("\n").filter(Boolean);
  const reasonLine = noteLines[1] || "";
  info.mask.reasonLine = reasonLine;
  check("eşik dışı sayacı kartta ölçüldü (900 px gri blok)", /eşik dışı 900 /.test(noteText), noteText.slice(0, 90));
  check(
    "kart ikinci satırı kümeleri ve gerekçeyi yazar (ton · px · pay · neden)",
    /^eşik dışı kümeleri \(en sık neden →\): \S+ 900 px \(%100\) · .+/.test(reasonLine),
    reasonLine,
  );

  // ── 4) Kadraj + sis: çizilen içerik siparişte ve sisten muaf ────
  const hybridBox = boxOf("hybrid");
  check("HİBRİT dünyası çiziliyor (içerik kutusu dolu)", !hybridBox.isEmpty());
  info.worlds.hybrid = { worstNdc: worstNdc(hybridBox), fogAtFarCorner: Number(fogFactor(contentFarDistance()).toFixed(3)) };
  check("kadraj çizilen içeriği kapsıyor (|NDC| ≤ 1)", (worstNdc(hybridBox) ?? 9) <= 1, `en büyük |NDC|=${worstNdc(hybridBox)}`);
  // Eşitlik DEĞİL tolerans: mesafe kayan noktada sınıra 1e-16 yaklaşabiliyor,
  // ölçümün anlamı "içerik sisten muaf" (sis faktörü ≈ 0).
  const NO_FOG = 1e-6;
  check(
    "sis zarfı içeriği kapsıyor (içerik sisten MUAF)",
    fogFactor(contentFarDistance()) <= NO_FOG && scene().fog.near >= 45,
    `sis=${info.fog.near}/${info.fog.far} · içeriğin en uzak köşesinde sis ${fogFactor(contentFarDistance())}`,
  );

  const hintGroup = scene().getObjectByName("hybridHints");
  const layerGroup = scene().getObjectByName("hybridDepthLayers");
  const hintToggle = document.getElementById("unified-hints-toggle");
  const layerToggle = document.getElementById("unified-depth-layers-toggle");
  const hintsOn = () => hintEngine.isHintsVisible();

  // ── 5) İpuçlarını GİZLE → içerik küçülür → kamera kıpırdamaz ────
  if (hintsOn()) {
    const p0 = pos();
    hintToggle.click();
    const hidden = await until(() => hintsOn() === false && hintGroup?.visible === false, 10000);
    const p1 = pos();
    check("ipuçları gizlendi (düğme + katman)", hidden, hintToggle.textContent);
    check("içerik küçülünce kamera KIPIRDAMAZ", movedBy(p0, p1) === 0, `hareket=${movedBy(p0, p1)} m`);
  } else {
    check("ipuçları gizlendi (düğme + katman)", hintGroup?.visible === false, "başlangıçta gizliydi");
  }

  // ── 6) Derinlik katmanları: havuz kutusunun içinde → kıpırdamaz ─
  const layerStart = layerGroup?.visible;
  const pl0 = pos();
  layerToggle.click();
  await until(() => layerGroup?.visible !== layerStart, 8000);
  const pl1 = pos();
  layerToggle.click();
  await until(() => layerGroup?.visible === layerStart, 8000);
  const pl2 = pos();
  check("derinlik katmanı düğmesi katmanı açıp kapatıyor", layerGroup?.visible === layerStart, layerToggle.textContent);
  check(
    "derinlik katmanları kadrajı oynatmaz (havuz kutusunun içinde)",
    movedBy(pl0, pl1) === 0 && movedBy(pl1, pl2) === 0,
    `hareket=${movedBy(pl0, pl1)}/${movedBy(pl1, pl2)} m`,
  );

  // ── 7) Dünya değişimi: kadraj çizilen dünyaya kurulur ───────────
  for (const world of ["csv", "elic", "hybrid"]) {
    const btn = document.querySelector(`#unified-world-buttons [data-world="${world}"]`);
    if (!btn) {
      check(`dünya düğmesi var: ${world}`, false);
      continue;
    }
    const before = pos();
    btn.click();
    await until(() => drawnWorld() === world, 10000);
    await wait(600);
    const box = boxOf(world);
    const after = pos();
    const note = document.getElementById("unified-world-note")?.textContent || "";
    info.worlds[world] = { empty: box.isEmpty(), worstNdc: worstNdc(box), moved: movedBy(before, after), note };
    if (box.isEmpty()) {
      // Boş görünüm: kadraj kurulacak içerik yok → kamera KIPIRDAMAZ ve söylenir.
      check(
        `${world}: çizilen katman yok → kamera kıpırdamaz + söylenir`,
        movedBy(before, after) === 0 && /çizilen katman yok/i.test(note),
        `hareket=${movedBy(before, after)} m · not="${note}"`,
      );
    } else {
      check(
        `${world}: kadraj çizilen içeriğe kuruldu (|NDC| ≤ 1)`,
        (worstNdc(box) ?? 9) <= 1,
        `en büyük |NDC|=${worstNdc(box)} · hareket=${movedBy(before, after)} m`,
      );
    }
  }

  // ── 8) İpuçlarını son kadrajdan SONRA aç → tazeleme + kadraj ─────
  const beforeShow = pos();
  hintToggle.click();
  const shown = await until(() => hintsOn() === true && hintGroup?.visible === true, 10000);
  await wait(600);
  const afterShow = pos();
  const grownBox = boxOf("hybrid");
  check("ipuçları yeniden açıldı", shown, hintToggle.textContent);
  check(
    "içerik büyüyünce kadraj TAZELENİR (kamera oynar)",
    movedBy(beforeShow, afterShow) > 0,
    `hareket=${movedBy(beforeShow, afterShow)} m`,
  );
  check(
    "tazeleme sonrası ipucu katmanı kadrajın İÇİNDE",
    (worstNdc(grownBox) ?? 9) <= 1,
    `en büyük |NDC|=${worstNdc(grownBox)}`,
  );
  check(
    "tazeleme sonrası sis zarfı hâlâ içeriği kapsıyor",
    fogFactor(contentFarDistance()) <= NO_FOG,
    `sis=${info.fog.near}/${info.fog.far} · içerik ${contentFarDistance().toFixed(1)} m`,
  );

  // ── 9) 2D harita hücreleri DESTEĞE göre solar (gerçek çizim kodu) ──
  // İki hücre aynı nT, farklı ölçüm desteği: az ölçülmüş hücre zemin rengine
  // yakın, çok ölçülmüş hücre tam manyetik renkte çizilir.
  const ua = await import("/ui/hybrid/unifiedAnalysis.js");
  // Tuval 320: künye kutuvu haritanın ALT kenarında kalır, hücre merkezleri
  // künyenin altına girmez (40 px tuvalde künye hücreleri örtüyordu).
  const cellPixel = (cells, gx) => {
    const size = 320;
    const c = ua.createUnified2DMap(cells, [], size, size, 500, null, { gridRes: 2 });
    const step = size / 2;
    return c.getContext("2d").getImageData(Math.round((gx + 0.5) * step), Math.round(step / 2), 1, 1).data;
  };
  const supportCells = [
    { gx: 0, gy: 0, nT: 400, pixelCount: 100 },
    { gx: 1, gy: 0, nT: 400, pixelCount: 1 },
  ];
  const strong = cellPixel(supportCells, 0);
  const weak = cellPixel(supportCells, 1);
  info.supportFade = { strongRgb: [strong[0], strong[1], strong[2]], weakRgb: [weak[0], weak[1], weak[2]] };
  check(
    "az ölçülmüş hücre DESTEĞE göre solar (2D harita, gerçek çizim)",
    strong[0] > weak[0] + 20 && weak[0] > 41 && strong[3] === 255,
    `destekli rgb=${strong[0]},${strong[1]},${strong[2]} · zayıf rgb=${weak[0]},${weak[1]},${weak[2]} (zemin ≈41)`,
  );

  // ── 10) ISI GÖRÜNÜMÜ: manyetik ↔ ÖLÇÜLEN destek (2D + 3B) ─────
  // Gerçek düğme: 2D haritanın çizdiği renkler değişir, 3B yüzey ısı moduna
  // boyanır; kabartma/geometri aynı kaldığı için kadraj ve KAMERA kıpırdamaz.
  const gr = await import("/ui/hybrid/gridRender.js");
  const mapCanvasEl = document.getElementById("unified-map-canvas");
  const heatBtn = document.getElementById("unified-support-heat-toggle");
  const heatNote = document.getElementById("unified-support-heat-note");
  const surfaceMesh = (() => {
    let found = null;
    scene()?.traverse((obj) => {
      if (!found && obj.userData?.surfaceView) found = obj;
    });
    return found;
  })();
  /** 2D haritanın piksel renk imzası (deterministik çizim → birebir kıyaslanır). */
  const mapSignature = () => {
    if (!mapCanvasEl?.width) return "";
    const data = mapCanvasEl.getContext("2d").getImageData(0, 0, mapCanvasEl.width, mapCanvasEl.height).data;
    const seen = new Set();
    for (let i = 0; i < data.length; i += 4) seen.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
    return [...seen].sort().join("|");
  };
  check("ısı görünümü düğmesi var (sahne katmanları)", !!heatBtn && !!heatNote, heatBtn?.textContent || "");
  if (heatBtn && surfaceMesh && mapCanvasEl) {
    const sigMagnetic = mapSignature();
    const h0 = pos();
    const hBox = boxOf(drawnWorld());
    heatBtn.click();
    const heatOn = await until(() => gr.isSupportHeatView() === true && surfaceMesh.userData.surfaceViewMode === "support", 8000);
    await wait(400);
    const sigHeat = mapSignature();
    const h1 = pos();
    const hBoxAfter = boxOf(drawnWorld());
    info.heat = {
      note: (heatNote?.textContent || "").slice(0, 260),
      mapColorsMagnetic: sigMagnetic.split("|").filter(Boolean).length,
      mapColorsHeat: sigHeat.split("|").filter(Boolean).length,
      surfaceMode: surfaceMesh.userData.surfaceViewMode,
      moved: movedBy(h0, h1),
    };
    check("ısı görünümü 3B yüzeyi destek moduna boyadı", heatOn, heatBtn.textContent);
    check(
      "ısı görünümü 2D haritayı yeniden çizdi (renkler değişti)",
      sigHeat.length > 0 && sigHeat !== sigMagnetic,
      `manyetik ${info.heat.mapColorsMagnetic} renk → ısı ${info.heat.mapColorsHeat} renk`,
    );
    check(
      "ısı notu ölçülen desteği yazar (uydurma sayı yok)",
      /Isı görünümü açık/.test(info.heat.note) && /(destek \d+–\d+ ölçüm|destek ölçülemedi)/.test(info.heat.note),
      info.heat.note,
    );
    check(
      "ısı notu haritanın KAYNAK dökümünü sayıyla yazar",
      /Haritada kaynak:/.test(info.heat.note) && /(görüntü|CSV)/.test(info.heat.note),
      info.heat.note,
    );
    check(
      "görünüm değişimi kamera ve kadrajı kıpırdatmaz (kabartma aynı yüzey)",
      movedBy(h0, h1) === 0 && hBoxAfter.equals(hBox),
      `hareket=${movedBy(h0, h1)} m · kutu ${hBoxAfter.equals(hBox) ? "aynı" : "değişti"}`,
    );

    // ISI GEÇİŞİ MALİYETİ: tıklama yüzey boyama + 2D harita yeniden çizimi +
    // kopyadır. Gerçek karelerde ölçüldü (1869×1028 … 3840×1080, 1213…4092
    // hücre): sıcak geçiş medyanı 2.2–5.2 ms, p95 ≤ 8 ms, ilk (soğuk) tıklama
    // 2.5–8.6 ms. Bu yüzden KARE BİRLEŞTİRMESİ GEREKMEZ; eşik yalnız gerilemeyi
    // yakalamak için 2 kare (33 ms) — aşılırsa tazeleme `scheduleLiveTiers`
    // kuyruğuna bağlanmalı (kapsam: gridRes 64 → 4096 hücre; maliyet res²).
    const toggleTimes = [];
    for (let i = 0; i < 5; i += 1) {
      const t0 = performance.now();
      heatBtn.click();
      toggleTimes.push(performance.now() - t0);
    }
    // Ölçüm döngüsü 5 tıklama yaptı (tek sayı): görünüm "destek"te kalır.
    await wait(300);
    toggleTimes.sort((a, b) => a - b);
    const toggleMedian = toggleTimes[Math.floor(toggleTimes.length / 2)];
    info.heatToggleMs = toggleTimes.map((t) => +t.toFixed(2));
    check(
      "ısı geçişi tıklaması kare bütçesinde (gerçek kare, kare birleştirmesi gerekmiyor)",
      toggleMedian <= 33,
      `medyan ${toggleMedian.toFixed(1)} ms · koşumlar ${info.heatToggleMs.join("/")} ms`,
    );
    // Geri dönüş: ölçüm döngüsünden sonra görünüm hangi durumda kalırsa kalsın
    // MANYETİĞE dönülür ve renk imzası BİREBİR karşılaştırılır (çizim deterministik).
    if (gr.isSupportHeatView()) heatBtn.click();
    const back = await until(() => gr.isSupportHeatView() === false && surfaceMesh.userData.surfaceViewMode === "magnetic", 8000);
    await wait(400);
    check(
      "geri dönüşte manyetik görünüm ve harita renkleri aynen gelir",
      back && mapSignature() === sigMagnetic,
      heatBtn.textContent,
    );
  }

  // ── 11) KAYNAK DESENİ: renk desteği kodlarken kaynak ÇİZGİYLE okunur ──
  // Aynı hücreler iki kez çizilir (kaynak bilgisiyle / bilgisiz): fark YALNIZ
  // desendir. Yalnız görüntü hücresinde fark 0 olmalı — desen oraya konmaz.
  const sm = await import("/ui/hybrid/sourceMask.js");
  const sourceCells = [
    { gx: 0, gy: 0, nT: 300, pixelCount: 20 },
    { gx: 1, gy: 0, nT: 300, sources: ["csv"], csvCount: 3 },
    { gx: 0, gy: 1, nT: 300, sources: ["image", "csv"], csvCount: 2, imageCount: 4 },
    { gx: 1, gy: 1, nT: 300, sources: ["image"], imageCount: 6 },
  ];
  const size = 320;
  const draw = (cells) => ua.createUnified2DMap(cells, [], size, size, 500, null, { gridRes: 2, view: "support" });
  const hatched = draw(sourceCells);
  const plain = draw(sourceCells.map((c) => ({ gx: c.gx, gy: c.gy, nT: c.nT })));
  const maxDiff = (x0, y0, x1, y1) => {
    const a = hatched.getContext("2d").getImageData(x0, y0, x1 - x0, y1 - y0).data;
    const b = plain.getContext("2d").getImageData(x0, y0, x1 - x0, y1 - y0).data;
    let max = 0;
    for (let i = 0; i < a.length; i += 4) {
      max = Math.max(max, Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
    }
    return max;
  };
  const half = size / 2;
  info.sourceHatch = {
    csvOnly: maxDiff(half + 2, 2, size - 2, half - 2),
    fusion: maxDiff(2, half + 2, half - 2, size - 2),
    imageOnly: maxDiff(2, 2, half - 2, half - 2),
    breakdown: sm.sourceBreakdown(sourceCells),
  };
  check(
    "kaynak deseni YALNIZ CSV katkılı hücrelere çizilir",
    info.sourceHatch.csvOnly > 60 && info.sourceHatch.fusion > 60 && info.sourceHatch.imageOnly === 0,
    `csv=${info.sourceHatch.csvOnly} · füzyon=${info.sourceHatch.fusion} · görüntü=${info.sourceHatch.imageOnly} (0 = desen yok)`,
  );

  info.hintLayer = { children: hintGroup?.children?.length ?? 0, visible: hintGroup?.visible };
  return { checks, info, errors };
})()
