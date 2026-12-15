# #12 lidar — duvar mesafe testi

<!-- AUTO:s0 -->
Kaynak: ham oturum kaydı `C:\Users\cpbar\AppData\Roaming\Votex\recordings` · pencere 11:29:40–11:33:00 (3799 satır) · üretici `scripts/lidarWallTest.mjs`
<!-- /AUTO:s0 -->

## Platolar (cihaz sabit, jiroskop sakin)

<!-- AUTO:s1 -->
| mesafe | başlangıç | süre (s) | satır | #12 medyan | sapma (sd) | doğrudan artık |
|---|---|---|---|---|---|---|
| 0,3 m | 11:29:40 | 67,0 | 1286 | 39 | 2,82 | -0,5 |
| 0,6 m | 11:31:04 | 34,3 | 662 | 71 | 6,43 | 1,0 |
| 0,9 m | 11:32:02 | 57,4 | 1097 | 100 | 4,07 | -0,5 |
<!-- /AUTO:s1 -->

## Sonuç

<!-- AUTO:s2 -->
- Mesafe arttıkça #12 **düzenli artıyor**.
- Doğru: #12 ≈ **1,027 × mesafe(cm) + 9,0** · R² **0,9992**.
- Plato gürültüsü (sd): 2,82 · 6,43 · 4,07 birim.
- El kapatma: görülmedi.
<!-- /AUTO:s2 -->

## Sınırlar

<!-- AUTO:s3 -->
- Mesafeler operatörün koyduğu değerlerdir (lidar camından); kayıtta ayrıca doğrulanmaz.
- En büyük artık 1,0 birim (≤ 3): ölçek KALİBRE — mesafe(cm) ≈ (#12 − 9,0) / 1,027.
- Adımlar ham oturum kaydından plato olarak bulunur (kimlik kartı gerekmez).
<!-- /AUTO:s3 -->
