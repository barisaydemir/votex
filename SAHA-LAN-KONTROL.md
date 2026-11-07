# SAHA LAN KONTROL — tabletle 2 dakika

Bilgisayar ve tablet **aynı Wi-Fi**'de olmalı. **İnternet gerekmez.**
Koşul: kurulu uygulama **0.4.498** veya üstü (`npm run lan` bu sürümle geldi).

---

## 0 · Bilgisayar (≈30 sn)

1. **Votex'i açın.** Gömülü tablet sayfası (`1421`) ve köprü (`1422`) açılışta kendiliğinden kurulur.
2. Depo klasöründe:

   ```
   npm run lan
   ```

   Beklenen — dört yeşil satır ve **kod 0**:

   ```
   ✅ LAN IP: <PC-IP>
   📱 Tabletin adres çubuğuna: http://<PC-IP>:1421/
   ✅ Sayfa servisi 1421 dinliyor
   ✅ Köprü 1422 dinliyor
   ✅ Güvenlik duvarı kuralı var
   ✅ HAZIR — tablet aynı ağda adresi açabilir.
   ```

3. Ekrandaki adresi **tablete yazmak için not alın.** (Komut her koşumda o anki IP'yi basar.)

> `✗` satırı varsa aşağıdaki **"Bağlanmıyorsa ilk üç şey"** bölümüne bakın.

---

## 1 · Tablet (≈30 sn)

1. Wi-Fi: bilgisayarla **aynı ağ** (misafir ağı / "guest" SSID olmaz).
2. Tarayıcıya adresi yazın: `http://<PC-IP>:1421/`
3. VOTEX arayüzü açılır — bu bir **tarayıcı görünümüdür**: BLE, cihaz bağlama, kayıt ve DTA yolları "masaüstü uygulaması gerekir" der. **Bu normaldir**, arıza değil.
4. **CANLI 3D** panelinde köprü notu:
   - **boş** → yayın taze (istenen durum),
   - **"tablet yayını yok — köprü kapalı ya da masaüstü uygulaması kapalı (port 1422 …)"** → köprüye ulaşmıyor,
   - **yaş yazan uyarı** → yayın bayat (6 sn sessizlik bayat sayılır).

---

## 2 · Canlı veri (≈30 sn)

- Masaüstünde cihaz bağlı ve ölçüm akıyorsa tablet **aynı noktaları** görür (masaüstü 1 sn'de bir yayınlar, harita 300 ms'de çizer).
- **6 sn** sessizlikte nokta gösterilmez — "harita boşaldı" diye arıza saymayın; önce masaüstünde ölçüm sürüyor mu bakın.
- Tablet **ham BLE taşımaz**: çözücü, alan eşlemesi ve konum kapısı masaüstünde kalır. Yani "tablette cihaz yok" normaldir; veri masaüstünden gelir.

---

## Bağlanmıyorsa ilk üç şey

| # | Belirti | İlk bakılacak |
|---|---|---|
| 1 | Sayfa hiç açılmıyor | **IP değişmiş olabilir** (DHCP). `npm run lan` komutunu tekrar koşun, ekrandaki yeni adresi kullanın. |
| 2 | IP doğru, sayfa açılmıyor | **Ağ ayrımı**: misafir/izole Wi-Fi, VPN, ikinci adaptör. `npm run lan` hangi arayüzü seçtiğini yazar (`Wi-Fi` / `Ethernet`) — tablet o ağda mı? |
| 3 | Sayfa açılıyor, "köprü yok" diyor | **Duvar veya köprü**: `npm run lan` "Gelen (inbound) kuralı YOK" diyorsa yönetici kabuğunda `npm run lan -- --fix-firewall` (yönetici onayı ister). Kural **Domain, Private, Public** üç profilde de gerekir; saha ağı çoğu zaman Public'tir. |

Ek: tablette "Kaydı başlat" gibi bir düğme **"köprü yok"** derse aynı 1422 sorunudur; komut köprü kuyruğuna bırakılır, masaüstü tüketir.

---

## Bu makinede ölçülenler (kanıt defteri)

- Açıkken `npm run lan` → `✅ Sayfa 1421` · `✅ Köprü 1422` · `✅ Güvenlik duvarı kuralı var` · **HAZIR (kod 0)**; `--json` aynı hüküm (`firewall: present`, `code: 0`).
- Gelen kuralları: `Votex tablet` → `C:\Program Files\Votex\Votex.exe`, `Votex tablet (gelistirme)` → `D:\votex_Artemis\target\release\votex.exe`; ikisi de **TCP 1421,1422 · Domain/Private/Public · Allow**.
- Üretim paketi LAN'dan servis edildi: `http://192.168.1.4:1431/` → **200 · 215 658 B**, `assets/index-*.js` yüklendi.
- **Sınır:** tablet bu ağda yoktu → "tablet gerçekten bağlandı" **ölçülmedi**. Yukarıdaki adımlar o ölçümü sizin yapmanız için var; ilk sahada sonucu not edin.
