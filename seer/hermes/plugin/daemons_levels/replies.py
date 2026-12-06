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
allows) as `daemons-<kind>-<sha1 of the bytes>.<ext>`, and sent by path through the adapter, so it still passes the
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

from .perspective import DOWN

log = logging.getLogger("daemons_levels.replies")

MAX_SPEAK = 300
MEDIA_TIMEOUT = 90.0                # a voice or a song is made on the hub (TTS, the mixer, ffmpeg): off the loop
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


class Replies:
    def __init__(self, hub, forms, home: Path | str):
        self.hub, self.forms, self.home = hub, forms, Path(home)
        self._pool: concurrent.futures.ThreadPoolExecutor | None = None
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
            path = self._keep_b64("audio_cache", "voice", v)
            return [("voice", path)] if path else [("text", DOWN)]
        if cmd == "look":
            png = self.hub.art(species, timeout=MEDIA_TIMEOUT)
            path = self._keep("image_cache", "art", "image/png", png) if png else None
            return [("image", path)] if path else [("text", DOWN)]
        if cmd == "sing":
            s = self.hub.song(species, timeout=MEDIA_TIMEOUT)
            path = self._keep_b64("audio_cache", "song", s)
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

    def _keep_b64(self, folder: str, kind: str, got: dict | None) -> str | None:
        if not got:
            return None
        try:
            data = base64.b64decode(got["audioBase64"], validate=True)
        except (binascii.Error, ValueError, KeyError, TypeError):
            return None
        return self._keep(folder, kind, got.get("mime"), data)

    def _keep(self, folder: str, kind: str, mime, data: bytes) -> str | None:
        """Write `data` as <home>/<folder>/daemons-<kind>-<sha1>.<ext> (once: the name is its content) and give its
        path; None when the mime is not one we send or nothing could be written."""
        ext = EXT.get(mime)
        if not ext or not data:
            return None
        d = self.home / folder
        p = d / f"daemons-{kind}-{hashlib.sha1(data).hexdigest()}.{ext}"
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
