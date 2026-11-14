# Birleşme eşikleri — gerçek saha ölçümü (2026-11-09)

Soru: `ui/live/structureMerge.js` içindeki üç birleştirme eşiği —
**EN/BOY toleransı** (`SIZE_TOLERANCE` 0,25), **derinlik toleransı**
(`DEPTH_TOLERANCE_M` 0,5) ve **boşluk** (`MAX_GAP_CELLS` 1) — gerçek sahada
ayrışıyor mu, yoksa keyfî mi?

Kısa cevap: **bu makinenin kayıtlarıyla ayrıştırılamadı.** Eşikler
değiştirilmedi; nedeni ve sınırları aşağıda ölçülen sayılarla yazılı.

## Yöntem

`scripts/structureMergeThresholdProbe.mjs` (opt-in:
`VOTEX_STRUCTURE_MERGE_AUDIT=1 npx vitest run scripts/structureMergeThresholdProbe.test.js`)
kayıtları **üretim zincirinin kendisinden** geçirir — ikinci bir tespit,
ızgara veya birleştirme kuralı yok:

```
kayıt → pointsFromRecordingBase64 (konum kapısı)
      → konum reddinde stepGridPoints (canlı yolun geri dönüşü)
sinyal → legacyRowMagnitude (üç eksen → hypot · tek kanal → kendi değeri)
ızgara → dataGrid.buildDataGrid
tespit → liveAnalysis.analyzeLiveCells (%20 · %35 · %50 · %65 · %80)
eşleştirme → structureMerge.mergeVoids (tolerans · boşluk · derinlik süpürmesi)
```

Her kayıt için **karıştırılmış kontrol** de aynı zincirden koşar (hücre
manyetik değerleri deterministik olarak karıştırılır). Bir eşik ancak gerçek
veride kontrolden fazla gövde üretiyorsa "ayrışıyor" sayılır.

Süpürülen ayarlar: tolerans 0,05–0,50 (7 değer) × boşluk 0–3 hücre (4) ×
derinlik 0,2–1,0 (5) = **140 ayar**, 5 hassasiyet kademesinde.

## Ölçüm

| ölçü | sonuç |
|---|---|
| Kayıt / koşum | 10 kayıt × 5 hassasiyet = **50 koşum** |
| Boşluk tespiti | toplam **10** (koşum başına 2 yalnız TEK kayıtta) |
| Boşluk çifti | toplam **5** |
| Boşluk üretmeyen kayıt | **9/10** |
| Çift geometrisi (tüm kademelerde aynı) | göreli EN/BOY **0,333** · kutu boşluğu **4,83 hücre** · derinlik farkı **0** |
| Süpürme sonucu | her ayarda **0 gövde / 0 üye** (gerçek ve kontrol aynı) |
| Üretim eşiğinde ayrışan koşum | **0/50** |

Boşluk üreten tek kayıt: `cihaz-ble-20261106-142525-104.bin` (900 hücre,
2 boşluk). Diğer dokuz kayıtta canlı analiz metal veriyor (ör. 14 metal,
4 metal, 6 metal) ama **boşluk vermiyor**.

Süpürme **dejeneredir**: 140 ayarın hepsi aynı çıktıyı (0 gövde) üretiyor,
çünkü birleştirilecek ikinci boşluk yok. Böyle bir tablodan "en iyi eşik"
seçmek veri değil gürültü seçmek olurdu.

## Tek ölçülen çift ne söylüyor

Tek gerçek çift iki şartı da aşıyor:

- göreli EN/BOY farkı **0,333 > 0,25** (boyut toleransı),
- kutu boşluğu **4,83 hücre > 1** (boşluk eşiği).

Yani üretim eşiği bu çifti **bilinçli olarak birleştirmiyor** — "eşik
birleştirmeyi kaçırıyor" iddiası bu veriyle kurulamaz. Aynı çiftin derinlik
farkı 0 olduğu için derinlik eşiği (0,5) bu çiftte hiç devreye girmiyor:
derinlik toleransı bu saha verisinde **hiç sınanmadı**.

## Yan bulgu (0.4.514'te DÜZELTİLDİ)

Canlı yolun konum reddi geri dönüşü adım ızgarasını sinyal olarak tek eksenle
besliyordu: `deviceLink.deviceMeterPoints` → `stepGridPoints({ valueIndex: cols.bx })`.
Artık aynı yol `signalOf: legacyRowMagnitude` ile **|B|** okur; ölçüm sırasında
bulunan fark (aynı kayıt, %50):

| sinyal | sonuç |
|---|---|
| `bx` (üretimdeki adım ızgarası) | **0 tespit** (aralık 25) |
| `legacyRowMagnitude` = hypot(bx,by,bz) | **14 metal + 2 boşluk** (aralık 244) |

Yani konum reddedildiğinde bağlayıcı kısıt boşluk eşiği değil, **sinyal
sütunudur**; eşik ayarı bu yolu düzeltmez. Sinyal yolu 0.4.514'te |B|'ye
bağlandı ve yeni sonda (`scripts/liveStepGridSignalProbe.mjs`) iki sinyali 10
kayıtta karşılaştırdı — ayrıntı: `reports/canli-sinyal/adim-izgara-sinyali.md`,
özet AGENTS maddesinde. Eşikler (0,25 · 1 hücre · 0,5) bu ölçümle
DEĞİŞTİRİLMEDİ.

## Birim dürüstlüğü

- Ölçülen yol `step-grid`: hücre = **tarama sırası**. Göreli EN/BOY oranı ve
  hücre cinsinden boşluk karşılaştırılabilir; **metre iddiası yoktur**.
- Derinlik model birimidir; "0,5 m" hükmü bu veriyle kurulmadı.
- Yalnız `points` yolu (konum kanalı) metre verir; bu makinede o yolu kullanan
  tek kayıt 3 hücre üretti (ölçüme yetmez).

## Karar

- Eşikler **DEĞİŞTİRİLMEDİ** (0,25 · 1 hücre · 0,5) — ayrışma ölçülmedi;
  kanıtsız eşik yazmak bu depoda yasak.
- Kalibrasyonu açacak veri: konumu **ölçülmüş** (metre) ve aynı gövdede
  **≥ 2 komşu boşluk** veren bir tarama. Bu makinedeki 10 kayıtta böyle bir
  tarama yok.
- Ham süpürme tablosu: `reports/birlesik-bosluk/esikler-latest.md`
  (sonda her koşumda yeniden üretir).
