# GLOBAL 3D · 14 baytlık çerçeve — ÖLÇÜM (0.4.463)

Soru: "cihaz bağlanıyor ama farklı gönderiyor sanırım". Ölçüm ÜRETİM çözücüsüyle
yapıldı (`ui/device/g3dFrames.createG3dAssembler` → `btStream.collectLegacyRows`);
ikinci bir çözücü yazılmadı.

## Kayıtlar

| kayıt | boyut | çerçeve | yeniden hizalama | atık |
|---|---|---|---|---|
| `cihaz-ble-20261102-153815-638.bin` (VotexArtemis) | 7 086 B | **504** | 5 | 30 B |
| `cihaz-ble-20261102-142808-809.bin` (Votex) | 2 810 B | 200 | 2 | 10 B |
| `cihaz-ble-20261102-083621-848.bin` (VotexArtemis) | 5 382 B | 383 | 3 | 20 B |
| `cihaz-ble-20261030-082516-393.bin` (Votex, 397 KB) | 407 075 B | **0** | — | — |

Son satır ayrı: o kayıtta 14 baytlık çerçeve YOK (başka cihaz/biçim) — eski
vakalardan, bu ölçümün konusu değil.

## Çerçeve sınırı ve alanlar (en yeni kayıt)

- Sayaç (bayt 0–3, u32 LE): **503/503 adımda tam +1** — çerçeve sınırı sabit.
- Zaman (bayt 4–7, u32 LE): **503/503 adımda +3600**, tek değer.
- Veri: 6 bayt (8–13). `K1`=u16@8, `A1`=u8@10, `K2`=u16@11, `A2`=u8@13.
- Bildirim boyu 14 bayt (meta: 510 parça / 7 086 bayt ≈ 13,9 B).

Örnek (ilk 4 çerçeve, ham bayt):

```
b5 46 00 00 60 5f e2 03 | 13 01 38 12 01 37   → K1 275 · K2 274 · A1 56 · A2 55
b6 46 00 00 70 6d e2 03 | 13 01 37 12 01 37   → K1 275 · K2 274 · A1 55 · A2 55
```

## Kanal ölçüleri (504 çerçeve)

| kanal | min | max | ortalama | adım başına \|fark\| |
|---|---|---|---|---|
| K1 (u16) | 247 | 289 | 268,8 | 2,45 |
| K2 (u16) | 244 | 286 | 265,6 | 2,42 |
| A1 (u8) | 48 | 63 | 54,8 | 0,61 |
| A2 (u8) | 47 | 60 | 53,5 | 0,43 |

Korelasyon: **corr(K1,K2)=0,935** · **corr(A1,A2)=0,932** · corr(K1,A1)=0,096 ·
corr(K1,A2)=0,169. İki diğer kayıtta aynı tablo (K1 ort. 268,8 / 270,9 ·
corr(K1,K2) 0,947 / 0,956).

## Ne ÖLÇÜLDÜ, ne ÖLÇÜLMEDİ

- **Ölçüldü**: çerçeve 14 bayt, sayaç +1, zaman +3600, dört kanalın aralıkları.
  Yani "cihaz farklı gönderiyor" iddiası **çerçeveleme için geçerli değil** —
  hiza ve alan düzeni tutuyor.
- **Ölçüldü**: değerler dar aralıkta ve iki çift neredeyse aynı (K1≈K2, A1≈A2,
  fark ~1–4 sayım). Bu bir TARAMA sinyali değil; kanallar ~256 ve ~55
  merkezinde duruyor.
- **Ölçülmedi**: hangi kanalın hangi fiziksel büyüklük olduğu. Etiket (uyaran)
  ölçümü olmadan kanal ADI yazılmaz; eşlemeyi operatör CANLI 3D → KANAL
  katlamasından yapar.
- **Konum YOK**: 14 baytta konum çifti taşınmıyor. `K1/K2` konum diye
  eşlenirse 1189 nokta 0,27 m'lik bir lekeye çöker ve 3B'de harita görünmez —
  bu bir yazılım hatası değil, verinin kendisidir. Harita gerekiyorsa adım/geçiş
  ızgarası (`legacyScanPasses.deriveScanMatrix`) ile bağlanmalı.

## Panodaki ham satır (0.4.463)

İkili bildirimde artık mojibake yerine HEX yazılıyor
(`ui/device/rawFrame.js` → `hexPreview`):

```
ham hex b5 46 00 00 60 5f e2 03 13 01 38 12 01 37 · 14 bayt · ikili çerçeve (ASCII değil) — metin olarak okunmaz, ikili çerçeve çözücüsü okur
```
