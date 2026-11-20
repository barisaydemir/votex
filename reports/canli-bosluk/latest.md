# CANLI boşluk ölçümü — düşük tohum (medyan − 1,75σ) geçen bitişik hücreler

Tarih: 2026-11-17T12:17:34.736Z · kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Eşleme: `ble:PROTON` → {"y_pos":"#2","value":"#10","by":"#5","x_pos":"#1","bz":"#8","bx":"#4"} (birim m)
Kontrol: `bz` → #6, `value` çıkarıldı (kayıtlı eşleme DEĞİŞTİRİLMEDİ)
Kapılar: en az 3 hücre · en uzun açıklık ≥ 0.5 m · tohum LOW_FIELD_K = 1.75σ

## 1) Kayıt başına (tüm noktalar tek ızgarada)

| kayıt | eşleme | nokta | hücre | ızgara | eşik (nT) | düşük hücre | düşük küme | en büyük küme (hücre · m × m) | kapıyı geçen | BOŞLUK (3B) |
|---|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261117-121503-946.bin | kayıtlı | — | — | — | — | — | — | — | — | ölçülemedi: konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %10,6 ≤ %20 · salınım 2059 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil |
| cihaz-ble-20261117-121503-946.bin | bz→#6 | — | — | — | — | — | — | — | — | ölçülemedi: konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %10,6 ≤ %20 · salınım 2059 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil |
| cihaz-ble-20261117-115605-250.bin | kayıtlı | — | — | — | — | — | — | — | — | ölçülemedi: konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %0,3 ≤ %20 · salınım 15 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil |
| cihaz-ble-20261117-115605-250.bin | bz→#6 | — | — | — | — | — | — | — | — | ölçülemedi: konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %0,3 ≤ %20 · salınım 15 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil |
| cihaz-ble-20261117-110904-910.bin | kayıtlı | — | — | — | — | — | — | — | — | ölçülemedi: konum yok — yürüyüş izi yok: net yer değiştirme 8,062 m / yol 129669,88 m = %0 < %5 — çift yerinde sayıyor, konum değil |
| cihaz-ble-20261117-110904-910.bin | bz→#6 | — | — | — | — | — | — | — | — | ölçülemedi: konum yok — yürüyüş izi yok: net yer değiştirme 8,062 m / yol 129669,88 m = %0 < %5 — çift yerinde sayıyor, konum değil |
| cihaz-ble-20261117-104526-281.bin | kayıtlı | — | — | — | — | — | — | — | — | ölçülemedi: konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %0,3 ≤ %20 · salınım 14 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil |
| cihaz-ble-20261117-104526-281.bin | bz→#6 | — | — | — | — | — | — | — | — | ölçülemedi: konum yok — konum çifti sabit büyüklüklü vektör (|çift| CV %0,3 ≤ %20 · salınım 14 m) — dönen çift eğim/yönelimdir (yerçekimi bileşenleri), konum değil |

## 1b) Sinyal düzeyi — konum reddedildiğinde |B| serisinde ARDIŞIK düşük okumalar (mekânsal değil)

| kayıt | satır | okuma | medyan | σ | eşik (nT) | düşük okuma | oran | düşük blok | en uzun blok (okuma · aralık) |
|---|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261117-121503-946.bin | 2278 | 2278 | 243.05 | 10.29 | 225.04 | 346 | %15.19 | 40 | 55 · 714–768 |
| cihaz-ble-20261117-115605-250.bin | 236 | 236 | 228.04 | 1.32 | 225.73 | 1 | %0.42 | 1 | 1 · 15–15 |
| cihaz-ble-20261117-110904-910.bin | 11282 | 11282 | 222.08 | 2.86 | 217.07 | 1742 | %15.44 | 231 | 166 · 4089–4254 |
| cihaz-ble-20261117-104526-281.bin | 288 | 288 | 224.01 | 1.28 | 221.77 | 2 | %0.69 | 2 | 1 · 38–38 |

### Sinyal — segment başına (8 eşit okuma dilimi)

| kayıt | segment | satır | okuma | düşük okuma | oran | en uzun blok |
|---|---|---|---|---|---|---|
| cihaz-ble-20261117-121503-946.bin | 1/8 | 0–284 | 285 | 3 | %1.05 | 1 |
| cihaz-ble-20261117-121503-946.bin | 2/8 | 285–569 | 285 | 21 | %7.37 | 7 |
| cihaz-ble-20261117-121503-946.bin | 3/8 | 570–854 | 285 | 184 | %64.56 | 55 |
| cihaz-ble-20261117-121503-946.bin | 4/8 | 855–1139 | 285 | 0 | %0 | 0 |
| cihaz-ble-20261117-121503-946.bin | 5/8 | 1140–1424 | 285 | 0 | %0 | 0 |
| cihaz-ble-20261117-121503-946.bin | 6/8 | 1425–1709 | 285 | 0 | %0 | 0 |
| cihaz-ble-20261117-121503-946.bin | 7/8 | 1710–1994 | 285 | 138 | %48.42 | 45 |
| cihaz-ble-20261117-121503-946.bin | 8/8 | 1995–2277 | 283 | 0 | %0 | 0 |
| cihaz-ble-20261117-115605-250.bin | 1/8 | 0–29 | 30 | 1 | %3.33 | 1 |
| cihaz-ble-20261117-115605-250.bin | 2/8 | 30–59 | 30 | 0 | %0 | 0 |
| cihaz-ble-20261117-115605-250.bin | 3/8 | 60–89 | 30 | 0 | %0 | 0 |
| cihaz-ble-20261117-115605-250.bin | 4/8 | 90–119 | 30 | 0 | %0 | 0 |
| cihaz-ble-20261117-115605-250.bin | 5/8 | 120–149 | 30 | 0 | %0 | 0 |
| cihaz-ble-20261117-115605-250.bin | 6/8 | 150–179 | 30 | 0 | %0 | 0 |
| cihaz-ble-20261117-115605-250.bin | 7/8 | 180–209 | 30 | 0 | %0 | 0 |
| cihaz-ble-20261117-115605-250.bin | 8/8 | 210–235 | 26 | 0 | %0 | 0 |
| cihaz-ble-20261117-110904-910.bin | 1/8 | 0–1410 | 1411 | 0 | %0 | 0 |
| cihaz-ble-20261117-110904-910.bin | 2/8 | 1411–2821 | 1411 | 86 | %6.09 | 15 |
| cihaz-ble-20261117-110904-910.bin | 3/8 | 2822–4232 | 1411 | 933 | %66.12 | 163 |
| cihaz-ble-20261117-110904-910.bin | 4/8 | 4233–5643 | 1411 | 723 | %51.24 | 122 |
| cihaz-ble-20261117-110904-910.bin | 5/8 | 5644–7054 | 1411 | 0 | %0 | 0 |
| cihaz-ble-20261117-110904-910.bin | 6/8 | 7055–8465 | 1411 | 0 | %0 | 0 |
| cihaz-ble-20261117-110904-910.bin | 7/8 | 8466–9876 | 1411 | 0 | %0 | 0 |
| cihaz-ble-20261117-110904-910.bin | 8/8 | 9877–11281 | 1405 | 0 | %0 | 0 |
| cihaz-ble-20261117-104526-281.bin | 1/8 | 0–35 | 36 | 0 | %0 | 0 |
| cihaz-ble-20261117-104526-281.bin | 2/8 | 36–71 | 36 | 1 | %2.78 | 1 |
| cihaz-ble-20261117-104526-281.bin | 3/8 | 72–107 | 36 | 1 | %2.78 | 1 |
| cihaz-ble-20261117-104526-281.bin | 4/8 | 108–143 | 36 | 0 | %0 | 0 |
| cihaz-ble-20261117-104526-281.bin | 5/8 | 144–179 | 36 | 0 | %0 | 0 |
| cihaz-ble-20261117-104526-281.bin | 6/8 | 180–215 | 36 | 0 | %0 | 0 |
| cihaz-ble-20261117-104526-281.bin | 7/8 | 216–251 | 36 | 0 | %0 | 0 |
| cihaz-ble-20261117-104526-281.bin | 8/8 | 252–287 | 36 | 0 | %0 | 0 |

## 2) Segment başına — kayıtlı eşleme (kayıt 8 eşit nokta dilimine bölündü; "süre" nokta aralığıdır)

## 3) Hüküm (ölçülen satırlardan)

