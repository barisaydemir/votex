# Canlı 3D ↔ kayıt analizi farkı

Klasör `C:\Users\cpbar\AppData\Roaming\Votex\recordings` · zincir: `radarDepthFromRecording` → `radarDepthFromPoints` (üretim, kopyasız).
Önek = canlı oturumun ara anı (veri büyümesi), tam = kayıt analizi.
Sınır: tespitler nesne kanıtı değildir; sayılar yalnız eşik/veri etkisini ayırır.

| kayıt | %25 | %50 | %75 | tam | hücre/ızgara | tepe→tam kayıp | 2 tur | 3 tur | 4 tur | 6 tur |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| cihaz-ble-20261127-151525-354.bin | 0 | 0 | 0 | 3 | 327/38 | 0 | 3 | 3 | 3 | 10 |
| cihaz-ble-20261127-151212-022.bin | 0 | 0 | 0 | 2 | 61/14 | 0 | 2 | 2 | 2 | 2 |
| cihaz-ble-20261127-150532-917.bin | 0 | 0 | 0 | 1 | 45/12 | 0 | 1 | 1 | 1 | 1 |
| cihaz-ble-20261127-150116-670.bin | 1 | 0 | 7 | 3 | 239/39 | 4 | 3 | 5 | 11 | 6 |
| cihaz-ble-20261127-103759-626.bin | 2 | 3 | 2 | 1 | 1194/35 | 2 | 4 | 8 | 7 | 13 |
| cihaz-ble-20261127-103612-715.bin | 7 | 9 | 1 | 1 | 1825/43 | 8 | 9 | 19 | 15 | 27 |
| cihaz-ble-20261127-102625-056.bin | 0 | 0 | 1 | 2 | 104/27 | 0 | 2 | 2 | 3 | 2 |
| cihaz-ble-20261127-091601-320.bin | 3 | 7 | 3 | 3 | 1280/36 | 4 | 9 | 7 | 14 | 17 |
| cihaz-ble-20261127-090522-464.bin | 7 | 14 | 27 | 29 | 1751/42 | 0 | 43 | 53 | 75 | 87 |
| cihaz-ble-20261127-090200-189.bin | 5 | 7 | 16 | 25 | 1678/41 | 0 | 32 | 40 | 48 | 60 |

## Toplam

- En dolu önekler: 88 tespit · yapısız 0/10
- Tam analiz (kayıt): 70 tespit · çizilen 0 · yapısız 0/10
- Önek tepesine göre kaybolan: 18 tespit
- Tam ilerlemeli · 2 tur: 108 tespit
- Tam ilerlemeli · 3 tur: 140 tespit
- Tam ilerlemeli · 4 tur: 179 tespit
- Tam ilerlemeli · 6 tur: 225 tespit
