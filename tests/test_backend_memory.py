"""Pure-Python tests for the plugin-owned memory and host adapters."""

from __future__ import annotations

import asyncio
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.companion import Companion
from backend.host_messages import AnnounceConfig, HostMessenger
from backend.memory import REL_STAGE_NAMES, TabiMemory
from backend.persona import DEFAULT_PERSONA, PersonaReader
from backend.session import session_storage_id
from backend.state_store import JsonStateStore


class MemoryTests(unittest.TestCase):
    def test_record_updates_needs_relationship_and_facts(self) -> None:
        memory = TabiMemory.create(now=1000)
        memory.record("pet", "在湖边摸了摸猫娘", ["pet", "lake"], now=1000)
        self.assertGreater(memory.relationship["intimacy"], 5)
        self.assertGreater(memory.needs["mood"], 70)
        self.assertEqual(memory.context_facts(1), ["在湖边摸了摸猫娘"])
        snapshot = memory.snapshot()
        self.assertEqual(snapshot["relationship_stage_name"], REL_STAGE_NAMES[0])

    def test_offline_decay_is_capped_and_keeps_plugin_state(self) -> None:
        memory = TabiMemory.create(now=1000)
        elapsed = memory.decay(1000 + 30 * 86400)
        self.assertEqual(elapsed, 7 * 86400)
        self.assertGreaterEqual(memory.needs["hunger"], 0)
        self.assertEqual(memory.needs["hunger"], 0)

    def test_stage_reaches_bond_names(self) -> None:
        memory = TabiMemory.create(now=1000)
        memory.relationship["intimacy"] = 80
        self.assertEqual(memory.relationship_stage(), 4)
        self.assertEqual(memory.snapshot()["relationship_stage_name"], "羁绊")


class PersonaTests(unittest.TestCase):
    def test_reads_only_host_character_config(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            config_dir = root / "config" / "characters"
            config_dir.mkdir(parents=True)
            (config_dir / "zh-CN.json").write_text(json.dumps({
                "主人": {"昵称": "阿雪"},
                "当前猫娘": "灵",
                "猫娘": {
                    "灵": {
                        "昵称": "灵",
                        "核心特质": ["温柔", "好奇"],
                        "一句话台词": "别担心，我在。",
                        "行为特点": {"喜欢": "看湖"},
                        "厌恶": ["吵闹"],
                        "自称": "我",
                    }
                },
            }, ensure_ascii=False), encoding="utf-8")
            persona = PersonaReader(root, character_name="灵").read(force=True)
            self.assertEqual(persona.name, "灵")
            self.assertEqual(persona.user_call, "阿雪")
            self.assertEqual(persona.traits, ["温柔", "好奇"])
            self.assertIn("看湖", persona.habits.values())

    def test_missing_config_falls_back(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            persona = PersonaReader(Path(tmp) / "empty").read(force=True)
            self.assertEqual(persona.name, DEFAULT_PERSONA.name)


class CompanionTests(unittest.TestCase):
    def test_context_is_facts_not_fixed_catgirl_dialogue(self) -> None:
        memory = TabiMemory.create(now=1000)
        memory.record("shared_meal", "和主人在小屋吃了面包", ["meal"], now=1000)
        companion = Companion(DEFAULT_PERSONA, memory)
        text = companion.context_for_host("刚一起吃完晚饭")
        self.assertIn(DEFAULT_PERSONA.name, text)
        self.assertIn("和主人在小屋吃了面包", text)
        self.assertIn("请用当前角色口吻", text)
        self.assertNotIn("宿主记忆已", text)


class StoreTests(unittest.TestCase):
    def test_round_trip_and_session_isolation(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            store = JsonStateStore(tmp)
            store.save("chat:u1", {"value": 1})
            self.assertEqual(store.load("chat:u1"), {"value": 1})
            self.assertEqual(store.load("chat:u2", {"fallback": True}), {"fallback": True})
            self.assertTrue(store.path_for("chat:u1").name.endswith(".json"))

    def test_corrupt_state_is_backed_up(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            store = JsonStateStore(tmp)
            path = store.path_for("chat:u1")
            path.write_text("{broken", encoding="utf-8")
            self.assertEqual(store.load("chat:u1", {"fallback": True}), {"fallback": True})
            self.assertTrue(list(Path(tmp).glob(f"{path.stem}.corrupt-*{path.suffix}")))
            self.assertFalse(path.exists())


class SessionTests(unittest.TestCase):
    def test_session_id(self) -> None:
        self.assertEqual(session_storage_id({"user_id": "u1", "channel": "chat"}), "chat:u1")
        self.assertEqual(session_storage_id({}), "default")


class FakePlugin:
    logger = None

    def __init__(self) -> None:
        self.calls: list[dict] = []

    def push_message(self, **kwargs):
        self.calls.append(kwargs)
        return {"submitted": True}


class MessengerTests(unittest.TestCase):
    def test_push_uses_official_message_shape_and_cooldown(self) -> None:
        plugin = FakePlugin()
        memory = TabiMemory.create(now=1000)
        messenger = HostMessenger(AnnounceConfig(enabled=True, cooldown_s=120))
        first = asyncio.run(messenger.announce(plugin, memory, "事实", now=1000))
        self.assertTrue(first["submitted"])
        self.assertEqual(plugin.calls[0]["source"], "neko_tabi")
        self.assertEqual(plugin.calls[0]["visibility"], [])
        self.assertEqual(plugin.calls[0]["ai_behavior"], "read")
        second = asyncio.run(messenger.announce(plugin, memory, "事实", now=1010))
        self.assertFalse(second["submitted"])
        self.assertEqual(second["reason"], "cooldown")


if __name__ == "__main__":
    unittest.main()
