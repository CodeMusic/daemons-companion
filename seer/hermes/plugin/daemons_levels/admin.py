"""C-765 (the user, 2026-12-06): the owner sees and lets in, by text, the people who are not on the allow list.

  "has anyone texted who is not on the allow list"   the people held as requests, numbered
  "approve 1 as family", "approve 2 and 3 friend"    lets them in at that level ("named Sam" gives a name)
  "approve 1"                                        asks which level, and the owner's next text may be just the level

Only ever in an owner's own DM (the door calls `read` there and nowhere else). A number is a place in the list this chat was last shown, never
in one that has moved since; a phone number or an email needs no list. Nobody is made an Owner here. `read` runs on the
gateway's loop and calls nothing; `answer` runs on replies.py's worker threads. A handle is shown whole when this Mac has
seen it (the door's seen.json); the hub itself keeps only hashes. Every word sent is DRAFT.
"""
from __future__ import annotations

import re
import threading
import time
from dataclasses import dataclass, field

from .commands import normalise

TTL = 600.0                         # how long a list, or a question, is remembered
LEVELS = (("family", "Family"), ("friend", "Friend"), ("acquaintance", "Acquaintance"))
COMMANDS = ("waiting", "approve", "cancel")

NONE = "Nobody new. Everyone who has texted is on your list 🐾"
HEAD = "Not on your list:"
HOW = "Text 'approve 1 as family'. The levels: {levels}"
WHICH = "Which level for {who}? {levels}"
NO_LEVEL = "I don't know the level '{level}'. Which one for {who}? {levels}"
MANY = "Which one? Text 'approve 1', or 'approve all'."
GONE = "I can't find {what} in the list. Text 'who's waiting' to see it."
ADDED = "{who}: added as {level} 🐾"
NO_CARD = ". I couldn't add them to my contacts, so please do"
FAILED = "{who}: I couldn't add them just now"
CANCELLED = "OK, nobody was added"
DOWN = "I can't reach the list just now 🐾"

_PHRASES = {"who's waiting", "whos waiting", "who is waiting", "anyone waiting", "is anyone waiting", "any requests",
            "any new requests", "show requests", "list requests", "who's not on the list", "who is not on the list",
            "who isn't on the list", "any strangers", "anyone new", "has anyone new texted"}
_ASKS = re.compile(r"^(?:rover |roverbyte )?(?:(?:has|have|did|is|are|was) )?(?:any ?one|any ?body|anyone|any|some ?one|who|who's|list|show(?: me)?)\b"
                   r".*\b(?:not|isn't|aren't|wasn't|weren't|arent|isnt)\b.*\b(?:allow(?:ed)? ?list|list|approved)$")
_APPROVE = re.compile(
    r"^\s*(?:please\s+)?approve\s+"
    r"(?P<who>(?:them|all|everyone)(?:\s+all)?|all\s+of\s+them|both|him|her|that\s+one|\S+@\S+?|\+?[\d(][\d\s().,&+-]*?(?:and\s+[\d\s().,&-]+?)*)"
    r"(?:\s*,?\s+(?:as|to|at|with)\s+(?:an?\s+|the\s+)?(?P<as>[a-z][\w -]{0,30}?)|\s+(?P<bare>[a-z]\w{0,30}))?"
    r"(?:\s+(?:level|access|permissions?))?"
    r"(?:\s*,?\s+(?:named|called|name)\s+(?P<name>[^\n]{1,40}?))?\s*[.!]?\s*$", re.I)
_LEVEL = re.compile(r"^(?:make (?:them|him|her) |as )?(?:an? )?(.+?)(?: level| access)?$")
_ALL = {"all", "all of them", "everyone", "both", "them all"}
_THEM = {"them", "him", "her", "that one"}


@dataclass
class Shown:
    """what one chat was last shown or asked"""
    at: float
    rows: list = field(default_factory=list)       # request hashes, in the order listed
    levels: tuple = LEVELS
    asking: list | None = None                     # (hash, who) waiting for a level
    name: str | None = None


def _who_is(words: str) -> str:
    return " ".join(words.lower().split())


class Admin:
    def __init__(self, hub, seen=lambda: {}, owners=lambda: set(), after=lambda raw: None, clock=time.monotonic, card=None):
        """`seen`: hash -> raw handle; `owners`: the owner's handles; `after(raw or None)`: someone was let in;
        `card(name, raw, level)`: C-792, a contact card made for them (False: it could not be)."""
        self.card = card
        self.hub, self.seen, self.owners, self.after, self.clock = hub, seen, owners, after, clock
        self._shown: dict[str, Shown] = {}
        self._lock = threading.Lock()

    def _get(self, chat: str) -> Shown | None:
        with self._lock:
            s = self._shown.get(chat)
            if s is not None and self.clock() - s.at >= TTL:
                del self._shown[chat]
                return None
            return s

    def _put(self, chat: str, s: Shown) -> None:
        with self._lock:
            self._shown[chat] = s

    # ---- on the gateway's loop: is this text one of these? No call is made.
    def read(self, chat: str, text: str) -> tuple[str, str] | None:
        t = normalise(text.replace("’", "'"))
        if t in _PHRASES or _ASKS.match(t):
            return "waiting", ""
        s = self._get(chat)
        if s is not None and s.asking:
            if t in ("cancel", "never mind", "nevermind", "nobody", "no one"):
                return "cancel", ""
            m = _LEVEL.match(t)
            if m and self._level(m.group(1), s.levels):
                return "approve", text
        m = _APPROVE.match(text)
        if not m:
            return None
        who = _who_is(m.group("who"))
        if s is None and not ("@" in who or len(re.sub(r"\D", "", who)) >= 4):
            return None                     # "approve 1", "approve them": of no list shown here, so it is talk
        bare = m.group("bare")
        if bare and not self._level(bare, s.levels if s else LEVELS):
            return None                     # "approve 2 tickets"
        return "approve", text

    @staticmethod
    def _level(word: str | None, levels) -> tuple[str, str] | None:
        w = _who_is(word or "")
        return next(((i, n) for i, n in levels if w in (i.lower(), n.lower(), n.lower() + "s", "acquaintances" if i == "acquaintance" else i)), None) if w else None

    # ---- on a worker thread
    def answer(self, chat: str, cmd: str, text: str) -> str:
        if cmd == "cancel":
            with self._lock:
                self._shown.pop(chat, None)
            return CANCELLED
        st = self.hub.state()
        if st is None:
            return DOWN
        levels = tuple((t["id"], t["name"]) for t in st.get("types") or []
                       if isinstance(t, dict) and t.get("id") and t.get("name") and t["id"] != "owner") or LEVELS
        rows = self._rows(st)
        if rows is None:
            return DOWN
        return self._list(chat, rows, levels) if cmd == "waiting" else self._approve(chat, text, rows, levels)

    def _rows(self, st: dict) -> list[dict] | None:
        """the requests, newest first, never one of the owner's own handles; None when the hub stopped answering"""
        mine = set()
        for o in self.owners():
            w = self.hub.who(o, o)
            if w is None:
                return None                 # unsure which are the owner's: say nothing rather than list them
            mine.add(w.get("hash"))
        rows = [r for r in st.get("requests") or [] if isinstance(r, dict) and r.get("hash") and r["hash"] not in mine]
        return sorted(rows, key=lambda r: str(r.get("at", "")), reverse=True)

    def _who(self, r: dict) -> str:
        return self.seen().get(r["hash"]) or str(r.get("shown") or "someone")

    @staticmethod
    def _names(levels) -> str:
        return ", ".join(n for _, n in levels)

    def _list(self, chat, rows, levels) -> str:
        if not rows:
            with self._lock:
                self._shown.pop(chat, None)
            return NONE
        self._put(chat, Shown(self.clock(), [r["hash"] for r in rows], levels))
        out = [HEAD]
        for i, r in enumerate(rows, 1):
            first = " ".join(str(r.get("first") or "").split())
            first = first[:59] + "…" if len(first) > 60 else first
            out.append(f"{i}. {self._who(r)}" + (f": “{first}”" if first else ""))
        return "\n".join(out + [HOW.format(levels=self._names(levels))])

    def _approve(self, chat, text, rows, levels) -> str:
        s, by = self._get(chat), {r["hash"]: r for r in rows}
        m = _APPROVE.match(text)
        if m is None:                       # only a level: the answer to the question
            lv = _LEVEL.match(normalise(text))
            level = self._level(lv.group(1) if lv else None, levels)
            if s is None or not s.asking or level is None:
                return GONE.format(what="who that is for")
            return self._add(chat, [(by[h], w) for h, w in s.asking if h in by], level, s.name)
        picked, why = self._pick(_who_is(m.group("who")), s, rows, by)
        if why:
            return why
        who = [(r, self._who(r)) for r in picked]
        said, name = m.group("as") or m.group("bare"), (m.group("name") or "").strip() or None
        level = self._level(said, levels)
        if level is None:
            self._put(chat, Shown(self.clock(), s.rows if s else [], levels, [(r["hash"], w) for r, w in who], name))
            return (NO_LEVEL if said else WHICH).format(level=said, who=", ".join(w for _, w in who), levels=self._names(levels))
        return self._add(chat, who, level, name)

    def _pick(self, who, s, rows, by) -> tuple[list[dict], str | None]:
        listed = [by[h] for h in (s.rows if s else []) if h in by]
        if who in _THEM or who in _ALL:
            if who in _THEM and len(listed) > 1:
                return [], MANY             # a stranger is let in by name, never by "them"
            return (listed, None) if listed else ([], GONE.format(what="anyone"))
        out = []
        for part in (p.strip() for p in re.split(r",|&|\band\b", who)):
            if not part:
                continue
            digits = re.sub(r"\D", "", part)
            if "@" in part:
                hit = [r for r in rows if self._who(r).lower() == part]
            elif len(digits) <= 2 and part == digits:
                h = s.rows[int(digits) - 1] if s and 1 <= int(digits or 0) <= len(s.rows) else None
                hit = [by[h]] if h in by else []
            elif len(digits) >= 4:
                hit = [r for r in rows if "@" not in self._who(r) and re.sub(r"\D", "", self._who(r)).endswith(digits)]
            else:
                hit = []
            if len(hit) != 1:
                return [], GONE.format(what=part)
            if hit[0] not in out:
                out.append(hit[0])
        return (out, None) if out else ([], MANY)

    def _add(self, chat, who, level, name) -> str:
        with self._lock:
            s = self._shown.get(chat)
            if s is not None:
                s.asking = s.name = None    # the list stays, so "approve 2 as friend" may follow
                s.at = self.clock()
        if not who:
            return GONE.format(what="them")
        out = []
        for r, w in who:
            called = name if name and len(who) == 1 else w
            ok = self.hub.add_person(called, level[0], r["hash"])
            out.append((ADDED if ok else FAILED).format(who=called if called == w else f"{called} ({w})", level=level[1]))
            if ok:
                raw = self.seen().get(r["hash"])
                self.after(raw)
                if self.card is not None and not (raw and self.card(called, raw, level[1])):
                    out[-1] += NO_CARD
        return "\n".join(out)
