# Eş zamanlı analiz ritmi — aralık adaylarının ölçümü

Bu dosya ELLE yazılır, SAYILARI elle yazılmaz: aşağıdaki `AUTO` blokları sonda
koşumunda ölçümden üretilir (`scripts/liveAutoAnalyzeCadenceProbe.mjs` →
`scripts/reportBlocks.mjs`). Sayı kaynağı `reports/canli-sinyal/analiz-ritmi.json`dur.

<!-- AUTO:header -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zaman modeli: cihaz turu 250 ms · ölçüm penceresi 30 s (simülasyon — gerçek BLE paket zamanlaması yok)
- Kapı: `liveAnalysis.shouldAutoAnalyze` (üretim kuralı; adaylar yalnız `minIntervalMs` ile ayrılır)
- Ölçüm: 2026-12-13T11:49:39.468Z
<!-- /AUTO:header -->

<!-- AUTO:rows -->
| kayıt | aralık | analiz | analiz/dk | liste yenilendi | liste/dk | tespit | kapı gerekçeleri |
|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | 700 ms | 40 / 29.5 s | 81.4 | 34 | 69.2 | 0–29 | run 40 · throttled 78 |
| cihaz-ble-20261213-113347-960.bin | 1000 ms | 30 / 29.5 s | 61 | 27 | 54.9 | 0–27 | run 30 · throttled 88 |
| cihaz-ble-20261213-113347-960.bin | 2500 ms | 12 / 29.5 s | 24.4 | 11 | 22.4 | 0–19 | run 12 · throttled 106 |
| cihaz-ble-20261213-113347-960.bin | 5000 ms | 6 / 29.5 s | 12.2 | 5 | 10.2 | 0–14 | run 6 · throttled 112 |
| cihaz-ble-20261213-113046-968.bin | 700 ms | 39 / 29.3 s | 80 | 38 | 77.9 | 0–150 | run 39 · throttled 78 |
| cihaz-ble-20261213-113046-968.bin | 1000 ms | 30 / 29.3 s | 61.5 | 29 | 59.5 | 0–141 | run 30 · throttled 87 |
| cihaz-ble-20261213-113046-968.bin | 2500 ms | 12 / 29.3 s | 24.6 | 11 | 22.6 | 0–84 | run 12 · throttled 105 |
| cihaz-ble-20261213-113046-968.bin | 5000 ms | 6 / 29.3 s | 12.3 | 5 | 10.3 | 0–59 | run 6 · throttled 111 |
| cihaz-ble-20261213-113017-489.bin | 700 ms | 36 / 27 s | 80 | 30 | 66.7 | 0–21 | run 36 · throttled 72 |
| cihaz-ble-20261213-113017-489.bin | 1000 ms | 27 / 27 s | 60 | 25 | 55.6 | 0–17 | run 27 · throttled 81 |
| cihaz-ble-20261213-113017-489.bin | 2500 ms | 11 / 27 s | 24.4 | 10 | 22.2 | 0–15 | run 11 · throttled 97 |
| cihaz-ble-20261213-113017-489.bin | 5000 ms | 6 / 27 s | 13.3 | 5 | 11.1 | 0–12 | run 6 · throttled 102 |
<!-- /AUTO:rows -->

## Sınırlar (hüküm değil)

- SİMÜLASYON: kayıt, cihaz turuna eşit bölünür; gerçek paket zamanlaması, BLE gecikmesi ve operatör etkileşimi yoktur.
- `liste yenilendi` = analiz koştu ve tespit listesinin kimlik/konum kümesi DEĞİŞTİ; her analiz koşusu listeyi yeniden basar.
- Tespitler nesne kanıtı değildir; bu ölçüm yalnız ritmin kaç tazeleme ve kaç liste değişimi ürettiğini söyler.
