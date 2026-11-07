# Cihaz alanları — ölçülen envanter

Tarih: 2026-10-30 10:30:50 · kayıt: **17** dosya · satır: **45839**

Kaynak: C:\Users\cpbar\AppData\Roaming\Votex\recordings

> Alan **adları** firmware'de tanımlıdır ve bu depoda belge yoktur; burada yalnız
> ÖLÇÜLEN imzalar yazılır. "tanımsız" = veri o alanı adlandırmaya yetmiyor.
> Hücre içi sd: aynı 5 cm hücrede tekrar eden okumaların yayılımı (cihaz gürültüsü).

## Özet (tüm kayıtlar)

| Alan | Aralık (tüm kayıtlar) | Hücre içi sd | CV | İmza |
|---|---|---|---|---|
| #1 | -1486…1323 | 14,49 | 310% | tanımsız |
| #2 | -1754…1563 | 1,23 | 18% | konum |
| #3 | -1337…1357 | 1,27 | 20% | konum |
| #4 | -2772…2005 | 42,89 | 3543% | manyetik (anomali) |
| #5 | -4509…3542 | 32,73 | 1640% | manyetik (anomali) |
| #6 | -9838…5649 | 20,99 | 1998% | manyetik (anomali) |
| #7 | -203…228 | 5,30 | 65% | sabit büyüklüklü yön vektörü |
| #8 | -273…210 | 2,55 | 16% | sabit büyüklüklü yön vektörü |
| #9 | -250…187 | 3,11 | 45% | sabit büyüklüklü yön vektörü |
| #10 | -33086…11864 | 81,86 | 149% | tanımsız |
| #11 | 0…0 | 0 | 0% | sabit |
| #12 | 1…6091 | 2,28 | 63% | tanımsız |

## Testler (kayıt başına)

| Kayıt | satır | \|B\| p50 / max | #7-#9 büyüklük p50 / CV | anomali zirve z | #7-#9 ↔ #4-#6 korel. | #10 | #12~konum R² |
|---|---|---|---|---|---|---|---|
| cihaz-ble-20261021-145804-380.bin | 3280 | 282 / 2081 | 229 / 3,9% | -0,21 | 0,03 / 0,03 / -0,08 | -2793…1622 | 0,46 |
| cihaz-ble-20261021-150159-582.bin | 1130 | 16 / 495 | 252 / 0,5% | -1,63 | -0,08 / -0,22 / 0,01 | -23…1058 | 0,74 |
| cihaz-ble-20261024-152710-967.bin | 225 | 416 / 1306 | 234 / 2% | 0,59 | -0,05 / 0,06 / -0,14 | -20337…889 | 0,44 |
| cihaz-ble-20261024-152740-682.bin | 273 | 77 / 1075 | 226 / 2,2% | 1,10 | 0,29 / 0,02 / 0 | -12226…526 | 0,93 |
| cihaz-ble-20261024-152847-251.bin | 1990 | 319 / 1327 | 232 / 3,2% | 0,26 | 0,04 / -0,03 / 0,14 | -33086…1582 | 0,38 |
| cihaz-ble-20261025-111538-986.bin | 1020 | 261 / 2000 | 233 / 6,9% | 0,29 | 0,13 / -0,01 / 0,03 | -7181…917 | 0,48 |
| cihaz-ble-20261025-113624-846.bin | 5289 | 269 / 1334 | 231 / 5,4% | -0,40 | 0,01 / 0 / 0,07 | -7099…4577 | 0,73 |
| cihaz-ble-20261025-123347-990.bin | 1398 | 254 / 1168 | 226 / 8% | -0,80 | 0,08 / 0,01 / -0,09 | -5447…11864 | 0,49 |
| cihaz-ble-20261027-103132-021.bin | 1700 | 416 / 1316 | 234 / 5,2% | -0,68 | -0,02 / 0,02 / 0,01 | -764…1139 | 0,67 |
| cihaz-ble-20261027-105444-442.bin | 2922 | 302 / 1892 | 225 / 7,8% | -1,11 | -0,01 / 0,06 / 0,03 | -2368…4266 | 0,19 |
| cihaz-ble-20261029-082305-975.bin | 2217 | 176 / 827 | 245 / 2,5% | -0,35 | 0,03 / 0,03 / -0,07 | -1338…614 | 0,74 |
| cihaz-ble-20261029-103318-171.bin | 3255 | 9 / 254 | 246 / 0,3% | 0,05 | -0,01 / 0,04 / 0,04 | 215…723 | 0,00 |
| cihaz-ble-20261029-104841-255.bin | 6399 | 12 / 4559 | 247 / 1,9% | -3,27 | -0,14 / 0 / -0,05 | -1454…5742 | 0,11 |
| cihaz-ble-20261029-105553-541.bin | 1797 | 11 / 10318 | 244 / 5,3% | -1,14 | -0,05 / -0,09 / -0,14 | -9307…4224 | 0,61 |
| cihaz-ble-20261029-110030-677.bin | 355 | 148 / 427 | 240 / 1% | -0,37 | 0,02 / 0,05 / -0,31 | -4450…-3207 | 0,93 |
| cihaz-ble-20261029-162111-136.bin | 2595 | 15 / 1916 | 246 / 2,8% | -2,78 | 0,17 / -0,06 / 0,12 | -1639…4447 | 0,09 |
| cihaz-ble-20261030-082516-393.bin | 9994 | 9 / 940 | 245 / 2,1% | 0,82 | 0,03 / 0,01 / -0,04 | -459…4790 | 0,43 |

## Ne ölçüldü, ne ÖLÇÜLMEDİ

- **#2/#3**: hücre içi yayılım ≈ 1,3 cm, açıklığı yüzlerce cm → **konum**; profil
  `votex-ble-12` bu iki alanı zaten Konum X/Y olarak eşliyor.
- **#4/#5/#6**: sıfır merkezli, |B| en büyüğü ortancanın > 5 katı → **manyetik anomali**
  bileşenleri (hattın bugün kullandığı tek sensör).
- **#7/#8/#9**: üçlünün büyüklüğü kayıttan kayıda **neredeyse sabit** (p50 ≈ 220–251,
  CV %0,5–8) ve bu değer |B46| ortancası 32 iken de 428 iken de aynı; bileşen
  korelasyonu #4-#6 ile **≈ 0** (en büyük |r| 0,29) → **sabit büyüklüklü yön
  vektörü** (oryantasyon/referans adayı), anomali kanalı DEĞİL. Hangi fiziksel
  sensör olduğu veriden çıkmıyor; anomali hattına bu üçlüyü bağlama.
- **#1**: tamsayı, ±yüzler aralığında, +1'lik adım payı %1–9 → **sayaç DEĞİL**,
  mod 256/65536 sarma testi de geçmiyor → **tanımsız**.
- **#10**: tamsayı, -33 086…11 864 sıçramalar; |B| türevi ve hız ile korelasyonu
  ≈ 0 (|r| < 0,15), 65536 sarma testi geçmiyor → **tanımsız** (firmware gerekir).
- **#11**: tüm kayıtlarda tam olarak 0 → kullanılmıyor görünüyor.
- **#12**: hücre içi yayılım ≈ 2,3 cm, X/Y ile doğrusal bağlı (R² 0,38–0,93) ama
  kat edilen yolla bağlı DEĞİL (|r| < 0,4) → **konum benzeri**, kimlik yok;
  X/Y'nin yerine kullanma.

## Alanı adlandırmanın tek dürüst yolu: kimlik testi

1. Cihaz masada dursun, 30 sn kaydet → **gürültü tabanı** (hangi alan oynuyor).
2. Cihazı 90° çevir, 20 sn kaydet → **yönle dönen** üçlü (pusula/manyetik) belli olur.
3. Mıknatısı 10 cm yaklaştır → **manyetik** kanal anında sıçrar.
4. Cihazı 1 m sabit hızla kaydır → konum/encoder alanı doğrusal artar.
5. Eliyle 30 sn ısıt → sıcaklık/drift kanalı yavaş kayar.

Bu beş kayıttan sonra `node scripts/deviceFieldAudit.mjs` aynı alanları karşılaştırır ve
kimlik **ölçümle** yazılır (uydurma ad yok).
