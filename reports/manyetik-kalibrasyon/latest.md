# Manyetik kalibrasyon taraması

Ölçüm: 2026-10-28 13:41:14 · üçlü **#7/#8/#9**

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

**4/10** kayıt kalibre edildi · **4** kayıtta kalibrasyon gerekmiyor. |B| CV medyanı %5.2 → %2.7.

## Karşılaştırma — hangi üçlü kalibre edilebilir bir alan taşıyor?

Aynı kayıtlar, aynı modül, iki farklı üçlü (uydurma yok; kanal ayrımının ölçümü):

| üçlü | kalibre edildi | gerekmiyor | |B| CV medyanı (önce → sonra) |
|---|---|---|---|
| #7/#8/#9 | 4/10 | 4 | %5.2 → %2.7 |
| #4/#5/#6 | 0/10 | 0 | %88.1 → %66.9 |

#7–#9 alan taşır (kalibrasyon |B|'yi düzleştirir); #4–#6 anomali kanalıdır ve kalibrasyon onu düzeltmez.
