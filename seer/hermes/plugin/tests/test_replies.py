"""C-748 (docs/HERMES.md 7), Task 6: commands answered without the model -- the voice, the sprite, the song, the list,
the change of form and new-daemon texts stopped, every file written under the media roots and named by its sha1.
A fake adapter records what is sent; a fake hub answers as /api/hermes/* does. Only +1 555 01xx handles."""
import asyncio
import base64
import hashlib
from pathlib import Path

import pytest

from daemons_levels.perspective import BACK, BECAME, DOWN, REFUSED, Forms
from daemons_levels.door import OWNER_LEVEL
from daemons_levels.names import shown_name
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
        self.title = None
        self.names = {r["species"]: r["name"] for r in ROWS}
        self.spoken, self.notified, self.forms = [], [], []

    def daemons(self, timeout=None):
        return ROWS if self.up else None

    def card(self, species, timeout=None):
        return {"species": species, "name": self.names[species]} if species in self.names else None

    def put_form(self, chat, species, timeout=None):
        if not self.up:
            return None, False
        self.forms.append((chat, species))
        return (3 if species is None else species), False

    def speak(self, species, text, timeout=None, own=False):
        self.own = own
        self.spoken.append((species, text))
        return {"mime": "audio/mp4", "audioBase64": base64.b64encode(VOICE).decode()} if self.up else None

    def art(self, species, timeout=None):
        return PNG if self.up else None

    def song(self, species, timeout=None):
        if not self.up:
            return None
        return {"mime": "audio/wav", "audioBase64": base64.b64encode(SONG).decode(), "share": self.share, "stage": 2,
                **({"title": self.title} if self.title else {})}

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
    p = Path(path)
    assert p.parent.parent == tmp_path / "home" / "audio_cache"
    assert p.name == "Spark - speaks 1.m4a" and p.read_bytes() == VOICE


def test_speak_takes_at_most_300_characters(tmp_path):
    r, hub, _, a = make(tmp_path)
    run(r, a, "speak", "x" * 400)
    assert hub.spoken == [(3, "x" * 300)]


def test_speak_in_braces_is_the_owners_own_only_alone_with_it(tmp_path):
    r, hub, _, a = make(tmp_path)
    for lid, chat, own in (("owner", "iMessage;-;+15550100", True), ("owner", "iMessage;+;chat1", False),
                             ("family", "iMessage;-;+15550101", False)):
        calls = run(r, a, "speak", "{who are you}", chat=chat, level=dict(OWNER_LEVEL) if lid == "owner" else {"id": lid})
        assert hub.spoken[-1] == (3, "{who are you}") and hub.own is own and calls[-1][0] == "voice"


def test_speak_with_nothing_to_say_asks(tmp_path):
    r, hub, _, a = make(tmp_path)
    calls = run(r, a, "speak", "  ")
    assert hub.spoken == [] and calls[0][0] == "text"


def test_look_sends_png_from_image_cache(tmp_path):
    r, _, _, a = make(tmp_path)
    calls = run(r, a, "look")
    want = (tmp_path / "home" / "image_cache" / f"daemons-art-{hashlib.sha1(PNG).hexdigest()}"
            / "RoverByte - poses 1.png")
    assert calls == [("image", CHAT, str(want))] and want.read_bytes() == PNG


def test_sing_under_one_adds_line(tmp_path):
    r, hub, _, a = make(tmp_path)
    hub.share = 0.5
    calls = run(r, a, "sing")
    assert [c[0] for c in calls] == ["voice", "text"] and calls[1][2] == SING_LATER
    p = Path(calls[0][2])
    assert p.parent.parent == tmp_path / "home" / "audio_cache" and p.read_bytes() == SONG
    assert p.name == "RoverByte - sings 1.wav"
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


# ---- C-759: an audio file is named for the daemon and what it did

def names(calls):
    return [Path(c[2]).name for c in calls if c[0] == "voice"]


def test_each_file_counts_on_speaking_and_singing_apart(tmp_path):
    r, _, _, a = make(tmp_path)
    for cmd in ("speak", "speak", "sing", "speak", "sing"):
        run(r, a, cmd, "hi")
    assert names(a.calls) == ["RoverByte - speaks 1.m4a", "RoverByte - speaks 2.m4a", "RoverByte - sings 1.wav",
                              "RoverByte - speaks 3.m4a", "RoverByte - sings 2.wav"]


def test_each_daemon_and_each_chat_counts_its_own(tmp_path):
    r, _, forms, a = make(tmp_path)
    run(r, a, "speak", "hi")
    forms.note_form(CHAT, 25)
    run(r, a, "speak", "hi")
    run(r, a, "speak", "hi", chat="iMessage;-;+15550112")
    assert names(a.calls) == ["RoverByte - speaks 1.m4a", "Spark - speaks 1.m4a", "RoverByte - speaks 1.m4a"]


def test_the_count_survives_a_restart_and_names_no_chat(tmp_path):
    r, hub, forms, a = make(tmp_path)
    run(r, a, "speak", "hi")
    again = Replies(hub, forms, tmp_path / "home")
    run(again, a, "speak", "hi")
    assert names(a.calls)[-1] == "RoverByte - speaks 2.m4a"
    kept = tmp_path / "home" / "plugins" / "daemons_levels" / "takes.json"
    assert "555" not in kept.read_text() and kept.stat().st_mode & 0o077 == 0


def test_a_song_with_a_title_is_named_by_it(tmp_path):
    r, hub, _, a = make(tmp_path)
    hub.title = "The Long/Fall"
    run(r, a, "sing")
    assert names(a.calls) == ["RoverByte - sings The Long Fall.wav"]
    hub.title = None
    run(r, a, "sing")
    assert names(a.calls)[-1] == "RoverByte - sings 1.wav"


def test_nothing_made_is_not_counted(tmp_path):
    r, hub, _, a = make(tmp_path)
    hub.up = False
    run(r, a, "speak", "hi")
    hub.up = True
    run(r, a, "speak", "hi")
    assert names(a.calls) == ["RoverByte - speaks 1.m4a"]


def test_no_name_or_a_broken_count_still_sends(tmp_path):
    r, hub, _, a = make(tmp_path)
    hub.names = {}
    kept = tmp_path / "home" / "plugins" / "daemons_levels" / "takes.json"
    kept.parent.mkdir(parents=True)
    kept.write_text("[not json")
    run(r, a, "speak", "hi")
    assert names(a.calls) == ["Daemon - speaks 1.m4a"]


@pytest.mark.parametrize("given,shown", [("ROVERBYTE", "RoverByte"), ("ROVERCUB", "RoverCub"), ("CODEMUSAI", "CodeMusai"),
                                         ("HEAP", "Heap"), ("Quill", "Quill"), ("../../ETC", "Etc"), ("", "Daemon"),
                                         (None, "Daemon"), ("...", "Daemon"), ("x" * 90, "x" * 40)])
def test_shown_name(given, shown):
    assert shown_name(given) == shown


def test_the_named_file_passes_the_attachment_guard(tmp_path):
    from daemons_levels.media import path_inside
    r, _, _, a = make(tmp_path)
    run(r, a, "speak", "hi")
    assert path_inside(a.calls[0][2], [tmp_path / "home" / "audio_cache"])


def test_one_chat_under_either_id_counts_together(tmp_path):
    r, _, _, _ = make(tmp_path)
    assert [r.names.take(c, 25, "speaks") for c in ("any;-;+15550123", "+15550123")] == [1, 2]


def test_help_lists_the_commands_and_who_is_here(tmp_path):
    r, _, _, a = make(tmp_path)
    run(r, a, "help")
    [(_, _, text)] = a.calls
    for want in ("speak", "sing your song", "which daemons", "call RoverCub", "@RoverCub", "go home", "RoverCub, Spark"):
        assert want in text, want
    assert "\n\n" not in text                 # one bubble


def test_help_leaves_out_what_this_person_cannot_do(tmp_path):
    r, _, _, a = make(tmp_path)
    r.table = lambda: [{"id": "speak", "on": True}, {"id": "sing", "on": False}]
    run(r, a, "help", level={"id": "x", "canSwitchDaemon": False, "tools": "chat"})
    text = a.calls[0][2]
    assert "speak" in text
    for no in ("sing your song", "call", "Here now", "music videos"):
        assert no not in text, no


def test_help_answers_with_the_hub_down(tmp_path):
    r, hub, _, a = make(tmp_path)
    hub.up = False
    run(r, a, "help")
    assert "speak" in a.calls[0][2]


def test_another_daemons_line_has_its_name_first(tmp_path):
    r, hub, forms, a = make(tmp_path)
    hub.share = 0.5
    forms.note_form(CHAT, 25)
    run(r, a, "sing")
    assert a.calls[-1][2] == f"Spark: {SING_LATER}"
