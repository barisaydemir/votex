# Tespit ömrü — geri çekme penceresi süpürmesi

<!-- AUTO:s0 -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zincir: kayıt → `stepGridPoints` (|B|) → `planLiveGrid` → `buildDataGrid` → `shouldAutoAnalyze` → `analyzeLiveCells` → `updateDetectionLedger({ retractPasses })`
- Analiz aralığı: 2500 ms (üretim varsayılanı) · zaman modeli 250 ms tur · pencere 60 s (SİMÜLASYON)
- Ölçüm: 2026-12-13T13:10:27.051Z
<!-- /AUTO:s0 -->

## Havuz (tüm kayıtlar)

<!-- AUTO:s1 -->
| pencere (tur) | analiz | kimlik | tek tur | ≥2 tur | ≥3 tur | ≥5 tur | ömür medyan | ömür p90 | churn | ekle/çek | son liste | bayat max |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 3 | 61 | 201 | 7% | 93% | 87.1% | 40.8% | 4 | 10 | 313 | 201/112 | 89 | 31 |
| 6 | 61 | 165 | 5.5% | 94.5% | 89.7% | 72.1% | 7 | 15 | 216 | 165/51 | 114 | 50 |
| 9 | 61 | 163 | 7.4% | 92.6% | 85.3% | 73% | 9 | 18 | 186 | 163/23 | 140 | 67 |
| 12 | 61 | 159 | 6.9% | 93.1% | 84.3% | 72.3% | 10 | 18 | 161 | 159/2 | 157 | 80 |
<!-- /AUTO:s1 -->

## Kayıt bazında

<!-- AUTO:s2 -->
| kayıt | pencere | kimlik | tek tur | ≥2 tur | ömür medyan | ömür p90 | churn | son liste |
|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | 3 | 28 | 3.6% | 96.4% | 4 | 7 | 45 | 11 |
| cihaz-ble-20261213-113347-960.bin | 6 | 25 | 4% | 96% | 6 | 11 | 35 | 15 |
| cihaz-ble-20261213-113347-960.bin | 9 | 25 | 8% | 92% | 9 | 14.2 | 30 | 20 |
| cihaz-ble-20261213-113347-960.bin | 12 | 23 | 8.7% | 91.3% | 10 | 16.8 | 23 | 23 |
| cihaz-ble-20261213-113046-968.bin | 3 | 154 | 7.1% | 92.9% | 4 | 10 | 238 | 70 |
| cihaz-ble-20261213-113046-968.bin | 6 | 124 | 4.8% | 95.2% | 7 | 16 | 159 | 89 |
| cihaz-ble-20261213-113046-968.bin | 9 | 122 | 6.6% | 93.4% | 9 | 18 | 138 | 106 |
| cihaz-ble-20261213-113046-968.bin | 12 | 121 | 5.8% | 94.2% | 10 | 18 | 123 | 119 |
| cihaz-ble-20261213-113017-489.bin | 3 | 19 | 10.5% | 89.5% | 4 | 8 | 30 | 8 |
| cihaz-ble-20261213-113017-489.bin | 6 | 16 | 12.5% | 87.5% | 7.5 | 12 | 22 | 10 |
| cihaz-ble-20261213-113017-489.bin | 9 | 16 | 12.5% | 87.5% | 8.5 | 15.5 | 18 | 14 |
| cihaz-ble-20261213-113017-489.bin | 12 | 15 | 13.3% | 86.7% | 10 | 15.6 | 15 | 15 |
<!-- /AUTO:s2 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s3 -->
- SİMÜLASYON: kayıt 250 ms turlara bölünür; gerçek BLE paket zamanlaması ve operatör etkileşimi yoktur.
- Ömür, DEFTER KİMLİĞİ ömrüdür: kaymış "aynı cisim" yeni kimlik alırsa kısa ömürlü görünür (kimlik kaybı ölçümü `liveLedgerIdentityProbe`).
- Tespitler nesne kanıtı değildir; "daha uzun ömür" doğruluk iddiası değildir.
- Tek değişen `retractPasses`tir; eşleştirme kuralı (ayak izi örtüşmesi) sabittir.
<!-- /AUTO:s3 -->
