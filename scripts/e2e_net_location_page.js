/* e2e_net_location_page.js — Konum (internet) panelinin GERÇEK Chromium ölçümü.
 * Bu dosya SAYFA İÇİNDE koşar; runner (`scripts/e2e_net_location.mjs`) içeriğini
 * CDP `Runtime.evaluate` ile yükler, sonra adım adım çağırır.
 *
 * Neden: birim testleri kararı SAHTE `getCurrentPosition` ile ölçer; tarayıcının
 * GERÇEK `maximumAge` davranışını, `position.timestamp`ini ve verilmiş gerçek
 * izni kurmaz. Bu betik gerçek düğmeleri sürer ve panelin yazdığı satırları
 * `localStorage` (`votex-net-konum-v1`) ile karşılaştırır.
 *
 * Ara katman yalnız KAYIT tutar (`maximumAge`, `timestamp`, teslim anı); yanıtı
 * geciktirmez ve damgayı DEĞİŞTİRMEZ. Teslim anı yine de damgadan sonradır
 * (Chrome konumu kendi çözer) — "at = timestamp" iddiası bu farkla sınanır.
 *
 * Panel bağlanması `prepare()`te beklenir (`data-net-konum-bound`); sonrasında
 * düğmeye TEK kez basılır. Meşgul bekleme/retry döngüsü yoktur: her adım
 * "yeni düzeltme depoya yazıldı" koşuluna oturur (`settle`), depo yazımı ile
 * `render` aynı görevde koştuğu için satırlar o anda kesindir.
 *
 * Adımlar (runner sırayla çağırır, aralarda CDP ile konumu değiştirir):
 *   prepare()     → ray → SİSTEM, katı aç, gerçek izinli konumu hazırla
 *   manual()      → 📍 Konumu bul (elle): maximumAge 0 + at = timestamp
 *   auto()        → Otomatik yenile 1 dk: maximumAge 60000 (önbellek olabilir)
 *   manualFresh() → tekrar elle: önbellek yok, taze zaman damgası
 *   ipPair()      → iki IP düzeltmesi (ağ katmanında karşılanır): yön oku ÇİZİLMEMELİ
 *
 * Dönüş: { checks:[{name, ok, detail}], info:{...}, errors:[...] }
 */
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, timeoutMs = 20000, step = 150) => {
    const t0 = performance.now();
    for (;;) {
      let ok = false;
      try {
        ok = !!fn();
      } catch {
        ok = false;
      }
      if (ok) return true;
      if (performance.now() - t0 > timeoutMs) return false;
      await wait(step);
    }
  };
  const STORAGE_KEY = "votex-net-konum-v1";
  /** Otomatik turun `maximumAge` sınırı (`NET_DEVICE_CACHE_MAX_AGE_MS`). */
  const AUTO_TICK_MAX_AGE_MS = 60000;
  const el = (id) => document.getElementById(id);
  const store = () => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    } catch {
      return null;
    }
  };
  const phase = () => {
    const out = { checks: [], info: {}, errors: [] };
    out.info.startedAt = Math.round(performance.now());
    const check = (name, ok, detail = "") => out.checks.push({ name, ok: !!ok, detail: String(detail) });
    return { out, check };
  };

  /** Kayıtlı çağrıların kısa dökümü — hangi adım hangi çağrıyı eşleştirdi? */
  const callSnapshot = () => state.calls.map((call, index) => ({
    index,
    maximumAge: call.maximumAge,
    requestedAt: call.requestedAt,
    deliveredAt: call.deliveredAt,
    timestamp: call.timestamp,
  }));

  /** Çağrı kayıtları (ara katman) — ölçümün tek durumu. */
  const state = { calls: [] };
  window.__netProbe = state;

  /**
   * İzin durumunu ARKA PLANDA izle — geçiş ANI aynı sayfa saatinde yazılsın.
   * `changeOffsetMs` hükmü buradan gelir (ikinci bir saat/formül yok);
   * `Permissions API` yoksa/hata verirse kayıt boş kalır, "değişti" UYDURULMAZ.
   */
  state.watchPermission = async () => {
    const seen = [];
    const stamp = () => Math.round(performance.now());
    try {
      const status = await navigator.permissions.query({ name: "geolocation" });
      seen.push({ at: stamp(), state: status.state, how: "ilk" });
      status.onchange = () => seen.push({ at: stamp(), state: status.state, how: "değişim" });
      return { seen, status };
    } catch (error) {
      return { seen, status: null, error: String(error?.message || error) };
    }
  };

  /** Depodaki son düzeltme bu çağrıdan mı geldi? (damga + konum birlikte) */
  const fixStored = (call) => {
    const stored = store();
    return !!call && !!stored?.last
      && stored.last.at === call.timestamp
      && stored.last.lat === call.lat;
  };

  /**
   * Panel yeni düzeltmeyi yazana kadar bekle.
   * Cihaz çağrısı varsa depo O çağrının damgasına oturmalı (önbellekli turda
   * damga eskisinin aynısıdır — "değişti" koşulu yanlış olurdu); geolocation
   * çağrısı yoksa (IP) depo yeni bir `at` almalı.
   */
  const settle = async (beforeCalls, beforeAt, timeoutMs = 25000) => {
    const ok = await until(() => {
      const call = state.calls[beforeCalls] || null;
      if (call) return fixStored(call);
      const last = store()?.last?.at ?? null;
      return last !== null && last !== beforeAt;
    }, timeoutMs);
    return { stored: ok ? store() : null, call: state.calls[beforeCalls] || null };
  };

  /** Düğmeye BİR kez bas; panel düzeltmeyi yazınca oku. */
  state.findFix = async (timeoutMs = 25000) => {
    const beforeCalls = state.calls.length;
    const beforeAt = store()?.last?.at ?? null;
    el("btn-netkonum-fetch").click();
    return settle(beforeCalls, beforeAt, timeoutMs);
  };

  /** İzin durumu (Permissions API) — "izin verildi" UYDURULMAZ. */
  const permissionState = async () => {
    try {
      const status = await navigator.permissions?.query({ name: "geolocation" });
      return status?.state || "yok";
    } catch (error) {
      return `hata: ${error?.message || error}`;
    }
  };

  /** Panel düğümü bağlanana kadar bekle (asenkron modül yüklemesi). */
  const waitBound = (fetchBtn) => until(() => fetchBtn?.dataset?.netKonumBound === "1", 60000);

  /** SİSTEM → Konum (internet) panelini aç; check yazmaz (hazırlık ortak kapısı). */
  const openPanel = async () => {
    const booted = await until(() => document.querySelectorAll("#votex-ray .vr-btn").length > 0, 45000);
    const fetchBtn = el("btn-netkonum-fetch");
    const sysBtn = document.querySelector('#votex-ray [data-mod="sys"]');
    const fold = el("netkonum-fold");
    let visible = false;
    // Modül geçişi asenkron: erken tıklama düşebilir — görünene kadar dene.
    for (let attempt = 0; sysBtn && attempt < 12 && !visible; attempt += 1) {
      sysBtn.click();
      await wait(350);
      if (fold && !fold.open) fold.open = true;
      await wait(150);
      visible = (fetchBtn?.getBoundingClientRect().width || 0) > 0;
    }
    const width = Math.round(fetchBtn?.getBoundingClientRect().width || 0);
    return { booted, sysBtn, fold, fetchBtn, visible, width };
  };

  /**
   * Ara katman: yalnız KAYIT. Zaman damgası ve yanıt gecikmesi DEĞİŞMEZ.
   * `getCurrentPosition` prototipte yaşar; örnek üzerinde tanımlanır ve
   * KİMLİĞİ doğrulanır (sessizce kurulmamış olması ölçümü yalancı yapardı).
   * Bir kez kurulur — ikinci çağrı yeniden sarmaz (çift kayıt olmaz).
   */
  state.installRecorder = () => {
    if (state.recorderInstalled) return true;
    const geolocation = navigator.geolocation;
    if (!geolocation || typeof geolocation.getCurrentPosition !== "function") return false;
    const real = geolocation.getCurrentPosition.bind(geolocation);
    const wrapped = (ok, fail, opts) => {
      const requestedAt = Date.now();
      real((position) => {
        state.calls.push({
          maximumAge: opts?.maximumAge ?? null,
          timeout: opts?.timeout ?? null,
          requestedAt,
          deliveredAt: Date.now(),
          timestamp: Number(position?.timestamp) || null,
          lat: position?.coords?.latitude ?? null,
          lon: position?.coords?.longitude ?? null,
        });
        ok(position);
      }, fail, opts);
    };
    Object.defineProperty(geolocation, "getCurrentPosition", {
      configurable: true,
      writable: true,
      value: wrapped,
    });
    state.recorderInstalled = geolocation.getCurrentPosition === wrapped;
    // İzin kanıtı GERÇEK fonksiyonu çağırır: kayda yazmadan (istem kanıtı).
    state.realGetCurrentPosition = real;
    return state.recorderInstalled;
  };

  state.prepare = async () => {
    const { out, check } = phase();
    // Ölçüm TEMİZ depoyla başlar: önceki koşumun düzeltmesi yön/başlık
    // kararına sızamaz (ölçüldü 0.4.755: 87,6 km'lik eski IP düzeltmesi).
    const stale = store()?.last || null;
    out.info.staleStore = stale ? { at: stale.at, lat: stale.lat, lon: stale.lon } : null;
    check(
      "ölçüm deposu eski düzeltmeden arınmış (koşum temiz başlar)",
      !stale,
      stale ? `eski ${stale.lat}, ${stale.lon}` : "temiz",
    );
    const panel = await openPanel();
    const { sysBtn, fold, fetchBtn } = panel;
    check("uygulama yüklendi (ray hazır)", panel.booted);
    if (!panel.booted) return out;

    check("ray'da SİSTEM düğmesi var", !!sysBtn);
    if (!sysBtn) return out;
    check("#netkonum-fold DOM'da", !!fold);
    check("Konum (internet) paneli görünür", panel.visible, `genişlik ${panel.width} px`);
    if (!panel.visible) return out;

    // Bağlanmadan önce düğme KAPALI ve satır 'hazırlanıyor…' olmalı: ilk
    // tıklama sessizce yutulmaz. `index.html` bu durumu statik taşır.
    const markup = await (async () => {
      try {
        const res = await fetch("/index.html", { cache: "no-store" });
        return await res.text();
      } catch {
        return "";
      }
    })();
    const staticDisabled = /id="btn-netkonum-fetch"[^>]*\bdisabled\b/.test(markup);
    const staticPreparing = /id="netkonum-status"[^>]*>[^<]*hazırlanıyor/.test(markup);
    check("bağlanmadan önce düğme markup'ta KAPALI", staticDisabled, markup ? "" : "markup okunamadı");
    check("bağlanmadan önce durum satırı 'hazırlanıyor' der", staticPreparing, markup ? "" : "markup okunamadı");

    // Panel bağlanması ASENKRON (`desktopModule(() => import(...))`): önce bekle.
    // Soğuk Vite dönüşümünde bağlanma 20 s'yi aşabiliyor (ölçüldü 0.4.750).
    const bound = await waitBound(fetchBtn);
    check("panel bağlandı (data-net-konum-bound)", bound, fetchBtn?.dataset?.netKonumBound ?? "yok");
    if (!bound) return out;

    check("bağlanınca '📍 Konumu bul' açılır", !fetchBtn.disabled, fetchBtn.disabled ? "kapalı kaldı" : "");
    const statusNow = String(el("netkonum-status")?.textContent ?? "");
    check("bağlanınca satır 'hazırlanıyor' demez", !statusNow.includes("hazırlanıyor"), statusNow);

    // Ara katman: yalnız KAYIT (zaman damgası ve yanıt gecikmesi değişmez).
    check(
      "gerçek getCurrentPosition ara katmanı kuruldu",
      state.installRecorder(),
      "kayıt: maximumAge · timestamp · teslim anı (gecikme yok)",
    );

    const source = el("netkonum-source");
    source.value = "device";
    source.dispatchEvent(new Event("change", { bubbles: true }));
    const interval = el("netkonum-interval");
    interval.value = "0";
    interval.dispatchEvent(new Event("change", { bubbles: true }));
    check("kaynak tarayıcı/OS, otomatik yenileme kapalı", source.value === "device" && interval.value === "0", `${source.value} · ${interval.value}`);
    // Seçicinin DOM değeri yetmez: panelin `change` dinleyicisi yazdı mı?
    const persistedSource = store()?.settings?.source ?? null;
    check("kaynak seçimi panele işledi (depo: device)", persistedSource === "device", `depo=${persistedSource}`);

    const permission = await permissionState();
    out.info.permission = permission;
    check("tarayıcı konumu izni verilmiş (granted)", permission === "granted", String(permission));
    return out;
  };

  /**
   * İZİN İSTEMİ KANITI — izin VERİLMEDEN koşar (WebView2 varsayılanı `prompt`).
   * Üç olgu ölçülür, hüküm runner'da verilir (`promptVerdict`):
   *   1. panel masaüstünde `prompt` görünce isteği HİÇ başlatmaz (çağrı 0),
   *   2. doğrudan `getCurrentPosition` kullanıcı yanıtı beklemez (istem yok),
   *   3. izin durumu çağrıdan sonra da `prompt` kalır — kimse karar yazmadı.
   */
  state.promptEvidence = async () => {
    const { out, check } = phase();
    const startedAt = Math.round(performance.now());
    const watch = await state.watchPermission();
    const stateBefore = await permissionState();
    out.info.prompt = { stateBefore };
    check("izin durumu başlangıçta 'prompt' (verilmemiş)", stateBefore === "prompt", stateBefore);

    const panel = await openPanel();
    check("uygulama yüklendi (ray hazır)", panel.booted);
    check("Konum (internet) paneli görünür", panel.visible, `genişlik ${panel.width} px`);
    if (!panel.visible) return out;
    const bound = await waitBound(panel.fetchBtn);
    check("panel bağlandı (data-net-konum-bound)", bound, panel.fetchBtn?.dataset?.netKonumBound ?? "yok");
    if (!bound) return out;
    check("getCurrentPosition kaydı kuruldu", state.installRecorder(), "yalnız kayıt");

    const source = el("netkonum-source");
    source.value = "device";
    source.dispatchEvent(new Event("change", { bubbles: true }));
    const interval = el("netkonum-interval");
    interval.value = "0";
    interval.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(150);

    const callsBefore = state.calls.length;
    panel.fetchBtn.click();
    const answered = await until(
      () => !panel.fetchBtn.disabled
        && !String(el("netkonum-status")?.textContent ?? "").includes("sorgulanıyor"),
      20000,
    );
    check("panel istekte asılı kalmadı (düğme yeniden açık)", answered);
    check(
      "uygulama tarayıcıya HİÇ çağrı yapmadı (masaüstü · prompt)",
      state.calls.length === callsBefore,
      `yeni çağrı ${state.calls.length - callsBefore}`,
    );

    const status = String(el("netkonum-status")?.textContent ?? "");
    const note = String(el("netkonum-note")?.textContent ?? "");
    const heading = String(el("netkonum-heading")?.textContent ?? "");
    check("durum satırı masaüstü izin sınırını yazar", status.includes("masaüstü WebView"), status);
    check("not satırı 'isteyemez' der (masaüstü izin sınırı)", note.includes("isteyemez"), note.slice(0, 120));

    // Doğrudan çağrı: GERÇEK fonksiyon, kayda yazmadan. İstem gösterilseydi
    // çağrı kullanıcı yanıtını beklerdi; burada kendi sınırında düşer.
    // Çağrının OTURDUĞU an, çağrının kendi içinde yazılır (sonradan DOM
    // okumaları araya girince `oturma` şişer ve geç gelen grant 'önce' görünür).
    let settledAt = null;
    const call = await (async () => {
      const t0 = Date.now();
      return await new Promise((resolve) => {
        let done = false;
        const finish = (result) => {
          if (done) return;
          done = true;
          settledAt = Math.round(performance.now());
          resolve(result);
        };
        const guard = setTimeout(() => {
          finish({ settled: "guard", ms: Date.now() - t0 });
        }, 12000);
        try {
          state.realGetCurrentPosition(
            (position) => {
              clearTimeout(guard);
              finish({ settled: "ok", ms: Date.now() - t0, timestamp: Number(position?.timestamp) || null });
            },
            (error) => {
              clearTimeout(guard);
              finish({
                settled: "error",
                ms: Date.now() - t0,
                code: Number(error?.code) || null,
                message: String(error?.message ?? ""),
              });
            },
            { enableHighAccuracy: false, timeout: 4000, maximumAge: 0 },
          );
        } catch (error) {
          clearTimeout(guard);
          finish({ settled: "threw", ms: Date.now() - t0, message: String(error?.message ?? "") });
        }
      });
    })();

    // Geçiş yarışı: çağrı OTURDUKTAN sonra izin durumu kararlı olana kadar bekle;
    // geçiş anı aynı sayfa saatinde (`performance.now`) yazılır.
    const settledOffsetMs = settledAt === null ? null : settledAt - startedAt;
    const transitions = watch.seen.map((entry) => ({ ...entry, offsetMs: entry.at - startedAt }));
    let stateAfter = await permissionState();
    let observed = stateAfter;
    let stableSince = Math.round(performance.now());
    for (let i = 0; i < 40; i += 1) {
      await wait(100);
      const at = Math.round(performance.now());
      const now = await permissionState();
      if (now !== observed) {
        transitions.push({ at, state: now, how: "yoklama", offsetMs: at - startedAt });
        observed = now;
        stateAfter = now;
        stableSince = at;
        continue;
      }
      if (at - stableSince > 600) break;
    }
    const change = transitions.find((entry) => entry.state !== "prompt") || null;
    out.info.prompt = {
      stateBefore,
      stateAfter,
      call,
      status,
      note,
      heading,
      calls: state.calls.length,
      settledOffsetMs,
      transitions,
      changeOffsetMs: change ? change.offsetMs : null,
    };
    return out;
  };

  state.manual = async () => {
    const { out, check } = phase();
    out.info.permission = await permissionState();
    const btn = el("btn-netkonum-fetch");
    check("📍 Konumu bul düğmesi görünür ve açık", !!btn && !btn.disabled, btn ? `disabled=${btn.disabled}` : "düğme yok");
    const { stored, call } = await state.findFix(20000);
    check("panel bağlı (düğme dinleyicisi var)", btn?.dataset?.netKonumBound === "1", btn?.dataset?.netKonumBound ?? "yok");
    check("gerçek tarayıcı düzeltmesi alındı", !!call && !!stored, call ? `${call.lat},${call.lon}` : "yok");
    if (!call || !stored) {
      out.info.manualFail = {
        calls: state.calls.length,
        stored: !!store(),
        source: store()?.settings?.source ?? null,
        lastProvider: store()?.last?.provider ?? null,
        status: String(el("netkonum-status")?.textContent ?? ""),
        heading: String(el("netkonum-heading")?.textContent ?? ""),
        disabled: !!btn?.disabled,
      };
      return out;
    }

    const deliveredMs = call.deliveredAt - call.timestamp;
    out.info.manual = {
      maximumAge: call.maximumAge,
      timestamp: call.timestamp,
      deliveredAt: call.deliveredAt,
      deliveredMs,
      storedAt: stored.last.at,
      lat: stored.last.lat,
      lon: stored.last.lon,
    };
    check("elle aramada maximumAge 0 (önbellek yok)", call.maximumAge === 0, `maximumAge=${call.maximumAge}`);
    check(
      "yaş gerçek position.timestamp'ten (at = timestamp)",
      stored.last.at === call.timestamp,
      `at=${stored.last.at} · timestamp=${call.timestamp} · fark=${stored.last.at - call.timestamp} ms`,
    );
    check(
      "teslim anı yaşa karışmaz (at, teslimden yeni değil)",
      stored.last.at <= call.deliveredAt,
      `teslim−damga=${deliveredMs} ms · at=damga`,
    );
    check("kaynak tarayıcı/OS (device)", stored.last.source === "device", String(stored.last.source));

    const status = String(el("netkonum-status").textContent);
    out.info.status = status;
    const labels = status.match(/tarayıcı\/OS/g) || [];
    check("durum satırı kaynak etiketini BİR kez yazar", labels.length === 1, status);
    const heading = String(el("netkonum-heading").textContent);
    out.info.heading = heading;
    check("hedefsiz cihaz düzeltmesinde yön 'ölçülmedi'", heading.includes("ölçülmedi"), heading);
    return out;
  };

  state.auto = async (timeoutMs = 120000) => {
    const { out, check } = phase();
    const permissionStartedAt = Math.round(performance.now());
    out.info.permission = await permissionState();
    out.info.permissionMs = Math.round(performance.now()) - permissionStartedAt;
    const interval = el("netkonum-interval");
    interval.value = "60";
    interval.dispatchEvent(new Event("change", { bubbles: true }));
    out.info.callsBeforeSeed = callSnapshot();

    // Önbelleği TOHUMLA: taze bir düzeltme (elle, maximumAge 0). Otomatik tur
    // ~60 s sonra `maximumAge: 60000` ile bu kaydı önbellekten alabilir; yaş o
    // zaman ~1 dk olur ve "az önce" YAZILMAMALIDIR.
    const seed = await state.findFix(30000);
    check("önbellek tohumu alındı (elle, maximumAge 0)", !!seed.call && !!seed.stored && seed.call.maximumAge === 0, `maximumAge=${seed.call?.maximumAge}`);

    out.info.callsAfterSeed = callSnapshot();
    const previousFix = store()?.last || null;
    const beforeCalls = state.calls.length;
    // Otomatik tur çağrısı KENDİ sınırından tanınır: `maximumAge: 60000`.
    // "Tohumdan sonra ilk çağrı" yarışa açıktı (0.4.759 ölçümü: geç gelen tohum
    // çağrısı otomatik tur sanıldı, maximumAge=0 ile kırmızı yandı).
    const autoCalls = () => state.calls.slice(beforeCalls)
      .filter((item) => item.maximumAge === AUTO_TICK_MAX_AGE_MS);
    const ok = await until(() => autoCalls().some((item) => fixStored(item)), timeoutMs);
    const autoList = autoCalls();
    const call = autoList[autoList.length - 1] || null;
    const stored = ok ? store() : null;
    out.info.callsAfterSettle = callSnapshot();
    out.info.settledIndex = beforeCalls;
    const waitedSec = previousFix?.at ? Math.round(((call?.requestedAt ?? 0) - previousFix.at) / 100) / 10 : null;
    check("otomatik tur tetiklendi", !!call, `bekleme ${waitedSec ?? "?"} s`);
    if (!call) return out;

    check("otomatik turda maximumAge 60000", call.maximumAge === 60000, `maximumAge=${call.maximumAge}`);
    const cached = call.timestamp === previousFix?.at;
    const ageMs = cached ? Date.now() - call.timestamp : 0;
    // Depo yazımı ile `render` aynı görevde: satır artık kesin, ek bekleme yok.
    const status = String(el("netkonum-status").textContent);
    out.info.auto = {
      cached,
      waitedSec,
      beforeAt: previousFix?.at ?? null,
      timestamp: call.timestamp,
      ageMs,
      storedAt: stored?.last?.at ?? null,
      lat: stored?.last?.lat ?? null,
      lon: stored?.last?.lon ?? null,
      status,
    };
    check(
      cached ? "önbellekten gelen düzeltmenin yaşı damgadan" : "Chromium önbellek sunmadı (taze düzeltme)",
      !cached || stored?.last?.at === call.timestamp,
      cached ? `önbellek · ${Math.round(ageMs / 1000)} s eski` : "taze",
    );
    if (cached) {
      check(
        "önbellek düzeltmesi 'az önce' diye YAZILMAZ (yaş > 45 s ise 'dk önce')",
        ageMs < 45000 || status.includes("dk önce"),
        status,
      );
    }
    return out;
  };

  state.manualFresh = async () => {
    const { out, check } = phase();
    out.info.permission = await permissionState();
    const previous = state.calls[state.calls.length - 1] || null;
    const { stored, call } = await state.findFix(25000);
    if (!call || !stored) {
      out.info.manualFreshFail = {
        calls: state.calls.length,
        source: store()?.settings?.source ?? null,
        status: String(el("netkonum-status")?.textContent ?? ""),
        disabled: !!el("btn-netkonum-fetch")?.disabled,
      };
    }
    check("ikinci elle aramada da maximumAge 0", call?.maximumAge === 0, `maximumAge=${call?.maximumAge}`);
    check(
      "elle arama önbelleği kullanmaz (yeni zaman damgası)",
      !!call && !!stored && call.timestamp > (previous?.timestamp ?? 0) && stored.last.at === call.timestamp,
      `${previous?.timestamp ?? "?"} → ${call?.timestamp ?? "?"}`,
    );
    out.info.manualFresh = {
      timestamp: call?.timestamp ?? null,
      previousTimestamp: previous?.timestamp ?? null,
      storedAt: stored?.last?.at ?? null,
      lat: stored?.last?.lat ?? null,
      lon: stored?.last?.lon ?? null,
      source: stored?.last?.source ?? null,
    };
    return out;
  };

  // IP yanıtları TARAYICI AĞ katmanında karşılanır (runner `Fetch.enable`);
  // panelin bağlanma anında yakaladığı gerçek `fetch` yolu bozulmaz.
  // GERÇEK AĞ modunda (`state.realIp`) sabitleme YOKTUR: aynı adımlar koşar,
  // yalnız iki düzeltmenin beklenen koordinatı runner'ın gerçek yanıtıdır.
  state.ipPair = async () => {
    const { out, check } = phase();
    out.info.permission = await permissionState();
    const real = Number.isFinite(state.realIp?.lat) && Number.isFinite(state.realIp?.lon)
      ? state.realIp
      : null;
    {
      const source = el("netkonum-source");
      source.value = "ip";
      source.dispatchEvent(new Event("change", { bubbles: true }));
      const interval = el("netkonum-interval");
      interval.value = "0";
      interval.dispatchEvent(new Event("change", { bubbles: true }));
      await wait(200);

      const first = await state.findFix(25000);
      const second = await state.findFix(25000);
      const a = first?.stored?.last || null;
      const b = second?.stored?.last || null;
      const nearReal = (fix) => !!fix && !!real
        && Math.abs(fix.lat - real.lat) < 1e-6
        && Math.abs(fix.lon - real.lon) < 1e-6;

      check("iki IP düzeltmesi alındı", !!a && !!b, `${a?.lat ?? "?"} → ${b?.lat ?? "?"}`);
      if (real) {
        check(
          "iki düzeltme de GERÇEK AĞ yanıtındaki konumda",
          nearReal(a) && nearReal(b),
          `beklenen ${real.lat}, ${real.lon} · ${a?.lat ?? "?"}, ${a?.lon ?? "?"} → ${b?.lat ?? "?"}, ${b?.lon ?? "?"}`,
        );
        check(
          "gerçek IP çifti aynı konumda (yer değişimi yok)",
          !!a && !!b && a.lat === b.lat && a.lon === b.lon,
          `${a?.lat ?? "?"},${a?.lon ?? "?"} → ${b?.lat ?? "?"},${b?.lon ?? "?"}`,
        );
      } else {
        check(
          "iki düzeltme farklı konumda (~1,1 km)",
          !!a && !!b && a.lat !== b.lat,
          `${a?.lat ?? "?"} → ${b?.lat ?? "?"}`,
        );
      }
      check("IP düzeltmeleri ağ kaynağı", first?.stored?.last?.source === "ip" && second?.stored?.last?.source === "ip", `${first?.stored?.last?.source} · ${second?.stored?.last?.source}`);

      const heading = String(el("netkonum-heading").textContent);
      const status = String(el("netkonum-status").textContent);
      const needle = el("netkonum-needle");
      out.info.ip = {
        mode: real ? "real-network" : "pinned",
        expected: real ? { lat: real.lat, lon: real.lon, provider: real.provider ?? null } : null,
        first: { lat: a?.lat ?? null, lon: a?.lon ?? null, at: a?.at ?? null },
        second: { lat: b?.lat ?? null, lon: b?.lon ?? null, at: b?.at ?? null },
        heading,
        status,
        needleDisplay: needle?.style?.display ?? "(boş)",
      };
      check("iki IP düzeltmesinden yön oku ÇİZİLMEZ", heading.includes("ölçülmedi"), heading);
      check(
        "karışık kaynak sebebi yazılır (iki ölçüm de cihaz kaynaklı olmalı)",
        heading.includes("iki ölçüm de cihaz kaynaklı"),
        heading,
      );
      check("ibre gizli", needle?.style?.display === "none", `display=${needle?.style?.display || "(boş)"}`);
      check("durum satırında 'hareket yönü' yok", !status.includes("hareket yönü"), status);
      return out;
    }
  };

  return { ok: true, ready: true };
})()
