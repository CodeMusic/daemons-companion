#!/usr/bin/env python3
"""C-769: give Rover an inbox (docs/HERMES.md 11). Run it yourself, in a terminal, on the machine Hermes runs on:

    python3 seer/hermes/plugin/mail_setup.py            add or change an inbox
    python3 seer/hermes/plugin/mail_setup.py --check    can each be read, and does its service say who wrote each letter?
    python3 seer/hermes/plugin/mail_setup.py --remove ADDRESS

The password is an APP password, made for this alone and never shown: Google account > Security > App passwords; Apple
account > Sign-In and Security > App-Specific Passwords. It is kept in ~/.hermes/daemons_mail.json, readable by you alone.
Nothing is sent, and no letter is marked read. Hermes starts watching when it is next restarted.
"""
import collections
import email
import getpass
import imaplib
import json
import smtplib
import ssl
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import importlib.util  # noqa: E402

_spec = importlib.util.spec_from_file_location(
    "daemons_mail", Path(__file__).resolve().parent / "daemons_levels" / "mail.py")
mail = importlib.util.module_from_spec(_spec)       # mail.py alone: the plugin itself needs Hermes's newer Python
sys.modules["daemons_mail"] = mail
_spec.loader.exec_module(mail)


def rows(path):
    try:
        got = json.loads(path.read_text()).get("boxes")
        return [r for r in got if isinstance(r, dict)] if isinstance(got, list) else []
    except FileNotFoundError:
        return []


def check(box) -> bool:
    try:
        c = imaplib.IMAP4_SSL(box.doors["imap"], 993, timeout=mail.TIMEOUT, ssl_context=ssl.create_default_context())
        c.login(box.address, box.password)
        c.select("INBOX", readonly=True)
        uids = (c.uid("search", None, "ALL")[1][0] or b"").split()[-30:]
        signed, real = collections.Counter(), 0
        for u in uids:
            row = mail.Inbox._part(c, int(u), "(BODY.PEEK[HEADER])")
            if row is None:
                continue
            m = email.message_from_bytes(row[1])
            s = mail.sender_of(m)
            real += bool(s and mail.proved(m, s, box.doors["authserv"]))
            for a in m.get_all("Authentication-Results") or []:
                signed[(str(a).split(";")[0].split() or ["?"])[0].lower()] += 1
        c.logout()
        print(f"  reading works. Of the last {len(uids)} letters, {real} have a sender this can prove.")
        print("  its service signs as: " + (", ".join(f"{k} ({n})" for k, n in signed.most_common(8)) or "nothing"))
        if uids and not real:
            print(f"  NOTE: none were proved, so Rover would answer nobody here. {box.doors['authserv']} was expected.")
    except Exception as e:
        print(f"  reading does NOT work: {type(e).__name__}. Is it an app password?")
        return False
    try:
        s = smtplib.SMTP(box.doors["smtp"], 587, timeout=mail.TIMEOUT)
        s.starttls(context=ssl.create_default_context())
        s.login(box.address, box.password)
        s.quit()
        print("  sending works (nothing was sent).")
    except Exception as e:
        print(f"  sending does NOT work: {type(e).__name__}.")
        return False
    return True


def main(argv) -> int:
    path = mail.config_path()
    if argv[:1] == ["--check"]:
        boxes = mail.load_boxes(path)
        for b in boxes:
            print(b.address)
            check(b)
        if not boxes:
            print("no inboxes yet")
        return 0
    have = rows(path)
    if argv[:1] == ["--remove"] and len(argv) == 2:
        mail.write_private(path, {"boxes": [r for r in have if r.get("address") != argv[1].lower()]})
        print("removed. Restart Hermes for it to take effect.")
        return 0
    if argv:
        print(__doc__)
        return 2
    address = input("Rover's email address: ").strip().lower()
    guess = "gmail" if address.endswith(("@gmail.com", "@googlemail.com")) else \
        "icloud" if address.endswith(("@icloud.com", "@me.com", "@mac.com")) else ""
    kind = guess or input("gmail or icloud? ").strip().lower()
    if kind not in mail.KINDS or not mail._ADDR.fullmatch(address):
        print("That is not a Gmail or iCloud address this can read.")
        return 1
    password = getpass.getpass("its app password (not shown): ").replace(" ", "").strip()
    print("trying it...")
    if not check(mail.Box(address, password, kind)):
        print("Nothing was saved.")
        return 1
    mail.write_private(path, {"boxes": [r for r in have if r.get("address") != address]
                              + [{"address": address, "password": password, "kind": kind}]})
    print("saved. Hermes watches it from its next restart.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
