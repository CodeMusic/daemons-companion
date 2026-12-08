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
import concurrent.futures
import json
import os
import stat
import threading
from dataclasses import dataclass
from enum import Enum

import pytest

from daemons_levels import door as door_mod
from daemons_levels.door import BARK, Door, end_sessions_of, owner_handles, sync_allowlist, widened_owners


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
        self.timeouts = []
        self.answers = {}            # what Hub.cached would give: the last answer for (handle, chat, members)
        self.forgot = 0
        self.hold_gate = None        # a threading.Event the hold waits on, to prove it runs off the loop
        self.hold_fails = False      # the hub answers who but a hold times out
        self.hold_timeouts = []
        self.state_timeouts = []

    @staticmethod
    def hash(raw):
        return "h-" + raw[-4:]

    def cached(self, handle, chat, members=None):
        return self.answers.get((handle, chat, tuple(members or ())))

    def ask(self, handle, chat, members=None, timeout=None):
        """As Hub.ask: (answer, fresh). Down, it serves the last answer it had -- stale, with fresh False -- as the real
        Hub does until stale_after (this fake keeps it forever: the door must not rely on it running out)."""
        k = (handle, chat, tuple(members or ()))
        self.who_calls.append(k)
        self.timeouts.append(timeout)
        if not self.up:
            return self.answers.get(k), False
        w = self._who(handle, members)
        self.answers[k] = w
        return w, True

    def who(self, handle, chat, members=None, timeout=None):
        return self.ask(handle, chat, members, timeout)[0]

    def _who(self, handle, members):
        everyone = [handle] + [m for m in (members or []) if m != handle]
        known = [self.people.get(m) or (({"id": "owner"}, "owner", None) if m == OWNER else None) for m in everyone]
        if any(k is None for k in known):
            return {"known": False, "level": None, "person": None, "pool": None, "form": 1, "hash": self.hash(handle)}
        lvl, pool, pid = known[0]
        return {"known": True, "level": lvl, "person": pid and {"id": pid, "name": "x"}, "pool": pool, "form": 1,
                "hash": self.hash(handle)}

    def state(self, timeout=None):
        self.state_timeouts.append(timeout)
        if not self.up:
            return None
        return {"version": self.version, "types": self.types, "people": [],
                "requests": [{"hash": h, "count": n} for h, n in self.requests.items()]}

    def hold(self, handle, text, timeout=None):
        self.hold_timeouts.append(timeout)
        if self.hold_fails:
            return None
        if self.hold_gate is not None:
            assert self.hold_gate.wait(5), "hold was never released"
        if not self.up:
            return None
        self.held.append((handle, text))
        h = self.hash(handle)
        if handle in self.people or handle == OWNER:                # the hub's hold: a known handle is no request
            return {"hash": h, "shown": "…" + handle[-4:], "count": 0, "known": True}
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

    def list_approved(self, platform=None):
        assert platform == "bluebubbles"
        return [{"platform": platform, "user_id": u, **info} for u, info in self.approved.items()]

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
    assert gw.adapter.sent == [(f"iMessage;-;{STRANGER}", BARK.format(who="my owner"))]
    assert not gw.pairing_store.is_approved("bluebubbles", STRANGER)
    assert d.seen == {"h-0123": STRANGER}                         # learned by the hub's hash, for the sync


def test_a_stranger_is_barked_at_once_ever(world, monkeypatch):
    d, hub, gw, sessions, _ = world
    monkeypatch.setenv("DAEMONS_OWNER_NAME", "Sam")
    for t in ("hello?", "anyone?"):
        dispatch(d, gw, sessions, dm(STRANGER, t))
    hub.requests.clear()                                           # the request ran out, or was declined
    dispatch(d, gw, sessions, dm(STRANGER, "a month later"))
    assert gw.adapter.sent == [(f"iMessage;-;{STRANGER}", BARK.format(who="Sam"))] and len(hub.held) == 3
    again = Door(hub, seen_path=d.seen_path, owners={OWNER})       # ...and a restart
    dispatch(again, gw, sessions, dm(STRANGER))
    assert len(gw.adapter.sent) == 1


def test_no_bark_at_a_short_code_nor_past_the_days_most(world):
    d, hub, gw, sessions, _ = world
    dispatch(d, gw, sessions, dm("262966", "your code is 123456"))
    assert gw.adapter.sent == []
    for i in range(door_mod.MAX_BARKS + 3):
        dispatch(d, gw, sessions, dm(f"+1555{1000 + i}"))
    assert len(gw.adapter.sent) == door_mod.MAX_BARKS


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
    hub.who = hub.ask = boom
    assert dispatch(d, gw, sessions, dm(PAT))["action"] == "skip"
    assert dispatch(d, gw, sessions, dm(OWNER)) is None


def test_owner_handles_read_like_hermes():
    # gateway/run.py _is_user_authorized: comma-split, each stripped, blanks dropped; "*" is allow-all, not a person
    assert owner_handles({"BLUEBUBBLES_ALLOWED_USERS": f" {OWNER} , a@example.com,,*"}) == {OWNER, "a@example.com"}
    assert owner_handles({}) == set()


# ---- the allow-list follows the hub

def test_sync_adds_approved_and_revokes_removed(world):
    d, hub, gw, sessions, _ = world
    pairing = FakePairing(approved=[OWNER])
    pairing.approved[KIM] = {"user_name": door_mod.MANAGED_NAME}   # the plugin's own approval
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


def test_sync_never_revokes_a_hand_approval_even_once_seen(world):
    # 2026-12-06: the owner's hand-approved handle texted, was held (so `seen`), and the next pass revoked it
    d, hub, gw, sessions, _ = world
    gw.pairing_store.approved[STRANGER] = {"user_name": "Sam"}
    dispatch(d, gw, sessions, dm(STRANGER))
    assert STRANGER in d.seen.values()
    out = d.sync()
    assert gw.pairing_store.is_approved("bluebubbles", STRANGER) and out["revoked"] == []
    hub.requests.clear()                                           # declined on the hub: still not ours to take off
    d.sync()
    assert gw.pairing_store.is_approved("bluebubbles", STRANGER)


def test_parking_never_revokes_a_hand_approval_even_once_seen(world):
    d, hub, gw, sessions, clock = world
    gw.pairing_store.approved[STRANGER] = {"user_name": ""}
    dispatch(d, gw, sessions, dm(STRANGER))
    dispatch(d, gw, sessions, dm(PAT))
    hub.up = False
    clock.t += 601
    d.sync()
    assert d.parked and gw.pairing_store.is_approved("bluebubbles", STRANGER)
    assert not gw.pairing_store.is_approved("bluebubbles", PAT)     # the plugin's own approval still comes off


@pytest.mark.parametrize("written", ["5555550100", "15555550100", "+15555550100", "(555) 555-0100", "1-555-555-0100"])
def test_owner_phone_however_written_is_matched_as_bluebubbles_sends_it(written):
    assert "+15555550100" in owner_handles({"BLUEBUBBLES_ALLOWED_USERS": written})


@pytest.mark.parametrize("written", ["555010", "+445555550100", "445555550100", "a5555550100@example.com", "x5555550100"])
def test_owner_handle_that_is_not_a_ten_digit_number_is_left_as_it_is(written):
    assert owner_handles({"BLUEBUBBLES_ALLOWED_USERS": written}) == {written}


def test_an_owner_matched_by_the_plus_one_form_passes_hermes_own_check(tmp_path):
    # Hermes compares BLUEBUBBLES_ALLOWED_USERS exactly, so the form it does not hold goes on its pairing list
    env = {"BLUEBUBBLES_ALLOWED_USERS": "5555550100"}
    hub, gw, sessions = FakeHub(), FakeGateway(), FakeSessions()
    d = Door(hub, seen_path=tmp_path / "seen.json", owners=owner_handles(env), widened=widened_owners(env), clock=Clock())
    assert dispatch(d, gw, sessions, dm("+15555550100", "hi")) is None
    assert gw.pairing_store.is_approved("bluebubbles", "+15555550100")
    d.sync()
    assert gw.pairing_store.is_approved("bluebubbles", "+15555550100") and hub.held == []


def test_an_owner_named_exactly_is_not_put_on_the_pairing_list(tmp_path):
    env = {"BLUEBUBBLES_ALLOWED_USERS": "+15555550100"}
    assert widened_owners(env) == set()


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
    pairing = FakePairing()
    pairing.approved[PAT] = {"user_name": door_mod.MANAGED_NAME}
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


# ---- review fix 1: the hook never holds the gateway's loop on the hub

def test_hub_down_breaker_skips_guests_without_calling(world):
    d, hub, gw, sessions, clock = world
    hub.up = False
    assert dispatch(d, gw, sessions, dm(PAT))["action"] == "skip"
    assert len(hub.who_calls) == 1                                 # one try opens the breaker
    clock.t += 29
    assert dispatch(d, gw, sessions, dm(KIM))["action"] == "skip"
    assert dispatch(d, gw, sessions, group(KIM, participants=[KIM, PAT]))["action"] == "skip"
    assert len(hub.who_calls) == 1                                 # within ~30 s: no call at all
    hub.up = True
    clock.t += 2
    assert dispatch(d, gw, sessions, dm(KIM)) is None              # past the window: asked again
    assert len(hub.who_calls) == 2


def test_breaker_still_answers_from_the_cache(world):
    d, hub, gw, sessions, clock = world
    dispatch(d, gw, sessions, dm(PAT))
    hub.up = False
    dispatch(d, gw, sessions, dm(STRANGER))                         # opens the breaker
    n = len(hub.who_calls)
    assert dispatch(d, gw, sessions, dm(PAT)) is None              # a young answer still lets Pat in (10-minute rule)
    assert len(hub.who_calls) == n


def test_sync_finding_the_hub_down_opens_the_breaker(world):
    d, hub, gw, sessions, clock = world
    dispatch(d, gw, sessions, dm(PAT))
    hub.up = False
    d.sync()
    n = len(hub.who_calls)
    assert dispatch(d, gw, sessions, dm(STRANGER))["action"] == "skip"
    assert len(hub.who_calls) == n
    hub.up = True
    d.sync()                                                       # the hub is back: the breaker closes at once
    assert dispatch(d, gw, sessions, dm(STRANGER))["action"] == "skip"
    assert len(hub.who_calls) > n and hub.held


def test_dispatch_calls_use_a_short_timeout(world):
    d, hub, gw, sessions, _ = world
    dispatch(d, gw, sessions, dm(PAT))
    dispatch(d, gw, sessions, group(PAT, participants=[PAT, STRANGER]))
    assert hub.timeouts and all(t == door_mod.DISPATCH_TIMEOUT for t in hub.timeouts)
    assert door_mod.DISPATCH_TIMEOUT <= 1.0


def test_hold_runs_off_the_loop_and_the_owner_never_waits(world):
    d, hub, gw, sessions, _ = world
    hub.hold_gate = threading.Event()

    async def go():
        out = d.on_dispatch(event=dm(STRANGER, "hello?"), gateway=gw, session_store=sessions)
        assert out == door_mod.HELD and hub.held == []             # answered before the hold has run
        assert d.on_dispatch(event=dm(OWNER), gateway=gw, session_store=sessions) is None
        await asyncio.sleep(0)                                     # the loop is free while the hold waits
        hub.hold_gate.set()
        for _ in range(3):
            if gw._background_tasks:
                await asyncio.gather(*list(gw._background_tasks))
    asyncio.run(go())
    assert hub.held == [(STRANGER, "hello?")]
    assert d.seen == {"h-0123": STRANGER}
    assert gw.adapter.sent == [(f"iMessage;-;{STRANGER}", BARK.format(who="my owner"))]


# ---- review fix 2: an approval this plugin made is never outlived by a lost seen.json

def test_sync_revokes_managed_approvals_missing_from_seen(world):
    d, hub, gw, sessions, _ = world
    pairing = FakePairing()
    pairing.approved = {KIM: {"user_name": door_mod.MANAGED_NAME},          # ours, seen.json lost, Kim removed
                        "+15550199": {"user_name": "Sam"},                  # approved by hand: not ours
                        OWNER: {"user_name": door_mod.MANAGED_NAME}}        # an owner handle: never touched
    del hub.people[KIM]
    out = sync_allowlist(hub, pairing, {}, owners={OWNER})
    assert not pairing.is_approved("bluebubbles", KIM) and KIM in out["revoked"]
    assert pairing.is_approved("bluebubbles", "+15550199") and pairing.is_approved("bluebubbles", OWNER)


def test_sync_readopts_a_managed_approval_the_hub_still_knows(world):
    d, hub, gw, sessions, _ = world
    pairing = FakePairing()
    pairing.approved = {PAT: {"user_name": door_mod.MANAGED_NAME}}
    seen, levels = {}, {}
    sync_allowlist(hub, pairing, seen, owners={OWNER}, levels=levels)
    assert pairing.is_approved("bluebubbles", PAT)                 # still a person: kept, and tracked again
    assert seen == {"h-0111": PAT} and "h-0111" in levels


def test_sync_revokes_a_managed_approval_it_cannot_record(world):
    d, hub, gw, sessions, _ = world
    pairing = FakePairing()
    pairing.approved = {PAT: {"user_name": door_mod.MANAGED_NAME}}
    real = hub._who
    hub._who = lambda h, m: {k: v for k, v in real(h, m).items() if k != "hash"}   # an answer with no hash
    sync_allowlist(hub, pairing, {}, owners={OWNER})
    assert not pairing.is_approved("bluebubbles", PAT)


def test_parking_also_takes_off_managed_approvals_missing_from_seen(world):
    d, hub, gw, sessions, clock = world
    d.pairing = FakePairing()
    d.pairing.approved = {PAT: {"user_name": door_mod.MANAGED_NAME}, "+15550199": {"user_name": "Sam"}}
    hub.up = False
    clock.t += 600
    d.sync()
    assert not d.pairing.is_approved("bluebubbles", PAT)
    assert d.pairing.is_approved("bluebubbles", "+15550199")


def test_known_guest_without_a_hash_is_not_approved(world):
    d, hub, gw, sessions, _ = world
    real = hub._who
    hub._who = lambda h, m: {k: v for k, v in real(h, m).items() if k != "hash"}
    assert dispatch(d, gw, sessions, dm(PAT))["action"] == "skip"   # passing would set off Hermes's pairing-code reply
    assert not gw.pairing_store.is_approved("bluebubbles", PAT) and d.seen == {}


def test_seen_unwritable_means_no_approval(world, tmp_path):
    d, hub, gw, sessions, _ = world
    d.seen_path = tmp_path / "ro" / "seen.json"
    (tmp_path / "ro").mkdir(); os.chmod(tmp_path / "ro", 0o500)
    try:
        assert dispatch(d, gw, sessions, dm(PAT))["action"] == "skip"
        assert not gw.pairing_store.is_approved("bluebubbles", PAT)
    finally:
        os.chmod(tmp_path / "ro", 0o700)


# ---- re-review fix 1: a failed call opens the breaker even when a stale answer is served

def test_a_stale_answer_still_opens_the_breaker(world):
    d, hub, gw, sessions, clock = world
    assert dispatch(d, gw, sessions, dm(PAT)) is None
    hub.up = False
    n = len(hub.who_calls)
    assert dispatch(d, gw, sessions, dm(PAT)) is None             # the stale answer still lets Pat in...
    assert len(hub.who_calls) == n + 1
    for _ in range(5):
        dispatch(d, gw, sessions, dm(PAT))
    assert len(hub.who_calls) == n + 1                             # ...but no call is made again inside the window
    clock.t += door_mod.BREAKER + 1
    dispatch(d, gw, sessions, dm(PAT))
    assert len(hub.who_calls) == n + 2


# ---- re-review fix 2: holds on their own small, bounded executor

class _NoDefaultExecutor(concurrent.futures.ThreadPoolExecutor):
    def submit(self, *a, **k):
        raise AssertionError("the default executor (Hermes's agent turns) was used")


def _flood(d, gw, sessions, events, gate):
    async def go():
        asyncio.get_running_loop().set_default_executor(_NoDefaultExecutor())
        outs = [d.on_dispatch(event=e, gateway=gw, session_store=sessions) for e in events]
        await asyncio.sleep(0)
        pending = d.holds_pending()
        gate.set()
        for _ in range(5):
            if gw._background_tasks:
                await asyncio.gather(*list(gw._background_tasks))
        return outs, pending
    return asyncio.run(go())


def test_a_flood_from_one_handle_queues_one_hold(world):
    d, hub, gw, sessions, _ = world
    hub.hold_gate = threading.Event()
    outs, pending = _flood(d, gw, sessions, [dm(STRANGER, f"hi {i}") for i in range(20)], hub.hold_gate)
    assert all(o == door_mod.HELD for o in outs)
    assert pending == 1 and hub.held == [(STRANGER, "hi 0")]


def test_pending_holds_are_capped(world):
    d, hub, gw, sessions, _ = world
    hub.hold_gate = threading.Event()
    many = [dm(f"+1555{200 + i:04d}") for i in range(40)]
    outs, pending = _flood(d, gw, sessions, many, hub.hold_gate)
    assert all(o == door_mod.HELD for o in outs)
    assert pending == door_mod.MAX_PENDING_HOLDS and len(hub.held) == door_mod.MAX_PENDING_HOLDS
    assert door_mod.HOLD_WORKERS <= 2 and d.holds_pending() == 0


def test_hold_path_uses_short_timeouts(world):
    d, hub, gw, sessions, _ = world
    dispatch(d, gw, sessions, dm(STRANGER))
    assert hub.hold_timeouts == [door_mod.DISPATCH_TIMEOUT]


def test_a_failed_hold_opens_the_breaker(world):
    d, hub, gw, sessions, _ = world
    hub.hold_fails = True
    dispatch(d, gw, sessions, dm(STRANGER))
    n = len(hub.who_calls)
    assert dispatch(d, gw, sessions, dm(OTHER))["action"] == "skip"
    assert len(hub.who_calls) == n                                 # refused unasked


# ---- review I1: slash commands (/background, /kanban, ...) run agents outside the tool gate's context, so only the
# owner's own DM may send them. Hermes's test is MessageEvent.is_command(): text.startswith("/") (base.py:920).

def test_slash_command_from_a_guest_is_skipped_silently(tmp_path):
    hub = FakeHub()
    d, sent = _door_for_commands(tmp_path, hub)
    for text in ("/background ls", "/kanban create x", "/new", "/restart", "/Users/x"):
        r = d.on_dispatch(event=dm(KIM, text), gateway=None, session_store=None)
        assert r and r["action"] == "skip", text
    assert hub.held == [] and hub.who_calls == []                  # refused before any hub call


def test_slash_command_from_the_owner_dm_passes(tmp_path):
    hub = FakeHub()
    d, _ = _door_for_commands(tmp_path, hub)
    assert d.on_dispatch(event=dm(OWNER, "/background ls"), gateway=None, session_store=None) is None


def test_guest_plain_text_is_unaffected_by_the_command_rule(tmp_path):
    hub = FakeHub()
    d, _ = _door_for_commands(tmp_path, hub)
    for text in ("hi /background", " /background ls", "make me a song"):
        assert d.on_dispatch(event=dm(KIM, text), gateway=None, session_store=None) is None, text


def test_slash_command_in_a_group_with_the_owner_is_skipped(tmp_path):
    hub = FakeHub()
    d, _ = _door_for_commands(tmp_path, hub)
    ev = group(OWNER, "/background ls", participants=[OWNER, KIM])
    r = d.on_dispatch(event=ev, gateway=None, session_store=None)
    assert r and r["action"] == "skip"
    ev = group(KIM, "/background ls", participants=[OWNER, KIM])
    r = d.on_dispatch(event=ev, gateway=None, session_store=None)
    assert r and r["action"] == "skip"


def _door_for_commands(tmp_path, hub):
    d = Door(hub, seen_path=tmp_path / "seen.json", owners={OWNER})
    return d, []


def test_a_group_answer_is_never_a_persons_baseline(world):
    """Final review I5: a group's answer (the lowest level of its members, the group's pool) recorded as a member's
    baseline made the next sync see a change, and end their sessions once, for nothing."""
    d, hub, gw, sessions, _ = world
    real = hub._who
    hub._who = lambda handle, members: (dict(real(handle, members), level=ACQ, pool=None) if members
                                        else real(handle, members))
    sessions.entries = [Entry(f"agent:main:bluebubbles:dm:iMessage;-;{PAT}",
                              Source(Platform.BLUEBUBBLES, f"iMessage;-;{PAT}", "dm", PAT))]
    assert dispatch(d, gw, sessions, group(PAT, participants=[PAT, KIM])) is None
    assert d.seen.get("h-0111") == PAT and "h-0111" not in d.levels     # learned, but no baseline from a group
    assert gw.pairing_store.is_approved("bluebubbles", PAT)
    d.sync()
    assert sessions.resets == [] and d.levels.get("h-0111")             # the sync sets the person's own baseline
    d.sync()
    assert sessions.resets == []


def test_a_known_handle_held_from_a_stale_answer_is_forgotten_not_requested(world):
    """Final review I4: someone added less than a minute ago still has an 'unknown' cached; their text is held, the
    hub answers that they are known, and the door drops the cached answer so their next text goes through."""
    d, hub, gw, sessions, _ = world
    stale = {"known": False, "level": None, "person": None, "pool": None, "form": 1, "hash": hub.hash(STRANGER)}
    hub.people[STRANGER] = (FRIEND, "person-p9", "p9")             # just added on the hub
    real_ask = hub.ask
    hub.ask = lambda handle, chat, members=None, timeout=None: (stale, True) if handle == STRANGER else \
        real_ask(handle, chat, members, timeout)
    forgot = []
    hub.forget_handle = forgot.append
    assert dispatch(d, gw, sessions, dm(STRANGER, "hi, it's me"))["action"] == "skip"
    assert forgot == [STRANGER]
    assert hub.requests == {} and gw.adapter.sent == []           # no request, no stranger's line
    hub.ask = real_ask
    assert dispatch(d, gw, sessions, dm(STRANGER, "hello again")) is None


def test_guests_refused_lets_only_the_owners_dm_in(world):
    """Final review R1: with Hermes's nudges on, the door approves no guest -- not by dispatch, not by the sync."""
    d, hub, gw, sessions, _ = world
    d.guests_refused = "memory.nudge_interval is on"
    out = dispatch(d, gw, sessions, dm(PAT))
    assert out["action"] == "skip" and not gw.pairing_store.is_approved("bluebubbles", PAT)
    assert dispatch(d, gw, sessions, group(OWNER, participants=[OWNER, KIM]))["action"] == "skip"
    assert dispatch(d, gw, sessions, dm(OWNER)) is None
    d.seen["h-0111"] = PAT
    d.sync()
    assert not gw.pairing_store.is_approved("bluebubbles", PAT)


# ---- C-748, Task 6: commands answered at the door, without the model

TABLE = [
    {"id": "speak", "match": "starts", "phrases": ["speak"], "on": True},
    {"id": "which", "match": "fuzzy", "phrases": ["which daemons", "who can i talk to", "list daemons"], "on": True},
    {"id": "become", "match": "starts", "phrases": ["become", "switch to"], "on": True},
    {"id": "back", "match": "fuzzy", "phrases": ["back to roverbyte", "be yourself"], "on": True},
]
ROWS = [{"species": 3, "name": "ROVERBYTE"}, {"species": 25, "name": "SPARK"}]


class CmdHub(FakeHub):
    """FakeHub, with the command table on state() and Task 5/6's calls."""

    def __init__(self):
        super().__init__()
        self.sets, self.state_calls, self.form_calls = [], 0, []

    def state(self, timeout=None):
        self.state_calls += 1
        st = super().state(timeout)
        return dict(st, commands=TABLE) if st is not None else None

    def _who(self, handle, members):
        """As the hub: a group's level is its lowest -- here, any member's that may not switch daemon."""
        w = super()._who(handle, members)
        if w["known"] and members:
            for m in members:
                lvl = (self.people.get(m) or (None,))[0]
                if lvl is not None and not lvl.get("canSwitchDaemon"):
                    w = dict(w, level=lvl)
        return w

    def daemons(self, timeout=None):
        self.form_calls.append("daemons")
        return ROWS if self.up else None

    def put_form(self, chat, species, timeout=None):
        self.form_calls.append(("put_form", chat, species))
        if not self.up:
            return None, False
        self.sets.append((chat, species))
        return (3 if species is None else species), False

    def card(self, species, timeout=None):
        return None


class Spy:
    """Stands in for Replies: records what the door asked it to answer."""

    def __init__(self):
        self.asked = []

    async def answer(self, adapter, chat, sender, cmd, arg, level):
        self.asked.append((chat, sender, cmd, arg, level))


@pytest.fixture
def cworld(tmp_path):
    from daemons_levels.perspective import Forms
    from daemons_levels.replies import Replies
    hub, clock = CmdHub(), Clock()
    hub.people[KIM] = (dict(FAMILY, canSwitchDaemon=True), "household", "p2")      # spec 2: on by default
    d = Door(hub, seen_path=tmp_path / "seen.json", owners={OWNER}, clock=clock)
    d.forms = Forms(hub, clock=clock, timeout=door_mod.DISPATCH_TIMEOUT)
    d.replies = Replies(hub, d.forms, tmp_path / "home")
    return d, hub, FakeGateway(), FakeSessions(), clock


def test_stranger_command_is_held(cworld):
    d, hub, gw, sessions, _ = cworld
    d.replies = spy = Spy()
    assert dispatch(d, gw, sessions, dm(STRANGER, "which daemons")) == door_mod.HELD
    assert spy.asked == [] and hub.held == [(STRANGER, "which daemons")] and len(gw.adapter.sent) == 1     # the bark
    assert dispatch(d, gw, sessions, dm(STRANGER, "@spark: hi")) == door_mod.HELD
    assert d.forms._oneoff == {}


def test_known_guest_command_is_answered_without_the_model(cworld):
    d, hub, gw, sessions, _ = cworld
    assert dispatch(d, gw, sessions, dm(PAT, "which daemons?")) == door_mod.COMMANDED
    assert gw.adapter.sent == [(f"iMessage;-;{PAT}", "I can be: ROVERBYTE, SPARK")]


def test_group_command_needs_switch(cworld):
    from daemons_levels.perspective import REFUSED
    d, hub, gw, sessions, _ = cworld
    hub.people[PAT] = (dict(FRIEND, canSwitchDaemon=False), "person-p1", "p1")
    hub.people[KIM] = (dict(FAMILY, canSwitchDaemon=True), "household", "p2")
    chat = "iMessage;+;chat0001"
    out = dispatch(d, gw, sessions, group(KIM, "become spark", chat=chat, participants=[PAT, KIM]))
    assert out == door_mod.COMMANDED
    assert gw.adapter.sent == [(chat, REFUSED)] and hub.sets == []          # Kim may, but the group is at Pat's level


def test_owner_new_resets_form_and_passes(cworld):
    d, hub, gw, sessions, _ = cworld
    chat = f"iMessage;-;{OWNER}"
    d.forms.note_form(chat, 25)
    assert dispatch(d, gw, sessions, dm(OWNER, "/new")) is None            # Hermes still runs /new
    assert hub.sets == [(chat, None)] and d.forms.form(chat) == 3
    assert dispatch(d, gw, sessions, dm(OWNER, "/reset please")) is None
    assert hub.sets[-1] == (chat, None)
    assert dispatch(d, gw, sessions, dm(OWNER, "/model")) is None and len(hub.sets) == 2
    assert hub.who_calls == []


def test_owner_dm_commands_answered_at_the_owner_level_without_who(cworld):
    d, hub, gw, sessions, _ = cworld
    d.replies = spy = Spy()
    assert dispatch(d, gw, sessions, dm(OWNER, "become SPARK")) == door_mod.COMMANDED
    assert spy.asked[0][2:4] == ("become", "SPARK") and spy.asked[0][4]["canSwitchDaemon"] is True
    assert hub.who_calls == []


def test_owner_plain_text_passes_hub_up_or_down(cworld):
    d, hub, gw, sessions, _ = cworld
    assert dispatch(d, gw, sessions, dm(OWNER, "how was your day")) is None
    hub.up = False
    d._table = None
    assert dispatch(d, gw, sessions, dm(OWNER, "which daemons")) is None   # no table: no commands, still through
    assert dispatch(d, gw, sessions, dm(OWNER, "hello")) is None


def test_at_name_rewrites_text(cworld):
    d, hub, gw, sessions, _ = cworld
    assert dispatch(d, gw, sessions, dm(KIM, "@Spark: what do you think?")) == {"action": "rewrite",
                                                                               "text": "what do you think?"}
    assert d.forms._oneoff == {f"iMessage;-;{KIM}": 25} and hub.sets == []


def test_at_name_needs_switch(cworld):
    from daemons_levels.perspective import REFUSED
    d, hub, gw, sessions, _ = cworld
    hub.people[PAT] = (dict(FRIEND, canSwitchDaemon=False), "person-p1", "p1")
    out = dispatch(d, gw, sessions, dm(PAT, "@spark: hi"))
    assert out["action"] == "skip" and gw.adapter.sent == [(f"iMessage;-;{PAT}", REFUSED)]
    assert d.forms._oneoff == {}


def test_at_name_unknown_daemon_says_so_and_lets_the_text_through(cworld):
    # Review Focus 5: one line saying that daemon is not here, and the message still goes on as RoverByte
    d, hub, gw, sessions, _ = cworld
    assert dispatch(d, gw, sessions, dm(KIM, "@nobody: hi")) is None
    assert len(gw.adapter.sent) == 1 and "NOBODY isn't here yet" in gw.adapter.sent[0][1]
    assert d.forms._oneoff == {}


def test_at_someone_in_a_group_is_not_swallowed(cworld):
    d, hub, gw, sessions, _ = cworld
    hub.people[PAT] = (dict(FRIEND, canSwitchDaemon=True), "person-p1", "p1")
    ev = group(KIM, "@pat: are you coming tonight?", participants=[PAT, KIM])
    assert dispatch(d, gw, sessions, ev) is None
    assert d.forms._oneoff == {}


def test_at_name_with_the_hub_down_lets_the_text_through_without_not_here(cworld):
    d, hub, gw, sessions, _ = cworld
    assert dispatch(d, gw, sessions, dm(KIM, "hi")) is None       # known, and cached
    hub.up = False
    out = dispatch(d, gw, sessions, dm(KIM, "@spark: hi"))
    assert out is None
    assert not any("isn't here" in t for _, t in gw.adapter.sent)
    assert d.forms._oneoff == {}


@pytest.mark.parametrize("text", ["@roverbyte: /background x", "@roverbyte: /model y", "@spark:   /reset"])
def test_at_name_slash_command_from_a_guest_is_refused(cworld, text):
    # C1: the rest of `@name:` would be run by the gateway as a slash command
    d, hub, gw, sessions, _ = cworld
    out = dispatch(d, gw, sessions, dm(KIM, text))
    assert out == door_mod.COMMAND
    assert d.forms._oneoff == {} and gw.adapter.sent == []


def test_at_name_slash_command_from_the_owner_in_a_group_is_refused(cworld):
    d, hub, gw, sessions, _ = cworld
    hub.people[OWNER] = ({"id": "owner", "name": "Owner", "canSwitchDaemon": True}, "owner", None)
    ev = group(OWNER, "@roverbyte: /background x", participants=[OWNER, KIM])
    assert dispatch(d, gw, sessions, ev) == door_mod.COMMAND
    assert d.forms._oneoff == {}


def test_at_name_slash_command_in_the_owners_dm_is_unchanged(cworld):
    d, hub, gw, sessions, _ = cworld
    assert dispatch(d, gw, sessions, dm(OWNER, "@roverbyte: /model y")) == {"action": "rewrite", "text": "/model y"}


def test_plain_text_passes(cworld):
    d, hub, gw, sessions, _ = cworld
    d.replies = spy = Spy()
    assert dispatch(d, gw, sessions, dm(PAT, "how was your day")) is None
    assert dispatch(d, gw, sessions, dm(PAT, "email me at pat@example.com")) is None
    assert spy.asked == []


def test_who_form_seeds_the_chat(cworld):
    d, hub, gw, sessions, _ = cworld
    dispatch(d, gw, sessions, dm(PAT, "hi"))
    assert d.forms.form(f"iMessage;-;{PAT}") == 1                  # FakeHub's who says form 1
    d.forms.note_form(f"iMessage;-;{PAT}", 25)
    dispatch(d, gw, sessions, dm(PAT, "hi"))
    assert d.forms.form(f"iMessage;-;{PAT}") == 25                 # a cached answer never undoes a become


def test_every_text_marks_the_chat_seen(cworld):
    d, hub, gw, sessions, clock = cworld
    chat = f"iMessage;-;{KIM}"
    dispatch(d, gw, sessions, dm(KIM, "become spark"))
    assert d.forms.form(chat) == 25
    clock.t += 1801
    dispatch(d, gw, sessions, dm(KIM, "hello again"))
    assert d.forms.form(chat) == 3 and hub.sets[-1] == (chat, None)


def test_command_table_is_cached_and_fed_by_the_sync(cworld):
    d, hub, gw, sessions, clock = cworld
    d.pairing = gw.pairing_store
    d.sync()
    n = hub.state_calls
    dispatch(d, gw, sessions, dm(PAT, "which daemons"))
    dispatch(d, gw, sessions, dm(KIM, "how are you"))
    assert hub.state_calls == n                                    # the sync's table served
    clock.t += 61
    dispatch(d, gw, sessions, dm(PAT, "hi"))
    assert hub.state_calls == n + 1 and hub.state_timeouts[-1] == door_mod.DISPATCH_TIMEOUT


def test_guest_slash_command_still_refused_with_forms(cworld):
    d, hub, gw, sessions, _ = cworld
    assert dispatch(d, gw, sessions, dm(PAT, "/new")) == door_mod.COMMAND and hub.sets == []


# ---- Task 6 fix round 1: Forms's calls on the loop go through plan 1's breaker

def _quiet_in_spark(d, clock, chat):
    d.forms.note_form(chat, 25)
    d.forms.seen(chat)
    clock.t += 1801                                                # quiet long enough to return to RoverByte


def test_breaker_open_forms_make_no_hub_call(cworld):
    d, hub, gw, sessions, clock = cworld
    owner_chat = f"iMessage;-;{OWNER}"
    _quiet_in_spark(d, clock, owner_chat)
    d._table = (clock.t, TABLE)                                    # a young table: no state() either
    d._trip()
    assert dispatch(d, gw, sessions, dm(OWNER, "hello")) is None   # seen: the return is not asked for
    assert dispatch(d, gw, sessions, dm(OWNER, "/new")) is None    # /new's back: not asked for
    assert dispatch(d, gw, sessions, dm(OWNER, "@spark: hi")) is None   # @name:'s daemons: not asked; text goes on
    assert hub.form_calls == [] and hub.state_calls == 0 and gw.adapter.sent == []
    assert d.forms.form(owner_chat) == 25                          # nothing changed without the hub


def test_hub_down_two_texts_in_a_quiet_chat_ask_once(cworld):
    d, hub, gw, sessions, clock = cworld
    owner_chat = f"iMessage;-;{OWNER}"
    _quiet_in_spark(d, clock, owner_chat)
    d._table = (clock.t, TABLE)
    hub.up = False
    dispatch(d, gw, sessions, dm(OWNER, "hello"))
    dispatch(d, gw, sessions, dm(OWNER, "hello again"))
    assert hub.form_calls == [("put_form", owner_chat, None)]     # the failed return tripped the breaker


@pytest.mark.parametrize("text, call", [("hello", ("put_form", f"iMessage;-;{OWNER}", None)),
                                        ("/new", ("put_form", f"iMessage;-;{OWNER}", None)),
                                        ("@spark: hi", "daemons")])
def test_a_failed_forms_call_trips_the_breaker(cworld, text, call):
    d, hub, gw, sessions, clock = cworld
    owner_chat = f"iMessage;-;{OWNER}"
    if text == "hello":
        _quiet_in_spark(d, clock, owner_chat)                      # seen's return is the call
    else:
        d.forms.note_form(owner_chat, 25)                          # seen has nothing to return: back / daemons are
    d._table = (clock.t, TABLE)
    hub.up = False
    assert not d._hub_open()
    dispatch(d, gw, sessions, dm(OWNER, text))
    assert hub.form_calls == [call] and d._hub_open()


# ---- C-750, Task 7: the door keeps each guest's DM chat, and polls for new daemons from the sync loop
def test_door_records_a_guests_dm_chat_and_forgets_it_with_them(tmp_path):
    d = Door(None, seen_path=tmp_path / "seen.json", owners={OWNER})
    d._note_chat("h1", "iMessage;-;+15550111")
    assert json.loads((tmp_path / "seen.json").read_text())["chats"] == {"h1": "iMessage;-;+15550111"}
    assert Door(None, seen_path=tmp_path / "seen.json", owners={OWNER}).chats == {"h1": "iMessage;-;+15550111"}


def test_notify_runs_only_when_due_and_the_breaker_is_shut(tmp_path):
    calls = []

    class N:
        def __init__(self):
            self.ok = True

        def due(self):
            return self.ok

        async def run(self, adapter, chats):
            calls.append((adapter, chats))
            return 0

    class GW:
        adapters = {Platform.BLUEBUBBLES: "adapter"}

    async def go():
        d = Door(None, seen_path=tmp_path / "seen.json", owners={OWNER})
        d.notifier, d.gateway, d._loop = N(), GW(), asyncio.get_running_loop()
        d.seen, d.chats = {"h1": "+15550111"}, {"h1": "c1", "gone": "c2"}
        await asyncio.to_thread(d._notify)
        d._hub_down = True
        await asyncio.to_thread(d._notify)          # breaker open: nothing
    asyncio.run(go())
    assert calls == [("adapter", {"h1": "c1"})]
