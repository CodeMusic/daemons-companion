#!/usr/bin/env python3
"""C-168 Phase 6: the hub's LoRa433 -- a gateway between the boards' radio and the companion's broadcasts (C-134).

    python3 hub/lora433.py                 # what the hub's unit runs (daemons-companion-lora.service)
    python3 hub/lora433.py --probe         # is the module there? its version register, and nothing sent
    python3 hub/lora433.py --listen 60     # hear for a minute and print each frame; tell no one, send nothing

THE MODULE is M5Stack's LoRa433 v1.1, a Ra-02 (an SX1278), on the hub's SPI4 (/dev/spidev0.0; docs/HUB.md, Phase 0:
no overlay needed). NOTHING ON THE BUS DRIVES ITS CHIP SELECT: SPI4 has no cs-gpios, the kernel's spi-stm32 never drives
the NSS pin in master mode (it sets SSM), and the CoreMP135's M5-Bus has no NSS pin anyway. So the module's CS switch
is set to a plain GPIO of the M5-Bus (pin 21, PA6, or pin 23, PA5; never pin 20, which is I2C2's clock here) and this
program holds that line low around every transfer: lora.json's "cs". Without it the CS floats and the chip answers
only now and then (C-168, 2026-12-16: version 0x12 once, then 0x00 / 0x0C / 0x5C). RST is optional (the chip resets
itself at power-on); IRQ is not used -- the flags are read from the chip twice a second, which is all a frame of a
fifth of a second needs.

THE RADIO is the boards' exactly (firmware/esp32/src/lora.cpp): 125 kHz, spreading factor 9, coding 4/5, sync word
0x12, a preamble of 12, CRC on, 10 dBm on PA_BOOST. The band is 433 MHz whatever the site says: an SX1278 reaches no
other, and lora.cpp's bandFor puts every 433 board there too.

THE FRAME is lora.cpp's:   'D' 'A'  kind  hops  FROM(4)  SPECIES(2)  ID(2)  TO(4)  NAME(10)  TEXT(0..80)

What it does:
  HEARD  a broadcast on the air (3 SAY to everyone, 5 ACT, 6 REPLY) is told to the companion as heard by LoRa
         (POST /api/device/broadcast, via "lora"), which keeps it once however many ways it comes (broadcast.ts).
  SENT   a broadcast the companion has that has not been on the air -- made on the app, the site or the Tab5, or a
         board's that came over Wi-Fi -- goes out once, with its own FROM and ID, so every board that already had it
         by another way drops it (broadcast.cpp). Then the companion is told it went by LoRa too, so it is never sent
         twice. Only broadcasts made after the gateway started go out: a restart never floods the air with old ones.
  PASSED a frame with hops left is passed on once, a moment later, with one hop fewer -- the boards' two-hop mesh,
         and the hub is the one member that never sleeps. Its own frames, and their echoes, are never passed on or told.

It answers nothing itself: the boards and the companion answer acts (broadcast.ts) -- so the hub never answers itself.

Settings, all optional, in /var/lib/daemons-companion/lora.json:
    {"spi": "/dev/spidev0.0", "cs": {"chip": "gpiochip0", "line": 6}, "rst": {"chip": "gpiochip1", "line": 13},
     "relay": true, "send": true, "dbm": 10}
("cs" is needed: the chip and line of the GPIO the CS switch is on, as gpiodetect and gpioinfo name them.)
"""
import argparse, calendar, json, os, random, sys, time, urllib.request
from collections import deque

STATE = os.environ.get("DAEMONS_STATE", "/var/lib/daemons-companion")
SERVER = os.environ.get("DAEMONS_SERVER", "http://127.0.0.1:4730")
DEVICE = "hub-lora433"                     # the x-device the companion files what it hears under (deviceid.ts)

# ---- THE FRAME (lora.cpp) -------------------------------------------------------------------------------------------
K_BEACON, K_WAVE, K_SAY, K_CALL, K_ACT, K_REPLY, K_TABLE, K_RELAY = 1, 2, 3, 4, 5, 6, 7, 8
HOPS, HEAD, TEXT_MAX = 2, 26, 80
KIND_OF = {"say": K_SAY, "act": K_ACT, "reply": K_REPLY}
WORD_OF = {v: k for k, v in KIND_OF.items()}


def printable(s):
    return "".join(c for c in s if " " <= c <= "~")


def encode(kind, hops, frm, species, ident, to, name, text):
    name = printable(name)[:10].ljust(10)
    text = printable(text)[:TEXT_MAX]
    return (b"DA" + bytes([kind, hops]) + frm.to_bytes(4, "big") + (species & 0xFFFF).to_bytes(2, "big")
            + (ident & 0xFFFF).to_bytes(2, "big") + to.to_bytes(4, "big") + name.encode() + text.encode())


def decode(b):
    """A frame as a dict, or None when it is not one of ours."""
    if len(b) < HEAD or b[:2] != b"DA":
        return None
    return {"kind": b[2], "hops": b[3], "from": int.from_bytes(b[4:8], "big"), "species": int.from_bytes(b[8:10], "big"),
            "id": int.from_bytes(b[10:12], "big"), "to": int.from_bytes(b[12:16], "big"),
            "name": printable(b[16:26].decode("latin-1")).strip(), "text": printable(b[HEAD:HEAD + TEXT_MAX].decode("latin-1"))}


def cast_of(f):
    """A heard frame as the companion's broadcast (broadcast.ts takeCast's body), or None when it is not a broadcast."""
    k = f["kind"]
    if not ((k == K_SAY and f["to"] == 0) or k in (K_ACT, K_REPLY)):
        return None
    c = {"id": "%08x%04x" % (f["from"], f["id"]), "kind": WORD_OF[k], "name": f["name"], "species": f["species"],
         "via": "lora", "dir": "in"}
    if k == K_SAY:
        c["text"] = f["text"]
    elif k == K_ACT:
        c["act"] = f["text"]
    else:                                   # "<answered id, 12 hex> <code>"
        t = f["text"]
        if len(t) < 14 or t[12] != " ":
            return None
        c["replyTo"], c["act"] = t[:12].lower(), t[13:]
    return c


def frame_of(c):
    """The companion's broadcast as a frame for the air, or None when it cannot be one."""
    k = KIND_OF.get(c.get("kind"))
    ident = str(c.get("id", "")).lower()
    if not k or len(ident) != 12:
        return None
    try:
        frm, n = int(ident[:8], 16), int(ident[8:], 16)
    except ValueError:
        return None
    if k == K_SAY:
        text = c.get("text") or ""
    elif k == K_ACT:
        text = c.get("act") or ""
    else:
        if not c.get("replyTo"):
            return None
        text = c["replyTo"] + " " + (c.get("act") or "")
    if not text or not frm:
        return None
    return encode(k, HOPS, frm, int(c.get("species") or 0), n, 0, c.get("name") or "", text)


# ---- THE GATEWAY: what to do with each frame, and each broadcast -- no radio, no network, so it is tested as it is ----
class Gateway:
    SEEN = 64

    def __init__(self, relay=True, send=True, started_ms=None):
        self.relay, self.send = relay, send
        self.seen = deque(maxlen=self.SEEN)              # FROM<<16 | ID, handled or sent
        self.sent = set()                                # ids of broadcasts put on the air
        self.since = int(time.time() * 1000) if started_ms is None else started_ms
        self.pending = None                              # (when, frame): one frame waiting to be passed on

    def heard(self, b, now):
        """A frame off the air: the broadcast to tell the companion (or None), and the frame kept to pass on."""
        f = decode(b)
        if not f or not f["from"]:
            return None
        key = (f["from"] << 16) | f["id"]
        if key in self.seen:
            return None
        self.seen.append(key)
        if self.relay and f["hops"] > 0 and self.pending is None:
            self.pending = (now + random.uniform(0.3, 1.2), b[:3] + bytes([f["hops"] - 1]) + b[4:])
        return cast_of(f)

    def due(self, now):
        """The frame to pass on now, if its moment has come."""
        if self.pending and now >= self.pending[0]:
            b, self.pending = self.pending[1], None
            return b
        return None

    def to_send(self, casts):
        """From the companion's broadcasts (oldest first): the frames to put on the air now, each with its broadcast."""
        out = []
        if not self.send:
            return out
        for c in casts:
            ident = str(c.get("id", "")).lower()
            if ident in self.sent or "lora" in (c.get("via") or []):
                continue
            try:
                at = calendar.timegm(time.strptime(c["at"][:19], "%Y-%m-%dT%H:%M:%S"))   # broadcast.ts keeps UTC
            except (KeyError, ValueError):
                continue
            if at * 1000 < self.since - 1000:            # older than the gateway: never sent on a restart
                continue
            b = frame_of(c)
            if not b:
                continue
            self.sent.add(ident)
            self.seen.append((int(ident[:8], 16) << 16) | int(ident[8:], 16))   # its echo, passed back by a board, is ours
            out.append((b, c))
        return out


# ---- THE RADIO: an SX1278 over spidev ------------------------------------------------------------------------------
class SX1278:
    FIFO, OPMODE, FRF, PACONFIG, LNA, FIFOPTR, TXBASE, RXBASE, RXCUR = 0x00, 0x01, 0x06, 0x09, 0x0C, 0x0D, 0x0E, 0x0F, 0x10
    IRQFLAGS, RXBYTES, PKTRSSI, CONFIG1, CONFIG2, PREAMBLE, PAYLOADLEN, CONFIG3 = 0x12, 0x13, 0x1A, 0x1D, 0x1E, 0x20, 0x22, 0x26
    DETECTOPT, DETECTTHRESH, SYNC, VERSION = 0x31, 0x37, 0x39, 0x42
    SLEEP, STANDBY, TX, RXCONT, LORA = 0x00, 0x01, 0x03, 0x05, 0x80
    RXDONE, CRCERR, TXDONE = 0x40, 0x20, 0x08

    def __init__(self, path="/dev/spidev0.0", rst=None, cs=None):
        import spidev
        bus, dev = (int(x) for x in path.rsplit("spidev", 1)[1].split("."))
        self.spi = spidev.SpiDev()
        self.spi.open(bus, dev)
        self.spi.max_speed_hz, self.spi.mode = 1000000, 0
        self.rst, self.cs = rst, None
        if cs:                                           # the module's CS, held here: nothing on SPI4 drives it
            import gpiod
            self.cs = gpiod.Chip(cs["chip"]).get_line(int(cs["line"]))
            self.cs.request(consumer="daemons-lora-cs", type=gpiod.LINE_REQ_DIR_OUT, default_vals=[1])

    def xfer(self, data):
        """One transfer, with the chip selected for just its length."""
        if self.cs:
            self.cs.set_value(0)
        try:
            return self.spi.xfer2(data)
        finally:
            if self.cs:
                self.cs.set_value(1)

    def reset(self):
        if not self.rst:
            return
        import gpiod                                     # libgpiod 1.6 (Debian 12's python3-libgpiod)
        line = gpiod.Chip(self.rst["chip"]).get_line(int(self.rst["line"]))
        line.request(consumer="daemons-lora", type=gpiod.LINE_REQ_DIR_OUT, default_vals=[1])
        line.set_value(0); time.sleep(0.01); line.set_value(1); time.sleep(0.01)   # ready 5 ms after (datasheet 7.2)
        line.release()

    def r(self, a):
        return self.xfer([a & 0x7F, 0])[1]

    def w(self, a, v):
        self.xfer([a | 0x80, v & 0xFF])

    def version(self):
        return self.r(self.VERSION)

    def answers(self, n=20):
        """How many of n reads of the version register gave 0x12, and the values read. One read proves nothing: a chip
        select left floating answers some of them (C-168)."""
        got = [self.version() for _ in range(n)]
        return sum(v == 0x12 for v in got), got

    def why(self, ok, got):
        seen = " ".join("0x%02X" % v for v in sorted(set(got)))
        return ("the SX1278 answered %d of %d reads (read %s): " % (ok, len(got), seen)
                + ("its chip select is held by nobody -- set the CS switch to a free GPIO and name it in lora.json's "
                   "\"cs\" (docs/HUB.md, Phase 6)" if not self.cs else "the CS switch and lora.json's \"cs\" disagree, or the cable"))

    def begin(self, mhz=433, dbm=10):
        self.reset()
        ok, got = self.answers()
        if ok != len(got):
            raise RuntimeError(self.why(ok, got))
        self.w(self.OPMODE, self.SLEEP); self.w(self.OPMODE, self.LORA | self.SLEEP)   # LoRa is chosen asleep
        frf = int(mhz * 1e6 * (1 << 19) / 32e6)
        self.w(self.FRF, frf >> 16); self.w(self.FRF + 1, frf >> 8); self.w(self.FRF + 2, frf)
        self.w(self.PACONFIG, 0x80 | max(0, min(15, dbm - 2)))           # PA_BOOST, as the Ra-02 is wired
        self.w(self.LNA, 0x23)
        self.w(self.TXBASE, 0); self.w(self.RXBASE, 0)
        self.w(self.CONFIG1, 0x72)                                       # 125 kHz, 4/5, explicit header
        self.w(self.CONFIG2, 0x94)                                       # SF9, CRC on
        self.w(self.CONFIG3, 0x04)                                       # AGC on; SF9 at 125 kHz needs no LDRO
        self.w(self.PREAMBLE, 0); self.w(self.PREAMBLE + 1, 12)
        self.w(self.DETECTOPT, 0xC3); self.w(self.DETECTTHRESH, 0x0A)
        self.w(self.SYNC, 0x12)
        self.listen()

    def listen(self):
        self.w(self.IRQFLAGS, 0xFF)
        self.w(self.OPMODE, self.LORA | self.RXCONT)

    def take(self):
        """(bytes, rssi) of a frame received since the last look, or None."""
        flags = self.r(self.IRQFLAGS)
        if not flags & self.RXDONE:
            return None
        self.w(self.IRQFLAGS, 0xFF)
        if flags & self.CRCERR:
            return None
        n = self.r(self.RXBYTES)
        self.w(self.FIFOPTR, self.r(self.RXCUR))
        b = bytes(self.xfer([self.FIFO] + [0] * n)[1:])
        return b, self.r(self.PKTRSSI) - 164

    def transmit(self, b):
        self.w(self.OPMODE, self.LORA | self.STANDBY)
        self.w(self.FIFOPTR, 0)
        self.xfer([self.FIFO | 0x80] + list(b))
        self.w(self.PAYLOADLEN, len(b))
        self.w(self.IRQFLAGS, 0xFF)
        self.w(self.OPMODE, self.LORA | self.TX)
        end = time.monotonic() + 2                       # a frame is a fifth of a second on the air
        while not self.r(self.IRQFLAGS) & self.TXDONE and time.monotonic() < end:
            time.sleep(0.01)
        self.listen()

    def sleep(self):
        self.w(self.OPMODE, self.LORA | self.SLEEP)


# ---- THE COMPANION --------------------------------------------------------------------------------------------------
def server(path, body=None, base=SERVER):
    req = urllib.request.Request(base + path, data=None if body is None else json.dumps(body).encode(),
                                 headers={"content-type": "application/json", "x-device": DEVICE},
                                 method="GET" if body is None else "POST")
    with urllib.request.urlopen(req, timeout=5) as r:
        return json.loads(r.read())


def settings():
    try:
        with open(os.path.join(STATE, "lora.json")) as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


def run(radio, gw, base, poll=0.5, every=3.0, stop=lambda: False, log=print):
    """The loop: listen, tell what is heard, pass on what is due, and send what the companion has new."""
    asked_at, since = 0.0, gw.since
    while not stop():
        now = time.monotonic()
        got = radio.take()
        if got:
            b, rssi = got
            c = gw.heard(b, now)
            if c:
                try:
                    r = server("/api/device/broadcast", c, base)
                    log("lora433: heard %s %s %s (%d dBm)%s" % (c["id"], c["kind"], c.get("text") or c.get("act"), rssi,
                                                              "" if r.get("fresh") else ", already had"))
                except Exception as e:                   # the companion away a moment: the boards still have it
                    log("lora433: heard %s, the companion did not take it (%s)" % (c["id"], e))
        b = gw.due(now)
        if b:
            radio.transmit(b)
        if now - asked_at >= every:
            asked_at = now
            try:
                casts = server("/api/broadcasts?since=%d" % (since - 60000), None, base).get("items", [])
                for b, c in gw.to_send(casts):
                    radio.transmit(b)
                    log("lora433: sent %s %s %s" % (c["id"], c["kind"], c.get("text") or c.get("act")))
                    try:                                 # it went by LoRa too: kept on the broadcast, so never sent twice
                        server("/api/device/broadcast", dict(cast_of(decode(b)) or {}, dir="in"), base)
                    except Exception:
                        pass
            except Exception as e:
                log("lora433: could not ask the companion (%s)" % e)
        time.sleep(poll)


def main():
    a = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    a.add_argument("--probe", action="store_true", help="read the module's version register and stop")
    a.add_argument("--listen", type=int, metavar="S", help="print every frame heard for S seconds; tell and send nothing")
    a.add_argument("--server", default=SERVER)
    o = a.parse_args()
    s = settings()
    radio = SX1278(s.get("spi", "/dev/spidev0.0"), s.get("rst"), s.get("cs"))
    if o.probe:
        radio.reset()
        ok, got = radio.answers(100)
        print("lora433: version 0x12 in %d of %d reads -- %s" % (ok, len(got), "an SX1278, ready" if ok == len(got)
              else radio.why(ok, got)))
        sys.exit(0 if ok == len(got) else 1)
    radio.begin(433, int(s.get("dbm", 10)))
    if o.listen:
        end = time.monotonic() + o.listen
        print("lora433: listening at 433 MHz for %d s" % o.listen, flush=True)
        while time.monotonic() < end:
            got = radio.take()
            if got:
                print("lora433:", decode(got[0]) or got[0].hex(), got[1], "dBm", flush=True)
            time.sleep(0.2)
        radio.sleep()
        return
    gw = Gateway(relay=s.get("relay", True), send=s.get("send", True))
    print("lora433: an SX1278 at 433 MHz, %s, %s" % ("passing frames on" if gw.relay else "not passing frames on",
          "sending the companion's broadcasts" if gw.send else "sending nothing"), flush=True)
    import signal
    done = []
    signal.signal(signal.SIGTERM, lambda *_: done.append(1))
    try:
        run(radio, gw, o.server, stop=lambda: bool(done), log=lambda m: print(m, flush=True))
    except KeyboardInterrupt:
        pass
    radio.sleep()


if __name__ == "__main__":
    main()
