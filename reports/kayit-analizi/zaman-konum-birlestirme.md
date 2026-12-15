## Konum + zaman birleştirmesi — kayıtla yeniden oynatma

<!-- AUTO:s0 -->

<!-- /AUTO:s0 -->

## Konum + zaman birleştirmesi — kayıtla yeniden oynatma

<!-- AUTO:s1 -->
- Kayıt: `cihaz-ble-20261203-092952-379` · 9733 kare · 540,6 sn · 18 kare/sn
- Demet: 7037 demet · medyan boy **1** · en büyük **3** · demetteki kare payı **54,7 %**
- Oturum kadansı: **60 ms** · p90 **119 ms** · 96 örnek
- Kapı: hızlı cihaz (PROTON) **2500 ms** · yavaş cihaz simülasyonu (p90 1190 ms) **3000 ms**

### Ham varış aralıkları (eski ölçüm)

| Aralık | Kare | Pay |
| --- | ---: | ---: |
| ≤3 ms (demet içi) | 2696 | 27,7 % |
| 4–20 ms | 8 | 0,1 % |
| 21–40 ms | 2 | 0 % |
| 41–70 ms | 5271 | 54,2 % |
| 71–200 ms | 1668 | 17,1 % |
| >200 ms | 87 | 0,9 % |
- En büyük aralık: **360 ms**

### Demet-farkında etkin aralıklar (yeni)

| Aralık | Kare | Pay |
| --- | ---: | ---: |
| ≤3 ms (demet içi) | 1057 | 10,9 % |
| 4–20 ms | 10 | 0,1 % |
| 21–40 ms | 2 | 0 % |
| 41–70 ms | 8374 | 86 % |
| 71–200 ms | 252 | 2,6 % |
| >200 ms | 13 | 0,1 % |
- En büyük etkin aralık: **360 ms**

### Belirsizlik (sabit başına)

- Zaman: medyan **±30 ms** · p90 **±60 ms**
- Konum: medyan **±0,15 m** · p90 **±0,3 m** (hücre adımı 0,3 m varsayımı)

### Cihaz sayacı

- **yok** — 12 alanın hiçbiri satır başına monoton artan tamsayı değil (monoton tamsayı sütun yok; en yakın aday sütun #2: artış payı 50,5 %)

### Eşleştirme: saf örtüşme ↔ dt genişletmeli

| Yol | Eklenen (kimlik kaybı) | Kayma medyan | Kayma p90 |
| --- | ---: | ---: | ---: |
| Saf örtüşme | 228 | 0 m | 6,15 m |
| dt genişletmeli | 133 | 0 m | 6,33 m |

- Turlar: 24 · duyarlılık %50 · sıra ızgarası dondurulmuş (`colCount`)
- Sınırlar: yol farkı YALNIZ bu kayıtta ölçüldü (tek cihaz, tek oturum); hücre adımı metre varsayımı 0,3 m'dir ve ölçülmüş konum değildir. dt canlıda kapalı — canlı hat saf örtüşmeyle aynı kalır.
<!-- /AUTO:s1 -->
