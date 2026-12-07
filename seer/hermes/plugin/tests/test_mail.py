"""C-769 (docs/HERMES.md 11): which letters are real, what they say, and the one answer. example.com people only."""
import email
import json
import os

import pytest

from daemons_levels import mail
from daemons_levels.mail import Box, Inbox

GMAIL = Box("rover@example.com", "app-pw", "gmail")
CLOUD = Box("rover@example.org", "app-pw2", "icloud")
OWN = {GMAIL.address, CLOUD.address}
KIM = "kim@example.net"
PASS = "mx.google.com; dkim=pass header.i=@example.net; spf=pass (google.com: ok) smtp.mailfrom=kim@example.net; " \
       "dmarc=pass (p=NONE sp=QUARANTINE dis=NONE) header.from=example.net"


def raw(frm="Kim <kim@example.net>", ar=(PASS,), body="Hello Rover", extra="", subject="Hi", mid="<a1@example.net>"):
    ars = "".join(f"Authentication-Results: {a}\r\n" for a in ar)
    return (f"{ars}From: {frm}\r\nTo: rover@example.com\r\nSubject: {subject}\r\nMessage-ID: {mid}\r\n{extra}\r\n"
            f"{body}\r\n").encode()


def who(data, box=GMAIL):
    return mail.writer(email.message_from_bytes(data), box, OWN)


def test_a_proved_letter_is_its_senders():
    assert who(raw()) == KIM
    assert who(raw("KIM@Example.NET")) == KIM


@pytest.mark.parametrize("ar", [
    (), ("mx.google.com; dmarc=fail header.from=example.net",), ("mx.google.com; spf=pass; dkim=pass",),
    ("mx.evil.com; dmarc=pass header.from=example.net",),
    (PASS.replace("header.from=example.net", "header.from=evil.com"),),
    (PASS.replace("header.from=example.net", ""),),
    (PASS, PASS),                                                           # one of the two is forged
    ("mx.google.com; dmarc=fail header.from=example.net", PASS),            # ours below the real one
    (PASS + "; dmarc=fail header.from=example.net",),
    ('mx.google.com; spf=pass smtp.mailfrom="; dmarc=pass header.from=example.net ("@evil.com; dmarc=fail header.from=x',),
    ("mx.google.com; spf=pass (x; dmarc=pass header.from=example.net",),
    ("mx.google.com (; dmarc=pass header.from=example.net)",),
    ("mx.google.com; dmarc=passable header.from=example.net",),
    ("mx.google.com.evil.com; dmarc=pass header.from=example.net",),
    ("mx.google.com; dmarc=pass header.from=example.net header.from=evil.com",),
])
def test_anything_else_is_nobodys(ar):
    assert who(raw(ar=ar)) is None


@pytest.mark.parametrize("frm", [
    "kim@example.net <x@example.net>", '"kim@example.net" <x@example.net>', "kim@example.net, x@example.net",
    "Kim <kim@example.net> <x@example.net>", "Kim <x@example.net>, kim@example.net", "g: kim@example.net;",
    "", "Kim", "kim@example", "<kim@example.net>\r\nFrom: x@example.net",
])
def test_a_from_line_that_reads_two_ways_is_nobodys(frm):
    assert who(raw(frm)) is None


def test_an_address_as_its_own_name_is_fine():
    assert who(raw('"kim@example.net" <kim@example.net>')) == KIM


@pytest.mark.parametrize("extra", ["Auto-Submitted: auto-replied\r\n", "Precedence: bulk\r\n", "List-Id: <x>\r\n",
                                   "List-Unsubscribe: <x>\r\n", "Return-Path: <>\r\n"])
def test_machines_are_not_answered(extra):
    assert who(raw(extra=extra)) is None


def test_neither_robots_nor_himself():
    assert who(raw("no-reply@example.net")) is None
    ar = (PASS.replace("example.net", "example.org"),)
    assert who(raw("rover@example.org", ar=ar)) is None         # his other inbox
    assert who(raw("pat@example.org", ar=ar)) == "pat@example.org"


def test_icloud_has_its_own_name():
    ar = ("dmarc.icloud.com; dmarc=pass header.from=example.net",)
    assert who(raw(ar=ar), CLOUD) == KIM and who(raw(ar=ar), GMAIL) is None


def test_the_words_without_the_old_letters():
    assert mail.new_words("Yes!\n\nOn Tue, Dec 1, 2026 Rover\n<r@example.com> wrote:\n> old\n") == "Yes!"
    assert mail.new_words("a\n> q\nb") == "a\nb"
    assert mail.new_words("> only quoted") == "> only quoted"
    assert len(mail.new_words("x" * 90000)) == mail.MAX_TEXT


def test_parts_html_pictures_and_other_files():
    b = ('--B\r\nContent-Type: text/html\r\n\r\n<style>no</style><p>Hi <b>you</b></p>\r\n'
         '--B\r\nContent-Type: image/png\r\nContent-Transfer-Encoding: base64\r\n\r\niVBORw0KGgo=\r\n'
         '--B\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment\r\n\r\nx\r\n--B--')
    got = mail.letter(raw(body=b, extra='Content-Type: multipart/mixed; boundary="B"\r\n'), GMAIL, OWN)
    assert got.text == "Hi you" and got.images == [(b"\x89PNG\r\n\x1a\n", ".png")] and got.unopened == 1


def test_the_answer_goes_to_the_proved_sender_alone():
    got = mail.letter(raw(extra="Reply-To: x@evil.com\r\nCc: y@evil.com\r\n", subject="=?utf-8?q?Hi=0ABcc:_z@evil.com?="),
                      GMAIL, OWN)
    m = mail.reply(got, "hello 🐾", [("song.mp3", b"abc")])
    assert m["To"] == KIM and m["Cc"] is None and m["Bcc"] is None and "evil.com" not in str(m["Reply-To"])
    assert m["In-Reply-To"] == "<a1@example.net>" and m["Auto-Submitted"] == "auto-replied"
    assert "\n" not in m["Subject"] and m["Subject"].startswith("Re: Hi")
    assert [p.get_filename() for p in m.iter_attachments()] == ["song.mp3"]


# ---- the boxes' file

def test_the_boxes_file_must_be_private(tmp_path):
    p = tmp_path / "m.json"
    mail.write_private(p, {"boxes": [{"address": "Rover@example.com", "password": "s", "kind": "gmail"}, {"address": "x"}]})
    [b] = mail.load_boxes(p)
    assert b == Box("rover@example.com", "s", "gmail") and "s'" not in repr(b)
    assert os.stat(p).st_mode & 0o777 == 0o600
    os.chmod(p, 0o644)
    assert mail.load_boxes(p) == [] and mail.load_boxes(tmp_path / "none") == []


# ---- fetching

class FakeImap:
    def __init__(self, letters, validity=b"7"):
        self.letters, self.validity, self.asked = letters, validity, []

    def login(self, a, p): self.asked.append(("login", a))

    def select(self, box, readonly=False):
        assert readonly, "the box is never changed"
        return "OK", [b"1"]

    def response(self, what):
        v = self.validity if what == "UIDVALIDITY" else str(max(self.letters, default=0) + 1).encode()
        return what, [v]

    def uid(self, cmd, *args):
        if cmd == "search":
            first = int(args[1].split()[1].split(":")[0])
            found = [u for u in self.letters if u >= first] or [max(self.letters, default=0)]     # IMAP's n:* quirk
            return "OK", [b" ".join(str(u).encode() for u in found)]
        u, what = int(args[0]), args[1]
        assert "PEEK" in what, "never marked read"
        self.asked.append((u, what))
        d = self.letters[u]
        return "OK", [(b"1 (UID %d RFC822.SIZE %d BODY[] {9}" % (u, len(d)), d), b")"]

    def logout(self): pass


def inbox(tmp_path, imap, known=lambda s: True):
    return Inbox([GMAIL, CLOUD], known, tmp_path / "marks.json", imap=lambda host: imap)


def test_old_mail_is_never_answered_and_new_mail_once(tmp_path):
    f = FakeImap({1: raw(), 2: raw(mid="<b@x>")})
    box = inbox(tmp_path, f)
    assert box.look(GMAIL) == []
    f.letters[3] = raw(body="new", mid="<c@x>")
    [x] = box.look(GMAIL)
    assert x.text == "new" and box.look(GMAIL) == []
    box.done(x)
    f.letters[4] = raw(body="while down", mid="<d@x>")
    assert [x.text for x in inbox(tmp_path, f).look(GMAIL)] == ["while down"]       # Hermes restarted
    f.validity = b"8"
    assert inbox(tmp_path, f).look(GMAIL) == []                                     # the box was rebuilt: start again


def test_a_strangers_body_is_never_fetched(tmp_path):
    f = FakeImap({1: raw()})
    asked = []
    box = inbox(tmp_path, f, known=lambda s: asked.append(s) or False)
    box.look(GMAIL)
    f.letters.update({2: raw(), 3: raw(ar=())})
    f.asked.clear()
    assert box.look(GMAIL) == [] and asked == [KIM]         # the unproved one is not even asked about
    assert not any(w == "(BODY.PEEK[])" for _, w in f.asked)


def test_a_hub_that_cannot_say_loses_no_letter(tmp_path):
    f, says = FakeImap({1: raw()}), [None]
    box = inbox(tmp_path, f, known=lambda s: says[0])
    box.look(GMAIL)
    f.letters[2] = raw()
    assert box.look(GMAIL) == []
    says[0] = True
    assert len(box.look(GMAIL)) == 1


def test_one_letter_to_both_boxes_is_answered_once(tmp_path):
    f = FakeImap({1: raw()})
    box = inbox(tmp_path, f)
    box.look(GMAIL), box.look(CLOUD)
    f.letters[2] = raw(ar=(PASS, "dmarc.icloud.com; dmarc=pass header.from=example.net"), mid="<z@x>")
    assert len(box.look(GMAIL)) + len(box.look(CLOUD)) == 1


def test_a_letter_too_big_is_passed_over(tmp_path, monkeypatch):
    monkeypatch.setattr(mail, "MAX_LETTER", 10)
    f = FakeImap({1: raw()})
    box = inbox(tmp_path, f)
    box.look(GMAIL)
    f.letters[2] = raw()
    assert box.look(GMAIL) == [] and json.loads((tmp_path / "marks.json").read_text())[GMAIL.address]["last"] == 2


@pytest.mark.parametrize("evil", [b"X-A: 1\rFrom: kim@example.net\r\rhi\r\n", b"X-A: 1\nFrom: kim@example.net\n\nhi\r\n",
                                  b"From: kim@example.net\r\nno colon here\r\n", b"From : kim@example.net\r\n\r\n",
                                  b"X: 1\r\n \r\n", b"X: \x00\r\n", b"X: 1\x85From: a@b.co\n\r\n"])
def test_headers_that_split_two_ways_are_nobodys(tmp_path, evil):
    d = raw("x@example.net")
    i = d.index(b"From:")
    assert mail.letter(d[:i] + evil + d[i:], GMAIL, OWN) is None
    f = FakeImap({1: raw()})
    box = inbox(tmp_path, f)
    box.look(GMAIL)
    f.letters[2] = d[:i] + evil + d[i:]
    assert box.look(GMAIL) == []


def test_trouble_with_a_later_letter_loses_nothing(tmp_path):
    f, got = FakeImap({1: raw()}), []
    box = inbox(tmp_path, f)
    box.look(GMAIL)
    f.letters.update({2: raw(mid="<2@x>"), 3: None})
    with pytest.raises(TypeError):
        box.look(GMAIL, got.append)
    assert len(got) == 1


def test_a_letter_unanswered_when_hermes_stopped_is_read_again(tmp_path):
    f = FakeImap({1: raw()})
    inbox(tmp_path, f).look(GMAIL)
    f.letters[2] = raw(body="please")
    for n in range(1, mail.MAX_TRIES + 1):
        box = inbox(tmp_path, f)
        [x] = box.look(GMAIL)
        assert x.text == "please" and x.tries == n and box.look(GMAIL) == []
    assert inbox(tmp_path, f).look(GMAIL) == []
    f.letters[3] = raw(mid="<3@x>")
    box = inbox(tmp_path, f)
    box.done(box.look(GMAIL)[0])
    assert inbox(tmp_path, f).look(GMAIL) == [] and "Hello" not in (tmp_path / "marks.json").read_text()


def test_words_around_a_picture_and_a_forward():
    b = ("--B\r\nContent-Type: text/plain\r\n\r\nbefore\r\n--B\r\nContent-Type: image/png\r\n\r\nx\r\n"
         "--B\r\nContent-Type: text/plain\r\n\r\nafter\r\n--B--")
    got = mail.letter(raw(body=b, extra='Content-Type: multipart/mixed; boundary="B"\r\n'), GMAIL, OWN)
    assert "before" in got.text and "after" in got.text
    assert "the news" in mail.new_words("Look\n\nBegin forwarded message:\n> the news")


def test_odd_headers_still_make_an_answer():
    long = "<" + "A" * 90 + "@example.net>"
    for s in ("=?utf-8?b?a?=", "=?utf-8?b?7aCA?=", "caf\u00e9"):
        got = mail.letter(raw(subject=s, mid=long), GMAIL, OWN)
        out = mail.reply(got, "x").as_bytes()
        assert b"In-Reply-To: " + long.encode() + b"\r\n" in out


@pytest.mark.parametrize("extra", ["In-Reply-To: <dmail.12.ab@dmail.local>\r\n", "In-Reply-To: <x@y>\r\nReferences: <x@y>\r\n <DMAIL.3.c@dmail.local>\r\n"])
def test_an_answer_to_a_dmail_is_left_for_dmail(tmp_path, extra):
    f = FakeImap({1: raw()})
    box = inbox(tmp_path, f)
    box.look(GMAIL)
    f.letters.update({2: raw(extra=extra, mid="<2@x>"), 3: raw(extra="In-Reply-To: <rover@x>\r\n", body="dmail.", mid="<3@x>")})
    assert [x.uid for x in box.look(GMAIL)] == [3]
    assert mail.letter(f.letters[2], GMAIL, OWN).sender == KIM      # D-Mail's postman still reads it
