# Dikey yapı (kuyu) sınıfı — ne değişti, ne ölçüldü

Tarih: 12 Aralık 2026 · Sürüm: **0.4.866** · Kapsam: `ui/hybrid` sınıflandırma +
HİBRİT sahne/çizim + yeni ölçüm sondası.

Soru (operatör): *"Yatay yapılar çizip duruyorsun, dikey yapı neden çizmiyorsun?"*

Cevap: HİBRİT sınıf listesinde **dikey yapı türü yoktu** (boşluk · tünel · oda ·
metal · manyetik iz). Kuyu/şaft (dikey yapı) yalnız ELIC görüntü yolunda vardı.
Bu turda tür eklendi, kapısı ölçüldü.

## 1) Ne değişti

| Dosya | Değişiklik |
|---|---|
| `ui/hybrid/shaftGate.js` (yeni) | **Ağız halkası** ölçümü (`ringCoverage`) + kapı (`shaftGate`). Halka = kümenin hemen dışındaki 1 hücrelik çemberde tohumu geçen yüksek hücreler. Kapı: dört yan da kapalı + kapsam ≥ `WALL_MIN_COVERAGE` (0,5 — duvar kanıtıyla aynı sayı) + ağız ölçü bandı. |
| `ui/hybrid/objectShape.js` | `SHAPE_BANDS.shaft` (0,45–2,5 m · oran ≤ 1,6) — sınırlar uygulamanın mevcut bantlarından türer (`jar.sizeMin`, `tombRoom.minBoth`, `jar.maxAspect`); test bunu kilitler. `SHAPE_LABELS.shaft = "kuyu (dikey yapı)"`, tür dalı. |
| `ui/hybrid/structureTiers.js` | Düşük küme için kuyu kanıtı **komşuluk kapısından önce** bir kez ölçülür; kanıt geçerse sınıf `shaft` olur ve küme komşuluk (cohesion) kapısına takılmaz. `valueMeasured` kuyuda `false` (kanıtı genlik değil). |
| `ui/hybrid/detectionClass.js` | Sözcük `KUYU (DİKEY)`, sayaç `kuyu`, üç durumlu iddia `state:"shaft"`, sınıf satırı. |
| `ui/hybrid/objectSummary.js` | Satır etiketi tek sözlükten; kuyu satırı değer/güven yazmaz. |
| `ui/hybrid/structureMeshes.js` | `buildShaft`: yüzeyden aşağı inen açık silindir + ağız halkası + 4 dikey kılavuz + taban halkası. Boy = **ölçülen model derinliği** (`depthM`); derinlik yoksa gösterim yüksekliği. `STRUCTURE_COLORS.shaft`. |
| `ui/live/liveScene.js` | Kuyu gövdesi **yüzeyden** başlar (`y=0`), diğer gövdeler gibi derinlik kotasına oturmaz; `depthM` üretimden geçer. |
| `ui/live/metalInVoid.js` | Kuyu düşük alan yuvasıdır (`LOW_CONTAINER_TYPES`) → içindeki metal "KUYU İÇİ METAL". |
| `ui/hybrid/__tests__/shaftType.test.js` (yeni) | 16 test: halka ölçümü, kapı (band/halka), sınıf, sözlük, satır, gövde (yüzeyden −derinliğe), bant türetmesi. |
| `scripts/shaftTypeProbe.mjs` + `.test.js` (yeni) | Gerçek + karıştırılmış kontrol + yapay kuyu (pozitif kontrol) ölçümü; raporu `dikey-yapi.md`e yazar. |

## 2) Kapı neden böyle (ölçümle)

- **Derinlik kapı DEĞİL.** Derinlik modeli güçlü düşük sinyali **sığ** gösterir.
  Yapay kuyu ağzı 2,84 m, tur derinlik medyanı 12,63 m çıktı: "güçlü kanıt" ile
  "derin" aynı veride çelişiyor. Derinlik ölçülür, satırda/gövdede yazılır;
  sınıf kararına girmez.
- **Komşuluk muafiyeti.** Kuyu ağzının çevresi zorunlu olarak yüksektir; komşuluk
  ölçüsü (üye z × komşu z) bu biçimde negatife düşer. Muafiyetten önce yapay
  kuyu **0/12** sınıf üretiyordu. Gürültü sınavı karıştırılmış kontroldür.

## 3) Ölçüm (586 kayıt, üretim zinciri)

Komut: `VOTEX_SHAFT_TYPE_AUDIT=1 npx vitest run scripts/shaftTypeProbe.test.js`
(~51 s). Tam tablo: `reports/canli-bina/dikey-yapi.md`.

| Ölçüm | Gerçek | Karıştırılmış kontrol |
|---|---:|---:|
| tespit (tüm sınıflar) | 3166 | 3131 |
| düşük (negatif) | 946 | — |
| ağız bandında | 62 | — |
| ağız halkası kapalı (4/4 yan) | **0** | — |
| **kuyu (`shaft`)** | **0** | **0** |

- **Pozitif kontrol: 40/40.** Gerçek kayda gömülen yapay kuyu (2 × 2 hücre ≈ 2 m
  ağız + yüksek halka) her koşumda `KUYU (DİKEY)` üretti. Kapı biçimi tanıyor.
- **Gerçek kayıtlarda 0.** Banddaki 62 düşük tespitin HİÇBİRİNDE dört yanı kapalı
  halka yok. Bu set simetrik betonarme binadır; kuyu beklenmiyor.
- Kontrol gerçeği geçmiyor (0 ↔ 0): sınıf gürültüde üretilmiyor.

## 4) Test ve doğrulama

- Yeni test: `shaftType.test.js` **16 geçti**.
- Odaklı paket (`structureTiers` · `objectShapes` · `objectSummary` · `shaftType`):
  **139 geçti · 0 hata**.
- Tam JS paketi: **6 744 geçti · 90 atlandı · 0 hata** (`npm run test:js`).
- `npm run build` temiz · `git diff --check` temiz (0).
- Ölçüm sondası: 586 kayıt · pozitif kontrol 40/40 · ~51 s.
- Yayın: `npm run ship -- patch` → **0.4.866**, setup ÜRETİLMEDİ. İki kanal
  (`D:\votex_Artemis` · `modules\dft_packager\dist\UpdatePackage`) doğrulandı:
  manifest 0.4.866, ikili `55cfdea295e1d7ac…`, ekran "Güncel (0.4.866)" ve
  "Güncelleme hazır · 0.4.865 → 0.4.866".
- **GÖRSEL KONTROL YAPILMADI**: kuyu gövdesi (silindir + ağız halkası) canlı
  sahnesinde gözle görülmedi; gerçek kayıtlarda kuyu 0 olduğu için ekranda da
  0 gövde çıkar. Gövde yalnız birim testiyle (yüzeyden −derinliğe, 4 kılavuz,
  halka) doğrulandı.

## 5) Sınırlar

- Gerçek **kuyu etiketli kayıt yok**: pozitif kontrol sentetiktir (yapay düşük ağız
  + yapay yüksek halka), gerçek zemin değil.
- Ağız halkası manyetik **yüksek şerittir**; yapısal duvar kanıtı değildir.
- Derinlik cihazın z ekseni değil, `depthAnalysis` modelinin tahminidir.
- 4/4 yan şartı muhafazakârdır: gerçek bir kuyu bir yanı açık (giriş) ise sınıf
  üretilmez. Gerçek kuyu kaydı gelince eşik yeniden ölçülmeli.
- Kuyu birleştirmeye (`structureMerge`) GİRMEZ; metal yuvası olarak sayılır.
