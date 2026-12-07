"""C-748: PERSPECTIVE. Each chat has one current form -- RoverByte, or another daemon RoverByte has taken the
perspective of. `become`, `back to RoverByte` and `@name:` change it (they need the level's canSwitchDaemon), 30 minutes
without a text in the chat returns it to RoverByte, and every turn in a form carries that daemon's card, added to the
user message by Hermes's pre_llm_call hook ({"context": str}). Commands are answered without the model.

The chat's form is cached here (what we set, or what who's answer said: note_form); the hub holds the truth.
"""
from __future__ import annotations

import logging
import os
import threading
import time

from .door import PLATFORM
from .media import LOOSE_MEDIA_RE
from .names import shown_name

log = logging.getLogger("daemons_levels")

ROVERBYTE = 3
SILENT = ("[SILENT]", "(empty)")   # what Hermes does not deliver
QUIET = 1800.0                      # seconds without a text before a form returns to RoverByte

REFUSED = "I can't change form in this chat 🐾"                                          # DRAFT
NOT_HERE = "{name} isn't here yet — text 'which daemons' to see who is"                  # DRAFT
AMBIGUOUS = "Did you mean {a} or {b}?"                                                   # DRAFT
BECAME = "*becomes {name}*"                                                              # DRAFT
BACK = "*is RoverByte again*"                                                            # DRAFT
DOWN = "I can't do that just now 🐾"                                                      # DRAFT
RULE = ("You are RoverByte, using PERSPECTIVE: for this reply you are {name}, completely -- its name, its manner, "
        "its way of seeing. Your skills and memory stay your own. Never say you are an AI model or name RoverByte "
        "unless asked who you really are.")                                              # DRAFT


def _hermes_session_env():
    """Hermes's get_session_env (the chat of the turn in progress), as gate.py reads it; os.environ outside Hermes."""
    try:
        from gateway.session_context import get_session_env
        return get_session_env
    except Exception:
        return lambda name, default="": os.environ.get(name, default)


def labelled(name: str, text: str) -> str:
    """`Packet: ` before what a daemon other than RoverByte says, unless it says its name so itself."""
    if text.lower().lstrip("*_ ").startswith(name.lower()) and text.lstrip("*_ ")[len(name):].lstrip("*_ ").startswith(":"):
        return text
    return f"{name}: {text}"


class Forms:
    def __init__(self, hub, clock=time.monotonic, session_env=None, timeout: float | None = None):
        """`timeout`: each hub call's, when set (the door's hook calls seen and back on the gateway's loop)."""
        self.hub, self.clock, self.timeout = hub, clock, timeout
        self._env = session_env or _hermes_session_env()
        self._form: dict[str, int] = {}
        self._last: dict[str, float] = {}
        self._oneoff: dict[str, int] = {}
        self._turn: dict[str, int] = {}     # the one-off form of the turn in progress, until the chat's next turn
        self._lock = threading.Lock()

    def note_form(self, chat: str, species: int | None, seed: bool = False) -> None:
        """Record the chat's form. `seed`: only when this chat has none yet -- the door's who answer may be a minute
        old (Hub caches it), and must not undo a `become` made since; it is there for a form the hub held across a
        restart."""
        if isinstance(species, int) and not isinstance(species, bool):
            with self._lock:
                if not seed or chat not in self._form:
                    self._form[chat] = species

    def _kw(self) -> dict:
        return {} if self.timeout is None else {"timeout": self.timeout}

    def _put(self, chat: str, species: int | None, breaker=None) -> tuple[int | None, bool]:
        """(the form the hub holds now, or None; whether the hub refused it). A hub without put_form (a stand-in)
        is asked set_form, and a None from it read as a refusal. `breaker` (the door, on the gateway's loop): while
        it is open no call is made and the answer is "down"; a call that fails trips it."""
        if breaker is not None and breaker.hub_open():
            return None, False
        put = getattr(self.hub, "put_form", None)
        if put is not None:
            got, refused = put(chat, species, **self._kw())
        else:
            got = self.hub.set_form(chat, species, **self._kw())
            refused = got is None
        if got is None and not refused and breaker is not None:
            breaker.trip()
        return got, refused

    def form(self, chat: str) -> int:
        with self._lock:
            return self._form.get(chat, ROVERBYTE)

    def speaking(self, chat: str) -> int:
        """Who is answering in this chat now: a one-off's daemon for its own turn, else the chat's form."""
        with self._lock:
            return self._turn.get(chat, self._form.get(chat, ROVERBYTE))

    def label(self, text: str, platform: str = "") -> str:
        """A reply by any daemon but RoverByte, with its name first (C-760). Any failure leaves the reply alone."""
        try:
            plat = (platform or self._env("HERMES_SESSION_PLATFORM", "") or "")
            chat = self._env("HERMES_SESSION_CHAT_ID", "") or ""
            if str(getattr(plat, "value", plat)).lower() != PLATFORM or not chat:
                return text
            species = self.speaking(chat)
            said = LOOSE_MEDIA_RE.sub("", text).strip()
            if species == ROVERBYTE or not said or said in SILENT:
                return text                 # nothing but a file: its own name says whose it is
            card = self.hub.card(species)
            return labelled(shown_name(card.get("name")), text) if card else text
        except Exception:
            log.exception("daemons_levels: could not put the daemon's name on its reply")
            return text

    def seen(self, chat: str, breaker=None) -> bool:
        """A text arrived in `chat` now. True when the chat had been quiet for 30 minutes in a form that was not
        RoverByte's, and the hub has put it back."""
        now = self.clock()
        with self._lock:
            last, self._last[chat] = self._last.get(chat), now
            quiet = last is not None and now - last >= QUIET
            stale = quiet and self._form.get(chat, ROVERBYTE) != ROVERBYTE
            if quiet:
                self._oneoff.pop(chat, None)
        if not stale:
            return False
        if self._put(chat, None, breaker)[0] is None:
            with self._lock:
                self._last[chat] = last          # the hub did not answer: the chat is still quiet, so ask again next text
            return False
        with self._lock:
            self._form[chat] = ROVERBYTE
        return True

    def resolve(self, name: str) -> tuple[dict | None, list[str]]:
        """(daemon, the names that matched): case-blind; an exact name wins, else a unique prefix, else none."""
        return self._resolve(name)[:2]

    def _resolve(self, name: str, breaker=None) -> tuple[dict | None, list[str], bool]:
        """resolve, and whether the hub gave a list of daemons at all (False: it could not be reached). `breaker` as
        in _put: while open the hub is not asked."""
        want = (name or "").strip().lower()
        if breaker is not None and breaker.hub_open():
            got = None
        else:
            got = self.hub.daemons(**self._kw())
            if got is None and breaker is not None:
                breaker.trip()
        rows = got or []
        if not want:
            return None, [], got is not None
        exact = [d for d in rows if d["name"].lower() == want]
        if exact:
            return exact[0], [exact[0]["name"]], True
        pre = [d for d in rows if d["name"].lower().startswith(want)]
        names = [d["name"] for d in pre]
        return (pre[0] if len(pre) == 1 else None), names, got is not None

    @staticmethod
    def _can(level) -> bool:
        return bool(isinstance(level, dict) and level.get("canSwitchDaemon"))

    def become(self, chat: str, name: str, level: dict | None) -> str:
        if not self._can(level):
            return REFUSED
        d, names, reached = self._resolve(name)
        if d is None:
            if not reached:
                return DOWN
            if len(names) > 1:
                return AMBIGUOUS.format(a=names[0], b=names[1])
            return NOT_HERE.format(name=(name or "").strip().upper())
        got, refused = self._put(chat, d["species"])
        if got is None:
            return NOT_HERE.format(name=d["name"].upper()) if refused else DOWN
        self.note_form(chat, got)
        return BECAME.format(name=d["name"].upper())

    def back(self, chat: str, level: dict | None = None, breaker=None) -> str:
        """Back to RoverByte. The caller checks canSwitchDaemon with `level` when it passes one."""
        if level is not None and not self._can(level):
            return REFUSED
        got, refused = self._put(chat, None, breaker)
        if got is None and not refused:
            return DOWN
        if got is not None:
            self.note_form(chat, ROVERBYTE)
        return BACK

    def one_off(self, chat: str, name: str, breaker=None) -> str | None:
        """`@name:` -- the form for this chat's next turn only. None when no such daemon (the caller says so)."""
        d = self._resolve(name, breaker)[0]
        if d is None:
            return None
        with self._lock:
            self._oneoff[chat] = d["species"]
        return BECAME.format(name=d["name"].upper())

    def card_context(self, chat: str) -> str | None:
        with self._lock:
            species = self._oneoff.pop(chat, None)
            self._turn.pop(chat, None)
            if species is not None:
                self._turn[chat] = species
            else:
                species = self._form.get(chat, ROVERBYTE)
        if species == ROVERBYTE:
            return None
        card = self.hub.card(species)
        if not card:
            return None
        name = str(card.get("name", "")).upper()
        lines = [f"PERSPECTIVE -- {name}"]
        types = card.get("types") or []
        if types:
            lines.append("Types: " + ", ".join(str(t) for t in types))
        if card.get("category"):
            lines.append(f"Category: {card['category']}")
        if card.get("entry"):
            lines.append(f"INDEX entry: {card['entry']}")
        if card.get("said"):
            lines.append(f"{name} says: {card['said']}")
        lines.append(RULE.format(name=name))
        return "\n".join(lines)

    def on_pre_llm_call(self, platform: str = "", **kw) -> dict | None:
        """Hermes's pre_llm_call hook: the form's card, added to this turn's user message. Never raises."""
        try:
            plat = (platform or self._env("HERMES_SESSION_PLATFORM", "") or "")
            if str(getattr(plat, "value", plat)).lower() != PLATFORM:
                return None
            chat = self._env("HERMES_SESSION_CHAT_ID", "") or ""
            if not chat:
                return None
            ctx = self.card_context(chat)
            return {"context": ctx} if ctx else None
        except Exception:
            log.exception("daemons_levels: PERSPECTIVE could not build the form's card; this turn goes out without it")
            return None
