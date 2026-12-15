# Amaç: "cihaz nerede, obje nerede" — bugün verilebilen yanıt

Tarih: 1 Aralık 2026 · Sürüm **0.4.739** · Konum/kalibrasyon yolu çalışma
zamanında bağlı; "cihaz → obje" satırı artık **panelin gerçek fonksiyon
zincirinden** geçen testle kilitli · Gerçek saha doğrulaması hâlâ **P0**
operatör ölçümüne bağlı.

Programın amacı tek cümlede: **yeraltındaki gerçek objeyi (yapı ve metal
anomalisi) bulmak ve "cihaz nerede · obje nerede" sorusunu yanıtlamak.** Bu
belge, o cümlenin hangi parçasının KODDA çalıştığını, hangisinin hâlâ ölçüm
beklediğini yazar.

## 1. Üç soru, bugünkü durum

| Soru | Durum | Kanıt |
|---|---|---|
| **Cihaz nerede?** (metre) | **Yol bağlı, veri yok**: kalibrasyon varsa metre cinsinden iz üretilir; yoksa/kapı reddederse **0 nokta** + sebep | `ui/device/positionTrack.js` + `deviceLink.deviceMeasuredTrack`; panel hattı testi (aşağıda) |
| **Obje nerede?** (yatay) | **Göreli** konum + belirsizlik (mevcut) | `livePositionEstimate`: 3 kayıtta 65 karenin 32'sinde (%49) konum |
| **Cihaz → obje?** | **Uçtan uca bağlı ve testli**: iki ölçülmüş uç varsa "cihaz → obje: 5 m · 53,1° · veri çerçevesi"; yoksa "ölçüm yok — sebep" | Panel testi: `livePanel.test.js` → "cihaz → obje canlı panel hattı" (3 test) |
| **Ne kadar derinde?** | **Formül** — satır bunu açıkça yazıyor: "formül … ölçüm değil" | `liveAnalysisText` derinlik etiketi |
| **Gerçek obje mi?** | İddia edilmiyor (değişmedi) | karıştırılmış kontrol bazı kayıtlarda gerçeğe eşit/üstün |

## 2. Uçtan uca kanıt: sentetik fikstür PANELİN gerçek hattından geçiyor

Kanıt kaynak kilidi (grep) değil: `bindLivePanel` ile kurulan panel,
`btn-live-replay-start` ve `btn-live-analyze` düğmeleriyle sürülür ve metin
panelin **kendi düğümünden** (`#live-range-note`) okunur. Çağrılan zincir
üretimdeki zincirin aynısıdır:

```
bindLivePanel({ readPoints, readRecording, readDeviceTrack, readRangeUnit … })
  → oynatma/analiz turu
  → deviceTrackNow()            (ui/live/livePanel.js)
  → analyzeLiveCells({ deviceTrack, … })
  → liveRangeNoteText → deviceTargetNote
  → analysis.rangeNote → #live-range-note (gerçek düğüm)
```

Test dosyası: `ui/live/__tests__/livePanel.test.js` →
`cihaz → obje canlı panel hattı (sentetik fikstür — saha ölçümü değil)`.

| Test | Kurulan | Panelin yazdığı (düğümden) |
|---|---|---|
| 5 m yürüyüş | iz, hedefin **ölçülen** tarama konumunun (3, 4) m gerisinde biter (3-4-5 üçgeni); kapı izi geçirir (0'dan fazla nokta) | `cihaz → obje: 5 m · 53,1° · veri çerçevesi` — mesafe 5,00 m (kabul <%10), kerteriz 53,13° (kabul <1°), "veri çerçevesi" yazılı |
| Kalibrasyon yok | `devicePositionTrack(… calibration: null)` | **0 nokta** (`points: []`) + `cihaz → obje: ölçüm yok — kalibrasyon yok …`; metinde `m · °` yok |
| Kapı reddetti | `rotatingRows()` (sabit yarıçaplı dönen çift) | **0 nokta** + `cihaz → obje: ölçüm yok — … kapı reddetti …`; metinde `m · °` yok |

Not: test koşumunda `#live-range-note` düğümü sahte DOM'da **yoktu** (harness
`LIVE_IDS` listesinde değildi) — bu turda eklendi; satır artık gerçekten
yazdırılıp okunuyor. Sayılar panelin kendi `rangeNote`'undan gelir; fikstür
yalnız KOD yolunu sınar, saha doğruluğu iddiası taşımaz.

## 3. `positionCalibration.mjs` — gerçek kayıtlarla neden exit 2?

Komut: `node scripts/positionCalibration.mjs --windows <kimlik-pencereleri-*.json>`
(11 dosya, `%APPDATA%\Votex\identity`). Dosya başına **satır sayıları**
(duruş / kaydır X / kaydır Y), ölçülen en güçlü eksen tepkisi (Δ ve gürültü
katı) ve betiğin kararı:

| Dosya | Satır (duruş/X/Y) | En iyi X tepkisi | En iyi Y tepkisi | Karar | Exit |
|---|---|---|---|---|---|
| 20261030-083240-082 | 248/0/0 | — | — | kaydır X penceresi yetersiz (0 < 40) | 2 |
| 20261030-152624-758 | 227/220/207 | #2 Δ 953 (476×) | #12 Δ −689 (689× · span 4157) | eksenler ayrışmadı (#2 karşı kaydırmada 0,5× · #12 21×) | 2 |
| 20261030-154617-208 | 234/221/213 | #12 Δ 2735 (1367×) | #10 Δ 101 (5,6×) | eksenler ayrışmadı (#12 0× · #10 50,67×) | 2 |
| 20261030-154618-693 | 234/221/213 | #12 Δ 2735 (1367×) | #10 Δ 101 (5,6×) | eksenler ayrışmadı (#12 0× · #10 50,67×) | 2 |
| 20261030-160640-114 | 266/266/256 | #10 Δ 1528 (117×) | #8 Δ 3 (3×) | eşik üstü Y tepkisi yok | 2 |
| 20261030-170813-112 | 276/295/23 | #12 Δ 328 (36×) | — (span 155 · Δ 18 ≈ 1,5×) | kaydır Y penceresi yetersiz (23 < 40) | 2 |
| 20261030-171955-000 | 276/295/23 | #12 Δ 328 (36×) | — (span 155 · Δ 18 ≈ 1,5×) | kaydır Y penceresi yetersiz (23 < 40) | 2 |
| 20261030-172423-714 | 233/439/248 | #10 Δ 385 (32×) | #7 Δ 19 (38×) | eksenler ayrışmadı (#10 36,08× · #7 24×) | 2 |
| 20261030-182533-001 | 157/0/0 | — | — | kaydır X penceresi yetersiz (0 < 40) | 2 |
| 20261116-155857-566 | 547/193/17 | #4 Δ 620 (124×) | — (span 163 · Δ −20 ≈ 3,3×) | kaydır Y penceresi yetersiz (17 < 40) | 2 |
| 20261118-160731-243 | 334/0/0 | — | — | kaydır X penceresi yetersiz (0 < 40) | 2 |

Okuma: **X ekseni gerçekten kaymış** (953–1528 birim ≈ 1–1,5 m, ~1000 birim/m
mertebesi), ama **Y ekseninde bağımsız hareket yok**:

- 4 dosyada kaydırma penceresi **hiç yok** (0 satır) — yeni 5 adımlı ve
  1–2–3 m kimlik koşumları; bunlarda "1 m kaydır" adımı yok.
- 2 dosyada Y penceresi var ama **17/23 satır**; 40 satır eşiği düşse bile en
  iyi Y tepkisi 1,5× / 3,3× gürültü — 5× eşiğinin altında.
- Geriye kalan 3 dosyada iki pencere de ≥40 satır, ama Y'nin en güçlü
  sütunu X kaydırmasında da oynuyor (`#12` span 4157–10000 birim: salınan
  sayaç/osilasyon; `#10` X'te 36×, Y'de 38×) → **dik kaydırma ayrımı yok**,
  dönen/osilasyonlu çift konum sayılmaz.

Yani exit 2 **veri eksikliğidir**, betiğin kaçırdığı bir ölçüm değil:
operatörün 1 m'lik **Y kaydırması** kayıtlarda gerçek yer değiştirme
üretmemiş. Exit 0 yolu (ölçümün gerçekten geçtiği hal) yalnız sentetik pencere
fikstürüyle gösterilebildi; o fikstür koşumdan sonra silindi ve bu turda
**sentetik/menşesiz veriyle exit 0 üretilmedi**.

### Bu turda düzeltilen gerçek hata: sıfır gürültülü sabit sütun

Betik, duruş penceresinde jitter'ı **0** olan sütunlarda tepki/gürültü oranını
`sonsuz` sayıyordu. Gerçek dosyalarda `#7` tam olarak böyle: duruşta ardışık
fark 0, kaydırmada Δ 14 birim (span 22) → **iki eksenin de kazananı** olup
kararı "aynı sütun iki eksende kazandı (#7)" diye yanlış gerekçeyle
reddettiriyordu. Düzeltme (`ui/device/positionCalibration.js`): taban artık
verinin kendi çözünürlüğü — duruş penceresindeki **en küçük pozitif gürültü**;
hiçbir sütun jitter göstermiyorsa "gürültü tabanı sıfır — oran ölçülemez"
denir. Eşik (5×) ve eksen ayrımı **değişmedi**; yalnız 0'a bölme kaldırıldı.
Sonuç: 11 dosyanın **hiçbiri** exit 0'a dönmedi, ama gerekçeler artık gerçek
engeli yazıyor (yukarıdaki tablo). İki yeni birim test bunu kilitliyor.

## 4. Hâlâ OPERATÖR ÖLÇÜMÜ bekleyen

| # | İş | Neden bekliyor |
|---|---|---|
| P0 | 1 m kaydırma kalibrasyonu koşumu | Cihazın akışında konum kanalı yok; **her iki eksende** gerçek 1 m kaydırma sahada, şerit metreyle yapılmalı. Bugün `shared/positionCalibration.json` **yok** ve 11 gerçek dosyanın hiçbiri iki ekseni de kanıtlamıyor |
| P3-saha | Derinlik formülünün etiketle sınanması | `reports/canli-sinyal/saha-olcumu-protokolu.md` (2 baz × 4 mesafe = 8 kayıt) — kayıt yok |
| P4 | "Gerçek obje" kanıtı | Bilinen gömülü hedef + karıştırılmış kontrol seti yok |

Kalibrasyon geldiğinde izlenecek yol: CANLI 3D → Kimlik testi (8 adım, "1 m
kaydır" — **X ve Y ayrı ayrı**) → 💾 Adım kayıtları → `node
scripts/positionCalibration.mjs --windows <dosya> --apply`. Dosya yazılınca
uygulama bir sonraki açılışta okur; aynı oturumda koşulduysa ölçüm doğrudan
bağlanır.

## 5. Doğrulama (bu tur)

- `npm run test:js` → **444 dosya geçti / 19 atlandı · 5447 test geçti / 63 atlandı** (exit 0). Yeni: panel hattı 3 test + `positionCalibration` 2 test.
- `npm run build` → exit 0 (vite, 7,47 s).
- `cargo check --manifest-path src-tauri/Cargo.toml` → exit 0 (`votex v0.4.739`).
- `git diff --check` → temiz (yalnız CRLF dönüşüm uyarıları, hata yok).
- `node scripts/positionCalibration.mjs --windows <her gerçek dosya>` → **11/11 exit 2**, gerekçeler §3'teki tabloda; hiçbiri uydurma/sentetik veriyle 0'a çevrilmedi.
- Sürüm tutarlı: package.json / package-lock.json / src-tauri/Cargo.toml / Cargo.lock / iki tauri conf / .iss / build_single_setup.py = **0.4.739**.

## 6. Sınırlar

- **Gerçek saha doğrulaması YOK**: sentetik fikstür kodu sınar, sahada ölçülmüş
  doğruluk iddiası taşımaz; gerçek doğrulama P0'a bağlı.
- Kalibrasyon yokken "cihaz nerede" yanıtı yoktur; kod bunu söyler, sayı uydurmaz.
- Obje konumu hâlâ çerçeve/sıra ızgarasına göre görelidir; çıpa verilmediği
  sürece mutlak koordinat değildir.
- Betiğin exit 2 sınırı **kaldı**: nedeni yukarıdaki satır/sütun sayılarıyla
  veri eksikliğidir (1 m Y kaydırması), betiğin eşiği değil.
