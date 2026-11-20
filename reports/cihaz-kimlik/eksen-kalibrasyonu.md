# Eksen baskınlık eşiği — ölçümle kalibrasyon

Tarih: 2026-11-18 16:09:44
Kaynak: `C:/Users/cpbar/AppData/Roaming/Votex/identity/kimlik-pencereleri-20261118-160731-243.json`

## Ne ölçülüyor

Kimlik testinin manyetik üçlüsü "bu sütun KENDİ ekseninde ötekilere göre ne kadar baskın"
sorusuna dayanır. İki sayı ölçülür: **kendi** (kazanan sütun / öteki eksenlerin en büyüğü) ve
**sızma** (aynı eksende ikinci sıradaki sütunun aynı oranı). Eşik ikisinin ARASINA düşmelidir
(`sızma < eşik ≤ kendi`); bant boşsa veri ayrımı desteklemiyordur ve eşik yazılmaz.

## Ölçülen eksenler

- bant: sızma —× … kazanan —×
- ölçülen pencere: 0 eksen

## Karar

- **eşik önerilmedi**: ölçülen eksen yok — eşik önerisi için en az bir eksen penceresi gerekir
- koddaki değer: 1,49×


Kodda değişiklik yok — gerekçe bir üstteki satırda.

### Sınır

- Öneri TEK koşumdan gelir: bant ve oranlar ölçümdür, ama koşum sayısı 1'dir — tek koşumun
  "temsili" olduğu iddia edilmiyor. Tekrar koşumlar bandı daraltır/doğrular.
- Etiket (yer gerçeği) yok: bu eşik "hangi sütun doğru bileşen" sorusunu DEĞİL, "hangi sütun
  kendi ekseninde ötekilerden ne kadar ayrışıyor" sorusunu ölçer.

