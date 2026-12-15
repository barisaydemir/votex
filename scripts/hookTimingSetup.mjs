/**
 * SETUP-FILE GİRİŞİ — `VOTEX_HOOK_TIMINGS` verildiğinde hook sürelerini ölçer.
 *
 * `vitest.config.js` bu dosyayı yalnız ortam değişkeni varken `setupFiles`e
 * ekler; `npm run test:js` ve normal geliştirici koşumları DEĞİŞMEZ. Kapı
 * (`hookStrictGate.mjs`) değişkeni kendisi verir.
 *
 * Zamanlama: setup dosyası test dosyasından ÖNCE koşar, dolayısıyla burada
 * kaydedilen `beforeAll` dosya hook'ları arasına girer. O an koleksiyon
 * bitmiştir; ağaçtaki tüm hook listeleri sarılabilir (bkz.
 * `hookTimingInstrument.mjs`).
 */
import { beforeAll } from "vitest";
import { getHooks } from "@vitest/runner";
import {
  createFileRecorder,
  instrumentSuite,
  markSkipHook,
  monotonicNow,
} from "./hookTimingInstrument.mjs";
import { TIMINGS_ENV } from "./hookTimingReport.mjs";

const output = process.env[TIMINGS_ENV];

if (output) {
  const recorder = createFileRecorder(output);
  // Vitest 4: 1. argüman fixture bağlamı (destructuring zorunlu), dosya suite'i
  // 2. argüman. Boş destructuring bilinçli — fixture istemiyoruz.
  beforeAll(
    markSkipHook(({}, suite) => {
      // Vitest `beforeAll`e verilen fonksiyonu kendi `withTimeout`/fixture
      // sarmalayıcısına sarar; `markSkipHook` bu yüzden listede görünmez.
      // Bu callback dosyanın İLK beforeAll'u olarak koşar (setup dosyası test
      // dosyasından önce yüklenir), yani çalışan hook `beforeAll[0]`dır: onu
      // burada işaretle ki enstrümantasyon kendini hook saymasın.
      const running = getHooks(suite)?.beforeAll?.[0];
      if (typeof running === "function") markSkipHook(running);
      instrumentSuite(suite, {
        getHooks,
        // Sahte zamanlayıcılar `performance.now`u taklit eder; bağlı gerçek saat.
        now: monotonicNow,
        record: (entry) => recorder.record(entry),
      });
    }),
  );
}
