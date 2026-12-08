"""C-792: the owner has RoverByte text a contact. Only 555 numbers and @example.com handles."""
import asyncio
import time
from types import SimpleNamespace

import pytest

from daemons_levels import door as door_mod
from daemons_levels import texting as t
from daemons_levels.contacts import Card
from daemons_levels.replies import Replies
from test_door import KIM, OWNER, Spy, cworld, dispatch, dm, group  # noqa: F401

M, OLD, S1, S2 = "+16135550101", "+16135550109", "+16135550102", "+16135550103"
CARDS = [Card("1", "Mom Ng", "Family", (OLD, M, "mom@example.com")), Card("2", "Sam Ng", "", (S1,)), Card("3", "Sam Lee", "", (S2,))]
CHAT = f"any;-;{OWNER}"


@pytest.fixture
def x():
    clock, asked = [0.0], []
    x = t.Texting(lambda: CARDS, lambda: {OLD}, lambda p: asked.append(p) or '"Hi Mom, how are you?"', lambda: clock[0])
    x.t, x.asked = clock, asked
    return x


def say(x, text):
    hit = x.read(CHAT, text)
    return x.answer(CHAT, *hit) if hit else None


@pytest.mark.parametrize("text", ["Can u text Mom, and ask her how she is doing ", "text mom how are you", "please send a message to Mom saying hi",
                                  "Hey Rover, could you send Mom a text asking how she is", "message Mom Ng that I'm late"])
def test_shown_first_and_sent_on_yes_once(x, text):
    out = say(x, text)
    assert out == [("text", t.DRAFT.format(name="Mom Ng" if "Ng" in text else "Mom", handle=M, words="Hi Mom, how are you?"))] and text.strip() in x.asked[0]
    assert say(x, "Yes!") == [("to", (M, "Mom Ng" if "Ng" in text else "Mom", "Hi Mom, how are you?"))]
    assert say(x, "yes") is None


def test_no_anything_else_or_too_late_is_not_sent(x):
    say(x, "text mom hi there")
    assert say(x, "no") == [("text", t.KEPT)] and say(x, "yes") is None
    say(x, "text mom hi there")
    assert say(x, "what's the weather") is None and say(x, "yes") is None
    say(x, "text mom hi there")
    x.t[0] = t.TTL
    assert say(x, "yes") is None


def test_exact_words_go_at_once(x):
    assert say(x, "text Mom: Dinner's at six: bring pie") == [("to", (M, "Mom", "Dinner's at six: bring pie"))] and x.asked == []


@pytest.mark.parametrize("text", ["text me later", "message received", "texting mom is hard", "Mom sent a text", "text mom's doctor hello", "yes",
                                  "send Mom Corp a text", "I should text Mom soon"])
def test_talk_is_left_alone(x, text):
    assert say(x, text) is None


def test_two_of_one_name_no_words_and_no_model(x):
    assert say(x, "text Sam hi") == [("text", "Which one? Sam Lee, Sam Ng")]
    assert say(x, "text Sam Lee: hi") == [("to", (S2, "Sam Lee", "hi"))]
    assert say(x, "text Mom") == say(x, "text Mom: ") == [("text", t.WHAT.format(name="Mom"))]
    x.writer = lambda p: "<think>hm</think> "
    assert say(x, "text Mom hi") == [("text", t.CANT.format(name="Mom"))] and say(x, "yes") is None


def test_only_in_an_owners_own_dm(cworld, x):  # noqa: F811
    d, hub, gw, sessions, _ = cworld
    d.replies = spy = Spy()
    spy.texting = x
    assert dispatch(d, gw, sessions, dm(OWNER, "text Mom: hi")) == door_mod.COMMANDED
    for e in (dm(KIM, "text Mom: hi"), group(OWNER, "rover text Mom: hi", participants=[OWNER, KIM])):
        dispatch(d, gw, sessions, e)
    assert [a[2] for a in spy.asked] == ["text"]


class Adapter:
    def __init__(self, guids, ok=True):
        self.guids, self.ok, self.sent, self.new = guids, ok, [], []

    async def _api_post(self, path, body):
        return {"data": [{"guid": g, "participants": [{"address": M}]} for g in self.guids]}

    async def send(self, chat, words):
        self.sent.append((chat, words))
        return SimpleNamespace(success=self.ok or chat == CHAT)

    async def _create_chat_for_handle(self, handle, words):
        self.new.append((handle, words))
        return SimpleNamespace(success=self.ok)


@pytest.mark.parametrize("guids, ok", [(["any;+;group1", f"any;-;{M}"], True), (["any;+;group1"], True), ([f"any;-;{M}"], False)])
def test_it_goes_to_their_own_chat_never_a_group_and_the_owner_is_told_the_truth(x, tmp_path, guids, ok, monkeypatch):
    monkeypatch.setattr(t, "GIVE_UP", 0)
    r, a = Replies(None, None, tmp_path), Adapter(guids, ok)
    r.texting = x
    asyncio.run(r.answer(a, CHAT, OWNER, "text", "text Mom: hi", door_mod.OWNER_LEVEL))
    own = f"any;-;{M}" in guids
    assert a.new == ([] if own else [(M, "hi")])
    assert a.sent == ([(f"any;-;{M}", "hi")] if own else []) + [(CHAT, (t.SENT if ok else t.UNSURE).format(name="Mom"))]
    r.close()


def test_a_failure_to_look_is_told(x, tmp_path):
    r, a = Replies(None, None, tmp_path), Adapter([])
    r.texting, a._api_post = x, None
    asyncio.run(r.answer(a, CHAT, OWNER, "text", "text Mom: hi", door_mod.OWNER_LEVEL))
    assert a.sent == [(CHAT, t.NOT_SENT.format(name="Mom"))]
    r.close()


def msg(text="hi there", chat=f"any;-;{M}", me=True, error=0, ago=0, **kw):
    return {"text": text, "isFromMe": me, "error": error, "ago": ago, "chats": [{"guid": chat}], **kw}


@pytest.mark.parametrize("found, went", [
    ([msg()], True), ([msg(text=None, attributedBody=[{"string": "hi  there"}])], True), ([msg(error=22)], False),
    ([], None), ([msg(text="hi")], None), ([msg(me=False)], None), ([msg(ago=60)], None), ([msg(chat="any;+;group1")], None), ([msg(chat=f"any;-;{S1}")], None),
    (None, None)])
def test_a_send_that_timed_out_is_looked_for_and_never_sent_again(found, went):
    a = Adapter([f"any;-;{M}"], ok=False)
    chats = a._api_post

    async def post(path, body):
        if path == "/api/v1/message/query":
            if found is None:
                raise TimeoutError
            return {"data": [dict(m, dateCreated=(time.time() - m["ago"]) * 1000) for m in found]}
        return await chats(path, body)
    a._api_post = post
    assert asyncio.run(sent(a, "hi there")) is went and len(a.sent) == 1


def test_every_bubble_of_it_must_have_gone():
    a = Adapter([f"any;-;{M}"], ok=False)

    async def post(path, body):
        return {"data": [dict(msg("one"), dateCreated=time.time() * 1000)] if "message" in path else [{"guid": f"any;-;{M}"}]}
    a._api_post = post
    assert asyncio.run(sent(a, "one\n\ntwo")) is None and asyncio.run(sent(a, "one")) is True


async def sent(a, words):
    return await (await t.send(a, M, words))()


@pytest.mark.parametrize("looks, said", [([True], ["SENT"]), ([None] * 3 + [True], ["SENT"]), ([None] * 20 + [True], ["CHECKING", "SENT"]),
                                         ([None] * 20 + [False], ["CHECKING", "NOT_SENT"]), ([None] * 99, ["CHECKING", "UNSURE"])])
def test_it_waits_well_past_30_seconds_and_follows_up_with_the_truth(looks, said):
    out, waited, left = [], [], iter(looks)

    async def look():
        return next(left)

    async def say(words):
        out.append(words)

    async def sleep(s):
        waited.append(s)
    asyncio.run(t.settle(look, say, "Mom", sleep))
    assert out == [getattr(t, k).format(name="Mom") for k in said] and sum(waited) <= t.GIVE_UP


def test_never_reached_is_known_at_once_and_the_chat_is_free_while_it_looks(x, tmp_path, monkeypatch):
    a = Adapter([f"any;-;{M}"])

    async def refused(chat, words):
        return SimpleNamespace(success=False, error="All connection attempts failed")
    a.send = refused
    assert asyncio.run(t.send(a, M, "hi")) is False
    r, a, busy = Replies(None, None, tmp_path), Adapter([f"any;-;{M}"], ok=False), []
    r.texting = x

    async def settle(look, say, name):
        busy.append(CHAT in r._busy)
    monkeypatch.setattr(t, "settle", settle)
    asyncio.run(r.answer(a, CHAT, OWNER, "text", "text Mom: hi", door_mod.OWNER_LEVEL))
    assert busy == [False]
    r.close()
