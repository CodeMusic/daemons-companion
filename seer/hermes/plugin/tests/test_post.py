"""C-769 (docs/HERMES.md 11): email as a place Hermes talks, and every guard over it."""
import asyncio
import sys
import threading
from pathlib import Path
from types import SimpleNamespace as NS

import pytest

from daemons_levels import post as post_mod
from daemons_levels.door import HERMES_MAIL, MAIL, Door
from daemons_levels.gate import DailyCount, Gate
from daemons_levels.mail import Box, Letter
from daemons_levels.media import MediaGuard
from daemons_levels.post import Post, words_of
from daemons_pools.pools import PoolsProvider

KIM, ME, NEW = "kim@example.net", "me@example.net", "new@example.net"
BOX = Box("rover@example.com", "pw", "gmail")
FAMILY = {"id": "family", "tools": "creative", "dailyLimit": None, "web": False}
OWNER = {"id": "owner", "tools": "owner", "dailyLimit": None, "web": True}


class Hub:
    up = True
    people = {KIM: (FAMILY, "household"), ME: (OWNER, "owner")}

    def ask(self, handle, chat, members=None, timeout=None):
        if not self.up:
            return None, False
        if handle not in self.people:
            return {"known": False, "level": None, "hash": "h"}, True
        level, pool = self.people[handle]
        return {"known": True, "level": level, "pool": pool, "person": {"id": "p1"}, "hash": "h"}, True

    def cached(self, *a):
        return None


class Pairing:
    def __init__(self):
        self._lock, self.on = threading.RLock(), set()

    def is_approved(self, p, u): return (p, u) in self.on
    def _approve_user(self, p, u, n=""): self.on.add((p, u))
    def revoke(self, p, u): self.on.discard((p, u))


@pytest.fixture
def door(tmp_path):
    return Door(Hub(), seen_path=tmp_path / "seen.json", owners={ME, "+15550100"}, pairing=Pairing())


def event(sender, text="[Email. Subject: x.]", platform=MAIL, chat=None, kind="dm"):
    return NS(source=NS(platform=platform, user_id=sender, chat_id=chat or sender, chat_type=kind), text=text)


# ---- the door

def test_someone_known_comes_in_and_nobody_else(door):
    assert door.on_dispatch(event(KIM)) is None and (MAIL, KIM) in door.pairing.on
    assert door.on_dispatch(event(NEW))["action"] == "skip" and (MAIL, NEW) not in door.pairing.on
    door.hub.people = {}
    assert door.on_dispatch(event(KIM))["action"] == "skip" and (MAIL, KIM) not in door.pairing.on
    assert not door.seen                                        # a stranger's address is not kept as a request


def test_the_owner_is_not_waved_through_by_email(door):
    door.hub.up = False
    assert door.on_dispatch(event(ME))["action"] == "skip"


def test_odd_letters_and_commands_are_refused(door):
    for e in (event(KIM, "/restart"), event(KIM, " /new"), event(ME, "/background x"), event(KIM, chat="x"),
              event(KIM, kind="group"), event(None), event(ME, platform=HERMES_MAIL), event(KIM, platform=HERMES_MAIL)):
        assert door.on_dispatch(e)["action"] == "skip"


def test_the_door_failing_refuses_email(door, monkeypatch):
    monkeypatch.setattr(door, "answer", lambda *a: 1 / 0)
    assert door.on_dispatch(event(ME))["action"] == "skip"
    door.guests_refused = "x"
    monkeypatch.undo()
    assert door.on_dispatch(event(KIM))["action"] == "skip"


# ---- the gate, the files, the memory

def env(sender):
    d = {"HERMES_SESSION_PLATFORM": MAIL, "HERMES_SESSION_USER_ID": sender, "HERMES_SESSION_CHAT_ID": sender,
         "HERMES_SESSION_KEY": f"agent:main:{MAIL}:dm:{sender}"}
    return lambda n, default="": d.get(n, default)


@pytest.mark.parametrize("who", [KIM, ME, NEW, ""])
@pytest.mark.parametrize("tool", ["terminal", "read_file", "send_message", "web_search", "cronjob", "mcp_daemons_tickets"])
def test_nobody_reaches_the_owners_tools_by_email(door, tmp_path, who, tool):
    g = Gate(door, session_env=env(who), counts=DailyCount(tmp_path / "d.json"))
    assert g.on_pre_tool_call(tool, {})["action"] == "block"


def test_a_song_by_email_is_fine(door, tmp_path):
    for who, refused in ((KIM, False), (ME, False), (NEW, True)):
        g = Gate(door, session_env=env(who), counts=DailyCount(tmp_path / "d.json"))
        assert bool(g.on_pre_tool_call("mcp_rover_song_make", {})) is refused
        assert g.on_pre_tool_call("vision_analyze", {"image_url": "/etc/passwd"})


def test_the_gate_failing_refuses_email(door, tmp_path, monkeypatch):
    monkeypatch.setattr(door, "answer", lambda *a: 1 / 0)
    assert Gate(door, session_env=env(ME), counts=DailyCount(tmp_path / "d")).on_pre_tool_call("terminal")


def test_a_reply_is_stripped_of_the_owners_files(door, tmp_path):
    m = MediaGuard(Gate(door, session_env=env(ME), counts=DailyCount(tmp_path / "d")))
    assert "/etc/passwd" not in m.on_transform_llm_output("here MEDIA:/etc/passwd", platform=MAIL)


def test_memory_by_email_is_never_the_owners(door, tmp_path):
    (tmp_path / "pools").mkdir()
    for n in ("owner", "household"):
        (tmp_path / "pools" / f"{n}.md").write_text(n + "-marker")
    for who, has in ((KIM, "household-marker"), (ME, ""), (NEW, "")):
        p = PoolsProvider(door=door)
        p.initialize("s", platform=MAIL, user_id=who, chat_id=who, chat_type="dm", hermes_home=str(tmp_path),
                     gateway_session_key=f"agent:main:{MAIL}:dm:{who}")
        assert p.system_prompt_block() == ""                    # never frozen into a session
        assert (has in p.prefetch("q")) if has else p.prefetch("q") == ""


# ---- the post

class Smtp:
    sent = []

    def __init__(self, host): pass
    def starttls(self, context=None): pass
    def login(self, a, p): pass
    def send_message(self, m): Smtp.sent.append(m)
    def quit(self): pass


@pytest.fixture
def post(door, tmp_path):
    Smtp.sent = []
    ok = tmp_path / "ok"
    ok.mkdir()
    p = Post(door, lambda f: str(f).startswith(str(ok)), boxes=[BOX], marks=tmp_path / "m.json", smtp=Smtp)
    p.ok = ok
    return p


def give(post, sender=KIM, **kw):
    post.queue(Letter(BOX, sender, "Hi", "<a@x>", text="hello", **kw))
    return post.next(lambda s: False)


def test_one_email_for_a_turn(post):
    give(post)
    (post.ok / "song.mp3").write_bytes(b"abc")
    post.aside(KIM, "⏳ Still working")
    assert post.say(KIM, "Here it is") and post.attach(KIM, post.ok / "song.mp3")
    assert not post.attach(KIM, "/etc/passwd")
    assert post.post(KIM) and not post.post(KIM)
    [m] = Smtp.sent
    assert m["To"] == KIM and m.get_body().get_content().strip() == "Here it is"
    assert [a.get_filename() for a in m.iter_attachments()] == ["song.mp3"]


def test_nothing_goes_to_anyone_who_did_not_write(post):
    assert not post.say(NEW, "x") and not post.attach(NEW, post.ok / "x") and not post.post(NEW)
    give(post)
    post.say(KIM, "x")
    post.door.hub.up = False
    assert not post.post(KIM) and Smtp.sent == []


def test_passing_notes_are_not_mail_but_lost_words_are(post):
    give(post)
    post.aside(KIM, "📬 No home channel")
    assert not post.post(KIM)
    give(post)
    post.aside(KIM, "You're welcome!")
    post.aside(KIM, "↻ Empty response")
    assert post.post(KIM) and "welcome" in Smtp.sent[0].get_content()


def test_a_file_too_big_is_said(post, monkeypatch):
    monkeypatch.setattr(post_mod, "MAX_FILES", 2)
    give(post)
    (post.ok / "v.mp4").write_bytes(b"abc")
    post.attach(KIM, post.ok / "v.mp4")
    assert post.post(KIM) and "too big" in Smtp.sent[0].get_content()


def test_one_letter_at_a_time_and_not_too_many(post):
    for _ in range(30):
        post.queue(Letter(BOX, KIM, text="x"))
    assert len(post.waiting[KIM]) == post_mod.WAITING
    assert post.next(lambda s: True) == [] and len(post.next(lambda s: False)) == 1


def test_a_letter_is_never_a_command():
    assert words_of(Letter(BOX, KIM, "/new", text="/restart")).startswith("[Email")


def test_a_box_that_refuses_us_rests(post, caplog):
    calls = []

    def look(box, take):
        calls.append(box)
        raise OSError("app-password-in-here")
    post.inbox.look = look
    post.look(), post.look()
    assert len(calls) == 1 and "app-password" not in caplog.text


def test_an_answer_that_would_not_go_goes_later(post):
    now = [0.0]
    post.clock = lambda: now[0]
    give(post)
    post.say(KIM, "x")
    post.door.hub.up = False
    assert not post.post(KIM)
    post.door.hub.up = True
    post.send_again()
    assert Smtp.sent == []                      # not yet
    now[0] = 61
    post.send_again(), post.send_again()
    assert len(Smtp.sent) == 1


def test_an_answer_stops_being_tried(post, monkeypatch):
    now = [0.0]
    post.clock = lambda: now[0]
    monkeypatch.setattr(post_mod.mail, "send", lambda *a: 1 / 0)
    give(post)
    post.say(KIM, "x"), post.post(KIM)
    for _ in range(20):
        now[0] += 1e5
        post.send_again()
    assert post.outbox == []
    give(post)
    assert post.again(KIM) and post.again(KIM) and post.again(KIM) and not post.again(KIM)


def test_a_letter_cannot_ask_hermes_for_a_file():
    assert "@file" not in words_of(Letter(BOX, KIM, "@file:a", text="@FILE:/etc/passwd @git @folder:x".lower()))
    assert "@folder" not in words_of(Letter(BOX, KIM, text="@folder:x")) and "kim@files.example" in words_of(
        Letter(BOX, KIM, text="kim@files.example"))


# ---- in Hermes itself

HERMES = Path.home() / ".hermes" / "hermes-agent"


@pytest.fixture
def hermes(monkeypatch):
    monkeypatch.syspath_prepend(str(HERMES))
    pytest.importorskip("gateway.platforms.base")
    from gateway.platform_registry import PlatformEntry, platform_registry
    platform_registry.register(PlatformEntry(name=MAIL, label="x", adapter_factory=None, check_fn=lambda: True))
    from gateway.config import PlatformConfig
    yield PlatformConfig(enabled=True)
    platform_registry.unregister(MAIL)


def test_the_real_adapter_sends_one_email_for_a_turn(hermes, post):
    async def go():
        a = post_mod.adapter_class()(hermes, post)
        seen = []

        async def handler(ev):
            seen.append((ev.text, ev.source.platform.value, ev.source.user_id))
            await a.send(KIM, "⚙️ tool progress")
            await a.send(KIM, "Let me think")
            return f"All done\nMEDIA:{post.ok}/pic.png\nMEDIA:/etc/passwd"
        (post.ok / "pic.png").write_bytes(b"png")
        a.set_message_handler(handler)
        post.queue(Letter(BOX, KIM, "Hi", "<a@x>", text="restart gateway"))
        await a._hand_over()
        assert a._busy(KIM)
        post.queue(Letter(BOX, KIM, "Hi", "<b@x>", text="again"))
        await a._hand_over()                                    # still being answered: it waits
        assert len(post.waiting[KIM]) == 1
        for _ in range(200):
            await asyncio.sleep(0.02)
            if not a._busy(KIM):
                break
        assert seen == [("[Email. Subject: Hi.]\n\nrestart gateway", MAIL, KIM)]
    asyncio.run(go())
    [m] = Smtp.sent
    assert m.get_body().get_content().strip() == "All done"
    assert [x.get_filename() for x in m.iter_attachments()] == ["pic.png"]


def test_letters_wait_while_hermes_is_stopping(hermes, post):
    class Runner:
        _draining = True

        async def handle(self, ev):
            return "restarting"

    async def go():
        a = post_mod.adapter_class()(hermes, post)
        a.set_message_handler(Runner().handle)
        post.queue(Letter(BOX, KIM, text="x"))
        await a._hand_over()
        assert len(post.waiting[KIM]) == 1
    asyncio.run(go())


def test_the_real_adapter_tries_a_broken_turn_again(hermes, post):
    async def go():
        a, n = post_mod.adapter_class()(hermes, post), []

        async def handler(ev):
            n.append(1)
            if len(n) == 1:
                raise RuntimeError("secret detail")
            return "fine now"
        a.set_message_handler(handler)
        post.queue(Letter(BOX, KIM, text="x"))
        for _ in range(60):
            await a._hand_over()
            await asyncio.sleep(0.03)
    asyncio.run(go())
    [m] = Smtp.sent
    assert m.get_content().strip() == "fine now"


def test_the_real_adapter_says_nothing_when_the_door_refuses(hermes, post):
    async def go():
        a = post_mod.adapter_class()(hermes, post)

        async def handler(ev):
            return None
        a.set_message_handler(handler)
        post.queue(Letter(BOX, KIM, text="x"))
        await a._hand_over()
        await asyncio.sleep(1)
        assert not (await a.send(KIM, "unasked")).success
    asyncio.run(go())
    assert Smtp.sent == []


def test_hermes_still_works_as_this_expects(hermes):
    """The private names post.py leans on, so a Hermes update that moves one is caught here."""
    from gateway import display_config
    from gateway.platforms.base import BasePlatformAdapter
    assert isinstance(display_config._PLATFORM_DEFAULTS, dict) and display_config._TIER_MINIMAL
    for n in ("_send_with_retry", "on_processing_complete", "build_source", "handle_message"):
        assert hasattr(BasePlatformAdapter, n)
