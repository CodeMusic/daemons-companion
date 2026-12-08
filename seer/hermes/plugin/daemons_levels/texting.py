"""C-792 (the user, 2026-12-07): the owner asks RoverByte to text someone in its contacts, and it is really sent.

  "can u text Mom and ask how she is"    a line is written and shown; "yes" sends it, anything else does not
  "text Mom: dinner is at six"           exactly those words, sent at once

Only ever in an owner's own DM (the door calls `read` there and nowhere else), and never left to the model: a small one
says it has sent a text it has not. The model only writes the line. It goes to the top number on the person's card, in
their own chat. Every word said is DRAFT.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import threading
import time
import urllib.request

from . import contacts
from .commands import normalise

log = logging.getLogger("daemons_levels.texting")

COMMANDS = ("text", "textsend", "textno")
TTL, MOST = 600.0, 1000
QUIET, GIVE_UP, EVERY = 60.0, 300.0, 5.0     # past Hermes's own 30 seconds: when to say it is still checking, when to stop, how often to look
YES = {"yes", "y", "yep", "yeah", "yes please", "ok", "okay", "sure", "send", "send it", "yes send it", "yes send", "ok send it", "go ahead", "do it"}
NO = {"no", "n", "nope", "no thanks", "cancel", "never mind", "nevermind", "don't", "dont", "don't send", "don't send it", "dont send it"}

DRAFT = "To {name} ({handle}):\n“{words}”\nSend it? (yes or no)"
WHAT = "What should I say? Text 'text {name}: your words'"
CANT = "I couldn't write that one. Text 'text {name}: your words' and I'll send them"
WHICH = "Which one? {names}"
SENT = "Sent to {name} 🐾"
NOT_SENT = "I couldn't send that to {name}"
CHECKING = "Still checking that your text to {name} went. Don't send it again yet"
UNSURE = "I'm not sure that went to {name}. Check Messages before you try again"
KEPT = "OK, not sent"
PROMPT = ("You are Rover, a friendly dog who sends texts for {owner}. {owner} asked you: \"{asked}\"\n"
          "Write the text to send to {name}, one or two short sentences, from you: say it's Rover and that {owner} asked. "
          "Add no news of your own. Answer with the words of the text only.")

_LEAD = r"^\s*(?:(?:hey|hi|ok|okay|please|rover|roverbyte)[\s,!]+)*(?:(?:can|could|would|will)\s+(?:you|u|ya)\s+)?(?:please\s+)?"
_VERB = re.compile(_LEAD + r"(?:(?:send|shoot)\s+(?:a\s+|an\s+)?)?(?:text|message|imessage|msg)\s+(?:to\s+)?(?P<rest>\S.*)$", re.I | re.S)
_SEND = re.compile(_LEAD + r"(?:send|shoot)\s+(?P<who>\S.{0,60}?)\s+(?:a\s+|an\s+)?(?:text|message|imessage|msg)\b(?P<rest>.*)$", re.I | re.S)


def _asked(text: str) -> tuple[str, str] | None:
    """(what begins with the name, what must be all of the name or ''): None when it is not asking for a text."""
    text = text.replace("’", "'")
    m = _VERB.match(text)
    if m:
        return m.group("rest"), ""
    m = _SEND.match(text)
    return (m.group("who") + " " + m.group("rest").strip(), m.group("who")) if m else None


def find(rest: str, cards) -> tuple[list, str]:
    """The cards whose name opens `rest` (the longest name that does), and what follows the name."""
    best, out = 0, []
    for c in cards:
        full = c.name
        for n in {full, full.split()[0]}:
            m = re.match(re.escape(n) + r"(?![\w'])", rest, re.I)
            if m and m.end() >= best:
                out = [x for x in out if m.end() == best]
                best = m.end()
                if c not in out:
                    out.append(c)
    return out, rest[best:]


def write(prompt: str) -> str | None:
    """One line from Hermes's own model, with no tools."""
    try:
        from hermes_cli.config import read_raw_config
        m = read_raw_config()["model"]
        req = urllib.request.Request(m["base_url"].rstrip("/") + "/chat/completions", method="POST",
            data=json.dumps({"model": m["default"], "max_tokens": 1500, "messages": [{"role": "user", "content": prompt}]}).encode(),
            headers={"content-type": "application/json", "authorization": f"Bearer {m.get('api_key') or 'none'}"})
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read())["choices"][0]["message"]["content"]
    except Exception as e:
        log.warning("daemons_levels: no line could be written: %s", type(e).__name__)
        return None


def tidy(words: str | None) -> str:
    words = re.sub(r"<think>.*?</think>", "", words or "", flags=re.S)
    return " ".join(words.split()).strip().strip('"“”').strip()[:MOST]


class Texting:
    def __init__(self, reader=contacts.read, skip=lambda: set(), writer=write, clock=time.monotonic):
        self.reader, self.skip, self.writer, self.clock = reader, skip, writer, clock
        self._waiting: dict[str, tuple] = {}        # chat -> (when, name, handle, words)
        self._lock = threading.Lock()

    # ---- on the gateway's loop
    def read(self, chat: str, text: str) -> tuple[str, str] | None:
        t = normalise(text.replace("’", "'"))
        with self._lock:
            w = self._waiting.get(chat)
            if w is not None and (self.clock() - w[0] >= TTL or t not in YES):
                del self._waiting[chat]             # any other text: a later "yes" is to something else
            if w is not None and self.clock() - w[0] < TTL:
                if t in YES:
                    return "textsend", ""
                if t in NO:
                    return "textno", ""
        asked = _asked(text)
        if asked is None:
            return None
        hits, after = find(asked[0], self.reader() or [])
        if not hits or (asked[1] and not asked[0][:len(asked[0]) - len(after)].strip().lower() == asked[1].strip().lower()):
            return None                             # nobody in the contacts: it is talk
        return "text", text

    # ---- on a worker thread: [("text", words to the owner) | ("to", (handle, name, words))]
    def answer(self, chat: str, cmd: str, text: str) -> list[tuple]:
        if cmd == "textno":
            return [("text", KEPT)]
        if cmd == "textsend":
            with self._lock:
                w = self._waiting.pop(chat, None)   # taken, so it can only go once
            return [("to", w[1:])] if w else []
        asked = _asked(text)
        hits, after = find(asked[0], self.reader() or []) if asked else ([], "")
        to = {h: c for c in reversed(hits) for h in [x for x in c.handles if x not in self.skip()][:1]}
        if not to:
            return [("text", NOT_SENT.format(name="them"))]
        if len(to) > 1:
            return [("text", WHICH.format(names=", ".join(sorted({c.name for c in to.values()}))))]
        (handle, card), = to.items()
        first = card.name if asked[0].lower().startswith(card.name.lower()) else card.name.split()[0]
        if after.lstrip().startswith(":"):
            words = after.lstrip()[1:].strip()[:MOST]
            return [("to", (handle, first, words))] if words else [("text", WHAT.format(name=first))]
        if not re.search(r"\w", after):
            return [("text", WHAT.format(name=first))]
        owner = (os.environ.get("DAEMONS_OWNER_NAME") or "").strip() or "my owner"
        words = tidy(self.writer(PROMPT.format(owner=owner, asked=text.strip()[:MOST], name=first)))
        if not words:
            return [("text", CANT.format(name=first))]
        with self._lock:
            self._waiting[chat] = (self.clock(), handle, first, words)
        return [("text", DRAFT.format(name=first, handle=handle, words=words))]


async def _went(adapter, handle: str, words: str, since: float) -> bool | None:
    """Hermes says only that a send failed, and one that timed out may have gone: is it in their chat? None: can't tell.
    It is never sent again here."""
    try:
        got = await adapter._api_post("/api/v1/message/query", {"limit": 100, "offset": 0, "sort": "DESC", "after": int((since - 2) * 1000), "with": ["chat"]})
        mine = {}
        for m in got.get("data") or []:
            chats = [str(c.get("guid") or "").lower() for c in m.get("chats") or []]
            if m.get("isFromMe") and (m.get("dateCreated") or 0) >= (since - 2) * 1000 and any(";-;" in g and g.split(";-;")[-1] == handle.lower() for g in chats):
                body = m.get("text") or "".join(str(a.get("string") or "") for a in m.get("attributedBody") or [])
                mine.setdefault(" ".join(body.split()), m.get("error") or 0)
        parts = [" ".join(p.split()) for p in re.split(r"\n\s*\n", words) if p.strip()]      # each its own bubble
        if not parts or any(p not in mine for p in parts):
            return None
        return all(mine[p] == 0 for p in parts)
    except Exception:
        log.warning("daemons_levels: could not look whether a text to a contact went")
        return None


async def send(adapter, handle: str, words: str):
    """To this person's own chat: True it went, False it did not, or what to ask (`settle`) when it may have. Never by the bare handle, which Hermes
    may match to a group they are in."""
    got = await adapter._api_post("/api/v1/chat/query", {"limit": 1000, "offset": 0, "with": ["participants"]})
    chats = [c.get("guid") or "" for c in got.get("data") or []]
    guid = next((g for g in chats if g.split(";-;")[-1].lower() == handle.lower() and ";-;" in g), None)
    since = time.time()
    r = await (adapter.send(guid, words) if guid else adapter._create_chat_for_handle(handle, words))
    if getattr(r, "success", False) is True:
        return True
    if "connection attempts failed" in str(getattr(r, "error", "")).lower():
        return False                    # BlueBubbles was never reached
    log.warning("daemons_levels: Hermes said a text to a contact was not sent; looking whether it was")
    return lambda: _went(adapter, handle, words, since)


async def settle(look, say, name: str, sleep=asyncio.sleep) -> None:
    """Look until it is known whether a text went, and tell the owner once. It is never sent again."""
    waited, went, told_so = 0.0, await look(), False
    while went is None and waited < GIVE_UP:
        if waited >= QUIET and not told_so:
            await say(CHECKING.format(name=name))
            told_so = True
        await sleep(EVERY)
        waited += EVERY
        went = await look()
    log.info("daemons_levels: that text to a contact %s", {True: "went", False: "did not go", None: "could not be found"}[went])
    await say((UNSURE if went is None else SENT if went else NOT_SENT).format(name=name))
