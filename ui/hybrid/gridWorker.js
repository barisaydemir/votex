/**
 * gridWorker.js — HİBRİT grid çıkarımı AYRI İŞ PARÇACIKTA (module worker).
 *
 * Ölçüm (gerçek ELIC kareleri): analiz süresinin %85–95'i buradaki piksel
 * sınıflamasıdır. Bu dosya yalnız ÇALIŞTIRIR; karar ve hesap yine tek kaynakta
 * (`imageProcessor.extractMagneticGrid`) — worker'a kopyalanmış bir algoritma
 * yok, bu yüzden iki yol bit-bit aynı sonucu verir.
 *
 * Sözleşme (`gridWorkerProtocol.js`):
 *   giriş : {type:'extract', id, pixels:{data,width,height}, options}
 *   çıkış : {type:'progress', id, fraction, note} · {type:'done', id, result}
 *           · {type:'error', id, message}
 *
 * Worker TEK KEZ kurulur ve analizler arasında yeniden kullanılır (istemci
 * boşta tutar): her analizde yeni worker açmak JIT'i sıfırlıyor ve ölçülen
 * 0.30 s'lik çıkarımı ~0.38 s'ye çıkarıyordu. `id` bu yüzden gerekli — geç
 * gelen mesaj başka isteğe karışmaz.
 */

import { extractMagneticGrid } from './imageProcessor.js';
import { transferablesForGridResult } from './gridWorkerProtocol.js';

self.onmessage = (event) => {
  const msg = event?.data || {};
  if (msg.type !== 'extract') return;
  const id = msg.id;

  const pixels = msg.pixels;
  if (!pixels?.data || !(Number(pixels.width) > 0) || !(Number(pixels.height) > 0)) {
    self.postMessage({ type: 'error', id, message: 'piksel verisi eksik' });
    return;
  }

  try {
    const result = extractMagneticGrid(
      { width: pixels.width, height: pixels.height },
      {
        ...(msg.options || {}),
        imageData: pixels,
        onProgress: (fraction, note) => {
          self.postMessage({ type: 'progress', id, fraction, note: note || '' });
        },
      },
    );
    // Buffer'ları KOPYALAMADAN geri gönder (4 MB maske + gradyan dizileri).
    self.postMessage({ type: 'done', id, result }, transferablesForGridResult(result));
  } catch (err) {
    self.postMessage({ type: 'error', id, message: String(err?.message || err) });
  }
};
