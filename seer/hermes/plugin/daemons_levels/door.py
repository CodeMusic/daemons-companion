"""C-745 (docs/HERMES.md 3, 5): the door.

`pre_gateway_dispatch` runs before Hermes's own auth and pairing, so every text passes here first:
  - an owner handle (BLUEBUBBLES_ALLOWED_USERS, read as Hermes reads it) in a DM goes straight through, hub or no hub;
  - a person the hub knows goes through, and is put on Hermes's pairing allow-list so Hermes's own check lets them in;
  - a stranger is held as a request on the hub and dropped, with one bark, once ever (C-792); a group with a stranger in it is held as a request for that member;
  - with the hub unreachable (or its answer stale), everyone but the owner's DMs is dropped (fail closed).
The hook runs on the gateway's event loop, so it never waits long there: its hub calls take a 1 s timeout, a failed
one (or the sync thread finding the hub down) opens a 30 s breaker in which guests are answered from the cache or
refused without a call, and holding a stranger runs on a worker thread.

Hermes's allow-list follows the hub: `sync_allowlist` puts on it every handle the door has seen that the hub knows and
takes off every one it no longer knows. It takes off only what it put on (MANAGED_NAME) -- never an owner handle, never
one approved by hand, whoever has texted. After `down_after` seconds (10 minutes) without the hub every seen guest is taken off, and put back when it
returns. When a person's level (their type, its settings, or their pool) changes, their sessions are ended, because
Hermes freezes a session's system prompt at its first turn.

`seen` maps the hub's hash of a handle to the raw handle. The hub keeps only hashes, salted with its own salt, so the
plugin learns the raw handle from the texts it sees and matches it by the hash the hub returns: `/api/hermes/request`
answers with the request's hash and `/api/hermes/who` with the sender's. It is kept beside the plugin in Hermes's home
(seen.json, 0600, never committed) and pruned of handles that are neither a person nor an open request.

C-748: once a sender is let in (the owner's own DM at the Owner type's level, unasked; anyone else at the level the hub
gave, a group's being its lowest), the chat's form is seeded from the hub's answer and the text marked seen
(PERSPECTIVE's 30-minute return); then the owner's /new or /reset returns the form to RoverByte and passes on to
Hermes, a text the hub's command table matches is answered without the model (replies.py, on the plugin's own threads)
and skipped, and `@name: rest` sets a one-turn form and passes only `rest` on. A stranger never reaches this: they are
held first, whatever they wrote.
"""
from __future__ import annotations

import asyncio
import concurrent.futures
import json
import logging
import os
import re
import threading
import time
from pathlib import Path

from .commands import at_name, called, match, whole
from .refs import plain

log = logging.getLogger("daemons_levels.door")

PLATFORM = "bluebubbles"            # gateway/config.py Platform.BLUEBUBBLES.value
MAIL = "daemons_mail"               # C-769: our own email adapter (post.py)
HERMES_MAIL = "email"               # Hermes's own, which nothing here guards: always refused
MANAGED_NAME = "daemons_levels"     # the user_name written beside a handle this plugin put on the pairing list
# C-792, DRAFT: what a stranger gets instead, once ever
BARK = "Woof! Woof woof! Arf! 🐾 My owner hasn't approved you yet. If you know {who}, reach out to them."
MAX_BARKS = 10                      # new strangers barked at in a day: past it they are only held
MAX_BARKED = 5000
# DRAFT: shown to the owner, as a request's first text, for a stranger met in a group (never the sender's words)
GROUP_NOTE = "(seen in a group chat)"
DOWN_AFTER = 600.0                  # seconds without the hub before guests come off the allow-list (HERMES.md 3)
MEMBERS_TTL = 600.0                 # a group's participants, as BlueBubbles gave them, are trusted this long
MAX_GROUPS = 256
DISPATCH_TIMEOUT = 1.0              # the hook runs on the gateway's loop: a hub call there waits at most this long
HOLD_WORKERS = 1                    # holds run on the plugin's own executor, never Hermes's (it runs agent turns)
MAX_PENDING_HOLDS = 8               # holds waiting or running at once; past this a stranger's text is dropped unheld
BREAKER = 30.0                      # after a failed call on the loop, guests are refused without asking for this long
HELD = {"action": "skip", "reason": "daemons_levels: held as a request"}
# Gateway slash commands (MessageEvent.is_command: text.startswith("/"), gateway/platforms/base.py) are the owner's
# alone: /background and /kanban run agents outside the turn's session context, so the tool gate cannot see who asked.
# Anyone else -- a guest, or the owner in a group (which runs at the group's level) -- is dropped silently.
COMMAND = {"action": "skip", "reason": "daemons_levels: commands are the owner's"}
# C-748: a text answered at the door, without the model (replies.py)
COMMANDED = {"action": "skip", "reason": "daemons_levels: command"}
COMMANDS_TTL = 60.0                 # the hub's command table is asked again after this long (the sync refreshes it)
# the owner's own DM is never asked about: it runs at the Owner type's level, which may always switch daemon
OWNER_LEVEL = {"id": "owner", "name": "Owner", "canSwitchDaemon": True}
RESETS = ("/new", "/reset")         # Hermes's own commands that start a session afresh: the form returns too


def _skip(why: str) -> dict:
    return {"action": "skip", "reason": f"daemons_levels: {why}"}


def _plat(p) -> str | None:
    return getattr(p, "value", p)


def _ok(w: dict | None) -> bool:
    return bool(w and w.get("known") and w.get("level"))


def _sig(w: dict) -> str:
    """What a person's sessions were built from: their level (the whole type) and their pool."""
    return json.dumps([w.get("level"), w.get("pool")], sort_keys=True)


def default_seen_path(env=None) -> Path:
    env = os.environ if env is None else env
    home = Path(env.get("HERMES_HOME") or Path.home() / ".hermes")
    return home / "plugins" / "daemons_levels" / "seen.json"


def owner_handles(env=None) -> set[str]:
    """The owner's handles, each also as BlueBubbles would send it: a North American number written without its +1
    counts with it (a sender always arrives as +1 and ten digits)."""
    named = _named_owners(env)
    return named | {e for e in map(e164, named) if e}


def widened_owners(env=None) -> set[str]:
    """The owner handles Hermes itself would not recognise: it compares BLUEBUBBLES_ALLOWED_USERS exactly."""
    return owner_handles(env) - _named_owners(env)


def _named_owners(env=None) -> set[str]:
    """BLUEBUBBLES_ALLOWED_USERS as gateway/run.py `_is_user_authorized` reads it: split on commas, each stripped,
    blanks dropped. "*" (allow everyone) names nobody, so it is left out."""
    env = os.environ if env is None else env
    raw = env.get("BLUEBUBBLES_ALLOWED_USERS", "") or ""
    return {u.strip() for u in raw.split(",") if u.strip() and u.strip() != "*"}


def e164(handle: str) -> str | None:
    """A ten-digit North American number, however punctuated, with or without its 1, as +1 and the ten; else None."""
    if not re.fullmatch(r"\+?[0-9 ().-]+", handle):
        return None
    digits = re.sub(r"[^0-9]", "", handle)
    if len(digits) == 11 and digits[0] == "1":
        return "+" + digits
    return "+1" + digits if len(digits) == 10 and not handle.startswith("+") else None


def end_sessions_of(handles, session_store, gateway=None) -> int:
    """End every BlueBubbles session whose sender is one of `handles` (DMs, and their per-person group sessions), as
    Hermes's own /reset does: the cached agent evicted, then the session reset to a new id. Returns how many."""
    want = {h for h in handles if h}
    if not want or session_store is None:
        return 0
    n = 0
    for e in session_store.list_sessions():
        o = getattr(e, "origin", None)
        if o is None or getattr(o, "user_id", None) not in want:
            continue
        if _plat(getattr(o, "platform", None) or getattr(e, "platform", None)) != PLATFORM:
            continue
        evict = getattr(gateway, "_evict_cached_agent", None)
        if evict is not None:
            evict(e.session_key)        # else a cached agent with the old id reads as a "session split" and undoes it
        session_store.reset_session(e.session_key)
        n += 1
    return n


def _approve(pairing, raw: str, platform: str = PLATFORM) -> bool:
    if pairing.is_approved(platform, raw):
        return False
    with pairing._lock:                 # gateway/pairing.py: _approve_user "must be called under self._lock"
        pairing._approve_user(platform, raw, MANAGED_NAME)
    return True


def sync_allowlist(hub, pairing, seen: dict, *, owners=frozenset(), levels: dict | None = None,
                   version=None, approve: bool = True) -> dict:
    """One pass of the allow-list against the hub. `seen` (hash -> raw handle) and `levels` (hash -> what their
    sessions were built from) are updated in place: handles that are neither a person nor an open request are dropped.
    Returns {reachable, version, approved, revoked, changed (raw handles whose level moved), dropped (hashes)}."""
    out = {"reachable": False, "version": version, "approved": [], "revoked": [], "changed": [], "dropped": [],
           "adopted": []}
    st = hub.state()
    if st is None:
        return out
    out["reachable"], out["version"], out["commands"] = True, st.get("version"), st.get("commands")
    if version is not None and st.get("version") != version and hasattr(hub, "forget"):
        hub.forget()                    # the book moved: ask afresh rather than from a minute-old answer
    levels = {} if levels is None else levels
    managed = set(managed_approvals(pairing))
    open_requests = {r.get("hash") for r in st.get("requests") or [] if isinstance(r, dict)}
    for h, raw in sorted(seen.items()):
        if raw in owners:
            continue
        w = hub.who(raw, raw)
        if w is None:
            continue                    # no answer for this one: leave it as it is until the next pass
        ok = _ok(w)
        if ok and approve and _approve(pairing, raw):
            out["approved"].append(raw)
        elif not ok and raw in managed:     # only what this plugin put on: a hand approval is the owner's
            pairing.revoke(PLATFORM, raw)
            out["revoked"].append(raw)
        sig = _sig(w) if ok else None
        prev = levels.get(h)
        if prev is not None and prev != sig:
            out["changed"].append(raw)
        if sig is None:
            levels.pop(h, None)
        else:
            levels[h] = sig
        if not ok and h not in open_requests:
            seen.pop(h, None)           # declined, expired or removed: learned again from their next text
            out["dropped"].append(h)
    # every approval this plugin made, even one `seen` lost (seen.json gone, unwritable, or a new HERMES_HOME):
    # kept and tracked again while the hub still knows it by its hash, otherwise taken off
    tracked = set(seen.values())
    for raw in managed_approvals(pairing):
        if raw in owners or raw in tracked:
            continue
        w = hub.who(raw, raw)
        if w is None:
            continue
        if _ok(w) and w.get("hash"):
            seen[w["hash"]] = raw
            levels.setdefault(w["hash"], _sig(w))
            out["adopted"].append(w["hash"])
        else:
            pairing.revoke(PLATFORM, raw)
            out["revoked"].append(raw)
    return out


def managed_approvals(pairing) -> list[str]:
    """Handles on Hermes's BlueBubbles pairing list that this plugin put there (gateway/pairing.py list_approved
    returns each entry's user_name, which _approve writes as MANAGED_NAME). Hand approvals carry another name."""
    lister = getattr(pairing, "list_approved", None)
    if lister is None:
        return []
    return [e.get("user_id") for e in lister(PLATFORM) or []
            if isinstance(e, dict) and e.get("user_name") == MANAGED_NAME and e.get("user_id")]


class _NoHub:
    """Stands in when the plugin is not paired with a hub: every answer is 'unreachable', so guests fail closed."""

    def who(self, *a, **k):
        return None

    def state(self, *a, **k):
        return None

    def cached(self, *a, **k):
        return None

    def ask(self, *a, **k):
        return None, False

    def hold(self, *a, **k):
        return None

    def forget_handle(self, *a, **k):
        return None

    def daemons(self, *a, **k):
        return None

    def card(self, *a, **k):
        return None

    def set_form(self, *a, **k):
        return None

    def put_form(self, *a, **k):
        return None, False

    def speak(self, *a, **k):
        return None

    def art(self, *a, **k):
        return None

    def song(self, *a, **k):
        return None

    def set_notify(self, *a, **k):
        return False

    def add_person(self, *a, **k):
        return False

    def notify_list(self, *a, **k):
        return None


class Door:
    def __init__(self, hub, seen_path: Path | str | None = None, owners=None, clock=time.monotonic, pairing=None,
                 down_after: float = DOWN_AFTER, members_ttl: float = MEMBERS_TTL, widened=frozenset()):
        self.hub = hub if hub is not None else _NoHub()
        self.seen_path = Path(seen_path) if seen_path is not None else default_seen_path()
        self.owners = set(owner_handles() if owners is None else owners)
        self.widened = set(widened)         # owner handles Hermes's exact allow-list lacks
        self.clock, self.down_after, self.members_ttl = clock, down_after, members_ttl
        self.pairing, self.gateway, self.session_store = pairing, None, None
        self._lock = threading.Lock()
        self.seen, self.levels = self._load()
        self.chats = self._load_chats()     # C-750: hub hash -> the DM chat the guest was last seen in
        self.barked = self._load_barked()   # C-792: hub hash -> when it was barked at
        self.manners = None                 # C-792: register() sets it (manners.py), and the contacts (contacts.py)
        self.contacts = None
        self.notifier = None                # C-750: register() sets it; the sync loop calls it
        self._loop = None                   # the gateway's loop, noted from the dispatch hook
        self.version, self.last_ok, self.parked = None, clock(), False
        self._hub_down = False              # the sync thread's last state() found no hub
        self._breaker_until = float("-inf")  # a dispatch call failed: refuse guests unasked until then
        self._members: dict[str, tuple[float, list | None]] = {}
        self._fetching: set[str] = set()
        self._tasks: set = set()
        self._holds: set = set()           # handles (or a group's chat) with a hold waiting or running: one each
        self._pool: concurrent.futures.ThreadPoolExecutor | None = None
        self._thread: threading.Thread | None = None
        self._stop = threading.Event()
        self._wake = threading.Event()
        self.autostart = False          # register() sets it: the sync thread starts with the first text (a gateway)
        self.guests_refused: str | None = None  # register() sets why, while Hermes's nudges are on (final review R1)
        self.forms = None               # C-748: register() sets the Forms (perspective.py) and Replies (replies.py);
        self.replies = None             # without them the door answers no command, as plan 1's did
        self._table: tuple[float, list] | None = None   # (when, the hub's command table)

    # ---- seen.json
    def _load(self) -> tuple[dict, dict]:
        try:
            d = json.loads(self.seen_path.read_text())
            hs, lv = d.get("handles") or {}, d.get("levels") or {}
            if isinstance(hs, dict) and isinstance(lv, dict):
                return ({str(k): str(v) for k, v in hs.items()}, {str(k): str(v) for k, v in lv.items()})
        except (OSError, ValueError, AttributeError):
            pass
        return {}, {}

    def _load_chats(self) -> dict:
        try:
            ch = json.loads(self.seen_path.read_text()).get("chats") or {}
            return {str(k): str(v) for k, v in ch.items()} if isinstance(ch, dict) else {}
        except (OSError, ValueError, AttributeError):
            return {}

    def _load_barked(self) -> dict:
        try:
            b = json.loads(self.seen_path.read_text()).get("barked") or {}
            return {str(k): float(v) for k, v in b.items()}
        except (OSError, ValueError, AttributeError, TypeError):
            return {}

    def _bark(self, h: str | None, raw: str) -> bool:
        """C-792: may this stranger be barked at now? Once ever, and kept on disk before it is said. Only a whole number
        or an email: a bank's short code is not barked at."""
        if not h or not ("@" in raw or len(re.sub(r"\D", "", raw)) >= 7):
            return False
        now = time.time()
        with self._lock:
            if h in self.barked or sum(now - t < 86400 for t in self.barked.values()) >= MAX_BARKS:
                return False
            self.barked[h] = now
            while len(self.barked) > MAX_BARKED:
                self.barked.pop(min(self.barked, key=self.barked.get))
            if self._save_locked():
                return True
            self.barked.pop(h, None)
            return False

    def _note_chat(self, h: str | None, chat: str) -> None:
        if not h or not chat:
            return
        with self._lock:
            if self.chats.get(h) == chat:
                return
            self.chats[h] = chat
            self._save_locked()

    def _save_locked(self) -> bool:
        p = self.seen_path
        try:
            p.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            tmp = p.with_name(p.name + ".tmp")
            fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, "w") as f:
                json.dump({"handles": self.seen, "levels": self.levels, "chats": self.chats, "barked": self.barked}, f, indent=1, sort_keys=True)
            os.chmod(tmp, 0o600)
            os.replace(tmp, p)
            return True
        except OSError as e:
            log.warning("daemons_levels: could not keep %s: %s", p, e)
            return False

    def _remember(self, h: str | None, raw: str, w: dict | None) -> bool:
        """Record raw under the hub's hash h (and a level baseline). True only when it is recorded and kept on disk:
        an approval is made only for a handle the sync can later take back off."""
        if not h or raw in self.owners:
            return False
        with self._lock:
            want_level = w is not None and _ok(w) and h not in self.levels
            if self.seen.get(h) == raw and not want_level:
                return True
            before = (dict(self.seen), dict(self.levels))
            self.seen[h] = raw
            if want_level:
                self.levels[h] = _sig(w)      # a baseline only: a change is the sync's to notice and act on
            if self._save_locked():
                return True
            self.seen, self.levels = before
            return False

    def _hub_open(self) -> bool:
        """The breaker: the hub is known to be down, so the loop does not wait on it."""
        return self._hub_down or self.clock() < self._breaker_until

    # ---- the hook
    def on_dispatch(self, event=None, gateway=None, session_store=None, **_):
        try:
            return self._plain(event, self._door(event, gateway, session_store))
        except Exception:
            log.exception("daemons_levels: the door failed; failing closed for guests")
            src = getattr(event, "source", None)
            if src is not None and _plat(getattr(src, "platform", None)) in (MAIL, HERMES_MAIL):
                return _skip("error")
            if src is None or _plat(getattr(src, "platform", None)) != PLATFORM:
                return None
            if getattr(src, "chat_type", "dm") == "dm" and getattr(src, "user_id", None) in self.owners:
                return None
            return _skip("error")

    def _plain(self, event, out):
        """C-770: what the door lets through, with any `@file:` taken out (refs.py), unless it is the owner's own DM."""
        src = getattr(event, "source", None)
        if src is None or _plat(src.platform) not in (PLATFORM, MAIL) or (out is not None and out.get("action") != "rewrite"):
            return out
        if _plat(src.platform) == PLATFORM and src.chat_type == "dm" and src.user_id in self.owners:
            return out
        text = out["text"] if out is not None else getattr(event, "text", None) or ""
        safe = plain(text)
        return out if safe == text else {"action": "rewrite", "text": safe}

    def _door(self, event, gateway, session_store):
        src = getattr(event, "source", None)
        plat = _plat(src.platform) if src is not None else None
        if plat == HERMES_MAIL:
            return _skip("Hermes's own email is not guarded")
        if plat not in (PLATFORM, MAIL):
            return None
        if gateway is not None:
            self.gateway = gateway
            self.pairing = getattr(gateway, "pairing_store", None) or self.pairing
        if session_store is not None:
            self.session_store = session_store
        if self.autostart and self._thread is None:
            self.start()
        try:
            self._loop = asyncio.get_running_loop()
        except RuntimeError:
            pass
        if plat == MAIL:
            return self._letter(event, src)
        sender = src.user_id
        if not sender:
            return None                 # Hermes drops a text with no sender itself
        is_group = src.chat_type != "dm"
        if not is_group and sender in self.owners:
            if sender in self.widened and self.pairing is not None:
                _approve(self.pairing, sender)      # Hermes's own check would not match this form of the handle
            # the owner always reaches Hermes, hub or no hub; only a command (or /new, /reset) is answered here
            return self._commands(event, gateway, sender, OWNER_LEVEL, None, owner_dm=True)
        if (getattr(event, "text", None) or "").startswith("/"):
            return COMMAND                # a gateway command, from anyone but the owner's own DM (see COMMAND)
        members = None
        if is_group:
            members = self._group_members(event, gateway)
            if members is None:
                return _skip("group members not known yet")
        w = self.answer(sender, src.chat_id, members)
        if w is None:
            return _skip("hub unreachable")
        if _ok(w):
            if self.guests_refused:
                return _skip(f"guests refused: {self.guests_refused}")    # no approval, no turn
            if sender not in self.owners:
                # a group's answer is the group's (its lowest level, its pool), never this person's own baseline:
                # the sync sets that from their own answer (final review I5)
                if self._remember(w.get("hash"), sender, None if is_group else w):
                    if self.pairing is not None:
                        _approve(self.pairing, sender)
                elif not (self.pairing is not None and self.pairing.is_approved(PLATFORM, sender)):
                    return _skip("could not record this handle")   # passing would set off Hermes's pairing reply
                if not is_group:
                    self._note_chat(w.get("hash"), src.chat_id)
            if is_group and self.manners is not None and not self.manners.heard(event, (w.get("person") or {}).get("name"),
                                                                                self._form_name(src.chat_id)):
                return None                 # C-792: not to RoverByte, so no command; whether to speak is the turn's to say
            return self._commands(event, gateway, sender, w.get("level"), w)
        if self._hub_open():
            return HELD                 # the cache says stranger, but the hub cannot take a request now
        self._hold_off_loop(event, gateway, sender, members, is_group)
        return HELD

    def _form_name(self, chat: str) -> str | None:
        """The name of the daemon a chat is talking to, when it is not RoverByte."""
        from .perspective import ROVERBYTE
        species = self.forms.form(chat) if self.forms is not None else ROVERBYTE
        if species == ROVERBYTE or self._hub_open():
            return None
        rows = self.hub.daemons(timeout=DISPATCH_TIMEOUT)
        if rows is None:
            self._trip()
        return next((r["name"] for r in rows or [] if r["species"] == species), None)

    def _letter(self, event, src):
        """C-769: an email, which post.py has already proved and asked the hub about; asked again here, where Hermes's
        own check is decided. Everyone takes the hub's answer, the owner too; nobody's letter is a command."""
        sender = src.user_id
        if not sender or src.chat_type != "dm" or src.chat_id != sender:
            return _skip("not one person's email")
        if (getattr(event, "text", None) or "").lstrip().startswith("/"):
            return COMMAND
        w = self.answer(sender, sender)
        if w is None:
            return _skip("hub unreachable")
        if self.pairing is None:
            return _skip("no allow-list")
        if not _ok(w) or self.guests_refused:
            self.pairing.revoke(MAIL, sender)
            return _skip("not someone who may email")
        _approve(self.pairing, sender, MAIL)
        return None

    # ---- C-748: commands, for a sender already let in
    def _commands(self, event, gateway, sender, level, w, owner_dm=False):
        """None to pass the text on to Hermes as before; COMMANDED when it was answered here; a rewrite for
        `@name:`. Called only once the sender is let in -- never for a stranger."""
        forms = self.forms
        if forms is None or not isinstance(level, dict):
            return None
        from .perspective import NOT_HERE, REFUSED, ROVERBYTE   # perspective imports this module: not at the top
        src, text = event.source, event.text or ""
        chat = src.chat_id
        if w is not None:
            forms.note_form(chat, w.get("form"), seed=True)   # a form the hub held across a restart
        forms.seen(chat, breaker=self)          # every hub call on the loop goes through the breaker
        if text.startswith("/"):        # only the owner's own DM gets here with one (COMMAND refuses the rest)
            first = text.split(maxsplit=1)[0].lower() if text.strip() else ""
            if owner_dm and first in RESETS:
                forms.back(chat, level, breaker=self)
                if getattr(self.replies, "lead", None) is not None:
                    self.replies.lead.leave(chat)
            return None
        if self.replies is not None:
            admin = getattr(self.replies, "admin", None) if owner_dm else None      # C-765: the owner's own DM only
            to = getattr(self.replies, "texting", None) if owner_dm else None            # C-792: and here
            lead = getattr(self.replies, "lead", None) if owner_dm else None             # C-767: and here
            media = bool(getattr(event, "media_urls", None))
            did = lead.read(chat, text, media) if lead is not None else None            # each is asked, so each drops what
            hit = to.read(chat, text) if to is not None else None                      # it was waiting on a "yes" to
            hit = did or hit or (admin.read(chat, text) if admin is not None else None)
            if hit is None and lead is not None and whole(text) != "help":
                hit = lead.talk(chat, text, media)          # in a 1:1, every other word is the daemon's
            hit = hit or self._whole(forms, chat, text, ROVERBYTE) or match(text, self._command_table())
            if hit is not None:
                adapter = getattr(gateway, "adapters", {}).get(src.platform) if gateway is not None else None
                if adapter is not None:
                    self._spawn(gateway, self.replies.answer(adapter, chat, sender, hit[0], hit[1], level))
                return COMMANDED
        named = at_name(text)
        if named is not None:
            name, rest = named
            if rest.lstrip().startswith("/") and not owner_dm:
                return COMMAND          # the rewrite would run as a gateway command: as a leading "/", refused (C1)
            if not level.get("canSwitchDaemon"):
                self._send(gateway, src, REFUSED)
                return _skip("this chat may not change form")
            if forms.one_off(chat, name, breaker=self) is None:
                # the words still go on, as RoverByte (Review Focus 5); a resolve that could not reach the hub has
                # opened the breaker, and then nobody is told the daemon is not here
                if not self._hub_open():
                    self._send(gateway, src, NOT_HERE.format(name=name.upper()))
                return None
            return {"action": "rewrite", "text": rest}
        return None

    def _whole(self, forms, chat, text, rover):
        """C-760: the commands that are the whole text -- help, home (only from another form: RoverByte's own chat may
        say "bye"), and `call <name>` (only the full name of a daemon that is here: "call me later" is talk)."""
        cmd = whole(text)
        if cmd in ("help", "which"):
            return cmd, ""
        if cmd == "home" and forms.form(chat) != rover:
            return "back", ""
        name = called(text)
        if name:
            d = forms._resolve(name, breaker=self)[0]
            if d is not None and d["name"].lower() == name.strip().lower():
                return ("back", "") if d["species"] == rover else ("become", d["name"])
        return None

    def _command_table(self) -> list:
        """The hub's command table: the sync's, or asked for here (a short call, through the breaker) when it is
        older than a minute. An older table serves while the hub cannot be asked; none if it never answered."""
        hit = self._table
        if hit is not None and self.clock() - hit[0] < COMMANDS_TTL:
            return hit[1]
        if self._hub_open():
            return hit[1] if hit else []
        st = self.hub.state(timeout=DISPATCH_TIMEOUT)
        if st is None:
            self._trip()
            return hit[1] if hit else []
        return self._keep_table(st.get("commands"))

    def _keep_table(self, rows) -> list:
        table = [dict(c, phrases=[p for p in c["phrases"] if isinstance(p, str)])
                 for c in (rows if isinstance(rows, list) else [])
                 if isinstance(c, dict) and isinstance(c.get("id"), str) and isinstance(c.get("phrases"), list)]
        self._table = (self.clock(), table)
        return table

    def answer(self, handle, chat, members=None) -> dict | None:
        """The hub's answer for this sender in this chat, through the breaker: while it is open only a young cached
        answer counts and no call is made; otherwise one short call, and a failed one opens the breaker (even when an
        older answer is served). None: unknown -- the caller fails closed. Shared with the tool gate (gate.py)."""
        if self._hub_open():
            return self.hub.cached(handle, chat, members)
        w, fresh = self._ask(handle, chat, members)
        if not fresh:
            self._trip()
        return w

    def _ask(self, handle, chat, members=None):
        ask = getattr(self.hub, "ask", None)
        if ask is not None:
            return ask(handle, chat, members, timeout=DISPATCH_TIMEOUT)
        w = self.hub.who(handle, chat, members, timeout=DISPATCH_TIMEOUT)
        return w, w is not None

    def _trip(self) -> None:
        self._breaker_until = self.clock() + BREAKER

    # the breaker, for Forms's calls made on the gateway's loop (perspective.py)
    def hub_open(self) -> bool:
        return self._hub_open()

    def trip(self) -> None:
        self._trip()

    def holds_pending(self) -> int:
        return len(self._holds)

    def _hold_pool(self):
        if self._pool is None:
            self._pool = concurrent.futures.ThreadPoolExecutor(HOLD_WORKERS, thread_name_prefix="daemons_levels-hold")
        return self._pool

    def _hold_off_loop(self, event, gateway, sender, members, is_group) -> None:
        """Hold the stranger(s) on a worker thread: the result only feeds `seen` and the one line, so the gateway's
        loop never waits on the hub for it."""
        src, text = event.source, event.text or ""
        key = src.chat_id if is_group else sender
        if key in self._holds or len(self._holds) >= MAX_PENDING_HOLDS:
            return                      # one hold per handle at a time, and only so many: a flood is dropped here

        def work() -> bool:
            strangers = [sender] if not is_group else self._strangers(sender, members, src.chat_id)
            first = None
            for s in strangers:
                r = self.hub.hold(s, text if s == sender else GROUP_NOTE, timeout=DISPATCH_TIMEOUT)
                if r is None:
                    self._trip()
                    continue
                if r.get("known"):
                    # the hub knows them (added since this cache's answer): no request was made; drop the stale
                    # answer so their next text is let in (final review I4)
                    forget = getattr(self.hub, "forget_handle", None)
                    if forget is not None:
                        forget(s)
                    continue
                if not r.get("blocked"):
                    self._remember(r.get("hash"), s, None)
                if s == sender:
                    first = r
            return bool(not is_group and first and not first.get("blocked") and self._bark(first.get("hash"), sender))

        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            work()                      # no loop (not the gateway): nothing to block, and nothing to send with
            return

        async def job():
            try:
                if await loop.run_in_executor(self._hold_pool(), work):
                    who = (os.environ.get("DAEMONS_OWNER_NAME") or "").strip() or "my owner"
                    self._send(gateway, src, BARK.format(who=who))
            except Exception:
                log.exception("daemons_levels: could not hold a request")
            finally:
                self._holds.discard(key)

        self._holds.add(key)            # touched only on the gateway's loop (here and in job), so no lock is needed
        self._spawn(gateway, job())

    def _strangers(self, sender: str, members: list, chat: str) -> list:
        out = []
        for m in dict.fromkeys([sender, *members]):
            if m in self.owners:
                continue
            w = self.hub.who(m, chat, timeout=DISPATCH_TIMEOUT)
            if w is not None and not _ok(w):
                out.append(m)
        return out

    # ---- groups: who is in them
    def _group_members(self, event, gateway) -> list | None:
        chat = event.source.chat_id
        parts = _participants_in(getattr(event, "raw_message", None))
        now = self.clock()
        if parts:
            self._cache_members(chat, now, parts)
            return parts
        hit = self._members.get(chat)
        if hit and now - hit[0] < self.members_ttl:
            return hit[1]               # None: BlueBubbles could not say -- fail closed until it is asked again
        adapter = getattr(gateway, "adapters", {}).get(event.source.platform) if gateway is not None else None
        if adapter is None or not hasattr(adapter, "get_chat_info") or chat in self._fetching:
            return None
        self._fetching.add(chat)

        async def fetch():
            try:
                info = await adapter.get_chat_info(chat)
                got = [a for a in (info or {}).get("participants") or [] if isinstance(a, str) and a.strip()]
                self._cache_members(chat, self.clock(), got or None)
                if got and hasattr(adapter, "handle_message"):
                    await adapter.handle_message(event)       # round again, now that the members are known
            except Exception:
                log.exception("daemons_levels: could not read a group's members")
                self._cache_members(chat, self.clock(), None)
            finally:
                self._fetching.discard(chat)

        self._spawn(gateway, fetch())
        return None

    def members_of(self, chat: str) -> list | None:
        """A group's members as the door last cached them, if young enough to trust; None when not known (the tool
        gate cannot fetch them, so it fails closed until the door sees the group's next text)."""
        hit = self._members.get(chat)
        if hit and self.clock() - hit[0] < self.members_ttl and hit[1]:
            return list(hit[1])
        return None

    def _cache_members(self, chat: str, t: float, parts: list | None) -> None:
        self._members.pop(chat, None)
        self._members[chat] = (t, parts)
        while len(self._members) > MAX_GROUPS:
            self._members.pop(next(iter(self._members)))

    # ---- sending, from a synchronous hook on the gateway's loop (the spike's way: a task on the running loop)
    def _send(self, gateway, src, text: str) -> None:
        adapter = getattr(gateway, "adapters", {}).get(src.platform) if gateway is not None else None
        if adapter is not None:
            self._spawn(gateway, adapter.send(src.chat_id, text))

    def _spawn(self, gateway, coro) -> None:
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            coro.close()
            return
        task = loop.create_task(coro)
        tasks = getattr(gateway, "_background_tasks", None)
        tasks = tasks if isinstance(tasks, set) else self._tasks
        tasks.add(task)
        task.add_done_callback(tasks.discard)

    # ---- the allow-list
    def sync(self) -> dict | None:
        pairing = self.pairing
        if pairing is None:
            return None
        with self._lock:
            seen, levels = dict(self.seen), dict(self.levels)
        out = sync_allowlist(self.hub, pairing, seen, owners=self.owners, levels=levels, version=self.version,
                             approve=not self.guests_refused)
        self._hub_down = not out["reachable"]
        if not out["reachable"]:
            if not self.parked and self.clock() - self.last_ok >= self.down_after:
                for raw in managed_approvals(pairing):      # only what this plugin put on
                    if raw not in self.owners:
                        pairing.revoke(PLATFORM, raw)
                self.parked = True
                log.warning("daemons_levels: no hub for %ds: guests taken off the allow-list", self.down_after)
            return out
        self.last_ok, self.parked, self.version = self.clock(), False, out["version"]
        self._keep_table(out.get("commands"))
        with self._lock:
            for h in out["dropped"]:
                self.seen.pop(h, None)
                self.levels.pop(h, None)
                self.chats.pop(h, None)
            for h in out["adopted"]:
                self.seen[h] = seen[h]
            for h in seen:
                if h in levels:
                    self.levels[h] = levels[h]
                else:
                    self.levels.pop(h, None)
            self._save_locked()
        if out["changed"]:
            n = end_sessions_of(out["changed"], self.session_store, self.gateway)
            log.info("daemons_levels: %d session(s) ended for a change of level", n)
        return out

    # ---- the thread
    def start(self, interval: float = 60.0) -> None:
        if self._thread is not None:
            return
        self._stop.clear()

        def loop():
            while not self._stop.is_set():
                try:
                    self.sync()
                except Exception:
                    log.exception("daemons_levels: allow-list sync failed")
                self._notify()
                if self.contacts is not None and not self._hub_open() and self.contacts.due():
                    self.contacts.run()     # C-792: never raises
                self._wake.wait(interval)
                self._wake.clear()

        self._thread = threading.Thread(target=loop, name="daemons_levels-sync", daemon=True)
        self._thread.start()

    def _notify(self) -> None:
        """C-750: on the sync thread, poll for new daemons when due. The texts are sent on the gateway's loop (where the
        adapter lives); the hub is called off it, and not at all while the breaker is open."""
        n, loop, gw = self.notifier, self._loop, self.gateway
        if n is None or loop is None or gw is None or self._hub_open() or not n.due():
            return
        adapter = None
        for k, a in (getattr(gw, "adapters", {}) or {}).items():
            if _plat(k) == PLATFORM:
                adapter = a
        if adapter is None:
            return
        with self._lock:
            chats = {h: c for h, c in self.chats.items() if h in self.seen}
        try:
            asyncio.run_coroutine_threadsafe(n.run(adapter, chats), loop).result(timeout=120)
        except Exception:
            log.exception("daemons_levels: the new-daemon poll did not finish")

    def let_in(self, raw: str | None) -> None:
        """C-765: the owner has just let someone in: their next text is asked about afresh, and the sync runs now."""
        forget = getattr(self.hub, "forget_handle", None)
        if raw and forget is not None:
            forget(raw)
        self.kick()

    def kick(self) -> None:
        self._wake.set()

    def stop(self, timeout: float = 5.0) -> None:
        if self._pool is not None:
            self._pool.shutdown(wait=False, cancel_futures=True)
            self._pool = None
        t = self._thread
        if t is None:
            return
        self._stop.set()
        self._wake.set()
        t.join(timeout)
        self._thread = None


def _participants_in(raw) -> list | None:
    """Participants, if a BlueBubbles webhook payload carried them (data.chats[0].participants[].address)."""
    try:
        data = raw.get("data") if isinstance(raw, dict) else None
        chats = (data or raw or {}).get("chats") or []
        parts = chats[0].get("participants") or []
        got = [(p.get("address") if isinstance(p, dict) else p) for p in parts]
        got = [a.strip() for a in got if isinstance(a, str) and a.strip()]
        return got or None
    except (AttributeError, IndexError, TypeError):
        return None
