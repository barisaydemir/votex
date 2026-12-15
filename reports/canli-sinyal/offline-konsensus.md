# Canlı sinyal — iki dedektör uzlaşması çevrimdışı doğrulaması (Fikir 12)

<!-- AUTO:s0 -->
- Amaç: iki dedektörün (`image` + `CSV`) konsensüsünü canlı CPU bütçesinden AYIRMAK.
- Toplam çift: **19.894 / 20.000**
- Durum: **3** · tümü geçti mi: **evet**
- CPU: **17.49 ms / 50 ms** · bütçe aşıldı mı: **hayır**
- TP / FP / FN: **146 / 0 / 0** · precision **100%** · recall **100%** · F1 **100%**
<!-- /AUTO:s0 -->

## Durumlar

<!-- AUTO:s1 -->
| durum | çift | TP | FP | FN | precision | recall | F1 | geçti |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| bilinen-2 | 4 | 2 | 0 | 0 | 100% | 100% | 100% | ✅ |
| bilinen-3 | 9 | 3 | 0 | 0 | 100% | 100% | 100% | ✅ |
| sinir-141 | 19.881 | 141 | 0 | 0 | 100% | 100% | 100% | ✅ |
<!-- /AUTO:s1 -->

## Tasarım — CPU bütçesi çelişkisi

<!-- AUTO:s2 -->
- Canlı `hybridEngine` üretimde `crossValidate`yi kendi turunda koşar;
  `offlineConsensus` yalnız çevrimdışı koşum/probe tarafından çağrılır
  (kaynak testi `offlineConsensusWiring.test.js` bunu kilitler).
- Toplam `image × CSV` çifti `OFFLINE_CONSENSUS_MAX_PAIRS`i aşarsa
  doğrulama ÇALIŞMAZ; CPU süresi `OFFLINE_CONSENSUS_BUDGET_MS`i aşarsa
  sonuç yine yazılır ama `overBudget` işaretlenir — canlı yol etkilenmez.
<!-- /AUTO:s2 -->

## Sınırlar (hüküm değil)

<!-- AUTO:s3 -->
- **Gerçek dedektör çıktısı değil**: beklenen çiftler elle kurulmuş bilinen
  çiftlerdir; bu koşum "iki dedektörün saha doğruluğu" hükmü vermez.
- CPU süresi **Node**'da ölçüldü; tarayıcı/worker, gerçek cihaz ya da canlı
  tur zamanlaması değildir. Sentetik girdi olduğu için çift sayısı gerçek
  sahne yoğunluğunu temsil etmez.
- Canlı analiz davranışı DEĞİŞMEDİ: bu modül `hybridEngine`e bağlanmadı;
  yalnız çevrimdışı doğrulama tasarımıdır.
<!-- /AUTO:s3 -->
