# Analiz aralığı → tespit listesi churn'ü

Bu dosya ELLE yazılır, SAYILARI elle yazılmaz: aşağıdaki `AUTO` blokları sonda
koşumunda ölçümden üretilir (`scripts/liveChurnCadenceProbe.mjs` →
`scripts/reportBlocks.mjs`). Sayı kaynağı `reports/canli-sinyal/analiz-churn.json`dur.

<!-- AUTO:header -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zaman modeli: cihaz turu 250 ms · ölçüm penceresi 60 s (simülasyon — gerçek BLE paket zamanlaması yok)
- Kapı: `liveAnalysis.shouldAutoAnalyze({ minIntervalMs })` — aralıklar operatör seçenekleri (`AUTO_ANALYZE_INTERVAL_CHOICES`)
- Ölçüm: 2026-12-13T11:48:33.165Z
<!-- /AUTO:header -->

## Havuz (tüm kayıtlar)

<!-- AUTO:pool -->
| aralık | analiz | karşılaştırma | eklenen | geri çekilen | churn/dk | churn/karşılaştırma | listesi değişen | tespit | kayma medyan | kayma p90 | hücreden büyük | bayat (max) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1000 ms | 151 | 148 | 205 | 1 | 82.2 | 1.39 | 84 | 0–159 | 0 m | 2.46 m | 704/4765 | 122 |
| 2500 ms | 61 | 58 | 159 | 0 | 63.5 | 2.74 | 46 | 0–121 | 0 m | 5.93 m | 402/1390 | 82 |
| 5000 ms | 31 | 28 | 118 | 0 | 47.1 | 4.21 | 25 | 2–89 | 0 m | 9.39 m | 188/493 | 50 |
<!-- /AUTO:pool -->

## Kayıt bazında

<!-- AUTO:records -->
| kayıt | aralık | analiz | eklenen | geri çekilen | churn/dk | kayma p90 |
|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | 1000 ms | 49 | 27 | 0 | 33.1 | 0.82 m |
| cihaz-ble-20261213-113347-960.bin | 2500 ms | 20 | 23 | 0 | 28.2 | 3.33 m |
| cihaz-ble-20261213-113347-960.bin | 5000 ms | 10 | 17 | 0 | 20.8 | 4.2 m |
| cihaz-ble-20261213-113046-968.bin | 1000 ms | 57 | 159 | 0 | 169.6 | 2.89 m |
| cihaz-ble-20261213-113046-968.bin | 2500 ms | 23 | 121 | 0 | 129.1 | 6.65 m |
| cihaz-ble-20261213-113046-968.bin | 5000 ms | 12 | 89 | 0 | 94.9 | 10.38 m |
| cihaz-ble-20261213-113017-489.bin | 1000 ms | 45 | 19 | 1 | 26.7 | 0.83 m |
| cihaz-ble-20261213-113017-489.bin | 2500 ms | 18 | 15 | 0 | 20 | 3.91 m |
| cihaz-ble-20261213-113017-489.bin | 5000 ms | 9 | 12 | 0 | 16 | 3.68 m |
<!-- /AUTO:records -->

## Sınırlar (hüküm değil)

- SİMÜLASYON: kayıt, cihaz turuna eşit bölünür; gerçek paket zamanlaması, BLE gecikmesi ve operatör etkileşimi yoktur.
- Churn yalnız ANALİZ KOŞAN turlar arasında ölçülür; koşmayan turda liste basılmaz (kapı `same-cells`/`throttled` der).
- `eklenen`/`geri çekilen` defter KİMLİĞİNE göredir; kaymış "aynı cisim" yeni kimlik alırsa eklenen+geri çekilen olarak görünür — kayma sütunu bunu ayırır.
- Tespitler nesne kanıtı değildir; "daha sakin liste" nesne doğruluğu iddiası değildir.
