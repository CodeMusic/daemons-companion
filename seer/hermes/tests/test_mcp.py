"""C-730: the bridge (daemons_mcp.py) -- one fetch for a meeting, tickets.py from git and never the checkout, a day's cap."""
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import daemons_mcp as mcp  # noqa: E402


@pytest.fixture(autouse=True)
def home(tmp_path, monkeypatch):
    for name, path in (("COPY", "copy"), ("COUNT", "count"), ("LOG", "log"), ("REPO", "repo")):
        monkeypatch.setattr(mcp, name, tmp_path / path)
    return tmp_path


def git(repo, *args):
    subprocess.run(["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@example.com", *args], check=True,
                   capture_output=True)


def publish(repo, text):
    (repo / "tools").mkdir(parents=True, exist_ok=True)
    (repo / "tools" / "tickets.py").write_text(text)
    if not (repo / ".git").exists():
        git(repo, "init", "-q")
    git(repo, "add", "tools")
    git(repo, "commit", "-qm", "x")
    git(repo, "update-ref", "refs/remotes/origin/main", "HEAD")


def test_a_meeting_is_fetched_once(monkeypatch):
    asked = []
    monkeypatch.setattr(mcp, "hub", lambda *a, **k: asked.append(a) or {"meetings": [{"id": 1}, {"id": 2, "sameAs": 1}]})
    assert mcp.meeting(1)["also_heard"] == [2] and len(asked) == 1


def test_tickets_come_from_origin_main_not_the_checkout(home):
    publish(mcp.REPO, "print('published')")
    (mcp.REPO / "tools" / "tickets.py").write_text("half an edi")
    assert mcp.tickets_py("show") == "published"
    publish(mcp.REPO, "print('newer')")
    assert mcp.tickets_py("show") == "newer"


def test_the_last_copy_serves_when_git_cannot(home):
    publish(mcp.REPO, "print('published')")
    mcp.tickets_py("show")
    subprocess.run(["rm", "-rf", str(mcp.REPO / ".git")], check=True)
    assert mcp.tickets_py("show") == "published"


def test_no_repo_at_all_is_said(home):
    with pytest.raises(mcp.HubError, match="DAEMONS_REPO"):
        mcp.tickets_py("show")


@pytest.fixture
def opened(monkeypatch):
    out = []
    monkeypatch.setattr(mcp, "has_lane_key", lambda: True)
    monkeypatch.setattr(mcp, "tickets_py", lambda *a, **k: out.append(a) or "C-1: opened")
    return out


def new():
    return mcp.ticket_new("companion", "a title", "", "the user, 2026-12-07")


def test_ten_a_day(opened):
    for _ in range(mcp.TICKETS_A_DAY):
        new()
    with pytest.raises(mcp.HubError, match="today"):
        new()
    assert len(opened) == mcp.TICKETS_A_DAY
    mcp.COUNT.write_text(f"2026-12-06 {mcp.TICKETS_A_DAY}")           # yesterday's count is not today's
    new()
    assert len(opened) == mcp.TICKETS_A_DAY + 1


def test_a_failed_one_counts_and_a_refused_one_does_not(opened, monkeypatch):
    def fail(*a, **k):
        raise mcp.HubError("timed out")
    with pytest.raises(mcp.HubError):
        mcp.ticket_new("nowhere", "a title", "", "the user")
    assert not mcp.COUNT.exists()
    monkeypatch.setattr(mcp, "tickets_py", fail)
    with pytest.raises(mcp.HubError, match="timed out"):
        new()
    assert mcp.COUNT.read_text().endswith(" 1")


def test_a_count_that_cannot_be_read_stops_it(opened):
    import datetime
    mcp.COUNT.write_text(f"{datetime.date.today().isoformat()} lots")
    with pytest.raises(mcp.HubError, match="count"):
        new()
    assert opened == []
