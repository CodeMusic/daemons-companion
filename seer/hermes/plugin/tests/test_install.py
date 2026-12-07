"""install.sh: a reinstall replaces the code and keeps the runtime state the plugin writes beside it."""
import os
import shutil
import subprocess
from pathlib import Path

import pytest

INSTALL = Path(__file__).resolve().parent.parent / "install.sh"
STATE = ("seen.json", "daily.json", "notify.json", "takes.json")


@pytest.mark.skipif(shutil.which("rsync") is None, reason="install.sh needs rsync")
def test_reinstall_keeps_runtime_state(tmp_path):
    env = dict(os.environ, HERMES_HOME=str(tmp_path))
    subprocess.run(["bash", str(INSTALL)], env=env, check=True, capture_output=True)
    dest = tmp_path / "plugins" / "daemons_levels"
    for name in STATE:
        (dest / name).write_text('{"kept": true}')
    (dest / "stale.py").write_text("")           # code no longer in the checkout still goes
    subprocess.run(["bash", str(INSTALL)], env=env, check=True, capture_output=True)
    for name in STATE:
        assert (dest / name).read_text() == '{"kept": true}', name
    assert not (dest / "stale.py").exists()
    assert (dest / "door.py").exists()
