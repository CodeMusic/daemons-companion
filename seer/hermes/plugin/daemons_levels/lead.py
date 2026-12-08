"""C-756, C-767 (docs/HERMES.md 13; the user, 2026-12-07: "Tickets plus those three"): the project lead talks to the project's
daemons by text, and has things done.

  "let me speak with Bootrom", "ask art: how is it going", "what's the hub lane working on"     a daemon answers, through FIELDS
  "open a ticket for art: ...", "note on T-12: ...", "make T-12 urgent", "give T-12 to art"     tickets
  "open questions", "question 1", "answer 1: ..."                                               what waits on the lead
  "tell art to work on T-12 next", "pause art", "resume art"
  "post in Worlds: ...", "d-mail art: ..."
  "any approvals", "grant 1", "decline 1"                                                       time off and feats only

Only ever in an owner's own DM (the door calls `read` there and nowhere else). Every change is shown and waits for "yes"; no
model reads the request or carries it out, and what a daemon or a ticket says never enters Hermes's own chat, which has the
terminal. `read` runs on the gateway's loop and calls nothing; `answer` runs on replies.py's worker threads. Tickets are
DAEMONS' tools/tickets.py, as the hub lane (RoverByte, the Navigator). FIELDS and EUDAIMONIA are on this machine and know the
lead by the key in ~/.daemons-text.json (0600), which they decide the reach of. Every word said is DRAFT.
"""
from __future__ import annotations

import json
import logging
import re
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from .commands import HOME, normalise
from .names import shown_name
from .texting import NO, YES

log = logging.getLogger("daemons_levels.lead")

COMMAND = "lead"
TTL, ONE_ON_ONE, MOST, LISTED = 600.0, 1800.0, 1500, 8
KEY = Path.home() / ".daemons-text.json"
DAEMONS = Path.home() / "Projects" / "DAEMONS"
EUDAIMONIA, FIELDS = "http://127.0.0.1:4741", "http://127.0.0.1:4743"
NAVIGATOR = "hub"
# each lane's daemon, until FIELDS has been asked
TEAM = {"game": "BOOTROM", "story": "ORPHEUS", "audio": "SONGMUSAI", "art": "ARTSAI", "app": "ROVERCUB", "hub": "ROVERBYTE", "esp32": "DUALCORE",
        "pi-zero": "ROVERSEER", "playground": "ENSEMBLE", "docs": "PRIMER", "ops": "UPTIME", "body": ""}
PROJECT = {"app": "companion", "hub": "companion", "esp32": "companion", "pi-zero": "companion", "playground": "eudaimonia", "body": "embodied"}
QUESTS = {"companion": "companion", "daemons": "daemons", "game": "daemons", "eudaimonia": "eudaimonia", "embodied": "embodied"}
PRIORITIES = {"low": "Low", "normal": "Normal", "medium": "Normal", "high": "High", "urgent": "Urgent", "top": "Urgent"}

ASK = "{what}\nDo it? (yes or no)"
PUBLIC = "\n(Tickets are public.)"
KEPT = "OK, I left it alone"
DONE = "Done 🐾 {what}"
FAILED = "That didn't work: {why}"
UNSURE = "I can't tell if that went through. Check before asking again"
OFF = "That isn't turned on yet"
DOWN = "I can't reach the daemons just now 🐾"
MOMENT = "One moment, I'm still on your last text"
HELLO = "You're with {who}, who looks after {lane}. Text 'go home' to leave"
HOMEWARD = "RoverByte again 🐾"
WORDS_ONLY = "{who} only reads words. Text 'go home' to show me that"
NO_DAEMON = "No daemon looks after {lane} just now"
NOBODY = "Nobody else is there to answer"
NO_QUESTIONS = "Nothing is waiting on you 🐾"
QUESTIONS = "Text 'question 1' to read one, or 'answer 1: your words'"
NO_APPROVALS = "No time off or feats to approve 🐾"
APPROVALS = "Text 'grant 1' or 'decline 1'"
NO_LIST = "I don't have a number {n}. Text '{ask}' to see the list"
NO_FIELD = "I don't know that Field. There's {names}"
SCORE = "THE SCORE isn't set yet"
QUEST = "The {name} Quest: {open} open, {working} in hand, {closed} closed"
NAVIGATES = "The Navigator you text is {who}."
CONDUCTS = "Conductors: {names}"
NO_CONDUCTORS = "Nobody is a Conductor yet"


class Wrong(Exception):
    """said to the lead as it is"""


class Told(Wrong):
    """nothing went wrong: just said"""


class Unsure(Exception):
    """it may or may not have been done"""


def tickets(*args: str) -> str:
    """DAEMONS' ticket tool, as the hub lane. A value goes as --flag=value, so no word of it is ever read as a flag."""
    try:
        r = subprocess.run(["python3", str(DAEMONS / "tools" / "tickets.py"), *args, f"--lane={NAVIGATOR}"], cwd=DAEMONS, capture_output=True, text=True,
                           timeout=90, stdin=subprocess.DEVNULL)
    except subprocess.TimeoutExpired:
        raise Unsure from None
    except OSError as e:
        raise Wrong(type(e).__name__) from None
    if r.returncode:
        lines = (r.stderr.strip() or r.stdout.strip()).splitlines()
        raise Wrong(lines[-1][:200] if lines else "the ticket tool failed")
    return r.stdout.strip()


_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))       # this machine only, never through a proxy


def web(method: str, url: str, body: dict | None = None, key: bool = True, timeout: float = 20.0) -> dict:
    headers = {"content-type": "application/json"}
    if key:
        try:
            headers["X-Text-Key"] = str(json.loads(KEY.read_text())["key"])
        except (OSError, ValueError, KeyError, TypeError):
            raise Wrong(OFF) from None
    req = urllib.request.Request(url, method=method, headers=headers, data=None if body is None else json.dumps(body).encode())
    try:
        with _OPENER.open(req, timeout=timeout) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        if e.code == 401:
            raise Wrong(OFF) from None
        raise Wrong(_said(e) or f"it answered {e.code}") from None
    except urllib.error.URLError as e:
        if isinstance(e.reason, ConnectionRefusedError) or method == "GET":
            raise Wrong(DOWN) from None
        raise Unsure from None
    except (OSError, ValueError):
        if method == "GET":
            raise Wrong(DOWN) from None
        raise Unsure from None


def _said(e) -> str:
    try:
        return str(json.loads(e.read()).get("error") or "")[:200]
    except Exception:
        return ""


def key_of(s: str) -> str:
    m = re.fullmatch(r"([tceb])[- ]?0*(\d{1,5})", s.strip(), re.I)
    return f"{m.group(1).upper()}-{m.group(2)}" if m else ""


def flat(s: str) -> str:
    """one line, as a ticket's row must be"""
    return " ".join(s.replace("|", "/").split())[:MOST]


_LEAD = re.compile(r"^\s*(?:(?:hey|hi|ok|okay|please|rover|roverbyte)[\s,!]+)*(?:(?:can|could|would|will)\s+(?:you|u|ya)\s+)?(?:please\s+)?", re.I)
_T = r"(?P<t>[tceb]-?\d{1,5})"
_N = r"(?P<t>[tceb]-?\d{1,5}|\d{1,2})"
_WORDS = r"(?P<words>\S.*)"


class Grammar:
    """the sentences, for a team: built again when FIELDS says who holds each lane"""

    def __init__(self, team: dict[str, str]):
        self.lanes = {}
        for lane, name in team.items():
            for n in (lane, lane.replace("-", " "), name.lower()):
                if n:
                    self.lanes[n] = lane
        self.lanes["navigator"] = NAVIGATOR
        names = "|".join(re.escape(n) for n in sorted(self.lanes, key=len, reverse=True))
        suffix = r"(?:'s)?\s+(?:lane|daemon|agent|team)"
        w = rf"(?:the\s+)?(?P<who>{names})(?:{suffix})?(?![\w-])"
        w2 = w.replace("?P<who>", "?P<whom>")
        sure = rf"(?:the\s+)?(?P<who>{names}){suffix}(?![\w-])"      # "talk to Packet" is PERSPECTIVE's
        do = rf"(?:tell|have|ask|get)\s+{w}\s+(?:to\s+)?"
        self.rules = [(kind, re.compile(p, re.I | re.S)) for kind, p in (
            ("ticket", rf"(?:(?:tell|have|ask|get)\s+{w2}\s+(?:to\s+)?)?(?:make|open|create|file|add|start)\s+(?:me\s+)?(?:an?\s+|another\s+)?(?:new\s+)?ticket"
                       rf"(?:\s+(?:for|to)\s+{w})?\s*[:,-]?\s*(?:(?:to|about|for|saying|that\s+says)\s+)?{_WORDS}"),
            ("note", rf"(?:(?:add|put|leave|make)\s+)?(?:an?\s+)?note\s+(?:(?:on|to|in|for)\s+)?{_T}\s*[:,-]?\s*(?:saying\s+)?{_WORDS}"),
            ("priority", rf"(?:make|set|change|mark|move|put)\s+{_T}(?:'s)?(?:\s+priority)?(?:\s+(?:to|as|at))?\s+(?P<level>{'|'.join(PRIORITIES)})(?:\s+priority)?"),
            ("assign", rf"(?:give|assign|hand|move|pass)\s+{_T}\s+(?:over\s+)?to\s+{w}"),
            ("pause", rf"(?:pause|{do}(?:pause|stop|stop\s+working|take\s+a\s+break))(?:\s+{w2})?"),
            ("resume", rf"(?:resume|unpause|{do}(?:resume|carry\s+on|keep\s+going|start\s+again|unpause))(?:\s+{w2})?"),
            ("next", rf"{do}(?:work\s+on|do|start(?:\s+on)?|take|pick\s+up)\s+{_T}(?:\s+(?:next|first|now))?"),
            ("nextwords", rf"{do}(?:work\s+on|do|start(?:\s+on)?)\s+(?P<words>\S.*?)\s+(?:next|first|now)"),
            ("dmail", rf"(?:send\s+)?(?:an?\s+)?d-?mail\s+(?:to\s+)?{w}\s*[:,-]?\s*(?:saying\s+)?{_WORDS}"),
            ("dmail", rf"send\s+{w}\s+an?\s+d-?mail\s*[:,-]?\s*(?:saying\s+)?{_WORDS}"),
            ("post", rf"(?:post|say)\s+(?:in|to)\s+(?:the\s+)?(?P<field>[\w][\w &'-]{{0,38}}?)(?:\s+field)?\s*:\s*{_WORDS}"),
            ("speak", rf"(?:(?:let\s+me|i\s+want\s+to|i'd\s+like\s+to)\s+(?:speak|talk|chat)\s+(?:with|to)|(?:start\s+|have\s+)?(?:an?\s+)?(?:1[: -]?(?:on[ -])?1|one[ -]on[ -]one)\s+with|speak\s+(?:with|to))\s+{w}"),
            ("speak", rf"(?:talk|chat)\s+(?:to|with)\s+{sure}"),
            ("working", rf"what(?:'s|\s+is|s)\s+{w}\s+(?:working\s+on|doing|up\s+to|on)(?:\s+(?:now|today|right\s+now))?"),
            ("once", rf"ask\s+{w}\s*[:,]\s*{_WORDS}"),
            ("questions", r"(?:(?:are\s+there\s+|do\s+i\s+have\s+)?any|what\s+are\s+(?:the|my)|what's|show(?:\s+me)?|list|show\s+me\s+the|list\s+the)?\s*open\s+questions"
                          r"|what(?:'s|\s+is|s)\s+waiting\s+(?:on|for)\s+me|what\s+do\s+(?:you|they|the\s+daemons)\s+need\s+from\s+me"),
            ("question", rf"(?:(?:show|read)(?:\s+me)?\s+)?question\s+(?:on\s+)?{_N}"),
            ("answer", rf"answer\s+(?:question\s+)?{_N}\s*(?:[:,-]|\bwith\b|\s)\s*{_WORDS}"),
            ("approvals", r"(?:any(?:thing)?|what|are\s+there\s+any|show(?:\s+me)?|list)?\s*(?:(?:needs?\s+|to\s+)approv(?:e|al|ing)|approvals|time[ -]off\s+requests|feats)"),
            ("rule", r"(?P<rule>grant|decline)\s+(?P<n>\d{1,2})"),
            ("rule", r"(?P<rule>approve|decline)\s+(?:the\s+)?(?:time[ -]off|feat)\s+(?P<n>\d{1,2})"),
            ("quest", rf"how(?:'s|\s+is|s)\s+(?:the\s+)?(?P<quest>{'|'.join(QUESTS)})\s+quest(?:\s+(?:going|doing))?"),
            ("roles", r"who(?:'s|\s+is|\s+are|s)\s+(?:the\s+|our\s+|my\s+)?(?:navigators?|conductors?)(?:\s+(?:and|or)\s+(?:the\s+)?(?:navigators?|conductors?))?"),
        )]

    def read(self, text: str) -> dict | None:
        whole = " ".join(text.replace("’", "'").split(" ")).strip()
        if re.fullmatch(r"(?:hey\s+)?(?:rover,?\s+)?what(?:'s|\s+is)\s+THE\s+SCORE\W*", whole):     # in capitals: not a hockey game's
            return {"do": "score"}
        # with its polite opening, and without it: "Rover, pause art", "RoverByte ..." may be a daemon's name too
        body = whole[_LEAD.match(whole).end():]
        for kind, rx in self.rules:
            m = rx.fullmatch(body) or rx.fullmatch(re.sub(r"[\s.!?]+$", "", re.sub(r"\s+(?:please|thanks|thank you)[\s.!?]*$", "", body, flags=re.I)))
            if not m:
                continue
            g = {k: v for k, v in m.groupdict().items() if v}
            for k in ("who", "whom"):
                if k in g:
                    g[k] = self.lanes[g[k].lower()]
            if kind in ("pause", "resume"):
                if bool("who" in g) == bool("whom" in g):
                    continue                    # "pause", or two names
                g["who"] = g.get("who") or g["whom"]
            if "t" in g and not g["t"].isdigit():
                g["t"] = key_of(g["t"])
            return {"do": kind, **g}
        return None


class Lead:
    def __init__(self, run=tickets, call=web, home=lambda chat: None, clock=time.monotonic, today=lambda: time.strftime("%Y-%m-%d")):
        """`home(chat)`: a 1:1 starts, so any form the chat is in ends"""
        self.run, self.call, self.home, self.clock, self.today = run, call, home, clock, today
        self.team, self.grammar = dict(TEAM), Grammar(TEAM)
        self._waiting: dict[str, tuple[float, dict]] = {}       # chat -> a change shown, not yet said yes to
        self._lists: dict[tuple[str, str], tuple[float, list]] = {}
        self._with: dict[str, tuple[float, str]] = {}           # chat -> the lane it is in a 1:1 with
        self._lock = threading.Lock()

    # ---- on the gateway's loop
    def read(self, chat: str, text: str, media: bool = False) -> tuple[str, dict] | None:
        """what this text asks for, or None. `talk` is asked after every other command has had its look."""
        t = normalise(text.replace("’", "'"))
        with self._lock:
            w = self._waiting.pop(chat, None)                   # any text at all: a later "yes" is to something else
        if w is not None and self.clock() - w[0] < TTL and not media:
            if t in YES:
                return COMMAND, {"do": "yes", "change": w[1]}   # taken, so it can only be done once
            if t in NO:
                return COMMAND, {"do": "no"}
        if self.lane(chat) and t in HOME:
            return COMMAND, {"do": "leave"}
        got = None if media else self.grammar.read(text)
        return (COMMAND, got) if got else None

    def lane(self, chat: str) -> str | None:
        with self._lock:
            w = self._with.get(chat)
            if w and self.clock() - w[0] >= ONE_ON_ONE:
                del self._with[chat]
                w = None
            return w[1] if w else None

    def talk(self, chat: str, text: str, media: bool = False) -> tuple[str, dict] | None:
        lane = self.lane(chat)
        if not lane:
            return None
        return COMMAND, {"do": "say", "who": lane, "words": text.strip(), "media": media or not text.strip()}

    def leave(self, chat: str) -> None:
        with self._lock:
            self._with.pop(chat, None)
            self._waiting.pop(chat, None)

    # ---- on a worker thread
    def answer(self, chat: str, a: dict) -> str:
        try:
            return getattr(self, "_" + a["do"])(chat, a)
        except Unsure:
            return UNSURE
        except Wrong as e:
            return str(e) if isinstance(e, Told) or str(e) in (OFF, DOWN) else FAILED.format(why=e)

    def _name(self, lane: str) -> str:
        n = self.team.get(lane) or ""
        return f"{shown_name(n)} ({lane})" if n else lane

    def _roster(self) -> list[dict]:
        rows = [r for r in self.call("GET", FIELDS + "/api/roster").get("roster") or [] if isinstance(r, dict) and r.get("lane")]
        team = {**{l: "" for l in TEAM}, **{str(r["lane"]): str(r.get("name") or "") for r in rows}}
        if rows and team != self.team:
            self.team, self.grammar = team, Grammar(team)
        return rows

    def _show(self, chat: str, what: str, change: dict, public: bool = False) -> str:
        with self._lock:
            self._waiting[chat] = (self.clock(), change)
        return ASK.format(what=what + (PUBLIC if public else ""))

    def _listed(self, chat: str, kind: str, n: str, ask: str):
        with self._lock:
            at, rows = self._lists.get((chat, kind), (0.0, []))
        if not rows or self.clock() - at >= TTL or not 1 <= int(n) <= len(rows):
            raise Told(NO_LIST.format(n=n, ask=ask))
        return rows[int(n) - 1]

    # -- shown first
    def _ticket(self, chat, a):
        lane = a.get("who") or (a.get("whom") if a.get("whom") != NAVIGATOR else None) or NAVIGATOR
        words = flat(a["words"])
        return self._show(chat, f"Open a ticket for {self._name(lane)}:\n“{words}”", {"do": "ticket", "who": lane, "words": words}, public=True)

    def _note(self, chat, a):
        words = flat(a["words"])
        return self._show(chat, f"Add a note to {a['t']}:\n“{words}”", {"do": "note", "t": a["t"], "words": words}, public=True)

    def _priority(self, chat, a):
        level = PRIORITIES[a["level"].lower()]
        return self._show(chat, f"Set {a['t']} to {level}.", {"do": "priority", "t": a["t"], "level": level})

    def _assign(self, chat, a):
        return self._show(chat, f"Give {a['t']} to {self._name(a['who'])}.", {"do": "assign", "t": a["t"], "who": a["who"]})

    def _next(self, chat, a):
        return self._show(chat, f"Have {self._name(a['who'])} take {a['t']} next: theirs, and Urgent.", {"do": "next", "t": a["t"], "who": a["who"]})

    def _nextwords(self, chat, a):
        words = flat(a["words"])
        return self._show(chat, f"D-Mail {self._name(a['who'])}, to work on this next:\n“{words}”",
                          {"do": "dmail", "who": a["who"], "subject": "Next", "words": f"Please work on this next: {words}"})

    def _pause(self, chat, a):
        return self._show(chat, f"Pause {self._name(a['who'])}. Nothing wakes it until you text 'resume {a['who']}'.", {"do": "stop", "who": a["who"], "on": True})

    def _resume(self, chat, a):
        return self._show(chat, f"Let {self._name(a['who'])} work again.", {"do": "stop", "who": a["who"], "on": False})

    def _dmail(self, chat, a):
        words = a["words"].strip()[:MOST]
        return self._show(chat, f"D-Mail {self._name(a['who'])}:\n“{words}”", {"do": "dmail", "who": a["who"], "subject": flat(words)[:80], "words": words})

    def _post(self, chat, a):
        fields = sorted({str(r.get("field")) for r in self._roster() if r.get("field")})
        asked, words = a["field"].strip().lower(), a["words"].strip()[:MOST]
        to = {"unified": "", "all": "", "every": "", "all fields": ""}.get(asked, next((f for f in fields if f.lower() == asked), None))
        if to is None:
            return NO_FIELD.format(names=", ".join([*fields, "Unified"]))
        return self._show(chat, f"Post in {to or 'the Unified'} Field:\n“{words}”", {"do": "post", "field": to, "words": words})

    def _rule(self, chat, a):
        what, rulings = self._listed(chat, "approvals", a["n"], "any approvals")
        yes = a["rule"].lower() != "decline"
        send = rulings[0 if yes else 1]
        return self._show(chat, f"{'Approve' if yes else 'Decline'}: {what}", {"do": "rule", "send": send})

    def _answer(self, chat, a):
        t = a["t"] if not a["t"].isdigit() else self._listed(chat, "questions", a["t"], "open questions")
        words, choice = a["words"].strip()[:MOST], None
        choices = self._choices(t)
        pick = re.fullmatch(r"(?:choice\s+|option\s+)?(\d)", words, re.I)
        if choices and pick and 1 <= int(pick.group(1)) <= len(choices):
            choice = choices[int(pick.group(1)) - 1]
        else:
            choice = next((c for c in choices if c.lower() == words.lower()), None)
        return self._show(chat, f"Answer {t}:\n“{choice or words}”", {"do": "answer", "t": t, "words": "" if choice else words, "choice": choice}, public=True)

    # -- told
    def _look(self, t: str) -> dict:
        j = self.call("GET", f"{EUDAIMONIA}/api/ticket/{urllib.parse.quote(t)}", key=False)
        return j.get("ticket") if isinstance(j.get("ticket"), dict) else j

    def _choices(self, t: str) -> list[str]:
        return [str(c) for c in self._look(t).get("choices") or []]

    def _board(self) -> dict:
        b = self.call("GET", EUDAIMONIA + "/api/board", key=False).get("board")
        if not isinstance(b, dict):
            raise Wrong(DOWN)
        return b

    def _questions(self, chat, a):
        rows = [r for r in self._board().get("waiting") or [] if r.get("id")]
        if not rows:
            return NO_QUESTIONS
        with self._lock:
            self._lists[chat, "questions"] = (self.clock(), [r["id"] for r in rows[:LISTED]])
        out = [f"{i}. {r['id']}: {flat(str(r.get('title')))[:90]}" for i, r in enumerate(rows[:LISTED], 1)]
        return "\n".join(out + ([f"and {len(rows) - LISTED} more"] if len(rows) > LISTED else []) + [QUESTIONS])

    def _question(self, chat, a):
        t = a["t"] if not a["t"].isdigit() else self._listed(chat, "questions", a["t"], "open questions")
        k = self._look(t)
        q = str(k.get("question") or k.get("title") or "").strip()[:900]
        return "\n".join([f"{t}: {q}", *(f"{i}. {c}" for i, c in enumerate(k.get("choices") or [], 1)), f"Text 'answer {t}: your words'" + (" (or a number)" if k.get("choices") else "")])

    def _approvals(self, chat, a):
        rows = []
        for n in self.call("GET", EUDAIMONIA + "/api/notices").get("standing") or []:
            sends = [r.get("send") for r in n.get("rulings") or [] if isinstance(r.get("send"), dict)]
            if len(sends) == 2 and all(s.get("do") in ("rule-time-off", "rule-feat") for s in sends):      # never a rung
                said = flat(str(n.get("said") or ""))[:120]
                rows.append((f"{self._name(str(n.get('lane')))} {n.get('title')}" + (f" (“{said}”)" if said else ""), sends))
        if not rows:
            return NO_APPROVALS
        with self._lock:
            self._lists[chat, "approvals"] = (self.clock(), rows[:LISTED])
        return "\n".join([f"{i}. {w}" for i, (w, _) in enumerate(rows[:LISTED], 1)] + [APPROVALS])

    def _quest(self, chat, a):
        b, ident = self._board(), QUESTS[a["quest"].lower()]
        p = next((p for p in b.get("projects") or [] if p.get("ident") == ident), None)
        if p is None:
            raise Wrong(DOWN)
        hand = [t for l in b.get("lanes") or [] for t in l.get("working") or [] if t.get("project") == ident]
        hand.sort(key=lambda t: str(t.get("updated") or ""), reverse=True)
        return "\n".join([QUEST.format(name=ident, open=p.get("open"), working=p.get("working"), closed=p.get("closed")),
                          *(f"• {t['id']}: {flat(str(t.get('title')))[:80]}" for t in hand[:3])])

    def _score(self, chat, a):
        return SCORE

    def _roles(self, chat, a):
        names = [self._name(str(r["lane"])) for r in self._roster() if "conductor" in str(r.get("role") or "")]
        return NAVIGATES.format(who=self._name(NAVIGATOR)) + " " + (CONDUCTS.format(names=", ".join(names)) if names else NO_CONDUCTORS)

    # -- talk
    def _turn(self, to: dict, words: str) -> str:
        got = self.call("POST", FIELDS + "/api/turn", {**to, "text": words[:4000]}, timeout=240.0)
        out = [(f"{self._name(str(r['lane']))}: " if r.get("lane") else "") + str(r.get("text") or "") for r in got.get("answers") or []]
        return "\n\n".join(out) or NOBODY

    def _speak(self, chat, a):
        if a["who"] not in {r["lane"] for r in self._roster()}:     # it is there, and the key good, before anyone is said to listen
            return NO_DAEMON.format(lane=a["who"])
        self.home(chat)
        with self._lock:
            self._with[chat] = (self.clock(), a["who"])
        return HELLO.format(who=shown_name(self.team.get(a["who"]) or a["who"]), lane=a["who"])

    def _say(self, chat, a):
        who = shown_name(self.team.get(a["who"]) or a["who"])
        with self._lock:
            if chat in self._with:
                self._with[chat] = (self.clock(), a["who"])
        if a.get("media"):
            return WORDS_ONLY.format(who=who)
        try:
            return self._turn({"lane": a["who"]}, a["words"])
        except Unsure:
            return DOWN
        except Wrong as e:
            if str(e) in (OFF, DOWN):
                self.leave(chat)
                return f"{e}. {HOMEWARD}"
            raise

    def _once(self, chat, a):
        try:
            return self._turn({"lane": a["who"]}, a["words"].strip())
        except Unsure:
            return DOWN

    def _working(self, chat, a):
        return self._once(chat, {**a, "words": "What are you working on?"})

    def _leave(self, chat, a):
        self.leave(chat)
        return HOMEWARD

    # -- done, on the lead's yes
    def _no(self, chat, a):
        return KEPT

    def _yes(self, chat, a):
        c, said = a["change"], f"The user, {self.today()}, by text to RoverByte"
        do = c["do"]
        log.info("daemons_levels: the project lead said yes by text to: %s", do)        # never the words
        if do == "ticket":
            title, _, rest = c["words"].partition(". ")
            if len(title) > 120:
                title, rest = c["words"][:117].rsplit(" ", 1)[0] + "...", c["words"]
            out = self.run("new", f"--project={PROJECT.get(c['who'], 'daemons')}", f"--title={title}", f"--body={rest}", f"--from={said}", f"--to={c['who']}")
            return DONE.format(what=out.split("  ")[0])
        if do == "note":
            self.run("note", c["t"], f"--text={said}: {c['words']}")
            return DONE.format(what=f"It's on {c['t']}")
        if do == "priority":
            self.run("assign", c["t"], f"--priority={c['level']}", f"--note={said}: {c['level']}.")
            return DONE.format(what=f"{c['t']} is {c['level']}")
        if do == "assign":
            self.run("assign", c["t"], f"--to={c['who']}", f"--note={said}: for lane {c['who']}.")
            return DONE.format(what=f"{c['t']} is with {self._name(c['who'])}")
        if do == "next":
            self.run("assign", c["t"], f"--to={c['who']}", "--priority=Urgent", f"--note={said}: lane {c['who']} to take this next.")
            return DONE.format(what=f"{c['t']} is next for {self._name(c['who'])}")
        if do == "stop":
            self.call("POST", EUDAIMONIA + "/api/stop", {"which": c["who"], "on": c["on"]})
            return DONE.format(what=f"{self._name(c['who'])} is {'paused' if c['on'] else 'working again'}")
        if do == "dmail":
            self.call("POST", FIELDS + "/api/dmail", {"to": c["who"], "subject": c["subject"], "body": c["words"]})
            return DONE.format(what=f"It's in {self._name(c['who'])}'s D-Mail")
        if do == "post":
            return self._turn({"field": c["field"]} if c["field"] else {"all": True}, c["words"])
        if do == "rule":
            self.call("POST", EUDAIMONIA + "/api/company/log", c["send"])
            return DONE.format(what="They'll see it")
        r = self.call("POST", f"{EUDAIMONIA}/api/ticket/{urllib.parse.quote(c['t'])}/answer", {"text": c["words"], "choice": c["choice"]})
        return DONE.format(what=f"{c['t']} will have it once the tickets are back" if r.get("kept") else f"{c['t']} has your answer")
