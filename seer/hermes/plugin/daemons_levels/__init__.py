"""daemons_levels (C-745): the hub client, the level rules, and the door (pre_gateway_dispatch: strangers held as
requests, Hermes's allow-list following the hub, sessions ended on a change of type) and the tool gate
(pre_tool_call: every tool a texter's level does not allow refused, and a type's dailyLimit of creative jobs kept), and
the media guard (transform_llm_output, transform_tool_result: a guest's reply sends only the creative skills' files)."""
from __future__ import annotations

import logging

from .door import Door, _NoHub, default_seen_path, owner_handles
from .gate import DailyCount, Gate, default_counts_path
from .hub import Hub, keyfile_path, load_config
from .levels import allowed
from .media import MediaGuard

__all__ = ["Hub", "Door", "Gate", "load_config", "allowed", "register", "preload_pools"]

POOLS = "daemons_pools"
log = logging.getLogger("daemons_levels")

_DOOR: Door | None = None
_GATE: Gate | None = None
_MEDIA: MediaGuard | None = None


def register(ctx) -> None:
    """Put the door on pre_gateway_dispatch, the gate on pre_tool_call and the media guard on transform_llm_output
    and transform_tool_result. One Door (and one Hub) per process, which
    the gate shares -- one cache, one breaker; the door's sync thread starts with the first text the gateway passes
    it, so a CLI session that loads plugins never touches the allow-list."""
    global _DOOR, _GATE, _MEDIA
    if _DOOR is None:
        cfg = load_config()
        if cfg is None:
            log.warning("daemons_levels: no hub key (%s missing, unreadable or without a token): every guest is "
                        "refused until the hub is paired", keyfile_path())
        hub = Hub(*cfg) if cfg else _NoHub()
        _DOOR = Door(hub, seen_path=default_seen_path(), owners=owner_handles())
        _DOOR.autostart = True
    if _GATE is None or _GATE.door is not _DOOR:
        _GATE = Gate(_DOOR, counts=DailyCount(default_counts_path()))
    if _MEDIA is None or _MEDIA.gate is not _GATE:
        _MEDIA = MediaGuard(_GATE)
    ctx.register_hook("pre_gateway_dispatch", _DOOR.on_dispatch)
    ctx.register_hook("pre_tool_call", _GATE.on_pre_tool_call)
    ctx.register_hook("transform_llm_output", _MEDIA.on_transform_llm_output)
    ctx.register_hook("transform_tool_result", _MEDIA.on_transform_tool_result)
    preload_pools()


def preload_pools():
    """Import daemons_pools once, now, through Hermes's own memory-provider loader (C-746). That loader puts a module
    in sys.modules before running it, so two chats whose agents are built at once could find it half-loaded and get
    no provider (the spike, docs/HERMES.md 8 step 0); loaded here, at plugin discovery, every later load finds it
    whole. Returns the provider it made (thrown away), or None -- not inside Hermes, not installed, or an error."""
    try:
        from plugins.memory import load_memory_provider
        return load_memory_provider(POOLS)
    except Exception:
        return None
