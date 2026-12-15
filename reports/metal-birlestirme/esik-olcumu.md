# Metal birleştirme — boşluk eşiği ölçümü (gerçek kayıtlar)

<!-- AUTO:s0 -->
Koşum: 2026-12-13T16:31:02.628Z · klasör: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Kayıt: 12 · metal tespiti: 63 · en az iki metal: 7 · duyarlılık %50
<!-- /AUTO:s0 -->

## Yöntem

<!-- AUTO:s1 -->
- Zincir üretimin kendisidir: kayıt → |B| → sıra ızgarası → canlı ızgara → `analyzeLiveCells` → `mergeMetalDetections`.
- Donatı ağı = kayıttaki EN BÜYÜK metal öbeği (3 hücre adayında).
- Eşik alt sınırı: ağı tek parça yapan en büyük bağ boşluğu (`maxIntra`).
- Eşik üst sınırı: ağ dışındaki en yakın metale boşluk (`minInter`).
- Aday (0,5 · 1 · 1,5 · 2 · 3 hücre) bu aralıkta olmalı; aralıktaki EN KÜÇÜK aday seçilir.
- Aralık ölçülemeyen koşum oy vermez; hiçbir koşum vermezse eşik DEĞİŞMEZ.
<!-- /AUTO:s1 -->

## Eşik adayları

<!-- AUTO:s2 -->
| Kayıt | Metal | Adım m | Boşluk p50 | 0,5 h: öbek/giren/en büyük | 1 h | 1,5 h | 2 h | 3 h |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cihaz-ble-20261213-151136-374.bin | 10 | 0.967 | 12.56 | 0/0/0 | 0/0/0 | 0/0/0 | 2/4/2 | 2/5/3 |
| cihaz-ble-20261213-151054-207.bin | 4 | 0.952 | — | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 |
| cihaz-ble-20261213-150750-122.bin | 5 | 0.948 | 10.79 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 1/2/2 |
| cihaz-ble-20261213-150632-102.bin | 9 | 0.948 | 13.01 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 |
| cihaz-ble-20261213-150202-124.bin | 15 | 0.976 | 15.98 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 1/2/2 |
| cihaz-ble-20261213-150108-268.bin | 10 | 0.972 | 10.01 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 |
| cihaz-ble-20261213-150009-236.bin | 8 | 0.953 | 14.05 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 |
<!-- /AUTO:s2 -->

## Aday toplamları (en az iki metalli koşumlar)

<!-- AUTO:s3 -->
| Eşik | Öbek | Öbeğe giren metal | En büyük öbek |
| --- | --- | --- | --- |
| 0.5 hücre | 0 | 0 | 0 |
| 1 hücre | 0 | 0 | 0 |
| 1.5 hücre | 0 | 0 | 0 |
| 2 hücre | 2 | 4 | 2 |
| 3 hücre | 4 | 9 | 3 |
<!-- /AUTO:s3 -->

## Donatı ağı sınırı

<!-- AUTO:s4 -->
| Kayıt | Ağ üyesi | maxIntra (m) | minInter (m) | Seçilen (hücre) |
| --- | --- | --- | --- | --- |
| cihaz-ble-20261213-151136-374.bin | 3 | 2.9 | 7.73 | 3 |
| cihaz-ble-20261213-150750-122.bin | 2 | 2 | 2.99 | 3 |
| cihaz-ble-20261213-150202-124.bin | 2 | 2.77 | 14.47 | 3 |

**Karar: eşik 3 hücre (≈ 2.91 m).** Ağ koşumu (≥3 üye) ve iki sınırı ölçülen: 1 · oy: 3 · ağ koşumu: 1

Önceki üretim eşiği 1 hücreydi. Ölçüm 3 hücreyi seçti; üretim eşiği 3 hücre. Veri, üretimdeki sayıyı doğruladı.
<!-- /AUTO:s4 -->

## Sınırlar

<!-- AUTO:s5 -->
- Donatı ağı ÖLÇÜLEN metal tespitlerinden tanımlanır; kayıtta bilinen bir donatı ağı etiketi yoktur.
- Hücre adımı kaydın çerçevesinden gelir; kayıtlar arasında değişir (0,9–1,1 m ölçüldü).
- Eşik yalnız komşu metal öbeklerini birleştirir; metal sınıfı/parlaklık hükmü vermez.
<!-- /AUTO:s5 -->
