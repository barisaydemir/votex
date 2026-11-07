# Küre yön taramasından hedef istikameti — ölçüm

Girdi: cihazın kendi programının çıktısı `em3dik.dat` (16 386 satır · `X Y Z Data`).
Bu dosyada `X,Y,Z` konum DEĞİL, sabit uzunluklu (**tam 300**) bir **yön vektörüdür**:
tek istasyonda algılayıcı ~16 000 yöne çevrilmiş (komşu yön açısı ortanca 1,44°).
Ayrıntı: [cihaz-z-verisi](cihaz-z-verisi/latest.md).

## Ne yapıldı

`ui/hybrid/directionFinding.js` — saf, testli modül. TEK kural:

1. Her nokta birim yöne çevrilir (`n = (x,y,z)/|r|`), ölçü `magnetic` olarak taşınır.
2. Yön bağımlılığı en küçük karelerle ÖLÇÜLÜR:
   `Data ≈ c + B·n + nᵀGn`.
   Köşegen ikinci derece terimler **izsiz** yazılır (`nx²−nz²`, `ny²−nz²`) — küre
   üzerinde `nx²+ny²+nz² = 1` olduğu için `[1, nx², ny², nz²]` doğrusal bağımlıdır
   ve normal denklem TEKİL olur (geliştirme sırasında ölçüldü: temiz küre verisinde
   çözüm `null` dönüyordu; gerçek dosyada yalnız sayısal jitter kurtarıyordu).
3. Modelin küre üzerindeki TEPESİ bulunur (1 500 yönlük kaba tarama + 6°/2°/0,7°
   yerel inceltme — deterministik).
4. Kapılar: yön sayısı ≥ 60 · yarıçap yayılımı ≤ %25 · `R² ≥ 0,50` ·
   tepe kontrastı / kalan gürültü ≥ 2×. Biri geçilmezse **açı yazılmaz**,
   sebebi ölçülen sayılarla yazılır (`İstikamet yazılmadı — …`).

Panel: CSV VERİ sekmesinde birim notunun hemen altında tek satır
(`#csv-direction-note`), birim notuyla AYNI tazeleme yolundan güncellenir; yeni
veri seçilince temizlenir. Açı matematiği panelde tekrarlanmaz (kaynak testi kilitler).

## Ölçüldü (gerçek dosya)

| ölçüm | değer |
|---|---|
| yön sayısı | 16 386 |
| yarıçap yayılımı | **%0,000** (tam küre kabuğu) |
| model | `R² 0,653` · kalan RMSE 273 · σ 463 |
| tepe yönü | (0,622 · −0,401 · −0,673) — yatay **327°**, düşey **−42°** |
| tepe kontrastı | 804 · kalan gürültü 273 → **2,9×** |
| nokta sayısı yarıya indirildiğinde | yatay **327°** / düşey −43° (aynı yön), R² 0,66 |
| ölçüler karıştırıldığında (yön bağımlılığı yok) | **reddedildi** — "yön bağımlılığı zayıf (R² 0)" |

Yani cevap veriyle destekleniyor ve nokta sayısına duyarlı değil; sinyal yok
edildiğinde gösterge SUSUYOR (uydurma açı yok).

## Sınırlar (dürüstçe)

- **Doğruluk (accuracy) kanıtlanmadı.** Etiket (kazının nerede çıktığı) bu makinede
  yok; ölçülen şey "modelin en yüksek cevap verdiği yön"dür ve bunun hedefe
  gittiği varsayımı sahadan doğrulanmadı. Metin bu yüzden "prob çerçevesi"
  diyor, güven yüzdesi ya da metre yazmıyor.
- **Çerçeve prob çerçevesidir** (algılayıcının kendi X/Y/Z eksenleri). Pusula
  kuzeyine çevirmek ayrı bir yönelim ölçümü ister; modül böyle bir iddiada bulunmaz.
- **Derinlik çıkmaz**: küre yarıçapı ölçüm mesafesi değil, yön vektörünün uzunluğu;
  birimi de doğrulanmadı (300 birim = mm mi cm mi). Bu yüzden gösterge yalnız AÇI verir.
- `R²` 9 parametreli bir modelle 60 noktada iyimserdir; bu yüzden kapı asgarisi
  0,50 ve ek olarak kontrast/gürültü oranı da aranıyor. Gerçek dosyada 2,9× —
  eşiğe (2×) yakın, yani sınırda geçen bir kanıt.

## Ölçüm

`ui/hybrid/__tests__/directionFinding.test.js` (16: bilinen yönü bulma, sabit veride
red, az nokta, ızgara reddi, bozuk/merkez nokta atma, determinizm, R²/rmse ölçümü,
tepe = model maksimumu, yarıçap yayılımı, açı sözleşmesi, boş girdi metni +
BOŞLUK yönü: negatif uç ölçülür ve "sıfırın altında" yazılır, çukur sıfırın üstündeyse
"negatif alan ölçülmedi" denir, X/Y/Z tek başına istikamet üretmez, zayıf R²'de çukur
da yazılmaz, tepe/çukur tek modelden okunur) +
`ui/ui/__tests__/csvDirectionWiring.test.js` (4: tek kaynak, aynı tazeleme yolu,
temizlik, HTML yuvası gizli).

## Boşluk (negatif) yönü — kutupluluk ayrı raporlanır (operatör kuralı)

Operatör: *"boşluk bir güç oluşturmaz; tersine negatif ya da 0'a yakın bir değer
üretir — ama bu sadece anomali verisi olmalı, xyz değil."* Bu, göstergenin TEK UÇLU
olmasının eksik olduğunu söyler: eski satır yalnız modelin **tepesini** (en yüksek
cevap) yazıyordu; boşluk ise **çukur**dur.

Değişen (tek modül, `ui/hybrid/directionFinding.js`):

- `peakDirection` ve yeni `troughDirection` AYNI arama kodundan gelir
  (`extremeDirection(coef, ±1)`): iki uç için ikinci bir tarama/çözünürlük yok.
- `findTargetDirection` sonucuna `voidDirection` eklenir: `{ok, bearing, direction,
  coneMean, contrast, noise, snr, zeroSide}` ya da kapı düşerse `{ok:false, reason}`.
  Kapılar tepeyle AYNIDIR (kontrast > 0 · kontrast / kalan RMSE ≥ 2×); boşluk için
  ayrı eşik uydurulmadı.
- `formatDirectionNote` iki satır yazar (tepe + boşluk); tepe ölçülemezse ama çukur
  kanıtlıysa yalnız boşluk satırı yazılır (ters yönde iddia uydurulmaz). Çukur satırı
  ÖLÇÜLEN değeri sıfırın hangi yanında olduğuyla söyler (`sıfırın altında` ·
  `tam sıfır` · `sıfırın üstünde · negatif alan ölçülmedi`); "sıfıra yakın" diye
  sayısal bir eşik KONMADI.
- Ölçü zaten `magnetic` (dosyanın `Data` sütunu); X/Y/Z yalnız BİRİM YÖNDÜR ve hiçbir
  yerde ölçü sayılmaz — test kilitler: yönler korunup anomali sabitlenirse açı yazılmaz.

ÖLÇÜLDÜ (gerçek dosya `em3dik.dat` · 16 386 yön · 6 485 negatif / 9 901 pozitif ·
medyan 71,7 nT · min −2 616,5 · max 3 278,6):

| uç | yatay | düşey | ölçülen | kapı |
|---|---|---|---|---|
| tepe (pozitif · metal) | 327° | −42° | kontrast 804 · kalan gürültü 273 | 2,9× |
| **çukur (negatif · boşluk)** | **167°** | **−25°** | **çukur ortalaması −592 nT (sıfırın altında)** | **2,4×** |

Sağlamlık: ilk yarı (8 193 nokta) → boşluk **170°/−24°** (2,7×) · ikinci yarı →
**152°/−25°** (2,2×) · ölçüler karıştırılınca (yön bağımlılığı yok edilince)
**reddedilir** ("yön bağımlılığı zayıf (R² 0)" — çukur dahil hiçbir açı yazılmaz).

Sınırlar (dürüstçe):

- İki uç **tam karşıt değildir** (yatay fark 160°, düşey fark 17°): cevap saf dipol
  değil, bu yüzden boşluk yönü "tepenin tersi" diye TÜRETİLEMEZ — ayrı ölçülür.
- Ölçülen boşluk yönü ikinci yarıda 2,2× — kapıya (2×) yakın, yani sınırda geçen bir
  kanıt; yarı örnekler arasında yön 18° oynuyor (tepede 11°).
- Etiket yok: "boşluğun yeri burasıdır" iddiası sahadan doğrulanmadı; rapor yalnız
  "modelin en düşük cevap verdiği yön ve o yönde ÖLÇÜLEN negatif değer" der.
