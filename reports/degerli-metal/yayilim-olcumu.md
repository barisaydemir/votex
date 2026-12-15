# Değerli metal olasılığı — gerçek kayıtlarda yayılım ölçümü

<!-- AUTO:s0 -->
Üretim: 13 Aralık 2026 19:42
Veri: `C:\Users\cpbar\AppData\Roaming\Votex\recordings` — `.bin` cihaz kayıtları üretim `analyzeRecording` yolundan, `.dat` metin ölçümleri üretim `buildDataGrid` + `analyzeLiveCells` yolundan.
<!-- /AUTO:s0 -->

## Örnek

<!-- AUTO:s1 -->
- ölçülen dosya: **652** (metal görülen: **523**)
- metal tespiti: **8493** (yayılım ölçülen: **8493**)
- sıfır yayılım (hale bulunamadı): **64** (%1)
- dağılım: min 0 · p10 2 · medyan 5 · p90 11 · max 24
- füzyon sınıfı: uncertain 476 · oxidized 8017
<!-- /AUTO:s1 -->

## Eşik bantları (ölçülen yayılım — eşiklerin GERÇEK girdisi)

<!-- AUTO:s2 -->
- ≤ %60 → keskin: **189** metal
- %60–%150 → arası: **287** metal
- ≥ %150 → oksitlenmiş: **8017** metal
- ölçülemedi: **0** metal
<!-- /AUTO:s2 -->

## Dosya düzeyi karar (`preciousProbability`)

<!-- AUTO:s3 -->
- yüksek: **75** · düşük: **310** · belirsiz: **138** · ölçülmedi: **0**
- "yüksek" kararında okunan yayılım **0**: **20** dosya (ör. cihaz-ble-20261106-142516-568.bin, cihaz-ble-20261116-110704-298.bin, cihaz-ble-20261116-124116-034.bin, cihaz-ble-20261123-104605-737.bin, cihaz-ble-20261127-084006-937.bin)
<!-- /AUTO:s3 -->

## Eşik duyarlılığı (aday değerler; sayı seçilmedi)

<!-- AUTO:s4 -->
| Aday SPREAD_SHARP | ≤ eşik metal | en düşük yayılımı ≤ eşik dosya |
| --- | --- | --- |
| 0,4 | 139 / 8493 | 48 / 523 |
| 0,5 | 174 / 8493 | 69 / 523 |
| 0,6 | 189 / 8493 | 75 / 523 |
| 0,8 | 220 / 8493 | 93 / 523 |
| 1 | 363 / 8493 | 156 / 523 |

| Aday SPREAD_OXIDIZED | ≥ eşik metal |
| --- | --- |
| 1 | 8256 / 8493 |
| 1,25 | 8102 / 8493 |
| 1,5 | 8017 / 8493 |
| 2 | 7776 / 8493 |
| 3 | 6876 / 8493 |
<!-- /AUTO:s4 -->

## Metal görülen dosyalar

<!-- AUTO:s5 -->
| Dosya | Tür | Metal | en düşük | medyan | karar | neden |
| --- | --- | --- | --- | --- | --- | --- |
| cihaz-ble-20261021-145804-380.bin | bin | 28 | 0,5 | 1,5 | yüksek | en düşük hale/çekirdek oranı %50 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261021-150159-582.bin | bin | 2 | 0,14 | 2 | yüksek | en düşük hale/çekirdek oranı %14 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261024-152740-682.bin | bin | 1 | 3 | 3 | düşük | en düşük hale/çekirdek oranı %300 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261025-111538-986.bin | bin | 1 | 1,5 | 1,5 | düşük | en düşük hale/çekirdek oranı %150 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261025-113624-846.bin | bin | 7 | 0,67 | 3 | belirsiz | en düşük hale/çekirdek oranı %67 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261025-123347-990.bin | bin | 2 | 0,33 | 0,5 | yüksek | en düşük hale/çekirdek oranı %33 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261027-105444-442.bin | bin | 4 | 0,67 | 3 | belirsiz | en düşük hale/çekirdek oranı %67 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261029-103318-171.bin | bin | 19 | 3 | 7,4 | düşük | en düşük hale/çekirdek oranı %300 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261029-104841-255.bin | bin | 2 | 5,5 | 10 | düşük | en düşük hale/çekirdek oranı %550 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261029-162111-136.bin | bin | 3 | 1 | 2 | belirsiz | en düşük hale/çekirdek oranı %100 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261030-082516-393.bin | bin | 3 | 0,6 | 1,33 | yüksek | en düşük hale/çekirdek oranı %60 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261031-125042-285.bin | bin | 1 | 2 | 2 | düşük | en düşük hale/çekirdek oranı %200 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261104-145338-560.bin | bin | 1 | 5,5 | 5,5 | düşük | en düşük hale/çekirdek oranı %550 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261105-093154-591.bin | bin | 5 | 2 | 4 | düşük | en düşük hale/çekirdek oranı %200 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261105-143212-892.bin | bin | 3 | 0,67 | 1,5 | belirsiz | en düşük hale/çekirdek oranı %67 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261105-151510-481.bin | bin | 1 | 2 | 2 | düşük | en düşük hale/çekirdek oranı %200 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261106-142516-568.bin | bin | 2 | 0 | 2 | yüksek | en düşük hale/çekirdek oranı %0 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261106-142521-441.bin | bin | 3 | 1 | 2 | belirsiz | en düşük hale/çekirdek oranı %100 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261106-142525-104.bin | bin | 71 | 0,79 | 7 | belirsiz | en düşük hale/çekirdek oranı %79 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261109-155225-404.bin | bin | 1 | 2 | 2 | düşük | en düşük hale/çekirdek oranı %200 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261109-160906-037.bin | bin | 62 | 0,67 | 5,75 | belirsiz | en düşük hale/çekirdek oranı %67 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261109-161614-336.bin | bin | 114 | 1 | 6 | belirsiz | en düşük hale/çekirdek oranı %100 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261110-110314-045.bin | bin | 26 | 2 | 6 | düşük | en düşük hale/çekirdek oranı %200 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261110-123700-736.bin | bin | 25 | 1 | 3 | belirsiz | en düşük hale/çekirdek oranı %100 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261110-142613-885.bin | bin | 3 | 0,5 | 0,75 | yüksek | en düşük hale/çekirdek oranı %50 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261111-075657-809.bin | bin | 32 | 1 | 7 | belirsiz | en düşük hale/çekirdek oranı %100 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261111-100850-279.bin | bin | 109 | 0,5 | 6 | yüksek | en düşük hale/çekirdek oranı %50 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261111-105506-837.bin | bin | 89 | 0,5 | 5,5 | yüksek | en düşük hale/çekirdek oranı %50 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261113-124815-447.bin | bin | 1 | 3 | 3 | düşük | en düşük hale/çekirdek oranı %300 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261114-084909-800.bin | bin | 1 | 2 | 2 | düşük | en düşük hale/çekirdek oranı %200 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261114-115431-241.bin | bin | 18 | 1 | 5 | belirsiz | en düşük hale/çekirdek oranı %100 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261114-131433-550.bin | bin | 1 | 4 | 4 | düşük | en düşük hale/çekirdek oranı %400 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261114-134838-469.bin | bin | 19 | 1,63 | 3,54 | düşük | en düşük hale/çekirdek oranı %163 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261114-135806-635.bin | bin | 23 | 2 | 5 | düşük | en düşük hale/çekirdek oranı %200 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261114-144658-577.bin | bin | 1 | 0,33 | 0,33 | yüksek | en düşük hale/çekirdek oranı %33 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261114-172744-210.bin | bin | 2 | 0,5 | 3 | yüksek | en düşük hale/çekirdek oranı %50 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261114-180447-437.bin | bin | 29 | 2,33 | 4 | düşük | en düşük hale/çekirdek oranı %233 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261115-111744-238.bin | bin | 3 | 2,5 | 2,5 | düşük | en düşük hale/çekirdek oranı %250 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261115-120500-640.bin | bin | 1 | 3 | 3 | düşük | en düşük hale/çekirdek oranı %300 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261115-153432-317.bin | bin | 3 | 3 | 6 | düşük | en düşük hale/çekirdek oranı %300 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |

(483 dosya daha ölçüldü — tabloda ilk 40.)
<!-- /AUTO:s5 -->

## Karar

<!-- AUTO:s6 -->
- Eşikler bu eksende **inert değil**: ölçülen 8493 metalin 189 tanesi (%2) keskin, 8017 tanesi (%94) oksitlenmiş bandında; iki uç da gerçek veride dolu.
- **Rozet kısmen doymuş**: 75 "yüksek" kararının 20 tanesi yayılım 0'dan geliyor (hale bulunamadı "yüksek" okunuyor) — `classifyMetalSpread`in "yokluk kanıt değil" kapısıyla çelişen kısım.
<!-- /AUTO:s6 -->

## Eşik dosyası

<!-- AUTO:s7 -->
- `shared/metalSignature.json` **yok**; kalibrasyon artık bu dosyayı YAZMIYOR (yazıcı 0.4.724'te kaldırıldı: okuyucusu yoktu).
- eşiklerin tek kaynağı `ui/hybrid/metalSignature.js` sabitleridir (SPREAD_SHARP 0.6 · SPREAD_OXIDIZED 1.5).
- metal sınıfı sözlüğü `precious` / `oxidized` / `uncertain`
<!-- /AUTO:s7 -->

## Sınır

<!-- AUTO:s8 -->
- `metalSpread` üretimin KENDİ hale/çekirdek sayımıdır (`haloCellsForCluster` / `coreCells`), yani eşikler doğru eksende sınanır; bağımsız zemin gerçeği DEĞİLDİR (kayıtlarda nesne etiketi yok).
- `.dat` dosyaları operatörün metin ölçümleridir; uygulamanın kayıt/içe aktarma biçimi değildir — ızgara/tespit fonksiyonları üretimden, çerçeve ölçülen sınırlardan kurulur.
- Karar kuralı (en düşük yayılımı okuma) DEĞİŞTİRİLMEDİ; yalnız ölçüldü.
<!-- /AUTO:s8 -->
