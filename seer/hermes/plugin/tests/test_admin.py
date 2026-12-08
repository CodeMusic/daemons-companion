"""C-765: the owner lists and lets in, by text, people not on the allow list. Only +1 555 01xx and @example.com handles."""
import pytest

from daemons_levels import admin as a
from daemons_levels import door as door_mod
from test_door import KIM, OWNER, PAT, CmdHub, Spy, cworld, dispatch, dm, group  # noqa: F401 (cworld: a fixture)

CHAT = f"iMessage;-;{OWNER}"


class H:
    def __init__(self):
        self.up, self.added, self.fail = True, [], False
        self.requests = [{"hash": "h1", "shown": "…0123", "first": "hi  there", "at": "2026-12-06T10"},
                         {"hash": "h2", "shown": "s…@example.com", "first": "x" * 90, "at": "2026-12-05T10"},
                         {"hash": "own", "shown": "…0100", "first": "me", "at": "2026-12-06T11"}]

    def state(self):
        return {"types": [{"id": "owner", "name": "Owner"}, *({"id": i, "name": n} for i, n in a.LEVELS)],
                "requests": list(self.requests)} if self.up else None

    def who(self, h, c):
        return {"hash": "own"}

    def add_person(self, name, t, h):
        if self.fail:
            return False
        self.added.append((name, t, h))
        self.requests = [r for r in self.requests if r["hash"] != h]
        return True


class T:
    now = 0.0

    def __call__(self):
        return self.now


@pytest.fixture
def w():
    h, t, let = H(), T(), []
    return h, t, let, a.Admin(h, lambda: {"h1": "+15550123", "h2": "sam@example.com"}, lambda: {OWNER}, let.append, t)


def say(ad, text):
    hit = ad.read(CHAT, text)
    return ad.answer(CHAT, *hit) if hit else None


@pytest.mark.parametrize("text", ["Has anyone texted who is not on the allow list?", "who’s waiting", "Any requests?",
                                  "has anyone texted who isn’t on the allowed list"])
def test_lists_them_whole_newest_first_without_the_owner(w, text):
    out = say(w[3], text).splitlines()
    assert out[1] == "1. +15550123: “hi there”" and out[2].startswith("2. sam@example.com: “xxx") and len(out) == 4


@pytest.mark.parametrize("text", ["approve the PR", "approve 1", "approve them", "approve", "friend", "approve 2 tickets",
                                  "is it not on the list of things", "approve 1 as family"])
def test_talk_is_left_alone_with_no_list_shown(w, text):
    assert w[3].read(CHAT, text) is None


def test_nobody(w):
    w[0].requests = []
    assert say(w[3], "who's waiting") == a.NONE


def test_approves_with_a_level(w):
    h, _, let, ad = w
    say(ad, "who's waiting")
    assert "added as Family" in say(ad, "Approve 1 as family")
    assert "Sam (sam@example.com): added as Friend" in say(ad, "approve 2 friend named Sam")   # the list has not moved
    assert h.added == [("+15550123", "family", "h1"), ("Sam", "friend", "h2")] and let == ["+15550123", "sam@example.com"]


def test_asks_which_level_then_takes_it(w):
    h, _, _, ad = w
    say(ad, "who's waiting")
    assert say(ad, "approve 1") == a.WHICH.format(who="+15550123", levels="Family, Friend, Acquaintance")
    assert h.added == [] and say(ad, "what's the weather") is None
    assert "Friend" in say(ad, "Friend") and h.added == [("+15550123", "friend", "h1")]
    assert say(ad, "friend") is None                                         # asked and answered: talk again


@pytest.mark.parametrize("level", ["owner", "admin"])
def test_never_an_owner(w, level):
    h, _, _, ad = w
    say(ad, "who's waiting")
    assert "don't know the level" in say(ad, f"approve 1 as {level}")
    assert say(ad, "owner") is None and h.added == []


def test_many_and_all(w):
    h, _, _, ad = w
    say(ad, "who's waiting")
    assert say(ad, "approve them as friend") == a.MANY and h.added == []
    say(ad, "approve 1 and 2 as friend")
    assert [x[2] for x in h.added] == ["h1", "h2"]


def test_approve_all(w):
    h, _, _, ad = w
    say(ad, "who's waiting")
    say(ad, "approve all as acquaintance")
    assert [x[2] for x in h.added] == ["h1", "h2"]


def test_by_number_or_email_needs_no_list(w):
    h, _, _, ad = w
    say(ad, "approve +1 (555) 0123 as family")
    say(ad, "approve sam@example.com as friend")
    assert [x[2] for x in h.added] == ["h1", "h2"]
    assert "can't find" in say(ad, "approve 9999 as friend")


def test_a_new_request_does_not_move_the_numbers(w):
    h, _, _, ad = w
    say(ad, "who's waiting")
    h.requests.insert(0, {"hash": "h9", "shown": "…0199", "first": "", "at": "2026-12-07"})
    say(ad, "approve 1 as friend")
    assert h.added[0][2] == "h1"


def test_cancel_expiry_and_failures(w):
    h, t, _, ad = w
    say(ad, "who's waiting"); say(ad, "approve 1")
    assert say(ad, "never mind") == a.CANCELLED and say(ad, "friend") is None
    say(ad, "who's waiting"); say(ad, "approve 1")
    t.now = 601
    assert say(ad, "friend") is None and say(ad, "approve 1 as friend") is None
    say(ad, "who's waiting")
    h.fail = True
    assert "couldn't" in say(ad, "approve 1 as friend")
    h.up = False
    assert say(ad, "who's waiting") == a.DOWN


def test_only_in_an_owners_own_dm(cworld):
    d, hub, gw, sessions, _ = cworld
    d.replies = spy = Spy()
    spy.admin = a.Admin(hub)
    assert dispatch(d, gw, sessions, dm(OWNER, "who's waiting")) == door_mod.COMMANDED
    assert [x[2] for x in spy.asked] == ["waiting"]
    for e in (dm(KIM, "who's waiting"), group(OWNER, "who's waiting", participants=[OWNER, KIM]), dm(PAT, "approve 5550123 as friend")):
        dispatch(d, gw, sessions, e)
    assert [x[2] for x in spy.asked] == ["waiting"]


def test_hub_add_person():
    from daemons_levels.hub import Hub
    h = Hub("http://x", "k")
    calls = []
    h._call = lambda *x, **k: calls.append(x) or {"id": "p"}
    assert h.add_person("Sam", "friend", "h2") and calls == [("POST", "/api/hermes/people", {"name": "Sam", "type": "friend", "hash": "h2"})]
    h._call = lambda *x, **k: None
    assert not h.add_person("Sam", "friend", "h2")


def test_someone_let_in_gets_a_contact_card(w):
    h, t, let, _ = w
    made, works = [], [True]
    ad = a.Admin(h, lambda: {"h1": "+15550123"}, lambda: {OWNER}, let.append, t, card=lambda *x: made.append(x) or works[0])
    say(ad, "who's waiting")
    assert "contacts" not in say(ad, "approve 1 as family named Sam") and made == [("Sam", "+15550123", "Family")]
    assert "contacts" in say(ad, "approve 2 as friend") and len(made) == 1      # its whole handle is not known here
