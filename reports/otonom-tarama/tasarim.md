# Otonom tarama — döngü tasarımı ve ölçülen sınırlar

> Durum: **karar katmanı yazıldı, panele bağlandı ve test edildi**
> (`ui/live/autoSurveyPlan.js` + CANLI 3D). Saha doğrulaması YAPILMADI; üretim
> eşiği, hassasiyet ve mevcut analiz davranışı DEĞİŞMEDİ.

## 1. İstenen döngü

Operatörün tarifi tek bir zincir: veri gelir → işlenir → ekrana çizilir →
buluntular sınıflanır → operatör bir bulguyu işaretler → hedef daha ayrıntılı
taranır → operatör "hedef önünde / arkanda / sağında / solunda / üzerindesin"
dilinde yönlendirilir. Bu, yeni bir tespit motoru değil; **var olan ölçümlerin
üzerine karar veren bir koordinasyon katmanı**.

## 2. Bugün hangi parça nerede

| Aşama | Modül | Ne yapıyor |
|---|---|---|
| Veri gelişi | `ui/device/btStream.js`, `ui/live/liveFeed.js` | 14 baytlık çerçeve → satır; canlı akış turu |
| İşleme + çizim | `ui/live/stepGrid.js` · `liveGridPlan.js` · `liveSurface.js` | |B| sinyali, sabit hücre boyu, yüzey |
| Analiz | `ui/live/liveAnalysis.js` | HİBRİT motoru + defter; tespit listesi |
| Sınıflandırma | `ui/hybrid/objectSummary.js` (`objectRow`) | tür, etiket, ayak izi, derinlik, şekil, metal sınıfı |
| Hedef penceresi | `ui/live/targetFocus.js` (`focusWindowFor`) | ölçülen ayak izi + hücre payı; liste süzgeci |
| Menzil/kerteriz | `ui/hybrid/targetRange.js` (`targetRange`) | tek `hypot`/`atan2`; metre yalnız birim kanıtlıysa |
| Dönüş | `ui/live/targetGuidance.js` (`turnInstruction`) | bant tablosu, sağ/sol, "hedef arkanda" |
| Geçiş beyanı | `ui/live/scanPlan.js` | operatör geçişi; yön BEYAN, ölçüm değil |
| Saha modu şeridi | `ui/live/fieldBearing.js` | seçili tespitin kerteriz oku |

Eksik olan tek şey bu parçaları **tek bir oturum durumunda** birleştiren karar
katmanıydı: hangi bulgu işaretli, hedef için kaç geçiş gerekir, sıradaki geçiş
hangisi, operatöre hangi cümle yazılır.

## 3. Yeni katman: `ui/live/autoSurveyPlan.js`

Saf (DOM/BLE yok), tüm ölçümleri mevcut modüllerden okur:

**Panel bağlantısı** (CANLI 3D): tek seçili bulgu `refreshFocusWindow`ta hedef
olur; hedef odak satırı `#live-focus-note`a `refinePlan` notu eklenir ve
yönlendirme satırı `#live-target-guidance` `navigationStep` metnini yazar (seçim
analiz turunda sıfırlansa da işaret operatör temizleyene kadar kalır — hedefe
yürüyüş 2,5 s'lik turdan uzun sürer). `clearLiveFocus` işareti bırakır.

```js
classifyFindings(detections)          // tür → sayı/pay + "2 METAL · 1 BOŞLUK"
markTarget(state, { detection, frame, gridRes })
                                      // hedef = ölçülen konum + ayak izi + pencere
refinePlan(target, { passIndex })     // geçiş sayısı = ⌈uzun kenar / hücre boyu⌉
advancePass(state)                    // sıradaki geçiş (sonda durur)
navigationStep({ target, probe, facing, unit, scale })
                                      // "hedef önünde · 3,1 m — ilerle"
                                      // "hedef arkanda, arka sağında"
                                      // "hedef üzerindesin — ayrıntılı tarama…"
autoSurveyText({ findings, target, plan, navigation })
```

Dürüstlük kapıları (hepsi testli):

1. **Hedef ancak ölçülen konum + ölçülmüş ayak iziyle kurulur.** `scanX/scanY`
   yoksa "konum kanalı yok" denir; operatör olmayan bir noktaya yürütülmez.
2. **Geçiş sayısı uydurulmaz**: hedefin uzun kenarı / ölçülen hücre boyu.
   Yalnız gösterim için 2–8 aralığına kırpılır (`REFINE_MAX_PASSES`).
3. **Geçiş yönü operatör beyanıdır** (`scanPlan` ile aynı dil): cihaz yaw
   ölçmediği için kuzey/ileri iddiası yoktur.
4. **"Hedef üzerindesin"** yalnız metre kanıtlı menzilde ve menzil, ölçülen kısa
   kenarın yarısından küçükse söylenir. Birim kanıtsızsa yakınlık iddiası yok.
5. **Dönüş cümlesi** ölçülmüş baş yoksa yazılmaz; menzil/kerteriz metni
   `targetRange`ten geldiği gibi kullanılır (ikinci biçimlendirme yok).

## 4. Doygunluk: ölçüldü, üretime alınmadı

`scripts/liveSaturationProbe.mjs` (opt-in `VOTEX_SATURATION_AUDIT=1`) üretim
zincirini gerçek kayıtlarda koşar ve `reports/canli-sinyal/doygunluk.md` yazar.
Ölçülen sinyaller: tur başına **yeni hücre keşfi**, tekrar oranı, |B| standart
sapması ve **σ/max|B|**; aday kural son 3 analiz turunun ortalamasına bakar.

**10 kayıt · 60 s · üretim analiz aralığı (2 500 ms) sonucu**: keşif medyanı
%20–22, kuyruk keşfi %5–7 (yani hücre keşfi her kayıtta dibe iniyor) — ama
σ/max|B| medyanı **0,157–0,287**, yani 20 kayıtta varsayılan 0,15 sınırının
ÜSTÜNDE. Aday kural 0,15 ile **3/10**, 0,20 ile **8/10** kayıtta tetikleniyor;
keşif eşiği %5–%20 arasında sonucu değiştirmiyor. Tetiklenen üç kayıtta
başlangıç analizin %52–%59'unda (tur 111–131). **Sonuç: kararı veren sinyal
σ/max|B| ve bu eşik bu veriyle doğrulanmadı.** Etiketli kayıt (operatörün
"burada tarama doydu" dediği anlar) gelmeden üretime alınmamalı.

Doygunluk bir "tepe" değildir: öncesindeki veri geçerlidir. Ölçüm, **kaydı veya
cihaz bağlantısını durdurma gerekçesi üretmez** — ham bayt anında diske yazılır
(`src-tauri/src/session_record.rs`), bağlantıyı kesmek tek veri kaynağını
bitirir. Doğru tepki: uyarı + zaman işareti + operatörün taramayı bitirmesi.

## 5. Sahada doğrulanması gerekenler

| Soru | Neden ölçüm gerekiyor |
|---|---|
| σ/max|B| eşiği kaç? | 10 kayıtta 0,157–0,287; 0,15 varsayımı veriyle çelişiyor |
| "Üzerindesin" yarıçapı kısa kenar/2 doğru mu? | Konum hatası ölçülmedi; kalibrasyonlu sahada sınanmalı |
| Geçiş sayısı = uzun kenar / hücre boyu yeterli mi? | Hücre = tarama sırası; metre iddiası yok |
| Hangi bulgu sınıfı öncelikli? | Sınıf etiketi tür hükmü değil; operatör işareti gerekli |

## 6. Sıradaki adımlar

1. ~~Paneli bağla~~ — yapıldı (0.4.682). "Sonraki geçiş" düğmesi (`advancePass`)
   henüz eklenmedi: plan satırı geçiş listesini yazıyor, ilerletme operatörde.
2. İşaretli bulguyu oturum kaydına yaz (kalıcılık; şu an yalnız bellekte).
3. Doygunluk uyarısını yalnız **etiketli kayıtla** doğrulandıktan sonra,
   kaydı/bağlantıyı kesmeden "alan doydu — taramayı bitir" olarak ekle.
