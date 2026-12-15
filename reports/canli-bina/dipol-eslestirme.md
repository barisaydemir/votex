# Dipol eşleştirme — gerçek kayıtlarda etki

<!-- AUTO:s0 -->
Kaynak: `C:\Users\cpbar\AppData\Roaming\Votex\recordings` · 739/740 kayıt · hassasiyet %50 · üretici: `scripts/dipolePairingProbe.mjs`
<!-- /AUTO:s0 -->

## Operatörün gördüğü negatif tespitler

<!-- AUTO:s1 -->
| | gerçek | kontrol (karıştırılmış) |
|---|---|---|
| metal | 2814 | 2208 |
| negatif tespit — eşleştirme KAPALI | 1253 | 1787 |
| negatif tespit — eşleştirme AÇIK | 1199 | 1752 |
| metale bağlanan kanat | 72 | 35 |
| kanadı olan kayıt | 69 | 31 |
<!-- /AUTO:s1 -->

## Kanat türü (eşleştirme olmasa ne çizilirdi)

<!-- AUTO:s2 -->
| tür | gerçek | kontrol |
|---|---|---|
| trace | 72 | 35 |
<!-- /AUTO:s2 -->

## Kanat genlik oranı (kanat düşüşü / metal yükselişi)

<!-- AUTO:s3 -->
| | p10 | p50 | p90 |
|---|---|---|---|
| gerçek | 0,40 | 0,62 | 0,86 |
| kontrol | 0,21 | 0,65 | 0,88 |
<!-- /AUTO:s3 -->

## Kanat yönü (metal → kanat; 0° = çerçeve +z)

<!-- AUTO:s4 -->
| | n | R (0 dağınık · 1 tek yön) | ortalama yön | 0° | 45° | 90° | 135° | 180° | 225° | 270° | 315° |
|---|---|---|---|---|---|---|---|---|---|---|---|
| gerçek | 72 | 0,10 | 207° | 8 | 8 | 7 | 9 | 12 | 11 | 8 | 9 |
| kontrol | 35 | 0,01 | 166° | 5 | 1 | 5 | 6 | 6 | 2 | 2 | 8 |
<!-- /AUTO:s4 -->

## Tanı — her metalin en yakın negatif komşusu

<!-- AUTO:s5 -->
| | metal (komşulu) | boşluk ≤ 1 hücre | ≤ 3 hücre | oran ≤ 1 (≤1 hücrede) | alan ≤ 3× (≤1 hücrede) | boşluk p50 (hücre) | oran p50 |
|---|---|---|---|---|---|---|---|
| gerçek | 3473 | 186 | 534 | 101 | 120 | 9,4 | 0,93 |
| kontrol | 956 | 109 | 237 | 62 | 56 | 7,9 | 0,89 |
<!-- /AUTO:s5 -->

## Sınırlar

<!-- AUTO:s6 -->
- Yer gerçeği yok: kanadın gerçekten metalin dipol kanadı olduğu bu ölçümle KANITLANMAZ; ölçülen, kuralın kaç negatif tespiti ayırdığı ve bunun karıştırılmış kontrolden farkıdır.
- Çerçeve her kayıtta kuzeye hizalı değil (pusula montaj işareti kalibre edilmedi); yön toplanması bu yüzden zayıflayabilir.
- Kural yön koşulu kullanmaz; yalnız bitişiklik, genlik oranı ve alan oranı.
<!-- /AUTO:s6 -->
