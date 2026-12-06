"""daemons_levels (C-745): the hub client, the level rules, and the door (pre_gateway_dispatch: strangers held as
requests, Hermes's allow-list following the hub, sessions ended on a change of type). The tool gate (Task 5) is
registered here when it is added."""
from __future__ import annotations

from .door import Door, _NoHub, default_seen_path, owner_handles
from .hub import Hub, load_config
from .levels import allowed

__all__ = ["Hub", "Door", "load_config", "allowed", "register"]

_DOOR: Door | None = None


def register(ctx) -> None:
    """Put the door on pre_gateway_dispatch. One Door (and one Hub) per process; its sync thread starts with the first
    text the gateway passes it, so a CLI session that loads plugins never touches the allow-list."""
    global _DOOR
    if _DOOR is None:
        cfg = load_config()
        hub = Hub(*cfg) if cfg else _NoHub()
        _DOOR = Door(hub, seen_path=default_seen_path(), owners=owner_handles())
        _DOOR.autostart = True
    ctx.register_hook("pre_gateway_dispatch", _DOOR.on_dispatch)
