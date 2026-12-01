// C-633: a STORYBOOK page's picture made small for a device -- once, kept beside it, made again when the painting is
// newer, and let go with it
import { describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BOARD_COLOURS, BOARD_PX, dropSmallStories, smallStory, smallStoryOf, TAB5_COLOURS, TAB5_PX } from "../src/storypics.js";

describe("a story page's small copies", () => {
  it("are made once each size, again for a newer painting, and go with the page", async () => {
    const dir = mkdtempSync(join(tmpdir(), "storypics-")), full = join(dir, "0123456789abcdef-0.png");
    writeFileSync(full, "png");
    const made: string[][] = [];
    const make = async (argv: string[]) => { made.push(argv); writeFileSync(argv.at(-1)!, "small"); };
    expect(await smallStory(full, TAB5_PX, TAB5_COLOURS, make)).toBe(smallStoryOf(full, 256, 64));
    expect(await smallStory(full, BOARD_PX, BOARD_COLOURS, make)).toBe(smallStoryOf(full, 96, 16));
    expect(made).toHaveLength(2);
    expect(made[1].join(" ")).toContain("palettegen=max_colors=16");
    await smallStory(full, TAB5_PX, TAB5_COLOURS, make);
    expect(made).toHaveLength(2);                                   // kept
    const later = new Date(Date.now() + 60_000);
    utimesSync(full, later, later);
    await smallStory(full, TAB5_PX, TAB5_COLOURS, make);
    expect(made).toHaveLength(3);                                   // the painting is newer: made again
    expect(await smallStory(join(dir, "none.png"), 96, 16, make)).toBeNull();
    expect(await smallStory(full, 32, 4, async () => { throw new Error("no ffmpeg"); })).toBeNull();
    dropSmallStories(full);
    expect(readdirSync(dir)).toEqual(["0123456789abcdef-0.png"]);
    expect(existsSync(full)).toBe(true);
  });
});
