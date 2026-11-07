# Boşluk çizimi için derinlik dilimli ısı haritası — analiz

Tarih: 26 Ekim 2026 · Sürüm incelenen: 0.4.402 · Kapsam: yalnız analiz (kod değişmedi)

## Hüküm (kısa)

**Yapılabilir, altyapının çoğu zaten var.** Eksik olan üç şey: (1) **yatay** dilim ısı haritası — bugünkü 2B harita `x–y` **kesiti**, yatay dilim `x–z` planı ister; (2) dilim üzerinde **elle boşluk çizimi** (fırça/poligon); (3) çizimin **geri alınabilir + kalıcı** kaydı. En büyük teknik sınır ölçüldü: **tek dilimde nokta seyrekliği** (gerçek arşiv CSV'sinde 5. dilim plan ızgarasının %11,9'u — 32²'de — ya da %4,9'u — 64²'de — dolu), yani yatay ısı haritası ham hâliyle **benekli** çıkar; bant kalınlığı ve "delik boyanmaz" kuralı tasarımın merkezinde olmak zorunda.

## Bugün ne var (kanıt)

| Parça | Nerede | Durum |
|---|---|---|
| Derinlik dilimleme (Y = derinlik, 1..N) | `ui/viewer/csvFilter.js` → `sliceDepths` · `sliceBandY` | ✅ çalışıyor, testli |
| Dilim kaydırıcı + otomatik tur | `index.html` `#csv-depth-slice` · `#csv-depth-play`, `ui/viewer/depthSliceAnimator.js` | ✅ (4–16 dilim) |
| Dilim bazlı yapı analizi | `ui/viewer/csvAnalysis.js` → `analyzeDepthSlices` (≤16 dilim) | ✅ (gerçek veride 45,8 ms/8 dilim) |
| 3B dilim plakası + "Dilim N/M" | `ui/viewer/csvOverlay.js:891-923` (`sliceBandPlate`) | ✅ yatay plaka |
| 2B ısı haritası | `ui/viewer/csvHeatmap.js` → `binCsvToGrid` / `renderHeatmapCanvas`; dilim değişince o dilimin noktalarıyla yenilenir (`ui/ui/csvPanel.js:898-903`) | ✅ ama **x–y kesiti** |
| Isı dokulu yatay düzlem deseni | `ui/viewer/groundMagneticOverlay.js:177,384` (`DataTexture` + `PlaneGeometry`) | ✅ yeniden kullanılabilir |
| Düzlemde tıklama → dünya noktası | `ui/viewer/routePlanner.js:92-101` (`raycaster.ray.intersectPlane`) | ✅ yeniden kullanılabilir |
| Geri al / ileri al | `ui/ui/undoRedo.js` (50 kayıt, `structuredClone`) + `ui/main.js:826-839` + `applyUndoEntry` (`main.js:1142-1171`) | ✅ altyapı; her özellik kendi etiket dalını ekliyor |
| Boşluk semantiği | `csvFilter` başlığı: negatif = boşluk; `ui/hybrid/lowField.js`: eşik medyan − 1,75σ → mavi tarama | ✅ ölçülmüş eşik kuralı |
| Otomatik çizim (elle değil) | `ui/viewer/builders/freeDraw.js` renk blob'ları | ⚠️ operatör çizimi değil |

Dilim/ısı haritası tarafında bugün **45 test** var (`csvFilter` + `csvAnalysis` + `csvHeatmap`).

## Veri gerçeği — gerçek arşiv CSV'leriyle ölçüm

Kaynak: `%APPDATA%\Votex\archive\csv_shots\shot-*/source.csv` (uygulamanın kendi arşivi). Ayrıştırma, uygulamanın kuralına göre yeraltı kümesi `x<0 && y<0 && z<0`.

| Dosya | Satır | Yeraltı | Y derinlik aralığı | 8 dilim nokta dağılımı | Plan (x–z) tümü 32²/64² | 5. dilim 32²/64² | 8 dilim x–z 128² binning |
|---|---|---|---|---|---|---|---|
| shot-1791115853 (en büyük) | 32 771 | 1 953 (%6,0) | −300…−7 | 300/274/243/224/204/187/250/271 | %80 / %37 | **%11,9 / %4,9** (204 nokta) | 2,4 ms |
| shot-1791052598 | 16 386 | 1 953 | −300…−7 | aynı | %80 / %37 | %11,9 / %4,9 | 7,3 ms |
| shot-1790811640 | 2 061 | — | — | — | — | — | biçim: `x;y;z;data`, ondalık virgül |

Okunması gerekenler:

- **Hiç boş dilim yok** (8 ve 16 dilimde 0 boş), yani dilim ısı haritası anlamlı bir yüzey üretir.
- **Ama tek dilim seyrek**: 5. dilimde 204 nokta, 32² planda 122 hücre → dolu hücre başına **~1,7 nokta**; 64²'de 200 hücre = %4,9. Bu yüzden yatay ısı haritasında hücrelerin çoğu **boş** olacak; "veri yok" ile "düşük alan" karıştırılmamalı (delik boyanmaz kuralı).
- Hesaplama ucuz: 8 dilimin x–z binned ısı haritası **2,4–7,3 ms** (128²). Mevcut dilim **analizi** (tespit motoru dahil) aynı dosyada **45,8 ms** → 3 oda, 1 metal. Isı haritası çizimi bu bütçenin yanında ihmal edilebilir.
- Dosya biçimleri değişiyor (sekme + tırnak, `;` + ondalık virgül, `,` + nokta). Çizim katmanı **kendi ayrıştırıcısını yazmamalı**; giriş zaten Rust `analyze_csv_data` yolundan geçiyor.

## Eksik olan (ölçülmüş boşluklar)

1. **Yatay dilim ısı haritası yok.** `binCsvToGrid(points, {xMin..xMax, yMin..yMax})` (`csvHeatmap.js:38-46`) x–y biniyor; `renderCsvHeatmap` da aynı eksenleri kullanıyor (`csvOverlay.js:1277`). Yani bugünkü 2B harita **x–derinlik kesiti**. Yatay dilim için x–z binning (ve hücre başına nokta yoksa `NaN` deliği) gerekir. 3B tarafında yatay plaka **var** (`sliceBandPlate`), 2B karşılığı yok — iki yüzey bugün farklı projeksiyonda.
2. **Dilim üzerinde çizim yok.** `raycaster.ray.intersectPlane` deseni var (rota planlayıcı) ama fırça/poligon, vuruş modeli (hangi dilim, hangi hücreler) ve canlı önizleme yok. `freeDraw` otomatik renk sınıflaması üretir; operatörün elle işaretlediği alan değildir.
3. **Boşluk işareti deposu yok.** `field_labels.json` konum (nokta) bazlı hüküm tutar (`src-tauri/src/field_labels.rs`), `hint_store` motorun kendi ipuçlarını yazar; **alan/poligon** kaydı ve şeması yok.
4. **Undo entegrasyonu eksik.** Yığın genel ama uygulama etiket zinciriyle (`main.js:1142-1171`: `alignment`, `color-change`, `clip-*`, `xray-toggle`). Yeni bir `void-stroke` dalı ve **vuruş gruplama** (her fırça pikselinde `pushState` değil, parmak kalkınca bir kez) şart; 50 kayıt sınırı aksi hâlde hızla dolar.
5. **Hacimsel veri her kaynakta yok.** CSV (x,y,z) ve legacy DIK seviyeleri hacim taşır; HİBRİT/görüntü yolu **tek yüzey** (derinlik hücre başına tahmin, dilim değil). Görüntüde "dilim ısı haritası" göstermek uydurma olur — bu özellik CSV/legacy ile sınırlı tutulmalı.

## Önerilen v1 — en küçük işe yarar hâli

- **Yer:** CSV VERİ sekmesi, mevcut dilim kaydırıcısının altında yeni kart ("Boşluk dilimi"). Yeni sekme yok.
- **Isı haritası:** seçili dilimin noktalarıyla **x–z plan** binning (128² arka tampon, tuval 320×320 kare). Boş hücre = delik (boyanmaz). Renk rampası mevcut `magneticCellColor`/`valueToPaletteColor`'dan.
- **Çizim:** fırça (daire, ekran px → plan hücresi); her vuruş kaydı `{ slice, yMin, yMax, cells:[…], areaM2 | cellCount }`. Alan, hücre alanından **ölçülür**; birim bilinmiyorsa m² yerine "hücre" yazılır (uydurma metre yok).
- **Görünüm:** 2B tuvalde yarı saydam dolgu + dış çizgi; 3B'de aynı dilim plakasına yapışık yarı saydam yama (plaka ve `sliceBandY` zaten var).
- **Geri al:** parmak kalkışında `pushState('void-stroke', { strokes })` (tam liste, delta değil); `applyUndoEntry` yeni dalda katmanı sıfırdan kurar ve tuvali tazeler. Ctrl+Z/Ctrl+Y hazır.
- **Dürüstlük kapıları:** çizilen alan **tespit değil, operatör işaretidir**; analiz listesine/sayaca girmez, "boşluk adayı" iddiası üretmez. Boş dilimde çizim serbest ama kart "bu dilimde ölçüm yok (N dilim boş)" uyarısını yazar.
- **Kalıcılık v1:** oturum/vaka JSON'una `voidStrokes` alanı (arşiv kaydına da yazılır). Rust tarafı ve ayrı dosya v2.

## v2 — ölçüm gerektiren adımlar

- **Poligon aracı** (köşe sürükleme, birleştirme/bölme): `legacyPassEdit` desenindeki saf sınır matematiği yeniden kullanılır.
- **İşaretten iddia:** çizilen alanın içindeki düşük alan oranı, çevre halkası kanıtı. Buradan "boşluk" iddiası üretilecekse **ayrışma ölçülmeli** (AUC/eşik); etiket olmadığı için "doğru" denemez (proje kuralı).
- **3B'de doğrudan çizim:** plaka raycast ile; ancak 22° yan görünümde plaka neredeyse kenar görünür → varsayılan editör 2B kalmalı.
- **Rapor entegrasyonu:** çizilen alanlar saha raporunda "operatör işareti" olarak, derinlik aralığı ve alanıyla listelenir.

## Riskler ve sınırlar

| Risk | Önlem |
|---|---|
| Dilim seyrekliği (%4,9–11,9 doluluk) → benekli harita | Dilim sayısını 8'de tut, bant kalınlığını yaz, delik boyama; ara değer **uydurma** |
| Eksen karışıklığı (y = derinlik ama 2B harita x–y) | UI'de eksen adı ve ok ("derinlik →") yaz; tek "dilim" tanımı |
| ELIC küre koordinatları (300 birim ≈ metre değil) | m² yalnız birim kanıtı varsa; yoksa hücre sayısı |
| 50 undo kaydı | Vuruş başına tek kayıt; vuruş sürerken kayıt yok |
| Otomatik dilim analizi ile çizim karışması | Çizim analizi tetiklemez; ayrı katman ve ayrı depo |
| Çizimin "tespit" sanılması | Etiket "operatör işareti", sayaçlara girmez |

## Ölçüm / kabul planı (uygulanırsa)

- **Saf modül testleri:** dilim→bant eşleme, x–z binning (delik `NaN`, uydurma 0 yok), vuruş→hücre→poligon, alan (m² ve hücre), boş dilim uyarısı, undo snapshot geri yükleme, birim yokken etiket.
- **Gerçek veri (arşiv 16k/32k CSV):** 8 dilimde boş dilim 0 kalmalı; 5. dilimde dolu hücre **122 (32²)** referansı ± sapma; binning < 10 ms; tuval 320×320, taşma 0.
- **Canlı DOM:** dilim değişince 2B tuval + 3B yama birlikte; Ctrl+Z katmanı kaldırır; Temizle; kart yeniden yüklemede aynı dilimi korur.
- **Regresyon:** mevcut 45 dilim/ısı testi + tam paket (2 727 test) + build.

## Maliyet tahmini

| Adım | Dosya | Satır (yaklaşık) | Test |
|---|---|---|---|
| v1 saf model (binning, vuruş, alan) | 1 yeni modül | 250–350 | 12–15 |
| v1 render + panel bağlama + CSS | 1 modül + panel + stiller | 200–300 | 6–8 |
| v1 undo dalı + kalıcılık alanı | `main.js` + oturum şeması | 40–80 | 3–4 |
| v2 poligon + rapor + iddia ölçümü | ayrı iş | 300+ | 15+ |

## Operatör kararları

1. **Dilim yönü:** yatay plan (x–z) mı, bugünkü kesit (x–derinlik) mi? *Öneri: yatay — "dilim" kelimesi bunu çağırıyor, 3B plakası da yatay.*
2. **Araç:** v1 fırça, v2 poligon mu? *Öneri: evet.*
3. **Çizilen alan analiz listesine girer mi?** *Öneri: hayır; ayrı "işaretten aday üret" adımı ve ölçümü.*
4. **Kalıcılık yeri:** oturum/vaka JSON'u mu, kendi dosyası mı (`voids.json`)? *Öneri: v1 vaka/oturum, v2 ayrı dosya.*

## Sonuç

Mevcut dilim, ısı haritası, 3B plaka, ray-plane ve undo parçaları birleşince özellik **yeni bir motor gerektirmiyor**. Gerçek iş: (a) x–z plan binning + delik kuralı, (b) fırça/vuruş modeli, (c) undo dalı ve kayıt. Ölçülen tek ciddi sınır veri seyrekliği; bu yüzden ilk sürümde dilim ısı haritası "ölçülen hücreler + delikler" olarak dürüst çizilmeli, ara değerle doldurulmamalı.
