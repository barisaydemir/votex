# Değerli metal olasılığı — gerçek kayıtlarda yayılım ölçümü

Üretim: 30 Kasım 2026 01:00
Veri: `C:\Users\cpbar\AppData\Roaming\Votex\recordings` — `.bin` cihaz kayıtları üretim `analyzeRecording` yolundan, `.dat` metin ölçümleri üretim `buildDataGrid` + `analyzeLiveCells` yolundan.

## Örnek

- ölçülen dosya: **170** (metal görülen: **118**)
- metal tespiti: **3359** (yayılım ölçülen: **3359**)
- sıfır yayılım (hale bulunamadı): **39** (%1)
- dağılım: min 0 · p10 1,89 · medyan 4,5 · p90 10 · max 23
- füzyon sınıfı: uncertain 231 · oxidized 3128

## Eşik bantları (ölçülen yayılım — eşiklerin GERÇEK girdisi)

- ≤ %60 → keskin: **103** metal
- %60–%150 → arası: **128** metal
- ≥ %150 → oksitlenmiş: **3128** metal
- ölçülemedi: **0** metal

## Dosya düzeyi karar (`preciousProbability`)

- yüksek: **32** · düşük: **45** · belirsiz: **41** · ölçülmedi: **0**
- "yüksek" kararında okunan yayılım **0**: **14** dosya (ör. cihaz-ble-20261105-093154-591.bin, cihaz-ble-20261106-142516-568.bin, cihaz-ble-20261116-092041-388.bin, cihaz-ble-20261117-094054-402.bin, cihaz-ble-20261122-150457-852.bin)

## Eşik duyarlılığı (aday değerler; sayı seçilmedi)

| Aday SPREAD_SHARP | ≤ eşik metal | en düşük yayılımı ≤ eşik dosya |
| --- | --- | --- |
| 0,4 | 74 / 3359 | 22 / 118 |
| 0,5 | 95 / 3359 | 32 / 118 |
| 0,6 | 103 / 3359 | 32 / 118 |
| 0,8 | 124 / 3359 | 42 / 118 |
| 1 | 202 / 3359 | 69 / 118 |

| Aday SPREAD_OXIDIZED | ≥ eşik metal |
| --- | --- |
| 1 | 3228 / 3359 |
| 1,25 | 3147 / 3359 |
| 1,5 | 3128 / 3359 |
| 2 | 3019 / 3359 |
| 3 | 2555 / 3359 |

## Metal görülen dosyalar

| Dosya | Tür | Metal | en düşük | medyan | karar | neden |
| --- | --- | --- | --- | --- | --- | --- |
| cihaz-ble-20261021-145804-380.bin | bin | 27 | 0,5 | 2 | yüksek | en düşük metal yayılımı %50 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261021-150159-582.bin | bin | 5 | 0,1 | 0,14 | yüksek | en düşük metal yayılımı %10 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261024-152740-682.bin | bin | 1 | 3 | 3 | düşük | en düşük metal yayılımı %300 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261025-111538-986.bin | bin | 1 | 1,5 | 1,5 | düşük | en düşük metal yayılımı %150 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261025-113624-846.bin | bin | 12 | 0,67 | 1,8 | belirsiz | en düşük metal yayılımı %67 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261025-123347-990.bin | bin | 4 | 0,33 | 4 | yüksek | en düşük metal yayılımı %33 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261027-105444-442.bin | bin | 6 | 0,67 | 3 | belirsiz | en düşük metal yayılımı %67 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261029-103318-171.bin | bin | 20 | 1,5 | 6,5 | düşük | en düşük metal yayılımı %150 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261029-104841-255.bin | bin | 3 | 5,5 | 10 | düşük | en düşük metal yayılımı %550 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261029-162111-136.bin | bin | 4 | 2 | 4 | düşük | en düşük metal yayılımı %200 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261030-082516-393.bin | bin | 2 | 2 | 5 | düşük | en düşük metal yayılımı %200 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261031-125042-285.bin | bin | 2 | 0,5 | 2 | yüksek | en düşük metal yayılımı %50 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261104-145338-560.bin | bin | 2 | 5 | 5,5 | düşük | en düşük metal yayılımı %500 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261105-093154-591.bin | bin | 7 | 0 | 1 | yüksek | en düşük metal yayılımı %0 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261105-143212-892.bin | bin | 3 | 1 | 1 | belirsiz | en düşük metal yayılımı %100 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261105-151510-481.bin | bin | 1 | 2 | 2 | düşük | en düşük metal yayılımı %200 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261106-142516-568.bin | bin | 4 | 0 | 0 | yüksek | en düşük metal yayılımı %0 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261106-142521-441.bin | bin | 3 | 1 | 2 | belirsiz | en düşük metal yayılımı %100 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261106-142525-104.bin | bin | 105 | 0,5 | 6 | yüksek | en düşük metal yayılımı %50 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261109-155225-404.bin | bin | 1 | 2 | 2 | düşük | en düşük metal yayılımı %200 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261109-160906-037.bin | bin | 99 | 0,67 | 4,5 | belirsiz | en düşük metal yayılımı %67 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261109-161614-336.bin | bin | 170 | 1 | 6 | belirsiz | en düşük metal yayılımı %100 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261110-110314-045.bin | bin | 50 | 2 | 6 | düşük | en düşük metal yayılımı %200 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261110-123700-736.bin | bin | 43 | 1 | 3 | belirsiz | en düşük metal yayılımı %100 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261110-142613-885.bin | bin | 3 | 0,67 | 0,75 | belirsiz | en düşük metal yayılımı %67 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261111-075657-809.bin | bin | 43 | 1 | 6 | belirsiz | en düşük metal yayılımı %100 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261111-100850-279.bin | bin | 169 | 0,5 | 5,17 | yüksek | en düşük metal yayılımı %50 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261111-105506-837.bin | bin | 136 | 0,5 | 5,25 | yüksek | en düşük metal yayılımı %50 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261114-084909-800.bin | bin | 1 | 2 | 2 | düşük | en düşük metal yayılımı %200 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261114-115431-241.bin | bin | 34 | 1 | 5 | belirsiz | en düşük metal yayılımı %100 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261114-131433-550.bin | bin | 1 | 2 | 2 | düşük | en düşük metal yayılımı %200 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261114-134838-469.bin | bin | 19 | 1,63 | 3,54 | düşük | en düşük metal yayılımı %163 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261114-135806-635.bin | bin | 34 | 1,75 | 4,67 | düşük | en düşük metal yayılımı %175 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261114-144658-577.bin | bin | 1 | 0,5 | 0,5 | yüksek | en düşük metal yayılımı %50 (≤ %60) — yayılım düşük, değerli metal olasılığı yüksek |
| cihaz-ble-20261114-172744-210.bin | bin | 2 | 1 | 6 | belirsiz | en düşük metal yayılımı %100 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261114-180447-437.bin | bin | 40 | 1,71 | 4 | düşük | en düşük metal yayılımı %171 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261115-111744-238.bin | bin | 5 | 1 | 2 | belirsiz | en düşük metal yayılımı %100 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261115-120500-640.bin | bin | 1 | 3 | 3 | düşük | en düşük metal yayılımı %300 (≥ %150) — yayılım geniş, oksitlenmiş taban metal okunur |
| cihaz-ble-20261115-153432-317.bin | bin | 4 | 1 | 3 | belirsiz | en düşük metal yayılımı %100 — eşikler arasında (%60–%150), olasılık yazılmadı |
| cihaz-ble-20261116-084559-778.bin | bin | 1 | 1 | 1 | belirsiz | en düşük metal yayılımı %100 — eşikler arasında (%60–%150), olasılık yazılmadı |

(78 dosya daha ölçüldü — tabloda ilk 40.)

## Karar

- Eşikler bu eksende **inert değil**: ölçülen 3359 metalin 103 tanesi (%3) keskin, 3128 tanesi (%93) oksitlenmiş bandında; iki uç da gerçek veride dolu.
- **Rozet kısmen doymuş**: 32 "yüksek" kararının 14 tanesi yayılım 0'dan geliyor (hale bulunamadı "yüksek" okunuyor) — `classifyMetalSpread`in "yokluk kanıt değil" kapısıyla çelişen kısım.

## Eşik dosyası

- `shared/metalSignature.json` **yok**; kalibrasyon artık bu dosyayı YAZMIYOR (yazıcı 0.4.724'te kaldırıldı: okuyucusu yoktu).
- eşiklerin tek kaynağı `ui/hybrid/metalSignature.js` sabitleridir (SPREAD_SHARP 0.6 · SPREAD_OXIDIZED 1.5).
- metal sınıfı sözlüğü `precious` / `oxidized` / `uncertain`

## Sınır

- `metalSpread` üretimin KENDİ hale/çekirdek sayımıdır (`haloCellsForCluster` / `coreCells`), yani eşikler doğru eksende sınanır; bağımsız zemin gerçeği DEĞİLDİR (kayıtlarda nesne etiketi yok).
- `.dat` dosyaları operatörün metin ölçümleridir; uygulamanın kayıt/içe aktarma biçimi değildir — ızgara/tespit fonksiyonları üretimden, çerçeve ölçülen sınırlardan kurulur.
- Karar kuralı (en düşük yayılımı okuma) DEĞİŞTİRİLMEDİ; yalnız ölçüldü.
