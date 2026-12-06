"""C-748: the command matcher. The table is hub DEFAULT_COMMANDS (server/src/damagotchi/hermesbook.ts), copied."""
import copy

from daemons_levels import commands

TABLE = [
    {"id": "speak", "match": "starts", "phrases": ["speak"], "on": True},
    {"id": "look", "match": "fuzzy", "phrases": ["show me what you look like", "what do you look like", "send a picture of yourself"], "on": True},
    {"id": "sing", "match": "fuzzy", "phrases": ["sing your song", "your song", "sing for me"], "on": True},
    {"id": "which", "match": "fuzzy", "phrases": ["which daemons", "who can i talk to", "list daemons"], "on": True},
    {"id": "become", "match": "starts", "phrases": ["become", "switch to", "channel", "let me talk to"], "on": True},
    {"id": "back", "match": "fuzzy", "phrases": ["back to roverbyte", "be yourself"], "on": True},
    {"id": "stopNew", "match": "fuzzy", "phrases": ["stop new daemons"], "on": True},
]


def test_normalise():
    assert commands.normalise("  Show   ME, what... 🐾 ") == "show me what"


def test_similar_bounds():
    assert commands.similar("a b", "b a") == 1.0
    assert commands.similar("", "x") == 0.0
    assert commands.similar("zzz", "qqq") < 0.5


def test_speak_takes_the_rest_with_its_case():
    assert commands.match("speak Hello there!", TABLE) == ("speak", "Hello there!")


def test_speak_is_a_word_not_a_prefix():
    assert commands.match("speaker Hello", TABLE) is None


def test_show_me_with_emoji():
    assert commands.match("Show me what you look like 🐾", TABLE) == ("look", "")


def test_fuzzy_look():
    assert commands.match("what do u look like", TABLE) == ("look", "")


def test_become_and_let_me_talk_to():
    assert commands.match("Become RoverCub", TABLE) == ("become", "RoverCub")
    assert commands.match("let me talk to rovercub", TABLE)[0] == "become"


def test_back_sing_which_stop():
    assert commands.match("be yourself", TABLE)[0] == "back"
    assert commands.match("please sing for me?", TABLE)[0] == "sing"
    assert commands.match("which daemons are there", TABLE)[0] == "which"
    assert commands.match("stop new daemons", TABLE)[0] == "stopNew"


def test_starts_means_at_the_start():
    assert commands.match("I speak French", TABLE) is None


def test_emoji_only_is_not_a_command():
    assert commands.match("🐾🐾!!", TABLE) is None


def test_plain_chat_is_not_a_command():
    assert commands.match("how was your day", TABLE) is None


def test_a_phrase_turned_off_never_matches():
    t = copy.deepcopy(TABLE)
    t[0]["on"] = False
    assert commands.match("speak Hello", t) is None
    t = copy.deepcopy(TABLE)
    t[2]["on"] = False
    assert commands.match("sing for me", t) is None


def test_at_name():
    assert commands.at_name("@RoverCub: hi") == ("RoverCub", "hi")
    assert commands.at_name("email@x.y") is None
    assert commands.at_name("hello @RoverCub: hi") is None


def test_a_lone_word_of_a_phrase_is_not_the_phrase():
    for word in ("back", "your", "list", "stop"):
        assert commands.match(word, TABLE) is None
