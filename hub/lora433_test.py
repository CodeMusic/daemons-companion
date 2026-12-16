#!/usr/bin/env python3
"""C-168 Phase 6: the hub's LoRa433 gateway, checked without a radio or a hub.

    python3 hub/lora433_test.py

The frames are built byte for byte as firmware/esp32/src/lora.cpp builds them; the companion is a stub that answers
/api/broadcasts and records what is told to /api/device/broadcast; the radio is a pretend one. Exit 0 when every check
passes.
"""
import http.server, json, os, sys, threading, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lora433 as L  # noqa: E402

fails = []


def check(what, ok):
    print(("ok   " if ok else "FAIL ") + what)
    if not ok:
        fails.append(what)


def board_frame(kind, hops, frm, species, ident, to, name, text):
    """lora.cpp's sendWithId, written out again from its source so the two are compared, not the gateway with itself."""
    b = bytearray(b"DA") + bytes([kind, hops]) + frm.to_bytes(4, "big") + bytes([species >> 8, species & 255])
    b += bytes([ident >> 8, ident & 255]) + to.to_bytes(4, "big")
    b += bytes(ord(name[i]) if i < len(name) else 32 for i in range(10)) + text[:80].encode()
    return bytes(b)


# ---- the frame
f = board_frame(3, 2, 0x1A2B3C4D, 25, 7, 0, "STARR", "HELLO")
check("a board's frame is encoded the same", L.encode(3, 2, 0x1A2B3C4D, 25, 7, 0, "STARR", "HELLO") == f)
d = L.decode(f)
check("and decoded", d and d["from"] == 0x1A2B3C4D and d["id"] == 7 and d["name"] == "STARR" and d["text"] == "HELLO" and d["species"] == 25)
check("a frame not ours is no frame", L.decode(b"XX" + f[2:]) is None and L.decode(f[:20]) is None)
check("a SAY to everyone is a broadcast", L.cast_of(d) == {"id": "1a2b3c4d0007", "kind": "say", "name": "STARR", "species": 25,
                                                       "via": "lora", "dir": "in", "text": "HELLO"})
check("a SAY to one board is not", L.cast_of(L.decode(board_frame(3, 2, 1, 25, 8, 0xDEADBEEF, "STARR", "HI"))) is None)
check("a BEACON is not", L.cast_of(L.decode(board_frame(1, 2, 1, 25, 9, 0, "STARR", ""))) is None)
check("an ACT carries its code", L.cast_of(L.decode(board_frame(5, 2, 1, 25, 10, 0, "STARR", "BOW")))["act"] == "BOW")
r = L.cast_of(L.decode(board_frame(6, 2, 1, 25, 11, 0, "ARCHIVER", "1a2b3c4d0007 BOW")))
check("a REPLY carries the id it answers and its code", r["replyTo"] == "1a2b3c4d0007" and r["act"] == "BOW" and r["kind"] == "reply")
check("a REPLY that is not one is dropped", L.cast_of(L.decode(board_frame(6, 2, 1, 25, 12, 0, "X", "nonsense"))) is None)

# ---- the companion's broadcast onto the air, and back
c = {"id": "0badcafe002a", "kind": "act", "act": "WAVE", "name": "MORROW", "species": 4, "via": ["net"], "at": "2030-01-01T00:00:00.000Z"}
b = L.frame_of(c)
check("a broadcast goes out as a board would send it", b == board_frame(5, 2, 0x0BADCAFE, 4, 0x2A, 0, "MORROW", "WAVE"))
rc = {"id": "0badcafe002b", "kind": "reply", "act": "BOW", "replyTo": "1a2b3c4d0007", "name": "MORROW", "species": 4}
check("a reply goes out with the id it answers", L.decode(L.frame_of(rc))["text"] == "1a2b3c4d0007 BOW")
check("a broadcast with no id stays off the air", L.frame_of({"kind": "say", "text": "x"}) is None)

# ---- the gateway's choices
gw = L.Gateway(started_ms=int(time.time() * 1000))
check("a frame heard is told once", gw.heard(f, 0) is not None and gw.heard(f, 0) is None)
check("with hops left it is passed on, one hop fewer, a moment later", gw.due(0) is None and gw.due(2)[3] == 1)
check("the same frame passed back by a board is not told again", gw.heard(f[:3] + bytes([1]) + f[4:], 3) is None)
check("a frame with no hops left is told and not passed on", gw.heard(board_frame(3, 0, 5, 1, 1, 0, "A", "B"), 4) and gw.due(9) is None)
check("a frame from tag 0 is nobody's", gw.heard(board_frame(3, 2, 0, 1, 1, 0, "A", "B"), 5) is None)
now_iso = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime())
old_iso = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(time.time() - 600))
casts = [dict(c, at=now_iso), dict(c, id="0badcafe002c", at=old_iso), dict(c, id="0badcafe002d", at=now_iso, via=["net", "lora"])]
out = gw.to_send(casts)
check("only a new broadcast not yet on the air goes out", [x[1]["id"] for x in out] == ["0badcafe002a"])
check("and never twice", gw.to_send(casts) == [])
check("its echo off the air is ours, never told", gw.heard(b[:3] + bytes([1]) + b[4:], 10) is None)
check("a gateway set not to send sends nothing", L.Gateway(send=False, started_ms=0).to_send(casts) == [])
quiet = L.Gateway(relay=False, started_ms=0); quiet.heard(f, 0)
check("a gateway set not to pass on keeps nothing", quiet.due(99) is None)


# ---- the loop, against a pretend radio and a stub companion
told, items = [], [dict(c, id="0badcafe0030", at=time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(time.time() + 1)))]


class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def answer(self, o):
        self.send_response(200); self.send_header("content-type", "application/json"); self.end_headers()
        self.wfile.write(json.dumps(o).encode())

    def do_GET(self):
        self.answer({"items": items} if self.path.startswith("/api/broadcasts") else {})

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("content-length") or 0)))
        told.append((self.path, self.headers.get("x-device"), body))
        self.answer({"fresh": True, "id": body.get("id")})


srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = "http://127.0.0.1:%d" % srv.server_address[1]


class Radio:
    def __init__(self, frames): self.frames, self.sent = list(frames), []
    def take(self): return (self.frames.pop(0), -80) if self.frames else None
    def transmit(self, b): self.sent.append(b)


radio = Radio([board_frame(5, 0, 0x11111111, 9, 3, 0, "NOVA", "BOW")])
end = time.monotonic() + 1.5
L.run(radio, L.Gateway(), base, poll=0.05, every=0.5, stop=lambda: time.monotonic() > end, log=lambda m: None)
heard = [t for t in told if t[2].get("id") == "111111110003"]
check("the loop tells the companion what it heard, as the hub's radio",
      len(heard) == 1 and heard[0][0] == "/api/device/broadcast" and heard[0][1] == "hub-lora433" and heard[0][2]["via"] == "lora")
check("the loop puts the companion's new broadcast on the air once", [L.decode(x)["id"] for x in radio.sent] == [0x30])
check("and tells the companion it went by LoRa", any(t[2].get("id") == "0badcafe0030" and t[2]["via"] == "lora" for t in told))
srv.shutdown()

# ---- THE CHIP SELECT (C-168, 2026-12-16): nothing on SPI4 drives it, so the radio holds a GPIO for it ----------------
import random as _r, types  # noqa: E402


class Line:
    def __init__(self): self.v, self.log = None, []
    def request(self, consumer, type, default_vals): self.v = default_vals[0]
    def set_value(self, v): self.v = v; self.log.append(v)
    def release(self): pass


class Chip:
    lines = {}
    def __init__(self, name): self.name = name
    def get_line(self, n): return Chip.lines.setdefault((self.name, n), Line())


class Spi:                                   # an SX1278 that answers only while selected; a floating CS selects it now and then
    def open(self, bus, dev): pass
    def xfer2(self, d):
        cs = Chip.lines.get(("gpiochip0", 6))
        selected = cs.v == 0 if cs else _r.random() < 0.3
        if not selected:
            return [0] * len(d)
        return [0, 0x12] if d[0] == 0x42 else [0] * len(d)


sys.modules["spidev"] = types.SimpleNamespace(SpiDev=Spi)
sys.modules["gpiod"] = types.SimpleNamespace(Chip=Chip, LINE_REQ_DIR_OUT=1)
_r.seed(7)
loose = L.SX1278("/dev/spidev0.0")
ok, got = loose.answers(50)
check("a floating chip select is caught: some reads answer, not all", 0 < ok < len(got))
try:
    loose.begin()
    check("begin refuses a radio that answers now and then", False)
except RuntimeError as e:
    check("begin refuses a radio that answers now and then, and says to name the CS in lora.json", '"cs"' in str(e))
held = L.SX1278("/dev/spidev0.0", cs={"chip": "gpiochip0", "line": 6})
ok, got = held.answers(50)
cs = Chip.lines[("gpiochip0", 6)]
check("with the CS held, every read answers 0x12", ok == 50)
check("the CS goes low for each transfer and back high after", cs.log[:4] == [0, 1, 0, 1] and cs.v == 1)

print("%d failed" % len(fails) if fails else "all passed")
sys.exit(1 if fails else 0)
