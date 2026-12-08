"""C-767: the project lead, by text. Only 555 numbers; nothing here reaches Redmine, FIELDS or EUDAIMONIA."""
import asyncio
import io
import subprocess
import urllib.error

import pytest

from daemons_levels import door as door_mod
from daemons_levels import lead as l
from daemons_levels.replies import Replies
from test_door import KIM, OWNER, Spy, cworld, dispatch, dm, group  # noqa: F401

CHAT = f"any;-;{OWNER}"
ROSTER = {"roster": [{"lane": "game", "name": "BOOTROM", "field": "Worlds"}, {"lane": "art", "name": "PIXEL", "field": "Worlds"}, {"lane": "hub", "name": "ROVERBYTE", "field": "Companions"}]}
BOARD = {"board": {"projects": [{"ident": "companion", "open": 4, "working": 2, "closed": 9}], "waiting": [{"id": "T-6", "title": "the book"}, {"id": "C-7", "title": "the key"}],
                   "lanes": [{"lane": "hub", "working": [{"id": "C-1", "project": "companion", "title": "old", "updated": "1"}, {"id": "C-2", "project": "companion", "title": "new", "updated": "2"}]}]}}
NOTICES = {"standing": [{"lane": "game", "title": "asks to be trusted", "rulings": [{"send": {"do": "rule-rung", "to": "granted"}}, {"send": {"do": "rule-rung", "to": "declined"}}]},
                        {"lane": "game", "title": "asks for time off", "said": "rest", "rulings": [{"send": {"do": "rule-time-off", "id": "x", "to": "approved"}}, {"send": {"do": "rule-time-off", "id": "x", "to": "declined"}}]}]}


@pytest.fixture
def x():
    clock, ran, called = [0.0], [], []

    def call(method, url, body=None, key=True, timeout=0):
        called.append((method, url.split("127.0.0.1:")[1], body))
        if x.fail and method == "POST":
            raise x.fail
        path = url.split("/api/")[1]
        return {"roster": ROSTER, "board": BOARD, "notices": NOTICES, "ticket/T-6": {"ticket": {"question": "Which book?", "choices": ["The red one", "The blue one"]}},
                "ticket/C-7": {"ticket": {"title": "the key"}}, "turn": {"answers": [{"lane": (body or {}).get("lane") or "art", "name": "N", "text": "hello"}]}}.get(path, {})
    x = l.Lead(lambda *a: ran.append(a) or "T-99: opened, Backlog, for art  http://x", call, lambda chat: x.homes.append(chat), lambda: clock[0], lambda: "2026-12-07")
    x.t, x.ran, x.called, x.fail, x.homes = clock, ran, called, None, []
    return x


def say(x, text, **kw):
    hit = x.read(CHAT, text, **kw) or x.talk(CHAT, text, **kw)
    return x.answer(CHAT, hit[1]) if hit else None


@pytest.mark.parametrize("text, shown, ran", [
    ("Open a ticket for art: the door is blue. It was red.", "Open a ticket for Artsai (art)",
     ("new", "--project=daemons", "--title=the door is blue", "--body=It was red.", "--from=The user, 2026-12-07, by text to RoverByte", "--to=art")),
    ("ask the navigator to make a ticket: fix the app", "Open a ticket for RoverByte (hub)", ("new", "--project=companion", "--title=fix the app", "--body=", "--from=The user, 2026-12-07, by text to RoverByte", "--to=hub")),
    ("can you add a note to t-12: try\nagain | now", "Add a note to T-12:\n“try again / now”", ("note", "T-12", "--text=The user, 2026-12-07, by text to RoverByte: try again / now")),
    ("make C-12 urgent", "Set C-12 to Urgent", ("assign", "C-12", "--priority=Urgent", "--note=The user, 2026-12-07, by text to RoverByte: Urgent.")),
    ("give T-12 to Bootrom please", "Give T-12 to Bootrom (game)", ("assign", "T-12", "--to=game", "--note=The user, 2026-12-07, by text to RoverByte: for lane game.")),
    ("tell the art daemon to work on T-12 next", "take T-12 next", ("assign", "T-12", "--to=art", "--priority=Urgent", "--note=The user, 2026-12-07, by text to RoverByte: lane art to take this next.")),
])
def test_a_ticket_is_changed_only_on_yes_and_once(x, text, shown, ran):
    out = say(x, text)
    assert shown in out and out.endswith("Do it? (yes or no)") and x.ran == []
    assert say(x, "Yes!").startswith("Done") and x.ran == [ran]
    assert say(x, "yes") is None and len(x.ran) == 1


@pytest.mark.parametrize("text, call", [
    ("pause art", ("POST", "4741/api/stop", {"which": "art", "on": True})),
    ("tell Bootrom to pause", ("POST", "4741/api/stop", {"which": "game", "on": True})),
    ("resume pi zero", ("POST", "4741/api/stop", {"which": "pi-zero", "on": False})),
    ("d-mail art: lovely trees", ("POST", "4743/api/dmail", {"to": "art", "subject": "lovely trees", "body": "lovely trees"})),
    ("have art work on the new trees next", ("POST", "4743/api/dmail", {"to": "art", "subject": "Next", "body": "Please work on this next: the new trees"})),
    ("post in worlds field: well done", ("POST", "4743/api/turn", {"field": "Worlds", "text": "well done"})),
    ("post in the unified field: well done", ("POST", "4743/api/turn", {"all": True, "text": "well done"})),
    ("answer T-6: 2", ("POST", "4741/api/ticket/T-6/answer", {"text": "", "choice": "The blue one"})),
    ("answer C-7: 2", ("POST", "4741/api/ticket/C-7/answer", {"text": "2", "choice": None})),
])
def test_each_other_change_waits_for_yes_too(x, text, call):
    assert say(x, text).endswith("Do it? (yes or no)") and not [c for c in x.called if c[0] == "POST"]
    say(x, "yes")
    assert [c for c in x.called if c[0] == "POST"] == [call]


def test_no_other_words_media_or_too_late_do_nothing(x):
    for after in ("no", "hm", "open questions"):
        say(x, "pause art")
        say(x, after)
        assert say(x, "yes") is None
    say(x, "pause art")
    assert say(x, "yes", media=True) is None and say(x, "yes") is None
    say(x, "pause art")
    x.t[0] = l.TTL
    assert say(x, "yes") is None and not [c for c in x.called if c[0] == "POST"]


@pytest.mark.parametrize("text", ["pause", "pause the movie", "stop game", "what's the score", "make a picture of art", "note to self: buy milk", "talk to Packet", "talk to Bootrom", "talk to me",
                                  "tell RoverByte to make me a song", "make dinner high", "answer me: why", "answer 1", "grant me a wish", "give it to art", "speak hello there", "yes", "ask mom: hi",
                                  "who's the conductor of the orchestra", "approve 1", "approve 1 as family", "I paused art"])
def test_talk_is_left_alone(x, text):
    assert say(x, text) is None


def test_a_1to1_starts_carries_on_and_ends(x):
    assert say(x, "let me speak with Bootrom") == l.HELLO.format(who="Bootrom", lane="game") and x.homes == [CHAT]
    assert say(x, "what are you on?") == "Bootrom (game): hello" and x.called[-1] == ("POST", "4743/api/turn", {"lane": "game", "text": "what are you on?"})
    assert say(x, "", media=True).startswith("Bootrom only reads words")
    assert "Set T-1 to High" in say(x, "make T-1 high")                     # the commands still work
    assert say(x, "go home") == l.HOMEWARD and say(x, "hm") is None
    assert say(x, "1:1 with ops") == l.NO_DAEMON.format(lane="ops") and x.lane(CHAT) is None
    say(x, "1:1 with the hub lane")
    x.t[0] += l.ONE_ON_ONE
    assert say(x, "hm") is None
    say(x, "talk to the hub lane")
    x.fail = l.Wrong(l.DOWN)
    assert say(x, "hm").startswith(l.DOWN) and x.lane(CHAT) is None
    x.call = None
    x.call = lambda *a, **k: (_ for _ in ()).throw(l.Wrong(l.OFF))
    assert say(x, "speak with art") == l.OFF and x.lane(CHAT) is None


def test_who_holds_a_lane_is_learned(x):
    assert say(x, "ask pixel: hi") is None
    say(x, "let me speak with art")
    assert say(x, "go home") and say(x, "ask Pixel: hi") == "Pixel (art): hello"
    assert say(x, "what's the art lane working on?") == "Pixel (art): hello"
    assert say(x, "pause body").startswith("Pause body")                    # a lane with nobody in it is still a lane


def test_questions_and_approvals(x):
    out = say(x, "what's waiting on me?")
    assert out.startswith("1. T-6: the book\n2. C-7: the key")
    assert say(x, "question 1") == "T-6: Which book?\n1. The red one\n2. The blue one\nText 'answer T-6: your words' (or a number)"
    assert "Answer T-6:\n“The red one”" in say(x, "answer 1: the red one")
    assert say(x, "answer 9: x") == l.NO_LIST.format(n="9", ask="open questions")
    assert say(x, "grant 1").startswith("I don't have")
    assert say(x, "any approvals?") == "1. Bootrom (game) asks for time off (“rest”)\n" + l.APPROVALS     # and not the rung
    assert "Approve: Bootrom (game) asks for time off" in say(x, "grant 1")
    assert say(x, "yes") and x.called[-1][1:] == ("4741/api/company/log", {"do": "rule-time-off", "id": "x", "to": "approved"})
    say(x, "decline time off 1")
    say(x, "yes")
    assert x.called[-1][2]["to"] == "declined"


def test_quest_score_and_roles(x):
    assert say(x, "how is the companion Quest?") == "The companion Quest: 4 open, 2 in hand, 9 closed\n• C-2: new\n• C-1: old"
    assert say(x, "what's THE SCORE?") == l.SCORE
    assert say(x, "who are the conductors?") == "The Navigator you text is RoverByte (hub). " + l.NO_CONDUCTORS
    assert say(x, "post in moon: hi") == "I don't know that Field. There's Companions, Worlds, Unified"


def test_it_never_says_done_when_it_was_not(x):
    for e, said in ((l.Wrong("no ticket T-1"), "That didn't work: no ticket T-1"), (l.Unsure(), l.UNSURE), (l.Wrong(l.OFF), l.OFF)):
        x.fail = e
        say(x, "pause art")
        assert say(x, "yes") == said


def test_the_ticket_tool_gets_words_as_words(monkeypatch):
    got = []
    monkeypatch.setattr(subprocess, "run", lambda a, **k: got.append((a, k)) or subprocess.CompletedProcess(a, 0, "ok\n", ""))
    assert l.tickets("note", "T-1", "--text=--lane game; rm -rf /") == "ok"
    assert got[0][0][2:] == ["note", "T-1", "--text=--lane game; rm -rf /", "--lane=hub"] and not got[0][1].get("shell")
    monkeypatch.setattr(subprocess, "run", lambda a, **k: subprocess.CompletedProcess(a, 1, "", "trace\nno such ticket"))
    with pytest.raises(l.Wrong, match="^no such ticket$"):
        l.tickets("note")

    def slow(a, **k):
        raise subprocess.TimeoutExpired(a, 1)
    monkeypatch.setattr(subprocess, "run", slow)
    with pytest.raises(l.Unsure):
        l.tickets("note")


def test_the_web(monkeypatch, tmp_path):
    monkeypatch.setattr(l, "KEY", tmp_path / "k.json")
    with pytest.raises(l.Wrong, match="turned on"):
        l.web("GET", l.FIELDS + "/api/roster")
    (tmp_path / "k.json").write_text('{"key": "abc"}')
    seen, fail = [], []

    class O:
        def open(self, req, timeout):
            seen.append(req)
            if fail:
                raise fail[0]
            return io.BytesIO(b'{"ok": 1}')
    monkeypatch.setattr(l, "_OPENER", O())
    assert l.web("GET", l.FIELDS + "/x") == {"ok": 1} and seen[-1].headers["X-text-key"] == "abc"
    l.web("GET", l.EUDAIMONIA + "/x", key=False)
    assert "X-text-key" not in seen[-1].headers

    def http(code, body=b""):
        return urllib.error.HTTPError("u", code, "", {}, io.BytesIO(body))
    for e, method, want in ((http(401), "POST", l.Wrong), (http(409, b'{"error": "busy"}'), "POST", l.Wrong), (urllib.error.URLError(ConnectionRefusedError()), "POST", l.Wrong),
                            (TimeoutError(), "POST", l.Unsure), (urllib.error.URLError(TimeoutError()), "POST", l.Unsure), (TimeoutError(), "GET", l.Wrong)):
        fail[:] = [e]
        with pytest.raises(want, match="busy" if getattr(e, "code", 0) == 409 else None):
            l.web(method, l.FIELDS + "/x", {})


def test_only_in_an_owners_own_dm(cworld, x):  # noqa: F811
    d, hub, gw, sessions, _ = cworld
    d.replies = spy = Spy()
    spy.lead = x
    assert dispatch(d, gw, sessions, dm(OWNER, "pause art")) == door_mod.COMMANDED
    for e in (dm(KIM, "pause art"), group(OWNER, "pause art", participants=[OWNER, KIM])):
        dispatch(d, gw, sessions, e)
    assert [a[2] for a in spy.asked] == ["lead"]
    x._with[f"iMessage;-;{OWNER}"] = (0.0, "game")
    assert dispatch(d, gw, sessions, dm(OWNER, "sing your song")) == door_mod.COMMANDED
    assert dispatch(d, gw, sessions, dm(OWNER, "help")) == door_mod.COMMANDED
    assert spy.asked[-2][2:4] == ("lead", {"do": "say", "who": "game", "words": "sing your song", "media": False}) and spy.asked[-1][2] == "help"
    dispatch(d, gw, sessions, dm(OWNER, "/new"))
    assert x.lane(f"iMessage;-;{OWNER}") is None


def test_the_answer_is_sent_and_a_second_text_is_told_to_wait(x, tmp_path):
    sent = []

    class A:
        async def send(self, chat, words):
            sent.append(words)
    r = Replies(None, None, tmp_path)
    r.lead = x
    asyncio.run(r.answer(A(), CHAT, OWNER, "lead", {"do": "score"}, door_mod.OWNER_LEVEL))
    r._busy.add(CHAT)
    asyncio.run(r.answer(A(), CHAT, OWNER, "lead", {"do": "score"}, door_mod.OWNER_LEVEL))
    assert sent == [l.SCORE, l.MOMENT]
    r.close()
