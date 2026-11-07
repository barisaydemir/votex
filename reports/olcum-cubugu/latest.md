# Ölçüm çubuğu (renk skalası) ve üst yön göstergesi — inceleme raporu

Tarih: 2026-10-28 · Proton ELIC RB-I M-2 IF · **kod yazılmadı** (operatör isteği: incele, rapor ver)

Operatörün tarifi: *"Yanda bulunan ölçüm çubuğu ile renkleri basıyor; alt harita hareket ediyor,
merkez nokta sabit kalıyor; pozitif anomali oranına göre kırmızı skalada, negatif anomali
gelmeye başladığında maviye doğru basıyor. Biz bu ölçüm çubuğunu yapmalıyız; üstte olan yön
göstergesi de olmalı."*

Bu rapor üç soruyu yanıtlar: cihazın çubuğu **ne**, bizde bugün **ne var**, aradaki farkı
kapatmak için **ne gerekir**.

---

## 1. Cihazın ölçüm çubuğu (ekran görüntülerinden okundu)

`oda2.jpg`, `oda.jpg`, `kuyu1dik.jpg`, `ev.jpg`, `ev içi.jpg` üzerinde:

| Öğe | Okunan |
|---|---|
| Konum | haritanın **sol kenarı**, dikey |
| Biçim | renk şeridi + yanında **sayı kolonu**, ~21 çentik |
| Yön | üstte **maksimum**, altta **minimum** (ev.jpg: `1720` üst · `−7290` alt) |
| Renk sırası | kırmızı (üst/pozitif) → sarı → **yeşil (orta/nötr)** → camgöbeği → mavi (alt/negatif) |
| Sıfır | barın **ortasında değil** — `ev.jpg`'de üstten ~%19, `oda2.jpg`'de ~%9, `ev içi.jpg`'de barın en altı |

Cihazın renkleri bu barla basıyor: operatörün tarifi (pozitif → kırmızı, negatif → mavi) ve
ekranlardaki görüntü (yeşil zemin + kırmızı çekirdek + mavi çukurlar) bunu doğruluyor.

> Ekran görüntüleri 1 920 px genişlikten küçültülmüş; sayı kolonu **±1 çentik** hata payıyla
> okundu. `ev.csv` ile `ev.jpg` lejantı birebir oturuyor (`1720 … −7290` ↔ dosya
> `+1713.7 … −7285.9`, 20 aralık × 450) — bkz. `reports/2b-harita/latest.md`.

## 2. Bizde bugün ne var (kod kanıtı)

### 2a. Renk rampası — sıfır KIRMIZI
`ui/hybrid/gridRender.js` → `magneticCellColor(nT, range)`:

| Değer | Renk | RGB |
|---|---|---|
| `−range` | mavi | `rgb(51,51,255)` |
| `−range/2` | koyu mavi | `rgb(51,26,230)` |
| **`0`** | **kırmızı** | **`rgb(204,0,51)`** |
| `+range/2` | kırmızı | `rgb(230,26,51)` |
| `+range` | açık kırmızı | `rgb(255,51,51)` |

Yani bizim rampa **kırmızı ↔ mavi** iki kutuplu; **yeşil nötr yok**. Sıfıra yakın (nötr) bir
alan bizde **kırmızı** boyanıyor, cihazda **yeşil**. "Bizim harita hep kırmızı, cihazınki yeşil
zemin" gözleminin birinci sebebi budur.

### 2b. Ölçek — simetrik ve dar
`gridRender.js` → `robustDisplayRange(values)` = **`p90(|v|)`**, taban `500 × %5 = 25`.
Yani: simetrik `±p90`, sıfır **barın tam ortasında**, ve tanım gereği örneklerin **%10'u**
uç renge kırpılır. Cihaz kendi `min..max`'ını kullanıyor (kırpma yok, sıfır kaymış).

Üç gerçek dosyada:

| Dosya | Cihaz barı (min..max) | Bizim pencere | Sıfırın yeri (cihaz) |
|---|---|---|---|
| `ev.csv` | −7 286 … +1 714 | ±356 | üstten %19 |
| `ev içi.dat` | +149 … +844 | ±551 | barın altında (tamamen pozitif) |
| `em3dik.dat` | −2 616 … +3 279 | ±712 | üstten %44 |

`ev.csv` için bizim pencere cihazın gördüğü aralığın **%8'i** kadar; `em3dik.dat` için %24'ü.
Aynı saha bizde "doygun", cihazda "katmanlı" görünüyor.

### 2c. Ölçüm çubuğu — canlı 2B'de HİÇ YOK
- `ui/ui/livePlanView.js`: tuval + künye satırı + cetvel künyesi çiziyor; **lejant yok**.
- `index.html` canlı 2B kartında (`#live-plan-canvas`, `#live-plan-note`, `#live-plan-ruler-note`)
  lejant elementi **yok**.
- HİBRİT tarafta yalnız **metin** var: `mapLegendLines` → `■ nT +kırmızı / −mavi`,
  `● CSV nokta`, `─ izo-nT · → gradyan`, `boşluk = veri yok`. Sayı, çentik, şerit yok.

### 2d. Yön göstergesi — VAR, ama çerçeve cetveli
`ui/live/planCompass.js` (0.4.41x'te eklendi): haritanın kare sınırına 15°'de bir tik, 45°'de bir
etiket (0/90/180/270 = **D/G/B/K**, aradakiler derece), sol altta ölçülen çerçeveden türeyen
40–90 px'lik ölçek çubuğu, künyede **"pusula kuzeyi değil"** uyarısı.

Cihazınki bundan farklı: **üstte yatay, dereceli bir şerit** ve ortada kutu içinde bir açı
(39 / 188 / 189 / 192 / 204). Şeritteki `N`, `NW`, `SE` harfleri ekranlar arasında **kayıyor**,
yani şerit cihazın kendi kadranına bağlı.

### 2e. "Merkez sabit, harita kayıyor" — bizde tam tersi
`ui/live/livePlanMap.js` → `planMapModel` yerleşimi `unifiedMapLayout(cells, …)` ile **tüm
noktaları kareye sığdırır**. Yürüdükçe harita kaymıyor, ölçek yeniden hesaplanıyor; "merkez"
diye sabitlenen bir nokta yok (imleç yalnız son ölçüm).

## 3. Fark listesi (kapanması istenen sıra)

| # | Fark | Yer | Zorluk |
|---|---|---|---|
| 1 | Sıfır rengi kırmızı; nötr için yeşil yok | `gridRender.magneticCellColor` | **Kolay** — rampa değişir |
| 2 | Ölçek simetrik ±p90 (sıfır ortada, %10 kırpma) | `gridRender.robustDisplayRange` | **Kolay** — `min..max` kipine eklenir |
| 3 | Ölçüm çubuğu yok (canlı 2B'de hiç, hibritte yalnız metin) | `livePlanView`, `unifiedAnalysis`, `index.html` | **Orta** — yeni DOM bileşeni + model |
| 4 | Yön şeridi çerçeve cetveli; cihazınki kadrana bağlı kayar şerit | `planCompass` | **Zor** — kadran kanalı yok (aşağıda) |
| 5 | Görüntü cihaza kenetli değil (fit-all) | `livePlanMap` | **Zor** — konum kanalı yok |

## 4. Öneri (uygulama planı — kod yazılmadı)

1. **Tek kaynak `signedScale`.** `ui/hybrid/signedScale.js` (yeni, saf, testli):
   `signedScale(values, {fallback, mode})` → `{min, max, zeroFrac, ticks[21], colorFor(v), reason}`.
   Bar ile piksel **aynı fonksiyonu** okur; iki ayrı eşik/rampa yazılmaz (bugünkü hata sınıfı:
   `robustDisplayRange` + `magneticCellColor` + panel metni üç ayrı yerden konuşuyor).
2. **Rampa:** mavi → camgöbeği → **yeşil (v = 0)** → sarı → kırmızı (cihazın sırası).
   Bugünkü `magneticCellColor` korunur ama nötr bandı yeşile çevrilir; sıfırın rengi teste kilitlenir
   (`magneticCellColor(0)` bugün `rgb(204,0,51)`).
3. **Ölçek kipi:** varsayılan **ölçülen `min..max`** (cihaz gibi, kırpma yok, sıfır kaymış);
   `±p90` simetrik kip **seçenek** olarak kalır (destek/ısı görünümünde mevcut davranış bozulmasın).
   Künye hangi kipte çizildiğini ve gerçek `min..max`'ı yazar.
4. **Ölçüm çubuğu bileşeni (DOM, canvas değil):** 12 px şerit + 21 sayı + **sıfır çizgisi** +
   `nT` birimi; canlı 2B kartının soluna, HİBRİT haritasının soluna aynı bileşen. Veri yoksa çubuk
   çizilmez, sebep yazılır (uydurma ölçek yok).
5. **Yön göstergesi:** mevcut çerçeve cetveli kalır (dürüst: "pusula kuzeyi değil"). Cihaz tarzı
   **kayar şerit** ancak bir **kadran kanalı** ölçülürse eklenir; bugün akışta yok
   (`#1–#3` yerçekimi, `#4–#6` anomali; hiçbir sütun kadran değil — `reports/2b-harita/latest.md`).
   Şeridin kutu değeri (`188`, `204`) ile `N` konumu tek bir doğrusal eşlemeyle uyuşmuyor, yani
   cihazın şerit kuralı ekran görüntülerinden **çözülemedi**; taklit edilirse kural uydurulmuş olur.
6. **Kenetli görüntü (merkez sabit):** konum kanalı olmadan yapılmaz. Konum gelirse
   (`reports/2b-harita/latest.md` §6: operatörün bildirdiği ızgara ya da cihazdan konumlu ihracat)
   `planMapModel` "sabit merkez + kayan pencere" kipine alınır.

## 5. Sınırlar (ölçülemeyenler)

- Cihaz paletinin **tam RGB durakları** ekran görüntüsünden okunamaz (JPEG + küçültme);
  yalnız sıra (kırmızı→yeşil→mavi) ve sıfırın yeşil bölgede olduğu okunuyor.
- Sayı kolonu ±1 çentik hata payıyla okundu; `ev içi.jpg` (`950…0`) kendi `.dat`ının aralığıyla
  (`149…844`) tam örtüşmüyor — canlı ekran ile ihracat arasında an/kanal farkı var (ölçülmedi).
- **Kadran kanalı yok**: üstteki şeridin kayma kuralı bizim verimizle yeniden üretilemez.

## 6. Uygulanınca ölçülecek (kabul ölçütleri)

1. `magneticCellColor(0)` = **yeşil** ve bar üzerindeki sıfır çizgisiyle **aynı** renk (test kilidi).
2. Bar + harita aynı `signedScale` nesnesini okur; panel kendi eşiğini kurmaz (kaynak testi).
3. Üç gerçek dosyada: kırpılan örnek oranı **%0** (`min..max` kipi), sıfırın bar üzerindeki yeri
   ölçülen `min/max`'tan hesaplanır (`ev %19 · ev içi barın altında · em3dik %44`).
4. Canlı 2B'de çubuk çizilir; veri yokken çizilmez ve sebep yazılır.
5. Yön: çerçeve cetveli aynı kalır; kadran kanalı yokken "kuzey" iddiası **hiçbir** yeni yüzeyde
   görünmez.

---

## 7. Uygulandı (0.4.426)

Onerilen planın 1–4. maddeleri kodlandı; 5–6 (kayar kadran şeridi, kenetli
görüntü) **konum/kadran kanalı olmadığı için** yapılmadı.

| Dosya | Değişiklik |
|---|---|
| `ui/hybrid/signedScale.js` **(yeni)** | Tek kaynak: `signedScale(values,{mode})` → `min/max/zeroFrac/ticks(21)/colorFor/gradient/note`; `divergingColor` (mavi → camgöbeği → **yeşil 0** → sarı → kırmızı); kipler `measured` (varsayılan, verinin kendi min..max'ı) ve `robust` (±p90) |
| `ui/hybrid/gridRender.js` | `magneticCellColor` artık `divergingColor(nT, −range, +range)`; `HOLE_COLOR` kaynağı `signedScale`; harita lejant metni "kırmızı + / yeşil 0 / mavi −" |
| `ui/hybrid/unifiedAnalysis.js` | `createUnified2DMap` **`options.scale`** kabul eder: hücre rengi `scale.colorFor`dan (verilmezse eski yol) |
| `ui/ui/scaleBar.js` **(yeni)** | `scaleBarModel` (saf) + `renderScaleBar` (DOM): şerit, 21 sayı, yeşil sıfır çizgisi; ölçüm yoksa çubuk yok + sebep |
| `ui/ui/livePlanView.js` | Metre ve kutup kipi ölçeği hücrelerden kurar, haritayı/noktaları onunla boyar, çubuğu basar |
| `index.html` + `ui/styles.css` | `#live-plan-scale` yuvası + `.live-plan-body` yerleşimi (sol kenar), uç sayılar için 6 px pay |
| `ui/live/livePanel.js` | `scaleEl` iki çağrıya da geçer |

**Ölçüm (vite 1430, gerçek DOM):** çubuk **58 × 419 px**, **21 sayı** (üst
`1.714`, alt `−7.286`), sıfır çizgisi **%80,96** (min −7 286 / max 1 714 →
7286/9000), taşma yok, uç etiketler kart içinde. Örnek görüntü:
`olcum-cubugu-ornek.png` (aralık −7 286 … +1 714, sıfır yeşil).

**Test:** `signedScale.test.js` (14) + `scaleBar.test.js` (6) +
`livePlanView.test.js` (+2: çubuk 21 sayı, üst max/alt min, sıfır %80) +
`livePolarWiring.test.js` güncellendi; tam paket **225 dosya / 3 147 test**
geçti, `npm run build` temiz.

**Kalan fark (bilinçli):** cihazın üst kayar şeridi (kadran) ve "merkez sabit,
harita kayar" görüntüsü hâlâ yok — ikisi de bu akışta ölçülemeyen kadran/konum
kanalı ister. Bugünkü çerçeve cetveli (`planCompass`) ve dürüst "pusula kuzeyi
değil" künyesi korunuyor.

---

# Kurulu 0.4.425'te canlı ölçüm — çubuk gerçek kayıtta ne yapıyor?

Tarih: 2026-10-29 · **kurulu paket: Votex 0.4.425** (`C:\Program Files\VOTEX\Votex.exe`,
`FileVersion 0.4.425`, 12 339 200 B, yazma 29.10.2026 00:24; Add/Remove: `DFT Suite version
0.4.425 (All users)`; pencere başlığı `Votex 0.4.425 — Magnetic Anomaly Analysis`).
Ölçüm **kurulu arayüzde** yapıldı (`http://tauri.localhost/`, vite yok), WebView2 uzaktan hata
ayıklama (`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333`) + `scripts/cdp_eval.mjs`.
Görünüm: 1536 × 794 CSS px, `devicePixelRatio` 1,25.

## 1. Oynatma: gerçek kayıtların hiçbiri haritaya nokta vermiyor

`CANLI 3D` sekmesi → `Son kayıtlar` → `▶ Oynat`. Beş kayıt tek tek denendi; **hepsinde** oynatma
künyesi `… · ölçüm noktası okunamadı` yazdı ve altındaki not sebebi verdi:

| Kayıt | Konum kapısı notu (ölçülen) |
|---|---|
| `cihaz-ble-20261027-105444-442.bin` (135 KB) | `konum çifti sabit büyüklüklü vektör (|çift| CV %5,4 ≤ %20 · salınım 13,05 m)` |
| `cihaz-ble-20261027-103132-021.bin` (80,4 KB) | aynı kapı · CV **%3,3** · salınım 8,71 m |
| `cihaz-ble-20261025-123347-990.bin` (65,9 KB) | aynı kapı · CV **%3,9** · salınım 8,28 m |
| `cihaz-ble-20261025-113624-846.bin` (250 KB) | aynı kapı · CV **%3,9** · salınım 9,16 m |
| `cihaz-ble-20261025-111538-986.bin` (47,4 KB) | aynı kapı · CV **%4,8** · salınım 18,05 m |

Yani dosyalar **okunuyor**; `#2/#3` çifti sabit büyüklüklü (yerçekimi) olduğu için nokta
üretilmiyor. Kod yolu: `ui/device/btStream.js` → `legacyRowsToMeterPoints` →
`legacyPositionEvidence` → kapı reddederse `[]` döner (çalışma ağacında YENİ; `reports/canli-yuzey`
0.4.420'de **aynı** dosyada 2 922 nokta saymıştı).

## 2. Çubuk: boş, sayı yok, oynatmayla değişmiyor

Oynatma sürerken üç anlık görüntü alındı (**0 s · 4 s · 8 s**); üçü **birebir aynı**:

| Ölçülen | Değer |
|---|---|
| `#live-plan-scale` durumu | `dataset.state = "empty"` |
| çubuk metni | `ölçüm yok — ölçek çizilmedi` |
| `aria-label` | `ölçüm yok — ölçek çizilmedi` |
| sayı (`.scale-tick`) | **0** · renk şeridi (`.scale-strip`) **yok** · sıfır çizgisi **yok** |
| çubuk yuvası | **52 × 258 px** (metre kipinde), tuval **258 × 258** CSS / 320 × 320 bitmap |
| harita notu | `canlı ölçüm yok — imleç yok · yön oku yok — kanıt için örnek yetmiyor (0 < 12)` |

Yani **"sayılar oynatmayla güncelleniyor mu?"** sorusunun bu veriyle cevabı yok: güncellenecek
sayı hiç üretilmiyor (çubuk `ok:false`).

## 3. Haritada nötr alan da yok: tuval yalnız cetvel/pusula çiziyor

Aynı anlık görüntülerde `#live-plan-canvas` pikselleri sayıldı (`getImageData`):

| Kip | Boyanmış piksel | En sık renkler | Renkli hücre |
|---|---|---|---|
| Metre | 4 533 | `85,88,95` (1 260) · `224,232,247` (1 232) | **0** |
| Kutup | 2 748 | `17,21,26` · `22,26,32` | **0** |

Pusula taksimatı ve cetvel gri/beyaz; **veri hücresi yok**, dolayısıyla "haritadaki nötr alanın
rengi" diye ölçülecek bir alan da yok. **"Sıfırın konumu haritadaki nötr renkle uyuşuyor mu?"**
sorusu bu nedenle bu makinede **ölçülemedi** — çubuk çizilmediği için karşılaştırılacak iki şey
yok. (Renk eşitliği iddiası yalnız kod düzeyinde kilitli: `scaleBar.gradient()` renkleri
`colorFor`dan örnekler; canlı piksel kanıtı YOK.)

![Kurulu 0.4.425 · canlı 2B (kutup kipi) boş çubuk](kurulu-0425-bos-cubuk.png)

## 4. Yan bulgu: durum satırı ile not çelişiyor

Oynatma durumu `cihaz-ble-…-442.bin · ölçüm noktası okunamadı` derken hemen altındaki not
`konum çifti … dönen çift eğim/yönelimdir, konum değil` diyor. Dosya **okundu**; noktalar konum
olmadığı için düşürüldü. İki cümle aynı ekranda birbirini yalanlıyor: durum satırı da
"konum kaynağı reddedildi" demeli (metin `liveStream.replayFileText` + `replayRolesNote`).

## 5. Sonuç

- Kurulum ve sürüm doğrulandı; çubuk kodu kurulu pakette **var** (yuva, boş durum, aria).
- Gerçek kayıtlarla çubuk **hiç görünmüyor** çünkü canlı 2B harita hiç veri almıyor; bu 0.4.425'in
  konum kapısının doğrudan sonucu.
- Çubuğun canlı davranışını (sayılar, sıfır ↔ nötr renk) ölçmenin ön koşulu, cihazın **gerçek
  konum kanalı** (ya da kapının kabul ettiği bir çift); o gelene kadar çubuk yalnız model
  verisiyle görülebilir (`olcum-cubugu-ornek.png`).

## 6. Düzeltme ve doğrulaması — 0.4.426 (29 Ekim 2026)

Durum satırı artık konum reddini kendi sebebiyle yazıyor; kurulu **0.4.426**'da gerçek kayıtlarla ölçüldü:

| Kayıt | Durum satırı (kurulu 0.4.426) |
|---|---|
| `cihaz-ble-20261027-105444-442.bin` | `… · 135 KB · konum yok — çift eğim/yönelim (CV %5,4 · salınım 13,05 m)` |
| `cihaz-ble-20261025-123347-990.bin` | `… · 65.9 KB · konum yok — çift eğim/yönelim (CV %3,9 · salınım 8,28 m)` |

- "ölçüm noktası okunamadı" ifadesi bu iki kayıtta **artık yok**; alttaki künye ile aynı yönde konuşuyor
  (künye uzun cümleyi, durum satırı kısa biçimi yazar — ikisi de `positionSource`).
- Sebep yoksa (dosya gerçekten çözülemiyorsa) eski cümle kalıyor: `bos.bin · ölçüm noktası okunamadı`
  (`replayFileText` testi kilitler).
- Çubuk hâlâ boş (`0` sayı) — bu düzeltme yalnız METNİ düzeltir; haritanın veri alması gerçek konum
  kanalına bağlı (bkz. §5).

## 7. Konumsuz kayıtta |B| tek hattı — 0.4.427/0.4.428

Karar: konum kapısı reddettiğinde 2B kart BOŞ KALMAZ, ama konum da UYDURULMAZ.
Ölçülen |B| ölçüm sırasıyla tek hat olarak çizilir (`ui/live/liveSeries.js` modeli,
`ui/ui/liveSeriesView.js` çizimi, panel bağlantısı `renderPlanMap`).

**Kurulu 0.4.427'de gerçek kayıtla ölçüldü** (`cihaz-ble-20261027-105444-442.bin`, 135 KB):

| Ölçülen | Değer |
|---|---|
| Kart künyesi | `konum yok — |B| tek hat (2922 ölçüm · 2.4–1892 nT) · yatay eksen ölçüm sırası, konum değil` |
| Ölçüm çubuğu | `state=ok`, **21 sayı** (üst `1.892` → alt `2`), sıfır çizgisi **yok** (hepsi pozitif — uydurulmuyor) |
| Tuval | 320 × 320, **25 146** boyanmış piksel (hat + kılavuz + eksen yazıları) |
| Eksen | `ölçüm sırası 1…2922`, y ekseni max/min ölçülen uç değerler |
| Nokta listesi | **0** (harita yok, imleç yok — konum reddi sürüyor) |

Çevrimdışı aynı kayıt (`pointsFromRecordingBase64`): 2 922 örnek, 0 nokta, seri `ok:true` — yani
hat, kaydın kendi çözümünden geliyor (ikinci bir ayrıştırıcı yok).

**Aynı ölçümde bulunan kusur:** kart alt başlığı hâlâ `üstten · imleç son ölçüm` diyordu
(ne üstten harita ne imleç var). 0.4.428'de düzeltildi: `LIVE_SERIES_SUB` = `|B| tek hat · ölçüm
sırası`, ekran okuyucu etiketi de aynı sebeple değişti. **Bu düzeltmenin kurulu pakette gözle
doğrulaması YAPILAMADI** (0.4.428 kurulumu için yönetici onayı zaman aşımına düştü); paket
kanalda yayınlandı ve `update_probe` ekranı `Güncel (0.4.428)` dedi, ancak alt başlık ekranda
ölçülmedi.

Sınır: bu görünüm KONUM DEĞİLDİR — yatay eksen ölçüm sırası, dikey eksen |B|; iki ölçüm arası
mesafe/geometri iddiası taşımaz. Canlı akış (cihaz bağlıyken) bu yoldan geçmiyor: orada seri
henüz bağlanmadı, harita aynı kapı yüzünden boş kalıyor.
