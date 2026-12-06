"""C-746 (docs/HERMES.md 2, 4): daemons_pools -- each chat gets only its own memory pool.

The shapes mirror Hermes v0.13.0:
  - agent/memory_provider.py MemoryProvider: `name` a property; initialize(session_id, **kw) with platform ("cli" when
    there is none), hermes_home, agent_context, user_id, chat_id, chat_type, gateway_session_key (the spike, task 0);
    system_prompt_block(), prefetch(query, session_id=), sync_turn(user, assistant, session_id=), get_tool_schemas()
    (read once, before initialize, by agent/memory_manager.py add_provider), handle_tool_call(name, args) -> JSON str.
  - tools/memory_tool.py: the built-in caps (memory_char_limit 2200, MEMORY.md; user_char_limit 1375, USER.md) and its
    entry delimiter "\\n§\\n".
The pool is the hub's answer (/api/hermes/who `pool`), through daemons_levels' shared Door. Only +1 555 01xx handles,
and no real memory: every entry here is a made-up marker.
"""
import json
import os
import shutil
import stat
import sys
import threading
from pathlib import Path

import pytest

import daemons_levels
from daemons_levels.door import Door
from daemons_pools import pools as pools_mod
from daemons_pools.pools import POOL_CHARS, PoolsProvider, valid_pool

PLUGIN_DIR = Path(__file__).resolve().parents[1]

OWNER = "+15550100"
PAT = "+15550111"          # a Friend, person id "pat01"
SAM = "+15550114"          # another Friend, person id "sam01"
KIM = "+15550112"          # Family
LEE = "+15550113"          # an Acquaintance
GROUP = "iMessage;+;chat0001"

OWNER_T = {"id": "owner", "tools": "owner", "memory": "owner", "dailyLimit": None, "web": True}
FAMILY = {"id": "family", "tools": "creative", "memory": "household", "dailyLimit": None, "web": False}
FRIEND = {"id": "friend", "tools": "creative", "memory": "personal", "dailyLimit": None, "web": False}
ACQ = {"id": "acquaintance", "tools": "creative", "memory": "none", "dailyLimit": None, "web": False}

OWNER_SECRET = "OWNER-ONLY-MARKER-7f3a"
HOUSE_NOTE = "HOUSEHOLD-MARKER-2b9c"


def dm(handle):
    return f"iMessage;-;{handle}"


def answer(level, pool, person=None, known=True):
    return {"known": known, "level": level, "person": {"id": person, "name": "x"} if person else None,
            "pool": pool, "form": 1, "hash": "h"}


class FakeHub:
    """Hub.ask's shape: (answer, fresh). Answers are scripted per (handle, chat, members); `up` False fails each call."""

    def __init__(self):
        self.answers = {}
        self.up = True
        self.calls = []

    def set(self, handle, chat, w, members=None):
        self.answers[(handle, chat, tuple(members or ()))] = w

    def ask(self, handle, chat, members=None, timeout=None):
        self.calls.append((handle, chat, tuple(members or ())))
        if not self.up:
            return None, False
        return self.answers.get((handle, chat, tuple(members or ()))), True

    def who(self, handle, chat, members=None, timeout=None):
        return self.ask(handle, chat, members, timeout)[0]

    def cached(self, handle, chat, members=None):
        return None


@pytest.fixture
def home(tmp_path):
    (tmp_path / "pools").mkdir()
    return tmp_path


@pytest.fixture
def hub():
    h = FakeHub()
    h.set(PAT, dm(PAT), answer(FRIEND, "person-pat01", "pat01"))
    h.set(SAM, dm(SAM), answer(FRIEND, "person-sam01", "sam01"))
    h.set(KIM, dm(KIM), answer(FAMILY, "household", "kim01"))
    h.set(LEE, dm(LEE), answer(ACQ, None, "lee01"))
    return h


@pytest.fixture
def door(tmp_path, hub):
    return Door(hub, seen_path=tmp_path / "seen.json", owners={OWNER})


def write_pool(home, pool, *entries):
    p = home / "pools" / f"{pool}.md"
    p.write_text("\n§\n".join(entries))
    os.chmod(p, 0o600)


def start(home, door, user=None, chat=None, group=False, platform="bluebubbles", **kw):
    """A provider as Hermes's run_agent.py makes one: constructed, then initialize_all(session_id=..., **kwargs)."""
    p = PoolsProvider(door=door)
    args = {"platform": platform, "hermes_home": str(home), "agent_context": "primary"}
    if user is not None:
        args["user_id"] = user
    if chat is not None:
        args["chat_id"] = chat
        args["chat_type"] = "group" if group else "dm"
        args["gateway_session_key"] = (f"agent:main:bluebubbles:group:{chat}:{user}" if group
                                       else f"agent:main:bluebubbles:dm:{chat}")
    args.update(kw)
    p.initialize("sess-1", **args)
    return p


def call(p, tool, **args):
    return json.loads(p.handle_tool_call(tool, args))


# ---- the six the plan names

def test_owner_pool_only_in_owner_chat(home, door, hub):
    write_pool(home, "owner", OWNER_SECRET)
    write_pool(home, "household", HOUSE_NOTE)
    # the owner's own one-to-one chat: the owner pool, with no call to the hub
    p = start(home, door, OWNER, dm(OWNER))
    assert p.pool == "owner" and OWNER_SECRET in p.system_prompt_block() and hub.calls == []
    # the CLI at the keyboard (Hermes passes platform "cli" when there is none): the owner pool
    assert OWNER_SECRET in start(home, door, platform="cli").system_prompt_block()
    assert start(home, door, platform="").pool == "owner"
    # the owner in a family group runs at the group's level: the household pool, never the owner's
    door._cache_members(GROUP, door.clock(), [OWNER, KIM])
    hub.set(OWNER, GROUP, answer(FAMILY, "household"), [OWNER, KIM])
    g = start(home, door, OWNER, GROUP, group=True)
    assert g.pool == "household" and OWNER_SECRET not in g.system_prompt_block()
    # no guest ever gets it, even if the hub's answer said so for a chat not at Owner level
    for who in (PAT, KIM, LEE):
        assert OWNER_SECRET not in start(home, door, who, dm(who)).system_prompt_block()
    hub.set(PAT, dm(PAT), answer(FRIEND, "owner", "pat01"))
    q = start(home, door, PAT, dm(PAT))
    assert q.pool is None and q.system_prompt_block() == ""
    # a platform that is neither the CLI nor iMessage: no pool
    assert start(home, door, OWNER, "x", platform="webhook").pool is None


def test_household_never_in_owner_level_chat(home, door, hub):
    write_pool(home, "household", HOUSE_NOTE)
    # family one-to-one and a family group: the household pool
    k = start(home, door, KIM, dm(KIM))
    assert k.pool == "household" and HOUSE_NOTE in k.system_prompt_block()
    door._cache_members(GROUP, door.clock(), [KIM, OWNER])
    hub.set(KIM, GROUP, answer(FAMILY, "household", "kim01"), [KIM, OWNER])
    assert start(home, door, KIM, GROUP, group=True).pool == "household"
    # an Owner-level chat never reads it: the owner's DM, and a hub answer naming it at Owner level
    assert HOUSE_NOTE not in start(home, door, OWNER, dm(OWNER)).system_prompt_block()
    door._cache_members("iMessage;+;chat0002", door.clock(), [OWNER, "+15550101"])
    hub.set(OWNER, "iMessage;+;chat0002", answer(OWNER_T, "household"), [OWNER, "+15550101"])
    o = start(home, door, OWNER, "iMessage;+;chat0002", group=True)
    assert o.pool is None and o.system_prompt_block() == ""
    # a mixed group (family and a friend): the hub answers no pool, and none is loaded
    door._cache_members("iMessage;+;chat0003", door.clock(), [KIM, PAT])
    hub.set(KIM, "iMessage;+;chat0003", answer(FRIEND, None, "kim01"), [KIM, PAT])
    m = start(home, door, KIM, "iMessage;+;chat0003", group=True)
    assert m.pool is None and m.system_prompt_block() == ""


def test_friend_pool_is_their_own(home, door, hub):
    pat = start(home, door, PAT, dm(PAT))
    assert pat.pool == "person-pat01"
    assert call(pat, "pool_remember", text="PAT-LIKES-MARKER")["success"] is True
    assert "PAT-LIKES-MARKER" in (home / "pools" / "person-pat01.md").read_text()
    assert "PAT-LIKES-MARKER" in start(home, door, PAT, dm(PAT)).system_prompt_block()
    sam = start(home, door, SAM, dm(SAM))
    assert sam.pool == "person-sam01" and "PAT-LIKES-MARKER" not in sam.system_prompt_block()
    for who in (OWNER, KIM, LEE):
        assert "PAT-LIKES-MARKER" not in start(home, door, who, dm(who)).system_prompt_block()
    # a personal pool is one-to-one only, and only the sender's own
    door._cache_members(GROUP, door.clock(), [PAT, SAM])
    hub.set(PAT, GROUP, answer(FRIEND, "person-pat01", "pat01"), [PAT, SAM])
    assert start(home, door, PAT, GROUP, group=True).pool is None
    hub.set(SAM, dm(SAM), answer(FRIEND, "person-pat01", "sam01"))
    assert start(home, door, SAM, dm(SAM)).pool is None
    # a name the hub should never send cannot reach outside the pools folder
    for bad in ("../owner", "person-../../x", "person-", "person-a/b", "Owner", "owner.md", "person-.x", "", 7):
        hub.set(SAM, dm(SAM), answer(FRIEND, bad, "sam01"))
        p = start(home, door, SAM, dm(SAM))
        assert p.pool is None and call(p, "pool_remember", text="X")["success"] is False
    assert {f.name for f in home.iterdir()} <= {"pools", "seen.json"}
    assert [f.name for f in (home / "pools").iterdir() if not f.name.startswith(".")] == ["person-pat01.md"]


def test_acquaintance_has_no_pool_and_cannot_write(home, door, hub):
    lee = start(home, door, LEE, dm(LEE))
    assert lee.pool is None and lee.system_prompt_block() == "" and lee.prefetch("hi") == ""
    for tool, args in (("pool_remember", {"text": "LEE-MARKER"}), ("pool_forget", {"text": "LEE"})):
        r = json.loads(lee.handle_tool_call(tool, args))
        assert r["success"] is False and r["error"]
    assert list((home / "pools").iterdir()) == []
    # the tools are still offered (Hermes reads the schemas before initialize) and still refuse
    assert {s["name"] for s in lee.get_tool_schemas()} == {"pool_remember", "pool_forget"}


def test_unknown_or_stale_is_no_pool(home, door, hub):
    write_pool(home, "household", HOUSE_NOTE)
    # a stranger
    assert start(home, door, "+15550199", dm("+15550199")).pool is None
    hub.set("+15550198", dm("+15550198"), answer(None, None, known=False))
    assert start(home, door, "+15550198", dm("+15550198")).pool is None
    # the hub unreachable (Hub.ask answers None when its cache is stale too)
    hub.up = False
    k = start(home, door, KIM, dm(KIM))
    assert k.pool is None and k.system_prompt_block() == ""
    hub.up = True
    # a group whose members the door does not know
    hub.set(KIM, "iMessage;+;chat0009", answer(FAMILY, "household", "kim01"), [KIM])
    assert start(home, door, KIM, "iMessage;+;chat0009", group=True).pool is None
    # no door (daemons_levels not loaded): guests get nothing; the owner still has their own
    p = PoolsProvider(door=None, owners={OWNER}, find_door=lambda: None)
    p.initialize("s", platform="bluebubbles", hermes_home=str(home), user_id=KIM, chat_id=dm(KIM), chat_type="dm")
    assert p.pool is None
    p = PoolsProvider(door=None, owners={OWNER}, find_door=lambda: None)
    p.initialize("s", platform="bluebubbles", hermes_home=str(home), user_id=OWNER, chat_id=dm(OWNER), chat_type="dm")
    assert p.pool == "owner"
    # no sender, or no chat
    assert start(home, door, None, None).pool is None
    # the hub raising: initialize never raises, and the chat has no pool
    class Boom(FakeHub):
        def ask(self, *a, **k):
            raise RuntimeError("boom")
    bd = Door(Boom(), seen_path=home / "seen2.json", owners={OWNER})
    assert start(home, bd, KIM, dm(KIM)).pool is None


def test_move_memory_is_idempotent_and_keeps_a_backup(tmp_path):
    sys.path.insert(0, str(PLUGIN_DIR))
    import move_memory
    mem = tmp_path / "memories"
    mem.mkdir()
    (mem / "USER.md").write_text("USER-MARKER-1\n§\nUSER-MARKER-2")
    (mem / "MEMORY.md").write_text("MEMORY-MARKER-1")
    before = {p.name: p.read_bytes() for p in mem.iterdir()}
    out = move_memory.move(tmp_path, write=False)                       # a report changes nothing
    assert out["changed"] and not (tmp_path / "pools").exists()
    out = move_memory.move(tmp_path, write=True, stamp="20261205-120000")
    pool = tmp_path / "pools" / "owner.md"
    assert out["changed"] and pool.read_text() == "USER-MARKER-1\n§\nUSER-MARKER-2\n§\nMEMORY-MARKER-1"
    assert stat.S_IMODE(pool.stat().st_mode) == 0o600
    backup = Path(out["backup"])
    assert backup.name == ".backup-20261205-120000" and backup.parent == tmp_path / "pools"
    assert {p.name: p.read_bytes() for p in backup.iterdir()} == before
    assert {p.name: p.read_bytes() for p in mem.iterdir()} == before          # the originals are left as they were
    # again: nothing new to move, nothing written, no second backup
    out2 = move_memory.move(tmp_path, write=True, stamp="20261205-130000")
    assert not out2["changed"] and out2["backup"] is None
    assert [p.name for p in (tmp_path / "pools").iterdir() if p.name.startswith(".backup")] == [backup.name]
    # an entry kept since is kept; a new one in MEMORY.md is added after it, once
    (mem / "MEMORY.md").write_text("MEMORY-MARKER-1\n§\nMEMORY-MARKER-2")
    out3 = move_memory.move(tmp_path, write=True, stamp="20261205-140000")
    assert out3["changed"] and pool.read_text().endswith("MEMORY-MARKER-1\n§\nMEMORY-MARKER-2")
    assert pool.read_text().count("MEMORY-MARKER-1") == 1
    # HERMES_HOME is honoured when no home is given
    assert move_memory.default_home({"HERMES_HOME": str(tmp_path)}) == tmp_path


# ---- the files, the tools, and the cap

def test_remember_forget_files_and_cap(home, door, hub):
    k = start(home, door, KIM, dm(KIM))
    assert call(k, "pool_remember", text="  HOUSE-A  ")["success"] is True
    assert call(k, "pool_remember", text="HOUSE-A")["success"] is True                 # a duplicate is not added twice
    assert call(k, "pool_remember", text="HOUSE-B")["success"] is True
    f = home / "pools" / "household.md"
    assert f.read_text() == "HOUSE-A\n§\nHOUSE-B"
    assert stat.S_IMODE(f.stat().st_mode) == 0o600
    assert [x.name for x in (home / "pools").iterdir() if not x.name.startswith(".")] == ["household.md"]
    assert not [x for x in (home / "pools").iterdir() if x.name.endswith(".tmp")]
    # forget: one entry containing the text; ambiguous or missing is an error
    assert call(k, "pool_forget", text="HOUSE")["success"] is False
    assert call(k, "pool_forget", text="NOPE")["success"] is False
    assert call(k, "pool_forget", text="HOUSE-A")["success"] is True
    assert f.read_text() == "HOUSE-B"
    # empty text is refused; the delimiter cannot split one entry into two
    assert call(k, "pool_remember", text="   ")["success"] is False
    assert call(k, "pool_remember", text="ONE\n§\nTWO")["success"] is True
    assert "ONE\nTWO" in f.read_text()
    # the cap is the built-in memory's two caps together: 2200 (MEMORY.md) + 1375 (USER.md)
    assert POOL_CHARS == 2200 + 1375
    r = call(k, "pool_remember", text="x" * POOL_CHARS)
    assert r["success"] is False and "3,575" in r["error"]
    # a block reads like the built-in one, and stays inside the cap
    b = k.system_prompt_block()
    assert "HOUSE-B" in b and "/3,575 chars" in b
    # unknown tool
    assert call(k, "nope")["success"] is False


def test_tools_ask_again_and_refuse_when_the_pool_moved(home, door, hub):
    pat = start(home, door, PAT, dm(PAT))
    assert pat.pool == "person-pat01"
    hub.set(PAT, dm(PAT), answer(ACQ, None, "pat01"))           # made an Acquaintance mid-session
    assert call(pat, "pool_remember", text="LATE-MARKER")["success"] is False
    assert not (home / "pools" / "person-pat01.md").exists()


def test_writes_only_from_a_primary_agent(home, door, hub):
    k = start(home, door, KIM, dm(KIM), agent_context="flush")
    assert call(k, "pool_remember", text="FLUSH-MARKER")["success"] is False
    assert not (home / "pools" / "household.md").exists()


def test_concurrent_writes_keep_every_entry(home, door, hub):
    provs = [start(home, door, KIM, dm(KIM)) for _ in range(8)]
    errs = []

    def go(i, p):
        for j in range(5):
            r = call(p, "pool_remember", text=f"E{i}-{j}")
            if not r["success"]:
                errs.append(r)

    ts = [threading.Thread(target=go, args=(i, p)) for i, p in enumerate(provs)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert errs == []
    got = (home / "pools" / "household.md").read_text().split("\n§\n")
    assert sorted(got) == sorted(f"E{i}-{j}" for i in range(8) for j in range(5))


def test_name_and_shape(home, door):
    p = PoolsProvider(door=door)
    assert p.name == "daemons_pools" and p.is_available() is True
    for s in p.get_tool_schemas():
        assert s["parameters"]["required"] == ["text"] and s["description"]
    assert p.system_prompt_block() == "" and p.prefetch("q") == ""         # before initialize: nothing
    p.sync_turn("u", "a", session_id="s")                                   # keeps nothing on its own
    p.shutdown()


def test_valid_pool():
    for ok in ("owner", "household", "person-pat01", "person-a1b2c3d4"):
        assert valid_pool(ok)
    # final review M9: ids are [a-z0-9] only -- APFS is case-insensitive, so person-AB and person-ab would share a file
    for bad in (None, "", "Owner", "../owner", "person-", "person-../x", "person-a/b", "person-.a", "x" * 300, 3,
                "person-AB12", "person-Pat01", "person-a_b-9", "person-a-b", "person-" + "a" * 65):
        assert not valid_pool(bad)


def test_shared_door_is_daemons_levels_own(monkeypatch, door):
    monkeypatch.setattr(daemons_levels, "_DOOR", door)
    assert pools_mod.shared_door() is door
    monkeypatch.setattr(daemons_levels, "_DOOR", None)
    assert pools_mod.shared_door() is None
    # inside Hermes, hermes_cli/plugins.py loads daemons_levels as hermes_plugins.daemons_levels
    import types
    m = types.ModuleType("hermes_plugins.daemons_levels")
    m._DOOR = door
    monkeypatch.setitem(sys.modules, "hermes_plugins.daemons_levels", m)
    assert pools_mod.shared_door() is door


# ---- loaded the way Hermes loads it

def test_register_preloads_the_pools_provider(tmp_path, monkeypatch):
    """daemons_levels.register imports daemons_pools through Hermes's own loader once, at plugin load (the spike's
    race: two chats importing it at once left one with no provider)."""
    import types
    calls = []
    fake = types.ModuleType("plugins.memory")
    fake.load_memory_provider = lambda name: calls.append(name) or object()
    monkeypatch.setitem(sys.modules, "plugins", types.ModuleType("plugins"))
    monkeypatch.setitem(sys.modules, "plugins.memory", fake)
    monkeypatch.setenv("DAEMONS_HERMES_KEYFILE", str(tmp_path / "missing.json"))
    monkeypatch.setenv("HERMES_HOME", str(tmp_path / "home"))
    monkeypatch.setattr(daemons_levels, "_DOOR", None)
    monkeypatch.setattr(daemons_levels, "_GATE", None)

    class Ctx:
        def register_hook(self, *a):
            pass

    daemons_levels.register(Ctx())
    assert calls == ["daemons_pools"]
    fake.load_memory_provider = lambda name: (_ for _ in ()).throw(RuntimeError("x"))
    daemons_levels.register(Ctx())                                          # a failed preload never breaks the door


def test_concurrent_first_chats_each_get_a_provider_through_hermes(tmp_path, monkeypatch):
    """Hermes's real plugins/memory loader (read only): with the preload, eight chats starting at once each get a
    working provider. Skipped where Hermes is not importable."""
    mem = pytest.importorskip("plugins.memory")
    sys.dont_write_bytecode = True
    home = tmp_path / "home"
    shutil.copytree(PLUGIN_DIR / "daemons_pools", home / "plugins" / "daemons_pools",
                    ignore=shutil.ignore_patterns("__pycache__"))
    (home / "pools").mkdir()
    write_pool(home, "owner", OWNER_SECRET)
    monkeypatch.setenv("HERMES_HOME", str(home))
    for k in [k for k in sys.modules if k.startswith("_hermes_user_memory.daemons_pools")]:
        monkeypatch.delitem(sys.modules, k)
    try:
        assert daemons_levels.preload_pools() is not None
        got, errs = [], []

        def chat():
            try:
                p = mem.load_memory_provider("daemons_pools")
                p.initialize("s", platform="cli", hermes_home=str(home), agent_context="primary")
                got.append(p)
            except Exception as e:                      # pragma: no cover - the failure being guarded against
                errs.append(e)

        ts = [threading.Thread(target=chat) for _ in range(8)]
        [t.start() for t in ts]
        [t.join() for t in ts]
        assert errs == [] and len(got) == 8 and len({id(p) for p in got}) == 8
        assert all(p.name == "daemons_pools" and OWNER_SECRET in p.system_prompt_block() for p in got)
        from agent.memory_provider import MemoryProvider
        assert all(isinstance(p, MemoryProvider) for p in got)
    finally:
        for k in [k for k in sys.modules if k.startswith("_hermes_user_memory.daemons_pools")]:
            sys.modules.pop(k, None)


# ---- review fix: a group's pool is read per turn, never frozen into its system prompt

def test_group_pool_comes_per_turn_and_stops_when_the_group_changes(home, door, hub):
    """Hermes freezes a session's system prompt at its first turn and keeps it when the agent is rebuilt, and the door
    ends sessions only when a person's type changes -- not when a group's members do. So in a group the pool comes
    through prefetch (added at API-call time, never saved: run_agent.py prefetch_all / build_memory_context_block),
    asked again every turn."""
    write_pool(home, "household", HOUSE_NOTE)
    door._cache_members(GROUP, door.clock(), [KIM, OWNER])
    hub.set(KIM, GROUP, answer(FAMILY, "household", "kim01"), [KIM, OWNER])
    g = start(home, door, KIM, GROUP, group=True)
    assert g.pool == "household"
    assert g.system_prompt_block() == ""                                   # nothing frozen in a group
    assert HOUSE_NOTE in g.prefetch("hi", session_id="s")
    assert call(g, "pool_remember", text="GROUP-NOTE-1")["success"] is True
    # an acquaintance is added: the members cache moves, the hub's answer for the new group names no pool
    door._cache_members(GROUP, door.clock(), [KIM, OWNER, LEE])
    hub.set(KIM, GROUP, answer(ACQ, None, "kim01"), [KIM, OWNER, LEE])
    assert g.prefetch("hi again", session_id="s") == ""
    assert call(g, "pool_remember", text="GROUP-NOTE-2")["success"] is False
    # or the members become unknown, or the hub cannot be reached: nothing
    door._cache_members(GROUP, door.clock(), None)
    assert g.prefetch("x") == ""
    door._cache_members(GROUP, door.clock(), [KIM, OWNER])
    assert HOUSE_NOTE in g.prefetch("back")                                # the same family again: the pool returns
    hub.set(KIM, GROUP, answer(FAMILY, None, "kim01"), [KIM, OWNER])       # the hub's group answer changes to null
    assert g.prefetch("y") == ""
    hub.set(KIM, GROUP, answer(FAMILY, "household", "kim01"), [KIM, OWNER])
    hub.up = False
    assert g.prefetch("z") == ""
    assert "GROUP-NOTE-2" not in (home / "pools" / "household.md").read_text()


def test_one_to_one_pool_stays_in_the_system_prompt(home, door, hub):
    write_pool(home, "household", HOUSE_NOTE)
    k = start(home, door, KIM, dm(KIM))
    assert HOUSE_NOTE in k.system_prompt_block() and k.prefetch("hi") == ""
    o = start(home, door, OWNER, dm(OWNER))
    assert o.prefetch("hi") == "" and hub.calls == [(KIM, dm(KIM), ())]   # the owner's DM: no hub call, per turn either


@pytest.mark.parametrize("written", ["5555550100", "+15555550100", "(555) 555-0100", "+445555550100", "a@example.com", "*"])
def test_owner_handles_agree_with_the_doors(written):
    from daemons_levels.door import owner_handles as doors
    from daemons_pools.pools import owner_handles as pools_
    env = {"BLUEBUBBLES_ALLOWED_USERS": written}
    assert pools_(env) == doors(env)
