# P0 — Tarama dönüşü akışta görünüyor mu?

<!-- AUTO:s0 -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Sinyaller: sayaç boşluğu (`stepGap`) · |B| çukuru (`magDip`) · eğim sıçraması (`tiltJump`)
- Eşleşme toleransı: satır sayısının %1'i
- Aday eşikleri (HÜKÜM DEĞİL): |B| medyanın %60 altı · eğim sıçraması 45° · yumuşatma 5/3 satır
- Ölçüm: 2026-12-13T13:11:23.429Z
<!-- /AUTO:s0 -->

## Kayıt başına

<!-- AUTO:s1 -->
| kayıt | satır | sayaç | |B| | eğim | eğim kaynağı | eğim yoksa sebep |
|---|---|---|---|---|---|---|
| cihaz-ble-20261213-113347-960.bin | 586 | 0 | 0 | 0 | gravity-pair | ölçüldü |
| cihaz-ble-20261213-113046-968.bin | 3372 | 0 | 6 | 0 | gravity-pair | ölçüldü |
| cihaz-ble-20261213-113017-489.bin | 538 | 0 | 0 | 0 | gravity-pair | ölçüldü |
| cihaz-ble-20261213-113003-037.bin | 125 | 0 | 0 | 0 | gravity-pair | ölçüldü |
| cihaz-ble-20261213-112934-253.bin | 540 | 0 | 0 | 0 | gravity-pair | ölçüldü |
| cihaz-ble-20261213-112913-743.bin | 319 | 0 | 6 | 0 | gravity-pair | ölçüldü |
<!-- /AUTO:s1 -->

## Sinyal toplamı

<!-- AUTO:s2 -->
| sinyal | ölçüldü | sınır (toplam) | sınır bulan kayıt | kararlılık (ilk %80 → tam) |
|---|---|---|---|---|
| sayaç boşluğu | 0/6 | 0 | 0 | — |
| |B| çukuru | 5/6 | 12 | 2 | %40 |
| eğim sıçraması | 6/6 | 0 | 0 | %0 |
<!-- /AUTO:s2 -->

## Sinyal çifti anlaşması

<!-- AUTO:s3 -->
| çift | kayıt | A payı | B payı | en az bir eşleşen kayıt |
|---|---|---|---|---|
| magDip|tiltJump | 5 | %0 | %0 | 0/5 |
<!-- /AUTO:s3 -->

## Sonuç (ölçülen sayıdan türetildi)

<!-- AUTO:s4 -->
- sınırlar bulundu ama sinyaller anlaşmıyor — tek başına dönüş kanıtı değil
<!-- /AUTO:s4 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s5 -->
- Sinyaller DÖNÜŞ ANI adayı üretir; yön (yaw) bu cihazda ölçülemiyor (`heading` kapısı: DC/SD 0,029–0,14 < 3).
- Sayaç sütunu yoksa `stepGap` ölçülemedi der; uydurma sayaç yazılmadı.
- "Kararlılık" ilk %80'lik dilimde bulunan sınırların tam seride de bulunma payıdır; "gerçek dönüş" etiketi yoktur (referans ölçüm yok).
- Eşikler adaydır (`MAG_DIP_RATIO`, `TILT_JUMP_DEG`); bu raporla üretim eşiği DEĞİŞTİRİLMEZ.
<!-- /AUTO:s5 -->
