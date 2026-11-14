# Canlı 3B — "sürekli farklı yapılar" mekanizması (ölçüldü 2026-11-09)

Operatör: *"Sürekli yapı bulma durumu var; belli doygunluğa ulaşınca yeniden
tarama başlıyor, sürekli farklı yapılar var."* Bu bir izlenim değil, ölçülebilir
bir mekanizma: tespitler turdan tura **yeniden ızgaralama** yüzünden kayıyor ve
defter eskisini koruduğu için liste iki katına çıkıp sonra geri çekiliyor.

## Ölçüm

```
VOTEX_LIVE_CHURN_AUDIT=1 npx vitest run scripts/liveAnalysisChurnProbe.test.js
(VOTEX_CHURN_TURNS=30 · VOTEX_CHURN_LIMIT=3)
```

Sonda gerçek kaydı **büyüyen canlı akış** gibi besler ve her turda üretim
zincirini koşar: `stepGridPoints` (|B|) → `liveFrameFromBounds` → canlı yüzey
kuralı (`drawSurface`) → `buildDataGrid` → `analyzeLiveCells` (+ defter).

3 kayıt · 30 tur · 2 mod (`karekok` = operatör metrajı yok, `metraj` = sabit
11 × 6,3 m):

| kayıt | mod | pencere büyüdü | gridRes değişti | ızgara biçimi değişti | tespit aralığı | eklenen | geri çekilen | kayma p90 | hücreden büyük kayma |
|---|---|---|---|---|---|---|---|---|---|
| `…161614-336` | karekok | **30/30** | 29 (14–79) | 29/30 | 1–44 | 161 | 130 | **1,85 m** | 59/396 |
| `…161614-336` | metraj | 23/30 | 17 (18–96) | 29/30 | 1–9 | 32 | 28 | 0 m | 0/60 |
| `…160906-037` | karekok | **30/30** | 29 (12–62) | 29/30 | 0–15 | 82 | 72 | 0 m | 11/174 |
| `…160906-037` | metraj | 24/30 | 22 (15–84) | 29/30 | 0–3 | 20 | 17 | 0 m | 0/37 |
| `…155225-404` | karekok | **30/30** | 25 (12–41) | 29/30 | 2–22 | 86 | 69 | **2,11 m** | 74/289 |
| `…155225-404` | metraj | 28/30 | 24 (12–55) | 28/30 | 1–50 | 178 | 139 | 0,19 m | 27/716 |

30 turda 30–178 tespit **ekleniyor**, 17–139 tespit **geri çekiliyor**: liste
kendini yeniden kuruyor. Ham tur tablosu: `canli-tur-kaymasi.md` (sonda üretir).

## Zincirin halkaları (her biri kodda tek yerde)

1. **Otomatik analiz varsayılan AÇIK** — `#live-auto-analyze` işaretsizse
   `autoAnalyzeEnabled()` true; `maybeAutoAnalyze` (`livePanel`) her turda
   `shouldAutoAnalyze`e sorar: hücre sayısı değiştiyse ve son analizden 700 ms
   geçtiyse **yeniden analiz koşar**. Yani "sürekli yapı bulma" tasarlanmış
   döngüdür, arıza değildir; arıza bu döngünün her turda **başka bir ızgaraya**
   bakmasıdır.
2. **Canlı pencere her turda büyür** — `liveFeed` → `liveFrameFromBounds`: pencere
   ölçülen nokta sınırlarına + 1 cm paya tam oturur. Ölçümde 30/30 turda büyüdü
   (`karekok`).
3. **Pencere büyüyünce ızgara çözünürlüğü yeniden çözülür** —
   `liveSurface.drawSurface`: `windowChanged` ise `surface.gridRes = 0` ve
   `suggestDataGridRes` yeniden koşar (çözünürlük 30 turda 17–29 kez değişti,
   12 → 96'ya kadar). Hücre boyu değişince **aynı fiziksel yer başka hücreye**
   düşer: değerler yeniden kovalanır, tespit kutuları kayar.
4. **Sıra ızgarasının biçimi de her turda değişir** — metraj yoksa sütun sayısı
   `round(sqrt(n))`den gelir, satır sayısı n büyüdükçe artar; hücre numarası
   `legacyGridTemplate.displayStepIndexForCell`ten (sabit başlangıç + serpantin)
   geldiği için biçim değişince **tüm hücreler yeniden numaralanır**. Ölçüm:
   biçim 28–29/30 turda değişti. Metraj modunda bile satır sayısı büyüdüğü için
   biçim değişiyor; karekok modunda ayrıca sütun sayısı da değişiyor (kayma p90
   2,11 m'ye çıkıyor).
5. **Defter eskiyi korur** — `updateDetectionLedger` kaybolan tespiti hemen
   silmez: alan yeniden taranmışsa 3 tur sonra (`LEDGER_RETRACT_PASSES`) geri
   çeker. Izgara kaydığı için "aynı cisim" eşleşmesi (kutu örtüşmesi) tutmaz →
   eskisi **bayat** olarak listede kalır, yenisi **yeni** diye eklenir; liste
   "sürekli değişen yapılar" gibi görünür, sonra geri çekmeler gelir.

"Doygunluk" hissi 3. ve 4. maddelerin birleşimi: çözünürlük tavanı
(`DATA_GRID_MAX_RES` = 96) dolana kadar her pencere büyümesi ızgarayı yeniden
kurar; tavan dolduğunda ızgara çözünürlüğü sabitlenir ama sıra ızgarasının
satır sayısı büyümeye devam eder.

## Sınırlar (hüküm değil)

- Bu bir **simülasyon**: kayıt büyüyen liste gibi beslenir; gerçek 700 ms'lik tur
  ritmi, BLE zamanlaması ve operatörün duruşları yok.
- Sıra ızgarasında hücre = **tarama sırası**; `kayma (m)` ızgara noktalarının
  metre uzayındaki merkez farkıdır, "cisim 2 m kaydı" iddiası değildir.
- Tespitler nesne kanıtı değildir; sinyal sürekliliği kontrolü ayrı sondada
  (`adim-izgara-sinyali.md`).

## Uygulanan düzeltme (0.4.516): canlı kafes

`ui/live/liveGridPlan.js` — **hücre boyu metre cinsinden sabit, taban kafese çakılı**:

- hücre boyu İLK ölçülen sıklıktan alınır ve dondurulur (sıklık tahmini her turda
  yeniden ölçülünce `res` 3 kata kadar sıçrıyordu),
- taban (origin) ilk turda verinin alt sınırına çakılır; veri altına inerse TAM
  hücre kaydırılır (kafes fazı korunur, mevcut sınırlar kaymaz),
- çizilen pencere canlı penceredir (sıkı); kural YALNIZ `source === "measured"`
  yolunda koşar — oynatma kaydın planını, veri yokken operatör çerçevesi eski
  (ortalanan) davranışı korur.

### Önce / sonra (aynı sonda, 3 kayıt × 30 tur)

| kayıt | mod | gridRes değişimi | eklenen / geri çekilen | kayma p90 |
|---|---|---|---|---|
| `…161614-336` | metraj | 17 → **1** | 32/28 → 32/22 | 0 → 0,11 m |
| `…160906-037` | metraj | 22 → **12** | 20/17 → 17/16 | 0 → 0 m |
| `…155225-404` | metraj | 24 → **0** | **178/139 → 17/16** | 0,19 → 1,11 m |
| `…161614-336` | karekok | 29 → 29 | 161/130 → 166/135 | 1,85 → 1,63 m |
| `…155225-404` | karekok | 25 → 25 | 86/69 → 89/70 | 2,11 → 2,47 m |

**Kalan kayma metraj YOKKEN sürüyordu**: orada kaynak ızgara değil, sıra
ızgarasının kendisiydi — sütun sayısı `round(sqrt(n))`ten geliyordu, biçim 29/30
turda değişiyor ve `legacyGridTemplate` numarayı yeniden dağıtıyordu (mekanizma
maddesi 4).

### Sıra ızgarası dondurma (0.4.517 — ölçüldü ve uygulandı)

Kural tek yerde (`ui/live/stepGrid.js` → `resolveStepGridShape`): karekök yolunda
**sütun sayısı ilk turdan dondurulur**, yeni adımlar satır olarak eklenir; operatör
sütunu/metrajı dondurmayı ezer. Akış sıfırlanınca dondurma da sıfırlanır
(`deviceLink._meterPoints.shape`).

Aday süpürmesi (`scripts/liveStepGridShapeProbe.mjs`, 3 kayıt × 30 tur,
`karekok` modu; rapor `sira-izgarasi.md`):

| kayıt | aday | yeniden dağıtım | eklenen / geri çekilen | kayma p90 | hücreden büyük |
|---|---|---|---|---|---|
| `…161614-336` | dondurma yok | 29/30 tur | 166 / 135 | 1,63 m | 56/402 |
| `…161614-336` | **sütun (seçilen)** | **0** | **41 / 35** | **0 m** | **0/79** |
| `…161614-336` | geçiş uzunluğu | 0 | 39 / 36 | 0 m | 0/76 |
| `…160906-037` | dondurma yok | 29/30 | 84 / 72 | 0 m | 9/174 |
| `…160906-037` | **sütun (seçilen)** | **0** | **24 / 23** | **0 m** | **0/46** |
| `…160906-037` | geçiş uzunluğu | 0 | 8 / 8 | 0 m | 0/16 |
| `…155225-404` | dondurma yok | 29/30 | 89 / 70 | 2,47 m | 82/297 |
| `…155225-404` | **sütun (seçilen)** | **0** | **113 / 97** | 3,13 m | **53/307** |
| `…155225-404` | geçiş uzunluğu | 0 | 231 / 213 | 3,06 m | 115/579 |

**Sütun dondurma seçildi**: iki kayıtta liste churn'ünü yarıya indiriyor
(166→41, 84→24), hücreden büyük kaymayı 56→0 ve 9→0 yapıyor, üçüncü kayıtta da
oranı düşürüyor (82/297→53/307) ama eklenen sayısı artıyor (89→113). Geçiş
uzunluğunu dondurma iki kayıtta daha iyi (39 ve 8) olmasına rağmen üçüncü kayıtta
231/213'e çıktığı için **seçilmedi** — kayıt başına kazanan değişiyor, veri tek bir
kazananı ayırmıyor.

**Metraj çerçeveli yol DEĞİŞMEDİ** (biçim oradan gelir): aynı sonda 17/16 · p90
0,11 m (336), 17/16 · 0 m (037), 17/16 · 1,11 m (404).

**Sınır**: simülasyon (canlı tur ritmi/BLE yok); hücre = tarama SIRASI, metre
iddiası yok; üçüncü kayıttaki artış bu kuralın bedeli olarak yazıldı.

## Diğer adaylar (ölçüldü, uygulanmadı — karar operatörde)

1. **Izgarayı sabitle**: canlı yolda `gridRes` yalnız ilk dolan yüzeyde çözülsün
   (pencere büyümesi çözünürlüğü değiştirmesin) ve hücre boyu metre cinsinden
   sabit kalsın; pencere büyüyünce ızgara **aynı hücre boyuyla** genişlesin.
   Beklenen: 3. maddedeki yeniden kovalama kaybolur, tespitler yerinde kalır.
   Risk: pencere çok büyürse hücre sayısı artar (tavan 96² zaten var).
2. ~~**Sıra ızgarasını dondur**~~ — **0.4.517'de ölçüldü ve uygulandı** (yukarıdaki
   bölüm): sütun sayısı ilk turdan sabit; `karekok` yeniden dağıtımı 29/30 → 0.
3. ~~**Analiz ritmini düşür**~~ — **0.4.518'de ölçüldü ve uygulandı**: aralık
   700 ms → **2 500 ms** (`AUTO_ANALYZE_MIN_INTERVAL_MS`). Aynı sonda
   (`scripts/liveAutoAnalyzeCadenceProbe`, rapor `analiz-ritmi.md`, 3 kayıt ×
   30 s × 250 ms tur): **700 ms → 30 s'de 39–40 analiz (≈80/dk), liste 37–39 kez
   değişti (≈74–79/dk); 2 500 ms → 12 analiz (≈24/dk), liste 10–11 kez
   (≈20–23/dk)**; 2 000 ms 30/dk, 3 000 ms 20/dk verdi. Kapı gerekçesi
   `throttled` 78 → 105–108. Operatör 🔎 ile anında tazeleyebilir.

Her seçenek ayrı ölçüm ister (aynı sonda ile önce/sonra). Eşik/hassasiyet
değişikliği bu bulgunun konusu DEĞİLDİR.
