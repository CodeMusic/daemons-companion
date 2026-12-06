"""C-759, C-760: files named for the daemon, its name before its words, and the commands that are a whole text."""
import asyncio

import pytest

import daemons_levels
from daemons_levels import attach, commands
from daemons_levels.names import Names, own_words
from daemons_levels.perspective import Forms, labelled

CHAT = "iMessage;-;+15550111"
CARDS = {3: {"name": "ROVERBYTE"}, 25: {"name": "PACKET"}}


class Hub:
    def card(self, species, timeout=None):
        return CARDS.get(species)

    def daemons(self, timeout=None):
        return [{"species": s, "name": c["name"]} for s, c in CARDS.items()]


def forms():
    env = {"HERMES_SESSION_CHAT_ID": CHAT, "HERMES_SESSION_PLATFORM": "bluebubbles"}
    return Forms(Hub(), session_env=lambda n, d="": env.get(n, d))


@pytest.mark.parametrize("path,want", [
    ("/h/image_cache/img_0a1b2c3d4e5f.png", "Packet - draws 1.png"),
    ("/h/skills/pixelbyte/outputs/pixelbyte_t2i_00007_.jpg", "Packet - draws 1.jpg"),
    ("/h/skills/rover-song/outputs/the_long_fall.mp3", "Packet - sings the long fall.mp3"),
    ("/h/skills/rover-song/outputs/song.mp3", "Packet - sings 1.mp3"),
    ("/h/audio_cache/tts_20261206.mp3", "Packet - speaks 1.mp3"),
    ("/h/skills/music-video/outputs/final_video.mp4", "Packet - films 1.mp4"),
    ("/h/docs/invoice 2026.pdf", "Packet - shares invoice 2026.pdf"),
    ("/h/audio_cache/daemons-audio-ab/Packet - speaks 4.m4a", None)])
def test_every_kind_of_file_is_named(tmp_path, path, want):
    assert Names(Hub(), tmp_path).file(CHAT, 25, path) == want


def test_own_words():
    assert own_words("night_train") == "night train"
    for machine in ("img_deadbeef01", "00012", "output", "a1"):
        assert own_words(machine) == ""


class Adapter:
    def __init__(self):
        self.sent = []

    async def _resolve_chat_guid(self, chat):
        return chat


def adapter(namer, ok=True):
    class A(Adapter):
        async def _send_attachment(self, chat_id, file_path, filename=None, caption=None, is_audio_message=False):
            self.sent.append((file_path, filename, caption, is_audio_message))
    attach.install(A, attach.AttachmentGuard(owners=lambda: set(), allowed=lambda p: ok), namer)
    return A()


def test_the_chokepoint_names_the_file():
    a = adapter(lambda chat, path, given: "Packet - draws 1.png")
    asyncio.run(a._send_attachment(CHAT, "/x/a.png", caption="c"))
    assert a.sent == [("/x/a.png", "Packet - draws 1.png", "c", False)]


def test_a_namer_that_fails_still_sends_and_a_refused_file_is_not_named():
    def boom(*a):
        raise RuntimeError
    a = adapter(boom)
    asyncio.run(a._send_attachment(CHAT, "/x/a.png", filename="given.png"))
    assert a.sent == [("/x/a.png", "given.png", None, False)]
    asked = []
    a = adapter(lambda *x: asked.append(x), ok=False)
    asyncio.run(a._send_attachment(CHAT, "/x/a.png"))
    assert a.sent == [] and asked == []


# ---- the name before the words

def test_roverbyte_has_no_label_and_another_daemon_has():
    f = forms()
    assert f.label("Hello", "bluebubbles") == "Hello"
    f.note_form(CHAT, 25)
    assert f.label("Hello", "bluebubbles") == "Packet: Hello"
    assert f.label("Hello", "cli") == "Hello"
    for alone in ("MEDIA:/x/a.png", "[SILENT]", ""):
        assert f.label(alone, "bluebubbles") == alone


def test_a_name_already_there_is_not_doubled():
    assert labelled("Packet", "PACKET: hi") == "PACKET: hi"
    assert labelled("Packet", "**Packet:** hi") == "**Packet:** hi"
    assert labelled("Packet", "Packet loss is bad") == "Packet: Packet loss is bad"


def test_a_one_off_is_labelled_for_its_own_turn_only():
    f = forms()
    f.one_off(CHAT, "packet")
    f.card_context(CHAT)
    assert f.label("Hi", "bluebubbles") == "Packet: Hi" and f.speaking(CHAT) == 25
    f.card_context(CHAT)
    assert f.label("Hi", "bluebubbles") == "Hi"


def test_the_media_guards_word_stands_under_the_name(monkeypatch):
    class Media:
        out = "scrubbed"

        def on_transform_llm_output(self, **kw):
            return self.out
    f, m = forms(), Media()
    f.note_form(CHAT, 25)
    monkeypatch.setattr(daemons_levels, "_MEDIA", m)
    monkeypatch.setattr(daemons_levels, "_FORMS", f)
    assert daemons_levels._on_reply(response_text="MEDIA:/secret hi", platform="bluebubbles") == "Packet: scrubbed"
    m.out = None
    assert daemons_levels._on_reply(response_text="hi", platform="bluebubbles") == "Packet: hi"
    f.note_form(CHAT, 3)
    assert daemons_levels._on_reply(response_text="hi", platform="bluebubbles") is None


# ---- whole-text commands

@pytest.mark.parametrize("text", ["help", "Help!", "COMMANDS", "what can you do?", "hey rover, what can you do",
                                  "What can you do RoverByte?"])
def test_help(text):
    assert commands.whole(text) == "help"


@pytest.mark.parametrize("text", ["end", "Quit", "exit.", "go home", "bring back rover", "Bring Rover back please"])
def test_home(text):
    assert commands.whole(text) == "home"


@pytest.mark.parametrize("text", ["help me write a letter", "what can you do about my bike", "the end", "I'll go home",
                                  "exit strategy", ""])
def test_talk_is_not_a_command(text):
    assert commands.whole(text) is None


class Door:
    from daemons_levels.door import Door as _D
    _whole = _D._whole

    def hub_open(self):
        return False

    def trip(self):
        pass


def test_the_door_reads_them_by_form_and_by_who_is_here():
    f, d = forms(), Door()

    def hit(t):
        return d._whole(f, CHAT, t, 3)
    assert hit("help") == ("help", "")
    assert hit("end") is None                       # RoverByte's own chat: just talk
    assert hit("call Packet!") == ("become", "PACKET")
    for talk in ("call me later", "call pack", "talk to mum"):
        assert hit(talk) is None
    f.note_form(CHAT, 25)
    assert hit("end") == ("back", "") and hit("summon roverbyte") == ("back", "")


@pytest.mark.parametrize("text", ["who can I call?", "Who's here", "who\u2019s here?", "whos here", "rover who can i call"])
def test_who_is_here(text):
    assert commands.whole(text) == "which"
    assert Door()._whole(forms(), CHAT, text, 3) == ("which", "")


def test_who_in_a_sentence_is_talk():
    assert commands.whole("who can I call about my taxes") is None
