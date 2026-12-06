"""daemons_pools (C-746, docs/HERMES.md 4): a memory provider that gives each chat only its own pool -- the owner's in
the owner's own chats, the household's for family, a personal one per friend, none for acquaintances.

Hermes loads it as a memory provider (plugins/memory/__init__.py, `memory.provider: daemons_pools` in config.yaml) and
calls register() once per agent; a plugin whose source names the provider registration is run only that way, its hooks
ignored, which is why the door and the gate live in daemons_levels. daemons_levels.register preloads this module
through Hermes's own loader (daemons_levels.preload_pools), so two chats starting at once never race its first import.
"""
from __future__ import annotations

from .pools import PoolsProvider


def register(ctx) -> None:
    ctx.register_memory_provider(PoolsProvider())
