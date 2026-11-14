"""DTA'nın VOTEX yorumunda cihaz/profil adı ANMAMASI ve sabit onay cümlesi.

Operatör isteği: yorum "artemis 3d / legacy 3d mag" demesin, yalnız
"VOTEX ekranında yorum yaptım" desin.
"""

from __future__ import annotations

from actions.votex_vision import (
    _VOTEX_NO_COMMENT,
    IDENTITY_MASK,
    VOTEX_COMMENT_INTRO,
    _build_votex_prompt,
    _finalize_comment,
    _load_guide,
    _scrub_identifiers,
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


def test_device_identity_is_masked_not_spoken():
    """Lisans anahtarı / cihaz ID / HWID yorumdan çıkar (sesli okunmaz)."""
    # Gerçek gözlenen satır: lisans panelinden okunan cihaz kimliği.
    live = "Votex 0.4.568 · LİSANS · Cihaz ID FC64D9DC5E8DD756"
    out = _scrub_identifiers(live)
    assert "FC64D9DC5E8DD756" not in out
    assert "FC64D9DC" not in out
    assert "Votex 0.4.568" in out
    assert "Cihaz ID" in out
    assert IDENTITY_MASK in out

    # Etiketli biçimler: değer gider, etiket kalır.
    for text, secret in (
        ("Lisans anahtarı: ABCDEFGHIJKLMNOPQRSTUVWXYZ234567", "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"),
        ("HWID: 9F2C8A1B4D6E0F3A", "9F2C8A1B4D6E0F3A"),
        ("Cihaz ID: FC64D9DC5E8DD756", "FC64D9DC5E8DD756"),
        ("Makine kimliği = 0123456789abcdef", "0123456789abcdef"),
        ("license key VOTX-1234-ABCD-EF56-7890", "VOTX-1234-ABCD-EF56-7890"),
        ("device id 5f3a9c1e7b2d4680a1c3e5f7b9d0a2c4", "5f3a9c1e7b2d4680a1c3e5f7b9d0a2c4"),
    ):
        cleaned = _scrub_identifiers(text)
        assert secret not in cleaned, text
        assert IDENTITY_MASK in cleaned, text


def test_identifiers_are_masked_in_the_final_comment():
    body = "Canlı 3D analizinde 8 metal var. Cihaz ID FC64D9DC5E8DD756 · lisans ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
    out = _finalize_comment(body)
    assert out.startswith(VOTEX_COMMENT_INTRO)
    assert "FC64D9DC5E8DD756" not in out
    assert "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567" not in out
    assert "8 metal" in out


def test_redaction_keeps_measurements_and_plain_turkish_words():
    measured = "8 metal anomalisi · güven %55–%74 · derinlik 3,6 m · 1.75σ · 1620 hücre"
    assert _scrub_identifiers(measured) == measured
    # Etiketten sonra düz Türkçe sözcük gelirse maskeleme YOK.
    assert "doğrulandı" in _scrub_identifiers("Cihaz kimliği doğrulandı.")


def test_redaction_is_idempotent():
    once = _scrub_identifiers("Cihaz ID FC64D9DC5E8DD756 ve Lansans ABCDEFGHIJKLMNOPQRSTUVWXYZ234567")
    assert _scrub_identifiers(once) == once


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
