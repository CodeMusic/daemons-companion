"""C-792: who may text is kept in Rover's contacts. Only 555 numbers and @example.com handles."""
import json
import sqlite3
import stat

import pytest

from daemons_levels import contacts as c
from daemons_levels.contacts import Card, Contacts, handle_of, level_of, same_person

A, B, HOME, MAIL, ME = "+16135550101", "+16135550102", "+16135550103", "kim@example.com", "+16135550100"
TYPES = {"owner": "Owner", "family": "Family", "friend": "Friend", "acquaintance": "Acquaintance"}


class Hub:
    def __init__(self):
        self.up, self.people, self.n, self.old, self.stale = True, {}, 0, False, False

    def put(self, name, type_, *handles):
        self.n += 1
        self.people[f"p{self.n}"] = {"name": name, "type": type_, "handles": list(handles)}
        return f"p{self.n}"

    def of(self, h):
        return next((i for i, p in self.people.items() if h in p["handles"]), None)

    def ask(self, h, chat):
        if not self.up:
            return None, False
        i = self.of(h)
        if h == ME:
            return {"known": True, "level": {"id": "owner"}, "person": None, "hash": h}, True
        return ({"known": bool(i), "level": {"id": self.people[i]["type"]} if i else None,
                 "person": {"id": i, "name": "x"} if i else None, "hash": h}, not self.stale)

    def state(self):
        return {"types": [{"id": i, "name": n} for i, n in TYPES.items()],
                "people": [{"id": i, "shown": ["…"] * len(p["handles"])} for i, p in self.people.items()]} if self.up else None

    def new_person(self, name, t, h):
        return self.put(name, t, h)

    def set_person_type(self, i, t):
        self.people[i]["type"] = t
        return True

    def join_person(self, i, o):
        assert self.people[i]["type"] == self.people[o]["type"]
        self.people[i]["handles"] += self.people.pop(o)["handles"]
        return True

    def drop_handle(self, i, h):
        if self.old:
            return False
        self.people[i]["handles"].remove(h)
        return True

    def remove_person(self, i):
        del self.people[i]
        return True


class App:
    def __init__(self):
        self.merged, self.card = [], "BEGIN:VCARD\nVERSION:3.0\nN:x\nitem1.TEL;type=CELL:1\n  folded\nEND:VCARD\n"

    def vcard(self, i):
        return self.card

    def merge(self, k, d):
        self.merged.append((k.id, d.id))
        return True


@pytest.fixture
def w(tmp_path):
    class W:
        pass
    w = W()
    w.hub, w.app, w.cards, w.said, w.t, w.tells = Hub(), App(), [], [], [1e9], True
    w.c = Contacts(w.hub, tmp_path / "contacts.json", lambda: {ME}, lambda: w.cards, w.app,
                   lambda x: w.tells and (w.said.append(x) or True), now=lambda: w.t[0])
    return w


def test_a_number_is_the_same_however_it_is_written():
    for s in ("(613) 555-0101", "+1 (613) 555-0101", "1 613 555 0101", "6135550101", "‪+1 (613) 555-0101‬"):
        assert handle_of(s) == A, s
    assert handle_of(" Kim@Example.com ") == MAIL and handle_of("+44 20 7946 0000") == "+442079460000"
    for s in ("555-0101", "", None, "a b@example.com", "a@example.com,b@example.com", "*67"):
        assert handle_of(s) is None, s


def test_the_note_is_the_one_word():
    assert [level_of(n, TYPES) for n in ("Family", " friend\n", "ADMIN", "Acquaintance.")] == ["family", "friend", "owner", "acquaintance"]
    assert all(level_of(n, TYPES) is None for n in ("", "not an admin", "Family Admin", "famly"))


def test_a_cards_handles_are_let_in_as_one_person(w):
    w.cards = [Card("1", "Kim", "Family", (A, MAIL))]
    assert w.c.run()["ok"] and w.said == []
    assert [(p["type"], p["handles"]) for p in w.hub.people.values()] == [("family", [A, MAIL])]
    assert w.c.run()["did"] == []
    assert stat.S_IMODE(w.c.path.stat().st_mode) == 0o600


def test_the_note_moves_someone_already_let_in(w):
    w.hub.put("Kim", "family", A)
    w.cards = [Card("1", "Kim", "Friend", (A,))]
    w.c.run()
    assert w.hub.people["p1"]["type"] == "friend"


def test_no_level_a_new_one_is_a_friend_a_known_one_stays_and_it_is_said_once(w):
    w.hub.put("Kim", "family", A)
    w.cards = [Card("1", "Kim", "", (A, MAIL)), Card("2", "Pat", "famly", (B,))]
    w.c.run()
    assert w.hub.people["p1"] == {"name": "Kim", "type": "family", "handles": [A, MAIL]} and w.hub.people[w.hub.of(B)]["type"] == "friend"
    w.c.run()
    assert len(w.said) == 1 and "Kim" in w.said[0] and "Pat" in w.said[0]
    w.cards[1] = Card("2", "Pat", "Friend", (B,))
    w.c.run()
    w.cards[1] = Card("2", "Pat", "??", (B,))
    w.c.run()
    assert len(w.said) == 2


def test_a_notice_that_could_not_be_left_is_tried_again(w):
    w.tells, w.cards = False, [Card("2", "Pat", "", (B,))]
    w.c.run()
    w.tells = True
    w.c.run()
    assert len(w.said) == 1


def test_nobody_is_made_an_admin_here(w):
    w.cards = [Card("1", "Me", "Admin", (ME, A)), Card("2", "Pat", "Admin", (B,))]
    w.c.run()
    assert w.hub.people == {} and A in w.said[0] and B in w.said[0] and ME not in w.said[0]


def test_the_owners_own_handle_is_never_lowered(w):
    w.cards = [Card("1", "Me", "Friend", (ME,))]
    assert w.c.run()["did"] == [] and ME in w.said[0]


def test_a_handle_on_two_cards_joins_nobody(w):
    w.cards = [Card("1", "Kim", "Family", (A, HOME)), Card("2", "Pat", "Friend", (B, HOME))]
    w.c.run()
    assert sorted(p["handles"] for p in w.hub.people.values()) == [[A], [B]] and HOME in w.said[0]


def test_a_handle_off_every_card_comes_off_the_list_and_a_hand_added_one_stays(w):
    w.hub.put("Byhand", "friend", "+16135550150")
    w.cards = [Card("1", "Kim", "Family", (A, MAIL)), Card("2", "Pat", "Friend", (B,))]
    w.c.run()
    w.cards = [Card("1", "Kim", "Family", (MAIL,))]
    w.c.run()
    assert sorted(p["handles"] for p in w.hub.people.values()) == [["+16135550150"], [MAIL]]


def test_a_hub_that_cannot_drop_a_handle_is_told_of(w):
    w.cards, w.hub.old = [Card("1", "Kim", "Family", (A, MAIL))], True
    w.c.run()
    w.cards = [Card("1", "Kim", "Family", (MAIL,))]
    w.c.run()
    assert w.hub.of(A) and A in w.said[0]


def test_most_of_them_gone_at_once_takes_nobody_off(w):
    w.cards = [Card(str(i), "K", "Friend", (f"+1613555020{i}",)) for i in range(5)]
    w.c.run()
    w.cards = w.cards[:1]
    w.c.run()
    assert len(w.hub.people) == 5 and "nobody" in w.said[0]


@pytest.mark.parametrize("cards", [None, []])
def test_contacts_that_cannot_be_read_change_nothing(w, cards):
    w.cards = [Card("1", "Kim", "Family", (A,))]
    w.c.run()
    w.cards = cards
    assert not w.c.run()["ok"] and w.hub.of(A) and len(w.said) == 1


@pytest.mark.parametrize("how", ["up", "stale"])
def test_a_hub_not_answering_changes_nothing_and_is_tried_again_in_an_hour(w, how):
    w.cards = [Card("1", "Kim", "Family", (A,))]
    setattr(w.hub, how, how == "stale")
    assert not w.c.run()["ok"] and w.hub.people == {} and w.said == [] and not w.c.due()
    w.t[0] += c.RETRY
    assert w.c.due()


def test_once_a_day(w):
    w.cards = [Card("1", "Kim", "Family", (A,))]
    assert w.c.due() and w.c.run()["ok"]
    w.t[0] += c.DAY - 1
    assert not w.c.due()
    w.t[0] += 1
    assert w.c.due()


def test_dry_changes_nothing(w):
    w.hub.put("Kim", "family", A)
    w.cards = [Card("1", "Kim", "Friend", (A, MAIL)), Card("2", "Christopher Ng", "", (B,)), Card("3", "Chris Ng", "", (B,))]
    out = w.c.run(dry=True)
    assert len(out["did"]) == 3 and w.hub.people["p1"] == {"name": "Kim", "type": "family", "handles": [A]}
    assert not w.c.path.exists() and w.said == [] and w.app.merged == []


CHRIS, TOPHER = Card("1", "Chris Ng", "", (B,)), Card("2", "Christopher Ng", "Family", (B, MAIL))


def test_one_person_on_two_cards_is_merged_with_a_copy_kept(w):
    w.cards = [CHRIS, TOPHER]
    w.c.run()
    assert w.app.merged == [("2", "1")] and [p["handles"] for p in w.hub.people.values()] == [[B, MAIL]] and w.said == []
    kept = list((w.c.path.parent / "contacts-kept").iterdir())
    assert len(kept) == 1 and stat.S_IMODE(kept[0].stat().st_mode) == 0o600 and json.loads(kept[0].read_text())["drop"][0] == "Chris Ng"


@pytest.mark.parametrize("card", [None, "BEGIN:VCARD\nN:x\nADR:somewhere\nEND:VCARD", "BEGIN:VCARD\nPHOTO;x:y\nEND:VCARD"])
def test_a_card_that_holds_more_is_left_to_the_owner(w, card):
    w.cards, w.app.card = [CHRIS, TOPHER], card
    w.c.run()
    assert w.app.merged == [] and "one person" in w.said[0]


@pytest.mark.parametrize("a, b", [
    (CHRIS, Card("2", "Chris Ng (work)", "", (B,))),                    # kept apart on purpose
    (CHRIS, Card("2", "Dana Ng", "", (B,))),                            # a shared home phone
    (CHRIS, Card("2", "Chris Ng", "", (A,))),                           # a name alone
    (Card("1", "Chris Ng", "", (A, B)), Card("2", "Chris Ng", "", (B, HOME))),
    (Card("1", "Chris Ng", "Friend", (B,)), TOPHER),                    # two levels
    (Card("1", "Mom", "Family", (B,)), Card("2", "Dad", "Family", (B,))),
    (Card("1", "Chris Ng", "", (B,), False), TOPHER),                   # a number on it could not be read
])
def test_not_plainly_one_person(a, b):
    assert not same_person(a, b) and not same_person(b, a) and same_person(CHRIS, TOPHER)


def test_reads_the_address_book(tmp_path):
    assert c.read(tmp_path) is None
    d = tmp_path / "Sources" / "X"
    d.mkdir(parents=True)
    f = d / "AddressBook-v22.abcddb"
    f.write_bytes(b"not a database, not at all")
    assert c.read(tmp_path) is None
    f.unlink()
    db = sqlite3.connect(f)
    db.executescript("""CREATE TABLE ZABCDRECORD (Z_PK, ZUNIQUEID, ZFIRSTNAME, ZLASTNAME, ZORGANIZATION);
      CREATE TABLE ZABCDPHONENUMBER (Z_PK, ZOWNER, ZFULLNUMBER, ZORDERINGINDEX); CREATE TABLE ZABCDEMAILADDRESS (Z_PK, ZOWNER, ZADDRESS, ZORDERINGINDEX);
      CREATE TABLE ZABCDNOTE (ZCONTACT, ZTEXT);
      INSERT INTO ZABCDRECORD VALUES (1,'u1','Kim ','Ng',NULL),(2,'u2','Nobody',NULL,NULL),(3,'u3',NULL,NULL,'Shop');
      INSERT INTO ZABCDPHONENUMBER VALUES (1,1,'+1 613 555 0102',1),(2,1,'(613) 555-0101',0),(3,3,'555-0199',0),(4,1,'+1 613 555 0101',2);
      INSERT INTO ZABCDEMAILADDRESS VALUES (1,1,'Kim@Example.com',0),(2,3,'shop@example.com',0);
      INSERT INTO ZABCDNOTE VALUES (1,'Family ');""")
    db.commit()
    db.close()
    assert c.read(tmp_path) == [Card("u1", "Kim Ng", "Family", (A, B, MAIL)), Card("u3", "Shop", "", ("shop@example.com",), False)]


def test_a_handle_to_skip_is_never_let_in_and_stays_skipped(w):
    w.c.path.write_text(json.dumps({"at": 0, "on": {}, "told": [], "skip": [B]}))
    w.cards = [Card("1", "Kim", "Family", (A, B))]
    for _ in range(2):
        w.c.run()
    assert [p["handles"] for p in w.hub.people.values()] == [[A]] and json.loads(w.c.path.read_text())["skip"] == [B] and w.said == []
