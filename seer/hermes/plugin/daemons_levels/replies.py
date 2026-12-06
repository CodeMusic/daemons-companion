"""C-748 (docs/HERMES.md 7): the commands, answered without the model.

The door matches a text against the hub's command table and, for a sender whose level it knows, schedules
`Replies.answer` on the gateway's loop. Every hub call and every file write runs on this module's own worker threads,
never on the loop and never on Hermes's executor; only the sends are awaited on the loop. What is sent:

  speak   the chat's form says the words (at most 300 characters; the hub makes them sayable) -- a voice message
  look    the form's sprite, x4 -- an image
  sing    the form's own song -- a voice message; while not all of it is found, a line after it
  which   the daemons a chat can talk to
  become, back  Task 5's lines (Forms checks canSwitchDaemon with the level passed)
  stopNew the sender hears of no more new daemons

Each file is written under `$HERMES_HOME/audio_cache/` or `image_cache/` (media.py's roots, which the attachment guard
allows): a sprite as `daemons-art-<sha1 of the bytes>.png`, a voice or a song in a folder named by its bytes, as iMessage
shows it -- `RoverByte - speaks 2.m4a`, `RoverByte - sings 1.m4a` (a song's title, where the hub gives one; C-759) -- and sent by path through the adapter, so it still passes the
guard (attach.py). Any failure of the hub sends the one line DOWN and stops.
"""
from __future__ import annotations

import asyncio
import base64
import binascii
import concurrent.futures
import hashlib
import json
import logging
import os
import re
import tempfile
import threading
from pathlib import Path

from .perspective import DOWN

log = logging.getLogger("daemons_levels.replies")

MAX_SPEAK = 300
MEDIA_TIMEOUT = 90.0                # a voice or a song is made on the hub (TTS, the mixer, ffmpeg): off the loop
NAME_TIMEOUT = 5.0                  # a daemon's name, for its file: not worth waiting longer for
WORKERS = 2
MAX_PENDING = 8                     # answers waiting or running at once; past this a command is dropped unanswered
EXT = {"audio/mp4": "m4a", "audio/wav": "wav", "image/png": "png"}

SING_LATER = "I'm still finding my song 🎶"                                            # DRAFT
WHICH = "I can be: {names}"                                                           # DRAFT
STOPPED = "OK — no more new-daemon texts"                                             # DRAFT
SPEAK_WHAT = "What should I say? Text 'speak' and the words 🐾"                        # DRAFT


def default_home(env=None) -> Path:
    env = os.environ if env is None else env
    return Path(env.get("HERMES_HOME") or Path.home() / ".hermes")


def takes_path(home) -> Path:
    return Path(home) / "plugins" / "daemons_levels" / "takes.json"


# a daemon's name is kept in capitals; those with a capital inside are written as the project writes them
CASED = {n.upper(): n for n in ("RoverByte", "RoverCub", "CodeMusai", "CareMusai", "SeekMusai")}


def _safe(s) -> str:
    """Words fit for a file's name: letters, digits, spaces and a little punctuation, at most 40."""
    s = re.sub(r"[^\w '&!,()-]+", " ", s if isinstance(s, str) else "")
    return " ".join(s.split())[:40].strip()


def shown_name(name) -> str:
    n = _safe(name)
    return CASED.get(n, n.title() if n.isupper() else n) or "Daemon"


class Replies:
    def __init__(self, hub, forms, home: Path | str):
        self.hub, self.forms, self.home = hub, forms, Path(home)
        self._pool: concurrent.futures.ThreadPoolExecutor | None = None
        self._takes = threading.Lock()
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
            return                          # one answer per chat at a time, and only so many: a flood is dropped
        self._busy.add(chat)
        try:
            loop = asyncio.get_running_loop()
            try:
                out = await loop.run_in_executor(self._executor(), self._work, chat, sender, cmd, arg or "", level)
            except Exception:
                log.exception("daemons_levels: could not answer the command %r", cmd)
                out = [("text", DOWN)]
            for kind, what in out:
                if not await self._deliver(adapter, chat, kind, what):
                    break
        finally:
            self._busy.discard(chat)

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
        species = self.forms.form(chat)
        if cmd == "speak":
            text = " ".join(arg.split())[:MAX_SPEAK].strip()
            if not text:
                return [("text", SPEAK_WHAT)]
            v = self.hub.speak(species, text, timeout=MEDIA_TIMEOUT)
            path = self._keep_audio(chat, species, "speaks", v)
            return [("voice", path)] if path else [("text", DOWN)]
        if cmd == "look":
            png = self.hub.art(species, timeout=MEDIA_TIMEOUT)
            path = self._keep("image_cache", "art", "image/png", png) if png else None
            return [("image", path)] if path else [("text", DOWN)]
        if cmd == "sing":
            s = self.hub.song(species, timeout=MEDIA_TIMEOUT)
            path = self._keep_audio(chat, species, "sings", s, (s or {}).get("title"))
            if not path:
                return [("text", DOWN)]
            return [("voice", path)] + ([("text", SING_LATER)] if s["share"] < 1 else [])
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
        card = self.hub.card(species, timeout=NAME_TIMEOUT) or {}
        name = f"{shown_name(card.get('name'))} - {verb} {_safe(title) or self._take(chat, species, verb)}"
        return self._keep("audio_cache", "audio", got["mime"], data, name)

    def _take(self, chat: str, species: int, verb: str) -> int:
        """Which time this is that the daemon speaks (or sings) in this chat, counted in takes.json under a hash."""
        key = hashlib.sha256(f"{chat.rsplit(';', 1)[-1]}|{species}|{verb}".encode()).hexdigest()[:20]
        p = takes_path(self.home)
        with self._takes:
            try:
                counts = json.loads(p.read_text())
                n = int(counts.get(key, 0)) + 1
            except (OSError, ValueError, AttributeError, TypeError):
                counts, n = {}, 1
            counts[key] = n
            tmp = p.with_name(p.name + ".tmp")
            try:
                p.parent.mkdir(parents=True, exist_ok=True)
                with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
                    json.dump(counts, f)
                os.replace(tmp, p)
            except OSError as e:
                log.warning("daemons_levels: could not keep the count of files: %s", e)
        return n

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
