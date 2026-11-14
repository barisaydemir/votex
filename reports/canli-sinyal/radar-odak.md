# Radar kipi — hedefe kilitli çekim (önce/sonra)

Tarih: 10 Kasım 2026 · Durum: ölçüldü (gerçek kayıtlar, üretim zinciri)

Ölçülen: hedef gövdenin **dikey kadraj payı** (ekran yüksekliğinin oranı).
ÖNCE = bugünkü içerik kadrajı (`frameLiveScene`); SONRA = hedef kilit pozu
(`flyCameraPose`, `flyCameraTo` ile aynı kural). Hedef `radarFocusTarget`:
en güçlü ÖLÇÜLMÜŞ genlikli, ölçülmüş kutusu olan tespit.

Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`

| kayıt | tespit | hedef | disk yarıçapı | önce pay | sonra pay | önce mesafe | sonra mesafe | kilit |
|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261110-110610-601.bin | 19 | metal · r 6.00 m | 47.05 m | 8.1 % | 20.6 % | 94.90 m | 20.38 m | uygulandı |
| cihaz-ble-20261110-110600-137.bin | 1 | metal · r 0.60 m | 3.00 m | 11.0 % | 11.0 % | 7.20 m | 7.20 m | atlandı (uzaklaşırdı) |
| cihaz-ble-20261110-110314-045.bin | 0 | — | 17.55 m | ölçülemedi: ölçülmüş kutu taşıyan tespit yok | — | — | — | — |

Özet (2 kayıt): medyan pay 9.6 % → 15.8 % · 1.7×.

## Hüküm

- Hedef kilidi kadraj payını 9.6 % → 15.8 % çıkarıyor (medyan).
- Bu bir GEOMETRİK izdüşüm ölçümüdür: nesnenin görünürlüğü/örtülmesi ölçülmedi.

## Sınırlar

- "Hedef" = tespit listesinin en güçlü üyesi; operatörün doğruladığı nesne değil.
- `flyCameraDistance` tabanı 4 m'dir: küçük hedefte kamera en yakın 9,6 m'ye iner —
  pay bu tabanla sınırlıdır (kural değiştirilmedi, ölçüldü).
- Ölçüm eşik/hassasiyet DEĞİŞTİRMEZ; yalnız iki kamera pozunun payını karşılaştırır.

