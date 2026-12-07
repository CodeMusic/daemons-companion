"""C-750 (docs/HERMES.md 7): a text, sprite attached, when a new daemon can be channelled.

Every `interval` seconds (300) the door's sync loop asks the hub which daemons a chat can take the form of. The first
poll after a start only records what is there (nothing sent: a restart must not announce the whole roster). After that
a species not yet seen is texted to every person the hub says hears of new daemons, in the DM chat the door last saw
them in (`dm_chats`: hub hash -> chat id, kept in seen.json as "chats"). A species is marked seen only once its texts
have been scheduled, so a hub failure part-way retries next time and never texts twice for one species.

`notify.json` ({"seen": [species...], "primed": true}) lives under HERMES_HOME and is never committed.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import time
from pathlib import Path

from .names import shown_name
from .replies import Replies, default_home

log = logging.getLogger(__name__)

INTERVAL = 300.0
TIMEOUT = 5.0
LINE = "{name} has come through — text 'become {lower}'"        # DRAFT


def default_notify_path(env=None) -> Path:
    return default_home(env) / "plugins" / "daemons_levels" / "notify.json"


class Notifier:
    def __init__(self, hub, path: Path | str, interval: float = INTERVAL, clock=time.monotonic,
                 home: Path | str | None = None):
        self.hub, self.path, self.interval, self.clock = hub, Path(path), interval, clock
        self._files = Replies(hub, None, home if home is not None else default_home())   # only its _keep
        self._last = float("-inf")
        self.seen, self.primed = self._load()

    def _load(self) -> tuple[set, bool]:
        try:
            d = json.loads(self.path.read_text())
            seen = {s for s in d.get("seen", []) if isinstance(s, int) and not isinstance(s, bool)}
            return seen, d.get("primed") is True
        except (OSError, ValueError, AttributeError):
            return set(), False

    def _save(self) -> bool:
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            tmp = self.path.with_name(self.path.name + ".tmp")
            fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, "w") as f:
                json.dump({"seen": sorted(self.seen), "primed": self.primed}, f)
            os.replace(tmp, self.path)
            return True
        except OSError as e:
            log.warning("daemons_levels: could not keep %s: %s", self.path, e)
            return False

    def due(self) -> bool:
        return self.clock() - self._last >= self.interval

    async def run(self, adapter, dm_chats: dict[str, str]) -> int:
        """One poll. The hub is called on a worker thread, never on the loop. Returns the texts sent; never raises."""
        self._last = self.clock()
        try:
            return await self._run(adapter, dm_chats)
        except Exception:
            log.exception("daemons_levels: the new-daemon poll failed")
            return 0

    async def _run(self, adapter, dm_chats) -> int:
        rows = await asyncio.to_thread(self.hub.daemons, TIMEOUT)
        if rows is None:
            return 0
        now = {r["species"]: str(r["name"]) for r in rows}
        if not self.primed:
            self.seen, self.primed = set(now), True
            self._save()
            return 0
        new = [s for s in now if s not in self.seen]
        if not new:
            return 0
        people = await asyncio.to_thread(self.hub.notify_list, TIMEOUT)
        if people is None:
            return 0
        chats = list(dict.fromkeys(dm_chats[h] for p in people if p.get("on") is True
                                   for h in p.get("hashes") or [] if h in dm_chats))
        sent = 0
        for species in new:
            name = now[species]
            if chats:
                png = await asyncio.to_thread(self.hub.art, species, TIMEOUT)
                path = self._files._keep("image_cache", "art", "image/png", png,
                                         f"{shown_name(name)} - arrives") if png else None
                for chat in chats:
                    try:
                        if path:
                            await adapter.send_image_file(chat, path)
                        await adapter.send(chat, LINE.format(name=name.upper(), lower=name.lower()))
                        sent += 1
                    except Exception:
                        log.exception("daemons_levels: could not text a new daemon")
            self.seen.add(species)
        self._save()
        return sent
