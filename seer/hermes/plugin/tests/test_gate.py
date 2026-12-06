"""C-745 (docs/HERMES.md 2, 3): the tool gate -- pre_tool_call refuses every tool a texter's level does not allow.

The shapes mirror Hermes v0.13.0 (never imported here):
  - hermes_cli/plugins.py get_pre_tool_call_block_message: invoke_hook("pre_tool_call", tool_name=, args=, task_id=,
    session_id=, tool_call_id=); the first {"action": "block", "message": <non-empty str>} wins. A hook that raises is
    logged and ignored (plugins.py invoke_hook), so the gate must never raise.
  - gateway/session_context.py get_session_env("HERMES_SESSION_PLATFORM" | _USER_ID | _CHAT_ID | _KEY): "" outside a
    gateway turn (CLI, cron); the key is gateway/session.py build_session_key ("agent:main:bluebubbles:dm:<chat>" or
    "agent:main:bluebubbles:group:<chat>:<user>").
Only +1 555 01xx handles.
"""
import json
import os
import stat
import threading

import pytest

from daemons_levels import gate as gate_mod
from daemons_levels.door import Door
from daemons_levels.gate import DAILY_DONE, NOT_OVER_TEXT, DailyCount, Gate

OWNER = "+15550100"
PAT = "+15550111"          # a Friend
KIM = "+15550112"          # Family
LEE = "+15550113"          # an Acquaintance
GROUP = "iMessage;+;chat0001"

FRIEND = {"id": "friend", "tools": "creative", "memory": "personal", "dailyLimit": None, "web": False}
FAMILY = {"id": "family", "tools": "creative", "memory": "household", "dailyLimit": None, "web": False}
ACQ = {"id": "acquaintance", "tools": "creative", "memory": "none", "dailyLimit": 2, "web": False}
OWNER_T = {"id": "owner", "tools": "owner", "memory": "own-private", "dailyLimit": None, "web": True}


class FakeHub:
    """Answers as Hub would: ask -> (answer, fresh), cached -> the last answer or None. `up` False: every call fails."""

    def __init__(self, people):
        self.people = people            # handle -> (level, person id or None)
        self.up = True
        self.calls = []
        self.answers = {}

    def _answer(self, handle, members):
        everyone = [handle] + [m for m in (members or []) if m != handle]
        if any(m not in self.people for m in everyone):
            return {"known": False, "level": None, "person": None, "hash": "h" + handle[-4:]}
        rank = {"chat": 0, "creative": 1, "owner": 2}
        low = min((self.people[m][0] for m in everyone), key=lambda t: rank[t["tools"]])
        pid = self.people[handle][1]
        return {"known": True, "level": low, "person": {"id": pid, "name": "x"} if pid else None,
                "pool": "p", "form": None, "hash": "h" + handle[-4:]}

    def ask(self, handle, chat, members=None, timeout=None):
        self.calls.append((handle, chat, tuple(members or ()), timeout))
        k = (handle, chat, tuple(members or ()))
        if not self.up:
            return self.answers.get(k), False
        w = self._answer(handle, members)
        self.answers[k] = w
        return w, True

    def cached(self, handle, chat, members=None):
        return self.answers.get((handle, chat, tuple(members or ())))


def env_of(platform="bluebubbles", user=None, chat=None, key=None):
    d = {}
    if platform:
        d["HERMES_SESSION_PLATFORM"] = platform
    if user:
        d["HERMES_SESSION_USER_ID"] = user
    if chat:
        d["HERMES_SESSION_CHAT_ID"] = chat
    if key:
        d["HERMES_SESSION_KEY"] = key
    return lambda name, default="": d.get(name, default)


def dm_env(sender):
    chat = f"iMessage;-;{sender}"
    return env_of(user=sender, chat=chat, key=f"agent:main:bluebubbles:dm:{chat}")


def group_env(sender, chat=GROUP):
    return env_of(user=sender, chat=chat, key=f"agent:main:bluebubbles:group:{chat}:{sender}")


class Clock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


@pytest.fixture
def world(tmp_path):
    hub = FakeHub({OWNER: (OWNER_T, "p-owner"), PAT: (FRIEND, "p-pat"), KIM: (FAMILY, "p-kim"), LEE: (ACQ, "p-lee")})
    clock = Clock()
    door = Door(hub, seen_path=tmp_path / "seen.json", owners={OWNER}, clock=clock)
    day = {"d": "2026-12-05"}
    counts = DailyCount(tmp_path / "state" / "daily.json", today=lambda: day["d"])

    def gate(env):
        return Gate(door, session_env=env, counts=counts)

    return hub, door, gate, day, clock, tmp_path


def blocked(r, msg=NOT_OVER_TEXT):
    return isinstance(r, dict) and r.get("action") == "block" and r.get("message") == msg


def test_gate_refuses_terminal_for_family(world):
    hub, door, gate, *_ = world
    g = gate(dm_env(KIM))
    for tool in ("terminal", "process", "write_file", "execute_code", "delegate_task", "cronjob", "send_message",
                 "session_search", "skill_manage", "memory", "browser_navigate", "web_search", "mcp_daemons_tickets"):
        assert blocked(g.on_pre_tool_call(tool_name=tool, args={}, task_id="t", session_id="")), tool
    assert g.on_pre_tool_call(tool_name="vision_analyze", args={"image_url": "https://example.com/a.jpg"}) is None
    assert g.on_pre_tool_call(tool_name="clarify", args={}) is None


def test_gate_allows_rover_song_for_friend(world):
    hub, door, gate, *_ = world
    g = gate(dm_env(PAT))
    assert g.on_pre_tool_call(tool_name="mcp_rover_song_start", args={"prompt": "a song"}, task_id="t") is None
    assert g.on_pre_tool_call(tool_name="mcp_pixelbyte_text2image_start", args={}) is None
    assert hub.calls and hub.calls[0][:2] == (PAT, f"iMessage;-;{PAT}")
    assert hub.calls[0][3] is not None and hub.calls[0][3] <= 1.0          # a short call: this is the agent's turn


def test_gate_matches_mcp_by_server_prefix(world):
    hub, door, gate, *_ = world
    g = gate(dm_env(PAT))
    for ok in ("mcp_rover_song_check", "mcp_music_video_start", "mcp_rock_opera_start", "mcp_rover_speak_rover_speak_start",
               "mcp_sheet_notes_compose", "mcp_pixelbyte_pixelbyte_check"):
        assert g.on_pre_tool_call(tool_name=ok, args={}) is None, ok
    for no in ("mcp_rover_songbook_start", "mcp_rover_song", "mcp_daemons_meetings", "mcp_browser_harness_open",
               "rover_song_start", "mcp_pixelbytes_x", ""):
        assert blocked(g.on_pre_tool_call(tool_name=no, args={})), no


def test_gate_fails_closed_when_hub_stale(world):
    hub, door, gate, _, clock, _ = world
    hub.up = False
    g = gate(dm_env(PAT))
    assert blocked(g.on_pre_tool_call(tool_name="mcp_rover_song_start", args={}))
    assert door._hub_open()                                             # the failed call opened the door's breaker
    n = len(hub.calls)
    assert blocked(g.on_pre_tool_call(tool_name="clarify", args={}))
    assert len(hub.calls) == n                                          # breaker open: no call, no cached answer
    # an answer the hub gave earlier still counts while it is young (Hub.cached enforces stale_after)
    hub.up = True
    clock.t += 31
    assert g.on_pre_tool_call(tool_name="clarify", args={}) is None
    hub.up = False
    clock.t += 31
    g.on_pre_tool_call(tool_name="terminal", args={})                    # trips again
    assert g.on_pre_tool_call(tool_name="clarify", args={}) is None     # served from the cache under the breaker
    hub.answers.clear()                                                 # Hub.cached: past stale_after it is None
    assert blocked(g.on_pre_tool_call(tool_name="clarify", args={}))


def test_gate_unknown_person_blocked(world):
    hub, door, gate, *_ = world
    g = gate(dm_env("+15550199"))
    assert blocked(g.on_pre_tool_call(tool_name="clarify", args={}))


def test_gate_owner_untouched(world):
    hub, door, gate, *_ = world
    hub.up = False
    g = gate(dm_env(OWNER))
    for tool in ("terminal", "write_file", "mcp_daemons_tickets", "mcp_rover_song_start"):
        assert g.on_pre_tool_call(tool_name=tool, args={}) is None
    assert hub.calls == []                                              # the owner's DM never asks the hub


def test_gate_owner_in_a_group_takes_the_groups_level(world):
    hub, door, gate, _, clock, _ = world
    door._cache_members(GROUP, clock(), [OWNER, KIM])
    g = gate(group_env(OWNER))
    assert blocked(g.on_pre_tool_call(tool_name="terminal", args={}))
    assert g.on_pre_tool_call(tool_name="mcp_rover_song_start", args={}) is None
    assert hub.calls[-1][:3] == (OWNER, GROUP, (OWNER, KIM))            # the door's members, as the door asked


def test_gate_group_with_unknown_members_fails_closed(world):
    hub, door, gate, _, clock, _ = world
    g = gate(group_env(KIM))
    assert blocked(g.on_pre_tool_call(tool_name="clarify", args={}))    # members never seen
    assert hub.calls == []
    door._cache_members(GROUP, clock(), None)                           # BlueBubbles could not say
    assert blocked(g.on_pre_tool_call(tool_name="clarify", args={}))
    door._cache_members(GROUP, clock(), [KIM, PAT])
    clock.t += door.members_ttl + 1                                     # too old to trust
    assert blocked(g.on_pre_tool_call(tool_name="clarify", args={}))
    door._cache_members(GROUP, clock(), [KIM, "+15550199"])             # a stranger in the group
    assert blocked(g.on_pre_tool_call(tool_name="clarify", args={}))


def test_gate_cli_session_untouched(world):
    hub, door, gate, *_ = world
    for env in (env_of(platform=""), env_of(platform="", user=PAT, chat="x")):
        g = gate(env)
        assert g.on_pre_tool_call(tool_name="terminal", args={}) is None
    assert hub.calls == []


def test_gate_other_platforms_untouched(world):
    hub, door, gate, *_ = world
    g = gate(env_of(platform="telegram", user="123", chat="123"))
    assert g.on_pre_tool_call(tool_name="terminal", args={}) is None
    assert hub.calls == []


def test_gate_missing_sender_fails_closed(world):
    hub, door, gate, *_ = world
    g = gate(env_of(user="", chat=f"iMessage;-;{PAT}", key=f"agent:main:bluebubbles:dm:iMessage;-;{PAT}"))
    assert blocked(g.on_pre_tool_call(tool_name="clarify", args={}))


def test_gate_never_raises_and_fails_closed(world):
    hub, door, gate, *_ = world

    def boom(*a, **k):
        raise RuntimeError("no")

    hub.ask = boom
    hub.cached = boom
    assert blocked(gate(dm_env(PAT)).on_pre_tool_call(tool_name="clarify", args={}))
    assert gate(dm_env(OWNER)).on_pre_tool_call(tool_name="terminal", args={}) is None

    def env_boom(name, default=""):
        raise RuntimeError("no")

    assert blocked(gate(env_boom).on_pre_tool_call(tool_name="clarify", args={}))


def test_daily_limit_counts_creative_jobs(world):
    hub, door, gate, day, _, tmp = world
    g = gate(dm_env(LEE))                                               # Acquaintance: dailyLimit 2
    assert g.on_pre_tool_call(tool_name="mcp_rover_song_start", args={}) is None
    # polling and the auto-added MCP utilities are not jobs
    for free in ("mcp_rover_song_check", "mcp_pixelbyte_pixelbyte_check", "mcp_rover_speak_rover_speak_check",
                 "mcp_music_video_reset", "mcp_sheet_notes_lookup", "mcp_rover_song_list_resources",
                 "mcp_rover_song_read_resource", "mcp_rover_song_list_prompts", "mcp_rover_song_get_prompt",
                 "clarify", "text_to_speech", "vision_analyze"):
        args = {"image_url": "https://example.com/a.jpg"} if free == "vision_analyze" else {}     # C-754: a creative
        assert g.on_pre_tool_call(tool_name=free, args=args) is None, free             # tool's url-named arg is held
    assert g.on_pre_tool_call(tool_name="mcp_pixelbyte_text2image_start", args={}) is None
    assert blocked(g.on_pre_tool_call(tool_name="mcp_rover_song_start", args={}), DAILY_DONE)
    assert blocked(g.on_pre_tool_call(tool_name="mcp_sheet_notes_compose", args={}), DAILY_DONE)
    assert g.on_pre_tool_call(tool_name="mcp_rover_song_check", args={}) is None     # still may collect what's made
    assert blocked(g.on_pre_tool_call(tool_name="terminal", args={}))                # the level comes first
    # kept in the plugin's state file, 0600, keyed by the hub's person id
    p = tmp / "state" / "daily.json"
    assert stat.S_IMODE(os.stat(p).st_mode) == 0o600
    d = json.loads(p.read_text())
    assert d["day"] == "2026-12-05" and d["counts"] == {"p-lee": 2}
    # a restart reads the count back
    again = Gate(door, session_env=dm_env(LEE), counts=DailyCount(p, today=lambda: day["d"]))
    assert blocked(again.on_pre_tool_call(tool_name="mcp_rover_song_start", args={}), DAILY_DONE)
    # tomorrow is a new day
    day["d"] = "2026-12-06"
    assert g.on_pre_tool_call(tool_name="mcp_rover_song_start", args={}) is None
    assert json.loads(p.read_text()) == {"day": "2026-12-06", "counts": {"p-lee": 1}}


def test_daily_limit_none_is_unlimited_and_zero_is_none(world):
    hub, door, gate, *_ = world
    g = gate(dm_env(PAT))                                               # Friend: dailyLimit null
    for _ in range(30):
        assert g.on_pre_tool_call(tool_name="mcp_rover_song_start", args={}) is None
    hub.people[KIM] = (dict(FAMILY, dailyLimit=0), "p-kim")
    assert blocked(gate(dm_env(KIM)).on_pre_tool_call(tool_name="mcp_rover_song_start", args={}), DAILY_DONE)
    hub.people[LEE] = (dict(ACQ, dailyLimit="lots"), "p-lee")           # malformed: fail closed
    assert blocked(gate(dm_env(LEE)).on_pre_tool_call(tool_name="mcp_rover_song_start", args={}), DAILY_DONE)


def test_daily_limit_per_person_falls_back_to_hash(world):
    hub, door, gate, _, _, tmp = world
    hub.people[LEE] = (ACQ, None)                                       # no person id: keyed by the hash
    hub.people[PAT] = (dict(FRIEND, dailyLimit=1), "p-pat")
    g = gate(dm_env(LEE))
    assert g.on_pre_tool_call(tool_name="mcp_rover_song_start", args={}) is None
    assert gate(dm_env(PAT)).on_pre_tool_call(tool_name="mcp_rover_song_start", args={}) is None
    assert blocked(gate(dm_env(PAT)).on_pre_tool_call(tool_name="mcp_rover_song_start", args={}), DAILY_DONE)
    assert g.on_pre_tool_call(tool_name="mcp_rover_song_start", args={}) is None
    assert json.loads((tmp / "state" / "daily.json").read_text())["counts"] == {"h0113": 2, "p-pat": 1}


def test_daily_count_is_thread_safe(tmp_path):
    c = DailyCount(tmp_path / "d.json", today=lambda: "2026-12-05")
    got = []

    def go():
        for _ in range(20):
            got.append(c.take("p", 50))

    ts = [threading.Thread(target=go) for _ in range(5)]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    assert got.count(True) == 50 and got.count(False) == 50
    assert json.loads((tmp_path / "d.json").read_text())["counts"] == {"p": 50}


def test_daily_count_default_path(tmp_path):
    assert gate_mod.default_counts_path({"HERMES_HOME": str(tmp_path)}) == \
        tmp_path / "plugins" / "daemons_levels" / "daily.json"


def test_gate_error_in_a_group_fails_closed(world):
    """Review C1: an error after the sender is known, in a group, must refuse -- never let the tool run."""
    hub, door, gate, _, clock, _ = world
    door._cache_members(GROUP, clock(), [KIM, PAT])

    def boom(*a, **k):
        raise RuntimeError("no")

    g = gate(group_env(KIM))
    hub.ask = boom
    assert blocked(g.on_pre_tool_call(tool_name="terminal", args={}))
    assert blocked(g.on_pre_tool_call(tool_name="clarify", args={}))
    hub.ask = lambda handle, chat, members=None, timeout=None: ("not a dict", True)   # a malformed answer
    assert blocked(g.on_pre_tool_call(tool_name="terminal", args={}))


def test_gate_counter_error_fails_closed_in_group_and_dm(world):
    hub, door, gate, _, clock, _ = world
    hub.people[KIM] = (dict(FAMILY, dailyLimit=5), "p-kim")
    door._cache_members(GROUP, clock(), [KIM, PAT])

    class Broken:
        path = None

        def take(self, *a):
            raise OSError("disk")

    for env in (group_env(KIM), dm_env(KIM)):
        g = Gate(door, session_env=env, counts=Broken())
        assert blocked(g.on_pre_tool_call(tool_name="mcp_rover_song_start", args={}))


def test_gate_error_owner_in_a_group_fails_closed_but_owner_dm_does_not(world):
    hub, door, gate, _, clock, _ = world
    door._cache_members(GROUP, clock(), [OWNER, KIM])

    def boom(*a, **k):
        raise RuntimeError("no")

    hub.ask = boom
    assert blocked(gate(group_env(OWNER)).on_pre_tool_call(tool_name="terminal", args={}))
    assert gate(dm_env(OWNER)).on_pre_tool_call(tool_name="terminal", args={}) is None


def test_gate_refuses_tts_with_an_output_path_for_a_guest(world):
    """Final review I2: text_to_speech's output_path (tools/tts_tool.py) is the model's to choose: any file overwritten."""
    hub, door, gate, *_ = world
    g = gate(dm_env(PAT))
    assert blocked(g.on_pre_tool_call(tool_name="text_to_speech", args={"text": "hi", "output_path": "~/.zshrc"}))
    assert g.on_pre_tool_call(tool_name="text_to_speech", args={"text": "hi"}) is None
    assert g.on_pre_tool_call(tool_name="text_to_speech", args={"text": "hi", "output_path": ""}) is None
    assert gate(dm_env(OWNER)).on_pre_tool_call(tool_name="text_to_speech", args={"output_path": "/tmp/x.mp3"}) is None


def test_gate_vision_only_reads_urls_and_the_image_cache_for_a_guest(world, tmp_path):
    """Final review I2: vision_analyze (tools/vision_tools.py) reads any local path it is given."""
    hub, door, gate, *_ = world
    cache = tmp_path / "home" / "cache" / "images"
    cache.mkdir(parents=True)
    (cache / "img_1.jpg").write_bytes(b"x")
    secret = tmp_path / "secret.jpg"
    secret.write_bytes(b"s")
    (cache / "link.jpg").symlink_to(secret)
    g = Gate(door, session_env=dm_env(PAT), counts=DailyCount(tmp_path / "d.json"), vision_roots=lambda: [cache])
    ok = ("https://example.com/a.jpg", "http://example.com/a.png", str(cache / "img_1.jpg"),
          "file://" + str(cache / "img_1.jpg"))
    for url in ok:
        assert g.on_pre_tool_call(tool_name="vision_analyze", args={"image_url": url, "question": "?"}) is None, url
    for url in (str(secret), "~/.hermes/.env", str(cache / "link.jpg"), f"{cache}/../../../secret.jpg", "",
                "ftp://example.com/a.jpg", "file://" + str(secret), None):
        assert blocked(g.on_pre_tool_call(tool_name="vision_analyze", args={"image_url": url})), url
    assert blocked(g.on_pre_tool_call(tool_name="vision_analyze", args=None))
    owner = Gate(door, session_env=dm_env(OWNER), vision_roots=lambda: [cache])
    assert owner.on_pre_tool_call(tool_name="vision_analyze", args={"image_url": str(secret)}) is None


def test_gate_default_vision_roots(tmp_path):
    roots = [str(r) for r in gate_mod.default_vision_roots({"HERMES_HOME": str(tmp_path)})]
    assert roots == [str(tmp_path / "cache" / "images"), str(tmp_path / "image_cache")]


def test_gate_without_session_context_fails_closed_once_a_gateway_is_seen(world, monkeypatch, caplog):
    """Final review M7: gateway.session_context not importable means os.environ, where no turn says who it is -- fine
    for the CLI, but inside a gateway (the door has seen a dispatch) every guest's tool would run."""
    hub, door, gate, *_ = world
    monkeypatch.delenv("HERMES_SESSION_PLATFORM", raising=False)
    monkeypatch.setattr(gate_mod, "_hermes_session_env",
                        lambda: ((lambda name, default="": os.environ.get(name, default)), False))
    g = Gate(door)
    assert g.on_pre_tool_call(tool_name="terminal", args={}) is None            # the CLI: no gateway yet
    door.gateway = object()
    with caplog.at_level("ERROR", logger="daemons_levels.gate"):
        assert blocked(g.on_pre_tool_call(tool_name="terminal", args={}))
        assert blocked(g.on_pre_tool_call(tool_name="clarify", args={}))
    assert "session_context" in caplog.text
    monkeypatch.setattr(gate_mod, "_hermes_session_env", lambda: ((lambda name, default="": ""), True))
    assert Gate(door).on_pre_tool_call(tool_name="terminal", args={}) is None    # found: its "" means not a gateway turn


def test_gate_holds_pixelbyte_image_path_to_the_image_cache_for_a_guest(world, tmp_path):
    """C-754: pixelbyte's image2image_start (skills/pixelbyte/scripts/mcp_server.py run_image2image_start) expands ~
    and resolves ANY local image_path, and takes the first of a list, a JSON array or a comma- or newline-separated
    string. A guest's must be an image in the gateway's cache of images texted in -- every candidate of it."""
    hub, door, gate, *_ = world
    cache = tmp_path / "home" / "cache" / "images"
    cache.mkdir(parents=True)
    ok = cache / "img_1.png"
    ok.write_bytes(b"x")
    secret = tmp_path / "secret.png"
    secret.write_bytes(b"s")
    (cache / "link.png").symlink_to(secret)
    g = Gate(door, session_env=dm_env(PAT), counts=DailyCount(tmp_path / "d.json"), vision_roots=lambda: [cache])
    tool = "mcp_pixelbyte_image2image_start"
    for good in (str(ok), [str(ok)], json.dumps([str(ok)]), f"  {ok}  ", None, ""):
        args = {"style": "n64"} if good is None else {"image_path": good, "style": "n64"}
        assert g.on_pre_tool_call(tool_name=tool, args=args) is None, good
    for bad in (str(secret), "~/.hermes/.env", "/etc/hosts", str(cache / "link.png"), f"{cache}/../../secret.png",
                "img_1.png", "https://example.com/a.png", "file://" + str(ok), [str(ok), str(secret)],
                json.dumps([str(ok), str(secret)]), f"{ok},{secret}", f"{ok}\n{secret}", 7, {"p": str(ok)}):
        assert blocked(g.on_pre_tool_call(tool_name=tool, args={"image_path": bad})), bad
    owner = Gate(door, session_env=dm_env(OWNER), vision_roots=lambda: [cache])
    assert owner.on_pre_tool_call(tool_name=tool, args={"image_path": str(secret)}) is None


def test_gate_holds_any_path_like_creative_argument_for_a_guest(world, tmp_path):
    """C-754: no other creative tool takes a path today (the report lists every argument of all six servers); one
    added later, under a path-like name, is held to the image cache the same way rather than trusted."""
    hub, door, gate, *_ = world
    cache = tmp_path / "home" / "cache" / "images"
    cache.mkdir(parents=True)
    g = Gate(door, session_env=dm_env(PAT), counts=DailyCount(tmp_path / "d.json"), vision_roots=lambda: [cache])
    for key in ("output_path", "out_dir", "audio_file", "source", "image_url", "folder"):
        assert blocked(g.on_pre_tool_call(tool_name="mcp_rover_song_start",
                                          args={"prompt": "a song", key: "/Users/x/.ssh/id_ed25519"})), key
    assert g.on_pre_tool_call(tool_name="mcp_rover_song_start",
                              args={"prompt": "AC/DC style, ~/home on the range", "style": "rock"}) is None
    assert g.on_pre_tool_call(tool_name="mcp_rover_speak_rover_speak_start",
                              args={"text": "hi", "voice": "Samantha", "out_format": "mp3"}) is None
