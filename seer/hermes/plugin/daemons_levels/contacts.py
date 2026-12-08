"""C-792 (the user, 2026-12-07): who may text is kept in Rover's own contacts on this Mac.

Once a day the cards are read (the address book's own database, read only). A card's note is its level: Admin, or the
name of one of the hub's types (Family, Friend, Acquaintance). Every number and email on the card is let in at it.
  - a note that is none of these: a new person is a Friend, one already let in keeps their level, and a notice says so
  - Admin: an owner's reach is a shell on this Mac, so nobody is made one here. A notice asks the owner to do it.
  - a handle taken off every card is taken off the list, if it was ever on a card. People let in by hand stay.
  - a handle in contacts.json's `skip` is never let in from a card (an old number still on one)
  - a handle on two cards is nobody's: it is left as it is (a shared home phone must not make two people one)
  - two cards that are plainly one person (`same_person`) are merged, a copy of both kept first
Contacts that cannot be read, or read empty, change nothing; nor does a hub that stops answering. Adding and merging a
card goes through Contacts.app, which asks the person at this Mac once. contacts.json and the copies are 0600 under
HERMES_HOME. Every word said is DRAFT.
"""
from __future__ import annotations

import json
import logging
import os
import re
import sqlite3
import subprocess
import time
from dataclasses import dataclass, replace
from pathlib import Path

from .door import e164

log = logging.getLogger("daemons_levels.contacts")

DAY = 86400.0
RETRY = 3600.0                      # after a run that could not read the contacts or the hub
BOOK = Path.home() / "Library" / "Application Support" / "AddressBook"
ADMIN = "owner"
PLAIN = {"BEGIN", "END", "VERSION", "PRODID", "N", "FN", "TEL", "EMAIL", "NOTE", "UID", "REV", "X-ABUID", "X-ABLABEL"}
TICKETS = Path.home() / "Projects" / "DAEMONS" / "tools" / "tickets.py"

NO_LEVEL = "{name}'s contact card has no level in its note, so they are a {level}. Write Admin, Family, Friend or Acquaintance in it."
ASK_ADMIN = "{name}'s contact card says Admin for {handle}. That is full control of Rover's Mac, so it waits for you to do it yourself."
OWNER_CARD = "{name}'s contact card says {note}, but {handle} is one of your own. Nothing was changed."
SHARED = "{handle} is on more than one contact card, so Rover left it as it was."
NOT_IN = "Rover could not let {handle} in, on {name}'s card. It may be blocked."
NOT_OFF = "{handle} is on no contact card now, but Rover could not take it off the list."
MANY_GONE = "Most of the contacts Rover knew are gone, so Rover took nobody off the list."
UNREADABLE = "Rover could not read its contacts, so nothing was changed."
MERGE_YOU = "{a} and {b} look like one person in the contacts, but Rover could not merge them."


@dataclass(frozen=True)
class Card:
    id: str
    name: str
    note: str
    handles: tuple          # as iMessage sends them, each once
    plain: bool = True      # every number on it could be read


def handle_of(raw: str | None) -> str | None:
    """A number or an email as iMessage would send it; None when it is neither."""
    s = " ".join((raw or "").replace(" ", " ").split())
    s = re.sub(r"[‎‏‪-‮⁦-⁩]", "", s)
    if "@" in s:
        return s.lower() if re.fullmatch(r"[^\s@,]+@[^\s@,]+", s) else None
    if e164(s):
        return e164(s)
    digits = re.sub(r"\D", "", s)
    return "+" + digits if s.startswith("+") and 8 <= len(digits) <= 15 and re.fullmatch(r"\+[\d ().-]+", s) else None


def read(book: Path = BOOK) -> list[Card] | None:
    """Every card with a number or an email. None when any part of the address book could not be read."""
    files = sorted(book.glob("Sources/*/AddressBook-v22.abcddb"))
    if not files:
        return None
    out = []
    for f in files:
        try:
            db = sqlite3.connect(f"{f.as_uri()}?mode=ro", uri=True, timeout=5)
            try:
                db.execute("BEGIN")                 # one view of every table
                phones = db.execute("SELECT ZOWNER, ZFULLNUMBER FROM ZABCDPHONENUMBER ORDER BY ZORDERINGINDEX, Z_PK").fetchall()
                emails = db.execute("SELECT ZOWNER, ZADDRESS FROM ZABCDEMAILADDRESS ORDER BY ZORDERINGINDEX, Z_PK").fetchall()
                notes = dict(db.execute("SELECT ZCONTACT, ZTEXT FROM ZABCDNOTE").fetchall())
                people = db.execute("SELECT Z_PK, ZUNIQUEID, ZFIRSTNAME, ZLASTNAME, ZORGANIZATION FROM ZABCDRECORD").fetchall()
            finally:
                db.close()
        except (sqlite3.Error, OSError) as e:
            log.warning("daemons_levels: could not read the contacts: %s", e)
            return None
        for pk, uid, first, last, org in people:
            raw = [v for o, v in phones + emails if o == pk]
            got = [handle_of(v) for v in raw]
            handles = tuple(dict.fromkeys(h for h in got if h))
            if handles and uid:
                name = " ".join(p.strip() for p in (first, last) if p and p.strip()) or (org or "").strip() or handles[0]
                out.append(Card(uid, name, (notes.get(pk) or "").strip(), handles, all(got)))
    return out


def level_of(note: str, types: dict) -> str | None:
    """The hub's type id a note names, or ADMIN; None when it names none. The note is the one word, and only that."""
    w = note.strip().strip(".").lower()
    if w in ("admin", "owner"):
        return ADMIN
    return next((i for i, n in types.items() if w and i != ADMIN and w in (i.lower(), n.lower())), None)


def same_person(a: Card, b: Card) -> bool:
    """Plainly one person: every number of one is on the other, the family name is the same, one first name begins the
    other, and their notes do not differ. Never on a name alone, and never a card marked with (work) or the like."""
    if any(re.search(r"[(\[]|\bwork\b", c.name, re.I) for c in (a, b)) or not (a.plain and b.plain):
        return False
    x, y = a.name.lower().split(), b.name.lower().split()
    if len(x) != 2 or len(y) != 2 or x[1] != y[1]:
        return False
    if min(len(x[0]), len(y[0])) < 3 or not (x[0].startswith(y[0]) or y[0].startswith(x[0])):
        return False
    if a.note and b.note and a.note.lower() != b.note.lower():
        return False
    pa, pb = ({h for h in c.handles if "@" not in h} for c in (a, b))
    return bool(pa and pb) and (pa <= pb or pb <= pa)


# ---- Contacts.app. Every value goes in as an argument, never as script.
_ADD = """on run argv
tell application "Contacts"
  set p to make new person with properties {first name:item 1 of argv, note:item 3 of argv}
  if item 2 of argv contains "@" then
    make new email at end of emails of p with properties {label:"home", value:item 2 of argv}
  else
    make new phone at end of phones of p with properties {label:"mobile", value:item 2 of argv}
  end if
  save
end tell
end run"""
_VCARD = """on run argv
tell application "Contacts" to return vcard of person id (item 1 of argv)
end run"""
_MERGE = """on run argv
tell application "Contacts"
  set k to person id (item 1 of argv)
  set d to person id (item 2 of argv)
  set nt to item 3 of argv
  if nt is not "" then set note of k to nt
  repeat with i from 4 to count of argv
    set h to item i of argv
    if h contains "@" then
      make new email at end of emails of k with properties {label:"home", value:h}
    else
      make new phone at end of phones of k with properties {label:"mobile", value:h}
    end if
  end repeat
  delete d
  save
end tell
end run"""


class App:
    def _run(self, script: str, *args: str) -> str | None:
        try:
            r = subprocess.run(["/usr/bin/osascript", "-", *args], input=script, capture_output=True, text=True, timeout=60)
        except (OSError, subprocess.SubprocessError) as e:
            log.warning("daemons_levels: Contacts did not answer: %s", type(e).__name__)
            return None
        if r.returncode:
            log.warning("daemons_levels: Contacts refused (%s)", (re.findall(r"\((-?\d+)\)\s*$", r.stderr) or ["?"])[0])
            return None
        return r.stdout

    def add(self, name: str, handle: str, level: str) -> bool:
        return self._run(_ADD, name, handle, level) is not None

    def vcard(self, id_: str) -> str | None:
        return self._run(_VCARD, id_)

    def merge(self, keep: Card, drop: Card) -> bool:
        note = drop.note if not keep.note else ""
        more = [h for h in drop.handles if h not in keep.handles]
        return self._run(_MERGE, keep.id, drop.id, note, *more) is not None


def to_eudaimonia(words: str) -> bool:
    """A notice on EUDAIMONIA's bell, as the hub lane. False when it could not be left (it is tried again next run)."""
    try:
        r = subprocess.run(["/usr/bin/python3", str(TICKETS), "notice", "--lane", "hub", "--title", "has word of the contacts",
                            "--words", words], capture_output=True, timeout=60)
        return r.returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


class HubGone(Exception):
    pass


class Contacts:
    def __init__(self, hub, path: Path | str, owners=lambda: set(), reader=read, app=None, tell=to_eudaimonia,
                 after=lambda: None, now=time.time):
        self.hub, self.path, self.owners, self.reader = hub, Path(path), owners, reader
        self.app, self.tell, self.after, self.now = app or App(), tell, after, now
        self._next = 0.0

    # ---- contacts.json: {at, on: {handle: name}, told: [words], skip: [handle]}
    def _load(self) -> dict:
        try:
            d = json.loads(self.path.read_text())
            if isinstance(d.get("on"), dict) and isinstance(d.get("told"), list):
                return {"at": float(d.get("at") or 0), "on": d["on"], "told": d["told"], "skip": [h for h in d.get("skip") or [] if isinstance(h, str)]}
        except (OSError, ValueError, AttributeError, TypeError):
            pass
        return {"at": 0.0, "on": {}, "told": [], "skip": []}

    def _write(self, path: Path, text: str) -> None:
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        tmp = path.with_name(path.name + ".tmp")
        with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
            f.write(text)
        os.replace(tmp, path)

    def skipped(self) -> set:
        return set(self._load()["skip"])

    def due(self) -> bool:
        return self.now() >= self._next and self.now() - self._load()["at"] >= DAY

    def run(self, dry: bool = False) -> dict:
        """One pass. `dry` changes nothing, anywhere. Returns {ok, did: [...], said: [...]}; never raises."""
        out = {"ok": False, "did": [], "said": []}
        self._next = self.now() + RETRY
        kept = self._load()
        try:
            out["ok"] = self._pass(kept, out, dry)
        except HubGone:
            pass                    # nothing said: the next try puts it right
        except Exception:
            log.exception("daemons_levels: the contacts could not be gone through")
        if dry:
            return out
        told, said = set(kept["told"]), list(dict.fromkeys(out["said"]))
        fresh = [w for w in said if w not in told]
        sent = fresh if fresh and self.tell("\n".join(fresh)) else []
        # said once, for as long as it stays true; a pass that did not finish forgets nothing
        kept["told"] = ([w for w in said if w in told] if out["ok"] else sorted(told)) + list(sent)
        if out["ok"]:
            kept["at"] = self.now()
        try:
            self._write(self.path, json.dumps(kept, indent=1, sort_keys=True))
        except OSError as e:
            log.warning("daemons_levels: could not keep %s: %s", self.path, e)
        if out["did"]:
            self.after()
        log.info("daemons_levels: contacts: %d change(s), %d notice(s)", len(out["did"]), len(fresh))
        return out

    def _who(self, h: str) -> dict:
        forget = getattr(self.hub, "forget_handle", None)
        if forget is not None:
            forget(h)
        w, fresh = self.hub.ask(h, h)
        if w is None or not fresh:
            raise HubGone()         # an older answer is not enough to change who is let in
        return w

    def _pass(self, kept: dict, out: dict, dry: bool) -> bool:
        cards = self.reader()
        if not cards:
            out["said"].append(UNREADABLE)
            return False
        st = self.hub.state()
        if st is None:
            raise HubGone()
        types = {t["id"]: t["name"] for t in st.get("types") or [] if isinstance(t, dict) and t.get("id") and t.get("name")}
        cards = self._merge(cards, out, dry)
        count: dict[str, int] = {}
        for c in cards:
            for h in c.handles:
                count[h] = count.get(h, 0) + 1
        mine = self.owners()
        for c in cards:
            self._card(c, types, mine, count, kept, out, dry)
        self._gone(set(count), mine, st, kept, out, dry)
        return True

    def _card(self, c: Card, types, mine, count, kept, out, dry) -> None:
        note, people, fresh, owned = level_of(c.note, types), {}, [], False
        for h in c.handles:
            if h in kept["skip"]:
                continue
            w = self._who(h)
            owner = h in mine or (w.get("level") or {}).get("id") == ADMIN
            if owner:
                owned = True
                if note not in (ADMIN, None):
                    out["said"].append(OWNER_CARD.format(name=c.name, note=c.note, handle=h))
            elif count[h] > 1:
                out["said"].append(SHARED.format(handle=h))
            elif w.get("known") and w.get("person"):
                people.setdefault(w["person"]["id"], (w.get("level") or {}).get("id"))
                kept["on"][h] = c.name
            else:
                fresh.append((h, w["hash"]))
        if note == ADMIN:
            for h, _ in fresh:
                out["said"].append(ASK_ADMIN.format(name=c.name, handle=h))
            return
        if not people and not fresh:
            return
        want = note
        if note is None:
            if owned:
                return              # the owner's own card, with no note: nothing on it is a guest's
            want = next(iter(people.values()), None) or "friend"
            out["said"].append(NO_LEVEL.format(name=c.name, level=types.get(want, want)))
        for pid, has in people.items():
            if note is not None and has != want:
                out["did"].append(f"{c.name}: {has} -> {want}")
                if not dry and not self.hub.set_person_type(pid, want):
                    raise HubGone()
        pid = next(iter(people), None)
        for h, hash_ in fresh:
            out["did"].append(f"{c.name}: {h} let in as {want}")
            if dry:
                continue
            new = self.hub.new_person(c.name, want, hash_)
            if new is None:
                out["said"].append(NOT_IN.format(name=c.name, handle=h))
                continue
            kept["on"][h] = c.name
            if pid is None:
                pid = new
            elif not self.hub.join_person(pid, new):
                log.warning("daemons_levels: one card's handles could not be joined")
            if not self._who(h).get("known"):
                out["said"].append(NOT_IN.format(name=c.name, handle=h))

    def _gone(self, now: set, mine, st, kept, out, dry) -> None:
        gone = [h for h in kept["on"] if h not in now]
        if len(gone) > 2 and len(gone) * 2 > len(kept["on"]):
            out["said"].append(MANY_GONE)
            return
        for h in gone:
            w = self._who(h)
            if h in mine or not w.get("known") or not w.get("person"):
                if not dry:
                    kept["on"].pop(h)
                continue
            out["did"].append(f"{h} taken off the list")
            if dry:
                continue
            p = next((p for p in st.get("people") or [] if p.get("id") == w["person"]["id"]), None)
            alone = p is not None and len(p.get("shown") or []) == 1
            if (self.hub.remove_person(p["id"]) if alone else self.hub.drop_handle(w["person"]["id"], w["hash"])):
                kept["on"].pop(h)
            else:
                out["said"].append(NOT_OFF.format(handle=h))

    def _merge(self, cards: list[Card], out, dry) -> list[Card]:
        cards = list(cards)
        for i, a in enumerate(cards):
            b = next((x for x in cards[i + 1:] if a is not None and x is not None and same_person(a, x)), None)
            if b is None:
                continue
            keep, drop = (a, b) if len(a.handles) >= len(b.handles) else (b, a)
            out["did"].append(f"{drop.name} merged into {keep.name}")
            if dry:
                continue
            if not self._merged(keep, drop):
                out["did"].pop()
                out["said"].append(MERGE_YOU.format(a=a.name, b=b.name))
                continue
            handles = tuple(dict.fromkeys(keep.handles + drop.handles))
            cards[i], cards[cards.index(b)] = replace(keep, note=keep.note or drop.note, handles=handles), None
        return [c for c in cards if c is not None]

    def _merged(self, keep: Card, drop: Card) -> bool:
        """Only when the card that goes holds nothing but a name, numbers, emails and a note, and both are copied first."""
        a, b = self.app.vcard(keep.id), self.app.vcard(drop.id)
        if not a or not b:
            return False
        props = {re.split(r"[;:]", ln.split(".", 1)[1] if re.match(r"item\d+\.", ln, re.I) else ln)[0].strip().upper()
                 for ln in b.splitlines() if ln.strip() and ln[0] not in " \t"}
        if not props <= PLAIN:
            return False
        try:
            self._write(self.path.parent / "contacts-kept" / f"{int(self.now())}-{re.sub(r'[^A-Za-z0-9]', '', drop.id)[:12]}.json",
                        json.dumps({"keep": [keep.name, keep.note, a], "drop": [drop.name, drop.note, b]}))
        except OSError:
            return False
        return self.app.merge(keep, drop)


def default_contacts_path(home: Path) -> Path:
    return home / "plugins" / "daemons_levels" / "contacts.json"
