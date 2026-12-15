# CANLI "ÜZERİNE İNŞA" — gölge aday matrisi

<!-- AUTO:s0 -->
Tarih: 2026-12-13T14:13:38.202Z · kayıt klasörü: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Dolu kayıt: **640** · ardışık dilim: **6** · varyantlar canlıya bağlama: **YOK** · kararlılık kapısı: **canlı, 2 ardışık**
Eşleme: `ble:PROTON` → {"bz":"#6","y_pos":"#3","x_pos":"#2","by":"#5","b_mag":"#10","bx":"#4"} (birim m)
Zincir: `pointsOf` → `buildDataGrid` → `analyzeLiveCells` → `buildUpProposals({ options })`.
`options` yalnız bu gölge matriste verilir; panel varsayılanları değişmez.
Kararlılık kapısı (`confirmations = 2`) bir öneriyi ancak aynı geometriyle iki ardışık dilimde gösterir; ilk görülen aday gizlenir.
<!-- /AUTO:s0 -->

## Varyant özeti

<!-- AUTO:s1 -->
| varyant | tam öneri | tam kayıt | tam boyut (m) | tam alan (m²) | segment öneri | segment kararlı | segment süzülen | segment kayıt | segment boyut (m) | ardışık tekrar | kontrol önerisi | kontrol kaydı | kapı nedenleri (ilk 2) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| mevcut · 6h · r1,5 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 3h · r1,5 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 4h · r1,5 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 3h · r0,75 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 3h · r1,0 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 3h · r1,25 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 3h · r2,0 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 6h · r0,75 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 6h · r2,0 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 3h · r1,5 · 5köşe %20 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 4h · r1,5 · 5köşe %20 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 6h · r1,5 · 5köşe %20 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 3h · r1,0 · 5köşe %20 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 3h · r1,5 · 5köşe %35 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 3h · r1,5 · 8komşu | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 4h · r1,5 · 8komşu | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 3h · r1,0 · 8komşu | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 3h · r1,25 · 8komşu | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 4h · r1,25 · 8komşu | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| 3h · r1,5 · 5köşe %20 · 8komşu | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| tespit kümesi · 8komşu · r1,5 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| tespit kümesi · 8komşu · r1,25 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
| tespit kümesi · 8komşu · r1,0 | 0 | 0 | — | — | 0 | 0 | 0 | 0 | — | 0 / 0 | 0 | 0 | — |
<!-- /AUTO:s1 -->

## Otomatik kararlılık kapısı — ardışık dilimler

<!-- AUTO:s2 -->
Her kayıt için 6 dilim sırayla beslenir; kapı kayıt başına sıfırdan kurulur. `süzülen` ilk görülen veya tekrar etmeyen adaylardır.

| varyant | dilim öneri | kararlı gösterilen | süzülen | geçiş | kararlı kayıt |
|---|---:|---:|---:|---:|---:|
| mevcut · 6h · r1,5 | 0 | 0 | 0 | — | 0 |
| 3h · r1,5 | 0 | 0 | 0 | — | 0 |
| 4h · r1,5 | 0 | 0 | 0 | — | 0 |
| 3h · r0,75 | 0 | 0 | 0 | — | 0 |
| 3h · r1,0 | 0 | 0 | 0 | — | 0 |
| 3h · r1,25 | 0 | 0 | 0 | — | 0 |
| 3h · r2,0 | 0 | 0 | 0 | — | 0 |
| 6h · r0,75 | 0 | 0 | 0 | — | 0 |
| 6h · r2,0 | 0 | 0 | 0 | — | 0 |
| 3h · r1,5 · 5köşe %20 | 0 | 0 | 0 | — | 0 |
| 4h · r1,5 · 5köşe %20 | 0 | 0 | 0 | — | 0 |
| 6h · r1,5 · 5köşe %20 | 0 | 0 | 0 | — | 0 |
| 3h · r1,0 · 5köşe %20 | 0 | 0 | 0 | — | 0 |
| 3h · r1,5 · 5köşe %35 | 0 | 0 | 0 | — | 0 |
| 3h · r1,5 · 8komşu | 0 | 0 | 0 | — | 0 |
| 4h · r1,5 · 8komşu | 0 | 0 | 0 | — | 0 |
| 3h · r1,0 · 8komşu | 0 | 0 | 0 | — | 0 |
| 3h · r1,25 · 8komşu | 0 | 0 | 0 | — | 0 |
| 4h · r1,25 · 8komşu | 0 | 0 | 0 | — | 0 |
| 3h · r1,5 · 5köşe %20 · 8komşu | 0 | 0 | 0 | — | 0 |
| tespit kümesi · 8komşu · r1,5 | 0 | 0 | 0 | — | 0 |
| tespit kümesi · 8komşu · r1,25 | 0 | 0 | 0 | — | 0 |
| tespit kümesi · 8komşu · r1,0 | 0 | 0 | 0 | — | 0 |

### Tam kayıt kapı nedenleri — tüm dağılım

| varyant | neden dağılımı |
|---|---|
| mevcut · 6h · r1,5 | — |
| 3h · r1,5 | — |
| 4h · r1,5 | — |
| 3h · r0,75 | — |
| 3h · r1,0 | — |
| 3h · r1,25 | — |
| 3h · r2,0 | — |
| 6h · r0,75 | — |
| 6h · r2,0 | — |
| 3h · r1,5 · 5köşe %20 | — |
| 4h · r1,5 · 5köşe %20 | — |
| 6h · r1,5 · 5köşe %20 | — |
| 3h · r1,0 · 5köşe %20 | — |
| 3h · r1,5 · 5köşe %35 | — |
| 3h · r1,5 · 8komşu | — |
| 4h · r1,5 · 8komşu | — |
| 3h · r1,0 · 8komşu | — |
| 3h · r1,25 · 8komşu | — |
| 4h · r1,25 · 8komşu | — |
| 3h · r1,5 · 5köşe %20 · 8komşu | — |
| tespit kümesi · 8komşu · r1,5 | — |
| tespit kümesi · 8komşu · r1,25 | — |
| tespit kümesi · 8komşu · r1,0 | — |
<!-- /AUTO:s2 -->

## Tam kayıtta öneri çıkan kayıtlar

<!-- AUTO:s3 -->
- Tam kayıtta hiçbir varyantta öneri çıkmadı; dilim önerileri aşağıdaki özet tabloda ayrı sütundadır.
<!-- /AUTO:s3 -->

## Ölçüm sınırları

<!-- AUTO:s4 -->
- Ardışık tekrar, kayıttaki **nokta sırasına** göre 6 dilimdir; gerçek zaman/BLE ritmi değildir.
- Karıştırılmış kontrol, tespit kutularını korur ve yalnız hücre manyetik değerlerini deterministik karıştırır; bu, önerinin sinyalden mi geometriden mi doğduğunu ayırmak içindir.
- Öneri sayısı tespit sayısı değildir; bu tablo canlıya hiçbir kural bağlamaz.
<!-- /AUTO:s4 -->

## Hüküm

<!-- AUTO:s5 -->
- Ölçülen kayıt: **639/640**
- Mevcut kural: **0** öneri · **0** kayıt · kontrol **0**
- Tam kayıtta öneri üreten varyant: **0/23**
- Yalnız dilimde öneri üreten varyant: **0/23** · dilim önerileri: **0** · komşu tekrar: **0**
- Kararlılık kapısı (2 ardışık dilim): gösterilen **0**, süzülen **0**, kararlı kayıt **0**
- Bu matris bir ürün kararı değildir; hiçbir gölge varyantı `livePanel`/`liveScene` yoluna bağlanmadı. Kararlılık kapısı ayrı bir üretim kuralıdır ve panelde otomatik çalışır.
<!-- /AUTO:s5 -->
