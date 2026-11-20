# Canlı 3D tespit takibi — gerçek kayıtlarda önce/sonra

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zincir: kayıt → `stepGridPoints` (|B|) → `planLiveGrid` → `buildDataGrid` → `shouldAutoAnalyze` → `analyzeLiveCells`
- Modlar: `snapshot` (iz yok) · `ledger` (defter) · `track` (iz katmanı)
- Zaman modeli: cihaz turu 250 ms · analiz aralığı 2500 ms · pencere 60 s (SİMÜLASYON)
- Ölçüm eşleştirmesi: kimlik varsa aynı id; yoksa aynı kutup + örtüşme/3 hücre yakınlığı
- Ölçüm: 2026-11-16T08:53:31.735Z

## Havuz (tüm kayıtlar)

| mod | kare | iz | ömür medyan | ömür p90 | tek kare kayıp | /100 kare | tek kare ömür | sayı oynaklığı | ort. tespit |
|---|---|---|---|---|---|---|---|---|---|
| snapshot | 69 | 519 | 2 | 6 | 112 | 162.3 | 50.9% | 20.1% | 15.58 |
| ledger | 69 | 575 | 6 | 10 | 0 | 0 | 7.1% | 12.1% | 48.35 |
| track | 69 | 494 | 6 | 10 | 0 | 0 | 6.9% | 11.8% | 44.2 |

## Kayıt bazında

| kayıt | mod | kare | iz | ömür medyan | ömür p90 | tek kare kayıp | /100 kare | tek kare ömür | sayı aralığı | oynaklık | derinlik (m) | derinlikli |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261116-084559-778.bin | snapshot | 23 | 117 | 2 | 6 | 35 | 152.2 | 43.6% | 0–34 | 18.7% | — | — |
| cihaz-ble-20261116-084559-778.bin | ledger | 23 | 141 | 6 | 10 | 0 | 0 | 10.6% | 0–114 | 15.8% | — | — |
| cihaz-ble-20261116-084559-778.bin | track | 23 | 110 | 6 | 9.1 | 0 | 0 | 10.9% | 0–92 | 15.7% | 0.5–13.71 | 624/624 |
| cihaz-ble-20261116-082324-469.bin | snapshot | 24 | 130 | 2 | 7 | 34 | 141.7 | 47.7% | 0–26 | 23.1% | — | — |
| cihaz-ble-20261116-082324-469.bin | ledger | 24 | 153 | 6 | 10.8 | 0 | 0 | 8.5% | 0–85 | 9.9% | — | — |
| cihaz-ble-20261116-082324-469.bin | track | 24 | 128 | 6 | 11.3 | 0 | 0 | 9.4% | 0–77 | 10.4% | 0.5–13.79 | 849/849 |
| cihaz-ble-20261115-161539-102.bin | snapshot | 22 | 272 | 1 | 6 | 43 | 195.5 | 55.5% | 0–51 | 19% | — | — |
| cihaz-ble-20261115-161539-102.bin | ledger | 22 | 281 | 6 | 9 | 0 | 0 | 4.6% | 0–168 | 11.7% | — | — |
| cihaz-ble-20261115-161539-102.bin | track | 22 | 256 | 6 | 10 | 0 | 0 | 3.9% | 0–157 | 11.1% | 0.5–15.56 | 1577/1577 |

## Okuma

- `track` satırı ölçümün SONRASI, `snapshot` satırı iz katmanı olmadan ÖNCEsidir; `ledger` mevcut defterin referansıdır.
- Tek kare kayıp = bir kare görünmeyip sonra aynı yerde yeniden görünen iz. İz katmanı bunu sönümleme penceresiyle yutar.
- Derinlik sütunu `analyzeDepth` modelinin ÖLÇTÜĞÜ görünür derinliktir (cihaz z göndermiyor); `track` modunda kaç tespitin derinliği bilindiğini ve aralığını söyler.
- Sayı oynaklığı = ardışık karelerde tespit sayısının ortalama mutlak değişimi / ortalama sayı; düşük olması liste titremesinin azaldığını gösterir.

## Sınırlar (hüküm değil)

- SİMÜLASYON: kayıt 250 ms turlara bölünür; gerçek BLE paket zamanlaması ve operatör etkileşimi yoktur.
- Tespitler nesne kanıtı değildir; "daha uzun ömür" doğruluk iddiası değildir, yalnız süreklilik ölçüsüdür.
- İz/defter kimliği varsa ömür o kimlikten okunur; ham anlık görüntüde kimlik yoktur, eşleştirme konum + kutup yakınlığıdır.
