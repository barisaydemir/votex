# Dikey gövde — ayrıştırıcı sınıf (0.4.869)

> **DÜZELTME (0.4.870/0.4.871):** aşağıdaki "ayrıştırıcı" hükmü TAM karıştırma
> kontrolüne dayanıyordu. Blok içi karıştırma (2×2–5×5) ile yeniden ölçüldü:
> kontrol gerçeğe eşit ya da üstün (3×3'te 1,6–1,9×). Kapı ayrıştırmıyor.
> Ayrıntı: `reports/canli-bina/dikey-govde-blok-kontrol.md`. Sınıf, metal
> tespitinin dikey ÇİZİM biçimi olarak kalır; ayrıştırıcı sınıf iddiası geri
> çekilmiştir.

Tarih: 12 Aralık 2026 · Sürüm: 0.4.869

## Sorun

0.4.868 dikey gövdeyi çiziyordu ama sınıf AYIRT ETMİYORDU. Ölçüm (40 gerçek
kayıt): metal + kompakt ayak izi + ölçülen derinlik karıştırılmış kontrolde de
aynı sıklıkta çıkıyordu — kayıt başına gerçek 1,60 · kontrol 1,20; z-skor
medyanı 2,82 ↔ 2,89; metal sınıfı dağılımı da aynı. Yani "dikey metal" yeni bir
çizim biçiminden ibaretti.

## Ayrıştırıcı sinyal arayışı (aynı 40 kayıt · 64 gerçek aday · 48 kontrol adayı)

Sonda: `scripts/verticalDiscriminate.mjs` (`VOTEX_VERTICAL_DISCRIMINATE=1`).
Aynı üretim zinciri, aynı hücreler; yalnız değerlerin yeri deterministik
karıştırılır. Her adayın ÖLÇÜLEN alanı toplanır, gerçek ↔ kontrol ayrımı
Mann-Whitney AUC ile ölçülür (0,5 = ayırmıyor).

| ölçülen alan | gerçek medyan | kontrol medyan | AUC |
|---|---|---|---|
| z-skor | 2,82 | 2,89 | 0,41 |
| genlik (nT) | 225,5 | 229,5 | 0,48 |
| model derinliği (m) | 8,39 | 8,85 | 0,43 |
| hücre alanı | 1 | 1 | 0,46 |
| katılık (doluluk) | 1 | 1 | 0,54 |
| güven | 0,657 | 0,668 | 0,41 |
| en/boy | 1 | 1 | 0,50 |
| derinlik / ayak izi | 8,36 | 8,79 | 0,45 |
| metal yayılımı (hale hücresi) | 6 | 5 | 0,59 |
| **aynı derinlikte komşu sayısı** | **0** | **0** | **0,65** |

Tek başına hiçbir alan ayrıştırmıyor. En yüksek AUC **komşuluk**ta (0,65).

## Seçilen sinyal: aynı derinlikte KOMPAKT METAL KOMŞU

Fiziksel gerekçe: betonarme binada donatı/kolon DİZİ hâlindedir — aynı
derinlikte, yakınında ikinci bir kompakt metal vardır. Karıştırılmış değerlerde
komşu rastgele düşer, aynı derinliğe denk gelmez.

Aday kapılar (eşik değerleri ölçümden; 5 m yarıçap, 0,5 m derinlik toleransı —
ikincisi `structureMerge.MERGE.DEPTH_TOLERANCE_M`):

| aday kapı | gerçek | kontrol | gerçek % | kontrol % |
|---|---|---|---|---|
| hale ≥ 6 | 36/64 | 21/48 | 56,3 | 43,8 |
| hale ≥ 7 | 27/64 | 12/48 | 42,2 | 25,0 |
| **komşu ≥ 1** | **19/64** | **0/48** | **29,7** | **0** |
| komşu ≥ 2 | 1/64 | 0/48 | 1,6 | 0 |
| komşu ≥ 1 + hale ≥ 6 | 12/64 | 0/48 | 18,8 | 0 |

Yarıçap süpürmesi (komşu ≥ 1, derinlik ±0,5 m):

| yarıçap | gerçek | kontrol | ≥1 dikey gövde olan kayıt (gerçek / kontrol) |
|---|---|---|---|
| 2 m | 4 | 0 | 2/40 · 0/40 |
| 3 m | 6 | 0 | 3/40 · 0/40 |
| 4 m | 12 | 0 | 6/40 · 0/40 |
| **5 m** | **19** | **0** | **9/40 · 0/40** |

5 m seçildi: kontrol her yarıçapta 0, en çok gerçeği koruyan yarıçap. Daha
geniş yarıçap "komşu" anlamını kaybeder.

## Üretim sonucu (kapı uygulandıktan sonra, aynı 40 kayıt)

| ölçüm | gerçek | karıştırılmış kontrol |
|---|---|---|
| tespit | 154 | 90 |
| metal | 95 | — |
| **dikey gövde (dikey metal)** | **20** | **0** |
| dikey gövde / kayıt | **0,50** | **0** |
| ≥1 dikey gövde olan kayıt | **10/40** | **0/40** |
| dikey aday kabul oranı | 20/64 (%31,3) | 0/48 (%0) |
| z-skor medyanı | 2,76 | — |

Kontrol kabulü **0/48**. Sınıf kontrol kayıtlarında patlamıyor; gerçekte de
yalnız komşulu (dizi hâlinde ölçülen) adaylar geçiyor.

## Ne değişti

| dosya | değişiklik |
|---|---|
| `ui/hybrid/verticalColumn.js` | Yeni kapı: `depthPeerCount` + `applyVerticalPeers`. Aday = metal + kompakt + ölçülen derinlik + 5 m içinde aynı derinlikte (±0,5 m) başka metal. Komşu yoksa `vertical:false`, `shape:"metal"`, gerekçe `shapeWhy`ta. Tespit SİLİNMEZ. |
| `ui/hybrid/structureTiers.js` | Tespit listesi kapıdan geçirilir (`applyVerticalPeers`). Tespit sayısı değişmez. |
| `ui/hybrid/__tests__/verticalColumn.test.js` | Yeni 9 test: komşu sayımı, yarıçap sınırı, derinlik toleransı, derinliksiz aday, düşen aday → metal, sayaç. |

Bant, gövde, sahne yerleşimi, sayaç kovası ve lejant DEĞİŞMEDİ: dikey gövde
yine yüzeyden (y=0) ölçülen derinliğe inen çubuktur.

## Görsel kanıt (gerçek kayıtlar)

1. Üretim uygulamasının ekranı — `cihaz-ble-20261212-045810-249.bin`
   (866 nokta, çerçeve 28,5 × 29,5 m): 8 tespit · **sahnede 1 dikey gövde** ·
   künye `4 metal · 1 dikey metal · 3 manyetik iz` · listede "dikey metal".
   - `reports/canli-bina/dikey-govde-sahne-3b.png` — 3B tuval; kırmızı çubuk
     yüzeyden aşağı iner, taban halkası ölçülen derinlikte.
   - `reports/canli-bina/dikey-govde-ekran.png` — tam ekran (liste + sahne).
   - `reports/canli-bina/dikey-govde-liste.png` — tespitler listesi.
2. Sahne dökümü + izometrik görüntü — `cihaz-ble-20261211-172509-150.bin`
   (3 dikey gövde, derinlik 5,4–8,4 m):
   - `reports/canli-bina/dikey-govde-sahne.json`
   - `reports/canli-bina/dikey-govde-sahne.svg`
   - `reports/canli-bina/dikey-govde-sahne.png` (SVG'nin Chrome ile alınmış
     görüntüsü; üç kırmızı çubuk yüzeyden aşağı iner)

Görüntüler açıldı ve kontrol edildi: çubuklar yüzey düzleminden başlar, alt
halka ölçülen derinlikte biter.

## Testler

- Yeni: `ui/hybrid/__tests__/verticalColumn.test.js` (9 test).
- Odaklı paket: 315 test geçti.
- Tam paket: **6 764 geçti · 94 atlandı · 0 hata** (`npm run test:js`).
- `npm run build`, `git diff --check`: temiz.

## Yayın

`npm run ship -- patch` → **0.4.869**, setup ÜRETİLMEDİ. İki kanal doğrulandı:
`D:\votex_Artemis` ve `modules/dft_packager/dist/UpdatePackage` — manifest
0.4.869, notlar CHANGELOG'la birebir, ikili `62e9d8a2efb0b8e8…`, ekran
"Güncel (0.4.869)" ve "Güncelleme hazır · 0.4.868 → 0.4.869".

## Sınırlar

- Komşuluk 2B plan mesafesidir; gövdenin fiziksel dikeyliğini KANITLAMAZ,
  "dizi hâlinde ölçüldü" der. Katman (y) verisi yok.
- Tek başına duran gerçek kolon kapıdan geçmez (yanlış negatif). Bilinçli
  tercih: yalnız komşulukla ayrışan bir sınıfı tek başına iddia etmemek.
- Gerçek adayların %31'i korunuyor; kayıp %69. Duyarlılık düşük, kesinlik
  yüksek (kontrol 0/48).
- Ölçüm 40 kayıtla sınırlı; karıştırılmış kontrol değerleri korur, yalnız yeri
  bozar — gerçek saha gürültüsü aynı biçimde dağılmayabilir.
- CANLI yolun çerçevesi `planRecording`ten farklıdır; aynı kayıt iki yolda
  farklı hücre/tespit verebilir. Ekran kanıtı CANLI yolundan, ölçümler düğüm
  zincirinden alındı.
