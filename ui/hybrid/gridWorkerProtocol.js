/**
 * gridWorkerProtocol.js — worker mesaj/aktarım sözleşmesi (saf + testli).
 *
 * Neden ayrı: worker dosyası `self`e dokunur ve Node testinde import edilemez;
 * aktarılacak buffer kümesi ise ÖLÇÜLEBİLİR bir karardır. Kopyalamak yerine
 * `postMessage` aktarım listesi buradan üretilir — 4K karede 4 MB maske ve
 * gradyan dizileri ikinci kez kopyalanmaz.
 */

/**
 * Sonuçtaki büyük tipli dizilerin buffer'ları (tekrarsız).
 * Yalnız SAHİPLENİLEN buffer'lar aktarılır; alt görünüm (subarray) buffer'ı
 * paylaşıyorsa iki kez aktarmak `DataCloneError` üretirdi.
 *
 * @param {Object} result — `extractMagneticGrid` çıktısı
 * @returns {ArrayBuffer[]} aktarım listesi
 */
export function transferablesForGridResult(result) {
  const buffers = new Set();
  const add = (value) => {
    const buffer = value?.buffer;
    if (buffer instanceof ArrayBuffer && !buffers.has(buffer)) buffers.add(buffer);
  };
  add(result?.sourceMask?.data);
  const gradient = result?.gradient;
  if (gradient) {
    add(gradient.gradientX);
    add(gradient.gradientY);
    add(gradient.magnitude);
  }
  return [...buffers];
}

/**
 * Worker giriş mesajı — yalnız SERİLEŞTİRİLEBİLİR seçenekler.
 *
 * `onProgress` bir fonksiyondur ve `postMessage` ile taşınamaz; worker kendi
 * raporunu yollar. Piksel buffer'ı aktarım listesine girer (kopya yok).
 *
 * @param {{data:Uint8ClampedArray,width:number,height:number}} pixels
 * @param {Object} options — `extractMagneticGrid` seçenekleri (fonksiyonsuz)
 * @param {number} [id] — istek kimliği (worker yaşadığı için geç mesaj ayrımı)
 * @returns {{message:Object, transfer:ArrayBuffer[]}}
 */
export function gridExtractRequest(pixels, options = {}, id = null) {
  const { onProgress: _ignored, imageData: _pixels, ...serialisable } = options || {};
  return {
    message: { type: 'extract', id, pixels, options: serialisable },
    transfer: pixels?.data?.buffer ? [pixels.data.buffer] : [],
  };
}
