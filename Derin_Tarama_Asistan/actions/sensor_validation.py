"""Explicit device-profile policy and Proton ELIC sensor validation."""

from __future__ import annotations

from typing import Any

DEVICE_PROFILE_PROTON_ELIC = "proton_elic"
DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG = "artemis_legacy3dmag"
DEVICE_PROFILES = frozenset({DEVICE_PROFILE_PROTON_ELIC, DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG})

COMMON_TOOLS = frozenset({"sys_info", "save_memory", "delete_memory"})
# VOTEX CANLI 3D akışı: yönlü tarif, oturum kaydı, çekim raporu ve bağlantı
# yönlendirmesi — YALNIZ VOTEX profili (ELIC'te CANLI 3D özeti yok; ELIC kendi
# ekran/HUD araçlarını kullanır).
LIVE_TOOLS = frozenset({
    "get_live_state",
    "describe_targets",
    "record_observation",
    "finish_survey_report",
    "guide_device_connection",
})
# Saha taraması artık VOTEX pozundan yürür; ELIC'e kilitli değildir.
SURVEY_TOOLS = frozenset({
    "start_survey",
    "mark_survey_corner",
    "get_navigation_guidance",
    "get_survey_status",
})
ELIC_ONLY_TOOLS = frozenset({
    "export_elic_case",
    "recommend_sensor_switch",
    "verify_with_thermal",
})
ARTEMIS_ONLY_TOOLS = frozenset({"analyze_votex_screen", "guide_votex"})
PROFILE_ROUTED_SCREEN_TOOLS = frozenset({
    "analyze_elic_screen",
    "analyze_screen",
    "analyze_workspace_screens",
})
DEVICE_TOOL_CAPABILITIES = {
    **{name: frozenset({DEVICE_PROFILE_PROTON_ELIC}) for name in ELIC_ONLY_TOOLS},
    **{name: frozenset({DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG}) for name in ARTEMIS_ONLY_TOOLS},
    **{name: frozenset({DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG}) for name in LIVE_TOOLS},
    **{name: DEVICE_PROFILES for name in SURVEY_TOOLS},
    **{name: DEVICE_PROFILES for name in PROFILE_ROUTED_SCREEN_TOOLS},
}
ALL_DTA_TOOLS = COMMON_TOOLS | frozenset(DEVICE_TOOL_CAPABILITIES)
DECLARED_DEVICE_TOOL_NAMES = ALL_DTA_TOOLS


def allowed_device_tools(device_profile: str | None) -> frozenset[str]:
    """Return the exact, fail-closed tool set for a selected device profile."""
    profile = normalize_device_profile(device_profile)
    if profile is None:
        return COMMON_TOOLS
    return COMMON_TOOLS | frozenset(
        name for name, profiles in DEVICE_TOOL_CAPABILITIES.items() if profile in profiles
    )



def normalize_device_profile(value: Any) -> str | None:
    """Return a supported, explicit profile; never infer one from free text."""
    profile = str(value or "").strip().lower()
    return profile if profile in DEVICE_PROFILES else None


def should_block_device_tool(
    device_profile: str | None,
    tool_name: str,
    args: dict[str, Any] | None = None,
) -> bool:
    """Block every undeclared or profile-incompatible tool by default."""
    name = str(tool_name or "").strip()
    if name not in DECLARED_DEVICE_TOOL_NAMES:
        return True
    return name not in allowed_device_tools(device_profile)


def device_profile_block_message(device_profile: str | None) -> str:
    profile = normalize_device_profile(device_profile)
    if profile == DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG:
        return (
            "Aktif analiz profili Artemis / Legacy3DMAG (VOTEX CANLI 3D). Bu araç bu akışta tanımlı "
            "değil; VOTEX CANLI 3D "
            "özeti, ölçüm araçları ve yönlü tarif kullanılır."
        )
    if profile == DEVICE_PROFILE_PROTON_ELIC:
        return (
            "Aktif analiz profili Proton ELIC. Artemis / Legacy3DMAG JSON'a özel araçlar "
            "bu analizde kullanılamaz. Artemis'e geçmek için cihaz seçimini açıkça değiştirin."
        )
    return "Cihaz profili seçilmedi veya geçersiz. Önce Proton ELIC ya da Artemis / Legacy3DMAG cihaz seçicisinden açıkça seçim yapın."


DEVICE_PROFILE_BLOCK_MESSAGE = device_profile_block_message(DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG)
LEGACY_THERMAL_TOOL_BLOCK_MESSAGE = DEVICE_PROFILE_BLOCK_MESSAGE
LEGACY3DMAG_CONTEXT_MARKER = "legacy3dmag dik cekim vaka ozeti"


def update_legacy3dmag_context(currently_active: bool, user_text: str) -> bool:
    """Deprecated compatibility helper; user text never changes device identity."""
    return bool(currently_active)


def should_block_thermal_tool(
    legacy_context_active: bool,
    tool_name: str,
    args: dict[str, Any] | None = None,
) -> bool:
    """Deprecated compatibility shim for older integrations."""
    return should_block_device_tool(
        DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG if legacy_context_active else DEVICE_PROFILE_PROTON_ELIC,
        tool_name,
        args,
    )


def device_profile_for_outbox(meta: Any) -> str | None:
    """Extract a supported profile supplied by a structured outbox envelope."""
    return normalize_device_profile(meta)


def format_device_profile(profile: str | None) -> str:
    normalized = normalize_device_profile(profile)
    if normalized == DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG:
        return "Artemis / Legacy3DMAG"
    if normalized == DEVICE_PROFILE_PROTON_ELIC:
        return "Proton ELIC"
    return "Belirsiz cihaz"


_last_magnetic_analysis: dict[str, Any] | None = None


def set_last_magnetic_analysis(analysis: dict[str, Any]) -> None:
    global _last_magnetic_analysis
    _last_magnetic_analysis = dict(analysis or {})


def get_last_magnetic_analysis() -> dict[str, Any] | None:
    return _last_magnetic_analysis


def should_recommend_thermal(analysis: dict[str, Any]) -> bool:
    # ELIC thermal cross-checks are meaningful only after magnetic mode is
    # explicitly identified; unknown HUD state must never imply a sensor action.
    if analysis.get("active_sensor") != "magnetic":
        return False

    try:
        from actions.elic_inference import infer_scene, should_recommend_thermal_from_inference
        inference = analysis.get("inference")
        if not inference or not inference.get("hypotheses"):
            inference = infer_scene(analysis)
        if should_recommend_thermal_from_inference(inference):
            return True
    except Exception:
        pass

    stats = analysis.get("heatmap_stats") or {}
    void_p = float(stats.get("void_pct", 0) or 0)
    metal_p = float(stats.get("metal_pct", 0) or 0)
    wall_p = float(stats.get("wall_pct", 0) or 0)
    relations = analysis.get("spatial_relations") or []
    if any(r.get("type") in ("metal_in_void", "void_with_wall") for r in relations):
        return True
    if void_p >= 2.0 or wall_p >= 1.5:
        return True
    strongest = analysis.get("strongest_anomaly") or {}
    if strongest.get("type") in ("void", "wall"):
        return True
    if void_p >= 1.0 and metal_p < 5:
        return True
    dominant = analysis.get("dominant_signals") or []
    return any(sig.get("type") in ("void", "wall") for sig in dominant)


def sensor_switch_instruction(target: str) -> str:
    target = (target or "thermal").strip().lower()
    if target == "thermal":
        return (
            "Manyetik tespitte bosluk veya belirsiz sinyal var. "
            "Dogrulama icin ELIC'te termal sensore gecin, sonra 'termal ekrani yorumla' deyin."
        )
    return "Manyetik moda geri donebilirsiniz. 'Ekrani yorumla' diyerek devam edin."


def recommend_sensor_switch(target: str = "thermal") -> str:
    analysis = get_last_magnetic_analysis()
    if target == "thermal":
        if not analysis or analysis.get("active_sensor") != "magnetic":
            return "Termal geçiş önerisi veremiyorum: önce Proton ELIC manyetik modu ve ekran durumu doğrulanmalı."
        if not should_recommend_thermal(analysis):
            return "Mevcut manyetik analiz güçlü termal doğrulama gereksinimi göstermiyor; karar operatöre ait."
        return sensor_switch_instruction("thermal")
    return sensor_switch_instruction("magnetic")


def compare_magnetic_thermal(mag: dict[str, Any], thermal: dict[str, Any]) -> str:
    mag_stats = mag.get("heatmap_stats") or {}
    th_stats = thermal.get("heatmap_stats") or {}
    mag_void = float(mag_stats.get("void_pct", 0) or 0)
    th_void = float(th_stats.get("void_pct", 0) or 0)
    mag_metal = float(mag_stats.get("metal_pct", 0) or 0)
    mag_wall = float(mag_stats.get("wall_pct", 0) or 0)
    mag_region = (mag.get("strongest_anomaly") or {}).get("region", "")
    th_region = (thermal.get("strongest_anomaly") or {}).get("region", "")
    mag_relations = mag.get("spatial_relations") or []
    metal_in_void = any(r.get("type") == "metal_in_void" for r in mag_relations)

    parts = ["Capraz dogrulama sonucu:"]
    if mag_void >= 1 or th_void >= 1:
        if mag_void >= 1 and th_void >= 0.5:
            parts.append("Termal goruntu manyetik bosluk tespitini destekliyor.")
            confidence = "yuksek"
        elif mag_void >= 1 and th_void < 0.5:
            parts.append("Termal goruntu boslugu netlestirmiyor; dikkatli yorumlayin.")
            confidence = "orta"
        else:
            parts.append("Termal ve manyetik sinyaller kismen uyumlu.")
            confidence = "orta"
    else:
        parts.append("Belirgin bosluk sinyali yok; zemin/agirlik normal gorunuyor.")
        confidence = "dusuk"

    if metal_in_void:
        parts.append(f"Manyetikte bosluk ici metal adayi vardi (metal %{mag_metal:.1f}, void %{mag_void:.1f}).")
    if mag_wall >= 1:
        parts.append(f"Manyetikte duvar/sert kenar izi: %{mag_wall:.1f}.")
    if mag_region and th_region:
        if mag_region == th_region:
            parts.append(f"Her iki sensörde de bolge ortusuyor: {mag_region}.")
        else:
            parts.append(f"Manyetik bolge {mag_region}, termal bolge {th_region}.")
    mag_depth = mag.get("depth_m")
    th_depth = thermal.get("depth_m")
    if mag_depth is not None:
        parts.append(f"Lazer noktasi (manyetik) derinlik: {float(mag_depth):.2f} m.")
    if th_depth is not None and th_depth != mag_depth:
        parts.append(f"Termal okuma derinligi: {float(th_depth):.2f} m.")
    parts.append(f"Bosluk adayi guveni: {confidence}.")
    return " ".join(parts)


def verify_with_thermal(thermal_analysis: dict[str, Any]) -> str:
    mag = get_last_magnetic_analysis()
    if not mag:
        return "Once manyetik modda ekran analizi yapilmadi. 'Ekrani yorumla' deyip ardindan termal moda gecin."
    if mag.get("active_sensor") != "magnetic":
        return "Önceki analizde manyetik sensör modu doğrulanmadı; çapraz doğrulama yapılmadı."
    if thermal_analysis.get("active_sensor") != "thermal":
        return "Ekran hala manyetik modda gorunuyor. ELIC'te termal sensore gecip tekrar deneyin."
    return compare_magnetic_thermal(mag, thermal_analysis)


# ÜRÜN ÇALIŞMA ZAMANI: DTA yalnız VOTEX / CANLI 3D ile çalışır. Yukarıdaki ELIC
# profili ve ELIC araç yetenekleri geriye dönük profil sözleşmeleri için tanımlı
# kalır; modele BİLDİRİLMEZ ve çalışma zamanında YÜRÜTÜLMEZ.
RUNTIME_DEVICE_PROFILE = DEVICE_PROFILE_ARTEMIS_LEGACY3DMAG
# ELIC'e özel yetenek adları; runtime bildirim kümesinden çıkarılır.
# analyze_screen, analyze_elic_screen'in aliasıdır ve yetenek tablosunda kayıtlıdır.
ELIC_RUNTIME_TOOLS = frozenset({
    "analyze_elic_screen",
    "analyze_screen",
    "analyze_workspace_screens",
    "export_elic_case",
    "recommend_sensor_switch",
    "verify_with_thermal",
})
RUNTIME_TOOL_NAMES = allowed_device_tools(RUNTIME_DEVICE_PROFILE) - ELIC_RUNTIME_TOOLS
