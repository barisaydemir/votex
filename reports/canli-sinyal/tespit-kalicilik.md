# Tespit ömrü — geri çekme penceresi süpürmesi

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zincir: kayıt → `stepGridPoints` (|B|) → `planLiveGrid` → `buildDataGrid` → `shouldAutoAnalyze` → `analyzeLiveCells` → `updateDetectionLedger({ retractPasses })`
- Analiz aralığı: 2500 ms (üretim varsayılanı) · zaman modeli 250 ms tur · pencere 60 s (SİMÜLASYON)
- Ölçüm: 2026-11-11T10:39:33.696Z

## Havuz (tüm kayıtlar)

| pencere (tur) | analiz | kimlik | tek tur | ≥2 tur | ≥3 tur | ≥5 tur | ömür medyan | ömür p90 | churn | ekle/çek | son liste | bayat max |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 3 | 52 | 195 | 10.3% | 89.7% | 79.5% | 6.7% | 3 | 3 | 321 | 195/126 | 69 | 27 |
| 6 | 52 | 191 | 9.9% | 90.1% | 80.1% | 55.5% | 5 | 6 | 251 | 191/60 | 131 | 59 |
| 9 | 52 | 191 | 9.9% | 90.1% | 80.1% | 55.5% | 5 | 9 | 223 | 191/32 | 159 | 81 |
| 12 | 52 | 191 | 9.9% | 90.1% | 80.1% | 55.5% | 5 | 12 | 213 | 191/22 | 169 | 89 |

## Kayıt bazında

| kayıt | pencere | kimlik | tek tur | ≥2 tur | ömür medyan | ömür p90 | churn | son liste |
|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261111-100850-279.bin | 3 | 61 | 16.4% | 83.6% | 3 | 3 | 91 | 31 |
| cihaz-ble-20261111-100850-279.bin | 6 | 60 | 15% | 85% | 3.5 | 6 | 62 | 58 |
| cihaz-ble-20261111-100850-279.bin | 9 | 60 | 15% | 85% | 3.5 | 6 | 60 | 60 |
| cihaz-ble-20261111-100850-279.bin | 12 | 60 | 15% | 85% | 3.5 | 6 | 60 | 60 |
| cihaz-ble-20261111-075657-809.bin | 3 | 13 | 7.7% | 92.3% | 3 | 3 | 24 | 2 |
| cihaz-ble-20261111-075657-809.bin | 6 | 13 | 7.7% | 92.3% | 6 | 6 | 23 | 3 |
| cihaz-ble-20261111-075657-809.bin | 9 | 13 | 7.7% | 92.3% | 9 | 9 | 21 | 5 |
| cihaz-ble-20261111-075657-809.bin | 12 | 13 | 7.7% | 92.3% | 12 | 12 | 19 | 7 |
| cihaz-ble-20261110-142613-885.bin | 3 | 121 | 7.4% | 92.6% | 3 | 4 | 206 | 36 |
| cihaz-ble-20261110-142613-885.bin | 6 | 118 | 7.6% | 92.4% | 6 | 7 | 166 | 70 |
| cihaz-ble-20261110-142613-885.bin | 9 | 118 | 7.6% | 92.4% | 6 | 9 | 142 | 94 |
| cihaz-ble-20261110-142613-885.bin | 12 | 118 | 7.6% | 92.4% | 6 | 12 | 134 | 102 |

## Sınırlar (hüküm değil)

- SİMÜLASYON: kayıt 250 ms turlara bölünür; gerçek BLE paket zamanlaması ve operatör etkileşimi yoktur.
- Ömür, DEFTER KİMLİĞİ ömrüdür: kaymış "aynı cisim" yeni kimlik alırsa kısa ömürlü görünür (kimlik kaybı ölçümü `liveLedgerIdentityProbe`).
- Tespitler nesne kanıtı değildir; "daha uzun ömür" doğruluk iddiası değildir.
- Tek değişen `retractPasses`tir; eşleştirme kuralı (ayak izi örtüşmesi) sabittir.
