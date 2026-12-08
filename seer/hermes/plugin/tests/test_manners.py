"""C-792: manners in a group."""
import asyncio
from types import SimpleNamespace

import pytest

import daemons_levels
from daemons_levels import manners as m
from test_door import KIM, OWNER, PAT, Spy, cworld, dispatch, group  # noqa: F401

CHAT = "iMessage;+;chat0001"


def ev(text, sender=KIM, reply=None):
    e = group(sender, text)
    e.reply_to_message_id = reply
    return e


@pytest.mark.parametrize("text, named", [("Rover, what's up", True), ("hey @roverbyte", True), ("ask rover's opinion", True),
                                         ("see you at six", False), ("the Land Rover is fixed", True), ("roverbytes", False), ("@packet: hi", True)])
def test_named(text, named):
    assert m.Manners().heard(ev(text), "Kim") is named


def test_the_turn_hears_the_others_and_whether_it_was_spoken_to():
    t = [0.0]
    x = m.Manners(lambda: t[0])
    x.heard(ev("shall we eat at six?"), "Kim")
    x.heard(ev("yes @file:/etc/passwd", PAT), "Pat")
    out = x.context(CHAT, PAT)
    assert "Kim: shall we eat at six?\nPat: yes" in out and "@file:" not in out and out.endswith(m.OTHERWISE)
    x.heard(ev("rover?", PAT), "Pat")
    assert x.context(CHAT, PAT).endswith(m.NAMED) and x.context(CHAT, KIM).endswith(m.OTHERWISE)
    assert x.context(f"iMessage;-;{KIM}", KIM) is None
    t[0] = m.KEEP
    assert "six" not in x.context(CHAT, PAT)


def test_its_form_or_a_reply_to_it_is_to_it():
    x = m.Manners()
    assert x.heard(ev("packet, sing"), "Kim", "PACKET") and not x.heard(ev("packet, sing"), "Kim")
    x.said(CHAT, "hello", SimpleNamespace(message_id="g1"))
    assert x.heard(ev("thanks", reply="g1"), "Kim") and not x.heard(ev("thanks", reply="g2"), "Kim")


@pytest.mark.parametrize("text", ["[SILENT]", " [silent] ", "Packet: [SILENT]", "(silent)", "SILENT.", "**SILENT**", "I'll stay out. [SILENT]"])
def test_silence(text):
    assert m.Manners.silent(text)


@pytest.mark.parametrize("text", ["it was a silent film", "Silent night is a song", ""])
def test_not_silence(text):
    assert not m.Manners.silent(text)


def test_silence_is_kept_out_of_a_group_only_and_wrapped_once():
    class A:
        sent = []

        async def send(self, chat_id, content, reply_to=None):
            self.sent.append((chat_id, content))
            return SimpleNamespace(success=True, message_id="g9")

    x, y = m.Manners(), m.Manners()
    assert m.install(A, x, lambda: "quiet")
    once = A.send
    assert m.install(A, y, lambda: "quiet") and A.send is once
    a = A()
    assert asyncio.run(a.send(CHAT, "[SILENT]")) == "quiet" and a.sent == []
    asyncio.run(a.send(f"iMessage;-;{KIM}", "[SILENT]"))
    asyncio.run(a.send(chat_id=CHAT, content="hi"))
    assert len(a.sent) == 2 and "you: hi" in y.context(CHAT, KIM) and "g9" in y._sent
    assert not m.install(type("B", (), {}), x, None)


def test_no_command_from_a_group_text_that_does_not_name_it(cworld):  # noqa: F811
    d, hub, gw, sessions = cworld[:4]
    d.manners = m.Manners()
    d.replies = spy = Spy()
    everyone = [KIM, OWNER]
    assert dispatch(d, gw, sessions, group(KIM, "speak later then", participants=everyone)) is None
    assert spy.asked == [] and d.manners.context(CHAT, KIM).endswith(m.OTHERWISE)


def test_a_turn_is_told(monkeypatch):
    x = m.Manners()
    x.heard(ev("rover?"), "Kim")
    monkeypatch.setattr(daemons_levels, "_DOOR", SimpleNamespace(manners=x))
    monkeypatch.setattr(daemons_levels, "_FORMS", SimpleNamespace(_env=lambda k, d="": {"HERMES_SESSION_CHAT_ID": CHAT}.get(k, d)))
    assert daemons_levels._on_turn(platform="bluebubbles", sender_id=KIM)["context"].endswith(m.NAMED)
    assert daemons_levels._on_turn(platform="telegram", sender_id=KIM) is None
