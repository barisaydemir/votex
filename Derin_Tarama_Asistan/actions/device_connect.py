"""VOTEX cihaz bağlantısı yönlendirmesi (saha dili, adım adım).

Amaç: operatör bağlantı kurarken DTA'nın sesli olarak ne yapacağını söylemesi.
Metinler VOTEX'in kendi durum satırlarıyla çelişmeyecek şekilde ölçüm dilini
korur: "bağlandı" ancak VOTEX bağlı derse söylenir; DTA bağlantıyı kendi
ölçmez, operatöre VOTEX'te gördüğünü sorar.
"""

from __future__ import annotations

STEPS = {
    "1": (
        "VOTEX'i aç ve CANLI 3D sekmesine geç. DTA VOTEX ekranını izler; "
        "Proton ELIC ekranı artık kullanılmıyor."
    ),
    "2": (
        "Sondayı aç. Pil/şarj uyarısı varsa önce onu gider; cihaz açılmadan "
        "bağlantı adımına geçme."
    ),
    "3": (
        "Windows'ta Bluetooth'u aç: Ayarlar > Bluetooth ve cihazlar > Cihaz ekle. "
        "Sondayı listede görüyorsan eşleştir; görmüyorsan VOTEX içindeki bağlantı "
        "düğmesini kullan (VOTEX kendi taramasını yapar)."
    ),
    "4": (
        "VOTEX'te cihazı seç ve bağlan. Bağlı olup olmadığını VOTEX'in durum "
        "satırından oku; DTA bağlantıyı kendi ölçmez, o yüzden 'bağlandı' derken "
        "VOTEX'te yeşil/bağlı yazmasını bekle."
    ),
    "5": (
        "Kanal eşlemesini kontrol et: KONUM X ve Y, |B| (tek kanal b_mag ise tek "
        "sütun), YÖN, SABİT. Yanlış eşleme varsa CANLI 3D > KANAL'dan düzelt; "
        "eşlenmemiş kanala rol uydurma."
    ),
    "6": (
        "Sondayı düz tut ve 3 saniye bekle: duruş ve yön otursun. Konum için "
        "iki eksende de hareket gerekir; yerinde sayarsan konum kapısı reddeder "
        "ve yön tarifi yapılamaz."
    ),
    "7": (
        "Taramaya başla: adımlarla yürü, her adımda kısa bekle. Eş zamanlı analiz "
        "1 / 2,5 / 5 saniyede bir tazelenir; elle tazelemek için 🔎 Analiz et."
    ),
    "8": (
        "Sonuçları DTA'ya ver: CANLI 3D > Analiz kartındaki 🧠 DTA'ya özet "
        "düğmesine bas. Sonra 'sağımda ne var', 'altında boşluk var mı', "
        "'raporu çıkar' diye sorabilirsin."
    ),
}

ISSUES = {
    "gorunmuyor": (
        "Sonda listede görünmüyorsa: sondayı kapat-aç, 30 saniye bekle, "
        "Windows Bluetooth'u kapat-aç, başka bir cihazın bağlı olmadığından emin ol."
    ),
    "baglanmiyor": (
        "Eşleşiyor ama bağlanmıyorsa: VOTEX'te eski bağlantıyı kaldır, sondayı "
        "kapat-aç, sonra yeniden bağlan. Israrla sürerse sondayı şarjda bırakıp dene."
    ),
    "konum_yok": (
        "Bağlı ama konum yoksa: bu bir arıza değil, konum kapısı reddi olabilir. "
        "İki eksende de birkaç adım yürü; yön için sondayı düz tut. Konum "
        "ölçülmezse DTA yön (sağında/solunda/arkanda) söylemez."
    ),
    "veri_akmiyor": (
        "Bağlı görünüp veri akmıyorsa: CANLI 3D > KANAL'da kanal değerleri "
        "değişiyor mu bak; sabitse sonda uykuya geçmiş olabilir, salla ve bekle."
    ),
}


def guide_device_connection(step: str = "", issue: str = "") -> str:
    """Bağlantı adımını/ sorununu saha dilinde anlatır."""
    key = str(issue or "").strip().lower().replace(" ", "_")
    if key and key in ISSUES:
        return ISSUES[key]
    text = str(step or "").strip()
    if text in STEPS:
        return f"Adım {text}: {STEPS[text]}"
    if text.lower() in {"bastan", "hepsi", "tum", "tüm"}:
        return "Bağlantı sırası: " + " ".join(f"({k}) {v}" for k, v in STEPS.items())
    return (
        "Bağlantı adımları: (1) VOTEX CANLI 3D, (2) sondayı aç, (3) Bluetooth eşleştir, "
        "(4) VOTEX'te bağlan, (5) kanal eşlemesini kontrol et, (6) düz tut ve yürü, "
        "(7) tara, (8) 🧠 DTA'ya özet. Hangi adımda takıldığını söyle; "
        "sorun olarak 'görünmüyor', 'bağlanmıyor', 'konum yok', 'veri akmıyor' diyebilirsin."
    )
