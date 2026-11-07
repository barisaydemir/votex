# CANLI boşluk ölçümü — düşük tohum (medyan − 1,75σ) geçen bitişik hücreler

Tarih: 2026-11-06T05:35:26.898Z · kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Eşleme: `ble:PROTON` → {"bz":"#8","by":"#5","value":"#10","y_pos":"#2","x_pos":"#1","bx":"#4"} (birim cm)
Kontrol: `bz` → #6, `value` çıkarıldı (kayıtlı eşleme DEĞİŞTİRİLMEDİ)
Kapılar: en az 3 hücre · en uzun açıklık ≥ 0.5 m · tohum LOW_FIELD_K = 1.75σ

## 1) Kayıt başına (tüm noktalar tek ızgarada)

| kayıt | eşleme | nokta | hücre | ızgara | eşik (nT) | düşük hücre | düşük küme | en büyük küme (hücre · m × m) | kapıyı geçen | BOŞLUK (3B) |
|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261105-151510-481.bin | kayıtlı | — | — | — | — | — | — | — | — | ölçülemedi: konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %6,3 ≤ %20 · salınım 9,1 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil |
| cihaz-ble-20261105-151510-481.bin | bz→#6 | — | — | — | — | — | — | — | — | ölçülemedi: konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %6,3 ≤ %20 · salınım 9,1 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil |
| cihaz-ble-20261105-143212-892.bin | kayıtlı | — | — | — | — | — | — | — | — | ölçülemedi: konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %8,6 ≤ %20 · salınım 18,05 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil |
| cihaz-ble-20261105-143212-892.bin | bz→#6 | — | — | — | — | — | — | — | — | ölçülemedi: konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %8,6 ≤ %20 · salınım 18,05 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil |
| cihaz-ble-20261105-093154-591.bin | kayıtlı | — | — | — | — | — | — | — | — | ölçülemedi: konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %3,2 ≤ %20 · salınım 20,12 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil |
| cihaz-ble-20261105-093154-591.bin | bz→#6 | — | — | — | — | — | — | — | — | ölçülemedi: konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %3,2 ≤ %20 · salınım 20,12 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil |
| cihaz-ble-20261104-161306-264.bin | kayıtlı | — | — | — | — | — | — | — | — | ölçülemedi: konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %10,3 ≤ %20 · salınım 11,73 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil |
| cihaz-ble-20261104-161306-264.bin | bz→#6 | — | — | — | — | — | — | — | — | ölçülemedi: konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %10,3 ≤ %20 · salınım 11,73 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil |

## 1b) Sinyal düzeyi — konum reddedildiğinde |B| serisinde ARDIŞIK düşük okumalar (mekânsal değil)

| kayıt | satır | okuma | medyan | σ | eşik (nT) | düşük okuma | oran | düşük blok | en uzun blok (okuma · aralık) |
|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261105-151510-481.bin | 54480 | 54480 | 235.07 | 1.37 | 232.67 | 985 | %1.81 | 732 | 25 · 19819–19843 |
| cihaz-ble-20261105-143212-892.bin | 6237 | 6237 | 237.21 | 1.57 | 234.46 | 778 | %12.47 | 206 | 29 · 5123–5151 |
| cihaz-ble-20261105-093154-591.bin | 24738 | 24738 | 246.3 | 1.53 | 243.63 | 1196 | %4.83 | 560 | 43 · 2762–2804 |
| cihaz-ble-20261104-161306-264.bin | 2808 | 2808 | 243.25 | 1.29 | 241 | 70 | %2.49 | 20 | 25 · 49–73 |

### Sinyal — segment başına (8 eşit okuma dilimi)

| kayıt | segment | satır | okuma | düşük okuma | oran | en uzun blok |
|---|---|---|---|---|---|---|
| cihaz-ble-20261105-151510-481.bin | 1/8 | 0–6809 | 6810 | 95 | %1.4 | 3 |
| cihaz-ble-20261105-151510-481.bin | 2/8 | 6810–13619 | 6810 | 254 | %3.73 | 3 |
| cihaz-ble-20261105-151510-481.bin | 3/8 | 13620–20429 | 6810 | 269 | %3.95 | 25 |
| cihaz-ble-20261105-151510-481.bin | 4/8 | 20430–27239 | 6810 | 5 | %0.07 | 2 |
| cihaz-ble-20261105-151510-481.bin | 5/8 | 27240–34049 | 6810 | 44 | %0.65 | 3 |
| cihaz-ble-20261105-151510-481.bin | 6/8 | 34050–40859 | 6810 | 44 | %0.65 | 2 |
| cihaz-ble-20261105-151510-481.bin | 7/8 | 40860–47669 | 6810 | 59 | %0.87 | 2 |
| cihaz-ble-20261105-151510-481.bin | 8/8 | 47670–54479 | 6810 | 215 | %3.16 | 3 |
| cihaz-ble-20261105-143212-892.bin | 1/8 | 0–779 | 780 | 120 | %15.38 | 14 |
| cihaz-ble-20261105-143212-892.bin | 2/8 | 780–1559 | 780 | 0 | %0 | 0 |
| cihaz-ble-20261105-143212-892.bin | 3/8 | 1560–2339 | 780 | 0 | %0 | 0 |
| cihaz-ble-20261105-143212-892.bin | 4/8 | 2340–3119 | 780 | 2 | %0.26 | 1 |
| cihaz-ble-20261105-143212-892.bin | 5/8 | 3120–3899 | 780 | 2 | %0.26 | 1 |
| cihaz-ble-20261105-143212-892.bin | 6/8 | 3900–4679 | 780 | 3 | %0.38 | 2 |
| cihaz-ble-20261105-143212-892.bin | 7/8 | 4680–5459 | 780 | 136 | %17.44 | 29 |
| cihaz-ble-20261105-143212-892.bin | 8/8 | 5460–6236 | 777 | 515 | %66.28 | 17 |
| cihaz-ble-20261105-093154-591.bin | 1/8 | 0–3092 | 3093 | 363 | %11.74 | 43 |
| cihaz-ble-20261105-093154-591.bin | 2/8 | 3093–6185 | 3093 | 273 | %8.83 | 20 |
| cihaz-ble-20261105-093154-591.bin | 3/8 | 6186–9278 | 3093 | 445 | %14.39 | 40 |
| cihaz-ble-20261105-093154-591.bin | 4/8 | 9279–12371 | 3093 | 79 | %2.55 | 17 |
| cihaz-ble-20261105-093154-591.bin | 5/8 | 12372–15464 | 3093 | 12 | %0.39 | 2 |
| cihaz-ble-20261105-093154-591.bin | 6/8 | 15465–18557 | 3093 | 8 | %0.26 | 1 |
| cihaz-ble-20261105-093154-591.bin | 7/8 | 18558–21650 | 3093 | 8 | %0.26 | 2 |
| cihaz-ble-20261105-093154-591.bin | 8/8 | 21651–24737 | 3087 | 8 | %0.26 | 2 |
| cihaz-ble-20261104-161306-264.bin | 1/8 | 0–350 | 351 | 65 | %18.52 | 25 |
| cihaz-ble-20261104-161306-264.bin | 2/8 | 351–701 | 351 | 1 | %0.28 | 1 |
| cihaz-ble-20261104-161306-264.bin | 3/8 | 702–1052 | 351 | 0 | %0 | 0 |
| cihaz-ble-20261104-161306-264.bin | 4/8 | 1053–1403 | 351 | 0 | %0 | 0 |
| cihaz-ble-20261104-161306-264.bin | 5/8 | 1404–1754 | 351 | 0 | %0 | 0 |
| cihaz-ble-20261104-161306-264.bin | 6/8 | 1755–2105 | 351 | 0 | %0 | 0 |
| cihaz-ble-20261104-161306-264.bin | 7/8 | 2106–2456 | 351 | 3 | %0.85 | 2 |
| cihaz-ble-20261104-161306-264.bin | 8/8 | 2457–2807 | 351 | 1 | %0.28 | 1 |

## 2) Segment başına — kayıtlı eşleme (kayıt 8 eşit nokta dilimine bölündü; "süre" nokta aralığıdır)

## 3) Hüküm (ölçülen satırlardan)

