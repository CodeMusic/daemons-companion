"""C-745: a small client for the companion hub's /api/hermes/* routes (stdlib only).

Authentication is copied from seer/hermes/daemons_mcp.py: the hub's key is a phone's key made by pairing, kept in
~/.hermes/daemons-companion.json as {"token": ...} and sent as `authorization: Bearer <token>`.

Fail closed: `who` answers from a cache for `ttl` seconds; when the hub cannot be reached it may still answer from an
older answer, but never one older than `stale_after` -- past that it returns None and the caller treats the texter as
unknown. The clock is injectable so tests never sleep.

One Hub is shared by the gateway's dispatch hook (on the gateway's loop) and the allow-list sync thread (door.py), so
the answer cache is guarded by a lock and holds at most `max_cached` answers, the oldest dropped first. The lock is
never held across an HTTP call.
"""
from __future__ import annotations

import json
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

DEFAULT_HUB = "http://daemons-hearth:4730"
DEFAULT_KEYFILE = Path.home() / ".hermes" / "daemons-companion.json"


def load_config(path: Path | str | None = None, env: dict | None = None) -> tuple[str, str] | None:
    """(hub url, key) from the key file (and DAEMONS_HUB, which wins for the url, as in daemons_mcp.py); None if unpaired."""
    env = os.environ if env is None else env
    p = Path(path) if path is not None else Path(env.get("DAEMONS_HERMES_KEYFILE", str(DEFAULT_KEYFILE)))
    try:
        cfg = json.loads(p.read_text())
        key = cfg["token"]
    except (OSError, ValueError, KeyError, TypeError):
        return None
    if not isinstance(key, str) or not key:
        return None
    url = env.get("DAEMONS_HUB") or (cfg.get("hub") if isinstance(cfg, dict) else None) or DEFAULT_HUB
    return url.rstrip("/"), key


class Hub:
    def __init__(self, url: str, key: str, ttl: float = 60.0, stale_after: float = 600.0,
                 timeout: float = 5.0, clock=time.monotonic, max_cached: int = 512):
        self.url, self.key = url.rstrip("/"), key
        self.ttl, self.stale_after, self.timeout, self.clock = ttl, stale_after, timeout, clock
        self.max_cached = max(1, int(max_cached))
        self._who: dict[tuple, tuple[float, dict]] = {}
        self._lock = threading.Lock()

    def _call(self, method: str, path: str, body: dict | None = None) -> dict | None:
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.url + path, data=data, method=method)
        req.add_header("content-type", "application/json")
        req.add_header("authorization", f"Bearer {self.key}")
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                out = json.loads(r.read() or b"{}")
            return out if isinstance(out, dict) else None
        except (urllib.error.URLError, TimeoutError, OSError, ValueError):
            return None

    def who(self, handle: str, chat: str, members: list[str] | None = None) -> dict | None:
        """The hub's answer ({known, level, person, pool, form}); None when it cannot be had fresh enough. The level of
        a group is the hub's to decide: `members` is passed along as it is."""
        k = (handle, chat, tuple(members or ()))
        now = self.clock()
        with self._lock:
            hit = self._who.get(k)
        if hit and now - hit[0] < self.ttl:
            return hit[1]
        q = {"handle": handle, "chat": chat}
        if members:
            q["members"] = ",".join(members)
        got = self._call("GET", "/api/hermes/who?" + urllib.parse.urlencode(q))
        with self._lock:
            if got is not None:
                self._who.pop(k, None)                    # re-inserted last: the dict's order is the age order
                self._who[k] = (now, got)
                while len(self._who) > self.max_cached:
                    self._who.pop(next(iter(self._who)))
                return got
            if hit and now - hit[0] < self.stale_after:
                return hit[1]
            self._who.pop(k, None)
            return None

    def forget(self) -> None:
        """Drop every cached answer (the hub's book moved on: ask again)."""
        with self._lock:
            self._who.clear()

    def state(self) -> dict | None:
        return self._call("GET", "/api/hermes/state")

    def hold(self, handle: str, text: str) -> dict | None:
        """Put an unknown texter's request on the hub's list for the owner, and return the hub's request ({hash, shown,
        count, ...}); None when the hub could not be reached. Best effort: never raises."""
        return self._call("POST", "/api/hermes/request", {"handle": handle, "text": text})

    def reachable(self) -> bool:
        return self.state() is not None
