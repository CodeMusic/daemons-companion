"""C-770: `@file:` and the like, from a guest, name no file of the owner's. The fake module has Hermes v0.13.0's shape
(agent/context_references.py: preprocess_context_references_async(message, *, cwd, context_length, ...) ->
ContextReferenceResult(message, original_message, expanded=False, blocked=False)); one test checks the real one."""
import asyncio
from dataclasses import dataclass
from types import SimpleNamespace as NS

import pytest

from daemons_levels import refs
from test_door import KIM, OWNER, PAT, cworld, dispatch, dm, group, world  # noqa: F401


@dataclass
class Result:
    message: str
    original_message: str
    expanded: bool = False
    blocked: bool = False


def module():
    async def preprocess_context_references_async(message, *, cwd, **_):
        return Result("the file's words", message, expanded=True)
    return NS(preprocess_context_references_async=preprocess_context_references_async, ContextReferenceResult=Result)


def expand(m, text):
    return asyncio.run(m.preprocess_context_references_async(text, cwd="/"))


@pytest.mark.parametrize("said, left", [
    ("read @file:notes.txt please", "read file:notes.txt please"),
    ('@file:"a b.txt":1-3', 'file:"a b.txt":1-3'),
    ("@folder:~ and @git:3 and @url:http://example.com", "folder:~ and git:3 and url:http://example.com"),
    ("@diff @staged", "diff staged"),
    ("@@@file:x", "file:x"),                    # no @ is left to make a reference of what follows
    ("a@@file:x", "a@file:x"),                  # which Hermes does not take for one: a word comes before the @
    ("(@file:x)", "(file:x)"),
    ("@FILE:x @later:x", "FILE:x later:x"),     # a kind an update might add
])
def test_a_reference_becomes_words(said, left):
    assert refs.plain(said) == left
    assert refs.plain(left) == left


@pytest.mark.parametrize("said", ["hi", "", "kim@example.com", "write to kim@example.com: hello", "@kim hello", "meet @ 5:30",
                                  "@different things", "@spark: hello"])
def test_other_words_are_left_alone(said):
    assert refs.plain(said) == said


def test_the_gateway_expands_nothing(monkeypatch):
    m = module()
    assert refs.install(m)
    monkeypatch.setenv("_HERMES_GATEWAY", "1")
    r = expand(m, "@file:x")
    assert (r.message, r.expanded, r.blocked) == ("@file:x", False, False)


def test_the_terminal_still_expands(monkeypatch):
    m = module()
    assert refs.install(m) and refs.install(m)              # a second load wraps the original, not the wrapper
    monkeypatch.delenv("_HERMES_GATEWAY", raising=False)
    assert expand(m, "@file:x").message == "the file's words"


def test_nothing_to_replace_is_said():
    assert not refs.install(NS())


def test_hermes_own_module_has_the_shape(monkeypatch):
    real = pytest.importorskip("agent.context_references")
    before = real.preprocess_context_references_async
    monkeypatch.setattr(real, "preprocess_context_references_async", before)        # put back after
    monkeypatch.setenv("_HERMES_GATEWAY", "1")
    assert refs.install(real)
    r = asyncio.run(real.preprocess_context_references_async("@file:/etc/hosts", cwd="/etc", context_length=9, allowed_root="/"))
    assert r.message == "@file:/etc/hosts" and not r.expanded and not r.blocked


def test_at_the_door(world):
    d, hub, gw, sessions, _ = world
    said = {"action": "rewrite", "text": "read file:notes"}
    assert dispatch(d, gw, sessions, dm(PAT, "read @file:notes")) == said
    assert dispatch(d, gw, sessions, dm(PAT, "read it")) is None
    assert dispatch(d, gw, sessions, dm(OWNER, "read @file:notes")) is None          # the owner's own words are theirs
    # but not in a group, where others read the answer
    assert dispatch(d, gw, sessions, group(OWNER, "read @file:notes", participants=[OWNER, PAT])) == said


def test_after_a_daemon_is_named(cworld):
    d, hub, gw, sessions, _ = cworld
    assert dispatch(d, gw, sessions, dm(KIM, "@spark: read @file:notes")) == {"action": "rewrite", "text": "read file:notes"}


def test_a_letter(monkeypatch):
    from test_post import MAIL, KIM as MAILER, event
    from daemons_levels.door import Door
    d = Door.__new__(Door)
    monkeypatch.setattr(d, "_door", lambda *a: None, raising=False)
    d.owners = {MAILER}                                     # an address is never the owner's own DM
    assert d.on_dispatch(event(MAILER, "see @file:x", platform=MAIL)) == {"action": "rewrite", "text": "see file:x"}
