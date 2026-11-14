# CANLI "ÜZERİNE İNŞA" — gölge aday matrisi

Tarih: 2026-11-13T12:04:49.371Z · kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Dolu kayıt: **47** · ardışık dilim: **6** · varyantlar canlıya bağlama: **YOK** · kararlılık kapısı: **canlı, 2 ardışık**
Eşleme: `ble:PROTON` → {"x_pos":"#1","bx":"#4","y_pos":"#2","by":"#5","bz":"#8","value":"#10"} (birim cm)
Zincir: `pointsOf` → `buildDataGrid` → `analyzeLiveCells` → `buildUpProposals({ options })`.
`options` yalnız bu gölge matriste verilir; panel varsayılanları değişmez.
Kararlılık kapısı (`confirmations = 2`) bir öneriyi ancak aynı geometriyle iki ardışık dilimde gösterir; ilk görülen aday gizlenir.

## Varyant özeti

| varyant | tam öneri | tam kayıt | tam boyut (m) | tam alan (m²) | segment öneri | segment kararlı | segment süzülen | segment kayıt | segment boyut (m) | ardışık tekrar | kontrol önerisi | kontrol kaydı | kapı nedenleri (ilk 2) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| mevcut · 6h · r1,5 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | 5× düşük hücre 3/15 < 6 · 1× düşük hücre 4/12 < 6 |
| 3h · r1,5 | 0 | 0 | — | — | 13 | 0 | 13 | 11 | 2 × 2 | 0 / 13 | 0 | 0 | 4× bitişik düşük bileşen 2 < 3 · 3× dikdörtgen kurulamadı |
| 4h · r1,5 | 0 | 0 | — | — | 5 | 0 | 5 | 5 | 3.58 × 2.23 | 0 / 5 | 0 | 0 | 5× düşük hücre 3/15 < 4 · 1× bitişik düşük bileşen 3 < 4 |
| 3h · r0,75 | 0 | 0 | — | — | 10 | 0 | 10 | 9 | 2 × 2 | 0 / 10 | 0 | 0 | 4× bitişik düşük bileşen 2 < 3 · 3× dikdörtgen kurulamadı |
| 3h · r1,0 | 0 | 0 | — | — | 10 | 0 | 10 | 9 | 2 × 2 | 0 / 10 | 0 | 0 | 4× bitişik düşük bileşen 2 < 3 · 3× dikdörtgen kurulamadı |
| 3h · r1,25 | 0 | 0 | — | — | 10 | 0 | 10 | 9 | 2 × 2 | 0 / 10 | 0 | 0 | 4× bitişik düşük bileşen 2 < 3 · 3× dikdörtgen kurulamadı |
| 3h · r2,0 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | 4× bitişik düşük bileşen 2 < 3 · 3× dikdörtgen kurulamadı |
| 6h · r0,75 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | 5× düşük hücre 3/15 < 6 · 1× düşük hücre 4/12 < 6 |
| 6h · r2,0 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | 5× düşük hücre 3/15 < 6 · 1× düşük hücre 4/12 < 6 |
| 3h · r1,5 · 5köşe %20 | 0 | 0 | — | — | 14 | 0 | 14 | 11 | 2 × 2 | 0 / 14 | 0 | 0 | 4× bitişik düşük bileşen 2 < 3 · 3× dikdörtgen kurulamadı |
| 4h · r1,5 · 5köşe %20 | 0 | 0 | — | — | 6 | 0 | 6 | 5 | 3.58 × 2.23 | 0 / 6 | 0 | 0 | 5× düşük hücre 3/15 < 4 · 1× bitişik düşük bileşen 3 < 4 |
| 6h · r1,5 · 5köşe %20 | 0 | 0 | — | — | 1 | 0 | 1 | 1 | 4.24 × 2.82 | 0 / 1 | 0 | 0 | 5× düşük hücre 3/15 < 6 · 1× düşük hücre 4/12 < 6 |
| 3h · r1,0 · 5köşe %20 | 0 | 0 | — | — | 10 | 0 | 10 | 9 | 2 × 2 | 0 / 10 | 0 | 0 | 4× bitişik düşük bileşen 2 < 3 · 3× dikdörtgen kurulamadı |
| 3h · r1,5 · 5köşe %35 | 0 | 0 | — | — | 20 | 0 | 20 | 14 | 2 × 2.23 | 0 / 20 | 0 | 0 | 4× bitişik düşük bileşen 2 < 3 · 3× dikdörtgen kurulamadı |
| 3h · r1,5 · 8komşu | 0 | 0 | — | — | 9 | 0 | 9 | 8 | 2 × 2 | 0 / 9 | 0 | 0 | 5× 4 köşe destekli · 2× dikdörtgen kurulamadı |
| 4h · r1,5 · 8komşu | 0 | 0 | — | — | 5 | 0 | 5 | 5 | 3.58 × 2.23 | 0 / 5 | 0 | 0 | 5× düşük hücre 3/15 < 4 · 2× 4 köşe destekli |
| 3h · r1,0 · 8komşu | 0 | 0 | — | — | 6 | 0 | 6 | 6 | 2 × 2 | 0 / 6 | 0 | 0 | 6× 2 köşe destekli · 2× dikdörtgen kurulamadı |
| 3h · r1,25 · 8komşu | 0 | 0 | — | — | 6 | 0 | 6 | 6 | 2 × 2 | 0 / 6 | 0 | 0 | 6× 2 köşe destekli · 2× dikdörtgen kurulamadı |
| 4h · r1,25 · 8komşu | 0 | 0 | — | — | 2 | 0 | 2 | 2 | 2.5 × 2.5 | 0 / 2 | 0 | 0 | 5× düşük hücre 3/15 < 4 · 2× 2 köşe destekli |
| 3h · r1,5 · 5köşe %20 · 8komşu | 0 | 0 | — | — | 9 | 0 | 9 | 8 | 2 × 2 | 0 / 9 | 0 | 0 | 5× 4 köşe destekli · 2× dikdörtgen kurulamadı |
| tespit kümesi · 8komşu · r1,5 | 0 | 0 | — | — | 9 | 0 | 9 | 8 | 2 × 2 | 0 / 9 | 0 | 0 | 5× 4 köşe destekli · 2× dikdörtgen kurulamadı |
| tespit kümesi · 8komşu · r1,25 | 0 | 0 | — | — | 6 | 0 | 6 | 6 | 2 × 2 | 0 / 6 | 0 | 0 | 6× 2 köşe destekli · 2× dikdörtgen kurulamadı |
| tespit kümesi · 8komşu · r1,0 | 0 | 0 | — | — | 6 | 0 | 6 | 6 | 2 × 2 | 0 / 6 | 0 | 0 | 6× 2 köşe destekli · 2× dikdörtgen kurulamadı |

## Otomatik kararlılık kapısı — ardışık dilimler

Her kayıt için 6 dilim sırayla beslenir; kapı kayıt başına sıfırdan kurulur. `süzülen` ilk görülen veya tekrar etmeyen adaylardır.

| varyant | dilim öneri | kararlı gösterilen | süzülen | geçiş | kararlı kayıt |
|---|---:|---:|---:|---:|---:|
| mevcut · 6h · r1,5 | 0 | 0 | 0 | — | 0 |
| 3h · r1,5 | 13 | 0 | 13 | 0% | 0 |
| 4h · r1,5 | 5 | 0 | 5 | 0% | 0 |
| 3h · r0,75 | 10 | 0 | 10 | 0% | 0 |
| 3h · r1,0 | 10 | 0 | 10 | 0% | 0 |
| 3h · r1,25 | 10 | 0 | 10 | 0% | 0 |
| 3h · r2,0 | 0 | 0 | 0 | — | 0 |
| 6h · r0,75 | 0 | 0 | 0 | — | 0 |
| 6h · r2,0 | 0 | 0 | 0 | — | 0 |
| 3h · r1,5 · 5köşe %20 | 14 | 0 | 14 | 0% | 0 |
| 4h · r1,5 · 5köşe %20 | 6 | 0 | 6 | 0% | 0 |
| 6h · r1,5 · 5köşe %20 | 1 | 0 | 1 | 0% | 0 |
| 3h · r1,0 · 5köşe %20 | 10 | 0 | 10 | 0% | 0 |
| 3h · r1,5 · 5köşe %35 | 20 | 0 | 20 | 0% | 0 |
| 3h · r1,5 · 8komşu | 9 | 0 | 9 | 0% | 0 |
| 4h · r1,5 · 8komşu | 5 | 0 | 5 | 0% | 0 |
| 3h · r1,0 · 8komşu | 6 | 0 | 6 | 0% | 0 |
| 3h · r1,25 · 8komşu | 6 | 0 | 6 | 0% | 0 |
| 4h · r1,25 · 8komşu | 2 | 0 | 2 | 0% | 0 |
| 3h · r1,5 · 5köşe %20 · 8komşu | 9 | 0 | 9 | 0% | 0 |
| tespit kümesi · 8komşu · r1,5 | 9 | 0 | 9 | 0% | 0 |
| tespit kümesi · 8komşu · r1,25 | 6 | 0 | 6 | 0% | 0 |
| tespit kümesi · 8komşu · r1,0 | 6 | 0 | 6 | 0% | 0 |

### Tam kayıt kapı nedenleri — tüm dağılım

| varyant | neden dağılımı |
|---|---|
| mevcut · 6h · r1,5 | 5× düşük hücre 3/15 < 6 · 1× düşük hücre 4/12 < 6 · 1× düşük hücre 4/15 < 6 · 1× düşük hücre 4/24 < 6 · 1× düşük hücre 3/9 < 6 · 1× dışbükey zarf 5 köşe |
| 3h · r1,5 | 4× bitişik düşük bileşen 2 < 3 · 3× dikdörtgen kurulamadı · 1× dışbükey zarf 4 köşe · 1× 2 köşe destekli · 1× dışbükey zarf 5 köşe |
| 4h · r1,5 | 5× düşük hücre 3/15 < 4 · 1× bitişik düşük bileşen 3 < 4 · 1× dışbükey zarf 4 köşe · 1× bitişik düşük bileşen 2 < 4 · 1× düşük hücre 3/9 < 4 · 1× dışbükey zarf 5 köşe |
| 3h · r0,75 | 4× bitişik düşük bileşen 2 < 3 · 3× dikdörtgen kurulamadı · 1× dışbükey zarf 4 köşe · 1× 0 köşe destekli · 1× dışbükey zarf 5 köşe |
| 3h · r1,0 | 4× bitişik düşük bileşen 2 < 3 · 3× dikdörtgen kurulamadı · 1× dışbükey zarf 4 köşe · 1× 2 köşe destekli · 1× dışbükey zarf 5 köşe |
| 3h · r1,25 | 4× bitişik düşük bileşen 2 < 3 · 3× dikdörtgen kurulamadı · 1× dışbükey zarf 4 köşe · 1× 2 köşe destekli · 1× dışbükey zarf 5 köşe |
| 3h · r2,0 | 4× bitişik düşük bileşen 2 < 3 · 3× dikdörtgen kurulamadı · 1× dışbükey zarf 4 köşe · 1× 4 köşe destekli · 1× dışbükey zarf 5 köşe |
| 6h · r0,75 | 5× düşük hücre 3/15 < 6 · 1× düşük hücre 4/12 < 6 · 1× düşük hücre 4/15 < 6 · 1× düşük hücre 4/24 < 6 · 1× düşük hücre 3/9 < 6 · 1× dışbükey zarf 5 köşe |
| 6h · r2,0 | 5× düşük hücre 3/15 < 6 · 1× düşük hücre 4/12 < 6 · 1× düşük hücre 4/15 < 6 · 1× düşük hücre 4/24 < 6 · 1× düşük hücre 3/9 < 6 · 1× dışbükey zarf 5 köşe |
| 3h · r1,5 · 5köşe %20 | 4× bitişik düşük bileşen 2 < 3 · 3× dikdörtgen kurulamadı · 1× zarf 4 · üçgen kaybı %50 > %20 · 1× 2 köşe destekli · 1× zarf 5 · üçgen kaybı %52 > %20 |
| 4h · r1,5 · 5köşe %20 | 5× düşük hücre 3/15 < 4 · 1× bitişik düşük bileşen 3 < 4 · 1× zarf 4 · üçgen kaybı %50 > %20 · 1× bitişik düşük bileşen 2 < 4 · 1× düşük hücre 3/9 < 4 · 1× zarf 5 · üçgen kaybı %52 > %20 |
| 6h · r1,5 · 5köşe %20 | 5× düşük hücre 3/15 < 6 · 1× düşük hücre 4/12 < 6 · 1× düşük hücre 4/15 < 6 · 1× düşük hücre 4/24 < 6 · 1× düşük hücre 3/9 < 6 · 1× zarf 5 · üçgen kaybı %52 > %20 |
| 3h · r1,0 · 5köşe %20 | 4× bitişik düşük bileşen 2 < 3 · 3× dikdörtgen kurulamadı · 1× zarf 4 · üçgen kaybı %50 > %20 · 1× 2 köşe destekli · 1× zarf 5 · üçgen kaybı %52 > %20 |
| 3h · r1,5 · 5köşe %35 | 4× bitişik düşük bileşen 2 < 3 · 3× dikdörtgen kurulamadı · 1× zarf 4 · üçgen kaybı %50 > %35 · 1× 2 köşe destekli · 1× zarf 5 · üçgen kaybı %52 > %35 |
| 3h · r1,5 · 8komşu | 5× 4 köşe destekli · 2× dikdörtgen kurulamadı · 1× dışbükey zarf 4 köşe · 1× 2 köşe destekli · 1× dışbükey zarf 5 köşe |
| 4h · r1,5 · 8komşu | 5× düşük hücre 3/15 < 4 · 2× 4 köşe destekli · 1× dışbükey zarf 4 köşe · 1× düşük hücre 3/9 < 4 · 1× dışbükey zarf 5 köşe |
| 3h · r1,0 · 8komşu | 6× 2 köşe destekli · 2× dikdörtgen kurulamadı · 1× dışbükey zarf 4 köşe · 1× dışbükey zarf 5 köşe |
| 3h · r1,25 · 8komşu | 6× 2 köşe destekli · 2× dikdörtgen kurulamadı · 1× dışbükey zarf 4 köşe · 1× dışbükey zarf 5 köşe |
| 4h · r1,25 · 8komşu | 5× düşük hücre 3/15 < 4 · 2× 2 köşe destekli · 1× dışbükey zarf 4 köşe · 1× düşük hücre 3/9 < 4 · 1× dışbükey zarf 5 köşe |
| 3h · r1,5 · 5köşe %20 · 8komşu | 5× 4 köşe destekli · 2× dikdörtgen kurulamadı · 1× zarf 4 · üçgen kaybı %50 > %20 · 1× 2 köşe destekli · 1× zarf 5 · üçgen kaybı %52 > %20 |
| tespit kümesi · 8komşu · r1,5 | 5× 4 köşe destekli · 2× dikdörtgen kurulamadı · 1× dışbükey zarf 4 köşe · 1× 2 köşe destekli · 1× dışbükey zarf 5 köşe |
| tespit kümesi · 8komşu · r1,25 | 6× 2 köşe destekli · 2× dikdörtgen kurulamadı · 1× dışbükey zarf 4 köşe · 1× dışbükey zarf 5 köşe |
| tespit kümesi · 8komşu · r1,0 | 6× 2 köşe destekli · 2× dikdörtgen kurulamadı · 1× dışbükey zarf 4 köşe · 1× dışbükey zarf 5 köşe |

## Tam kayıtta öneri çıkan kayıtlar

- Tam kayıtta hiçbir varyantta öneri çıkmadı; dilim önerileri aşağıdaki özet tabloda ayrı sütundadır.

## Ölçüm sınırları

- Ardışık tekrar, kayıttaki **nokta sırasına** göre 6 dilimdir; gerçek zaman/BLE ritmi değildir.
- Karıştırılmış kontrol, tespit kutularını korur ve yalnız hücre manyetik değerlerini deterministik karıştırır; bu, önerinin sinyalden mi geometriden mi doğduğunu ayırmak içindir.
- Öneri sayısı tespit sayısı değildir; bu tablo canlıya hiçbir kural bağlamaz.

## Hüküm

- Ölçülen kayıt: **47/47**
- Mevcut kural: **0** öneri · **0** kayıt · kontrol **0**
- Tam kayıtta öneri üreten varyant: **0/23**
- Yalnız dilimde öneri üreten varyant: **19/23** · dilim önerileri: **157** · komşu tekrar: **0**
- Kararlılık kapısı (2 ardışık dilim): gösterilen **0**, süzülen **157**, kararlı kayıt **0**
- 5 köşeli zarfın üçgene indirgeme kaybı: %52; %20 ve %35 sadeleştirme bu yüzden kabul etmedi.
- Bu matris bir ürün kararı değildir; hiçbir gölge varyantı `livePanel`/`liveScene` yoluna bağlanmadı. Kararlılık kapısı ayrı bir üretim kuralıdır ve panelde otomatik çalışır.
