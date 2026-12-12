# Çizim doğruluğu kilidi — mutasyon kanıtı (0.4.862)

Amaç: `scripts/buildingTruthProbe.test.js` ve `scripts/buildingPlanImage.test.js`
gerçekten KİLİT mi? Tek noktalık kasıtlı geri dönüşle sınandı.

## Mutasyon (tek nokta)

`ui/hybrid/structureTiers.js` — sınıf kararı:

```js
// önce (doğru):
const type = structureVerified ? clusterType : "trace";
// mutasyon (geçici):
const type = clusterType;
```

Bu, doğrulanmamış düşük alanı yeniden `void` / `chamber` / `tunnel` yapar —
0.4.861'in eski davranışı.

## Mutasyon altında ölçüm (573 kayıt, üretim zinciri)

| ölçüm | mutasyonlu | doğru (0.4.862) |
|---|---:|---:|
| doğrulanmış yapı iddiası | **923** | **0** |
| — tünel | 5 | 0 |
| — boşluk | 914 | 0 |
| — oda | 4 | 0 |
| manyetik iz | 0 | 923 |
| metal | 2189 | 2189 |
| yapısal iddialı kayıt | 404 / 573 (%70,5) | 0 / 573 |

## Kırılma çıktısı

`npx vitest run scripts/buildingTruthProbe.test.js` → **exit 1**

```
FAIL scripts/buildingTruthProbe.test.js > bina çizimi — gerçek kayıt regresyonu
     > 573 kaydın bitmiş çiziminde yapısal iddia yok, iz ve metal var
AssertionError: expected 923 to be +0 // Object.is equality
Tests  1 failed | 7 passed | 1 skipped (9)
```

`npx vitest run scripts/buildingPlanImage.test.js` → **exit 1**

```
FAIL scripts/buildingPlanImage.test.js > bina çizimi — plan görseli (üretim çıktısı)
     > son tur çizimi yapısal iddia göstermez; iz ve metal görünür
AssertionError: expected 1 to be +0 // Object.is equality
Tests  1 failed | 1 passed (2)
```

Plan fikstürü (`cihaz-ble-20261209-220630-350.bin`) mutasyon altında 1 tünel
üretiyor; doğru kodda 0.

## Geri alma ve yeşil durum

Mutasyon aynı satıra geri yazıldı (`structureVerified ? clusterType : "trace"`).
Sonra:

- `npx vitest run scripts/buildingTruthProbe.test.js` → **8 geçti · 1 atlandı**;
  rapor sayaçları: yapısal **0**, manyetik iz **923**, metal **2189**.
- `npx vitest run scripts/buildingPlanImage.test.js` → **2 geçti**; plan: metal 2,
  iz 4, tünel/boşluk/oda 0.
- `npm run test:js` → **6682 geçti · 84 atlandı · 0 hata**.
- `npm run build` → ✓ · `git diff --check` → temiz.

## Sınır

- Mutasyon yalnız sınıf satırındaydı; başka bir noktada (ör. `objectSummary`
  etiketi) yapılan geri dönüş bu iki testin kapsamı dışındadır — kilit üretim
  çıktısının SINIFINI ölçer, her tüketiciyi ayrı ayrı değil.
- Kayıt klasörü olmayan makinede regresyon testi atlanır (sahte kayıt üretilmez);
  kilit o makinede koşmaz.
