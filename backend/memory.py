"""Plugin-owned facts, needs, relationship and event history."""

from __future__ import annotations

import hashlib
import time
from dataclasses import dataclass, field
from typing import Any, Iterable, Mapping

from .emotion import Mood

NEED_KEYS = ("hunger", "energy", "mood", "social", "hygiene")
REL_KEYS = ("trust", "intimacy", "bond")
REL_STAGE_NAMES = ("初识", "熟悉", "亲近", "依赖", "羁绊")
MAX_RECENT = 40
MAX_FACTS = 80
MAX_OFFLINE_SECONDS = 7 * 86400

NEED_DECAY_PER_SECOND = {
    "hunger": 0.0016,
    "energy": 0.0012,
    "mood": 0.0008,
    "hygiene": 0.0009,
    "social": 0.0007,
}

RELATIONSHIP_EFFECTS = {
    "pet": {"intimacy": 1.0, "trust": 0.5, "bond": 0.5},
    "gift": {"intimacy": 1.0, "trust": 0.3, "bond": 0.4},
    "shared_meal": {"intimacy": 0.5, "trust": 0.25, "bond": 0.3},
    "walk_together": {"intimacy": 1.0, "trust": 0.4, "bond": 0.6},
    "together": {"intimacy": 0.5, "trust": 0.2, "bond": 0.3},
    "promise_kept": {"trust": 1.2, "bond": 0.8},
    "promise_broken": {"trust": -2.0, "bond": -0.8},
    "achievement": {"trust": 1.0, "bond": 2.0},
    "first_home": {"trust": 1.0, "bond": 2.0},
    "relationship_stage": {"bond": 2.0},
    "discovery": {"trust": 0.2, "bond": 0.5},
    "catgirl_guide": {"trust": 0.2, "bond": 0.3},
    "teleport_unlock": {"bond": 0.2},
    "homestead_unpack": {"bond": 0.3},
}

NEED_EFFECTS = {
    "pet": {"mood": 3, "social": 5},
    "gift": {"mood": 4},
    "shared_meal": {"hunger": 18, "social": 6, "mood": 4},
    "eat": {"hunger": 20, "mood": 2},
    "sleep": {"energy": 25},
    "bath": {"hygiene": 30},
    "play": {"mood": 5, "energy": -3},
    "walk_together": {"mood": 4, "energy": -2},
    "owner_spoke": {"social": 2},
}

EMOTION_EFFECTS = {
    "pet": (("excitement", 0.35), ("curiosity", 0.2)),
    "gift": (("excitement", 0.45),),
    "shared_meal": (("excitement", 0.3), ("curiosity", 0.2)),
    "walk_together": (("excitement", 0.3), ("curiosity", 0.25)),
    "play": (("excitement", 0.6), ("curiosity", 0.3)),
    "promise_kept": (("proud", 0.5), ("excitement", 0.25)),
    "promise_broken": (("upset", 0.6),),
    "achievement": (("proud", 0.7), ("excitement", 0.4)),
    "first_home": (("excitement", 0.6), ("proud", 0.4)),
    "relationship_stage": (("proud", 0.5), ("excitement", 0.3)),
    "discovery": (("curiosity", 0.25), ("excitement", 0.2)),
    "catgirl_guide": (("curiosity", 0.2), ("excitement", 0.15)),
    "teleport_unlock": (("curiosity", 0.15),),
    "teleport_use": (("excitement", 0.1),),
    "offline_return": (("curiosity", 0.35), ("sleepy", 0.2)),
    "owner_spoke": (("curiosity", 0.2),),
    "negative": (("upset", 0.7),),
}


def _clamp(value: Any, low: float = 0.0, high: float = 100.0) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        number = low
    return max(low, min(high, number))


def _int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _fact_id(kind: str, text: str) -> str:
    return hashlib.sha1(f"{kind}|{text}".encode("utf-8")).hexdigest()[:12]


@dataclass
class TabiMemory:
    version: int = 1
    created_at: float = field(default_factory=time.time)
    last_seen_at: float = 0.0
    last_announce_at: float = 0.0
    needs: dict[str, float] = field(default_factory=lambda: {
        "hunger": 70.0, "energy": 80.0, "mood": 70.0, "hygiene": 80.0, "social": 60.0,
    })
    relationship: dict[str, float] = field(default_factory=lambda: {
        "trust": 10.0, "intimacy": 5.0, "bond": 5.0,
    })
    emotions: Mood = field(default_factory=Mood)
    facts: list[dict[str, Any]] = field(default_factory=list)
    recent: list[dict[str, Any]] = field(default_factory=list)
    counters: dict[str, int] = field(default_factory=dict)

    @classmethod
    def create(cls, now: float | None = None) -> "TabiMemory":
        stamp = float(now if now is not None else time.time())
        return cls(created_at=stamp, last_seen_at=stamp)

    @classmethod
    def from_dict(cls, data: Mapping[str, Any] | None) -> "TabiMemory":
        raw = dict(data or {})
        memory = cls.create()
        memory.version = max(1, _int(raw.get("version"), 1))
        memory.created_at = float(raw.get("created_at") or memory.created_at)
        memory.last_seen_at = float(raw.get("last_seen_at") or 0.0)
        memory.last_announce_at = float(raw.get("last_announce_at") or 0.0)
        needs_raw = raw.get("needs") if isinstance(raw.get("needs"), Mapping) else {}
        rel_raw = raw.get("relationship") if isinstance(raw.get("relationship"), Mapping) else {}
        counters_raw = raw.get("counters") if isinstance(raw.get("counters"), Mapping) else {}
        memory.needs = {
            key: _clamp(needs_raw.get(key, memory.needs[key]))
            for key in NEED_KEYS
        }
        memory.relationship = {
            key: _clamp(rel_raw.get(key, memory.relationship[key]))
            for key in REL_KEYS
        }
        memory.emotions = Mood(raw.get("emotions"))
        memory.facts = [
            fact for fact in (raw.get("facts") if isinstance(raw.get("facts"), list) else [])
            if isinstance(fact, Mapping) and isinstance(fact.get("text"), str) and fact.get("text").strip()
        ][-MAX_FACTS:]
        memory.recent = [
            event for event in (raw.get("recent") if isinstance(raw.get("recent"), list) else [])
            if isinstance(event, Mapping) and isinstance(event.get("kind"), str)
        ][-MAX_RECENT:]
        memory.counters = {
            str(key): max(0, _int(value))
            for key, value in counters_raw.items()
        }
        return memory

    def to_dict(self) -> dict[str, Any]:
        return {
            "version": self.version,
            "created_at": self.created_at,
            "last_seen_at": self.last_seen_at,
            "last_announce_at": self.last_announce_at,
            "needs": {key: round(value, 2) for key, value in self.needs.items()},
            "relationship": {key: round(value, 2) for key, value in self.relationship.items()},
            "emotions": self.emotions.snapshot(),
            "facts": list(self.facts),
            "recent": list(self.recent),
            "counters": dict(self.counters),
        }

    def decay(self, now: float | None = None) -> float:
        stamp = float(now if now is not None else time.time())
        if self.last_seen_at <= 0:
            self.last_seen_at = stamp
            return 0.0
        elapsed = min(MAX_OFFLINE_SECONDS, max(0.0, stamp - self.last_seen_at))
        for key, rate in NEED_DECAY_PER_SECOND.items():
            self.needs[key] = _clamp(self.needs[key] - rate * elapsed)
        self.emotions.decay(elapsed)
        self.last_seen_at = stamp
        return elapsed

    def record(
        self,
        kind: str,
        text: str = "",
        tags: Iterable[str] | None = None,
        *,
        now: float | None = None,
        intensity: float = 0.5,
    ) -> dict[str, Any]:
        stamp = float(now if now is not None else time.time())
        kind = str(kind or "event")
        clean_text = " ".join(str(text or "").split())[:240]
        tag_list = [str(tag)[:24] for tag in (tags or []) if str(tag).strip()]
        event = {"kind": kind, "text": clean_text, "tags": tag_list, "at": stamp}
        self.recent.append(event)
        self.recent = self.recent[-MAX_RECENT:]
        self.counters[kind] = self.counters.get(kind, 0) + 1
        self._apply_relationship(kind)
        self._apply_needs(kind)
        for emotion, value in EMOTION_EFFECTS.get(kind, ()):
            self.emotions.trigger(emotion, value * max(0.2, min(1.0, intensity * 2)))
        if clean_text:
            self.add_fact(clean_text, tag_list or [kind], kind=kind, now=stamp)
        self.last_seen_at = max(self.last_seen_at, stamp)
        return event

    def add_fact(self, text: str, tags: Iterable[str] | None, *, kind: str = "fact", now: float | None = None) -> dict[str, Any]:
        stamp = float(now if now is not None else time.time())
        clean = " ".join(str(text).split())[:240]
        fact_id = _fact_id(kind, clean)
        tag_list = [str(tag)[:24] for tag in (tags or []) if str(tag).strip()]
        for fact in self.facts:
            if fact.get("id") == fact_id:
                fact["updated_at"] = stamp
                fact["weight"] = round(min(3.0, float(fact.get("weight", 1.0)) + 0.25), 2)
                fact["tags"] = sorted(set(fact.get("tags") or []) | set(tag_list))
                return fact
        fact = {
            "id": fact_id, "kind": kind, "text": clean,
            "tags": sorted(set(tag_list)), "weight": 1.0,
            "created_at": stamp, "updated_at": stamp,
        }
        self.facts.append(fact)
        if len(self.facts) > MAX_FACTS:
            self.facts.sort(key=lambda item: (float(item.get("weight", 0)), float(item.get("updated_at", 0))))
            self.facts = self.facts[-MAX_FACTS:]
        return fact

    def context_facts(self, limit: int = 6) -> list[str]:
        ordered = sorted(
            self.facts,
            key=lambda item: (float(item.get("weight", 0)), float(item.get("updated_at", 0))),
            reverse=True,
        )
        out: list[str] = []
        for fact in ordered:
            text = str(fact.get("text") or "").strip()
            if text and text not in out:
                out.append(text)
            if len(out) >= max(1, limit):
                break
        return out

    def relationship_stage(self) -> int:
        value = self.relationship.get("intimacy", 0.0)
        if value >= 75:
            return 4
        if value >= 50:
            return 3
        if value >= 25:
            return 2
        if value >= 10:
            return 1
        return 0

    def mark_owner_activity(self, now: float | None = None) -> None:
        stamp = float(now if now is not None else time.time())
        self.last_seen_at = max(self.last_seen_at, stamp)
        self.needs["social"] = _clamp(self.needs["social"] + 0.5)
        self.emotions.trigger("curiosity", 0.1)

    def _apply_relationship(self, kind: str) -> None:
        for key, delta in RELATIONSHIP_EFFECTS.get(kind, {}).items():
            self.relationship[key] = _clamp(self.relationship[key] + delta)

    def _apply_needs(self, kind: str) -> None:
        for key, delta in NEED_EFFECTS.get(kind, {}).items():
            self.needs[key] = _clamp(self.needs[key] + delta)

    def snapshot(self) -> dict[str, Any]:
        stage = self.relationship_stage()
        return {
            "needs": {key: round(value) for key, value in self.needs.items()},
            "relationship": {key: round(value, 1) for key, value in self.relationship.items()},
            "relationship_stage": stage,
            "relationship_stage_name": REL_STAGE_NAMES[stage],
            "emotions": self.emotions.snapshot(),
            "primary_emotion": self.emotions.primary(),
            "recent": [
                {"kind": item.get("kind"), "text": item.get("text"), "at": item.get("at")}
                for item in self.recent[-6:]
            ],
            "facts": self.context_facts(8),
            "counters": dict(self.counters),
            "last_seen_at": self.last_seen_at,
        }
