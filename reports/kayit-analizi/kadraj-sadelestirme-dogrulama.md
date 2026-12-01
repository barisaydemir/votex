# Kadraj sadeleştirmesi — tüm gerçek kayıtlar üzerinde davranış kanıtı

Tarih: 1 Aralık 2026 · sürüm **0.4.736 (değişmedi)** · kayıt: **182** (`%APPDATA%\Votex\recordings`)

## Ne kanıtlandı

- Sadeleştirme **öncesi** kod (`v0.4.735`: `viewFit.js`, `liveSurface.js`, sonda) ile **sonrası** kod (`HEAD` = 0.4.736) aynı sondadan **dosya başına tek koşuyla** geçirildi: 182 dosya × iki kod kümesi.
- Karşılaştırılan ölçüm anahtarı: **775** (ızgara · prob-radar · görünüm açısı/aspekt başına refit öncesi-sonrası kutu ve kategori dağılımı · kilit-en-kötü).
- **Fark: 0.** Her dosyada kadraj içi köşe sayısı/oranı, refit uygulanıp uygulanmadığı ve kamera hareketi önce/sonra birebir aynı.
- Sonda çökmesi yok, `NaN` yok (182 log tarandı: 0 eşleşme). Her koşum kendi süreciyle tamamlandı.

## Ölçüm yöntemi

```
APPDATA=<tmp>/Votex/recordings VOTEX_LIVE_CONTENT_AUDIT=1 VOTEX_LIVE_CONTENT_LIMIT=1000 \
  npx vitest run scripts/liveContentFramingProbe.test.js --testTimeout=7200000   # dosya başına
```

- Sondanın iki testi ilk hatada durduğu için tek koşuda tüm dosyalar ölçülemiyordu; her kayıt **tek başına** (tek dosyalık geçici `APPDATA`) koşuldu → 182/182 kapsam.
- Önce/sonra koşuları aynı geçici dizin düzeninde, aynı Node/vitest ile yapıldı; kayıtlar depodan kopyalandı, üzerlerine yazılmadı.

## Özet sayılar

| sınıf | dosya |
|---|---:|
| toplam kayıt | 182 |
| kadraj ölçümü alınan (ızgara + prob-radar) | 127 |
| **tam yeşil (kadraj içi = kadraj toplam, refit beklendiği gibi)** | **95** |
| işlenebilir hücresi olmayan kayıt (ölçüm yok) | 17 |
| 60 m aykırı süzüldü → büyüme/refit yok | 36 |
| kadraj dışı köşe: `frameOutline` (fitExclude süs çizgisi) | 27 |
| kadraj dışı köşe: kilit (prob/gövde) | 5 |
| refit sonrası cihaz işareti dışarıda | 2 |

Sapmaların **tamamı sadeleştirme öncesinde de aynı**; hiçbiri sadeleştirmeden kaynaklanmıyor (aşağıdaki sınıf açıklamaları önce/sonra birebir aynı sayılarla).

## Sapma sınıfları ve kök neden

### 1) İşlenebilir hücresi olmayan kayıtlar — 17 dosya

Sonda test-1'i `expect(cells.length).toBeGreaterThan(0)` (satır 170) ile düşüyor: kayıtta konum kapısından geçen hücre **yok** (test-2 aynı dosyada geçiyor, `detections: 0`). Kadraj hatası değil, kaydın veri özelliği; ölçülecek içerik yok.

### 2) Tek aykırı süzüldü → refit yok — 36 dosya

Sonda 60 m uzağa bir aykırı kutu koyup `refitIfContentChanged`ın `true` dönmesini bekliyor. Bu kayıtlarda `OUTLIER_P95_FACTOR`/`OUTLIER_MAX_SHARE` süzgeci aykırıyı **dışarıda bırakıyor** → içerik kutusu büyümüyor → refit `false`, kamera 0 m hareket ediyor, içerik 48/48 kadrajda. Ürün davranışı sözleşmeye uygun; sondaki beklenti koşulsuz `true` olduğu için kırmızı.

### 3) `frameOutline` köşeleri kadraj dışında — 27 dosya

Ölçülen alanın sınır çizgisi `userData.fitExclude` taşır (0.4.548 kararı: süs çizgisi kadraj girdisi değil). Sonda "çizilen her şey kadrajda mı" dediği için bu 8 köşeyi de sayıyor; eğik bakışta 4'ü (bazı kayıtlarda 8'i) ister istemez dışarıda kalıyor. Fark yalnız bu kategoride: diğer tüm kategoriler (zemin, yüzey, gövdeler, cihaz işareti, prob) **tam**.

### 4) Kilit (radar hedefine kilit) sonrası dışarıda kalan köşeler — 5 dosya

Kilit, kamerayı seçilen hedefe daralttığı için sahnedeki diğer gövdelerin/ızgara noktalarının bir kısmı çerçeve dışında kalıyor (ör. `probe 42/48`, `structures 1332/1376`). Bu kilit özelliğinin tanımı; sonda tüm içeriğin içeride kalmasını bekliyor.

### 5) Refit sonrası cihaz işareti dışarıda — 2 dosya

1.413 ve 1.8 en-boy oranında refit kamera 9,3 m / 14,4 m kaydırıyor; zemin+yüzey+gövdeler tam içerideyken `liveLastPoint` (son ölçüm = operatörün kendi noktası) 0/24 ile dışarıda kalıyor (`maxAbsX` 1,169 / 1,145). Yani refit kutusunu yüzey+gövdeler kuruyor, işaret kutunun dışına düşebiliyor. Önce/sonra aynı.

## Dosya bazında sonuç (182 kayıt)

| # | kayıt | hücre | ızgara (iç/toplam) | prob-radar (iç/toplam) | refit @1,413 | kilit-en-kötü | not |
|---:|---|---:|---|---|---|---|---|
| 1 | 20261021-145804-380 | 534 | 1048/1048 (%100) | 1124/1128 (%100) | 1048/1048 (%100) | — | frameOutline 4/8 |
| 2 | 20261021-150159-582 | 1064 | 664/664 (%100) | 744/744 (%100) | 664/664 (%100) | 752/752 (%100) | — |
| 3 | 20261024-152710-967 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 4 | 20261024-152740-682 | 241 | 376/376 (%100) | 456/456 (%100) | 376/376 (%100) | 464/464 (%100) | — |
| 5 | 20261024-152847-251 | — | — | — | 2832/2832 (%100) | — | refit sonrası köşe dışarıda · @1.8 deviceMark 0/24 |
| 6 | 20261025-102313-329 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 7 | 20261025-111500-311 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 8 | 20261025-111538-986 | 129 | 1240/1240 (%100) | 1312/1312 (%100) | 1240/1240 (%100) | 1320/1320 (%100) | — |
| 9 | 20261025-113624-846 | 734 | 1376/1376 (%100) | 1454/1456 (%100) | 1376/1376 (%100) | — | frameOutline 6/8 |
| 10 | 20261025-123347-990 | 90 | 200/200 (%100) | 272/272 (%100) | 200/200 (%100) | 272/272 (%100) | — |
| 11 | 20261027-103132-021 | 102 | 1056/1056 (%100) | 1124/1128 (%100) | 1056/1056 (%100) | — | frameOutline 4/8 |
| 12 | 20261027-105444-442 | 383 | 872/872 (%100) | 952/952 (%100) | 872/872 (%100) | 952/952 (%100) | — |
| 13 | 20261029-082305-975 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 14 | 20261029-103318-171 | 3199 | 1888/1888 (%100) | 1968/1968 (%100) | 1888/1888 (%100) | 1968/1968 (%100) | — |
| 15 | 20261029-103915-256 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 16 | 20261029-104841-255 | 75 | 168/168 (%100) | 240/240 (%100) | 168/168 (%100) | 240/240 (%100) | — |
| 17 | 20261029-105553-541 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 18 | 20261029-110030-677 | 318 | 336/336 (%100) | 416/416 (%100) | 336/336 (%100) | 424/424 (%100) | — |
| 19 | 20261029-110643-675 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 20 | 20261029-162111-136 | 62 | 208/208 (%100) | 280/280 (%100) | 208/208 (%100) | 280/280 (%100) | — |
| 21 | 20261030-082516-393 | — | — | — | refit yok · 128/128 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 22 | 20261031-125042-285 | 73 | 264/264 (%100) | 344/344 (%100) | 264/264 (%100) | 348/352 (%99) | probe 44/48 |
| 23 | 20261102-142808-809 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 24 | 20261104-121454-428 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 25 | 20261104-132631-315 | 109 | 624/624 (%100) | 694/696 (%100) | 624/624 (%100) | — | frameOutline 6/8 |
| 26 | 20261104-143206-999 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 27 | 20261104-145338-560 | 245 | 992/992 (%100) | 1072/1072 (%100) | 992/992 (%100) | 1078/1080 (%100) | probe 46/48 |
| 28 | 20261104-145710-720 | 107 | 352/352 (%100) | 422/424 (%100) | 352/352 (%100) | — | frameOutline 6/8 |
| 29 | 20261104-161306-264 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 30 | 20261105-093154-591 | 186 | 1304/1304 (%100) | 1368/1376 (%99) | 1304/1304 (%100) | — | frameOutline 0/8 |
| 31 | 20261105-101935-427 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 32 | 20261105-143212-892 | — | — | — | refit yok · 152/152 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 33 | 20261105-151510-481 | 29 | 88/88 (%100) | 160/160 (%100) | 88/88 (%100) | 160/160 (%100) | — |
| 34 | 20261106-101406-553 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 35 | 20261106-142516-568 | 39 | 184/184 (%100) | 264/264 (%100) | 184/184 (%100) | 272/272 (%100) | — |
| 36 | 20261106-142518-840 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 37 | 20261106-142521-049 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 38 | 20261106-142521-441 | 68 | 160/160 (%100) | 240/240 (%100) | 160/160 (%100) | 248/248 (%100) | — |
| 39 | 20261106-142525-104 | 4425 | 8160/8160 (%100) | 8240/8240 (%100) | 8160/8160 (%100) | 8240/8240 (%100) | — |
| 40 | 20261109-155225-404 | — | — | — | refit yok · 88/88 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 41 | 20261109-160906-037 | 3831 | 6760/6760 (%100) | 6840/6840 (%100) | 6760/6760 (%100) | 6840/6840 (%100) | — |
| 42 | 20261109-161614-336 | 6249 | 9456/9456 (%100) | 9536/9536 (%100) | 9456/9456 (%100) | 9536/9536 (%100) | — |
| 43 | 20261110-110314-045 | 1294 | 2848/2848 (%100) | 2928/2928 (%100) | 2848/2848 (%100) | 2936/2936 (%100) | — |
| 44 | 20261110-110600-137 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 45 | 20261110-110610-601 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 46 | 20261110-123700-736 | 1679 | 3632/3632 (%100) | 3712/3712 (%100) | 3632/3632 (%100) | 3720/3720 (%100) | — |
| 47 | 20261110-123849-305 | 53 | 336/336 (%100) | 408/408 (%100) | 336/336 (%100) | 416/416 (%100) | — |
| 48 | 20261110-125559-269 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 49 | 20261110-142613-885 | 78 | 296/296 (%100) | 364/368 (%99) | 296/296 (%100) | — | frameOutline 4/8 |
| 50 | 20261111-075657-809 | 3797 | 5488/5488 (%100) | 5568/5568 (%100) | 5488/5488 (%100) | 5568/5568 (%100) | — |
| 51 | 20261111-100850-279 | 9216 | 9584/9584 (%100) | 9664/9664 (%100) | 9584/9584 (%100) | 9664/9664 (%100) | — |
| 52 | 20261111-105506-837 | 6854 | 11416/11416 (%100) | 11496/11496 (%100) | 11416/11416 (%100) | 11496/11496 (%100) | — |
| 53 | 20261113-124815-447 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 54 | 20261114-084909-800 | 54 | 312/312 (%100) | 384/384 (%100) | 312/312 (%100) | 384/384 (%100) | — |
| 55 | 20261114-112651-450 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 56 | 20261114-115431-241 | 1504 | 4232/4232 (%100) | 4312/4312 (%100) | 4232/4232 (%100) | 4320/4320 (%100) | — |
| 57 | 20261114-131433-550 | — | — | — | refit yok · 88/88 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 58 | 20261114-134838-469 | 8619 | 2616/2616 (%100) | 2696/2696 (%100) | 2616/2616 (%100) | 2696/2696 (%100) | — |
| 59 | 20261114-135806-635 | 1351 | 2704/2704 (%100) | 2784/2784 (%100) | 2704/2704 (%100) | 2792/2792 (%100) | — |
| 60 | 20261114-144658-577 | 113 | 224/224 (%100) | 292/296 (%99) | 224/224 (%100) | — | frameOutline 4/8 |
| 61 | 20261114-172744-210 | 69 | 264/264 (%100) | 336/336 (%100) | 264/264 (%100) | 336/336 (%100) | — |
| 62 | 20261114-180447-437 | 7736 | 7760/7760 (%100) | 7840/7840 (%100) | 7760/7760 (%100) | 7840/7840 (%100) | — |
| 63 | 20261115-111415-921 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 64 | 20261115-111744-238 | 62 | 240/240 (%100) | 312/312 (%100) | 240/240 (%100) | 312/312 (%100) | — |
| 65 | 20261115-120500-640 | 93 | 232/232 (%100) | 300/304 (%99) | 232/232 (%100) | — | frameOutline 4/8 |
| 66 | 20261115-132143-859 | — | — | — | refit yok · 192/192 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 67 | 20261115-153432-317 | 42 | 200/200 (%100) | 272/272 (%100) | 200/200 (%100) | 272/272 (%100) | — |
| 68 | 20261115-161539-102 | 211 | 208/208 (%100) | 288/288 (%100) | 208/208 (%100) | 296/296 (%100) | — |
| 69 | 20261116-082324-469 | 86 | 416/416 (%100) | 484/488 (%99) | 416/416 (%100) | — | frameOutline 4/8 |
| 70 | 20261116-084559-778 | — | — | — | refit yok · 80/80 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 71 | 20261116-091254-132 | 53 | 128/128 (%100) | 200/200 (%100) | 128/128 (%100) | 200/200 (%100) | — |
| 72 | 20261116-092041-388 | 48 | 240/240 (%100) | 312/312 (%100) | 240/240 (%100) | 312/312 (%100) | — |
| 73 | 20261116-101108-466 | 222 | 472/472 (%100) | 552/552 (%100) | 472/472 (%100) | 552/552 (%100) | — |
| 74 | 20261116-103610-051 | 9216 | 22544/22544 (%100) | 22624/22624 (%100) | 22544/22544 (%100) | 22624/22624 (%100) | — |
| 75 | 20261116-110704-298 | — | — | — | refit yok · 152/152 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 76 | 20261116-113127-051 | 9216 | 18080/18080 (%100) | 18160/18160 (%100) | 18080/18080 (%100) | 18160/18160 (%100) | — |
| 77 | 20261116-114655-179 | 2166 | 5096/5096 (%100) | 5176/5176 (%100) | 5096/5096 (%100) | 5184/5184 (%100) | — |
| 78 | 20261116-123539-081 | 96 | 784/784 (%100) | 852/856 (%100) | 784/784 (%100) | — | frameOutline 4/8 |
| 79 | 20261116-124116-034 | — | — | — | refit yok · 80/80 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 80 | 20261116-124903-211 | — | — | — | refit yok · 336/336 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 81 | 20261116-131058-331 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 82 | 20261116-141913-498 | 34 | 160/160 (%100) | 232/232 (%100) | 160/160 (%100) | 232/232 (%100) | — |
| 83 | 20261116-154107-007 | 109 | 168/168 (%100) | 236/240 (%98) | 168/168 (%100) | — | frameOutline 4/8 |
| 84 | 20261116-160256-727 | 244 | 1016/1016 (%100) | 1096/1096 (%100) | 1016/1016 (%100) | 1104/1104 (%100) | — |
| 85 | 20261116-160428-959 | 228 | 448/448 (%100) | 524/528 (%99) | 448/448 (%100) | — | frameOutline 4/8 |
| 86 | 20261116-164723-670 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 87 | 20261117-094054-402 | — | — | — | refit yok · 160/160 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 88 | 20261117-104526-281 | 255 | 328/328 (%100) | 408/408 (%100) | 328/328 (%100) | 416/416 (%100) | — |
| 89 | 20261117-110904-910 | 169 | 312/312 (%100) | 388/392 (%99) | 312/312 (%100) | — | frameOutline 4/8 |
| 90 | 20261117-115605-250 | 221 | 512/512 (%100) | 592/592 (%100) | 512/512 (%100) | 600/600 (%100) | — |
| 91 | 20261117-121503-946 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 92 | 20261117-121801-511 | — | — | — | refit yok · 112/112 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 93 | 20261117-135432-791 | 98 | 128/128 (%100) | 196/200 (%98) | 128/128 (%100) | — | frameOutline 4/8 |
| 94 | 20261117-144501-058 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 95 | 20261118-160525-171 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 96 | 20261118-162509-348 | 219 | 536/536 (%100) | 616/616 (%100) | 536/536 (%100) | 617/624 (%99) | probe 42/48 · structures 303/304 |
| 97 | 20261119-083445-120 | 9216 | 11176/11176 (%100) | 11256/11256 (%100) | 11176/11176 (%100) | 11256/11256 (%100) | — |
| 98 | 20261119-085901-820 | 65 | 128/128 (%100) | 200/200 (%100) | 128/128 (%100) | 208/208 (%100) | — |
| 99 | 20261119-105741-986 | 129 | 720/720 (%100) | 784/792 (%99) | 720/720 (%100) | — | frameOutline 0/8 |
| 100 | 20261119-125036-713 | 64 | 336/336 (%100) | 408/408 (%100) | 336/336 (%100) | 416/416 (%100) | — |
| 101 | 20261119-143332-727 | 154 | 352/352 (%100) | 420/424 (%99) | 352/352 (%100) | — | frameOutline 4/8 |
| 102 | 20261119-152720-786 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 103 | 20261119-153149-126 | 1416 | 2664/2664 (%100) | 2744/2744 (%100) | 2664/2664 (%100) | 2752/2752 (%100) | — |
| 104 | 20261119-155947-619 | 56 | 88/88 (%100) | 160/160 (%100) | 88/88 (%100) | 168/168 (%100) | — |
| 105 | 20261119-160517-752 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 106 | 20261119-161725-230 | 8031 | 19904/19904 (%100) | 19984/19984 (%100) | 19904/19904 (%100) | 19984/19984 (%100) | — |
| 107 | 20261119-164220-705 | 65 | 272/272 (%100) | 344/344 (%100) | 272/272 (%100) | 352/352 (%100) | — |
| 108 | 20261120-081206-237 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 109 | 20261120-110127-889 | 165 | 408/408 (%100) | 488/488 (%100) | 408/408 (%100) | 496/496 (%100) | — |
| 110 | 20261120-124721-158 | 241 | 496/496 (%100) | 576/576 (%100) | 496/496 (%100) | 584/584 (%100) | — |
| 111 | 20261120-142017-842 | 98 | 704/704 (%100) | 776/776 (%100) | 704/704 (%100) | 784/784 (%100) | — |
| 112 | 20261121-105051-136 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 113 | 20261121-105517-254 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 114 | 20261121-111047-969 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 115 | 20261121-111336-399 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 116 | 20261121-112129-788 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 117 | 20261121-113349-513 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 118 | 20261121-133655-811 | 2578 | 4976/4976 (%100) | 5056/5056 (%100) | 4976/4976 (%100) | 5056/5056 (%100) | — |
| 119 | 20261121-140359-439 | 8603 | 2176/2176 (%100) | 2256/2256 (%100) | 2176/2176 (%100) | 2256/2256 (%100) | — |
| 120 | 20261122-122522-837 | 52 | 272/272 (%100) | 344/344 (%100) | 272/272 (%100) | 352/352 (%100) | — |
| 121 | 20261122-132607-030 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 122 | 20261122-143606-715 | 60 | 112/112 (%100) | 184/184 (%100) | 112/112 (%100) | 192/192 (%100) | — |
| 123 | 20261122-150457-852 | 6573 | 1160/1160 (%100) | 1232/1232 (%100) | 1160/1160 (%100) | 1232/1232 (%100) | — |
| 124 | 20261122-165700-467 | 42 | 152/152 (%100) | 224/224 (%100) | 152/152 (%100) | 224/224 (%100) | — |
| 125 | 20261122-174346-846 | 77 | 264/264 (%100) | 336/336 (%100) | 264/264 (%100) | 333/336 (%99) | probe 46/48 · structures 143/144 |
| 126 | 20261123-081253-475 | 72 | 408/408 (%100) | 476/480 (%99) | 408/408 (%100) | — | frameOutline 4/8 |
| 127 | 20261123-085745-945 | 1018 | 2704/2704 (%100) | 2784/2784 (%100) | 2704/2704 (%100) | 2792/2792 (%100) | — |
| 128 | 20261123-085851-605 | 618 | 624/624 (%100) | 704/704 (%100) | 624/624 (%100) | 712/712 (%100) | — |
| 129 | 20261123-085938-608 | 470 | 1992/1992 (%100) | 2072/2072 (%100) | 1992/1992 (%100) | 2036/2080 (%98) | structures 1332/1376 |
| 130 | 20261123-090021-248 | 1194 | 3720/3720 (%100) | 3800/3800 (%100) | 3720/3720 (%100) | 3808/3808 (%100) | — |
| 131 | 20261123-090136-747 | 623 | 1224/1224 (%100) | 1304/1304 (%100) | 1224/1224 (%100) | 1312/1312 (%100) | — |
| 132 | 20261123-092027-539 | 45 | 456/456 (%100) | 528/528 (%100) | 456/456 (%100) | 528/528 (%100) | — |
| 133 | 20261123-092702-686 | 138 | 864/864 (%100) | 940/944 (%100) | 864/864 (%100) | — | frameOutline 4/8 |
| 134 | 20261123-093013-868 | 1357 | 1296/1296 (%100) | 1376/1376 (%100) | 1296/1296 (%100) | 1384/1384 (%100) | — |
| 135 | 20261123-093220-702 | 3082 | 480/480 (%100) | 560/560 (%100) | 480/480 (%100) | 568/568 (%100) | — |
| 136 | 20261123-104605-737 | — | — | — | refit yok · 80/80 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 137 | 20261123-114841-630 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 138 | 20261123-115028-365 | — | — | — | — | — | kayıtta işlenebilir hücre yok (0 hücre) |
| 139 | 20261123-115035-318 | — | — | — | refit yok · 376/376 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 140 | 20261123-115734-113 | 76 | 416/416 (%100) | 488/488 (%100) | 416/416 (%100) | 488/488 (%100) | — |
| 141 | 20261124-102005-012 | 102 | 272/272 (%100) | 352/352 (%100) | 272/272 (%100) | 352/352 (%100) | — |
| 142 | 20261124-133850-718 | 3587 | 2312/2312 (%100) | 2392/2392 (%100) | 2312/2312 (%100) | 2392/2392 (%100) | — |
| 143 | 20261124-134339-165 | 1295 | 2664/2664 (%100) | 2744/2744 (%100) | 2664/2664 (%100) | 2752/2752 (%100) | — |
| 144 | 20261124-134533-619 | 158 | 640/640 (%100) | 720/720 (%100) | 640/640 (%100) | 720/720 (%100) | — |
| 145 | 20261125-150645-338 | 289 | 584/584 (%100) | 664/664 (%100) | 584/584 (%100) | 672/672 (%100) | — |
| 146 | 20261125-151146-181 | 178 | 352/352 (%100) | 432/432 (%100) | 352/352 (%100) | 440/440 (%100) | — |
| 147 | 20261125-151629-457 | 164 | 640/640 (%100) | 716/720 (%99) | 640/640 (%100) | — | frameOutline 4/8 |
| 148 | 20261125-152348-536 | 425 | 584/584 (%100) | 664/664 (%100) | 584/584 (%100) | 672/672 (%100) | — |
| 149 | 20261126-091839-625 | 102 | 304/304 (%100) | 372/376 (%99) | 304/304 (%100) | — | frameOutline 4/8 |
| 150 | 20261126-093456-917 | 152 | 344/344 (%100) | 420/424 (%99) | 344/344 (%100) | — | frameOutline 4/8 |
| 151 | 20261127-083508-748 | 154 | 1152/1152 (%100) | 1220/1224 (%100) | 1152/1152 (%100) | — | frameOutline 4/8 |
| 152 | 20261127-084006-937 | 1865 | 1200/1200 (%100) | 1272/1272 (%100) | 1200/1200 (%100) | 1272/1272 (%100) | — |
| 153 | 20261127-084235-691 | 1495 | 4176/4176 (%100) | 4256/4256 (%100) | 4176/4176 (%100) | 4264/4264 (%100) | — |
| 154 | 20261127-084725-873 | 83 | 376/376 (%100) | 444/448 (%99) | 376/376 (%100) | — | frameOutline 4/8 |
| 155 | 20261127-085050-582 | 1224 | 1952/1952 (%100) | 2032/2032 (%100) | 1952/1952 (%100) | 2040/2040 (%100) | — |
| 156 | 20261127-085426-260 | 1988 | 4992/4992 (%100) | 5072/5072 (%100) | 4992/4992 (%100) | 5080/5080 (%100) | — |
| 157 | 20261127-085809-146 | 2457 | 7712/7712 (%100) | 7792/7792 (%100) | 7712/7712 (%100) | 7792/7792 (%100) | — |
| 158 | 20261127-090033-771 | 876 | 1760/1760 (%100) | 1840/1840 (%100) | 1760/1760 (%100) | 1848/1848 (%100) | — |
| 159 | 20261127-090200-189 | 1678 | 3144/3144 (%100) | 3224/3224 (%100) | 3144/3144 (%100) | 3232/3232 (%100) | — |
| 160 | 20261127-090522-464 | 1751 | 5064/5064 (%100) | 5144/5144 (%100) | 5064/5064 (%100) | 5152/5152 (%100) | — |
| 161 | 20261127-091601-320 | 1280 | 1024/1024 (%100) | 1104/1104 (%100) | 1024/1024 (%100) | 1112/1112 (%100) | — |
| 162 | 20261127-102625-056 | 104 | 400/400 (%100) | 480/480 (%100) | 400/400 (%100) | 488/488 (%100) | — |
| 163 | 20261127-103612-715 | 1825 | 1224/1224 (%100) | 1304/1304 (%100) | 1224/1224 (%100) | 1312/1312 (%100) | — |
| 164 | 20261127-103759-626 | 1194 | 864/864 (%100) | 944/944 (%100) | 864/864 (%100) | 952/952 (%100) | — |
| 165 | 20261127-150116-670 | 239 | 1376/1376 (%100) | 1452/1456 (%100) | 1376/1376 (%100) | — | frameOutline 4/8 |
| 166 | 20261127-150532-917 | 45 | 192/192 (%100) | 264/264 (%100) | 192/192 (%100) | 272/272 (%100) | — |
| 167 | 20261127-151212-022 | 61 | 264/264 (%100) | 336/336 (%100) | 264/264 (%100) | 344/344 (%100) | — |
| 168 | 20261127-151525-354 | — | — | — | 640/664 (%96) | — | refit sonrası köşe dışarıda · @1.413 deviceMark 0/24 |
| 169 | 20261128-120210-311 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 170 | 20261128-120658-717 | 5739 | 9232/9232 (%100) | 9312/9312 (%100) | 9232/9232 (%100) | 9312/9312 (%100) | — |
| 171 | 20261128-121230-309 | — | — | — | refit yok · 48/48 (%100) | — | 60 m aykırı süzüldü → büyüme yok · refit yok |
| 172 | 20261128-121610-926 | 1586 | 4400/4400 (%100) | 4480/4480 (%100) | 4400/4400 (%100) | 4488/4488 (%100) | — |
| 173 | 20261128-121850-783 | 4718 | 5488/5488 (%100) | 5568/5568 (%100) | 5488/5488 (%100) | 5568/5568 (%100) | — |
| 174 | 20261128-122343-611 | 5170 | 11896/11896 (%100) | 11976/11976 (%100) | 11896/11896 (%100) | 11976/11976 (%100) | — |
| 175 | 20261128-122836-148 | 108 | 496/496 (%100) | 564/568 (%99) | 496/496 (%100) | — | frameOutline 4/8 |
| 176 | 20261128-135453-039 | 6360 | 2056/2056 (%100) | 2136/2136 (%100) | 2056/2056 (%100) | 2136/2136 (%100) | — |
| 177 | 20261128-154722-590 | 284 | 1448/1448 (%100) | 1520/1528 (%99) | 1448/1448 (%100) | — | frameOutline 0/8 |
| 178 | 20261128-155134-197 | 215 | 320/320 (%100) | 400/400 (%100) | 320/320 (%100) | 400/400 (%100) | — |
| 179 | 20261130-115733-256 | 118 | 432/432 (%100) | 512/512 (%100) | 432/432 (%100) | 520/520 (%100) | — |
| 180 | 20261130-120326-231 | 9216 | 15024/15024 (%100) | 15104/15104 (%100) | 15024/15024 (%100) | 15104/15104 (%100) | — |
| 181 | 20261130-124014-152 | 9216 | 8296/8296 (%100) | 8376/8376 (%100) | 8296/8296 (%100) | 8376/8376 (%100) | — |
| 182 | 20261130-125602-454 | 9216 | 3272/3272 (%100) | 3352/3352 (%100) | 3272/3272 (%100) | 3352/3352 (%100) | — |

## Karar

- Davranış **kanıtla korunuyor**: 182/182 kayıtta sadeleştirme öncesi/sonrası ölçümler birebir aynı → sadeleştirme geri alınmadı, ürün kodunda değişiklik gerekmedi.
- Bu turda **yeni sürüm çıkarılmadı**; 0.4.736 geçerli. Çalışma ağacı temiz (`git status --short` boş).
- Sondanın kırmızı olduğu 87 dosyanın **hiçbiri** kadraj davranışı hatası değil: 1-5 sınıfları sonda beklentilerinin ürün sözleşmesinden sapması (fitExclude süs çizgisi, aykırı süzgeci, kilit daralması, hücresiz kayıtlar).
- Sondanın tüm arşivde yeşile çekilmesi istenirse beklentilerin sözleşmeye hizalanması gerekir (`fitExclude` kategorilerini kadraj dışı say · `grew` beklentisini "kutu gerçekten büyüdüyse" koşuluna bağla · hücresiz kayıtta test-1'i atla · kilit kipinde tüm-içerik beklentisini kaldır). Bu bir ölçüm-tanımı değişikliğidir, ayrı karar.

## Tur 2 — kalan tekrar/ölü yol taraması (0.4.737)

Ölçüm yeniden yapılmadı; bu tur yalnız `git diff v0.4.735..HEAD` (viewFit · liveSurface · sonda) artıkları, panelin kadraj çağrı noktaları ve export kullanım taraması üzerinedir.

### Uygulandı (davranışı kanıtlı, testli)

**(i) `planDirectionFor` — birebir kopya dönüş bloğu tek koşula indirildi.** Sadeleştirme, sabit yükseliş + pin için bir erken dönüş eklemişti; bu blok hemen altındaki `pinnedScan?.reached` dönüşünün **alan alan aynısıydı** (tek fark `fixedElevation` sabiti). İki dal tek koşulda birleşti:

```js
if (pinnedScan && (fixedElevation || pinnedScan.reached)) {
  return { ...pinnedScan, pinned: true, fixedElevation, pinSkipped: null, targetFill: target, reason: null };
}
```

Koşullar ayrık-or birleşimidir (`fixedElevation && p` ∨ `p && p.reached` = `p && (fixedElevation || p.reached)`), yani dönüş kürnesi birebir aynı; `fixedElevation` zaten boolean (`Number.isFinite` sonucu), dize/dize dönüşümü yok. Kapsam testi hazır: `viewFit.test.js` "SABİT YÜKSELİŞ…" (`plan: { elevationDeg: 22, pinnedAzimuth }` → `planPinned:true`, `planPin:null`, `azimuth`=pin).

**Kanıt (test):** hedefli 5 dosya **285/285** (viewFit · liveSurface · liveScene · liveStream · livePanel). **Kanıt (ölçüm):** aynı sonda, temsili 4 kayıtta sayılar bu rapordaki satırlarla **birebir aynı**:

| kayıt | ızgara | prob-radar | refit @1,413 | kilit | not |
|---|---|---|---|---|---|
| 20261021-145804-380 | 1048/1048 | 1124/1128 | 1048/1048 | — | frameOutline 4/8 |
| 20261130-125602-454 | 3272/3272 | 3352/3352 | 3272/3272 | 3352/3352 | — |
| 20261024-152710-967 | — | — | refit yok · 48/48 | — | 60 m aykırı süzüldü |
| 20261024-152847-251 | — | — | 2832/2832 | — | @1.8 deviceMark 0/24 · 2808/2832 |

### Reddedildi (spekülatif / kapsam dışı)

- **`liveSurface.drawSurface` içindeki `directionForViewAngle(...) || null`**: fonksiyon yalnız `null` ya da nesne döndürüyor; `|| null` fazlalık ama ölçülebilir etkisi yok — kozmetik, dokunulmadı.
- **`fitDistanceForBox` içinde `fitFloorM` iki kez okunuyor** (biri boş kutu erken dönüşü için): sarmalayıcı delegasyonu bozmadan tekilleştirilemez; kazanç sıfır.
- **`viewFit`'in dışarıdan hiç okunmayan export'ları** (`OUTLIER_P95_FACTOR`, `OUTLIER_MAX_SHARE`, `PLAN_ELEVATION_STEP_DEG`, `PLAN_MAX_ELEVATION_DEG`, `FOG_BAND_MIN_M`): sadeleştirmeden ÖNCE de böyleydi; sözleşme sabiti olarak belgeli ve bu rapor sayıları bunlara dayanıyor — silmek kanıtı zayıflatır.
- **`contentFraming` JSDoc'unda eksik alanlar** (`fitBox`, `outliers`, `planFixedElevation`): dokümantasyon boşluğu, davranış değil.

### Artık kalmadığı doğrulananlar

- `planFill` alanı: tüketici **0** (yalnız `planFillShort` okunuyor) — silme tamamlanmış.
- `liveSurfaceApi` sonda yedeği: **0** eşleşme; sonda doğrudan `refitIfContentChanged`/`returnToAutoPose` çağırıyor.
- Sondaki `selectFitBoxes` import'u: kalkmış, kullanımı da yok.

### Test paketi (bu tur)

| adım | sonuç |
|---|---|
| `npm run test:js` (tam paket) | **442 dosya / 5423 test geçti · 63 atlandı** — art arda **3/3 yeşil** |
| `npm run build` | ✅ (7,5 s) |
| `git diff --check` | ✅ |
| `cargo check` | koşulmadı — Rust kaynağı bu turda değişmedi (ship derlemesi zaten `votex 0.4.737`yi derledi) |

**Test hijyeni düzeltmesi**: `setupPrune.test.js` temizliği Windows'ta `ENOTEMPTY` yarışına düşüyordu (geride boş `votex-prune-*` klasörleri kalıyordu, `%TEMP%`te 7 tane bulundu). `rmSync` artık Node'un kendi yeniden denemesiyle (`maxRetries: 5, retryDelay: 50`) çağrılıyor; iddialar değişmedi. İlk koşudaki bir diğer kırmızı, testin taze geçici klasörüne dışarıdan düşen `VOTEX_0.4.1_KURULUM.EXE.tmp` dosyasıydı; depoda bu adı üreten kod yok (`grep` temiz), sonraki 5 tam koşuda tekrarlamadı.

### Sürüm

**0.4.737** yayınlandı (`npm run ship -- patch --no-setup`), iki kanal doğrulandı: manifest sürümü + notlar, `Votex.exe` hash `161bb6be5d9027ce…`, ekranlar "Güncel (0.4.737)" ve "Güncelleme hazır · 0.4.736 → 0.4.737". Etiket: `v0.4.737`.
