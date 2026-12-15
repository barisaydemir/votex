# Alım boşlukları — duraklama (sessizlik) kapısının ölçümü

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Ölçüm: 2026-12-03T09:40:10.715Z
- Arşiv: **214** `.bin` · **96** `.arrivals.csv`
- Ölçüme giren: **96** kayıt · **522 738** boşluk
- En büyük boşluk: **1 399 ms** · ≥1 s **1** · ≥2 s **0** · ≥4 s **0**

## Yöntem

1. Alım yan dosyası ÜRETİM ayrıştırıcısıyla okunur (`parseArrivals`, `clockArrivalProbe.mjs`):
   başlık ve bozuk satır atlanır, sıra bozulması sayılır.
2. Boşluk = ardışık iki `arrived_ms` farkı; fark ≤ 0 boşluk sayılmaz ama SAYILIR.
3. `arrived_ms` bilgisayarın ALIM anıdır — panel `lastDataAt`i aynı `bt-data` olayından yazar,
   yani burada ölçülen şey duraklama kapısının gördüğü şeydir.
4. Karar kuralı: net ölçüm = ≥ 2 kayıt · ≥ 10 000 boşluk · duraklama yok
   (en büyük boşluk < 10 × p99,9). Kapı = 1,5 × en büyük,
   500 ms katına yukarı yuvarlanır, [1 500 ms, mevcut kapı] aralığına
   kırpılır — ölçüm yalnız DARALTIR.

## 1) Dağılım

| aralık | boşluk | pay |
|---|---|---|
| ≤49 ms | 130 533 | %24,97 |
| 50–99 ms | 297 832 | %56,98 |
| 100–149 ms | 86 079 | %16,47 |
| 150–199 ms | 4 727 | %0,90 |
| 200–299 ms | 3 275 | %0,63 |
| 300–499 ms | 278 | %0,05 |
| 500–999 ms | 13 | <%0,01 |
| 1–2 s | 1 | <%0,01 |
| 2–4 s | 0 | %0,00 |
| ≥4 s | 0 | %0,00 |

| özet | değer (ms) |
|---|---|
| en küçük | 1 |
| p50 | 60 |
| p90 | 119 |
| p95 | 120 |
| p99 | 180 |
| p99,9 | 240 |
| p99,99 | 360 |
| en büyük | 1 399 |

## 2) Kayıtlar (en büyük boşluğa göre)

| kayıt | alım | boşluk | p50 | p99 | en büyük | ≥200 ms | ≥1 s |
|---|---|---|---|---|---|---|---|
| cihaz-ble-20261128-155134-197.bin | 14 865 | 14 831 | 60 | 179 | 1 399 | 14 | 1 |
| cihaz-ble-20261125-152348-536.bin | 8 657 | 8 614 | 60 | 239 | 780 | 102 | 0 |
| cihaz-ble-20261127-150116-670.bin | 3 532 | 3 521 | 60 | 180 | 599 | 23 | 0 |
| cihaz-ble-20261130-124014-152.bin | 10 721 | 10 652 | 60 | 239 | 502 | 155 | 0 |
| cihaz-ble-20261130-120326-231.bin | 23 251 | 23 135 | 59 | 180 | 480 | 115 | 0 |
| cihaz-ble-20261124-134533-619.bin | 3 019 | 3 015 | 60 | 180 | 480 | 9 | 0 |
| cihaz-ble-20261123-104605-737.bin | 7 987 | 7 958 | 60 | 121 | 480 | 43 | 0 |
| cihaz-ble-20261202-093432-027.bin | 8 337 | 8 150 | 60 | 179 | 479 | 53 | 0 |
| cihaz-ble-20261130-115733-256.bin | 5 823 | 5 810 | 60 | 238 | 479 | 67 | 0 |
| cihaz-ble-20261123-081253-475.bin | 2 810 | 2 802 | 60 | 238 | 479 | 29 | 0 |
| cihaz-ble-20261202-085608-672.bin | 7 521 | 7 425 | 60 | 180 | 478 | 70 | 0 |
| cihaz-ble-20261201-134112-160.bin | 17 685 | 17 631 | 60 | 120 | 478 | 127 | 0 |
| cihaz-ble-20261130-125602-454.bin | 20 950 | 20 836 | 60 | 238 | 478 | 255 | 0 |
| cihaz-ble-20261202-130439-790.bin | 7 108 | 6 963 | 60 | 238 | 420 | 85 | 0 |
| cihaz-ble-20261201-142724-070.bin | 11 276 | 11 219 | 60 | 179 | 420 | 77 | 0 |
| cihaz-ble-20261201-145637-999.bin | 8 829 | 8 779 | 60 | 238 | 419 | 102 | 0 |
| cihaz-ble-20261201-124941-659.bin | 4 784 | 4 769 | 60 | 238 | 419 | 62 | 0 |
| cihaz-ble-20261124-102005-012.bin | 6 263 | 6 241 | 60 | 239 | 419 | 89 | 0 |
| cihaz-ble-20261202-145307-672.bin | 1 596 | 1 586 | 60 | 240 | 362 | 44 | 0 |
| cihaz-ble-20261127-083508-748.bin | 4 587 | 4 573 | 60 | 181 | 361 | 45 | 0 |
| cihaz-ble-20261122-165700-467.bin | 327 | 326 | 119 | 300 | 361 | 28 | 0 |
| cihaz-ble-20261203-092952-379.bin | 9 733 | 9 641 | 60 | 180 | 360 | 87 | 0 |
| cihaz-ble-20261203-090925-808.bin | 1 522 | 1 498 | 60 | 237 | 360 | 15 | 0 |
| cihaz-ble-20261203-084803-877.bin | 23 278 | 22 831 | 60 | 121 | 360 | 91 | 0 |
| cihaz-ble-20261202-150116-931.bin | 1 565 | 1 536 | 60 | 239 | 360 | 21 | 0 |
| cihaz-ble-20261202-142355-792.bin | 20 211 | 19 969 | 60 | 126 | 360 | 127 | 0 |
| cihaz-ble-20261202-131432-845.bin | 61 827 | 61 337 | 60 | 121 | 360 | 273 | 0 |
| cihaz-ble-20261202-092442-034.bin | 8 725 | 8 659 | 60 | 124 | 360 | 56 | 0 |
| cihaz-ble-20261201-132624-124.bin | 13 890 | 13 657 | 60 | 180 | 360 | 131 | 0 |
| cihaz-ble-20261201-130727-048.bin | 9 626 | 9 580 | 60 | 179 | 360 | 84 | 0 |
| cihaz-ble-20261127-151212-022.bin | 3 088 | 3 067 | 60 | 180 | 360 | 18 | 0 |
| cihaz-ble-20261126-093456-917.bin | 3 089 | 3 086 | 60 | 239 | 360 | 39 | 0 |
| cihaz-ble-20261123-092027-539.bin | 2 780 | 2 772 | 60 | 180 | 360 | 23 | 0 |
| cihaz-ble-20261122-132607-030.bin | 1 646 | 1 643 | 60 | 240 | 360 | 49 | 0 |
| cihaz-ble-20261202-145859-809.bin | 1 251 | 1 239 | 60 | 178 | 359 | 10 | 0 |
| cihaz-ble-20261202-145525-002.bin | 1 421 | 1 416 | 60 | 121 | 359 | 10 | 0 |
| cihaz-ble-20261202-142217-442.bin | 1 226 | 1 202 | 60 | 239 | 359 | 25 | 0 |
| cihaz-ble-20261202-090503-199.bin | 9 971 | 9 837 | 60 | 238 | 359 | 106 | 0 |
| cihaz-ble-20261202-085223-168.bin | 3 210 | 3 163 | 60 | 180 | 359 | 25 | 0 |
| cihaz-ble-20261201-130218-429.bin | 4 962 | 4 952 | 60 | 179 | 359 | 30 | 0 |
| cihaz-ble-20261128-122836-148.bin | 3 284 | 3 279 | 60 | 180 | 359 | 4 | 0 |
| cihaz-ble-20261127-102625-056.bin | 7 241 | 7 176 | 60 | 128 | 359 | 36 | 0 |
| cihaz-ble-20261127-085426-260.bin | 2 078 | 2 063 | 60 | 179 | 359 | 16 | 0 |
| cihaz-ble-20261127-084006-937.bin | 1 865 | 1 855 | 60 | 178 | 359 | 10 | 0 |
| cihaz-ble-20261123-090136-747.bin | 674 | 670 | 60 | 121 | 359 | 5 | 0 |
| cihaz-ble-20261122-150457-852.bin | 6 573 | 6 478 | 60 | 237 | 359 | 66 | 0 |
| cihaz-ble-20261122-143606-715.bin | 2 995 | 2 976 | 60 | 239 | 359 | 55 | 0 |
| cihaz-ble-20261122-122522-837.bin | 3 748 | 3 710 | 60 | 238 | 359 | 43 | 0 |
| cihaz-ble-20261128-120658-717.bin | 5 891 | 5 814 | 59 | 180 | 358 | 15 | 0 |
| cihaz-ble-20261126-091839-625.bin | 3 054 | 3 045 | 60 | 176 | 358 | 18 | 0 |
| cihaz-ble-20261123-115035-318.bin | 6 177 | 6 162 | 60 | 121 | 358 | 21 | 0 |
| cihaz-ble-20261123-085938-608.bin | 514 | 509 | 60 | 178 | 358 | 4 | 0 |
| cihaz-ble-20261122-174346-846.bin | 3 609 | 3 598 | 60 | 180 | 357 | 34 | 0 |
| cihaz-ble-20261128-122343-611.bin | 5 387 | 4 941 | 59 | 177 | 315 | 12 | 0 |
| cihaz-ble-20261128-120210-311.bin | 4 336 | 4 270 | 60 | 180 | 303 | 13 | 0 |
| cihaz-ble-20261202-150501-765.bin | 4 036 | 4 007 | 60 | 181 | 300 | 35 | 0 |
| cihaz-ble-20261202-145659-559.bin | 1 762 | 1 741 | 60 | 239 | 300 | 28 | 0 |
| cihaz-ble-20261127-151525-354.bin | 6 548 | 6 523 | 60 | 180 | 300 | 19 | 0 |
| cihaz-ble-20261124-134339-165.bin | 1 331 | 1 326 | 59 | 179 | 300 | 3 | 0 |
| cihaz-ble-20261123-093013-868.bin | 1 432 | 1 423 | 60 | 120 | 300 | 6 | 0 |
| cihaz-ble-20261121-133655-811.bin | 2 681 | 2 678 | 59 | 180 | 300 | 13 | 0 |
| cihaz-ble-20261128-121230-309.bin | 3 875 | 3 864 | 59 | 180 | 299 | 13 | 0 |
| cihaz-ble-20261124-133850-718.bin | 3 647 | 3 538 | 59 | 180 | 299 | 12 | 0 |
| cihaz-ble-20261201-134000-995.bin | 684 | 680 | 60 | 179 | 298 | 3 | 0 |
| cihaz-ble-20261123-115734-113.bin | 2 450 | 2 445 | 60 | 180 | 298 | 21 | 0 |
| cihaz-ble-20261127-085809-146.bin | 2 557 | 2 548 | 60 | 120 | 285 | 15 | 0 |
| cihaz-ble-20261123-085745-945.bin | 1 050 | 1 042 | 60 | 179 | 285 | 9 | 0 |
| cihaz-ble-20261203-091215-670.bin | 5 223 | 5 139 | 60 | 179 | 269 | 36 | 0 |
| cihaz-ble-20261202-150955-768.bin | 1 092 | 1 081 | 60 | 121 | 254 | 6 | 0 |
| cihaz-ble-20261202-092054-994.bin | 3 216 | 3 206 | 60 | 180 | 241 | 28 | 0 |
| cihaz-ble-20261202-151134-377.bin | 853 | 841 | 60 | 179 | 240 | 4 | 0 |
| cihaz-ble-20261128-154722-590.bin | 3 675 | 3 671 | 60 | 179 | 240 | 3 | 0 |
| cihaz-ble-20261128-135453-039.bin | 6 439 | 6 324 | 59 | 175 | 240 | 3 | 0 |
| cihaz-ble-20261128-121850-783.bin | 4 856 | 4 841 | 59 | 180 | 240 | 9 | 0 |
| cihaz-ble-20261127-103759-626.bin | 1 264 | 1 259 | 60 | 120 | 240 | 3 | 0 |
| cihaz-ble-20261127-090522-464.bin | 1 836 | 1 827 | 60 | 120 | 240 | 8 | 0 |
| cihaz-ble-20261127-090200-189.bin | 1 761 | 1 728 | 60 | 179 | 240 | 14 | 0 |
| cihaz-ble-20261127-090033-771.bin | 936 | 932 | 60 | 120 | 240 | 3 | 0 |
| cihaz-ble-20261127-084725-873.bin | 2 303 | 2 296 | 60 | 121 | 240 | 13 | 0 |
| cihaz-ble-20261127-084235-691.bin | 1 533 | 1 527 | 60 | 120 | 240 | 5 | 0 |
| cihaz-ble-20261125-151146-181.bin | 2 236 | 2 222 | 60 | 124 | 240 | 2 | 0 |
| cihaz-ble-20261123-114841-630.bin | 1 582 | 1 579 | 60 | 121 | 240 | 9 | 0 |
| cihaz-ble-20261123-093220-702.bin | 3 194 | 3 166 | 60 | 120 | 240 | 13 | 0 |
| cihaz-ble-20261123-092702-686.bin | 2 802 | 2 798 | 60 | 150 | 240 | 15 | 0 |
| cihaz-ble-20261121-140359-439.bin | 8 696 | 8 665 | 59 | 179 | 240 | 9 | 0 |
| cihaz-ble-20261202-131235-989.bin | 1 983 | 1 970 | 60 | 179 | 239 | 12 | 0 |
| cihaz-ble-20261128-121610-926.bin | 1 626 | 1 619 | 59 | 123 | 239 | 1 | 0 |
| cihaz-ble-20261127-150532-917.bin | 5 042 | 5 010 | 60 | 121 | 239 | 2 | 0 |
| cihaz-ble-20261127-103612-715.bin | 1 867 | 1 861 | 60 | 120 | 239 | 5 | 0 |
| cihaz-ble-20261127-091601-320.bin | 1 316 | 1 306 | 60 | 121 | 239 | 6 | 0 |
| cihaz-ble-20261127-085050-582.bin | 1 295 | 1 290 | 60 | 121 | 239 | 6 | 0 |
| cihaz-ble-20261125-151629-457.bin | 2 162 | 2 142 | 60 | 123 | 239 | 1 | 0 |
| cihaz-ble-20261123-090021-248.bin | 1 264 | 1 259 | 60 | 120 | 239 | 5 | 0 |
| cihaz-ble-20261123-085851-605.bin | 643 | 640 | 60 | 120 | 239 | 3 | 0 |
| _kalan 2 kayıt_ | — | — | — | — | < 200 ms | 0 | 0 |

## 3) Karar

- Ölçüm **NET**: en büyük 1 399 ms · 1,5× → 2 500 ms · kapı 4 000 → 2 500 ms
- Duraklama kapısı (`LINK_SILENT_MS`): **4 000 → 2 500 ms** (en büyük gerçek boşluğun 1,79 katı).
- Uyarı 1 500 ms daha erken düşer; arşivdeki hiçbir boşluk yeni kapıyı tetiklemez.
- Bugünkü sabit (`LINK_SILENT_MS`): **2 500 ms** — ölçümün kararı uygulanmış.

## Sınırlar (hüküm değil)

- Boşluk, KAYIT anındaki append zamanıdır; cihazın örnekleme anı ve BLE batch gecikmesi veride yok.
- Kayıt duraklatıldığında dosya kapanır ve yenisi açılır: dosya İÇİNDEKİ boşluklar akış boşluklarıdır.
  Ölçümde ≥2 s boşluk **0** çıktı; yani bu arşivde kayıt içi duraklama yok —
  kapı bu yüzden yalnız "akış sessizleşti" bandını temsil eder, operatör duraklamasını değil.
- Tek bir 1 399 ms boşluk (cihaz-ble-20261128-155134-197 kaydında) kapıyı belirler: p99,99 yalnız 360 ms olsa da böyle bir boşluk gerçekten
  yaşandığı için kapı ONUN ÜSTÜNDE kalır; kuyruğu yok sayan eşik yazma.
- Bu sayı bir VERİ KALİTESİ eşiği değildir: yalnız "bağlı ama veri gelmiyor" uyarısının süresidir.

## 4) Canlı doğrulama — gerçek cihaz

- Ölçüm: 2026-12-03T09:12:11.469Z · cihaz: PROTON · -58 dBm · `PeripheralId(98:DA:C0:00:73:A0)`
- Sayfa: `Votex 0.4.763 — Magnetic Anomaly Analysis`
- Hüküm: **doğrulanamadı** — veri dönmeden bağlantı koptu
- Uyarı yine de ölçüldü: "Bağlı ama 2.9 sn veri yok — cihaz sessiz" — son veriden **2,9 sn** sonra düştü (eşik **2,5 sn**).
- Toparlanma bu koşumda yakalanmadı: prob koptuğu anda durdu (0.4.764'te düzeltildi);
  kontrollü kesinti ölçümü §5'te.

### Canlı doğrulama sınırları

- Sessizlik süresi uyarı METNİNDEN okunur (panel kendi ölçümünü yazar); DOM 100 ms'de bir örneklenir ama satır 1 sn'lik sağlık tikiyle basılır — uyarı eşiğin 0–1 sn üstünde görünebilir.
- "Veri dönünce kalktı", `#bt-link-health` düzeyinin yeniden `ok` olmasıdır; kopma anı 0.4.764'ten beri kayda geçer (`offlineAt`), toparlanma §5'te ölçülür.
- Tek cihaz, tek oturum; bölüm 1–3 arşiv dağılımıdır, bu bölüm onun canlı karşılığıdır.

## 5) Kontrollü kesinti — toparlanma (yapay)

- Ölçüm: 2026-12-03T09:18:56.889Z · cihaz: Bağlı: PROTON · -62 dBm
- Kesinti → veri dönüşü: **13,2 sn** (bağlantı 8,6 sn sonra koptu).
- Paket hızı: önce **16/sn** → sonra **16/sn**.
- Hüküm: **kesinti ve toparlanma ölçüldü** — uygulama kendi yeniden bağlanma politikasıyla veriye döndü.

### Kontrollü kesinti sınırları

- Kesinti KENDİ üretildi (`Kes` düğmesi · 2026-12-03T09:18:56.885Z): cihaz uzaklaştırılmadı
  — MENZİL testi DEĞİL; bağlantı katmanının kesme/toparlanma davranışının ölçümüdür.
- Gerçek (menzil) sessizliği §4'te ölçülür; bu bölüm onun yerine geçmez.
- Yeniden bağlanma uygulamanın kendi politikasıdır (ilk bekleme 1 500 ms,
  üstel artış); süre ağ/cihaz davranışına göre değişir, tek oturum ölçümdür.
