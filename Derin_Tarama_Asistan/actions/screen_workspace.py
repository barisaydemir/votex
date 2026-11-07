"""Seçili cihaz profilinin ekranını tek başına yakalayıp değerlendirir."""

from __future__ import annotations

from app_config import get_app_config_value
from actions.sensor_validation import (
    DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG,
    DEVICE_PROFILE_PROTON_ELIC,
    normalize_device_profile,
)
from actions.windows_utils import find_window_visible


def _elic_candidates() -> list[str]:
    primary = str(get_app_config_value("elic_window_title", "ELIC") or "ELIC").strip()
    out = [primary]
    for alt in ("Proton ELIC", "ELIC", "Proton"):
        if alt.lower() not in {x.lower() for x in out}:
            out.append(alt)
    return out


def _votex_candidates() -> list[str]:
    primary = str(get_app_config_value("votex_window_title", "Votex") or "Votex").strip()
    out = [primary]
    for alt in ("VOTEX", "Votex", "Tactical Command", "Manyetik Anomali"):
        if alt.lower() not in {x.lower() for x in out}:
            out.append(alt)
    return out


def detect_open_screens(device_profile: str | None = None) -> dict:
    """Yalnız seçili profilin penceresini ara; profil belirtilmemişse hiç arama yapma."""
    profile = normalize_device_profile(device_profile)
    if profile is None:
        return {"elic_open": False, "elic_title": "", "votex_open": False, "votex_title": ""}
    if profile == DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG:
        votex_ok, votex_title = find_window_visible(*_votex_candidates())
        return {"elic_open": False, "elic_title": "", "votex_open": votex_ok, "votex_title": votex_title}
    if profile == DEVICE_PROFILE_PROTON_ELIC:
        elic_ok, elic_title = find_window_visible(*_elic_candidates())
        return {"elic_open": elic_ok, "elic_title": elic_title, "votex_open": False, "votex_title": ""}
    return {"elic_open": False, "elic_title": "", "votex_open": False, "votex_title": ""}


def analyze_workspace_screens(
    query: str = "Ekranlari yorumla",
    *,
    device_profile: str | None = None,
    device_context: dict | None = None,
) -> str:
    """Etkin profilin ekranını analiz et; bilinmeyen profilde hiçbir cihazı tarama."""
    profile = normalize_device_profile(device_profile)
    if profile is None:
        return "Cihaz profili seçilmedi veya geçersiz. Proton ELIC ya da Artemis / Legacy3DMAG seçin; iki cihaz birlikte analiz edilmedi."

    q = (query or "Ekrani yorumla").strip()
    detected = detect_open_screens(profile)

    if profile == DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG:
        from actions.votex_vision import analyze_votex_screen
        if not detected["votex_open"]:
            return (
                "[Artemis / Legacy3DMAG] VOTEX analiz penceresi bulunamadi. "
                f"(aranan: {', '.join(_votex_candidates())}) ELIC ekrani bu cihaz profili icin analiz edilmedi."
            )
        result = analyze_votex_screen(q, device_context=device_context)
        return "[CIHAZ PROFILI: Artemis / Legacy3DMAG]\n" + result

    if profile == DEVICE_PROFILE_PROTON_ELIC:
        from actions.elic_vision import analyze_elic_screen
        if not detected["elic_open"]:
            return (
                "[Proton ELIC] ELIC analiz penceresi bulunamadi. "
                f"(aranan: {', '.join(_elic_candidates())}) VOTEX/Legacy3DMAG ekrani bu profil icin analiz edilmedi."
            )
        return "[CIHAZ PROFILI: Proton ELIC]\n" + analyze_elic_screen(q)

    return "Seçili cihaz profili analiz edilemedi."
