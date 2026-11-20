# Cihaz ham verisi — bayt düzeyinde denetim (29.10.2026, düzeltme)

Soru: "ilk olarak gelen hex değil mi? sonra textte virgülü belki sen yanlış yere koydun —
hata senin ilk çevrimlerinde olabilir."

Cevap ölçümle: **gelen veri hex/binary değil; cihaz ASCII metin gönderiyor ve virgülleri
cihazın kendisi koyuyor.** Aşağıdaki kanıtlar `cihaz-ble-20261027-105444-442.bin`
üzerinde alındı; bu dosya uygulamanın kendi kaydıdır ve içeriği **bildirimin ham baytıdır**.

## 1. Ham bayt dökümü — metin, hex değil

İlk 96 bayt (onaltılı):

```
39 33 2c 38 30 33 2c 38 30 32 2c 35 33 36 2c 38 35 2c 2d 32 34 34 2c 31 30 35 2c
2d 32 31 30 2c 2d 31 32 37 2c 38 35 33 2c 30 2c 31 34 39 0d 0a 36 39 2c 37 35 39 ...
```

Aynı baytların ASCII karşılığı:

```
93,803,802,536,85,-244,105,-210,-127,853,0,149\r\n69,759,672,427,373,-363,100,...
```

`0x2c` = virgül, `0x2d` = eksi, `0x0d 0x0a` = CRLF. **138 359 baytın tamamında** görülen
farklı baytlar yalnız şunlar: rakamlar (0x30–0x39), virgül 32 142 adet, eksi 12 196 adet,
CR 2 922, LF 2 922. **Bunların dışında tek bir bayt yok** — ikili (binary) alan, uzunluk
öneki, hex metni yok.

## 2. Virgülü uygulama koymuyor

- `src-tauri/src/bt_link.rs` bildirimi olduğu gibi yayınlar: `b64: B64.encode(&n.value)`.
- Aynı baytlar `session_record::append(&state, &n.value)` ile dosyaya yazılır;
  `session_record.rs:340` → `self.file.write_all(bytes)` — **ayırıcı/satır sonu EKLEMEZ**.
- Kayıt üst verisi: `"bytes": 138359, "chunks": 2922` ve dosyada **2 922 satır** var.
  Yani **her BLE bildirimi = tam bir satır** (ortalama 47,3 bayt). Bizim tarafımızda
  birleştirme/bölme yok; paket ortasından kesilme de yok.

Sonuç: satır sonu ve 11 virgül cihazın çerçevesidir. Uygulama yalnız okur.

## 3. Düzeltme: "12 alan = 12 bağımsız büyüklük" DEĞİL

Format 12 alan, ama büyüklük sayısı 12 değil — ölçüm:

| kanıt | sonuç |
|---|---|
| `#11` tüm kayıtlarda yalnız `0` (3280, 1130, 2922 … hepsi) | ölü/dolgu kanal, büyüklük değil |
| `#10` adımlarının **%52'si negatif**, \|adım\| medyan 27 / p90 115 / maks 1 661, CV **%182** | **saat/zaman damgası DEĞİL** (önceki raporun "sayaç" ifadesi yanlıştı) |
| `#10 = −18,65·#9 − 562`, R² **0,82**, gecikme −3…+3 arasında korelasyon −0,91…−0,89 (kaymasız) | `#10` büyük ölçüde `#9`'un kopyası; bağımsız kanal sayılmamalı; `#10`un anlamı kanıtlanmamış |
| `#9`↔`#8` −0,82, `#10`↔`#8` 0,62, `#7`↔`#9` 0,42 | `#7–#10` birlikte yavaş dönen tek grup |

Yani: **11 canlı alan** (#11 hariç), ve bunların içinde en az bir yoğun tekrar var
(#9/#10). Kolon rollerini bu yüzden kanıtla konuşmak gerekir; "12 sensör" denemez.

## 4. Karışan ikinci biçim (virgül izleniminin kaynağı)

| kaynak | ayırıcı | alan | örnek |
|---|---|---|---|
| BLE akışı (`.bin`) | virgül, tam sayı | **12** | `93,803,802,536,85,-244,105,-210,-127,853,0,149` |
| LEGACY `.dat` (`em3dik.dat`) | **sekme**, ondalık | **4** | `"0.000000"	"-300.000000"	"0.000000"	"223.151600"` |

`em3dik.dat`: 16 387 satır, hepsi 4 alan, `"X" "Y" "Z" "Data"` başlığı. Virgüllü/ondalıklı
görünen satırlar bu dosyadan gelir, BLE akışından değil.

## 4b. Operatörün sütun eşlemesi sınaması (29.10.2026)

Önerilen eşleme: `#1 X (adım) · #2 Y (hat) · #3 Z (yükseklik) · #4–#10 gradiometre/
manyetometre · #11 bayrak · #12 renk skalasını süren asıl Data`.

| iddia | test | ölçülen | hüküm |
|---|---|---|---|
| #1/#2/#3 = X/Y/Z konum | konum vektörünün boyu yer değiştikçe DEĞİŞİR | `\|#1-3\|` ort **1039**, CV **%5,4**, min 776 / maks 1444 — **11 kayıtta** 1034–1048 | ❌ çürütüldü |
| #1/#2 adım/hat sayacı | hat boyunca SABİT kalır (yüzlerce satırlık plato) | en uzun sabit blok **8 / 6 / 5** satır · eşsiz değer **412 / 565 / 844** (2 922 satırda) | ❌ çürütüldü |
| #3 yükseklik/derinlik | düz zeminde EN SABİT kanal olmalı | sd **198** (#3) > **123** (#2) > **89** (#1); aralık −107…1198 | ❌ çürütüldü (en oynak kanal) |
| #1–#3 ivmeölçer (yerçekimi) | boy ≈ 1 g sabit, duruşta da aynı | ortalama vektör (42, 898, 459) → boy **1010**; duruşta sd 11/6,4/11 | ✅ tutarlı |
| #4–#10 yedi ayrı sensör | bağımsız kanallar | `\|#7-9\|` 235 CV %7,8 (sabit büyüklüklü vektör) · `#10 = −18,65·#9 − 562`, R² **0,82** | ⚠️ 7 bağımsız kanal DEĞİL |
| #11 bayrak | değişmeli (kilit/yön) | **11 kayıtta yalnız 0** | ⚠️ boş: bilgi taşımıyor |
| #12 = sensörden türeyen Data | manyetik grupla ilişkili olmalı | `#12 ~ \|#4-6\|` r = **0,14 / −0,004 / 0,15** (üç kayıt, işaret kararsız) · `~ #4/#5/#6` r = 0,01/0,00/0,02 | ❌ kanıtlanmadı |

Ek: `#12` bir DEĞER kanalı gibi davranıyor (p1/p50/p99 = 81/130/857, maks 6 091) ve
hareketle büyüyor (duruşta sd **12**, yürüyüşte **240**) — yani "değer" olması
makul, ama **görünen manyetik kanallardan türediği gösterilemedi**.

## 5. Sınır (dürüstçe)

Bu ölçüm **çerçeveyi** kanıtlar: 12 alan, cihazdan gelen ASCII, virgüller cihazın.
Hangi alanın hangi fiziksel sensör olduğu **kanıtlanmadı** — ivme (1 g ≈ 1 000 mG) güçlü,
`#4–#6`'nın dinamik anomali kanalı olması makul, `#7–#10`'un ne olduğu açık değil.
Etiket (ground truth) olmadan kolon adı iddiası yazılmaz.
