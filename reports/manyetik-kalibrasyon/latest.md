# Manyetik kalibrasyon taraması

<!-- AUTO:s0 -->
Ölçüm: 2026-12-13 16:32:20 · üçlü **#7/#8/#9**

Kalibrasyon `ui/device/magCalibration.js` ile fit edilir (hard-iron sapma + soft-iron
ölçek); kapılar: örnek ≥ 40 · çevirme kanıtı (tarama düzleminde kapsama ≥ 240°,
boşluk ≤ 90°) · düzeltme sonrası |B| CV ≤ %12 ve en az %30 kazanç.

| kayıt | satır | düşen | CV önce | CV sonra | kapsama | düzlemdışı | sapma | hüküm |
|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261021-145804-380.bin | 3280 | 0 | %3.9 | %2.7 | 270° | 0,041 | -3, -9, 18 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261021-150159-582.bin | 1130 | 0 | %0.5 | %0.5 | 360° | 0,058 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,538 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261024-152710-967.bin | 225 | 0 | %2 | %0.9 | 360° | 0,027 | 15, -17, 20 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261024-152740-682.bin | 273 | 0 | %2.2 | %1 | 180° | 0,012 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261024-152847-251.bin | 1990 | 0 | %3.2 | %2.4 | 360° | 0,068 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %3,169 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261025-111538-986.bin | 1020 | 0 | %6.9 | %2.7 | 240° | 0,142 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261025-113624-846.bin | 5289 | 0 | %5.4 | %3.2 | 360° | 0,087 | 2, -24, 16 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261025-123347-990.bin | 1398 | 0 | %8 | %7.5 | 360° | 0,15 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %8,03 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261027-103132-021.bin | 1700 | 0 | %5.2 | %1.9 | 360° | 0,04 | -5, -35, 24 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261027-105444-442.bin | 2922 | 0 | %7.8 | %6.2 | 360° | 0,048 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %7,77 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261029-082305-975.bin | 2217 | 0 | %2.5 | %2.3 | 360° | 0,065 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %2,536 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261029-103318-171.bin | 3255 | 0 | %0.3 | %43 | 360° | 0,769 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,349 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261029-104841-255.bin | 6399 | 0 | %1.9 | %1.3 | 360° | 0,136 | 5, -13, 21 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261029-105553-541.bin | 1797 | 0 | %5.3 | %1.8 | 240° | 0,086 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261029-110030-677.bin | 355 | 0 | %1 | %0.3 | 360° | 0,006 | -2, -28, 34 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261029-162111-136.bin | 2595 | 0 | %2.8 | %2.6 | 330° | 0,078 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %2,817 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261030-082516-393.bin | 9994 | 0 | %2.1 | %1.1 | 120° | 0,009 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261031-125042-285.bin | 73 | 0 | %0.3 | %0.4 | 300° | 0,237 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,322 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261104-121454-428.bin | 8556 | 683 | %9 | %2.6 | 360° | 0,126 | 1, -30, 20 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261104-132631-315.bin | 4676 | 0 | %7.7 | %1.5 | 360° | 0,143 | -1, -30, 20 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261104-143206-999.bin | 13128 | 0 | %6.8 | %1.6 | 360° | 0,11 | -9, -44, 10 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261104-145338-560.bin | 260 | 0 | %0.4 | %41.2 | 360° | 0,462 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,373 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261104-145710-720.bin | 6274 | 0 | %4.4 | %4.4 | 240° | 0,068 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261104-161306-264.bin | 2764 | 201 | %1.2 | %0.4 | 120° | 0,003 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261105-093154-591.bin | 24738 | 0 | %2.2 | %0.9 | 270° | 0,173 | -7, -38, 2 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261105-143212-892.bin | 6237 | 0 | %2.2 | %1.3 | 360° | 0,106 | -3, -13, 21 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261105-151510-481.bin | 54480 | 0 | %1 | %0.4 | 300° | 0,001 | -8, -1, 11 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261106-101406-553.bin | 1251 | 185 | %0.3 | %0.3 | 180° | 0,021 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261106-142516-568.bin | 39 | 0 | - | - | - | - | - | kalibrasyon için örnek yetmiyor (39 < 40) — cihazı çevirerek yeniden tarayın |
| cihaz-ble-20261106-142518-840.bin | 43 | 0 | %0.4 | %35.2 | 330° | 0,433 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,354 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261106-142521-049.bin | 6 | 0 | - | - | - | - | - | kalibrasyon için örnek yetmiyor (6 < 40) — cihazı çevirerek yeniden tarayın |
| cihaz-ble-20261106-142521-441.bin | 68 | 0 | %0.4 | %40.2 | 330° | 0,417 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,394 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261106-142525-104.bin | 4491 | 0 | %0.4 | %42 | 360° | 0,655 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,355 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261109-155225-404.bin | 1749 | 0 | %4.7 | %0.4 | 180° | 0,013 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261109-160906-037.bin | 3956 | 0 | %0.3 | %41.8 | 360° | 0,761 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,325 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261109-161614-336.bin | 6249 | 0 | %0.3 | %43.5 | 360° | 0,76 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,322 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261110-110314-045.bin | 1330 | 0 | %0.4 | %42.3 | 360° | 0,516 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,375 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261110-110600-137.bin | 39 | 0 | - | - | - | - | - | kalibrasyon için örnek yetmiyor (39 < 40) — cihazı çevirerek yeniden tarayın |
| cihaz-ble-20261110-110610-601.bin | 8932 | 0 | %5.7 | %0.5 | 330° | 0,004 | -4, -35, 21 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261110-123700-736.bin | 1762 | 0 | %0.4 | %40.9 | 360° | 0,402 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,377 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261110-123849-305.bin | 4348 | 0 | %9.9 | %4.3 | 180° | 0,017 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261110-125559-269.bin | 7513 | 0 | %2.5 | %1.7 | 360° | 0,014 | 133, -30, 5 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261110-142613-885.bin | 16699 | 0 | %6.3 | %3 | 270° | 0,024 | 99, -59, 0 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261111-075657-809.bin | 3921 | 0 | %0.3 | %39.8 | 360° | 0,624 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,323 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261111-100850-279.bin | 30736 | 0 | %1.1 | %1.9 | 330° | 0,029 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %1,125 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261111-105506-837.bin | 6854 | 0 | %0.4 | %43.6 | 360° | 0,698 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,358 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261113-124815-447.bin | 11261 | 0 | %5.6 | %1.6 | 240° | 0,008 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261114-084909-800.bin | 8884 | 0 | %4.8 | %1.1 | 360° | 0,006 | 92, -32, 60 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261114-112651-450.bin | 11119 | 0 | %1.9 | %0.9 | 300° | 0,026 | 94, -49, 60 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261114-115431-241.bin | 1543 | 0 | %0.3 | %42 | 360° | 0,786 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,337 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261114-131433-550.bin | 32684 | 0 | %8.8 | %6.4 | 270° | 0,114 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %8,786 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261114-134838-469.bin | 8806 | 0 | %0.5 | %0.4 | 210° | 0,003 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261114-135806-635.bin | 1425 | 0 | %0.3 | %41.9 | 360° | 0,691 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,348 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261114-144658-577.bin | 22857 | 0 | %3.6 | %1.4 | 330° | 0,044 | 18, -32, 35 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261114-172744-210.bin | 37301 | 0 | %5.7 | %3.9 | 300° | 0,073 | 31, -35, 62 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261114-180447-437.bin | 7913 | 0 | %0.4 | %0.4 | 120° | 0,035 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261115-111415-921.bin | 2037 | 0 | %4.4 | %1.5 | 210° | 0,008 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261115-111744-238.bin | 8206 | 0 | %9 | %1.9 | 360° | 0,006 | 16, -54, 60 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261115-120500-640.bin | 45319 | 0 | %5.6 | %3.4 | 300° | 0,05 | 118, -55, 77 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261115-132143-859.bin | 16309 | 0 | %1.8 | %1.3 | 210° | 0,006 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261115-153432-317.bin | 5367 | 0 | %2.6 | %1.1 | 210° | 0,017 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261115-161539-102.bin | 13291 | 0 | %8.6 | %4.7 | 360° | 0,076 | 27, -44, 33 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261116-082324-469.bin | 4899 | 0 | %8.9 | %3.9 | 360° | 0,021 | 60, -32, 44 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261116-084559-778.bin | 3636 | 0 | %5.4 | %1.6 | 330° | 0,065 | -18, -25, 17 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261116-091254-132.bin | 5710 | 0 | %6.9 | %3.9 | 330° | 0,104 | 82, -37, 49 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261116-092041-388.bin | 53456 | 0 | %0.5 | %0.5 | 360° | 0,049 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,546 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261116-101108-466.bin | 17891 | 0 | %6.5 | %5.3 | 360° | 0,056 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %6,477 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261116-103610-051.bin | 24707 | 0 | %0.4 | %41.6 | 360° | 0,471 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,43 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261116-110704-298.bin | 7125 | 0 | %4.7 | %2.1 | 330° | 0,061 | 96, -13, 46 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261116-113127-051.bin | 9609 | 0 | %0.4 | %41.3 | 360° | 0,444 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,436 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261116-114655-179.bin | 2212 | 0 | %0.4 | %40 | 360° | 0,564 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,387 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261116-123539-081.bin | 3610 | 0 | %8.4 | %5.9 | 300° | 0,042 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %8,359 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261116-124116-034.bin | 4868 | 0 | %6 | %1.6 | 360° | 0,015 | -8, -56, 37 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261116-124903-211.bin | 6050 | 0 | %3.2 | %4.5 | 270° | 0,046 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %3,165 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261116-131058-331.bin | 12597 | 0 | %5.9 | %2.4 | 360° | 0,032 | 50, -37, 60 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261116-141913-498.bin | 1241 | 0 | %7.3 | %1.8 | 180° | 0,004 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261116-154107-007.bin | 7796 | 0 | %5.4 | %3 | 360° | 0,035 | 70, -34, 53 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261116-160256-727.bin | 259 | 0 | %0.3 | %37.5 | 360° | 0,355 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,331 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261116-160428-959.bin | 32850 | 0 | %5.3 | %1.5 | 360° | 0,031 | -2, -39, 25 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261116-164723-670.bin | 1288 | 0 | %5.1 | %1 | 210° | 0,002 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261117-094054-402.bin | 37048 | 0 | %0.4 | %35.9 | 360° | 0,544 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,418 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261117-104526-281.bin | 288 | 0 | %0.3 | %37.5 | 360° | 0,571 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,346 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261117-110904-910.bin | 11282 | 0 | %5.1 | %3 | 360° | 0,092 | 12, -28, 26 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261117-115605-250.bin | 236 | 0 | %0.4 | %42.1 | 360° | 0,519 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,388 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261117-121503-946.bin | 2278 | 0 | %8.5 | %5.2 | 270° | 0,228 | 31, -70, 37 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261117-121801-511.bin | 55040 | 0 | %6.2 | %2.6 | 360° | 0,098 | 84, -47, 59 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261117-135432-791.bin | 16679 | 0 | %2.1 | %0.7 | 360° | 0,049 | -16, -31, 18 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261117-144501-058.bin | 41588 | 153 | %7 | %3.7 | 360° | 0,056 | 94, -42, 36 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261118-160525-171.bin | 14102 | 0 | %14.8 | %2.3 | 300° | 0,003 | -3, -103, 139 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261118-162509-348.bin | 234 | 0 | %0.3 | %39.9 | 360° | 0,423 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,344 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261119-083445-120.bin | 20607 | 0 | %0.7 | %0.7 | 210° | 0,123 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261119-085901-820.bin | 4761 | 0 | %7.6 | %1.9 | 180° | 0,008 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261119-105741-986.bin | 2910 | 0 | %11.2 | %3.8 | 240° | 0,024 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261119-125036-713.bin | 2171 | 0 | %2.9 | %1 | 240° | 0,022 | -18, -25, 10 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261119-143332-727.bin | 6530 | 0 | %6.5 | %4.9 | 330° | 0,054 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %6,548 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261119-152720-786.bin | 1654 | 0 | %1.3 | %0.8 | 120° | 0,016 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261119-153149-126.bin | 1453 | 0 | %0.4 | %39.4 | 360° | 0,591 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,362 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261119-155947-619.bin | 4304 | 0 | %3.2 | %2.4 | 360° | 0,024 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %3,226 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261119-160517-752.bin | 212 | 0 | %2.3 | %1.1 | 300° | 0,055 | 12, -160, 28 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261119-161725-230.bin | 8211 | 0 | %0.4 | %39.4 | 360° | 0,316 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,443 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261119-164220-705.bin | 25395 | 0 | %12 | %8.1 | 360° | 0,091 | 46, -70, 73 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261120-081206-237.bin | 6653 | 0 | %6.2 | %2.7 | 240° | 0,065 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261120-110127-889.bin | 192 | 0 | %0.4 | %39.5 | 360° | 0,478 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,382 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261120-124721-158.bin | 6202 | 0 | %7.4 | %5.2 | 360° | 0,082 | -17, -32, 16 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261120-142017-842.bin | 8829 | 0 | %2.7 | %0.5 | 270° | 0,015 | 0, -34, 27 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261121-105051-136.bin | 27 | 788 | - | - | - | - | - | kalibrasyon için örnek yetmiyor (27 < 40) — cihazı çevirerek yeniden tarayın |
| cihaz-ble-20261121-105517-254.bin | 46 | 2558 | %5.2 | %13.2 | 360° | 0,191 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %5,213 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261121-133655-811.bin | 2681 | 0 | %0.4 | %41.9 | 360° | 0,606 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,386 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261121-140359-439.bin | 8696 | 0 | %0.4 | %40.3 | 360° | 0,532 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,411 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261122-122522-837.bin | 3748 | 0 | %8.4 | %7.6 | 180° | 0,007 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261122-132607-030.bin | 1646 | 0 | %18.5 | %13.5 | 300° | 0,012 | - | kanal kalibre edilebilir bir alan taşımıyor — |B| CV %13,528 (eşik %12) · öncesi %18,455 · kazanç %27 < %30 |
| cihaz-ble-20261122-143606-715.bin | 2995 | 0 | %49 | %4.4 | 150° | 0,005 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 210° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261122-150457-852.bin | 6573 | 0 | %1.2 | %0.6 | 360° | 0,02 | 20, -33, 69 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261122-165700-467.bin | 327 | 0 | %14.9 | %11.9 | 300° | 0,115 | - | kanal kalibre edilebilir bir alan taşımıyor — |B| CV %11,87 (eşik %12) · öncesi %14,877 · kazanç %20 < %30 |
| cihaz-ble-20261122-174346-846.bin | 3609 | 0 | %6.7 | %3.8 | 360° | 0,032 | -8, -30, 21 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261123-081253-475.bin | 2810 | 0 | %11.9 | %5.4 | 120° | 0,016 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261123-085745-945.bin | 1050 | 0 | %0.4 | %44.1 | 360° | 0,575 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,429 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261123-085851-605.bin | 643 | 0 | %0.4 | %41.4 | 360° | 0,618 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,43 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261123-085938-608.bin | 514 | 0 | %0.5 | %38.8 | 360° | 0,508 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,472 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261123-090021-248.bin | 1264 | 0 | %0.5 | %39.2 | 360° | 0,487 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,456 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261123-090136-747.bin | 674 | 0 | %0.5 | %42.6 | 360° | 0,496 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,451 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261123-092027-539.bin | 2780 | 0 | %15.6 | %18.1 | 180° | 0,036 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261123-092702-686.bin | 2802 | 0 | %4.7 | %2.5 | 270° | 0,012 | 5, -26, 0 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261123-093013-868.bin | 1432 | 0 | %0.5 | %39.8 | 360° | 0,418 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,475 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261123-093220-702.bin | 3194 | 0 | %6 | %2 | 120° | 0,002 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261123-104605-737.bin | 7987 | 0 | %5.8 | %3.6 | 360° | 0,058 | 7, -20, 15 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261123-114841-630.bin | 1582 | 0 | %10.8 | %5.4 | 300° | 0,041 | -32, -52, 9 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261123-115035-318.bin | 6177 | 0 | %5.1 | %2.6 | 330° | 0,117 | -13, -20, 25 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261123-115734-113.bin | 2450 | 0 | %8.5 | %5.4 | 360° | 0,19 | -1, -34, 23 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261124-102005-012.bin | 6263 | 0 | %11.8 | %8.1 | 360° | 0,027 | 80, -40, 40 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261124-133850-718.bin | 3647 | 0 | %0.5 | %41.1 | 360° | 0,438 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,485 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261124-134339-165.bin | 1331 | 0 | %0.5 | %42.3 | 360° | 0,33 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,526 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261124-134533-619.bin | 3019 | 0 | %20.2 | %9.6 | 240° | 0,035 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261125-150645-338.bin | 4255 | 0 | %5.9 | %0.8 | 360° | 0,015 | -6, -36, 15 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261125-151146-181.bin | 2236 | 0 | %5.1 | %0.8 | 360° | 0,03 | -7, -33, 6 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261125-151629-457.bin | 2162 | 0 | %5.5 | %0.4 | 240° | 0,001 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261125-152348-536.bin | 8657 | 0 | %6.8 | %1.5 | 360° | 0,08 | -6, -34, 7 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261126-091839-625.bin | 3054 | 0 | %4.4 | %3.1 | 360° | 0,076 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %4,368 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261126-093456-917.bin | 3089 | 0 | %5.3 | %3.2 | 360° | 0,083 | -8, -17, 14 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261127-083508-748.bin | 4587 | 0 | %9.9 | %5.7 | 360° | 0,067 | 6, -28, 27 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261127-084006-937.bin | 1865 | 0 | %1.7 | %0.4 | 120° | 0,001 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261127-084235-691.bin | 1533 | 0 | %0.3 | %41.3 | 360° | 0,38 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,336 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261127-084725-873.bin | 2303 | 0 | %7.8 | %5.6 | 180° | 0,062 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261127-085050-582.bin | 1295 | 0 | %0.5 | %40.1 | 360° | 0,377 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,487 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261127-085426-260.bin | 2078 | 0 | %0.5 | %41.4 | 360° | 0,406 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,462 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261127-085809-146.bin | 2557 | 0 | %0.5 | %40.9 | 360° | 0,307 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,535 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261127-090033-771.bin | 936 | 0 | %0.5 | %38.7 | 360° | 0,353 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,514 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261127-090200-189.bin | 1761 | 0 | %0.5 | %40.6 | 360° | 0,336 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,518 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261127-090522-464.bin | 1836 | 0 | %0.5 | %39.6 | 360° | 0,384 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,476 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261127-091601-320.bin | 1316 | 0 | %0.5 | %2.4 | 240° | 0,051 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,459 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261127-102625-056.bin | 7241 | 0 | %6.5 | %2.4 | 360° | 0,023 | -11, -30, 31 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261127-103612-715.bin | 1867 | 0 | %0.5 | %3.2 | 180° | 0,01 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261127-103759-626.bin | 1264 | 0 | %1.4 | %0.5 | 60° | 0,001 | - | çevirme kanıtı yetersiz — kapsama 60° < 240° · en büyük boşluk 300° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261127-150116-670.bin | 3532 | 0 | %7.7 | %0.5 | 240° | 0,023 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261127-150532-917.bin | 5042 | 0 | %2.1 | %0.4 | 270° | 0,054 | -4, -40, 17 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261127-151212-022.bin | 3088 | 0 | %6.6 | %0.5 | 150° | 0,017 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 210° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261127-151525-354.bin | 6548 | 0 | %5.4 | %1 | 360° | 0,026 | -4, -31, 2 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261128-120210-311.bin | 4336 | 0 | %11.2 | %8.1 | 360° | 0,079 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %11,163 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261128-120658-717.bin | 5891 | 0 | %0.4 | %0.4 | 150° | 0,011 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 210° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261128-121230-309.bin | 3875 | 0 | %13.8 | %8.2 | 180° | 0,016 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261128-121610-926.bin | 1626 | 0 | %0.3 | %42.6 | 360° | 0,624 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,334 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261128-121850-783.bin | 4856 | 0 | %0.3 | %40.3 | 360° | 0,538 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,343 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261128-122343-611.bin | 5387 | 0 | %0.3 | %41.7 | 360° | 0,648 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,345 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261128-122836-148.bin | 3284 | 0 | %6.5 | %4.1 | 360° | 0,09 | 4, -20, 19 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261128-135453-039.bin | 6439 | 0 | %0.5 | %39.5 | 360° | 0,401 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,458 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261128-154722-590.bin | 3675 | 0 | %7.2 | %3.2 | 360° | 0,127 | 8, -29, 21 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261128-155134-197.bin | 14865 | 0 | %2.8 | %1.6 | 240° | 0,043 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261130-115733-256.bin | 5823 | 0 | %10.1 | %6.7 | 360° | 0,055 | -26, -65, 56 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261130-120326-231.bin | 23251 | 0 | %0.5 | %39.7 | 360° | 0,445 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,456 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261130-124014-152.bin | 10721 | 0 | %0.5 | %41.1 | 360° | 0,413 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,478 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261130-125602-454.bin | 20950 | 0 | %0.5 | %28.7 | 240° | 0,311 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,476 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261201-124941-659.bin | 4784 | 0 | %1.1 | %1.1 | 360° | 0,006 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %1,091 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261201-130218-429.bin | 4962 | 0 | %5.1 | %3.5 | 360° | 0,068 | -12, -21, 24 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261201-130727-048.bin | 9626 | 0 | %0.6 | %0.5 | 270° | 0,019 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,554 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261201-132624-124.bin | 13890 | 0 | %6.4 | %5.8 | 360° | 0,109 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %6,373 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261201-134000-995.bin | 684 | 0 | %0.5 | %38.3 | 360° | 0,37 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,498 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261201-134112-160.bin | 17685 | 0 | %1.5 | %0.6 | 360° | 0,011 | 5, -2, 33 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261201-142724-070.bin | 11276 | 0 | %0.5 | %0.5 | 210° | 0,168 | - | çevirme kanıtı yetersiz — kapsama 210° < 240°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261201-145637-999.bin | 8829 | 0 | %1.7 | %1.2 | 360° | 0,026 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %1,678 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261202-085223-168.bin | 3210 | 0 | %6.4 | %2.6 | 270° | 0,017 | 39, -26, 38 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261202-085608-672.bin | 7521 | 0 | %2.2 | %0.8 | 120° | 0,009 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261202-090503-199.bin | 9971 | 0 | %0.7 | %0.5 | 210° | 0,019 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261202-092054-994.bin | 3216 | 0 | %11.4 | %6.2 | 360° | 0,064 | 48, -44, 46 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261202-092442-034.bin | 8725 | 0 | %7.3 | %4.5 | 360° | 0,023 | 17, -103, 111 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261202-093432-027.bin | 8337 | 0 | %0.4 | %16.6 | 180° | 0,007 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261202-130439-790.bin | 7108 | 0 | %0.4 | %40.9 | 360° | 0,353 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,403 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261202-131235-989.bin | 1983 | 0 | %0.4 | %1 | 360° | 0,283 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,412 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261202-131432-845.bin | 61827 | 0 | %0.4 | %2.7 | 210° | 0,04 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261202-142217-442.bin | 1226 | 0 | %0.3 | %3.7 | 150° | 0,011 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 210° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261202-142355-792.bin | 19961 | 57 | %4.8 | %3.6 | 360° | 0,092 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %4,845 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261202-145307-672.bin | 1596 | 0 | %9.6 | %9.9 | 330° | 0,173 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %9,601 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261202-145525-002.bin | 1421 | 0 | %12.5 | %3.2 | 150° | 0,013 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 210° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261202-145659-559.bin | 1762 | 0 | %0.4 | %45.9 | 360° | 0,739 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,355 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261202-145859-809.bin | 1251 | 0 | %0.3 | %44 | 360° | 0,755 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,347 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261202-150116-931.bin | 1565 | 0 | %0.4 | %41.9 | 360° | 0,649 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,373 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261202-150501-765.bin | 4036 | 0 | %6.6 | %5.9 | 240° | 0,041 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261202-150955-768.bin | 1092 | 0 | %3.7 | %0.4 | 120° | 0,004 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261202-151134-377.bin | 853 | 0 | %0.3 | %43.2 | 360° | 0,614 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,333 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261203-084803-877.bin | 23278 | 0 | %0.4 | %41 | 360° | 0,409 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,441 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261203-090925-808.bin | 1522 | 0 | %0.4 | %40.4 | 360° | 0,457 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,389 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261203-091215-670.bin | 5223 | 0 | %2 | %44.2 | 360° | 0,545 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %2,027 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261203-091855-434.bin | 24 | 0 | - | - | - | - | - | kalibrasyon için örnek yetmiyor (24 < 40) — cihazı çevirerek yeniden tarayın |
| cihaz-ble-20261203-092952-379.bin | 9733 | 0 | %107.1 | %4.1 | 270° | 0,039 | -7, -123, -48 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261203-095248-975.bin | 2416 | 0 | %0.4 | %41.7 | 360° | 0,515 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,39 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261203-095516-412.bin | 2365 | 0 | %0.4 | %43.9 | 360° | 0,516 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,384 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261203-095734-215.bin | 27447 | 0 | %0.5 | %41.5 | 360° | 0,343 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,496 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261203-110451-099.bin | 8789 | 0 | %0.4 | %0.6 | 180° | 0,033 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261203-115149-365.bin | 21874 | 0 | %0.4 | %43.2 | 360° | 0,525 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,409 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261203-122056-327.bin | 13259 | 0 | %0.4 | %40.9 | 360° | 0,478 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,419 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261203-125701-549.bin | 1021 | 0 | %0.4 | %42.5 | 360° | 0,548 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,374 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261203-142500-230.bin | 3463 | 0 | %5.7 | %2.3 | 150° | 0,036 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 210° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261204-141048-845.bin | 9753 | 0 | %6.3 | %1.2 | 360° | 0,032 | 0, -34, 6 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261204-142123-810.bin | 150 | 0 | %0.8 | %0.4 | 300° | 0,004 | -1, -28, 12 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261204-142200-936.bin | 1895 | 0 | %1.9 | %0.5 | 360° | 0,01 | -11, -30, 5 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261204-142411-618.bin | 931 | 0 | %0.7 | %0.3 | 360° | 0,005 | -9, -28, 4 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261204-142515-023.bin | 372 | 0 | %1.2 | %0.3 | 210° | 0,004 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261204-142559-617.bin | 4393 | 0 | %1.1 | %0.4 | 360° | 0,01 | -13, -26, 5 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261204-143049-322.bin | 3677 | 0 | %1 | %0.3 | 360° | 0,003 | -12, -27, 7 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261204-143542-263.bin | 3166 | 0 | %8.8 | %0.7 | 270° | 0,007 | -9, -40, 12 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261204-143849-812.bin | 2054 | 0 | %5.3 | %0.7 | 240° | 0,033 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261204-144136-983.bin | 2543 | 0 | %4.5 | %0.4 | 360° | 0,007 | -2, -35, 4 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261204-213010-763.bin | 3911 | 0 | %0.4 | %1 | 150° | 0,003 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261204-213419-935.bin | 2151 | 0 | %0.3 | %40.4 | 360° | 0,879 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,263 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261204-213622-445.bin | 2016 | 0 | %0.3 | %41.4 | 360° | 0,88 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,262 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261204-214119-135.bin | 2044 | 0 | %0.3 | %39 | 360° | 0,852 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,262 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261204-214343-237.bin | 5559 | 0 | %0.3 | %40.6 | 360° | 0,863 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,271 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261204-214855-929.bin | 3197 | 0 | %3.6 | %1.4 | 210° | 0,001 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261204-215158-697.bin | 6030 | 0 | %0.3 | %43.5 | 360° | 0,817 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,284 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261204-215731-579.bin | 5444 | 0 | %5.6 | %4 | 240° | 0,014 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261204-220240-347.bin | 2824 | 0 | %0.3 | %0.3 | 150° | 0,003 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 210° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261204-233234-312.bin | 5068 | 0 | %7.6 | %0.4 | 120° | 0,002 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-010759-052.bin | 1428 | 0 | %0.3 | %41.5 | 360° | 0,768 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,334 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261205-010923-824.bin | 3630 | 0 | %7.1 | %0.4 | 120° | 0,001 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-011249-363.bin | 13889 | 0 | %0.3 | %41 | 360° | 0,782 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,324 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261205-012523-130.bin | 8978 | 0 | %5.5 | %0.3 | 120° | 0 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-074338-556.bin | 464 | 0 | %0.3 | %43.7 | 360° | 0,758 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,293 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261205-074436-931.bin | 199 | 0 | %0.3 | %41.5 | 360° | 0,662 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,305 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261205-074608-450.bin | 21507 | 0 | %2.1 | %1.2 | 240° | 0,015 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-081514-546.bin | 11151 | 0 | %0.3 | %40.6 | 360° | 0,689 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,332 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261205-084015-712.bin | 2924 | 0 | %0.3 | %42.3 | 360° | 0,754 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,311 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261205-090032-912.bin | 8147 | 0 | %1 | %0.3 | 150° | 0,001 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-090815-593.bin | 12276 | 0 | %0.3 | %43 | 360° | 0,733 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,314 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261205-110752-907.bin | 16672 | 0 | %4.5 | %0.4 | 300° | 0 | -23, -18, 23 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261205-112312-600.bin | 1583 | 0 | %7.2 | %1.5 | 180° | 0,007 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-112622-735.bin | 32341 | 0 | %0.3 | %44.9 | 360° | 0,725 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,32 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261205-115533-424.bin | 23426 | 0 | %4 | %1.6 | 240° | 0,028 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-121759-070.bin | 4823 | 0 | %4.2 | %0.8 | 330° | 0,03 | -1, -31, 37 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261205-122241-112.bin | 896 | 0 | %0.5 | %0.5 | 150° | 0,006 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-122418-082.bin | 43437 | 0 | %1.8 | %0.9 | 330° | 0,011 | -29, -27, 34 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261205-142239-736.bin | 4216 | 0 | %3.3 | %1.2 | 360° | 0,014 | -1, -16, 38 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261205-142650-614.bin | 1603 | 0 | %0.7 | %1.1 | 120° | 0,001 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-142903-212.bin | 11990 | 0 | %0.5 | %0.6 | 60° | 0,094 | - | çevirme kanıtı yetersiz — kapsama 60° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-172803-429.bin | 5134 | 0 | %0.7 | %0.3 | 210° | 0,015 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-173611-980.bin | 1837 | 0 | %6.7 | %0.9 | 120° | 0,008 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-173807-096.bin | 1872 | 0 | %7 | %1 | 210° | 0,03 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-174129-322.bin | 6396 | 0 | %7.5 | %3.4 | 240° | 0,052 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-174848-911.bin | 4701 | 0 | %1 | %0.3 | 210° | 0 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-175312-506.bin | 1454 | 0 | %5.1 | %0.7 | 210° | 0,001 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-175459-648.bin | 3313 | 0 | %1.5 | %0.4 | 120° | 0,004 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-175902-529.bin | 3209 | 0 | %7.4 | %2 | 240° | 0,21 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-180301-587.bin | 3807 | 0 | %0.7 | %0.3 | 240° | 0,001 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261205-191917-771.bin | 13214 | 0 | %0.3 | %42.7 | 360° | 0,726 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,319 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261205-193239-415.bin | 17215 | 0 | %0.4 | %0.3 | 240° | 0,018 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261206-013157-643.bin | 5636 | 0 | %0.5 | %0.4 | 300° | 0,003 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,524 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261206-013712-933.bin | 2211 | 0 | %4.4 | %1.1 | 360° | 0,04 | -23, -31, 21 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261206-014259-588.bin | 529 | 0 | %0.3 | %42 | 360° | 0,788 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,317 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261206-014352-591.bin | 2373 | 0 | %3.7 | %2.7 | 360° | 0,132 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %3,709 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261206-105017-273.bin | 2015 | 0 | %9 | %3.6 | 300° | 0,023 | 0, -30, 37 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261206-105459-504.bin | 18752 | 0 | %0.5 | %0.3 | 210° | 0,039 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261206-131454-963.bin | 957 | 0 | %3 | %0.6 | 90° | 0,008 | - | çevirme kanıtı yetersiz — kapsama 90° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261206-192252-586.bin | 7088 | 0 | %0.5 | %0.3 | 240° | 0,011 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261206-192958-371.bin | 564 | 0 | %0.3 | %50.2 | 360° | 0,782 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,295 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261206-193117-640.bin | 2312 | 0 | %0.3 | %44.8 | 360° | 0,747 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,291 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261206-193329-839.bin | 6975 | 0 | %2.1 | %1.5 | 360° | 0,026 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %2,087 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261206-224947-187.bin | 5815 | 0 | %5.8 | %1.7 | 210° | 0,109 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261206-225520-299.bin | 3387 | 0 | %0.7 | %0.3 | 240° | 0,008 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261207-101333-295.bin | 3861 | 0 | %1.7 | %2.1 | 360° | 0,036 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %1,668 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261207-101704-739.bin | 11294 | 0 | %1.9 | %1 | 210° | 0,054 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261207-110808-902.bin | 6635 | 0 | %5.9 | %2.2 | 270° | 0,045 | 0, -24, 30 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261207-111425-591.bin | 1232 | 0 | %1.1 | %0.3 | 150° | 0,001 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261207-111538-157.bin | 815 | 0 | %0.3 | %45.1 | 360° | 0,69 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,331 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261207-111627-771.bin | 4309 | 0 | %8.4 | %4.1 | 360° | 0,046 | 5, -37, 38 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261207-112204-993.bin | 5272 | 0 | %13.8 | %5.8 | 360° | 0,132 | 0, -44, 22 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261207-112814-490.bin | 6603 | 0 | %11.8 | %5 | 360° | 0,028 | 13, -37, 26 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261207-113534-114.bin | 16553 | 0 | %0.4 | %0.3 | 180° | 0,037 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261207-123923-902.bin | 8514 | 0 | %0.6 | %0.4 | 330° | 0,021 | -42, -33, 2 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261207-133123-209.bin | 6945 | 0 | %0.6 | %0.4 | 270° | 0,02 | -45, -44, 11 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261208-015928-438.bin | 7823 | 0 | %0.3 | %1.6 | 210° | 0,015 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-092506-722.bin | 8763 | 0 | %2.5 | %1.5 | 150° | 0,017 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 210° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-093354-471.bin | 2683 | 0 | %3.9 | %0.6 | 210° | 0,058 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-093630-238.bin | 14115 | 0 | %6 | %0.4 | 120° | 0 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-094929-950.bin | 5700 | 0 | %0.3 | %40.2 | 360° | 0,694 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,34 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-095436-249.bin | 5250 | 0 | %4.7 | %0.7 | 120° | 0,008 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-095924-951.bin | 33409 | 0 | %1 | %48.7 | 360° | 0,066 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,979 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-162308-397.bin | 425 | 0 | %0.3 | %39.2 | 360° | 0,782 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,298 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-162332-392.bin | 384 | 0 | %0.3 | %39.8 | 360° | 0,754 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,301 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-162352-653.bin | 432 | 0 | %0.5 | %0.3 | 210° | 0,005 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-162415-921.bin | 399 | 0 | %0.3 | %38.4 | 360° | 0,716 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,302 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-162436-940.bin | 416 | 0 | %0.3 | %42.7 | 360° | 0,778 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,296 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-162458-950.bin | 2349 | 0 | %0.3 | %41.1 | 360° | 0,783 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,313 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-162702-724.bin | 387 | 0 | %0.3 | %39.2 | 360° | 0,822 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,289 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-162723-199.bin | 413 | 0 | %0.3 | %42.3 | 360° | 0,754 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,292 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-162744-945.bin | 824 | 0 | %0.3 | %42.3 | 360° | 0,752 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,305 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-162828-554.bin | 172 | 0 | %0.3 | %38.1 | 360° | 0,657 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,334 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-164423-113.bin | 40 | 0 | %0.3 | %0.5 | 300° | 0,269 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,298 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-164425-229.bin | 920 | 0 | %1.6 | %0.4 | 210° | 0,006 | - | çevirme kanıtı yetersiz — kapsama 210° < 240°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-164514-653.bin | 1121 | 0 | %6.1 | %4.1 | 360° | 0,08 | -13, -20, 25 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261208-164653-153.bin | 208 | 0 | %3.7 | %0.7 | 180° | 0,006 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-164713-910.bin | 265 | 0 | %11 | %5.8 | 270° | 0,028 | 21, -25, 21 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261208-164739-176.bin | 351 | 0 | %7 | %0.7 | 150° | 0,006 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 210° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-164759-223.bin | 752 | 0 | %0.3 | %41.4 | 360° | 0,856 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,305 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-164838-937.bin | 1115 | 0 | %0.4 | %4.5 | 150° | 0,005 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-165004-267.bin | 372 | 0 | %0.3 | %43.6 | 360° | 0,659 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,297 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-165023-884.bin | 1142 | 0 | %1.9 | %12.1 | 210° | 0,045 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-165125-890.bin | 471 | 0 | %0.3 | %43.7 | 360° | 0,743 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,305 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-165150-645.bin | 434 | 0 | %4.7 | %0.6 | 60° | 0,004 | - | çevirme kanıtı yetersiz — kapsama 60° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-165213-433.bin | 2950 | 0 | %4.5 | %4.4 | 240° | 0,091 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-165505-948.bin | 85 | 0 | %0.3 | %36 | 360° | 0,532 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,339 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-165518-638.bin | 185 | 0 | %0.3 | %38.6 | 360° | 0,613 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,304 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-165528-397.bin | 405 | 0 | %0.3 | %43.1 | 360° | 0,746 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,296 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-165549-640.bin | 1117 | 0 | %0.3 | %39.7 | 360° | 0,875 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,297 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-165741-490.bin | 656 | 0 | %0.3 | %0.4 | 180° | 0,009 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-165817-561.bin | 395 | 0 | %0.3 | %2.1 | 330° | 0,101 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,298 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-165838-313.bin | 835 | 0 | %0.4 | %1.4 | 120° | 0,004 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-165922-350.bin | 396 | 0 | %0.5 | %1.4 | 60° | 0,002 | - | çevirme kanıtı yetersiz — kapsama 60° < 240° · en büyük boşluk 300° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-165943-103.bin | 397 | 0 | %0.5 | %0.3 | 180° | 0,005 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-170004-396.bin | 386 | 0 | %0.5 | %0.6 | 240° | 0,006 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,492 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-170024-895.bin | 382 | 0 | %0.3 | %40.8 | 360° | 0,793 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,299 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-170044-885.bin | 404 | 0 | %0.3 | %38.1 | 360° | 0,907 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,288 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-170105-890.bin | 174 | 0 | %0.3 | %39.7 | 360° | 0,69 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,285 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-170122-921.bin | 258 | 0 | %0.3 | %36.2 | 360° | 0,716 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,275 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-170136-561.bin | 394 | 0 | %0.5 | %0.6 | 150° | 0,007 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-170157-569.bin | 410 | 0 | %6.9 | %0.5 | 180° | 0,017 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261208-170223-575.bin | 194 | 0 | %1.5 | %0.4 | 270° | 0,005 | -28, -17, -9 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261208-235906-857.bin | 689 | 0 | %0.3 | %39.6 | 360° | 0,769 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,304 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261208-235944-985.bin | 392 | 0 | %0.3 | %37.3 | 360° | 0,781 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,302 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-000005-689.bin | 1171 | 0 | %0.3 | %42.7 | 360° | 0,774 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,301 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-000106-975.bin | 552 | 0 | %0.3 | %41.5 | 360° | 0,746 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,318 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-000135-956.bin | 3695 | 0 | %1.6 | %0.7 | 60° | 0,028 | - | çevirme kanıtı yetersiz — kapsama 60° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-000448-572.bin | 627 | 0 | %0.3 | %41.7 | 360° | 0,759 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,299 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-000521-338.bin | 388 | 0 | %0.3 | %36.1 | 360° | 0,77 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,268 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-000541-736.bin | 656 | 0 | %3.1 | %0.6 | 60° | 0,005 | - | çevirme kanıtı yetersiz — kapsama 60° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-000616-236.bin | 1301 | 0 | %1.8 | %0.4 | 210° | 0,004 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-080837-037.bin | 1063 | 0 | %0.3 | %46.8 | 360° | 0,797 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,295 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-080935-673.bin | 397 | 0 | %0.5 | %0.7 | 60° | 0,001 | - | çevirme kanıtı yetersiz — kapsama 60° < 240° · en büyük boşluk 300° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-080956-934.bin | 396 | 0 | %0.3 | %0.7 | 120° | 0,005 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-081017-964.bin | 641 | 0 | %3.5 | %0.4 | 180° | 0,005 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-081052-946.bin | 417 | 0 | %1.5 | %1.2 | 180° | 0,04 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-081116-760.bin | 424 | 0 | %0.4 | %0.3 | 240° | 0,003 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-081140-249.bin | 407 | 0 | %0.3 | %41.9 | 360° | 0,682 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,295 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-081201-957.bin | 201 | 0 | %0.3 | %43.2 | 360° | 0,741 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,314 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-081307-390.bin | 1265 | 0 | %0.3 | %42 | 360° | 0,724 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,308 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-081415-652.bin | 511 | 0 | %0.3 | %40.7 | 360° | 0,8 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,297 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-081443-242.bin | 379 | 0 | %0.3 | %41.6 | 330° | 0,669 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,299 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-081503-526.bin | 329 | 0 | %8.4 | %0.6 | 360° | 0,015 | -8, -34, 30 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261209-081524-532.bin | 351 | 0 | %8.4 | %2.9 | 270° | 0,031 | -28, -37, 12 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261209-081547-023.bin | 366 | 0 | %4.8 | %0.4 | 240° | 0,004 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-081607-870.bin | 5432 | 0 | %1.4 | %0.7 | 90° | 0,042 | - | çevirme kanıtı yetersiz — kapsama 90° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-082100-070.bin | 382 | 0 | %0.3 | %38.9 | 360° | 0,617 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,307 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-082120-685.bin | 589 | 0 | %3.3 | %0.6 | 60° | 0,005 | - | çevirme kanıtı yetersiz — kapsama 60° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-082152-571.bin | 413 | 0 | %0.3 | %40.7 | 360° | 0,848 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,292 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-082214-865.bin | 436 | 0 | %4.7 | %0.6 | 60° | 0,004 | - | çevirme kanıtı yetersiz — kapsama 60° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-082238-650.bin | 408 | 0 | %0.3 | %40.6 | 330° | 0,694 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,315 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-082259-949.bin | 400 | 0 | %0.3 | %38.3 | 330° | 0,827 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,303 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-082321-200.bin | 448 | 0 | %0.3 | %39.9 | 360° | 0,727 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,328 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-082345-222.bin | 447 | 0 | %0.3 | %40.4 | 360° | 0,712 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,318 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-082409-196.bin | 3521 | 0 | %0.3 | %42.9 | 360° | 0,791 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,315 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-082716-957.bin | 727 | 0 | %0.3 | %40.3 | 360° | 0,708 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,31 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-082755-761.bin | 2498 | 0 | %1.6 | %0.6 | 90° | 0,022 | - | çevirme kanıtı yetersiz — kapsama 90° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-083900-840.bin | 2595 | 0 | %0.3 | %41.7 | 360° | 0,788 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,318 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-084119-392.bin | 2454 | 0 | %0.3 | %43 | 360° | 0,758 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,32 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-084331-012.bin | 407 | 0 | %0.3 | %41 | 360° | 0,63 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,343 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-084352-958.bin | 411 | 0 | %0.3 | %40.3 | 360° | 0,738 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,285 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-084415-010.bin | 1079 | 0 | %0.3 | %42.5 | 360° | 0,762 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,312 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-084513-011.bin | 165 | 0 | %0.3 | %39.1 | 360° | 0,527 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,339 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-170840-768.bin | 534 | 0 | %0.3 | %40.6 | 360° | 0,788 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,302 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-170917-664.bin | 303 | 0 | %0.3 | %39.4 | 360° | 0,658 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,302 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-170938-177.bin | 385 | 0 | %0.3 | %38.2 | 360° | 0,646 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,34 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-170959-173.bin | 381 | 0 | %0.3 | %39.4 | 360° | 0,674 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,312 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-171019-959.bin | 384 | 0 | %0.3 | %38.8 | 360° | 0,86 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,301 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-171040-443.bin | 386 | 0 | %0.4 | %1.4 | 60° | 0,001 | - | çevirme kanıtı yetersiz — kapsama 60° < 240° · en büyük boşluk 300° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-171100-957.bin | 385 | 0 | %0.4 | %2 | 90° | 0,002 | - | çevirme kanıtı yetersiz — kapsama 90° < 240° · en büyük boşluk 270° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-171121-705.bin | 5648 | 0 | %0.3 | %41.4 | 360° | 0,828 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,314 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-171625-306.bin | 3357 | 0 | %0.3 | %42.4 | 360° | 0,815 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,313 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-171926-743.bin | 404 | 0 | %0.3 | %39.4 | 360° | 0,781 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,311 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-171948-394.bin | 416 | 0 | %0.3 | %42.7 | 360° | 0,677 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,31 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-172010-168.bin | 425 | 0 | %0.3 | %38.2 | 360° | 0,795 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,31 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-172032-211.bin | 2681 | 0 | %0.3 | %40.5 | 360° | 0,805 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,311 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-172256-780.bin | 2191 | 0 | %0.3 | %40.5 | 360° | 0,782 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,318 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-172453-413.bin | 567 | 0 | %0.3 | %39.9 | 330° | 0,788 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,308 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-172524-612.bin | 3421 | 0 | %0.3 | %42 | 360° | 0,845 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,305 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-172827-234.bin | 772 | 0 | %0.3 | %44.1 | 360° | 0,856 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,302 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-172908-250.bin | 917 | 0 | %0.3 | %41.6 | 360° | 0,76 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,295 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-172957-237.bin | 924 | 0 | %0.3 | %42.8 | 360° | 0,72 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,317 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-173046-253.bin | 582 | 0 | %0.3 | %39.3 | 360° | 0,837 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,297 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-173117-278.bin | 434 | 0 | %0.3 | %42.5 | 360° | 0,757 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,313 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-173140-633.bin | 875 | 0 | %0.3 | %41.1 | 360° | 0,765 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,305 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-173227-426.bin | 1424 | 0 | %0.3 | %41.3 | 360° | 0,79 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,309 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-173344-008.bin | 886 | 0 | %0.3 | %42.5 | 360° | 0,77 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,311 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-173430-836.bin | 595 | 0 | %0.3 | %41.8 | 360° | 0,708 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,327 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-173503-003.bin | 842 | 0 | %0.3 | %39.4 | 360° | 0,7 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,315 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-173548-524.bin | 628 | 0 | %0.3 | %39.6 | 330° | 0,79 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,307 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-173621-977.bin | 1410 | 0 | %0.3 | %41.4 | 360° | 0,807 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,306 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-173736-815.bin | 766 | 0 | %0.3 | %38.8 | 360° | 0,817 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,299 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-173817-955.bin | 1292 | 0 | %0.3 | %41.6 | 360° | 0,84 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,307 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-173928-007.bin | 2750 | 0 | %1.1 | %0.4 | 270° | 0,01 | -55, -54, 17 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261209-200508-206.bin | 4653 | 0 | %0.3 | %40.6 | 360° | 0,853 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,305 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-200928-624.bin | 403 | 0 | %0.6 | %0.3 | 210° | 0,005 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-200951-040.bin | 397 | 0 | %0.3 | %3.1 | 150° | 0,023 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-201012-314.bin | 851 | 0 | %0.3 | %39.7 | 360° | 0,734 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,307 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-201302-385.bin | 453 | 0 | %0.3 | %42.9 | 360° | 0,704 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,315 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-201336-649.bin | 648 | 0 | %0.3 | %40.8 | 360° | 0,795 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,314 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-201411-482.bin | 366 | 0 | %0.3 | %10.9 | 120° | 0,2 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-201431-489.bin | 352 | 0 | %4.1 | %2.1 | 330° | 0,028 | -67, -77, -31 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261209-201452-823.bin | 312 | 0 | %5.3 | %1.4 | 360° | 0,011 | 2, -15, 28 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261209-201514-297.bin | 367 | 0 | %7.3 | %2.7 | 270° | 0,03 | -79, -82, -1 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261209-201535-282.bin | 341 | 0 | %1.2 | %0.4 | 270° | 0,004 | -30, -24, -12 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261209-201556-032.bin | 262 | 0 | %11.7 | %7.5 | 270° | 0,096 | 6, -21, 33 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261209-201616-026.bin | 298 | 0 | %0.6 | %0.4 | 210° | 0,006 | - | çevirme kanıtı yetersiz — kapsama 210° < 240°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-201636-303.bin | 270 | 0 | %3.3 | %3.3 | 210° | 0,012 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-201656-284.bin | 306 | 0 | %3.5 | %0.6 | 300° | 0,013 | -19, -31, 32 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261209-201717-540.bin | 350 | 0 | %0.8 | %0.5 | 90° | 0,005 | - | çevirme kanıtı yetersiz — kapsama 90° < 240° · en büyük boşluk 270° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-201739-288.bin | 248 | 0 | %8 | %5.4 | 240° | 0,075 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-201759-802.bin | 185 | 0 | %7.1 | %2.1 | 300° | 0,014 | 24, -20, 15 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261209-201819-821.bin | 339 | 0 | %10.8 | %2.6 | 180° | 0,029 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-201840-554.bin | 387 | 0 | %2.4 | %0.4 | 210° | 0,002 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-202008-713.bin | 527 | 0 | %0.3 | %38.2 | 360° | 0,823 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,287 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-202036-868.bin | 385 | 0 | %0.3 | %40.8 | 360° | 0,689 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,331 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-202057-894.bin | 797 | 0 | %1.9 | %0.4 | 210° | 0,003 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-220241-854.bin | 838 | 0 | %0.3 | %48 | 360° | 0,815 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,303 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-220329-042.bin | 391 | 0 | %0.3 | %50.4 | 360° | 0,743 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,304 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-220350-046.bin | 2963 | 0 | %0.4 | %0.3 | 210° | 0,005 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-220630-350.bin | 4834 | 0 | %3 | %1.6 | 240° | 0,053 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-221213-040.bin | 378 | 0 | %0.3 | %41 | 360° | 0,874 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,303 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-221233-631.bin | 849 | 0 | %0.3 | %0.6 | 210° | 0,134 | - | çevirme kanıtı yetersiz — kapsama 210° < 240°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-221319-390.bin | 1644 | 0 | %1 | %0.4 | 120° | 0,006 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-221448-256.bin | 446 | 0 | %0.3 | %37.1 | 360° | 0,738 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,289 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-221512-400.bin | 425 | 0 | %0.6 | %0.3 | 180° | 0,001 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-221535-497.bin | 380 | 0 | %0.3 | %43 | 360° | 0,671 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,319 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-232645-324.bin | 1742 | 0 | %0.3 | %42.9 | 360° | 0,777 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,313 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-232817-321.bin | 384 | 0 | %0.3 | %37.8 | 360° | 0,65 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,312 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-232837-327.bin | 430 | 0 | %0.3 | %43 | 360° | 0,665 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,315 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-232900-308.bin | 385 | 0 | %0.3 | %41.2 | 330° | 0,759 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,302 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-232921-065.bin | 402 | 0 | %0.3 | %40.6 | 360° | 0,714 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,31 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-232942-602.bin | 410 | 0 | %0.6 | %0.3 | 120° | 0,002 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-233004-615.bin | 393 | 0 | %0.4 | %0.3 | 180° | 0,011 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-233025-919.bin | 474 | 0 | %0.8 | %0.4 | 180° | 0,002 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-233051-694.bin | 471 | 0 | %0.3 | %38.2 | 360° | 0,813 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,293 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-233116-925.bin | 3485 | 0 | %0.3 | %41.1 | 360° | 0,838 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,309 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-233423-016.bin | 427 | 0 | %0.3 | %41.2 | 360° | 0,856 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,302 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-233445-515.bin | 456 | 0 | %0.3 | %42.9 | 360° | 0,686 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,322 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-233509-914.bin | 436 | 0 | %0.3 | %42.6 | 360° | 0,77 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,291 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-233609-256.bin | 646 | 0 | %0.3 | %45.6 | 360° | 0,695 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,312 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-233644-422.bin | 659 | 0 | %0.4 | %1.2 | 120° | 0,002 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261209-233719-836.bin | 382 | 0 | %0.3 | %41.9 | 360° | 0,615 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,319 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-233740-602.bin | 405 | 0 | %0.3 | %39.5 | 360° | 0,813 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,307 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-233802-101.bin | 397 | 0 | %0.3 | %40.8 | 330° | 0,932 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,3 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-233823-398.bin | 393 | 0 | %0.3 | %41.1 | 360° | 0,712 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,308 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261209-233844-659.bin | 3915 | 0 | %0.8 | %0.4 | 300° | 0,066 | -49, -51, 22 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261210-071802-727.bin | 269 | 0 | %0.3 | %37.7 | 360° | 0,709 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,283 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-071821-010.bin | 316 | 0 | %0.3 | %36.8 | 360° | 0,777 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,291 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-071842-572.bin | 289 | 0 | %0.3 | %37 | 360° | 0,778 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,311 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-071902-593.bin | 879 | 0 | %0.3 | %41.1 | 360° | 0,738 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,305 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-071953-333.bin | 377 | 0 | %0.3 | %45 | 360° | 0,641 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,339 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-072013-597.bin | 388 | 0 | %0.3 | %43.7 | 360° | 0,862 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,292 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-072034-116.bin | 406 | 0 | %0.3 | %45 | 360° | 0,723 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,335 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-072055-905.bin | 454 | 0 | %0.3 | %44.9 | 360° | 0,709 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,322 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-072119-604.bin | 392 | 0 | %0.3 | %40.6 | 360° | 0,764 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,324 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-072140-109.bin | 417 | 0 | %0.3 | %40 | 360° | 0,688 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,302 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-072202-355.bin | 380 | 0 | %0.3 | %40.2 | 360° | 0,678 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,32 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-072222-670.bin | 389 | 0 | %0.3 | %42.3 | 360° | 0,784 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,319 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-072243-364.bin | 141 | 0 | %0.3 | %43.8 | 360° | 0,593 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,301 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-073500-452.bin | 477 | 0 | %0.3 | %43.5 | 360° | 0,679 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,314 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-073525-912.bin | 421 | 0 | %0.3 | %44.3 | 360° | 0,784 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,32 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-073548-690.bin | 1273 | 0 | %0.3 | %41.9 | 360° | 0,73 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,306 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-073656-699.bin | 483 | 0 | %0.3 | %40.6 | 360° | 0,765 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,292 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-073722-935.bin | 3187 | 0 | %0.3 | %0.9 | 120° | 0,005 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261210-074013-736.bin | 35850 | 0 | %0.4 | %40.4 | 360° | 0,647 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,353 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-081208-687.bin | 196 | 0 | %0.3 | %38.1 | 360° | 0,63 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,312 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-083507-526.bin | 386 | 0 | %0.3 | %45.2 | 360° | 0,576 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,319 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-083529-493.bin | 396 | 0 | %0.3 | %41.5 | 330° | 0,658 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,337 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-083550-503.bin | 774 | 0 | %0.3 | %45.4 | 360° | 0,711 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,318 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-083631-004.bin | 386 | 0 | %0.5 | %2.5 | 120° | 0,002 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261210-083651-529.bin | 374 | 0 | %0.3 | %0.9 | 180° | 0,211 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261210-083711-533.bin | 619 | 0 | %0.3 | %47.8 | 360° | 0,604 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,335 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-083744-516.bin | 374 | 0 | %0.3 | %47.5 | 360° | 0,662 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,309 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-083804-534.bin | 1551 | 0 | %0.3 | %1.1 | 150° | 0,009 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261210-095154-707.bin | 710 | 0 | %0.3 | %39.8 | 360° | 0,636 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,333 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-095236-478.bin | 391 | 0 | %0.4 | %0.6 | 60° | 0,006 | - | çevirme kanıtı yetersiz — kapsama 60° < 240° · en büyük boşluk 300° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261210-095257-475.bin | 415 | 0 | %0.3 | %0.9 | 90° | 0,003 | - | çevirme kanıtı yetersiz — kapsama 90° < 240° · en büyük boşluk 270° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261210-095319-755.bin | 383 | 0 | %0.3 | %45.4 | 360° | 0,702 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,311 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-095340-502.bin | 369 | 0 | %0.3 | %45.6 | 360° | 0,663 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,337 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-095400-563.bin | 373 | 0 | %0.3 | %44 | 360° | 0,729 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,322 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-095420-573.bin | 382 | 0 | %0.3 | %41.4 | 360° | 0,712 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,316 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-095441-335.bin | 442 | 0 | %0.3 | %40.5 | 360° | 0,649 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,293 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-095504-355.bin | 383 | 0 | %0.3 | %43.6 | 360° | 0,632 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,325 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-095524-360.bin | 392 | 0 | %0.3 | %42.2 | 330° | 0,612 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,337 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-095545-351.bin | 392 | 0 | %0.3 | %41.9 | 360° | 0,799 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,301 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-095606-828.bin | 428 | 0 | %0.3 | %41.3 | 360° | 0,692 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,31 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-095629-874.bin | 426 | 0 | %0.3 | %47.4 | 360° | 0,602 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,338 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-095652-722.bin | 452 | 0 | %0.3 | %44.5 | 360° | 0,752 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,316 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-095717-637.bin | 395 | 0 | %0.3 | %42.2 | 360° | 0,691 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,294 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-095739-016.bin | 196 | 0 | %0.3 | %41.1 | 360° | 0,777 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,303 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-183523-678.bin | 453 | 0 | %0.3 | %40.3 | 360° | 0,803 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,291 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-183553-841.bin | 417 | 0 | %0.3 | %47 | 360° | 0,611 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,342 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-183616-346.bin | 375 | 0 | %0.3 | %43.4 | 360° | 0,76 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,311 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-183636-355.bin | 1690 | 0 | %0.3 | %8.6 | 180° | 0,015 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261210-183807-616.bin | 437 | 0 | %0.3 | %38.5 | 360° | 0,837 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,31 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-183830-899.bin | 1145 | 0 | %0.3 | %42 | 360° | 0,79 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,323 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-183932-149.bin | 551 | 0 | %0.3 | %43.4 | 360° | 0,603 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,34 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-184001-672.bin | 646 | 0 | %0.3 | %40.6 | 360° | 0,755 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,307 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-184036-414.bin | 670 | 0 | %0.3 | %43 | 360° | 0,752 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,323 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-184112-901.bin | 3607 | 0 | %2.5 | %0.7 | 240° | 0,008 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261210-184429-960.bin | 367 | 0 | %7.5 | %1.2 | 270° | 0,022 | -27, -39, 19 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261210-184452-936.bin | 548 | 0 | %0.3 | %44.8 | 360° | 0,659 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,316 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-184528-913.bin | 1118 | 0 | %0.3 | %44.4 | 360° | 0,764 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,306 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261210-184628-609.bin | 1590 | 0 | %0.8 | %0.4 | 150° | 0,009 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 210° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261211-001349-441.bin | 942 | 0 | %0.3 | %41.7 | 360° | 0,824 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,308 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-001438-612.bin | 522 | 0 | %0.3 | %42.6 | 360° | 0,803 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,306 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-001506-294.bin | 382 | 0 | %0.3 | %38.4 | 360° | 0,742 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,297 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-001526-297.bin | 493 | 0 | %0.3 | %39.6 | 360° | 0,879 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,304 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-001552-101.bin | 12230 | 0 | %0.3 | %0.3 | 180° | 0,025 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261211-171439-757.bin | 357 | 0 | %1.8 | %0.3 | 150° | 0,003 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 210° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261211-171508-123.bin | 530 | 0 | %0.8 | %0.3 | 210° | 0,004 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261211-171537-131.bin | 68 | 0 | %0.3 | %28.4 | 330° | 0,548 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,323 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-171547-740.bin | 554 | 0 | %0.3 | %43.5 | 360° | 0,7 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,327 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-171618-626.bin | 296 | 0 | %0.3 | %42.1 | 330° | 0,575 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,345 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-171718-636.bin | 625 | 0 | %0.3 | %47.1 | 360° | 0,721 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,311 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-171752-682.bin | 420 | 0 | %0.3 | %43 | 360° | 0,634 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,342 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-171814-682.bin | 2765 | 0 | %0.3 | %44.8 | 360° | 0,764 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,324 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-172043-229.bin | 425 | 0 | %0.3 | %47.1 | 360° | 0,691 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,318 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-172106-060.bin | 400 | 0 | %0.3 | %42.8 | 360° | 0,694 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,33 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-172127-696.bin | 795 | 0 | %0.3 | %44.1 | 360° | 0,633 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,327 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-172209-956.bin | 383 | 0 | %0.3 | %42.1 | 360° | 0,842 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,321 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-172229-963.bin | 375 | 0 | %0.3 | %41.7 | 360° | 0,641 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,337 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-172249-970.bin | 392 | 0 | %0.3 | %42.7 | 360° | 0,697 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,342 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-172310-911.bin | 398 | 0 | %0.3 | %42.4 | 360° | 0,77 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,307 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-172332-091.bin | 407 | 0 | %0.3 | %42.2 | 360° | 0,777 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,296 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-172353-966.bin | 410 | 0 | %0.3 | %44.8 | 360° | 0,69 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,325 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-172415-814.bin | 415 | 0 | %0.3 | %44.1 | 360° | 0,651 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,338 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-172438-134.bin | 580 | 0 | %0.3 | %41 | 360° | 0,654 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,323 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-172509-150.bin | 322 | 0 | %0.3 | %40.8 | 360° | 0,771 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,298 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-172526-157.bin | 423 | 0 | %0.3 | %48.8 | 360° | 0,639 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,315 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-172548-353.bin | 503 | 0 | %0.3 | %43.5 | 360° | 0,892 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,291 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-172615-201.bin | 774 | 0 | %0.6 | %0.3 | 210° | 0,009 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261211-172656-854.bin | 9 | 0 | - | - | - | - | - | kalibrasyon için örnek yetmiyor (9 < 40) — cihazı çevirerek yeniden tarayın |
| cihaz-ble-20261211-180628-277.bin | 500 | 0 | %0.3 | %0.4 | 150° | 0,005 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 210° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261211-180700-865.bin | 368 | 0 | %0.4 | %1.1 | 60° | 0,003 | - | çevirme kanıtı yetersiz — kapsama 60° < 240° · en büyük boşluk 300° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261211-180720-877.bin | 24040 | 0 | %0.3 | %41.6 | 360° | 0,728 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,338 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-182920-822.bin | 840 | 0 | %0.3 | %37.9 | 360° | 0,765 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,313 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-183006-267.bin | 568 | 0 | %0.3 | %39.6 | 360° | 0,767 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,307 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-183036-758.bin | 440 | 0 | %0.3 | %38.1 | 360° | 0,816 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,309 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-183100-522.bin | 953 | 0 | %0.3 | %41.4 | 360° | 0,774 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,317 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261211-183152-035.bin | 339 | 0 | %4.8 | %2.2 | 360° | 0,051 | -49, -39, 4 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261211-183212-293.bin | 403 | 0 | %1 | %0.5 | 270° | 0,014 | -47, -9, -2 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261211-183234-305.bin | 337 | 0 | %1.9 | %0.3 | 210° | 0,001 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-044942-755.bin | 517 | 0 | %5 | %0.7 | 150° | 0,006 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 210° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-045019-969.bin | 285 | 0 | %2.4 | %1.8 | 180° | 0,026 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-045041-715.bin | 319 | 0 | %3.3 | %1 | 150° | 0,01 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 210° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-045104-475.bin | 300 | 0 | %3.5 | %0.5 | 210° | 0,007 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-045124-965.bin | 280 | 0 | %5.9 | %1.1 | 180° | 0,043 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-045144-975.bin | 170 | 0 | %4.7 | %1.1 | 210° | 0,009 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-045406-728.bin | 200 | 0 | %0.3 | %42 | 360° | 0,65 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,31 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-045417-130.bin | 408 | 0 | %0.3 | %43.1 | 360° | 0,884 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,306 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-045438-451.bin | 577 | 0 | %0.3 | %42.7 | 360° | 0,764 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,307 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-045509-462.bin | 3339 | 0 | %1.6 | %0.3 | 90° | 0,001 | - | çevirme kanıtı yetersiz — kapsama 90° < 240° · en büyük boşluk 270° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-045810-249.bin | 866 | 0 | %0.3 | %41.2 | 360° | 0,869 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,306 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-171229-433.bin | 7770 | 0 | %0.3 | %0.6 | 180° | 0,015 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-171929-093.bin | 1397 | 0 | %0.3 | %41.8 | 360° | 0,759 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,31 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-193304-521.bin | 587 | 0 | %0.4 | %0.3 | 240° | 0,013 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-193343-226.bin | 899 | 0 | %2.2 | %0.4 | 120° | 0,006 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-193433-118.bin | 238 | 0 | %4.9 | %2.6 | 300° | 0,039 | -13, -19, 22 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261212-193507-161.bin | 370 | 0 | %0.4 | %0.3 | 150° | 0,008 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-193527-587.bin | 416 | 0 | %0.9 | %0.8 | 180° | 0,014 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-193554-589.bin | 693 | 0 | %6.3 | %4.9 | 150° | 0,093 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 210° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-193645-700.bin | 472 | 0 | %10.5 | %5.1 | 360° | 0,038 | -17, -38, 22 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261212-193730-599.bin | 306 | 0 | %11.7 | %4.3 | 300° | 0,016 | 13, -36, 33 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261212-193751-466.bin | 1095 | 0 | %0.3 | %40.2 | 360° | 0,892 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,302 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-193857-355.bin | 116 | 0 | %0.3 | %37.4 | 360° | 0,499 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,302 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-193903-975.bin | 5116 | 0 | %0.4 | %0.3 | 270° | 0,007 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,43 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-194354-385.bin | 414 | 0 | %0.3 | %43.8 | 360° | 0,732 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,331 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-194416-525.bin | 434 | 0 | %0.3 | %38.3 | 360° | 0,657 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,303 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-194439-926.bin | 457 | 0 | %0.3 | %42.2 | 360° | 0,729 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,309 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-194504-369.bin | 494 | 0 | %0.3 | %38.5 | 360° | 0,588 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,332 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-194530-694.bin | 412 | 0 | %0.3 | %41.4 | 360° | 0,627 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,319 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-194602-903.bin | 604 | 0 | %0.3 | %41.4 | 360° | 0,76 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,302 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-194635-121.bin | 438 | 0 | %0.3 | %40.9 | 360° | 0,664 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,321 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-194658-600.bin | 565 | 0 | %0.3 | %38.7 | 360° | 0,76 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,305 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-194728-374.bin | 989 | 0 | %0.3 | %39.3 | 360° | 0,772 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,319 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-194821-212.bin | 413 | 0 | %0.3 | %41.6 | 360° | 0,762 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,304 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-194843-240.bin | 1383 | 0 | %0.3 | %40.5 | 360° | 0,811 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,304 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-194957-665.bin | 3055 | 0 | %0.3 | %40.2 | 360° | 0,747 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,31 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-195240-949.bin | 259 | 0 | %3.1 | %0.4 | 240° | 0,001 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-232224-517.bin | 461 | 0 | %0.3 | %41.8 | 360° | 0,844 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,306 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-232248-775.bin | 606 | 0 | %0.3 | %45 | 360° | 0,785 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,306 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-232320-777.bin | 447 | 0 | %0.4 | %0.4 | 90° | 0,006 | - | çevirme kanıtı yetersiz — kapsama 90° < 240° · en büyük boşluk 270° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-232345-484.bin | 729 | 0 | %1.7 | %1.1 | 270° | 0,022 | -34, -34, 30 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261212-232428-236.bin | 337 | 0 | %4.1 | %2 | 240° | 0,012 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261212-232452-501.bin | 378 | 0 | %1.2 | %0.4 | 360° | 0,007 | -21, -15, 21 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261212-232513-791.bin | 394 | 0 | %0.3 | %41.8 | 360° | 0,824 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,284 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261212-232535-262.bin | 4356 | 0 | %0.7 | %0.3 | 210° | 0,025 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261213-015239-926.bin | 430 | 0 | %0.3 | %38.3 | 360° | 0,705 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,332 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-015303-244.bin | 472 | 0 | %0.3 | %39.4 | 360° | 0,676 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,32 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-015328-759.bin | 477 | 0 | %0.3 | %40.4 | 360° | 0,738 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,299 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-015354-041.bin | 3356 | 0 | %0.3 | %40.6 | 360° | 0,807 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,306 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-015654-285.bin | 2373 | 0 | %3.3 | %2.1 | 240° | 0,032 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261213-111157-503.bin | 4256 | 0 | %0.4 | %1.3 | 120° | 0,003 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261213-111544-123.bin | 5581 | 0 | %0.4 | %1 | 180° | 0,002 | - | çevirme kanıtı yetersiz — kapsama 180° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261213-112042-399.bin | 422 | 0 | %0.3 | %39.8 | 360° | 0,657 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,331 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-112104-584.bin | 972 | 0 | %0.3 | %42.2 | 360° | 0,729 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,314 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-112156-093.bin | 86 | 0 | %0.3 | %40.2 | 330° | 0,427 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,348 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-112218-569.bin | 9 | 0 | - | - | - | - | - | kalibrasyon için örnek yetmiyor (9 < 40) — cihazı çevirerek yeniden tarayın |
| cihaz-ble-20261213-112219-043.bin | 3429 | 0 | %0.3 | %41.2 | 360° | 0,755 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,317 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-112521-694.bin | 2299 | 0 | %0.3 | %41.4 | 360° | 0,76 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,322 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-112731-290.bin | 941 | 0 | %0.3 | %40.8 | 360° | 0,737 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,321 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-112821-968.bin | 948 | 0 | %1.9 | %0.4 | 90° | 0,004 | - | çevirme kanıtı yetersiz — kapsama 90° < 240° · en büyük boşluk 270° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261213-112913-743.bin | 319 | 0 | %3.9 | %1.1 | 330° | 0,018 | -27, -27, 35 | kalibre edildi (yalnız sapma) |
| cihaz-ble-20261213-112934-253.bin | 540 | 0 | %0.3 | %41.5 | 360° | 0,723 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,316 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-113003-037.bin | 125 | 0 | %0.3 | %42.7 | 360° | 0,617 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,332 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-113017-489.bin | 538 | 0 | %0.4 | %1.1 | 150° | 0,01 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261213-113046-968.bin | 3372 | 0 | %0.5 | %0.6 | 120° | 0,006 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261213-113347-960.bin | 586 | 0 | %0.3 | %43 | 360° | 0,746 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,316 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-145224-938.bin | 3560 | 0 | %0.3 | %42.1 | 360° | 0,706 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,34 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-145535-886.bin | 698 | 0 | %0.3 | %40.2 | 360° | 0,765 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,311 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-145620-079.bin | 247 | 0 | %0.3 | %41.9 | 360° | 0,894 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,306 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-145633-604.bin | 2217 | 0 | %4.1 | %0.4 | 120° | 0,001 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261213-145839-911.bin | 1680 | 0 | %0.3 | %42.8 | 360° | 0,925 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,338 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-150009-236.bin | 858 | 0 | %0.3 | %41 | 360° | 0,875 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,327 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-150108-268.bin | 1000 | 0 | %0.3 | %44.9 | 360° | 0,888 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,338 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-150202-124.bin | 1347 | 0 | %0.3 | %42.9 | 360° | 0,815 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,349 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-150320-456.bin | 1840 | 0 | %3.4 | %0.4 | 120° | 0 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261213-150503-361.bin | 1424 | 0 | %5.5 | %1.1 | 150° | 0,006 | - | çevirme kanıtı yetersiz — kapsama 150° < 240° · en büyük boşluk 210° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261213-150632-102.bin | 698 | 0 | %0.3 | %43.2 | 360° | 0,706 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,306 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-150708-872.bin | 737 | 0 | %2.8 | %0.4 | 90° | 0,001 | - | çevirme kanıtı yetersiz — kapsama 90° < 240° · en büyük boşluk 270° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261213-150750-122.bin | 683 | 0 | %0.3 | %45.8 | 360° | 0,78 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,316 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-150836-448.bin | 2185 | 0 | %4.7 | %0.5 | 120° | 0 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261213-151041-968.bin | 227 | 0 | %0.3 | %39.4 | 360° | 0,836 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,309 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-ble-20261213-151054-207.bin | 791 | 0 | %0.4 | %0.3 | 120° | 0,008 | - | çevirme kanıtı yetersiz — kapsama 120° < 240° · en büyük boşluk 240° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-ble-20261213-151136-374.bin | 707 | 0 | %0.3 | %42.7 | 360° | 0,807 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,322 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-serial-20261203-152325-037.bin | 6483 | 0 | %1 | %0.5 | 210° | 0,006 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-serial-20261203-152754-913.bin | 1706 | 1 | %0.4 | %43.5 | 360° | 0,479 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %0,439 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-serial-20261203-152906-355.bin | 1809 | 0 | %7.3 | %1.7 | 300° | 0,017 | 34, -13, 41 | kalibre edildi (yalnız sapma) |
| cihaz-serial-20261203-153034-389.bin | 8396 | 0 | %5.3 | %2.6 | 300° | 0,013 | -6, -15, 18 | kalibre edildi (yalnız sapma) |
| cihaz-serial-20261203-154053-466.bin | 3503 | 0 | %11.1 | %8.3 | 330° | 0,092 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %11,141 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-serial-20261203-154317-576.bin | 10093 | 0 | %5.4 | %3.9 | 360° | 0,054 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %5,402 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-serial-20261203-155023-903.bin | 8455 | 0 | %4.4 | %3.4 | 330° | 0,026 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %4,388 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-serial-20261203-155621-602.bin | 1752 | 0 | %2.2 | %1.6 | 360° | 0,019 | - | kalibrasyon gerekmiyor — |B| düzeltmeden önce de sabit (CV %2,207 ≤ eşik %12); kimlik dönüşümü kullanılır |
| cihaz-serial-20261203-155735-518.bin | 2707 | 0 | %6.4 | %1.1 | 210° | 0,008 | - | çevirme kanıtı yetersiz — kapsama 210° < 240° · en büyük boşluk 150° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-serial-20261203-155943-769.bin | 748 | 2 | %1 | %0.5 | 60° | 0,009 | - | çevirme kanıtı yetersiz — kapsama 60° < 240° · en büyük boşluk 180° > 90°; tam tur çevirip yeniden tarayın |
| cihaz-serial-20261203-160026-470.bin | 8522 | 0 | %7.8 | %4.1 | 240° | 0,043 | - | çevirme kanıtı yetersiz — en büyük boşluk 120° > 90°; tam tur çevirip yeniden tarayın |

**111/650** kayıt kalibre edildi · **345** kayıtta kalibrasyon gerekmiyor. |B| CV medyanı %0.4 → %8.1.
<!-- /AUTO:s0 -->

## Karşılaştırma — hangi üçlü kalibre edilebilir bir alan taşıyor?

<!-- AUTO:s1 -->
Aynı kayıtlar, aynı modül, iki farklı üçlü (uydurma yok; kanal ayrımının ölçümü):

| üçlü | kalibre edildi | gerekmiyor | |B| CV medyanı (önce → sonra) |
|---|---|---|---|
| #7/#8/#9 | 111/650 | 345 | %0.4 → %8.1 |
| #4/#5/#6 | 29/650 | 3 | %118.3 → %40.2 |

#7–#9 alan taşır (kalibrasyon |B|'yi düzleştirir); #4–#6 anomali kanalıdır ve kalibrasyon onu düzeltmez.
<!-- /AUTO:s1 -->
