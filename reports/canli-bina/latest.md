# Canlı 3D birleştirme — betonarme binada tünel sorunu (uygulama + ölçüm)

Tarih: 2026-12-11 · Kapsam: `ui/live` canlı hat + `ui/hybrid` sınıflandırma.
Durum: **P0 kapandı.** Tünel kapısındaki tahmin eşikleri kaldırıldı; canlı yol
(tespit → liste → birleştirme) entegrasyon testiyle kilitlendi. Derinlik referansı
artık turun tüm derinlik dağılımından gelir: tek adaylı sığ şerit tünel çıkmaz.
P1 maddeleri kapandı: bina ayak izi (3B'de gözle doğrulandı) · görünür satır sınırı ve öncelik · `matchAnchor` canlıda açık. P2'de derinlik sorusu ölçüldü (3h): mevcut kayıtlarda mutlak kesim gerekmiyor, eşik değişmedi.
Sürüm: **0.4.864** — plan maddeleri kapandı ya da bloke; yeni üretim değişikliği yok (12 Aralık 2026).
0.4.863: 2 hücrelik duvar parçası tohum eşiğinde ölçüldü; eşik değişmedi.
0.4.862: çizim doğrulaması düzeltmesi; 0.4.859 iki kanal doğrulandı (11 Aralık 2026).
0.4.858: derinlik hücresi kayması girdi düzeltmesiyle azaltıldı (3i).
0.4.859: ölçüm tek tanıma hizalandı; taban çizgisi 1,72 m'nin p50 olduğu yazıldı.

## Hüküm (kısa)

1. Birleştirme **void · tunnel · chamber** tespitlerini birlikte birleştirir
   (metal kapsam dışı). Tünel+boşluk, oda+boşluk değen kutularda tek gövde olur.
2. Tünel sınıfı **karşılıklı iki duvar + derinlik** kanıtı ister. Duvarda sabit
   σ çarpanı yoktur: eşik her turda ÖLÇÜLÜR (arka plan + MAD gürültüsü).
   Derinlikte mutlak metre eşiği yoktur: referans, turun **tüm derinlik
   ızgarasının** medyanıdır (`surfaceDepthReference`) — aday listesinden değil,
   ölçülen yüzeyden gelir. Böylece turun **tek düşük adayı** kendi derinliğini
   referans yapıp tünel çıkamaz.
3. Birleşik gövde tünel biçimini yalnız **kapıdan geçmiş üyeden** miras alır;
   tek yüzeyli/sığ şeritlerin birleşimi uzun+ince çıksa bile tünel yazılmaz.
   Tek adaylı turda da referans yüzeyden okunur: sığ şerit tünel çıkmaz.
4. Gerçek 12 kayıtta tünel satırı **9 → 0** (aynı 97 tespit üzerinde eski kural
   yeniden kuruldu). Karıştırılmış kontrol de 0. Eski tespit kümesinde birleşik
   gövde **0 → 2**.

## 1. Ne değişti

| Dosya | Değişiklik |
|---|---|
| `ui/hybrid/tunnelWalls.js` | `opposingWalls` artık sabit `MIN_SIDE_Z` kullanmaz: arka plan = tüm hücrelerin medyanı, gürültü = medyan mutlak sapma (MAD); kapı **iki yan medyan > arka plan + gürültü**. Yeni `surfaceDepthReference(depthGrid)`: turun TÜM derinlik ızgarasının medyanı (geçersiz/sıfır derinlik sayılmaz). `tunnelDepthGate` sabit `MIN_DEPTH_CELLS` kullanmaz: `depthKnown` + bu referansa göre karşılaştırma. Rapor alanları: `background`, `noise`, `sideA/B` (yan medyan), `sideZA/B` (yalnız bilgi). |
| `ui/hybrid/structureTiers.js` | `referenceDepthM = surfaceDepthReference(depthResult.depthGrid)` — tur başına bir kez, aday kümesinden BAĞIMSIZ. Tünel kapısı bunu okur; `classifyCluster` tüneli yalnız `wallPair.ok && depthGate.ok` ile verir. |
| `ui/live/structureMerge.js` | Birleşik gövde tünel biçimi **yalnız** `type === "tunnel"` veya `evidence.tunnelWalls.ok` taşıyan üye varsa yazılır. Ayrıca `joinable` boşluk karşılaştırmasına float artığı düzeltmesi (tam 1 hücrelik boşluk `1.0000000000000009` çıkıp sınırda reddediliyordu). |
| `ui/live/__tests__/liveMergeIntegration.test.js` | `buildStructureDetections` → `objectRows` → `mergeVoids` üretim zinciri: tunnel+void, chamber+void, tek yüzeyli şerit, sığ şerit, **tek adaylı sığ şerit** (5 test). |
| `ui/hybrid/__tests__/tunnelWalls.test.js` | Kapı testleri yeni eşik kaynağına göre yazıldı (MAD, derinlik dağılımı medyanı, tek aday kendi referansını üretmez) — 14 test. Yeni test eşiğin VERİDEN geldiğini kanıtlar: arka planın üstünde ama arka plan+gürültünün altındaki duvar elenir. |
| `ui/hybrid/__tests__/structureTiers.test.js` | İki duvarlı ama sığ TEK aday: duvar çifti geçer, derinlik kapısı eler → `void` (yeni test). |
| `ui/live/__tests__/structureMerge.test.js` | Tünel biçimi testi kanıtlı üyeye bağlandı; kanıtsız uzun birleşimin tünel DEMEDİĞİ ayrı test. |
| `scripts/buildingTunnelGateProbe.mjs` (+ `.test.js`, opt-in) | Ölçüm yeni kapıyla; raporda ölçülen/ölçülmeyen eşik tablosu. |
| `ui/live/structureMerge.js` · `ui/hybrid/objectShape.js` · `ui/live/metalInVoid.js` · `ui/live/liveAnalysis.js` · `ui/live/livePanel.js` · `index.html` | **Bina ayak izi modu** (P1): `mergeVoids({building:true})` tüm düşük yapıları tek `BİNA` gövdesinde toplar, üyeleri listeler; sınıf `MERGE_CLASSES.building` **varsayılan kapalı**, düğme `#live-merge-building`. `SHAPE_BANDS`e bina bandı eklenmedi. |
| `scripts/buildingFootprintPanelProbe.mjs` | **3B sahne gözle kontrolü**: gerçek panel (Vite + Chromium) ölçüm köprüsüyle beslenir, 🏠 Bina düğmesine gerçek tıklama yapılır; liste + `__votexSurfaceDiag()` + canlı sahne grafiği okunur, üstten bakış ekran görüntüsü alınır. |

### Birleştirme kuralı (değişmezler)

- Aynı kutup (düşük alan) · kutu boşluğu ≤ 1 hücre · derinlik farkı ≤ 0,5 m.
- Metal hiç girmez (kanıtı genlik). Ölçü bandı şart değil.
- Hücre adımı okunamazsa birleştirme yapılmaz.
- Tünel biçimi gövdeye ancak üyeden kanıtla geçer (yukarıdaki değişiklik).

## 2. Eşikler: ölçülen / ölçülmeyen

| Eşik | Kaynak | Durum |
|---|---|---|
| Duvar: iki yan medyan > arka plan + MAD | Her turda hücrelerden: medyan (arka plan) + medyan mutlak sapma (gürültü) | **ÖLÇÜLDÜ** — sabit çarpan yok. Gerçek 12 kayıtta gürültü p50 **24 nT**, maks **51 nT** |
| Duvar: iki yanın BİRLİKTE geçmesi (pozitif/negatif ayrımı) | Eski tünel adaylarında iki yanı birlikte geçen sayı | **ÖLÇÜLMEDİ** — pozitif sınıf (gerçek tünel) yok: **0/9**. Kapı bu yüzden muhafazakâr: iki yan da gürültü üstünde olmadan tünel denmez |
| Derinlik: aday ≥ tur derinlik dağılımı medyanı | Turun TÜM derinlik ızgarasının medyanı (`surfaceDepthReference`) | **ÖLÇÜLDÜ (göreli, model derinliği)** — mutlak metre sınırı yok; aday kendi referansını üretmez. Gerçek kayıtta referans p50 **14 m** |
| Derinlik: sığ/sayısal kesim | Sığ aday ile derin aday ayrımı | **ÖLÇÜLMEDİ** — veride ayrışan sayısal sınır yok; "sığ" yalnız tur derinlik dağılımına göre tanımlı |
| Birleştirme boşluğu | 1 hücre | Önceki ölçüm (2026-11-09 süpürmesi), değişmedi |
| Derinlik toleransı | 0,5 m | Önceki ölçüm, değişmedi |

Eski tünel adaylarının yan duvar yüksekliği (arka plana göre, yalnız bilgi):
p50 **−0,14σ** · p90 **1,34σ** · maks **1,34σ** · iki yanı birlikte gürültü
üstünde **0/9**. Bu veri setinde duvar çifti kanıtı yoktur; sayısal bir σ
çarpanı veriyle sabitlenemez. Bu yüzden üretimde σ çarpanı YOKTUR.

## 3. Canlı yol entegrasyonu (yeni test)

`ui/live/__tests__/liveMergeIntegration.test.js` — üretim fonksiyonları,
ikinci bir kural yazılmadan:

| Vaka | Beklenen | Sonuç |
|---|---|---|
| tunnel + void (değen kutular) | 1 gövde, 2 üye; liste 1 gövde satırı + 2 girintili üye | geçti |
| chamber + void | 1 gövde, 2 üye | geçti |
| tek yüzeyli şerit | tünel yok, gövde yok, tek satır | geçti |
| sığ şerit (tur derinlik dağılımı altı) | tünel yok, gövde bölünmez (tek gövde), gövde biçimi tünel değil | geçti |

Bu test yazılırken bir üretim hatası bulundu ve düzeltildi: tam 1 hücrelik kutu
boşluğu float artığıyla `1.0000000000000009` çıkıyor ve `gap > gapLimitM`
karşılaştırması birleşmeyi reddediyordu. Düzeltme eşiği değiştirmez (epsilon
1e-9, yuvarlama artığı).

### Tek adaylı sığ şerit (bu turun düzeltmesi)

Derinlik referansı eskiden **aday listesinden** okunuyordu (düşük tespitlerin
derinlik medyanı). Turun tek düşük adayı varsa referans kendi derinliği
oluyordu, yani `aday ≥ referans` her zaman doğruydu: iki duvarı olan sığ bir
şerit tünel çıkıyordu.

Düzeltme: referans artık turun **tüm derinlik ızgarasının** medyanı
(`surfaceDepthReference`, `ui/hybrid/tunnelWalls.js`). Kaynak aday kümesi
değil, ölçülen yüzeydir; tek aday kendi referansını üretemez. Eşik yine sabit
metre değil: her turda veriden okunur. Derinlik `depthAnalysis` modelinin
tahminidir (cihaz z göndermiyor) — raporda "model derinliği" denir.

Kilitli vakalar:

| Vaka | Girdi | Beklenen | Sonuç |
|---|---|---|---|
| Tek adaylı sığ şerit (canlı zincir) | Tek düşük aday 0,3 m · yüzey 2,0 m · iki duvar | tünel yok, gövde yok, tek satır | geçti |
| İki duvarlı sığ tek aday (`structureTiers`) | duvar çifti geçer, derinlik 0,3 < referans 2,0 | `void` + `sığ şerit` gerekçesi | geçti |
| `surfaceDepthReference` | boş/0/NaN derinlik | `null`; medyan yalnız geçerli değerlerden | geçti |

## 3b. Bina ayak izi modu (P1 — kapandı)

Operatör düğmesi `#live-merge-building` (🏠 Bina, **varsayılan KAPALI**). Açıkken
turun **tüm düşük yapıları** (void · tunnel · chamber) komşuluk, ölçü bandı ve
derinlik şartı **aranmadan** tek **BİNA** gövdesinde toplanır; gövdeler tek tek
kalmaz, iç duvarlarla ayrılan parçalar gövdenin **üyeleri** olarak girintili
listelenir. 3B'de dış gövde tek nesne olarak **ölçülen birleşim ayak izinde**
çizilir (uydurma ölçü yok).

- **Kapsam**: metal üye DEĞİLDİR (kanıtı genlik, biçim değil) — bina gövdesine
  girmez, ayrı satır kalır. İçinde ölçülen metal "BİNA İÇİ METAL" etiketi alır.
- **Bant yok**: `SHAPE_BANDS` içine bina satırı **yazılmadı**; bina bir ölçü
  bandı değil, operatör beyanıdır. `SHAPE_LABELS.building = "bina"` yalnız
  etiket sözcüğüdür.
- **Tek düşük yapı** bina gövdesi doğurmaz (kopya satır yok) — sebep yazılır.
- Mod kapanınca eski davranış aynen: komşuluk/derinlik kuralı (`mergeVoids`).

Kilitli testler: `structureMerge` 3 (uzak üç yapı tek gövde + üye + ölçü;
metal dışı; tek yapı gövde doğurmaz), `liveAnalysis` 1 (üretim zinciri:
varsayılan 0 gövde → bina modu 1 gövde · bina · üyeler girintili; kapatınca
0), `structureMergeWiring` 1 (3B sahnede TEK bina nesnesi; üyeler ayrı gövde
çizilmez), `metalInVoid`/`uiMemory`/`livePanel` (sınıf eşlemesi, varsayılan
kapalı, düğme + tercih).

### 3b-1. 3B sahne gözle kontrolü (11 Aralık 2026)

Gerçek panel Chromium'da (Vite dev) ölçüm köprüsüyle beslendi; "Analiz Et" ve
🏠 Bina düğmesi GERÇEK tıklamayla koştu. Sentetik tarama: 12 × 12 m, 0,5 m
adım, üç ayrı 1,5 × 1,1 m düşük yama (aralarında > 3 m boşluk).

| Ölçüm | Bina KAPALI | Bina AÇIK |
|---|---|---|
| Liste | 3 satır (3 boşluk) | 4 satır: `1 · BİNA` + `1.1 · 1.2 · 1.3` üye |
| Birleşik gövde (`bodies`) | 0 | 1 |
| Gövde satırı | — | `BİNA · 6,8 × 5,8 m · 0,5 m derinlik · 3 tespit · bina` |
| Sahne grafiği | 3 üye düğümü | 3 üye + **1** birleşik gövde düğümü (`label: BİNA`) |
| Gövde geometrisi | — | 6,70 × 5,74 × 0,43 m (bilinmeyen biçim çizim payı her yandan 0,05 m) |
| Gövde görünürlüğü | — | görünür · 1 camgöbeği kenar · opaklık 0,40 |

**Gözle görülen**: bina kapalıyken üstten bakışta üç ayrı mavi kutu var;
bina açıkken aynı üç kutu TEK büyük yarı saydam yuvarlatılmış plakanın
(gövde) içinde duruyor. Liste gövdeyi üstte, üyeleri `1.1 · 1.2 · 1.3`
girintili yazıyor. Ekran: `reports/canli-bina/bina-ayak-izi.png` (açık) ·
`bina-once-kapali.png` (kapalı) · `bina-ayak-izi-sayfa.png` (liste + sahne).
Ham ölçüm: `reports/canli-bina/bina-ayak-izi-olcumu.md` (15/15 kontrol).

**SINIR**: girdi sentetik taramadır (donanım yok); çizim headless Chromium'un
yazılım çizimidir (SwiftShader), gerçek GPU değil. Gövde "bilinmeyen" biçimle
çizildiği için yüzey kusuru payı her yandan 0,05 m içeri çeker — ölçü uydurulmaz,
çizim payıdır. Paketlenmiş uygulamada (yayın ikilisi) bu tur koşulmadı.

### 3c. Görünür satır sınırı ve öncelik (P1 — kapandı)

Canlı liste en çok **40 satır** gösterir (`LIVE_VISIBLE_ROW_LIMIT`,
`ui/live/liveAnalysis.js`). Sınır yalnız GÖSTERİMİ kırpar: analiz, 3B gövdeler
ve tür sayımı tüm tespitleri taşır. Sıra TEK yerde (`objectRows`,
`priority: true`):

1. **onaylı** — operatörün "doğrulandı" işaretlediği satır (`panel.labels`,
   ikinci etiket deposu yok),
2. **ayak izi** — ölçülen alan büyükten küçüğe (ölçü yoksa sona),
3. **tazelik** — bu turda yeniden bulunan satır bayattan önce.

Eşitlikte güç kademesi/güven sırası korunur. Gizlenen satır SESSİZ kalmaz:
liste alt satırı "N satır · M tespit · K satır gizli · öncelik: onaylı → ayak
izi → tazelik (N satırın K'i)" yazar (`liveRowLimitText`). Sıra yeni analizde,
sıra tercihinde ve saha etiketi yazımında yeniden kurulur (`rebuildLiveRows`).

Kilitli testler: `objectSummary` (onaylı → ayak izi → tazelik · aynı ayak izinde
taze önce · varsayılan HİBRİT sırası değişmedi · `limit` + `hidden`),
`liveAnalysis` (sabit 40 · gizlenen yoksa boş metin · bozuk sayı gizli satır
uydurmaz), `liveRowLimitWiring` (panel çağrısı: `priority` + `limit` +
`confirmedIndices`; dört çağrı yeri; alt satır metni).

**GİZLİ SATIRLARA ERİŞİM (11 Aralık 2026)**: Tespitler kartında listenin
altına `#live-row-limit-bar` çubuğu ve `#btn-live-show-all` düğmesi eklendi.
Toplam satır 40'ı geçince çubuk görünür ve düğme "Tümünü göster (N gizli)"
yazar; basınca sınır kalkar (`liveRowLimitFor(true)` → `null`), gizlenen
satırlar DOM'a girer ve **seçilebilir**. Düğme "İlk 40 satırı göster"e döner;
basınca liste yeniden 40 satıra iner. Metin TEK kaynaktan
(`liveAnalysis.liveRowLimitToggleText`); analiz yeniden KOŞMAZ, sınır yalnız
gösterimi değiştirir. Seçim yolu aynıdır (`activateRowAt`), ikinci seçim
deposu yoktur. Oturum kapanınca "tümünü göster" sıfırlanır.

**DAVRANIŞ KANITI (gizli satır seçimi)**: `livePanel` testi 45 tespitle
sınırlı liste 40 satır / 5 gizli okur, düğmeye basınca **45 satır** ve
`hidden = 0` görür. Sınırlıyken DOM'a hiç girmeyen 45. satıra tıklar ve
`__votexSurfaceDiag().selected` **`[44]`** döner — yani gizli satır gerçekten
seçildi. Sınırlı listeye dönüş 40 satır / 5 gizli verir; 40 ve altında çubuk
gizli kalır. Toplam test paketi: **6 656 geçti · 81 atlandı · 0 hata**.

**GERÇEK ARAYÜZ KANITI (0.4.855 — `scripts/rowLimitPanelProbe.mjs`)**: Vite
sayfası gerçek Chromium'da açıldı (CDP, 1500×1000), 45 tespit panelin GERÇEK
satır yolundan beslendi ve tıklamalar `Input.dispatchMouseEvent` ile GERÇEK
fareyle yapıldı. **29/29 kontrol geçti**; gözlenen değerler:

- 45 tespit → **40 satır · 5 gizli**; alt bilgi "45 satır · 45 tespit · 5 satır
gizli · öncelik: onaylı → ayak izi → tazelik (45 satırın 5'i)"; düğme
**"Tümünü göster (5 gizli)"**.
- Düğmeye gerçek tıklama → **45 satır · gizli 0**; düğme **"İlk 40 satırı
göster"**. Satırlarda yatay kırpılma 0 px.
- Sınırlıyken DOM'da olmayan **45. satıra gerçek tıklama** → seçim
`[44]`; satır **yeşil** (`rgba(62, 220, 140, 0.14)` zemin + yeşil sol şerit);
seçilen satırın metni tıklanan satırla birebir aynı
("45 · METAL · 0.8 × 0.8 m · 2.4 m derinlik · metal · %80 güven").
- Geri dönüş tıklaması → **40 satır · 5 gizli**; önce seçilen 45. satır
**DOM'da yok**.
- Yerleşim: çubuk ve düğme kartın (`#live-detections-fold`) içinde, listeden
sonra ve üst üste binmeden; 380 px dar panelde de kart içinde (359 px
`clientW = scrollW`). Uzun liste kartı yatay taşımıyor (309/309); panel
(`#panel-intel`, `overflow-y:auto`) kaydırılarak okunuyor (1935/926).

**GERÇEK ANALİZ MOTORU + GÖRSEL YERLEŞİM (11 Aralık 2026,
`scripts/rowLimitRealEngineProbe.mjs`)**: 40/41 sınırı artık sentetik analiz
nesnesiyle değil, uygulamanın KENDİ motoruyla koşuyor. Sonda Vite sayfasını
Chromium'da açar, ölçüm noktalarını panelin GERÇEK okuma seam'ine verir
(`__votexTestFeedPoints` → `panel.readPoints`), uygulama turu hücreleri kurar
(`drawSurface`) ve 🔎 düğmesine GERÇEK fare tıklaması `analyzeLiveCells`
(HİBRİT motoru) → `rebuildLiveRows` zincirini çalıştırır. **25/25 kontrol
gözeti** (tek koşum):

- **40 yama → 40 tespit · 40 satır · gizli 0** · alt bilgi "40 satır · 40 tespit"
  · çubuk `hidden=true · display=none · 0×0`.
- **41 yama → 41 tespit · 40 satır · gizli 1** · alt bilgi "41 satır · 41 tespit
  · 1 satır gizli · öncelik: onaylı → ayak izi → tazelik (41 satırın 1'i)"
  · çubuk görünür, düğme "Tümünü göster (1 gizli)"; 41. satır DOM'da YOK.
- Düğmeye GERÇEK tıklama → **41 satır · gizli 0** · düğme "İlk 40 satırı
  göster". 41. satıra GERÇEK tıklama → seçim `[40]`, satır yeşil
  (`rgba(62, 220, 140, 0.14)`) ve satır metni doğru tespitin metni.
- **Görsel yerleşim (40 satır, 1500×1000)**: liste 1679/1679 px (İÇ kırpma yok),
  satır yatay taşması 0 px, satır yüksekliği 42 px, satırlar üst üste binmiyor
  (440,7 → 2120,1). Kart 2210 px, panel görünür alanı 926 px; kart panelin
  genişliğine sığıyor (310,8 px ≤ 340 px) ve panel (`#panel-intel`,
  `overflow-y:auto`) 926/2844 px kaydırıyor. Tekerlekle en alta inildi
  (`scrollTop 1918`); **son (40.) satır panelin görünür alanında TAM görünüyor**
  (65,1–107,1 px; kap 60–988 px).
- 41'de çubuk listeden SONRA (çubuk y 212,5 · liste alt 202,1) — üst üste binme
  yok; "tümünü göster"de liste 1721 px, panel 2928 px kaydırıyor.

**SINIR**: 40 satır TEK ekrana sığmıyor (kart 2210 px, panel 926 px). Bu bir
kusur değil, ölçülen tasarım: liste kendi içinde kırpılmadan büyür, panel
kaydırır. Ekran: `reports/canli-bina/gercek-motor-40-ekran.png` ·
`gercek-motor-40-son-ekran.png` · `gercek-motor-41-ekran.png` ·
`gercek-motor-41-tumu-ekran.png` · kart görüntüleri `gercek-motor-40.png` ·
`gercek-motor-41.png` · `gercek-motor-41-tumu.png` · `gercek-motor-41-secili.png`.
Ham ölçüm: `reports/canli-bina/satir-siniri-gercek-motor.md`. Kilit:
`livePanel` testine iki GERÇEK motor testi eklendi (40 yama → 40 tespit/40
satır/gizli 0; 41 yama → 41 tespit/40 satır/1 gizli/çubuk görünür). Odaklı
paket **169 geçti** (3 dosya), `npm run build` temiz, `git diff --check` 0.
Girdi yine sentetik taramadır (donanım yok) ve çizim headless Chromium'un
yazılım çizimidir (SwiftShader).

**BULUNAN VE DÜZELTİLEN KUSUR**: `hidden` çubuğu 40 tespitte GÖRÜNÜR
kalıyordu — `index.html`deki satır içi `display:flex`, `[hidden]`in tarayıcı
kuralını eziyor. `ui/styles.css` kuralı eklendi
(`#live-row-limit-bar[hidden] { display:none !important; }`) ve
gerçek sayfada **hidden=true · display=none · 0×0** ölçüldü; kilit testi
`liveRowLimitWiring` CSS kuralını okur. Rapor:
`reports/canli-bina/satir-siniri-olcum.md`, ekranlar
`satir-siniri-{kapali,tumu,secili,geri,dar,tam40}.png`.

**DAVRANIŞ KANITI (gerçek panel)**: `livePanel` testi 9 × 5 = 45 ayrı 3×3
düşük yama tarar (yama arası 2 hücre yüksek boşluk), GERÇEK panel analizini
koşar ve `__votexSurfaceDiag`ten okur: **117 tespit · 45 gövde · 162 satır**
(sınırın 45+ tespit koşulu sağlanıyor). "Onaylı" burada operatör etiketi
değildir: analiz motorunun ürettiği tespit kümesidir ve 117 tespitin tamamı
satır üretimine girer. Panelin ürettiği satır **tam 40**,
gizlenen **122** ve bu 122 satır **DOM'a HİÇ üretilmedi**: `#live-structure-list`
çocuğu **40**, 41. satır yok. Alt bilgi:
"162 satır · 117 tespit · 122 satır gizli · öncelik: onaylı → ayak izi →
tazelik (162 satırın 122'i)". Sınırın tam kırılma noktası da kilitli:
**40 tespit → 40 satır · gizli 0 · "gizli" yazılmaz**; **41 tespit → 40 satır ·
gizli 1 · "41 satırın 1'i"**. 40/41 için tespit sayısı motor eşiklerine
bırakılmaz: yalnız `__VOTEX_TEST_FEED__` kapısında kurulan
`__votexTestSetAnalysis` sentetik analizi panelin GERÇEK satır yolundan
(`rebuildLiveRows` + `renderAnalysis`) geçirir; üretimde bu kapı yoktur.

**SINIR**: varsayılan sınır 40'tır ve operatör ayarı değildir; 40'tan sonraki
satırlar varsayılanda DOM'a HİÇ üretilmez (3B'de çizilir, sayımda durur).
"Tümünü göster" açıkken tüm satırlar üretilir; sayfalama yoktur (tek adımda
tümü). Odak penceresi süzgeci sınırdan SONRA uygulanır.

**Ekran görüntüsü ALINMADI.** Kanıt DOM çocuk sayısı (`#live-structure-list`
= 40) + `__votexSurfaceDiag` sayılarıyla üretildi. Görsel yerleşim (40 satırın
kaydırma alanına sığması, satır yüksekliği, taşma) bu testin kapsamı DIŞINDA:
otomatik doğrulanmadı ve ekran görüntüsüyle de kontrol edilmedi.

**KAPSAM**: bu bölümün kanıtı yalnız `livePanel.js` teşhis/test kapısı
(`__votexSurfaceDiag` satır/gizli/toplam + `__votexTestSetAnalysis`),
`livePanel.test.js` ve bu raporla eklendi. Öncelik sırası ve `matchAnchor`
koduna DOKUNULMADI.

### 3d. `matchAnchor` canlıda açık (P1 — kapandı)

Canlı analiz kimlik çapasını **açık** koşar: eşleştirme izin İLK ölçüsüne göre
yapılır, gösterilen ölçü yine tazelenir (`livePanel` → `matchAnchor: !replayingNow`).
Oynatmada (120 ms kare) çapa **kapalı** — o yol ölçülmedi, davranış değişmedi.
Değer analiz sonucunda taşınır (`analysis.matchAnchor`) ve teşhis nesnesinde
okunur; panel kendi bayrağını yazmaz.

Kilitli test: `livePanel` — canlı analizden sonra `matchAnchor === true`, oynatma
başlayınca `false` (gerçek panel + `__votexSurfaceDiag`).

**SINIR**: çapa kimlik kaybını AZALTIR, sıfırlamaz; 0.4.521 ölçümü kayıpların
çoğunun kaymış "aynı cisim" değil, eski kutuya uzak yeni ölçüm olduğunu
gösterdi. Eşleştirme kuralı (ayak izi kesişmesi) DEĞİŞMEDİ.

### 3e. Birleşik obje ağacı ve kayıt kategorileri (bu tur)

**CANLI 3D liste**: birleşik gövde satırı artık AĞAÇ üstüdür — varsayılan
**KAPALI**; satır başındaki ▸ düğmesi üyeleri aşağı doğru açar (▾ kapatır).
Kapalı gövdenin üyeleri DOM'a HİÇ girmez; sayaç (`#live-detections-sub`) ve
40 satır sınırı DEĞİŞMEZ. Kural tek yerde: `ui/hybrid/objectTree.js`
(`objectTreeGroups` · `objectTreeVisibleRows`); panel yalnız `expandedBodies`
kümesini tutar, ikinci bir sıralama/numara yazmaz. Gövde numarası anahtardır
("1", "2"); analiz yenilense de açık gövde açık kalır.

**3B RADAR**: aynı ağaç radar paneline eklendi (`#radar-object-tree`,
`radar-object-tree` sınıfı). Satırlar `state.voxelRadarAnomalies` +
`state.voxelRadarBodies`ten `objectRows` ile kurulur; gövde düğmesi üyeleri
açar. 40 satır sınırı burada da geçerli; gizlenen varsa "N satır gizli" yazar.

**KAYIT ANALİZİ**: tablo türe göre KATEGORİ başlıklarına bölündü; **aday**
grubu (hüküm `candidate` ya da kademe `candidate`) en üstte, sonra normal
türler. Kural tek yerde: `ui/recording/recordingGroups.js`
(`groupRecordingRows` · `isCandidateRow`); panel yalnız başlık satırını basar.

Kilitli testler: `objectTree` (3) · `livePanel` ağaç testi (varsayılan kapalı,
aç/kapat) · `voxelRadarController` radar ağacı (kapalı → açık) ·
`recordingGroups` (3: aday üstte, tür grupları, sıra). 

**SINIR**: ekran görüntüsü alınmadı; kanıt DOM (çocuk sayısı, `aria-expanded`,
`hidden`) ve birim testleri. Görsel yerleşim (ağaç girintisi, radar listesinin
kaydırma alanı) bu turda gözle kontrol edilmedi.

### 3f. Ağaç ve kategoriler GERÇEK render'da (bu tur)

Sonda: `node scripts/objectTreeRenderProbe.mjs` → Vite 1420 + Chromium
(headless, CDP, 1500×1000). Girdi sentetik; satır, ağaç süzgeci ve çizim
ÜRETİM kodudur (`__VOTEX_TEST_FEED__` kapısı → `__votexTestSetAnalysis` →
panelin kendi `rebuildLiveRows` + `renderAnalysis` yolu; radar için `state` +
üretim `renderRadarObjectTree`). Ölçüm köprüsü (1422) KULLANILMADI: açık
uygulama portu tutuyor.

**Sonuç: 34/34 kontrol geçti.** Ölçülen sayılar:

| Ölçüm | Canlı 3B | 3B Radar |
|---|---|---|
| Varsayılan satır (üye DOM'da yok) | 1 · 0 üye | 1 · 0 üye |
| Tıklamadan sonra | 4 · 3 üye | 4 · 3 üye |
| Ok (▸/▾) ölçüsü | 13,3 × 32 px | 13,1 × 32 px |
| Üye girintisi | 13,9 px | 17,6 px |
| Yatay taşma | 0 px · kap 290/290 | 0 px · kap 348/348 |
| 40 satır | 40 | 40 · "5 satır gizli" |
| Kaydırma | — | 671/190 px · `overflow: auto` |

**DAR PANEL (380 px) ve SAHA KART DÜZENİ — aynı sonda:**

| Ölçüm | Canlı dar | Radar dar | Saha kartı |
|---|---|---|---|
| Kap genişliği | 359 px | 378 px | şerit 378 px |
| İçerik (scrollW) | 359 | 378 | 1228 (yatay şerit) |
| Satır taşması (yatay/dikey) | 0/0 ×4 | 0/0 ×4 | 0/0 ×4 |
| Üye girintisi | 13,9 px | 17,6 px | 19,3 px |
| Ok | ▾ 13,3 × 32 | ▾ 13,1 × 32 | ▾ 17,8 × 32 |
| Kart genişliği | — | — | 296 px ×4 |

Kart düzeninde şerit kendi içinde 1228/378 px kayıyor (tasarım: yatay kart
şeridi); her kartın İÇİNDE kırpılma yok.

**Kayıt analizi (gerçek Chromium, gerçek panel HTML'i):**
`ui/recording/__tests__/screenLayoutRender.test.js` kategori sırasını da
kilitler: 4 kategori başlığı, ilk başlık `data-candidate="1"` + "ADAY". Dar
sağ panel **340 px**; 1280 ve 1440 px'te 44 hücrenin **0'ı kırpık**, en dar
sütun 21,89 px, tablo 313/313, sayfa taşması 0. Ekran:
`kayit-kategori-1280.png` · `kayit-kategori-1440.png`. Kademe sütunundaki
"ad…" kısaltması **bilinçli** (tek satır + tam metin tooltip'te, CSS'te
belgelenmiş); kırpma kusuru sayılmadı.

**Bulunan ve düzeltilen görsel kusurlar:**

1. **Canlı listede üye girintisi YOKTU** (gerçek render: 0 px).
   `.obj-row-member` / `.obj-row-merged` sınıf kuralları `#live-structure-list li`
   (id + öğe) kuralına ve saha modundaki kart kuralına yeniliyordu. Kural
   `#live-structure-list li.obj-row-member` + `body[data-saha="1"] …` olarak
   kapsamlandı → ölçülen girinti 13,9 px. Düzeltme `ui/styles.css`.
2. **Radar düz listesinde her satır "0" numaralıydı.** `objectRows` gövdesiz
   listede numara yazmıyor; radar `row.number ?? 0` kullanıyordu. Görünür sıra
   (`position + 1`) geçildi → satırlar 1, 2, 3…; test `voxelRadarController`
   içinde kilitlendi. Düzeltme `ui/ui/voxelRadarController.js`.

Dar/kart ölçümü YENİ kusur göstermedi: girinti, ok, taşma ve 40 satır sınırı
üç genişlikte de aynı sonucu verdi.

Ekran kanıtı: `reports/canli-bina/agac-canli-kapali.png` ·
`agac-canli-acik.png` · `agac-radar-acik.png` · `agac-canli-dar.png` ·
`agac-radar-dar.png` · `agac-canli-kart.png` · `agac-canli-40.png` ·
`agac-radar-40.png` · `kayit-kategori-1280.png` · `kayit-kategori-1440.png`.

**SINIR**: Girdi sentetik, çizim yazılım (SwiftShader). Dar panel, gerçek
sayfada kabın genişliği 380 px'e sabitlenerek ölçüldü; kart düzeni
`body[data-saha="1"]` ile kuruldu. Gerçek GPU ve gerçek dokunmatik giriş
koşulmadı. Açık gövde seçimi yeni analizde korunur.

### 3g. Metal birleştirme varsayılan açık + eşik donatı ağıyla kalibre (bu tur)

**Ürün değişikliği**: `🧲 Metal` düğmesi artık **varsayılan AÇIK**
(`MERGE_CLASSES.metal = true`, `ui/live/metalInVoid.js`). Kayıtlı bir tercih
varsa o geçerlidir; kayıt yoksa/bozuksa metal açıktır. Boşluk içi metal etiketi
bu anahtardan bağımsız yazılmaya devam eder.

**Eşik kalibrasyonu** (`scripts/metalMergeCalibration.mjs`): zincir üretimin
kendisidir — kayıt → |B| → sıra ızgarası → canlı ızgara → `analyzeLiveCells` →
`mergeMetalDetections`. Donatı ağı = kayıttaki **en büyük metal öbeği** (3 hücre
adayında). Eşik alt sınırı ağı tek parça yapan en büyük BAĞ boşluğu
(`maxIntra`, minimum yayılan ağacın en uzun kenarı); üst sınır ağ dışındaki en
yakın metale boşluk (`minInter`). Adaylar 0,5 · 1 · 1,5 · 2 · 3 hücre; aralıktaki
EN KÜÇÜK aday seçilir. Yalnız en az 3 üyeli ağ koşumları oy verir (iki metal
komşu çifttir, ağ değildir).

Koşum: **536 gerçek kayıt · 3 323 metal tespiti · %50 duyarlılık** (klasör
`C:\Users\cpbar\AppData\Roaming\Votex\recordings`). En az iki metalli 338
koşum; sınırı ölçülebilen ağ koşumu **86**, bunlardan **69**'u aday aralığı
taşıyor.

| Ağ içi en büyük bağ (`maxIntra`, m) | p10 | p50 | p90 | maks |
| --- | --- | --- | --- | --- |
| 86 ağ koşumu | 1,30 | **2,38** | 2,95 | 5,97 |

| Eşik | Öbek | Öbeğe giren metal | En büyük öbek | Ağ oyu |
| --- | --- | --- | --- | --- |
| 0,5 hücre | 41 | 87 | 3 | — |
| 1 hücre (eski) | 200 | 448 | 5 | 2 |
| 1,5 hücre | 248 | 571 | 5 | 7 |
| 2 hücre | 354 | 859 | 8 | 14 |
| **3 hücre (yeni)** | **433** | **1 160** | **13** | **46** |

**Karar: eşik 1 → 3 hücre** (`METAL_MERGE.GAP_CELLS = 3`; kayıtlarda hücre
adımı ≈0,95 m olduğu için ≈2,9 m). Ağ oylarının medyanı 3 hücre; 2 hücre ağ içi
bağların yalnız bir kısmını kapatıyor (p50 bağ 2,38 m > 2 hücre ≈1,9 m). Eşik
ağ dışındaki en yakın metale atlamıyor (ölçülen `minInter` 3,14–10,6 m; sınırın
çok yakın olduğu 19 koşumda aday yine aralık içinde).

**SINIR / RİSK**: donatı ağı kayıtta ETİKETLİ değildir; "en büyük metal öbeği"
ölçülen tespitlerden tanımlanır. 3 hücre, ayrı metal cisimleri de 2,9 m'ye kadar
birleştirebilir — bu yüzden eşik donatı ağına göre seçildi, tek tek metallerin
"aynı cisim" kanıtı değildir. 3 adayın üstü ölçülmedi (17 koşum hiçbir adaya
sığmadı); gerçek donatı ağı etiketli kayıt gelince sonda yeniden koşmalı.

Kilitli testler: `metalInVoid` (varsayılan metal açık, yalnız `false` kapatır) ·
`uiMemory` (kayıt yok → metal açık, bozuk değer varsayılana döner) ·
`livePanel` (düğme açılışta `aria-pressed="true"`) ·
`metalMergeCalibration` (bağ boşluğu/kutup/derinlik, bantlar, aday tablosu,
kalibrasyon kuralı: en küçük aday · dar aralık · üst sınır yoksa oy yok).
Odaklı paket: **249 geçti · 1 atlandı · 0 hata** (5 dosya). Ham ölçüm:
`reports/metal-birlestirme/esik-olcumu.md` · `.json`.

### 3h. Derinlik kapısı: mutlak kesim gerekli mi? (P2 — ölçüldü, eşik değişmedi)

Soru: göreli derinlik kapısının üstüne MUTLAK bir metre kesimi eklemek gerekli mi?
Ölçüm gerçek kayıtlarla, üretim zinciriyle yapıldı: `pointsOf` → `planRecording` →
`buildDataGrid` → `analyzeLiveCells`. Her kayıt 4 kümülatif tur.

- Komut: `VOTEX_DEPTH_ABSOLUTE_AUDIT=1 VOTEX_DEPTH_ROWS=999 npx vitest run scripts/depthGateAbsoluteProbe.test.js`
- Örneklem: **573 kayıt** (atlanan 1) · **2280 tur** · **2984 tespit** (3i düzeltmesinden SONRA)
- Tam rapor: `reports/canli-bina/derinlik-kapisi-olcumu.md`

| Ölçüm | Sonuç |
|---|---|
| Tur referansı (m) | p5 **12,38** · p50 **13,74** · p95 **14** |
| Hücre adımı (m) | p50 **1** · referans/hücre oranı **13,7** |
| Aday derinlik (m) | p10 4,9 · p50 14 · p90 14 · %52'si 14 m'de |
| Göreli kapının reddettiği | **1397** tespit (%46,8) |
| Ayrışan boşluk | **0,09 m** (kural: ≥1 m) → **AYRIŞMA YOK** |
| Aynı yerdeki hücrenin turlar arası \|Δ\| | p50 **1,35 m** · p90 **5,10 m** |

Aday kesimlerin etkisi: 1–10 m arasındaki her kesim göreli kapının reddettiği 1397
tespitin **347–1357**'sini GEÇİRİR; hiçbiri kapıyı sıkılaştırmaz. Yani mutlak kesim
daha gevşek ve farklı bir kural olur, iyileştirme değil.

Önceki (düzeltme ÖNCESİ) koşum 551 kayıt · 2891 tespit veriyordu: reddedilen **1530**
(%52,9), kesimlerin geçirdiği **191–1462**, boşluk **0,11 m**. Hüküm aynı; sayılar
örneklemden ve derinlik düzeltmesinden değişti.

**Hüküm: mevcut kayıtlarda mutlak kesim GEREKTİĞİNE dair kanıt yok. Üretim eşiği
DEĞİŞTİRİLMEDİ.** SINIR: derinlik cihazın z ekseni değil, `depthAnalysis` modelinin
tahminidir; pozitif (gerçek tünel/hedef) etiketi olmadığı için sığ/hedef doğruluğu
değil, kesimin ayrılabilirliği ve kararlılığı ölçüldü.

Kilitli testler: `scripts/depthGateAbsoluteProbe.test.js` — 6 saf test (bantlar,
candidate kesimler, tespit ve derinlik-hücresi eşleştirme, çift eşleşmeme) + kapılı
gerçek koşum. Odaklı koşum: **7 geçti · 0 hata**.

Not: 3i'deki derinlik düzeltmesinden sonra aynı sonda yeniden koştu (573 kayıt ·
2280 tur · 2984 tespit): ayrışma hükmü ve "eşik DEĞİŞTİRİLMEDİ" sonucu aynı kaldı.

### 3i. Derinlik hücresi kayması: girdi 3×3 ortalaması (bu tur)

Soru: aynı yerdeki derinlik hücresi turdan tura kayıyordu. Ölçerek azaltıldı; eşik
eklenmedi.

**Taban çizgisi hangi sayıydı.** Kullanıcının verdiği **1,72 m · p90 6,02 m**
önceki `depthGateAbsoluteProbe` koşumundan gelir (551 kayıt · 843 745 çift) ve
oradaki **1,72 m bir p50'dir (medyan)**, ortalama değil. Aynı verinin **ortalaması
2,44 m**'dir: dağılımın kuyruğu uzun (maks 16,54 m), bu yüzden ortalama p50'nin
üstünde kalır. "Ortalama 1,72 m" ile "p50 1,72 m" aynı istatistik değildir.

**Tanım (tek ve yazılı).** Birim: **eşleşmiş hücre çifti** — aynı kayıtta ardışık
iki turun derinlik hücresi, konum farkı **≤1 m**, açgözlü en yakın eşleştirme, bir
hücre bir kez. **|Δ|** = |derinlik(tur n+1) − derinlik(tur n)| metre.
**Ortalama** = tüm çiftlerin |Δ| aritmetik ortalaması. **p50** = medyan.
**p90** = %90 yüzdelik.

**Örneklem etkisi (aynı tanım).** Tam örneklem taban çizgisini yeniden üretir:
**p50 1,73 m · p90 6,02 m** (1,72 → 1,73: arada eklenen 2 kayıt). Önceki 200
kayıtlık pencere ise daha yüksek p50 verir; fark örneklemden gelir, tanımdan değil.

| örneklem | çift | önce ortalama | önce p50 | önce p90 |
|---|---:|---:|---:|---:|
| en yeni 200 kayıt (önceki rapor) | 183 830 | 2,47 | 1,94 | 6,00 |
| tam örneklem (573 kayıt, bu rapor) | 861 116 | 2,44 | **1,73** | **6,02** |

**Önce → sonra (tam örneklem, kullanıcı tanımı: ortalama + p90).**

| Ölçüm | Önce | Sonra |
|---|---:|---:|
| Ortalama \|Δ\| | **2,44 m** | **1,97 m** |
| p90 \|Δ\| | **6,02 m** | **5,10 m** |
| p50 \|Δ\| (ayrı istatistik) | 1,73 m | 1,35 m |
| \|Δ\| > 2 m olan çift | %47,1 | %40,8 |
| Sığ/orta/derin sınıfı değişen çift | %35,1 | %27,0 |

- Komut: `VOTEX_DEPTH_STABILITY_AUDIT=1 VOTEX_DEPTH_ROWS=999 npx vitest run scripts/depthStabilityProbe.test.js`
- Tam rapor: `reports/canli-bina/derinlik-kararliligi.md` (tanım, örneklem tablosu,
  10 adayın hepsi aynı tabloda)
- Not: 0.4.858 sürüm notundaki "p50 1,94 → 1,28 m" en yeni 200 kayıt alt
  kümesinin p50'sidir. Tam örneklemde aynı istatistik **1,73 → 1,35 m**.

Kaymanın kaynağı yayılım çarpanı DEĞİL: çiftlerin **%98,0**'inde çarpan 2'de
doyuyor. Kayma tek hücrenin |B| girdisinden geliyor; modelin türevi bu aralıkta dik.

Düzeltme (`ui/hybrid/depthAnalysis.js`): sinyal parçası hücrenin kendi |B|'si
yerine **3×3 komşuluk ortalamasından (merkez 2× ağırlıklı)** hesaplanır. Sabit metre
sınırı YOK; pencere ızgaradan gelir, çözünürlükle ölçeklenir. Yayılım çarpanı ve
toprak çarpanı değişmedi. `depthRaw` hücrenin kendi |B|'sinden gelen ham değeri
taşır; `stats.depthSmoothing = '3x3-mean-input-center2'` künyede yazar.

Neden bu aday: 3×3 derinlik medyanı tam örneklemde de en düşük kaymayı veriyor
(ortalama 1,89 m · p50 1,22 · p90 5,12) ama tek hücrelik gerçek tepeleri komşuya
çökertiyor, yani "güçlü sinyal sığ" özelliğini silüyordu (mevcut test yakaladı).
Merkez 2× ağırlığı bu karşıtlığı korur; fark p90'da 0,05 m'dir.

SINIR: derinlik cihazın z ekseni değil, modelin tahminidir. Ölçüm DOĞRULUĞU değil,
aynı yerin turlar arası KARARLILIĞINI ölçer; pozitif (gerçek hedef) etiketi yok.

Kilitli testler: `scripts/depthStabilityProbe.test.js` — 6 saf test (bant, medyan,
eşleştirme, ham sinyal, komşuluk medyanı) + kapılı gerçek koşum. Odaklı koşum:
**7 geçti · 0 hata**.

### 3j. Tur derinlik referansı kayması → tünel derinlik kapısı (bu tur)

Soru: derinlik düzeltmesinden sonra tur derinlik referansı (`surfaceDepthReference`)
turlar arasında p90 **1,07 m** kayıyor. Bu kayma tünel derinlik kapısı kararlarını
değiştiriyor mu?

Yöntem: AYNI aday derinliği iki referansla karşılaştırıldı — kendi turunun referansı
(üretim kararı) ve önceki turun referansı. Aday sabit tutulduğu için değişen karar
YALNIZ referans kaymasından gelir. Gerçek kayıtlar: 573 kayıt · **2498** tespit
(tur ≥2, derinliği bilinen).

| Ölçüm | Sonuç |
|---|---:|
| Referans kayması p50 / p90 | 0,23 / **1,07 m** |
| Kapı sınırına uzaklık p50 / p90 | 0,82 / 8,14 m |
| Kararı DEĞİŞEN | **25 / 2498 (%1,0)** |
| Geçer → reddet / reddet → geçer | 5 / 20 |
| Sınıra yakın tespit (fark ≤ kayma) | 935 (%37,4) — bunlarda değişen %2,7 |
| Eşleşen 21 tespit çifti, gerçek sıra | 1 karar değişti; sebep aday derinliği, referans değil |

**Hüküm: kayma kapı kararını toptan değiştirmiyor.** 2498 tespitin 25'inde (%1,0)
karar çeviriyor; %99,0'ında karar aynı kalıyor. Değişen kararların %84'ü p90
kaymadan (≤1,07 m) küçük kaymalarda doğuyor. Bu 25 karar yalnız DERİNLİK koşuludur;
tünel sınıfı ayrıca karşılıklı duvar kapısını ister, yani nihai tünel sayısına etki
en çok 25 tespit kadardır. Eşik DEĞİŞTİRİLMEDİ.

SINIR: referans da aday da `depthAnalysis` modelinin tahminidir; pozitif (gerçek
tünel) etiketi yoktur. Ölçüm "kapı bu kaymayla oynuyor mu" sorusunu yanıtlar,
"tünel doğru mu" sorusunu değil.

### 3k. Çizim doğrulaması: simetrik betonarme binada ne çiziliyor? (bu tur)

Yer gerçeği (operatör): düz, **simetrik, 5 katlı** bina — dikdörtgen prizma; taban,
yan duvarlar, tavan; **beton + demir çubuk (donatı)**. Böyle bir binada **tünel,
boşluk, oda YOKTUR**; demir çubuk vardır.

Ölçüm: üretim zinciri (`pointsOf` → `planRecording` → `buildDataGrid` →
`analyzeLiveCells`), 573 kayıt · her kayıtta tüm tarama · son tur = bitmiş çizim.
Sonda: `scripts/buildingTruthProbe.mjs` · rapor: `reports/canli-bina/bina-dogrulama.md`.

**Durum: 0.4.862'de çizim hattı kanıta göre düzeltildi.** Aşağıdaki tablo aynı
573 kayıt / aynı tur üzerinde ölçüldü (önce → sonra).

| Sınıf | Önce (0.4.861) | Sonra (0.4.862) | Yer gerçeği | Sonuç |
|---|---:|---:|---|---|
| metal | 2189 (457 kayıt) | **2189** (457 kayıt) | var (donatı) | korunuyor |
| tünel (yapı) | **5** | **0** | yok | artık yapı değil |
| boşluk (yapı) | **914** | **0** | yok | artık yapı değil |
| oda (yapı) | **4** | **0** | yok | artık yapı değil |
| manyetik iz (yapı değil) | — | **923** (404 kayıt) | — | gri, "yapı doğrulanmadı" |
| düşük iddialı kayıt | 404 / 573 (%70,5) | **0 / 573** | — | — |
| kontrol (karıştırılmış manyetik), yapısal | **1385** | **0** | — | gürültü yapı sayılmıyor |

Ne değişti:

- `structureTiers.classifyCluster` artık düşük alanın **kendi biçimini** (simetri,
  ölçü, komşuluk) yapı kanıtı saymaz. Küme "oda/boşluk/tünel" olarak etiketlenir
  YALNIZ bağımsız kanıt varsa: tünelde karşılıklı iki duvar bandı duvar tohumunu
  geçmeli (`WALL_MIN_COVERAGE` = **0,5**: yan bandın medyan hücresi z ≥ 1,75).
  Aksi hâlde sınıf `trace` (**manyetik iz**) olur; `candidateType` yalnız teşhis
  alanıdır, çizimde yapı sayılmaz.
- Ölçülen 5 yanlış tünelin duvar kapsamı **0–0,17**, yan z skorları **0,26–2,15**,
  arka plan 64–5793 nT. Gerçek duvar kanıtı yok; yeni kapı hepsini eler
  (`bina-dogrulama.md` §1c satır satır kanıtla).
- Çıktı dili: satırda **"MANYETİK İZ"** + "yapı doğrulanmadı", kartta `structureVerified:false`,
  3B'de gri (#8a94a6) kesikli kutu, lejantta "gri = manyetik iz (yapı doğrulanmadı)".
  İzler birleştirmeye ve metal↔boşluk eşlemesine GİRMEZ (`MERGEABLE_TYPES`,
  `LOW_CONTAINER_TYPES` dışında) — yanlış gövde/yuva doğmaz.
- Metal yolu değişmedi: değer/ölçü yalnız metal ve doğrulanmış yapıda yazılır.

**Kanıt (üretim çıktısı, tek kayıt).** Aşağıdaki görsel, düzeltmeden sonra üretim
zincirinin son tur çıktısıdır — eski 5 yanlış tünelden biri
(`cihaz-ble-20261209-220630-350.bin`): **metal 2 · manyetik iz 4 · tünel/boşluk/oda 0**.
Kırmızı = donatı, gri kesikli = manyetik iz; "tünel" etiketi yok.

![Üretim çizimi — son tur plan](plan.svg)

Üretim: `scripts/buildingPlanImage.mjs` (izlenen görsel `plan.svg`; `plan.png` yerel render, `.gitignore` gereği depoda tutulmaz).

**Hüküm: geçti.** 573 kaydın bitmiş çizimlerinde yer gerçeğinde olmayan oda/boşluk/tünel
YAPISAL olarak gösterilmiyor (0); düşük alan ayak izleri silinmiyor, "manyetik iz —
yapı doğrulanmadı" olarak ayrılıyor (923). Donatı iddiası korunuyor (2189). Karıştırılmış
manyetik veri artık gerçek veriden fazla **yapısal** iddia üretmiyor (0 ↔ 0);
yalnız iz sayısı daha yüksek (1385 ↔ 923) — iz yapı iddiası taşımadığı için kuralı bozmaz.

KİLİT: `scripts/buildingTruthProbe.test.js` → "573 kaydın bitmiş çiziminde yapısal iddia
yok, iz ve metal var" (kayıt klasörü yoksa atlanır; varsa 573 kayıt ~42 s).

SINIR: yer gerçeği operatörün sözüdür; tüm kayıtların bu binadan olduğu varsayıldı.
Gerçek tünel/boşluk etiketli pozitif kayıt yok → yeni duvar kapısının gerçek bir tüneli
kaçırmadığı bu veriyle ölçülemez; sentetik fikstürde (güçlü iki duvar, kapsam 0,94)
tünel sınıfı hâlâ çalışıyor. Derinlik cihazın z ekseni değil, modelin tahminidir.
Kontrol gürültüsü değerleri karıştırır: "kanıt yok" ile "sinyal yok" aynı şey değildir.

## 4. Önce / sonra ölçümü (aynı kayıtlar, aynı tur)

- Klasör: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
- 12 `.bin` kayıt · hassasiyet %50 · kayıt başına 1 tur · üretim zinciri
  (`stepGridPoints` |B| → `buildDataGrid` → `analyzeLiveCells`)
- Karıştırılmış kontrol: aynı hücrelerin manyetiği deterministik karıştırıldı.
- Komut: `VOTEX_BUILDING_GATE_AUDIT=1 VOTEX_BUILD_ROWS=12 npx vitest run scripts/buildingTunnelGateProbe.test.js`
- Derinlik referansı (turun tüm derinlik dağılımının medyanı) p50 **14 m**;
  tünel 0, kontrol 0 (aynı koşum).

| Ölçüm | Önce | Sonra |
|---|---|---|
| Tünel satırı (12 kayıt, aynı 97 tespit) | **9** (eski kural yeniden kuruldu) | **0** |
| Tünel satırı (değişiklik öncesi canlı koşum) | **10** | **0** |
| Birleşik gövde — void kapsamı, eski tespit kümesi | **0** | **2** (yeni kapsam) |
| Birleşik gövde — yeni tespit kümesi | 2 (void) | **2** · 4 üye |
| Kontrol (karıştırılmış) tünel | 0 | **0** |
| Düşük tespit (void/tunnel/chamber) | — | 19 |

Ham ölçüm ve aday tablosu: `reports/canli-bina/tunel-kapisi-olcumu.md`.

## 5. Testler (tam paket)

| Paket | Sonuç |
|---|---|
| `npm run test:js` | **6645 geçti · 80 atlandı · 0 hata** (574 dosya: 549 geçti, 25 atlandı) |
| `npm run build` | temiz |
| `cargo check --manifest-path src-tauri/Cargo.toml` | temiz |
| `git diff --check` | temiz (0) |

Bu tur odaklı paket: `voxelRadarController` · `objectTree` · `recordingGroups` ·
`screenLayoutRender` → **34 geçti, 0 hata** (4 dosya; kayıt render'ı 1280 ve
1440 px'te gerçek Chromium'da koştu).

Önceki odaklı paket: `objectTree` · `recordingGroups` · `voxelRadarController` ·
`livePanel` · `recordingRowSelection` · `screenLayoutRender` → **165 geçti,
0 hata** (6 dosya).

Önceki tur odaklı paket: `objectSummary` · `liveAnalysis` · `livePanel` ·
`liveRowLimitWiring` → **223 geçti, 0 hata** (4 dosya).

Önceki tur odaklı paket (bina ayak izi): `liveMergeIntegration` (5), `tunnelWalls` (14),
`structureTiers` (21), `structureMerge` (33), `objectSummary` (60),
`metalInVoid`, `liveAnalysis`, `uiMemory`, `livePanel`, `structureMergeWiring`
→ **276 geçti, 0 hata** (7 dosya); gerçek kayıt sondası 1 geçti.

Regresyon vakaları: 2 void → 1 · 2 tunnel → 1 · 2 chamber → 1 · tunnel+void → 1 ·
chamber+void → 1 · tek yüzeyli şerit tünel değil · sığ şerit tünel değil ·
tek adaylı sığ şerit tünel değil · iki yanda duvar tünel · metal birleşmez.

## 6. Açık maddeler

### P1 — Bina zarfı ve gösterim
- ~~Bina modu: ayak izi içindeki tüm düşük yapılar tek **BİNA** gövdesi;
  iç duvarlar üye olarak listelenir.~~ **Kapandı** — 3b + 3b-1.
- ~~Görünür satır üst sınırı + öncelik (onaylı → ayak izi → tazelik).~~
  **Kapandı** — 3c: 40 satır, gizlenen sayı yazılır.
- ~~`matchAnchor` canlıda varsayılan açık değil; kimlik churn'ü sürüyor.~~
  **Kapandı** — 3d: canlıda açık, oynatmada kapalı; testle kilitli.

### P2 — Metal ve ölçüm altyapısı
- ~~Metal öbeği varsayılan **kapalı**; 1 hücre / 0,5 m eşiği donatı ağına dar.~~
  **Kapandı** — 3g: metal varsayılan AÇIK; eşik gerçek kayıtlarda 3 hücreye
  (≈2,9 m) kalibre edildi. Metal host gövdeyle tek satır DEĞİL (ayrı satır kalır).
- ~~2 hücrelik duvar koşuları gerçek ince duvar mı, eşik gürültüsü mü?~~
  **Kapandı (ölçüldü, 12 Aralık 2026)** — `tohum-esigi-parca.md`: tohum eşiği
  1,0σ → 2,5σ arasında süpürüldü (581 kayıt, karıştırılmış kontrol). 2 hücrelik
  pay gerçekte %51,1 → %57,6 → %65,7; kontrolde %83,0 → %92,3 → %94,8 — gerçek
  pay her eşikte ALTTA, çünkü gerçek yüksek hücreler komşu (uzun koşular da var).
  "Üst tohumda kalma" ayırmıyor (gerçek %45,9 · kontrol %47,3). Yan karşıtlığı
  ters yönde: gerçek **0,73σ** · kontrol **2,32σ**. Kesin ölçü — eşiği geçen dik
  komşu: gerçek 2 hücrelik koşuların **%41,4**'ü yalıtılmış, kontrolde %77,1;
  iki hücresi de komşulu gerçek %45,1 · kontrol %2,4. Yani bu parçalar yalıtılmış
  ince duvar değil, daha geniş yüksek alanın kesiti. Panel kalınlığı
  (`thicknessCells`) ölçülü kalır; "ince duvar" iddiası yazılmadı, üretim kodu
  değişmedi.
- Duvar kapısının İKİ YANI birlikte geçen pozitif örneği yok (0/9). Gerçek
  tünel kaydı bulununca sonda yeniden koşmalı; o zaman pozitif/negatif ayrımı
  ölçülebilir.
- ~~Derinlik kapısı göreli (tur derinlik dağılımı medyanı); tek aday artık kendi
  referansı DEĞİL. Sahada sığ/hedef ayrımı için mutlak kesim gerekip gerekmediği
  ölçülmedi.~~ **Kapandı (ölçüldü)** — 3h: 551 kayıt, 2192 tur, 2891 tespit;
  ayrışma YOK, mutlak kesim kapıyı sıkılaştırmıyor. Eşik DEĞİŞTİRİLMEDİ.
- Tünel+boşluk birleşmesi gerçek tespit kümesinde henüz gözlenmedi; entegrasyon
  testinde kilitli.
- Bina gövdesi 3B'de gözle doğrulandı (yukarıdaki 3b-1). Tünel etiketi hâlâ
  gözle görülmedi; gerçek tünel kaydı bulununca kontrol edilmeli.

### Panel kalınlığı (12 Aralık 2026)
- `panel-kalinligi.md` (sonda `scripts/wallPanelThicknessProbe.mjs`, 581 kayıt,
  2532 üretim paneli): panellerin **%89,7**'si 1 hücre, **%10,3**'ü 2 hücre ve üstü
  kalınlıkta; medyan 1, en kalın 30 hücre. Kalınlık panel sayısında küçük ama
  duvar alanında büyük: uzunluğun **%29,3**'ü, panel kutusunun **%54,8**'i, ölçülen
  hücrelerin **%46,7**'si kalın panellerden. Karıştırılmış kontrolde kalın pay **%1,8** → kalınlık konum bağından
  geliyor, eşik gürültüsünden değil. Kalın panellerin %95,8'inin boyu ≥3 hücre
  (medyan 7); 2 hücrelik panellerin yalnız %0,8'i kalın — kısa kova çoğunlukla ince.
- Üretim kodu değişmedi; sonda yalnız `analyzeLiveCells` çıktısını okur.

### Plan durumu (0.4.864)
- Uygulanabilir açık madde YOK. Kalan maddeler bloke: duvar kapısının iki yanı
  birlikte geçen pozitif örneği (gerçek tünel kaydı) · tünel etiketi gözle
  görülmedi (aynı kayıt) · annotation oturumu (`reports/canli-tespit/takip-fikirleri.md`
  madde 4 ve 7) · ikinci kamera/derinlik donanımı (madde 11).
- Bu yüzden 0.4.864'ün içeriği kod değişikliği değil: 0.4.863'te yayınlanan
  2 hücrelik duvar parçası ölçümü (sonda + rapor) ve bu yayın kaydı. Tohum eşiği
  ve üretim kodu DEĞİŞMEDİ; kanıt "ince duvar" demedi.

### Yayın
- **0.4.864 yayınlandı** (`npm run ship -- patch`, kanal hattı: setup üretilmedi).
- Bu sürümde YENİ KOD YOK: uygulanabilir plan maddesi kalmadı (yukarıdaki plan
  durumu). İçerik, 0.4.863'te yayınlanan 2 hücrelik duvar parçası ölçümü (sonda +
  rapor) ve bu yayın kaydıdır. Tohum eşiği ve üretim kodu DEĞİŞMEDİ.
- Doğrulama: iki kanalda manifest 0.4.864 · notlar birebir · `Votex.exe` hash'i
  bu turun derlemesi (`731b31a769a14e7c…`). Ekran: 0.4.864 "Güncel (0.4.864)",
  0.4.863 "Güncelleme hazır · 0.4.863 → 0.4.864".
- Testler yayın zincirinde: tam paket **6 725 geçti · 87 atlandı · 0 hata**
  (592 dosya); `npm run build` temiz, `git diff --check` 0.
- Sıkı hook kapısı yeşil: 26 yakıcı (dış yük 1,8/12), H=50 ms, 104 test geçti;
  en yavaş hook **4,2 ms** (`worldSwitchVisibility` beforeEach), afterEach max
  2,2 ms, p95'lerin hepsi ≤1,3 ms. Kapı/sınır DEĞİŞMEDİ. Aynı gün bu kapı
  otomatik yakıcı sayısıyla 25–27 yakıcı altında 30'dan fazla koşumda kırmızı
  yandı (hook p50 0,1 ms iken tek hook 50 ms'yi aşan zamanlama duraklaması
  görüyordu); her koşum yeniden denendi, sınır yükseltilmedi.

### Önceki yayın (0.4.863)
- Bu sürümde: 2 hücrelik duvar parçaları gerçek 581 kayıtta ölçüldü
  (`tohum-esigi-parca.md`); eşik ve üretim kodu değişmedi.
- Doğrulama: iki kanalda manifest 0.4.863 · notlar birebir · `Votex.exe` hash'i
  bu turun derlemesi (`7104b4ad2efbe67f…`). Ekran: 0.4.863 "Güncel (0.4.863)",
  0.4.862 "Güncelleme hazır · 0.4.862 → 0.4.863".
- İlk `ship` koşumu sıkı hook kapısında (50 ms) makine yüküyle kırmızıydı
  (tek hook 115,6 ms); kapı tek başına yeşil koştu (en yavaş hook 3,9 ms),
  ikinci koşum tamamlandı — sürüm dosyaları ilk denemede yazılmadı.

### Önceki yayın (0.4.859)
- **0.4.859 yayınlandı** (`npm run ship -- patch`, kanal hattı: setup üretilmedi).
- Bu sürümde: derinlik kararlılığı ölçümü TEK tanıma hizalandı (3i). Sonda
  ortalama + p50 + p90 verir ve taban çizgisini açıklar: **1,72 m bir p50'dir,
  ortalama değil** (aynı verinin ortalaması 2,44 m). Tam örneklemde kullanıcı
  tanımıyla **ortalama 2,44 → 1,97 m · p90 6,02 → 5,10 m**; p50 1,73 → 1,35 m;
  sınıf değişen çift %35,1 → %27,0. Başlık: "Derinlik kararlılığı: tek tanım,
  taban çizgisi açık".
- Doğrulama: iki kanalda manifest 0.4.859 · notlar birebir · `Votex.exe` hash'i
  bu turun derlemesi (`531abf242860cfc0…`). Ekran: 0.4.859 "Güncel (0.4.859)",
  0.4.858 "Güncelleme hazır · 0.4.858 → 0.4.859".
- Testler yayın zincirinde: tam paket **6 671 geçti · 83 atlandı · 0 hata**,
  `npm run build` temiz, `git diff --check` 0.

### Önceki yayın (0.4.858)
- **0.4.858 yayınlandı** (`npm run ship -- patch`, kanal hattı: setup üretilmedi).
- Bu sürümde: derinlik hücresi kayması azaltıldı (3i). Sinyal parçası 3×3 komşuluk
  ortalamasından (merkez 2×) hesaplanır; eşik eklenmedi, yayılım/toprak çarpanı
  değişmedi. Tam örneklemde (573 kayıt, 861 116 çift) kullanıcı tanımıyla
  **ortalama 2,44 → 1,97 m · p90 6,02 → 5,10 m**; p50 1,73 → 1,35 m; sınıf değişen
  çift %35,1 → %27,0. Yeni sonda (`scripts/depthStabilityProbe.mjs`) + testi +
  rapor (`reports/canli-bina/derinlik-kararliligi.md`). Başlık: "Derinlik kayması:
  girdi 3×3 ortalaması".
- Doğrulama: iki kanalda manifest 0.4.858 · notlar birebir · `Votex.exe` hash'i
  bu turun derlemesi (`1d22069ebb186d26…`). Ekran: 0.4.858 "Güncel (0.4.858)",
  0.4.857 "Güncelleme hazır · 0.4.857 → 0.4.858".
- Testler yayın zincirinde: tam paket **6 671 geçti · 83 atlandı · 0 hata**,
  `npm run build` temiz, `git diff --check` 0.

### Önceki yayın (0.4.857)
- **0.4.857 yayınlandı** (`npm run ship -- patch`, kanal hattı: setup üretilmedi).
- Bu sürümde: derinlik kapısı için mutlak kesim sorusu gerçek kayıtlarla ölçüldü
  (3h). Kod/eşik değişmedi; yeni ölçüm sondası + testi ve rapor eklendi.
  Başlık: "Derinlik kapısı: mutlak kesim gerekli mi — gerçek kayıtlarla ölçüldü".
- Doğrulama: iki kanalda manifest 0.4.857 · notlar birebir · `Votex.exe` hash'i
  bu turun derlemesi (`dd9878aff8129d68…`). Ekran: 0.4.857 "Güncel (0.4.857)",
  0.4.856 "Güncelleme hazır · 0.4.856 → 0.4.857".
- Testler yayın zincirinde: tam paket **6 665 geçti · 82 atlandı · 0 hata**
  (576 dosya), sıkı hook kapısı yeşil, `npm run build` temiz, `git diff --check` 0.
  İlk ship koşumu sıkı hook kapısında H=50 ms altında bir hook zaman aşımıyla
  düştü (dosya tek başına 3/3 geçti); ikinci koşum yeşil.

### Önceki yayın (0.4.856)
- **0.4.856 yayınlandı** (`npm run ship -- patch`, kanal hattı: setup üretilmedi).
- Bu sürümde: 40/41 sınırı SENTETİK analiz yerine uygulamanın kendi analiz
  motoruyla (`analyzeLiveCells`) gerçek Chromium sayfasında doğrulandı — 40 yama
  → 40 tespit/40 satır/gizli 0; 41 yama → 41 tespit/40 satır/1 gizli. "Tümünü
  göster" 41 satırı DOM'a koydu, 41. satır GERÇEK fareyle seçildi (`[40]`,
  yeşil). 40 satırın görsel yerleşimi ölçüldü ve ekran görüntüsü alındı: liste
  iç kırpma 0, kart panel genişliğinde, panel 926/2844 px kaydırıyor, son satır
  tam görünüyor: **25/25**. Başlık: "Canlı liste: 40/41 sınırı gerçek motorla ve
  görsel yerleşimle doğrulandı".
- Doğrulama: iki kanalda manifest 0.4.856 · notlar birebir · `Votex.exe` hash'i
  bu turun derlemesi (`0c0c59ef0f6a90fa…`). Ekran: 0.4.856 "Güncel (0.4.856)",
  0.4.855 "Güncelleme hazır · 0.4.855 → 0.4.856".
- Testler yayın zincirinde: tam paket **6 659 geçti · 81 atlandı · 0 hata**
  (575 dosya), shuffle (seed 7) aynı, `npm run build` temiz, `git diff --check` 0.

### Önceki yayın (0.4.855)
- **0.4.855 yayınlandı** (`npm run ship -- patch`, kanal hattı: setup üretilmedi).
- Bu sürümde: 40 satır sınırı gerçek Chromium'da sürüldü; gizli satır çubuğu
  40 tespitte görünür kalıyordu (`[hidden]` satır içi `display:flex`e
  yeniliyordu) — CSS kuralıyla düzeltildi. Gerçek fare tıklamasıyla 45. gizli
  satır seçildi, geri dönüş 40 satıra indi, dar panelde taşma yok: **29/29**.
  Başlık: "Canlı liste: 40 satır sınırı gerçek arayüzde doğrulandı".
- Doğrulama: iki kanalda manifest 0.4.855 · notlar birebir · `Votex.exe` hash'i
  bu turun derlemesi (`4dc184c5d0d273d5…`). Ekran: 0.4.855 "Güncel", 0.4.854
  "Güncelleme hazır · 0.4.854 → 0.4.855".
- Testler yayın zincirinde: tam paket **6 657 geçti · 81 atlandı · 0 hata**
  (575 dosya), `npm run build` temiz, `git diff --check` 0.

### Önceki yayın (0.4.854)
- **0.4.854 yayınlandı** (`npm run ship -- patch`, kanal hattı: setup üretilmedi).
- Bu sürümde: Tespitler kartına **"Tümünü göster"** düğmesi geldi — 40 satır
  sınırı kalkınca gizli satırlar listeye girer ve seçilebilir; düğme sınırlı
  listeye döndürür. Başlık: "Canlı liste: 40 satırdan sonrasına erişim".
- Doğrulama: iki kanalda manifest 0.4.854 · notlar birebir · `Votex.exe` hash'i
  bu turun derlemesi (`a569db8c04675400…`). Ekran: 0.4.854 "Güncel", 0.4.853
  "Güncelleme hazır · 0.4.853 → 0.4.854".
- Testler yayın zincirinde: tam paket **6 656 geçti · 81 atlandı · 0 hata**
  (575 dosya), `npm run build` temiz, `git diff --check` 0.

### Önceki yayın (0.4.853)
- **0.4.853 yayınlandı** (`npm run ship -- patch`, kanal hattı: setup üretilmedi).
- Bu sürümde: metal birleştirme **varsayılan AÇIK**; boşluk eşiği 536 gerçek
  kayıtta donatı ağına göre ölçüldü ve **1 → 3 hücre** (≈2,9 m) yapıldı; kayıtlı
  operatör tercihi korunur. Başlık: "Metal birleştirme varsayılan açık, eşik
  donatı ağına kalibre".
- Kanallar: depo kanalı `D:\votex_Artemis` + uygulamanın kayıtlı kanalı
  `modules/dft_packager/dist/UpdatePackage`.
- Doğrulama: iki kanalda manifest 0.4.853 · notlar birebir · `Votex.exe` hash'i
  bu turun derlemesi (`970dbe432870bf31…`). Ekran: 0.4.853 "Güncel", 0.4.852
  "Güncelleme hazır · 0.4.852 → 0.4.853".
- Testler yayın zincirinde: tam paket **6 653 geçti · 81 atlandı · 0 hata**
  (575 dosya), `npm run build` temiz, `git diff --check` 0.

### Önceki yayın (0.4.852)
- **0.4.852 yayınlandı** (`npm run ship -- patch`, kanal hattı: setup üretilmedi).
- Bu sürümde: aynı Chromium sondası 380 px DAR panelde ve SAHA KART düzeninde
  de koştu — canlı ağaç (359 px kap, girinti 13,9 px), radar ağacı (378 px,
  17,6 px) ve 296 px kartlar (19,3 px); ok görünür, satır taşması 0, radar 40
  satırda kaydırıyor (671/190), ADAY ilk kategori. **34/34 kontrol geçti.**
  Kayıt paneli ekran görüntüsü de sonda üretir. Başlık: "Dar panel ve saha
  kartında ağaç/kategori render ölçümü".
- Kanallar: depo kanalı `D:\votex_Artemis` + uygulamanın kayıtlı kanalı
  `modules/dft_packager/dist/UpdatePackage`.
- Doğrulama: iki kanalda manifest 0.4.852 · notlar birebir · `Votex.exe` hash'i
  bu turun derlemesi (`d54f5fc68157c359…`). Ekran: 0.4.852 "Güncel", 0.4.851
  "Güncelleme hazır · 0.4.851 → 0.4.852".
- Testler yayın zincirinde: tam paket **6 645 geçti · 80 atlandı · 0 hata**,
  shuffle (seed 7) aynı, sıkı hook kapısı yeşil, `git diff --check` 0.

### Önceki yayın
- **0.4.851 yayınlandı** (`npm run ship -- patch`, kanal hattı: setup üretilmedi).
- Bu sürümde: gerçek Chromium'da bulunan iki görsel kusur düzeltildi — canlı
  liste üye girintisi (13,9 px) ve radar düz liste numaralandırması (0 → 1, 2, 3…).
  Gerçek sayfa ölçümü **20/20** geçti; kayıt kategorisinde ADAY grubu en üstte
  kilitlendi (44 hücre, 0 kırpık). Başlık: "Ağaç girintisi ve radar satır
  numarası — gerçek render doğrulaması".
- Kanallar: depo kanalı `D:\votex_Artemis` + uygulamanın kayıtlı kanalı
  `modules/dft_packager/dist/UpdatePackage`.
- Doğrulama: iki kanalda manifest 0.4.851 · notlar birebir · `Votex.exe` hash'i
  bu turun derlemesi (`2206b7e70fd8a9c8…`). Ekran: 0.4.851 "Güncel", 0.4.850
  "Güncelleme hazır · 0.4.850 → 0.4.851".
- Testler yayın zincirinde: tam paket **6 645 geçti · 80 atlandı · 0 hata**,
  shuffle (seed 7) aynı, sıkı hook kapısı yeşil, `git diff --check` 0.

### Daha önce
- **0.4.850 yayınlandı** (`npm run ship -- patch`, kanal hattı: setup üretilmedi).
- Bu sürümde: birleşik obje AĞACI (canlı 3B + 3B radar, varsayılan kapalı,
tıklayınca üyeler açılır) ve kayıt analizinde TÜRE göre kategori + adaylar
en üstte. Başlık: "Birleşik obje ağacı: canlı 3B, radar ve kayıt kategorisi".
- Kanallar: depo kanalı `D:\votex_Artemis` + uygulamanın kayıtlı kanalı
  `modules/dft_packager/dist/UpdatePackage`.
- Doğrulama: iki kanalda manifest 0.4.850 · notlar birebir · `Votex.exe` hash'i
  bu turun derlemesi (`a74cdcb3dae1776d…`). Ekran: 0.4.850 "Güncel", 0.4.849
  "Güncelleme hazır · 0.4.849 → 0.4.850".
- Testler yayın zincirinde: tam paket **6 644 geçti · 80 atlandı · 0 hata**,
  shuffle (seed 7) aynı, `git diff --check` 0. İlk `ship` koşumu sıkı hook
  kapısında (50 ms) makine yüküyle kırmızıydı; kapı tek başına yeşil koştu,
  ikinci `ship` tamamlandı — sürüm dosyaları ilk denemede yazılmadı.

### Daha eski
- **0.4.849 yayınlandı** (`npm run ship -- patch`, kanal hattı: setup üretilmedi).
- Bu sürümde: görünür satır sınırının DAVRANIŞ kanıtı (gerçek panelde 45+ tespit
  → 40 satır · 40/41 sınır testleri) + teşhis nesnesinde satır/gizli/toplam.
  Başlık: "Canlı liste sınırı: 40/41 davranış kanıtı".
- Kanallar: depo kanalı `D:\votex_Artemis` + uygulamanın kayıtlı kanalı
  `modules/dft_packager/dist/UpdatePackage`.
- Doğrulama: iki kanalda manifest sürümü 0.4.849 · notlar birebir · `Votex.exe`
  hash'i bu turun derlemesi (`4bf5242346b9079c…`). Ekran sınaması: 0.4.849
  kurulumu "Güncel (0.4.849)", 0.4.848 kurulumu "Güncelleme hazır · 0.4.848 → 0.4.849".
- Testler yayın zincirinde yeniden koştu: tam paket **6 636 geçti · 80 atlandı · 0 hata**,
  dosya sırası shuffle (seed 7) **6 636 geçti · 80 atlandı**, `git diff --check` çıkış 0.

### Daha önce
- **0.4.848 yayınlandı** (`npm run ship -- patch`, kanal hattı: setup üretilmedi).
- Bu sürümde: canlı liste görünür satır sınırı (40) + öncelik sırası (onaylı →
  ayak izi → tazelik); `matchAnchor` canlıda açık, oynatmada kapalı — testle kilitli.
  Başlık: "Canlı liste: görünür satır sınırı ve öncelik".
- Kanallar: depo kanalı `D:\votex_Artemis` + uygulamanın kayıtlı kanalı
  `modules/dft_packager/dist/UpdatePackage`.
- Doğrulama: iki kanalda manifest sürümü 0.4.848 · notlar birebir · `Votex.exe`
  hash'i bu turun derlemesi (`51a6b841862971f9…`). Ekran sınaması: 0.4.848
  kurulumu "Güncel (0.4.848)", 0.4.847 kurulumu "Güncelleme hazır · 0.4.847 → 0.4.848".
- Testler yayın zincirinde yeniden koştu: tam paket **6 633 geçti · 80 atlandı · 0 hata**,
  dosya sırası shuffle (seed 7) **6 633 geçti · 80 atlandı**, `git diff --check` çıkış 0.
- İlk `ship` koşumu Rust derlemesinde 5 dk araç sınırında kesildi; sürüm dosyaları
  0.4.848'de kaldı. İkili `npm run build:binary` ile derlendi, yayın
  `--publish-only` ile tamamlandı — ikinci bump yok, 0.4.848 tek bölüm.
- Önceki sürüm 0.4.847 (bina ayak izi) aynı kanallarda duruyor.
