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
AUDIO_MIMES = ("audio/mp4", "audio/wav")
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def _audio(got) -> bool:
    return bool(isinstance(got, dict) and got.get("mime") in AUDIO_MIMES and isinstance(got.get("audioBase64"), str)
                and got["audioBase64"])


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

    def _fetch(self, method: str, path: str, body: dict | None = None,
               timeout: float | None = None) -> tuple[int | None, bytes | None]:
        """(HTTP status, the body's bytes); (None, None) when the hub could not be reached at all."""
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.url + path, data=data, method=method)
        req.add_header("content-type", "application/json")
        req.add_header("authorization", f"Bearer {self.key}")
        try:
            with urllib.request.urlopen(req, timeout=self.timeout if timeout is None else timeout) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            try:
                return e.code, e.read()
            except (OSError, ValueError):
                return e.code, None
        except (urllib.error.URLError, TimeoutError, OSError, ValueError):
            return None, None

    def _call(self, method: str, path: str, body: dict | None = None, timeout: float | None = None) -> dict | None:
        status, data = self._fetch(method, path, body, timeout)
        if status is None or not 200 <= status < 300:
            return None
        try:
            out = json.loads(data or b"{}")
        except ValueError:
            return None
        return out if isinstance(out, dict) else None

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

    def put_form(self, chat: str, species: int | None, timeout: float | None = None) -> tuple[int | None, bool]:
        """C-748: set_form, telling why it failed: (the form the hub holds now, None) and whether the hub REFUSED it
        (it answered 4xx: that daemon is not sent to the companion). (None, False): the hub could not do it now."""
        status, data = self._fetch("POST", "/api/hermes/form", {"chat": chat, "species": species}, timeout)
        if status is None or status >= 500:
            return None, False
        if not 200 <= status < 300:
            return None, 400 <= status < 500
        try:
            f = json.loads(data or b"{}").get("form")
        except (ValueError, AttributeError):
            return None, False
        return (f, False) if isinstance(f, int) and not isinstance(f, bool) else (None, False)

    def speak(self, species: int, text: str, timeout: float | None = None, own: bool = False) -> dict | None:
        """C-749: `text` said in a daemon's own voice: {mime: "audio/mp4"|"audio/wav", audioBase64}; None on any failure.
        C-762: the hub answers what is in {braces} first; `own`: for the owner, alone, so it may speak of their days."""
        body = {"species": species, "text": text, **({"own": True} if own else {})}
        got = self._call("POST", "/api/hermes/speak", body, timeout=timeout)
        return got if _audio(got) else None

    def art(self, species: int, timeout: float | None = None) -> bytes | None:
        """C-749: a daemon's sprite, already scaled x4, as PNG bytes; None on any failure."""
        status, data = self._fetch("GET", "/api/hermes/art?" + urllib.parse.urlencode({"species": species}),
                                   timeout=timeout)
        return data if status == 200 and data and data.startswith(PNG_MAGIC) else None

    def song(self, species: int, timeout: float | None = None) -> dict | None:
        """C-749: a daemon's own song: {mime, audioBase64, share (0..1, how much of it is found), stage}; None on any
        failure."""
        got = self._call("GET", "/api/hermes/song?" + urllib.parse.urlencode({"species": species}), timeout=timeout)
        if not _audio(got) or isinstance(got.get("share"), bool) or not isinstance(got.get("share"), (int, float)):
            return None
        return got

    def add_person(self, name: str, type_id: str, hash_: str, timeout: float | None = None) -> bool:
        """C-765: let a held request in, at a level. True when the hub took it."""
        got = self._call("POST", "/api/hermes/people", {"name": name, "type": type_id, "hash": hash_}, timeout=timeout)
        return bool(got and got.get("id"))

    # ---- C-792: the contacts' hand on the list (contacts.py)
    def _person(self, method: str, id_: str, body: dict | None = None, timeout: float | None = None) -> bool:
        path = "/api/hermes/people/" + urllib.parse.quote(id_, safe="")
        return self._call(method, path, body, timeout=timeout) is not None

    def new_person(self, name: str, type_id: str, hash_: str, timeout: float | None = None) -> str | None:
        got = self._call("POST", "/api/hermes/people", {"name": name, "type": type_id, "hash": hash_}, timeout=timeout)
        return str(got["id"]) if got and got.get("id") else None

    def set_person_type(self, id_: str, type_id: str, timeout: float | None = None) -> bool:
        return self._person("POST", id_, {"type": type_id}, timeout)

    def join_person(self, id_: str, other: str, timeout: float | None = None) -> bool:
        return self._person("POST", id_, {"join": other}, timeout)

    def drop_handle(self, id_: str, hash_: str, timeout: float | None = None) -> bool:
        """False too from a hub that does not know `drop` yet: it answers 400."""
        return self._person("POST", id_, {"drop": hash_}, timeout)

    def remove_person(self, id_: str, timeout: float | None = None) -> bool:
        return self._person("DELETE", id_, timeout=timeout)

    def set_notify(self, handle: str, on: bool, timeout: float | None = None) -> bool:
        """C-748: whether this person hears of new daemons. True when the hub took it."""
        got = self._call("POST", "/api/hermes/notify", {"handle": handle, "on": bool(on)}, timeout=timeout)
        return bool(got and got.get("ok") is True)

    def notify_list(self, timeout: float | None = None) -> list[dict] | None:
        """C-750: who hears of new daemons: [{hashes: [...], on: bool}]; None on any failure."""
        got = self._call("GET", "/api/hermes/notify", timeout=timeout)
        rows = got.get("people") if got else None
        if not isinstance(rows, list):
            return None
        return [{"hashes": [h for h in r.get("hashes") or [] if isinstance(h, str)], "on": r.get("on") is True}
                for r in rows if isinstance(r, dict)]

    def reachable(self) -> bool:
        return self.state() is not None
