# CANLI harita — operatör metrajı + adım ızgarası ölçümü

Tarih: 2026-11-06T06:38:48.257Z · kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Operatör metrajı: **11 × 6,3 m** (ekrandaki TÜNEL ölçüsü — beyan)

| kayıt | satır | sayaç sütunu | sıra ızgarası (metrajsız) | eski yedek: eğim yayı (hücre) | metraj ızgarası | doluluk | örnek/hücre | tespit | karıştırılmış kontrol |
|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261105-151510-481.bin | 54480 | YOK | 233×234 | 169 | 127×72 (0,09 × 0,09 m) | %75,59 | 7,88 | 2 | 2 |
| cihaz-ble-20261105-143212-892.bin | 6237 | YOK | 79×79 | 432 | 104×60 (0,11 × 0,11 m) | %92,26 | 1,08 | 56 | 19 |
| cihaz-ble-20261105-101935-427.bin | 0 | — | — | — | — | — | — | — | ölçülemedi (satır az) |
| cihaz-ble-20261105-093154-591.bin | 24738 | YOK | 157×158 | 400 | 127×72 (0,09 × 0,09 m) | %75,59 | 3,58 | 76 | 40 |
| cihaz-ble-20261104-161306-264.bin | 2764 | YOK | 53×53 | 76 | 69×41 (0,16 × 0,15 m) | %97,7 | 1 | 20 | 0 |

## 2) Hücre boyu taraması — gerçek sıra ızgarası vs KARIŞTIRILMIŞ kontrol

| kayıt | hücre (m) | ızgara | dolu hücre | örnek/hücre | tespit | kontrol | ayrışma |
|---|---|---|---|---|---|---|---|
| cihaz-ble-20261105-151510-481.bin | 0,1 | 110×63 | 5991 | 8 | 14 | 5 | +9 |
| cihaz-ble-20261105-151510-481.bin | 0,25 | 44×25 | 1090 | 49,98 | 1 | 0 | +1 |
| cihaz-ble-20261105-151510-481.bin | 0,5 | 22×13 | 286 | 190,49 | 1 | 0 | +1 |
| cihaz-ble-20261105-151510-481.bin | 1 | 11×6 | 66 | 825,45 | 1 | 0 | +1 |
| cihaz-ble-20261105-143212-892.bin | 0,1 | 110×63 | 5418 | 1 | 60 | 33 | +27 |
| cihaz-ble-20261105-143212-892.bin | 0,25 | 44×25 | 1040 | 6 | 20 | 3 | +17 |
| cihaz-ble-20261105-143212-892.bin | 0,5 | 22×13 | 284 | 21,96 | 10 | 3 | +7 |
| cihaz-ble-20261105-143212-892.bin | 1 | 11×6 | 66 | 94,5 | 2 | 0 | +2 |
| cihaz-ble-20261105-093154-591.bin | 0,1 | 110×63 | 5366 | 4 | 97 | 37 | +60 |
| cihaz-ble-20261105-093154-591.bin | 0,25 | 44×25 | 1076 | 22,99 | 34 | 8 | +26 |
| cihaz-ble-20261105-093154-591.bin | 0,5 | 22×13 | 285 | 86,8 | 11 | 3 | +8 |
| cihaz-ble-20261105-093154-591.bin | 1 | 11×6 | 66 | 374,82 | 4 | 0 | +4 |
| cihaz-ble-20261104-161306-264.bin | 0,1 | 110×63 | 2386 | 1 | 25 | 4 | +21 |
| cihaz-ble-20261104-161306-264.bin | 0,25 | 44×25 | 872 | 3 | 7 | 1 | +6 |
| cihaz-ble-20261104-161306-264.bin | 0,5 | 22×13 | 277 | 9,98 | 1 | 0 | +1 |
| cihaz-ble-20261104-161306-264.bin | 1 | 11×6 | 66 | 41,88 | 0 | 0 | 0 |

## 3) MEKÂNSAL TUTARLILIK (doluluk) — gerçek vs karıştırılmış kontrol

`doluluk` = kümenin hücre sayısı / kapladığı dikdörtgen (1 = dikdörtgen tamamen dolu, küçük = dağınık zincir).

| kayıt | Moran I (gerçek) | Moran I (kontrol) | tespit | hücre medyan | komşuluk ort/medyan | kontrol tespit | kontrol komşuluk ort/medyan |
|---|---|---|---|---|---|---|---|
| cihaz-ble-20261105-151510-481.bin | 0,18 | 0 | 2 | 3 | 226,45 / 273,7 | 2 | 1,21 / 1,71 |
| cihaz-ble-20261105-143212-892.bin | 0,25 | 0,01 | 56 | 2 | 7,66 / 4,69 | 19 | 4,78 / 2,06 |
| cihaz-ble-20261105-093154-591.bin | 0,18 | 0 | 76 | 3 | 216,21 / 4,1 | 40 | 13,08 / 1,09 |
| cihaz-ble-20261104-161306-264.bin | 0,14 | -0,02 | 20 | 2 | 12,29 / 10,86 | 0 | — / — |

## 4) Komşuluk eşiği taraması — eşiğin ÜSTÜNDE kalan tespit (gerçek / kontrol)

| kayıt | 0 | 0,05 | 0,1 | 0,2 | 0,5 |
|---|---|---|---|---|---|
| cihaz-ble-20261105-151510-481.bin | 2 / 2 | 2 / 2 | 2 / 2 | 2 / 2 | 2 / 2 |
| cihaz-ble-20261105-143212-892.bin | 56 / 19 | 56 / 19 | 56 / 19 | 56 / 19 | 56 / 19 |
| cihaz-ble-20261105-093154-591.bin | 76 / 40 | 76 / 40 | 76 / 40 | 76 / 40 | 76 / 40 |
| cihaz-ble-20261104-161306-264.bin | 20 / 0 | 20 / 0 | 20 / 0 | 20 / 0 | 20 / 0 |

## Hüküm (ölçülen satırlardan)

- cihaz-ble-20261105-151510-481.bin: 54480 satır · sayaç sütunu YOK → adım SIRADAN · metrajsız ızgara kuruluyor · metraj ızgarası 9144 hücre (6912 dolu, %75,59) · tespit 2 (karıştırılmış kontrolde 2).
- cihaz-ble-20261105-143212-892.bin: 6237 satır · sayaç sütunu YOK → adım SIRADAN · metrajsız ızgara kuruluyor · metraj ızgarası 6240 hücre (5757 dolu, %92,26) · tespit 56 (karıştırılmış kontrolde 19).
- cihaz-ble-20261105-093154-591.bin: 24738 satır · sayaç sütunu YOK → adım SIRADAN · metrajsız ızgara kuruluyor · metraj ızgarası 9144 hücre (6912 dolu, %75,59) · tespit 76 (karıştırılmış kontrolde 40).
- cihaz-ble-20261104-161306-264.bin: 2764 satır · sayaç sütunu YOK → adım SIRADAN · metrajsız ızgara kuruluyor · metraj ızgarası 2829 hücre (2764 dolu, %97,7) · tespit 20 (karıştırılmış kontrolde 0).

- Operatör metrajı + sıra ızgarası kurulabilen kayıt: **4/4**.
- Yedek yol (kapı reddinde eğim yayı) hücre sayısı: 169 · 432 · 400 · 76 — eğim yayı haritayı doldurmaz.
- Mekânsal tutarlılık kapısı (`MIN_CLUSTER_COHESION` = 0,5): kontrolün gerçeği GEÇTİĞİ kayıt **0/4** (kapı öncesi 4/4 idi); hücre boyu taramasında da 16/16 satırda kontrol ≥ gerçek değil.

