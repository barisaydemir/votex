# Konum kapısı — neden reddediyor, başka kanal var mı?

Tarih: 2026-11-06T06:12:52.386Z · kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Eşleme: `ble:PROTON` → x_pos #1 · y_pos #2 · birim alanı YOK → varsayılan cm
Kapı: `positionPairEvidence` · iki eksen ≥ 0,5 m · |çift| CV > 0,2 · salınım ≥ 0,5 m · yürüyüş izi (net/yol) ≥ 0,05

## 1) Kayıtlı çift (#1/#2) — kapı kararı

| kayıt | satır | bozuk satır | |çift| CV | salınım (m) | kapı | karar |
|---|---|---|---|---|---|---|
| cihaz-ble-20261105-151510-481.bin | 54480 | 0 | %6,3 | 9,1 | RED | konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %6,3 ≤ %20 · salınım 9,1 m) — dönen çift eğim/yönelimdir (yer |
| cihaz-ble-20261105-143212-892.bin | 6237 | 0 | %8,6 | 18,05 | RED | konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %8,6 ≤ %20 · salınım 18,05 m) — dönen çift eğim/yönelimdir (y |
| cihaz-ble-20261105-101935-427.bin | — | — | — | — | — | satır yok (0) |
| cihaz-ble-20261105-093154-591.bin | 24738 | 0 | %3,2 | 20,12 | RED | konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %3,2 ≤ %20 · salınım 20,12 m) — dönen çift eğim/yönelimdir (y |

Not: `votex-ble-12` hazır profili `#2/#3` eşler; bu makinenin kayıtlı eşlemesi `#1/#2`. İkisi de aynı yerçekimi üçlüsünden (`#1–#3`) ikişer bileşendir.

## 2) Sütun imzaları (ham birim) — hangi kanal sayaç/konum gibi?

`adım tutarlılığı` = aynı yönde giden ardışık farkların payı (sayaçta yüksek) · `ilerleme` = |son−ilk| / Σ|fark| (sayaçta ≈1, gürültüde ≈0) · `SNR` = açıklık / fark MAD.

### cihaz-ble-20261105-151510-481.bin (54480 satır)

| alan | min | max | açıklık | tekil | fark MAD | SNR | ilerleme | adım tutarlılığı | tutma payı |
|---|---|---|---|---|---|---|---|---|---|
| #1 | -226 | 340 | 566 | 133 | 2 | 283 | 0 | 0,44 | 0,12 |
| #2 | 456 | 1366 | 910 | 206 | 2 | 455 | 0 | 0,44 | 0,13 |
| #3 | 218 | 924 | 706 | 222 | 3 | 235,33 | 0 | 0,45 | 0,1 |
| #4 | -549 | 899 | 1448 | 204 | 3 | 482,67 | 0 | 0,45 | 0,1 |
| #5 | -884 | 981 | 1865 | 208 | 3 | 621,67 | 0 | 0,45 | 0,11 |
| #6 | -1006 | 841 | 1847 | 194 | 2 | 923,5 | 0 | 0,44 | 0,12 |
| #7 | -68 | 65 | 133 | 54 | 1 | 133 | 0 | 0,28 | 0,45 |
| #8 | -259 | -181 | 78 | 60 | 1 | 78 | 0 | 0,26 | 0,48 |
| #9 | -138 | 74 | 212 | 103 | 0 | ∞ | 0 | 0,24 | 0,51 |
| #10 | -868 | 2096 | 2964 | 1136 | 11 | 269,45 | 0 | 0,5 | 0,02 |
| #11 | 0 | 0 | 0 | 1 | 0 | ∞ | 0 | 0 | 1 |
| #12 | 4 | 291 | 287 | 73 | 1 | 287 | 0 | 0,35 | 0,29 |

Üçlü büyüklükleri: `#1–#3` ort 1039,03 · CV %0,51 · `#7–#9` ort 246,35 · CV %1,02

### cihaz-ble-20261105-143212-892.bin (6237 satır)

| alan | min | max | açıklık | tekil | fark MAD | SNR | ilerleme | adım tutarlılığı | tutma payı |
|---|---|---|---|---|---|---|---|---|---|
| #1 | -1020 | 785 | 1805 | 483 | 3 | 601,67 | 0 | 0,46 | 0,1 |
| #2 | 79 | 1283 | 1204 | 373 | 2 | 602 | 0 | 0,44 | 0,12 |
| #3 | -435 | 1060 | 1495 | 581 | 3 | 498,33 | 0,01 | 0,46 | 0,09 |
| #4 | -670 | 1931 | 2601 | 515 | 3 | 867 | 0 | 0,46 | 0,08 |
| #5 | -1197 | 944 | 2141 | 513 | 3 | 713,67 | 0 | 0,46 | 0,09 |
| #6 | -1685 | 1658 | 3343 | 460 | 3 | 1114,33 | 0 | 0,45 | 0,1 |
| #7 | -200 | 150 | 350 | 242 | 1 | 350 | 0,02 | 0,29 | 0,44 |
| #8 | -259 | 16 | 275 | 185 | 1 | 275 | 0 | 0,3 | 0,41 |
| #9 | -207 | 174 | 381 | 259 | 1 | 381 | 0,01 | 0,27 | 0,45 |
| #10 | -2644 | 5787 | 8431 | 1266 | 13 | 648,54 | 0,01 | 0,5 | 0,02 |
| #11 | 0 | 0 | 0 | 1 | 0 | ∞ | 0 | 0 | 1 |
| #12 | 4 | 679 | 675 | 234 | 1 | 675 | 0 | 0,32 | 0,36 |

Üçlü büyüklükleri: `#1–#3` ort 1039,34 · CV %1,59 · `#7–#9` ort 248,49 · CV %2,2

### cihaz-ble-20261105-093154-591.bin (24738 satır)

| alan | min | max | açıklık | tekil | fark MAD | SNR | ilerleme | adım tutarlılığı | tutma payı |
|---|---|---|---|---|---|---|---|---|---|
| #1 | -1140 | 872 | 2012 | 1096 | 3 | 670,67 | 0 | 0,45 | 0,1 |
| #2 | -154 | 1201 | 1355 | 771 | 2 | 677,5 | 0 | 0,45 | 0,11 |
| #3 | -576 | 911 | 1487 | 964 | 3 | 495,67 | 0 | 0,46 | 0,09 |
| #4 | -1667 | 1644 | 3311 | 1007 | 3 | 1103,67 | 0 | 0,46 | 0,08 |
| #5 | -821 | 1464 | 2285 | 942 | 3 | 761,67 | 0 | 0,46 | 0,09 |
| #6 | -1464 | 1072 | 2536 | 926 | 3 | 845,33 | 0 | 0,45 | 0,11 |
| #7 | -228 | 215 | 443 | 394 | 1 | 443 | 0 | 0,26 | 0,47 |
| #8 | -262 | 73 | 335 | 264 | 1 | 335 | 0 | 0,3 | 0,41 |
| #9 | -162 | 127 | 289 | 283 | 1 | 289 | 0 | 0,27 | 0,46 |
| #10 | -3735 | 8968 | 12703 | 2313 | 13 | 977,15 | 0 | 0,5 | 0,02 |
| #11 | 0 | 0 | 0 | 1 | 0 | ∞ | 0 | 0 | 1 |
| #12 | 5 | 361 | 356 | 288 | 3 | 118,67 | 0 | 0,43 | 0,14 |

Üçlü büyüklükleri: `#1–#3` ort 1044,22 · CV %1,15 · `#7–#9` ort 251,27 · CV %2,18

## 3) 66 çiftin taraması — kapıyı geçen / yürüyüş gibi olan

| kayıt | rotating | static | stuck | no-walk | measured | en yüksek ilerleme (hangi çift) |
|---|---|---|---|---|---|---|
| cihaz-ble-20261105-151510-481.bin | 20 | 0 | 11 | 35 | 0 | yok |
| cihaz-ble-20261105-143212-892.bin | 12 | 0 | 11 | 43 | 0 | yok |
| cihaz-ble-20261105-093154-591.bin | 20 | 0 | 11 | 35 | 0 | yok |

### En yüksek yürüyüş oranı (ilk 6 — kapı kararı sütunda)

| kayıt | çift | kapı | ilerleme | yol (m) | net (m) | CV | salınım (m) | X / Y salınımı (m) |
|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261105-151510-481.bin | #9/#11 | stuck | 0 | 334,6 | 1,15 | %18,4 | 2,12 | 2,12 / 0 |
| cihaz-ble-20261105-151510-481.bin | #11/#12 | stuck | 0 | 669,93 | 1,78 | %110,7 | 2,87 | 0 / 2,87 |
| cihaz-ble-20261105-151510-481.bin | #3/#9 | no-walk | 0 | 1839,42 | 2,97 | %29,7 | 7,06 | 7,06 / 2,12 |
| cihaz-ble-20261105-151510-481.bin | #3/#11 | stuck | 0 | 1724,94 | 2,74 | %30,5 | 7,06 | 7,06 / 0 |
| cihaz-ble-20261105-151510-481.bin | #3/#12 | no-walk | 0 | 2008,73 | 3,27 | %22,4 | 7,06 | 7,06 / 2,87 |
| cihaz-ble-20261105-151510-481.bin | #7/#9 | rotating | 0 | 636,32 | 1,16 | %10,3 | 2,12 | 1,33 / 2,12 |
| cihaz-ble-20261105-143212-892.bin | #7/#11 | stuck | 0,01 | 74,35 | 0,86 | %29,3 | 3,5 | 3,5 / 0 |
| cihaz-ble-20261105-143212-892.bin | #7/#9 | no-walk | 0,01 | 114,46 | 0,93 | %30,5 | 3,81 | 3,5 / 3,81 |
| cihaz-ble-20261105-143212-892.bin | #11/#12 | stuck | 0,01 | 140,37 | 1,1 | %127,6 | 6,75 | 0 / 6,75 |
| cihaz-ble-20261105-143212-892.bin | #3/#7 | no-walk | 0,01 | 464,32 | 3,04 | %29,8 | 14,95 | 14,95 / 3,5 |
| cihaz-ble-20261105-143212-892.bin | #3/#11 | stuck | 0,01 | 441,71 | 2,92 | %31,3 | 14,95 | 14,95 / 0 |
| cihaz-ble-20261105-143212-892.bin | #7/#8 | rotating | 0,01 | 118,46 | 0,87 | %9,5 | 3,5 | 3,5 / 2,75 |
| cihaz-ble-20261105-093154-591.bin | #1/#2 | rotating | 0 | 2028,74 | 0,02 | %3,2 | 20,12 | 20,12 / 13,55 |
| cihaz-ble-20261105-093154-591.bin | #1/#3 | no-walk | 0 | 2096,21 | 0,05 | %28,2 | 20,12 | 20,12 / 14,87 |
| cihaz-ble-20261105-093154-591.bin | #1/#4 | no-walk | 0 | 3591,8 | 0,02 | %161,3 | 33,11 | 20,12 / 33,11 |
| cihaz-ble-20261105-093154-591.bin | #1/#5 | no-walk | 0 | 3418,14 | 0,02 | %157,4 | 22,85 | 20,12 / 22,85 |
| cihaz-ble-20261105-093154-591.bin | #1/#6 | no-walk | 0 | 3146,88 | 0,03 | %162,8 | 25,36 | 20,12 / 25,36 |
| cihaz-ble-20261105-093154-591.bin | #1/#7 | no-walk | 0 | 1364,04 | 0,11 | %129,7 | 20,12 | 20,12 / 4,43 |

## 4) Hüküm (ölçülen satırlardan)

- cihaz-ble-20261105-151510-481.bin: kayıtlı çift CV %6,3 · salınım 9,1 m → rotating; 66 çift: rotating 20 · static 0 · stuck 11 · no-walk 35 · **measured 0** (en yüksek ilerleme 0).
- cihaz-ble-20261105-143212-892.bin: kayıtlı çift CV %8,6 · salınım 18,05 m → rotating; 66 çift: rotating 12 · static 0 · stuck 11 · no-walk 43 · **measured 0** (en yüksek ilerleme 0).
- cihaz-ble-20261105-101935-427.bin: satır yok (0)
- cihaz-ble-20261105-093154-591.bin: kayıtlı çift CV %3,2 · salınım 20,12 m → rotating; 66 çift: rotating 20 · static 0 · stuck 11 · no-walk 35 · **measured 0** (en yüksek ilerleme 0).
- Kapının `measured` dediği çift bulunan kayıt: **0/3**.
- cihaz-ble-20261105-151510-481.bin: `#1–#3` büyüklük ort 1039,03 (CV %0,51) · `#7–#9` ort 246,35 (CV %1,02) → iki üçlü de SABİT büyüklüklü; `#1–#3` dışında kalan kapıyı geçen çift 0, en iyi ilerleme —.
- cihaz-ble-20261105-143212-892.bin: `#1–#3` büyüklük ort 1039,34 (CV %1,59) · `#7–#9` ort 248,49 (CV %2,2) → iki üçlü de SABİT büyüklüklü; `#1–#3` dışında kalan kapıyı geçen çift 0, en iyi ilerleme —.
- cihaz-ble-20261105-093154-591.bin: `#1–#3` büyüklük ort 1044,22 (CV %1,15) · `#7–#9` ort 251,27 (CV %2,18) → iki üçlü de SABİT büyüklüklü; `#1–#3` dışında kalan kapıyı geçen çift 0, en iyi ilerleme —.
- #12 (tarama/sayaç kanalı) tek başına: cihaz-ble-20261105-151… #12 ilerleme 0 · tutarlılık 0,35 · SNR 287 · cihaz-ble-20261105-143… #12 ilerleme 0 · tutarlılık 0,32 · SNR 675 · cihaz-ble-20261105-093… #12 ilerleme 0 · tutarlılık 0,43 · SNR 118,67
