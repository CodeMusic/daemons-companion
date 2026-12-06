"""C-750, Task 7: a text, sprite attached, when a new daemon can be channelled. A fake hub and adapter; only +1 555 01xx
handles (here: hub hashes and DM chat ids)."""
import asyncio
import json

from daemons_levels.notify import Notifier

PNG = b"\x89PNG\r\n\x1a\nsprite"
ROWS = [{"species": 3, "name": "ROVERBYTE"}, {"species": 4, "name": "ROVERCUB"}]
NEW = ROWS + [{"species": 25, "name": "SPARK"}]
CHATS = {"h1": "iMessage;-;+15550111", "h2": "iMessage;-;+15550112"}


class FakeHub:
    def __init__(self, rows):
        self.rows, self.up = rows, True
        self.people = [{"hashes": ["h1"], "on": True}, {"hashes": ["h2"], "on": False}]

    def daemons(self, timeout=None):
        return self.rows if self.up else None

    def notify_list(self, timeout=None):
        return self.people if self.up else None

    def art(self, species, timeout=None):
        return PNG


class Adapter:
    def __init__(self):
        self.sent = []

    async def send(self, chat, text, **k):
        self.sent.append(("text", chat, text))

    async def send_image_file(self, chat, path, **k):
        self.sent.append(("image", chat, path))


def make(tmp_path, hub, clock=None):
    t = [0.0]
    n = Notifier(hub, tmp_path / "notify.json", clock=clock or (lambda: t[0]), home=tmp_path)
    return n, t


def run(n, adapter, chats=CHATS):
    return asyncio.run(n.run(adapter, chats))


def test_first_run_primes_and_sends_nothing(tmp_path):
    hub, a = FakeHub(ROWS), Adapter()
    n, _ = make(tmp_path, hub)
    assert run(n, a) == 0 and a.sent == []
    d = json.loads((tmp_path / "notify.json").read_text())
    assert d["primed"] is True and sorted(d["seen"]) == [3, 4]


def test_new_species_texts_people_with_notify_on(tmp_path):
    hub, a = FakeHub(ROWS), Adapter()
    n, t = make(tmp_path, hub)
    run(n, a)
    hub.rows = NEW
    t[0] = 300
    assert run(n, a) == 1
    kinds = [(k, c) for k, c, _ in a.sent]
    assert kinds == [("image", CHATS["h1"]), ("text", CHATS["h1"])]
    assert a.sent[1][2] == "SPARK has come through — text 'become spark'"
    assert a.sent[0][2].endswith(".png") and "image_cache" in a.sent[0][2]
    t[0] = 600
    assert run(n, a) == 0 and len(a.sent) == 2        # never twice for one species


def test_no_dm_chat_no_text(tmp_path):
    hub, a = FakeHub(ROWS), Adapter()
    n, t = make(tmp_path, hub)
    run(n, a)
    hub.rows = NEW
    assert run(n, a, {}) == 0 and a.sent == []


def test_hub_down_sends_nothing_and_keeps_seen(tmp_path):
    hub, a = FakeHub(ROWS), Adapter()
    n, t = make(tmp_path, hub)
    run(n, a)
    hub.rows = NEW
    hub.up = False
    assert run(n, a) == 0 and a.sent == []
    hub.up = True                                    # notify list down only: still retried later
    hub.people, real = None, hub.notify_list
    hub.notify_list = lambda timeout=None: None
    assert run(n, a) == 0 and a.sent == []
    hub.notify_list = real
    hub.people = [{"hashes": ["h1"], "on": True}]
    assert run(n, a) == 1


def test_seen_survives_restart(tmp_path):
    hub, a = FakeHub(ROWS), Adapter()
    n, _ = make(tmp_path, hub)
    run(n, a)
    hub.rows = NEW
    run(n, a)
    n2, _ = make(tmp_path, hub)
    assert run(n2, a) == 0 and len(a.sent) == 2


def test_due_every_300_s(tmp_path):
    hub, a = FakeHub(ROWS), Adapter()
    n, t = make(tmp_path, hub)
    assert n.due()
    run(n, a)
    assert not n.due()
    t[0] = 299
    assert not n.due()
    t[0] = 300
    assert n.due()
