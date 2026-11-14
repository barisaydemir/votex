# Hedef odaklı tarama — öneri (kod değişikliği YOK)

Bu belge bir **öneridir**; ölçüm yapılmadan hiçbir eşik/kural yazılmadı ve hiçbir
modül değiştirilmedi. Aşağıdaki "var" satırları bugünkü kodun okunmasıyla,
"sınır" satırları bu makinede ÖLÇÜLMÜŞ kayıtlarla yazıldı.

## 1. Bugün ne var, ne yok (ölçülmüş taban)

| Konu | Bugün | Kanıt |
|---|---|---|
| Cihaz çerçevesi | 14 bayt: `adim, zaman, K1, K2, A1, A2` — **konum/derinlik/yön alanı yok** | `ui/device/btStream.js`, `fieldRoles.js` |
| Konum kapısı | `#2/#3` çifti konum değil, yerçekimi bileşeni (|çift| ≈ 1G, CV %1,5–7) | `ui/device/positionSource.js`; 4 kayıtta `measured` **0/66**, en iyi yürüyüş ilerlemesi 0,013 |
| Canlı harita | Konum reddedilince **sıra ızgarası** (`stepGrid`): hücre = tarama adımı, metre değil | `ui/live/stepGrid.js` künyesi bunu yazar |
| Pusula/baş | Manyetik DC/SD oranı 10 kayıtta **0,029–0,14** (eşik 3) → yaw ÖLÇÜLEMİYOR | `ui/live/heading.js` |
| Geçiş (pass) tespiti | Var ama **ölçülmüş konum** ister (`detectScanPasses`) → canlıda kullanılamaz | `ui/viewer/legacyScanPasses.js` |
| Hedef seçimi/kamera | `radarFocusTarget` (en güçlü ölçülmüş genlik) + mini hedef kamerası | `ui/live/liveRadarFocus.js`, `liveMiniView.js` |
| Tespit kimliği | Ayak izi kesişmesi; kayma ölçüldü: kimlik kaybının medyanı **4,06 hücre ≈ 3,96 m**, yalnız %16'sı ≤1 hücre | `reports/canli-sinyal/defter-eslestirme.md` |
| Örüntü | `cellPattern` korelasyonu ayrımı **yalnız 1 kayıtta** pozitif (336: −14, 037: +5, 404: +40) | `reports/canli-sinyal/kurtarilan-ciftler.md` |
| Cihaza komut | Yok — yalnız tablet→masaüstü `record.start/stop` | `ui/live/relayCommand.js` |

**Sonuç:** "tek yönlü tarama" bir yazılım tercihi değil, **ölçümün sonucudur**:
konum ve yaw olmadığı için yazılım hangi yöne yüründüğünü bilemez; harita sıra
ızgarasına, yön ise operatörün fiilen yürüdüğü yola bağlıdır. Bu yüzden "iki
yönlü tarama" ancak **beyan + etiketleme** ile kurulabilir; uydurma yön yazmak
`positionSource`un reddettiği şeyi geri getirmek olur.

## 2. Önerilen yol (bağımlılık sırasına göre)

### P0 — Ölçüm: dönüş (turnaround) akışta görünüyor mu? (önce bu)

Sonda `scripts/scanPassSignalProbe.mjs` (+ opt-in test). 4–10 gerçek kayıtta
üretim zincirini koşar, **üç ayrı sinyalde** geçiş sınırı arar:

1. **Adım sırası boşluğu** — `adim` artışında duraklama (satır arası bekleme),
2. **|B| çukuru** — dönüşte prob yön değiştirirken genlik düşüşü,
3. **Eğim değişimi** — ivmeölçer üçlüsünden pitch/roll sıçraması (yaw yok, ama
   eğim var: `heading.js` bunu zaten hesaplıyor).

Çıktı: aday geçiş sınırları, sınır başına üç sinyalin anlaşıp anlaşmadığı,
bölütlemenin **kararlılığı** (pencere kaydırınca sınır aynı yerde mi?).

**Öldürme ölçütü:** üç sinyal aynı sınırı işaret etmiyorsa otomatik bölütleme
YAZILMAZ → P1'in "beyan" yolu tek yol olarak kalır. Bu sonuç da rapora yazılır
("ölçülemedi" ≠ "yok").

#### P0 sonucu (ÖLÇÜLDÜ — 10 Kasım 2026, 6 gerçek kayıt, `ble:PROTON`)

Sonda `scripts/scanPassSignalProbe.mjs`; ham veri `reports/tarama/p0-donus-olcumu.md`.

| sinyal | ölçüldü | sınır | sınır bulan kayıt | kararlılık (ilk %80 → tam) |
|---|---|---|---|---|
| sayaç boşluğu | **0/6** (sayaç sütunu yok) | 0 | 0 | — |
| \|B\| çukuru | 6/6 | 39 | 2/6 | %32 |
| eğim sıçraması (`#2/#3`) | 6/6 | 8 | 2/6 | %33 |

Sinyal çifti anlaşması (`magDip|tiltJump`): A payı **%5**, B payı **%31**, en az bir
eşleşen kayıt **2/6**. Yani iki sinyal aynı satırı işaret etmiyor ve aynı sinyalin
kendi sınırları dilimden dilime üçte bir oranında tekrarlıyor.

**Karar:** otomatik geçiş bölütlemesi YAZILMAZ (kanıt yok). P1 **operatör beyanı**
yoluyla kurulur — "geçiş bitti" düğmesi + künyede "yön: operatör beyanı". Sayaç
sütunu bu akışta hiç yok (6/6 kayıtta 0), yani `stepGap` bir daha denenmez;
ileride sayaç taşıyan bir cihaz/akış gelirse sonda aynı üç sinyalle yeniden koşar.

### P1 — Taranan plan + geçiş etiketi (tek yazma yolu)

Yeni saf modül `ui/live/scanPlan.js`:

- Plan = `{ passes: [{ id, dir: "+x"|"-x"|"+y"|"-y", depthLevel }], spacingSteps }`
  — yön **operatör beyanıdır**, ölçüm değil; künye bunu yazar
  ("yön: operatör beyanı").
- Ölçüm satırları `pass` / `dir` / `depthLevel` alanlarını **tek yerden** alır
  (`deviceLink.deviceMeterPoints` çıktısına etiket eklenir; ikinci etiket deposu
  yazma).
- Harita: sıra ızgarası satır başına `reversed` bayrağı taşır; ters geçiş satırı
  ayrı işaretle çizilir. Hücre hâlâ **adım**, metre iddiası yok.
- Panel: "Geçiş 3/8 · yön −x · seviye 2" satırı + tek düğme ("geçiş bitti") —
  otomatik bölütleme P0'da kanıtlanırsa düğme yerine otomatik sınır, aksi hâlde
  düğme.

Bunun değeri: çift yönlü ölçümün **eşleştirme anahtarı** doğar (aynı satır, iki
geçiş). Bugünkü defter yalnız ayak izi kesişmesine bakıyor ve kayma yüzünden
kimlik kaybediyor; geçiş etiketi ile "aynı satırın gidiş/dönüş ölçümü" ayrı
tutulabilir.

### P1/P3 DURUM (0.4.542, uygulandı)

`ui/live/scanPlan.js` + panel yuvası `#live-scan-pass`: geçiş kapanışta **ölçülen
nokta sayısıyla** aralık olarak yazılır, yön ve seviye **operatör beyanıdır**
(her metinde "beyan" yazar). Boş geçiş yazılmaz; tanınmayan yön/liste dışı seviye
`null`a düşer. P3 için yeni kesit motoru YOK: seviye beyanı + `passDepthText`in
"operatör seviyesi" ↔ "tespit derinliği (ölçülmüş)" ayrımı eklendi.

### P2 — Hedef odaklı yeniden tarama (asıl istek)

Yeni saf modül `ui/live/targetFocus.js`:

- `focusWindow(detection, { marginM, frame })` → kutu + **rehber metni**
  ("hedefin üstünden +x, sonra −x, sonra +y, sonra −y; her geçişte 1 adım kay").
  Kutu ölçülmüş ayak izinden türer; konum yoksa kutu **hücre** cinsindendir ve
  künye bunu söyler.
- Yeniden tarama **aynı veride** iki şey yapar: (a) yalnız odak kutusundaki
  hücreleri analiz eder, (b) `buildDataGrid`e daha küçük `gridRes` verir —
  ikinci ızgara kuralı yazılmaz, aynı fonksiyon kullanılır.
- Karşılaştırma kartı: "önce N tespit / odakta M tespit · örtüşme X" —
  "aynı cisim" demez; kimlik iddiası `structureMerge`/defter kurallarında kalır.

**P2 DURUM (0.4.542):** `ui/live/targetFocus.js` eklendi; panel kutusu **yalnız
listeyi süzer** (analiz tüm sahnede koşar — ikinci kural yok). **ÖLÇÜLDÜ
(`scripts/focusWindowProbe.mjs`, 6 kayıt):** 4 kayıtta pencere kurulabildi,
kontrol **1/4** koşumda yenildi → özellik "ayrıntı" diye SUNULMAZ, süzgeç olarak
kalır (`reports/tarama/odak-penceresi.md`).

**P2 SÜPÜRME (0.4.543):** pay 0/1/2/3/4/6 × asgari 1/3/5/7 = 24 aday, aynı
6 kayıt. Taban (pay 2 · asgari 3) **1/4**; nominal en iyi **pay 6 · asgari 7
→ 3/4**, ama pencere **3,73×** büyük (medyan 39,5 → 147,5 hücre) ve komşu
adaylarda tekrar yok (komşu en iyi 1/4; asgari 5 sütunu her payda 0/4).
Kazanç ölçütü ölçümden ÖNCE yazıldı (üretimden çok koşum · pencere <2× ·
komşuda tekrar) ve aday tutmadı → **üretim ayarı korundu**
(`reports/tarama/odak-penceresi-supurme.md`).

**Kabul ölçütü (yazılı):** odak penceresinde ince ızgara, **karıştırılmış
değer kontrolünü** çoğunlukla yenmeli (bugüne kadarki tek geçerli kanıt ölçütü:
gerçek ≤ kontrol ise tespit kanıt değildir). Yenmiyorsa özellik "detay" diye
sunulmaz, yalnız "yakınlaştırılmış görünüm" olur.

### P3 — Dik (kesit) tarama + derinlik seviyesi

- Cihazda derinlik kanalı yok; tespitlerdeki derinlik `depthKnown` kapısına
  bağlı (analiz katmanından). Bu yüzden "derinlik değiştirerek tarama" = **aynı
  alanı farklı seviyelerde tekrar taramak**; seviye operatör beyanıdır
  (`depthLevel`), ölçülmüş derinlik değildir.
- Kesit görünümü mevcut veri yolundan üretilir (`analyzeDepthSlices` + dik
  katman); ikinci bir kesit motoru yazılmaz.
- Künye ayrımı zorunlu: "operatör seviyesi 2" ile "tespit derinliği 2,4 m
  (ölçülmüş)" aynı satırda karıştırılmaz.

### P4 — Saha örüntüsü (en sona) — ÖLÇÜLDÜ, ETİKET YOK

`scripts/patternRepeatProbe.mjs` (3 kayıt × 3 artımlı tur, üretim
`followPatternConsistency`): 133 tespite karşı **1 ölçülebilir desen çifti** →
örüntü tekrarı bu kayıtlarda ölçülemedi, sınıf/şekil etiketi yazılmadı
(`reports/tarama/oruntu-tekrar.md`).

- Örüntü ancak **tekrarlanabilirlik** ölçüldükten sonra anlam taşır: aynı hedef
  kutusunda geçişler arası `cellPattern` korelasyonu. Bugünkü ölçüm tek kayıtta
  pozitif (404); 336/037'de taban ayrımı ters.
- Bu yüzden P4, P2'nin topladığı geçiş etiketli veriyle **önce ölçüm** yapar:
  3+ kayıtta pozitif taban ayrımı yoksa örüntü sınıfı/etiketı yazılmaz, kart
  yalnız ham desen + "tekrar ölçülemedi" der.

## 3. Neden bu sıra

1. P0 olmadan P1 otomatik olamaz (yön ölçülemiyor).
2. P1 olmadan P2'nin "yeniden tarama" karşılaştırması hangi ölçümün hangi geçişe
   ait olduğunu bilemez — defter bugün tam bu yüzden kimlik kaybediyor.
3. P2 olmadan P4'ün örneklemi yok (hedef kutusu + tekrar).
4. P3, P1'in seviye etiketine bağlı; bağımsız başlarsa ikinci bir derinlik
   sözlüğü doğar (AGENTS: tek kaynak).

## 4. Riskler / yapılmayacaklar

- **Yönü akıştan "ölçmek"**: yaw yok (DC/SD 0,03–0,14). Eğim sıçraması yön
  vermez, yalnız dönüş ânını işaretleyebilir.
- **İki geçişi ortalayıp "daha iyi tespit" demek**: seviyeleme zaten var
  (`levelOffsets`); ortalama, iki geçişin farklı seviyesini yok eder. Ölçüm
  yapılmadan "gürültü yarıya indi" iddiası kurulmaz.
- **Örüntüye şekil adı vermek** (tünel/oda): şablon eşleşmesi ölçülmeden etiket
  yazma yasağı.
- **Cihaza komut gönderme**: komut yolu yok; uygulama yalnız rehber verir.

## 5. Öneri (tek cümle)

İlk iş **P0 sondası**: dönüş akışta kararlı biçimde görünüyor mu? Görünüyorsa
P1 otomatik bölütleme ile kurulur, görünmüyorsa P1 "operatör beyanı" olarak
kurulur ve hedef odaklı yeniden tarama (P2) bu etiketin üstüne oturur. P3/P4
ancak P2'nin kabul ölçütü geçtikten sonra anlamlı.
