"""C-745: register(ctx) puts the door on pre_gateway_dispatch (hermes_cli/plugins.py PluginContext.register_hook(name,
callback); invoke_hook calls it with event=, gateway=, session_store=), and starts no thread until a gateway texts."""
import json
import threading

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


def test_unpaired_plugin_fails_closed(tmp_path, monkeypatch):
    monkeypatch.setenv("DAEMONS_HERMES_KEYFILE", str(tmp_path / "missing.json"))
    monkeypatch.setenv("HERMES_HOME", str(tmp_path / "home"))
    monkeypatch.setattr(daemons_levels, "_DOOR", None)
    daemons_levels.register(Ctx())
    assert isinstance(daemons_levels._DOOR.hub, door_mod._NoHub)
