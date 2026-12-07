"""C-745 (docs/HERMES.md 2): the media guard -- a guest's reply carries only the creative skills' own files.

The gateway sends files out of the model's words, unchecked (Hermes v0.13.0):
  - `MEDIA:<path>` in the final reply becomes an attachment (gateway/platforms/base.py extract_media; its pattern's
    last alternative takes any \\S+, so `MEDIA:~/.hermes/.env` sends Hermes's keys as a document);
  - a bare local image or video path in it does too (extract_local_files);
  - gateway/run.py appends every `MEDIA:` tag found in the turn's tool results to the reply, after the model is done.
So for every BlueBubbles turn that is not the owner's own DM -- the same test the tool gate uses, and an unknown
identity counts as a guest -- two hooks strip each path the gateway would send unless it lies under the creative
skills' output folders or Hermes's own image and audio caches (`default_media_roots`, injectable):
  - `transform_llm_output` (run_agent.py, once per turn after the tool loop, before the gateway extracts anything; the
    first non-empty string a hook returns replaces the reply, so a reply stripped to nothing becomes WITHHELD);
  - `transform_tool_result` (model_tools.py, before a result joins the conversation, so before run.py's re-append).

A path is allowed only when it is absolute, has no `.` or `..` segment, and EVERY string prefix of it below the root
resolves (realpath) inside a root: the gateway trims trailing punctuation from a path, and the local
media-path-repair plugin truncates a missing path after any media extension, so a symlink or a climb anywhere along
the string must not lead out. The check reads a reply the way the gateway does (directives dropped, MEDIA tags and
markdown images cut out, then bare paths found) so that cutting one thing out cannot assemble another; when a reply
does not come clean in a few passes, every path, tag and directive in it goes. Hooks that raise are ignored by Hermes,
so the guard never raises: on an error a guest's reply is stripped of everything.

These two hooks are defence in depth, not the guarantee (C-754). Neither sees everything the gateway sends from:
run_agent.py returns a partial response after three length-continuations (and an interrupted turn) without running
`transform_llm_output`, and memory-provider tools -- daemons_pools' pool_remember and pool_forget among them -- are
run by run_agent.py's `_memory_manager.handle_tool_call`, never by model_tools.py, so they skip
`transform_tool_result`. The guarantee is attach.py's chokepoint, BlueBubblesAdapter._send_attachment, which every
file sent over iMessage passes whatever text it came from, and which holds a file to these same roots for any chat
but the owner's own DM.
"""
from __future__ import annotations

import logging
import os
import re
from pathlib import Path

from .door import MAIL, PLATFORM

log = logging.getLogger("daemons_levels.media")

# DRAFT (docs/HERMES.md 2): what a guest sees when everything in a reply was a file they may not have
WITHHELD = "I can't send that over text 🐾"

# the creative skills (docs/HERMES.md 2) keep their files in <HERMES_HOME>/skills/<name>/outputs
CREATIVE_SKILLS = ("rover-song", "music-video", "rock-opera", "pixelbyte", "rover-speak", "sheet-notes")
EXTRA_ROOTS_ENV = "DAEMONS_LEVELS_MEDIA_DIRS"

# gateway/platforms/base.py extract_media, as it stands
MEDIA_RE = re.compile(
    r'''[`"']?MEDIA:\s*(?P<path>`[^`\n]+`|"[^"\n]+"|'[^'\n]+'|(?:~/|/)\S+(?:[^\S\n]+\S+)*?\.(?:png|jpe?g|gif|webp|mp4|mov|avi|mkv|webm|ogg|opus|mp3|wav|m4a|flac|epub|pdf|zip|rar|7z|docx?|xlsx?|pptx?|txt|csv|apk|ipa)(?=[\s`"',;:)\]}]|$)|\S+)[`"']?'''
)
# gateway/platforms/base.py extract_local_files (code spans are NOT skipped here: stricter)
LOCAL_RE = re.compile(r'(?<![/:\w.])(?:~/|/)(?:[\w.\-]+/)*[\w.\-]+\.(?:png|jpg|jpeg|gif|webp|mp4|mov|avi|mkv|webm)\b',
                      re.IGNORECASE)
# gateway/platforms/base.py extract_images
MD_IMAGE_RE = re.compile(r'!\[([^\]]*)\]\((https?://[^\s\)]+)\)')
HTML_IMAGE_RE = re.compile(r'<img\s+src=["\']?(https?://[^\s"\'<>]+)["\']?\s*/?>\s*(?:</img>)?')
# gateway/run.py: the scan of tool results for MEDIA: tags
TOOL_MEDIA_RE = re.compile(r'MEDIA:(\S+)')
LOOSE_MEDIA_RE = re.compile(r'MEDIA:\s*\S+')
DIRECTIVES = ("[[audio_as_voice]]", "[[as_document]]")
PASSES = 6


def default_media_roots(env=None) -> list[Path]:
    """Where a guest's files may come from: Hermes's image and audio caches (both layouts, hermes_constants.py
    get_hermes_dir), each creative skill's outputs folder, and any folder named in DAEMONS_LEVELS_MEDIA_DIRS
    (os.pathsep between them) -- rover-song's files are ACE-Step's, kept wherever that server was installed."""
    env = os.environ if env is None else env
    home = Path(env.get("HERMES_HOME") or Path.home() / ".hermes")
    roots = [home / "cache" / "images", home / "image_cache", home / "cache" / "audio", home / "audio_cache"]
    roots += [home / "skills" / s / "outputs" for s in CREATIVE_SKILLS]
    roots += [Path(os.path.expanduser(p)) for p in (env.get(EXTRA_ROOTS_ENV) or "").split(os.pathsep) if p.strip()]
    return roots


def _media_path(m: re.Match) -> str:
    """The path extract_media takes from one match, expanded as it does."""
    path = m.group("path").strip()
    if len(path) >= 2 and path[0] == path[-1] and path[0] in "`\"'":
        path = path[1:-1].strip()
    return os.path.expanduser(path.lstrip("`\"'").rstrip("`\"',.;:)}]"))


def _drop_directives(text: str) -> str:
    for d in DIRECTIVES:
        text = text.replace(d, "")
    return text


def _drop_images(text: str) -> str:
    return HTML_IMAGE_RE.sub("", MD_IMAGE_RE.sub("", text))


def _sent_paths(text: str) -> list[str]:
    """Every path the gateway could send from this reply (a superset: neither code spans nor existence spare one), read
    the way base.py's handler and run.py's streaming delivery read it."""
    found = [_media_path(m) for m in MEDIA_RE.finditer(text)]
    cleaned = _drop_directives(text)
    if found:
        cleaned = MEDIA_RE.sub("", cleaned)
    cleaned = LOOSE_MEDIA_RE.sub("", _drop_images(cleaned))
    for t in (cleaned, text, _drop_images(text)):
        found += [os.path.expanduser(m.group(0)) for m in LOCAL_RE.finditer(t)]
    return found


def unsafe_paths(text: str, allowed) -> list[str]:
    return [p for p in _sent_paths(text) if not allowed(p)]


def _strip_once(text: str, allowed) -> str:
    def cut(regex, path_of):
        nonlocal text
        for m in reversed(list(regex.finditer(text))):
            if not allowed(path_of(m)):
                text = text[:m.start()] + text[m.end():]
    cut(MEDIA_RE, _media_path)
    cut(LOCAL_RE, lambda m: os.path.expanduser(m.group(0)))
    return text


def _strip_all(text: str) -> str:
    for _ in range(PASSES * 4):
        before = text
        text = _drop_images(_drop_directives(text))
        text = LOCAL_RE.sub("", LOOSE_MEDIA_RE.sub("", MEDIA_RE.sub("", text)))
        if text == before:
            break
    return text


def _tidy(text: str) -> str:
    return re.sub(r'\n{3,}', '\n\n', re.sub(r'[^\S\n]{2,}', ' ', text)).strip()


def scrub(text: str, allowed) -> str | None:
    """`text` with every path a guest may not be sent taken out; None when nothing needed to go. Never empty."""
    if not unsafe_paths(text, allowed):
        return None
    t = text
    for _ in range(PASSES):
        nxt = _strip_once(t, allowed)
        if nxt == t:
            break                       # nothing left to cut directly, yet the reply is not clean: cut everything
        t = nxt
        if not unsafe_paths(t, allowed):
            return _tidy(t) or WITHHELD
    t = _strip_all(t)
    if unsafe_paths(t, allowed):
        return WITHHELD
    return _tidy(t) or WITHHELD


def scrub_tool_result(text: str, allowed) -> str | None:
    """A tool result with every `MEDIA:` tag run.py would re-append, and a guest may not be sent, taken out (the path
    only: the JSON around it stays whole); None when nothing needed to go."""
    changed = False
    for _ in range(PASSES * 4):
        bad = [m for m in TOOL_MEDIA_RE.finditer(text)
               if not allowed(os.path.expanduser(m.group(1).strip().rstrip('",}')))]
        if not bad:
            return text if changed else None
        for m in reversed(bad):
            path = m.group(1).strip().rstrip('",}')
            text = text[:m.start()] + text[m.start() + len("MEDIA:") + len(path):]
        changed = True
    return LOOSE_MEDIA_RE.sub("", text)


def _inside(real: str, roots: list[str]) -> bool:
    return any(real.startswith(r + os.sep) for r in roots)


def _real_roots(roots) -> list[tuple[str, str]]:
    out = []
    for r in roots:
        r = os.path.abspath(os.path.expanduser(str(r))).rstrip(os.sep)
        if r:
            out.append((r, os.path.realpath(r)))
    return out


def path_inside(path, roots) -> bool:
    """Is `path` a file a guest may be sent, or have read: absolute, no `.` or `..` segment, and every string prefix
    of it below a root resolving (realpath) inside one of `roots` (see the module's note). Never raises."""
    try:
        if not isinstance(path, str) or not path.startswith("/") or "\x00" in path:
            return False
        if any(seg in (".", "..") for seg in path.split("/")):
            return False
        pairs = _real_roots(roots)
        reals = [real for _, real in pairs]
        for given, real in pairs:
            for base in dict.fromkeys((given, real)):
                if not path.startswith(base + os.sep) or len(path) <= len(base) + 1:
                    continue
                if all(_inside(os.path.realpath(path[:i]), reals) for i in range(len(base) + 2, len(path) + 1)):
                    return True
        return False
    except Exception:
        return False


class MediaGuard:
    def __init__(self, gate, roots=None):
        self.gate = gate
        self.roots = roots or default_media_roots       # a callable: folders may appear after the gateway starts

    def allowed(self, path: str) -> bool:
        return path_inside(path, self.roots())

    def _guest(self, platform: str = "") -> bool | None:
        """True: a BlueBubbles turn that is not the owner's own DM (or one that cannot be told apart from one); False:
        the owner's DM; None: not a BlueBubbles turn."""
        who = self.gate._who()
        if who is None:
            return True if (platform or "") in (PLATFORM, MAIL) else None
        _sender, _chat, _is_group, owner_dm = who
        return not owner_dm

    def on_transform_llm_output(self, response_text: str = "", session_id: str = "", model: str = "",
                                platform: str = "", **_) -> str | None:
        try:
            if not self._guest(platform):
                return None
            return scrub(response_text or "", self.allowed)
        except Exception:
            log.exception("daemons_levels: the media guard failed; stripping every path from a guest's reply")
            try:
                guest = self._guest(platform)
            except Exception:
                guest = (platform or PLATFORM) in (PLATFORM, MAIL)
            if guest is False or guest is None:
                return None
            try:
                return _tidy(_strip_all(response_text or "")) or WITHHELD
            except Exception:
                return WITHHELD

    def on_transform_tool_result(self, tool_name: str = "", args=None, result=None, **_) -> str | None:
        if not isinstance(result, str) or "MEDIA:" not in result:
            return None
        try:
            if not self._guest():
                return None
            return scrub_tool_result(result, self.allowed)
        except Exception:
            log.exception("daemons_levels: the media guard failed on a tool result; stripping its MEDIA tags")
            try:
                if self._guest() is not True:
                    return None
            except Exception:
                pass
            return LOOSE_MEDIA_RE.sub("", result)
