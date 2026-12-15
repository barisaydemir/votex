# #12 lidar — duvar mesafe testi

<!-- AUTO:s0 -->
Kaynak: ham oturum kaydı `C:\Users\cpbar\AppData\Roaming\Votex\recordings` · pencere 10:40:55–10:44:30 (3414 satır) · üretici `scripts/lidarWallTest.mjs`
<!-- /AUTO:s0 -->

## Platolar (cihaz sabit, jiroskop sakin)

<!-- AUTO:s1 -->
| mesafe | başlangıç | süre (s) | satır | #12 medyan | sapma (sd) | doğrudan artık |
|---|---|---|---|---|---|---|
| 0,5 m | 10:41:14 | 60,9 | 1101 | 61 | 1,01 | -8,2 |
| 1,0 m | 10:42:40 | 10,1 | 144 | 148 | 1,30 | 18,4 |
| 2,0 m | 10:43:11 | 8,6 | 126 | 234 | 0,60 | -16,3 |
| 3,0 m | 10:43:38 | 40,5 | 643 | 377 | 0,78 | 6,1 |
<!-- /AUTO:s1 -->

## Sonuç

<!-- AUTO:s2 -->
- Mesafe arttıkça #12 **düzenli artıyor**.
- Doğru: #12 ≈ **1,207 × mesafe(cm) + 8,9** · R² **0,9870**.
- Plato gürültüsü (sd): 1,01 · 1,30 · 0,60 · 0,78 birim.
- El kapatma: 114 satır, #12 4–30 (medyan 14).
<!-- /AUTO:s2 -->

## Sınırlar

<!-- AUTO:s3 -->
- Mesafeler operatörün şeritle koyduğu değerlerdir; ölçüm noktası (lidar penceresi mi gövde ucu mu) kayıtta yok.
- Artıklar ±15–25 birimse ölçek (eğim) ve sıfır noktası KALİBRE edilmiş sayılmaz; #12 bu yüzden derinlik/yükseklik hesabına henüz bağlanmaz.
- Kimlik testi kartının adım pencereleri dosyaya yazılmadı (💾 Adım kayıtları basılmadı); adımlar ham kayıttan plato olarak bulundu.
<!-- /AUTO:s3 -->
