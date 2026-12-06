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


def keyfile_path(env: dict | None = None) -> Path:
    env = os.environ if env is None else env
    return Path(env.get("DAEMONS_HERMES_KEYFILE", str(DEFAULT_KEYFILE)))


def load_config(path: Path | str | None = None, env: dict | None = None) -> tuple[str, str] | None:
    """(hub url, key) from the key file (and DAEMONS_HUB, which wins for the url, as in daemons_mcp.py); None if unpaired."""
    env = os.environ if env is None else env
    p = Path(path) if path is not None else keyfile_path(env)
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
        self._daemons: tuple[float, list] | None = None
        self._cards: dict[int, tuple[float, dict]] = {}
        self._lock = threading.Lock()

    def _call(self, method: str, path: str, body: dict | None = None, timeout: float | None = None) -> dict | None:
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.url + path, data=data, method=method)
        req.add_header("content-type", "application/json")
        req.add_header("authorization", f"Bearer {self.key}")
        try:
            with urllib.request.urlopen(req, timeout=self.timeout if timeout is None else timeout) as r:
                out = json.loads(r.read() or b"{}")
            return out if isinstance(out, dict) else None
        except (urllib.error.URLError, TimeoutError, OSError, ValueError):
            return None

    def who(self, handle: str, chat: str, members: list[str] | None = None,
            timeout: float | None = None) -> dict | None:
        """The hub's answer ({known, level, person, pool, form, hash}); None when it cannot be had fresh enough. The
        level of a group is the hub's to decide: `members` is passed along as it is. `timeout` overrides the Hub's
        own for this one call (the gateway's dispatch path asks with a short one)."""
        return self.ask(handle, chat, members, timeout)[0]

    def ask(self, handle: str, chat: str, members: list[str] | None = None,
            timeout: float | None = None) -> tuple[dict | None, bool]:
        """(who's answer, fresh): fresh is False whenever a call to the hub was made and failed -- even when an older
        answer is served from the cache -- so a caller can stop asking (the door's breaker)."""
        k = (handle, chat, tuple(members or ()))
        now = self.clock()
        with self._lock:
            hit = self._who.get(k)
        if hit and now - hit[0] < self.ttl:
            return hit[1], True
        q = {"handle": handle, "chat": chat}
        if members:
            q["members"] = ",".join(members)
        got = self._call("GET", "/api/hermes/who?" + urllib.parse.urlencode(q), timeout=timeout)
        with self._lock:
            if got is not None:
                self._who.pop(k, None)                    # re-inserted last: the dict's order is the age order
                self._who[k] = (now, got)
                while len(self._who) > self.max_cached:
                    self._who.pop(next(iter(self._who)))
                return got, True
            if hit and now - hit[0] < self.stale_after:
                return hit[1], False
            self._who.pop(k, None)
            return None, False

    def cached(self, handle: str, chat: str, members: list[str] | None = None) -> dict | None:
        """The last answer for this question if it is younger than `stale_after`, without calling the hub."""
        with self._lock:
            hit = self._who.get((handle, chat, tuple(members or ())))
        return hit[1] if hit and self.clock() - hit[0] < self.stale_after else None

    def forget(self) -> None:
        """Drop every cached answer (the hub's book moved on: ask again)."""
        with self._lock:
            self._who.clear()

    def forget_handle(self, handle: str) -> None:
        """Drop every cached answer about one handle, as the sender or as a group's member (the hub says it is known
        now, while the cache still says stranger: final review I4)."""
        with self._lock:
            for k in [k for k in self._who if k[0] == handle or handle in k[2]]:
                self._who.pop(k, None)

    def state(self, timeout: float | None = None) -> dict | None:
        return self._call("GET", "/api/hermes/state", timeout=timeout)

    def hold(self, handle: str, text: str, timeout: float | None = None) -> dict | None:
        """Put an unknown texter's request on the hub's list for the owner, and return the hub's request ({hash, shown,
        count, ...}); None when the hub could not be reached. Best effort: never raises."""
        return self._call("POST", "/api/hermes/request", {"handle": handle, "text": text}, timeout=timeout)

    def daemons(self, timeout: float | None = None) -> list[dict] | None:
        """C-748: the daemons a chat can take the form of ([{species, name}], RoverByte first), cached for 60 s; an
        older list is kept while the hub is unreachable, never longer than `stale_after`."""
        now = self.clock()
        with self._lock:
            hit = self._daemons
        if hit and now - hit[0] < self.ttl:
            return hit[1]
        got = self._call("GET", "/api/hermes/daemons", timeout=timeout)
        rows = got.get("daemons") if got else None
        if isinstance(rows, list):
            rows = [r for r in rows if isinstance(r, dict) and isinstance(r.get("species"), int)
                    and isinstance(r.get("name"), str)]
            with self._lock:
                self._daemons = (now, rows)
            return rows
        return hit[1] if hit and now - hit[0] < self.stale_after else None

    def card(self, species: int, timeout: float | None = None) -> dict | None:
        """C-748: a daemon's card ({species, name, types, category, entry, said}), cached for 10 minutes."""
        now = self.clock()
        with self._lock:
            hit = self._cards.get(species)
        if hit and now - hit[0] < 600.0:
            return hit[1]
        got = self._call("GET", "/api/hermes/card?" + urllib.parse.urlencode({"species": species}), timeout=timeout)
        if got and isinstance(got.get("name"), str):
            with self._lock:
                self._cards[species] = (now, got)
                while len(self._cards) > 64:
                    self._cards.pop(next(iter(self._cards)))
            return got
        return hit[1] if hit and now - hit[0] < self.stale_after else None

    def set_form(self, chat: str, species: int | None, timeout: float | None = None) -> int | None:
        """C-748: set a chat's form (None = back to RoverByte). The form the hub holds now (RoverByte is 3); None when
        the hub refused or could not be reached."""
        got = self._call("POST", "/api/hermes/form", {"chat": chat, "species": species}, timeout=timeout)
        f = got.get("form") if got else None
        return f if isinstance(f, int) and not isinstance(f, bool) else None

    def reachable(self) -> bool:
        return self.state() is not None
