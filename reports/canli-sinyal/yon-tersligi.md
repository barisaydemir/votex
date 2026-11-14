# Sensör yönü — obje tarafının tersinde mi?

Tarih: 10 Kasım 2026 · Durum: ölçüldü (üretim fonksiyonlarıyla; etiket/ground truth yok)

Operatör: "sensör yönü bulunan obje tarafının tersinde duruyor".
Aşağıdaki iki tablo, ekranda görünen oku üreten kodun kendisinden çıkar.

## A — İğne ne gösteriyor?

`headingIndicator` (tek karar yeri) düz tutulan sondaya fiziksel olarak tam
örneklerle koştu: sensor aşağı, +y operatörün baktığı yön. "Obje yönü" =
cihaz +y (haritada 90°) — yani operatör objeye bakarken.

| operatörün baktığı yön | iğne (harita dili) | obje yönüne göre fark |
|---|---|---|
| 0° | 90° | 0° |
| 45° | 135° | +45° |
| 90° | 180° | +90° |
| 135° | 225° | +135° |
| 180° | 270° | -180° |
| 225° | 315° | -135° |
| 270° | 0° | -90° |
| 315° | 45° | -45° |

Ölçülen: iğne, manyetik alanın cihaz çerçevesindeki yönünü gösterir — yani **kuzeyi**. Fark operatörün yönüyle döner; yalnız 180° bakan operatörde tam 180° (obje tam ters tarafta). Bu, işaret hatası değil, iğnenin anlamıdır (etiket: "manyetik kuzey · cihaz çerçevesi").

## B — Aynı derece hangi yüzeyde hangi tarafa düşüyor?

Ekran açısı: 0° = sağ · +90° = YUKARI. Harita ve cetvelin ortak dili
0° = sağ · 90° = AŞAĞI (ekran −90) — AGENTS'taki tek açı kuralı.

| derece | 2B harita | cetvel | kutup | radar |
|---|---|---|---|---|
| 0° | 0° | 0° | 0° | 0° |
| 90° | -90° | -90° | -90° | -90° |
| 180° | -180° | -180° | -180° | -180° |
| 270° | 90° | 90° | 90° | 90° |

Ölçülen: kutup görünümü haritayla AYNI tarafta (tek açı dili: 0° sağ · 90° aşağı); radar diski de haritayla aynı dilde.

## C — Sondanın kendi ekseni

`PROBE_DOWN_AXIS` = [0, -1, 0] · düz duruşta ölçülen sahne yönü = [0, -1, 0] → sonda ucu AŞAĞI bakar.

Yani yatay düzlemde "sensörün baktığı yön" diye ÖLÇÜLEN bir sayı yok;
okun gösterdiği şey manyetik alanın (kuzeyin) cihaz çerçevesindeki yönüdür.

## Hüküm

- İğne obje yönünü değil kuzeyi gösterir; obje güneydeyken tam ters tarafta
  görünür. Bu bir işaret hatası değil, gösterilen büyüklüğün tanımı.
- Kutup görünümü harita ve cetvelle AYNI açı dilinde (0° sağ · 90° aşağı); düşey ayna 0.4.533'te kaldırıldı.
- Radar diski de haritayla aynı dilde.
- Gerçek kayıtlarda iğne kanıt kapısından geçmiyor (manyetik DC/SD 0,03–0,14 < 3;
  `reports/yon-gostergesi`), yani sahada görülen ok radar/kutup katmanıdır.

## Sınırlar

- Etiket (ground truth) yok: "obje şu yöndeydi" bilgisi bu ölçümde kullanılmadı.
- Sentetik örnekler geometrik olarak tamdır (düz duruş, bilinen yön); gerçek
  cihazın eksen tanımı ayrı bir ölçüm konusudur (`reports/cihaz-z-verisi`).
- Bu rapor eşik/aralık DEĞİŞTİRMEZ; yalnız hangi sayının nereye çizildiğini yazar.

