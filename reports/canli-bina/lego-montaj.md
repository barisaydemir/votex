# Lego montajı — gerçek kayıtlarda parça → geçme → gramer

<!-- AUTO:s0 -->
Koşum: 2026-12-13T13:50:00.685Z · klasör: `C:\Users\cpbar\AppData\Roaming\Votex\recordings`
Zincir: kayıt → `pointsOf` → `planRecording` → `buildDataGrid` → `analyzeLiveCells` (üretim) · hassasiyet %50
Örneklem: **636 kayıt** (atlanan 4).

Bu set, operatörün tanımladığı **simetrik betonarme binadır**: düz dikdörtgen prizma, beton + donatı; binada tünel/boşluk/oda YOKTUR. Yani 0 kapalı oda, yer gerçeğiyle çelişmez — aşağıdaki süpürme bunu eşikten ayırır.
<!-- /AUTO:s0 -->

## 0) Fikstür kapısı (sentetik, eşiklerin kaynağı)

<!-- AUTO:s1 -->
- Ölçüm notu: 0) Fikstür kapısı (sentetik, eşiklerin kaynağı)

Sayılar bu raporda tekrarlanmaz; tek kaynak `ui/hybrid/__tests__/structureAssembly.test.js`:
4 duvarlı oda → 1 kapalı bileşen · bir kenarı eksik oda (4 varyant) → 0 · karıştırılmış kontrol → 0 · `MIN_RING_WALLS` 4 → 5 mutasyonu → 0.

Köşe toleransı 0 ve artık üst sınırı 0 bu fikstürden ölçüldü (köşeler tam hücrede birleşiyor).
<!-- /AUTO:s1 -->

## 1) Gerçek veri — başlık sayılar

<!-- AUTO:s2 -->
- Ölçüm notu: 1) Gerçek veri — başlık sayılar

| ölçüm | değer |
|---|---:|
| işlenen kayıt | **636** |
| kapalı bileşen çıkan kayıt | **0 / 636** (0.0%) |
| toplam kapalı bileşen | **0** |
| kayıt başına kapalı bileşen p50 / p90 / maks | 0 / 0 / 0 |
| KONTROL (karıştırılmış manyetik) kapalı bileşen | **0** (0 kayıt) |
<!-- /AUTO:s2 -->

## 2) Kapalı bileşen dağılımı

<!-- AUTO:s3 -->
- Ölçüm notu: 2) Kapalı bileşen dağılımı

| kayıt başına kapalı | kayıt sayısı |
|---:|---:|
| 0 | 636 |
| 1 | 0 |
| 2 | 0 |
| 3 | 0 |
| 4+ | 0 |
<!-- /AUTO:s3 -->

## 2b) Eşik süpürmesi (ölçüm — üretim değeri buradan seçilir)

<!-- AUTO:s4 -->
- Ölçüm notu: 2b) Eşik süpürmesi (ölçüm — üretim değeri buradan seçilir)

Aynı üretim parçaları, farklı köşe toleransı ve birleştirme boşluğu ile koşuldu. Amaç: gerçek duvarlar hücre hücre kaydığı için 0 toleransın kapıyı hiç açmaması sorununun ölçülmesi.

| köşe toleransı (hücre) | birleştirme boşluğu (hücre) | kapalı bileşen | kayıt |
|---:|---:|---:|---:|
| 0 | 0 | 0 | 0 / 636 |
| 1 | 0 | 0 | 0 / 636 |
| 2 | 1 | 0 | 0 / 636 |
| 3 | 1 | 0 | 0 / 636 |
<!-- /AUTO:s4 -->

## 3) Grammar türü dağılımı (üretilen tarifler)

<!-- AUTO:s5 -->
- Ölçüm notu: 3) Grammar türü dağılımı (üretilen tarifler)

| tür | adet | ne demek |
|---|---:|---|
| `roomPrism` | 0 | kapalı oda prizması (plan halkası + ölçülü taban) |
| `corridorSweep` | 68 | iki duvar arasında D-kesiti süpürme (uçlar ölçülmedi) |
| `wallPanel` | 2642 | tek duvar, sıfır kalınlıklı panel ("tek yüz") |
| `planRing` | 0 | derinlik ölçülmedi: yalnız plan halkası (kapalı hacim yok) |
| **toplam tarif** | **2710** | |
<!-- /AUTO:s5 -->

## 4) Ölçülemeyen eksenler (null kaldı)

<!-- AUTO:s6 -->
- Ölçüm notu: 4) Ölçülemeyen eksenler (null kaldı)

| eksen | null sayısı | neden |
|---|---:|---|
| duvar kalınlığı `wallThicknessM` | **2710 / 2710** | tek derinlik haritası iki yüzü göstermez |
| yükseklik `heightM` | **0 / 2710** | derinlik ölçülmedi (plan halkası) |
| derinlik `depthM` | **0 / 2710** | hücrede derinlik yok |

### Doluluk vokseli (serbest biçim yedeği)

- Dolu voksel: **16653** · boş voksel: **579884** · oy veren hücre: **16653**.
- Ölçülebilen duvar kalınlığı: **19 / 2778** duvarda (medyan 1 m). Kalanı tek noktadan ölçülemez — `null`.
<!-- /AUTO:s6 -->

## 5) Kapalı bileşen çıkan kayıtlar

<!-- AUTO:s7 -->
- Ölçüm notu: 5) Kapalı bileşen çıkan kayıtlar

Bu sette kapalı bileşen çıkan kayıt YOK. Kayıt başına sayılar `lego-montaj-kayitlar.csv` dosyasında (her satır bir kayıt).
<!-- /AUTO:s7 -->

## 6) Hüküm (ölçümden)

<!-- AUTO:s8 -->
- Ölçüm notu: 6) Hüküm (ölçümden)

- Gerçek sette **0 kapalı bileşen** var; 0/636 kayıtta en az bir tane.
- Eşik süpürmesi: tolerans 0/boşluk 0 → 0 · tolerans 1/boşluk 0 → 0 · tolerans 2/boşluk 1 → 0 · tolerans 3/boşluk 1 → 0.
- Kontrolde **0** kapalı bileşen: gerçek veri kontrolün altında kalmıyor → kapı gürültüyü yapı saymıyor.
- Kapalı oda iddiası **"model"**dir: taban ölçülür, tavan ölçülmez (`ceilingMeasured=false`), duvar kalınlığı null.
<!-- /AUTO:s8 -->

## 7) Sınırlar

<!-- AUTO:s9 -->
- Ölçüm notu: 7) Sınırlar

- Tek derinlik haritası: duvar kalınlığı ve tavan ölçülemez. Duvar paneldir, tavan yalnız kesikli kenardır.
- Derinlik cihazın z ekseni değil, `depthAnalysis` modelinin tahminidir; "ölçülen derinlik" değil "model derinliği".
- Köşe toleransı 0 hücre ve artık üst sınırı 0 hücre **sentetik fikstürden** ölçüldü. Gerçek veride duvarlar hücre hücre kayar; sahada etiketli binayla yeniden ölçülmeden gevşetilmemeli.
- KONTROL değerleri karıştırılmış manyetiktir: doku korunur, konum bozulur. "Kanıt yok" ile "sinyal yok" aynı şey değildir.
- Bu sonda eşik DEĞİŞTİRMEZ; yalnız üretim çıktısını sayar. Eşik kararı süpürme tablosundan (2b) ve fikstürden (0) gelir.
- Kayıt başına döküm: `reports/canli-bina/lego-montaj-kayitlar.csv` (636 satır).
<!-- /AUTO:s9 -->

## 6b) Pozitif / negatif kontrol (gerçek kayda gömülü oda)

<!-- AUTO:s10 -->
- Ölçüm notu: 6b) Pozitif / negatif kontrol (gerçek kayda gömülü oda)

- Kayıt: `cihaz-ble-20261213-113347-960.bin` · 586 nokta · ızgara 30×30 · çerçeve 30 × 30 m.
- Gömülen oda: **6 × 6 m** (6 hücre kenar), aynı koordinat ölçeğinde.
- Aynı üretim yolu (`analyzeLiveCells` → montaj): **pozitif kontrol 1 kapalı bileşen**, oda tarifi 1.
- Negatif kontrol (bir duvar açık): **0 kapalı bileşen** — kapı açık halkayı kapatmıyor.
- Sonuç: 636 kayıttaki 0 kapalı bileşen, montaj yolunun kapalı odayı kuramamasından DEĞİL, kayıtlarda kapalı dört kenar bulunmamasından geliyor.
- Test: `scripts/assemblyPositiveControl.test.js` **varsayılan `npm run test:js` içinde koşar** (opt-in kapı yok). Kayıt klasörü yoksa `it.skipIf` ile GÖRÜNÜR biçimde atlanır; bu makinede klasör var, test koştu (1/1 geçti).

Çalıştırma (varsayılan test paketinin içinde, ayrı komut gerekmez):

```bash
npm run test:js                # scripts/assemblyPositiveControl.test.js KOŞAR (kayıt klasörü varsa)
VOTEX_BUILDING_ASSEMBLY_AUDIT=1 npx vitest run scripts/buildingAssemblyProbe.test.js   # 636 kayıt + bu rapor
```
<!-- /AUTO:s10 -->

## 7b) Eşik kararı (süpürmeden)

<!-- AUTO:s11 -->
- Ölçüm notu: 7b) Eşik kararı (süpürmeden)

- Üretim değerleri **köşe toleransı 0 hücre · birleştirme boşluğu 0 hücre**; fikstürde köşeler tam hücrede birleştiği için artık 0 ölçüldü.
- Süpürme tablosu (0 / 1 / 2 / 3 hücre) kapalı bileşen sayısını DEĞİŞTİRMEDİ. Yani sınır eşik değil, VERİNİN KENDİSİ: kayıtlarda kapalı dört kenar yok, açık duvar çizgileri var.
- Kapalı oda için dört kenarın da duvarla kaplı olması gerekir; bu sette halkayı kuracak dördüncü kenar yok.
- Bu yüzden eşik BÜYÜTÜLMEDİ. Büyütmek, duvarı olmayan yeri oda saymak olurdu (kanıt kadar iddia). Fikstür ölçümü (4 duvar → 1 oda, kırpık → 0) aynen geçerli.
<!-- /AUTO:s11 -->

## 8) Sonraki adım

<!-- AUTO:s12 -->
- Ölçüm notu: 8) Sonraki adım

1. Kapalı bileşen çıkan kayıtları operatörle karşılaştır: gerçek oda mı, model artefaktı mı?
2. Sahada etiketli binada köşe toleransını ölç (hücre kayması); bugünkü 0 değeri fikstürden.
3. Aynı duvarı iki taraftan gören çok geçişli tarama geldiğinde `occupancyGrid` kalınlığı ve tavanı ölçebilir; o zaman prizma "model" olmaktan çıkar.
<!-- /AUTO:s12 -->
