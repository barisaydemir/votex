"""Device profile memory stays isolated without destructive migration of old facts."""

from __future__ import annotations

from memory import memory_manager


def test_profile_memory_is_namespaced_and_legacy_memory_is_preserved(tmp_path, monkeypatch):
    memory_file = tmp_path / "memory.json"
    monkeypatch.setattr(memory_manager, "MEMORY_FILE", memory_file)
    memory_manager.update_memory({"preferences": {"voice": {"value": "legacy"}}})

    memory_manager.update_profile_memory("artemis_legacy3dmag", {"notes": {"grid": {"value": "Legacy saha"}}})
    memory_manager.update_profile_memory("proton_elic", {"notes": {"sensor": {"value": "ELIC manyetik"}}})

    assert memory_manager.load_profile_memory("artemis_legacy3dmag") == {
        "notes": {"grid": {"value": "Legacy saha"}}
    }
    assert memory_manager.load_profile_memory("proton_elic") == {
        "notes": {"sensor": {"value": "ELIC manyetik"}}
    }
    assert "preferences" in memory_manager.load_memory()
    assert memory_manager.load_profile_memory("other") == {}


def test_profile_delete_does_not_touch_another_profile_or_global_memory(tmp_path, monkeypatch):
    memory_file = tmp_path / "memory.json"
    monkeypatch.setattr(memory_manager, "MEMORY_FILE", memory_file)
    memory_manager.update_memory({"notes": {"shared": {"value": "keep"}}})
    memory_manager.update_profile_memory("artemis_legacy3dmag", {"notes": {"case": {"value": "remove"}}})
    memory_manager.update_profile_memory("proton_elic", {"notes": {"case": {"value": "preserve"}}})

    result = memory_manager.delete_profile_memory("artemis_legacy3dmag", "notes", "case")
    assert "kaldırıldı" in result
    assert not memory_manager.load_profile_memory("artemis_legacy3dmag")
    assert memory_manager.load_profile_memory("proton_elic")["notes"]["case"]["value"] == "preserve"
    assert memory_manager.load_memory()["notes"]["shared"]["value"] == "keep"
