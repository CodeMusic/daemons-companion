#!/usr/bin/env python3
"""C-795: write app/art/daemonColours.ts -- the two colours each daemon's CHAT is made from, taken from its own front sprite
in server/data/art/ (the picture CHAT shows: species.json's art.front, by the species' number, which is its key there).

    python3 app/tools/daemon-colours.py            # report: what would change, and exit 0
    python3 app/tools/daemon-colours.py --write    # write app/art/daemonColours.ts
    python3 app/tools/daemon-colours.py --check    # exit 1 when the file is stale (needs Pillow, as the other generators do)

A daemon's colours are its sprite's: the colourful families of its pixels (outline blacks, transparency and the four
streak slots, which the game paints per daemon, left out); the family that covers most leads, and a second of another hue,
if it has one, follows. Only those two, as OKLCH (lightness, chroma, hue), are stored; app/shared/ui/chatTheme.ts makes the
page, the card, the bubbles and their words from them, in light and dark, moving lightness only so every word reads. The
method is the Tiiny app's (tools/copy_daemons.py `palettes`), the first half here and the second in TypeScript.

The file carries a SHA-256 of this script, streaks.json and every sprite named in species.json, so server/test/daemoncolours.test.ts
tells whether it is current without Python or Pillow (CI has them, a phone's build does not need to)."""
import hashlib, json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "..", "server", "data")
ART = os.path.join(DATA, "art")
OUT = os.path.join(HERE, "..", "art", "daemonColours.ts")

CHROMA_MIN = 0.02      # below this a colour is a grey (OKLCH chroma)
CHROMA_MAX = 0.2       # more than this counts for no more
ONE_HUE = 25           # degrees: colours this near are one family
FIRST_SHARE = 0.05     # a colour with this share of the creature leads over a bigger grey
STREAK_SLOTS = 4       # palette indices streaks.json's first_index.. : the game's blank grey, painted per daemon


def _lin(c):
    c /= 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def lch(rgb):
    r, g, b = (_lin(v) for v in rgb)
    l_ = (0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) ** (1 / 3)
    m_ = (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) ** (1 / 3)
    s_ = (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b) ** (1 / 3)
    L = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_
    a = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_
    b = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_
    return L, math.hypot(a, b), math.degrees(math.atan2(b, a)) % 360


def hue_gap(a, b):
    d = abs(a - b) % 360
    return min(d, 360 - d)


def _middle(members):
    """One colour for a family: each member counts by its area and by how colourful it is, so a pale belly does not wash it out"""
    weight = sum(n * C for n, _, C, _ in members)
    L = sum(n * C * L for n, L, C, _ in members) / weight
    C = sum(n * C * C for n, _, C, _ in members) / weight
    x = sum(n * C * math.cos(math.radians(h)) for n, _, C, h in members)
    y = sum(n * C * math.sin(math.radians(h)) for n, _, C, h in members)
    return L, C, math.degrees(math.atan2(y, x)) % 360


def sprite_colours(counts):
    """([(weight, pixels, (L, C, h))] coloured, heaviest first; the same of the greys; how many pixels counted)"""
    coloured, greys, total = [], [], 0
    for rgb, n in sorted(counts.items()):
        L, C, h = lch(rgb)
        if L < 0.25 or (L < 0.32 and C < 0.03):   # outline: black and near-black
            continue
        total += n
        (coloured if C >= CHROMA_MIN else greys).append((n, L, C, h))
    coloured.sort(key=lambda c: -c[0] * c[2])
    families = []   # (hue, members); the hue is that of the one that shows most
    for c in coloured:
        near = min(families, key=lambda f: hue_gap(f[0], c[3]), default=None)
        if near and hue_gap(near[0], c[3]) < ONE_HUE:
            near[1].append(c)
        else:
            families.append((c[3], [c]))
    out = [(sum(n * math.sqrt(min(C, CHROMA_MAX)) for n, _, C, _ in m), sum(x[0] for x in m), _middle(m)) for _, m in families]
    return sorted(out, key=lambda f: -f[0]), sorted(((n, n, (L, C, h)) for n, L, C, h in greys), key=lambda f: -f[0]), total


def pick(counts):
    """(S1, S2): each (L, C, h); S2 is None for a creature of one colour"""
    coloured, greys, total = sprite_colours(counts)
    if coloured and (coloured[0][1] >= FIRST_SHARE * total or not greys):
        s1 = coloured[0]
    elif greys:
        s1 = ([g for g in greys if g[2][0] <= 0.93] or greys)[0]
    else:
        return (0.55, 0.0, 0.0), None
    for f in coloured:
        if f is not s1 and f[1] >= 0.03 * total and (s1 not in coloured or hue_gap(f[2][2], s1[2][2]) >= 35):
            return s1[2], f[2]
    return s1[2], None


def species_rows():
    species = json.load(open(os.path.join(DATA, "species.json"), encoding="utf-8"))
    rows = [(int(k), r) for k, r in species.items() if k.isdigit() and isinstance(r, dict)]
    out = []
    for n, r in sorted(rows):
        front = (r.get("art") or {}).get("front")
        name = front.split("/")[-1].replace("_front.png", "") if front else None
        out.append((n, name, os.path.join(ART, name + ".png") if name else None))
    return out


def source_hash(rows):
    """what the TypeScript test re-computes: this script, streaks.json, then each species' number, art name and sprite's bytes"""
    h = hashlib.sha256()
    h.update(open(os.path.abspath(__file__), "rb").read())
    h.update(open(os.path.join(DATA, "streaks.json"), "rb").read())
    for n, name, path in rows:
        h.update(f"{n}:{name or ''}:".encode())
        if path and os.path.exists(path):
            h.update(open(path, "rb").read())
        h.update(b"\n")
    return h.hexdigest()


def read_counts(path, first_slot):
    from PIL import Image   # the one import beyond the standard library, as the app's other generators have
    im = Image.open(path)
    idx = list(im.convert("P").getdata()) if im.mode == "P" else None
    px = list(im.convert("RGBA").getdata())
    w, h = im.size
    corners = {px[0], px[w - 1], px[(h - 1) * w], px[h * w - 1]}
    flat = px[0] if len(corners) == 1 and px[0][3] == 255 else None   # a flat opaque background is not the creature
    counts = {}
    for i, p in enumerate(px):
        if p[3] < 128 or p == flat or (idx is not None and first_slot <= idx[i] < first_slot + STREAK_SLOTS):
            continue
        counts[p[:3]] = counts.get(p[:3], 0) + 1
    return counts


def num(x, places):
    s = f"{round(x, places):.{places}f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def build():
    rows = species_rows()
    first_slot = json.load(open(os.path.join(DATA, "streaks.json")))["first_index"]
    lines = ["// Written by app/tools/daemon-colours.py -- do not edit. C-795: the colours each daemon's CHAT is made from, taken from",
             "// its own front sprite: [L, C, hue] of the colour that leads it, then of a second of another hue if it has one (OKLCH).",
             "// app/shared/ui/chatTheme.ts makes the theme of them. A daemon with no sprite has no row and is plain.",
             f'export const DAEMON_COLOURS_FROM = "{source_hash(rows)}";   // the generator, streaks.json and each sprite: the test re-computes it',
             "export const DAEMON_COLOURS: Record<number, number[]> = {"]
    for n, name, path in rows:
        if not path or not os.path.exists(path):
            continue
        s1, s2 = pick(read_counts(path, first_slot))
        vals = [num(s1[0], 3), num(s1[1], 3), num(s1[2], 1)]
        if s2:
            vals += [num(s2[0], 3), num(s2[1], 3), num(s2[2], 1)]
        lines.append(f"  {n}: [{', '.join(vals)}],")
    lines += ["};", ""]
    return "\n".join(lines)


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    if mode not in ("", "--write", "--check"):
        sys.exit("usage: daemon-colours.py [--write | --check]")
    want = build()
    have = open(OUT, encoding="utf-8").read() if os.path.exists(OUT) else None
    count = want.count("\n  ") - 0
    if mode == "--write":
        tmp = OUT + ".tmp"
        open(tmp, "w", encoding="utf-8").write(want)
        os.replace(tmp, OUT)
        print(f"daemonColours.ts: {count} daemons written")
    elif have == want:
        print(f"daemonColours.ts is current ({count} daemons)")
    else:
        print("daemonColours.ts is STALE: run python3 app/tools/daemon-colours.py --write" if have is not None else "daemonColours.ts is missing")
        if mode == "--check":
            sys.exit(1)


if __name__ == "__main__":
    main()
