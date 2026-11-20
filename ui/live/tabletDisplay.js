/**
 * tabletDisplay.js — TABLET GÖRÜNÜMÜ: ekran uyanık, tam ekran, yatay.
 *
 * Üç iş tek yerde:
 *  1) Screen Wake Lock (`navigator.wakeLock`) — tarayıcı sekmesi görünürken
 *     ekranın kapanmasını engeller. Sekme arka plana düşüp geri gelince kilit
 *     YENİDEN istenir; tarayıcı kilidi kendiliğinden bırakırsa düğme durumu
 *     dürüstçe "kapalı" gösterir.
 *  2) Uygulama tam ekranı — `documentElement.requestFullscreen` başarısız
 *     olursa CSS kaplaması (`saha-immersive`) devreye girer. 3B sahnenin ayrı
 *     tam ekranı (`stageFullscreen`) DEĞİŞMEZ; bu, tabletin tamamı içindir.
 *  3) Yatay kullanım — tam ekrana girerken `screen.orientation.lock("landscape")`
 *     denenir; desteklenmezse hata yutulur ve CSS yatay düzeni devralır.
 *
 * Masaüstünde düğmeler saha eylem çubuğunda olduğu için görünmez; otomatik
 * uyanık tutma da yalnız saha kipinde başlar (`fieldModeOn`).
 */

import { fieldModeOn } from "../app/fieldMode.js";

export const SAHA_AWAKE_ID = "btn-saha-awake";
export const SAHA_FULLSCREEN_ID = "btn-saha-fullscreen";
export const SAHA_DISPLAY_STATUS_ID = "saha-display-status";
/** Tam ekran CSS kaplaması — native API reddedilirse de çalışır. */
export const SAHA_FULLSCREEN_CLASS = "saha-immersive";

/**
 * Video wake-lock yedeği: LAN'daki tablet sayfası `http://` ile açılır, Screen
 * Wake Lock API ise güvenli bağlam ister. Kısa, sessiz, döngüsel video (1 sn)
 * bu yüzden gömülüdür; görünmez oynatılır ve ekranı uyanık tutar. İnternete
 * çıkmaz, ayrı dosya/izin istemez.
 */
export const SAHA_WAKE_VIDEO_SRC =
  "data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMXbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAA+gAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAkJ0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAA+gAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAPoAAAAAAABAAAAAAG6bWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAABAAAAAQABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABZW1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAASVzdGJsAAAAwXN0c2QAAAAAAAAAAQAAALFhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABFExhdmM2My4xLjEwMSBsaWJ4MjY0AAAAAAAAAAAAAAAAGP//AAAAN2F2Y0MBZAAK/+EAGWdkAAqscgRewEQAAAMABAAAAwAIPEiWEYABAAdo6EOPEyEw/fj4AAAAABBwYXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAABZQAAAAAAAAABhzdHRzAAAAAAAAAAEAAAABAABAAAAAABxzdHNjAAAAAAAAAAEAAAABAAAAAQAAAAEAAAAUc3RzegAAAAAAAALKAAAAAQAAABRzdGNvAAAAAAAAAAEAAANHAAAAYXVkdGEAAABZbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAsaWxzdAAAACSpdG9vAAAAHGRhdGEAAAABAAAAAExhdmY2My4xLjEwMQAAAAhmcmVlAAAC0m1kYXQAAAKxBgX//63cRem95tlIt5Ys2CDZI+7veDI2NCAtIGNvcmUgMTY1IHIzMjIzIDA0ODBjYjAgLSBILjI2NC9NUEVHLTQgQVZDIGNvZGVjIC0gQ29weWxlZnQgMjAwMy0yMDI1IC0gaHR0cDovL3d3dy52aWRlb2xhbi5vcmcveDI2NC5odG1sIC0gb3B0aW9uczogY2FiYWM9MSByZWY9MTYgZGVibG9jaz0xOi0zOi0zIGFuYWx5c2U9MHgzOjB4MTMzIG1lPXVtaCBzdWJtZT0xMCBwc3k9MSBwc3lfcmQ9Mi4wMDowLjcwIG1peGVkX3JlZj0xIG1lX3JhbmdlPTI0IGNocm9tYV9tZT0xIHRyZWxsaXM9MiA4eDhkY3Q9MSBjcW09MCBkZWFkem9uZT0yMSwxMSBmYXN0X3Bza2lwPTEgY2hyb21hX3FwX29mZnNldD0tNCB0aHJlYWRzPTEgbG9va2FoZWFkX3RocmVhZHM9MSBzbGljZWRfdGhyZWFkcz0wIG5yPTAgZGVjaW1hdGU9MSBpbnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIGNvbnN0cmFpbmVkX2ludHJhPTAgYmZyYW1lcz04IGJfcHlyYW1pZD0yIGJfYWRhcHQ9MiBiX2JpYXM9MCBkaXJlY3Q9MyB3ZWlnaHRiPTEgb3Blbl9nb3A9MCB3ZWlnaHRwPTIga2V5aW50PTI1MCBrZXlpbnRfbWluPTEgc2NlbmVjdXQ9NDAgaW50cmFfcmVmcmVzaD0wIHJjX2xvb2thaGVhZD02MCByYz1jcmYgbWJ0cmVlPTEgY3JmPTIzLjAgcWNvbXA9MC42MCBxcG1pbj0wIHFwbWF4PTY5IHFwc3RlcD00IGlwX3JhdGlvPTEuNDAgYXE9MToxLjIwAIAAAAARZYiBAAL5z/731LfMsu4HI4E=";

/** Uyanık tutma düğmesinin kısa yazısı (durum dürüstçe söylenir). */
export function wakeButtonText(state = {}) {
  if (state.supported !== true) return "☀ Ekran: destek yok";
  return state.active === true ? "☀ Ekran açık" : "☀ Ekranı aç";
}

/** Uyanık tutma durum satırı — hata varsa sebebi yazar, uydurmaz. */
export function wakeStatusText(state = {}) {
  if (state.supported !== true) return "uyku engellenemiyor — tarayıcı Wake Lock desteklemiyor";
  if (state.active === true) {
    return state.mode === "video"
      ? "ekran uyanık · sessiz video yedeği"
      : "ekran uyanık · tarayıcı uykuya geçmez";
  }
  if (state.error) return `uyku engeli yok — ${state.error}`;
  return "ekran uyanık tutulmuyor";
}

/** Tam ekran düğmesinin yazısı. */
export function fullscreenButtonText(active) {
  return active === true ? "✕ Tam ekrandan çık" : "⛶ Tam ekran";
}

/**
 * Ekran uyanık tutma denetleyicisi.
 *
 * @param {{navigatorLike?:object, documentLike?:object, onChange?:Function}} [options]
 */
export function createScreenWakeLock({
  navigatorLike = globalThis.navigator,
  documentLike = globalThis.document,
  onChange = null,
} = {}) {
  const wakeApi = typeof navigatorLike?.wakeLock?.request === "function";
  // HTTP LAN sayfasında Wake Lock API yoktur; sessiz video yedeği kullanılır.
  const canVideo = typeof documentLike?.createElement === "function"
    && Boolean(documentLike?.body?.appendChild);
  const supported = wakeApi || canVideo;
  const state = { supported, active: false, auto: false, error: "", mode: "" };
  let sentinel = null;
  let video = null;

  const notify = () => {
    try {
      onChange?.(state);
    } catch {
      // Durum yazımı dinleyiciyi düşürmez.
    }
  };

  function ensureVideo() {
    if (video || !canVideo) return video;
    try {
      video = documentLike.createElement("video");
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.setAttribute?.("playsinline", "");
      video.setAttribute?.("webkit-playsinline", "");
      video.setAttribute?.("aria-hidden", "true");
      // `display:none` bazı tarayıcılarda oynatmayı durdurur; görünmez ama
      // yerleşim dışı 2 px video kullan.
      Object.assign(video.style, {
        position: "fixed",
        left: "-10px",
        bottom: "-10px",
        width: "2px",
        height: "2px",
        opacity: "0.01",
        pointerEvents: "none",
      });
      video.src = SAHA_WAKE_VIDEO_SRC;
      documentLike.body.appendChild(video);
    } catch {
      video = null;
    }
    return video;
  }

  async function acquireVideo() {
    const el = ensureVideo();
    if (!el) {
      state.active = false;
      state.mode = "";
      state.error = "Wake Lock yok";
      notify();
      return false;
    }
    try {
      await el.play();
      state.active = true;
      state.mode = "video";
      state.error = "";
      notify();
      return true;
    } catch (error) {
      state.active = false;
      state.mode = "";
      state.error = error instanceof Error ? error.message : String(error || "oynatma engellendi");
      notify();
      return false;
    }
  }

  async function acquire() {
    state.auto = true;
    if (!supported) {
      state.active = false;
      state.error = "Wake Lock yok";
      notify();
      return false;
    }
    if (documentLike?.visibilityState === "hidden") {
      // Arka planda istek reddedilir; görünür olunca `sync` yeniden dener.
      state.active = false;
      state.error = "sekme arka planda";
      notify();
      return false;
    }
    if (state.active && sentinel) return true;
    if (wakeApi) {
      try {
        const lock = await navigatorLike.wakeLock.request("screen");
        sentinel = lock;
        state.active = true;
        state.mode = "wake-lock";
        state.error = "";
        lock?.addEventListener?.("release", () => {
          if (sentinel !== lock) return;
          sentinel = null;
          state.active = false;
          state.mode = "";
          notify();
        });
        notify();
        return true;
      } catch {
        sentinel = null;
        // HTTP LAN / izin reddi: sessiz video yedeğine düş.
      }
    }
    return acquireVideo();
  }

  async function release() {
    state.auto = false;
    const lock = sentinel;
    sentinel = null;
    try {
      await lock?.release?.();
    } catch {
      // Zaten bırakılmış kilit hata değildir.
    }
    try {
      video?.pause?.();
    } catch {
      // Video zaten durmuş olabilir.
    }
    state.active = false;
    state.mode = "";
    notify();
  }

  /** Görünürken otomatik kilit açıksa yeniden iste (visibilitychange yolu). */
  function sync() {
    if (!state.auto) return Promise.resolve(false);
    if (documentLike?.visibilityState === "hidden") return Promise.resolve(false);
    return acquire();
  }

  async function dispose() {
    await release();
    try {
      video?.remove?.();
    } catch {
      // Video zaten DOM'dan çıkmış olabilir.
    }
    video = null;
  }

  return { state, acquire, release, sync, dispose, toggle: () => (state.active ? release() : acquire()) };
}

/**
 * Düğmeleri bağla ve saha kipinde uyanık tutmayı kendiliğinden başlat.
 *
 * @param {{doc?:Document, navigatorLike?:object, screenLike?:object,
 *   enabled?:() => boolean, onChange?:Function}} [options]
 * @returns {{sync:Function, enter:Function, exit:Function, destroy:Function,
 *   wake:object, state:object}|null}
 */
export function bindTabletDisplay({
  doc = globalThis.document,
  navigatorLike = globalThis.navigator,
  screenLike = globalThis.screen,
  enabled = () => fieldModeOn(doc),
  onChange = null,
} = {}) {
  const awakeButton = doc?.getElementById?.(SAHA_AWAKE_ID) || null;
  const fullscreenButton = doc?.getElementById?.(SAHA_FULLSCREEN_ID) || null;
  const statusEl = doc?.getElementById?.(SAHA_DISPLAY_STATUS_ID) || null;
  if (!awakeButton && !fullscreenButton) return null;

  let destroyed = false;
  const wake = createScreenWakeLock({ navigatorLike, documentLike: doc, onChange: render });
  const fullscreenActive = () =>
    Boolean(doc?.fullscreenElement) || doc?.body?.classList?.contains?.(SAHA_FULLSCREEN_CLASS) === true;

  function render() {
    if (destroyed) return;
    const state = wake.state;
    if (awakeButton) {
      awakeButton.textContent = wakeButtonText(state);
      awakeButton.setAttribute?.("aria-pressed", state.active ? "true" : "false");
      awakeButton.title = state.active
        ? "Ekranı uyanık tutuyor — kapatmak için dokunun"
        : "Tarayıcı uykuya geçmesin (Screen Wake Lock)";
    }
    if (fullscreenButton) {
      const active = fullscreenActive();
      fullscreenButton.textContent = fullscreenButtonText(active);
      fullscreenButton.setAttribute?.("aria-pressed", active ? "true" : "false");
      fullscreenButton.title = active
        ? "Tam ekrandan çık (tablet görünümü)"
        : "Tablet görünümünü tam ekran ve yatay aç";
    }
    if (statusEl) statusEl.textContent = wakeStatusText(state);
    try {
      onChange?.(state, { fullscreen: fullscreenActive() });
    } catch {
      // Dış dinleyici hatası düğmeleri kilitlemez.
    }
  }

  async function enter() {
    try {
      const request = doc?.documentElement?.requestFullscreen;
      if (typeof request === "function") {
        await request.call(doc.documentElement, { navigationUI: "hide" });
      }
    } catch {
      // Native API WebView'de sessizce reddedilebiliyor; CSS kaplaması devralır.
    }
    // Native API başarılı olsa da üst marka şeridi gizlenir; CSS kaplaması
    // her iki durumda da uygulanır (içerik büyür, düğme çıkışı gösterir).
    doc?.body?.classList?.add?.(SAHA_FULLSCREEN_CLASS);
    try {
      await screenLike?.orientation?.lock?.("landscape");
    } catch {
      // Yön kilidi yalnız tam ekranda/izinli tarayıcıda çalışır; CSS yatay
      // düzeni yine de devreye girer.
    }
    render();
    return fullscreenActive();
  }

  async function exit() {
    doc?.body?.classList?.remove?.(SAHA_FULLSCREEN_CLASS);
    try {
      if (doc?.fullscreenElement && typeof doc.exitFullscreen === "function") {
        await doc.exitFullscreen();
      }
    } catch {
      // Native tam ekran zaten kapanmış olabilir.
    }
    try {
      screenLike?.orientation?.unlock?.();
    } catch {
      // Kilit yoksa çıkış hatası değildir.
    }
    render();
    return false;
  }

  const onAwake = () => {
    void wake.toggle();
  };
  const onFullscreen = () => {
    if (fullscreenActive()) void exit();
    else void enter();
  };
  const onVisibility = () => {
    if (!enabled()) return;
    void wake.sync();
    render();
  };
  const onFullscreenChange = () => {
    if (doc?.fullscreenElement) return;
    // Kullanıcı native tam ekrandan çıktıysa CSS kaplamasını da bırak.
    doc?.body?.classList?.remove?.(SAHA_FULLSCREEN_CLASS);
    try {
      screenLike?.orientation?.unlock?.();
    } catch {
      // Kilit yoksa sorun değil.
    }
    render();
  };
  const onKeyDown = (event) => {
    if (event?.key !== "Escape") return;
    if (!fullscreenActive()) return;
    // 3B sahnenin kendi tam ekranı varsa Escape önce onu kapatır.
    if (doc?.body?.classList?.contains?.("stage-3d-fullscreen")) return;
    void exit();
  };

  awakeButton?.addEventListener?.("click", onAwake);
  fullscreenButton?.addEventListener?.("click", onFullscreen);
  doc?.addEventListener?.("visibilitychange", onVisibility);
  doc?.addEventListener?.("fullscreenchange", onFullscreenChange);
  doc?.addEventListener?.("keydown", onKeyDown);

  // Saha kipinde uyanık tutmayı kendiliğinden dene. Tarayıcı kullanıcı
  // hareketi isterse istek reddedilir; düğme görünür kalır ve operatör tek
  // dokunuşla açar (durum satırı sebebi yazar).
  if (enabled()) void wake.acquire();
  render();

  return {
    sync: () => {
      render();
      if (enabled()) void wake.sync();
    },
    enter,
    exit,
    wake,
    get state() {
      return wake.state;
    },
    destroy() {
      destroyed = true;
      void wake.dispose();
      if (doc?.fullscreenElement && typeof doc.exitFullscreen === "function") {
        try {
          void Promise.resolve(doc.exitFullscreen()).catch(() => {});
        } catch {
          // Native tam ekran zaten kapanmış olabilir.
        }
      }
      awakeButton?.removeEventListener?.("click", onAwake);
      fullscreenButton?.removeEventListener?.("click", onFullscreen);
      doc?.removeEventListener?.("visibilitychange", onVisibility);
      doc?.removeEventListener?.("fullscreenchange", onFullscreenChange);
      doc?.removeEventListener?.("keydown", onKeyDown);
      doc?.body?.classList?.remove?.(SAHA_FULLSCREEN_CLASS);
      try {
        screenLike?.orientation?.unlock?.();
      } catch {
        // Kapanışta kilit yoksa hata değildir.
      }
    },
  };
}
