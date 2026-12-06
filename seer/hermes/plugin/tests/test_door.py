"""C-745 (docs/HERMES.md 3, 5): the door -- strangers held as requests, Hermes's allow-list following the hub, and a
person's sessions ended when their type changes.

The fakes mirror Hermes v0.13.0's own shapes (never imported here):
  - MessageEvent / SessionSource: gateway/platforms/base.py:870, gateway/session.py:71 (text, source, raw_message;
    source.platform, chat_id, chat_type "dm"|"group", user_id)
  - the hook's kwargs event/gateway/session_store: gateway/run.py:4903
  - gateway.adapters keyed by Platform, gateway.pairing_store, gateway._background_tasks, gateway._evict_cached_agent:
    gateway/run.py:1148, 12525
  - BlueBubblesAdapter.send(chat_id, content, reply_to=None, metadata=None), get_chat_info(chat_id) -> {participants},
    handle_message(event): gateway/platforms/bluebubbles.py:404, 650; gateway/platforms/base.py:2616
  - PairingStore.is_approved(platform, user_id), _approve_user(platform, user_id, user_name="") under _lock,
    revoke(platform, user_id) -> bool: gateway/pairing.py:114-148
  - SessionStore.list_sessions() -> [SessionEntry(session_key, origin, platform)], reset_session(key):
    gateway/session.py:1124, 1231
Only +1 555 01xx handles.
"""
import asyncio
import json
import os
import stat
import threading
from dataclasses import dataclass
from enum import Enum

import pytest

from daemons_levels import door as door_mod
from daemons_levels.door import Door, UNKNOWN_LINE, end_sessions_of, owner_handles, sync_allowlist


class Platform(Enum):
    BLUEBUBBLES = "bluebubbles"
    TELEGRAM = "telegram"


@dataclass
class Source:
    platform: Platform
    chat_id: str
    chat_type: str = "dm"
    user_id: str | None = None
    user_name: str | None = None


@dataclass
class Event:
    text: str
    source: Source
    raw_message: object = None


OWNER = "+15550100"
PAT = "+15550111"          # a Friend
KIM = "+15550112"          # Family
STRANGER = "+15550123"
OTHER = "+15550124"

FRIEND = {"id": "friend", "name": "Friend", "tools": "creative", "memory": "personal", "unknownReply": "silent"}
FAMILY = {"id": "family", "name": "Family", "tools": "creative", "memory": "household", "unknownReply": "silent"}
ACQ = {"id": "acquaintance", "name": "Acquaintance", "tools": "creative", "memory": "none", "unknownReply": "silent"}


def dm(sender, text="hi"):
    return Event(text, Source(Platform.BLUEBUBBLES, f"iMessage;-;{sender}", "dm", sender, sender))


def group(sender, text="hi all", chat="iMessage;+;chat0001", participants=None):
    raw = None
    if participants is not None:
        raw = {"type": "new-message", "data": {"chats": [{"guid": chat, "participants": [{"address": a} for a in participants]}]}}
    return Event(text, Source(Platform.BLUEBUBBLES, chat, "group", sender, sender), raw)


class FakeHub:
    """Answers as the hub's /api/hermes/* would; `who` is None when down (Hub's fail-closed answer)."""

    def __init__(self):
        self.up = True
        self.version = 1
        self.people = {PAT: (FRIEND, "person-p1", "p1"), KIM: (FAMILY, "household", "p2")}
        self.types = [FRIEND, FAMILY, dict(ACQ)]
        self.requests = {}           # hash -> count
        self.held = []               # (handle, text)
        self.who_calls = []
        self.forgot = 0

    @staticmethod
    def hash(raw):
        return "h-" + raw[-4:]

    def who(self, handle, chat, members=None):
        self.who_calls.append((handle, chat, tuple(members or ())))
        if not self.up:
            return None
        everyone = [handle] + [m for m in (members or []) if m != handle]
        known = [self.people.get(m) or (({"id": "owner"}, "owner", None) if m == OWNER else None) for m in everyone]
        if any(k is None for k in known):
            return {"known": False, "level": None, "person": None, "pool": None, "form": 1, "hash": self.hash(handle)}
        lvl, pool, pid = known[0]
        return {"known": True, "level": lvl, "person": pid and {"id": pid, "name": "x"}, "pool": pool, "form": 1,
                "hash": self.hash(handle)}

    def state(self):
        if not self.up:
            return None
        return {"version": self.version, "types": self.types, "people": [],
                "requests": [{"hash": h, "count": n} for h, n in self.requests.items()]}

    def hold(self, handle, text):
        if not self.up:
            return None
        self.held.append((handle, text))
        h = self.hash(handle)
        self.requests[h] = self.requests.get(h, 0) + 1
        return {"hash": h, "shown": "…" + handle[-4:], "count": self.requests[h]}

    def forget(self):
        self.forgot += 1


class FakePairing:
    def __init__(self, approved=()):
        self._lock = threading.RLock()
        self.approved = {p: {} for p in approved}
        self.calls = []

    def is_approved(self, platform, user_id):
        assert platform == "bluebubbles"
        return user_id in self.approved

    def _approve_user(self, platform, user_id, user_name=""):
        assert platform == "bluebubbles"
        assert self._lock._is_owned(), "Hermes: _approve_user must be called under self._lock"
        self.calls.append(("approve", user_id))
        self.approved[user_id] = {"user_name": user_name}

    def revoke(self, platform, user_id):
        assert platform == "bluebubbles"
        self.calls.append(("revoke", user_id))
        return self.approved.pop(user_id, None) is not None


@dataclass
class Entry:
    session_key: str
    origin: Source
    platform: Platform = Platform.BLUEBUBBLES
    session_id: str = "s0"


class FakeSessions:
    def __init__(self, entries=()):
        self.entries = list(entries)
        self.resets = []

    def list_sessions(self, active_minutes=None):
        return list(self.entries)

    def reset_session(self, session_key, display_name=None):
        self.resets.append(session_key)
        return object()


class FakeAdapter:
    def __init__(self, participants=None):
        self.sent = []
        self.participants = participants
        self.redispatched = []

    async def send(self, chat_id, content, reply_to=None, metadata=None):
        self.sent.append((chat_id, content))

    async def get_chat_info(self, chat_id):
        info = {"name": chat_id, "type": "group"}
        if self.participants:
            info["participants"] = list(self.participants)
        return info

    async def handle_message(self, event):
        self.redispatched.append(event)


class FakeGateway:
    def __init__(self, pairing=None, adapter=None):
        self.adapter = adapter or FakeAdapter()
        self.adapters = {Platform.BLUEBUBBLES: self.adapter}
        self.pairing_store = pairing or FakePairing()
        self._background_tasks = set()
        self.evicted = []

    def _evict_cached_agent(self, session_key):
        self.evicted.append(session_key)


class Clock:
    def __init__(self):
        self.t = 5000.0

    def __call__(self):
        return self.t


@pytest.fixture
def world(tmp_path):
    hub, clock = FakeHub(), Clock()
    d = Door(hub, seen_path=tmp_path / "seen.json", owners={OWNER}, clock=clock)
    gw = FakeGateway()
    sessions = FakeSessions()
    return d, hub, gw, sessions, clock


def dispatch(d, gw, sessions, event):
    """Run the hook as the gateway does: synchronously, on its running loop; then let what it scheduled finish."""
    async def go():
        out = d.on_dispatch(event=event, gateway=gw, session_store=sessions)
        for _ in range(3):
            if gw._background_tasks:
                await asyncio.gather(*list(gw._background_tasks))
        return out
    return asyncio.run(go())


# ---- the door

def test_stranger_is_held_not_answered(world):
    d, hub, gw, sessions, _ = world
    assert dispatch(d, gw, sessions, dm(STRANGER, "hello?")) == {"action": "skip", "reason": "daemons_levels: held as a request"}
    assert hub.held == [(STRANGER, "hello?")]
    assert gw.adapter.sent == []                                   # Acquaintance's unknownReply is silent
    assert not gw.pairing_store.is_approved("bluebubbles", STRANGER)
    assert d.seen == {"h-0123": STRANGER}                         # learned by the hub's hash, for the sync


def test_stranger_gets_one_line_when_type_says(world):
    d, hub, gw, sessions, _ = world
    hub.types[2]["unknownReply"] = "line"
    dispatch(d, gw, sessions, dm(STRANGER, "hello?"))
    dispatch(d, gw, sessions, dm(STRANGER, "anyone?"))
    assert gw.adapter.sent == [(f"iMessage;-;{STRANGER}", UNKNOWN_LINE)]       # one line, on the first text only
    assert UNKNOWN_LINE == "I only chat with people I know — I've let my human know you said hi 🐾"
    assert len(hub.held) == 2


def test_known_guest_passes_through(world):
    d, hub, gw, sessions, _ = world
    assert dispatch(d, gw, sessions, dm(PAT)) is None
    assert gw.pairing_store.is_approved("bluebubbles", PAT)        # so Hermes's own pairing check lets them in
    assert hub.held == []
    assert d.seen == {"h-0111": PAT}


def test_owner_passes_without_asking_the_hub(world):
    d, hub, gw, sessions, _ = world
    assert dispatch(d, gw, sessions, dm(OWNER)) is None
    assert hub.who_calls == [] and OWNER not in d.seen.values()
    assert gw.pairing_store.calls == []


def test_other_platforms_are_not_ours(world):
    d, hub, gw, sessions, _ = world
    e = Event("hi", Source(Platform.TELEGRAM, "42", "dm", "42"))
    assert dispatch(d, gw, sessions, e) is None and hub.who_calls == []


def test_group_with_a_stranger_is_held(world):
    d, hub, gw, sessions, _ = world
    out = dispatch(d, gw, sessions, group(PAT, "look at this", participants=[PAT, KIM, STRANGER]))
    assert out["action"] == "skip"
    assert hub.who_calls[0] == (PAT, "iMessage;+;chat0001", (PAT, KIM, STRANGER))
    assert [h for h, _ in hub.held] == [STRANGER]                  # held for the member nobody knows, not for Pat
    assert hub.held[0][1] == door_mod.GROUP_NOTE                    # Pat's words are not put in the stranger's mouth
    assert gw.adapter.sent == []                                   # no line to a group
    assert d.seen.get("h-0123") == STRANGER


def test_known_group_passes(world):
    d, hub, gw, sessions, _ = world
    assert dispatch(d, gw, sessions, group(PAT, participants=[PAT, KIM, OWNER])) is None


def test_group_members_fetched_then_the_text_dispatched_again(world):
    d, hub, gw, sessions, _ = world
    gw.adapter.participants = [PAT, KIM]
    e = group(KIM)                                                 # the webhook carried no participants
    assert dispatch(d, gw, sessions, e)["action"] == "skip"
    assert hub.who_calls == []                                     # nothing decided without the members
    assert gw.adapter.redispatched == [e]                          # sent round again once they are known
    assert dispatch(d, gw, sessions, e) is None                    # ...and this time it passes
    assert hub.who_calls[-1][2] == (PAT, KIM)


def test_group_members_unknowable_fails_closed(world):
    d, hub, gw, sessions, _ = world
    gw.adapter.participants = None                                 # BlueBubbles could not say who is in it
    e = group(PAT)
    assert dispatch(d, gw, sessions, e)["action"] == "skip"
    assert dispatch(d, gw, sessions, e)["action"] == "skip"
    assert gw.adapter.redispatched == [] and hub.who_calls == []


def test_hub_down_refuses_guests_lets_owner_through(world):
    d, hub, gw, sessions, _ = world
    hub.up = False
    assert dispatch(d, gw, sessions, dm(OWNER)) is None
    assert dispatch(d, gw, sessions, dm(PAT))["action"] == "skip"
    assert dispatch(d, gw, sessions, dm(STRANGER))["action"] == "skip"
    assert hub.held == [] and gw.adapter.sent == []
    assert not gw.pairing_store.is_approved("bluebubbles", PAT)


def test_a_crash_in_the_door_fails_closed_for_guests(world):
    d, hub, gw, sessions, _ = world
    def boom(*a, **k):
        raise RuntimeError("bad answer")
    hub.who = boom
    assert dispatch(d, gw, sessions, dm(PAT))["action"] == "skip"
    assert dispatch(d, gw, sessions, dm(OWNER)) is None


def test_owner_handles_read_like_hermes():
    # gateway/run.py _is_user_authorized: comma-split, each stripped, blanks dropped; "*" is allow-all, not a person
    assert owner_handles({"BLUEBUBBLES_ALLOWED_USERS": f" {OWNER} , a@example.com,,*"}) == {OWNER, "a@example.com"}
    assert owner_handles({}) == set()


# ---- the allow-list follows the hub

def test_sync_adds_approved_and_revokes_removed(world):
    d, hub, gw, sessions, _ = world
    pairing = FakePairing(approved=[OWNER, KIM])
    seen = {"h-0123": STRANGER, "h-0112": KIM, "h-0100": OWNER}
    hub.people[STRANGER] = (ACQ, None, "p3")                       # the owner added the stranger from the request
    del hub.people[KIM]                                            # ...and removed Kim
    out = sync_allowlist(hub, pairing, seen, owners={OWNER})
    assert pairing.is_approved("bluebubbles", STRANGER)
    assert not pairing.is_approved("bluebubbles", KIM)
    assert pairing.is_approved("bluebubbles", OWNER)               # an owner handle is never touched
    assert ("revoke", OWNER) not in pairing.calls and ("approve", OWNER) not in pairing.calls
    assert out["approved"] == [STRANGER] and out["revoked"] == [KIM] and out["reachable"] is True
    assert all(c[0] != OWNER for c in hub.who_calls)


def test_sync_keeps_a_held_stranger_until_declined(world):
    d, hub, gw, sessions, _ = world
    dispatch(d, gw, sessions, dm(STRANGER))
    d.sync()
    assert d.seen == {"h-0123": STRANGER}                         # an open request: kept, so adding them can approve
    del hub.requests["h-0123"]                                     # declined (or 30 days gone)
    d.sync()
    assert d.seen == {}
    assert json.loads((d.seen_path).read_text())["handles"] == {}


def test_sync_leaves_unseen_approvals_alone(world):
    d, hub, gw, sessions, _ = world
    pairing = FakePairing(approved=["+15550199"])                  # approved by hand with `hermes pairing`: not ours
    sync_allowlist(hub, pairing, {}, owners={OWNER})
    assert pairing.is_approved("bluebubbles", "+15550199") and pairing.calls == []


def test_sync_revokes_guests_after_10_minutes_without_hub(world):
    d, hub, gw, sessions, clock = world
    dispatch(d, gw, sessions, dm(PAT))                             # Pat is approved and seen
    pairing = gw.pairing_store
    d.sync()
    hub.up = False
    clock.t += 599
    d.sync()
    assert pairing.is_approved("bluebubbles", PAT)                 # under ten minutes: kept
    clock.t += 2
    d.sync()
    assert not pairing.is_approved("bluebubbles", PAT)             # ten minutes without the hub: taken off
    hub.up = True
    d.sync()
    assert pairing.is_approved("bluebubbles", PAT)                 # and put back when it returns


def test_sync_counts_downtime_from_start(tmp_path):
    hub, clock = FakeHub(), Clock()
    hub.up = False
    pairing = FakePairing(approved=[PAT])
    (tmp_path / "seen.json").write_text(json.dumps({"handles": {"h-0111": PAT}, "levels": {}}))
    d = Door(hub, seen_path=tmp_path / "seen.json", owners={OWNER}, clock=clock, pairing=pairing)
    d.sync()
    assert pairing.is_approved("bluebubbles", PAT)
    clock.t += 600
    d.sync()
    assert not pairing.is_approved("bluebubbles", PAT)


def test_type_change_ends_sessions(world):
    d, hub, gw, sessions, _ = world
    sessions.entries = [
        Entry(f"agent:main:bluebubbles:dm:iMessage;-;{PAT}", Source(Platform.BLUEBUBBLES, f"iMessage;-;{PAT}", "dm", PAT)),
        Entry(f"agent:main:bluebubbles:group:iMessage;+;chat0001:{PAT}",
              Source(Platform.BLUEBUBBLES, "iMessage;+;chat0001", "group", PAT)),
        Entry(f"agent:main:bluebubbles:dm:iMessage;-;{KIM}", Source(Platform.BLUEBUBBLES, f"iMessage;-;{KIM}", "dm", KIM)),
    ]
    dispatch(d, gw, sessions, dm(PAT)); dispatch(d, gw, sessions, dm(KIM))
    d.sync()
    assert sessions.resets == []                                   # nothing moved yet
    hub.version = 2
    hub.people[PAT] = (FAMILY, "household", "p1")                  # Pat made Family
    d.sync()
    assert hub.forgot == 1                                         # the book moved: every cached answer dropped
    assert sorted(sessions.resets) == sorted(e.session_key for e in sessions.entries[:2])
    assert sorted(gw.evicted) == sorted(sessions.resets)           # their cached agents too
    d.sync()
    assert len(sessions.resets) == 2                               # ended once, not every minute


def test_type_change_survives_a_restart(tmp_path):
    hub = FakeHub()
    d = Door(hub, seen_path=tmp_path / "seen.json", owners={OWNER}, clock=Clock())
    gw, sessions = FakeGateway(), FakeSessions(
        [Entry("k-pat", Source(Platform.BLUEBUBBLES, f"iMessage;-;{PAT}", "dm", PAT))])
    dispatch(d, gw, sessions, dm(PAT)); d.sync()
    hub.people[PAT] = (ACQ, None, "p1"); hub.version = 2
    d2 = Door(hub, seen_path=tmp_path / "seen.json", owners={OWNER}, clock=Clock(), pairing=gw.pairing_store)
    d2.session_store = sessions
    d2.sync()
    assert sessions.resets == ["k-pat"]


def test_removed_person_is_revoked_and_their_sessions_end(world):
    d, hub, gw, sessions, _ = world
    sessions.entries = [Entry("k-kim", Source(Platform.BLUEBUBBLES, f"iMessage;-;{KIM}", "dm", KIM))]
    dispatch(d, gw, sessions, dm(KIM)); d.sync()
    del hub.people[KIM]; hub.version = 2
    d.sync()
    assert not gw.pairing_store.is_approved("bluebubbles", KIM)
    assert sessions.resets == ["k-kim"]


def test_end_sessions_of_matches_sender_on_bluebubbles_only():
    s = FakeSessions([
        Entry("a", Source(Platform.BLUEBUBBLES, "c", "dm", PAT)),
        Entry("b", Source(Platform.TELEGRAM, "c", "dm", PAT), platform=Platform.TELEGRAM),
        Entry("c", Source(Platform.BLUEBUBBLES, "c", "dm", KIM)),
        Entry("d", None),
    ])
    gw = FakeGateway()
    assert end_sessions_of([PAT], s, gateway=gw) == 1
    assert s.resets == ["a"] and gw.evicted == ["a"]
    assert end_sessions_of([], s) == 0


# ---- seen.json

def test_seen_is_kept_0600_and_reloaded(world, tmp_path):
    d, hub, gw, sessions, _ = world
    dispatch(d, gw, sessions, dm(STRANGER))
    p = tmp_path / "seen.json"
    assert stat.S_IMODE(os.stat(p).st_mode) == 0o600
    again = Door(hub, seen_path=p, owners={OWNER}, clock=Clock())
    assert again.seen == {"h-0123": STRANGER}


def test_seen_file_unreadable_starts_empty(tmp_path):
    p = tmp_path / "seen.json"
    p.write_text("{not json")
    assert Door(FakeHub(), seen_path=p, owners=set(), clock=Clock()).seen == {}


# ---- the thread

def test_sync_thread_starts_and_stops(world):
    d, hub, gw, sessions, _ = world
    ticked = threading.Event()
    real = d.sync
    d.sync = lambda: (real(), ticked.set())
    d.start(interval=3600)
    assert ticked.wait(5)                                          # the first pass runs at once
    d.stop()
    assert d._thread is None


def test_a_failing_sync_does_not_kill_the_thread(world):
    d, hub, gw, sessions, _ = world
    n = []
    done = threading.Event()

    def flaky():
        n.append(1)
        if len(n) == 1:
            raise RuntimeError("first pass fails")
        done.set()
    d.sync = flaky
    d.start(interval=3600)
    d.kick()                                                       # wake it for a second pass, no waiting out the hour
    assert done.wait(5)
    d.stop()
