# Konum kanalı yokken canlı harita: ADIM IZGARASI (0.4.464)

Sorun: 14 baytlık çerçevede konum yok, 12 alanlı metin akışında `#2/#3` çifti konum
değil (sabit büyüklüklü vektör). Konum kapısı reddedince canlı harita noktaları
yine üretiliyordu ama çiftin salınımına göre: 1 189 nokta ~0,3 m'lik bir lekeye
çöküyor, 3B'de hiçbir şey görünmüyordu.

Çözüm (`ui/live/stepGrid.js`, saf + testli): konum çifti KONUM DEĞİLSE ölçümler
x/y'ye değil **tarama sırasına** yerleştirilir (serpantin hücre ızgarası).

- **Adım sütunu** = ardışık satırlarda tam +1 ilerleyen, tekil oranı yüksek sütun
  (`findStepColumn`; eşikler `STEP_COLUMN_MIN_RATIO` %90, `STEP_COLUMN_MIN_SAMPLES` 8).
- **Hücre numarası** TEK kaynaktan: `legacyGridTemplate.displayStepIndexForCell`
  (1 sol sütunun ALT ucunda, sütunlar serpantin) — ikinci numaralandırma yok.
- **Sinyal sütunu** ad tahminiyle değil ölçümle: adım sütunu dışında SD'si en
  büyük sütun; **tek yönlü (saat/sayaç) sütun atılır** (`pickSignalIndex`).
  Saat sütunu SD'si en büyük olduğu için aksi hâlde seçilirdi.
- Metin dürüst: "adım ızgarası — hücreler tarama SIRASIDIR, konum değil
  (1 hücre = 1 birim, ölçüm değil)". Metre iddiası yok, eşik değişmedi.

## ÖLÇÜM — gerçek kayıt (`cihaz-ble-20261102-153815-638.bin`, üretim çözücüsü)

```
çerçeve 504 · adım sütunu: adim · sinyal sütunu: K2 (SD kuralı)
ızgara 22×23 · nokta 504 · tekil hücre 504 · atlanan 0
yayılım: x 0,5 → 21,5 · y 0,5 → 22,5 · sinyal 244 → 286
```

Yani her çerçeve kendi hücresine düşüyor (504/504 tekil); önceki davranışta aynı
çerçeveler salınımdan dolayı üst üste biniyordu.

## Sınırlar (iddia edilmez)

- Hücre aralığı **ölçüm değil** (1 birim); sahadaki metre karşılığı bilinmiyor.
- Satır/sütun sayısı ölçülmediyse karekökten türetilir (`cols` verilirse o kullanılır).
- Izgara bir "harita" görüntüsü verir, konum doğruluğu vermez; tespit/derinlik
  yorumu bu geometriye dayandırılamaz.

## Ölçüm testleri

`ui/live/__tests__/stepGrid.test.js` (15): sayaç bulma (tam +1 · sabit · gürültülü
· az örnek · ikinci sütun), serpantin yerleşim (1 alt-sol, 3 komşu üst), tekil
hücre, kapasite dışı adım, notun metre iddia etmemesi, saat sütununun atılması,
sinyal yoksa `null`, karekök türetmesi, CANLI hat bağlantısı (kapı reddinde
`stepGridPoints`, ölçüm çifti yolu yalnız yedek). Tam paket 3 540 test geçti.
