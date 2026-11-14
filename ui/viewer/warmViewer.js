import { state } from "../app/state.js";
import { fieldModeActive } from "../app/fieldMode.js";

/** Isıtma uygulama ömründe bir kez koşar (bayrak global: modül yeniden yüklenmez). */
const WARM_FLAG = "__votexViewerWarm";
/** İlk etkileşimden sonra sakin an: tıklamanın kuyruğuna binmesin (ms). */
const SETTLE_MS = 800;
/** Etkileşim sayılan olaylar — ilk bunlardan biri ısıtmayı "silahlandırır". */
const INTERACTION_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"];

/** Isıtmanın durumu (ölçüm/test kancası): `idle` · `armed` · `running` · `done` · `skipped`. */
function warmState() {
  globalThis.__votexWarm ||= { status: "idle", steps: [] };
  return globalThis.__votexWarm;
}

/** Operatör CANLI 3B'yi açtı mı — ısıtma o zaman sahneye DOKUNMAZ. */
function liveModuleActive() {
  return globalThis.document?.body?.dataset?.module === "live";
}

/**
 * BOŞTA 3B ISITMA — yalnız KAZANDIRAN aşama: WebGL bağlamı + PMREM ortam + ışıklar.
 *
 * ÖLÇÜM (2026-11-12, RELEASE ikili, WebView2, her koşum İZOLE profil + karıştırılmış
 * düzen, n=3 medyan; tıklama = GÖRÜNTÜ→CANLI 3D ilk açılış, blocking ms):
 *   ısıtma kapalı 0 iş · tıklama 907
 *   yalnız `ensureViewer` 545 iş · tıklama 236   ← ÜRETİM (kazanç −671)
 *   + canlı yüzey 730 iş · tıklama 212           (−24 kazanç, +185 maliyet)
 *   + gövde/etiket 547 iş · tıklama 258          (+22, kazanç YOK)
 *   hepsi 869 iş · tıklama 185                   (−51 kazanç, +324 maliyet)
 * Yani yüzey ve gövde/etiket ısıtması maliyetini çıkarmıyor → KALDIRILDI.
 * Canlı yüzey ilk karede zaten ucuz derleniyor; etiket ilk açılışta çizilmiyor
 * (seçim yok). Toplam iş azalmıyor; kazanç TIKLAMA GECİKMESİNDE.
 *
 * ZAMANLAMA: AÇILIŞTA DEĞİL. Isıtma, operatörün İLK GERÇEK ETKİLEŞİMİNDEN sonra
 * (`SETTLE_MS` sakinlik + boşta) koşar; açılışın ilk saniyeleri kilitlenmez.
 * İlk etkileşim zaten CANLI 3B'yi açmaksa ısıtma kendini atlar. Saha kipinde
 * hiç koşmaz.
 *
 * DENENMİŞ ALTERNATİF — CANLI 3D DÜĞMESİNE YAKLAŞMA (hover/focus): 2026-11-12'de
 * aynı protokolle ölçüldü ve REDDEDİLDİ. Isıtma düğmeye `pointerenter`/`focusin`
 * anında başlayınca (fare beklemesi 0/150/400/900 ms, n=3 medyan) tıklama blocking
 * **236 → 265 / 269 / 360 / 387** oldu; yakalanan koşumlarda ısıtma 595–851 ms
 * (ilk-etkileşimde 545) — düğmeye varışta çalışınca açılışın kalan işiyle çakışıyor.
 * İlk-etkileşim tetikleyicisi tıklamada daha iyi çünkü ısıtma, tıklamadan saniyeler
 * önce boşta tamamlanıyor.
 *
 * TUVAL GÖRÜNMEZ: `#viewer` görüntü modülünde görüntüyü tutuyor; ısıtma YALNIZ
 * KENDİ kurduğu renderer'ın tuvalini sahneden çıkarır, ilk gerçek açılışta
 * `ensureViewer` takar.
 */
export function scheduleIdleViewerWarm() {
  if (globalThis[WARM_FLAG]) return;
  globalThis[WARM_FLAG] = true;
  const target = globalThis;
  const arm = (event) => {
    // Yalnız GERÇEK girdi sayılır: programatik `dispatchEvent`/`.click()`
    // (isTrusted=false) ısıtmayı erken başlatıp açılışı kilitlemesin.
    if (event && event.isTrusted === false) return;
    for (const name of INTERACTION_EVENTS) {
      target.removeEventListener?.(name, arm, true);
    }
    const s = warmState();
    if (s.status !== "idle") return;
    s.status = "armed";
    s.steps.push(`first-interaction:${event?.type || "?"}`);
    const run = () => {
      void warmViewerOnce().catch(() => {});
    };
    const later = () => {
      if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 4000 });
      else setTimeout(run, 600);
    };
    setTimeout(later, SETTLE_MS);
  };
  for (const name of INTERACTION_EVENTS) {
    target.addEventListener?.(name, arm, { capture: true, passive: true });
  }
}

/**
 * Isıtmayı bir kez koş (diagnostik/test de çağırabilir).
 * @returns {Promise<boolean>} ısıtma gerçekten koştuysa true
 */
export async function warmViewerOnce() {
  const s = warmState();
  if (s.status === "done" || s.status === "skipped") return false;
  if (state.renderer) {
    s.status = "skipped";
    s.steps.push("renderer-already");
    return false; // zaten kurulmuş: derleme yapıldı ya da yolda
  }
  if (fieldModeActive()) {
    s.status = "skipped";
    s.steps.push("field-mode");
    return false;
  }
  s.status = "running";
  s.startedAt = Math.round(globalThis.performance?.now?.() ?? 0);
  const createdHere = !state.renderer;
  const { ensureViewer } = await import("./scene.js");
  ensureViewer();
  if (!state.renderer || !state.scene || !state.camera) {
    s.status = "skipped";
    s.steps.push("no-viewer");
    return false;
  }
  // Tuval YALNIZ bu çağrının kurduğu renderer için sökülür; operatör bu arada
  // CANLI 3B'yi açtıysa tuval onundur (dokunma).
  if (createdHere && !liveModuleActive()) {
    state.renderer.domElement?.remove?.();
    s.steps.push("canvas-detached");
  }
  // Işıklar + PMREM ortam programları: boş kare. Sonrası SENKRON (await yok).
  state.renderer.render(state.scene, state.camera);
  s.steps.push("environment");
  s.status = "done";
  return true;
}
