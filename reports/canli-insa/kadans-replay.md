# CANLI "ÜZERİNE İNŞA" — kadans-farkında replay

Tarih: 2026-11-13T14:50:43.011Z · kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Dolu kayıt: **48** · zaman modeli: cihaz turu **250 ms** · pencere **30 s**
Eşleme: `ble:PROTON` → {"value":"#10","bx":"#4","bz":"#8","x_pos":"#1","y_pos":"#2","by":"#5"} (birim cm)
Zincir: `stepGridPoints` (|B|) → `liveFrameFromBounds` → `planLiveGrid` → `buildDataGrid` → `analyzeLiveCells` + defter → `buildUpProposals` → kapı.
Ölçülen: analiz koşusu, ham öneri, üretim 2/2 görünümü ve 2/3 · 3/4 aday politikaları. Öneri tespit değildir.

## Özet

Ölçülen: **47/48** · ölçülemeyen: **1**.

| aralık | kayıt | analiz | ham | ham analiz | görünen | görünen analiz | ilk görünüm kaydı | 2/3 görünen | 3/4 görünen |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1000 ms | 47 | 637 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| 2500 ms | 47 | 299 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| 5000 ms | 47 | 173 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

`ham` = analiz başına bulunan öneri toplamı; `görünen` = 2/2 kapısının gösterdiği öneri toplamı. Aynı aday birden çok analizde sayılabilir.

## Kayıt başına

| kayıt | kaynak | girdi | 1 s analiz/ham/görünen | 2,5 s analiz/ham/görünen | 5 s analiz/ham/görünen |
|---|---|---:|---:|---:|---:|
| cihaz-ble-20261113-124815-447.bin | step-grid | 11261 | 13/0/0 | 5/0/0 | 3/0/0 |
| cihaz-ble-20261111-105506-837.bin | step-grid | 6854 | 14/0/0 | 7/0/0 | 4/0/0 |
| cihaz-ble-20261111-100850-279.bin | step-grid | 30736 | 8/0/0 | 4/0/0 | 2/0/0 |
| cihaz-ble-20261111-075657-809.bin | step-grid | 3921 | 13/0/0 | 7/0/0 | 4/0/0 |
| cihaz-ble-20261110-142613-885.bin | step-grid | 16699 | 11/0/0 | 5/0/0 | 3/0/0 |
| cihaz-ble-20261110-125559-269.bin | step-grid | 7513 | 16/0/0 | 6/0/0 | 4/0/0 |
| cihaz-ble-20261110-123849-305.bin | step-grid | 4348 | 18/0/0 | 8/0/0 | 5/0/0 |
| cihaz-ble-20261110-123700-736.bin | step-grid | 1762 | 18/0/0 | 9/0/0 | 5/0/0 |
| cihaz-ble-20261110-110610-601.bin | step-grid | 8932 | 15/0/0 | 6/0/0 | 3/0/0 |
| cihaz-ble-20261110-110600-137.bin | step-grid | 39 | 9/0/0 | 4/0/0 | 2/0/0 |
| cihaz-ble-20261110-110314-045.bin | step-grid | 1330 | 7/0/0 | 4/0/0 | 3/0/0 |
| cihaz-ble-20261109-161614-336.bin | step-grid | 6249 | 16/0/0 | 7/0/0 | 4/0/0 |
| cihaz-ble-20261109-160906-037.bin | step-grid | 3956 | 13/0/0 | 7/0/0 | 4/0/0 |
| cihaz-ble-20261109-155225-404.bin | step-grid | 1749 | 18/0/0 | 9/0/0 | 5/0/0 |
| cihaz-ble-20261106-142525-104.bin | step-grid | 4491 | 15/0/0 | 7/0/0 | 4/0/0 |
| cihaz-ble-20261106-142521-441.bin | step-grid | 68 | 17/0/0 | 7/0/0 | 4/0/0 |
| cihaz-ble-20261106-142521-049.bin | points | 6 | 2/0/0 | 1/0/0 | 1/0/0 |
| cihaz-ble-20261106-142518-840.bin | step-grid | 43 | 10/0/0 | 4/0/0 | 2/0/0 |
| cihaz-ble-20261106-142516-568.bin | step-grid | 39 | 9/0/0 | 4/0/0 | 2/0/0 |
| cihaz-ble-20261106-101406-553.bin | step-grid | 1298 | 13/0/0 | 6/0/0 | 4/0/0 |
| cihaz-ble-20261105-151510-481.bin | step-grid | 54480 | 6/0/0 | 3/0/0 | 2/0/0 |
| cihaz-ble-20261105-143212-892.bin | step-grid | 6237 | 16/0/0 | 7/0/0 | 4/0/0 |
| cihaz-ble-20261105-093154-591.bin | step-grid | 24738 | 8/0/0 | 4/0/0 | 2/0/0 |
| cihaz-ble-20261104-161306-264.bin | step-grid | 2808 | 18/0/0 | 9/0/0 | 4/0/0 |
| cihaz-ble-20261104-145710-720.bin | step-grid | 6274 | 16/0/0 | 7/0/0 | 4/0/0 |
| cihaz-ble-20261104-145338-560.bin | step-grid | 260 | 17/0/0 | 8/0/0 | 5/0/0 |
| cihaz-ble-20261104-143206-999.bin | step-grid | 13128 | 3/0/0 | 2/0/0 | 2/0/0 |
| cihaz-ble-20261104-132631-315.bin | step-grid | 4676 | 10/0/0 | 5/0/0 | 4/0/0 |
| cihaz-ble-20261104-121454-428.bin | step-grid | 8782 | 12/0/0 | 6/0/0 | 3/0/0 |
| cihaz-ble-20261102-142808-809.bin | — | — | — | — | — |
| cihaz-ble-20261031-125042-285.bin | step-grid | 73 | 18/0/0 | 7/0/0 | 4/0/0 |
| cihaz-ble-20261030-082516-393.bin | step-grid | 9994 | 13/0/0 | 6/0/0 | 3/0/0 |
| cihaz-ble-20261029-162111-136.bin | step-grid | 2595 | 20/0/0 | 8/0/0 | 6/0/0 |
| cihaz-ble-20261029-110030-677.bin | step-grid | 355 | 17/0/0 | 8/0/0 | 5/0/0 |
| cihaz-ble-20261029-105553-541.bin | step-grid | 1797 | 18/0/0 | 9/0/0 | 5/0/0 |
| cihaz-ble-20261029-104841-255.bin | step-grid | 6399 | 14/0/0 | 7/0/0 | 4/0/0 |
| cihaz-ble-20261029-103318-171.bin | step-grid | 3255 | 17/0/0 | 8/0/0 | 5/0/0 |
| cihaz-ble-20261029-082305-975.bin | step-grid | 2217 | 13/0/0 | 7/0/0 | 3/0/0 |
| cihaz-ble-20261027-105444-442.bin | step-grid | 2922 | 6/0/0 | 3/0/0 | 2/0/0 |
| cihaz-ble-20261027-103132-021.bin | step-grid | 1700 | 18/0/0 | 9/0/0 | 5/0/0 |
| cihaz-ble-20261025-123347-990.bin | step-grid | 1398 | 7/0/0 | 4/0/0 | 3/0/0 |
| cihaz-ble-20261025-113624-846.bin | step-grid | 5289 | 18/0/0 | 8/0/0 | 4/0/0 |
| cihaz-ble-20261025-111538-986.bin | step-grid | 1020 | 9/0/0 | 5/0/0 | 3/0/0 |
| cihaz-ble-20261024-152847-251.bin | step-grid | 1990 | 15/0/0 | 8/0/0 | 4/0/0 |
| cihaz-ble-20261024-152740-682.bin | step-grid | 273 | 17/0/0 | 8/0/0 | 5/0/0 |
| cihaz-ble-20261024-152710-967.bin | step-grid | 225 | 25/0/0 | 11/0/0 | 6/0/0 |
| cihaz-ble-20261021-150159-582.bin | step-grid | 1130 | 14/0/0 | 7/0/0 | 3/0/0 |
| cihaz-ble-20261021-145804-380.bin | step-grid | 3280 | 17/0/0 | 8/0/0 | 5/0/0 |

### Ölçülemeyen kayıtlar

- cihaz-ble-20261102-142808-809.bin: alan sütunları çözülemedi

## Analiz kapısı gerekçeleri

- **1000 ms**: run 637 · throttled 1556 · same-cells 1512
- **2500 ms**: run 299 · throttled 1982 · same-cells 1424
- **5000 ms**: run 173 · throttled 2216 · same-cells 1316

## Sınırlar

- SİMÜLASYON: kayıt 250 ms turlara eşit bölünür; gerçek BLE paket zamanlaması, gecikme ve operatör etkileşimi yoktur.
- Nokta sırası/ızgarası gerçek tarama sırasıdır; öneri tespit değildir, kararlılık kapısı yalnız geometri tekrarına bakar.
- 2/3 ve 3/4 yalnız ölçüm adaylarıdır; üretim varsayılanı 2/2'dir.

