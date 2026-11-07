# Eksen baskınlık eşiği — ölçümle kalibrasyon

Tarih: 2026-10-30 17:25:46
Kaynak: `panel bandı (1,05× … 2,11×)`

## Ne ölçülüyor

Kimlik testinin manyetik üçlüsü "bu sütun KENDİ ekseninde ötekilere göre ne kadar baskın"
sorusuna dayanır. İki sayı ölçülür: **kendi** (kazanan sütun / öteki eksenlerin en büyüğü) ve
**sızma** (aynı eksende ikinci sıradaki sütunun aynı oranı). Eşik ikisinin ARASINA düşmelidir
(`sızma < eşik ≤ kendi`); bant boşsa veri ayrımı desteklemiyordur ve eşik yazılmaz.

## Panel bandı

- bant: sızma 1,05× … kazanan 2,11×
- kaynak: canlı panelin `kalibrasyon: bant … → öneri …` satırı (ham pencere dosyası bu makinede yok)

## Karar

- öneri: **1,49×** (bant 1,05× (sızma) … 2,11× (kazanan) → geometrik orta)
- koddaki değer: 1,28×
- yazım: eşik 1,28× → 1,49×

Eşik koda yazıldı; `ui/device/identityProbe.js` → `PROBE_LIMITS.magnetAxisDominance`.

### Sınır

- Öneri TEK koşumdan gelir: bant ve oranlar ölçümdür, ama koşum sayısı 1'dir — tek koşumun
  "temsili" olduğu iddia edilmiyor. Tekrar koşumlar bandı daraltır/doğrular.
- Etiket (yer gerçeği) yok: bu eşik "hangi sütun doğru bileşen" sorusunu DEĞİL, "hangi sütun
  kendi ekseninde ötekilerden ne kadar ayrışıyor" sorusunu ölçer.

