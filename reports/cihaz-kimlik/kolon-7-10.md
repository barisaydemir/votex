# #7–#10 grubunun kimliği — ölçülen kanıt, ölçülemeyen adımlar (29.10.2026)

> **GÜNCELLEME 2026-12-15:** Operatörün kimlik testi pencereleri (11 koşum, `%APPDATA%\Votex\identity`) ölçüldü — bkz. [kanal-haritasi-olcum.md](kanal-haritasi-olcum.md). Temiz mıknatıs adımlarında (cihaz kıpırdamadan) yalnız #10 tepki verdi; #1–#3 ivme (bileşke ≈ 1 g), #4–#6 jiroskop, #7–#9 pusula, #12 lidar adayı. Aşağıdaki metin 29.10.2026 durumudur.

> **DURUM: FİZİKSEL KANAL EŞLEMESİ KANITLANMADI.** Bu raporda hiçbir kolonun (#7–#10 dahil, `#10` özellikle) hangi fiziksel sensörden geldiği kesinleşmiş değildir. Aşağıdaki ölçümler yalnızca sayısal davranışı tanımlar; sensör türü hakkında bir hüküm değildir. Mıknatıs ve 90° çevirme koşuları bu makinede yapılmadı. Kesin eşleme için bkz. bölüm 4.

Soru: "#7–#10 grubunun ne olduğunu mıknatıs, 90° çevirme ve duruşla deneysel olarak
ölçüp kolon rollerini kanıtla, kanıtsız rol yazma."

Sonuç önce: **#7–#10 için rol YAZILMADI. Fiziksel eşleme kanıtlanmadı; üç uyaranın ikisi bu makinede ölçülemiyor.**
Diskte mıknatıs ve 90° çevirme kaydı YOK (ad eşleşmesiyle arandı: `duruş/çevir/mıknatıs/
magnet` → 0 dosya). Duruş adımı ise gerçek veride var ve ölçüldü. Aşağıda kanıtlanan
şeyler ve kanıtlanmayan şeyler ayrı ayrı.

## 1. Ölçüm modülünün bugünkü hükmü (uydurma yok)

`ui/device/identityProbe.js` (uygulama içi koşu ile AYNI modül) gerçek bir duruş
penceresine koşuldu — `cihaz-ble-20261021-150159-582.bin`, satır 731…846
(115 örnek, ivme vektörü ±12 mG içinde 31 örnek boyunca sabit):

```
ölçüldü mü: true · 115 satır
özet: 12 sütun · sabit 1 · tanımsız 11
#11 · sabit (kullanılmıyor) — duruşta hep aynı değer (0) · hiçbir adımda değişmedi
#1…#10, #12 · tanımsız (kanıt yetersiz) — mıknatıs/kaydırma/ısıtma/çevirme ölçülmedi
adım durumu: Duruş 115 · 90° çevir 0 (ölçülmedi) · Mıknatıs 0 · 1 m kaydır 0 · Isıt 0
```

Yani modül, kanıt olmayan sütuna ad vermiyor. İstenen davranış bu.

## 2. Mevcut kayıtların KANITLADIĞI şeyler (yalnızca bunlar)

11 kayıt, 18 827 satır üzerinde ölçüldü:

| kanıt | ölçülen | neyi DIŞLAR |
|---|---|---|
| `\|#7–#9\|` hiçbir kayıtta 160'ın altına inmiyor (min 160…236, maks 238…279) | duruşta 236–255 | duruşta sıfıra inmeyen bir büyüklük (ölçülen davranış; sensör türü değil) |
| `#7–#9` yön değişimi: duruşta medyan 0,26°/adım, harekette 0,69–0,77°/adım | iki değer birbirine yakın | hareketle belirgin artmıyor (ölçülen davranış) |
| `\|#7–#9\|` CV %0,5–8 | 235 ± ~20 | sabit büyüklüklü bir çok-bileşen değer (ölçülen davranış) |
| `#4–#6` büyüklüğü duruşta 15, harekette 38 (sd oranı 0,16–0,31) | duruşta çöküyor | harekete bağlı değişiyor (ölçülen davranış) |
| `#10` adımlarının %52'si negatif, \|adım\| CV %182, duruşta sd 34 / harekette 185 | geri gidiyor, değişken | zaman damgası değil (ölçülen davranış); fiziksel kaynağı belirlenmedi |
| `#10 = −18,65·#9 − 562`, R² 0,82, kaydırma −3…+3'te korelasyon sabit (−0,91…−0,89) | #10, #9 ile doğrusal ilişkili | İki kolon birbirine bağlı; bu bağlılık bağımsız iki sensörü ya da tek kaynağı gösterebilir, ayrım yapılmadı |
| `#11` tüm kayıtlarda yalnız `0` | modül hükmü: `sabit` | yalnız bu kayıtlarda sabit değer (ölçülen davranış) |

## 2b. Negatif kontrol — uyaran yokken modül ne yazıyor

Aynı modül, uyaran UYGULANMAMIŞ yürüyüş kaydına `--control` ile koşuldu
(`cihaz-ble-20261027-105444-442.bin`, 2 922 satır, dosya beş pencereye bölünür):

```
12 sütun · manyetik 1 · sabit 1 · tanımsız 10
#11 · sabit — duruşta hep aynı değer (0)
#12 · manyetik — mıknatıs adımında 13 ayrı sıçrama, tepe sapma z 91 (taban MAD 44) · döndü (kalan 0%)
```

Bu **kanıt değil, bilinen sınırın ölçülmüş tekrarı**: uyaran uygulanmadan koşulunca
doğal sıçramalar tepki gibi görünür (`PROBE_LIMIT_NOTE`, `kontrol.md`). #7–#10'un
hiçbirine kimlik verilmedi; mıknatısın hiç uygulanmadığı bir kayıtta #12 etiketi
çıktı; bu etiket bir uyarana tepki değil, gürültü/sıçrama ölçümüdür. Bu yüzden
aşağıdaki gerçek koşumda mıknatıs adımı ZORUNLUDUR.

## 3. Kanıtlanmayan şey (açıkça)

`#7–#10`'un **hangi fiziksel büyüklük ya da sensörden geldiği kanıtlanmadı.** Elde
yalnız yukarıdaki sayısal davranış var. Bu davranıştan manyetik, yön, jiroskop ya da
başka bir sensör türü çıkarılmaz. Mıknatıs tepkisi ve 90° dönüş süpürmesi ölçülmeden
`manyetik`, `yön vektörü` ya da benzeri bir etiket yazılmaz.

Not: `CHANGELOG.md` içindeki 0.4.592 notu (`#10` manyetik sensör) ve 0.4.443 notu
(`#10 lidar`) bu raporla çelişir; ikisi de bu raporda doğrulanmış sayılmaz.

## 4. Eksik üç ölçüm ve tamamlanma yolu

Protokol hazır: [reports/cihaz-kimlik/protokol.md](protokol.md) — cihaz gelince:

| adım | kayıt | neyi kanıtlar |
|---|---|---|
| duruş 15 s | `durus.bin` | gürültü tabanı, sayaç/sabit ayrımı |
| 90° çevir + geri getir 12 s | `cevir.bin` | sabit büyüklüklü, tek yönde süpüren çift → **yön vektörü** |
| mıknatıs ~10 cm, 3 s, **iki kez** | `miknatis.bin` | uyarana tepki verip **dönen** sütun → **manyetik** |

Koşum (betik ham BLE `.bin` kaydını doğrudan okur — ölçüldü: 1 130 satır, genişlik 12,
bozuk satır 0):

```
node scripts/deviceIdentityTest.mjs \
  --stance  durus.bin --rotate cevir.bin --magnet miknatis.bin
```

Çıktı `reports/cihaz-kimlik/latest.md` + `latest.json`; kimlik yalnız eşik geçilirse
yazılır (`PROBE_LIMITS`: tepki z ≥ 6, mıknatısta ≥ 2 sıçrama + dönüş, çevirmede
≥ 40° süpürme · ≤ 3 bacak · tutarlılık ≥ 0,75 · büyüklük CV ≤ 0,15 · çift katkısı ≥ 0,15).

## 5. Bugünkü eksik ölçümün sebebi

`find` ile arandı — `duruş/çevir/mıknatıs/magnet` adlı kayıt **yok**; kayıtlı 11 dosya
yalnız yürüyüş/gezinti oturumları (duruş penceresi birinin içinde %28 oranında var).
Yani eksik olan kod değil, **uyaranın uygulanmış olması**.
