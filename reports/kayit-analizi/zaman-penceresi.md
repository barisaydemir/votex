# Kayıt analizi — zaman penceresi değerlendirmesi (kare kare)

Ölçüm: 2026-11-25 · 10 kayıt

Kayıt satırları ZAMAN sırasıyla gelir; kayıt eşit satır sayılı pencerelere bölünür
(örnekleme hızı sabit varsayılır — gerçek zaman damgası okunmuyor). Her pencere
AYNI çerçeve/ızgara çözünürlüğüyle ayrı değerlendirilir; bir tespit kaç AYRI
pencerede yeniden ölçüldüyse o kadar tekrar sayılır.

Eşleştirme yeni kural değil: `sameSizeBand` (ölçü bandı) + merkez ≤ 1 hücre.
Hüküm: tekrar ≥ 2 pencere + onay → **çiz**; biri → **aday**; hiçbiri → **ele**.

| pencere | örtüşme | tespit | çiz | aday | kapsam (kayıt) | pencere başına tespit |
| --- | --- | --- | --- | --- | --- | --- |
| 2 | 0 | 18 | 0 | 18 | 0/10 | 2.9 |
| 4 | 0 | 18 | 0 | 18 | 0/10 | 2.1 |
| 8 | 0 | 18 | 0 | 18 | 0/10 | 1.14 |
| 4 | 0.5 | 18 | 0 | 18 | 0/10 | 2.65 |
| 8 | 0.5 | 18 | 0 | 18 | 0/10 | 1.81 |
| 16 | 0.5 | 18 | 0 | 18 | 0/10 | 1.03 |

**Seçim yok** — hiçbir bölme zaman tekrarı üretmedi.

## Kayıt bazında — seçim yok

| kayıt | tespit | mevcut kural çiz | zaman kuralı çiz | zaman aday | ort. tekrar |
| --- | --- | --- | --- | --- | --- |

SINIR: pencere sınırı sayı iledir; tespitler nesne kanıtı değildir.

**Teşhis — ölçü şartı kaldırıldı (merkez ≤ 2 hücre, 8 pencere / 0.5):** 0 tespit ≥2 pencerede tekrarlandı.
