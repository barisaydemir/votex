# Tur kuralı karşılaştırması

Aynı 10 kayıt · hedef = canlı benzetiminin SON listesi (operatörün 75 dediği sayı).
Görünür değerler süpürme tablosundan (2, 3, 4, 5, 6, 7, 8, 12, 16, 24, 32, 48 tur); sapma = |seçilen görünür − canlı son liste|.
Tur toplamı = seçilen koşuların analiz sayısı (maliyet vekili; önek/benzetim koşuları hariç).

| kural | kapsayan kayıt | toplam görünür | Σ sapma | en büyük sapma | Σ seçilen tur |
| --- | ---: | ---: | ---: | ---: | ---: |
| sabit 2 | 8/10 | 108 | 51 | 32 | 20 |
| sabit 5 | 10/10 | 204 | 77 | 21 | 50 |
| sabit 8 | 10/10 | 287 | 160 | 44 | 80 |
| nokta eşiği (<100→2, <500→3, <1000→4, ≥1000→5) | 9/10 | 191 | 70 | 21 | 38 |
| önek+canlı (0.4.678) | 10/10 | 166 | 39 | 18 | 29 |
| canlı son (0.4.679) | 10/10 | 144 | 17 | 8 | 25 |
