# Duvar cue ölçümleri — duvar halkası, ışık sırtı, tünel katkısı

Komutlar (normal test koşumunda ÇALIŞMAZ, `#[ignore]`, `VOTEX_ARCHIVE_DIR` gerekir):

```bash
VOTEX_ARCHIVE_DIR="$APPDATA/Votex/archive" \
  cargo test --manifest-path src-tauri/Cargo.toml --lib \
  ridge_cues_over_produce -- --ignored --nocapture          # sırt cue katkısı (0.4.378)
VOTEX_ARCHIVE_DIR="$APPDATA/Votex/archive" \
  cargo test --manifest-path src-tauri/Cargo.toml --lib \
  wall_cue_detection_coverage -- --ignored --nocapture      # temsil (0.4.377)
VOTEX_ARCHIVE_DIR="$APPDATA/Votex/archive" \
  cargo test --manifest-path src-tauri/Cargo.toml --lib \
  wall_ring_support_separates -- --ignored --nocapture      # halka ayırt ediciliği
```

---

# Etiketli sınama: adım 220 mi, 300 mü? (0.4.380)

Soru: 0.4.379'da alınan **adım 220** ile alınmayan **adım 300**, doğrulanmış
vakalarda aynı şeyi mi buluyor?

## Önce: etiket var mı? — YOK (kanıtlı)

| Kaynak | Ne var | Karar |
|---|---|---|
| `Votex/archive` (50 vaka) | `meta.json` + `surface.json` | Etiket alanı yok (yalnız motorun kendi çıktısı) |
| `VotexArtemis/archive` (50 vaka paketi) | `operator.observations/targetChecks` | **0 `confirmed` / 0 `rejected`** (yalnız 48 `reviewed` işareti, 0 not) |
| `map_hints.json` (4 ipucu) | tünel/oda ipuçları | **Etiket SAYILMAZ**: `session_persist::save_work` → `hint_store::save_hints_for_map` analizin KENDİ ipuçlarını kaydeder — motoru kendi çıktısıyla sınamak olur (döngüsel) |
| Sahadan doğrulanmış vaka | — | Yerel makinede yok |

Yani "doğrulanmış vakalarla karşılaştır" bu makinede **mümkün değil**: hiçbir
operatör kararı yok. Bu bir eksiklik değil, kaydın kendisi — o yüzden etiket
**yapısal olarak** konur (aşağıdaki sınama).

## Etiket yerleştirme sınaması

`ridge_cue_tuning_against_planted_structures` — her gerçek haritaya bilinen iki
yapı yerleştirilir (etiket = yerleştirme, yani kesin):

- **tünel**: yeşil zemine açık yeşil-sarı **ince şerit** (motorun gerçek tünel
  kaynağı: `extract_green_line_segments` → `build_tunnel_from_green_line`),
- **oda**: **mavi dolgu + 3 px beyaz duvar halkası** (void + ölçülebilir duvar).

Yerleştirme yeri deterministik: haritanın orta bölgesinde parlak/mavi içeriği en az
olan pencere (mevcut yapıyla çakışmasın). Her ayar hem TEMİZ hem YERLEŞTİRİLMİŞ
haritada üretim yoluyla koşulur (`extract_validated`, aynı alan/parametreler).

| Ayar | Tünel yakalama | Oda yakalama | Yanlış sınıf | Yerleştirilen çizgi temsili | Temiz haritada toplam yapı | Yerleştirilmiş toplam |
|---|---|---|---|---|---|---|
| adım 110 (0.4.378) | 1/14 | 5/14 | 1 | %13 | **18** | 26 |
| **adım 220 (0.4.379)** | **2/14** | 5/14 | 1 | %16 | **19** | 27 |
| adım 300 (alınmadı) | 2/14 | 5/14 | 1 | %46 | **26** | 28 |

## Hüküm

1. **Adım 300 hiçbir şey kazandırmıyor.** Yakalama adım 220 ile aynı (tünel 2/14,
   oda 5/14, yanlış sınıf 1/1) ama **hiçbir şey yerleştirilmeden** haritadaki yapı
   sayısı 19 → **26** çıkıyor: 14 haritada **+7 yapı**, hepsi ek kanıt olmadan.
   Temsil %16 → %46 artıyor, ama bu artış tespit doğruluğuna dönüşmüyor.
2. **Adım 220 ölçülen en iyi nokta:** tünel yakalaması 1 → 2, temiz haritada
   +1 yapı (19 vs 18), oda yakalama ve yanlış sınıf değişmiyor. 0.4.379 kararı bu
   sınamayla da ayakta.
3. **Sınır — bu sınama "sahadaki yapıyı buluyor mu" DEMEZ.** Yerleştirilen yapı
   sentetiktir; motorun sentetik yeşil şeridi nadiren tünel sayması (2/14) iki şeyi
   gösterebilir: (a) tünel iddiası gerçekten dar bir kanıt kümesine bağlı, (b)
   sentetik yerleştirme motorun ölçtüğü kenar/renk geçişlerini tam taklit etmiyor.
   İkisi ayırt edilemez; bu yüzden **yakalama oranı bir kalite notu değildir**,
   yalnız AYARLAR ARASI karşılaştırmadır (üç ayar aynı yerleştirmeyi görür).
4. Fazla üretim ölçüsü (temiz toplam) bu karşılaştırmanın en sağlam kısmıdır:
   yerleştirme yokken bile ayar farkı yapı sayısını değiştiriyor ve adım 300'ün
   bedeli burada görünüyor.

Gerçek etiket geldiğinde (operatör `confirmed`/`rejected` işaretlerse) aynı sınama
`collectVerifiedSamples` üzerinden koşulabilir; o güne kadar "doğrulanmış vakayla
karşılaştırma" **yok** diye yazılır, uydurulmaz.

---

# Sırt cue bütçesi: büyütmek mi, ızgarayı sıklaştırmak mı? (0.4.379)

Soru: sırt cue'larının temsilini **bütçeyi büyüterek** artırmak mümkün mü ve
büyütmek tünel/oda sayısını ne yapıyor?

Komut (arşiv gerekir, `#[ignore]`):

```bash
VOTEX_ARCHIVE_DIR="$APPDATA/Votex/archive" \
  cargo test --manifest-path src-tauri/Cargo.toml --lib \
  ridge_cue_budget_grows_with_measured_gain -- --ignored --nocapture
```

Yöntem: `detect_wall_cues_with_ridge_tuning` (üretimle AYNI algoritma, yalnız sırt
geçişi ayarları dışarıdan) altı ayarla koşulur. Her ayarda ölçülen: cue/sırt cue
sayısı, **kabul edilen ince çizgi piksellerinin temsili** (≥30 px & ≤4 px
bileşenlerin 4 px içinde cue bulması), `extract_validated` üretim sayıları (aynı
alan, aynı parametreler) ve **ayırt edicilik** — mevcut yapı halkalarının desteği
ao aynı boyutta 200 rastgele halkaya göre (AUC).

## Ölçüm — 14 tekil görüntü

| Ayar | Cue (sırt) | Temsil | Tünel · harita | Oda | Halkası sırt olmadan sıfırlanan tünel | AUC | Rastgele halkada destek>0 |
|---|---|---|---|---|---|---|---|
| mevcut 160 · adım 110 · d0,030 | 553 (44) | %4,7 | 12 · 6 | 6 | 4/12 | 0,64 | %10 |
| bütçe 320 · adım 110 | 553 (44) | %4,7 | 12 · 6 | 6 | 4/12 | 0,64 | %10 |
| bütçe 640 · adım 110 | 553 (44) | %4,7 | 12 · 6 | 6 | 4/12 | 0,64 | %10 |
| bütçe 640 · adım 220 · d0,030 | 599 (90) | %6,7 | 13 · 7 | 6 | 7/13 | 0,67 | %16 |
| bütçe 640 · adım 220 · d0,015 | 773 (264) | %13,2 | 16 · 7 | 6 | 9/16 | 0,70 | %21 |
| bütçe 2000 · adım 300 · d0,010 | 1077 (568) | %23,7 | 19 · 8 | 7 | 10/19 | 0,75 | %22 |

**Bütçe bağlayıcı değil.** 160 → 320 → 640 üç satır **bit-bit aynı**: bir
bir görüntüde yalnız ~3 sırt cue'su üretiliyor, 160'lık tavan hiç dayanmıyor. Yani
"bütçeyi büyütmek" sıfır kazanç — büyütülecek şey bütçe değil, **ölçümün
kendisi**: bağlayıcı sınır `min(w,h)/110` **örnekleme adımı** (3 px'lik çizgi 9 px
ızgaraya çoğu zaman denk gelmiyor).

**Temsil artarken ayırt edicilik de artıyor** (0,64 → 0,75) — beklenenin tersi.
Sebep: seyrek cue gerçek duvarı görünmez yapıyor (yapının halkası boş kalırken
rastgele halkalar birkaç parlak lekeyi yakalıyor); ızgara sıkışınca yapı
halkaları gerçekten doluyor, rastgele halkalarda destek yalnız %10 → %22 çıkıyor.

## Yeni tüneller gerçek çizgi mi?

| Ayar | Yeni tünel | Halka kapsaması p50 | İnce-çizgi vuruşu p50 | ≤2 ince vuruş |
|---|---|---|---|---|
| adım 220 · d0,030 | 1 | %71 | 34 | 0 |
| adım 220 · d0,015 | 4 | %69 | 23 | 2 |
| adım 300 · d0,010 | 7 | %69 | 20 | 2 |

Yeni tüneller bir-iki vuruşluk gürültü değil: halkaları 48 örneğin ~%70'inde cue
buluyor ve p50 20–34 **ince çizgi** vuruşu taşıyor. Yeni sırt cue'larının kaynağı da
ölçüldü: adım 220'de 66/66 ince çizgi (geniş bant 0), d0,015'te 226 ince / 1 bant
(tahıl 14 cue kenar bandında), adım 300'de 498 ince / 1 bant (25 kenar).

## Karar — ölçülen kazançla büyütüldü

Alınan: **adım 110 → 220** (`RidgeCueTuning.step_divisor`), bütçe **160'ta kaldı**
(tavan zaten dayanmıyor), seyrekleştirme 0,030'ta kaldı.

Gerekçe: tek adımda temsil %4,7 → **%6,8**, ayırt edicilik 0,64 → 0,67, cue 553 →
599 (sırt 44 → 90, hepsi kapıya uygun ince bileşen) ve üretim neredeyse aynı:
**tünel 12 → 13, oda 6 → 6**. Yeni tünelin halkası %71 kapsama · 34 ince-çizgi
vuruşu taşıyor.

Alınmayan: d0,015 ve adım 300. Temsilleri daha yüksek (%13,2 / %23,7) ve AUC'leri
daha iyi, **ama** tünel 12 → 16 / 19 çıkıyor. Bu 4–7 kaydın doğruluğu **etiketsiz
veride kanıtlanamaz**; temsil tek başına gerekçe değil (AGENTS kuralı). Bu ayarlar
ölçülmüş olarak burada duruyor; etiketli veri gelirse yeniden bakılır.

## Sınırlar

- Ölçüm sayıları 14 tekil görüntüden; 1920 px genişlikte adım 220 ≈ 4–5 px. Kare
  çözünürlüğü büyürse ızgara yeniden ölçülmeli.
- "Yeni tünel gerçek çizgiyle destekli" **ölçülen çizginin varlığıdır**, tünelin
  doğru tespit edildiği değil — etiket yok.
- Sırt cue'ları hâlâ 20–30 sırt cue'sunun görüntü kenarında %5'lik şeritte oturduğu
  görülüyor (çerçeve/LUT); kenar kapısı 0.4.378'de ölçülüp bırakıldığı için geri
  getirilmedi.

---

# Sırt cue'ları tüneli fazla mı üretiyor? (0.4.378)

Sorun: 0.4.377'de eklenen **ışık sırtı geçişi** tünel sayısını 11 → 13, oda sayısını
6 → 7 çıkardı. Sırt tanımı luminance tabanlı — duvar mı, parlama mı? Etiket yok, ama
artış **iki ölçülebilir parçaya** ayrılabilir:

1. **Hangi kısım gerçek çizgiden geliyor?** Her sırt cue'sunun oturduğu bağlı
   bileşenin geometrisi: `length` (bbox köşegeni), `thickness = area / length`,
   `uzunluk/kalınlık`. İnce-uzun = çizgi; kalın-kompakt = parlama bandı.
2. **Ne kadarı iddiayı ayakta tutuyor?** `extract_validated` **aynı alan, aynı
   parametreler**, yalnız cue listesi değişerek koşulur (tüm cue'lar / sırt hariç /
   yalnız kalın sırt hariç). Fark = sırtın ürettiği yapı sayısı.

> Önce bir kusur bulundu ve düzeltildi: sırt adayları ana 140'lık listeye de
> giriyordu (güç sıralamasında ~10 gerçek cue'yu dışarı itiyordu). Artık ana liste
> yalnız mavi boşluk / yeşil hat / yeşil zemin kurallarını taşır — `sırt HARİÇ`
> koşumu tam olarak 0.4.376'nın cue kümesini verir (509 cue), yani karşılaştırma
> temizdir.

## Ölçüm — 14 tekil görüntü

| | 0.4.377 (kapı yok) | 0.4.378 (≤4 px kapısı) |
|---|---|---|
| Cue | 573 (sırt 64) | **553 (sırt 44)** |
| Sırt cue kalınlığı p50 / p90 | 3,2 / 5,3 px | **2,6 / 3,4 px** |
| Tünel | 13 · 7 harita | **12 · 6 harita** |
| Oda/mezar/şaft | 7 | **6** |
| Sırt YÜZÜNDEN tünel | **2** | **1** (`1792419815-c7e640`) |
| Sırt YÜZÜNDEN oda | **1** | **0** |

Sırtın ürettiği iki tünel ayrı ayrı ölçüldü (halka bileşimi, güçlü non-green cue):

| Vaka | Konum | wall_s | Halkada sırt-çizgi / sırt-blob | Kalınlık p50 | Uzunluk/kalınlık |
|---|---|---|---|---|---|
| `1791730872-7d8df7` | (0,51 · 0,57) merkez | 0,23 | 23 / 25 | 4,9 px | **101** |
| `1791731023-633cb2` | (0,38 · **0,98**) alt kenar | 0,33 | **0 / 9** | 6,9 px | 12 |

Sırt yüzünden ayakta kalan oda: `1792419815-c7e640` (0,49 · 0,43) wall_s 0,42 —
halkasında **0 çizgi, 19 geniş bant** vuruşu (kalınlık p50 **7,2 px**), 0 boşluk,
0 yeşil. Yani odanın \"duvarı\" geniş bir parlak banttı.

**Hüküm:** artışın **yarısı gerçek çizgiden** geliyor (merkezî, uzunluk/kalınlık
101 olan ince çizgiler), **diğer yarısı gelmiyor**: biri görüntünün alt kenarında
6,9 px bantla, oda ise tamamen 7,2 px bantla kaplı.

## Uygulanan kapı

Sırt geçişi artık **yalnız ince bileşenleri** cue yapar: `area ≥ 30 px` (değişmedi)
**ve** ölçülen `area / length ≤ 4 px`. Cue'nun `thickness_px` alanı bileşenden
ölçülen kalınlıkla doldurulur (0 = ölçülmedi değil, gerçek ölçüm).

Sonuç (aynı 14 görüntü, üretim yolu `colormap_to_surface_scaled`):

| | Değer |
|---|---|
| Tünel | 12 · 6 harita (duvar desteği sıfır tünel: 0) |
| Oda/mezar/şaft | 6 |
| Sırtın net katkısı | **+1 tünel, +0 oda** |
| Kalan sırt cue'su | 44/64 (%69) |
| Tünel halkasında non-green kanıt | mavi boşluk 50 · yeşil-yalnız 349 · **sırt-çizgi 87** · sırt-blob **0** |

Yani sırt cue'ları halka kanıtının bir kısmını hâlâ taşıyor (87 örnekte tek duvar
kanıtı), ama taşıdıkları şey artık **ince çizgi** (p50 1,6 px · uzunluk/kalınlık
p50 108) — 4 px üstü bant 0 yere vuruyor.

## Temsil maliyeti (dürüst sınır)

`wall_cue_detection_coverage` (aynı görüntüler):

| | 0.4.377 | 0.4.378 |
|---|---|---|
| Cue | 573 | 553 |
| Sırt temsili (TÜM sırt pikselleri) | %5,2 | **%4,6** |
| Kapıya uygun sırt (≥30 px & ≤4 px) = 44 694 px (%58,2 sırt) | ölçülmedi | temsili **%4,8** |

0.4.377'nin %5,2'si geniş bantları da \"temsil\" sayıyordu; kapı bunları çıkarınca
tüm-piksel oranı %4,6'ya iniyor. **Kapıya uygun** (ince çizgi) piksellerde temsil
%4,8 — yani temsil kabaca korunuyor, kazanç yanlış pikselden gelmiyordu.

Ayrıca: sırt cue'larının 16/44'ü görüntü kenarının %5'inde (çerçeve/LUT şeridi
olabilir). Kenar bandını da dışlayan bir kapı **denendi ve bırakıldı**: kalınlık
kapısıyla aynı sonucu veriyordu (tünel 12 · oda 6), yani ölçülebilir bir kazanç
getirmiyordu — ikinci kural yazılmadı.

## Sınır

- Bu ölçüm \"sırt cue'su duvardır\" demiyor; **hangi sırtın yapı iddiasını
  değiştirdiğini** ve o iddiaların çizgi mi bant mı olduğunu söylüyor. Etiket
  (gerçek duvar) olmadan \"sırt doğru\" ya da \"yanlış\" hükmü verilmez.
- Kalınlık eşiği (4 px) dağılımdan seçildi (p50 3,2 · p90 5,3) ve sonucu iki
  yapıyı eledi; 1920 px genişlikte 4 px ≈ 5 cm. `gridRes`/çözünürlük büyürse yeniden ölç.

---

# Duvar halkası ölçümü — gerçek duvar mı, renk geçişi mi? (0.4.367)

Komut (normal test koşumunda ÇALIŞMAZ, `#[ignore]`):

```bash
VOTEX_ARCHIVE_DIR="$APPDATA/Votex/archive" \
  cargo test --manifest-path src-tauri/Cargo.toml --lib \
  wall_ring_support_separates -- --ignored --nocapture
```

Yöntem: 14 **tekil** arşiv görüntüsü üretim yolundan yeniden
analiz edilir. Her tünel iddiası için, tünelin ayakizine eşdeğer bir blob'un
çevresinde `wall_ring_support` ölçülür ve aynı görüntüdeki **1 800 rastgele konumun**
halka desteğiyle karşılaştırılır (ayırt edicilik = AUC). Ayrıca halkaya vuran
cue'ların türü sayılır: mavi boşluğa komşu gerçek duvar mı, yoksa yeşil hat (açık
yeşil çizgi) mi?

> Not: blob, tünel uçlarından yaklaşık kurulur (üretimdeki blob'un birebir kopyası
> değil); mutlak değerler bu kadar, **oranlar ve AUC** güvenilir.

## Ölçüm — 0.4.366 (yeşil hat tünel kanıtından çıkarıldıktan sonra, 14 tünel)

| Ölçüm | Değer |
|---|---|
| Tünel halka desteği (ort / p50) | 0,638 / 0,566 |
| Rastgele konum desteği (ort / p50) | 0,237 / 0,000 (rastgelelerin %61'i sıfır) |
| **AUC (tünel vs rastgele)** | **0,80** |
| Halka vuruşları | 184 |
| — mavi boşluğa komşu (gerçek duvar) | **12 (%7)** |
| — yeşil hat | **170 (%92)** |
| Yeşil hat cue'ları hariç destek | ort 0,092 · destekli tünel **3/14** |
| **Yeşil hat hariç AUC** | **0,57 (şans seviyesi)** |

**Hüküm:** "duvar desteği" ayırt ediyor gibi görünüyordu çünkü ölçüm yeşil hat
cue'larını da duvar sayıyordu — yani 0.4.366'da tünel kanıtından çıkardığımız aynı
açık-yeşil çizgi, halka ölçümünden geri sızıyordu. Yeşil hat çıkarılınca ölçüm
tünelleri rastgele konumlardan ayırmıyor (AUC 0,57).

## Değişiklik

`cues.rs` → `wall_ring_support_walls_only` + `wall_ring_support_with_clarity_walls_only`
(yeşil hat cue'ları atlanır). Tünel sınıfında `structure_cue` (kanıt) artık YALNIZ
duvarlardan gelir; oda/mezar/şaft yolu değişmedi. Üretim kapısı
(`require_measured_support`) aynı: destek 0 → tünel üretilmez.

## Etki (14 tekil görüntü, üretim yolu)

| | 0.4.366 | 0.4.367 |
|---|---|---|
| Tünel kaydı | 14 | **4** |
| Tünelli görüntü | 7 / 14 | **3 / 14** |
| Arayüzde TÜNEL görünen | 10 · 6 görüntü | **4 · 3 görüntü** |
| Halka vuruşu (mavi komşu / yeşil) | 184 (12 / 170) | 23 (12 / 9) |
| Yeşil hat hariç AUC | 0,57 | **0,84** |

Kalan 4 tünelin gerekçesi: `score:tunnel` 2 · `score:tomb` 1 · `score:shaft` 1 —
hepsi duvar/zar destekli ve motorun etiketiyle düzenli.

---

# Duvar cue tespiti gerçek duvarları yakalıyor mu? (0.4.377)

Etiket yok; ölçülebilen şey **temsil**: görüntüde bağımsız bir alt seviye tanımla
(luminance sırtı — HUD temizliğindeki tanım: l ≥ 90, s < 0,80, ±3 px'te 8 birim daha
parlak) kaç piksel var ve bunların ne kadarı bir cue ile temsil ediliyor?

## Ölçüm — sırt geçişi ÖNCESİ (14 tekil görüntü)

| | Değer |
|---|---|
| Toplam piksel | 38 746 384 |
| Parlak/beyaz piksel | 893 660 (%2,31) |
| Luminance sırtı | **76 823 (%0,20)** |
| Cue | 509 (yeşil hat 474 — **%93**) |
| **Sırt temsili** | **2 758/76 823 = %3,6** |
| Hiç non-green cue'su olmayan görüntü | **8/14** |

**Hüküm:** tespit duvarları kaçırıyordu. Kabul koşulu mavi boşluk komşuluğu, yeşil
zemin içi çizgi ya da yeşil zeminde ≥170 parlaklık arıyordu; düz haritadaki (ya da
mavi boşluğu olmayan) beyaz/açık duvar çizgisi hiç işaretlenmiyordu.

## Sırt cue geçişi

Ayrı geçiş: luminance sırtı + **yalnız ≥ 30 px bağlı bileşen** kabul edilir; kendi
bütçesi (160) ve 0,03 normalize seyrekleştirme. Ana listeye eklemek YETMEDİ
(denendi: +10 cue, temsil %3,8) — parlak yeşil çizgiler 140 yuvayı dolduruyordu.

Bileşen dağılımı (ölçüm): 1 713 bileşen · boy **p50 7 px** · p90 88 · p99 720;
**≥ 30 px bileşenler sırt pikselinin %89'unu** taşıyor.

## Etki (0.4.377, kalınlık kapısından ÖNCE)

| | 0.4.376 | 0.4.377 |
|---|---|---|
| Cue | 509 | **573** (yeşil 473) |
| Sırt temsili | %3,6 | **%5,2** |
| Non-green cue'su olmayan görüntü | 8/14 | **4/14** |
| Oda/mezar/şaft | 4 (1/3/0) | **5 (2/3/0)** |
| Tünel | 11 | 13 |
| Metal | 27 | 28 |
| Tünel halka AUC (tüm cue) | 0,84 | 0,85 |
| Duvar-only destekli tünel | 4/12 | **7/13** |

> 0.4.378 notu: bu tablodaki 13 tünel / 7 oda, sırt geçişinin **kapısız** hâlidir;
> kapıdan sonra 12 tünel / 6 oda ve 553 cue (bkz. yukarıdaki bölüm). 0.4.377'deki
> \"573 cue\"nun 10'u ana listeye sızmış sırt cue'suydu; düzeltildi.
