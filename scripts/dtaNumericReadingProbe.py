"""dtaNumericReadingProbe.py — DTA gerçek Gemini yanıtı sayısal okuma ölçümü.

Girdi: `reports/canli-sinyal/ornek-ozet.txt` (gerçek kayıttan, virgüllü özet)
       `reports/canli-sinyal/ornek-ozet.json` (beklenen taban/sapma/z/kademe)
Sistem talimatı: DTA'nın ÜRETİM `load_system_prompt("artemis_legacy3dmag")`i.
Çıktı: `reports/canli-sinyal/dta-sayisal-okuma.md`

Anahtar `Derin_Tarama_Asistan/config/api_keys.json` içinden okunur, YAZDIRILMAZ.
"""

from __future__ import annotations

import json
import re
import sys
import time
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DTA = ROOT / "Derin_Tarama_Asistan"
sys.path.insert(0, str(DTA))

SAMPLES = ROOT / "reports" / "canli-sinyal"
TEXT_PATH = SAMPLES / "ornek-ozet.txt"
VALUES_PATH = SAMPLES / "ornek-ozet.json"
REPORT = SAMPLES / "dta-sayisal-okuma.md"

# Ölçülen model: `gemini-2.5-flash` bu anahtarda 404 (emekli), `3.8/3.7-flash` 503.
MODEL = "gemini-3.6-flash"
ATTEMPTS = 3
RETRIES = 3

QUESTION = (
    "Yalnız özet metnindeki sayılarla cevap ver. Tek tek yaz: "
    "(a) manyetik taban (nT), (b) 1 numaralı tespitin tabana göre sapması (nT), "
    "(c) aynı tespitin z değeri, (d) aynı tespitin kademesi (kod ve sözcük). "
    "Ölçüm yoksa 'ölçülmedi' yaz. Sayıları özet metnindeki ondalık biçimiyle aktar."
)


def tr(value: float, digits: int) -> str:
    """Beklenen değerin virgüllü metni (231.1 → '231,1')."""
    return f"{value:.{digits}f}".replace(".", ",")


def load_key() -> str:
    data = json.loads((DTA / "config" / "api_keys.json").read_text(encoding="utf-8"))
    key = str(data.get("gemini_api_key") or "").strip()
    if not key:
        raise SystemExit("api_keys.json içinde gemini_api_key yok")
    return key


def expected_strings(values: dict) -> dict:
    anomaly = values["anomaly"]
    return {
        "taban": tr(values["median"], 1),
        # Sapma çoğu kayıtta tam sayı; işaretli yazılır (+114).
        "sapma": f"{anomaly:+.0f}" if float(anomaly).is_integer() else tr(anomaly, 1),
        "z": tr(values["zScore"], 2),
        "kademe_kod": str(values["tier"]),
        "kademe_sozcuk": str(values["tierWord"]),
    }


def grade(text: str, values: dict) -> list[dict]:
    want = expected_strings(values)
    low = text.lower()
    anomaly_plain = want["sapma"].lstrip("+")
    return [
        {"alan": "taban", "beklenen": want["taban"], "gecti": want["taban"] in text},
        {"alan": "sapma", "beklenen": want["sapma"], "gecti": want["sapma"] in text or anomaly_plain in text},
        {"alan": "z", "beklenen": want["z"], "gecti": want["z"] in text},
        {"alan": "kademe kodu", "beklenen": want["kademe_kod"], "gecti": want["kademe_kod"] in low},
        {"alan": "kademe sözcüğü", "beklenen": want["kademe_sozcuk"], "gecti": want["kademe_sozcuk"] in low},
    ]


def comma_violations(text: str) -> list[str]:
    """Yanıtta noktalı ondalık kaldı mı (ör. 231.1)? JSON/sürüm değil, sayı aranır."""
    return re.findall(r"\d+\.\d+", text)


# (işaretler, operatör cümlesi) — sıra önemli: 404 emekli, 503 yoğun, 429 kota.
ERROR_HINTS = (
    (("404", "NOT_FOUND", "NO LONGER AVAILABLE"),
     "model emekli/erişilemez (404) — `MODEL` sabitini güncelle (`{model}`)"),
    (("503", "UNAVAILABLE"), "model şu an yoğun (503) — birkaç dakika sonra tekrar koş"),
    (("429", "RESOURCE_EXHAUSTED"), "kota sınırı (429) — kota penceresini bekle"),
    (("401", "403", "API_KEY", "PERMISSION"),
     "anahtar/izin hatası — `config/api_keys.json` ve API erişimini kontrol et"),
    (("TIMEOUT", "DEADLINE"), "zaman aşımı — ağ/oturum yanıt vermedi"),
)


def explain_error(error: str) -> str:
    """Hata metnini operatör diline çevirir (emekli model · yoğunluk · kota · anahtar)."""
    if not error:
        return ""
    upper = error.upper()
    for markers, hint in ERROR_HINTS:
        if any(marker in upper for marker in markers):
            return hint.format(model=MODEL)
    return "ağ/oturum hatası"


def ask(client, system_prompt: str, contents: str) -> tuple[str, str]:
    """(yanıt, son hata) — 503/429'da geri çekilerek aynı model yeniden denenir."""
    error = ""
    for retry in range(RETRIES):
        try:
            response = client.models.generate_content(
                model=MODEL,
                contents=contents,
                config={"system_instruction": system_prompt, "temperature": 0.2},
            )
            return (getattr(response, "text", "") or "").strip(), ""
        except Exception as exc:
            error = f"{type(exc).__name__}: {exc}"
            time.sleep(2 + retry * 3)
    return "", error


def run() -> dict:
    if not TEXT_PATH.exists() or not VALUES_PATH.exists():
        raise SystemExit("Önce `VOTEX_BRIEF_SAMPLE=1 npx vitest run scripts/liveBriefSample.test.js` koş.")
    sample = json.loads(VALUES_PATH.read_text(encoding="utf-8"))
    brief_text = TEXT_PATH.read_text(encoding="utf-8")

    import main  # noqa: E402 — DTA üretim prompt'u
    from google import genai  # noqa: E402

    system_prompt = main.load_system_prompt("artemis_legacy3dmag")
    client = genai.Client(api_key=load_key())
    contents = f"[CANLI 3D SNAPSHOT]\n{brief_text}\n\nSORU: {QUESTION}"

    attempts = []
    for index in range(1, ATTEMPTS + 1):
        started = time.time()
        answer, error = ask(client, system_prompt, contents)
        attempts.append({
            "tur": index,
            "sure_s": round(time.time() - started, 1),
            "yanit": answer,
            "hata": error if not answer else "",
            "kontroller": grade(answer, sample["values"]) if answer else [],
            "noktali": comma_violations(answer),
        })
        print(f"tur {index}: {attempts[-1]['sure_s']}s · {len(answer)} karakter · hata={error[:80]}")
        if error:
            print(f"  NEDEN: {explain_error(error)}")

    return {
        "record": sample["record"],
        "positionSource": sample["positionSource"],
        "text": brief_text,
        "values": sample["values"],
        "attempts": attempts,
        "at": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "prompt_chars": len(system_prompt),
    }


def markdown(result: dict) -> str:
    values = result["values"]
    strings = expected_strings(values)
    lines = [
        "# DTA — virgüllü özette sayısal okuma (gerçek Gemini yanıtı)",
        "",
        f"Tarih: {result['at']} · Model: `{MODEL}` · Sistem talimatı: DTA `load_system_prompt(\"artemis_legacy3dmag\")` ({result['prompt_chars']} karakter)",
        "",
        f"Model notu: DTA'nın metin kardeşi `gemini-2.5-flash` bu anahtar için **404 (emekli)**; `gemini-3.8-flash`/`gemini-3.7-flash` ölçüm anında **503** döndü, yanıt `{MODEL}` ile alındı.",
        "",
        "## Girdi (üretim zinciri, gerçek kayıt)",
        f"- Kayıt: `{result['record']}` · konum kaynağı: `{result['positionSource']}`",
        f"- **Beklenen:** taban **{strings['taban']} nT** · sapma **{strings['sapma']} nT** · z **{strings['z']}** · kademe **{strings['kademe_kod']}** ({strings['kademe_sozcuk']})",
        f"- Gürültü tabanı: {'ölçülmedi (sebep özette yazılı)' if values.get('noiseFloor') is None else tr(values['noiseFloor'], 2) + ' nT'}",
        "",
        "Özet metni (modele giden, aynen):",
        "```",
        result["text"],
        "```",
        "",
        "## Soru",
        f"> {QUESTION}",
        "",
    ]
    for attempt in result["attempts"]:
        lines.append(f"## Tur {attempt['tur']} · {attempt['sure_s']} s · {len(attempt['yanit'])} karakter")
        if attempt["hata"]:
            lines += [f"Hata: `{attempt['hata']}`", "", f"**Neden:** {explain_error(attempt['hata'])}", ""]
            continue
        if not attempt["yanit"]:
            lines += ["**Yanıt metni gelmedi** (model boş döndü).", ""]
            continue
        lines += ["> " + attempt["yanit"].replace("\n", "\n> "), ""]
        lines += ["| Alan | Beklenen | Geçti |", "|---|---|---|"]
        for check in attempt["kontroller"]:
            lines.append(f"| {check['alan']} | {check['beklenen']} | {'✅' if check['gecti'] else '❌'} |")
        lines.append("")
        if attempt["noktali"]:
            lines.append(f"Noktalı ondalık (virgül kuralı ihlali): {', '.join(attempt['noktali'])}")
        else:
            lines.append("Noktalı ondalık yok — yanıt virgüllü biçimi korudu.")
        lines.append("")

    answered = [a for a in result["attempts"] if a["yanit"]]
    passed = [a for a in answered if a["kontroller"] and all(c["gecti"] for c in a["kontroller"])]
    lines += [
        "## Sonuç",
        *(
            [f"- **Ölçüm alınamadı.** Neden: {' · '.join(sorted({explain_error(a['hata']) for a in result['attempts'] if a['hata']})) or 'yanıt yok'}"]
            if not answered else []
        ),
        f"- Yanıt gelen tur: **{len(answered)}/{len(result['attempts'])}** · beş alanın tamamını doğru veren: **{len(passed)}/{len(answered) or 1}**",
        f"- Virgül kuralı: yanıt veren turlarda noktalı ondalık **{sum(1 for a in answered if a['noktali'])}/{len(answered) or 1}** turda görüldü.",
        "",
        "## Sınırlar",
        f"- Ölçüm **metin** girdisiyle ve `{MODEL}` ile alındı; DTA'nın canlı oturumu ses modeliyle (`LIVE_MODEL`) koşar — aynı sistem talimatı, farklı model.",
        "- `gemini-2.5-flash` bu anahtarda emekli (404); canlı ses modeli (`gemini-2.5-flash-native-audio-preview-12-2025`) `models.get` ile MEVCUT (404 değil) — canlı oturum bu ölçümde açılmadı.",
        "- Özet gerçek kayıttan üretim zinciriyle geldi ama panelden canlı BLE akışı yoktu (18765 dolu).",
        "- Model yanıtı stokastiktir; bu tablo tek oturumun turlarını yazar, \"her zaman böyle yanıtlar\" hükmü kurulamaz.",
        "",
    ]
    return "\n".join(lines)


if __name__ == "__main__":
    outcome = run()
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(markdown(outcome), encoding="utf-8")
    print("rapor:", REPORT)
