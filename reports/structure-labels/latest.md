# Sahada doğrulama işaretleri → paket → etiketli sınama (0.4.381)

Bu turda **akış** kuruldu: operatörün `confirmed` / `rejected` kararı artık arşiv
kaydının paketine yazılıyor ve etiketli sınama bu GERÇEK kararları okuyabiliyor.
Aşağıdaki sayılar iki ayrı şeyi kanıtlar ve karıştırılmamalıdır:

- **Okuyucu/eşleştirici çalışıyor** — fikstürle ölçüldü (aşağıda).
- **Kanıtın ayrıştığı ölçülmedi** — gerçek arşivde henüz **0 etiket** var.

## Akış (tek yol)

| Adım | Yer | Kural |
|---|---|---|
| İşaret | GÖRÜNTÜ sekmesi → yapı kartı | `✓ Doğrulandı` / `✗ Reddedildi`; aynı düğmeye ikinci basış kararı **geri alır** |
| Sözlük | `ui/viewer/structureLabels.js` | `confirmed` · `rejected` — `reviewed` KARAR DEĞİLDİR (inceleme işareti) |
| Kayıt | aynı modül | yapının **ÖLÇÜLEN** normalize merkezi (`nx`/`ny`); ölçü yoksa `null`, uydurma `0` yok |
| Yazım | `ui/main.js` → `set_structure_labels` → `archive::set_structure_labels` | arşiv kaydının `surface.json`ı → `structures.labels`; liste BÜTÜN olarak yazılır |
| Okuma | `src-tauri/src/structures/archive_audit.rs` (`--ignored`) | etiket, yapının ölçülen merkezine göre ±0,02 normalize içinde en yakın yapıyla eşlenir |
| Karar | `src-tauri/src/structures/label_calibration.rs` | yetersiz etiket → **ölçülemedi**; AUC < 0,75 → **eşik REDDEDİLİR** (dosya yazılmaz) |

Neden ölçülen merkez: liste sırası (`chamber-0`, `chamber-1`…) yeniden analizde
kayar; sıraya bağlı bir etiket sessizce BAŞKA bir yapıya geçerdi. Konum kimliği
kaymaz, eşleşmeyen karar da gizlenmez — sayılır ve yazılır.

Paket yazımı **şema toleranslıdır**: `surface.json` tip olarak çözülmüyor,
yalnız `structures.labels` alanı değiştiriliyor. Eski bir kayıtta yeni alanlar
eksikse operatör yine işaretleyebilir ve kaydın geri kalanı bayt bayt korunur
(0.4.381'de ölçüldü: gerçek arşivde 50 kayıttan biri `surface.json` taşımıyor —
Legacy kayıt — ve etiketli sınama onu "yok/bozuk" diye AYRI sayıyor).

## Ölçüm 1 — gerçek arşiv (etiket yok)

```
VOTEX_ARCHIVE_DIR="$APPDATA/Votex/archive" \
  cargo test --manifest-path src-tauri/Cargo.toml --lib \
  labeled_structure_decisions -- --ignored --nocapture
```

```
surface.json yok/bozuk kayıt: 1
etiket: 0 · eşleşen: 0 · onaylı 0 · reddedildi 0

  ÖLÇÜLEMEDİ — yeterli etiket yok: 0 onaylı · 0 reddedildi (her sınıfta en az 4)
  Eşik iddiası kurulmadı.
```

**Hüküm yok** — bu satır bir başarısızlık değil, ölçümün dürüst hâlidir. Sınama
etiket biriktikçe kendiliğinden ayrışma ölçer.

## Koşum 2026-10-23 (0.4.381 yayınından sonra) — hâlâ 0 etiket

Yayından sonra arşiv yeniden tarandı; sonuç değişmedi çünkü **hiçbir yapı
henüz işaretlenmedi** (arşiv klasörü en son 19 Ekim'de yazılmış, özellik
0.4.381 ile geldi):

| Ölçüm | Değer |
|---|---|
| `Votex/archive` kayıt | 50 (tekil görüntü 14) |
| `structures.labels` alanı taşıyan kayıt | **0 / 50** |
| Etiket (confirmed / rejected) | **0 / 0** |
| Etiketlenebilir yapı havuzu | 62 oda-mezar-şaft · 173 tünel · 93 metal = **328** |
| Sınamanın çıktısı | `ÖLÇÜLEMEDİ — yeterli etiket yok: 0 onaylı · 0 reddedildi` |

**AUC yok** — iki sınıftan biri bile boşken AUC tanımsızdır; `0,5` ya da
`ölçüldü` diye yazmak uydurma olurdu.

Makinedeki tek gerçek operatör kararları: `Votex/settings.json` →
`legacyFieldSessions` içinde **2 `confirmed`, 0 `rejected`** (21 Eylül,
`legacy-dik-shape-4` ve `-2`). Bunlar (a) LEGACY DIK hattının tespitleri —
görüntü yapıları değil, (b) bir reddedilmiş örnek yok → bu sınama onlarla da
AUC üretemez. Ayrı bir hatta ait iki onayı görüntü etiketine saymak, etiketi
uydurmak olurdu.

İlk anlamlı ölçüm için gereken asgari iş: **aynı türde 4 onaylı + 4 reddedildi**
(8 karar) — 328 yapılık havuzda tek-iki haritada çıkar.

## Ölçüm 2 — fikstür: okuyucu/eşleştirici (KANIT İDDİASI DEĞİL)

Gerçek arşivden 2 vaka kopyalandı, `structures.labels`a **12 etiket** yazıldı:
4 onaylı · 6 reddedildi · 2 tanesi bilerek hiçbir yapıya denk gelmeyen konuma
(`0.999, 0.999`).

```
surface.json yok/bozuk kayıt: 0
etiket: 12 · eşleşen: 10 · onaylı 4 · reddedildi 6
  eşleşmedi: …·chamber-99 (chamber, 0.999, 0.999): yapı bulunamadı
  eşleşmedi: …·chamber-99 (chamber, 0.999, 0.999): yapı bulunamadı

  Eşiği geçen özellikler (öneri üretilebilir; bu denetim dosya YAZMAZ):
  ✔ chamber.class_margin · AUC 0.750 · onaylı 4 · red 4
  ✔ chamber.snr · AUC 1.000 · onaylı 4 · red 4
  ✔ chamber.symmetry_index · AUC 1.000 · onaylı 4 · red 4
```

Buradaki AUC'ler **döngüseldir**: etiketler yapı sırasına göre konduğu için
kanıtla etiket aynı kaynaktan geliyor. Bu koşum yalnız üç şeyi kanıtlar:
etiket okunuyor, yapı konuma göre eşleşiyor, eşleşmeyen karar sayılıyor ve
karar fonksiyonu AUC üretiyor. **"Kanıt onaylıyı reddedilenden ayırıyor"
DENMEZ** — bunun için operatörün sahada işaretlediği etiketler gerekir.

## Sınırlar (dürüst)

- **Elle işaret şart**: sınama "doğrulanmış vaka" uydurmaz; pakette etiket ne
  kadarsa ölçüm o kadar. Her sınıfta en az 4 etiket (tür başına) gerekir.
- **Konum toleransı** ±0,02 normalize: 24 m'lik haritada ≈ 0,48 m, 50 m'de ≈ 1 m.
  Daha yakın iki yapı varsa en yakını seçilir; hiçbiri yoksa etiket "eşleşmedi".
- **Eşik yazımı yok**: bu turda hiçbir eşik dosyası üretilmedi ve üretilmeyecek;
  AUC ≥ 0,75 olsa bile yazım ayrı ve bilinçli bir iştir.
- **Yeniden analiz yeni arşiv kaydı açar**: etiketler eski kayıtta kalır (yeni
  kare, yeni paket). Kararları yeni kayda TAŞIMA/birleştirme bu turda YOK.
- **Ölçülen kanıtlar** paketteki yapı alanlarından okunur (duvar desteği, yol
  desteği, sınıf marjı, SNR, simetri, alan gücü); sınama yeni bir kanıt üretmez.

## Canlı DOM (vite 1436, tarayıcı)

Gerçek sayfa üzerinde `renderStructureList` ve `main.js`in bağladığı düğme
koşuldu:

- kartta iki düğme basıldı (`✓ Doğrulandı` 75,9 × 28,1 px · `✗ Reddedildi`
  74,9 × 28,1 px) ve ikisi de ölçülen çapayı taşıdı (`nx=0.35`, `ny=0.82`),
- düğmeye tıklama `state.surfaceState.structures.labels`a kaydı yazdı:
  `{focusId:"chamber-0", kind:"chamber", status:"rejected", nx:0.41, ny:0.27}`,
- özet satırı `Saha doğrulaması: 1 reddedildi` oldu, paketten gelen kararda düğme
  `active` + rozet `✓ Doğrulandı`,
- arşiv kimliği olmayan tarayıcıda durum satırı dürüstçe
  `Saha doğrulaması bu oturumda — arşiv kaydı yok, pakete yazılamadı` yazdı
  (uydurma "kaydedildi" yok),
- konsolda bu turdan kaynaklanan hata yok (yalnız tarayıcıda beklenen "Tauri
  yok" uyarıları).

## Ölçüm (test)

- Rust lib **385 test** (12 ignored — arşiv sınamaları dâhil), yeni:
  `label_calibration` 6 (AUC, eşitlik, yetersiz etiket → ölçülemedi, örtüşen
  kanıt → eşik reddi, ayrışan kanıt → öneri, tür başına ölçüm) +
  `archive::tests::writes_and_relists_operator_structure_labels` (yazma/geri
  okuma, geçersiz durum reddi + dosya değişmez, `surface.json`suz kayıt hatası,
  `archiveId` sızıntısı yok).
- JS **173 dosya / 2267 test**, yeni 15: `structureLabels` (10) +
  `structureListVerdicts` (5: düğme/çapa, tıklama, paketten gelen kararın
  işaretli görünmesi, rozet/özet, bozuk etiket listesi).

## Toplu inceleme turu (0.4.382) — 328 yapı nasıl işaretlenir

Karar yazımı 0.4.381'de hazırdı ama yapı başına iki tıklama (kart → düğme)
328 yapıda tur başına ~20 dakika demekti. Tur bunu **klavyeye** indiriyor:
YAPILAR fold'undaki `▶ Doğrulama turu` ekrandaki kartları sırayla gezer,
yapıyı 3B'de odaklar ve tuşla karar verir.

| Tuş | Etki | Pakete yazım |
|---|---|---|
| `Enter` | ✓ Doğrulandı | var |
| `X` | ✗ Reddedildi | var |
| `Boşluk` | atla | **yok** (karar değildir; sayaçta "atlandı") |
| `Esc` | turu bitir | verilmiş kararlar kalır |

Kurallar TEK yerde: `ui/ui/labelTour.js` (saf `tourCandidates` ·
`formatTourProgress` · `formatTourSummary` + denetleyici). Tur **kendi yapı
listesini üretmez**: kartları `#structure-list` DOM'undan okur, yani gördüğü
şey operatörün gördüğü listedir (güven çubuğu altında kalan yapı turda da
yoktur). İşaretli kart (`data-label-status`) turda **sorulmaz** — tekrar
işaret istemek yanlış karar üretir. Karar `applyStructureVerdict`e gider, yani
kart düğmesiyle **aynı** yol (arşiv paketi yazımı, aynı düğmeye ikinci basış =
geri alma); turun ikinci bir etiket deposu yok.

Tur, inceleme birimi değişince kapanır: yeni kare (`votex:pending-file-set` →
`stopLabelTour("newImage")`, temizlikten ÖNCE) ve arşivden yeni kayıt
(`stopLabelTour("newRecord")`). Kapanmazsa kuyruk eski kaydın `focusId`lerini
yeni haritada işaretlerdi.

Karar tuşları bir FORMA yazılırken yutulmaz (`isTextEntryTarget`: input /
textarea / select / contenteditable): kart içindeki KOT alanına "12" yazmak
istediğinde `X`/`Espa` yapıyı reddetmez, tur açık kalır ve alandan çıkınca
kaldığı yapıdan devam eder. Yoksa yazı yerine yanlış karar pakete yazılırdı.

### Canlı ölçüm (vite 1430, gerçek DOM, `window.__applySurface` ile fikstür)

3 yapılık liste (1'i önceden `rejected` işaretli):

- düğme → `1/2 · 0 ✓ · 0 ✗ · Enter ✓ · X ✗ · Boşluk atla · Esc bitir`,
  `.sc-tour-active` eklendi, işaretsiz kartlar `opacity 0.55`, sorulan kart
  `chamber-1` (işaretli `chamber-0` atlandı),
- `Enter` → kart `data-label-status="confirmed"`, özet
  `Saha doğrulaması: 2 doğrulandı`, ilerleme `2/3 · 1 ✓ · 0 ✗`,
- `X` → `rejected`; `Esc` → durum satırı
  `Tur durduruldu: 2/3 yapı işaretlendi · 1 ✓ · 1 ✗ · 1 işaretsiz`,
  düğme `▶ Doğrulama turu`, vurgu ve soluklaştırma kalktı,
- ikinci koşum (1 `rejected` ön etiketli, 3 kart): `Boşluk` **hiçbir şey
  yazmadı** (`chamber-1` boş kaldı), `Enter` son yapıyı `confirmed` yaptı,
  bitiş `Tur tamamlandı: 1/2 yapı işaretlendi · 1 ✓ · 0 ✗ · 1 atlandı —
  arşiv kaydı yok, kararlar pakete yazılamadı` (yazılamadığı gizlenmiyor),
- boş liste: tur başlamadı, `Tur: işaretlenecek yapı yok — liste boş ya da
  hepsi işaretlenmiş`.

### Ölçüm (test)

`ui/ui/__tests__/labelTour.test.js` — **23 test**: aday süzme (işaretli/tekrar/
kimliksiz), ilerleme ve bitiş metni (tamamlandı ↔ durduruldu, işaretsiz sayısı),
denetleyici (vurgu+odak, `onVerdict` çağrısı, liste yeniden çizilince focusId
ile devam, atlamanın yazmaması, bitiş/durdurma sebepleri, kapalı turda güvenli),
form alanında tuşun yutulmaması, tuş eşlemesi ve `main.js` bağlantısı (kart
düğmesiyle aynı fonksiyon, ekrandaki liste, yeni karede temizlikten önce
kapanma, yakalama evresi, sayfadaki düğme/yuva). Tam paket **174 dosya /
2290 test** geçti, `npm run build` temiz, `cargo check` temiz.
## HİBRİT sekmesinde aynı karar ve aynı tur (0.4.383)

Operatör sordu: *"hibrit sekmesinde de bu düzenlemeler oldu mu?"* — hayırdı;
aynı yapılar HİBRİT obje listesinde duruyor ama orada düğme/tur yoktu. Eklendi,
kurallar değişmedi: karar TEK kayda (`structures.labels`) ve TEK yazım yoluna
(`main.js` → `applyStructureVerdict` → arşiv) gider, tur denetleyicisi TEK
(`labelTour`, `cardSelector` parametresi).

| Kural | Ölçüm |
|---|---|
| İşaretlenebilir satır | 0.4.383'te yalnız ELIC ölçülü satır (`chamber/tunnel/metal/water`); **0.4.386'da CSV dilim + füzyon tespiti de eklendi** (sonraki bölüm), boşluk yine dışarıda |
| Odak kimliği | `focusIdForStructure` → iki sekmede `chamber-0`, `chamber-1`… AYNI |
| Karar yazımı | kart düğmesi → `chamber-1:confirmed@0.6,0.5` (ölçülen merkez), GÖRÜNTÜ kartı da aynı kararı gösterdi |
| Tur | 2 aday (işaretli `chamber-1` sorulmadı); `Enter` → yazdı, `Boşluk` → yazmadı |
| Tuş iyesi | GÖRÜNTÜ turu başlayınca HİBRİT turu kapandı (düğme `▶ Doğrulama turu`, durum boş) |
| Maliyet | tam karar 19,4 ms · `Enter` 8 ms · `Boşluk` 0,6 ms (vite 1436, gerçek DOM) |
| Arşivsuz tarayıcı | `… — arşiv kaydı yok, kararlar pakete yazılamadı` (uydurma "kaydedildi" yok) |

Ölçüm: `hybridVerdicts.test.js` **10** (kimlik/rozet, kimliksiz satır + kart
gerekçesi, kart düğmesi → ölçülen merkez, GÖRÜNTÜ→HİBRİT olay tazelemesi, tur
adayları, Enter/Boşluk, diğer turun kapanması, yeni analiz, bağlı yazıcı yokluğu,
`main.js` tek yazım yolu) + `labelTour.test.js` 23; tam JS paketi **175 dosya /
2300 test**, build ve `cargo check` temiz.

Dürüst sınır: bu ölçüm tarayıcıdaki fikstür yapılarıyla yapıldı (arşiv yazımı
masaüstü uygulaması ister); gerçek arşivde etiket sayısı hâlâ **0** — etiketli
sınama ancak operatör turları koştukça ayrışma ölçebilir.

## CSV dilim ve füzyon tespitleri de işaretlenir (0.4.386)

Operatör isteği: *"CSV dilim ve füzyon tespitlerini de işaretlenebilir yap —
arşivde bu tespitlere kalıcı kimlik veren bir etiket sözleşmesi kur."*

Bu iki model her analizde **yeniden üretilir** ve liste sırası kayar. Etiket
daha önce yalnız ELIC yapılarındaydı çünkü sıraya bağlı kimlik sessizce başka
bir tespite geçerdi. Çözüm yeni bir depo değil, **aynı sözleşmenin devamı**:

| Alan | Ne taşır | Neden |
|---|---|---|
| `source` | `""` (GÖRÜNTÜ) · `csv` · `fusion` | hangi modelin tespiti; Rust doğrulaması sözlüğü kapatır |
| `input` | girdi parmak izi (`img:<ad>\|csv:<sayı>:<sınır>:<toplamlar>`) | **başka veri kümesine karar taşınmaz** |
| `x`, `y` | ÖLÇÜLEN merkez (kaynak birimi) | yeniden analizde index kaysa da aynı tespit |
| `frame` | ölçüm çerçevesi (CSV veri sınırları · füzyon metraj çerçevesi) | eşleme payı ±%2 bu çerçevenin büyük kenarına göre |
| `nx`,`ny`,`widthM`,`lengthM` | normalize çapa + ölçülen ayak izi | GÖRÜNTÜ kayıtlarıyla aynı dil; kartta görünür |

Kural TEK yerde: `ui/hybrid/detectionIdentity.js`. Eşleme
`structureLabels.structureLabelMatch` (aynı `source`+`input`+`kind`, konum
±0,02); `setStructureLabel` aynı hedefi DEĞİŞTİRİR (kopya kayıt açılmaz).
Kimlik çözülemezse satır işaretsiz basılır ve **kart sebebi yazar** (sessiz
kimliksizlik yok): `arşiv kaydı yok` · `bu tespitler arşiv kaydının karesine ait
değil` · `tespit kimliği çözülemedi: <sebep>` · `boşluk satırı GÖRÜNTÜ listesinde
kart olarak basılmaz`.

### Canlı ölçüm (vite 1437, GERÇEK DOM, gerçek `main.js` yazımı)

Fikstür: 1 ELIC odası + 1 CSV dilim odası (30 × 20 m veri) + 1 füzyon metali.

- satırlar `chamber-0` · `fusion:metal:2` · `csv:chamber:1`; CSV satırında
  `✓ Doğrulandı` / `✗ Reddedildi` düğmeleri var, kart `Kimlik CSV dilim yapısı ·
  ölçülen merkez 0.250, 0.500 · 4.0 × 3.0 m` yazıyor,
- ✓ tıklaması arşiv kaydına **tam kimliği** yazdı:
  `{source:"csv", input:"img:?|csv:2:0,30,-10,10:3,2,9", kind:"chamber",
  x:7.5, y:0, nx:0.25, ny:0.5, frame:{xMin:0,xMax:30,yMin:-10,yMax:10}}`;
  satır `✓ 3 · ODA` oldu; durum satırı pakete yazılamadığını söyledi
  (`Bu işlem yalnızca VOTEX masaüstü uygulamasında kullanılabilir`) — uydurma
  "kaydedildi" yok,
- **yeniden analiz**: arşive yeni bir ELIC odası eklenip analiz koştu; CSV
  satırının indeksi kaydı (`csv:chamber:1` → `csv:chamber:2`) ama karar satırda
  `confirmed` KALDI — kimlik sıraya değil ölçüye bağlı,
- aynı düğmeye ikinci basış kaydı **sildi**; karar değiştirmek (✓→✗) eski
  kaydı değiştirdi, ikinci kayıt açmadı (2 karar · 0 kopya),
- **başka CSV verisi**: aynı `xMax` değişince CSV izi değişti; ne satır ne kart
  eski kararı gösterdi (rozet yok) — karar başka veri kümesine taşınmıyor.
  Füzyon satırı da kararını kaybetti (füzyon izi CSV izini taşır: aynı gerekçe),
- **çerçevesi okunamayan veri** (`xMin == xMax`): satır kimliksiz, kart
  `tespit kimliği çözülemedi: ölçüm çerçevesi okunamadı`, düğme yok,
- **füzyon** ✗: `{source:"fusion", x:1, y:1, frame:-15..15 / -10..10}`;
  kart `Kimlik füzyon tespiti · ölçülen merkez 0.533, 0.550`,
- tur işaretli satırı SORULMADI: 3 satırdan 2 aday (`1/2`),
- maliyet: karar tıklaması **5,7 ms** (kayıt yazımı + liste/kart tazeliği).

### Ölçüm (test)

- `ui/hybrid/__tests__/detectionIdentity.test.js` — **17 test**: CSV/füzyon
  çerçevesi, merkez (tünel uç ortası), girdi parmak izi (aynı veri → aynı iz,
  kare/veri değişince farklı), birim/ölçek bağımsızlığı, kimlik alanları,
  eksik ölçü/çerçeve/parmak izi → **kimlik yok + sebep**, yeniden analizde
  index kaymasına rağmen eşleme, ±%2 payı, girdi değişince eşleşmeme,
  kopya kayıt açılmaması, kimliği eksik kaydın yazılmaması.
- `hybridVerdicts.test.js` — **13 test** (CSV satırı yazımı · yeniden analizde
  kararın kalması · girdi değişince kartın da boş kalması · boşluk/arşivsiz
  satırın sebebi · tur adayları · tek yazım yolu).
- `structureLabels.test.js` — 10 test (sözlük + kayıt/liste işlemleri).
- Rust: `archive::tests::writes_and_relists_operator_structure_labels` — kaynak
  ve çerçevenin geri okunması, **bilinmeyen kaynak / parmak izsiz / çerçevesiz
  yazımın reddi** (dosya değişmez); etiketli sınama `source` dolu kayıtları
  ayrı sayar ve AUC'ye sokmaz. Rust lib **385** test.
- Tam JS paketi **176 dosya / 2320 test**; `npm run build`, `cargo check`,
  `git diff --check` temiz.

**Sınır (dürüstçe)**: CSV/füzyon tespitleri `surface.json` içinde SAKLANMAZ —
yeniden analizde üretilirler. Arşivde kalıcı olan şey **karardır** (kaynak +
parmak izi + ölçülen merkez + çerçeve). Bu yüzden etiketli AUC sınaması bu
kayıtları kullanamaz ("arşivde tespit ölçümü yok" diye ayrı sayılır); tespit
kalibrasyonu yapıldı diye sunulmaz. Gerçek arşivde etiket sayısı hâlâ **0**.
