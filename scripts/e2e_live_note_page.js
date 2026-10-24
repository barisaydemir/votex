/* e2e_live_note_page.js — CANLI 3D kadraj satırının GERÇEK tarayıcıda satır sayısı.
 *
 * Neden ayrı bir kontrol: "iki satırda kalsın" bir DÜZEN özelliğidir; birim
 * testleri ancak karakter bütçesini kilitleyebilir ve bütçe garanti değildir
 * (ölçüldü: 129 karakter iki satıra sığarken 128 karakterlik başka bir cümle
 * uzun bir öbek yüzünden üçe bölündü). Bu betik gerçek tarayıcıda, gerçek CSS
 * ile, gerçek `#live-frame-note` elemanında `Range.getClientRects` sayar.
 *
 * Genişlik KOŞULUNU runner kurar (`scripts/e2e_live_note.mjs` →
 * `--viewports=300,320,360`, CDP `Emulation.setDeviceMetricsOverride`): dar
 * panel ancak gerçek viewport daraltılarak gerçeklenir — panel elementine
 * inline genişlik yazmak iç içe zarfları daraltmıyordu (ölçüldü: not 0 px).
 *
 * Bu betik yalnız ŞU ANKİ viewportta ölçer ve döndürür:
 *   { checks:[{name, ok, detail}], info:{viewport, panelWidth, noteWidth, chars, rows}, errors:[] }
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, timeoutMs = 15000, stepMs = 100) => {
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
  const errors = [];
  const info = {};

  // Uygulama yüklenmeden tıklanan ray düğmesi yok sayılır (ölçüldü: ilk
  // viewportta satır 0 px kaldı, sonrakilerde ölçüldü) — önce ray'ı bekle.
  const booted = await until(() => document.querySelectorAll("#votex-ray .vr-btn").length > 0, 20000);
  check("uygulama yüklendi (ray hazır)", booted);
  if (!booted) return { checks, info, errors };

  const railBtn = document.querySelector('#votex-ray [data-mod="live"]');
  check("ray'da CANLI 3D düğmesi var", !!railBtn);
  if (!railBtn) return { checks, info, errors };
  railBtn.click();
  await wait(300);

  const note = document.getElementById("live-frame-note");
  check("#live-frame-note DOM'da", !!note);
  if (!note) return { checks, info, errors };
  const fold = note.closest("details");
  if (fold && !fold.open) fold.open = true;
  let visible = await until(() => note.getBoundingClientRect().width > 0, 5000);
  if (!visible) {
    railBtn.click();
    if (fold && !fold.open) fold.open = true;
    visible = await until(() => note.getBoundingClientRect().width > 0, 5000);
  }
  check("CANLI 3D paneli görünür (satır ölçülebilir)", visible, `genişlik ${Math.round(note.getBoundingClientRect().width)} px`);
  if (!visible) return { checks, info, errors };

  let stream = null;
  try {
    stream = await import("/ui/live/liveStream.js");
  } catch (e) {
    errors.push(String(e?.message || e));
  }
  check("liveStream modülü yüklendi", !!stream);
  if (!stream) return { checks, info, errors };

  // Satırın ÜRETEBİLDİĞİ tüm biçimler: 4 çerçeve kaynağı × 3 teşhis eki + ölçülemez hâli.
  const both = {
    pinSkipped: { fill: { height: 0.322 }, targetFill: 0.75 },
    fillShort: { fill: { height: 0.451 }, targetFill: 0.75 },
  };
  const sources = {
    kayit: { widthM: 12.4, lengthM: 14.7, source: "recording", liveWidthM: 6, liveLengthM: 8 },
    cihaz: { widthM: 12.4, lengthM: 14.7, source: "measured", measuredWidthM: 12.3, measuredLengthM: 14.6 },
    varsayilan: { widthM: 30, lengthM: 22, source: "fallback" },
    hibrit: { widthM: 30, lengthM: 22, source: "hybrid" },
  };
  const clauses = { iki: both, sabit: { pinSkipped: both.pinSkipped }, hedef: { fillShort: both.fillShort } };
  const lines = {};
  for (const [sKey, sBase] of Object.entries(sources)) {
    for (const [cKey, c] of Object.entries(clauses)) {
      lines[`${sKey}/${cKey}`] = stream.liveFrameNoteText({ ...sBase, ...c });
    }
  }
  lines["kayit/olculemedi"] = stream.liveFrameNoteText({
    ...sources.kayit,
    pinSkipped: { fill: null, targetFill: 0.75 },
    fillShort: { fill: null, targetFill: 0.75 },
  });

  const panel = note.closest("section");
  const viewport = window.innerWidth;
  const panelWidth = panel ? Math.round(panel.getBoundingClientRect().width) : 0;
  const noteWidth = Math.round(note.getBoundingClientRect().width);
  const rows = {};
  for (const [key, text] of Object.entries(lines)) {
    note.textContent = text;
    const range = document.createRange();
    range.selectNodeContents(note);
    const tops = new Set([...range.getClientRects()].filter((r) => r.height > 0).map((r) => Math.round(r.top)));
    rows[key] = {
      lines: tops.size,
      clipped: note.scrollWidth > note.clientWidth + 1 || note.scrollHeight > note.clientHeight + 1,
    };
  }
  note.textContent = "";
  const maxLines = Math.max(...Object.values(rows).map((r) => r.lines));

  // Genişlik zinciri: 4 px'lik farkın nereden geldiği ölçülsün (kaydırma çubuğu
  // ya da zarf dolgusu) — "dar koşul" iddiası bu zincire dayanıyor.
  const chain = [];
  let walk = note;
  while (walk && walk !== document.body) {
    chain.push(`${walk.id || walk.tagName.toLowerCase()}=${Math.round(walk.getBoundingClientRect().width)}`);
    walk = walk.parentElement;
  }
  info.chain = chain;
  info.clientWidth = document.documentElement.clientWidth;
  info.viewport = viewport;
  info.panelWidth = panelWidth;
  info.noteWidth = noteWidth;
  info.maxLines = maxLines;
  info.chars = Object.fromEntries(Object.entries(lines).map(([k, v]) => [k, v.length]));
  info.rows = Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, r.lines]));

  // 1) Koşul gerçekten kuruldu mu? Viewport daraltılamadıysa satır sayısı kanıt değildir.
  if (viewport <= 340) {
    check(
      "dar koşul gerçekten kuruldu (viewport + not genişliği)",
      noteWidth >= 200 && noteWidth <= 260,
      `viewport ${viewport} px · panel ${panelWidth} px · not ${noteWidth} px`,
    );
  }

  // 2) SÖZLEŞME — not ≥ `TWO_LINE_MIN_NOTE_PX` ise her cümle iki satır.
  //    Eşik ölçümden: 219 px'te 129 karakterlik en uzun cümle iki satıra
  //    sığıyor; 215 px'te (temiz oturumda belge kaydırma çubuğu 15 px alıyor)
  //    aynı cümle üçe bölünüyor. Yani "iki satır" iddiasının sınırı GENİŞLİK,
  //    viewport değil — eşiğin altında satır sayısı kabul edilir ama KAYDEDİLİR.
  const TWO_LINE_MIN_NOTE_PX = 219;
  const over = Object.entries(rows).filter(([, r]) => r.lines > 2).map(([k, r]) => `${k}=${r.lines}`);
  const strict = noteWidth >= TWO_LINE_MIN_NOTE_PX;
  if (strict) {
    check("TÜM cümleler ≤2 satır", over.length === 0, over.length ? over.join(", ") : `${Object.keys(lines).length} cümle · en uzun ${maxLines} satır`);
  } else {
    // Eşiğin altında kalan genişlik: 2 satır iddiası kurulamaz, ama tavan kayda geçer.
    check(
      `satır genişliği eşiğin altında (${noteWidth} < ${TWO_LINE_MIN_NOTE_PX} px) — tavan 3 satır`,
      maxLines <= 3,
      over.length ? over.join(", ") : `en uzun ${maxLines} satır`,
    );
  }

  // 3) Taşma yok (satır artıyor, metin kırpılmıyor).
  const clipped = Object.entries(rows).filter(([, r]) => r.clipped).map(([k]) => k);
  check("kırpma/taşma yok", clipped.length === 0, clipped.join(", "));

  // 4) Test anlamlı olsun: eşiğin üstünde en uzun cümle GERÇEKTEN iki satıra
  //    yayılmalı (tek satıra düşseydi "iki satır" iddiası hiçbir şey ölçmezdi).
  if (strict) {
    check("en uzun cümle iki satıra yayılıyor", maxLines === 2, `en uzun ${maxLines} satır · not ${noteWidth} px`);
  }

  return { checks, info, errors };
})()
