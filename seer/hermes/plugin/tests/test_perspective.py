"""C-748: PERSPECTIVE -- a chat's form, its card each turn, the 30-minute return, and `@name:` one-offs."""
from daemons_levels.perspective import BACK, BECAME, DOWN, REFUSED, Forms

CHAT = "iMessage;+;chat555 0101"
OK = {"canSwitchDaemon": True}
NO = {"canSwitchDaemon": False}
ROWS = [{"species": 3, "name": "ROVERBYTE"}, {"species": 4, "name": "ROVERCUB"}, {"species": 25, "name": "SPARK"}]
CARDS = {4: {"species": 4, "name": "ROVERCUB", "types": [], "category": "", "entry": "", "said": None},
         25: {"species": 25, "name": "SPARK", "types": ["CONTENT"], "category": "Idea", "entry": "A bright one.",
              "said": "Hello there"}}


class FakeHub:
    def __init__(self):
        self.sets = []

    def daemons(self):
        return ROWS

    def card(self, species):
        return CARDS.get(species)

    def set_form(self, chat, species):
        self.sets.append((chat, species))
        return 3 if species is None else species


class Clock:
    t = 1000.0

    def __call__(self):
        return self.t


def make(env=None):
    hub, clock = FakeHub(), Clock()
    return Forms(hub, clock=clock, session_env=env or (lambda n, d="": {"HERMES_SESSION_CHAT_ID": CHAT}.get(n, d))), hub, clock


def test_become_sets_form():
    f, hub, _ = make()
    assert f.become(CHAT, "spark", OK) == BECAME.format(name="SPARK")
    assert hub.sets == [(CHAT, 25)] and f.form(CHAT) == 25


def test_become_refused_without_switch():
    f, hub, _ = make()
    assert f.become(CHAT, "spark", NO) == REFUSED and hub.sets == []


def test_become_ambiguous_names_both():
    f, hub, _ = make()
    assert f.become(CHAT, "rover", OK) == "Did you mean ROVERBYTE or ROVERCUB?" and hub.sets == []


def test_quiet_30_min_returns():
    f, hub, clock = make()
    f.become(CHAT, "spark", OK)
    f.seen(CHAT)
    clock.t += 1801
    assert f.seen(CHAT) is True
    assert hub.sets[-1] == (CHAT, None) and hub.sets.count((CHAT, None)) == 1 and f.form(CHAT) == 3
    clock.t += 1801
    assert f.seen(CHAT) is False                                  # already RoverByte: nothing to return


def test_quiet_29_min_keeps():
    f, hub, clock = make()
    f.become(CHAT, "spark", OK)
    f.seen(CHAT)
    clock.t += 1799
    assert f.seen(CHAT) is False and (CHAT, None) not in hub.sets and f.form(CHAT) == 25


def test_at_name_one_off_is_consumed():
    f, hub, _ = make()
    f.note_form(CHAT, 3)
    assert f.one_off(CHAT, "Spark") == BECAME.format(name="SPARK")
    ctx = f.card_context(CHAT)
    assert "SPARK" in ctx and "using PERSPECTIVE: for this reply you are SPARK, completely" in ctx
    assert "A bright one." in ctx and "Hello there" in ctx
    assert f.card_context(CHAT) is None                           # consumed; the chat's form (RoverByte) again
    assert hub.sets == []


def test_one_off_leaves_the_chats_form():
    f, _, _ = make()
    f.note_form(CHAT, 25)
    f.one_off(CHAT, "rovercub")
    assert "ROVERCUB" in f.card_context(CHAT)
    assert "SPARK" in f.card_context(CHAT)                        # consumed: the chat's own form again


def test_at_name_unknown_daemon():
    f, _, _ = make()
    assert f.one_off(CHAT, "nobody") is None


def test_become_unknown():
    f, hub, _ = make()
    assert f.become(CHAT, "nobody", OK) == "NOBODY isn't here yet — text 'which daemons' to see who is"
    assert hub.sets == []


def test_back():
    f, hub, _ = make()
    f.become(CHAT, "spark", OK)
    assert f.back(CHAT, OK) == BACK and f.form(CHAT) == 3 and hub.sets[-1] == (CHAT, None)
    assert f.back(CHAT, NO) == REFUSED


def test_card_none_for_roverbyte():
    f, _, _ = make()
    assert f.card_context(CHAT) is None
    f.note_form(CHAT, 3)
    assert f.card_context(CHAT) is None


def test_pre_llm_call_adds_the_card():
    f, _, _ = make()
    f.note_form(CHAT, 25)
    out = f.on_pre_llm_call(platform="bluebubbles", session_id="s", user_message="hi", is_first_turn=False)
    assert out and "SPARK" in out["context"]


def test_pre_llm_call_ignores_other_platforms():
    f, _, _ = make()
    f.note_form(CHAT, 25)
    assert f.on_pre_llm_call(platform="telegram", user_message="hi") is None


def test_register_adds_pre_llm_call(tmp_path, monkeypatch):
    import daemons_levels
    monkeypatch.setenv("DAEMONS_HERMES_KEYFILE", str(tmp_path / "missing.json"))
    monkeypatch.setenv("HERMES_HOME", str(tmp_path / "home"))
    monkeypatch.setattr(daemons_levels, "_DOOR", None)
    monkeypatch.setattr(daemons_levels, "_FORMS", None)
    hooks = {}

    class Ctx:
        def register_hook(self, name, cb):
            hooks.setdefault(name, []).append(cb)

    daemons_levels.register(Ctx())
    assert hooks["pre_llm_call"] == [daemons_levels._on_turn, daemons_levels._FORMS.on_pre_llm_call]
    d = daemons_levels._DOOR                                      # Task 6: the door answers with the same Forms
    assert d.forms is daemons_levels._FORMS and d.replies.forms is d.forms and d.replies.hub is d.hub
    assert d.replies.home == tmp_path / "home" and d.forms.timeout == 1.0
    assert "  - pre_llm_call\n" in (__import__("pathlib").Path(daemons_levels.__file__).parent / "plugin.yaml").read_text()


def test_failed_return_retries_on_the_next_text():
    f, hub, clock = make()
    f.become(CHAT, "spark", OK)
    f.seen(CHAT)
    clock.t += 1801
    calls = []

    def flaky(c, s):
        calls.append((c, s))
        return None if len(calls) == 1 else 3
    hub.set_form = flaky
    assert f.seen(CHAT) is False and f.form(CHAT) == 25          # the hub was down: still SPARK
    clock.t += 5
    assert f.seen(CHAT) is True and f.form(CHAT) == 3            # the next text retries at once
    assert len(calls) == 2


def test_pre_llm_call_logs_a_failure(caplog):
    f, hub, _ = make()
    f.note_form(CHAT, 25)
    hub.card = lambda s: 1 / 0
    with caplog.at_level("WARNING", logger="daemons_levels"):
        assert f.on_pre_llm_call(platform="bluebubbles") is None
    assert "PERSPECTIVE" in caplog.text


# ---- Task 6: the hub-down line, kept apart from "isn't here yet"; the door's short timeout; a seed never undoes

class PutHub(FakeHub):
    """A hub with put_form, as Hub has: (form, refused)."""

    def __init__(self, answer=None, rows=ROWS):
        super().__init__()
        self.answer, self.rows, self.timeouts = answer, rows, []

    def daemons(self, timeout=None):
        self.timeouts.append(timeout)
        return self.rows

    def put_form(self, chat, species, timeout=None):
        self.sets.append((chat, species))
        self.timeouts.append(timeout)
        return self.answer if self.answer is not None else ((3 if species is None else species), False)


def test_become_hub_down_says_so():
    f = Forms(PutHub(answer=(None, False)), clock=Clock())
    assert f.become(CHAT, "spark", OK) == DOWN == "I can't do that just now 🐾"
    assert f.form(CHAT) == 3


def test_become_refused_by_the_hub_is_not_here():
    f = Forms(PutHub(answer=(None, True)), clock=Clock())
    assert f.become(CHAT, "spark", OK) == "SPARK isn't here yet — text 'which daemons' to see who is"


def test_become_with_no_daemon_list_is_hub_down():
    f = Forms(PutHub(rows=None), clock=Clock())
    assert f.become(CHAT, "spark", OK) == DOWN


def test_back_hub_down_says_so_and_keeps_the_form():
    hub = PutHub()
    f = Forms(hub, clock=Clock())
    f.become(CHAT, "spark", OK)
    hub.answer = (None, False)
    assert f.back(CHAT, OK) == DOWN and f.form(CHAT) == 25


def test_timeout_is_passed_to_every_hub_call():
    hub = PutHub()
    f = Forms(hub, clock=Clock(), timeout=1.0)
    f.become(CHAT, "spark", OK)
    f.back(CHAT, OK)
    assert hub.timeouts and all(t == 1.0 for t in hub.timeouts)


def test_seed_only_when_the_chat_has_no_form():
    f, _, _ = make()
    f.note_form(CHAT, 25, seed=True)
    assert f.form(CHAT) == 25                                     # a form the hub held across a restart
    f.become(CHAT, "rovercub", OK)
    f.note_form(CHAT, 25, seed=True)                              # a who answer older than the become
    assert f.form(CHAT) == 4
