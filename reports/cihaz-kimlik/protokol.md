# Cihaz sütun kimliği — beş adımlık test akışı

Cihaz çerçevesi 12 tamsayı alan gönderiyor ve alan adları firmware'de; bu makinede
belge YOK. Bir sütunu "manyetik" ya da "konum" diye adlandırmanın dürüst yolu
imzaya bakmak değil, cihaza **BİLİNEN bir uyaran uygulayıp tepkisini ölçmektir**
(`reports/cihaz-alanlari/latest.md` son bölümü bunu zaten istiyordu; bu akış o
isteği koşturulabilir hâle getirir).

Kural: **kimlik ÖLÇÜLEN sayıyla ve o sayının hangi adımdan geldiğiyle yazılır.**
Hiçbir adım eşiği geçmiyorsa kimlik `tanımsız` KALIR ve en büyük tepkiler sebep
olarak basılır ("kanıt yetersiz"). Rol eşlemesi (`deviceProfile`/`fieldRoles`)
YAZILMAZ — bu test yalnız adlandırır.

## İki koşum yolu — TEK ölçüm modülü

| Yol | Nerede | Girdi |
|---|---|---|
| Uygulama içi | CANLI 3D → **🧪 Kimlik testi** kartı | cihazın CANLI akışı (satırlar `livePanel` musluğundan) |
| Kalıcı rapor | `node scripts/deviceIdentityTest.mjs …` | beş metin dosyası (`--stance/--rotate/--magnet/--shift/--heat` ya da `--dir <klasör>`) |

İkisi de `ui/device/identityProbe.js`i çağırır; eşik/karar İKİNCİ yerde yazılmaz.
Koşu durumu (hangi adım, kaç saniye, kaç satır) `ui/live/identityRun.js`te ve
DOM'suz ölçülebilir.

## Beş adım

| # | Adım | Süre | Ne kanıtlar | Kimlik |
|---|---|---|---|---|
| 1 | Duruş (masaya bırak) | 15 s | gürültü tabanı (medyan/MAD), hangi sütun ilerliyor | `sayaç` (tek yönde ilerleyen) · `sabit` |
| 2 | 90° çevir, geri getir | 12 s | çiftiyle **büyüklüğünü koruyup tek yönde süpüren** çift | `yön vektörü` |
| 3 | Mıknatıs ~10 cm, 3 s, **iki kez** | 12 s | uyarana tepki verip **dönen** sütun(lar) | `manyetik` |
| 4 | Aynı yönde ~1 m kaydır | 15 s | **kalıcı** yer değiştirme (yol verimi yüksek) | `konum` · kalıcı değilse `hareket` |
| 5 | Sensörü ısıt (dokunmadan) | 20 s | yavaş ve kalıcı kayma | `termal / yavaş kayma` |

Adımlar, süreler ve operatör talimatı TEK kaynakta: `IDENTITY_STEPS`.

## Karar kapıları (`PROBE_LIMITS` — hepsi ölçümden)

- tepki: tabana göre **z ≥ 6** (medyan/MAD; MAD yoksa ölçülen aralık, o da yoksa 1 birim ve sebep yazılır)
- mıknatıs: **en az 2 ayrı sıçrama** (protokol iki kez uygular) + tepki **dönmüş** olmalı (kalan/tepe < 0,35)
- çevirme: süpürme **≥ 40°** · **anlamlı bacak ≤ 3** (ters yöne 10° birikince yeni bacak) · bacak İÇİ dönüş yönü tutarlılığı **≥ 0,75** · büyüklük CV **≤ 0,15** · **her iki üye de katkı vermeli** (≥ 0,15)
- konum: kalıcı sapma **≥ 6 z** VE yol verimi **≥ 0,5** (gidip gelme "konum" sayılmaz)
- termal: ısıtmada kalıcı **≥ 6 z**
- ölçüm için: duruş **≥ 40 satır**, her uyaran penceresi **≥ 20 satır** — altında o adımın kanıtı KULLANILMAZ ve not hangi adım olduğunu söyler

## Ölçülen kanıt

- **Yerleştirilmiş kimlik sınaması** (`identityProbe.test.js`, 29 test): aynı
  veriye bilinen kimlikler yerleştirilir ve modül her sütunu doğru adlandırır;
  gerekçesiz/çıplak iddia basmadığı, sabit sütunu "yön" saymadığı, uyaran
  uygulanmayan sütuna kimlik yazmadığı, **protokol dönüşüyle (çevir + geri getir)
  yön vektörünün yine bulunduğu**, yalnız gürültüden oluşan çevirme penceresinde
  hiçbir sütuna "yön vektörü" denmediği kilitli.
- **Kendi kusurumuz ölçülerek kapatıldı (üç kapı)**: (1) mıknatıs kapısı tek
  sıçramayı yeterli sayıyordu — uyaransız gerçek taramada bir sütun "manyetik"
  çıkıyordu; protokolün **iki kez uygula** koşulu eklendi. (2) Sabit bir sütun
  dönen çiftle eşleşip "yön vektörü" sanılıyordu → **çift katkı** kapısı eklendi.
  (3) **Uygulamanın kendi talimatı kendi kapısında düşüyordu**: adım "90° çevir,
  sonra geri getir" der, ama tutarlılık ölçüsü tüm adımların tek yönde gitmesini
  istiyordu — dönüşü de ölçülen gerçek bir koşumda oran ≈0,5 kalır ve yön
  sütunları **hiç adlandırılamazdı**. Ölçü artık **bacak** sayar (ters yöne 10°
  birikince yeni bacak): protokol dönüşü 2 bacak, tek yönlü dönüş 1 bacak,
  dağınık gürültü ≤ 3 sınırını aşar ve yön sayılmaz — üçü de test kilitli.
- **NEGATİF KONTROL (gerçek veri, ÖLÇÜM DEĞİL)** — `reports/cihaz-kimlik/kontrol.md`,
  kaynak operatörün kendi `em3dik.dat` dökümü (16 386 satır · 4 alan), beş eşit
  pencereye bölünmüş: `4 sütun · manyetik 1 · tanımsız 3` — yani uyaran
  uygulanmadığında modül **çoğu sütuna kimlik vermiyor**, "kanıt yetersiz" diyor.
  Bu bir kimlik iddiası DEĞİLDİR (raporun ilk satırı bunu yazıyor).
- Koşu durumu 14 test (`identityRun.test.js`), panel bağlantısı 11 test
  (`liveIdentityWiring.test.js`, GERÇEK panel), betik 11 test
  (`deviceIdentityTest.test.js`: uyaran verilmeden çıktı 2 · beş dosyayla ölçüm ·
  eksik adımı söyleme · kontrol kipi kendi dosyasına yazar · `--dir` Türkçe adlı
  dosyaları bulur) — toplam **65 test**.

## Sınırlar (ekranda ve raporda yazılı)

- Test, adımın **gerçekten uygulandığını varsayar**; uyaran verilmeden koşulursa
  doğal sıçramalar da tepki gibi görünür (yukarıdaki ölçülen vaka).
- **X/Y sırasını ayırmaz** (kaydırma yönü bilinmiyor) — "eşleme adayı" satırı bunu söyler.
- **"Kuzey" iddiası yoktur**: açılar/süpürmeler sütun çiftinin kendi çerçevesinde.
- Cihazın kendi zaman sayacı ile konum sütunu ayrı tutulur (inventerdeki `#1`/`#10`
  uyarısı korunur; `#10`un anlamı kanıtlanmamış).
- Etiket (yer gerçeği) yok → **"doğru tespit" denmez**; ölçüm "uyaran altındaki tepki"dir.
- Betik yolu metin dökümünü okur; HAM BLE `.bin` kaydı orada çözülmez (onun için
  uygulama içi koşu var).

## Operatör komutları

`--dir` kipinde dosya adı adımı taşır ve eşleşme **hem Türkçe hem İngilizce**
adı tanır (ad listesi adım tanımında, `IDENTITY_STEPS[].fileAliases`):
Duruş → `duruş/durus/durgun/stance/rest/bekleme` · 90° çevir →
`çevir/cevir/döndür/dondur/rotate/turn` · Mıknatıs → `mıknatıs/miknatis/magnet` ·
1 m kaydır → `kaydır/kaydir/shift/move/ötelen/otelen` · Isıt →
`ısıt/isit/sıcak/heat/warm/termal`.

```bash
# Beş kaydı tek klasöre koy; dosya adı adımı taşırsa betik kendi eşler
node scripts/deviceIdentityTest.mjs --dir "C:\olcum\2026-10-28"
# hangi adların tanındığını görmek için:
node scripts/deviceIdentityTest.mjs --help

# Ya da dosyaları elle ver
node scripts/deviceIdentityTest.mjs \
  --stance durus.dat --rotate cevir.dat --magnet miknatis.dat \
  --shift kaydir.dat --heat isitma.dat

# Uyaran uygulanmadan ölçüm YAPILMAZ (çıkış 2). Tek kaydı denetlemek için:
node scripts/deviceIdentityTest.mjs --control <dosya>     # rapor: kontrol.md
```

Çıktı: `reports/cihaz-kimlik/latest.md` + `latest.json` (`--no-write` kapatır).
