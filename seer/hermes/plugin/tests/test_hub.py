import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlparse

import pytest

from daemons_levels.hub import Hub, load_config

LEVEL_FRIEND = {"id": "friend", "name": "Friend", "tools": "creative", "memory": False, "notifyNewDaemon": False,
                "canSwitchDaemon": False, "dailyLimit": 20, "web": False, "unknownReply": ""}
LEVEL_GUEST = dict(LEVEL_FRIEND, id="guest", name="Guest", tools="chat")


class Stub:
    def __init__(self):
        self.up = True
        self.calls = []          # (method, path, query, auth, body)
        self.who_answer = lambda q: {"known": True, "level": LEVEL_FRIEND, "person": {"id": "p1", "name": "Pat"},
                                     "pool": "p", "form": "f"}
        stub = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def _do(self, method):
                n = int(self.headers.get("content-length") or 0)
                body = json.loads(self.rfile.read(n)) if n else None
                u = urlparse(self.path)
                q = {k: v[0] for k, v in parse_qs(u.query).items()}
                stub.calls.append((method, u.path, q, self.headers.get("authorization"), body))
                if not stub.up:
                    self.send_response(503); self.end_headers(); return
                if u.path == "/api/hermes/who":
                    out = stub.who_answer(q)
                elif u.path == "/api/hermes/state":
                    out = {"version": 3, "types": [LEVEL_FRIEND], "people": [], "requests": []}
                else:
                    out = {"ok": True}
                data = json.dumps(out).encode()
                self.send_response(200); self.send_header("content-type", "application/json")
                self.send_header("content-length", str(len(data))); self.end_headers(); self.wfile.write(data)

            do_GET = lambda self: self._do("GET")
            do_POST = lambda self: self._do("POST")

        self.server = HTTPServer(("127.0.0.1", 0), H)
        self.url = f"http://127.0.0.1:{self.server.server_port}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown(); self.server.server_close()


class Clock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


@pytest.fixture
def stub():
    s = Stub()
    yield s
    s.close()


def make(stub, clock=None, **kw):
    return Hub(stub.url, "test-key", clock=clock or Clock(), **kw)


def test_sends_bearer_key_and_query(stub):
    h = make(stub)
    r = h.who("+1 555 0101", "chat-a", ["+1 555 0102", "+1 555 0103"])
    assert r["level"]["tools"] == "creative"
    _, path, q, auth, _ = stub.calls[0]
    assert path == "/api/hermes/who" and auth == "Bearer test-key"
    assert q == {"handle": "+1 555 0101", "chat": "chat-a", "members": "+1 555 0102,+1 555 0103"}


def test_hub_caches_60s(stub):
    clock = Clock(); h = make(stub, clock)
    h.who("a", "c"); h.who("a", "c")
    assert len(stub.calls) == 1
    clock.t += 59
    h.who("a", "c")
    assert len(stub.calls) == 1
    clock.t += 2
    h.who("a", "c")
    assert len(stub.calls) == 2
    h.who("b", "c")                       # a different handle is a different question
    assert len(stub.calls) == 3


def test_hub_returns_none_when_stale(stub):
    clock = Clock(); h = make(stub, clock)
    assert h.who("a", "c")["known"] is True
    stub.up = False
    clock.t += 61
    assert h.who("a", "c")["level"]["tools"] == "creative"      # hub down, but the answer is still young
    clock.t += 600
    assert h.who("a", "c") is None                               # too old: fail closed


def test_never_answered_and_down_is_none(stub):
    stub.up = False
    assert make(stub).who("a", "c") is None


def test_unreachable_server_is_none():
    h = Hub("http://127.0.0.1:9", "k", clock=Clock(), timeout=0.5)
    assert h.who("a", "c") is None and h.state() is None and not h.reachable()


def test_group_takes_lowest_level(stub):
    # the hub decides the level for a group; the plugin only passes the members through and returns its answer
    stub.who_answer = lambda q: ({"known": True, "level": LEVEL_GUEST, "person": None, "pool": "g", "form": "f"}
                                 if q.get("members") else
                                 {"known": True, "level": LEVEL_FRIEND, "person": None, "pool": "p", "form": "f"})
    h = make(stub)
    assert h.who("a", "grp", ["b", "c"])["level"]["tools"] == "chat"
    assert h.who("a", "dm")["level"]["tools"] == "creative"
    assert stub.calls[0][2]["members"] == "b,c"


def test_unknown_person_returns_the_hubs_answer(stub):
    stub.who_answer = lambda q: {"known": False, "level": None, "person": None, "pool": "p", "form": "f"}
    r = make(stub).who("a", "c")
    assert r["known"] is False and r["level"] is None


def test_state_and_reachable(stub):
    h = make(stub)
    assert h.state()["version"] == 3
    assert h.reachable()
    stub.up = False
    assert h.state() is None and not h.reachable()


def test_hold_posts_request_and_swallows_failure(stub):
    h = make(stub)
    h.hold("+1 555 0101", "hello?")
    m, path, _, auth, body = stub.calls[-1]
    assert (m, path, auth, body) == ("POST", "/api/hermes/request", "Bearer test-key",
                                     {"handle": "+1 555 0101", "text": "hello?"})
    stub.up = False
    h.hold("x", "y")                       # must not raise


def test_load_config_reads_injected_file(tmp_path):
    p = tmp_path / "c.json"
    p.write_text(json.dumps({"token": "tok", "hub": "http://example.test:1/"}))
    assert load_config(p, env={}) == ("http://example.test:1", "tok")
    assert load_config(p, env={"DAEMONS_HUB": "http://env.test:2"}) == ("http://env.test:2", "tok")
    assert load_config(tmp_path / "missing.json", env={}) is None
    p.write_text("not json")
    assert load_config(p, env={}) is None


# ---- Task 4: the door and the sync thread share one Hub

def test_hold_returns_the_hubs_request(stub):
    r = make(stub).hold("+1 555 0101", "hello?")
    assert r == {"ok": True}                      # the hub's answer (a real hub: {hash, shown, count, ...})
    stub.up = False
    assert make(stub).hold("x", "y") is None


def test_forget_drops_every_cached_answer(stub):
    h = make(stub)
    h.who("a", "c"); h.who("b", "c")
    h.forget()
    h.who("a", "c")
    assert len(stub.calls) == 3


def test_who_cache_is_capped(stub):
    clock = Clock(); h = make(stub, clock, max_cached=4)
    for i in range(10):
        h.who(f"h{i}", "c")
    assert len(h._who) == 4
    assert ("h9", "c", ()) in h._who and ("h0", "c", ()) not in h._who     # the oldest go first


def test_who_cache_is_safe_across_threads():
    # the gateway loop and the sync thread share one Hub: many threads at once must neither raise nor overfill
    h = Hub("http://unused.test", "k", clock=Clock(), max_cached=50)
    h._call = lambda method, path, body=None, timeout=None: {"known": True, "level": LEVEL_FRIEND}
    errors = []

    def run(n):
        try:
            for i in range(300):
                h.who(f"t{n}-{i % 80}", "c")
                if i % 50 == 0:
                    h.forget()
        except Exception as e:                        # pragma: no cover - the failure being looked for
            errors.append(e)

    ts = [threading.Thread(target=run, args=(n,)) for n in range(8)]
    [t.start() for t in ts]; [t.join() for t in ts]
    assert not errors and len(h._who) <= 50


# ---- review fix: the dispatch path must not hold the gateway's loop

def test_who_takes_a_shorter_timeout_for_one_call():
    h = Hub("http://unused.test", "k", clock=Clock(), timeout=5.0)
    seen = []
    h._call = lambda method, path, body=None, timeout=None: seen.append(timeout) or {"known": True, "level": LEVEL_FRIEND}
    h.who("a", "c", timeout=1.0)
    h.state()
    assert seen == [1.0, None]                   # None: the Hub's own 5 s


def test_cached_answers_without_calling(stub):
    clock = Clock(); h = make(stub, clock)
    assert h.cached("a", "c") is None and stub.calls == []
    h.who("a", "c")
    clock.t += 300
    assert h.cached("a", "c")["known"] is True and len(stub.calls) == 1
    clock.t += 301
    assert h.cached("a", "c") is None            # past stale_after: fail closed, as who does


def test_ask_says_when_the_call_failed_even_with_a_stale_answer(stub):
    clock = Clock(); h = make(stub, clock)
    assert h.ask("a", "c") == (h.who("a", "c"), True)          # answered (the second from the young cache)
    clock.t += 30
    assert h.ask("a", "c")[1] is True                          # inside the TTL: no call, nothing failed
    stub.up = False
    clock.t += 61
    w, fresh = h.ask("a", "c")
    assert w["known"] is True and fresh is False               # the stale answer served, and the failure told
    clock.t += 600
    assert h.ask("a", "c") == (None, False)


def test_forget_handle_drops_only_that_handles_answers(stub):
    """Final review I4: a handle the hub now knows loses its cached answers -- as sender or as a group's member."""
    h = make(stub)
    h.who("a", "c"); h.who("b", "c"); h.who("b", "g", ["b", "a"]); h.who("b", "g2", ["b", "d"])
    h.forget_handle("a")
    assert h.cached("a", "c") is None and h.cached("b", "g", ["b", "a"]) is None
    assert h.cached("b", "c") is not None and h.cached("b", "g2", ["b", "d"]) is not None


# ---- C-748: daemons(), card(), set_form() -- answered through a fake _call, the clock injected

class Clk:
    t = 0.0

    def __call__(self):
        return self.t


def fake(answers):
    clock = Clk()
    h = Hub("http://x", "k", clock=clock)
    h.calls = []

    def _call(method, path, body=None, timeout=None):
        h.calls.append((method, path, body))
        a = answers(path) if callable(answers) else answers
        return a
    h._call = _call
    return h, clock


def test_daemons_cached_60s_filtered_and_stale_fallback():
    state = {"v": {"daemons": [{"species": 3, "name": "ROVERBYTE"}, {"species": "x", "name": "bad"}, {"name": "n"}]}}
    h, clock = fake(lambda p: state["v"])
    assert h.daemons() == [{"species": 3, "name": "ROVERBYTE"}]
    clock.t = 59
    h.daemons()
    assert len(h.calls) == 1                                      # inside the ttl: cached
    clock.t = 61
    state["v"] = None                                             # hub down: the older list serves (< stale_after)
    assert h.daemons() == [{"species": 3, "name": "ROVERBYTE"}] and len(h.calls) == 2
    clock.t = 700
    assert h.daemons() is None                                    # too old


def test_card_cached_10_min_and_evicts_at_64():
    h, clock = fake({"species": 25, "name": "SPARK"})
    assert h.card(25)["name"] == "SPARK"
    clock.t = 599
    h.card(25)
    assert len(h.calls) == 1
    clock.t = 601
    h.card(25)
    assert len(h.calls) == 2
    h, clock = fake({"species": 1, "name": "N"})
    for n in range(70):
        h.card(n)
    assert len(h._cards) == 64 and 0 not in h._cards and 69 in h._cards


def test_card_none_when_unreachable_or_nameless():
    h, _ = fake(None)
    assert h.card(25) is None
    h, _ = fake({"error": "no"})
    assert h.card(25) is None


def test_set_form_posts_and_rejects_non_int():
    h, _ = fake({"form": 25})
    assert h.set_form("c", 25) == 25 and h.calls[0] == ("POST", "/api/hermes/form", {"chat": "c", "species": 25})
    h.set_form("c", None)
    assert h.calls[1][2] == {"chat": "c", "species": None}
    for bad in ({"form": True}, {"form": None}, {"form": "3"}, {}, None):
        h, _ = fake(bad)
        assert h.set_form("c", 25) is None


# ---- C-748 / C-749, Task 6: put_form, speak, art, song, set_notify -- through a fake _call / _fetch

def fetching(answer):
    """A Hub whose _fetch answers (status, bytes) from `answer(path)`; _call is built on it, as in Hub."""
    h = Hub("http://x", "k", clock=Clk())
    h.calls = []

    def _fetch(method, path, body=None, timeout=None):
        h.calls.append((method, path, body, timeout))
        return answer(path) if callable(answer) else answer
    h._fetch = _fetch
    return h


def test_put_form_tells_refused_from_down():
    h = fetching((200, b'{"form": 25}'))
    assert h.put_form("c", 25, timeout=1.0) == (25, False)
    assert h.calls[0] == ("POST", "/api/hermes/form", {"chat": "c", "species": 25}, 1.0)
    assert fetching((409, b'{"error": "no"}')).put_form("c", 25) == (None, True)       # not sent: refused
    assert fetching((None, None)).put_form("c", 25) == (None, False)                   # unreachable
    assert fetching((502, b"")).put_form("c", 25) == (None, False)                     # the hub failed
    assert fetching((200, b"not json")).put_form("c", 25) == (None, False)
    assert fetching((200, b'{"form": true}')).put_form("c", 25) == (None, False)


def test_speak_posts_and_checks_the_audio():
    h, _ = fake({"mime": "audio/mp4", "audioBase64": "AAAA"})
    assert h.speak(25, "hello") == {"mime": "audio/mp4", "audioBase64": "AAAA"}
    assert h.calls[0] == ("POST", "/api/hermes/speak", {"species": 25, "text": "hello"})
    h.speak(25, "{hi}", own=True)
    assert h.calls[1][2] == {"species": 25, "text": "{hi}", "own": True}
    for bad in (None, {"mime": "audio/ogg", "audioBase64": "AAAA"}, {"mime": "audio/wav", "audioBase64": ""}, {}):
        h, _ = fake(bad)
        assert h.speak(25, "hello") is None


def test_art_is_png_bytes_or_none():
    png = b"\x89PNG\r\n\x1a\n" + b"rest"
    h = fetching((200, png))
    assert h.art(25) == png and h.calls[0][:2] == ("GET", "/api/hermes/art?species=25")
    assert fetching((200, b"<html>")).art(25) is None
    assert fetching((404, b'{"error": "no art"}')).art(25) is None
    assert fetching((None, None)).art(25) is None


def test_song_needs_audio_and_a_share():
    ok = {"mime": "audio/wav", "audioBase64": "AAAA", "share": 0.5, "stage": 2}
    h, _ = fake(ok)
    assert h.song(25) == ok and h.calls[0][:2] == ("GET", "/api/hermes/song?species=25")
    for bad in (None, dict(ok, share=None), dict(ok, share=True), dict(ok, mime="text/plain")):
        h, _ = fake(bad)
        assert h.song(25) is None


def test_set_notify_posts_and_answers_whether_taken():
    h, _ = fake({"ok": True})
    assert h.set_notify("+15550111", False) is True
    assert h.calls[0] == ("POST", "/api/hermes/notify", {"handle": "+15550111", "on": False})
    assert fake(None)[0].set_notify("+15550111", False) is False
    assert fake({"error": "x"})[0].set_notify("+15550111", False) is False


def test_http_errors_reach_fetch_with_their_status(stub):
    h = make(stub)
    stub.up = False
    assert h._fetch("GET", "/api/hermes/state")[0] == 503
    assert h._call("GET", "/api/hermes/state") is None
    h2 = Hub("http://127.0.0.1:9", "k", timeout=0.5)
    assert h2._fetch("GET", "/api/hermes/state") == (None, None)


def test_notify_list_reads_people_and_fails_to_none():
    h = fetching((200, b'{"people": [{"hashes": ["a", 5], "on": true}, {"hashes": ["b"], "on": false}, 3]}'))
    assert h.notify_list(timeout=1.0) == [{"hashes": ["a"], "on": True}, {"hashes": ["b"], "on": False}]
    assert h.calls[0][:2] == ("GET", "/api/hermes/notify")
    assert fetching((None, None)).notify_list() is None
    assert fetching((200, b'{"error": "x"}')).notify_list() is None
