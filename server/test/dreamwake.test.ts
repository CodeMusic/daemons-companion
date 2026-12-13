// T-831: the dreams plan, Task 3 -- the tone a dream leaves, and the small push it gives on waking
import { describe, expect, it } from "vitest";
import { dreamtRow, dreamtShifts, mergeAsk, readDreamt, readMerged, writtenTone, type Dream } from "../src/damagotchi/dreams.js";
import { stateOf } from "../src/psyche/mindfeed.js";
import { AXES, type Mood, type State } from "../src/psyche/mind/index.js";

const zero = { O: 0, C: 0, E: 0, A: 0, N: 0 };
const zeroMood = (): Mood => Object.fromEntries(AXES.map((a) => [a, 0])) as Mood;
const state = (mood: Partial<Mood> = {}): State => ({ nature: zero, species: zero, mood: { ...zeroMood(), ...mood }, base: zeroMood(), restless: 0,
  strongest: null, causes: [], thought: null, valence: 0, arousal: 0, blend: null });
const H = 3600000;
const woke = new Date(2026, 9, 20, 7, 0);
const row = (id: number, tone: string, quality: string, near = false, at = woke) =>
  ({ at: at.toISOString(), kind: "dreamt", detail: JSON.stringify({ id, tone, quality, near }) });

describe("T-831: the tone, and the waking push (the dreams plan, Task 3)", () => {
  it("asks the joined telling for its tone, and reads it back", () => {
    expect(mergeAsk("I dreamt a.", "I dreamt b.")).toMatch(/BRIGHT, STILL or UNEASY/);
    expect(readMerged('{"title": "T", "tone": "UNEASY", "dream": "I dreamt a door."}')?.tone).toBe("uneasy");
    expect(readMerged('{"title": "T", "tone": "LOUD", "dream": "I dreamt a door."}')).not.toHaveProperty("tone");
    expect(readMerged('{"title": "T", "dream": "I dreamt a door."}')).not.toHaveProperty("tone");
  });
  it("moves the mood by the design's table: up to 2 points", () => {
    expect(dreamtShifts("vivid", "bright", false)).toEqual({ glad: 2 });
    expect(dreamtShifts("quiet", "bright", false)).toEqual({ glad: 1 });
    expect(dreamtShifts("broken", "bright", false)).toEqual({ glad: 1 });
    for (const q of ["vivid", "quiet", "broken"] as const) expect(dreamtShifts(q, "still", false)).toEqual({});
    expect(dreamtShifts("vivid", "uneasy", false)).toEqual({ afraid: 1 });
    expect(dreamtShifts("quiet", "uneasy", false)).toEqual({ afraid: 1 });
    expect(dreamtShifts("broken", "uneasy", false)).toEqual({ afraid: 2 });
    expect(dreamtShifts("quiet", "still", true)).toEqual({ companionship: 1 });
  });
  it("gives a written dream its tone from its night and weather", () => {
    expect(writtenTone("broken", state({ afraid: 4 }))).toBe("uneasy");
    expect(writtenTone("vivid", state({ glad: 5 }))).toBe("bright");
    expect(writtenTone("quiet", state({ glad: 5 }))).toBe("still");
    expect(writtenTone("vivid", null)).toBe("still");
    const d = { id: 3, quality: "vivid", tone: undefined } as unknown as Dream;
    expect(dreamtRow(d, state({ companionship: 4 }))).toEqual({ id: 3, quality: "vivid", tone: "still", near: true });
    expect(readDreamt("not json")).toBeNull();
    expect(readDreamt(JSON.stringify({ id: 1, tone: "odd", quality: "vivid" }))).toBeNull();
  });
  it("feels the waking in the mind, and it is gone four hours later", () => {
    const s = stateOf(zero, [row(1, "bright", "vivid")], woke);
    expect(s.mood.glad).toBeCloseTo(s.base.glad + 2, 5);
    expect(stateOf(zero, [row(1, "bright", "vivid")], new Date(woke.getTime() + 4 * H)).mood.glad).toBeCloseTo(0, 5);
  });
  it("reads only the last row for a dream, so a telling's tone replaces the written one", () => {
    const s = stateOf(zero, [row(1, "bright", "vivid"), row(1, "uneasy", "vivid")], woke);
    expect(s.mood.glad).toBeCloseTo(0, 5);
    expect(s.mood.afraid).toBeCloseTo(1, 5);
  });
  it("skips a row it cannot read, and never throws", () => {
    expect(() => stateOf(zero, [{ at: woke.toISOString(), kind: "dreamt", detail: "{" }], woke)).not.toThrow();
  });
});
