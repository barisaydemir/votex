# Etiket → tespit dönüşü denetimi

<!-- AUTO:s0 -->
Ölçüm: 3 Kasım 2026 14:46
Veri: C:\Users\cpbar\AppData\Roaming\Votex\archive · C:\Users\cpbar\AppData\Roaming\VotexArtemis\archive
<!-- /AUTO:s0 -->

## Hüküm

<!-- AUTO:s1 -->
**ÖLÇÜLEMEDİ — arşivde CSV dilim / füzyon tespiti etiketi yok (0).**

- vaka: **50** · etiket: **2**
- kaynak: GÖRÜNTÜ 2 · CSV 0 · füzyon 0
- sonuç: aynı tespit 2 · kayıp 0 · ölçülemedi 0 · bozuk kayıt 0
<!-- /AUTO:s1 -->

## Etiketler

<!-- AUTO:s2 -->
| Vaka | Odak | Kaynak | Karar | Mesafe | Hüküm | Gerekçe |
| --- | --- | --- | --- | --- | --- | --- |
| 1792714084-fecd92 | chamber-1 | image | rejected | 0 | aynı tespit | en yakın aynı tür yapı 0 ≤ 0.02 |
| 1793284463-549316 | metal-0 | image | confirmed | 0 | aynı tespit | en yakın aynı tür yapı 0 ≤ 0.02 |
<!-- /AUTO:s2 -->

## CSV dilim ve füzyon etiketleri

<!-- AUTO:s3 -->
Bu denetim, etiketin yazıldığı tespitin yeniden analizde aynı yerde çıkıp çıkmadığını ancak iki veri varsa söyleyebilir: (1) kayıtlı etiket, (2) yeniden analizin ürettiği tespit listesi. `surface.json` yalnız ELIC yapılarını saklar; CSV dilim ve füzyon tespitleri her koşumda yeniden üretilir — yani **tespit listesi arşivde saklanmıyor**. Bu yüzden bugünkü koşumda **hüküm verilmedi** — "kayıp" da denmedi.

Ölçüm için gereken: etiketin yazıldığı tespitin ölçülen kimliği (kaynak · girdi parmak izi · tür · merkez · çerçeve) arşivde tutulmalı ya da denetim, yeniden analizin tespit listesiyle birlikte koşmalı. Kimlik sözleşmesi tam da bunu taşıyor (`detectionIdentity` → `structures.labels`); eksik olan, tespit listesinin arşivde bırakılmaması.

Bu kayıtlar Rust etiketli sınamasında (`labeled_structure_decisions…`) `source` dolu oldukları için ayrı sayılır ve AUC'ye KATILMAZ — yani bugün yalnız insan kararı olarak duruyorlar; sınıflandırma eşiği onlardan türetilmiyor.
<!-- /AUTO:s3 -->

## Eşleme payının ayırt ediciliği

<!-- AUTO:s4 -->
- aynı tür tespit çifti: **471**
- ±0.02 içinde kalan çift: **1** (iki tespit tek etiketle karışabilir)
- ±0.04 içinde kalan çift: 1
- en yakın çift uzaklığı: 0.019

Bu sayı yalnız gerçek arşiv geometrisinden ölçülür; "tespit doğru" demek değildir, eşleme payının iki tespiti ayırıp ayıramadığını söyler.
<!-- /AUTO:s4 -->

## Arşiv taraması

<!-- AUTO:s5 -->
- C:\Users\cpbar\AppData\Roaming\Votex\archive: 50 vaka
- C:\Users\cpbar\AppData\Roaming\VotexArtemis\archive: 0 vaka
<!-- /AUTO:s5 -->
