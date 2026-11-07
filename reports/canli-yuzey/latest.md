# Canlı 3D yüzey + etiket okunabilirliği — 0.4.420 kurulu paket ölçümü

Tarih: 28 Ekim 2026 · kurulu paket: **Votex 0.4.420** (`C:\Program Files\VOTEX\Votex.exe`,
`FileVersion 0.4.420`; Add/Remove: `DFT Suite version 0.4.420 (All users)`).

Ölçüm **kurulu paketin kendi arayüzünde** yapıldı (`http://tauri.localhost/`, vite yok),
WebView2 uzaktan hata ayıklama (`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333`)
üzerinden: DOM/2B tuval `getImageData`, 3B tuval `Page.captureScreenshot` (WebGL tuvali
`preserveDrawingBuffer` olmadan `getImageData` vermiyor).

**Gerçek kayıt**: `cihaz-ble-20261027-105444-442.bin` · 135 KB · **2 922 ölçüm noktası**
(27.10.2026 13:59) — ▶ Oynat ile sonuna kadar oynatıldı.
Analiz satırı: `890 hücre · %50 · 1,75σ · 34 metal · derinlik 0.7–3.0 m (nT modeli)`;
çerçeve `11,4 × 19,6 m`.

![Canlı 3D tuvali (2× kırpım)](live-0420-3d.png)
![Yüzey hücreleri (4× kırpım)](live-0420-band.png)

## Ölçülen sayılar

| ne | değer |
|---|---|
| 3B tuval | 499 × 508 CSS px (dpr 1,25) · ölçüm 2× kırpım 1 248 × 1 270 |
| yeşil piksel payı (g>r+12, g>b+8) | **1 254 px = %0,08** · ortalama `rgb(58,125,92)` · yüzey bandının tamamına yayılmış |
| koyu yeşil (g>b+25, g>r+25) | 688 px = %0,04 · ortalama `rgb(43,147,97)` |
| yeşil-gri «çam kuvveti» hücre (g≈b, g>r+12) | 15 976 px = **%1,01** · ortalama `rgb(69,85,82)` |
| nötr gri (yüzeyin veri olmayan «delik» alanı) | **143 312 px = %9,04** · ortalama `rgb(67,73,78)` |
| düşük alan mavisi (`#2f7bff` ±30) | **0 px** (3B) · 13 px (2B harita) |
| 2B harita | 12 397 kırmızı · 13 mavi |
| etiket mürekkebi (parlak, mavimsi) | 6 235 px = %0,39 · **235 bağlı bileşen** · en büyüğü 32 × 16 CSS px |
| metal gövde (sıcak renk) | 918 px = %0,06 |
| etiket plakası (bir tane) | **2,20 × 0,456 m = 1,00 m²** (text `METAL · 1.1 m`, 318×66 tuval) |
| etiket sayısı | **34** (her metale bir tane) → 34 m² plaka |
| gövdelerin toplam alanı | **0,96 m²** (34 × 0,1–0,2 m ayak izi) |
| metal kümesi | 9,5 × 6,4 m (≈ 61 m²) |
| gürültü tabanı | **ölçülemedi** — «durgun durak yok (cihazı 2–3 sn sabit tutun)» |

## 1. Etiketler gövdeyi kapatıyor mu? — EVET (ölçüldü)

- Her metale bir etiket konuyor: **34 plaka**, her biri **1,00 m²**. Toplam **34 m²** plaka,
  gövdelerin toplam ayak izinin (**0,96 m²**) **~35 katı**; tek bir plaka tek bir gövdenin
  (0,1 × 0,2 m) **50 katı**.
- Plakalar 9,5 × 6,4 m'lik kümenin üstüne düşüyor: küme alanının **~%56'sı** yazı.
- Ekranda ölçüldü: 235 ayrı mürekkep bileşeni birbirine giriyor, en büyüğü 32 × 16 CSS px'lik
  tek bir yığın; 34 etiketten **~3'ü** okunabiliyor (görsel okuma).
- Kök neden: etiket sprite'ı `targetMarks.spriteFromCanvas` → **`depthTest: false`,
  `renderOrder: 998`**; yani etiket her zaman her şeyin üstünde çizilir, yüzeyin arkasında
  kalsa da kapanmaz. Gövde ölçüsü küçüldükçe (0,1 m metal) metin gövdeyi tamamen yutuyor.

## 2. Yeşil yüzey yeşil okunuyor mu? — YEŞİL VAR AMA ALAN OLARAK YOK DENEcek KADAR AZ

- Yeşil **gerçekten yeşil**: `rgb(58,125,92)` (g−b **+33**) — palet doğru çalışıyor.
- Ama kapladığı alan **%0,08** (1 254 px). Yüzeyin gördüğümüz gövdesi **gri** («delik» alanı
  %9,04, `rgb 67,73,78`); hücrelerin çoğu yeşil-gri `rgb(69,85,82)` (%1,01).
- Yani ekranda «yeşil zemin» değil **gri bir plaka + küçük yeşil benekler** var: kayıttaki
  890 dolu hücre, ızgaranın küçük bir bölümünü doldurduğu için yüzeyin büyük kısmı delik
  (gri) kalıyor. Yeşilin okunmaması renk hatası değil, **yeşil hücrenin alanı** meselesi.
- Saydamlık çalışıyor: gövdeler yüzeyin altında görünür kalıyor (918 px sıcak metal rengi;
  altın küreler ölçülen bandın içinde parlak) → `depthWrite:false` amacına ulaşıyor.
  Ölçüldü: tuvalde yüzeyin arkasındaki gövdeler renkli nokta olarak sayılabiliyor.

## 3. Düşük alan mavisi yeşilde kayboluyor mu? — BU KAYITTA MAVİ HİÇ ÇİZİLMEDİ

- 3B tuvalde **0** mavi piksel, 2B haritada **13** mavi piksel (12 397 kırmızıya karşı).
- Sebep renk değil **kanıt**: panel «gürültü tabanı ölçülemedi — durgun durak yok» yazıyor,
  yani `lowThreshold` yok → `gridRender` düşük alan mavisini hiç uygulamıyor. Kayıtta
  negatif/boş bölge de neredeyse yok.
- Sonuç: «mavi kayboldu» denemez; **mavi hiç üretilmedi**. Görmek için kayıtta 2–3 sn durgun
  durak (en az 5 okuma) şart — eşik uydurulmaz.

## 4. Ölçüm sırasında bulunan ayrı kusur: boş durum yazısı canlı sahnenin üstünde

`#placeholder` («JPG / PNG yükle → çekim tipi seç → **Analizi Başlat**») CANLI 3D tuvalinin
üstünde duruyor: 264 × 43 px, `display:block`, `z-index:2`, **`pointer-events:auto`**,
y 1184. Yani hem haritanın ortasına yazı basıyor hem o şeritte sürükle-döndürmeyi yiyor.
Kaynak: `stageHud.setStageHudVisible(false)` görüntü sekmesinin yer tutucusunu geri açıyor
(`ph.style.display = ""`) ve CANLI 3D sekmesinde onu kapatan bir yol yok.

## Sınırlar (dürüstçe)

- Paketlenmiş uygulamada sahne tutamacı yok: **materyal özellikleri (opaklık 0,42,
  `depthWrite:false`, palet) nesneden okunamadı**. Bunlar kaynakta ve **görünen etkide**
  doğrulandı (gövdeler yüzeyin altında görünür, yüzey gri-yeşil saydam); sayı olarak
  materyalden okunmadı.
- Tek kayıt, tek kadraj: bu kayıtta **oda/tünel yok**, yalnız 34 metal. ODA/TÜNEL etiket
  davranışı (daha büyük gövdeler) bu ölçümde sınanmadı.
- Etiket «okunabilirlik» sayısı görsel okumadır; otomatik OCR yok. Ölçülen sayılar mürekkep
  pikseli/bileşen sayısı ve plaka alanıdır.
- Mavi, ölçülecek veri olmadığı için (eşik yok) yeşilin altında sınanmadı.

## Öneri (uygulanmadı — karar operatörün)

1. **Etiket seyreltme**: yalnız seçili/odaklı satıra etiket, ya da gövde ekranda eşik altındaysa
   (< ~0,5 m) etiket yok; ekran-uzayı çakışma eleme. Bugünkü hâli 34 plakayla haritayı kapatıyor.
2. **Yeşilin alanı**: renk doğru ama %0,08'de kalıyor çünkü veri hücreleri ızgaranın küçük bir
   kısmını dolduruyor; «delik» grisi ise %9. Yeşil zemin isteniyorsa ya delik rengi koyu/nötr
   yapılmalı ya da veri hücreleri arası doldurulmalı — hangisi seçilirse önce/sonra piksel
   ölçümüyle sınanmalı (renk eşiğini uydurmadan).
3. **Mavi için kanıt**: durgun durakla gürültü tabanı ölçülmeden mavi çizilmiyor — operatöre
   kayıt sırasında 2–3 sn sabit durma hatırlatması (panelde zaten yazıyor) ya da eşiği
   uydurmadan görünür kılmanın yolu ayrı ölçüm ister.
4. **`#placeholder`**: canlı sahne varken gizlenmeli (`pointer-events` ile birlikte).

## Etiket kalabalığı düzeltmesi — ÖNCE / SONRA (0.4.421, 28 Ekim 2026)

Kural: **etiket yalnız SEÇİLİ satıra** ve **yalnız 0,6 m ve üstü gövdeye** basılır.
Karar tek yerde: `ui/live/structureLabelPolicy.js` (saf, testli). Gövde kurulurken
hiç etiket basılmaz; seçim `liveScene.markBodiesSelected` → `syncStructureLabels`
etiketi ekler/kaldırır (tek yol; etiket gövdenin ÇOCUĞU kalır, seçim indeksleri kaymaz).

### Ölçüm (aynı kayıt, aynı geometri)

Aynı kayıt (`cihaz-ble-20261027-105444-442.bin` · 2 922 nokta · 34 metal), aynı
viewport (1100 × 760 @ 1,25 → 3B tuval 499 × 508 CSS, kırpım 2× = 1 248 × 1 270):

| ölçüm | 0.4.420 (önce) | 0.4.421 (sonra) |
|---|---|---|
| ekranda etiket | **34** | **0** |
| etiket mürekkebi | **6 235 px = %0,39** | **0 px = %0** |
| bağlı mürekkep bileşeni | **235** | **0** |
| en büyük bileşen | 32 × 16 CSS px (birbirine girmiş yığın) | — |
| gövde (sıcak metal rengi) | 918 px | 1 590 px |
| yeşil yüzey | %0,08 | %0,12 |
| okunabilen etiket | 34'ten ~3 | 34 gövde, yazı yok — yüzey okunuyor |

![0.4.421 — aynı kayıt, etiketsiz sahne](live-0421-3d.png)

### Seçim yolu (gerçek uygulamada)

1. METAL satırı seçildi → satır `aria-selected="true"`, gövdenin çevresinde seçim
   halkası çizildi, **etiket 0**: gövde 0,1 × 0,2 m, yani politika gereği küçük —
   kimlik listede ve vurguda.
2. Büyük gövde (oda/tünel) yolu bu kayıtlarda **sınanmadı** (iki gerçek kayıtta da
   yalnız metal var: 34 ve 31); birim testleri kilitliyor
   (`liveScene.test.js`: 2,4 × 2,0 m oda seçilince `ODA · 2.6 m`, seçim taşınınca
   yazı taşınır, odak bırakılınca yazı kalkar; küçük metal seçilse de yazısız).

![Seçim: halka var, yazı yok (küçük gövde)](live-0421-selected.png)

### Sınır

0,6 m eşiği pratikte **canlı 3B'de hiç etiket göstermiyor**, çünkü bu cihazın canlı
tespitleri metal (0,1–0,4 m). Etiket ODA/TÜNEL gibi büyük gövdelerde görünecek.
"Seçili küçük metal de yazı taşısın" istenirse plaka gövdeye göre kısaltılmalı
(ör. tür-only, genişlik gövdenin ~4 katıyla sınırlı) — bugünkü 2,20 m plaka geri
gelmemeli.
