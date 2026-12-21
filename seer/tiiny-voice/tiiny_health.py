# BRAIN: none -- how the Tiiny's own computer is, read over SSH
"""C-818: is the Tiiny well -- its heat, memory, disks and failed services, which its HTTP API does not give.

Read only: it changes nothing there. SSH is the Tiiny's own (`tiiny ssh enable`), by this machine's key: TIINY_SSH is
the host as ~/.ssh/config names it (default `tiiny`). Without it there is no reading, and nothing else is affected.
"""
import os, re, subprocess, sys, threading, time

HOST = os.environ.get("TIINY_SSH", "tiiny")
KEEP_S = 30
SCRIPT = r"""
for z in /sys/class/thermal/thermal_zone*/temp; do echo "temp $(cat "$z" 2>/dev/null)"; done
awk '/^MemAvailable:/ {print "mem", $2}' /proc/meminfo
awk '{print "up", $1}' /proc/uptime
df -Pk / /data | awk 'NR > 1 {print "disk", $6, $4}'
units=$(systemctl --failed --no-legend --plain) && echo units_ok
[ -z "$units" ] || printf '%s\n' "$units" | awk '{print "failed", $1}'
"""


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


_lock, _last = threading.Lock(), [0.0, None]


def reading():
    """How it is now, kept half a minute so many askers make one login; None when it cannot be read (never kept)."""
    with _lock:
        if _last[1] and time.monotonic() - _last[0] < KEEP_S:
            return _last[1]
        try:
            r = subprocess.run(["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=5", "--", HOST, "sh -s"], input=SCRIPT,
                               stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True, timeout=10)
        except (OSError, subprocess.TimeoutExpired) as e:
            sys.stderr.write("no reading of the Tiiny: %s\n" % e.__class__.__name__)
            return None
        got = parse(r.stdout)
        if not got:   # on a Mac "No route to host" is often its Local Network permission (seer/README.md)
            sys.stderr.write("no reading of the Tiiny: %s\n" % ((r.stderr.strip().splitlines() or ["part of it was missing"])[-1][:200]))
        if got:
            got["at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
            _last[:] = [time.monotonic(), got]
        return got
