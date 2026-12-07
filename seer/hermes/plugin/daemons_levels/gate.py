"""C-745 (docs/HERMES.md 2, 3): the tool gate.

`pre_tool_call` runs before every tool the agent calls, in the agent's worker thread. It refuses (Hermes's block shape,
hermes_cli/plugins.py get_pre_tool_call_block_message: {"action": "block", "message": ...}; the model sees
{"error": message}) every tool the texter's level does not allow (levels.allowed), so a guest can make songs and
pictures over iMessage but never reach a terminal, a file or a ticket.

Who is texting comes from the gateway's per-turn context (gateway/session_context.py get_session_env), never from the
hook's session_id (passed empty):
  - no platform (the CLI, cron, the owner at the keyboard) and any platform but BlueBubbles and our email: untouched --
    the levels govern those two only, as the door does;
  - our email (C-769, post.py): the hub's answer, the owner's own letters included, and never the Owner's level;
  - an owner handle (BLUEBUBBLES_ALLOWED_USERS) in a one-to-one chat: untouched, with no hub call;
  - anyone else, the owner in a group included, takes the hub's answer for that chat -- a group's is the lowest of its
    members, read from the door's members cache; members not known means the level is not known;
  - an unknown, stale or unreachable level: refused (fail closed). The hub is asked through the door's breaker with
    the door's 1 s timeout, so the gate and the door share one Hub, one cache and one breaker.

Hermes logs and ignores a hook that raises (plugins.py invoke_hook), which would let the tool run, so the gate never
raises: any error refuses a guest.

A type's `dailyLimit` (null: none) caps the creative jobs a person may start in a local day. A job is a call to a
creative skill's MCP tool, except polling its result (`check`, `*_check`), `reset`, `lookup`, and the four utilities
Hermes adds to every MCP server (list/read resources, list/get prompts) -- those make nothing. The count is kept per
person (the hub's person id, else the sender's hash) in daily.json beside seen.json (0600, written atomically), and
holds only today's counts.
"""
from __future__ import annotations

import datetime
import json
import logging
import os
import threading
from pathlib import Path

from .door import MAIL, PLATFORM, _ok
from .levels import CREATIVE_MCP, allowed
from .media import path_inside

log = logging.getLogger("daemons_levels.gate")

# DRAFT (docs/HERMES.md 2): what the model is told when a tool is beyond the texter's level
NOT_OVER_TEXT = "That's not something I can do over text 🐾"
# DRAFT (docs/HERMES.md 2): what the model is told when the day's creative jobs are spent
DAILY_DONE = "I've made all I can for you today — more tomorrow 🎵"

# an MCP tool's own name, after its server's prefix, that starts no job
NOT_A_JOB = frozenset({"check", "reset", "lookup", "list_resources", "read_resource", "list_prompts", "get_prompt"})


def _block(msg: str) -> dict:
    return {"action": "block", "message": msg}


def default_counts_path(env=None) -> Path:
    env = os.environ if env is None else env
    home = Path(env.get("HERMES_HOME") or Path.home() / ".hermes")
    return home / "plugins" / "daemons_levels" / "daily.json"


def default_vision_roots(env=None) -> list[Path]:
    """Where a guest's vision_analyze may read a local image: the gateway's cache of images texted in
    (gateway/platforms/base.py IMAGE_CACHE_DIR, both layouts of hermes_constants.py get_hermes_dir)."""
    env = os.environ if env is None else env
    home = Path(env.get("HERMES_HOME") or Path.home() / ".hermes")
    return [home / "cache" / "images", home / "image_cache"]


# C-754: the creative MCP tools' arguments that name a file on this machine, read from the six servers' own schemas
# and handlers (Hermes's config.yaml mcp_servers; the C-754 report lists every argument). Only pixelbyte's
# image2image_start takes one: skills/pixelbyte/scripts/mcp_server.py run_image2image_start expands ~ and resolves any
# local image_path (no URL), taking the first of a list, a JSON array or a comma- or newline-separated string.
CREATIVE_PATH_ARGS = {"mcp_pixelbyte_image2image_start": frozenset({"image_path"})}
# ...and any argument a creative tool grows later under a name like these is held the same way, never trusted
PATHLIKE_PARTS = frozenset({"path", "paths", "file", "files", "filename", "dir", "directory", "folder", "url", "uri",
                            "src", "source"})


def _pathlike(key) -> bool:
    return isinstance(key, str) and bool(PATHLIKE_PARTS & set(key.lower().replace("-", "_").split("_")))


def _path_candidates(value) -> list | None:
    """Every path a creative server could take from `value`, read as pixelbyte's _first_image_path reads it (and
    more: every entry, not just the first); [] for none; None when it is neither a string nor a list of strings."""
    if value is None:
        return []
    if isinstance(value, (list, tuple)):
        out = []
        for item in value:
            if not isinstance(item, str):
                return None
            out += _path_candidates(item) or []
        return out
    if not isinstance(value, str):
        return None
    s = value.strip()
    if not s:
        return []
    if s.startswith("[") and s.endswith("]"):
        try:
            arr = json.loads(s)
        except ValueError:
            arr = None
        if isinstance(arr, list) and any(isinstance(i, str) and i.strip() for i in arr):
            return _path_candidates(arr)            # pixelbyte takes the array's entries, not the string
    out = [s]
    for sep in ("\n", ","):
        out += [part.strip() for part in s.split(sep) if part.strip()]
    return out


def _creative_paths_refused(tool: str, args: dict, roots) -> bool:
    """C-754: does a creative tool's argument name a file outside the image cache?"""
    if not tool.startswith(CREATIVE_MCP):
        return False
    held = CREATIVE_PATH_ARGS.get(tool, frozenset())
    for key, value in args.items():
        if key not in held and not _pathlike(key):
            continue
        found = _path_candidates(value)
        if found is None:
            return True
        if any(not path_inside(os.path.expanduser(p), roots()) for p in found):
            return True
    return False


def _args_refused(tool: str, args, vision_roots) -> bool:
    """The tools a guest may call whose arguments reach the disk (final review I2, C-754). text_to_speech writes
    wherever `output_path` says (tools/tts_tool.py), so a guest may not set it; vision_analyze reads any local file it
    is given (tools/vision_tools.py, a file:// URL included), so a guest's must be an http(s) URL or an image in the
    cache; and every creative MCP tool's path argument -- pixelbyte image2image_start's image_path, and any argument a
    creative tool grows under a path-like name -- must be an image in the cache, every entry of it (no URL: none of
    them takes one)."""
    args = args if isinstance(args, dict) else {}
    if tool == "text_to_speech":
        return bool(args.get("output_path"))
    if tool == "vision_analyze":
        url = args.get("image_url")
        if not isinstance(url, str) or not url.strip():
            return True
        url = url.strip()
        if url.lower().startswith(("http://", "https://")):
            return False
        if url.startswith("file://"):
            url = url[len("file://"):]
        return not path_inside(os.path.expanduser(url), vision_roots())
    return _creative_paths_refused(tool, args, vision_roots)


def _hermes_session_env():
    """(get_session_env, found). Not inside Hermes (tests, a bare import) it is not found, and os.environ stands in,
    as Hermes's own fallback does; the Gate fails closed on that once a gateway has been seen (final review M7)."""
    try:
        from gateway.session_context import get_session_env
        return get_session_env, True
    except Exception:
        return (lambda name, default="": os.environ.get(name, default)), False


def is_job(tool: str) -> bool:
    """Does this call start a creative job (counted against dailyLimit)?"""
    for p in CREATIVE_MCP:
        if tool.startswith(p):
            own = tool[len(p):]
            return bool(own) and own not in NOT_A_JOB and not own.endswith("_check")
    return False


class DailyCount:
    """Creative jobs taken today, per person. `today` gives the local date as a string (injectable)."""

    def __init__(self, path: Path | str | None = None, today=None):
        self.path = Path(path) if path is not None else default_counts_path()
        self.today = today or (lambda: datetime.date.today().isoformat())
        self._lock = threading.Lock()
        self._day, self._counts = self._load()

    def _load(self) -> tuple[str | None, dict]:
        try:
            d = json.loads(self.path.read_text())
            counts = d.get("counts")
            if isinstance(d.get("day"), str) and isinstance(counts, dict):
                return d["day"], {str(k): int(v) for k, v in counts.items() if isinstance(v, int)}
        except (OSError, ValueError, AttributeError, TypeError):
            pass
        return None, {}

    def _save_locked(self) -> None:
        p = self.path
        try:
            p.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            tmp = p.with_name(p.name + ".tmp")
            fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, "w") as f:
                json.dump({"day": self._day, "counts": self._counts}, f, indent=1, sort_keys=True)
            os.chmod(tmp, 0o600)
            os.replace(tmp, p)
        except OSError as e:            # the count still holds in this process; only a restart would forget it
            log.warning("daemons_levels: could not keep %s: %s", p, e)

    def take(self, key: str, limit: int) -> bool:
        """Count one job for `key` if fewer than `limit` were taken today; False (nothing counted) when spent."""
        with self._lock:
            day = self.today()
            if day != self._day:
                self._day, self._counts = day, {}
            n = self._counts.get(key, 0)
            if n >= limit:
                return False
            self._counts[key] = n + 1
            self._save_locked()
            return True


def capped(level):
    """C-769: an email is proved only as far as its domain, so nobody's runs at the Owner's level, the Owner included."""
    if isinstance(level, dict) and level.get("tools") not in ("creative", "chat"):
        return dict(level, tools="creative", web=False)
    return level


class Gate:
    def __init__(self, door, session_env=None, counts: DailyCount | None = None, vision_roots=None):
        self.door = door
        self.vision_roots = vision_roots or default_vision_roots
        self._no_context = False
        if session_env is None:
            session_env, found = _hermes_session_env()
            self._no_context = not found
        self.session_env = session_env
        self._warned = False
        self.counts = counts if counts is not None else DailyCount()

    def on_pre_tool_call(self, tool_name: str = "", args: dict | None = None, task_id: str = "", **kw) -> dict | None:
        try:
            return self._gate(tool_name, args)
        except Exception:
            log.exception("daemons_levels: the tool gate failed; failing closed for guests")
            try:
                who = self._who()
            except Exception:
                return _block(NOT_OVER_TEXT)
            if who is None:
                return None             # not a BlueBubbles turn
            _sender, _chat, _is_group, owner_dm = who
            if owner_dm:
                return None             # the owner's own DM
            return _block(NOT_OVER_TEXT)

    def _who(self) -> tuple[str, str, bool, bool] | None:
        """(sender, chat, is_group, owner_dm) for a BlueBubbles turn; None when the turn is not one. With no session
        context inside a gateway, every turn is one whose sender is not known (fail closed)."""
        if self._no_context and getattr(self.door, "gateway", None) is not None:
            if not self._warned:
                self._warned = True
                log.error("daemons_levels: gateway.session_context could not be imported inside a gateway: "
                          "refusing every guest tool and stripping every guest attachment")
            return "", "", False, False
        env = self.session_env
        plat = env("HERMES_SESSION_PLATFORM", "") or ""
        if plat not in (PLATFORM, MAIL):
            return None
        sender = env("HERMES_SESSION_USER_ID", "") or ""
        chat = env("HERMES_SESSION_CHAT_ID", "") or ""
        if plat == MAIL:
            return sender, chat, False, False                               # one person, never the owner's own DM
        key = env("HERMES_SESSION_KEY", "") or ""
        if key:
            is_group = not key.startswith(f"agent:main:{PLATFORM}:dm")      # gateway/session.py build_session_key
        else:
            is_group = ";+;" in chat                                        # the adapter's own rule
        owner_dm = bool(sender) and not is_group and sender in self.door.owners
        return sender, chat, is_group, owner_dm

    def _gate(self, tool: str, args=None) -> dict | None:
        who = self._who()
        if who is None:
            return None
        sender, chat, is_group, owner_dm = who
        if owner_dm:
            return None                 # the owner never loses access, hub or no hub
        if not sender or not chat:
            return _block(NOT_OVER_TEXT)
        members = None
        if is_group:
            members = self.door.members_of(chat)
            if members is None:
                return _block(NOT_OVER_TEXT)
        w = self.door.answer(sender, chat, members)
        if not isinstance(w, dict) or not _ok(w):
            return _block(NOT_OVER_TEXT)
        level = w["level"]
        if (self.session_env("HERMES_SESSION_PLATFORM", "") or "") != PLATFORM:
            level = capped(level)
        if not allowed(level, tool):
            return _block(NOT_OVER_TEXT)
        if level.get("tools") != "owner" and _args_refused(tool, args, self.vision_roots):
            return _block(NOT_OVER_TEXT)
        if is_job(tool):
            limit = level.get("dailyLimit") if isinstance(level, dict) else None
            if limit is None:
                return None
            if isinstance(limit, bool) or not isinstance(limit, int) or limit < 0:
                return _block(DAILY_DONE)                                   # malformed: fail closed
            pid = (w.get("person") or {}).get("id") if isinstance(w.get("person"), dict) else None
            key = pid or w.get("hash")
            if not key or not self.counts.take(str(key), limit):
                return _block(DAILY_DONE)
        return None
