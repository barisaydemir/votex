# Tespit sayısını ne belirliyor?

Bu dosya ELLE yazılır, SAYILARI elle yazılmaz: aşağıdaki `AUTO` blokları sonda
koşumunda ölçümden üretilir (`scripts/liveDetectionCountProbe.mjs` →
`scripts/reportBlocks.mjs`). Sayı kaynağı `reports/canli-sinyal/tespit-sayisi.json`dur.

<!-- AUTO:header -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zincir: kayıt → `stepGridPoints` (|B|) → plan → `buildDataGrid` → `analyzeLiveCells`; aşama sayımı `analyzeDepth` → `buildStructureDetections` → `summarizeTiers`
- Çerçeve: 12 × 12 m (birim uzayından metreye geçiş senaryosu) · hassasiyet %50
- Ölçüm: 2026-12-13T12:38:47.128Z
<!-- /AUTO:header -->

## Havuz

<!-- AUTO:pool -->
| düzenek | kayıt | res (ort.) | destek (ort.) | tespit (ort.) |
|---|---|---|---|---|
| üretim (devralınan plan) | 4 | 26.75 | 1.5 | 10.25 |
| sıfırdan plan | 4 | 30.25 | 1 | 10.75 |
<!-- /AUTO:pool -->

## Kayıt bazında — üretim vs sıfırdan

<!-- AUTO:perRecord -->
<!-- /AUTO:perRecord -->

## Izgara süpürmesi (noktalar aynı, res zorlanmış)

<!-- AUTO:gridSweep -->
<!-- /AUTO:gridSweep -->

## Hassasiyet süpürmesi (hücreler aynı = üretim planı)

<!-- AUTO:sensSweep -->
<!-- /AUTO:sensSweep -->

## Bulgu (tablodan)

<!-- AUTO:findings -->
- Üretim planında 10 tespitin altında kalan kayıt: cihaz-ble-20261213-113347-960.bin (8) · cihaz-ble-20261213-113017-489.bin (3) · cihaz-ble-20261213-113003-037.bin (1).
- Sıfırdan planda da 10'un altında kalan kayıt: cihaz-ble-20261213-113347-960.bin (9) · cihaz-ble-20261213-113017-489.bin (4) · cihaz-ble-20261213-113003-037.bin (1) — bu kayıtlarda tespit sayısı ızgara planından değil VERİDEN geliyor.
- Izgara süpürmesi: aynı noktalarda res büyüdükçe tespit sayısının değişimi yukarıdaki tabloda; destek düşük kalan satırlar karşılaştırılabilir.
- Hassasiyet süpürmesi: hücreler değişmeden yalnız eşik düşürülünce kazanılan tespit sayısı — fark büyükse sınır dedektör eşiğidir, küçükse veri.
<!-- /AUTO:findings -->

## Sınırlar (hüküm değil)

- SİMÜLASYON: kayıt tek seferde çözülür; gerçek BLE zamanlaması/operatör etkileşimi yoktur.
- `res` zorlanmış süpürme üretim `planLiveGrid` kuralını ATLAR (yalnız dedektör ölçeğini ayırmak için); üretim satırı kuralın kendisidir.
- Tespitler nesne kanıtı değildir; "daha çok tespit" daha doğru harita demek değildir.
