# P0 — Tarama dönüşü akışta görünüyor mu?

- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Sinyaller: sayaç boşluğu (`stepGap`) · |B| çukuru (`magDip`) · eğim sıçraması (`tiltJump`)
- Eşleşme toleransı: satır sayısının %1'i
- Aday eşikleri (HÜKÜM DEĞİL): |B| medyanın %60 altı · eğim sıçraması 45° · yumuşatma 5/3 satır
- Ölçüm: 2026-11-10T13:14:53.465Z

## Kayıt başına

| kayıt | satır | sayaç | |B| | eğim | eğim kaynağı | eğim yoksa sebep |
|---|---|---|---|---|---|---|
| cihaz-ble-20261110-125559-269.bin | 7513 | 0 | 0 | 0 | gravity-pair | ölçüldü |
| cihaz-ble-20261110-123849-305.bin | 4348 | 0 | 16 | 1 | gravity-pair | ölçüldü |
| cihaz-ble-20261110-123700-736.bin | 1762 | 0 | 0 | 0 | gravity-pair | ölçüldü |
| cihaz-ble-20261110-110610-601.bin | 8932 | 0 | 23 | 7 | gravity-pair | ölçüldü |
| cihaz-ble-20261110-110600-137.bin | 39 | 0 | 0 | 0 | gravity-pair | ölçüldü |
| cihaz-ble-20261110-110314-045.bin | 1330 | 0 | 0 | 0 | gravity-pair | ölçüldü |

## Sinyal toplamı

| sinyal | ölçüldü | sınır (toplam) | sınır bulan kayıt | kararlılık (ilk %80 → tam) |
|---|---|---|---|---|
| sayaç boşluğu | 0/6 | 0 | 0 | — |
| |B| çukuru | 6/6 | 39 | 2 | %32 |
| eğim sıçraması | 6/6 | 8 | 2 | %33 |

## Sinyal çifti anlaşması

| çift | kayıt | A payı | B payı | en az bir eşleşen kayıt |
|---|---|---|---|---|
| magDip|tiltJump | 6 | %5 | %31 | 2/6 |

## Sonuç (ölçülen sayıdan türetildi)

- sınırlar bulundu ama sinyaller anlaşmıyor — tek başına dönüş kanıtı değil

## Sınırlar (hüküm değil)

- Sinyaller DÖNÜŞ ANI adayı üretir; yön (yaw) bu cihazda ölçülemiyor (`heading` kapısı: DC/SD 0,029–0,14 < 3).
- Sayaç sütunu yoksa `stepGap` ölçülemedi der; uydurma sayaç yazılmadı.
- "Kararlılık" ilk %80'lik dilimde bulunan sınırların tam seride de bulunma payıdır; "gerçek dönüş" etiketi yoktur (referans ölçüm yok).
- Eşikler adaydır (`MAG_DIP_RATIO`, `TILT_JUMP_DEG`); bu raporla üretim eşiği DEĞİŞTİRİLMEZ.
