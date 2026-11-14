# Analiz aralığı → tespit listesi churn'ü

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zaman modeli: cihaz turu 250 ms · ölçüm penceresi 60 s (simülasyon — gerçek BLE paket zamanlaması yok)
- Kapı: `liveAnalysis.shouldAutoAnalyze({ minIntervalMs })` — aralıklar operatör seçenekleri (`AUTO_ANALYZE_INTERVAL_CHOICES`)
- Ölçüm: 2026-11-10T05:14:07.234Z

## Havuz (tüm kayıtlar)

| aralık | analiz | karşılaştırma | eklenen | geri çekilen | churn/dk | churn/karşılaştırma | listesi değişen | tespit | kayma medyan | kayma p90 | hücreden büyük | bayat (max) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1000 ms | 172 | 169 | 485 | 430 | 320.9 | 5.41 | 157 | 0–47 | 0 m | 1.15 m | 167/1474 | 28 |
| 2500 ms | 70 | 67 | 276 | 200 | 166.9 | 7.1 | 67 | 2–45 | 0 m | 1.84 m | 116/646 | 33 |
| 5000 ms | 35 | 32 | 154 | 77 | 81 | 7.22 | 32 | 1–41 | 0 m | 1.26 m | 31/279 | 30 |

## Kayıt bazında

| kayıt | aralık | analiz | eklenen | geri çekilen | churn/dk | kayma p90 |
|---|---|---|---|---|---|---|
| cihaz-ble-20261109-161614-336.bin | 1000 ms | 58 | 267 | 239 | 523.4 | 0.92 m |
| cihaz-ble-20261109-161614-336.bin | 2500 ms | 24 | 132 | 91 | 230.7 | 1.79 m |
| cihaz-ble-20261109-161614-336.bin | 5000 ms | 12 | 68 | 27 | 98.3 | 1.03 m |
| cihaz-ble-20261109-160906-037.bin | 1000 ms | 59 | 114 | 106 | 226.6 | 0.47 m |
| cihaz-ble-20261109-160906-037.bin | 2500 ms | 24 | 66 | 54 | 123.6 | 0 m |
| cihaz-ble-20261109-160906-037.bin | 5000 ms | 12 | 38 | 27 | 67 | 0 m |
| cihaz-ble-20261109-155225-404.bin | 1000 ms | 55 | 104 | 85 | 207.1 | 1.88 m |
| cihaz-ble-20261109-155225-404.bin | 2500 ms | 22 | 78 | 55 | 145.8 | 2.49 m |
| cihaz-ble-20261109-155225-404.bin | 5000 ms | 11 | 48 | 23 | 77.8 | 1.74 m |

## Sınırlar (hüküm değil)

- SİMÜLASYON: kayıt 250 ms'lik turlara eşit bölünür; gerçek paket zamanlaması, BLE gecikmesi ve operatör etkileşimi yoktur.
- Churn yalnız ANALİZ KOŞAN turlar arasında ölçülür; koşmayan turda liste basılmaz (kapı `same-cells`/`throttled` der).
- `eklenen`/`geri çekilen` defter KİMLİĞİNE göredir; kaymış "aynı cisim" yeni kimlik alırsa eklenen+geri çekilen olarak görünür — kayma sütunu bunu ayırır.
- Tespitler nesne kanıtı değildir; "daha sakin liste" nesne doğruluğu iddiası değildir.
