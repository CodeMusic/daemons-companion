// T-831, SONGS OF THE MIND (DAEMONS docs/superpowers/plans/2026-12-13-songs-of-the-mind.md, Task 5): the music door asks
// in the daemon's own words -- SING's style and a sleep piece's mood.
import { describe, expect, it } from "vitest";
import { readSong, singAsk } from "../src/psyche/sing.js";
import { SLEEP_BPM_MOST, sleepRecipe, type SleepContext } from "../src/psyche/sleepsound.js";
import type { Axis, Mood } from "../src/psyche/mind/types.js";

const AX: Axis[] = ["glad", "mad", "sad", "afraid", "companionship", "belonging", "engagement", "excitement"];
const mood = (p: Partial<Mood> = {}): Mood => Object.fromEntries(AX.map((a) => [a, p[a] ?? 0])) as Mood;
const at = (p: Partial<Mood>, restless = 0) => ({ mood: mood(p), base: mood(), restless });
const C: SleepContext = { species: 1, types: ["GROWTH"], feelings: { glad: 50 }, month: 3 };

describe("SING in its own words", () => {
  it("sings in the daemon's style when none was asked", () => {
    expect(singAsk("own", "p", "v", "", "", "baroque, classical")).toContain("In this style: baroque, classical");
  });
  it("puts the person's style first", () => {
    expect(singAsk("prompt", "p", "v", "rain", "sea shanty", "baroque")).toContain("In this style: sea shanty, sung as you would: baroque");
  });
  it("is unchanged with no daemon style", () => {
    expect(singAsk("prompt", "p", "v", "rain", "sea shanty")).toBe(singAsk("prompt", "p", "v", "rain", "sea shanty", ""));
  });
  it("falls back on the daemon's style", () => {
    expect(readSong(null, "own", "", "", "jazz, experimental").style).toBe("jazz, experimental");
  });
});

describe("a sleep piece from the mind", () => {
  it("is exactly as before with no nature or State", () => {
    const r = sleepRecipe(C);
    expect(r.bands).not.toHaveProperty("tag");
    expect(r.caption).not.toContain("touches of");
  });
  it("is sad, in a minor key's words, when the State is", () => {
    const r = sleepRecipe({ ...C, nature: null, state: at({ sad: 8 }) });
    expect(r.bands.mood).toBe("sad");
    expect(r.caption).toContain("melancholic");
    expect(r.bands.tag).toBe("melancholic");
  });
  it("names its family and era from its nature", () => {
    expect(sleepRecipe({ ...C, nature: { O: 9, C: 0, E: 0, A: 5, N: 0 }, state: at({}) }).caption).toContain("touches of jazz");
  });
  it("never quickens past a sleep piece's pace", () => {
    expect(sleepRecipe({ ...C, nature: { O: 0, C: -10, E: 0, A: 0, N: 10 }, state: at({ excitement: 10, mad: 10 }) }).bpm).toBeLessThanOrEqual(SLEEP_BPM_MOST);
  });
  it("is remade only when its tag or family moves", () => {
    const a = sleepRecipe({ ...C, state: at({ sad: 8 }) }), b = sleepRecipe({ ...C, state: at({ sad: 9 }) }), c = sleepRecipe({ ...C, state: at({ glad: 8 }) });
    expect(a.key).toBe(b.key);
    expect(a.key).not.toBe(c.key);
  });
});
