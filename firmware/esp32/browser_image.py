#!/usr/bin/env python3
"""C-475: a built firmware, packed for THE ENGINE ROOM to flash from a browser (server/admin/flash.js).

    browser_image.py pack ENV OUT [--project DIR]   after `pio run -e ENV -t idedata`: OUT/firmware-ENV.bin and OUT/ENV.json
    browser_image.py manifest OUT COMMIT            every ENV.json in OUT -> OUT/manifest.json
    browser_image.py selftest

The .bin is the pieces an upload writes, one after another; the .json says where each goes. They are not merged into one
image: that would fill the gap between them, and the board's own settings (its networks, its key) are kept there.
Refused: a build with a secrets.h (it holds a home's Wi-Fi password, and these are published), and any piece that would
touch the settings partition.
"""
import hashlib
import json
import os
import struct
import sys

CHIPS = {0: "ESP32", 9: "ESP32-S3", 18: "ESP32-P4"}                  # an image header's chip id -> esptool-js's name
BAUDS = {"m5-core": 460800, "m5-stickc-plus": 115200}                # platformio.ini's upload_speed, where it is not 921600
NVS = (1, 2)                                                         # a partition's type and subtype


def settings_at(table):
    """Where the partition table keeps the board's settings: [(offset, size)]."""
    out = []
    for i in range(0, len(table) - 31, 32):
        magic, kind, sub, at, size = struct.unpack_from("<HBBII", table, i)
        if magic != 0x50AA:
            break
        if (kind, sub) == NVS:
            out.append((at, size))
    return out


def header(boot):
    """The chip and flash size (MB) a bootloader was made for, from its image header."""
    if boot[0] != 0xE9:
        raise ValueError("the bootloader is not an image")
    chip = CHIPS.get(struct.unpack_from("<H", boot, 12)[0])
    if not chip:
        raise ValueError("the bootloader is for a chip not known here")
    return chip, 1 << (boot[3] >> 4)


def describe(env, pieces):
    """pieces: [(offset, bytes)], the bootloader first -> (the blob, its description)."""
    pieces = [(at, data + b"\xff" * (-len(data) % 4)) for at, data in sorted(pieces)]   # esptool pads to 4
    chip, flash = header(pieces[0][1])
    table = next((d for at, d in pieces if d[:2] == b"\xaa\x50"), None)
    nvs = settings_at(table) if table else []
    if not nvs:
        raise ValueError("no settings partition found in the partition table")
    end = 0
    for at, data in pieces:
        if at < end:
            raise ValueError("two pieces overlap at %#x" % at)
        end = at + len(data)
        if any(at < n + size and n < end for n, size in nvs):
            raise ValueError("the piece at %#x would write over the board's settings" % at)
    if end > flash << 20:
        raise ValueError("it does not fit the flash")
    blob = b"".join(d for _, d in pieces)
    return blob, {"env": env, "chip": chip, "flash": flash, "baud": BAUDS.get(env, 921600), "file": "firmware-%s.bin" % env,
                  "size": len(blob), "sha256": hashlib.sha256(blob).hexdigest(),
                  "parts": [{"at": at, "size": len(d), "md5": hashlib.md5(d).hexdigest()} for at, d in pieces]}


def pack(env, out, project):
    for where in ("include", "src"):
        if os.path.exists(os.path.join(project, where, "secrets.h")):
            sys.exit("browser_image: refused: %s/secrets.h is here, and a published build must not hold it" % where)
    build = os.path.join(project, ".pio", "build", env)
    extra = json.load(open(os.path.join(build, "idedata.json")))["extra"]
    read = lambda p: open(p, "rb").read()
    pieces = [(int(i["offset"], 16), read(i["path"])) for i in extra["flash_images"]]
    pieces.append((int(extra["application_offset"], 16), read(os.path.join(build, "firmware.bin"))))
    blob, d = describe(env, pieces)
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, d["file"]), "wb") as f:
        f.write(blob)
    with open(os.path.join(out, env + ".json"), "w") as f:
        json.dump(d, f)
    print("browser_image: %s  %s, %d MB, %d bytes in %d pieces" % (env, d["chip"], d["flash"], d["size"], len(d["parts"])))


def manifest(out, commit):
    boards = {}
    for name in sorted(os.listdir(out)):
        if name.endswith(".json") and name != "manifest.json":
            d = json.load(open(os.path.join(out, name)))
            boards[d.pop("env")] = d
    with open(os.path.join(out, "manifest.json"), "w") as f:
        json.dump({"commit": commit, "boards": boards}, f, indent=1)
    print("browser_image: %d builds" % len(boards))


def selftest():
    def part(kind, sub, at, size):
        return struct.pack("<HBBII16sI", 0x50AA, kind, sub, at, size, b"x", 0)
    boot = bytes([0xE9, 3, 2, 0x4F]) + b"\0" * 8 + struct.pack("<H", 9) + b"\0" * 10
    table = part(1, 2, 0x9000, 0x5000) + part(0, 0x10, 0x10000, 0x640000) + b"\xff" * 32
    good = [(0x10000, b"app!!"), (0, boot), (0x8000, table)]
    blob, d = describe("t-embed", good)
    assert (d["chip"], d["flash"]) == ("ESP32-S3", 16) and [p["at"] for p in d["parts"]] == [0, 0x8000, 0x10000]
    assert len(blob) == d["size"] == sum(p["size"] for p in d["parts"]) and d["parts"][2]["size"] == 8
    for bad, why in [(good + [(0x9000, b"zzzz")], "settings"), ([(0, boot), (0x10000, b"a")], "no settings"),
                     ([(0, boot + b"\0" * 0x8000), (0x8000, table)], "overlap"),
                     ([(0, boot), (0x8000, table), (0x7FFFFF0 // 4, b"a" * 64)], "fit")]:
        try:
            describe("t-embed", bad)
        except ValueError as e:
            assert why in str(e), (why, str(e))
        else:
            raise AssertionError("not refused: " + why)
    print("browser_image: ok")


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["pack"] and len(a) in (3, 5):
        pack(a[1], a[2], a[4] if len(a) == 5 else os.path.dirname(os.path.abspath(__file__)))
    elif a[:1] == ["manifest"] and len(a) == 3:
        manifest(a[1], a[2])
    elif a == ["selftest"]:
        selftest()
    else:
        sys.exit(__doc__)
