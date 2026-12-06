#!/usr/bin/env python3
"""C-746 (docs/HERMES.md 4.1): copy Hermes's built-in memory -- memories/USER.md and MEMORY.md -- into the owner's
pool, pools/owner.md, before the built-in memory is turned off.

  python3 move_memory.py                       # report what it would do (HERMES_HOME, else ~/.hermes)
  python3 move_memory.py --write               # do it
  python3 move_memory.py --hermes-home DIR --write

The two files are left as they are. Before the pool is written, the two files and the pool as it was are copied to
pools/.backup-<YYYYmmdd-HHMMSS>/ (0700, files 0600). Idempotent: an entry already in the pool is not added again, and
a run that has nothing to add writes nothing and keeps no backup. USER.md's entries go first, then MEMORY.md's, after
whatever the pool already holds. A pool past its cap is still written (nothing of the owner's is dropped), with a
warning: the model cannot add to it until it is trimmed.
"""
from __future__ import annotations

import argparse
import datetime
import os
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from daemons_pools.pools import (DELIM, POOL_CHARS, _locked, default_home, ensure_dir, pool_path,  # noqa: E402
                                 read_entries, write_entries)

SOURCES = ("USER.md", "MEMORY.md")


def move(home: Path | str, write: bool = False, stamp: str | None = None) -> dict:
    home = Path(home)
    mem, pools = home / "memories", home / "pools"
    target = pool_path(pools, "owner")
    have = read_entries(target)
    adding = []
    for name in SOURCES:
        for e in read_entries(mem / name):
            if e not in have and e not in adding:
                adding.append(e)
    out = {"pool": str(target), "adding": len(adding), "changed": bool(adding), "backup": None,
           "chars": len(DELIM.join(have + adding)), "cap": POOL_CHARS}
    if not adding or not write:
        return out
    ensure_dir(pools)
    stamp = stamp or datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = pools / f".backup-{stamp}"
    backup.mkdir(mode=0o700)
    for src in [mem / n for n in SOURCES] + [target]:
        if src.exists():
            dst = backup / src.name
            shutil.copyfile(src, dst)
            os.chmod(dst, 0o600)
    with _locked(target):
        now = read_entries(target)
        write_entries(target, now + [e for e in adding if e not in now])
    out["backup"] = str(backup)
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--hermes-home", type=Path, default=None)
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args(argv)
    home = a.hermes_home or default_home()
    out = move(home, write=a.write)
    verb = "moved" if a.write else "would move"
    print(f"{verb} {out['adding']} entries into {out['pool']} ({out['chars']:,}/{out['cap']:,} chars)")
    if out["backup"]:
        print(f"backup: {out['backup']}")
    if out["chars"] > out["cap"]:
        print("warning: the owner's pool is past its cap; trim it before the model can add to it", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
