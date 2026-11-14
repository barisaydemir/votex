"""Yorumdaki derinlik / güven yüzdesi / nT değerleri manifest tespit verisiyle denetlenir.

Operatör isteği: doğrulama yalnız sayımlarla sınırlı kalmasın; manifestteki
tespit verisiyle değer karşılaştırması da yapılsın ve uyuşmazlık raporlansın.
"""

from __future__ import annotations

from actions.votex_vision import (
    VERIFICATION_MARK,
    _verification_line,
    live_state_facts,
    manifest_facts,
    verify_comment_numbers,
    verify_manifest_values,
)

# legacy3dmag brief: derinlik + güven var, nT YOK (strengthSigma/σ taşır).
LEGACY = {
    "caseType": "legacy3dmag",
    "detections": [
        {"id": "d1", "depthTopM": 3.6, "depthBottomM": 4.2, "confidencePct": 74},
        {"id": "d2", "depthTopM": 3.6, "depthBottomM": 4.2, "confidencePct": 55},
    ],
}

# live3d brief: tespit başına |B| (magnetic) ve sapma (anomaly) nT taşır.
LIVE = {
    "caseType": "live3d",
    "detections": [
        {"index": 1, "depthM": 3.6, "confidencePct": 74, "magnetic": 10.5, "anomaly": 10.5},
        {"index": 2, "depthM": 3.6, "confidencePct": 55, "magnetic": 7.3, "anomaly": 7.3},
    ],
}


def test_manifest_facts_read_the_fields_that_exist():
    legacy = manifest_facts(LEGACY)
    assert legacy["depths"] == [3.6, 4.2]
    assert legacy["confidences"] == [55.0, 74.0]
    assert "nt" not in legacy  # legacy brief nT taşımaz — uydurulmaz

    live = manifest_facts(LIVE)
    assert live["depths"] == [3.6]
    assert live["nt"] == [7.3, 10.5]
    # Yabancı/bozuk bağlam veri üretmez.
    assert manifest_facts({"caseType": "baska", "detections": []}) == {}
    assert manifest_facts(None) == {}


def test_matching_depth_confidence_and_nt_pass():
    comment = (
        "VOTEX ekranında yorum yaptım. Derinlik 3,6 m ve güven %74; "
        "tepe 10,5 nT okunuyor."
    )
    result = verify_manifest_values(comment, manifest_facts(LIVE))
    assert result["status"] == "match"
    assert result["checked"] == 3
    assert result["mismatches"] == []
    assert set(result["fields"]) == {"derinlik (m)", "güven (%)", "nT"}


def test_wrong_values_are_reported_with_nearest_manifest_value():
    comment = (
        "VOTEX ekranında yorum yaptım. Derinlik 4,1 m. Güven %90. "
        "Sapma 12,5 nT."
    )
    result = verify_manifest_values(comment, manifest_facts(LIVE))
    assert result["status"] == "mismatch"
    claims = {(m["field"], m["spoken"], m["data"]) for m in result["mismatches"]}
    assert claims == {
        ("depth", "4,1", "3,6"),
        ("confidence", "90", "74"),
        ("nt", "12,5", "10,5"),
    }


def test_context_words_keep_unrelated_numbers_out_of_the_check():
    # Fırça boyu "derinlik" cümlesinde değil; lateral yüzdesi "güven" cümlesinde değil.
    comment = (
        "VOTEX ekranında yorum yaptım. Fırça 1,5 m, lateral yakınlık %80. "
        "Güven %55."
    )
    result = verify_manifest_values(comment, manifest_facts(LIVE))
    assert result["checked"] == 1
    assert result["mismatches"] == []
    assert result["fields"] == ["güven (%)"]


def test_every_value_claim_is_checked_in_the_whole_comment():
    comment = (
        "VOTEX ekranında yorum yaptım. Derinlik 3,6 m. Başka satırda derinlik 9,9 m. "
        "Güven %74, ikinci tespitte %20."
    )
    result = verify_manifest_values(comment, manifest_facts(LIVE))
    assert result["checked"] == 4
    assert {(m["field"], m["spoken"]) for m in result["mismatches"]} == {
        ("depth", "9,9"),
        ("confidence", "20"),
    }


def test_counts_and_values_share_one_verification_report():
    facts = live_state_facts(
        {"schema": "votex_live_state", "analysis": {"detections": 8}, "voids": {"count": 2}}
    )
    comment = (
        "VOTEX ekranında yorum yaptım. 9 metal anomalisi. Derinlik 4,1 m, güven %90, "
        "sapma 12,5 nT."
    )
    result = verify_comment_numbers(comment, facts, manifest_facts(LIVE))
    assert result["status"] == "mismatch"
    assert len(result["mismatches"]) == 4  # 1 sayım + 3 değer
    line = _verification_line(result)
    assert line.startswith(f"{VERIFICATION_MARK} 4 uyuşmazlık:")
    for needle in ("9 metal/tespit", "4,1 derinlik (m)", "90 güven (%)", "12,5 nT"):
        assert needle in line


def test_prompt_grounds_the_model_in_manifest_values():
    from actions.votex_vision import _build_votex_prompt

    live_prompt = _build_votex_prompt("VOTEX ekranını yorumla", "VOTEX", device_context=LIVE)
    assert '"magnetic":10.5' in live_prompt
    assert '"confidencePct":74' in live_prompt
    legacy_prompt = _build_votex_prompt("VOTEX ekranını yorumla", "VOTEX", device_context=LEGACY)
    assert '"depthTopM":3.6' in legacy_prompt


def test_manifest_without_nt_does_not_invent_nt_checks():
    comment = "VOTEX ekranında yorum yaptım. Derinlik 3,6 m, sapma 12,5 nT."
    result = verify_manifest_values(comment, manifest_facts(LEGACY))
    assert result["checked"] == 1  # yalnız derinlik
    assert result["fields"] == ["derinlik (m)"]
