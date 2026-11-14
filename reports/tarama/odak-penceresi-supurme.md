# Odak penceresi — pay/asgari süpürmesi (P2)

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Zincir: aynı üretim zinciri (`prepareFocusRecord` ızgarayı BİR KEZ kurar; adaylar yalnız pencereyi değiştirir)
- Hassasiyet: %50 · üretim ayarı: pay 2 · asgari 3
- Adaylar: pay 0/1/2/3/4/6 × asgari 1/3/5/7 = 24
- Kazanç ölçütü (ölçümden önce yazıldı): aday üretimden çok koşumda yenmeli; pencere ≥2× büyürse kazanç "odak" değil "bağlam" sayılır; kazanç komşu adaylarda tekrarlamalı (tek sıçrama gürültüdür).
- Ölçüm: 2026-11-10T14:19:43.047Z

## Aday tablosu

| pay | asgari | ölçülen | kontrolü yenen | pay % | odak tespit | kontrol tespit | pencerede medyan hücre |
|---|---|---|---|---|---|---|---|
| 0 | 1 | 4 | 0 | %0 | 0 | 1 | 9.5 |
| 0 | 3 | 4 | 1 | %25 | 1 | 1 | 25.5 |
| 0 | 5 | 4 | 0 | %0 | 0 | 2 | 45 |
| 0 | 7 | 4 | 1 | %25 | 3 | 3 | 70 |
| 1 | 1 | 4 | 0 | %0 | 1 | 1 | 15 |
| 1 | 3 | 4 | 1 | %25 | 1 | 0 | 31.5 |
| 1 | 5 | 4 | 0 | %0 | 0 | 0 | 52.5 |
| 1 | 7 | 4 | 1 | %25 | 2 | 3 | 77 |
| 2 | 1 | 4 | 2 | %50 | 3 | 1 | 22.5 |
| 2 | 3 | 4 | 1 | %25 | 2 | 3 | 39.5 |
| 2 | 5 | 4 | 0 | %0 | 0 | 2 | 62.5 |
| 2 | 7 | 4 | 0 | %0 | 2 | 4 | 87.5 |
| 3 | 1 | 4 | 2 | %50 | 3 | 1 | 37.5 |
| 3 | 3 | 4 | 2 | %50 | 3 | 1 | 51 |
| 3 | 5 | 4 | 0 | %0 | 0 | 1 | 72.5 |
| 3 | 7 | 4 | 2 | %50 | 3 | 1 | 101.5 |
| 4 | 1 | 4 | 2 | %50 | 4 | 3 | 57 |
| 4 | 3 | 4 | 1 | %25 | 3 | 3 | 64.5 |
| 4 | 5 | 4 | 0 | %0 | 0 | 3 | 85.5 |
| 4 | 7 | 4 | 1 | %25 | 4 | 5 | 115.5 |
| 6 | 1 | 4 | 1 | %25 | 3 | 3 | 108 |
| 6 | 3 | 4 | 1 | %25 | 3 | 3 | 108 |
| 6 | 5 | 4 | 1 | %25 | 3 | 3 | 122.5 |
| 6 | 7 | 4 | 3 | %75 | 6 | 3 | 147.5 |

## Kayıt başına aday satırları

| kayıt | pay | asgari | pencere hücre | odak tespit | kontrol tespit | kontrolü yendi |
|---|---|---|---|---|---|---|
| cihaz-ble-20261110-125559-269.bin | 0 | 1 | 39 | 0 | 1 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 0 | 3 | 39 | 0 | 1 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 0 | 5 | 65 | 0 | 1 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 0 | 7 | 91 | 1 | 1 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 1 | 1 | 75 | 0 | 0 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 1 | 3 | 75 | 0 | 0 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 1 | 5 | 75 | 0 | 0 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 1 | 7 | 105 | 0 | 0 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 2 | 1 | 119 | 0 | 0 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 2 | 3 | 119 | 0 | 0 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 2 | 5 | 119 | 0 | 0 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 2 | 7 | 119 | 0 | 0 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 3 | 1 | 171 | 0 | 0 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 3 | 3 | 171 | 0 | 0 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 3 | 5 | 171 | 0 | 0 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 3 | 7 | 171 | 0 | 0 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 4 | 1 | 231 | 0 | 0 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 4 | 3 | 231 | 0 | 0 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 4 | 5 | 231 | 0 | 0 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 4 | 7 | 231 | 0 | 0 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 6 | 1 | 375 | 0 | 1 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 6 | 3 | 375 | 0 | 1 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 6 | 5 | 375 | 0 | 1 | ✗ |
| cihaz-ble-20261110-125559-269.bin | 6 | 7 | 375 | 0 | 1 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 0 | 1 | 6 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 0 | 3 | 9 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 0 | 5 | 25 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 0 | 7 | 49 | 0 | 2 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 1 | 1 | 15 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 1 | 3 | 15 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 1 | 5 | 25 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 1 | 7 | 49 | 0 | 2 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 2 | 1 | 28 | 0 | 1 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 2 | 3 | 28 | 0 | 1 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 2 | 5 | 35 | 0 | 1 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 2 | 7 | 49 | 0 | 2 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 3 | 1 | 45 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 3 | 3 | 45 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 3 | 5 | 45 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 3 | 7 | 63 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 4 | 1 | 66 | 0 | 2 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 4 | 3 | 66 | 0 | 2 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 4 | 5 | 66 | 0 | 2 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 4 | 7 | 77 | 0 | 1 | ✗ |
| cihaz-ble-20261110-123849-305.bin | 6 | 1 | 120 | 2 | 1 | ✓ |
| cihaz-ble-20261110-123849-305.bin | 6 | 3 | 120 | 2 | 1 | ✓ |
| cihaz-ble-20261110-123849-305.bin | 6 | 5 | 120 | 2 | 1 | ✓ |
| cihaz-ble-20261110-123849-305.bin | 6 | 7 | 120 | 2 | 1 | ✓ |
| cihaz-ble-20261110-123700-736.bin | 0 | 1 | 4 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123700-736.bin | 0 | 3 | 12 | 1 | 0 | ✓ |
| cihaz-ble-20261110-123700-736.bin | 0 | 5 | 25 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123700-736.bin | 0 | 7 | 49 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123700-736.bin | 1 | 1 | 6 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123700-736.bin | 1 | 3 | 18 | 1 | 0 | ✓ |
| cihaz-ble-20261110-123700-736.bin | 1 | 5 | 30 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123700-736.bin | 1 | 7 | 49 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123700-736.bin | 2 | 1 | 16 | 2 | 0 | ✓ |
| cihaz-ble-20261110-123700-736.bin | 2 | 3 | 24 | 2 | 1 | ✓ |
| cihaz-ble-20261110-123700-736.bin | 2 | 5 | 40 | 0 | 1 | ✗ |
| cihaz-ble-20261110-123700-736.bin | 2 | 7 | 56 | 0 | 0 | ✗ |
| cihaz-ble-20261110-123700-736.bin | 3 | 1 | 30 | 2 | 1 | ✓ |
| cihaz-ble-20261110-123700-736.bin | 3 | 3 | 30 | 2 | 1 | ✓ |
| cihaz-ble-20261110-123700-736.bin | 3 | 5 | 50 | 0 | 1 | ✗ |
| cihaz-ble-20261110-123700-736.bin | 3 | 7 | 70 | 1 | 0 | ✓ |
| cihaz-ble-20261110-123700-736.bin | 4 | 1 | 48 | 3 | 1 | ✓ |
| cihaz-ble-20261110-123700-736.bin | 4 | 3 | 48 | 3 | 1 | ✓ |
| cihaz-ble-20261110-123700-736.bin | 4 | 5 | 60 | 0 | 1 | ✗ |
| cihaz-ble-20261110-123700-736.bin | 4 | 7 | 84 | 1 | 0 | ✓ |
| cihaz-ble-20261110-123700-736.bin | 6 | 1 | 96 | 1 | 1 | ✗ |
| cihaz-ble-20261110-123700-736.bin | 6 | 3 | 96 | 1 | 1 | ✗ |
| cihaz-ble-20261110-123700-736.bin | 6 | 5 | 96 | 1 | 1 | ✗ |
| cihaz-ble-20261110-123700-736.bin | 6 | 7 | 112 | 1 | 0 | ✓ |
| cihaz-ble-20261110-110610-601.bin | 0 | 1 | 13 | 0 | 0 | ✗ |
| cihaz-ble-20261110-110610-601.bin | 0 | 3 | 39 | 0 | 0 | ✗ |
| cihaz-ble-20261110-110610-601.bin | 0 | 5 | 65 | 0 | 1 | ✗ |
| cihaz-ble-20261110-110610-601.bin | 0 | 7 | 91 | 2 | 0 | ✓ |
| cihaz-ble-20261110-110610-601.bin | 1 | 1 | 15 | 1 | 1 | ✗ |
| cihaz-ble-20261110-110610-601.bin | 1 | 3 | 45 | 0 | 0 | ✗ |
| cihaz-ble-20261110-110610-601.bin | 1 | 5 | 75 | 0 | 0 | ✗ |
| cihaz-ble-20261110-110610-601.bin | 1 | 7 | 105 | 2 | 1 | ✓ |
| cihaz-ble-20261110-110610-601.bin | 2 | 1 | 17 | 1 | 0 | ✓ |
| cihaz-ble-20261110-110610-601.bin | 2 | 3 | 51 | 0 | 1 | ✗ |
| cihaz-ble-20261110-110610-601.bin | 2 | 5 | 85 | 0 | 0 | ✗ |
| cihaz-ble-20261110-110610-601.bin | 2 | 7 | 119 | 2 | 2 | ✗ |
| cihaz-ble-20261110-110610-601.bin | 3 | 1 | 19 | 1 | 0 | ✓ |
| cihaz-ble-20261110-110610-601.bin | 3 | 3 | 57 | 1 | 0 | ✓ |
| cihaz-ble-20261110-110610-601.bin | 3 | 5 | 95 | 0 | 0 | ✗ |
| cihaz-ble-20261110-110610-601.bin | 3 | 7 | 133 | 2 | 1 | ✓ |
| cihaz-ble-20261110-110610-601.bin | 4 | 1 | 21 | 1 | 0 | ✓ |
| cihaz-ble-20261110-110610-601.bin | 4 | 3 | 63 | 0 | 0 | ✗ |
| cihaz-ble-20261110-110610-601.bin | 4 | 5 | 105 | 0 | 0 | ✗ |
| cihaz-ble-20261110-110610-601.bin | 4 | 7 | 147 | 3 | 4 | ✗ |
| cihaz-ble-20261110-110610-601.bin | 6 | 1 | 25 | 0 | 0 | ✗ |
| cihaz-ble-20261110-110610-601.bin | 6 | 3 | 75 | 0 | 0 | ✗ |
| cihaz-ble-20261110-110610-601.bin | 6 | 5 | 125 | 0 | 0 | ✗ |
| cihaz-ble-20261110-110610-601.bin | 6 | 7 | 175 | 3 | 1 | ✓ |
| cihaz-ble-20261110-110600-137.bin | — | — | — | — | — | ölçülmüş hedef yok (pencere kurulamadı) |
| cihaz-ble-20261110-110314-045.bin | — | — | — | — | — | ölçülmüş hedef yok (pencere kurulamadı) |

## Sonuç (ölçülen sayıdan türetildi)

- üretim ayarı korundu (pay 2 · asgari 3): 1/4 · aday pay 6·asgari 7 nominal 3/4 göründü ama pencere 3.73× büyük (medyan 39.5→147.5 hücre) — kazanç odak değil bağlam; komşu adaylarda tekrar yok (komşu en iyi 1/4)

## Sınırlar (hüküm değil)

- Pencere hücre cinsindendir: canlı haritada hücre tarama sırasıdır, metre iddiası yoktur.
- Kontrol aynı pencere ve aynı ızgaradır; yalnız hücre DEĞERLERİ karıştırılır.
- Ölçülemeyen aday satırı paydaya GİRMEZ; "ölçülemedi" hüküm değildir.
- Tespitler nesne kanıtı değildir; bu ölçüm yalnız pencere ayrıntısını sınar.
