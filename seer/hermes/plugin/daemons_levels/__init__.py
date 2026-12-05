"""daemons_levels (C-745): the hub client and the level rules. The gateway hook (Task 4) and the tool gate (Task 5)
are registered here as they are added."""
from __future__ import annotations

from .hub import Hub, load_config
from .levels import allowed

__all__ = ["Hub", "load_config", "allowed", "register"]


def register(ctx) -> None:
    """Nothing is registered yet; the hooks arrive with the gateway (Task 4) and the tool gate (Task 5)."""
    return None
