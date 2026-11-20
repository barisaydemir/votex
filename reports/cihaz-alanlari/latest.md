# Cihaz alanları — ölçülen envanter

Tarih: 2026-11-16 08:37:11 · kayıt: **74** dosya · satır: **506232**

Kaynak: C:\Users\cpbar\AppData\Roaming\Votex\recordings · C:\Users\cpbar\AppData\Roaming\VotexArtemis\recordings

> Alan **adları** firmware'de tanımlıdır ve bu depoda belge yoktur; burada yalnız
> ÖLÇÜLEN imzalar yazılır. "tanımsız" = veri o alanı adlandırmaya yetmiyor.
> Hücre içi sd: aynı 5 cm hücrede tekrar eden okumaların yayılımı (cihaz gürültüsü).

## Özet (tüm kayıtlar)

| Alan | Aralık (tüm kayıtlar) | Hücre içi sd | CV | İmza |
|---|---|---|---|---|
| #1 | -1486…1323 | 3,26 | 96% | tanımsız |
| #2 | -1754…1598 | 1,16 | 6% | dönen çift (konum değil) |
| #3 | -1337…1357 | 1,23 | 15% | dönen çift (konum değil) |
| #4 | -2772…2737 | 5,41 | 2491% | manyetik (anomali) |
| #5 | -4509…3542 | 9,56 | 503% | manyetik (anomali) |
| #6 | -9838…5649 | 3,39 | 889% | manyetik (anomali) |
| #7 | -235…232 | 1,15 | 19% | sabit büyüklüklü yön vektörü |
| #8 | -511…210 | 1,27 | 7% | sabit büyüklüklü yön vektörü |
| #9 | -256…187 | 1,06 | 43% | sabit büyüklüklü yön vektörü |
| #10 | -33086…11864 | 55,18 | 103% | tanımsız |
| #11 | 0…0 | 0 | 0% | sabit |
| #12 | 1…6091 | 1,63 | 39% | konum benzeri (kimlik yok) |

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
| cihaz-ble-20261031-125042-285.bin | 73 | 12 / 18 | 347 / 0,3% | -0,53 | 0,02 / 0,14 / 0,14 | -49…170 | 0,01 |
| cihaz-ble-20261102-142808-809.bin | 0 | — / — | — / 0% | — | — / — / — | —…— | — |
| cihaz-ble-20261104-121454-428.bin | 8556 | 46 / 1034 | 212 / 9% | -0,02 | 0,06 / 0,01 / -0,01 | -2899…3046 | 0,40 |
| cihaz-ble-20261104-132631-315.bin | 4676 | 154 / 1765 | 219 / 7,7% | 0,45 | -0,13 / 0,01 / 0 | -50…6089 | 0,35 |
| cihaz-ble-20261104-143206-999.bin | 13128 | 15 / 2505 | 251 / 6,8% | -1,91 | -0,02 / 0,02 / -0,03 | -1382…5056 | 0,73 |
| cihaz-ble-20261104-145338-560.bin | 260 | 13 / 22 | 253 / 0,4% | -0,46 | -0,02 / 0 / 0,01 | -46…100 | 0,00 |
| cihaz-ble-20261104-145710-720.bin | 6274 | 14 / 2804 | 254 / 4,4% | -0,39 | 0,03 / 0,01 / -0,04 | -379…4107 | 0,63 |
| cihaz-ble-20261104-161306-264.bin | 2764 | 11 / 971 | 251 / 1,2% | -2,73 | -0,61 / 0,15 / 0,16 | 1655…4963 | 0,82 |
| cihaz-ble-20261105-093154-591.bin | 24738 | 14 / 2124 | 252 / 2,2% | -1,38 | 0,04 / 0,09 / 0,03 | -3735…8968 | 0,42 |
| cihaz-ble-20261105-143212-892.bin | 6237 | 9 / 2112 | 250 / 2,2% | -2,35 | 0,02 / 0,01 / -0,04 | -2644…5787 | 0,39 |
| cihaz-ble-20261105-151510-481.bin | 54480 | 9 / 1099 | 245 / 1% | 0,10 | 0,01 / 0 / 0,02 | -868…2096 | 0,99 |
| cihaz-ble-20261106-101406-553.bin | 1251 | 8 / 518 | 251 / 0,3% | 0,76 | 0,06 / -0,16 / -0,18 | 1795…3040 | 0,03 |
| cihaz-ble-20261106-142516-568.bin | 39 | 7 / 12 | 250 / 0,3% | -0,36 | 0,12 / 0,22 / 0,20 | -269…-166 | 0,01 |
| cihaz-ble-20261106-142518-840.bin | 43 | 8 / 14 | 251 / 0,4% | -0,56 | 0,34 / 0,10 / 0,15 | -269…-182 | 0 |
| cihaz-ble-20261106-142521-049.bin | 6 | 7 / 10 | 251 / 0,4% | -0,59 | 0,22 / 0,39 / -0,79 | -237…-211 | 0,41 |
| cihaz-ble-20261106-142521-441.bin | 68 | 7 / 13 | 250 / 0,4% | -0,72 | -0,16 / 0,08 / 0,09 | -282…-108 | 0,05 |
| cihaz-ble-20261106-142525-104.bin | 4491 | 7 / 255 | 250 / 0,4% | -0,04 | 0 / 0,02 / 0 | -343…-93 | 0,00 |
| cihaz-ble-20261109-155225-404.bin | 1749 | 33 / 700 | 225 / 4,7% | 0,83 | 0,01 / 0,01 / 0,02 | -854…578 | 0,93 |
| cihaz-ble-20261109-160906-037.bin | 3956 | 27 / 254 | 256 / 0,3% | 0,29 | -0,02 / 0,09 / -0,04 | -99…217 | 0 |
| cihaz-ble-20261109-161614-336.bin | 6249 | 34 / 257 | 255 / 0,3% | 0,23 | 0 / 0,09 / -0,08 | -16…337 | 0,00 |
| cihaz-ble-20261110-110314-045.bin | 1330 | 7 / 254 | 253 / 0,4% | -0,15 | 0,01 / 0,02 / 0,02 | 99…274 | 0 |
| cihaz-ble-20261110-110600-137.bin | 39 | 7 / 10 | 251 / 0,3% | 0,49 | -0,32 / -0,05 / -0,02 | 364…453 | 0,04 |
| cihaz-ble-20261110-110610-601.bin | 8932 | 7 / 1428 | 251 / 5,7% | -1,89 | 0,18 / 0,01 / -0,07 | -357…4890 | 0,81 |
| cihaz-ble-20261110-123700-736.bin | 1762 | 7 / 17 | 279 / 0,4% | -0,16 | 0,02 / -0,01 / 0,01 | 461…939 | 0,00 |
| cihaz-ble-20261110-123849-305.bin | 4348 | 9 / 1633 | 250 / 9,9% | -0,85 | 0 / 0 / 0 | 88…4893 | 0,00 |
| cihaz-ble-20261110-125559-269.bin | 7513 | 7 / 978 | 250 / 2,5% | -0,47 | 0,10 / -0,01 / -0,04 | -269…5655 | 0,09 |
| cihaz-ble-20261110-142613-885.bin | 16699 | 7 / 1349 | 251 / 6,3% | -0,84 | 0,03 / 0 / -0,01 | -1757…4858 | 0,30 |
| cihaz-ble-20261111-075657-809.bin | 3921 | 7 / 252 | 276 / 0,3% | 0,25 | 0,01 / 0,01 / 0,03 | -2288…-2014 | 0,00 |
| cihaz-ble-20261111-100850-279.bin | 30736 | 7 / 364 | 248 / 1,1% | 0,44 | -0,01 / 0,06 / -0,08 | -732…766 | 0,02 |
| cihaz-ble-20261111-105506-837.bin | 6854 | 9 / 256 | 245 / 0,4% | 0,07 | 0,01 / 0,02 / 0 | -83…201 | 0 |
| cihaz-ble-20261113-124815-447.bin | 11261 | 8 / 1980 | 280 / 5,6% | -1,41 | -0,03 / 0 / -0,12 | -1511…3549 | 0,70 |
| cihaz-ble-20261114-084909-800.bin | 8884 | 8 / 1796 | 252 / 4,8% | -0,59 | 0,02 / -0,02 / -0,09 | -732…5039 | 0,63 |
| cihaz-ble-20261114-112651-450.bin | 11119 | 8 / 1153 | 277 / 1,9% | -5,75 | 0,14 / -0,02 / -0,03 | -1099…4011 | 0,00 |
| cihaz-ble-20261114-115431-241.bin | 1543 | 8 / 254 | 253 / 0,3% | 0,06 | -0,02 / 0,02 / 0,03 | -649…152 | 0,00 |
| cihaz-ble-20261114-131433-550.bin | 32684 | 9 / 2206 | 253 / 8,8% | -0,38 | 0 / 0,01 / -0,02 | -1883…5318 | 0,05 |
| cihaz-ble-20261114-134838-469.bin | 8806 | 8 / 603 | 252 / 0,5% | 0,45 | 0,02 / 0 / -0,02 | -1852…488 | 0,06 |
| cihaz-ble-20261114-135806-635.bin | 1425 | 8 / 256 | 251 / 0,3% | -0,14 | 0,02 / 0,02 / 0 | -94…127 | 0,00 |
| cihaz-ble-20261114-144658-577.bin | 22857 | 8 / 2918 | 251 / 3,6% | -2,20 | 0,01 / 0 / -0,03 | -1273…6270 | 0,34 |
| cihaz-ble-20261114-172744-210.bin | 37301 | 8 / 2223 | 253 / 5,7% | -0,17 | 0,02 / 0,02 / -0,03 | -2473…4029 | 0,27 |
| cihaz-ble-20261114-180447-437.bin | 7913 | 8 / 357 | 252 / 0,4% | 0,76 | 0,01 / 0,01 / -0,02 | -841…181 | 0,02 |
| cihaz-ble-20261115-111415-921.bin | 2037 | 9 / 1555 | 230 / 4,4% | 0 | 0,08 / 0,03 / -0,03 | -681…4040 | 0,23 |
| cihaz-ble-20261115-111744-238.bin | 8206 | 8 / 1622 | 277 / 9% | -1,01 | -0,01 / -0,03 / -0,11 | -1661…3566 | 0,80 |
| cihaz-ble-20261115-120500-640.bin | 45319 | 7 / 1288 | 251 / 5,6% | 0,10 | 0,04 / 0,05 / -0,02 | -5097…4707 | 0,36 |
| cihaz-ble-20261115-132143-859.bin | 16309 | 7 / 1464 | 277 / 1,8% | -1,14 | 0 / 0 / -0,01 | -6148…3599 | 0,73 |
| cihaz-ble-20261115-153432-317.bin | 5367 | 9 / 1001 | 250 / 2,6% | -1,59 | 0,05 / 0,02 / -0,04 | -2031…3597 | 0,29 |
| cihaz-ble-20261115-161539-102.bin | 13291 | 11 / 2993 | 249 / 8,6% | -1,72 | -0,02 / 0,04 / 0,08 | -7261…4812 | 0,33 |
| cihaz-ble-20261116-082324-469.bin | 4899 | 9 / 1679 | 255 / 8,9% | -1,02 | 0,02 / 0,04 / 0 | -1787…6033 | 0,31 |
| cihaz-ble-20261101-170458-326.bin | 0 | — / — | — / 0% | — | — / — / — | —…— | — |
| cihaz-ble-20261101-170533-097.bin | 0 | — / — | — / 0% | — | — / — / — | —…— | — |
| cihaz-ble-20261101-170720-965.bin | 0 | — / — | — / 0% | — | — / — / — | —…— | — |
| cihaz-ble-20261102-083621-848.bin | 0 | — / — | — / 0% | — | — / — / — | —…— | — |
| cihaz-ble-20261102-113346-402.bin | 0 | — / — | — / 0% | — | — / — / — | —…— | — |
| cihaz-ble-20261102-125925-528.bin | 0 | — / — | — / 0% | — | — / — / — | —…— | — |
| cihaz-ble-20261102-130018-575.bin | 0 | — / — | — / 0% | — | — / — / — | —…— | — |
| cihaz-ble-20261102-130046-404.bin | 0 | — / — | — / 0% | — | — / — / — | —…— | — |
| cihaz-ble-20261102-130136-419.bin | 0 | — / — | — / 0% | — | — / — / — | —…— | — |
| cihaz-ble-20261102-153815-638.bin | 0 | — / — | — / 0% | — | — / — / — | —…— | — |

## Kanal kanıtı (sınıflandırıcıyla aynı metrikler)

| Alan | İmza | Ölçülen kanıt |
|---|---|---|
| #1 | tanımsız | veri bu alanı adlandırmaya yetmiyor |
| #2 | dönen çift (konum değil) | çift |CV| %2 · yürüyüş ilerlemesi %0,1 · kapı: rotating/static/stuck/no-walk |
| #3 | dönen çift (konum değil) | çift |CV| %2 · yürüyüş ilerlemesi %0,1 · kapı: rotating/static/stuck/no-walk |
| #4 | manyetik (anomali) | |B| medyan 9 · zirve 10318 · oran 1113,1× |
| #5 | manyetik (anomali) | |B| medyan 9 · zirve 10318 · oran 1113,1× |
| #6 | manyetik (anomali) | |B| medyan 9 · zirve 10318 · oran 1113,1× |
| #7 | sabit büyüklüklü yön vektörü | üçlü büyüklük CV %2,5 · #4-#6 ile ortanca en büyük |r| 0,07 |
| #8 | sabit büyüklüklü yön vektörü | üçlü büyüklük CV %2,5 · #4-#6 ile ortanca en büyük |r| 0,07 |
| #9 | sabit büyüklüklü yön vektörü | üçlü büyüklük CV %2,5 · #4-#6 ile ortanca en büyük |r| 0,07 |
| #10 | Mıknatısa tepki veriyor (operatör gözlemi, kayıtla doğrulanmadı) | veri bu alanı adlandırmaya yetmiyor |
| #11 | sabit | her kayıtta 1 farklı değer |
| #12 | konum benzeri (kimlik yok) | X/Y ile R² 0,33 · kimlik için kontrollü kayıt gerekir |

## Ne ölçüldü, ne ÖLÇÜLMEDİ

- **#1 — tanımsız**: veri bu alanı adlandırmaya yetmiyor.
- **#2 — dönen çift (konum değil)**: çift |CV| %2 · yürüyüş ilerlemesi %0,1 · kapı: rotating/static/stuck/no-walk.
- **#3 — dönen çift (konum değil)**: çift |CV| %2 · yürüyüş ilerlemesi %0,1 · kapı: rotating/static/stuck/no-walk.
- **#4 — manyetik (anomali)**: |B| medyan 9 · zirve 10318 · oran 1113,1×.
- **#5 — manyetik (anomali)**: |B| medyan 9 · zirve 10318 · oran 1113,1×.
- **#6 — manyetik (anomali)**: |B| medyan 9 · zirve 10318 · oran 1113,1×.
- **#7 — sabit büyüklüklü yön vektörü**: üçlü büyüklük CV %2,5 · #4-#6 ile ortanca en büyük |r| 0,07.
- **#8 — sabit büyüklüklü yön vektörü**: üçlü büyüklük CV %2,5 · #4-#6 ile ortanca en büyük |r| 0,07.
- **#9 — sabit büyüklüklü yön vektörü**: üçlü büyüklük CV %2,5 · #4-#6 ile ortanca en büyük |r| 0,07.
- **#10 — Mıknatısa tepki veriyor (operatör gözlemi, kayıtla doğrulanmadı)**: kayıtlarda bu alanın anlamını belirleyecek bir mıknatıs kaydı yok; veri bu alanı adlandırmaya yetmiyor.
- **#11 — sabit**: her kayıtta 1 farklı değer.
- **#12 — konum benzeri (kimlik yok)**: X/Y ile R² 0,33 · kimlik için kontrollü kayıt gerekir.

## Sınır — adlandırma ve kontrollü kayıtların nedeni

`#2/#3` **konum değildir**; `#7-#9` **yüzey tarama veya cihaz konumu değildir**;
`#1`, `#10`, `#12` **tanımsız/kimliksiz** kalır. Hiçbir alan bu kayıtlarla
"cihaz konumu" diye adlandırılmaz. Alan adları firmware'de tanımlıdır ve
depoda belge yoktur; kimlik UYARAN altında ölçülür.

Pasif kayıt bir alanın **oynadığını** gösterir, **neden** oynadığını göstermez;
bu yüzden duruş, 90° çevirme, mıknatıs yaklaştırma, sabit kaydırma ve ısıtma
kontrollü kayıtları gerekir. Bunlar olmadan aynı hareketi yön, konum veya
gürültü de üretir — bu yüzden aşağıdaki beş uyaran ayrı ayrı kaydedilir.

## Alanı adlandırmanın tek dürüst yolu: kimlik testi

1. Cihaz masada dursun, 30 sn kaydet → **gürültü tabanı** (hangi alan oynuyor).
2. Cihazı 90° çevir, 20 sn kaydet → **yönle dönen** üçlü (pusula/manyetik) belli olur.
3. Mıknatısı 10 cm yaklaştır → **manyetik** kanal anında sıçrar.
4. Cihazı 1 m sabit hızla kaydır → konum/encoder alanı doğrusal artar.
5. Eliyle 30 sn ısıt → sıcaklık/drift kanalı yavaş kayar.

Bu beş kayıttan sonra `node scripts/deviceFieldAudit.mjs` aynı alanları karşılaştırır ve
kimlik **ölçümle** yazılır (uydurma ad yok).
