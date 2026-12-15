# Yapay saha puanlaması (Faz 0)

Ölçüm: 2026-12-15 · tohum/koşu: 3 · yürüyüş 5 hat × 16 m, 1.3 m ara

Zincir üretimin kendisi (`radarDepthFromRecording`, ilerlemeli). İsabet: tür uyuşan tespit merkezi hedefe metal ≤ 1 m, boşluk ≤ 2 m. Sahte: hedeften uzak (metal > 1.5 m, boşluk > 3 m) metal/boşluk tespiti; `trace` ayrı sayılır. Sahte/iz/tespit sütunları koşu başına ortalamadır.

| senaryo | kusur seti | isabet | ort. merkez hatası (m) | sahte metal | sahte boşluk | iz | tespit |
| --- | --- | --- | --- | --- | --- | --- | --- |
| metal | temiz | 7/9 | 0,48 | 3,3 | 0,0 | 2,0 | 13,3 |
| metal | gürültü | 6/9 | 0,56 | 1,7 | 0,0 | 2,3 | 14,3 |
| metal | +kayma | 6/9 | 0,56 | 1,7 | 0,0 | 2,3 | 14,3 |
| metal | +kırılma | 8/9 | 0,54 | 1,3 | 0,0 | 4,7 | 15,7 |
| metal | +dönüşOfseti | 6/9 | 0,55 | 2,3 | 0,0 | 6,3 | 18,3 |
| metal | +jiroSıçrama | 6/9 | 0,51 | 2,0 | 0,0 | 1,3 | 12,0 |
| metal | tümü | 8/9 | 0,63 | 2,3 | 0,0 | 6,7 | 16,3 |
| metal | gürültü3 | 5/9 | 0,49 | 1,7 | 0,0 | 1,7 | 13,0 |
| metal | gürültü10 | 5/9 | 0,49 | 1,7 | 0,0 | 2,7 | 14,0 |
| metal | gürültü30 | 6/9 | 0,56 | 1,7 | 0,0 | 2,3 | 14,3 |
| metal | gürültü100 | 5/9 | 0,50 | 2,3 | 0,0 | 0,7 | 11,3 |
| bosluk | temiz | 0/3 | — | 4,3 | 0,0 | 0,0 | 4,3 |
| bosluk | gürültü | 0/3 | — | 5,7 | 0,0 | 6,7 | 12,3 |
| bosluk | +kayma | 0/3 | — | 5,7 | 0,0 | 6,7 | 12,7 |
| bosluk | +kırılma | 0/3 | — | 5,7 | 0,0 | 6,7 | 12,3 |
| bosluk | +dönüşOfseti | 0/3 | — | 8,3 | 0,0 | 10,0 | 18,3 |
| bosluk | +jiroSıçrama | 0/3 | — | 3,7 | 0,0 | 9,0 | 13,0 |
| bosluk | tümü | 0/3 | — | 8,3 | 0,0 | 12,7 | 21,0 |
| bosluk | gürültü3 | 0/3 | — | 1,3 | 0,0 | 3,7 | 5,3 |
| bosluk | gürültü10 | 0/3 | — | 1,3 | 0,0 | 4,3 | 6,0 |
| bosluk | gürültü30 | 0/3 | — | 5,7 | 0,0 | 6,7 | 12,3 |
| bosluk | gürültü100 | 0/3 | — | 11,3 | 0,0 | 6,0 | 17,3 |
| gemlik | temiz | 0/3 | — | 0,0 | 0,0 | 10,3 | 10,3 |
| gemlik | gürültü | 0/3 | — | 10,7 | 0,0 | 1,3 | 14,0 |
| gemlik | +kayma | 0/3 | — | 9,0 | 0,0 | 1,3 | 12,3 |
| gemlik | +kırılma | 0/3 | — | 10,7 | 0,0 | 1,3 | 14,0 |
| gemlik | +dönüşOfseti | 0/3 | — | 9,3 | 0,0 | 9,0 | 19,0 |
| gemlik | +jiroSıçrama | 0/3 | — | 11,0 | 0,0 | 2,3 | 14,0 |
| gemlik | tümü | 0/3 | — | 9,7 | 0,0 | 9,3 | 19,0 |
| gemlik | gürültü3 | 0/3 | — | 6,7 | 0,0 | 11,7 | 18,3 |
| gemlik | gürültü10 | 0/3 | — | 10,3 | 0,0 | 1,0 | 13,0 |
| gemlik | gürültü30 | 0/3 | — | 10,7 | 0,0 | 1,3 | 14,0 |
| gemlik | gürültü100 | 0/3 | — | 7,7 | 0,0 | 1,3 | 11,3 |
| bos | temiz | 0/0 | — | 0,0 | 0,0 | 0,0 | 0,0 |
| bos | gürültü | 0/0 | — | 9,7 | 0,0 | 1,3 | 11,0 |
| bos | +kayma | 0/0 | — | 10,0 | 0,0 | 1,3 | 11,3 |
| bos | +kırılma | 0/0 | — | 9,7 | 0,0 | 1,3 | 11,0 |
| bos | +dönüşOfseti | 0/0 | — | 9,3 | 0,0 | 9,7 | 19,0 |
| bos | +jiroSıçrama | 0/0 | — | 9,3 | 0,0 | 1,7 | 11,0 |
| bos | tümü | 0/0 | — | 9,7 | 0,0 | 9,3 | 19,0 |
| bos | gürültü3 | 0/0 | — | 10,7 | 0,0 | 0,7 | 11,3 |
| bos | gürültü10 | 0/0 | — | 11,0 | 0,0 | 1,3 | 12,3 |
| bos | gürültü30 | 0/0 | — | 9,7 | 0,0 | 1,3 | 11,0 |
| bos | gürültü100 | 0/0 | — | 9,7 | 0,0 | 1,3 | 11,0 |
| karma | temiz | 3/6 | 0,27 | 1,7 | 0,0 | 3,0 | 8,0 |
| karma | gürültü | 3/6 | 0,51 | 0,7 | 0,0 | 3,7 | 8,0 |
| karma | +kayma | 3/6 | 0,51 | 0,7 | 0,0 | 4,3 | 8,7 |
| karma | +kırılma | 2/6 | 0,46 | 0,3 | 0,0 | 4,3 | 8,3 |
| karma | +dönüşOfseti | 3/6 | 0,51 | 0,7 | 0,0 | 9,3 | 13,7 |
| karma | +jiroSıçrama | 3/6 | 0,32 | 1,3 | 0,0 | 3,7 | 8,7 |
| karma | tümü | 3/6 | 0,33 | 4,7 | 0,0 | 13,3 | 21,0 |
| karma | gürültü3 | 3/6 | 0,51 | 0,7 | 0,0 | 2,3 | 6,7 |
| karma | gürültü10 | 3/6 | 0,51 | 0,7 | 0,0 | 3,3 | 7,7 |
| karma | gürültü30 | 3/6 | 0,51 | 0,7 | 0,0 | 3,7 | 8,0 |
| karma | gürültü100 | 3/6 | 0,51 | 0,0 | 0,0 | 0,7 | 4,0 |
