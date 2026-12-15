# Yapay saha puanlaması (Faz 0)

<!-- AUTO:s0 -->
Ölçüm: 2026-12-15 · tohum/koşu: 3 · yürüyüş 5 hat × 16 m, 1.3 m ara

Zincir üretimin kendisi (`radarDepthFromRecording`, ilerlemeli). İsabet: tür uyuşan tespit merkezi hedefe metal ≤ 1 m, boşluk ≤ 2 m. Sahte: hedeften uzak (metal > 1.5 m, boşluk > 3 m) metal/boşluk tespiti; `trace` ayrı sayılır. Sahte/iz/tespit sütunları koşu başına ortalamadır.
<!-- /AUTO:s0 -->

## Kayıt zinciri (`radarDepthFromRecording`)

<!-- AUTO:s1 -->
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
<!-- /AUTO:s1 -->

## Fark kenarı yolu (`ui/hybrid/diffVoid.js`)

<!-- AUTO:s2 -->
#10'un hat boyu farkı (±1 m pencere ortalaması), jiroskop yalnız maske; eşik cihaz gürültüsünün katı (ardışık fark MAD'ı). Düşen + ilerisinde yükselen kenar = hat üstünde boşluk parçası; en az 2 komşu hatta görülen boşluk sayılır, tek hatlık parça ADAY (puana girmez). İsabet ≤ 2 m, sahte > 3 m. Puan kayıt analizinin kendi çıktısından (`analysis.diffVoids`, tespitlerle aynı çerçeve).

| senaryo | kusur seti | boşluk isabet | ort. merkez hatası (m) | sahte boşluk | aday (tek hat) | σ |
| --- | --- | --- | --- | --- | --- | --- |
| metal | temiz | 0/0 | — | 0,0 | 5,7 | 3 |
| metal | gürültü | 0/0 | — | 0,0 | 1,7 | 33 |
| metal | +kayma | 0/0 | — | 0,0 | 1,7 | 33 |
| metal | +kırılma | 0/0 | — | 0,0 | 1,7 | 33 |
| metal | +dönüşOfseti | 0/0 | — | 0,0 | 1,7 | 34 |
| metal | +jiroSıçrama | 0/0 | — | 0,0 | 1,3 | 33 |
| metal | tümü | 0/0 | — | 0,0 | 1,0 | 33 |
| metal | gürültü3 | 0/0 | — | 0,0 | 4,7 | 4 |
| metal | gürültü10 | 0/0 | — | 0,0 | 4,3 | 13 |
| metal | gürültü30 | 0/0 | — | 0,0 | 1,7 | 33 |
| metal | gürültü100 | 0/0 | — | 0,0 | 0,0 | 104 |
| bosluk | temiz | 3/3 | 0,58 | 0,0 | 0,3 | 2 |
| bosluk | gürültü | 3/3 | 0,72 | 0,0 | 0,0 | 30 |
| bosluk | +kayma | 3/3 | 0,72 | 0,0 | 0,0 | 30 |
| bosluk | +kırılma | 3/3 | 0,72 | 0,0 | 0,0 | 30 |
| bosluk | +dönüşOfseti | 3/3 | 0,72 | 0,0 | 0,0 | 30 |
| bosluk | +jiroSıçrama | 3/3 | 0,20 | 0,0 | 0,0 | 30 |
| bosluk | tümü | 3/3 | 0,20 | 0,0 | 0,0 | 30 |
| bosluk | gürültü3 | 3/3 | 0,24 | 0,0 | 0,0 | 3 |
| bosluk | gürültü10 | 3/3 | 0,27 | 0,0 | 0,0 | 10 |
| bosluk | gürültü30 | 3/3 | 0,72 | 0,0 | 0,0 | 30 |
| bosluk | gürültü100 | 0/3 | — | 0,0 | 0,0 | 99 |
| gemlik | temiz | 0/3 | — | 0,0 | 0,0 | 2 |
| gemlik | gürültü | 0/3 | — | 0,0 | 0,0 | 30 |
| gemlik | +kayma | 0/3 | — | 0,0 | 0,0 | 30 |
| gemlik | +kırılma | 0/3 | — | 0,0 | 0,0 | 30 |
| gemlik | +dönüşOfseti | 0/3 | — | 0,0 | 0,0 | 30 |
| gemlik | +jiroSıçrama | 0/3 | — | 0,0 | 0,0 | 30 |
| gemlik | tümü | 0/3 | — | 0,0 | 0,0 | 30 |
| gemlik | gürültü3 | 0/3 | — | 0,0 | 0,0 | 3 |
| gemlik | gürültü10 | 0/3 | — | 0,0 | 0,0 | 10 |
| gemlik | gürültü30 | 0/3 | — | 0,0 | 0,0 | 30 |
| gemlik | gürültü100 | 0/3 | — | 0,0 | 0,0 | 99 |
| bos | temiz | 0/0 | — | 0,0 | 0,0 | 2 |
| bos | gürültü | 0/0 | — | 0,0 | 0,0 | 30 |
| bos | +kayma | 0/0 | — | 0,0 | 0,0 | 30 |
| bos | +kırılma | 0/0 | — | 0,0 | 0,0 | 30 |
| bos | +dönüşOfseti | 0/0 | — | 0,0 | 0,0 | 30 |
| bos | +jiroSıçrama | 0/0 | — | 0,0 | 0,0 | 30 |
| bos | tümü | 0/0 | — | 0,0 | 0,0 | 30 |
| bos | gürültü3 | 0/0 | — | 0,0 | 0,0 | 3 |
| bos | gürültü10 | 0/0 | — | 0,0 | 0,0 | 10 |
| bos | gürültü30 | 0/0 | — | 0,0 | 0,0 | 30 |
| bos | gürültü100 | 0/0 | — | 0,0 | 0,0 | 99 |
| karma | temiz | 1/3 | 0,84 | 0,0 | 1,7 | 2 |
| karma | gürültü | 2/3 | 1,08 | 0,0 | 0,7 | 30 |
| karma | +kayma | 2/3 | 1,08 | 0,0 | 0,7 | 31 |
| karma | +kırılma | 1/3 | 1,20 | 0,0 | 1,0 | 31 |
| karma | +dönüşOfseti | 2/3 | 1,08 | 0,0 | 0,7 | 31 |
| karma | +jiroSıçrama | 1/3 | 1,13 | 0,0 | 0,3 | 31 |
| karma | tümü | 1/3 | 0,29 | 0,0 | 0,3 | 32 |
| karma | gürültü3 | 3/3 | 1,00 | 0,0 | 1,0 | 4 |
| karma | gürültü10 | 3/3 | 0,74 | 0,0 | 1,0 | 10 |
| karma | gürültü30 | 2/3 | 1,08 | 0,0 | 0,7 | 30 |
| karma | gürültü100 | 0/3 | — | 0,0 | 0,0 | 100 |
<!-- /AUTO:s2 -->
