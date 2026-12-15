# Kayıt puanlama — annotation tabanlı doğruluk

Ölçüm: 2026-12-03 · 2 kayıt · eşik IoU 0,50 · tur tavanı 3

Yöntem: kayıt → üretim zinciri (`pointsFromRecordingBase64` → plan → `buildDataGrid` → `analyzeLiveCells`) tur tur koşar; her turun tespitleri annotation ile BİRE BİR eşleştirilir (kutu IoU ≥ eşik).

Metrikler: kesinlik · duyarlılık · F1 · IoU ortalaması · konum RMSE/p90 (eşleşen çiftlerin merkez uzaklığı) · kimlik sürekliliği (baskın defter kimliği + geçiş sayısı). Ölçülemeyen alan `—` yazar; 0 uydurulmaz.

Mevcut parçalar (yeniden kullanıldı — ikinci kural yazılmadı): kayıt çözümü `pointsFromRecordingBase64`; plan/ızgara `planRecording` + `buildDataGrid`; tur tur koşu `radarDepthFromPointsProgressive`; kutu kuralı `structureMerge.detectionBox`; tespit kimliği `ledger.id`. `recordingVerdict` çiz/aday/ele kararıdır — DOĞRULUK ÖLÇMEZ; puanlama bu yüzden ayrı modüldür.

Annotation biçimi — kaydın yanına `<ad>.annotations.json`:
```json
{"version":1,"frames":[{"pass":2,"objects":[{"id":"a","x":1.0,"z":2.0,"widthM":0.6,"lengthM":0.4}]}]}
```
`pass` kayıt analizinin tur sayısıdır (2'den başlar); x/z nesnenin MERKEZidir (m).

| kayıt | annotation | tur | tespit | eşleşme | kesinlik | duyarlılık | F1 | IoU | konum RMSE (m) | kimlik geçiş | not |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cihaz-serial-20261203-160026-470.bin | yok | 5 | 21 | — | — | — | — | — | — | — | annotation dosyası yok |
| cihaz-serial-20261203-155943-769.bin | yok | 5 | 5 | — | — | — | — | — | — | — | annotation dosyası yok |

**Ölçüm: annotation yok — doğruluk ölçülemedi.** 2 kayıt okunabilir durumda (tur/tespit sayıları yukarıda); etiket olmadan kesinlik/duyarlılık sayısı YAZILMAZ. `kayit.annotations.json` eklenince aynı sonda puanı üretir.
