"""C-748 (docs/HERMES.md 7): the command matcher.

A pure module: no hub, no model. `match` reads a text against the hub's command table (a list of
{"id", "match": "starts"|"fuzzy", "phrases": [lower-case], "on": bool}) and answers (command id, argument) or None.

  - "starts": the phrase opens the message, on a word boundary ("speak" never matches "speaker ..." nor "I speak ...");
    the argument is the rest of the message, original case, trimmed.
  - "fuzzy": the phrase is in the message, or the whole message, or any window of it as long as the phrase, is
    `similar` to the phrase at 0.85 or more; the argument is empty.
Matching is case-blind and ignores punctuation and emoji. A phrase turned off (`on: false`) never matches."""
import re
from difflib import SequenceMatcher

THRESHOLD = 0.85
_TOKEN = re.compile(r"[^\W_]+(?:'[^\W_]+)*")
_AT_NAME = re.compile(r"^\s*@(\w[\w .-]*?)\s*:\s*(.*)$", re.DOTALL)


# C-760: these are the plugin's own, so they answer with no hub. Each is the WHOLE text, never part of one: "help" is a
# command, "help me write a letter" is not.
HELP = {"help", "commands", "command list", "list commands", "menu", "what can you do", "what can i do",
        "what can i say", "what can i text", "what can i ask", "what can i ask you", "what do you do",
        "what can you do for me", "show me what you can do"}
HOME = {"end", "quit", "exit", "go home", "back", "bring back rover", "bring back roverbyte", "bring rover back",
        "bring roverbyte back", "come back rover", "come back roverbyte", "rover come back", "roverbyte come back",
        "back to rover", "rover", "roverbyte", "call rover", "call roverbyte", "end chat", "leave", "goodbye", "bye"}
WHO = {"who can i call", "who can you call", "who can we call", "who can i talk with", "who can i bring in",
       "who can i summon", "whos here", "who's here", "who is here", "who else is here", "who's there"}
_POLITE = re.compile(r"^(?:(?:hey|hi|ok|okay|please) )+|(?: please)+$")
_HEY = re.compile(r"^(?:hey |hi )?(?:rover|roverbyte) (?=what|help|commands|who)|(?<=do|lp|ll) (?:rover|roverbyte)$")
_CALL = re.compile(r"^\s*(?:please\s+)?(?:call(?:\s+in)?|bring\s+in|summon|talk\s+to)\s+(.+?)[\s.!?]*$", re.I | re.S)


def _tokens(text: str) -> list[str]:
    return _TOKEN.findall(text.lower())


def normalise(text: str) -> str:
    """lower-case, emoji and punctuation dropped, spaces collapsed"""
    return " ".join(_tokens(text))


def similar(a: str, b: str) -> float:
    """token-set similarity, 0..1: the shared words, then each side's own words, compared as token-set ratio does"""
    ta, tb = set(_tokens(a)), set(_tokens(b))
    if not ta or not tb:
        return 0.0
    shared = " ".join(sorted(ta & tb))
    only_a = " ".join(sorted(ta - tb))
    only_b = " ".join(sorted(tb - ta))
    s0 = shared
    s1 = f"{shared} {only_a}".strip()
    s2 = f"{shared} {only_b}".strip()
    return max(SequenceMatcher(None, x, y).ratio() for x, y in ((s0, s1), (s0, s2), (s1, s2)))


def _starts(text: str, phrase: str) -> str | None:
    """the argument if `text` opens with `phrase` on a word boundary, else None"""
    want = _tokens(phrase)
    spans = list(_TOKEN.finditer(text))
    if not want or len(spans) < len(want):
        return None
    if [s.group().lower() for s in spans[: len(want)]] != want:
        return None
    return text[spans[len(want) - 1].end():].lstrip(" \t\r\n:,;.!?-–—").strip()


def _fuzzy(text: str, phrase: str) -> bool:
    want = normalise(phrase)
    have = normalise(text)
    if not want or not have:
        return False
    if f" {want} " in f" {have} ":
        return True
    words, n = have.split(), len(want.split())
    if len(words) < n:
        return False  # token-set similarity scores a lone "back" as a perfect "back to roverbyte"
    if similar(want, have) >= THRESHOLD:
        return True
    return any(similar(want, " ".join(words[i:i + n])) >= THRESHOLD for i in range(len(words) - n + 1))


def match(text: str, table: list[dict]) -> tuple[str, str] | None:
    """(command id, argument) for the first command in the table the text is, else None"""
    for cmd in table:
        if not cmd.get("on", True):
            continue
        for phrase in cmd.get("phrases", []):
            if cmd.get("match") == "starts":
                arg = _starts(text, phrase)
                if arg is not None:
                    return cmd["id"], arg
            elif _fuzzy(text, phrase):
                return cmd["id"], ""
    return None


def at_name(text: str) -> tuple[str, str] | None:
    """(name, rest) for `@name: rest`; an address like email@x.y is not one"""
    m = _AT_NAME.match(text)
    return (m.group(1).strip(), m.group(2).strip()) if m else None


def whole(text: str) -> str | None:
    """"help", "home" or "which" when the whole text is one of those commands, else None"""
    t = _POLITE.sub("", normalise(text.replace("\u2019", "'")))   # an iPhone types a curly apostrophe
    if t in HOME:
        return "home"
    t = _HEY.sub("", t)
    return "help" if t in HELP else "which" if t in WHO else None


def called(text: str) -> str | None:
    """the name in `call Packet`, `bring in Packet`; the caller checks that it is a daemon's"""
    m = _CALL.match(text)
    return m.group(1) if m and len(m.group(1)) <= 40 else None
