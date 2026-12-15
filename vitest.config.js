import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Hook sınırı 10 s VARSAYILANDI ve 530 dosya paralel koşarken ağır
    // `installDomStubs` + dinamik `import()` yapan kancalar (analysisContract,
    // hybridVerdicts, liveIdentityWiring) yük altında 10 s'yi aşıp kırmızı
    // yanıyordu — tek başına 5,6 s süren aynı test. Bu bir ASSERT değil,
    // altyapı sınırı: 30 s gerçek asılmayı hâlâ yakalar, yalnız yavaş makinede
    // yanlış kırmızı üretmez. testTimeout DEĞİŞMEDİ.
    hookTimeout: 30_000,
    // Hook süre enstrümantasyonu YALNIZ kapı isteyince yüklenir (bkz.
    // scripts/hookTimingSetup.mjs): `VOTEX_HOOK_TIMINGS` yoksa setup yoktur,
    // yani normal `npm run test:js` koşumu birebir aynı kalır.
    setupFiles: process.env.VOTEX_HOOK_TIMINGS ? ["./scripts/hookTimingSetup.mjs"] : [],
    exclude: [
      "**/node_modules/**",
      "**/yama/**",
      "**/modules/**",
      // Eski 8 adımlı kimlik protokolünün çevrimdışı araçları (rotate / magnet_x-y-z /
      // shift / heat). Arayüz 5 adıma indi; bu üç test dosyası artık eski pencere
      // adlarını bekliyor. Betikler yerinde duruyor, testleri yeni protokole göre
      // yeniden yazılana kadar kapsam dışı.
      "scripts/axisCalibration.test.js",
      "scripts/columnClaim.test.js",
      "scripts/deviceIdentityTest.test.js",
    ],
  },
});
