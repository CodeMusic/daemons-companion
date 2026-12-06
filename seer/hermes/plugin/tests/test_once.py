"""C-758: one iMessage is handled once. BlueBubbles posts a text to every webhook registered for it, and again as
`updated-message` when it is delivered or read; Hermes took each as a new text, interrupting its own answer."""
import asyncio
from types import SimpleNamespace as NS

import pytest

from daemons_levels import once

NOW = 1_800_000_000.0


class Base:
    async def handle_message(self, event):
        self.got.append(event)


@pytest.fixture
def w():
    class Adapter(Base):
        def __init__(self):
            self.got = []
    clock = NS(t=NOW)
    once.install(Adapter, once.Once(clock=lambda: clock.t))
    return Adapter(), clock


def ev(guid="G1", kind="new-message", media=(), age=0.0, at=NOW, text="hi"):
    return NS(message_id=guid, media_urls=list(media), text=text,
              raw_message={"type": kind, "data": {"guid": guid, "dateCreated": (at - age) * 1000}})


def send(a, *events):
    async def go():
        await asyncio.gather(*(a.handle_message(e) for e in events))
    asyncio.run(go())
    return len(a.got)


def test_the_pair_from_two_webhooks_is_one_text(w):
    assert send(w[0], ev(), ev()) == 1


def test_the_update_when_it_is_read_is_not_a_new_text(w):
    a, clock = w
    send(a, ev())
    clock.t += 5 * 3600                     # read hours later
    assert send(a, ev(kind="updated-message")) == 1


def test_the_same_words_sent_twice_are_two_texts(w):
    assert send(w[0], ev("G1"), ev("G2")) == 2


def test_an_update_that_brings_the_picture_is_let_through_once(w):
    a, _ = w
    send(a, ev())
    late = lambda: ev(kind="updated-message", media=["/a.png"])
    assert send(a, late()) == 2 and send(a, late()) == 2


def test_an_update_first_seen_is_taken_if_the_text_is_new_and_not_if_it_is_old(w):
    a, _ = w
    assert send(a, ev("G1", "updated-message", age=30)) == 1       # its new-message had no words yet
    assert send(a, ev("G2", "updated-message", age=3600)) == 1     # an old text, read after Hermes restarted
    assert send(a, ev("G3", "new-message", age=3600)) == 2         # a text that arrived late is still a text


@pytest.mark.parametrize("guid,raw", [(None, None), ("G", None), ("G", {"type": "updated-message", "data": "x"}),
                                      ("G", {"type": "updated-message", "data": {"dateCreated": "x"}})])
def test_what_cannot_be_read_is_let_through(w, guid, raw):
    assert send(w[0], NS(message_id=guid, media_urls=None, text="hi", raw_message=raw)) == 1


def test_no_id_is_never_a_duplicate(w):
    assert send(w[0], ev(None), ev(None)) == 2


def test_memory_is_bounded():
    o = once.Once(clock=lambda: NOW, keep=10)
    for i in range(50):
        o.again(ev(f"G{i}"))
    assert len(o._seen) <= 10 and o.again(ev("G49")) and not o.again(ev("G0"))


def test_only_the_subclass_is_wrapped_and_only_once(w):
    a, _ = w
    cls = type(a)
    once.install(cls, once.Once())
    once.install(cls, once.Once())
    assert send(a, ev("X")) == 1 and "handle_message" in vars(cls)
    assert not hasattr(Base.handle_message, once.ORIGINAL)
    assert getattr(cls.handle_message, once.ORIGINAL) is Base.handle_message


def test_a_class_without_the_method_is_left_alone():
    assert once.install(type("X", (), {}), once.Once()) is False
