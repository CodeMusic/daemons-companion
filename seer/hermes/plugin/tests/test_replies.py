"""C-748 (docs/HERMES.md 7), Task 6: commands answered without the model -- the voice, the sprite, the song, the list,
the change of form and new-daemon texts stopped, every file written under the media roots and named by its sha1.
A fake adapter records what is sent; a fake hub answers as /api/hermes/* does. Only +1 555 01xx handles."""
import asyncio
import base64
import hashlib

from daemons_levels.perspective import BACK, BECAME, DOWN, REFUSED, Forms
from daemons_levels.replies import SING_LATER, STOPPED, Replies

CHAT = "iMessage;-;+15550111"
PAT = "+15550111"
OK = {"id": "family", "canSwitchDaemon": True}
NO = {"id": "friend", "canSwitchDaemon": False}
ROWS = [{"species": 3, "name": "ROVERBYTE"}, {"species": 4, "name": "ROVERCUB"}, {"species": 25, "name": "SPARK"}]
VOICE = b"\x00\x00\x00\x18ftypM4A voice"
SONG = b"RIFF....WAVEfmt song"
PNG = b"\x89PNG\r\n\x1a\nsprite"


class FakeHub:
    def __init__(self):
        self.up = True
        self.share = 1.0
        self.spoken, self.notified, self.forms = [], [], []

    def daemons(self, timeout=None):
        return ROWS if self.up else None

    def put_form(self, chat, species, timeout=None):
        if not self.up:
            return None, False
        self.forms.append((chat, species))
        return (3 if species is None else species), False

    def speak(self, species, text, timeout=None):
        self.spoken.append((species, text))
        return {"mime": "audio/mp4", "audioBase64": base64.b64encode(VOICE).decode()} if self.up else None

    def art(self, species, timeout=None):
        return PNG if self.up else None

    def song(self, species, timeout=None):
        if not self.up:
            return None
        return {"mime": "audio/wav", "audioBase64": base64.b64encode(SONG).decode(), "share": self.share, "stage": 2}

    def set_notify(self, handle, on, timeout=None):
        self.notified.append((handle, on))
        return self.up


class Result:
    success = True


class FakeAdapter:
    def __init__(self):
        self.calls = []

    async def send(self, chat_id, content, reply_to=None, metadata=None):
        self.calls.append(("text", chat_id, content))
        return Result()

    async def send_voice(self, chat_id, audio_path, caption=None, reply_to=None, **kw):
        self.calls.append(("voice", chat_id, audio_path))
        return Result()

    async def send_image_file(self, chat_id, image_path, caption=None, reply_to=None, **kw):
        self.calls.append(("image", chat_id, image_path))
        return Result()


def make(tmp_path):
    hub = FakeHub()
    forms = Forms(hub)
    return Replies(hub, forms, tmp_path / "home"), hub, forms, FakeAdapter()


def run(r, adapter, cmd, arg="", level=OK, chat=CHAT, sender=PAT):
    asyncio.run(r.answer(adapter, chat, sender, cmd, arg, level))
    return adapter.calls


def test_speak_sends_voice_from_audio_cache(tmp_path):
    r, hub, forms, a = make(tmp_path)
    forms.note_form(CHAT, 25)
    calls = run(r, a, "speak", "Hello  there!")
    assert hub.spoken == [(25, "Hello there!")]                   # the chat's form speaks
    kind, chat, path = calls[0]
    assert (kind, chat) == ("voice", CHAT) and len(calls) == 1
    want = tmp_path / "home" / "audio_cache" / f"daemons-voice-{hashlib.sha1(VOICE).hexdigest()}.m4a"
    assert path == str(want) and want.read_bytes() == VOICE


def test_speak_takes_at_most_300_characters(tmp_path):
    r, hub, _, a = make(tmp_path)
    run(r, a, "speak", "x" * 400)
    assert hub.spoken == [(3, "x" * 300)]


def test_speak_with_nothing_to_say_asks(tmp_path):
    r, hub, _, a = make(tmp_path)
    calls = run(r, a, "speak", "  ")
    assert hub.spoken == [] and calls[0][0] == "text"


def test_look_sends_png_from_image_cache(tmp_path):
    r, _, _, a = make(tmp_path)
    calls = run(r, a, "look")
    want = tmp_path / "home" / "image_cache" / f"daemons-art-{hashlib.sha1(PNG).hexdigest()}.png"
    assert calls == [("image", CHAT, str(want))] and want.read_bytes() == PNG


def test_sing_under_one_adds_line(tmp_path):
    r, hub, _, a = make(tmp_path)
    hub.share = 0.5
    calls = run(r, a, "sing")
    want = tmp_path / "home" / "audio_cache" / f"daemons-song-{hashlib.sha1(SONG).hexdigest()}.wav"
    assert calls == [("voice", CHAT, str(want)), ("text", CHAT, SING_LATER)]
    assert SING_LATER == "I'm still finding my song 🎶"


def test_sing_whole_song_has_no_line(tmp_path):
    r, _, _, a = make(tmp_path)
    assert [c[0] for c in run(r, a, "sing")] == ["voice"]


def test_which_lists_names(tmp_path):
    r, _, _, a = make(tmp_path)
    assert run(r, a, "which") == [("text", CHAT, "I can be: ROVERBYTE, ROVERCUB, SPARK")]


def test_become_and_back_use_the_level(tmp_path):
    r, hub, forms, a = make(tmp_path)
    run(r, a, "become", "spark")
    run(r, a, "back")
    assert [c[2] for c in a.calls] == [BECAME.format(name="SPARK"), BACK]
    assert hub.forms == [(CHAT, 25), (CHAT, None)] and forms.form(CHAT) == 3
    a.calls.clear()
    assert run(r, a, "become", "spark", level=NO) == [("text", CHAT, REFUSED)]
    a.calls.clear()
    assert run(r, a, "back", level=NO) == [("text", CHAT, REFUSED)]
    assert len(hub.forms) == 2


def test_stop_new_turns_the_sender_off(tmp_path):
    r, hub, _, a = make(tmp_path)
    assert run(r, a, "stopNew") == [("text", CHAT, STOPPED)]
    assert hub.notified == [(PAT, False)] and STOPPED == "OK — no more new-daemon texts"


def test_command_hub_down_owner_gets_line(tmp_path):
    r, hub, _, a = make(tmp_path)
    hub.up = False
    for cmd, arg in (("speak", "hi"), ("look", ""), ("sing", ""), ("which", ""), ("become", "spark"), ("back", ""),
                     ("stopNew", "")):
        a.calls.clear()
        assert run(r, a, cmd, arg, level={"id": "owner", "canSwitchDaemon": True}) == [("text", CHAT, DOWN)], cmd
    assert not (tmp_path / "home").exists() or not any((tmp_path / "home").rglob("daemons-*"))


def test_a_crash_answers_the_hub_down_line(tmp_path):
    r, hub, _, a = make(tmp_path)
    hub.art = lambda species, timeout=None: 1 / 0
    assert run(r, a, "look") == [("text", CHAT, DOWN)]


def test_unknown_level_gets_nothing(tmp_path):
    r, hub, _, a = make(tmp_path)
    assert run(r, a, "speak", "hi", level=None) == [] and hub.spoken == []


def test_one_answer_per_chat_at_a_time(tmp_path):
    r, hub, _, a = make(tmp_path)

    async def go():
        await asyncio.gather(r.answer(a, CHAT, PAT, "which", "", OK), r.answer(a, CHAT, PAT, "which", "", OK))
    asyncio.run(go())
    assert len(a.calls) == 1                                       # a flood from one chat queues one answer
