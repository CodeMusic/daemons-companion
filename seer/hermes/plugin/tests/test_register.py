"""C-745: register(ctx) puts the door on pre_gateway_dispatch (hermes_cli/plugins.py PluginContext.register_hook(name,
callback); invoke_hook calls it with event=, gateway=, session_store=), and starts no thread until a gateway texts."""
import json
import threading
from pathlib import Path

import daemons_levels
from daemons_levels import door as door_mod


class Ctx:
    def __init__(self):
        self.hooks = {}

    def register_hook(self, name, cb):
        self.hooks.setdefault(name, []).append(cb)


def test_register_adds_the_door_hook_and_no_thread(tmp_path, monkeypatch):
    keyfile = tmp_path / "k.json"
    keyfile.write_text(json.dumps({"token": "t", "hub": "http://127.0.0.1:9"}))
    monkeypatch.setenv("DAEMONS_HERMES_KEYFILE", str(keyfile))
    monkeypatch.setenv("HERMES_HOME", str(tmp_path / "home"))
    monkeypatch.setenv("BLUEBUBBLES_ALLOWED_USERS", "+15550100")
    monkeypatch.setattr(daemons_levels, "_DOOR", None)
    before = threading.active_count()
    ctx = Ctx()
    daemons_levels.register(ctx)
    [cb] = ctx.hooks["pre_gateway_dispatch"]
    d = daemons_levels._DOOR
    assert cb == d.on_dispatch and d.autostart and d._thread is None and threading.active_count() == before
    assert d.owners == {"+15550100"}
    assert d.seen_path == tmp_path / "home" / "plugins" / "daemons_levels" / "seen.json"
    daemons_levels.register(Ctx())                               # a second load reuses the one door
    assert daemons_levels._DOOR is d


def test_register_adds_the_tool_gate_sharing_the_door(tmp_path, monkeypatch):
    monkeypatch.setenv("DAEMONS_HERMES_KEYFILE", str(tmp_path / "missing.json"))
    monkeypatch.setenv("HERMES_HOME", str(tmp_path / "home"))
    monkeypatch.setattr(daemons_levels, "_DOOR", None)
    monkeypatch.setattr(daemons_levels, "_GATE", None)
    ctx = Ctx()
    daemons_levels.register(ctx)
    [cb] = ctx.hooks["pre_tool_call"]
    g = daemons_levels._GATE
    assert cb == g.on_pre_tool_call and g.door is daemons_levels._DOOR
    assert g.counts.path == tmp_path / "home" / "plugins" / "daemons_levels" / "daily.json"
    assert not g.counts.path.exists()                            # nothing written until a job is counted
    daemons_levels.register(Ctx())
    assert daemons_levels._GATE is g


def test_plugin_yaml_names_both_hooks():
    from pathlib import Path
    y = (Path(daemons_levels.__file__).parent / "plugin.yaml").read_text()
    assert "  - pre_gateway_dispatch\n" in y and "  - pre_tool_call\n" in y


def test_unpaired_plugin_fails_closed(tmp_path, monkeypatch, caplog):
    monkeypatch.setenv("DAEMONS_HERMES_KEYFILE", str(tmp_path / "missing.json"))
    monkeypatch.setenv("HERMES_HOME", str(tmp_path / "home"))
    monkeypatch.setattr(daemons_levels, "_DOOR", None)
    with caplog.at_level("WARNING", logger="daemons_levels"):
        daemons_levels.register(Ctx())
    assert isinstance(daemons_levels._DOOR.hub, door_mod._NoHub)
    assert "no hub key" in caplog.text and str(tmp_path / "missing.json") in caplog.text     # final review M8


def test_register_adds_the_media_guard_on_both_transform_hooks(tmp_path, monkeypatch):
    """C-745 (final review C1): transform_llm_output (the reply) and transform_tool_result (what run.py re-appends)."""
    monkeypatch.setenv("DAEMONS_HERMES_KEYFILE", str(tmp_path / "missing.json"))
    monkeypatch.setenv("HERMES_HOME", str(tmp_path / "home"))
    monkeypatch.setattr(daemons_levels, "_DOOR", None)
    monkeypatch.setattr(daemons_levels, "_GATE", None)
    ctx = Ctx()
    daemons_levels.register(ctx)
    [out] = ctx.hooks["transform_llm_output"]
    [res] = ctx.hooks["transform_tool_result"]
    m = daemons_levels._MEDIA
    assert out == m.on_transform_llm_output and res == m.on_transform_tool_result and m.gate is daemons_levels._GATE
    y = (Path(daemons_levels.__file__).parent / "plugin.yaml").read_text()
    assert "  - transform_llm_output\n" in y and "  - transform_tool_result\n" in y


def test_gitignore_holds_every_state_file_the_plugin_keeps_in_its_folder(tmp_path):
    """Final review I6: seen.json and daily.json (and their .tmp) live beside the plugin and are never committed.
    daemons_pools keeps its pools in <HERMES_HOME>/pools, outside its folder, so it needs none."""
    from daemons_levels.door import default_seen_path
    from daemons_levels.gate import default_counts_path
    from daemons_levels.replies import takes_path
    folder = Path(daemons_levels.__file__).parent
    ignored = set((folder / ".gitignore").read_text().split())
    env = {"HERMES_HOME": str(tmp_path)}
    for p in (default_seen_path(env), default_counts_path(env), takes_path(tmp_path)):
        assert p.parent.name == folder.name
        assert p.name in ignored and p.name + ".tmp" in ignored, p.name


# ---- final review R1: Hermes's background review runs with no session context (run_agent.py, the memory and skill
# nudges: a forked agent with the memory and skills toolsets), so while either nudge is on, a guest's words could become
# a persistent skill or memory that no gate sees. The door lets no guest in until both are 0.

def _register_with(monkeypatch, tmp_path, cfg):
    monkeypatch.setenv("DAEMONS_HERMES_KEYFILE", str(tmp_path / "missing.json"))
    monkeypatch.setenv("HERMES_HOME", str(tmp_path / "home"))
    monkeypatch.setattr(daemons_levels, "_DOOR", None)
    monkeypatch.setattr(daemons_levels, "_read_hermes_config", lambda: cfg)
    daemons_levels.register(Ctx())
    return daemons_levels._DOOR


def test_nudges_on_refuse_every_guest_and_say_so_loudly(tmp_path, monkeypatch, caplog):
    with caplog.at_level("ERROR", logger="daemons_levels"):
        d = _register_with(monkeypatch, tmp_path, {"memory": {"nudge_interval": 10}, "skills": {"creation_nudge_interval": 0}})
    assert d.guests_refused and "memory.nudge_interval" in d.guests_refused
    assert "memory.nudge_interval" in caplog.text and "skills.creation_nudge_interval" in caplog.text


def test_nudges_off_let_guests_in(tmp_path, monkeypatch):
    d = _register_with(monkeypatch, tmp_path, {"memory": {"nudge_interval": 0}, "skills": {"creation_nudge_interval": 0}})
    assert d.guests_refused is None


def test_nudges_read_as_hermes_reads_them():
    from daemons_levels import nudges_on
    assert nudges_on({}) == ["memory.nudge_interval", "skills.creation_nudge_interval"]      # Hermes's default is 10
    assert nudges_on({"memory": {"nudge_interval": 0}, "skills": {"creation_nudge_interval": "0"}}) == []
    assert nudges_on({"memory": {"nudge_interval": 0}, "skills": {"creation_nudge_interval": 15}}) == \
        ["skills.creation_nudge_interval"]
    assert nudges_on({"memory": {"nudge_interval": "soon"}, "skills": None}) == \
        ["memory.nudge_interval", "skills.creation_nudge_interval"]                      # unreadable: on (fail closed)
    assert nudges_on(None) == ["memory.nudge_interval", "skills.creation_nudge_interval"]
