#!/usr/bin/env python3
"""C-699: Hermes Agent as one more thinker behind the hub -- an MCP server (stdio, JSON-RPC 2.0, no third-party
dependencies) that gives Hermes the household's DAEMONS: its meetings and their action items, the carried daemon and
the day, and the tickets in Redmine.

What it may do is narrow on purpose (the ticket, the user 2026-11-28):

  * READ freely: the meetings (newest first, each with its open action items), one meeting whole, the day as the app's
    front page shows it, any ticket, a lane's open tickets.
  * WRITE only two things: an action item ticked done (or open again) on the hub, with Hermes's OWN paired key; and a
    new ticket in Redmine, as lane `hermes`, with Hermes's OWN lane key (REDMINE_KEY_HERMES in ~/.redmine.env). Without
    that key, opening a ticket is refused and says so: it never borrows another lane's. At most ten a day (C-730).
  * NEVER: a paid model (this server calls none -- Hermes thinks with whatever its own config names, the Tiiny today),
    a device, a driver or a motor (DAEMONS EMBODIED's gate), or anything that sends a message on the user's behalf.

The hub's key is a phone's key, made once by pairing (the hub's PAIR code, from THE ENGINE ROOM or the app), and kept
outside every repository in ~/.hermes/daemons-companion.json (0600). Forget "Hermes" in the hub's paired list and it
stops at once.

    python3 daemons_mcp.py pair 123456       # once: trade a pairing code for Hermes's own key
    python3 daemons_mcp.py check             # what it can reach, without Hermes
    hermes mcp add daemons --command python3 --args /path/to/daemons_mcp.py

Settings, from the environment: DAEMONS_HUB (default http://daemons-hearth:4730), DAEMONS_REPO (default
~/Projects/DAEMONS, for its origin/main's tools/tickets.py), DAEMONS_HERMES_KEYFILE (default ~/.hermes/daemons-companion.json).
Nothing personal is written in this file: it is public (CodeMusic/daemons-companion).
"""
from __future__ import annotations

import contextlib
import datetime
import fcntl
import json
import os
import re
import subprocess
import sys
import types
import urllib.error
import urllib.request
from pathlib import Path

PROTOCOL_VERSION = "2024-11-05"
SERVER_NAME, SERVER_VERSION = "daemons", "0.1.0"
HUB = os.environ.get("DAEMONS_HUB", "http://daemons-hearth:4730").rstrip("/")
REPO = Path(os.environ.get("DAEMONS_REPO", str(Path.home() / "Projects" / "DAEMONS")))
KEYFILE = Path(os.environ.get("DAEMONS_HERMES_KEYFILE", str(Path.home() / ".hermes" / "daemons-companion.json")))
COPY = Path.home() / ".hermes" / "daemons-tools"               # tickets_tool's copy
COUNT = Path.home() / ".hermes" / "daemons-mcp-tickets"         # "2026-12-07 3": the day, and the tickets opened in it
TICKETS_A_DAY = 10
LANE = "hermes"
LOG = Path.home() / ".hermes" / "logs" / "daemons-mcp.log"


def log(msg: str) -> None:
    line = f"[daemons-mcp] {msg}"
    print(line, file=sys.stderr, flush=True)
    try:
        LOG.parent.mkdir(parents=True, exist_ok=True)
        with LOG.open("a") as f:
            f.write(f"{datetime.datetime.now().isoformat()} {line}\n")
    except OSError:
        pass


# ---- the hub ------------------------------------------------------------------------------------------------------
class HubError(Exception):
    pass


def hub_key() -> str:
    try:
        return json.loads(KEYFILE.read_text())["token"]
    except (OSError, ValueError, KeyError):
        raise HubError("Hermes is not paired with the companion yet: make a PAIR code on the hub, then run "
                       f"`python3 {Path(__file__).name} pair <code>` on this machine")


def hub(method: str, path: str, body: dict | None = None, key: str | None = None, timeout: float = 20) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(HUB + path, data=data, method=method)
    req.add_header("content-type", "application/json")
    token = key if key is not None else hub_key()
    if token:
        req.add_header("authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            why = json.loads(e.read()).get("error", "")
        except ValueError:
            why = ""
        raise HubError(f"the companion answered {e.code}" + (f": {why}" if why else ""))
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise HubError(f"the companion could not be reached at {HUB} ({getattr(e, 'reason', e)})")


def pair(code: str) -> str:
    r = hub("POST", "/api/pair", {"code": code.strip(), "name": "Hermes"}, key="")
    KEYFILE.parent.mkdir(parents=True, exist_ok=True)
    KEYFILE.touch(mode=0o600, exist_ok=True)
    os.chmod(KEYFILE, 0o600)
    KEYFILE.write_text(json.dumps({"token": r["token"], "name": r.get("name", "Hermes"), "hub": HUB,
                                   "paired": datetime.datetime.now().isoformat(timespec="seconds")}))
    return f"paired as {r.get('name', 'Hermes')}; the key is kept in {KEYFILE} (0600)"


# ---- the meetings ---------------------------------------------------------------------------------------------------
def _open_actions(m: dict) -> list[dict]:
    return [{"id": a["id"], "text": a["text"]} for a in m.get("actionItems") or [] if not a.get("done")]


def meetings(days: int = 7, limit: int = 20) -> dict:
    since = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=max(1, min(int(days), 90)))
    out = []
    for m in hub("GET", "/api/meeting/list").get("meetings", []):
        try:
            began = datetime.datetime.fromisoformat(m["startedAt"].replace("Z", "+00:00"))
        except (KeyError, ValueError):
            continue
        if began < since or m.get("sameAs"):              # one meeting heard twice is told once (C-697)
            continue
        out.append({"id": m["id"], "title": m.get("title", ""), "began": m["startedAt"], "ended": m.get("endedAt"),
                    "state": m.get("state"), "from": m.get("from") or "watch", "summary": m.get("summary", ""),
                    "open_actions": _open_actions(m)})
        if len(out) >= max(1, min(int(limit), 50)):
            break
    return {"meetings": out, "days": days}


def meeting(id: int, transcript: bool = False) -> dict:
    heard = hub("GET", "/api/meeting/list").get("meetings", [])
    m = next((x for x in heard if x.get("id") == int(id)), None)
    if not m:
        raise HubError(f"no meeting {id}")
    out = {k: m.get(k) for k in ("id", "title", "startedAt", "endedAt", "state", "from", "summary", "takeaways", "daydream", "daemon")}
    out["actions"] = [{"id": a["id"], "text": a["text"], "done": a.get("done", False)} for a in m.get("actionItems") or []]
    out["also_heard"] = [x["id"] for x in heard if x.get("sameAs") == m["id"]]
    if transcript:
        out["transcript"] = " ".join(p for p in m.get("parts") or [] if p)
    return out


def action(meeting_id: int, action_id: int, done: bool = True) -> dict:
    m = hub("POST", "/api/meeting/action", {"meeting": int(meeting_id), "action": int(action_id), "done": bool(done)}).get("meeting") or {}
    a = next((x for x in m.get("actionItems") or [] if x.get("id") == int(action_id)), None)
    if not a:
        raise HubError(f"meeting {meeting_id} has no action item {action_id}")
    return {"meeting": m.get("id"), "action": a}


def today() -> dict:
    t = hub("GET", "/api/today")
    text = json.dumps(t, ensure_ascii=False)
    return t if len(text) <= 12000 else {"today": text[:12000] + " ... (cut)"}


# ---- the tickets (DAEMONS' tools/tickets.py, which holds the Redmine rules) ------------------------------------------
TICKET = re.compile(r"^[TCEB]-\d{1,5}$")
LANE_NAME = re.compile(r"^[a-z][a-z0-9-]{1,20}$")


def _git(*args: str) -> bytes:
    return subprocess.run(["git", "-C", str(REPO), *args], capture_output=True, timeout=20, check=True).stdout


def tickets_tool() -> Path:
    """C-730: tools/tickets.py as DAEMONS' origin/main has it, copied out of git -- never the checkout's own file, which
    another session may be halfway through editing. It is one file that needs no other. Copied again when origin/main's
    changes; the last copy serves while git cannot say."""
    tool = COPY / "tools" / "tickets.py"
    try:
        blob = _git("rev-parse", "--verify", "origin/main:tools/tickets.py").decode().strip()
        mark = COPY / "blob"
        if not tool.exists() or not mark.exists() or mark.read_text() != blob:
            tool.parent.mkdir(parents=True, exist_ok=True)
            for path, data in ((tool, _git("cat-file", "blob", blob)), (mark, blob.encode())):
                part = path.with_name(f"{path.name}.{os.getpid()}")
                part.write_bytes(data)
                os.replace(part, path)
    except (OSError, subprocess.SubprocessError) as e:
        if not tool.exists():
            raise HubError(f"no tickets tool in {REPO}'s origin/main ({type(e).__name__}): set DAEMONS_REPO")
        log(f"tickets.py: using the last copy ({type(e).__name__})")
    return tool


def tickets_py(*args: str, timeout: float = 60) -> str:
    tool = tickets_tool()
    r = subprocess.run([sys.executable, str(tool), *args], cwd=COPY, capture_output=True, text=True, timeout=timeout)
    out = (r.stdout + ("\n" + r.stderr if r.returncode else "")).strip()
    if r.returncode:
        raise HubError(out[-2000:] or f"tickets.py {args[0]} failed")
    return out


def has_lane_key() -> bool:
    try:
        return any(l.startswith(f"REDMINE_KEY_{LANE.upper()}=") for l in (Path.home() / ".redmine.env").read_text().splitlines())
    except OSError:
        return False


def ticket(id: str) -> dict:
    key = id.strip().upper()
    if not TICKET.match(key):
        raise HubError("a ticket is T-, C-, E- or B- and its number, e.g. C-699")
    return {"ticket": tickets_py("show", key)}


def lane_tickets(lane: str) -> dict:
    if not LANE_NAME.match(lane):
        raise HubError("a lane is a short lower-case name, e.g. app, hub, game")
    return {"lane": lane, "tickets": tickets_py("mine", "--lane", lane)}


@contextlib.contextmanager
def _a_days_tickets():
    """C-730: how many tickets Hermes has opened today, held under a lock and kept again after. A count that cannot be
    read or kept stops the ticket: no count, no cap."""
    try:
        COUNT.parent.mkdir(parents=True, exist_ok=True)
        with open(COUNT, "a+") as f:
            fcntl.flock(f, fcntl.LOCK_EX)
            f.seek(0)
            day, _, n = f.read().strip().partition(" ")
            today_ = datetime.date.today().isoformat()
            count = types.SimpleNamespace(n=int(n) if day == today_ else 0)
            before = count.n
            yield count
            if count.n != before:
                f.seek(0)
                f.truncate()
                f.write(f"{today_} {count.n}")
    except (OSError, ValueError) as e:
        raise HubError(f"Hermes's count of today's tickets ({COUNT}) cannot be kept, so it may not open one ({e})")


def ticket_new(project: str, title: str, body: str, asked_by: str) -> dict:
    if not has_lane_key():
        raise HubError("Hermes has no lane of its own in Redmine yet (REDMINE_KEY_HERMES in ~/.redmine.env), so it may "
                       "not open tickets: say what you would have filed instead")
    if project not in ("daemons", "companion", "eudaimonia", "embodied"):
        raise HubError("project is daemons, companion, eudaimonia or embodied")
    if not title.strip() or not asked_by.strip():
        raise HubError("a ticket needs a title, and who asked for it and when (e.g. 'the user, 2026-12-01')")
    with _a_days_tickets() as count:
        if count.n >= TICKETS_A_DAY:
            raise HubError(f"Hermes has opened {count.n} tickets today, the most it may in a day: say what you would "
                           "have filed instead")
        count.n += 1             # an attempt counts: one that failed may still have opened its ticket
    out = tickets_py("new", "--lane", LANE, "--project", project, "--title", title.strip()[:200],
                     "--body", " ".join(body.split())[:1500], "--from", asked_by.strip()[:120])
    return {"opened": out}


def _tickets_module():
    """DAEMONS' tools/tickets.py as a module, for what it has no command for (its rules stay there)."""
    import importlib.util
    spec = importlib.util.spec_from_file_location("daemons_tickets", tickets_tool())
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def waiting_on_you() -> dict:
    """The questions the lanes have put to the user (tickets.py ask) that nobody has answered yet."""
    t = _tickets_module()
    try:
        rm = t.Redmine(lane=LANE if has_lane_key() else None)
        waiting = [w for w in t.waiting_questions(rm) if w[2]["to"] == "user"]
    except SystemExit as e:                               # tickets.py stops with SystemExit on Redmine's errors
        raise HubError(str(e))
    return {"questions": [{"ticket": key, "title": i["subject"][:140], "asked_by": q["from"] or q["by"],
                           "asked": q["at"][:10], "question": q["words"][:400], "choices": q["choices"]}
                          for key, i, q in waiting]}


def brief() -> str:
    """C-699: the morning brief, written here and not by a model -- Hermes's job only delivers it (`--no-agent`), so
    nothing of a meeting reaches any model on its way to the user (C-726)."""
    now = datetime.datetime.now()
    out = [f"Good morning. {now.strftime('%A %-d %B')}."]
    try:
        d = today().get("day") or {}
        if d.get("cue"):
            out[0] += f" {d['cue']}."
    except HubError:
        pass
    try:
        recent = meetings(days=7, limit=50)["meetings"]
        yday = (now - datetime.timedelta(days=1)).date()
        def local_day(m):
            return datetime.datetime.fromisoformat(m["began"].replace("Z", "+00:00")).astimezone().date()
        new = [m for m in recent if local_day(m) >= yday]
        if new:
            out.append(f"\nMEETINGS since yesterday ({len(new)}):")
            for m in new:
                summary = " ".join((m["summary"] or "").split())
                out.append(f"- {m['title'] or 'Untitled'}" + (f": {summary[:280]}" if summary else ""))
                out += [f"   [ ] {a['text']}" for a in m["open_actions"]]
        else:
            out.append("\nNo meetings since yesterday.")
        older = [(m, a) for m in recent if local_day(m) < yday for a in m["open_actions"]]
        if older:
            out.append(f"\nSTILL OPEN this week ({len(older)}):")
            out += [f"   [ ] {a['text']} ({m['title'] or 'a meeting'}, {local_day(m).strftime('%a')})" for m, a in older[:10]]
            if len(older) > 10:
                out.append(f"   and {len(older) - 10} more in MEETINGS")
    except HubError:
        out.append("\nThe hub did not answer, so no meetings today.")
    try:
        qs = waiting_on_you()["questions"]
        if qs:
            out.append(f"\nWAITING ON YOU in Redmine ({len(qs)}):")
            for q in qs[:12]:
                words = " ".join(q["question"].split())
                out.append(f"- {q['ticket']}: {words[:150]}" + ("..." if len(words) > 150 else ""))
            if len(qs) > 12:
                out.append(f"  and {len(qs) - 12} more on the dashboard")
        else:
            out.append("\nNothing waiting on you in Redmine.")
    except HubError:
        out.append("\nRedmine did not answer, so no questions today.")
    return "\n".join(out)


# ---- MCP ----------------------------------------------------------------------------------------------------------
def _schema(props: dict, required: list[str] | None = None) -> dict:
    return {"type": "object", "properties": props, "required": required or []}


TOOLS = {
    "daemons_meetings": (meetings, "The household's recent meetings, newest first, each with its summary and its OPEN "
                         "action items (ids for daemons_action). A meeting two devices heard is listed once.",
                         _schema({"days": {"type": "integer", "description": "how far back, 1-90 (default 7)"},
                                  "limit": {"type": "integer", "description": "at most this many (default 20)"}})),
    "daemons_meeting": (meeting, "One meeting whole: summary, take-aways, every action item, the daemon's day-dream; "
                        "its transcript only when asked.",
                        _schema({"id": {"type": "integer"}, "transcript": {"type": "boolean"}}, ["id"])),
    "daemons_action": (action, "Tick a meeting's action item done (or open again with done=false). The only change "
                       "this makes on the companion. Do it only when the user says the item is done.",
                       _schema({"meeting_id": {"type": "integer"}, "action_id": {"type": "integer"},
                                "done": {"type": "boolean"}}, ["meeting_id", "action_id"])),
    "daemons_today": (today, "The day as the companion's front page shows it: the carried daemon, the day, the season, "
                      "what is next.", _schema({})),
    "daemons_ticket": (ticket, "One ticket from Redmine (T- the game, C- the companion, E- EUDAIMONIA, B- EMBODIED): "
                       "its fields and last notes.", _schema({"id": {"type": "string"}}, ["id"])),
    "daemons_lane_tickets": (lane_tickets, "A lane's open tickets, most important first (lanes: game, story, audio, "
                             "art, app, hub, esp32, pi-zero, playground, body, docs, ops, hermes).",
                             _schema({"lane": {"type": "string"}}, ["lane"])),
    "daemons_ticket_new": (ticket_new, "Open a ticket in Redmine as lane hermes -- decided work, not a question. Needs "
                           "Hermes's own lane key; refused without it. Never for anything personal.",
                           _schema({"project": {"type": "string", "enum": ["daemons", "companion", "eudaimonia", "embodied"]},
                                    "title": {"type": "string"}, "body": {"type": "string"},
                                    "asked_by": {"type": "string", "description": "who asked and when, e.g. 'the user, 2026-12-01'"}},
                                   ["project", "title", "body", "asked_by"])),
    "daemons_waiting_on_you": (waiting_on_you, "The questions the lanes have put to the user in Redmine that are still "
                               "unanswered, each with its choices. Read only: the user answers them on the dashboard.",
                               _schema({})),
}


def call(name: str, args: dict) -> dict:
    fn = TOOLS[name][0]
    try:
        result = fn(**(args or {}))
        return {"content": [{"type": "text", "text": json.dumps(result, ensure_ascii=False, indent=1)}]}
    except (HubError, subprocess.TimeoutExpired, TypeError, ValueError) as e:
        log(f"{name}: {e}")
        return {"content": [{"type": "text", "text": str(e)}], "isError": True}


def handle(msg: dict) -> dict | None:
    method, mid = msg.get("method"), msg.get("id")
    if mid is None:                                      # a notification: nothing to answer
        return None
    if method == "initialize":
        result = {"protocolVersion": PROTOCOL_VERSION, "capabilities": {"tools": {}},
                  "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION}}
    elif method == "ping":
        result = {}
    elif method == "tools/list":
        result = {"tools": [{"name": n, "description": d, "inputSchema": s} for n, (_, d, s) in TOOLS.items()]}
    elif method == "tools/call":
        p = msg.get("params") or {}
        if p.get("name") not in TOOLS:
            return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32602, "message": f"no tool {p.get('name')}"}}
        result = call(p["name"], p.get("arguments") or {})
    else:
        return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": f"no method {method}"}}
    return {"jsonrpc": "2.0", "id": mid, "result": result}


def serve() -> None:
    log(f"started: hub {HUB}, repo {REPO}, lane key {'yes' if has_lane_key() else 'no'}")
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        out = handle(msg)
        if out is not None:
            sys.stdout.write(json.dumps(out) + "\n")
            sys.stdout.flush()


def check() -> int:
    print(f"hub {HUB}")
    try:
        print(f"  meetings: {len(meetings(30)['meetings'])} in the last 30 days")
    except HubError as e:
        print(f"  {e}")
    try:
        print(f"repo {REPO}: tickets.py copied to {tickets_tool()}")
    except HubError as e:
        print(f"  {e}")
    print(f"lane {LANE}: {'its own key' if has_lane_key() else 'no key yet (reads only; no new tickets)'}")
    return 0


if __name__ == "__main__":
    if sys.argv[1:2] == ["pair"] and len(sys.argv) == 3:
        try:
            print(pair(sys.argv[2]))
        except HubError as e:
            sys.exit(str(e))
    elif sys.argv[1:] == ["check"]:
        sys.exit(check())
    elif sys.argv[1:] == ["brief"]:
        print(brief())
    elif not sys.argv[1:]:
        serve()
    else:
        sys.exit(__doc__)
