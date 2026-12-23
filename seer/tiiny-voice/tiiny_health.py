# BRAIN: none -- how the Tiiny's own computer is, read over SSH
"""C-818: is the Tiiny well -- its heat, memory, disks and failed services, which its HTTP API does not give.

Read only: it changes nothing there. The reading is made by tiiny_read.sh, a service of its own that asks the Tiiny
over SSH every 30 s and writes TIINY_HEALTH_FILE; this reads that file. Without a fresh one there is no reading, and
nothing else is affected.
"""
import os, re, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
FILE = os.environ.get("TIINY_HEALTH_FILE", os.path.join(HERE, "..", "out", "tiiny-health.txt"))
STALE_S = 120


def parse(text):
    """The reading, or None if any part of it is missing: half a reading must never pass for a well Tiiny."""
    get = lambda pat: re.findall(pat, text, re.M)
    temps = [int(t) for t in get(r"^temp (\d+)$")]
    mem, up = get(r"^mem (\d+)$"), get(r"^up (\d+)(?:\.\d+)?$")
    disk = dict(get(r"^disk (\S+) (\d+)$"))
    if not (temps and mem and up and "/" in disk and "/data" in disk and get(r"^units_ok$")):
        return None
    return {"tempC": round(max(temps) / 1000), "memFreeMB": int(mem[0]) // 1024, "upS": int(up[0]),
            "rootFreeMB": int(disk["/"]) // 1024, "dataFreeMB": int(disk["/data"]) // 1024,
            "failed": [f[:80] for f in get(r"^failed ([\w@.:\\-]+)$")][:10]}


def reading():
    """How it was at the last reading, if that is under two minutes old; None otherwise."""
    try:
        with open(FILE) as f:
            at, text = os.fstat(f.fileno()).st_mtime, f.read()
    except OSError:
        sys.stderr.write("no reading of the Tiiny: %s not written (is daemons-tiinyread running?)\n" % FILE)
        return None
    if time.time() - at > STALE_S:
        sys.stderr.write("no reading of the Tiiny: the last is %d s old (daemons-tiinyread.log says why)\n" % (time.time() - at))
        return None
    got = parse(text)
    if not got:
        sys.stderr.write("no reading of the Tiiny: part of it was missing\n")
        return None
    got["at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(at))
    return got
