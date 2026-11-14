# CANLI "ÜZERİNE İNŞA" — kararlılık kapısı politika matrisi

Tarih: 2026-11-13T13:07:37.650Z · kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Dolu kayıt: **48/53** · ölçülen: **48**
Replay: **6 kümülatif analiz öneki** + **6 tarama dilimi** (nokta sırası).
Üretim kapısı: **2/2 ardışık** · bu matris canlı politikayı değiştirmez.

## Politika özeti

| politika | analiz ham | analiz gösterilen | analiz süzülen | analiz yanlış | analiz gizlenen | dilim ham | dilim gösterilen | dilim süzülen | dilim yanlış | dilim gizlenen |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 2/2 · üretim (ardışık) | 2 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| 2/3 · bir boşluk toleranslı | 2 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| 3/4 · iki boşluk toleranslı | 2 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| 3/5 · geniş pencere | 2 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| 2/3 · geniş eşleme | 2 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| 2/3 · yalnız boyut kimliği | 2 | 1 | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| 2/3 · decay 0,5 | 2 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

`yanlış` = gösterilen öneri sonraki adımda yok; `gizlenen` = ham öneri sonraki adımda var ama gösterilmedi. İkisi de bir sonraki adıma dayanıklılık vekilidir ve son adımı saymaz.

## Gösterim oranı ve kararlı referans

| politika | analiz gösterim | analiz kararlı referans | analiz gizlenen | dilim gösterim | dilim kararlı referans | dilim gizlenen |
|---|---:|---:|---:|---:|---:|---:|
| 2/2 · üretim (ardışık) | 0% | 0 | 0 | — | 0 | 0 |
| 2/3 · bir boşluk toleranslı | 0% | 0 | 0 | — | 0 | 0 |
| 3/4 · iki boşluk toleranslı | 0% | 0 | 0 | — | 0 | 0 |
| 3/5 · geniş pencere | 0% | 0 | 0 | — | 0 | 0 |
| 2/3 · geniş eşleme | 0% | 0 | 0 | — | 0 | 0 |
| 2/3 · yalnız boyut kimliği | 50% | 0 | 0 | — | 0 | 0 |
| 2/3 · decay 0,5 | 0% | 0 | 0 | — | 0 | 0 |

## Hüküm

- Üretim politikası (2/2 · üretim (ardışık)): analiz **0/2**, dilim **0/0** gösterim.
- 2/3 · bir boşluk toleranslı: analiz **+0**, dilim **+0** görünür öneri; gizlenen kararlı dilim farkı **+0**.
- 3/4 · iki boşluk toleranslı: analiz **+0**, dilim **+0** görünür öneri; gizlenen kararlı dilim farkı **+0**.
- 3/5 · geniş pencere: analiz **+0**, dilim **+0** görünür öneri; gizlenen kararlı dilim farkı **+0**.
- 2/3 · geniş eşleme: analiz **+0**, dilim **+0** görünür öneri; gizlenen kararlı dilim farkı **+0**.
- 2/3 · yalnız boyut kimliği: analiz **+1**, dilim **+0** görünür öneri; gizlenen kararlı dilim farkı **+0**.
- 2/3 · decay 0,5: analiz **+0**, dilim **+0** görünür öneri; gizlenen kararlı dilim farkı **+0**.
- Daha toleranslı politika daha çok öneri gösterir; bu, önerinin doğru olduğu anlamına gelmez. Hangi politikanın sahada kabul edilebilir olduğu operatör kararıdır ve bu matris üretim varsayılanını değiştirmez.

