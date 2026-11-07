/**
 * posthogSdk.js — `posthog-js` paketinin TEK giriş noktası.
 *
 * NEDEN AYRI DOSYA: statik `import ... from "posthog-js"` ifadesi SDK
 * bağımlılığını tek yerde ve açıkça gösterir; bu modülün KENDİSİ ise yalnız
 * rıza verilmişken yüklenir (`analytics.js` → `import("./posthogSdk.js")`).
 * Böylece onay yokken ağa çıkılmaz ve SDK paketi indirilmez — kural
 * `analytics.js` başlığındaki rıza kapısıyla aynıdır.
 *
 * Başka bir dosya doğrudan `posthog-js`e import etmesin: yükleme yolu,
 * sürüm ve varsayılan dışa aktarım burada tek kaynaktır.
 */

import posthog from "posthog-js";

export default posthog;
