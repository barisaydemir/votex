# Etiketli saha ölçümü protokolü — eğimden menzil modeli

Amaç: `d = Δh · tan α` modelinin **mutlak** hatasını şerit metreyle sınamak.
Bu protokol yalnız ölçümü tarif eder; **kabul sınırı yazmaz** (eşik ölçümden
sonra, tabloya bakılarak operatörle belirlenir). Model şu an üretimde değil
(`tiltRangeVerdict` → `ok:false`), ölçüm geldiğinde tekrar değerlendirilir.

## Modelin istediği üç sayı

| büyüklük | nasıl ölçülür | neden |
|---|---|---|
| α (eğim) | kayıttan: sütun 1-3 yerçekimi, `acos(uz)` | huzmenin düşeyden sapması |
| Δh (dikey baz) | şerit metre: sensör merkezi ile hedef düzlemi arası **düşey** mesafe | menzilin ölçeği buna 1:1 bağlı |
| d (gerçek menzil) | şerit metre: sensörün düşeyinden hedef merkezine **yatay** mesafe | modelin sınandığı etiket |

Δh pozitif = hedef sensörün **altında**. Hedef sensörle aynı yükseklikteyse
Δh ≈ 0 olur ve model menzil vermez (d = 0) — bu yüzden hedef zemin düzleminde,
sensör onun üstünde tutulur.

## Gerekli araçlar

- Şerit metre (≥ 5 m) ve hedef düzlemde işaret (metal plaka ideal, kaymamalı).
- Sensörü aynı yükseklikte tutan sehpa/çubuk (elle tutulacaksa yükseklik her
  mesafede yeniden ölçülür).
- **Açı ölçer (zorunlu — Kol B)**: sensör sehpaya sabitlenip bilinen açıya
  (30/45/60°) kilitlenir. Kol A'da α yine kayıttan okunur, ölçer yalnız kaba
  doğrulama içindir.
- Şakül/çekül ipi (Kol B): sensör merkezinin düşey izdüşümünü zemine işaretlemek
  için; şerit metrenin sıfırı oradan başlar.

## Kurulum ve adımlar

1. **Hedefi sabitle.** Hedef merkezini zemine işaretle; ölçüm boyunca kaymasın.
2. **İki baz seç.** A: sensör masada (Δh ≈ 0,7–0,8 m) · B: sensör ayakta/sehpa
   üstünde (Δh ≈ 1,4–1,6 m). İki baz, `tan α`'nın gerçekten Δh ile değiştiğini
   gösterir; tek bazla model sınanamaz (sabit eğim her Δh'ye uyar).
3. **Yükseklikleri ölç.** `h_s` = sensör merkezinin hedef düzleminden düşey
   uzaklığı (cm). `h_t` = hedefin düzlemden yüksekliği (gömülüyse derinlik).
   `Δh = h_s − h_t`, işaretli yaz.
4. **Nişan al.** Cihazın +z ekseni hedefe doğrultulur; CANLI 3D'de tespit
   merkezinin hedefin üzerine düştüğü **gözle** doğrulanır. Nişan her mesafede
   yeniden kontrol edilir; nişan yoksa o kayıt geçersizdir.
5. **Mesafeleri sırayla gez.** Yatay mesafe `d` = 0,5 · 1 · 1,5 · 2 · 3 m
   (şerit metre sensörün düşeyinden hedef merkezine). Aynı bazda artan sırayla.
6. **Her mesafede 10 s sabit kayıt.** Cihazı sallamadan tut, kayıt açık kalsın
   (ivme kapısı düşmesin). Mesafe değiştirirken kaydı durdur, yeni mesafede
   yeniden başlat — tek dosyada iki mesafe olmasın.
7. **Her kayıt için etiket dosyası yaz** (kayıtla aynı ad, `.json`):

   ```json
   { "sensorHeightM": 0.75, "targetHeightM": 0, "dropM": 0.75,
     "tapeM": 1.5, "aimed": true, "note": "" }
   ```

   `aimed` AÇIKÇA `true` yazılmalı. Alan yazılmazsa nişan doğrulanmış sayılmaz,
   o kayıt karşılaştırmaya girmez ve raporda "nişan beyan edilmedi (aimed yok)"
   görünür — eksik alan `true` yerine geçmez.

   Kol B (nişansız kalibrasyon) kaydında `aimed` GEREKMEZ; onun yerine kol ve
   ölçer açısı yazılır: `"arm": "kalibrasyon", "angleDeg": 45`. `angleDeg`
   yoksa/geçersizse (0 veya ≥85°) etiket geçersizdir — Kol A'daki nişan kuralı
   bu kola uygulanmaz, çünkü cihaz hedefe döndürülmez.

   Adlandırma: `etiket-<tarih>-<baz>-<cm>.bin` (ör. `etiket-20261128-A-150.bin`).

   **Elle JSON yazmaya gerek yok**: kaydı CANLI 3D'den durdurunca panelde küçük
   bir etiket formu açılır (Δh · şerit metre · nişan onayı · not) ve `.json`u
   kaydın **kök adıyla** uygulama yazar (`kayit.bin` → `kayit.json`). Yanlış
   adlandırma riski böylece kalkar; formda Δh/şerit metre boş ya da nişan kutusu
   işaretsizse dosya YAZILMAZ ve sebebi satırda görünür. Elle yazacaksanız ad
   kuralı yine aynıdır.

## Kol B — nişansız kalibrasyon (α ölçerden)

**Neden ayrı kol:** Kol A'da cihaz hedefe **döndürülür**. Operatör hedefi huzme
ortasına getirene kadar açıyı kendi elleriyle değiştirir; bu yüzden α ile `d`
mekanik olarak bağlanır (`d ≈ Δh · tan α`) ve model yanlışsa bunu "operatörün
nişanı" ile karıştırmak mümkündür — hata modelden mi, açı/nişan ölçümünden mi
geldiği ayrılmaz. Kol B'de açı **kilitlidir**, hedef huzme izine **konur**: α ve
`d` birbirinden bağımsız iki ölçüm olur.

**Kurulum**

1. Sensörü sehpaya **sabit** bağla; kayıt boyunca sehpa/yön değişmesin.
2. Sensör merkezinin düşey izdüşümünü şakülle zemine işaretle (şerit metrenin
   sıfırı burası).
3. Açıölçerle cihazın +z eksenini düşeyden **30° · 45° · 60°**'ye ayarla ve
   sıkıştır. Açı, cihazın kendi ekranından değil ölçerden gelir.
4. `Δh`'yi ölç: sensör merkezi ile hedef düzlemi arasındaki düşey mesafe (Kol A
   ile aynı tanım, `dropM`).
5. Hedefi huzme izinin üzerine koy. İz, cihazın +z ekseninin hedef düzlemini
   kestiği noktadır; geometriyle (şakül + ölçer açısı) bulunur. **Uygulamanın
   gösterdiği mesafe/derinlik sayısına bakarak yeri seçme** — o sayı modelin
   çıktısıdır, hedefi oraya koymak sınamayı totolojiye çevirir. En güçlü sinyalle
   doğrulama yapılabilir; bunu etiketin `note` alanına yaz.
6. `d`'yi şerit metreyle ölç: düşey izdüşümden hedef merkezine **yatay** mesafe
   (`tapeM`). Hedefin yerini `Δh · tan α` ile **hesaplayıp** koyma; ölç, sonra
   hesapla.
7. Her açıda 10 s sabit kayıt + etiket:

   ```json
   { "arm": "kalibrasyon", "angleDeg": 45, "sensorHeightM": 0.75,
     "targetHeightM": 0, "dropM": 0.75, "tapeM": 0.75, "note": "" }
   ```

**Bu kolun ayırdığı iki hata**

| karşılaştırma | neyi ölçer |
|---|---|
| kayıttan okunan α ↔ `angleDeg` | **açı ölçümü** hatası (cihazın yerçekimi referansı, montaj, ölçerin kendisi) |
| `Δh · tan(angleDeg)` ↔ `tapeM` | **model** hatası — α ölçümünden bağımsız, çünkü denkleme ölçerin sayısı giriyor |

Sonda nişansız kolda `d_model`'i ölçer açısıyla hesaplar ve satırda hem ölçer
hem kayıt açısını yazar; açı hatası `|kayıt − ölçer|` olarak raporun "Etiket
karşılaştırması" bölümünde ayrı medyan/en kötü olarak çıkar. Böylece Kol A'da
görülen hata, Kol B'nin açı hatasıyla karşılaştırılarak kaynağına ayrılır.

**Kol B'nin sınırı:** hedefi "huzme izi üzerinde" tutmak yine bir konumlama
hatası taşır (iz genişliği kadar). Bu hata `d`'ye yatay olarak yansır ve model
hatasıyla birlikte okunur; bu yüzden aynı açıda en az iki ölçüm alınır (hedefi
ileri/geri kaydırıp tekrar nişanla) ve yayılım yazılır.

## Sınama

1. Her kaydın eğimini ölç: `VOTEX_TILT_RANGE_AUDIT=1 npx vitest run
   scripts/tiltRangeProbe.test.js` (kayıtlar `%APPDATA%\Votex\recordings`
   altında; rapor `reports/canli-sinyal/egim-menzil.md`). Sonda kaydın yanındaki
   `.json` etiketini de okur; raporun "Etiket karşılaştırması" tablosu dolar.
   Etiket dosyası yoksa o satırda sayı yazmaz — "etiket yok" der.
2. **Önce şu kontrol (Kol A):** α mesafeyle değişiyor mu? Aynı bazda 0,5 m ile
   3 m arasında medyan α aynı kalıyorsa (p10–p90 ≤ 2°) cihaz hedefe dönmüyor ya
   da nişan tutmuyor — model sınanamaz, ölçüm tekrarlanır.
   **Kol B'de bu kontrol ters yönde okunur:** α ölçerden sabitlendiği için
   kayıttaki α da sabit olmalı; oynuyorsa sehpa/montaj kayıyor demektir ve kayıt
   geçersizdir.
3. Model karşılaştırması sonda tarafından yazılır: her satır için
   `d_model = Δh · tan α` (Δh etiketin `dropM`u, α kaydın medyan eğimi), hata
   `|d_model − d_tape| / d_tape`. Rapordaki tablo:

   | kayıt | Δh (m) | α (°) | d_model (m) | d_tape (m) | bağıl hata | durum |
   |---|---|---|---|---|---|---|

   `aimed:false`, eksik `dropM`/`tapeM` ya da ölçülemeyen eğim → satır
   "karşılaştırıldı" yerine nedeni yazar; eksik sayı doldurulmaz.

4. Karar: hata dağılımı (medyan, en kötü) yazılır; kabul sınırı bu tablodan
   sonra konur. Tablo dolmadan model üretime alınmaz.

## Geçersiz kayıtlar

- Nişan bozuldu / hedef huzme dışında (`aimed: false`).
- Etikette `aimed` alanı yok (nişan beyan edilmedi — `true` varsayılmaz).
- Kayıt sırasında Δh değişti (cihaz indirildi/kaldırıldı, hedef kaydı).
- İvme kapısı kaydın belirgin bölümünde düştü (sallama) — sonda `kapı geçen`
  sütununu %100'ün altında gösterir.
- Aynı dosyada iki mesafe.
- Kol B'de hedef, uygulamanın gösterdiği mesafe/derinliğe göre yerleştirildi
  (ölçüm değil kopya olur) ya da ölçer açısı kayıt sırasında değişti.

## Asgari set

2 baz × 4 mesafe = **8 geçerli kayıt**, aynı gün, aynı zemin, aynı hedef.
Daha azıyla yalnız tek nokta görülür; hata eğilimi (mesafeyle büyüyor mu)
okunamaz.

Kol B ayrı sayılır: **3 açı (30/45/60°) × en az 2 ölçüm = 6 kayıt**, tek baz
(`Δh` sabit). Açılar arasındaki fark modelin `tan α` eğrisini sınar; aynı açıdaki
tekrarlar konumlama yayılımını verir. İki kol aynı gün, aynı zemin ve aynı
yükseklikte alınırsa hata bütçesi karşılaştırılabilir.

## Sınırlar

- Sonda etiketi **dosya adından** bulur (`kayit.bin` → `kayit.json`); etiket
  başka adla kaydedilirse o kaydın satırı "etiket yok" görünür.
- Yanlış adlandırılmış etiket kaybolmaz: raporun başındaki **Etiket denetimi**
  bölümü klasördeki tüm `.json` dosyalarını sayar — kaçı kayda bağlı, kaçı bozuk,
  kaçının kaydı yok, kaçı sınanan küme dışında (limit). Kaydı olmayan bir etiketin
  adı bir kayda benziyorsa "adı tutmuyor olabilir: …" diye **ADAY** yazılır; sonda
  onu kendiliğinden bağlamaz, sayı üretmez. Bozuk etikette neden (bozuk JSON /
  eksik `dropM`·`tapeM` / geçersiz `angleDeg`) tek tek listelenir.
- Etiketli kayıtta da model üretime alınmaz: kabul sınırı tabloya bakılarak
  operatörle belirlenir (sonda sınır yazmaz, yalnız hatayı ölçer).
- Şerit metre hatası (±1–2 cm) modele 1:1 yansır; Δh ölçümü en zayıf halkadır.
- Bu protokol menzil/konum iddiası üretmez; yalnız modelin hatasını ölçer.
- Etiket denetimi dosya adına bakar; adı tamamen farklı bir etiket (ör. `olcum1.json`)
  "kaydı yok" listesinde görünür ama hangi kayda ait olduğu sonda tarafından
  bilinemez — kayıt adıyla aynı kök adı kullan.
