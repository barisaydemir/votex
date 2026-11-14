"""DTA'nın VOTEX yorumunda cihaz/profil adı ANMAMASI ve sabit onay cümlesi.

Operatör isteği: yorum "artemis 3d / legacy 3d mag" demesin, yalnız
"VOTEX ekranında yorum yaptım" desin.
"""

from __future__ import annotations

from actions.votex_vision import (
    _VOTEX_NO_COMMENT,
    VOTEX_COMMENT_INTRO,
    _build_votex_prompt,
    _finalize_comment,
    _load_guide,
    _scrub_profile_names,
)


def test_profile_names_are_not_spoken():
    for label in (
        "Artemis / Legacy3DMAG",
        "Legacy 3D MAG",
        "legacy3dmag",
        "Legacy 3D",
        "Artemis",
    ):
        out = _scrub_profile_names(f"{label} ekranında oda adayı var.")
        assert "artemis" not in out.lower()
        assert "legacy" not in out.lower()
        assert "VOTEX" in out
    # Ad değişiminden arta kalan tekrar tek VOTEX'e iner.
    assert "VOTEX / VOTEX" not in _scrub_profile_names("Artemis / Legacy3DMAG")


def test_comment_starts_with_the_votex_confirmation_line():
    assert VOTEX_COMMENT_INTRO == "VOTEX ekranında yorum yaptım."
    assert _finalize_comment("Oda adayı var.") == f"{VOTEX_COMMENT_INTRO} Oda adayı var."
    already = f"{VOTEX_COMMENT_INTRO} Oda adayı var."
    assert _finalize_comment(already) == already
    # Boş metin "yorum yaptım" iddiası üretmez.
    assert _finalize_comment("") == _VOTEX_NO_COMMENT


def test_no_comment_fallback_is_not_prefixed_with_a_claim():
    # Yorum üretilemediyse "yorum yaptım" DENMEZ.
    assert _finalize_comment(_VOTEX_NO_COMMENT) == _VOTEX_NO_COMMENT
    assert "artemis" not in _VOTEX_NO_COMMENT.lower()


def test_prompt_and_guide_name_the_screen_only_as_votex():
    """Adlar YALNIZ "söyleme" kuralının içinde geçer; profilin adı olarak GEÇMEZ."""
    prompt = _build_votex_prompt("VOTEX ekranini yorumla", "VOTEX")
    guide = _load_guide()
    for text in (prompt, guide):
        assert "Artemis / Legacy3DMAG" not in text
        assert "Etkin cihaz Artemis" not in text
        assert "Artemis ekran" not in text
        assert "Legacy3DMAG ekran" not in text
        assert VOTEX_COMMENT_INTRO in text
    assert "VOTEX ekranı" in prompt
    # Kural metni adları ANMAYI yasaklar (tek geçtiği yer burasıdır).
    assert "deme" in prompt
