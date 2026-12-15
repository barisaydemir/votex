# İntegral — canlı obje tespitinde işe yarar mı

<!-- AUTO:s0 -->
- Kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- Alan eşlemesi: `ble:PROTON`
- Tur sayısı: 30 · hassasiyet: %50 · integral: Σ|B|·hücre alanı
- Ölçüm: 2026-12-13T16:29:29.868Z
- Ölçülen: 3 kayıt · atlanan: 0 (konum çerçevesi yok)
<!-- /AUTO:s0 -->

## Kayıt özeti

<!-- AUTO:s1 -->
| kayıt | tur | eşleşen | ızgara değişen | mutlak (medyan/p90) | işaretli (medyan) | alan (medyan/p90) | tepe (medyan/p90) | işaret kayması |
|---|---|---|---|---|---|---|---|---|
| cihaz-ble-20261213-151136-374.bin | 30 | 300 | 19 | 0.21 / 0.773 | 0.21 | 0.084 / 0.707 | 0.071 / 0.333 | 0/300 |
| cihaz-ble-20261213-151054-207.bin | 30 | 406 | 20 | 0.564 / 1.614 | 0.701 | 0.085 / 0.699 | 0.469 / 1.538 | 51/400 |
| cihaz-ble-20261213-151041-968.bin | 29 | 75 | 12 | 0.577 / 1.575 | 0.585 | 0.078 / 0.751 | 0.382 / 1.625 | 11/71 |
<!-- /AUTO:s1 -->

## Izgara çözünürlüğü DEĞİŞTİĞİNDE (hücre sayısı sıçrar) — medyan |göreli değişim|

<!-- AUTO:s2 -->
| kayıt | mutlak | işaretli | alan | tepe |
|---|---|---|---|---|
| cihaz-ble-20261213-151136-374.bin | 0.192 (212) | 0.192 | 0.085 (212) | 0.037 (269) |
| cihaz-ble-20261213-151054-207.bin | 0.564 (296) | 0.676 | 0.087 (296) | 0.465 (420) |
| cihaz-ble-20261213-151041-968.bin | 0.303 (45) | 0.303 | 0.063 (45) | 0.067 (60) |
<!-- /AUTO:s2 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s3 -->
- Bu ölçüm bir SİMÜLASYONDUR: kayıt kümülatif beslenir; cihazın canlı tur ritmi ve BLE zamanlaması burada yok.
- `tepe` tek hücrenin |B|'sidir (gürültüye açık); `alan` hücre sayısı × hücre boyu (ızgara çözünürlüğüne bağlı); `mutlak` sürekli integralin ızgara toplamıdır — manyetik birim varsayımı `Σ|B|·m²`.
- Ölçü birimleri ham (mT·m²) — kalibrasyonsuz; `alan` mutlak metrekare değil, çizilen ızgaranın hücre boyundan türetilir.
- Tespitler nesne kanıtı değildir; defter kimliği değişen tespitleri ayrı satır sayar (eşleşmeyen çift ölçüme girmez).
<!-- /AUTO:s3 -->
