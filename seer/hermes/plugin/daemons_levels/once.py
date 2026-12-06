"""C-758: one iMessage handled once.

BlueBubbles posts a text to every webhook registered for it, then posts it again as `updated-message` when it is
delivered, read or edited. Hermes's BlueBubbles adapter takes each post as a new text, so a text interrupted its own
answer, and an update (which names its chat differently) was answered again in a second session. Hermes decides to
interrupt before any plugin hook runs, so this wraps the adapter's `handle_message`, as attach.py wraps its sending.

A message id seen before is dropped, unless it now brings more attachments. An `updated-message` whose id was not seen
(Hermes restarted since) is dropped when the text itself is old. Anything unreadable is let through.
"""
from __future__ import annotations

import functools
import logging
import time
from collections import OrderedDict

log = logging.getLogger("daemons_levels.once")

ORIGINAL = "_daemons_levels_handle_message"
KEEP = 5000                 # message ids remembered, the oldest forgotten first
OLD = 600.0                 # seconds: an update to a text older than this is not its first arrival


class Once:
    def __init__(self, clock=time.time, keep: int = KEEP):
        self.clock, self.keep = clock, keep
        self._seen: OrderedDict[str, int] = OrderedDict()       # message id -> attachments it came with

    def again(self, event) -> bool:
        """Has this text been handled already? Remembers it. No awaits, so two posts at once cannot both be first."""
        guid = getattr(event, "message_id", None)
        if not guid:
            return False
        n, before = len(getattr(event, "media_urls", None) or ()), self._seen.get(guid)
        if before is not None and n <= before:
            return True
        self._seen[guid] = n
        while len(self._seen) > self.keep:
            self._seen.popitem(last=False)
        return before is None and self._old_update(getattr(event, "raw_message", None))

    def _old_update(self, raw) -> bool:
        if not isinstance(raw, dict) or (raw.get("type") or raw.get("event")) != "updated-message":
            return False
        data = raw.get("data")
        at = data.get("dateCreated") if isinstance(data, dict) else None
        return isinstance(at, (int, float)) and self.clock() - at / 1000 > OLD


def install(cls, once: Once) -> bool:
    """Wrap `cls.handle_message`, replacing any wrapper put there before. False when the class has no such method."""
    current = getattr(cls, "handle_message", None)
    if current is None:
        return False
    original = getattr(current, ORIGINAL, current)

    @functools.wraps(original)
    async def handle_message(self, event, *args, **kwargs):
        try:
            again = once.again(event)
        except Exception:
            log.exception("daemons_levels: could not tell whether a text came twice; letting it through")
            again = False
        if again:
            log.debug("daemons_levels: a text that already came was dropped")
            return None
        return await original(self, event, *args, **kwargs)

    setattr(handle_message, ORIGINAL, original)
    cls.handle_message = handle_message
    return True
