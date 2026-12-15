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
| metal | gürültü | 6/9 | 0,46 | 1,7 | 0,0 | 1,7 | 13,7 |
| metal | gürültüBeyaz | 6/9 | 0,56 | 1,7 | 0,0 | 2,3 | 14,3 |
| metal | +kayma | 6/9 | 0,50 | 1,7 | 0,0 | 2,3 | 14,3 |
| metal | +kırılma | 8/9 | 0,54 | 1,0 | 0,0 | 3,0 | 13,7 |
| metal | +dönüşOfseti | 6/9 | 0,54 | 2,3 | 0,0 | 6,0 | 18,0 |
| metal | +jiroSıçrama | 6/9 | 0,55 | 2,0 | 0,0 | 1,7 | 12,3 |
| metal | tümü | 8/9 | 0,63 | 2,3 | 0,0 | 7,7 | 17,3 |
| metal | gürültü3 | 5/9 | 0,49 | 1,7 | 0,0 | 1,7 | 12,7 |
| metal | gürültü10 | 6/9 | 0,50 | 1,7 | 0,0 | 2,3 | 14,3 |
| metal | gürültü30 | 6/9 | 0,46 | 1,7 | 0,0 | 1,7 | 13,7 |
| metal | gürültü100 | 6/9 | 0,46 | 1,3 | 0,0 | 4,0 | 15,7 |
| bosluk | temiz | 0/3 | — | 4,3 | 0,0 | 0,0 | 4,3 |
| bosluk | gürültü | 0/3 | — | 5,0 | 0,0 | 4,3 | 9,7 |
| bosluk | gürültüBeyaz | 0/3 | — | 5,7 | 0,0 | 6,7 | 12,3 |
| bosluk | +kayma | 0/3 | — | 5,0 | 0,0 | 4,0 | 9,3 |
| bosluk | +kırılma | 0/3 | — | 5,0 | 0,0 | 4,3 | 9,7 |
| bosluk | +dönüşOfseti | 0/3 | — | 8,3 | 0,0 | 11,3 | 19,7 |
| bosluk | +jiroSıçrama | 0/3 | — | 4,3 | 0,0 | 4,3 | 8,7 |
| bosluk | tümü | 0/3 | — | 10,0 | 0,0 | 13,0 | 23,0 |
| bosluk | gürültü3 | 0/3 | — | 2,7 | 0,0 | 3,7 | 7,0 |
| bosluk | gürültü10 | 0/3 | — | 3,0 | 0,0 | 7,7 | 10,7 |
| bosluk | gürültü30 | 0/3 | — | 5,0 | 0,0 | 4,3 | 9,7 |
| bosluk | gürültü100 | 0/3 | — | 9,7 | 0,0 | 1,3 | 11,7 |
| gemlik | temiz | 0/3 | — | 0,0 | 0,0 | 10,3 | 10,3 |
| gemlik | gürültü | 0/3 | — | 8,7 | 0,0 | 3,0 | 13,3 |
| gemlik | gürültüBeyaz | 0/3 | — | 10,7 | 0,0 | 1,3 | 14,0 |
| gemlik | +kayma | 0/3 | — | 8,7 | 0,0 | 3,3 | 13,7 |
| gemlik | +kırılma | 0/3 | — | 8,7 | 0,0 | 3,0 | 13,3 |
| gemlik | +dönüşOfseti | 0/3 | — | 9,3 | 0,0 | 10,0 | 20,0 |
| gemlik | +jiroSıçrama | 0/3 | — | 8,0 | 0,0 | 4,3 | 15,3 |
| gemlik | tümü | 0/3 | — | 10,3 | 0,0 | 10,0 | 20,3 |
| gemlik | gürültü3 | 0/3 | — | 7,0 | 0,0 | 4,0 | 11,7 |
| gemlik | gürültü10 | 0/3 | — | 9,0 | 0,0 | 2,7 | 13,3 |
| gemlik | gürültü30 | 0/3 | — | 8,7 | 0,0 | 3,0 | 13,3 |
| gemlik | gürültü100 | 0/3 | — | 11,7 | 0,0 | 1,7 | 15,7 |
| bos | temiz | 0/0 | — | 0,0 | 0,0 | 0,0 | 0,0 |
| bos | gürültü | 0/0 | — | 11,0 | 0,0 | 3,7 | 14,7 |
| bos | gürültüBeyaz | 0/0 | — | 9,7 | 0,0 | 1,3 | 11,0 |
| bos | +kayma | 0/0 | — | 10,3 | 0,0 | 3,7 | 14,0 |
| bos | +kırılma | 0/0 | — | 11,0 | 0,0 | 3,7 | 14,7 |
| bos | +dönüşOfseti | 0/0 | — | 10,7 | 0,0 | 10,0 | 20,7 |
| bos | +jiroSıçrama | 0/0 | — | 11,0 | 0,0 | 4,3 | 15,3 |
| bos | tümü | 0/0 | — | 10,0 | 0,0 | 10,0 | 20,0 |
| bos | gürültü3 | 0/0 | — | 9,3 | 0,0 | 5,0 | 14,3 |
| bos | gürültü10 | 0/0 | — | 12,3 | 0,0 | 3,3 | 15,7 |
| bos | gürültü30 | 0/0 | — | 11,0 | 0,0 | 3,7 | 14,7 |
| bos | gürültü100 | 0/0 | — | 12,7 | 0,0 | 2,0 | 14,7 |
| karma | temiz | 3/6 | 0,27 | 1,7 | 0,0 | 3,0 | 8,0 |
| karma | gürültü | 3/6 | 0,51 | 0,7 | 0,0 | 8,0 | 12,3 |
| karma | gürültüBeyaz | 3/6 | 0,51 | 0,7 | 0,0 | 3,7 | 8,0 |
| karma | +kayma | 3/6 | 0,51 | 0,7 | 0,0 | 7,7 | 12,0 |
| karma | +kırılma | 2/6 | 0,55 | 0,3 | 0,0 | 8,0 | 12,0 |
| karma | +dönüşOfseti | 3/6 | 0,50 | 2,3 | 0,0 | 11,7 | 17,3 |
| karma | +jiroSıçrama | 3/6 | 0,32 | 1,0 | 0,0 | 7,3 | 11,7 |
| karma | tümü | 3/6 | 0,33 | 4,0 | 0,0 | 13,0 | 20,0 |
| karma | gürültü3 | 3/6 | 0,51 | 0,7 | 0,0 | 5,7 | 10,0 |
| karma | gürültü10 | 3/6 | 0,51 | 0,7 | 0,0 | 7,3 | 11,7 |
| karma | gürültü30 | 3/6 | 0,51 | 0,7 | 0,0 | 8,0 | 12,3 |
| karma | gürültü100 | 3/6 | 0,51 | 0,0 | 0,0 | 1,3 | 5,0 |
<!-- /AUTO:s1 -->

## Fark kenarı yolu (`ui/hybrid/diffVoid.js`)

<!-- AUTO:s2 -->
#10'un hat boyu farkı (±1 m pencere ortalaması), jiroskop yalnız maske; eşik cihaz gürültüsünün katı (ardışık fark MAD'ı). Düşen + ilerisinde yükselen kenar = hat üstünde boşluk parçası; en az 2 komşu hatta görülen boşluk sayılır, tek hatlık parça ADAY (puana girmez). İsabet ≤ 2 m, sahte > 3 m. Puan kayıt analizinin kendi çıktısından (`analysis.diffVoids`, tespitlerle aynı çerçeve).

| senaryo | kusur seti | boşluk isabet | ort. merkez hatası (m) | sahte boşluk | aday (tek hat) | σ |
| --- | --- | --- | --- | --- | --- | --- |
| metal | temiz | 0/0 | — | 0,0 | 0,0 | 23 |
| metal | gürültü | 0/0 | — | 0,0 | 0,3 | 39 |
| metal | gürültüBeyaz | 0/0 | — | 0,0 | 2,0 | 41 |
| metal | +kayma | 0/0 | — | 0,0 | 0,3 | 39 |
| metal | +kırılma | 0/0 | — | 0,0 | 0,3 | 39 |
| metal | +dönüşOfseti | 0/0 | — | 0,0 | 0,0 | 46 |
| metal | +jiroSıçrama | 0/0 | — | 0,0 | 0,3 | 39 |
| metal | tümü | 0/0 | — | 0,0 | 0,0 | 46 |
| metal | gürültü3 | 0/0 | — | 0,0 | 2,0 | 13 |
| metal | gürültü10 | 0/0 | — | 0,0 | 2,7 | 17 |
| metal | gürültü30 | 0/0 | — | 0,0 | 0,3 | 39 |
| metal | gürültü100 | 0/0 | — | 0,0 | 0,3 | 113 |
| bosluk | temiz | 3/3 | 0,70 | 0,0 | 0,0 | 16 |
| bosluk | gürültü | 2/3 | 0,83 | 0,0 | 0,0 | 30 |
| bosluk | gürültüBeyaz | 3/3 | 0,33 | 0,0 | 0,0 | 30 |
| bosluk | +kayma | 1/3 | 0,53 | 0,0 | 0,7 | 29 |
| bosluk | +kırılma | 2/3 | 0,83 | 0,0 | 0,0 | 30 |
| bosluk | +dönüşOfseti | 1/3 | 0,34 | 0,0 | 0,7 | 33 |
| bosluk | +jiroSıçrama | 1/3 | 0,25 | 0,0 | 1,0 | 30 |
| bosluk | tümü | 1/3 | 0,25 | 0,0 | 1,0 | 33 |
| bosluk | gürültü3 | 3/3 | 0,25 | 0,0 | 0,3 | 4 |
| bosluk | gürültü10 | 3/3 | 0,44 | 0,0 | 0,0 | 11 |
| bosluk | gürültü30 | 2/3 | 0,83 | 0,0 | 0,0 | 30 |
| bosluk | gürültü100 | 0/3 | — | 0,0 | 0,3 | 96 |
| gemlik | temiz | 3/3 | 0,65 | 0,0 | 0,0 | 2 |
| gemlik | gürültü | 0/3 | — | 0,0 | 0,0 | 29 |
| gemlik | gürültüBeyaz | 0/3 | — | 0,0 | 0,0 | 30 |
| gemlik | +kayma | 0/3 | — | 0,0 | 0,0 | 28 |
| gemlik | +kırılma | 0/3 | — | 0,0 | 0,0 | 29 |
| gemlik | +dönüşOfseti | 0/3 | — | 0,0 | 0,0 | 32 |
| gemlik | +jiroSıçrama | 0/3 | — | 0,0 | 0,0 | 29 |
| gemlik | tümü | 0/3 | — | 0,0 | 0,0 | 32 |
| gemlik | gürültü3 | 0/3 | — | 0,0 | 0,7 | 3 |
| gemlik | gürültü10 | 0/3 | — | 0,0 | 0,3 | 9 |
| gemlik | gürültü30 | 0/3 | — | 0,0 | 0,0 | 29 |
| gemlik | gürültü100 | 0/3 | — | 0,0 | 0,0 | 95 |
| bos | temiz | 0/0 | — | 0,0 | 0,0 | 2 |
| bos | gürültü | 0/0 | — | 0,0 | 0,0 | 29 |
| bos | gürültüBeyaz | 0/0 | — | 0,0 | 0,0 | 30 |
| bos | +kayma | 0/0 | — | 0,0 | 0,0 | 29 |
| bos | +kırılma | 0/0 | — | 0,0 | 0,0 | 29 |
| bos | +dönüşOfseti | 0/0 | — | 0,0 | 0,0 | 32 |
| bos | +jiroSıçrama | 0/0 | — | 0,0 | 0,0 | 29 |
| bos | tümü | 0/0 | — | 0,0 | 0,0 | 32 |
| bos | gürültü3 | 0/0 | — | 0,0 | 0,0 | 3 |
| bos | gürültü10 | 0/0 | — | 0,0 | 0,3 | 9 |
| bos | gürültü30 | 0/0 | — | 0,0 | 0,0 | 29 |
| bos | gürültü100 | 0/0 | — | 0,0 | 0,0 | 95 |
| karma | temiz | 1/3 | 1,09 | 0,0 | 0,3 | 17 |
| karma | gürültü | 2/3 | 1,14 | 0,0 | 1,0 | 32 |
| karma | gürültüBeyaz | 3/3 | 0,93 | 0,0 | 1,3 | 33 |
| karma | +kayma | 2/3 | 1,14 | 0,0 | 1,0 | 32 |
| karma | +kırılma | 1/3 | 1,55 | 0,0 | 0,7 | 32 |
| karma | +dönüşOfseti | 0/3 | — | 0,0 | 0,0 | 36 |
| karma | +jiroSıçrama | 1/3 | 1,97 | 0,0 | 0,7 | 32 |
| karma | tümü | 0/3 | — | 0,0 | 0,7 | 36 |
| karma | gürültü3 | 3/3 | 0,91 | 0,0 | 1,3 | 6 |
| karma | gürültü10 | 3/3 | 0,95 | 0,0 | 0,7 | 13 |
| karma | gürültü30 | 2/3 | 1,14 | 0,0 | 1,0 | 32 |
| karma | gürültü100 | 0/3 | — | 0,0 | 0,0 | 99 |
<!-- /AUTO:s2 -->
