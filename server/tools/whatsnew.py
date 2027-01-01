#!/usr/bin/env python3
"""C-318: WHAT'S NEW, drawn from history -- every TestFlight build C-210 records, with the commits that went into it.

Each build is paired with the commit it was archived from (C-210's row names it), and the commits between one build and
the next that touched the app or the server are grouped by the ticket they name; the ticket's title (TODO.md) is the
section's header and each commit's subject, its ticket stripped, a line under it. Commits that name no ticket go under
THE GAME when they bring a ROM release, and under ALSO otherwise. Writes server/data/whatsnew.json, which the app and the
hub both read (the app's own build is the newest entry in it when it is bundled).

  python3 server/tools/whatsnew.py                 # report what it would write
  python3 server/tools/whatsnew.py --write         # write it
  python3 server/tools/whatsnew.py --write --build 964   # and a build about to be archived, from HEAD

Run from the companion's root. Every word it writes is the commits' own; the headers are TODO.md's.

C-339, SET UP: a section whose ticket needs setting up carries "setup", copied from server/data/whatsnew_setup.json
(kept by hand, one entry per ticket: title, steps, and optionally needs, where, wiki, book, draft -- that file's
"about" says what each is). WHAT'S NEW shows SET UP › on that section and opens the steps. A release that adds a
device, a server or a setting adds its ticket there before running this; the report names any ticket it holds that
no build mentions.
"""
import json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "server/data/whatsnew.json"
SETUP = ROOT / "server/data/whatsnew_setup.json"     # C-339: each ticket's setup steps, by hand
PATHS = ["app", "server/src", "server/data"]          # what reaches a build: the app, the rules it runs, its data
FIRST = 930                                           # the first TestFlight build
# C-210 names most builds' commits in its own words; these it names another way
KNOWN = {932: "a449dbc", 951: "0b6a659", 987: "1258a4f", 998: "3e65c32", 999: "ec81aac",
         1003: "4620546", 1004: "d62d227", 1005: "31fce68", 1006: "fbc57b8", 1007: "d64d4d5", 1008: "0de2d3a", 1009: "2a7de1e", 1010: "2be231a2", 1011: "2d75aef5", 1012: "8dab4ef9", 1013: "21ad596f", 1014: "3a54d375", 1015: "0d5fbf09",
         1021: "213e09a3", 1022: "7f500b85"}   # 998, 999: recorded in prose; 987: C-210 names a commit no longer in history (C-739);
# 1003 to 1006: recorded only in C-210's notes, which the mirror's row does not carry, so each later build dropped them
# 1012 to 1015 are the numbers they were archived with; App Store Connect took each as one more (1015 is TestFlight's
# 1016: the archive's Info.plist, Distributions.0.uploadedBuildNumber), so there is no 1016 here and 1017 is 1017
# a ticket whose title the user's later word overtook, and the lines that would tell the old one (C-663, 2026-12-07)
TITLES = {"C-663": "TRAIN becomes LEARN"}
OVERTAKEN = {"TRAIN is TEACH, everywhere it is read (C-663)", "TEACH is LEARN, everywhere it is read (C-663)",
             "C-663: TEACH in SET UP's widget step, and three of the docs the review found"}
# one commit told in its own words, where its ticket's are an earlier build's (DRAFT)
SAID = {"CHAT's Sing is heard at once, at home and away: its own verse from this phone, then the new one about what was said (C-801)":
        ("SING, AT ONCE", ["Sing in CHAT starts on the tap: the daemon sings its own verse, kept on this phone, at home or away",
                           "Then, if the hub has it in time, a new verse about what you said",
                           "Away from home the singing voice is heard now, not the tune alone"])}
# a ticket told in these words instead of its commits' (which end in its id): its title, and its lines (DRAFT)
WORDS = {"C-861": ("THE STREAM, no longer a draft",
                   ["LISTEN no longer marks THE STREAM a draft",
                    "Five books are read aloud again from their newer words: THE STREAM, THE PLAYER'S MANUAL, THE COMPANION, THE SITE and EMBODIED. Where one is kept, LISTEN fetches the newer reading"]),
         "C-562": ("TWILIGHT: a drift from where your mind is",
                   ["REVERIE, SLEEP: before TWILIGHT plays, tap from memory the beat of a song a daemon of yours sings",
                    "Tapped faster than the song goes, it begins higher; slower, it begins lower. Your latest heart rate will do instead, or SKIP",
                    "Then down two and up one, to the edge of sleep and under it, and home again"]),
         "C-816": ("THREE BOOKS TO HEAR",
                   ["LIBRARY: THE SPELL LEFT RUNNING has LISTEN now, read by the Sorcerer",
                    "HISTORY AND STUDY: THE STREAM, the lectures of the MARKS and the ROOTS taught in full, to read and to hear",
                    "HISTORY AND STUDY: SUNG INTO BEING, every daemon's song by its key, and in its recording each daemon sings its own verse"]),
         "C-779": ("YOUR JOURNAL IN WHAT IT MAKES",
                   ["SETTINGS, VOICES, THE MIND: choose where your journal may go when a painting, a song or a sleep sound is made",
                    "AUTO, the default, tries your own machines first for what matters, and a mind out in the world never sees your journal"]),
         "C-795": ("CHAT: write to any daemon you have brought out of the game",
                   ["DAEMON, CHAT: a conversation with each daemon out of the game, in its own colours",
                    "What you write and what you say aloud are one conversation, and it remembers",
                    "Away from home the iPhone's own AI answers, and the hub hears of it later"]),
         "C-796": ("The app opens on iOS 27", ["Made ready for iOS 27"]),
         "C-801": ("CHAT's Sing sounds", ["Sing in CHAT waits for its words instead of giving up, and its daemon sings them",
                                         "Away from home, what you say and ask it to sing reaches the hub again; if its singing voice is slow, its words are shown on the melody",
                                         "Away, one refusal from the companion no longer stops the next try; a song whose words are slow hums after 25 seconds, not a minute"]),
         "C-837": ("A SAVE FOR EACH GAME", ["Keep CONTENT and CONTEXT on one device, and their testing builds, each with its own save: GAME, GAMES",
                                             "Each save follows you to your other devices through your companion",
                                             "Your companion follows one of the two: change which in SETTINGS, YOUR GAMES, once every daemon is home",
                                             "Where two devices hold different saves, GAME asks which to go on from, and the other is kept",
                                             "The game's title fits a handheld's low, wide screen"]),
         "C-838": ("An older save never replaces a newer one unasked", ["Your companion gives each device the save that is furthest on, and asks before going back"]),
         "C-803": ("THE DAEMON SPEAKS", ["Now and then your daemon looks up and says something in a bubble of one to three symbols, each on its own note, so the words come framed in a chord",
                                         "It says when it is hungry, thirsty, sleepy or missing you the same way, gently and only when it is so",
                                         "A shimmering 📣 is an announcement in its own voice, and a speech key means it has something to say: both are voiced before they show, so a tap plays at once",
                                         "✕ closes a bubble; DAEMON › MESSAGES keeps everything it has said, and the home-screen widget shows the bubbles too"])}
# a build's own notes commit ("WHAT'S NEW for build N") is the notes, never a line in them (C-210, build 990)
SKIP = re.compile(r"^(C-210|TODO|TestFlight|README|wiki|LAYOUT|TEMPORARY|WHAT'S NEW)\b|\buploaded\b|\barchived\b", re.I)


def git(*a: str) -> str:
    return subprocess.run(["git", *a], cwd=ROOT, capture_output=True, text=True, check=True).stdout


def builds_from_todo(todo: str) -> dict[int, str]:
    row = next(l for l in todo.splitlines() if l.startswith("| **C-210**"))
    out = {int(m.group(1)): m.group(2) for m in re.finditer(r"\*\*(\d{3,4})\*\*[^(]{0,80}?\(([0-9a-f]{7})", row)}
    out.update(KNOWN)
    return dict(sorted(out.items()))


def titles_from_todo(todo: str) -> dict[str, str]:
    t = {}
    for m in re.finditer(r"^\|\s*(?:~~)?\*\*(C-\d+)\*\*(?:~~)?\s*\|\s*\*\*(.+?)\*\*", todo, re.M):
        t[m.group(1)] = re.sub(r"\s+", " ", m.group(2)).strip()
    return t


def tidy(subject: str, ticket: str | None) -> str:
    s = subject
    if ticket:
        s = re.sub(rf"^(?:{ticket}(?:\s*\(\d+\))?[,:]?\s*)+", "", s)
    s = re.sub(r"^(?:C-\d+(?:\s*\(\d+\))?[,:/ ]+)+", "", s)    # further tickets named first
    s = re.sub(r"^patches\.json:\s*", "Knows the game's ROM release ", s)
    s = s.replace("--", "—").strip(" :;")
    return (s[:1].upper() + s[1:]) if s else s


def sections_for(commits: list[tuple[str, str]], titles: dict[str, str]) -> list[dict]:
    by: dict[str, dict] = {}
    for h, subj in commits:
        if SKIP.search(subj):
            continue
        if subj in OVERTAKEN:
            subj = "C-663: The care button TRAIN is LEARN now, everywhere it is read"
        told = re.search(r"\((C-\d+)\)$", subj)
        if subj in SAID:
            by.setdefault(told.group(1), {"ticket": told.group(1), "title": SAID[subj][0], "lines": list(SAID[subj][1])})
            continue
        told = told if told and told.group(1) in WORDS else re.match(r"^(C-\d+):", subj)     # or the id its subject starts with
        if told and told.group(1) in WORDS:
            t = told.group(1)
            by.setdefault(t, {"ticket": t, "title": WORDS[t][0], "lines": list(WORDS[t][1])})
            continue
        m = re.match(r"^~?~?(C-\d+)", subj)
        if m:
            key = m.group(1)
            head = titles.get(key, key)
        elif re.search(r"patches\.json|ROM release|v11\.\d+", subj):
            key, head = "game", "THE GAME"
        else:
            key, head = "also", "ALSO"
        s = by.setdefault(key, {"ticket": key if key.startswith("C-") else None, "title": head, "lines": []})
        line = tidy(subj, s["ticket"])
        if line and line not in s["lines"]:
            s["lines"].append(line)
    # tickets first, in the order they were first worked on in this build; then the game; then the rest
    order = [k for k in by if k.startswith("C-")] + [k for k in ("game", "also") if k in by]
    out = []
    for k in order:
        s = by[k]
        if k == "game" and len(s["lines"]) > 3:          # many releases: the newest and how many
            s["lines"] = [s["lines"][-1], f"and {len(s['lines']) - 1} earlier game releases known"]
        out.append(s)
    return out or [{"ticket": None, "title": "SMALL FIXES", "lines": ["Nothing new to see: fixes, or what Apple asked for."]}]


def main(argv: list[str]) -> int:
    write = "--write" in argv
    extra = int(argv[argv.index("--build") + 1]) if "--build" in argv else None
    todo = (ROOT / "TODO.md").read_text()
    builds, titles = builds_from_todo(todo), {**titles_from_todo(todo), **TITLES}
    if extra and extra not in builds:
        builds[extra] = git("rev-parse", "--short", "HEAD").strip()
    nums = sorted(n for n in builds if n >= FIRST)
    entries, prev = [], None
    for n in nums:
        c = builds[n]
        rng = f"{prev}..{c}" if prev else c
        log = git("log", "--no-merges", "--format=%h\t%s", rng, "--", *PATHS) if prev else ""
        commits = [tuple(l.split("\t", 1)) for l in log.splitlines() if "\t" in l][::-1]   # oldest first
        date = git("show", "-s", "--format=%cs", c).strip()
        entries.append({"build": n, "commit": c, "date": date,
                        "sections": sections_for(commits, titles) if prev else
                        [{"ticket": None, "title": "THE FIRST BUILD", "lines": ["The companion on TestFlight for the first time: the iPhone, the iPad and the Mac."]}]})
        prev = c
    entries.reverse()                                    # newest first
    setup = json.loads(SETUP.read_text())["setup"] if SETUP.exists() else {}
    for t, st in setup.items():                          # C-339: a ticket's steps on every section that names it
        if not st.get("title") or not st.get("steps"):
            raise SystemExit(f"whatsnew_setup.json: {t} needs a title and steps")
    used = set()
    for e in entries:
        for s in e["sections"]:
            if s["ticket"] in setup:
                s["setup"] = setup[s["ticket"]]
                used.add(s["ticket"])
    for t in sorted(set(setup) - used):
        print(f"whatsnew_setup.json: {t} is in no build's notes yet")
    data = {"latest": entries[0]["build"], "builds": entries}
    text = json.dumps(data, indent=1, ensure_ascii=False) + "\n"
    was = OUT.read_text() if OUT.exists() else ""
    print(f"{len(entries)} builds, {entries[-1]['build']}..{entries[0]['build']}; "
          f"{sum(len(s['lines']) for e in entries for s in e['sections'])} lines; "
          f"{'unchanged' if text == was else 'would change' if not write else 'written'}")
    if write and text != was:
        OUT.write_text(text)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
