/**
 * gridWorkerClient.js — grid çıkarımını AYRI İŞ PARÇACIKTA koşturan istemci.
 *
 * Neden: `extractMagneticGrid` piksel başına iş yapar (gerçek ELIC 4K karede
 * 4M piksel) ve senkron çağrıldığında arayüz o süre boyunca donar. Ölçüldü
 * (0.4.308, renk önbelleğinden sonra): çıkarım 0.17–0.28 s ve toplam analizin
 * %85–95'i. Worker'a taşınınca ana iş parçacığı yalnız pikselleri okur
 * (~10–30 ms) ve yüzde gerçekten akar (satır taramasından gelen mesajlar).
 *
 * Worker kurulamazsa (eski webview, kısıtlı protokol) AYNI fonksiyon ana iş
 * parçacığında koşar: sonuç değişmez, yalnız arayüz o sırada donabilir ve
 * panel bunu `mode: 'inline'` ile dürüstçe söyler. İkinci bir çıkarım
 * algoritması YOKTUR — iki yol da `imageProcessor.extractMagneticGrid`tir.
 */

import { extractMagneticGrid } from './imageProcessor.js';
import { gridExtractionEvent, stageEvent } from './analysisProgress.js';
import { gridExtractRequest } from './gridWorkerProtocol.js';

/**
 * Worker'ın İLK mesajı için üst sınır. İlk ilerleme mesajı normalde ~10 ms'de
 * gelir; bu yalnız "modül hiç yüklenmedi" durumunu yakalar (sonsuz bekleme
 * yerine ana iş parçacığına dönülür).
 */
export const WORKER_FIRST_MESSAGE_TIMEOUT_MS = 15000;

/**
 * Boşta bekleyen worker'ın ömrü. Ölçüldü: aynı worker'da ikinci/üçüncü çıkarım
 * 384 ms → 321 → 304 ms (satır içi ~290 ms); her analizde yeni worker açmak
 * JIT'i sıfırlayıp ~90 ms ekliyordu. Bu yüzden worker analizler arasında YAŞAR,
 * yalnız uzun boşlukta kapatılır.
 */
export const WORKER_IDLE_TIMEOUT_MS = 30000;

let idleWorker = null;
let idleTimer = null;
let requestCounter = 0;
// Worker HİÇ yüklenemediyse (eski webview / kısıtlı protokol) oturum boyunca
// yeniden denenmez: aksi hâlde her analiz aynı yükleme hatasını beklerdi.
// Hesaplama hatası (worker ayakta, iş başarısız) bu bayrağı AÇMAZ.
let workerBroken = false;

/** Boştaki worker'ı kapat (test/temizlik ve hata yolu). */
export function disposeGridWorker() {
  const worker = idleWorker;
  idleWorker = null;
  if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  try { worker?.terminate?.(); } catch { /* zaten kapanmış */ }
  workerBroken = false;
  return Boolean(worker);
}

/** Boştaki worker'ı al; yoksa yenisini kur. */
function takeWorker() {
  if (idleWorker) {
    const worker = idleWorker;
    idleWorker = null;
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
    return worker;
  }
  // Vite bu biçimi statik olarak çözer (`new URL(..., import.meta.url)`).
  return new Worker(new URL('./gridWorker.js', import.meta.url), { type: 'module' });
}

/** Analiz bitti: worker'ı bir sonraki analize hazır tut (boşta sayacıyla). */
function parkWorker(worker) {
  if (idleWorker && idleWorker !== worker) {
    try { worker?.terminate?.(); } catch { /* yok */ }
    return;
  }
  idleWorker = worker;
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    const parked = idleWorker;
    idleWorker = null;
    idleTimer = null;
    try { parked?.terminate?.(); } catch { /* yok */ }
  }, WORKER_IDLE_TIMEOUT_MS);
}

/** Ortamda DedicatedWorker var mı (testte/Node'da yok → satır içi yol). */
export function canUseGridWorker() {
  return typeof Worker === 'function' && !workerBroken;
}

/**
 * Görüntüyü ana iş parçacığında piksele çevir.
 *
 * Bu adım kaçınılmaz olarak ana iş parçacığındadır (canvas DOM'a bağlı) ama
 * ucuzdur: 3840×1080 için ~10–30 ms. Ağır sınıflama worker'a gider.
 *
 * @param {HTMLImageElement|HTMLCanvasElement} source
 * @returns {{data:Uint8ClampedArray|Uint8Array,width:number,height:number}}
 */
export function readImagePixels(source) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  canvas.width = source.naturalWidth || source.width;
  canvas.height = source.naturalHeight || source.height;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * Pikselleri worker'da işle.
 * @returns {Promise<Object>} `extractMagneticGrid` sonucu
 */
function runGridWorker(pixels, options, report) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let worker = null;
    let timer = null;
    const id = ++requestCounter;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      // Handler'ları bırak: worker bir sonraki isteğe hazır (geç gelen mesaj
      // başka isteğe karışmasın).
      if (worker) { worker.onmessage = null; worker.onerror = null; }
    };
    const settle = (fn, value, { keep = false } = {}) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (worker) {
        // Başarıda worker YAŞAR (JIT korunur); hatada kapatılır.
        if (keep) parkWorker(worker);
        else { try { worker.terminate(); } catch { /* yok */ } }
      }
      fn(value);
    };
    const fail = (err, { broken = false } = {}) => {
      if (broken) workerBroken = true;
      settle(reject, err instanceof Error ? err : new Error(String(err)));
    };
    const done = (result) => settle(resolve, result, { keep: true });

    timer = setTimeout(
      () => fail(new Error('worker yanıt vermedi'), { broken: true }),
      WORKER_FIRST_MESSAGE_TIMEOUT_MS,
    );

    try {
      worker = takeWorker();
    } catch (err) {
      fail(err);
      return;
    }

    worker.onmessage = (event) => {
      const msg = event?.data || {};
      // Geç/yabancı istek mesajı bu analize yazılmaz.
      if (msg.id !== undefined && msg.id !== id) return;
      if (msg.type === 'progress') {
        // İlk mesaj geldi: "modül yüklenmedi" ihtimali kalktı.
        if (timer) { clearTimeout(timer); timer = null; }
        const mapped = gridExtractionEvent(msg.fraction);
        report({ ...mapped, note: String(msg.note || ''), mode: 'worker' });
        return;
      }
      if (msg.type === 'done') { done(msg.result); return; }
      if (msg.type === 'error') fail(new Error(msg.message || 'worker hatası'));
    };
    // `onerror` = modül/dosya yüklenemedi → worker bu oturumda kullanılamaz.
    worker.onerror = (event) => fail(new Error(event?.message || 'worker yüklenemedi'), { broken: true });

    const { message, transfer } = gridExtractRequest(pixels, options, id);
    try {
      worker.postMessage(message, transfer);
    } catch (err) {
      fail(err);
    }
  });
}

/** Satır içi (ana iş parçacığı) yol — worker yokken/başarısızken AYNI hesap. */
function runInline(pixels, options, report) {
  return extractMagneticGrid(
    { width: pixels.width, height: pixels.height },
    {
      ...options,
      imageData: pixels,
      onProgress: (fraction, note) => {
        report({ ...gridExtractionEvent(fraction), note: String(note || ''), mode: 'inline' });
      },
    },
  );
}

/**
 * HİBRİT grid çıkarımı — worker varsa ayrı iş parçacığında, yoksa satır içi.
 *
 * @param {Object} params
 * @param {HTMLImageElement|HTMLCanvasElement} params.image
 * @param {Object} [params.options] — `extractMagneticGrid` seçenekleri
 * @param {(event:{stage:string,label:string,percent:number,note:string,mode:string}) => void} [params.onProgress]
 * @returns {Promise<Object>} `extractMagneticGrid` sonucu + `{mode, elapsedMs}`
 */
export async function extractImageGrid({ image, options = {}, onProgress = null }) {
  const report = typeof onProgress === 'function' ? onProgress : () => {};
  const started = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  // Yol kararı BAŞTA verilir: raporlanan mod gerçekten koşan yoldur.
  const workerSupported = canUseGridWorker();

  report({ ...stageEvent('prepare', 0.25), note: 'görüntü pikselleri okunuyor', mode: workerSupported ? 'worker' : 'inline' });
  let pixels = readImagePixels(image);
  report({ ...stageEvent('prepare', 0.85), note: 'iş parçacığına aktarılıyor', mode: workerSupported ? 'worker' : 'inline' });

  let result = null;
  let mode = 'inline';

  if (workerSupported) {
    try {
      result = await runGridWorker(pixels, options, report);
      mode = 'worker';
    } catch (err) {
      console.warn('[GridWorker] Ayrı iş parçacığı kullanılamadı — ana iş parçacığına dönülüyor:', err?.message || err);
      // Pikseller aktarıldıysa (buffer detached) görüntüden YENİDEN okunur;
      // bayat/boş buffer ile hesaplamak sessiz yanlış sonuç üretirdi.
      if (!pixels?.data || pixels.data.byteLength === 0) pixels = readImagePixels(image);
    }
  }

  if (!result) {
    mode = 'inline';
    report({ ...stageEvent('prepare', 1), note: 'ana iş parçacığında sürüyor', mode });
    result = runInline(pixels, options, report);
  }

  const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started;
  report({ ...stageEvent('reduce', 1), note: 'grid hazır', mode });
  return { ...result, mode, elapsedMs };
}
