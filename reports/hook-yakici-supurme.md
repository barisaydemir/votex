# Yakıcı süpürmesi — yeşil bant

Makine: **12 mantıksal çekirdek** · sıkı küme · H=50 ms · her yakıcı sayısı için tekrarlar toplanmıştır.

| Yakıcı | Koşum | Dış yük (maks) | Toplam yük | Süre (maks) | Sonuç | Hook timeout | Failed test |
|---:|---:|---:|---:|---:|---|---:|---:|
| 0 | 1 | 5,2 | 5,2 | 6,7 s | **YEŞİL** | 0 | 0 |
| 1 | 1 | 4,2 | 5,2 | 10,2 s | **YEŞİL** | 0 | 0 |
| 2 | 1 | 4,8 | 6,8 | 10,5 s | **YEŞİL** | 0 | 0 |
| 3 | 1 | 4,0 | 7,0 | 10,9 s | **YEŞİL** | 0 | 0 |
| 4 | 1 | 4,6 | 8,6 | 11,2 s | **YEŞİL** | 0 | 0 |
| 5 | 1 | 4,6 | 9,6 | 11,7 s | **YEŞİL** | 0 | 0 |
| 6 | 1 | 6,6 | 12,6 | 12,2 s | **YEŞİL** | 0 | 0 |
| 7 | 1 | 7,3 | 14,3 | 12,7 s | **YEŞİL** | 0 | 0 |
| 8 | 1 | 4,6 | 12,6 | 13,1 s | **YEŞİL** | 0 | 0 |
| 9 | 1 | 4,3 | 13,3 | 14,5 s | **YEŞİL** | 0 | 0 |
| 10 | 1 | 4,6 | 14,6 | 14,8 s | **YEŞİL** | 0 | 0 |
| 11 | 1 | 3,4 | 14,4 | 15,8 s | **YEŞİL** | 0 | 0 |
| 12 | 1 | 4,8 | 16,8 | 16,3 s | **YEŞİL** | 0 | 0 |
| 13 | 1 | 6,5 | 19,5 | 17,1 s | **YEŞİL** | 0 | 0 |
| 14 | 1 | 6,1 | 20,1 | 18,1 s | **YEŞİL** | 0 | 0 |
| 15 | 1 | 5,2 | 20,2 | 22,8 s | **YEŞİL** | 0 | 0 |
| 16 | 1 | 4,5 | 20,5 | 20,1 s | **YEŞİL** | 0 | 0 |
| 17 | 1 | 6,0 | 23,0 | 21,2 s | **YEŞİL** | 0 | 0 |
| 18 | 1 | 5,0 | 23,0 | 21,8 s | **YEŞİL** | 0 | 0 |
| 19 | 1 | 4,3 | 23,3 | 22,7 s | **YEŞİL** | 0 | 0 |
| 20 | 1 | 8,1 | 28,1 | 24,7 s | **YEŞİL** | 0 | 0 |

**Yeşil bant: 0–20 yakıcı** (kesintisiz). İlk kırmızı: yok. Banttaki en yüksek toplam yük: **28,1**.

**Formül kanıtı:** `loadPerCore = 28,1 / 12 = 2,341` → `burnerLoadFactor = 2,341`.

_Sınır: dış yük 250 ms örneklemesiyle ölçülür; toplam yük = yakıcı + ölçülen dış yük. Tek koşum kızıllığı bant dışı sayılır._
