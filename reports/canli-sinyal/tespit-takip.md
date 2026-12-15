# Canlı 3D tespit takibi — gerçek kayıtlarda önce/sonra

<!-- AUTO:s0 -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zincir: kayıt → `stepGridPoints` (|B|) → `planLiveGrid` → `buildDataGrid` → `shouldAutoAnalyze` → `analyzeLiveCells`
- Modlar: `snapshot` (iz yok) · `ledger` (defter) · `track` (iz katmanı) · `track-anchor` (iz + ilk ölçü çapası)
- Zaman modeli: cihaz turu 250 ms · analiz aralığı 2500 ms · pencere 60 s (SİMÜLASYON)
- Ölçüm eşleştirmesi: kimlik varsa aynı id; yoksa aynı kutup + örtüşme/3 hücre yakınlığı
- Ölçüm: 2026-12-13T13:10:38.039Z
<!-- /AUTO:s0 -->

## Havuz (tüm kayıtlar)

<!-- AUTO:s1 -->
| mod | kare | iz | ömür medyan | ömür p90 | tek kare kayıp | /100 kare | tek kare ömür | sayı oynaklığı | ort. tespit |
|---|---|---|---|---|---|---|---|---|---|
| snapshot | 61 | 294 | 1.5 | 6 | 43 | 70.5 | 52.7% | 21.3% | 10.1 |
| ledger | 61 | 159 | 10 | 16.8 | 0 | 0 | 6.9% | 10.8% | 25.39 |
| track | 61 | 250 | 9 | 12.4 | 0 | 0 | 7.2% | 10.2% | 36.15 |
| track-anchor | 61 | 263 | 9 | 12 | 0 | 0 | 7.2% | 10.3% | 37.11 |
<!-- /AUTO:s1 -->

## Kayıt bazında

<!-- AUTO:s2 -->
| kayıt | mod | kare | iz | ömür medyan | ömür p90 | tek kare kayıp | /100 kare | tek kare ömür | sayı aralığı | oynaklık | derinlik (m) | derinlikli |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | snapshot | 20 | 34 | 2 | 6 | 1 | 5 | 47.1% | 0–9 | 37% | — | — |
| cihaz-ble-20261213-113347-960.bin | ledger | 20 | 23 | 10 | 16.8 | 0 | 0 | 8.7% | 0–23 | 11.5% | — | — |
| cihaz-ble-20261213-113347-960.bin | track | 20 | 30 | 9 | 12.4 | 0 | 0 | 6.7% | 0–26 | 11.3% | 3.49–13.47 | 252/252 |
| cihaz-ble-20261213-113347-960.bin | track-anchor | 20 | 32 | 9 | 12 | 0 | 0 | 6.3% | 0–27 | 10.8% | — | — |
| cihaz-ble-20261213-113046-968.bin | snapshot | 23 | 236 | 1 | 7 | 37 | 160.9 | 53.8% | 0–41 | 16.6% | — | — |
| cihaz-ble-20261213-113046-968.bin | ledger | 23 | 121 | 10 | 18 | 0 | 0 | 5.8% | 0–121 | 10.5% | — | — |
| cihaz-ble-20261213-113046-968.bin | track | 23 | 195 | 10 | 17 | 0 | 0 | 7.2% | 0–162 | 9.6% | 6.21–13.78 | 1760/1760 |
| cihaz-ble-20261213-113046-968.bin | track-anchor | 23 | 203 | 9 | 17 | 0 | 0 | 6.9% | 0–170 | 9.9% | — | — |
| cihaz-ble-20261213-113017-489.bin | snapshot | 18 | 24 | 1.5 | 5.8 | 5 | 27.8 | 50% | 0–6 | 40.9% | — | — |
| cihaz-ble-20261213-113017-489.bin | ledger | 18 | 15 | 10 | 15.6 | 0 | 0 | 13.3% | 0–15 | 11.9% | — | — |
| cihaz-ble-20261213-113017-489.bin | track | 18 | 25 | 8 | 12 | 0 | 0 | 8% | 0–20 | 14.3% | 0.84–13.16 | 193/193 |
| cihaz-ble-20261213-113017-489.bin | track-anchor | 18 | 28 | 8 | 11.3 | 0 | 0 | 10.7% | 0–21 | 12.7% | — | — |
<!-- /AUTO:s2 -->

## Okuma

<!-- AUTO:s3 -->
- `track` satırı ölçümün SONRASI, `snapshot` satırı iz katmanı olmadan ÖNCEsidir; `ledger` mevcut defterin referansıdır.
- `track-anchor` = `track` + kimlik çapası: eşleştirme izin İLK ölçü kutusuna göre; ölçü tazelenir. Fark (iz sayısı / ömür / oynaklık) çapanın canlı listeye etkisidir.
- Tek kare kayıp = bir kare görünmeyip sonra aynı yerde yeniden görünen iz. İz katmanı bunu sönümleme penceresiyle yutar.
- Derinlik sütunu `analyzeDepth` modelinin ÖLÇTÜĞÜ görünür derinliktir (cihaz z göndermiyor); `track` modunda kaç tespitin derinliği bilindiğini ve aralığını söyler.
- Sayı oynaklığı = ardışık karelerde tespit sayısının ortalama mutlak değişimi / ortalama sayı; düşük olması liste titremesinin azaldığını gösterir.
<!-- /AUTO:s3 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s4 -->
- SİMÜLASYON: kayıt 250 ms turlara bölünür; gerçek BLE paket zamanlaması ve operatör etkileşimi yoktur.
- Tespitler nesne kanıtı değildir; "daha uzun ömür" doğruluk iddiası değildir, yalnız süreklilik ölçüsüdür.
- İz/defter kimliği varsa ömür o kimlikten okunur; ham anlık görüntüde kimlik yoktur, eşleştirme konum + kutup yakınlığıdır.
<!-- /AUTO:s4 -->
