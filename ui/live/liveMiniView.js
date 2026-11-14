/**
 * liveMiniView.js — SAĞ PANELDEKİ 3B ÖNİZLEME (yan görünüm ↔ dönen kamera).
 *
 * Neden ayrı modül: sağ paneldeki 2B harita "neredeyim"i yanıtlar, 3B kart ise
 * yüksekliği/kesiti gösterir. Görünüm İKİNCİ bir `WebGLRenderer` ile AYNI
 * sahneyi (`state.scene`) çizer — ikinci bir sahne/veri kopyası YOK. Kamera
 * ana sahneden bağımsızdır: ana sahne döndürülse bile önizleme kendi açısında
 * kalır.
 *
 * KARARLAR (tek yer, panel kopyalamaz):
 *   açılış kipi → `MINI_DEFAULT_MODE` = dönen kamera (yan görünüm düğmeyle)
 *   yükseliş   → sabit `MINI_ELEVATION_DEG` = "Yan" ön ayarı (22°)
 *   tur hızı   → varsayılan `MINI_DEFAULT_TURN_SEC` (30 sn/tur), çubukla
 *                8…120 sn arasında seçilir (tercih panelde saklanır)
 *   yörünge    → `MINI_ORBIT_DEG_PER_SEC` (12°/sn → 30 sn/tur)
 *   elle bakış → sürükle: yatayda azimut, dikeyde yükseliş (sınırlar burada)
 *   kadraj     → CANLI grubun kendi sınır kutusu (ölçü yoksa kutu yok, uydurma
 *                mesafe yazılmaz)
 *
 * Sprite'lar (etiket/künye) önizlemede GİZLENİR: billboard'lar ana kameraya
 * döner, ikinci kamerada yan durur ve küçük tuvalde haritayı örter. Çizim
 * sırasında geçici olarak kapatılır, çizimden sonra eski hâline döner.
 *
 * Kare döngüsü ~15 fps'e kısılır (`MINI_FPS_MS`): 4K haritada sahneyi saniyede
 * 60 kez ikinci kez çizmek boşa GPU harcar. Tuval görünmüyorsa (sekme kapalı,
 * `clientWidth = 0`) hiç çizilmez; "boş kart" sessizce donuk kare göstermez.
 */

import * as THREE from "three";
import { VIEW_DIRECTION } from "../hybrid/viewFit.js";
import { LIVE_STRUCTURES_NAME, liveSceneGroup } from "./liveScene.js";
import { SIDE_VIEW_ELEVATION_DEG } from "./liveViewAngle.js";

/**
 * Önizleme kipleri — panel düğmeleri bu değerleri kullanır.
 *
 * TARGET (0.4.537): kadraj CANLI sahnenin ölçülen hedef GÖVDESİNE kurulur ve
 * kamera ona bakar. Ana kameraya dokunulmaz — kilit yalnız bu mini kamerada.
 */
export const MINI_MODES = Object.freeze({ SIDE: "side", ORBIT: "orbit", TARGET: "target" });

/**
 * Açılış kipi: kart DÖNEN KAMERAYLA başlar; yan görünüm düğmeyle seçilir
 * (operatör tercihi — iki düğme de aynı görünümü kumanda eder).
 *
 * Varsayılan TEK yerde durur: panel durumu, sıfırlama ve note metninin
 * düşeceği kip bu sabitten okunur; kart HTML'deki ilk düğme durumu da buna
 * uyar (ikinci bir "varsayılan kip" yazma).
 */
export const MINI_DEFAULT_MODE = MINI_MODES.ORBIT;

/** Sabit yan görünümün yükselişi: "Yan" ön ayarıyla AYNI kaynak (22°). */
export const MINI_ELEVATION_DEG = SIDE_VIEW_ELEVATION_DEG;
/** Varsayılan tur: 30 sn'de bir tam tur — yavaş, okunabilir. */
export const MINI_DEFAULT_TURN_SEC = 30;
/** Otomatik tur hızı varsayılan turdan TÜRETİLİR (12°/sn); ikinci sabit yazma. */
export const MINI_ORBIT_DEG_PER_SEC = 360 / MINI_DEFAULT_TURN_SEC;
/** Hız çubuğu sınırları: 8 sn/tur (hızlı) … 120 sn/tur (yavaş). */
export const MINI_MIN_TURN_SEC = 8;
export const MINI_MAX_TURN_SEC = 120;
/** Hız çubuğu 0…100 (sağ uç = HIZLI); tur süresi logaritmik aralıkta seçilir. */
export const MINI_SPEED_SLIDER_MAX = 100;
/** Önizleme kare aralığı (ms) — ~15 fps. */
export const MINI_FPS_MS = 66;
/** Sürükleme: yatay 0,008 rad/px (~0,46°), dikey 0,25°/px. */
export const MINI_DRAG_RAD_PER_PX = 0.008;
export const MINI_DRAG_DEG_PER_PX = 0.25;
/** Yükseliş sınırları: ufka yapışmak/kutuplara devrilmek yok. */
export const MINI_MIN_ELEVATION_DEG = 5;
export const MINI_MAX_ELEVATION_DEG = 80;
/** Kadraj payı (içerik kenara yapışmasın). */
export const MINI_MARGIN = 1.14;
export const MINI_FOV_DEG = 45;
/** Varsayılan yatay yön: uygulamanın bakış yönü (harita kendiliğinden dönmez). */
export const MINI_DEFAULT_AZIMUTH_RAD = Math.atan2(VIEW_DIRECTION.x, VIEW_DIRECTION.z);

/** Açıyı [0, 2π) aralığına indir (negatif/çok turlu değerler için). */
export function normaliseRadians(value) {
  const raw = Number(value);
  if (!Number.isFinite(raw)) return 0;
  const twoPi = Math.PI * 2;
  return ((raw % twoPi) + twoPi) % twoPi;
}

/** Kip adını doğrula: bilinmeyen değer VARSAYILAN kipe düşer (uydurma kip yok). */
export function miniMode(value) {
  const key = String(value ?? "").trim();
  if (key === MINI_MODES.SIDE) return MINI_MODES.SIDE;
  if (key === MINI_MODES.TARGET) return MINI_MODES.TARGET;
  return MINI_DEFAULT_MODE;
}

/**
 * Yükselişi güvenli aralığa kırp; okunamaz/verilmemiş değer yan görünüm
 * açısıdır.
 *
 * `Number(null) === 0` tuzağı: yokluk 0° demek DEĞİLDİR (o zaman görünüm ufka
 * yapışırdı) — yokluk doğrudan varsayılana düşer.
 */
export function clampElevationDeg(value, fallback = MINI_ELEVATION_DEG) {
  const given = value === null || value === undefined || value === "" ? Number.NaN : Number(value);
  const base = Number.isFinite(given) ? given : Number(fallback);
  const safe = Number.isFinite(base) ? base : MINI_ELEVATION_DEG;
  return Math.min(MINI_MAX_ELEVATION_DEG, Math.max(MINI_MIN_ELEVATION_DEG, safe));
}

/**
 * Yörünge adımı: geçen süre × hız (tek kural).
 *
 * Okunamayan/negatif süre açıyı DEĞİŞTİRMEZ (donuk kare tur atlatmaz);
 * dönen değer yine normalize edilir.
 */
export function orbitStep(azimuthRad, { deltaMs = 0, degPerSec = MINI_ORBIT_DEG_PER_SEC } = {}) {
  const current = normaliseRadians(azimuthRad);
  const dt = Number(deltaMs);
  const rate = Number(degPerSec);
  if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(rate) || rate === 0) return current;
  return normaliseRadians(current + ((dt / 1000) * rate * Math.PI) / 180);
}

/**
 * Kamera yönü (birim vektör, merkezden KAMERAYA).
 *
 * az = 0 → kamera +z'de (haritaya -z yönünden bakar); yükseliş 90°'ye
 * yaklaştıkça y bileşeni büyür. Yükseliş her zaman kırpılır.
 */
export function miniPose({ azimuthRad = 0, elevationDeg = MINI_ELEVATION_DEG } = {}) {
  const elevation = (clampElevationDeg(elevationDeg) * Math.PI) / 180;
  const horizontal = Math.cos(elevation);
  return {
    x: horizontal * Math.sin(normaliseRadians(azimuthRad)),
    y: Math.sin(elevation),
    z: horizontal * Math.cos(normaliseRadians(azimuthRad)),
  };
}

/**
 * Sürükleme deltasını açılara uygula (saf).
 *
 * Yatay sürükleme azimutu döndürür, dikey sürükleme yükselişi değiştirir;
 * yükseliş `MINI_MIN/MAX` aralığına kırpılır. Sürükleme bittiğinde otomatik tur
 * yeniden başlar (`release`) — bu fonksiyon yalnız açıyı hesaplar.
 */
export function dragOrbit({ azimuthRad = 0, elevationDeg = MINI_ELEVATION_DEG } = {}, { dxPx = 0, dyPx = 0 } = {}) {
  const dx = Number(dxPx);
  const dy = Number(dyPx);
  return {
    azimuthRad: normaliseRadians(azimuthRad + (Number.isFinite(dx) ? dx : 0) * MINI_DRAG_RAD_PER_PX),
    // Aşağı sürüklemek kamerayı ufka indirir (yükseliş azalır).
    elevationDeg: clampElevationDeg(elevationDeg - (Number.isFinite(dy) ? dy : 0) * MINI_DRAG_DEG_PER_PX),
  };
}

/** Tam turun saniyesi (notta yazılır; sayı uydurulmaz). */
export function orbitTurnSeconds(degPerSec = MINI_ORBIT_DEG_PER_SEC) {
  const rate = Number(degPerSec);
  if (!Number.isFinite(rate) || rate <= 0) return null;
  return Math.round(360 / rate);
}

/**
 * Tur süresini güvenli aralığa kırp; okunamaz değer varsayılana düşer.
 *
 * `Number(null) === 0` tuzağı: yokluk "0 sn/tur" (sonsuz hız) demek DEĞİLDİR —
 * yokluk doğrudan varsayılana düşer.
 */
export function clampTurnSeconds(value, fallback = MINI_DEFAULT_TURN_SEC) {
  const given = value === null || value === undefined || value === "" ? Number.NaN : Number(value);
  const base = Number.isFinite(given) ? given : Number(fallback);
  const safe = Number.isFinite(base) ? base : MINI_DEFAULT_TURN_SEC;
  return Math.min(MINI_MAX_TURN_SEC, Math.max(MINI_MIN_TURN_SEC, safe));
}

/** Tur süresi → açısal hız (derece/sn) — döngünün kullandığı tek dönüşüm. */
export function degPerSecFromTurn(turnSec) {
  return 360 / clampTurnSeconds(turnSec);
}

/** Tur süresinin OKUNUR biçimi (çubuk etiketi + kart notu aynı kaynaktan). */
export function miniTurnText(turnSec = MINI_DEFAULT_TURN_SEC) {
  return `${Math.round(clampTurnSeconds(turnSec))} sn/tur`;
}

/**
 * Hız çubuğu konumu (0…100) → tur süresi (sn).
 *
 * Sağ uç HIZLIDIR (8 sn/tur), sol uç yavaş (120 sn/tur). Aralık logaritmik:
 * yavaş uçta ince ayar yapılabilir, hızlı uçta adımlar geniştir.
 */
export function turnSecondsFromSlider(value) {
  const raw = Number(value);
  if (!Number.isFinite(raw)) return MINI_DEFAULT_TURN_SEC;
  const t = Math.min(MINI_SPEED_SLIDER_MAX, Math.max(0, raw));
  const ratio = MINI_MIN_TURN_SEC / MINI_MAX_TURN_SEC;
  return clampTurnSeconds(
    Math.round(MINI_MAX_TURN_SEC * Math.pow(ratio, t / MINI_SPEED_SLIDER_MAX)),
  );
}

/** Tur süresi → çubuk konumu (0…100) — ters çevrim (kayıttan çubuğu kurar). */
export function sliderFromTurnSeconds(turnSec) {
  const turn = clampTurnSeconds(turnSec);
  const ratio = MINI_MIN_TURN_SEC / MINI_MAX_TURN_SEC;
  const position = Math.log(turn / MINI_MAX_TURN_SEC) / Math.log(ratio);
  const clamped = Math.min(1, Math.max(0, position));
  return Math.round(clamped * MINI_SPEED_SLIDER_MAX);
}

/**
 * Kartın alt satırı — panel cümle KURMAZ, metin buradan gelir.
 *
 * Sahne yoksa "döndü/ölçüldü" iddiası kurulmaz: sebep yazılır. Kurulum
 * hatası varsa (GL bağlamı yok) hata metni aynen yazılır.
 */
export function miniViewNoteText({
  mode = MINI_DEFAULT_MODE,
  hasContent = false,
  azimuthDeg = null,
  turnSeconds = MINI_DEFAULT_TURN_SEC,
  targetAvailable = false,
  error = null,
} = {}) {
  const reason = String(error ?? "").trim();
  if (reason) return `3B görünüm kurulamadı: ${reason}`;
  if (!hasContent) return "canlı sahne yok — 3B görünüm boş";
  const raw = Number(azimuthDeg);
  // Yuvarlama SONRA sarar: 359,6° "360°" diye yazılmaz, "0°" olur.
  const rounded = Number.isFinite(raw) ? Math.round(((raw % 360) + 360) % 360) : null;
  const azimuth = rounded === null ? "" : `yatay ${rounded % 360}° · `;
  if (miniMode(mode) === MINI_MODES.ORBIT) {
    return `dönen kamera · ${miniTurnText(turnSeconds)} · ${azimuth}sürükle: elle bak`;
  }
  if (miniMode(mode) === MINI_MODES.TARGET) {
    // Hedef yoksa "hedefe bakıyor" DENMEZ: kadraj içeriğe döner, not sebebi yazar.
    if (!targetAvailable) return `hedef kamerası · hedef yok — içeriğe bakıyor · ${azimuth}sürükle: döndür`;
    return `hedef kamerası · ${azimuth}sürükle: döndür`;
  }
  return `yan görünüm ${MINI_ELEVATION_DEG}° · ${azimuth}sürükle: döndür`;
}

/**
 * Önizlemeyi kur.
 *
 * @param {{canvas:HTMLCanvasElement|null, getScene?:() => Object|null,
 *   mode?:string, createRenderer?:((opts:Object)=>Object)|null,
 *   raf?:Function|null, cancelRaf?:Function|null,
 *   initialAzimuthRad?:number}} [input]
 *   `createRenderer`: test/başsız koşum için enjekte edilir (varsayılan
 *   `new THREE.WebGLRenderer`). `raf`/`cancelRaf`: kare döngüsünün zamanlayıcısı.
 * @returns {Object|null} tuval yoksa null
 * @throws {Error} GL bağlamı kurulamazsa (panel sebebi notta yazar)
 */
export function createLiveMiniView({
  canvas = null,
  getScene = () => null,
  getTarget = () => null,
  mode = MINI_DEFAULT_MODE,
  turnSeconds = MINI_DEFAULT_TURN_SEC,
  createRenderer = null,
  raf = null,
  cancelRaf = null,
  initialAzimuthRad = MINI_DEFAULT_AZIMUTH_RAD,
} = {}) {
  if (!canvas) return null;
  const makeRenderer = typeof createRenderer === "function"
    ? createRenderer
    : (opts) => new THREE.WebGLRenderer(opts);
  const renderer = makeRenderer({ canvas, antialias: false, alpha: true, powerPreference: "low-power" });
  if (renderer?.setClearColor) renderer.setClearColor(0x080c10, 1);
  if (renderer?.setPixelRatio) {
    const ratio = Number(globalThis.devicePixelRatio);
    renderer.setPixelRatio(Number.isFinite(ratio) && ratio > 0 ? Math.min(2, ratio) : 1);
  }
  // Ana sahneyle AYNI renk boru hattı (ACES + pozlama): iki tuvallin tonu
  // ayrışmasın — ayar `ui/viewer/scene.js`teki kurulumun eşidir.
  if ("toneMapping" in renderer) renderer.toneMapping = THREE.ACESFilmicToneMapping;
  if ("toneMappingExposure" in renderer) renderer.toneMappingExposure = 1.06;

  const camera = new THREE.PerspectiveCamera(MINI_FOV_DEG, 1.6, 0.05, 5000);
  let currentMode = miniMode(mode);
  let azimuthRad = normaliseRadians(initialAzimuthRad);
  let elevationDeg = MINI_ELEVATION_DEG;
  // Tur hızı KULLANICI TERCİHİDİR (çubuk); okunamazsa varsayılan tur.
  let orbitTurnSec = clampTurnSeconds(turnSeconds);
  let dragging = false;
  let running = false;
  let rafId = null;
  let lastDrawMs = null;
  let size = { width: 0, height: 0 };
  /** Son karenin kadraj kaynağı: "target" | "content" (panel notu bunu okur). */
  let lastFraming = "content";
  const requestFrame = typeof raf === "function" ? raf : (cb) => globalThis.requestAnimationFrame(cb);
  const cancelFrame = typeof cancelRaf === "function" ? cancelRaf : (id) => globalThis.cancelAnimationFrame?.(id);

  const box = new THREE.Box3();
  const sphere = new THREE.Sphere();
  const hiddenSprites = [];

  /** Tuvalin ÖLÇÜLEN ölçüsü (görünmüyorsa 0 — çizim yapılmaz). */
  function canvasSize() {
    const width = Number(canvas.clientWidth);
    const height = Number(canvas.clientHeight);
    if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
      return { width: Math.round(width), height: Math.round(height) };
    }
    return { width: 0, height: 0 };
  }

  /**
   * Hedef gövdesi: sahne gövdesi tespitin KENDİSİNİ taşır (`userData.structure`)
   * — ikinci bir eşleme/kimlik şeması yazılmaz. Yoksa `null` (içerik kadrajı).
   */
  function targetMesh(scene) {
    const detection = typeof getTarget === "function" ? getTarget() : null;
    if (!detection) return null;
    const host = liveSceneGroup(scene);
    const structures = host?.getObjectByName?.(LIVE_STRUCTURES_NAME) || null;
    const children = Array.isArray(structures?.children) ? structures.children : [];
    return children.find((child) => child?.userData?.structure === detection) || null;
  }

  function fitTo(group) {
    box.setFromObject(group);
    if (box.isEmpty()) return null;
    box.getBoundingSphere(sphere);
    const center = sphere.center.clone();
    const radius = Math.max(0.5, Number(sphere.radius) || 0);
    const halfVertical = (camera.fov * Math.PI) / 360;
    const halfHorizontal = Math.atan(Math.tan(halfVertical) * Math.max(0.1, camera.aspect));
    const half = Math.min(halfVertical, halfHorizontal);
    const distance = (radius / Math.max(0.05, Math.sin(half))) * MINI_MARGIN;
    return { center, radius, distance };
  }

  /**
   * Tek kare çiz. Çağıran zamanı verir (döngüde kare zaman damgası, testte 0).
   *
   * @returns {{rendered:boolean, reason?:string, distance?:number}}
   */
  function render(nowMs = 0) {
    const scene = typeof getScene === "function" ? getScene() : null;
    if (!renderer || !scene) return { rendered: false, reason: "sahne yok" };
    const group = liveSceneGroup(scene);
    if (!group) return { rendered: false, reason: "canlı sahne yok" };
    const measured = canvasSize();
    if (measured.width <= 0 || measured.height <= 0) {
      return { rendered: false, reason: "tuval görünmüyor" };
    }
    if (measured.width !== size.width || measured.height !== size.height) {
      size = measured;
      renderer.setSize?.(size.width, size.height, false);
      camera.aspect = size.width / size.height;
      camera.updateProjectionMatrix();
    }
    // HEDEF KAMERASI: kadraj ÖLÇÜLEN hedef gövdesinin kendi sınır kutusundan.
    // Gövde bulunamazsa içeriğe döner — uydurma hedef konumu yazılmaz.
    let framing = "content";
    let fit = null;
    if (currentMode === MINI_MODES.TARGET) {
      const mesh = targetMesh(scene);
      if (mesh) {
        fit = fitTo(mesh);
        if (fit) framing = "target";
      }
    }
    if (!fit) fit = fitTo(group);
    if (!fit) return { rendered: false, reason: "içerik yok" };
    lastFraming = framing;
    const pose = miniPose({ azimuthRad, elevationDeg });
    camera.position.set(
      fit.center.x + pose.x * fit.distance,
      fit.center.y + pose.y * fit.distance,
      fit.center.z + pose.z * fit.distance,
    );
    camera.lookAt(fit.center);
    camera.updateMatrixWorld();
    // Sprite'lar ana kameraya döner: önizlemede yan durup haritayı örter.
    hiddenSprites.length = 0;
    scene.traverse((object) => {
      if (object.isSprite && object.visible) {
        object.visible = false;
        hiddenSprites.push(object);
      }
    });
    try {
      renderer.render(scene, camera);
    } finally {
      for (const sprite of hiddenSprites) sprite.visible = true;
      hiddenSprites.length = 0;
    }
    lastDrawMs = Number(nowMs);
    return { rendered: true, distance: fit.distance, framing, size: { ...size } };
  }

  /** Bir kareyi işle: tur ilerlet (kip izin veriyorsa), sonra çiz. */
  function tick(nowMs) {
    const ts = Number.isFinite(Number(nowMs)) ? Number(nowMs) : 0;
    if (!running) return null;
    const delta = lastDrawMs === null ? 0 : Math.max(0, Math.min(250, ts - lastDrawMs));
    const shouldDraw = lastDrawMs === null || ts - lastDrawMs >= MINI_FPS_MS;
    if (!shouldDraw) return null;
    // Tur yalnız ÇİZİLEN kareyle ilerler: `MINI_ORBIT_DEG_PER_SEC` duvar saati
    // hızıdır, saniyede 60 çizim yapmak turu hızlandırmaz.
    if (currentMode === MINI_MODES.ORBIT && !dragging) {
      azimuthRad = orbitStep(azimuthRad, {
        deltaMs: Math.max(MINI_FPS_MS, delta),
        degPerSec: degPerSecFromTurn(orbitTurnSec),
      });
    }
    return render(ts);
  }

  function schedule() {
    rafId = requestFrame(frame);
  }

  function frame(timestamp) {
    if (!running) return;
    tick(timestamp);
    if (running) schedule();
  }

  function start() {
    if (running) return false;
    running = true;
    lastDrawMs = null;
    schedule();
    return true;
  }

  function stop() {
    if (!running) return false;
    running = false;
    if (rafId !== null) cancelFrame(rafId);
    rafId = null;
    return true;
  }

  function setMode(next) {
    currentMode = miniMode(next);
    return currentMode;
  }

  /** Programatik sürükleme: otomatik turu duraklatır (elle bakış kazanır). */
  function applyDrag(dxPx, dyPx) {
    const next = dragOrbit({ azimuthRad, elevationDeg }, { dxPx, dyPx });
    azimuthRad = next.azimuthRad;
    elevationDeg = next.elevationDeg;
    dragging = true;
    return { azimuthRad, elevationDeg };
  }

  /** Sürükleme bitti: dönen kamerada tur yeniden başlar. */
  function release() {
    dragging = false;
    return dragging;
  }

  let lastPointer = null;
  const onPointerDown = (event) => {
    lastPointer = { x: Number(event?.clientX) || 0, y: Number(event?.clientY) || 0 };
    canvas.setPointerCapture?.(event?.pointerId);
    applyDrag(0, 0);
  };
  const onPointerMove = (event) => {
    if (!dragging || !lastPointer) return;
    const x = Number(event?.clientX) || 0;
    const y = Number(event?.clientY) || 0;
    applyDrag(x - lastPointer.x, y - lastPointer.y);
    lastPointer = { x, y };
    // Elle bakış ANINDA görünsün: sonraki kareyi beklemeden çiz.
    if (running) render(0);
  };
  const onPointerUp = () => {
    lastPointer = null;
    release();
  };
  canvas.addEventListener?.("pointerdown", onPointerDown);
  canvas.addEventListener?.("pointermove", onPointerMove);
  canvas.addEventListener?.("pointerup", onPointerUp);
  canvas.addEventListener?.("pointerleave", onPointerUp);

  function dispose() {
    stop();
    canvas.removeEventListener?.("pointerdown", onPointerDown);
    canvas.removeEventListener?.("pointermove", onPointerMove);
    canvas.removeEventListener?.("pointerup", onPointerUp);
    canvas.removeEventListener?.("pointerleave", onPointerUp);
    try {
      renderer?.dispose?.();
      renderer?.forceContextLoss?.();
    } catch (e) {
      console.warn("[live-mini] bağlam bırakılamadı:", e);
    }
  }

  return {
    camera,
    get mode() {
      return currentMode;
    },
    get running() {
      return running;
    },
    get dragging() {
      return dragging;
    },
    /** Son karenin kadraj kaynağı ("target" = hedef gövdesine bakıyor). */
    get framing() {
      return lastFraming;
    },
    get elevationDeg() {
      return elevationDeg;
    },
    /** Tur süresi (sn) — çubuk/not bu değeri okur. */
    get turnSeconds() {
      return orbitTurnSec;
    },
    /** Tur hızını değiştir (kırpılır; dönüş uygulanan değerdir). */
    setTurnSeconds(next) {
      orbitTurnSec = clampTurnSeconds(next);
      return orbitTurnSec;
    },
    azimuthDeg() {
      return (azimuthRad * 180) / Math.PI;
    },
    setMode,
    start,
    stop,
    render,
    tick,
    applyDrag,
    release,
    dispose,
  };
}
