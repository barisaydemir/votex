# Yön göstergesi — üç harita, tek karar

Tarih: 28 Ekim 2026 · Durum: uygulandı (sürüm kesilmedi; 0.4.416 sonrası iş + 2B saha haritası oku)

## Ne yapıldı

Ölçülen istikamet bugüne kadar **yalnız bir metin satırıydı** (CSV VERİ →
`#csv-direction-note`). Artık üç yüzeyde de **ok** olarak duruyor:

| harita | ne gösterir | kaynak |
|---|---|---|
| CSV VERİ 3B (küre taraması) | TEPE (metal, kırmızı) ve ÇUKUR (boşluk, mavi) istikameti | `findTargetDirection` (küre yön taraması) |
| CANLI 3D | probun baktığı yön (iğne, ölçüm noktasının sarısı) | son satırın `#2/#3`ü — kutup görünümüyle AYNI açı |
| CANLI 3D → 2B saha haritası | aynı iğne, düzleme indirilmiş ok | aynı ölçüm (`panel.scene.facing`) — açı yeniden hesaplanmaz |

Karar **tek yerde**: `ui/hybrid/directionIndicator.js` (saf + testli).
Geometri tek yerde: `ui/viewer/directionArrow.js` (şaft + koni + derece plakası).
Yerleştirme mevcut çizim sahiplerinde: `csvOverlay` (küre) ve `liveScene` (canlı).
Panel/overlay açı formülü, eşik ya da cümle **kurmaz**.

Kurallar (hepsi testle kilitli):

- **Kanıt yoksa ok yok.** Küre tarafında kapılar `directionFinding`in kendisidir
  (≥60 yön · yarıçap yayılımı ≤ %25 · R² ≥ 0,50 · kontrast/gürültü ≥ 2×). Burada
  ikinci eşik uydurulmadı; kanıt yoksa `İstikamet göstergesi yok — <sebep>` yazılır.
- **İki uç ayrı.** Tepe ölçülmezse yalnız boşluk oku çizilir; tersi yönde iddia
  türetilmez (boşluk yönü tepenin tersi değildir — `reports/yon-bulma`).
- **Çerçeve prob çerçevesidir**: etiket `metal 327°/−42° · prob çerçevesi` der;
  kuzey iddiası yoktur.
- **Uzunluk gösterim uzunluğudur**, ölçüm değil: çizilen bulutun yarıçapının
  %90'ı (küre) / çerçeve açıklığının %18'i (canlı). Ok `nominalLength: true` taşır;
  metinden metre/mesafe iddiası çıkmaz.
- **Renk tek kaynak**: `structureMeshes.ANOMALY_SIGN_COLORS` (pozitif kırmızı ·
  negatif mavi). Canlı iğne kutupluluk taşımadığı için ölçüm noktasının sarısını
  kullanır (kırmızı "pozitif anomali" demek olurdu).
- **Tek hesap**: `csvPanel.refreshCsvDirection` sonucu hem satıra hem haritaya verir
  (`setCsvOverlayDirection`); overlay ikinci kez fit etmez.
- **Tek temizlik yolu**: ok grubu overlay'in İÇİNDEdir → `removeCsvOverlay` ile
  birlikte gider; yeni veri yüklenince `_directionResult` de sıfırlanır (bayat ok
  yeni sahneye yapışmaz).
- Canlı iğne **son ölçüm noktasına** takılır; ölçüm yoksa takılacak yer de yoktur
  (uydurma konum yazılmaz) ve sebep 3B kart notuna yazılır.

## Ölçüldü — gerçek dosya (`em3dik.dat`, 16 386 yön)

Uygulamanın kendi sütun eşlemesiyle (`x=0, y=1, z=2, Data=3`) gerçek overlay
yolundan geçirildi:

| ölçüm | değer |
|---|---|
| `findTargetDirection` | `ok: true` · yatay **327,2°** · düşey **−42,3°** |
| çizilen ok | **2** (metal + boşluk) |
| künye | `metal 327°/−42° · boşluk 167°/−25° (prob çerçevesi)` |
| ok uzunluğu | **13,5 m** = yarıçap 15 m × 0,90 (gösterim) |
| normalizasyon ölçeği | x = y = z = **0,0425** (küre simetrik → eksenler eşit) |
| açı korunumu | ham yön açısı ile okun açısı **birebir aynı** (−47,3°/−23,6° ve −154,7°/11,9°; benim karşılaştırma konvansiyonumda) |

Ok, ölçüm noktalarının merkezinden (kürenin merkezi = algılayıcı orijini) çıkar ve
küre kabuğuna kadar uzanır. Ölçek üç eksende eşit olduğu için küp uzaması açıyı
**bozmuyor**; eksenler eşit olmasaydı (asimetrik bulut) görsel açı etiketten
kayardı — bu, gerilmiş küpün doğası (noktalar da aynı gerilimle çiziliyor).

Sentetik küre testinde tam tersi de ölçülür: eksen ölçeği farklı verildiğinde yön
vektörü eksen başına ölçeklenip yeniden birimlenir (yani ok bulutla aynı uzayda
kalır) ve bu dönüşüm testle kilitlidir.

## Sınırlar (dürüstçe)

- **Etiket (ground truth) yok**: "metal şu yönde, boşluk bu yönde" iddiası sahadan
  doğrulanmadı; gösterge yalnız **modelin en yüksek/en düşük cevap verdiği yönü**
  çizer (`reports/yon-bulma` sınırları aynen geçerli).
- Açı **prob çerçevesindedir**; pusula kuzeyine çevirmek ayrı bir yönelim ölçümü ister.
- Ok uzunluğu mesafe/derinlik değildir (küre yarıçapı ölçüm mesafesi değil).
- Canlı iğne `#2/#3`ten gelir; o iki kolon konum değil yön bileşenidir
  (`reports/cihaz-z-verisi`) — iğne bu yüzden "probun baktığı yön" der, "hedef" demez.
- Etiket plakası 2B tuval bağlamı ister; bağlam yoksa (başsız koşum) **plaka**
  çizilmez, metin okun `userData.label`ında kalır — tek tuval hatası canlı turu
  (250 ms) düşürmesin diye bilinçli.
- Panelin "iğne çizilemedi" cümlesi başsız koşumda pozitif dala giremiyor (mini 3B
  kart WebGL'siz kurulamıyor); kural kaynak düzeyinde kilitli, "kart ölüyken not
  DEĞİŞMEZ" dalı ise panel testinde tam metinle ölçülüyor.

## 2B saha haritası oku (28 Ekim 2026 — operatör: "oklarla harita aynı ölçülen yönü anlatsın")

CANLI 3D'nin sağ panelindeki **2B saha haritası** artık aynı iğneyi ok olarak da
gösterir. Üçüncü bir açı hesabı **yoktur**:

- **Düzlem kararı** `directionIndicator.facingPlaneVector`: iğnenin yönü veri uzayında
  `[x, 0, y]`dir (orta bileşen yükseklik değil SIFIRdır), harita düzlemi `x`/`y`
  çiftidir. Tam dikey istikamet 2B'de gösterilemez → ok çizilmez, sebep yazılır.
- **Yerleştirme** `livePlanMap.planFacingArrow`: ok imleçten (son ölçüm noktası)
  çıkar ve ucu haritanın KENDİ `projectToMap` dönüşümüyle yere oturur. Yani harita
  nasıl geriliyorsa ok da öyle geriler — ölçüldü: 10 × 20 m çerçevede veri eğimi
  0,8/0,6 = **1,333**, ekranda **0,667** (x ölçeği 32 px/m, y 16 px/m).
- **Çizim** `ui/ui/livePlanView.drawFacingArrow`, renk `PROBE_FACING_COLOR_CSS`
  (`#ffd23f` — 3B iğnenin sarısı, tek kaynak).
- **Kısaltma, kırpma değil**: kenara varan ok YÖN BOYUNCA kısaltılır
  (`PLAN_FACING_EDGE_SHARE` 0,94) — uç haritanın içinde kalır, yön değişmez.
- **Sessizlik kuralları**: `facing` hiç verilmezse ne ok ne künyede yön satırı
  olur; ölçüm yok · çerçeve yok · gösterim uzunluğu yok · dikey istikamet
  durumlarında ok çizilmez ve SEBEP yazılır (`yön oku yok — …`).
- **Tek ölçüm**: panel `panel.scene.facing`i (yüzeyin kendi iğnesini) geçirir ve
  `facing.label`ı yeniden çizim anahtarına katar; 3B iğne ile 2B ok aynı ölçümden
  doğar.

Ölçüldü (gerçek tarayıcı, vite 1455, GERÇEK `CanvasRenderingContext2D`; aynı
hesapla 10 × 20 m çerçeve, ℹ (105, 205), `#2/#3` = 3/4):

| durum | model | tuvalde | künye |
|---|---|---|---|
| güçlü veri | `from 160,80` → `to 229,126` · `53° · prob çerçevesi` · kısaltma yok | **111 piksel** tam `rgb(255,210,63)`, kutu 160×79 → 227×124 | `son nokta: x 105.0 · y 205.0 m · 2 hücre · yön oku 53° · prob çerçevesi` |
| zayıf veri (`#2/#3` sıfır) | `ok:false` · `reason: "#2/#3 yön taşımıyor (sıfır)"` | **0 piksel** | `… · yön oku yok — #2/#3 yön taşımıyor (sıfır)` |
| `facing` verilmedi | `facingArrow: null` | **0 piksel** | `son nokta: x 105.0 · y 205.0 m · 2 hücre` |

**Sınır (dürüstçe)**: 2B ok da iğne gibi `#2/#3`ten gelir — "probun baktığı yön"
der, "hedef" demez; etiket (ground truth) olmadığı için sahadan doğrulanmadı.
Harita düzlemi `x`/`y`dir; düşey bileşen 2B'de gösterilemez (tam dikey istikamette
ok çizilmez ve sebep yazılır). Ok uzunluğu GÖSTERİM uzunluğudur (çerçeve açıklığının
%18'i), kısaltıldığında da yön korunur ama uzunluk artık gösterim ölçüsüdür.

Ölçüm (testler): `livePlanMap.test.js` (+9: derece/etiket iğneden, kare olmayan
çerçevede gerilme, zayıf veride ok yok + sebep, kısaltmada yön korunur, `facing`
yoksa satır yok, kaynakta `atan2` yok) + `livePlanView.test.js` (+3: gerçek tuvalde
sarı gövde + baş, zayıf veride sıfır sarı piksel, `facing` yoksa künye yön yazmaz)
+ `liveFacing.test.js` 7 (3B iğne aynı kararı okur). Tam JS paketi **218 dosya /
3 034 test** geçti · `npm run build` temiz · `git diff --check` temiz.

## Ölçüm (testler)

| dosya | test | ne kilitler |
|---|---|---|
| `ui/hybrid/__tests__/directionIndicator.test.js` | 8 | tepe/çukur ayrı ok, kanıtsızda ok yok + sebep, derece + çerçeve metni, gösterim uzunluğu, eksen ölçeği dönüşümü, canlı açı kuralı (`atan2(#3,#2)`), sıfır/okunamaz `#2/#3` |
| `ui/viewer/__tests__/directionArrow.test.js` | 6 | şaft/konum, yön dönüşü, renk tek kaynak + açık renk, etiket, geçersiz girdide ok yok, grup toplama/temizlik |
| `ui/viewer/__tests__/csvOverlayDirection.test.js` | 3 | GERÇEK overlay yolu: 2 ok, uzunluk yarıçaptan, yön birim, kanıtsızda ok yok, eski sonuç taşınmaz |
| `ui/live/__tests__/liveFacing.test.js` | 7 | iğne son noktaya takılır, zayıf veride yok + sebep, ölçüm yoksa yok, bayat ok kalkar, sahne yoksa kutu şekli, kaynak sözleşmeleri |
| `ui/ui/__tests__/csvDirectionWiring.test.js` | +3 | tek fit (satır + harita aynı sonuç), ok geometrisi tek modülden, kanıt gidince ok kalkar |
| `ui/live/__tests__/livePlanMap.test.js` | +9 | 2B ok aynı ölçümden (derece/etiket iğneden), haritanın izdüşümüyle gerilme, zayıf veride ok yok + sebep, kısaltmada yön korunur, `facing` yoksa satır yok, kaynakta `atan2` yok |
| `ui/ui/__tests__/livePlanView.test.js` | +3 | GERÇEK tuvalde sarı gövde + baş, zayıf veride sıfır sarı piksel, `facing` yoksa künye yön yazmaz |

Tam paket: **218 dosya / 3 034 test** geçti · `npm run build` temiz · `git diff --check` temiz.

## Kurulu paket ölçümü (0.4.417, 28 Ekim 2026 — gerçek makine)

Kurulum: `Votex_0.4.417_Kurulum.exe` `/VERYSILENT /CURRENTUSER` ile **50,6 s**de
kuruldu; `%LOCALAPPDATA%\Programs\VOTEX\Votex.exe` **0.4.417**, pencere başlığı
`Votex 0.4.417 — Magnetic Anomaly Analysis`. Uygulama **kendi paketlenmiş
arayüzüyle** (tauri.localhost, vite yok) WebView2 uzaktan hata ayıklama
(`--remote-debugging-port=9333`) üzerinden ölçüldü; tuval pikselleri
`getImageData` ile sayıldı (renk `#ffd23f` ±26/±26/±30).

**Gerçek kayıtlar (canlı 3B oynatma):**

| kayıt | nokta | sarı piksel | künye |
|---|---|---|---|
| `…-20261027-105444-442` | 2 922 | 91 · 35 · 114 (oynatma kareleri) | `son nokta: x 10.2 · y 2.4 m · 359 hücre · yön oku 13° · prob çerçevesi` → `x 12.3 · y 6.0 · 26°` → `x 9.9 · y 3.1 · 17°` |
| `…-20261027-103132-021` | 1 700 | 113 | `yön oku 24° · prob çerçevesi` |
| `…-20261025-123347-990` | 1 398 | 87 | `yön oku 62°` |
| `…-20261025-113624-846` | 5 289 | 100 | `yön oku 56°` |
| `…-20261025-111538-986` | 1 020 | 89 | `yön oku 66°` |
| `…-20261025-111500-311` (0 B) | 0 | **0** | `canlı ölçüm yok — imleç yok · yön oku yok — ölçüm noktası yok` |

Yani **ok gerçek kayıtlarda çiziliyor** (87–114 piksel), künye açıyı + çerçeve
uyarısını yazıyor ve boş kayıtta susuyor + sebebi yazıyor.

**Zayıf veri (ölçüm girdisi sentetik, yol üretim):** `#2/#3` sıfır, `#4…#6`
manyetik alan taşıyan 320 satırlık 12 sütunlu kayıt (recents listesine yazıldı,
ölçümden sonra **silindi**) hazır profille yüklendi: oynatma boyunca **0 sarı
piksel**, künye `son nokta: x 0.0 · y 0.0 m · 1 hücre · yön oku yok — #2/#3 yön
taşımıyor (sıfır)`. Kapı kurulu pakette de çalışıyor.

**Bulgu — oynatmayı durdurunca ok ile künye ayrışıyor (0.4.417).** Ölçüldü
(gerçek kayıt): oynatma sırasında künyedeki açı ile son nokta **tutarlı**
(`x 7.1·y 6.8 → 44°`, `x 9.1·y 4.7 → 28°`; `atan2(y,x)` ile birebir). `⏹ Durdur`
dan sonra künye **kaydın son noktasını** yazıyor (`x 9.9 · y 3.1`) ama ok
**durdurulan karenin** açısında kalıyor (`28°`; `atan2(3.1, 9.9) = 17°`) ve bu
hâl 2,5 s sonra da değişmiyor; `▶|` kare adımıyla düzeliyor (`x 9.2·y 4.6 → 26°`).
Sebep: `renderPlanMap` künye için `planPoints()`in (bütün kayıt) son noktasını,
ok için `panel.scene.facing`i (son ÇİZİLEN kare) okuyor — durdurmadan sonra yeni
bir yüzey turu koşmadığı için ikisi ayrı ölçümden geliyor. Düzeltme yapılmadı
(ölçüm istendi); tek yol: künyenin `last`ını da iğnenin doğduğu listeyle
türetmek ya da durdurmada yüzeyi aynı nokta kümesiyle tazelemek.

## Neden canlı ok hep doğu/güney? — ölçüldü (0.4.420 kurulu paket, 28 Ekim 2026)

Soru: canlı 3B iğnesi ve 2B haritadaki ok her zaman doğu–güney yönünü gösteriyor.

**Kod yolu**: `liveSurface` → `probeFacingIndicator({x: lastPoint.x, y: lastPoint.y})` →
`directionIndicator.probeFacingIndicator` → `deg = atan2(y, x)`.

**Sebep**: `#2/#3` bu cihazda **konum**tur (`deviceProfile` hazır profili
`votex-ble-12`: `x_pos: '#2'`, `y_pos: '#3'`, birim cm). Yani ok, «probun baktığı yön»ü
değil, **alan başlangıcına (çerçeve orijini) göre konum vektörünün yönünü** çiziyor.
Tarama alanın içinde kaldığı için bu açı ancak +x/+y kadranında çıkabilir; haritada
**0° = D (sağ)** ve **90° = G (alt)** olduğundan bant **doğu–güney**tir.

Ölçüm (gerçek kayıtlar, `node` ile ham `.bin` üzerinden):

| kayıt | nokta | konum yönü (atan2(#3,#2)) | #2 / #3 aralığı (cm) | gerçek adım yönü |
|---|---|---|---|---|
| `cihaz-ble-…105444-442` (2 922) | 2922 | **27,0° ± 12,7°** (63% ±10°, 97% ±30°) | 241…1290 / −107…1198 | 8 sektöre %8–18 eşit, dairesel SD **163°** |
| `cihaz-ble-…103132-021` (1 700) | 1700 | **42,0° ± 14,9°** (8,3…70,2°) | 344…1086 / 152…1023 | 8 sektöre %8–19 eşit, dairesel SD **173°** |

- Ok hareketi/yönelmeyi **izlemiyor**: adım yönü her yöne dağılırken (SD 163–173°) ok
  0–70° bandında kalıyor. Yani sabitliğin sebebi «prob hep aynı yöne bakıyor» değil,
  **açının konum kadranından türemesi**.
- Ayrıca hiçbir yerde **eğim telafisi ya da dünya çerçevesi** yok: `#4–#6` manyetik üçlü
  ve `#1–#3` ivmeölçer bu hesaba girmiyor. Bu yüzden yoldan gerçek bir baş (kuzey) veya
  hedef istikameti çıkmaz — o iddia yalnız küre taramasında (`findTargetDirection`) var.
- İki kanal ters korelasyonlu (`r = −0,77` / `−0,94`) ve bir DC taban taşıyor; bulut bir
  çizgi boyunca uzanıyor (kalınlık/uzunluk 0,31 / 0,18). Yani `atan2` çıktısı büyük ölçüde
  taban vektörünün açısı, taramanın geometrisi değil.

Seçenekler (uygulanmadı): (1) etiketi ölçtüğü şeye çevirmek («konum yönü · çerçeve
orijinine göre 27°»), (2) konum kadranı dışına çıkma kanıtı yoksa iğneyi çizmemek,
(3) gerçek baş için `#4–#6` manyetik üçlü + `#1–#3` ile eğim telafisi + taban çıkarma
gerektiren AYRI bir ölçüm yazmak (bugünkü formülle karıştırmadan).

## 0.4.422 — ok artık «konum yönü» ve KADRAN KANITI olmadan çizilmiyor

Yukarıdaki iki seçenek birlikte uygulandı (etiket + kapı); 1 ve 2 numaralı yol seçildi,
3 (gerçek baş ölçümü) kapsam dışı.

**Kural tek yerde** — `ui/hybrid/directionIndicator.js`:

- **Etiket** `POSITION_BEARING_FRAME_NOTE` = `konum yönü · çerçeve orijinine göre`.
  Küre tarafının `prob çerçevesi` uyarısı burada KULLANILMAZ (iki ayrı ölçüm); test
  etiketin `prob çerçevesi` içermediğini kilitler.
- **Kapı** `POSITION_BEARING_MIN_SPREAD_DEG` = 45°, `POSITION_BEARING_MIN_POINTS` = 12.
  Yayılım `positionBearingSpread` ile **dairesel SD** olarak ölçülür (`√(−2 ln R)`) —
  aritmetik SD açıda yanlış (0° ile 359° komşu). Ölçülen yayılım eşiğin altındaysa ya da
  nokta sayısı yetmiyorsa `ok=false` ve sebep ÖLÇÜLEN sayıyla yazılır:
  `konum yönü tek kadranda (yayılım 13° < 45°)` · `kadran kanıtı yok (2 nokta < 12)`.
- **Tek karar, iki harita**: `liveSurface` çizilen listeyi `trail` olarak geçirir; 3B iğne
  (`liveScene`) ve 2B ok (`livePlanMap.planFacingArrow` → `facingPlaneVector`) aynı
  `facing.ok` bayrağını okur. `livePlanMap`/`livePlanView` içinde ikinci kapı yok.

**ÖLÇÜLDÜ — arşivdeki 12 gerçek kayıt** (üretim yolu `recordingDeviceMapping` →
`pointsFromRecordingBase64` → `positionBearingSpread`; iki kayıt 0 nokta veriyor, çözümleme
sebebi):

| kayıt (nokta) | yayılım | eski ok (kapısız) | karar |
|---|---|---|---|
| …105444-442 (2 922) | 13° | 17° | iğne YOK |
| …103132-021 (1 700) | 15° | 50° | iğne YOK |
| …145804-380 (3 280) | 14° | 10° | iğne YOK |
| …150159-582 (1 130) | 1° | 26° | iğne YOK |
| …152710-967 (225) | 10° | 66° | iğne YOK |
| …152740-682 (273) | 20° | 67° | iğne YOK |
| …152847-251 (1 990) | 24° | 29° | iğne YOK |
| …111538-986 (1 020) | 27° | 78° | iğne YOK |
| …113624-846 (5 289) | 12° | 54° | iğne YOK |
| …123347-990 (1 398) | 12° | 45° | iğne YOK |

Yani eski ok her kayıtta **0–90° bandında** (tek kadran) duruyordu; ölçülen 1–27°'lik
yayılım 45° eşiğinin çok altında olduğu için karar eşiğin tam değerine duyarlı değil
(43°'lik bir kayıt yok). **Sınır — dürüstçe**: bu cihazın kayıtlarında iğne artık hiç
çizilmiyor ve künye sebebi yazıyor; okun yeniden çizilmesi için taramanın çerçeve
orijinini gerçekten dolaşması (ya da gerçek bir baş ölçümü, seçenek 3) gerekir. Bu bir
kusur değil, ölçümün sonucu: veri o istikameti taşımıyor.

**Ölçüm (test)**: `directionIndicator.test.js` (etiket = konum yönü, `prob çerçevesi`
içermez; kapalı kapıda ölçülen yayılım sebebe yazılır; dairesel SD 0°/359° komşuluğu;
`trail` yok/tek nokta → kanıt yok) + `liveFacing.test.js` (3B iğne kanıt yokken çizilmez,
sebep modülden) + `livePlanMap.test.js` (2B ok AYNI `facing.reason`ı yazar) +
`livePlanView.test.js` (GERÇEK tuvalde sarı piksel yok, künye ölçüyü yazar) +
`livePanel.test.js` (uçtan uca: 12 noktalı kadran taraması → `yön oku 330°`, kaydın sonu
künyeye sızmaz); paylaşılan izler `ui/hybrid/__tests__/helpers/bearingTrail.js`.
Tam JS paketi **220 dosya / 3 075 test**.

## 0.4.423 — canlı ok artık GERÇEK BAŞ (yönelim); kanıt yoksa çizilmiyor

0.4.422'nin «konum yönü» oku KALDIRILDI. Yeni kaynak `ui/live/heading.js`.

### Ölçüm — ham 12 kanal ne taşıyor? (arşivdeki 10 dolu kayıt)

| üçlü | ölçüm | hüküm |
|---|---|---|
| `#1–#3` | \|v\| 1 035–1 046 **sabit** (CV %1,5–4), bileşenler cihaz eğilirken dönüyor | **yerçekimi (ivmeölçer)** |
| `#2/#3` | \|#2#3\| tek başına 1 024–1 046, yani üçlünün neredeyse tamamı | aynı yerçekiminin iki bileşeni — `x_pos:#2 / y_pos:#3` eşlemesi **konumu değil eğimi** çiziyor (haritadaki "yay" bunun sonucu) |
| `#4–#6` | \|ort\| 8–32, SD 60–500 → **\|ort\|/SD = 0,029–0,14** | **sıfır ortalamalı anomali** — pusula için oran ≫3 gerekir |

Bu yüzden **bu akıştan baş (yaw) çıkmaz**: yerçekimi yaw'a duyarsızdır; manyetik kanalın
DC referansı yoktur (tilt-telafili açısı ölçüldü: dairesel SD **135°**, aralık **360°**).
Kapı bunu varsaymaz, ÖLÇER; 10 kayıt da pusula kapısında düşüyor:

| kayıt | nokta | \|ort\|/SD | karar |
|---|---|---|---|
| …145804-380 | 3 280 | 0,045 | pusula alanı yok |
| …150159-582 | 1 130 | 0,140 | pusula alanı yok |
| …152710-967 | 225 | 0,058 | pusula alanı yok |
| …152740-682 | 273 | 0,063 | pusula alanı yok |
| …152847-251 | 1 990 | 0,057 | pusula alanı yok |
| …111538-986 | 1 020 | 0,067 | pusula alanı yok |
| …113624-846 | 5 289 | 0,050 | pusula alanı yok |
| …123347-990 | 1 398 | 0,073 | pusula alanı yok |
| …103132-021 | 1 700 | 0,029 | pusula alanı yok |
| …105444-442 | 2 922 | 0,035 | pusula alanı yok |
| …102313-329 · …111500-311 | 0 | — | kanıt için örnek yetmiyor (0 < 12) |

### Kural tek yerde

`ui/live/heading.js`:

- `tiltCompensatedHeading({acc, mag})` — **gerçek matematik**: `u = acc/|acc|`,
  `xh` = +x'in yatay izdüşümü, `yh = u × xh`, baş = `atan2(mag·yh, mag·xh)`;
  0° = +x, saat yönünde (cetvel ve 2B haritayla aynı dil). Yerçekimi yatıkken de
  aynı yönü verir (eğim telafisi testli).
- `headingEvidence(samples)` — üç ölçülü kapı: **pusula alanı** (`|ort|/SD` ≥ 3),
  **yerçekimi referansı** (`|acc|` CV ≤ %15), **örnek** (≥ 12). Başın tarama
  boyunca dairesel yayılımı ÖLÇÜLÜR ve raporlanır; karar eşiği değildir (DC'si
  baskın bir alanın yönü zaten tekrarlanabilir — ölçüldü).
- `headingIndicator(samples, {referenceM})` — çizim sözleşmesi (`ok` · `deg` ·
  `direction` · `label` = `«derece» · manyetik kuzey · cihaz çerçevesi` ·
  `lengthM` = çerçevenin %18'i) ve kapalıyken **ölçülen sebep**.

Kapı kapalıysa 3B iğne ve 2B ok aynı `facing.ok`/`facing.reason`ı okur.

### Girdi yolu

`legacyRowToMeterPoint` noktaya `mag:[bx,by,bz]` ekler; **adı açık** bir ivmeölçer
üçlüsü varsa (`acc_x/ax/accelerometer_x/grav_x`) `acc` de taşınır. Başlıksız
`#1…#12` akışında hangi üçlünün ivme olduğu **tahmin edilmez** → bugün gerçek
kayıtlarda `acc` null ve sıradaki gerçek engel odur (pusula kapısı zaten önce
kapanıyor). Bayrak açılacaksa: adlandırılmış ivme üçlüsü **ve** DC baskın bir
manyetik kanal gerekir; o zaman kapı kendiliğinden açılır (kod hazır ve testli).

**Ölçüm (test)**: `heading.test.js` (12) + `liveFacing.test.js` + `livePlanMap.test.js`
+ `livePlanView.test.js` + `livePanel.test.js` + `btStream.test.js`; tam JS paketi
**221 dosya / 3 084 test**.

**Sınır — dürüstçe**: bu cihazın akışıyla canlı ok hiç çizilmiyor. Bu bir kusur
değil, ölçümün sonucudur: ok için gereken iki referanstan (yerçekimi, kuzey) biri
(adlandırılmış ivme) eksik, diğeri (DC'li manyetik) veride yok.
