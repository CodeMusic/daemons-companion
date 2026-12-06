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

log = logging.getLogger("daemons_levels")

ROVERBYTE = 3
QUIET = 1800.0                      # seconds without a text before a form returns to RoverByte

REFUSED = "I can't change form in this chat 🐾"                                          # DRAFT
NOT_HERE = "{name} isn't here yet — text 'which daemons' to see who is"                  # DRAFT
AMBIGUOUS = "Did you mean {a} or {b}?"                                                   # DRAFT
BECAME = "*becomes {name}*"                                                              # DRAFT
BACK = "*is RoverByte again*"                                                            # DRAFT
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


class Forms:
    def __init__(self, hub, clock=time.monotonic, session_env=None):
        self.hub, self.clock = hub, clock
        self._env = session_env or _hermes_session_env()
        self._form: dict[str, int] = {}
        self._last: dict[str, float] = {}
        self._oneoff: dict[str, int] = {}
        self._lock = threading.Lock()

    def note_form(self, chat: str, species: int | None) -> None:
        """Seed (or correct) the cached form from the hub's who answer."""
        if isinstance(species, int) and not isinstance(species, bool):
            with self._lock:
                self._form[chat] = species

    def form(self, chat: str) -> int:
        with self._lock:
            return self._form.get(chat, ROVERBYTE)

    def seen(self, chat: str) -> bool:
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
        if self.hub.set_form(chat, None) is None:
            with self._lock:
                self._last[chat] = last          # the hub did not answer: the chat is still quiet, so ask again next text
            return False
        with self._lock:
            self._form[chat] = ROVERBYTE
        return True

    def resolve(self, name: str) -> tuple[dict | None, list[str]]:
        """(daemon, the names that matched): case-blind; an exact name wins, else a unique prefix, else none."""
        want = (name or "").strip().lower()
        rows = self.hub.daemons() or []
        if not want:
            return None, []
        exact = [d for d in rows if d["name"].lower() == want]
        if exact:
            return exact[0], [exact[0]["name"]]
        pre = [d for d in rows if d["name"].lower().startswith(want)]
        names = [d["name"] for d in pre]
        return (pre[0] if len(pre) == 1 else None), names

    @staticmethod
    def _can(level) -> bool:
        return bool(isinstance(level, dict) and level.get("canSwitchDaemon"))

    def become(self, chat: str, name: str, level: dict | None) -> str:
        if not self._can(level):
            return REFUSED
        d, names = self.resolve(name)
        if d is None:
            if len(names) > 1:
                return AMBIGUOUS.format(a=names[0], b=names[1])
            return NOT_HERE.format(name=(name or "").strip().upper())
        got = self.hub.set_form(chat, d["species"])
        if got is None:
            return NOT_HERE.format(name=d["name"].upper())
        self.note_form(chat, got)
        return BECAME.format(name=d["name"].upper())

    def back(self, chat: str, level: dict | None = None) -> str:
        """Back to RoverByte. The caller checks canSwitchDaemon with `level` when it passes one."""
        if level is not None and not self._can(level):
            return REFUSED
        if self.hub.set_form(chat, None) is not None:
            self.note_form(chat, ROVERBYTE)
        return BACK

    def one_off(self, chat: str, name: str) -> str | None:
        """`@name:` -- the form for this chat's next turn only. None when no such daemon (the caller says so)."""
        d, _ = self.resolve(name)
        if d is None:
            return None
        with self._lock:
            self._oneoff[chat] = d["species"]
        return BECAME.format(name=d["name"].upper())

    def card_context(self, chat: str) -> str | None:
        with self._lock:
            species = self._oneoff.pop(chat, None)
            if species is None:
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
