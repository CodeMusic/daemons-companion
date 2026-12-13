// T-831: MEMORY-LIT FEELINGS, the corpus callosum and the gate
import { describe, expect, it } from "vitest";
import { gateOf, join, weightOf } from "../../../src/psyche/mind/lit/callosum.js";
import { zero } from "../../../src/psyche/mind/lit/memory.js";

describe("the corpus callosum (T-831)", () => {
  it("weighs REASON by the species' two sides", () => {
    expect(weightOf({ seed: 0, sides: ["REASON", "REASON"] })).toBeCloseTo(0.65);
    expect(weightOf({ seed: 0, sides: ["REASON", "INSTINCT"] })).toBeCloseTo(0.5);
    expect(weightOf({ seed: 0, sides: ["INSTINCT", "INSTINCT"] })).toBeCloseTo(0.35);
    expect(weightOf({ seed: 0, sides: ["INSTINCT"] })).toBeCloseTo(0.35);
    expect(weightOf({ seed: 0, sides: [] })).toBe(0.5);
    expect(weightOf({ seed: 0, sides: ["REASON", "REASON"], tilt: 1 })).toBe(0.8);
  });
  it("gives the row itself back when neither reading changes it", () => {
    expect(join({ glad: 1.2, belonging: 0.5 }, 1, {}, 0.5, 0).push).toEqual({ glad: 1.2, belonging: 0.5 });
  });
  it("never pushes past +-3", () => {
    const { push } = join({ sad: 3, belonging: -3 }, 1.5, { sad: 1, belonging: -1 }, 0.65, 0);
    expect(push).toEqual({ sad: 3, belonging: -3 });
  });
  it("keeps a bittersweet split, and none below 0.5", () => {
    const r = join({ glad: 1.2 }, 1.5, { glad: -0.8 }, 0.5, 9);
    expect(r.split).toEqual({ axis: "glad", atOnce: -0.8, inOrder: 0.6, at: 9 });
    expect(r.push.glad).toBeCloseTo(0.5 * 1.8 + 0.5 * 0.4, 3);
    expect(join({ glad: 1.2 }, 1.3, { glad: -0.8 }, 0.5, 9).split).toBeNull();
  });
  it("shuts the gate under fear and opens it wider under excitement", () => {
    const base = zero();
    expect(gateOf({ arousal: 0.7, mood: { ...zero(), afraid: 8 }, base })).toEqual({ shut: true, excited: false });
    expect(gateOf({ arousal: 0.7, mood: { ...zero(), excitement: 8 }, base })).toEqual({ shut: false, excited: true });
    expect(gateOf({ arousal: 0.5, mood: { ...zero(), afraid: 8 }, base })).toEqual({ shut: false, excited: false });
  });
});
