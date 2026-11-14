# Eş zamanlı analiz ritmi — aralık adaylarının ölçümü

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zaman modeli: cihaz turu 250 ms · ölçüm penceresi 30 s (simülasyon — gerçek BLE paket zamanlaması yok)
- Kapı: `liveAnalysis.shouldAutoAnalyze` (üretim kuralı; adaylar yalnız `minIntervalMs` ile ayrılır)
- Ölçüm: 2026-11-10T04:48:14.037Z

| kayıt | aralık | analiz | analiz/dk | liste yenilendi | liste/dk | tespit | kapı gerekçeleri |
|---|---|---|---|---|---|---|---|
| cihaz-ble-20261109-161614-336.bin | 700 ms | 40 / 29.5 s | 81.4 | 39 | 79.3 | 0–44 | run 40 · throttled 78 |
| cihaz-ble-20261109-161614-336.bin | 1000 ms | 30 / 29.5 s | 61 | 29 | 59 | 0–48 | run 30 · throttled 88 |
| cihaz-ble-20261109-161614-336.bin | 2500 ms | 12 / 29.5 s | 24.4 | 10 | 20.3 | 0–41 | run 12 · throttled 106 |
| cihaz-ble-20261109-161614-336.bin | 5000 ms | 6 / 29.5 s | 12.2 | 5 | 10.2 | 0–32 | run 6 · throttled 112 |
| cihaz-ble-20261109-160906-037.bin | 700 ms | 40 / 30 s | 80 | 37 | 74 | 0–15 | run 40 · throttled 80 |
| cihaz-ble-20261109-160906-037.bin | 1000 ms | 30 / 30 s | 60 | 28 | 56 | 0–13 | run 30 · throttled 90 |
| cihaz-ble-20261109-160906-037.bin | 2500 ms | 12 / 30 s | 24 | 10 | 20 | 0–11 | run 12 · throttled 108 |
| cihaz-ble-20261109-160906-037.bin | 5000 ms | 6 / 30 s | 12 | 5 | 10 | 0–9 | run 6 · throttled 114 |
| cihaz-ble-20261109-155225-404.bin | 700 ms | 39 / 29.3 s | 80 | 38 | 77.9 | 0–19 | run 39 · throttled 78 |
| cihaz-ble-20261109-155225-404.bin | 1000 ms | 30 / 29.3 s | 61.5 | 29 | 59.5 | 0–23 | run 30 · throttled 87 |
| cihaz-ble-20261109-155225-404.bin | 2500 ms | 12 / 29.3 s | 24.6 | 11 | 22.6 | 0–26 | run 12 · throttled 105 |
| cihaz-ble-20261109-155225-404.bin | 5000 ms | 6 / 29.3 s | 12.3 | 5 | 10.3 | 0–22 | run 6 · throttled 111 |

## Sınırlar (hüküm değil)

- SİMÜLASYON: kayıt 250 ms'lik turlara eşit bölünür; gerçek paket zamanlaması, BLE gecikmesi ve operatör etkileşimi yoktur.
- `liste yenilendi` = analiz koştu ve tespit listesinin kimlik/konum kümesi DEĞİŞTİ; her analiz koşusu listeyi yeniden basar.
- Tespitler nesne kanıtı değildir; bu ölçüm yalnız ritmin kaç tazeleme ve kaç liste değişimi ürettiğini söyler.
