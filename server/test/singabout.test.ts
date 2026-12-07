// C-740: "sing your song about ..." -- new words set to a daemon's own notes
import { describe, expect, it } from "vitest";
import { SONGS, songOf } from "../src/damagotchi/ownsong.js";
import { misfit, OFF, phrasesOf, setLines, syllables, tooLongOrShort } from "../src/damagotchi/singabout.js";

const part = songOf(3).at(-1)!;
const beats = (n: readonly (readonly number[])[]) => n.reduce((t, x) => t + x[1], 0);
const line = (n: number) => Array(n).fill("la").join(" ");

describe("syllables", () => {
  it("counts near enough to sing", () => {
    expect(["sea", "outside", "make", "little", "wandering", "I'm", "the"].map(syllables)).toEqual([1, 2, 1, 2, 3, 1, 1]);
  });
});

describe("misfit", () => {
  it("tells a line that fits from a thin, missing or overlong one", () => {
    expect(misfit(["I skip in the puddles"], [6])).toBe(0);
    expect(misfit([line(11), "Pitter"], [11, 6])).toBeGreaterThan(OFF);
    expect(misfit([line(11)], [11, 6])).toBe(1);
    expect(misfit(["Such lovely whispers asking for much more"], [6])).toBeGreaterThan(OFF);
  });
  it("says what was wrong with each line", () => {
    const told = tooLongOrShort("the rain", [line(8), "Pitter"], [6, 6, 5]);
    expect(told).toContain("(8 syllables; it must be 6, so cut words)");
    expect(told).toContain("Pitter (2 syllables; it must be 6, so add words)");
    expect(told).toContain(" (0 syllables; it must be 5, so add words)");
  });
});

describe("phrasesOf", () => {
  it("never asks for a line too short to say anything, and covers every note of every song", () => {
    for (const p of Object.values(SONGS.parts)) {
      const ph = phrasesOf(p);
      expect(ph.reduce((t, x) => t + x.notes, 0)).toBe(p.notes.length);
      expect(ph[0].at).toBe(0);
      let i = 0;
      for (const x of ph) {
        if (ph.length > 1) expect(x.notes).toBeGreaterThanOrEqual(5);
        expect(x.at).toBeCloseTo((beats(p.notes.slice(0, i)) * 60000) / p.bpm, 3);
        i += x.notes;
      }
    }
  });
  it("joins SEEKMUSAI's two short ends, which were sung as 'yes' and 'go on'", () => {
    expect(phrasesOf(Object.values(SONGS.parts).find((p) => p.name === "SEEKMUSAI")!).map((x) => x.notes)).toEqual([11, 6]);
  });
});

describe("setLines", () => {
  it("puts a syllable on each note when a line fits, on the part's own pitches", () => {
    const set = setLines(part, 1, phrasesOf(part).map((p) => line(p.notes)))!;
    expect(set.notes).toEqual(part.notes.map(([m, b]) => [m, b]));
    expect(set.sung.map(([, at]) => at)).toEqual(part.notes.map((_, i) => i));
  });
  it("never moves in time: every phrase lasts as long as the melody's, however long its line, in every song", () => {
    for (const p of Object.values(SONGS.parts)) for (const n of [1, 3, 9, 30]) {
      const set = setLines(p, 1, phrasesOf(p).map(() => line(n)));
      expect(set).not.toBeNull();
      expect(beats(set!.notes)).toBeLessThanOrEqual(beats(p.notes) + 1e-9);
      if (n < 9) expect(beats(set!.notes)).toBeCloseTo(beats(p.notes));
      expect(set!.notes.length).toBeLessThanOrEqual(64);                    // the door's limits
      expect(set!.sung.length).toBeLessThanOrEqual(48);
      set!.sung.forEach(([, at], i) => { expect(at).toBeGreaterThan(i ? set!.sung[i - 1][1] : -1); expect(at).toBeLessThan(set!.notes.length); });
    }
  });
  it("stops at the end of the last line written", () => {
    const [first] = phrasesOf(part);
    expect(setLines(part, 1, ["la la"])!.notes.length).toBe(first.notes);
  });
  it("is nothing with no words", () => expect(setLines(part, 1, ["", "..."])).toBeNull());
  it("does not give away a note not yet learned", () => {
    const set = setLines(part, 0, phrasesOf(part).map((p) => line(p.notes)))!;
    expect(set.notes.some(([m], i) => m !== part.notes[i][0])).toBe(true);
    expect(set.notes.filter(([m], i) => m === part.notes[i][0]).length).toBeLessThan(part.notes.length / 2);
  });
});
