"""Host SDK entry for Nekotabi: plugin-owned memory, persona and message bridge."""

from __future__ import annotations

import re
import time
from pathlib import Path
from typing import Any, Mapping

from plugin.sdk.plugin import (
    Err,
    NekoPluginBase,
    Ok,
    SdkError,
    lifecycle,
    message,
    neko_plugin,
    plugin_entry,
    ui,
)

from .companion import Companion
from .host_messages import AnnounceConfig, HostMessenger
from .life_diary import LifeDiary, parse_event
from .memory import TabiMemory
from .persona import PersonaReader
from .session import session_storage_id
from .state_store import JsonStateStore

SIGNIFICANT_EVENTS = {
    "first_home",
    "relationship_stage",
    "promise_kept",
    "achievement",
    "offline_return",
}


def _section(config: Mapping[str, Any] | None) -> Mapping[str, Any]:
    raw = dict(config or {})
    section = raw.get("neko_tabi")
    return section if isinstance(section, Mapping) else raw


def _bool(value: Any, default: bool) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() not in {"0", "false", "no", "off", ""}
    return default


def _float(value: Any, default: float, low: float, high: float) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return default
    return max(low, min(high, number))


def _text(value: Any, limit: int = 240) -> str:
    return " ".join(str(value or "").split())[:limit]


@neko_plugin
class NekoTabiPlugin(NekoPluginBase):
    """Nekotabi 猫旅 — frontend world plus plugin-owned companion memory."""

    def __init__(self, ctx: Any) -> None:
        super().__init__(ctx)
        self.logger = self.enable_file_logging(log_level="INFO")
        self._store: JsonStateStore | None = None
        self._diary: LifeDiary | None = None
        self._persona: PersonaReader | None = None
        self._messenger: HostMessenger | None = None
        self._settings: dict[str, Any] = {}
        self._memories: dict[str, TabiMemory] = {}
        self._last_chat_save = 0.0

    @lifecycle(id="startup")
    async def startup(self, **_) -> Any:
        try:
            try:
                config = await self.config.dump()
            except Exception:
                config = {}
            section = _section(config)
            self._settings = {
                "character_name": _text(section.get("character_name"), 80),
                "host_root": _text(section.get("host_root"), 400),
                "announce_enabled": _bool(section.get("announce_enabled", True), True),
                "announce_cooldown_s": _float(section.get("announce_cooldown_s", 120), 120, 15, 3600),
                "announce_behavior": _text(section.get("announce_behavior", "read"), 16) or "read",
            }
            root = Path(self.config_dir)
            self._persona = PersonaReader(
                root,
                character_name=self._settings["character_name"],
                host_root=self._settings["host_root"] or None,
            )
            try:
                memory_root = Path(self.data_path("memory"))
            except Exception:
                memory_root = root / "data" / "memory"
                self._diary = None
            else:
                try:
                    self._diary = LifeDiary(memory_root)
                except OSError:
                    self._diary = None
                    self.logger.warning("neko_tabi life diary unavailable")
            self._store = JsonStateStore(memory_root)
            self._messenger = HostMessenger(AnnounceConfig(
                enabled=bool(self._settings["announce_enabled"]),
                cooldown_s=float(self._settings["announce_cooldown_s"]),
            ))
            index = root / "dist" / "index.html"
            if index.is_file():
                versioned = re.search(r'<base href="\./app-[0-9a-f]{16}/">', index.read_text(encoding="utf-8"))
                self.register_static_ui(
                    "dist",
                    index_file="index.html",
                    cache_control="public, max-age=31536000, immutable" if versioned else "no-cache",
                )
            else:
                self.logger.warning("neko_tabi: dist/index.html missing; run node build.mjs before packaging")
            persona = self._persona.read()
            return Ok({
                "status": "ready",
                "persona": persona.name,
                "persona_source": persona.source,
                "memory_backend": "plugin-data",
            })
        except Exception as exc:  # noqa: BLE001 - host startup boundary
            self.logger.exception("neko_tabi startup failed")
            return Err(SdkError(f"猫旅启动失败: {exc}"))

    @lifecycle(id="shutdown")
    async def shutdown(self, **_) -> Any:
        self._save_all()
        return Ok({"status": "shutdown"})

    def _session_id(self, context: Mapping[str, Any] | None = None) -> str:
        host_ctx = getattr(self.ctx, "_host_ctx", None) or self.ctx
        return session_storage_id(context, host_ctx)

    def _memory(self, session_id: str, now: float | None = None) -> TabiMemory:
        stamp = float(now if now is not None else time.time())
        memory = self._memories.get(session_id)
        if memory is not None:
            memory.decay(stamp)
            return memory
        raw = self._store.load(session_id, {}) if self._store is not None else {}
        try:
            memory = TabiMemory.from_dict(raw) if raw else TabiMemory.create(stamp)
        except Exception:
            memory = TabiMemory.create(stamp)
        if raw:
            memory.decay(stamp)
        self._memories[session_id] = memory
        return memory

    def _companion(self, session_id: str) -> Companion:
        persona = self._persona.read() if self._persona is not None else None
        if persona is None:
            from .persona import DEFAULT_PERSONA
            persona = DEFAULT_PERSONA
        return Companion(persona, self._memory(session_id))

    def _save(self, session_id: str) -> None:
        if self._store is None or session_id not in self._memories:
            return
        try:
            self._store.save(session_id, self._memories[session_id].to_dict())
        except OSError as exc:
            self.logger.warning("neko_tabi memory save failed: %s", exc)

    def _save_all(self) -> None:
        for session_id in list(self._memories):
            self._save(session_id)

    def _snapshot(self, context: Mapping[str, Any] | None = None) -> dict[str, Any]:
        session_id = self._session_id(context)
        return self._companion(session_id).snapshot()

    @ui.context(id="dashboard")
    async def context_dashboard(self, _ctx: dict[str, Any] | None = None) -> dict[str, Any]:
        try:
            return self._snapshot(_ctx)
        except Exception:
            return {
                "needs": {}, "relationship": {}, "relationship_stage": 0,
                "relationship_stage_name": "初识", "emotions": {}, "recent": [], "facts": [],
            }

    @plugin_entry(
        id="neko_tabi_state",
        name="猫旅状态",
        description="读取猫旅插件的猫娘需求、情绪、关系和最近记录。",
        input_schema={"type": "object", "properties": {}},
        metadata={"agent_hidden": True},
    )
    async def entry_state(self, _ctx: dict[str, Any] | None = None, **_) -> Any:
        try:
            return Ok(self._snapshot(_ctx))
        except Exception as exc:  # noqa: BLE001
            return Err(SdkError(f"猫旅状态读取失败: {exc}"))

    @plugin_entry(
        id="neko_tabi_event",
        name="记录猫旅事件",
        description="把游戏内发生的事件写入插件自己的记忆与情绪；只记录事实，不写宿主记忆。",
        input_schema={
            "type": "object",
            "properties": {
                "kind": {"type": "string", "description": "事件类型，如 pet、shared_meal、relationship_stage"},
                "text": {"type": "string", "description": "可公开的事实描述"},
                "tags": {"type": "array", "items": {"type": "string"}},
                "intensity": {"type": "number", "minimum": 0, "maximum": 1},
                "announce": {"type": "boolean", "description": "是否允许通过 push_message 注入事实上下文"},
            },
            "required": ["kind"],
        },
        metadata={"agent_hidden": True},
    )
    async def entry_event(
        self,
        kind: str = "",
        text: str = "",
        tags: list[str] | None = None,
        intensity: float = 0.5,
        announce: bool | None = None,
        _ctx: dict[str, Any] | None = None,
        **_,
    ) -> Any:
        kind = _text(kind, 40)
        if not kind:
            return Err(SdkError("缺少事件类型"))
        session_id = self._session_id(_ctx)
        if kind == "life_diary":
            try:
                event = parse_event(text)
            except ValueError:
                return Err(SdkError("invalid_life_diary_event"))
            if self._diary is None:
                return Err(SdkError("life_diary_unavailable"))
            try:
                return Ok(self._diary.record(session_id, event))
            except (OSError, ValueError, RecursionError):
                self.logger.warning("neko_tabi life diary save failed")
                return Err(SdkError("life_diary_save_failed"))
        memory = self._memory(session_id)
        memory.record(kind, text, tags or [], intensity=_float(intensity, 0.5, 0, 1))
        default_announce = kind in SIGNIFICANT_EVENTS
        should_announce = _bool(announce, default_announce) if announce is not None else default_announce
        pushed = {"submitted": False, "reason": "not_requested"}
        if should_announce and self._messenger is not None:
            companion = self._companion(session_id)
            pushed = await self._messenger.announce(
                self,
                memory,
                companion.context_for_host(text),
                behavior=self._settings.get("announce_behavior", "read"),
            )
        self._save(session_id)
        return Ok({"state": self._companion(session_id).snapshot(), "announce": pushed})

    @plugin_entry(
        id="neko_tabi_recall",
        name="回忆猫旅",
        description="读取插件自己的猫旅事实、关系和最近事件；不读取宿主记忆或对话。",
        input_schema={
            "type": "object",
            "properties": {
                "limit": {"type": "integer", "minimum": 1, "maximum": 20},
            },
        },
        llm_result_fields=["summary"],
    )
    async def entry_recall(
        self,
        limit: int = 6,
        _ctx: dict[str, Any] | None = None,
        **_,
    ) -> Any:
        session_id = self._session_id(_ctx)
        companion = self._companion(session_id)
        memory = companion.memory
        count = int(max(1, min(20, limit or 6)))
        facts = memory.context_facts(count)
        summary = companion.context_for_host("", limit=count)
        return Ok({
            "summary": summary,
            "facts": facts,
            "recent": [
                {"kind": item.get("kind"), "text": item.get("text"), "at": item.get("at")}
                for item in memory.recent[-count:]
            ],
            "relationship": memory.snapshot()["relationship"],
            "relationship_stage": memory.relationship_stage(),
        })

    @message(id="chat_activity", source="chat")
    async def on_chat_activity(self, _ctx: dict[str, Any] | None = None, **_) -> Any:
        """Refresh activity time; deliberately do not store chat text."""
        session_id = self._session_id(_ctx)
        memory = self._memory(session_id)
        memory.mark_owner_activity()
        now = time.time()
        if now - self._last_chat_save >= 60:
            self._last_chat_save = now
            self._save(session_id)
        return Ok({"status": "observed"})
