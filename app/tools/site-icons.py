#!/usr/bin/env python3
"""C-739: the sites' pixel icons -- one symbol each, drawn here as 16x16 grids, for the widget's SITES keys, the site
pane's header and the settings. Writes app/assets/sites/<id>.png (64px, for the app), the widget's asset catalog
(targets/widget/Assets.xcassets/site-<id>.imageset, @2x and @3x) and, with --sheet OUT.png, a review sheet at 512.

    python3 app/tools/site-icons.py            # write the icons
    python3 app/tools/site-icons.py --sheet /tmp/sheet.png

Every icon is our own drawing. Keys: . clear, K outline, then each icon's own letters.
"""
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

APP = Path(__file__).resolve().parent.parent

# THE GATE: the game's front door -- an arched gate, its doors ajar on a lit way through
GATE = """
................
.....KKKKKK.....
...KKSSSSSSKK...
..KSSKKKKKKSSK..
.KSSK......KSSK.
.KSK..YYYY..KSK.
KSSK.YYYYYY.KSSK
KSK.DYYYYYYD.KSK
KSK.DDYYYYDD.KSK
KSK.DDYYYYDD.KSK
KSK.DDYYYYDD.KSK
KSK.DDYYYYDD.KSK
KSK.DDYYYYDD.KSK
KSK.DDYYYYDD.KSK
KKKKKKKKKKKKKKKK
.GGGGGGGGGGGGGG.
"""
# THE DASHBOARD: the board of lanes -- a screen of bars, one lit at work
DASHBOARD = """
................
KKKKKKKKKKKKKKKK
KSSSSSSSSSSSSSSK
KS............SK
KS.LL.........SK
KS.LL.....MM..SK
KS.LL..MM.MM..SK
KS.LL..MM.MM..SK
KS.LL..MM.MM.LSK
KS.LL..MM.MM.LSK
KS............SK
KSSSSSSSSSSSSSSK
KKKKKKKKKKKKKKKK
......KSSK......
....KKKKKKKK....
................
"""
# EUDAIMONIA: flourishing -- a sprout opening under its sun
EUDAIMONIA = """
..........Y.....
.......Y.YYY.Y..
........YYYYY...
.......YYYYYYY..
........YYYYY...
.......Y.YYY.Y..
..........Y.....
...KK...........
..KLLK....KK....
..KLLLK..KLLK...
...KLLLKKLLLK...
....KKLKLLKK....
......KLK.......
......KLK.......
....KKKKKKKK....
...KBBBBBBBBK...
"""
# THE ENGINE ROOM: the hub's machinery -- a gear
ENGINE = """
................
......KKKK......
...KK.KSSK.KK...
..KSSKKSSKKSSK..
..KSSSSSSSSSSK..
...KSSSKKSSSK...
.KKSSSK..KSSSKK.
.KSSSK....KSSSK.
.KSSSK....KSSSK.
.KKSSSK..KSSSKK.
...KSSSKKSSSK...
..KSSSSSSSSSSK..
..KSSKKSSKKSSK..
...KK.KSSK.KK...
......KKKK......
................
"""
# THE HOARD: the household's keeping -- a chest, its lid open on what it holds
HOARD = """
................
....Y..Y...Y....
..YKKKKKKKKKKY..
.KDDDDDDDDDDDDK.
KDDDDDDDDDDDDDDK
KKKKKKKKKKKKKKKK
KYYYYYYYYYYYYYYK
KKKKKKKKKKKKKKKK
KDDDDDKYYKDDDDDK
KDDDDDKYYKDDDDDK
KDDDDDDKKDDDDDDK
KDDDDDDDDDDDDDDK
KSSSSSSSSSSSSSSK
KDDDDDDDDDDDDDDK
KKKKKKKKKKKKKKKK
................
"""

# THE BLOG: a page being written, its pen across the corner
BLOG = """
................
..KKKKKKKKK.....
..KWWWWWWWKK....
..KWWWWWWWKWK...
..KWTTTTWWKKKK..
..KWWWWWWWWWWK..
..KWTTTTTTTWKRK.
..KWWWWWWWWKRRRK
..KWTTTTTWKYKRK.
..KWWWWWWKYYYK..
..KWTTTWKYYYK...
..KWWWWWKKYK....
..KWTTWWKKKWK...
..KWWWWWWWWWK...
..KKKKKKKKKKK...
................
"""
# DOWNDRIFT: the moon, and the waves one drifts down on
DOWNDRIFT = """
................
......KKKK......
....KKYYYK......
...KYYYKK.......
...KYYK......W..
..KYYYK.........
..KYYYK....W....
..KYYYYK........
...KYYYYKKKKK...
...KYYYYYYYYK...
....KKYYYYKK....
......KKKK......
.BB....BB....BB.
B..BBBB..BBBB..B
...CC.....CC....
.CC..CCCCC..CCC.
"""
# PROJECTS: the tickets -- a list, two of them ticked
PROJECTS = """
................
.....KKKKKK.....
..KKKKSSSSKKKK..
..KWWKKKKKKWWK..
..KWWWWWWWWWWK..
..KWWWGWWWWWWK..
..KGWGWWTTTTWK..
..KWGWWWWWWWWK..
..KWWWGWWWWWWK..
..KGWGWWTTTTWK..
..KWGWWWWWWWWK..
..KWWWWWWWWWWK..
..KWTTWWTTTTWK..
..KWTTWWWWWWWK..
..KKKKKKKKKKKK..
................
"""

# SOCIAL: the daemons' feed -- two speech bubbles, one with a heart
SOCIAL = """
................
.KKKKKKKKK......
.KWWWWWWWK......
.KWRRWRRWK......
.KWRRRRRWK......
.KWWRRRWWK......
.KWWWRWWWKKKKKK.
.KKKWKKKKBBBBBK.
...KWKKBBBBBBBK.
...KK.KBWBWBWBK.
......KBBBBBBBK.
......KBBBBBBBK.
......KKKKKKBKK.
...........KBK..
...........KK...
................
"""

ICONS = {
    "gate": (GATE, {"K": "#1b1d2b", "S": "#8f7ae0", "Y": "#ffd76a", "D": "#5b4a9e", "G": "#3f7d4c"}),
    "dashboard": (DASHBOARD, {"K": "#1b1d2b", "S": "#5aa6d6", "L": "#8fe388", "M": "#6c7894"}),
    "eudaimonia": (EUDAIMONIA, {"K": "#1b1d2b", "Y": "#ffcf4a", "L": "#7ed46a", "B": "#9c6b3f"}),
    "engine": (ENGINE, {"K": "#1b1d2b", "S": "#d98c3a"}),
    "hoard": (HOARD, {"K": "#1b1d2b", "D": "#a8673a", "Y": "#ffd76a", "S": "#e0b24a"}),
    "blog": (BLOG, {"K": "#1b1d2b", "W": "#f6efdc", "T": "#8d93a8", "Y": "#ffcf4a", "R": "#e8737f"}),
    "downdrift": (DOWNDRIFT, {"K": "#1b1d2b", "Y": "#ffe08a", "W": "#ffffff", "B": "#6aa7e8", "C": "#8f7ae0"}),
    "projects": (PROJECTS, {"K": "#1b1d2b", "W": "#f6efdc", "T": "#8d93a8", "S": "#d98c3a", "G": "#3fa35a"}),
    "social": (SOCIAL, {"K": "#1b1d2b", "W": "#f6efdc", "R": "#e8737f", "B": "#6aa7e8"}),
}


def draw(rows: str, ink: dict, scale: int) -> Image.Image:
    grid = [r for r in rows.strip("\n").split("\n")]
    assert len(grid) == 16 and all(len(r) == 16 for r in grid), [len(r) for r in grid]
    im = Image.new("RGBA", (16 * scale, 16 * scale), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for y, row in enumerate(grid):
        for x, ch in enumerate(row):
            if ch != ".":
                d.rectangle([x * scale, y * scale, (x + 1) * scale - 1, (y + 1) * scale - 1], fill=ink[ch])
    return im


def main():
    out = APP / "assets" / "sites"
    out.mkdir(parents=True, exist_ok=True)
    cat = APP / "targets" / "widget" / "Assets.xcassets"
    for name, (rows, ink) in ICONS.items():
        draw(rows, ink, 4).save(out / f"{name}.png")
        s = cat / f"site-{name}.imageset"
        s.mkdir(parents=True, exist_ok=True)
        draw(rows, ink, 2).save(s / f"site-{name}@2x.png")
        draw(rows, ink, 3).save(s / f"site-{name}@3x.png")
        (s / "Contents.json").write_text(json.dumps({
            "images": [{"idiom": "universal", "scale": "1x"},
                       {"idiom": "universal", "filename": f"site-{name}@2x.png", "scale": "2x"},
                       {"idiom": "universal", "filename": f"site-{name}@3x.png", "scale": "3x"}],
            "info": {"author": "xcode", "version": 1},
            "properties": {"preserves-vector-representation": False, "template-rendering-intent": "original"}}, indent=2) + "\n")
    if "--sheet" in sys.argv:
        names = {"gate": "THE GATE", "dashboard": "THE DASHBOARD", "eudaimonia": "EUDAIMONIA", "engine": "THE ENGINE ROOM", "hoard": "THE HOARD", "blog": "THE BLOG", "downdrift": "DOWNDRIFT", "projects": "PROJECTS", "social": "SOCIAL"}
        sheet = Image.new("RGB", (len(ICONS) * 532 + 20, 600), "#f4f1e8")
        d = ImageDraw.Draw(sheet)
        try:
            font = ImageFont.truetype("/System/Library/Fonts/Menlo.ttc", 28)
        except OSError:
            font = ImageFont.load_default()
        for i, (name, (rows, ink)) in enumerate(ICONS.items()):
            sheet.paste(draw(rows, ink, 32), (20 + i * 532, 20), draw(rows, ink, 32))
            d.text((20 + i * 532, 550), names[name], fill="#1b1d2b", font=font)
        sheet.save(sys.argv[sys.argv.index("--sheet") + 1])
    print(f"site-icons: {len(ICONS)} icons written")


if __name__ == "__main__":
    main()
