"""C-748 (docs/HERMES.md 7): the commands, answered without the model.

The door matches a text against the hub's command table and, for a sender whose level it knows, schedules
`Replies.answer` on the gateway's loop. Every hub call and every file write runs on this module's own worker threads,
never on the loop and never on Hermes's executor; only the sends are awaited on the loop. What is sent:

  speak   the chat's form says the words (at most 300 characters; the hub makes them sayable) -- a voice message
          (C-762) what is in {braces} is answered as that daemon first, and the answer said
  look    the form's sprite, x4 -- an image
  sing    the form's own song -- a voice message; while not all of it is found, a line after it
  help    what this person can text
  which   the daemons a chat can talk to
  become, back  Task 5's lines (Forms checks canSwitchDaemon with the level passed)
  stopNew the sender hears of no more new daemons

Each file is written under `$HERMES_HOME/audio_cache/` or `image_cache/` (media.py's roots, which the attachment guard
allows), in a folder named by its bytes, under the name iMessage
shows it (names.py: `RoverByte - speaks 2.m4a`), and sent by path through the adapter, so it still passes the
guard (attach.py). Any failure of the hub sends the one line DOWN and stops.
"""
from __future__ import annotations

import asyncio
import base64
import binascii
import concurrent.futures
import hashlib
import logging
import os
import tempfile
from pathlib import Path

from . import lead, texting
from .admin import COMMANDS as ADMIN
from .names import Names, shown_name
from .perspective import DOWN, ROVERBYTE, labelled

log = logging.getLogger("daemons_levels.replies")

MAX_SPEAK = 300
MEDIA_TIMEOUT = 90.0                # a voice or a song is made on the hub (TTS, the mixer, ffmpeg): off the loop
ASK_TIMEOUT = 180.0                 # C-762: a mind answers up to two {asks} first
WORKERS = 2
MAX_PENDING = 8                     # answers waiting or running at once; past this a command is dropped unanswered
EXT = {"audio/mp4": "m4a", "audio/wav": "wav", "image/png": "png"}

SING_LATER = "I'm still finding my song 🎶"                                            # DRAFT
WHICH = "I can be: {names}"                                                           # DRAFT
STOPPED = "OK — no more new-daemon texts"                                             # DRAFT
SPEAK_WHAT = "What should I say? Text 'speak' and the words 🐾"                        # DRAFT

# DRAFT, all of them: what `help` says
HELP_HEAD = "Here's what you can text me 🐾"
HELP_LINES = (("speak", "• speak hello there: I say it out loud"),
              ("speak", "• speak {who are you}: I answer out loud"),
              ("sing", "• sing your song"),
              ("look", "• what do you look like: I send a picture"),
              ("which", "• which daemons: who's here to talk with"),
              ("stopNew", "• stop new daemons: no more texts when one arrives"))
HELP_OTHERS = ("• call {name}: talk with {name} instead of me",
               "• @{name}: hello: ask {name} just one thing",
               "• go home (or end, exit, quit): brings RoverByte back")
HELP_ADMIN = "• who's waiting: people not on your list, for you to approve"
HELP_TEXT = "• text Mom: hello: I'll text someone in my contacts"
HELP_LEAD = "• let me speak with Bootrom, open questions, open a ticket for art: your project's daemons"
HELP_HERE = "Here now: {names}"
HELP_ALONE = "No other daemons are here yet. Send one over from your game and you can talk with it."
HELP_MAKE = "Or just talk to me. I can make pictures, songs and music videos too."
HELP_TALK = "Or just talk to me."


def default_home(env=None) -> Path:
    env = os.environ if env is None else env
    return Path(env.get("HERMES_HOME") or Path.home() / ".hermes")


class Replies:
    def __init__(self, hub, forms, home: Path | str):
        self.hub, self.forms, self.home = hub, forms, Path(home)
        self._pool: concurrent.futures.ThreadPoolExecutor | None = None
        self.names = Names(hub, self.home)
        self.table = lambda: None           # register(): the hub's command table, for `help`; None: not known
        self.texting = None                 # register(): C-792
        self.admin = None                   # register(): C-765
        self.lead = None                    # register(): C-767
        self._busy: set[str] = set()        # chats with an answer waiting or running: touched only on the loop

    def _executor(self):
        if self._pool is None:
            self._pool = concurrent.futures.ThreadPoolExecutor(WORKERS, thread_name_prefix="daemons_levels-reply")
        return self._pool

    def close(self) -> None:
        if self._pool is not None:
            self._pool.shutdown(wait=False, cancel_futures=True)
            self._pool = None

    async def answer(self, adapter, chat: str, sender: str, cmd: str, arg: str, level: dict) -> None:
        """Answer one command in `chat`. Never raises. The door calls this only for a sender whose level it knows."""
        if not isinstance(level, dict) or not level:
            return
        if chat in self._busy or len(self._busy) >= MAX_PENDING:
            if cmd == lead.COMMAND:
                await self._deliver(adapter, chat, "text", lead.MOMENT)
            return                          # one answer per chat at a time, and only so many: a flood is dropped
        self._busy.add(chat)
        unsure = []
        try:
            loop = asyncio.get_running_loop()
            try:
                out = await loop.run_in_executor(self._executor(), self._work, chat, sender, cmd, arg or "", level)
            except Exception:
                log.exception("daemons_levels: could not answer the command %r", cmd)
                out = [("text", DOWN)]
            for kind, what in out:
                if kind == "to":            # C-792: a text to one of the contacts, then whether it went
                    try:
                        sent = await texting.send(adapter, what[0], what[2])
                    except Exception:
                        log.exception("daemons_levels: could not text a contact")
                        sent = False
                    if callable(sent):
                        unsure.append((sent, what[1]))
                        continue
                    kind, what = "text", (texting.SENT if sent else texting.NOT_SENT).format(name=what[1])
                if not await self._deliver(adapter, chat, kind, what):
                    break
        finally:
            self._busy.discard(chat)
        for look, name in unsure:           # minutes, perhaps: the chat is free for other commands meanwhile
            await texting.settle(look, lambda words: self._deliver(adapter, chat, "text", words), name)

    async def _deliver(self, adapter, chat, kind, what) -> bool:
        try:
            if kind == "voice":
                r = await adapter.send_voice(chat, what)
            elif kind == "image":
                r = await adapter.send_image_file(chat, what)
            else:
                r = await adapter.send(chat, what)
        except Exception:
            log.exception("daemons_levels: could not send a command's answer")
            return False
        if getattr(r, "success", True) is False:
            log.warning("daemons_levels: a command's %s was not sent: %s", kind, getattr(r, "error", None))
            return False
        return True

    # ---- on a worker thread
    def _work(self, chat: str, sender: str, cmd: str, arg: str, level: dict) -> list[tuple[str, str]]:
        """What to send, in order: [("voice"|"image"|"text", a path or a line)]."""
        if cmd in ADMIN:                    # C-765: the door sends these only from an owner's own DM
            return [("text", self.admin.answer(chat, cmd, arg))] if self.admin is not None else []
        if cmd == lead.COMMAND:             # C-767: the same
            return [("text", self.lead.answer(chat, arg))] if self.lead is not None else []
        if cmd in texting.COMMANDS:
            return self.texting.answer(chat, cmd, arg) if self.texting is not None else []
        species = self.forms.form(chat)
        if cmd == "speak":
            text = " ".join(arg.split())[:MAX_SPEAK].strip()
            if not text:
                return [("text", self._says(species, SPEAK_WHAT))]
            if "{" in text:                 # C-762: the hub answers what is in the braces, then says the answer
                own = level.get("id") == "owner" and ";-;" in chat      # the door's OWNER_LEVEL has no tools
                v = self.hub.speak(species, text, timeout=ASK_TIMEOUT, own=own)
            else:
                v = self.hub.speak(species, text, timeout=MEDIA_TIMEOUT)
            path = self._keep_audio(chat, species, "speaks", v)
            return [("voice", path)] if path else [("text", DOWN)]
        if cmd == "look":
            png = self.hub.art(species, timeout=MEDIA_TIMEOUT)
            path = self._keep("image_cache", "art", "image/png", png,
                              self.names.action(chat, species, "poses")) if png else None
            return [("image", path)] if path else [("text", DOWN)]
        if cmd == "sing":
            s = self.hub.song(species, timeout=MEDIA_TIMEOUT)
            path = self._keep_audio(chat, species, "sings", s, (s or {}).get("title"))
            if not path:
                return [("text", DOWN)]
            return [("voice", path)] + ([("text", self._says(species, SING_LATER))] if s["share"] < 1 else [])
        if cmd == "help":
            return [("text", self._help(level))]
        if cmd == "which":
            rows = self.hub.daemons()
            if rows is None:
                return [("text", DOWN)]
            return [("text", WHICH.format(names=", ".join(str(d["name"]).upper() for d in rows)))]
        if cmd == "become":
            return [("text", self.forms.become(chat, arg, level))]
        if cmd == "back":
            return [("text", self.forms.back(chat, level))]
        if cmd == "stopNew":
            return [("text", STOPPED if self.hub.set_notify(sender, False) else DOWN)]
        log.warning("daemons_levels: no answer for the command %r", cmd)
        return []

    def _keep_audio(self, chat: str, species: int, verb: str, got: dict | None, title=None) -> str | None:
        if not got:
            return None
        try:
            data = base64.b64decode(got["audioBase64"], validate=True)
        except (binascii.Error, ValueError, KeyError, TypeError):
            return None
        if got.get("mime") not in EXT or not data:
            return None
        return self._keep("audio_cache", "audio", got["mime"], data, self.names.action(chat, species, verb, title))

    def _says(self, species: int, line: str) -> str:
        return line if species == ROVERBYTE else labelled(self.names.of(species), line)

    def _help(self, level: dict) -> str:
        """What this person can text, in one bubble: a command the hub has turned off is left out."""
        table = self.table()
        on = None if table is None else {c.get("id") for c in table if c.get("on", True)}
        rows = self.hub.daemons() or []
        others = [shown_name(d["name"]) for d in rows if d["species"] != ROVERBYTE]
        out = [HELP_HEAD]
        out += [line for cmd, line in HELP_LINES if on is None or cmd in on]
        if level.get("canSwitchDaemon"):
            if others:
                out += [line.format(name=others[0]) for line in HELP_OTHERS] + [HELP_HERE.format(names=", ".join(others))]
            else:
                out.append(HELP_ALONE)
        if level.get("id") == "owner" and self.admin is not None:
            out.append(HELP_ADMIN)
            if self.texting is not None:
                out.append(HELP_TEXT)
            if self.lead is not None:
                out.append(HELP_LEAD)
        out.append(HELP_MAKE if level.get("tools", "owner") != "chat" else HELP_TALK)
        return "\n".join(out)

    def _keep(self, folder: str, kind: str, mime, data: bytes, name: str | None = None) -> str | None:
        """Write `data` as <home>/<folder>/daemons-<kind>-<sha1>.<ext> (once: the name is its content), or with a
        `name` as <home>/<folder>/daemons-<kind>-<sha1>/<name>.<ext>, and give its path; None when the mime is not one we send or nothing could be written."""
        ext = EXT.get(mime)
        if not ext or not data:
            return None
        d = self.home / folder
        stem = f"daemons-{kind}-{hashlib.sha1(data).hexdigest()}"
        if name:
            d, stem = d / stem, name
        p = d / f"{stem}.{ext}"
        try:
            if not p.is_file():
                d.mkdir(parents=True, exist_ok=True)
                fd, tmp = tempfile.mkstemp(prefix=".daemons-", suffix=".tmp", dir=d)
                try:
                    with os.fdopen(fd, "wb") as f:
                        f.write(data)
                    os.replace(tmp, p)
                except BaseException:
                    Path(tmp).unlink(missing_ok=True)
                    raise
        except OSError as e:
            log.warning("daemons_levels: could not keep a command's file in %s: %s", d, e)
            return None
        return str(p)
