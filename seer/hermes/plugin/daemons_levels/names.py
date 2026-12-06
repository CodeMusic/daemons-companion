"""C-759 (docs/HERMES.md 7): every file sent over iMessage is named for the daemon that sends it and what it did --
`Packet - speaks 2.m4a`, `RoverByte - draws 1.png`, `RoverByte - sings The Long Fall.mp3`. A file that has words for a
name keeps them; one that has not is counted, per chat, daemon and verb, in takes.json (under a hash, never a handle).

A command's file (replies.py) and a new daemon's sprite (notify.py) are named when they are written, in a folder of
their own (`daemons-<kind>-<sha1>/`); every other file is named as it passes the attachment chokepoint (attach.py).
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import threading
from pathlib import Path

log = logging.getLogger("daemons_levels.names")

NAME_TIMEOUT = 5.0                  # a daemon's name, for its file: not worth waiting longer for
IMAGES = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".heic", ".bmp"}
VIDEOS = {".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi"}
AUDIO = {".m4a", ".mp3", ".wav", ".ogg", ".opus", ".flac", ".aac", ".caf"}
# a file's own name that says nothing: a counter is better
EMPTY = {"song", "songs", "audio", "voice", "speech", "image", "img", "picture", "video", "output", "out", "final",
         "final video", "result", "file", "document", "untitled", "tmp", "temp", "pixelbyte"}

# a daemon's name is kept in capitals; those with a capital inside are written as the project writes them
CASED = {n.upper(): n for n in ("RoverByte", "RoverCub", "CodeMusai", "CareMusai", "SeekMusai")}


def takes_path(home) -> Path:
    return Path(home) / "plugins" / "daemons_levels" / "takes.json"


def safe(s, most: int = 40) -> str:
    """Words fit for a file's name: letters, digits, spaces and a little punctuation."""
    s = re.sub(r"[^\w '&!,()-]+", " ", s if isinstance(s, str) else "")
    return " ".join(s.split())[:most].strip()


def shown_name(name) -> str:
    n = safe(name)
    return CASED.get(n, n.title() if n.isupper() else n) or "Daemon"


def own_words(stem: str) -> str:
    """A file's name as a title, or "" when it is a machine's (a number, a hash, or a word that says nothing)."""
    t = safe(stem.replace("_", " "))
    if t.lower() in EMPTY or re.search(r"\d{3}|(?=\w*\d)[0-9a-f]{8}", t.lower()) or not re.search(r"[^\W\d_]{3}", t):
        return ""
    return t


class Names:
    def __init__(self, hub, home: Path | str):
        self.hub, self.home = hub, Path(home)
        self._lock = threading.Lock()

    def of(self, species: int) -> str:
        return shown_name((self.hub.card(species, timeout=NAME_TIMEOUT) or {}).get("name"))

    def action(self, chat: str, species: int, verb: str, title=None) -> str:
        """`Packet - speaks 2`, with no extension; `title` in the number's place when there is one."""
        return f"{self.of(species)} - {verb} {safe(title) or self.take(chat, species, verb)}"

    def file(self, chat: str, species: int, path: str, given: str | None = None) -> str | None:
        """The name to send the file at `path` under, or None to leave it as it is (one named already)."""
        p = Path(path)
        if p.parent.name.startswith("daemons-"):
            return None
        stem, ext = os.path.splitext(given or p.name)
        kind = ext.lower()
        if kind in IMAGES:
            verb = "draws"
        elif kind in VIDEOS:
            verb = "films"
        elif kind in AUDIO:
            spoken = p.parent.name == "audio_cache" or p.parts[-3:-1] == ("cache", "audio") or stem.startswith("tts")
            verb = "speaks" if spoken else "sings"
        else:                               # a document keeps its own name, whatever it is
            return f"{self.of(species)} - shares {safe(stem, 80) or self.take(chat, species, 'shares')}{ext}"
        return self.action(chat, species, verb, own_words(stem)) + ext

    def take(self, chat: str, species: int, verb: str) -> int:
        """Which time this is that the daemon does this in this chat."""
        key = hashlib.sha256(f"{chat.rsplit(';', 1)[-1]}|{species}|{verb}".encode()).hexdigest()[:20]
        p = takes_path(self.home)
        with self._lock:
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
