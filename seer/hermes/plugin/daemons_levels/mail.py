"""C-769 (docs/HERMES.md 11): reading Rover's inboxes -- which letters are real, and what they say. No Hermes here.

A From line proves nothing: anyone can write anyone's address there. The mail service that RECEIVED the letter checks it
and writes what it found at the top, in an `Authentication-Results` header under its own name. A letter counts only when
the box's own service says `dmarc=pass` for the very domain in From, exactly once; anything doubled, missing or odd is
not proved, and a letter not proved is never read further. DMARC proves the domain: that the domain gives each mailbox
only to its owner (Gmail, iCloud, Outlook do) is trusted, which is one reason nobody's email runs at the Owner's level.

A box is opened read-only and read with BODY.PEEK, so nothing in it is ever marked read, moved or deleted. Letters are
told apart by IMAP's uid: the first look marks where the box stands, so old mail is never answered.
"""
from __future__ import annotations

import email
import email.header
import email.policy
import html.parser
import imaplib
import json
import logging
import os
import re
import smtplib
import ssl
import stat
import threading
from dataclasses import dataclass, field
from email.message import EmailMessage
from email.utils import formataddr, formatdate, make_msgid
from pathlib import Path

log = logging.getLogger("daemons_levels.mail")

KINDS = {       # each service's doors, and the name it signs its DMARC finding with
    "gmail": {"imap": "imap.gmail.com", "smtp": "smtp.gmail.com", "authserv": "mx.google.com"},
    "icloud": {"imap": "imap.mail.me.com", "smtp": "smtp.mail.me.com", "authserv": "dmarc.icloud.com"},
}
TIMEOUT = 30
MAX_TRIES = 3                       # times one letter is taken, across restarts
PER_LOOK = 25                       # letters looked at in one box in one go
MAX_LETTER = 15_000_000             # bytes; a bigger one is passed over
MAX_TEXT = 20_000
MAX_IMAGES, MAX_IMAGE = 4, 8_000_000
IMAGE_EXTS = {"image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif", "image/webp": ".webp"}

_ADDR = re.compile(r"[a-z0-9._%+'\-]+@(?:[a-z0-9](?:[a-z0-9\-]*[a-z0-9])?\.)+[a-z]{2,}")
_ANGLE = re.compile(r"([^<>]*)<([^<>\s]+)>")
_MSGID = re.compile(r"<[^<>\s]{1,400}>")
_ROBOTS = ("noreply", "no-reply", "no_reply", "donotreply", "do-not-reply", "mailer-daemon", "postmaster")


@dataclass(frozen=True)
class Box:
    address: str
    password: str = field(repr=False)
    kind: str = "gmail"

    @property
    def doors(self) -> dict:
        return KINDS[self.kind]


@dataclass
class Letter:
    box: Box
    sender: str
    subject: str = ""
    message_id: str = ""
    references: str = ""
    text: str = ""
    images: list = field(default_factory=list)      # (bytes, extension)
    unopened: int = 0                               # attachments that were not opened
    uid: int = 0
    tries: int = 0


# ---- the boxes

def config_path(env=None) -> Path:
    env = os.environ if env is None else env
    return Path(env.get("HERMES_HOME") or Path.home() / ".hermes") / "daemons_mail.json"


def load_boxes(path: Path | str | None = None) -> list[Box]:
    """The boxes mail_setup.py wrote; none when there is no file, or when anyone but its owner could read it."""
    p = Path(path) if path is not None else config_path()
    try:
        if stat.S_IMODE(p.stat().st_mode) & 0o077:
            log.error("daemons_levels: %s can be read by others, so it is not used: chmod 600 it", p)
            return []
        rows = json.loads(p.read_text()).get("boxes")
    except FileNotFoundError:
        return []
    except (OSError, ValueError, AttributeError):
        log.error("daemons_levels: %s could not be read", p)
        return []
    out = []
    for r in rows if isinstance(rows, list) else []:
        if not isinstance(r, dict):
            continue
        a, pw, kind = r.get("address"), r.get("password"), r.get("kind")
        if isinstance(a, str) and _ADDR.fullmatch(a.lower()) and isinstance(pw, str) and pw and kind in KINDS:
            out.append(Box(a.lower(), pw, kind))
        else:
            log.error("daemons_levels: a box in %s is not filled in right; it is left out", p)
    return out


def write_private(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    tmp = path.with_name(path.name + ".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        json.dump(data, f, indent=1, sort_keys=True)
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)


# ---- who wrote it

_LINE = re.compile(rb"[!-9;-~]+:")


def parse(raw: bytes):
    """The letter parsed, or None when its headers could be split into lines two ways: Python ends a line at a lone CR or
    LF and a mail service does not, so one could see a From line the other never checked."""
    for i, line in enumerate(raw.partition(b"\r\n\r\n")[0].rstrip(b"\r\n").split(b"\r\n")):
        if b"\r" in line or b"\n" in line or b"\x00" in line or not line.strip():
            return None
        if not (_LINE.match(line) or (i and line[:1] in b" \t")):
            return None
    return email.message_from_bytes(raw, policy=email.policy.compat32)


def sender_of(msg) -> str | None:
    """The one plain address in the one From line; None for anything that could be read two ways."""
    rows = msg.get_all("From") or []
    if len(rows) != 1:
        return None
    raw = re.sub(r"\r?\n(?=[ \t])", "", str(rows[0])).strip()
    if "\n" in raw or "\r" in raw:
        return None
    m = _ANGLE.fullmatch(raw)
    addr = (m.group(2) if m else raw).lower()
    if not _ADDR.fullmatch(addr):
        return None
    shown = m.group(1).strip().strip('"').strip().lower() if m else ""
    if "@" in shown and shown != addr:
        return None                     # a name dressed as another address
    return addr


def _bare(value: str) -> str | None:
    """A header's value with quoted strings and (comments) taken out; None when either is left open."""
    out, depth, quoted, i = [], 0, False, 0
    while i < len(value):
        c = value[i]
        if c == "\\" and (quoted or depth):
            i += 2
            continue
        if quoted:
            quoted = c != '"'
        elif c == '"' and not depth:
            quoted = True
            out.append("Q")
        elif c == "(":
            depth += 1
        elif c == ")":
            if not depth:
                return None
            depth -= 1
            out.append(" ")
        elif not depth:
            out.append(c)
        i += 1
    return None if quoted or depth else "".join(out)


def proved(msg, sender: str, authserv: str) -> bool:
    """Did the service this box belongs to find that `sender`'s domain really sent this?"""
    found = []
    for raw in msg.get_all("Authentication-Results") or []:
        raw = re.sub(r"\s+", " ", str(raw))
        bare = _bare(raw)
        if bare is None:
            if authserv in raw.lower():
                return False
            continue
        head = bare.split(";", 1)[0].split()
        if head and head[0].lower() == authserv:
            found.append((raw, bare))
    if len(found) != 1:
        return False                    # none, or one of them is a forgery
    raw, bare = found[0]
    if len(re.findall(r"\bdmarc\s*=", raw, re.I)) != 1:     # counted in the raw value: nothing may hide a second
        return False
    for part in bare.split(";")[1:]:
        words = re.sub(r"\s*=\s*", "=", part.strip().lower()).split()
        if words and words[0] == "dmarc=pass":
            return [w for w in words if w.startswith("header.from=")] == ["header.from=" + sender.split("@")[1]]
    return False


def automatic(msg, sender: str) -> bool:
    """Is this a list, a robot, or another machine's reply? Those are never answered (nor two machines set talking)."""
    local = sender.split("@")[0]
    if any(r in local for r in _ROBOTS):
        return True
    if (str(msg.get("Auto-Submitted") or "no")).strip().lower() != "no":
        return True
    if (str(msg.get("Precedence") or "")).strip().lower() in ("bulk", "list", "junk"):
        return True
    if any(msg.get(h) for h in ("List-Id", "List-Unsubscribe", "X-Autoreply", "X-Autorespond")):
        return True
    return str(msg.get("Return-Path") or "").strip() == "<>"


def answers_dmail(msg) -> bool:
    """Does it answer a letter D-Mail sent from this same address (T-793)? D-Mail's own postman answers those. Asked by
    Inbox alone: the postman uses this module's `writer` and `letter`, which must still see them."""
    return any(re.search(r"<dmail\.", str(v), re.I) for h in ("In-Reply-To", "References") for v in msg.get_all(h) or [])


def writer(msg, box: Box, own) -> str | None:
    """Whose letter this is, if it is a person's and it is proved to be theirs."""
    s = sender_of(msg)
    if s is None or s in own or automatic(msg, s) or not proved(msg, s, box.doors["authserv"]):
        return None
    return s


# ---- what it says

class _Words(html.parser.HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.hidden = [], 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "head"):
            self.hidden += 1
        elif tag in ("br", "p", "div", "li", "tr"):
            self.out.append("\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style", "head") and self.hidden:
            self.hidden -= 1

    def handle_data(self, data):
        if not self.hidden:
            self.out.append(data)


def _decoded(part) -> str:
    data = part.get_payload(decode=True) or b""
    try:
        return data.decode(part.get_content_charset() or "utf-8", "replace")
    except (LookupError, ValueError):
        return data.decode("utf-8", "replace")


def _of_html(text: str) -> str:
    w = _Words()
    w.feed(text)
    w.close()
    return "".join(w.out)


_WROTE = re.compile(r"^On\b[^\n]{4,200}(?:\n[^\n]{0,200})?\bwrote:\s*$", re.M)
_OLD = re.compile(r"^(?:-{2,}\s*Original Message\s*-{2,}|_{10,})\s*$", re.M | re.I)


_FORWARD = re.compile(r"^>?\s*(?:Begin forwarded message:|-{2,}\s*Forwarded message\s*-{2,})", re.M | re.I)


def new_words(text: str) -> str:
    """The letter without the older ones quoted under it; all of it when nothing would be left."""
    t = text.replace("\r\n", "\n").replace("\x00", "").strip()
    if _FORWARD.search(t):
        return t[:MAX_TEXT]             # what is quoted is what was sent
    cut = t
    for rx in (_WROTE, _OLD):
        m = rx.search(cut)
        if m:
            cut = cut[:m.start()]
    cut = "\n".join(line for line in cut.split("\n") if not line.startswith(">"))
    cut = re.sub(r"\n{3,}", "\n\n", cut).strip()
    return (cut or t)[:MAX_TEXT]


def _header(value) -> str:
    try:
        s = str(email.header.make_header(email.header.decode_header(str(value or ""))))
    except Exception:                   # a malformed subject is still a letter
        s = str(value or "")
    s = s.encode("utf-8", "replace").decode("utf-8")
    return re.sub(r"[\x00-\x1f\x7f\s]+", " ", s).strip()[:200]


def letter(raw: bytes, box: Box, own) -> Letter | None:
    """The whole letter, read; None when it is not a proved person's after all."""
    msg = parse(raw)
    sender = writer(msg, box, own) if msg is not None else None
    if sender is None:
        return None
    plain, marked, images, unopened = [], [], [], 0     # Apple Mail splits a letter's words around its pictures
    for part in msg.walk():
        if part.is_multipart():
            continue
        kind = part.get_content_type()
        attached = part.get_content_disposition() == "attachment"
        if kind == "text/plain" and not attached:
            plain.append(_decoded(part))
        elif kind == "text/html" and not attached:
            marked.append(_decoded(part))
        elif kind in IMAGE_EXTS and len(images) < MAX_IMAGES:
            data = part.get_payload(decode=True) or b""
            if data and len(data) <= MAX_IMAGE:
                images.append((data, IMAGE_EXTS[kind]))
            else:
                unopened += 1
        else:
            unopened += 1
    body = "\n".join(plain)
    if not body.strip():
        body = "\n".join(_of_html(h) for h in marked)
    ids = _MSGID.findall(str(msg.get("References") or ""))[-20:]
    mid = _MSGID.fullmatch(str(msg.get("Message-ID") or "").strip())
    return Letter(box, sender, _header(msg.get("Subject")), mid.group(0) if mid else "", " ".join(ids),
                  new_words(body), images, unopened)


# ---- fetching

class Inbox:
    """Reads the boxes. Each letter taken is kept on the marks file (its number only, no words) until `done`, so one that
    was being answered when Hermes stopped is read again, up to MAX_TRIES times. `known(sender)` answers True, False, or None (the hub cannot say now: the box waits)."""

    def __init__(self, boxes, known, marks_path: Path | str, imap=None):
        self.boxes, self.known, self.path = list(boxes), known, Path(marks_path)
        self.own = {b.address for b in self.boxes}
        self.imap = imap or (lambda host: imaplib.IMAP4_SSL(host, 993, timeout=TIMEOUT,
                                                            ssl_context=ssl.create_default_context()))
        self._lock = threading.Lock()
        self._marks = self._load()
        self._started: set[str] = set()     # boxes whose unanswered letters have been read again
        self._met: list[str] = []       # message ids taken in, so a letter sent to both boxes is answered once

    def _load(self) -> dict:
        try:
            d = json.loads(self.path.read_text())
            return {a: m for a, m in d.items() if isinstance(m, dict) and isinstance(m.get("last"), int)}
        except (OSError, ValueError, AttributeError):
            return {}

    def _mark(self, box: Box, last: int | None = None, validity: str | None = None, **pending) -> None:
        """Keep how far a box has been read; `pending`: uid -> times taken, or None once it is answered."""
        with self._lock:
            m = {"validity": validity, "last": 0, "pending": {}} if validity else dict(self._marks[box.address])
            m["last"] = m["last"] if last is None else last
            waiting = {**(m.get("pending") or {}), **pending}
            m["pending"] = {u: n for u, n in waiting.items() if n is not None}
            self._marks[box.address] = m
            write_private(self.path, self._marks)   # raises if it cannot be kept: better unread than read twice

    def done(self, got: Letter) -> None:
        if str(got.uid) in ((self._marks.get(got.box.address) or {}).get("pending") or {}):
            try:
                self._mark(got.box, **{str(got.uid): None})
            except OSError:
                log.warning("daemons_levels: could not note that a letter was answered")

    def look(self, box: Box, take=None):
        """The new letters in one box, from people the hub knows; each is also given to `take` the moment it is read, so
        trouble with a later one loses nothing. Raises what imaplib raises."""
        c = self.imap(box.doors["imap"])
        try:
            c.login(box.address, box.password)
            ok, _ = c.select("INBOX", readonly=True)
            if ok != "OK":
                raise imaplib.IMAP4.error("the inbox could not be opened")
            validity = _number(c.response("UIDVALIDITY"))
            following = _number(c.response("UIDNEXT"))
            if validity is None:
                raise imaplib.IMAP4.error("the inbox did not say which it is")
            mark = self._marks.get(box.address)
            if mark is None or mark.get("validity") != validity:
                last = int(following) - 1 if following else max(self._uids(c, 1), default=0)
                self._mark(box, last, validity)
                self._started.add(box.address)
                return []
            out = []

            def keep(got, tries):
                got.tries = tries
                out.append(got)
                if take is not None:
                    take(got)

            if box.address not in self._started:
                for u, n in sorted((mark.get("pending") or {}).items(), key=lambda p: int(p[0])):
                    got = self._take(c, box, int(u)) if n < MAX_TRIES else None
                    if got is False:
                        return out
                    self._mark(box, **{u: n + 1 if got is not None else None})
                    if got is not None:
                        keep(got, n + 1)
                self._started.add(box.address)
            for uid in sorted(u for u in self._uids(c, mark["last"] + 1) if u > mark["last"])[:PER_LOOK]:
                got = self._take(c, box, uid)
                if got is False:
                    break               # the hub cannot say: this letter and those after it wait
                self._mark(box, uid, **({str(uid): 1} if got is not None else {}))
                if got is not None:
                    keep(got, 1)
            return out
        finally:
            try:
                c.logout()
            except Exception:
                pass

    @staticmethod
    def _uids(c, first: int) -> list[int]:
        ok, data = c.uid("search", None, f"UID {first}:*")
        if ok != "OK":
            raise imaplib.IMAP4.error("the inbox could not be searched")
        return [int(u) for u in (data[0] or b"").split()] if data else []

    @staticmethod
    def _part(c, uid: int, what: str):
        ok, data = c.uid("fetch", str(uid), what)
        if ok != "OK":
            raise imaplib.IMAP4.error("a letter could not be read")
        for row in data or []:
            if isinstance(row, tuple) and len(row) > 1:
                return row
        return None

    def _take(self, c, box: Box, uid: int):
        """A Letter; None to pass it over; False to wait. The body is fetched only once the headers have passed."""
        row = self._part(c, uid, "(RFC822.SIZE BODY.PEEK[HEADER])")
        if row is None:
            return None
        size = re.search(rb"RFC822\.SIZE (\d+)", row[0] if isinstance(row[0], bytes) else b"")
        try:
            head = parse(row[1])
            sender = writer(head, box, self.own) if head is not None else None
        except Exception:
            log.exception("daemons_levels: a letter's headers could not be read; it is passed over")
            return None
        if sender is None or answers_dmail(head):
            return None
        known = self.known(sender)
        if known is None:
            return False
        if not known or (size and int(size.group(1)) > MAX_LETTER):
            return None
        row = self._part(c, uid, "(BODY.PEEK[])")
        if row is None:
            return None
        try:
            got = letter(row[1], box, self.own)
        except Exception:
            log.exception("daemons_levels: a letter could not be read; it is passed over")
            return None
        if got is None or got.sender != sender:
            return None
        if got.message_id:
            if got.message_id in self._met:
                return None
            self._met = (self._met + [got.message_id])[-500:]
        got.uid = uid
        return got


def _number(answer) -> str | None:
    try:
        v = answer[1][0]
        v = v.decode() if isinstance(v, bytes) else str(v)
        return v if v.isdigit() else None
    except (IndexError, TypeError, AttributeError):
        return None


# ---- sending

def reply(to: Letter, text: str, files=()) -> EmailMessage:
    """The answer to `to`: to its proved sender alone, whatever its Reply-To or Cc said."""
    m = EmailMessage(policy=email.policy.SMTP.clone(max_line_length=998))     # a long id must not be folded or encoded
    m["From"] = formataddr(("RoverByte", to.box.address))
    m["To"] = to.sender
    subject = to.subject or "hello"                 # DRAFT: the subject of an answer to a letter that had none
    m["Subject"] = subject if subject.lower().startswith("re:") else "Re: " + subject
    m["Date"] = formatdate(localtime=True)
    m["Message-ID"] = make_msgid(domain=to.box.address.split("@")[1])
    m["Auto-Submitted"] = "auto-replied"            # RFC 3834: another machine must not answer it
    if to.message_id:
        m["In-Reply-To"] = to.message_id
        m["References"] = (to.references + " " + to.message_id).strip()
    m.set_content(text or "🐾")
    for name, data in files:
        m.add_attachment(data, maintype="application", subtype="octet-stream", filename=name)
    return m


def send(box: Box, msg: EmailMessage, smtp=None) -> None:
    make = smtp or (lambda host: smtplib.SMTP(host, 587, timeout=TIMEOUT))
    c = make(box.doors["smtp"])
    try:
        c.starttls(context=ssl.create_default_context())
        c.login(box.address, box.password)
        c.send_message(msg)
    finally:
        try:
            c.quit()
        except Exception:
            pass
