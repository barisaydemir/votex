"""VOTEX yorumu köprü verisiyle doğrulanır: sayılar programatik karşılaştırılır.

Operatör isteği: yorum yalnız görüntüye bakmasın; `/live/state` gerçek verisi
prompta verilsin ve yorumdaki sayılar bu veriyle karşılaştırılıp uyuşmazlık
raporlansın.
"""

from __future__ import annotations

from actions.votex_vision import (
    LIVE_STATE_HEADER,
    SPOKEN_MAX_SENTENCES,
    VERIFICATION_MARK,
    VOTEX_COMMENT_INTRO,
    _build_votex_prompt,
    _finalize_comment,
    _insert_after_intro,
    _verification_line,
    live_state_facts,
    spoken_summary,
    verify_comment_numbers,
    votex_comment_payload,
)

STATE = {
    "schema": "votex_live_state",
    "revision": 42,
    "generatedAt": "2026-11-14T12:20:00Z",
    "scene": {"cells": 1620, "pointCount": 2000, "hasContent": True, "gridRes": 24},
    "analysis": {"ran": True, "rows": 8, "detections": 8, "keptCount": 1},
    "voids": {"count": 2, "summary": "2 operatör işareti"},
}


def test_live_state_facts_carry_only_real_numbers():
    facts = live_state_facts(STATE)
    assert facts["revision"] == 42
    assert facts["numbers"]["detections"] == 8
    assert facts["numbers"]["voids"] == 2
    assert facts["numbers"]["pointCount"] == 2000
    assert facts["numbers"]["analysisRan"] is True
    # Şema yoksa/bozuksa veri UYDURULMAZ.
    assert live_state_facts({"schema": "baska"}) == {}
    assert live_state_facts(None) == {}


def test_matching_numbers_report_agreement():
    comment = "VOTEX ekranında yorum yaptım. 8 adet metal anomalisi var, 2 boşluk ve 2000 nokta görüldü."
    result = verify_comment_numbers(comment, live_state_facts(STATE))
    assert result["status"] == "match"
    assert result["mismatches"] == []
    assert result["checked"] == 3
    assert "8" in result["sentence"]


def test_mismatching_numbers_are_reported_with_both_values():
    comment = "VOTEX ekranında yorum yaptım. 9 adet metal anomalisi ve 3 boşluk var."
    result = verify_comment_numbers(comment, live_state_facts(STATE))
    assert result["status"] == "mismatch"
    assert {(m["field"], m["spoken"], m["data"]) for m in result["mismatches"]} == {
        ("detections", 9, 8),
        ("voids", 3, 2),
    }
    assert "9 metal/tespit" in result["sentence"]
    assert "8" in result["sentence"]


def test_every_claim_in_the_whole_comment_is_checked():
    """Aynı alanda ikinci (farklı) sayı da uyuşmazlık olarak yakalanır."""
    comment = (
        "VOTEX ekranında yorum yaptım. 9 adet metal anomalisi var. "
        "Sonra 7 metal tespiti daha saydım. 3 boşluk ve 1 boşluk işareti var."
    )
    result = verify_comment_numbers(comment, live_state_facts(STATE))
    assert result["status"] == "mismatch"
    claims = [(m["field"], m["spoken"], m["data"]) for m in result["mismatches"]]
    assert claims == [
        ("detections", 9, 8),
        ("detections", 7, 8),
        ("voids", 3, 2),
        ("voids", 1, 2),
    ]
    assert result["checked"] == 4


def test_repeated_wrong_number_is_reported_once_but_counted():
    comment = "9 adet metal anomalisi var, yine 9 metal tespiti gördüm."
    result = verify_comment_numbers(comment, live_state_facts(STATE))
    assert result["checked"] == 2
    assert len(result["mismatches"]) == 1
    assert result["mismatches"][0]["spoken"] == 9


def test_speech_stays_short_but_report_lists_every_mismatch():
    comment = "9 metal anomalisi, 7 tespit, 3 boşluk var."
    result = verify_comment_numbers(comment, live_state_facts(STATE))
    assert len(result["mismatches"]) == 3
    assert "ve 1 uyuşmazlık daha" in result["sentence"]
    assert result["sentence"].count("yorumda") == 2
    line = _verification_line(result)
    assert line.startswith(f"{VERIFICATION_MARK} 3 uyuşmazlık:")
    for spoken in (9, 7, 3):
        assert f"yorumda {spoken}" in line


def test_missing_bridge_data_never_claims_agreement():
    result = verify_comment_numbers("8 adet metal var.", {})
    assert result["status"] == "unavailable"
    assert result["sentence"] == ""
    assert "doğrulanamadı" in _verification_line(result)


def test_comment_without_numbers_is_not_flagged():
    assert verify_comment_numbers("Sahne sakin görünüyor.", live_state_facts(STATE))["status"] == "no-claims"


def test_prompt_carries_the_bridge_numbers_as_data():
    prompt = _build_votex_prompt(
        "VOTEX ekranını yorumla", "VOTEX", live_facts=live_state_facts(STATE)
    )
    assert LIVE_STATE_HEADER in prompt
    assert '"detections":8' in prompt
    assert '"voids":2' in prompt
    assert "uydurma" in prompt
    # Köprü yoksa blok da yok (sahte veri yazılmaz).
    assert LIVE_STATE_HEADER not in _build_votex_prompt("VOTEX ekranını yorumla", "VOTEX")


def test_mismatch_sentence_is_spoken_right_after_the_intro():
    comment = _finalize_comment("8 adet metal anomalisi var. Derinlik proxy 3.6 m.")
    sentence = "Canlı veri kontrolü: yorumda 9 metal/tespit, köprü verisi 8."
    patched = _insert_after_intro(comment, sentence)
    assert patched.startswith(f"{VOTEX_COMMENT_INTRO} {sentence}")
    spoken = spoken_summary(patched)
    assert spoken.startswith(VOTEX_COMMENT_INTRO)
    assert sentence in spoken
    assert len([part for part in spoken.split(". ") if part.strip()]) <= SPOKEN_MAX_SENTENCES


def test_verification_line_stays_in_detail_and_out_of_speech():
    comment = f"{VOTEX_COMMENT_INTRO} 8 adet metal anomalisi var."
    line = _verification_line(verify_comment_numbers(comment, live_state_facts(STATE)))
    assert line.startswith(VERIFICATION_MARK)
    payload = votex_comment_payload(f"[VOTEX: Votex 0.4.568]\n{comment}\n{line}")
    assert VERIFICATION_MARK not in payload["spoken"]
    assert VERIFICATION_MARK in payload["detail"]
