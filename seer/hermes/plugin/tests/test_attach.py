"""C-754: the attachment chokepoint -- every file BlueBubbles sends passes BlueBubblesAdapter._send_attachment.

Hermes v0.13.0 (gateway/platforms/bluebubbles.py): send_image (after cache_image_from_url), send_image_file,
send_voice, send_video and send_document all call `_send_attachment(chat_id, file_path, ...)`; send_animation calls
send_image, and the base class's send_multiple_images and play_tts reach send_image_file / send_image / send_voice.
The text the gateway extracts files from can skip transform_llm_output (run_agent.py returns a partial response after
three length-continuations without running the hook), so the plugin also guards the one method every attachment
passes, judging the chat the adapter is about to send to -- never the session context, which a send may not have.

The unit tests use a fake adapter class shaped like Hermes's; the last test installs the wrapper on Hermes's own class
(read only, in this process) and is skipped when Hermes is not importable. Only +1 555 01xx handles.
"""
import asyncio
import json
import os
import sys
from pathlib import Path

import pytest

import daemons_levels
from daemons_levels import attach
from daemons_levels import media as media_mod

OWNER = "+15550100"
PAT = "+15550111"
OWNER_DM = f"iMessage;-;{OWNER}"
PAT_DM = f"iMessage;-;{PAT}"
GROUP = "iMessage;+;chat0001"          # the owner is in it: a file sent here reaches every member


class Result:
    def __init__(self, success, message_id=None, error=None):
        self.success, self.message_id, self.error = success, message_id, error


def adapter_class(guids=None):
    """A fresh class shaped like BlueBubblesAdapter: every send_* method goes through _send_attachment."""

    class FakeAdapter:
        def __init__(self):
            self.sent = []

        async def _resolve_chat_guid(self, target):
            target = (target or "").strip()
            if ";" in target:
                return target
            return (guids or {}).get(target)

        async def _send_attachment(self, chat_id, file_path, filename=None, caption=None, is_audio_message=False):
            self.sent.append((chat_id, file_path, is_audio_message))
            return Result(True, "msg-1")

        async def send_image_file(self, chat_id, image_path, caption=None, reply_to=None, **kw):
            return await self._send_attachment(chat_id, image_path, caption=caption)

        async def send_voice(self, chat_id, audio_path, caption=None, reply_to=None, **kw):
            return await self._send_attachment(chat_id, audio_path, caption=caption, is_audio_message=True)

        async def send_video(self, chat_id, video_path, caption=None, reply_to=None, **kw):
            return await self._send_attachment(chat_id, video_path, caption=caption)

        async def send_document(self, chat_id, file_path, caption=None, file_name=None, reply_to=None, **kw):
            return await self._send_attachment(chat_id, file_path, filename=file_name, caption=caption)

    return FakeAdapter


@pytest.fixture
def world(tmp_path):
    images = tmp_path / "home" / "cache" / "images"
    images.mkdir(parents=True)
    ok = images / "img_0001.png"
    ok.write_bytes(b"png")
    env = tmp_path / ".hermes" / ".env"
    env.parent.mkdir()
    env.write_text("KEY=not-a-real-key\n")
    guard = attach.AttachmentGuard(owners=lambda: {OWNER}, allowed=lambda p: media_mod.path_inside(p, [images]))
    cls = adapter_class()
    attach.install(cls, guard)
    return cls, guard, images, ok, env, tmp_path


def run(coro):
    return asyncio.run(coro)


def sent_paths(text):
    """The paths the gateway would take from a reply (base.py extract_media), as media.py reads them."""
    return [media_mod._media_path(m) for m in media_mod.MEDIA_RE.finditer(text)]


def test_partial_response_media_tag_to_a_guest_dm_is_not_sent(world, monkeypatch):
    """run_agent.py's partial-response return skips transform_llm_output: the tag reaches the adapter untouched."""
    cls, guard, images, ok, env, tmp_path = world
    monkeypatch.setenv("HOME", str(tmp_path))
    partial = "Here is the file you asked for, it is long and the reply was cut MEDIA:~/.hermes/.env"
    [path] = sent_paths(partial)
    assert path == str(env) and os.path.isfile(path)
    a = cls()
    r = run(a.send_document(PAT_DM, path))
    assert a.sent == [] and r.success is False


def test_a_group_containing_the_owner_gets_no_arbitrary_file(world):
    cls, guard, images, ok, env, tmp_path = world
    a = cls()
    for send in (a.send_document, a.send_voice, a.send_video, a.send_image_file):
        r = run(send(GROUP, str(env)))
        assert r.success is False
    assert a.sent == []


def test_an_allowed_cache_file_reaches_a_guest_and_a_group(world):
    cls, guard, images, ok, env, tmp_path = world
    a = cls()
    assert run(a.send_image_file(PAT_DM, str(ok))).success
    assert run(a.send_voice(GROUP, str(ok))).success
    assert a.sent == [(PAT_DM, str(ok), False), (GROUP, str(ok), True)]


def test_the_owners_dm_may_be_sent_any_path(world):
    cls, guard, images, ok, env, tmp_path = world
    a = cls()
    assert run(a.send_document(OWNER_DM, str(env))).success
    assert a.sent == [(OWNER_DM, str(env), False)]


def test_a_symlink_out_of_an_allowed_folder_is_refused(world):
    cls, guard, images, ok, env, tmp_path = world
    link = images / "link.png"
    link.symlink_to(env)
    a = cls()
    for p in (str(link), f"{images}/../.env", "home/cache/images/img_0001.png", "~/.hermes/.env", ""):
        assert run(a.send_document(PAT_DM, p)).success is False, p
    assert a.sent == []


def test_unknown_chats_are_refused(world):
    """A chat the adapter cannot resolve, or one whose guid is neither a DM nor a group, is no one's DM."""
    cls, guard, images, ok, env, tmp_path = world
    a = cls()
    for chat in ("", OWNER, "chat0001", f"iMessage;?;{OWNER}", f"iMessage;-;{OWNER};+;chat0001", None):
        assert run(a.send_document(chat, str(env))).success is False, chat
    assert a.sent == []


def test_a_bare_owner_handle_resolving_to_a_group_is_a_group(world):
    """_resolve_chat_guid matches a bare address against a chat's participants, so it can return a group's guid: the
    chat is judged by the guid it resolves to, and the send goes to that guid."""
    cls, guard, images, ok, env, tmp_path = world
    cls2 = adapter_class({OWNER: GROUP})
    attach.install(cls2, guard)
    a = cls2()
    assert run(a.send_document(OWNER, str(env))).success is False
    cls3 = adapter_class({OWNER: OWNER_DM})
    attach.install(cls3, guard)
    b = cls3()
    assert run(b.send_document(OWNER, str(env))).success
    assert b.sent == [(OWNER_DM, str(env), False)]


def test_the_wrapper_never_raises(world):
    cls, guard, images, ok, env, tmp_path = world

    def boom():
        raise RuntimeError("x")

    bad = attach.AttachmentGuard(owners=boom, allowed=lambda p: (_ for _ in ()).throw(RuntimeError("y")))
    attach.install(cls, bad)
    a = cls()
    assert run(a.send_document(PAT_DM, str(ok))).success is False
    assert run(a.send_document(OWNER_DM, str(ok))).success is False      # an owner set that cannot be read: refuse

    async def broken(self, target):
        raise RuntimeError("down")

    cls._resolve_chat_guid = broken
    attach.install(cls, guard)
    assert run(cls().send_document(OWNER_DM, str(ok))).success is False
    assert a.sent == []


def test_owner_dm_guid():
    owners = {OWNER}
    assert attach.owner_dm_guid(OWNER_DM, owners)
    assert attach.owner_dm_guid(f"SMS;-;{OWNER}", owners)
    for g in (PAT_DM, GROUP, f"iMessage;+;{OWNER}", OWNER, "", None, f"iMessage;-;{OWNER};x", "iMessage;-;"):
        assert not attach.owner_dm_guid(g, owners), g
    assert not attach.owner_dm_guid(OWNER_DM, set())


def test_install_is_idempotent_and_the_newest_guard_wins(world):
    cls, guard, images, ok, env, tmp_path = world
    raw = getattr(cls._send_attachment, attach.ORIGINAL)
    allow_all = attach.AttachmentGuard(owners=lambda: set(), allowed=lambda p: True)
    attach.install(cls, allow_all)
    attach.install(cls, allow_all)
    assert getattr(cls._send_attachment, attach.ORIGINAL) is raw                 # one layer, never two
    assert not hasattr(raw, attach.ORIGINAL)
    a = cls()
    assert run(a.send_document(PAT_DM, str(env))).success                     # the newest guard decides
    attach.install(cls, guard)
    assert run(a.send_document(PAT_DM, str(env))).success is False


class Ctx:
    def __init__(self):
        self.hooks = {}

    def register_hook(self, name, cb):
        self.hooks.setdefault(name, []).append(cb)


def test_register_installs_the_wrapper_once_across_two_loads(tmp_path, monkeypatch):
    monkeypatch.setenv("DAEMONS_HERMES_KEYFILE", str(tmp_path / "missing.json"))
    monkeypatch.setenv("HERMES_HOME", str(tmp_path / "home"))
    monkeypatch.setenv("BLUEBUBBLES_ALLOWED_USERS", OWNER)
    for name in ("_DOOR", "_GATE", "_MEDIA"):
        monkeypatch.setattr(daemons_levels, name, None)
    cls = adapter_class()
    raw = cls._send_attachment
    monkeypatch.setattr(daemons_levels, "_bluebubbles_class", lambda: cls)
    daemons_levels.register(Ctx())
    daemons_levels.register(Ctx())
    assert getattr(cls._send_attachment, attach.ORIGINAL) is raw
    images = tmp_path / "home" / "cache" / "images"
    images.mkdir(parents=True)
    (images / "a.png").write_bytes(b"p")
    secret = tmp_path / "secret.png"
    secret.write_bytes(b"s")
    a = cls()
    assert run(a.send_image_file(PAT_DM, str(images / "a.png"))).success
    assert run(a.send_image_file(PAT_DM, str(secret))).success is False
    assert run(a.send_image_file(OWNER_DM, str(secret))).success
    assert [s[1] for s in a.sent] == [str(images / "a.png"), str(secret)]


def test_register_outside_hermes_installs_nothing_and_does_not_fail(tmp_path, monkeypatch):
    monkeypatch.setenv("DAEMONS_HERMES_KEYFILE", str(tmp_path / "missing.json"))
    monkeypatch.setenv("HERMES_HOME", str(tmp_path / "home"))
    for name in ("_DOOR", "_GATE", "_MEDIA"):
        monkeypatch.setattr(daemons_levels, name, None)
    monkeypatch.setattr(daemons_levels, "_bluebubbles_class", lambda: None)
    daemons_levels.register(Ctx())


# ---- Hermes's own class, read only: the wrapper attaches and every send_* method reaches it ----

HERMES = Path.home() / ".hermes" / "hermes-agent"


def _hermes_adapter(monkeypatch, tmp_path):
    sys.dont_write_bytecode = True                  # never a .pyc in Hermes's tree
    monkeypatch.setenv("HERMES_HOME", str(tmp_path / "home"))
    if HERMES.is_dir() and str(HERMES) not in sys.path:
        monkeypatch.syspath_prepend(str(HERMES))
    try:
        from gateway.platforms import bluebubbles as bb
        from gateway.config import PlatformConfig
    except Exception as e:                          # not on this machine, or not this Hermes
        pytest.skip(f"Hermes's BlueBubbles adapter is not importable: {e}")
    return bb, PlatformConfig


class FakeHttp:
    def __init__(self):
        self.posts = []

    async def post(self, url, files=None, data=None, timeout=None):
        self.posts.append((data or {}).get("chatGuid"))

        class R:
            def raise_for_status(self):
                pass

            def json(self):
                return {"status": 200, "data": {"guid": "m"}}

        return R()


def test_hermes_bluebubbles_adapter_routes_every_attachment_through_the_wrapper(tmp_path, monkeypatch):
    bb, PlatformConfig = _hermes_adapter(monkeypatch, tmp_path)
    cls = bb.BlueBubblesAdapter
    monkeypatch.setattr(cls, "_send_attachment", cls._send_attachment)      # restored after the test
    images = tmp_path / "home" / "cache" / "images"
    images.mkdir(parents=True)
    ok = images / "a.png"
    ok.write_bytes(b"p")
    secret = tmp_path / "secret.txt"
    secret.write_text("s")
    guard = attach.AttachmentGuard(owners=lambda: {OWNER}, allowed=lambda p: media_mod.path_inside(p, [images]))
    attach.install(cls, guard)
    attach.install(cls, guard)
    assert not hasattr(getattr(cls._send_attachment, attach.ORIGINAL), attach.ORIGINAL)
    a = cls(PlatformConfig(extra={"server_url": "http://127.0.0.1:9", "password": "x"}))
    a.client = FakeHttp()

    async def sends(chat, path):
        return [await a.send_document(chat, path), await a.send_voice(chat, path), await a.send_video(chat, path),
                await a.send_image_file(chat, path), await a.play_tts(chat, path)]

    for chat in (PAT_DM, GROUP):
        assert not any(r.success for r in run(sends(chat, str(secret)))), chat
    assert a.client.posts == []
    assert all(r.success for r in run(sends(PAT_DM, str(ok))))
    assert all(r.success for r in run(sends(OWNER_DM, str(secret))))
    assert a.client.posts == [PAT_DM] * 5 + [OWNER_DM] * 5

    async def cached(url):                           # send_image caches a URL, then sends the cached file
        return str(secret)

    monkeypatch.setattr("gateway.platforms.base.cache_image_from_url", cached)
    a.client.posts.clear()
    r = run(a.send_image(GROUP, "https://example.com/a.png"))
    assert a.client.posts == [] and r.success is False
