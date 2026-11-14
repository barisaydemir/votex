# CANLI "ÜZERİNE İNŞA" — gerçek saha replay ölçümü

Tarih: 2026-11-13T13:07:37.565Z · kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Dolu kayıt: **48/53** `.bin` (boş dosyalar ölçüme alınmaz).
Eşleme: `ble:PROTON` → {"value":"#10","bx":"#4","bz":"#8","x_pos":"#1","y_pos":"#2","by":"#5"} (birim cm)
Zincir: `pointsOf` → `buildDataGrid` → `analyzeLiveCells` → `buildUpProposals` → canlı `2/2` kapısı.
Replay seti: **6 kümülatif analiz öneki** + **6 tarama dilimi** (nokta sırası; BLE/zaman iddiası değil).
Öneri tespit değildir; ham/bekleyen/gösterilen sütunları yalnız hayalet öneri ölçümüdür.

## Özet

| akış | kayıt | adım | ham | bekleyen | gösterilen | süzülen | kararlı referans | yanlış gösterim | gizlenen kararlı | gösterim |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| analiz öneki | 48 | 288 | 2 | 2 | 0 | 2 | 0 | 0 | 0 | 0% |
| tarama dilimi | 48 | 281 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |

`kararlı referans` = ham önerinin bir sonraki adımda aynı kimlikle bulunması. `yanlış gösterim` = gösterilen önerinin sonraki adımda bulunmaması. `gizlenen kararlı` = sonraki adımda bulunan ham önerinin bu adımda gösterilmemesi. Son adım kalite sayaçlarına girmez.

## Kayıt başına

| kayıt | kaynak | nokta | hücre | boşluk | tam öneri | analiz ham/gösterilen | dilim ham/gösterilen | ilk gösterim (analiz) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| cihaz-ble-20261113-124815-447.bin | step-grid | 11261 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261111-105506-837.bin | step-grid | 6854 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261111-100850-279.bin | step-grid | 30736 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261111-075657-809.bin | step-grid | 3921 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261110-142613-885.bin | step-grid | 16699 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261110-125559-269.bin | step-grid | 7513 | 900 | 3 | 0 | 2 / 0 | 0 / 0 | — |
| cihaz-ble-20261110-123849-305.bin | step-grid | 4348 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261110-123700-736.bin | step-grid | 1762 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261110-110610-601.bin | step-grid | 8932 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261110-110600-137.bin | step-grid | 39 | 39 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261110-110314-045.bin | step-grid | 1330 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261109-161614-336.bin | step-grid | 6249 | 900 | 3 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261109-160906-037.bin | step-grid | 3956 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261109-155225-404.bin | step-grid | 1749 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261106-142525-104.bin | step-grid | 4491 | 900 | 2 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261106-142521-441.bin | step-grid | 68 | 68 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261106-142521-049.bin | points | 6 | 3 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261106-142518-840.bin | step-grid | 43 | 43 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261106-142516-568.bin | step-grid | 39 | 39 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261106-101406-553.bin | step-grid | 1298 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261105-151510-481.bin | step-grid | 54480 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261105-143212-892.bin | step-grid | 6237 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261105-093154-591.bin | step-grid | 24738 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261104-161306-264.bin | step-grid | 2808 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261104-145710-720.bin | step-grid | 6274 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261104-145338-560.bin | step-grid | 260 | 260 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261104-143206-999.bin | step-grid | 13128 | 900 | 1 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261104-132631-315.bin | step-grid | 4676 | 900 | 1 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261104-121454-428.bin | step-grid | 8782 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261102-142808-809.bin | step-grid | 200 | 0 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261031-125042-285.bin | step-grid | 73 | 73 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261030-082516-393.bin | step-grid | 9994 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261029-162111-136.bin | step-grid | 2595 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261029-110030-677.bin | step-grid | 355 | 355 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261029-105553-541.bin | step-grid | 1797 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261029-104841-255.bin | step-grid | 6399 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261029-103318-171.bin | step-grid | 3255 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261029-082305-975.bin | step-grid | 2217 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261027-105444-442.bin | step-grid | 2922 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261027-103132-021.bin | step-grid | 1700 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261025-123347-990.bin | step-grid | 1398 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261025-113624-846.bin | step-grid | 5289 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261025-111538-986.bin | step-grid | 1020 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261024-152847-251.bin | step-grid | 1990 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261024-152740-682.bin | step-grid | 273 | 273 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261024-152710-967.bin | step-grid | 225 | 225 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261021-150159-582.bin | step-grid | 1130 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |
| cihaz-ble-20261021-145804-380.bin | step-grid | 3280 | 900 | 0 | 0 | 0 / 0 | 0 / 0 | — |

## Ölçüm sınırları

- Replay, kayıttaki **nokta sırasına** göre kümülatif önek ve eşit dilimlerdir; gerçek zaman/BLE ritmi değildir.
- Analiz önekleri canlı panelin büyüyen nokta akışını temsil eder; ızgara/pencere yeniden çözümü `buildDataGrid({ frame: null })` ile sabitlenir.
- Kapı her kayıt için sıfırdan kurulur; kayıtlar arasında aday taşınmaz.
- "Yanlış/gizlenen" sayaçları bir sonraki adıma dayanıklılık vekilidir, saha gerçeği değildir.

## Hüküm

- Ölçülen kayıt: **48/48** · replay adımı: **569**
- Ham öneri: analiz **2** · dilim **0**
- Canlı 2/2 kapısından gösterilen: analiz **0** · dilim **0**
- Gösterilen kayıt: **0** (analiz) · dilimde **0**
- Kararlı referans: analiz **0** · dilim **0**; gizlenen kararlı: analiz **0** · dilim **0**
- Bu rapor hiçbir üretim eşiğini/politikasını değiştirmez; canlıda 2/2 kapısı aynen kalır.

