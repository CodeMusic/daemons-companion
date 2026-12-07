"""C-746 (docs/HERMES.md 2, 4): the memory pools -- each chat reads and writes only its own.

Hermes loads its built-in memory (memories/USER.md, MEMORY.md) into every chat's system prompt, so the built-in memory
is turned off and this provider (agent/memory_provider.py MemoryProvider, selected by `memory.provider: daemons_pools`)
answers each session from one pool:
  - the CLI at the keyboard (Hermes passes platform "cli" when there is none), or an owner handle
    (BLUEBUBBLES_ALLOWED_USERS) in a one-to-one iMessage chat: the owner's pool, with no call to the hub -- the owner
    never loses their own memory, hub or no hub;
  - anyone else on iMessage, the owner in a group included: the pool the hub's /api/hermes/who answer names (`owner`,
    `household`, `person-<id>` or null), asked through daemons_levels' shared Door (one Hub, one cache, one breaker)
    and, for a group, the door's cache of its members. The hub decides; this file never works a pool out from levels.
    It only refuses an answer that breaks the rules the hub keeps (docs/HERMES.md 4.3): the owner's pool outside an
    Owner-level chat, the household pool in one, a personal pool in a group or not the sender's own;
  - an email (C-769): the same, but never the owner's pool, whoever wrote;
  - anything else -- an unknown, stale or unreachable answer, a group whose members are not known, a malformed pool
    name, any other platform (a webhook), an error: no pool. The block is empty and both tools refuse.

Pools are files `<hermes_home>/pools/<pool>.md` (0600, the folder 0700), entries separated as the built-in memory's are
("\\n§\\n", tools/memory_tool.py), and capped at the built-in memory's two caps together: 2200 characters of notes
(MEMORY.md) and 1375 of profile (USER.md). Writes are atomic (a temporary file, then os.replace) and serialised across
threads and processes (a lock per pool and an flock on `.<pool>.lock`).

The system prompt, block included, is frozen at a session's first turn and kept when the agent is rebuilt (the spike;
run_agent.py reuses the stored prompt). In a one-to-one chat the pool is in that block: a type change ends the person's
sessions (the door does that). A GROUP's pool is never frozen: its members can change without anyone's type changing,
and the door ends no session for that. So in a group the block is empty and the pool comes through prefetch(), asked
again of the hub on every turn (the door's members cache, cache and breaker) and given only while the answer still
names the same pool; Hermes adds prefetch text to the current user message at API-call time and never saves it
(run_agent.py prefetch_all, build_memory_context_block). The tools ask again at the moment they are called and refuse
if the chat's pool has moved.
"""
from __future__ import annotations

import contextlib
import json
import logging
import os
import re
import sys
import tempfile
import threading
from pathlib import Path

try:
    from agent.memory_provider import MemoryProvider as _Base     # inside Hermes
except Exception:                                                # tests, or a bare import: no Hermes on the path
    _Base = object

try:
    import fcntl
except ImportError:                                              # pragma: no cover - not on macOS or Linux
    fcntl = None

log = logging.getLogger("daemons_pools")

NAME = "daemons_pools"
MAIL = "daemons_mail"               # C-769: our email (daemons_levels/post.py)
PLATFORM = "bluebubbles"            # gateway/config.py Platform.BLUEBUBBLES.value
MEMORY_CHARS = 2200                 # tools/memory_tool.py memory_char_limit: MEMORY.md, the agent's notes
USER_CHARS = 1375                   # tools/memory_tool.py user_char_limit: USER.md, the user's profile
POOL_CHARS = MEMORY_CHARS + USER_CHARS
DELIM = "\n§\n"                     # tools/memory_tool.py ENTRY_DELIMITER
# a person's id is the hub's (hermesbook.ts addPerson: base-36, lower case); only [a-z0-9] is taken, because APFS is
# case-insensitive and person-AB would share person-ab's file (final review M9)
_POOL = re.compile(r"(?:owner|household|person-[a-z0-9]{1,64})")

# DRAFT: what the model is told when the chat has no pool, or may not write to it
NO_POOL = "This chat keeps no memory."
NOT_HERE = "Memory can't be changed from here."

_SCHEMAS = [
    {"name": "pool_remember",
     "description": ("Keep a short note in this chat's memory, for later conversations in this same chat. Only "
                     "durable facts worth recalling (a preference, a name, a plan); never secrets."),
     "parameters": {"type": "object",
                    "properties": {"text": {"type": "string", "description": "The note to keep, one fact."}},
                    "required": ["text"]}},
    {"name": "pool_forget",
     "description": "Remove the one note in this chat's memory that contains the given text.",
     "parameters": {"type": "object",
                    "properties": {"text": {"type": "string",
                                            "description": "Text that appears in exactly one kept note."}},
                    "required": ["text"]}},
]


def valid_pool(pool) -> bool:
    """A pool name the hub may send: `owner`, `household` or `person-<id>`, the id lower-case letters and digits."""
    return isinstance(pool, str) and _POOL.fullmatch(pool) is not None


def shared_door():
    """daemons_levels' Door, as its register() made it: Hermes loads that plugin as `hermes_plugins.daemons_levels`
    (hermes_cli/plugins.py), the tests as `daemons_levels`. None when it is not loaded (guests then get no pool)."""
    for name in ("hermes_plugins.daemons_levels", "daemons_levels"):
        mod = sys.modules.get(name)
        door = getattr(mod, "_DOOR", None) if mod is not None else None
        if door is not None:
            return door
    return None


def owner_handles(env=None) -> set[str]:
    """BLUEBUBBLES_ALLOWED_USERS read as daemons_levels.door.owner_handles reads it, for when no door is loaded."""
    env = os.environ if env is None else env
    raw = env.get("BLUEBUBBLES_ALLOWED_USERS", "") or ""
    named = {u.strip() for u in raw.split(",") if u.strip() and u.strip() != "*"}
    digits = {u: re.sub(r"[^0-9]", "", u) for u in named if re.fullmatch(r"\+?[0-9 ().-]+", u)}
    return (named | {"+" + d for d in digits.values() if len(d) == 11 and d[0] == "1"}
            | {"+1" + d for u, d in digits.items() if len(d) == 10 and not u.startswith("+")})


def default_home(env=None) -> Path:
    env = os.environ if env is None else env
    return Path(env.get("HERMES_HOME") or Path.home() / ".hermes")


# ---- the files

_locks: dict[str, threading.Lock] = {}
_locks_lock = threading.Lock()


@contextlib.contextmanager
def _locked(path: Path):
    with _locks_lock:
        lk = _locks.setdefault(str(path), threading.Lock())
    with lk:
        if fcntl is None:
            yield
            return
        fd = os.open(path.with_name(f".{path.stem}.lock"), os.O_RDWR | os.O_CREAT, 0o600)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX)
            yield
        finally:
            fcntl.flock(fd, fcntl.LOCK_UN)
            os.close(fd)


def read_entries(path: Path) -> list[str]:
    try:
        raw = path.read_text(encoding="utf-8")
    except (OSError, ValueError):
        return []
    return [e.strip() for e in raw.split(DELIM) if e.strip()]


def write_entries(path: Path, entries: list[str]) -> None:
    """Atomically, 0600: a reader sees the old file or the new one, never half of either."""
    fd, tmp = tempfile.mkstemp(dir=str(path.parent), prefix=f".{path.stem}.", suffix=".tmp")
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(DELIM.join(entries))
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(tmp)
        raise


def pool_path(pools_dir: Path, pool: str) -> Path:
    if not valid_pool(pool):
        raise ValueError("not a pool")
    p = pools_dir / f"{pool}.md"
    if p.parent != pools_dir:                       # belt and braces: the name above cannot hold a separator
        raise ValueError("not a pool")
    return p


def ensure_dir(pools_dir: Path) -> None:
    pools_dir.mkdir(parents=True, exist_ok=True, mode=0o700)


def _scan(text: str) -> str | None:
    """Hermes's own check for injection in text bound for a system prompt (tools/memory_tool.py), when it is there."""
    try:
        from tools.memory_tool import _scan_memory_content
    except Exception:
        return None
    return _scan_memory_content(text)


def _usage(n: int) -> str:
    return f"{min(100, int(n * 100 / POOL_CHARS))}% — {n:,}/{POOL_CHARS:,} chars"


# ---- the provider

class PoolsProvider(_Base):
    """One per agent (Hermes calls register() for each, plugins/memory/__init__.py _ProviderCollector)."""

    def __init__(self, door=None, owners=None, pools_dir: Path | str | None = None, find_door=shared_door):
        self._door, self._find_door = door, find_door
        self._owners = set(owners) if owners is not None else None
        self._pools_dir = Path(pools_dir) if pools_dir is not None else None
        self.pool: str | None = None
        self._who: dict | None = None               # how the pool was resolved: asked again by the tools
        self._writes = False
        self._group = False

    # -- what Hermes reads
    @property
    def name(self) -> str:
        return NAME

    def is_available(self) -> bool:
        return True

    def get_tool_schemas(self):
        return [dict(s) for s in _SCHEMAS]          # read before initialize: always offered, refused without a pool

    def get_config_schema(self):
        return []

    # -- the session
    def initialize(self, session_id: str, **kw) -> None:
        self.pool, self._who, self._writes, self._group = None, None, False, False
        try:
            if self._pools_dir is None:
                self._pools_dir = Path(kw.get("hermes_home") or default_home()) / "pools"
            self._who = {"platform": kw.get("platform"), "user": kw.get("user_id") or "",
                         "chat": kw.get("chat_id") or "", "chat_type": kw.get("chat_type"),
                         "key": kw.get("gateway_session_key") or ""}
            # an email chat's pool is per turn too, as a group's is: the door ends no email session on a change of type
            self._group = self._who["platform"] == MAIL or (
                (self._who["platform"] or "cli") == PLATFORM and self._is_group(self._who))
            self.pool = self._resolve(self._who)
            self._writes = (kw.get("agent_context") or "primary") == "primary"
        except Exception:
            log.exception("daemons_pools: could not resolve this chat's pool; it has none")
            self.pool = None

    def _door_now(self):
        return self._door if self._door is not None else self._find_door()

    def _owner_set(self, door) -> set:
        if self._owners is not None:
            return self._owners
        owners = getattr(door, "owners", None)
        return set(owners) if owners is not None else owner_handles()

    @staticmethod
    def _is_group(who: dict) -> bool:
        """Group unless every sign says one-to-one: the gateway's chat_type, its session key, the adapter's chat id."""
        ct, key, chat = who.get("chat_type"), who["key"], who["chat"]
        if ct is not None and ct != "dm":
            return True
        if key and not key.startswith(f"agent:main:{PLATFORM}:dm"):
            return True
        return ";+;" in chat

    def _resolve(self, who: dict) -> str | None:
        platform = who.get("platform") or "cli"
        if platform == "cli":
            return "owner"                          # the owner at the keyboard
        if platform not in (PLATFORM, MAIL):
            return None
        sender, chat = who["user"], who["chat"]
        if not sender or not chat:
            return None
        door = self._door_now()
        mail = platform == MAIL
        group = not mail and self._is_group(who)
        if not group and not mail and sender in self._owner_set(door):
            return "owner"                          # the owner's own DM: never the hub's to take away
        if door is None:
            return None
        members = None
        if group:
            members = door.members_of(chat)
            if members is None:
                return None
        w = door.answer(sender, chat, members)
        if not isinstance(w, dict) or not w.get("known") or not isinstance(w.get("level"), dict):
            return None
        pool, level = w.get("pool"), w["level"]
        if not valid_pool(pool):
            return None
        tools = level.get("tools")
        if pool == "owner" and (mail or tools != "owner"):
            return None                             # the owner's memory only where the chat runs at Owner level
        if pool == "household" and tools == "owner":
            return None                             # nothing a guest wrote reaches a chat with the terminal (4.3)
        if pool.startswith("person-"):
            person = w.get("person") if isinstance(w.get("person"), dict) else {}
            if group or person.get("id") != pool[len("person-"):]:
                return None                         # a personal pool is one-to-one, and the sender's own
        return pool

    # -- the prompt
    def system_prompt_block(self) -> str:
        if self._group:
            return ""                               # a group's pool is per turn (prefetch), never frozen
        return self._render()

    def _still(self) -> bool:
        """Does the hub's answer, asked now, still name this chat's pool?"""
        try:
            return self.pool is not None and self._who is not None and self._resolve(self._who) == self.pool
        except Exception:
            log.exception("daemons_pools: could not ask again for this chat's pool")
            return False

    def _render(self) -> str:
        if self.pool is None or self._pools_dir is None:
            return ""
        try:
            entries = read_entries(pool_path(self._pools_dir, self.pool))
        except Exception:
            log.exception("daemons_pools: could not read a pool")
            return ""
        if not entries:
            return ""
        body = DELIM.join(entries)
        rule = "═" * 46
        return f"{rule}\nMEMORY (kept in this chat) [{_usage(len(body))}]\n{rule}\n{body}"

    def prefetch(self, query: str, *, session_id: str = "") -> str:
        """In a group, the pool for this turn, if the hub still names it; one-to-one, nothing (it is in the prompt)."""
        if not self._group or not self._still():
            return ""
        return self._render()

    def sync_turn(self, user_content: str, assistant_content: str, *, session_id: str = "") -> None:
        """Nothing is kept on its own: a pool holds only what the model chose to keep, as the built-in memory does."""

    def shutdown(self) -> None:
        pass

    # -- the tools
    def handle_tool_call(self, tool_name: str, args, **kw) -> str:
        try:
            return json.dumps(self._tool(tool_name, args if isinstance(args, dict) else {}), ensure_ascii=False)
        except Exception:
            log.exception("daemons_pools: a pool tool failed")
            return json.dumps({"success": False, "error": NOT_HERE})

    def _tool(self, tool: str, args: dict) -> dict:
        if tool not in ("pool_remember", "pool_forget"):
            return {"success": False, "error": f"unknown tool {tool}"}
        if self.pool is None or self._who is None or self._pools_dir is None:
            return {"success": False, "error": NO_POOL}
        if not self._writes:
            return {"success": False, "error": NOT_HERE}
        if not self._still():                       # asked again: the chat's pool has moved, or cannot be had now
            return {"success": False, "error": NO_POOL}
        text = args.get("text")
        text = text.replace(DELIM, "\n").strip() if isinstance(text, str) else ""
        if not text:
            return {"success": False, "error": "The text is empty."}
        path = pool_path(self._pools_dir, self.pool)
        ensure_dir(self._pools_dir)
        if tool == "pool_remember":
            bad = _scan(text)
            if bad:
                return {"success": False, "error": bad}
            with _locked(path):
                entries = read_entries(path)
                if text in entries:
                    return {"success": True, "message": "Already kept.", "usage": _usage(len(DELIM.join(entries)))}
                new = entries + [text]
                n = len(DELIM.join(new))
                if n > POOL_CHARS:
                    return {"success": False, "usage": _usage(len(DELIM.join(entries))),
                            "error": (f"Memory is at {len(DELIM.join(entries)):,}/{POOL_CHARS:,} chars; this "
                                      f"note ({len(text)} chars) would pass the limit. Forget something first.")}
                write_entries(path, new)
            return {"success": True, "message": "Kept.", "usage": _usage(n)}
        with _locked(path):
            entries = read_entries(path)
            hits = [i for i, e in enumerate(entries) if text in e]
            if not hits:
                return {"success": False, "error": "No kept note contains that text."}
            if len({entries[i] for i in hits}) > 1:
                return {"success": False, "error": "More than one kept note contains that text; be more specific."}
            entries.pop(hits[0])
            write_entries(path, entries)
        return {"success": True, "message": "Forgotten.", "usage": _usage(len(DELIM.join(entries)))}
