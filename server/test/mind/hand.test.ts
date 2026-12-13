// T-831: changes by hand, for Settings > Mind (ported from the Tiiny's setValues and rebase)
import { describe, expect, it } from "vitest";
import { mindSetBond, mindSetSpecies, mindSetValues } from "../../src/psyche/mind/hand.js";
import { mindNew } from "../../src/psyche/mind/push.js";
import { mindRead } from "../../src/psyche/mind/read.js";
import { HOUR } from "../../src/psyche/mind/curve.js";
import { natureOf } from "../../src/psyche/mind/nature.js";
import { DEFAULT_CONFIG as cfg, type Axis, type Mind, type Nature } from "../../src/psyche/mind/types.js";

const H = HOUR;
const zero: Nature = { O: 0, C: 0, E: 0, A: 0, N: 0 };
const at = (axis: Axis, v: number, when = 0, mind = mindNew(zero, 0)): Mind => ({ ...mind, m: { ...mind.m, [axis]: { v, at: when } } });
const mood = (m: Mind, now: number) => mindRead(m, now, cfg).mood;

describe("mindSetValues (T-831)", () => {
  it("sets what it is now: a trait at once, a mood from now, and ends a thought on that axis", () => {
    const held: Mind = { ...at("afraid", 9), thought: { axis: "afraid", why: "x", rounds: 3, since: 0 } };
    const m = mindSetValues(held, { p: { E: 7, C: NaN }, m: { afraid: 3, sad: -99 } }, H, cfg);
    expect(natureOf(m).E).toBe(7);
    expect(natureOf(m).C).toBe(0);
    expect(m.thought).toBeNull();
    expect(mood(m, H).afraid).toBe(3);
    expect(mood(m, 3 * H).afraid).toBeCloseTo(1.5);
    expect(mood(m, H).sad).toBe(-10);
  });

  it("puts a trait anywhere in -10..10, past the fence: the hand is above it, and keeps the drift life gave", () => {
    const m = mindSetValues({ ...mindNew(zero, 0), drift: { ...zero, N: 2 } }, { p: { E: 10, N: 9 } }, 0, cfg);
    expect(natureOf(m)).toMatchObject({ E: 10, N: 9 });
    expect(m.drift.N).toBe(2);
  });

  it("leaves a thought on another axis", () => {
    const held: Mind = { ...at("afraid", 9), thought: { axis: "afraid", why: "x", rounds: 3, since: 0 } };
    expect(mindSetValues(held, { m: { glad: 3 } }, H, cfg).thought?.axis).toBe("afraid");
  });
});

describe("mindSetSpecies and mindSetBond (T-831)", () => {
  it("moves the base and keeps what it feels now, which then fades to the new base", () => {
    const m = mindSetSpecies(at("afraid", 6), { ...zero, N: 6 }, 2 * H, cfg);
    expect(m.species.N).toBe(6);
    expect(mood(m, 2 * H).afraid).toBeCloseTo(3); // 6 faded halfway to 0, no jump
    expect(mood(m, 40 * H).afraid).toBe(2);       // its new base
  });

  it("keeps drift within the fence on a new species", () => {
    const m = mindSetSpecies({ ...mindNew(zero, 0), drift: { ...zero, O: 3 } }, { ...zero, O: 5 }, 0, cfg);
    expect(natureOf(m).O).toBe(8);
  });

  it("raises belonging's resting value with the bond", () => {
    const m = mindSetBond(mindNew(zero, 0), 10, 0, cfg);
    expect(mood(m, 0).belonging).toBe(0);
    expect(mood(m, 40 * H).belonging).toBe(5);
  });

  it("do not change what they are given", () => {
    const m = at("glad", 6), before = JSON.stringify(m);
    mindSetSpecies(m, { ...zero, N: 3 }, H, cfg);
    mindSetValues(m, { m: { glad: 2 } }, H, cfg);
    mindSetBond(m, 4, H, cfg);
    expect(JSON.stringify(m)).toBe(before);
  });
});
