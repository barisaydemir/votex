# VPE bağlı çip + kilit lider çizgisi — kapatılan doğrulama açığı

Tarih: 2026-12-05T02:29:00Z · Sürüm: 0.4.796 (ürün kodu değişti, yayın bekliyor)

## Ana sonuç

Hesap motoru ayaktayken uygulamanın gerçek önyüzünün üst şeridi:

> **VPE bağlı · D-explain**

Çip `data-state="linked"`, metin taşması **0 px**; "kapalı" veya "HTTP hata" metni yok. Bu, `reports/vpe-http-durum/hud-vpe-bagli-1920.png` (1920×1400) ve kırpıntısı `kanit-ust-serit.png` ile kanıtlandı.

## Bu turda kapatılan gerçek hata: lider çizgisi hiç görünmüyordu

`ui/ui/stageHud.js` içinde görünürlük `svg.hidden = false` ile yönetiliyordu. **SVGElement'te `hidden` IDL özelliği yoktur**; bu atama yalnız expando yazar, HTML `hidden` özniteliğini kaldırmaz. CSS `[hidden] { display: none !important }` yüzünden çizgi her zaman gizliydi (ölçüm: `0×0`, `display:none`).

Onarım: `setAttribute("hidden","")` / `removeAttribute("hidden")`. Kısmi DOM (test ikamesi) için öznitelik API'si yoksa eski özelliğe düşen koruma eklendi. Regresyon testi: `ui/ui/__tests__/stageHudLockLeader.test.js` (2 test).

## Ölçüm (gerçek ikili + gerçek istemci)

```text
$ curl -sS -i http://127.0.0.1:18766/health
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Content-Length: 97

{"ok":true,"version":"0.1.0-D","policyId":"standard","legacyCompatible":true,"phase":"D-explain"}
```

```text
$ curl -sS http://127.0.0.1:18767/status     # prob_probe → prob_client::probe_status
{"online":true,"label":"VPE bağlı · D-explain","phase":"D-explain","addr":"127.0.0.1:18766","fallback":false,…}
```

Kurulu eski motor (`C:\Program Files\VotexArtemis\VotexProb.exe`) hâlâ sürümsüz `200 OK` yazıyor; istemci toleransı onu da **bağlı** okuyor. Ölçümden sonra kurulu motor geri başlatıldı (PID 12164) ve `/status` yeniden `online=true` doğrulandı.

## HUD görsel kanıtı — tek karede

`hud-vpe-bagli-1920.png` (tam sayfa, 1920×1400) ve kırpıntılar:

| Kırpıntı | Neyi kanıtlıyor |
| --- | --- |
| `kanit-ust-serit.png` | `VPE bağlı · D-explain` çipi; sağında VPE AÇ; "kapalı"/"HTTP hata" yok |
| `kanit-rozet.png` | Camgöbeği rozet + ok + kesikli lider: `kilitli · hedef önde sağda · üstünde · 12,7 m` |
| `kanit-hedef.png` | Liderin ulaştığı camgöbeği hedef gövdesi ve hedef noktası |
| `kanit-kanallar.png` | 12 kanal, 2 sütun; #10 `-0001` sıfır dolgusu tam; etiketler (Ham/Genel, Eğim X/Y, Manyetik Bx/By/Bz, Yön X/Y/Z, Sıcaklık, Ham T2) kırpılmıyor |
| `kanit-alt-kunye.png` | `Radar derinliği` · `Kamera mesafesi` · `Kamera açısı` · `Hedef` · `Değerli olasılığı`; `düşük · #4 metal · hale/çekirdek %200` |

Ölçülen değerler:

- Çip: `linked`, metin `VPE bağlı · D-explain`, kutu `158×22`, taşma `0 px`.
- Rozet: `230×32`, metin `kilitli · hedef önde sağda · üstünde · 12,7 m`.
- Lider: `hidden` özniteliği yok, SVG `1097×1181`, çizgi `(856,71) → (548,590)`, hedef ekran noktası `(549,591)`.
- 12 kanal: 12 hücre, `#10 = -0001`, değer taşması `0 px`, ipucu taşması `0 px`.
- Mod düğmesi: `📡 3D Prob & Radar` (hiçbir yerde "3B" yok).

Not: çip/faz/online ölçümdür; kilit hedefi ve kanal değerleri yerleşim kanıtı için enjekte edilen örneklerdir.

## Değişen dosyalar

- `ui/ui/stageHud.js` — lider görünürlüğü öznitelik API'siyle (kök neden onarımı).
- `ui/ui/__tests__/stageHudLockLeader.test.js` — yeni regresyon testi (2).
- `src-tauri/src/lib.rs` — `prob_engine_status_json()` (gerçek istemci durumu).
- `src-tauri/src/bin/prob_probe.rs` — yeni teşhis ucu `127.0.0.1:18767/status` (uygulama çalıştırmaz).
- `scripts/vpeHudProof.mjs`, `scripts/vpeHudProofPage.js` — gerçek önyüz kanıt koşumu + ölçüm.
- `scripts/stageTargetLockProbe.mjs` — isteğe bağlı `opts.height` (geniş viewport kanıtı).
- `reports/vpe-http-durum/*` — JSON/MD + ekran görüntüsü ve 5 kırpıntı.

## Doğrulama

| Kontrol | Sonuç |
| --- | --- |
| `cargo test --manifest-path votex-prob/Cargo.toml` | 21 geçti |
| `cargo test --manifest-path src-tauri/Cargo.toml prob_client` | 4 geçti (canlı probe dahil) |
| `npm run test:js` | **5930 geçti**, 71 atlandı |
| `npm run build` | ✓ 7,36 s |
| `git diff --check` | temiz |
| `node scripts/vpeHudProof.mjs` | 15/15 kontrol ✓ |

## Sınırlar

- Görüntü, uygulamanın gerçek önyüzünde köprü enjekte edilerek alındı; Tauri'nin yerel penceresi bu oturumda yakalanamadı (paylaşılan tarayıcı sekmesi "çizilmedi" hatası verdi). Çip metni gerçek istemci yanıtından gelir, tahmin değildir.
- Program Files kurulumu, ship veya yayın yapılmadı. Kurulu eski ikili hâlâ `200 OK` yazıyor; yeni `HTTP/1.1` satırı depodaki derlemede ölçüldü.
- `prob_probe` yalnız kanıt üretimi için çalıştırılır; ürün akışına dahil değildir.
