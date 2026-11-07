# K4 — SAHA KERTERİZ ŞERİDİ: konum kapısı AÇIK, metre birimiyle ölçüm

Tarih: 2026-11-07T12:1xZ · makine: bu masaüstü · üretim kodu değişmedi

Soru: konum kapısı (`positionSource`) açıkken (çift `measured`) saha kerteriz şeridi
metre birimiyle doldurulabiliyor mu?

**Hüküm: ÖLÇÜLEMEDİ — bu makinede kapının `measured` dediği gerçek veri YOK.**
"Ölçülemedi" ≠ "yok": eşik/kapı çalışıyor, ölçülecek konum kaydı yok.

## 1) Canlı cihaz akışı — şu anda mümkün değil (ölçüldü)

`node scripts/ble_inventory.ps1` (salt okuma, WinRT envanteri):

```
ESLESMIS_CIHAZ=0
BILINEN_CIHAZ=0
BAGLI_CIHAZ=0
```

Masaüstü uygulaması çalışmıyor (`votex.exe` yok), 1420/1421/1422/1430 portlarında
dinleyen yok. Yani "canlı cihazdan akan veri" bu turda mevcut değil; canlı akış
ölçümü için önce cihazın bağlanması gerekir.

## 2) Kayıtların konum kapısı taraması — 34 kayıt (ölçüldü)

`node scripts/positionGateScan.mjs` (üretim çözücüsü + üretim kapısı; eşleme
`ble:PROTON` → x_pos `#1` · y_pos `#2`, birim alanı yok → varsayılan cm):

| ölçüm | sonuç |
|---|---|
| taranan kayıt | 34 (boş olmayan `.bin`) |
| eşlenen çifti kapı `measured` sayan | **0** |
| kapı hüküm vermedi (`unverified`, örnek < 30) | 1 |
| oynatma yolunda nokta üreten | 1 |
| eşlenen çiftin kararı | rotating 22 · unverified 1 · no-walk 10 · kanıt yok 1 |

Eşlenen çiftin en yüksek yürüyüş oranı `0,104` (`cihaz-ble-20261024-152710-967.bin`)
ama o çift `rotating` (|çift| CV %17,4 ≤ %20 → dönen vektör). `no-walk` grubunda en
yüksek ilerleme `0,022` (eşik `0,05`). Yani **hiçbir kayıtta eşlenen çift metre
iddiası taşımıyor**; şeridin metre değeri bu veriyle kurulamaz.

Not: kapı ham birim → metre dönüşümünü üretim varsayılanıyla (cm) yapar; kayıtta
birim alanı yok (`deviceUnits` boş), bu yüzden "m" sütunları bu varsayıma dayanır.

## 3) 66 çiftin taraması — eşlenmemiş `measured` adayları (ölçüldü)

2244 çiftte `measured` çıkan **7** çift, 2 kayıtta:

| kayıt | çift | ilerleme | örnek | CV | X / Y salınımı (m) | yol (m) | net (m) |
|---|---|---|---|---|---|---|---|
| cihaz-ble-20261025-111538-986.bin | #7/#8 | 0,06 | 1020 | %40,9 | 2,14 / 3,18 | 40,01 | 2,38 |
| cihaz-ble-20261024-152710-967.bin | #1/#7 | 0,155 | 225 | %67,1 | 11,53 / 1,86 | 59,07 | 9,18 |
| cihaz-ble-20261024-152710-967.bin | #1/#8 | 0,155 | 225 | %40,4 | 11,53 / 0,69 | 58,51 | 9,09 |
| cihaz-ble-20261024-152710-967.bin | #1/#9 | 0,152 | 225 | %69,9 | 11,53 / 1,48 | 59,76 | 9,1 |
| cihaz-ble-20261024-152710-967.bin | #1/#12 | 0,139 | 225 | %48,5 | 11,53 / 3,12 | 65,56 | 9,08 |
| cihaz-ble-20261024-152710-967.bin | #7/#9 | 0,109 | 225 | %25,4 | 1,86 / 1,48 | 14,12 | 1,53 |
| cihaz-ble-20261024-152710-967.bin | #7/#12 | 0,066 | 225 | %36,7 | 1,86 / 3,12 | 21,38 | 1,41 |

Bu çiftler **konum kanıtı değildir**: en yüksek ilerleme eşiğin (0,05) hemen üstünde,
salınımlar 0,7–3,2 m, örnek 225–1020 ve `#1` (yerçekimi üçlüsünün bileşeni) tekrar
tekrar taraf. Eşleme operatör kararıdır; bu tarama eşleme ÖNERMEZ, yalnız kapının
hangi çiftleri geçirdiğini sayar (`positionGateScan.mjs` raporu:
`reports/konum-kaynagi-ag/kapi-taramasi.md`).

**Ayrı ölçüm (0.4.506):** bu 7 çift bağımsız bir sınamadan geçirildi
(`node scripts/measuredPairProbe.mjs` → `reports/konum-kaynagi-ag/measured-cift-sinamasi.md`):
hiçbiri eşleme adayı değil — hepsi TEK oturumda `measured`, düz koşu payı **0,01–0,07**
(bilinen düz yürüyüş **1,00** · bilinen gürültü **0,00** · eşik 0,5); `#1/7`, `#1/8`, `#1/9`
çiftlerinde partner yerine gürültü konunca da `measured` (karar tek kanaldan geliyor);
`#7/12`'de adım CV 1,87. **Sonuç: eşleme önerisi çıkmadı.**

## 4) Kapının reddetmediği tek kayıtla e2e — şerit dolmuyor (ölçüldü)

`cihaz-ble-20261106-142521-049.bin` (245 bayt, 6 satır) — kapı `unverified`
(6 < 30 örnek, hüküm yok), oynatma yolu **6 nokta** üretir ve reddetmez.
Gerçek Chromium (koşucunun kendi Vite sunucusu; saha işareti üretim `applyFieldMode` ile zorlandı, görünüm 1382×804):

- künye: "6 ölçüm noktası" · birim cm · çerçeve 1,00 × 1,00 m · hücre 0,01 × 0,01 m
- oynatma tamamlandı (3 943 ms), yüzey çizildi
- analiz: **0 satır** — "analiz: 6 hücre · %50 · 1.75σ — eşiği geçen yapı yok (ölçülen alan)"
- karta dokunacak tespit olmadığı için **şerit/ok ölçülemedi** (`E2E_EXIT=1` — koşucu
  "analiz liste üretti" kontrolünde durur)

Yani kapı açık olsa bile 6 noktalı kayıttan tespit çıkmıyor; şeridin metre değeri
kurulamıyor.

## Sınır ve sonraki adım

- Metre birimiyle şerit ölçümü için **konum çifti `measured` olan bir kayıt** ya da
  **bağlı cihazdan canlı akış** gerekir. Bu makinede ikisi de yok (1. ve 2. bölüm).
- Gereken kayıt: bilinen ölçüde düz yürüyüş (ör. 5 m ileri), aynı eşlemeyle; kapı
  `measured` dediğinde aynı komutla ölçüm tekrarlanır:
  `npm run test:e2e:field-bearing -- --recording="C:\\...\\<kayıt>.bin"`
-  Eşik/kapı davranışı DEĞİŞMEDİ; `positionSource` eşikleri (`0,5 m` eksen, `%20` CV,
  `0,05` yürüyüş) bu turda ölçümle sınanmadı, yalnız uygulandı.

## 5) Tekrar kontrol — 2026-11-07 (bilinen mesafeli yürüyüş kaydı bekleniyor)

- Kayıt klasöründe **bugün değişen dosya yok** (`find -newermt "2026-11-07 00:00"` boş);
  en yeni `.bin` hâlâ `cihaz-ble-20261106-142525-104.bin` (6 Kasım 17:29, 184 672 bayt).
  Klasördeki tek yeni çıktı `votex-olcum-20261106-1826.dat` + `-2b.png` (6 Kasım 18:26) —
  bu LEGACY ölçüm dışa aktarımıdır, BLE `.bin` akışı değil; konum kapısı bu yolda çalışmaz.
- Kapı taraması yeniden koşuldu (`node scripts/positionGateScan.mjs`): **34 kayıt ·
  `measured` 0 · rotating 22 · no-walk 10 · unverified 1 · kanıt yok 1** — önceki turla
  aynı sayılar (yeni kayıt girmediği için beklenen).
- Bağlı cihaz/uygulama yok (`votex.exe` kapalı) → canlı akış da yok.
- **Hüküm değişmedi: ÖLÇÜLEMEDİ (kayıt yok).** Kayıt geldiğinde izlenecek yol:
  1. `node scripts/positionGateScan.mjs --file "<kayıt>.bin"` → eşlenen çift `measured` mi?
  2. `npm run test:e2e:field-bearing -- --recording="<kayıt>.bin" --out=reports/saha-kerteriz/yuruyus-<tarih>.md`
  Metre iddiası YALNIZ 1. adım `measured` dediğinde kurulur; `unverified` (örnek < 30)
  nokta çizse de metre iddiası taşımaz, ölçüm "ölçülemedi" kalır.
