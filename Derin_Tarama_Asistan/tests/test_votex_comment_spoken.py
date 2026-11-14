"""VOTEX yorumu: SESLİ kısım markdown'sız 2-3 cümle, tam rapor ayrı alanda.

Operatör isteği: 1000+ karakterlik markdown'lı yorum canlı sesli okumada
dinlenemiyor. `spoken` kısa ve düz, `detail` tam yorum olarak kalır.
"""

from __future__ import annotations

import re

from actions.votex_vision import (
    SPOKEN_MAX_CHARS,
    SPOKEN_MAX_SENTENCES,
    VOTEX_COMMENT_INTRO,
    spoken_summary,
    strip_markdown,
    votex_comment_payload,
)

# Gerçek canlı çıktı biçimi (aynı uzunluk/markdown yapısı): başlıklar, madde
# işaretleri, kalın metin ve 8+ cümle.
LONG_COMMENT = (
    "VOTEX ekranında yorum yaptım. VOTEX ekranı CANLI 3D modunda aktif bir analizi gösteriyor. "
    "INTEL panelinde toplam 8 adet metal anomalisi (TESPİT) raporlanmış durumda. "
    "**Veri Analizi:**\n"
    "*   **Çekim Tipi:** CANLI 3D / Dik çekim verisi. "
    "*   **Metal Anomalileri:** 8 adet metal tespiti mevcut. Güven oranları %55 ile %74 arasında "
    "değişiyor ve tamamı \"GÜÇLÜ\" (Strong) olarak sınıflandırılmış. "
    "*   **Derinlik:** Tüm tespitler için proxy derinlik 3.6 m olarak verilmiş. "
    "*   **3D Görünüm (STAGE):** Kırmızı dikey pinler metal anomalilerinin konumlarını işaretliyor. "
    "Zemin üzerindeki mavi halkalar sinyal yayılımını ve potansiyel boşluk/etki alanını temsil ediyor. "
    "*   **Öne Çıkan:** 1 numaralı metal tespiti %74 güven oranı ve 10,5 nT sapma ile en belirgin "
    "hedef adayı olarak görünüyor.\n"
    "**Takip Adımı:**\n"
    "Tespitlerin yoğunlaştığı bölgede sinyal sürekliliğini netleştirmek için aynı alan üzerinde "
    "çapraz bir doğrulama taraması yapın ve komşu adımları karşılaştırın."
)

SENTENCE_RE = re.compile(r"(?<=[.!?])\s+")


def _sentences(text: str) -> list[str]:
    return [part for part in SENTENCE_RE.split(text.strip()) if part.strip()]


def test_spoken_summary_is_short_and_markdown_free():
    spoken = spoken_summary(LONG_COMMENT)
    for mark in ("*", "#", "`", "|", "_", "•"):
        assert mark not in spoken, mark
    assert len(_sentences(spoken)) <= SPOKEN_MAX_SENTENCES
    assert len(spoken) <= SPOKEN_MAX_CHARS + 1
    assert spoken.startswith(VOTEX_COMMENT_INTRO)
    assert spoken.count(VOTEX_COMMENT_INTRO) == 1
    # Özet içerik kaybetmez: tespit sayısı sesli kısımda kalır.
    assert "8 adet metal" in spoken


def test_detail_keeps_the_full_report_and_header_moves_to_title():
    title = "Votex 0.4.568 — Magnetic Anomaly Analysis"
    payload = votex_comment_payload(f"[VOTEX: {title}]\n{LONG_COMMENT}")
    assert payload["title"] == title
    assert payload["detail"] == LONG_COMMENT
    assert "[VOTEX:" not in payload["detail"]
    assert "[VOTEX:" not in payload["spoken"]
    good = len(payload["detail"])
    assert good > len(payload["spoken"])
    assert "**" in payload["detail"]  # tam rapor markdown'ıyla durur


def test_strip_markdown_flattens_bullets_and_bold():
    flat = strip_markdown("- **A:** 1\n- **B:** 2")
    assert flat == "A: 1 B: 2"
    assert strip_markdown("") == ""
    assert strip_markdown("`kod` ve ```blok```") == "kod ve"


def test_char_budget_cuts_on_a_word_boundary():
    long_sentence = " ".join(["kelime"] * 200) + "."
    spoken = spoken_summary(long_sentence)
    assert len(spoken) <= SPOKEN_MAX_CHARS + 1
    assert spoken.endswith("…")
    head = spoken[:-1].rstrip()
    assert head.split(" ")[-1] == "kelime"  # yarım sözcük yok


def test_no_speech_is_invented_for_empty_or_error_text():
    assert spoken_summary("") == ""
    payload = votex_comment_payload("[VOTEX] Analiz penceresi bulunamadi.")
    assert payload["spoken"] == "Analiz penceresi bulunamadi."
    assert payload["detail"] == "Analiz penceresi bulunamadi."
    assert "title" not in payload


def test_multi_sentence_comment_never_reads_the_whole_report():
    spoken = spoken_summary(LONG_COMMENT)
    assert len(spoken) < len(strip_markdown(LONG_COMMENT)) / 2
