"""dtaLiveNumericProbe.py — AYNI virgüllü özet, DTA'nın GERÇEK canlı modeli.

Model: `derin_tarama_asistan/main.py` → `LIVE_MODEL` (native audio live).
Konfig: DTA'nın ÜRETİM `JarvisLive._build_config` çıktısı (kopya prompt yok;
`["AUDIO"]` + `output_audio_transcription` — metin yalnız transkriptten gelir).
Girdi: `[CANLI 3D SNAPSHOT]` etiketi + `reports/canli-sinyal/ornek-ozet.txt`
Soru/karşılaştırma: `scripts/dtaNumericReadingProbe.py` ile AYNI (tek kaynak).

Sonuç `reports/canli-sinyal/dta-sayisal-okuma.md` sonuna eklenir
(`<!-- dta-live-numeric -->` işaretinin altı; yeniden koşum bölümü tazeler).

Anahtar `Derin_Tarama_Asistan/config/api_keys.json` içinden okunur, YAZDIRILMAZ.
"""

from __future__ import annotations

import asyncio
import json
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DTA = ROOT / "Derin_Tarama_Asistan"
sys.path.insert(0, str(DTA))
sys.path.insert(0, str(ROOT / "scripts"))

import dtaNumericReadingProbe as text_probe  # noqa: E402 — soru/biçim tek kaynak

MODEL = "gemini-2.5-flash-native-audio-preview-12-2025"
TURNS = 3
TURN_TIMEOUT_S = 60
MARK = "<!-- dta-live-numeric -->"
HEADING = "## Canlı oturum modeli (gerçek DTA modeli, metin girdisi)"
REPORT = text_probe.REPORT


class UIStub:
    """`JarvisLive.__init__` yalnız bu geri çağrı yuvalarını bağlar."""


def production_config():
    import main

    # Üretim `main.run` ağır çalışma zamanını böyle yükler (types/memory/actions).
    main._load_heavy_runtime()
    return main.JarvisLive(UIStub())._build_config()


def _collect(message, texts: list[str], stats: dict) -> None:
    server = getattr(message, "server_content", None)
    if not server:
        return
    transcription = getattr(server, "output_transcription", None)
    if transcription is not None and getattr(transcription, "text", ""):
        texts.append(transcription.text)
        stats["transcript_parts"] += 1
    turn = getattr(server, "model_turn", None)
    for part in (turn.parts if turn else []) or []:
        text = getattr(part, "text", "") or ""
        if not text:
            continue
        if getattr(part, "thought", False):
            stats["thought_chars"] += len(text)
        else:
            texts.append(text)
            stats["text_parts"] += 1


async def live_turn(client, config, contents: str) -> dict:
    """Tek oturum · tek kullanıcı turu; metin transkriptten toplanır."""
    from google.genai import types

    texts: list[str] = []
    stats = {"transcript_parts": 0, "text_parts": 0, "thought_chars": 0, "tool_calls": 0, "turn_complete": False}
    async with client.aio.live.connect(model=MODEL, config=config) as session:
        await session.send_client_content(
            turns=types.Content(role="user", parts=[types.Part(text=contents)]),
            turn_complete=True,
        )
        async for message in session.receive():
            call = getattr(message, "tool_call", None)
            if call:
                stats["tool_calls"] += len(getattr(call, "function_calls", []) or [])
                await session.send_tool_response(
                    function_responses=[
                        types.FunctionResponse(id=fc.id, name=fc.name, response={"result": "kapalı"})
                        for fc in call.function_calls
                    ]
                )
            _collect(message, texts, stats)
            server = getattr(message, "server_content", None)
            if server is not None and getattr(server, "turn_complete", False):
                stats["turn_complete"] = True
                break
    return {"yanit": "".join(texts).strip(), **stats}


def run_turns(config, contents: str) -> list[dict]:
    import time

    from google import genai

    client = genai.Client(api_key=text_probe.load_key())
    turns = []
    for index in range(1, TURNS + 1):
        started = time.time()
        try:
            outcome = asyncio.run(asyncio.wait_for(live_turn(client, config, contents), TURN_TIMEOUT_S))
            error = ""
        except Exception as exc:  # 404/503/zaman aşımı/oturum hatası — ölçüm \"yanıt yok\"
            outcome = {"yanit": "", "transcript_parts": 0, "text_parts": 0, "thought_chars": 0,
                       "tool_calls": 0, "turn_complete": False}
            error = f"{type(exc).__name__}: {exc}"
        turns.append({
            "tur": index,
            "sure_s": round(time.time() - started, 1),
            "hata": error,
            **outcome,
        })
        print(f"tur {index}: {turns[-1]['sure_s']}s · {len(outcome['yanit'])} karakter · "
              f"transkript {outcome['transcript_parts']} · düşünce {outcome['thought_chars']} karakter · {error[:70]}")
        if error:
            print(f"  NEDEN: {text_probe.explain_error(error)}")
    return turns


def section(result: dict) -> str:
    values = result["values"]
    want = text_probe.expected_strings(values)
    lines = [
        MARK,
        "",
        HEADING,
        "",
        f"Tarih: {result['at']} · Model: `{MODEL}` · Konfig: DTA üretim `JarvisLive._build_config` "
        f"(response_modalities `{result['modalities']}`) · {len(result['turns'])} oturum × 1 tur · tur zaman aşımı {TURN_TIMEOUT_S} s",
        "",
        f"Girdi aynı virgüllü özet (`{result['record']}` · `{result['positionSource']}`) ve aynı soru; "
        f"beklenen: taban **{want['taban']}** · sapma **{want['sapma']}** · z **{want['z']}** · kademe **{want['kademe_kod']}** ({want['kademe_sozcuk']}).",
        "",
        "**Bulunan üretim hatası (ölçüldü):** `_build_config` `@staticmethod` ile işaretliydi ama `self` alıyor; "
        "üretim çağrısı `self._build_config()` (main.py:2190) her denemede `TypeError: missing 1 required positional argument: 'self'` "
        "veriyordu — yani canlı oturum config'i HİÇ kurulamıyordu. Dekoratör kaldırıldı; config üretim çağrısıyla kuruldu "
        "(`[AUDIO]`, sistem talimatı 9 280 karakter, 17 araç).",
        "",
        "| Tur | Süre | Yanıt | Transkript parçası | Düşünce | Araç | Hata |",
        "|---|---|---|---|---|---|---|",
    ]
    for turn in result["turns"]:
        lines.append(
            f"| {turn['tur']} | {turn['sure_s']} s | {len(turn['yanit'])} karakter | {turn['transcript_parts']} | "
            f"{turn['thought_chars']} karakter | {turn['tool_calls']} | {turn['hata'] or '—'} |"
        )
    lines.append("")

    answered: list[dict] = []
    fully_correct = 0
    for turn in result["turns"]:
        lines.append(f"### Tur {turn['tur']} · {turn['sure_s']} s")
        if turn["hata"]:
            lines += [f"Oturum hatası: `{turn['hata']}`", "",
                      f"**Neden:** {text_probe.explain_error(turn['hata'])}", ""]
            continue
        if not turn["yanit"]:
            lines += [
                "**Kullanıcıya dönük metin gelmedi** — "
                f"transkript parçası {turn['transcript_parts']}, düşünce {turn['thought_chars']} karakter, "
                f"tur tamamlandı: {'evet' if turn['turn_complete'] else 'hayır'}.",
                "",
            ]
            continue
        lines += ["> " + turn["yanit"].replace("\n", "\n> "), ""]
        answered.append(turn)
        checks = text_probe.grade(turn["yanit"], values)
        if all(check["gecti"] for check in checks):
            fully_correct += 1
        lines += ["| Alan | Beklenen | Geçti |", "|---|---|---|"]
        for check in checks:
            lines.append(f"| {check['alan']} | {check['beklenen']} | {'✅' if check['gecti'] else '❌'} |")
        dotted = text_probe.comma_violations(turn["yanit"])
        lines += ["", f"Noktalı ondalık: {', '.join(dotted) if dotted else 'yok (virgül biçimi korundu)'}", ""]

    lines += [
        "### Canlı model özeti",
        f"- Yanıt gelen tur: **{len(answered)}/{len(result['turns'])}** · beş alanın tamamını doğru veren: **{fully_correct}/{len(answered) or 1}**",
        f"- Metin gelmeyen tur: **{len(result['turns']) - len(answered)}** · oturum hatası: **{sum(1 for t in result['turns'] if t['hata'])}**",
    ]
    if result.get("note"):
        lines.append(f"- {result['note']}")
    lines += [
        "",
        "**Sınırlar**: üretim konfigi `AUDIO` modalitesi taşır — metin YALNIZ çıktı transkriptinden okunur, "
        "model ses üretmezse/transkript boş kalırsa ölçüm \"yanıt yok\"tur (hüküm değil). Mikrofon/ses çıkışı ve "
        "araç çağrıları sınanmadı; özet gerçek kayıttan üretim zinciriyle geldi ama panelden canlı BLE akışı yoktu. "
        "Model yanıtı stokastiktir.",
        "",
    ]
    return "\n".join(lines)


def write_section(text: str) -> None:
    existing = REPORT.read_text(encoding="utf-8") if REPORT.exists() else ""
    head = existing.split(MARK, 1)[0].rstrip() if MARK in existing else existing.rstrip()
    REPORT.write_text((head + "\n\n" + text).strip() + "\n", encoding="utf-8")


def run() -> dict:
    sample = json.loads(text_probe.VALUES_PATH.read_text(encoding="utf-8"))
    brief_text = text_probe.TEXT_PATH.read_text(encoding="utf-8")
    contents = f"[CANLI 3D SNAPSHOT]\n{brief_text}\n\nSORU: {text_probe.QUESTION}"
    config = production_config()
    turns = run_turns(config, contents)
    note = ""
    answer_any = any(t["yanit"] for t in turns)
    if not answer_any:
        # Üretim AUDIO modalitesinde metin gelmedi: aynı model/aynı talimat, TEXT modalitesi.
        config = config.model_copy(update={"response_modalities": ["TEXT"], "speech_config": None})
        turns += [{**t, "tur": t["tur"] + TURNS} for t in run_turns(config, contents)]
        note = ("Üretim `AUDIO` modalitesinde 3/3 turda metin gelmedi; ek 3 tur aynı modelle `TEXT` modalitesinde koşuldu "
                "(aynı sistem talimatı ve özet).")
    return {
        "record": sample["record"],
        "positionSource": sample["positionSource"],
        "values": sample["values"],
        "turns": turns,
        "modalities": "AUDIO" if answer_any else "AUDIO (3) + TEXT (3)",
        "note": note,
        "at": datetime.now().strftime("%Y-%m-%d %H:%M"),
    }


def failure_section(exc: Exception) -> str:
    """Oturum hiç açılamadıysa da rapora NEDEN yazılır (ölçüm yok = hüküm değil)."""
    error = f"{type(exc).__name__}: {exc}"
    return "\n".join([
        MARK, "", HEADING, "",
        f"Tarih: {datetime.now().strftime('%Y-%m-%d %H:%M')} · Model: `{MODEL}`", "",
        f"**Ölçüm açılamadı (0 tur).** Canlı oturum kurulamadı: `{error}`", "",
        f"**Neden:** {text_probe.explain_error(error) or 'kurulum hatası (config/çalışma zamanı)'}", "",
    ])


if __name__ == "__main__":
    try:
        write_section(section(run()))
    except Exception as exc:  # config/ağ/anahtar — yine de rapor yazılır
        print(f"canlı ölçüm açılamadı: {type(exc).__name__}: {exc}")
        print(f"NEDEN: {text_probe.explain_error(str(exc)) or 'kurulum hatası'}")
        write_section(failure_section(exc))
    print("rapor:", REPORT)
