# Boşluk · tünel · oda · metal birleştirme ve “boşluk içi metal”

Tarih: 10 Aralık 2026 · sürüm: 0.4.839

## İstek

Operatör: “boşluk tünel oda ve metal birleştirme için buton koyalım ve boşluk
içi metal, tünel içi metal, oda içi metal, hatta mezar ya da sandık içinde
metal gösterme olsun — bunu analiz et.”

## Ne yapıldı

**Dört düğme** — CANLI 3D > 🔎 Analiz kartında:

| Düğme | Varsayılan | Etkisi |
| --- | --- | --- |
| 🧩 Boşluk | AÇIK | Tünel/oda dışındaki birleşik boşluk gövdeleri (mezar · sandık · küp · belirsiz ölçü) |
| ↔ Tünel | AÇIK | Tünel ölçüsündeki birleşik gövdeler |
| ▭ Oda | AÇIK | Oda-mezar ölçüsündeki birleşik gövdeler |
| 🧲 Metal | **KAPALI** | Komşu metalleri tek öbekte birleştirir |

- Sınıf kuralı TEK yerde: `ui/live/metalInVoid.js` → `bodyClassOf`
  (tünel · oda · geri kalan boşluk). Düğme yalnız `aria-pressed` bayrağını
  çevirir; seçim `uiMemory.liveMergeClasses` ile oturumlar arası taşınır.
- Birleştirme sınıfı kapatılınca o sınıfın gövdesi listede **birleşik
  görünmez**; üyeleri tek tek kalır — uydurma gövde yok.
- Metal düğmesi varsayılan KAPALI: açıkken liste satırları değişir (öbekler),
  bu yüzden operatör açar. Kapalıyken liste bugünkü gibi kalır.

**“Boşluk içi metal” etiketi** — `ui/live/metalInVoid.js`:

- Metal tespitinin merkezi, **ölçülen** boşluk ayak izinin (kutu `x0..x1` /
  `z0..z1`, `structureMerge.detectionBox`) içindeyse etiket yazılır.
- Etiket gövdenin KENDİ biçiminden gelir:
  `TÜNEL İÇİ METAL` · `ODA İÇİ METAL` · `MEZAR İÇİ METAL` ·
  `SANDIK İÇİ METAL` · `KÜP İÇİ METAL` · biçim bilinmiyorsa
  `BOŞLUK İÇİ METAL`.
- Yuva: birleşik gövde **veya** birleşmemiş tek boşluk/tünel/oda tespiti.
  Yani birleşme olmasa da metalin bir boşluk ayak izinde olduğu yazılır.
- İki taraf da derinlik taşıyorsa `DEPTH_TOLERANCE_M` (0,5 m) üstü ayrışan
  metal “içinde” sayılmaz. Derinlik okunamıyorsa çelişki uydurulmaz; gerekçe
  `derinlik karşılaştırılamadı` der.
- Birden çok yuva içeriyorsa **en küçük ayak izi** seçilir (en yakın yuva).
- Etiket metal düğmesinden BAĞIMSIZ yazılır: düğme yalnız öbeklemeyi yönetir.
- Liste satırı etiketi basar (`formatObjectRow`); obje kartında “Yuva” alanı
  gerekçeyi yazar. Panel kendi cümlesini kurmaz.

## Analiz: bu hüküm ne kadar güçlü?

**Geometri ölçülür, “hazine” hükmü VERİLMEZ.** Etiket “metal, ölçülen boşluk
ayak izinin içinde” demektir. Metal tespitinin kanıtı genliktir
(`metalSignature`), boşluğun kanıtı düşük alandır. İkisi aynı kutuya düşse de
“boşlukta değerli metal var” sonucu bu modülden çıkmaz; kart bunu yazmaz.

## Ölçüm

**1) Sentetik, üretim zinciri** (`ui/live/__tests__/liveAnalysis.test.js`):
güçlü metal tepesi geniş düşük alanın merkezinde → motor tünel + metal üretir,
satır `TÜNEL İÇİ METAL` alır; tüm boşluk sınıfları kapatılınca etiket yok.

**2) Gerçek kayıtlar** (`scripts/metalsInVoidProbe.mjs`, en yeni 12 + bilinen 3
= 15 kayıt × 5 duyarlılık = 75 koşum; rapor `reports/canli-sinyal/metal-bosluk.md`):

- Metal tespiti: **723** · boşluk ayak izi içinde: **0**.
- Boşluk/tünel/oda tespiti: **285** (10/15 kayıtta > 0) · birleşik gövde: **0**
  · birleşik metal öbeği: **66**.
- En yakın metal ↔ boşluk kutusu: **0,0 m** (kenar teması) — buna karşın
  metal MERKEZİ hiçbir yuva ayak izine düşmüyor.
- Derinlik kapısı ile elenen metal: **0** (kutu içinde olan yok); yani sebep
  eşik/derinlik zinciri değil, **geometri**: metaller boşluk ayak izinin dışında.

Önceki sondanın “gövde 0” sonucu yanıltıcıydı: yalnız birleşik gövde sayılıyordu.
Bu turda yuva = tek `void/tunnel/chamber` tespiti de sayıldı; 10 kayıtta yuva
VAR, etiket yine 0 — **bu 15 kayıtlık örneklemde**. Etiket bozuk değil.

### 2b) Tüm arşivde etiket kanıtı (10 Aralık 2026)

Yeni sonda `scripts/metalsInVoidScan.mjs` **477 boş olmayan kaydın tamamını**
(493 `.bin` içinde 16 tanesi 0 bayt) aynı üretim zincirinden geçirdi, %50
duyarlılıkla:

- Metal tespiti **3 033** · boşluk/tünel/oda tespiti **1 963** (371 kayıtta) ·
  **boşluk ayak izi içinde 4** (4 kayıtta).
- Kutu teması 0,0 m olan kayıt **265** · derinlik kapısında elenen metal **21**.
- Hata **4** kayıt (ölçülemedi).

Etiketli 4 kayıt (`reports/canli-sinyal/metal-bosluk-tarama.md`):

| kayıt | metal | boşluk | içinde |
| --- | --- | --- | --- |
| `cihaz-ble-20261205-174129-322.bin` | 1 | 4 | 1 |
| `cihaz-ble-20261205-012523-130.bin` | 9 | 12 | 1 |
| `cihaz-ble-20261204-213010-763.bin` | 17 | 8 | 1 |
| `cihaz-ble-20261202-142355-792.bin` | 2 | 2 | 1 |

Sonda bu 4 kayıtta **beş duyarlılıkta** yeniden koştu
(`reports/canli-sinyal/metal-bosluk-etiket-kaniti.md`, 20 koşum): metal **128** ·
içinde **20** · boşluk **130** · derinlik kapısı **4** · **18/20 koşumda etiket**
(`BOŞLUK İÇİ METAL`). `…213010-763` kaydı %65 ve %80'de içinde 0'a düşüyor.
Panele yazılan örnek satır:

> 3 · BÖLGE (metal) · 3.0 × 74.2 m · 3.8 birim derinlik · kanıt 106 hücre ·
> oksitlenmiş taban metal · **BOŞLUK İÇİ METAL** · %82 güven · güçlü

Yani “İÇİ METAL” etiketi artık yalnız sentetik taramada değil, **gerçek
kayıtlarda** da yazılıyor. Sınır: bu 4 kayıtta yuva, 8 m'den büyük **BÖLGE**
ölçüsündedir (`shape: "region"` → sözlükte tür sözcüğü yok, genel etiket
seçilir) ve etiketli metal de bölge sınıfı geniş bir anomalidir — kompakt bir
metal objesi değildir. Etiket yine yalnız geometriyi söyler.

**3) Arayüz dürüst durum** (`metalVoidStatusText`): metal varken yuva yoksa
`3 metal · boşluk ayak izi ölçülmedi — metal için yuva yok`; yuva var ama
hiçbiri metali içermiyorsa `… · 4 boşluk ayak izi var, hiçbiri metali
 içermiyor (en yakın 2,0 m)`; kutu içinde olup yalnız derinlik yüzünden
elenen varsa `… · 1 metal kutunun içinde ama derinlik uyuşmuyor` yazılır.
Bu satır `#live-analysis-note` künyesine eklenir. Künye önceden yalnız
`birleşik:` içeren notu basıyordu; **süzgeç kaldırıldı** — etiket ve durum
satırı artık görünür (ölçüldü, aşağıdaki canlı koşum).

**4) Canlı sayfa, dört düğme** (`npm run test:e2e:live-merge-buttons`,
`scripts/mergeButtonsPanelProbe.mjs`, Vite + Chromium CDP, **18/18 GEÇTİ**;
rapor `reports/canli-sinyal/birlestirme-dugmeleri-tiklama.md`, ekran
`birlestirme-dugmeleri.png`): sentetik 12 × 12 m tarama (geniş düşük alan =
oda, içinde metal) köprüden akıtıldı; GERÇEK “Analiz Et” 2 satır üretti.
Dört düğme GERÇEK `.click()` ile çevrildi: her biri yalnız kendi
`aria-pressed`ünü değiştirdi ve `localStorage.votex-ui-memory-v1.liveMergeClasses`
yazıldı; hedef satırı tıklanarak seçildi ve metal düğmesi çevrildikten sonra
AYNI satır seçili kaldı, hedef rehberi açık kaldı. Künye bu koşumda dürüst
sebebi yazdı: “1 metal kutunun içinde ama derinlik uyuşmuyor (en yakın 0,0 m)”.

## Testler

- `ui/live/__tests__/metalInVoid.test.js` 16 (öbek · kutup · derinlik ·
  hücre adımı yok · kutu içi/dışı · en küçük yuva · etiket sözlüğü · sınıf
  varsayılanı).
- `ui/live/__tests__/liveAnalysis.test.js` +1 (uçtan uca etiket; sınıf
  kapatma).
- `ui/live/__tests__/livePanel.test.js` +1 (düğme durumu + tercih yazımı).
- `ui/app/__tests__/uiMemory.test.js` +1 (gidiş-dönüş, bozuk kayıt).
- `scripts/metalsInVoidProbe.test.js` 4 + opt-in gerçek koşum.
- `scripts/metalsInVoidScan.test.js` 4 (liste/özet/rapor sözleşmesi + opt-in tarama).
- Hedefli paket: `ui/live` · `ui/hybrid` · `ui/app` · `scripts` **4 206 geçti**.

## Sınır

- 3B sahne çizimi DEĞİŞMEDİ: yeni etiket listede ve obje kartında. Metal
  öbekleri 3B gövde olarak çizilmez (sahne `analysis.bodies` okur).
- Derinlik modelin tahminidir (cihaz z değeri göndermiyor); etiket yine de
  yalnız “aynı ayak izi + uyumlu tahmini derinlik” der.
- Gerçek kayıtta tetiklenme kanıtı VAR (10 Aralık 2026): 15 kayıtlık eski
  örnekte merkez örtüşmesi 0'ydı, ama 477 kaydın taramasında 4 kayıt etiket
  üretti (yukarı §2b). Etiketli yuvalar BÖLGE ölçüsünde ve metal de bölge
  sınıfıdır; tünel/oda/mezar/sandık sözcüğü bu 4 kayıtta çıkmadı.
- Yeni kayıtlarda etiketi saymak için: `VOTEX_METALS_VOID_SCAN=1 npx vitest run
  scripts/metalsInVoidScan.test.js` (tarama raporu) ve `VOTEX_METALS_VOID_AUDIT=1
  … npx vitest run scripts/metalsInVoidProbe.test.js` (kanıt raporu).
- Düğme koşumu SENTETİK taramadır (donanım yok); kanıt düğme davranışı ve
  dürüst künye içindir, gerçek kayıt etiketi için değil.
