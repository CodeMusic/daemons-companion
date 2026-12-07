import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


import pytest


@pytest.fixture(autouse=True)
def _no_hermes_adapter_patch(monkeypatch):
    """C-754: register() wraps Hermes's BlueBubblesAdapter class when it can import it; a test that wants that says so
    (test_attach.py), every other one leaves the class alone."""
    import daemons_levels
    monkeypatch.setattr(daemons_levels, "_bluebubbles_class", lambda: None)
    monkeypatch.setattr(daemons_levels, "_references_module", lambda: None)     # C-770: test_refs.py says so itself
