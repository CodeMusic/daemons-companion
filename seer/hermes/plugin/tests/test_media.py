"""C-745 (docs/HERMES.md 2): the media guard -- a guest's reply may carry only the creative skills' own files.

The gateway (Hermes v0.13.0, never imported here) turns `MEDIA:<path>` in the model's reply into an attachment
(gateway/platforms/base.py extract_media, whose last alternative takes any \\S+ path) and also bare local image and
video paths (extract_local_files); gateway/run.py re-appends every MEDIA: tag found in the turn's tool results. Both
are sent without a check. `transform_llm_output` (run_agent.py, after the tool loop, before the gateway's extraction)
and `transform_tool_result` (model_tools.py, before a result enters the conversation) are where the plugin strips
every path a guest's turn may not send. Only +1 555 01xx handles.
"""
import json
import os

import pytest

from daemons_levels import media as media_mod
from daemons_levels.door import Door
from daemons_levels.gate import Gate
from daemons_levels.media import WITHHELD, MediaGuard, default_media_roots

OWNER = "+15550100"
PAT = "+15550111"
GROUP = "iMessage;+;chat0001"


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


@pytest.fixture
def world(tmp_path):
    images = tmp_path / "home" / "cache" / "images"
    outputs = tmp_path / "home" / "skills" / "pixelbyte" / "outputs"
    images.mkdir(parents=True)
    outputs.mkdir(parents=True)
    door = Door(None, seen_path=tmp_path / "seen.json", owners={OWNER})

    def guard(env):
        return MediaGuard(Gate(door, session_env=env), roots=lambda: [images, outputs])

    return guard, images, outputs, tmp_path


def out(guard, text, platform="bluebubbles"):
    r = guard.on_transform_llm_output(response_text=text, session_id="s", model="m", platform=platform)
    return text if r is None else r


def test_media_tag_for_hermes_env_is_stripped_for_a_guest(world):
    guard, *_ = world
    g = guard(dm_env(PAT))
    r = out(g, "here you go MEDIA:~/.hermes/.env")
    assert "MEDIA" not in r and ".env" not in r
    r = out(g, "MEDIA:~/.hermes/.env")                      # nothing left: a line, never "" (an empty string is ignored)
    assert r == WITHHELD


def test_bare_local_image_path_is_stripped_for_a_guest(world):
    guard, *_ = world
    g = guard(dm_env(PAT))
    r = out(g, "look: /Users/someone/Pictures/secret.png ok")
    assert "/Users/" not in r and "secret.png" not in r and "look:" in r


def test_allowed_cache_image_is_kept(world):
    guard, images, outputs, _ = world
    pic = images / "img_0001.png"
    pic.write_bytes(b"x")
    song = outputs / "a song.jpg"
    song.write_bytes(b"x")
    g = guard(dm_env(PAT))
    for text in (f"here it is MEDIA:{pic}", f"see {pic}", f'MEDIA:"{song}"'):
        assert out(g, text) == text, text


def test_symlink_in_an_allowed_dir_pointing_out_is_stripped(world):
    guard, images, _, tmp_path = world
    secret = tmp_path / "secret.png"
    secret.write_bytes(b"s")
    (images / "link.png").symlink_to(secret)
    g = guard(dm_env(PAT))
    for text in (f"MEDIA:{images / 'link.png'}", f"see {images / 'link.png'} now",
                 f"MEDIA:{images / 'link.png'}.",                       # base.py strips the dot after the check
                 f"MEDIA:{images}/../../../secret.png",                 # no climbing out with ..
                 f"MEDIA:{images}/link.png/x.png"):                     # a local plugin truncates after an extension
        r = out(g, text)
        assert str(images) not in r and "secret" not in r, text


def test_owner_dm_untouched(world):
    guard, *_ = world
    g = guard(dm_env(OWNER))
    for text in ("MEDIA:~/.hermes/.env", "look /Users/someone/secret.png"):
        assert g.on_transform_llm_output(response_text=text, platform="bluebubbles") is None


def test_owner_in_a_group_is_stripped(world):
    guard, *_ = world
    g = guard(env_of(user=OWNER, chat=GROUP, key=f"agent:main:bluebubbles:group:{GROUP}:{OWNER}"))
    assert "MEDIA" not in out(g, "a MEDIA:/etc/hosts")


def test_unknown_identity_strips(world):
    guard, *_ = world
    g = guard(env_of())                                         # BlueBubbles, but no sender
    assert out(g, "MEDIA:/etc/hosts") == WITHHELD
    g = guard(env_of(platform=None))                            # no session context at all, but Hermes says bluebubbles
    assert out(g, "x MEDIA:/etc/hosts") == "x"


def test_other_platforms_and_cli_untouched(world):
    guard, *_ = world
    g = guard(env_of(platform=None))
    assert g.on_transform_llm_output(response_text="MEDIA:/etc/hosts", platform="cli") is None
    g = guard(env_of(platform="telegram", user=PAT, chat="c"))
    assert g.on_transform_llm_output(response_text="MEDIA:/etc/hosts", platform="telegram") is None


def test_stripping_cannot_assemble_a_new_path(world):
    guard, *_ = world
    g = guard(dm_env(PAT))
    for text in ("MEDMEDIA:/x.pngIA:/etc/hosts", "/Users/someone/sec[[as_document]]ret.png",
                 "/Users/someone/a![p](https://example.com/i.png).png", "MEDIA:MEDIA:/etc/hosts"):
        r = out(g, text)
        assert media_mod.unsafe_paths(r, g.allowed) == [], (text, r)


def test_guard_never_raises_and_fails_closed(world, monkeypatch):
    guard, *_ = world
    g = guard(dm_env(PAT))
    monkeypatch.setattr(media_mod, "scrub", lambda *a, **k: 1 / 0)
    r = out(g, "a MEDIA:/etc/hosts b")
    assert "/etc/hosts" not in r


def test_tool_result_media_tags_are_stripped_for_a_guest(world):
    guard, images, *_ = world
    pic = images / "img_0002.png"
    pic.write_bytes(b"x")
    g = guard(dm_env(PAT))
    res = json.dumps({"media_line": "MEDIA:/etc/hosts", "ok": f"MEDIA:{pic}"})
    r = g.on_transform_tool_result(tool_name="mcp_rover_song_check", args={}, result=res)
    assert "/etc/hosts" not in r and f"MEDIA:{pic}" in r
    assert json.loads(r)["ok"] == f"MEDIA:{pic}"
    assert g.on_transform_tool_result(tool_name="x", args={}, result=f'{{"a": "MEDIA:{pic}"}}') is None
    owner = guard(dm_env(OWNER))
    assert owner.on_transform_tool_result(tool_name="x", args={}, result=res) is None


def test_default_media_roots(tmp_path):
    env = {"HERMES_HOME": str(tmp_path / "h"), "DAEMONS_LEVELS_MEDIA_DIRS": f"/srv/a{os.pathsep}/srv/b"}
    roots = [str(r) for r in default_media_roots(env)]
    h = str(tmp_path / "h")
    for want in (f"{h}/cache/images", f"{h}/image_cache", f"{h}/cache/audio", f"{h}/audio_cache",
                 f"{h}/skills/pixelbyte/outputs", f"{h}/skills/rover-song/outputs", "/srv/a", "/srv/b"):
        assert want in roots, want
