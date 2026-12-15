# 3B saat — çekim zamanı eşlemesi ↔ gerçek alım zamanları

<!-- AUTO:s0 -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Ölçüm: 2026-12-13T13:10:46.536Z
- Arşiv: **656** `.bin` · **529** `.arrivals.csv` (%81)
- Ölçüme giren: 80 · zamanlaması ölçülen: 80 · **sapması ölçülen: 80**
- İz türü: **11** göreli yürüyüş izi · **69** tarama sırası · ölçülen x/y olan kayıt: **2**
- Satır modeli (ölçülen x/y olmayan kayıt): **78**
<!-- /AUTO:s0 -->

## Yöntem

<!-- AUTO:s1 -->
1. **Zamanlama** (nokta gerekmez): `startOffsetS = ilk alım − startedAt`,
   `endOffsetS = stoppedAt − son alım`, `mtimeAfterLastS = dosya mtime − son alım`.
2. **ÖNCE** (bugüne kadarki üretim): saat `mesafe oranı = kümülatif yol / toplam yol`.
3. **SONRA** (üretim kuralı): ÖLÇÜLEN x/y yoksa saat `satır sırası = i/(n−1)`.
   İz o zaman GÖRELİ yürüyüş izidir (`magneticTrack.ok` — panel onu "manyetik konum (2B)"
   diye gösterir) ya da tarama sırası ızgarasıdır; ölçülen x/y varsa mesafe oranı
   DEĞİŞMEDEN kalır. Her iki eksende
   `hata = (zaman oranı − saat oranı) × saat süresi` (`errorSec > 0` → gerçek zaman saatten ileri).
4. Noktalar üretim yolundan gelir: `.bin` → `pointsFromRecordingBase64` (kayıtlı eşleme);
   alım eşlemesi satır sırasıdır (BLE: her bildirim ayrı `append` = bir satır).
<!-- /AUTO:s1 -->

## 1) Zamanlama (tüm ölçülebilen kayıtlar)

<!-- AUTO:s2 -->
| kayıt | alım | süre (s) | kadans (Hz) | ilk alım − startedAt (s) | künye bitişi − son alım (s) | mtime − son alım (s) | bitiş kaynağı |
|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | 586 | 31.38 | 18.60 | 1.06 | — | 0.00 | arrivals |
| cihaz-ble-20261213-113046-968.bin | 3372 | 180.97 | 18.60 | 0.98 | -0.94 | 0.00 | arrivals |
| cihaz-ble-20261213-113017-489.bin | 538 | 29.36 | 18.30 | 0.55 | -0.92 | 0.00 | arrivals |
| cihaz-ble-20261213-113003-037.bin | 125 | 6.66 | 18.60 | 0.14 | -0.80 | 0.00 | arrivals |
| cihaz-ble-20261213-112934-253.bin | 540 | 28.74 | 18.80 | 0.28 | -0.02 | 0.00 | arrivals |
| cihaz-ble-20261213-112913-743.bin | 319 | 20.40 | 15.60 | 0.76 | -0.16 | 0.00 | arrivals |
| cihaz-ble-20261213-112821-968.bin | 948 | 51.66 | 18.30 | 1.03 | -0.70 | 0.00 | arrivals |
| cihaz-ble-20261213-112731-290.bin | 941 | 50.55 | 18.60 | 0.36 | -0.92 | 0.00 | arrivals |
| cihaz-ble-20261213-112521-694.bin | 2299 | 122.46 | 18.80 | 0.70 | -0.15 | 0.00 | arrivals |
| cihaz-ble-20261213-112219-043.bin | 3429 | 182.57 | 18.80 | 0.06 | -0.63 | 0.00 | arrivals |
| cihaz-ble-20261213-112218-569.bin | 9 | 0.39 | 20.50 | 0.61 | 0.00 | 0.00 | arrivals |
| cihaz-ble-20261213-112156-093.bin | 86 | 4.50 | 18.90 | 0.21 | -0.71 | 0.00 | arrivals |
| cihaz-ble-20261213-112104-584.bin | 972 | 51.42 | 18.90 | 0.61 | -0.03 | 0.00 | arrivals |
| cihaz-ble-20261213-112042-399.bin | 422 | 22.14 | 19.00 | 0.41 | -0.55 | 0.00 | arrivals |
| cihaz-ble-20261213-111544-123.bin | 5581 | 298.21 | 18.70 | 0.14 | -0.35 | 0.00 | arrivals |
| cihaz-ble-20261213-111157-503.bin | 4256 | 226.46 | 18.80 | 0.56 | -0.03 | 0.00 | arrivals |
| cihaz-ble-20261213-015654-285.bin | 2373 | 132.12 | 18.00 | 0.30 | — | 0.00 | arrivals |
| cihaz-ble-20261213-015354-041.bin | 3356 | 180.17 | 18.60 | 0.07 | -0.24 | 0.00 | arrivals |
| cihaz-ble-20261213-015328-759.bin | 477 | 25.15 | 18.90 | 0.85 | -0.01 | 0.00 | arrivals |
| cihaz-ble-20261213-015303-244.bin | 472 | 25.44 | 18.50 | 0.29 | -0.73 | 0.00 | arrivals |
| cihaz-ble-20261213-015239-926.bin | 430 | 23.27 | 18.40 | 0.96 | -0.23 | 0.00 | arrivals |
| cihaz-ble-20261212-232535-262.bin | 4356 | 235.87 | 18.50 | 0.31 | — | 0.00 | arrivals |
| cihaz-ble-20261212-232513-791.bin | 394 | 21.36 | 18.40 | 0.89 | -0.25 | 0.00 | arrivals |
| cihaz-ble-20261212-232452-501.bin | 378 | 21.24 | 17.70 | 0.53 | -0.77 | 0.00 | arrivals |
| cihaz-ble-20261212-232428-236.bin | 337 | 24.00 | 14.00 | 0.29 | -0.29 | 0.00 | arrivals |
| cihaz-ble-20261212-232345-484.bin | 729 | 42.72 | 17.00 | 0.51 | -0.23 | 0.00 | arrivals |
| cihaz-ble-20261212-232320-777.bin | 447 | 24.60 | 18.10 | 0.85 | -0.45 | 0.00 | arrivals |
| cihaz-ble-20261212-232248-775.bin | 606 | 31.92 | 19.00 | 0.81 | -0.73 | 0.00 | arrivals |
| cihaz-ble-20261212-232224-517.bin | 461 | 24.23 | 19.00 | 0.52 | -0.75 | 0.00 | arrivals |
| cihaz-ble-20261212-195240-949.bin | 259 | 13.92 | 18.50 | 0.97 | — | 0.00 | arrivals |
| cihaz-ble-20261212-194957-665.bin | 3055 | 163.15 | 18.70 | 0.70 | -0.85 | 0.00 | arrivals |
| cihaz-ble-20261212-194843-240.bin | 1383 | 74.34 | 18.60 | 0.24 | -0.58 | 0.00 | arrivals |
| cihaz-ble-20261212-194821-212.bin | 413 | 21.96 | 18.80 | 0.22 | -0.18 | 0.00 | arrivals |
| cihaz-ble-20261212-194728-374.bin | 989 | 52.68 | 18.80 | 0.42 | -0.10 | 0.00 | arrivals |
| cihaz-ble-20261212-194658-600.bin | 565 | 29.76 | 19.00 | 0.60 | -0.36 | 0.00 | arrivals |
| cihaz-ble-20261212-194635-121.bin | 438 | 23.40 | 18.70 | 0.14 | -0.54 | 0.00 | arrivals |
| cihaz-ble-20261212-194602-903.bin | 604 | 32.15 | 18.80 | 0.93 | -0.08 | 0.00 | arrivals |
| cihaz-ble-20261212-194530-694.bin | 412 | 21.60 | 19.00 | 0.77 | -0.38 | 0.00 | arrivals |
| cihaz-ble-20261212-194504-369.bin | 494 | 26.22 | 18.80 | 0.43 | -0.65 | 0.00 | arrivals |
| cihaz-ble-20261212-194439-926.bin | 457 | 24.36 | 18.70 | 0.95 | -0.31 | 0.00 | arrivals |
| cihaz-ble-20261212-194416-525.bin | 434 | 23.34 | 18.60 | 0.55 | -0.89 | 0.00 | arrivals |
| cihaz-ble-20261212-194354-385.bin | 414 | 22.07 | 18.70 | 0.43 | -0.49 | 0.00 | arrivals |
| cihaz-ble-20261212-193903-975.bin | 5116 | 276.91 | 18.50 | 1.03 | -0.94 | 0.00 | arrivals |
| cihaz-ble-20261212-193857-355.bin | 116 | 6.57 | 17.50 | 0.40 | -0.97 | 0.00 | arrivals |
| cihaz-ble-20261212-193751-466.bin | 1095 | 58.44 | 18.70 | 0.52 | 0.04 | 0.00 | arrivals |
| cihaz-ble-20261212-193730-599.bin | 306 | 20.82 | 14.60 | 0.64 | -0.46 | 0.00 | arrivals |
| cihaz-ble-20261212-193645-700.bin | 472 | 44.52 | 10.60 | 0.88 | -0.40 | 0.00 | arrivals |
| cihaz-ble-20261212-193554-589.bin | 693 | 50.76 | 13.60 | 0.64 | -0.40 | 0.00 | arrivals |
| cihaz-ble-20261212-193527-587.bin | 416 | 26.94 | 15.40 | 0.64 | -0.58 | 0.00 | arrivals |
| cihaz-ble-20261212-193507-161.bin | 370 | 20.39 | 18.10 | 0.19 | -0.57 | 0.00 | arrivals |
| cihaz-ble-20261212-193433-118.bin | 238 | 16.98 | 14.00 | 0.14 | -0.12 | 0.00 | arrivals |
| cihaz-ble-20261212-193343-226.bin | 899 | 49.80 | 18.00 | 0.28 | -0.08 | 0.00 | arrivals |
| cihaz-ble-20261212-193304-521.bin | 587 | 38.69 | 15.10 | 0.54 | -0.22 | 0.00 | arrivals |
| cihaz-ble-20261212-171929-093.bin | 1397 | 74.53 | 18.70 | 0.14 | — | 0.00 | arrivals |
| cihaz-ble-20261212-171229-433.bin | 7770 | 419.61 | 18.50 | 0.47 | -0.08 | 0.00 | arrivals |
| cihaz-ble-20261212-045810-249.bin | 866 | 46.44 | 18.60 | 0.29 | -0.73 | 0.00 | arrivals |
| cihaz-ble-20261212-045509-462.bin | 3339 | 180.66 | 18.50 | 0.50 | -0.17 | 0.00 | arrivals |
| cihaz-ble-20261212-045438-451.bin | 577 | 30.96 | 18.60 | 0.48 | -0.44 | 0.00 | arrivals |
| cihaz-ble-20261212-045417-130.bin | 408 | 21.29 | 19.10 | 0.13 | -0.42 | 0.00 | arrivals |
| cihaz-ble-20261212-045406-728.bin | 200 | 10.25 | 19.40 | 0.76 | 0.00 | 0.00 | arrivals |
| cihaz-ble-20261212-045144-975.bin | 170 | 10.08 | 16.80 | 1.08 | -0.16 | 0.00 | arrivals |
| cihaz-ble-20261212-045124-965.bin | 280 | 19.98 | 14.00 | 0.98 | -0.96 | 0.00 | arrivals |
| cihaz-ble-20261212-045104-475.bin | 300 | 20.40 | 14.70 | 0.52 | -0.92 | 0.00 | arrivals |
| cihaz-ble-20261212-045041-715.bin | 319 | 22.74 | 14.00 | 0.72 | -0.46 | 0.00 | arrivals |
| cihaz-ble-20261212-045019-969.bin | 285 | 21.66 | 13.10 | 1.00 | -0.66 | 0.00 | arrivals |
| cihaz-ble-20261212-044942-755.bin | 517 | 37.14 | 13.90 | 0.80 | -0.94 | 0.00 | arrivals |
| cihaz-ble-20261211-183234-305.bin | 337 | 18.06 | 18.60 | 0.31 | — | 0.00 | arrivals |
| cihaz-ble-20261211-183212-293.bin | 403 | 21.95 | 18.30 | 0.29 | -0.25 | 0.00 | arrivals |
| cihaz-ble-20261211-183152-035.bin | 339 | 20.16 | 16.80 | 0.07 | -0.23 | 0.00 | arrivals |
| cihaz-ble-20261211-183100-522.bin | 953 | 51.48 | 18.50 | 0.53 | -0.01 | 0.00 | arrivals |
| cihaz-ble-20261211-183036-758.bin | 440 | 23.70 | 18.50 | 0.77 | -0.47 | 0.00 | arrivals |
| cihaz-ble-20261211-183006-267.bin | 568 | 30.42 | 18.60 | 0.29 | -0.71 | 0.00 | arrivals |
| cihaz-ble-20261211-182920-822.bin | 840 | 45.30 | 18.50 | 0.86 | -0.17 | 0.00 | arrivals |
| cihaz-ble-20261211-180720-877.bin | 24040 | 1281.69 | 18.80 | 0.88 | — | 0.00 | arrivals |
| cihaz-ble-20261211-180700-865.bin | 368 | 19.86 | 18.50 | 0.96 | -0.82 | 0.00 | arrivals |
| cihaz-ble-20261211-180628-277.bin | 500 | 32.51 | 15.40 | 0.34 | -0.84 | 0.00 | arrivals |
| cihaz-ble-20261211-172656-854.bin | 9 | 0.48 | 16.70 | 0.90 | — | 0.00 | arrivals |
| cihaz-ble-20261211-172615-201.bin | 774 | 41.61 | 18.60 | 0.23 | -0.84 | 0.00 | arrivals |
| cihaz-ble-20261211-172548-353.bin | 503 | 26.73 | 18.80 | 0.38 | -0.11 | 0.00 | arrivals |
| cihaz-ble-20261211-172526-157.bin | 423 | 21.96 | 19.20 | 0.18 | -0.14 | 0.00 | arrivals |
<!-- /AUTO:s2 -->

## 2) Sapma — ÖNCE (saat: mesafe oranı)

<!-- AUTO:s3 -->
| kayıt | iz | ölçülen x/y | göreli nokta | alım | eşleşme | saat süresi (s) | medyan (mesafe) | medyan (satır) | p95 (mesafe) | maks (mesafe) |
|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | tarama sırası | 0 | 586 | 586 | birebir | 32.44 | 0.05 | 0.05 | 0.14 | 0.22 |
| cihaz-ble-20261213-113046-968.bin | tarama sırası | 0 | 3372 | 3372 | birebir | 181.94 | 0.23 | 0.23 | 0.62 | 0.71 |
| cihaz-ble-20261213-113017-489.bin | tarama sırası | 0 | 538 | 538 | birebir | 29.92 | 0.12 | 0.12 | 0.33 | 0.46 |
| cihaz-ble-20261213-113003-037.bin | tarama sırası | 0 | 125 | 125 | birebir | 6.80 | 0.05 | 0.05 | 0.17 | 0.23 |
| cihaz-ble-20261213-112934-253.bin | tarama sırası | 0 | 540 | 540 | birebir | 29.02 | 0.05 | 0.05 | 0.13 | 0.21 |
| cihaz-ble-20261213-112913-743.bin | konum izi | 0 | 36 | 319 | orantılı | 21.16 | 0.48 | 0.44 | 1.06 | 1.14 |
| cihaz-ble-20261213-112821-968.bin | tarama sırası | 0 | 948 | 948 | birebir | 52.70 | 0.29 | 0.29 | 1.01 | 1.20 |
| cihaz-ble-20261213-112731-290.bin | tarama sırası | 0 | 941 | 941 | birebir | 50.92 | 0.05 | 0.05 | 0.14 | 0.21 |
| cihaz-ble-20261213-112521-694.bin | tarama sırası | 0 | 2299 | 2299 | birebir | 123.16 | 0.33 | 0.33 | 0.72 | 0.86 |
| cihaz-ble-20261213-112219-043.bin | tarama sırası | 0 | 3429 | 3429 | birebir | 182.63 | 0.18 | 0.18 | 0.64 | 0.83 |
| cihaz-ble-20261213-112218-569.bin | tarama sırası | 9 | 0 | 9 | birebir | 1.00 | 0.05 | 0.01 | 0.25 | 0.25 |
| cihaz-ble-20261213-112156-093.bin | tarama sırası | 0 | 86 | 86 | birebir | 4.71 | 0.04 | 0.04 | 0.12 | 0.13 |
| cihaz-ble-20261213-112104-584.bin | tarama sırası | 0 | 972 | 972 | birebir | 52.03 | 0.09 | 0.09 | 0.26 | 0.35 |
| cihaz-ble-20261213-112042-399.bin | tarama sırası | 0 | 422 | 422 | birebir | 22.55 | 0.06 | 0.06 | 0.16 | 0.24 |
| cihaz-ble-20261213-111544-123.bin | tarama sırası | 0 | 5581 | 5581 | birebir | 298.35 | 0.43 | 0.43 | 0.95 | 1.11 |
| cihaz-ble-20261213-111157-503.bin | tarama sırası | 0 | 4256 | 4256 | birebir | 227.03 | 0.29 | 0.29 | 0.79 | 1.00 |
| cihaz-ble-20261213-015654-285.bin | konum izi | 0 | 32 | 2373 | orantılı | 132.42 | 1.08 | 1.25 | 3.30 | 3.61 |
| cihaz-ble-20261213-015354-041.bin | tarama sırası | 0 | 3356 | 3356 | birebir | 180.24 | 0.43 | 0.43 | 0.69 | 0.81 |
| cihaz-ble-20261213-015328-759.bin | tarama sırası | 0 | 477 | 477 | birebir | 26.01 | 0.09 | 0.09 | 0.23 | 0.36 |
| cihaz-ble-20261213-015303-244.bin | tarama sırası | 0 | 472 | 472 | birebir | 25.73 | 0.06 | 0.06 | 0.16 | 0.23 |
| cihaz-ble-20261213-015239-926.bin | tarama sırası | 0 | 430 | 430 | birebir | 24.23 | 0.07 | 0.07 | 0.21 | 0.24 |
| cihaz-ble-20261212-232535-262.bin | tarama sırası | 0 | 4356 | 4356 | birebir | 236.18 | 0.16 | 0.16 | 0.58 | 0.87 |
| cihaz-ble-20261212-232513-791.bin | tarama sırası | 0 | 394 | 394 | birebir | 22.25 | 0.06 | 0.06 | 0.18 | 0.31 |
| cihaz-ble-20261212-232452-501.bin | tarama sırası | 0 | 378 | 378 | birebir | 21.77 | 0.41 | 0.40 | 0.60 | 0.67 |
| cihaz-ble-20261212-232428-236.bin | konum izi | 0 | 38 | 337 | orantılı | 24.29 | 0.40 | 0.15 | 0.80 | 0.81 |
| cihaz-ble-20261212-232345-484.bin | konum izi | 0 | 27 | 729 | orantılı | 43.23 | 0.65 | 1.06 | 1.58 | 1.73 |
| cihaz-ble-20261212-232320-777.bin | tarama sırası | 0 | 447 | 447 | birebir | 25.45 | 0.07 | 0.07 | 0.17 | 0.22 |
| cihaz-ble-20261212-232248-775.bin | tarama sırası | 0 | 606 | 606 | birebir | 32.73 | 0.07 | 0.07 | 0.18 | 0.27 |
| cihaz-ble-20261212-232224-517.bin | tarama sırası | 0 | 461 | 461 | birebir | 24.75 | 0.13 | 0.14 | 0.27 | 0.34 |
| cihaz-ble-20261212-195240-949.bin | tarama sırası | 0 | 259 | 259 | birebir | 14.89 | 0.20 | 0.20 | 0.31 | 0.35 |
| cihaz-ble-20261212-194957-665.bin | tarama sırası | 0 | 3055 | 3055 | birebir | 163.85 | 0.18 | 0.18 | 0.58 | 0.70 |
| cihaz-ble-20261212-194843-240.bin | tarama sırası | 0 | 1383 | 1383 | birebir | 74.58 | 0.06 | 0.06 | 0.17 | 0.27 |
| cihaz-ble-20261212-194821-212.bin | tarama sırası | 0 | 413 | 413 | birebir | 22.18 | 0.13 | 0.13 | 0.24 | 0.29 |
| cihaz-ble-20261212-194728-374.bin | tarama sırası | 0 | 989 | 989 | birebir | 53.10 | 0.23 | 0.23 | 0.41 | 0.48 |
| cihaz-ble-20261212-194658-600.bin | tarama sırası | 0 | 565 | 565 | birebir | 30.36 | 0.07 | 0.07 | 0.21 | 0.26 |
| cihaz-ble-20261212-194635-121.bin | tarama sırası | 0 | 438 | 438 | birebir | 23.54 | 0.07 | 0.07 | 0.19 | 0.25 |
| cihaz-ble-20261212-194602-903.bin | tarama sırası | 0 | 604 | 604 | birebir | 33.08 | 0.13 | 0.13 | 0.26 | 0.34 |
| cihaz-ble-20261212-194530-694.bin | tarama sırası | 0 | 412 | 412 | birebir | 22.38 | 0.15 | 0.15 | 0.30 | 0.40 |
| cihaz-ble-20261212-194504-369.bin | tarama sırası | 0 | 494 | 494 | birebir | 26.65 | 0.04 | 0.04 | 0.10 | 0.13 |
| cihaz-ble-20261212-194439-926.bin | tarama sırası | 0 | 457 | 457 | birebir | 25.31 | 0.05 | 0.05 | 0.13 | 0.19 |
| cihaz-ble-20261212-194416-525.bin | tarama sırası | 0 | 434 | 434 | birebir | 23.89 | 0.04 | 0.04 | 0.12 | 0.16 |
| cihaz-ble-20261212-194354-385.bin | tarama sırası | 0 | 414 | 414 | birebir | 22.49 | 0.05 | 0.05 | 0.12 | 0.17 |
| cihaz-ble-20261212-193903-975.bin | tarama sırası | 0 | 5116 | 5116 | birebir | 277.94 | 0.12 | 0.12 | 0.35 | 0.48 |
| cihaz-ble-20261212-193857-355.bin | tarama sırası | 0 | 116 | 116 | birebir | 6.97 | 0.07 | 0.07 | 0.22 | 0.32 |
| cihaz-ble-20261212-193751-466.bin | tarama sırası | 0 | 1095 | 1095 | birebir | 58.96 | 0.24 | 0.24 | 0.47 | 0.57 |
| cihaz-ble-20261212-193730-599.bin | konum izi | 0 | 71 | 306 | orantılı | 21.46 | 0.47 | 0.86 | 1.11 | 1.34 |
| cihaz-ble-20261212-193645-700.bin | konum izi | 0 | 68 | 472 | orantılı | 45.40 | 3.51 | 2.70 | 7.11 | 7.52 |
| cihaz-ble-20261212-193554-589.bin | konum izi | 0 | 103 | 693 | orantılı | 51.40 | 4.81 | 3.46 | 5.49 | 5.58 |
| cihaz-ble-20261212-193527-587.bin | tarama sırası | 0 | 416 | 416 | birebir | 27.58 | 0.49 | 0.49 | 0.72 | 0.80 |
| cihaz-ble-20261212-193507-161.bin | tarama sırası | 0 | 370 | 370 | birebir | 20.57 | 0.15 | 0.15 | 0.37 | 0.46 |
| cihaz-ble-20261212-193433-118.bin | konum izi | 0 | 46 | 238 | orantılı | 17.12 | 0.82 | 0.29 | 1.69 | 1.86 |
| cihaz-ble-20261212-193343-226.bin | tarama sırası | 0 | 899 | 899 | birebir | 50.08 | 1.10 | 1.10 | 1.76 | 1.87 |
| cihaz-ble-20261212-193304-521.bin | tarama sırası | 0 | 587 | 587 | birebir | 39.22 | 0.35 | 0.35 | 0.68 | 0.85 |
| cihaz-ble-20261212-171929-093.bin | tarama sırası | 0 | 1397 | 1397 | birebir | 74.66 | 0.21 | 0.21 | 0.49 | 0.59 |
| cihaz-ble-20261212-171229-433.bin | tarama sırası | 0 | 7770 | 7770 | birebir | 420.08 | 2.09 | 2.09 | 4.09 | 4.33 |
| cihaz-ble-20261212-045810-249.bin | tarama sırası | 0 | 866 | 866 | birebir | 46.73 | 0.24 | 0.24 | 0.43 | 0.57 |
| cihaz-ble-20261212-045509-462.bin | tarama sırası | 0 | 3339 | 3339 | birebir | 181.17 | 0.25 | 0.25 | 0.76 | 0.93 |
| cihaz-ble-20261212-045438-451.bin | tarama sırası | 0 | 577 | 577 | birebir | 31.44 | 0.14 | 0.14 | 0.33 | 0.40 |
| cihaz-ble-20261212-045417-130.bin | tarama sırası | 0 | 408 | 408 | birebir | 21.42 | 0.05 | 0.05 | 0.14 | 0.20 |
| cihaz-ble-20261212-045406-728.bin | tarama sırası | 0 | 200 | 200 | birebir | 11.00 | 0.03 | 0.03 | 0.10 | 0.17 |
| cihaz-ble-20261212-045144-975.bin | tarama sırası | 0 | 170 | 170 | birebir | 11.16 | 0.32 | 0.31 | 0.63 | 0.70 |
| cihaz-ble-20261212-045124-965.bin | konum izi | 0 | 31 | 280 | orantılı | 20.96 | 0.37 | 0.24 | 1.83 | 1.91 |
| cihaz-ble-20261212-045104-475.bin | tarama sırası | 0 | 300 | 300 | birebir | 20.92 | 0.15 | 0.15 | 0.40 | 0.56 |
| cihaz-ble-20261212-045041-715.bin | tarama sırası | 0 | 319 | 319 | birebir | 23.46 | 0.22 | 0.22 | 0.58 | 0.65 |
| cihaz-ble-20261212-045019-969.bin | konum izi | 0 | 33 | 285 | orantılı | 22.66 | 0.71 | 0.20 | 1.27 | 1.35 |
| cihaz-ble-20261212-044942-755.bin | tarama sırası | 0 | 517 | 517 | birebir | 37.94 | 0.41 | 0.41 | 1.21 | 1.37 |
| cihaz-ble-20261211-183234-305.bin | tarama sırası | 0 | 337 | 337 | birebir | 18.37 | 0.33 | 0.33 | 0.50 | 0.55 |
| cihaz-ble-20261211-183212-293.bin | tarama sırası | 0 | 403 | 403 | birebir | 22.25 | 0.34 | 0.33 | 0.57 | 0.65 |
| cihaz-ble-20261211-183152-035.bin | konum izi | 0 | 48 | 339 | orantılı | 20.23 | 0.18 | 0.21 | 0.65 | 0.76 |
| cihaz-ble-20261211-183100-522.bin | tarama sırası | 0 | 953 | 953 | birebir | 52.01 | 0.09 | 0.09 | 0.22 | 0.30 |
| cihaz-ble-20261211-183036-758.bin | tarama sırası | 0 | 440 | 440 | birebir | 24.47 | 0.07 | 0.07 | 0.17 | 0.22 |
| cihaz-ble-20261211-183006-267.bin | tarama sırası | 0 | 568 | 568 | birebir | 30.71 | 0.05 | 0.05 | 0.15 | 0.21 |
| cihaz-ble-20261211-182920-822.bin | tarama sırası | 0 | 840 | 840 | birebir | 46.17 | 0.10 | 0.10 | 0.27 | 0.36 |
| cihaz-ble-20261211-180720-877.bin | tarama sırası | 0 | 9216 | 24040 | orantılı | 1282.58 | 0.48 | 0.48 | 1.72 | 2.01 |
| cihaz-ble-20261211-180700-865.bin | tarama sırası | 0 | 368 | 368 | birebir | 20.82 | 0.05 | 0.05 | 0.15 | 0.20 |
| cihaz-ble-20261211-180628-277.bin | tarama sırası | 0 | 500 | 500 | birebir | 32.84 | 1.28 | 1.28 | 2.82 | 3.13 |
| cihaz-ble-20261211-172656-854.bin | tarama sırası | 9 | 0 | 9 | birebir | 1.38 | 0.04 | 0.00 | 0.14 | 0.14 |
| cihaz-ble-20261211-172615-201.bin | tarama sırası | 0 | 774 | 774 | birebir | 41.84 | 0.06 | 0.06 | 0.16 | 0.26 |
| cihaz-ble-20261211-172548-353.bin | tarama sırası | 0 | 503 | 503 | birebir | 27.11 | 0.18 | 0.18 | 0.36 | 0.42 |
| cihaz-ble-20261211-172526-157.bin | tarama sırası | 0 | 423 | 423 | birebir | 22.14 | 0.06 | 0.06 | 0.14 | 0.20 |
<!-- /AUTO:s3 -->

## 3) Sapma — SONRA (konum izi yoksa satır sırası)

<!-- AUTO:s4 -->
| kayıt | iz | model | alım | medyan | p95 | maks | Δ medyan (s) |
|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | tarama sırası | satır | 586 | 0.05 | 0.14 | 0.22 | 0.00 |
| cihaz-ble-20261213-113046-968.bin | tarama sırası | satır | 3372 | 0.23 | 0.62 | 0.71 | 0.00 |
| cihaz-ble-20261213-113017-489.bin | tarama sırası | satır | 538 | 0.12 | 0.33 | 0.46 | 0.00 |
| cihaz-ble-20261213-113003-037.bin | tarama sırası | satır | 125 | 0.05 | 0.17 | 0.23 | 0.00 |
| cihaz-ble-20261213-112934-253.bin | tarama sırası | satır | 540 | 0.05 | 0.13 | 0.21 | 0.00 |
| cihaz-ble-20261213-112913-743.bin | konum izi | satır | 319 | 0.44 | 0.93 | 1.04 | -0.04 |
| cihaz-ble-20261213-112821-968.bin | tarama sırası | satır | 948 | 0.29 | 1.01 | 1.20 | 0.00 |
| cihaz-ble-20261213-112731-290.bin | tarama sırası | satır | 941 | 0.05 | 0.14 | 0.21 | 0.00 |
| cihaz-ble-20261213-112521-694.bin | tarama sırası | satır | 2299 | 0.33 | 0.72 | 0.86 | 0.00 |
| cihaz-ble-20261213-112219-043.bin | tarama sırası | satır | 3429 | 0.18 | 0.64 | 0.83 | 0.00 |
| cihaz-ble-20261213-112218-569.bin | tarama sırası | mesafe | 9 | 0.05 | 0.25 | 0.25 | 0.00 |
| cihaz-ble-20261213-112156-093.bin | tarama sırası | satır | 86 | 0.04 | 0.11 | 0.14 | 0.00 |
| cihaz-ble-20261213-112104-584.bin | tarama sırası | satır | 972 | 0.09 | 0.26 | 0.35 | 0.00 |
| cihaz-ble-20261213-112042-399.bin | tarama sırası | satır | 422 | 0.06 | 0.16 | 0.24 | 0.00 |
| cihaz-ble-20261213-111544-123.bin | tarama sırası | satır | 5581 | 0.43 | 0.95 | 1.11 | 0.00 |
| cihaz-ble-20261213-111157-503.bin | tarama sırası | satır | 4256 | 0.29 | 0.79 | 1.00 | 0.00 |
| cihaz-ble-20261213-015654-285.bin | konum izi | satır | 2373 | 1.25 | 2.87 | 2.93 | 0.17 |
| cihaz-ble-20261213-015354-041.bin | tarama sırası | satır | 3356 | 0.43 | 0.69 | 0.81 | 0.00 |
| cihaz-ble-20261213-015328-759.bin | tarama sırası | satır | 477 | 0.09 | 0.23 | 0.36 | 0.00 |
| cihaz-ble-20261213-015303-244.bin | tarama sırası | satır | 472 | 0.06 | 0.16 | 0.23 | 0.00 |
| cihaz-ble-20261213-015239-926.bin | tarama sırası | satır | 430 | 0.07 | 0.21 | 0.24 | 0.00 |
| cihaz-ble-20261212-232535-262.bin | tarama sırası | satır | 4356 | 0.16 | 0.58 | 0.87 | 0.00 |
| cihaz-ble-20261212-232513-791.bin | tarama sırası | satır | 394 | 0.06 | 0.18 | 0.31 | 0.00 |
| cihaz-ble-20261212-232452-501.bin | tarama sırası | satır | 378 | 0.40 | 0.60 | 0.67 | -0.01 |
| cihaz-ble-20261212-232428-236.bin | konum izi | satır | 337 | 0.15 | 0.45 | 0.51 | -0.25 |
| cihaz-ble-20261212-232345-484.bin | konum izi | satır | 729 | 1.06 | 1.96 | 2.06 | 0.41 |
| cihaz-ble-20261212-232320-777.bin | tarama sırası | satır | 447 | 0.07 | 0.16 | 0.22 | 0.00 |
| cihaz-ble-20261212-232248-775.bin | tarama sırası | satır | 606 | 0.07 | 0.18 | 0.27 | 0.00 |
| cihaz-ble-20261212-232224-517.bin | tarama sırası | satır | 461 | 0.14 | 0.27 | 0.35 | 0.01 |
| cihaz-ble-20261212-195240-949.bin | tarama sırası | satır | 259 | 0.20 | 0.31 | 0.36 | 0.00 |
| cihaz-ble-20261212-194957-665.bin | tarama sırası | satır | 3055 | 0.18 | 0.58 | 0.70 | 0.00 |
| cihaz-ble-20261212-194843-240.bin | tarama sırası | satır | 1383 | 0.06 | 0.17 | 0.27 | 0.00 |
| cihaz-ble-20261212-194821-212.bin | tarama sırası | satır | 413 | 0.13 | 0.24 | 0.29 | 0.00 |
| cihaz-ble-20261212-194728-374.bin | tarama sırası | satır | 989 | 0.23 | 0.41 | 0.48 | 0.00 |
| cihaz-ble-20261212-194658-600.bin | tarama sırası | satır | 565 | 0.07 | 0.21 | 0.26 | 0.00 |
| cihaz-ble-20261212-194635-121.bin | tarama sırası | satır | 438 | 0.07 | 0.19 | 0.25 | 0.00 |
| cihaz-ble-20261212-194602-903.bin | tarama sırası | satır | 604 | 0.13 | 0.26 | 0.34 | 0.00 |
| cihaz-ble-20261212-194530-694.bin | tarama sırası | satır | 412 | 0.15 | 0.31 | 0.40 | 0.00 |
| cihaz-ble-20261212-194504-369.bin | tarama sırası | satır | 494 | 0.04 | 0.10 | 0.13 | 0.00 |
| cihaz-ble-20261212-194439-926.bin | tarama sırası | satır | 457 | 0.05 | 0.13 | 0.19 | 0.00 |
| cihaz-ble-20261212-194416-525.bin | tarama sırası | satır | 434 | 0.04 | 0.12 | 0.16 | 0.00 |
| cihaz-ble-20261212-194354-385.bin | tarama sırası | satır | 414 | 0.05 | 0.12 | 0.17 | 0.00 |
| cihaz-ble-20261212-193903-975.bin | tarama sırası | satır | 5116 | 0.12 | 0.35 | 0.48 | 0.00 |
| cihaz-ble-20261212-193857-355.bin | tarama sırası | satır | 116 | 0.07 | 0.22 | 0.32 | 0.00 |
| cihaz-ble-20261212-193751-466.bin | tarama sırası | satır | 1095 | 0.24 | 0.47 | 0.57 | 0.00 |
| cihaz-ble-20261212-193730-599.bin | konum izi | satır | 306 | 0.86 | 1.49 | 1.55 | 0.39 |
| cihaz-ble-20261212-193645-700.bin | konum izi | satır | 472 | 2.70 | 5.39 | 5.59 | -0.81 |
| cihaz-ble-20261212-193554-589.bin | konum izi | satır | 693 | 3.46 | 5.08 | 5.26 | -1.35 |
| cihaz-ble-20261212-193527-587.bin | tarama sırası | satır | 416 | 0.49 | 0.72 | 0.80 | 0.00 |
| cihaz-ble-20261212-193507-161.bin | tarama sırası | satır | 370 | 0.15 | 0.37 | 0.46 | 0.00 |
| cihaz-ble-20261212-193433-118.bin | konum izi | satır | 238 | 0.29 | 0.56 | 0.64 | -0.53 |
| cihaz-ble-20261212-193343-226.bin | tarama sırası | satır | 899 | 1.10 | 1.76 | 1.87 | 0.00 |
| cihaz-ble-20261212-193304-521.bin | tarama sırası | satır | 587 | 0.35 | 0.68 | 0.85 | 0.00 |
| cihaz-ble-20261212-171929-093.bin | tarama sırası | satır | 1397 | 0.21 | 0.49 | 0.59 | 0.00 |
| cihaz-ble-20261212-171229-433.bin | tarama sırası | satır | 7770 | 2.09 | 4.09 | 4.33 | 0.00 |
| cihaz-ble-20261212-045810-249.bin | tarama sırası | satır | 866 | 0.24 | 0.43 | 0.57 | 0.00 |
| cihaz-ble-20261212-045509-462.bin | tarama sırası | satır | 3339 | 0.25 | 0.76 | 0.93 | 0.00 |
| cihaz-ble-20261212-045438-451.bin | tarama sırası | satır | 577 | 0.14 | 0.33 | 0.40 | 0.00 |
| cihaz-ble-20261212-045417-130.bin | tarama sırası | satır | 408 | 0.05 | 0.14 | 0.20 | 0.00 |
| cihaz-ble-20261212-045406-728.bin | tarama sırası | satır | 200 | 0.03 | 0.10 | 0.17 | 0.00 |
| cihaz-ble-20261212-045144-975.bin | tarama sırası | satır | 170 | 0.31 | 0.63 | 0.69 | -0.01 |
| cihaz-ble-20261212-045124-965.bin | konum izi | satır | 280 | 0.24 | 0.60 | 0.64 | -0.13 |
| cihaz-ble-20261212-045104-475.bin | tarama sırası | satır | 300 | 0.15 | 0.40 | 0.56 | 0.00 |
| cihaz-ble-20261212-045041-715.bin | tarama sırası | satır | 319 | 0.22 | 0.58 | 0.65 | 0.00 |
| cihaz-ble-20261212-045019-969.bin | konum izi | satır | 285 | 0.20 | 0.47 | 0.50 | -0.51 |
| cihaz-ble-20261212-044942-755.bin | tarama sırası | satır | 517 | 0.41 | 1.21 | 1.37 | 0.00 |
| cihaz-ble-20261211-183234-305.bin | tarama sırası | satır | 337 | 0.33 | 0.50 | 0.55 | 0.00 |
| cihaz-ble-20261211-183212-293.bin | tarama sırası | satır | 403 | 0.33 | 0.57 | 0.64 | -0.01 |
| cihaz-ble-20261211-183152-035.bin | konum izi | satır | 339 | 0.21 | 0.67 | 0.87 | 0.03 |
| cihaz-ble-20261211-183100-522.bin | tarama sırası | satır | 953 | 0.09 | 0.22 | 0.30 | 0.00 |
| cihaz-ble-20261211-183036-758.bin | tarama sırası | satır | 440 | 0.07 | 0.17 | 0.22 | 0.00 |
| cihaz-ble-20261211-183006-267.bin | tarama sırası | satır | 568 | 0.05 | 0.15 | 0.21 | 0.00 |
| cihaz-ble-20261211-182920-822.bin | tarama sırası | satır | 840 | 0.10 | 0.27 | 0.36 | 0.00 |
| cihaz-ble-20261211-180720-877.bin | tarama sırası | satır | 24040 | 0.48 | 1.72 | 2.01 | 0.00 |
| cihaz-ble-20261211-180700-865.bin | tarama sırası | satır | 368 | 0.05 | 0.15 | 0.20 | 0.00 |
| cihaz-ble-20261211-180628-277.bin | tarama sırası | satır | 500 | 1.28 | 2.82 | 3.13 | 0.00 |
| cihaz-ble-20261211-172656-854.bin | tarama sırası | mesafe | 9 | 0.04 | 0.14 | 0.14 | 0.00 |
| cihaz-ble-20261211-172615-201.bin | tarama sırası | satır | 774 | 0.06 | 0.16 | 0.26 | 0.00 |
| cihaz-ble-20261211-172548-353.bin | tarama sırası | satır | 503 | 0.18 | 0.36 | 0.42 | 0.00 |
| cihaz-ble-20261211-172526-157.bin | tarama sırası | satır | 423 | 0.06 | 0.14 | 0.20 | 0.00 |
<!-- /AUTO:s4 -->

## Toplam

<!-- AUTO:s5 -->
- **ÖNCE** (mesafe oranı): ölçülen **80/80** · medyan |sapma| **0.15 s** · en kötü p95 **7.11 s** · en kötü maks **7.52 s**
- **SONRA** (satır modeli 78 kayıtta): ölçülen **80/80** · medyan **0.15 s** · en kötü p95 **5.39 s** · en kötü maks **5.59 s**
- **Konum izi olan 11 kayıt**: mesafe medyan **0.65 s** · satır medyan **0.44 s** · en kötü p95 mesafe **7.11** / satır **5.39** · en kötü maks mesafe **7.52** / satır **5.59**
- **Tarama sırası 69 kayıt**: mesafe medyan **0.13 s** · satır medyan **0.13 s** · en kötü p95 mesafe **4.09** / satır **4.09** · en kötü maks mesafe **4.33** / satır **4.33**
- **Başlangıç ofseti** (ilk alım − startedAt): medyan **0.53 s**
- **mtime − son alım**: medyan **0 s**
- **Künye bitişi son alımdan >60 s sonra**: **0/80** (künye bitişi saat için kullanılmaz)
<!-- /AUTO:s5 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s6 -->
- `arrived_ms` BİLGİSAYARIN ALIM anıdır; cihazın örnekleme anı ve BLE yığınının gecikmesi/batch'lemesi veride YOK.
  Bu yüzden MUTLAK çekim anı doğrulanamaz; ölçülen şey GÖRELİ zaman ekseni ile saat ekseninin uyuşmasıdır.
- **İZ ÜÇ TÜRLÜ**: (a) ölçülen x/y (`points`), (b) göreli yürüyüş izi (`magneticTrack.ok` — adım × varsayım,
  panel "manyetik konum (2B)"), (c) tarama sırası ızgarası (hücre konum değil, sıra numarası).
  Saat yalnız (a)'da mesafe oranıyla akar; (b) ve (c)'de satır sırası.
- Tarama sırası ızgarası satırda TEKDÜZEdir: (c)'de iki eksen birebir aynı sonucu verir.
- Hiç iz yoksa saat ilerlemez ve o kayıt "ölçülemedi" satırıdır — "sapma 0" DEĞİLDİR.
- **Satır sırası zaman damgası DEĞİLDİR**: sabit kadans varsayar; alım aralıkları düzensizse artık oradan gelir.
  Nokta sayısı alım sayısına eşit değilse satır modeli de indeks ölçeklemesidir (yine de mesafe oranından bağımsızdır).
- Seri taşımada parça = okuma tamponu (birden çok satır) olabilir; o kayıtlarda eşleşme "orantılı"dır ve çözünürlük daha kabadır.
- Sapma sayısı eşik/hassasiyet DEĞİLDİR; rapor hangi eksenin hangi kayıtta ne verdiğini yazar.
<!-- /AUTO:s6 -->
